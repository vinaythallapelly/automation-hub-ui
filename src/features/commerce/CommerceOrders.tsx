import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { toast } from '../../components/ui/Toast';
import { useCommerceSession } from './CommerceSessionBar';
import { CommerceFrame } from './CommerceFrame';
import { OrderListCard } from './CommerceOrderView';
import {
    CAG_PAYMENT_RAW_KEY,
    CAG_PAYMENT_RESPONSE_KEY,
    LAST_ORDER_KEY,
    asOrders,
    cartIdFrom,
    commerceBackEndPlaceOrder,
    commerceCheckOrder,
    commerceFrontEndValidate,
    commerceGetCart,
    commerceActiveOrders,
    commerceOrders,
    commercePaymentRelay,
    occFailed,
    occOrderCode,
    occStatus,
    parse2c2pPaymentResponse,
    parseCommerceError
} from './commerceApi';

function paymentResponseFromReturn(params: URLSearchParams): string {
    const fromQuery = params.get('paymentResponse') || params.get('response') || '';
    if (fromQuery) {
        return fromQuery;
    }
    try {
        return sessionStorage.getItem(CAG_PAYMENT_RESPONSE_KEY) || '';
    } catch {
        return '';
    }
}

function rememberOrder(code: string) {
    try {
        sessionStorage.setItem(LAST_ORDER_KEY, code);
        sessionStorage.removeItem(CAG_PAYMENT_RESPONSE_KEY);
        sessionStorage.removeItem(CAG_PAYMENT_RAW_KEY);
    } catch {
        /* ignore */
    }
}

export function PaymentCallbackRedirect() {
    const [params] = useSearchParams();
    const next = new URLSearchParams(params);
    next.set('paid', '1');
    return <Navigate to={`/orders?${next.toString()}`} replace />;
}

function isPaymentReturn(params: URLSearchParams): boolean {
    return params.get('paid') === '1'
        || Boolean(params.get('paymentResponse') || params.get('response'));
}

function goToConfirmation(code: string) {
    rememberOrder(code);
    window.location.replace(`/orders/confirmation/${code}`);
}

async function newestOrderCode(session: Parameters<typeof commerceOrders>[0], known?: string) {
    const list = asOrders(await commerceOrders(session));
    if (known && list.some(order => String(order.code) === known)) {
        return known;
    }
    return String(list[0]?.code || '');
}

export const CommerceActiveOrders: React.FC = () => <CommerceOrders kind="active" />;

export const CommerceOrderHistory: React.FC = () => <CommerceOrders kind="history" />;

export const CommerceOrders: React.FC<{ kind?: 'active' | 'history' }> = ({ kind = 'active' }) => {
    const hook = useCommerceSession();
    const { session } = hook;
    const [params] = useSearchParams();
    const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
    const [historyPage, setHistoryPage] = useState(0);
    const [hasMore, setHasMore] = useState(false);
    const requestSeq = useRef(0);
    const [occUrl, setOccUrl] = useState('');
    const [busy, setBusy] = useState(false);
    const [returning, setReturning] = useState(kind === 'active' && isPaymentReturn(params));
    const handledReturn = useRef(false);
    const listPath = kind === 'history' ? '/orders/history' : '/orders';
    const title = kind === 'history' ? 'Orders' : 'Active orders';
    const occPath = kind === 'history'
        ? 'GET /users/{userId}/orders'
        : 'GET /users/{userId}/active-orders';

    const load = async (page = 0) => {
        if (!session) {
            return [];
        }
        const request = ++requestSeq.current;
        setBusy(true);
        if (page === 0) {
            setOrders([]);
            setOccUrl('');
            setHasMore(false);
        }
        try {
            const result = kind === 'history'
                ? await commerceOrders(session, page)
                : await commerceActiveOrders(session);
            if (request !== requestSeq.current) {
                return [];
            }
            const list = asOrders(result);
            const pagination = result.pagination as { totalPages?: number; numberOfPages?: number } | undefined;
            setHasMore(kind === 'history' && page + 1 < (pagination?.totalPages ?? pagination?.numberOfPages ?? 0));
            setHistoryPage(page);
            setOccUrl(String(result.occUrl || result.occPath || ''));
            setOrders(current => page === 0 ? list : [...current, ...list.filter(order =>
                !current.some(existing => existing.code === order.code))]);
            return list;
        } finally {
            if (request === requestSeq.current) {
                setBusy(false);
            }
        }
    };

    useEffect(() => {
        if (!session?.token) {
            return;
        }
        const paid = kind === 'active' && isPaymentReturn(params);
        if (!paid) {
            setReturning(false);
            void load().catch(error => toast.error(`${title} failed`, parseCommerceError(error)));
            return;
        }
        if (handledReturn.current) {
            return;
        }
        handledReturn.current = true;
        setReturning(true);
        void (async () => {
            let code = '';
            try {
                const raw = paymentResponseFromReturn(params);
                const parsed = parse2c2pPaymentResponse(raw);
                const cart = await commerceGetCart(session);
                const cartCode = String(cart.code || cartIdFrom(cart, session.userId) || session.cartId || 'current');
                const withCart = { ...session, cartId: cartCode };
                const relay = await commercePaymentRelay(withCart, parsed.invoiceNo);
                const backend = await commerceBackEndPlaceOrder(withCart, relay);
                const backendText = JSON.stringify(backend);
                if (backendText.includes('CART_NOT_FOUND')) {
                    /* 2C2P already placed the order */
                } else if (occFailed(backend)) {
                    throw new Error(`backEndPlaceOrder ${occStatus(backend) || backendText}`);
                } else {
                    const validated = await commerceFrontEndValidate(withCart, parsed.plain);
                    if (occFailed(validated)) {
                        throw new Error(`frontEndValidate ${JSON.stringify(validated)}`);
                    }
                    const checked = await commerceCheckOrder(withCart);
                    code = occOrderCode(checked);
                    if (occFailed(checked) || !code) {
                        throw new Error(`checkOrder ${occStatus(checked) || 'FAILURE'}`);
                    }
                }
            } catch {
                /* still recover from My Orders below */
            }
            for (let attempt = 0; attempt < 6 && !code; attempt += 1) {
                try {
                    code = await newestOrderCode(session, code);
                } catch {
                    code = '';
                }
                if (!code) {
                    await new Promise(resolve => window.setTimeout(resolve, 800));
                }
            }
            if (code) {
                goToConfirmation(code);
                return;
            }
            setReturning(false);
            toast.error('Order confirmation missing', 'Payment returned but no order code yet. Showing Active orders.');
            await load().catch(error => toast.error(`${title} failed`, parseCommerceError(error)));
        })();
    }, [session?.token, session?.userId, session?.cartId, params, kind]);

    if (returning) {
        return (
            <CommerceFrame hook={hook} title="Order confirmation" subtitle="Payment complete. Redirecting to confirmation…">
                <p className="text-xs text-muted-foreground">Returning from 2C2P. Opening /orders/confirmation/…</p>
            </CommerceFrame>
        );
    }

    return (
        <CommerceFrame hook={hook} title={title} subtitle={`${occPath}. Click an order for GET /users/{userId}/orders/{code}.`} requireLogin={false}>
            <div className="space-y-3 max-w-3xl">
                <div className="flex justify-between items-center gap-3">
                    <div>
                        <h3 className="text-sm font-bold">{title}</h3>
                        {occUrl ? (
                            <p className="text-[10px] font-mono text-muted-foreground break-all">{occUrl}</p>
                        ) : null}
                    </div>
                    <button disabled={busy} onClick={() => void load()} className="text-[10px] font-bold">Refresh</button>
                </div>
                {orders.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No orders returned for this user yet.</p>
                ) : (
                    orders.map(order => (
                        <OrderListCard key={String(order.code)} order={order} listPath={listPath} />
                    ))
                )}
                {hasMore && (
                    <button type="button" disabled={busy} className="rounded-lg border px-3 py-2 text-xs font-semibold"
                        onClick={() => void load(historyPage + 1).catch(error => toast.error(`${title} failed`, parseCommerceError(error)))}>
                        {busy ? 'Loading…' : 'Load more orders'}
                    </button>
                )}
            </div>
        </CommerceFrame>
    );
};
