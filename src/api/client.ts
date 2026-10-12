const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '')
    || '';

const TOKEN_KEY = 'hubToken';

export function artifactUrl(relativePath?: string | null): string | undefined {
    if (!relativePath) {
        return undefined;
    }
    if (relativePath.startsWith('http://') || relativePath.startsWith('https://')) {
        return relativePath;
    }
    const normalized = relativePath.replace(/^\/+/, '');
    return `${API_BASE_URL}/${normalized}`;
}

export function getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
    localStorage.setItem(TOKEN_KEY, token);
}

export async function ensureHubToken(): Promise<string> {
    const existing = getToken();
    if (existing) {
        return existing;
    }

    const email = 'ui@local.test';
    const password = 'Passw0rd!';

    const register = await fetch(`${API_BASE_URL}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            name: 'BCRS UI',
            email,
            password,
            role: 'ADMIN'
        })
    });

    if (register.ok) {
        const json = await register.json();
        if (json.token) {
            setToken(json.token);
            return json.token;
        }
    }

    const login = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
    });

    if (!login.ok) {
        throw new Error('Could not sign in to automation-be. Is it running on port 8083?');
    }

    const json = await login.json();
    if (!json.token) {
        throw new Error('Login succeeded but no token was returned');
    }
    setToken(json.token);
    return json.token;
}

export async function hubFetch(path: string, init: RequestInit = {}): Promise<Response> {
    const token = await ensureHubToken();
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
    }
    const response = await fetch(`${API_BASE_URL}${path}`, {
        ...init,
        headers
    });
    if (response.status === 403 || response.status === 401) {
        localStorage.removeItem(TOKEN_KEY);
        const retryToken = await ensureHubToken();
        headers.set('Authorization', `Bearer ${retryToken}`);
        return fetch(`${API_BASE_URL}${path}`, { ...init, headers });
    }
    return response;
}

export async function hubJson<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await hubFetch(path, init);
    if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `${response.status} ${response.statusText}`);
    }
    return response.json() as Promise<T>;
}
