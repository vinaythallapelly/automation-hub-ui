import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { commerceCatalogBrands, commerceCatalogCategories, loadShopperMode, type CatalogCategory } from './commerceApi';
import { useCommerceSession } from './CommerceSessionBar';
import { StorefrontSuggestions } from './StorefrontSuggestions';
import { readHubCommerceLang } from '../../lib/hubEnv';

function CategoryLinks({ categories, parent = '' }: { categories: CatalogCategory[]; parent?: string }) {
    return (
        <ul className="space-y-1">
            {categories.map(category => {
                const path = `${parent}/${category.id}`;
                const name = category.name || category.id;
                return (
                    <li key={path}>
                        <Link className="block rounded-lg px-3 py-2 hover:bg-muted"
                            to={`/commerce/search?${new URLSearchParams({ category: path, categoryName: name })}`}>
                            {name}
                        </Link>
                        {Boolean(category.subcategories?.length) && (
                            <details className="ml-3 px-2 text-sm text-muted-foreground">
                                <summary className="cursor-pointer px-1 py-1">Subcategories</summary>
                                <CategoryLinks categories={category.subcategories || []} parent={path} />
                            </details>
                        )}
                    </li>
                );
            })}
        </ul>
    );
}

export function CommerceHome() {
    const [search, setSearch] = useState('');
    const [searchFocused, setSearchFocused] = useState(false);
    const [showBrands, setShowBrands] = useState(false);
    const [brandFilter, setBrandFilter] = useState('');
    const { session } = useCommerceSession();
    const catalogKey = [session?.env, session?.channel, readHubCommerceLang()];
    const categories = useQuery({
        queryKey: ['storefront-categories', ...catalogKey],
        queryFn: () => commerceCatalogCategories(session!),
        enabled: Boolean(session),
        retry: false
    });
    const brands = useQuery({
        queryKey: ['storefront-brands', ...catalogKey],
        queryFn: () => commerceCatalogBrands(session!),
        enabled: Boolean(session && showBrands),
        retry: false
    });
    const brandResults = (brands.data?.brandList || []).flatMap(group => group.brands || []).filter(brand =>
        !brand.staffExclusive && (brand.name || brand.id).toLowerCase().includes(brandFilter.trim().toLowerCase())
    );
    const navigate = useNavigate();

    const submitSearch = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const term = search.trim();
        navigate(term ? `/commerce/search?${new URLSearchParams({ q: term })}` : '/commerce/search');
    };

    return (
        <div className="mx-auto max-w-6xl space-y-8">
            <section className="rounded-2xl border bg-slate-950 px-6 py-12 text-white sm:px-12 sm:py-16">
                <h2 className="text-4xl font-semibold tracking-tight sm:text-5xl">Shop iShopChangi</h2>
                <div onFocus={() => setSearchFocused(true)} onBlur={event => {
                    if (!event.currentTarget.contains(event.relatedTarget)) {
                        setSearchFocused(false);
                    }
                }}>
                <form onSubmit={submitSearch} role="search" className="mt-7 flex max-w-xl flex-wrap gap-2">
                    <label htmlFor="storefront-search" className="sr-only">Search products</label>
                    <input
                        id="storefront-search"
                        type="search"
                        value={search}
                        onChange={event => setSearch(event.target.value)}
                        placeholder="Search products"
                        className="min-w-44 flex-1 rounded-lg border border-slate-600 bg-slate-900 px-4 py-3 text-sm"
                    />
                    <button type="submit" className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-3 text-sm font-semibold text-slate-950">
                        <Search size={16} /> Search
                    </button>
                </form>
                <div className="mt-2 max-w-xl">
                    <StorefrontSuggestions session={session} input={search} mode={loadShopperMode()} active={searchFocused} />
                </div>
                </div>
                <nav aria-label="Shop collections" className="mt-5 flex flex-wrap gap-x-6 gap-y-3 text-sm underline underline-offset-4">
                    <Link to="/commerce/search" className="inline-flex items-center gap-2">
                        Browse all products <ArrowRight size={15} />
                    </Link>
                    <Link to="/commerce/search?bestSellers=true">Best sellers</Link>
                    <Link to="/commerce/deals">Deals</Link>
                </nav>
            </section>

            <section aria-labelledby="storefront-categories">
                <h3 id="storefront-categories" className="mb-3 text-xl font-semibold">Shop by category</h3>
                <div className="rounded-xl border bg-card p-3">
                    {!session && <p className="p-3 text-sm text-muted-foreground">Waiting for the commerce session.</p>}
                    {categories.isFetching && <p className="p-3 text-sm text-muted-foreground">Loading categories…</p>}
                    {categories.isError && <button type="button" className="p-3 underline" onClick={() => void categories.refetch()}>Could not load categories. Retry</button>}
                    {categories.data && <CategoryLinks categories={categories.data.subcategories || []} />}
                </div>
            </section>
            <section aria-labelledby="storefront-brands" className="space-y-3">
                <h3 id="storefront-brands" className="text-xl font-semibold">Shop by brand</h3>
                <button type="button" aria-expanded={showBrands} onClick={() => setShowBrands(open => !open)}
                    className="rounded-lg border px-4 py-2 text-sm font-semibold">
                    {showBrands ? 'Hide brands' : 'Browse brands'}
                </button>
                {showBrands && (
                    <div className="space-y-3 rounded-xl border bg-card p-4">
                        {!session && <p className="text-sm text-muted-foreground">Waiting for the commerce session.</p>}
                        {brands.isFetching && <p className="text-sm text-muted-foreground">Loading brands…</p>}
                        {brands.isError && <button type="button" className="underline" onClick={() => void brands.refetch()}>Could not load brands. Retry</button>}
                        {brands.data && (
                            <>
                                <input type="search" aria-label="Filter brands" placeholder="Filter brands" value={brandFilter}
                                    onChange={event => setBrandFilter(event.target.value)} className="w-full rounded-lg border bg-background px-3 py-2 text-sm" />
                                {brandResults.length === 0 && <p className="text-sm text-muted-foreground">No matching brands.</p>}
                                <ul className="grid max-h-80 gap-1 overflow-auto sm:grid-cols-2 lg:grid-cols-3">
                                    {brandResults.map((brand, index) => (
                                        <li key={`${brand.id}:${index}`}>
                                            <Link className="block rounded px-3 py-2 text-sm hover:bg-muted"
                                                to={`/commerce/search?${new URLSearchParams({ brand: brand.id, brandName: brand.name || brand.id })}`}>
                                                {brand.name || brand.id}
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </>
                        )}
                    </div>
                )}
            </section>
        </div>
    );
}
