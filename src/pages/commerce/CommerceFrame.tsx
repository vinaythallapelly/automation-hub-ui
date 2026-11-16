import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useCommerceSession, TokenPasteFields } from './CommerceSessionBar';
import { CartView, ciamUidOf, isCiamLoggedIn, OCC_FIELDS, OccFields, saveCartView, saveShopperMode, ShopperMode } from '../../api/commerceApi';
import { toast } from '../../components/ui/Toast';
import { HUB_FIELDS_CHANGED_EVENT, HUB_LANG_CHANGED_EVENT, channelOfSession, loadOccFields, persistOccFields, readHubCommerceLang } from '../../lib/hubEnv';

const STEPS = [
    { path: '/commerce/login', label: 'Login' },
    { path: '/commerce/search', label: 'Search' },
    { path: '/commerce/pdp', label: 'PDP' },
    { path: '/commerce/cart', label: 'Cart' },
    { path: '/commerce/checkout/1', label: 'Checkout 1' },
    { path: '/commerce/checkout/2', label: 'Checkout 2' },
    { path: '/commerce/checkout/3', label: 'Checkout 3' },
    { path: '/orders', label: 'Active orders' }
];

type Hook = ReturnType<typeof useCommerceSession>;

function stepIndex(pathname: string): number {
    return STEPS.findIndex(step => pathname === step.path || pathname.startsWith(`${step.path}/`));
}

export const CommerceFrame: React.FC<{
    hook: Hook;
    title: string;
    subtitle?: string;
    children: React.ReactNode;
    requireLogin?: boolean;
    allowNext?: boolean;
    nextBlockedReason?: string;
}> = ({ hook, title, subtitle, children, requireLogin = true, allowNext = true, nextBlockedReason }) => {
    const { session, busy, login, logout } = hook;
    const location = useLocation();
    const loggedIn = isCiamLoggedIn(session);
    const [fields, setFields] = React.useState(loadOccFields);
    const [lang, setLang] = React.useState(readHubCommerceLang);
    React.useEffect(() => {
        const onFields = () => setFields(loadOccFields());
        const onLang = () => setLang(readHubCommerceLang());
        window.addEventListener(HUB_FIELDS_CHANGED_EVENT, onFields);
        window.addEventListener(HUB_LANG_CHANGED_EVENT, onLang);
        return () => {
            window.removeEventListener(HUB_FIELDS_CHANGED_EVENT, onFields);
            window.removeEventListener(HUB_LANG_CHANGED_EVENT, onLang);
        };
    }, []);

    const index = stepIndex(location.pathname);
    const previous = index > 0 ? STEPS[index - 1] : null;
    const next = index >= 0 && index < STEPS.length - 1 ? STEPS[index + 1] : null;

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="text-xl font-bold text-foreground">{title}</h2>
                    {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                    <OccFieldsSelect
                        value={fields}
                        onChange={nextFields => {
                            persistOccFields(nextFields);
                            setFields(nextFields);
                        }}
                    />
                    {loggedIn ? (
                        <button
                            type="button"
                            onClick={logout}
                            className="px-3 py-2 text-xs font-semibold rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
                        >
                            Logout
                        </button>
                    ) : (
                        <button
                            type="button"
                            disabled={busy}
                            onClick={login}
                            className="px-3 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg disabled:opacity-50"
                        >
                            {busy ? 'Working…' : 'Login'}
                        </button>
                    )}
                </div>
            </div>
            {session && (
                <div className="flex flex-wrap gap-2 text-[10px] font-mono">
                    <span className="px-2 py-1 rounded bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">env={session.env}</span>
                    <span className="px-2 py-1 rounded bg-sky-500/10 text-sky-600 border border-sky-500/20">
                        {channelOfSession(session).toUpperCase()}
                    </span>
                    <span className="px-2 py-1 rounded bg-violet-500/10 text-violet-600 border border-violet-500/20">
                        lang={lang}
                    </span>
                    {session.clientId && <span className="px-2 py-1 rounded bg-muted">client={session.clientId}</span>}
                    {session.email && (
                        <button type="button" className="px-2 py-1 rounded bg-muted cursor-pointer" onClick={() => void navigator.clipboard.writeText(session.email || '')}>
                            email={session.email}
                        </button>
                    )}
                    {session.loginMode === 'pasted-user-token' && (
                        <span className="px-2 py-1 rounded bg-sky-500/10 text-sky-700 border border-sky-500/20">pasted token</span>
                    )}
                    <button type="button" className="px-2 py-1 rounded bg-muted cursor-pointer" onClick={() => void navigator.clipboard.writeText(ciamUidOf(session))}>
                        ciamUid={ciamUidOf(session)}
                    </button>
                    <span className="px-2 py-1 rounded bg-muted">cart={session.cartId || '—'}</span>
                </div>
            )}
            {requireLogin && !loggedIn ? (
                <div className="border rounded-xl bg-card p-5 text-sm space-y-3">
                    <p>
                        Use <strong>Login</strong> above for CIAM, or paste a user OCC token if this machine cannot open{' '}
                        <span className="font-mono">dev.ishopchangi.com</span>.
                    </p>
                    <TokenPasteFields hook={hook} />
                </div>
            ) : children}
            {index >= 0 && (
                <div className="flex items-center justify-between gap-3 pt-2 border-t">
                    {previous ? (
                        <Link
                            to={previous.path}
                            className="px-3 py-2 border text-xs font-semibold rounded-lg hover:bg-accent"
                        >
                            Previous · {previous.label}
                        </Link>
                    ) : (
                        <span />
                    )}
                    {next ? (
                        allowNext ? (
                            <Link
                                to={next.path}
                                className="px-3 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg"
                            >
                                Next · {next.label}
                            </Link>
                        ) : (
                            <button
                                type="button"
                                onClick={() => toast.warning(
                                    'Cannot continue',
                                    nextBlockedReason || 'Save flight or delivery details before the next page.'
                                )}
                                className="px-3 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg opacity-40"
                            >
                                Next · {next.label}
                            </button>
                        )
                    ) : (
                        <span />
                    )}
                </div>
            )}
        </div>
    );
};

export const OccFieldsSelect: React.FC<{
    value: OccFields;
    onChange: (fields: OccFields) => void;
}> = ({ value, onChange }) => (
    <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-muted-foreground">
        Fields
        <select
            value={value}
            onChange={event => {
                const next = event.target.value as OccFields;
                persistOccFields(next);
                onChange(next);
            }}
            className="px-2 py-1.5 text-xs font-semibold font-mono rounded-lg border bg-card text-foreground normal-case"
        >
            {OCC_FIELDS.map(field => (
                <option key={field} value={field}>{field}</option>
            ))}
        </select>
    </label>
);

export const ShopperModeToggle: React.FC<{
    value: CartView;
    onChange: (mode: CartView) => void;
    counts?: Partial<Record<CartView, number>>;
    includeShopTogether?: boolean;
}> = ({ value, onChange, counts, includeShopTogether = false }) => (
    <div className="flex flex-wrap gap-2">
        {([
            ['traveller', 'Traveller'],
            ['nonTraveller', 'Non-traveller'],
            ...(includeShopTogether ? [['shopTogether', 'ShopTogether'] as const] : [])
        ] as Array<[CartView, string]>).map(([mode, label]) => {
            const count = counts?.[mode];
            return (
                <button
                    key={mode}
                    type="button"
                    onClick={() => {
                        saveCartView(mode);
                        if (mode !== 'shopTogether') {
                            saveShopperMode(mode);
                        }
                        onChange(mode);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                        value === mode ? 'bg-primary text-primary-foreground border-primary' : 'bg-card'
                    }`}
                >
                    {count == null ? label : `${label} (${count})`}
                </button>
            );
        })}
    </div>
);
