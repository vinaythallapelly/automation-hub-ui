import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Cloud, KeyRound, Play, RefreshCw, Save, Trash2, Upload } from 'lucide-react';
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

function pretty(value: string): string {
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

function refundFromBody(body: string): RefundFields | null {
    try {
        const parsed = JSON.parse(body) as { refunds?: Record<string, unknown>[] };
        const first = parsed?.refunds?.[0];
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

function bodyFromRefund(fields: RefundFields): string {
    return JSON.stringify({
        refunds: [{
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
    const [selectedId, setSelectedId] = useState('initiate-refund');
    const [name, setName] = useState('Initiate refund');
    const [query, setQuery] = useState('');
    const [body, setBody] = useState('');
    const [description, setDescription] = useState('');
    const [refund, setRefund] = useState<RefundFields>(EMPTY_REFUND);
    const [busy, setBusy] = useState<'key' | 'send' | 'save' | 'upload' | null>(null);
    const [result, setResult] = useState<TrexGraphqlResult | null>(null);
    const [keyOutput, setKeyOutput] = useState('');

    const selected = useMemo(
        () => apis.find(item => item.id === selectedId) || apis[0] || null,
        [apis, selectedId]
    );
    const activeTarget = targets.find(item => item.id === trexTarget);
    const isRefund = selectedId === 'initiate-refund' || query.includes('ecsIntegrationsCreateRefund');

    useEffect(() => {
        fetchTrexApis()
            .then(list => {
                setApis(list);
                const first = list.find(item => item.id === 'initiate-refund') || list[0];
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
        setRefund(refundFromBody(nextBody) || EMPTY_REFUND);
        setResult(null);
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
        if (!apiKey.trim()) {
            toast.error('x-api-key missing', 'Load it from HAC first');
            return;
        }
        setBusy('send');
        try {
            const response = await sendTrexGraphql({
                trexTarget,
                apiKey: apiKey.trim(),
                query,
                body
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
                body,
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
            const next = latest.find(item => item.id === 'initiate-refund') || latest[0];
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
        setBody(bodyFromRefund(next));
    };

    return (
        <div className="space-y-4">
            <div>
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                    <Cloud className="w-5 h-5 text-primary" />
                    TREX Utilities
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                    AppSync GraphQL only — TREX Dev and TREX UAT. Hub local/dev uses TREX Dev
                    ({activeTarget?.graphqlUrl || 'https://apis-dev.ishopchangi.com/graphql'}).
                    Hub UAT uses TREX UAT. x-api-key comes from HAC <span className="font-mono">secretsManagerService.getAppSyncApiKey()</span>.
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
                            Upload a JSON API (`query` + optional `body`). Upload writes to automation-be immediately. Save updates the selected one.
                        </p>
                        <ul className="space-y-1">
                            {apis.map(item => (
                                <li key={item.id}>
                                    <div className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 ${selectedId === item.id ? 'border-primary bg-primary/5' : ''}`}>
                                        <button
                                            type="button"
                                            onClick={() => applyOperation(item)}
                                            className="flex-1 text-left text-xs font-semibold truncate"
                                        >
                                            {item.name}
                                            {item.builtIn ? <span className="ml-1 text-[9px] uppercase text-muted-foreground">built-in</span> : null}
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
                        {isRefund && (
                            <div className="grid sm:grid-cols-2 gap-2">
                                <Field label="orderLineId" value={refund.orderLineId} onChange={value => updateRefund({ orderLineId: value })} placeholder="AS2609300001-uid-3022-A-1" />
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
                                TREX looks up the line by orderLineId only — use the TREX id ending in -A-1, not the Hybris order code. Mutation has no orderId field.
                            </p>
                        )}
                        <label className="block space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Query (`%s` is replaced with the JSON body, same as Hybris)</span>
                            <textarea
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                                rows={5}
                                className="w-full p-2 text-[11px] border rounded-lg font-mono"
                            />
                        </label>
                        <label className="block space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Body JSON</span>
                            <textarea
                                value={body}
                                onChange={e => {
                                    setBody(e.target.value);
                                    const parsed = refundFromBody(e.target.value);
                                    if (parsed) {
                                        setRefund(parsed);
                                    }
                                }}
                                rows={10}
                                className="w-full p-2 text-[11px] border rounded-lg font-mono"
                            />
                        </label>
                    </section>

                    <section className="border rounded-xl bg-card p-4 space-y-2">
                        <h3 className="text-sm font-bold">Response</h3>
                        {keyOutput && !result && (
                            <pre className="text-[11px] font-mono whitespace-pre-wrap break-all bg-muted/40 rounded-lg p-3 max-h-48 overflow-auto">{keyOutput}</pre>
                        )}
                        {result ? (
                            <>
                                <p className="text-[11px] font-mono text-muted-foreground">
                                    HTTP {result.status} · {result.url} · {result.ok ? 'ok' : 'failed'}
                                </p>
                                <pre className="text-[11px] font-mono whitespace-pre-wrap break-all bg-muted/40 rounded-lg p-3 max-h-[420px] overflow-auto">
                                    {pretty(result.responseBody || result.error || '')}
                                </pre>
                            </>
                        ) : (
                            <p className="text-xs text-muted-foreground">Load the AppSync key, fill orderLineId, then Send.</p>
                        )}
                    </section>
                </div>
            </div>
        </div>
    );
};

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
