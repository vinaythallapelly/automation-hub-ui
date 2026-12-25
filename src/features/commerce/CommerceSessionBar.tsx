import React, { useEffect, useRef, useState } from 'react';
import { toast } from '../../components/ui/Toast';
import { useApp } from '../../components/AppContext';
import {
    COMMERCE_SESSION_KEY,
    DEFAULT_CIAM_LOGIN_URL,
    HUB_ENV_CHANGED_EVENT,
    HUB_CHANNEL_CHANGED_EVENT,
    canonicalCommerceEnv,
    clearCommerceWorkspace,
    persistHubEnv,
    persistHubChannel,
    readHubCommerceChannel,
    readHubCommerceEnv,
    channelOfSession,
    withCiamAuthorizeParams
} from '../../lib/hubEnv';
import {
    CommerceSession,
    CommerceTarget,
    cartIdFrom,
    ciamUidOf,
    commerceCreateCart,
    commerceShopperProfile,
    commerceSessionFromToken,
    commerceToken,
    getCommerceTargets,
    isCiamLoggedIn,
    ensureCommerceCart,
    parseCommerceError
} from './commerceApi';

export function extractCiamCode(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) {
        return '';
    }
    try {
        const url = new URL(trimmed);
        return url.searchParams.get('code') || '';
    } catch {
        /* not a full URL */
    }
    const match = trimmed.match(/[?&]code=([^&]+)/);
    if (match?.[1]) {
        return decodeURIComponent(match[1]);
    }
    if (trimmed.startsWith('http') || /\/login\/?$/i.test(trimmed)) {
        return '';
    }
    return trimmed;
}

function loadSession(): CommerceSession | null {
    try {
        const raw = localStorage.getItem(COMMERCE_SESSION_KEY);
        return raw ? JSON.parse(raw) as CommerceSession : null;
    } catch {
        return null;
    }
}

function saveSession(session: CommerceSession | null) {
    if (!session) {
        localStorage.removeItem(COMMERCE_SESSION_KEY);
        return;
    }
    localStorage.setItem(COMMERCE_SESSION_KEY, JSON.stringify(session));
}

let guestTokenInflight: { key: string; done: Promise<CommerceSession | null> } | null = null;
const guestTokenFailAt = new Map<string, number>();

function ensureGuestToken(env: string, channel: ReturnType<typeof readHubCommerceChannel>): Promise<CommerceSession | null> {
    const key = `${env}:${channel}`;
    const failedAt = guestTokenFailAt.get(key) || 0;
    if (failedAt && Date.now() - failedAt < 30_000) {
        return Promise.resolve(null);
    }
    if (guestTokenInflight?.key === key) {
        return guestTokenInflight.done;
    }
    const done = commerceToken(env, channel, 15000)
        .then(token => {
            guestTokenFailAt.delete(key);
            return {
                ...token,
                env,
                channel: channelOfSession(token) || channel,
                userId: token.userId || 'anonymous',
                guestToken: token.guestToken || token.token
            } as CommerceSession;
        })
        .catch(error => {
            guestTokenFailAt.set(key, Date.now());
            toast.error(`${channel.toUpperCase()} OCC token failed`, parseCommerceError(error));
            return null;
        });
    guestTokenInflight = { key, done };
    return done;
}

export function useCommerceSession({ autoConnect = true } = {}) {
    const { activeEnv } = useApp();
    const [targets, setTargets] = useState<CommerceTarget[]>([]);
    const hubEnv = canonicalCommerceEnv(activeEnv?.slug) || canonicalCommerceEnv(activeEnv?.id) || readHubCommerceEnv() || 'local';
    const [env, setEnv] = useState(hubEnv);
    const [channel, setChannel] = useState(() => readHubCommerceChannel(hubEnv));
    const [session, setSessionState] = useState<CommerceSession | null>(loadSession);
    const [busy, setBusy] = useState(false);
    const [tokenDraft, setTokenDraft] = useState('');

    const setSession = (next: CommerceSession | null) => {
        if (next) {
            const tokenChannel = channelOfSession(next);
            next = { ...next, channel: tokenChannel };
            if (readHubCommerceChannel(next.env) !== tokenChannel) {
                persistHubChannel(tokenChannel, { clearSession: false });
            }
        }
        setSessionState(next);
        saveSession(next);
    };

    useEffect(() => {
        if (!activeEnv?.id) {
            const stored = loadSession();
            if (stored?.env) {
                setEnv(canonicalCommerceEnv(stored.env) || stored.env);
                setSessionState(stored);
            } else {
                setEnv(readHubCommerceEnv() || 'local');
            }
            return;
        }
        const nextEnv = canonicalCommerceEnv(activeEnv.slug) || canonicalCommerceEnv(activeEnv.id) || activeEnv.slug || 'local';
        setEnv(nextEnv);
        const stored = loadSession();
        if (stored && canonicalCommerceEnv(stored.env) === nextEnv) {
            setSessionState(stored);
        } else {
            setSessionState(null);
            if (stored && autoConnect) {
                saveSession(null);
            }
        }
    }, [activeEnv?.id, autoConnect]);

    useEffect(() => {
        getCommerceTargets()
            .then(items => {
                setTargets(items || []);
            })
            .catch(error => toast.error('Commerce targets', parseCommerceError(error)));
        const onHubEnv = () => {
            const nextEnv = readHubCommerceEnv() || 'local';
            setEnv(nextEnv);
            const stored = loadSession();
            if (!stored || canonicalCommerceEnv(stored.env) !== nextEnv) {
                setSessionState(null);
            }
        };
        window.addEventListener(HUB_ENV_CHANGED_EVENT, onHubEnv);
        const onChannel = () => {
            const selected = readHubCommerceChannel(readHubCommerceEnv() || env);
            setChannel(selected);
            setSessionState(loadSession());
        };
        window.addEventListener(HUB_CHANNEL_CHANGED_EVENT, onChannel);
        return () => {
            window.removeEventListener(HUB_ENV_CHANGED_EVENT, onHubEnv);
            window.removeEventListener(HUB_CHANNEL_CHANGED_EVENT, onChannel);
        };
    }, []);

    const profileAttempt = useRef('');

    useEffect(() => {
        if (!autoConnect || !session || !isCiamLoggedIn(session) || session.email) {
            return;
        }
        const key = `${session.token || ''}:${session.userId || ''}`;
        if (!key || profileAttempt.current === key) {
            return;
        }
        profileAttempt.current = key;
        const current = session;
        let cancelled = false;
        commerceShopperProfile(current)
            .then(profile => {
                if (cancelled || !profile?.email) {
                    return;
                }
                setSession({
                    ...current,
                    email: profile.email,
                    name: profile.name || current.name,
                    userId: profile.userId || current.userId,
                    ciamUid: profile.ciamUid || current.ciamUid
                });
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [autoConnect, session?.token, session?.userId, session?.email]);

    useEffect(() => {
        if (!autoConnect) return;
        const selected = readHubCommerceChannel(env);
        if (session?.token) {
            const tokenChannel = channelOfSession(session);
            if (tokenChannel !== selected) {
                persistHubChannel(tokenChannel, { clearSession: false });
            }
            return;
        }
        let cancelled = false;
        void ensureGuestToken(env, selected).then(async next => {
            if (cancelled || !next) {
                return;
            }
            const stored = loadSession();
            if (stored?.cartId
                    && canonicalCommerceEnv(stored.env) === env
                    && (!stored.userId || stored.userId === 'anonymous')) {
                next = { ...next, cartId: stored.cartId };
            }
            try {
                const bound = await ensureCommerceCart(next);
                if (!cancelled) {
                    setSession(bound.session);
                }
            } catch {
                if (!cancelled) {
                    setSession(next);
                }
            }
        });
        return () => {
            cancelled = true;
        };
    }, [autoConnect, env, channel, session?.token, session?.clientId]);

    const continueAsGuest = async () => {
        setBusy(true);
        try {
            const channel = readHubCommerceChannel(env);
            const token = await commerceToken(env, channel);
            const next: CommerceSession = {
                ...token,
                env,
                channel: channelOfSession(token) || channel,
                userId: 'anonymous',
                guestToken: token.guestToken || token.token
            };
            const cart = await commerceCreateCart(next);
            next.cartId = cartIdFrom(cart, next.userId) || 'current';
            setSession(next);
            toast.success('Guest session', `${next.env} cart ${next.cartId}`);
            return next;
        } catch (error) {
            toast.error('OCC token failed', parseCommerceError(error));
            return null;
        } finally {
            setBusy(false);
        }
    };

    const applyUserToken = async (raw?: string) => {
        const token = (raw ?? tokenDraft).trim().replace(/^Bearer\s+/i, '');
        if (!token) {
            toast.error('OCC token missing', 'Paste a user access token for the selected env.');
            return null;
        }
        setBusy(true);
        try {
            const channel = readHubCommerceChannel(env);
            const next = await commerceSessionFromToken(env, token, channel);
            next.channel = channelOfSession(next);
            const bound = await ensureCommerceCart(next);
            setSession(bound.session);
            setTokenDraft('');
            toast.success('Token applied', bound.session.email || bound.session.userId);
            return bound.session;
        } catch (error) {
            toast.error('Token rejected', parseCommerceError(error));
            return null;
        } finally {
            setBusy(false);
        }
    };

    const selectedTarget = targets.find(item => item.id === env);
    const ciamLoginUrl = selectedTarget?.ciamLoginUrl || session?.ciamLoginUrl || DEFAULT_CIAM_LOGIN_URL;

    const login = async () => {
        const channel = readHubCommerceChannel(env);
        persistHubEnv(env);
        persistHubChannel(channel);
        setBusy(true);
        try {
            await commerceToken(env, channel, 15000);
        } catch (error) {
            toast.error(`${channel.toUpperCase()} OCC token failed`, parseCommerceError(error));
            setBusy(false);
            return;
        }
        setBusy(false);
        window.location.assign(withCiamAuthorizeParams(ciamLoginUrl));
    };

    const logout = () => {
        clearCommerceWorkspace();
        setSession(null);
        toast.success('Logged out', 'Commerce session cleared.');
    };

    return {
        targets,
        env,
        setEnv,
        session,
        setSession,
        busy,
        continueAsGuest,
        applyUserToken,
        tokenDraft,
        setTokenDraft,
        login,
        logout,
        connectAnonymous: continueAsGuest,
        openCiam: login,
        disconnect: logout,
        ciamLoginUrl
    };
}

export const TokenPasteFields: React.FC<{
    hook: ReturnType<typeof useCommerceSession>;
    compact?: boolean;
}> = ({ hook, compact }) => {
    const { busy, tokenDraft, setTokenDraft, applyUserToken, session } = hook;
    if (isCiamLoggedIn(session)) {
        return null;
    }
    return (
        <div className={compact ? 'flex flex-wrap items-center gap-2 min-w-[280px]' : 'space-y-2'}>
            <textarea
                value={tokenDraft}
                onChange={event => setTokenDraft(event.target.value)}
                placeholder="Paste CIAM/OCC user access token"
                rows={compact ? 1 : 3}
                className={`w-full p-2 text-[11px] font-mono border rounded-lg bg-background ${compact ? 'min-h-[36px]' : ''}`}
            />
            <button
                type="button"
                disabled={busy || !tokenDraft.trim()}
                onClick={() => void applyUserToken()}
                className="px-3 py-2 border text-xs font-semibold rounded-lg hover:bg-accent disabled:opacity-40 whitespace-nowrap"
            >
                {busy ? 'Applying…' : 'Apply token'}
            </button>
        </div>
    );
};

export const CommerceSessionBar: React.FC<{
    hook: ReturnType<typeof useCommerceSession>;
    showGuest?: boolean;
}> = ({ hook, showGuest = false }) => {
    const { session, busy, continueAsGuest, login, logout } = hook;
    const loggedIn = isCiamLoggedIn(session);
    return (
        <div className="flex flex-wrap gap-2 items-center">
            {!loggedIn && (
                <button
                    disabled={busy}
                    onClick={login}
                    className="px-3 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg disabled:opacity-50"
                >
                    {busy ? 'Working…' : 'Login'}
                </button>
            )}
            {showGuest && !loggedIn && (
                <button
                    disabled={busy}
                    onClick={() => void continueAsGuest()}
                    className="px-3 py-2 border text-xs font-semibold rounded-lg hover:bg-accent"
                >
                    Continue as guest
                </button>
            )}
            {!loggedIn && <TokenPasteFields hook={hook} compact />}
            {loggedIn && (
                <button
                    onClick={logout}
                    className="px-3 py-2 text-xs font-semibold rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
                >
                    Logout
                </button>
            )}
            {loggedIn && session?.email && (
                <span className="text-[11px] text-muted-foreground font-mono">{session.email}</span>
            )}
            {loggedIn && (
                <span className="text-[11px] text-muted-foreground font-mono">{ciamUidOf(session)}</span>
            )}
            {loggedIn && session?.loginMode === 'pasted-user-token' && (
                <span className="text-[10px] font-bold uppercase text-sky-700">pasted token</span>
            )}
        </div>
    );
};
