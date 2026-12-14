import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Play, RefreshCw, RotateCcw, SkipForward, Workflow } from 'lucide-react';
import { toast } from '../../../components/ui/Toast';
import { useApp } from '../../../components/AppContext';
import { HubEnvironmentCard } from '../../../api/systemApi';
import { LAST_LMS_ORDER_KEY, runHacInspector } from '../../sap-utilities/files/hacFileApi';
import {
    LAST_ORDER_KEY,
    commerceCreateMiraklOrderForEnv,
    commerceOrder,
    consignmentCodeOf,
    consignmentEntries,
    createMiraklOrderBody,
    isCiamLoggedIn,
    orderConsignments,
    orderFromInspectorSnapshot,
    parseCommerceError,
    parseCreateMiraklWebhook,
    randomMiraklEntityId,
    type CommerceSession
} from '../../commerce/commerceApi';
import { COMMERCE_SESSION_KEY } from '../../../lib/hubEnv';
import { OrderTesterLinks } from '../OrderTesterLinks';
import {
    HacConsignmentProcessRow,
    HacProcessCatalog,
    actionsForDefinition,
    getConsignmentProcessCatalogs,
    lookupConsignmentProcesses,
    restartConsignmentProcess
} from './hacConsignmentProcessApi';
import { HacReturnProcessAction } from './hacReturnProcessApi';

type Tab = 'process' | 'mirakl';

type ConsignmentRow = {
    rootEntityRef: string;
    entityId: string;
    merchant: string;
    checkoutType: string;
    selected: boolean;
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
        /* keep */
    }
    return text;
}

function readStoredSession(): CommerceSession | null {
    try {
        const raw = localStorage.getItem(COMMERCE_SESSION_KEY);
        return raw ? JSON.parse(raw) as CommerceSession : null;
    } catch {
        return null;
    }
}

function emptyMiraklRow(): ConsignmentRow {
    return {
        rootEntityRef: '',
        entityId: randomMiraklEntityId(),
        merchant: '',
        checkoutType: '',
        selected: true
    };
}

function pretty(value: unknown): string {
    if (value == null) {
        return '';
    }
    if (typeof value === 'string') {
        try {
            return JSON.stringify(JSON.parse(value), null, 2);
        } catch {
            return value;
        }
    }
    return JSON.stringify(value, null, 2);
}

export const CommerceOrderProcess: React.FC = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const tab: Tab = searchParams.get('tab') === 'mirakl' ? 'mirakl' : 'process';
    const orderFromQuery = (searchParams.get('order') || '').trim();

    const setTab = (next: Tab) => {
        const params = new URLSearchParams(searchParams);
        if (next === 'mirakl') {
            params.set('tab', 'mirakl');
        } else {
            params.delete('tab');
        }
        setSearchParams(params, { replace: true });
    };

    return (
        <div className="space-y-4">
            {tab === 'process' && (
                <div>
                    <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                        <Workflow className="w-5 h-5 text-primary" />
                        Order process
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                        Consignment business process — traveller uses <span className="font-mono">cag-consignment-process-v4</span>,
                        non-traveller HD uses <span className="font-mono">cag-hd-consignment-process-v6</span>. Restart the failed
                        node or the next one. Create Mirakl order is still on the other tab.
                    </p>
                </div>
            )}
            <div className="flex flex-wrap gap-2">
                <button
                    type="button"
                    onClick={() => setTab('process')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg border ${
                        tab === 'process' ? 'bg-primary text-primary-foreground border-primary' : 'bg-background'
                    }`}
                >
                    Consignment process
                </button>
                <button
                    type="button"
                    onClick={() => setTab('mirakl')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg border ${
                        tab === 'mirakl' ? 'bg-primary text-primary-foreground border-primary' : 'bg-background'
                    }`}
                >
                    Create Mirakl order
                </button>
            </div>
            {tab === 'process' ? <ConsignmentProcessPanel initialOrder={orderFromQuery} /> : <CreateMiraklOrderPanel />}
        </div>
    );
};

function ConsignmentProcessPanel({ initialOrder }: { initialOrder: string }) {
    const { activeEnv } = useApp();
    const env = activeEnv?.id || 'local';
    const hacFromEnv = (activeEnv as HubEnvironmentCard | null)?.hac_url || '';
    const [orderCode, setOrderCode] = useState(
        () => (initialOrder || sessionStorage.getItem(LAST_ORDER_KEY) || '').trim()
    );
    const [hacUrl, setHacUrl] = useState('');
    const [headless, setHeadless] = useState(true);
    const [catalogs, setCatalogs] = useState<HacProcessCatalog[]>([]);
    const [processes, setProcesses] = useState<HacConsignmentProcessRow[]>([]);
    const [selectedProcess, setSelectedProcess] = useState('');
    const [actionId, setActionId] = useState('waitForInitialWebHook');
    const [busy, setBusy] = useState<'load' | 'same' | 'next' | null>(null);
    const [output, setOutput] = useState('');

    useEffect(() => {
        setHacUrl(hacFromEnv);
    }, [hacFromEnv]);

    useEffect(() => {
        getConsignmentProcessCatalogs()
            .then(setCatalogs)
            .catch(error => toast.error('Consignment actions', parseError(error)));
    }, []);

    const selected = useMemo(
        () => processes.find(item => item.processCode === selectedProcess) || processes[0] || null,
        [processes, selectedProcess]
    );
    const actions: HacReturnProcessAction[] = actionsForDefinition(catalogs, selected?.definition);
    const currentAction = actions.find(item => item.id === actionId);
    const nextAction = actions.find(item => item.id === currentAction?.nextId);

    const applyProcess = (row: HacConsignmentProcessRow, list = actionsForDefinition(catalogs, row.definition)) => {
        setSelectedProcess(row.processCode);
        const last = (row.lastActionId || '').trim();
        if (last && list.some(item => item.id === last)) {
            setActionId(last);
            return;
        }
        const current = row.currentNodes?.find(node => list.some(item => item.id === node));
        if (current) {
            setActionId(current);
            return;
        }
        if (list[0]) {
            setActionId(list[0].id);
        }
    };

    const load = async () => {
        if (!orderCode.trim()) {
            toast.error('Code required', 'Pass an order code, consignment code, or consignment process code.');
            return;
        }
        setBusy('load');
        try {
            const result = await lookupConsignmentProcesses({
                env,
                hacUrl: hacUrl.trim() || undefined,
                orderCode: orderCode.trim(),
                headless
            });
            setOutput(result.output || result.error || '');
            if (result.catalogs?.length) {
                setCatalogs(result.catalogs);
            }
            if (!result.ok) {
                setProcesses([]);
                toast.error('Lookup failed', result.error || 'See HAC output');
                return;
            }
            const rows = result.snapshot?.processes || [];
            setProcesses(rows);
            if (rows[0]) {
                applyProcess(rows[0], actionsForDefinition(result.catalogs || catalogs, rows[0].definition));
            } else {
                setSelectedProcess('');
            }
            toast.success(
                `${rows.length} consignment process${rows.length === 1 ? '' : 'es'}`,
                result.snapshot?.orderCode || orderCode.trim()
            );
        } catch (error) {
            toast.error('Lookup failed', parseError(error));
            setOutput(parseError(error));
        } finally {
            setBusy(null);
        }
    };

    const restart = async (id: string, kind: 'same' | 'next') => {
        const processCode = selected?.processCode;
        if (!processCode) {
            toast.error('Select a consignment process', 'Load the order first.');
            return;
        }
        setBusy(kind);
        try {
            const result = await restartConsignmentProcess({
                env,
                hacUrl: hacUrl.trim() || undefined,
                processCode,
                actionId: id,
                headless
            });
            setOutput(result.output || result.error || pretty(result.snapshot));
            if (result.ok) {
                toast.success(
                    kind === 'next' ? `Started next: ${id}` : `Restarted ${id}`,
                    `${processCode} · ${result.snapshot?.stateBefore || ''} → ${result.snapshot?.stateAfter || ''}`
                );
            } else {
                toast.error('Restart failed', result.error || 'See HAC output');
            }
        } catch (error) {
            setOutput(parseError(error));
            toast.error('Restart failed', parseError(error));
        } finally {
            setBusy(null);
        }
    };

    return (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 items-start">
            <div className="space-y-4">
                <section className="border rounded-xl bg-card p-4 space-y-3">
                    <label className="block space-y-1">
                        <span className="text-[10px] font-bold uppercase text-muted-foreground">Order / consignment / process code</span>
                        <div className="flex gap-2">
                            <input
                                value={orderCode}
                                onChange={e => setOrderCode(e.target.value)}
                                onKeyDown={e => {
                                    if (e.key === 'Enter') {
                                        void load();
                                    }
                                }}
                                className="flex-1 p-2 text-xs border rounded-lg font-mono"
                                placeholder="AS2609300001 or NS2609300001"
                            />
                            <button
                                type="button"
                                disabled={busy !== null}
                                onClick={() => void load()}
                                className="px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                            >
                                {busy === 'load' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                                Load
                            </button>
                        </div>
                    </label>
                    <OrderTesterLinks orderCode={orderCode} compact />
                    <label className="block space-y-1">
                        <span className="text-[10px] font-bold uppercase text-muted-foreground">HAC URL</span>
                        <input
                            value={hacUrl}
                            onChange={e => setHacUrl(e.target.value)}
                            className="w-full p-2 text-xs border rounded-lg font-mono"
                            placeholder="https://localhost:9002/hac"
                        />
                    </label>
                    <label className="flex items-center gap-2 text-xs">
                        <input type="checkbox" checked={headless} onChange={e => setHeadless(e.target.checked)} />
                        Headless Playwright
                    </label>
                    <p className="text-[11px] text-muted-foreground">
                        Header env {activeEnv?.name || env}. Action list follows the selected process definition name.
                    </p>
                </section>

                <section className="border rounded-xl bg-card p-4 space-y-2">
                    <h3 className="text-sm font-bold">Consignment processes</h3>
                    {processes.length === 0 ? (
                        <p className="text-xs text-muted-foreground">Load an order to list traveller / non-traveller consignment processes.</p>
                    ) : (
                        <ul className="space-y-2">
                            {processes.map(row => (
                                <li key={row.processCode}>
                                    <button
                                        type="button"
                                        onClick={() => applyProcess(row)}
                                        className={`w-full text-left border rounded-lg px-3 py-2 space-y-1 ${
                                            selected?.processCode === row.processCode ? 'border-primary bg-primary/5' : ''
                                        }`}
                                    >
                                        <p className="text-xs font-bold font-mono truncate">{row.consignmentCode || row.processCode}</p>
                                        <p className="text-[11px] text-muted-foreground">
                                            {row.kind || '—'} · {row.state || '—'} · created {row.creationtime || '—'}
                                        </p>
                                        <p className="text-[10px] font-mono text-muted-foreground truncate">
                                            {row.definition} · {row.checkoutType || ''} · last {row.lastActionId || '—'} {row.lastActionStatus || ''}
                                        </p>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>

            <div className="space-y-4">
                <section className="border rounded-xl bg-card p-4 space-y-3">
                    <h3 className="text-sm font-bold">Restart from action</h3>
                    <p className="text-[11px] font-mono text-muted-foreground">
                        {selected?.definition || 'Select a process to load its definition actions'}
                    </p>
                    <label className="block space-y-1">
                        <span className="text-[10px] font-bold uppercase text-muted-foreground">Action</span>
                        <select
                            value={actionId}
                            onChange={e => setActionId(e.target.value)}
                            className="w-full p-2 text-xs border rounded-lg font-mono bg-background"
                        >
                            {actions.map((item, index) => (
                                <option key={item.id} value={item.id}>
                                    {String(index + 1).padStart(2, '0')}. {item.id}
                                    {item.type === 'wait' ? ' (wait)' : ''} — {item.label}
                                </option>
                            ))}
                        </select>
                    </label>
                    {selected && (
                        <p className="text-[11px] font-mono text-muted-foreground">
                            process={selected.processCode}
                            {selected.currentNodes?.length ? ` · current=${selected.currentNodes.join(',')}` : ''}
                        </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            disabled={busy !== null || !selected}
                            onClick={() => void restart(actionId, 'same')}
                            className="px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                        >
                            {busy === 'same' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                            Retry this action
                        </button>
                        <button
                            type="button"
                            disabled={busy !== null || !selected || !nextAction}
                            onClick={() => nextAction && void restart(nextAction.id, 'next')}
                            className="px-3 py-2 border text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                        >
                            {busy === 'next' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <SkipForward className="w-3.5 h-3.5" />}
                            Start next{nextAction ? `: ${nextAction.id}` : ''}
                        </button>
                    </div>
                </section>
                <section className="border rounded-xl bg-card p-4 space-y-2">
                    <h3 className="text-sm font-bold">HAC output</h3>
                    <pre className="text-[11px] font-mono whitespace-pre-wrap break-all bg-muted/40 rounded-lg p-3 max-h-[420px] overflow-auto">
                        {output || 'Load a consignment process, then retry or start next.'}
                    </pre>
                </section>
            </div>
        </div>
    );
}

function merchantOf(consignment: Record<string, unknown>): string {
    const entries = consignmentEntries(consignment);
    return String(entries[0]?.merchant || consignment.shopName || consignment.warehouseCode || '').trim();
}

function toRow(consignment: Record<string, unknown>, orderCode: string): ConsignmentRow {
    return {
        rootEntityRef: consignmentCodeOf(consignment, orderCode),
        entityId: randomMiraklEntityId(),
        merchant: merchantOf(consignment),
        checkoutType: String(consignment.checkoutType || consignment.orderGroupName || ''),
        selected: true
    };
}

function CreateMiraklOrderPanel() {
    const { activeEnv } = useApp();
    const env = activeEnv?.id || 'local';
    const hacFromEnv = (activeEnv as HubEnvironmentCard | null)?.hac_url || '';
    const [searchParams] = useSearchParams();
    const [orderCode, setOrderCode] = useState(
        () => (searchParams.get('order') || sessionStorage.getItem(LAST_ORDER_KEY) || sessionStorage.getItem(LAST_LMS_ORDER_KEY) || '').trim()
    );
    const [paste, setPaste] = useState('');
    const [rows, setRows] = useState<ConsignmentRow[]>([emptyMiraklRow()]);
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState('');
    const [loadSource, setLoadSource] = useState('');

    const payloads = useMemo(
        () => rows
            .filter(row => row.selected && row.rootEntityRef.trim())
            .map(row => createMiraklOrderBody({ entityId: row.entityId || randomMiraklEntityId(), rootEntityRef: row.rootEntityRef })),
        [rows]
    );

    const patchRow = (index: number, patch: Partial<ConsignmentRow>) => {
        setRows(prev => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
    };

    const applyConsignments = (order: Record<string, unknown>, trimmed: string, source: string) => {
        const consignments = orderConsignments(order);
        setLoadSource(source);
        if (!consignments.length) {
            setRows([emptyMiraklRow()]);
            toast.error('No consignments', 'Hybris has not split this order yet.');
            return;
        }
        setRows(consignments.map(item => toRow(item, trimmed)));
        toast.success(
            `${consignments.length} consignment(s)`,
            consignments.length > 1
                ? 'Two merchants = two consignments = two createmiraklorder calls.'
                : consignmentCodeOf(consignments[0], trimmed)
        );
    };

    const loadOrder = async () => {
        const trimmed = orderCode.trim();
        if (!trimmed) {
            toast.error('Order code required', 'Login is not required. Load via HAC, or OCC only if a shopper session already exists.');
            return;
        }
        setBusy(true);
        try {
            sessionStorage.setItem(LAST_ORDER_KEY, trimmed);
            sessionStorage.setItem(LAST_LMS_ORDER_KEY, trimmed);
            const stored = readStoredSession();
            if (stored && stored.env === env && isCiamLoggedIn(stored)) {
                try {
                    const order = await commerceOrder(stored, trimmed);
                    applyConsignments(
                        order,
                        trimmed,
                        'OCC (optional shopper session — used only to list consignments, not to POST createmiraklorder)'
                    );
                    return;
                } catch {
                    /* Shopper OCC is user-scoped; createmiraklorder itself does not need CIAM. */
                }
            }
            const inspector = await runHacInspector({
                env,
                hacUrl: hacFromEnv.trim() || undefined,
                orderCode: trimmed,
                headless: true
            });
            const mapped = orderFromInspectorSnapshot(inspector.snapshot);
            if (!inspector.ok || !mapped) {
                throw new Error(inspector.error || 'HAC did not return consignments for this order.');
            }
            applyConsignments(mapped, trimmed, 'HAC inspector — no shopper login');
        } catch (error) {
            toast.error('Load order failed', parseCommerceError(error) || parseError(error));
        } finally {
            setBusy(false);
        }
    };

    const applyPaste = () => {
        const parsed = parseCreateMiraklWebhook(paste);
        if (!parsed.rootEntityRef && !parsed.entityId) {
            toast.error('JSON missing fields', 'Need rootEntityRef. entityId can stay a random 5-digit mock.');
            return;
        }
        setRows(prev => {
            const next = [...prev];
            const index = next.findIndex(row => !row.rootEntityRef) >= 0
                ? next.findIndex(row => !row.rootEntityRef)
                : 0;
            next[index] = {
                ...next[index],
                rootEntityRef: parsed.rootEntityRef || next[index].rootEntityRef,
                entityId: parsed.entityId && /^\d{5}$/.test(parsed.entityId) ? parsed.entityId : randomMiraklEntityId(),
                selected: true
            };
            return next;
        });
        toast.success('Parsed mock webhook', `${parsed.entityId || 'new 5-digit'} → ${parsed.rootEntityRef}`);
    };

    const submit = async () => {
        if (payloads.length === 0) {
            toast.error('No consignment selected', 'Load the order and keep at least one consignment ticked.');
            return;
        }
        setBusy(true);
        const logs: string[] = [];
        let failed = 0;
        try {
            for (const payload of payloads) {
                try {
                    const response = await commerceCreateMiraklOrderForEnv(env, payload);
                    logs.push(`${payload.rootEntityRef} entityId=${payload.entityId}\n${JSON.stringify(response, null, 2)}`);
                    if (response.success === false) {
                        failed += 1;
                    }
                } catch (error) {
                    failed += 1;
                    logs.push(`${payload.rootEntityRef} entityId=${payload.entityId}\nERROR ${parseCommerceError(error)}`);
                }
            }
            setResult(logs.join('\n\n'));
            if (failed) {
                toast.error(`${failed}/${payloads.length} createmiraklorder failed`, 'See response panel.');
            } else {
                toast.success(
                    payloads.length === 1 ? 'InitialWebHook posted' : `${payloads.length} InitialWebHooks posted`,
                    'One POST per consignment (one per merchant). Trusted client token — no shopper login.'
                );
            }
            setRows(prev => prev.map(row => ({ ...row, entityId: randomMiraklEntityId() })));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-3">
            <div>
                <h2 className="text-lg font-bold">Create Mirakl order</h2>
                <p className="text-xs text-muted-foreground">
                    POST /middleware/orders/createmiraklorder. Fires waitForInitialWebHook on the consignment process.
                    entityId is a mock 5-digit id.
                </p>
            </div>
            <div className="grid lg:grid-cols-2 gap-4 items-start">
                <div className="border rounded-xl bg-card p-5 space-y-4">
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
                        <p className="font-semibold">Hybris auth is different for this API</p>
                        <p className="mt-1">
                            OCC uses the trusted client token (<span className="font-mono">cag_trusted_client</span> /
                            <span className="font-mono"> client_credentials</span>), not the shopper CIAM login.
                            Hit this with or without being logged in. A shopper session is only reused to list consignments
                            if one already exists; the POST never uses it.
                        </p>
                    </div>
                    <p className="text-xs text-muted-foreground">
                        Local Fluent is mocked. Hybris only needs <span className="font-mono">entityId</span> (any 5 digits) and
                        <span className="font-mono"> rootEntityRef</span> (consignment code). This unblocks
                        <span className="font-mono"> waitForInitialWebHook</span>.
                    </p>
                    <label className="space-y-1 block">
                        <span className="text-[10px] font-bold uppercase text-muted-foreground">Order code</span>
                        <div className="flex gap-2">
                            <input
                                value={orderCode}
                                onChange={e => setOrderCode(e.target.value)}
                                className="flex-1 p-2 text-xs border rounded-lg bg-background font-mono"
                                placeholder="S2609231001"
                            />
                            <button type="button" disabled={busy} onClick={() => void loadOrder()} className="px-3 py-2 border text-xs font-semibold rounded-lg">
                                Load consignments
                            </button>
                        </div>
                        <OrderTesterLinks orderCode={orderCode} compact />
                    </label>
                    <div className="space-y-2">
                        <span className="text-[10px] font-bold uppercase text-muted-foreground">Consignments</span>
                        {rows.map((row, index) => (
                            <div key={`${row.rootEntityRef}-${index}`} className="grid grid-cols-[auto_1fr_7rem_auto] gap-2 items-center border rounded-lg px-2 py-2">
                                <input
                                    type="checkbox"
                                    checked={row.selected}
                                    onChange={e => patchRow(index, { selected: e.target.checked })}
                                />
                                <div className="min-w-0">
                                    <input
                                        value={row.rootEntityRef}
                                        onChange={e => patchRow(index, { rootEntityRef: e.target.value })}
                                        className="w-full p-1.5 text-[11px] border rounded-md bg-background font-mono"
                                        placeholder="N… / H… consignment code"
                                    />
                                    <p className="text-[10px] text-muted-foreground truncate mt-0.5">
                                        {row.merchant ? row.merchant : 'Merchant unknown'}
                                        {row.checkoutType ? ` · ${row.checkoutType}` : ''}
                                    </p>
                                </div>
                                <input
                                    value={row.entityId}
                                    onChange={e => patchRow(index, { entityId: e.target.value.replace(/\D/g, '').slice(0, 5) })}
                                    className="w-full p-1.5 text-[11px] border rounded-md bg-background font-mono"
                                    placeholder="5 digits"
                                />
                                <button
                                    type="button"
                                    onClick={() => patchRow(index, { entityId: randomMiraklEntityId() })}
                                    className="text-[10px] text-primary font-semibold"
                                >
                                    New id
                                </button>
                            </div>
                        ))}
                        <button
                            type="button"
                            onClick={() => setRows(prev => [...prev, emptyMiraklRow()])}
                            className="text-[11px] text-primary font-semibold"
                        >
                            + Add consignment row
                        </button>
                    </div>
                    <label className="space-y-1 block">
                        <span className="text-[10px] font-bold uppercase text-muted-foreground">Optional paste (rootEntityRef only is enough)</span>
                        <textarea
                            value={paste}
                            onChange={e => setPaste(e.target.value)}
                            rows={5}
                            className="w-full p-2 text-[11px] border rounded-lg bg-background font-mono"
                            placeholder={'{\n  "entityId": "29515",\n  "rootEntityRef": "NS2609231001"\n}'}
                        />
                    </label>
                    <button type="button" onClick={applyPaste} className="text-[11px] text-primary font-semibold">
                        Use rootEntityRef from paste
                    </button>
                    <button
                        type="button"
                        disabled={busy || payloads.length === 0}
                        onClick={() => void submit()}
                        className="px-3 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg disabled:opacity-40"
                    >
                        {busy ? 'Posting…' : `POST createmiraklorder (${payloads.length} call${payloads.length === 1 ? '' : 's'})`}
                    </button>
                    <Link to="/orders" className="block text-[11px] text-primary">Back to Orders</Link>
                </div>
                <div className="border rounded-xl bg-card p-5 space-y-3">
                    <p className="text-[10px] font-bold uppercase text-muted-foreground">OCC body actually sent</p>
                    <pre className="text-[11px] bg-muted p-3 rounded-lg overflow-auto">
                        {payloads.length ? JSON.stringify(payloads, null, 2) : 'Select a consignment first.'}
                    </pre>
                    {loadSource && (
                        <p className="text-[11px] text-muted-foreground">{loadSource}</p>
                    )}
                    {result && (
                        <>
                            <p className="text-[10px] font-bold uppercase text-muted-foreground">Response</p>
                            <pre className="text-[11px] bg-muted p-3 rounded-lg overflow-auto max-h-64 whitespace-pre-wrap">{result}</pre>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
