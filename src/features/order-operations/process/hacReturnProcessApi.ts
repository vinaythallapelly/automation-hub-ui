import { hubJson } from '../../../api/client';

export type HacReturnProcessAction = {
    id: string;
    type: 'action' | 'wait';
    label: string;
    nextId?: string;
    eventSuffix?: string;
};

export type HacReturnProcessRow = {
    processCode: string;
    definition?: string;
    state?: string;
    creationtime?: string;
    modifiedtime?: string;
    orderCode?: string;
    returnRequestCode?: string;
    returnStatus?: string;
    currentNodes?: string[];
    lastActionId?: string;
    lastActionStatus?: string;
    taskLogs?: { actionId?: string; status?: string; start?: string; end?: string }[];
};

export type HacReturnProcessRequest = {
    env: string;
    hacUrl?: string;
    orderCode?: string;
    processCode?: string;
    actionId?: string;
    headless?: boolean;
};

export type HacReturnProcessResult = {
    ok: boolean;
    env: string;
    hacUrl: string;
    commit?: boolean;
    script?: string;
    output?: string;
    error?: string;
    actions?: HacReturnProcessAction[];
    snapshot?: {
        orderCode?: string;
        input?: string;
        processes?: HacReturnProcessRow[];
        processCode?: string;
        actionId?: string;
        mode?: string;
        eventId?: string;
        stateBefore?: string;
        stateAfter?: string;
        error?: string;
    };
};

export function returnProcessPath(orderCode: string): string {
    const code = orderCode.trim();
    return code ? `/commerce/return-process?order=${encodeURIComponent(code)}` : '/commerce/return-process';
}

export const getReturnProcessActions = () =>
    hubJson<HacReturnProcessAction[]>('/api/hac/return-process/actions');

export const lookupReturnProcesses = (payload: HacReturnProcessRequest) =>
    hubJson<HacReturnProcessResult>('/api/hac/return-process/lookup', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export const restartReturnProcess = (payload: HacReturnProcessRequest) =>
    hubJson<HacReturnProcessResult>('/api/hac/return-process/restart', {
        method: 'POST',
        body: JSON.stringify(payload)
    });
