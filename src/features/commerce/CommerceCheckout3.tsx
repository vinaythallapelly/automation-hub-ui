import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { useCommerceSession } from './CommerceSessionBar';
import { CommerceFrame } from './CommerceFrame';
import {
    LAST_ORDER_KEY,
    asCart,
    checkoutBlockedMessage,
    checkoutCollectionGaps,
    commerceGetCart,
    commerceCartPaymentMethods,
    commercePlaceOrder,
    commercePreparePayment,
    commerceRemoveSavedCard,
    commerceSavedCards,
    isCiamLoggedIn,
    savedCardLastFour,
    type SavedCard,
    commerceRedeemSkyTraxVoucher,
    commerceValidateCart,
    isZeroPayable,
    occFailed,
    occOrderCode,
    occStatus,
    parseCommerceError,
    priceValue
} from './commerceApi';
import { CartOrderSummary, CheckoutRewards } from './CartOrderSummary';
import { HUB_LANG_CHANGED_EVENT } from '../../lib/hubEnv';

type EncryptedCard = {
    encryptedCardInfo?: string;
    maskedCardInfo?: string;
    expMonthCardInfo?: string;
    expYearCardInfo?: string;
};

declare global {
    interface Window {
        My2c2p?: {
            getEncrypted: (form: string, cb: (data: EncryptedCard, errCode: number, errDesc: string) => void) => void;
        };
    }
}

const MY2C2P_SDK = '/vendor/pgw-securepay-sdk-2.0.0.min.js';
const FORM_ID = '2c2p-payment-form';

function my2c2pApi() {
    const api = window.My2c2p;
    return api?.getEncrypted ? api : undefined;
}

function loadMy2c2p(): Promise<NonNullable<ReturnType<typeof my2c2pApi>>> {
    const ready = my2c2pApi();
    if (ready) {
        return Promise.resolve(ready);
    }
    return new Promise((resolve, reject) => {
        const started = Date.now();
        const localScript = Array.from(document.querySelectorAll('script')).find(node =>
            (node.getAttribute('src') || node.src || '').includes('/vendor/pgw-securepay-sdk-2.0.0.min.js')
        );
        if (!localScript) {
            const script = document.createElement('script');
            script.src = MY2C2P_SDK;
            script.onerror = () => reject(new Error(`Failed to load ${MY2C2P_SDK}`));
            document.head.appendChild(script);
        }
        const timer = window.setInterval(() => {
            const api = my2c2pApi();
            if (api) {
                window.clearInterval(timer);
                resolve(api);
                return;
            }
            if (Date.now() - started > 8000) {
                window.clearInterval(timer);
                reject(new Error('My2c2p SDK did not initialize. Hard-refresh Checkout 3.'));
            }
        }, 50);
    });
}

const PAYMENT_METHODS: Array<{ id: string; label: string }> = [
    { id: 'creditcard', label: 'Credit Card' },
    { id: 'PAYNOW', label: 'PayNow' },
    { id: 'GOOGLEPAY', label: 'Google Pay' },
    { id: 'CHANGIPAY', label: 'Changi Pay' },
    { id: 'ATOME', label: 'Atome (3 Monthly Payments)' },
    { id: 'GRABPAY', label: 'GrabPay / PayLater by Grab' },
    { id: 'SHOPBACK', label: 'Shopback (3 Monthly Payments)' },
    { id: 'WECHATPAY', label: 'WeChatPay' },
    { id: 'ALIPAY', label: 'AliPay' }
];

const TEST_CARDS = [
    { label: 'Visa 4111', number: '4111111111111111', cvv: '123' },
    { label: 'Master 5555', number: '5555555555554444', cvv: '123' },
    { label: 'Amex 782', number: '378282246310005', cvv: '1234' },
    { label: 'JCB 3566', number: '3566111111111113', cvv: '123' }
];

const RESPONSE_2C2P: Record<string, string> = {
    '0000': 'Successful',
    '1001': 'Redirect to 2C2P',
    '2000': 'Payment inquiry required',
    '0001': 'Transaction is pending',
    '0999': 'System error'
};

function paymentUrl(result: Record<string, unknown>): string {
    const data = result.data;
    return typeof data === 'string' && /^https?:\/\//i.test(data.trim()) ? data.trim() : '';
}

function qrSrc(result: Record<string, unknown>): string {
    const raw = String(result.qrData || '');
    if (!raw) {
        return '';
    }
    if (raw.startsWith('data:image') || raw.startsWith('http')) {
        return raw;
    }
    if (raw.startsWith('iVBOR')) {
        return `data:image/png;base64,${raw}`;
    }
    return raw;
}

function describeResp(resp: string, desc: string): string {
    const mapped = RESPONSE_2C2P[resp];
    if (mapped && desc) {
        return `${mapped} — ${desc}`;
    }
    return mapped || desc || 'unknown 2C2P response';
}

function isValidateCartSuccess(status: string): boolean {
    const value = status.trim().toUpperCase();
    return value === 'SUCCESS' || value === 'OK';
}

export const CommerceCheckout3: React.FC = () => {
    const hook = useCommerceSession();
    const { session } = hook;
    const navigate = useNavigate();
    const [paymentType, setPaymentType] = useState('creditcard');
    const [validateFirst, setValidateFirst] = useState(false);
    const [busy, setBusy] = useState(false);
    const [payPhase, setPayPhase] = useState<'idle' | 'redeeming' | 'preparing' | 'placing'>('idle');
    const [sdkReady, setSdkReady] = useState(false);
    const [cart, setCart] = useState<Record<string, unknown> | null>(null);
    const [qr, setQr] = useState('');
    const [log, setLog] = useState('If amount payable is S$0.00 this page places the order with OCC placeOrder (no 2C2P). Otherwise select a method and preparePaymentRequest.');
    const cardNumberRef = useRef<HTMLInputElement>(null);
    const cardMonthRef = useRef<HTMLInputElement>(null);
    const cardYearRef = useRef<HTMLInputElement>(null);
    const cardCvvRef = useRef<HTMLInputElement>(null);
    const holderRef = useRef<HTMLInputElement>(null);
    const [langTick, setLangTick] = useState(0);
    const [saveCard, setSaveCard] = useState(true);
    const [savedCards, setSavedCards] = useState<SavedCard[]>([]);
    const [selectedSavedCardId, setSelectedSavedCardId] = useState('');
    const [savedCardsError, setSavedCardsError] = useState('');

    const loggedIn = isCiamLoggedIn(session);
    const selectedSavedCard = savedCards.find(card => card.id === selectedSavedCardId) || null;
    const selectedSavedCardMatchesTestCard = Boolean(
        selectedSavedCard && TEST_CARDS.some(card => savedCardLastFour(card.number) === savedCardLastFour(selectedSavedCard.cardNumber))
    );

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
                const gaps = checkoutCollectionGaps(parsed);
                if (gaps.length) {
                    toast.warning('Complete Checkout 1', checkoutBlockedMessage(gaps));
                    navigate('/commerce/checkout/1', { replace: true });
                }
            })
            .catch(() => undefined);
    }, [session?.token, session?.cartId, langTick]);

    useEffect(() => {
        if (!session || !isCiamLoggedIn(session)) {
            setSavedCards([]);
            setSelectedSavedCardId('');
            return;
        }
        commerceSavedCards(session)
            .then(result => {
                const cards = Array.isArray(result.savedCards) ? result.savedCards : [];
                setSavedCards(cards);
                setSavedCardsError('');
                const preferred = cards.find(card => card.defaultPayment) || cards[0];
                setSelectedSavedCardId(preferred?.id || '');
            })
            .catch(error => {
                setSavedCards([]);
                setSelectedSavedCardId('');
                setSavedCardsError(parseCommerceError(error));
            });
    }, [session?.token, session?.userId, langTick]);

    const zeroPayable = isZeroPayable(cart);
    const paymentEligibility = useQuery({
        queryKey: ['cart-payment-methods', session?.env, session?.channel, session?.userId, session?.cartId, langTick],
        queryFn: () => commerceCartPaymentMethods(session!),
        enabled: Boolean(session?.cartId && cart && !zeroPayable),
        retry: false
    });
    const availableMethods = PAYMENT_METHODS.filter(method =>
        paymentEligibility.data?.some(item => item.code.toUpperCase() === method.id.toUpperCase()));
    const paymentAllowed = !paymentEligibility.isFetching && !paymentEligibility.isError
        && availableMethods.some(method => method.id === paymentType);

    useEffect(() => {
        if (availableMethods.length && !availableMethods.some(method => method.id === paymentType)) {
            setPaymentType(availableMethods[0].id);
        }
    }, [paymentEligibility.data, paymentType]);

    useEffect(() => {
        if (zeroPayable) {
            return;
        }
        void loadMy2c2p()
            .then(() => setSdkReady(true))
            .catch(error => {
                setSdkReady(false);
                setLog(prev => `${prev}\n${error instanceof Error ? error.message : 'My2c2p SDK failed to load'}`);
            });
    }, [zeroPayable]);

    const submitPrepare = async (payment: Record<string, unknown>) => {
        if (!session) {
            return;
        }
        const skyTrax = priceValue(cart?.appliedSkyTraxVoucherValue);
        setPayPhase(skyTrax > 0.009 ? 'redeeming' : 'preparing');
        setBusy(true);
        setQr('');
        let step: 'redeem' | 'pay' = 'pay';
        try {
            if (skyTrax > 0.009) {
                step = 'redeem';
                setLog(prev => `${prev}\nredeemSkyTraxVoucher (applied ${skyTrax.toFixed(2)})`);
                const redeemed = await commerceRedeemSkyTraxVoucher(session);
                setCart(asCart(redeemed));
                setLog(prev => `${prev}\nredeemSkyTraxVoucher ok`);
            }
            step = 'pay';
            setPayPhase('preparing');
            if (validateFirst) {
                const validated = await commerceValidateCart(session, false);
                const status = String(validated.status || '').trim();
                setLog(prev => `${prev}\nvalidateCart status=${status || JSON.stringify(validated)}`);
                if (!isValidateCartSuccess(status)) {
                    toast.error('Validate cart failed', status || 'No SUCCESS from OCC');
                    setLog(prev => `${prev}\nStopping — preparePaymentRequest not called.`);
                    return;
                }
            }
            const result = await commercePreparePayment(session, payment);
            const resp = String(result.respCode || '');
            const desc = String(result.respDesc || '');
            const url = paymentUrl(result);
            const qrData = qrSrc(result);
            setLog(prev => `${prev}\npreparePaymentRequest respCode=${resp}${desc ? ` respDesc=${desc}` : ''}${url ? `\ndata=${url}` : ''}\n${JSON.stringify(result)}`);
            if (qrData) {
                setQr(qrData);
            }
            if (resp === '1001' && url) {
                toast.success('Redirecting to 2C2P', url);
                setLog(prev => `${prev}\nRedirecting to 2C2P…`);
                window.setTimeout(() => window.location.assign(url), 400);
                return;
            }
            if (url && ['0000', '1000', '1002', '1003', '1004', '1005', '2000'].includes(resp)) {
                toast.success('Redirecting to 2C2P', `${resp} ${describeResp(resp, desc)}`);
                window.setTimeout(() => window.location.assign(url), 400);
                return;
            }
            toast.error(`preparePaymentRequest ${resp || 'failed'}`, describeResp(resp, desc));
        } catch (error) {
            const message = parseCommerceError(error);
            if (step === 'redeem') {
                toast.error('Skytrax redeem failed', message);
                setLog(prev => `${prev}\nredeemSkyTraxVoucher ERROR ${message}\nStopping — preparePaymentRequest not called.`);
            } else {
                toast.error('Payment failed', message);
                setLog(prev => `${prev}\nERROR ${message}`);
            }
        } finally {
            setBusy(false);
            setPayPhase('idle');
        }
    };

    const fillTestCard = (card: (typeof TEST_CARDS)[number]) => {
        setSelectedSavedCardId('');
        if (cardNumberRef.current) {
            cardNumberRef.current.value = card.number;
        }
        if (cardCvvRef.current) {
            cardCvvRef.current.value = card.cvv;
        }
        if (cardMonthRef.current) {
            cardMonthRef.current.value = '12';
        }
        if (cardYearRef.current) {
            cardYearRef.current.value = '2030';
        }
        if (holderRef.current && !holderRef.current.value.trim()) {
            holderRef.current.value = 'John Doe';
        }
        setPaymentType('creditcard');
    };

    const prepareSavedCardForm = (card: SavedCard): boolean => {
        const lastFour = savedCardLastFour(card.cardNumber);
        const matched = TEST_CARDS.find(testCard => savedCardLastFour(testCard.number) === lastFour);
        const typed = (cardNumberRef.current?.value || '').replace(/\s/g, '');
        if (matched) {
            if (cardNumberRef.current) {
                cardNumberRef.current.value = matched.number;
            }
            if (cardCvvRef.current && !cardCvvRef.current.value.trim()) {
                cardCvvRef.current.value = matched.cvv;
            }
        } else if (savedCardLastFour(typed) !== lastFour || typed.length < 12) {
            toast.error('Saved card needs the card number', 'Enter the card number for this saved card so My2c2p can encrypt the CVV.');
            return false;
        }
        const month = (card.expiryMonth || '').trim();
        const year = (card.expiryYear || '').trim();
        if (cardMonthRef.current && month && month !== '00' && month !== '0') {
            cardMonthRef.current.value = month.padStart(2, '0');
        }
        if (cardYearRef.current && year && year !== '0000' && year !== '00') {
            cardYearRef.current.value = year.length === 2 ? `20${year}` : year;
        }
        return true;
    };

    const payCard = () => {
        if (selectedSavedCard && !prepareSavedCardForm(selectedSavedCard)) {
            return;
        }
        const skyTrax = priceValue(cart?.appliedSkyTraxVoucherValue) > 0.009;
        setBusy(true);
        setPayPhase(skyTrax ? 'redeeming' : 'preparing');
        void loadMy2c2p()
            .then(api => {
                setSdkReady(true);
                api.getEncrypted(FORM_ID, (data, errCode, errDesc) => {
                    if (errCode !== 0 || !data?.encryptedCardInfo) {
                        setBusy(false);
                        setPayPhase('idle');
                        toast.error('My2c2p encrypt failed', `${errDesc || 'no encryptedCardInfo'} (${errCode})`);
                        setLog(prev => `${prev}\nMy2c2p ${errDesc || 'encrypt failed'} (${errCode})`);
                        return;
                    }
                    const holder = (holderRef.current?.value || 'John Doe').trim();
                    const payingSaved = Boolean(selectedSavedCard?.storeCardUniqueID);
                    setLog(prev => `${prev}\n${payingSaved ? 'Paying with saved card' : saveCard && loggedIn ? 'Saving card for the next payment' : 'Paying with a new card'}`);
                    void submitPrepare({
                        paymentType: 'creditcard',
                        encryptedValue: data.encryptedCardInfo,
                        maskedCardNumber: data.maskedCardInfo,
                        expMonthCardInfo: data.expMonthCardInfo,
                        expYearCardInfo: data.expYearCardInfo,
                        storeCard: payingSaved ? 'N' : (saveCard && loggedIn ? 'Y' : 'N'),
                        ...(payingSaved ? { storeCardUniqueID: selectedSavedCard?.storeCardUniqueID } : {}),
                        isIPP: 'N',
                        cardHolderName: holder.toLowerCase().includes('devfs') ? holder : `${holder} Devfs`
                    });
                });
            })
            .catch(error => {
                setBusy(false);
                setPayPhase('idle');
                toast.error('My2c2p SDK not loaded', error instanceof Error ? error.message : String(error));
            });
    };

    const removeSavedCard = (card: SavedCard) => {
        if (!session || !card.id) {
            return;
        }
        setBusy(true);
        commerceRemoveSavedCard(session, card.id)
            .then(result => {
                const cards = Array.isArray(result.savedCards) ? result.savedCards : [];
                setSavedCards(cards);
                setSelectedSavedCardId(current => (current === card.id ? (cards[0]?.id || '') : current));
                toast.success('Saved card removed', savedCardLastFour(card.cardNumber) || 'card');
            })
            .catch(error => toast.error('Could not remove saved card', parseCommerceError(error)))
            .finally(() => setBusy(false));
    };

    const pay = () => {
        if (!session) {
            return;
        }
        if (zeroPayable) {
            void submitZeroOrder();
            return;
        }
        if (!paymentAllowed) {
            return;
        }
        if (paymentType === 'creditcard') {
            payCard();
            return;
        }
        void submitPrepare({
            paymentType,
            storeCard: 'N',
            isIPP: 'N',
            v3n6h1l5: 'false'
        });
    };

    const submitZeroOrder = async () => {
        if (!session) {
            return;
        }
        const skyTrax = priceValue(cart?.appliedSkyTraxVoucherValue);
        setPayPhase(skyTrax > 0.009 ? 'redeeming' : 'placing');
        setBusy(true);
        let step: 'redeem' | 'place' = 'place';
        try {
            if (skyTrax > 0.009) {
                step = 'redeem';
                setLog(prev => `${prev}\nredeemSkyTraxVoucher (applied ${skyTrax.toFixed(2)})`);
                const redeemed = await commerceRedeemSkyTraxVoucher(session);
                setCart(asCart(redeemed));
                setLog(prev => `${prev}\nredeemSkyTraxVoucher ok`);
            }
            step = 'place';
            setPayPhase('placing');
            if (validateFirst) {
                const validated = await commerceValidateCart(session, false);
                const status = String(validated.status || '').trim();
                setLog(prev => `${prev}\nvalidateCart status=${status || JSON.stringify(validated)}`);
                if (!isValidateCartSuccess(status)) {
                    toast.error('Validate cart failed', status || 'No SUCCESS from OCC');
                    setLog(prev => `${prev}\nStopping — placeOrder not called.`);
                    return;
                }
            }
            setLog(prev => `${prev}\nplaceOrder OCC POST /users/{uid}/orders?cartId= (zero payable, no 2C2P)`);
            const placed = await commercePlaceOrder(session);
            setLog(prev => `${prev}\nplaceOrder ${JSON.stringify(placed)}`);
            if (occFailed(placed)) {
                toast.error('Place order failed', occStatus(placed) || JSON.stringify(placed));
                return;
            }
            const code = occOrderCode(placed);
            if (!code) {
                toast.error('Place order failed', 'OCC returned no order code');
                return;
            }
            try {
                sessionStorage.setItem(LAST_ORDER_KEY, code);
            } catch {
                /* ignore */
            }
            toast.success('Order placed', code);
            navigate(`/orders/confirmation/${code}`);
        } catch (error) {
            const message = parseCommerceError(error);
            if (step === 'redeem') {
                toast.error('Skytrax redeem failed', message);
                setLog(prev => `${prev}\nredeemSkyTraxVoucher ERROR ${message}\nStopping — placeOrder not called.`);
            } else {
                toast.error('Place order failed', message);
                setLog(prev => `${prev}\nERROR ${message}`);
            }
        } finally {
            setBusy(false);
            setPayPhase('idle');
        }
    };

    return (
        <CommerceFrame
            hook={hook}
            title="Checkout 3"
            subtitle={zeroPayable
                ? 'Amount payable is S$0.00. Place order via OCC placeOrder — 2C2P is not used.'
                : 'If Skytrax is applied, redeemSkyTraxVoucher runs before preparePaymentRequest. respCode 1001 redirects to 2C2P.'}
            requireLogin={false}
        >
            {busy ? (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/70 backdrop-blur-sm">
                    <div className="rounded-xl border bg-card px-6 py-5 shadow-xl text-center space-y-2 min-w-[260px]">
                        <RefreshCw className="w-6 h-6 animate-spin mx-auto text-primary" />
                        <p className="text-sm font-bold">
                            {payPhase === 'redeeming'
                                ? 'Redeeming Skytrax vouchers…'
                                : payPhase === 'placing'
                                    ? 'Placing order…'
                                    : 'Preparing payment…'}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                            {payPhase === 'redeeming'
                                ? 'Waiting for /redeemSkyTraxVoucher. Place order starts only after this succeeds.'
                                : payPhase === 'placing'
                                    ? 'Calling OCC placeOrder (zero payable).'
                                    : 'Calling preparePaymentRequest…'}
                        </p>
                    </div>
                </div>
            ) : null}
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
                <div className="space-y-4">
                    {session && (
                        <CheckoutRewards session={session} cart={cart} busy={busy} onCart={setCart} />
                    )}
                <div className="border rounded-xl bg-card p-5 space-y-4">
                    <div>
                        <h3 className="text-sm font-bold">{zeroPayable ? 'Review and place order' : 'Review and Payment'}</h3>
                        <p className="text-[11px] text-muted-foreground mt-1">
                            {zeroPayable
                                ? 'CR / Skytrax covers this cart. 2C2P is skipped. Place order calls OCC OrdersController.placeOrder.'
                                : 'Payment methods are loaded for this cart. Use sandbox payment details for test orders.'}
                        </p>
                    </div>
                    {!cart ? (
                        <p className="text-xs text-muted-foreground">Loading cart…</p>
                    ) : zeroPayable ? null : (
                    <div className="space-y-2">
                        {paymentEligibility.isFetching && <p className="text-xs text-muted-foreground">Checking payment methods…</p>}
                        {paymentEligibility.isError && (
                            <button type="button" className="text-xs underline" onClick={() => void paymentEligibility.refetch()}>
                                Could not load payment methods. Retry
                            </button>
                        )}
                        {paymentEligibility.isSuccess && !availableMethods.length && (
                            <p className="text-xs text-muted-foreground">This cart has no payment methods supported by the Hub.</p>
                        )}
                        {availableMethods.map(method => (
                            <label key={method.id} className="flex items-center gap-2 text-xs">
                                <input
                                    type="radio"
                                    name="paymentType"
                                    checked={paymentType === method.id}
                                    disabled={busy}
                                    onChange={() => setPaymentType(method.id)}
                                />
                                {method.label}
                            </label>
                        ))}
                    </div>
                    )}
                    <div className={`space-y-3 border rounded-lg p-3 ${!zeroPayable && paymentAllowed && paymentType === 'creditcard' ? '' : 'hidden'}`}>
                        {loggedIn ? (
                            <div className="space-y-2">
                                <p className="text-[10px] font-bold uppercase text-muted-foreground">Saved cards</p>
                                {savedCardsError ? (
                                    <p className="text-[11px] text-muted-foreground">Saved cards could not be loaded. {savedCardsError}</p>
                                ) : null}
                                {savedCards.length === 0 && !savedCardsError ? (
                                    <p className="text-[11px] text-muted-foreground">No saved card yet. Pay with a new card and keep save selected to use it next time.</p>
                                ) : null}
                                {savedCards.map(card => (
                                    <div key={card.id || card.cardNumber} className="flex items-center gap-2 text-xs">
                                        <label className="flex items-center gap-2 flex-1">
                                            <input
                                                type="radio"
                                                name="savedCard"
                                                checked={selectedSavedCardId === card.id}
                                                disabled={busy}
                                                onChange={() => setSelectedSavedCardId(card.id)}
                                            />
                                            <span>
                                                {(card.cardType || 'Card').toUpperCase()} {card.cardNumber || `•••• ${savedCardLastFour(card.cardNumber)}`}
                                                {card.expiryMonth && card.expiryYear ? ` · ${card.expiryMonth}/${card.expiryYear}` : ''}
                                                {card.defaultPayment ? ' · default' : ''}
                                            </span>
                                        </label>
                                        <button
                                            type="button"
                                            disabled={busy || !card.id}
                                            onClick={() => removeSavedCard(card)}
                                            className="px-2 py-1 border rounded-md text-primary disabled:opacity-50"
                                        >
                                            Remove
                                        </button>
                                    </div>
                                ))}
                                {savedCards.length > 0 ? (
                                    <label className="flex items-center gap-2 text-xs">
                                        <input
                                            type="radio"
                                            name="savedCard"
                                            checked={!selectedSavedCardId}
                                            disabled={busy}
                                            onChange={() => setSelectedSavedCardId('')}
                                        />
                                        Use a new card
                                    </label>
                                ) : null}
                            </div>
                        ) : null}
                        <div className="flex flex-wrap gap-2 text-[11px]">
                            {TEST_CARDS.map(card => (
                                <button
                                    key={card.label}
                                    type="button"
                                    onClick={() => fillTestCard(card)}
                                    disabled={busy}
                                    className="px-2 py-1 border rounded-md text-primary disabled:opacity-50"
                                >
                                    {card.label}
                                </button>
                            ))}
                        </div>
                        <form id={FORM_ID} action="" method="POST" className="grid grid-cols-2 gap-2" onSubmit={event => event.preventDefault()}>
                            <label className="text-[10px] font-bold uppercase text-muted-foreground col-span-2 sm:col-span-1">
                                Holder name
                                <input
                                    ref={holderRef}
                                    id="customerName"
                                    defaultValue="John Doe"
                                    maxLength={32}
                                    className="mt-1 w-full p-2 text-xs border rounded-lg font-normal normal-case"
                                />
                            </label>
                            <label className={`text-[10px] font-bold uppercase text-muted-foreground col-span-2 sm:col-span-1 ${selectedSavedCard && selectedSavedCardMatchesTestCard ? 'hidden' : ''}`}>
                                Credit Card Number
                                <input
                                    ref={cardNumberRef}
                                    id="cardNumber"
                                    data-encrypt="cardnumber"
                                    defaultValue="4111111111111111"
                                    maxLength={16}
                                    autoComplete="off"
                                    className="mt-1 w-full p-2 text-xs border rounded-lg font-normal normal-case"
                                />
                            </label>
                            <label className="text-[10px] font-bold uppercase text-muted-foreground">
                                Expiry month
                                <input
                                    ref={cardMonthRef}
                                    data-encrypt="month"
                                    defaultValue="12"
                                    maxLength={2}
                                    className="mt-1 w-full p-2 text-xs border rounded-lg font-normal normal-case"
                                />
                            </label>
                            <label className="text-[10px] font-bold uppercase text-muted-foreground">
                                Expiry year
                                <input
                                    ref={cardYearRef}
                                    data-encrypt="year"
                                    defaultValue="2030"
                                    maxLength={4}
                                    className="mt-1 w-full p-2 text-xs border rounded-lg font-normal normal-case"
                                />
                            </label>
                            <label className="text-[10px] font-bold uppercase text-muted-foreground col-span-2">
                                CVV
                                <input
                                    ref={cardCvvRef}
                                    id="cardCvv"
                                    type="password"
                                    data-encrypt="cvv"
                                    defaultValue="123"
                                    maxLength={4}
                                    autoComplete="off"
                                    className="mt-1 w-full p-2 text-xs border rounded-lg font-normal normal-case"
                                />
                            </label>
                        </form>
                        {loggedIn && !selectedSavedCard ? (
                            <label className="flex items-center gap-2 text-xs">
                                <input
                                    type="checkbox"
                                    checked={saveCard}
                                    disabled={busy}
                                    onChange={event => setSaveCard(event.target.checked)}
                                />
                                Save this card for the next payment
                            </label>
                        ) : null}
                        {selectedSavedCard ? (
                            <p className="text-[11px] text-muted-foreground">
                                Paying with the saved card ending {savedCardLastFour(selectedSavedCard.cardNumber) || '••••'}. Enter CVV if it is not already filled.
                            </p>
                        ) : null}
                        <p className="text-[10px] text-muted-foreground">
                            {sdkReady ? 'My2c2p SDK ready — PAN is encrypted in the browser.' : 'Loading My2c2p SDK…'}
                        </p>
                    </div>
                    <label className="flex items-center gap-2 text-xs">
                        <input type="checkbox" checked={validateFirst} disabled={busy} onChange={e => setValidateFirst(e.target.checked)} />
                        {zeroPayable ? 'Validate cart before place order' : 'Validate cart before prepare payment'}
                    </label>
                    <button
                        type="button"
                        disabled={busy || !cart || (!zeroPayable && !paymentAllowed)}
                        onClick={() => pay()}
                        className="px-3 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg disabled:opacity-50"
                    >
                        {busy
                            ? (payPhase === 'redeeming' ? 'Redeeming Skytrax…' : payPhase === 'placing' ? 'Placing order…' : 'Preparing payment…')
                            : (zeroPayable ? 'Place order' : 'Prepare payment / go to 2C2P')}
                    </button>
                    {qr ? <img src={qr} alt="Payment QR" className="max-w-[220px] border rounded-lg bg-white p-2" /> : null}
                    <pre className="text-[10px] whitespace-pre-wrap text-muted-foreground">{log}</pre>
                </div>
                </div>
                <CartOrderSummary
                    cart={cart}
                    session={session}
                    busy={busy}
                    allowPromo
                    totalLabel="Net Total"
                    earnedLabel="Estimated Earned Changi Rewards Points"
                    onCart={setCart}
                />
            </div>
        </CommerceFrame>
    );
};
