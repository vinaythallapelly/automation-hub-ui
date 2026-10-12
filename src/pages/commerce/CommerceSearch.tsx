import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { useCommerceSession } from './CommerceSessionBar';
import { CommerceFrame, ShopperModeToggle } from './CommerceFrame';
import {
    COMMERCE_PRODUCT_KEY,
    FacetValue,
    OccFields,
    ProductHit,
    SearchFacet,
    ShopperMode,
    appendFacet,
    asFacets,
    asProducts,
    commerceSearch,
    defaultSearchQuery,
    facetQueryValue,
    isCategoryFacetSelected,
    loadOccFields,
    loadShopperMode,
    parseCommerceError,
    productImage,
    productRanking,
    productSequence,
    searchPage,
    termSearchQuery,
    toggleCategoryFacet
} from '../../api/commerceApi';
import { HUB_FIELDS_CHANGED_EVENT, HUB_LANG_CHANGED_EVENT } from '../../lib/hubEnv';
import { RankingPill, TopSequenceBadge } from './ProductRankMarks';

function categoryTreeSelected(value: FacetValue, query: string): boolean {
    if (isCategoryFacetSelected(query, value.code)) {
        return true;
    }
    return (value.facetValueData || []).some(child => categoryTreeSelected(child, query));
}

function FacetNode({
    facetCode,
    value,
    query,
    onPick,
    depth
}: {
    facetCode: string;
    value: FacetValue;
    query: string;
    onPick: (solrQuery: string) => void;
    depth: number;
}) {
    const children = value.facetValueData || [];
    const isCategory = facetCode === 'cagCategory';
    const selected = isCategory
        ? isCategoryFacetSelected(query, value.code)
        : Boolean(value.selected) || query.includes(`:${facetCode}:${value.code}`);
    const nextQuery = isCategory
        ? toggleCategoryFacet(query, value.code)
        : (facetQueryValue(value) || appendFacet(query, facetCode, value.code));
    const canCollapse = children.length > 0 && (isCategory ? depth <= 1 : true);
    const [open, setOpen] = useState(() => (isCategory ? categoryTreeSelected(value, query) : depth === 0));

    useEffect(() => {
        if (isCategory && categoryTreeSelected(value, query)) {
            setOpen(true);
        }
    }, [isCategory, query, value]);

    return (
        <li>
            <div className="flex items-start gap-1 py-0.5">
                {canCollapse ? (
                    <button
                        type="button"
                        onClick={() => setOpen(current => !current)}
                        className="mt-0.5 p-0.5 text-muted-foreground hover:text-foreground"
                        aria-label={open ? 'Collapse' : 'Expand'}
                    >
                        {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                    </button>
                ) : (
                    <span className="w-4 shrink-0" />
                )}
                <label className="flex items-start gap-1.5 min-w-0 cursor-pointer text-[11px] leading-4">
                    <input
                        type="checkbox"
                        className="mt-0.5 h-3 w-3 shrink-0"
                        checked={selected}
                        onChange={() => onPick(nextQuery)}
                    />
                    <span className="min-w-0">
                        <span className={selected ? 'font-semibold text-foreground' : 'text-foreground'}>
                            {value.name || value.code}
                        </span>
                        <span className="text-muted-foreground"> ({value.count ?? 0})</span>
                    </span>
                </label>
            </div>
            {children.length > 0 && (canCollapse ? open : true) && (
                <ul className="ml-3 pl-2 border-l space-y-0.5">
                    {children.map(child => (
                        <FacetNode
                            key={`${facetCode}:${child.code}`}
                            facetCode={facetCode}
                            value={child}
                            query={query}
                            onPick={onPick}
                            depth={depth + 1}
                        />
                    ))}
                </ul>
            )}
        </li>
    );
}

function FacetTree({
    facetCode,
    values,
    query,
    onPick
}: {
    facetCode: string;
    values: SearchFacet['values'];
    query: string;
    onPick: (solrQuery: string) => void;
}) {
    if (!values?.length) {
        return null;
    }
    return (
        <ul className="space-y-0.5">
            {values.map(value => (
                <FacetNode
                    key={`${facetCode}:${value.code}`}
                    facetCode={facetCode}
                    value={value}
                    query={query}
                    onPick={onPick}
                    depth={0}
                />
            ))}
        </ul>
    );
}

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
    };

    const openPdp = (code: string) => {
        localStorage.setItem(COMMERCE_PRODUCT_KEY, code);
        navigate(`/commerce/pdp?code=${encodeURIComponent(code)}`);
    };

    return (
        <CommerceFrame hook={hook} title="Search" subtitle="OCC products/search. Same query as Postman curl. Login first, or continue as guest from Login." requireLogin={false}>
            <div className="space-y-4">
                <ShopperModeToggle value={mode} onChange={switchMode} />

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
                            placeholder="::cagCollectionPoint:HOMEDELIVERYTRAVELLER:cagCollectionPoint:ARRIVAL:cagCollectionPoint:DEPARTURE"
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
                    <aside className="w-64 shrink-0 max-h-[70vh] overflow-auto border rounded-xl bg-card p-3 space-y-3">
                        <h3 className="text-[10px] font-bold uppercase text-muted-foreground">Filters</h3>
                        {facets.length === 0 && <p className="text-[11px] text-muted-foreground">Filters load with search results.</p>}
                        {facets.map(facet => (
                            <details key={facet.code} open={['cagCategory', 'cagCollectionPoint', 'cagPromotionExclusive'].includes(facet.code)}>
                                <summary className="text-xs font-semibold cursor-pointer">{facet.name || facet.code}</summary>
                                <div className="mt-1 max-h-56 overflow-auto">
                                    <FacetTree
                                        facetCode={facet.code}
                                        values={(facet.values || []).slice(0, facet.code === 'cagBrandCategory' ? 40 : 80)}
                                        query={sentQuery}
                                        onPick={solrQuery => void run(solrQuery)}
                                    />
                                </div>
                            </details>
                        ))}
                    </aside>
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
