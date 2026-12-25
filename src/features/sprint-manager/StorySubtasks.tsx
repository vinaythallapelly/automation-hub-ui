import React from 'react';
import { ExternalLink, PencilLine, Plus, Save, Trash2, X } from 'lucide-react';
import type { Coverage, PlannerSnapshot, StoryView, SubtaskInput, SubtaskView } from './sprintApi';
import { Badge, Panel, Td, Th, buttonClass, formatMd, inputClass, primaryButtonClass, statusTone, toNumberOrNull } from './ui';

export const JIRA_BROWSE_URL = 'https://changiairport.atlassian.net/browse/';

export const coverageClass: Record<Coverage, string> = {
  covered: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  partial: 'border-amber-300 bg-amber-50 text-amber-800',
  uncovered: 'border-red-300 bg-red-50 text-red-700',
  unplanned: 'border-transparent text-muted-foreground',
};

export const JiraLink: React.FC<{ jiraKey: string | null; className?: string }> = ({ jiraKey, className = '' }) =>
  jiraKey ? (
    <a href={`${JIRA_BROWSE_URL}${jiraKey}`} target="_blank" rel="noreferrer" className={`font-mono text-primary underline-offset-2 hover:underline ${className}`}>{jiraKey}</a>
  ) : <span className={`font-mono text-muted-foreground ${className}`}>no key</span>;

export const commitmentLabel = (story: StoryView) =>
  `${story.sprintName} · ${story.notes?.startsWith('Carried over from') ? 'Carry-over' : 'Planned'}`;


export const SubtaskStatusCell: React.FC<{ subtask: SubtaskView; label: string; onStatusChange: (subtask: SubtaskView, status: string | null) => void }> = ({ subtask, label, onStatusChange }) => {
  const blocked = subtask.status === 'Blocked';
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Badge tone={subtask.status ? statusTone(subtask.status) : 'slate'}>{subtask.status ?? 'Not planned'}</Badge>
      <button aria-label={label} title={blocked ? 'Remove Blocked; status follows allocation again' : 'Mark Blocked'}
        className={`rounded border px-1.5 py-0.5 text-[10px] ${blocked ? 'border-red-200 text-red-700 hover:bg-red-50' : 'border-border text-muted-foreground hover:bg-muted'}`}
        onClick={() => onStatusChange(subtask, blocked ? null : 'Blocked')}>
        {blocked ? 'Unblock' : 'Block'}
      </button>
    </span>
  );
};

export type SubtaskDraft = { storyId: number | null; isNew: boolean; input: SubtaskInput };

export const SubtaskEditor: React.FC<{
  draft: SubtaskDraft;
  snapshot: PlannerSnapshot;
  stories: StoryView[];
  onChange: (draft: SubtaskDraft) => void;
  onCancel: () => void;
  onSave: () => void;
}> = ({ draft, snapshot, stories, onChange, onCancel, onSave }) => {
  const story = snapshot.stories.find(s => s.id === draft.storyId);
  const usedTeams = new Set(story?.subtasks.map(s => s.team) ?? []);
  const patch = (change: Partial<SubtaskInput>) => onChange({ ...draft, input: { ...draft.input, ...change } });
  return (
    <Panel title={draft.isNew ? 'Add subtask' : `Edit ${draft.input.team} subtask`} subtitle="One subtask per team on a story. Planned MD is that team's plan; status follows Work Log coverage (Done when covered reaches planned). Only Blocked is set by hand."
      actions={<>
        <button className={buttonClass} onClick={onCancel}><X className="h-4 w-4" /> Cancel</button>
        <button className={primaryButtonClass} onClick={onSave} disabled={draft.storyId === null}><Save className="h-4 w-4" /> Save</button>
      </>}>
      <div className="grid gap-3 p-4 md:grid-cols-6">
        <label className="text-xs text-muted-foreground md:col-span-2">Story (M)
          <select className={inputClass} value={draft.storyId ?? ''} disabled={!draft.isNew} onChange={e => onChange({ ...draft, storyId: Number(e.target.value) || null })}>
            <option value="">Pick a story</option>
            {stories.map(s => <option key={s.id} value={s.id}>{s.name} ({s.sprintName})</option>)}
          </select>
        </label>
        <label className="text-xs text-muted-foreground">Team (M)
          <select className={inputClass} value={draft.input.team} disabled={!draft.isNew} onChange={e => patch({ team: e.target.value })}>
            {snapshot.teams.map(t => <option key={t} value={t} disabled={draft.isNew && usedTeams.has(t)}>{t}{draft.isNew && usedTeams.has(t) ? ' (exists)' : ''}</option>)}
          </select>
        </label>
        <label className="text-xs text-muted-foreground">Jira key (L)
          <input className={inputClass} value={draft.input.jiraKey ?? ''} placeholder="ISCCR-26088" onChange={e => patch({ jiraKey: e.target.value })} />
        </label>
        <label className="text-xs text-muted-foreground">Planned MD (M)
          <input type="number" min="0" step="0.25" className={inputClass} value={draft.input.plannedMd ?? ''} onChange={e => patch({ plannedMd: toNumberOrNull(e.target.value) })} />
        </label>
        <label className="text-xs text-muted-foreground">Status
          <select className={inputClass} value={draft.input.status === 'Blocked' ? 'Blocked' : ''} onChange={e => patch({ status: e.target.value || null })}>
            <option value="">Auto from allocation</option>
            <option value="Blocked">Blocked</option>
          </select>
        </label>
        <label className="text-xs text-muted-foreground md:col-span-6">Title
          <input className={inputClass} value={draft.input.title ?? ''} placeholder="e.g. SAP error code mapping for unavailable vouchers" onChange={e => patch({ title: e.target.value })} />
        </label>
      </div>
    </Panel>
  );
};

export const SubtasksPanel: React.FC<{
  story: StoryView;
  onAdd: () => void;
  onEdit: (subtask: SubtaskView) => void;
  onDelete: (subtask: SubtaskView) => void;
  onStatusChange: (subtask: SubtaskView, status: string | null) => void;
}> = ({ story, onAdd, onEdit, onDelete, onStatusChange }) => {
  const total = story.subtasksTotal;
  const donePercent = total ? (story.subtasksDone / total) * 100 : 0;
  return (
    <div className="mx-3 mb-3 overflow-hidden rounded-lg border border-border bg-background">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2.5">
        <p className="text-sm"><b>Subtasks</b> <span className="text-muted-foreground">{story.subtasksDone} of {total} subtasks Done · {formatMd(story.coveredTotal)} / {formatMd(story.plannedTotal)} MD covered</span></p>
        <button className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-muted" onClick={onAdd}><Plus className="h-3 w-3" /> Add Subtask</button>
      </div>
      <div className="mx-3 my-2 flex h-1.5 overflow-hidden rounded-full bg-amber-700/80">
        <div className="h-full bg-emerald-700" style={{ width: `${donePercent}%` }} />
      </div>
      <table className="w-full text-sm">
        <thead className="bg-muted/30"><tr>
          <Th>Work (Subtask & Jira link)</Th><Th>Team</Th><Th>Sprint · Commitment</Th><Th right>Planned (M)</Th><Th right>Covered (C)</Th><Th right>Left (C)</Th><Th>Status (C)</Th><Th>Edit</Th>
        </tr></thead>
        <tbody>
          {story.subtasks.length === 0 && <tr><td colSpan={8} className="px-3 py-4 text-center text-xs text-muted-foreground">No subtasks yet. Add one per team that works on this story.</td></tr>}
          {story.subtasks.map(subtask => (
            <tr key={subtask.team} className={`border-t border-border ${subtask.coverage === 'partial' ? 'bg-amber-50/40' : ''}`}>
              <Td>
                <span className="mr-1 text-muted-foreground">↳</span>
                <JiraLink jiraKey={subtask.jiraKey} className="text-xs" />
                <span className="ml-2">[{subtask.team}] {subtask.title ?? <span className="text-muted-foreground">No title</span>}</span>
                {subtask.jiraKey && <a href={`${JIRA_BROWSE_URL}${subtask.jiraKey}`} target="_blank" rel="noreferrer" className="ml-1 inline-block text-muted-foreground hover:text-primary"><ExternalLink className="h-3 w-3" /></a>}
              </Td>
              <Td className="font-medium">{subtask.team}</Td>
              <Td className="whitespace-nowrap text-xs">{commitmentLabel(story)}</Td>
              <Td right>{formatMd(subtask.plannedMd)}</Td>
              <Td right><span className={`rounded border px-1.5 py-0.5 font-mono text-xs ${coverageClass[subtask.coverage]}`}>{formatMd(subtask.coveredMd)}</span></Td>
              <Td right className={subtask.leftMd > 0 ? 'font-medium text-amber-700' : subtask.leftMd < 0 ? 'text-red-600' : 'text-muted-foreground'}>
                {subtask.leftMd > 0 ? `${formatMd(subtask.leftMd)} left` : subtask.leftMd < 0 ? `${formatMd(-subtask.leftMd)} over` : formatMd(0)}
              </Td>
              <Td>
                <SubtaskStatusCell subtask={subtask} label={`${subtask.team} subtask block toggle for ${story.name}`} onStatusChange={onStatusChange} />
              </Td>
              <Td className="whitespace-nowrap">
                <button title="Edit subtask" className="mr-2 text-muted-foreground hover:text-primary" onClick={() => onEdit(subtask)}><PencilLine className="h-4 w-4" /></button>
                <button title="Delete subtask" className="text-muted-foreground hover:text-red-600" onClick={() => onDelete(subtask)}><Trash2 className="h-3.5 w-3.5" /></button>
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
