import { hubFetch } from '../../api/client';
import {
    COMMERCE_CHANNEL_KEY,
    COMMERCE_ENV_STORAGE_KEY,
    COMMERCE_FIELDS_KEY,
    COMMERCE_SESSION_KEY,
    canonicalCommerceEnv,
    channelOfSession,
    persistHubChannel,
    readHubCommerceLang,
    type CommerceChannel
} from '../../lib/hubEnv';
import type { ApiCollection, ApiRequest } from '../../lib/base44';

export interface CollectionVars {
    [key: string]: string;
}

export function collectionVars(envVars: Record<string, string> = {}): CollectionVars {
    let session: Record<string, unknown> = {};
    try {
        session = JSON.parse(localStorage.getItem(COMMERCE_SESSION_KEY) || '{}') as Record<string, unknown>;
    } catch {
        session = {};
    }
    const env = canonicalCommerceEnv(String(envVars.env || session.env || localStorage.getItem(COMMERCE_ENV_STORAGE_KEY) || 'uat')) || 'uat';
    const token = String(session.accessToken || session.token || '');
    const userId = String(session.userId || session.uid || '');
    const cartId = String(session.cartId || session.guid || '');
    const orderCode = String(session.orderCode || session.code || '');
    const consignment = session.consignments && Array.isArray(session.consignments)
        ? session.consignments[0] as Record<string, unknown>
        : null;
    const consignmentCode = String(
        session.consignmentCode
        || consignment?.code
        || (orderCode ? `CC${orderCode}` : '')
    );
    const sessionVars: CollectionVars = {
        env,
        token,
        access_token: token,
        accessToken: token,
        userId,
        uid: userId,
        _encodedUid: userId,
        cartId,
        _cartId: cartId,
        guid: cartId,
        orderCode,
        consignmentCode,
        fluentEntityId: String(session.fluentEntityId || consignment?.middlewareID || consignment?.entityId || ''),
        productCode: String(session.productCode || ''),
        offerIds: String(session.productCode || envVars.offerIds || ''),
        voucherId: String(session.voucherId || ''),
        fields: localStorage.getItem(COMMERCE_FIELDS_KEY) || 'FULL',
        lang: readHubCommerceLang(),
        channel: channelOfSession({
            channel: String(session.channel || ''),
            clientId: String(session.clientId || ''),
            token: token
        }) || localStorage.getItem(COMMERCE_CHANNEL_KEY) || 'isc',
        clientId: String(session.clientId || ''),
        trexApiKey: localStorage.getItem('hub.trexApiKey') || '',
        atlasApiKey: localStorage.getItem('hub.atlasApiKey') || localStorage.getItem('hub.atlasToken') || '',
        atlasToken: localStorage.getItem('hub.atlasToken') || '',
        mwApiKey: localStorage.getItem('hub.mwApiKey') || '',
        client_secret: localStorage.getItem('hub.occClientSecret') || 'Ch@ng1@2019',
        ciamClientId: localStorage.getItem('hub.ciamClientId') || '5htA9RTVBsrbztpGKjtDrA8R',
        ciamClientSecret: localStorage.getItem('hub.ciamClientSecret') || '',
        ciamAccessToken: token,
        distanceToken: localStorage.getItem('hub.distanceToken') || '',
        distanceEmail: localStorage.getItem('hub.distanceEmail') || '',
        distancePassword: localStorage.getItem('hub.distancePassword') || '',
        search_query: String(session.searchQuery || 'bcrs'),
        currentUser: userId,
        suiteId: '',
        hubToken: localStorage.getItem('hubToken') || ''
    };
    const merged: CollectionVars = { ...envVars, ...sessionVars };
    for (const [key, value] of Object.entries(envVars)) {
        if (value && !sessionVars[key]) {
            merged[key] = value;
        }
    }
    for (const [key, value] of Object.entries(merged)) {
        merged[key] = substitute(value, merged);
    }
    return merged;
}

export function captureTokenFromResponse(raw: string, hint?: { name?: string; body?: string }): boolean {
    let parsed: Record<string, unknown>;
    try {
        parsed = JSON.parse(raw) as Record<string, unknown>;
    } catch {
        return false;
    }
    const token = String(parsed.token || parsed.access_token || parsed.guestToken || parsed.accessToken || '');
    if (!token) {
        return false;
    }
    let session: Record<string, unknown> = {};
    try {
        session = JSON.parse(localStorage.getItem(COMMERCE_SESSION_KEY) || '{}') as Record<string, unknown>;
    } catch {
        session = {};
    }
    const hintText = `${hint?.name || ''} ${hint?.body || ''}`.toLowerCase();
    const channelRaw = String(parsed.channel || (hintText.includes('wechat') ? 'wechat' : hintText.includes('isc') ? 'isc' : ''));
    const channel = (channelRaw === 'wechat' ? 'wechat' : channelRaw === 'isc' ? 'isc' : '') as CommerceChannel | '';
    const next: Record<string, unknown> = {
        ...session,
        token,
        accessToken: token,
        guestToken: token,
        clientId: parsed.clientId || session.clientId
    };
    if (parsed.userId) {
        next.userId = parsed.userId;
    }
    if (channel) {
        next.channel = channel;
        persistHubChannel(channel, { clearSession: false });
    }
    localStorage.setItem(COMMERCE_SESSION_KEY, JSON.stringify(next));
    return true;
}

export function substitute(template: string, vars: CollectionVars): string {
    return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
        const value = vars[key];
        return value == null ? `{{${key}}}` : value;
    });
}

function joinUrl(base: string, path: string): string {
    if (!base) {
        return path.startsWith('/') ? path : `/${path}`;
    }
    if (path.startsWith('http://') || path.startsWith('https://')) {
        return path;
    }
    return `${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
}

function isPlaceholderHost(url: string): boolean {
    return /YOUR-[A-Z0-9-]+-HOST/i.test(url);
}

export interface SendResult {
    status: number;
    body: string;
    url: string;
}

function pretty(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) {
        return '';
    }
    try {
        return JSON.stringify(JSON.parse(trimmed), null, 2);
    } catch {
        return raw;
    }
}

export interface ResolvedCollectionRequest {
    method: string;
    url: string;
    headers: Record<string, string>;
    body: string;
    kind: string;
}

export function previewCollectionRequest(input: {
    collection: ApiCollection;
    request: ApiRequest;
    body?: string;
    headers?: Record<string, string>;
    path?: string;
    vars?: CollectionVars;
}): ResolvedCollectionRequest {
    const vars = input.vars || collectionVars();
    const method = input.request.method.toUpperCase();
    const rawTarget = input.path ?? input.request.url ?? input.request.path;
    const path = substitute(rawTarget, vars);
    const base = substitute(input.collection.base_url || '', vars);
    const headersIn = { ...(input.request.headers || {}), ...(input.headers || {}) };
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries(headersIn)) {
        headers[key] = substitute(String(value), vars);
    }
    const rawBody = input.body ?? input.request.body ?? '';
    const body = rawBody ? substitute(rawBody, vars) : '';
    const kind = input.collection.kind || (path.startsWith('/') && !path.startsWith('//') ? 'hub' : 'proxy');
    const url = kind === 'hub' || /^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith('{{')
        ? path
        : base ? joinUrl(base, path) : path;
    return { method, url, headers, body, kind };
}

export async function sendCollectionRequest(input: {
    collection: ApiCollection;
    request: ApiRequest;
    body?: string;
    headers?: Record<string, string>;
    path?: string;
    vars?: CollectionVars;
}): Promise<SendResult> {
    const resolved = previewCollectionRequest(input);
    const { method, headers, body, kind } = resolved;
    const target = resolved.url;

    const canSendBody = method !== 'GET' && method !== 'HEAD';
    const unresolved = new Set<string>();
    for (const value of [target, ...(canSendBody ? [body] : []), ...Object.values(headers)]) {
        for (const match of value.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)) {
            unresolved.add(match[1]);
        }
    }
    if (unresolved.size) {
        throw new Error(`Set collection variables: ${[...unresolved].sort().join(', ')}`);
    }
    const signal = AbortSignal.timeout(30_000);

    if (kind !== 'hub') {
        let upstream: URL;
        try {
            upstream = new URL(target);
        } catch {
            throw new Error('Set an absolute HTTP or HTTPS URL, or a collection base URL.');
        }
        if (!['http:', 'https:'].includes(upstream.protocol) || isPlaceholderHost(upstream.hostname)) {
            throw new Error('Set a valid HTTP or HTTPS host for this collection.');
        }
        const response = await hubFetch('/api/http/proxy', {
            method: 'POST',
            signal,
            body: JSON.stringify({
                url: target,
                method,
                headers,
                body: canSendBody ? body : undefined
            })
        });
        const text = await response.text();
        let parsed: { status?: number; body?: string; error?: string } = {};
        try {
            parsed = JSON.parse(text) as { status?: number; body?: string; error?: string };
        } catch {
            parsed = { status: response.status, body: text };
        }
        if (!response.ok && parsed.error) {
            throw new Error(parsed.error);
        }
        const inner = parsed.body == null ? text : String(parsed.body);
        return {
            status: parsed.status ?? response.status,
            body: parsed.error ? `${parsed.error}\n${pretty(inner)}`.trim() : pretty(inner),
            url: target
        };
    }

    if (!/^\/api(?:\/|$)/.test(target)) {
        throw new Error('Hub requests must use a relative /api path.');
    }
    const hubPath = target;
    const init: RequestInit = { method, headers, signal };
    if (canSendBody && body) {
        init.body = body;
        if (!headers['Content-Type'] && !headers['content-type']) {
            headers['Content-Type'] = 'application/json';
        }
    }
    const response = await hubFetch(hubPath, init);
    const text = await response.text();
    return { status: response.status, body: pretty(text), url: hubPath };
}

export function toPostmanCollection(collections: ApiCollection[], vars: CollectionVars) {
    return {
        info: {
            name: 'BCRS Automation Hub — shared API collections',
            schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
            description: 'Hub OCC, Fluent/middleware, TREX/Mirakl, Atlas, CIAM, 2C2P. {{vars}} match the hub API Collections page.'
        },
        item: collections.map(col => ({
            name: col.name,
            description: col.description,
            item: groupByFolder(col.requests).map(([folder, requests]) => ({
                name: folder,
                item: requests.map(request => ({
                    name: request.name,
                    request: {
                        method: request.method,
                        header: Object.entries(request.headers || {}).map(([key, value]) => ({ key, value, type: 'text' })),
                        url: postmanUrl(col, request),
                        body: request.body ? {
                            mode: 'raw',
                            raw: request.body,
                            options: { raw: { language: request.headers?.['Content-Type']?.includes('x-www-form-urlencoded') ? 'text' : 'json' } }
                        } : undefined,
                        description: request.description
                    }
                }))
            }))
        })),
        variable: Object.entries(vars).map(([key, value]) => ({ key, value }))
    };
}

function postmanUrl(col: ApiCollection, request: ApiRequest) {
    if (request.url) {
        return request.url;
    }
    if (col.kind === 'proxy' && col.base_url) {
        return `${col.base_url.replace(/\/$/, '')}${request.path.startsWith('/') ? request.path : `/${request.path}`}`;
    }
    return `{{hubBaseUrl}}${request.path.startsWith('/') ? request.path : `/${request.path}`}`;
}

export function groupByFolder(requests: ApiRequest[]): Array<[string, ApiRequest[]]> {
    const order: string[] = [];
    const map = new Map<string, ApiRequest[]>();
    for (const request of requests) {
        const folder = request.folder || 'Requests';
        if (!map.has(folder)) {
            order.push(folder);
            map.set(folder, []);
        }
        map.get(folder)!.push(request);
    }
    return order.map(folder => [folder, map.get(folder)!]);
}

export function downloadJson(filename: string, data: unknown) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
}
