import { hubJson } from '../../../api/client';

export type HacFilePayload = {
    kind: string;
    name: string;
    s3: string;
    s3Bucket?: string;
    s3Folder?: string;
    s3Key?: string;
    s3Endpoint?: string;
    env?: string;
    truncated?: boolean;
    existsOnS3?: boolean;
    content?: string;
    bytes?: number;
};

export type HacFileRequest = {
    env: string;
    hacUrl?: string;
    orderCode: string;
    includeXml: boolean;
    includeTxt: boolean;
    includeCdi: boolean;
    includeReturnXml: boolean;
    includeReturnTxt: boolean;
    includeReturnCdi: boolean;
    includeShopTogether: boolean;
    includeShopTogetherRefund: boolean;
    includeCustomerFile: boolean;
    includeMasterSales: boolean;
    includeMerchantSales: boolean;
    txtFromDate?: string;
    txtToDate?: string;
    cdiFromDate?: string;
    cdiToDate?: string;
    masterFromDate?: string;
    masterToDate?: string;
    generateIfMissing: boolean;
    forceGenerate: boolean;
    printContent: boolean;
    commit: boolean;
    headless: boolean;
};

export type HacFileResult = {
    ok: boolean;
    env: string;
    hacUrl: string;
    generate: boolean;
    commit: boolean;
    output?: string;
    script?: string;
    error?: string;
    files?: HacFilePayload[];
};

export const LAST_LMS_ORDER_KEY = 'hub.lastLmsOrder';

export function orderFilesPath(orderCode: string, options?: { kinds?: string; auto?: boolean }): string {
    const params = new URLSearchParams();
    const code = orderCode.trim();
    if (code) {
        params.set('order', code);
    }
    if (options?.kinds) {
        params.set('kinds', options.kinds);
    }
    if (options?.auto) {
        params.set('auto', '1');
    }
    const query = params.toString();
    return query ? `/sap/files?${query}` : '/sap/files';
}

export function orderInspectorPath(orderCode: string, auto = true): string {
    const params = new URLSearchParams();
    const code = orderCode.trim();
    if (code) {
        params.set('order', code);
    }
    if (auto) {
        params.set('auto', '1');
    }
    const query = params.toString();
    return query ? `/sap/inspector?${query}` : '/sap/inspector';
}

export const previewHacFiles = (payload: HacFileRequest) =>
    hubJson<HacFileResult>('/api/hac/files/preview', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export const runHacFiles = (payload: HacFileRequest) =>
    hubJson<HacFileResult>('/api/hac/files/run', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export type OrderFileHistoryEntry = HacFilePayload & {
    id: string;
    runId?: string;
    orderCode?: string;
    env?: string;
    bucket?: string;
    generate?: boolean;
    createdAt?: string;
};

export type OrderFileHistoryList = {
    cap: number;
    counts: Record<string, number>;
    files: OrderFileHistoryEntry[];
};

export const listOrderFileHistory = () => hubJson<OrderFileHistoryList>('/api/hac/files/history');

export const getOrderFileHistory = (id: string) =>
    hubJson<OrderFileHistoryEntry>(`/api/hac/files/history/${encodeURIComponent(id)}`);

export const deleteOrderFileHistory = (id: string) =>
    hubJson<{ deleted: boolean }>(`/api/hac/files/history/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const clearOrderFileHistory = () =>
    hubJson<{ deleted: number }>('/api/hac/files/history', { method: 'DELETE' });

export type InspectorSnapshot = {
    error?: string;
    code?: string;
    guid?: string;
    status?: string;
    user?: string;
    placed?: string;
    paymentMode?: string;
    deliveryMode?: string;
    currency?: string;
    subtotal?: number;
    totalDiscounts?: number;
    tenantDiscount?: number;
    cagDiscount?: number;
    promoDiscount?: number;
    productDiscount?: number;
    deliveryCost?: number;
    totalTax?: number;
    totalPrice?: number;
    payable?: number;
    bcrs?: number;
    bcrsPaidViaCr?: number;
    bcrsPaidViaEvs?: number;
    unpaidBcrs?: number;
    bcrsLines?: number;
    crEarn?: number;
    redeemedCR?: number;
    skytrax?: number;
    gstExempt?: boolean;
    promotions?: InspectorPromo[];
    arrivalFlight?: InspectorFlight | null;
    departureFlight?: InspectorFlight | null;
    homeDeliveryDate?: string;
    consignments?: InspectorConsignment[];
    returns?: InspectorReturn[];
};

export type InspectorPromo = {
    code?: string;
    name?: string;
    type?: string;
    value?: number;
};

export type InspectorFlight = {
    flightNumber?: string;
    scheduledTime?: string;
    departure?: string;
    arrival?: string;
    dummy?: boolean;
};

export type InspectorAddress = {
    name?: string;
    line1?: string;
    line2?: string;
    town?: string;
    postalCode?: string;
    country?: string;
    phone?: string;
};

export type InspectorDiscount = {
    code?: string;
    value?: number;
};

export type InspectorEntry = {
    entryNumber?: number;
    productCode?: string;
    productName?: string;
    brand?: string;
    offerId?: string;
    merchant?: string;
    checkoutType?: string;
    quantity?: number;
    shippedQuantity?: number;
    consignmentQuantity?: number;
    basePrice?: number;
    totalPrice?: number;
    appliedCR?: number;
    tenantDiscount?: number;
    cagDiscount?: number;
    promoDiscount?: number;
    discountTotal?: number;
    bcrs?: number;
    bcrsPaidViaCr?: number;
    bcrsPaidViaEvs?: number;
    unpaidBcrs?: number;
    payable?: number;
    bcrsEligible?: boolean;
    evs?: number;
    gstAbsorbed?: boolean;
    gstExempt?: boolean;
    discounts?: InspectorDiscount[];
};

export type InspectorConsignment = {
    code?: string;
    status?: string;
    warehouse?: string;
    checkoutType?: string;
    deliveryMode?: string;
    deliverySlot?: string;
    deliveryCost?: number;
    consignmentTotal?: number;
    appliedCR?: number;
    promoDiscount?: number;
    tenantDiscount?: number;
    cagDiscount?: number;
    discountTotal?: number;
    productTotal?: number;
    bcrs?: number;
    bcrsPaidViaCr?: number;
    bcrsPaidViaEvs?: number;
    unpaidBcrs?: number;
    payable?: number;
    bcrsLines?: number;
    evs?: number;
    trackingId?: string;
    trackingUrl?: string;
    middlewareID?: string;
    shippingAddress?: InspectorAddress | null;
    entries?: InspectorEntry[];
};

export type InspectorReturnEntry = {
    productCode?: string;
    productName?: string;
    offerId?: string;
    entryNumber?: number;
    expectedQuantity?: number;
    receivedQuantity?: number;
    originalQuantity?: number;
    refundAmount?: number;
    unitBasePrice?: number;
    bcrs?: number;
    bcrsPaidViaCr?: number;
    bcrsPaidViaEvs?: number;
    unpaidBcrs?: number;
    payable?: number;
    bcrsEligible?: boolean;
    paidToCustomer?: number;
    appliedCR?: number;
    appliedCROriginal?: number;
    appliedCRPersisted?: number;
    refundedCrPoints?: number;
    evs?: number;
    evsOriginal?: number;
    evsRefunded?: number;
    bcrsRefunded?: number;
    bcrsOriginal?: number;
    refundBcrs?: boolean;
    bcrsSkipped?: boolean;
    lostBcrsViaCr?: number;
    lostBcrsViaEvs?: number;
    lostBcrsViaAmount?: number;
    tenantDiscount?: number;
    cagDiscount?: number;
    promoDiscount?: number;
    gstAbsorbed?: boolean;
    gstExempt?: boolean;
    status?: string;
    cancellationReason?: string;
};

export type InspectorReturn = {
    code?: string;
    status?: string;
    consignmentCode?: string;
    fullCancellation?: boolean;
    source?: string;
    sourceLabel?: string;
    sourceHint?: string;
    reason?: string;
    comment?: string;
    refundTotal?: number;
    deliveryCost?: number;
    appliedCR?: number;
    skytrax?: number;
    bcrs?: number;
    bcrsRefunded?: number;
    refundBcrs?: boolean;
    bcrsSkipped?: boolean;
    lostBcrsViaCr?: number;
    lostBcrsViaEvs?: number;
    lostBcrsViaAmount?: number;
    bcrsPaidViaCr?: number;
    bcrsPaidViaEvs?: number;
    unpaidBcrs?: number;
    payable?: number;
    refundedCrPoints?: number;
    tenantDiscount?: number;
    cagDiscount?: number;
    promoDiscount?: number;
    entryCrTotal?: number;
    entryEvsTotal?: number;
    entryRefundTotal?: number;
    entryBcrsTotal?: number;
    entryPaidTotal?: number;
    created?: string;
    entries?: InspectorReturnEntry[];
};

export type InspectorResult = {
    ok: boolean;
    env: string;
    hacUrl: string;
    output?: string;
    script?: string;
    error?: string;
    snapshot?: InspectorSnapshot;
};

export const runHacInspector = (payload: Pick<HacFileRequest, 'env' | 'hacUrl' | 'orderCode' | 'headless'>) =>
    hubJson<InspectorResult>('/api/hac/inspector/run', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export type RewardsInspectorMatch = {
    uid?: string;
    originalUid?: string;
    customerID?: string;
    ciamUID?: string;
    email?: string;
};

export type AtlasInspectorCall = {
    method?: string;
    signature?: string;
    request?: unknown;
    response?: unknown;
    ok?: boolean;
    error?: string;
    durationMs?: number;
};

export type RewardsInspectorSnapshot = {
    error?: string;
    lookup?: string;
    uid?: string;
    originalUid?: string;
    customerID?: string;
    ciamUID?: string;
    cardNumber?: string;
    email?: string;
    name?: string;
    groups?: string[];
    memberType?: string;
    currentTier?: string;
    matches?: RewardsInspectorMatch[];
    crPoints?: Record<string, unknown>;
    skyTrax?: Record<string, unknown>;
    atlas?: {
        bean?: string | null;
        className?: string;
        similar?: string[];
        discoveredMethods?: string[];
        calls?: AtlasInspectorCall[];
    };
};

export type RewardsInspectorResult = {
    ok: boolean;
    env: string;
    hacUrl: string;
    output?: string;
    script?: string;
    error?: string;
    snapshot?: RewardsInspectorSnapshot;
};

export const runHacRewardsInspector = (payload: {
    env: string;
    lookup?: string;
    email?: string;
    ciamUid?: string;
    cardNumber?: string;
    hacUrl?: string;
    headless?: boolean;
}) =>
    hubJson<RewardsInspectorResult>('/api/hac/inspector/rewards', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export type RewardsSavedUser = {
    email?: string;
    ciamUid?: string;
    cardNumber?: string;
    updatedAt?: string;
};

export const listRewardsUsers = () => hubJson<RewardsSavedUser[]>('/api/commerce/rewards-users');

export const saveRewardsUser = (body: RewardsSavedUser) =>
    hubJson<RewardsSavedUser>('/api/commerce/rewards-users', {
        method: 'POST',
        body: JSON.stringify(body)
    });

export const deleteRewardsUser = (key: string) =>
    hubJson<{ status: string }>(`/api/commerce/rewards-users?key=${encodeURIComponent(key)}`, { method: 'DELETE' });
