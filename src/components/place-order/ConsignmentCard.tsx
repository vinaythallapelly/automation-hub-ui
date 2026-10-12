import React, { useEffect, useRef, useState } from 'react';
import { Minus, Plus, Search, Trash2 } from 'lucide-react';
import {
    CHECKOUT_LABELS,
    CHECKOUT_TYPES,
    CheckoutType,
    CommerceSession,
    ProductHit,
    asProducts,
    collectOffers,
    commerceProduct,
    commerceSearch,
    offerChannels,
    parseCommerceError,
    productImage,
    termSearchQuery
} from '../../api/commerceApi';
import { PlaceConsignment, PlaceProduct, nid } from './model';

function shopperMode(type: CheckoutType) {
    return type === 'LANDSIDE' || type === 'HOMEDELIVERYNONTRAVELLER' ? 'nonTraveller' : 'traveller';
}

function offerFor(product: ProductHit, checkoutType: string) {
    const offers = collectOffers(product);
    const match = offers.find(offer => offerChannels(offer).includes(checkoutType));
    return (match || offers[0])?.code || '';
}

const ConsignmentCard: React.FC<{
    index: number;
    consignment: PlaceConsignment;
    session: CommerceSession | null;
    canRemove: boolean;
    usedTypes: string[];
    onChange: (next: PlaceConsignment) => void;
    onRemove: () => void;
}> = ({ index, consignment, session, canRemove, usedTypes, onChange, onRemove }) => {
    const flight = consignment.checkoutType === 'ARRIVAL'
        || consignment.checkoutType === 'DEPARTURE'
        || consignment.checkoutType === 'HOMEDELIVERYTRAVELLER';
    const delivery = consignment.checkoutType.startsWith('HOMEDELIVERY');
    const landside = consignment.checkoutType === 'LANDSIDE';
    const [query, setQuery] = useState('');
    const [hits, setHits] = useState<ProductHit[]>([]);
    const [page, setPage] = useState(0);
    const [searching, setSearching] = useState(false);
    const [error, setError] = useState('');
    const timer = useRef<number>(0);

    const patch = (partial: Partial<PlaceConsignment>) => onChange({ ...consignment, ...partial });

    const search = (term: string, currentPage: number) => {
        if (!session) {
            return;
        }
        setSearching(true);
        setError('');
        commerceSearch(session, termSearchQuery(term, shopperMode(consignment.checkoutType)), currentPage, 8)
            .then(payload => {
                setHits(asProducts(payload));
                setPage(currentPage);
            })
            .catch(err => setError(parseCommerceError(err)))
            .finally(() => setSearching(false));
    };

    useEffect(() => {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => search(query, 0), 350);
        return () => window.clearTimeout(timer.current);
    }, [query, consignment.checkoutType, session?.token]);

    const select = async (product: ProductHit) => {
        let offerCode = offerFor(product, consignment.checkoutType);
        let full = product;
        if (!offerCode && session) {
            try {
                full = await commerceProduct(session, product.code);
                offerCode = offerFor(full, consignment.checkoutType);
            } catch {
                /* keep search hit */
            }
        }
        if (!offerCode) {
            setError(`No offer on ${product.code} for ${consignment.checkoutType}`);
            return;
        }
        if (consignment.products.some(item => item.offerCode === offerCode || item.code === product.code)) {
            return;
        }
        patch({
            products: [
                ...consignment.products,
                {
                    id: nid('p'),
                    code: product.code,
                    offerCode,
                    name: product.name || product.code,
                    image: productImage(full) || productImage(product),
                    price: product.price?.formattedValue,
                    qty: 1
                }
            ]
        });
    };

    const setQty = (id: string, qty: number) => {
        patch({
            products: consignment.products.map(product => product.id === id ? { ...product, qty: Math.max(1, qty) } : product)
        });
    };

    return (
        <section className="rounded-xl border border-sky-500/30 bg-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold">
                    C{index} · Consignment {index} · {CHECKOUT_LABELS[consignment.checkoutType] || consignment.checkoutType}
                </p>
                {canRemove && (
                    <button type="button" onClick={onRemove} className="text-[11px] font-bold text-rose-600 inline-flex items-center gap-1">
                        <Trash2 className="w-3 h-3" /> Remove
                    </button>
                )}
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
                <label className="space-y-1">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground">Checkout type</span>
                    <select
                        value={consignment.checkoutType}
                        onChange={e => patch({ checkoutType: e.target.value as CheckoutType })}
                        className="w-full p-2 text-xs border rounded-lg"
                    >
                        {CHECKOUT_TYPES.map(type => (
                            <option key={type} value={type} disabled={usedTypes.includes(type) && type !== consignment.checkoutType}>
                                {CHECKOUT_LABELS[type]} ({type})
                            </option>
                        ))}
                    </select>
                </label>
                {flight && (
                    <>
                        <label className="space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Flight number</span>
                            <input value={consignment.flightNumber} onChange={e => patch({ flightNumber: e.target.value })} className="w-full p-2 text-xs border rounded-lg font-mono" placeholder="SQ321" />
                            <p className="text-[10px] text-muted-foreground">OAG search uses this code. Product still required below.{consignment.checkoutType === 'HOMEDELIVERYTRAVELLER' ? ' Traveller home delivery still needs an arrival flight on the cart.' : ''}</p>
                        </label>
                        <label className="space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">{consignment.checkoutType === 'DEPARTURE' ? 'Departure date' : 'Arrival date'}</span>
                            <input type="date" value={consignment.flightDate} onChange={e => patch({ flightDate: e.target.value })} className="w-full p-2 text-xs border rounded-lg" />
                        </label>
                    </>
                )}
                {landside && (
                    <>
                        <label className="space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Collection point (optional)</span>
                            <input value={consignment.collectionCode} onChange={e => patch({ collectionCode: e.target.value })} className="w-full p-2 text-xs border rounded-lg font-mono" placeholder="from getDeliveryOptions" />
                            <p className="text-[10px] text-muted-foreground">Leave blank. Hub GET getDeliveryOptions maps collectionDetails code, earliestCollectionDate, and first active availableCollectionSlots into saveLandsideDeliveryInfo.</p>
                        </label>
                        <label className="space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Collection date</span>
                            <input type="date" value={consignment.collectionDate} onChange={e => patch({ collectionDate: e.target.value })} className="w-full p-2 text-xs border rounded-lg" />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Slot / contact</span>
                            <div className="grid grid-cols-2 gap-2">
                                <input value={consignment.collectionSlot} onChange={e => patch({ collectionSlot: e.target.value })} className="p-2 text-xs border rounded-lg" placeholder="Collection slot1" />
                                <input value={consignment.contactNumber} onChange={e => patch({ contactNumber: e.target.value })} className="p-2 text-xs border rounded-lg" />
                            </div>
                        </label>
                    </>
                )}
                {delivery && (
                    <p className="text-[11px] text-muted-foreground sm:col-span-2">Home delivery uses the hub default Singapore address unless you change it in Checkout 1 later.</p>
                )}
            </div>

            <div className="space-y-2">
                <div className="flex items-center justify-between">
                    <p className="text-[10px] font-bold uppercase text-muted-foreground">Products · {consignment.products.length} selected</p>
                    {consignment.products.length === 0 && (
                        <p className="text-[11px] text-amber-700">Select at least one product — that is the validation error, not the flight field.</p>
                    )}
                </div>
                {consignment.products.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                        {consignment.products.map(product => (
                            <SelectedProduct key={product.id} product={product} onQty={qty => setQty(product.id, qty)} onRemove={() => patch({ products: consignment.products.filter(item => item.id !== product.id) })} />
                        ))}
                    </div>
                )}
                <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-2 top-2.5 text-muted-foreground" />
                    <input
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        placeholder="Search MPN / name / offer_"
                        className="w-full pl-7 p-2 text-xs border rounded-lg"
                    />
                </div>
                {error && <p className="text-[11px] text-rose-600">{error}</p>}
                {searching && <p className="text-[11px] text-muted-foreground">Searching…</p>}
                <div className="grid grid-cols-4 xl:grid-cols-5 gap-1.5">
                    {hits.map(product => {
                        const selected = consignment.products.some(item => item.code === product.code);
                        return (
                            <button
                                key={product.code}
                                type="button"
                                onClick={() => void select(product)}
                                className={`text-left border rounded-md overflow-hidden ${selected ? 'ring-2 ring-sky-500' : ''}`}
                            >
                                <div className="h-16 bg-muted">
                                    {productImage(product) ? <img src={productImage(product)} alt="" className="w-full h-full object-contain p-1" /> : null}
                                </div>
                                <div className="px-1.5 py-1 space-y-0">
                                    <p className="text-[10px] font-medium line-clamp-1">{product.name || product.code}</p>
                                    <p className="text-[9px] font-mono text-muted-foreground truncate">{product.code}</p>
                                    <p className="text-[10px] font-bold">{product.price?.formattedValue || '—'}</p>
                                </div>
                            </button>
                        );
                    })}
                </div>
                <div className="flex justify-end gap-2">
                    <button type="button" disabled={page === 0} onClick={() => search(query, page - 1)} className="text-[11px] font-bold disabled:opacity-40">Previous</button>
                    <button type="button" onClick={() => search(query, page + 1)} className="text-[11px] font-bold">Next</button>
                </div>
            </div>
        </section>
    );
};

function SelectedProduct({ product, onQty, onRemove }: { product: PlaceProduct; onQty: (qty: number) => void; onRemove: () => void }) {
    return (
        <div className="flex items-center gap-2 border rounded-lg px-2 py-1.5 text-[11px]">
            {product.image ? <img src={product.image} alt="" className="w-8 h-8 object-contain" /> : null}
            <div className="min-w-0">
                <p className="truncate max-w-[160px] font-medium">{product.name}</p>
                <p className="font-mono text-muted-foreground">{product.offerCode}</p>
            </div>
            <div className="flex items-center gap-1">
                <button type="button" onClick={() => onQty(product.qty - 1)} className="h-6 w-6 border rounded grid place-items-center"><Minus className="w-3 h-3" /></button>
                <span className="w-5 text-center">{product.qty}</span>
                <button type="button" onClick={() => onQty(product.qty + 1)} className="h-6 w-6 border rounded grid place-items-center"><Plus className="w-3 h-3" /></button>
            </div>
            <button type="button" onClick={onRemove} className="text-rose-600 font-bold">×</button>
        </div>
    );
}

export default ConsignmentCard;
