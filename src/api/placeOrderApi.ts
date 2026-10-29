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

export type PlaceSavedUser = {
    email: string;
    hasPassword?: boolean;
    hasToken?: boolean;
};

export const listPlaceUsers = () => hubJson<PlaceSavedUser[]>('/api/commerce/place-users');

export const savePlaceUser = (body: { email: string; password?: string; accessToken?: string }) =>
    hubJson<PlaceSavedUser>('/api/commerce/place-users', {
        method: 'POST',
        body: JSON.stringify(body)
    });

export const updatePlaceUser = (body: { email: string; password?: string; accessToken?: string }) =>
    hubJson<PlaceSavedUser>('/api/commerce/place-users', {
        method: 'PUT',
        body: JSON.stringify(body)
    });

export const deletePlaceUser = (email: string) =>
    hubJson<{ status: string }>(`/api/commerce/place-users?email=${encodeURIComponent(email)}`, { method: 'DELETE' });
