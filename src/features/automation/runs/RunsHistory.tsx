import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  History, CheckCircle2, XCircle, Clock, User, Terminal, ChevronDown, ChevronUp, Search, X, Download, Video, FileJson
} from 'lucide-react';
import { TestRun } from '../../../lib/base44';
import { cancelRun, deleteSelectedRuns, getRuns, rerunWithSettings } from './runApi';
import { toast } from '../../../components/ui/Toast';
import { TableSkeleton } from '../../../components/ui/Skeleton';

export const RunsHistory: React.FC = () => {
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const linkedRunId = params.get('run');
  const batchRunIds = params.getAll('batchRun');
  const [expandedRunId, setExpandedRunId] = useState<string | null>(linkedRunId);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState(linkedRunId || '');
  const [selectedRunIds, setSelectedRunIds] = useState<string[]>([]);

  const rerun = useMutation({
    mutationFn: rerunWithSettings,
    onSuccess: ({ runId }) => {
      setExpandedRunId(runId);
      setSearchQuery(runId);
      setStatusFilter('all');
      setParams({ run: runId });
      void queryClient.invalidateQueries({ queryKey: ['runs'] });
    },
    onError: (error) => toast.error('Could not rerun suite', error.message),
  });

  // Queries
  const { data: runs = [], isLoading, isError, refetch } = useQuery<TestRun[]>({
    queryKey: ['runs'],
    queryFn: getRuns,
    refetchInterval: (query) => {
      const list = query.state.data || [];
      return list.some(run => run.status === 'running' || run.status === 'queued') ? 4000 : 15000;
    }
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'passed':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-500 dark:text-emerald-400 border border-emerald-500/25">Passed</span>;
      case 'failed':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-500 dark:text-rose-400 border border-rose-500/25">Failed</span>;
      case 'running':
        return (
          <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/10 text-sky-500 dark:text-sky-400 border border-sky-500/25 animate-state-pulse">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-ping" />
            Running
          </span>
        );
      case 'queued':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-500 dark:text-amber-400 border border-amber-500/25">Queued</span>;
      default:
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-500/10 text-slate-500 border border-slate-500/25 uppercase">{status}</span>;
    }
  };

  const formatDuration = (ms: number) => {
    if (ms === 0) return '-';
    if (ms < 1000) return `${ms}ms`;
    const sec = Math.round(ms / 1000);
    if (sec < 60) return `${sec}s`;
    const min = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${min}m ${rem}s`;
  };

  const formatDateTime = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleString([], { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  const toggleExpand = (runId: string) => {
    setExpandedRunId(expandedRunId === runId ? null : runId);
  };

  // Filter runs
  const filteredRuns = runs.filter(run => {
    if (batchRunIds.length && !batchRunIds.includes(run.id)) return false;
    const matchesStatus = statusFilter === 'all' || run.status === statusFilter;
    const matchesSearch = (run.suite_name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
                          (run.environment_name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
                          (run.id || '').toLowerCase().includes(searchQuery.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  if (batchRunIds.length) filteredRuns.sort((left, right) => batchRunIds.indexOf(left.id) - batchRunIds.indexOf(right.id));

  const selectableIds = filteredRuns.map(run => run.id);
  const allFilteredSelected = selectableIds.length > 0
      && selectableIds.every(id => selectedRunIds.includes(id));

  const toggleSelected = (runId: string, checked: boolean) => {
      setSelectedRunIds(current => {
          if (checked) {
              return current.includes(runId) ? current : [...current, runId];
          }
          return current.filter(id => id !== runId);
      });
  };

  const clearSelectedMutation = useMutation({
    mutationFn: async (runIds: string[]) => {
      for (const runId of runIds) {
        const run = runs.find(item => item.id === runId);
        if (run?.status === 'running' || run?.status === 'queued') {
          try {
            await cancelRun(runId);
          } catch {
            /* still try delete */
          }
        }
      }
      return deleteSelectedRuns(runIds);
    },
    onSuccess: result => {
      const deleted = result.deleted?.length || 0;
      const skipped = result.skipped?.length || 0;
      toast.success(`Cleared ${deleted} selected run${deleted === 1 ? '' : 's'}${skipped ? `, skipped ${skipped}` : ''}`);
      queryClient.invalidateQueries({ queryKey: ['runs'] });
      setSelectedRunIds([]);
      setExpandedRunId(null);
    },
    onError: error => {
      toast.error('Failed to clear selected runs', error instanceof Error ? error.message : String(error));
    }
  });

  return (
    <div className="space-y-6">
      {batchRunIds.length > 0 && <p className="text-sm text-muted-foreground">
        Showing {batchRunIds.length} runs from this batch.{' '}
        <button type="button" className="text-primary underline" onClick={() => setParams({})}>Show all runs</button>
      </p>}
      {isError && (
        <p role="alert" className="text-sm text-rose-500">
          Could not refresh run history. <button className="underline" onClick={() => void refetch()}>Retry</button>
        </p>
      )}
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-foreground">Automation Runs History</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Audit history logs, assertions checklists, and execution logs generated by test suite triggers.
          </p>
        </div>
        
        {selectedRunIds.length > 0 && (
          <button
            onClick={() => {
              if (confirm(`Clear ${selectedRunIds.length} selected run${selectedRunIds.length === 1 ? '' : 's'}? Running runs are skipped.`)) {
                clearSelectedMutation.mutate(selectedRunIds);
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/20 text-rose-500 hover:bg-rose-50/50 dark:hover:bg-rose-950/20 text-xs font-semibold self-start transition-all"
          >
            <X className="w-3.5 h-3.5" />
            <span>Clear selected ({selectedRunIds.length})</span>
          </button>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-card/65 p-4 border rounded-xl shadow-sm">
        {/* Search Input */}
        <div className="relative w-full sm:max-w-xs">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search suite, environment, run ID..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs border rounded-lg bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
          />
        </div>

        {/* Status Filter */}
        <div className="flex gap-2 self-stretch sm:self-auto overflow-x-auto select-none">
          {['all', 'passed', 'failed', 'running', 'queued', 'cancelled', 'blocked'].map(status => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold capitalize transition-all ${
                statusFilter === status
                  ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                  : 'bg-card text-muted-foreground hover:text-foreground'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Runs Table */}
      {isLoading ? (
        <TableSkeleton rows={6} />
      ) : filteredRuns.length === 0 ? (
        <div className="border border-dashed rounded-xl p-12 text-center flex flex-col items-center justify-center bg-card/20">
          <History className="w-10 h-10 text-muted-foreground/45 stroke-[1.5]" />
          <h4 className="text-sm font-semibold mt-4 text-foreground/80">No execution runs found</h4>
          <p className="text-xs text-muted-foreground mt-1 max-w-[320px]">
            Launch suite runs or configure schedules to accumulate test validation telemetry reports here.
          </p>
        </div>
      ) : (
        <div className="border rounded-xl bg-card overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs text-left">
              <thead>
                <tr className="border-b bg-muted/40 font-bold text-muted-foreground">
                  <th className="p-4 w-6"></th>
                  <th className="p-4 w-8">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={event => {
                        if (event.target.checked) {
                          setSelectedRunIds(current => Array.from(new Set([...current, ...selectableIds])));
                        } else {
                          setSelectedRunIds(current => current.filter(id => !selectableIds.includes(id)));
                        }
                      }}
                      aria-label="Select filtered runs"
                    />
                  </th>
                  <th className="p-4">Suite Name</th>
                  <th className="p-4">Environment</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Pass / Fail</th>
                  <th className="p-4">Duration</th>
                  <th className="p-4">Triggered By</th>
                  <th className="p-4">Started At</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredRuns.map(run => {
                  const isExpanded = expandedRunId === run.id;
                  return (
                    <React.Fragment key={run.id}>
                      {/* Standard row */}
                      <tr 
                        onClick={() => toggleExpand(run.id)}
                        className={`hover:bg-accent/40 cursor-pointer transition-colors ${
                          isExpanded ? 'bg-accent/25' : ''
                        }`}
                      >
                        <td className="p-4">
                          {isExpanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
                        </td>
                        <td className="p-4" onClick={event => event.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={selectedRunIds.includes(run.id)}
                            onChange={event => toggleSelected(run.id, event.target.checked)}
                            aria-label={`Select ${run.id}`}
                          />
                        </td>
                        <td className="p-4 font-bold text-foreground">{run.suite_name}</td>
                        <td className="p-4">
                          <span className="font-semibold text-foreground/80 uppercase">{run.environment_name}</span>
                        </td>
                        <td className="p-4">{getStatusBadge(run.status)}</td>
                        <td className="p-4">
                          <span className="font-semibold font-mono">
                            {run.status === 'queued' || run.status === 'running' ? (
                              <span className="text-muted-foreground italic">{run.status === 'queued' ? 'Waiting for worker' : 'Running…'}</span>
                            ) : (
                              <>
                                <span className="text-emerald-500 font-bold">{run.passed_tests}</span>
                                <span className="text-muted-foreground/60 mx-1">/</span>
                                <span className={run.failed_tests > 0 ? 'text-rose-500 font-bold' : 'text-muted-foreground'}>{run.failed_tests}</span>
                              </>
                            )}
                          </span>
                        </td>
                        <td className="p-4 font-mono font-medium">{formatDuration(run.duration_ms)}</td>
                        <td className="p-4">
                          <span className="inline-flex items-center gap-1 capitalize px-2 py-0.5 rounded bg-muted font-medium">
                            {run.triggered_by === 'manual' ? <User className="w-3 h-3 text-primary" /> : <Clock className="w-3 h-3 text-amber-500" />}
                            {run.triggered_by}
                          </span>
                        </td>
                        <td className="p-4 text-muted-foreground">{formatDateTime(run.started_at)}</td>
                      </tr>

                      {/* Expanded Panel */}
                      {isExpanded && (
                        <tr>
                          <td colSpan={9} className="p-5 bg-muted/20 border-t border-b">
                            <div className="space-y-4 animate-in fade-in slide-in-from-top-2">
                              {/* Summary information */}
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className="p-3 border rounded-lg bg-card/60">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">Execution Details</span>
                                  <div className="mt-2 space-y-1 text-[11px]">
                                    <p><strong className="text-foreground">Run ID:</strong> <span className="font-mono text-muted-foreground">{run.id}</span></p>
                                    <p><strong className="text-foreground">Suite ID:</strong> <span className="font-mono text-muted-foreground">{run.suite_id}</span></p>
                                    {run.settings?.map(({ label, value }) => (
                                      <p key={label} className="break-all"><strong className="text-foreground">{label}</strong> <span className="text-muted-foreground">{value}</span></p>
                                    ))}
                                    <p><strong className="text-foreground">Trigger type:</strong> <span className="capitalize text-muted-foreground">{run.triggered_by}</span></p>
                                    {run.canRerun && (
                                      <button type="button" className="mt-2 text-primary underline" disabled={rerun.isPending}
                                        onClick={() => {
                                          if (window.confirm('Rerun the recorded steps against the same targets?')) rerun.mutate(run.id);
                                        }}>Rerun with same settings</button>
                                    )}
                                  </div>
                                </div>
                                <div className="p-3 border rounded-lg bg-card/60">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">Run Metrics</span>
                                  <div className="mt-2 space-y-1 text-[11px]">
                                    <p><strong className="text-foreground">Total Assertions:</strong> <span className="font-mono text-muted-foreground">{run.total_tests}</span></p>
                                    <p><strong className="text-foreground">Passed:</strong> <span className="font-mono text-emerald-500 font-bold">{run.passed_tests}</span></p>
                                    <p><strong className="text-foreground">Failed:</strong> <span className="font-mono text-rose-500 font-bold">{run.failed_tests}</span></p>
                                  </div>
                                </div>
                                <div className="p-3 border rounded-lg bg-card/60 flex flex-col justify-between">
                                  <div>
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">Export logs</span>
                                    <p className="text-[10px] text-muted-foreground mt-1">Download raw text formatting for external auditing.</p>
                                  </div>
                                  <button
                                    onClick={() => {
                                      const blob = new Blob([run.logs], { type: 'text/plain' });
                                      const url = URL.createObjectURL(blob);
                                      const a = document.createElement('a');
                                      a.href = url;
                                      a.download = `logs_${run.suite_name.toLowerCase().replace(/ /g, '_')}_${run.id}.log`;
                                      a.click();
                                      toast.success('Log output export downloaded');
                                    }}
                                    className="flex items-center justify-center gap-1.5 px-3 py-1.5 border rounded bg-card hover:bg-accent text-[11px] font-semibold text-foreground/80 mt-2 transition-colors self-start"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>Download .log file</span>
                                  </button>
                                </div>
                              </div>

                              {/* Split View: Steps assertions checklist and Console Logger */}
                              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                {/* Steps list */}
                                <div className="border rounded-lg bg-card p-4 space-y-3">
                                  <div className="flex items-center gap-1.5 border-b pb-2">
                                    <Terminal className="w-4 h-4 text-primary" />
                                    <h5 className="font-bold text-foreground text-xs uppercase tracking-wider">Step Assertions checklist</h5>
                                  </div>

                                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                                    {run.steps.length === 0 ? (
                                      <div className="text-center py-6 text-muted-foreground italic">
                                        Preparing execution steps list...
                                      </div>
                                    ) : (
                                      run.steps.map((step, idx) => (
                                        <div key={idx} className="flex justify-between items-start gap-4 p-2 border rounded bg-muted/10 text-[11px]">
                                          <div className="min-w-0 flex-1">
                                            <span className="font-semibold text-foreground truncate block">{step.name}</span>
                                            {step.logs && step.status !== 'failed' && (
                                              <span className="text-[10px] text-muted-foreground font-mono block mt-1 whitespace-pre-wrap">
                                                {step.logs}
                                              </span>
                                            )}
                                            {step.error && (
                                              <span className="text-[10px] text-rose-500 font-medium block mt-1 whitespace-pre-wrap">
                                                Err: {step.error}
                                              </span>
                                            )}
                                            {step.evidence_json_url && (
                                              <a
                                                href={step.evidence_json_url}
                                                target="_blank"
                                                rel="noreferrer"
                                                onClick={event => event.stopPropagation()}
                                                className="inline-flex items-center gap-1 mt-1 text-[10px] font-semibold text-primary hover:underline"
                                              >
                                                <FileJson className="w-3 h-3" />
                                                BCRS evidence JSON
                                              </a>
                                            )}
                                            {(step.screenshot_url || step.video_url || (step.extra_screenshot_urls && step.extra_screenshot_urls.length > 0)) && (
                                              <div className="flex items-center gap-2 mt-2 flex-wrap">
                                                {(step.extra_screenshot_urls && step.extra_screenshot_urls.length > 0
                                                  ? step.extra_screenshot_urls
                                                  : step.screenshot_url ? [step.screenshot_url] : []
                                                ).map(url => (
                                                  <a
                                                    key={url}
                                                    href={url}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="block"
                                                    onClick={event => event.stopPropagation()}
                                                  >
                                                    <img
                                                      src={url}
                                                      alt={`${step.name} evidence`}
                                                      className="h-16 w-28 object-cover rounded border bg-background"
                                                    />
                                                  </a>
                                                ))}
                                                {step.video_url && (
                                                  <a
                                                    href={step.video_url}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    onClick={event => event.stopPropagation()}
                                                    className="inline-flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-semibold text-foreground/80 hover:bg-accent"
                                                  >
                                                    <Video className="w-3 h-3" />
                                                    Video
                                                  </a>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                          <div className="flex-shrink-0 flex items-center gap-2">
                                            <span className="font-mono text-muted-foreground text-[10px]">{formatDuration(step.duration_ms)}</span>
                                            <span className="text-xs capitalize">{step.status}</span>
                                            {step.status === 'passed' ? (
                                              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                                            ) : step.status === 'failed' ? (
                                              <XCircle className="w-4 h-4 text-rose-500" />
                                            ) : step.status === 'running' ? (
                                              <span className="w-3.5 h-3.5 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                                            ) : (
                                              <span className="w-3.5 h-3.5 rounded-full border-2 border-muted border-dashed" />
                                            )}
                                          </div>
                                        </div>
                                      ))
                                    )}
                                  </div>
                                </div>

                                {/* Console log container */}
                                <div className="border rounded-lg bg-slate-950 p-4 font-mono text-[10px] text-slate-200 space-y-2 flex flex-col justify-between">
                                  <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2">
                                    <span className="font-bold text-slate-400 uppercase tracking-wider">Console Logger Output</span>
                                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400 font-mono uppercase">STDOUT</span>
                                  </div>

                                  <div className="h-60 overflow-y-auto pr-1 whitespace-pre-wrap leading-relaxed">
                                    {run.logs.split('\n').map((line, lIdx) => {
                                      let colorClass = 'text-slate-300';
                                      if (line.includes('SUCCESS') || line.includes('eligibleForBcrs=true')) colorClass = 'text-emerald-400 font-medium';
                                      else if (line.includes('ERROR') || line.includes('CRITICAL') || line.includes('FAIL=')) colorClass = 'text-rose-400 font-semibold';
                                      else if (line.includes('WARNING')) colorClass = 'text-amber-400';
                                      else if (line.includes('INFO')) colorClass = 'text-sky-400';

                                      return (
                                        <div key={lIdx} className={`py-0.5 pl-2 border-l border-transparent hover:bg-slate-900/65 ${colorClass}`}>
                                          {line}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
