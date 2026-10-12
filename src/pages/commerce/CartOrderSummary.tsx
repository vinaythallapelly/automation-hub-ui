import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import {
    AppliedVoucher,
    CommerceSession,
    RewardDetails,
    appliedVouchers,
    asCart,
    cartItemCount,
    commerceApplyVoucher,
    commerceDeleteVoucher,
    commerceGetCart,
    commerceRedeemCr,
    commerceRedeemEvs,
    commerceResetCr,
    commerceResetEvs,
    commerceRewardDetails,
    money,
    moneyNeg,
    parseCommerceError,
    priceValue,
    voucherCodeOf,
    voucherDiscount
} from '../../api/commerceApi';

type SummaryProps = {
    cart: Record<string, unknown> | null;
    session?: CommerceSession | null;
    busy?: boolean;
    allowPromo?: boolean;
    totalLabel?: 'Total' | 'Net Total';
    showShippingNote?: boolean;
    earnedLabel?: string;
    checkoutHref?: string;
    shippingFee?: unknown;
    onCart?: (cart: Record<string, unknown>) => void;
};

export const CartOrderSummary: React.FC<SummaryProps> = ({
    cart,
    session,
    busy = false,
    allowPromo = true,
    totalLabel = 'Total',
    showShippingNote = false,
    earnedLabel = 'Earned Changi Rewards Points*',
    checkoutHref,
    shippingFee,
    onCart
}) => {
    const [code, setCode] = useState('');
    const [working, setWorking] = useState(false);
    const [promoNote, setPromoNote] = useState('');
    const locked = busy || working;
    const items = cartItemCount(cart);
    const vouchers = appliedVouchers(cart);
    const bcrs = cart?.totalBcrsAmount;
    const crValue = cart?.appliedCRValue;
    const evsValue = cart?.appliedSkyTraxVoucherValue;
    const earned = Number(cart?.crPoints || 0);
    const total = cart?.netTotal || cart?.totalPrice;
    const payable = cart?.totalPriceWithTax || cart?.totalPrice;
    const shipping = shippingFee ?? cart?.deliveryCost;
    const shippingAmount = priceValue(shipping);

    const refresh = async () => {
        if (!session) {
            return;
        }
        onCart?.(asCart(await commerceGetCart(session)));
    };

    const applyPromo = async () => {
        if (!session || !code.trim()) {
            return;
        }
        setWorking(true);
        try {
            onCart?.(asCart(await commerceApplyVoucher(session, code.trim())));
            setPromoNote('Promo code applied successfully.');
            setCode('');
            toast.success('Voucher applied', code.trim());
        } catch (error) {
            setPromoNote('');
            toast.error('Voucher failed', parseCommerceError(error));
        } finally {
            setWorking(false);
        }
    };

    const removePromo = async (voucher: AppliedVoucher) => {
        const voucherId = voucherCodeOf(voucher);
        if (!session || !voucherId) {
            return;
        }
        setWorking(true);
        try {
            onCart?.(asCart(await commerceDeleteVoucher(session, voucherId)));
            setPromoNote('');
            toast.success('Voucher removed', voucherId);
        } catch (error) {
            toast.error('Remove voucher failed', parseCommerceError(error));
            try {
                await refresh();
            } catch {
                /* keep current cart */
            }
        } finally {
            setWorking(false);
        }
    };

    return (
        <aside className="border rounded-xl bg-card p-4 space-y-3 lg:sticky lg:top-4">
            <h3 className="text-sm font-bold">Order Summary</h3>
            <SummaryRow label={`Subtotal (${items} item${items === 1 ? '' : 's'})`} value={money(cart?.subTotal || cart?.totalPrice)} />
            {allowPromo && vouchers.length === 0 && (
                <div className="flex gap-2">
                    <input
                        value={code}
                        onChange={e => setCode(e.target.value)}
                        placeholder="Enter Promo Code"
                        disabled={locked}
                        className="flex-1 p-2 text-xs border rounded-lg"
                    />
                    <button
                        type="button"
                        disabled={locked || !code.trim()}
                        onClick={() => void applyPromo()}
                        className="px-3 py-1 text-[10px] font-bold border rounded-lg disabled:opacity-40"
                    >
                        APPLY
                    </button>
                </div>
            )}
            {vouchers.map(voucher => {
                const voucherId = voucherCodeOf(voucher);
                const discount = voucherDiscount(voucher, cart);
                return (
                    <div key={voucherId || 'promo'} className="space-y-1">
                        <SummaryRow
                            label={`Promo code applied - ${voucherId}`}
                            value={discount ? moneyNeg(discount) : '—'}
                            muted
                        />
                        <div className="flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5">
                            <span className="text-[11px] text-emerald-700">{voucherId}</span>
                            <button
                                type="button"
                                disabled={locked}
                                onClick={() => void removePromo(voucher)}
                                className="text-[10px] font-bold text-rose-700 disabled:opacity-40"
                            >
                                REMOVE
                            </button>
                        </div>
                    </div>
                );
            })}
            {promoNote && <p className="text-[11px] text-emerald-700">{promoNote}</p>}
            <SummaryRow label={totalLabel} value={money(total)} />
            <SummaryRow label="Shipping fee" value={shippingAmount > 0 ? money(shipping) : 'S$0.00'} />
            {showShippingNote && shippingAmount <= 0 && (
                <p className="text-[10px] text-muted-foreground">Shipping fee will be calculated at checkout</p>
            )}
            {priceValue(bcrs) > 0 && <SummaryRow label="BCRS Deposit" value={`+${money(bcrs)}`} />}
            {priceValue(crValue) > 0 && <SummaryRow label="Redeemed CR Points" value={moneyNeg(crValue)} muted />}
            {priceValue(evsValue) > 0 && <SummaryRow label="Redeemed Skytrax Voucher" value={moneyNeg(evsValue)} muted />}
            <div className="border-t pt-2">
                <SummaryRow label="Amount Payable" value={money(payable)} strong />
            </div>
            {earned > 0 && (
                <p className="text-[11px] text-violet-700">{earnedLabel} +{earned}</p>
            )}
            {checkoutHref && (
                <Link to={checkoutHref} className="block text-center px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg">
                    Secure checkout
                </Link>
            )}
        </aside>
    );
};

export const CheckoutRewards: React.FC<{
    session: CommerceSession;
    cart: Record<string, unknown> | null;
    busy?: boolean;
    onCart: (cart: Record<string, unknown>) => void;
}> = ({ session, cart, busy = false, onCart }) => {
    const [rewards, setRewards] = useState<RewardDetails | null>(null);

    const loadRewards = async () => {
        try {
            setRewards(await commerceRewardDetails(session));
        } catch {
            setRewards(null);
        }
    };

    useEffect(() => {
        void loadRewards();
    }, [session.token, session.cartId, cart?.appliedCRValue, cart?.appliedSkyTraxVoucherValue]);

    return (
        <div className="space-y-4">
            <RewardRedeemCard
                title="Redeem Your Changi Rewards Points"
                hint="You can only redeem Changi Rewards points in multiples of 200, starting with 1000 Changi Rewards points."
                availableLabel={
                    rewards?.crPoints
                        ? `Total Points Available: ${Math.round(Number(rewards.crPoints.rewardPoints || 0))} Points`
                        : 'Total Points Available: —'
                }
                amountLabel={
                    rewards?.crPoints
                        ? `Total Amount Available for Redemption: S$${Number(rewards.crPoints.balanceAmount || 0).toFixed(0)} (${Math.round(Number(rewards.crPoints.redeemablePoints || 0))} Points)`
                        : undefined
                }
                applied={priceValue(cart?.appliedCRValue)}
                max={Number(rewards?.crPoints?.maximumRedemptionAmount || rewards?.crPoints?.balanceAmount || 0)}
                min={5}
                step={1}
                busy={busy}
                onRedeem={async amount => {
                    onCart(asCart(await commerceRedeemCr(session, amount)));
                    await loadRewards();
                }}
                onReset={async () => {
                    onCart(asCart(await commerceResetCr(session)));
                    await loadRewards();
                }}
            />
            <RewardRedeemCard
                title="Redeem Skytrax Vouchers"
                hint="Redeem Skytrax / EVS voucher value against this order in SGD."
                availableLabel={
                    rewards?.skyTrax
                        ? `Total Voucher Value: S$${Number(rewards.skyTrax.totalVoucherValue || 0).toFixed(2)}${rewards.skyTrax.totalVoucherCount ? ` (${rewards.skyTrax.totalVoucherCount} voucher${rewards.skyTrax.totalVoucherCount === 1 ? '' : 's'})` : ''}`
                        : 'Total Voucher Value: —'
                }
                amountLabel={
                    rewards?.skyTrax?.maximumRedemptionAmount != null
                        ? `Maximum redemption: S$${Number(rewards.skyTrax.maximumRedemptionAmount).toFixed(2)}`
                        : undefined
                }
                applied={priceValue(cart?.appliedSkyTraxVoucherValue)}
                max={Number(rewards?.skyTrax?.maximumRedemptionAmount || rewards?.skyTrax?.totalVoucherValue || 0)}
                min={1}
                step={1}
                busy={busy}
                onRedeem={async amount => {
                    onCart(asCart(await commerceRedeemEvs(session, amount)));
                    await loadRewards();
                }}
                onReset={async () => {
                    onCart(asCart(await commerceResetEvs(session)));
                    await loadRewards();
                }}
            />
        </div>
    );
};

function RewardRedeemCard({
    title,
    hint,
    availableLabel,
    amountLabel,
    applied,
    max,
    min,
    step,
    busy,
    onRedeem,
    onReset
}: {
    title: string;
    hint: string;
    availableLabel: string;
    amountLabel?: string;
    applied: number;
    max: number;
    min: number;
    step: number;
    busy?: boolean;
    onRedeem: (amount: number) => Promise<void>;
    onReset: () => Promise<void>;
}) {
    const appliedNow = applied > 0;
    const defaultAmount = appliedNow ? applied : Math.min(Math.max(min, step), max > 0 ? max : min);
    const [amount, setAmount] = useState(defaultAmount);
    const [working, setWorking] = useState(false);
    const cap = max > 0 ? max : defaultAmount;
    const locked = busy || working || appliedNow;

    useEffect(() => {
        setAmount(appliedNow ? applied : Math.min(Math.max(min, step), cap));
    }, [applied, appliedNow, cap, min, step]);

    const bump = (delta: number) => {
        setAmount(prev => Number(Math.min(cap, Math.max(min, prev + delta)).toFixed(2)));
    };

    const run = async (action: () => Promise<void>, ok: string, fail: string) => {
        setWorking(true);
        try {
            await action();
            toast.success(ok);
        } catch (error) {
            toast.error(fail, parseCommerceError(error));
        } finally {
            setWorking(false);
        }
    };

    return (
        <section className="border rounded-xl bg-card p-4 space-y-3">
            <div>
                <h3 className="text-sm font-bold">{title}</h3>
                <p className="text-[11px] text-muted-foreground mt-1">{hint}</p>
            </div>
            <div className="rounded-lg border px-3 py-2 text-xs space-y-1">
                <p>{availableLabel}</p>
                {amountLabel && <p className="text-emerald-700">{amountLabel}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold">Redemption Amount:</span>
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        disabled={locked || max <= 0 || amount <= min}
                        onClick={() => bump(-step)}
                        className="h-8 w-8 border rounded-md grid place-items-center disabled:opacity-40"
                    >
                        <Minus className="w-3 h-3" />
                    </button>
                    <div className="flex items-center border rounded-md overflow-hidden">
                        <span className="px-2 text-xs text-muted-foreground">S$</span>
                        <input
                            type="number"
                            min={min}
                            max={cap}
                            step={step}
                            disabled={locked}
                            value={amount}
                            onChange={e => setAmount(Number(e.target.value) || 0)}
                            className="w-20 p-2 text-xs outline-none bg-transparent"
                        />
                    </div>
                    <button
                        type="button"
                        disabled={locked || max <= 0 || amount >= cap}
                        onClick={() => bump(step)}
                        className="h-8 w-8 border rounded-md grid place-items-center disabled:opacity-40"
                    >
                        <Plus className="w-3 h-3" />
                    </button>
                </div>
                {appliedNow ? (
                    <button
                        type="button"
                        disabled={busy || working}
                        onClick={() => void run(onReset, 'Rewards removed', 'Reset failed')}
                        className="text-[11px] font-bold text-rose-700 disabled:opacity-40"
                    >
                        REMOVE
                    </button>
                ) : (
                    <button
                        type="button"
                        disabled={busy || working || max <= 0 || amount < min || amount > max}
                        onClick={() => void run(() => onRedeem(amount), 'Rewards applied', 'Redeem failed')}
                        className="px-3 py-2 bg-primary text-primary-foreground text-[11px] font-bold rounded-lg disabled:opacity-40"
                    >
                        Redeem
                    </button>
                )}
            </div>
        </section>
    );
}

function SummaryRow({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
    return (
        <div className={`flex justify-between gap-3 text-xs ${strong ? 'font-bold text-sm' : ''} ${muted ? 'text-emerald-700' : ''}`}>
            <span>{label}</span>
            <span>{value}</span>
        </div>
    );
}
