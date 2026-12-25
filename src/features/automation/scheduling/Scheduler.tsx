import React, { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Calendar, Clock, Play, Plus, Power, PowerOff, Trash2, Workflow
} from 'lucide-react';
import { ScheduledJob } from '../../../lib/base44';
import { toast } from '../../../components/ui/Toast';
import { useApp } from '../../../components/AppContext';
import { TableSkeleton } from '../../../components/ui/Skeleton';
import { defaultRunSettings, effectiveSettings, getRunTargets, getSuiteSteps, getSuites, type SuiteRunOptions, HubSuite } from '../suites/suiteApi';
import { getEnvironments } from '../../../api/systemApi';
import { createSchedule, deleteSchedule, getSchedules, runScheduleNow, toggleSchedule, updateSchedule } from './scheduleApi';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

type JobKind = 'SUITE' | 'RETURN_PROCESS_V4';

const CRON_OPTIONS = [
  { value: '*/30 * * * * *', label: 'Every 30 seconds' },
  { value: '* * * * *', label: 'Every 1 minute' },
  { value: '*/5 * * * *', label: 'Every 5 minutes' },
  { value: '*/15 * * * *', label: 'Every 15 minutes' },
  { value: '*/30 * * * *', label: 'Every 30 minutes' },
  { value: '0 * * * *', label: 'Hourly' },
  { value: '0 0 * * *', label: 'Daily at midnight' },
  { value: '0 2 * * *', label: 'Nightly at 2:00 AM' }
];

type LastResult = {
  status?: string;
  env?: string;
  definition?: string;
  found?: number;
  started?: number;
  skipped?: number;
  failed?: number;
  stopped?: boolean;
  error?: string;
  detail?: string;
  runId?: string;
  items?: {
    processCode?: string;
    from?: string;
    next?: string;
    status?: string;
    detail?: string;
  }[];
};

function parseLastResult(raw?: string): LastResult | null {
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as LastResult;
  } catch {
    return { detail: raw };
  }
}

export const Scheduler: React.FC = () => {
  const { activeEnv } = useApp();
  const queryClient = useQueryClient();
  const location = useLocation();
  const draft = location.state as { suiteCode?: string; runSettings?: SuiteRunOptions } | null;
  const [runSettings, setRunSettings] = useState<SuiteRunOptions>(draft?.runSettings ?? defaultRunSettings);
  const runTargets = useQuery({ queryKey: ['run-targets'], queryFn: getRunTargets });
  const [createOpen, setCreateOpen] = useState(!!draft?.suiteCode);
  const [name, setName] = useState('');
  const [jobKind, setJobKind] = useState<JobKind>('SUITE');
  const [selectedSuiteId, setSelectedSuiteId] = useState(draft?.suiteCode ?? '');
  const [selectedEnvId, setSelectedEnvId] = useState('local');
  const [cronExpression, setCronExpression] = useState('0 * * * *');
  const [maxPerRun, setMaxPerRun] = useState(5);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const { data: jobs = [], isLoading: isLoadingJobs, isError: jobsError, refetch: refetchJobs } = useQuery<ScheduledJob[]>({
    queryKey: ['schedules'],
    queryFn: getSchedules,
    refetchInterval: query => {
      const rows = query.state.data || [];
      return rows.some(job => parseLastResult(job.last_result)?.status === 'RUNNING') ? 4000 : 15000;
    }
  });

  const { data: suites = [] } = useQuery<HubSuite[]>({
    queryKey: ['suites'],
    queryFn: getSuites
  });

  const suiteSteps = useQuery({
    queryKey: ['suite-steps', selectedSuiteId],
    queryFn: () => getSuiteSteps(selectedSuiteId),
    enabled: createOpen && jobKind === 'SUITE' && !!selectedSuiteId,
  });
  const needsProduct = suiteSteps.data?.some(step =>
    step.actionCode === 'FIND_STOREFRONT_PRODUCT' && !step.parameters?.sku && !step.parameters?.skuKey);
  const { data: environments = [] } = useQuery({
    queryKey: ['environments'],
    queryFn: getEnvironments
  });

  const returnJobs = useMemo(
    () => jobs.filter(job => job.job_kind === 'RETURN_PROCESS_V4'),
    [jobs]
  );

  const toggleJobMutation = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) => toggleSchedule(id, is_active),
    onMutate: async ({ id, is_active }) => {
      await queryClient.cancelQueries({ queryKey: ['schedules'] });
      const previous = queryClient.getQueryData<ScheduledJob[]>(['schedules']);
      queryClient.setQueryData<ScheduledJob[]>(['schedules'], jobs =>
        (jobs || []).map(job => (job.id === id ? { ...job, is_active } : job))
      );
      return { previous };
    },
    onSuccess: (data) => {
      toast.success(
        `Schedule "${data.name}" ${data.is_active ? 'enabled' : 'disabled'}`,
        data.job_kind === 'RETURN_PROCESS_V4'
          ? (data.is_active
            ? 'Cron will pick ERROR cag-return-process-v4 rows and start the next action'
            : 'Job stopped. Current HAC lookup may finish, then no more ticks run')
          : (data.is_active ? 'Backend will enqueue the suite on the cron' : 'Cron worker will skip this job')
      );
      queryClient.setQueryData<ScheduledJob[]>(['schedules'], jobs =>
        (jobs || []).map(job => (job.id === data.id ? data : job))
      );
    },
    onError: (error, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['schedules'], context.previous);
      }
      toast.error('Could not toggle schedule', error instanceof Error ? error.message : 'Request failed');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['schedules'] });
    }
  });

  const cronMutation = useMutation({
    mutationFn: ({ id, cronExpression }: { id: string; cronExpression: string }) =>
      updateSchedule(id, { cronExpression }),
    onSuccess: (data) => {
      toast.success(`Cron updated for "${data.name}"`, `Next run ${formatDateTime(data.next_run_at)}`);
      queryClient.invalidateQueries({ queryKey: ['schedules'] });
    },
    onError: (error) => {
      toast.error('Could not update cron', error instanceof Error ? error.message : 'Request failed');
    }
  });

  const createJobMutation = useMutation({
    mutationFn: createSchedule,
    onSuccess: (data) => {
      toast.success(`Schedule saved for "${data.name}"`,
        data.is_active ? `Next run ${formatDateTime(data.next_run_at)}` : 'Enable it when you are ready for recurring runs.');
      queryClient.invalidateQueries({ queryKey: ['schedules'] });
      setCreateOpen(false);
      setName('');
      setSelectedSuiteId('');
      setCronExpression('*/30 * * * * *');
      setJobKind('RETURN_PROCESS_V4');
    },
    onError: (error) => {
      toast.error('Could not create schedule', error instanceof Error ? error.message : 'Request failed');
    }
  });

  const runNowMutation = useMutation({
    mutationFn: runScheduleNow,
    onSuccess: (data) => {
      toast.success(`Started "${data.name}"`, 'Watch last run on this row. Suspend the job to stop after the current process.');
      queryClient.invalidateQueries({ queryKey: ['schedules'] });
      setExpandedId(data.id);
    },
    onError: (error) => {
      toast.error('Run now failed', error instanceof Error ? error.message : 'Request failed');
    }
  });

  const deleteJobMutation = useMutation({
    mutationFn: deleteSchedule,
    onSuccess: () => {
      toast.success('Schedule removed');
      queryClient.invalidateQueries({ queryKey: ['schedules'] });
    },
    onError: (error) => {
      toast.error('Could not delete schedule', error instanceof Error ? error.message : 'Request failed');
    }
  });

  const handleCreateJob = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.warning('Schedule name is required');
      return;
    }
    if (jobKind === 'SUITE' && !selectedSuiteId) {
      toast.warning('Select a test suite');
      return;
    }
    if (jobKind === 'SUITE' && (!suiteSteps.isSuccess || (needsProduct && !/^[A-Za-z0-9_-]+$/.test(runSettings.productCode?.trim() ?? '')))) {
      toast.warning(needsProduct ? 'Enter a valid test product code' : 'Wait for the suite steps to load');
      return;
    }
    createJobMutation.mutate({
      name: name.trim(),
      jobKind,
      suiteId: jobKind === 'SUITE' ? selectedSuiteId : undefined,
      environment: jobKind === 'SUITE' ? 'UAT' : selectedEnvId || activeEnv?.id || 'local',
      active: jobKind !== 'SUITE',
      runSettings: jobKind === 'SUITE' ? { ...runSettings, headless: true, inspectionSeconds: 0 } : undefined,
      cronExpression,
      maxPerRun: jobKind === 'RETURN_PROCESS_V4' ? maxPerRun : undefined
    });
  };

  const formatDateTime = (dateStr?: string) => {
    if (!dateStr) return 'Never';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return 'Never';
    return d.toLocaleString([], {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-foreground">Scheduler</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Cron jobs in automation-be. Enable <span className="font-semibold">Failed return-process-v4</span> to
            pick Hybris ERROR processes on <span className="font-mono">cag-return-process-v4</span> only and start
            the next action. Stop with Active → Suspended. Manual Return process stays on{' '}
            <Link to="/commerce/return-process" className="text-primary font-semibold hover:underline">
              Order Operations → Return process
            </Link>
            .
          </p>
        </div>
        <button
          onClick={() => {
            setSelectedSuiteId('');
            setRunSettings(defaultRunSettings);
            setSelectedEnvId(activeEnv?.id || environments[0]?.id || 'local');
            setJobKind('SUITE');
            setName('');
            setCronExpression('0 * * * *');
            setCreateOpen(true);
          }}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/95 shadow-md shadow-primary/20"
        >
          <Plus className="w-4 h-4" />
          Add schedule
        </button>
      </div>

      {returnJobs.length > 0 && (
        <section className="border rounded-xl bg-card p-4 space-y-2">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <Workflow className="w-4 h-4 text-primary" />
            Failed return-process-v4
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Only <span className="font-mono">cag-return-process-v4</span> in <span className="font-semibold">ERROR</span>.
            Same as Return process “Start next”. Toggle Active to run, Suspended to stop. Built-in job cannot be deleted.
          </p>
        </section>
      )}

      {isLoadingJobs ? (
        <TableSkeleton rows={4} />
      ) : jobsError && jobs.length === 0 ? (
        <p role="alert" className="text-sm text-rose-500">
          Could not load schedules. <button className="underline" onClick={() => void refetchJobs()}>Retry</button>
        </p>
      ) : jobs.length === 0 ? (
        <div className="border border-dashed rounded-xl p-12 text-center flex flex-col items-center justify-center bg-card/20">
          <Calendar className="w-10 h-10 text-muted-foreground/45 stroke-[1.5]" />
          <h4 className="text-sm font-semibold mt-4 text-foreground/80">No scheduled jobs</h4>
          <p className="text-xs text-muted-foreground mt-1 max-w-[320px]">
            Add a cron job for failed return-process-v4 or a test suite.
          </p>
        </div>
      ) : (
        <div className="border rounded-xl bg-card overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs text-left">
              <thead>
                <tr className="border-b bg-muted/40 font-bold text-muted-foreground">
                  <th className="p-4">Name</th>
                  <th className="p-4">Kind</th>
                  <th className="p-4">Target</th>
                  <th className="p-4">Cron</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Last run</th>
                  <th className="p-4">Next run</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {jobs.map(job => {
                  const result = parseLastResult(job.last_result);
                  const returnJob = job.job_kind === 'RETURN_PROCESS_V4';
                  const running = result?.status === 'RUNNING';
                  return (
                    <React.Fragment key={job.id}>
                      <tr
                        className="hover:bg-accent/30 cursor-pointer"
                        onClick={() => setExpandedId(expandedId === job.id ? null : job.id)}
                      >
                        <td className="p-4 font-bold text-foreground">
                          <div>{job.name}</div>
                          {job.built_in ? (
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mt-0.5">
                              Built-in
                            </div>
                          ) : null}
                        </td>
                        <td className="p-4">
                          {returnJob ? (
                            <span className="font-mono text-[11px]">cag-return-process-v4</span>
                          ) : (
                            job.suite_name
                          )}
                        </td>
                        <td className="p-4">
                          <span className="font-semibold uppercase">{job.environment_id}</span>
                          {returnJob && job.max_per_run ? (
                            <div className="text-[10px] text-muted-foreground">max {job.max_per_run}/tick</div>
                          ) : null}
                        </td>
                        <td className="p-4" onClick={e => e.stopPropagation()}>
                          <select
                            value={job.cron_expression}
                            onChange={e => cronMutation.mutate({ id: job.id, cronExpression: e.target.value })}
                            className="max-w-[180px] p-1.5 text-[11px] font-mono font-bold text-primary border rounded-lg bg-background"
                          >
                            {CRON_OPTIONS.some(option => option.value === job.cron_expression)
                              ? null
                              : <option value={job.cron_expression}>{job.cron_expression}</option>}
                            {CRON_OPTIONS.map(option => (
                              <option key={option.value} value={option.value}>{option.label}</option>
                            ))}
                          </select>
                        </td>
                        <td className="p-4" onClick={e => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={e => {
                              e.preventDefault();
                              e.stopPropagation();
                              toggleJobMutation.mutate({ id: job.id, is_active: !job.is_active });
                            }}
                            className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] font-bold ${
                              job.is_active
                                ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                                : 'bg-slate-500/10 text-slate-500 border border-slate-500/20'
                            }`}
                          >
                            {job.is_active ? <Power className="w-3 h-3" /> : <PowerOff className="w-3 h-3" />}
                            <span>{job.is_active ? 'Active' : 'Suspended'}</span>
                          </button>
                          {running ? (
                            <div className="text-[10px] font-bold text-amber-600 mt-1">
                              {job.is_active ? 'Running' : 'Stopping…'}
                            </div>
                          ) : result?.status ? (
                            <div className="text-[10px] text-muted-foreground mt-1">{result.status}</div>
                          ) : null}
                        </td>
                        <td className="p-4 text-muted-foreground">
                          <div>{formatDateTime(job.last_run_at)}</div>
                          {returnJob && result && result.status !== 'RUNNING' ? (
                            <div className="text-[10px] mt-0.5">
                              found {result.found ?? 0} · next {result.started ?? 0}
                              {(result.failed ?? 0) > 0 ? ` · fail ${result.failed}` : ''}
                            </div>
                          ) : null}
                        </td>
                        <td className="p-4 text-primary font-semibold">
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-primary/75" />
                            {job.is_active ? formatDateTime(job.next_run_at) : 'Suspended'}
                          </span>
                        </td>
                        <td className="p-4 text-right" onClick={e => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => runNowMutation.mutate(job.id)}
                              disabled={runNowMutation.isPending || running}
                              className="p-1.5 rounded-lg border text-muted-foreground hover:text-primary disabled:opacity-40"
                              title="Run now"
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                            {!job.built_in ? (
                              <button
                                onClick={() => {
                                  if (confirm(`Remove scheduled job "${job.name}"?`)) {
                                    deleteJobMutation.mutate(job.id);
                                  }
                                }}
                                className="p-1.5 rounded-lg border text-muted-foreground hover:text-rose-500"
                                title="Delete schedule"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                      {expandedId === job.id && result ? (
                        <tr className="bg-muted/20">
                          <td colSpan={8} className="p-4">
                            <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground mb-2">
                              Last run
                            </p>
                            {result.error ? (
                              <p className="text-xs text-rose-600 mb-2">{result.error}</p>
                            ) : null}
                            {result.detail && !result.items?.length ? (
                              <p className="text-xs text-muted-foreground">{result.detail}</p>
                            ) : null}
                            {result.runId && (
                              <Link className="text-xs font-semibold text-primary hover:underline"
                                to={`/automation/runs?run=${encodeURIComponent(result.runId)}`}>
                                View {result.runId} in Runs History
                              </Link>
                            )}
                            {result.items?.length ? (
                              <ul className="space-y-1">
                                {result.items.map((item, index) => (
                                  <li key={`${item.processCode}-${index}`} className="text-[11px] font-mono">
                                    <span className="font-bold">{item.status}</span>
                                    {' · '}
                                    {item.processCode}
                                    {item.from ? ` · ${item.from}` : ''}
                                    {item.next ? ` → ${item.next}` : ''}
                                    {item.detail ? ` · ${item.detail}` : ''}
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <p className="text-xs text-muted-foreground">
                                {returnJob
                                  ? 'No ERROR cag-return-process-v4 rows on the last tick.'
                                  : 'No extra detail for this suite run.'}
                              </p>
                            )}
                          </td>
                        </tr>
                      ) : null}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {createOpen && (
        <div
          className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setCreateOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border bg-card shadow-2xl overflow-hidden p-6 space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div>
              <h3 className="text-base font-bold text-foreground">Add schedule</h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {jobKind === 'RETURN_PROCESS_V4'
                  ? 'Picks ERROR cag-return-process-v4 only and starts the next action. Suspend the job to stop it.'
                  : 'The suite uses the backend’s configured storefront. Enable the schedule after saving to start recurring runs.'}
              </p>
            </div>
            <form onSubmit={handleCreateJob} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Job</label>
                <select
                  value={jobKind}
                  onChange={e => setJobKind(e.target.value as JobKind)}
                  className="w-full p-2 text-xs border rounded-lg bg-background"
                >
                  <option value="RETURN_PROCESS_V4">Failed return-process-v4 (next action)</option>
                  <option value="SUITE">Test suite</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Name</label>
                <input
                  type="text"
                  placeholder={jobKind === 'SUITE' ? 'e.g. Hourly storefront smoke checks' : 'e.g. Failed return-process-v4 next action'}
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="w-full p-2 text-xs border rounded-lg bg-background"
                />
              </div>
              {jobKind === 'SUITE' ? (
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Suite</label>
                  <select
                    value={selectedSuiteId}
                    onChange={e => {
                      setSelectedSuiteId(e.target.value);
                      const selected = suites.find(suite => suite.suiteCode === e.target.value);
                      setRunSettings({ ...selected?.runSettings, ...effectiveSettings(selected?.runSettings) });
                    }}
                    className="w-full p-2 text-xs border rounded-lg bg-background"
                  >
                    <option value="" disabled>Select suite…</option>
                    {suites.filter(suite => suite.active !== false && suite.stepCount !== 0 && (!suite.duplicateOf || suite.suiteCode === selectedSuiteId)).map(suite => (
                      <option key={suite.suiteId} value={suite.suiteCode}>{suite.suiteName} ({suite.suiteCode})</option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Max per tick</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={maxPerRun}
                    onChange={e => setMaxPerRun(Number(e.target.value) || 5)}
                    className="w-full p-2 text-xs border rounded-lg bg-background"
                  />
                </div>
              )}
              {jobKind === 'RETURN_PROCESS_V4' && <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Environment</label>
                <select
                  value={selectedEnvId}
                  onChange={e => setSelectedEnvId(e.target.value)}
                  className="w-full p-2 text-xs border rounded-lg bg-background"
                >
                  {(environments.length ? environments : [{ id: 'local', name: 'Local Hybris', slug: 'local' }]).map(env => (
                    <option key={env.id} value={env.id}>{env.name}</option>
                  ))}
                </select>
              </div>}
              {jobKind === 'SUITE' && needsProduct && (
                <label className="block text-sm">Test product code
                  <input required className="mt-1 w-full rounded-lg border bg-background p-2 text-sm"
                    value={runSettings.productCode ?? ''} onChange={e => setRunSettings({ ...runSettings, productCode: e.target.value })} />
                </label>
              )}
              {jobKind === 'SUITE' && (
                <details className="space-y-2 rounded-lg border p-2">
                  <summary className="cursor-pointer text-sm">Run settings · headless</summary>
                  {([
                    ['Storefront', 'storefrontTarget', 'storefronts'],
                    ['SAP HAC', 'hacTarget', 'hac'],
                    ['SAP Backoffice', 'backofficeTarget', 'backoffice'],
                  ] as const).map(([label, key, group]) => (
                    <label className="block text-xs" key={key}>{label}
                      <select className="ml-3 rounded border bg-background p-1" value={runSettings[key] ?? 'configured'}
                        onChange={e => setRunSettings({ ...runSettings, [key]: e.target.value })}>
                        {Object.entries(runTargets.data?.[group] ?? { configured: 'Configured default' })
                          .map(([id, url]) => <option key={id} value={id}>{id.toUpperCase()} · {url}</option>)}
                      </select>
                    </label>
                  ))}
                  <label className="block text-xs">Screenshots
                    <select className="ml-3 rounded border bg-background p-1" value={runSettings.screenshotMode ?? 'FAILURE'}
                      onChange={e => setRunSettings({ ...runSettings, screenshotMode: e.target.value as SuiteRunOptions['screenshotMode'] })}>
                      <option value="FAILURE">On failure</option><option value="ALL">Every step</option><option value="OFF">Off</option>
                    </select>
                  </label>
                  <label className="block text-xs">Video
                    <select className="ml-3 rounded border bg-background p-1"
                      value={runSettings.captureVideo === false ? 'OFF' : runSettings.retainVideoOnFailure !== false ? 'FAILURE' : 'ALL'}
                      onChange={e => setRunSettings({ ...runSettings, captureVideo: e.target.value !== 'OFF', retainVideoOnFailure: e.target.value === 'FAILURE' })}>
                      <option value="FAILURE">On failure</option><option value="ALL">Every run</option><option value="OFF">Off</option>
                    </select>
                  </label>
                  <label className="text-xs"><input type="checkbox" checked={runSettings.captureLogs ?? true}
                    onChange={e => setRunSettings({ ...runSettings, captureLogs: e.target.checked })} /> Step logs</label>
                </details>
              )}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Cron</label>
                <select
                  value={cronExpression}
                  onChange={e => setCronExpression(e.target.value)}
                  className="w-full p-2 text-xs border rounded-lg bg-background"
                >
                  {CRON_OPTIONS.map(option => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2.5 pt-4 border-t">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-lg border text-xs font-semibold">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createJobMutation.isPending}
                  className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold disabled:opacity-50"
                >
                  Save schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
