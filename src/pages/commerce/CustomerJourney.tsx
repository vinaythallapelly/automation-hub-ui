import React, { useState } from 'react';
import { Compass, Play, CheckCircle2, Cpu } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { CommerceSessionBar, useCommerceSession } from './CommerceSessionBar';
import {
    CommerceSession,
    commerceAddEntry,
    commerceCreateCart,
    commerceGetCart,
    cartIdFrom,
    money,
    parseCommerceError,
    resolveOffer
} from '../../api/commerceApi';

const STEPS = [
    { title: 'App / CIAM token', api: 'POST /oauth/token + CIAM user' },
    { title: 'Resolve offer', api: 'GET .../products/search → offer_xxx' },
    { title: 'Create cart', api: 'POST .../users/{uid}/carts' },
    { title: 'Add offer', api: 'POST .../entries?codes=&checkoutType=' },
    { title: 'Read cart', api: 'GET .../carts/{id}' },
    { title: 'Payment gate', api: 'payable 0 → placeOrder; else 2C2P preparePaymentRequest' }
];

export const CustomerJourney: React.FC = () => {
    const hook = useCommerceSession();
    const { env, session: existing, setSession } = hook;
    const [query, setQuery] = useState('offer_23136');
    const [active, setActive] = useState(0);
    const [passed, setPassed] = useState(-1);
    const [logs, setLogs] = useState<string[]>(['Connect or run the journey to hit real OCC.']);
    const [busy, setBusy] = useState(false);

    const log = (line: string) => setLogs(prev => [...prev, line]);

    const run = async () => {
        setBusy(true);
        setActive(0);
        setPassed(-1);
        setLogs(['[START] cagdevsf OCC journey']);
        try {
            setActive(0);
            let session: CommerceSession;
            if (existing?.token && existing.userId && existing.userId !== 'anonymous') {
                session = existing;
                log(`[1] using CIAM user ${session.userId} on ${session.env}`);
            } else {
                throw new Error('OCC product search denies the anonymous app token (401 Access is denied). Click Login, sign in, and wait until EMAIL / CIAM UID are populated — then run the journey.');
            }
            setPassed(0);

            log(`[2] resolve offer ${query}`);
            setActive(1);
            const resolved = await resolveOffer(session, query);
            log(`[2] offer ${resolved.offerCode}`);
            setPassed(1);

            log('[3] create cart');
            setActive(2);
            const cart = await commerceCreateCart(session);
            session.cartId = cartIdFrom(cart, session.userId) || String(cart.code || cart.guid || 'current');
            setSession(session);
            log(`[3] cart ${session.cartId}`);
            setPassed(2);

            log(`[4] POST entries?codes=${resolved.offerCode}&checkoutType=HOMEDELIVERYNONTRAVELLER`);
            setActive(3);
            await commerceAddEntry(session, resolved.offerCode, 1, 'HOMEDELIVERYNONTRAVELLER');
            setPassed(3);

            log('[5] get cart');
            setActive(4);
            const loaded = await commerceGetCart(session);
            log(`[5] total ${money(loaded.totalPrice)}`);
            setPassed(4);

            setActive(5);
            log('[6] Payment still requires My2c2p encryptedValue — hub will not send PAN.');
            setPassed(5);
            toast.success('Journey complete', `Cart ${session.cartId} on ${env}`);
        } catch (error) {
            log(`[ERROR] ${parseCommerceError(error)}`);
            toast.error('Journey failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                    <Compass className="w-5 h-5 text-primary" />
                    <span>Customer journey (OCC)</span>
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                    Live Postman flow: CIAM → resolve offer_ → cart → add with checkoutType → get cart. Payment stops at 2C2P encrypt.
                </p>
            </div>
            <CommerceSessionBar hook={hook} />
            <div className="flex gap-2 items-end">
                <label className="space-y-1 flex-1">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground">Search query</span>
                    <input value={query} onChange={e => setQuery(e.target.value)} className="w-full p-2 text-xs border rounded-lg" />
                </label>
                <button disabled={busy} onClick={() => void run()} className="px-4 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg flex items-center gap-1.5 disabled:opacity-50">
                    <Play className="w-3.5 h-3.5 fill-current" /> Run OCC journey
                </button>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="border rounded-xl bg-card p-5 space-y-3">
                    {STEPS.map((step, idx) => (
                        <div key={step.title} className={`flex gap-3 p-2 rounded-xl ${active === idx ? 'bg-primary/5 border border-primary/20' : 'border border-transparent'}`}>
                            <div className={`w-8 h-8 rounded-full border flex items-center justify-center text-xs font-bold ${
                                passed >= idx ? 'bg-emerald-500 text-white border-emerald-500' :
                                active === idx ? 'bg-sky-500 text-white border-sky-500' :
                                'bg-background text-muted-foreground'
                            }`}>
                                {passed >= idx ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                            </div>
                            <div>
                                <div className="text-xs font-bold">{step.title}</div>
                                <div className="text-[10px] text-muted-foreground font-mono">{step.api}</div>
                            </div>
                        </div>
                    ))}
                </div>
                <div className="lg:col-span-2 border rounded-xl bg-slate-950 p-4 font-mono text-[10px] text-slate-200 h-[360px] flex flex-col">
                    <div className="flex items-center gap-1 border-b border-slate-800 pb-2 mb-2 text-slate-400 uppercase">
                        <Cpu className="w-3.5 h-3.5 text-primary" /> OCC journey log
                    </div>
                    <div className="flex-grow overflow-y-auto whitespace-pre-wrap">
                        {logs.map((line, idx) => (
                            <div key={idx} className={line.includes('ERROR') ? 'text-rose-400' : 'text-slate-300'}>{line}</div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
};
