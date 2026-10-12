import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Play, RefreshCw, RotateCcw, SkipForward, Workflow } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { useApp } from '../../components/AppContext';
import { HubEnvironmentCard } from '../../api/systemApi';
import { LAST_ORDER_KEY } from '../../api/commerceApi';
import { OrderTesterLinks } from '../../components/OrderTesterLinks';
import {
    getReturnProcessActions,
    HacReturnProcessAction,
    HacReturnProcessRow,
    lookupReturnProcesses,
    restartReturnProcess
} from '../../api/hacReturnProcessApi';

function parseError(error: unknown): string {
    if (!(error instanceof Error)) {
        return 'Request failed';
    }
    const text = error.message.trim();
    try {
        const json = JSON.parse(text) as { error?: string };
        if (json.error) {
            return json.error;
        }
    } catch {
        /* keep */
    }
    return text;
}

function pretty(value: unknown): string {
    if (value == null) {
        return '';
    }
    if (typeof value === 'string') {
        try {
            return JSON.stringify(JSON.parse(value), null, 2);
        } catch {
            return value;
        }
    }
    return JSON.stringify(value, null, 2);
}

export const ReturnProcess: React.FC = () => {
    const { activeEnv } = useApp();
    const env = activeEnv?.id || 'local';
    const hacFromEnv = (activeEnv as HubEnvironmentCard | null)?.hac_url || '';
    const [searchParams] = useSearchParams();
    const [orderCode, setOrderCode] = useState(
        () => (searchParams.get('order') || sessionStorage.getItem(LAST_ORDER_KEY) || '').trim()
    );
    const [hacUrl, setHacUrl] = useState('');
    const [headless, setHeadless] = useState(true);
    const [actions, setActions] = useState<HacReturnProcessAction[]>([]);
    const [processes, setProcesses] = useState<HacReturnProcessRow[]>([]);
    const [selectedProcess, setSelectedProcess] = useState('');
    const [actionId, setActionId] = useState('sendReturnRequestToNEC');
    const [busy, setBusy] = useState<'load' | 'same' | 'next' | null>(null);
    const [output, setOutput] = useState('');

    useEffect(() => {
        setHacUrl(hacFromEnv);
    }, [hacFromEnv]);

    useEffect(() => {
        getReturnProcessActions()
            .then(list => {
                setActions(list);
                if (list.length && !list.some(item => item.id === actionId)) {
                    setActionId(list[0].id);
                }
            })
            .catch(error => toast.error('Return actions', parseError(error)));
    }, []);

    const selected = useMemo(
        () => processes.find(item => item.processCode === selectedProcess) || processes[0] || null,
        [processes, selectedProcess]
    );
    const currentAction = actions.find(item => item.id === actionId);
    const nextAction = actions.find(item => item.id === currentAction?.nextId);

    const applyProcess = (row: HacReturnProcessRow) => {
        setSelectedProcess(row.processCode);
        const last = (row.lastActionId || '').trim();
        if (last && actions.some(item => item.id === last)) {
            setActionId(last);
        } else if (row.currentNodes?.length) {
            const current = row.currentNodes.find(node => actions.some(item => item.id === node));
            if (current) {
                setActionId(current);
            }
        }
    };

    const load = async () => {
        if (!orderCode.trim()) {
            toast.error('Code required', 'Pass an order code, return request code, or return process code.');
            return;
        }
        setBusy('load');
        try {
            const result = await lookupReturnProcesses({
                env,
                hacUrl: hacUrl.trim() || undefined,
                orderCode: orderCode.trim(),
                headless
            });
            setOutput(result.output || result.error || '');
            if (!result.ok) {
                setProcesses([]);
                toast.error('Lookup failed', result.error || 'See HAC output');
                return;
            }
            const rows = result.snapshot?.processes || [];
            setProcesses(rows);
            if (result.actions?.length) {
                setActions(result.actions);
            }
            if (rows[0]) {
                applyProcess(rows[0]);
            } else {
                setSelectedProcess('');
            }
            toast.success(
                `${rows.length} return process${rows.length === 1 ? '' : 'es'}`,
                result.snapshot?.orderCode || orderCode.trim()
            );
        } catch (error) {
            toast.error('Lookup failed', parseError(error));
            setOutput(parseError(error));
        } finally {
            setBusy(null);
        }
    };

    const restart = async (id: string, kind: 'same' | 'next') => {
        const processCode = selected?.processCode;
        if (!processCode) {
            toast.error('Select a return process', 'Load the order first.');
            return;
        }
        if (!id) {
            toast.error('Select an action', 'Pick the v4 node to restart from.');
            return;
        }
        setBusy(kind);
        try {
            const result = await restartReturnProcess({
                env,
                hacUrl: hacUrl.trim() || undefined,
                processCode,
                actionId: id,
                headless
            });
            setOutput(result.output || result.error || pretty(result.snapshot));
            if (result.ok) {
                const after = result.snapshot?.stateAfter || '';
                toast.success(
                    kind === 'next' ? `Started next: ${id}` : `Restarted ${id}`,
                    `${processCode} · ${result.snapshot?.stateBefore || ''} → ${after}`
                );
            } else {
                toast.error('Restart failed', result.error || 'See HAC output');
            }
        } catch (error) {
            setOutput(parseError(error));
            toast.error('Restart failed', parseError(error));
        } finally {
            setBusy(null);
        }
    };

    return (
        <div className="space-y-4">
            <div>
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                    <Workflow className="w-5 h-5 text-primary" />
                    Return process
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                    Loads <span className="font-mono">cag-return-process-v4</span> rows for an order. Restart from the failed
                    action or the next one via HAC <span className="font-mono">businessProcessService.restartProcess</span>.
                    Header env is {activeEnv?.name || env}. Auto-advance of <span className="font-semibold">ERROR</span> v4
                    processes is on{' '}
                    <Link to="/automation/scheduler" className="text-primary font-semibold hover:underline">
                        Automation → Scheduler
                    </Link>
                    ; this page stays for a single order.
                </p>
            </div>

            <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 items-start">
                <div className="space-y-4">
                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <label className="block space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Order / return / process code</span>
                            <div className="flex gap-2">
                                <input
                                    value={orderCode}
                                    onChange={e => setOrderCode(e.target.value)}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter') {
                                            void load();
                                        }
                                    }}
                                    className="flex-1 p-2 text-xs border rounded-lg font-mono"
                                    placeholder="AS2609300001 or REAS2609300001-… or process code"
                                />
                                <button
                                    type="button"
                                    disabled={busy !== null}
                                    onClick={() => void load()}
                                    className="px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                                >
                                    {busy === 'load' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                                    Load
                                </button>
                            </div>
                        </label>
                        <OrderTesterLinks orderCode={orderCode} compact />
                        <label className="block space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">HAC URL</span>
                            <input
                                value={hacUrl}
                                onChange={e => setHacUrl(e.target.value)}
                                className="w-full p-2 text-xs border rounded-lg font-mono"
                                placeholder="https://localhost:9002/hac"
                            />
                        </label>
                        <label className="flex items-center gap-2 text-xs">
                            <input type="checkbox" checked={headless} onChange={e => setHeadless(e.target.checked)} />
                            Headless Playwright
                        </label>
                    </section>

                    <section className="border rounded-xl bg-card p-4 space-y-2">
                        <h3 className="text-sm font-bold">Return processes</h3>
                        {processes.length === 0 ? (
                            <p className="text-xs text-muted-foreground">Load an order to list return processes, creation time, and status.</p>
                        ) : (
                            <ul className="space-y-2">
                                {processes.map(row => (
                                    <li key={row.processCode}>
                                        <button
                                            type="button"
                                            onClick={() => applyProcess(row)}
                                            className={`w-full text-left border rounded-lg px-3 py-2 space-y-1 ${
                                                selected?.processCode === row.processCode ? 'border-primary bg-primary/5' : ''
                                            }`}
                                        >
                                            <p className="text-xs font-bold font-mono truncate">{row.returnRequestCode || row.processCode}</p>
                                            <p className="text-[11px] text-muted-foreground">
                                                {row.state || '—'} · created {row.creationtime || '—'}
                                            </p>
                                            <p className="text-[10px] font-mono text-muted-foreground truncate">
                                                {row.definition} · last {row.lastActionId || '—'} {row.lastActionStatus || ''}
                                            </p>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>

                <div className="space-y-4">
                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <h3 className="text-sm font-bold">Restart from action</h3>
                        <p className="text-[11px] text-muted-foreground">
                            Serial nodes from return-process-v4. After a failure pick the same node to retry, or the next node to continue.
                        </p>
                        <label className="block space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Action</span>
                            <select
                                value={actionId}
                                onChange={e => setActionId(e.target.value)}
                                className="w-full p-2 text-xs border rounded-lg font-mono bg-background"
                            >
                                {actions.map((item, index) => (
                                    <option key={item.id} value={item.id}>
                                        {String(index + 1).padStart(2, '0')}. {item.id}
                                        {item.type === 'wait' ? ' (wait)' : ''} — {item.label}
                                    </option>
                                ))}
                            </select>
                        </label>
                        {selected && (
                            <p className="text-[11px] font-mono text-muted-foreground">
                                process={selected.processCode}
                                {selected.currentNodes?.length ? ` · current=${selected.currentNodes.join(',')}` : ''}
                            </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                            <button
                                type="button"
                                disabled={busy !== null || !selected}
                                onClick={() => void restart(actionId, 'same')}
                                className="px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                            >
                                {busy === 'same' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                                Retry this action
                            </button>
                            <button
                                type="button"
                                disabled={busy !== null || !selected || !nextAction}
                                onClick={() => nextAction && void restart(nextAction.id, 'next')}
                                className="px-3 py-2 border text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                            >
                                {busy === 'next' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <SkipForward className="w-3.5 h-3.5" />}
                                Start next{nextAction ? `: ${nextAction.id}` : ''}
                            </button>
                        </div>
                    </section>

                    <section className="border rounded-xl bg-card p-4 space-y-2">
                        <h3 className="text-sm font-bold">HAC output</h3>
                        <pre className="text-[11px] font-mono whitespace-pre-wrap break-all bg-muted/40 rounded-lg p-3 max-h-[420px] overflow-auto">
                            {output || 'Load a return process, then retry or start next.'}
                        </pre>
                    </section>
                </div>
            </div>
        </div>
    );
};
