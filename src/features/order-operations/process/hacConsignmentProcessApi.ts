import { hubJson } from '../../../api/client';
import type { HacReturnProcessAction, HacReturnProcessRequest, HacReturnProcessResult } from './hacReturnProcessApi';

export type HacProcessCatalog = {
    id: string;
    kind: 'traveller' | 'non-traveller' | string;
    label: string;
    actions: HacReturnProcessAction[];
};

export type HacConsignmentProcessRow = {
    processCode: string;
    definition?: string;
    kind?: string;
    state?: string;
    creationtime?: string;
    modifiedtime?: string;
    orderCode?: string;
    consignmentCode?: string;
    consignmentStatus?: string;
    checkoutType?: string;
    currentNodes?: string[];
    lastActionId?: string;
    lastActionStatus?: string;
    taskLogs?: { actionId?: string; status?: string; start?: string; end?: string }[];
};

export type HacConsignmentProcessResult = Omit<HacReturnProcessResult, 'snapshot' | 'actions'> & {
    catalogs?: HacProcessCatalog[];
    actions?: HacReturnProcessAction[];
    snapshot?: {
        orderCode?: string;
        input?: string;
        processes?: HacConsignmentProcessRow[];
        processCode?: string;
        actionId?: string;
        mode?: string;
        eventId?: string;
        stateBefore?: string;
        stateAfter?: string;
        definition?: string;
        consignmentCode?: string;
        error?: string;
    };
};

export function orderProcessPath(orderCode: string, tab?: 'process' | 'mirakl'): string {
    const params = new URLSearchParams();
    const code = orderCode.trim();
    if (code) {
        params.set('order', code);
    }
    if (tab === 'mirakl') {
        params.set('tab', 'mirakl');
    }
    const query = params.toString();
    return query ? `/commerce/order-process?${query}` : '/commerce/order-process';
}

export const getConsignmentProcessCatalogs = () =>
    hubJson<HacProcessCatalog[]>('/api/hac/consignment-process/catalogs');

export const lookupConsignmentProcesses = (payload: HacReturnProcessRequest) =>
    hubJson<HacConsignmentProcessResult>('/api/hac/consignment-process/lookup', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export const restartConsignmentProcess = (payload: HacReturnProcessRequest) =>
    hubJson<HacConsignmentProcessResult>('/api/hac/consignment-process/restart', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export function actionsForDefinition(catalogs: HacProcessCatalog[], definition?: string): HacReturnProcessAction[] {
    const value = (definition || '').toLowerCase();
    const hd = catalogs.find(item => item.id.includes('hd-consignment'));
    const traveller = catalogs.find(item => item.kind === 'traveller') || catalogs[0];
    if (value.includes('hd-consignment')) {
        return hd?.actions || catalogs.find(item => item.kind === 'non-traveller')?.actions || [];
    }
    const exact = catalogs.find(item => item.id === definition);
    return exact?.actions || traveller?.actions || [];
}
