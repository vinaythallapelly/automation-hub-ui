import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from '../../components/ui/Toast';
import { useCommerceSession } from './CommerceSessionBar';
import { CommerceFrame } from './CommerceFrame';
import { OrderDetailsBody } from './CommerceOrderView';
import { LAST_ORDER_KEY, commerceOrder, parseCommerceError } from '../../api/commerceApi';
import { OrderTesterLinks } from '../../components/OrderTesterLinks';

export const CommerceOrderConfirmation: React.FC = () => {
    const hook = useCommerceSession();
    const { session } = hook;
    const { orderCode } = useParams();
    const code = orderCode || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(LAST_ORDER_KEY) : '') || '';
    const [order, setOrder] = useState<Record<string, unknown> | null>(null);

    useEffect(() => {
        if (!session || !code) {
            return;
        }
        commerceOrder(session, code)
            .then(setOrder)
            .catch(error => toast.error('Order confirmation failed', parseCommerceError(error)));
    }, [session?.token, code]);

    return (
        <CommerceFrame hook={hook} title="Order confirmation" subtitle="Payment complete. This is the confirmation page before My Orders.">
            {!code ? (
                <p className="text-xs text-muted-foreground">No order to confirm. <Link to="/orders" className="text-primary">Go to My Orders</Link></p>
            ) : !order ? (
                <p className="text-xs text-muted-foreground">Loading confirmation for {code}…</p>
            ) : (
                <div className="space-y-4 max-w-3xl">
                    <OrderDetailsBody order={order} confirm />
                    <div className="flex flex-wrap gap-2">
                        <Link to={`/orders/${code}`} className="px-3 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg">
                            View order details
                        </Link>
                        <Link to="/commerce/order-process" className="px-3 py-2 border text-xs font-semibold rounded-lg">
                            Order process (Mirakl webhook)
                        </Link>
                        <Link to="/orders" className="px-3 py-2 border text-xs font-semibold rounded-lg">
                            View my orders
                        </Link>
                    </div>
                    <OrderTesterLinks orderCode={code} />
                </div>
            )}
        </CommerceFrame>
    );
};
