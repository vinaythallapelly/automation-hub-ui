import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { artifactUrl } from '../../api/client';
import { orderFilesPath, orderInspectorPath } from '../../api/hacFileApi';
import { mwCancelPath } from '../../api/commerceApi';
import { PlaceBatchSession, PlaceBatchStatus } from '../../api/placeOrderApi';

const PHASES = ['ciam', 'cart', 'add', 'collection', 'rewards', 'validate', 'pay', 'hosted', 'done'];

const ProgressPanel: React.FC<{
    job: PlaceBatchStatus | null;
    busy: boolean;
    onCancel: () => void;
}> = ({ job, busy, onCancel }) => {
    if (!job) {
        return (
            <aside className="border rounded-xl bg-card p-4 space-y-2 lg:sticky lg:top-4">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Live tracking</p>
                <p className="text-xs text-muted-foreground">Submit the recipe to watch sessions, OCC calls, and Playwright screenshots here.</p>
            </aside>
        );
    }
    const sessions = job.sessions || [];
    const running = sessions.filter(item => item.status === 'running').length;
    return (
        <aside className="border rounded-xl bg-card p-4 space-y-3 lg:sticky lg:top-4 max-h-[calc(100vh-8rem)] overflow-auto">
            <div className="flex items-start justify-between gap-2">
                <div>
                    <p className="text-[10px] font-bold uppercase text-muted-foreground">Live tracking</p>
                    <p className="text-sm font-bold">{job.status.toUpperCase()} · {job.completed || 0}/{job.orderCount || 0} placed</p>
                    <p className="text-[11px] text-muted-foreground">{job.workerCount || 0} session{job.workerCount === 1 ? '' : 's'} · {running} running · {job.failed || 0} failed</p>
                </div>
                {(job.status === 'running' || busy) && (
                    <button type="button" onClick={onCancel} className="text-[11px] font-bold text-rose-600">Stop</button>
                )}
            </div>
            {job.message && <p className="text-[11px]">{job.message}</p>}
            {job.evidencePath && <p className="text-[10px] font-mono text-muted-foreground">evidence {job.evidencePath}</p>}
            <div className="space-y-2">
                {sessions.map(session => <SessionCard key={session.index} session={session} />)}
            </div>
        </aside>
    );
};

function SessionCard({ session }: { session: PlaceBatchSession }) {
    const [open, setOpen] = useState(session.status === 'failed' || session.status === 'running');
    const tone = session.status === 'ok' ? 'text-emerald-600' : session.status === 'failed' ? 'text-rose-600' : 'text-sky-700';
    return (
        <div className="border rounded-lg p-2 space-y-2">
            <button type="button" onClick={() => setOpen(value => !value)} className="w-full text-left">
                <div className="flex justify-between gap-2 text-[11px] font-bold">
                    <span>#{session.index} {session.workerId || ''} {session.email || ''}</span>
                    <span className={tone}>{session.status} · {session.phase}</span>
                </div>
                <p className="text-[11px] text-muted-foreground truncate">{session.detail}</p>
                {session.orderCode && (
                    <p className="text-[11px] font-mono">
                        order {session.orderCode}{' '}
                        <Link to={orderInspectorPath(session.orderCode)} className="text-primary font-semibold">
                            Inspect
                        </Link>
                        {' · '}
                        <Link to={mwCancelPath(session.orderCode)} className="text-primary font-semibold">
                            MW cancel
                        </Link>
                        {' · '}
                        <Link to={orderFilesPath(session.orderCode, { auto: true })} className="text-primary font-semibold">
                            XML/TXT/CDI
                        </Link>
                        {' · '}
                        <Link to={orderFilesPath(session.orderCode, { kinds: 'xml', auto: true })} className="text-primary font-semibold">
                            XML only
                        </Link>
                    </p>
                )}
                {session.cartId && <p className="text-[10px] font-mono text-muted-foreground">cart {session.cartId}</p>}
            </button>
            <div className="flex gap-1">
                {PHASES.map(phase => (
                    <span
                        key={phase}
                        className={`h-1.5 flex-1 rounded-full ${phaseIndex(session.phase) >= phaseIndex(phase) ? 'bg-sky-500' : 'bg-muted'}`}
                    />
                ))}
            </div>
            {open && (
                <div className="space-y-2">
                    {(session.steps || []).slice(-8).map((step, index) => (
                        <p key={`${step}-${index}`} className="text-[10px] text-muted-foreground">• {step}</p>
                    ))}
                    {(session.screenshots || []).length > 0 && (
                        <div className="grid grid-cols-2 gap-1">
                            {(session.screenshots || []).slice(-6).map(path => (
                                <a key={path} href={artifactUrl(path)} target="_blank" rel="noreferrer" className="block border rounded overflow-hidden">
                                    <img src={artifactUrl(path) || ''} alt="" className="w-full h-16 object-cover" />
                                </a>
                            ))}
                        </div>
                    )}
                    {(session.calls || []).slice(-6).reverse().map((call, index) => (
                        <details key={`${call.url}-${index}`} className="text-[10px] font-mono border rounded p-1">
                            <summary>{call.method} {call.status} {truncate(call.url, 80)} · {call.durationMs}ms</summary>
                            {call.error && <p className="text-rose-600 whitespace-pre-wrap">{call.error}</p>}
                            {call.request != null && <pre className="whitespace-pre-wrap max-h-32 overflow-auto">{JSON.stringify(call.request, null, 2)}</pre>}
                            {call.response && <pre className="whitespace-pre-wrap max-h-40 overflow-auto">{call.response}</pre>}
                        </details>
                    ))}
                </div>
            )}
        </div>
    );
}

function phaseIndex(phase: string) {
    const index = PHASES.indexOf(phase);
    if (phase === 'failed') {
        return 0;
    }
    return index < 0 ? 0 : index;
}

function truncate(value: string | undefined, max: number) {
    if (!value) {
        return '';
    }
    return value.length > max ? `${value.slice(0, max)}…` : value;
}

export default ProgressPanel;
