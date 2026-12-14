import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Minus, Plus, Search, Trash2, X } from 'lucide-react';
import {
    CagOffer,
    CHECKOUT_HINTS,
    CHECKOUT_LABELS,
    CHECKOUT_TYPES,
    CheckoutType,
    CommerceSession,
    ProductHit,
    VariantLeaf,
    asProduct,
    asProducts,
    channelPrice,
    collectVariantLeaves,
    commerceProduct,
    commerceSearch,
    money,
    offerChannels,
    parseCommerceError,
    productGallery,
    productImage,
    remainingStock,
    sgdMoney,
    termSearchQuery
} from '../../commerce/commerceApi';
import {
    PlaceProduct,
    allowedCheckoutTypes,
    lineCheckoutOptions,
    nid,
    orderFamily,
    shopperFamily
} from './model';

function shopperMode(type: CheckoutType) {
    return shopperFamily(type) === 'nt' ? 'nonTraveller' : 'traveller';
}

function typesForOffers(offers: CagOffer[], pool: CheckoutType[]): CheckoutType[] {
    const present = new Set(offers.flatMap(offer => offerChannels(offer)));
    if (present.size === 0) {
        return pool;
    }
    return pool.filter(type => present.has(type));
}

function offerForType(offers: CagOffer[], checkoutType: CheckoutType): CagOffer | undefined {
    const typed = offers.filter(offer => {
        const channels = offerChannels(offer);
        return channels.length === 0 || channels.includes(checkoutType);
    });
    return typed[0] || offers[0];
}

const ProductPicker: React.FC<{
    session: CommerceSession | null;
    lines: PlaceProduct[];
    onChange: (lines: PlaceProduct[]) => void;
}> = ({ session, lines, onChange }) => {
    const family = orderFamily(lines);
    const allowed = useMemo(() => allowedCheckoutTypes(lines), [lines]);
    const [query, setQuery] = useState('');
    const [manual, setManual] = useState('');
    const [hits, setHits] = useState<ProductHit[]>([]);
    const [page, setPage] = useState(0);
    const [searching, setSearching] = useState(false);
    const [error, setError] = useState('');
    const [modalCode, setModalCode] = useState('');
    const searchType = allowed[0];
    const timer = useRef<number>(0);

    const search = (term: string, currentPage: number) => {
        if (!session?.token) {
            return;
        }
        setSearching(true);
        setError('');
        commerceSearch(session, termSearchQuery(term, shopperMode(searchType)), currentPage, 10)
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
    }, [query, searchType, session?.token]);

    const openCode = (code: string) => {
        const value = code.trim();
        if (!value) {
            return;
        }
        setError('');
        setModalCode(value);
        setManual('');
    };

    useEffect(() => {
        if (!session?.token) {
            return;
        }
        const missing = lines.filter(line => !line.eligibleTypes?.length);
        if (!missing.length) {
            return;
        }
        let cancelled = false;
        void Promise.all(missing.map(async line => {
            const data = await commerceProduct(session, line.code || line.offerCode, 'FULL');
            const parsed = asProduct(data);
            const leaves = collectVariantLeaves(parsed);
            const variant = leaves.find(leaf => leaf.offers.some(offer => offer.code === line.offerCode)) || leaves[0];
            return {
                id: line.id,
                eligibleTypes: typesForOffers(variant?.offers || [], [...CHECKOUT_TYPES])
            };
        })).then(updates => {
            if (cancelled || !updates.length) {
                return;
            }
            onChange(lines.map(line => {
                const hit = updates.find(item => item.id === line.id);
                return hit && !line.eligibleTypes?.length ? { ...line, eligibleTypes: hit.eligibleTypes } : line;
            }));
        }).catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [session?.token, lines.map(line => `${line.id}:${line.eligibleTypes?.join(',') || ''}`).join('|')]);

    const changeLineType = (id: string, next: CheckoutType) => {
        const index = lines.findIndex(item => item.id === id);
        if (index < 0) {
            return;
        }
        const options = lineCheckoutOptions(lines[index], index, lines[0]);
        if (!options.includes(next)) {
            setError('That checkout type is not sold on this variant (PDP channelPrices).');
            return;
        }
        if (index === 0) {
            const lead = { ...lines[0], checkoutType: next };
            onChange(lines.map((item, lineIndex) => {
                if (lineIndex === 0) {
                    return { ...item, checkoutType: next };
                }
                const kept = lineCheckoutOptions(item, lineIndex, lead);
                if (kept.includes(item.checkoutType)) {
                    return item;
                }
                return kept[0] ? { ...item, checkoutType: kept[0] } : item;
            }));
            setError('');
            return;
        }
        onChange(lines.map(item => item.id === id ? { ...item, checkoutType: next } : item));
        setError('');
    };

    const addLine = (line: PlaceProduct) => {
        const existing = lines.find(item =>
            item.checkoutType === line.checkoutType && (item.offerCode === line.offerCode || item.code === line.code)
        );
        if (existing) {
            onChange(lines.map(item => item.id === existing.id ? {
                ...item,
                qty: item.qty + line.qty,
                image: item.image || line.image,
                eligibleTypes: line.eligibleTypes || item.eligibleTypes
            } : item));
        } else {
            onChange([...lines, line]);
        }
        setModalCode('');
    };

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Products · {lines.length} selected</p>
                {family && (
                    <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${family === 'tr' ? 'bg-violet-500/15 text-violet-800' : 'bg-emerald-500/15 text-emerald-800'}`}>
                        {family === 'tr' ? 'Traveller order · arrival / departure / SG delivery (TR)' : 'Non-traveller order · SG delivery (NT) / landside'}
                    </span>
                )}
            </div>
            {lines.length > 0 && (
                <div className="space-y-1.5">
                    {lines.map((line, index) => (
                        <div key={line.id} className="grid grid-cols-[40px_minmax(0,1fr)_minmax(180px,240px)_auto_auto] gap-2 items-center border rounded-lg px-2 py-1.5 text-[11px]">
                            <div className="h-10 w-10 rounded bg-muted overflow-hidden shrink-0">
                                {line.image ? <img src={line.image} alt="" className="h-full w-full object-contain" /> : null}
                            </div>
                            <div className="min-w-0">
                                <p className="truncate font-medium">{line.name}</p>
                                <p className="font-mono text-muted-foreground truncate">{line.offerCode}</p>
                                {index === 0 && lines.length > 1 && (
                                    <p className="text-[10px] text-muted-foreground">First product can switch traveller ↔ non-traveller</p>
                                )}
                            </div>
                            <select
                                value={line.checkoutType}
                                onChange={e => changeLineType(line.id, e.target.value as CheckoutType)}
                                className="p-1.5 text-[11px] border rounded-lg"
                                title={index === 0 ? 'First product: only types this SKU sells (can switch TR ↔ NT if both exist)' : 'Only types this SKU sells in the same shopper as the first product'}
                            >
                                {lineCheckoutOptions(line, index, lines[0]).map(type => (
                                    <option key={type} value={type}>{CHECKOUT_LABELS[type]}</option>
                                ))}
                            </select>
                            <div className="flex items-center gap-1">
                                <button type="button" onClick={() => onChange(lines.map(item => item.id === line.id ? { ...item, qty: Math.max(1, item.qty - 1) } : item))} className="h-6 w-6 border rounded grid place-items-center"><Minus className="w-3 h-3" /></button>
                                <span className="w-5 text-center">{line.qty}</span>
                                <button type="button" onClick={() => onChange(lines.map(item => item.id === line.id ? { ...item, qty: item.qty + 1 } : item))} className="h-6 w-6 border rounded grid place-items-center"><Plus className="w-3 h-3" /></button>
                            </div>
                            <button type="button" onClick={() => onChange(lines.filter(item => item.id !== line.id))} className="text-rose-600 font-bold">
                                <Trash2 className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    ))}
                </div>
            )}

            <div className="rounded-lg border p-3 space-y-2 bg-muted/20">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Search products — click a row to open PDP and pick variant + checkout type</p>
                <p className="text-[11px] text-muted-foreground">
                    {family === 'tr'
                        ? 'This order is traveller. The popup only lists arrival, departure, and SG delivery (traveller) that this SKU actually sells.'
                        : family === 'nt'
                            ? 'This order is non-traveller. The popup only lists SG delivery (non-traveller) and landside that this SKU actually sells.'
                            : 'First add locks traveller vs non-traveller. PLP does not show eligibility — PDP is loaded in the popup.'}
                </p>
                <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-2 top-2.5 text-muted-foreground" />
                    <input
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        placeholder={session?.token ? 'Search MPN / name / offer_' : 'Waiting for OCC guest token… or paste offer_ below'}
                        disabled={!session?.token}
                        className="w-full pl-7 p-2 text-xs border rounded-lg"
                    />
                </div>
                <div className="flex gap-2">
                    <input
                        value={manual}
                        onChange={e => setManual(e.target.value)}
                        onKeyDown={e => {
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                openCode(manual);
                            }
                        }}
                        placeholder="Or paste offer_ / product code, then Add"
                        className="flex-1 p-2 text-xs border rounded-lg font-mono"
                    />
                    <button
                        type="button"
                        disabled={!manual.trim() || !session?.token}
                        onClick={() => openCode(manual)}
                        className="px-3 py-1.5 text-[11px] font-bold rounded-lg border disabled:opacity-40"
                    >
                        Add
                    </button>
                </div>
                {error && <p className="text-[11px] text-rose-600">{error}</p>}
                {searching && <p className="text-[11px] text-muted-foreground">Searching…</p>}
                <div className="divide-y rounded-md border overflow-hidden">
                    {hits.map(product => {
                        const image = productImage(product);
                        return (
                            <button
                                key={product.code}
                                type="button"
                                onClick={() => openCode(product.code)}
                                className="w-full text-left px-2 py-1.5 text-[11px] hover:bg-accent flex items-center gap-2"
                            >
                                <div className="h-10 w-10 rounded bg-muted overflow-hidden shrink-0">
                                    {image ? <img src={image} alt="" className="h-full w-full object-contain" /> : null}
                                </div>
                                <span className="min-w-0 flex-1">
                                    <span className="font-medium">{product.name || product.code}</span>
                                    <span className="font-mono text-muted-foreground"> · {product.code}</span>
                                </span>
                                {product.price?.formattedValue ? <span className="font-bold whitespace-nowrap">{product.price.formattedValue}</span> : null}
                            </button>
                        );
                    })}
                </div>
                <div className="flex justify-end gap-2">
                    <button type="button" disabled={page === 0} onClick={() => search(query, page - 1)} className="text-[11px] font-bold disabled:opacity-40">Previous</button>
                    <button type="button" onClick={() => search(query, page + 1)} className="text-[11px] font-bold">Next</button>
                </div>
            </div>

            {modalCode && session && (
                <AddProductModal
                    session={session}
                    code={modalCode}
                    allowed={allowed}
                    family={family}
                    onClose={() => setModalCode('')}
                    onAdd={addLine}
                />
            )}
        </div>
    );
};

function AddProductModal({
    session,
    code,
    allowed,
    family,
    onClose,
    onAdd
}: {
    session: CommerceSession;
    code: string;
    allowed: CheckoutType[];
    family: 'tr' | 'nt' | null;
    onClose: () => void;
    onAdd: (line: PlaceProduct) => void;
}) {
    const [product, setProduct] = useState<ProductHit | null>(null);
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState('');
    const [variantCode, setVariantCode] = useState('');
    const [checkoutType, setCheckoutType] = useState<CheckoutType | ''>('');
    const [qty, setQty] = useState(1);

    useEffect(() => {
        let cancelled = false;
        setBusy(true);
        setError('');
        commerceProduct(session, code, 'FULL')
            .then(data => {
                if (cancelled) {
                    return;
                }
                const parsed = asProduct(data);
                setProduct(parsed);
                const leaves = collectVariantLeaves(parsed);
                setVariantCode(leaves[0]?.code || parsed?.code || code);
            })
            .catch(err => {
                if (!cancelled) {
                    setError(parseCommerceError(err));
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setBusy(false);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [session.token, code]);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const leaves = collectVariantLeaves(product);
    const variant: VariantLeaf | undefined = leaves.find(leaf => leaf.code === variantCode) || leaves[0];
    const allEligible = typesForOffers(variant?.offers || [], [...CHECKOUT_TYPES]);
    const types = typesForOffers(variant?.offers || [], allowed);
    const selectedType = (checkoutType && types.includes(checkoutType) ? checkoutType : types[0]) || '';
    const offer = selectedType ? offerForType(variant?.offers || [], selectedType) : undefined;
    const channel = selectedType ? channelPrice(offer, selectedType) : undefined;
    const price = sgdMoney(channel?.price) || offer?.price || product?.price;
    const stock = remainingStock(offer);
    const inStock = offer?.stockStatus !== 'outOfStock' && stock !== 0;
    const images = productGallery(product, variant?.images);
    const image = images[0] || productImage(product);

    useEffect(() => {
        if (selectedType && selectedType !== checkoutType) {
            setCheckoutType(selectedType);
        }
    }, [selectedType, checkoutType]);

    const confirm = () => {
        if (!offer || !selectedType) {
            setError('This SKU has no offer for an allowed checkout type on this order.');
            return;
        }
        if (!inStock) {
            setError('Out of stock for that variant / checkout type.');
            return;
        }
        onAdd({
            id: nid('p'),
            code: variant?.code || product?.code || code,
            offerCode: offer.code,
            name: product?.name || variant?.label || code,
            image,
            price: money(price),
            qty: Math.max(1, qty),
            checkoutType: selectedType,
            eligibleTypes: allEligible
        });
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
            <div
                className="w-full max-w-2xl max-h-[90vh] overflow-auto rounded-xl border bg-card shadow-xl"
                onClick={event => event.stopPropagation()}
            >
                <header className="flex items-start justify-between gap-3 px-4 py-3 border-b">
                    <div>
                        <p className="text-sm font-bold">{product?.name || code}</p>
                        <p className="text-[11px] font-mono text-muted-foreground">PDP {code} — only checkout types this variant sells</p>
                    </div>
                    <button type="button" onClick={onClose} className="p-1 rounded-md hover:bg-accent">
                        <X className="w-4 h-4" />
                    </button>
                </header>
                <div className="p-4 space-y-4">
                    {busy && (
                        <p className="text-xs text-muted-foreground inline-flex items-center gap-2">
                            <Loader2 className="w-4 h-4 animate-spin" /> Loading PDP…
                        </p>
                    )}
                    {error && <p className="text-[11px] text-rose-600">{error}</p>}
                    {product && (
                        <>
                            <div className="grid sm:grid-cols-[140px_minmax(0,1fr)] gap-4">
                                <div className="aspect-square rounded-lg border bg-muted overflow-hidden flex items-center justify-center">
                                    {image ? <img src={image} alt="" className="w-full h-full object-contain p-2" /> : <span className="text-[11px] text-muted-foreground">No image</span>}
                                </div>
                                <div className="space-y-3">
                                    {leaves.length > 0 && (
                                        <div className="space-y-1">
                                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Variant</span>
                                            <div className="flex flex-wrap gap-2">
                                                {leaves.map(leaf => (
                                                    <button
                                                        key={leaf.code}
                                                        type="button"
                                                        onClick={() => {
                                                            setVariantCode(leaf.code);
                                                            setQty(1);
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
                                    <div className="space-y-1">
                                        <span className="text-[10px] font-bold uppercase text-muted-foreground">Checkout type (from PDP channelPrices)</span>
                                        {types.length === 0 ? (
                                            <p className="text-[11px] text-amber-800">
                                                {family === 'tr'
                                                    ? 'This variant has no traveller checkout type (arrival / departure / SG delivery TR). Use a new non-traveller order, or pick another variant.'
                                                    : family === 'nt'
                                                        ? 'This variant has no non-traveller checkout type (SG delivery NT / landside). Use a new traveller order, or pick another variant.'
                                                        : 'PDP returned no channelPrices for this variant.'}
                                            </p>
                                        ) : (
                                            <div className="grid sm:grid-cols-2 gap-2">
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
                                    </div>
                                    <div className="flex flex-wrap items-center gap-3">
                                        <span className="text-sm font-bold">{price ? money(price) : '—'}</span>
                                        {offer?.code && <span className="text-[11px] font-mono text-muted-foreground">{offer.code}</span>}
                                        {stock != null && <span className="text-[11px] text-muted-foreground">Stock {stock}</span>}
                                        <div className="ml-auto flex items-center gap-1">
                                            <button type="button" onClick={() => setQty(value => Math.max(1, value - 1))} className="h-7 w-7 border rounded grid place-items-center"><Minus className="w-3 h-3" /></button>
                                            <input type="number" min={1} value={qty} onChange={e => setQty(Math.max(1, Number(e.target.value) || 1))} className="w-12 p-1 text-center text-xs border rounded" />
                                            <button type="button" onClick={() => setQty(value => value + 1)} className="h-7 w-7 border rounded grid place-items-center"><Plus className="w-3 h-3" /></button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <div className="flex justify-end gap-2 pt-1">
                                <button type="button" onClick={onClose} className="px-3 py-2 text-xs font-bold rounded-lg border">Cancel</button>
                                <button
                                    type="button"
                                    disabled={!offer || !selectedType || !inStock}
                                    onClick={confirm}
                                    className="px-3 py-2 text-xs font-bold rounded-lg bg-sky-600 text-white disabled:opacity-40"
                                >
                                    Add to order
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}

export default ProductPicker;
