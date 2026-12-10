import { HacFilePayload } from '../../api/hacFileApi';
import { parseCsv } from './lmsXmlCdiDocs';

export type FileChannel = 'Sales' | 'Return' | 'Customer' | 'Master' | 'Merchant';
export type FileFormat = 'xml' | 'txt' | 'cdi';

export type FieldDoc = {
    label: string;
    hybris: string;
    formula: string;
};

export function fileBlob(file: HacFilePayload): string {
    return `${file.kind || ''} ${file.name || ''} ${file.s3 || ''}`.toUpperCase();
}

export function isS3Uri(file: HacFilePayload): boolean {
    return String(file.s3 || '').startsWith('s3://') || Boolean(file.s3Bucket);
}

export function s3Trail(file: HacFilePayload): string {
    const bucket = file.s3Bucket || '';
    const folder = file.s3Folder || '';
    const key = file.s3Key || '';
    const name = key.includes('/') ? key.slice(key.lastIndexOf('/') + 1) : (key || file.name || '');
    if (bucket && folder) {
        return `${bucket} → ${folder}${name && !folder.endsWith(name) ? ` → ${name}` : ''}`;
    }
    if (bucket && key) {
        return `${bucket} → ${key}`;
    }
    const s3 = file.s3 || '';
    if (s3.startsWith('s3://')) {
        return s3.slice('s3://'.length).split('/').filter(Boolean).join(' → ');
    }
    return '';
}

export function fileChannel(file: HacFilePayload): FileChannel {
    const blob = fileBlob(file);
    if (blob.includes('MERCHANT_SALES') || blob.includes('MERCHANT SALES')) {
        return 'Merchant';
    }
    if (blob.includes('MASTER_SALES') || blob.includes('MASTER SALES')) {
        return 'Master';
    }
    if (blob.includes('CUSTOMER')) {
        return 'Customer';
    }
    if (blob.includes('REFUND') || blob.includes('RETURN') || blob.includes('CANCEL')) {
        return 'Return';
    }
    return 'Sales';
}

export function fileFormat(file: HacFilePayload): FileFormat {
    const blob = fileBlob(file);
    if (blob.includes('XML') || (file.name || '').toLowerCase().endsWith('.xml')) {
        return 'xml';
    }
    if (blob.includes('CDI') || blob.includes('CSV') || (file.name || '').toLowerCase().endsWith('.csv')) {
        return 'cdi';
    }
    return 'txt';
}

export function formatLabel(format: FileFormat): string {
    if (format === 'xml') {
        return 'XML';
    }
    if (format === 'cdi') {
        return 'CDI';
    }
    return 'TXT';
}

export function displayName(file: HacFilePayload): string {
    const raw = (file.name || '').replace(/%20/g, ' ').replace(/\s+/g, ' ').trim();
    if (raw && raw.length <= 120 && !raw.includes('###') && !/truncated=/i.test(raw)) {
        return raw;
    }
    const s3 = file.s3 || '';
    const slash = s3.lastIndexOf('/');
    return slash >= 0 ? s3.substring(slash + 1) : (raw.slice(0, 80) || 'file');
}

export function fileHeading(file: HacFilePayload): string {
    const channel = fileChannel(file);
    if (channel === 'Master') {
        return 'Master sales';
    }
    if (channel === 'Merchant') {
        return 'Merchant sales';
    }
    return `${channel} ${formatLabel(fileFormat(file))}`;
}

export function catalogFiles(files: HacFilePayload[]): HacFilePayload[] {
    const xmlTxt: HacFilePayload[] = [];
    const cdi: HacFilePayload[] = [];
    for (const file of files) {
        if (!displayName(file) || displayName(file).length > 200) {
            continue;
        }
        if (fileFormat(file) === 'cdi') {
            cdi.push(file);
        } else {
            xmlTxt.push(file);
        }
    }
    const order = (file: HacFilePayload) => {
        const format = fileFormat(file);
        const channel = fileChannel(file);
        const formatRank = format === 'xml' ? 0 : 1;
        const channelRank = channel === 'Sales' ? 0 : channel === 'Return' ? 1 : channel === 'Master' ? 2 : channel === 'Merchant' ? 3 : 4;
        return formatRank * 10 + channelRank;
    };
    xmlTxt.sort((a, b) => order(a) - order(b) || displayName(a).localeCompare(displayName(b)));
    const cdiByKind = new Map<string, HacFilePayload[]>();
    for (const file of cdi) {
        const key = String(file.kind || fileHeading(file)).toUpperCase();
        const group = cdiByKind.get(key) || [];
        group.push(file);
        cdiByKind.set(key, group);
    }
    const cdiOut: HacFilePayload[] = [];
    for (const group of cdiByKind.values()) {
        if (group.length === 1) {
            cdiOut.push(group[0]);
            continue;
        }
        cdiOut.push({
            kind: group[0].kind || 'CDI',
            name: group.map(displayName).filter((name, index, all) => all.indexOf(name) === index).join(' + ') || 'CDI report',
            s3: group.map(file => file.s3).filter(Boolean).join(' | '),
            s3Bucket: group.find(file => file.s3Bucket)?.s3Bucket,
            s3Folder: group.find(file => file.s3Folder)?.s3Folder,
            s3Key: group.map(file => file.s3Key).filter(Boolean).join(' | '),
            s3Endpoint: group.find(file => file.s3Endpoint)?.s3Endpoint,
            truncated: group.some(file => file.truncated),
            existsOnS3: group.some(file => file.existsOnS3),
            content: mergeCdi(group),
            bytes: group.reduce((sum, file) => sum + (file.bytes || 0), 0)
        });
    }
    return [...xmlTxt, ...cdiOut];
}

function mergeCdi(files: HacFilePayload[]): string {
    const tables = files.map(file => parseCsv(file.content || '')).filter(rows => rows.length);
    if (!tables.length) {
        return '';
    }
    const header: string[] = [];
    const seen = new Set<string>();
    const takeHeader = (value: string, fallback: string) => {
        const name = value.replace(/^\uFEFF/, '').trim() || fallback;
        const key = name.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            header.push(name);
        }
    };
    for (const table of tables) {
        const width = Math.max(...table.map(row => row.length), table[0].length);
        for (let i = 0; i < width; i += 1) {
            takeHeader(table[0][i] || '', `Column ${i + 1}`);
        }
    }
    const rows = [header];
    for (const table of tables) {
        const sourceHeader = table[0].map(cell => cell.replace(/^\uFEFF/, '').trim());
        for (const row of table.slice(1)) {
            rows.push(header.map((col, index) => {
                const fromName = sourceHeader.findIndex(name => name.toLowerCase() === col.toLowerCase());
                if (fromName >= 0) {
                    return row[fromName] ?? '';
                }
                const numbered = /^Column (\d+)$/i.exec(col);
                if (numbered) {
                    return row[Number(numbered[1]) - 1] ?? '';
                }
                return row[index] ?? '';
            }));
        }
    }
    return rows.map(row => row.map(cell => /[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell).join(',')).join('\n');
}

function d(label: string, hybris: string, formula: string): FieldDoc {
    return { label, hybris, formula };
}

const UNUSED = (record: string, index: number): FieldDoc => d(
    `Reserved column ${index + 1}`,
    `CagLMSSalesCommand record ${record}`,
    `Empty placeholder the LMS TXT writer still emits for record ${record}.`
);

const TXT_BY_RECORD: Record<string, FieldDoc[]> = {
    '1-OPENED': [
        d('Record type', 'CagLMSSalesCommand.createRowsForFileStat', 'Always 1. OPENED starts the shop TXT file; CLOSED ends it.'),
        d('File command', 'LMS.FILE_OPEN_COMMAND', 'OPENED for the file header row.'),
        d('LMS tenant', 'Shop.lmsTenantNo', 'Merchant LMS tenant number (S3 folder / file key).'),
        d('POS id', 'LMS customConfigs POS_ID', 'LMS POS id from the shop integration config.'),
        d('Mirakl order id', 'ConsignmentEntry.miraklOrderId (lastProcessedMiraklOrderID)', 'Marketplace order id stamped on the consignment entry.'),
        d('Transaction file number', 'transactionFileNumber', 'LMS sequence number for this TXT file.'),
        d('File date', 'transactionFileDate', 'Business date of the TXT file (yyyyMMdd).'),
        d('File time', 'transactionFileTime', 'File create time (HH:mm:ss).'),
        d('Create user', 'LMS.FILE_CREATION_USER', 'Usually sys.'),
        d('Sale date', 'ConsignmentEntry.creationtime / TRANSACTION_SALE_DATE', 'Consignment creation date written as the sale date.'),
        d('Receipt number', 'ConsignmentEntry.lmsReceiptNumber', 'LMS receipt for this sale (refund uses lmsRefundReceiptNumber).')
    ],
    '1-CLOSED': [
        d('Record type', 'CagLMSSalesCommand.createRowsForDefault / createRowsForFileEnd', 'Always 1. CLOSED is the file trailer.'),
        d('File command', 'LMS.FILE_CLOSED_COMMAND', 'CLOSED ends the shop TXT file.'),
        d('LMS tenant', 'Shop.lmsTenantNo', 'Merchant LMS tenant number.'),
        d('POS id', 'LMS customConfigs POS_ID', 'LMS POS id from the shop integration config.'),
        d('Mirakl order id', 'lastProcessedMiraklOrderID', 'Marketplace order id for the last processed consignment/return.'),
        d('Transaction file number', 'transactionFileNumber', 'Same sequence as the OPENED row.'),
        d('File date', 'transactionFileDate', 'Business date of the TXT file (yyyyMMdd).'),
        d('File time', 'transactionFileTime', 'File create time (HH:mm:ss).'),
        d('Create user', 'LMS.FILE_CREATION_USER', 'Usually sys.'),
        d('Close date', 'ConsignmentEntry.creationtime / ReturnEntry.creationtime', 'Entry create date on CLOSE (DATE_FORMAT_1_CLOSED on refund).'),
        d('Receipt number', 'lmsReceiptNumber / lmsRefundReceiptNumber', 'Sale receipt or refund receipt that closed this file.')
    ],
    '101': [
        d('Record type', 'HEADER_DETAILS_COMMAND', '101 — transaction header. createRowsForHeaderDetails (sale) or createRowsForRefundHeaderDetails (return).'),
        d('Receipt number', 'ConsignmentEntry.lmsReceiptNumber / ReturnEntry.lmsRefundReceiptNumber', 'LMS receipt for this sale or refund.'),
        d('Transaction count', 'Hardcoded 1', 'Always 1 per receipt in this writer.'),
        d('Business date', 'creationtime / ReturnRequest.xmlGeneratedDate', 'DATE_FORMAT_101 (usually yyyyMMdd).'),
        d('Transaction time', 'creationtime / ReturnRequest.xmlGeneratedDate', 'TIME_FORMAT_101 (usually HH:mm:ss).'),
        d('Create user', 'LMS.FILE_CREATION_USER', 'Usually sys.'),
        d('Reserved', 'Unused', 'Empty on sales. Refund may put the refund receipt here on some builds.'),
        d('Original receipt / unused', 'ReturnEntry.lmsRefundReceiptNumber (refund only)', 'Empty on sale. Refund header copies the refund receipt.'),
        d('Refund reason', 'ReturnRequest.reason', 'Empty on sale. Cancel/return reason on refund 101.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Training flag', 'Hardcoded N', 'N = live transaction, not training.'),
        d('Document type', 'SALE or INVOICE', 'SALE on sales TXT. INVOICE on refund TXT.'),
        d('Channel', 'Hardcoded OL', 'Online / iShop channel.'),
        d('Receipt number (repeat)', 'lmsReceiptNumber / lmsRefundReceiptNumber', 'Same LMS receipt repeated for the POS layout.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.')
    ],
    '101-COMPACT': [
        d('Record type', 'HEADER_DETAILS_COMMAND', '101 — transaction header. Compact LMS files skip two reserved empties before the training flag.'),
        d('Receipt number', 'ConsignmentEntry.lmsReceiptNumber / ReturnEntry.lmsRefundReceiptNumber', 'LMS receipt for this sale or refund.'),
        d('Transaction count', 'Hardcoded 1', 'Always 1 per receipt in this writer.'),
        d('Business date', 'creationtime / ReturnRequest.xmlGeneratedDate', 'DATE_FORMAT_101 (usually yyyyMMdd).'),
        d('Transaction time', 'creationtime / ReturnRequest.xmlGeneratedDate', 'TIME_FORMAT_101 (usually HH:mm:ss).'),
        d('Create user', 'LMS.FILE_CREATION_USER', 'Usually sys.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty on sale. Refund may put the refund receipt here.'),
        d('Reserved / refund reason', 'ReturnRequest.reason', 'Empty on sale. Cancel/return reason on some refund 101 rows.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Training flag', 'Hardcoded N', 'N = live transaction, not training.'),
        d('Document type', 'SALE or INVOICE', 'SALE on sales TXT. INVOICE on refund TXT.'),
        d('Channel', 'Hardcoded OL', 'Online / iShop channel.'),
        d('Receipt number (repeat)', 'lmsReceiptNumber / lmsRefundReceiptNumber', 'Same LMS receipt repeated for the POS layout.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.')
    ],
    '103': [
        d('Record type', 'createRowsForCustomerDetails', '103 — customer contact.'),
        d('Customer name', 'Customer.firstName + lastName (masked)', 'Masked name from the Hybris customer on the order.'),
        d('Phone', 'Customer.phoneNumber (masked)', 'Masked, truncated to 20 characters.'),
        d('Delivery address', 'Order.deliveryAddress (masked)', 'Masked shipping address when home delivery is set.'),
        d('Postal code', 'Address.postalcode (masked)', 'Masked postal code from the delivery address.'),
        d('Email', 'Customer.contactEmail (masked)', 'Masked CIAM / Hybris contact email.')
    ],
    '106': [
        d('Record type', 'createRowsForCustomerPassport / getCustomerBasicDetails', '106 — passport / identity.'),
        d('Customer name', 'Customer.firstName + lastName (masked)', 'Masked customer name.'),
        d('Passport number', 'Order.passportNumber', 'Flight checkout passport snapshot. Empty for home delivery.'),
        d('Nationality', 'Customer nationality code', 'ISO nationality from the customer profile.'),
        d('Date of birth', 'Customer.dateOfBirth', 'DATE_FORMAT_106 from LMS config.'),
        d('Gender', 'Customer.gender', 'M / F / empty from populateGender.')
    ],
    '107': [
        d('Record type', 'getFlightInfoFromCheckoutType', '107 — flight. Departure vs arrival column order differs.'),
        d('Flight number', 'Order.departureFlight / arrivalFlight.flightNumber', 'Flight on the order for this consignment checkout type.'),
        d('Origin / city', 'Departure: hardcoded SG. Arrival: arrivalAirport.cityCode', 'Departure writes SG here. Arrival writes the arrival city code.'),
        d('Destination / city', 'Departure: departureAirport.cityCode. Arrival: hardcoded SG', 'Departure writes origin city. Arrival writes SG.'),
        d('Flight date', 'departureDateTime / arrivalDateTime', 'DATE_FORMAT_107.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Passenger name', 'Customer name (masked)', 'Masked passenger / customer name.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.')
    ],
    '108': [
        d('Record type', 'createRowsForTermsAndCondition', '108 — T&C acceptance.'),
        d('Email', 'Customer.contactEmail (masked)', 'Masked email the T&C acceptance is stored against.'),
        d('Acceptance', 'Hardcoded Accept', 'Customer accepted terms at checkout.'),
        d('Reserved', 'Unused', 'Empty placeholder.')
    ],
    '111-COMPACT': [
        d('Record type', 'createRowsForSalesDetails / createRowsForRefundSalesDetails', '111 — line item. Some LMS builds omit two reserved empty columns, so SKU fields sit one/two pipes earlier than the Java source.'),
        d('SKU', 'Offer.offerSKU (getSkuFromOfferId)', 'Offer SKU on the order entry.'),
        d('Quantity', 'ConsignmentEntry.quantity / ReturnEntry.receivedQuantity', 'Sold qty on sales. Refund qty is negative.'),
        d('Unit price', 'OrderEntry.basePrice', 'Unit selling price.'),
        d('Unit price (repeat)', 'OrderEntry.basePrice', 'Same base price again for the LMS item layout.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Discount code', 'Coupon / Promotion.code', 'Tenant coupon or promotion code when a line discount exists.'),
        d('Discount amount', 'tenantDiscount (entryLevelDiscount)', 'Line tenant/promo discount.'),
        d('Rental / article code', 'OrderEntry.rentalCode', 'Rental or article code on the entry.'),
        d('Mirakl category', 'Offer / Product Mirakl category code', 'Marketplace category code.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Net sales (ex GST)', '(basePrice × qty) − discount − GST', 'Line net merchandise. Refund is negative.'),
        d('Discount amount (repeat)', 'entryLevelDiscount', 'Same line discount repeated.'),
        d('Discount type', 'Hardcoded %', 'LMS discount type flag.'),
        d('GST', 'calculateGSTPerItem', 'GST for this line. Refund is negative.'),
        d('Product name', 'Product.name / Product.ean', 'Display name (this compact layout writes the name where Java would put EAN).'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Categorization tag', 'Product categorization tag', 'e.g. edition / vintage tag.'),
        d('Product name (repeat)', 'Product.name', 'Name or category name repeated for the LMS article block.')
    ],
    '111': [
        d('Record type', 'createRowsForSalesDetails / createRowsForRefundSalesDetails', '111 — line item. Sale qty is positive. Refund qty and amounts are negative.'),
        d('SKU', 'Offer.offerSKU (getSkuFromOfferId)', 'Offer SKU on the order entry, not always Product.code.'),
        d('Quantity', 'ConsignmentEntry.quantity / ReturnEntry.receivedQuantity × -1', 'Sold qty on sales. Refund writes received qty as a negative.'),
        d('Unit price', 'OrderEntry.basePrice', 'Unit selling price. Repeated in the next column.'),
        d('Unit price (repeat)', 'OrderEntry.basePrice', 'Same base price again for the LMS item layout.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Discount code', 'Coupon / Promotion.code', 'Tenant coupon or promotion code when a line discount exists.'),
        d('Discount amount', 'tenantDiscount (entryLevelDiscount)', 'Line tenant/promo discount. Refund writes this negative.'),
        d('Rental / article code', 'OrderEntry.rentalCode', 'Rental or article code on the entry.'),
        d('Mirakl category', 'Offer / Product Mirakl category code', 'Marketplace category code, max 20 chars reversed if needed.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Net sales (ex GST)', '(basePrice × qty) − discount − GST', 'salesPerItem. Refund writes refundTotalPerItem negative.'),
        d('Discount amount (repeat)', 'entryLevelDiscount', 'Same line discount repeated.'),
        d('Discount type', 'Hardcoded %', 'LMS discount type flag.'),
        d('GST', 'calculateGSTPerItem', 'GST for this line. Absorbed GST is still written. Refund is negative.'),
        d('EAN / barcode', 'Product.ean', 'Product EAN.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('CAG category code', 'Offer.subCategoryCode / Category.lmsCategoryCode', 'iShop category code.'),
        d('Product name', 'Product.name (getProductName)', 'Display name at sale.'),
        d('CAG category name', 'Category name', 'iShop category name.'),
        d('Mirakl category name', 'Mirakl category name', 'Marketplace category name.'),
        d('Manufacturer', 'Product manufacturer', 'Brand / manufacturer.'),
        d('Categorization tag', 'Product categorization tag', 'e.g. edition / vintage tag.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Exclusive flag', 'getProductExclusiveDetails', 'Exclusive / special product flag.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Article type', 'ART_SALE / ART_RETURN', 'ART_SALE on sales TXT. ART_RETURN on refund TXT.')
    ],
    '121': [
        d('Record type', 'createRowsForOtherChargesDetails', '121 — receipt totals for this shop/receipt.'),
        d('Net total (ex GST)', 'subTotal − discounts (refund: refundTotal − discount, negative)', 'Merchandise net after product discounts, before tenders.'),
        d('Other charges', 'Hardcoded 0', 'No extra LMS other-charge amount.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('GST total', 'totalTax / refundTotalTax', 'Receipt GST. Refund is negative.'),
        d('Tax type', 'getTaxType I / E', 'I = GST-registered standard. E = GST exempt (all lines gstExempt).'),
        d('GST registered (departure)', 'Y / N', 'Y when departure + GST-registered tenant rule matches.'),
        d('Discount code', 'Promotion / coupon on the entry', 'Set when a tenant discount exists on the receipt.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Total quantity', 'Sum of line qty', 'Refund quantity is negative.'),
        d('Gross total', 'totalPrice / refundTotal', 'Receipt merchandise total. Refund is negative.'),
        d('Complete flag', 'Hardcoded Y', 'Receipt complete.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Change / rounding', 'Hardcoded 0', 'No cash change on iShop.'),
        d('Transaction datetime', 'ConsignmentEntry.creationtime / ReturnRequest.xmlGeneratedDate', 'DATE_FORMAT_121.')
    ],
    '121-COMPACT': [
        d('Record type', 'createRowsForOtherChargesDetails', '121 — receipt totals. Compact LMS files skip one reserved empty column after other charges.'),
        d('Net total (ex GST)', 'subTotal − discounts', 'Merchandise net after product discounts, before tenders.'),
        d('Other charges', 'Hardcoded 0', 'No extra LMS other-charge amount.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('GST total', 'totalTax / refundTotalTax', 'Receipt GST. Refund is negative.'),
        d('Tax type', 'getTaxType I / E', 'I = GST-registered standard. E = GST exempt.'),
        d('GST registered (departure)', 'Y / N', 'Y when departure + GST-registered tenant rule matches.'),
        d('Discount code', 'Promotion / coupon on the entry', 'Set when a tenant discount exists on the receipt.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Total quantity', 'Sum of line qty', 'Refund quantity is negative.'),
        d('Gross total', 'totalPrice / refundTotal', 'Receipt merchandise total. Refund is negative.'),
        d('Complete flag', 'Hardcoded Y', 'Receipt complete.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Change / rounding', 'Hardcoded 0', 'No cash change on iShop.'),
        d('Transaction datetime', 'ConsignmentEntry.creationtime / ReturnRequest.xmlGeneratedDate', 'DATE_FORMAT_121.')
    ],
    '131': [
        d('Record type', 'createRowsForPaymentDetails / createRowsForReturnPaymentDetails', '131 — tender. Sale writes T. Refund writes C (credit).'),
        d('Tender class', 'T or C', 'T = take (sale). C = credit (refund).'),
        d('Tender type', 'Order.paymentMode / CHANGI_REWARDS_SALE / CHANGI_PROMO_DISCOUNT', 'Atome / 2C2P from payment mode. CAG CR EV when leftover CR+EVS is tendered. Promo config when CAG promo is tendered.'),
        d('Currency', 'Order.currency.isocode', 'Usually SGD.'),
        d('FX conversion', 'Currency.conversion', 'Usually 1.0 for SGD.'),
        d('Tender amount', 'Payment / CR+EVS / CAG promo amount', 'Card or Atome cash including unpaid BCRS. A second 131 with CAG CR EV is CR+Skytrax. Refund amounts are the returned tender.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Tender amount (repeat)', 'Same amount as column 6', 'LMS repeats the tender amount.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Masked card number', 'PaymentInfo.number (masked)', 'Filled for card tenders. Empty for CR/EVS and promo 131 rows.'),
        d('Card expiry', 'CreditCardPaymentInfo expiry MMYY', 'Empty for CR/EVS and promo tenders.')
    ],
    '141': [
        d('Record type', 'createRowsForTaxDetails', '141 — tax summary.'),
        d('Tax code', 'Hardcoded G', 'GST code.'),
        d('Tax amount', 'totalTax / refundTotalTax × -1', 'Receipt GST. Refund writes a negative.')
    ],
    '151': [
        d('Record type', 'createRowsForCoupon / createRowsForPromotion', '151 — coupon or promotion applied to a SKU.'),
        d('Promo / coupon code', 'AbstractCoupon.couponId / Promotion.code', 'Truncated to 20 characters.'),
        d('Promo / coupon name', 'Coupon or Promotion name (EN)', 'Truncated to 60 characters.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('SKU', 'Offer.offerSKU', 'SKU this discount is attached to.'),
        d('Discount amount', 'Line discount amount', 'Amount from createRowsForCoupon / createRowsForPromotion.')
    ],
    '161': [
        d('Record type', 'createRowsForRewardsDetails', '161 — Changi Rewards on the consignment.'),
        d('Rewards card / CR id', 'getChangiRewards(user)', 'Masked CR membership id.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Reserved', 'Unused', 'Empty placeholder.'),
        d('Rewards used', 'Hardcoded Y', 'CR was captured on the consignment.'),
        d('CR amount', 'Consignment.appliedCRAmount', 'Changi Rewards dollar value on this consignment.')
    ]
};

export function txtFieldDoc(columns: string[], index: number): FieldDoc {
    const record = (columns[0] || '').trim();
    const command = (columns[1] || '').trim().toUpperCase();
    let key = record === '1'
        ? (command === 'CLOSED' ? '1-CLOSED' : '1-OPENED')
        : record;
    if (record === '101' && isCompact101(columns)) {
        key = '101-COMPACT';
    }
    if (record === '111' && isCompact111(columns)) {
        key = '111-COMPACT';
    }
    if (record === '121' && isCompact121(columns)) {
        key = '121-COMPACT';
    }
    const fields = TXT_BY_RECORD[key] || TXT_BY_RECORD[record];
    const field = fields?.[index];
    if (field) {
        return {
            ...field,
            label: `${record}${record === '1' ? ` ${command}` : ''} · ${field.label}`
        };
    }
    return UNUSED(record || 'TXT', index);
}

function isNumericCell(value: string): boolean {
    return /^-?\d+(\.\d+)?$/.test((value || '').trim());
}

function isCompact101(columns: string[]): boolean {
    return /^(N|Y)$/i.test((columns[10] || '').trim()) && /^(SALE|INVOICE)$/i.test((columns[11] || '').trim());
}

function isCompact111(columns: string[]): boolean {
    return (columns[6] || '').trim().length > 0 && isNumericCell(columns[7] || '');
}

function isCompact121(columns: string[]): boolean {
    return isNumericCell(columns[4] || '') && /^(I|E)$/i.test((columns[5] || '').trim());
}

export { xmlFieldDoc, cdiFieldDoc, parseCsv } from './lmsXmlCdiDocs';

export function prettyXml(xml: string): string {
    const collapsed = xml.replace(/>\s+</g, '><').trim();
    const parts = collapsed.replace(/(>)(<)(\/*)/g, '$1\n$2$3').split('\n');
    let pad = 0;
    return parts.map(line => {
        const trimmed = line.trim();
        if (!trimmed) {
            return '';
        }
        if (/^<\//.test(trimmed)) {
            pad = Math.max(pad - 1, 0);
        }
        const out = `${'  '.repeat(pad)}${trimmed}`;
        if (/^<[^!?/][^>]*[^/]>$/.test(trimmed) && !/^<.*<\/.*>$/.test(trimmed)) {
            pad += 1;
        }
        return out;
    }).filter(Boolean).join('\n');
}
