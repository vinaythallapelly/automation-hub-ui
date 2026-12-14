import { hubJson } from '../../../api/client';
import type { HacFileRequest } from '../files/hacFileApi';
import { LAST_LMS_ORDER_KEY } from '../files/hacFileApi';

export { LAST_LMS_ORDER_KEY };

export type BreakdownRow = {
    label: string;
    value: number;
};

export type BreakdownCheck = {
    ok: boolean;
    message: string;
};

export type BreakdownFigures = {
    subtotal?: number;
    delivery?: number;
    payment?: number;
    discounts?: number;
    tax?: number;
    cr?: number;
    evs?: number;
    deposit?: number;
    depositCr?: number;
    depositEvs?: number;
    unpaidDeposit?: number;
    afterDiscounts?: number;
    builtTotalPrice?: number;
    builtTotalWithDeposit?: number;
    totalPrice?: number;
    totalPriceIncludingBcrs?: number;
    containers?: number;
};

export type BreakdownLine = {
    index: number;
    total: number;
    entryNumber?: number;
    productCode?: string;
    productName?: string;
    quantity?: number;
    returned?: number;
    bcrs?: boolean;
    containers?: number | null;
    unitPrice?: number;
    productTotal?: number;
    deposit?: number;
    depositCr?: number;
    depositEvs?: number;
    depositCard?: number;
    cr?: number;
    evs?: number;
    cash?: number;
    lifecycle?: string;
    rows: BreakdownRow[];
    checks: BreakdownCheck[];
    ok: boolean;
};

export type BreakdownReturnEntry = {
    index: number;
    total: number;
    productCode?: string;
    productName?: string;
    entryNumber?: number;
    quantity?: number;
    unitPrice?: number;
    expectedProduct?: number;
    rows: BreakdownRow[];
    givenBack: number;
    shouldGiveBack: number;
    cash: number;
    cr: number;
    evs: number;
    tenantDiscount?: number;
    cagDiscount?: number;
    promoDiscount?: number;
    discounts?: number;
    productRefund: number;
    depositRefund: number;
    depositForQty: number;
    depositAccounted: number;
    lostCr?: number;
    lostEvs?: number;
    lostCard?: number;
    lost?: number;
    checks: BreakdownCheck[];
    ok: boolean;
};

export type BreakdownRequest = {
    index: number;
    total: number;
    code?: string;
    status?: string;
    source?: string;
    sourceLabel?: string;
    created?: string;
    fullCancellation?: boolean;
    refundBcrs?: boolean | null;
    headerOk?: boolean;
    entryCount: number;
    entryPass: number;
    refundTotal?: number;
    delivery?: number;
    cash?: number;
    cr?: number;
    evs?: number;
    bcrs?: number;
    lost?: number;
    productRefund?: number;
    amounts: BreakdownRow[];
    entries: BreakdownReturnEntry[];
    breakdown: BreakdownRow[];
    checks: BreakdownCheck[];
    ok: boolean;
};

export type BreakdownLineVsReturns = {
    entryNumber?: number;
    productCode?: string;
    productName?: string;
    ordered?: number;
    returned?: number;
    returnEntries?: number;
    note?: string;
    empty?: boolean;
    full?: boolean;
    remaining?: number;
    lifecycle?: string;
    productBack?: number;
    lineProduct?: number;
    crBack?: number;
    lineCr?: number;
    evsBack?: number;
    lineEvs?: number;
    cashBack?: number;
    lineCash?: number;
    depositRefunded?: number;
    lost?: number;
    depositBack?: number;
    lineDeposit?: number;
    rows: BreakdownRow[];
    checks: BreakdownCheck[];
    ok: boolean;
};

export type BreakdownReport = {
    error?: string;
    code?: string;
    status?: string;
    placed?: string;
    figures?: BreakdownFigures;
    order?: {
        rows: BreakdownRow[];
        built: BreakdownRow[];
        checks: BreakdownCheck[];
        ok: boolean;
    };
    lines?: BreakdownLine[];
    lineTotals?: {
        rows: BreakdownRow[];
        checks: BreakdownCheck[];
        ok: boolean;
    };
    orderOk?: boolean;
    returnIndex?: Array<{
        index: number;
        total: number;
        code?: string;
        entries?: number;
        source?: string;
        status?: string;
    }>;
    totalReturnEntries?: number;
    requests?: BreakdownRequest[];
    lineVsReturns?: BreakdownLineVsReturns[];
    summary?: {
        orderOk?: boolean;
        requests?: Array<{ index: number; total: number; code?: string; entries?: number; ok: boolean }>;
        lines?: Array<{ entry?: number; product?: string; ok: boolean; note?: string }>;
        checks?: number;
        failed?: number;
        failures?: string[];
        overall?: boolean;
    };
};

export type BreakdownResult = {
    ok: boolean;
    env: string;
    hacUrl: string;
    output?: string;
    script?: string;
    error?: string;
    snapshot?: BreakdownReport;
};

export function orderBreakdownPath(orderCode: string, auto = true): string {
    const params = new URLSearchParams();
    const code = orderCode.trim();
    if (code) {
        params.set('order', code);
    }
    if (auto) {
        params.set('auto', '1');
    }
    const query = params.toString();
    return query ? `/sap/breakdown?${query}` : '/sap/breakdown';
}

export const runHacBreakdown = (payload: Pick<HacFileRequest, 'env' | 'hacUrl' | 'orderCode' | 'headless'>) =>
    hubJson<BreakdownResult>('/api/hac/breakdown/run', {
        method: 'POST',
        body: JSON.stringify(payload)
    });
