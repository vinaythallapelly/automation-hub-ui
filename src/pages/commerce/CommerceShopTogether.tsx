import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from '../../components/ui/Toast';
import { useCommerceSession } from './CommerceSessionBar';
import { CommerceFrame, ShopperModeToggle } from './CommerceFrame';
import {
    CHECKOUT_LABELS,
    CheckoutType,
    ShopTogetherContext,
    asCart,
    asCartGroups,
    asEntries,
    checkoutTypesForMode,
    commerceCreateShopTogether,
    commerceDeleteShopTogether,
    commerceJoinShopTogether,
    commerceLeaveShopTogether,
    commerceShopTogetherCart,
    commerceShopTogetherFinalPrice,
    commerceShopTogetherHomepage,
    commerceShopTogetherLock,
    commerceShopTogetherPreLanding,
    isCiamLoggedIn,
    loadShopperMode,
    loadShopTogetherContext,
    parseCommerceError,
    saveShopperMode
} from '../../api/commerceApi';

const NOTE_LIMIT = 500;

function tomorrowDeadline(): string {
    const date = new Date();
    date.setDate(date.getDate() + 1);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function deadlineIso(date: string): string {
    return `${date}T23:59:59+08:00`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function textOf(value: unknown): string {
    return value == null ? '' : String(value);
}

export const CommerceShopTogether: React.FC = () => {
    const hook = useCommerceSession();
    const { session } = hook;
    const navigate = useNavigate();
    const [mode, setMode] = useState(loadShopperMode);
    const [name, setName] = useState('');
    const [note, setNote] = useState('');
    const [deadline, setDeadline] = useState(tomorrowDeadline);
    const [collectionPoint, setCollectionPoint] = useState<CheckoutType>(checkoutTypesForMode(loadShopperMode())[0]);
    const [joinCode, setJoinCode] = useState('');
    const [busy, setBusy] = useState(false);
    const [context, setContext] = useState<ShopTogetherContext | null>(null);
    const [homepage, setHomepage] = useState<Record<string, unknown> | null>(null);
    const [weShopCart, setWeShopCart] = useState<Record<string, unknown> | null>(null);
    const [preLanding, setPreLanding] = useState<Record<string, unknown> | null>(null);

    const points = useMemo(() => checkoutTypesForMode(mode), [mode]);

    useEffect(() => {
        if (!points.includes(collectionPoint)) {
            setCollectionPoint(points[0]);
        }
    }, [points, collectionPoint]);

    const refresh = async () => {
        if (!session || !isCiamLoggedIn(session)) {
            return;
        }
        const next = await loadShopTogetherContext(session);
        setContext(next);
        if (next.hasList) {
            const role = next.shopper ? 'shopper' : 'buyer';
            const home = await commerceShopTogetherHomepage(session, role).catch(() => null);
            setHomepage(home);
            try {
                setWeShopCart(asCart(await commerceShopTogetherCart(session, role)));
            } catch {
                setWeShopCart(null);
            }
        } else {
            setHomepage(null);
            setWeShopCart(null);
        }
    };

    useEffect(() => {
        if (!session || !isCiamLoggedIn(session)) {
            return;
        }
        let cancelled = false;
        void refresh()
            .catch(error => {
                if (!cancelled) {
                    toast.error('ShopTogether status failed', parseCommerceError(error));
                }
            });
        return () => {
            cancelled = true;
        };
    }, [session?.token, session?.userId]);

    const remaining = NOTE_LIMIT - note.length;
    const listCode = context?.code || textOf(homepage?.code);
    const shareUrl = context?.url || textOf(homepage?.url);
    const friends = Array.isArray(homepage?.friends) ? homepage?.friends as Record<string, unknown>[] : [];
    const weShopLines = asEntries(weShopCart);
    const weShopGroups = asCartGroups(weShopCart);

    const share = async () => {
        if (!session) {
            return;
        }
        if (!name.trim() || !deadline || !collectionPoint) {
            toast.error('List name, deadline and collection point are required');
            return;
        }
        setBusy(true);
        try {
            const body = await commerceCreateShopTogether(session, {
                name: name.trim(),
                note: note.trim() || undefined,
                collectionPoint,
                expiryDate: deadlineIso(deadline),
                brands: [],
                merchants: [],
                staffPrice: false,
                salePrice: false
            });
            const url = textOf(asRecord(body.homepage)?.url || body.url);
            if (url && navigator.clipboard) {
                await navigator.clipboard.writeText(url);
            }
            toast.success('List created', url || textOf(body.code) || 'ShopTogether list is ready');
            await refresh();
        } catch (error) {
            toast.error('Could not create list', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const join = async () => {
        if (!session || !joinCode.trim()) {
            toast.error('Paste the list code from the share link');
            return;
        }
        setBusy(true);
        try {
            setPreLanding(await commerceShopTogetherPreLanding(session, joinCode.trim()).catch(() => null));
            await commerceJoinShopTogether(session, joinCode.trim());
            toast.success('Joined list', joinCode.trim());
            await refresh();
        } catch (error) {
            toast.error('Join failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const enabled = context?.enabled !== false;
    const hasList = Boolean(context?.hasList);

    return (
        <CommerceFrame
            hook={hook}
            title="ShopTogether"
            subtitle="OCC WeShop from the ShopTogether collection: create/join list, staff vs F&F cart, share URL."
        >
            <div className="space-y-4 max-w-4xl">
                <p className="text-[11px] text-muted-foreground">
                    ShopTogether / {hasList ? <span className="text-rose-600 font-semibold">{context?.name || listCode || 'My list'}</span> : <span className="text-rose-600 font-semibold">Create New List</span>}
                </p>
                <ShopperModeToggle
                    value={mode}
                    onChange={next => {
                        if (next === 'shopTogether') {
                            return;
                        }
                        setMode(next);
                        saveShopperMode(next);
                    }}
                />
                {!enabled && (
                    <p className="text-xs rounded-lg bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2">
                        ShopTogether is not enabled on this OCC site.
                    </p>
                )}
                {context?.staffUser === false && !hasList && (
                    <p className="text-xs rounded-lg bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2">
                        Creating a list is staff-only. Friends & family join with the list code.
                    </p>
                )}

                <section className="rounded-xl border bg-card p-4 space-y-3">
                    <h3 className="text-sm font-bold">Join a list (F&amp;F)</h3>
                    <p className="text-[11px] text-muted-foreground">OCC GET pre-landing?code= then POST /weshop/buyer/join?code=</p>
                    <div className="flex flex-wrap gap-2">
                        <input
                            value={joinCode}
                            onChange={event => setJoinCode(event.target.value)}
                            placeholder="ST… or WSO… list code"
                            className="flex-1 min-w-[200px] rounded-md border px-3 py-2 text-sm"
                        />
                        <button type="button" disabled={busy} onClick={() => void join()} className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold disabled:opacity-50">
                            JOIN
                        </button>
                    </div>
                    {preLanding && (
                        <p className="text-[11px] text-muted-foreground">
                            Pre-landing: {textOf(preLanding.name) || textOf(preLanding.message) || 'ok'}
                        </p>
                    )}
                </section>

                {hasList && (
                    <section className="rounded-xl border bg-card p-4 space-y-2 text-sm">
                        <h3 className="font-bold">{context?.shopper ? 'Your list (staff host)' : 'Joined list (F&F)'}</h3>
                        {listCode && <p className="text-xs">Code: <span className="font-mono">{listCode}</span></p>}
                        {context?.name && <p className="text-xs">Name: {context.name}</p>}
                        {context?.deadlineLabel && <p className="text-xs">Deadline: {context.deadlineLabel}</p>}
                        {context?.collectionPoint && (
                            <p className="text-xs">Collection: {CHECKOUT_LABELS[context.collectionPoint as CheckoutType] || context.collectionPoint}</p>
                        )}
                        {shareUrl && (
                            <p className="text-xs break-all">
                                Share URL: <a className="text-rose-600 underline" href={shareUrl} target="_blank" rel="noreferrer">{shareUrl}</a>
                            </p>
                        )}
                        {friends.length > 0 && (
                            <p className="text-xs">Friends: {friends.map(friend => textOf(friend.email || friend.name || friend.uid)).filter(Boolean).join(', ')}</p>
                        )}
                        <div className="flex flex-wrap gap-2 pt-1">
                            {context?.shopper && (
                                <>
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => {
                                            if (shareUrl && navigator.clipboard) {
                                                void navigator.clipboard.writeText(shareUrl);
                                                toast.success('Copied share URL');
                                            }
                                        }}
                                        className="px-3 py-1.5 text-[11px] font-bold rounded-lg border"
                                    >
                                        Copy share URL
                                    </button>
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void (async () => {
                                            if (!session) {
                                                return;
                                            }
                                            setBusy(true);
                                            try {
                                                await commerceShopTogetherLock(session);
                                                toast.success('List locked for checkout');
                                            } catch (error) {
                                                toast.error('Lock failed', parseCommerceError(error));
                                            } finally {
                                                setBusy(false);
                                            }
                                        })()}
                                        className="px-3 py-1.5 text-[11px] font-bold rounded-lg border"
                                    >
                                        Lock carts
                                    </button>
                                    <button
                                        type="button"
                                        disabled={busy || friends.length === 0}
                                        onClick={() => void (async () => {
                                            if (!session) {
                                                return;
                                            }
                                            const emails = friends.map(friend => textOf(friend.email)).filter(Boolean).join(',');
                                            setBusy(true);
                                            try {
                                                await commerceShopTogetherFinalPrice(session, emails);
                                                toast.success('Final price sent');
                                            } catch (error) {
                                                toast.error('Final price failed', parseCommerceError(error));
                                            } finally {
                                                setBusy(false);
                                            }
                                        })()}
                                        className="px-3 py-1.5 text-[11px] font-bold rounded-lg border"
                                    >
                                        Send final price
                                    </button>
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void (async () => {
                                            if (!session || !window.confirm('Delete this ShopTogether list?')) {
                                                return;
                                            }
                                            setBusy(true);
                                            try {
                                                await commerceDeleteShopTogether(session);
                                                toast.success('List deleted');
                                                await refresh();
                                            } catch (error) {
                                                toast.error('Delete failed', parseCommerceError(error));
                                            } finally {
                                                setBusy(false);
                                            }
                                        })()}
                                        className="px-3 py-1.5 text-[11px] font-bold rounded-lg border border-rose-300 text-rose-700"
                                    >
                                        Delete list
                                    </button>
                                </>
                            )}
                            {!context?.shopper && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void (async () => {
                                        if (!session) {
                                            return;
                                        }
                                        setBusy(true);
                                        try {
                                            await commerceLeaveShopTogether(session);
                                            toast.success('Left list');
                                            await refresh();
                                        } catch (error) {
                                            toast.error('Leave failed', parseCommerceError(error));
                                        } finally {
                                            setBusy(false);
                                        }
                                    })()}
                                    className="px-3 py-1.5 text-[11px] font-bold rounded-lg border"
                                >
                                    Leave list
                                </button>
                            )}
                            <Link to="/commerce/pdp" className="px-3 py-1.5 text-[11px] font-bold rounded-lg bg-rose-600 text-white">
                                Add products
                            </Link>
                        </div>
                    </section>
                )}

                {(weShopGroups.length > 0 || weShopLines.length > 0) && (
                    <section className="rounded-xl border bg-card p-4 space-y-2">
                        <h3 className="text-sm font-bold">ShopTogether cart ({weShopLines.length} lines)</h3>
                        {weShopGroups.map((group, index) => (
                            <p key={`${group.checkoutType}:${index}`} className="text-xs">
                                {CHECKOUT_LABELS[group.checkoutType as CheckoutType] || group.checkoutType}
                            </p>
                        ))}
                        {weShopLines.map(entry => (
                            <p key={`${entry.offerId}:${entry.entryNumber}`} className="text-xs font-mono">
                                {entry.offerId} × {entry.quantity}
                            </p>
                        ))}
                    </section>
                )}

                {!hasList && (
                    <section className="rounded-xl border bg-white dark:bg-card p-6 space-y-4 shadow-sm">
                        <h2 className="text-2xl font-black">Create New Shopping List</h2>
                        <label className="block space-y-1">
                            <span className="sr-only">List Name</span>
                            <input
                                value={name}
                                onChange={event => setName(event.target.value)}
                                placeholder="List Name *"
                                className="w-full rounded-md border px-3 py-2 text-sm"
                                maxLength={120}
                            />
                        </label>
                        <label className="block space-y-1">
                            <span className="sr-only">Notes to friends and family</span>
                            <textarea
                                value={note}
                                onChange={event => setNote(event.target.value.slice(0, NOTE_LIMIT))}
                                placeholder="Notes to friends & family"
                                rows={4}
                                className="w-full rounded-md border px-3 py-2 text-sm resize-y"
                            />
                        </label>
                        <p className="text-xs font-semibold">Available characters : {remaining}</p>
                        <div className="grid sm:grid-cols-2 gap-3">
                            <label className="relative block">
                                <span className="sr-only">Order deadline</span>
                                <input
                                    type="date"
                                    value={deadline}
                                    min={tomorrowDeadline()}
                                    onChange={event => setDeadline(event.target.value)}
                                    className="w-full rounded-md border px-3 py-2 text-sm"
                                />
                            </label>
                            <label className="block">
                                <span className="sr-only">Collection point</span>
                                <select
                                    value={collectionPoint}
                                    onChange={event => setCollectionPoint(event.target.value as CheckoutType)}
                                    className="w-full rounded-md border px-3 py-2 text-sm bg-background"
                                >
                                    <option value="" disabled>Select Collection Point*</option>
                                    {points.map(point => (
                                        <option key={point} value={point}>{CHECKOUT_LABELS[point]}</option>
                                    ))}
                                </select>
                            </label>
                        </div>
                        <p className="text-[11px] rounded-md bg-amber-50 text-amber-800 border border-amber-100 px-3 py-2">
                            Once the deadline is set, it cannot be changed. You have 3 days after the deadline to cart out.
                        </p>
                    </section>
                )}
                {!hasList && (
                    <div className="flex justify-center gap-3">
                        <button
                            type="button"
                            onClick={() => navigate('/commerce/cart')}
                            className="min-w-[160px] rounded-full border-2 border-rose-500 text-rose-600 font-bold py-2.5 px-8 text-sm"
                        >
                            CANCEL
                        </button>
                        <button
                            type="button"
                            disabled={busy || !enabled}
                            onClick={() => void share()}
                            className="min-w-[160px] rounded-full bg-rose-600 text-white font-bold py-2.5 px-8 text-sm disabled:opacity-50"
                        >
                            {busy ? 'SHARING…' : 'SHARE'}
                        </button>
                    </div>
                )}
            </div>
        </CommerceFrame>
    );
};
