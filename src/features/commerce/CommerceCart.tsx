import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, ChevronUp, Minus, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { useCommerceSession } from './CommerceSessionBar';
import { CommerceFrame, ShopperModeToggle } from './CommerceFrame';
import {
    CartEntry,
    CartGroup,
    CHECKOUT_LABELS,
    CheckoutType,
    PwpOffer,
    PurchaseWithPurchase,
    asCart,
    asCartGroups,
    asEntries,
    asPwps,
    cartEntrySelected,
    cartGroupTitle,
    cartIdFrom,
    bagCountForShopperMode,
    bagCountShopTogether,
    CartView,
    cartBagCount,
    cartLineQty,
    cartSwitchMessage,
    commerceAddEntry,
    commerceGetCart,
    commerceRemoveShopTogetherEntry,
    commerceShopTogetherCart,
    commerceShopTogetherQty,
    isCiamLoggedIn,
    loadCartView,
    loadShopTogetherContext,
    saveCartView,
    ShopTogetherContext,
    commerceCheckEntries,
    commercePatchQty,
    commerceRemoveWishlistEntries,
    commerceUncheckEntries,
    commerceUpdateWishlistQty,
    ensureCartForMode,
    commerceRemoveEntry,
    money,
    parseCommerceError,
    productCodeOf,
    productImage,
    productRanking,
    commercePdpPath,
    rememberCommerceProduct,
    pwpCheckoutType,
    pwpVisibleForMode,
    selectedEntryPayload,
    shopDisplayName
} from './commerceApi';
import { CartOrderSummary } from './CartOrderSummary';
import { RankingPill } from './ProductRankMarks';
import { HUB_LANG_CHANGED_EVENT } from '../../lib/hubEnv';

export const CommerceCart: React.FC = () => {
    const hook = useCommerceSession();
    const { session, setSession } = hook;
    const [cart, setCart] = useState<Record<string, unknown> | null>(null);
    const [bagsCart, setBagsCart] = useState<Record<string, unknown> | null>(null);
    const [weShop, setWeShop] = useState<ShopTogetherContext | null>(null);
    const [busy, setBusy] = useState(false);
    const [view, setView] = useState<CartView>(loadCartView);
    const [langTick, setLangTick] = useState(0);
    const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
    const togetherView = view === 'shopTogether';
    const travelMode = view === 'nonTraveller' ? 'nonTraveller' : 'traveller';
    const partialRead = useRef('');
    const weShopRole = weShop?.shopper ? 'shopper' : 'buyer';

    const refresh = async (nextView = view, refreshPricing = false, opening = false) => {
        if (!session) {
            return;
        }
        setBusy(true);
        try {
            const bound = await ensureCartForMode(session, nextView === 'nonTraveller' ? 'nonTraveller' : 'traveller');
            const cartKey = JSON.stringify([bound.session.env, bound.session.userId, bound.session.cartId, nextView]);
            const partialCheckout = opening && nextView !== 'shopTogether' && partialRead.current !== cartKey;
            if (partialCheckout) {
                partialRead.current = cartKey;
            }
            let latest = bound.cart;
            try {
                if (nextView !== 'shopTogether' && bound.session.cartId) {
                    latest = await commerceGetCart(bound.session, { storefrontCart: true, refreshCart: refreshPricing, partialCheckout });
                }
            } catch (error) {
                if (partialCheckout && partialRead.current === cartKey) {
                    partialRead.current = '';
                }
                throw error;
            }
            const nextBags = asCart(latest);
            const returnedId = cartIdFrom(nextBags, bound.session.userId) || bound.session.cartId;
            if (partialCheckout && partialRead.current === cartKey) {
                partialRead.current = JSON.stringify([bound.session.env, bound.session.userId, returnedId, nextView]);
            }
            if (nextView === 'shopTogether') {
                partialRead.current = '';
            }
            setSession({ ...bound.session, cartId: returnedId });
            setBagsCart(nextBags);
            if (nextView === 'shopTogether') {
                if (!isCiamLoggedIn(bound.session)) {
                    setCart(null);
                    setWeShop(null);
                    return;
                }
                const context = await loadShopTogetherContext(bound.session);
                setWeShop(context);
                if (!context.hasList) {
                    setCart(null);
                    return;
                }
                setCart(asCart(await commerceShopTogetherCart(bound.session, context.shopper ? 'shopper' : 'buyer')));
            } else {
                setCart(nextBags);
            }
        } catch (error) {
            toast.error('Get cart failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const switchView = (next: CartView) => {
        if (next === view) {
            return;
        }
        setView(next);
        saveCartView(next);
        toast.info('Shopping cart switched', cartSwitchMessage(next));
    };

    useEffect(() => {
        const onLang = () => setLangTick(value => value + 1);
        window.addEventListener(HUB_LANG_CHANGED_EVENT, onLang);
        return () => window.removeEventListener(HUB_LANG_CHANGED_EVENT, onLang);
    }, []);

    useEffect(() => {
        void refresh(view, false, true);
    }, [session?.token, session?.cartId, langTick, view]);

    const groups = asCartGroups(cart);
    const entries = asEntries(cart);
    const types = Array.from(new Set(entries.map(entry => entry.checkoutType).filter(Boolean))) as string[];
    const pwps = togetherView ? [] : asPwps(cart).filter(item => pwpVisibleForMode(item, travelMode));
    const pwpCampaigns = pwps.filter(item => (item.type || 'PWP').toUpperCase() === 'PWP');
    const giftWraps = pwps.filter(item => /GIFT/i.test(item.type || ''));
    const travellerCount = bagCountForShopperMode(bagsCart || cart, 'traveller');
    const nonTravellerCount = bagCountForShopperMode(bagsCart || cart, 'nonTraveller');
    const shopTogetherCount = Math.max(bagCountShopTogether(bagsCart || cart), togetherView ? cartBagCount(cart) : 0);
    const bagsTotal = travellerCount + nonTravellerCount + shopTogetherCount;
    const warnings = Array.isArray(cart?.warningMessages) ? cart.warningMessages as string[] : [];

    const entryNumberOf = (entry: CartEntry): number | null => {
        const value = Number(entry.entryNumber);
        return Number.isInteger(value) && value >= 0 ? value : null;
    };

    const removeLine = async (entry: CartEntry) => {
        if (!session) {
            return;
        }
        if (togetherView) {
            const offer = entry.offerId || productCodeOf(entry);
            if (!offer) {
                toast.error('Remove failed', 'ShopTogether line has no offerId');
                return;
            }
            setBusy(true);
            try {
                await commerceRemoveShopTogetherEntry(
                    session,
                    offer,
                    weShopRole,
                    togetherView ? String(cart?.code || cart?.guid || '') : undefined
                );
                toast.success('Removed', entry.product?.name || offer);
                await refresh();
            } catch (error) {
                toast.error('Remove failed', parseCommerceError(error));
            } finally {
                setBusy(false);
            }
            return;
        }
        if (!cartEntrySelected(entry)) {
            const payload = selectedEntryPayload(entry);
            if (!payload) {
                toast.error('Remove failed', 'Unchecked line has no offerId');
                return;
            }
            setBusy(true);
            try {
                setCart(asCart(await commerceRemoveWishlistEntries(session, [payload])));
                toast.success('Removed', entry.product?.name || payload.offerId);
            } catch (error) {
                toast.error('Remove failed', parseCommerceError(error));
            } finally {
                setBusy(false);
            }
            return;
        }
        const entryNumber = entryNumberOf(entry);
        if (entryNumber == null) {
            toast.error('Remove failed', 'This line has no entryNumber for OCC DELETE /entries');
            return;
        }
        setBusy(true);
        try {
            setCart(asCart(await commerceRemoveEntry(session, entryNumber)));
            toast.success('Removed', entry.product?.name || `entry ${entryNumber}`);
        } catch (error) {
            toast.error('Remove failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const changeQty = async (entry: CartEntry, quantity: number) => {
        if (!session) {
            return;
        }
        if (quantity < 1) {
            await removeLine(entry);
            return;
        }
        if (togetherView) {
            const offer = entry.offerId || productCodeOf(entry);
            if (!offer) {
                toast.error('Update failed', 'ShopTogether line has no offerId');
                return;
            }
            setBusy(true);
            try {
                await commerceShopTogetherQty(session, offer, quantity, weShopRole, {
                    entryNumber: entryNumberOf(entry) ?? undefined,
                    buyers: session.userId
                });
                await refresh();
            } catch (error) {
                toast.error('Update failed', parseCommerceError(error));
            } finally {
                setBusy(false);
            }
            return;
        }
        if (!cartEntrySelected(entry)) {
            const payload = selectedEntryPayload(entry);
            if (!payload) {
                toast.error('Update failed', 'Unchecked line has no offerId');
                return;
            }
            setBusy(true);
            try {
                setCart(asCart(await commerceUpdateWishlistQty(
                    session,
                    payload.offerId,
                    payload.checkoutType || '',
                    quantity,
                    payload.pwpCode,
                    payload.oddEntry
                )));
            } catch (error) {
                toast.error('Update failed', parseCommerceError(error));
            } finally {
                setBusy(false);
            }
            return;
        }
        const entryNumber = entryNumberOf(entry);
        if (entryNumber == null) {
            toast.error('Update failed', 'This line has no entryNumber');
            return;
        }
        setBusy(true);
        try {
            await commercePatchQty(session, entryNumber, quantity, entry.specificDeliveryType, true);
            await refresh();
        } catch (error) {
            toast.error('Update failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const toggleEntries = async (lines: CartEntry[], selected: boolean) => {
        if (!session || togetherView) {
            return;
        }
        const pending = lines.filter(line => cartEntrySelected(line) !== selected);
        if (!pending.length) {
            return;
        }
        const payloads = pending.map(selectedEntryPayload).filter((row): row is NonNullable<typeof row> => row != null);
        if (!payloads.length) {
            toast.error(selected ? 'Check failed' : 'Uncheck failed', 'Line has no offerId');
            return;
        }
        setBusy(true);
        try {
            const cartJson = selected
                ? await commerceCheckEntries(session, payloads)
                : await commerceUncheckEntries(session, payloads);
            setCart(asCart(cartJson));
        } catch (error) {
            toast.error(selected ? 'Check failed' : 'Uncheck failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const addPwp = async (campaign: PurchaseWithPurchase, offer: PwpOffer) => {
        if (!session || !offer.code) {
            return;
        }
        if (offer.inStock === false) {
            toast.error('Out of stock', offer.productName || offer.code);
            return;
        }
        const checkoutType = pwpCheckoutType(campaign, types, travelMode);
        setBusy(true);
        try {
            await commerceAddEntry(session, offer.code, 1, checkoutType, campaign.code, undefined, true);
            toast.success('PWP added', `${offer.productName || offer.code} / ${checkoutType}`);
            await refresh();
        } catch (error) {
            toast.error('PWP add failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    return (
        <CommerceFrame hook={hook} title={`Shopping Bags (${bagsTotal})`} subtitle="Three OCC carts: Traveller, Non-traveller, and ShopTogether. Guest OCC carts load with the anonymous token and cartId — CIAM login is not required." requireLogin={false}>
            <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                    <ShopperModeToggle
                        value={view}
                        includeShopTogether
                        onChange={next => void switchView(next)}
                        counts={{
                            traveller: travellerCount,
                            nonTraveller: nonTravellerCount,
                            shopTogether: shopTogetherCount
                        }}
                    />
                    <button onClick={() => void refresh(view, true)} className="text-[10px] font-bold flex items-center gap-1">
                        <RefreshCw className="w-3 h-3" /> Refresh
                    </button>
                </div>
                {view === 'nonTraveller' && (
                    <p className="text-xs text-muted-foreground">This is for delivery in Singapore only.</p>
                )}
                {togetherView && (
                    <section className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-bold">ShopTogether bag</h3>
                            <Link to="/commerce/shoptogether" className="text-[11px] font-semibold text-rose-600">
                                {weShop?.hasList ? 'Manage list' : 'Create New List'}
                            </Link>
                        </div>
                        {weShop?.name && <p className="text-xs">{weShop.name}</p>}
                        {textOfNote(cart, weShop) && (
                            <p className="text-[11px] rounded-lg bg-amber-50 border border-amber-100 px-3 py-2">
                                Notes to friends and family — {textOfNote(cart, weShop)}
                            </p>
                        )}
                        {weShop?.deadlineLabel && (
                            <p className="text-[11px] text-rose-800">
                                Add items by {weShop.deadlineLabel}. Final price is emailed before and after the host checks out.
                            </p>
                        )}
                    </section>
                )}
                {warnings.map(warning => (
                    <div key={warning} className="rounded-lg bg-rose-700 text-white text-xs px-3 py-2">{warning}</div>
                ))}

                {pwpCampaigns.map(campaign => (
                    <PwpRail key={campaign.code || campaign.name} campaign={campaign} busy={busy} onAdd={offer => void addPwp(campaign, offer)} />
                ))}

                {giftWraps.length > 0 && (
                    <div className="border rounded-xl bg-card p-4 space-y-3">
                        <h3 className="text-sm font-bold">Gift wrap</h3>
                        {giftWraps.map(campaign => (
                            <PwpRail key={campaign.code || campaign.name} campaign={campaign} busy={busy} onAdd={offer => void addPwp(campaign, offer)} compact />
                        ))}
                    </div>
                )}

                <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-4 items-start">
                    <div className="space-y-4">
                        {groups.length === 0 && entries.length === 0 && (
                            <p className="text-xs text-muted-foreground border rounded-xl bg-card p-5">
                                {togetherView
                                    ? (weShop?.hasList ? 'ShopTogether bag is empty. Add from PDP using the list collection point.' : 'No ShopTogether list. Create one first.')
                                    : 'Cart is empty. Add an offer from PDP.'}
                            </p>
                        )}
                        {groups.map((group, index) => {
                            const key = `${group.checkoutType || 'group'}:${index}`;
                            return (
                            <CartGroupCard
                                key={key}
                                group={group}
                                busy={busy}
                                collapsed={Boolean(collapsed[key])}
                                onToggleCollapsed={() => setCollapsed(current => ({ ...current, [key]: !current[key] }))}
                                onQty={changeQty}
                                onRemove={entry => void removeLine(entry)}
                                onToggle={(lines, selected) => void toggleEntries(lines, selected)}
                            />
                            );
                        })}
                        {groups.length === 0 && entries.map(entry => (
                            <div key={`${entry.offerId || ''}:${entry.entryNumber}`} className="border rounded-xl bg-card p-4">
                                <EntryRow
                                    entry={entry}
                                    busy={busy}
                                    onQty={changeQty}
                                    onRemove={() => void removeLine(entry)}
                                    onToggle={selected => void toggleEntries([entry], selected)}
                                />
                            </div>
                        ))}
                    </div>
                    <CartOrderSummary
                        cart={cart}
                        session={session}
                        busy={busy}
                        allowPromo={!togetherView}
                        showShippingNote={!togetherView}
                        checkoutHref={togetherView ? undefined : '/commerce/checkout/1'}
                        onCart={togetherView ? undefined : setCart}
                    />
                </div>
            </div>
        </CommerceFrame>
    );
};

function textOfNote(cart: Record<string, unknown> | null, _weShop: ShopTogetherContext | null): string {
    const fromCart = cart && (cart.note || cart.notes);
    if (fromCart != null && String(fromCart).trim()) {
        return String(fromCart).trim();
    }
    return '';
}

function groupEntries(group: CartGroup): CartEntry[] {
    return (group.entryGroups || []).flatMap(shop =>
        (shop.orderEntries || []).map(entry => ({
            ...entry,
            checkoutType: entry.checkoutType || group.checkoutType,
            merchant: shopDisplayName(shop) || shop.merchant
        }))
    );
}

function selectedQty(entries: CartEntry[]): number {
    return entries.filter(cartEntrySelected).reduce((sum, entry) => sum + cartLineQty(entry), 0);
}

function CartGroupCard({
    group,
    busy,
    collapsed,
    onToggleCollapsed,
    onQty,
    onRemove,
    onToggle
}: {
    group: CartGroup;
    busy: boolean;
    collapsed?: boolean;
    onToggleCollapsed?: () => void;
    onQty: (entry: CartEntry, qty: number) => void;
    onRemove: (entry: CartEntry) => void;
    onToggle: (entries: CartEntry[], selected: boolean) => void;
}) {
    const shops = group.entryGroups || [];
    const lines = groupEntries(group);
    const allSelected = lines.length > 0 && lines.every(cartEntrySelected);
    const someSelected = lines.some(cartEntrySelected) && !allSelected;
    const subtotal = shops[0]?.subTotal;
    const groupTotal = shops.reduce((sum, shop) => sum + (Number(shop.subTotal?.value || shop.orderEntries?.filter(cartEntrySelected).reduce((inner, entry) => inner + Number(entry.totalPrice?.value || 0), 0) || 0)), 0);
    return (
        <section className="border rounded-xl bg-card p-4 space-y-4">
            <div className="flex justify-between items-start gap-3">
                <div className="flex items-start gap-2 min-w-0">
                    <CartCheck
                        checked={allSelected}
                        indeterminate={someSelected}
                        disabled={busy || lines.length === 0}
                        label={`Select ${cartGroupTitle(group)}`}
                        onChange={checked => onToggle(lines, checked)}
                    />
                    <button type="button" onClick={onToggleCollapsed} className="mt-0.5 text-muted-foreground" aria-label={collapsed ? 'Expand section' : 'Collapse section'}>
                        {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                    <div>
                        <h3 className="text-sm font-bold">{cartGroupTitle(group)}</h3>
                        {shopDisplayName(shops[0]) && shops.length === 1 && (group.checkoutType || '').startsWith('HOMEDELIVERY') && (
                            <p className="text-[11px] text-muted-foreground">{shopDisplayName(shops[0])}</p>
                        )}
                        {group.checkoutType && (
                            <p className="text-[10px] font-mono text-muted-foreground">{CHECKOUT_LABELS[group.checkoutType as CheckoutType] || group.checkoutType}</p>
                        )}
                        {group.collectionPoint?.earliestCollectionDate && (
                            <p className="text-[11px] text-muted-foreground">
                                Collect from {group.collectionPoint.earliestCollectionDate}
                                {group.collectionPoint.earliestCollectionTimeSlot ? ` · ${group.collectionPoint.earliestCollectionTimeSlot}` : ''}
                            </p>
                        )}
                    </div>
                </div>
                <span className="text-xs font-semibold">Subtotal: {money(subtotal) !== '—' ? money(subtotal) : `S$${groupTotal.toFixed(2)}`}</span>
            </div>
            {!collapsed && shops.map(shop => {
                const shopLines = (shop.orderEntries || []).map(entry => ({
                    ...entry,
                    checkoutType: entry.checkoutType || group.checkoutType,
                    merchant: shopDisplayName(shop) || shop.merchant
                }));
                const shopSelected = selectedQty(shopLines);
                const shopAll = shopLines.length > 0 && shopLines.every(cartEntrySelected);
                const shopSome = shopLines.some(cartEntrySelected) && !shopAll;
                const title = shopLines[0]?.product?.name || shopDisplayName(shop) || 'Items';
                return (
                    <div key={`${group.checkoutType}:${shop.merchantId || shopDisplayName(shop) || shop.merchant || title}`} className="space-y-3">
                        <div className="flex justify-between items-center gap-3 text-xs font-semibold rounded-lg bg-muted/60 px-3 py-2">
                            <label className="flex items-center gap-2 min-w-0">
                                <CartCheck
                                    checked={shopAll}
                                    indeterminate={shopSome}
                                    disabled={busy || shopLines.length === 0}
                                    label={`Select ${title}`}
                                    onChange={checked => onToggle(shopLines, checked)}
                                />
                                <span className="truncate">{title} · {shopSelected} Item(s)</span>
                            </label>
                            <span>Sub-total: {money(shop.subTotal)}</span>
                        </div>
                        {shopLines.map(entry => (
                            <EntryRow
                                key={`${entry.offerId || ''}:${entry.entryNumber}:${entry.checkoutType}`}
                                entry={entry}
                                busy={busy}
                                onQty={onQty}
                                onRemove={() => onRemove(entry)}
                                onToggle={selected => onToggle([entry], selected)}
                            />
                        ))}
                    </div>
                );
            })}
            {lines.length === 0 && <p className="text-xs text-muted-foreground">No items in this collection.</p>}
        </section>
    );
}

function CartCheck({
    checked,
    indeterminate,
    disabled,
    label,
    onChange
}: {
    checked: boolean;
    indeterminate?: boolean;
    disabled?: boolean;
    label: string;
    onChange: (checked: boolean) => void;
}) {
    return (
        <input
            type="checkbox"
            checked={checked}
            disabled={disabled}
            aria-label={label}
            ref={node => {
                if (node) {
                    node.indeterminate = Boolean(indeterminate) && !checked;
                }
            }}
            onChange={event => onChange(event.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-rose-700"
        />
    );
}

function EntryRow({
    entry,
    busy,
    onQty,
    onRemove,
    onToggle
}: {
    entry: CartEntry;
    busy: boolean;
    onQty: (entry: CartEntry, qty: number) => void;
    onRemove: () => void;
    onToggle: (selected: boolean) => void;
}) {
    const image = productImage(entry.product);
    const bcrs = entry.bcrsEntry && Number(entry.bcrsAmount?.value || 0) > 0;
    const pdpCode = productCodeOf(entry);
    const pdpPath = commercePdpPath(pdpCode);
    const checked = cartEntrySelected(entry);
    return (
        <div className={`flex gap-3 py-2 border-t ${checked ? '' : 'opacity-60'}`}>
            <CartCheck
                checked={checked}
                disabled={busy}
                label={`Select ${entry.product?.name || entry.offerId || 'item'}`}
                onChange={onToggle}
            />
            {pdpPath ? (
                <Link
                    to={pdpPath}
                    onClick={() => rememberCommerceProduct(pdpCode)}
                    className="w-20 h-20 rounded-lg border bg-muted overflow-hidden shrink-0 hover:border-primary/50"
                >
                    {image ? <img src={image} alt="" className="w-full h-full object-contain p-1" /> : null}
                </Link>
            ) : (
                <div className="w-20 h-20 rounded-lg border bg-muted overflow-hidden shrink-0">
                    {image ? <img src={image} alt="" className="w-full h-full object-contain p-1" /> : null}
                </div>
            )}
            <div className="flex-1 min-w-0 space-y-1">
                {entry.product?.manufacturer && (
                    <p className="text-[10px] font-bold uppercase text-rose-700">{entry.product.manufacturer}</p>
                )}
                {pdpPath ? (
                    <Link
                        to={pdpPath}
                        onClick={() => rememberCommerceProduct(pdpCode)}
                        className="text-xs font-semibold leading-snug hover:text-primary hover:underline"
                    >
                        {entry.product?.name || entry.offerId}
                    </Link>
                ) : (
                    <p className="text-xs font-semibold leading-snug">{entry.product?.name || entry.offerId}</p>
                )}
                <p className="text-[10px] font-mono text-muted-foreground">offer_{entry.offerId || entry.product?.code}</p>
                <RankingPill ranking={productRanking(entry.product)} compact />
                {pdpPath ? (
                    <Link to={pdpPath} onClick={() => rememberCommerceProduct(pdpCode)} className="text-[10px] text-primary">
                        Change Collection Point
                    </Link>
                ) : null}
                {bcrs && <p className="text-[10px] text-emerald-700">BCRS Deposit +{money(entry.bcrsAmount)}</p>}
            </div>
            <div className="flex flex-col items-end gap-2">
                <div className="inline-flex items-center border rounded-lg">
                    <button type="button" disabled={busy} onClick={() => onQty(entry, (entry.quantity || 1) - 1)} className="p-1 disabled:opacity-40"><Minus className="w-3 h-3" /></button>
                    <span className="w-6 text-center text-xs font-semibold">{entry.quantity}</span>
                    <button type="button" disabled={busy} onClick={() => onQty(entry, (entry.quantity || 1) + 1)} className="p-1 disabled:opacity-40"><Plus className="w-3 h-3" /></button>
                </div>
                <span className="text-xs font-bold">{money(entry.totalPrice)}</span>
                <button type="button" disabled={busy} onClick={onRemove} className="text-rose-500"><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
        </div>
    );
}

function PwpRail({
    campaign,
    busy,
    onAdd,
    compact
}: {
    campaign: PurchaseWithPurchase;
    busy: boolean;
    onAdd: (offer: PwpOffer) => void;
    compact?: boolean;
}) {
    const [expanded, setExpanded] = useState(false);
    const offers = campaign.pwpOffers || [];
    if (!offers.length) {
        return null;
    }
    const title = campaign.name || campaign.code || 'Purchase with purchase';
    return (
        <section className="border rounded-xl bg-card p-4 space-y-3">
            <button
                type="button"
                onClick={() => setExpanded(current => !current)}
                aria-expanded={expanded}
                aria-label={expanded ? `Collapse ${title}` : `Expand ${title}`}
                className="w-full flex items-start justify-between gap-3 text-left"
            >
                <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase text-fuchsia-700">Purchase with purchase</p>
                    <h3 className="text-sm font-bold">{title}</h3>
                    {campaign.description && <p className="text-[11px] text-muted-foreground">{campaign.description}</p>}
                    {campaign.minimumSpend && (
                        <p className="text-[11px] text-muted-foreground">
                            Min spend {money(campaign.minimumSpend)} {campaign.minimumSpendMet ? '· eligible' : '· not met'}
                        </p>
                    )}
                </div>
                <span className="mt-1 shrink-0 text-muted-foreground">
                    {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </span>
            </button>
            {expanded && (
                <div className="flex gap-3 overflow-x-auto pb-1">
                    {offers.map(offer => (
                        <div key={offer.code || offer.productCode} className={`shrink-0 border rounded-xl p-3 space-y-2 ${compact ? 'w-40' : 'w-44'}`}>
                            <div className="aspect-square rounded-lg bg-muted overflow-hidden">
                                {offer.imageUrl ? <img src={offer.imageUrl} alt="" className="w-full h-full object-contain p-2" /> : null}
                            </div>
                            <p className="text-[10px] font-bold uppercase text-rose-700 truncate">{offer.brandName}</p>
                            <p className="text-[11px] font-medium leading-snug line-clamp-2 min-h-[2rem]">{offer.productName}</p>
                            <p className="text-xs font-bold">{money(offer.price)}</p>
                            <button
                                type="button"
                                disabled={busy || offer.inStock === false || !offer.code}
                                onClick={() => onAdd(offer)}
                                className="w-full px-2 py-1.5 text-[10px] font-bold rounded-lg bg-primary text-primary-foreground disabled:opacity-40"
                            >
                                {offer.inStock === false ? 'Out of stock' : 'Add to bag'}
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}
