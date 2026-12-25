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
    stepCount?: number;
    duplicateOf?: string;
    parameters?: unknown[];
    sortOrder?: number;
    runSettings?: SuiteRunOptions;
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

export type RunSettings = {
    storefrontTarget?: string;
    hacTarget?: string;
    backofficeTarget?: string;
    channel?: 'ISC' | 'WECHAT';
    headless?: boolean;
    inspectionSeconds?: number;
    screenshotMode?: 'OFF' | 'FAILURE' | 'ALL';
    captureVideo?: boolean;
    retainVideoOnFailure?: boolean;
    captureLogs?: boolean;
};

export const defaultRunSettings = {
    storefrontTarget: 'configured',
    hacTarget: 'configured',
    backofficeTarget: 'configured',
    channel: 'ISC',
    headless: true,
    inspectionSeconds: 0,
    screenshotMode: 'FAILURE',
    captureVideo: true,
    retainVideoOnFailure: true,
    captureLogs: true,
} satisfies Required<RunSettings>;

export const saveSuiteRunSettings = (code: string, settings: SuiteRunOptions) => hubJson<HubSuite>(
    `/api/test-suites/code/${encodeURIComponent(code)}/run-settings`,
    { method: 'PUT', body: JSON.stringify(settings) });

export function effectiveSettings(saved?: RunSettings): Required<RunSettings> {
    return {
        storefrontTarget: saved?.storefrontTarget ?? defaultRunSettings.storefrontTarget,
        hacTarget: saved?.hacTarget ?? defaultRunSettings.hacTarget,
        backofficeTarget: saved?.backofficeTarget ?? defaultRunSettings.backofficeTarget,
        channel: saved?.channel ?? defaultRunSettings.channel,
        headless: saved?.headless ?? defaultRunSettings.headless,
        inspectionSeconds: saved?.inspectionSeconds ?? defaultRunSettings.inspectionSeconds,
        screenshotMode: saved?.screenshotMode ?? defaultRunSettings.screenshotMode,
        captureVideo: saved?.captureVideo ?? defaultRunSettings.captureVideo,
        retainVideoOnFailure: saved?.retainVideoOnFailure ?? defaultRunSettings.retainVideoOnFailure,
        captureLogs: saved?.captureLogs ?? defaultRunSettings.captureLogs,
    };
}

export type RunTargets = Record<'storefronts' | 'hac' | 'backoffice', Record<string, string>>;
export const getRunTargets = () => hubJson<RunTargets>('/api/runs/targets');
export type SuiteStep = { actionId: string; actionCode: string; actionName: string; domain?: string; parameters: Record<string, unknown> };
export const getSuiteSteps = (code: string) => hubJson<SuiteStep[]>(
    `/api/test-suites/code/${encodeURIComponent(code)}/steps`);

export type SuiteRunOptions = RunSettings & Partial<import('./VoucherScenarios').VoucherOptions> & {
    bcrsProductCount?: number;
    bcrsMpNumbers?: string;
    productCode?: string;
    locale?: string;
    cartOperations?: string;
    cartAddQty?: number;
    cartIncreaseQty?: number;
    cartDecreaseQty?: number;
    cartCollection?: string;
    cartPlaceOrder?: boolean;
};

function suiteRunRequest(suiteId: string, options?: SuiteRunOptions) {
    const raw = options?.bcrsProductCount ?? 1;
    const bcrsProductCount = Math.min(25, Math.max(1, Number(raw) || 1));
    const locale = options?.locale === 'zh' ? 'zh' : 'en';
    const bcrsMpNumbers = (options?.bcrsMpNumbers || '').trim();
    const cartCollection = options?.cartCollection || 'home';
    const cartAddQty = Math.min(25, Math.max(1, Number(options?.cartAddQty) || 1));
    const cartIncreaseQty = Math.min(25, Math.max(1, Number(options?.cartIncreaseQty) || 3));
    const cartDecreaseQty = Math.min(25, Math.max(1, Number(options?.cartDecreaseQty) || 1));
    return {
        suiteId,
        runMode: 'FULL',
        environment: 'UAT',
        ...defaultRunSettings,
        ...options,
        bcrsProductCount,
        locale,
        cartCollection,
        cartAddQty,
        cartIncreaseQty,
        cartDecreaseQty,
        cartPlaceOrder: options?.cartPlaceOrder === true,
        ...(options?.cartOperations ? { cartOperations: options.cartOperations } : {}),
        ...(bcrsMpNumbers ? { bcrsMpNumbers } : {})
    };
}

export function runSuite(suiteId: string, options?: SuiteRunOptions) {
    return hubJson<{ runId: string }>('/api/runs', {
        method: 'POST',
        body: JSON.stringify(suiteRunRequest(suiteId, options)),
    });
}

export function runSuites(suites: string[], options: SuiteRunOptions) {
    return hubJson<{ runId: string }[]>('/api/runs/batch', {
        method: 'POST',
        body: JSON.stringify(suites.map(suite => suiteRunRequest(suite, options))),
    });
}

export type SuiteAction = {
    id: string;
    actionCode: string;
    actionName: string;
    executionType: string;
    domain?: string;
    executable?: boolean;
};

export function getSuiteActions() {
    return hubJson<SuiteAction[]>('/api/actions');
}

type SuiteDraft = {
    suiteName: string;
    suiteCode: string;
    actions: { actionId: string; executionOrder: number; parameters: Record<string, unknown> }[];
};

export function createSuite(suite: SuiteDraft) {
    return hubJson<HubSuite>('/api/test-suites', {
        method: 'POST',
        body: JSON.stringify({ ...suite, active: true }),
    });
}


export function editSuite(suite: SuiteDraft) {
    return hubJson<HubSuite>(`/api/test-suites/code/${encodeURIComponent(suite.suiteCode)}/steps`, {
        method: 'PUT',
        body: JSON.stringify(suite),
    });
}
