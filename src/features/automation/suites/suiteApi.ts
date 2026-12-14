import { hubJson } from '../../../api/client';

export type HubSuite = {
    suiteId: string;
    suiteCode: string;
    suiteName: string;
    active?: boolean;
    id?: string;
    name?: string;
    description?: string;
    category?: string;
    steps?: unknown[];
    parameters?: unknown[];
    sortOrder?: number;
};

function categorize(code: string | undefined): string {
    if (!code) {
        return 'automation';
    }
    if (code.startsWith('A1') || code.startsWith('G')) {
        return 'sap';
    }
    if (code.startsWith('C') || code.startsWith('D') || code.startsWith('F')) {
        return 'commerce';
    }
    return 'automation';
}

export const getSuites = async (): Promise<HubSuite[]> => {
    const suites = await hubJson<HubSuite[]>('/api/test-suites');
    return (suites || []).map(suite => ({
        ...suite,
        id: suite.suiteId || suite.suiteCode,
        name: suite.suiteName || suite.suiteCode,
        description: suite.suiteCode,
        category: categorize(suite.suiteCode),
        steps: suite.steps || [],
        parameters: suite.parameters || [],
        sortOrder: suite.sortOrder
    })).sort((a, b) => (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER));
};

export const runSuite = async (suiteId: string, options?: {
    bcrsProductCount?: number;
    bcrsMpNumbers?: string;
    locale?: string;
    cartOperations?: string;
    cartAddQty?: number;
    cartIncreaseQty?: number;
    cartDecreaseQty?: number;
    cartCollection?: string;
    cartPlaceOrder?: boolean;
}) => {
    const raw = options?.bcrsProductCount ?? 1;
    const bcrsProductCount = Math.min(25, Math.max(1, Number(raw) || 1));
    const locale = options?.locale === 'zh' ? 'zh' : 'en';
    const bcrsMpNumbers = (options?.bcrsMpNumbers || '').trim();
    const cartCollection = options?.cartCollection || 'home';
    const cartAddQty = Math.min(25, Math.max(1, Number(options?.cartAddQty) || 1));
    const cartIncreaseQty = Math.min(25, Math.max(1, Number(options?.cartIncreaseQty) || 3));
    const cartDecreaseQty = Math.min(25, Math.max(1, Number(options?.cartDecreaseQty) || 1));
    return hubJson('/api/runs', {
        method: 'POST',
        body: JSON.stringify({
            suiteId,
            runMode: 'FULL',
            environment: 'UAT',
            captureScreenshots: true,
            captureVideo: true,
            captureLogs: true,
            bcrsProductCount,
            locale,
            cartCollection,
            cartAddQty,
            cartIncreaseQty,
            cartDecreaseQty,
            cartPlaceOrder: options?.cartPlaceOrder !== false,
            ...(options?.cartOperations ? { cartOperations: options.cartOperations } : {}),
            ...(bcrsMpNumbers ? { bcrsMpNumbers } : {})
        })
    });
};
