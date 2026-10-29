import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, RefreshCw, Trash2 } from 'lucide-react';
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
    cartGroupTitle,
    commerceAddEntry,
    commercePatchQty,
    ensureCommerceCart,
    commerceRemoveEntry,
    loadShopperMode,
    money,
    parseCommerceError,
    productCodeOf,
    productImage,
    productRanking,
    commercePdpPath,
    rememberCommerceProduct,
    pwpCheckoutType,
    pwpVisibleForMode,
    shopDisplayName
} from '../../api/commerceApi';
import { CartOrderSummary } from './CartOrderSummary';
import { RankingPill } from './ProductRankMarks';
import { HUB_LANG_CHANGED_EVENT } from '../../lib/hubEnv';

export const CommerceCart: React.FC = () => {
    const hook = useCommerceSession();
    const { session, setSession } = hook;
    const [cart, setCart] = useState<Record<string, unknown> | null>(null);
    const [busy, setBusy] = useState(false);
    const [mode, setMode] = useState(loadShopperMode);
    const [langTick, setLangTick] = useState(0);

    const refresh = async () => {
        if (!session) {
            return;
        }
        setBusy(true);
        try {
            const bound = await ensureCommerceCart(session);
            if (bound.session.cartId !== session.cartId) {
                setSession(bound.session);
            }
            setCart(asCart(bound.cart));
        } catch (error) {
            toast.error('Get cart failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    useEffect(() => {
        const onLang = () => setLangTick(value => value + 1);
        window.addEventListener(HUB_LANG_CHANGED_EVENT, onLang);
        return () => window.removeEventListener(HUB_LANG_CHANGED_EVENT, onLang);
    }, []);

    useEffect(() => {
        void refresh();
    }, [session?.token, session?.cartId, langTick]);

    const groups = asCartGroups(cart);
    const entries = asEntries(cart);
    const types = Array.from(new Set(entries.map(entry => entry.checkoutType).filter(Boolean))) as string[];
    const pwps = asPwps(cart).filter(item => pwpVisibleForMode(item, mode));
    const pwpCampaigns = pwps.filter(item => (item.type || 'PWP').toUpperCase() === 'PWP');
    const giftWraps = pwps.filter(item => /GIFT/i.test(item.type || ''));
    const itemCount = Number(cart?.totalItems || cart?.totalUnitCount || entries.length || 0);
    const warnings = Array.isArray(cart?.warningMessages) ? cart.warningMessages as string[] : [];

    const entryNumberOf = (entry: CartEntry): number | null => {
        const value = Number(entry.entryNumber);
        return Number.isInteger(value) && value >= 0 ? value : null;
    };

    const removeLine = async (entry: CartEntry) => {
        if (!session) {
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
        const entryNumber = entryNumberOf(entry);
        if (entryNumber == null) {
            toast.error('Update failed', 'This line has no entryNumber');
            return;
        }
        if (quantity < 1) {
            await removeLine(entry);
            return;
        }
        setBusy(true);
        try {
            await commercePatchQty(session, entryNumber, quantity);
            await refresh();
        } catch (error) {
            toast.error('Update failed', parseCommerceError(error));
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
        const checkoutType = pwpCheckoutType(campaign, types, mode);
        setBusy(true);
        try {
            await commerceAddEntry(session, offer.code, 1, checkoutType, campaign.code);
            toast.success('PWP added', `${offer.productName || offer.code} / ${checkoutType}`);
            await refresh();
        } catch (error) {
            toast.error('PWP add failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    return (
        <CommerceFrame hook={hook} title={`My Shopping Bag (${itemCount})`} subtitle="OCC cartGroups like UAT: collection groups, PWP, BCRS, order summary.">
            <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                    <ShopperModeToggle value={mode} onChange={setMode} />
                    <button onClick={() => void refresh()} className="text-[10px] font-bold flex items-center gap-1">
                        <RefreshCw className="w-3 h-3" /> Refresh
                    </button>
                </div>
                {mode === 'nonTraveller' && (
                    <p className="text-xs text-muted-foreground">This is for delivery in Singapore only.</p>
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
                            <p className="text-xs text-muted-foreground border rounded-xl bg-card p-5">Cart is empty. Add an offer from PDP.</p>
                        )}
                        {groups.map((group, index) => (
                            <CartGroupCard
                                key={`${group.checkoutType || 'group'}:${index}`}
                                group={group}
                                busy={busy}
                                onQty={changeQty}
                                onRemove={entry => void removeLine(entry)}
                            />
                        ))}
                        {groups.length === 0 && entries.map(entry => (
                            <div key={entry.entryNumber} className="border rounded-xl bg-card p-4">
                                <EntryRow entry={entry} busy={busy} onQty={changeQty} onRemove={() => void removeLine(entry)} />
                            </div>
                        ))}
                    </div>
                    <CartOrderSummary
                        cart={cart}
                        session={session}
                        busy={busy}
                        allowPromo
                        showShippingNote
                        checkoutHref="/commerce/checkout/1"
                        onCart={setCart}
                    />
                </div>
            </div>
        </CommerceFrame>
    );
};

function CartGroupCard({
    group,
    busy,
    onQty,
    onRemove
}: {
    group: CartGroup;
    busy: boolean;
    onQty: (entry: CartEntry, qty: number) => void;
    onRemove: (entry: CartEntry) => void;
}) {
    const shops = group.entryGroups || [];
    const itemCount = shops.reduce((sum, shop) => sum + (shop.totalItems || shop.orderEntries?.length || 0), 0);
    const subtotal = shops[0]?.subTotal;
    const groupTotal = shops.reduce((sum, shop) => sum + (Number(shop.subTotal?.value || shop.orderEntries?.reduce((inner, entry) => inner + Number(entry.totalPrice?.value || 0), 0) || 0)), 0);
    return (
        <section className="border rounded-xl bg-card p-4 space-y-4">
            <div className="flex justify-between items-start gap-3">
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
                <span className="text-xs font-semibold">Subtotal: {money(subtotal) !== '—' ? money(subtotal) : `S$${groupTotal.toFixed(2)}`}</span>
            </div>
            {shops.map(shop => (
                <div key={`${group.checkoutType}:${shop.merchantId || shopDisplayName(shop) || shop.merchant}`} className="space-y-3">
                    <div className="flex justify-between text-xs font-semibold">
                        <span>{shopDisplayName(shop) || 'Items'} · {shop.totalItems || shop.orderEntries?.length || 0} item(s)</span>
                        <span>Subtotal: {money(shop.subTotal)}</span>
                    </div>
                    {(shop.orderEntries || []).map(entry => (
                        <EntryRow
                            key={entry.entryNumber}
                            entry={{ ...entry, checkoutType: entry.checkoutType || group.checkoutType, merchant: shopDisplayName(shop) || shop.merchant }}
                            busy={busy}
                            onQty={onQty}
                            onRemove={() => onRemove(entry)}
                        />
                    ))}
                </div>
            ))}
            {itemCount === 0 && <p className="text-xs text-muted-foreground">No items in this collection.</p>}
        </section>
    );
}

function EntryRow({
    entry,
    busy,
    onQty,
    onRemove
}: {
    entry: CartEntry;
    busy: boolean;
    onQty: (entry: CartEntry, qty: number) => void;
    onRemove: () => void;
}) {
    const image = productImage(entry.product);
    const bcrs = entry.bcrsEntry && Number(entry.bcrsAmount?.value || 0) > 0;
    const pdpCode = productCodeOf(entry);
    const pdpPath = commercePdpPath(pdpCode);
    return (
        <div className="flex gap-3 py-2 border-t">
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
                {entry.gstAbsorbed && <p className="text-[10px] text-muted-foreground">GST Absorbed</p>}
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
    const offers = campaign.pwpOffers || [];
    if (!offers.length) {
        return null;
    }
    return (
        <section className="border rounded-xl bg-card p-4 space-y-3">
            <div>
                <p className="text-[10px] font-bold uppercase text-fuchsia-700">Purchase with purchase</p>
                <h3 className="text-sm font-bold">{campaign.name || campaign.code}</h3>
                {campaign.description && <p className="text-[11px] text-muted-foreground">{campaign.description}</p>}
                {campaign.minimumSpend && (
                    <p className="text-[11px] text-muted-foreground">
                        Min spend {money(campaign.minimumSpend)} {campaign.minimumSpendMet ? '· eligible' : '· not met'}
                    </p>
                )}
            </div>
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
        </section>
    );
}
