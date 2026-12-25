import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '../../../components/ui/Toast';
import { createSuite, editSuite, getSuiteActions, getSuites, getSuiteSteps, type SuiteAction, type SuiteStep } from './suiteApi';

type Step = { key: string; actionId: string; parameters: string };

const field = 'w-full rounded-lg border bg-background p-2 text-sm';
const button = 'rounded-lg border px-3 py-2 text-sm hover:bg-accent disabled:opacity-50';

export function SuiteBuilder({ onClose, initial }: {
    onClose: () => void;
    initial?: { suiteName: string; suiteCode: string; steps: SuiteStep[] };
}) {
    const queryClient = useQueryClient();
    const catalog = useQuery({ queryKey: ['suite-actions'], queryFn: getSuiteActions });
    const actionsByDomain = new Map<string, SuiteAction[]>();
    for (const action of catalog.data ?? []) {
        if (action.executable === false) continue;
        const domain = action.actionCode.startsWith('BO_PROMO_APPROVAL_') ? 'Promotion approval checks'
            : action.actionCode.includes('BCRS') ? 'BCRS checks'
            : action.domain || action.executionType;
        const actions = actionsByDomain.get(domain) ?? [];
        actions.push(action);
        actionsByDomain.set(domain, actions);
    }
    const domains = [...actionsByDomain.entries()].sort(([left], [right]) => left.localeCompare(right));

    const [name, setName] = useState(initial?.suiteName ?? '');
    const [code, setCode] = useState(initial?.suiteCode ?? '');
    const [steps, setSteps] = useState<Step[]>(() => (initial?.steps ?? []).map(step => ({
        key: crypto.randomUUID(), actionId: step.actionId, parameters: JSON.stringify(step.parameters, null, 2),
    })));
    const [error, setError] = useState('');
    const [actionSearch, setActionSearch] = useState('');
    const searchTerms = actionSearch.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const matchesAction = (action: SuiteAction, domain: string) =>
        searchTerms.every(term => `${action.actionName} ${action.actionCode} ${domain}`.toLowerCase().replaceAll('_', ' ').includes(term.replaceAll('_', ' ')));

    const [templateCode, setTemplateCode] = useState('');
    const initialized = useRef(!!initial);
    const suites = useQuery({ queryKey: ['suites'], queryFn: getSuites, enabled: !initial });
    const template = useMutation({
        mutationFn: getSuiteSteps,
        onSuccess: source => {
            setError('');
            setSteps(source.map(step => ({
                key: crypto.randomUUID(), actionId: step.actionId, parameters: JSON.stringify(step.parameters, null, 2),
            })));
        },
        onError: failure => setError(failure.message),
    });

    useEffect(() => {
        if (initialized.current || !catalog.isSuccess) return;
        initialized.current = true;
        const starter = catalog.data.find(action => action.actionCode === 'OPEN_STOREFRONT' && action.executable !== false);
        if (starter) setSteps(current => current.length ? current : [{ key: crypto.randomUUID(), actionId: starter.id, parameters: '{}' }]);
    }, [catalog.isSuccess, catalog.data]);

    const save = useMutation({
        mutationFn: initial ? editSuite : createSuite,
        onSuccess: async (suite) => {
            await queryClient.invalidateQueries({ queryKey: ['suites'] });
            await queryClient.invalidateQueries({ queryKey: ['suite-steps', suite.suiteCode] });
            toast.success(initial ? 'Suite updated' : 'Suite created', suite.suiteName);
            onClose();
        },
        onError: (failure) => setError(failure.message),
    });

    const editStep = (key: string, patch: Partial<Step>) => {
        setSteps(current => current.map(step => step.key === key ? { ...step, ...patch } : step));
    };

    const moveStep = (index: number, destination: number) => {
        setSteps(current => {
            const next = [...current];
            const [step] = next.splice(index, 1);
            next.splice(destination, 0, step);
            return next;
        });
    };

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError('');
        try {
            const actions = steps.map((step, index) => {
                let parameters: Record<string, unknown>;
                try {
                    parameters = JSON.parse(step.parameters.trim() || '{}');
                    if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)) throw new Error();
                } catch {
                    throw new Error(`Step ${index + 1} parameters must be a JSON object.`);
                }
                return { actionId: step.actionId, executionOrder: index + 1, parameters };
            });
            save.mutate({ suiteName: name.trim(), suiteCode: code.trim(), actions });
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : String(failure));
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
            <section role="dialog" aria-modal="true" aria-labelledby="suite-builder-title"
                className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border bg-card p-6 shadow-2xl">
                <h3 id="suite-builder-title" className="text-lg font-bold">{initial ? 'Edit test suite' : 'Create test suite'}</h3>
                <p className="mb-4 text-sm text-muted-foreground">Combine storefront, Commerce API, SAP HAC, and Backoffice actions in one ordered workflow.</p>
                <form onSubmit={submit}>
                    <fieldset disabled={save.isPending || template.isPending} className="space-y-4">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <label className="space-y-1 text-sm">Suite name
                                <input autoFocus required className={field} value={name} onChange={e => setName(e.target.value)} />
                            </label>
                            <label className="space-y-1 text-sm">Unique suite code
                                <input required readOnly={!!initial} className={field} value={code} onChange={e => setCode(e.target.value)} />
                            </label>
                        </div>
                        {!initial && <div className="flex flex-wrap items-end gap-2">
                            <label className="min-w-44 flex-1 text-sm">Start from an existing suite
                                <select className={field} value={templateCode} onChange={e => setTemplateCode(e.target.value)}>
                                    <option value="">Select a template</option>
                                    {suites.data?.filter(item => item.suiteCode.startsWith('JOURNEY-') && item.active !== false && !item.duplicateOf && item.stepCount).map(item => (
                                        <option key={item.suiteCode} value={item.suiteCode}>{item.suiteName}</option>
                                    ))}
                                </select>
                            </label>
                            <button className={button} type="button" disabled={!templateCode}
                                onClick={() => template.mutate(templateCode)}>Copy steps</button>
                        </div>}
                        {catalog.isLoading && <p role="status">Loading actions…</p>}
                        {catalog.isError && <button type="button" className={button} onClick={() => void catalog.refetch()}>Retry loading actions</button>}
                        {catalog.isSuccess && domains.length === 0 && <p>No actions are available.</p>}
                        {domains.length > 0 && (
                            <label className="block text-sm font-medium">Find an action
                                <input type="search" className={field} value={actionSearch}
                                    placeholder="Search by name, code, or group"
                                    onChange={event => setActionSearch(event.target.value)} />
                            </label>
                        )}
                        {searchTerms.length > 0 && !domains.some(([domain, actions]) => actions.some(action => matchesAction(action, domain))) &&
                            <p role="status" className="text-sm text-muted-foreground">No matching actions.</p>}
                        <ol className="space-y-3">
                            {steps.map((step, index) => (
                                <li key={step.key} className="space-y-2 rounded-lg border p-3">
                                    <label className="block space-y-1 text-sm">Step {index + 1}
                                        <select required className={field} value={step.actionId}
                                            onChange={e => editStep(step.key, { actionId: e.target.value })}>
                                            <option value="">Choose an action</option>
                                            {domains.map(([domain, actions]) => {
                                                const visible = actions.filter(action => action.id === step.actionId || matchesAction(action, domain));
                                                return visible.length > 0 && (
                                                    <optgroup key={domain} label={domain}>
                                                        {visible.map(action => (
                                                            <option key={action.id} value={action.id}>
                                                                {action.actionName} ({action.actionCode})
                                                            </option>
                                                        ))}
                                                    </optgroup>
                                                );
                                            })}
                                        </select>
                                    </label>
                                    <label className="block space-y-1 text-sm">Parameters (optional JSON)
                                        <textarea className={field + ' font-mono'} rows={2} placeholder="{}"
                                            value={step.parameters} onChange={e => editStep(step.key, { parameters: e.target.value })} />
                                    </label>
                                    <div className="flex flex-wrap gap-2">
                                        <button type="button" className={button} disabled={index === 0} aria-label={`Move step ${index + 1} up`} onClick={() => moveStep(index, index - 1)}>Move up</button>
                                        <button type="button" className={button} disabled={index === steps.length - 1} aria-label={`Move step ${index + 1} down`} onClick={() => moveStep(index, index + 1)}>Move down</button>
                                        <button type="button" className={button} onClick={() => setSteps(current => current.filter(item => item.key !== step.key))}>Remove</button>
                                    </div>
                                </li>
                            ))}
                        </ol>
                        <button type="button" className={button} disabled={!domains.length}
                            onClick={() => setSteps(current => [...current, { key: crypto.randomUUID(), actionId: '', parameters: '' }])}>Add step</button>
                        {error && <p role="alert" className="text-sm text-rose-500">{error}</p>}
                        <div className="flex justify-end gap-2 border-t pt-4">
                            <button type="button" className={button} onClick={onClose}>Close</button>
                            <button type="submit" className={button + ' bg-primary text-primary-foreground'}
                                disabled={!name.trim() || !code.trim() || !steps.length || steps.some(step => !step.actionId)}>
                                {save.isPending ? 'Saving…' : initial ? 'Save changes' : 'Create suite'}
                            </button>
                        </div>
                    </fieldset>
                </form>
            </section>
        </div>
    );
}
