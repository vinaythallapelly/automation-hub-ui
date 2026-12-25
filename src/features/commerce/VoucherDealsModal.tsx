import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Ticket, X } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import {
    CommerceSession,
    DealCard,
    VoucherDealsBoard,
    asCart,
    asVoucherDeals,
    commerceApplyVoucher,
    commerceDeleteVoucher,
    commerceVoucherDeals,
    clampVoucherDealsPageSize,
    loadVoucherDealsPageSize,
    persistVoucherDealsPageSize,
    VOUCHER_DEALS_PAGE_SIZES,
    moneyNeg,
    isCouponApplyRace,
    parseCommerceError,
    parseCouponError,
    priceValue
} from './commerceApi';

export function dealBadgeClass(badge?: string) {
    const value = (badge || '').toLowerCase();
    if (value.includes('monarch')) {
        return 'bg-zinc-900 text-white';
    }
    if (value.includes('sitewide')) {
        return 'bg-fuchsia-600 text-white';
    }
    if (value.includes('brand')) {
        return 'bg-emerald-600 text-white';
    }
    return 'bg-violet-500 text-white';
}

export function DealTermsModal({
    title,
    terms,
    onClose
}: {
    title: string;
    terms: string;
    onClose: () => void;
}) {
    return (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
            <div
                className="w-full max-w-lg max-h-[80vh] overflow-y-auto rounded-xl bg-card p-5 space-y-3"
                onClick={e => e.stopPropagation()}
            >
                <div className="flex items-start justify-between gap-3">
                    <h3 className="text-base font-bold">Terms & Conditions</h3>
                    <button type="button" onClick={onClose} className="p-1 text-muted-foreground hover:text-foreground">
                        <X className="w-4 h-4" />
                    </button>
                </div>
                <p className="text-sm font-semibold">{title}</p>
                <div className="text-xs text-muted-foreground whitespace-pre-wrap leading-relaxed">{terms}</div>
            </div>
        </div>
    );
}

export function VoucherDealsModal({
    session,
    cart,
    onClose,
    onCart,
    onShopNow
}: {
    session: CommerceSession;
    cart?: Record<string, unknown> | null;
    onClose: () => void;
    onCart: (cart: Record<string, unknown>) => void;
    onShopNow: (url?: string) => void;
}) {
    const [board, setBoard] = useState<VoucherDealsBoard | null>(null);
    const [busy, setBusy] = useState(true);
    const [applying, setApplying] = useState<string | null>(null);
    const [page, setPage] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const [pageSize, setPageSize] = useState(loadVoucherDealsPageSize);
    const [applyRace, setApplyRace] = useState<{ code: string; display: string } | null>(null);
    // React StrictMode replays mount effects in development. Keep the initial
    // request idempotent so opening the wallet does not issue two OCC calls.
    const initialLoadKey = useRef<string | null>(null);

    const load = async (currentPage = 0, size = pageSize) => {
        setBusy(true);
        try {
            const next = asVoucherDeals(await commerceVoucherDeals(session, currentPage, size));
            const listed = (next.available || []).reduce((n, section) => n + section.items.length, 0)
                + (next.notApplicable || []).reduce((n, section) => n + section.items.length, 0);
            const paging = next.pagination;
            let pages = paging?.totalPages || 1;
            if ((!paging || pages <= 1) && listed === size) {
                pages = Math.max(pages, currentPage + 2);
            }
            if (listed === 0 && currentPage > 0) {
                pages = currentPage;
            }
            setBoard(next);
            setPage(paging?.currentPage ?? currentPage);
            setTotalPages(Math.max(1, pages));
        } catch (error) {
            setBoard({ saved: '', applied: [], available: [], notApplicable: [] });
            setPage(0);
            setTotalPages(1);
            toast.error('Voucher deals failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    useEffect(() => {
        const key = `${session.token}|${session.cartId}`;
        if (initialLoadKey.current === key) {
            return;
        }
        initialLoadKey.current = key;
        void load(0);
    }, [session.token, session.cartId]);

    const applied = board?.applied || [];
    const appliedCodes = new Set(applied.map(item => (item.voucherCode || '').toLowerCase()).filter(Boolean));
    const availableCount = (board?.available || []).reduce((n, section) => n + section.items.length, 0);
    const lockedCount = (board?.notApplicable || []).reduce((n, section) => n + section.items.length, 0);

    const apply = async (deal: DealCard) => {
        const code = deal.voucherCode;
        if (!code) {
            toast.error('No voucher code', 'This deal has no code to apply.');
            return;
        }
        setApplying(code);
        try {
            onCart(asCart(await commerceApplyVoucher(session, code, true)));
            toast.success('Voucher applied', code);
            await load(0);
        } catch (error) {
            const parsed = parseCouponError(error);
            if (isCouponApplyRace(parsed.message) || isCouponApplyRace(parsed.display)) {
                setApplyRace({ code, display: parsed.display || parseCommerceError(error) });
            } else {
                toast.error('Voucher failed', parsed.display || parseCommerceError(error));
            }
        } finally {
            setApplying(null);
        }
    };

    const remove = async (deal: DealCard) => {
        const code = deal.voucherCode;
        if (!code) {
            return;
        }
        setApplying(code);
        try {
            onCart(asCart(await commerceDeleteVoucher(session, code, true)));
            toast.success('Voucher removed', code);
            await load(0);
        } catch (error) {
            toast.error('Remove voucher failed', parseCommerceError(error));
        } finally {
            setApplying(null);
        }
    };

    const locked = applying != null;
    const walletSaved = cart?.voucherDiscounts;
    const savedLabel = board?.saved
        || (Math.abs(priceValue(walletSaved)) > 0 ? moneyNeg(walletSaved) : '');

    return (
        <div className="fixed inset-0 z-50 bg-black/40 flex justify-end" onClick={onClose}>
            <aside
                className="w-full max-w-md h-full bg-background overflow-y-auto shadow-xl"
                onClick={e => e.stopPropagation()}
            >
                <div className="sticky top-0 bg-background border-b px-4 py-3 flex items-center justify-between gap-3">
                    <h2 className="text-base font-bold shrink-0">Select Voucher</h2>
                    <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground ml-auto">
                        pageSize
                        <select
                            value={VOUCHER_DEALS_PAGE_SIZES.includes(pageSize as (typeof VOUCHER_DEALS_PAGE_SIZES)[number]) ? pageSize : 'custom'}
                            disabled={busy}
                            onChange={e => {
                                if (e.target.value === 'custom') {
                                    return;
                                }
                                const size = persistVoucherDealsPageSize(Number(e.target.value));
                                setPageSize(size);
                                void load(0, size);
                            }}
                            className="border rounded px-1.5 py-1 text-xs text-foreground bg-background"
                        >
                            {VOUCHER_DEALS_PAGE_SIZES.map(size => (
                                <option key={size} value={size}>{size}</option>
                            ))}
                            {!VOUCHER_DEALS_PAGE_SIZES.includes(pageSize as (typeof VOUCHER_DEALS_PAGE_SIZES)[number]) && (
                                <option value="custom">{pageSize}</option>
                            )}
                        </select>
                        <input
                            type="number"
                            min={1}
                            max={1000}
                            value={pageSize}
                            disabled={busy}
                            onChange={e => setPageSize(clampVoucherDealsPageSize(e.target.value))}
                            onBlur={e => {
                                const size = persistVoucherDealsPageSize(clampVoucherDealsPageSize(e.target.value));
                                setPageSize(size);
                                void load(0, size);
                            }}
                            className="w-16 border rounded px-1.5 py-1 text-xs text-foreground bg-background"
                        />
                    </label>
                    <button type="button" onClick={onClose} className="p-1 text-muted-foreground hover:text-foreground">
                        <X className="w-4 h-4" />
                    </button>
                </div>
                <div className="p-4 space-y-6">
                    {busy && !board ? (
                        <p className="text-sm text-muted-foreground py-10 text-center">Loading vouchers…</p>
                    ) : (
                        <>
                            {savedLabel && (
                                <p className="text-sm">
                                    You have saved <span className="text-rose-600 font-bold">{savedLabel}</span>!
                                </p>
                            )}
                            <VoucherFold title="Applied" count={applied.length} defaultOpen={applied.length > 0}>
                                {applied.length === 0 ? (
                                    <p className="text-xs text-muted-foreground">No voucher applied to this bag.</p>
                                ) : (
                                    applied.map(deal => (
                                        <VoucherDealCard
                                            key={`applied-${deal.id}`}
                                            deal={deal}
                                            state="applied"
                                            busy={locked}
                                            onRemove={() => void remove(deal)}
                                        />
                                    ))
                                )}
                            </VoucherFold>
                            <VoucherFold title="Available Vouchers" count={availableCount} defaultOpen>
                                {availableCount === 0 && (
                                    <p className="text-xs text-muted-foreground">No vouchers available for this bag.</p>
                                )}
                                {(board?.available || []).map(section => (
                                    <div key={`available-${section.title}`} className="space-y-3">
                                        <p className="text-xs font-semibold">{section.title}</p>
                                        {section.items
                                            .filter(deal => !appliedCodes.has((deal.voucherCode || '').toLowerCase()))
                                            .map(deal => (
                                                <VoucherDealCard
                                                    key={`available-${section.title}-${deal.id}`}
                                                    deal={deal}
                                                    state="available"
                                                    busy={locked}
                                                    onApply={() => void apply(deal)}
                                                />
                                            ))}
                                    </div>
                                ))}
                            </VoucherFold>
                            <VoucherFold
                                key={`na-${lockedCount}`}
                                title="Not Applicable Vouchers"
                                count={lockedCount}
                                hint="Same apply restriction message + params. Voucher is not redeemed. Applied and Available are unchanged."
                                defaultOpen={lockedCount > 0}
                            >
                                {lockedCount === 0 ? (
                                    <p className="text-xs text-muted-foreground">No locked vouchers for this bag.</p>
                                ) : (
                                    (board?.notApplicable || []).map(section => (
                                        <div key={`locked-${section.title}`} className="space-y-3">
                                            <p className="text-xs font-semibold">{section.title}</p>
                                            {section.items.map(deal => (
                                                <VoucherDealCard
                                                    key={`locked-${section.title}-${deal.id}`}
                                                    deal={deal}
                                                    state="locked"
                                                    onShopNow={() => onShopNow(deal.shopNowUrl)}
                                                />
                                            ))}
                                        </div>
                                    ))
                                )}
                            </VoucherFold>
                            {(totalPages > 1 || page > 0) && (
                                <div className="flex items-center justify-between gap-3 text-xs pt-1">
                                    <button
                                        type="button"
                                        disabled={busy || page <= 0}
                                        onClick={() => void load(page - 1)}
                                        className="px-2 py-1 border rounded disabled:opacity-40"
                                    >
                                        Prev
                                    </button>
                                    <span>
                                        page {page + 1}/{Math.max(totalPages, 1)}
                                        {board?.pagination?.totalResults ? ` · ${board.pagination.totalResults}` : ''}
                                    </span>
                                    <button
                                        type="button"
                                        disabled={busy || page + 1 >= totalPages}
                                        onClick={() => void load(page + 1)}
                                        className="px-2 py-1 border rounded disabled:opacity-40"
                                    >
                                        Next
                                    </button>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </aside>
            {applyRace && (
                <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4" onClick={() => setApplyRace(null)}>
                    <div className="w-full max-w-sm rounded-xl bg-card p-5 space-y-3" onClick={e => e.stopPropagation()}>
                        <h3 className="text-sm font-bold">Could not apply {applyRace.code}</h3>
                        <p className="text-xs text-muted-foreground">{applyRace.display}</p>
                        <p className="text-xs text-muted-foreground">The voucher list may be stale. Reload and try again.</p>
                        <div className="flex justify-end gap-2">
                            <button type="button" className="px-3 py-1.5 border rounded-lg text-xs font-bold" onClick={() => setApplyRace(null)}>
                                Close
                            </button>
                            <button
                                type="button"
                                className="px-3 py-1.5 bg-primary text-primary-foreground rounded-lg text-xs font-bold"
                                onClick={() => {
                                    setApplyRace(null);
                                    void load(0);
                                }}
                            >
                                Reload vouchers
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

function VoucherFold({
    title,
    count,
    hint,
    defaultOpen,
    children
}: {
    title: string;
    count: number;
    hint?: string;
    defaultOpen?: boolean;
    children: React.ReactNode;
}) {
    const [open, setOpen] = useState(defaultOpen !== false);
    return (
        <section className="rounded-xl border bg-card/40">
            <button
                type="button"
                onClick={() => setOpen(value => !value)}
                className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left"
                aria-expanded={open}
            >
                <span className="text-sm font-bold">
                    {title} ({count})
                </span>
                <ChevronDown className={`w-4 h-4 text-muted-foreground shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {open && (
                <div className="px-3 pb-3 space-y-3">
                    {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
                    {children}
                </div>
            )}
        </section>
    );
}

function VoucherDealCard({
    deal,
    state,
    busy,
    onApply,
    onRemove,
    onShopNow
}: {
    deal: DealCard;
    state: 'applied' | 'available' | 'locked';
    busy?: boolean;
    onApply?: () => void;
    onRemove?: () => void;
    onShopNow?: () => void;
}) {
    const [termsOpen, setTermsOpen] = useState(false);
    return (
        <>
            <article className="relative rounded-xl border bg-card p-4">
                {deal.badge && (
                    <span className={`absolute top-3 right-3 rounded-full px-2 py-0.5 text-[9px] font-bold ${dealBadgeClass(deal.badge)}`}>
                        {deal.badge}
                    </span>
                )}
                <h3 className="text-base font-bold pr-20">{deal.title}</h3>
                {deal.subtitle && <p className="text-xs text-muted-foreground mt-1 pr-8">{deal.subtitle}</p>}
                {deal.voucherCode && deal.voucherCode !== deal.title && (
                    <p className="text-xs mt-1 pr-8">
                        <span className="text-muted-foreground">Code </span>
                        <span className="font-mono font-semibold tracking-wide">{deal.voucherCode}</span>
                    </p>
                )}
                <p className="text-[11px] text-muted-foreground mt-2">
                    {deal.validUntil ? <>Valid till {deal.validUntil}. </> : null}
                    {deal.terms ? (
                        <button type="button" onClick={() => setTermsOpen(true)} className="underline decoration-dotted">
                            T&C
                        </button>
                    ) : null}
                </p>
                {deal.expiresLabel && state !== 'locked' && (
                    <p className="text-[11px] text-muted-foreground mt-1">Expires in: {deal.expiresLabel}</p>
                )}
                {state === 'applied' && (
                    <div className="mt-3 flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-emerald-600 inline-flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" /> Applied!
                        </p>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={onRemove}
                            className="text-[11px] font-bold text-rose-600 disabled:opacity-40"
                        >
                            REMOVE
                        </button>
                    </div>
                )}
                {state === 'available' && (
                    <div className="mt-3 flex justify-end">
                        <button
                            type="button"
                            disabled={busy || !deal.voucherCode}
                            onClick={onApply}
                            className="px-3 py-1 rounded-full border border-rose-400 text-rose-600 text-[11px] font-bold uppercase disabled:opacity-40"
                        >
                            Apply
                        </button>
                    </div>
                )}
                {state === 'locked' && (
                    <div className="mt-2 space-y-1">
                        {deal.validUntil && (
                            <p className="text-[11px] text-muted-foreground">
                                Valid till {deal.validUntil}.
                                {!deal.fullyRedeemed && (
                                    <>
                                        {' '}
                                        <button type="button" onClick={() => onShopNow?.()} className="text-violet-700 font-semibold">
                                            Shop Now
                                        </button>
                                    </>
                                )}
                            </p>
                        )}
                        {deal.unlockMessage && <p className="text-[11px] text-rose-600 font-medium">{deal.unlockMessage}</p>}
                        {deal.errorMessage && (
                            <p className="text-[10px] font-mono text-muted-foreground break-all">
                                {deal.errorMessage}
                                {deal.errorParams && Object.keys(deal.errorParams).length
                                    ? `  ${JSON.stringify(deal.errorParams)}`
                                    : ''}
                            </p>
                        )}
                        {!deal.validUntil && !deal.fullyRedeemed && (
                            <button type="button" onClick={() => onShopNow?.()} className="text-[11px] text-violet-700 font-semibold">
                                Shop Now
                            </button>
                        )}
                    </div>
                )}
            </article>
            {termsOpen && deal.terms && (
                <DealTermsModal title={deal.title} terms={deal.terms} onClose={() => setTermsOpen(false)} />
            )}
        </>
    );
}

export function VouchersCodesPanel({
    code,
    onCode,
    locked,
    onApply,
    onViewAll
}: {
    code: string;
    onCode: (value: string) => void;
    locked: boolean;
    onApply: () => void;
    onViewAll: () => void;
}) {
    return (
        <div className="rounded-xl overflow-hidden bg-gradient-to-r from-fuchsia-800 to-violet-700 text-white p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold inline-flex items-center gap-1.5">
                    <Ticket className="w-4 h-4" /> Vouchers/Codes
                </p>
                <button type="button" onClick={onViewAll} className="text-[11px] font-semibold inline-flex items-center gap-0.5">
                    View all vouchers ›
                </button>
            </div>
            <div className="flex items-center bg-white rounded-full overflow-hidden text-foreground">
                <input
                    value={code}
                    onChange={e => onCode(e.target.value)}
                    placeholder="Enter Promo Code"
                    disabled={locked}
                    className="flex-1 px-3 py-2 text-xs bg-transparent outline-none min-w-0"
                />
                <button
                    type="button"
                    disabled={locked || !code.trim()}
                    onClick={onApply}
                    className="px-3 py-2 text-[10px] font-bold text-fuchsia-800 disabled:opacity-40"
                >
                    APPLY
                </button>
            </div>
        </div>
    );
}
