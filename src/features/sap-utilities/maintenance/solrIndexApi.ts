import { hubJson } from '../../../api/client';

export type SolrIndexPayload = {
    env: string;
    hacUrl?: string;
    hacUsername?: string;
    hacPassword?: string;
    headless?: boolean;
    mode?: 'RUN' | 'STATUS';
    cronJobCodes?: string[];
    wait?: boolean;
    waitSeconds?: number;
    pollMs?: number;
    timeoutSeconds?: number;
};

export type SolrIndexJob = {
    code?: string;
    status?: string;
    result?: string;
    waitDone?: boolean;
    error?: string;
    ok?: boolean;
};

export type SolrIndexResult = {
    ok: boolean;
    env: string;
    hacUrl?: string;
    mode?: string;
    output?: string;
    error?: string;
    jobs?: SolrIndexJob[];
};

export const DEFAULT_SOLR_CRON_JOBS = [
    'cag_promotions-full-cronjob',
    'full-cagIndex-cronJob'
] as const;

export const runSolrIndex = (payload: SolrIndexPayload) =>
    hubJson<SolrIndexResult>('/api/hac/solr-index/run', {
        method: 'POST',
        body: JSON.stringify(payload)
    });
