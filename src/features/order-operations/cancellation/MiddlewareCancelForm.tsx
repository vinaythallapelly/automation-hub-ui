import React, { useEffect, useMemo, useState } from 'react';
import { toast } from '../../../components/ui/Toast';
import {
    CartEntry,
    buildMiddlewareCancelBody,
    buildMiddlewareReviseBody,
    commerceMiddlewareCancelForEnv,
    commerceMiddlewareReviseForEnv,
    consignmentCodeOf,
    consignmentEntries,
    entryOfferRef,
    money,
    orderConsignments,
    parseCommerceError
} from '../../commerce/commerceApi';

const DEFAULT_REASON = 'REFUND_101';

type MiddlewareMode = 'full' | 'partial';

export const MiddlewareCancelForm: React.FC<{
    env: string;
    order: Record<string, unknown>;
    onDone?: () => void;
}> = ({ env, order, onDone }) => {
    const code = String(order.code || '');
    const consignments = orderConsignments(order);
    const [mode, setMode] = useState<MiddlewareMode>('full');
    const [consignmentCode, setConsignmentCode] = useState('');
    const [picked, setPicked] = useState<Record<string, boolean>>({});
    const [reason, setReason] = useState(DEFAULT_REASON);
    const [comment, setComment] = useState('Hub MW cancel');
    const [selected, setSelected] = useState<Record<string, number>>({});
    const [busy, setBusy] = useState(false);

    const consignment = consignments.find(item => consignmentCodeOf(item, code) === consignmentCode) || consignments[0];
    const lines = useMemo(() => (consignment ? consignmentEntries(consignment) : []), [consignment]);

    useEffect(() => {
        if (!consignmentCode && consignments[0]) {
            setConsignmentCode(consignmentCodeOf(consignments[0], code));
        }
        if (consignments.length && Object.keys(picked).length === 0) {
            setPicked(Object.fromEntries(consignments.map(item => [consignmentCodeOf(item, code), true])));
        }
    }, [consignmentCode, consignments, code, picked]);

    const fullTargets = consignments.filter(item => picked[consignmentCodeOf(item, code)]);
    const revisedItems = lines
        .map(entry => {
            const ref = entryOfferRef(entry);
            const qty = Number(selected[lineKey(entry)] || 0);
            return { entry, item_ref: ref, quantity: qty };
        })
        .filter(item => item.quantity > 0 && item.item_ref);

    const payloads = mode === 'full'
        ? fullTargets.map(item => buildMiddlewareCancelBody({ orderCode: code, consignment: item, reason, comment }))
        : consignment
            ? [buildMiddlewareReviseBody({ orderCode: code, consignment, reason, comment, items: revisedItems })]
            : [];

    const submit = async () => {
        if (!code) {
            return;
        }
        if (mode === 'full' && fullTargets.length === 0) {
            toast.error('Select a consignment', 'Full cancel posts once per merchant consignment.');
            return;
        }
        if (mode === 'partial' && !consignmentCodeOf(consignment, code)) {
            toast.error('Select a consignment', 'Partial cancel uses entityRef = consignment code.');
            return;
        }
        if (mode === 'partial' && revisedItems.length === 0) {
            toast.error('Select entries', 'Partial needs offerId (item_ref) and a quantity on at least one line.');
            return;
        }
        setBusy(true);
        try {
            const logs: string[] = [];
            let failed = 0;
            for (const payload of payloads) {
                try {
                    const result = mode === 'full'
                        ? await commerceMiddlewareCancelForEnv(env, payload)
                        : await commerceMiddlewareReviseForEnv(env, payload);
                    logs.push(String(result.message || result.success || 'ok'));
                    if (result.success === false) {
                        failed += 1;
                    }
                } catch (error) {
                    failed += 1;
                    logs.push(parseCommerceError(error));
                }
            }
            if (failed) {
                toast.error(`${failed}/${payloads.length} middleware ${mode} failed`, logs.join(' | '));
            } else {
                toast.success(
                    mode === 'full'
                        ? `Middleware full cancel (${payloads.length} consignment${payloads.length === 1 ? '' : 's'})`
                        : 'Middleware partial cancel',
                    logs.join(' | ')
                );
            }
            onDone?.();
        } catch (error) {
            toast.error('Cancel failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-4 text-xs">
            <p className="text-[11px] text-muted-foreground">
                Trusted-client OCC — no shopper login. Full is POST /middleware/orders/cancel (one call per consignment).
                Partial is POST /middleware/orders/reviseorder with offer <span className="font-mono">item_ref</span>.
            </p>
            {consignments.length > 1 && (
                <p className="text-[11px] rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2">
                    This order has {consignments.length} consignments (usually one per merchant). Full cancel posts
                    {' '}{consignments.length} times. Partial is per consignment.
                </p>
            )}
            <fieldset className="space-y-2">
                <legend className="text-[10px] font-bold uppercase text-muted-foreground">Middleware type</legend>
                <label className="flex items-center gap-2">
                    <input type="radio" checked={mode === 'full'} onChange={() => setMode('full')} />
                    Full cancellation — /orders/cancel (whole consignment)
                </label>
                <label className="flex items-center gap-2">
                    <input type="radio" checked={mode === 'partial'} onChange={() => setMode('partial')} />
                    Partial cancellation — /orders/reviseorder (selected qty)
                </label>
            </fieldset>
            {mode === 'full' ? (
                <div className="space-y-2">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground">Consignments to cancel</span>
                    {consignments.length === 0 && <p className="text-muted-foreground">No consignments on this order.</p>}
                    {consignments.map(item => {
                        const value = consignmentCodeOf(item, code);
                        const merchant = consignmentEntries(item)[0]?.merchant;
                        return (
                            <label key={value} className="flex items-center gap-2 border rounded-lg px-2 py-1.5">
                                <input
                                    type="checkbox"
                                    checked={Boolean(picked[value])}
                                    onChange={e => setPicked(prev => ({ ...prev, [value]: e.target.checked }))}
                                />
                                <span className="font-mono">{value}</span>
                                <span className="text-muted-foreground">
                                    {String(item.statusDisplay || item.status || item.checkoutType || '')}
                                    {merchant ? ` · ${merchant}` : ''}
                                </span>
                            </label>
                        );
                    })}
                </div>
            ) : (
                <label className="block space-y-1">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground">Consignment (entityRef)</span>
                    <select
                        value={consignmentCode}
                        onChange={e => {
                            setConsignmentCode(e.target.value);
                            setSelected({});
                        }}
                        className="w-full p-2 border rounded-lg font-mono"
                    >
                        {consignments.map(item => {
                            const value = consignmentCodeOf(item, code);
                            return (
                                <option key={value} value={value}>
                                    {value} · {String(item.statusDisplay || item.status || item.checkoutType || '')}
                                </option>
                            );
                        })}
                    </select>
                </label>
            )}
            {mode === 'partial' && (
                <div className="space-y-2">
                    <p className="text-[10px] font-bold uppercase text-muted-foreground">Entries to cancel (item_ref = offer id)</p>
                    {lines.length === 0 && <p className="text-muted-foreground">No consignment entries on this order.</p>}
                    {lines.map(entry => (
                        <PartialLine
                            key={lineKey(entry)}
                            entry={entry}
                            qty={selected[lineKey(entry)] || 0}
                            onQty={qty => setSelected(prev => ({ ...prev, [lineKey(entry)]: qty }))}
                        />
                    ))}
                </div>
            )}
            <label className="block space-y-1">
                <span className="text-[10px] font-bold uppercase text-muted-foreground">Reason</span>
                <input value={reason} onChange={e => setReason(e.target.value)} className="w-full p-2 border rounded-lg font-mono" />
            </label>
            <label className="block space-y-1">
                <span className="text-[10px] font-bold uppercase text-muted-foreground">Comment</span>
                <input value={comment} onChange={e => setComment(e.target.value)} className="w-full p-2 border rounded-lg" />
            </label>
            {payloads.length > 0 && (
                <pre className="text-[10px] bg-muted p-3 rounded-lg overflow-auto max-h-40">{JSON.stringify(payloads, null, 2)}</pre>
            )}
            <button
                type="button"
                disabled={busy || !env}
                onClick={() => void submit()}
                className="px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40"
            >
                {busy ? 'Submitting…' : mode === 'full' ? `Submit full cancel (${payloads.length})` : 'Submit partial cancel'}
            </button>
        </div>
    );
};

function lineKey(entry: CartEntry): string {
    return `${entry.entryNumber ?? 'x'}:${entryOfferRef(entry)}`;
}

function PartialLine({
    entry,
    qty,
    onQty
}: {
    entry: CartEntry;
    qty: number;
    onQty: (qty: number) => void;
}) {
    const max = Math.max(1, Number(entry.quantity || 1));
    const ref = entryOfferRef(entry);
    const checked = qty > 0;
    return (
        <label className="flex items-start gap-2 border rounded-lg p-2">
            <input
                type="checkbox"
                checked={checked}
                disabled={!ref}
                onChange={e => onQty(e.target.checked ? max : 0)}
                className="mt-0.5"
            />
            <div className="flex-1 min-w-0">
                <p className="font-semibold">{entry.product?.name || ref || 'Item'}</p>
                <p className="font-mono text-[10px] text-muted-foreground">
                    item_ref={ref || 'missing offerId'} · qty {entry.quantity ?? 1} · {money(entry.totalPrice)}
                </p>
                {!ref && <p className="text-amber-600">Line has no offerId — cannot revise this entry.</p>}
            </div>
            {checked && (
                <input
                    type="number"
                    min={1}
                    max={max}
                    value={qty}
                    onChange={e => onQty(Math.min(max, Math.max(1, Number(e.target.value) || 1)))}
                    className="w-16 p-1 border rounded text-right"
                />
            )}
        </label>
    );
}
