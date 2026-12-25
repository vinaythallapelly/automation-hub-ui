import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { PlannerSnapshot, SprintBoard, sprintApi } from './sprintApi';
import { OverviewTab } from './OverviewTab';
import { StoriesTab } from './StoriesTab';
import { WorkLogTab } from './WorkLogTab';
import { SprintCloseTab } from './SprintCloseTab';
import { SetupTab } from './SetupTab';
import { Badge, formatDate } from './ui';

type Tab = 'overview' | 'plan' | 'log' | 'close' | 'setup';
const TABS: [Tab, string][] = [['overview', 'Overview'], ['plan', 'Sprint Plan'], ['log', 'Work Log'], ['close', 'Sprint Close'], ['setup', 'Setup']];
const SELECTED_SPRINT_KEY = 'sprintManager.selectedSprintId';

export type RunAction = (action: () => Promise<unknown>, successMessage: string) => Promise<boolean>;

export type TabProps = {
  snapshot: PlannerSnapshot;
  board: SprintBoard | null;
  sprintId: number | null;
  team: string;
  run: RunAction;
  onTeamChange: (team: string) => void;
  onSprintChange: (sprintId: number) => void;
};

export const SprintManager: React.FC = () => {
  const [tab, setTab] = useState<Tab>('overview');
  const [snapshot, setSnapshot] = useState<PlannerSnapshot | null>(null);
  const [board, setBoard] = useState<SprintBoard | null>(null);
  const [sprintId, setSprintId] = useState<number | null>(() => Number(localStorage.getItem(SELECTED_SPRINT_KEY)) || null);
  const [team, setTeam] = useState('All');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  const refresh = useCallback(async (preferredSprintId?: number | null) => {
    const next = await sprintApi.snapshot();
    setSnapshot(next);
    const wanted = preferredSprintId ?? sprintId;
    const resolved = next.sprints.find(s => s.id === wanted)?.id
      ?? next.sprints.find(s => s.state === 'Active')?.id
      ?? next.sprints[0]?.id
      ?? null;
    setSprintId(resolved);
    setBoard(resolved === null ? null : await sprintApi.board(resolved));
  }, [sprintId]);

  useEffect(() => {
    refresh().catch(e => setError(e instanceof Error ? e.message : 'Could not load sprint data')).finally(() => setIsLoading(false));
    // Initial load only; later loads go through run().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (sprintId !== null) localStorage.setItem(SELECTED_SPRINT_KEY, String(sprintId));
  }, [sprintId]);

  const run: RunAction = useCallback(async (action, successMessage) => {
    setError('');
    setNotice('');
    try {
      await action();
      await refresh();
      setNotice(successMessage);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed');
      return false;
    }
  }, [refresh]);

  const changeSprint = (id: number) => {
    setError('');
    refresh(id).catch(e => setError(e instanceof Error ? e.message : 'Could not load sprint'));
  };

  const sprint = board?.sprint ?? null;
  const stateTone = sprint?.state === 'Active' ? 'green' : sprint?.state === 'Closed' ? 'slate' : 'blue';

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-xl bg-slate-900 text-white shadow-lg">
        <div className="flex flex-wrap items-center gap-4 px-5 py-4">
          <h1 className="text-lg font-semibold">Sprint Manager</h1>
          <label className="flex items-center gap-2 text-xs text-slate-300">Sprint
            <select value={sprintId ?? ''} onChange={e => changeSprint(Number(e.target.value))} className="rounded-md border border-slate-600 bg-slate-800 px-2 py-1.5 text-sm text-white">
              {snapshot?.sprints.length === 0 && <option value="">No sprints yet</option>}
              {snapshot?.sprints.map(s => <option key={s.id} value={s.id}>{s.name} ({formatDate(s.startDate)} – {formatDate(s.endDate)}){s.state ? ` · ${s.state}` : ''}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-300">Team
            <select value={team} onChange={e => setTeam(e.target.value)} className="rounded-md border border-slate-600 bg-slate-800 px-2 py-1.5 text-sm text-white">
              <option value="All">All Teams ({snapshot?.teams.length ?? 0})</option>
              {snapshot?.teams.map(t => <option key={t}>{t}</option>)}
            </select>
          </label>
          <button onClick={() => run(async () => undefined, 'Reloaded from server')} className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-slate-600 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800">
            <RefreshCw className="h-3.5 w-3.5" /> Reload
          </button>
        </div>
        <div className="flex flex-wrap gap-2 border-t border-slate-700 px-5 py-2 text-[11px] text-slate-300">
          <span className="rounded border border-slate-600 px-1.5 py-0.5">M Manual entry</span>
          <span className="rounded border border-slate-600 px-1.5 py-0.5">C Calculated</span>
          <span className="rounded border border-slate-600 px-1.5 py-0.5">Saved to Automation Hub DB</span>
        </div>
      </section>

      {sprint && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card px-4 py-3">
          <h2 className="text-xl font-semibold">{sprint.name}</h2>
          {sprint.state && <Badge tone={stateTone}>{sprint.state}</Badge>}
          <span className="text-sm text-muted-foreground">{formatDate(sprint.startDate)} → {formatDate(sprint.endDate)}</span>
          <span className="text-sm">Board working days: <b>{sprint.boardWorkingDays}</b>
            <span className="text-muted-foreground"> ({sprint.actualWorkingDays !== null ? `Actual, M · weekdays minus holidays ${sprint.workingDays}` : 'weekdays minus holidays, C'})</span>
          </span>
          <span className="ml-auto text-xs text-muted-foreground">Showing: <b>{team === 'All' ? 'All Teams' : team}</b></span>
        </div>
      )}

      <nav className="flex gap-1 border-b border-border">
        {TABS.map(([key, label]) => (
          <button key={key} onClick={() => setTab(key)} className={`border-b-2 px-4 py-2.5 text-sm font-medium ${tab === key ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{label}</button>
        ))}
      </nav>

      {error && <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      {notice && !error && <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</div>}
      {isLoading && <p className="text-sm text-muted-foreground">Loading sprint data…</p>}

      {snapshot && !isLoading && snapshot.sprints.length === 0 && tab !== 'setup' && (
        <div className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
          No sprint data yet. Open <button className="text-primary underline" onClick={() => setTab('setup')}>Setup</button> to import the workbook data or add a sprint.
        </div>
      )}

      {snapshot && (() => {
        const props: TabProps = { snapshot, board, sprintId, team, run, onTeamChange: setTeam, onSprintChange: changeSprint };
        if (tab === 'setup') return <SetupTab {...props} />;
        if (!board) return null;
        if (tab === 'overview') return <OverviewTab {...props} />;
        if (tab === 'plan') return <StoriesTab {...props} />;
        if (tab === 'log') return <WorkLogTab {...props} />;
        return <SprintCloseTab {...props} />;
      })()}
    </div>
  );
};
