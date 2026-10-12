import React, { useState } from 'react';
import { ShoppingCart, Trash2, Plus, Minus, Tag, RefreshCw } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { CommerceSessionBar, useCommerceSession } from './CommerceSessionBar';
import {
    CHECKOUT_TYPES,
    CheckoutType,
    commerceAddEntry,
    commerceApplyVoucher,
    commerceDeleteVoucher,
    commerceGetCart,
    commercePatchQty,
    commerceRemoveEntry,
    commerceSearch,
    asProducts,
    collectOffers,
    money,
    offerChannels,
    parseCommerceError,
    ProductHit
} from '../../api/commerceApi';

function asEntries(cart: Record<string, unknown> | null): Array<{
    entryNumber: number;
    quantity: number;
    product?: ProductHit;
    totalPrice?: { formattedValue?: string; value?: number };
}> {
    if (!cart || !Array.isArray(cart.entries)) {
        return [];
    }
    return cart.entries as never;
}

export const CartSimulator: React.FC = () => {
    const hook = useCommerceSession();
    const { session } = hook;
    const [query, setQuery] = useState('offer_23136');
    const [checkoutType, setCheckoutType] = useState<CheckoutType>('HOMEDELIVERYNONTRAVELLER');
    const [products, setProducts] = useState<ProductHit[]>([]);
    const [cart, setCart] = useState<Record<string, unknown> | null>(null);
    const [promo, setPromo] = useState('');
    const [busy, setBusy] = useState(false);

    const requireSession = () => {
        if (!session?.token || !session.cartId) {
            toast.error('Not connected', 'Login or continue as guest first.');
            return null;
        }
        return session;
    };

    const refreshCart = async () => {
        const current = requireSession();
        if (!current) {
            return;
        }
        setBusy(true);
        try {
            setCart(await commerceGetCart(current));
        } catch (error) {
            toast.error('Get cart failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const search = async () => {
        const current = requireSession();
        if (!current) {
            return;
        }
        setBusy(true);
        try {
            const result = await commerceSearch(current, query.trim());
            setProducts(asProducts(result));
            toast.success('Search', `${asProducts(result).length} products from ${current.hostBase}`);
        } catch (error) {
            toast.error('Search failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const add = async (code: string, type = checkoutType) => {
        const current = requireSession();
        if (!current) {
            return;
        }
        setBusy(true);
        try {
            await commerceAddEntry(current, code, 1, type);
            setCart(await commerceGetCart(current));
            toast.success('Added', `${code} / ${type}`);
        } catch (error) {
            toast.error('Add failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const changeQty = async (entryNumber: number, quantity: number) => {
        const current = requireSession();
        if (!current) {
            return;
        }
        if (quantity < 1) {
            return remove(entryNumber);
        }
        setBusy(true);
        try {
            await commercePatchQty(current, entryNumber, quantity);
            setCart(await commerceGetCart(current));
        } catch (error) {
            toast.error('Qty update failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const remove = async (entryNumber: number) => {
        const current = requireSession();
        if (!current) {
            return;
        }
        setBusy(true);
        try {
            setCart(await commerceRemoveEntry(current, entryNumber));
        } catch (error) {
            toast.error('Remove failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const applyPromo = async () => {
        const current = requireSession();
        if (!current || !promo.trim()) {
            return;
        }
        setBusy(true);
        try {
            await commerceApplyVoucher(current, promo.trim());
            setCart(await commerceGetCart(current));
            toast.success('Voucher', promo);
            setPromo('');
        } catch (error) {
            toast.error('Voucher failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const removePromo = async () => {
        const current = requireSession();
        const vouchers = Array.isArray(cart?.appliedVouchers) ? cart!.appliedVouchers as { code?: string }[] : [];
        const code = vouchers[0]?.code;
        if (!current || !code) {
            return;
        }
        setBusy(true);
        try {
            setCart(await commerceDeleteVoucher(current, code));
        } catch (error) {
            toast.error('Remove voucher failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    const entries = asEntries(cart);
    const vouchers = Array.isArray(cart?.appliedVouchers) ? cart!.appliedVouchers as { code?: string }[] : [];

    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                    <ShoppingCart className="w-5 h-5 text-primary" />
                    <span>Cart (cagdevsf OCC)</span>
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                    Search, add offer codes with checkoutType, update qty, and apply vouchers — same OCC as cagdevsf / Postman.
                </p>
            </div>

            <CommerceSessionBar hook={hook} />

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                <div className="lg:col-span-2 space-y-6">
                    <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2">
                            Product search
                        </span>
                        <div className="flex gap-2">
                            <input
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                                placeholder="offer_23136, MP, or keyword"
                                className="flex-1 p-2 text-xs border rounded-lg bg-background font-mono"
                                onKeyDown={e => { if (e.key === 'Enter') void search(); }}
                            />
                            <select value={checkoutType} onChange={e => setCheckoutType(e.target.value as CheckoutType)} className="p-2 text-xs border rounded-lg bg-background max-w-[180px]">
                                {CHECKOUT_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
                            </select>
                            <button onClick={() => void search()} disabled={busy} className="px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-50">
                                Search
                            </button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {products.map(product => {
                                const offers = collectOffers(product);
                                return (
                                <div key={product.code} className="flex gap-3 p-3 border rounded-xl bg-background/50">
                                    {product.images?.[0]?.url && (
                                        <img src={product.images[0].url} alt="" className="w-14 h-14 object-cover rounded-lg border" />
                                    )}
                                    <div className="flex-1 min-w-0">
                                        <h4 className="text-xs font-semibold truncate">{product.name || product.code}</h4>
                                        <span className="text-[10px] font-mono text-muted-foreground">{product.code}</span>
                                        <div className="flex flex-wrap gap-1 mt-1">
                                            {(offers.length ? offers : [{ code: product.code }]).slice(0, 3).map(offer => (
                                                <button
                                                    key={offer.code}
                                                    onClick={() => void add(offer.code, (offerChannels(offer).includes(checkoutType) ? checkoutType : offerChannels(offer)[0] || checkoutType) as CheckoutType)}
                                                    className="px-2 py-1 bg-primary/10 text-primary text-[10px] font-bold rounded-lg"
                                                >
                                                    + {offer.code}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                                );
                            })}
                            {products.length === 0 && (
                                <p className="text-xs text-muted-foreground col-span-2">Search an offer_ code or MP. Add uses Postman <code>codes</code> + <code>checkoutType</code>.</p>
                            )}
                        </div>
                    </div>

                    <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4">
                        <div className="flex justify-between border-b pb-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">OCC cart ({entries.length})</span>
                            <button onClick={() => void refreshCart()} className="text-[10px] font-bold flex items-center gap-1">
                                <RefreshCw className="w-3 h-3" /> Refresh
                            </button>
                        </div>
                        {entries.length === 0 ? (
                            <p className="py-8 text-center text-xs text-muted-foreground">Cart is empty on this OCC session.</p>
                        ) : (
                            <div className="divide-y">
                                {entries.map(entry => (
                                    <div key={entry.entryNumber} className="flex items-center gap-3 py-3">
                                        <div className="flex-1 min-w-0">
                                            <h4 className="text-xs font-semibold truncate">{entry.product?.name || entry.product?.code}</h4>
                                            <span className="text-[10px] font-mono text-muted-foreground">{entry.product?.code} · entry {entry.entryNumber}</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <button onClick={() => void changeQty(entry.entryNumber, entry.quantity - 1)} className="p-1 rounded bg-muted"><Minus className="w-3 h-3" /></button>
                                            <span className="font-mono text-xs w-6 text-center">{entry.quantity}</span>
                                            <button onClick={() => void changeQty(entry.entryNumber, entry.quantity + 1)} className="p-1 rounded bg-muted"><Plus className="w-3 h-3" /></button>
                                        </div>
                                        <span className="text-xs font-bold min-w-[70px] text-right">{money(entry.totalPrice)}</span>
                                        <button onClick={() => void remove(entry.entryNumber)} className="p-1 text-rose-500"><Trash2 className="w-3.5 h-3.5" /></button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2">Totals</span>
                    <div className="space-y-2 text-xs">
                        <div className="flex justify-between"><span>Subtotal</span><span className="font-semibold">{money(cart?.subTotal)}</span></div>
                        <div className="flex justify-between"><span>Total</span><span className="font-bold text-primary">{money(cart?.totalPrice)}</span></div>
                    </div>
                    <div className="pt-2 border-t space-y-2">
                        <label className="text-[10px] font-bold uppercase text-muted-foreground block">OCC voucher</label>
                        {vouchers[0]?.code ? (
                            <div className="flex justify-between p-2 rounded-lg bg-emerald-500/10 text-[10px] font-bold text-emerald-600">
                                <span className="flex items-center gap-1"><Tag className="w-3 h-3" />{vouchers[0].code}</span>
                                <button onClick={() => void removePromo()} className="text-rose-500">Remove</button>
                            </div>
                        ) : (
                            <div className="flex gap-2">
                                <input value={promo} onChange={e => setPromo(e.target.value)} className="flex-1 p-2 text-xs border rounded-lg font-mono" placeholder="voucherId" />
                                <button onClick={() => void applyPromo()} className="px-3 py-2 border text-xs font-bold rounded-lg">Apply</button>
                            </div>
                        )}
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                        Place-order / 2C2P is on Order Simulator. Card numbers stay in the browser 2C2P widget, not in this hub.
                    </p>
                </div>
            </div>
        </div>
    );
};
