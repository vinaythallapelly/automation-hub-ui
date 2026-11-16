import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from '../../components/ui/Toast';
import { useCommerceSession } from './CommerceSessionBar';
import { CommerceFrame } from './CommerceFrame';
import {
    COMMERCE_CHECKOUT_KEY,
    asCart,
    cartCheckoutTypes,
    checkoutBlockedMessage,
    checkoutCollectionGaps,
    commerceGetCart,
    commerceHomeDelivery,
    commerceSaveCollection,
    commerceSaveDelivery,
    commerceSaveFlight,
    needsArrival,
    needsDeparture,
    needsFlight,
    needsHomeDelivery,
    needsLandside,
    parseCommerceError
} from '../../api/commerceApi';
import { HUB_LANG_CHANGED_EVENT } from '../../lib/hubEnv';
import { CartOrderSummary } from './CartOrderSummary';

type SavedDraft = {
    flightNumber?: string;
    flightType?: string;
    scheduledTime?: string;
    flightDate?: string;
    arrival?: { flightNumber?: string; scheduledTime?: string; flightConfirmed?: boolean; flightDate?: string };
    departure?: { flightNumber?: string; scheduledTime?: string; flightConfirmed?: boolean; flightDate?: string };
    delivery?: {
        addressId?: string;
        shippingOptions?: unknown;
        firstName?: string;
        lastName?: string;
        line1?: string;
        postalCode?: string;
        phone?: string;
    };
    firstName?: string;
    lastName?: string;
    line1?: string;
    postalCode?: string;
    phone?: string;
    landside?: { code?: string; collectionDate?: string; collectionSlot?: string; contactNumber?: string };
    landsideCode?: string;
    collectionDate?: string;
    collectionSlot?: string;
    contactNumber?: string;
};

export const CommerceCheckout2: React.FC = () => {
    const hook = useCommerceSession();
    const { session } = hook;
    const navigate = useNavigate();
    const [types, setTypes] = useState<string[]>([]);
    const [cart, setCart] = useState<Record<string, unknown> | null>(null);
    const [busy, setBusy] = useState(false);
    const [log, setLog] = useState('Checkout 1 already saves onto OCC. Use this page only to retry a save.');
    const [langTick, setLangTick] = useState(0);

    useEffect(() => {
        const onLang = () => setLangTick(value => value + 1);
        window.addEventListener(HUB_LANG_CHANGED_EVENT, onLang);
        return () => window.removeEventListener(HUB_LANG_CHANGED_EVENT, onLang);
    }, []);

    useEffect(() => {
        if (!session) {
            return;
        }
        commerceGetCart(session)
            .then(raw => {
                const parsed = asCart(raw);
                setCart(parsed);
                setTypes(cartCheckoutTypes(parsed));
                const gaps = checkoutCollectionGaps(parsed);
                if (gaps.length) {
                    toast.warning('Complete Checkout 1', checkoutBlockedMessage(gaps));
                    navigate('/commerce/checkout/1', { replace: true });
                }
            })
            .catch(error => setLog(parseCommerceError(error)));
    }, [session?.token, langTick]);

    const draft = ((): SavedDraft => {
        try {
            return JSON.parse(localStorage.getItem(COMMERCE_CHECKOUT_KEY) || '{}') as SavedDraft;
        } catch {
            return {};
        }
    })();

    const collectionGaps = checkoutCollectionGaps(cart, draft);
    const canContinue = collectionGaps.length === 0;
    const blockedMessage = checkoutBlockedMessage(collectionGaps);

    const save = async () => {
        if (!session) {
            return;
        }
        if (!canContinue) {
            toast.warning('Complete Checkout 1', blockedMessage);
            navigate('/commerce/checkout/1', { replace: true });
            return;
        }
        setBusy(true);
        try {
            if (needsDeparture(types) && draft.departure?.flightNumber) {
                await commerceSaveFlight(session, 'DEPARTURE', draft.departure.flightNumber, draft.departure.scheduledTime || '', draft.departure.flightDate);
                setLog(prev => `${prev}\nSaved DEPARTURE ${draft.departure?.flightNumber}`);
            }
            if (needsArrival(types) && draft.arrival?.flightNumber) {
                await commerceSaveFlight(session, 'ARRIVAL', draft.arrival.flightNumber, draft.arrival.scheduledTime || '', draft.arrival.flightDate);
                setLog(prev => `${prev}\nSaved ARRIVAL ${draft.arrival?.flightNumber}`);
            }
            if (needsFlight(types) && !draft.departure?.flightNumber && !draft.arrival?.flightNumber && draft.flightNumber) {
                await commerceSaveFlight(session, draft.flightType || 'DEPARTURE', draft.flightNumber, draft.scheduledTime || `${draft.flightDate}T00:00:00`, draft.flightDate);
                setLog(prev => `${prev}\nSaved flight ${draft.flightNumber}`);
            }
            if (needsHomeDelivery(types)) {
                if (draft.delivery?.addressId && draft.delivery.shippingOptions) {
                    await commerceSaveDelivery(session, {
                        addressId: draft.delivery.addressId,
                        firstName: draft.delivery.firstName,
                        lastName: draft.delivery.lastName,
                        line1: draft.delivery.line1,
                        postalCode: draft.delivery.postalCode,
                        phone: draft.delivery.phone,
                        town: draft.delivery.town,
                        shippingOptions: draft.delivery.shippingOptions
                    });
                } else {
                    await commerceHomeDelivery(session, {
                        firstName: draft.delivery?.firstName || draft.firstName,
                        lastName: draft.delivery?.lastName || draft.lastName,
                        line1: draft.delivery?.line1 || draft.line1,
                        postalCode: draft.delivery?.postalCode || draft.postalCode,
                        phone: draft.delivery?.phone || draft.phone
                    });
                }
                setLog(prev => `${prev}\nSaved SG home delivery`);
            }
            if (needsLandside(types)) {
                const landside = draft.landside || {};
                await commerceSaveCollection(session, {
                    code: landside.code || draft.landsideCode,
                    collectionDate: `${String(landside.collectionDate || draft.collectionDate || '').slice(0, 10)}T00:00:00`,
                    collectionSlot: landside.collectionSlot || draft.collectionSlot,
                    contactNumber: landside.contactNumber || draft.contactNumber
                });
                setLog(prev => `${prev}\nSaved landside collection`);
            }
            toast.success('Checkout 2 saved', 'Continue to payment');
            navigate('/commerce/checkout/3');
        } catch (error) {
            toast.error('Save failed', parseCommerceError(error));
            setLog(prev => `${prev}\nERROR ${parseCommerceError(error)}`);
        } finally {
            setBusy(false);
        }
    };

    return (
        <CommerceFrame
            hook={hook}
            title="Checkout 2"
            subtitle="Retry save of flight / delivery / landside from Checkout 1, then payment."
            requireLogin={false}
            allowNext={canContinue}
            nextBlockedReason={blockedMessage}
        >
            <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-4 items-start">
            <div className="border rounded-xl bg-card p-5 space-y-3">
                <p className="text-xs font-mono">channels={types.join(', ') || 'none yet'}</p>
                <pre className="text-[10px] bg-muted p-3 rounded-lg overflow-auto max-h-40">{JSON.stringify(draft, null, 2)}</pre>
                <button disabled={busy} onClick={() => void save()} className="px-3 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg disabled:opacity-50">
                    Save checkout details
                </button>
                <pre className="text-[10px] whitespace-pre-wrap text-muted-foreground">{log}</pre>
                {canContinue ? (
                    <Link to="/commerce/checkout/3" className="inline-flex px-3 py-2 border text-xs font-semibold rounded-lg">
                        Continue to Checkout 3 (payment)
                    </Link>
                ) : (
                    <button
                        type="button"
                        onClick={() => {
                            toast.warning('Complete Checkout 1', blockedMessage);
                            navigate('/commerce/checkout/1', { replace: true });
                        }}
                        className="inline-flex px-3 py-2 border text-xs font-semibold rounded-lg opacity-40"
                    >
                        Continue to Checkout 3 (payment)
                    </button>
                )}
            </div>
            <CartOrderSummary
                cart={cart}
                session={session}
                busy={busy}
                allowPromo
                onCart={setCart}
            />
            </div>
        </CommerceFrame>
    );
};
