import React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Play, CheckCircle2, Clock, AlertCircle, RefreshCw, Plus, X
} from 'lucide-react';
import { TestRun } from '../lib/base44';
import { toast } from '../components/ui/Toast';
import { useApp } from '../components/AppContext';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from 'recharts';
import { getRuns, removeLiveRun } from '../features/automation/runs/runApi';
import { getSuites, HubSuite, runSuite } from '../features/automation/suites/suiteApi';
import { getEnvironments } from '../api/systemApi';

function suiteLabel(run: TestRun, suites: HubSuite[]): string {
  const match = suites.find(suite => suite.suiteCode === run.suite_id || suite.suiteId === run.suite_id);
  return match?.suiteName || run.suite_name;
}

function lastSevenDays(runs: TestRun[]) {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - i);
    const end = new Date(start);
    end.setDate(start.getDate() + 1);
    const dayRuns = runs.filter(run => {
      const time = new Date(run.started_at).getTime();
      return time >= start.getTime() && time < end.getTime();
    });
    days.push({
      name: start.toLocaleDateString(undefined, { weekday: 'short' }),
      Passed: dayRuns.filter(run => run.status === 'passed').length,
      Failed: dayRuns.filter(run => run.status === 'failed').length
    });
  }
  return days;
}

export const Dashboard: React.FC = () => {
  const { activeEnv } = useApp();
  const queryClient = useQueryClient();

  const { data: runs = [], isLoading: isLoadingRuns } = useQuery<TestRun[]>({
    queryKey: ['runs'],
    queryFn: getRuns,
    refetchInterval: 3000
  });

  const { data: suites = [] } = useQuery<HubSuite[]>({
    queryKey: ['suites'],
    queryFn: getSuites
  });

  const { data: environments = [] } = useQuery({
    queryKey: ['environments'],
    queryFn: getEnvironments
  });

  const activeRuns = runs.filter(r => r.status === 'running');
  const queuedRuns = runs.filter(r => r.status === 'queued');
  const todayRuns = runs.filter(r => new Date(r.started_at).getTime() > Date.now() - 86400000);
  const finishedToday = todayRuns.filter(r => r.status === 'passed' || r.status === 'failed');
  const passedToday = finishedToday.filter(r => r.status === 'passed');
  const passRate = finishedToday.length > 0
    ? Math.round((passedToday.length / finishedToday.length) * 100)
    : 0;
  const trendData = lastSevenDays(runs);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'passed':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-500 border border-emerald-500/25">Passed</span>;
      case 'failed':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-500 border border-rose-500/25">Failed</span>;
      case 'running':
        return (
          <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/10 text-sky-500 border border-sky-500/25">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-ping" />
            Running
          </span>
        );
      case 'queued':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-500 border border-amber-500/25">Queued</span>;
      default:
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-500/10 text-slate-500 border border-slate-500/25 uppercase">{status}</span>;
    }
  };

  const runSuiteMutation = useMutation({
    mutationFn: async (suite: HubSuite) => {
      await runSuite(suite.suiteCode || suite.suiteId);
      return suite;
    },
    onSuccess: (suite) => {
      toast.success(`Queued ${suite.suiteName}`, 'Run added on UAT2');
      queryClient.invalidateQueries({ queryKey: ['runs'] });
    },
    onError: (error) => {
      toast.error('Failed to trigger suite', error instanceof Error ? error.message : 'automation-be is not reachable');
    }
  });

  const removeRunMutation = useMutation({
    mutationFn: (runId: string) => removeLiveRun(runId),
    onSuccess: () => {
      toast.success('Run removed');
      queryClient.invalidateQueries({ queryKey: ['runs'] });
    },
    onError: (error) => {
      toast.error('Could not remove run', error instanceof Error ? error.message : 'automation-be is not reachable');
    }
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-foreground">Dashboard</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Live Playwright runs against <strong className="text-foreground uppercase">{activeEnv?.name || 'UAT'}</strong>.
          </p>
        </div>
        <button
          onClick={() => {
            queryClient.invalidateQueries({ queryKey: ['runs'] });
            queryClient.invalidateQueries({ queryKey: ['suites'] });
            queryClient.invalidateQueries({ queryKey: ['environments'] });
            toast.info('Dashboard refreshed');
          }}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border bg-card hover:bg-accent font-medium self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 border rounded-xl glass-panel flex flex-col justify-between h-28">
          <div className="flex justify-between items-start">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Runs last 24h</span>
            <div className="p-1 rounded-lg bg-primary/10 text-primary"><Clock className="w-4 h-4" /></div>
          </div>
          <div>
            <h3 className="text-2xl font-bold mt-1 text-foreground leading-none">{isLoadingRuns ? '—' : todayRuns.length}</h3>
            <span className="text-[10px] text-muted-foreground block mt-1">From automation-be</span>
          </div>
        </div>
        <div className="p-4 border rounded-xl glass-panel flex flex-col justify-between h-28">
          <div className="flex justify-between items-start">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Pass Rate</span>
            <div className="p-1 rounded-lg bg-emerald-500/10 text-emerald-500"><CheckCircle2 className="w-4 h-4" /></div>
          </div>
          <div>
            <h3 className="text-2xl font-bold mt-1 text-emerald-500 leading-none">{finishedToday.length ? `${passRate}%` : '—'}</h3>
            <span className="text-[10px] text-muted-foreground block mt-1">Finished runs in last 24h</span>
          </div>
        </div>
        <div className="p-4 border rounded-xl glass-panel flex flex-col justify-between h-28">
          <div className="flex justify-between items-start">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Active Runs</span>
            <div className="p-1 rounded-lg bg-sky-500/10 text-sky-500"><RefreshCw className="w-4 h-4" /></div>
          </div>
          <div>
            <h3 className="text-2xl font-bold mt-1 text-sky-500 leading-none">{activeRuns.length}</h3>
            <span className="text-[10px] text-muted-foreground block mt-1">Currently executing</span>
          </div>
        </div>
        <div className="p-4 border rounded-xl glass-panel flex flex-col justify-between h-28">
          <div className="flex justify-between items-start">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Queue Size</span>
            <div className="p-1 rounded-lg bg-amber-500/10 text-amber-500"><AlertCircle className="w-4 h-4" /></div>
          </div>
          <div>
            <h3 className="text-2xl font-bold mt-1 text-amber-500 leading-none">{queuedRuns.length}</h3>
            <span className="text-[10px] text-muted-foreground block mt-1">Waiting to start</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="border rounded-xl bg-card p-5 space-y-4 shadow-sm">
            <div className="flex justify-between items-center">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Live runs</h4>
                <p className="text-[10px] text-muted-foreground mt-0.5">Running and queued Playwright jobs.</p>
              </div>
              <span className="text-[9px] px-2 py-0.5 rounded bg-muted text-muted-foreground font-semibold uppercase">Auto-updates 3s</span>
            </div>
            {activeRuns.length === 0 && queuedRuns.length === 0 ? (
              <div className="border border-dashed rounded-lg p-6 flex flex-col items-center justify-center text-center">
                <Play className="w-8 h-8 text-muted-foreground/40 stroke-[1.5]" />
                <h5 className="text-xs font-semibold mt-2 text-foreground/80">No active runs</h5>
                <p className="text-[10px] text-muted-foreground mt-1 max-w-[280px]">
                  Queue a suite from Quick launch or Test Suites.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {[...activeRuns, ...queuedRuns].map(run => (
                  <div key={run.id} className="p-3 border rounded-lg space-y-2.5">
                    <div className="flex justify-between items-center gap-4">
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-foreground truncate block">{suiteLabel(run, suites)}</span>
                        <span className="text-[9px] text-muted-foreground block mt-0.5">
                          {run.id} · {run.environment_name} · {run.triggered_by}
                        </span>
                      </div>
                      <div className="flex-shrink-0 flex items-center gap-2">
                        <span className="text-xs font-semibold font-mono">{run.progress}%</span>
                        {getStatusBadge(run.status)}
                        <button
                          type="button"
                          disabled={removeRunMutation.isPending}
                          onClick={() => removeRunMutation.mutate(run.id)}
                          className="p-1 rounded-md border border-rose-500/20 text-rose-500 hover:bg-rose-500/10 disabled:opacity-50"
                          title="Remove this run"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                      <div
                        className={`h-full ${run.status === 'queued' ? 'bg-amber-400' : 'bg-primary'}`}
                        style={{ width: run.status === 'queued' ? '6%' : `${run.progress}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border rounded-xl bg-card p-5 space-y-4 shadow-sm">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Run trend</h4>
              <p className="text-[10px] text-muted-foreground mt-0.5">Passed vs failed over the last 7 days.</p>
            </div>
            <div className="h-60 w-full text-xs">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                  <defs>
                    <linearGradient id="passedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.2}/>
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="failedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.2}/>
                      <stop offset="95%" stopColor="#f43f5e" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(156, 163, 175, 0.15)"/>
                  <XAxis dataKey="name" stroke="#888888" tickLine={false} axisLine={false} />
                  <YAxis stroke="#888888" tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      background: 'rgba(15, 23, 42, 0.9)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: '8px',
                      color: '#f8fafc',
                      fontSize: '11px'
                    }}
                  />
                  <Legend verticalAlign="top" height={36} iconSize={8} iconType="circle"/>
                  <Area type="monotone" dataKey="Passed" stroke="#10b981" fillOpacity={1} fill="url(#passedGrad)" strokeWidth={2}/>
                  <Area type="monotone" dataKey="Failed" stroke="#f43f5e" fillOpacity={1} fill="url(#failedGrad)" strokeWidth={2}/>
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="border rounded-xl bg-card p-5 space-y-4 shadow-sm">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Quick launch</h4>
              <p className="text-[10px] text-muted-foreground mt-0.5">Queue a BCRS suite against UAT2.</p>
            </div>
            <div className="space-y-2">
              {suites.slice(0, 4).map(suite => (
                <div key={suite.suiteId} className="flex justify-between items-center p-2.5 border rounded-lg hover:bg-accent/40">
                  <div className="min-w-0 pr-2">
                    <span className="text-xs font-semibold text-foreground truncate block">{suite.suiteName}</span>
                    <span className="text-[9px] text-muted-foreground">{suite.suiteCode}</span>
                  </div>
                  <button
                    disabled={runSuiteMutation.isPending}
                    onClick={() => runSuiteMutation.mutate(suite)}
                    className="p-1.5 rounded-lg bg-primary text-primary-foreground disabled:opacity-50"
                    title="Launch suite"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="border rounded-xl bg-card p-5 space-y-4 shadow-sm">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Environments</h4>
              <p className="text-[10px] text-muted-foreground mt-0.5">Targets from automation-be.</p>
            </div>
            <div className="space-y-3">
              {environments.map(env => (
                <div key={env.id} className="flex justify-between items-center p-2.5 border rounded-lg">
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      {env.name}
                    </span>
                    <span className="text-[9px] text-muted-foreground block mt-0.5 truncate">{env.base_url}</span>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[9px] font-bold border capitalize bg-emerald-500/10 text-emerald-500 border-emerald-500/20">
                    {env.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="border rounded-xl bg-card p-5 space-y-4 shadow-sm">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Recent runs</h4>
              <p className="text-[10px] text-muted-foreground mt-0.5">Latest executions from the hub.</p>
            </div>
            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
              {runs.slice(0, 10).map((run) => (
                <div key={run.id} className="text-xs border-b pb-2.5 last:border-b-0 last:pb-0">
                  <div className="flex justify-between items-start gap-2">
                    <span className="font-semibold text-foreground truncate">{suiteLabel(run, suites)}</span>
                    <span className="text-[9px] font-mono text-muted-foreground">
                      {new Date(run.started_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div className="flex justify-between items-center mt-1">
                    <span className="text-[9px] text-muted-foreground">
                      {run.id} · {run.environment_name}
                    </span>
                    {getStatusBadge(run.status)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
