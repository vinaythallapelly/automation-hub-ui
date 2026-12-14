import { HacFilePayload } from '../files/hacFileApi';
import { hubJson } from '../../../api/client';

export type SimulatorType = {
    id: string;
    label: string;
    format: string;
    needs: string;
    refund: boolean;
};

export type SimulatorProduct = {
    code: string;
    offerCode?: string;
    name?: string;
    qty: number;
    price?: string;
};

export type SimulatorConsignment = {
    checkoutType: string;
    flightNumber?: string;
    flightDate?: string;
    products: SimulatorProduct[];
};

export type SimulatorCancelLine = {
    productCode: string;
    qty: number;
};

export type SimulatorCancellation = {
    source: string;
    mode: 'full' | 'partial';
    consignmentIndex: number;
    lines: SimulatorCancelLine[];
};

export type SimulatorPayload = {
    env: string;
    hacUrl?: string;
    headless?: boolean;
    userUid: string;
    orderCode?: string;
    paymentType?: string;
    currency?: string;
    consignments: SimulatorConsignment[];
    cancellations: SimulatorCancellation[];
    outputs: string[];
};

export type SimulatorBreakdownRow = {
    name: string;
    value: string;
    formula: string;
    source: string;
    hybris: string;
};

export type SimulatorResult = {
    ok: boolean;
    env: string;
    hacUrl?: string;
    orderCode?: string;
    dummy?: boolean;
    mode?: string;
    outputs?: string[];
    files?: HacFilePayload[];
    breakdown?: SimulatorBreakdownRow[];
    reconciliation?: string;
    script?: string;
    output?: string;
    error?: string;
};

export const getSimulatorTypes = () =>
    hubJson<SimulatorType[]>('/api/hac/simulator/types');

export const previewSimulator = (payload: SimulatorPayload) =>
    hubJson<SimulatorResult>('/api/hac/simulator/preview', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export const runSimulator = (payload: SimulatorPayload) =>
    hubJson<SimulatorResult>('/api/hac/simulator/run', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export function downloadSimulatorFile(file: HacFilePayload) {
    const body = file.content || '';
    const name = file.name || `${file.kind || 'simulator'}.txt`;
    const lower = name.toLowerCase();
    const type = lower.endsWith('.xml')
        ? 'application/xml;charset=utf-8'
        : lower.endsWith('.csv')
            ? 'text/csv;charset=utf-8'
            : 'text/plain;charset=utf-8';
    const blob = new Blob([body], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name.startsWith('SIM-') ? name : `SIM-${name}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}
