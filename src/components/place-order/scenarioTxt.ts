import { PlaceCustomer, PlaceOrderDraft } from './model';
import { ScenarioImport, rowsToImport } from './scenarioExcel';

export const SAMPLE_TXT_NAME = 'place-order-scenarios-sample.txt';

const SAMPLE_TXT = `# Place Order scenarios — UTF-8, one product per line
# Upload or paste fills the form. It does NOT place the order.
# Same scenario + email = one order. Same checkoutType under that order = one consignment.
#
# Fields as key=value, separated by ; or |
# Required: email, checkout, offer (or product)
# Optional: scenario, password, token, copies, payment, fallback, voucher,
#           cr, crAmount, evs, evsAmount, qty, flight, flightDate, phone,
#           collection, collectionDate, slot
# checkout: LANDSIDE | ARRIVAL | DEPARTURE | HOMEDELIVERYNONTRAVELLER | HOMEDELIVERYTRAVELLER
# cr / evs: off | max | a number in SGD (SkyTrax must be multiples of 5)
# Password YOUR_CIAM_PASSWORD keeps the password already in CIAM customers.

# Traveller mix — departure + arrival + SG delivery (traveller). Do not mix with landside / NT.
scenario=MIX-TR; email=v9vi99@gmail.com; password=YOUR_CIAM_PASSWORD; checkout=DEPARTURE; offer=offer_46745084; qty=1; flight=SQ; payment=ATOME
scenario=MIX-TR; email=v9vi99@gmail.com; checkout=ARRIVAL; offer=offer_46346152; qty=1; flight=SQ
scenario=MIX-TR; email=v9vi99@gmail.com; checkout=HOMEDELIVERYTRAVELLER; offer=offer_46745084; qty=1; flight=SQ; phone=62988967

# Non-traveller mix — SG delivery (non-traveller) + landside
scenario=MIX-NT; email=v9vi99@gmail.com; password=YOUR_CIAM_PASSWORD; checkout=HOMEDELIVERYNONTRAVELLER; offer=offer_46745084; qty=1; phone=62988967
scenario=MIX-NT; email=v9vi99@gmail.com; checkout=LANDSIDE; offer=offer_46745084; qty=1; phone=81212447

# Traveller home delivery (needs arrival flight)
scenario=HDT; email=thallapellyvinay2022@gmail.com; password=YOUR_CIAM_PASSWORD; checkout=HOMEDELIVERYTRAVELLER; offer=offer_46745084; qty=1; flight=SQ; phone=62988967

# CR max + SkyTrax max (SkyTrax applies in S$5 steps)
scenario=REWARDS; email=thallapellyvinay2022@gmail.com; password=YOUR_CIAM_PASSWORD; checkout=HOMEDELIVERYNONTRAVELLER; offer=offer_46745084; cr=max; evs=max; payment=creditcard
`;

const FIELD_ALIASES: Record<string, string> = {
    checkout: 'checkoutType',
    type: 'checkoutType',
    collectiontype: 'checkoutType',
    offer: 'offerCode',
    product: 'productCode',
    sku: 'productCode',
    name: 'productName',
    pay: 'payment',
    paymenttype: 'payment',
    token: 'accessToken',
    occtoken: 'accessToken',
    usertoken: 'accessToken',
    vouchers: 'voucherCodes',
    voucher: 'voucherCodes',
    phone: 'contactNumber',
    mobile: 'contactNumber',
    flight: 'flightNumber',
    collection: 'collectionCode',
    collectionpoint: 'collectionCode',
    slot: 'collectionSlot',
    user: 'email',
    qty: 'qty',
    quantity: 'qty'
};

export function sampleScenarioText(): string {
    return SAMPLE_TXT;
}

export function downloadSampleTxt() {
    const blob = new Blob([SAMPLE_TXT], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = SAMPLE_TXT_NAME;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

export function importSampleTxt(existingCustomers: PlaceCustomer[]): ScenarioImport {
    return parseScenarioText(SAMPLE_TXT, existingCustomers, SAMPLE_TXT_NAME);
}

export function parseScenarioText(raw: string, existingCustomers: PlaceCustomer[], fileName = 'pasted.txt'): ScenarioImport {
    const lines = String(raw || '').split(/\r?\n/);
    const rows: Record<string, unknown>[] = [];
    let header: string[] | null = null;
    for (const line of lines) {
        const trimmed = stripComment(line).trim();
        if (!trimmed) {
            continue;
        }
        if (!header && isHeaderLine(trimmed)) {
            header = splitCells(trimmed).map(compactKey);
            continue;
        }
        const row = header ? rowFromHeader(header, splitCells(trimmed)) : rowFromFreeform(trimmed);
        if (row) {
            rows.push(row);
        }
    }
    return rowsToImport(fileName, rows, existingCustomers);
}

export async function parseScenarioFile(file: File, existingCustomers: PlaceCustomer[]): Promise<ScenarioImport> {
    const name = file.name.toLowerCase();
    if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
        const { parseScenarioExcel } = await import('./scenarioExcel');
        return parseScenarioExcel(file, existingCustomers);
    }
    return parseScenarioText(await file.text(), existingCustomers, file.name);
}

export function ordersToScenarioText(orders: PlaceOrderDraft[]): string {
    const lines = [
        '# Exported Place Order recipe — one product per line',
        '# Review, then Place order. This file does not place by itself.',
        ''
    ];
    orders.forEach((order, index) => {
        const scenario = `O${index + 1}`;
        order.consignments.forEach(consignment => {
            consignment.products.forEach(product => {
                const parts = [
                    `scenario=${scenario}`,
                    `email=${order.email || ''}`.trim(),
                    order.password ? `password=${order.password}` : '',
                    order.accessToken ? `token=${order.accessToken}` : '',
                    `copies=${Math.max(1, order.copies || 1)}`,
                    `payment=${order.paymentType || 'ATOME'}`,
                    `fallback=${order.fallbackPaymentType || 'creditcard'}`,
                    order.voucherCodes ? `voucher=${order.voucherCodes}` : '',
                    `cr=${order.crMode === 'amount' ? order.crAmount : order.crMode}`,
                    `evs=${order.evsMode === 'amount' ? order.evsAmount : order.evsMode}`,
                    `checkout=${consignment.checkoutType}`,
                    product.offerCode ? `offer=${product.offerCode}` : '',
                    product.code && product.code !== product.offerCode ? `product=${product.code}` : '',
                    product.name ? `name=${product.name}` : '',
                    `qty=${Math.max(1, product.qty || 1)}`,
                    consignment.flightNumber ? `flight=${consignment.flightNumber}` : '',
                    consignment.flightDate ? `flightDate=${consignment.flightDate}` : '',
                    consignment.collectionCode ? `collection=${consignment.collectionCode}` : '',
                    consignment.collectionDate ? `collectionDate=${consignment.collectionDate}` : '',
                    consignment.collectionSlot ? `slot=${consignment.collectionSlot}` : '',
                    consignment.contactNumber ? `phone=${consignment.contactNumber}` : ''
                ].filter(Boolean);
                lines.push(parts.join('; '));
            });
        });
    });
    return `${lines.join('\n')}\n`;
}

function stripComment(line: string) {
    const index = line.indexOf('#');
    if (index < 0) {
        return line;
    }
    return line.slice(0, index);
}

function isHeaderLine(line: string) {
    const cells = splitCells(line).map(compactKey);
    return cells.includes('email') && (cells.includes('checkouttype') || cells.includes('checkout') || cells.includes('offercode') || cells.includes('productcode'));
}

function splitCells(line: string) {
    if (line.includes('\t')) {
        return line.split('\t').map(item => item.trim());
    }
    if (line.includes('|')) {
        return line.split('|').map(item => item.trim());
    }
    if (line.includes(';') && !line.includes('=')) {
        return line.split(';').map(item => item.trim());
    }
    if (/,/.test(line) && !line.includes('=')) {
        return line.split(',').map(item => item.trim());
    }
    return [line.trim()];
}

function rowFromHeader(header: string[], cells: string[]): Record<string, unknown> | null {
    const row: Record<string, unknown> = {};
    header.forEach((name, index) => {
        applyField(row, name, cells[index] || '');
    });
    return Object.keys(row).length ? row : null;
}

function rowFromFreeform(line: string): Record<string, unknown> | null {
    const row: Record<string, unknown> = {};
    const chunks = line.split(/[;|]/).map(item => item.trim()).filter(Boolean);
    chunks.forEach(chunk => {
        const match = chunk.match(/^([A-Za-z][\w]*)\s*[:=]\s*(.*)$/);
        if (match) {
            applyField(row, match[1], match[2].trim());
            return;
        }
        if (chunk.includes('@')) {
            applyField(row, 'email', chunk);
            return;
        }
        if (/^offer_/i.test(chunk)) {
            applyField(row, 'offerCode', chunk);
            return;
        }
        applyField(row, 'checkoutType', chunk);
    });
    return Object.keys(row).length ? row : null;
}

function applyField(row: Record<string, unknown>, rawName: string, rawValue: string) {
    const value = rawValue.trim();
    if (!value) {
        return;
    }
    const compact = compactKey(rawName);
    const mapped = FIELD_ALIASES[compact] || rawName;
    if (compact === 'cr' || compact === 'crmode') {
        applyReward(row, 'cr', value);
        return;
    }
    if (compact === 'evs' || compact === 'evsmode' || compact === 'skytrax') {
        applyReward(row, 'evs', value);
        return;
    }
    row[mapped] = value;
}

function applyReward(row: Record<string, unknown>, kind: 'cr' | 'evs', value: string) {
    const compact = compactKey(value);
    if (compact === 'off' || compact === 'max' || compact === 'amount') {
        row[`${kind}Mode`] = compact;
        return;
    }
    row[`${kind}Mode`] = 'amount';
    row[`${kind}Amount`] = value;
}

function compactKey(value: string) {
    return String(value || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
}
