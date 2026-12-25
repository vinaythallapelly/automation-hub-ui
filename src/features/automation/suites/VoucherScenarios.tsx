import { useState } from 'react';
import type { SuiteStep } from './suiteApi';

export const voucherSuite = 'VOUCHER-WALLET-REQ8';
export type VoucherOptions = {
    scenarioIds?: string[];
    voucherCodes: Record<string, string>;
    secondProductCode?: string;
    provisionVouchers: boolean;
    voucherThreshold?: number;
};
const field = 'mt-1 block w-full rounded-lg border bg-background p-2 text-sm';
const roles: Record<string, string> = {
    A: 'Regular A · fixed', B: 'Regular B · percentage', C: 'Regular C · fixed',
    CONFLICT: 'Incompatible with A', BIN: 'First BIN', SAME: 'Same BIN as first',
    OTHER: 'Different BIN', MANUAL: 'Manual code', MANUAL_BIN: 'Manual BIN',
    THRESHOLD: 'Eligible at two units only', EXTRA: 'More regular codes, separated by commas',
};

export function VoucherScenarios({ steps, value, onChange }: {
    steps: SuiteStep[]; value: VoucherOptions; onChange: (value: VoucherOptions) => void;
}) {
    const [filter, setFilter] = useState('');
    const cases = steps.map(step => ({
        id: String(step.parameters.scenario), title: String(step.parameters.title),
        group: String(step.parameters.group), operations: step.parameters.operations as string[],
    }));
    const selected = value.scenarioIds ?? cases.map(s => s.id);
    const workers = Math.min(selected.length, 5);
    const visible = cases.filter(s => [s.id, s.title, s.group].join(' ').toLowerCase().includes(filter.trim().toLowerCase()));
    const operations = new Set(cases.filter(s => selected.includes(s.id)).flatMap(s => s.operations));
    if (operations.has('LIMIT') || operations.has('LIMIT_SWAP')) {
        ['A', 'B', 'C', 'EXTRA'].forEach(key => operations.add(key));
        if (operations.has('LIMIT_SWAP')) ['BIN', 'OTHER'].forEach(key => operations.add(key));
    }
    const needed = Object.keys(roles).filter(key => operations.has(key));
    const change = (ids?: string[]) => onChange({ ...value, scenarioIds: ids });
    return (
        <section className="mt-3 space-y-3 border-t pt-3" aria-label="Req 8 scenarios">
            <div className="flex flex-wrap items-center gap-3">
                <strong className="mr-auto">{selected.length} of {cases.length} scenarios selected</strong>
                <button type="button" className="text-primary underline" onClick={() => change()}>Select all</button>
                <button type="button" className="text-primary underline" onClick={() => change([])}>Clear</button>
            </div>
            <p aria-live="polite" className="text-xs text-muted-foreground">
                Up to {workers} different customers in parallel · {selected.length - workers} queued with all sessions available.
                Session 1 also opens SAP Backoffice and HAC. Existing carts are left intact.
            </p>
            <input className={field} type="search" aria-label="Filter voucher scenarios" placeholder="Find by ID, group or scenario"
                value={filter} onChange={e => setFilter(e.target.value)} />
            <div className="max-h-80 space-y-2 overflow-y-auto rounded-lg border p-3">
                {!visible.length && <p>No matching scenarios</p>}
                {[...new Set(visible.map(s => s.group))].map(group => {
                    const rows = visible.filter(s => s.group === group);
                    const ids = rows.map(s => s.id);
                    const checked = ids.every(id => selected.includes(id));
                    return <fieldset key={group} className="space-y-1">
                        <legend className="font-semibold">
                            <button type="button" className="text-left" onClick={() => change(checked
                                ? selected.filter(id => !ids.includes(id)) : [...new Set([...selected, ...ids])])}>
                                {group} <span className="text-xs font-normal text-primary">{checked ? 'Clear group' : 'Select group'}</span>
                            </button>
                        </legend>
                        {rows.map(s => <label key={s.id} className="flex items-start gap-2 py-1">
                            <input type="checkbox" className="mt-1" checked={selected.includes(s.id)}
                                onChange={e => change(e.target.checked ? [...selected, s.id] : selected.filter(id => id !== s.id))} />
                            <span className="font-mono text-muted-foreground">{s.id}</span>{s.title}
                        </label>)}
                    </fieldset>;
                })}
            </div>
            {operations.has('ADD_ITEM') && <label className="block">Second product code
                <input className={field} value={value.secondProductCode ?? ''} onChange={e => onChange({ ...value, secondProductCode: e.target.value.trim() })} />
            </label>}
            {needed.length > 0 && <>
                <label className="flex items-start gap-2">
                    <input className="mt-1" type="checkbox" checked={value.provisionVouchers}
                        onChange={e => onChange({ ...value, provisionVouchers: e.target.checked })} />
                    <span>Create and publish missing AUTO8 promotions in SAP UAT
                        <span className="mt-1 block text-xs text-muted-foreground">For this run’s test customers, valid for four hours. Existing codes below take precedence.</span>
                    </span>
                </label>
                <p className="text-xs text-muted-foreground">
                    {value.provisionVouchers ? 'Supply any incompatible promotion and extra limit codes separately.' : 'Enter the existing SAP codes for your selected scenarios.'}
                    {' '}A missing fixture blocks only the scenarios that need it.
                </p>
                {value.provisionVouchers && operations.has('THRESHOLD') && <label className="block">Minimum spend in SGD between the one and two unit totals
                    <input className={field} type="number" min="0.01" step="0.01" value={value.voucherThreshold ?? ''}
                        onChange={e => onChange({ ...value, voucherThreshold: e.target.value ? Number(e.target.value) : undefined })} />
                </label>}
                <div className="grid gap-2 sm:grid-cols-2">
                    {needed.map(key => <label key={key} className="text-xs">{roles[key]}
                        <input className={field} value={value.voucherCodes[key] ?? ''}
                            placeholder={value.provisionVouchers && !['CONFLICT', 'EXTRA'].includes(key) ? 'Create automatically' : 'Existing SAP code'}
                            onChange={e => onChange({ ...value, voucherCodes: { ...value.voucherCodes, [key]: e.target.value.replace(/\s/g, '') } })} />
                    </label>)}
                </div>
            </>}
        </section>
    );
}
