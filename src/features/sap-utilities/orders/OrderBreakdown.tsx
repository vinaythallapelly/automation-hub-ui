import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from '../../../components/ui/Toast';
import { useApp } from '../../../components/AppContext';
import { HubEnvironmentCard } from '../../../api/systemApi';
import { LAST_ORDER_KEY } from '../../commerce/commerceApi';
import { LAST_LMS_ORDER_KEY, orderInspectorPath } from '../files/hacFileApi';
import {
    BreakdownCheck,
    BreakdownReport,
    BreakdownRequest,
    runHacBreakdown
} from './orderBreakdownApi';

type Tab = 'summary' | 'lines' | 'returns' | 'tally';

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

function n(value?: number | null): number {
    return Number(value) || 0;
}

function money(value?: number | null): string {
    return `$${n(value).toFixed(2)}`;
}

function displaySource(code?: string, label?: string): string {
    const value = (code || '').toUpperCase();
    if (value === 'SAP') {
        return 'Storefront';
    }
    if (value === 'SAP_CS') {
        return 'SAP CS';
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
    return value || '';
}

function csSkippedBcrs(request: BreakdownRequest): boolean {
    const source = (request.source || '').toUpperCase();
    const fromCs = source === 'SAP_CS' || source === 'CS' || /sap cs|backoffice/i.test(request.sourceLabel || '');
    return fromCs && request.refundBcrs === false;
}

function Icon({ name, className = '' }: { name: string; className?: string }) {
    return (
        <span className={`material-symbols-outlined leading-none ${className}`} style={{ fontSize: '1em' }}>
            {name}
        </span>
    );
}

function Mark({ ok }: { ok: boolean }) {
    return (
        <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
            ok ? 'bg-[#004a32] text-[#4ac08f]' : 'bg-[#ffdad6] text-[#93000a]'
        }`}>
            <Icon name={ok ? 'check_circle' : 'cancel'} />
            {ok ? 'Match' : 'Fail'}
        </span>
    );
}

function Checks({ checks }: { checks?: BreakdownCheck[] }) {
    if (!checks?.length) {
        return null;
    }
    return (
        <div className="space-y-1">
            {checks.map(check => (
                <div key={check.message} className={`flex items-start gap-2 text-[12px] ${check.ok ? 'text-[#006a61]' : 'text-[#ba1a1a]'}`}>
                    <Icon name={check.ok ? 'check' : 'close'} className="mt-0.5" />
                    <span>
                        <span className="font-semibold uppercase tracking-wider">{check.ok ? 'Tallied' : 'Not tallied'}</span>
                        {' '}{check.message}
                    </span>
                </div>
            ))}
        </div>
    );
}

function FailedChecks({ checks }: { checks?: BreakdownCheck[] }) {
    const failed = (checks || []).filter(check => !check.ok);
    if (!failed.length) {
        return null;
    }
    return <Checks checks={failed} />;
}

export const OrderBreakdown: React.FC = () => {
    const { activeEnv } = useApp();
    const env = activeEnv?.id || 'local';
    const hacFromEnv = (activeEnv as HubEnvironmentCard | null)?.hac_url || '';
    const [searchParams] = useSearchParams();
    const queryOrder = (searchParams.get('order') || '').trim();
    const [orderCode, setOrderCode] = useState(
        queryOrder
        || (typeof sessionStorage !== 'undefined' ? (sessionStorage.getItem(LAST_ORDER_KEY) || sessionStorage.getItem(LAST_LMS_ORDER_KEY) || '') : '')
    );
    const [hacUrl, setHacUrl] = useState('');
    const [busy, setBusy] = useState(false);
    const [tab, setTab] = useState<Tab>('summary');
    const [open, setOpen] = useState<Record<number, boolean>>({});
    const [report, setReport] = useState<BreakdownReport | null>(null);
    const [error, setError] = useState('');
    const autoRan = useRef(false);

    useEffect(() => {
        setHacUrl(hacFromEnv);
    }, [hacFromEnv]);

    useEffect(() => {
        if (queryOrder) {
            setOrderCode(queryOrder);
        }
    }, [queryOrder]);

    useEffect(() => {
        if (document.getElementById('ledger-fonts')) {
            return;
        }
        const link = document.createElement('link');
        link.id = 'ledger-fonts';
        link.rel = 'stylesheet';
        link.href = 'https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@24,400,0,0&display=swap';
        document.head.appendChild(link);
    }, []);

    const run = async (code = orderCode) => {
        const orderId = code.trim();
        if (!orderId) {
            toast.error('Order code required');
            return;
        }
        setBusy(true);
        setError('');
        sessionStorage.setItem(LAST_LMS_ORDER_KEY, orderId);
        sessionStorage.setItem(LAST_ORDER_KEY, orderId);
        try {
            const result = await runHacBreakdown({
                env,
                hacUrl: hacUrl.trim() || hacFromEnv.trim() || undefined,
                orderCode: orderId,
                headless: true
            });
            if (result.ok && result.snapshot?.code) {
                setReport(result.snapshot);
                const next: Record<number, boolean> = {};
                (result.snapshot.requests || []).forEach(request => {
                    next[request.index] = true;
                });
                setOpen(next);
                setTab('summary');
            } else {
                setReport(null);
                setError(result.error || result.snapshot?.error || 'Hybris breakdown failed');
            }
        } catch (caught) {
            setReport(null);
            setError(parseError(caught));
        } finally {
            setBusy(false);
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
        void run(orderId);
    }, [queryOrder, orderCode, searchParams]);

    const requests = report?.requests || [];
    const summary = report?.summary;
    const grand = useMemo(() => {
        return requests.reduce((acc, request) => ({
            cash: acc.cash + n(request.refundTotal),
            cr: acc.cr + n(request.cr),
            evs: acc.evs + n(request.evs),
            bcrs: acc.bcrs + n(request.bcrs),
            lost: acc.lost + n(request.lost),
            qty: acc.qty + (request.entries || []).reduce((sum, entry) => sum + n(entry.quantity), 0)
        }), { cash: 0, cr: 0, evs: 0, bcrs: 0, lost: 0, qty: 0 });
    }, [requests]);

    const tabs: Array<{ id: Tab; label: string }> = [
        { id: 'summary', label: 'Summary' },
        { id: 'lines', label: 'Lines' },
        { id: 'returns', label: 'Returns' },
        { id: 'tally', label: 'Tally' }
    ];

    return (
        <div className="ledger -m-6 min-h-full bg-[#f8f9ff] text-[#0b1c30] p-6" style={{ fontFamily: 'Inter, sans-serif' }}>
            <style>{`
                .ledger .material-symbols-outlined { font-variation-settings: 'FILL' 0, 'wght' 400, 'GRAD' 0, 'opsz' 24; }
                .ledger .num { font-family: 'JetBrains Mono', ui-monospace, monospace; }
                .ledger .head { font-family: 'Hanken Grotesk', Inter, sans-serif; }
                .ledger .caps { letter-spacing: 0.06em; font-weight: 600; text-transform: uppercase; font-size: 11px; line-height: 14px; }
            `}</style>

            <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
                <h1 className="head text-[22px] font-semibold tracking-tight">Order breakdown</h1>
                {report ? (
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="num text-[13px] font-bold text-[#00236f]">{report.code}</span>
                        <span className="caps px-2 py-0.5 rounded bg-amber-100 text-amber-900">{report.status || '—'}</span>
                        <span className={`caps px-2 py-0.5 rounded ${summary?.overall ? 'bg-[#89f5e7] text-[#005049]' : 'bg-[#ffdad6] text-[#93000a]'}`}>
                            {n(summary?.failed) === 0 ? `${n(summary?.checks)} tallied` : `${n(summary?.failed)} failed`}
                        </span>
                        <Link to={orderInspectorPath(report.code || '')} className="caps px-2 py-0.5 rounded bg-white text-[#00236f] shadow-sm">
                            Inspector
                        </Link>
                    </div>
                ) : null}
            </div>

            <div className="bg-white rounded-lg shadow-sm px-4 py-3 mb-4 flex flex-col sm:flex-row gap-2 sm:items-end">
                <label className="flex-1">
                    <span className="caps text-[#444651] block mb-1">Order</span>
                    <input
                        value={orderCode}
                        onChange={e => setOrderCode(e.target.value)}
                        onKeyDown={e => {
                            if (e.key === 'Enter') {
                                void run();
                            }
                        }}
                        placeholder="C2610061004"
                        className="w-full bg-[#eff4ff] rounded-lg px-3 py-2 num text-[12px] outline-none"
                    />
                </label>
                <label className="sm:w-64">
                    <span className="caps text-[#444651] block mb-1">HAC URL</span>
                    <input value={hacUrl} onChange={e => setHacUrl(e.target.value)} className="w-full bg-[#eff4ff] rounded-lg px-3 py-2 num text-[12px] outline-none" />
                </label>
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run()}
                    className="px-4 py-2 rounded bg-[#00236f] text-white text-[13px] font-semibold disabled:opacity-40"
                >
                    {busy ? 'Running…' : 'Break down'}
                </button>
            </div>
            {error ? <p className="text-[12px] text-[#ba1a1a] mb-4">{error}</p> : null}

            {report ? (
                <>
                    <div className="flex flex-wrap gap-1 mb-4 bg-white rounded-lg p-1 shadow-sm">
                        {tabs.map(item => (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => setTab(item.id)}
                                className={`px-3 py-1.5 rounded-lg text-[13px] ${tab === item.id ? 'bg-[#1e3a8a] text-[#90a8ff] font-semibold' : 'text-[#444651] hover:bg-[#e5eeff]'}`}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>

                    {tab === 'summary' ? (
                        <SummaryView report={report} onOpenReturns={() => setTab('returns')} />
                    ) : null}
                    {tab === 'lines' ? <LinesView report={report} /> : null}
                    {tab === 'returns' ? (
                        <ReturnsView
                            report={report}
                            grand={grand}
                            open={open}
                            setOpen={setOpen}
                        />
                    ) : null}
                    {tab === 'tally' ? <TallyView report={report} /> : null}
                </>
            ) : (
                <p className="text-[13px] text-[#444651]">Enter an order and run breakdown.</p>
            )}
        </div>
    );
};

function SummaryView({ report, onOpenReturns }: { report: BreakdownReport; onOpenReturns: () => void }) {
    const f = report.figures;
    const requests = report.requests || [];
    const cash = requests.reduce((sum, request) => sum + n(request.refundTotal), 0);
    const cr = requests.reduce((sum, request) => sum + n(request.cr), 0);
    const evs = requests.reduce((sum, request) => sum + n(request.evs), 0);
    const bcrs = requests.reduce((sum, request) => sum + n(request.bcrs), 0);
    return (
        <div className="space-y-4">
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                <div className="xl:col-span-8 bg-white rounded-xl p-5 shadow-sm">
                    <h2 className="head text-[16px] font-semibold mb-3">Order total</h2>
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-2 py-3 px-3 rounded-xl bg-[#eff4ff] mb-3">
                        <Tape label="Subtotal" value={f?.subtotal} />
                        {n(f?.delivery) > 0.009 ? <Tape op="+" label="Delivery" value={f?.delivery} /> : null}
                        {n(f?.payment) > 0.009 ? <Tape op="+" label="Payment" value={f?.payment} /> : null}
                        {n(f?.discounts) > 0.009 ? <Tape op="-" label="Discounts" value={f?.discounts} negative /> : null}
                        <div className="col-span-2 md:col-span-1 rounded-lg bg-[#dce9ff] p-2">
                            <span className="caps text-[#00236f]">Net</span>
                            <div className="head text-[24px] font-bold text-[#00236f] leading-tight">{money(f?.afterDiscounts)}</div>
                        </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                        {n(f?.cr) > 0.009 ? <Tender icon="wallet" label="CR" value={f?.cr} /> : null}
                        {n(f?.evs) > 0.009 ? <Tender icon="redeem" label="SkyTrax" value={f?.evs} /> : null}
                        {n(f?.unpaidDeposit) > 0.009 ? <Tender icon="credit_card" label="Card deposit" value={f?.unpaidDeposit} /> : null}
                    </div>
                    <div className="mt-3"><FailedChecks checks={report.order?.checks} /></div>
                </div>
                <div className="xl:col-span-4 bg-[#eff4ff] rounded-xl p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-3">
                        <h3 className="text-[15px] font-semibold">BCRS</h3>
                        <span className="num text-[12px] font-semibold">{n(f?.containers)} units</span>
                    </div>
                    <div className="head text-[28px] font-bold text-[#006a61] leading-none mb-3">{money(f?.deposit)}</div>
                    <div className="space-y-1 text-[12px]">
                        {n(f?.depositEvs) > 0.009 ? <Split label="SkyTrax" value={f?.depositEvs} /> : null}
                        {n(f?.unpaidDeposit) > 0.009 ? <Split label="Card" value={f?.unpaidDeposit} /> : null}
                        {n(f?.depositCr) > 0.009 ? <Split label="CR" value={f?.depositCr} /> : null}
                    </div>
                    <div className="mt-3 bg-[#dce9ff] rounded-lg p-3 flex items-center justify-between text-[13px]">
                        <span>Order {money(f?.totalPrice)}</span>
                        <span className="font-bold text-[#00236f]">With BCRS {money(f?.totalPriceIncludingBcrs)}</span>
                    </div>
                </div>
            </div>
            {requests.length ? (
                <div className="bg-white rounded-xl p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-3">
                        <h3 className="text-[15px] font-semibold">Returns</h3>
                        <button type="button" onClick={onOpenReturns} className="text-[12px] font-semibold text-[#00236f]">
                            {requests.length} requests · {report.totalReturnEntries || 0} entries
                        </button>
                    </div>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                        <Metric label="Cash" value={cash} icon="credit_card" />
                        {cr > 0.009 ? <Metric label="CR" value={cr} icon="account_balance_wallet" /> : null}
                        {evs > 0.009 ? <Metric label="SkyTrax" value={evs} icon="confirmation_number" /> : null}
                        {bcrs > 0.009 ? <Metric label="BCRS" value={bcrs} icon="recycling" accent /> : null}
                    </div>
                </div>
            ) : null}
        </div>
    );
}

function LinesView({ report }: { report: BreakdownReport }) {
    const lines = report.lines || [];
    const f = report.figures;
    return (
        <div className="bg-white rounded-xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
                <table className="w-full text-left">
                    <thead>
                        <tr className="bg-[#e5eeff] caps text-[#444651]">
                            <th className="py-2 px-4">Line</th>
                            <th className="py-2 px-3 text-center">Qty</th>
                            <th className="py-2 px-3 text-right">Unit</th>
                            <th className="py-2 px-3 text-right">Product</th>
                            <th className="py-2 px-3 text-right">BCRS</th>
                            <th className="py-2 px-4">CR / SkyTrax / Card</th>
                            <th className="py-2 px-3 text-center">Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {lines.map(line => (
                            <tr key={line.entryNumber} className="border-t border-[#e5eeff]">
                                <td className="py-3 px-4">
                                    <div className="num text-[12px] font-bold text-[#00236f]">{line.productCode}</div>
                                    <div className="text-[12px] text-[#444651]">{line.productName || `Entry ${line.entryNumber}`}</div>
                                </td>
                                <td className="py-3 px-3 text-center num text-[12px]">{line.quantity ?? 0}</td>
                                <td className="py-3 px-3 text-right num text-[12px]">{money(line.unitPrice)}</td>
                                <td className="py-3 px-3 text-right num text-[12px] font-bold">{money(line.productTotal)}</td>
                                <td className="py-3 px-3 text-right num text-[12px] text-[#006a61] font-semibold">{money(line.deposit)}</td>
                                <td className="py-3 px-4 num text-[12px]">{money(line.cr)} / {money(line.evs)} / {money(line.depositCard)}</td>
                                <td className="py-3 px-3 text-center"><Mark ok={line.ok} /></td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot className="bg-[#eff4ff] num text-[12px] font-bold">
                        <tr>
                            <td className="py-2 px-4">Total</td>
                            <td className="py-2 px-3 text-center">{lines.reduce((sum, line) => sum + n(line.quantity), 0)}</td>
                            <td className="py-2 px-3" />
                            <td className="py-2 px-3 text-right">{money(f?.subtotal)}</td>
                            <td className="py-2 px-3 text-right text-[#006a61]">{money(f?.deposit)}</td>
                            <td className="py-2 px-4">{money(f?.cr)} / {money(f?.evs)} / {money(f?.unpaidDeposit)}</td>
                            <td className="py-2 px-3 text-center"><Mark ok={Boolean(report.lineTotals?.ok)} /></td>
                        </tr>
                    </tfoot>
                </table>
            </div>
            <div className="px-4 py-2"><FailedChecks checks={report.lineTotals?.checks} /></div>
        </div>
    );
}

function ReturnsView({
    report,
    grand,
    open,
    setOpen
}: {
    report: BreakdownReport;
    grand: { cash: number; cr: number; evs: number; bcrs: number; lost: number; qty: number };
    open: Record<number, boolean>;
    setOpen: React.Dispatch<React.SetStateAction<Record<number, boolean>>>;
}) {
    const requests = report.requests || [];
    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                <Stat label="Requests" value={String(requests.length)} icon="receipt_long" />
                <Stat label="Entries" value={String(report.totalReturnEntries || 0)} icon="account_tree" />
                <Stat label="Cash" value={money(grand.cash)} icon="payments" />
                <Stat label="CR" value={money(grand.cr)} icon="credit_score" />
                <Stat label="SkyTrax" value={money(grand.evs)} icon="loyalty" />
                <Stat label="BCRS" value={money(grand.bcrs)} icon="recycling" />
            </div>
            <div className="space-y-3">
                {requests.map(request => (
                    <RequestCard
                        key={request.code || request.index}
                        request={request}
                        open={open[request.index] !== false}
                        onToggle={() => setOpen(current => ({ ...current, [request.index]: !(current[request.index] !== false) }))}
                    />
                ))}
            </div>
            <GrandTable report={report} grand={grand} />
        </div>
    );
}

function RequestCard({ request, open, onToggle }: { request: BreakdownRequest; open: boolean; onToggle: () => void }) {
    const source = displaySource(request.source, request.sourceLabel);
    const skippedBcrs = csSkippedBcrs(request);
    const cashOk = Math.abs(n(request.cash) + n(request.delivery) - n(request.refundTotal)) <= 0.011;
    return (
        <div className="bg-white rounded-xl shadow-sm overflow-hidden">
            <button type="button" onClick={onToggle} className="w-full text-left p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-[#eff4ff]/40">
                <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg bg-[#e5eeff] flex items-center justify-center transition-transform ${open ? '' : '-rotate-90'}`}>
                        <Icon name="expand_more" className="text-[#00236f] text-[20px]" />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="num text-[14px] font-semibold">{request.code}</span>
                        <span className="caps bg-[#004a32] text-[#4ac08f] px-1.5 py-0.5 rounded">{request.status || '—'}</span>
                        {source ? <span className="caps bg-[#dce1ff] text-[#00164e] px-1.5 py-0.5 rounded">{source}</span> : null}
                        {skippedBcrs ? <span className="caps bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded">BCRS skipped</span> : null}
                        {n(request.delivery) > 0.009 ? <span className="caps bg-[#00236f] text-white px-1.5 py-0.5 rounded">Delivery {money(request.delivery)}</span> : null}
                    </div>
                </div>
                <div className="flex flex-wrap gap-2 pl-11 lg:pl-0">
                    <Mini label="Cash" value={request.refundTotal} />
                    {n(request.cr) > 0.009 ? <Mini label="CR" value={request.cr} /> : null}
                    {n(request.evs) > 0.009 ? <Mini label="SkyTrax" value={request.evs} /> : null}
                    {n(request.bcrs) > 0.009 ? <Mini label="BCRS" value={request.bcrs} accent /> : null}
                </div>
            </button>
            {open ? (
                <div className="p-4 bg-[#eff4ff]/40 space-y-3">
                    {(request.entries || []).map(entry => {
                        const lost = n(entry.lost);
                        const discounts = n(entry.discounts);
                        return (
                            <div key={`${request.code}-${entry.index}`} className="bg-white rounded-xl p-4 shadow-sm space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <span className="num text-[13px] font-semibold text-[#00236f]">{entry.productCode}</span>
                                        <span className="text-[13px] text-[#444651]"> {entry.productName || ''}</span>
                                    </div>
                                    <span className="num text-[13px] font-bold">{entry.quantity ?? 0} × {money(entry.unitPrice)}</span>
                                </div>
                                <div className={`grid grid-cols-1 ${lost > 0.009 ? 'md:grid-cols-4' : 'md:grid-cols-3'} gap-2`}>
                                    <Box title="Product">
                                        <p className="num text-[14px] mt-1 font-semibold">{money(entry.productRefund)}</p>
                                    </Box>
                                    <Box title="Given back">
                                        <div className="flex flex-wrap gap-1 mt-1 num text-[12px]">
                                            <span className="px-1.5 py-0.5 rounded bg-[#dce9ff]">Cash {money(entry.cash)}</span>
                                            <span className="px-1.5 py-0.5 rounded bg-[#dce9ff]">CR {money(entry.cr)}</span>
                                            <span className="px-1.5 py-0.5 rounded bg-[#dce9ff]">SkyTrax {money(entry.evs)}</span>
                                            {discounts > 0.009 ? <span className="px-1.5 py-0.5 rounded bg-[#dce9ff]">Promo {money(discounts)}</span> : null}
                                        </div>
                                        <p className="text-[12px] text-[#444651] mt-1">{money(entry.givenBack)}</p>
                                    </Box>
                                    <Box title="BCRS" accent>
                                        <p className="num text-[16px] font-bold text-[#006a61] mt-1">{money(entry.depositRefund)}</p>
                                    </Box>
                                    {lost > 0.009 ? (
                                        <Box title="Lost" danger>
                                            <div className="num text-[12px] mt-1 space-y-0.5">
                                                {n(entry.lostCr) > 0.009 ? <div className="flex justify-between"><span>CR</span><span>{money(entry.lostCr)}</span></div> : null}
                                                {n(entry.lostEvs) > 0.009 ? <div className="flex justify-between"><span>SkyTrax</span><span>{money(entry.lostEvs)}</span></div> : null}
                                                {n(entry.lostCard) > 0.009 ? <div className="flex justify-between"><span>Card</span><span>{money(entry.lostCard)}</span></div> : null}
                                            </div>
                                            <p className="text-[12px] text-[#ba1a1a] font-medium mt-1">{money(entry.lost)}</p>
                                        </Box>
                                    ) : null}
                                </div>
                                <div className={`p-2 rounded-lg flex flex-wrap items-center justify-between gap-2 ${entry.ok ? 'bg-[#e5eeff]' : 'bg-[#ffdad6]'}`}>
                                    <span className="num text-[12px]">
                                        Cash {money(entry.cash)} + CR {money(entry.cr)} + SkyTrax {money(entry.evs)}{discounts > 0.009 ? ` + Promo ${money(discounts)}` : ''} = {money(entry.givenBack)}
                                    </span>
                                    <span className="num text-[12px]">
                                        Product {money(entry.productRefund)} + BCRS {money(entry.depositRefund)} = {money(entry.shouldGiveBack)}
                                    </span>
                                    <Mark ok={entry.ok} />
                                </div>
                                <FailedChecks checks={entry.checks} />
                            </div>
                        );
                    })}
                    <div className="px-3 py-2 rounded-lg bg-[#dce9ff]/70 flex items-center justify-between gap-3">
                        <p className="num text-[12px]">Cash {money(request.cash)}{n(request.delivery) > 0.009 ? ` + delivery ${money(request.delivery)}` : ''} = {money(request.refundTotal)}</p>
                        <Mark ok={cashOk} />
                    </div>
                    <FailedChecks checks={request.checks} />
                </div>
            ) : null}
        </div>
    );
}

function TallyView({ report }: { report: BreakdownReport }) {
    const vs = report.lineVsReturns || [];
    return (
        <div className="space-y-3">
            {vs.map(line => (
                <div key={line.entryNumber} className="bg-white rounded-xl p-4 shadow-sm space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[14px] font-semibold">
                            {line.productCode} · {line.ordered ?? 0} ordered · {line.returned ?? 0} returned
                        </p>
                        <Mark ok={line.ok} />
                    </div>
                    {!line.empty ? (
                        <div className="grid sm:grid-cols-2 gap-x-8 gap-y-1 text-[12px]">
                            <Pair label="Product refunded" value={line.productBack} />
                            <Pair label="Line product" value={line.lineProduct} />
                            <Pair label="CR back" value={line.crBack} />
                            <Pair label="Line CR" value={line.lineCr} />
                            <Pair label="SkyTrax back" value={line.evsBack} />
                            <Pair label="Line SkyTrax" value={line.lineEvs} />
                            <Pair label="Cash back" value={line.cashBack} />
                            <Pair label="Line cash" value={line.lineCash} />
                            <Pair label="BCRS refunded + lost" value={line.depositBack} />
                            <Pair label="Line BCRS" value={line.lineDeposit} />
                        </div>
                    ) : null}
                    <FailedChecks checks={line.checks} />
                </div>
            ))}
        </div>
    );
}

function GrandTable({
    report,
    grand
}: {
    report: BreakdownReport;
    grand: { cash: number; cr: number; evs: number; bcrs: number; lost: number; qty: number };
}) {
    const requests = report.requests || [];
    const showLost = n(grand.lost) > 0.009 || requests.some(request => n(request.lost) > 0.009);
    return (
        <div className="bg-white rounded-xl p-4 shadow-sm overflow-x-auto">
            <table className="w-full text-left text-[13px]">
                <thead>
                    <tr className="bg-[#eff4ff] caps text-[#444651]">
                        <th className="py-2 px-3">Request</th>
                        <th className="py-2 px-3 text-right">Cash</th>
                        <th className="py-2 px-3 text-right">CR</th>
                        <th className="py-2 px-3 text-right">SkyTrax</th>
                        <th className="py-2 px-3 text-right">BCRS</th>
                        {showLost ? <th className="py-2 px-3 text-right">Lost</th> : null}
                        <th className="py-2 px-3 text-center">Status</th>
                    </tr>
                </thead>
                <tbody className="num text-[12px]">
                    {requests.map(request => (
                        <tr key={request.code || request.index} className="border-t border-[#eff4ff]">
                            <td className="py-2 px-3 font-medium text-[#00236f]">{request.code}</td>
                            <td className="py-2 px-3 text-right">{money(request.refundTotal)}</td>
                            <td className="py-2 px-3 text-right">{money(request.cr)}</td>
                            <td className="py-2 px-3 text-right">{money(request.evs)}</td>
                            <td className="py-2 px-3 text-right text-[#006a61] font-semibold">{money(request.bcrs)}</td>
                            {showLost ? (
                                <td className={`py-2 px-3 text-right ${n(request.lost) > 0.009 ? 'text-[#ba1a1a] font-semibold' : 'text-[#444651]'}`}>{money(request.lost)}</td>
                            ) : null}
                            <td className="py-2 px-3 text-center"><Mark ok={request.ok} /></td>
                        </tr>
                    ))}
                    <tr className="bg-[#dce9ff]/50 font-bold">
                        <td className="py-2 px-3">Total</td>
                        <td className="py-2 px-3 text-right">{money(grand.cash)}</td>
                        <td className="py-2 px-3 text-right">{money(grand.cr)}</td>
                        <td className="py-2 px-3 text-right">{money(grand.evs)}</td>
                        <td className="py-2 px-3 text-right text-[#006a61]">{money(grand.bcrs)}</td>
                        {showLost ? <td className="py-2 px-3 text-right text-[#ba1a1a]">{money(grand.lost)}</td> : null}
                        <td className="py-2 px-3 text-center"><Mark ok={Boolean(report.summary?.overall)} /></td>
                    </tr>
                </tbody>
            </table>
        </div>
    );
}

function Tape({ label, value, op, negative }: { label: string; value?: number; op?: string; negative?: boolean }) {
    return (
        <div className="flex items-start gap-2">
            {op ? <span className={`text-lg font-bold ${negative ? 'text-[#ba1a1a]' : 'text-[#757682]'}`}>{op}</span> : null}
            <div>
                <span className={`caps ${negative ? 'text-[#ba1a1a]' : 'text-[#444651]'}`}>{label}</span>
                <div className={`num text-[14px] mt-1 ${negative ? 'text-[#ba1a1a]' : ''}`}>{negative ? `−${money(value)}` : money(value)}</div>
            </div>
        </div>
    );
}

function Tender({ icon, label, value }: { icon: string; label: string; value?: number }) {
    return (
        <div className="p-3 rounded-lg bg-[#f8f9ff]">
            <div className="flex items-center justify-between text-[12px] text-[#444651]">
                <span>{label}</span>
                <Icon name={icon} className="text-[16px] text-[#006a61]" />
            </div>
            <div className="num text-[14px] font-semibold mt-1">{money(value)}</div>
        </div>
    );
}

function Split({ label, value }: { label: string; value?: number }) {
    return (
        <div className="flex justify-between items-center py-1 bg-white/70 px-2 rounded">
            <span className="text-[#444651]">{label}</span>
            <span className="num font-semibold">{money(value)}</span>
        </div>
    );
}

function Metric({ label, value, icon, accent }: { label: string; value: number; icon: string; accent?: boolean }) {
    return (
        <div className={`p-5 rounded-xl flex flex-col justify-between ${accent ? 'bg-[#89f5e7]/20' : 'bg-[#eff4ff]'}`}>
            <div className="flex items-center justify-between text-[#444651] mb-2">
                <span className="caps">{label}</span>
                <Icon name={icon} className={`text-[20px] ${accent ? 'text-[#006a61]' : ''}`} />
            </div>
            <div className={`head text-[32px] font-bold ${accent ? 'text-[#006a61]' : ''}`}>{money(value)}</div>
        </div>
    );
}

function Stat({ label, value, icon }: { label: string; value: string; icon: string }) {
    return (
        <div className="p-3 rounded-xl shadow-sm bg-white">
            <div className="flex items-center justify-between">
                <span className="caps text-[#444651]">{label}</span>
                <Icon name={icon} className="text-[#00236f]" />
            </div>
            <div className="head text-[22px] font-semibold mt-2">{value}</div>
        </div>
    );
}

function Mini({ label, value, accent }: { label: string; value?: number; accent?: boolean }) {
    return (
        <div className={`px-3 py-1 rounded text-right min-w-[90px] ${accent ? 'bg-[#89f5e7]/50' : 'bg-[#eff4ff]'}`}>
            <span className={`caps block ${accent ? 'text-[#005049]' : 'text-[#444651]'}`}>{label}</span>
            <span className={`num text-[12px] font-semibold ${accent ? 'text-[#006a61]' : ''}`}>{money(value)}</span>
        </div>
    );
}

function Box({ title, children, accent, danger }: { title: string; children: React.ReactNode; accent?: boolean; danger?: boolean }) {
    const tone = danger ? 'bg-[#ffdad6]/30' : accent ? 'bg-[#89f5e7]/30' : 'bg-[#eff4ff]';
    return (
        <div className={`p-3 rounded-lg ${tone}`}>
            <span className={`caps ${danger ? 'text-[#93000a]' : accent ? 'text-[#005049]' : 'text-[#444651]'}`}>{title}</span>
            {children}
        </div>
    );
}

function Pair({ label, value }: { label: string; value?: number }) {
    return (
        <div className="flex justify-between gap-4">
            <span className="text-[#444651]">{label}</span>
            <span className="num font-semibold">{money(value)}</span>
        </div>
    );
}
