import React, { useEffect, useMemo, useState } from 'react';
import { Award, ChevronDown, ChevronRight, Copy, CreditCard, Play, RefreshCw, UserRound } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { useApp } from '../../components/AppContext';
import { HubEnvironmentCard } from '../../api/systemApi';
import {
    AtlasInspectorCall,
    RewardsInspectorSnapshot,
    RewardsSavedUser,
    deleteRewardsUser,
    listRewardsUsers,
    runHacRewardsInspector
} from '../sap-utilities/files/hacFileApi';
import { useCommerceSession } from './CommerceSessionBar';
import { CommerceFrame } from './CommerceFrame';
import {
    RewardDetails,
    ciamUidOf,
    commerceOccProfile,
    commerceRewardDetails,
    ensureCommerceCart,
    formatVoucherExpiry,
    isCiamLoggedIn,
    parseCommerceError,
    sgdPlain,
    skyTraxVoucherLines
} from './commerceApi';

const MULTIPLIER: Record<string, number> = {
    REGULAR: 1,
    MEMBER: 1,
    GOLD: 2,
    PLATINUM: 6,
    STAFF_GOLD: 8,
    STAFF_PLATINUM: 8,
    MONARCH: 1,
    STAFF_MONARCH: 1
};

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function firstReward(profile: Record<string, unknown> | null): Record<string, unknown> | null {
    if (!profile) {
        return null;
    }
    const list = profile.rewards;
    if (Array.isArray(list) && list.length > 0) {
        return asRecord(list[0]);
    }
    return asRecord(profile.changiRewards) || asRecord(profile.currentRewards);
}

function copy(label: string, value: string) {
    void navigator.clipboard.writeText(value);
    toast.success('Copied', label);
}

function str(value: unknown): string {
    return value == null ? '' : String(value);
}

function pretty(value: unknown): string {
    if (value == null) {
        return 'null';
    }
    if (typeof value === 'string') {
        try {
            return JSON.stringify(JSON.parse(value), null, 2);
        } catch {
            return value;
        }
    }
    try {
        return JSON.stringify(value, null, 2);
    } catch {
        return String(value);
    }
}

function preview(value: unknown): string {
    const text = pretty(value).replace(/\s+/g, ' ').trim();
    return text.length > 140 ? `${text.slice(0, 140)}…` : text;
}

export const CommerceRewards: React.FC = () => {
    const hook = useCommerceSession();
    const { session, setSession } = hook;
    const { activeEnv } = useApp();
    const env = activeEnv?.id || session?.env || 'local';
    const hacFromEnv = (activeEnv as HubEnvironmentCard | null)?.hac_url || '';
    const loggedIn = isCiamLoggedIn(session);

    const [ciamUid, setCiamUid] = useState(ciamUidOf(session) === '—' ? '' : ciamUidOf(session));
    const [cardNumber, setCardNumber] = useState('');
    const [email, setEmail] = useState(session?.email || '');
    const [hacUrl, setHacUrl] = useState('');
    const [headless, setHeadless] = useState(true);
    const [busy, setBusy] = useState(false);
    const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
    const [cartRewards, setCartRewards] = useState<RewardDetails | null>(null);
    const [snapshot, setSnapshot] = useState<RewardsInspectorSnapshot | null>(null);
    const [dumpError, setDumpError] = useState('');
    const [dumpLog, setDumpLog] = useState('');
    const [open, setOpen] = useState<Record<string, boolean>>({});
    const [savedUsers, setSavedUsers] = useState<RewardsSavedUser[]>([]);
    const [savedKey, setSavedKey] = useState('');

    const refreshSaved = async () => {
        try {
            setSavedUsers(await listRewardsUsers());
        } catch {
            setSavedUsers([]);
        }
    };

    useEffect(() => {
        setHacUrl(hacFromEnv);
    }, [hacFromEnv]);

    useEffect(() => {
        void refreshSaved();
    }, []);

    const inspectHac = async () => {
        const nextCiam = ciamUid.trim();
        const nextCard = cardNumber.trim();
        const nextEmail = email.trim();
        if (!nextCiam && !nextCard && !nextEmail) {
            toast.error('Lookup required', 'Pick a saved shopper, or enter email / CIAM uid / card number.');
            return;
        }
        setBusy(true);
        setDumpError('');
        setOpen({});
        try {
            const result = await runHacRewardsInspector({
                env,
                email: nextEmail || undefined,
                ciamUid: nextCiam || undefined,
                cardNumber: nextCard || undefined,
                lookup: nextEmail || nextCiam || nextCard,
                hacUrl: hacUrl.trim() || undefined,
                headless
            });
            setDumpLog(result.output || result.error || '');
            const snap = result.snapshot || null;
            setSnapshot(snap);
            const ok = result.ok && Boolean(snap?.atlas?.bean || snap?.ciamUID || snap?.uid);
            if (ok) {
                setProfile(null);
                setCartRewards(null);
                if (snap?.email) {
                    setEmail(String(snap.email));
                }
                if (snap?.ciamUID) {
                    setCiamUid(String(snap.ciamUID));
                }
                if (snap?.cardNumber) {
                    setCardNumber(String(snap.cardNumber));
                }
                await refreshSaved();
                setSavedKey(String(snap?.ciamUID || snap?.email || snap?.cardNumber || ''));
                toast.success('Rewards loaded', snap?.email || snap?.ciamUID || snap?.cardNumber || 'Saved');
            } else {
                setDumpError(result.error || snap?.error || 'HAC dump failed');
                toast.error('Rewards lookup failed', result.error || snap?.error || 'See HAC log');
            }
        } catch (error) {
            setSnapshot(null);
            setDumpError(parseCommerceError(error));
            toast.error('Rewards lookup failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const removeSaved = async () => {
        if (!savedKey) {
            return;
        }
        try {
            await deleteRewardsUser(savedKey);
            setSavedKey('');
            await refreshSaved();
            toast.success('Removed', savedKey);
        } catch (error) {
            toast.error('Could not remove', parseCommerceError(error));
        }
    };

    const loadLoggedIn = async () => {
        if (!session || !loggedIn) {
            toast.error('Login required', 'OCC is optional. Atlas inspect uses CIAM uid or card number.');
            return;
        }
        setBusy(true);
        try {
            const occProfile = await commerceOccProfile(session, 'FULL');
            setProfile(occProfile);
            const bound = await ensureCommerceCart(session);
            setSession(bound.session);
            const rewards = await commerceRewardDetails(bound.session);
            setCartRewards(rewards);
            setSnapshot(null);
            toast.success('OCC rewards loaded', String(occProfile.uid || occProfile.displayUid || session.email || ''));
        } catch (error) {
            toast.error('OCC lookup failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const hacCr = asRecord(snapshot?.crPoints);
    const hacSky = asRecord(snapshot?.skyTrax);
    const reward = firstReward(profile);
    const cartCr = asRecord(cartRewards?.crPoints);
    const cartSky = asRecord(cartRewards?.skyTrax);
    const cr = hacCr || reward || cartCr;
    const sky = hacSky || cartSky;
    const vouchers = skyTraxVoucherLines(hacSky ? { skyTrax: hacSky } : cartRewards);
    const tier = String(snapshot?.currentTier || cr?.currentTier || '').toUpperCase();
    const multiplier = MULTIPLIER[tier];
    const evsWallet = Number(sky?.totalVoucherValue || 0);
    const evsCount = Number(sky?.totalVoucherCount || 0);
    const evsMax = Number(sky?.maximumRedemptionAmount || 0);
    const calls = snapshot?.atlas?.calls || [];
    const jsonDump = snapshot || (profile || cartRewards ? { rewards: reward, crPoints: cartCr, skyTrax: cartSky, profile } : null);
    const panelKeys = useMemo(
        () => calls.flatMap((_, index) => [`${index}-req`, `${index}-res`]),
        [calls]
    );
    const allOpen = panelKeys.length > 0 && panelKeys.every(key => open[key]);

    const setAll = (value: boolean) => {
        const next: Record<string, boolean> = {};
        panelKeys.forEach(key => {
            next[key] = value;
        });
        setOpen(next);
    };

    return (
        <CommerceFrame
            hook={hook}
            requireLogin={false}
            title="Rewards inspector"
            subtitle="CR uses Atlas card enquiry (card number). SkyTrax uses CIAM uid. Email/CIAM without a card goes to HAC first to find the card number."
        >
            <div className="max-w-6xl space-y-4">
                <section className="rounded-2xl border bg-card p-4 space-y-3 shadow-sm">
                    <div className="flex flex-wrap gap-2 items-end">
                        <label className="space-y-1 min-w-[240px] flex-1">
                            <span className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Saved shoppers</span>
                            <select
                                value={savedKey}
                                onChange={e => {
                                    const key = e.target.value;
                                    setSavedKey(key);
                                    const user = savedUsers.find(row => userKey(row) === key);
                                    if (!user) {
                                        return;
                                    }
                                    setEmail(user.email || '');
                                    setCiamUid(user.ciamUid || '');
                                    setCardNumber(user.cardNumber || '');
                                }}
                                className="w-full p-2.5 text-xs border rounded-xl bg-background"
                            >
                                <option value="">New lookup — type email / CIAM / card</option>
                                {savedUsers.map(user => (
                                    <option key={userKey(user)} value={userKey(user)}>
                                        {userLabel(user)}
                                    </option>
                                ))}
                            </select>
                        </label>
                        {savedKey && (
                            <button
                                type="button"
                                onClick={() => void removeSaved()}
                                className="px-3 py-2.5 border text-xs font-bold rounded-xl"
                            >
                                Remove saved
                            </button>
                        )}
                    </div>
                    <div className="grid md:grid-cols-2 gap-3">
                        <label className="space-y-1">
                            <span className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground inline-flex items-center gap-1">
                                <UserRound className="w-3 h-3" /> CIAM uid
                            </span>
                            <input
                                value={ciamUid}
                                onChange={e => setCiamUid(e.target.value)}
                                onKeyDown={e => e.key === 'Enter' && void inspectHac()}
                                placeholder="81af80420e734c59946a6fd89db11f19"
                                className="w-full p-2.5 text-xs border rounded-xl font-mono bg-background"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground inline-flex items-center gap-1">
                                <CreditCard className="w-3 h-3" /> CR card number
                            </span>
                            <input
                                value={cardNumber}
                                onChange={e => setCardNumber(e.target.value)}
                                onKeyDown={e => e.key === 'Enter' && void inspectHac()}
                                placeholder="0000200101213305353"
                                className="w-full p-2.5 text-xs border rounded-xl font-mono bg-background"
                            />
                        </label>
                    </div>
                    <div className="grid md:grid-cols-[1fr_1fr_auto] gap-3 items-end">
                        <label className="space-y-1">
                            <span className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Email (optional Hybris resolve)</span>
                            <input
                                value={email}
                                onChange={e => setEmail(e.target.value)}
                                onKeyDown={e => e.key === 'Enter' && void inspectHac()}
                                placeholder="v9vi199@gmail.com"
                                className="w-full p-2.5 text-xs border rounded-xl font-mono bg-background"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">HAC URL</span>
                            <input
                                value={hacUrl}
                                onChange={e => setHacUrl(e.target.value)}
                                placeholder={hacFromEnv || 'from env'}
                                className="w-full p-2.5 text-xs border rounded-xl font-mono bg-background"
                            />
                        </label>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => void inspectHac()}
                            className="px-4 py-2.5 bg-primary text-primary-foreground text-xs font-bold rounded-xl disabled:opacity-40 inline-flex items-center justify-center gap-1.5"
                        >
                            {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                            Fetch from Atlas
                        </button>
                    </div>
                    <div className="flex flex-wrap gap-3 items-center text-xs">
                        <label className="flex items-center gap-2">
                            <input type="checkbox" checked={headless} onChange={e => setHeadless(e.target.checked)} />
                            Headless HAC
                        </label>
                        {loggedIn && (
                            <button
                                type="button"
                                disabled={busy || !session}
                                onClick={() => void loadLoggedIn()}
                                className="px-3 py-1.5 border text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                            >
                                <Award className="w-3.5 h-3.5" /> OCC current user
                            </button>
                        )}
                        {jsonDump && (
                            <button
                                type="button"
                                onClick={() => copy('Rewards JSON', JSON.stringify(jsonDump, null, 2))}
                                className="px-3 py-1.5 border text-xs font-bold rounded-lg inline-flex items-center gap-1"
                            >
                                <Copy className="w-3.5 h-3.5" /> Copy all JSON
                            </button>
                        )}
                        <span className="text-[11px] text-muted-foreground">
                            env={env} · bean=atlasIntegrationService · HAC={hacUrl || hacFromEnv || '(from env)'}
                        </span>
                    </div>
                    {dumpError && <p className="text-xs text-rose-600">{dumpError}</p>}
                    {snapshot?.matches && snapshot.matches.length > 0 && (
                        <ul className="text-[11px] font-mono border rounded-xl divide-y">
                            {snapshot.matches.map(row => (
                                <li key={`${row.uid}-${row.ciamUID}`} className="px-3 py-2">
                                    {row.email || row.uid} · ciam={row.ciamUID || '—'} · customerID={row.customerID || '—'}
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <Identity label="Email" value={str(snapshot?.email || profile?.displayUid || profile?.uid) || '—'} />
                    <Identity label="CIAM uid" value={str(snapshot?.ciamUID || snapshot?.uid) || '—'} />
                    <Identity label="Card number" value={str(snapshot?.cardNumber || cr?.cardNumber) || '—'} />
                    <Identity label="Hybris uid" value={str(snapshot?.uid) || '—'} />
                </section>

                <div className="grid lg:grid-cols-2 gap-4 items-start">
                    <section className="rounded-2xl border bg-card p-5 space-y-4 shadow-sm">
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Changi Rewards</p>
                                <h3 className="text-lg font-bold">{tier || 'No tier'}</h3>
                            </div>
                            <span className="text-xs font-bold rounded-full px-2.5 py-1 bg-amber-500/10 text-amber-800">
                                {multiplier != null ? `×${multiplier} earn` : 'guest'}
                            </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <Stat label="Reward points" value={str(cr?.rewardPoints) || '—'} />
                            <Stat label="Redeemable" value={str(cr?.redeemablePoints) || '—'} />
                            <Stat label="Balance" value={cr?.balanceAmount != null ? sgdPlain(Number(cr.balanceAmount)) : '—'} />
                            <Stat label="Next tier" value={str(cr?.nextTier) || '—'} />
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                            Redeem 200 pts from 1,000 (S$5+). Source {str(cr?.source) || 'Atlas / OCC'}.
                        </p>
                    </section>
                    <section className="rounded-2xl border bg-card p-5 space-y-4 shadow-sm">
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <p className="text-[10px] font-bold uppercase tracking-wider text-sky-700">SkyTrax / e-vouchers</p>
                                <h3 className="text-lg font-bold">{sky ? sgdPlain(evsWallet) : 'No wallet'}</h3>
                            </div>
                            <span className="text-xs font-bold rounded-full px-2.5 py-1 bg-sky-500/10 text-sky-800">
                                {evsCount ? `${evsCount} voucher${evsCount === 1 ? '' : 's'}` : 'none listed'}
                            </span>
                        </div>
                        {evsMax > 0 && (
                            <Stat label="Maximum redemption" value={sgdPlain(evsMax, true)} hint="This-order cap when OCC has a cart" />
                        )}
                        {vouchers.length > 0 ? (
                            <ul className="divide-y rounded-xl border">
                                {vouchers.map((voucher, index) => (
                                    <li key={`${voucher.name}-${index}`} className="flex items-start justify-between gap-3 px-3 py-2.5 text-xs">
                                        <div>
                                            <p className="font-semibold">{voucher.name || 'e-Voucher'}</p>
                                            {voucher.expiryDate && (
                                                <p className="text-[11px] text-muted-foreground">{formatVoucherExpiry(voucher.expiryDate)}</p>
                                            )}
                                        </div>
                                        <div className="text-right font-mono">
                                            <p className="font-semibold">{sgdPlain(voucher.amount)}</p>
                                            {voucher.count > 0 && (
                                                <p className="text-[11px] text-muted-foreground">×{voucher.count}</p>
                                            )}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="text-[11px] text-muted-foreground">
                                {sky ? 'Atlas returned totals but no voucher rows.' : 'Fetch from Atlas to load SkyTrax.'}
                            </p>
                        )}
                    </section>
                </div>

                {calls.length > 0 && (
                    <section className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h3 className="text-sm font-bold">AtlasIntegrationService</h3>
                                <p className="text-[11px] text-muted-foreground font-mono">
                                    {snapshot?.atlas?.bean}{snapshot?.atlas?.className ? ` · ${snapshot.atlas.className}` : ''}
                                </p>
                            </div>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => setAll(!allOpen)}
                                    className="px-3 py-1.5 border text-xs font-bold rounded-lg"
                                >
                                    {allOpen ? 'Collapse all' : 'Expand all'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => copy('Atlas calls', pretty(calls))}
                                    className="px-3 py-1.5 border text-xs font-bold rounded-lg inline-flex items-center gap-1"
                                >
                                    <Copy className="w-3.5 h-3.5" /> Copy calls
                                </button>
                            </div>
                        </div>
                        {calls.map((call, index) => (
                            <AtlasCallCard
                                key={`${call.method}-${index}`}
                                call={call}
                                reqOpen={Boolean(open[`${index}-req`])}
                                resOpen={Boolean(open[`${index}-res`])}
                                onReq={() => setOpen(prev => ({ ...prev, [`${index}-req`]: !prev[`${index}-req`] }))}
                                onRes={() => setOpen(prev => ({ ...prev, [`${index}-res`]: !prev[`${index}-res`] }))}
                            />
                        ))}
                    </section>
                )}

                {snapshot?.atlas?.discoveredMethods && snapshot.atlas.discoveredMethods.length > 0 && (
                    <details className="rounded-2xl border bg-card p-4">
                        <summary className="text-sm font-bold cursor-pointer">Discovered Atlas methods</summary>
                        <pre className="mt-3 text-[11px] font-mono whitespace-pre-wrap">{snapshot.atlas.discoveredMethods.join('\n')}</pre>
                    </details>
                )}
                {dumpLog && (
                    <details className="rounded-2xl border bg-card p-4">
                        <summary className="text-sm font-bold cursor-pointer">HAC log</summary>
                        <div className="flex justify-end mt-2">
                            <button type="button" onClick={() => copy('HAC log', dumpLog)} className="px-2 py-1 border text-[11px] font-bold rounded-lg inline-flex items-center gap-1">
                                <Copy className="w-3 h-3" /> Copy log
                            </button>
                        </div>
                        <pre className="mt-2 text-[11px] font-mono whitespace-pre-wrap max-h-[280px] overflow-auto">{dumpLog}</pre>
                    </details>
                )}
            </div>
        </CommerceFrame>
    );
};

function userKey(user: RewardsSavedUser): string {
    return user.ciamUid || user.email || user.cardNumber || '';
}

function userLabel(user: RewardsSavedUser): string {
    const bits = [user.email, user.ciamUid, user.cardNumber].filter(Boolean);
    return bits.join(' · ') || 'saved shopper';
}

function Identity({ label, value }: { label: string; value: string }) {
    return (
        <button
            type="button"
            onClick={() => value !== '—' && copy(label, value)}
            className="rounded-2xl border bg-card px-3 py-2.5 text-left hover:bg-muted/40"
        >
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">{label}</p>
            <p className="text-xs font-semibold font-mono break-all mt-0.5">{value}</p>
        </button>
    );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
    return (
        <div className="rounded-xl bg-muted/40 px-3 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">{label}</p>
            <p className="mt-0.5 text-lg font-bold font-mono tracking-tight break-all">{value}</p>
            {hint && <p className="text-[11px] text-muted-foreground mt-0.5">{hint}</p>}
        </div>
    );
}

function AtlasCallCard({
    call,
    reqOpen,
    resOpen,
    onReq,
    onRes
}: {
    call: AtlasInspectorCall;
    reqOpen: boolean;
    resOpen: boolean;
    onReq: () => void;
    onRes: () => void;
}) {
    return (
        <article className="rounded-2xl border bg-card shadow-sm overflow-hidden">
            <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b bg-muted/30">
                <div>
                    <p className="text-sm font-bold font-mono">{call.method || 'method'}</p>
                    <p className="text-[11px] text-muted-foreground font-mono">{call.signature || '—'}</p>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                    {call.durationMs != null && <span className="text-muted-foreground">{call.durationMs} ms</span>}
                    <span className={`px-2 py-0.5 rounded-full font-bold ${call.ok ? 'bg-emerald-500/15 text-emerald-700' : 'bg-rose-500/15 text-rose-700'}`}>
                        {call.ok ? 'OK' : 'Failed'}
                    </span>
                </div>
            </header>
            {call.error && <p className="px-4 py-2 text-xs text-rose-600">{call.error}</p>}
            <div className="grid md:grid-cols-2 gap-0 md:divide-x">
                <JsonPanel title="Request" value={call.request} open={reqOpen} onToggle={onReq} />
                <JsonPanel title="Response" value={call.response} open={resOpen} onToggle={onRes} />
            </div>
        </article>
    );
}

function JsonPanel({
    title,
    value,
    open,
    onToggle
}: {
    title: string;
    value: unknown;
    open: boolean;
    onToggle: () => void;
}) {
    const text = pretty(value);
    return (
        <div className="min-w-0">
            <div className="flex items-center justify-between gap-2 px-3 py-2">
                <button type="button" onClick={onToggle} className="inline-flex items-center gap-1 text-xs font-bold">
                    {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    {title}
                </button>
                <button
                    type="button"
                    onClick={() => copy(title, text)}
                    className="px-2 py-1 border text-[11px] font-bold rounded-lg inline-flex items-center gap-1"
                >
                    <Copy className="w-3 h-3" /> Copy
                </button>
            </div>
            {open ? (
                <pre className="px-3 pb-3 text-[11px] font-mono whitespace-pre-wrap max-h-[320px] overflow-auto">{text}</pre>
            ) : (
                <p className="px-3 pb-3 text-[11px] text-muted-foreground font-mono truncate">{preview(value)}</p>
            )}
        </div>
    );
}
