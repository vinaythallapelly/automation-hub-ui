import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { getRuns } from './runApi';

export function QueueMonitor() {
    const { data: runs = [], isPending, isError, isFetching, refetch } = useQuery({
        queryKey: ['runs'],
        queryFn: getRuns,
        refetchInterval: 5000,
    });

    return (
        <div className="space-y-6">
            <header className="flex items-start justify-between gap-4">
                <div>
                    <h2 className="text-xl font-bold">Queue Monitor</h2>
                    <p className="text-sm text-muted-foreground">Live suite runs refresh every five seconds.</p>
                </div>
                <button type="button" disabled={isFetching} onClick={() => void refetch()}
                    className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
                    <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} /> Refresh
                </button>
            </header>
            {isPending && <p role="status">Loading runs…</p>}
            {isError && <p role="alert" className="text-rose-500">Could not refresh the queue. Use Refresh to retry.</p>}
            {(runs.length > 0 || (!isPending && !isError)) && (
                <div className="grid gap-4 lg:grid-cols-2">
                    {(['running', 'queued'] as const).map(status => {
                        const matching = runs.filter(run => run.status === status);
                        return (
                            <section key={status} className="space-y-3 rounded-xl border bg-card p-4">
                                <h3 className="font-semibold capitalize">{status} ({matching.length})</h3>
                                {matching.length === 0 && <p className="text-sm text-muted-foreground">No {status} runs.</p>}
                                {matching.map(run => (
                                    <article key={run.id} className="space-y-2 rounded-lg border p-3">
                                        <Link className="font-medium text-primary hover:underline"
                                            to={`/automation/runs?run=${encodeURIComponent(run.id)}`}>
                                            {run.suite_name} · {run.id}
                                        </Link>
                                        <p className="text-sm text-muted-foreground">{run.environment_name} · {run.triggered_by}</p>
                                        {status === 'running' && (
                                            <>
                                                <progress className="w-full" aria-label="Run progress" value={run.progress} max={100} />
                                                <p className="text-sm">{run.progress}% · {run.steps.find(step => step.status === 'running')?.name || 'Starting or between steps'}</p>
                                            </>
                                        )}
                                    </article>
                                ))}
                            </section>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
