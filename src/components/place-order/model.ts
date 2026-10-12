import { CheckoutType, CHECKOUT_TYPES } from '../../api/commerceApi';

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
};

export type PlaceProduct = {
    id: string;
    code: string;
    offerCode: string;
    name: string;
    image: string;
    price?: string;
    qty: number;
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

export function customerCanPlace(customer: { email?: string; password?: string; accessToken?: string } | null | undefined): boolean {
    return Boolean(customer?.email?.trim() && (customer.password?.trim() || customer.accessToken?.trim()));
}

export function emptyCustomer(): PlaceCustomer {
    return { id: nid('u'), email: '', password: '', accessToken: '' };
}

export function emptyOrder(customer?: PlaceCustomer): PlaceOrderDraft {
    return {
        id: nid('o'),
        expanded: true,
        userSource: customer?.email ? 'account' : 'current',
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
        consignments: [emptyConsignment()]
    };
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
            products: consignment.products.map(product => ({ ...product, id: nid('p') }))
        }))
    };
}
