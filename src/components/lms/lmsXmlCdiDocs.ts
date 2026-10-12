import type { FieldDoc } from './lmsFileMeta';

function d(label: string, hybris: string, formula: string): FieldDoc {
    return { label, hybris, formula };
}

function keyed(keys: string[], label: string, hybris: string, formula: string): Record<string, FieldDoc> {
    const doc = d(label, hybris, formula);
    const out: Record<string, FieldDoc> = {};
    for (const key of keys) {
        out[key.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()] = doc;
    }
    return out;
}

const XML_DOCS: Record<string, FieldDoc> = {
    ...keyed(['Sale', 'Sales', 'SalesTransaction', 'Transaction'], 'Sales document',
        'LmsSalesRefundXmlCommand (sales XML)',
        'Root of a sales XML file. Child tags are one shop receipt: header, lines, tenders, tax, totals. Same business data as the sales TXT, in XML form.'),
    ...keyed(['Refund', 'Return', 'RefundTransaction', 'Invoice'], 'Refund document',
        'LmsSalesRefundXmlCommand (refund XML)',
        'Root of a return/cancel XML file. Amounts and quantities are the refunded values (usually negative vs the original sale). Same business data as the refund TXT.'),
    ...keyed(['Header', 'FileHeader', 'TransactionHeader', 'HeaderDetails'], 'Header block',
        'createRowsForHeaderDetails / createRowsForRefundHeaderDetails',
        'Receipt header: tenant, POS, receipt number, business date/time, document type (SALE vs INVOICE), channel. Matches TXT record 101.'),
    ...keyed(['Customer', 'CustomerDetails'], 'Customer block',
        'createRowsForCustomerDetails',
        'Masked customer contact used at checkout. Matches TXT record 103.'),
    ...keyed(['Passport', 'CustomerPassport', 'Identity'], 'Passport block',
        'createRowsForCustomerPassport',
        'Passport / nationality / DOB / gender from the flight checkout snapshot. Empty on home delivery. Matches TXT record 106.'),
    ...keyed(['Flight', 'FlightInfo', 'FlightDetails'], 'Flight block',
        'getFlightInfoFromCheckoutType',
        'Departure or arrival flight on the order for this consignment. Origin/destination meaning flips for arrival vs departure. Matches TXT record 107.'),
    ...keyed(['Terms', 'TermsAndCondition', 'TnC'], 'Terms block',
        'createRowsForTermsAndCondition',
        'T&C acceptance (usually Accept) plus masked email. Matches TXT record 108.'),
    ...keyed(['Line', 'LineItem', 'Item', 'SalesDetail', 'SalesDetails', 'Article', 'Articles'], 'Line item block',
        'createRowsForSalesDetails / createRowsForRefundSalesDetails',
        'One SKU on this receipt. Sale qty is positive. Refund qty and money are negative. Matches TXT record 111.'),
    ...keyed(['Totals', 'OtherCharges', 'OtherChargesDetails', 'ReceiptTotals'], 'Receipt totals',
        'createRowsForOtherChargesDetails',
        'Shop/receipt totals after line discounts, before tenders. Matches TXT record 121.'),
    ...keyed(['Tender', 'Payment', 'PaymentDetails', 'TenderDetails'], 'Tender block',
        'createRowsForPaymentDetails / createRowsForReturnPaymentDetails',
        'One payment row. Sale writes T (take). Refund writes C (credit). Card/Atome is one row; leftover CR+EVS is another CAG CR EV row; CAG promo can be a third. Matches TXT record 131.'),
    ...keyed(['Tax', 'TaxDetails', 'TaxSummary'], 'Tax block',
        'createRowsForTaxDetails',
        'GST summary for the receipt. Code is G. Refund tax is negative. Matches TXT record 141.'),
    ...keyed(['Coupon', 'Promotion', 'DiscountDetails'], 'Coupon / promotion block',
        'createRowsForCoupon / createRowsForPromotion',
        'Coupon or promotion attached to a SKU. Matches TXT record 151.'),
    ...keyed(['Rewards', 'RewardsDetails', 'ChangiRewards'], 'Rewards block',
        'createRowsForRewardsDetails',
        'Changi Rewards membership and CR dollar amount on this consignment. Matches TXT record 161.'),
    ...keyed(['Trailer', 'FileTrailer', 'Closed'], 'File trailer',
        'createRowsForFileEnd',
        'Closes the LMS file for this shop. Matches TXT record 1 CLOSED.'),
    ...keyed(['Opened', 'FileOpened'], 'File header',
        'createRowsForFileStat',
        'Opens the LMS file for this shop. Matches TXT record 1 OPENED.'),
    ...keyed(['OrderCode', 'OrderId', 'OrderNumber', 'HybrisOrderNumber', 'HybrisOrder'], 'Hybris order code',
        'Order.code',
        'Hybris order number. LMS XML is usually one consignment/shop inside this order, not the whole order.'),
    ...keyed(['ConsignmentCode', 'Consignment', 'ConsignmentId', 'SalesOrderNumber'], 'Consignment code',
        'Consignment.code',
        'Merchant consignment. CDI SalesOrderNumber is also this code, not Order.code.'),
    ...keyed(['ReturnCode', 'ReturnRequest', 'ReturnRequestCode'], 'Return request',
        'ReturnRequest.code',
        'Hybris return/cancel request this refund XML was generated from.'),
    ...keyed(['ReceiptNumber', 'ReceiptNo', 'Receipt', 'LMSReceiptNumber', 'RefundReceiptNumber'], 'LMS receipt number',
        'ConsignmentEntry.lmsReceiptNumber / ReturnEntry.lmsRefundReceiptNumber',
        'LMS receipt id for this shop sale. Refund XML uses lmsRefundReceiptNumber. Same value as TXT 101 column 2.'),
    ...keyed(['OriginalReceiptNumber', 'OriginalReceipt', 'OriginalReceiptNo'], 'Original sale receipt',
        'ConsignmentEntry.lmsReceiptNumber',
        'On refund XML, the original sale receipt being reversed. Empty on sales XML.'),
    ...keyed(['MiraklOrderId', 'TransactionId', 'TransactionID', 'TxnId', 'lmsTransactionNum', 'TransactionNumber'], 'Mirakl / LMS transaction id',
        'ConsignmentEntry.miraklOrderId',
        'Marketplace order id stamped on the consignment entry. S3 XML files are looked up with this id (lmsTransactionNum).'),
    ...keyed(['Tenant', 'TenantNo', 'LMSTenantNo', 'LmsTenant'], 'LMS tenant',
        'Shop.lmsTenantNo',
        'Merchant LMS tenant number. Drives the S3 folder / file key for this shop.'),
    ...keyed(['ShopId', 'Shop', 'ShopID', 'SellerId'], 'Shop id',
        'Shop.id',
        'Mirakl/Hybris shop id for the merchant that owns this consignment.'),
    ...keyed(['POSId', 'POS', 'PosId', 'TerminalId'], 'POS id',
        'LMS customConfigs POS_ID',
        'LMS POS id from the shop integration config. Same as TXT OPENED/CLOSED column 4.'),
    ...keyed(['TransactionDate', 'BusinessDate', 'SaleDate', 'Date', 'CreateDate'], 'Business date',
        'ConsignmentEntry.creationtime / ReturnRequest.xmlGeneratedDate',
        'Business date written into the XML (usually yyyyMMdd). Sales use consignment entry create time. Refund uses xmlGeneratedDate.'),
    ...keyed(['TransactionTime', 'Time', 'CreateTime'], 'Transaction time',
        'ConsignmentEntry.creationtime / ReturnRequest.xmlGeneratedDate',
        'Time portion of the receipt (usually HH:mm:ss). Same source as the business date.'),
    ...keyed(['TransactionDateTime', 'DateTime'], 'Transaction date+time',
        'ConsignmentEntry.creationtime / ReturnRequest.xmlGeneratedDate',
        'Combined receipt timestamp. Matches TXT 121 DATE_FORMAT_121.'),
    ...keyed(['CreateUser', 'User', 'Cashier'], 'Create user',
        'LMS.FILE_CREATION_USER',
        'Usually sys. LMS user that created the file, not the shopper.'),
    ...keyed(['DocumentType', 'DocType', 'FileType'], 'Document type',
        'SALE or INVOICE',
        'SALE on sales XML. INVOICE on refund XML. Matches TXT 101 document type.'),
    ...keyed(['Channel'], 'Channel',
        'Hardcoded OL',
        'Always OL = online / iShop. Not ISC vs WeChat.'),
    ...keyed(['TrainingFlag', 'Training'], 'Training flag',
        'Hardcoded N',
        'N = live transaction, not a training POS receipt.'),
    ...keyed(['RefundReason', 'Reason', 'CancelReason', 'ReturnReason'], 'Refund / cancel reason',
        'ReturnRequest.reason',
        'Empty on sales XML. On refund XML this is the cancel/return reason from Hybris.'),
    ...keyed(['CustomerName', 'PassengerName'], 'Customer / passenger name',
        'Customer.firstName + lastName (masked)',
        'Masked name from the Hybris customer. Flight block repeats it as passenger name (TXT 107).'),
    ...keyed(['Phone', 'PhoneNumber', 'Mobile'], 'Phone',
        'Customer.phoneNumber (masked)',
        'Masked, truncated to 20 characters. Matches TXT 103.'),
    ...keyed(['Email', 'ContactEmail'], 'Email',
        'Customer.contactEmail (masked)',
        'Masked CIAM / Hybris contact email. Also used on the T&C row.'),
    ...keyed(['Address', 'DeliveryAddress', 'ShippingAddress'], 'Delivery address',
        'Order.deliveryAddress (masked)',
        'Masked shipping address when home delivery is set. Empty for collection-point checkouts.'),
    ...keyed(['PostalCode', 'Postcode', 'Zip', 'ZipCode'], 'Postal code',
        'Address.postalcode (masked)',
        'Masked postal code from the delivery address.'),
    ...keyed(['PassportNumber', 'PassportNo'], 'Passport number',
        'Order.passportNumber',
        'Flight checkout passport snapshot. Empty for home delivery.'),
    ...keyed(['Nationality', 'NationalityCode'], 'Nationality',
        'Customer nationality code',
        'ISO nationality from the customer profile.'),
    ...keyed(['DateOfBirth', 'DOB', 'BirthDate'], 'Date of birth',
        'Customer.dateOfBirth',
        'DOB formatted with DATE_FORMAT_106 from LMS config.'),
    ...keyed(['Gender'], 'Gender',
        'Customer.gender',
        'M / F / empty from populateGender.'),
    ...keyed(['FlightNumber', 'FlightNo'], 'Flight number',
        'Order.departureFlight / arrivalFlight.flightNumber',
        'Flight on the order for this consignment checkout type (departure vs arrival).'),
    ...keyed(['Origin', 'OriginCity', 'FromCity', 'CityCode'], 'Origin / city',
        'Departure: SG. Arrival: arrivalAirport.cityCode',
        'Departure writes SG here. Arrival writes the arrival city code. Same rule as TXT 107.'),
    ...keyed(['Destination', 'DestinationCity', 'ToCity'], 'Destination / city',
        'Departure: departureAirport.cityCode. Arrival: SG',
        'Departure writes the origin city. Arrival writes SG.'),
    ...keyed(['FlightDate', 'DepartureDate', 'ArrivalDate'], 'Flight date',
        'departureDateTime / arrivalDateTime',
        'Flight date formatted with DATE_FORMAT_107.'),
    ...keyed(['Acceptance', 'TnCAcceptance'], 'T&C acceptance',
        'Hardcoded Accept',
        'Customer accepted terms at checkout.'),
    ...keyed(['SKU', 'OfferSKU', 'ProductCode', 'ArticleNumber', 'ItemCode'], 'SKU',
        'Offer.offerSKU (getSkuFromOfferId)',
        'Offer SKU on the order entry, not always Product.code. Same as TXT 111 SKU.'),
    ...keyed(['Quantity', 'Qty', 'QtyOrdered', 'ReceivedQuantity'], 'Quantity',
        'ConsignmentEntry.quantity / ReturnEntry.receivedQuantity',
        'Sold qty on sales XML. Refund XML writes received qty as a negative. Not order-level qty.'),
    ...keyed(['UnitPrice', 'Price', 'BasePrice', 'SellingPrice'], 'Unit price',
        'OrderEntry.basePrice',
        'Unit selling price at sale. LMS often writes this twice (unit + repeat) like TXT 111.'),
    ...keyed(['NetSales', 'NetSalesExGST', 'NetAmount', 'LineNet'], 'Net sales (ex GST)',
        '(basePrice × qty) − discount − GST',
        'Line merchandise net. salesPerItem on sale. Refund writes refundTotalPerItem as a negative.'),
    ...keyed(['Amount', 'LineAmount', 'LineTotal', 'TotalPrice', 'GrossAmount'], 'Line amount',
        'OrderEntry.totalPrice / refund line total',
        'Product line amount in this XML. Refund is the cash/product refund for that line, not CR/EVS.'),
    ...keyed(['Discount', 'DiscountAmount', 'TenantDiscount', 'LineDiscount', 'PromoDiscount'], 'Discount amount',
        'tenantDiscount (entryLevelDiscount)',
        'Line tenant/promo discount only. CR and EVS are tenders, not this tag. Refund writes it negative.'),
    ...keyed(['DiscountCode', 'PromoCode', 'CouponCode', 'PromotionCode'], 'Discount / promo code',
        'Coupon / Promotion.code',
        'Tenant coupon or promotion code when a line discount exists. Empty if no product promo fired.'),
    ...keyed(['DiscountType'], 'Discount type',
        'Hardcoded %',
        'LMS discount type flag. Not a Hybris calculation.'),
    ...keyed(['GST', 'GSTAmount', 'GstAbsorbed', 'ItemGST'], 'GST',
        'calculateGSTPerItem / gstAbsorbed / totalTax',
        'GST for this line or receipt. Absorbed GST is still written. Refund is negative.'),
    ...keyed(['TaxAmount'], 'Tax amount',
        'totalTax / refundTotalTax × -1',
        'Receipt GST total in the tax block. Refund XML writes a negative.'),
    ...keyed(['TaxCode'], 'Tax code',
        'Hardcoded G',
        'GST code G. Matches TXT 141.'),
    ...keyed(['TaxType'], 'Tax type',
        'getTaxType I / E',
        'I = GST-registered standard. E = GST exempt (all lines gstExempt).'),
    ...keyed(['GSTRegistered', 'GstRegistered'], 'GST registered (departure)',
        'Y / N',
        'Y when departure checkout plus the GST-registered tenant rule matches.'),
    ...keyed(['EAN', 'Barcode', 'GTIN'], 'EAN / barcode',
        'Product.ean',
        'Product EAN written by the LMS XML command.'),
    ...keyed(['ProductName', 'ItemName', 'Description'], 'Product name',
        'Product.name (getProductName)',
        'Display name at time of sale.'),
    ...keyed(['CategoryCode', 'CAGCategoryCode', 'LMSCategoryCode', 'SubCategoryCode'], 'CAG category code',
        'Offer.subCategoryCode / Category.lmsCategoryCode',
        'iShop LMS category code for the SKU.'),
    ...keyed(['CategoryName', 'CAGCategoryName'], 'CAG category name',
        'Category name',
        'iShop category name at sale.'),
    ...keyed(['MiraklCategory', 'MiraklCategoryCode'], 'Mirakl category code',
        'Offer / Product Mirakl category code',
        'Marketplace category code, max 20 chars (reversed if needed, same as TXT).'),
    ...keyed(['MiraklCategoryName'], 'Mirakl category name',
        'Mirakl category name',
        'Marketplace category name.'),
    ...keyed(['Manufacturer', 'Brand'], 'Manufacturer',
        'Product manufacturer',
        'Brand / manufacturer on the product.'),
    ...keyed(['CategorizationTag'], 'Categorization tag',
        'Product categorization tag',
        'Edition / vintage style tag when the product has one.'),
    ...keyed(['Exclusive', 'ExclusiveFlag'], 'Exclusive flag',
        'getProductExclusiveDetails',
        'Exclusive / special product flag.'),
    ...keyed(['RentalCode', 'ArticleCode'], 'Rental / article code',
        'OrderEntry.rentalCode',
        'Rental or article code on the entry when present.'),
    ...keyed(['ArticleType'], 'Article type',
        'ART_SALE / ART_RETURN',
        'ART_SALE on sales XML. ART_RETURN on refund XML.'),
    ...keyed(['BCRS', 'BCRSDeposit', 'BcrsDepositAmount', 'BcrsDepositTotal', 'TotalBcrsDeposit'], 'BCRS deposit',
        'totalBcrsDeposit / ReturnRequest.bcrsDepositTotal',
        'Container deposit on this sale or return. Not mixed into CR/EVS. Refund XML uses the return-request BCRS total.'),
    ...keyed(['NetTotal', 'SubTotal', 'MerchandiseNet'], 'Net total (ex GST)',
        'subTotal − discounts (refund: refundTotal − discount, negative)',
        'Receipt merchandise net after product discounts, before tenders. Matches TXT 121.'),
    ...keyed(['OtherCharge'], 'Other charges',
        'Hardcoded 0',
        'No extra LMS other-charge amount on iShop.'),
    ...keyed(['GSTTotal', 'TotalTax'], 'GST total',
        'Order.totalTax / ReturnRequest.refundTotalTax',
        'Receipt GST. Refund is negative.'),
    ...keyed(['GrossTotal', 'GrandTotal', 'PaidTotal', 'Total'], 'Gross total',
        'Order.totalPrice / ReturnRequest.refundTotal',
        'Receipt merchandise total on sales XML. Cash refund (2C2P) on return XML — not CR/EVS.'),
    ...keyed(['TotalQuantity', 'TotalQty'], 'Total quantity',
        'Sum of line qty',
        'Sum of line quantities on this receipt. Refund quantity is negative.'),
    ...keyed(['CompleteFlag', 'Complete'], 'Complete flag',
        'Hardcoded Y',
        'Receipt complete.'),
    ...keyed(['Change', 'Rounding', 'ChangeAmount'], 'Change / rounding',
        'Hardcoded 0',
        'No cash change on iShop.'),
    ...keyed(['TenderClass'], 'Tender class',
        'T or C',
        'T = take (sale). C = credit (refund).'),
    ...keyed(['TenderType', 'PaymentMode', 'PaymentType', 'PaymentMethod'], 'Tender / payment type',
        'Order.paymentMode / CHANGI_REWARDS_SALE / CHANGI_PROMO_DISCOUNT',
        'Atome or 2C2P from payment mode. A second tender with CAG CR EV is leftover CR+Skytrax. Promo config when CAG promo is tendered.'),
    ...keyed(['Currency', 'CurrencyIso'], 'Currency',
        'Order.currency.isocode',
        'Usually SGD.'),
    ...keyed(['FXConversion', 'Conversion', 'ExchangeRate'], 'FX conversion',
        'Currency.conversion',
        'Usually 1.0 for SGD.'),
    ...keyed(['TenderAmount', 'PaidAmount', 'PaymentAmount'], 'Tender amount',
        'Payment / CR+EVS / CAG promo amount',
        'Card or Atome cash including unpaid BCRS. CR+EVS is a separate tender. Refund amounts are the returned tender.'),
    ...keyed(['CardNumber', 'MaskedCardNumber', 'MaskedCard', 'PAN'], 'Masked card number',
        'PaymentInfo.number (masked)',
        'Filled for card tenders. Empty for CR/EVS and promo tenders.'),
    ...keyed(['CardExpiry', 'Expiry', 'ExpiryDate'], 'Card expiry',
        'CreditCardPaymentInfo expiry MMYY',
        'Empty for CR/EVS and promo tenders.'),
    ...keyed(['PromoName', 'CouponName', 'PromotionName'], 'Promo / coupon name',
        'Coupon or Promotion name (EN)',
        'Truncated to 60 characters, same as TXT 151.'),
    ...keyed(['RewardsCard', 'CRId', 'MembershipId', 'ChangiRewardsId'], 'Rewards card / CR id',
        'getChangiRewards(user)',
        'Masked CR membership id.'),
    ...keyed(['RewardsUsed'], 'Rewards used',
        'Hardcoded Y',
        'CR was captured on the consignment.'),
    ...keyed(['CRAmount', 'AppliedCRAmount', 'ChangiRewardsAmount'], 'CR amount',
        'Consignment.appliedCRAmount',
        'Changi Rewards dollar value on this consignment. Not a product discount.'),
    ...keyed(['EVS', 'EVSAmount', 'Skytrax', 'AppliedSkyTraxVoucherValue'], 'EVS / Skytrax',
        'appliedSkyTraxVoucherValue',
        'Skytrax / EVS voucher amount tendered. Travels with CR on the CAG CR EV tender, not in the discount tag.'),
    ...keyed(['RefundTotal', 'CashRefund'], 'Refund total (cash)',
        'ReturnRequest.refundTotal',
        '2C2P cash for this return request. BCRS and CR/EVS are separate fields.'),
    ...keyed(['XmlGeneratedDate', 'GeneratedDate'], 'XML generated date',
        'ReturnRequest.xmlGeneratedDate / Consignment.saleXMLGeneratedDate',
        'When Hybris generated this LMS XML. Refund uses xmlGeneratedDate; sales uses saleXMLGeneratedDate.'),
    ...keyed(['Name'], 'Name',
        'Customer.firstName + lastName (masked) or Product.name — depends on parent tag',
        'Inside Customer/Flight this is the masked shopper name. Inside a line item it is the product name.')
};

function xmlLocalName(tag: string): string {
    const trimmed = tag.trim();
    return trimmed.includes(':') ? trimmed.slice(trimmed.lastIndexOf(':') + 1) : trimmed;
}

function xmlKey(tag: string): string {
    return xmlLocalName(tag).replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

function humanizeXml(tag: string): string {
    const local = xmlLocalName(tag);
    const spaced = local.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim();
    return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : tag;
}

function lookupXmlDoc(tag: string): FieldDoc | undefined {
    const compact = xmlKey(tag);
    if (!compact) {
        return undefined;
    }
    if (XML_DOCS[compact]) {
        return XML_DOCS[compact];
    }
    const aliases = Object.keys(XML_DOCS).filter(key => key.length >= 4 && (compact === key || compact.endsWith(key) || key.endsWith(compact)));
    aliases.sort((a, b) => b.length - a.length);
    return aliases[0] ? XML_DOCS[aliases[0]] : undefined;
}

export function xmlFieldDoc(tag: string, path: string[] = []): FieldDoc {
    const local = xmlLocalName(tag);
    const found = lookupXmlDoc(tag);
    const where = path.length ? ` Path: ${path.map(xmlLocalName).join(' > ')}.` : '';
    if (found) {
        return {
            ...found,
            label: `<${local}> · ${found.label}`,
            formula: `${found.formula}${where}`
        };
    }
    return {
        label: `<${local}> · ${humanizeXml(tag)}`,
        hybris: 'LmsSalesRefundXmlCommand XML element',
        formula: `LMS XML tag <${local}>. Hybris copies the matching order / consignment / return value into this element — the same business fields as the sales or refund TXT, just in XML. Click the tag name or the value.${where}`
    };
}

const CDI_DOCS: Record<string, FieldDoc> = {
    ...keyed(['SalesOrderNumber', 'ConsignmentId', 'ConsignmentCode', 'Consignment'], 'Consignment / SalesOrderNumber',
        'Consignment.code',
        'Sales/refund CDI matches this order on consignment code (and consignment PK), not Order.code. This is the shop parcel id.'),
    ...keyed(['OrderId', 'OrderID', 'OrderCode', 'OrderNumber', 'HybrisOrderNumber', 'HybrisOrder'], 'Hybris order code',
        'Order.code',
        'Hybris order number. Several CDI rows can share one order when there are multiple consignments or shops.'),
    ...keyed(['ReturnRequest', 'ReturnCode', 'RefundId'], 'Return request',
        'ReturnRequest.code',
        'Hybris return/cancel request on refund CDI rows.'),
    ...keyed(['ShopId', 'ShopID', 'Shop', 'SellerId', 'MerchantId'], 'Shop id',
        'Shop.id',
        'Mirakl/Hybris shop for this sales/refund row.'),
    ...keyed(['ShopName', 'MerchantName'], 'Shop name',
        'Shop.name',
        'Merchant display name in the ETL file.'),
    ...keyed(['Tenant', 'TenantNo', 'LMSTenantNo'], 'LMS tenant',
        'Shop.lmsTenantNo',
        'Merchant LMS tenant number.'),
    ...keyed(['SKU', 'OfferSKU', 'ProductCode', 'ArticleNumber', 'ItemCode'], 'SKU',
        'Offer.offerSKU / Product.code',
        'Article / offer SKU on the CDI line.'),
    ...keyed(['ProductName', 'ItemName', 'Description'], 'Product name',
        'Product.name',
        'Product display name at extract time.'),
    ...keyed(['Quantity', 'Qty', 'QtyOrdered'], 'Quantity',
        'ConsignmentEntry.quantity / ReturnEntry.receivedQuantity',
        'Sold qty on sales CDI. Refund CDI is the returned qty (often negative).'),
    ...keyed(['UnitPrice', 'Price', 'BasePrice'], 'Unit price',
        'OrderEntry.basePrice',
        'Unit selling price on the CDI line.'),
    ...keyed(['Amount', 'LineTotal', 'GrossAmount', 'SalesAmount', 'NetAmount', 'NetSales'], 'Line / sales amount',
        'OrderEntry.totalPrice / refund line total',
        'Merchandise amount for this CDI row. Sales is the sold amount; refund is the refunded amount.'),
    ...keyed(['Discount', 'DiscountAmount', 'PromoAmount'], 'Discount',
        'tenantDiscount / promo discount',
        'Product promotion / tenant discount on the row. CR and EVS are not this column.'),
    ...keyed(['GST', 'GSTAmount', 'TaxAmount', 'TotalTax'], 'GST',
        'gstAbsorbed / totalTax',
        'GST on the CDI row. Exempt or absorbed GST can still appear depending on the extract.'),
    ...keyed(['BCRS', 'BCRSDeposit', 'BcrsDepositAmount', 'TotalBcrsDeposit'], 'BCRS deposit',
        'totalBcrsDeposit / bcrsDepositTotal',
        'Container deposit on the sales or refund extract when the converter includes it.'),
    ...keyed(['Receipt', 'ReceiptNumber', 'LMSReceiptNumber'], 'LMS receipt',
        'lmsReceiptNumber / lmsRefundReceiptNumber',
        'LMS receipt number for the shop sale or refund.'),
    ...keyed(['MiraklOrderId', 'TransactionId'], 'Mirakl order id',
        'ConsignmentEntry.miraklOrderId',
        'Marketplace order id on the consignment entry.'),
    ...keyed(['PaymentMode', 'PaymentType', 'TenderType'], 'Payment mode',
        'Order.paymentMode',
        'Checkout payment method (Atome / 2C2P card, etc.).'),
    ...keyed(['CheckoutType', 'CollectionMode', 'FulfillmentType'], 'Checkout type',
        'Consignment checkout type',
        'LANDSIDE / ARRIVAL / DEPARTURE / HOMEDELIVERY from the consignment.'),
    ...keyed(['Status', 'OrderStatus', 'ConsignmentStatus'], 'Status',
        'Order.status / Consignment.status / ReturnRequest.status',
        'Document status in the ETL file at extract time.'),
    ...keyed(['Currency', 'CurrencyIso'], 'Currency',
        'Order.currency.isocode',
        'Usually SGD.'),
    ...keyed(['TransactionDate', 'OrderDate', 'BusinessDate', 'CreateDate'], 'Transaction date',
        'Consignment.creationtime / Order.creationtime / xmlGeneratedDate',
        'Business date of the sales or refund extract row.'),
    ...keyed(['CRAmount', 'ChangiRewards', 'AppliedCRAmount'], 'Changi Rewards',
        'Consignment.appliedCRAmount',
        'CR dollar value on this consignment if the extract includes it.'),
    ...keyed(['EVSAmount', 'Skytrax', 'AppliedSkyTraxVoucherValue'], 'EVS / Skytrax',
        'appliedSkyTraxVoucherValue',
        'Skytrax voucher amount if the extract includes it.'),
    ...keyed(['CustomerId', 'CustomerID', 'Uid', 'UID'], 'Customer id',
        'Customer.uid / customerID',
        'Hybris customer uid or customerID. Customer CDI is matched on uid, customerID, and email.'),
    ...keyed(['Email', 'ContactEmail'], 'Email',
        'Customer.contactEmail',
        'Shopper email. Customer CDI search uses this token.'),
    ...keyed(['FirstName', 'LastName', 'CustomerName'], 'Customer name',
        'Customer.firstName / lastName',
        'Name fields on the customer extract (often masked).'),
    ...keyed(['Phone', 'PhoneNumber', 'Mobile'], 'Phone',
        'Customer.phoneNumber',
        'Customer phone on the extract.'),
    ...keyed(['Nationality'], 'Nationality',
        'Customer nationality',
        'Nationality on the customer extract.'),
    ...keyed(['DateOfBirth', 'DOB'], 'Date of birth',
        'Customer.dateOfBirth',
        'DOB on the customer extract.'),
    ...keyed(['FlightNumber'], 'Flight number',
        'Order departure/arrival flight',
        'Flight snapshot on the sales row when checkout is airside.'),
    ...keyed(['SN', 'SerialNo'], 'Serial number',
        'Row index in this extract',
        '1-based line number in this Master/Merchant sales CSV. Excel writes the same SN column.'),
    ...keyed(['Merchant ID', 'MerchantID'], 'Merchant ID',
        'Shop.id',
        'Mirakl shop id. CAG beneficiary shipping rows can remap to the CAG merchant id from config.'),
    ...keyed(['Store Name', 'StoreName'], 'Store name',
        'Shop.name',
        'Merchant store name on the Master/Merchant sales row.'),
    ...keyed(['Concessionaire Code', 'ConcessionaireCode'], 'Concessionaire code',
        'Shop concessionaire code',
        'Finance concessionaire code from the shop, used in disbursement.'),
    ...keyed(['LMS Tenant ID', 'LmsTenantId'], 'LMS tenant ID',
        'Shop.lmsTenantNo',
        'LMS tenant number for this merchant.'),
    ...keyed(['Payment Processor SubMID', 'PaymentProcessorSubMID'], 'Payment processor SubMID',
        'Shop / 2C2P sub-merchant id',
        'Master sales only. SubMID the processor uses for this shop.'),
    ...keyed(['Company Name', 'CompanyName'], 'Company name',
        'Shop company name',
        'Legal company name on the shop. CAG rows can use the CAG company config.'),
    ...keyed(['Order Number', 'SalesOrderNumber'], 'Order number (consignment)',
        'Consignment.code',
        'Master/Merchant sales “Order Number” is the consignment code, not Hybris Order.code. Same key as CDI SalesOrderNumber.'),
    ...keyed(['Txn Type', 'TxnType'], 'Transaction type',
        'SALES or REFUND',
        'SALES from consignment entries. REFUND from return entries that already have xmlGeneratedDate (XML sent).'),
    ...keyed(['Txn Date/Time', 'TransactionDateTime'], 'Txn date/time',
        'Order.date / ReturnRequest.xmlSentTime',
        'Sale uses the order placed time. Refund uses xmlSentTime on the return request.'),
    ...keyed(['Transaction Date'], 'Transaction date',
        'Order.transactionDate / ReturnEntry.transactionDate',
        'Business transaction date written on the order or return entry.'),
    ...keyed(['Sales/Refund XML Sent Time', 'XmlGeneratedDate'], 'XML sent time',
        'Consignment.saleXMLGeneratedDate / ReturnRequest.xmlGeneratedDate',
        'When LMS XML was generated. Refunds without this date are skipped, matching the Excel report.'),
    ...keyed(['Gross Amount', 'GrossAmount'], 'Gross amount',
        'Line merchandise amount with Master sales signage',
        'Sale positive / refund sign-flipped from CagReportType COLUMN.GROSS_AMOUNT. Not the Hybris order total.'),
    ...keyed(['BCRS Deposit Amount', 'BCRSDeposit'], 'BCRS deposit',
        'Line BCRS deposit',
        'Container deposit on this Master/Merchant sales line. Shipping rows leave product BCRS on the product line.'),
    ...keyed(['Net CR Point $', 'CRPointAmount'], 'Changi Rewards amount',
        'CR dollar on the line / consignment split',
        'Net CR $ applied on this row. CR is a tender in LMS TXT, a column here.'),
    ...keyed(['CAG-eVs (CAG) $', 'CagEVs'], 'CAG EVS / Skytrax',
        'appliedSkyTrax / EVS on the line',
        'CAG eVs amount on this Master sales row.'),
    ...keyed(['Net Amount Receivable'], 'Net amount receivable',
        'Gross − merchant promo − CAG promo/CR ± shipping/fees (report formula)',
        'Amount the merchant is due before processor MDR, from CagAbstractMasterReportPopulator.'),
    ...keyed(['Disbursement To Merchant By Payment Processor $', 'DisbursedToMerchant'], 'Disbursed to merchant',
        'Processor payout column',
        'What the payment processor disburses to the merchant for this row.'),
    ...keyed(['GST $', 'GST'], 'GST',
        'Line GST with report signage',
        'GST $ on the Master/Merchant row. Last-item GST adjustment from the full daily Excel is not re-run for this single-order extract.'),
    ...keyed(['SKU Code', 'SkuNo'], 'SKU code',
        'Offer.offerSKU',
        'Offer SKU on the Master/Merchant sales line.'),
    ...keyed(['MP Number (Variant)', 'MpNumber'], 'MP number',
        'Product.code',
        'Marketplace / variant product code.'),
    ...keyed(['Quantity'], 'Quantity',
        'ConsignmentEntry.quantity / ReturnEntry.receivedQuantity',
        'Sold qty on SALES rows. Refund qty is sign-flipped on REFUND rows.'),
    ...keyed(['Listing Price'], 'Listing price',
        'OrderEntry.basePrice',
        'Unit listing price at sale.'),
    ...keyed(['Validation Amount'], 'Validation amount',
        'Report validation / checksum amount',
        'Amount the finance sheet uses to cross-check the row.'),
    ...keyed(['Status'], 'Payment / report status',
        'Order.reportPaymentStatus',
        'Payment status the Master sales report prints, not consignment warehouse status.'),
    ...keyed(['Merchant Promo $', 'Merchant Promo', 'MerchantPromo'], 'Merchant promo',
        'Line tenant / merchant-funded discount',
        'Merchant-funded promotion on this Master/Merchant sales row. Signage follows CagReportType COLUMN config.'),
    ...keyed(['CAG Promo $', 'CAG Promo', 'CagPromo'], 'CAG promo',
        'Line CAG-funded discount',
        'CAG-funded promotion on this row, separate from CR and EVS tenders.'),
    ...keyed(['Shipping Fee By Buyer', 'Shipping Fee', 'ShippingFee'], 'Shipping fee',
        'ConsignmentEntry shipping fee fields',
        'Non-zero shipping produces an extra shipping row (hasShippingRow) via cagSalesReportShippingPopulator / cagRefundReportShippingPopulator.'),
    ...keyed(['MDR $', 'MDR', 'MerchantDiscountRate'], 'MDR',
        'Payment processor merchant discount rate',
        'Processor MDR on the Master sales row. Last-item MDR adjustment from the full daily Excel is not re-run for this single-order extract.'),
    ...keyed(['Product Name', 'ProductName', 'Item Name'], 'Product name',
        'Product.name',
        'Product display name on the Master/Merchant sales line.'),
    ...keyed(['Payment Mode', 'PaymentMode'], 'Payment mode',
        'Order.paymentMode',
        'Checkout tender (2C2P card, Atome, …) printed on the sales row.'),
    ...keyed(['Checkout Type', 'CheckoutType', 'Collection Mode'], 'Checkout type',
        'Consignment checkout type',
        'LANDSIDE / ARRIVAL / DEPARTURE / HOMEDELIVERY on this consignment.'),
    ...keyed(['Offer ID', 'OfferId', 'OfferID'], 'Offer id',
        'Offer.code / offerId',
        'Mirakl offer id on the order entry.'),
    ...keyed(['Mirakl Order ID', 'MiraklOrderId'], 'Mirakl order id',
        'ConsignmentEntry.miraklOrderId',
        'Marketplace order id stamped on the consignment entry.'),
    ...keyed(['Currency'], 'Currency',
        'Order.currency.isocode',
        'Usually SGD.'),
    ...keyed(['Brand'], 'Brand',
        'Product manufacturer / brand',
        'Brand on the Master/Merchant sales line.'),
    ...keyed(['Category', 'Category Name'], 'Category',
        'Category name / LMS category',
        'iShop category printed on the sales row.')
};

function cdiLookupKey(header: string): string {
    return header.replace(/^\uFEFF/, '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

export function cdiFieldDoc(header: string, index: number): FieldDoc {
    const raw = (header || '').replace(/^\uFEFF/, '').trim();
    const compact = cdiLookupKey(raw);
    const found = CDI_DOCS[compact]
        || Object.entries(CDI_DOCS).find(([key]) => key.length >= 4 && (compact.endsWith(key) || key.endsWith(compact)))?.[1];
    if (found) {
        return {
            ...found,
            label: `${raw || `Column ${index + 1}`} · ${found.label}`
        };
    }
    return {
        label: raw || `Column ${index + 1}`,
        hybris: 'CSV extract (Master/Merchant sales, salesDataExport, refundDataExport, customerDataExport, ShopTogether)',
        formula: raw
            ? `Column "${raw}" from this CSV header. Master/Merchant sales use CagReportUtils.COLUMN_DEFINITIONS for this order. CDI prints ETL rows that match this order. The hub does not recalculate the cell.`
            : `Column ${index + 1} has no header name in the file. The extra column is still shown so later fields are not dropped.`
    };
}

export function detectCsvDelimiter(text: string): string {
    const line = (text.replace(/^\uFEFF/, '').split(/\r?\n/).find(row => row.trim()) || '');
    const comma = (line.match(/,/g) || []).length;
    const pipe = (line.match(/\|/g) || []).length;
    const tab = (line.match(/\t/g) || []).length;
    const semi = (line.match(/;/g) || []).length;
    const best = Math.max(comma, pipe, tab, semi);
    if (best === 0) {
        return ',';
    }
    if (pipe === best && pipe > comma) {
        return '|';
    }
    if (tab === best && tab >= comma) {
        return '\t';
    }
    if (semi === best && semi > comma) {
        return ';';
    }
    return ',';
}

export function parseCsv(text: string, delimiter = detectCsvDelimiter(text)): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = '';
    let quotes = false;
    const source = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < source.length; i += 1) {
        const ch = source[i];
        if (quotes) {
            if (ch === '"') {
                if (source[i + 1] === '"') {
                    cell += '"';
                    i += 1;
                } else {
                    quotes = false;
                }
            } else {
                cell += ch;
            }
        } else if (ch === '"') {
            quotes = true;
        } else if (ch === delimiter) {
            row.push(cell);
            cell = '';
        } else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && source[i + 1] === '\n') {
                i += 1;
            }
            row.push(cell);
            if (row.some(value => value.trim())) {
                rows.push(row);
            }
            row = [];
            cell = '';
        } else {
            cell += ch;
        }
    }
    row.push(cell);
    if (row.some(value => value.trim())) {
        rows.push(row);
    }
    if (rows[0]?.[0]) {
        rows[0][0] = rows[0][0].replace(/^\uFEFF/, '');
    }
    return rows;
}
