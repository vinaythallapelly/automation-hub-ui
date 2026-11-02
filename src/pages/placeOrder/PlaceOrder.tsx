import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from '../../components/ui/Toast';
import { CommerceFrame } from '../commerce/CommerceFrame';
import { useCommerceSession } from '../commerce/CommerceSessionBar';
import { parseCommerceError } from '../../api/commerceApi';
import { channelOfSession } from '../../lib/hubEnv';
import {
    cancelPlaceBatch,
    clearPlaceBatches,
    deletePlaceBatch,
    deletePlaceUser,
    getPlaceBatch,
    listPlaceBatches,
    listPlaceUsers,
    PlaceBatchStatus,
    PlaceBatchSummary,
    PlaceSavedUser,
    rememberPlaceJobId,
    rememberedPlaceJobId,
    rerunPlaceBatch,
    savePlaceUser,
    startPlaceBatch,
    updatePlaceUser
} from '../../api/placeOrderApi';
import OrderCard from '../../components/place-order/OrderCard';
import ProgressPanel from '../../components/place-order/ProgressPanel';
import { cloneOrder, customerCanPlace, emptyCustomer, emptyOrder, mixedShopperError, orderLines, PLACE_ORDER_MAX_PARALLEL_USERS, PlaceCustomer, PlaceOrderDraft } from '../../components/place-order/model';
import {
    downloadSampleTxt,
    importSampleTxt,
    ordersToScenarioText,
    parseScenarioFile,
    parseScenarioText
} from '../../components/place-order/scenarioTxt';
import { isPlaceholderPassword } from '../../components/place-order/scenarioExcel';

function fromSavedUsers(users: PlaceSavedUser[]): PlaceCustomer[] {
    return users
        .filter(user => user.email?.trim())
        .map(user => ({
            ...emptyCustomer(),
            email: user.email.trim(),
            password: '',
            accessToken: '',
            hasPassword: Boolean(user.hasPassword),
            hasToken: Boolean(user.hasToken)
        }));
}

function plausibleEmail(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function resolvePlacingUser(
    order: PlaceOrderDraft,
    customers: PlaceCustomer[],
    hub?: { email?: string; token?: string; loginMode?: string }
): { userSource: 'account' | 'current'; email: string; password: string; accessToken: string } | null {
    if (order.userSource !== 'current' && order.email.trim() && (order.password.trim() || order.accessToken.trim())) {
        return {
            userSource: 'account',
            email: order.email.trim(),
            password: order.password,
            accessToken: order.accessToken.trim()
        };
    }
    const wanted = new Set(
        [order.email, hub?.email]
            .map(value => (value || '').trim().toLowerCase())
            .filter(Boolean)
    );
    const pooled = customers.find(item =>
        customerCanPlace(item) && wanted.has(item.email.trim().toLowerCase()));
    if (pooled) {
        return {
            userSource: 'account',
            email: pooled.email.trim(),
            password: pooled.password,
            accessToken: pooled.accessToken.trim()
        };
    }
    if (hub?.loginMode === 'pasted-user-token' && hub.token && hub.email) {
        return {
            userSource: 'current',
            email: hub.email.trim(),
            password: '',
            accessToken: hub.token
        };
    }
    return null;
}

function validate(orders: PlaceOrderDraft[], customers: PlaceCustomer[], hub?: { email?: string; token?: string; loginMode?: string }): string[] {
    const errors: string[] = [];
    if (orders.length === 0) {
        errors.push('Add at least one order block.');
    }
    orders.forEach((order, index) => {
        const user = resolvePlacingUser(order, customers, hub);
        if (!user) {
            errors.push(`Order ${index + 1}: CIAM email plus password, or a pasted OCC user token.`);
        } else if (!plausibleEmail(user.email)) {
            errors.push(`Order ${index + 1}: CIAM email looks incomplete (${user.email}). Use a full address like name@gmail.com.`);
        }
        const lines = orderLines(order);
        if (lines.length === 0) {
            errors.push(`Order ${index + 1}: add at least one product with a checkout type.`);
        }
        const mix = mixedShopperError(lines);
        if (mix) {
            errors.push(`Order ${index + 1}: ${mix}`);
        }
        if (order.crMode === 'amount' && order.crAmount < 5) {
            errors.push(`Order ${index + 1}: CR amount must be an integer ≥ S$5 (OCC redemptionValue).`);
        }
    });
    return errors;
}

const PlaceOrder: React.FC = () => {
    const hook = useCommerceSession();
    const { session, env, continueAsGuest } = hook;
    const [customers, setCustomers] = useState<PlaceCustomer[]>([]);
    const [orders, setOrders] = useState<PlaceOrderDraft[]>(() => [emptyOrder()]);
    const [headless, setHeadless] = useState(false);
    const [validateCart, setValidateCart] = useState(false);
    const [job, setJob] = useState<PlaceBatchStatus | null>(null);
    const [history, setHistory] = useState<PlaceBatchSummary[]>([]);
    const [stopping, setStopping] = useState(false);
    const [busy, setBusy] = useState(false);
    const [scenarioSummary, setScenarioSummary] = useState('');
    const [pasteText, setPasteText] = useState('');
    const [newEmail, setNewEmail] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [changingEmail, setChangingEmail] = useState('');
    const [changingPassword, setChangingPassword] = useState('');
    const fileInput = useRef<HTMLInputElement>(null);
    const poll = useRef<number>(0);

    const applyUsers = (users: PlaceSavedUser[]) => {
        const next = fromSavedUsers(users);
        setCustomers(next);
        setOrders(current => current.map(order => {
            if (order.userSource !== 'account' || !order.email.trim()) {
                return order;
            }
            const match = next.find(item => item.email.trim().toLowerCase() === order.email.trim().toLowerCase());
            return match ? { ...order, email: match.email, password: '', accessToken: '' } : order;
        }));
        return next;
    };

    const refreshUsers = async () => {
        const next = applyUsers(await listPlaceUsers());
        setOrders(current => {
            if (current.length === 1 && !current[0].email.trim() && next[0]) {
                return [{ ...current[0], userSource: 'account', email: next[0].email, password: '', accessToken: '' }];
            }
            return current;
        });
    };

    useEffect(() => {
        void refreshUsers().catch(error => toast.error('Users failed', parseCommerceError(error)));
        void restoreTracking();
    }, []);

    const refreshHistory = async () => {
        const rows = await listPlaceBatches();
        setHistory(rows);
        return rows;
    };

    const openJob = async (jobId: string) => {
        const next = await getPlaceBatch(jobId);
        rememberPlaceJobId(next.jobId);
        setJob(next);
        return next;
    };

    const restoreTracking = async () => {
        try {
            const rows = await refreshHistory();
            const stored = rememberedPlaceJobId();
            const pick = rows.find(row => row.status === 'running' || row.status === 'queued')
                || rows.find(row => row.jobId === stored)
                || rows[0];
            if (pick?.jobId) {
                await openJob(pick.jobId);
            }
        } catch (error) {
            toast.error('Place history failed', parseCommerceError(error));
        }
    };

    const unusedCustomer = (existing: PlaceOrderDraft[]) => {
        const used = new Set(existing
            .filter(order => order.userSource !== 'current')
            .map(order => order.email.trim().toLowerCase())
            .filter(Boolean));
        return customers.find(item => item.email.trim() && !used.has(item.email.trim().toLowerCase()))
            || customers.find(item => item.email.trim());
    };

    const totals = useMemo(() => {
        const copies = orders.reduce((sum, order) => sum + Math.max(1, order.copies), 0);
        const products = orders.reduce((sum, order) => sum + orderLines(order).length * Math.max(1, order.copies), 0);
        const uniqueUsers = new Set(orders.map(order => {
            const user = resolvePlacingUser(order, customers, session || undefined);
            return user ? user.email.toLowerCase() : `current:${session?.userId || 'me'}`;
        })).size;
        return { copies, products, uniqueUsers, workers: Math.min(PLACE_ORDER_MAX_PARALLEL_USERS, uniqueUsers) };
    }, [orders, customers, session?.userId, session?.email, session?.token, session?.loginMode]);

    const errors = validate(orders, customers, session || undefined);

    useEffect(() => {
        if (!job?.jobId || (job.status !== 'running' && job.status !== 'queued' && job.status !== 'cancelling')) {
            return;
        }
        poll.current = window.setInterval(() => {
            void getPlaceBatch(job.jobId)
                .then(next => {
                    setJob(next);
                    if (next.status !== 'running' && next.status !== 'queued') {
                        void refreshHistory().catch(() => undefined);
                    }
                })
                .catch(() => undefined);
        }, 1000);
        return () => window.clearInterval(poll.current);
    }, [job?.jobId, job?.status]);

    const applyScenario = (imported: { customers: PlaceCustomer[]; orders: PlaceOrderDraft[]; summary: string; warnings: string[]; fileName: string }) => {
        void (async () => {
            for (const customer of imported.customers) {
                if (!customer.email?.trim() || isPlaceholderPassword(customer.password) || !customer.password?.trim()) {
                    continue;
                }
                await savePlaceUser({ email: customer.email.trim(), password: customer.password }).catch(() => undefined);
            }
            await refreshUsers();
            setOrders(imported.orders.map(order => ({ ...order, password: '', accessToken: order.accessToken || '' })));
            setScenarioSummary(imported.summary);
        })().catch(error => toast.error('Scenario users failed', parseCommerceError(error)));
        if (imported.warnings.length) {
            toast.error('Scenario loaded with warnings', imported.warnings.slice(0, 3).join(' · '));
        } else {
            toast.success('Scenario loaded', `${imported.fileName} filled the form. Review, then Place order.`);
        }
    };

    const onScenarioFile = async (file: File | undefined) => {
        if (!file) {
            return;
        }
        try {
            applyScenario(await parseScenarioFile(file, customers));
        } catch (error) {
            toast.error('Scenario upload failed', parseCommerceError(error));
        } finally {
            if (fileInput.current) {
                fileInput.current.value = '';
            }
        }
    };

    const submit = async () => {
        if (errors.length) {
            toast.error('Recipe incomplete', errors[0] || 'Fix the highlighted fields.');
            return;
        }
        setBusy(true);
        try {
            let hub = session;
            if (!hub?.token) {
                hub = (await continueAsGuest()) || hub;
            }
            const started = await startPlaceBatch({
                env: hub?.env || env,
                token: hub?.userToken || hub?.token || '',
                userId: hub?.userId,
                email: hub?.email,
                channel: channelOfSession(hub),
                hubOrigin: window.location.origin,
                headless,
                validateCart,
                paymentType: orders[0]?.paymentType || 'ATOME',
                fallbackPaymentType: orders[0]?.fallbackPaymentType || 'creditcard',
                customers: customers
                    .filter(item => customerCanPlace(item))
                    .map(({ email, password, accessToken }) => ({ email: email.trim(), password, accessToken: accessToken.trim() })),
                orders: orders.map(order => {
                    const user = resolvePlacingUser(order, customers, hub || undefined);
                    if (!user) {
                        throw new Error('Each order needs a CIAM email plus password, or a pasted OCC user token.');
                    }
                    return {
                    id: order.id,
                    userSource: user.userSource,
                    email: user.email,
                    password: user.password,
                    accessToken: user.accessToken,
                    copies: order.copies,
                    paymentType: order.paymentType,
                    fallbackPaymentType: order.fallbackPaymentType,
                    voucherCodes: order.voucherCodes,
                    crMode: order.crMode,
                    crAmount: order.crAmount,
                    evsMode: order.evsMode,
                    evsAmount: order.evsAmount,
                    consignments: order.consignments.map(consignment => ({
                        id: consignment.id,
                        checkoutType: consignment.checkoutType,
                        flightNumber: consignment.flightNumber,
                        flightDate: consignment.flightDate,
                        collectionDate: consignment.collectionDate,
                        collectionSlot: consignment.collectionSlot,
                        collectionCode: consignment.collectionCode,
                        contactNumber: consignment.contactNumber,
                        products: consignment.products.map(product => ({
                            code: product.code,
                            offerCode: product.offerCode,
                            name: product.name,
                            qty: product.qty
                        }))
                    }))
                };
                })
            });
            rememberPlaceJobId(started.jobId);
            setJob(started);
            void refreshHistory().catch(() => undefined);
            toast.success('Batch started', `${started.workerCount} session(s) · tracking on the right`);
        } catch (error) {
            toast.error('Place order failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    return (
        <CommerceFrame
            hook={hook}
            title="New order creation"
            subtitle="Login is optional. Product search uses a guest OCC token. Each order still needs a CIAM email+password or a pasted user token to place. Payment runs in Playwright on this hub."
            requireLogin={false}
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                    Active orders — {orders.length} (no limit) · {totals.workers} parallel session{totals.workers === 1 ? '' : 's'} (cap {PLACE_ORDER_MAX_PARALLEL_USERS} users)
                </p>
                <button
                    type="button"
                    onClick={() => setOrders(prev => [...prev.map(order => ({ ...order, expanded: false })), emptyOrder(unusedCustomer(prev))])}
                    className="px-3 py-1.5 text-xs font-bold rounded-lg bg-sky-600 text-white disabled:opacity-40"
                >
                    + Add another order
                </button>
            </div>

            <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
                <div className="space-y-4">
                    <div className="border rounded-xl bg-card p-4 grid sm:grid-cols-2 gap-3">
                        <label className="flex items-center gap-2 text-xs">
                            <input type="checkbox" checked={headless} onChange={e => setHeadless(e.target.checked)} />
                            Headless Playwright (uncheck to watch CIAM / 2C2P)
                        </label>
                        <label className="flex items-center gap-2 text-xs">
                            <input type="checkbox" checked={validateCart} onChange={e => setValidateCart(e.target.checked)} />
                            Validate cart before payment
                        </label>
                    </div>
                    <div className="border rounded-xl bg-card p-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                                <p className="text-xs font-bold">Scenario file (.txt)</p>
                                <p className="text-[11px] text-muted-foreground max-w-[640px]">
                                    One product per line: <span className="font-mono">email=…; checkout=LANDSIDE; offer=offer_123; qty=1</span>.
                                    Same scenario+email is one order. Mixed cart = several checkout lines on the same scenario.
                                    Password YOUR_CIAM_PASSWORD keeps the password already in CIAM customers. Upload/paste fills the form — it does not place.
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    onClick={() => downloadSampleTxt()}
                                    className="px-3 py-1.5 text-[11px] font-bold rounded-lg border"
                                >
                                    Download sample.txt
                                </button>
                                <button
                                    type="button"
                                    onClick={() => applyScenario(importSampleTxt(customers))}
                                    className="px-3 py-1.5 text-[11px] font-bold rounded-lg border"
                                >
                                    Load sample into form
                                </button>
                                <button
                                    type="button"
                                    onClick={() => fileInput.current?.click()}
                                    className="px-3 py-1.5 text-[11px] font-bold rounded-lg bg-sky-600 text-white"
                                >
                                    Upload .txt
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        const text = ordersToScenarioText(orders);
                                        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
                                        const url = URL.createObjectURL(blob);
                                        const link = document.createElement('a');
                                        link.href = url;
                                        link.download = 'place-order-recipe.txt';
                                        document.body.appendChild(link);
                                        link.click();
                                        link.remove();
                                        URL.revokeObjectURL(url);
                                    }}
                                    className="px-3 py-1.5 text-[11px] font-bold rounded-lg border"
                                >
                                    Export form as .txt
                                </button>
                            </div>
                        </div>
                        <input
                            ref={fileInput}
                            type="file"
                            accept=".txt,.csv,.xlsx,.xls,text/plain"
                            className="hidden"
                            onChange={event => void onScenarioFile(event.target.files?.[0])}
                        />
                        <textarea
                            value={pasteText}
                            onChange={e => setPasteText(e.target.value)}
                            rows={5}
                            placeholder={'Paste lines here, e.g.\nscenario=MIX; email=you@cag.com; checkout=DEPARTURE; offer=offer_46745084; flight=SQ'}
                            className="w-full p-2 text-[11px] font-mono border rounded-lg"
                        />
                        <div className="flex justify-end">
                            <button
                                type="button"
                                disabled={!pasteText.trim()}
                                onClick={() => {
                                    try {
                                        applyScenario(parseScenarioText(pasteText, customers, 'pasted.txt'));
                                    } catch (error) {
                                        toast.error('Paste failed', parseCommerceError(error));
                                    }
                                }}
                                className="px-3 py-1.5 text-[11px] font-bold rounded-lg border disabled:opacity-40"
                            >
                                Load pasted lines
                            </button>
                        </div>
                        {scenarioSummary ? (
                            <p className="text-[11px] text-emerald-800 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-3 py-2">
                                Loaded: {scenarioSummary}. Review the blocks below, then Place order.
                            </p>
                        ) : null}
                    </div>
                    <div className="border rounded-xl bg-card p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <p className="text-xs font-bold">CIAM customers</p>
                                <p className="text-[11px] text-muted-foreground">Saved on the hub. Pick an email on each order. Password is stored once and never shown again. Playwright still uses it when placing.</p>
                            </div>
                            <button
                                type="button"
                                disabled={customers.filter(item => customerCanPlace(item)).length === 0 || orderLines(orders[0] || emptyOrder()).length === 0}
                                onClick={() => {
                                    const ready = customers.filter(item => customerCanPlace(item));
                                    const template = orders[0] || emptyOrder();
                                    setOrders(ready.map((customer, index) => ({
                                        ...cloneOrder(template),
                                        userSource: 'account' as const,
                                        email: customer.email.trim(),
                                        password: '',
                                        accessToken: '',
                                        copies: Math.max(1, template.copies || 1),
                                        expanded: index === 0
                                    })));
                                }}
                                className="text-[11px] font-bold"
                            >
                                1 order per customer
                            </button>
                        </div>
                        <div className="grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 items-end">
                            <label className="space-y-1">
                                <span className="text-[10px] font-bold uppercase text-muted-foreground">New user email</span>
                                <input value={newEmail} onChange={e => setNewEmail(e.target.value)} placeholder="name@gmail.com" className="w-full p-2 text-xs border rounded-lg" />
                            </label>
                            <label className="space-y-1">
                                <span className="text-[10px] font-bold uppercase text-muted-foreground">Password (shown only while adding)</span>
                                <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="CIAM password" className="w-full p-2 text-xs border rounded-lg" />
                            </label>
                            <button
                                type="button"
                                disabled={!plausibleEmail(newEmail) || !newPassword.trim()}
                                onClick={() => {
                                    void savePlaceUser({ email: newEmail.trim(), password: newPassword })
                                        .then(() => {
                                            toast.success('User saved', newEmail.trim());
                                            setNewEmail('');
                                            setNewPassword('');
                                            return refreshUsers();
                                        })
                                        .catch(error => toast.error('Save user failed', parseCommerceError(error)));
                                }}
                                className="px-3 py-2 text-[11px] font-bold rounded-lg bg-sky-600 text-white disabled:opacity-40"
                            >
                                Add user
                            </button>
                        </div>
                        <div className="space-y-2">
                            {customers.map(customer => (
                                <div key={customer.email} className="rounded-lg border px-3 py-2 space-y-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-xs font-semibold">{customer.email}</span>
                                        <span className="text-[10px] text-emerald-700">{customer.hasPassword ? 'Password saved' : 'No password'}</span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setChangingEmail(customer.email);
                                                setChangingPassword('');
                                            }}
                                            className="ml-auto text-[11px] font-bold text-sky-700"
                                        >
                                            Change password
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                void deletePlaceUser(customer.email)
                                                    .then(() => refreshUsers())
                                                    .catch(error => toast.error('Remove failed', parseCommerceError(error)));
                                            }}
                                            className="text-[11px] font-bold text-rose-600"
                                        >
                                            Remove
                                        </button>
                                    </div>
                                    {changingEmail === customer.email && (
                                        <div className="flex flex-wrap gap-2">
                                            <input
                                                type="password"
                                                value={changingPassword}
                                                onChange={e => setChangingPassword(e.target.value)}
                                                placeholder="New CIAM password"
                                                className="flex-1 p-2 text-xs border rounded-lg"
                                            />
                                            <button
                                                type="button"
                                                disabled={!changingPassword.trim()}
                                                onClick={() => {
                                                    void updatePlaceUser({ email: customer.email, password: changingPassword })
                                                        .then(() => {
                                                            toast.success('Password updated', customer.email);
                                                            setChangingEmail('');
                                                            setChangingPassword('');
                                                            return refreshUsers();
                                                        })
                                                        .catch(error => toast.error('Password update failed', parseCommerceError(error)));
                                                }}
                                                className="px-3 py-1.5 text-[11px] font-bold rounded-lg bg-sky-600 text-white disabled:opacity-40"
                                            >
                                                Save password
                                            </button>
                                            <button type="button" onClick={() => { setChangingEmail(''); setChangingPassword(''); }} className="text-[11px] font-bold">
                                                Cancel
                                            </button>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                    {orders.map((order, index) => (
                        <OrderCard
                            key={order.id}
                            index={index + 1}
                            order={order}
                            currentEmail={session?.email}
                            customers={customers}
                            session={session}
                            onChange={next => setOrders(prev => prev.map(item => item.id === order.id ? next : item))}
                            onRemove={() => setOrders(prev => prev.length === 1 ? prev : prev.filter(item => item.id !== order.id))}
                            onClone={() => setOrders(prev => [...prev, cloneOrder(order)])}
                        />
                    ))}
                </div>
                <ProgressPanel
                    job={job}
                    history={history}
                    busy={busy}
                    stopping={stopping}
                    onOpen={jobId => {
                        void openJob(jobId).catch(error => toast.error('Open run failed', parseCommerceError(error)));
                    }}
                    onCancel={() => {
                        if (!job?.jobId) {
                            return;
                        }
                        setStopping(true);
                        void cancelPlaceBatch(job.jobId)
                            .then(next => {
                                setJob(next);
                                toast.success('Stop requested', 'Queued orders are skipped. Playwright is closed.');
                                return refreshHistory();
                            })
                            .catch(error => toast.error('Stop failed', parseCommerceError(error)))
                            .finally(() => setStopping(false));
                    }}
                    onRerun={jobId => {
                        setBusy(true);
                        void rerunPlaceBatch(jobId)
                            .then(started => {
                                rememberPlaceJobId(started.jobId);
                                setJob(started);
                                toast.success('Rerun started', `${started.orderCount || 0} order(s) placing again`);
                                return refreshHistory();
                            })
                            .catch(error => toast.error('Rerun failed', parseCommerceError(error)))
                            .finally(() => setBusy(false));
                    }}
                    onDelete={jobId => {
                        if (!window.confirm('Remove this run from place history?')) {
                            return;
                        }
                        void deletePlaceBatch(jobId)
                            .then(() => {
                                if (job?.jobId === jobId) {
                                    setJob(null);
                                }
                                return refreshHistory();
                            })
                            .then(rows => {
                                if (job?.jobId === jobId && rows?.[0]) {
                                    return openJob(rows[0].jobId);
                                }
                                return undefined;
                            })
                            .catch(error => toast.error('Delete failed', parseCommerceError(error)));
                    }}
                    onClear={() => {
                        if (!window.confirm('Clear all place history? This does not cancel Hybris orders already placed.')) {
                            return;
                        }
                        void clearPlaceBatches()
                            .then(() => {
                                setJob(null);
                                sessionStorage.removeItem('place-order.activeJobId');
                                toast.success('History cleared', 'Place tracking list is empty.');
                                return refreshHistory();
                            })
                            .catch(error => toast.error('Clear failed', parseCommerceError(error)));
                    }}
                />
            </div>

            <div className="sticky bottom-0 mt-4 border rounded-xl bg-card/95 backdrop-blur px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-4 text-[11px]">
                    <span><strong>{totals.copies}</strong> orders</span>
                    <span><strong>{totals.products}</strong> products</span>
                    <span><strong>{totals.uniqueUsers}</strong> customers</span>
                    {errors.length ? (
                        <span className="text-amber-700 max-w-[520px] truncate" title={errors.join('\n')}>
                            {errors[0]}{errors.length > 1 ? ` (+${errors.length - 1} more)` : ''}
                        </span>
                    ) : (
                        <span className="text-emerald-700">Recipe valid</span>
                    )}
                </div>
                <button
                    type="button"
                    disabled={busy || errors.length > 0}
                    onClick={() => void submit()}
                    className="px-4 py-2 bg-sky-600 text-white text-xs font-bold rounded-lg disabled:opacity-40"
                >
                    {busy ? 'Starting…' : 'Place order'}
                </button>
            </div>
        </CommerceFrame>
    );
};

export default PlaceOrder;
