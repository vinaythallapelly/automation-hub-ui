import { TestRun, TestStep } from '../../../lib/base44';
import { artifactUrl, hubJson } from '../../../api/client';

type HubStep = {
    runStepId?: string;
    actionCode?: string;
    actionName?: string;
    status?: string;
    durationMs?: number;
    logs?: string;
    screenshotPath?: string;
    videoPath?: string;
};

type HubRun = {
    runId: string;
    suiteId?: string;
    status?: string;
    progress?: number;
    environment?: string;
    triggeredBy?: string;
    startedAt?: string;
    finishedAt?: string;
    steps?: HubStep[];
};

function mapStatus(status?: string): TestRun['status'] {
    const value = String(status || 'queued').toLowerCase();
    if (value === 'passed' || value === 'failed' || value === 'running' || value === 'queued' || value === 'cancelled') {
        return value;
    }
    return 'error';
}

export function mapHubRun(run: HubRun): TestRun {
    const steps: TestStep[] = (run.steps || []).map(step => {
        const logs = step.logs || '';
        const extraShots = [...logs.matchAll(/screenshot=(artifacts\/screenshots\/\S+\.png)/g)]
            .map(match => artifactUrl(match[1]))
            .filter((url): url is string => Boolean(url));
        const evidenceMatch = logs.match(/evidenceJson=(artifacts\/logs\/\S+\.json)/);
        return {
            name: step.actionName || step.actionCode || 'step',
            status: String(step.status || 'queued').toLowerCase() as TestStep['status'],
            duration_ms: step.durationMs || 0,
            error: String(step.status).toUpperCase() === 'FAILED' ? logs : undefined,
            logs,
            screenshot_url: artifactUrl(step.screenshotPath) || extraShots[0],
            extra_screenshot_urls: extraShots,
            evidence_json_url: evidenceMatch ? artifactUrl(evidenceMatch[1]) : undefined,
            video_url: artifactUrl(step.videoPath)
        };
    });
    const passed = steps.filter(step => step.status === 'passed').length;
    const failed = steps.filter(step => step.status === 'failed').length;
    const logs = steps
        .map(step => {
            const body = step.logs ? `\n${step.logs}` : '';
            return `[${String(step.status).toUpperCase()}] ${step.name}${body}`;
        })
        .join('\n\n');

    return {
        id: run.runId,
        suite_id: run.suiteId || '',
        suite_name: run.suiteId || run.runId,
        environment_id: run.environment || 'UAT',
        environment_name: run.environment || 'UAT',
        status: mapStatus(run.status),
        progress: run.progress || 0,
        total_tests: steps.length,
        passed_tests: passed,
        failed_tests: failed,
        skipped_tests: steps.filter(step => step.status === 'queued').length,
        duration_ms: steps.reduce((sum, step) => sum + (step.duration_ms || 0), 0),
        started_at: run.startedAt || new Date().toISOString(),
        finished_at: run.finishedAt,
        triggered_by: mapTriggeredBy(run.triggeredBy),
        logs: logs || 'No step logs yet.',
        steps
    };
}

function mapTriggeredBy(value?: string): TestRun['triggered_by'] {
    const lower = String(value || 'manual').toLowerCase();
    if (lower === 'scheduler' || lower === 'system') {
        return 'scheduler';
    }
    if (lower === 'api' || lower === 'webhook') {
        return lower;
    }
    return 'manual';
}

export async function getRuns(): Promise<TestRun[]> {
    const runs = await hubJson<HubRun[]>('/api/runs');
    return (runs || []).map(mapHubRun);
}

export async function cancelRun(runId: string): Promise<HubRun> {
    return hubJson<HubRun>(`/api/runs/${encodeURIComponent(runId)}/cancel`, { method: 'PUT' });
}

export async function deleteSelectedRuns(runIds: string[]): Promise<{ deleted: string[]; skipped: string[] }> {
    return hubJson('/api/runs/delete', {
        method: 'POST',
        body: JSON.stringify({ runIds })
    });
}

export async function removeLiveRun(runId: string): Promise<void> {
    try {
        await cancelRun(runId);
    } catch {
        /* already finished or missing — still try delete */
    }
    await deleteSelectedRuns([runId]);
}
