import { hubFetch, hubJson } from '../../../api/client';
import type { SuiteRunOptions } from '../suites/suiteApi';
import { ScheduledJob } from '../../../lib/base44';

export type HubSchedule = {
    jobId: string;
    name: string;
    suiteId: string;
    suiteName?: string;
    jobKind?: string;
    environment?: string;
    cronExpression: string;
    active: boolean;
    builtIn?: boolean;
    maxPerRun?: number;
    lastResult?: string;
    lastRunAt?: string;
    nextRunAt?: string;
    createdAt?: string;
};

function mapJob(job: HubSchedule): ScheduledJob {
    const kind = job.jobKind === 'RETURN_PROCESS_V4' ? 'RETURN_PROCESS_V4' : 'SUITE';
    return {
        id: job.jobId,
        name: job.name,
        suite_id: job.suiteId,
        suite_name: job.suiteName || job.suiteId,
        job_kind: kind,
        environment_id: job.environment || 'UAT',
        cron_expression: job.cronExpression,
        is_active: job.active,
        built_in: job.builtIn === true,
        max_per_run: job.maxPerRun,
        last_result: job.lastResult,
        last_run_at: job.lastRunAt,
        next_run_at: job.nextRunAt
    };
}

export async function getSchedules(): Promise<ScheduledJob[]> {
    const jobs = await hubJson<HubSchedule[]>('/api/schedules');
    return (jobs || []).map(mapJob);
}

export async function createSchedule(input: {
    name: string;
    suiteId?: string;
    jobKind?: 'SUITE' | 'RETURN_PROCESS_V4';
    environment?: string;
    cronExpression: string;
    maxPerRun?: number;
    active?: boolean;
    runSettings?: SuiteRunOptions;
}): Promise<ScheduledJob> {
    const created = await hubJson<HubSchedule>('/api/schedules', {
        method: 'POST',
        body: JSON.stringify({
            name: input.name,
            suiteId: input.suiteId,
            jobKind: input.jobKind || 'SUITE',
            environment: input.environment || 'UAT',
            cronExpression: input.cronExpression,
            maxPerRun: input.maxPerRun,
            active: input.active ?? true,
            runSettings: input.runSettings
        })
    });
    return mapJob(created);
}

export async function toggleSchedule(jobId: string, active: boolean): Promise<ScheduledJob> {
    return updateSchedule(jobId, { active });
}

export async function updateSchedule(jobId: string, input: {
    active?: boolean;
    cronExpression?: string;
    environment?: string;
    maxPerRun?: number;
}): Promise<ScheduledJob> {
    const updated = await hubJson<HubSchedule>(`/api/schedules/${encodeURIComponent(jobId)}`, {
        method: 'PUT',
        body: JSON.stringify(input)
    });
    return mapJob(updated);
}

export async function runScheduleNow(jobId: string): Promise<ScheduledJob> {
    const updated = await hubJson<HubSchedule>(`/api/schedules/${encodeURIComponent(jobId)}/run`, {
        method: 'POST'
    });
    return mapJob(updated);
}

export async function deleteSchedule(jobId: string): Promise<void> {
    const response = await hubFetch(`/api/schedules/${encodeURIComponent(jobId)}`, { method: 'DELETE' });
    if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `${response.status} ${response.statusText}`);
    }
}
