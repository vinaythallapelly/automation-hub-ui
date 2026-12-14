import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { useApp } from '../../components/AppContext';
import { HubEnvironmentCard } from '../../api/systemApi';
import { LAST_LMS_ORDER_KEY, InspectorSnapshot, orderInspectorPath, runHacInspector } from '../sap-utilities/files/hacFileApi';
import { OrderTesterLinks } from '../order-operations/OrderTesterLinks';
import { useCommerceSession } from './CommerceSessionBar';
import { CommerceFrame, ShopperModeToggle } from './CommerceFrame';
import { MiddlewareCancelForm } from '../order-operations/cancellation/MiddlewareCancelForm';
import {
    CagOffer,
    LAST_ORDER_KEY,
    ProductHit,
    asCart,
    asEntries,
    asProducts,
    canCancelOrder,
    collectOffers,
    commerceAddEntry,
    commerceCancelOrder,
    commerceGetCart,
    commerceOrder,
    commerceSearch,
    defaultCheckoutType,
    ensureCommerceCart,
    isCiamLoggedIn,
    loadShopperMode,
    parseCommerceError,
    priceValue,
    resolveOffer
} from './commerceApi';
import {
    BooksTally,
    n,
    sgd,
    tallyBooks,
    tallyReturnRequest,
    tallySnapshotOrder
} from './bcrsTally';

function Mark({ ok, pending, label }: { ok: boolean; pending?: boolean; label?: string }) {
    if (pending) {
        return (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-950">
                Pending
            </span>
        );
    }
    return ok ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
            <CheckCircle2 className="w-3 h-3" />
            {label || 'Tallied'}
        </span>
    ) : (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
            <XCircle className="w-3 h-3" />
            Not tallied
        </span>
    );
}

function BooksCard({ title, tally }: { title: string; tally: BooksTally }) {
    return (
        <div className={`rounded-lg border px-3 py-3 space-y-2 ${tally.ok && tally.bcrsPresent ? 'border-emerald-200 bg-emerald-50' : 'border-rose-200 bg-rose-50'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold">{title}</p>
                <div className="flex flex-wrap gap-1.5">
                    {tally.bcrsPresent ? (
                        <span className="inline-flex items-center rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                            BCRS {sgd(tally.bcrs)}
                        </span>
                    ) : (
                        <span className="inline-flex items-center rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            BCRS missing
                        </span>
                    )}
                    <Mark ok={tally.ok} />
                </div>
            </div>
            <div className="rounded-md border bg-white px-3 py-2 space-y-0.5 text-xs">
                <Row label="+ Product" value={tally.product} />
                {tally.discounts > 0.009 ? <Row label="− Discounts" value={tally.discounts} negative /> : null}
                <Row label="+ BCRS" value={tally.bcrs} />
                {tally.cr > 0.009 ? <Row label="− CR" value={tally.cr} negative /> : null}
                {tally.evs > 0.009 ? <Row label="− EVS" value={tally.evs} negative /> : null}
                {tally.delivery > 0.009 ? <Row label="+ Delivery" value={tally.delivery} /> : null}
                {tally.tax > 0.009 ? <Row label="+ Tax" value={tally.tax} /> : null}
                <div className="flex justify-between gap-3 border-t pt-1 font-bold">
                    <span>Expected 2C2P</span>
                    <span className="font-mono">{sgd(tally.expected)}</span>
                </div>
                <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Hybris payable</span>
                    <span className="font-mono">{sgd(tally.actual)}</span>
                </div>
                {!tally.ok ? (
                    <div className="flex justify-between gap-3 text-rose-800 font-semibold">
                        <span>Gap</span>
                        <span className="font-mono">{sgd(Math.abs(tally.gap))}</span>
                    </div>
                ) : null}
            </div>
            {tally.issues.length > 0 ? (
                <ul className="list-disc pl-4 text-[11px] space-y-0.5">
                    {tally.issues.map(issue => <li key={issue}>{issue}</li>)}
                </ul>
            ) : (
                <p className="text-[11px] text-muted-foreground">
                    Product − discounts + BCRS − CR − EVS matches Hybris payable.
                </p>
            )}
        </div>
    );
}

function Row({ label, value, negative }: { label: string; value: number; negative?: boolean }) {
    return (
        <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">{label}</span>
            <span className="font-mono">{negative ? `−${sgd(value)}` : sgd(value)}</span>
        </div>
    );
}

function occBooks(source: Record<string, unknown> | null, label: string, requireBcrs: boolean): BooksTally | null {
    if (!source) {
        return null;
    }
    return tallyBooks({
        product: priceValue(source.subTotal) || priceValue(source.totalPrice),
        discounts: priceValue(source.totalDiscounts) || priceValue(source.productDiscount) || priceValue(source.orderDiscounts),
        bcrs: priceValue(source.totalBcrsAmount),
        cr: priceValue(source.appliedCRValue) || priceValue(source.redeemedCR),
        evs: priceValue(source.appliedSkyTraxVoucherValue),
        delivery: priceValue(source.deliveryCost),
        tax: priceValue(source.totalTax),
        actual: priceValue(source.totalPriceWithTax) || priceValue(source.netTotal) || priceValue(source.totalPrice),
        requireBcrs,
        label
    });
}

function offerIsBcrs(offer?: CagOffer, product?: ProductHit | null): boolean {
    return Boolean(offer?.eligibleForBcrs || product?.eligibleForBcrs || priceValue(offer?.bcrsDepositAmount) > 0.009);
}

export const BcrsTallyLab: React.FC = () => {
    const hook = useCommerceSession();
    const { session, setSession } = hook;
    const { activeEnv } = useApp();
    const env = activeEnv?.id || 'local';
    const hacFromEnv = (activeEnv as HubEnvironmentCard | null)?.hac_url || '';
    const loggedIn = isCiamLoggedIn(session);
    const [mode, setMode] = useState(loadShopperMode);
    const [sku, setSku] = useState('');
    const [qty, setQty] = useState(1);
    const [hits, setHits] = useState<ProductHit[]>([]);
    const [cart, setCart] = useState<Record<string, unknown> | null>(null);
    const [orderCode, setOrderCode] = useState(
        typeof sessionStorage !== 'undefined'
            ? (sessionStorage.getItem(LAST_ORDER_KEY) || sessionStorage.getItem(LAST_LMS_ORDER_KEY) || '')
            : ''
    );
    const [order, setOrder] = useState<Record<string, unknown> | null>(null);
    const [snapshot, setSnapshot] = useState<InspectorSnapshot | null>(null);
    const [busy, setBusy] = useState('');
    const checkoutType = defaultCheckoutType(mode);

    const cartTally = occBooks(cart, 'Cart', true);
    const occOrderTally = occBooks(order, 'OCC order', true);
    const hacOrderTally = snapshot ? tallySnapshotOrder(snapshot) : null;
    const returns = snapshot?.returns || [];

    const refreshCart = async () => {
        if (!session) {
            return;
        }
        const bound = await ensureCommerceCart(session);
        if (bound.session.cartId !== session.cartId) {
            setSession(bound.session);
        }
        setCart(asCart(bound.cart));
    };

    useEffect(() => {
        if (loggedIn) {
            void refreshCart().catch(error => toast.error('Cart failed', parseCommerceError(error)));
        }
    }, [session?.token, session?.cartId]);

    const searchBcrs = async () => {
        if (!session || !sku.trim()) {
            toast.error('Enter an MP / offer / keyword');
            return;
        }
        setBusy('search');
        try {
            const search = await commerceSearch(session, sku.trim());
            const products = asProducts(search).filter(product =>
                product.eligibleForBcrs || collectOffers(product).some(offer => offerIsBcrs(offer, product)));
            setHits(products.slice(0, 8));
            if (products.length === 0) {
                toast.error('No BCRS product in this search', 'Try a known BCRS MP or offer_ code.');
            }
        } catch (error) {
            toast.error('Search failed', parseCommerceError(error));
        } finally {
            setBusy('');
        }
    };

    const addBcrs = async (raw = sku) => {
        if (!session || !raw.trim()) {
            toast.error('CIAM login and a BCRS MP / offer are required');
            return;
        }
        setBusy('add');
        try {
            const resolved = await resolveOffer(session, raw.trim());
            const offer = resolved.offers[0];
            if (!offerIsBcrs(offer, resolved.product)) {
                toast.error('Not a BCRS SKU', `${resolved.offerCode} has no eligibleForBcrs / deposit.`);
                return;
            }
            await commerceAddEntry(session, resolved.offerCode, Math.max(1, qty), checkoutType);
            const loaded = asCart(await commerceGetCart(session));
            setCart(loaded);
            toast.success('Added BCRS line', `${resolved.offerCode} × ${qty}`);
        } catch (error) {
            toast.error('Add failed', parseCommerceError(error));
        } finally {
            setBusy('');
        }
    };

    const inspect = async (code = orderCode) => {
        const orderId = code.trim();
        if (!orderId) {
            toast.error('Order code required');
            return;
        }
        setBusy('inspect');
        sessionStorage.setItem(LAST_ORDER_KEY, orderId);
        sessionStorage.setItem(LAST_LMS_ORDER_KEY, orderId);
        try {
            const jobs: Array<Promise<void>> = [];
            if (session && loggedIn) {
                jobs.push((async () => {
                    setOrder(await commerceOrder(session, orderId, 'FULL'));
                })());
            }
            jobs.push((async () => {
                const result = await runHacInspector({ env, hacUrl: hacFromEnv || undefined, orderCode: orderId, headless: true });
                if (result.ok && result.snapshot?.code) {
                    setSnapshot(result.snapshot);
                } else {
                    setSnapshot(null);
                    throw new Error(result.error || result.snapshot?.error || 'HAC inspect failed');
                }
            })());
            await Promise.all(jobs);
            toast.success('Inspected', orderId);
        } catch (error) {
            toast.error('Inspect failed', parseCommerceError(error));
        } finally {
            setBusy('');
        }
    };

    const storefrontCancel = async () => {
        if (!session || !order) {
            return;
        }
        const code = String(order.code || orderCode);
        setBusy('cancel');
        try {
            await commerceCancelOrder(session, code, 'REFUND_101');
            toast.success('Storefront cancel requested', code);
            window.setTimeout(() => void inspect(code), 2500);
        } catch (error) {
            toast.error('Cancel failed', parseCommerceError(error));
            setBusy('');
        }
    };

    const entries = asEntries(cart);
    const bcrsLines = entries.filter(entry =>
        entry.bcrsEntry || priceValue(entry.bcrsAmount) > 0.009 || entry.product?.eligibleForBcrs);

    return (
        <CommerceFrame
            hook={hook}
            title="BCRS tally"
            subtitle="Add a BCRS SKU, place the order, cancel, then check whether cart / order / return amounts tally. Formula: product − discounts + BCRS − CR − EVS."
        >
            <div className="space-y-4">
                <p className="text-xs text-muted-foreground">
                    Playwright cart-only auto: <Link className="text-primary font-semibold" to="/automation/suites">C1-CART-01</Link>
                    {' '}(qty + place). This page is the amount check through return.
                </p>

                <section className="border rounded-xl bg-card p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold">1. Cart — is BCRS populated?</h3>
                        <ShopperModeToggle value={mode} onChange={next => { if (next !== 'shopTogether') setMode(next); }} />
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <input
                            value={sku}
                            onChange={event => setSku(event.target.value)}
                            placeholder="BCRS MP / offer_ / keyword"
                            className="flex-1 min-w-[180px] p-2 text-xs border rounded-lg"
                        />
                        <input
                            type="number"
                            min={1}
                            value={qty}
                            onChange={event => setQty(Number(event.target.value) || 1)}
                            className="w-16 p-2 text-xs border rounded-lg"
                        />
                        <button type="button" disabled={Boolean(busy) || !loggedIn} onClick={() => void searchBcrs()} className="px-3 py-2 border text-xs font-semibold rounded-lg disabled:opacity-50">
                            Find BCRS
                        </button>
                        <button type="button" disabled={Boolean(busy) || !loggedIn} onClick={() => void addBcrs()} className="px-3 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg disabled:opacity-50">
                            {busy === 'add' ? 'Adding…' : `Add × ${qty}`}
                        </button>
                        <button type="button" disabled={Boolean(busy) || !loggedIn} onClick={() => void refreshCart()} className="px-3 py-2 border text-xs font-semibold rounded-lg disabled:opacity-50">
                            <RefreshCw className="w-3.5 h-3.5 inline mr-1" />
                            Reload cart
                        </button>
                    </div>
                    {hits.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                            {hits.map(product => (
                                <button
                                    key={product.code}
                                    type="button"
                                    onClick={() => {
                                        setSku(product.code);
                                        void addBcrs(product.code);
                                    }}
                                    className="px-2 py-1 border rounded-md text-[11px]"
                                >
                                    {product.name || product.code}
                                </button>
                            ))}
                        </div>
                    ) : null}
                    {bcrsLines.length > 0 ? (
                        <p className="text-[11px]">
                            BCRS lines: {bcrsLines.map(entry => `${entry.product?.code || entry.offerId || 'line'} ${sgd(priceValue(entry.bcrsAmount))}`).join(' · ')}
                            {' · '}collection {checkoutType}
                        </p>
                    ) : (
                        <p className="text-[11px] text-muted-foreground">No BCRS line on the cart yet.</p>
                    )}
                    {cartTally ? <BooksCard title="Cart OCC tally" tally={cartTally} /> : null}
                </section>

                <section className="border rounded-xl bg-card p-4 space-y-3">
                    <h3 className="text-sm font-bold">2. Place order</h3>
                    <p className="text-[11px] text-muted-foreground">
                        Payment stays on Checkout 3 / Place Order (2C2P). After the order exists, paste the code in step 3.
                    </p>
                    <div className="flex flex-wrap gap-2">
                        <Link to="/commerce/checkout/1" className="px-3 py-2 border text-xs font-semibold rounded-lg">Checkout 1 → 3</Link>
                        <Link to="/placeOrder/place" className="px-3 py-2 border text-xs font-semibold rounded-lg">Place Order</Link>
                    </div>
                </section>

                <section className="border rounded-xl bg-card p-4 space-y-3">
                    <h3 className="text-sm font-bold">3. Order — HAC vs OCC</h3>
                    <div className="flex flex-wrap gap-2">
                        <input
                            value={orderCode}
                            onChange={event => setOrderCode(event.target.value)}
                            placeholder="Order code"
                            className="flex-1 min-w-[180px] p-2 text-xs border rounded-lg font-mono"
                        />
                        <button type="button" disabled={Boolean(busy) || !orderCode.trim()} onClick={() => void inspect()} className="px-3 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg disabled:opacity-50">
                            {busy === 'inspect' ? 'Inspecting…' : 'Inspect order'}
                        </button>
                    </div>
                    {orderCode.trim() ? <OrderTesterLinks orderCode={orderCode.trim()} compact /> : null}
                    {occOrderTally ? <BooksCard title="OCC order tally" tally={occOrderTally} /> : null}
                    {hacOrderTally ? <BooksCard title="HAC order tally" tally={hacOrderTally} /> : null}
                </section>

                <section className="border rounded-xl bg-card p-4 space-y-3">
                    <h3 className="text-sm font-bold">4. Return — entry amounts</h3>
                    <p className="text-[11px] text-muted-foreground">
                        OPEN orders: storefront cancel. After ship / CS-style: middleware. Then Inspect again.
                    </p>
                    {order && canCancelOrder(order) ? (
                        <button type="button" disabled={Boolean(busy)} onClick={() => void storefrontCancel()} className="px-3 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg disabled:opacity-50">
                            {busy === 'cancel' ? 'Cancelling…' : 'Storefront cancel then inspect'}
                        </button>
                    ) : (
                        <p className="text-[11px] text-muted-foreground">Storefront cancel is off for this order (use MW below).</p>
                    )}
                    {order ? <MiddlewareCancelForm env={env} order={order} onDone={() => void inspect()} /> : (
                        <p className="text-[11px] text-muted-foreground">Inspect the order first so MW cancel can load consignments.</p>
                    )}
                    {returns.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No return request on HAC yet. Wait for the process, then inspect again.</p>
                    ) : returns.map((request, index) => {
                        const tally = tallyReturnRequest(request);
                        return (
                            <div key={request.code || index} className={`rounded-lg border px-3 py-3 space-y-2 ${tally.ok ? 'border-emerald-200 bg-emerald-50' : 'border-rose-200 bg-rose-50'}`}>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-sm font-bold">Return {request.code || index + 1} · {request.status || '—'}</p>
                                    <Mark ok={tally.ok} pending={tally.pending} />
                                </div>
                                <div className="overflow-auto rounded-md border bg-white">
                                    <table className="w-full text-[11px]">
                                        <thead className="bg-muted/50 text-[10px] uppercase text-muted-foreground">
                                            <tr>
                                                <th className="text-left px-2 py-1.5">Bucket</th>
                                                <th className="text-right px-2 py-1.5">Entries</th>
                                                <th className="text-right px-2 py-1.5">Header</th>
                                                <th className="text-left px-2 py-1.5">Result</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {tally.buckets.filter(bucket =>
                                                bucket.label === 'Expected 2C2P' || bucket.lines > 0.009 || n(bucket.header) > 0.009 || !bucket.ok
                                            ).map(bucket => (
                                                <tr key={bucket.label} className="border-t">
                                                    <td className="px-2 py-1.5 font-semibold">{bucket.label}</td>
                                                    <td className="px-2 py-1.5 text-right font-mono">{sgd(bucket.lines)}</td>
                                                    <td className="px-2 py-1.5 text-right font-mono">{sgd(bucket.header)}</td>
                                                    <td className="px-2 py-1.5">{bucket.ok ? 'Tallied' : `Not tallied${bucket.note ? ` · ${bucket.note}` : ''}`}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                                {tally.entries.map((entry, row) => (
                                    <p key={row} className="text-[11px]">
                                        Line {row + 1}: expected {sgd(entry.expected)} vs paid {sgd(entry.paid)}
                                        {entry.ok ? ' · tallied' : ` · gap ${sgd(Math.abs(entry.gap))}`}
                                        {entry.issues.length ? ` — ${entry.issues.join('; ')}` : ''}
                                    </p>
                                ))}
                                <Link className="text-[11px] font-semibold text-primary" to={orderInspectorPath(orderCode, true)}>
                                    Open full inspector
                                </Link>
                            </div>
                        );
                    })}
                </section>
            </div>
        </CommerceFrame>
    );
};
