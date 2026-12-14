import React, { useState } from 'react';
import { ShoppingBag, Play, Terminal, Plane, Home, ShieldCheck } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { CommerceSessionBar, useCommerceSession } from './CommerceSessionBar';
import {
    CHECKOUT_TYPES,
    CheckoutType,
    commerceAddEntry,
    commerceCheckOrder,
    commerceGetCart,
    commerceHomeDelivery,
    commerceOrders,
    commercePreparePayment,
    commerceSavedCards,
    isCiamLoggedIn,
    savedCardLastFour,
    type SavedCard,
    commerceSaveFlight,
    commerceSearchFlights,
    commerceValidateCart,
    money,
    parseCommerceError,
    resolveOffer
} from './commerceApi';

function plusDays(days: number) {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 10);
}

export const OrderSimulator: React.FC = () => {
    const hook = useCommerceSession();
    const { session } = hook;
    const [sku, setSku] = useState('offer_23136');
    const [checkoutType, setCheckoutType] = useState<CheckoutType>('HOMEDELIVERYNONTRAVELLER');
    const [flightNumber, setFlightNumber] = useState('SQ');
    const [flightDate, setFlightDate] = useState(() => plusDays(5));
    const [encryptedValue, setEncryptedValue] = useState('');
    const [maskedCard, setMaskedCard] = useState('');
    const [logs, setLogs] = useState<string[]>(['Postman UAT Quick: offer + checkoutType → flight/delivery → validate → 2C2P.']);
    const [orders, setOrders] = useState<Array<{ code?: string; status?: string; total?: { formattedValue?: string } }>>([]);
    const [busy, setBusy] = useState(false);
    const [saveCard, setSaveCard] = useState(true);
    const [savedCards, setSavedCards] = useState<SavedCard[]>([]);
    const [selectedSavedCardId, setSelectedSavedCardId] = useState('');
    const [storeCardUniqueID, setStoreCardUniqueID] = useState('');

    const log = (line: string) => setLogs(prev => [...prev, line]);
    const traveller = ['ARRIVAL', 'DEPARTURE', 'HOMEDELIVERYTRAVELLER'].includes(checkoutType);
    const homeDelivery = checkoutType.startsWith('HOMEDELIVERY');

    const requireSession = () => {
        if (!session?.token || session.userId === 'anonymous') {
            toast.error('CIAM required', 'Login first — same as UAT Quick for Register user.');
            return null;
        }
        return session;
    };

    const runSearchAdd = async () => {
        const current = requireSession();
        if (!current || !sku.trim()) {
            return;
        }
        setBusy(true);
        try {
            log(`[2.3] resolve ${sku} then POST entries?codes=&checkoutType=${checkoutType}`);
            const resolved = await resolveOffer(current, sku.trim());
            log(`[2.3] using offer ${resolved.offerCode} (${resolved.offers.length} offer(s))`);
            await commerceAddEntry(current, resolved.offerCode, 1, checkoutType);
            const cart = await commerceGetCart(current);
            log(`[CART] ${String(cart.code || cart.guid)} total=${money(cart.totalPrice)}`);
            toast.success('Offer added', `${resolved.offerCode} / ${checkoutType}`);
        } catch (error) {
            log(`[ERROR] ${parseCommerceError(error)}`);
            toast.error('Add offer failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const saveFlight = async () => {
        const current = requireSession();
        if (!current) {
            return;
        }
        setBusy(true);
        try {
            const type = checkoutType === 'ARRIVAL' ? 'ARRIVAL' : 'DEPARTURE';
            log(`[3.0.1] GET oag/search ${type} ${flightNumber} ${flightDate}`);
            const found = await commerceSearchFlights(current, type, flightNumber, flightDate);
            const flights = Array.isArray(found.scheduledFlights) ? found.scheduledFlights as { flightNumber?: string; scheduledDateString?: string }[] : [];
            const first = flights[0];
            if (!first?.flightNumber) {
                throw new Error(`No ${type} flights for ${flightNumber} on ${flightDate}`);
            }
            const scheduled = first.scheduledDateString || `${flightDate}T00:00:00`;
            log(`[3.0.2] saveFlight ${first.flightNumber} ${scheduled}`);
            await commerceSaveFlight(current, type, first.flightNumber, scheduled);
            toast.success('Flight saved', first.flightNumber);
        } catch (error) {
            log(`[ERROR] ${parseCommerceError(error)}`);
            toast.error('Flight failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const saveDelivery = async () => {
        const current = requireSession();
        if (!current) {
            return;
        }
        setBusy(true);
        try {
            log('[4] getDeliveryOptions → address → saveDeliveryDetails');
            const result = await commerceHomeDelivery(current);
            log(`[4] delivery saved ${JSON.stringify(result).slice(0, 180)}`);
            toast.success('Delivery saved', 'SG home delivery');
        } catch (error) {
            log(`[ERROR] ${parseCommerceError(error)}`);
            toast.error('Delivery failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const validate = async () => {
        const current = requireSession();
        if (!current) {
            return;
        }
        setBusy(true);
        try {
            log('[5.0.1] POST validateCart');
            const result = await commerceValidateCart(current);
            log(`[5] status=${String(result.status || JSON.stringify(result).slice(0, 120))}`);
            const cart = await commerceGetCart(current);
            log(`[5.0.2] cart total=${money(cart.totalPrice)}`);
            toast.success('Cart validated', String(result.status || 'ok'));
        } catch (error) {
            log(`[ERROR] ${parseCommerceError(error)}`);
            toast.error('Validate failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const loadOrders = async () => {
        const current = requireSession();
        if (!current) {
            return;
        }
        setBusy(true);
        try {
            const result = await commerceOrders(current);
            const list = Array.isArray(result.orders) ? result.orders as typeof orders : [];
            setOrders(list);
            log(`[7] ${list.length} orders for ${current.userId}`);
        } catch (error) {
            log(`[ERROR] ${parseCommerceError(error)}`);
            toast.error('Orders failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const loadSavedCards = async () => {
        const current = requireSession();
        if (!current || !isCiamLoggedIn(current)) {
            return;
        }
        setBusy(true);
        try {
            const result = await commerceSavedCards(current);
            const cards = Array.isArray(result.savedCards) ? result.savedCards : [];
            setSavedCards(cards);
            const preferred = cards.find(card => card.defaultPayment) || cards[0];
            setSelectedSavedCardId(preferred?.id || '');
            setStoreCardUniqueID(preferred?.storeCardUniqueID || '');
            log(`[CARDS] ${cards.length} saved card(s)`);
        } catch (error) {
            log(`[ERROR] ${parseCommerceError(error)}`);
            toast.error('Saved cards failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const preparePay = async () => {
        const current = requireSession();
        if (!current) {
            return;
        }
        if (!encryptedValue.trim()) {
            toast.error('2C2P encrypt required', 'Paste encryptedValue from My2c2p JS. Clear PAN is rejected.');
            return;
        }
        setBusy(true);
        try {
            const selected = savedCards.find(card => card.id === selectedSavedCardId);
            const savedToken = (selected?.storeCardUniqueID || storeCardUniqueID).trim();
            const result = await commercePreparePayment(current, {
                encryptedValue: encryptedValue.trim(),
                maskedCardNumber: maskedCard,
                paymentType: 'creditcard',
                storeCard: savedToken ? 'N' : (saveCard ? 'Y' : 'N'),
                ...(savedToken ? { storeCardUniqueID: savedToken } : {}),
                isIPP: 'N'
            });
            log(savedToken ? '[6.1.1] paying with saved card' : `[6.1.1] storeCard=${saveCard ? 'Y' : 'N'}`);
            log(`[6.1.1] respCode=${String(result.respCode || '')} data=${String(result.data || result.paymentRequest || '').toString().slice(0, 120)}`);
            if (String(result.respCode) === '1001' && typeof result.data === 'string') {
                window.open(result.data, '_blank', 'noopener');
                log('[PAY] opened 2C2P redirect (respCode 1001)');
            }
            toast.success('preparePaymentRequest', String(result.respCode || 'ok'));
        } catch (error) {
            log(`[ERROR] ${parseCommerceError(error)}`);
            toast.error('Payment prepare failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const check = async () => {
        const current = requireSession();
        if (!current) {
            return;
        }
        setBusy(true);
        try {
            const result = await commerceCheckOrder(current);
            log(`[7.0.1] ${JSON.stringify(result).slice(0, 300)}`);
        } catch (error) {
            log(`[ERROR] ${parseCommerceError(error)}`);
        } finally {
            setBusy(false);
        }
    };

    const runQuick = async () => {
        const current = requireSession();
        if (!current || !sku.trim()) {
            return;
        }
        setBusy(true);
        try {
            log('[QUICK] UAT registered-user place-order seed');
            const resolved = await resolveOffer(current, sku.trim());
            await commerceAddEntry(current, resolved.offerCode, 1, checkoutType);
            log(`[2.3] added ${resolved.offerCode}`);
            if (traveller) {
                const type = checkoutType === 'ARRIVAL' ? 'ARRIVAL' : 'DEPARTURE';
                const found = await commerceSearchFlights(current, type, flightNumber, flightDate);
                const flights = Array.isArray(found.scheduledFlights) ? found.scheduledFlights as { flightNumber?: string; scheduledDateString?: string }[] : [];
                const first = flights[0];
                if (!first?.flightNumber) {
                    throw new Error('No flight found');
                }
                await commerceSaveFlight(current, type, first.flightNumber, first.scheduledDateString || `${flightDate}T00:00:00`);
                log(`[3] saved ${first.flightNumber}`);
            }
            if (homeDelivery) {
                await commerceHomeDelivery(current);
                log('[4] SG delivery saved');
            }
            const validated = await commerceValidateCart(current);
            log(`[5] validate ${String(validated.status || 'ok')}`);
            const cart = await commerceGetCart(current);
            log(`[CART] total=${money(cart.totalPrice)}`);
            toast.success('Quick seed done', 'Continue with 2C2P encryptedValue');
        } catch (error) {
            log(`[ERROR] ${parseCommerceError(error)}`);
            toast.error('Quick place order failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                    <ShoppingBag className="w-5 h-5 text-primary" />
                    <span>Order (Postman OCC)</span>
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                    Same steps as UAT Quick for Register user: offer codes + checkoutType, then flight/delivery, validateCart, 2C2P.
                </p>
            </div>

            <CommerceSessionBar hook={hook} />

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                <div className="border rounded-xl bg-card p-5 space-y-4 shadow-sm">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2">OCC steps</span>
                    <label className="space-y-1 block">
                        <span className="text-[10px] font-bold uppercase text-muted-foreground">Offer or MP</span>
                        <input value={sku} onChange={e => setSku(e.target.value)} className="w-full p-2 text-xs border rounded-lg font-mono" placeholder="offer_23136 or mp01690661" />
                    </label>
                    <label className="space-y-1 block">
                        <span className="text-[10px] font-bold uppercase text-muted-foreground">checkoutType</span>
                        <select value={checkoutType} onChange={e => setCheckoutType(e.target.value as CheckoutType)} className="w-full p-2 text-xs border rounded-lg bg-background">
                            {CHECKOUT_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
                        </select>
                    </label>
                    <button disabled={busy} onClick={() => void runSearchAdd()} className="w-full py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 disabled:opacity-50">
                        <Play className="w-3.5 h-3.5 fill-current" /> 2.3 Add offer to cart
                    </button>
                    <button disabled={busy} onClick={() => void runQuick()} className="w-full py-2 border text-xs font-semibold rounded-lg disabled:opacity-50">
                        Quick place-order seed
                    </button>
                    {traveller && (
                        <>
                            <div className="grid grid-cols-2 gap-2">
                                <input value={flightNumber} onChange={e => setFlightNumber(e.target.value)} className="p-2 text-xs border rounded-lg font-mono" placeholder="SQ" />
                                <input type="date" value={flightDate} onChange={e => setFlightDate(e.target.value)} className="p-2 text-xs border rounded-lg" />
                            </div>
                            <button disabled={busy} onClick={() => void saveFlight()} className="w-full py-2 border text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5">
                                <Plane className="w-3.5 h-3.5" /> 3 Save flight
                            </button>
                        </>
                    )}
                    {homeDelivery && (
                        <button disabled={busy} onClick={() => void saveDelivery()} className="w-full py-2 border text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5">
                            <Home className="w-3.5 h-3.5" /> 4 Save SG delivery
                        </button>
                    )}
                    <button disabled={busy} onClick={() => void validate()} className="w-full py-2 border text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5" /> 5 Validate cart
                    </button>
                    <button disabled={busy} onClick={() => void loadOrders()} className="w-full py-2 border text-xs font-semibold rounded-lg">
                        7 Load orders
                    </button>
                    <div className="space-y-1 pt-2 border-t">
                        <span className="text-[10px] font-bold uppercase text-muted-foreground">6.1.1 2C2P encryptedValue</span>
                        <button disabled={busy} onClick={() => void loadSavedCards()} className="w-full py-2 border text-xs font-semibold rounded-lg">
                            Load saved cards
                        </button>
                        {savedCards.map(card => (
                            <label key={card.id || card.cardNumber} className="flex items-center gap-2 text-xs">
                                <input
                                    type="radio"
                                    name="orderSavedCard"
                                    checked={selectedSavedCardId === card.id}
                                    disabled={busy}
                                    onChange={() => {
                                        setSelectedSavedCardId(card.id);
                                        setStoreCardUniqueID(card.storeCardUniqueID);
                                    }}
                                />
                                {(card.cardType || 'Card')} ending {savedCardLastFour(card.cardNumber) || '••••'}
                            </label>
                        ))}
                        {savedCards.length > 0 ? (
                            <label className="flex items-center gap-2 text-xs">
                                <input
                                    type="radio"
                                    name="orderSavedCard"
                                    checked={!selectedSavedCardId}
                                    disabled={busy}
                                    onChange={() => {
                                        setSelectedSavedCardId('');
                                        setStoreCardUniqueID('');
                                    }}
                                />
                                Use a new card
                            </label>
                        ) : null}
                        {!selectedSavedCardId ? (
                            <label className="flex items-center gap-2 text-xs">
                                <input type="checkbox" checked={saveCard} disabled={busy} onChange={event => setSaveCard(event.target.checked)} />
                                Save this card for the next payment
                            </label>
                        ) : null}
                        <textarea value={encryptedValue} onChange={e => setEncryptedValue(e.target.value)} rows={3} className="w-full p-2 text-[10px] border rounded-lg font-mono" placeholder="from My2c2p onSubmitForm" />
                        <input value={maskedCard} onChange={e => setMaskedCard(e.target.value)} className="w-full p-2 text-xs border rounded-lg font-mono" placeholder="maskedCardNumber" />
                        <button disabled={busy} onClick={() => void preparePay()} className="w-full py-2 border text-xs font-semibold rounded-lg">
                            preparePaymentRequest
                        </button>
                        <button disabled={busy} onClick={() => void check()} className="w-full py-2 border text-xs font-semibold rounded-lg">
                            checkOrder
                        </button>
                    </div>
                </div>

                <div className="lg:col-span-2 space-y-4">
                    <div className="border rounded-xl bg-card p-5 shadow-sm space-y-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2">Orders</span>
                        {orders.length === 0 ? (
                            <p className="text-xs text-muted-foreground">CIAM login is required to list customer orders.</p>
                        ) : (
                            <ul className="text-xs divide-y">
                                {orders.map(order => (
                                    <li key={order.code} className="py-2 flex justify-between">
                                        <span className="font-mono font-bold">{order.code}</span>
                                        <span>{order.status} · {money(order.total)}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                    <div className="border rounded-xl bg-slate-950 p-4 font-mono text-[10px] text-slate-200 h-[280px] flex flex-col shadow-inner">
                        <div className="flex items-center gap-1 border-b border-slate-800 pb-2 mb-2 text-slate-400 uppercase">
                            <Terminal className="w-3.5 h-3.5 text-primary" /> OCC console
                        </div>
                        <div className="flex-grow overflow-y-auto whitespace-pre-wrap">
                            {logs.map((line, idx) => (
                                <div key={idx} className={line.includes('ERROR') ? 'text-rose-400' : line.includes('PAY') ? 'text-amber-400' : 'text-slate-300'}>{line}</div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};
