import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { extractCiamCode } from './commerce/CommerceSessionBar';
import {
    CommerceSession,
    commerceCiam,
    ensureCommerceCart,
    commerceToken,
    parseCommerceError
} from '../api/commerceApi';
import { COMMERCE_SESSION_KEY, beginCiamReauth, channelOfSession, isLocalHybrisUnreachable, occEnvForCiam, persistHubChannel, persistHubEnv, readHubCommerceChannel, readHubCommerceEnv } from '../lib/hubEnv';

const PENDING_CODE_KEY = 'ciamPendingCode';
const CART_BIND_MS = 8000;
const AFTER_SIGN_IN = '/commerce/search';

type LoginResult =
    | { ok: true; href: string }
    | { ok: false; reauth?: boolean; loginUrl?: string; error: string };

let inflight: { code: string; done: Promise<LoginResult> } | null = null;
let statusSink: (status: string) => void = () => {};

function setLoginStatus(status: string) {
    statusSink(status);
}

function loggedInSession(): CommerceSession | null {
    try {
        const raw = localStorage.getItem(COMMERCE_SESSION_KEY);
        if (!raw) {
            return null;
        }
        const session = JSON.parse(raw) as CommerceSession;
        if (session?.userToken && session.userId && session.userId !== 'anonymous') {
            return session;
        }
    } catch {
        /* ignore */
    }
    return null;
}

function stripCodeFromUrl() {
    if (!window.location.search.includes('code=')) {
        return;
    }
    window.history.replaceState({}, document.title, '/login');
}

function saveSession(session: CommerceSession) {
    const channel = channelOfSession(session);
    const next = { ...session, channel };
    localStorage.setItem(COMMERCE_SESSION_KEY, JSON.stringify(next));
    persistHubEnv(next.env || readHubCommerceEnv());
    persistHubChannel(channel, { clearSession: false });
}

async function bindCart(session: CommerceSession): Promise<CommerceSession> {
    const bound = await Promise.race([
        ensureCommerceCart(session),
        new Promise<never>((_, reject) => {
            window.setTimeout(() => reject(new Error('cart-timeout')), CART_BIND_MS);
        })
    ]);
    return bound.session;
}

async function resolveCiamOccEnv(preferred: string): Promise<string> {
    const env = occEnvForCiam(preferred);
    if (env !== 'local') {
        return env;
    }
    setLoginStatus('Checking local Hybris…');
    try {
        await commerceToken('local', readHubCommerceChannel('local'), 8000);
        persistHubEnv('local');
        return 'local';
    } catch (error) {
        const message = parseCommerceError(error);
        if (!isLocalHybrisUnreachable(message)) {
            throw error;
        }
        persistHubEnv('uat');
        setLoginStatus('Local Hybris did not respond. Using UAT OCC…');
        return 'uat';
    }
}

async function doCiamLogin(authCode: string): Promise<LoginResult> {
    const preferred = readHubCommerceEnv();
    let loginUrl = '';
    try {
        const env = await resolveCiamOccEnv(preferred);
        const channel = readHubCommerceChannel(env);
        setLoginStatus(`Getting ${channel.toUpperCase()} OCC token, then exchanging CIAM on ${env}…`);
        const token = await commerceToken(env, channel);
        loginUrl = token.ciamLoginUrl || '';
        const tokenChannel = channelOfSession(token) || channel;
        const ciam = await commerceCiam({ env, token: token.token, channel: tokenChannel, clientId: token.clientId }, authCode);
        if (ciam.reauth) {
            const existing = loggedInSession();
            if (existing) {
                setLoginStatus('Already signed in. Opening Search…');
                return { ok: true, href: AFTER_SIGN_IN };
            }
            return {
                ok: false,
                reauth: true,
                loginUrl: ciam.ciamLoginUrl || loginUrl,
                error: ciam.error || 'CIAM code expired'
            };
        }
        const next: CommerceSession = {
            ...token,
            ...ciam,
            env,
            channel: channelOfSession(ciam) || tokenChannel,
            userId: ciam.userId || 'current',
            ciamUid: ciam.ciamUid || ciam.userId || 'current',
            email: ciam.email,
            guestToken: ciam.guestToken || token.guestToken || token.token,
            userToken: ciam.userToken,
            cartId: 'current'
        };
        saveSession(next);
        sessionStorage.removeItem('ciamAutoReauthAt');
        setLoginStatus('Signed in. Binding cart…');
        try {
            const bound = await bindCart(next);
            saveSession(bound);
            setLoginStatus('Signed in. Opening Search…');
        } catch {
            setLoginStatus('Signed in. Opening Search…');
        }
        sessionStorage.removeItem(PENDING_CODE_KEY);
        return { ok: true, href: AFTER_SIGN_IN };
    } catch (error) {
        const existing = loggedInSession();
        if (existing) {
            setLoginStatus('Already signed in. Opening Search…');
            return { ok: true, href: AFTER_SIGN_IN };
        }
        return { ok: false, reauth: true, loginUrl, error: parseCommerceError(error) };
    }
}

function runCiamLogin(authCode: string): Promise<LoginResult> {
    if (inflight && inflight.code === authCode) {
        return inflight.done;
    }
    const done = doCiamLogin(authCode);
    inflight = { code: authCode, done };
    return done;
}

export const CiamLoginCapture: React.FC = () => {
    const [status, setStatus] = useState('Signing you in…');
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        statusSink = setStatus;
        const authCode = extractCiamCode(window.location.href) || sessionStorage.getItem(PENDING_CODE_KEY) || '';
        if (!authCode) {
            window.location.replace(loggedInSession() ? AFTER_SIGN_IN : '/commerce/login');
            return;
        }
        sessionStorage.setItem(PENDING_CODE_KEY, authCode);
        stripCodeFromUrl();

        runCiamLogin(authCode).then(result => {
            if (result.ok) {
                window.location.replace(result.href);
                return;
            }
            persistHubEnv(readHubCommerceEnv());
            if (result.reauth && beginCiamReauth(result.loginUrl)) {
                setStatus('Session expired. Redirecting to CIAM…');
                return;
            }
            setFailed(true);
            setStatus(result.error || 'Sign-in did not finish.');
        });
    }, []);

    return (
        <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-6">
            <div className="max-w-lg border rounded-xl bg-card p-6 space-y-3 shadow-sm">
                <h1 className="text-lg font-bold inline-flex items-center gap-2">
                    {!failed && <Loader2 className="w-5 h-5 animate-spin text-primary" />}
                    {failed ? 'Sign-in did not finish' : 'Signing you in'}
                </h1>
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">{status}</p>
                {failed ? (
                    <a href={AFTER_SIGN_IN} className="text-xs text-primary font-semibold">
                        Continue to Search
                    </a>
                ) : (
                    <p className="text-[11px] text-muted-foreground">Do not click Login again. This page closes when sign-in completes.</p>
                )}
            </div>
        </div>
    );
};
