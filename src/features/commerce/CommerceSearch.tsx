import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from '../../components/ui/Toast';
import { useCommerceSession } from './CommerceSessionBar';
import { CommerceFrame, ShopperModeToggle } from './CommerceFrame';
import { PlpFacetFilters } from './PlpFacetFilters';
import { StorefrontSuggestions } from './StorefrontSuggestions';
import {
    COMMERCE_PRODUCT_KEY,
    categoryFacetValues,
    OccFields,
    ProductHit,
    SearchFacet,
    ShopperMode,
    asFacets,
    asProducts,
    commerceSearch,
    defaultSearchQuery,
    loadOccFields,
    loadShopperMode,
    parseCommerceError,
    parseSolrQuery,
    productImage,
    productRanking,
    productSequence,
    searchPage,
    selectedFacetValues,
    serializeSolrQuery,
    toggleCategoryFacet,
    withFacetValues
} from './commerceApi';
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
    const { session } = hook;
    const navigate = useNavigate();
    const [mode, setMode] = useState<ShopperMode>(loadShopperMode);
    const [params, setParams] = useSearchParams();
    const searchTerm = params.get('q') || '';
    const category = params.get('category') || '';
    const brand = params.get('brand') || '';
    const brandName = params.get('brandName') || brand;
    const specialBrand = params.get('specialBrand') || '';
    const seller = params.get('seller') || '';
    const promotion = params.get('promotion') || '';
    const fragrance = params.get('fragrance') === 'true';
    const bestSellers = params.get('bestSellers') === 'true';
    const oddEnabled = import.meta.env.VITE_STOREFRONT_ODD_ENABLED !== 'false';
    const listingTitle = params.get('listingName') || brandName || params.get('categoryName')
        || (bestSellers ? 'Best sellers' : fragrance ? 'Fragrance results' : searchTerm ? `Products for “${searchTerm}”` : 'Products');
    const [term, setTerm] = useState(searchTerm);
    const [searchFocused, setSearchFocused] = useState(false);
    const [rawQuery, setRawQuery] = useState('');
    const [sentQuery, setSentQuery] = useState(defaultSearchQuery(loadShopperMode()));
    const [page, setPage] = useState(0);
    const [products, setProducts] = useState<ProductHit[]>([]);
    const [facets, setFacets] = useState<SearchFacet[]>([]);
    const [sorts, setSorts] = useState<Array<{ code: string; name?: string; selected?: boolean }>>([]);
    const [failed, setFailed] = useState(false);
    const [total, setTotal] = useState(0);
    const [totalPages, setTotalPages] = useState(0);
    const [busy, setBusy] = useState(false);
    const [fields, setFields] = useState<OccFields>(loadOccFields);
    const [langTick, setLangTick] = useState(0);
    const [occQuery, setOccQuery] = useState('');
    const requestSeq = useRef(0);

    const listingQuery = (query: string) => {
        const collection = 'cagCollectionPoint';
        const allowed = (value: string) => oddEnabled || value !== 'HOMEDELIVERYNONTRAVELLER/ODD';
        const selected = selectedFacetValues(query, collection).filter(allowed);
        const defaults = [
            ...(mode === 'nonTraveller' ? ['HOMEDELIVERYNONTRAVELLER'] : []),
            ...selectedFacetValues(defaultSearchQuery(mode), collection)
        ].filter(allowed);
        let result = withFacetValues(query, collection, selected.length ? selected : defaults);
        if (category && !categoryFacetValues(result).length) {
            result = toggleCategoryFacet(result, category);
        }
        const context = [
            ['cagBrand', brand ? `/${brand.replace(/^\/+/, '')}` : ''],
            ['cagSpecialBrand', specialBrand],
            ['seller', seller],
            ['cagPromotionCode', promotion],
            ['best-sellers', bestSellers ? 'true' : '']
        ];
        for (const [key, value] of context) {
            if (value) {
                result = withFacetValues(result, key, [...selectedFacetValues(result, key), value]);
            }
        }
        return result;
    };

    const keywordQuery = (text: string) => listingQuery(serializeSolrQuery({ text, sort: '', terms: [] }));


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
        setFailed(false);
        setSentQuery(query);
        setPage(currentPage);
        try {
            const result = await commerceSearch(session, query, currentPage || null, null, occFields, { brandSite: Boolean(brand), fragrance });
            if (seq !== requestSeq.current) {
                return;
            }
            const pageData = searchPage(result);
            const hits = asProducts(pageData);
            setProducts(hits);
            setFacets(asFacets(pageData));
            setSorts(Array.isArray(pageData.sorts) ? pageData.sorts : []);
            const pagination = (pageData.pagination || {}) as { totalResults?: number; totalPages?: number };
            setTotal(pagination.totalResults || hits.length);
            setTotalPages(pagination.totalPages || 1);
            const current = pageData.currentQuery as { query?: { value?: string } } | undefined;
            setOccQuery(current?.query?.value || query);
        } catch (error) {
            if (seq !== requestSeq.current) {
                return;
            }
            setProducts([]);
            setFacets([]);
            setSorts([]);
            setTotal(0);
            setTotalPages(0);
            setOccQuery('');
            setFailed(true);
            toast.error('Search failed', parseCommerceError(error));
        } finally {
            if (seq === requestSeq.current) {
                setBusy(false);
            }
        }
    };

    useEffect(() => {
        setTerm(searchTerm);
    }, [searchTerm, category]);

    useEffect(() => {
        if (!session?.token) {
            requestSeq.current++;
            setBusy(false);
            setProducts([]);
            setFacets([]);
            setSorts([]);
            setTotal(0);
            setTotalPages(0);
            setOccQuery('');
            setFailed(false);
            return;
        }
        const base = keywordQuery(searchTerm);
        void run(base, 0, fields);
    }, [session?.token, mode, fields, langTick, searchTerm, category, brand, specialBrand, seller, promotion, fragrance, bestSellers, oddEnabled]);

    const searchEnabled = Boolean(session?.token);

    const switchMode = (next: ShopperMode) => {
        setMode(next);
        setRawQuery('');
    };

    const submitSearch = () => {
        setSearchFocused(false);
        const next = term.trim();
        if (next === searchTerm) {
            void run(keywordQuery(next));
            return;
        }
        const nextParams = new URLSearchParams(params);
        if (next) {
            nextParams.set('q', next);
        } else {
            nextParams.delete('q');
        }
        setParams(nextParams);
    };

    const openPdp = (code: string) => {
        localStorage.setItem(COMMERCE_PRODUCT_KEY, code);
        const pdp = new URLSearchParams({ code });
        for (const [facet, key] of [
            ['cagCollectionPoint', 'p_collection'],
            ['seller', 'p_seller'],
            ['Colour_Family', 'p_color']
        ]) {
            const values = selectedFacetValues(sentQuery, facet);
            if (values.length) {
                pdp.set(key, values.join(','));
            }
        }
        navigate(`/commerce/pdp?${pdp}`);
    };

    return (
        <CommerceFrame hook={hook} title={listingTitle} requireLogin={false}>
            <div className="space-y-4">
                <ShopperModeToggle value={mode} onChange={next => { if (next !== 'shopTogether') switchMode(next); }} />

                <div className="border rounded-xl bg-card p-4 space-y-3">
                    <div className="space-y-2" onFocus={() => setSearchFocused(true)} onBlur={event => {
                        if (!event.currentTarget.contains(event.relatedTarget)) {
                            setSearchFocused(false);
                        }
                    }}>
                        <div className="flex gap-2">
                            <input
                                aria-label="Search products"
                                value={term}
                                onChange={e => setTerm(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter' && searchEnabled) submitSearch(); }}
                                className="flex-1 p-2 text-xs border rounded-lg font-mono"
                                placeholder="mp00122190 or keyword"
                            />
                            <button
                                disabled={busy || !searchEnabled}
                                onClick={submitSearch}
                                className="px-3 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg disabled:opacity-50"
                            >
                                Search
                            </button>
                        </div>
                        <StorefrontSuggestions session={session} input={term} mode={mode} active={searchFocused} />
                    </div>
                    <details className="space-y-2 text-xs">
                        <summary className="cursor-pointer text-muted-foreground">OCC request details</summary>
                        <div className="flex gap-2">
                            <input
                                aria-label="Raw OCC query"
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
                    </details>
                </div>

                <div className="flex flex-col gap-4 items-stretch lg:flex-row lg:items-start">
                    <div className="lg:w-64 shrink-0 max-h-[78vh] overflow-auto pr-1">
                        <PlpFacetFilters
                            query={sentQuery}
                            facets={facets}
                            onPick={solrQuery => void run(listingQuery(solrQuery))}
                        />
                    </div>
                    <div className="flex-1 min-w-0 space-y-3">
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span>{busy ? 'Loading…' : `${total} products`}</span>
                            <div className="flex flex-wrap items-center gap-2">
                                {sorts.length > 0 && (
                                    <select
                                        aria-label="Sort products"
                                        disabled={busy}
                                        value={parseSolrQuery(sentQuery).sort || sorts.find(option => option.selected)?.code || ''}
                                        onChange={event => void run(serializeSolrQuery({ ...parseSolrQuery(sentQuery), sort: event.target.value }))}
                                        className="rounded border bg-background px-2 py-1"
                                    >
                                        <option value="">Sort by</option>
                                        {sorts.map(option => <option key={option.code} value={option.code}>{option.name || option.code}</option>)}
                                    </select>
                                )}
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
                        {!busy && !searchEnabled && <p className="text-sm text-muted-foreground">A commerce session is required to browse products.</p>}
                        {!busy && searchEnabled && failed && (
                            <button type="button" className="text-sm text-primary underline" onClick={() => void run(sentQuery, page)}>
                                Could not load products. Retry
                            </button>
                        )}
                        {!busy && searchEnabled && !failed && products.length === 0 && (
                            <p className="text-sm text-muted-foreground">No products for this query.</p>
                        )}
                    </div>
                </div>
            </div>
        </CommerceFrame>
    );
};
