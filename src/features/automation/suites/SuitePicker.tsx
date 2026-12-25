import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import type { HubSuite } from './suiteApi';

const action = 'rounded border p-1.5 disabled:opacity-30';

export function SuitePicker({ suites, selected, onChange, onFocus, renderSteps }: {
    suites: HubSuite[];
    selected: string[];
    onChange: (codes: string[]) => void;
    onFocus: (code: string) => void;
    renderSteps: (code: string) => ReactNode;
}) {
    const [search, setSearch] = useState('');
    const [expanded, setExpanded] = useState(true);
    const [library, setLibrary] = useState<'journeys' | 'requirements'>('journeys');
    const active = suites.filter(suite => suite.active !== false && suite.stepCount !== 0);
    const byCode = new Map(active.map(suite => [suite.suiteCode, suite]));
    const aliases = new Map<string, HubSuite[]>();
    for (const suite of active) {
        if (!suite.duplicateOf || !byCode.has(suite.duplicateOf)) continue;
        const entries = aliases.get(suite.duplicateOf) ?? [];
        entries.push(suite);
        aliases.set(suite.duplicateOf, entries);
    }
    const query = search.trim().toLowerCase();
    const matches = (suite: HubSuite) => `${suite.suiteName} ${suite.suiteCode}`.toLowerCase().includes(query);
    const groups = new Map<string, HubSuite[]>();
    for (const suite of active) {
        if (suite.duplicateOf && byCode.has(suite.duplicateOf)) continue;
        if (!matches(suite) && !aliases.get(suite.suiteCode)?.some(matches)) continue;
        const promotionCase = suite.suiteCode.startsWith('ISCCR-');
        const bcrsCase = suite.suiteCode.startsWith('BCRS-') || /^[A-G]\d-/.test(suite.suiteCode)
            || /^CAG-(PLP|PDP|CART)-SMOKE$/.test(suite.suiteCode);
        const wallet = suite.suiteCode.startsWith('VOUCHER-WALLET-');
        const isRequirement = promotionCase || bcrsCase || wallet;
        if (isRequirement !== (library === 'requirements')) continue;
        const group = wallet ? 'Voucher Wallet' : promotionCase ? 'Promotion approval requirements'
            : bcrsCase ? 'BCRS requirements'
            : suite.suiteCode.startsWith('JOURNEY-') ? 'Business journeys'
            : 'Other suites';
        const entries = groups.get(group) ?? [];
        entries.push(suite);
        groups.set(group, entries);
    }
    const move = (index: number, target: number) => {
        const next = [...selected];
        [next[index], next[target]] = [next[target], next[index]];
        onChange(next);
    };

    return (
        <section className="space-y-3" aria-label="Suite selection">
            <details className="rounded-lg border p-3" open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
                <summary className="cursor-pointer text-sm font-medium">Choose suites · {selected.length} selected</summary>
                <div className="mt-3 flex flex-wrap gap-2" aria-label="Suite library">
                    <button type="button" aria-pressed={library === 'journeys'}
                        className="rounded-md border px-3 py-1 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                        onClick={() => setLibrary('journeys')}>Business journeys</button>
                    <button type="button" aria-pressed={library === 'requirements'}
                        className="rounded-md border px-3 py-1 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                        onClick={() => setLibrary('requirements')}>Requirement regressions</button>
                </div>
                <input aria-label="Filter suites" placeholder="Search suites or scenario codes" value={search}
                    onChange={event => setSearch(event.target.value)} className="mt-3 w-full rounded-lg border bg-background p-2 text-sm" />
                <div className="mt-2 max-h-60 space-y-3 overflow-y-auto">
                    {groups.size === 0 && <p className="p-2 text-sm text-muted-foreground">No matching runnable suites.</p>}
                    {[...groups.entries()].map(([group, items]) => (
                        <section key={group} aria-label={group}>
                            <h3 className="px-2 pb-1 text-xs font-semibold text-muted-foreground">{group}</h3>
                            {items.map(suite => {
                                const code = suite.suiteCode;
                                const duplicates = aliases.get(code) ?? [];
                                const included = selected.includes(code);
                                return <div key={code} className="px-2 py-1.5">
                                    <label className="flex items-center gap-2 text-sm">
                                        <input type="checkbox" checked={included}
                                            onChange={event => onChange(event.target.checked ? [...selected, code] : selected.filter(value => value !== code))} />
                                        {suite.suiteName} <span className="text-xs text-muted-foreground">({code})</span>
                                    </label>
                                    {duplicates.length > 0 && (
                                        <details className="ml-5 mt-1 text-xs text-muted-foreground">
                                            <summary className="cursor-pointer">Also listed as {duplicates.map(item => item.suiteCode).join(', ')}</summary>
                                            <ul className="mt-1 space-y-1">
                                                {duplicates.map(item => <li key={item.suiteCode}>
                                                    <button type="button" className="underline" onClick={() => onFocus(item.suiteCode)}>
                                                        Review {item.suiteName} ({item.suiteCode})
                                                    </button>
                                                </li>)}
                                            </ul>
                                        </details>
                                    )}
                                </div>;
                            })}
                        </section>
                    ))}
                </div>
            </details>
            {selected.length > 0 && <ol className="space-y-1" aria-label="Suite execution order">
                {selected.map((code, index) => (
                    <li key={code} className="rounded-lg border p-2 text-sm">
                        <div className="flex items-center gap-2">
                        <button type="button" onClick={() => onFocus(code)} className="mr-auto min-w-0 text-left hover:underline">
                            {index + 1}. {byCode.get(code)?.suiteName ?? code}
                        </button>
                        <button type="button" className={action} aria-label={`Move ${code} up`} disabled={index === 0}
                            onClick={() => move(index, index - 1)}><ArrowUp className="h-4 w-4" /></button>
                        <button type="button" className={action} aria-label={`Move ${code} down`} disabled={index === selected.length - 1}
                            onClick={() => move(index, index + 1)}><ArrowDown className="h-4 w-4" /></button>
                        <button type="button" className={action} aria-label={`Remove ${code}`}
                            onClick={() => onChange(selected.filter(value => value !== code))}><X className="h-4 w-4" /></button>
                        </div>
                        {renderSteps(code)}
                    </li>
                ))}
            </ol>}
        </section>
    );
}
