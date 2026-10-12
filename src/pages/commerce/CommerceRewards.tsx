import React, { useState } from 'react';
import { Award, Copy, RefreshCw } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { useCommerceSession } from './CommerceSessionBar';
import { CommerceFrame } from './CommerceFrame';
import {
    commerceGetCart,
    commerceOccProfile,
    commerceRewardDetails,
    isCiamLoggedIn,
    parseCommerceError
} from '../../api/commerceApi';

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

export const CommerceRewards: React.FC = () => {
    const hook = useCommerceSession();
    const { session } = hook;
    const [busy, setBusy] = useState(false);
    const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
    const [cartRewards, setCartRewards] = useState<Record<string, unknown> | null>(null);

    const load = async () => {
        if (!session || !isCiamLoggedIn(session)) {
            toast.error('Login required', 'CIAM / pasted user token is needed for Rewards tier.');
            return;
        }
        setBusy(true);
        try {
            const [occProfile, cart] = await Promise.all([
                commerceOccProfile(session, 'FULL'),
                commerceGetCart(session).catch(() => null)
            ]);
            setProfile(occProfile);
            if (cart) {
                const rewards = await commerceRewardDetails(session).catch(() => null);
                setCartRewards(rewards);
            } else {
                setCartRewards(null);
            }
            toast.success('Rewards loaded', String(occProfile.uid || occProfile.displayUid || session.email || ''));
        } catch (error) {
            toast.error('Rewards lookup failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const reward = firstReward(profile);
    const cartCr = asRecord(cartRewards?.crPoints);
    const tier = String(reward?.currentTier || cartCr?.currentTier || '').toUpperCase();
    const multiplier = MULTIPLIER[tier];

    return (
        <CommerceFrame
            hook={hook}
            title="Rewards inspector"
            subtitle="Shows the logged-in shopper’s Changi Rewards tier (Gold / Platinum / Regular). That tier is what cart earn multiplies."
        >
            <div className="max-w-3xl space-y-4">
                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        disabled={busy || !session}
                        onClick={() => void load()}
                        className="px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                    >
                        {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Award className="w-3.5 h-3.5" />}
                        Load current user
                    </button>
                    {profile && (
                        <button
                            type="button"
                            onClick={() => copy('OCC profile JSON', JSON.stringify(profile, null, 2))}
                            className="px-3 py-2 border text-xs font-bold rounded-lg inline-flex items-center gap-1"
                        >
                            <Copy className="w-3.5 h-3.5" /> Copy profile JSON
                        </button>
                    )}
                </div>
                <section className="border rounded-xl bg-card p-4 grid sm:grid-cols-2 gap-3 text-xs">
                    <Field label="Email" value={String(profile?.displayUid || profile?.uid || session?.email || '—')} />
                    <Field label="CIAM / OCC uid" value={String(profile?.ciamUID || profile?.customerId || session?.userId || '—')} />
                    <Field label="Current tier" value={tier || '—'} />
                    <Field label="Earn multiplier" value={multiplier != null ? `×${multiplier}` : 'guest / no memberType group'} />
                    <Field label="Next tier" value={String(reward?.nextTier || cartCr?.nextTier || '—')} />
                    <Field label="Reward points" value={String(reward?.rewardPoints ?? cartCr?.rewardPoints ?? '—')} />
                    <Field label="Card number" value={String(reward?.cardNumber || cartCr?.cardNumber || '—')} />
                    <Field label="Redeemable points" value={String(reward?.redeemablePoints ?? cartCr?.redeemablePoints ?? '—')} />
                </section>
                <p className="text-[11px] text-muted-foreground">
                    Earn uses the Hybris user group with a memberType (caggoldrewardgroup, …), synced from this currentTier at login.
                    Guest carts have no tier, so earn is base points only.
                </p>
                {profile && (
                    <pre className="text-[11px] font-mono bg-muted/40 rounded-lg p-3 max-h-[360px] overflow-auto whitespace-pre-wrap">
                        {JSON.stringify({ rewards: reward, cartCrPoints: cartCr, profile }, null, 2)}
                    </pre>
                )}
            </div>
        </CommerceFrame>
    );
};

function Field({ label, value }: { label: string; value: string }) {
    return (
        <div>
            <p className="text-[10px] font-bold uppercase text-muted-foreground">{label}</p>
            <p className="font-semibold font-mono break-all">{value}</p>
        </div>
    );
}
