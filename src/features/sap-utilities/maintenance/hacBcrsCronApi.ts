import { hubJson } from '../../../api/client';

export type HacBcrsCronAction = 'INSTALL' | 'SAVE_IMPEX' | 'RUN_NOW' | 'STATUS';

export type HacBcrsCronPayload = {
    env: string;
    hacUrl?: string;
    hacUsername?: string;
    hacPassword?: string;
    action: HacBcrsCronAction;
    impex: string;
    cronExpression: string;
    cronJobCode: string;
    sessionUser?: string;
    active: boolean;
    headless: boolean;
    timeoutSeconds?: number;
};

export type HacBcrsCronResult = {
    ok: boolean;
    env: string;
    hacUrl: string;
    action: string;
    commit: boolean;
    cronJobCode: string;
    cronExpression: string;
    impex?: string;
    script?: string;
    output?: string;
    error?: string;
};

export const getBcrsCronDefaults = () =>
    hubJson<{ impex: string; cronExpression: string; cronJobCode: string }>('/api/hac/bcrs-cron/default-impex');

export const previewBcrsCron = (payload: HacBcrsCronPayload) =>
    hubJson<HacBcrsCronResult>('/api/hac/bcrs-cron/preview', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export const runBcrsCron = (payload: HacBcrsCronPayload) =>
    hubJson<HacBcrsCronResult>('/api/hac/bcrs-cron/run', {
        method: 'POST',
        body: JSON.stringify(payload)
    });
