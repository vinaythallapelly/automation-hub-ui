import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, RotateCcw, Square, Trash2 } from 'lucide-react';
import { artifactUrl } from '../../../api/client';
import { orderFilesPath, orderInspectorPath } from '../../sap-utilities/files/hacFileApi';
import { mwCancelPath } from '../../commerce/commerceApi';
import { PlaceBatchSession, PlaceBatchStatus, PlaceBatchSummary } from './placeOrderApi';

const PHASES = ['ciam', 'cart', 'add', 'collection', 'rewards', 'validate', 'pay', 'hosted', 'done'];

const ProgressPanel: React.FC<{
    job: PlaceBatchStatus | null;
    history: PlaceBatchSummary[];
    busy: boolean;
    stopping?: boolean;
    onCancel: () => void;
    onOpen: (jobId: string) => void;
    onRerun: (jobId: string) => void;
    onDelete: (jobId: string) => void;
    onClear: () => void;
}> = ({ job, history, busy, stopping, onCancel, onOpen, onRerun, onDelete, onClear }) => {
    const sessions = job?.sessions || [];
    const live = sessions.filter(item => item.status !== 'queued');
    const queued = sessions.filter(item => item.status === 'queued');
    const running = sessions.filter(item => item.status === 'running' || item.status === 'cancelling').length;
    const canStop = Boolean(job && (isLive(job.status) || busy));
    return (
        <aside className="border rounded-2xl bg-card shadow-sm overflow-hidden lg:sticky lg:top-4 max-h-[calc(100vh-8rem)] overflow-y-auto">
            <div className="px-4 py-3 border-b bg-gradient-to-r from-sky-500/10 to-transparent">
                <div className="flex items-start justify-between gap-2">
                    <div>
                        <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Live tracking</p>
                        {job ? (
                            <>
                                <p className="text-base font-bold mt-0.5">
                                    {job.completed || 0}/{job.orderCount || sessions.length || 0} placed
                                </p>
                                <p className="text-[11px] text-muted-foreground">{formatWhen(job.startedAt)}{job.finishedAt ? ` → ${formatWhen(job.finishedAt)}` : ''}</p>
                            </>
                        ) : (
                            <p className="text-xs text-muted-foreground mt-1">Place an order or open a past run. Tracking stays if you leave this page.</p>
                        )}
                    </div>
                    {job && <StatusPill status={job.status} failed={job.failed} />}
                </div>
                {job && (
                    <div className="flex flex-wrap gap-1.5 mt-3">
                        <Chip>{running} running</Chip>
                        <Chip tone={(job.failed || 0) > 0 ? 'rose' : undefined}>{job.failed || 0} failed</Chip>
                        <Chip>{queued.length} queued</Chip>
                        {job.env && <Chip>{job.env}</Chip>}
                    </div>
                )}
                {job?.message && <p className="text-[11px] mt-2 text-muted-foreground">{job.message}</p>}
                {job && (
                    <div className="flex flex-wrap gap-2 mt-3">
                        <button
                            type="button"
                            disabled={!canStop || stopping}
                            onClick={onCancel}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold rounded-lg bg-rose-600 text-white disabled:opacity-40"
                        >
                            {stopping ? <Loader2 className="h-3 w-3 animate-spin" /> : <Square className="h-3 w-3" />}
                            Stop
                        </button>
                        <button
                            type="button"
                            disabled={!job.jobId || busy}
                            onClick={() => onRerun(job.jobId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold rounded-lg border bg-background"
                        >
                            <RotateCcw className="h-3 w-3" />
                            Rerun
                        </button>
                    </div>
                )}
            </div>

            {job && (
                <div className="p-3 space-y-2">
                    {live.map(session => <SessionCard key={session.index} session={session} />)}
                    {queued.length > 0 && (
                        <div className="rounded-lg border border-dashed px-3 py-2 text-[11px] text-muted-foreground">
                            {queued.length} queued — Stop skips these. Rerun places the whole recipe again.
                        </div>
                    )}
                </div>
            )}

            <div className="px-4 py-3 border-t space-y-2 bg-muted/20">
                <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Place history</p>
                    <button
                        type="button"
                        disabled={history.length === 0}
                        onClick={onClear}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 disabled:opacity-40"
                    >
                        <Trash2 className="h-3 w-3" />
                        Clear all
                    </button>
                </div>
                {history.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">No saved runs yet.</p>
                ) : history.map(row => {
                    const active = job?.jobId === row.jobId;
                    return (
                        <div
                            key={row.jobId}
                            className={`rounded-xl border px-3 py-2 space-y-1.5 ${active ? 'border-sky-500 bg-sky-500/10' : 'bg-background'}`}
                        >
                            <button type="button" onClick={() => onOpen(row.jobId)} className="w-full text-left space-y-0.5">
                                <div className="flex justify-between gap-2 items-center">
                                    <span className="text-[11px] font-bold">{formatWhen(row.startedAt)}</span>
                                    <StatusPill status={row.status} failed={row.failed} compact />
                                </div>
                                <p className="text-[11px] text-muted-foreground">
                                    {(row.completed || 0)} placed · {(row.failed || 0)} failed{row.env ? ` · ${row.env}` : ''}
                                </p>
                                {(row.orderCodes || []).length > 0 && (
                                    <p className="text-[11px] font-mono truncate">orders {(row.orderCodes || []).join(', ')}</p>
                                )}
                                {(row.emails || []).length > 0 && (
                                    <p className="text-[10px] text-muted-foreground truncate">{(row.emails || []).join(', ')}</p>
                                )}
                            </button>
                            <div className="flex flex-wrap gap-2 pt-1">
                                <button type="button" onClick={() => onOpen(row.jobId)} className="text-[11px] font-bold text-sky-700">Open</button>
                                <button
                                    type="button"
                                    onClick={() => onRerun(row.jobId)}
                                    className="text-[11px] font-bold text-sky-700 disabled:opacity-40"
                                    disabled={!row.canRerun}
                                    title={row.canRerun ? 'Place this recipe again' : 'No saved recipe on this older run'}
                                >
                                    Rerun
                                </button>
                                <button type="button" onClick={() => onDelete(row.jobId)} className="text-[11px] font-bold text-rose-700 ml-auto">Delete</button>
                            </div>
                        </div>
                    );
                })}
            </div>
        </aside>
    );
};

function isLive(status?: string) {
    const value = (status || '').toLowerCase();
    return value === 'running' || value === 'queued' || value === 'cancelling';
}

function Chip({ children, tone }: { children: React.ReactNode; tone?: 'rose' }) {
    return (
        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${tone === 'rose' ? 'bg-rose-500/15 text-rose-700' : 'bg-muted text-muted-foreground'}`}>
            {children}
        </span>
    );
}

function StatusPill({ status, failed, compact }: { status?: string; failed?: number; compact?: boolean }) {
    const value = (status || '').toLowerCase();
    let label = (status || 'saved').toUpperCase();
    let cls = 'bg-slate-500/15 text-slate-700';
    if (value === 'running' || value === 'cancelling') {
        cls = 'bg-sky-500/15 text-sky-800';
    } else if (value === 'failed' || value === 'interrupted') {
        cls = 'bg-rose-500/15 text-rose-700';
    } else if (value === 'cancelled') {
        cls = 'bg-amber-500/15 text-amber-800';
    } else if (value === 'done' && (failed || 0) > 0) {
        label = `DONE · ${failed} failed`;
        cls = 'bg-amber-500/15 text-amber-800';
    } else if (value === 'done') {
        cls = 'bg-emerald-500/15 text-emerald-800';
    }
    return (
        <span className={`${compact ? 'text-[9px] px-1.5 py-0.5' : 'text-[10px] px-2 py-0.5'} font-bold rounded-full whitespace-nowrap ${cls}`}>
            {label}
        </span>
    );
}

function formatWhen(value?: string) {
    if (!value) {
        return '';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return value;
    }
    return date.toLocaleString(undefined, {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });
}

function SessionCard({ session }: { session: PlaceBatchSession }) {
    const [open, setOpen] = useState(session.status === 'failed' || session.status === 'running');
    const tone = session.status === 'ok' ? 'text-emerald-600' : session.status === 'failed' ? 'text-rose-600' : session.status === 'cancelled' ? 'text-amber-700' : 'text-sky-700';
    return (
        <div className="border rounded-xl p-2.5 space-y-2 bg-background">
            <button type="button" onClick={() => setOpen(value => !value)} className="w-full text-left">
                <div className="flex justify-between gap-2 text-[11px] font-bold">
                    <span>#{session.index} {session.workerId || ''} {session.email || ''}</span>
                    <span className={tone}>{session.status} · {session.phase}</span>
                </div>
                <p className="text-[11px] text-muted-foreground truncate">{session.detail}</p>
                {session.orderCode && (
                    <p className="text-[11px] font-mono">
                        order {session.orderCode}{' '}
                        <Link to={orderInspectorPath(session.orderCode)} className="text-primary font-semibold">Inspect</Link>
                        {' · '}
                        <Link to={mwCancelPath(session.orderCode)} className="text-primary font-semibold">MW cancel</Link>
                        {' · '}
                        <Link to={orderFilesPath(session.orderCode, { auto: true })} className="text-primary font-semibold">XML/TXT/CDI</Link>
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
    if (phase === 'failed' || phase === 'cancelled') {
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
