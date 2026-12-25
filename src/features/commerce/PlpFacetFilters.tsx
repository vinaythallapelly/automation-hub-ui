import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import {
    FacetValue,
    SearchFacet,
    appendFacet,
    clearPlpFacets,
    facetTitle,
    facetValueCodes,
    isCategoryFacetSelected,
    liveFacets,
    plpFacetWidget,
    selectedFacetValues,
    toggleCategoryFacet,
    withFacetValues,
    withPriceRange
} from './commerceApi';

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
        : value.code.split(',').every(code => selectedFacetValues(query, facetCode).includes(code.trim()));
    const nextQuery = isCategory
        ? toggleCategoryFacet(query, value.code)
        : appendFacet(query, facetCode, value.code);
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
                        className="mt-0.5 h-3 w-3 shrink-0 rounded"
                        checked={selected}
                        onChange={() => onPick(nextQuery)}
                    />
                    <span className="min-w-0">
                        <span className={selected ? 'font-semibold text-foreground' : 'text-foreground'}>
                            {value.name || value.code}
                        </span>
                        {value.count != null && <span className="text-muted-foreground"> ({value.count})</span>}
                    </span>
                </label>
            </div>
            {children.length > 0 && (canCollapse ? open : true) && (
                <ul className="ml-4 space-y-0.5">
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

function FacetValueList({
    facet,
    query,
    onPick,
    filter
}: {
    facet: SearchFacet;
    query: string;
    onPick: (solrQuery: string) => void;
    filter?: string;
}) {
    const needle = (filter || '').trim().toLowerCase();
    const values = (facet.values || []).filter(value => {
        if (!needle) {
            return true;
        }
        return `${value.name || ''} ${value.code || ''}`.toLowerCase().includes(needle);
    });
    if (!values.length) {
        return <p className="text-[11px] text-muted-foreground px-1 py-2">No matching values.</p>;
    }
    return (
        <ul className="space-y-0.5">
            {values.map(value => (
                <FacetNode
                    key={`${facet.code}:${value.code}`}
                    facetCode={facet.code}
                    value={value}
                    query={query}
                    onPick={onPick}
                    depth={0}
                />
            ))}
        </ul>
    );
}

function Accordion({
    title,
    open,
    onToggle,
    children
}: {
    title: string;
    open: boolean;
    onToggle: () => void;
    children: React.ReactNode;
}) {
    return (
        <div className="rounded-2xl border bg-card">
            <button type="button" onClick={onToggle} className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium">
                <span>{title}</span>
                <span className="text-lg leading-none text-muted-foreground">{open ? '−' : '+'}</span>
            </button>
            {open && <div className="px-4 pb-3 max-h-64 overflow-auto">{children}</div>}
        </div>
    );
}

function PriceFacet({
    facet,
    query,
    onPick
}: {
    facet: SearchFacet;
    query: string;
    onPick: (solrQuery: string) => void;
}) {
    const selected = selectedFacetValues(query, facet.code)[0] || '';
    const parsed = selected.match(/^(-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)$/)
        || selected.match(/\[?\s*(\d+(?:\.\d+)?)\s+TO\s+(\d+(?:\.\d+)?)\s*\]?/i);
    const unit = facet.code === 'price' ? ' S$' : '';
    const [min, setMin] = useState(parsed?.[1] || '0');
    const [max, setMax] = useState(parsed?.[2] || '10000');
    useEffect(() => {
        setMin(parsed?.[1] || '0');
        setMax(parsed?.[2] || '10000');
    }, [selected]);
    return (
        <div className="space-y-3">
            <div className="flex items-end gap-2">
                <label className="flex-1 space-y-1">
                    <span className="text-[10px] text-muted-foreground">Min{unit}</span>
                    <input value={min} onChange={e => setMin(e.target.value.replace(/[^\d.-]/g, ''))} className="w-full p-2 text-xs border rounded-lg" />
                </label>
                <span className="text-[10px] text-muted-foreground pb-2">to</span>
                <label className="flex-1 space-y-1">
                    <span className="text-[10px] text-muted-foreground">Max{unit}</span>
                    <input value={max} onChange={e => setMax(e.target.value.replace(/[^\d.-]/g, ''))} className="w-full p-2 text-xs border rounded-lg" />
                </label>
            </div>
            <button
                type="button"
                onClick={() => onPick(withPriceRange(query, facet.code, Number(min) || 0, Number(max) || 0))}
                className="w-full px-3 py-2 bg-primary text-primary-foreground text-[11px] font-bold rounded-lg"
            >
                Apply range
            </button>
            <FacetValueList facet={facet} query={query} onPick={onPick} />
        </div>
    );
}

function CollectionMethodModal({
    facet,
    query,
    onClose,
    onApply
}: {
    facet: SearchFacet;
    query: string;
    onClose: () => void;
    onApply: (solrQuery: string) => void;
}) {
    const live = facetValueCodes(facet);
    const [picked, setPicked] = useState<string[]>(() => {
        const selected = selectedFacetValues(query, facet.code).filter(code => live.includes(code));
        return selected.length ? selected : live;
    });

    return (
        <div className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4">
            <div className="bg-card rounded-2xl p-5 w-full max-w-sm space-y-4">
                <div className="flex justify-between items-center">
                    <h4 className="text-sm font-bold">{facetTitle(facet)}</h4>
                    <button type="button" onClick={onClose} className="text-xs">✕</button>
                </div>
                <div className="space-y-3">
                    {(facet.values || []).map(value => (
                        <label key={value.code} className="flex items-start gap-2 text-sm">
                            <input
                                type="checkbox"
                                className="mt-0.5 h-4 w-4 rounded accent-primary"
                                checked={picked.includes(value.code)}
                                onChange={() => setPicked(current => (
                                    current.includes(value.code)
                                        ? current.filter(item => item !== value.code)
                                        : [...current, value.code]
                                ))}
                            />
                            <span>
                                {value.name || value.code}
                                {value.count != null ? <span className="text-muted-foreground"> ({value.count})</span> : null}
                            </span>
                        </label>
                    ))}
                </div>
                <div className="flex gap-2 pt-2">
                    <button type="button" onClick={() => setPicked([])} className="flex-1 px-3 py-2 border border-primary text-primary text-xs font-bold rounded-full">
                        Clear all
                    </button>
                    <button
                        type="button"
                        onClick={() => onApply(withFacetValues(query, facet.code, picked))}
                        className="flex-1 px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-full"
                    >
                        View results
                    </button>
                </div>
            </div>
        </div>
    );
}

function ChipMenu({
    facet,
    query,
    onPick
}: {
    facet: SearchFacet;
    query: string;
    onPick: (solrQuery: string) => void;
}) {
    const [open, setOpen] = useState(false);
    const selected = selectedFacetValues(query, facet.code).length;
    return (
        <div className="relative">
            <button
                type="button"
                onClick={() => setOpen(current => !current)}
                className={`px-3 py-1.5 text-xs rounded-full border ${selected || open ? 'border-primary bg-primary/10 text-primary font-semibold' : 'bg-card'}`}
            >
                {facetTitle(facet)}{selected ? ` (${selected})` : ''} ▾
            </button>
            {open && (
                <div className="absolute z-20 mt-2 w-64 max-h-72 overflow-auto rounded-2xl border bg-card p-3 shadow-sm">
                    <FacetValueList facet={facet} query={query} onPick={onPick} />
                </div>
            )}
        </div>
    );
}

export function PlpFacetFilters({
    query,
    facets,
    onPick
}: {
    query: string;
    facets: SearchFacet[];
    onPick: (solrQuery: string) => void;
}) {
    const rows = liveFacets(facets);
    const [openCodes, setOpenCodes] = useState<Record<string, boolean>>({});
    const [collectionFacet, setCollectionFacet] = useState<SearchFacet | null>(null);
    const [brandQ, setBrandQ] = useState('');
    const chips = rows.filter(facet => {
        const widget = plpFacetWidget(facet);
        return widget === 'collection' || widget === 'chip';
    });
    const sidebar = rows.filter(facet => !chips.includes(facet));

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
                {chips.map(facet => plpFacetWidget(facet) === 'collection' ? (
                    <button
                        key={facet.code}
                        type="button"
                        onClick={() => setCollectionFacet(facet)}
                        className={`px-3 py-1.5 text-xs rounded-full border ${
                            selectedFacetValues(query, facet.code).length
                                ? 'border-primary bg-primary/10 text-primary font-semibold'
                                : 'bg-card'
                        }`}
                    >
                        {facetTitle(facet)}
                        {selectedFacetValues(query, facet.code).length ? ` (${selectedFacetValues(query, facet.code).length})` : ''} ▾
                    </button>
                ) : (
                    <ChipMenu key={facet.code} facet={facet} query={query} onPick={onPick} />
                ))}
            </div>

            <aside className="w-full space-y-2">
                <div className="flex items-center justify-between px-1">
                    <h3 className="text-sm font-semibold">Filter Results</h3>
                    <button type="button" onClick={() => onPick(clearPlpFacets(query))} className="text-xs font-semibold text-primary">
                        Clear All
                    </button>
                </div>
                {rows.length === 0 && <p className="text-[11px] text-muted-foreground px-1">Filters load with search results.</p>}
                {sidebar.map(facet => {
                    const widget = plpFacetWidget(facet);
                    const open = openCodes[facet.code] ?? (widget === 'tree');
                    return (
                        <Accordion
                            key={facet.code}
                            title={facetTitle(facet)}
                            open={open}
                            onToggle={() => setOpenCodes(current => ({ ...current, [facet.code]: !open }))}
                        >
                            {widget === 'price' ? (
                                <PriceFacet facet={facet} query={query} onPick={onPick} />
                            ) : widget === 'search' ? (
                                <div className="space-y-2">
                                    <input
                                        value={brandQ}
                                        onChange={e => setBrandQ(e.target.value)}
                                        className="w-full p-2 text-xs border rounded-lg"
                                        placeholder={`Search ${facetTitle(facet).toLowerCase()}`}
                                    />
                                    <FacetValueList facet={facet} query={query} onPick={onPick} filter={brandQ} />
                                </div>
                            ) : (
                                <FacetValueList facet={facet} query={query} onPick={onPick} />
                            )}
                        </Accordion>
                    );
                })}
            </aside>
            {collectionFacet && (
                <CollectionMethodModal
                    facet={collectionFacet}
                    query={query}
                    onClose={() => setCollectionFacet(null)}
                    onApply={next => {
                        onPick(next);
                        setCollectionFacet(null);
                    }}
                />
            )}
        </div>
    );
}
