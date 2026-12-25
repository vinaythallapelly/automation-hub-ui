import React, { useState } from 'react';
import { Plus, Save, Sparkles, Trash2, X } from 'lucide-react';
import { PlannerSnapshot, sprintApi } from './sprintApi';
import { Badge, Panel, Td, Th, buttonClass, formatMd, inputClass, primaryButtonClass, statusTone, toNumberOrNull } from './ui';

type SubtaskRowDraft = {
  team: string;
  jiraKey: string;
  title: string;
  plannedMd: string;
  allocatedMd: string;
};

const previewStatus = (planned: number, allocated: number) => {
  if (planned <= 0) return allocated > 0 ? 'In progress' : null;
  if (allocated >= planned - 1e-6) return 'Done';
  return allocated > 0 ? 'In progress' : 'To do';
};

export const QuickWorkEntry: React.FC<{
  snapshot: PlannerSnapshot;
  defaultSprintId: number | null;
  onCancel: () => void;
  onSaved: (storyId: number) => void;
  run: (action: () => Promise<unknown>, successMessage: string) => Promise<boolean>;
}> = ({ snapshot, defaultSprintId, onCancel, onSaved, run }) => {
  const defaultSprint = snapshot.sprints.find(s => s.id === defaultSprintId) ?? snapshot.sprints[0] ?? null;
  const [sprintId, setSprintId] = useState<number | null>(defaultSprint?.id ?? null);
  const [reqMode, setReqMode] = useState<'existing' | 'new'>(snapshot.requirements.length > 0 ? 'existing' : 'new');
  const [requirementId, setRequirementId] = useState<number | null>(snapshot.requirements[0]?.id ?? null);
  const [newReqName, setNewReqName] = useState('');
  const [newReqSpecUrl, setNewReqSpecUrl] = useState('');

  const [storyName, setStoryName] = useState('');
  const [storyKey, setStoryKey] = useState('');
  const [estimateMd, setEstimateMd] = useState('');
  const [notes, setNotes] = useState('');
  const [startDate, setStartDate] = useState(defaultSprint?.startDate ?? '');
  const [endDate, setEndDate] = useState(defaultSprint?.endDate ?? '');

  const [rows, setRows] = useState<SubtaskRowDraft[]>([
    { team: snapshot.teams[0] ?? 'SAP', jiraKey: '', title: '', plannedMd: '', allocatedMd: '' },
  ]);

  const onSprintChange = (id: number | null) => {
    setSprintId(id);
    const s = snapshot.sprints.find(x => x.id === id);
    if (s) {
      setStartDate(s.startDate);
      setEndDate(s.endDate);
    }
  };

  const addRow = () => {
    const used = new Set(rows.map(r => r.team));
    const nextTeam = snapshot.teams.find(t => !used.has(t)) ?? snapshot.teams[0];
    setRows(current => [...current, { team: nextTeam, jiraKey: '', title: '', plannedMd: '', allocatedMd: '' }]);
  };

  const updateRow = (index: number, patch: Partial<SubtaskRowDraft>) =>
    setRows(current => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const removeRow = (index: number) =>
    setRows(current => current.filter((_, i) => i !== index));

  const totalPlanned = rows.reduce((s, r) => s + (Number(r.plannedMd) || 0), 0);
  const totalAllocated = rows.reduce((s, r) => s + (Number(r.allocatedMd) || 0), 0);
  const totalLeft = Math.max(0, totalPlanned - totalAllocated);

  const saveAll = async () => {
    if (!sprintId) return;
    let createdStoryId: number | null = null;
    const ok = await run(async () => {
      // 1. Requirement (create or reuse)
      let reqId = requirementId;
      if (reqMode === 'new') {
        if (!newReqName.trim()) throw new Error('Enter a Requirement name');
        const req = await sprintApi.createRequirement(newReqName.trim(), newReqSpecUrl.trim() || null);
        reqId = req.id;
      }
      if (!reqId) throw new Error('Pick or create a Requirement');
      if (!storyName.trim()) throw new Error('Enter a Story name');

      // Validate no duplicate teams in subtask rows
      const activeRows = rows.filter(r => r.team);
      const teamSet = new Set<string>();
      for (const r of activeRows) {
        if (teamSet.has(r.team)) throw new Error(`Duplicate team "${r.team}" — use one row per team`);
        teamSet.add(r.team);
      }

      // 2. Story + team plans
      const plans: Record<string, number> = Object.fromEntries(snapshot.teams.map(t => [t, 0]));
      for (const r of activeRows) {
        plans[r.team] = Number(r.plannedMd) || 0;
      }
      const parsedEst = toNumberOrNull(estimateMd);
      const story = await sprintApi.createStory({
        requirementId: reqId,
        sprintId,
        name: storyName.trim(),
        storyKey: storyKey.trim() || null,
        teamSubtasks: null,
        estimateMd: parsedEst !== null ? parsedEst : (totalPlanned > 0 ? totalPlanned : null),
        status: null,
        blocker: null,
        notes: notes.trim() || null,
        plans,
      });
      createdStoryId = story.id;

      // 3. Subtasks + 4. Allocation (Work Log)
      for (const r of activeRows) {
        const planned = Number(r.plannedMd) || 0;
        const allocated = Number(r.allocatedMd) || 0;
        if (planned > 0 || allocated > 0 || r.jiraKey.trim() || r.title.trim()) {
          await sprintApi.updateSubtask(story.id, r.team, {
            team: r.team,
            jiraKey: r.jiraKey.trim() || null,
            title: r.title.trim() || null,
            status: null,
            plannedMd: planned,
          });
        }
        if (allocated > 0) {
          await sprintApi.createWorkLog({
            sprintId,
            entryType: 'Currently picked',
            storyId: story.id,
            startDate,
            endDate,
            team: r.team,
            coveredMd: allocated,
            notes: null,
          });
        }
      }
    }, `Saved "${storyName.trim()}" with ${rows.length} team subtask(s)`);

    if (ok && createdStoryId !== null) {
      onSaved(createdStoryId);
    }
  };

  return (
    <Panel
      title="Quick Work Entry — Single Place"
      subtitle="Enter Requirement, Story, Subtasks (Teams + Man-days Provided), and Sprint Allocation (Covered MD) together. Status updates automatically."
      actions={<>
        <button className={buttonClass} onClick={onCancel}><X className="h-4 w-4" /> Cancel</button>
        <button className={primaryButtonClass} onClick={saveAll} disabled={!sprintId || !storyName.trim()}>
          <Save className="h-4 w-4" /> Save All
        </button>
      </>}
    >
      <div className="space-y-4 p-4">
        {/* Step 1: Sprint & Requirement */}
        <div className="grid gap-3 md:grid-cols-4">
          <label className="text-xs text-muted-foreground">Sprint (M)
            <select className={inputClass} value={sprintId ?? ''} onChange={e => onSprintChange(Number(e.target.value) || null)}>
              {snapshot.sprints.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>

          <div className="md:col-span-3">
            <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
              <span>Requirement (M)</span>
              <div className="inline-flex rounded border border-border bg-muted/40 p-0.5 text-[11px]">
                <button type="button" onClick={() => setReqMode('existing')}
                  className={`rounded px-2 py-0.5 ${reqMode === 'existing' ? 'bg-background font-medium text-foreground shadow-sm' : 'text-muted-foreground'}`}>
                  Existing
                </button>
                <button type="button" onClick={() => setReqMode('new')}
                  className={`rounded px-2 py-0.5 ${reqMode === 'new' ? 'bg-background font-medium text-foreground shadow-sm' : 'text-muted-foreground'}`}>
                  + New Requirement
                </button>
              </div>
            </div>
            {reqMode === 'existing' ? (
              <select className={inputClass} value={requirementId ?? ''} onChange={e => setRequirementId(Number(e.target.value) || null)}>
                <option value="">Pick a requirement</option>
                {snapshot.requirements.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            ) : (
              <div className="grid gap-2 md:grid-cols-2">
                <input className={inputClass} value={newReqName} placeholder="New requirement name (e.g. Unified Cart)" onChange={e => setNewReqName(e.target.value)} />
                <input className={inputClass} value={newReqSpecUrl} placeholder="Confluence spec link (optional)" onChange={e => setNewReqSpecUrl(e.target.value)} />
              </div>
            )}
          </div>
        </div>

        {/* Step 2: Story */}
        <div className="grid gap-3 border-t border-border pt-3 md:grid-cols-4">
          <label className="text-xs text-muted-foreground md:col-span-2">Story Name (M)
            <input className={inputClass} value={storyName} placeholder="e.g. 16 - Checkout Promo Validation" onChange={e => setStoryName(e.target.value)} />
          </label>
          <label className="text-xs text-muted-foreground">Story Jira Key (L)
            <input className={inputClass} value={storyKey} placeholder="ISCCR-26500" onChange={e => setStoryKey(e.target.value)} />
          </label>
          <label className="text-xs text-muted-foreground">Estimate MD (blank = sum of subtasks)
            <input type="number" min="0" step="0.25" className={inputClass} value={estimateMd} placeholder={totalPlanned > 0 ? formatMd(totalPlanned) : '0.0'} onChange={e => setEstimateMd(e.target.value)} />
          </label>
        </div>

        {/* Step 3: Subtasks -> Teams, Man-days Provided, Allocation */}
        <div className="overflow-hidden rounded-lg border border-border">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-2">
            <div className="flex items-center gap-1.5 text-xs font-medium">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              <span>Subtasks — Teams, Man-days Provided & Sprint Allocation</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <label className="flex items-center gap-1">Window:
                <input type="date" className="rounded border border-border bg-background px-1.5 py-0.5 text-xs" value={startDate} onChange={e => setStartDate(e.target.value)} />
                <span>–</span>
                <input type="date" className="rounded border border-border bg-background px-1.5 py-0.5 text-xs" value={endDate} onChange={e => setEndDate(e.target.value)} />
              </label>
              <button type="button" className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-1 text-xs font-medium text-foreground hover:bg-muted"
                onClick={addRow} disabled={rows.length >= snapshot.teams.length}>
                <Plus className="h-3 w-3" /> Add Team
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/20">
                <tr>
                  <Th>Team (M)</Th>
                  <Th>Subtask Jira Key (L)</Th>
                  <Th>Subtask Title</Th>
                  <Th right>Man-days Provided (M)</Th>
                  <Th right>Allocated on Sprint (M)</Th>
                  <Th>Auto Status (C)</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => {
                  const planned = Number(row.plannedMd) || 0;
                  const allocated = Number(row.allocatedMd) || 0;
                  const st = previewStatus(planned, allocated);
                  return (
                    <tr key={idx} className="border-t border-border">
                      <Td className="w-36">
                        <select className={inputClass} value={row.team} onChange={e => updateRow(idx, { team: e.target.value })}>
                          {snapshot.teams.map(t => <option key={t}>{t}</option>)}
                        </select>
                      </Td>
                      <Td className="w-36">
                        <input className={inputClass} value={row.jiraKey} placeholder="ISCCR-..." onChange={e => updateRow(idx, { jiraKey: e.target.value })} />
                      </Td>
                      <Td className="min-w-48">
                        <input className={inputClass} value={row.title} placeholder="Optional subtask title" onChange={e => updateRow(idx, { title: e.target.value })} />
                      </Td>
                      <Td right className="w-36">
                        <input type="number" min="0" step="0.25" className={`${inputClass} text-right`} value={row.plannedMd} placeholder="0.0" onChange={e => updateRow(idx, { plannedMd: e.target.value })} />
                      </Td>
                      <Td right className="w-36">
                        <input type="number" min="0" step="0.25" className={`${inputClass} text-right`} value={row.allocatedMd} placeholder="0.0" onChange={e => updateRow(idx, { allocatedMd: e.target.value })} />
                      </Td>
                      <Td className="w-28">
                        {st ? <Badge tone={statusTone(st)}>{st}</Badge> : <span className="text-xs text-muted-foreground">Not planned</span>}
                      </Td>
                      <Td className="w-10">
                        {rows.length > 1 && (
                          <button type="button" title="Remove team row" className="text-muted-foreground hover:text-red-600" onClick={() => removeRow(idx)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/20 px-3 py-2 text-xs">
            <input className="w-full max-w-md rounded border border-border bg-background px-2 py-1 text-xs outline-none focus:border-primary"
              value={notes} placeholder="Optional story notes..." onChange={e => setNotes(e.target.value)} />
            <div className="flex items-center gap-4 font-mono">
              <span>Provided: <b>{formatMd(totalPlanned)} MD</b></span>
              <span className="text-emerald-700">Allocated: <b>{formatMd(totalAllocated)} MD</b></span>
              <span className={totalLeft > 0 ? 'text-amber-700' : 'text-muted-foreground'}>Left: <b>{formatMd(totalLeft)} MD</b></span>
            </div>
          </div>
        </div>
      </div>
    </Panel>
  );
};
