import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ChevronDown, ChevronRight, Copy, Play, RefreshCw, Search, XCircle } from 'lucide-react';
import { toast } from '../../../components/ui/Toast';
import { useApp } from '../../../components/AppContext';
import { HubEnvironmentCard } from '../../../api/systemApi';
import { COMMERCE_SESSION_KEY } from '../../../lib/hubEnv';
import { useCommerceSession } from '../../commerce/CommerceSessionBar';
import {
    InspectorAddress,
    InspectorConsignment,
    InspectorEntry,
    InspectorReturn,
    InspectorReturnEntry,
    InspectorSnapshot,
    LAST_LMS_ORDER_KEY,
    orderFilesPath,
    runHacInspector
} from '../files/hacFileApi';
import {
    CommerceSession,
    LAST_ORDER_KEY,
    collectionGroupTitle,
    commerceOrder,
    isCiamLoggedIn,
    parseCommerceError
} from '../../commerce/commerceApi';
import {
    cashPayable,
    leftoverUnpaid,
    n,
    round2,
    sgd,
    tallyReturnEntry,
    tallyReturnRequest,
    tallySnapshotOrder
} from '../../commerce/bcrsTally';

function parseOrderCodes(raw: string, limit = 10): { codes: string[]; extra: number } {
    const seen = new Set<string>();
    const codes: string[] = [];
    for (const part of raw.split(/[\s,;]+/)) {
        const code = part.trim();
        if (!code) {
            continue;
        }
        const key = code.toUpperCase();
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        if (codes.length < limit) {
            codes.push(code);
        }
    }
    return { codes, extra: Math.max(0, seen.size - codes.length) };
}

type MultiRowStatus = 'queued' | 'running' | 'done' | 'failed';

type MultiRow = {
    code: string;
    status: MultiRowStatus;
    error?: string;
    snapshot?: InspectorSnapshot;
};

const LAST_MULTI_ORDERS_KEY = 'hub.inspector.multiOrders';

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

function eachAmt(amount?: number | null, qty?: number | null): number {
    const count = n(qty);
    if (count <= 0) {
        return 0;
    }
    return round2(n(amount) / count);
}

function eachLabel(amount?: number | null, qty?: number | null, negative?: boolean): string {
    const each = eachAmt(amount, qty);
    const shown = negative && n(amount) > 0 ? `−${sgd(each)}` : sgd(each);
    return `${shown} / qty`;
}

function when(value?: string): string {
    if (!value) {
        return '—';
    }
    const date = new Date(value.includes('T') ? value : `${value}T00:00:00`);
    if (Number.isNaN(date.getTime())) {
        return value;
    }
    return date.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

async function copyText(label: string, value?: string) {
    const text = (value || '').trim();
    if (!text) {
        toast.error('Nothing to copy', label);
        return;
    }
    await navigator.clipboard.writeText(text);
    toast.success('Copied', label);
}

function readStoredSession(): CommerceSession | null {
    try {
        const raw = localStorage.getItem(COMMERCE_SESSION_KEY);
        return raw ? JSON.parse(raw) as CommerceSession : null;
    } catch {
        return null;
    }
}

function addressLines(address?: InspectorAddress | null): string {
    if (!address) {
        return '—';
    }
    return [address.name, address.line1, address.line2, [address.town, address.postalCode].filter(Boolean).join(' '), address.country, address.phone]
        .filter(Boolean)
        .join(' · ') || '—';
}

export const OrderInspector: React.FC = () => {
    const { activeEnv } = useApp();
    const env = activeEnv?.id || 'local';
    const hacFromEnv = (activeEnv as HubEnvironmentCard | null)?.hac_url || '';
    const { session } = useCommerceSession();
    const [searchParams] = useSearchParams();
    const queryOrder = (searchParams.get('order') || '').trim();
    const loggedIn = isCiamLoggedIn(session);

    const [mode, setMode] = useState<'single' | 'multi'>('single');
    const [orderCode, setOrderCode] = useState(
        queryOrder
        || (typeof sessionStorage !== 'undefined' ? (sessionStorage.getItem(LAST_ORDER_KEY) || sessionStorage.getItem(LAST_LMS_ORDER_KEY) || '') : '')
    );
    const [multiText, setMultiText] = useState(
        typeof sessionStorage !== 'undefined' ? (sessionStorage.getItem(LAST_MULTI_ORDERS_KEY) || '') : ''
    );
    const [hacUrl, setHacUrl] = useState('');
    const [headless, setHeadless] = useState(true);
    const [fetchOcc, setFetchOcc] = useState(false);
    const [busy, setBusy] = useState(false);
    const [snapshot, setSnapshot] = useState<InspectorSnapshot | null>(null);
    const [dumpError, setDumpError] = useState('');
    const [dumpLog, setDumpLog] = useState('');
    const [order, setOrder] = useState<Record<string, unknown> | null>(null);
    const [occError, setOccError] = useState('');
    const [multiRows, setMultiRows] = useState<MultiRow[]>([]);
    const [multiProgress, setMultiProgress] = useState('');
    const autoRan = useRef(false);
    const stopMulti = useRef(false);

    useEffect(() => {
        setHacUrl(hacFromEnv);
    }, [hacFromEnv]);

    useEffect(() => {
        if (queryOrder) {
            setOrderCode(queryOrder);
            setMode('single');
        }
    }, [queryOrder]);

    const inspect = async (code = orderCode) => {
        const orderId = code.trim();
        if (!orderId) {
            toast.error('Order code required');
            return;
        }
        setBusy(true);
        setDumpError('');
        setOccError('');
        sessionStorage.setItem(LAST_LMS_ORDER_KEY, orderId);
        sessionStorage.setItem(LAST_ORDER_KEY, orderId);
        try {
            const jobs: Array<Promise<void>> = [];
            jobs.push((async () => {
                const result = await runHacInspector({ env, hacUrl: hacUrl.trim() || undefined, orderCode: orderId, headless });
                setDumpLog(result.output || result.error || '');
                if (result.ok && result.snapshot?.code) {
                    setSnapshot(result.snapshot);
                } else {
                    setSnapshot(null);
                    setDumpError(result.error || result.snapshot?.error || 'Hybris dump failed');
                }
            })());
            if (fetchOcc) {
                jobs.push((async () => {
                    const occSession = session && loggedIn ? session : readStoredSession();
                    if (!occSession || !isCiamLoggedIn(occSession)) {
                        setOrder(null);
                        setOccError('Commerce login required for OCC JSON.');
                        return;
                    }
                    try {
                        setOrder(await commerceOrder(occSession, orderId, 'FULL'));
                    } catch (error) {
                        setOrder(null);
                        setOccError(parseCommerceError(error));
                    }
                })());
            } else {
                setOrder(null);
            }
            await Promise.all(jobs);
            toast.success('Inspect finished', orderId);
        } catch (error) {
            setDumpError(parseError(error));
            toast.error('Inspect failed', parseError(error));
        } finally {
            setBusy(false);
        }
    };

    const inspectMany = async () => {
        const parsed = parseOrderCodes(multiText);
        if (parsed.codes.length === 0) {
            toast.error('Paste at least one order number');
            return;
        }
        if (parsed.extra > 0) {
            toast.success(`Inspecting first 10`, `${parsed.extra} extra ignored`);
        }
        sessionStorage.setItem(LAST_MULTI_ORDERS_KEY, parsed.codes.join('\n'));
        setMultiText(parsed.codes.join('\n'));
        stopMulti.current = false;
        setBusy(true);
        setDumpError('');
        setDumpLog('');
        const start: MultiRow[] = parsed.codes.map(code => ({ code, status: 'queued' }));
        setMultiRows(start);
        let done = 0;
        let failed = 0;
        for (let index = 0; index < parsed.codes.length; index += 1) {
            if (stopMulti.current) {
                setMultiRows(current => current.map(row => row.status === 'queued' ? { ...row, status: 'failed', error: 'Stopped' } : row));
                break;
            }
            const code = parsed.codes[index];
            setMultiProgress(`Inspecting ${index + 1} / ${parsed.codes.length} · ${code}`);
            setMultiRows(current => current.map(row => row.code === code ? { ...row, status: 'running', error: undefined } : row));
            try {
                const result = await runHacInspector({ env, hacUrl: hacUrl.trim() || undefined, orderCode: code, headless });
                setDumpLog(result.output || result.error || '');
                if (result.ok && result.snapshot?.code) {
                    done += 1;
                    setMultiRows(current => current.map(row => row.code === code ? { ...row, status: 'done', snapshot: result.snapshot, error: undefined } : row));
                } else {
                    failed += 1;
                    setMultiRows(current => current.map(row => row.code === code
                        ? { ...row, status: 'failed', error: result.error || result.snapshot?.error || 'Hybris dump failed' }
                        : row));
                }
            } catch (error) {
                failed += 1;
                setMultiRows(current => current.map(row => row.code === code ? { ...row, status: 'failed', error: parseError(error) } : row));
            }
        }
        setMultiProgress('');
        setBusy(false);
        toast.success('Multi inspect finished', `${done} dumped · ${failed} failed`);
    };

    const openFull = (row: MultiRow) => {
        setMode('single');
        setOrderCode(row.code);
        sessionStorage.setItem(LAST_ORDER_KEY, row.code);
        sessionStorage.setItem(LAST_LMS_ORDER_KEY, row.code);
        if (row.snapshot) {
            setSnapshot(row.snapshot);
            setDumpError('');
        } else {
            void inspect(row.code);
        }
    };

    useEffect(() => {
        if (autoRan.current || searchParams.get('auto') !== '1') {
            return;
        }
        const orderId = (queryOrder || orderCode).trim();
        if (!orderId) {
            return;
        }
        autoRan.current = true;
        void inspect(orderId);
    }, [queryOrder, orderCode, searchParams]);

    const consignments = snapshot?.consignments || [];
    const returns = snapshot?.returns || [];
    const parsedCount = parseOrderCodes(multiText).codes.length;

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                        <Search className="w-5 h-5 text-primary" />
                        Order inspector
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                        {mode === 'multi'
                            ? 'Paste up to 10 order numbers. Each order is tallied first, then its returns.'
                            : 'One Hybris order: consignments, products, and returns. Each return line shows whether product, discounts, BCRS, CR, EVS and 2C2P tally.'}
                    </p>
                </div>
                <div className="inline-flex rounded-full border overflow-hidden text-xs font-bold">
                    <button
                        type="button"
                        className={`px-3 py-1.5 ${mode === 'single' ? 'bg-foreground text-background' : 'bg-card text-muted-foreground'}`}
                        onClick={() => setMode('single')}
                    >
                        Single
                    </button>
                    <button
                        type="button"
                        className={`px-3 py-1.5 ${mode === 'multi' ? 'bg-foreground text-background' : 'bg-card text-muted-foreground'}`}
                        onClick={() => setMode('multi')}
                    >
                        Multi
                    </button>
                </div>
            </div>

            <section className="border rounded-xl bg-card p-4 space-y-3">
                {mode === 'single' ? (
                    <div className="grid md:grid-cols-[1fr_220px_auto] gap-2 items-end">
                        <label className="space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">ORDER_CODE</span>
                            <input
                                value={orderCode}
                                onChange={e => setOrderCode(e.target.value)}
                                onKeyDown={e => {
                                    if (e.key === 'Enter') {
                                        void inspect();
                                    }
                                }}
                                placeholder="C2609222004"
                                className="w-full p-2 text-xs border rounded-lg font-mono"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">HAC URL</span>
                            <input value={hacUrl} onChange={e => setHacUrl(e.target.value)} className="w-full p-2 text-xs border rounded-lg font-mono" />
                        </label>
                        <button type="button" disabled={busy} onClick={() => void inspect()} className="px-4 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1">
                            {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                            Inspect
                        </button>
                    </div>
                ) : (
                    <div className="grid md:grid-cols-[1fr_220px] gap-2 items-start">
                        <label className="space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">ORDER NUMBERS (MAX 10)</span>
                            <textarea
                                value={multiText}
                                onChange={e => setMultiText(e.target.value)}
                                placeholder={'NC2610024002\nNC2610023881'}
                                className="w-full min-h-[96px] p-2 text-xs border rounded-lg font-mono"
                            />
                            <span className="text-[10px] text-muted-foreground">{parsedCount} unique order{parsedCount === 1 ? '' : 's'} ready</span>
                        </label>
                        <div className="space-y-2">
                            <label className="space-y-1 block">
                                <span className="text-[10px] font-bold uppercase text-muted-foreground">HAC URL</span>
                                <input value={hacUrl} onChange={e => setHacUrl(e.target.value)} className="w-full p-2 text-xs border rounded-lg font-mono" />
                            </label>
                            <div className="flex flex-wrap gap-2">
                                <button type="button" disabled={busy} onClick={() => void inspectMany()} className="px-4 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1">
                                    {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                                    Inspect {parsedCount || 0}
                                </button>
                                {busy && mode === 'multi' ? (
                                    <button
                                        type="button"
                                        onClick={() => { stopMulti.current = true; }}
                                        className="px-3 py-2 border text-xs font-bold rounded-lg"
                                    >
                                        Stop
                                    </button>
                                ) : null}
                            </div>
                            {multiProgress ? <p className="text-[11px] text-muted-foreground">{multiProgress}</p> : null}
                        </div>
                    </div>
                )}
                <div className="flex flex-wrap gap-4 text-xs">
                    <label className="flex items-center gap-2">
                        <input type="checkbox" checked={headless} onChange={e => setHeadless(e.target.checked)} />
                        Headless HAC
                    </label>
                    {mode === 'single' ? (
                        <>
                            <label className="flex items-center gap-2">
                                <input type="checkbox" checked={fetchOcc} onChange={e => setFetchOcc(e.target.checked)} />
                                Also OCC JSON {loggedIn ? '' : '(needs login)'}
                            </label>
                            <Link to={orderFilesPath(orderCode, { auto: false })} className="text-primary font-semibold">Order files</Link>
                            <Link to={`/sap/emails?order=${encodeURIComponent(orderCode.trim())}`} className="text-primary font-semibold">Emails</Link>
                            <Link to={`/sap/promo-notify?order=${encodeURIComponent(orderCode.trim())}`} className="text-primary font-semibold">Promo emails</Link>
                            <Link to={`/sap/documents?order=${encodeURIComponent(orderCode.trim())}`} className="text-primary font-semibold">Documents</Link>
                        </>
                    ) : (
                        <span className="text-muted-foreground">HAC dump only · orders run one after another</span>
                    )}
                </div>
                {mode === 'single' && dumpError && <p className="text-[11px] text-rose-700">{dumpError}</p>}
            </section>

            {mode === 'multi' && (
                <MultiBatchView rows={multiRows} onOpenFull={openFull} />
            )}

            {mode === 'single' && snapshot && (
                <>
                    <OrderCard snapshot={snapshot} />
                    <section className="space-y-3">
                        <h3 className="text-sm font-bold">Consignments ({consignments.length})</h3>
                        {consignments.length === 0 && <p className="text-xs text-muted-foreground">No consignments split yet.</p>}
                        {consignments.map((consignment, index) => (
                            <ConsignmentCard key={consignment.code || index} index={index + 1} consignment={consignment} />
                        ))}
                    </section>
                    <section className="space-y-3">
                        <h3 className="text-sm font-bold">Return requests ({returns.length})</h3>
                        {returns.length === 0 ? (
                            <p className="text-xs text-muted-foreground border rounded-xl bg-card p-4">No return / cancel requests on this order.</p>
                        ) : returns.map((request, index) => (
                            <ReturnCard key={request.code || index} request={request} />
                        ))}
                    </section>
                </>
            )}

            {mode === 'single' && fetchOcc && (
                <section className="border rounded-xl bg-card p-4 space-y-2">
                    <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold">OCC JSON</h3>
                        {order && (
                            <button type="button" onClick={() => void copyText('OCC JSON', JSON.stringify(order, null, 2))} className="px-2 py-1 border text-[11px] font-bold rounded-lg">Copy</button>
                        )}
                    </div>
                    <pre className="text-[11px] whitespace-pre-wrap font-mono bg-muted/40 rounded-lg p-3 max-h-[280px] overflow-auto">
                        {order ? JSON.stringify(order, null, 2) : (occError || 'OCC not loaded.')}
                    </pre>
                </section>
            )}

            {dumpLog && (
                <details className="border rounded-xl bg-card p-4">
                    <summary className="text-sm font-bold cursor-pointer">HAC log</summary>
                    <pre className="text-[10px] whitespace-pre-wrap font-mono bg-muted/40 rounded-lg p-3 max-h-[200px] overflow-auto mt-2">{dumpLog}</pre>
                </details>
            )}
        </div>
    );
};

function orderDiscountTotal(snapshot: InspectorSnapshot): number {
    return n(snapshot.productDiscount) || round2(n(snapshot.tenantDiscount) + n(snapshot.cagDiscount) + n(snapshot.promoDiscount));
}

function rowTally(row: MultiRow) {
    const returns = row.snapshot?.returns || [];
    const order = row.snapshot ? tallySnapshotOrder(row.snapshot) : null;
    const returnTallies = returns.map(request => tallyReturnRequest(request));
    const returnsOk = returnTallies.filter(item => item.ok).length;
    const returnsPending = returnTallies.filter(item => item.pending).length;
    const returnsMiss = returnTallies.filter(item => !item.ok && !item.pending).length;
    const overall = Boolean(order?.ok) && returnsMiss === 0 && returnsPending === 0;
    return { order, returnTallies, returnsOk, returnsPending, returnsMiss, overall };
}

function MultiBatchView({ rows, onOpenFull }: { rows: MultiRow[]; onOpenFull: (row: MultiRow) => void }) {
    if (rows.length === 0) {
        return (
            <p className="text-xs text-muted-foreground border rounded-xl bg-card p-4">
                Paste order numbers and inspect. Each order is checked first, then its returns.
            </p>
        );
    }
    const dumped = rows.filter(row => row.status === 'done' && row.snapshot);
    const tallied = dumped.filter(row => rowTally(row).overall).length;
    const failed = rows.filter(row => row.status === 'failed').length;
    const running = rows.some(row => row.status === 'running' || row.status === 'queued');
    const paid = round2(dumped.reduce((sum, row) => sum + n(row.snapshot?.payable ?? row.snapshot?.totalPrice), 0));
    const discounts = round2(dumped.reduce((sum, row) => sum + orderDiscountTotal(row.snapshot as InspectorSnapshot), 0));
    const cr = round2(dumped.reduce((sum, row) => sum + n(row.snapshot?.redeemedCR), 0));
    const evs = round2(dumped.reduce((sum, row) => sum + n(row.snapshot?.skytrax), 0));
    const firstMiss = rows.findIndex(row => row.status === 'done' && !rowTally(row).overall);
    const openIndex = firstMiss >= 0 ? firstMiss : rows.findIndex(row => row.status === 'done');
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                <div className="border rounded-xl bg-card p-3">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Batch result</p>
                    <p className="text-sm font-bold">{running ? `${tallied} tallied so far` : `${tallied} / ${rows.length} tallied`}</p>
                    {failed > 0 ? <p className="text-[10px] text-rose-700">{failed} dump failed</p> : null}
                </div>
                <div className="border rounded-xl bg-card p-3">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">2C2P spent</p>
                    <p className="text-sm font-bold font-mono">{sgd(paid)}</p>
                </div>
                <div className="border rounded-xl bg-card p-3">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Discounts</p>
                    <p className="text-sm font-bold font-mono">{moneyNeg(discounts)}</p>
                </div>
                <div className="border rounded-xl bg-card p-3">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">CR</p>
                    <p className="text-sm font-bold font-mono">{moneyNeg(cr)}</p>
                </div>
                <div className="border rounded-xl bg-card p-3">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">SkyTrax</p>
                    <p className="text-sm font-bold font-mono">{moneyNeg(evs)}</p>
                </div>
            </div>
            <p className="text-[11px] text-muted-foreground">Order is checked first. Expand a row for return tally. Open full inspector for line qty amounts.</p>
            <div className="border rounded-xl bg-card overflow-hidden">
                <div className="hidden lg:grid grid-cols-[minmax(0,1.3fr)_repeat(5,minmax(0,1fr))_110px_130px] gap-2 px-3 py-2 text-[10px] uppercase tracking-wide text-muted-foreground border-b bg-muted/40">
                    <span>Order</span>
                    <span className="text-right">2C2P</span>
                    <span className="text-right">Discount</span>
                    <span className="text-right">CR</span>
                    <span className="text-right">SkyTrax</span>
                    <span className="text-right">BCRS</span>
                    <span>Returns</span>
                    <span>Result</span>
                </div>
                {rows.map((row, index) => (
                    <MultiOrderRow key={row.code} row={row} defaultOpen={index === openIndex} onOpenFull={onOpenFull} />
                ))}
            </div>
        </div>
    );
}

function MultiOrderRow({ row, defaultOpen, onOpenFull }: { row: MultiRow; defaultOpen: boolean; onOpenFull: (row: MultiRow) => void }) {
    const [open, setOpen] = useState(defaultOpen);
    useEffect(() => {
        if (defaultOpen) {
            setOpen(true);
        }
    }, [defaultOpen]);
    const snapshot = row.snapshot;
    const tally = rowTally(row);
    const returns = snapshot?.returns || [];
    const paid = n(snapshot?.payable ?? snapshot?.totalPrice);
    const disc = snapshot ? orderDiscountTotal(snapshot) : 0;
    let returnsLabel = '—';
    if (row.status === 'done') {
        returnsLabel = returns.length === 0
            ? 'None'
            : `${returns.length} · ${tally.returnsOk} ok${tally.returnsMiss ? `, ${tally.returnsMiss} miss` : ''}${tally.returnsPending ? `, ${tally.returnsPending} pending` : ''}`;
    }
    return (
        <details
            open={open}
            onToggle={event => setOpen((event.target as HTMLDetailsElement).open)}
            className="border-t"
        >
            <summary className="cursor-pointer list-none px-3 py-3 grid gap-2 lg:grid-cols-[minmax(0,1.3fr)_repeat(5,minmax(0,1fr))_110px_130px] items-center [&::-webkit-details-marker]:hidden">
                <span>
                    <span className="font-mono text-sm font-bold">{row.code}</span>
                    <span className="block text-[11px] text-muted-foreground">
                        {row.status === 'running' ? 'Inspecting…' : row.status === 'queued' ? 'Waiting' : snapshot?.status || row.error || '—'}
                    </span>
                </span>
                <span className="text-right font-mono text-xs">{row.status === 'done' ? sgd(paid) : '—'}</span>
                <span className="text-right font-mono text-xs hidden lg:block">{row.status === 'done' ? moneyNeg(disc) : '—'}</span>
                <span className="text-right font-mono text-xs hidden lg:block">{row.status === 'done' ? moneyNeg(snapshot?.redeemedCR) : '—'}</span>
                <span className="text-right font-mono text-xs hidden lg:block">{row.status === 'done' ? moneyNeg(snapshot?.skytrax) : '—'}</span>
                <span className="text-right font-mono text-xs hidden lg:block">{row.status === 'done' ? sgd(snapshot?.bcrs) : '—'}</span>
                <span className="text-[11px]">{returnsLabel}</span>
                <span>
                    {row.status === 'running' ? (
                        <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide">
                            <RefreshCw className="w-3 h-3 animate-spin" /> Running
                        </span>
                    ) : row.status === 'queued' ? (
                        <span className="inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Waiting</span>
                    ) : row.status === 'failed' ? (
                        <span className="inline-flex items-center rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Failed</span>
                    ) : (
                        <TallyMark ok={tally.overall} />
                    )}
                </span>
            </summary>
            {row.status === 'failed' ? (
                <p className="px-3 pb-3 text-[11px] text-rose-700">{row.error}</p>
            ) : snapshot ? (
                <div className="px-3 pb-3 space-y-2 bg-muted/20">
                    <div className={`rounded-lg border px-3 py-2 ${tally.order?.ok ? 'border-emerald-200 bg-emerald-50' : 'border-rose-200 bg-rose-50'}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-bold">1. Order</p>
                            <TallyMark ok={Boolean(tally.order?.ok)} />
                        </div>
                        <div className="grid sm:grid-cols-2 gap-x-6 text-[11px] mt-1">
                            <div className="flex justify-between gap-3"><span className="text-muted-foreground">Product</span><span className="font-mono">{sgd(snapshot.subtotal)}</span></div>
                            <div className="flex justify-between gap-3"><span className="text-muted-foreground">Discount</span><span className="font-mono">{moneyNeg(disc)}</span></div>
                            <div className="flex justify-between gap-3"><span className="text-muted-foreground">CR</span><span className="font-mono">{moneyNeg(snapshot.redeemedCR)}</span></div>
                            <div className="flex justify-between gap-3"><span className="text-muted-foreground">SkyTrax</span><span className="font-mono">{moneyNeg(snapshot.skytrax)}</span></div>
                            <div className="flex justify-between gap-3"><span className="text-muted-foreground">BCRS</span><span className="font-mono">{sgd(snapshot.bcrs)}</span></div>
                            <div className="flex justify-between gap-3"><span className="text-muted-foreground">2C2P paid</span><span className="font-mono font-bold">{sgd(paid)}</span></div>
                        </div>
                        {tally.order && !tally.order.ok ? (
                            <p className="text-[11px] text-rose-800 mt-1">Expected {sgd(tally.order.expected)} vs Hybris {sgd(tally.order.actual)} · gap {sgd(Math.abs(tally.order.gap))}</p>
                        ) : (
                            <p className="text-[11px] text-muted-foreground mt-1">Product − discounts + BCRS − CR − EVS matches Hybris 2C2P.</p>
                        )}
                    </div>
                    {returns.length === 0 ? (
                        <p className="text-[11px] text-muted-foreground px-1">No returns on this order.</p>
                    ) : returns.map((request, index) => {
                        const item = tally.returnTallies[index];
                        const skipped = Boolean(item?.entries.some(entry => entry.skipped));
                        return (
                            <div
                                key={request.code || index}
                                className={`rounded-lg border px-3 py-2 ${item?.pending ? 'border-amber-200 bg-amber-50' : item?.ok ? 'border-emerald-200 bg-emerald-50' : 'border-rose-200 bg-rose-50'}`}
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-xs font-bold">
                                        {index + 2}. Return {request.code || '—'}
                                        {skipped ? ' · BCRS skipped' : ''}
                                    </p>
                                    <TallyMark ok={Boolean(item?.ok)} pending={item?.pending} />
                                </div>
                                <div className="flex flex-wrap gap-1.5 mt-1">
                                    <Chip label="2C2P" value={sgd(request.refundTotal)} tone="total" />
                                    <Chip label="CR" value={sgd(request.appliedCR)} tone="cr" />
                                    <Chip label="EVS" value={sgd(request.skytrax)} tone="evs" />
                                    <Chip label="BCRS" value={sgd(request.bcrs)} tone="bcrs" />
                                </div>
                                {item && !item.ok && !item.pending ? (
                                    <p className="text-[11px] text-rose-800 mt-1">Expected {sgd(item.expected)} vs Hybris {sgd(item.paid)} · gap {sgd(Math.abs(item.gap))}</p>
                                ) : skipped ? (
                                    <p className="text-[11px] text-muted-foreground mt-1">BCRS was skipped on this return. 2C2P is not expected to include the deposit.</p>
                                ) : null}
                            </div>
                        );
                    })}
                    <button type="button" onClick={() => onOpenFull(row)} className="text-[11px] font-bold text-primary">
                        Open full inspector
                    </button>
                </div>
            ) : null}
        </details>
    );
}

function splitMoney(input: {
    product?: number | null;
    tenant?: number | null;
    cag?: number | null;
    promo?: number | null;
    discounts?: number | null;
    cr?: number | null;
    evs?: number | null;
    bcrs?: number | null;
    bcrsPaidViaCr?: number | null;
    bcrsPaidViaEvs?: number | null;
    unpaidBcrs?: number | null;
    cash?: number | null;
    delivery?: number | null;
    tax?: number | null;
    crPoints?: number | null;
}) {
    const product = n(input.product);
    const tenant = n(input.tenant);
    const cag = n(input.cag);
    const promo = n(input.promo);
    const discounts = n(input.discounts) || round2(tenant + cag + promo);
    const net = round2(Math.max(0, product - discounts));
    const cr = n(input.cr);
    const evs = n(input.evs);
    const bcrs = n(input.bcrs);
    const crProduct = round2(Math.min(cr, net));
    const afterCr = round2(Math.max(0, net - crProduct));
    const evsProduct = round2(Math.min(evs, afterCr));
    const cashProduct = round2(Math.max(0, afterCr - evsProduct));
    const crLeft = round2(Math.max(0, cr - crProduct));
    const evsLeft = round2(Math.max(0, evs - evsProduct));
    const persisted = input.bcrsPaidViaCr != null || input.bcrsPaidViaEvs != null || input.unpaidBcrs != null;
    const crBcrs = persisted ? n(input.bcrsPaidViaCr) : round2(Math.min(crLeft, bcrs));
    const afterBcrsCr = round2(Math.max(0, bcrs - crBcrs));
    const evsBcrs = persisted ? n(input.bcrsPaidViaEvs) : round2(Math.min(evsLeft, afterBcrsCr));
    const cashBcrs = persisted && input.unpaidBcrs != null
        ? n(input.unpaidBcrs)
        : round2(Math.max(0, afterBcrsCr - evsBcrs));
    const derivedCash = round2(cashProduct + cashBcrs + n(input.delivery) + n(input.tax));
    const cashTotal = input.cash != null ? n(input.cash) : derivedCash;
    return {
        product,
        tenant,
        cag,
        promo,
        net,
        crProduct,
        evsProduct,
        cashProduct,
        bcrs,
        crBcrs,
        evsBcrs,
        cashBcrs,
        crTotal: cr,
        evsTotal: evs,
        crPoints: input.crPoints,
        delivery: n(input.delivery),
        tax: n(input.tax),
        cashTotal,
        derivedCash
    };
}

type Split = ReturnType<typeof splitMoney>;

function MoneyBooks({
    title,
    qty,
    unit,
    split,
    note,
    bcrsNotReturned,
    bcrsSkipped,
    skipLoss
}: {
    title?: string;
    qty?: number | null;
    unit?: number | null;
    split: Split;
    note?: string;
    bcrsNotReturned?: boolean;
    bcrsSkipped?: boolean;
    skipLoss?: { cr: number; evs: number; cash: number };
}) {
    return (
        <div className="space-y-2">
            {title || (n(qty) > 0 && n(unit) > 0) ? (
                <p className="text-xs font-semibold">
                    {title || ''}
                    {n(qty) > 0 && n(unit) > 0 ? <span className="font-normal text-muted-foreground"> {qty} × {sgd(unit)}</span> : null}
                </p>
            ) : null}
            <div className="grid md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg border p-3 space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wide">Product</p>
                    <Amt label="Product total" value={split.product} qty={qty} />
                    <Amt label="Tenant discount" value={split.tenant} negative qty={qty} />
                    {split.cag > 0.009 ? <Amt label="CAG discount" value={split.cag} negative qty={qty} /> : null}
                    {split.promo > 0.009 ? <Amt label="Promo discount" value={split.promo} negative qty={qty} /> : null}
                    <Amt label="CR on product" value={split.crProduct} negative qty={qty} />
                    <Amt label="EVS on product" value={split.evsProduct} negative qty={qty} />
                    <div className="border-t pt-1">
                        <Amt label="2C2P product" value={split.cashProduct} strong qty={qty} />
                    </div>
                </div>
                <div className={`rounded-lg border p-3 space-y-1 ${bcrsSkipped ? 'border-amber-300 bg-amber-50' : 'border-amber-300 bg-amber-50'}`}>
                    <p className="text-[10px] font-bold uppercase tracking-wide flex flex-wrap items-center gap-1.5">
                        BCRS
                        {bcrsSkipped ? (
                            <span className="rounded bg-amber-600 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                                Skipped
                            </span>
                        ) : bcrsNotReturned ? (
                            <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                                Not returned
                            </span>
                        ) : null}
                    </p>
                    <Amt label="BCRS deposit" value={split.bcrs} qty={qty} />
                    {bcrsSkipped && skipLoss ? (
                        <>
                            {skipLoss.cr > 0.009 ? <Amt label="Lost BCRS via CR" value={skipLoss.cr} qty={qty} /> : null}
                            {skipLoss.evs > 0.009 ? <Amt label="Lost BCRS via EVS" value={skipLoss.evs} qty={qty} /> : null}
                            {skipLoss.cash > 0.009 ? <Amt label="Lost BCRS via 2C2P" value={skipLoss.cash} qty={qty} /> : null}
                            <div className="border-t pt-1">
                                <Amt label="BCRS refunded" value={0} strong qty={qty} />
                            </div>
                        </>
                    ) : (
                        <>
                            <Amt label="CR on BCRS" value={split.crBcrs} negative qty={qty} />
                            <Amt label="EVS on BCRS" value={split.evsBcrs} negative qty={qty} />
                            <div className="border-t pt-1">
                                <Amt label="2C2P BCRS" value={split.cashBcrs} strong qty={qty} />
                            </div>
                        </>
                    )}
                </div>
                <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wide">Totals</p>
                    <Amt label="Total CR" value={split.crTotal} negative qty={qty} />
                    {n(split.crPoints) > 0 ? <Amt label="CR points" value={split.crPoints} points qty={qty} /> : null}
                    <Amt label="Total EVS" value={split.evsTotal} negative qty={qty} />
                    {split.delivery > 0.009 ? <Amt label="Delivery" value={split.delivery} /> : null}
                    {split.tax > 0.009 ? <Amt label="Tax" value={split.tax} /> : null}
                    <div className="border-t pt-1">
                        <Amt label="Total 2C2P" value={split.cashTotal} strong qty={qty} />
                    </div>
                </div>
            </div>
            {note ? <p className="text-[11px] text-muted-foreground">{note}</p> : null}
        </div>
    );
}

function discountSum(row: { discountTotal?: number | null; tenantDiscount?: number | null; cagDiscount?: number | null; promoDiscount?: number | null }): number {
    const bundled = n(row.discountTotal);
    if (bundled > 0.009) {
        return bundled;
    }
    return round2(n(row.tenantDiscount) + n(row.cagDiscount) + n(row.promoDiscount));
}

function orderBcrs(snapshot: InspectorSnapshot) {
    const deposit = n(snapshot.bcrs);
    const persisted = n(snapshot.bcrsPaidViaCr) > 0.009 || n(snapshot.bcrsPaidViaEvs) > 0.009 || snapshot.unpaidBcrs != null;
    const discounts = n(snapshot.productDiscount) || (n(snapshot.tenantDiscount) + n(snapshot.cagDiscount) + n(snapshot.promoDiscount));
    const productBefore = Math.max(0, n(snapshot.subtotal) - discounts);
    const cover = persisted
        ? { paidCr: n(snapshot.bcrsPaidViaCr), paidEvs: n(snapshot.bcrsPaidViaEvs), unpaid: snapshot.unpaidBcrs != null ? n(snapshot.unpaidBcrs) : round2(Math.max(0, deposit - n(snapshot.bcrsPaidViaCr) - n(snapshot.bcrsPaidViaEvs))) }
        : leftoverUnpaid(productBefore, n(snapshot.redeemedCR), n(snapshot.skytrax), deposit);
    const payable = cashPayable({
        product: snapshot.subtotal,
        discounts,
        bcrs: deposit,
        cr: snapshot.redeemedCR,
        evs: snapshot.skytrax,
        delivery: snapshot.deliveryCost,
        tax: snapshot.totalTax
    });
    return { ...cover, deposit, payable, net: productBefore };
}

function entryPayable(entry: InspectorEntry) {
    const deposit = n(entry.bcrs);
    const discounts = discountSum(entry);
    const unpaid = entry.unpaidBcrs != null
        ? n(entry.unpaidBcrs)
        : round2(Math.max(0, deposit - n(entry.bcrsPaidViaCr) - n(entry.bcrsPaidViaEvs)));
    const payable = cashPayable({
        product: entry.totalPrice,
        discounts,
        bcrs: deposit,
        cr: entry.appliedCR,
        evs: entry.evs
    });
    return { unpaid, payable, paidCr: n(entry.bcrsPaidViaCr), paidEvs: n(entry.bcrsPaidViaEvs), deposit, discounts };
}

function consignmentPayable(consignment: InspectorConsignment) {
    const entries = consignment.entries || [];
    const deposit = n(consignment.bcrs) || round2(entries.reduce((sum, entry) => sum + n(entry.bcrs), 0));
    const discounts = discountSum(consignment);
    const unpaid = consignment.unpaidBcrs != null
        ? n(consignment.unpaidBcrs)
        : round2(entries.reduce((sum, entry) => sum + entryPayable(entry).unpaid, 0));
    const net = round2(Math.max(0, n(consignment.productTotal) - discounts));
    const payable = cashPayable({
        product: consignment.productTotal,
        discounts,
        bcrs: deposit,
        cr: consignment.appliedCR,
        evs: consignment.evs,
        delivery: consignment.deliveryCost
    });
    return { unpaid, payable, paidCr: n(consignment.bcrsPaidViaCr), paidEvs: n(consignment.bcrsPaidViaEvs), deposit, discounts, net };
}

function returnEntryUnpaid(entry: InspectorReturnEntry) {
    if (entry.unpaidBcrs != null) {
        return n(entry.unpaidBcrs);
    }
    return round2(Math.max(0, n(entry.bcrs) - n(entry.bcrsPaidViaCr) - n(entry.bcrsPaidViaEvs)));
}

function returnEntryPayable(entry: InspectorReturnEntry, request?: InspectorReturn) {
    const unpaid = returnEntryUnpaid(entry);
    const paid = n(entry.paidToCustomer);
    const skipped = entry.refundBcrs === false || (request?.refundBcrs === false && entry.refundBcrs !== true);
    const payable = !skipped && paid < 0.009 && unpaid > 0.009 ? unpaid : paid;
    return { unpaid: skipped ? 0 : unpaid, payable };
}

function returnPayable(request: InspectorReturn) {
    const entries = request.entries || [];
    const cash = n(request.refundTotal);
    const skipped = request.refundBcrs === false
        || entries.some(entry => entry.refundBcrs === false);
    if (skipped) {
        return { unpaid: 0, payable: cash };
    }
    const unpaid = request.unpaidBcrs != null
        ? n(request.unpaidBcrs)
        : round2(entries.reduce((sum, entry) => sum + returnEntryUnpaid(entry), 0) || Math.max(0, n(request.bcrs) - n(request.bcrsPaidViaCr) - n(request.bcrsPaidViaEvs)));
    const payable = cash < 0.009 && unpaid > 0.009 ? unpaid : cash;
    return { unpaid, payable };
}

function ReturnLoss({
    request,
    entries,
    totals
}: {
    request: InspectorReturn;
    entries: InspectorReturnEntry[];
    totals: { unpaid: number; payable: number };
}) {
    const bcrs = n(request.bcrs) || round2(entries.reduce((sum, entry) => sum + n(entry.bcrs), 0));
    const tally = tallyReturnRequest(request);
    const skippedOnPurpose = tally.entries.some(entry => entry.skipped);
    const lostCr = n(request.lostBcrsViaCr) || round2(tally.entries.reduce((sum, entry) => sum + entry.lostBcrsViaCr, 0));
    const lostEvs = n(request.lostBcrsViaEvs) || round2(tally.entries.reduce((sum, entry) => sum + entry.lostBcrsViaEvs, 0));
    const lostCash = n(request.lostBcrsViaAmount) || round2(tally.entries.reduce((sum, entry) => sum + entry.lostBcrsViaAmount, 0));
    const lostTotal = round2(lostCr + lostEvs + lostCash);
    if (skippedOnPurpose) {
        return (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 space-y-2 text-xs">
                <div className="flex flex-wrap gap-1.5">
                    <span className="inline-flex items-center rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        BCRS skipped
                    </span>
                </div>
                <p>
                    This return skipped BCRS. Deposit {sgd(bcrs)} is stored on the return as loss
                    {lostTotal > 0.009 ? `: CR ${sgd(lostCr)}, EVS ${sgd(lostEvs)}, 2C2P ${sgd(lostCash)}.` : '.'}
                    {' '}Hybris 2C2P is not expected to include this deposit.
                </p>
                {lostTotal > 0.009 ? (
                    <div className="rounded-md border border-amber-100 bg-white px-3 py-2 space-y-1">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-amber-950">Loss on skipped BCRS</p>
                        {lostCr > 0.009 ? <Amt label="Lost BCRS via CR" value={lostCr} /> : null}
                        {lostEvs > 0.009 ? <Amt label="Lost BCRS via EVS" value={lostEvs} /> : null}
                        {lostCash > 0.009 ? <Amt label="Lost BCRS via 2C2P" value={lostCash} /> : null}
                        <div className="border-t pt-1">
                            <Amt label="Total skipped deposit" value={bcrs} strong />
                        </div>
                    </div>
                ) : null}
            </div>
        );
    }
    const skipped = bcrs > 0.009 && n(totals.unpaid) < 0.009 && n(totals.payable) < 0.009;
    const lineCr = round2(entries.reduce((sum, entry) => sum + n(entry.appliedCR), 0));
    const requestCr = n(request.appliedCR);
    const crShort = round2(Math.max(0, lineCr - requestCr));
    const crOnBcrs = skipped ? round2(Math.min(crShort, bcrs)) : 0;
    const cashLoss = skipped ? round2(Math.max(0, bcrs - crOnBcrs)) : 0;
    const extraCr = skipped ? round2(Math.max(0, crShort - crOnBcrs)) : crShort;
    const crLoss = round2(crOnBcrs + extraCr);
    const ptsRate = requestCr > 0.009 && n(request.refundedCrPoints) > 0
        ? n(request.refundedCrPoints) / requestCr
        : 200;
    const crPtsLoss = Math.round(crLoss * ptsRate);
    if (!skipped && crLoss < 0.009) {
        return null;
    }
    const totalLoss = skipped ? bcrs : crLoss;
    return (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-3 space-y-2 text-xs">
            <div className="flex flex-wrap gap-1.5">
                {skipped ? (
                    <span className="inline-flex items-center rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        BCRS not returned
                    </span>
                ) : null}
                {crLoss > 0.009 ? (
                    <span className="inline-flex items-center rounded-full border border-violet-300 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-950">
                        CR short
                    </span>
                ) : null}
            </div>
            {skipped ? (
                <p>
                    BCRS deposit {sgd(bcrs)} was not refunded. Leftover CR {sgd(crOnBcrs)}, remaining 2C2P {sgd(cashLoss)}.
                </p>
            ) : null}
            <div className="rounded-md border border-rose-100 bg-white px-3 py-2 space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wide text-rose-900">Loss on this cancel</p>
                {cashLoss > 0.009 ? <Amt label="2C2P (remaining BCRS)" value={cashLoss} /> : null}
                {crLoss > 0.009 ? (
                    <Amt label={crPtsLoss > 0 ? `CR points (${crPtsLoss} pts)` : 'CR points'} value={crLoss} />
                ) : null}
                {skipped ? (
                    <div className="border-t pt-1">
                        <Amt label="Total (BCRS deposit)" value={totalLoss} strong />
                    </div>
                ) : null}
            </div>
        </div>
    );
}

function TallyMark({ ok, pending }: { ok: boolean; pending?: boolean }) {
    if (pending) {
        return (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-950">
                Pending payout
            </span>
        );
    }
    return ok ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
            <CheckCircle2 className="w-3 h-3" />
            Tallied
        </span>
    ) : (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
            <XCircle className="w-3 h-3" />
            Not tallied
        </span>
    );
}

function ReturnOverallTally({ request }: { request: InspectorReturn }) {
    const tally = tallyReturnRequest(request);
    const tone = tally.pending
        ? 'border-amber-200 bg-amber-50'
        : tally.ok
            ? 'border-emerald-200 bg-emerald-50'
            : 'border-rose-200 bg-rose-50';
    return (
        <div className={`rounded-lg border px-3 py-3 space-y-3 ${tone}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Return tally</p>
                    <p className="text-sm font-bold">
                        {tally.pending
                            ? `Not paid yet · expected ${sgd(tally.expected)}`
                            : tally.ok
                                ? 'Overall amounts tallied'
                                : `Overall amounts do not tally · gap ${sgd(Math.abs(tally.gap))}`}
                    </p>
                </div>
                <TallyMark ok={tally.ok} pending={tally.pending} />
            </div>
            <div className="overflow-auto rounded-md border bg-white">
                <table className="w-full text-[11px]">
                    <thead className="bg-muted/50 text-[10px] uppercase tracking-wide text-muted-foreground">
                        <tr>
                            <th className="text-left font-semibold px-2 py-1.5">Bucket</th>
                            <th className="text-right font-semibold px-2 py-1.5">Return entries</th>
                            <th className="text-right font-semibold px-2 py-1.5">Return header</th>
                            <th className="text-left font-semibold px-2 py-1.5">Result</th>
                        </tr>
                    </thead>
                    <tbody>
                        {tally.buckets.filter(bucket =>
                            bucket.label === 'Product'
                            || bucket.label === 'Expected 2C2P'
                            || bucket.label === '2C2P paid'
                            || bucket.lines > 0.009
                            || n(bucket.header) > 0.009
                            || !bucket.ok
                        ).map(bucket => (
                            <tr key={bucket.label} className="border-t">
                                <td className="px-2 py-1.5 font-semibold">{bucket.label}</td>
                                <td className="px-2 py-1.5 text-right font-mono">{sgd(bucket.lines)}</td>
                                <td className="px-2 py-1.5 text-right font-mono">{bucket.header == null ? '—' : sgd(bucket.header)}</td>
                                <td className="px-2 py-1.5">
                                    <span className={bucket.ok ? 'text-emerald-800 font-semibold' : 'text-rose-800 font-semibold'}>
                                        {bucket.ok ? 'Tallied' : 'Not tallied'}
                                    </span>
                                    {bucket.note ? <span className="text-muted-foreground"> · {bucket.note}</span> : null}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {tally.issues.length > 0 ? (
                <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                    {tally.issues.map(issue => <li key={issue}>{issue}</li>)}
                </ul>
            ) : tally.ok ? (
                <p className="text-[11px] text-muted-foreground">
                    Product − discounts + refunded BCRS − CR − EVS matches Hybris 2C2P on this return.
                </p>
            ) : null}
        </div>
    );
}

function ReturnEntryTally({
    entry,
    request,
    index,
    singleEntry
}: {
    entry: InspectorReturnEntry;
    request: InspectorReturn;
    index: number;
    singleEntry: boolean;
}) {
    const tally = tallyReturnEntry(entry, request, singleEntry);
    const tone = tally.pending
        ? 'border-amber-200'
        : tally.ok
            ? 'border-emerald-200'
            : 'border-rose-300';
    return (
        <div className={`rounded-lg border ${tone} bg-card px-3 py-3 space-y-2`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                        Return entry {index + 1} tally
                    </p>
                    <p className="text-sm font-bold">{entry.productName || entry.productCode || `Entry ${entry.entryNumber ?? index + 1}`}</p>
                    <p className="text-[11px] text-muted-foreground">
                        Qty {entry.expectedQuantity ?? 0}
                        {n(entry.unitBasePrice) > 0 ? ` × ${sgd(entry.unitBasePrice)}` : ''}
                        {entry.status ? ` · ${entry.status}` : ''}
                    </p>
                    {n(entry.expectedQuantity) > 0 ? (
                        <p className="text-[10px] text-muted-foreground mt-1">
                            Per qty · CR {eachLabel(tally.cr, entry.expectedQuantity, true)} · EVS {eachLabel(tally.evs, entry.expectedQuantity, true)} · BCRS {eachLabel(tally.originalBcrs, entry.expectedQuantity)} · 2C2P {eachLabel(tally.paid, entry.expectedQuantity)}
                        </p>
                    ) : null}
                </div>
                <TallyMark ok={tally.ok} pending={tally.pending} />
            </div>
            <div className="rounded-md border bg-muted/20 px-3 py-2 space-y-0.5 text-xs">
                {tally.steps.filter(step => step.always || step.value > 0.009).map(step => (
                    <div key={step.label} className="flex justify-between gap-3">
                        <span className="text-muted-foreground">{step.sign === '−' ? '−' : step.sign === '+' ? '+' : ''} {step.label}</span>
                        <span className="text-right">
                            <span className="font-mono">{step.sign === '−' ? moneyNeg(step.value) : sgd(step.value)}</span>
                            {n(entry.expectedQuantity) > 0 ? (
                                <span className="block text-[10px] text-muted-foreground font-mono">{eachLabel(step.value, entry.expectedQuantity, step.sign === '−')}</span>
                            ) : null}
                        </span>
                    </div>
                ))}
                <div className="flex justify-between gap-3 border-t pt-1 font-bold">
                    <span>Expected 2C2P</span>
                    <span className="text-right">
                        <span className="font-mono">{sgd(tally.expected)}</span>
                        {n(entry.expectedQuantity) > 0 ? (
                            <span className="block text-[10px] font-normal text-muted-foreground font-mono">{eachLabel(tally.expected, entry.expectedQuantity)}</span>
                        ) : null}
                    </span>
                </div>
                <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Hybris paid to customer</span>
                    <span className="text-right">
                        <span className="font-mono">{sgd(tally.paid)}</span>
                        {n(entry.expectedQuantity) > 0 ? (
                            <span className="block text-[10px] text-muted-foreground font-mono">{eachLabel(tally.paid, entry.expectedQuantity)}</span>
                        ) : null}
                    </span>
                </div>
                {!tally.ok && !tally.skipped ? (
                    <div className="flex justify-between gap-3 text-rose-800 font-semibold">
                        <span>Gap</span>
                        <span className="font-mono">{sgd(Math.abs(tally.gap))}</span>
                    </div>
                ) : null}
            </div>
            {tally.issues.length > 0 ? (
                <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                    {tally.issues.map(issue => <li key={issue}>{issue}</li>)}
                </ul>
            ) : tally.ok ? (
                <p className="text-[11px] text-muted-foreground">
                    {sgd(tally.product)} − discounts {sgd(tally.discounts)} + BCRS {sgd(tally.bcrs)} − CR {sgd(tally.cr)} − EVS {sgd(tally.evs)} = {sgd(tally.paid)}
                </p>
            ) : null}
        </div>
    );
}

function moneyNeg(value?: number | null): string {
    const amount = n(value);
    if (amount === 0) {
        return sgd(0);
    }
    return `−${sgd(Math.abs(amount))}`;
}

function gstLabel(entry: { gstAbsorbed?: boolean; gstExempt?: boolean }): string {
    if (entry.gstAbsorbed) {
        return 'GST absorbed';
    }
    if (entry.gstExempt) {
        return 'GST exempt';
    }
    return 'GST standard';
}

function displaySource(code?: string, label?: string): string {
    const value = (code || '').toUpperCase();
    if (value === 'SAP') {
        return 'Storefront (customer)';
    }
    if (value === 'SAP_CS') {
        return 'CS / SAP Backoffice';
    }
    if (value === 'FLUENT') {
        return 'Middleware';
    }
    if (value === 'MIRAKL' || value === 'TREX' || /trex|mirakl/i.test(label || '')) {
        return 'TREX';
    }
    if (label && !/mirakl/i.test(label)) {
        return label;
    }
    return value || 'Unknown';
}

function sourceTone(code?: string): string {
    const value = displaySource(code);
    if (value === 'Storefront (customer)') {
        return 'bg-emerald-100 text-emerald-900 border-emerald-200';
    }
    if (value === 'CS / SAP Backoffice') {
        return 'bg-sky-100 text-sky-900 border-sky-200';
    }
    if (value === 'Middleware') {
        return 'bg-indigo-100 text-indigo-900 border-indigo-200';
    }
    if (value === 'TREX') {
        return 'bg-orange-100 text-orange-900 border-orange-200';
    }
    return 'bg-muted text-foreground';
}

function Chip({ label, value, tone }: { label: string; value: string; tone?: 'bcrs' | 'cr' | 'evs' | 'disc' | 'total' | 'gst' | 'status' }) {
    const cls = tone === 'bcrs'
        ? 'bg-amber-100 text-amber-950 border-amber-300'
        : tone === 'cr'
            ? 'bg-violet-100 text-violet-950 border-violet-200'
            : tone === 'evs'
                ? 'bg-teal-100 text-teal-950 border-teal-200'
                : tone === 'disc'
                    ? 'bg-emerald-100 text-emerald-950 border-emerald-200'
                    : tone === 'total'
                        ? 'bg-foreground text-background border-foreground'
                        : tone === 'gst'
                            ? 'bg-sky-100 text-sky-950 border-sky-200'
                            : 'bg-muted text-foreground border-transparent';
    return (
        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cls}`}>
            <span className="opacity-70">{label}</span>
            <span className="font-mono">{value}</span>
        </span>
    );
}

function BcrsBadge({ amount, eligible }: { amount?: number; eligible?: boolean }) {
    if (!(eligible || n(amount) > 0)) {
        return null;
    }
    return (
        <span className="inline-flex items-center rounded bg-amber-200 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-950">
            BCRS{n(amount) > 0 ? ` ${sgd(amount)}` : ''}
        </span>
    );
}

function Collapsible({
    title,
    subtitle,
    chips,
    actions,
    tone,
    children
}: {
    title: React.ReactNode;
    subtitle?: React.ReactNode;
    chips?: React.ReactNode;
    actions?: React.ReactNode;
    tone?: 'return';
    children: React.ReactNode;
}) {
    const [open, setOpen] = useState(true);
    return (
        <section className="border rounded-xl bg-card overflow-hidden">
            <header className={`px-4 py-3 border-b ${tone === 'return' ? 'bg-rose-50 border-rose-100' : 'bg-muted/40'}`}>
                <div className="flex items-start gap-2">
                    <button type="button" onClick={() => setOpen(value => !value)} className="mt-0.5 text-muted-foreground shrink-0" aria-expanded={open}>
                        {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </button>
                    <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>{title}</div>
                            {actions}
                        </div>
                        {subtitle}
                        {chips}
                    </div>
                </div>
            </header>
            {open && children}
        </section>
    );
}

function OrderCard({ snapshot }: { snapshot: InspectorSnapshot }) {
    const productDisc = n(snapshot.productDiscount) || (n(snapshot.tenantDiscount) + n(snapshot.cagDiscount) + n(snapshot.promoDiscount));
    const bcrs = orderBcrs(snapshot);
    return (
        <Collapsible
            title={(
                <div>
                    <p className="text-[10px] font-bold uppercase text-muted-foreground">Order</p>
                    <p className="text-lg font-bold font-mono">{snapshot.code}</p>
                    <p className="text-xs text-muted-foreground">
                        {snapshot.status || '—'} · {snapshot.user || '—'} · {when(snapshot.placed)} · {snapshot.paymentMode || '—'}
                    </p>
                </div>
            )}
            actions={(
                <button type="button" onClick={() => void copyText('Order dump', JSON.stringify(snapshot, null, 2))} className="px-2 py-1 border text-[11px] font-bold rounded-lg inline-flex items-center gap-1">
                    <Copy className="w-3 h-3" /> Copy dump
                </button>
            )}
            chips={(
                <div className="flex flex-wrap gap-1.5">
                    <Chip label="Total" value={sgd(bcrs.payable)} tone="total" />
                    <Chip label="BCRS" value={`${sgd(snapshot.bcrs)} · ${snapshot.bcrsLines || 0} SKU`} tone="bcrs" />
                    <Chip label="CR" value={moneyNeg(snapshot.redeemedCR)} tone="cr" />
                    <Chip label="EVS" value={moneyNeg(snapshot.skytrax)} tone="evs" />
                    <Chip label="Discount" value={moneyNeg(productDisc)} tone="disc" />
                    {snapshot.gstExempt && <Chip label="GST" value="order exempt" tone="gst" />}
                </div>
            )}
        >
            <div className="p-4">
                <MoneyBooks
                    split={splitMoney({
                        product: snapshot.subtotal,
                        tenant: snapshot.tenantDiscount,
                        cag: snapshot.cagDiscount,
                        promo: snapshot.promoDiscount,
                        discounts: productDisc,
                        cr: snapshot.redeemedCR,
                        evs: snapshot.skytrax,
                        bcrs: snapshot.bcrs,
                        bcrsPaidViaCr: snapshot.bcrsPaidViaCr,
                        bcrsPaidViaEvs: snapshot.bcrsPaidViaEvs,
                        unpaidBcrs: snapshot.unpaidBcrs,
                        cash: bcrs.payable,
                        delivery: snapshot.deliveryCost,
                        tax: snapshot.totalTax,
                        crPoints: snapshot.crEarn
                    })}
                />
            </div>
        </Collapsible>
    );
}

function ConsignmentCard({ index, consignment }: { index: number; consignment: InspectorConsignment }) {
    const entries = consignment.entries || [];
    const type = collectionGroupTitle(consignment.checkoutType);
    const disc = n(consignment.discountTotal) || (n(consignment.tenantDiscount) + n(consignment.cagDiscount) + n(consignment.promoDiscount));
    const totals = consignmentPayable(consignment);
    return (
        <Collapsible
            title={(
                <div>
                    <p className="text-sm font-bold">
                        Consignment {index}: <span className="font-mono">{consignment.code || '—'}</span>
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                        {type} · delivery {consignment.deliveryMode || '—'}
                        {consignment.deliverySlot ? ` · ${consignment.deliverySlot}` : ''}
                        {consignment.trackingId ? ` · track ${consignment.trackingId}` : ''}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{addressLines(consignment.shippingAddress)}</p>
                </div>
            )}
            actions={<p className="text-xs font-semibold text-amber-700">{consignment.status || '—'}</p>}
            chips={(
                <div className="flex flex-wrap gap-1.5">
                    <Chip label="Product" value={sgd(consignment.productTotal)} />
                    <Chip label="BCRS" value={sgd(totals.deposit)} tone="bcrs" />
                    <Chip label="Discount" value={moneyNeg(disc)} tone="disc" />
                    <Chip label="CR" value={moneyNeg(consignment.appliedCR)} tone="cr" />
                    <Chip label="EVS" value={moneyNeg(consignment.evs)} tone="evs" />
                    <Chip label="2C2P" value={sgd(totals.payable)} tone="total" />
                </div>
            )}
        >
            <div className="overflow-auto">
                <p className="px-3 pt-3 text-[10px] text-muted-foreground">Each money column shows line total and the amount for one qty.</p>
                <table className="w-full text-[11px] text-left">
                    <thead className="bg-muted/30 text-muted-foreground">
                        <tr>
                            <th className="px-3 py-2 font-medium">#</th>
                            <th className="px-3 py-2 font-medium">Product</th>
                            <th className="px-3 py-2 font-medium text-right">Qty</th>
                            <th className="px-3 py-2 font-medium text-right">Unit</th>
                            <th className="px-3 py-2 font-medium text-right">Line</th>
                            <th className="px-3 py-2 font-medium text-right">Tenant</th>
                            <th className="px-3 py-2 font-medium text-right">CAG</th>
                            <th className="px-3 py-2 font-medium text-right">Promo</th>
                            <th className="px-3 py-2 font-medium">GST</th>
                            <th className="px-3 py-2 font-medium text-right">CR</th>
                            <th className="px-3 py-2 font-medium text-right">EVS</th>
                            <th className="px-3 py-2 font-medium text-right">BCRS</th>
                            <th className="px-3 py-2 font-medium text-right">Cash</th>
                        </tr>
                    </thead>
                    <tbody>
                        {entries.map((entry, row) => (
                            <EntryRow key={`${entry.entryNumber}-${row}`} entry={entry} />
                        ))}
                    </tbody>
                </table>
            </div>
        </Collapsible>
    );
}

function MoneyCell({
    value,
    qty,
    negative,
    strong,
    className
}: {
    value?: number | null;
    qty: number;
    negative?: boolean;
    strong?: boolean;
    className?: string;
}) {
    const amount = n(value);
    return (
        <td className={`px-3 py-2 text-right align-top ${strong ? 'font-semibold' : ''} ${className || ''}`}>
            <p className="font-mono">{negative ? moneyNeg(amount) : sgd(amount)}</p>
            {qty > 0 ? (
                <p className="text-[10px] text-muted-foreground font-mono whitespace-nowrap">{eachLabel(amount, qty, negative)}</p>
            ) : null}
        </td>
    );
}

function EntryRow({ entry }: { entry: InspectorEntry }) {
    const totals = entryPayable(entry);
    const qty = entry.consignmentQuantity ?? entry.quantity ?? 0;
    const bcrs = n(totals.deposit) > 0 || entry.bcrsEligible || n(entry.bcrs) > 0;
    return (
        <tr className={`border-t ${bcrs ? 'bg-amber-50/80' : ''}`}>
            <td className="px-3 py-2 font-mono align-top">{entry.entryNumber ?? '—'}</td>
            <td className="px-3 py-2 align-top">
                <p className="font-semibold flex flex-wrap items-center gap-1">
                    {entry.productName || entry.productCode || '—'}
                    <BcrsBadge amount={totals.deposit} eligible={entry.bcrsEligible || n(entry.bcrs) > 0} />
                </p>
                <p className="text-muted-foreground font-mono">
                    {entry.productCode}{entry.brand ? ` · ${entry.brand}` : ''}{entry.merchant ? ` · ${entry.merchant}` : ''}
                    {entry.offerId ? ` · ${entry.offerId}` : ''}
                </p>
                {qty > 0 ? (
                    <p className="text-[10px] text-muted-foreground mt-1">
                        Per qty · CR {eachLabel(entry.appliedCR, qty, true)} · EVS {eachLabel(entry.evs, qty, true)} · BCRS {eachLabel(totals.deposit, qty)} · 2C2P {eachLabel(totals.payable, qty)}
                    </p>
                ) : null}
            </td>
            <td className="px-3 py-2 text-right align-top">{qty}</td>
            <td className="px-3 py-2 text-right align-top font-mono">{sgd(entry.basePrice)}</td>
            <MoneyCell value={entry.totalPrice} qty={qty} strong />
            <MoneyCell value={entry.tenantDiscount} qty={qty} negative />
            <MoneyCell value={entry.cagDiscount} qty={qty} negative />
            <MoneyCell value={entry.promoDiscount} qty={qty} negative />
            <td className="px-3 py-2 align-top">{gstLabel(entry)}</td>
            <MoneyCell value={entry.appliedCR} qty={qty} negative />
            <MoneyCell value={entry.evs} qty={qty} negative />
            <MoneyCell value={totals.deposit} qty={qty} className={n(totals.deposit) > 0 ? 'font-bold text-amber-900' : ''} />
            <MoneyCell value={totals.payable} qty={qty} strong />
        </tr>
    );
}

function ReturnCard({ request }: { request: InspectorReturn }) {
    const source = displaySource(request.source, request.sourceLabel);
    const totals = returnPayable(request);
    const entries = request.entries || [];
    const tenant = n(request.tenantDiscount) || round2(entries.reduce((sum, entry) => sum + n(entry.tenantDiscount), 0));
    const cag = n(request.cagDiscount) || round2(entries.reduce((sum, entry) => sum + n(entry.cagDiscount), 0));
    const promo = n(request.promoDiscount) || round2(entries.reduce((sum, entry) => sum + n(entry.promoDiscount), 0));
    const cr = n(request.appliedCR);
    const tally = tallyReturnRequest(request);
    const bcrsSkipped = tally.entries.some(entry => entry.skipped);
    const totalSplit = splitMoney({
        product: request.entryRefundTotal,
        tenant,
        cag,
        promo,
        cr,
        evs: request.skytrax,
        bcrs: request.bcrs,
        bcrsPaidViaCr: request.bcrsPaidViaCr,
        bcrsPaidViaEvs: request.bcrsPaidViaEvs,
        unpaidBcrs: request.unpaidBcrs,
        cash: totals.payable,
        delivery: request.deliveryCost,
        crPoints: request.refundedCrPoints
    });
    return (
        <Collapsible
            tone="return"
            title={(
                <div>
                    <p className="text-sm font-bold">
                        Return {request.code || '—'} {request.fullCancellation ? '· full cancel' : '· partial'}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                        Consignment {request.consignmentCode || '—'} · {when(request.created)}
                        {request.reason ? ` · ${request.reason}` : ''}
                    </p>
                </div>
            )}
            actions={<p className="text-xs font-semibold">{request.status || '—'}</p>}
            chips={(
                <div className="flex flex-wrap gap-1.5">
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${sourceTone(request.source)}`}>
                        {source}
                    </span>
                    {bcrsSkipped ? (
                        <span className="inline-flex items-center rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                            BCRS skipped
                        </span>
                    ) : null}
                    <TallyMark ok={tally.ok} pending={tally.pending} />
                    <Chip label="2C2P" value={sgd(totals.payable)} tone="total" />
                    <Chip label="CR" value={sgd(cr)} tone="cr" />
                    <Chip label="BCRS" value={sgd(request.bcrs)} tone="bcrs" />
                </div>
            )}
        >
            <div className="p-4 space-y-4">
                <p className="text-xs">Triggered from {source}{request.comment ? ` · ${request.comment}` : ''}</p>
                <ReturnOverallTally request={request} />
                <ReturnLoss request={request} entries={entries} totals={totals} />
                {entries.map((entry, index) => {
                    const qty = entry.expectedQuantity ?? 0;
                    const line = returnEntryPayable(entry, request);
                    const lineCr = n(entry.appliedCR);
                    const lineSkipped = Boolean(tally.entries[index]?.skipped);
                    const skipLoss = tally.entries[index]
                        ? { cr: tally.entries[index].lostBcrsViaCr, evs: tally.entries[index].lostBcrsViaEvs, cash: tally.entries[index].lostBcrsViaAmount }
                        : undefined;
                    return (
                        <div key={`${entry.entryNumber}-${index}`} className="space-y-3">
                            <ReturnEntryTally entry={entry} request={request} index={index} singleEntry={entries.length === 1} />
                            <MoneyBooks
                                title={`${entry.productName || entry.productCode || 'Line'} books`}
                                qty={qty}
                                unit={entry.unitBasePrice}
                                bcrsNotReturned={!lineSkipped && n(entry.bcrs) > 0.009 && n(line.payable) < 0.009}
                                bcrsSkipped={lineSkipped}
                                skipLoss={skipLoss}
                                split={splitMoney({
                                    product: entry.refundAmount,
                                    tenant: entry.tenantDiscount,
                                    cag: entry.cagDiscount,
                                    promo: entry.promoDiscount,
                                    cr: entries.length === 1 ? cr || lineCr : lineCr,
                                    evs: entry.evs,
                                    bcrs: entry.bcrs,
                                    bcrsPaidViaCr: entry.bcrsPaidViaCr,
                                    bcrsPaidViaEvs: entry.bcrsPaidViaEvs,
                                    unpaidBcrs: entry.unpaidBcrs,
                                    cash: line.payable,
                                    crPoints: entry.refundedCrPoints
                                })}
                            />
                        </div>
                    );
                })}
                {entries.length > 1 && (
                    <MoneyBooks
                        title="Return total"
                        split={totalSplit}
                        bcrsSkipped={bcrsSkipped}
                        skipLoss={{
                            cr: round2(tally.entries.reduce((sum, entry) => sum + entry.lostBcrsViaCr, 0)),
                            evs: round2(tally.entries.reduce((sum, entry) => sum + entry.lostBcrsViaEvs, 0)),
                            cash: round2(tally.entries.reduce((sum, entry) => sum + entry.lostBcrsViaAmount, 0))
                        }}
                    />
                )}
            </div>
        </Collapsible>
    );
}

function Amt({ label, value, negative, strong, points, qty }: { label: string; value?: number | null; negative?: boolean; strong?: boolean; points?: boolean; qty?: number | null }) {
    const amount = n(value);
    const display = points ? String(amount) : sgd(amount);
    const count = n(qty);
    const each = count > 0 ? (points ? `${round2(amount / count)} / qty` : eachLabel(amount, count, negative)) : '';
    return (
        <div className={`flex justify-between gap-3 ${strong ? 'font-bold' : ''}`}>
            <span className="text-muted-foreground">{label}</span>
            <span className="text-right font-mono">
                {negative && amount > 0 && !points ? `−${display}` : display}
                {each ? <span className="block text-[10px] font-normal text-muted-foreground">{each}</span> : null}
            </span>
        </div>
    );
}
