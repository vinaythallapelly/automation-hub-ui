import { hubJson } from '../../../api/client';
import type { HacFileRequest } from '../files/hacFileApi';

export type ExportField = {
    key: string;
    label: string;
};

export type ExportTable = {
    id: string;
    label: string;
    fields: ExportField[];
};

export type ExportInfo = {
    code?: string;
    status?: string;
    placed?: string;
    paymentMode?: string;
    currency?: string;
    consignmentCodes?: string;
    productCode?: string;
    productName?: string;
    quantity?: number | null;
    returnSource?: string;
    sourceCode?: string;
    refundBcrs?: boolean | null;
    provider?: string;
    name?: string;
    type?: string;
};

export type ExportBlock = {
    info?: ExportInfo;
    amounts?: Record<string, number | null>;
    entries?: ExportBlock[];
};

export type ExportOrder = {
    code?: string;
    error?: string;
    info?: ExportInfo;
    amounts?: Record<string, number | null>;
    payments?: ExportBlock[];
    promotions?: ExportBlock[];
    consignments?: ExportBlock[];
    entries?: ExportBlock[];
    returns?: ExportBlock[];
};

export type ExportReport = {
    error?: string;
    orderCount?: number;
    tables?: ExportTable[];
    orders?: ExportOrder[];
};

export type ExportResult = {
    ok: boolean;
    env?: string;
    hacUrl?: string;
    error?: string;
    snapshot?: ExportReport;
};

export const runHacExport = (payload: Pick<HacFileRequest, 'env' | 'hacUrl' | 'orderCode' | 'headless'>) =>
    hubJson<ExportResult>('/api/hac/export/run', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export function orderExportPath(orderCode?: string): string {
    const query = orderCode ? `orders=${encodeURIComponent(orderCode)}` : '';
    return query ? `/sap/export?${query}` : '/sap/export';
}

export function parseOrderCodes(raw: string): string[] {
    const seen = new Set<string>();
    const codes: string[] = [];
    for (const part of raw.split(/[,;\s]+/)) {
        const code = part.trim();
        if (!code || seen.has(code)) {
            continue;
        }
        seen.add(code);
        codes.push(code);
    }
    return codes;
}
