import { hubFetch } from '../../api/client';

export type TeamMap = Record<string, number>;

export type SprintView = {
  id: number; name: string; startDate: string; endDate: string; actualWorkingDays: number | null;
  state: string | null; notes: string | null; calendarDays: number; workingDays: number; boardWorkingDays: number;
};
export type HolidayView = { id: number; holidayDate: string; name: string | null; notes: string | null };
export type RequirementView = { id: number; name: string; displayOrder: number; storyCount: number; specUrl: string | null };
export type Coverage = 'covered' | 'partial' | 'uncovered' | 'unplanned';
export type SubtaskView = {
  id: number | null; storyId: number; team: string; jiraKey: string | null; title: string | null; status: string | null;
  plannedMd: number; coveredMd: number; leftMd: number; coverage: Coverage;
};
export type SubtaskInput = { team: string; jiraKey: string | null; title: string | null; status: string | null; plannedMd: number | null };
export type CapacityView = { id: number; sprintId: number; sprintName: string; team: string; dailyMd: number; notes: string | null };
export type StoryView = {
  id: number; requirementId: number; requirement: string; sprintId: number; sprintName: string; name: string;
  storyKey: string | null; teamSubtasks: string | null; estimateMd: number | null; status: string | null;
  blocker: string | null; notes: string | null; plans: TeamMap; covered: TeamMap; left: TeamMap;
  plannedTotal: number; coveredTotal: number; leftTotal: number;
  subtasks: SubtaskView[]; derivedStatus: string | null; subtasksDone: number; subtasksTotal: number;
};
export type WorkLogView = {
  id: number; sprintId: number; sprintName: string; entryType: string; requirementId: number; requirement: string;
  storyId: number; storyName: string; startDate: string; endDate: string; team: string; coveredMd: number;
  notes: string | null; workingDays: number; teamDailyMd: number | null; averageMdPerDay: number | null; check: string;
};
export type InterruptionView = {
  id: number; sprintId: number; sprintName: string; team: string; reason: string;
  divertedMd: number; incidentLink: string | null; impactedSubtask: string | null; notes: string | null;
};
export type InterruptionInput = {
  sprintId: number | null; team: string; reason: string; divertedMd: number | null;
  incidentLink: string | null; impactedSubtask: string | null; notes: string | null;
};
export type PlannerSnapshot = {
  teams: string[]; entryTypes: string[]; storyStatuses: string[]; sprintStates: string[];
  sprints: SprintView[]; holidays: HolidayView[]; requirements: RequirementView[]; capacity: CapacityView[];
  stories: StoryView[]; workLog: WorkLogView[]; interruptions: InterruptionView[];
};
export type TeamBoardRow = {
  team: string; dailyMd: number | null; availableMd: number | null; plannedMd: number; coveredMd: number;
  leftMd: number | null; planLeftMd: number; storiesPlanned: number; storiesCovered: number; storiesOpen: number;
  daysOver: number; maxDayLoadMd: number;
};
export type DayLoadRow = { date: string; isWorkingDay: boolean; loadByTeam: TeamMap; overTeams: string[] };
export type AttentionItem = { severity: 'error' | 'warning' | 'info'; team: string; requirement: string; subject: string; reason: string };
export type SprintBoard = {
  sprint: SprintView; nextSprint: SprintView | null; hasCapacity: boolean; teams: TeamBoardRow[];
  totals: {
    availableMd: number | null; plannedMd: number; coveredMd: number; leftMd: number | null; planLeftMd: number;
    spilloverInMd: number; spilloverOutMd: number; storiesTotal: number; storiesFullyCovered: number;
  };
  spilloverIn: WorkLogView[]; spilloverOut: WorkLogView[]; covered: WorkLogView[]; dayLoad: DayLoadRow[];
  attention: AttentionItem[];
};

export type SprintInput = { name: string; startDate: string; endDate: string; actualWorkingDays: number | null; state: string | null; notes: string | null };
export type StoryInput = {
  requirementId: number | null; sprintId: number | null; name: string; storyKey: string | null; teamSubtasks: string | null;
  estimateMd: number | null; status: string | null; blocker: string | null; notes: string | null; plans: TeamMap;
};
export type WorkLogInput = {
  sprintId: number | null; entryType: string; storyId: number | null; startDate: string; endDate: string;
  team: string; coveredMd: number | null; notes: string | null;
};
export type ImportResult = { loaded: Record<string, number>; skipped: string[] };
export type CarryOverResult = { storiesCreated: number; storiesUpdated: number; skipped: string[] };

const BASE = '/api/sprint-planner';

async function send<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await hubFetch(`${BASE}${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!response.ok) {
    const text = await response.text();
    let message = text;
    try { message = JSON.parse(text).error ?? text; } catch { /* plain-text error body */ }
    throw new Error(message || `${response.status} ${response.statusText}`);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export const sprintApi = {
  snapshot: () => send<PlannerSnapshot>(''),
  board: (sprintId: number) => send<SprintBoard>(`/sprints/${sprintId}/board`),
  createSprint: (body: SprintInput) => send<SprintView>('/sprints', 'POST', body),
  updateSprint: (id: number, body: SprintInput) => send<SprintView>(`/sprints/${id}`, 'PUT', body),
  deleteSprint: (id: number) => send<void>(`/sprints/${id}`, 'DELETE'),
  carryOver: (id: number, targetSprintId: number, storyIds: number[]) => send<CarryOverResult>(`/sprints/${id}/carry-over`, 'POST', { targetSprintId, storyIds }),
  createHoliday: (body: { holidayDate: string; name: string | null; notes: string | null }) => send<HolidayView>('/holidays', 'POST', body),
  updateHoliday: (id: number, body: { holidayDate: string; name: string | null; notes: string | null }) => send<HolidayView>(`/holidays/${id}`, 'PUT', body),
  deleteHoliday: (id: number) => send<void>(`/holidays/${id}`, 'DELETE'),
  createRequirement: (name: string, specUrl: string | null) => send<RequirementView>('/requirements', 'POST', { name, specUrl }),
  updateRequirement: (id: number, name: string, specUrl: string | null) => send<RequirementView>(`/requirements/${id}`, 'PUT', { name, specUrl }),
  createSubtask: (storyId: number, body: SubtaskInput) => send<StoryView>(`/stories/${storyId}/subtasks`, 'POST', body),
  updateSubtask: (storyId: number, team: string, body: SubtaskInput) => send<StoryView>(`/stories/${storyId}/subtasks/${encodeURIComponent(team)}`, 'PUT', body),
  deleteSubtask: (storyId: number, team: string) => send<StoryView>(`/stories/${storyId}/subtasks/${encodeURIComponent(team)}`, 'DELETE'),
  deleteRequirement: (id: number) => send<void>(`/requirements/${id}`, 'DELETE'),
  saveCapacity: (body: { sprintId: number; team: string; dailyMd: number; notes: string | null }) => send<void>('/capacity', 'PUT', body),
  deleteCapacity: (id: number) => send<void>(`/capacity/${id}`, 'DELETE'),
  createStory: (body: StoryInput) => send<StoryView>('/stories', 'POST', body),
  updateStory: (id: number, body: StoryInput) => send<StoryView>(`/stories/${id}`, 'PUT', body),
  deleteStory: (id: number) => send<void>(`/stories/${id}`, 'DELETE'),
  createWorkLog: (body: WorkLogInput) => send<WorkLogView>('/work-log', 'POST', body),
  updateWorkLog: (id: number, body: WorkLogInput) => send<WorkLogView>(`/work-log/${id}`, 'PUT', body),
  deleteWorkLog: (id: number) => send<void>(`/work-log/${id}`, 'DELETE'),
  createInterruption: (body: InterruptionInput) => send<InterruptionView>('/interruptions', 'POST', body),
  updateInterruption: (id: number, body: InterruptionInput) => send<InterruptionView>(`/interruptions/${id}`, 'PUT', body),
  deleteInterruption: (id: number) => send<void>(`/interruptions/${id}`, 'DELETE'),
  importPayload: (payload: unknown) => send<ImportResult>('/import', 'POST', payload),
};
