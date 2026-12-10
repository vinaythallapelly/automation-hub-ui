import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Info, Minus, Plus } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import {
    AppliedVoucher,
    CommerceSession,
    RewardDetails,
    amountPayable,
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
    formatVoucherExpiry,
    money,
    moneyNeg,
    parseCommerceError,
    priceValue,
    rewardCap,
    sgdPlain,
    skyTraxVoucherLines,
    snapRewardAmount,
    voucherCodeOf,
    voucherDiscount
} from '../../api/commerceApi';
import { VoucherDealsModal, VouchersCodesPanel } from './VoucherDealsModal';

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
    const navigate = useNavigate();
    const [code, setCode] = useState('');
    const [working, setWorking] = useState(false);
    const [voucherOpen, setVoucherOpen] = useState(false);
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
            setCode('');
            toast.success('Voucher applied', code.trim());
        } catch (error) {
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
        <aside className="space-y-3 lg:sticky lg:top-4">
            {allowPromo && session?.cartId && (
                <VouchersCodesPanel
                    code={code}
                    onCode={setCode}
                    locked={locked}
                    onApply={() => void applyPromo()}
                    onViewAll={() => setVoucherOpen(true)}
                />
            )}
            <div className="border rounded-xl bg-card p-4 space-y-3">
            <h3 className="text-sm font-bold">Order Summary</h3>
            <SummaryRow label={`Subtotal (${items} Item(s))`} value={money(cart?.subTotal || cart?.totalPrice)} />
            {Math.abs(priceValue(cart?.voucherDiscounts)) > 0 && (
                <SummaryRow label="Vouchers applied" value={moneyNeg(cart?.voucherDiscounts)} />
            )}
            {vouchers.map((voucher, index) => {
                const voucherId = voucherCodeOf(voucher);
                const promoAmount = cart?.nonVoucherDiscounts;
                const lumpsPresent = cart?.voucherDiscounts != null || cart?.nonVoucherDiscounts != null;
                const discount = lumpsPresent
                    ? (index === 0 && Math.abs(priceValue(promoAmount)) > 0 ? promoAmount : undefined)
                    : voucherDiscount(voucher, cart);
                return (
                    <div key={voucherId || 'promo'} className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <p className="text-xs text-emerald-700">Promo code applied - {voucherId}</p>
                            <button
                                type="button"
                                disabled={locked}
                                onClick={() => void removePromo(voucher)}
                                className="text-[10px] font-bold text-rose-700 disabled:opacity-40"
                            >
                                REMOVE
                            </button>
                        </div>
                        <span className="text-xs text-emerald-700 whitespace-nowrap">{discount ? moneyNeg(discount) : '—'}</span>
                    </div>
                );
            })}
            {vouchers.length === 0 && Math.abs(priceValue(cart?.nonVoucherDiscounts)) > 0 && (
                <SummaryRow label="Promo code applied" value={moneyNeg(cart?.nonVoucherDiscounts)} />
            )}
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
                items > 0 ? (
                    <Link to={checkoutHref} className="block text-center px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg">
                        Secure checkout
                    </Link>
                ) : (
                    <button type="button" disabled className="block w-full text-center px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg opacity-40">
                        Secure checkout
                    </button>
                )
            )}
            </div>
            {voucherOpen && session?.cartId && (
                <VoucherDealsModal
                    session={session}
                    cart={cart}
                    onClose={() => setVoucherOpen(false)}
                    onCart={next => onCart?.(next)}
                    onShopNow={url => {
                        setVoucherOpen(false);
                        if (!url) {
                            navigate('/commerce/search');
                            return;
                        }
                        if (url.startsWith('/')) {
                            navigate(url);
                            return;
                        }
                        window.open(url, '_blank', 'noopener');
                    }}
                />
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

    const payable = amountPayable(cart);
    const crWallet = Number(rewards?.crPoints?.balanceAmount || 0);
    const crMax = rewardCap(rewards?.crPoints?.maximumRedemptionAmount, crWallet, payable);
    const evsWallet = Number(rewards?.skyTrax?.totalVoucherValue || 0);
    const evsCount = Number(rewards?.skyTrax?.totalVoucherCount || 0);
    const evsMax = rewardCap(rewards?.skyTrax?.maximumRedemptionAmount, evsWallet, payable);
    const vouchers = skyTraxVoucherLines(rewards);
    const crApplied = priceValue(cart?.appliedCRValue);
    const evsApplied = priceValue(cart?.appliedSkyTraxVoucherValue);

    return (
        <div className="space-y-4">
            <RewardRedeemCard
                title="Redeem Your CAG Staff Rewards e-Vouchers"
                hint="Redeemable in multiples of S$5, starting with minimum 1 voucher."
                info="SkyTrax / CAG staff e-vouchers. Earliest expiry is used first. Steps of S$5 only."
                applied={evsApplied}
                wallet={evsWallet}
                max={evsMax}
                min={5}
                step={5}
                busy={busy}
                onRedeem={async amount => {
                    onCart(asCart(await commerceRedeemEvs(session, amount)));
                    await loadRewards();
                }}
                onReset={async () => {
                    onCart(asCart(await commerceResetEvs(session)));
                    await loadRewards();
                }}
            >
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <p className="font-semibold">Total e-Vouchers Redeemable:</p>
                        <p className="text-[11px] italic text-muted-foreground">e-Voucher with the earliest expiry date will be used first.</p>
                    </div>
                    <p className="font-semibold whitespace-nowrap">
                        {sgdPlain(evsWallet)}{evsCount ? ` (${evsCount} voucher${evsCount === 1 ? '' : 's'})` : ''}
                    </p>
                </div>
                {vouchers.length > 0 && (
                    <ul className="divide-y border-t mt-2">
                        {vouchers.map((voucher, index) => (
                            <li key={`${voucher.name}-${index}`} className="flex items-start justify-between gap-3 py-2">
                                <div>
                                    <p className="font-semibold">{voucher.name || 'e-Voucher'}</p>
                                    {voucher.expiryDate && (
                                        <p className="text-[11px] text-muted-foreground">{formatVoucherExpiry(voucher.expiryDate)}</p>
                                    )}
                                </div>
                                <div className="text-right">
                                    <p className="font-semibold">{sgdPlain(voucher.amount)}</p>
                                    {voucher.count > 0 && (
                                        <p className="text-[11px] text-muted-foreground">{voucher.count} voucher{voucher.count === 1 ? '' : 's'}</p>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </RewardRedeemCard>
            <RewardRedeemCard
                title="Redeem Your Changi Rewards Points"
                hint="Redeemable in multiples of 200, starting with 1000 Changi Rewards points."
                info="CR points convert at 200 points = S$1. Minimum 1000 points (S$5)."
                applied={crApplied}
                wallet={crWallet}
                max={crMax}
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
            >
                <p>
                    Total Points Available:{' '}
                    <span className="font-semibold">
                        {rewards?.crPoints ? `${Math.round(Number(rewards.crPoints.rewardPoints || 0))} Points` : '—'}
                    </span>
                </p>
                {rewards?.crPoints && (
                    <p className="text-emerald-700">
                        Total Amount Redeemable:{' '}
                        <span className="font-semibold">
                            {sgdPlain(crWallet)} ({Math.round(Number(rewards.crPoints.redeemablePoints || 0))} Points)
                        </span>
                    </p>
                )}
            </RewardRedeemCard>
        </div>
    );
};

function RewardRedeemCard({
    title,
    hint,
    info,
    children,
    applied,
    wallet,
    max,
    min,
    step,
    busy,
    onRedeem,
    onReset
}: {
    title: string;
    hint: string;
    info: string;
    children: React.ReactNode;
    applied: number;
    wallet: number;
    max: number;
    min: number;
    step: number;
    busy?: boolean;
    onRedeem: (amount: number) => Promise<void>;
    onReset: () => Promise<void>;
}) {
    const appliedNow = applied > 0.009;
    const cap = max > 0 ? Number((Math.floor(max / step) * step).toFixed(2)) : 0;
    const [amount, setAmount] = useState(appliedNow ? applied : 0);
    const [working, setWorking] = useState(false);
    const locked = busy || working || appliedNow;
    const stepped = Math.abs(amount - Math.round(amount / step) * step) < 0.001;
    const canApply = !appliedNow && cap >= min && amount >= min && amount <= cap && stepped;

    useEffect(() => {
        setAmount(appliedNow ? applied : 0);
    }, [applied, appliedNow]);

    const bump = (delta: number) => {
        setAmount(prev => snapRewardAmount(prev + delta, step, min, cap));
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
                <h3 className="text-sm font-bold inline-flex items-center gap-1.5">
                    {title}
                    <span title={info} className="inline-flex text-violet-700">
                        <Info className="w-3.5 h-3.5" />
                    </span>
                </h3>
                <p className="text-[11px] text-muted-foreground mt-1">{hint}</p>
            </div>
            <div className="rounded-lg border px-3 py-2 text-xs space-y-1">{children}</div>
            <div className="text-xs space-y-0.5">
                <p>
                    Maximum redemption:{' '}
                    <span className="font-semibold">{cap > 0 ? sgdPlain(max, true) : '—'}</span>
                </p>
                <p className="text-muted-foreground">
                    This order: can redeem {sgdPlain(max > 0 ? max : 0, true)}
                    {' · '}wallet {sgdPlain(wallet)}
                    {' · '}redeemed {sgdPlain(applied, true)}
                </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-semibold">Redemption Amount:</span>
                <span className="text-xs text-muted-foreground">S$</span>
                <div className="inline-flex items-center h-10 border rounded-md overflow-hidden">
                    <button
                        type="button"
                        disabled={locked || cap < min || amount <= 0}
                        onClick={() => bump(-step)}
                        className="w-9 h-full grid place-items-center disabled:opacity-30"
                    >
                        <Minus className="w-3 h-3" />
                    </button>
                    <input
                        type="number"
                        min={0}
                        max={cap}
                        step={step}
                        disabled={locked}
                        value={amount}
                        onChange={e => setAmount(Number(e.target.value) || 0)}
                        onBlur={() => setAmount(prev => snapRewardAmount(prev, step, min, cap))}
                        className="w-14 h-full text-center text-sm outline-none bg-transparent"
                    />
                    <button
                        type="button"
                        disabled={locked || cap < min || amount >= cap}
                        onClick={() => bump(step)}
                        className="w-9 h-full grid place-items-center disabled:opacity-30"
                    >
                        <Plus className="w-3 h-3" />
                    </button>
                </div>
                {appliedNow ? (
                    <button
                        type="button"
                        disabled={busy || working}
                        onClick={() => void run(onReset, 'Rewards removed', 'Reset failed')}
                        className="text-xs font-bold text-rose-700 disabled:opacity-40"
                    >
                        REMOVE
                    </button>
                ) : (
                    <button
                        type="button"
                        disabled={busy || working || !canApply}
                        onClick={() => void run(() => onRedeem(snapRewardAmount(amount, step, min, cap)), 'Rewards applied', 'Apply failed')}
                        className="text-xs font-bold text-violet-700 disabled:opacity-40"
                    >
                        APPLY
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
