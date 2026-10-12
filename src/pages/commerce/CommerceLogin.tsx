import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from '../../components/ui/Toast';
import { useCommerceSession, TokenPasteFields } from './CommerceSessionBar';
import { CommerceFrame } from './CommerceFrame';
import {
    ciamUidOf,
    guestTokenOf,
    isCiamLoggedIn,
    userTokenOf
} from '../../api/commerceApi';

function copy(label: string, value: string) {
    if (!value) {
        toast.error('Nothing to copy', label);
        return;
    }
    void navigator.clipboard.writeText(value);
    toast.success('Copied', label);
}

function maskToken(value: string): string {
    if (!value) {
        return '—';
    }
    if (value.length <= 24) {
        return value;
    }
    return `${value.slice(0, 10)}…${value.slice(-8)}`;
}

const CopyValue: React.FC<{
    label: string;
    value?: string;
    secret?: boolean;
}> = ({ label, value, secret }) => {
    const text = value || '';
    return (
        <span className="inline-flex items-center gap-1 min-w-0">
            <span className="text-[10px] font-bold uppercase text-muted-foreground whitespace-nowrap">{label}:</span>
            <button
                type="button"
                title={`Copy ${label}`}
                onClick={() => copy(label, text)}
                className="font-mono text-xs text-left hover:text-primary break-all"
            >
                {secret ? maskToken(text) : (text || '—')}
            </button>
        </span>
    );
};

export const CommerceLogin: React.FC = () => {
    const hook = useCommerceSession();
    const { session, busy, continueAsGuest } = hook;
    const [guestPreview, setGuestPreview] = useState('');
    const [showTokens, setShowTokens] = useState(false);
    const loggedIn = isCiamLoggedIn(session);
    const email = session?.email || '';
    const uid = loggedIn ? ciamUidOf(session) : '';
    const userToken = userTokenOf(session);
    const guestToken = guestTokenOf(session) || guestPreview;
    const identity = `EMAIL: ${email || '—'} | CIAM UID: ${uid || '—'} | USER TOKEN: ${userToken || '—'} | guest token: ${guestToken || '—'}`;

    useEffect(() => {
        const existing = guestTokenOf(session);
        if (existing) {
            setGuestPreview(existing);
        }
    }, [session?.guestToken]);

    return (
        <CommerceFrame
            hook={hook}
            title="Login"
            subtitle="Header ISC/WECHAT picks which OCC client token Hybris uses. Same APIs either way — only the token changes."
            requireLogin={false}
        >
            <div className="border rounded-xl bg-card p-4 shadow-sm space-y-4">
                {!loggedIn && (
                    <div className="space-y-3">
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => void continueAsGuest()}
                            className="px-3 py-2 border text-xs font-semibold rounded-lg hover:bg-accent"
                        >
                            Continue as guest
                        </button>
                        <div>
                            <p className="text-[10px] font-bold uppercase text-muted-foreground mb-1">Or paste user OCC token</p>
                            <TokenPasteFields hook={hook} />
                        </div>
                    </div>
                )}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
                    <CopyValue label="EMAIL" value={email} />
                    <span className="text-muted-foreground">|</span>
                    <CopyValue label="CIAM UID" value={uid} />
                    <span className="text-muted-foreground">|</span>
                    <CopyValue label="USER TOKEN" value={userToken} secret={!showTokens} />
                    <span className="text-muted-foreground">|</span>
                    <CopyValue label="guest token" value={guestToken} secret={!showTokens} />
                    <button
                        type="button"
                        onClick={() => copy('login identity', identity)}
                        className="text-[10px] font-semibold text-primary"
                    >
                        Copy all
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowTokens(value => !value)}
                        className="text-[10px] font-semibold"
                    >
                        {showTokens ? 'Hide tokens' : 'Show tokens'}
                    </button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                    Click any value to copy it. Tokens are masked here; copy still uses the full value.
                    {session?.userTokenExpiresAt ? ` User token expires ${new Date(session.userTokenExpiresAt).toLocaleString()}.` : ''}
                    {session?.cartId ? ` Cart ${session.cartId}.` : ''}
                </p>
                {loggedIn && (
                    <Link to="/commerce/search" className="inline-flex px-3 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg">
                        Continue to Search
                    </Link>
                )}
            </div>
        </CommerceFrame>
    );
};
