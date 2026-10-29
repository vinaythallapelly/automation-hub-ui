export interface ImportedRequest {
    name: string;
    method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
    path: string;
    url: string;
    headers: Record<string, string>;
    body: string;
    folder: string;
    expected_status: number;
    description?: string;
}

export interface ImportedCollection {
    id?: string;
    name: string;
    description: string;
    base_url: string;
    environment_id: string;
    kind: 'hub' | 'occ' | 'proxy';
    requests: ImportedRequest[];
}

export interface ImportedEnvironment {
    id: string;
    name: string;
    variables: Record<string, string>;
}

export type ParsedImport =
    | { kind: 'curl'; request: ImportedRequest }
    | { kind: 'collection'; collections: ImportedCollection[] }
    | { kind: 'environment'; environment: ImportedEnvironment }
    | { kind: 'catalog'; collections: ImportedCollection[]; environments: ImportedEnvironment[] };

const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const FLAGS_WITH_ARGS = new Set([
    '-X', '--request',
    '-H', '--header',
    '-d', '--data', '--data-raw', '--data-binary', '--data-ascii', '--data-urlencode', '--json',
    '-u', '--user',
    '-A', '--user-agent',
    '-b', '--cookie',
    '-e', '--referer',
    '-o', '--output',
    '--url',
    '--connect-timeout', '--max-time', '-m'
]);

export function looksLikeCurl(raw: string): boolean {
    return /^\s*curl\b/i.test(raw);
}

export function catalogSlug(raw: string, fallback = 'item'): string {
    const value = (raw || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (!value) {
        return `${fallback}-${Math.random().toString(36).slice(2, 8)}`;
    }
    return value.length > 72 ? value.slice(0, 72) : value;
}

export function parseImport(raw: string): ParsedImport {
    const trimmed = raw.trim();
    if (!trimmed) {
        throw new Error('Paste a cURL command or Postman JSON');
    }
    if (looksLikeCurl(trimmed)) {
        return { kind: 'curl', request: curlToRequest(parseCurl(trimmed)) };
    }
    let json: unknown;
    try {
        json = JSON.parse(trimmed);
    } catch {
        throw new Error('Not cURL and not valid JSON. Paste a curl command or a Postman collection/environment file.');
    }
    return parseImportJson(json);
}

export function parseImportJson(json: unknown): ParsedImport {
    if (!json || typeof json !== 'object') {
        throw new Error('Import JSON must be an object');
    }
    const obj = json as Record<string, unknown>;
    if (Array.isArray(obj.collections) || Array.isArray(obj.environments)) {
        return {
            kind: 'catalog',
            collections: Array.isArray(obj.collections)
                ? (obj.collections as unknown[]).map(item => normalizeCollection(item))
                : [],
            environments: Array.isArray(obj.environments)
                ? (obj.environments as unknown[]).map(item => normalizeEnvironment(item))
                : []
        };
    }
    if (typeof obj.info === 'object' && obj.info || Array.isArray(obj.item)) {
        return { kind: 'collection', collections: postmanToCollections(obj) };
    }
    if (Array.isArray(obj.values) && (obj.name || obj.id)) {
        return { kind: 'environment', environment: postmanToEnvironment(obj) };
    }
    throw new Error('Unrecognized JSON. Use a Postman collection, Postman environment, or hub catalog.json.');
}

export function parseCurl(raw: string): {
    method: string;
    url: string;
    headers: Record<string, string>;
    body: string;
} {
    const tokens = tokenize(stripLineContinuations(raw.trim()));
    if (tokens.length === 0 || tokens[0].toLowerCase() !== 'curl') {
        throw new Error('Command must start with curl');
    }
    let method = '';
    let url = '';
    let body = '';
    let jsonHint = false;
    const headers: Record<string, string> = {};
    for (let i = 1; i < tokens.length; i += 1) {
        const token = tokens[i];
        const next = tokens[i + 1];
        if (token === '-X' || token === '--request') {
            method = String(next || '').toUpperCase();
            i += 1;
            continue;
        }
        if (token === '--url') {
            url = next || '';
            i += 1;
            continue;
        }
        if (token === '-H' || token === '--header') {
            const [key, ...rest] = String(next || '').split(':');
            if (key.trim()) {
                headers[key.trim()] = rest.join(':').trim();
            }
            i += 1;
            continue;
        }
        if (token === '-d' || token === '--data' || token === '--data-raw' || token === '--data-binary' || token === '--data-ascii') {
            body = joinData(body, next || '');
            i += 1;
            continue;
        }
        if (token === '--data-urlencode') {
            body = joinData(body, next || '', '&');
            i += 1;
            continue;
        }
        if (token === '--json') {
            body = next || '';
            jsonHint = true;
            i += 1;
            continue;
        }
        if (token === '-u' || token === '--user') {
            headers.Authorization = `Basic ${btoaUtf8(next || '')}`;
            i += 1;
            continue;
        }
        if (token === '-A' || token === '--user-agent') {
            headers['User-Agent'] = next || '';
            i += 1;
            continue;
        }
        if (token === '-b' || token === '--cookie') {
            headers.Cookie = next || '';
            i += 1;
            continue;
        }
        if (token === '-e' || token === '--referer') {
            headers.Referer = next || '';
            i += 1;
            continue;
        }
        if (FLAGS_WITH_ARGS.has(token)) {
            i += 1;
            continue;
        }
        if (token.startsWith('-')) {
            continue;
        }
        if (!url && (looksLikeUrl(token) || tokens.length > 2)) {
            url = token;
        }
    }
    if (!url) {
        throw new Error('cURL is missing a URL');
    }
    if (!method) {
        method = body ? 'POST' : 'GET';
    }
    if (jsonHint && !headerHas(headers, 'Content-Type')) {
        headers['Content-Type'] = 'application/json';
    }
    return { method, url, headers, body };
}

export function curlToRequest(parsed: ReturnType<typeof parseCurl>, folder = 'Imported'): ImportedRequest {
    return {
        name: nameFromUrl(parsed.url),
        method: asMethod(parsed.method),
        path: parsed.url,
        url: parsed.url,
        headers: parsed.headers,
        body: parsed.body,
        folder,
        expected_status: 200
    };
}

export function toCurlCommand(input: {
    method: string;
    url: string;
    headers?: Record<string, string>;
    body?: string;
}): string {
    const lines = [
        `curl --request ${asMethod(input.method)}`,
        `  --url ${shellQuote(input.url)}`
    ];
    for (const [key, value] of Object.entries(input.headers || {})) {
        if (!key.trim()) {
            continue;
        }
        lines.push(`  --header ${shellQuote(`${key}: ${value}`)}`);
    }
    if (input.body && asMethod(input.method) !== 'GET') {
        lines.push(`  --data ${shellQuote(input.body)}`);
    }
    return lines.join(' \\\n');
}

export function shellQuote(value: string): string {
    if (value === '') {
        return "''";
    }
    return `'${value.replace(/'/g, "'\\''")}'`;
}

function postmanToCollections(obj: Record<string, unknown>): ImportedCollection[] {
    const info = (obj.info && typeof obj.info === 'object' ? obj.info : {}) as Record<string, unknown>;
    const items = Array.isArray(obj.item) ? obj.item : [];
    if (looksLikeHubExport(items)) {
        return items.map(item => collectionFromPostmanItem(item as Record<string, unknown>));
    }
    const requests = flattenPostmanItems(items, '');
    if (requests.length === 0) {
        throw new Error('Postman collection has no requests');
    }
    return [{
        id: catalogSlug(String(info.name || 'imported')),
        name: String(info.name || 'Imported'),
        description: String(info.description || ''),
        base_url: '',
        environment_id: '',
        kind: inferKind(requests),
        requests
    }];
}

function collectionFromPostmanItem(item: Record<string, unknown>): ImportedCollection {
    const name = String(item.name || 'Imported');
    const requests = flattenPostmanItems(Array.isArray(item.item) ? item.item : [], '');
    return {
        id: catalogSlug(name),
        name,
        description: String(item.description || ''),
        base_url: '',
        environment_id: '',
        kind: inferKind(requests),
        requests
    };
}

function looksLikeHubExport(items: unknown[]): boolean {
    if (items.length < 2) {
        return false;
    }
    return items.every(item => {
        if (!item || typeof item !== 'object') {
            return false;
        }
        const node = item as Record<string, unknown>;
        if (node.request) {
            return false;
        }
        const folders = node.item;
        return Array.isArray(folders) && folders.some(folder => {
            if (!folder || typeof folder !== 'object') {
                return false;
            }
            const nested = (folder as Record<string, unknown>).item;
            return Array.isArray(nested) && nested.some(req => req && typeof req === 'object' && 'request' in (req as object));
        });
    });
}

function flattenPostmanItems(items: unknown[], folder: string): ImportedRequest[] {
    const out: ImportedRequest[] = [];
    for (const item of items) {
        if (!item || typeof item !== 'object') {
            continue;
        }
        const node = item as Record<string, unknown>;
        const name = String(node.name || 'Request');
        if (Array.isArray(node.item)) {
            const nextFolder = folder ? `${folder}/${name}` : name;
            out.push(...flattenPostmanItems(node.item, nextFolder));
        }
        if (node.request) {
            out.push(postmanItemToRequest(node, folder));
        }
    }
    return out;
}

function postmanItemToRequest(item: Record<string, unknown>, folder: string): ImportedRequest {
    const req = typeof item.request === 'string'
        ? { method: 'GET', url: item.request }
        : (item.request && typeof item.request === 'object' ? item.request as Record<string, unknown> : {});
    const url = postmanUrlToString(req.url);
    const headers = postmanHeaders(req.header);
    const body = postmanBody(req.body);
    return {
        name: String(item.name || nameFromUrl(url)),
        method: asMethod(String(req.method || 'GET')),
        path: url,
        url,
        headers,
        body,
        folder: folder || 'Imported',
        expected_status: 200,
        description: typeof req.description === 'string' ? req.description : String(item.description || '')
    };
}

function postmanUrlToString(url: unknown): string {
    if (typeof url === 'string') {
        return url;
    }
    if (!url || typeof url !== 'object') {
        return '';
    }
    const obj = url as Record<string, unknown>;
    if (typeof obj.raw === 'string' && obj.raw) {
        return obj.raw;
    }
    const host = Array.isArray(obj.host) ? obj.host.join('.') : String(obj.host || '');
    const path = Array.isArray(obj.path) ? obj.path.join('/') : String(obj.path || '');
    const protocol = String(obj.protocol || 'https').replace(/:$/, '');
    const query = Array.isArray(obj.query)
        ? (obj.query as Array<Record<string, unknown>>)
            .filter(entry => entry && entry.disabled !== true)
            .map(entry => `${encodeURIComponent(String(entry.key || ''))}=${encodeURIComponent(String(entry.value || ''))}`)
            .join('&')
        : '';
    const joined = `${protocol}://${host}${path ? `/${path.replace(/^\//, '')}` : ''}`;
    return query ? `${joined}?${query}` : joined;
}

function postmanHeaders(header: unknown): Record<string, string> {
    const out: Record<string, string> = {};
    if (!Array.isArray(header)) {
        return out;
    }
    for (const row of header) {
        if (!row || typeof row !== 'object') {
            continue;
        }
        const item = row as Record<string, unknown>;
        if (item.disabled === true) {
            continue;
        }
        const key = String(item.key || '').trim();
        if (key) {
            out[key] = String(item.value ?? '');
        }
    }
    return out;
}

function postmanBody(body: unknown): string {
    if (!body || typeof body !== 'object') {
        return '';
    }
    const obj = body as Record<string, unknown>;
    if (typeof obj.raw === 'string') {
        return obj.raw;
    }
    if (obj.mode === 'urlencoded' && Array.isArray(obj.urlencoded)) {
        return (obj.urlencoded as Array<Record<string, unknown>>)
            .filter(entry => entry && entry.disabled !== true)
            .map(entry => `${encodeURIComponent(String(entry.key || ''))}=${encodeURIComponent(String(entry.value || ''))}`)
            .join('&');
    }
    if (obj.mode === 'formdata' && Array.isArray(obj.formdata)) {
        return JSON.stringify(
            Object.fromEntries(
                (obj.formdata as Array<Record<string, unknown>>)
                    .filter(entry => entry && entry.disabled !== true && entry.type !== 'file')
                    .map(entry => [String(entry.key || ''), String(entry.value ?? entry.src ?? '')])
            )
        );
    }
    return '';
}

function postmanToEnvironment(obj: Record<string, unknown>): ImportedEnvironment {
    const name = String(obj.name || obj.id || 'Imported');
    const variables: Record<string, string> = {};
    if (Array.isArray(obj.values)) {
        for (const row of obj.values) {
            if (!row || typeof row !== 'object') {
                continue;
            }
            const item = row as Record<string, unknown>;
            if (item.enabled === false) {
                continue;
            }
            const key = String(item.key || '').trim();
            if (key) {
                variables[key] = String(item.value ?? '');
            }
        }
    }
    return { id: catalogSlug(name), name, variables };
}

function normalizeCollection(raw: unknown): ImportedCollection {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const requests = Array.isArray(obj.requests)
        ? obj.requests.map(item => normalizeRequest(item))
        : [];
    const name = String(obj.name || 'Imported');
    return {
        id: String(obj.id || catalogSlug(name)),
        name,
        description: String(obj.description || ''),
        base_url: String(obj.base_url || obj.baseUrl || ''),
        environment_id: String(obj.environment_id || obj.environmentId || ''),
        kind: obj.kind === 'hub' || obj.kind === 'occ' ? obj.kind : inferKind(requests),
        requests
    };
}

function normalizeRequest(raw: unknown): ImportedRequest {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const url = String(obj.url || obj.path || '');
    return {
        name: String(obj.name || nameFromUrl(url)),
        method: asMethod(String(obj.method || 'GET')),
        path: String(obj.path || url),
        url,
        headers: obj.headers && typeof obj.headers === 'object' && !Array.isArray(obj.headers)
            ? Object.fromEntries(Object.entries(obj.headers as Record<string, unknown>).map(([key, value]) => [key, String(value ?? '')]))
            : {},
        body: String(obj.body || ''),
        folder: String(obj.folder || 'Imported'),
        expected_status: Number(obj.expected_status || obj.expectedStatus || 200),
        description: obj.description == null ? undefined : String(obj.description)
    };
}

function normalizeEnvironment(raw: unknown): ImportedEnvironment {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    if (Array.isArray(obj.values)) {
        return postmanToEnvironment(obj);
    }
    const name = String(obj.name || obj.id || 'Imported');
    const variables: Record<string, string> = {};
    if (obj.variables && typeof obj.variables === 'object' && !Array.isArray(obj.variables)) {
        for (const [key, value] of Object.entries(obj.variables as Record<string, unknown>)) {
            variables[key] = String(value ?? '');
        }
    }
    return { id: String(obj.id || catalogSlug(name)), name, variables };
}

function inferKind(requests: ImportedRequest[]): 'hub' | 'occ' | 'proxy' {
    if (requests.length > 0 && requests.every(req => (req.url || req.path).startsWith('/') && !(req.url || req.path).startsWith('//'))) {
        return 'hub';
    }
    return 'proxy';
}

function asMethod(raw: string): ImportedRequest['method'] {
    const method = (raw || 'GET').toUpperCase();
    return METHODS.has(method) ? method as ImportedRequest['method'] : 'GET';
}

function nameFromUrl(url: string): string {
    try {
        const parsed = new URL(url.replace(/^\{\{[^}]+\}\}/, 'https://placeholder.local'));
        const parts = parsed.pathname.split('/').filter(Boolean);
        return decodeURIComponent(parts[parts.length - 1] || parsed.hostname || 'Imported request');
    } catch {
        const parts = url.split('?')[0].split('/').filter(Boolean);
        return parts[parts.length - 1] || 'Imported request';
    }
}

function looksLikeUrl(token: string): boolean {
    return /^(https?:\/\/|{{)/i.test(token) || token.startsWith('/');
}

function headerHas(headers: Record<string, string>, name: string): boolean {
    const lower = name.toLowerCase();
    return Object.keys(headers).some(key => key.toLowerCase() === lower);
}

function joinData(current: string, next: string, sep = '&'): string {
    if (!current) {
        return next;
    }
    return `${current}${sep}${next}`;
}

function stripLineContinuations(raw: string): string {
    return raw.replace(/\\\r?\n/g, ' ');
}

function tokenize(input: string): string[] {
    const out: string[] = [];
    let current = '';
    let quote: '"' | "'" | null = null;
    let escape = false;
    for (let i = 0; i < input.length; i += 1) {
        const ch = input[i];
        if (escape) {
            current += ch;
            escape = false;
            continue;
        }
        if (ch === '\\' && quote !== "'") {
            escape = true;
            continue;
        }
        if (quote) {
            if (ch === quote) {
                quote = null;
            } else {
                current += ch;
            }
            continue;
        }
        if (ch === '"' || ch === "'") {
            quote = ch;
            continue;
        }
        if (/\s/.test(ch)) {
            if (current) {
                out.push(current);
                current = '';
            }
            continue;
        }
        current += ch;
    }
    if (current) {
        out.push(current);
    }
    return out;
}

function btoaUtf8(value: string): string {
    return btoa(value);
}
