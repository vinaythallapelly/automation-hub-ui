import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { commerceSearchSuggestions, type CommerceSession, type ShopperMode } from './commerceApi';

export function StorefrontSuggestions({ session, input, mode, active }: {
    session: CommerceSession | null;
    input: string;
    mode: ShopperMode;
    active: boolean;
}) {
    const term = input.trim();
    const [query, setQuery] = useState('');
    useEffect(() => {
        const timer = window.setTimeout(() => setQuery(term), 300);
        return () => window.clearTimeout(timer);
    }, [term]);

    const ready = term === query && (query.length === 0 || query.length >= 3);
    const result = useQuery({
        queryKey: ['storefront-suggestions', session?.env, session?.channel, mode, query],
        queryFn: () => commerceSearchSuggestions(session!, query, mode),
        enabled: Boolean(session && active && ready),
        retry: false
    });
    const data = active && ready ? result.data : undefined;
    const links = new Map<string, string>();
    for (const item of data?.keywords || []) {
        const keyword = item.keyword?.trim();
        if (keyword) {
            links.set(`/commerce/search?${new URLSearchParams({ q: keyword })}`, keyword);
        }
    }
    for (const group of data?.suggestions || []) {
        for (const item of group.suggestedCategories || []) {
            const path = item.url?.match(/^\/(?!\/)[^?#]*$/)?.[0];
            if (path && item.name && !item.staffExclusive) {
                links.set(`/commerce/search?${new URLSearchParams({ category: path, categoryName: item.name })}`, item.name);
            }
        }
        for (const item of group.suggestedBrands || []) {
            if (item.code && item.name && !item.staffExclusive) {
                links.set(`/commerce/search?${new URLSearchParams({ brand: item.code, brandName: item.name })}`, item.name);
            }
        }
        for (const item of group.suggestedProducts || []) {
            if (item.code && item.name && !item.staffExclusive) {
                links.set(`/commerce/pdp?${new URLSearchParams({ code: item.code })}`, item.name);
            }
        }
    }
    if (!links.size) {
        return null;
    }
    return (
        <ul aria-label={query ? 'Search suggestions' : 'Trending searches'} className="max-h-64 overflow-auto rounded-lg border bg-card p-1 text-card-foreground">
            {[...links.entries()].map(([path, name]) => (
                <li key={path}><Link to={path} className="block rounded px-3 py-2 text-sm hover:bg-muted">{name}</Link></li>
            ))}
        </ul>
    );
}
