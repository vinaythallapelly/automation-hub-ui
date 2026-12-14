import { CheckoutType, CHECKOUT_TYPES, NON_TRAVELLER_POINTS, TRAVELLER_POINTS } from '../../commerce/commerceApi';

/** Distinct CIAM users that may run Playwright at the same time. Extra users wait. */
export const PLACE_ORDER_MAX_PARALLEL_USERS = 20;

export type ShopperFamily = 'tr' | 'nt';

export function shopperFamily(type: CheckoutType | string | undefined): ShopperFamily {
    const value = String(type || '').toUpperCase();
    return value === 'LANDSIDE' || value === 'HOMEDELIVERYNONTRAVELLER' ? 'nt' : 'tr';
}

export function familyCheckoutTypes(family: ShopperFamily): CheckoutType[] {
    return family === 'nt'
        ? [...NON_TRAVELLER_POINTS]
        : [...TRAVELLER_POINTS];
}

export function orderFamily(lines: Array<{ checkoutType?: CheckoutType }>): ShopperFamily | null {
    const first = lines.find(line => line.checkoutType);
    return first?.checkoutType ? shopperFamily(first.checkoutType) : null;
}

export function allowedCheckoutTypes(lines: Array<{ checkoutType?: CheckoutType }>): CheckoutType[] {
    const family = orderFamily(lines);
    return family ? familyCheckoutTypes(family) : [...CHECKOUT_TYPES];
}

export function lineCheckoutOptions(line: PlaceProduct, index: number, lead?: PlaceProduct): CheckoutType[] {
    const eligible = (line.eligibleTypes || []).filter((type): type is CheckoutType =>
        (CHECKOUT_TYPES as readonly string[]).includes(type));
    const base = eligible.length ? eligible : (line.checkoutType ? [line.checkoutType] : []);
    if (index === 0) {
        return base;
    }
    const family = shopperFamily(lead?.checkoutType || line.checkoutType);
    return base.filter(type => shopperFamily(type) === family);
}

export function mixedShopperError(lines: Array<{ checkoutType?: CheckoutType }>): string | null {
    const families = new Set(lines.map(line => shopperFamily(line.checkoutType)));
    if (families.has('tr') && families.has('nt')) {
        return 'One order cannot mix traveller and non-traveller. Traveller: arrival, departure, SG delivery (traveller). Non-traveller: SG delivery (non-traveller), landside. Use a second order for the other shopper.';
    }
    return null;
}

export const PLACE_PAYMENTS = [
    { id: 'ATOME', label: 'Atome (default)' },
    { id: 'creditcard', label: 'Credit card (2C2P)' },
    { id: 'GRABPAY', label: 'GrabPay' },
    { id: 'SHOPBACK', label: 'Shopback' }
] as const;

export type PlaceCustomer = {
    id: string;
    email: string;
    password: string;
    accessToken: string;
    hasPassword?: boolean;
    hasToken?: boolean;
};

export type PlaceProduct = {
    id: string;
    code: string;
    offerCode: string;
    name: string;
    image?: string;
    price?: string;
    qty: number;
    checkoutType: CheckoutType;
    /** PDP channelPrices for this variant. Dropdown only lists these (intersected with TR/NT for line 2+). */
    eligibleTypes?: CheckoutType[];
};

export type PlaceConsignment = {
    id: string;
    checkoutType: CheckoutType;
    flightNumber: string;
    flightDate: string;
    collectionDate: string;
    collectionSlot: string;
    collectionCode: string;
    contactNumber: string;
    products: PlaceProduct[];
};

export type PlaceOrderDraft = {
    id: string;
    expanded: boolean;
    userSource: 'current' | 'account';
    email: string;
    password: string;
    accessToken: string;
    copies: number;
    paymentType: string;
    fallbackPaymentType: string;
    voucherCodes: string;
    crMode: 'off' | 'max' | 'amount';
    crAmount: number;
    evsMode: 'off' | 'max' | 'amount';
    evsAmount: number;
    consignments: PlaceConsignment[];
};

export function nid(prefix: string) {
    return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function plusDays(days: number) {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 10);
}

export function emptyConsignment(checkoutType: CheckoutType = 'HOMEDELIVERYNONTRAVELLER'): PlaceConsignment {
    return {
        id: nid('c'),
        checkoutType,
        flightNumber: 'SQ',
        flightDate: plusDays(5),
        collectionDate: '',
        collectionSlot: '',
        collectionCode: '',
        contactNumber: '81212447',
        products: []
    };
}

export function customerCanPlace(customer: {
    email?: string;
    password?: string;
    accessToken?: string;
    hasPassword?: boolean;
    hasToken?: boolean;
} | null | undefined): boolean {
    return Boolean(customer?.email?.trim() && (
        customer.password?.trim()
        || customer.accessToken?.trim()
        || customer.hasPassword
        || customer.hasToken
    ));
}

export function emptyCustomer(): PlaceCustomer {
    return { id: nid('u'), email: '', password: '', accessToken: '', hasPassword: false, hasToken: false };
}

export function emptyOrder(customer?: PlaceCustomer): PlaceOrderDraft {
    return {
        id: nid('o'),
        expanded: true,
        userSource: 'account',
        email: customer?.email || '',
        password: customer?.password || '',
        accessToken: customer?.accessToken || '',
        copies: 1,
        paymentType: 'ATOME',
        fallbackPaymentType: 'creditcard',
        voucherCodes: '',
        crMode: 'off',
        crAmount: 10,
        evsMode: 'off',
        evsAmount: 10,
        consignments: []
    };
}

export function orderLines(order: PlaceOrderDraft): PlaceProduct[] {
    return order.consignments.flatMap(consignment =>
        consignment.products.map(product => ({
            ...product,
            checkoutType: product.checkoutType || consignment.checkoutType
        }))
    );
}

export function withOrderLines(order: PlaceOrderDraft, lines: PlaceProduct[]): PlaceOrderDraft {
    const grouped = new Map<CheckoutType, PlaceProduct[]>();
    lines.forEach(line => {
        const type = line.checkoutType || 'HOMEDELIVERYNONTRAVELLER';
        const list = grouped.get(type) || [];
        list.push({ ...line, checkoutType: type });
        grouped.set(type, list);
    });
    const consignments = [...grouped.entries()].map(([checkoutType, products]) => ({
        ...emptyConsignment(checkoutType),
        products
    }));
    return { ...order, consignments };
}

export function needsFlight(type: CheckoutType) {
    return type === 'ARRIVAL' || type === 'DEPARTURE' || type === 'HOMEDELIVERYTRAVELLER';
}

export function nextCheckoutType(used: string[]): CheckoutType {
    return CHECKOUT_TYPES.find(type => !used.includes(type)) || 'HOMEDELIVERYNONTRAVELLER';
}

export function cloneOrder(source: PlaceOrderDraft): PlaceOrderDraft {
    return {
        ...source,
        id: nid('o'),
        expanded: true,
        consignments: source.consignments.map(consignment => ({
            ...consignment,
            id: nid('c'),
            products: consignment.products.map(product => ({
                ...product,
                id: nid('p'),
                checkoutType: product.checkoutType || consignment.checkoutType
            }))
        }))
    };
}
