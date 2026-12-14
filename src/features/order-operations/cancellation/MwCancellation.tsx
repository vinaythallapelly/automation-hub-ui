import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Ban, Play, RefreshCw } from 'lucide-react';
import { toast } from '../../../components/ui/Toast';
import { useApp } from '../../../components/AppContext';
import { HubEnvironmentCard } from '../../../api/systemApi';
import { LAST_LMS_ORDER_KEY, runHacInspector } from '../../sap-utilities/files/hacFileApi';
import {
    CommerceSession,
    LAST_ORDER_KEY,
    commerceOrder,
    isCiamLoggedIn,
    orderFromInspectorSnapshot,
    parseCommerceError
} from '../../commerce/commerceApi';
import { COMMERCE_SESSION_KEY } from '../../../lib/hubEnv';
import { MiddlewareCancelForm } from './MiddlewareCancelForm';
import { OrderTesterLinks } from '../OrderTesterLinks';

function parseError(error: unknown): string {
    if (!(error instanceof Error)) {
        return 'Request failed';
    }
    const text = error.message.trim();
    try {
        const json = JSON.parse(text) as { error?: string };
        if (json.error) {
            return json.error;
        }
    } catch {
        /* keep */
    }
    return text;
}

function readStoredSession(): CommerceSession | null {
    try {
        const raw = localStorage.getItem(COMMERCE_SESSION_KEY);
        return raw ? JSON.parse(raw) as CommerceSession : null;
    } catch {
        return null;
    }
}

export const MwCancellation: React.FC = () => {
    const { activeEnv } = useApp();
    const env = activeEnv?.id || 'local';
    const hacFromEnv = (activeEnv as HubEnvironmentCard | null)?.hac_url || '';
    const [searchParams] = useSearchParams();
    const queryOrder = (searchParams.get('order') || '').trim();

    const [orderCode, setOrderCode] = useState(
        queryOrder
        || (typeof sessionStorage !== 'undefined' ? (sessionStorage.getItem(LAST_ORDER_KEY) || sessionStorage.getItem(LAST_LMS_ORDER_KEY) || '') : '')
    );
    const [hacUrl, setHacUrl] = useState('');
    const [busy, setBusy] = useState(false);
    const [source, setSource] = useState('');
    const [order, setOrder] = useState<Record<string, unknown> | null>(null);
    const autoRan = useRef(false);

    useEffect(() => {
        setHacUrl(hacFromEnv);
    }, [hacFromEnv]);

    useEffect(() => {
        if (queryOrder) {
            setOrderCode(queryOrder);
        }
    }, [queryOrder]);

    const load = async (code = orderCode) => {
        const trimmed = code.trim();
        if (!trimmed) {
            toast.error('ORDER_CODE required');
            return;
        }
        setBusy(true);
        setOrder(null);
        setSource('');
        try {
            sessionStorage.setItem(LAST_ORDER_KEY, trimmed);
            sessionStorage.setItem(LAST_LMS_ORDER_KEY, trimmed);
            const stored = readStoredSession();
            if (stored && stored.env === env && isCiamLoggedIn(stored)) {
                try {
                    const occ = await commerceOrder(stored, trimmed);
                    setOrder(occ);
                    setSource('OCC (logged-in shopper — used only to read consignments)');
                    toast.success('Order loaded', trimmed);
                    return;
                } catch {
                    /* MW cancel does not need CIAM; fall through to HAC */
                }
            }
            const result = await runHacInspector({
                env,
                hacUrl: hacUrl.trim() || undefined,
                orderCode: trimmed,
                headless: true
            });
            const mapped = orderFromInspectorSnapshot(result.snapshot);
            if (!result.ok || !mapped) {
                throw new Error(result.error || 'HAC did not return consignments for this order.');
            }
            setOrder(mapped);
            setSource('HAC inspector (trusted client — no shopper login)');
            toast.success('Order loaded', `${trimmed} · ${(result.snapshot?.consignments || []).length} consignment(s)`);
        } catch (error) {
            toast.error('Load failed', parseError(error) || parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    useEffect(() => {
        if (autoRan.current) {
            return;
        }
        if (searchParams.get('auto') !== '1') {
            return;
        }
        const code = (queryOrder || orderCode).trim();
        if (!code) {
            return;
        }
        autoRan.current = true;
        void load(code);
    }, [queryOrder, orderCode, searchParams]);

    return (
        <div className="space-y-4">
            <div>
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                    <Ban className="w-5 h-5 text-primary" />
                    MW cancellation
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                    Middleware full / partial cancel for the header env ({activeEnv?.name || env}). Uses the OCC trusted
                    client — no CIAM login. Paste an order number, Load, then submit the same Fluent envelope as Order Details.
                </p>
            </div>

            <div className="grid lg:grid-cols-[340px_minmax(0,1fr)] gap-4 items-start">
                <section className="border rounded-xl bg-card p-4 space-y-3">
                    <label className="block space-y-1">
                        <span className="text-[10px] font-bold uppercase text-muted-foreground">ORDER_CODE</span>
                        <input
                            value={orderCode}
                            onChange={e => setOrderCode(e.target.value)}
                            onKeyDown={e => {
                                if (e.key === 'Enter') {
                                    void load();
                                }
                            }}
                            placeholder="C2609222004"
                            className="w-full p-2 text-xs border rounded-lg font-mono"
                        />
                    </label>
                    <label className="block space-y-1">
                        <span className="text-[10px] font-bold uppercase text-muted-foreground">HAC URL</span>
                        <input value={hacUrl} onChange={e => setHacUrl(e.target.value)} className="w-full p-2 text-xs border rounded-lg font-mono" />
                    </label>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => void load()}
                        className="px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                    >
                        {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                        Load order
                    </button>
                    {order && (
                        <div className="space-y-2 pt-1">
                            <p className="text-[11px] text-muted-foreground">{source}</p>
                            <p className="text-xs font-mono">
                                {String(order.code)} · {String(order.status || '')}
                            </p>
                            <OrderTesterLinks orderCode={String(order.code || '')} compact />
                        </div>
                    )}
                </section>

                <section className="border rounded-xl bg-card p-4">
                    {!order ? (
                        <p className="text-xs text-muted-foreground">Load an order to choose full or partial MW cancellation.</p>
                    ) : (
                        <>
                            <h3 className="text-sm font-bold mb-3">Cancel {String(order.code)}</h3>
                            <MiddlewareCancelForm env={env} order={order} />
                        </>
                    )}
                </section>
            </div>
        </div>
    );
};
