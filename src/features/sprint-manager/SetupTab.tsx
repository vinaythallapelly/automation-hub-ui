import React, { useRef, useState } from 'react';
import { Pencil, Plus, Save, Trash2, Upload, X } from 'lucide-react';
import type { TabProps } from './SprintManager';
import { ImportResult, SprintInput, sprintApi } from './sprintApi';
import { Badge, EmptyRow, Panel, Td, Th, buttonClass, formatDate, formatMd, inputClass, primaryButtonClass, toNumberOrNull } from './ui';

type SprintDraft = { id: number | null; input: SprintInput };
type HolidayDraft = { id: number | null; holidayDate: string; name: string; notes: string };

export const SetupTab: React.FC<TabProps> = ({ snapshot, sprintId, run }) => {
  const [sprintDraft, setSprintDraft] = useState<SprintDraft | null>(null);
  const [holidayDraft, setHolidayDraft] = useState<HolidayDraft | null>(null);
  const [requirementDraft, setRequirementDraft] = useState<{ id: number | null; name: string; specUrl: string } | null>(null);
  const [capacitySprintId, setCapacitySprintId] = useState<number | null>(sprintId);
  const [capacityDraft, setCapacityDraft] = useState<Record<string, string>>({});
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const capacityFor = (team: string) => snapshot.capacity.find(c => c.sprintId === capacitySprintId && c.team === team);
  const capacityDirty = Object.keys(capacityDraft).length > 0;

  const saveSprint = async () => {
    if (!sprintDraft) return;
    const ok = await run(
      () => sprintDraft.id === null ? sprintApi.createSprint(sprintDraft.input) : sprintApi.updateSprint(sprintDraft.id, sprintDraft.input),
      `Sprint "${sprintDraft.input.name}" saved`);
    if (ok) setSprintDraft(null);
  };

  const saveCapacity = async () => {
    if (!capacitySprintId) return;
    const ok = await run(async () => {
      for (const [team, value] of Object.entries(capacityDraft)) {
        const existing = capacityFor(team);
        if (value.trim() === '') {
          if (existing) await sprintApi.deleteCapacity(existing.id);
        } else {
          await sprintApi.saveCapacity({ sprintId: capacitySprintId, team, dailyMd: Number(value), notes: existing?.notes ?? null });
        }
      }
    }, 'Team capacity saved');
    if (ok) setCapacityDraft({});
  };

  const copyCapacityFrom = (sourceSprintId: number) => {
    const draft: Record<string, string> = {};
    snapshot.teams.forEach(team => {
      const source = snapshot.capacity.find(c => c.sprintId === sourceSprintId && c.team === team);
      if (source) draft[team] = String(source.dailyMd);
    });
    setCapacityDraft(draft);
  };

  const saveHoliday = async () => {
    if (!holidayDraft) return;
    const body = { holidayDate: holidayDraft.holidayDate, name: holidayDraft.name || null, notes: holidayDraft.notes || null };
    const ok = await run(() => holidayDraft.id === null ? sprintApi.createHoliday(body) : sprintApi.updateHoliday(holidayDraft.id, body), 'Holiday saved');
    if (ok) setHolidayDraft(null);
  };

  const saveRequirement = async () => {
    if (!requirementDraft) return;
    const ok = await run(() => requirementDraft.id === null ? sprintApi.createRequirement(requirementDraft.name, requirementDraft.specUrl || null) : sprintApi.updateRequirement(requirementDraft.id, requirementDraft.name, requirementDraft.specUrl || null), 'Requirement saved');
    if (ok) setRequirementDraft(null);
  };

  const importFile = async (file: File) => {
    let payload: unknown;
    try {
      payload = JSON.parse(await file.text());
    } catch {
      window.alert('The file is not valid JSON.');
      return;
    }
    if (!window.confirm('Import replaces every sprint, capacity, requirement, story, and Work Log row in the Sprint Manager database. Continue?')) return;
    await run(async () => setImportResult(await sprintApi.importPayload(payload)), `Imported ${file.name}`);
  };

  const otherSprintsWithCapacity = snapshot.sprints.filter(s => s.id !== capacitySprintId && snapshot.capacity.some(c => c.sprintId === s.id));

  return (
    <div className="space-y-4">
      <Panel title="Sprints" subtitle="Board working days = Actual Working Days when filled, otherwise weekdays minus holidays."
        actions={<button className={primaryButtonClass} onClick={() => setSprintDraft({ id: null, input: { name: '', startDate: '', endDate: '', actualWorkingDays: null, state: 'Planned', notes: null } })}><Plus className="h-4 w-4" /> Add sprint</button>}>
        {sprintDraft && (
          <div className="grid gap-3 border-b border-border bg-muted/20 p-4 md:grid-cols-7">
            <label className="text-xs text-muted-foreground">Sprint ID<input className={inputClass} value={sprintDraft.input.name} onChange={e => setSprintDraft({ ...sprintDraft, input: { ...sprintDraft.input, name: e.target.value } })} placeholder="Sprint 110" /></label>
            <label className="text-xs text-muted-foreground">Start<input type="date" className={inputClass} value={sprintDraft.input.startDate} onChange={e => setSprintDraft({ ...sprintDraft, input: { ...sprintDraft.input, startDate: e.target.value } })} /></label>
            <label className="text-xs text-muted-foreground">End<input type="date" className={inputClass} value={sprintDraft.input.endDate} onChange={e => setSprintDraft({ ...sprintDraft, input: { ...sprintDraft.input, endDate: e.target.value } })} /></label>
            <label className="text-xs text-muted-foreground">Actual Working Days<input type="number" min="0" step="0.5" className={inputClass} value={sprintDraft.input.actualWorkingDays ?? ''} onChange={e => setSprintDraft({ ...sprintDraft, input: { ...sprintDraft.input, actualWorkingDays: toNumberOrNull(e.target.value) } })} placeholder="blank = calculated" /></label>
            <label className="text-xs text-muted-foreground">State<select className={inputClass} value={sprintDraft.input.state ?? ''} onChange={e => setSprintDraft({ ...sprintDraft, input: { ...sprintDraft.input, state: e.target.value || null } })}><option value="">Not set</option>{snapshot.sprintStates.map(s => <option key={s}>{s}</option>)}</select></label>
            <label className="text-xs text-muted-foreground">Notes<input className={inputClass} value={sprintDraft.input.notes ?? ''} onChange={e => setSprintDraft({ ...sprintDraft, input: { ...sprintDraft.input, notes: e.target.value } })} /></label>
            <div className="flex items-end gap-2"><button className={buttonClass} onClick={() => setSprintDraft(null)}><X className="h-4 w-4" /></button><button className={primaryButtonClass} onClick={saveSprint}><Save className="h-4 w-4" /> Save</button></div>
          </div>
        )}
        <table className="w-full text-sm">
          <thead className="bg-muted/40"><tr><Th>Sprint</Th><Th>Start</Th><Th>End</Th><Th right>Calendar</Th><Th right>Working (C)</Th><Th right>Actual (M)</Th><Th right>Board days</Th><Th>State</Th><Th>Notes</Th><Th /></tr></thead>
          <tbody>
            {snapshot.sprints.length === 0 && <EmptyRow colSpan={10}>No sprints. Import the workbook data below or add one.</EmptyRow>}
            {snapshot.sprints.map(s => (
              <tr key={s.id} className="border-t border-border">
                <Td className="font-medium">{s.name}</Td><Td>{formatDate(s.startDate)}</Td><Td>{formatDate(s.endDate)}</Td>
                <Td right>{s.calendarDays}</Td><Td right>{s.workingDays}</Td><Td right>{s.actualWorkingDays ?? '—'}</Td><Td right className="font-semibold">{s.boardWorkingDays}</Td>
                <Td>{s.state ? <Badge tone={s.state === 'Active' ? 'green' : s.state === 'Closed' ? 'slate' : 'blue'}>{s.state}</Badge> : '—'}</Td>
                <Td className="text-xs text-muted-foreground">{s.notes}</Td>
                <Td className="whitespace-nowrap">
                  <button title="Edit sprint" className="mr-2 text-muted-foreground hover:text-primary" onClick={() => setSprintDraft({ id: s.id, input: { name: s.name, startDate: s.startDate, endDate: s.endDate, actualWorkingDays: s.actualWorkingDays, state: s.state, notes: s.notes } })}><Pencil className="h-4 w-4" /></button>
                  <button title="Delete sprint" className="text-muted-foreground hover:text-red-600" onClick={() => window.confirm(`Delete ${s.name}?`) && run(() => sprintApi.deleteSprint(s.id), `${s.name} deleted`)}><Trash2 className="h-4 w-4" /></button>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Team daily capacity" subtitle="Daily MD per team for one sprint. Blank removes the team's capacity row."
          actions={<>
            <select className="rounded-md border border-border bg-background px-2 py-1.5 text-sm" value={capacitySprintId ?? ''} onChange={e => { setCapacitySprintId(Number(e.target.value) || null); setCapacityDraft({}); }}>
              {snapshot.sprints.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            {otherSprintsWithCapacity.length > 0 && (
              <select className="rounded-md border border-border bg-background px-2 py-1.5 text-sm" value="" onChange={e => e.target.value && copyCapacityFrom(Number(e.target.value))}>
                <option value="">Copy from…</option>
                {otherSprintsWithCapacity.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            )}
            <button className={primaryButtonClass} disabled={!capacityDirty} onClick={saveCapacity}><Save className="h-4 w-4" /> Save capacity</button>
          </>}>
          <table className="w-full text-sm">
            <thead className="bg-muted/40"><tr><Th>Team</Th><Th right>Daily MD (M)</Th><Th right>Available (C)</Th><Th>Notes</Th></tr></thead>
            <tbody>
              {snapshot.teams.map(team => {
                const existing = capacityFor(team);
                const value = capacityDraft[team] ?? (existing ? String(existing.dailyMd) : '');
                const boardDays = snapshot.sprints.find(s => s.id === capacitySprintId)?.boardWorkingDays ?? 0;
                return (
                  <tr key={team} className="border-t border-border">
                    <Td className="font-medium">{team}</Td>
                    <Td right><input type="number" min="0" step="0.25" className={`${inputClass} w-24 text-right ${capacityDraft[team] !== undefined ? 'border-amber-400' : ''}`} value={value} placeholder="—" onChange={e => setCapacityDraft({ ...capacityDraft, [team]: e.target.value })} /></Td>
                    <Td right>{value === '' ? '—' : formatMd(Number(value) * boardDays)}</Td>
                    <Td className="text-xs text-muted-foreground">{existing?.notes}</Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>

        <div className="space-y-4">
          <Panel title="Holidays" subtitle="Weekday holidays reduce working days for sprints and Work Log windows."
            actions={<button className={buttonClass} onClick={() => setHolidayDraft({ id: null, holidayDate: '', name: '', notes: '' })}><Plus className="h-4 w-4" /> Add</button>}>
            {holidayDraft && (
              <div className="flex flex-wrap items-end gap-2 border-b border-border bg-muted/20 p-3">
                <label className="text-xs text-muted-foreground">Date<input type="date" className={inputClass} value={holidayDraft.holidayDate} onChange={e => setHolidayDraft({ ...holidayDraft, holidayDate: e.target.value })} /></label>
                <label className="text-xs text-muted-foreground">Name<input className={inputClass} value={holidayDraft.name} onChange={e => setHolidayDraft({ ...holidayDraft, name: e.target.value })} /></label>
                <button className={buttonClass} onClick={() => setHolidayDraft(null)}><X className="h-4 w-4" /></button>
                <button className={primaryButtonClass} onClick={saveHoliday}><Save className="h-4 w-4" /> Save</button>
              </div>
            )}
            <table className="w-full text-sm"><tbody>
              {snapshot.holidays.length === 0 && <EmptyRow colSpan={3}>No holidays.</EmptyRow>}
              {snapshot.holidays.map(h => (
                <tr key={h.id} className="border-t border-border first:border-t-0">
                  <Td>{formatDate(h.holidayDate)}</Td><Td>{h.name}</Td>
                  <Td className="whitespace-nowrap text-right">
                    <button title="Edit holiday" className="mr-2 text-muted-foreground hover:text-primary" onClick={() => setHolidayDraft({ id: h.id, holidayDate: h.holidayDate, name: h.name ?? '', notes: h.notes ?? '' })}><Pencil className="h-4 w-4" /></button>
                    <button title="Delete holiday" className="text-muted-foreground hover:text-red-600" onClick={() => run(() => sprintApi.deleteHoliday(h.id), 'Holiday deleted')}><Trash2 className="h-4 w-4" /></button>
                  </Td>
                </tr>
              ))}
            </tbody></table>
          </Panel>

          <Panel title="Requirements" subtitle="Stories and Work Log pick from this list. Renaming updates every story."
            actions={<button className={buttonClass} onClick={() => setRequirementDraft({ id: null, name: '', specUrl: '' })}><Plus className="h-4 w-4" /> Add</button>}>
            {requirementDraft && (
              <div className="flex items-end gap-2 border-b border-border bg-muted/20 p-3">
                <label className="flex-1 text-xs text-muted-foreground">Name<input className={inputClass} value={requirementDraft.name} onChange={e => setRequirementDraft({ ...requirementDraft, name: e.target.value })} /></label>
                <label className="flex-1 text-xs text-muted-foreground">Confluence spec link<input className={inputClass} value={requirementDraft.specUrl} placeholder="https://…" onChange={e => setRequirementDraft({ ...requirementDraft, specUrl: e.target.value })} /></label>
                <button className={buttonClass} onClick={() => setRequirementDraft(null)}><X className="h-4 w-4" /></button>
                <button className={primaryButtonClass} onClick={saveRequirement}><Save className="h-4 w-4" /> Save</button>
              </div>
            )}
            <table className="w-full text-sm"><tbody>
              {snapshot.requirements.map(r => (
                <tr key={r.id} className="border-t border-border first:border-t-0">
                  <Td>{r.name}{r.specUrl && <a href={r.specUrl} target="_blank" rel="noreferrer" className="ml-2 text-xs text-primary hover:underline">Spec</a>}</Td><Td right className="text-xs text-muted-foreground">{r.storyCount} stories</Td>
                  <Td className="whitespace-nowrap text-right">
                    <button title="Rename requirement" className="mr-2 text-muted-foreground hover:text-primary" onClick={() => setRequirementDraft({ id: r.id, name: r.name, specUrl: r.specUrl ?? '' })}><Pencil className="h-4 w-4" /></button>
                    <button title="Delete requirement" disabled={r.storyCount > 0} className="text-muted-foreground hover:text-red-600 disabled:opacity-30" onClick={() => run(() => sprintApi.deleteRequirement(r.id), 'Requirement deleted')}><Trash2 className="h-4 w-4" /></button>
                  </Td>
                </tr>
              ))}
            </tbody></table>
          </Panel>
        </div>
      </div>

      <Panel title="Import workbook data" subtitle="Load an import-payload.json produced by sprint-planner-importer. Replaces all Sprint Manager data."
        actions={<>
          <input ref={fileInput} type="file" accept="application/json,.json" className="hidden" onChange={e => { const file = e.target.files?.[0]; if (file) importFile(file); e.target.value = ''; }} />
          <button className={buttonClass} onClick={() => fileInput.current?.click()}><Upload className="h-4 w-4" /> Import JSON</button>
        </>}>
        {importResult ? (
          <div className="space-y-2 p-4 text-sm">
            <p>Loaded: {Object.entries(importResult.loaded).map(([k, v]) => `${k} ${v}`).join(' · ')}</p>
            {importResult.skipped.length > 0 && <ul className="list-disc pl-5 text-xs text-amber-800">{importResult.skipped.map(s => <li key={s}>{s}</li>)}</ul>}
          </div>
        ) : <p className="p-4 text-xs text-muted-foreground">No import run in this session.</p>}
      </Panel>
    </div>
  );
};
