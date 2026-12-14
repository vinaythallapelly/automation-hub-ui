import React, { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { toast } from '../../components/ui/Toast';
import { useCommerceSession } from './CommerceSessionBar';
import { CommerceFrame } from './CommerceFrame';
import { OrderDetailsBody } from './CommerceOrderView';
import { CancelOrderPanel } from '../order-operations/cancellation/CancelOrderPanel';
import { canCancelOrder, commerceOrder, orderConsignments, parseCommerceError } from './commerceApi';
import { OrderTesterLinks } from '../order-operations/OrderTesterLinks';

export const CommerceOrderDetails: React.FC = () => {
    const hook = useCommerceSession();
    const { session } = hook;
    const { orderCode } = useParams();
    const location = useLocation();
    const code = orderCode || '';
    const from = (location.state as { from?: string } | null)?.from;
    const backPath = from === '/orders/history' ? '/orders/history' : '/orders';
    const backLabel = backPath === '/orders/history' ? 'Orders' : 'Active orders';
    const [order, setOrder] = useState<Record<string, unknown> | null>(null);

    const load = () => {
        if (!session || !code) {
            return;
        }
        commerceOrder(session, code)
            .then(setOrder)
            .catch(error => toast.error('Order details failed', parseCommerceError(error)));
    };

    useEffect(() => {
        load();
    }, [session?.token, code]);

    const canStorefront = canCancelOrder(order);
    const hasConsignments = orderConsignments(order).length > 0;
    const showCancel = Boolean(order && (canStorefront || hasConsignments));

    return (
        <CommerceFrame hook={hook} title="Order Details" subtitle={`Transaction ${code || ''}`}>
            <div className="max-w-3xl space-y-3">
                <div className="flex justify-between items-start gap-3">
                    <Link to={backPath} className="text-xs text-primary pt-1">← {backLabel}</Link>
                    {showCancel && session && order ? (
                        <CancelOrderPanel session={session} order={order} onDone={load} />
                    ) : order ? (
                        <span className="text-[10px] text-muted-foreground">Cancel not available</span>
                    ) : null}
                </div>
                {!order ? (
                    <p className="text-xs text-muted-foreground">Loading {code}…</p>
                ) : (
                    <>
                        <OrderTesterLinks orderCode={code} />
                        <OrderDetailsBody order={order} />
                    </>
                )}
            </div>
        </CommerceFrame>
    );
};
