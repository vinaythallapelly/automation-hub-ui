export const HUB_ENV_STORAGE_KEY = 'b44_selected_env_id';
export const COMMERCE_ENV_STORAGE_KEY = 'commerceCiamEnv';
export const COMMERCE_SESSION_KEY = 'commerceSession';
export const COMMERCE_CHANNEL_KEY = 'commerceChannel';
export const COMMERCE_LANG_KEY = 'commerceOccLang';
export const COMMERCE_FIELDS_KEY = 'commerceOccFields';
export const HUB_ENV_CHANGED_EVENT = 'hub-env-changed';
export const HUB_CHANNEL_CHANGED_EVENT = 'hub-channel-changed';
export const HUB_LANG_CHANGED_EVENT = 'hub-lang-changed';
export const HUB_FIELDS_CHANGED_EVENT = 'hub-fields-changed';

export const COMMERCE_CHANNELS = ['isc', 'wechat'] as const;
export type CommerceChannel = (typeof COMMERCE_CHANNELS)[number];

export const COMMERCE_LANGS = ['en', 'zh'] as const;
export type CommerceLang = (typeof COMMERCE_LANGS)[number];

export const OCC_FIELDS = ['BASIC', 'DEFAULT', 'FULL', 'NO-CACHE', 'ISCAPP', 'WECHAT'] as const;
export type OccFields = (typeof OCC_FIELDS)[number];

const ALIASES: Record<string, string> = {
    uat: 'uat',
    uat2: 'uat',
    local: 'local',
    localhost: 'local',
    sit: 'sit',
    dev: 'sit'
};

export function canonicalCommerceEnv(raw?: string | null): string {
    const value = String(raw || '').trim();
    if (!value) {
        return '';
    }
    const lower = value.toLowerCase();
    return ALIASES[lower] || ALIASES[value] || lower;
}

export function readHubCommerceEnv(): string {
    const header = canonicalCommerceEnv(
        localStorage.getItem(COMMERCE_ENV_STORAGE_KEY) || localStorage.getItem(HUB_ENV_STORAGE_KEY)
    );
    if (header) {
        return header;
    }
    try {
        const session = JSON.parse(localStorage.getItem(COMMERCE_SESSION_KEY) || 'null') as { env?: string } | null;
        const fromSession = canonicalCommerceEnv(session?.env);
        if (fromSession) {
            return fromSession;
        }
    } catch {
        /* ignore */
    }
    return 'sit';
}

export function occEnvForCiam(raw?: string | null): string {
    return canonicalCommerceEnv(raw) || readHubCommerceEnv() || 'sit';
}

export function isLocalHybrisUnreachable(error: string): boolean {
    const lower = error.toLowerCase();
    return lower.includes('localhost:9002')
        || lower.includes('occ path not found')
        || lower.includes('connection refused')
        || lower.includes('connect timed out')
        || lower.includes('http connect timed out')
        || lower.includes('i/o error')
        || lower.includes('failed to respond')
        || lower.includes('the operation was aborted')
        || lower.includes('aborterror')
        || lower.includes('pkix');
}

export function persistHubEnv(envId: string, options: { clearMismatchedSession?: boolean } = {}) {
    const id = canonicalCommerceEnv(envId) || envId;
    localStorage.setItem(HUB_ENV_STORAGE_KEY, id);
    localStorage.setItem(COMMERCE_ENV_STORAGE_KEY, id);
    if (options.clearMismatchedSession) {
        try {
            const session = JSON.parse(localStorage.getItem(COMMERCE_SESSION_KEY) || 'null') as { env?: string } | null;
            if (session?.env && canonicalCommerceEnv(session.env) !== id) {
                localStorage.removeItem(COMMERCE_SESSION_KEY);
            }
        } catch {
            localStorage.removeItem(COMMERCE_SESSION_KEY);
        }
    }
    if (!wechatAllowedForEnv(id) && localStorage.getItem(COMMERCE_CHANNEL_KEY) === 'wechat') {
        persistHubChannel('isc', { clearSession: true });
    }
    window.dispatchEvent(new CustomEvent(HUB_ENV_CHANGED_EVENT, { detail: { env: id } }));
}

export function wechatAllowedForEnv(env?: string | null): boolean {
    const id = canonicalCommerceEnv(env);
    return id === 'local' || id === 'uat';
}

export function channelFromClientId(clientId?: string | null): CommerceChannel {
    const id = String(clientId || '').trim().toLowerCase();
    if (id.includes('wechat') || id.includes('wcmp') || id.includes('mobileapp')) {
        return 'wechat';
    }
    return 'isc';
}

export function looksLikeJwt(token?: string | null): boolean {
    const raw = String(token || '').replace(/^Bearer\s+/i, '').trim();
    if (raw.length < 20) {
        return false;
    }
    const parts = raw.split('.');
    return parts.length === 3 && parts.every(part => part.length > 0);
}

export function jwtClientId(token?: string | null): string {
    if (!token) {
        return '';
    }
    try {
        const raw = token.replace(/^Bearer\s+/i, '').trim().split('.')[1];
        if (!raw) {
            return '';
        }
        const json = JSON.parse(atob(raw.replace(/-/g, '+').replace(/_/g, '/'))) as Record<string, unknown>;
        const value = json.client_id || json.clientId || json.azp;
        return value == null ? '' : String(value);
    } catch {
        return '';
    }
}

export function normalizeCommerceChannel(raw?: string | null): CommerceChannel | '' {
    if (!raw) {
        return '';
    }
    const value = String(raw).trim().toLowerCase();
    if (value === 'wechat' || value === 'wcmp' || value === 'wechat_mini' || value === 'wechat-mini') {
        return 'wechat';
    }
    if (value === 'isc') {
        return 'isc';
    }
    return '';
}

export function channelOfSession(session?: {
    channel?: string | null;
    clientId?: string | null;
    token?: string | null;
    userToken?: string | null;
} | null): CommerceChannel {
    if (session?.clientId) {
        return channelFromClientId(session.clientId);
    }
    const fromJwt = jwtClientId(session?.userToken || session?.token);
    if (fromJwt) {
        return channelFromClientId(fromJwt);
    }
    return normalizeCommerceChannel(session?.channel) || readHubCommerceChannel();
}

export function readHubCommerceChannel(env?: string | null): CommerceChannel {
    const raw = String(localStorage.getItem(COMMERCE_CHANNEL_KEY) || 'isc').trim().toLowerCase();
    const channel: CommerceChannel = raw === 'wechat' || raw === 'wcmp' ? 'wechat' : 'isc';
    if (channel === 'wechat' && !wechatAllowedForEnv(env ?? readHubCommerceEnv())) {
        return 'isc';
    }
    return channel;
}

export function persistHubChannel(channel: CommerceChannel, options: { clearSession?: boolean } = {}) {
    const env = readHubCommerceEnv();
    const next: CommerceChannel = channel === 'wechat' && !wechatAllowedForEnv(env) ? 'isc' : channel;
    const previous = String(localStorage.getItem(COMMERCE_CHANNEL_KEY) || 'isc').trim().toLowerCase();
    localStorage.setItem(COMMERCE_CHANNEL_KEY, next);
    if (previous !== next) {
        persistHubLang(defaultLangForChannel(next));
        persistOccFields(defaultFieldsForChannel(next));
    }
    if (options.clearSession) {
        clearCommerceWorkspace();
    }
    window.dispatchEvent(new CustomEvent(HUB_CHANNEL_CHANGED_EVENT, { detail: { channel: next } }));
}

export function defaultLangForChannel(channel?: string | null): CommerceLang {
    return channel === 'wechat' ? 'zh' : 'en';
}

export function normalizeCommerceLang(raw?: string | null): CommerceLang {
    const value = String(raw || '').trim().toLowerCase();
    if (value.startsWith('zh')) {
        return 'zh';
    }
    return 'en';
}

export function readHubCommerceLang(): CommerceLang {
    const stored = localStorage.getItem(COMMERCE_LANG_KEY);
    if (stored) {
        return normalizeCommerceLang(stored);
    }
    return defaultLangForChannel(readHubCommerceChannel());
}

export function persistHubLang(lang: CommerceLang, options: { silent?: boolean } = {}) {
    const next = normalizeCommerceLang(lang);
    localStorage.setItem(COMMERCE_LANG_KEY, next);
    if (!options.silent) {
        window.dispatchEvent(new CustomEvent(HUB_LANG_CHANGED_EVENT, { detail: { lang: next } }));
    }
}

export function defaultFieldsForChannel(channel?: string | null): OccFields {
    return channel === 'wechat' ? 'ISCAPP' : 'FULL';
}

export function loadOccFields(): OccFields {
    const stored = localStorage.getItem(COMMERCE_FIELDS_KEY);
    return OCC_FIELDS.includes(stored as OccFields)
        ? stored as OccFields
        : defaultFieldsForChannel(readHubCommerceChannel());
}

export function persistOccFields(fields: OccFields) {
    localStorage.setItem(COMMERCE_FIELDS_KEY, fields);
    window.dispatchEvent(new CustomEvent(HUB_FIELDS_CHANGED_EVENT, { detail: { fields } }));
}

const COMMERCE_WORKSPACE_KEYS = [
    COMMERCE_SESSION_KEY,
    'commerceCheckoutDraft',
    'commerceSelectedProduct',
    'cagPaymentResponse',
    'cagPaymentRaw',
    'cagLastOrderCode'
];

export function clearCommerceWorkspace() {
    COMMERCE_WORKSPACE_KEYS.forEach(key => localStorage.removeItem(key));
    ['cagLastOrderCode', 'cagPaymentResponse'].forEach(key => sessionStorage.removeItem(key));
}

export const DEFAULT_CIAM_LOGIN_URL =
    'https://uat-auth1.changiairport.com/oidc/op/v1.0/4_083EHoJrHrapb5XyILE8Gg/authorize?client_id=5htA9RTVBsrbztpGKjtDrA8R&redirect_uri=https://dev.ishopchangi.com/login&scope=openid+profile+email+phone+UID&response_type=code';

export function withCiamAuthorizeParams(loginUrl?: string): string {
    const raw = String(loginUrl || DEFAULT_CIAM_LOGIN_URL).trim() || DEFAULT_CIAM_LOGIN_URL;
    try {
        const url = new URL(raw);
        if (!url.searchParams.get('state')) {
            url.searchParams.set('state', crypto.randomUUID());
        }
        if (!url.searchParams.get('nonce')) {
            url.searchParams.set('nonce', crypto.randomUUID());
        }
        url.searchParams.set('prompt', 'login');
        return url.toString();
    } catch {
        return raw;
    }
}

export function beginCiamReauth(loginUrl?: string): boolean {
    const now = Date.now();
    const last = Number(sessionStorage.getItem('ciamAutoReauthAt') || 0);
    if (last && now - last < 20000) {
        return false;
    }
    clearCommerceWorkspace();
    sessionStorage.setItem('ciamAutoReauthAt', String(now));
    window.location.replace(withCiamAuthorizeParams(loginUrl || DEFAULT_CIAM_LOGIN_URL));
    return true;
}
