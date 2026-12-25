import React, { useMemo, useState } from 'react';
import { AlertTriangle, CalendarRange, ExternalLink, Layers, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import type { TabProps } from './SprintManager';
import { InterruptionInput, InterruptionView, StoryView, SubtaskView, WorkLogInput, WorkLogView, sprintApi } from './sprintApi';
import { Badge, CheckBadge, EmptyRow, Panel, Td, Th, buttonClass, formatMd, formatShortDate, inputClass, primaryButtonClass, toNumberOrNull } from './ui';
import { JIRA_BROWSE_URL, JiraLink } from './StorySubtasks';

type WorkLogDraft = { id: number | null; requirementId: number | null; input: WorkLogInput };
type InterruptionDraft = { id: number | null; input: InterruptionInput };
type StatusFilter = 'All' | 'Not Started' | 'In Progress' | 'Blocked' | 'Done';
type ViewMode = 'grouped' | 'windows';

const autoStatusOf = (subtask: SubtaskView): Exclude<StatusFilter, 'All'> =>
  subtask.status === 'Done' ? 'Done'
    : subtask.status === 'Blocked' ? 'Blocked'
      : subtask.status === 'In progress' ? 'In Progress' : 'Not Started';

const autoStatusTone = (status: Exclude<StatusFilter, 'All'>) =>
  status === 'Done' ? 'green' : status === 'In Progress' ? 'amber' : status === 'Blocked' ? 'red' : 'slate';

const toWorkLogDraft = (row: WorkLogView): WorkLogDraft => ({
  id: row.id,
  requirementId: row.requirementId,
  input: {
    sprintId: row.sprintId, entryType: row.entryType, storyId: row.storyId, startDate: row.startDate,
    endDate: row.endDate, team: row.team, coveredMd: row.coveredMd, notes: row.notes,
  },
});

const toInterruptionDraft = (row: InterruptionView): InterruptionDraft => ({
  id: row.id,
  input: {
    sprintId: row.sprintId, team: row.team, reason: row.reason, divertedMd: row.divertedMd,
    incidentLink: row.incidentLink, impactedSubtask: row.impactedSubtask, notes: row.notes,
  },
});

export const WorkLogTab: React.FC<TabProps> = ({ snapshot, board, sprintId, team, run }) => {
  const [viewMode, setViewMode] = useState<ViewMode>('grouped');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [showAllSprints, setShowAllSprints] = useState(false);
  const [draft, setDraft] = useState<WorkLogDraft | null>(null);
  const [intDraft, setIntDraft] = useState<InterruptionDraft | null>(null);
  const [inlineCovered, setInlineCovered] = useState<Record<string, string>>({});
  const [inlineNote, setInlineNote] = useState<Record<string, string>>({});

  const specUrls = useMemo(() => new Map(snapshot.requirements.map(r => [r.id, r.specUrl])), [snapshot.requirements]);

  const stories = useMemo(() => snapshot.stories.filter(s => showAllSprints || s.sprintId === sprintId), [snapshot.stories, showAllSprints, sprintId]);
  const workLogRows = useMemo(() => snapshot.workLog.filter(r => (showAllSprints || r.sprintId === sprintId) && (team === 'All' || r.team === team)), [snapshot.workLog, showAllSprints, sprintId, team]);
  const interruptions = useMemo(() => (snapshot.interruptions ?? []).filter(i => (showAllSprints || i.sprintId === sprintId) && (team === 'All' || i.team === team)), [snapshot.interruptions, showAllSprints, sprintId, team]);

  // All delivery rows (one per story subtask matching the sprint/team filter)
  const allEntries = useMemo(() => stories.flatMap(story =>
    story.subtasks
      .filter(st => team === 'All' || st.team === team)
      .map(subtask => {
        const matchingLogs = snapshot.workLog.filter(w => w.storyId === story.id && w.sprintId === story.sprintId && w.team === subtask.team);
        return { story, subtask, status: autoStatusOf(subtask), logs: matchingLogs };
      })
  ), [stories, team, snapshot.workLog]);

  const counts = useMemo(() => ({
    All: allEntries.length,
    'Not Started': allEntries.filter(e => e.status === 'Not Started').length,
    'In Progress': allEntries.filter(e => e.status === 'In Progress').length,
    Blocked: allEntries.filter(e => e.status === 'Blocked').length,
    Done: allEntries.filter(e => e.status === 'Done').length,
  }), [allEntries]);

  const filteredEntries = useMemo(() =>
    statusFilter === 'All' ? allEntries : allEntries.filter(e => e.status === statusFilter),
    [allEntries, statusFilter]);

  const groupedByStory = useMemo(() => {
    const map = new Map<number, { story: StoryView; entries: typeof filteredEntries }>();
    for (const entry of filteredEntries) {
      let group = map.get(entry.story.id);
      if (!group) {
        group = { story: entry.story, entries: [] };
        map.set(entry.story.id, group);
      }
      group.entries.push(entry);
    }
    return Array.from(map.values());
  }, [filteredEntries]);

  // Top KPI totals
  const totalPlanned = allEntries.reduce((s, e) => s + e.subtask.plannedMd, 0);
  const totalCovered = allEntries.reduce((s, e) => s + e.subtask.coveredMd, 0);
  const totalLeft = Math.max(0, totalPlanned - totalCovered);
  const totalDiverted = interruptions.reduce((s, i) => s + i.divertedMd, 0);
  const teamsWithoutInterruptions = snapshot.teams.filter(t => !interruptions.some(i => i.team === t));

  const newWorkLogDraft = (story?: StoryView, teamName?: string): WorkLogDraft => ({
    id: null,
    requirementId: story?.requirementId ?? null,
    input: {
      sprintId: story?.sprintId ?? sprintId,
      entryType: story?.notes?.startsWith('Carried over from') ? 'Spillover' : 'Currently picked',
      storyId: story?.id ?? null,
      startDate: board?.sprint.startDate ?? '',
      endDate: board?.sprint.endDate ?? board?.sprint.startDate ?? '',
      team: teamName ?? (team === 'All' ? snapshot.teams[0] : team),
      coveredMd: null,
      notes: null,
    },
  });

  const newInterruptionDraft = (): InterruptionDraft => ({
    id: null,
    input: {
      sprintId, team: team === 'All' ? snapshot.teams[0] : team, reason: '', divertedMd: null,
      incidentLink: null, impactedSubtask: null, notes: null,
    },
  });

  const patchDraft = (change: Partial<WorkLogInput>) => setDraft(current => current && { ...current, input: { ...current.input, ...change } });
  const patchInt = (change: Partial<InterruptionInput>) => setIntDraft(current => current && { ...current, input: { ...current.input, ...change } });

  const storiesForRequirement = draft?.requirementId ? snapshot.stories.filter(s => s.requirementId === draft.requirementId) : [];
  const selectedStory = snapshot.stories.find(s => s.id === draft?.input.storyId);
  const selectedSprintName = snapshot.sprints.find(s => s.id === draft?.input.sprintId)?.name;

  const saveWorkLog = async () => {
    if (!draft) return;
    const ok = await run(
      () => draft.id === null ? sprintApi.createWorkLog(draft.input) : sprintApi.updateWorkLog(draft.id, draft.input),
      draft.id === null ? 'Delivery entry added' : 'Delivery entry saved');
    if (ok) setDraft(null);
  };

  const removeWorkLog = (row: WorkLogView) => {
    if (!window.confirm(`Delete the ${row.team} row for "${row.storyName}" (${formatMd(row.coveredMd)} MD)?`)) return;
    run(() => sprintApi.deleteWorkLog(row.id), 'Work Log row deleted');
  };

  const saveInterruption = async () => {
    if (!intDraft) return;
    const ok = await run(
      () => intDraft.id === null ? sprintApi.createInterruption(intDraft.input) : sprintApi.updateInterruption(intDraft.id, intDraft.input),
      intDraft.id === null ? 'Interruption logged' : 'Interruption updated');
    if (ok) setIntDraft(null);
  };

  const removeInterruption = (row: InterruptionView) => {
    if (!window.confirm(`Delete interruption "${row.reason}" (${formatMd(row.divertedMd)} MD)?`)) return;
    run(() => sprintApi.deleteInterruption(row.id), 'Interruption deleted');
  };

  // Inline quick-save for Covered MD / Note on a subtask row
  const commitInline = async (story: StoryView, subtask: SubtaskView, logs: WorkLogView[], newCoveredStr?: string, newNoteStr?: string) => {
    const key = `${story.id}-${subtask.team}`;
    const coveredVal = newCoveredStr !== undefined ? toNumberOrNull(newCoveredStr) : subtask.coveredMd;
    const existingLog = logs.length === 1 ? logs[0] : null;
    const noteVal = newNoteStr !== undefined ? (newNoteStr.trim() || null) : (existingLog?.notes ?? null);

    if (coveredVal === null || coveredVal < 0) return;
    if (Math.abs(coveredVal - subtask.coveredMd) < 1e-6 && noteVal === (existingLog?.notes ?? null)) {
      setInlineCovered(c => { const n = { ...c }; delete n[key]; return n; });
      setInlineNote(c => { const n = { ...c }; delete n[key]; return n; });
      return;
    }

    const sprint = snapshot.sprints.find(s => s.id === story.sprintId);
    if (!sprint) return;

    const ok = await run(async () => {
      if (existingLog) {
        if (coveredVal === 0) {
          await sprintApi.deleteWorkLog(existingLog.id);
        } else {
          await sprintApi.updateWorkLog(existingLog.id, {
            sprintId: existingLog.sprintId, entryType: existingLog.entryType, storyId: existingLog.storyId,
            startDate: existingLog.startDate, endDate: existingLog.endDate, team: existingLog.team,
            coveredMd: coveredVal, notes: noteVal,
          });
        }
      } else if (logs.length === 0 && coveredVal > 0) {
        await sprintApi.createWorkLog({
          sprintId: story.sprintId,
          entryType: story.notes?.startsWith('Carried over from') ? 'Spillover' : 'Currently picked',
          storyId: story.id,
          startDate: sprint.startDate,
          endDate: sprint.endDate,
          team: subtask.team,
          coveredMd: coveredVal,
          notes: noteVal,
        });
      } else if (logs.length > 1) {
        throw new Error('This subtask has multiple date-window rows. Switch to Date Windows to edit each window.');
      }
    }, `${subtask.team} covered MD updated`);

    if (ok) {
      setInlineCovered(c => { const n = { ...c }; delete n[key]; return n; });
      setInlineNote(c => { const n = { ...c }; delete n[key]; return n; });
    }
  };

  return (
    <div className="space-y-4">
      {/* Top 5 KPI cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <div className="rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
          <div className="text-xs text-muted-foreground">Total Planned (C)</div>
          <div className="mt-1 text-xl font-bold tabular-nums">{formatMd(totalPlanned)} <span className="text-sm font-medium text-muted-foreground">MD</span></div>
        </div>
        <div className="rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
          <div className="text-xs text-muted-foreground">Covered (C)</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-emerald-700">{formatMd(totalCovered)} <span className="text-sm font-medium">MD</span></div>
        </div>
        <div className="rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
          <div className="text-xs text-muted-foreground">Left (C)</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-amber-700">{formatMd(totalLeft)} <span className="text-sm font-medium">MD</span></div>
        </div>
        <div className="rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
          <div className="text-xs text-muted-foreground">Subtasks Done (C)</div>
          <div className="mt-1 text-xl font-bold tabular-nums">{counts.Done} <span className="text-sm font-normal text-muted-foreground">/ {counts.All}</span></div>
        </div>
        <div className="rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
          <div className="text-xs text-muted-foreground">Diverted (C)</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-amber-700">
            {interruptions.length > 0 ? <>{formatMd(totalDiverted)} <span className="text-sm font-medium">MD</span></> : <span className="text-base font-medium text-muted-foreground">Not logged</span>}
          </div>
        </div>
      </div>

      {/* Add / Edit Delivery Entry form */}
      {draft && (
        <Panel title={draft.id === null ? 'Add Delivery Entry' : 'Edit Delivery Entry'} subtitle="One row per team and date window. Covered MD is the total for the window."
          actions={<>
            <button className={buttonClass} onClick={() => setDraft(null)}><X className="h-4 w-4" /> Cancel</button>
            <button className={primaryButtonClass} onClick={saveWorkLog}><Save className="h-4 w-4" /> Save</button>
          </>}>
          <div className="grid gap-3 p-4 md:grid-cols-4">
            <label className="text-xs text-muted-foreground">Sprint (M)
              <select className={inputClass} value={draft.input.sprintId ?? ''} onChange={e => patchDraft({ sprintId: Number(e.target.value) || null })}>
                {snapshot.sprints.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label className="text-xs text-muted-foreground">Spillover or Currently picked (M)
              <select className={inputClass} value={draft.input.entryType} onChange={e => patchDraft({ entryType: e.target.value })}>
                {snapshot.entryTypes.map(t => <option key={t}>{t}</option>)}
              </select>
            </label>
            <label className="text-xs text-muted-foreground">Requirement (M)
              <select className={inputClass} value={draft.requirementId ?? ''} onChange={e => setDraft({ ...draft, requirementId: Number(e.target.value) || null, input: { ...draft.input, storyId: null } })}>
                <option value="">Pick a requirement first</option>
                {snapshot.requirements.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </label>
            <label className="text-xs text-muted-foreground">Story (M)
              <select className={inputClass} value={draft.input.storyId ?? ''} disabled={!draft.requirementId} onChange={e => patchDraft({ storyId: Number(e.target.value) || null })}>
                <option value="">{draft.requirementId ? (storiesForRequirement.length ? 'Pick a story' : 'No stories under this requirement') : 'Pick a requirement first'}</option>
                {storiesForRequirement.map(s => <option key={s.id} value={s.id}>{s.name}{s.sprintId !== draft.input.sprintId ? ` (${s.sprintName})` : ''}</option>)}
              </select>
            </label>
            <label className="text-xs text-muted-foreground">Start date (M)
              <input type="date" className={inputClass} value={draft.input.startDate} onChange={e => patchDraft({ startDate: e.target.value })} />
            </label>
            <label className="text-xs text-muted-foreground">End date (M)
              <input type="date" className={inputClass} value={draft.input.endDate} onChange={e => patchDraft({ endDate: e.target.value })} />
            </label>
            <label className="text-xs text-muted-foreground">Team (M)
              <select className={inputClass} value={draft.input.team} onChange={e => patchDraft({ team: e.target.value })}>
                {snapshot.teams.map(t => <option key={t}>{t}</option>)}
              </select>
            </label>
            <label className="text-xs text-muted-foreground">Covered MD (M)
              <input type="number" min="0" step="0.25" className={inputClass} value={draft.input.coveredMd ?? ''} onChange={e => patchDraft({ coveredMd: toNumberOrNull(e.target.value) })} />
            </label>
            <label className="text-xs text-muted-foreground md:col-span-4">Optional Note (M)
              <input className={inputClass} value={draft.input.notes ?? ''} onChange={e => patchDraft({ notes: e.target.value })} />
            </label>
            {selectedStory && (
              <p className="text-xs text-muted-foreground md:col-span-4">
                {selectedStory.name} on {selectedStory.sprintName}: {draft.input.team} plan {formatMd(selectedStory.plans[draft.input.team])} MD,
                covered {formatMd(selectedStory.covered[draft.input.team])} MD, left {formatMd(selectedStory.left[draft.input.team])} MD.
                {selectedStory.sprintId !== draft.input.sprintId && <span className="ml-1 text-amber-700">This story is on {selectedStory.sprintName}, not {selectedSprintName}. Check will flag it.</span>}
              </p>
            )}
          </div>
        </Panel>
      )}

      {/* Delivery Work Log */}
      <Panel title="Delivery Work Log" subtitle="Grouped by Requirement & Story. Enter Covered MD to update Left MD and Auto Status automatically."
        actions={<>
          <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 text-xs">
            <button onClick={() => setViewMode('grouped')} className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium ${viewMode === 'grouped' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'}`}>
              <Layers className="h-3.5 w-3.5" /> By Story
            </button>
            <button onClick={() => setViewMode('windows')} className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium ${viewMode === 'windows' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'}`}>
              <CalendarRange className="h-3.5 w-3.5" /> Date Windows ({workLogRows.length})
            </button>
          </div>
          <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={showAllSprints} onChange={e => setShowAllSprints(e.target.checked)} /> All sprints</label>
          <button className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            onClick={() => setDraft(newWorkLogDraft())} disabled={snapshot.stories.length === 0}>
            <Plus className="h-3.5 w-3.5" /> Add Delivery Entry
          </button>
        </>}>

        {viewMode === 'grouped' ? (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5">
              {(['All', 'Not Started', 'In Progress', 'Blocked', 'Done'] as StatusFilter[]).filter(pill => pill !== 'Blocked' || counts.Blocked > 0).map(pill => (
                <button key={pill} onClick={() => setStatusFilter(pill)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${statusFilter === pill ? 'border-slate-900 bg-slate-900 text-white' : 'border-border bg-background text-muted-foreground hover:bg-muted'}`}>
                  {pill} ({counts[pill]})
                </button>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/30">
                  <tr>
                    <Th>Sprint Worked In (M)</Th><Th>Team (M)</Th><Th>Subtask & Jira Link (M / L)</Th>
                    <Th right>Planned MD (C)</Th><Th right>Covered MD (M)</Th><Th right>Left MD (C)</Th>
                    <Th>Auto Status (C)</Th><Th>Optional Note (M)</Th><Th />
                  </tr>
                </thead>
                <tbody>
                  {groupedByStory.length === 0 && <EmptyRow colSpan={9}>No subtasks match this filter.</EmptyRow>}
                  {groupedByStory.map(({ story, entries }) => {
                    const specUrl = specUrls.get(story.requirementId);
                    const doneInGroup = entries.filter(e => e.status === 'Done').length;
                    const coveredInGroup = entries.reduce((s, e) => s + e.subtask.coveredMd, 0);
                    const plannedInGroup = entries.reduce((s, e) => s + e.subtask.plannedMd, 0);
                    return (
                      <React.Fragment key={story.id}>
                        <tr className="border-t border-border bg-muted/40">
                          <td colSpan={9} className="px-3 py-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="flex flex-wrap items-center gap-1.5 font-medium">
                                <span>{story.requirement}</span>
                                {specUrl && <a href={specUrl} target="_blank" rel="noreferrer" title="Confluence Spec" className="text-muted-foreground hover:text-primary"><ExternalLink className="h-3 w-3" /></a>}
                                <span className="text-muted-foreground">·</span>
                                <span className="text-primary">{story.name}</span>
                                {story.storyKey && <a href={`${JIRA_BROWSE_URL}${story.storyKey}`} target="_blank" rel="noreferrer" title={`Jira ${story.storyKey}`} className="text-muted-foreground hover:text-primary"><ExternalLink className="h-3 w-3" /></a>}
                              </div>
                              <div className="font-mono text-muted-foreground">
                                {doneInGroup} / {entries.length} Done · {formatMd(coveredInGroup)} / {formatMd(plannedInGroup)} MD
                              </div>
                            </div>
                          </td>
                        </tr>
                        {entries.map(({ subtask, status, logs }) => {
                          const key = `${story.id}-${subtask.team}`;
                          const coveredValue = inlineCovered[key] ?? (subtask.coveredMd > 0 ? String(subtask.coveredMd) : '');
                          const currentNote = logs.map(l => l.notes).filter(Boolean).join('; ');
                          const noteValue = inlineNote[key] ?? currentNote;
                          const isCarryOver = Boolean(story.notes?.startsWith('Carried over from'));
                          return (
                            <tr key={key} className="border-t border-border hover:bg-muted/10">
                              <Td className="whitespace-nowrap text-xs font-medium">{story.sprintName}</Td>
                              <Td className="whitespace-nowrap font-medium">{subtask.team}</Td>
                              <Td className="min-w-64">
                                <div className="flex items-center gap-2">
                                  <JiraLink jiraKey={subtask.jiraKey} className="text-xs shrink-0" />
                                  <span className="text-sm">{subtask.title ?? <span className="text-muted-foreground">[{subtask.team}] Subtask</span>}</span>
                                  {isCarryOver && <Badge tone="amber">Carry-in</Badge>}
                                  {subtask.jiraKey && <a href={`${JIRA_BROWSE_URL}${subtask.jiraKey}`} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-primary"><ExternalLink className="h-3 w-3" /></a>}
                                </div>
                              </Td>
                              <Td right className="font-mono">{formatMd(subtask.plannedMd)}</Td>
                              <Td right>
                                <input
                                  aria-label={`Covered MD for ${story.name} ${subtask.team}`}
                                  type="number" min="0" step="0.25"
                                  value={coveredValue}
                                  placeholder="Not logged"
                                  onChange={e => setInlineCovered(c => ({ ...c, [key]: e.target.value }))}
                                  onBlur={e => commitInline(story, subtask, logs, e.target.value, undefined)}
                                  onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                                  className="w-28 rounded-md border border-border bg-background px-2 py-1 text-right font-mono text-xs outline-none focus:border-primary"
                                />
                              </Td>
                              <Td right className={`font-mono text-xs font-medium ${subtask.leftMd > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                                {subtask.leftMd > 0 ? `${formatMd(subtask.leftMd)} left` : formatMd(0)}
                              </Td>
                              <Td><Badge tone={autoStatusTone(status)}>{status}</Badge></Td>
                              <Td className="min-w-44">
                                <input
                                  aria-label={`Note for ${story.name} ${subtask.team}`}
                                  value={noteValue}
                                  placeholder="Add note..."
                                  onChange={e => setInlineNote(c => ({ ...c, [key]: e.target.value }))}
                                  onBlur={e => commitInline(story, subtask, logs, undefined, e.target.value)}
                                  onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                                  className="w-full rounded border border-transparent bg-transparent px-1.5 py-0.5 text-xs text-muted-foreground hover:border-border focus:border-primary focus:bg-background focus:text-foreground focus:outline-none"
                                />
                              </Td>
                              <Td className="whitespace-nowrap">
                                <button title="Edit date window" className="text-muted-foreground hover:text-primary"
                                  onClick={() => setDraft(logs[0] ? toWorkLogDraft(logs[0]) : newWorkLogDraft(story, subtask.team))}>
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              </Td>
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40">
                <tr><Th>Sprint</Th><Th>Type</Th><Th>Requirement</Th><Th>Story</Th><Th>Dates</Th><Th>Team</Th><Th right>Covered</Th><Th right>Work days</Th><Th right>Daily MD</Th><Th right>Avg/day</Th><Th>Check</Th><Th>Notes</Th><Th /></tr>
              </thead>
              <tbody>
                {workLogRows.length === 0 && <EmptyRow colSpan={13}>No Work Log date windows for this filter.</EmptyRow>}
                {workLogRows.map(row => (
                  <tr key={row.id} className={`border-t border-border ${draft?.id === row.id ? 'bg-blue-50/60' : ''}`}>
                    <Td className="whitespace-nowrap text-xs">{row.sprintName}</Td>
                    <Td>{row.entryType === 'Spillover' ? <Badge tone="amber">Spillover</Badge> : <Badge tone="blue">Currently picked</Badge>}</Td>
                    <Td className="text-xs">{row.requirement}</Td>
                    <Td className="min-w-56">{row.storyName}</Td>
                    <Td className="whitespace-nowrap text-xs">{formatShortDate(row.startDate)} – {formatShortDate(row.endDate)}</Td>
                    <Td className="font-medium">{row.team}</Td>
                    <Td right className="font-semibold">{formatMd(row.coveredMd)}</Td>
                    <Td right>{row.workingDays}</Td>
                    <Td right>{formatMd(row.teamDailyMd)}</Td>
                    <Td right>{formatMd(row.averageMdPerDay)}</Td>
                    <Td><CheckBadge check={row.check} /></Td>
                    <Td className="max-w-56 truncate text-xs text-muted-foreground">{row.notes}</Td>
                    <Td className="whitespace-nowrap">
                      <button title="Edit row" className="mr-2 text-muted-foreground hover:text-primary" onClick={() => setDraft(toWorkLogDraft(row))}><Pencil className="h-4 w-4" /></button>
                      <button title="Delete row" className="text-muted-foreground hover:text-red-600" onClick={() => removeWorkLog(row)}><Trash2 className="h-4 w-4" /></button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Interruptions & Unplanned Effort */}
      <Panel title="Interruptions & Unplanned Effort"
        subtitle="Saving an interruption reduces team Net Delivery Capacity without altering subtask estimates or status. Record incident effort once (not in both tables)."
        actions={
          <button className={buttonClass} onClick={() => setIntDraft(newInterruptionDraft())}>
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" /> Log Interruption
          </button>
        }>
        {intDraft && (
          <div className="border-b border-border bg-muted/20 p-4">
            <div className="grid gap-3 md:grid-cols-4">
              <label className="text-xs text-muted-foreground">Sprint (M)
                <select className={inputClass} value={intDraft.input.sprintId ?? ''} onChange={e => patchInt({ sprintId: Number(e.target.value) || null })}>
                  {snapshot.sprints.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label className="text-xs text-muted-foreground">Team (M)
                <select className={inputClass} value={intDraft.input.team} onChange={e => patchInt({ team: e.target.value })}>
                  {snapshot.teams.map(t => <option key={t}>{t}</option>)}
                </select>
              </label>
              <label className="text-xs text-muted-foreground md:col-span-2">Reason / Category (M)
                <input className={inputClass} value={intDraft.input.reason} placeholder="e.g. Prod incident: IDoc queue timeout" onChange={e => patchInt({ reason: e.target.value })} />
              </label>
              <label className="text-xs text-muted-foreground">Man-days Diverted (M)
                <input type="number" min="0.25" step="0.25" className={inputClass} value={intDraft.input.divertedMd ?? ''} onChange={e => patchInt({ divertedMd: toNumberOrNull(e.target.value) })} />
              </label>
              <label className="text-xs text-muted-foreground">Incident Link (L)
                <input className={inputClass} value={intDraft.input.incidentLink ?? ''} placeholder="INC-884 or https://…" onChange={e => patchInt({ incidentLink: e.target.value })} />
              </label>
              <label className="text-xs text-muted-foreground">Impacted Subtask (M, opt.)
                <input className={inputClass} value={intDraft.input.impactedSubtask ?? ''} placeholder="Optional subtask name" onChange={e => patchInt({ impactedSubtask: e.target.value })} />
              </label>
              <label className="text-xs text-muted-foreground">Notes (M)
                <input className={inputClass} value={intDraft.input.notes ?? ''} placeholder="Optional context" onChange={e => patchInt({ notes: e.target.value })} />
              </label>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button className={buttonClass} onClick={() => setIntDraft(null)}><X className="h-4 w-4" /> Cancel</button>
              <button className={primaryButtonClass} onClick={saveInterruption}><Save className="h-4 w-4" /> Save Interruption</button>
            </div>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/30">
              <tr>
                <Th>Sprint (M)</Th><Th>Team (M)</Th><Th>Reason / Category (M)</Th><Th right>Man-days Diverted (M)</Th>
                <Th>Incident Link (L)</Th><Th>Impacted Subtask (M, opt.)</Th><Th>Notes (M)</Th><Th />
              </tr>
            </thead>
            <tbody>
              {interruptions.length === 0 && <EmptyRow colSpan={8}>No interruptions logged for this sprint.</EmptyRow>}
              {interruptions.map(row => (
                <tr key={row.id} className="border-t border-border">
                  <Td className="whitespace-nowrap text-xs font-medium">{row.sprintName}</Td>
                  <Td className="font-medium">{row.team}</Td>
                  <Td>{row.reason}</Td>
                  <Td right className="font-mono font-semibold text-amber-700">{formatMd(row.divertedMd)}</Td>
                  <Td className="text-xs">
                    {row.incidentLink ? (
                      row.incidentLink.startsWith('http')
                        ? <a href={row.incidentLink} target="_blank" rel="noreferrer" className="text-primary hover:underline">{row.incidentLink}</a>
                        : <span className="font-mono text-primary">{row.incidentLink}</span>
                    ) : '—'}
                  </Td>
                  <Td className="text-xs text-muted-foreground">{row.impactedSubtask ?? 'None'}</Td>
                  <Td className="max-w-56 truncate text-xs text-muted-foreground">{row.notes ?? '—'}</Td>
                  <Td className="whitespace-nowrap">
                    <button title="Edit interruption" className="mr-2 text-muted-foreground hover:text-primary" onClick={() => setIntDraft(toInterruptionDraft(row))}><Pencil className="h-3.5 w-3.5" /></button>
                    <button title="Delete interruption" className="text-muted-foreground hover:text-red-600" onClick={() => removeInterruption(row)}><Trash2 className="h-3.5 w-3.5" /></button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {teamsWithoutInterruptions.length > 0 && (
          <div className="border-t border-border bg-muted/20 px-4 py-2 text-xs text-muted-foreground">
            Teams with no interruption entries ({teamsWithoutInterruptions.join(', ')}) remain <b>Not logged</b> on Overview rather than 0.0.
          </div>
        )}
      </Panel>
    </div>
  );
};
