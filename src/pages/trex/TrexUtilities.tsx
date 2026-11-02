import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, Cloud, Copy, KeyRound, Play, RefreshCw, Save, Trash2, Upload } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { useApp } from '../../components/AppContext';
import { HubEnvironmentCard } from '../../api/systemApi';
import {
    deleteTrexApi,
    fetchTrexApis,
    fetchTrexTargets,
    loadTrexApiKey,
    parseUploadedTrexApis,
    saveTrexApi,
    sendTrexGraphql,
    TrexApiOperation,
    TrexGraphqlResult,
    TrexParameter,
    TrexTarget,
    TrexTargetInfo,
    uploadTrexApis
} from '../../api/trexApi';

const KEY_STORE = 'hub.trex.apiKey.';

type RefundFields = {
    orderLineId: string;
    amount: string;
    quantity: string;
    shippingAmount: string;
    reasonCode: string;
    currencyIsoCode: string;
};

const EMPTY_REFUND: RefundFields = {
    orderLineId: '',
    amount: '0',
    quantity: '1',
    shippingAmount: '0',
    reasonCode: '34',
    currencyIsoCode: 'SGD'
};

function parseError(error: unknown): string {
    if (!(error instanceof Error)) {
        return 'Request failed';
    }
    const text = error.message.trim();
    try {
        const json = JSON.parse(text) as { error?: string };
        if (json.error) {
            return json.error;
        }
    } catch {
        /* keep text */
    }
    return text;
}

function readStoredKey(target: TrexTarget): string {
    try {
        return sessionStorage.getItem(KEY_STORE + target) || '';
    } catch {
        return '';
    }
}

function writeStoredKey(target: TrexTarget, key: string) {
    try {
        if (key) {
            sessionStorage.setItem(KEY_STORE + target, key);
        } else {
            sessionStorage.removeItem(KEY_STORE + target);
        }
    } catch {
        /* ignore */
    }
}

function pretty(value: unknown): string {
    if (value == null) {
        return '';
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) {
            return value;
        }
        try {
            return JSON.stringify(JSON.parse(trimmed), null, 2);
        } catch {
            return value;
        }
    }
    try {
        return JSON.stringify(value, null, 2);
    } catch {
        return String(value);
    }
}

function lineFromBody(body: string): RefundFields | null {
    try {
        const parsed = JSON.parse(body) as { refunds?: Record<string, unknown>[]; cancellations?: Record<string, unknown>[] };
        const first = parsed?.refunds?.[0] || parsed?.cancellations?.[0];
        if (!first) {
            return null;
        }
        return {
            orderLineId: String(first.orderLineId ?? ''),
            amount: String(first.amount ?? '0'),
            quantity: String(first.quantity ?? '1'),
            shippingAmount: String(first.shippingAmount ?? '0'),
            reasonCode: String(first.reasonCode ?? '34'),
            currencyIsoCode: String(first.currencyIsoCode ?? 'SGD')
        };
    } catch {
        return null;
    }
}

function bodyFromLine(kind: 'refunds' | 'cancellations', fields: RefundFields): string {
    return JSON.stringify({
        [kind]: [{
            orderLineId: fields.orderLineId.trim(),
            amount: Number(fields.amount) || 0,
            quantity: Number(fields.quantity) || 1,
            shippingAmount: Number(fields.shippingAmount) || 0,
            reasonCode: fields.reasonCode.trim() || '34',
            currencyIsoCode: fields.currencyIsoCode.trim() || 'SGD'
        }]
    }, null, 2);
}

function maskKey(key: string): string {
    const value = key.trim();
    if (value.length < 10) {
        return value ? '••••' : '';
    }
    return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

export const TrexUtilities: React.FC = () => {
    const { activeEnv } = useApp();
    const hubEnv = activeEnv?.id || 'local';
    const hacFromEnv = (activeEnv as HubEnvironmentCard | null)?.hac_url || '';
    const fileRef = useRef<HTMLInputElement>(null);

    const [targets, setTargets] = useState<TrexTargetInfo[]>([]);
    const [trexTarget, setTrexTarget] = useState<TrexTarget>(
        hubEnv === 'uat' || hubEnv === 'uat2' ? 'uat' : 'dev'
    );
    const [hacUrl, setHacUrl] = useState('');
    const [headless, setHeadless] = useState(true);
    const [apiKey, setApiKey] = useState('');
    const [apis, setApis] = useState<TrexApiOperation[]>([]);
    const [selectedId, setSelectedId] = useState('InitiateRefundAPI');
    const [name, setName] = useState('Initiate refund');
    const [apiFilter, setApiFilter] = useState('');
    const [query, setQuery] = useState('');
    const [body, setBody] = useState('');
    const [description, setDescription] = useState('');
    const [slots, setSlots] = useState<TrexParameter[]>([]);
    const [values, setValues] = useState<Record<string, string>>({});
    const [refund, setRefund] = useState<RefundFields>(EMPTY_REFUND);
    const [busy, setBusy] = useState<'key' | 'send' | 'save' | 'upload' | null>(null);
    const [result, setResult] = useState<TrexGraphqlResult | null>(null);
    const [keyOutput, setKeyOutput] = useState('');
    const [queryOpen, setQueryOpen] = useState(false);
    const [reqOpen, setReqOpen] = useState(true);
    const [resOpen, setResOpen] = useState(true);
    const [curlOpen, setCurlOpen] = useState(true);

    const selected = useMemo(
        () => apis.find(item => item.id === selectedId) || apis[0] || null,
        [apis, selectedId]
    );
    const filteredApis = useMemo(() => {
        const needle = apiFilter.trim().toLowerCase();
        if (!needle) {
            return apis;
        }
        return apis.filter(item =>
            item.name.toLowerCase().includes(needle) || item.id.toLowerCase().includes(needle));
    }, [apis, apiFilter]);
    const activeTarget = targets.find(item => item.id === trexTarget);
    const isRefund = selectedId === 'InitiateRefundAPI' || selectedId === 'initiate-refund' || query.includes('ecsIntegrationsCreateRefund');
    const isCancel = selectedId === 'InitiateCancelAPI' || query.includes('ecsIntegrationsCreateCancellation');

    useEffect(() => {
        fetchTrexApis()
            .then(list => {
                setApis(list);
                const first = list.find(item => item.id === 'InitiateRefundAPI')
                    || list.find(item => item.id === 'initiate-refund')
                    || list[0];
                if (first) {
                    applyOperation(first);
                }
            })
            .catch(error => toast.error('TREX APIs', parseError(error)));
    }, []);

    useEffect(() => {
        fetchTrexTargets(hubEnv)
            .then(payload => {
                setTargets(payload.targets || []);
                setTrexTarget(payload.defaultTarget || 'dev');
            })
            .catch(error => toast.error('TREX targets', parseError(error)));
    }, [hubEnv]);

    useEffect(() => {
        setApiKey(readStoredKey(trexTarget));
        setResult(null);
        setKeyOutput('');
        if (trexTarget === 'uat') {
            setHacUrl(hacFromEnv.includes('uat') ? hacFromEnv : '');
        } else if (hubEnv === 'local' || hubEnv === 'localhost' || hubEnv === 'sit' || hubEnv === 'dev') {
            setHacUrl(hacFromEnv);
        } else {
            setHacUrl('');
        }
    }, [trexTarget, hacFromEnv, hubEnv]);

    const applyOperation = (operation: TrexApiOperation) => {
        setSelectedId(operation.id);
        setName(operation.name || '');
        setQuery(operation.query || '');
        const nextBody = operation.body || '';
        setBody(pretty(nextBody));
        setDescription(operation.description || '');
        setRefund(lineFromBody(nextBody) || EMPTY_REFUND);
        const nextSlots = operation.parameters || [];
        setSlots(nextSlots);
        setValues(valuesFromBody(nextBody, nextSlots));
        setResult(null);
        setQueryOpen(false);
    };

    const loadKey = async () => {
        setBusy('key');
        setKeyOutput('Loading AppSync key from HAC…');
        try {
            const response = await loadTrexApiKey({
                trexTarget,
                env: hubEnv,
                hacUrl: hacUrl.trim() || undefined,
                headless
            });
            setKeyOutput(response.output || response.error || '');
            if (response.ok && response.apiKey) {
                setApiKey(response.apiKey);
                writeStoredKey(trexTarget, response.apiKey);
                toast.success('AppSync key loaded', `${response.hacEnv} · ${response.hacUrl}`);
            } else {
                toast.error('Key load failed', response.error || 'Empty key');
            }
        } catch (error) {
            setKeyOutput(parseError(error));
            toast.error('Key load failed', parseError(error));
        } finally {
            setBusy(null);
        }
    };

    const send = async () => {
        setBusy('send');
        try {
            let key = apiKey.trim();
            if (!key) {
                setKeyOutput('Loading x-api-key from HAC…');
                const loaded = await loadTrexApiKey({
                    trexTarget,
                    env: hubEnv,
                    hacUrl: hacUrl.trim() || undefined,
                    headless
                });
                setKeyOutput(loaded.output || loaded.error || '');
                if (!loaded.ok || !loaded.apiKey) {
                    toast.error('Key load failed', loaded.error || 'Empty key');
                    return;
                }
                key = loaded.apiKey;
                setApiKey(key);
                writeStoredKey(trexTarget, key);
            }
            const parameters = parametersFromValues(slots, values, body);
            const response = await sendTrexGraphql({
                trexTarget,
                apiKey: key,
                query,
                body: JSON.stringify(parameters),
                parameters,
                env: hubEnv,
                hacUrl: hacUrl.trim() || undefined,
                headless
            });
            setResult(response);
            if (response.ok) {
                toast.success('TREX responded', `${response.status} ${response.url}`);
            } else {
                toast.error('TREX call failed', response.error || `HTTP ${response.status}`);
            }
        } catch (error) {
            toast.error('TREX call failed', parseError(error));
        } finally {
            setBusy(null);
        }
    };

    const save = async () => {
        setBusy('save');
        try {
            const saved = await saveTrexApi({
                id: selectedId,
                name: name.trim() || selectedId,
                query,
                body: JSON.stringify(parametersFromValues(slots, values, body)),
                description,
                builtIn: selected?.builtIn
            });
            setApis(current => {
                const next = current.filter(item => item.id !== saved.id);
                next.push(saved);
                return next.sort((a, b) => Number(b.builtIn) - Number(a.builtIn) || a.name.localeCompare(b.name));
            });
            applyOperation(saved);
            toast.success('Saved in automation-be', saved.name);
        } catch (error) {
            toast.error('Save failed', parseError(error));
        } finally {
            setBusy(null);
        }
    };

    const onUpload = async (file: File) => {
        setBusy('upload');
        try {
            const raw = await file.text();
            const operations = parseUploadedTrexApis(raw, file.name);
            const saved = await uploadTrexApis(operations);
            const latest = await fetchTrexApis();
            setApis(latest);
            const last = saved[saved.length - 1];
            if (last) {
                applyOperation(latest.find(item => item.id === last.id) || last);
            }
            toast.success('Uploaded and saved', `${saved.length} API${saved.length === 1 ? '' : 's'}`);
        } catch (error) {
            toast.error('Upload failed', parseError(error));
        } finally {
            setBusy(null);
            if (fileRef.current) {
                fileRef.current.value = '';
            }
        }
    };

    const remove = async (id: string) => {
        try {
            await deleteTrexApi(id);
            const latest = await fetchTrexApis();
            setApis(latest);
            const next = latest.find(item => item.id === 'InitiateRefundAPI')
                || latest.find(item => item.id === 'initiate-refund')
                || latest[0];
            if (next) {
                applyOperation(next);
            }
            toast.success('Deleted', id);
        } catch (error) {
            toast.error('Delete failed', parseError(error));
        }
    };

    const updateRefund = (patch: Partial<RefundFields>) => {
        const next = { ...refund, ...patch };
        setRefund(next);
        const json = bodyFromLine(isCancel ? 'cancellations' : 'refunds', next);
        setBody(json);
        const jsonSlot = slots.find(item => item.jsonBody);
        if (jsonSlot) {
            setValues(current => ({ ...current, [jsonSlot.name]: json }));
        }
    };

    const updateValue = (name: string, value: string) => {
        setValues(current => ({ ...current, [name]: value }));
    };

    return (
        <div className="space-y-4">
            <div>
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                    <Cloud className="w-5 h-5 text-primary" />
                    TREX Utilities
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                    Calls TREX GraphQL directly
                    ({activeTarget?.graphqlUrl || 'https://apis-dev.ishopchangi.com/graphql'}).
                    SAP HAC is used only to fetch the latest <span className="font-mono">x-api-key</span>.
                </p>
            </div>

            <div className="grid lg:grid-cols-[320px_minmax(0,1fr)] gap-4 items-start">
                <div className="space-y-4">
                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <h3 className="text-sm font-bold">TREX target</h3>
                        <div className="grid grid-cols-2 gap-2">
                            {(['dev', 'uat'] as TrexTarget[]).map(id => {
                                const info = targets.find(item => item.id === id);
                                const label = id === 'dev' ? 'TREX Dev' : 'TREX UAT';
                                return (
                                    <button
                                        key={id}
                                        type="button"
                                        onClick={() => setTrexTarget(id)}
                                        className={`px-3 py-2 text-xs font-bold rounded-lg border ${
                                            trexTarget === id
                                                ? 'bg-primary text-primary-foreground border-primary'
                                                : 'bg-background'
                                        }`}
                                    >
                                        {info?.name || label}
                                    </button>
                                );
                            })}
                        </div>
                        <p className="text-[11px] text-muted-foreground font-mono break-all">
                            {activeTarget?.graphqlUrl}
                            {activeTarget?.hacEnv ? ` · HAC env=${activeTarget.hacEnv}` : ''}
                        </p>
                        <label className="block space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">HAC URL (for AppSync key)</span>
                            <input
                                value={hacUrl}
                                onChange={e => setHacUrl(e.target.value)}
                                className="w-full p-2 text-xs border rounded-lg font-mono"
                                placeholder={trexTarget === 'uat' ? 'UAT HAC' : 'https://localhost:9002/hac'}
                            />
                        </label>
                        <label className="flex items-center gap-2 text-xs">
                            <input type="checkbox" checked={headless} onChange={e => setHeadless(e.target.checked)} />
                            Headless Playwright
                        </label>
                        <label className="block space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">x-api-key</span>
                            <input
                                type="password"
                                value={apiKey}
                                onChange={e => {
                                    setApiKey(e.target.value);
                                    writeStoredKey(trexTarget, e.target.value);
                                }}
                                className="w-full p-2 text-xs border rounded-lg font-mono"
                                placeholder="Load from HAC"
                                autoComplete="off"
                            />
                            {apiKey && (
                                <span className="text-[10px] font-mono text-muted-foreground">{maskKey(apiKey)} · session only, not saved to disk</span>
                            )}
                        </label>
                        <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void loadKey()}
                            className="w-full px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center justify-center gap-1"
                        >
                            {busy === 'key' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
                            {busy === 'key' ? 'Loading key…' : 'Load key from HAC'}
                        </button>
                    </section>

                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-bold">Saved APIs</h3>
                            <button
                                type="button"
                                disabled={busy !== null}
                                onClick={() => fileRef.current?.click()}
                                className="px-2 py-1 border text-[11px] font-bold rounded-lg inline-flex items-center gap-1 disabled:opacity-40"
                            >
                                <Upload className="w-3 h-3" />
                                Upload
                            </button>
                            <input
                                ref={fileRef}
                                type="file"
                                accept="application/json,.json"
                                className="hidden"
                                onChange={e => {
                                    const file = e.target.files?.[0];
                                    if (file) {
                                        void onUpload(file);
                                    }
                                }}
                            />
                        </div>
                        <p className="text-[10px] text-muted-foreground">
                            Hybris Trexapi catalog. Send posts to TREX GraphQL with x-api-key. HAC is not on the GraphQL path.
                        </p>
                        <input
                            value={apiFilter}
                            onChange={e => setApiFilter(e.target.value)}
                            placeholder="Filter APIs"
                            className="w-full p-2 text-xs border rounded-lg"
                        />
                        <ul className="space-y-1 max-h-[420px] overflow-auto">
                            {filteredApis.map(item => (
                                <li key={item.id}>
                                    <div className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 ${selectedId === item.id ? 'border-primary bg-primary/5' : ''}`}>
                                        <button
                                            type="button"
                                            onClick={() => applyOperation(item)}
                                            className="flex-1 text-left text-xs font-semibold truncate"
                                        >
                                            {item.name}
                                            <span className="ml-1 text-[9px] font-mono text-muted-foreground">{item.id}</span>
                                        </button>
                                        {!item.builtIn && (
                                            <button
                                                type="button"
                                                onClick={() => void remove(item.id)}
                                                className="p-1 text-muted-foreground hover:text-rose-600"
                                                aria-label={`Delete ${item.name}`}
                                            >
                                                <Trash2 className="w-3 h-3" />
                                            </button>
                                        )}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </section>
                </div>

                <div className="space-y-4">
                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-bold">{name || 'Request'}</h3>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    disabled={busy !== null}
                                    onClick={() => void save()}
                                    className="px-3 py-2 border text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                                >
                                    {busy === 'save' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                                    Save
                                </button>
                                <button
                                    type="button"
                                    disabled={busy !== null}
                                    onClick={() => void send()}
                                    className="px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                                >
                                    {busy === 'send' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                                    Send
                                </button>
                            </div>
                        </div>
                        <label className="block space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Name</span>
                            <input
                                value={name}
                                onChange={e => setName(e.target.value)}
                                className="w-full p-2 text-xs border rounded-lg"
                            />
                        </label>
                        {description && <p className="text-[11px] text-muted-foreground">{description}</p>}
                        {(isRefund || isCancel) && (
                            <div className="grid sm:grid-cols-2 gap-2">
                                <Field label="orderLineId" value={refund.orderLineId} onChange={value => updateRefund({ orderLineId: value })} placeholder="…-A-1 TREX line id" />
                                <Field label="amount" value={refund.amount} onChange={value => updateRefund({ amount: value })} />
                                <Field label="quantity" value={refund.quantity} onChange={value => updateRefund({ quantity: value })} />
                                <Field label="shippingAmount" value={refund.shippingAmount} onChange={value => updateRefund({ shippingAmount: value })} />
                                <Field label="reasonCode" value={refund.reasonCode} onChange={value => updateRefund({ reasonCode: value })} />
                                <Field label="currencyIsoCode" value={refund.currencyIsoCode} onChange={value => updateRefund({ currencyIsoCode: value })} />
                            </div>
                        )}
                        {isRefund && (
                            <p className="flex items-start gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-2">
                                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                                TREX looks up the line by orderLineId only — use the TREX id ending in -A-1, not the Hybris order code.
                            </p>
                        )}
                        {!(isRefund || isCancel) && (
                            <div className="grid sm:grid-cols-2 gap-2">
                                {slots.filter(slot => !slot.jsonBody).map(slot => (
                                    <Field
                                        key={slot.name}
                                        label={slot.name}
                                        value={values[slot.name] || ''}
                                        onChange={value => updateValue(slot.name, value)}
                                    />
                                ))}
                                {slots.filter(slot => slot.jsonBody).map(slot => (
                                    <label key={slot.name} className="block space-y-1 sm:col-span-2">
                                        <span className="text-[10px] font-bold uppercase text-muted-foreground">{slot.name} JSON</span>
                                        <textarea
                                            value={values[slot.name] || ''}
                                            onChange={e => updateValue(slot.name, e.target.value)}
                                            rows={8}
                                            className="w-full p-2 text-[11px] border rounded-lg font-mono"
                                        />
                                    </label>
                                ))}
                                {slots.length === 0 && (
                                    <p className="text-[11px] text-muted-foreground sm:col-span-2">This query has no parameters.</p>
                                )}
                            </div>
                        )}
                        <details open={queryOpen} onToggle={event => setQueryOpen((event.target as HTMLDetailsElement).open)} className="border rounded-lg px-3 py-2">
                            <summary className="text-[11px] font-bold cursor-pointer">Hybris query template</summary>
                            <textarea
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                                rows={6}
                                className="mt-2 w-full p-2 text-[11px] border rounded-lg font-mono"
                            />
                        </details>
                    </section>

                    <section className="border rounded-xl bg-card overflow-hidden">
                        <div className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h3 className="text-sm font-bold">Request / response</h3>
                                {result ? (
                                    <p className="text-[11px] font-mono text-muted-foreground">
                                        {result.method || 'POST'} {result.status} · {result.url} · {result.ok ? 'ok' : 'failed'}
                                    </p>
                                ) : (
                                    <p className="text-[11px] text-muted-foreground">Fill parameters, then Send. The hub builds the GraphQL body.</p>
                                )}
                            </div>
                            {result?.curl && (
                                <button
                                    type="button"
                                    onClick={() => copyText('cURL', result.curl || '')}
                                    className="px-3 py-1.5 border text-[11px] font-bold rounded-lg inline-flex items-center gap-1"
                                >
                                    <Copy className="w-3 h-3" /> Copy cURL
                                </button>
                            )}
                        </div>
                        {keyOutput && !result && (
                            <pre className="mx-4 my-3 text-[11px] font-mono whitespace-pre-wrap break-all bg-muted/40 rounded-lg p-3 max-h-32 overflow-auto">{keyOutput}</pre>
                        )}
                        {result?.error && <p className="px-4 py-2 text-xs text-rose-600">{result.error}</p>}
                        {result ? (
                            <div className="divide-y">
                                <JsonBlock
                                    title="Request"
                                    text={requestDump(result)}
                                    open={reqOpen}
                                    onToggle={() => setReqOpen(value => !value)}
                                />
                                <JsonBlock
                                    title="Response"
                                    text={pretty(result.responseBody || '')}
                                    open={resOpen}
                                    onToggle={() => setResOpen(value => !value)}
                                />
                                <JsonBlock
                                    title="cURL (Postman)"
                                    text={result.curl || ''}
                                    open={curlOpen}
                                    onToggle={() => setCurlOpen(value => !value)}
                                />
                            </div>
                        ) : null}
                    </section>
                </div>
            </div>
        </div>
    );
};

function copyText(label: string, value: string) {
    if (!value) {
        toast.error('Nothing to copy', label);
        return;
    }
    void navigator.clipboard.writeText(value);
    toast.success('Copied', label);
}

function valuesFromBody(body: string, slots: TrexParameter[]): Record<string, string> {
    const values: Record<string, string> = {};
    let parsed: Record<string, unknown> | null = null;
    try {
        parsed = body.trim() ? JSON.parse(body) as Record<string, unknown> : {};
    } catch {
        parsed = null;
    }
    for (const slot of slots) {
        if (slot.jsonBody) {
            values[slot.name] = pretty(body);
        } else if (parsed && parsed[slot.name] != null) {
            values[slot.name] = String(parsed[slot.name]);
        } else {
            values[slot.name] = '';
        }
    }
    return values;
}

function parametersFromValues(slots: TrexParameter[], values: Record<string, string>, fallbackBody: string): Record<string, unknown> {
    if (slots.length === 0) {
        try {
            return fallbackBody.trim() ? JSON.parse(fallbackBody) as Record<string, unknown> : {};
        } catch {
            return {};
        }
    }
    const jsonSlot = slots.find(slot => slot.jsonBody);
    if (jsonSlot && slots.every(slot => slot.jsonBody)) {
        try {
            const parsed = JSON.parse(values[jsonSlot.name] || fallbackBody || '{}') as unknown;
            return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
                ? parsed as Record<string, unknown>
                : { value: parsed };
        } catch {
            throw new Error(`${jsonSlot.name} must be JSON`);
        }
    }
    const parameters: Record<string, unknown> = {};
    for (const slot of slots) {
        const raw = values[slot.name] ?? '';
        if (slot.jsonBody) {
            parameters[slot.name] = JSON.parse(raw || '{}');
            continue;
        }
        if (slot.name === 'page' || slot.name === 'pageSize') {
            parameters[slot.name] = Number(raw) || 0;
            continue;
        }
        parameters[slot.name] = raw;
    }
    return parameters;
}

function requestDump(result: TrexGraphqlResult): string {
    return pretty({
        method: result.method || 'POST',
        url: result.url,
        headers: result.requestHeaders || {},
        body: tryParse(result.requestBody)
    });
}

function tryParse(value?: string) {
    if (!value) {
        return '';
    }
    try {
        return JSON.parse(value);
    } catch {
        return value;
    }
}

function JsonBlock({
    title,
    text,
    open,
    onToggle
}: {
    title: string;
    text: string;
    open: boolean;
    onToggle: () => void;
}) {
    return (
        <div>
            <div className="flex items-center justify-between gap-2 px-4 py-2">
                <button type="button" onClick={onToggle} className="inline-flex items-center gap-1 text-xs font-bold">
                    {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    {title}
                </button>
                <button
                    type="button"
                    onClick={() => copyText(title, text)}
                    className="px-2 py-1 border text-[11px] font-bold rounded-lg inline-flex items-center gap-1"
                >
                    <Copy className="w-3 h-3" /> Copy
                </button>
            </div>
            {open ? (
                <pre className="px-4 pb-3 text-[11px] font-mono whitespace-pre-wrap break-all max-h-[360px] overflow-auto">{text || '—'}</pre>
            ) : (
                <p className="px-4 pb-3 text-[11px] text-muted-foreground font-mono truncate">{text.replace(/\s+/g, ' ').slice(0, 140) || '—'}</p>
            )}
        </div>
    );
}

function Field({
    label,
    value,
    onChange,
    placeholder
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
}) {
    return (
        <label className="block space-y-1">
            <span className="text-[10px] font-bold uppercase text-muted-foreground">{label}</span>
            <input
                value={value}
                onChange={e => onChange(e.target.value)}
                placeholder={placeholder}
                className="w-full p-2 text-xs border rounded-lg font-mono"
            />
        </label>
    );
}
