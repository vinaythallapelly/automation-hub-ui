import { CHECKOUT_TYPES, CheckoutType } from '../../api/commerceApi';
import {
    PLACE_PAYMENTS,
    PlaceCustomer,
    PlaceOrderDraft,
    emptyConsignment,
    emptyCustomer,
    emptyOrder,
    nid
} from './model';

export const SAMPLE_EXCEL_PATH = '/place-order-scenarios-sample.xlsx';

export type ScenarioImport = {
    fileName: string;
    customers: PlaceCustomer[];
    orders: PlaceOrderDraft[];
    warnings: string[];
    summary: string;
};

const CHECKOUT_ALIASES: Record<string, CheckoutType> = {
    landside: 'LANDSIDE',
    landsidepickup: 'LANDSIDE',
    landside_pickup: 'LANDSIDE',
    arrival: 'ARRIVAL',
    departure: 'DEPARTURE',
    homedelivery: 'HOMEDELIVERYNONTRAVELLER',
    homedeliverynontraveller: 'HOMEDELIVERYNONTRAVELLER',
    homedeliverynontraveler: 'HOMEDELIVERYNONTRAVELLER',
    hdnt: 'HOMEDELIVERYNONTRAVELLER',
    nontraveller: 'HOMEDELIVERYNONTRAVELLER',
    nontraveler: 'HOMEDELIVERYNONTRAVELLER',
    homedeliverytraveller: 'HOMEDELIVERYTRAVELLER',
    homedeliverytraveler: 'HOMEDELIVERYTRAVELLER',
    hdt: 'HOMEDELIVERYTRAVELLER',
    sgdelivery: 'HOMEDELIVERYTRAVELLER'
};

const PAYMENT_ALIASES: Record<string, string> = {
    atome: 'ATOME',
    creditcard: 'creditcard',
    credit_card: 'creditcard',
    '2c2p': 'creditcard',
    card: 'creditcard',
    grabpay: 'GRABPAY',
    grab: 'GRABPAY',
    shopback: 'SHOPBACK'
};

const PLACEHOLDER_PASSWORD = /^(your_ciam_password|change_me|changeme|password|xxx+|todo)?$/i;

export const SCENARIO_COLUMNS = [
    'scenario',
    'email',
    'password',
    'accessToken',
    'copies',
    'payment',
    'fallback',
    'voucherCodes',
    'crMode',
    'crAmount',
    'evsMode',
    'evsAmount',
    'checkoutType',
    'productCode',
    'offerCode',
    'productName',
    'qty',
    'flightNumber',
    'flightDate',
    'collectionCode',
    'collectionDate',
    'collectionSlot',
    'contactNumber'
] as const;

export const SAMPLE_SCENARIO_ROWS: Record<string, string | number>[] = [
    {
        scenario: 'W1',
        email: 'v9vi99@gmail.com',
        password: 'YOUR_CIAM_PASSWORD',
        copies: 1,
        payment: 'ATOME',
        fallback: 'creditcard',
        voucherCodes: '',
        crMode: 'off',
        crAmount: '',
        evsMode: 'off',
        evsAmount: '',
        checkoutType: 'LANDSIDE',
        productCode: '',
        offerCode: 'offer_46745084',
        productName: 'UAT landside SKU',
        qty: 1,
        flightNumber: '',
        flightDate: '',
        collectionCode: '',
        collectionDate: '',
        collectionSlot: '',
        contactNumber: '81212447'
    },
    {
        scenario: 'W2',
        email: 'thallapellyvinay2022@gmail.com',
        password: 'YOUR_CIAM_PASSWORD',
        copies: 1,
        payment: 'ATOME',
        fallback: 'creditcard',
        voucherCodes: '',
        crMode: 'off',
        crAmount: '',
        evsMode: 'off',
        evsAmount: '',
        checkoutType: 'ARRIVAL',
        productCode: '',
        offerCode: 'offer_46346152',
        productName: 'UAT arrival SKU',
        qty: 1,
        flightNumber: 'SQ',
        flightDate: '',
        collectionCode: '',
        collectionDate: '',
        collectionSlot: '',
        contactNumber: ''
    },
    {
        scenario: 'W2',
        email: 'thallapellyvinay2022@gmail.com',
        password: 'YOUR_CIAM_PASSWORD',
        copies: 1,
        payment: 'ATOME',
        fallback: 'creditcard',
        voucherCodes: '',
        crMode: 'off',
        crAmount: '',
        evsMode: 'off',
        evsAmount: '',
        checkoutType: 'DEPARTURE',
        productCode: '',
        offerCode: 'offer_46745084',
        productName: 'UAT departure SKU',
        qty: 1,
        flightNumber: 'SQ',
        flightDate: '',
        collectionCode: '',
        collectionDate: '',
        collectionSlot: '',
        contactNumber: ''
    },
    {
        scenario: 'W3',
        email: 'v9vi99@gmail.com',
        password: 'YOUR_CIAM_PASSWORD',
        copies: 1,
        payment: 'ATOME',
        fallback: 'creditcard',
        voucherCodes: '',
        crMode: 'off',
        crAmount: '',
        evsMode: 'off',
        evsAmount: '',
        checkoutType: 'HOMEDELIVERYNONTRAVELLER',
        productCode: '',
        offerCode: 'offer_46745084',
        productName: 'UAT home-delivery SKU',
        qty: 1,
        flightNumber: '',
        flightDate: '',
        collectionCode: '',
        collectionDate: '',
        collectionSlot: '',
        contactNumber: '62988967'
    }
];

type SheetRow = Record<string, unknown>;

export function isPlaceholderPassword(value: string | undefined): boolean {
    return PLACEHOLDER_PASSWORD.test((value || '').trim());
}

export function mergeImportedCustomers(existing: PlaceCustomer[], incoming: PlaceCustomer[]): PlaceCustomer[] {
    const byEmail = new Map<string, PlaceCustomer>();
    existing.forEach(customer => {
        const key = customer.email.trim().toLowerCase();
        if (key) {
            byEmail.set(key, customer);
        }
    });
    incoming.forEach(customer => {
        const email = customer.email.trim();
        if (!email) {
            return;
        }
        const key = email.toLowerCase();
        const previous = byEmail.get(key);
        if (previous) {
            byEmail.set(key, {
                ...previous,
                email,
                password: isPlaceholderPassword(customer.password) ? previous.password : (customer.password || previous.password),
                accessToken: customer.accessToken?.trim() || previous.accessToken
            });
            return;
        }
        byEmail.set(key, {
            ...emptyCustomer(),
            email,
            password: isPlaceholderPassword(customer.password) ? '' : customer.password,
            accessToken: customer.accessToken || ''
        });
    });
    const merged = [...byEmail.values()];
    return merged.length ? merged : [emptyCustomer()];
}

export function applyImportedPasswords(orders: PlaceOrderDraft[], customers: PlaceCustomer[]): PlaceOrderDraft[] {
    return orders.map(order => {
        const match = customers.find(item => item.email.trim().toLowerCase() === order.email.trim().toLowerCase());
        if (!match) {
            return order;
        }
        return {
            ...order,
            userSource: 'account',
            email: match.email,
            password: match.password || (isPlaceholderPassword(order.password) ? '' : order.password),
            accessToken: match.accessToken || order.accessToken
        };
    });
}

export function importSampleScenarios(existingCustomers: PlaceCustomer[]): ScenarioImport {
    return rowsToImport('place-order-scenarios-sample.xlsx', SAMPLE_SCENARIO_ROWS, existingCustomers);
}

export async function parseScenarioExcel(file: File, existingCustomers: PlaceCustomer[]): Promise<ScenarioImport> {
    const XLSX = await import('xlsx');
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
    const scenarioSheet = findScenarioSheet(XLSX, workbook);
    const customerSheet = pickSheet(workbook.SheetNames, /customer/i);
    if (!scenarioSheet) {
        throw new Error('Excel has no worksheet.');
    }
    const scenarioRows = XLSX.utils.sheet_to_json<SheetRow>(workbook.Sheets[scenarioSheet], { defval: '', raw: false });
    const customerRows = customerSheet
        ? XLSX.utils.sheet_to_json<SheetRow>(workbook.Sheets[customerSheet], { defval: '', raw: false })
        : [];
    return rowsToImport(file.name, [...customerRowsAsLines(customerRows), ...scenarioRows], existingCustomers);
}

export async function downloadSampleExcel() {
    try {
        const XLSX = await import('xlsx');
        const workbook = XLSX.utils.book_new();
        const readme = XLSX.utils.aoa_to_sheet(readmeRows());
        const scenarios = XLSX.utils.json_to_sheet(SAMPLE_SCENARIO_ROWS);
        const customers = XLSX.utils.json_to_sheet(sampleCustomerRows());
        XLSX.utils.book_append_sheet(workbook, readme, 'README');
        XLSX.utils.book_append_sheet(workbook, scenarios, 'Scenarios');
        XLSX.utils.book_append_sheet(workbook, customers, 'Customers');
        XLSX.writeFile(workbook, 'place-order-scenarios-sample.xlsx');
    } catch {
        const link = document.createElement('a');
        link.href = SAMPLE_EXCEL_PATH;
        link.download = 'place-order-scenarios-sample.xlsx';
        document.body.appendChild(link);
        link.click();
        link.remove();
    }
}

function sampleCustomerRows() {
    const seen = new Map<string, string>();
    SAMPLE_SCENARIO_ROWS.forEach(row => {
        const email = String(row.email || '').trim();
        if (email && !seen.has(email.toLowerCase())) {
            seen.set(email.toLowerCase(), String(row.password || ''));
        }
    });
    return [...seen.entries()].map(([email, password]) => ({ email, password }));
}

function readmeRows(): string[][] {
    return [
        ['Place Order Excel'],
        ['One row per product. Same scenario + email = one order. Same checkoutType under that order = one consignment.'],
        ['Upload fills the Place Order page. Review customers, products, and payment, then click Place order. Upload does not place by itself.'],
        ['Leave landside collectionCode / collectionDate / collectionSlot blank — the hub maps them from GET getDeliveryOptions.'],
        ['If password is YOUR_CIAM_PASSWORD or blank, the page keeps the password already in CIAM customers.'],
        ['checkoutType values: LANDSIDE, ARRIVAL, DEPARTURE, HOMEDELIVERYNONTRAVELLER, HOMEDELIVERYTRAVELLER'],
        ['payment values: ATOME, creditcard, GRABPAY, SHOPBACK'],
        ['offerCode is preferred. productCode alone is fine — OCC resolves the offer for that checkout type.'],
        ['Optional Customers sheet: email, password. Used when Scenarios rows omit passwords.']
    ];
}

function findScenarioSheet(XLSX: { utils: { sheet_to_json: (sheet: unknown, opts?: object) => unknown[] } }, workbook: { SheetNames: string[]; Sheets: Record<string, unknown> }) {
    const preferred = pickSheet(workbook.SheetNames, /scenario/i);
    if (preferred) {
        return preferred;
    }
    for (const name of workbook.SheetNames) {
        if (/readme|help|instruction|customer/i.test(name)) {
            continue;
        }
        const matrix = XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: '' }) as unknown[][];
        const header = (matrix[0] || []).map(value => key(String(value || '')));
        if (header.some(item => item.includes('checkout') || item === 'scenario' || item.includes('offercode') || item === 'productcode')) {
            return name;
        }
    }
    return workbook.SheetNames.find(name => !/readme|help|instruction/i.test(name)) || workbook.SheetNames[0];
}

function pickSheet(names: string[], pattern: RegExp) {
    return names.find(name => pattern.test(name) && !/readme|help|instruction/i.test(name));
}

function customerRowsAsLines(rows: SheetRow[]): SheetRow[] {
    return rows.map(row => ({
        scenario: cell(row, 'scenario') || `customer-${cell(row, 'email')}`,
        email: cell(row, 'email'),
        password: cell(row, 'password'),
        accessToken: cell(row, 'accesstoken', 'token', 'occtoken', 'ciamtoken')
    })).filter(row => cell(row, 'email'));
}

export function rowsToImport(fileName: string, rows: SheetRow[], existingCustomers: PlaceCustomer[]): ScenarioImport {
    const warnings: string[] = [];
    const importedCustomers: PlaceCustomer[] = [];
    const orderMap = new Map<string, PlaceOrderDraft>();

    rows.forEach((raw, index) => {
        const row = normalizeRow(raw);
        const email = cell(row, 'email', 'ciamemail', 'user', 'uid');
        const password = cell(row, 'password', 'ciampassword');
        const accessToken = cell(row, 'accesstoken', 'token', 'occtoken', 'ciamtoken', 'usertoken');
        if (email && !importedCustomers.some(item => item.email.trim().toLowerCase() === email.toLowerCase())) {
            importedCustomers.push({
                ...emptyCustomer(),
                email,
                password: isPlaceholderPassword(password) ? '' : password,
                accessToken
            });
        }
        const checkoutType = parseCheckoutType(cell(row, 'checkouttype', 'collectiontype', 'type'));
        const productCode = cell(row, 'productcode', 'sku', 'mpn', 'code');
        const offerCode = cell(row, 'offercode', 'offer');
        if (!checkoutType && !productCode && !offerCode) {
            return;
        }
        if (!checkoutType) {
            warnings.push(`Row ${index + 2}: missing checkoutType.`);
            return;
        }
        if (!productCode && !offerCode) {
            warnings.push(`Row ${index + 2} (${checkoutType}): missing productCode or offerCode.`);
            return;
        }
        if (!email) {
            warnings.push(`Row ${index + 2}: missing email.`);
            return;
        }
        const scenario = cell(row, 'scenario', 'order', 'name') || email;
        const orderKey = `${scenario.toLowerCase()}|${email.toLowerCase()}`;
        let order = orderMap.get(orderKey);
        if (!order) {
            if (orderMap.size >= 10) {
                warnings.push(`Skipped ${scenario} — max 10 order blocks.`);
                return;
            }
            order = {
                ...emptyOrder(),
                expanded: orderMap.size === 0,
                userSource: 'account',
                email,
                password: isPlaceholderPassword(password) ? '' : password,
                accessToken,
                copies: Math.max(1, Math.min(10, intValue(row, 'copies', 1))),
                paymentType: parsePayment(cell(row, 'payment', 'paymenttype'), 'ATOME'),
                fallbackPaymentType: parsePayment(cell(row, 'fallback', 'fallbackpaymenttype'), 'creditcard'),
                voucherCodes: cell(row, 'vouchercodes', 'vouchers', 'voucher'),
                crMode: parseRewardMode(cell(row, 'crmode')),
                crAmount: intValue(row, 'cramount', 10),
                evsMode: parseRewardMode(cell(row, 'evsmode')),
                evsAmount: intValue(row, 'evsamount', 10),
                consignments: []
            };
            orderMap.set(orderKey, order);
        }
        const consignmentKey = checkoutType;
        let consignment = order.consignments.find(item => item.checkoutType === consignmentKey);
        if (!consignment) {
            const base = emptyConsignment(checkoutType);
            consignment = {
                ...base,
                id: nid('c'),
                checkoutType,
                flightNumber: cell(row, 'flightnumber', 'flight') || (needsFlight(checkoutType) ? 'SQ' : ''),
                flightDate: excelDate(cell(row, 'flightdate')) || base.flightDate,
                collectionCode: cell(row, 'collectioncode', 'collectionpoint'),
                collectionDate: excelDate(cell(row, 'collectiondate')),
                collectionSlot: cell(row, 'collectionslot', 'slot'),
                contactNumber: cell(row, 'contactnumber', 'phone', 'mobile') || (checkoutType === 'LANDSIDE' ? '81212447' : ''),
                products: []
            };
            order.consignments.push(consignment);
        }
        const productId = offerCode || productCode;
        if (!consignment.products.some(item => item.offerCode === offerCode && item.code === (productCode || offerCode))) {
            consignment.products.push({
                id: nid('p'),
                code: productCode || offerCode,
                offerCode: offerCode || productCode,
                name: cell(row, 'productname', 'name') || productId,
                qty: Math.max(1, intValue(row, 'qty', 1) || intValue(row, 'quantity', 1)),
                checkoutType
            });
        }
    });

    const customers = mergeImportedCustomers(existingCustomers, importedCustomers);
    const orders = applyImportedPasswords([...orderMap.values()].map((order, index) => ({
        ...order,
        expanded: index === 0
    })), customers);
    if (orders.length === 0) {
        throw new Error('No scenario rows found. Need checkoutType plus productCode or offerCode.');
    }
    const consignments = orders.reduce((sum, order) => sum + order.consignments.length, 0);
    const products = orders.reduce((sum, order) => sum + order.consignments.reduce((inner, item) => inner + item.products.length, 0), 0);
    const names = orders.map(order => {
        const types = order.consignments.map(item => item.checkoutType).join('+');
        return `${order.email} · ${types}`;
    });
    return {
        fileName,
        customers,
        orders,
        warnings,
        summary: `${orders.length} order${orders.length === 1 ? '' : 's'} · ${consignments} consignment${consignments === 1 ? '' : 's'} · ${products} product${products === 1 ? '' : 's'} · ${customers.filter(item => item.email.trim()).length} customer${customers.filter(item => item.email.trim()).length === 1 ? '' : 's'}. ${names.join(' · ')}`
    };
}

function needsFlight(type: CheckoutType) {
    return type === 'ARRIVAL' || type === 'DEPARTURE' || type === 'HOMEDELIVERYTRAVELLER';
}

function parseCheckoutType(raw: string): CheckoutType | '' {
    const compact = key(raw);
    if (!compact) {
        return '';
    }
    const exact = CHECKOUT_TYPES.find(type => type.toLowerCase() === compact);
    if (exact) {
        return exact;
    }
    return CHECKOUT_ALIASES[compact] || '';
}

function parsePayment(raw: string, fallback: string) {
    const compact = key(raw);
    if (!compact) {
        return fallback;
    }
    const exact = PLACE_PAYMENTS.find(item => item.id.toLowerCase() === compact);
    if (exact) {
        return exact.id;
    }
    return PAYMENT_ALIASES[compact] || fallback;
}

function parseRewardMode(raw: string): 'off' | 'max' | 'amount' {
    const compact = key(raw);
    if (compact === 'max' || compact === 'amount') {
        return compact;
    }
    return 'off';
}

function normalizeRow(row: SheetRow): SheetRow {
    const next: SheetRow = {};
    Object.entries(row || {}).forEach(([header, value]) => {
        next[key(header)] = value;
    });
    return next;
}

function cell(row: SheetRow, ...names: string[]) {
    for (const name of names) {
        const value = row[key(name)];
        if (value == null) {
            continue;
        }
        const text = typeof value === 'string' ? value.trim() : String(value).trim();
        if (text && text !== 'undefined' && text !== 'null') {
            return text;
        }
    }
    return '';
}

function intValue(row: SheetRow, name: string, fallback: number) {
    const raw = cell(row, name);
    if (!raw) {
        return fallback;
    }
    const number = Number(String(raw).replace(/[^\d.-]/g, ''));
    return Number.isFinite(number) ? Math.floor(number) : fallback;
}

function excelDate(raw: string) {
    if (!raw) {
        return '';
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
        return raw.slice(0, 10);
    }
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime()) && /[a-z]/i.test(raw)) {
        return parsed.toISOString().slice(0, 10);
    }
    const serial = Number(raw);
    if (Number.isFinite(serial) && serial > 20000 && serial < 80000) {
        const date = new Date(Math.round((serial - 25569) * 86400 * 1000));
        return date.toISOString().slice(0, 10);
    }
    return '';
}

function key(value: string) {
    return String(value || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
}
