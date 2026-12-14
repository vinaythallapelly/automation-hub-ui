import React from 'react';
import { ChevronDown, ChevronRight, Copy, Trash2 } from 'lucide-react';
import { CommerceSession, isCiamLoggedIn } from '../../commerce/commerceApi';
import ProductPicker from './ProductPicker';
import { PLACE_ORDER_MAX_PARALLEL_USERS, PLACE_PAYMENTS, PlaceCustomer, PlaceOrderDraft, orderLines, withOrderLines } from './model';

const OrderCard: React.FC<{
    index: number;
    order: PlaceOrderDraft;
    currentEmail?: string;
    customers: PlaceCustomer[];
    session: CommerceSession | null;
    onChange: (next: PlaceOrderDraft) => void;
    onRemove: () => void;
    onClone: () => void;
}> = ({ index, order, currentEmail, customers, session, onChange, onRemove, onClone }) => {
    const patch = (partial: Partial<PlaceOrderDraft>) => onChange({ ...order, ...partial });
    const lines = orderLines(order);

    return (
        <section className="rounded-2xl border-2 border-sky-400/70 bg-card shadow-sm overflow-hidden">
            <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-sky-500/10 border-b border-sky-400/30">
                <button type="button" onClick={() => patch({ expanded: !order.expanded })} className="flex items-center gap-2 text-sm font-bold">
                    {order.expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    <span className="h-6 w-6 rounded-full bg-sky-500 text-white text-xs grid place-items-center">{index}</span>
                    Order block {index}
                    <span className="text-[11px] font-medium text-muted-foreground">
                        {order.userSource === 'current' ? (currentEmail || 'hub login') : (order.email || 'no customer')}
                        {' · '}
                        {lines.length} product{lines.length === 1 ? '' : 's'} · ×{order.copies}
                    </span>
                </button>
                <div className="flex gap-2">
                    <button type="button" onClick={onClone} className="text-[11px] font-bold inline-flex items-center gap-1">
                        <Copy className="w-3 h-3" /> Same as above
                    </button>
                    <button type="button" onClick={onRemove} className="text-[11px] font-bold text-rose-600 inline-flex items-center gap-1">
                        <Trash2 className="w-3 h-3" /> Remove
                    </button>
                </div>
            </header>
            {order.expanded && (
                <div className="p-4 space-y-4">
                    <div className="grid sm:grid-cols-3 gap-2">
                        <label className="space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Customer</span>
                            <select
                                value={order.userSource === 'current' ? 'current' : (customers.some(item => item.email === order.email) ? order.email : 'manual')}
                                onChange={e => {
                                    const value = e.target.value;
                                    if (value === 'current') {
                                        patch({ userSource: 'current', email: '', password: '', accessToken: '' });
                                        return;
                                    }
                                    const picked = customers.find(item => item.email === value);
                                    if (picked) {
                                        patch({ userSource: 'account', email: picked.email, password: '', accessToken: '' });
                                        return;
                                    }
                                    patch({ userSource: 'account', email: '', password: '', accessToken: '' });
                                }}
                                className="w-full p-2 text-xs border rounded-lg"
                            >
                                {isCiamLoggedIn(session) && (
                                    <option value="current">Current hub login{currentEmail ? ` (${currentEmail})` : ''}</option>
                                )}
                                {customers.map(customer => (
                                    <option key={customer.email} value={customer.email}>
                                        {customer.email}
                                    </option>
                                ))}
                                <option value="manual">Other email / password…</option>
                            </select>
                            {order.userSource === 'current' && (
                                <p className="text-[10px] text-amber-700">
                                    {session?.loginMode === 'pasted-user-token'
                                        ? 'This block will place with the pasted hub OCC token (no Playwright CIAM).'
                                        : 'Current hub CIAM login still needs that email in CIAM customers with a password or token.'}
                                </p>
                            )}
                        </label>
                        <label className="space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Copies of this recipe</span>
                            <input type="number" min={1} value={order.copies} onChange={e => patch({ copies: Math.max(1, Number(e.target.value) || 1) })} className="w-full p-2 text-xs border rounded-lg" />
                        </label>
                        <p className="text-[11px] text-muted-foreground self-end">Same email stays serial with unlimited copies. Different emails start together (one browser each, cap {PLACE_ORDER_MAX_PARALLEL_USERS}).</p>
                    </div>
                    {order.userSource === 'account' && !customers.find(item => item.email === order.email) && (
                        <div className="grid sm:grid-cols-2 gap-2">
                            <input value={order.email} onChange={e => patch({ email: e.target.value })} placeholder="CIAM email" className="p-2 text-xs border rounded-lg" />
                            <input type="password" value={order.password} onChange={e => patch({ password: e.target.value })} placeholder="CIAM password" className="p-2 text-xs border rounded-lg" />
                        </div>
                    )}

                    <div className="grid sm:grid-cols-2 gap-2">
                        <label className="space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Payment</span>
                            <select value={order.paymentType} onChange={e => patch({ paymentType: e.target.value })} className="w-full p-2 text-xs border rounded-lg">
                                {PLACE_PAYMENTS.map(method => <option key={method.id} value={method.id}>{method.label}</option>)}
                            </select>
                        </label>
                        <label className="space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Fallback if 2C2P card fails</span>
                            <select value={order.fallbackPaymentType} onChange={e => patch({ fallbackPaymentType: e.target.value })} className="w-full p-2 text-xs border rounded-lg">
                                {PLACE_PAYMENTS.map(method => <option key={method.id} value={method.id}>{method.label}</option>)}
                            </select>
                        </label>
                    </div>

                    {(order.paymentType === 'ATOME' || order.fallbackPaymentType === 'ATOME') && (
                        <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-[11px] space-y-1">
                            <p className="font-bold">Atome sandbox (Playwright, 90s per step)</p>
                            <ol className="list-decimal pl-4 space-y-0.5 text-muted-foreground">
                                <li><code>div.tab</code> Pay in Browser</li>
                                <li><code>input[name=mobile]</code> 80000239 · <code>input[name=otp]</code> 4108 · Next</li>
                                <li><code>div.confirm-order-btn</code> then <code>div.back-btn</code> Back to merchant</li>
                                <li><code>button.route-btn[data-url=https://dev.ishopchangi.com/orders]</code> Redirect to devsf</li>
                            </ol>
                        </div>
                    )}

                    <div className="grid sm:grid-cols-3 gap-2">
                        <label className="space-y-1 sm:col-span-3">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Promo / e-vouchers codes</span>
                            <input value={order.voucherCodes} onChange={e => patch({ voucherCodes: e.target.value })} placeholder="comma separated voucher IDs" className="w-full p-2 text-xs border rounded-lg font-mono" />
                        </label>
                        <RewardField label="CR points" mode={order.crMode} amount={order.crAmount} onMode={crMode => patch({ crMode })} onAmount={crAmount => patch({ crAmount })} />
                        <RewardField label="Skytrax / EVS" mode={order.evsMode} amount={order.evsAmount} onMode={evsMode => patch({ evsMode })} onAmount={evsAmount => patch({ evsAmount })} />
                    </div>

                    <ProductPicker
                        session={session}
                        lines={lines}
                        onChange={next => onChange(withOrderLines(order, next))}
                    />
                </div>
            )}
        </section>
    );
};

function RewardField({
    label,
    mode,
    amount,
    onMode,
    onAmount
}: {
    label: string;
    mode: 'off' | 'max' | 'amount';
    amount: number;
    onMode: (mode: 'off' | 'max' | 'amount') => void;
    onAmount: (amount: number) => void;
}) {
    return (
        <label className="space-y-1">
            <span className="text-[10px] font-bold uppercase text-muted-foreground">{label}</span>
            <div className="flex gap-2">
                <select value={mode} onChange={e => onMode(e.target.value as 'off' | 'max' | 'amount')} className="flex-1 p-2 text-xs border rounded-lg">
                    <option value="off">Off</option>
                    <option value="max">Max available</option>
                    <option value="amount">Amount S$</option>
                </select>
                {mode === 'amount' && (
                    <input
                        type="number"
                        min={5}
                        step={label.toLowerCase().includes('sky') ? 5 : 1}
                        value={amount}
                        onChange={e => {
                            const sky = label.toLowerCase().includes('sky');
                            const raw = Number(e.target.value) || 5;
                            onAmount(sky ? Math.max(5, Math.floor(raw / 5) * 5) : Math.max(5, Math.floor(raw)));
                        }}
                        className="w-20 p-2 text-xs border rounded-lg"
                    />
                )}
            </div>
            <p className="text-[10px] text-muted-foreground">
                {label.toLowerCase().includes('sky')
                    ? 'SkyTrax applies in S$5 steps (5, 10, 15…). Max is this-order redemption, not the wallet.'
                    : 'CR: multiples of 200 points from 1000 (S$5+). OCC amount is integer S$.'}
            </p>
        </label>
    );
}

export default OrderCard;
