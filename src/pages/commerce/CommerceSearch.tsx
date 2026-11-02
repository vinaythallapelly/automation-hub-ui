import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from '../../components/ui/Toast';
import { useCommerceSession } from './CommerceSessionBar';
import { CommerceFrame, ShopperModeToggle } from './CommerceFrame';
import { PlpFacetFilters } from './PlpFacetFilters';
import {
    COMMERCE_PRODUCT_KEY,
    OccFields,
    ProductHit,
    SearchFacet,
    ShopperMode,
    asFacets,
    asProducts,
    cartSwitchMessage,
    commerceSearch,
    defaultSearchQuery,
    ensureCartForMode,
    loadOccFields,
    loadShopperMode,
    parseCommerceError,
    productImage,
    productRanking,
    productSequence,
    searchPage,
    termSearchQuery
} from '../../api/commerceApi';
import { HUB_FIELDS_CHANGED_EVENT, HUB_LANG_CHANGED_EVENT } from '../../lib/hubEnv';
import { RankingPill, TopSequenceBadge } from './ProductRankMarks';

function ProductCard({ product, onOpen }: { product: ProductHit; onOpen: (code: string) => void }) {
    const image = productImage(product);
    const labels = product.potentialPromotionLabels || [];
    const ranking = productRanking(product);
    const sequence = productSequence(product) ?? ranking?.rank ?? null;
    return (
        <button
            type="button"
            onClick={() => onOpen(product.code)}
            className="relative text-left bg-card rounded-xl border overflow-hidden hover:shadow-md transition-shadow"
        >
            <TopSequenceBadge sequence={sequence} />
            <div className="relative aspect-square bg-muted">
                {image ? (
                    <img src={image} alt="" className={`w-full h-full object-contain p-3 ${product.inStock === false ? 'opacity-40' : ''}`} />
                ) : (
                    <div className="w-full h-full flex items-center justify-center text-[10px] text-muted-foreground">No image</div>
                )}
                <div className="absolute top-2 right-2 flex flex-wrap gap-1 justify-end max-w-[70%]">
                    {product.newProduct && <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-fuchsia-100 text-fuchsia-700">New</span>}
                    {product.cagGiftWrapping && <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-fuchsia-50 text-fuchsia-700">GiftWrap</span>}
                    {product.exclusive && <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-zinc-900 text-white">Exclusive</span>}
                    {product.eligibleForBcrs && <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-emerald-100 text-emerald-700">BCRS</span>}
                </div>
                {product.inStock === false && (
                    <div className="absolute inset-0 flex items-center justify-center">
                        <span className="px-3 py-1 rounded-full bg-zinc-800/80 text-white text-[10px] font-semibold">Out Of Stock</span>
                    </div>
                )}
            </div>
            <div className="p-3 space-y-1">
                {labels[0] && (
                    <span className="inline-block px-1.5 py-0.5 text-[9px] font-bold rounded bg-rose-600 text-white">{labels[0]}</span>
                )}
                <div className="flex flex-wrap gap-1">
                    {product.promo && <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-rose-100 text-rose-700">Promo</span>}
                    {product.sellingFast && <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-amber-100 text-amber-800">Selling Fast</span>}
                </div>
                {product.manufacturer && (
                    <p className="text-[10px] font-bold uppercase tracking-wide text-rose-700 truncate">{product.manufacturer}</p>
                )}
                <h4 className="text-xs font-medium leading-snug line-clamp-2 min-h-[2rem]">{product.name || product.code}</h4>
                <RankingPill ranking={ranking} compact />
                <p className="text-sm font-bold">
                    {product.from ? <span className="text-[10px] font-normal text-muted-foreground mr-1">From</span> : null}
                    {product.price?.formattedValue || '—'}
                </p>
                {product.originPrice?.formattedValue && product.originPrice.value !== product.price?.value && (
                    <p className="text-[10px] text-muted-foreground line-through">{product.originPrice.formattedValue}</p>
                )}
            </div>
        </button>
    );
}

export const CommerceSearch: React.FC = () => {
    const hook = useCommerceSession();
    const { session, setSession } = hook;
    const navigate = useNavigate();
    const [mode, setMode] = useState<ShopperMode>(loadShopperMode);
    const [term, setTerm] = useState('');
    const [rawQuery, setRawQuery] = useState('');
    const [sentQuery, setSentQuery] = useState(defaultSearchQuery(loadShopperMode()));
    const [page, setPage] = useState(0);
    const [products, setProducts] = useState<ProductHit[]>([]);
    const [facets, setFacets] = useState<SearchFacet[]>([]);
    const [total, setTotal] = useState(0);
    const [totalPages, setTotalPages] = useState(0);
    const [busy, setBusy] = useState(false);
    const [fields, setFields] = useState<OccFields>(loadOccFields);
    const [langTick, setLangTick] = useState(0);
    const [occQuery, setOccQuery] = useState('');
    const requestSeq = useRef(0);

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

    const run = async (query: string, currentPage = 0, occFields = fields) => {
        if (!session) {
            return;
        }
        const seq = ++requestSeq.current;
        setBusy(true);
        setSentQuery(query);
        setPage(currentPage);
        try {
            const result = await commerceSearch(session, query, currentPage, 48, occFields);
            if (seq !== requestSeq.current) {
                return;
            }
            const pageData = searchPage(result);
            const hits = asProducts(pageData);
            setProducts(hits);
            setFacets(asFacets(pageData));
            const pagination = (pageData.pagination || {}) as { totalResults?: number; totalPages?: number };
            setTotal(pagination.totalResults || hits.length);
            setTotalPages(pagination.totalPages || 1);
            const current = pageData.currentQuery as { query?: { value?: string } } | undefined;
            setOccQuery(current?.query?.value || query);
        } catch (error) {
            if (seq !== requestSeq.current) {
                return;
            }
            toast.error('Search failed', parseCommerceError(error));
        } finally {
            if (seq === requestSeq.current) {
                setBusy(false);
            }
        }
    };

    useEffect(() => {
        if (!session?.token) {
            return;
        }
        void run(defaultSearchQuery(mode), 0, fields);
    }, [session?.token, mode, fields, langTick]);

    const searchEnabled = Boolean(session?.token);

    const switchMode = (next: ShopperMode) => {
        setMode(next);
        setTerm('');
        setRawQuery('');
        if (session) {
            void ensureCartForMode(session, next)
                .then(bound => {
                    setSession(bound.session);
                    toast.info('Shopping cart switched', cartSwitchMessage(next));
                })
                .catch(error => toast.error('Switch cart failed', parseCommerceError(error)));
        }
    };

    const openPdp = (code: string) => {
        localStorage.setItem(COMMERCE_PRODUCT_KEY, code);
        navigate(`/commerce/pdp?code=${encodeURIComponent(code)}`);
    };

    return (
        <CommerceFrame hook={hook} title="Search" subtitle="OCC products/search. Filters and collection methods come from the search facet response." requireLogin={false}>
            <div className="space-y-4">
                <ShopperModeToggle value={mode} onChange={next => { if (next !== 'shopTogether') switchMode(next); }} />

                <div className="border rounded-xl bg-card p-4 space-y-3">
                    <div className="flex gap-2">
                        <input
                            value={term}
                            onChange={e => setTerm(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') void run(termSearchQuery(term, mode)); }}
                            className="flex-1 p-2 text-xs border rounded-lg font-mono"
                            placeholder="mp00122190 or keyword"
                        />
                        <button
                            disabled={busy || !searchEnabled}
                            onClick={() => void run(termSearchQuery(term, mode))}
                            className="px-3 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg disabled:opacity-50"
                        >
                            Search
                        </button>
                    </div>
                    <div className="flex gap-2">
                        <input
                            value={rawQuery}
                            onChange={e => setRawQuery(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter' && rawQuery.trim()) void run(rawQuery.trim()); }}
                            className="flex-1 p-2 text-xs border rounded-lg font-mono"
                            placeholder="::cagCollectionPoint:HOMEDELIVERYNONTRAVELLER/ODD:cagCollectionPoint:HOMEDELIVERYNONTRAVELLER/REGULAR:cagCollectionPoint:LANDSIDE"
                        />
                        <button
                            disabled={busy || !rawQuery.trim()}
                            onClick={() => void run(rawQuery.trim())}
                            className="px-3 py-2 border text-xs font-semibold rounded-lg disabled:opacity-50"
                        >
                            Send query
                        </button>
                    </div>
                    <p className="text-[10px] font-mono break-all text-muted-foreground">sent={sentQuery}</p>
                    {occQuery && <p className="text-[10px] font-mono break-all text-muted-foreground">occ={occQuery}</p>}
                </div>

                <div className="flex gap-4 items-start">
                    <div className="w-72 shrink-0 max-h-[78vh] overflow-auto pr-1">
                        <PlpFacetFilters
                            query={sentQuery}
                            facets={facets}
                            onPick={solrQuery => void run(solrQuery)}
                        />
                    </div>
                    <div className="flex-1 min-w-0 space-y-3">
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span>{busy ? 'Loading…' : `${total} products`}</span>
                            <div className="flex gap-2">
                                <button disabled={busy || page <= 0} onClick={() => void run(sentQuery, page - 1)} className="px-2 py-1 border rounded disabled:opacity-40">Prev</button>
                                <span>page {page + 1}/{Math.max(totalPages, 1)}</span>
                                <button disabled={busy || page + 1 >= totalPages} onClick={() => void run(sentQuery, page + 1)} className="px-2 py-1 border rounded disabled:opacity-40">Next</button>
                            </div>
                        </div>
                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                            {products.map(product => (
                                <ProductCard key={product.code} product={product} onOpen={openPdp} />
                            ))}
                        </div>
                        {!busy && products.length === 0 && (
                            <p className="text-xs text-muted-foreground">No products for this query.</p>
                        )}
                    </div>
                </div>
            </div>
        </CommerceFrame>
    );
};
