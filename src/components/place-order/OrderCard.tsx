import React from 'react';
import { ChevronDown, ChevronRight, Copy, Trash2 } from 'lucide-react';
import { CommerceSession } from '../../api/commerceApi';
import ConsignmentCard from './ConsignmentCard';
import { PLACE_PAYMENTS, PlaceCustomer, PlaceOrderDraft, emptyConsignment, nextCheckoutType } from './model';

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
    const usedTypes = order.consignments.map(item => item.checkoutType);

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
                        {order.consignments.length} consignment{order.consignments.length === 1 ? '' : 's'} · {order.consignments.reduce((sum, item) => sum + item.products.length, 0)} products · ×{order.copies}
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
                                value={order.userSource === 'current' ? 'current' : (customers.find(item => item.email === order.email)?.id || 'manual')}
                                onChange={e => {
                                    const value = e.target.value;
                                    if (value === 'current') {
                                        patch({ userSource: 'current', email: '', password: '', accessToken: '' });
                                        return;
                                    }
                                    const picked = customers.find(item => item.id === value);
                                    if (picked) {
                                        patch({ userSource: 'account', email: picked.email, password: picked.password, accessToken: picked.accessToken });
                                        return;
                                    }
                                    patch({ userSource: 'account' });
                                }}
                                className="w-full p-2 text-xs border rounded-lg"
                            >
                                <option value="current">Current hub login{currentEmail ? ` (${currentEmail})` : ''}</option>
                                {customers.map(customer => (
                                    <option key={customer.id} value={customer.id}>
                                        {customer.email || 'Untitled customer'}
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
                            <input type="number" min={1} max={10} value={order.copies} onChange={e => patch({ copies: Math.max(1, Number(e.target.value) || 1) })} className="w-full p-2 text-xs border rounded-lg" />
                        </label>
                        <p className="text-[11px] text-muted-foreground self-end">Same email stays serial. Different emails start together (one browser each, cap 10).</p>
                    </div>
                    {order.userSource === 'account' && (
                        <div className="space-y-2">
                            <div className="grid sm:grid-cols-2 gap-2">
                                <input value={order.email} onChange={e => patch({ email: e.target.value })} placeholder="CIAM email" className="p-2 text-xs border rounded-lg" />
                                <input type="password" value={order.password} onChange={e => patch({ password: e.target.value })} placeholder="CIAM password (or use token)" className="p-2 text-xs border rounded-lg" />
                            </div>
                            <input
                                value={order.accessToken}
                                onChange={e => patch({ accessToken: e.target.value })}
                                placeholder="OCC user token (optional — skips Playwright CIAM)"
                                className="w-full p-2 text-[11px] font-mono border rounded-lg"
                            />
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

                    <div className="space-y-3">
                        <div className="flex justify-between items-center">
                            <p className="text-[10px] font-bold uppercase text-muted-foreground">Consignments · {order.consignments.length} added</p>
                            <button
                                type="button"
                                disabled={order.consignments.length >= 5}
                                onClick={() => patch({ consignments: [...order.consignments, emptyConsignment(nextCheckoutType(usedTypes))] })}
                                className="text-[11px] font-bold text-sky-700 disabled:opacity-40"
                            >
                                + Add consignment
                            </button>
                        </div>
                        {order.consignments.map((consignment, consignmentIndex) => (
                            <ConsignmentCard
                                key={consignment.id}
                                index={consignmentIndex + 1}
                                consignment={consignment}
                                session={session}
                                canRemove={order.consignments.length > 1}
                                usedTypes={usedTypes}
                                onChange={next => patch({ consignments: order.consignments.map(item => item.id === consignment.id ? next : item) })}
                                onRemove={() => patch({ consignments: order.consignments.filter(item => item.id !== consignment.id) })}
                            />
                        ))}
                    </div>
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
                    <input type="number" min={5} step={1} value={amount} onChange={e => onAmount(Math.max(5, Math.floor(Number(e.target.value) || 5)))} className="w-20 p-2 text-xs border rounded-lg" />
                )}
            </div>
            {label.toLowerCase().includes('cr') && (
                <p className="text-[10px] text-muted-foreground">OCC only accepts integer S$ ≥ 5.</p>
            )}
        </label>
    );
}

export default OrderCard;
