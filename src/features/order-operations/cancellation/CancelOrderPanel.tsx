import React, { useState } from 'react';
import { toast } from '../../../components/ui/Toast';
import {
    CommerceSession,
    canCancelOrder,
    commerceCancelOrder,
    orderConsignments,
    parseCommerceError
} from '../../commerce/commerceApi';
import { MiddlewareCancelForm } from './MiddlewareCancelForm';

const DEFAULT_REASON = 'REFUND_101';

type Source = 'storefront' | 'middleware';

export const CancelOrderPanel: React.FC<{
    session: CommerceSession;
    order: Record<string, unknown>;
    onDone: () => void;
}> = ({ session, order, onDone }) => {
    const code = String(order.code || '');
    const consignments = orderConsignments(order);
    const storefrontOk = canCancelOrder(order);
    const [open, setOpen] = useState(false);
    const [source, setSource] = useState<Source>(storefrontOk ? 'storefront' : 'middleware');
    const [reason, setReason] = useState(DEFAULT_REASON);
    const [busy, setBusy] = useState(false);

    const close = () => setOpen(false);

    const submitStorefront = async () => {
        if (!storefrontOk) {
            toast.error('Storefront cancel not allowed', 'OCC cancelOrder is false for this order.');
            return;
        }
        setBusy(true);
        try {
            await commerceCancelOrder(session, code, reason);
            toast.success('Storefront cancel requested', `${code} reason=${reason}`);
            close();
            onDone();
        } catch (error) {
            toast.error('Cancel failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="w-full max-w-xl space-y-3">
            <div className="flex justify-end">
                <button type="button" onClick={() => setOpen(true)} className="text-xs text-muted-foreground hover:text-foreground">
                    Cancel Order
                </button>
            </div>
            {open && (
                <div className="border rounded-xl bg-card p-4 space-y-4 text-xs">
                    <h3 className="text-sm font-bold">Cancel {code}</h3>
                    <p className="text-[11px] text-muted-foreground">
                        Storefront needs CIAM (PUT /orders/{'{code}'}/cancel). Middleware uses the trusted client and does not
                        need shopper login.
                    </p>
                    {consignments.length > 1 && source === 'storefront' && (
                        <p className="text-[11px] rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2">
                            Storefront cancel is the whole Hybris order. For one merchant only, use Middleware.
                        </p>
                    )}
                    <fieldset className="space-y-2">
                        <legend className="text-[10px] font-bold uppercase text-muted-foreground">Source</legend>
                        <label className="flex items-center gap-2">
                            <input type="radio" checked={source === 'storefront'} onChange={() => setSource('storefront')} />
                            Storefront cancellation (PUT /orders/{'{code}'}/cancel)
                            {!storefrontOk && <span className="text-amber-600">not allowed on this order</span>}
                        </label>
                        <label className="flex items-center gap-2">
                            <input type="radio" checked={source === 'middleware'} onChange={() => setSource('middleware')} />
                            Middleware (trusted client — /orders/cancel or /reviseorder)
                        </label>
                    </fieldset>

                    {source === 'storefront' ? (
                        <>
                            <label className="block space-y-1">
                                <span className="text-[10px] font-bold uppercase text-muted-foreground">Reason</span>
                                <input value={reason} onChange={e => setReason(e.target.value)} className="w-full p-2 border rounded-lg font-mono" />
                            </label>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void submitStorefront()}
                                    className="px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40"
                                >
                                    {busy ? 'Submitting…' : 'Confirm storefront cancel'}
                                </button>
                                <button type="button" disabled={busy} onClick={close} className="px-3 py-2 border text-xs font-bold rounded-lg">
                                    Close
                                </button>
                            </div>
                        </>
                    ) : (
                        <>
                            <MiddlewareCancelForm env={session.env} order={order} onDone={() => { close(); onDone(); }} />
                            <button type="button" disabled={busy} onClick={close} className="px-3 py-2 border text-xs font-bold rounded-lg">
                                Close
                            </button>
                        </>
                    )}
                </div>
            )}
        </div>
    );
};
