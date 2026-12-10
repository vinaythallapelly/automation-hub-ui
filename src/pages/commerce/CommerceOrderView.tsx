import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus } from 'lucide-react';
import {
    CartEntry,
    asCancellationDetails,
    asDeliveryDetails,
    asOrderGroups,
    asOrderImages,
    collectionGroupTitle,
    entryRefundLabel,
    formatDeliverBy,
    formatOrderAddress,
    formatOrderDate,
    hasOrderCancellation,
    appliedVouchers,
    money,
    moneyNeg,
    moneyPlus,
    orderVoucherLines,
    voucherCodeOf,
    orderTenantDiscountAmount,
    commercePdpPath,
    productCodeOf,
    rememberCommerceProduct,
    orderDetailSections,
    paymentMethodLabel,
    priceValue,
    productImage,
    type OrderGroup
} from '../../api/commerceApi';

export function OrderMeta({
    order,
    dateStyle = 'long'
}: {
    order: Record<string, unknown>;
    dateStyle?: 'long' | 'short';
}) {
    return (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg bg-muted/40 border px-4 py-3 text-xs">
            <div>
                <p className="text-[10px] text-muted-foreground">Transaction No:</p>
                <p className="font-semibold font-mono">{String(order.code || '—')}</p>
            </div>
            <div>
                <p className="text-[10px] text-muted-foreground">Order Date:</p>
                <p className="font-semibold">{formatOrderDate(order.placed || order.created, dateStyle) || '—'}</p>
            </div>
            <div>
                <p className="text-[10px] text-muted-foreground">Payment Method:</p>
                <p className="font-semibold">{paymentMethodLabel(order)}</p>
            </div>
        </div>
    );
}

export function OrderListCard({
    order,
    listPath = '/orders'
}: {
    order: Record<string, unknown>;
    listPath?: string;
}) {
    const groups = asOrderGroups(order);
    const images = asOrderImages(order);
    const code = String(order.code || '');
    return (
        <Link
            to={`/orders/${code}`}
            state={{ from: listPath }}
            className="block border rounded-xl bg-card overflow-hidden hover:border-primary/40"
        >
            <div className="flex justify-between gap-3 px-4 py-3 bg-muted/30">
                <div className="text-xs space-y-0.5">
                    <p>Transaction No: <span className="font-semibold font-mono">{code}</span></p>
                    <p className="text-muted-foreground">Order Date: {formatOrderDate(order.placed || order.created) || '—'}</p>
                </div>
                <p className="text-xs font-semibold">Total: {money(order.total || order.totalPrice)}</p>
            </div>
            <div className="px-4 py-3 space-y-3">
                {groups.length ? groups.map(group => (
                    <OrderGroupHeader key={`${code}-${group.orderGroupCode || group.orderGroupName}`} group={group} />
                )) : (
                    <p className="text-xs text-muted-foreground">{String(order.statusDisplay || order.status || '')}</p>
                )}
                {images.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                        {images.map(src => (
                            <img key={src} src={src} alt="" className="w-16 h-16 object-contain rounded border bg-muted" />
                        ))}
                    </div>
                )}
            </div>
            <div className="px-4 py-3 border-t text-center text-[11px] font-bold uppercase tracking-wide text-primary">
                View order details
            </div>
        </Link>
    );
}

export function OrderGroupHeader({ group, expanded, toggle }: { group: OrderGroup; expanded?: boolean; toggle?: boolean }) {
    const status = group.orderGroupStatusDisplay || group.consignmentStatus || group.orderGroupStatus || 'Processing';
    return (
        <div className="flex justify-between items-start gap-3 text-xs">
            <div>
                <p className="font-semibold">{collectionGroupTitle(group.orderGroupName)}</p>
                {group.showClickAndCollectLocker ? (
                    <span className="inline-block mt-1 text-[10px] px-2 py-0.5 rounded-full border">Click & Collect Locker</span>
                ) : null}
            </div>
            <div className="flex items-center gap-2 shrink-0">
                <span className="text-amber-500 font-semibold">{status}</span>
                {toggle ? (expanded ? <Minus className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />) : null}
            </div>
        </div>
    );
}

export function OrderDetailsBody({
    order,
    confirm
}: {
    order: Record<string, unknown>;
    confirm?: boolean;
}) {
    const sections = orderDetailSections(order);
    const cancelled = hasOrderCancellation(order);
    const [open, setOpen] = useState<Record<string, boolean>>(() =>
        Object.fromEntries(sections.map(section => [String(section.group.orderGroupCode || section.group.orderGroupName || 'group'), true]))
    );

    return (
        <div className="space-y-4">
            {confirm && (
                <div className="border rounded-xl bg-emerald-500/10 border-emerald-500/20 p-4">
                    <h3 className="text-sm font-bold">Thank you for your order</h3>
                    <p className="text-xs text-muted-foreground mt-1">
                        Transaction <span className="font-mono font-semibold text-foreground">{String(order.code || '')}</span> is confirmed.
                    </p>
                </div>
            )}
            <OrderMeta order={order} dateStyle={confirm ? 'long' : 'short'} />
            {sections.map(section => {
                const key = String(section.group.orderGroupCode || section.group.orderGroupName || 'group');
                const expanded = open[key] ?? true;
                const remainingRaw = section.consignment?.totalSkuCount ?? section.consignment?.totalItems;
                const remainingKnown = remainingRaw != null && remainingRaw !== '';
                const remaining = remainingKnown ? Number(remainingRaw) : Number.NaN;
                const count = Number.isFinite(remaining)
                    ? remaining
                    : section.lineItems.reduce((sum, entry) => sum + Number(entry.quantity || 0), 0);
                const subtotal = section.consignment?.subTotal
                    || section.lineItems.reduce((sum, entry) => sum + Number(entry.totalPrice?.value || 0), 0);
                const delivery = asDeliveryDetails(section.consignment);
                const tracking = String(delivery?.trackingNumber || '').trim() || 'NA';
                const shippedBy = String(delivery?.shippedBy || '').trim() || (isHomeDelivery(section.group.orderGroupName) ? 'iShopChangi' : '');
                const consignmentStatus = String(section.group.orderGroupStatusDisplay || section.consignment?.statusDisplay || section.consignment?.status || '');
                const orderLineCount = sections.reduce((sum, item) => sum + item.lineItems.length, 0);
                return (
                    <section key={key} className="border rounded-xl bg-card overflow-hidden">
                        <button
                            type="button"
                            className="w-full px-4 py-3 text-left"
                            onClick={() => setOpen(prev => ({ ...prev, [key]: !expanded }))}
                        >
                            <div className="flex justify-between items-start gap-3">
                                <div className="space-y-1.5 min-w-0">
                                    <p className="text-xs font-semibold">{collectionGroupTitle(section.group.orderGroupName)}</p>
                                    {section.group.showClickAndCollectLocker ? (
                                        <span className="inline-block text-[10px] px-2 py-0.5 rounded-full border">Click & Collect Locker</span>
                                    ) : null}
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                                        <span className="text-amber-500 font-semibold">{consignmentStatus || 'Processing'}</span>
                                        <span className="text-muted-foreground">Track shipment <span className="font-semibold text-foreground">{tracking}</span></span>
                                        {shippedBy ? (
                                            <span className="text-muted-foreground">Shipped by: <span className="font-semibold text-foreground">{shippedBy}</span></span>
                                        ) : null}
                                    </div>
                                </div>
                                {expanded ? <Minus className="w-3.5 h-3.5 shrink-0" /> : <Plus className="w-3.5 h-3.5 shrink-0" />}
                            </div>
                        </button>
                        {expanded && (
                            <div className="border-t px-4 py-3 space-y-3">
                                <div className="flex justify-between text-[11px] bg-muted/40 rounded-lg px-3 py-2">
                                    <span>Order No: <span className="font-mono font-semibold">{section.group.orderGroupCode || String(order.code || '')}</span></span>
                                    <span>{count || section.lineItems.length} item(s)</span>
                                    <span>Subtotal: {typeof subtotal === 'object' ? money(subtotal) : money({ value: Number(subtotal) || 0 })}</span>
                                </div>
                                <DeliveryDetailsBlock
                                    delivery={delivery}
                                    checkoutType={section.group.orderGroupName}
                                    consignment={section.consignment}
                                />
                                {section.lineItems.map((entry, index) => (
                                    <OrderLine
                                        key={`${key}-${entry.entryNumber ?? index}`}
                                        entry={entry}
                                        consignmentStatus={consignmentStatus}
                                        remainingCount={count}
                                        refundedCount={Number(order.totalRefundUnitCount || 0)}
                                        sectionLineCount={section.lineItems.length}
                                        orderLineCount={orderLineCount}
                                    />
                                ))}
                            </div>
                        )}
                    </section>
                );
            })}
            {cancelled && <RefundTotal order={order} />}
            <OrderSummary order={order} />
        </div>
    );
}

function isHomeDelivery(name: string | undefined): boolean {
    return String(name || '').toUpperCase().startsWith('HOMEDELIVERY');
}

function DeliveryDetailsBlock({
    delivery,
    checkoutType,
    consignment
}: {
    delivery: Record<string, unknown> | null;
    checkoutType?: string;
    consignment?: Record<string, unknown>;
}) {
    const address = formatOrderAddress(delivery?.deliveryAddress as Record<string, unknown> | undefined);
    const method = String(delivery?.deliveryMethod || consignment?.deliveryMethod || '').trim();
    const slot = String(delivery?.deliverySlot || '').trim();
    const deliverBy = formatDeliverBy(delivery?.deliveryDate || consignment?.collectionDate);
    const home = isHomeDelivery(checkoutType);
    if (!method && !address.name && !deliverBy && !home) {
        return null;
    }
    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs rounded-lg bg-muted/30 px-3 py-3">
            <div className="space-y-2">
                <div>
                    <p className="font-semibold">Delivery Method</p>
                    <p className="text-muted-foreground">{method || (home ? 'Standard Delivery' : '—')}</p>
                    {slot ? <p className="text-muted-foreground">{slot}</p> : null}
                </div>
                <div>
                    <p className="font-semibold">Delivery Date/Time</p>
                    <p className="text-muted-foreground">{deliverBy || '—'}</p>
                </div>
            </div>
            <div>
                <p className="font-semibold">Delivery Address</p>
                {address.name || address.lines.length ? (
                    <div className="text-muted-foreground space-y-0.5 mt-0.5">
                        <p>
                            {address.name || '—'}
                            {address.phone ? <span> | {address.phone}</span> : null}
                        </p>
                        {address.lines.map(line => <p key={line}>{line}</p>)}
                    </div>
                ) : (
                    <p className="text-muted-foreground mt-0.5">—</p>
                )}
            </div>
        </div>
    );
}

function OrderLine({
    entry,
    consignmentStatus,
    remainingCount,
    refundedCount,
    sectionLineCount,
    orderLineCount
}: {
    entry: CartEntry;
    consignmentStatus: string;
    remainingCount: number;
    refundedCount: number;
    sectionLineCount: number;
    orderLineCount: number;
}) {
    const image = productImage(entry.product);
    const bcrs = entry.bcrsEntry && Number(entry.bcrsAmount?.value || 0) > 0;
    const badge = entryRefundLabel(entry, consignmentStatus, {
        remainingCount,
        refundedCount,
        sectionLineCount,
        orderLineCount
    });
    const pdpCode = productCodeOf(entry);
    const pdpPath = commercePdpPath(pdpCode);
    const name = entry.product?.name || entry.offerId;
    return (
        <div className="flex gap-3 py-2 border-t first:border-t-0">
            {pdpPath ? (
                <Link
                    to={pdpPath}
                    onClick={() => rememberCommerceProduct(pdpCode)}
                    className="w-16 h-16 rounded-lg border bg-muted overflow-hidden shrink-0 hover:border-primary/50"
                >
                    {image ? <img src={image} alt="" className="w-full h-full object-contain p-1" /> : null}
                </Link>
            ) : (
                <div className="w-16 h-16 rounded-lg border bg-muted overflow-hidden shrink-0">
                    {image ? <img src={image} alt="" className="w-full h-full object-contain p-1" /> : null}
                </div>
            )}
            <div className="flex-1 min-w-0">
                {entry.product?.manufacturer && (
                    <p className="text-[10px] font-bold uppercase text-rose-700">{entry.product.manufacturer}</p>
                )}
                {pdpPath ? (
                    <Link
                        to={pdpPath}
                        onClick={() => rememberCommerceProduct(pdpCode)}
                        className="text-xs font-semibold hover:text-primary hover:underline"
                    >
                        {name}
                    </Link>
                ) : (
                    <p className="text-xs font-semibold">{name}</p>
                )}
                {badge ? (
                    <span className="inline-block mt-1 text-[9px] font-bold uppercase tracking-wide px-2 py-0.5 rounded bg-violet-700 text-white">
                        {badge}
                    </span>
                ) : null}
                {bcrs && <p className="text-[10px] text-muted-foreground mt-1">BCRS Deposit +{money(entry.bcrsAmount)}</p>}
            </div>
            <div className="text-right text-[11px] space-y-0.5 shrink-0">
                <p>Quantity: {entry.quantity ?? 1}</p>
                <p>Item Price: {money(entry.basePrice || entry.originPrice)}</p>
                <p className="font-semibold">Subtotal: {money(entry.totalPrice)}</p>
            </div>
        </div>
    );
}

function RefundTotal({ order }: { order: Record<string, unknown> }) {
    const details = asCancellationDetails(order);
    const refundedItems = Number(order.totalRefundUnitCount || 0);
    const skyCount = Number(details?.formattedSkyTraxVoucherCount || 0);
    return (
        <section className="border rounded-xl bg-card p-4 space-y-2 text-xs">
            <div className="flex justify-between font-semibold">
                <span>Refund Total</span>
                <span>{refundedItems ? `${refundedItems} item(s)` : ''}</span>
            </div>
            <div className="flex justify-between border-t pt-2">
                <span>Amount to be refunded</span>
                <span>{details?.formattedRefundAmount || money(details?.refundAmount ?? 0)}</span>
            </div>
            <div className="flex justify-between">
                <span>Changi Rewards Points to be refunded</span>
                <span>{details?.formattedRefundCrPoints ?? 0}</span>
            </div>
            {skyCount > 0 || (details?.formattedSkyTraxVoucherAmount && details.formattedSkyTraxVoucherAmount !== 'S$0.00') ? (
                <div className="flex justify-between">
                    <span>Skytrax vouchers to be refunded</span>
                    <span>{details?.formattedSkyTraxVoucherAmount || skyCount}</span>
                </div>
            ) : null}
        </section>
    );
}

function OrderDiscountLines({ order }: { order: Record<string, unknown> }) {
    const wallet = order.voucherDiscounts;
    const other = order.nonVoucherDiscounts;
    const hasLumps = Math.abs(priceValue(wallet)) > 0 || Math.abs(priceValue(other)) > 0;
    if (!hasLumps) {
        return (
            <>
                {orderVoucherLines(order).map(line => (
                    <div key={line.code} className="flex justify-between">
                        <span>Promo code applied - {line.code}</span>
                        <span>{line.amount ? moneyNeg(line.amount) : '—'}</span>
                    </div>
                ))}
            </>
        );
    }
    const codes = appliedVouchers(order).map(voucherCodeOf).filter(Boolean);
    const promoLabel = codes.length ? `Promo code applied - ${codes.join(', ')}` : 'Promo code applied';
    return (
        <>
            {Math.abs(priceValue(wallet)) > 0 && (
                <div className="flex justify-between">
                    <span>Vouchers applied</span>
                    <span>{moneyNeg(wallet)}</span>
                </div>
            )}
            {Math.abs(priceValue(other)) > 0 && (
                <div className="flex justify-between">
                    <span>{promoLabel}</span>
                    <span>{moneyNeg(other)}</span>
                </div>
            )}
        </>
    );
}

function OrderSummary({ order }: { order: Record<string, unknown> }) {
    const remaining = Number(order.totalUnitCount || 0);
    const sku = remaining || Number(order.orderTotalSkuCount || order.totalItems || 0);
    const cancelled = hasOrderCancellation(order);
    const crValue = order.appliedCRValue;
    const evsValue = order.appliedSkyTraxVoucherValue;
    const tenantAmount = orderTenantDiscountAmount(order);
    const earned = cancelled ? 0 : Number(order.crPoints || 0);
    return (
        <section className="border rounded-xl bg-card p-4 space-y-2 text-xs">
            <div className="flex justify-between font-semibold">
                <span>Order Summary</span>
                <span>{sku ? `${sku} item(s)` : ''}</span>
            </div>
            <div className="flex justify-between">
                <span>Original Amount Paid</span>
                <span>{money(order.totalPrice || order.totalPriceWithTax)}</span>
            </div>
            <div className="flex justify-between">
                <span>Subtotal{sku ? ` (${sku} item(s))` : ''}</span>
                <span>{money(order.subTotal)}</span>
            </div>
            {tenantAmount > 0 && (
                <div className="flex justify-between">
                    <span>Tenant Discount</span>
                    <span>{moneyNeg(tenantAmount)}</span>
                </div>
            )}
            <OrderDiscountLines order={order} />
            <div className="flex justify-between pt-2">
                <span>Net Total</span>
                <span>{money(order.netTotal || order.totalPrice)}</span>
            </div>
            <div className="flex justify-between">
                <span>Shipping</span>
                <span>{order.deliveryCost ? moneyPlus(order.deliveryCost) : '+S$0.00'}</span>
            </div>
            {priceValue(order.totalBcrsAmount) > 0 || order.bcrsEligible ? (
                <div className="flex justify-between">
                    <span>BCRS Deposit</span>
                    <span>{moneyPlus(order.totalBcrsAmount)}</span>
                </div>
            ) : null}
            {priceValue(crValue) > 0 && (
                <div className="flex justify-between">
                    <span>Changi Rewards Points</span>
                    <span>{moneyNeg(crValue)}</span>
                </div>
            )}
            {priceValue(evsValue) > 0 && (
                <div className="flex justify-between">
                    <span>Skytrax Voucher</span>
                    <span>{moneyNeg(evsValue)}</span>
                </div>
            )}
            <div className="flex justify-between font-bold pt-2 border-t">
                <span>Amount paid</span>
                <span>{typeof order.amountPaid === 'string' && order.amountPaid
                    ? order.amountPaid
                    : money(order.amountPaid || order.totalPriceWithTax || order.total || order.totalPrice)}</span>
            </div>
            {earned > 0 && <p className="text-right text-primary">Estimated Earned Changi Rewards Points +{earned}</p>}
        </section>
    );
}
