import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Minus, Plus } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { useCommerceSession } from './CommerceSessionBar';
import { CommerceFrame, ShopperModeToggle } from './CommerceFrame';
import {
    CagOffer,
    CHECKOUT_HINTS,
    CHECKOUT_LABELS,
    COMMERCE_PRODUCT_KEY,
    CheckoutType,
    ProductHit,
    ShopTogetherContext,
    asProduct,
    cartIdFrom,
    cartSwitchMessage,
    ensureCartForMode,
    channelPrice,
    channelsForMode,
    collectVariantLeaves,
    commerceAddEntry,
    commerceAddShopTogetherEntry,
    commerceProduct,
    commerceProductOffer,
    commerceProductInventory,
    commerceProductSelection,
    defaultCheckoutType,
    isCiamLoggedIn,
    loadOccFields,
    loadShopperMode,
    loadShopTogetherContext,
    money,
    offersForMode,
    parseCommerceError,
    preferredCheckoutType,
    productGallery,
    productRanking,
    remainingStock,
    saveCartView,
    sgdMoney,
    TRAVELLER_POINTS,
    NON_TRAVELLER_POINTS
} from './commerceApi';
import { HUB_FIELDS_CHANGED_EVENT, HUB_LANG_CHANGED_EVENT } from '../../lib/hubEnv';
import { RankingPill } from './ProductRankMarks';

function shopTogetherAvailability(point?: string): string {
    if (!point) {
        return 'Traveller';
    }
    const traveller = (TRAVELLER_POINTS as readonly string[]).includes(point);
    const label = CHECKOUT_LABELS[point as CheckoutType] || point;
    return `${traveller ? 'Traveller' : 'Non-traveller'}, ${label}`;
}

function percentOff(price?: { value?: number }, origin?: { value?: number }): number | null {
    if (typeof price?.value !== 'number' || typeof origin?.value !== 'number' || origin.value <= 0) {
        return null;
    }
    if (origin.value <= price.value) {
        return null;
    }
    return Math.round(((origin.value - price.value) / origin.value) * 100);
}

export const CommercePdp: React.FC = () => {
    const hook = useCommerceSession();
    const { session, setSession } = hook;
    const [params] = useSearchParams();
    const code = params.get('code') || localStorage.getItem(COMMERCE_PRODUCT_KEY) || '';
    const collection = params.get('p_collection') || params.get('p-collection') || '';
    const seller = params.get('p_seller') || '';
    const color = params.get('p_color') || '';
    const [product, setProduct] = useState<ProductHit | null>(null);
    const [loadedCode, setLoadedCode] = useState('');
    const [inventoryWarning, setInventoryWarning] = useState(false);
    const [filteredOffers, setFilteredOffers] = useState<{ variantCode: string; offers: CagOffer[] } | null>(null);
    const [busy, setBusy] = useState(false);
    const [fields, setFields] = useState(loadOccFields);
    const [langTick, setLangTick] = useState(0);

    useEffect(() => {
        const onFields = () => setFields(loadOccFields());
        const onLang = () => setLangTick(value => value + 1);
        window.addEventListener(HUB_FIELDS_CHANGED_EVENT, onFields);
        window.addEventListener(HUB_LANG_CHANGED_EVENT, onLang);
        return () => {
            window.removeEventListener(HUB_FIELDS_CHANGED_EVENT, onFields);
            window.removeEventListener(HUB_LANG_CHANGED_EVENT, onLang);
        };
    }, []);
    const [mode, setMode] = useState(loadShopperMode);
    const [checkoutType, setCheckoutType] = useState<CheckoutType>(defaultCheckoutType(loadShopperMode()));
    const [variantCode, setVariantCode] = useState('');
    const [offerCode, setOfferCode] = useState('');
    const [qty, setQty] = useState(1);
    const [imageIndex, setImageIndex] = useState(0);
    const [weShop, setWeShop] = useState<ShopTogetherContext | null>(null);

    useEffect(() => {
        if (!session || !code) {
            return;
        }
        let cancelled = false;
        setBusy(true);
        setLoadedCode('');
        setInventoryWarning(false);
        setFilteredOffers(null);
        const splitFilter = (value: string) => value.split(',').map(item => item.trim()).filter(Boolean);
        const filters = {
            collectionPoints: splitFilter(collection),
            sellerTypes: splitFilter(seller),
            colorTypes: splitFilter(color)
        };
        const inventoryPoints = filters.collectionPoints.length ? filters.collectionPoints
            : loadShopperMode() === 'nonTraveller' ? [...NON_TRAVELLER_POINTS] : ['HOMEDELIVERYTRAVELLER', 'ARRIVAL', 'DEPARTURE'];
        const hasFilters = filters.collectionPoints.length || filters.sellerTypes.length || filters.colorTypes.length;
        void Promise.allSettled([
            commerceProduct(session, code, fields),
            commerceProductInventory(session, code, inventoryPoints),
            hasFilters ? commerceProductSelection(session, code, filters) : Promise.resolve(undefined)
        ]).then(([detailsResult, inventoryResult, selectionResult]) => {
            if (cancelled) {
                return;
            }
            const details = detailsResult.status === 'fulfilled' ? asProduct(detailsResult.value) : null;
            const inventory = inventoryResult.status === 'fulfilled' ? asProduct(inventoryResult.value) : null;
            const selection = selectionResult.status === 'fulfilled' ? selectionResult.value : undefined;
            if (!details?.code && !inventory?.code) {
                setProduct(null);
                toast.error('PDP failed', detailsResult.status === 'rejected' ? parseCommerceError(detailsResult.reason) : 'No product returned.');
                return;
            }
            const parsed: ProductHit = {
                ...(inventory || {}),
                ...(details || {}),
                code: details?.code || inventory?.code || code,
                offers: inventory?.offers ?? details?.offers,
                variantOptions: inventory?.variantOptions ?? details?.variantOptions
            };
            const preferredVariant = selection?.selectedVariant || inventory?.selectedVariant;
            const preferredOffer = selection?.selectedOffer || inventory?.selectedOffer;
            const channel = selection?.selectedChannel || inventory?.selectedChannel;
            let leaves = collectVariantLeaves(parsed);
            const matchingOffers = selection?.offers?.filter(offer => !offer.productCode || offer.productCode === preferredVariant);
            if (preferredVariant && matchingOffers?.length && !leaves.some(leaf => leaf.code === preferredVariant)) {
                parsed.variantOptions = [...(parsed.variantOptions || []), { code: preferredVariant, offers: matchingOffers }];
                leaves = collectVariantLeaves(parsed);
            }
            const preferred = leaves.find(leaf => leaf.code === preferredVariant)
                || leaves.find(leaf => leaf.offers.some(offer => offer.code === preferredOffer));
            const selectedLeaf = preferred || leaves[0];
            const defaultVariant = selectedLeaf?.code || parsed.code;
            const filtered = selection?.offers?.filter(offer => !offer.productCode || offer.productCode === defaultVariant);
            const initialOffers = filtered?.length ? filtered : selectedLeaf?.offers;
            const selectedOffer = initialOffers?.find(offer => offer.code === preferredOffer) || initialOffers?.[0];
            setFilteredOffers(filtered?.length ? { variantCode: defaultVariant, offers: filtered } : null);
            setProduct(parsed);
            setLoadedCode(code);
            setInventoryWarning(inventoryResult.status === 'rejected' || selectionResult.status === 'rejected');
            setVariantCode(defaultVariant);
            setOfferCode(selectedOffer?.code || '');
            if (channel && selectedOffer?.channelPrices?.some(price => price.channelCode === channel)) {
                setCheckoutType(channel as CheckoutType);
            }
            setQty(1);
            setImageIndex(0);
            localStorage.setItem(COMMERCE_PRODUCT_KEY, code);
        })
            .finally(() => { if (!cancelled) setBusy(false); });
        return () => { cancelled = true; };
    }, [session?.token, code, collection, seller, color, fields, langTick]);

    useEffect(() => {
        if (!session || !isCiamLoggedIn(session)) {
            setWeShop(null);
            return;
        }
        let cancelled = false;
        void loadShopTogetherContext(session)
            .then(context => {
                if (!cancelled) {
                    setWeShop(context);
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setWeShop(null);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [session?.token, session?.userId]);

    const leaves = collectVariantLeaves(product);
    const variant = leaves.find(leaf => leaf.code === variantCode) || leaves[0];
    const availableOffers = filteredOffers?.variantCode === (variant?.code || product?.code)
        ? filteredOffers?.offers : variant?.offers;
    const modeOffers = offersForMode(availableOffers || [], mode);
    const types = channelsForMode(modeOffers, mode);
    const selectedType = types.includes(checkoutType) ? checkoutType : preferredCheckoutType(types, mode);
    const weShopPoint = (weShop?.collectionPoint || weShop?.checkoutType) as CheckoutType | undefined;
    const showWeShopBanner = Boolean(weShop?.hasList && weShop.enabled);
    const addToWeShop = Boolean(showWeShopBanner && weShopPoint && selectedType === weShopPoint);
    const typedOffers = modeOffers.filter(offer => {
        const channels = (offer.channelPrices || []).map(channel => channel.channelCode);
        return Boolean(selectedType) && channels.includes(selectedType);
    });
    const listedOffer = typedOffers.find(item => item.code === offerCode) || typedOffers[0];
    const offerDetails = useQuery({
        queryKey: ['storefront-offer', session?.env, session?.channel, session?.userId, langTick, listedOffer?.code],
        queryFn: () => commerceProductOffer(session!, listedOffer!.code),
        enabled: Boolean(session && loadedCode === code && listedOffer?.code),
        retry: false
    });
    const offer: CagOffer | undefined = listedOffer && offerDetails.data?.code === listedOffer.code
        ? { ...listedOffer, ...offerDetails.data }
        : listedOffer;
    const channel = selectedType ? channelPrice(offer, selectedType) : undefined;
    const price = sgdMoney(channel?.price) || offer?.price || product?.price;
    const origin = sgdMoney(channel?.originPrice) || offer?.originPrice || product?.originPrice;
    const bcrsEligible = Boolean(offer?.eligibleForBcrs || product?.eligibleForBcrs);
    const bcrs = sgdMoney(channel?.bcrsDepositAmount) || sgdMoney(offer?.bcrsDepositAmount);
    const stock = remainingStock(offer);
    const crPoints = channel?.rewardPoints ?? offer?.rewardPoints;
    const images = productGallery(product, variant?.images);
    const off = percentOff(price, origin);
    const labels = offer?.potentialPromotionLabels || product?.potentialPromotionLabels || [];
    const crumbs = (product?.categories || []).map(category => category.name).filter(Boolean);
    const inStock = !offer?.outOfStock && offer?.stockStatus !== 'outOfStock' && stock !== 0;
    const maxQty = stock != null && stock > 0 ? stock : 99;

    useEffect(() => {
        if (selectedType && selectedType !== checkoutType) {
            setCheckoutType(selectedType);
        }
    }, [selectedType, checkoutType]);

    useEffect(() => {
        if (offer?.code && offer.code !== offerCode) {
            setOfferCode(offer.code);
        }
    }, [offer?.code, offerCode]);

    useEffect(() => {
        setQty(current => Math.min(Math.max(1, current), maxQty));
    }, [maxQty, offer?.code]);

    const gallery = images;
    const activeImage = gallery[Math.min(imageIndex, Math.max(gallery.length - 1, 0))] || '';

    const add = async () => {
        if (!session || !offer || !selectedType) {
            return;
        }
        if (!inStock) {
            toast.error('Out of stock', offer.shopName || offer.code);
            return;
        }
        setBusy(true);
        try {
            const current = (await ensureCartForMode(session, mode)).session;
            setSession(current);
            const added = await commerceAddEntry(current, offer.code, qty, selectedType, undefined, undefined, true);
            const cartId = cartIdFrom(added, current.userId);
            setSession(cartId ? { ...current, cartId } : current);
            toast.success('Added to cart', `${offer.code} × ${qty} / ${selectedType}`);
        } catch (error) {
            toast.error('Add failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const addToWeShopCart = async () => {
        if (!session || !offer || !selectedType) {
            return;
        }
        if (!inStock) {
            toast.error('Out of stock', offer.shopName || offer.code);
            return;
        }
        setBusy(true);
        try {
            await commerceAddShopTogetherEntry(
                session,
                offer.code,
                qty,
                selectedType,
                weShop?.shopper ? 'shopper' : 'buyer'
            );
            toast.success('Added to ShopTogether cart', `${offer.code} × ${qty} / ${selectedType}`);
            saveCartView('shopTogether');
        } catch (error) {
            toast.error('ShopTogether add failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    return (
        <CommerceFrame hook={hook} title="PDP" subtitle="GET .../products/{code}. Collection points follow Traveller / Non-traveller. Add uses offer code + checkoutType." requireLogin={false}>
            <div className="space-y-4">
                <ShopperModeToggle value={mode} onChange={next => {
                    if (next === 'shopTogether') {
                        return;
                    }
                    setMode(next);
                    setCheckoutType(defaultCheckoutType(next));
                    setQty(1);
                    if (session) {
                        void ensureCartForMode(session, next)
                            .then(bound => {
                                setSession(bound.session);
                                toast.info('Shopping cart switched', cartSwitchMessage(next));
                            })
                            .catch(error => toast.error('Switch cart failed', parseCommerceError(error)));
                    }
                }} />
                {!code && <p className="text-xs text-muted-foreground">Open a product from Search first.</p>}
                {busy && !product && <p className="text-xs text-muted-foreground">Loading product…</p>}
                {product && (
                    <div className="border rounded-xl bg-card p-5 space-y-5">
                        {crumbs.length > 0 && (
                            <p className="text-[11px] text-muted-foreground">{crumbs.join(' / ')}</p>
                        )}
                        <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-6">
                            <div className="space-y-3">
                                <div className="aspect-square rounded-xl border bg-muted overflow-hidden flex items-center justify-center">
                                    {activeImage ? (
                                        <img src={activeImage} alt={product.name || product.code} className="w-full h-full object-contain p-4" />
                                    ) : (
                                        <span className="text-xs text-muted-foreground">No image</span>
                                    )}
                                </div>
                                {gallery.length > 1 && (
                                    <div className="flex gap-2 overflow-x-auto">
                                        {gallery.map((url, index) => (
                                            <button
                                                key={url}
                                                type="button"
                                                onClick={() => setImageIndex(index)}
                                                className={`w-14 h-14 shrink-0 rounded-lg border bg-muted overflow-hidden ${index === imageIndex ? 'ring-2 ring-primary' : ''}`}
                                            >
                                                <img src={url} alt="" className="w-full h-full object-contain p-1" />
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <div className="space-y-4">
                                <div className="flex flex-wrap gap-1">
                                    {off != null && <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-rose-100 text-rose-700">{off}% Off</span>}
                                    {product.newProduct && <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-fuchsia-100 text-fuchsia-700">New</span>}
                                    {product.exclusive && <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-zinc-900 text-white">Exclusive</span>}
                                    {product.promo && <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-rose-100 text-rose-700">Promo</span>}
                                    {product.sellingFast && <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-100 text-amber-800">Selling Fast</span>}
                                    {product.onlyFewLeft && <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-50 text-amber-800">Only few left</span>}
                                    {bcrsEligible && <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-100 text-emerald-700">BCRS</span>}
                                    {labels[0] && <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-rose-600 text-white">{labels[0]}</span>}
                                </div>
                                {product.manufacturer && (
                                    <p className="text-[11px] font-bold uppercase tracking-wide text-rose-700">{product.manufacturer}</p>
                                )}
                                <div>
                                    <h3 className="text-lg font-bold leading-snug">{product.name || product.code}</h3>
                                    <p className="text-[11px] font-mono text-muted-foreground">{variant?.code || product.code}</p>
                                    {inventoryWarning && <p role="status" className="text-xs text-muted-foreground">Some live inventory or filter details could not be refreshed.</p>}
                                    {offerDetails.isError && <p role="status" className="text-xs text-muted-foreground">Live offer refresh failed. Showing the product response.</p>}
                                </div>
                                <RankingPill ranking={productRanking(product)} />
                                {typeof crPoints === 'number' && crPoints > 0 && (
                                    <p className="text-xs text-violet-700">Estimated CR Points: Earn {crPoints} Points</p>
                                )}

                                {leaves.length > 1 && (
                                    <div className="space-y-1">
                                        <span className="text-[10px] font-bold uppercase text-muted-foreground">Variant</span>
                                        <div className="flex flex-wrap gap-2">
                                            {leaves.map(leaf => (
                                                <button
                                                    key={leaf.code}
                                                    type="button"
                                                    onClick={() => {
                                                        setVariantCode(leaf.code);
                                                        setOfferCode(leaf.offers[0]?.code || '');
                                                        setQty(1);
                                                        setImageIndex(0);
                                                    }}
                                                    className={`px-2 py-1 text-[11px] rounded-lg border ${
                                                        leaf.code === variant?.code ? 'bg-primary text-primary-foreground border-primary' : 'bg-background'
                                                    }`}
                                                >
                                                    {leaf.label}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                <div className="space-y-2">
                                    <span className="text-[10px] font-bold uppercase text-muted-foreground">Collection point</span>
                                    {types.length === 0 ? (
                                        <p className="text-[11px] text-muted-foreground">No eligible collection point on this product for {mode === 'traveller' ? 'traveller' : 'non-traveller'}.</p>
                                    ) : (
                                        <div className="grid sm:grid-cols-3 gap-2">
                                            {types.map(type => (
                                                <button
                                                    key={type}
                                                    type="button"
                                                    onClick={() => setCheckoutType(type)}
                                                    className={`text-left px-3 py-2 rounded-lg border text-xs ${
                                                        type === selectedType ? 'border-primary bg-primary/5 font-semibold' : 'bg-background'
                                                    }`}
                                                >
                                                    {CHECKOUT_LABELS[type]}
                                                    <div className="text-[10px] font-mono text-muted-foreground mt-0.5">{type}</div>
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                    {selectedType && CHECKOUT_HINTS[selectedType] && (
                                        <p className="text-[11px] text-muted-foreground">{CHECKOUT_HINTS[selectedType]}</p>
                                    )}
                                    {showWeShopBanner && (
                                        <div className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-2">
                                            <p className="text-xs font-semibold text-rose-800">Available for ShopTogether</p>
                                            <p className="text-[11px] text-rose-700">
                                                {shopTogetherAvailability(weShopPoint)}
                                            </p>
                                        </div>
                                    )}
                                </div>

                                {typedOffers.length > 1 && (
                                    <label className="block space-y-1">
                                        <span className="text-[10px] font-bold uppercase text-muted-foreground">Fulfilled by</span>
                                        <select
                                            value={offer?.code || ''}
                                            onChange={e => setOfferCode(e.target.value)}
                                            className="w-full p-2 text-xs border rounded-lg bg-background"
                                        >
                                            {typedOffers.map(item => (
                                                <option key={item.code} value={item.code}>
                                                    {item.shopName || item.code} · stock {remainingStock(item)}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                )}

                                <div className="rounded-xl bg-gradient-to-br from-fuchsia-700 to-violet-800 text-white p-4 space-y-1">
                                    <div className="flex items-end gap-2">
                                        <span className="text-2xl font-bold">{money(price)}</span>
                                        {origin && origin.value !== price?.value && (
                                            <span className="text-sm line-through opacity-80">{money(origin)}</span>
                                        )}
                                    </div>
                                    {bcrsEligible && typeof bcrs?.value === 'number' && bcrs.value > 0 && (
                                        <p className="text-xs">+S${(bcrs.value * qty).toFixed(2)} BCRS Deposit</p>
                                    )}
                                </div>

                                <p className="text-xs">
                                    Remaining stock:{' '}
                                    <span className={`font-semibold ${inStock ? 'text-emerald-700' : 'text-rose-600'}`}>
                                        {stock == null ? (offer?.stockStatus || '—') : stock}
                                        {offer?.stockStatus && stock != null ? ` · ${offer.stockStatus}` : ''}
                                    </span>
                                </p>

                                <div className="flex flex-wrap items-center gap-3">
                                    <div className="inline-flex items-center border rounded-lg">
                                        <button
                                            type="button"
                                            disabled={qty <= 1}
                                            onClick={() => setQty(value => Math.max(1, value - 1))}
                                            className="p-2 disabled:opacity-40"
                                        >
                                            <Minus className="w-3.5 h-3.5" />
                                        </button>
                                        <span className="w-8 text-center text-sm font-semibold">{qty}</span>
                                        <button
                                            type="button"
                                            disabled={qty >= maxQty}
                                            onClick={() => setQty(value => Math.min(maxQty, value + 1))}
                                            className="p-2 disabled:opacity-40"
                                        >
                                            <Plus className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                    {addToWeShop ? (
                                        <div className="flex-1 min-w-[220px] space-y-2">
                                            {weShop?.deadlineLabel && (
                                                <p className="text-[11px] text-muted-foreground">
                                                    Add items by {weShop.deadlineLabel}
                                                </p>
                                            )}
                                            <button
                                                type="button"
                                                disabled={busy || !offer || !selectedType || !inStock}
                                                onClick={() => void addToWeShopCart()}
                                                className="w-full px-5 py-2.5 bg-rose-600 text-white text-sm font-bold rounded-full disabled:opacity-50"
                                            >
                                                {inStock ? 'ADD TO SHOPTOGETHER CART' : 'Out of stock'}
                                            </button>
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            disabled={busy || !offer || !selectedType || !inStock}
                                            onClick={() => void add()}
                                            className="px-5 py-2 bg-primary text-primary-foreground text-sm font-bold rounded-lg disabled:opacity-50"
                                        >
                                            {inStock ? 'Add to bag' : 'Out of stock'}
                                        </button>
                                    )}
                                </div>
                                {isCiamLoggedIn(session) && weShop && !weShop.hasList && weShop.enabled && (
                                    <p className="text-[11px] text-muted-foreground">
                                        No ShopTogether list yet.{' '}
                                        <Link to="/commerce/shoptogether" className="text-rose-600 font-semibold">Create New List</Link>
                                    </p>
                                )}

                                {offer?.shopName && (
                                    <p className="text-xs text-muted-foreground">
                                        Fulfilled by <span className="font-semibold text-foreground">{offer.shopName}</span>
                                        {offer.code && <span className="font-mono ml-2">{offer.code}</span>}
                                    </p>
                                )}
                                {modeOffers.length === 0 && (
                                    <p className="text-xs text-rose-600">
                                        No {mode === 'traveller' ? 'ARRIVAL / DEPARTURE / HOMEDELIVERYTRAVELLER' : 'HOMEDELIVERYNONTRAVELLER / LANDSIDE'} offer on this product.
                                    </p>
                                )}
                            </div>
                        </div>
                        {(product.description || product.additionalDescription) && (
                            <div className="border-t pt-4 space-y-2">
                                <h4 className="text-xs font-bold uppercase text-muted-foreground">Description</h4>
                                {product.description && (
                                    <div className="text-xs leading-relaxed text-muted-foreground" dangerouslySetInnerHTML={{ __html: product.description }} />
                                )}
                                {product.additionalDescription && (
                                    <p className="text-xs text-muted-foreground">{product.additionalDescription}</p>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </CommerceFrame>
    );
};
