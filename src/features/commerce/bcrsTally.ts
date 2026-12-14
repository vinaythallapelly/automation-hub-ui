import { InspectorReturn, InspectorReturnEntry, InspectorSnapshot } from '../sap-utilities/files/hacFileApi';

export function n(value?: number | null): number {
    const amount = Number(value);
    return Number.isFinite(amount) ? amount : 0;
}

export function round2(value: number): number {
    return Math.round(value * 100) / 100;
}

export function sgd(value?: number | null): string {
    const amount = Number(value);
    if (!Number.isFinite(amount)) {
        return 'S$0.00';
    }
    return `S$${amount.toFixed(2)}`;
}

export function nearMoney(left: number, right: number): boolean {
    return Math.abs(round2(left) - round2(right)) < 0.009;
}

export function returnPending(status?: string): boolean {
    const value = (status || '').toUpperCase();
    return value === 'WAIT' || value === 'OPEN' || value === 'CREATED' || value.includes('PENDING');
}

/** Storefront: (product − discounts) + BCRS + delivery + tax − CR − EVS. */
export function cashPayable(parts: {
    product?: number | null;
    discounts?: number | null;
    bcrs?: number | null;
    cr?: number | null;
    evs?: number | null;
    delivery?: number | null;
    tax?: number | null;
}): number {
    const net = round2(Math.max(0, n(parts.product) - n(parts.discounts)));
    return round2(Math.max(0, net + n(parts.bcrs) + n(parts.delivery) + n(parts.tax) - n(parts.cr) - n(parts.evs)));
}

export function leftoverUnpaid(productBeforeCrevs: number, cr: number, evs: number, bcrs: number): { paidCr: number; paidEvs: number; unpaid: number } {
    let remaining = Math.max(0, n(productBeforeCrevs));
    const crToProduct = Math.min(n(cr), remaining);
    remaining = round2(Math.max(0, remaining - crToProduct));
    const paidCr = round2(Math.min(round2(n(cr) - crToProduct), n(bcrs)));
    const remainingBcrs = round2(Math.max(0, n(bcrs) - paidCr));
    const evsLeftover = round2(Math.max(0, n(evs) - Math.min(n(evs), remaining)));
    const paidEvs = round2(Math.min(evsLeftover, remainingBcrs));
    return { paidCr, paidEvs, unpaid: round2(Math.max(0, n(bcrs) - paidCr - paidEvs)) };
}

export type BooksTally = {
    product: number;
    discounts: number;
    bcrs: number;
    cr: number;
    evs: number;
    delivery: number;
    tax: number;
    expected: number;
    actual: number;
    gap: number;
    ok: boolean;
    bcrsPresent: boolean;
    issues: string[];
};

export function tallyBooks(input: {
    product?: number | null;
    discounts?: number | null;
    bcrs?: number | null;
    cr?: number | null;
    evs?: number | null;
    delivery?: number | null;
    tax?: number | null;
    actual?: number | null;
    requireBcrs?: boolean;
    label?: string;
}): BooksTally {
    const product = n(input.product);
    const discounts = n(input.discounts);
    const bcrs = n(input.bcrs);
    const cr = n(input.cr);
    const evs = n(input.evs);
    const delivery = n(input.delivery);
    const tax = n(input.tax);
    const expected = cashPayable({ product, discounts, bcrs, cr, evs, delivery, tax });
    const actual = input.actual == null ? expected : n(input.actual);
    const gap = round2(expected - actual);
    const ok = nearMoney(expected, actual);
    const bcrsPresent = bcrs > 0.009;
    const issues: string[] = [];
    const where = input.label || 'Amounts';
    if (input.requireBcrs && !bcrsPresent) {
        issues.push(`${where}: BCRS is not populated`);
    }
    if (!ok) {
        issues.push(`${where}: expected 2C2P ${sgd(expected)} vs Hybris ${sgd(actual)} (gap ${sgd(Math.abs(gap))})`);
    }
    return { product, discounts, bcrs, cr, evs, delivery, tax, expected, actual, gap, ok, bcrsPresent, issues };
}

export function tallySnapshotOrder(snapshot: InspectorSnapshot): BooksTally {
    const discounts = n(snapshot.productDiscount) || round2(n(snapshot.tenantDiscount) + n(snapshot.cagDiscount) + n(snapshot.promoDiscount));
    return tallyBooks({
        product: snapshot.subtotal,
        discounts,
        bcrs: snapshot.bcrs,
        cr: snapshot.redeemedCR,
        evs: snapshot.skytrax,
        delivery: snapshot.deliveryCost,
        tax: snapshot.totalTax,
        actual: snapshot.payable ?? snapshot.totalPrice,
        requireBcrs: true,
        label: 'Order'
    });
}

export type TallyBucket = {
    label: string;
    lines: number;
    header: number | null;
    ok: boolean;
    note?: string;
};

export type TallyStep = {
    label: string;
    value: number;
    sign: '+' | '−' | '=';
    always?: boolean;
};

export type EntryTally = {
    product: number;
    discounts: number;
    bcrs: number;
    originalBcrs: number;
    refundedBcrs: number;
    skipped: boolean;
    skipExplained: boolean;
    lostBcrsViaCr: number;
    lostBcrsViaEvs: number;
    lostBcrsViaAmount: number;
    cr: number;
    crPersisted: number | null;
    evs: number;
    expected: number;
    paid: number;
    gap: number;
    ok: boolean;
    pending: boolean;
    steps: TallyStep[];
    issues: string[];
};

function lostBcrsSplit(entry: InspectorReturnEntry, request: InspectorReturn, product: number, discounts: number, cr: number, evs: number, originalBcrs: number): {
    cr: number;
    evs: number;
    cash: number;
} {
    const fromEntry = {
        cr: n(entry.lostBcrsViaCr),
        evs: n(entry.lostBcrsViaEvs),
        cash: n(entry.lostBcrsViaAmount)
    };
    const fromHeader = {
        cr: n(request.lostBcrsViaCr),
        evs: n(request.lostBcrsViaEvs),
        cash: n(request.lostBcrsViaAmount)
    };
    const entryTotal = round2(fromEntry.cr + fromEntry.evs + fromEntry.cash);
    const headerTotal = round2(fromHeader.cr + fromHeader.evs + fromHeader.cash);
    if (entryTotal > 0.009) {
        return fromEntry;
    }
    if (headerTotal > 0.009) {
        return fromHeader;
    }
    const cover = leftoverUnpaid(round2(Math.max(0, product - discounts)), cr, evs, originalBcrs);
    return { cr: cover.paidCr, evs: cover.paidEvs, cash: cover.unpaid };
}

function entrySkippedBcrs(entry: InspectorReturnEntry, request: InspectorReturn): boolean {
    const original = n(entry.bcrsOriginal) || n(entry.bcrs);
    if (original < 0.009) {
        return false;
    }
    if (entry.refundBcrs === false) {
        return true;
    }
    return request.refundBcrs === false && entry.refundBcrs !== true;
}

export function expectedReturnCash(parts: {
    product?: number | null;
    tenant?: number | null;
    cag?: number | null;
    promo?: number | null;
    bcrs?: number | null;
    cr?: number | null;
    evs?: number | null;
    delivery?: number | null;
}): number {
    return cashPayable({
        product: parts.product,
        discounts: round2(n(parts.tenant) + n(parts.cag) + n(parts.promo)),
        bcrs: parts.bcrs,
        cr: parts.cr,
        evs: parts.evs,
        delivery: parts.delivery
    });
}

export function tallyReturnEntry(entry: InspectorReturnEntry, request: InspectorReturn, singleEntry: boolean): EntryTally {
    const product = n(entry.refundAmount);
    const tenant = n(entry.tenantDiscount);
    const cag = n(entry.cagDiscount);
    const promo = n(entry.promoDiscount);
    const discounts = round2(tenant + cag + promo);
    const originalBcrs = n(entry.bcrsOriginal) || n(entry.bcrs);
    const skipped = entrySkippedBcrs(entry, request);
    const refundedBcrs = skipped
        ? (entry.bcrsRefunded != null ? n(entry.bcrsRefunded) : 0)
        : (entry.bcrsRefunded != null ? n(entry.bcrsRefunded) : originalBcrs);
    const lineCr = n(entry.appliedCR);
    const requestCr = n(request.appliedCR);
    const cr = singleEntry && requestCr > 0.009 && lineCr < 0.009 ? requestCr : lineCr;
    const evsOriginal = n(entry.evsOriginal) || n(entry.evs);
    const evsRefunded = entry.evsRefunded != null
        ? n(entry.evsRefunded)
        : (skipped && singleEntry && n(request.skytrax) > 0.009 ? n(request.skytrax) : evsOriginal);
    const evs = skipped ? evsRefunded : evsOriginal;
    const lost = lostBcrsSplit(entry, request, product, discounts, cr, evsOriginal, originalBcrs);
    const lostBcrsViaCr = lost.cr;
    const lostBcrsViaEvs = lost.evs;
    const lostBcrsViaAmount = lost.cash;
    const lostTotal = round2(lostBcrsViaCr + lostBcrsViaEvs + lostBcrsViaAmount);
    const skipExplained = !skipped || lostTotal < 0.009 || nearMoney(lostTotal, originalBcrs);
    const bcrsInFormula = skipped ? refundedBcrs : originalBcrs;
    const expected = expectedReturnCash({ product, tenant, cag, promo, bcrs: bcrsInFormula, cr, evs, delivery: singleEntry ? request.deliveryCost : 0 });
    const paid = n(entry.paidToCustomer);
    const gap = round2(expected - paid);
    const pending = returnPending(entry.status || request.status) && paid < 0.009 && expected > 0.009;
    const ok = nearMoney(expected, paid) && skipExplained;
    const crPersisted = entry.appliedCRPersisted != null ? n(entry.appliedCRPersisted) : null;
    const issues: string[] = [];
    if (skipped) {
        issues.push(skipExplained
            ? `BCRS ${sgd(originalBcrs)} skipped — loss CR ${sgd(lostBcrsViaCr)} + EVS ${sgd(lostBcrsViaEvs)} + 2C2P ${sgd(lostBcrsViaAmount)}`
            : `BCRS ${sgd(originalBcrs)} skipped but loss fields ${sgd(lostTotal)} do not match deposit`);
    } else if (originalBcrs > 0.009 && n(entry.unpaidBcrs) < 0.009 && paid + 0.009 < expected) {
        issues.push(paid < 0.009
            ? `BCRS ${sgd(originalBcrs)} was not returned on this line`
            : `BCRS ${sgd(originalBcrs)} is not fully in amount paid to customer`);
    }
    if (crPersisted != null && !nearMoney(crPersisted, cr) && Math.abs(cr - crPersisted) > 0.009) {
        issues.push(`CR on line ${sgd(cr)} vs persisted ${sgd(crPersisted)}`);
    }
    if (singleEntry && lineCr > 0.009 && requestCr > 0.009 && !nearMoney(lineCr, requestCr)) {
        const short = round2(lineCr - requestCr);
        issues.push(short > 0
            ? `CR short ${sgd(short)} (line ${sgd(lineCr)} vs return ${sgd(requestCr)})`
            : `CR on return ${sgd(requestCr)} vs line ${sgd(lineCr)}`);
    }
    if (!ok && !pending && Math.abs(gap) > 0.009) {
        issues.push(`Expected 2C2P ${sgd(expected)} vs Hybris paid ${sgd(paid)}`);
    }
    const steps: TallyStep[] = [
        { label: 'Product', value: product, sign: '+', always: true },
        { label: 'Tenant discount', value: tenant, sign: '−' },
        { label: 'CAG discount', value: cag, sign: '−' },
        { label: 'Promo discount', value: promo, sign: '−' },
        { label: skipped ? 'BCRS refunded' : 'BCRS', value: bcrsInFormula, sign: '+', always: originalBcrs > 0.009 || Boolean(entry.bcrsEligible) },
        { label: 'CR', value: cr, sign: '−', always: true },
        { label: skipped ? 'EVS refunded' : 'EVS', value: evs, sign: '−' }
    ];
    if (skipped && originalBcrs > 0.009) {
        steps.push({ label: 'BCRS skipped (deposit)', value: originalBcrs, sign: '+', always: true });
        if (lostBcrsViaCr > 0.009) {
            steps.push({ label: 'Lost BCRS via CR', value: lostBcrsViaCr, sign: '−', always: true });
        }
        if (lostBcrsViaEvs > 0.009) {
            steps.push({ label: 'Lost BCRS via EVS', value: lostBcrsViaEvs, sign: '−', always: true });
        }
        if (lostBcrsViaAmount > 0.009) {
            steps.push({ label: 'Lost BCRS via 2C2P', value: lostBcrsViaAmount, sign: '−', always: true });
        }
    }
    return {
        product,
        discounts,
        bcrs: bcrsInFormula,
        originalBcrs,
        refundedBcrs,
        skipped,
        skipExplained,
        lostBcrsViaCr,
        lostBcrsViaEvs,
        lostBcrsViaAmount,
        cr,
        crPersisted,
        evs,
        expected,
        paid,
        gap,
        ok,
        pending,
        steps,
        issues
    };
}

export function tallyReturnRequest(request: InspectorReturn): {
    ok: boolean;
    pending: boolean;
    expected: number;
    paid: number;
    gap: number;
    buckets: TallyBucket[];
    issues: string[];
    entries: EntryTally[];
} {
    const rows = request.entries || [];
    const single = rows.length === 1;
    const entries = rows.map(entry => tallyReturnEntry(entry, request, single));
    const lineProduct = round2(entries.reduce((sum, row) => sum + row.product, 0));
    const lineCr = round2(entries.reduce((sum, row) => sum + row.cr, 0));
    const lineEvs = round2(entries.reduce((sum, row) => sum + row.evs, 0));
    const lineEvsOriginal = round2(rows.reduce((sum, entry) => sum + (n(entry.evsOriginal) || n(entry.evs)), 0));
    const lineBcrsOriginal = round2(entries.reduce((sum, row) => sum + row.originalBcrs, 0));
    const lineBcrsRefunded = round2(entries.reduce((sum, row) => sum + row.refundedBcrs, 0));
    const lineLostCr = round2(entries.reduce((sum, row) => sum + row.lostBcrsViaCr, 0));
    const lineLostEvs = round2(entries.reduce((sum, row) => sum + row.lostBcrsViaEvs, 0));
    const lineLostCash = round2(entries.reduce((sum, row) => sum + row.lostBcrsViaAmount, 0));
    const lineLost = round2(lineLostCr + lineLostEvs + lineLostCash);
    const linePaid = round2(entries.reduce((sum, row) => sum + row.paid, 0));
    const skipped = entries.some(row => row.skipped);
    const headerProduct = n(request.entryRefundTotal) || lineProduct;
    const headerCr = n(request.appliedCR);
    const headerEvs = n(request.skytrax);
    const headerBcrs = n(request.bcrs);
    const headerPaid = n(request.refundTotal);
    const expected = expectedReturnCash({
        product: headerProduct,
        tenant: n(request.tenantDiscount) || round2(rows.reduce((sum, entry) => sum + n(entry.tenantDiscount), 0)),
        cag: n(request.cagDiscount) || round2(rows.reduce((sum, entry) => sum + n(entry.cagDiscount), 0)),
        promo: n(request.promoDiscount) || round2(rows.reduce((sum, entry) => sum + n(entry.promoDiscount), 0)),
        bcrs: skipped ? lineBcrsRefunded : lineBcrsOriginal,
        cr: headerCr || lineCr,
        evs: headerEvs || lineEvs,
        delivery: request.deliveryCost
    });
    const paid = headerPaid || linePaid;
    const pending = returnPending(request.status) && paid < 0.009 && expected > 0.009;
    const evsOk = skipped
        ? nearMoney(lineEvs, headerEvs) || nearMoney(lineEvsOriginal, round2(headerEvs + lineLostEvs)) || nearMoney(lineEvsOriginal, headerEvs)
        : nearMoney(lineEvs, headerEvs);
    const buckets: TallyBucket[] = [
        { label: 'Product', lines: lineProduct, header: headerProduct, ok: nearMoney(lineProduct, headerProduct) },
        {
            label: 'CR',
            lines: lineCr,
            header: headerCr,
            ok: nearMoney(lineCr, headerCr),
            note: lineCr - headerCr > 0.009 ? `short ${sgd(round2(lineCr - headerCr))}` : undefined
        },
        {
            label: 'EVS',
            lines: lineEvsOriginal || lineEvs,
            header: headerEvs,
            ok: evsOk,
            note: skipped && lineLostEvs > 0.009
                ? `refunded ${sgd(headerEvs)}; ${sgd(lineLostEvs)} lost with skipped BCRS`
                : undefined
        },
        {
            label: 'BCRS deposit',
            lines: lineBcrsOriginal,
            header: headerBcrs,
            ok: nearMoney(lineBcrsOriginal, headerBcrs)
        },
        {
            label: skipped ? 'BCRS refunded' : 'BCRS',
            lines: lineBcrsRefunded,
            header: n(request.bcrsRefunded) || (skipped ? 0 : headerBcrs),
            ok: skipped || nearMoney(lineBcrsRefunded, n(request.bcrsRefunded) || headerBcrs),
            note: skipped ? 'not refunded' : undefined
        },
        ...(skipped ? [{
            label: 'BCRS skip loss',
            lines: lineLost,
            header: lineBcrsOriginal,
            ok: lineLost < 0.009 || nearMoney(lineLost, lineBcrsOriginal),
            note: [
                lineLostCr > 0.009 ? `CR ${sgd(lineLostCr)}` : null,
                lineLostEvs > 0.009 ? `EVS ${sgd(lineLostEvs)}` : null,
                lineLostCash > 0.009 ? `2C2P ${sgd(lineLostCash)}` : null
            ].filter(Boolean).join(' + ') || 'skipped'
        } as TallyBucket] : []),
        {
            label: '2C2P paid',
            lines: linePaid,
            header: headerPaid,
            ok: nearMoney(linePaid, headerPaid)
        },
        {
            label: 'Expected 2C2P',
            lines: expected,
            header: headerPaid,
            ok: nearMoney(expected, headerPaid),
            note: Math.abs(expected - headerPaid) > 0.009 ? `gap ${sgd(round2(expected - headerPaid))}` : (skipped ? 'BCRS not in refund' : undefined)
        }
    ];
    const issues: string[] = [];
    buckets.filter(bucket => !bucket.ok && (bucket.lines > 0.009 || n(bucket.header) > 0.009)).forEach(bucket => {
        issues.push(`${bucket.label}: entries ${sgd(bucket.lines)} vs return ${sgd(bucket.header)}${bucket.note ? ` · ${bucket.note}` : ''}`);
    });
    const ok = buckets.every(bucket => bucket.ok || (bucket.lines < 0.009 && n(bucket.header) < 0.009))
        && entries.every(entry => entry.ok || entry.pending);
    return { ok, pending, expected, paid, gap: round2(expected - paid), buckets, issues: [...new Set(issues)], entries };
}
