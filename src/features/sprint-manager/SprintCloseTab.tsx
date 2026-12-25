import React, { useState } from 'react';
import { ArrowRight, LockKeyhole } from 'lucide-react';
import type { TabProps } from './SprintManager';
import { sprintApi } from './sprintApi';
import { Badge, EmptyRow, Panel, Td, Th, buttonClass, formatMd, primaryButtonClass } from './ui';

export const SprintCloseTab: React.FC<TabProps> = ({ snapshot, board, run }) => {
  const [selected, setSelected] = useState<number[]>([]);
  const [targetSprintId, setTargetSprintId] = useState<number | null>(board?.nextSprint?.id ?? null);
  const [skipped, setSkipped] = useState<string[]>([]);
  if (!board) return null;

  const sprint = board.sprint;
  const laterSprints = snapshot.sprints.filter(s => s.startDate > sprint.startDate);
  const openStories = snapshot.stories.filter(story => story.sprintId === sprint.id && Object.values(story.left).some(left => left > 0));
  const isClosed = sprint.state === 'Closed';
  const toggle = (id: number) => setSelected(current => current.includes(id) ? current.filter(x => x !== id) : [...current, id]);

  const carryOver = async () => {
    if (!targetSprintId) return;
    const ok = await run(async () => {
      const result = await sprintApi.carryOver(sprint.id, targetSprintId, selected);
      setSkipped(result.skipped);
    }, 'Carry-over finished');
    if (ok) setSelected([]);
  };

  const setState = (state: string) => run(() => sprintApi.updateSprint(sprint.id, {
    name: sprint.name, startDate: sprint.startDate, endDate: sprint.endDate, actualWorkingDays: sprint.actualWorkingDays,
    state, notes: sprint.notes,
  }), `${sprint.name} marked ${state}`);

  return (
    <div className="space-y-4">
      <Panel title={`${sprint.name} close & carry-over`} subtitle="Leftover = team Plan − Covered on this sprint. Carry-over creates a Stories row on the target sprint with the leftover as its team plans. It never creates Work Log coverage."
        actions={isClosed
          ? <><Badge tone="slate">Closed</Badge><button className={buttonClass} onClick={() => setState('Active')}>Reopen</button></>
          : <button className={primaryButtonClass} onClick={() => window.confirm(`Mark ${sprint.name} as Closed?`) && setState('Closed')}><LockKeyhole className="h-4 w-4" /> Close {sprint.name}</button>}>
        <div className="grid gap-3 p-4 sm:grid-cols-4">
          {[['Plan', board.totals.plannedMd], ['Covered', board.totals.coveredMd], ['Plan left', board.totals.planLeftMd], ['Spillover out (logged)', board.totals.spilloverOutMd]].map(([label, value]) => (
            <div key={label as string} className="rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">{label as string}</p>
              <p className="text-lg font-semibold tabular-nums">{formatMd(value as number)} MD</p>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title={`Stories with leftover (${openStories.length})`} subtitle="Select stories to carry into a later sprint."
        actions={<>
          <select className="rounded-md border border-border bg-background px-2 py-1.5 text-sm" value={targetSprintId ?? ''} onChange={e => setTargetSprintId(Number(e.target.value) || null)}>
            <option value="">{laterSprints.length ? 'Pick target sprint' : 'Add a later sprint on Setup'}</option>
            {laterSprints.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button className={primaryButtonClass} disabled={!targetSprintId || selected.length === 0} onClick={carryOver}>
            <ArrowRight className="h-4 w-4" /> Carry {selected.length} to {snapshot.sprints.find(s => s.id === targetSprintId)?.name ?? '…'}
          </button>
        </>}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40"><tr>
              <Th><input type="checkbox" checked={openStories.length > 0 && selected.length === openStories.length} onChange={e => setSelected(e.target.checked ? openStories.map(s => s.id) : [])} /></Th>
              <Th>Requirement</Th><Th>Story</Th><Th>Leftover by team</Th><Th right>Left total</Th><Th>Already on target?</Th>
            </tr></thead>
            <tbody>
              {openStories.length === 0 && <EmptyRow colSpan={6}>Every planned team MD on this sprint is covered.</EmptyRow>}
              {openStories.map(story => {
                const onTarget = snapshot.stories.some(s => s.sprintId === targetSprintId && s.name === story.name);
                return (
                  <tr key={story.id} className="border-t border-border">
                    <Td><input type="checkbox" checked={selected.includes(story.id)} onChange={() => toggle(story.id)} /></Td>
                    <Td className="text-xs">{story.requirement}</Td>
                    <Td>{story.name}</Td>
                    <Td className="text-xs">{Object.entries(story.left).filter(([, left]) => left > 0).map(([t, left]) => `${t} ${formatMd(left)}`).join(' · ')}</Td>
                    <Td right className="font-medium text-amber-700">{formatMd(Object.values(story.left).filter(l => l > 0).reduce((a, b) => a + b, 0))}</Td>
                    <Td>{onTarget ? <Badge tone="blue">Yes</Badge> : <span className="text-xs text-muted-foreground">No</span>}</Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {skipped.length > 0 && (
          <div className="border-t border-border p-3 text-xs text-amber-800">
            <p className="font-medium">Skipped</p>
            <ul className="list-disc pl-5">{skipped.map(item => <li key={item}>{item}</li>)}</ul>
          </div>
        )}
      </Panel>
    </div>
  );
};
