import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink, Layers, ListTree, Plus, Save, SlidersHorizontal, Table2, Trash2, X } from 'lucide-react';
import type { TabProps } from './SprintManager';
import { Coverage, StoryInput, StoryView, SubtaskView, sprintApi } from './sprintApi';
import { Badge, EmptyRow, Panel, Td, Th, buttonClass, formatMd, inputClass, primaryButtonClass, statusTone, toNumberOrNull } from './ui';
import { JiraLink, SubtaskDraft, SubtaskEditor, SubtaskStatusCell, SubtasksPanel, commitmentLabel, coverageClass } from './StorySubtasks';
import { QuickWorkEntry } from './QuickWorkEntry';

type Draft = { id: number | null; input: StoryInput };
type InlinePatch = { status?: string | null; estimateMd?: number | null; plans?: Record<string, number> };
type ViewMode = 'grouped' | 'subtasks' | 'flat';
type Commitment = 'All' | 'Planned' | 'Carry-over';

const toDraft = (story: StoryView): Draft => ({
  id: story.id,
  input: {
    requirementId: story.requirementId, sprintId: story.sprintId, name: story.name, storyKey: story.storyKey,
    teamSubtasks: story.teamSubtasks, estimateMd: story.estimateMd, status: story.status, blocker: story.blocker,
    notes: story.notes, plans: { ...story.plans },
  },
});

const coverageOf = (plan: number, covered: number): Coverage =>
  plan <= 0 ? 'unplanned' : covered >= plan - 1e-6 ? 'covered' : covered > 0 ? 'partial' : 'uncovered';

const isCarryOver = (story: StoryView) => Boolean(story.notes?.startsWith('Carried over from'));

const storyStatusText = (story: StoryView) => {
  const status = story.derivedStatus ?? 'Not set';
  return story.subtasksTotal > 0 ? `${status} · ${story.subtasksDone}/${story.subtasksTotal}` : status;
};

export const StoriesTab: React.FC<TabProps> = ({ snapshot, board, sprintId, team, run, onTeamChange }) => {
  const [viewMode, setViewMode] = useState<ViewMode>('grouped');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [subtaskDraft, setSubtaskDraft] = useState<SubtaskDraft | null>(null);
  const [inlineEdits, setInlineEdits] = useState<Record<number, InlinePatch>>({});
  const [collapsed, setCollapsed] = useState<Record<number, boolean>>({});
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [showAllSprints, setShowAllSprints] = useState(false);
  const [requirementFilter, setRequirementFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [commitmentFilter, setCommitmentFilter] = useState<Commitment>('All');
  const teams = snapshot.teams;
  const specUrls = useMemo(() => new Map(snapshot.requirements.map(r => [r.id, r.specUrl])), [snapshot.requirements]);

  const effectiveStory = (story: StoryView): StoryView => {
    const patch = inlineEdits[story.id];
    if (!patch) return story;
    const plans = patch.plans ? { ...story.plans, ...patch.plans } : story.plans;
    const left: Record<string, number> = {};
    let plannedTotal = 0;
    let leftTotal = 0;
    for (const t of teams) {
      const p = plans[t] ?? 0;
      const c = story.covered[t] ?? 0;
      left[t] = p - c;
      plannedTotal += p;
      leftTotal += p - c;
    }
    return {
      ...story,
      status: patch.status !== undefined ? patch.status : story.status,
      estimateMd: patch.estimateMd !== undefined ? patch.estimateMd : story.estimateMd,
      plans,
      left,
      plannedTotal,
      leftTotal,
    };
  };

  const stories = useMemo(() => snapshot.stories
    .map(effectiveStory)
    .filter(story =>
      (showAllSprints || story.sprintId === sprintId)
      && (requirementFilter === 'All' || story.requirement === requirementFilter)
      && (statusFilter === 'All' || (statusFilter === 'Not set' ? !story.derivedStatus : story.derivedStatus === statusFilter))
      && (commitmentFilter === 'All' || (commitmentFilter === 'Carry-over') === isCarryOver(story))
      && (team === 'All' || (story.plans[team] ?? 0) > 0 || story.subtasks.some(s => s.team === team))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snapshot.stories, inlineEdits, showAllSprints, sprintId, requirementFilter, statusFilter, commitmentFilter, team]);

  const capacityImpact = useMemo(() => {
    if (!board) return [];
    const sprintStories = snapshot.stories.filter(s => s.sprintId === board.sprint.id).map(effectiveStory);
    return board.teams
      .map(tRow => {
        const planned = sprintStories.reduce((sum, s) => sum + (s.plans[tRow.team] ?? 0), 0);
        return { team: tRow.team, planned, available: tRow.availableMd };
      })
      .filter(item => item.planned > 0 || (team !== 'All' && item.team === team));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, snapshot.stories, inlineEdits, team]);

  const grouped = useMemo(() => {
    const map = new Map<number, { id: number; name: string; stories: StoryView[] }>();
    for (const story of stories) {
      let group = map.get(story.requirementId);
      if (!group) {
        group = { id: story.requirementId, name: story.requirement, stories: [] };
        map.set(story.requirementId, group);
      }
      group.stories.push(story);
    }
    return Array.from(map.values());
  }, [stories]);

  const subtaskRows = useMemo(() => stories.flatMap(story => story.subtasks
    .filter(subtask => team === 'All' || subtask.team === team)
    .map(subtask => ({ story, subtask }))), [stories, team]);

  const newDraft = (requirementId?: number): Draft => ({
    id: null,
    input: {
      requirementId: requirementId ?? snapshot.requirements[0]?.id ?? null, sprintId, name: '', storyKey: null,
      teamSubtasks: null, estimateMd: null, status: null, blocker: null, notes: null,
      plans: Object.fromEntries(teams.map(t => [t, 0])),
    },
  });

  const newSubtaskDraft = (story?: StoryView): SubtaskDraft => {
    const usedTeams = new Set(story?.subtasks.map(s => s.team) ?? []);
    const preferred = team !== 'All' && !usedTeams.has(team) ? team : teams.find(t => !usedTeams.has(t)) ?? teams[0];
    return { storyId: story?.id ?? null, isNew: true, input: { team: preferred, jiraKey: null, title: null, status: null, plannedMd: 0 } };
  };

  const editSubtaskDraft = (subtask: SubtaskView): SubtaskDraft => ({
    storyId: subtask.storyId, isNew: false,
    input: { team: subtask.team, jiraKey: subtask.jiraKey, title: subtask.title, status: subtask.status, plannedMd: subtask.plannedMd },
  });

  const patchDraft = (change: Partial<StoryInput>) => setDraft(current => current && { ...current, input: { ...current.input, ...change } });
  const planTotal = draft ? Object.values(draft.input.plans).reduce((t, v) => t + (Number(v) || 0), 0) : 0;

  const setInline = (storyId: number, change: InlinePatch) => {
    setInlineEdits(current => {
      const prev = current[storyId] ?? {};
      return {
        ...current,
        [storyId]: { ...prev, ...change, plans: change.plans ? { ...(prev.plans ?? {}), ...change.plans } : prev.plans },
      };
    });
  };

  const dirtyCount = Object.keys(inlineEdits).length;

  const saveInlineEdits = async () => {
    const entries = Object.entries(inlineEdits);
    if (entries.length === 0) return;
    const ok = await run(async () => {
      for (const [idStr, patch] of entries) {
        const id = Number(idStr);
        const orig = snapshot.stories.find(s => s.id === id);
        if (!orig) continue;
        await sprintApi.updateStory(id, {
          ...toDraft(orig).input,
          estimateMd: patch.estimateMd !== undefined ? patch.estimateMd : orig.estimateMd,
          status: patch.status !== undefined ? patch.status : orig.status,
          plans: patch.plans ? { ...orig.plans, ...patch.plans } : { ...orig.plans },
        });
      }
    }, `Saved inline edits for ${entries.length} story row(s)`);
    if (ok) setInlineEdits({});
  };

  const saveDraft = async () => {
    if (!draft) return;
    const ok = await run(
      () => draft.id === null ? sprintApi.createStory(draft.input) : sprintApi.updateStory(draft.id, draft.input),
      draft.id === null ? `Story "${draft.input.name}" added` : `Story "${draft.input.name}" saved`);
    if (ok) setDraft(null);
  };

  const saveSubtask = async () => {
    if (!subtaskDraft) return;
    const { storyId, isNew, input } = subtaskDraft;
    if (storyId === null) return;
    const ok = await run(
      () => isNew ? sprintApi.createSubtask(storyId, input) : sprintApi.updateSubtask(storyId, input.team, input),
      `${input.team} subtask saved`);
    if (ok) {
      setSubtaskDraft(null);
      setExpanded(current => ({ ...current, [storyId]: true }));
    }
  };

  const setSubtaskStatus = (subtask: SubtaskView, status: string | null) => {
    run(() => sprintApi.updateSubtask(subtask.storyId, subtask.team, { ...editSubtaskDraft(subtask).input, status }),
      status === 'Blocked' ? `${subtask.team} subtask blocked` : `${subtask.team} subtask unblocked`);
  };

  const deleteSubtask = (subtask: SubtaskView) => {
    if (!window.confirm(`Delete the ${subtask.team} subtask? Its planned MD on the story becomes 0.`)) return;
    run(() => sprintApi.deleteSubtask(subtask.storyId, subtask.team), `${subtask.team} subtask deleted`);
  };

  const remove = (story: StoryView) => {
    if (!window.confirm(`Delete "${story.name}" on ${story.sprintName}? Its subtasks and Work Log rows are deleted too.`)) return;
    run(() => sprintApi.deleteStory(story.id), `Story "${story.name}" deleted`);
  };

  const teamCell = (story: StoryView, t: string) => {
    const plan = story.plans[t] ?? 0;
    const covered = story.covered[t] ?? 0;
    const left = plan - covered;
    const coverage = coverageOf(plan, covered);
    return (
      <Td key={t} right className="text-xs">
        <div className={`inline-block rounded border px-1 py-0.5 ${coverageClass[coverage]}`}>
          <input
            aria-label={`${t} plan for ${story.name}`}
            type="number" min="0" step="0.25"
            value={plan === 0 ? '' : plan}
            placeholder="·"
            onChange={e => setInline(story.id, { plans: { [t]: Number(e.target.value) || 0 } })}
            className="w-12 rounded border border-transparent bg-transparent px-0.5 text-right text-xs font-semibold tabular-nums hover:border-current/30 focus:border-primary focus:bg-background focus:outline-none"
          />
          {plan > 0 && (
            <div className="text-[10px] font-medium">
              {coverage === 'covered' ? (left < 0 ? `${formatMd(-left)} over` : 'covered') : `${formatMd(left)} left`}
            </div>
          )}
        </div>
      </Td>
    );
  };

  const statusCell = (story: StoryView) => (
    <Td>
      {story.subtasksTotal > 0 ? (
        <Badge tone={statusTone(story.derivedStatus)}>{storyStatusText(story)}</Badge>
      ) : (
        <select
          aria-label={`Status for ${story.name}`}
          value={story.status ?? ''}
          onChange={e => setInline(story.id, { status: e.target.value || null })}
          className="rounded border border-border bg-background px-1.5 py-0.5 text-xs outline-none focus:border-primary"
        >
          <option value="">Not set</option>
          {snapshot.storyStatuses.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      )}
      {story.blocker && <div className="mt-1 max-w-40 text-[11px] text-red-700">{story.blocker}</div>}
    </Td>
  );

  const renderStoryRow = (story: StoryView, showRequirementCol: boolean) => {
    const isDirty = Boolean(inlineEdits[story.id]);
    const isOpen = Boolean(expanded[story.id]);
    const columnCount = teams.length + 7 + (showRequirementCol ? 1 : 0) + (showAllSprints ? 1 : 0);
    return (
      <React.Fragment key={story.id}>
        <tr className={`border-t border-border ${draft?.id === story.id ? 'bg-blue-50/60' : isDirty ? 'bg-amber-50/50' : isOpen ? 'bg-muted/20' : ''}`}>
          {showRequirementCol && <Td className="text-xs">{story.requirement}</Td>}
          <Td className="min-w-72">
            <div className="flex items-start gap-1.5">
              <button aria-label={isOpen ? 'Hide subtasks' : 'Show subtasks'} className="mt-0.5 text-muted-foreground hover:text-foreground"
                onClick={() => setExpanded(current => ({ ...current, [story.id]: !current[story.id] }))}>
                {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </button>
              <div>
                <div className="font-medium">
                  {story.name}
                  {story.storyKey && <a href={`https://changiairport.atlassian.net/browse/${story.storyKey}`} target="_blank" rel="noreferrer" className="ml-1 inline-block text-muted-foreground hover:text-primary"><ExternalLink className="h-3 w-3" /></a>}
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                  {story.storyKey && <span className="rounded border border-border bg-muted/40 px-1.5 py-0.5">Story: <JiraLink jiraKey={story.storyKey} /></span>}
                  <button className="rounded border border-border bg-muted/40 px-1.5 py-0.5 hover:bg-muted"
                    onClick={() => setExpanded(current => ({ ...current, [story.id]: !current[story.id] }))}>
                    {story.subtasksTotal} subtasks · {story.subtasksDone}/{story.subtasksTotal} done
                  </button>
                  {isCarryOver(story) && <Badge tone="amber">Carry-over</Badge>}
                </div>
              </div>
            </div>
          </Td>
          {showAllSprints && <Td className="whitespace-nowrap text-xs">{story.sprintName}</Td>}
          {statusCell(story)}
          <Td right>
            <input
              aria-label={`Estimate for ${story.name}`}
              type="number" min="0" step="0.25"
              value={story.estimateMd ?? ''}
              placeholder="—"
              onChange={e => setInline(story.id, { estimateMd: toNumberOrNull(e.target.value) })}
              className="w-16 rounded border border-transparent bg-transparent px-1 py-0.5 text-right text-sm tabular-nums hover:border-border focus:border-primary focus:bg-background focus:outline-none"
            />
          </Td>
          {teams.map(t => teamCell(story, t))}
          <Td right className="font-medium">{formatMd(story.plannedTotal)}</Td>
          <Td right className="text-emerald-700">{formatMd(story.coveredTotal)}</Td>
          <Td right className={story.leftTotal > 0 ? 'font-medium text-amber-700' : ''}>{formatMd(story.leftTotal)}</Td>
          <Td className="whitespace-nowrap">
            <button title="Adjust story details" className="mr-1.5 inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-muted" onClick={() => setDraft(toDraft(story))}>
              <SlidersHorizontal className="h-3 w-3" /> Adjust
            </button>
            <button title="Delete story" className="text-muted-foreground hover:text-red-600" onClick={() => remove(story)}>
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </Td>
        </tr>
        {isOpen && (
          <tr className="bg-muted/20">
            <td colSpan={columnCount} className="pt-0">
              <SubtasksPanel story={story}
                onAdd={() => setSubtaskDraft(newSubtaskDraft(story))}
                onEdit={subtask => setSubtaskDraft(editSubtaskDraft(subtask))}
                onDelete={deleteSubtask}
                onStatusChange={setSubtaskStatus} />
            </td>
          </tr>
        )}
      </React.Fragment>
    );
  };

  const storyHeader = (showRequirementCol: boolean) => (
    <tr>
      {showRequirementCol && <Th>Requirement</Th>}
      <Th>Story & Subtask Keys (M)</Th>{showAllSprints && <Th>Sprint</Th>}<Th>Story Status (C)</Th><Th right>Est. (M)</Th>
      {teams.map(t => <Th key={t} right className={team === t ? 'text-primary' : ''}>{t}</Th>)}
      <Th right>Plan (C)</Th><Th right>Covered (C)</Th><Th right>Left (C)</Th><Th>Adjust</Th>
    </tr>
  );

  const viewButton = (mode: ViewMode, label: string, Icon: typeof Layers) => (
    <button onClick={() => setViewMode(mode)} className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium ${viewMode === mode ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'}`}>
      <Icon className="h-3.5 w-3.5" /> {label}
    </button>
  );

  const selectClass = 'rounded-md border border-border bg-background px-2 py-1 text-xs';

  return (
    <div className="space-y-4">
      {dirtyCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-950">
          <span><b>Unsaved inline edits ({dirtyCount} {dirtyCount === 1 ? 'row' : 'rows'}):</b> Changes are local until saved.</span>
          <div className="flex items-center gap-2">
            <button className={buttonClass} onClick={() => setInlineEdits({})}>Cancel</button>
            <button className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-sm text-white hover:bg-slate-800" onClick={saveInlineEdits}>
              <Save className="h-3.5 w-3.5" /> Save Changes
            </button>
          </div>
        </div>
      )}

      <div className="space-y-3 rounded-xl border border-border bg-card p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
              onClick={() => { setQuickAddOpen(v => !v); setDraft(null); setSubtaskDraft(null); }}>
              <Plus className="h-4 w-4" /> Quick Add Work
            </button>
            <button className={buttonClass}
              onClick={() => { setDraft(newDraft()); setQuickAddOpen(false); }} disabled={snapshot.requirements.length === 0}>
              <Plus className="h-4 w-4" /> Add Story
            </button>
            <button className={buttonClass} onClick={() => setSubtaskDraft(newSubtaskDraft())} disabled={snapshot.stories.length === 0}>
              <Plus className="h-4 w-4" /> Add Subtask
            </button>
            <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 text-xs">
              {viewButton('grouped', 'By Requirement', Layers)}
              {viewButton('subtasks', 'Story Subtasks', ListTree)}
              {viewButton('flat', 'Flat Table', Table2)}
            </div>
          </div>

          {capacityImpact.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-muted-foreground">Capacity Impact (C):</span>
              {capacityImpact.map(item => {
                const over = item.available !== null && item.planned > item.available + 1e-6;
                return (
                  <span key={item.team} className={`rounded border px-2 py-0.5 font-mono ${over ? 'border-red-200 bg-red-50 font-semibold text-red-700' : 'border-border bg-muted/40 text-foreground'}`}>
                    {item.team}: {formatMd(item.planned)} / {item.available === null ? '—' : formatMd(item.available)} MD
                  </span>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">Filters:</span>
            <select className={selectClass} value={requirementFilter} onChange={e => setRequirementFilter(e.target.value)}>
              <option value="All">All Requirements</option>
              {snapshot.requirements.map(r => <option key={r.id}>{r.name}</option>)}
            </select>
            <select className={selectClass} value={team} onChange={e => onTeamChange(e.target.value)}>
              <option value="All">All Teams</option>
              {teams.map(t => <option key={t}>{t}</option>)}
            </select>
            <select className={selectClass} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="All">All Statuses</option>
              <option value="Not set">Not set</option>
              {snapshot.storyStatuses.map(s => <option key={s}>{s}</option>)}
            </select>
            <select className={selectClass} value={commitmentFilter} onChange={e => setCommitmentFilter(e.target.value as Commitment)}>
              <option value="All">All Commitment Types</option>
              <option value="Planned">Planned</option>
              <option value="Carry-over">Carry-over</option>
            </select>
            <label className="flex items-center gap-1.5 pl-1"><input type="checkbox" checked={showAllSprints} onChange={e => setShowAllSprints(e.target.checked)} /> All sprints</label>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
            <span>Coverage:</span>
            <span className={`rounded border px-1.5 py-0.5 ${coverageClass.covered}`}>Covered / Done</span>
            <span className={`rounded border px-1.5 py-0.5 ${coverageClass.partial}`}>Partial / Left</span>
            <span className={`rounded border px-1.5 py-0.5 ${coverageClass.uncovered}`}>Uncovered</span>
            <span>| Story Done = all subtasks Done</span>
          </div>
        </div>
      </div>

      {quickAddOpen && (
        <QuickWorkEntry
          snapshot={snapshot}
          defaultSprintId={sprintId}
          run={run}
          onCancel={() => setQuickAddOpen(false)}
          onSaved={storyId => {
            setQuickAddOpen(false);
            setExpanded(current => ({ ...current, [storyId]: true }));
          }}
        />
      )}

      {subtaskDraft && (
        <SubtaskEditor draft={subtaskDraft} snapshot={snapshot}
          stories={snapshot.stories.filter(s => showAllSprints || s.sprintId === sprintId)}
          onChange={setSubtaskDraft} onCancel={() => setSubtaskDraft(null)} onSave={saveSubtask} />
      )}

      {draft && (
        <Panel title={draft.id === null ? 'Add story' : `Adjust story: ${draft.input.name}`} subtitle="Story Name must be unique on the sprint. Work Log rows match by Story + Sprint + Team. Manage team subtasks from the story's Subtasks panel."
          actions={<>
            <button className={buttonClass} onClick={() => setDraft(null)}><X className="h-4 w-4" /> Cancel</button>
            <button className={primaryButtonClass} onClick={saveDraft}><Save className="h-4 w-4" /> Save</button>
          </>}>
          <div className="grid gap-3 p-4 md:grid-cols-4">
            <label className="text-xs text-muted-foreground">Requirement (M)
              <select className={inputClass} value={draft.input.requirementId ?? ''} onChange={e => patchDraft({ requirementId: Number(e.target.value) || null })}>
                <option value="">Pick a requirement</option>
                {snapshot.requirements.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </label>
            <label className="text-xs text-muted-foreground">Sprint (M)
              <select className={inputClass} value={draft.input.sprintId ?? ''} onChange={e => patchDraft({ sprintId: Number(e.target.value) || null })}>
                {snapshot.sprints.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label className="text-xs text-muted-foreground md:col-span-2">Story Name (M)
              <input className={inputClass} value={draft.input.name} onChange={e => patchDraft({ name: e.target.value })} placeholder="e.g. 7 - Error Messages in Not Available List" />
            </label>
            <label className="text-xs text-muted-foreground">Story ID (Jira)
              <input className={inputClass} value={draft.input.storyKey ?? ''} onChange={e => patchDraft({ storyKey: e.target.value })} placeholder="ISCCR-26055" />
            </label>
            <label className="text-xs text-muted-foreground">Estimate MD
              <input type="number" min="0" step="0.25" className={inputClass} value={draft.input.estimateMd ?? ''} onChange={e => patchDraft({ estimateMd: toNumberOrNull(e.target.value) })} />
            </label>
            <label className="text-xs text-muted-foreground">Manual status (used when no subtasks; Blocked always wins)
              <select className={inputClass} value={draft.input.status ?? ''} onChange={e => patchDraft({ status: e.target.value || null })}>
                <option value="">Not set</option>
                {snapshot.storyStatuses.map(s => <option key={s}>{s}</option>)}
              </select>
            </label>
            <label className="text-xs text-muted-foreground">Blocker (M)
              <input className={inputClass} value={draft.input.blocker ?? ''} onChange={e => patchDraft({ blocker: e.target.value })} placeholder="Only when Blocked" />
            </label>
            <label className="text-xs text-muted-foreground md:col-span-4">Notes
              <input className={inputClass} value={draft.input.notes ?? ''} onChange={e => patchDraft({ notes: e.target.value })} />
            </label>
            <div className="md:col-span-4">
              <p className="mb-1 text-xs text-muted-foreground">Team plans (MD). Planned total {formatMd(planTotal)}{draft.input.estimateMd !== null && Math.abs(planTotal - draft.input.estimateMd) > 1e-6 && <span className="ml-2 text-amber-700">differs from Estimate {formatMd(draft.input.estimateMd)}</span>}</p>
              <div className="grid grid-cols-4 gap-2 md:grid-cols-7">
                {teams.map(t => (
                  <label key={t} className="text-xs text-muted-foreground">{t}
                    <input type="number" min="0" step="0.25" className={inputClass} value={draft.input.plans[t] ?? 0}
                      onChange={e => patchDraft({ plans: { ...draft.input.plans, [t]: Number(e.target.value) || 0 } })} />
                  </label>
                ))}
              </div>
            </div>
          </div>
        </Panel>
      )}

      {viewMode === 'grouped' && (
        <div className="space-y-4">
          {grouped.length === 0 && (
            <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">No stories match. Add one or change the filters.</div>
          )}
          {grouped.map(group => {
            const isCollapsed = Boolean(collapsed[group.id]);
            const specUrl = specUrls.get(group.id);
            const est = group.stories.reduce((s, x) => s + (x.estimateMd ?? 0), 0);
            const plan = group.stories.reduce((s, x) => s + x.plannedTotal, 0);
            const covered = group.stories.reduce((s, x) => s + x.coveredTotal, 0);
            const left = group.stories.reduce((s, x) => s + x.leftTotal, 0);
            const missingEst = group.stories.filter(x => x.estimateMd === null).length;
            return (
              <section key={group.id} className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/30 px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button className="flex items-center gap-2 text-left" onClick={() => setCollapsed(c => ({ ...c, [group.id]: !c[group.id] }))}>
                      {isCollapsed ? <ChevronRight className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                      <span className="text-sm font-semibold">{group.name}</span>
                    </button>
                    {specUrl && <a href={specUrl} target="_blank" rel="noreferrer" title="Open Confluence spec" className="text-muted-foreground hover:text-primary"><ExternalLink className="h-3.5 w-3.5" /></a>}
                    <Badge tone="slate">{group.stories.length} {group.stories.length === 1 ? 'story' : 'stories'}</Badge>
                    {missingEst > 0 && <Badge tone="amber">{missingEst} missing est.</Badge>}
                    {specUrl && <a href={specUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">Confluence Spec <ExternalLink className="h-3 w-3" /></a>}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                    <span>Est: <b>{formatMd(est)}</b></span>
                    <span>Plan: <b>{formatMd(plan)}</b></span>
                    <span className="text-emerald-700">Covered: <b>{formatMd(covered)}</b></span>
                    <span className={left > 0 ? 'text-amber-700' : ''}>Left: <b>{formatMd(left)}</b></span>
                    <button className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-1 text-xs font-medium hover:bg-muted" onClick={() => setDraft(newDraft(group.id))}>
                      <Plus className="h-3 w-3" /> Add Story
                    </button>
                  </div>
                </div>
                {!isCollapsed && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/20">{storyHeader(false)}</thead>
                      <tbody>{group.stories.map(story => renderStoryRow(story, false))}</tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {viewMode === 'subtasks' && (
        <Panel title="Story Subtasks" subtitle="Every team subtask in the filtered stories. Status follows allocation from the Work Log; only Blocked is manual. Use Edit for key, title, and planned MD.">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40"><tr>
                <Th>Requirement</Th><Th>Story</Th><Th>Work (Subtask & Jira link)</Th><Th>Team</Th><Th>Sprint · Commitment</Th>
                <Th right>Planned (M)</Th><Th right>Covered (C)</Th><Th right>Left (C)</Th><Th>Status (C)</Th><Th>Edit</Th>
              </tr></thead>
              <tbody>
                {subtaskRows.length === 0 && <EmptyRow colSpan={10}>No subtasks match. Use Add Subtask to create one.</EmptyRow>}
                {subtaskRows.map(({ story, subtask }) => (
                  <tr key={`${story.id}-${subtask.team}`} className="border-t border-border">
                    <Td className="text-xs">{story.requirement}</Td>
                    <Td className="min-w-48 text-xs">{story.name}</Td>
                    <Td><JiraLink jiraKey={subtask.jiraKey} className="text-xs" /> <span className="ml-1">[{subtask.team}] {subtask.title ?? <span className="text-muted-foreground">No title</span>}</span></Td>
                    <Td className="font-medium">{subtask.team}</Td>
                    <Td className="whitespace-nowrap text-xs">{commitmentLabel(story)}</Td>
                    <Td right>{formatMd(subtask.plannedMd)}</Td>
                    <Td right><span className={`rounded border px-1.5 py-0.5 font-mono text-xs ${coverageClass[subtask.coverage]}`}>{formatMd(subtask.coveredMd)}</span></Td>
                    <Td right className={subtask.leftMd > 0 ? 'font-medium text-amber-700' : 'text-muted-foreground'}>{formatMd(subtask.leftMd)}</Td>
                    <Td>
                      <SubtaskStatusCell subtask={subtask} label={`${subtask.team} block toggle for ${story.name}`} onStatusChange={setSubtaskStatus} />
                    </Td>
                    <Td><button className="text-xs text-primary hover:underline" onClick={() => setSubtaskDraft(editSubtaskDraft(subtask))}>Edit</button></Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {viewMode === 'flat' && (
        <Panel title="Sprint Plan — Flat Table" subtitle="Edit Estimate or a team plan inline, then Save Changes. Expand a story to work on its subtasks.">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40">{storyHeader(true)}</thead>
              <tbody>
                {stories.length === 0 && <EmptyRow colSpan={teams.length + 9}>No stories match. Add one or change the filters.</EmptyRow>}
                {stories.map(story => renderStoryRow(story, true))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
};
