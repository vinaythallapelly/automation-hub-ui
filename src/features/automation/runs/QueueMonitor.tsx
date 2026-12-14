import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { 
  MonitorPlay, Play, Pause, Trash2, ShieldAlert, CheckCircle2, AlertTriangle, RefreshCw, X, PlaySquare, Hourglass
} from 'lucide-react';
import { base44, TestRun } from '../../../lib/base44';
import { toast } from '../../../components/ui/Toast';

export const QueueMonitor: React.FC = () => {
  const queryClient = useQueryClient();
  const [countdown, setCountdown] = useState(5);

  // Queries
  const { data: runs = [], refetch } = useQuery<TestRun[]>({
    queryKey: ['runs'],
    queryFn: () => base44.entities.TestRun.list(),
    refetchInterval: 5000 // Poll every 5 seconds as requested!
  });

  // Countdown timer for next refresh visual cue
  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          return 5;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  // Sync refetch with countdown reset
  useEffect(() => {
    if (countdown === 5) {
      refetch();
    }
  }, [countdown, refetch]);

  const activeRuns = runs.filter(r => r.status === 'running');
  const queuedRuns = runs.filter(r => r.status === 'queued');

  // Mutations
  const cancelRunMutation = useMutation({
    mutationFn: async (id: string) => {
      // Get full details to log
      const list = await base44.entities.TestRun.list();
      const run = list.find(r => r.id === id);
      
      const updated = await base44.entities.TestRun.update(id, {
        status: 'cancelled',
        logs: run ? run.logs + `\n[${new Date().toLocaleTimeString()}] CRITICAL - User cancelled execution. Terminating stages.` : 'Cancelled by user.'
      });

      // Write AuditLog
      await base44.entities.AuditLog.create({
        action: 'Test Run Aborted',
        module: 'automation',
        details: `Aborted run ${id} for suite: ${run ? run.suite_name : 'unknown'}`,
        environment_name: run ? run.environment_name : 'Production',
        user_email: 'vinay.developer@commerce-hub.com',
        severity: 'warning',
        created_at: new Date().toISOString()
      });

      return updated;
    },
    onSuccess: (data) => {
      toast.success(`Aborted run "${data.suite_name}" successfully`);
      queryClient.invalidateQueries({ queryKey: ['runs'] });
      window.dispatchEvent(new Event('storage'));
    },
    onError: () => {
      toast.error('Failed to cancel pipeline run');
    }
  });

  const getFormatTime = (startedAt: string) => {
    const d = new Date(startedAt);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  return (
    <div className="space-y-6">
      {/* Header Panel */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-foreground">Pipeline Queue Monitor</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Real-time tracking of active and scheduled test suite validations. Auto-refreshes every 5 seconds.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border bg-card/85 text-[11px] font-mono font-bold text-muted-foreground">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            <span>Syncing in: {countdown}s</span>
          </div>
          <button
            onClick={() => {
              refetch();
              setCountdown(5);
              toast.info('Refreshed pipeline telemetry');
            }}
            className="flex items-center gap-1 text-xs px-3 py-1.5 border rounded-lg bg-card hover:bg-accent font-semibold transition-colors"
          >
            <span>Refresh Now</span>
          </button>
        </div>
      </div>

      {/* Grid Split View: Running | Queued */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left Column: Running Pipelines */}
        <div className="border rounded-xl bg-card p-5 space-y-4 shadow-sm">
          <div className="flex justify-between items-center border-b pb-3">
            <div>
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-sky-500 animate-ping" />
                Active running threads
              </h3>
              <p className="text-[10px] text-muted-foreground mt-0.5">Test suites currently performing assertions checkout.</p>
            </div>
            <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded bg-sky-500/10 text-sky-500 border border-sky-500/20">
              THREADS: {activeRuns.length}
            </span>
          </div>

          {activeRuns.length === 0 ? (
            <div className="border border-dashed rounded-lg p-12 text-center flex flex-col items-center justify-center bg-card/25 min-h-[300px]">
              <MonitorPlay className="w-8 h-8 text-muted-foreground/45 stroke-[1.5] animate-pulse" />
              <h4 className="text-xs font-semibold mt-3 text-foreground/80">No active execution threads</h4>
              <p className="text-[10px] text-muted-foreground mt-1 max-w-[260px]">
                Validation queues are currently clear. When a test suite or schedule is triggered, details will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-4 max-h-[450px] overflow-y-auto pr-1">
              {activeRuns.map(run => (
                <div key={run.id} className="p-4 border rounded-xl bg-muted/15 space-y-3 shadow-sm hover:border-border/80 transition-colors">
                  <div className="flex justify-between items-start gap-4">
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-foreground block truncate">{run.suite_name}</span>
                      <span className="text-[9px] text-muted-foreground block mt-0.5 uppercase tracking-wide">
                        Environment: <strong className="text-foreground">{run.environment_name}</strong> • triggered: <span className="font-semibold text-foreground/80">{run.triggered_by}</span>
                      </span>
                    </div>

                    <button
                      disabled={cancelRunMutation.isPending}
                      onClick={() => {
                        if (confirm(`Abort run "${run.suite_name}"?`)) {
                          cancelRunMutation.mutate(run.id);
                        }
                      }}
                      className="p-1.5 rounded-lg border border-rose-500/20 text-rose-500 hover:bg-rose-50/50 dark:hover:bg-rose-950/20 transition-all flex-shrink-0"
                      title="Abort Run"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Progress info */}
                  <div className="space-y-1">
                    <div className="flex justify-between items-center text-[10px] font-medium">
                      <span className="text-muted-foreground">Execution progress</span>
                      <span className="font-mono font-bold text-primary">{run.progress}%</span>
                    </div>
                    <div className="w-full bg-muted dark:bg-muted/40 rounded-full h-1.5 overflow-hidden">
                      <div 
                        className="h-full bg-primary transition-all duration-1000"
                        style={{ width: `${run.progress}%` }}
                      />
                    </div>
                  </div>

                  {/* Recent step status indicator */}
                  <div className="flex items-center justify-between text-[9px] text-muted-foreground bg-muted/20 border p-2 rounded-lg">
                    <span>
                      {run.steps.find(s => s.status === 'running')?.name || 'Starting run components...'}
                    </span>
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-500 animate-pulse flex-shrink-0" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Queued Pipelines */}
        <div className="border rounded-xl bg-card p-5 space-y-4 shadow-sm">
          <div className="flex justify-between items-center border-b pb-3">
            <div>
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <Hourglass className="w-4 h-4 text-amber-500" />
                Allocated execution queues
              </h3>
              <p className="text-[10px] text-muted-foreground mt-0.5">Schedules waiting for background worker thread slots.</p>
            </div>
            <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-500 border border-amber-500/20">
              QUEUED: {queuedRuns.length}
            </span>
          </div>

          {queuedRuns.length === 0 ? (
            <div className="border border-dashed rounded-lg p-12 text-center flex flex-col items-center justify-center bg-card/25 min-h-[300px]">
              <PlaySquare className="w-8 h-8 text-muted-foreground/45 stroke-[1.5]" />
              <h4 className="text-xs font-semibold mt-3 text-foreground/80">Queues are empty</h4>
              <p className="text-[10px] text-muted-foreground mt-1 max-w-[260px]">
                No jobs are waiting in queue. Background execution threads will start immediately upon manual suite triggers.
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[450px] overflow-y-auto pr-1">
              {queuedRuns.map((run, index) => (
                <div key={run.id} className="flex justify-between items-center p-3 border rounded-lg bg-card/40 hover:border-border/80 transition-colors">
                  <div className="min-w-0 pr-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted font-bold text-muted-foreground font-mono">
                        #{index + 1}
                      </span>
                      <span className="text-xs font-bold text-foreground truncate">{run.suite_name}</span>
                    </div>
                    <span className="text-[9px] text-muted-foreground block mt-1">
                      Env: <strong className="uppercase">{run.environment_name}</strong> • queued at: <span className="font-semibold">{getFormatTime(run.started_at)}</span> • by: {run.triggered_by}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      disabled={cancelRunMutation.isPending}
                      onClick={() => {
                        if (confirm(`Remove run "${run.suite_name}" from queues?`)) {
                          cancelRunMutation.mutate(run.id);
                        }
                      }}
                      className="p-1.5 rounded-lg border border-rose-500/20 text-rose-500 hover:bg-rose-50/50 dark:hover:bg-rose-950/20 transition-all"
                      title="De-queue run"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
