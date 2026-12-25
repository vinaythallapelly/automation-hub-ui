import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { useCommerceSession } from './CommerceSessionBar';
import { CommerceFrame } from './CommerceFrame';
import {
    COMMERCE_CHECKOUT_KEY,
    CartEntry,
    CartGroup,
    CartShopGroup,
    CommerceSession,
    DeliveryDetail,
    SavedAddress,
    ScheduledFlight,
    ShippingOption,
    Money,
    asAddresses,
    asCart,
    asCartGroups,
    cartBagCount,
    asCollectionDetails,
    asText,
    asEntries,
    asFlights,
    asShippingOptions,
    buildShippingOptionsPayload,
    shippingOptionsCoverAllModes,
    CollectionDetail,
    shopDisplayName,
    cartCheckoutTypes,
    cartGroupTitle,
    commerceAddresses,
    commerceCreateAddress,
    commerceDelivery,
    commerceGetCart,
    commerceSaveCollection,
    commerceSaveDelivery,
    commerceSaveFlight,
    commerceSearchFlights,
    firstActiveSlot,
    flightDateTime,
    flightRouteTitle,
    flightWhenLabel,
    money,
    toOccLocalDateTime,
    checkoutCollectionGaps,
    checkoutBlockedMessage,
    needsArrival,
    needsDeparture,
    needsHomeDelivery,
    needsLandside,
    parseCommerceError,
    productCodeOf,
    productImage,
    commercePdpPath,
    rememberCommerceProduct
} from './commerceApi';
import { CartOrderSummary } from './CartOrderSummary';
import { HUB_LANG_CHANGED_EVENT } from '../../lib/hubEnv';

type FlightPick = {
    flightNumber: string;
    flightDate: string;
    scheduledTime: string;
    flightLabel?: string;
    flightWhen?: string;
    flightConfirmed?: boolean;
};

type DeliveryPick = {
    confirmed?: boolean;
    shippingCode?: string;
    detailCode?: string;
    detailName?: string;
    deliveryDate?: string;
    deliverySlot?: string;
    deliverySlotLabel?: string;
    addressId?: string;
    addressLabel?: string;
    optionPrice?: string;
    optionFee?: Money | number;
    shippingModeCount?: number;
    shippingOptions?: Array<{ code?: string; deliveryDetail: Record<string, unknown> }>;
    firstName: string;
    lastName: string;
    line1: string;
    postalCode: string;
    phone: string;
    town: string;
};

type LandsidePick = {
    confirmed?: boolean;
    code: string;
    name?: string;
    address?: string;
    collectionDate: string;
    collectionSlot: string;
    collectionLabel?: string;
    contactNumber: string;
};

type Draft = {
    arrival: FlightPick;
    departure: FlightPick;
    delivery: DeliveryPick;
    landside: LandsidePick;
};

function plusDays(days: number) {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 10);
}

function today() {
    return new Date().toISOString().slice(0, 10);
}

function maxFlightDate() {
    return plusDays(30);
}

function openDatePicker(event: React.MouseEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    try {
        input.showPicker();
    } catch {
        /* browser has no picker or click is not allowed */
    }
}

function emptyFlight(): FlightPick {
    return { flightNumber: '', flightDate: '', scheduledTime: '', flightConfirmed: false };
}

function defaultDelivery(): DeliveryPick {
    return {
        confirmed: false,
        firstName: 'Vinay',
        lastName: 'Hub',
        line1: '59 Tuas South Ave 1, 637401, Singapore',
        postalCode: '637401',
        phone: '62988967',
        town: 'Singapore'
    };
}

function defaultLandside(): LandsidePick {
    return {
        confirmed: false,
        code: '',
        collectionDate: '',
        collectionSlot: '',
        contactNumber: '81212447'
    };
}

function flightFromLegacy(raw: Record<string, unknown>, type: string): FlightPick {
    if (raw.flightType === type || (!raw.arrival && !raw.departure && raw.flightType === type)) {
        return {
            flightNumber: String(raw.flightNumber || ''),
            flightDate: String(raw.flightDate || ''),
            scheduledTime: String(raw.scheduledTime || ''),
            flightLabel: String(raw.flightLabel || ''),
            flightWhen: String(raw.flightWhen || ''),
            flightConfirmed: Boolean(raw.flightConfirmed)
        };
    }
    return emptyFlight();
}

function loadDraft(): Draft {
    try {
        const raw = JSON.parse(localStorage.getItem(COMMERCE_CHECKOUT_KEY) || '{}') as Record<string, unknown>;
        const arrival = (raw.arrival as FlightPick) || flightFromLegacy(raw, 'ARRIVAL');
        const departure = (raw.departure as FlightPick) || flightFromLegacy(raw, 'DEPARTURE');
        const delivery = { ...defaultDelivery(), ...(raw.delivery as DeliveryPick | undefined) };
        if (!raw.delivery) {
            delivery.firstName = String(raw.firstName || delivery.firstName);
            delivery.lastName = String(raw.lastName || delivery.lastName);
            delivery.line1 = String(raw.line1 || delivery.line1);
            delivery.postalCode = String(raw.postalCode || delivery.postalCode);
            delivery.phone = String(raw.phone || delivery.phone);
        }
        const landside = { ...defaultLandside(), ...(raw.landside as LandsidePick | undefined) };
        if (!raw.landside) {
            landside.code = String(raw.landsideCode || landside.code);
            landside.collectionDate = String(raw.collectionDate || landside.collectionDate).slice(0, 10);
            landside.collectionSlot = String(raw.collectionSlot || landside.collectionSlot);
            landside.contactNumber = String(raw.contactNumber || landside.contactNumber);
        }
        return { arrival, departure, delivery, landside };
    } catch {
        return { arrival: emptyFlight(), departure: emptyFlight(), delivery: defaultDelivery(), landside: defaultLandside() };
    }
}

function prettyDate(iso: string) {
    if (!iso) {
        return '';
    }
    const date = new Date(`${iso.slice(0, 10)}T00:00:00`);
    if (Number.isNaN(date.getTime())) {
        return iso;
    }
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', weekday: 'short' });
}

function landsideSlots(point: CartGroup['collectionPoint'] | CollectionDetail | undefined) {
    const collectionSlots = (point as CollectionDetail | undefined)?.availableCollectionSlots || [];
    if (collectionSlots.length) {
        return collectionSlots.map(slot => ({
            code: slot.code || slot.name || 'Slot',
            name: slot.name || slot.code || 'Slot'
        }));
    }
    const raw = (point as CartGroup['collectionPoint'] | undefined)?.availableTimeSlots || [];
    if (raw.length) {
        return raw.map(slot => ({
            code: slot.code || slot.name || `${slot.startTime || ''}-${slot.endTime || ''}`,
            name: slot.name || [slot.startTime, slot.endTime].filter(Boolean).join(' - ') || slot.code || 'Slot'
        }));
    }
    const fallback = point?.earliestCollectionTimeSlot;
    return fallback ? [{ code: fallback, name: fallback }] : [{ code: '12PM-9PM', name: '12 PM - 9 PM' }];
}

function groupEntries(group: CartGroup | undefined): CartEntry[] {
    return (group?.entryGroups || []).flatMap(shop => shop.orderEntries || []);
}

export const CommerceCheckout1: React.FC = () => {
    const hook = useCommerceSession();
    const { session } = hook;
    const navigate = useNavigate();
    const [types, setTypes] = useState<string[]>([]);
    const [cart, setCart] = useState<Record<string, unknown> | null>(null);
    const [draft, setDraft] = useState<Draft>(loadDraft);
    const [loaded, setLoaded] = useState(false);
    const [saving, setSaving] = useState(false);
    const [langTick, setLangTick] = useState(0);

    useEffect(() => {
        const onLang = () => setLangTick(value => value + 1);
        window.addEventListener(HUB_LANG_CHANGED_EVENT, onLang);
        return () => window.removeEventListener(HUB_LANG_CHANGED_EVENT, onLang);
    }, []);

    useEffect(() => {
        if (!session) {
            return;
        }
        commerceGetCart(session)
            .then(data => {
                const parsed = asCart(data);
                setCart(parsed);
                setTypes(cartCheckoutTypes(parsed));
                const landsideGroup = asCartGroups(parsed).find(group => group.checkoutType === 'LANDSIDE');
                const point = landsideGroup?.collectionPoint;
                if (point) {
                    saveDraft(prev => prev.landside.confirmed ? prev : ({
                        ...prev,
                        landside: {
                            ...prev.landside,
                            code: prev.landside.code || point.code || point.name || '',
                            name: point.displayName || point.name || prev.landside.name,
                            address: asText(point.formattedAddress) || asText(point.address) || asText(prev.landside.address)
                        }
                    }));
                }
                setLoaded(true);
            })
            .catch(error => toast.error('Cart', parseCommerceError(error)));
    }, [session?.token, langTick]);

    const saveDraft = (patch: Draft | ((prev: Draft) => Draft)) => {
        setDraft(prev => {
            const next = typeof patch === 'function' ? patch(prev) : patch;
            localStorage.setItem(COMMERCE_CHECKOUT_KEY, JSON.stringify(next));
            return next;
        });
    };

    const showDeparture = loaded && needsDeparture(types);
    const showArrival = loaded && needsArrival(types);
    const showDelivery = loaded && needsHomeDelivery(types);
    const showLandside = loaded && needsLandside(types);
    const groups = asCartGroups(cart);
    const entries = asEntries(cart);
    const itemCount = cartBagCount(cart);
    const landsideGroup = groups.find(group => group.checkoutType === 'LANDSIDE');
    const homeGroups = groups.filter(group => (group.checkoutType || '').startsWith('HOMEDELIVERY'));
    const warnings = Array.isArray(cart?.warningMessages) ? cart.warningMessages as string[] : [];
    const landsideBanner = landsideGroup?.collectionPoint
        ? `Item must be collected at ${landsideGroup.collectionPoint.name || 'the collection counter'} between ${landsideGroup.collectionPoint.earliestCollectionTimeSlot || 'opening hours'}${landsideGroup.collectionPoint.earliestCollectionDate ? ` on ${prettyDate(landsideGroup.collectionPoint.earliestCollectionDate)}` : ''}; otherwise order will be cancelled and a refund will be issued.`
        : '';

    const collectionGaps = loaded ? checkoutCollectionGaps(cart, draft) : ['cart items'];
    const canContinue = collectionGaps.length === 0;
    const blockedMessage = checkoutBlockedMessage(collectionGaps);

    const persist = async () => {
        if (!session || !canContinue) {
            toast.warning('Cannot continue', blockedMessage || 'Save flight or delivery details first.');
            return;
        }
        setSaving(true);
        try {
            if (showDeparture && draft.departure.flightNumber) {
                await commerceSaveFlight(session, 'DEPARTURE', draft.departure.flightNumber, draft.departure.scheduledTime, draft.departure.flightDate);
            }
            if (showArrival && draft.arrival.flightNumber) {
                await commerceSaveFlight(session, 'ARRIVAL', draft.arrival.flightNumber, draft.arrival.scheduledTime, draft.arrival.flightDate);
            }
            if (showDelivery && draft.delivery.addressId) {
                const shippingOptions = (draft.delivery.shippingOptions && draft.delivery.shippingOptions.length
                    ? draft.delivery.shippingOptions
                    : buildShippingOptionsPayload([], {
                        shippingCode: draft.delivery.shippingCode,
                        detailCode: draft.delivery.detailCode,
                        deliveryDate: draft.delivery.deliveryDate,
                        deliverySlot: draft.delivery.deliverySlot
                    }));
                if (!shippingOptions.length) {
                    throw new Error('Choose a delivery option and date for every shipping mode before saving.');
                }
                await commerceSaveDelivery(session, {
                    addressId: draft.delivery.addressId,
                    firstName: draft.delivery.firstName,
                    lastName: draft.delivery.lastName,
                    line1: draft.delivery.line1,
                    postalCode: draft.delivery.postalCode,
                    phone: draft.delivery.phone,
                    town: draft.delivery.town,
                    shippingOptions
                });
                setCart(asCart(await commerceGetCart(session)));
            }
            if (showLandside) {
                await commerceSaveCollection(session, {
                    code: draft.landside.code,
                    collectionDate: `${draft.landside.collectionDate.slice(0, 10)}T00:00:00`,
                    collectionSlot: draft.landside.collectionSlot,
                    contactNumber: draft.landside.contactNumber
                });
            }
            toast.success('Collection saved', 'Continue to payment');
            navigate('/commerce/checkout/3');
        } catch (error) {
            toast.error('Save failed', parseCommerceError(error));
        } finally {
            setSaving(false);
        }
    };

    return (
        <CommerceFrame
            hook={hook}
            title="Checkout 1"
            subtitle="Collection for this cart: flights, then Regular Delivery from getDeliveryOptions (one row per shipping mode). Save and continue goes to payment."
            requireLogin={false}
            allowNext={canContinue}
            nextBlockedReason={blockedMessage}
        >
            {types.length > 0 && <p className="text-xs">Cart channels: <span className="font-mono">{types.join(', ')}</span></p>}
            <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-4 items-start">
                <div className="space-y-4">
                    {(asText(warnings[0]) || landsideBanner) && (
                        <div className="rounded-lg bg-rose-700 text-white text-[11px] px-3 py-2">
                            {asText(warnings[0]) || landsideBanner}
                        </div>
                    )}
                    {showDeparture && session && (
                        <FlightPicker
                            session={session}
                            flightType="DEPARTURE"
                            value={draft.departure}
                            onChange={next => saveDraft(prev => ({ ...prev, departure: next }))}
                        />
                    )}
                    {showArrival && session && (
                        <FlightPicker
                            session={session}
                            flightType="ARRIVAL"
                            postArrivalPurchase={homeGroups.some(group => group.entryGroups?.some(
                                shop => shop.postPurchaseEligibility?.eligibleForPostArrivalPurchase
                            ))}
                            value={draft.arrival}
                            onChange={next => saveDraft(prev => ({ ...prev, arrival: next }))}
                        />
                    )}
                    {showDelivery && session && (
                        <DeliveryPanel
                            session={session}
                            groups={homeGroups}
                            value={draft.delivery}
                            onChange={next => saveDraft(prev => ({ ...prev, delivery: next }))}
                        />
                    )}
                    {showLandside && (
                        <LandsidePanel
                            session={session}
                            group={landsideGroup}
                            value={draft.landside}
                            onChange={next => saveDraft(prev => ({ ...prev, landside: next }))}
                        />
                    )}
                    <button
                        type="button"
                        disabled={!canContinue || saving}
                        onClick={() => void persist()}
                        className="px-4 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40"
                    >
                        {saving ? 'Saving…' : 'Save and continue'}
                    </button>
                </div>
                <aside className="space-y-3">
                    <CartOrderSummary
                        cart={cart}
                        session={session}
                        busy={saving}
                        allowPromo
                        shippingFee={draft.delivery.optionFee || cart?.deliveryCost}
                        onCart={setCart}
                    />
                    <div className="border rounded-xl bg-card p-4 space-y-3">
                    <h4 className="text-sm font-bold">My Shopping Bag ({itemCount})</h4>
                    {groups.map((group, index) => (
                        <BagGroup key={`${group.checkoutType || 'group'}:${index}`} group={group} />
                    ))}
                    </div>
                </aside>
            </div>
        </CommerceFrame>
    );
};

function BagGroup({ group }: { group: CartGroup }) {
    const entries = groupEntries(group);
    return (
        <div className="space-y-2">
            <div className="flex justify-between text-[11px] font-semibold">
                <span>{cartGroupTitle(group)}</span>
                <span>{entries.length} item(s)</span>
            </div>
            {entries.slice(0, 4).map(entry => (
                <LineItem key={entry.entryNumber} entry={entry} compact />
            ))}
        </div>
    );
}

function LineItem({ entry, compact }: { entry: CartEntry; compact?: boolean }) {
    const pdpCode = productCodeOf(entry);
    const pdpPath = commercePdpPath(pdpCode);
    const image = productImage(entry.product);
    const thumb = image ? (
        <img src={image} alt="" className={compact ? 'w-10 h-10 object-contain rounded border bg-muted' : 'w-12 h-12 object-contain rounded border bg-muted'} />
    ) : null;
    return (
        <div className={`flex gap-2 ${compact ? '' : 'items-center py-2'}`}>
            {pdpPath && thumb ? (
                <Link to={pdpPath} onClick={() => rememberCommerceProduct(pdpCode)} className="shrink-0 hover:opacity-80">
                    {thumb}
                </Link>
            ) : thumb}
            <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase text-rose-700">{asText(entry.product?.manufacturer)}</p>
                {pdpPath ? (
                    <Link
                        to={pdpPath}
                        onClick={() => rememberCommerceProduct(pdpCode)}
                        className="text-[11px] truncate block hover:text-primary hover:underline"
                    >
                        {asText(entry.product?.name)}
                    </Link>
                ) : (
                    <p className="text-[11px] truncate">{asText(entry.product?.name)}</p>
                )}
                {!compact && (
                    <p className="text-[10px] text-muted-foreground">Qty {entry.quantity} · {money(entry.totalPrice)}</p>
                )}
            </div>
            {compact && <p className="text-[10px] text-muted-foreground">Qty {entry.quantity}</p>}
        </div>
    );
}

function FlightPicker({
    session,
    flightType,
    postArrivalPurchase,
    heading,
    hint,
    value,
    onChange
}: {
    session: CommerceSession;
    flightType: 'ARRIVAL' | 'DEPARTURE';
    postArrivalPurchase?: boolean;
    heading?: string;
    hint?: string;
    value: FlightPick;
    onChange: (next: FlightPick) => void;
}) {
    const arrival = flightType === 'ARRIVAL';
    const title = heading || (arrival ? 'Pick up on Arrival' : 'Pick up at Departure');
    const copy = hint || (arrival
        ? 'For collection on arrival, please proceed to the respective shops at the Baggage Claim hall after clearing immigration. Please note that only dates that apply to all items in cart will be available for selection.'
        : 'For departing flights, our Collection Centre are located near the GST Refund Counter after immigration.');
    const [query, setQuery] = useState(value.flightConfirmed ? value.flightNumber : '');
    const [hits, setHits] = useState<ScheduledFlight[]>([]);
    const [picked, setPicked] = useState<ScheduledFlight | null>(null);
    const [open, setOpen] = useState(false);
    const [searching, setSearching] = useState(false);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

    useEffect(() => {
        if (!value.flightDate || query.trim().length < 2 || value.flightConfirmed) {
            setHits([]);
            return;
        }
        let cancelled = false;
        window.clearTimeout(timer.current);
        timer.current = setTimeout(() => {
            setSearching(true);
            commerceSearchFlights(session, flightType, query.trim(), value.flightDate, {
                storefrontCart: true,
                checkoutType: postArrivalPurchase ? 'HOMEDELIVERYTRAVELLER' : undefined
            }).then(result => {
                if (!cancelled) {
                    setHits(asFlights(result));
                    setOpen(true);
                }
            }).catch(error => {
                if (!cancelled) {
                    toast.error('Flight search failed', parseCommerceError(error));
                }
            }).finally(() => {
                if (!cancelled) {
                    setSearching(false);
                }
            });
        }, 280);
        return () => {
            cancelled = true;
            window.clearTimeout(timer.current);
            setSearching(false);
        };
    }, [query, value.flightDate, value.flightConfirmed, flightType, postArrivalPurchase, session.token]);

    const confirm = () => {
        if (!picked?.flightNumber) {
            return;
        }
        onChange({
            ...value,
            flightNumber: picked.flightNumber,
            scheduledTime: flightDateTime(picked, flightType),
            flightLabel: flightRouteTitle(picked),
            flightWhen: flightWhenLabel(picked, flightType),
            flightConfirmed: true
        });
        setOpen(false);
        toast.success('Flight confirmed', `${picked.flightNumber}`);
    };

    const edit = () => {
        onChange({ ...value, flightConfirmed: false, scheduledTime: '', flightLabel: '', flightWhen: '' });
        setPicked(null);
        setQuery(value.flightNumber || '');
    };

    return (
        <div className="border rounded-xl bg-card p-5 space-y-4">
            <div className="flex justify-between items-start gap-2">
                <div>
                    <h3 className="text-sm font-bold">{title}</h3>
                    <p className="text-xs text-muted-foreground mt-1">{copy}</p>
                </div>
                {value.flightConfirmed && (
                    <button type="button" onClick={edit} className="text-primary"><Pencil className="w-3.5 h-3.5" /></button>
                )}
            </div>
            {value.flightConfirmed ? (
                <div className="border rounded-lg px-3 py-2">
                    <p className="text-xs font-semibold">{value.flightLabel || value.flightNumber}</p>
                    <p className="text-[11px] text-muted-foreground">{value.flightWhen || value.scheduledTime}</p>
                </div>
            ) : (
                <div className="border-t pt-4 space-y-3">
                    <h4 className="text-xs font-bold">{arrival ? 'Your Arriving Flight Details' : 'Your Departing Flight Details'}</h4>
                    <label className="block space-y-1">
                        <span className="text-[10px] font-bold uppercase text-muted-foreground">Date</span>
                        <input
                            type="date"
                            min={today()}
                            max={maxFlightDate()}
                            value={value.flightDate}
                            onClick={openDatePicker}
                            onChange={e => {
                                onChange({ ...value, flightDate: e.target.value, flightConfirmed: false, scheduledTime: '' });
                                setPicked(null);
                                setHits([]);
                            }}
                            className="w-full p-2 text-xs border rounded-lg bg-background"
                        />
                    </label>
                    {value.flightDate && (
                        <div className="relative">
                            <label className="block space-y-1">
                                <span className="text-[10px] font-bold uppercase text-muted-foreground">Flight Number *</span>
                                <input
                                    value={query}
                                    onChange={e => {
                                        setQuery(e.target.value.toUpperCase());
                                        setPicked(null);
                                        onChange({ ...value, flightNumber: e.target.value.toUpperCase(), flightConfirmed: false });
                                    }}
                                    onFocus={() => hits.length && setOpen(true)}
                                    className="w-full p-2 text-xs border rounded-lg font-mono"
                                    placeholder="TR"
                                />
                            </label>
                            {open && hits.length > 0 && (
                                <ul className="absolute z-20 mt-1 w-full max-h-56 overflow-auto border rounded-lg bg-card shadow-lg">
                                    {hits.map(flight => (
                                        <li key={`${flight.flightNumber}:${flightDateTime(flight, flightType)}`}>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setPicked(flight);
                                                    setQuery(flight.flightNumber || query);
                                                    setOpen(false);
                                                    onChange({
                                                        ...value,
                                                        flightNumber: flight.flightNumber || query,
                                                        scheduledTime: flightDateTime(flight, flightType),
                                                        flightLabel: flightRouteTitle(flight),
                                                        flightWhen: flightWhenLabel(flight, flightType),
                                                        flightConfirmed: false
                                                    });
                                                }}
                                                className="w-full text-left px-3 py-2 hover:bg-muted"
                                            >
                                                <div className="text-xs font-semibold">{flightRouteTitle(flight)}</div>
                                                <div className="text-[11px] text-muted-foreground">{flightWhenLabel(flight, flightType)}</div>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {searching && <p className="text-[10px] text-muted-foreground mt-1">Searching flights…</p>}
                        </div>
                    )}
                    {picked && (
                        <div className="border rounded-lg px-3 py-2">
                            <p className="text-xs font-semibold">{flightRouteTitle(picked)}</p>
                            <p className="text-[11px] text-muted-foreground">{flightWhenLabel(picked, flightType)}</p>
                        </div>
                    )}
                    <button type="button" disabled={!picked?.flightNumber} onClick={confirm} className="px-4 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40">
                        Confirm flight
                    </button>
                </div>
            )}
        </div>
    );
}

function pairShippingToShops(options: ShippingOption[], groups: CartGroup[]) {
    const shops = groups.flatMap(group => group.entryGroups || []);
    const used = new Set<number>();
    return options.map(option => {
        const needle = `${option.merchant || ''} ${option.shopName || ''}`.trim().toLowerCase();
        const matchIndex = shops.findIndex((shop, shopIndex) => {
            if (used.has(shopIndex)) {
                return false;
            }
            const name = shopDisplayName(shop).toLowerCase();
            return Boolean(needle && name && (needle === name || needle.includes(name) || name.includes(needle)));
        });
        const fallback = matchIndex < 0 ? shops.findIndex((_, shopIndex) => !used.has(shopIndex)) : matchIndex;
        if (fallback >= 0) {
            used.add(fallback);
            return { option, shops: [shops[fallback]] };
        }
        return { option, shops: [] as CartShopGroup[] };
    });
}

function shipperLabel(option: ShippingOption, shops: CartShopGroup[]) {
    const fromOption = asText(option.shopName) || asText(option.merchant);
    const fromShop = shopDisplayName(shops[0]);
    return fromOption || fromShop || asText(option.code) || 'Shipper';
}

function DeliveryPanel({
    session,
    groups,
    value,
    onChange
}: {
    session: CommerceSession;
    groups: CartGroup[];
    value: DeliveryPick;
    onChange: (next: DeliveryPick) => void;
}) {
    const [options, setOptions] = useState<ShippingOption[]>([]);
    const [addresses, setAddresses] = useState<SavedAddress[]>([]);
    const [slotOptionCode, setSlotOptionCode] = useState('');
    const [adding, setAdding] = useState(false);
    const pairs = pairShippingToShops(options, groups);
    const slotOption = options.find(option => option.code === slotOptionCode) || options.find(option => option.code === value.shippingCode);
    const slotDetail = (slotOption?.deliveryDetails || []).find(detail => {
        const row = (value.shippingOptions || []).find(item => item.code === slotOption?.code);
        return detail.code === asText(row?.deliveryDetail?.code) || detail.code === value.detailCode;
    }) || slotOption?.deliveryDetails?.[0];
    const slots = slotDetail?.availableDeliverySlots || [];
    const ready = shippingOptionsCoverAllModes(options, value.shippingOptions);

    useEffect(() => {
        commerceDelivery(session)
            .then(payload => {
                const next = asShippingOptions(payload);
                setOptions(next);
                const shippingOptions = buildShippingOptionsPayload(next, {}, value.shippingOptions || []);
                onChange({
                    ...value,
                    shippingOptions,
                    shippingModeCount: next.length
                });
            })
            .catch(error => toast.error('Delivery options', parseCommerceError(error)));
        commerceAddresses(session).then(payload => setAddresses(asAddresses(payload))).catch(() => setAddresses([]));
    }, [session.token]);

    const pickDetail = (option: ShippingOption, detail: DeliveryDetail) => {
        const needsSlot = needsSlots(detail);
        const pick = {
            shippingCode: option.code,
            detailCode: detail.code,
            deliveryDate: detail.earliestDeliveryDate || detail.latestDeliveryDate || value.deliveryDate,
            deliverySlot: needsSlot ? '' : (firstActiveSlot(detail)?.code || '')
        };
        const shippingOptions = buildShippingOptionsPayload(options, pick, value.shippingOptions || []);
        const next: DeliveryPick = {
            ...value,
            confirmed: false,
            shippingCode: option.code,
            detailCode: detail.code,
            detailName: detail.name || detail.code,
            deliveryDate: pick.deliveryDate,
            deliverySlot: pick.deliverySlot,
            deliverySlotLabel: needsSlot ? '' : (firstActiveSlot(detail)?.name || ''),
            optionPrice: money(detail.price || detail.deliveryCost),
            optionFee: detail.price || detail.deliveryCost,
            shippingModeCount: options.length,
            shippingOptions
        };
        onChange(next);
        if (needsSlot) {
            setSlotOptionCode(option.code || '');
        }
    };

    const confirmSlot = (date: string, slotCode: string, slotLabel: string) => {
        const shippingCode = slotOptionCode || value.shippingCode;
        const shippingOptions = buildShippingOptionsPayload(options, {
            shippingCode,
            detailCode: slotDetail?.code || value.detailCode,
            deliveryDate: date,
            deliverySlot: slotCode
        }, value.shippingOptions || []);
        onChange({
            ...value,
            shippingCode,
            detailCode: slotDetail?.code || value.detailCode,
            deliveryDate: date,
            deliverySlot: slotCode,
            deliverySlotLabel: slotLabel,
            shippingOptions,
            shippingModeCount: options.length,
            optionFee: slotDetail?.price || slotDetail?.deliveryCost || value.optionFee,
            optionPrice: money(slotDetail?.price || slotDetail?.deliveryCost || value.optionFee),
            confirmed: Boolean(value.addressId) && shippingOptionsCoverAllModes(options, shippingOptions)
        });
        setSlotOptionCode('');
    };

    const pickAddress = (address: SavedAddress) => {
        if (!address.id) {
            return;
        }
        const shippingOptions = value.shippingOptions?.length
            ? value.shippingOptions
            : buildShippingOptionsPayload(options, {
                shippingCode: value.shippingCode,
                detailCode: value.detailCode,
                deliveryDate: value.deliveryDate,
                deliverySlot: value.deliverySlot
            });
        onChange({
            ...value,
            addressId: address.id,
            addressLabel: `${asText(address.firstName)} ${asText(address.lastName)}`.trim(),
            firstName: asText(address.firstName) || value.firstName,
            lastName: asText(address.lastName) || value.lastName,
            line1: asText(address.line1) || asText(address.formattedAddress) || value.line1,
            postalCode: address.postalCode || value.postalCode,
            phone: asText(address.phone) || asText(address.cellphone) || value.phone,
            town: asText(address.town) || value.town,
            shippingOptions,
            shippingModeCount: options.length || value.shippingModeCount,
            confirmed: shippingOptionsCoverAllModes(options, shippingOptions)
        });
    };

    const addAddress = async () => {
        try {
            const created = await commerceCreateAddress(session, {
                firstName: value.firstName,
                lastName: value.lastName,
                line1: value.line1,
                postalCode: value.postalCode,
                phone: value.phone,
                town: value.town || 'Singapore'
            });
            const list = asAddresses(await commerceAddresses(session));
            setAddresses(list.length ? list : [{ ...created, id: String(created.id || '') } as SavedAddress]);
            pickAddress({ ...(created as SavedAddress), id: String(created.id || '') });
            setAdding(false);
            toast.success('Address added', String(created.id || ''));
        } catch (error) {
            toast.error('Address failed', parseCommerceError(error));
        }
    };

    const edit = () => onChange({ ...value, confirmed: false });

    return (
        <div className="border rounded-xl bg-card p-5 space-y-4">
            <div className="flex justify-between items-start gap-2">
                <div>
                    <h3 className="text-sm font-bold">Regular Delivery</h3>
                    <p className="text-xs text-muted-foreground mt-1">Let us do the heavy lifting and get your package delivered to you</p>
                </div>
                {value.confirmed && (
                    <button type="button" onClick={edit} className="text-primary"><Pencil className="w-3.5 h-3.5" /></button>
                )}
            </div>
            {value.confirmed ? (
                <div className="space-y-3 text-xs">
                    {pairs.map(({ option, shops }) => {
                        const row = (value.shippingOptions || []).find(item => item.code === option.code);
                        return (
                            <div key={option.code} className="border rounded-lg p-3 space-y-1">
                                <p className="text-[10px] text-muted-foreground">Shipped by {shipperLabel(option, shops)}</p>
                                <p className="font-semibold">{asText(option.name) || asText(row?.deliveryDetail?.code)}</p>
                                <p>{asText(row?.deliveryDetail?.deliverySlot)
                                    ? `${prettyDate(asText(row?.deliveryDetail?.deliveryDate))} (${asText(row?.deliveryDetail?.deliverySlot)})`
                                    : `Deliver by ${prettyDate(asText(row?.deliveryDetail?.deliveryDate))}`}</p>
                            </div>
                        );
                    })}
                    {asText(value.line1) && (
                        <p className="text-muted-foreground">{asText(value.addressLabel)} · {asText(value.line1)}</p>
                    )}
                </div>
            ) : (
                <>
                    <div className="space-y-4">
                        <p className="text-xs font-semibold">Delivery Option</p>
                        {pairs.map(({ option, shops }) => {
                            const row = (value.shippingOptions || []).find(item => item.code === option.code);
                            const activeCode = asText(row?.deliveryDetail?.code);
                            const selectedDetail = (option.deliveryDetails || []).find(detail => detail.code === activeCode);
                            const needsSlot = needsSlots(selectedDetail);
                            const slotValue = asText(row?.deliveryDetail?.deliverySlot);
                            const slotDone = !needsSlot || Boolean(slotValue);
                            return (
                                <div key={option.code} className="space-y-3 border rounded-xl p-3">
                                    <p className="text-[11px] font-semibold">Shipped by {shipperLabel(option, shops)}</p>
                                    {selectedDetail && slotDone ? (
                                        <div className="border rounded-lg p-3 text-[11px] space-y-1">
                                            <p className="font-semibold">{asText(selectedDetail.name) || asText(selectedDetail.code)}</p>
                                            <p>{slotValue
                                                ? `${prettyDate(asText(row?.deliveryDetail?.deliveryDate))} (${slotValue})`
                                                : `Deliver by ${prettyDate(asText(row?.deliveryDetail?.deliveryDate) || selectedDetail.earliestDeliveryDate || '')}`}</p>
                                            <button type="button" className="text-primary font-semibold" onClick={() => onChange({ ...value, confirmed: false, shippingOptions: (value.shippingOptions || []).map(item => item.code === option.code ? { ...item, deliveryDetail: { ...item.deliveryDetail, deliverySlot: '' } } : item) })}>Change delivery option</button>
                                        </div>
                                    ) : (
                                        <>
                                            <div className="grid sm:grid-cols-2 gap-2">
                                                {(option.deliveryDetails || []).map(detail => {
                                                    const active = detail.code === activeCode;
                                                    const price = money(detail.price || detail.deliveryCost);
                                                    const free = !detail.price?.value && !detail.deliveryCost?.value;
                                                    return (
                                                        <label
                                                            key={`${option.code}:${detail.code}`}
                                                            className={`text-left border rounded-lg p-3 text-[11px] cursor-pointer ${active ? 'border-primary bg-primary/5' : ''}`}
                                                        >
                                                            <input
                                                                type="radio"
                                                                className="mr-2"
                                                                checked={active}
                                                                onChange={() => pickDetail(option, detail)}
                                                            />
                                                            <span className="font-semibold">{asText(detail.name) || asText(detail.code)}</span>
                                                            <span className="block mt-1">{free ? 'Free delivery' : price}</span>
                                                        </label>
                                                    );
                                                })}
                                            </div>
                                            {needsSlot && (
                                                <button type="button" disabled={!activeCode} onClick={() => setSlotOptionCode(option.code || '')} className="px-3 py-2 bg-primary text-primary-foreground text-[11px] font-bold rounded-lg disabled:opacity-40">
                                                    Select timeslot
                                                </button>
                                            )}
                                        </>
                                    )}
                                    {shops.flatMap(shop => shop.orderEntries || []).map(entry => (
                                        <LineItem key={entry.entryNumber} entry={entry} />
                                    ))}
                                </div>
                            );
                        })}
                    </div>
                    {ready && (
                        <div className="space-y-2">
                            <p className="text-xs font-semibold">Shipping Address</p>
                            {addresses.map(address => (
                                <label key={address.id} className={`flex gap-2 border rounded-lg p-2 text-[11px] ${value.addressId === address.id ? 'border-primary' : ''}`}>
                                    <input type="radio" checked={value.addressId === address.id} onChange={() => pickAddress(address)} />
                                    <span>
                                        <span className="font-semibold">{asText(address.firstName)} {asText(address.lastName)}</span>
                                        {address.defaultAddress ? <span className="ml-1 text-[10px] text-primary">Default</span> : null}
                                        <br />{asText(address.formattedAddress) || [asText(address.line1), asText(address.town), asText(address.postalCode)].filter(Boolean).join(', ')}
                                        <br />{asText(address.phone) || asText(address.cellphone)}
                                    </span>
                                </label>
                            ))}
                            {adding ? (
                                <div className="grid grid-cols-2 gap-2">
                                    <input value={value.firstName} onChange={e => onChange({ ...value, firstName: e.target.value })} className="p-2 text-xs border rounded-lg" placeholder="First name" />
                                    <input value={value.lastName} onChange={e => onChange({ ...value, lastName: e.target.value })} className="p-2 text-xs border rounded-lg" placeholder="Last name" />
                                    <input value={value.line1} onChange={e => onChange({ ...value, line1: e.target.value })} className="col-span-2 p-2 text-xs border rounded-lg" placeholder="Address line 1" />
                                    <input value={value.postalCode} onChange={e => onChange({ ...value, postalCode: e.target.value })} className="p-2 text-xs border rounded-lg" placeholder="Postal code" />
                                    <input value={value.phone} onChange={e => onChange({ ...value, phone: e.target.value })} className="p-2 text-xs border rounded-lg" placeholder="Phone" />
                                    <button type="button" onClick={() => void addAddress()} className="col-span-2 px-3 py-2 bg-primary text-primary-foreground text-[11px] font-bold rounded-lg">Save address</button>
                                </div>
                            ) : (
                                <button type="button" onClick={() => setAdding(true)} className="text-[11px] text-primary font-semibold">+ Add new address</button>
                            )}
                        </div>
                    )}
                </>
            )}
            {slotOptionCode && slotDetail && (
                <TimeslotModal
                    date={value.deliveryDate || slotDetail.latestDeliveryDate?.slice(0, 10) || today()}
                    slots={slots}
                    onClose={() => setSlotOptionCode('')}
                    onContinue={confirmSlot}
                />
            )}
        </div>
    );
}

function needsSlots(detail: DeliveryDetail | undefined) {
    return (detail?.availableDeliverySlots?.length ?? 0) > 0;
}

function TimeslotModal({
    date,
    slots,
    onClose,
    onContinue
}: {
    date: string;
    slots: Array<{ code?: string; name?: string }>;
    onClose: () => void;
    onContinue: (date: string, slotCode: string, slotLabel: string) => void;
}) {
    const [pickedDate, setPickedDate] = useState(date);
    const [slot, setSlot] = useState(slots[0]?.code || '');
    const chosen = slots.find(item => item.code === slot) || slots[0];
    return (
        <div className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4">
            <div className="bg-card rounded-xl p-5 w-full max-w-md space-y-4">
                <div className="flex justify-between items-center">
                    <h4 className="text-sm font-bold">Select Timeslot</h4>
                    <button type="button" onClick={onClose} className="text-xs">✕</button>
                </div>
                <input type="date" min={today()} value={pickedDate} onClick={openDatePicker} onChange={e => setPickedDate(e.target.value)} className="w-full p-2 text-xs border rounded-lg" />
                <div className="grid grid-cols-2 gap-2">
                    {slots.map(item => (
                        <label key={item.code} className={`border rounded-lg p-2 text-xs ${slot === item.code ? 'border-primary' : ''}`}>
                            <input type="radio" className="mr-2" checked={slot === item.code} onChange={() => setSlot(item.code || '')} />
                            {item.name || item.code}
                        </label>
                    ))}
                </div>
                <button
                    type="button"
                    disabled={!pickedDate || !chosen?.code}
                    onClick={() => onContinue(pickedDate, chosen?.code || '', chosen?.name || chosen?.code || '')}
                    className="w-full px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40"
                >
                    Continue
                </button>
            </div>
        </div>
    );
}

function LandsidePanel({
    session,
    group,
    value,
    onChange
}: {
    session: CommerceSession | null;
    group?: CartGroup;
    value: LandsidePick;
    onChange: (next: LandsidePick) => void;
}) {
    const [points, setPoints] = useState<CollectionDetail[]>([]);
    const cartPoint = group?.collectionPoint;
    const selected = points.find(point => point.code === value.code || point.name === value.code)
        || points[0];
    const point = selected || cartPoint;
    const title = asText(selected?.name) || asText(cartPoint?.name) || asText(value.name) || 'Landside collection';
    const place = asText(selected?.displayName) || asText(selected?.name) || asText(cartPoint?.displayName) || asText(cartPoint?.name) || asText(value.name) || asText(value.code);
    const slots = landsideSlots(selected || cartPoint);
    const [dateOpen, setDateOpen] = useState(false);
    const minDate = (selected?.earliestCollectionDate || cartPoint?.earliestCollectionDate || today()).slice(0, 10);

    useEffect(() => {
        if (!session) {
            return;
        }
        commerceDelivery(session)
            .then(payload => {
                const details = asCollectionDetails(payload);
                setPoints(details);
                const first = details[0];
                if (first && !value.code) {
                    onChange({
                        ...value,
                        code: first.code || first.name || '',
                        name: first.displayName || first.name,
                        address: first.formattedAddress || first.address
                    });
                }
            })
            .catch(() => setPoints([]));
    }, [session?.token]);

    const saveSection = () => {
        if (!value.collectionDate || !value.contactNumber) {
            toast.error('Landside', 'Pick a collection date and phone number');
            return;
        }
        onChange({
            ...value,
            confirmed: true,
            code: value.code || point?.code || point?.name || title,
            name: place,
            address: asText(point?.formattedAddress) || asText(point?.address) || asText(value.address)
        });
    };

    return (
        <div className="border rounded-xl bg-card p-5 space-y-4">
            <div className="flex justify-between items-start gap-2">
                <div>
                    <h3 className="text-sm font-bold">Collection at {title}</h3>
                    <p className="text-xs text-muted-foreground mt-1">Collect your packages at your own convenient time</p>
                </div>
                {value.confirmed && (
                    <button type="button" onClick={() => onChange({ ...value, confirmed: false })} className="text-primary"><Pencil className="w-3.5 h-3.5" /></button>
                )}
            </div>
            {value.confirmed ? (
                <div className="border rounded-lg p-3 text-xs space-y-1">
                    <p className="font-semibold">{place}</p>
                    <p>Collection On {prettyDate(value.collectionDate)}{value.collectionLabel ? ` (${value.collectionLabel})` : ''}</p>
                    <p className="text-muted-foreground">+65 {value.contactNumber}</p>
                    {asText(value.address) && <p className="text-muted-foreground">{asText(value.address)}</p>}
                </div>
            ) : (
                <>
                    <div className="space-y-2">
                        <p className="text-xs font-semibold">Choose your preferred collection date below</p>
                        <div className="border rounded-lg p-3 space-y-2">
                            <p className="text-[11px]">{place}</p>
                            <p className="text-[10px] text-muted-foreground">
                                Order now and collect from {prettyDate(minDate)}
                                {point?.earliestCollectionTimeSlot ? ` (${point.earliestCollectionTimeSlot})` : ''}
                            </p>
                            {value.collectionDate ? (
                                <p className="text-xs">Collection On {prettyDate(value.collectionDate)}{value.collectionLabel ? ` (${value.collectionLabel})` : ''}</p>
                            ) : null}
                            <button type="button" onClick={() => setDateOpen(true)} className="px-3 py-2 bg-primary text-primary-foreground text-[11px] font-bold rounded-lg">
                                {value.collectionDate ? 'Edit collection date' : 'Select collection date'}
                            </button>
                        </div>
                    </div>
                    <div className="space-y-1">
                        <p className="text-xs font-semibold">Collection Point</p>
                        {points.length > 1 ? points.map(item => (
                            <label key={item.code || item.name} className={`flex gap-2 border rounded-lg px-3 py-2 text-[11px] ${value.code === item.code ? 'border-primary' : ''}`}>
                                <input
                                    type="radio"
                                    checked={value.code === item.code}
                                    onChange={() => onChange({
                                        ...value,
                                        confirmed: false,
                                        code: item.code || item.name || '',
                                        name: item.displayName || item.name,
                                        address: item.formattedAddress || item.address
                                    })}
                                />
                                <span>
                                    {item.displayName || item.name || item.code}
                                    {item.formattedAddress ? <><br />{item.formattedAddress}</> : null}
                                </span>
                            </label>
                        )) : (
                            <div className="border rounded-lg px-3 py-2 text-[11px] flex justify-between">
                                <span>{place}</span>
                                {point && 'mapUrl' in point && point.mapUrl
                                    ? <a href={point.mapUrl} target="_blank" rel="noreferrer" className="text-primary">View Map</a>
                                    : <span className="text-muted-foreground">View Map</span>}
                            </div>
                        )}
                    </div>
                    <div className="grid grid-cols-[90px_1fr] gap-2">
                        <label className="text-[10px] font-bold uppercase text-muted-foreground col-span-2">Phone Number</label>
                        <input value="SG(+65)" readOnly className="p-2 text-xs border rounded-lg bg-muted" />
                        <input value={value.contactNumber} onChange={e => onChange({ ...value, contactNumber: e.target.value.replace(/\D/g, '').slice(0, 8) })} className="p-2 text-xs border rounded-lg" placeholder="Phone Number" />
                    </div>
                    {groupEntries(group).map(entry => (
                        <LineItem key={entry.entryNumber} entry={entry} />
                    ))}
                    <button type="button" onClick={saveSection} className="px-4 py-2 border border-primary text-primary text-xs font-bold rounded-lg">
                        Save
                    </button>
                </>
            )}
            {dateOpen && (
                <TimeslotModal
                    date={value.collectionDate || minDate}
                    slots={slots}
                    onClose={() => setDateOpen(false)}
                    onContinue={(date, slotCode, slotLabel) => {
                        onChange({
                            ...value,
                            collectionDate: date,
                            collectionSlot: slotCode,
                            collectionLabel: slotLabel,
                            code: value.code || selected?.code || cartPoint?.code || cartPoint?.name || title,
                            name: place
                        });
                        setDateOpen(false);
                    }}
                />
            )}
        </div>
    );
}
