import { hubJson } from './client';

export type PlaceBatchSession = {
    index: number;
    orderId?: string;
    userKey?: string;
    email?: string;
    status: string;
    phase: string;
    detail?: string;
    cartId?: string;
    orderCode?: string;
    paymentType?: string;
    workerId?: string;
    steps?: string[];
    screenshots?: string[];
    calls?: Array<{
        at?: string;
        method?: string;
        url?: string;
        request?: unknown;
        response?: string;
        status?: number;
        durationMs?: number;
        error?: string;
        session?: number;
    }>;
};

export type PlaceBatchStatus = {
    jobId: string;
    status: string;
    env?: string;
    headless?: boolean;
    orderCount?: number;
    consignmentCount?: number;
    productCount?: number;
    workerCount?: number;
    maxWorkers?: number;
    completed?: number;
    failed?: number;
    startedAt?: string;
    finishedAt?: string;
    evidencePath?: string;
    message?: string;
    sessions?: PlaceBatchSession[];
    evidence?: PlaceBatchSession['calls'];
    screenshots?: string[];
};

export const startPlaceBatch = (body: Record<string, unknown>) =>
    hubJson<PlaceBatchStatus>('/api/commerce/place-batch', {
        method: 'POST',
        body: JSON.stringify(body)
    });

export const getPlaceBatch = (jobId: string) =>
    hubJson<PlaceBatchStatus>(`/api/commerce/place-batch/${jobId}`);

export const cancelPlaceBatch = (jobId: string) =>
    hubJson<PlaceBatchStatus>(`/api/commerce/place-batch/${jobId}/cancel`, { method: 'PUT' });
