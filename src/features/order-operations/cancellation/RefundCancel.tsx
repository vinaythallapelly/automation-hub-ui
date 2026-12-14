import React, { useState } from 'react';
import { RotateCcw, Play, AlertTriangle } from 'lucide-react';
import { toast } from '../../../components/ui/Toast';
import { CommerceSessionBar, useCommerceSession } from '../../commerce/CommerceSessionBar';
import { commerceCancelOrder, commerceOrders, money, parseCommerceError } from '../../commerce/commerceApi';

type OccOrder = {
    code?: string;
    status?: string;
    created?: string;
    total?: { formattedValue?: string; value?: number };
    user?: { uid?: string; name?: string };
};

export const RefundCancel: React.FC = () => {
    const hook = useCommerceSession();
    const { session } = hook;
    const [orders, setOrders] = useState<OccOrder[]>([]);
    const [selected, setSelected] = useState<OccOrder | null>(null);
    const [reason, setReason] = useState('REFUND_101');
    const [logs, setLogs] = useState<string[]>(['Connect with a CIAM user, then load orders. Cancel uses PUT .../orders/{code}/cancel?reason=']);
    const [busy, setBusy] = useState(false);

    const load = async () => {
        if (!session?.token) {
            toast.error('Not connected', 'CIAM login is required to list orders.');
            return;
        }
        setBusy(true);
        try {
            const result = await commerceOrders(session);
            const list = Array.isArray(result.orders) ? result.orders as OccOrder[] : [];
            setOrders(list);
            setLogs(prev => [...prev, `[ORDERS] ${list.length} for ${session.userId}`]);
        } catch (error) {
            setLogs(prev => [...prev, `[ERROR] ${parseCommerceError(error)}`]);
            toast.error('Load orders failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const cancel = async () => {
        if (!session?.token || !selected?.code) {
            toast.error('Select an order', 'Load OCC orders after CIAM login.');
            return;
        }
        setBusy(true);
        try {
            setLogs(prev => [...prev, `[CANCEL] ${selected.code} reason=${reason}`]);
            await commerceCancelOrder(session, selected.code, reason);
            setLogs(prev => [...prev, `[SUCCESS] cancelled ${selected.code}`]);
            toast.success('Cancelled', selected.code);
            setSelected(null);
            await load();
        } catch (error) {
            setLogs(prev => [...prev, `[ERROR] ${parseCommerceError(error)}`]);
            toast.error('Cancel failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                    <RotateCcw className="w-5 h-5 text-primary" />
                    <span>Refund & cancel (OCC)</span>
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                    Lists real orders for the CIAM user and cancels with the same cagdevsf reason code. Partial gateway refund is not a storefront OCC call.
                </p>
            </div>
            <CommerceSessionBar hook={hook} />
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                <div className="lg:col-span-2 border rounded-xl bg-card p-5 shadow-sm space-y-4">
                    <div className="flex justify-between border-b pb-2">
                        <span className="text-[10px] font-bold uppercase text-muted-foreground">OCC orders</span>
                        <button disabled={busy} onClick={() => void load()} className="text-[10px] font-bold">Refresh</button>
                    </div>
                    <table className="w-full text-xs">
                        <thead>
                            <tr className="text-muted-foreground border-b">
                                <th className="py-2 text-left">Code</th>
                                <th className="py-2 text-left">Status</th>
                                <th className="py-2 text-right">Total</th>
                                <th className="py-2 text-right"></th>
                            </tr>
                        </thead>
                        <tbody>
                            {orders.map(order => (
                                <tr key={order.code} className="border-b border-border/60">
                                    <td className="py-2 font-mono font-bold">{order.code}</td>
                                    <td className="py-2">{order.status}</td>
                                    <td className="py-2 text-right">{money(order.total)}</td>
                                    <td className="py-2 text-right">
                                        <button onClick={() => setSelected(order)} className="px-2 py-1 bg-primary/10 text-primary text-[10px] font-bold rounded">
                                            Select
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {orders.length === 0 && (
                        <p className="text-xs text-muted-foreground">No orders loaded. Anonymous sessions will not return a customer order list.</p>
                    )}
                </div>
                <div className="border rounded-xl bg-card p-5 shadow-sm space-y-3">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground block border-b pb-2">Cancel</span>
                    {selected ? (
                        <>
                            <div className="text-xs space-y-1">
                                <div className="flex justify-between"><span>Order</span><span className="font-mono font-bold">{selected.code}</span></div>
                                <div className="flex justify-between"><span>Status</span><span>{selected.status}</span></div>
                                <div className="flex justify-between"><span>Total</span><span>{money(selected.total)}</span></div>
                            </div>
                            <label className="block space-y-1">
                                <span className="text-[10px] font-bold uppercase text-muted-foreground">reason</span>
                                <input value={reason} onChange={e => setReason(e.target.value)} className="w-full p-2 text-xs border rounded-lg font-mono" />
                            </label>
                            <button disabled={busy} onClick={() => void cancel()} className="w-full py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5">
                                <Play className="w-3.5 h-3.5 fill-current" /> Cancel via OCC
                            </button>
                        </>
                    ) : (
                        <div className="py-8 text-center text-muted-foreground text-xs space-y-2">
                            <AlertTriangle className="w-6 h-6 mx-auto text-amber-500 stroke-1" />
                            <p>Select an order after CIAM login.</p>
                        </div>
                    )}
                </div>
            </div>
            <div className="border rounded-xl bg-slate-950 p-4 font-mono text-[10px] text-slate-200 h-[180px] overflow-y-auto">
                {logs.map((line, idx) => (
                    <div key={idx} className={line.includes('ERROR') ? 'text-rose-400' : 'text-slate-300'}>{line}</div>
                ))}
            </div>
        </div>
    );
};
