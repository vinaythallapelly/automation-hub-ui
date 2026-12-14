import { hubFetch, hubJson } from '../../api/client';

export type TrexTarget = 'dev' | 'uat';

export type TrexTargetInfo = {
    id: TrexTarget;
    name: string;
    graphqlUrl: string;
    hacEnv: string;
};

export type TrexTargetsPayload = {
    defaultTarget: TrexTarget;
    targets: TrexTargetInfo[];
};

export type TrexParameter = {
    name: string;
    jsonBody?: boolean;
};

export type TrexApiOperation = {
    id: string;
    name: string;
    query: string;
    body: string;
    description?: string;
    builtIn?: boolean;
    parameters?: TrexParameter[];
};

export type TrexKeyPayload = {
    trexTarget: TrexTarget;
    env?: string;
    hacUrl?: string;
    headless?: boolean;
};

export type TrexKeyResult = {
    ok: boolean;
    trexTarget: TrexTarget;
    graphqlUrl: string;
    hacEnv: string;
    hacUrl: string;
    apiKey?: string;
    output?: string;
    error?: string;
};

export type TrexGraphqlPayload = {
    trexTarget: TrexTarget;
    apiKey: string;
    query: string;
    body?: string;
    parameters?: Record<string, unknown>;
    env?: string;
    hacUrl?: string;
    headless?: boolean;
};

export type TrexGraphqlResult = {
    ok: boolean;
    trexTarget: TrexTarget;
    method?: string;
    url: string;
    status: number;
    requestHeaders?: Record<string, string>;
    requestBody?: string;
    curl?: string;
    responseBody?: string;
    error?: string;
};

export const fetchTrexTargets = (env: string) =>
    hubJson<TrexTargetsPayload>(`/api/trex/targets?env=${encodeURIComponent(env || 'local')}`);

export const loadTrexApiKey = (payload: TrexKeyPayload) =>
    hubJson<TrexKeyResult>('/api/trex/key', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export const sendTrexGraphql = (payload: TrexGraphqlPayload) =>
    hubJson<TrexGraphqlResult>('/api/trex/graphql', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export const fetchTrexApis = () => hubJson<TrexApiOperation[]>('/api/trex/apis');

export const saveTrexApi = (operation: TrexApiOperation) =>
    hubJson<TrexApiOperation>(
        operation.id ? `/api/trex/apis/${encodeURIComponent(operation.id)}` : '/api/trex/apis',
        {
            method: operation.id ? 'PUT' : 'POST',
            body: JSON.stringify(operation)
        }
    );

export const uploadTrexApis = (operations: TrexApiOperation[]) =>
    hubJson<TrexApiOperation[]>('/api/trex/apis/upload', {
        method: 'POST',
        body: JSON.stringify(operations)
    });

export const deleteTrexApi = async (id: string) => {
    const response = await hubFetch(`/api/trex/apis/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `${response.status} ${response.statusText}`);
    }
};

export function parseUploadedTrexApis(raw: string, fileName?: string): TrexApiOperation[] {
    const parsed = JSON.parse(raw) as unknown;
    const fromName = (fileName || 'uploaded-api').replace(/\.[^.]+$/, '');
    const toOp = (item: Record<string, unknown>, index: number): TrexApiOperation => {
        const query = String(item.query ?? item.Query ?? '');
        if (!query.trim()) {
            throw new Error(`Entry ${index + 1} is missing query`);
        }
        const bodyValue = item.body ?? item.Body ?? item.bodyTemplate;
        const body = typeof bodyValue === 'string'
            ? bodyValue
            : bodyValue != null
                ? JSON.stringify(bodyValue, null, 2)
                : '';
        return {
            id: String(item.id ?? '').trim(),
            name: String(item.name ?? item.Name ?? fromName).trim() || fromName,
            query,
            body,
            description: item.description == null ? '' : String(item.description),
            builtIn: false
        };
    };
    if (Array.isArray(parsed)) {
        return parsed.map((item, index) => toOp(item as Record<string, unknown>, index));
    }
    if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (Array.isArray(obj.operations)) {
            return obj.operations.map((item, index) => toOp(item as Record<string, unknown>, index));
        }
        return [toOp(obj, 0)];
    }
    throw new Error('Upload JSON must be an API object or an array of APIs');
}
