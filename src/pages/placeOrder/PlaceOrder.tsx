import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from '../../components/ui/Toast';
import { CommerceFrame } from '../commerce/CommerceFrame';
import { useCommerceSession } from '../commerce/CommerceSessionBar';
import { isCiamLoggedIn, parseCommerceError } from '../../api/commerceApi';
import { channelOfSession } from '../../lib/hubEnv';
import { cancelPlaceBatch, getPlaceBatch, PlaceBatchStatus, startPlaceBatch } from '../../api/placeOrderApi';
import OrderCard from '../../components/place-order/OrderCard';
import ProgressPanel from '../../components/place-order/ProgressPanel';
import { cloneOrder, customerCanPlace, emptyCustomer, emptyOrder, PlaceCustomer, PlaceOrderDraft } from '../../components/place-order/model';
import {
    downloadSampleExcel,
    importSampleScenarios,
    parseScenarioExcel
} from '../../components/place-order/scenarioExcel';

const CUSTOMER_KEY = 'placeOrderCustomers';

function loadCustomers(): PlaceCustomer[] {
    try {
        const raw = JSON.parse(sessionStorage.getItem(CUSTOMER_KEY) || '[]') as PlaceCustomer[];
        return Array.isArray(raw) && raw.length
            ? raw.map(item => ({ ...emptyCustomer(), ...item, accessToken: item.accessToken || '' }))
            : [emptyCustomer()];
    } catch {
        return [emptyCustomer()];
    }
}

function saveCustomers(customers: PlaceCustomer[]) {
    sessionStorage.setItem(CUSTOMER_KEY, JSON.stringify(customers.map(({ id, email, password, accessToken }) => ({ id, email, password, accessToken }))));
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

function validate(orders: PlaceOrderDraft[], loggedIn: boolean, customers: PlaceCustomer[], hub?: { email?: string; token?: string; loginMode?: string }): string[] {
    const errors: string[] = [];
    if (!loggedIn) {
        errors.push('Hub CIAM login or a pasted OCC user token is required to search products.');
    }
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
        if (order.consignments.length === 0) {
            errors.push(`Order ${index + 1}: add a consignment.`);
        }
        order.consignments.forEach((consignment, consignmentIndex) => {
            if (consignment.products.length === 0) {
                errors.push(`C${consignmentIndex + 1} (${consignment.checkoutType}): select at least one product.`);
            }
            if ((consignment.checkoutType === 'ARRIVAL'
                || consignment.checkoutType === 'DEPARTURE'
                || consignment.checkoutType === 'HOMEDELIVERYTRAVELLER') && !consignment.flightNumber.trim()) {
                errors.push(`C${consignmentIndex + 1}: arrival/departure flight is required for ${consignment.checkoutType}.`);
            }
        });
        if (order.crMode === 'amount' && order.crAmount < 5) {
            errors.push(`Order ${index + 1}: CR amount must be an integer ≥ S$5 (OCC redemptionValue).`);
        }
    });
    return errors;
}

const PlaceOrder: React.FC = () => {
    const hook = useCommerceSession();
    const { session } = hook;
    const loggedIn = isCiamLoggedIn(session);
    const [customers, setCustomers] = useState<PlaceCustomer[]>(loadCustomers);
    const [orders, setOrders] = useState<PlaceOrderDraft[]>(() => {
        const stored = loadCustomers();
        return [emptyOrder(stored.find(item => customerCanPlace(item)) || stored[0])];
    });
    const [headless, setHeadless] = useState(false);
    const [validateCart, setValidateCart] = useState(false);
    const [job, setJob] = useState<PlaceBatchStatus | null>(null);
    const [busy, setBusy] = useState(false);
    const [excelSummary, setExcelSummary] = useState('');
    const excelInput = useRef<HTMLInputElement>(null);
    const poll = useRef<number>(0);

    const patchCustomers = (next: PlaceCustomer[], previous = customers) => {
        setCustomers(next);
        saveCustomers(next);
        setOrders(current => current.map(order => {
            if (order.userSource !== 'account') {
                return order;
            }
            const match = previous.find(item => item.email === order.email);
            if (!match) {
                return order;
            }
            const updated = next.find(item => item.id === match.id);
            if (!updated) {
                return order;
            }
            return { ...order, email: updated.email, password: updated.password, accessToken: updated.accessToken };
        }));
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
        const consignments = orders.reduce((sum, order) => sum + order.consignments.length * Math.max(1, order.copies), 0);
        const products = orders.reduce((sum, order) => sum + order.consignments.reduce((inner, consignment) => inner + consignment.products.length, 0) * Math.max(1, order.copies), 0);
        const uniqueUsers = new Set(orders.map(order => {
            const user = resolvePlacingUser(order, customers, session || undefined);
            return user ? user.email.toLowerCase() : `current:${session?.userId || 'me'}`;
        })).size;
        return { copies, consignments, products, uniqueUsers, workers: Math.min(10, uniqueUsers) };
    }, [orders, customers, session?.userId, session?.email, session?.token, session?.loginMode]);

    const errors = validate(orders, loggedIn, customers, session || undefined);

    useEffect(() => {
        if (!job?.jobId || (job.status !== 'running' && job.status !== 'queued')) {
            return;
        }
        poll.current = window.setInterval(() => {
            void getPlaceBatch(job.jobId)
                .then(setJob)
                .catch(() => undefined);
        }, 1000);
        return () => window.clearInterval(poll.current);
    }, [job?.jobId, job?.status]);

    const applyExcel = (imported: { customers: PlaceCustomer[]; orders: PlaceOrderDraft[]; summary: string; warnings: string[]; fileName: string }) => {
        setCustomers(imported.customers);
        saveCustomers(imported.customers);
        setOrders(imported.orders);
        setExcelSummary(imported.summary);
        if (imported.warnings.length) {
            toast.error('Excel loaded with warnings', imported.warnings.slice(0, 3).join(' · '));
        } else {
            toast.success('Excel loaded', `${imported.fileName} filled the form. Review, then Place order.`);
        }
    };

    const onExcelFile = async (file: File | undefined) => {
        if (!file) {
            return;
        }
        try {
            applyExcel(await parseScenarioExcel(file, customers));
        } catch (error) {
            toast.error('Excel upload failed', parseCommerceError(error));
        } finally {
            if (excelInput.current) {
                excelInput.current.value = '';
            }
        }
    };

    const submit = async () => {
        if (!session || errors.length) {
            toast.error('Recipe incomplete', errors[0] || 'Fix the highlighted fields.');
            return;
        }
        setBusy(true);
        try {
            const started = await startPlaceBatch({
                env: session.env,
                token: session.userToken || session.token,
                userId: session.userId,
                email: session.email,
                channel: channelOfSession(session),
                hubOrigin: window.location.origin,
                headless,
                validateCart,
                paymentType: orders[0]?.paymentType || 'ATOME',
                fallbackPaymentType: orders[0]?.fallbackPaymentType || 'creditcard',
                customers: customers
                    .filter(item => customerCanPlace(item))
                    .map(({ email, password, accessToken }) => ({ email: email.trim(), password, accessToken: accessToken.trim() })),
                orders: orders.map(order => {
                    const user = resolvePlacingUser(order, customers, session || undefined);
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
            setJob(started);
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
            subtitle="Hub login is for product search (CIAM or pasted OCC token). Place uses email+password (Playwright CIAM) or a pasted user token (skips CIAM). Payment still runs in Playwright on this hub machine — testers do not need to open the storefront in their browser."
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                    Active orders — {orders.length} of 10 max · {totals.workers} parallel session{totals.workers === 1 ? '' : 's'} (cap 10)
                </p>
                <button
                    type="button"
                    disabled={orders.length >= 10}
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
                                <p className="text-xs font-bold">Excel scenarios</p>
                                <p className="text-[11px] text-muted-foreground max-w-[640px]">
                                    There is no scenario pack in the repo. Download the sample .xlsx, put CIAM emails (leave password as YOUR_CIAM_PASSWORD if the list below already has it), keep one row per product, then upload. The form fills so you can review and click Place order — upload does not place by itself.
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    onClick={() => void downloadSampleExcel().catch(error => toast.error('Download failed', parseCommerceError(error)))}
                                    className="px-3 py-1.5 text-[11px] font-bold rounded-lg border"
                                >
                                    Download sample.xlsx
                                </button>
                                <button
                                    type="button"
                                    onClick={() => applyExcel(importSampleScenarios(customers))}
                                    className="px-3 py-1.5 text-[11px] font-bold rounded-lg border"
                                >
                                    Load sample into form
                                </button>
                                <button
                                    type="button"
                                    onClick={() => excelInput.current?.click()}
                                    className="px-3 py-1.5 text-[11px] font-bold rounded-lg bg-sky-600 text-white"
                                >
                                    Upload Excel
                                </button>
                            </div>
                        </div>
                        <input
                            ref={excelInput}
                            type="file"
                            accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                            className="hidden"
                            onChange={event => void onExcelFile(event.target.files?.[0])}
                        />
                        {excelSummary ? (
                            <p className="text-[11px] text-emerald-800 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-3 py-2">
                                Loaded: {excelSummary}. Review the blocks below, then Place order.
                            </p>
                        ) : null}
                    </div>
                    <div className="border rounded-xl bg-card p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <p className="text-xs font-bold">CIAM customers</p>
                                <p className="text-[11px] text-muted-foreground">Email + password runs Playwright CIAM. Email + OCC token skips CIAM login. Payment still uses Playwright on this hub. 10 users = 10 browsers. Same email stays serial.</p>
                            </div>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    disabled={customers.length >= 10}
                                    onClick={() => patchCustomers([...customers, emptyCustomer()])}
                                    className="text-[11px] font-bold text-sky-700 disabled:opacity-40"
                                >
                                    + Add customer
                                </button>
                                <button
                                    type="button"
                                    disabled={customers.filter(item => customerCanPlace(item)).length === 0 || orders[0]?.consignments.every(item => item.products.length === 0)}
                                    onClick={() => {
                                        const ready = customers.filter(item => customerCanPlace(item)).slice(0, 10);
                                        const template = orders[0] || emptyOrder();
                                        setOrders(ready.map((customer, index) => ({
                                            ...cloneOrder(template),
                                            userSource: 'account' as const,
                                            email: customer.email.trim(),
                                            password: customer.password,
                                            accessToken: customer.accessToken,
                                            copies: Math.max(1, template.copies || 1),
                                            expanded: index === 0
                                        })));
                                    }}
                                    className="text-[11px] font-bold"
                                >
                                    1 order per customer
                                </button>
                            </div>
                        </div>
                        <div className="space-y-2">
                            {customers.map((customer, index) => (
                                <div key={customer.id} className="space-y-1">
                                    <div className="grid grid-cols-[24px_1fr_1fr_auto] gap-2 items-center">
                                        <span className="text-[10px] font-mono text-muted-foreground">{index + 1}</span>
                                        <input
                                            value={customer.email}
                                            onChange={e => patchCustomers(customers.map(item => item.id === customer.id ? { ...item, email: e.target.value } : item))}
                                            placeholder="CIAM email"
                                            className="p-2 text-xs border rounded-lg"
                                        />
                                        <input
                                            type="password"
                                            value={customer.password}
                                            onChange={e => patchCustomers(customers.map(item => item.id === customer.id ? { ...item, password: e.target.value } : item))}
                                            placeholder="CIAM password (or use token)"
                                            className="p-2 text-xs border rounded-lg"
                                        />
                                        <button
                                            type="button"
                                            disabled={customers.length === 1}
                                            onClick={() => patchCustomers(customers.filter(item => item.id !== customer.id))}
                                            className="text-[11px] font-bold text-rose-600 disabled:opacity-30"
                                        >
                                            Remove
                                        </button>
                                    </div>
                                    <input
                                        value={customer.accessToken}
                                        onChange={e => patchCustomers(customers.map(item => item.id === customer.id ? { ...item, accessToken: e.target.value } : item))}
                                        placeholder="OCC user token (optional — skips Playwright CIAM)"
                                        className="ml-7 p-2 text-[11px] font-mono border rounded-lg w-[calc(100%-1.75rem)]"
                                    />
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
                    busy={busy}
                    onCancel={() => {
                        if (!job?.jobId) {
                            return;
                        }
                        void cancelPlaceBatch(job.jobId).then(setJob).catch(error => toast.error('Cancel failed', parseCommerceError(error)));
                    }}
                />
            </div>

            <div className="sticky bottom-0 mt-4 border rounded-xl bg-card/95 backdrop-blur px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-4 text-[11px]">
                    <span><strong>{totals.copies}</strong> orders</span>
                    <span><strong>{totals.consignments}</strong> consignments</span>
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
