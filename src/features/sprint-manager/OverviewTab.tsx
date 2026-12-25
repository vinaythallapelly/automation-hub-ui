import React, { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { TabProps } from './SprintManager';
import type { StoryView, SubtaskView, WorkLogView } from './sprintApi';
import { Badge, CheckBadge, EmptyRow, Panel, Td, Th, formatMd, formatShortDate, statusTone } from './ui';
import { JIRA_BROWSE_URL, JiraLink } from './StorySubtasks';

type DrillKind = 'committed' | 'completed' | 'open' | 'blocked';
type Drill = { team: string; kind: DrillKind } | null;

const SpillTable: React.FC<{
  rows: WorkLogView[];
  storiesById: Map<number, StoryView>;
  specUrls: Map<number, string | null>;
  empty: string;
}> = ({ rows, storiesById, specUrls, empty }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm">
      <thead className="bg-muted/40">
        <tr><Th>Requirement (L)</Th><Th>Story / Ticket (L)</Th><Th>Team</Th><Th>Dates</Th><Th right>Covered</Th></tr>
      </thead>
      <tbody>
        {rows.length === 0 && <EmptyRow colSpan={5}>{empty}</EmptyRow>}
        {rows.map(row => {
          const story = storiesById.get(row.storyId);
          const specUrl = specUrls.get(row.requirementId);
          return (
            <tr key={row.id} className="border-t border-border">
              <Td className="text-xs">
                {row.requirement}
                {specUrl && <a href={specUrl} target="_blank" rel="noreferrer" title="Confluence Spec" className="ml-1 inline-block text-muted-foreground hover:text-primary"><ExternalLink className="h-3 w-3" /></a>}
              </Td>
              <Td className="min-w-48 text-xs">
                {story?.storyKey && <span className="mr-1.5"><JiraLink jiraKey={story.storyKey} /></span>}
                <span>{row.storyName}</span>
              </Td>
              <Td className="font-medium">{row.team}</Td>
              <Td className="whitespace-nowrap text-xs text-muted-foreground">{formatShortDate(row.startDate)} – {formatShortDate(row.endDate)}</Td>
              <Td right className="font-mono font-medium">{formatMd(row.coveredMd)}</Td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

export const OverviewTab: React.FC<TabProps> = ({ snapshot, board, team }) => {
  const [drill, setDrill] = useState<Drill>(null);
  if (!board) return null;

  const specUrls = new Map(snapshot.requirements.map(r => [r.id, r.specUrl]));
  const storiesById = new Map(snapshot.stories.map(s => [s.id, s]));
  const teamRows = board.teams.filter(row => team === 'All' || row.team === team);
  const sum = (pick: (row: typeof teamRows[number]) => number | null) => teamRows.reduce((total, row) => total + (pick(row) ?? 0), 0);
  const hasAvailable = teamRows.some(row => row.availableMd !== null);

  const sprintStories = snapshot.stories.filter(story => story.sprintId === board.sprint.id);
  const visibleStories = sprintStories.filter(story => team === 'All' || (story.plans[team] ?? 0) > 0 || story.subtasks.some(s => s.team === team));
  const byTeam = (rows: WorkLogView[]) => rows.filter(row => team === 'All' || row.team === team);
  const attention = board.attention.filter(item => team === 'All' || item.team === team || item.team === '' || item.team === 'All');

  // Interruptions (Unplanned effort) for this sprint
  const sprintInterruptions = (snapshot.interruptions ?? []).filter(i => i.sprintId === board.sprint.id && (team === 'All' || i.team === team));
  const unplannedByTeam = new Map<string, number>();
  for (const intr of sprintInterruptions) {
    unplannedByTeam.set(intr.team, (unplannedByTeam.get(intr.team) ?? 0) + intr.divertedMd);
  }
  const totalUnplanned = sprintInterruptions.reduce((s, i) => s + i.divertedMd, 0);
  const totalAvailable = sum(r => r.availableMd);
  const netDeliveryCap = hasAvailable ? totalAvailable - totalUnplanned : null;

  const spillInRows = byTeam(board.spilloverIn);
  const spillOutRows = byTeam(board.spilloverOut);
  const spillInMd = spillInRows.reduce((t, r) => t + r.coveredMd, 0);
  const spillOutMd = spillOutRows.reduce((t, r) => t + r.coveredMd, 0);

  // Subtask counts per team for Delivery Summary by Team
  const subtasksByTeam = new Map<string, { story: StoryView; subtask: SubtaskView }[]>();
  for (const st of snapshot.teams) subtasksByTeam.set(st, []);
  for (const story of sprintStories) {
    for (const subtask of story.subtasks) {
      if (subtask.status === null) continue; // unallocated subtask
      subtasksByTeam.get(subtask.team)?.push({ story, subtask });
    }
  }

  const filterSubtasks = (t: string, kind: DrillKind) => {
    const list = subtasksByTeam.get(t) ?? [];
    if (kind === 'completed') return list.filter(x => x.subtask.status === 'Done');
    if (kind === 'blocked') return list.filter(x => x.subtask.status === 'Blocked');
    if (kind === 'open') return list.filter(x => x.subtask.status !== 'Done');
    return list;
  };

  const drillItems = drill ? filterSubtasks(drill.team, drill.kind) : [];

  const storiesDoneCount = visibleStories.filter(s => s.derivedStatus === 'Done').length;
  const storiesTotalCount = visibleStories.length;
  const progress = storiesTotalCount ? storiesDoneCount / storiesTotalCount : 0;
  const totalPlannedStoriesMd = visibleStories.reduce((s, x) => s + (team === 'All' ? x.plannedTotal : (x.plans[team] ?? 0)), 0);

  return (
    <div className="space-y-4">
      {/* 7 KPI cards matching Stitch Overview */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <div className="rounded-xl border border-border bg-card p-3 shadow-sm" title="Daily MD × board working days">
          <div className="flex items-start justify-between text-xs text-muted-foreground"><span>Available Capacity</span><span className="font-mono text-[10px]">C</span></div>
          <p className="mt-1 text-xl font-bold tabular-nums">{hasAvailable ? formatMd(totalAvailable) : '—'} <span className="text-xs font-normal text-muted-foreground">MD</span></p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3 shadow-sm" title="Sum of team plans on Stories">
          <div className="flex items-start justify-between text-xs text-muted-foreground"><span>Committed Plan</span><span className="font-mono text-[10px]">C</span></div>
          <p className="mt-1 text-xl font-bold tabular-nums">{formatMd(sum(r => r.plannedMd))} <span className="text-xs font-normal text-muted-foreground">MD</span></p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3 shadow-sm" title="Work Log Covered MD">
          <div className="flex items-start justify-between text-xs text-muted-foreground"><span>Delivery Logged</span><span className="font-mono text-[10px]">C</span></div>
          <p className="mt-1 text-xl font-bold tabular-nums text-emerald-700">{formatMd(sum(r => r.coveredMd))} <span className="text-xs font-normal">MD</span></p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3 shadow-sm" title="Interruptions & Unplanned Effort">
          <div className="flex items-start justify-between text-xs text-muted-foreground"><span>Unplanned</span><span className="font-mono text-[10px]">C</span></div>
          <p className={`mt-1 text-xl font-bold tabular-nums ${totalUnplanned > 0 ? 'text-amber-700' : 'text-muted-foreground'}`}>
            {sprintInterruptions.length > 0 ? <>{formatMd(totalUnplanned)} <span className="text-xs font-normal">MD</span></> : <span className="text-sm font-medium">Not logged</span>}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3 shadow-sm" title={`${spillInRows.length} Spillover Work Log row(s)`}>
          <div className="flex items-start justify-between text-xs text-muted-foreground"><span>Spillover In</span><span className="font-mono text-[10px]">M</span></div>
          <p className="mt-1 text-xl font-bold tabular-nums text-blue-700">{formatMd(spillInMd)} <span className="text-xs font-normal">MD</span></p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3 shadow-sm" title="Available Capacity − Unplanned">
          <div className="flex items-start justify-between text-xs text-muted-foreground"><span>Net Delivery Cap.</span><span className="font-mono text-[10px]">C</span></div>
          <p className="mt-1 text-xl font-bold tabular-nums">{netDeliveryCap !== null ? formatMd(netDeliveryCap) : '—'} <span className="text-xs font-normal text-muted-foreground">MD</span></p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3 shadow-sm" title="Stories where all planned subtasks are Done">
          <div className="flex items-start justify-between text-xs text-muted-foreground"><span>Stories Covered</span><span className="font-mono text-[10px]">C</span></div>
          <p className="mt-1 text-xl font-bold tabular-nums">{storiesDoneCount} / {storiesTotalCount} <span className="text-xs font-normal text-muted-foreground">stories</span></p>
          <div className="mt-1.5 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
        </div>
      </div>

      {/* Team Capacity & Forecast + Delivery Summary by Team */}
      <div className="grid gap-4 xl:grid-cols-5">
        <Panel className="xl:col-span-3" title="Team Capacity & Forecast" subtitle="Calculated from Setup capacity, Work Log entries, and Interruptions. Unit: man-days (MD).">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40">
                <tr>
                  <Th>Team</Th><Th right>Avail. (C)</Th><Th right>Committed (C)</Th><Th right>Delivery (C)</Th>
                  <Th right>Unplanned (C)</Th><Th right>Net Cap. (C)</Th><Th right>Headroom (C)</Th>
                </tr>
              </thead>
              <tbody>
                {teamRows.map(row => {
                  const hasIntr = unplannedByTeam.has(row.team);
                  const unplanned = unplannedByTeam.get(row.team) ?? 0;
                  const netCap = row.availableMd !== null ? row.availableMd - unplanned : null;
                  const headroom = netCap !== null ? netCap - row.plannedMd : null;
                  return (
                    <tr key={row.team} className="border-t border-border">
                      <Td className="font-medium">{row.team}</Td>
                      <Td right>{row.dailyMd === null ? <Badge tone="amber">Unconfigured</Badge> : formatMd(row.availableMd)}</Td>
                      <Td right>{formatMd(row.plannedMd)}</Td>
                      <Td right className={row.coveredMd === 0 ? 'text-xs italic text-muted-foreground' : ''}>{row.coveredMd === 0 ? 'Not logged' : formatMd(row.coveredMd)}</Td>
                      <Td right className={hasIntr ? 'font-medium text-amber-700' : 'text-xs italic text-muted-foreground'}>{hasIntr ? formatMd(unplanned) : 'Not logged'}</Td>
                      <Td right className="font-semibold">{netCap !== null ? formatMd(netCap) : '—'}</Td>
                      <Td right className={headroom === null ? 'text-muted-foreground' : headroom < 0 ? 'font-semibold text-red-600' : 'font-medium text-emerald-700'}>
                        {headroom !== null ? (headroom >= 0 ? `+${formatMd(headroom)}` : formatMd(headroom)) : '—'}
                      </Td>
                    </tr>
                  );
                })}
                {team === 'All' && (
                  <tr className="border-t-2 border-border bg-muted/30 font-semibold">
                    <Td>All teams</Td>
                    <Td right>{formatMd(board.totals.availableMd)}</Td>
                    <Td right>{formatMd(board.totals.plannedMd)}</Td>
                    <Td right>{formatMd(board.totals.coveredMd)}</Td>
                    <Td right className={totalUnplanned > 0 ? 'text-amber-700' : 'text-xs font-normal italic text-muted-foreground'}>{sprintInterruptions.length > 0 ? formatMd(totalUnplanned) : 'Not logged'}</Td>
                    <Td right>{netDeliveryCap !== null ? formatMd(netDeliveryCap) : '—'}</Td>
                    <Td right className={netDeliveryCap !== null && netDeliveryCap - board.totals.plannedMd < 0 ? 'text-red-600' : 'text-emerald-700'}>
                      {netDeliveryCap !== null ? `${netDeliveryCap - board.totals.plannedMd >= 0 ? '+' : ''}${formatMd(netDeliveryCap - board.totals.plannedMd)}` : '—'}
                    </Td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel className="xl:col-span-2" title="Delivery Summary by Team" subtitle="Select any count to inspect matching subtasks below (C). Unit: subtasks.">
          <table className="w-full text-sm">
            <thead className="bg-muted/40">
              <tr><Th>Team</Th><Th right>Committed</Th><Th right>Completed</Th><Th right>Still open</Th><Th right>Blocked</Th></tr>
            </thead>
            <tbody>
              {teamRows.map(row => {
                const counts: Record<DrillKind, number> = {
                  committed: filterSubtasks(row.team, 'committed').length,
                  completed: filterSubtasks(row.team, 'completed').length,
                  open: filterSubtasks(row.team, 'open').length,
                  blocked: filterSubtasks(row.team, 'blocked').length,
                };
                return (
                  <tr key={row.team} className="border-t border-border">
                    <Td className="font-medium">{row.team}</Td>
                    {(['committed', 'completed', 'open', 'blocked'] as DrillKind[]).map(kind => {
                      const value = counts[kind];
                      const isActive = drill?.team === row.team && drill.kind === kind;
                      return (
                        <Td key={kind} right>
                          <button disabled={value === 0} onClick={() => setDrill(isActive ? null : { team: row.team, kind })}
                            className={`rounded px-1.5 py-0.5 tabular-nums ${value === 0 ? 'text-muted-foreground' : kind === 'completed' ? 'text-emerald-700 hover:bg-emerald-50' : kind === 'blocked' ? 'text-red-700 hover:bg-red-50' : kind === 'open' ? 'text-amber-700 hover:bg-amber-50' : 'text-primary hover:bg-blue-50'} ${isActive ? 'bg-blue-50 font-semibold ring-1 ring-primary' : ''}`}>
                            {value}
                          </button>
                        </Td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {drill && (
            <div className="border-t border-border bg-muted/20 p-3">
              <div className="mb-2 flex items-center justify-between text-xs font-medium">
                <span>Filtered subtasks: {drill.team} · {drill.kind === 'open' ? 'Still open' : drill.kind === 'completed' ? 'Completed' : drill.kind === 'blocked' ? 'Blocked' : 'Committed'} ({drillItems.length})</span>
                <button className="text-muted-foreground hover:text-foreground" onClick={() => setDrill(null)}>Hide</button>
              </div>
              <ul className="space-y-1.5">
                {drillItems.map(({ story, subtask }) => (
                  <li key={`${story.id}-${subtask.team}`} className="flex items-center justify-between gap-2 rounded border border-border bg-background px-2.5 py-1.5 text-xs">
                    <span className="truncate">
                      {subtask.jiraKey && <span className="mr-1.5"><JiraLink jiraKey={subtask.jiraKey} /></span>}
                      {subtask.title ?? story.name}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {subtask.status && <Badge tone={statusTone(subtask.status)}>{subtask.status}</Badge>}
                      <span className="font-mono text-muted-foreground">{formatMd(subtask.coveredMd)} / {formatMd(subtask.plannedMd)} MD</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>
      </div>

      {/* Needs Attention */}
      <Panel title="Needs Attention" subtitle="Flagged items with missing estimates, capacity overruns, Work Log checks, or manually entered blockers (causes are never inferred)."
        actions={<Badge tone={attention.length ? 'red' : 'green'}>{attention.length} items</Badge>}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40"><tr><Th>Team</Th><Th>Requirement</Th><Th>Story / Subtask</Th><Th>Reason</Th></tr></thead>
            <tbody>
              {attention.length === 0 && <EmptyRow colSpan={4}>Nothing needs attention.</EmptyRow>}
              {attention.map((item, index) => (
                <tr key={index} className="border-t border-border">
                  <Td className="font-medium">{item.team || '—'}</Td>
                  <Td className="text-xs">{item.requirement || '—'}</Td>
                  <Td>{item.subject}</Td>
                  <Td className={item.severity === 'error' ? 'text-red-700' : item.severity === 'warning' ? 'text-amber-700' : 'text-muted-foreground'}>
                    {item.reason.includes('—') ? <CheckBadge check={item.reason} /> : item.reason}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Spillover into this sprint & Spillover to next sprint */}
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Spillover into this sprint" subtitle={`Carry-in Work Log entries on ${board.sprint.name} marked Spillover (M).`}
          actions={<Badge tone="blue">{spillInRows.length} {spillInRows.length === 1 ? 'ticket' : 'tickets'} · {formatMd(spillInMd)} MD</Badge>}>
          <SpillTable rows={spillInRows} storiesById={storiesById} specUrls={specUrls} empty="No spillover rows into this sprint." />
        </Panel>
        <Panel title="Spillover to next sprint" subtitle={board.nextSprint ? `Spillover Work Log entries on ${board.nextSprint.name} (M).` : 'No later sprint on Setup.'}
          actions={<Badge tone="amber">{spillOutRows.length} {spillOutRows.length === 1 ? 'ticket' : 'tickets'} · {formatMd(spillOutMd)} MD</Badge>}>
          <SpillTable rows={spillOutRows} storiesById={storiesById} specUrls={specUrls} empty={board.nextSprint ? `No spillover rows on ${board.nextSprint.name} yet.` : 'Add the next sprint on Setup.'} />
        </Panel>
      </div>

      {/* Stories on this sprint */}
      <Panel title="Stories on this sprint" subtitle="Story status is auto-calculated from subtasks (Done only when all planned subtasks are Done). Covered and Left are calculated (C)."
        actions={<span className="font-mono text-xs text-muted-foreground">{visibleStories.length} stories · {formatMd(totalPlannedStoriesMd)} MD planned</span>}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40">
              <tr><Th>Requirement (L)</Th><Th>Story & Jira Ticket (L)</Th><Th>Subtasks (C)</Th><Th>Status (C)</Th><Th right>Plan (C)</Th><Th right>Covered (C)</Th><Th right>Left (C)</Th></tr>
            </thead>
            <tbody>
              {visibleStories.length === 0 && <EmptyRow colSpan={7}>No stories on this sprint.</EmptyRow>}
              {visibleStories.map(story => {
                const specUrl = specUrls.get(story.requirementId);
                const plan = team === 'All' ? story.plannedTotal : (story.plans[team] ?? 0);
                const covered = team === 'All' ? story.coveredTotal : (story.covered[team] ?? 0);
                const left = team === 'All' ? story.leftTotal : (story.left[team] ?? 0);
                return (
                  <tr key={story.id} className="border-t border-border">
                    <Td className="text-xs">
                      {story.requirement}
                      {specUrl && <a href={specUrl} target="_blank" rel="noreferrer" title="Confluence Spec" className="ml-1 inline-block text-muted-foreground hover:text-primary"><ExternalLink className="h-3 w-3" /></a>}
                    </Td>
                    <Td className="min-w-64">
                      <span>{story.name}</span>
                      {story.storyKey && (
                        <span className="ml-2 inline-flex items-center gap-0.5 text-xs">
                          <JiraLink jiraKey={story.storyKey} />
                          <a href={`${JIRA_BROWSE_URL}${story.storyKey}`} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-primary"><ExternalLink className="h-3 w-3" /></a>
                        </span>
                      )}
                    </Td>
                    <Td className="font-mono text-xs text-muted-foreground">{story.subtasksDone} / {story.subtasksTotal}</Td>
                    <Td>{story.derivedStatus ? <Badge tone={statusTone(story.derivedStatus)}>{story.derivedStatus}</Badge> : <span className="text-xs text-muted-foreground">Not set</span>}</Td>
                    <Td right className="font-mono">{formatMd(plan)}</Td>
                    <Td right className="font-mono text-emerald-700">{formatMd(covered)}</Td>
                    <Td right className={`font-mono ${left > 0 ? 'font-medium text-amber-700' : 'text-muted-foreground'}`}>{formatMd(left)}</Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
};
