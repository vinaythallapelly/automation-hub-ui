import { hubJson } from '../../api/client';
import {
    canonicalCommerceEnv,
    channelOfSession,
    jwtClientId,
    loadOccFields,
    looksLikeJwt,
    readHubCommerceChannel,
    readHubCommerceEnv,
    readHubCommerceLang
} from '../../lib/hubEnv';

export type CommerceTarget = {
    id: string;
    name: string;
    hostBase: string;
    tokenUrl: string;
    ciamLoginUrl: string;
    preferRedirect?: string;
    site: string;
    wechatEnabled?: boolean;
};

export type CommerceSession = {
    env: string;
    channel?: string;
    clientId?: string;
    token: string;
    userId: string;
    ciamUid?: string;
    email?: string;
    name?: string;
    guestToken?: string;
    userToken?: string;
    userTokenExpiresAt?: number;
    cartId?: string;
    hostBase?: string;
    ciamLoginUrl?: string;
    preferRedirect?: string;
    loginMode?: string;
    reauth?: boolean;
    error?: string;
};

export const CHECKOUT_TYPES = [
    'HOMEDELIVERYNONTRAVELLER',
    'HOMEDELIVERYTRAVELLER',
    'ARRIVAL',
    'DEPARTURE',
    'LANDSIDE'
] as const;

export type CheckoutType = (typeof CHECKOUT_TYPES)[number];

export type Money = {
    formattedValue?: string;
    value?: number;
    currencyIso?: string;
};

export type AppliedVoucher = {
    voucherCode?: string;
    code?: string;
    name?: string;
    appliedValue?: Money;
    valueFormatted?: string;
    value?: number;
};

export type SkyTraxVoucherLine = {
    name: string;
    expiryDate?: string;
    amount: number;
    count: number;
};

export type RewardDetails = {
    crPoints?: {
        maximumRedemptionAmount?: number;
        redeemablePoints?: number;
        rewardPoints?: number;
        balanceAmount?: number;
    };
    skyTrax?: {
        totalVoucherValue?: number;
        maximumRedemptionAmount?: number;
        totalVoucherCount?: number;
        vouchers?: unknown;
        voucherList?: unknown;
        skyTraxVouchers?: unknown;
        evsVouchers?: unknown;
        eVouchers?: unknown;
        voucherDetails?: unknown;
        voucherEntries?: unknown;
        entries?: unknown;
    };
};

const SKYTRAX_VOUCHER_LIST_KEYS = [
    'vouchers',
    'voucherList',
    'skyTraxVouchers',
    'evsVouchers',
    'eVouchers',
    'voucherDetails',
    'voucherEntries',
    'entries'
] as const;

function rewardRecord(value: unknown): Record<string, unknown> | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return undefined;
    }
    return value as Record<string, unknown>;
}

function rewardString(row: Record<string, unknown>, keys: string[]): string {
    for (const key of keys) {
        const raw = row[key];
        if (typeof raw === 'string' && raw.trim()) {
            return raw.trim();
        }
    }
    return '';
}

function rewardNumber(row: Record<string, unknown>, keys: string[]): number {
    for (const key of keys) {
        const raw = row[key];
        if (typeof raw === 'number' && Number.isFinite(raw)) {
            return raw;
        }
        if (typeof raw === 'string' && raw.trim()) {
            const n = Number(raw.replace(/[^0-9.-]/g, ''));
            if (Number.isFinite(n)) {
                return n;
            }
        }
        const nested = rewardRecord(raw);
        if (nested && typeof nested.value === 'number' && Number.isFinite(nested.value)) {
            return nested.value;
        }
    }
    return 0;
}

function firstRewardArray(source: Record<string, unknown> | undefined): unknown[] {
    if (!source) {
        return [];
    }
    for (const key of SKYTRAX_VOUCHER_LIST_KEYS) {
        const value = source[key];
        if (Array.isArray(value) && value.length) {
            return value;
        }
        const nested = rewardRecord(value);
        if (!nested) {
            continue;
        }
        for (const inner of SKYTRAX_VOUCHER_LIST_KEYS) {
            const innerList = nested[inner];
            if (Array.isArray(innerList) && innerList.length) {
                return innerList;
            }
        }
    }
    return [];
}

/** Wallet vs this-order cap: OCC maximumRedemptionAmount, else min(wallet, payable). */
export function rewardCap(occMax: unknown, wallet: number, payable: number): number {
    const occ = typeof occMax === 'number' ? occMax : Number(occMax || 0);
    if (occ > 0) {
        return occ;
    }
    if (wallet <= 0) {
        return 0;
    }
    return Math.min(wallet, payable > 0 ? payable : wallet);
}

export function sgdPlain(amount: number, cents = false): string {
    if (!Number.isFinite(amount)) {
        return 'S$0';
    }
    if (cents || !Number.isInteger(amount)) {
        return `S$${amount.toFixed(2)}`;
    }
    return `S$${amount}`;
}

export function formatVoucherExpiry(raw?: string): string {
    if (!raw) {
        return '';
    }
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) {
        return raw.toLowerCase().startsWith('expir') ? raw : `Expires ${raw}`;
    }
    return `Expires ${parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

export function snapRewardAmount(value: number, step: number, min: number, max: number): number {
    if (!Number.isFinite(value) || value <= 0 || step <= 0) {
        return 0;
    }
    const snapped = Math.round(value / step) * step;
    if (snapped < min) {
        return 0;
    }
    return Number(Math.min(max, Math.max(0, snapped)).toFixed(2));
}

export function skyTraxVoucherLines(rewards: RewardDetails | Record<string, unknown> | null | undefined): SkyTraxVoucherLine[] {
    const root = rewardRecord(rewards);
    const sky = rewardRecord(root?.skyTrax) || root;
    return firstRewardArray(sky).map(item => {
        const row = rewardRecord(item) || {};
        return {
            name: rewardString(row, ['name', 'voucherName', 'description', 'title', 'productName', 'voucherType']),
            expiryDate: rewardString(row, ['expiryDate', 'expiry', 'expirationDate', 'validTo', 'expireDate', 'endDate']),
            amount: rewardNumber(row, ['amount', 'totalValue', 'voucherValue', 'value', 'redeemableValue', 'balance']),
            count: Math.round(rewardNumber(row, ['count', 'voucherCount', 'quantity', 'numberOfVouchers', 'qty']))
        };
    }).filter(line => line.name || line.amount || line.count);
}

export type CurrencyRow = {
    key?: string;
    value?: Money;
};

export type ChannelPrice = {
    channelCode?: string;
    code?: string;
    price?: CurrencyRow[] | Money;
    originPrice?: CurrencyRow[] | Money;
    bcrsDepositAmount?: CurrencyRow[] | Money;
    rewardPoints?: number;
    gstAbsorbed?: boolean;
};

export type CagOffer = {
    code: string;
    productCode?: string;
    shopName?: string;
    shopImageUrl?: string;
    stockStatus?: string;
    outOfStock?: boolean;
    quantity?: number;
    shopTogetherAvailableQuantity?: number;
    eligibleForBcrs?: boolean;
    bcrsDepositAmount?: CurrencyRow[] | Money;
    rewardPoints?: number;
    potentialPromotionLabels?: string[];
    price?: Money;
    originPrice?: Money;
    channelPrices?: ChannelPrice[];
};

export type ProductImage = {
    url?: string;
    imageType?: string;
    format?: string;
};

export type VariantQualifier = {
    name?: string;
    value?: string;
};

export type ProductVariant = {
    code?: string;
    images?: ProductImage[];
    offers?: CagOffer[];
    saleMeasureType?: string;
    variantOptionQualifiers?: VariantQualifier[];
    variant?: ProductVariant[];
};

export type ProductRanking = {
    categoryId?: string;
    categoryName?: string;
    categoryType?: string;
    operatorState?: string;
    rank?: number;
};

export type ProductHit = {
    code: string;
    name?: string;
    manufacturer?: string;
    description?: string;
    additionalDescription?: string;
    imageUrl?: string;
    inStock?: boolean;
    exclusive?: boolean;
    promo?: boolean;
    sellingFast?: boolean;
    newProduct?: boolean;
    onlyFewLeft?: boolean;
    from?: boolean;
    eligibleForBcrs?: boolean;
    cagGiftWrapping?: boolean;
    potentialPromotionLabels?: string[];
    originPrice?: Money;
    price?: Money;
    images?: ProductImage[];
    categories?: Array<{ code?: string; name?: string }>;
    brandCategories?: Array<{ code?: string; name?: string }>;
    offers?: CagOffer[];
    variantOptions?: ProductVariant[];
    selectedVariant?: string;
    selectedOffer?: string;
    selectedChannel?: string;
    ranking?: ProductRanking;
    sequence?: number;
};

export type ShopperMode = 'traveller' | 'nonTraveller';

/** Traveller PDP default: Departure, then Arrival, then Regular Delivery. */
export const TRAVELLER_POINTS = ['DEPARTURE', 'ARRIVAL', 'HOMEDELIVERYTRAVELLER'] as const;
/** Non-traveller PDP default: Regular Delivery, then Landside. */
export const NON_TRAVELLER_POINTS = ['HOMEDELIVERYNONTRAVELLER', 'LANDSIDE'] as const;

export const CHECKOUT_LABELS: Record<CheckoutType, string> = {
    ARRIVAL: 'On Arrival',
    DEPARTURE: 'At Departure',
    HOMEDELIVERYTRAVELLER: 'Delivery in SG (traveller)',
    HOMEDELIVERYNONTRAVELLER: 'Delivery in SG (non-traveller)',
    LANDSIDE: 'Landside'
};

export const CHECKOUT_HINTS: Partial<Record<CheckoutType, string>> = {
    ARRIVAL: 'Shop from 30 days to 12 hours before arrival and pick up at the iShopChangi Collection Centre in your arriving terminal.',
    DEPARTURE: 'Shop from 30 days to 12 hours before departure and pick up at the iShopChangi Collection Centre airside.',
    HOMEDELIVERYTRAVELLER: 'Delivered in Singapore for travellers. Arrival flight and delivery address/slot are required at checkout.',
    HOMEDELIVERYNONTRAVELLER: 'Delivered in Singapore for non-travellers.',
    LANDSIDE: 'Collect landside at the selected location.'
};

export type FacetValue = {
    code: string;
    name?: string;
    count?: number;
    selected?: boolean;
    facetValueData?: FacetValue[];
    query?: { query?: { value?: string }; url?: string };
};

export type SearchFacet = {
    code: string;
    name?: string;
    values?: FacetValue[];
};

const COUPON_MESSAGES_EN: Record<string, string> = {
    'cag.coupon.invalid': 'Sorry, this promo code is invalid.',
    'cag.coupon.expired': 'Sorry, this promo code is expired.',
    'cag.coupon.not.applicable.cart': 'Sorry, this promo code is not applicable to cart.',
    'cag.coupon.not.available': 'Sorry, this promo code is not available.',
    'coupon.invalid.code.provided': 'Sorry, this promo code is invalid.',
    'cag.coupon.not.active.expired': 'Sorry, this promo code is expired.',
    'cag.coupon.already.redeemed': 'This voucher is fully redeemed.',
    'cag.coupon.user.already.redeemed': 'You have already redeemed this voucher.',
    'cag.coupon.carttotalmin.amount.not.applicable': 'Spend ${amount} more to enjoy this voucher.',
    'cag.coupon.offer.min.amount.not.applicable': 'Spend ${amount} more on the offer to enjoy this voucher.',
    'cag.coupon.product.min.amount.not.applicable': 'Spend ${amount} more on the product to enjoy this voucher.',
    'cag.coupon.journeytype.min.amount.not.applicable': 'Spend ${amount} more on this journey to enjoy this voucher.',
    'cag.coupon.category.min.amount.not.applicable': 'Spend ${amount} more in this category to enjoy this voucher.',
    'cag.coupon.categories.not.applicable': 'This voucher is not applicable to items in your cart.',
    'cag.coupon.shop.not.applicable': 'This voucher is not applicable to shops in your cart.',
    'cag.coupon.brand.not.applicable': 'This voucher is not applicable to brands in your cart.',
    'cag.coupon.users.not.applicable': 'This voucher is not applicable to your account.',
    'cag.coupon.other.already.applied': 'Another promo code is already applied.',
    'cag.coupon.first.order': 'This voucher is only for a first order.',
    'cag.coupon.fully.redeemed.per.day': 'This voucher is fully redeemed for today.',
    'cag.coupon.signed.in': 'Sign in to use this voucher.',
    'cag.coupon.phone.not.verified': 'Verify your phone number to use this voucher.',
    'cag.coupon.product.exclusive.promo': 'This voucher cannot be combined with the current promotion.',
    'cag.payment.not.applicable': 'This voucher is not valid for the selected payment method.',
    'cag.payment.bin.not.applicable': 'This voucher is not valid for this card.',
    'cag.coupon.checkout.error.msg': 'This voucher is not valid for the current checkout.',
    'cag.coupon.gec.error.msg': 'This voucher is not valid for this checkout type.'
};

export function couponParamsOf(raw: unknown): Record<string, string> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return {};
    }
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
        const text = dealText(value);
        if (text) {
            out[key] = text;
        }
    }
    return out;
}

export function formatCouponMessage(message?: string, params: Record<string, string> = {}): string {
    const key = (message || '').trim();
    if (!key) {
        return '';
    }
    const template = COUPON_MESSAGES_EN[key] || (key.includes('.') ? key : key);
    return template.replace(/\$\{(\w+)\}|\{(\w+)\}/g, (_, a: string, b: string) => {
        const name = a || b;
        return params[name] || params[name.toLowerCase()] || '';
    }).replace(/\s+/g, ' ').trim();
}

export function isCouponApplyRace(message?: string): boolean {
    const key = (message || '').toLowerCase();
    return key.includes('expired')
        || key.includes('already.redeemed')
        || key.includes('fully.redeemed')
        || key.includes('not.available')
        || key.includes('invalid');
}

export function parseCouponError(error: unknown): { message: string; params: Record<string, string>; display: string } {
    const raw = error instanceof Error ? error.message : String(error);
    try {
        const json = JSON.parse(raw) as Record<string, unknown>;
        const first = Array.isArray(json.errors) ? json.errors[0] as Record<string, unknown> | undefined : json;
        const message = dealText(first?.message ?? json.message ?? json.error);
        const params = couponParamsOf(first?.params ?? json.params);
        return { message, params, display: formatCouponMessage(message, params) || message || raw.slice(0, 400) };
    } catch {
        return { message: raw, params: {}, display: raw.slice(0, 400) };
    }
}

export function parseCommerceError(error: unknown): string {
    const raw = error instanceof Error ? error.message : String(error);
    if (raw.includes('CHECKOUT_ERR_001')) {
        return 'Delivery date is before the earliest Hybris can fulfill (cutoff or holidays). Refresh Checkout 1 and save again.';
    }
    if (raw.includes('CHECKOUT_ERR_002')) {
        return 'Home-delivery checkout is not allowed for this cart.';
    }
    if (/invalid_token|Malformed token|Invalid access token/i.test(raw)) {
        return 'OCC session expired. Click CIAM login in the header, then search again.';
    }
    const coupon = parseCouponError(error);
    if (coupon.display && coupon.display !== raw) {
        return coupon.display;
    }
    try {
        const json = JSON.parse(raw);
        return json.error || json.message || raw;
    } catch {
        return raw.slice(0, 800);
    }
}

function post<T>(path: string, body: Record<string, unknown>, init: RequestInit = {}): Promise<T> {
    return hubJson<T>(path, {
        method: 'POST',
        body: JSON.stringify(body),
        ...init
    });
}

function occClientLooksTrusted(token: string): boolean {
    const id = jwtClientId(token).toLowerCase();
    return id.includes('cag') || id.includes('wechat') || id.includes('trusted') || id.includes('client');
}

/** OCC access token only — never a leftover CIAM/user opaque value. */
export function occTokenOf(session: CommerceSession | null | undefined): string {
    if (!session) {
        return '';
    }
    const ordered = isCiamLoggedIn(session)
        ? [session.token, session.guestToken, session.userToken]
        : [session.guestToken, session.token, session.userToken];
    const jwts = ordered
        .map(value => String(value || '').replace(/^Bearer\s+/i, '').trim())
        .filter(looksLikeJwt);
    return jwts.find(occClientLooksTrusted) || jwts[0] || '';
}

function sessionBody(session: CommerceSession, extra: Record<string, unknown> = {}) {
    const channel = channelOfSession(session);
    const headerEnv = canonicalCommerceEnv(readHubCommerceEnv());
    return {
        env: headerEnv || session.env,
        token: occTokenOf(session) || session.guestToken || session.token,
        userId: session.userId,
        cartId: session.cartId,
        channel,
        clientId: session.clientId,
        fields: loadOccFields(),
        lang: readHubCommerceLang(),
        ...extra
    };
}

export const getCommerceTargets = () => hubJson<CommerceTarget[]>('/api/commerce/targets');

export const commerceToken = (env: string, channel = readHubCommerceChannel(env), timeoutMs?: number) =>
    post<CommerceSession>('/api/commerce/token', { env, channel, fields: loadOccFields(), lang: readHubCommerceLang() },
        timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {});

export const commerceCiam = (session: Pick<CommerceSession, 'env' | 'token' | 'channel' | 'clientId'>, code: string) =>
    post<CommerceSession>('/api/commerce/ciam', {
        env: session.env,
        token: session.token,
        channel: channelOfSession(session) || readHubCommerceChannel(session.env),
        clientId: session.clientId,
        code,
        fields: loadOccFields(),
        lang: readHubCommerceLang()
    });

export const commerceShopperProfile = (session: Pick<CommerceSession, 'env' | 'token' | 'userId' | 'channel' | 'clientId'>) =>
    post<Pick<CommerceSession, 'email' | 'name' | 'userId' | 'ciamUid'>>('/api/commerce/me', {
        env: session.env,
        token: session.token,
        userId: session.userId,
        channel: channelOfSession(session) || readHubCommerceChannel(session.env),
        clientId: session.clientId,
        fields: loadOccFields(),
        lang: readHubCommerceLang()
    });

export const commerceOccProfile = (session: CommerceSession, fields = 'FULL') =>
    post<Record<string, unknown>>('/api/commerce/profile', sessionBody(session, { fields }));

export const commerceSessionFromToken = (env: string, token: string, channel = readHubCommerceChannel(env)) =>
    post<CommerceSession>('/api/commerce/session-from-token', {
        env,
        token,
        channel,
        fields: loadOccFields(),
        lang: readHubCommerceLang()
    });

/** Place-order style: Playwright fills CIAM email/password and returns an OCC user session. */
export const commerceCiamPlaywrightLogin = (body: {
    env: string;
    email: string;
    password?: string;
    channel?: string;
    headless?: boolean;
}) =>
    post<CommerceSession>('/api/commerce/ciam-playwright-login', {
        env: body.env,
        email: body.email,
        password: body.password,
        channel: body.channel || readHubCommerceChannel(body.env),
        headless: body.headless !== false,
        fields: loadOccFields(),
        lang: readHubCommerceLang()
    });

export const commerceSearch = (session: CommerceSession, query: string, currentPage: number | null = 0, pageSize: number | null = 48, fields = loadOccFields(), listing?: { brandSite?: boolean; fragrance?: boolean } | boolean) =>
    post<Record<string, unknown>>('/api/commerce/search', sessionBody(session, {
        query: listing ? query : normalizeOccSearchQuery(query),
        currentPage,
        pageSize,
        fields,
        storefrontListing: Boolean(listing),
        ...(typeof listing === 'object' ? listing : {})
    }));

export type CatalogCategory = { id: string; name?: string; subcategories?: CatalogCategory[] };
export type CatalogBrand = { id: string; name?: string; staffExclusive?: boolean };
type Suggestion = { code: string; name?: string; url?: string; staffExclusive?: boolean };
type SuggestionGroup = { suggestedCategories?: Suggestion[]; suggestedBrands?: Suggestion[]; suggestedProducts?: Suggestion[] };

export const commerceCatalogCategories = (session: CommerceSession) =>
    post<CatalogCategory>('/api/commerce/catalog/categories', sessionBody(session, { categoryId: '1', categoryMode: 'BOTH' }));

export const commerceCatalogBrands = (session: CommerceSession) =>
    post<{ brandList?: Array<{ code: string; brands?: CatalogBrand[] }> }>(
        '/api/commerce/catalog/brands', sessionBody(session));

export const commerceSearchSuggestions = (session: CommerceSession, query: string, mode: ShopperMode) =>
    post<{ suggestions?: SuggestionGroup[]; keywords?: Array<{ keyword: string }> }>('/api/commerce/search/suggestions', sessionBody(session, {
        query,
        collectionPoints: mode === 'traveller' ? TRAVELLER_POINTS : NON_TRAVELLER_POINTS
    }));

export type DealTabId = 'all' | 'foryou' | 'platform' | 'seller' | 'brands' | 'partners';

export type DealKind = 'voucher' | 'offer';

export type DealCard = {
    id: string;
    title: string;
    subtitle: string;
    validUntil?: string;
    terms?: string;
    badge?: string;
    group: Exclude<DealTabId, 'all' | 'foryou'> | 'other';
    voucherCode?: string;
    kind: DealKind;
    useIn?: string;
    shopNowUrl?: string;
    applied?: boolean;
    applicable?: boolean;
    unlockMessage?: string;
    /** OCC restriction key, same as apply voucher Error.message. */
    errorMessage?: string;
    /** OCC restriction params, same as apply voucher Error.params. */
    errorParams?: Record<string, string>;
    expiresLabel?: string;
    fullyRedeemed?: boolean;
};

export type VoucherDealSection = {
    title: string;
    items: DealCard[];
};

export type OccPagination = {
    currentPage: number;
    pageSize: number;
    totalPages: number;
    totalResults: number;
};

export type VoucherDealsBoard = {
    saved: string;
    applied: DealCard[];
    available: VoucherDealSection[];
    notApplicable: VoucherDealSection[];
    pagination?: OccPagination;
};

export const DEAL_TAB_QUERY: Record<DealTabId, string> = {
    all: '',
    foryou: 'foryou',
    platform: 'platform',
    seller: 'seller',
    brands: 'brands',
    partners: 'partners'
};

export const DEAL_DELIVERY_TYPE = 'HOMETRAVELLER';

export const commerceDeals = (session: CommerceSession, tabs = '', fields = loadOccFields()) =>
    post<Record<string, unknown>>('/api/commerce/deals', sessionBody(session, {
        tabs: tabs || undefined,
        deliveryType: DEAL_DELIVERY_TYPE,
        fields
    }));

function formatDealDate(value: string): string {
    if (!value) {
        return '';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return value;
    }
    return date.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function dealText(value: unknown): string {
    if (value == null) {
        return '';
    }
    if (typeof value === 'string' || typeof value === 'number') {
        return String(value).trim();
    }
    if (typeof value === 'object') {
        const row = value as Record<string, unknown>;
        return dealText(row.formattedValue ?? row.value ?? row.name ?? row.code ?? row.text);
    }
    return '';
}

function dealGroup(raw: string): DealCard['group'] {
    const value = raw.toLowerCase().replace(/[\s_-]+/g, '');
    if (value.includes('platform') || value.includes('isc') || value.includes('ishop') || value.includes('cag') || value.includes('sitewide') || value.includes('monarch')) {
        return 'platform';
    }
    if (value.includes('seller') || value.includes('merchant') || value.includes('mirakl') || value.includes('shop')) {
        return 'seller';
    }
    if (value.includes('brand')) {
        return 'brands';
    }
    if (value.includes('partner')) {
        return 'partners';
    }
    return 'other';
}

function asDealCard(raw: unknown, fallbackGroup: DealCard['group'], index: number): DealCard | null {
    if (!raw || typeof raw !== 'object') {
        return null;
    }
    const row = raw as Record<string, unknown>;
    const title = dealText(row.title ?? row.name ?? row.headline ?? row.dealName ?? row.promotionName ?? row.voucherName);
    const minSpend = dealText(row.minSpend ?? row.minimumSpend ?? row.minBasket ?? row.threshold);
    const cap = dealText(row.maxCap ?? row.discountCap ?? row.maximumDiscount ?? row.cap);
    const subtitle = dealText(row.subtitle ?? row.subTitle ?? row.description ?? row.shortDescription)
        || [minSpend && `S$${minSpend.replace(/^S\$/, '')} min spend.`, cap && `S$${cap.replace(/^S\$/, '')} discount cap.`]
            .filter(Boolean)
            .join(' ');
    if (Array.isArray(row.vouchers) || Array.isArray(row.tabs)) {
        return null;
    }
    const validUntil = formatDealDate(
        dealText(row.validityEndDate ?? row.validUntil ?? row.validTill ?? row.expiryDate ?? row.endDate ?? row.validTo)
    );
    const terms = dealText(row.terms ?? row.tcDescription ?? row.tnc ?? row.termsAndConditions ?? row.legal ?? row.tcUrl);
    const badge = dealText(row.badge ?? row.label ?? row.tag ?? row.ribbon ?? row.merchantName ?? row.brandName);
    const nestedVoucher = row.voucher && typeof row.voucher === 'object' ? row.voucher as Record<string, unknown> : {};
    const nestedCoupon = row.coupon && typeof row.coupon === 'object' ? row.coupon as Record<string, unknown> : {};
    const nestedPromotion = row.promotion && typeof row.promotion === 'object' ? row.promotion as Record<string, unknown> : {};
    const voucherCode = dealText(
        row.voucherCode
        ?? row.voucherId
        ?? nestedVoucher.code
        ?? nestedVoucher.voucherCode
        ?? nestedCoupon.code
        ?? nestedPromotion.code
        ?? row.couponCode
        ?? row.couponId
        ?? row.promotionCode
        ?? row.code
    );
    const kindRaw = dealText(row.kind ?? row.dealType ?? row.type ?? row.offerType).toLowerCase();
    const group = dealGroup(dealText(row.tab ?? row.tabs ?? row.category ?? row.group ?? row.source ?? row.channel) || fallbackGroup);
    const id = dealText(row.id ?? row.uid ?? voucherCode) || `${group}-${index}`;
    const status = dealText(row.status ?? row.state).toLowerCase().replace(/[\s-]+/g, '_');
    const applied = row.applied === true || row.isApplied === true || status === 'applied';
    const locked = row.greyedOut === true
        || row.applicable === false
        || row.notApplicable === true
        || row.eligible === false
        || status === 'notapplicable'
        || status === 'not_available'
        || status === 'fullyredeemed';
    const errorParams = couponParamsOf(row.params);
    const remaining = dealText(row.remainingAmount ?? row.shortfall ?? errorParams.shortfall ?? errorParams.amount ?? row.amountToUnlock ?? row.addMore);
    const errorMessage = dealText(row.message ?? row.unlockMessage ?? row.notApplicableReason ?? row.ineligibleReason);
    const fullyRedeemed = status === 'fullyredeemed'
        || errorMessage.toLowerCase().includes('already.redeemed')
        || errorMessage.toLowerCase().includes('fully.redeemed');
    const formatted = formatCouponMessage(errorMessage, errorParams);
    const shortfallText = remaining
        ? `Spend ${remaining.startsWith('$') || remaining.startsWith('S$') ? remaining : `$${remaining}`} more to enjoy this voucher.`
        : '';
    const unlockMessage = fullyRedeemed
        ? (formatted || 'This voucher is fully redeemed.')
        : (formatted || shortfallText || errorMessage);
    if (!title && !subtitle && !voucherCode) {
        return null;
    }
    return {
        id,
        title: title || 'Offer',
        subtitle,
        validUntil: validUntil || undefined,
        terms: terms || undefined,
        badge: badge || (dealText(row.sitewide) === 'true' ? 'Sitewide' : undefined),
        group,
        voucherCode: voucherCode || undefined,
        kind: kindRaw.includes('offer') ? 'offer' : 'voucher',
        useIn: dealText(row.useIn ?? row.usageWindow ?? row.validFor) || undefined,
        shopNowUrl: dealText(row.dealsUrl ?? row.useNowUrl ?? row.shopUrl ?? row.shopNow ?? row.shopNowUrl ?? row.url ?? row.redirectUrl ?? row.link ?? row.ctaUrl) || undefined,
        applied,
        applicable: applied ? false : !locked,
        unlockMessage: unlockMessage || undefined,
        errorMessage: errorMessage || undefined,
        errorParams: Object.keys(errorParams).length ? errorParams : undefined,
        fullyRedeemed,
        expiresLabel: dealText(row.expiresIn ?? row.expiryCountdown ?? row.remainingTime ?? row.useIn) || undefined
    };
}

const DEAL_LIST_KEYS = ['deals', 'dealList', 'vouchers', 'offers', 'dealWsDTO', 'dealsWsDTO', 'voucherList', 'offerList'];

function collectDealNodes(raw: unknown, inherited: DealCard['group'], into: DealCard[], depth = 0) {
    if (raw == null || depth > 5) {
        return;
    }
    if (Array.isArray(raw)) {
        raw.forEach((item, index) => {
            const card = asDealCard(item, inherited, into.length + index);
            if (card) {
                into.push(card);
            } else {
                collectDealNodes(item, inherited, into, depth + 1);
            }
        });
        return;
    }
    if (typeof raw !== 'object') {
        return;
    }
    const row = raw as Record<string, unknown>;
    const self = asDealCard(row, inherited, into.length);
    if (self && DEAL_LIST_KEYS.every(key => row[key] == null)) {
        into.push(self);
        return;
    }
    for (const key of DEAL_LIST_KEYS) {
        if (row[key] != null) {
            collectDealNodes(row[key], inherited, into, depth + 1);
        }
    }
    for (const [key, value] of Object.entries(row)) {
        if (DEAL_LIST_KEYS.includes(key) || value == null || typeof value !== 'object') {
            continue;
        }
        const grouped = dealGroup(key);
        if (grouped !== 'other' || Array.isArray(value)) {
            collectDealNodes(value, grouped === 'other' ? inherited : grouped, into, depth + 1);
        }
    }
}

export function asDeals(payload: Record<string, unknown> | null | undefined): DealCard[] {
    const cards: DealCard[] = [];
    collectDealNodes(payload || {}, 'other', cards);
    const seen = new Set<string>();
    return cards.filter(card => {
        const key = `${card.id}|${card.title}|${card.voucherCode || ''}`;
        if (seen.has(key)) {
            return false;
        }
        seen.add(key);
        return true;
    });
}

function cardsAt(raw: unknown, fallback: DealCard['group'] = 'other'): DealCard[] {
    if (raw == null) {
        return [];
    }
    if (Array.isArray(raw)) {
        return raw.map((item, index) => asDealCard(item, fallback, index)).filter((item): item is DealCard => item != null);
    }
    if (typeof raw === 'object') {
        return asDeals(raw as Record<string, unknown>);
    }
    return [];
}

function firstList(row: Record<string, unknown>, keys: string[]): DealCard[] {
    for (const key of keys) {
        if (row[key] != null) {
            return cardsAt(row[key], dealGroup(key));
        }
    }
    return [];
}

function notApplicableSections(raw: unknown): { title: string; items: DealCard[] }[] {
    if (raw == null) {
        return [];
    }
    if (Array.isArray(raw)) {
        const items = cardsAt(raw);
        return items.length ? [{ title: groupTitle(items[0].group), items }] : [];
    }
    if (typeof raw !== 'object') {
        return [];
    }
    const row = raw as Record<string, unknown>;
    const nested = Object.entries(row)
        .filter(([, value]) => Array.isArray(value))
        .map(([key, value]) => {
            const group = dealGroup(key);
            const items = cardsAt(value, group);
            return { title: groupTitle(group === 'other' ? 'other' : group), items };
        })
        .filter(section => section.items.length > 0);
    if (nested.length > 0) {
        return nested;
    }
    const items = cardsAt(raw);
    return items.length ? [{ title: groupTitle(items[0].group), items }] : [];
}

export function groupTitle(group: DealCard['group'] | string): string {
    switch (String(group || '').toLowerCase().replace(/[\s_-]+/g, '')) {
        case 'platform':
        case 'ishopchangi':
        case 'isc':
            return 'Platform';
        case 'seller':
            return 'Seller';
        case 'brands':
        case 'brand':
            return 'Brands';
        case 'partners':
        case 'partnersothers':
            return 'Partners & Others';
        case 'foryou':
            return 'For You';
        default:
            return 'Vouchers';
    }
}

function voucherBuckets(payload: unknown): Record<string, unknown>[] {
    if (Array.isArray(payload)) {
        return payload.filter(item => item && typeof item === 'object') as Record<string, unknown>[];
    }
    if (payload && typeof payload === 'object') {
        const row = payload as Record<string, unknown>;
        if (Array.isArray(row.voucherDeals)) {
            return voucherBuckets(row.voucherDeals);
        }
        if (Array.isArray(row.tabs)) {
            return [row];
        }
    }
    return [];
}

function flatCards(vouchers: unknown, kind: 'applied' | 'available' | 'locked'): DealCard[] {
    return cardsAt(vouchers).map(item => ({
        ...item,
        applied: kind === 'applied' || item.applied,
        applicable: kind === 'available'
    }));
}

function flatSection(vouchers: unknown, title: string, kind: 'applied' | 'available' | 'locked'): VoucherDealSection[] {
    const items = flatCards(vouchers, kind);
    return items.length ? [{ title, items }] : [];
}

function sectionsFromOccTabs(tabs: unknown, kind: 'applied' | 'available' | 'locked'): VoucherDealSection[] {
    if (!Array.isArray(tabs)) {
        return [];
    }
    return tabs.map(tab => {
        const row = (tab && typeof tab === 'object' ? tab : {}) as Record<string, unknown>;
        const code = dealText(row.code ?? row.tabName);
        const title = dealText(row.tabName) || groupTitle(dealGroup(code));
        const group = dealGroup(code || title);
        const items = cardsAt(row.vouchers, group).map(item => ({
            ...item,
            group: item.group === 'other' ? group : item.group,
            applied: kind === 'applied',
            applicable: kind === 'available'
        }));
        return { title, items };
    }).filter(section => section.items.length > 0);
}

export function asVoucherDeals(payload: unknown): VoucherDealsBoard {
    const buckets = voucherBuckets(payload);
    if (buckets.length > 0) {
        const applied: DealCard[] = [];
        const available: VoucherDealSection[] = [];
        const notApplicable: VoucherDealSection[] = [];
        let saved = '';
        for (const bucket of buckets) {
            saved = saved || dealText(bucket.savedAmount ?? bucket.totalSaved ?? bucket.youHaveSaved ?? bucket.saved);
            const name = dealText(bucket.tabName ?? bucket.name ?? bucket.code).toUpperCase().replace(/[\s-]+/g, '_');
            if (name.includes('NOT_AVAILABLE') || name.includes('UNAVAILABLE') || name === 'NOTAVAILABLE') {
                const tabbed = sectionsFromOccTabs(bucket.tabs, 'locked');
                notApplicable.push(...(tabbed.length ? tabbed : flatSection(bucket.vouchers, 'Not available', 'locked')));
            } else if (name.includes('APPLIED')) {
                const flat = flatCards(bucket.vouchers, 'applied');
                applied.push(...(flat.length ? flat : sectionsFromOccTabs(bucket.tabs, 'applied').flatMap(section => section.items)));
            } else if (name.includes('AVAILABLE')) {
                const flat = flatSection(bucket.vouchers, 'Available', 'available');
                available.push(...(flat.length ? flat : sectionsFromOccTabs(bucket.tabs, 'available')));
            }
        }
        return { saved, applied, available, notApplicable, pagination: firstOccPagination(payload, buckets) };
    }
    const row = (payload && typeof payload === 'object' && !Array.isArray(payload)
        ? payload
        : {}) as Record<string, unknown>;
    const saved = dealText(row.savedAmount ?? row.totalSaved ?? row.youHaveSaved ?? row.saved ?? row.totalDiscount);
    const applied = firstList(row, ['appliedVouchers', 'appliedDeals', 'applied', 'selectedVouchers']);
    const availableItems = firstList(row, ['availableVouchers', 'applicableVouchers', 'eligibleVouchers', 'availableDeals', 'available']);
    const locked = notApplicableSections(row.notApplicableVouchers ?? row.inapplicableVouchers ?? row.lockedVouchers ?? row.notApplicableDeals ?? row.notApplicable);
    return {
        saved,
        applied,
        available: availableItems.length ? [{ title: 'Available', items: availableItems }] : [],
        notApplicable: locked,
        pagination: firstOccPagination(payload)
    };
}

export function firstOccPagination(payload: unknown, extra: unknown[] = []): OccPagination | undefined {
    const direct = occPaginationOf(payload);
    if (direct) {
        return direct;
    }
    if (Array.isArray(payload)) {
        for (const item of payload) {
            const nested = occPaginationOf(item);
            if (nested) {
                return nested;
            }
        }
    }
    if (payload && typeof payload === 'object') {
        const row = payload as Record<string, unknown>;
        for (const key of ['voucherDeals', 'deals', 'data']) {
            const nested = firstOccPagination(row[key]);
            if (nested) {
                return nested;
            }
        }
    }
    for (const item of extra) {
        const nested = occPaginationOf(item);
        if (nested) {
            return nested;
        }
    }
    return undefined;
}

function occPaginationOf(raw: unknown): OccPagination | undefined {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return undefined;
    }
    const row = raw as Record<string, unknown>;
    const node = row.pagination && typeof row.pagination === 'object' && !Array.isArray(row.pagination)
        ? row.pagination as Record<string, unknown>
        : (row.pageSize != null || row.totalPages != null || row.totalResults != null || row.numberOfPages != null
            ? row
            : null);
    if (!node) {
        return undefined;
    }
    const currentPage = Number(node.currentPage ?? node.page ?? 0);
    const pageSize = Number(node.pageSize ?? node.size ?? 0);
    const totalResults = Number(node.totalResults ?? node.totalNumberOfResults ?? node.total ?? 0);
    let totalPages = Number(node.totalPages ?? node.numberOfPages ?? node.pageCount ?? 0);
    if (!Number.isFinite(totalPages) || totalPages < 1) {
        totalPages = pageSize > 0 && Number.isFinite(totalResults)
            ? Math.max(1, Math.ceil(totalResults / pageSize))
            : 1;
    }
    if (!Number.isFinite(currentPage) && !Number.isFinite(pageSize)) {
        return undefined;
    }
    return {
        currentPage: Number.isFinite(currentPage) && currentPage > 0 ? currentPage : 0,
        pageSize: Number.isFinite(pageSize) && pageSize > 0 ? pageSize : 0,
        totalPages: Math.max(1, totalPages),
        totalResults: Number.isFinite(totalResults) && totalResults > 0 ? totalResults : 0
    };
}

export function appliedDealCards(cart: Record<string, unknown> | null | undefined): DealCard[] {
    return appliedVouchers(cart).map((voucher, index) => {
        const code = voucherCodeOf(voucher);
        const discount = voucherDiscount(voucher, cart);
        return {
            id: code || `applied-${index}`,
            title: dealText(voucher.name) || code || 'Voucher',
            subtitle: discount ? `${typeof discount === 'object' ? dealText(discount) : String(discount)} off` : '',
            group: 'other' as const,
            voucherCode: code || undefined,
            kind: 'voucher' as const,
            applied: true,
            applicable: false
        };
    });
}

type ProductFilters = {
    collectionPoints: string[];
    sellerTypes: string[];
    colorTypes: string[];
};

type ProductSelection = Pick<ProductHit, 'selectedVariant' | 'selectedOffer' | 'selectedChannel' | 'offers'>;

export const commerceProductInventory = (session: CommerceSession, productCode: string, collectionPoints: string[]) =>
    post<ProductHit>('/api/commerce/products/inventory', sessionBody(session, { productCode, collectionPoints }));

export const commerceProductSelection = (session: CommerceSession, productCode: string, filters: ProductFilters) =>
    post<ProductSelection>('/api/commerce/products/selected-variant', sessionBody(session, { productCode, ...filters }));

export const commerceProductOffer = (session: CommerceSession, offerCode: string) =>
    post<CagOffer>('/api/commerce/products/offer', sessionBody(session, { offerCode }));

export const commerceProduct = (session: CommerceSession, productCode: string, fields = loadOccFields()) =>
    post<ProductHit>('/api/commerce/products', sessionBody(session, { productCode, fields }));

export const commerceCreateCart = (session: CommerceSession, referenceGuid?: string) =>
    post<Record<string, unknown>>('/api/commerce/carts', sessionBody(session, referenceGuid ? { referenceGuid } : {}));

export const commerceShopTogetherEnable = (session: CommerceSession) =>
    post<Record<string, unknown>>('/api/commerce/weshop/enable', sessionBody(session));

export const commerceShopTogetherHasList = (session: CommerceSession) =>
    post<Record<string, unknown>>('/api/commerce/weshop/has', sessionBody(session));

export const commerceShopTogetherHomepage = (session: CommerceSession, role?: 'shopper' | 'buyer') =>
    post<Record<string, unknown>>('/api/commerce/weshop/homepage', sessionBody(session, role ? { shopTogetherRole: role } : {}));

export const commerceCreateShopTogether = (session: CommerceSession, payload: {
    name: string;
    note?: string;
    collectionPoint: string;
    expiryDate: string;
    brands?: string[];
    merchants?: string[];
    staffPrice?: boolean;
    salePrice?: boolean;
    productCodes?: string[];
    campaignExpiryDate?: string;
}, campaign = false) =>
    post<Record<string, unknown>>('/api/commerce/weshop/create', sessionBody(session, { payload, campaign }));

export const commerceJoinShopTogether = (session: CommerceSession, listCode: string) =>
    post<Record<string, unknown>>('/api/commerce/weshop/join', sessionBody(session, { listCode }));

export const commerceLeaveShopTogether = (session: CommerceSession) =>
    post<Record<string, unknown>>('/api/commerce/weshop/leave', sessionBody(session));

export const commerceDeleteShopTogether = (session: CommerceSession) =>
    post<Record<string, unknown>>('/api/commerce/weshop/delete', sessionBody(session));

export const commerceUpdateShopTogether = (session: CommerceSession, payload: Record<string, unknown>) =>
    post<Record<string, unknown>>('/api/commerce/weshop/update', sessionBody(session, { payload }));

export const commerceShopTogetherPreLanding = (session: CommerceSession, listCode: string) =>
    post<Record<string, unknown>>('/api/commerce/weshop/pre-landing', sessionBody(session, { listCode }));

export const commerceShopTogetherCart = (session: CommerceSession, role: 'shopper' | 'buyer' = 'shopper') =>
    post<Record<string, unknown>>('/api/commerce/weshop/cart', sessionBody(session, { shopTogetherRole: role }));

export const commerceShopTogetherCount = (session: CommerceSession, role: 'shopper' | 'buyer' = 'shopper') =>
    post<Record<string, unknown>>('/api/commerce/weshop/count', sessionBody(session, { shopTogetherRole: role }));

export const commerceAddShopTogetherEntry = (
    session: CommerceSession,
    offerCode: string,
    quantity: number,
    checkoutType: string,
    role: 'shopper' | 'buyer' = 'shopper'
) =>
    post<Record<string, unknown>>('/api/commerce/weshop/entries', sessionBody(session, {
        productCode: offerCode,
        quantity,
        checkoutType,
        shopTogetherRole: role
    }));

export const commerceRemoveShopTogetherEntry = (
    session: CommerceSession,
    offerCode: string,
    role: 'shopper' | 'buyer',
    weShopCartCode?: string
) =>
    post<Record<string, unknown>>('/api/commerce/weshop/entries/remove', sessionBody(session, {
        offerCode,
        shopTogetherRole: role,
        ...(weShopCartCode ? { weShopCartCode } : {})
    }));

export const commerceShopTogetherQty = (
    session: CommerceSession,
    offerCode: string,
    quantity: number,
    role: 'shopper' | 'buyer',
    extra: { entryNumber?: number; buyers?: string } = {}
) =>
    post<Record<string, unknown>>('/api/commerce/weshop/entries/qty', sessionBody(session, {
        offerCode,
        productCode: offerCode,
        quantity,
        shopTogetherRole: role,
        ...(extra.entryNumber != null ? { entryNumber: extra.entryNumber } : {}),
        ...(extra.buyers ? { buyers: extra.buyers } : {})
    }));

export const commerceShopTogetherLock = (session: CommerceSession) =>
    post<Record<string, unknown>>('/api/commerce/weshop/lock', sessionBody(session));

export const commerceShopTogetherFinalPrice = (session: CommerceSession, buyers: string) =>
    post<Record<string, unknown>>('/api/commerce/weshop/final-price', sessionBody(session, { buyers }));

export const commerceRemoveShopTogetherBuyers = (session: CommerceSession, buyers: string) =>
    post<Record<string, unknown>>('/api/commerce/weshop/buyers/remove', sessionBody(session, { buyers }));

export type ShopTogetherContext = {
    enabled: boolean;
    hasList: boolean;
    staffUser: boolean;
    shopper: boolean;
    checkoutType?: string;
    collectionPoint?: string;
    expiryDate?: string;
    deadlineLabel?: string;
    name?: string;
    code?: string;
    url?: string;
};

function shopTogetherFlag(node: Record<string, unknown> | null | undefined, keys: string[]): boolean | null {
    if (!node) {
        return null;
    }
    for (const key of keys) {
        const value = node[key];
        if (typeof value === 'boolean') {
            return value;
        }
        if (value === 'true' || value === 'false') {
            return value === 'true';
        }
    }
    return null;
}

function shopTogetherText(node: Record<string, unknown> | null | undefined, keys: string[]): string {
    if (!node) {
        return '';
    }
    for (const key of keys) {
        const value = node[key];
        if (value != null && String(value).trim()) {
            return String(value).trim();
        }
    }
    return '';
}

export function formatShopTogetherDeadline(value: unknown): string {
    if (value == null || value === '') {
        return '';
    }
    const date = typeof value === 'number' ? new Date(value) : new Date(String(value));
    if (Number.isNaN(date.getTime())) {
        return String(value);
    }
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    return `${day}/${month}/${date.getFullYear()}`;
}

export async function loadShopTogetherContext(session: CommerceSession): Promise<ShopTogetherContext> {
    const [enableBody, hasBody] = await Promise.all([
        commerceShopTogetherEnable(session).catch(() => null),
        commerceShopTogetherHasList(session).catch(() => null)
    ]);
    const enable = asRecord(enableBody);
    const has = asRecord(hasBody);
    const shopper = shopTogetherFlag(has, ['shopper']) ?? false;
    const homeBody = shopTogetherFlag(has, ['hasWeShopCart', 'hasWeShop'])
        ? await commerceShopTogetherHomepage(session, shopper ? 'shopper' : 'buyer').catch(() => null)
        : null;
    const home = asRecord(homeBody);
    const collectionPoint = shopTogetherText(home, ['collectionPoint']) || shopTogetherText(has, ['checkoutType']);
    const expiry = home?.expiryDate ?? home?.campaignExpiryDate;
    return {
        enabled: shopTogetherFlag(enable, ['shopTogetherActive'])
            ?? shopTogetherFlag(has, ['shopTogetherEnabled'])
            ?? true,
        hasList: Boolean(
            shopTogetherFlag(has, ['hasWeShopCart', 'hasWeShop'])
            || shopTogetherText(home, ['code', 'name'])
        ),
        staffUser: shopTogetherFlag(has, ['staffUser']) ?? false,
        shopper: shopper || Boolean(shopTogetherText(home, ['code'])),
        checkoutType: shopTogetherText(has, ['checkoutType']) || collectionPoint || undefined,
        collectionPoint: collectionPoint || undefined,
        expiryDate: expiry == null ? undefined : String(expiry),
        deadlineLabel: formatShopTogetherDeadline(expiry) || undefined,
        name: shopTogetherText(home, ['name']) || undefined,
        code: shopTogetherText(home, ['code']) || shopTogetherText(has, ['code']) || undefined,
        url: shopTogetherText(home, ['url']) || undefined
    };
}

type CartReadOptions = {
    storefrontCart?: boolean;
    checkoutType?: string;
    refreshCart?: boolean;
    partialCheckout?: boolean;
};

export const commerceGetCart = (session: CommerceSession, options?: CartReadOptions) =>
    post<Record<string, unknown>>('/api/commerce/carts/get', sessionBody(session, options));

export const commerceAddEntry = (session: CommerceSession, offerCode: string, quantity = 1, checkoutType = 'HOMEDELIVERYNONTRAVELLER', pwpCode?: string, specificDeliveryType?: string, storefrontCart?: boolean) =>
    post<Record<string, unknown>>('/api/commerce/carts/entries', sessionBody(session, {
        productCode: offerCode,
        quantity,
        checkoutType,
        specificDeliveryType,
        storefrontCart,
        ...(pwpCode ? { pwpCode } : {})
    }));

export const commercePatchQty = (session: CommerceSession, entryNumber: number, quantity: number, specificDeliveryType?: string, storefrontCart?: boolean) =>
    post<Record<string, unknown>>('/api/commerce/carts/entries/qty', sessionBody(session, { entryNumber, quantity, specificDeliveryType, storefrontCart }));

export const commerceRemoveEntry = (session: CommerceSession, entryNumber: number) =>
    post<Record<string, unknown>>('/api/commerce/carts/entries/remove', sessionBody(session, { entryNumber }));

export const commerceCheckEntries = (session: CommerceSession, selectedEntries: SelectedCartEntry[]) =>
    post<Record<string, unknown>>('/api/commerce/carts/entries/check', sessionBody(session, { selectedEntries }));

export const commerceUncheckEntries = (session: CommerceSession, selectedEntries: SelectedCartEntry[]) =>
    post<Record<string, unknown>>('/api/commerce/carts/entries/uncheck', sessionBody(session, { selectedEntries }));

export const commerceRemoveWishlistEntries = (session: CommerceSession, selectedEntries: SelectedCartEntry[]) =>
    post<Record<string, unknown>>('/api/commerce/carts/entries/wishlist/remove', sessionBody(session, { selectedEntries }));

export const commerceUpdateWishlistQty = (
    session: CommerceSession,
    offerId: string,
    checkoutType: string,
    quantity: number,
    pwpCode?: string,
    oddEntry?: boolean
) =>
    post<Record<string, unknown>>('/api/commerce/carts/entries/wishlist/qty', sessionBody(session, {
        productCode: offerId,
        checkoutType,
        quantity,
        ...(pwpCode ? { pwpCode } : {}),
        ...(oddEntry != null ? { oddEntry } : {})
    }));

export const VOUCHER_DEALS_PAGE_SIZE_KEY = 'commerceVoucherDealsPageSize';
export const VOUCHER_DEALS_PAGE_SIZES = [20, 100, 500, 1000] as const;
export const VOUCHER_DEALS_PAGE_SIZE_MAX = 1000;
export const VOUCHER_DEALS_PAGE_SIZE = 100;

export function clampVoucherDealsPageSize(value: unknown): number {
    const size = Number(value);
    if (!Number.isFinite(size) || size < 1) {
        return VOUCHER_DEALS_PAGE_SIZE;
    }
    return Math.min(Math.floor(size), VOUCHER_DEALS_PAGE_SIZE_MAX);
}

export function loadVoucherDealsPageSize(): number {
    try {
        return clampVoucherDealsPageSize(localStorage.getItem(VOUCHER_DEALS_PAGE_SIZE_KEY));
    } catch {
        return VOUCHER_DEALS_PAGE_SIZE;
    }
}

export function persistVoucherDealsPageSize(pageSize: number): number {
    const size = clampVoucherDealsPageSize(pageSize);
    localStorage.setItem(VOUCHER_DEALS_PAGE_SIZE_KEY, String(size));
    return size;
}

export const commerceVoucherDeals = (
    session: CommerceSession,
    currentPage = 0,
    pageSize = loadVoucherDealsPageSize()
) =>
    post<unknown>('/api/commerce/carts/voucherdeals', sessionBody(session, {
        currentPage,
        pageSize: clampVoucherDealsPageSize(pageSize)
    }));

export const commerceApplyVoucher = (session: CommerceSession, voucherId: string, voucherWallet = false) =>
    post<Record<string, unknown>>('/api/commerce/carts/vouchers', sessionBody(session, {
        voucherId,
        ...(voucherWallet ? { voucherWallet: true } : {})
    }));

export const commerceDeleteVoucher = (session: CommerceSession, voucherId: string, voucherWallet = false) =>
    post<Record<string, unknown>>('/api/commerce/carts/vouchers/remove', sessionBody(session, {
        voucherId,
        ...(voucherWallet ? { voucherWallet: true } : {})
    }));

export const commerceRewardDetails = (session: CommerceSession) =>
    post<RewardDetails>('/api/commerce/carts/rewards', sessionBody(session));

export const commerceRedeemCr = (session: CommerceSession, redemptionValue: number, redemptionCycle = 'CURRENT') =>
    post<Record<string, unknown>>('/api/commerce/carts/rewards/cr', sessionBody(session, { redemptionValue, redemptionCycle }));

export const commerceResetCr = (session: CommerceSession) =>
    post<Record<string, unknown>>('/api/commerce/carts/rewards/cr/reset', sessionBody(session));

export const commerceRedeemEvs = (session: CommerceSession, redemptionValue: number) =>
    post<Record<string, unknown>>('/api/commerce/carts/rewards/evs', sessionBody(session, { redemptionValue }));

export const commerceResetEvs = (session: CommerceSession) =>
    post<Record<string, unknown>>('/api/commerce/carts/rewards/evs/reset', sessionBody(session));

export const commerceRedeemSkyTraxVoucher = (session: CommerceSession) =>
    post<Record<string, unknown>>('/api/commerce/carts/rewards/evs/redeem', sessionBody(session));

export const commerceDelivery = (session: CommerceSession) =>
    post<Record<string, unknown>>('/api/commerce/carts/delivery', sessionBody(session));

export const commerceHomeDelivery = (session: CommerceSession, address: Record<string, unknown> = {}) =>
    post<Record<string, unknown>>('/api/commerce/carts/delivery/home', sessionBody(session, address));

export const commerceSaveDelivery = (session: CommerceSession, delivery: Record<string, unknown>) =>
    post<Record<string, unknown>>('/api/commerce/carts/delivery/save', sessionBody(session, { delivery }));

export const commerceCreateAddress = (session: CommerceSession, address: Record<string, unknown>) =>
    post<Record<string, unknown>>('/api/commerce/carts/address', sessionBody(session, address));

export const commerceAddresses = (session: CommerceSession) =>
    post<Record<string, unknown>>('/api/commerce/addresses', sessionBody(session));

export const commerceSaveCollection = (session: CommerceSession, collection: Record<string, unknown>) =>
    post<Record<string, unknown>>('/api/commerce/carts/collection/save', sessionBody(session, { collection }));

export const commerceValidateCart = (session: CommerceSession, refreshCart?: boolean) =>
    post<Record<string, unknown>>('/api/commerce/carts/validate', sessionBody(session, { refreshCart }));

export const commerceSearchFlights = (session: CommerceSession, flightType: string, flightNumber: string, formattedDate: string,
    options?: { storefrontCart: true; checkoutType?: CheckoutType }) =>
    post<Record<string, unknown>>('/api/commerce/flights/search', sessionBody(session, { flightType, flightNumber, formattedDate, ...options }));

export const commerceSaveFlight = (session: CommerceSession, flightType: string, flightNumber: string, scheduledTime: string, formattedDate?: string) =>
    post<Record<string, unknown>>('/api/commerce/flights/save', sessionBody(session, {
        flightType,
        flightNumber,
        scheduledTime,
        formattedDate: formattedDate || scheduledTime.slice(0, 10)
    }));

export type FlightAirport = {
    cityName?: string;
    portCode?: string;
    portName?: string;
};

export type ScheduledFlight = {
    flightNumber?: string;
    scheduledDateString?: string;
    arrivalDateTime?: string;
    departureDateTime?: string;
    arrivalDateTimeString?: string;
    departureDateTimeString?: string;
    departureAirport?: FlightAirport;
    arrivalAirport?: FlightAirport;
};

export function asFlights(payload: Record<string, unknown> | null | undefined): ScheduledFlight[] {
    const list = payload?.scheduledFlights;
    return Array.isArray(list) ? list as ScheduledFlight[] : [];
}

export function toOccLocalDateTime(value: string | null | undefined): string {
    if (!value) {
        return '';
    }
    const trimmed = String(value).trim();
    const withTime = trimmed.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2}))?/);
    if (withTime) {
        return `${withTime[1]}:${withTime[2] || '00'}`;
    }
    const dateOnly = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    return dateOnly ? `${dateOnly[1]}T00:00:00` : trimmed.slice(0, 19);
}

export function flightDateTime(flight: ScheduledFlight, flightType: string): string {
    const raw = flight.scheduledDateString
        || (flightType === 'ARRIVAL' ? (flight.arrivalDateTimeString || '') : (flight.departureDateTimeString || ''))
        || (flightType === 'ARRIVAL' ? (flight.arrivalDateTime || '') : (flight.departureDateTime || ''))
        || flight.scheduledDateString
        || '';
    return toOccLocalDateTime(raw);
}

export function flightRouteTitle(flight: ScheduledFlight): string {
    const from = flight.departureAirport?.cityName || flight.departureAirport?.portName || flight.departureAirport?.portCode || 'Origin';
    const to = flight.arrivalAirport?.cityName || flight.arrivalAirport?.portName || flight.arrivalAirport?.portCode || 'Singapore';
    return `${from} to ${to} · ${flight.flightNumber || ''}`.trim();
}

export function flightWhenLabel(flight: ScheduledFlight, flightType: string): string {
    const iso = flightDateTime(flight, flightType);
    const date = iso ? new Date(iso.includes('T') ? iso : `${iso}T00:00:00`) : null;
    if (!date || Number.isNaN(date.getTime())) {
        return flight.scheduledDateString || '';
    }
    const day = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', weekday: 'long' });
    const hours = date.getHours();
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${day} | ${hours}:${minutes}`;
}

export const commerceOrders = (session: CommerceSession, currentPage?: number) =>
    post<Record<string, unknown>>('/api/commerce/orders', sessionBody(session, { currentPage }));

export const commerceActiveOrders = (session: CommerceSession) =>
    post<Record<string, unknown>>('/api/commerce/active-orders', sessionBody(session));

export const commerceOrder = (session: CommerceSession, orderCode: string, fields = 'FULL') =>
    post<Record<string, unknown>>('/api/commerce/orders/detail', sessionBody(session, { orderCode, fields }));

export const commerceCancelOrder = (session: CommerceSession, orderCode: string, reason = 'REFUND_101') =>
    post<Record<string, unknown>>('/api/commerce/orders/cancel', sessionBody(session, { orderCode, reason }));

export const commerceMiddlewareCancel = (session: CommerceSession, payload: Record<string, unknown>) =>
    commerceMiddlewareCancelForEnv(session.env, payload);

export const commerceMiddlewareRevise = (session: CommerceSession, payload: Record<string, unknown>) =>
    commerceMiddlewareReviseForEnv(session.env, payload);

export const commerceMiddlewareCancelForEnv = (env: string, payload: Record<string, unknown>) =>
    post<Record<string, unknown>>('/api/commerce/orders/middleware/cancel', { env, payload });

export const commerceMiddlewareReviseForEnv = (env: string, payload: Record<string, unknown>) =>
    post<Record<string, unknown>>('/api/commerce/orders/middleware/revise', { env, payload });

export function mwCancelPath(orderCode: string, auto = true): string {
    const params = new URLSearchParams();
    const code = orderCode.trim();
    if (code) {
        params.set('order', code);
    }
    if (auto) {
        params.set('auto', '1');
    }
    const query = params.toString();
    return query ? `/cancel?${query}` : '/cancel';
}

export const commerceCreateMiraklOrder = (session: CommerceSession, payload: Record<string, unknown>) =>
    commerceCreateMiraklOrderForEnv(session.env, payload);

/** OCC createmiraklorder uses the trusted client token, not the shopper CIAM session. */
export const commerceCreateMiraklOrderForEnv = (env: string, payload: Record<string, unknown>) =>
    post<Record<string, unknown>>('/api/commerce/orders/middleware/createmirakl', { env, payload });

export const LAST_ORDER_KEY = 'cagLastOrderCode';

/** OCC OrdersController.placeOrder — zero payable carts only. Not 2C2P backEndPlaceOrder. */
export const commercePlaceOrder = (session: CommerceSession) =>
    post<Record<string, unknown>>('/api/commerce/orders/place', sessionBody(session));

export const commerceCartPaymentMethods = (session: CommerceSession) =>
    post<Array<{ code: string; name: string }>>('/api/commerce/payment/methods', sessionBody(session));

export const commercePreparePayment = (session: CommerceSession, payment: Record<string, unknown>) =>
    post<Record<string, unknown>>('/api/commerce/payment/prepare', sessionBody(session, payment));

export type SavedCard = {
    id: string;
    cardNumber: string;
    cardType: string;
    expiryMonth: string;
    expiryYear: string;
    accountHolderName: string;
    defaultPayment: boolean;
    storeCardUniqueID: string;
    bankName: string;
};

export const commerceSavedCards = (session: CommerceSession) =>
    post<{ savedCards?: SavedCard[] }>('/api/commerce/payment/saved-cards', sessionBody(session));

export const commerceRemoveSavedCard = (session: CommerceSession, paymentDetailsId: string) =>
    post<{ savedCards?: SavedCard[] }>('/api/commerce/payment/saved-cards/remove', sessionBody(session, { paymentDetailsId }));

export function savedCardLastFour(cardNumber: string): string {
    const digits = (cardNumber || '').replace(/\D/g, '');
    return digits.length >= 4 ? digits.slice(-4) : '';
}

export const commercePaymentRelay = (session: CommerceSession, invoiceId: string) =>
    post<Record<string, unknown>>('/api/commerce/payment/relay', sessionBody(session, { invoiceId }));

export const commerceBackEndPlaceOrder = (session: CommerceSession, payload: Record<string, unknown>) =>
    post<Record<string, unknown>>('/api/commerce/orders/backend', sessionBody(session, { payload }));

export const commerceFrontEndValidate = (session: CommerceSession, paymentResponse: string) =>
    post<Record<string, unknown>>('/api/commerce/orders/validate', sessionBody(session, { paymentResponse }));

export const commerceCheckOrder = (session: CommerceSession) =>
    post<Record<string, unknown>>('/api/commerce/orders/check', sessionBody(session));

export function parse2c2pPaymentResponse(raw: string): { plain: string; invoiceNo: string; decoded: Record<string, unknown> } {
    let plain = (raw || '').trim();
    if (!plain) {
        throw new Error('paymentResponse missing from 2C2P return');
    }
    if (plain.includes('paymentResponse=')) {
        const extracted = new URLSearchParams(plain.startsWith('?') ? plain.slice(1) : plain).get('paymentResponse');
        if (extracted) {
            plain = extracted;
        }
    }
    if ((plain.startsWith('"') && plain.endsWith('"')) || (plain.startsWith("'") && plain.endsWith("'"))) {
        plain = plain.slice(1, -1);
    }
    let decoded: Record<string, unknown>;
    try {
        decoded = JSON.parse(atob(plain)) as Record<string, unknown>;
    } catch {
        try {
            decoded = JSON.parse(plain) as Record<string, unknown>;
        } catch {
            throw new Error('paymentResponse is not base64 JSON (cagdevsf: JSON.parse(atob(paymentResponse)))');
        }
    }
    const invoiceNo = String(decoded.invoiceNo || decoded.invoiceID || decoded.invoiceId || '');
    if (!invoiceNo) {
        throw new Error('invoiceNo missing in decoded paymentResponse');
    }
    return { plain, invoiceNo, decoded };
}

export function occStatus(payload: Record<string, unknown> | null | undefined): string {
    return String(payload?.status || payload?.result || '');
}

export function occFailed(payload: Record<string, unknown> | null | undefined): boolean {
    return occStatus(payload).toUpperCase() === 'FAILURE' || occStatus(payload).toUpperCase() === 'ERROR';
}

export function occOrderCode(payload: Record<string, unknown> | null | undefined): string {
    if (!payload) {
        return '';
    }
    const nested = payload.order as Record<string, unknown> | undefined;
    return String(payload.code || payload.orderCode || nested?.code || '');
}

export function isAnonymousUser(userId?: string): boolean {
    return !userId || userId === 'anonymous';
}

export function isCartNotFoundError(error: unknown): boolean {
    const message = parseCommerceError(error);
    return /Cart not found|No cart created yet|CART_NOT_FOUND|subjectType"\s*:\s*"cart/i.test(message);
}

export function looksLikeGuid(value?: string): boolean {
    return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
}

function asCartRef(value: unknown): string | undefined {
    if (typeof value === 'string' && value.trim()) {
        return value.trim();
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
        return String(value);
    }
    return undefined;
}

export function cartIdFrom(cart: Record<string, unknown> | null | undefined, userId?: string): string | undefined {
    if (!cart) {
        return undefined;
    }
    const guid = asCartRef(cart.guid);
    const code = asCartRef(cart.code) || asCartRef(cart.cartId);
    if (isAnonymousUser(userId)) {
        return guid || code;
    }
    return code;
}

export async function ensureCommerceCart(session: CommerceSession): Promise<{ session: CommerceSession; cart: Record<string, unknown> }> {
    const userId = session.userId || 'anonymous';
    const attempts: string[] = [];
    if (session.cartId) {
        attempts.push(session.cartId);
    }
    if (!isAnonymousUser(userId)) {
        attempts.push('current');
    }
    const seen = new Set<string>();
    for (const cartId of attempts) {
        if (seen.has(cartId)) {
            continue;
        }
        seen.add(cartId);
        try {
            const cart = await commerceGetCart({ ...session, cartId });
            const id = cartIdFrom(cart, userId) || cartId;
            return { session: { ...session, cartId: id }, cart };
        } catch (error) {
            if (!isCartNotFoundError(error)) {
                throw error;
            }
        }
    }
    const cart = await commerceCreateCart(session);
    const id = cartIdFrom(cart, userId) || (isAnonymousUser(userId) ? undefined : 'current');
    if (!id) {
        throw new Error('OCC create cart returned no cart id');
    }
    return { session: { ...session, cartId: id }, cart };
}

export function money(node: unknown): string {
    if (typeof node === 'number' && Number.isFinite(node)) {
        return `S$${node.toFixed(2)}`;
    }
    if (typeof node === 'string' && node.trim()) {
        return node.trim();
    }
    if (!node || typeof node !== 'object') {
        return '—';
    }
    const value = node as { formattedValue?: string; value?: number };
    if (value.formattedValue) {
        return value.formattedValue;
    }
    if (typeof value.value === 'number') {
        return `S$${value.value.toFixed(2)}`;
    }
    return '—';
}

export function priceValue(node: unknown): number {
    if (typeof node === 'number' && Number.isFinite(node)) {
        return node;
    }
    if (!node || typeof node !== 'object') {
        return 0;
    }
    const value = (node as { value?: number }).value;
    return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** Amount payable from OCC cart. Prefer totalPriceWithTax even when it is 0 (CR/EVS covered). */
export function amountPayable(cart: Record<string, unknown> | null | undefined): number {
    if (!cart) {
        return 0;
    }
    if (cart.totalPriceWithTax != null) {
        return priceValue(cart.totalPriceWithTax);
    }
    return priceValue(cart.totalPrice);
}

export function isZeroPayable(cart: Record<string, unknown> | null | undefined): boolean {
    return Boolean(cart) && amountPayable(cart) <= 0.009;
}

export function moneyNeg(node: unknown): string {
    const formatted = money(node);
    if (formatted === '—' || formatted.startsWith('-')) {
        return formatted;
    }
    return `-${formatted}`;
}

function discountMagnitude(node: unknown): number {
    const n = Math.abs(priceValue(node));
    if (n > 0) {
        return n;
    }
    const text = typeof node === 'string'
        ? node
        : node && typeof node === 'object'
            ? String((node as Money).formattedValue || '')
            : '';
    const parsed = Number(String(text).replace(/[^0-9.-]/g, ''));
    return Number.isFinite(parsed) ? Math.abs(parsed) : 0;
}

function firstDiscountMoney(...nodes: unknown[]): unknown {
    for (const node of nodes) {
        if (discountMagnitude(node) > 0) {
            return node;
        }
    }
    return undefined;
}

function sumDiscountNodes(rows: unknown[], key: string): number {
    let sum = 0;
    for (const row of rows) {
        if (!row || typeof row !== 'object') {
            continue;
        }
        sum += Math.abs(priceValue((row as Record<string, unknown>)[key]));
    }
    return sum;
}

/** Tenant / merchant line discount (not CR or Skytrax). */
export function orderTenantDiscount(order: Record<string, unknown> | null | undefined): unknown {
    if (!order) {
        return undefined;
    }
    const direct = firstDiscountMoney(
        order.tenantDiscount,
        order.totalTenantDiscount,
        order.tenantDiscountAmount,
        order.tenantDiscountValue,
        order.entryLevelDiscount,
        order.totalEntryLevelDiscount
    );
    if (direct !== undefined) {
        return direct;
    }
    const fromEntries = sumDiscountNodes(
        Array.isArray(order.entries) ? order.entries : [],
        'tenantDiscount'
    );
    if (fromEntries > 0) {
        return fromEntries;
    }
    const consignments = Array.isArray(order.consignments) ? order.consignments as Array<Record<string, unknown>> : [];
    let fromConsignments = 0;
    for (const consignment of consignments) {
        fromConsignments += Math.abs(priceValue(consignment.tenantDiscount));
        const nested = Array.isArray(consignment.entries)
            ? consignment.entries
            : Array.isArray(consignment.consignmentEntries)
                ? consignment.consignmentEntries
                : [];
        fromConsignments += sumDiscountNodes(
            nested.map(row => {
                const item = row as Record<string, unknown>;
                return (item.orderEntry as Record<string, unknown> | undefined) || item;
            }),
            'tenantDiscount'
        );
    }
    if (fromConsignments > 0) {
        return fromConsignments;
    }
    const sub = priceValue(order.subTotal);
    const net = priceValue(order.netTotal);
    const gap = Math.round((sub - net) * 100) / 100;
    if (sub > 0 && net > 0 && gap > 0.009) {
        return gap;
    }
    return firstDiscountMoney(order.productDiscounts);
}

export function orderTenantDiscountAmount(order: Record<string, unknown> | null | undefined): number {
    return discountMagnitude(orderTenantDiscount(order));
}

export function appliedVouchers(cart: Record<string, unknown> | null | undefined): AppliedVoucher[] {
    const list = cart?.appliedVouchers;
    return Array.isArray(list) ? list as AppliedVoucher[] : [];
}

export function voucherCodeOf(voucher: AppliedVoucher): string {
    return String(voucher.voucherCode || voucher.code || '').trim();
}

export function orderVoucherLines(order: Record<string, unknown> | null | undefined): Array<{ code: string; amount: unknown }> {
    const discounts = order?.appliedVoucherDiscounts;
    if (Array.isArray(discounts) && discounts.length) {
        return discounts.flatMap(row => {
            const item = row as { code?: string; amount?: unknown };
            const code = String(item.code || '').trim();
            return code ? [{ code, amount: item.amount }] : [];
        });
    }
    return appliedVouchers(order).flatMap(voucher => {
        const code = voucherCodeOf(voucher);
        if (!code) {
            return [];
        }
        const own = voucher.appliedValue
            || voucher.valueFormatted
            || (typeof voucher.value === 'number' && voucher.value > 0 ? voucher.value : undefined);
        return [{ code, amount: own }];
    });
}

export function voucherDiscount(voucher: AppliedVoucher, cart: Record<string, unknown> | null | undefined): unknown {
    const code = voucherCodeOf(voucher);
    const lines = orderVoucherLines(cart);
    const match = lines.find(line => line.code.toLowerCase() === code.toLowerCase());
    if (match?.amount && (priceValue(match.amount) > 0 || (match.amount as Money | undefined)?.formattedValue)) {
        return match.amount;
    }
    if (priceValue(voucher.appliedValue) > 0 || voucher.appliedValue?.formattedValue) {
        return voucher.appliedValue;
    }
    if (voucher.valueFormatted) {
        return voucher.valueFormatted;
    }
    if (typeof voucher.value === 'number' && voucher.value > 0) {
        return voucher.value;
    }
    if (appliedVouchers(cart).length <= 1) {
        if (priceValue(cart?.orderDiscounts) > 0 || (cart?.orderDiscounts as Money | undefined)?.formattedValue) {
            return cart?.orderDiscounts;
        }
        if (priceValue(cart?.totalDiscounts) > 0 || (cart?.totalDiscounts as Money | undefined)?.formattedValue) {
            return cart?.totalDiscounts;
        }
    }
    return undefined;
}

export function cartEntrySelected(entry: CartEntry | undefined): boolean {
    return entry?.selected !== false;
}

export function selectedCartEntries(cart: Record<string, unknown> | null | undefined): CartEntry[] {
    return asEntries(cart).filter(cartEntrySelected);
}

export function cartLineQty(entry: CartEntry | undefined): number {
    const qty = Number(entry?.quantity || 0);
    return Number.isFinite(qty) && qty > 0 ? qty : 0;
}

export function cartItemCount(cart: Record<string, unknown> | null | undefined): number {
    const entries = asEntries(cart);
    if (entries.length) {
        return selectedCartEntries(cart).reduce((sum, entry) => sum + cartLineQty(entry), 0);
    }
    return Number(cart?.totalItems || cart?.totalUnitCount || 0);
}

/** Header / title bag count from OCC GET …/carts/{id}/getAllTotalUnitCount. */
export function cartBagCount(cart: Record<string, unknown> | null | undefined): number {
    if (cart == null || cart.allTotalUnitCount == null || cart.allTotalUnitCount === '') {
        return Number(cart?.totalUnitCount || cart?.totalItems || 0);
    }
    const count = Number(cart.allTotalUnitCount);
    return Number.isFinite(count) && count >= 0 ? count : 0;
}

export type MultiCartBag = {
    type?: string;
    cartId?: string;
    count?: number;
    shopTogether?: boolean;
    travelMode?: string;
};

export function asMultiCarts(cart: Record<string, unknown> | null | undefined): MultiCartBag[] {
    const list = asCart(cart).multiCarts;
    return Array.isArray(list) ? list as MultiCartBag[] : [];
}

export function travelModeOfCheckout(checkoutType?: string): 'TRAVELLER' | 'NONTRAVELLER' | '' {
    if (!checkoutType) {
        return '';
    }
    if (checkoutType === 'HOMEDELIVERYNONTRAVELLER' || checkoutType === 'LANDSIDE' || checkoutType === 'CHANGICONNECT') {
        return 'NONTRAVELLER';
    }
    return 'TRAVELLER';
}

export function shopperModeOfTravel(mode?: string): ShopperMode {
    return mode === 'NONTRAVELLER' ? 'nonTraveller' : 'traveller';
}

export function bagForShopperMode(cart: Record<string, unknown> | null | undefined, mode: ShopperMode, shopTogether = false): MultiCartBag | undefined {
    const wanted = mode === 'nonTraveller' ? 'NONTRAVELLER' : 'TRAVELLER';
    return asMultiCarts(cart).find(bag => {
        const travel = bag.travelMode || String(bag.type || '').replace('_SHOPTOGETHER', '');
        const together = Boolean(bag.shopTogether) || String(bag.type || '').includes('SHOPTOGETHER');
        return travel === wanted && together === shopTogether;
    });
}

export function bagCountForShopperMode(cart: Record<string, unknown> | null | undefined, mode: ShopperMode): number {
    return Number(bagForShopperMode(cart, mode, false)?.count || 0);
}

export function bagCountShopTogether(cart: Record<string, unknown> | null | undefined): number {
    return asMultiCarts(cart)
        .filter(bag => Boolean(bag.shopTogether) || String(bag.type || '').includes('SHOPTOGETHER'))
        .reduce((sum, bag) => sum + Number(bag.count || 0), 0);
}

export async function ensureCartForMode(
    session: CommerceSession,
    mode: ShopperMode
): Promise<{ session: CommerceSession; cart: Record<string, unknown> }> {
    const bound = await ensureCommerceCart(session);
    const match = bagForShopperMode(bound.cart, mode, false);
    if (match?.cartId) {
        const already = sameCartRef(bound.cart, match.cartId, bound.session.userId)
            && sameCartRef(bound.session, match.cartId, bound.session.userId);
        if (already) {
            return { session: { ...bound.session, cartId: match.cartId }, cart: bound.cart };
        }
        const cart = asCart(await commerceGetCart({ ...bound.session, cartId: match.cartId }));
        return { session: { ...bound.session, cartId: match.cartId }, cart };
    }
    const currentMode = travelModeOfLoadedCart(bound.cart, bound.session.cartId);
    const wanted = mode === 'nonTraveller' ? 'NONTRAVELLER' : 'TRAVELLER';
    if (!currentMode || currentMode === wanted) {
        return bound;
    }
    const referenceGuid = isAnonymousUser(bound.session.userId)
        ? String(bound.cart.guid || bound.session.cartId || '').trim()
        : '';
    const created = asCart(await commerceCreateCart(bound.session, referenceGuid || undefined));
    const cartId = String(created.cartId || created.guid || cartIdFrom(created, bound.session.userId) || '').trim();
    if (!cartId) {
        throw new Error('OCC create cart returned no cart id for the other travel mode');
    }
    return { session: { ...bound.session, cartId }, cart: created };
}

function sameCartRef(
    source: { cartId?: string; guid?: string; code?: string } | Record<string, unknown> | null | undefined,
    cartId: string,
    userId?: string
): boolean {
    if (!source || !cartId) {
        return false;
    }
    const node = source as Record<string, unknown>;
    const ids = [node.cartId, node.guid, node.code, cartIdFrom(node, userId)]
        .map(value => String(value || '').trim())
        .filter(Boolean);
    return ids.includes(cartId);
}

function travelModeOfLoadedCart(cart: Record<string, unknown>, cartId?: string): string {
    const bags = asMultiCarts(cart);
    const current = bags.find(bag => bag.cartId === cartId)
        || bags.find(bag => sameCartRef(cart, String(bag.cartId || ''), undefined));
    return current?.travelMode || String(current?.type || '').replace('_SHOPTOGETHER', '')
        || travelModeOfCheckout(asCartGroups(cart)[0]?.checkoutType);
}

export type SelectedCartEntry = {
    offerId: string;
    checkoutType?: string;
    pwpCode?: string;
    oddEntry?: boolean;
    staffExclusive?: boolean;
};

export function selectedEntryPayload(entry: CartEntry): SelectedCartEntry | null {
    const offerId = String(entry.offerId || '').trim();
    if (!offerId) {
        return null;
    }
    return {
        offerId,
        checkoutType: entry.checkoutType || '',
        pwpCode: entry.pwpCode || '',
        oddEntry: Boolean(entry.oddEntry),
        staffExclusive: Boolean(entry.staffExclusive)
    };
}

export function collectOffers(product: ProductHit | Record<string, unknown> | null | undefined): CagOffer[] {
    if (!product) {
        return [];
    }
    const found: CagOffer[] = [];
    const push = (offers?: CagOffer[]) => {
        if (Array.isArray(offers)) {
            found.push(...offers.filter(offer => offer?.code));
        }
    };
    const node = product as ProductHit;
    push(node.offers);
    for (const variant of node.variantOptions || []) {
        push(variant.offers);
        for (const nested of variant.variant || []) {
            push(nested.offers);
        }
    }
    return found;
}

export function offerChannels(offer: CagOffer): string[] {
    const channels = (offer.channelPrices || [])
        .map(price => price.channelCode)
        .filter((code): code is string => Boolean(code));
    return Array.from(new Set(channels));
}

export function loadShopperMode(): ShopperMode {
    return localStorage.getItem(COMMERCE_MODE_KEY) === 'nonTraveller' ? 'nonTraveller' : 'traveller';
}

export function saveShopperMode(mode: ShopperMode) {
    localStorage.setItem(COMMERCE_MODE_KEY, mode);
}

export type CartView = ShopperMode | 'shopTogether';

export function loadCartView(): CartView {
    const raw = localStorage.getItem(COMMERCE_CART_VIEW_KEY);
    if (raw === 'shopTogether' || raw === 'traveller' || raw === 'nonTraveller') {
        return raw;
    }
    return loadShopperMode();
}

export function saveCartView(view: CartView) {
    localStorage.setItem(COMMERCE_CART_VIEW_KEY, view);
    if (view !== 'shopTogether') {
        saveShopperMode(view);
    }
}

export function cartSwitchMessage(mode: CartView): string {
    if (mode === 'shopTogether') {
        return 'You are viewing the ShopTogether bag. Traveller and Non-traveller items stay in their own carts.';
    }
    return mode === 'traveller'
        ? 'You are viewing the Traveller shopping cart. Non-traveller items stay in a separate bag.'
        : 'You are viewing the Non-traveller shopping cart. Traveller items stay in a separate bag.';
}

export function checkoutTypesForMode(mode: ShopperMode): CheckoutType[] {
    return mode === 'traveller' ? [...TRAVELLER_POINTS] : [...NON_TRAVELLER_POINTS];
}

export function defaultCheckoutType(mode: ShopperMode): CheckoutType {
    return checkoutTypesForMode(mode)[0];
}

/** First eligible collection point in mode priority. Does not fall back to an ineligible type. */
export function preferredCheckoutType(eligible: readonly string[], mode: ShopperMode): CheckoutType | undefined {
    const order = checkoutTypesForMode(mode);
    return order.find(type => eligible.includes(type)) || (eligible[0] as CheckoutType | undefined);
}

export function asProduct(payload: unknown): ProductHit | null {
    const root = asRecord(payload);
    if (!root) {
        return null;
    }
    if (typeof root.code === 'string') {
        return root as ProductHit;
    }
    const nested = asRecord(root.product);
    if (nested && typeof nested.code === 'string') {
        return nested as ProductHit;
    }
    return root as ProductHit;
}

function qualifierLabel(node: ProductVariant | undefined, fallback: string): string {
    const values = (node?.variantOptionQualifiers || []).map(item => item.value).filter(Boolean);
    if (values.length) {
        return values.join(' / ');
    }
    if (node?.saleMeasureType) {
        return node.saleMeasureType;
    }
    return fallback;
}

export type VariantLeaf = {
    code: string;
    label: string;
    images?: ProductImage[];
    offers: CagOffer[];
};

export function collectVariantLeaves(product: ProductHit | null | undefined): VariantLeaf[] {
    if (!product) {
        return [];
    }
    const leaves: VariantLeaf[] = [];
    if (product.offers?.length) {
        leaves.push({
            code: product.code,
            label: product.name || product.code,
            images: product.images,
            offers: product.offers
        });
    }
    for (const option of product.variantOptions || []) {
        if (option.offers?.length) {
            leaves.push({
                code: option.code || product.code,
                label: qualifierLabel(option, option.code || 'variant'),
                images: option.images || product.images,
                offers: option.offers
            });
        }
        for (const nested of option.variant || []) {
            if (nested.offers?.length) {
                leaves.push({
                    code: nested.code || option.code || product.code,
                    label: qualifierLabel(nested, nested.code || 'variant'),
                    images: nested.images || option.images || product.images,
                    offers: nested.offers
                });
            }
        }
    }
    return leaves;
}

export function offersForMode(offers: CagOffer[], mode: ShopperMode): CagOffer[] {
    const allowed = new Set<string>(checkoutTypesForMode(mode));
    return offers.filter(offer => {
        const channels = offerChannels(offer);
        return channels.length === 0 || channels.some(channel => allowed.has(channel));
    });
}

export function channelsForMode(offers: CagOffer[], mode: ShopperMode): CheckoutType[] {
    const allowed = checkoutTypesForMode(mode);
    const present = new Set(offers.flatMap(offer => offerChannels(offer)));
    return allowed.filter(type => present.has(type));
}

export function channelPrice(offer: CagOffer | undefined, checkoutType: string): ChannelPrice | undefined {
    return (offer?.channelPrices || []).find(channel => channel.channelCode === checkoutType);
}

export function sgdMoney(map: unknown): Money | undefined {
    if (!map) {
        return undefined;
    }
    if (typeof map === 'object' && !Array.isArray(map)) {
        const moneyNode = map as Money;
        if (moneyNode.formattedValue || typeof moneyNode.value === 'number') {
            return moneyNode;
        }
    }
    if (!Array.isArray(map)) {
        return undefined;
    }
    const rows = map as CurrencyRow[];
    const sgd = rows.find(row => row.key === 'SGD' || row.value?.currencyIso === 'SGD');
    return sgd?.value || rows[0]?.value;
}

export function remainingStock(offer: CagOffer | undefined): number | null {
    const qty = offer?.quantity ?? offer?.shopTogetherAvailableQuantity;
    return typeof qty === 'number' && qty >= 0 ? qty : null;
}

export function productGallery(product: ProductHit | null | undefined, extra?: ProductImage[]): string[] {
    const urls: string[] = [];
    const push = (url?: string) => {
        const abs = absUrl(url || '');
        if (abs && !urls.includes(abs)) {
            urls.push(abs);
        }
    };
    extra?.forEach(image => push(image.url));
    product?.images?.forEach(image => push(image.url));
    push(product?.imageUrl);
    return urls;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return undefined;
    }
    return value as Record<string, unknown>;
}

export function searchPage(payload: Record<string, unknown> | null | undefined): Record<string, unknown> {
    const root = payload || {};
    if (Array.isArray(root.products) || Array.isArray(root.facets) || asRecord(root.pagination)) {
        return root;
    }
    const nested = asRecord(root.productCategorySearchPage)
        || asRecord(root.searchPage)
        || asRecord(root.data);
    if (nested && (Array.isArray(nested.products) || Array.isArray(nested.facets) || asRecord(nested.pagination))) {
        return nested;
    }
    return root;
}

export function asProducts(payload: Record<string, unknown> | null | undefined): ProductHit[] {
    const products = searchPage(payload).products;
    return Array.isArray(products) ? products as ProductHit[] : [];
}

function asFacetValue(raw: unknown): FacetValue | null {
    const node = raw && typeof raw === 'object' ? raw as Record<string, unknown> : null;
    if (!node) {
        return null;
    }
    const code = asCode(node.code) || asText(node.code);
    const children = Array.isArray(node.facetValueData)
        ? node.facetValueData.map(asFacetValue).filter((value): value is FacetValue => Boolean(value))
        : [];
    const query = node.query && typeof node.query === 'object' ? node.query as FacetValue['query'] : undefined;
    return {
        code: code || asText(node.name),
        name: asText(node.name) || code,
        count: typeof node.count === 'number' ? node.count : undefined,
        selected: Boolean(node.selected),
        query,
        ...(children.length ? { facetValueData: children } : {})
    };
}

export function asFacets(payload: Record<string, unknown> | null | undefined): SearchFacet[] {
    const facets = searchPage(payload).facets;
    if (!Array.isArray(facets)) {
        return [];
    }
    return facets.map(raw => {
        const node = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
        const values = Array.isArray(node.values)
            ? node.values.map(asFacetValue).filter((value): value is FacetValue => Boolean(value?.code))
            : [];
        return {
            code: asCode(node.code) || asText(node.code),
            name: asText(node.name) || asCode(node.code) || asText(node.code),
            values
        };
    }).filter(facet => facet.code && (facet.values || []).length > 0);
}

function positiveInt(value: unknown): number | null {
    const rank = Number(value);
    return Number.isFinite(rank) && rank > 0 ? Math.trunc(rank) : null;
}

export function productSequence(product: { sequence?: unknown } | null | undefined): number | null {
    return positiveInt(product?.sequence);
}

export function productRanking(product: { ranking?: ProductRanking | null } | null | undefined): ProductRanking | null {
    const ranking = product?.ranking;
    if (!ranking || typeof ranking !== 'object') {
        return null;
    }
    const rank = positiveInt(ranking.rank);
    if (rank == null) {
        return null;
    }
    return { ...ranking, rank };
}

export function rankingChartLabel(ranking: ProductRanking | null | undefined): string {
    if (!ranking?.rank) {
        return '';
    }
    const name = String(ranking.categoryName || ranking.categoryId || '').trim();
    return name ? `Selected for ${name} ranking · #${ranking.rank}` : `Selected for ranking · #${ranking.rank}`;
}

export function rankingCompactLabel(ranking: ProductRanking | null | undefined): string {
    if (!ranking?.rank) {
        return '';
    }
    const name = String(ranking.categoryName || ranking.categoryId || '').trim();
    return name ? `${name} · #${ranking.rank}` : `#${ranking.rank}`;
}

export function productImage(product: ProductHit | null | undefined): string {
    if (!product) {
        return '';
    }
    if (product.imageUrl) {
        return absUrl(product.imageUrl);
    }
    const images = product.images || [];
    const preferred = images.find(image => /product|thumbnail|zoom|cartIcon/i.test(String((image as { format?: string }).format || '')))
        || images[0];
    return absUrl(preferred?.url || '');
}

function absUrl(url: string): string {
    if (!url) {
        return '';
    }
    if (url.startsWith('//')) {
        return `https:${url}`;
    }
    return url;
}

export type SolrQueryTerm = { key: string; value: string };

export type ParsedSolrQuery = {
    text: string;
    sort: string;
    terms: SolrQueryTerm[];
};

export function parseSolrQuery(query: string): ParsedSolrQuery {
    const parts = String(query || '').split(':');
    const terms: SolrQueryTerm[] = [];
    for (let i = 2; i < parts.length; i += 2) {
        const key = parts[i] || '';
        if (!key) {
            continue;
        }
        terms.push({ key, value: parts[i + 1] ?? '' });
    }
    return {
        text: parts[0] ?? '',
        sort: parts.length > 1 ? parts[1] : '',
        terms
    };
}

export function serializeSolrQuery(parsed: ParsedSolrQuery): string {
    const pairs = parsed.terms.map(term => `${term.key}:${term.value}`).join(':');
    const head = `${parsed.text}:${parsed.sort}`;
    return pairs ? `${head}:${pairs}` : head;
}

export function normalizeCategoryPath(code: string): string {
    const trimmed = String(code || '').trim();
    if (!trimmed) {
        return '';
    }
    return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

export function categoryL1Path(path: string): string {
    const normalized = normalizeCategoryPath(path);
    const segments = normalized.split('/').filter(Boolean);
    return segments.length ? `/${segments[0]}` : normalized;
}

export function categoryFacetValues(query: string): string[] {
    return parseSolrQuery(query).terms
        .filter(term => term.key === 'cagCategory' && term.value)
        .map(term => normalizeCategoryPath(term.value));
}

export function isCategoryFacetSelected(query: string, code: string): boolean {
    const path = normalizeCategoryPath(code);
    return categoryFacetValues(query).includes(path);
}

function withCategoryPaths(query: string, paths: string[]): string {
    const parsed = parseSolrQuery(query);
    const others = parsed.terms.filter(term => term.key !== 'cagCategory');
    const unique: string[] = [];
    for (const raw of paths) {
        const path = normalizeCategoryPath(raw);
        if (!path || unique.includes(path)) {
            continue;
        }
        unique.push(path);
    }
    return serializeSolrQuery({
        ...parsed,
        terms: [...others, ...unique.map(value => ({ key: 'cagCategory', value }))]
    });
}

/** UAT PLP: L1 path plus the selected leaf, e.g. /electronics + /electronics/audio/audio-earphones. */
export function toggleCategoryFacet(query: string, categoryCode: string): string {
    const path = normalizeCategoryPath(categoryCode);
    if (!path) {
        return query;
    }
    const selected = categoryFacetValues(query);
    const root = categoryL1Path(path);
    if (selected.includes(path)) {
        return withCategoryPaths(query, selected.filter(value =>
            path === root ? categoryL1Path(value) !== root : value !== path
        ));
    }
    return withCategoryPaths(query, [...selected, root, path]);
}

export function normalizeOccSearchQuery(query: string): string {
    const parsed = parseSolrQuery(query);
    const others = parsed.terms.filter(term => term.key !== 'cagCategory');
    const unique: string[] = [];
    for (const term of parsed.terms) {
        if (term.key !== 'cagCategory' || !term.value) {
            continue;
        }
        const path = normalizeCategoryPath(term.value);
        const l1 = categoryL1Path(path);
        if (l1 && !unique.includes(l1)) {
            unique.push(l1);
        }
        if (!unique.includes(path)) {
            unique.push(path);
        }
    }
    return serializeSolrQuery({
        ...parsed,
        terms: [...others, ...unique.map(value => ({ key: 'cagCategory', value }))]
    });
}

/** First PLP request before facets load. After that, collection codes come from OCC facet values. */
export function collectionPointQuery(mode: ShopperMode): string {
    const points = mode === 'traveller'
        ? TRAVELLER_POINTS
        : ['HOMEDELIVERYNONTRAVELLER/ODD', 'HOMEDELIVERYNONTRAVELLER/REGULAR', 'LANDSIDE'];
    return points.map(point => `:cagCollectionPoint:${point}`).join('');
}

export function defaultSearchQuery(mode: ShopperMode): string {
    return `:${collectionPointQuery(mode)}`;
}

export function termSearchQuery(term: string, mode: ShopperMode): string {
    const trimmed = term.trim();
    if (!trimmed) {
        return defaultSearchQuery(mode);
    }
    if (trimmed.includes(':cagCollectionPoint:') || trimmed.startsWith(':') || trimmed.includes('::')) {
        return normalizeOccSearchQuery(trimmed);
    }
    return `${trimmed}:${collectionPointQuery(mode)}`;
}

export function facetQueryValue(value: FacetValue | undefined): string | undefined {
    return value?.query?.query?.value;
}

export function selectedFacetValues(query: string, facetCode: string): string[] {
    return parseSolrQuery(query).terms.filter(term => term.key === facetCode && term.value).map(term => term.value);
}

export function withFacetValues(query: string, facetCode: string, values: string[]): string {
    const parsed = parseSolrQuery(query);
    const others = parsed.terms.filter(term => term.key !== facetCode);
    const unique: string[] = [];
    for (const value of values.flatMap(value => value.split(','))) {
        const next = value.trim();
        if (next && !unique.includes(next)) {
            unique.push(next);
        }
    }
    return serializeSolrQuery({
        ...parsed,
        terms: [...others, ...unique.map(value => ({ key: facetCode, value }))]
    });
}

export function facetValueCodes(facet: SearchFacet): string[] {
    return (facet.values || []).map(value => value.code).filter(Boolean);
}

export function withAllFacetValues(query: string, facet: SearchFacet): string {
    return withFacetValues(query, facet.code, facetValueCodes(facet));
}

export function facetTitle(facet: SearchFacet): string {
    return String(facet.name || facet.code || 'Filter');
}

function facetText(facet: SearchFacet): string {
    return `${facet.code || ''} ${facet.name || ''}`.toLowerCase();
}

export function facetHasChildren(facet: SearchFacet): boolean {
    return (facet.values || []).some(value => (value.facetValueData || []).length > 0);
}

export function isCollectionFacet(facet: SearchFacet): boolean {
    return /collection/i.test(facetText(facet));
}

export function isPriceFacet(facet: SearchFacet): boolean {
    return /price/i.test(facetText(facet)) || ['Sake_Meter_Value', 'Rice_Polishing_Ratio'].includes(facet.code);
}

export function isCategoryFacet(facet: SearchFacet): boolean {
    return /category/i.test(facetText(facet)) || facetHasChildren(facet);
}

export function plpFacetWidget(facet: SearchFacet): 'collection' | 'chip' | 'tree' | 'price' | 'search' | 'checks' {
    if (isCollectionFacet(facet)) {
        return 'collection';
    }
    if (isPriceFacet(facet)) {
        return 'price';
    }
    if (facetHasChildren(facet) || isCategoryFacet(facet)) {
        return 'tree';
    }
    const count = (facet.values || []).length;
    if (count > 20) {
        return 'search';
    }
    if (count > 0 && count <= 8 && !facetHasChildren(facet)) {
        return 'chip';
    }
    return 'checks';
}

export function liveFacets(facets: SearchFacet[]): SearchFacet[] {
    return facets.filter(facet => facet.code && (facet.values || []).length > 0);
}

export function clearPlpFacets(query: string): string {
    const parsed = parseSolrQuery(query);
    return serializeSolrQuery({
        text: parsed.text,
        sort: parsed.sort,
        terms: parsed.terms.filter(term => /collection/i.test(term.key))
    });
}

export function appendFacet(query: string, facetCode: string, valueCode: string): string {
    if (facetCode === 'cagCategory') {
        return toggleCategoryFacet(query, valueCode);
    }
    const current = selectedFacetValues(query, facetCode);
    const values = valueCode.split(',').map(value => value.trim()).filter(Boolean);
    const next = values.every(value => current.includes(value))
        ? current.filter(value => !values.includes(value))
        : [...current, ...values];
    return withFacetValues(query, facetCode, next);
}

export function withPriceRange(query: string, facetCode: string, min: number, max: number): string {
    const lo = Number.isFinite(min) ? min : 0;
    const hi = Number.isFinite(max) ? Math.max(lo, max) : lo;
    return withFacetValues(query, facetCode, [`${lo}-${hi}`]);
}

export async function resolveOffer(session: CommerceSession, raw: string): Promise<{ offerCode: string; product?: ProductHit; offers: CagOffer[] }> {
    const query = raw.trim();
    if (!query) {
        throw new Error('Enter an offer_ code or MP / keyword');
    }
    if (/^offer_/i.test(query)) {
        return { offerCode: query, offers: [{ code: query }] };
    }
    const search = await commerceSearch(session, query);
    const products = asProducts(search);
    let product = products[0];
    let offers = collectOffers(product);
    if ((!product || offers.length === 0) && /^mp/i.test(query)) {
        product = await commerceProduct(session, query);
        offers = collectOffers(product);
    }
    const offerCode = offers[0]?.code;
    if (!offerCode) {
        throw new Error(`No offer on search for "${query}". Use an offer_ code from Postman (UAT example offer_23136).`);
    }
    return { offerCode, product, offers };
}

export type CartEntry = {
    entryNumber?: number;
    quantity?: number;
    shippedQuantity?: number;
    checkoutType?: string;
    specificDeliveryType?: string;
    offerId?: string;
    merchant?: string;
    selected?: boolean;
    pwp?: boolean;
    pwpCode?: string;
    oddEntry?: boolean;
    staffExclusive?: boolean;
    gstAbsorbed?: boolean;
    bcrsEntry?: boolean;
    bcrsAmount?: Money;
    originPrice?: Money;
    basePrice?: Money;
    totalPrice?: Money;
    tenantDiscount?: Money | number;
    cagDiscount?: Money | number;
    promoDiscount?: Money | number;
    status?: string;
    statusDisplay?: string;
    originalQuantity?: number;
    cancelledQuantity?: number;
    quantityCancelled?: number;
    product?: ProductHit;
};

export type CartShopGroup = {
    merchant?: string;
    merchantId?: string;
    shopName?: string;
    seller?: string;
    totalItems?: number;
    subTotal?: Money;
    postPurchaseEligibility?: { eligibleForPostArrivalPurchase?: boolean };
    orderEntries?: CartEntry[];
};

export function shopDisplayName(shop: CartShopGroup | undefined): string {
    if (!shop) {
        return '';
    }
    const products = (shop.orderEntries || [])
        .map(entry => asText(entry.product?.name))
        .filter(Boolean)
        .map(name => name.toLowerCase());
    const candidates = [shop.shopName, shop.merchant, shop.seller, shop.merchantId].map(asText).filter(Boolean);
    const hit = candidates.find(value => {
        const lower = value.toLowerCase();
        return !products.some(name => name === lower || name.includes(lower) || lower.includes(name));
    });
    return hit || '';
}

export type CartGroup = {
    checkoutType?: string;
    collectionPoint?: {
        earliestCollectionDate?: string;
        earliestCollectionTimeSlot?: string;
        name?: string;
        code?: string;
        address?: string;
        formattedAddress?: string;
        displayName?: string;
        mapUrl?: string;
        availableTimeSlots?: Array<{ code?: string; name?: string; startTime?: string; endTime?: string }>;
    };
    entryGroups?: CartShopGroup[];
};

export type PwpOffer = {
    code?: string;
    id?: string;
    brandName?: string;
    productName?: string;
    productCode?: string;
    imageUrl?: string;
    inStock?: boolean;
    moreOptions?: boolean;
    price?: Money;
    addedQuantity?: number;
    quantity?: number;
};

export type PurchaseWithPurchase = {
    code?: string;
    name?: string;
    description?: string;
    type?: string;
    minimumSpendMet?: boolean;
    minimumSpend?: Money;
    maxRedemptions?: number;
    totalAddedQuantity?: number;
    pwpOffers?: PwpOffer[];
    collectionType?: {
        traveller?: { arrival?: boolean; departure?: boolean; sgDelivery?: boolean };
        nonTraveller?: { homeNonTraveller?: boolean; landSidePickup?: boolean; changiConnectDelivery?: boolean };
    };
};

export function asCart(payload: Record<string, unknown> | null | undefined): Record<string, unknown> {
    const root = payload || {};
    if (Array.isArray(root.cartGroups) || Array.isArray(root.entries) || root.totalPrice || Array.isArray(root.purchaseWithPurchases)) {
        return root;
    }
    return asRecord(root.cart) || root;
}

export function asCartGroups(cart: Record<string, unknown> | null | undefined): CartGroup[] {
    const root = asCart(cart);
    const groups = root.cartGroups;
    if (Array.isArray(groups) && groups.length) {
        return groups as CartGroup[];
    }
    const entries = Array.isArray(root.entries) ? root.entries as CartEntry[] : [];
    if (!entries.length) {
        return [];
    }
    const byType = new Map<string, CartEntry[]>();
    for (const entry of entries) {
        const type = String(entry.checkoutType || 'DEPARTURE');
        const list = byType.get(type) || [];
        list.push(entry);
        byType.set(type, list);
    }
    return Array.from(byType.entries()).map(([checkoutType, orderEntries]) => ({
        checkoutType,
        entryGroups: [{ orderEntries, totalItems: orderEntries.length }]
    }));
}

export function asPwps(cart: Record<string, unknown> | null | undefined): PurchaseWithPurchase[] {
    const list = asCart(cart).purchaseWithPurchases;
    return Array.isArray(list) ? list as PurchaseWithPurchase[] : [];
}

export function asEntries(cart: Record<string, unknown> | null | undefined): CartEntry[] {
    const root = asCart(cart);
    const fromGroups: CartEntry[] = [];
    for (const group of asCartGroups(root)) {
        for (const shop of group.entryGroups || []) {
            for (const entry of shop.orderEntries || []) {
                fromGroups.push({
                    ...entry,
                    checkoutType: entry.checkoutType || group.checkoutType,
                    merchant: entry.merchant || shop.merchant
                });
            }
        }
    }
    if (fromGroups.length) {
        return fromGroups;
    }
    return Array.isArray(root.entries) ? root.entries as CartEntry[] : [];
}

export function cartGroupTitle(group: CartGroup): string {
    switch (group.checkoutType) {
        case 'ARRIVAL':
            return 'Arrival Collection';
        case 'DEPARTURE':
            return 'Departure Collection';
        case 'HOMEDELIVERYTRAVELLER':
        case 'HOMEDELIVERYNONTRAVELLER':
            return 'Regular Delivery';
        case 'LANDSIDE':
            return group.collectionPoint?.name || 'Landside collection';
        default:
            return group.checkoutType || 'Cart';
    }
}

export function pwpCheckoutType(pwp: PurchaseWithPurchase, cartTypes: string[], mode: ShopperMode): CheckoutType {
    const allowed = new Set(cartTypes.length ? cartTypes : checkoutTypesForMode(mode));
    const traveller = pwp.collectionType?.traveller;
    const nonTraveller = pwp.collectionType?.nonTraveller;
    const candidates: CheckoutType[] = mode === 'traveller'
        ? [
            ...(traveller?.departure ? ['DEPARTURE' as const] : []),
            ...(traveller?.arrival ? ['ARRIVAL' as const] : []),
            ...(traveller?.sgDelivery ? ['HOMEDELIVERYTRAVELLER' as const] : [])
        ]
        : [
            ...(nonTraveller?.homeNonTraveller || nonTraveller?.changiConnectDelivery ? ['HOMEDELIVERYNONTRAVELLER' as const] : []),
            ...(nonTraveller?.landSidePickup ? ['LANDSIDE' as const] : [])
        ];
    return candidates.find(type => allowed.has(type)) || candidates[0] || defaultCheckoutType(mode);
}

export function pwpVisibleForMode(pwp: PurchaseWithPurchase, mode: ShopperMode): boolean {
    const traveller = pwp.collectionType?.traveller;
    const nonTraveller = pwp.collectionType?.nonTraveller;
    if (mode === 'traveller') {
        return Boolean(traveller?.arrival || traveller?.departure || traveller?.sgDelivery);
    }
    return Boolean(nonTraveller?.homeNonTraveller || nonTraveller?.landSidePickup || nonTraveller?.changiConnectDelivery);
}

export function asOrders(payload: Record<string, unknown> | null | undefined): Array<Record<string, unknown>> {
    if (!payload) {
        return [];
    }
    if (Array.isArray(payload.orders)) {
        return payload.orders as Array<Record<string, unknown>>;
    }
    if (Array.isArray(payload.orderList)) {
        return payload.orderList as Array<Record<string, unknown>>;
    }
    const nested = payload.orderHistoryList as Record<string, unknown> | undefined;
    if (nested && Array.isArray(nested.orders)) {
        return nested.orders as Array<Record<string, unknown>>;
    }
    return [];
}

export type OrderGroup = {
    orderGroupCode?: string;
    orderGroupName?: string;
    orderGroupStatusDisplay?: string;
    orderGroupStatus?: string;
    consignmentStatus?: string;
    collectionPoint?: string;
    collectionDate?: string;
    showClickAndCollectLocker?: boolean;
    showCollectionPin?: boolean;
    collectionPin?: string;
};

export type OrderImage = {
    orderImageCode?: string;
    orderImageURL?: string;
};

export function asOrderGroups(order: Record<string, unknown> | null | undefined): OrderGroup[] {
    return Array.isArray(order?.orderGroups) ? order.orderGroups as OrderGroup[] : [];
}

export function asOrderImages(order: Record<string, unknown> | null | undefined): string[] {
    const images = Array.isArray(order?.orderImage) ? order.orderImage as OrderImage[] : [];
    return images.map(image => absUrl(image.orderImageURL || '')).filter(Boolean);
}

export function collectionGroupTitle(name: string | undefined): string {
    switch (String(name || '').toUpperCase()) {
        case 'ARRIVAL':
            return 'Collection On Arrival';
        case 'DEPARTURE':
            return 'Collection At Departure';
        case 'HOMEDELIVERYTRAVELLER':
        case 'HOMEDELIVERYNONTRAVELLER':
            return 'Regular Delivery';
        case 'LANDSIDE':
            return 'Collection at Landside';
        default:
            return name || 'Collection';
    }
}

export function paymentMethodLabel(order: Record<string, unknown> | null | undefined): string {
    const raw = String(order?.paymentOptionUsed || order?.paymentMode || '').trim();
    const map: Record<string, string> = {
        creditcard: 'Credit Card',
        ATOME: 'Atome',
        GRABPAY: 'GrabPay',
        PAYNOW: 'PayNow',
        GOOGLEPAY: 'Google Pay',
        CHANGIPAY: 'Changi Pay',
        SHOPBACK: 'Shopback',
        WECHATPAY: 'WeChatPay',
        ALIPAY: 'AliPay'
    };
    return map[raw] || raw || '—';
}

export function formatOrderDate(value: unknown, style: 'long' | 'short' = 'long'): string {
    const raw = typeof value === 'string' ? value : '';
    if (!raw) {
        return '';
    }
    const date = new Date(raw.includes('T') ? raw : `${raw}T00:00:00`);
    if (Number.isNaN(date.getTime())) {
        return raw;
    }
    return style === 'short'
        ? `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${date.toLocaleDateString('en-GB', { weekday: 'short' })}`
        : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function formatDeliverBy(value: unknown): string {
    const short = formatOrderDate(value, 'short');
    return short ? `Deliver by ${short}` : '';
}

export function moneyPlus(node: unknown): string {
    const formatted = money(node);
    if (formatted === '—' || formatted.startsWith('+') || formatted.startsWith('-')) {
        return formatted;
    }
    return `+${formatted}`;
}

export type CancellationDetails = {
    refundAmount?: number;
    crAmount?: number;
    formattedRefundAmount?: string;
    formattedCrAmount?: string;
    formattedRefundCrPoints?: number | string;
    formattedSkyTraxVoucherAmount?: string;
    formattedSkyTraxVoucherCount?: number;
    date?: string;
    refundDate?: string;
};

export function asCancellationDetails(order: Record<string, unknown> | null | undefined): CancellationDetails | null {
    const details = asRecord(order?.cancellationDetails);
    return details ? details as CancellationDetails : null;
}

export function refundCrPoints(order: Record<string, unknown> | null | undefined): number | string {
    const raw = asCancellationDetails(order)?.formattedRefundCrPoints;
    if (raw === undefined || raw === null || raw === '') {
        return 0;
    }
    if (typeof raw === 'number' && Number.isFinite(raw)) {
        return raw;
    }
    const text = String(raw).trim();
    const numeric = Number(text.replace(/[^\d.-]/g, ''));
    return Number.isFinite(numeric) ? numeric : text;
}

export function asDeliveryDetails(consignment: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
    return asRecord(consignment?.deliveryDetails) || null;
}

export function formatOrderAddress(address: Record<string, unknown> | null | undefined): {
    name: string;
    phone: string;
    lines: string[];
} {
    if (!address) {
        return { name: '', phone: '', lines: [] };
    }
    const name = [address.firstName, address.lastName].filter(Boolean).join(' ').trim();
    const rawPhone = String(address.cellphone || address.phone || address.mobileNumber || '').trim();
    const country = asRecord(address.country);
    const countryName = String(country?.name || country?.isocode || address.country || '').trim();
    const lines = [
        [address.line1, address.line2].filter(Boolean).join(' ').trim(),
        [address.town, address.district].filter(Boolean).join(' ').trim(),
        [countryName, address.postalCode].filter(Boolean).join(' ').trim()
    ].filter(Boolean);
    return { name, phone: maskPhone(rawPhone), lines };
}

export function hasOrderCancellation(order: Record<string, unknown> | null | undefined): boolean {
    if (asCancellationDetails(order)) {
        return true;
    }
    const status = `${order?.status || ''} ${order?.statusDisplay || ''}`.toUpperCase();
    if (status.includes('REFUND') || status.includes('CANCEL')) {
        return true;
    }
    if (Number(order?.totalRefundUnitCount || 0) > 0) {
        return true;
    }
    return orderConsignments(order).some(consignment =>
        /refund|cancel/i.test(String(consignment.statusDisplay || consignment.status || ''))
    );
}

function asQty(value: unknown): number {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : 0;
}

function asQtyAllowZero(value: unknown): number {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
}

function offerKey(entry: CartEntry | Record<string, unknown> | null | undefined): string {
    if (!entry) {
        return '';
    }
    const row = entry as Record<string, unknown>;
    const offer = row.offer as { id?: string; code?: string } | undefined;
    return String(row.offerId || offer?.id || offer?.code || '').replace(/^offer_/i, '').trim();
}

function productKey(entry: CartEntry | Record<string, unknown> | null | undefined): string {
    if (!entry) {
        return '';
    }
    const row = entry as Record<string, unknown>;
    const product = row.product as { code?: string } | undefined;
    return String(product?.code || row.productCode || '').trim().toLowerCase();
}

function sameOrderEntry(
    left: CartEntry | Record<string, unknown> | null | undefined,
    right: CartEntry | Record<string, unknown> | null | undefined
): boolean {
    if (!left || !right) {
        return false;
    }
    const leftProduct = productKey(left);
    const rightProduct = productKey(right);
    if (leftProduct && rightProduct && leftProduct !== rightProduct) {
        return false;
    }
    const leftNum = (left as CartEntry).entryNumber;
    const rightNum = (right as CartEntry).entryNumber;
    if (leftNum != null && rightNum != null && Number(leftNum) === Number(rightNum)) {
        return true;
    }
    const leftOffer = offerKey(left);
    const rightOffer = offerKey(right);
    return Boolean(leftOffer && rightOffer && leftOffer === rightOffer);
}

export function cancelledQuantityOf(entry: CartEntry | Record<string, unknown> | null | undefined): number {
    if (!entry) {
        return 0;
    }
    const row = entry as Record<string, unknown>;
    return asQtyAllowZero(
        row.cancelledQuantity ?? row.quantityCancelled ?? row.cancelledQty ?? row.cancelQuantity ?? row.cancelledCount
    );
}

export function originalQuantityOf(entry: CartEntry | Record<string, unknown> | null | undefined): number {
    if (!entry) {
        return 0;
    }
    const row = entry as Record<string, unknown>;
    return asQty(row.originalQuantity) || asQty(row.quantity);
}

export function cancelledQuantityFromReturns(
    order: Record<string, unknown> | null | undefined,
    entry: CartEntry
): number {
    const requests = Array.isArray(order?.returnRequests)
        ? order.returnRequests as Array<Record<string, unknown>>
        : [];
    let qty = 0;
    for (const request of requests) {
        const rows = Array.isArray(request.returnEntries)
            ? request.returnEntries as Array<Record<string, unknown>>
            : Array.isArray(request.entries)
                ? request.entries as Array<Record<string, unknown>>
                : [];
        for (const row of rows) {
            const orderEntry = (row.orderEntry as Record<string, unknown> | undefined) || row;
            if (sameOrderEntry(orderEntry, entry) || sameOrderEntry(row, entry)) {
                qty += asQtyAllowZero(
                    row.expectedQuantity ?? row.receivedQuantity ?? row.quantity ?? row.cancelledQuantity
                );
            }
        }
    }
    return qty;
}

export function enrichCartEntry(
    entry: CartEntry,
    order?: Record<string, unknown> | null,
    consignment?: Record<string, unknown> | null
): CartEntry {
    const orderEntries = Array.isArray(order?.entries) ? order.entries as CartEntry[] : [];
    const match = orderEntries.find(item => sameOrderEntry(item, entry));
    const merged: CartEntry = match
        ? {
            ...match,
            ...entry,
            status: entry.status || match.status,
            statusDisplay: entry.statusDisplay || match.statusDisplay,
            quantity: entry.quantity ?? match.quantity,
            originalQuantity: entry.originalQuantity ?? match.originalQuantity ?? match.quantity,
            cancelledQuantity: cancelledQuantityOf(entry) || cancelledQuantityOf(match)
        }
        : { ...entry };
    const original = originalQuantityOf(merged) || asQty(merged.quantity);
    let cancelled = cancelledQuantityOf(merged) || cancelledQuantityFromReturns(order, merged);
    if (cancelled < 1) {
        cancelled = cancelledQuantityFromConsignment(merged, consignment, original);
    }
    return {
        ...merged,
        cancelledQuantity: cancelled,
        originalQuantity: original
    };
}

function remainingUnitsOf(consignment?: Record<string, unknown> | null): number | null {
    if (!consignment) {
        return null;
    }
    for (const key of ['totalSkuCount', 'totalItems', 'remainingQuantity', 'remainingQty'] as const) {
        if (consignment[key] == null || consignment[key] === '') {
            continue;
        }
        const value = Number(consignment[key]);
        if (Number.isFinite(value) && value >= 0) {
            return value;
        }
    }
    return null;
}

function cancelledQuantityFromConsignment(
    entry: CartEntry,
    consignment: Record<string, unknown> | null | undefined,
    original: number
): number {
    if (!consignment || original < 1) {
        return 0;
    }
    const siblings = consignmentEntries(consignment);
    if (siblings.length !== 1) {
        return 0;
    }
    const remaining = remainingUnitsOf(consignment);
    if (remaining == null || remaining >= original) {
        return 0;
    }
    return original - remaining;
}

const LIVE_ENTRY_STATUS = /^(ready|waiting|processing|shipped|completed|open|live|ok|in.?progress)?$/i;

export type EntryRefundHint = {
    remainingCount?: number;
    refundedCount?: number;
    sectionLineCount?: number;
    orderLineCount?: number;
};

export function entryRefundLabel(entry: CartEntry, consignmentStatus = '', hint: EntryRefundHint = {}): string {
    const original = originalQuantityOf(entry) || asQty(entry.quantity);
    const remainingHint = hint.remainingCount;
    const remainingKnown = remainingHint != null && Number.isFinite(Number(remainingHint));
    const remaining = remainingKnown ? asQtyAllowZero(remainingHint) : null;
    const lines = asQty(hint.sectionLineCount) || 1;
    let cancelled = cancelledQuantityOf(entry);
    if (cancelled < 1 && lines === 1 && remaining != null && original > remaining) {
        cancelled = original - remaining;
    }
    const ignoreCopiedLabel = cancelled < 1 && asQty(hint.orderLineCount) > 1;
    const display = String(entry.statusDisplay || '').trim();
    if (display && !LIVE_ENTRY_STATUS.test(display.replace(/_/g, ' ')) && !ignoreCopiedLabel) {
        return display.replace(/_/g, ' ').toUpperCase();
    }
    const status = String(entry.status || '').toUpperCase();
    if (!ignoreCopiedLabel) {
        if (status === 'PARTIALLY_REFUNDED') {
            return 'PARTIALLY REFUNDED';
        }
        if (status === 'REFUNDED') {
            return 'REFUNDED';
        }
        if (status === 'PARTIALLY_CANCELLED') {
            return 'PARTIALLY CANCELLED';
        }
        if (status === 'CANCELLED') {
            return 'CANCELLED';
        }
    }
    if (cancelled > 0 && original > cancelled) {
        return 'PARTIALLY CANCELLED';
    }
    if (cancelled > 0 && original > 0 && cancelled >= original) {
        const consignment = consignmentStatus.toUpperCase();
        if (consignment.includes('REFUND')) {
            return 'REFUNDED';
        }
        return 'CANCELLED';
    }
    const refunded = asQtyAllowZero(hint.refundedCount);
    const orderLines = asQty(hint.orderLineCount);
    if (refunded > 0 && orderLines === 1) {
        if ((remaining ?? 0) > 0) {
            return 'PARTIALLY CANCELLED';
        }
        return 'CANCELLED';
    }
    return '';
}

function maskPhone(phone: string): string {
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 8) {
        return phone;
    }
    const prefix = digits.startsWith('65') ? '+65' : `+${digits.slice(0, digits.length - 8)}`;
    return `${prefix} ****${digits.slice(-4)}`;
}

export function consignmentEntries(consignment: Record<string, unknown>): CartEntry[] {
    const rows = Array.isArray(consignment.entries)
        ? consignment.entries as Array<Record<string, unknown>>
        : Array.isArray(consignment.consignmentEntries)
            ? consignment.consignmentEntries as Array<Record<string, unknown>>
            : [];
    return rows.map(row => {
        const nested = row.orderEntry as CartEntry | undefined;
        if (nested && typeof nested === 'object') {
            return {
                ...nested,
                quantity: Number(row.quantity ?? nested.quantity ?? 0) || nested.quantity,
                shippedQuantity: Number(row.shippedQuantity ?? nested.shippedQuantity ?? 0) || nested.shippedQuantity,
                offerId: nested.offerId || String(row.offerId || ''),
                status: String(row.status || nested.status || ''),
                statusDisplay: String(row.statusDisplay || nested.statusDisplay || ''),
                originalQuantity: Number(row.originalQuantity ?? nested.originalQuantity ?? nested.quantity ?? 0) || nested.originalQuantity,
                cancelledQuantity: cancelledQuantityOf(row) || cancelledQuantityOf(nested)
            };
        }
        return row as CartEntry;
    });
}

export function canCancelOrder(order: Record<string, unknown> | null | undefined): boolean {
    return order?.cancelOrder === true;
}

export function entryOfferRef(entry: CartEntry | Record<string, unknown> | null | undefined): string {
    if (!entry) {
        return '';
    }
    const row = entry as Record<string, unknown>;
    const offer = row.offer as { id?: string; code?: string } | undefined;
    const raw = String(row.offerId || offer?.id || offer?.code || '').trim();
    return raw.replace(/^offer_/i, '');
}

const CONSIGNMENT_PREFIX: Record<string, string> = {
    ARRIVAL: 'A',
    DEPARTURE: 'D',
    HOMEDELIVERYTRAVELLER: 'H',
    HOMEDELIVERYNONTRAVELLER: 'N',
    LANDSIDE: 'L',
    CHANGICONNECT: 'K'
};

export function consignmentCheckoutType(consignment: Record<string, unknown> | null | undefined): string {
    return String(consignment?.checkoutType || consignment?.orderGroupName || '').trim();
}

export function consignmentCodeOf(consignment: Record<string, unknown> | null | undefined, orderCode = ''): string {
    const raw = String(consignment?.code || consignment?.orderGroupCode || '').trim();
    if (raw && raw !== orderCode) {
        return raw;
    }
    const prefix = CONSIGNMENT_PREFIX[consignmentCheckoutType(consignment)];
    if (prefix && orderCode) {
        return `${prefix}${orderCode}`;
    }
    return raw;
}

export function middlewareEntityId(consignment: Record<string, unknown> | null | undefined, orderCode = ''): string {
    return String(
        consignment?.middlewareID
        || consignment?.middleWareID
        || consignment?.entityId
        || consignmentCodeOf(consignment, orderCode)
    ).trim();
}

function middlewareEnvelope(
    consignment: Record<string, unknown>,
    orderCode: string,
    name: string,
    attributes: Record<string, unknown>
): Record<string, unknown> {
    const entityRef = consignmentCodeOf(consignment, orderCode);
    const entityId = middlewareEntityId(consignment, orderCode);
    const entityStatus = String(consignment.status || consignment.entityStatus || 'ORDER_READY_TO_SHIP');
    return {
        id: entityId,
        name,
        accountId: 'CAGPROD',
        retailerId: '1',
        entityId,
        entityRef,
        entityType: 'ORDER',
        entitySubtype: 'CC',
        entityStatus,
        type: 'NORMAL',
        attributes,
        meta: { simulation: false, models: [] },
        trailLogs: [],
        errorLogs: [],
        rootEntityId: entityId,
        rootEntityType: 'ORDER',
        rootEntityRef: entityRef
    };
}

export function buildMiddlewareCancelBody(input: {
    orderCode: string;
    consignment: Record<string, unknown>;
    reason: string;
    comment: string;
}): Record<string, unknown> {
    return middlewareEnvelope(input.consignment, input.orderCode, 'ORDER_CANCELLED', {
        cancelReason: input.reason,
        cancelComment: input.comment
    });
}

export function buildMiddlewareReviseBody(input: {
    orderCode: string;
    consignment: Record<string, unknown>;
    reason: string;
    comment: string;
    items: Array<{ item_ref: string; quantity: number }>;
}): Record<string, unknown> {
    const revisedItems = input.items.map(item => ({
        item_ref: item.item_ref,
        quantity: item.quantity,
        revisionReason: input.reason,
        comment: input.comment
    }));
    return middlewareEnvelope(input.consignment, input.orderCode, 'ORDER_REVISION', {
        REVISED_ITEMS: revisedItems,
        revisedItems,
        cancelReason: input.reason,
        cancelComment: input.comment
    });
}

export function orderFromInspectorSnapshot(snapshot: {
    code?: string;
    status?: string;
    consignments?: Array<{
        code?: string;
        status?: string;
        checkoutType?: string;
        middlewareID?: string;
        entries?: Array<{
            entryNumber?: number;
            productCode?: string;
            productName?: string;
            offerId?: string;
            merchant?: string;
            quantity?: number;
            consignmentQuantity?: number;
            totalPrice?: number;
        }>;
    }>;
} | null | undefined): Record<string, unknown> | null {
    const code = String(snapshot?.code || '').trim();
    if (!code) {
        return null;
    }
    return {
        code,
        status: snapshot?.status,
        consignments: (snapshot?.consignments || []).map(consignment => ({
            code: consignment.code,
            status: consignment.status,
            checkoutType: consignment.checkoutType,
            middlewareID: consignment.middlewareID,
            entries: (consignment.entries || []).map(entry => ({
                entryNumber: entry.entryNumber,
                quantity: Number(entry.consignmentQuantity ?? entry.quantity ?? 0) || entry.quantity,
                offerId: entry.offerId,
                merchant: entry.merchant,
                product: { code: entry.productCode, name: entry.productName },
                totalPrice: { value: entry.totalPrice }
            }))
        }))
    };
}

export function parseCreateMiraklWebhook(raw: string): { entityId: string; rootEntityRef: string } {
    const trimmed = raw.trim();
    if (!trimmed) {
        return { entityId: '', rootEntityRef: '' };
    }
    try {
        const node = JSON.parse(trimmed) as Record<string, unknown>;
        return createMiraklOrderBody(node);
    } catch {
        return { entityId: '', rootEntityRef: '' };
    }
}

export function randomMiraklEntityId(): string {
    return String(10000 + Math.floor(Math.random() * 90000));
}

export function createMiraklOrderBody(source: Record<string, unknown> | null | undefined): { entityId: string; rootEntityRef: string } {
    const node = source && typeof source === 'object' ? source : {};
    return {
        entityId: asCode(node.entityId) || asCode(node.entity_id) || randomMiraklEntityId(),
        rootEntityRef: asCode(node.rootEntityRef) || asCode(node.root_entity_ref) || asCode(node.entityRef) || asCode(node.consignmentCode)
    };
}

export function orderDetailSections(order: Record<string, unknown> | null | undefined): Array<{
    group: OrderGroup;
    consignment?: Record<string, unknown>;
    lineItems: CartEntry[];
}> {
    const consignments = orderConsignments(order);
    if (consignments.length) {
        return consignments.map(consignment => ({
            group: {
                orderGroupCode: String(consignment.code || order?.code || ''),
                orderGroupName: String(consignment.checkoutType || ''),
                orderGroupStatusDisplay: String(consignment.statusDisplay || consignment.status || ''),
                showClickAndCollectLocker: Boolean(consignment.showClickAndCollectLocker),
                collectionPin: String(consignment.collectionPin || ''),
                showCollectionPin: Boolean(consignment.showCollectionPin)
            },
            consignment,
            lineItems: consignmentEntries(consignment).map(item => enrichCartEntry(item, order, consignment))
        }));
    }
    const groups = asOrderGroups(order);
    const entries = Array.isArray(order?.entries) ? order.entries as CartEntry[] : [];
    if (groups.length) {
        return groups.map(group => ({
            group,
            lineItems: entries
                .filter(entry => String(entry.checkoutType || '').toUpperCase() === String(group.orderGroupName || '').toUpperCase())
                .map(item => enrichCartEntry(item, order))
        }));
    }
    return [{
        group: {
            orderGroupName: 'ITEMS',
            orderGroupCode: String(order?.code || ''),
            orderGroupStatusDisplay: String(order?.statusDisplay || order?.status || '')
        },
        lineItems: entries.map(item => enrichCartEntry(item, order))
    }];
}

export function orderConsignments(order: Record<string, unknown> | null | undefined): Array<Record<string, unknown>> {
    const orderCode = String(order?.code || '');
    const fromCons = Array.isArray(order?.consignments) ? order.consignments as Array<Record<string, unknown>> : [];
    if (fromCons.length) {
        return fromCons.map(consignment => ({
            ...consignment,
            code: consignmentCodeOf(consignment, orderCode)
        }));
    }
    return asOrderGroups(order)
        .filter(group => group.orderGroupCode)
        .map(group => ({
            code: consignmentCodeOf({ code: group.orderGroupCode, checkoutType: group.orderGroupName }, orderCode),
            checkoutType: group.orderGroupName,
            status: group.orderGroupStatusDisplay || group.orderGroupStatus,
            statusDisplay: group.orderGroupStatusDisplay
        }));
}

export function cartCheckoutTypes(cart: Record<string, unknown> | null | undefined): string[] {
    return Array.from(new Set(asEntries(cart).map(entry => entry.checkoutType).filter((type): type is string => Boolean(type))));
}

export function needsFlight(types: string[]): boolean {
    return types.some(type => type === 'ARRIVAL' || type === 'DEPARTURE' || type === 'HOMEDELIVERYTRAVELLER');
}

export function needsArrival(types: string[]): boolean {
    return types.includes('ARRIVAL') || types.includes('HOMEDELIVERYTRAVELLER');
}

export function needsDeparture(types: string[]): boolean {
    return types.includes('DEPARTURE');
}

export function needsHomeDelivery(types: string[]): boolean {
    return types.some(type => type.startsWith('HOMEDELIVERY'));
}

export function needsLandside(types: string[]): boolean {
    return types.includes('LANDSIDE');
}

export type DeliverySlot = {
    code?: string;
    name?: string;
    active?: boolean;
};

export type DeliveryDetail = {
    code?: string;
    name?: string;
    locker?: boolean;
    latestDeliveryDate?: string;
    earliestDeliveryDate?: string;
    availableDeliverySlots?: DeliverySlot[];
    price?: Money;
    deliveryCost?: Money;
    preselect?: boolean;
};

export type ShippingOption = {
    code?: string;
    name?: string;
    merchant?: string;
    shopName?: string;
    deliveryDetails?: DeliveryDetail[];
};

export type ShippingOptionRow = {
    code?: string;
    deliveryDetail: Record<string, unknown>;
};

export type ShippingOptionPick = {
    shippingCode?: string;
    detailCode?: string;
    deliveryDate?: string;
    deliverySlot?: string;
};

export type CollectionDetail = {
    code?: string;
    name?: string;
    displayName?: string;
    formattedAddress?: string;
    address?: string;
    mapUrl?: string;
    earliestCollectionDate?: string;
    earliestCollectionTimeSlot?: string;
    availableCollectionSlots?: DeliverySlot[];
};

export type SavedAddress = {
    id?: string;
    firstName?: string;
    lastName?: string;
    line1?: string;
    line2?: string;
    town?: string;
    postalCode?: string;
    phone?: string;
    cellphone?: string;
    defaultAddress?: boolean;
    formattedAddress?: string;
};

export function asShippingOptions(payload: Record<string, unknown> | null | undefined): ShippingOption[] {
    const list = payload?.shippingOptions;
    if (!Array.isArray(list)) {
        return [];
    }
    return list.map(raw => {
        const option = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
        const fromList = Array.isArray(option.deliveryDetails) ? option.deliveryDetails as DeliveryDetail[] : [];
        const fromOne = option.deliveryDetail && typeof option.deliveryDetail === 'object'
            ? [option.deliveryDetail as DeliveryDetail]
            : [];
        const details = (fromList.length ? fromList : fromOne).map(detail => ({
            ...detail,
            code: asCode(detail.code) || detail.code,
            price: detail.price || detail.deliveryCost
        }));
        return {
            code: asCode(option.code) || undefined,
            name: asText(option.name) || asText(option.shippingMode) || asCode(option.code),
            merchant: asText(option.merchant) || asText(option.shopName) || asText(option.seller),
            shopName: asText(option.shopName) || asText(option.merchant),
            deliveryDetails: details
        };
    }).filter(option => option.code && (option.deliveryDetails || []).length > 0);
}

export function asCollectionDetails(payload: Record<string, unknown> | null | undefined): CollectionDetail[] {
    const list = payload?.collectionDetails;
    if (!Array.isArray(list)) {
        return [];
    }
    return list.map(raw => {
        const point = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
        const slots = Array.isArray(point.availableCollectionSlots)
            ? (point.availableCollectionSlots as DeliverySlot[]).map(slot => ({
                ...slot,
                code: asCode(slot.code) || slot.code,
                name: slot.name || slot.code
            }))
            : [];
        return {
            code: asCode(point.code) || asText(point.name) || undefined,
            name: asText(point.name) || asText(point.displayName),
            displayName: asText(point.displayName) || asText(point.name),
            formattedAddress: asText(point.formattedAddress) || asText(point.address),
            address: asText(point.address) || asText(point.formattedAddress),
            mapUrl: asText(point.mapUrl),
            earliestCollectionDate: asText(point.earliestCollectionDate),
            availableCollectionSlots: slots
        };
    }).filter(point => point.code || point.name);
}

export function asCode(value: unknown): string {
    if (value == null || value === '') {
        return '';
    }
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        return String(value).trim();
    }
    if (typeof value === 'object' && !Array.isArray(value)) {
        const node = value as Record<string, unknown>;
        return asCode(node.code) || asCode(node.isocode);
    }
    return '';
}

export function asText(value: unknown): string {
    if (value == null || value === '') {
        return '';
    }
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        return String(value);
    }
    if (Array.isArray(value)) {
        return value.map(asText).filter(Boolean).join(', ');
    }
    if (typeof value === 'object') {
        const node = value as Record<string, unknown>;
        if (typeof node.formattedAddress === 'string') {
            return node.formattedAddress;
        }
        if (typeof node.formattedValue === 'string') {
            return node.formattedValue;
        }
        if (typeof node.name === 'string') {
            return node.name;
        }
        if (typeof node.line1 === 'string') {
            return [node.line1, node.line2, node.town, node.postalCode].map(asText).filter(Boolean).join(', ');
        }
        if (node.number != null || node.value != null) {
            return String(node.number ?? node.value);
        }
        if (typeof node.isocode === 'string') {
            return node.isocode;
        }
    }
    return '';
}

export function asAddresses(payload: unknown): SavedAddress[] {
    if (!payload) {
        return [];
    }
    let rows: unknown[] = [];
    if (Array.isArray(payload)) {
        rows = payload;
    } else if (typeof payload === 'object') {
        const node = payload as Record<string, unknown>;
        if (Array.isArray(node.addresses)) {
            rows = node.addresses;
        } else if (node.addresses && typeof node.addresses === 'object') {
            rows = [node.addresses];
        } else {
            const nested = node.addressList as Record<string, unknown> | undefined;
            if (nested && Array.isArray(nested.addresses)) {
                rows = nested.addresses;
            } else if (node.id || node.firstName || node.formattedAddress) {
                rows = [node];
            }
        }
    }
    return rows.map(row => {
        const node = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>;
        return {
            id: asText(node.id) || undefined,
            firstName: asText(node.firstName),
            lastName: asText(node.lastName),
            line1: asText(node.line1) || asText(node.formattedAddress),
            line2: asText(node.line2),
            town: asText(node.town),
            postalCode: asText(node.postalCode),
            phone: asText(node.phone) || asText(node.cellphone),
            cellphone: asText(node.cellphone),
            defaultAddress: Boolean(node.defaultAddress),
            formattedAddress: asText(node.formattedAddress)
        };
    }).filter(address => address.id || address.line1 || address.firstName);
}

export function firstActiveSlot(detail: DeliveryDetail | undefined): DeliverySlot | undefined {
    return (detail?.availableDeliverySlots || []).find(slot => slot.active) || detail?.availableDeliverySlots?.[0];
}

function shippingDetailField(row: ShippingOptionRow | undefined, key: string): string {
    const detail = row?.deliveryDetail;
    if (!detail || typeof detail !== 'object') {
        return '';
    }
    const value = detail[key];
    return value == null ? '' : String(value);
}

export function buildShippingOptionsPayload(
    options: ShippingOption[],
    pick: ShippingOptionPick = {},
    previous: ShippingOptionRow[] = []
): ShippingOptionRow[] {
    const prevByCode = new Map(
        previous.filter(row => row.code).map(row => [String(row.code), row])
    );
    const occDate = (detail?: DeliveryDetail) =>
        toOccLocalDateTime(detail?.earliestDeliveryDate || detail?.latestDeliveryDate);
    const rows = options.map(option => {
        const details = option.deliveryDetails || [];
        const prev = option.code ? prevByCode.get(option.code) : undefined;
        const overlay = Boolean(option.code && pick.shippingCode && option.code === pick.shippingCode);
        const wanted = overlay ? pick.detailCode : shippingDetailField(prev, 'code');
        const selected = details.find(detail => detail.code === wanted)
            || details.find(detail => detail.preselect)
            || details[0];
        const usePick = overlay && selected?.code === pick.detailCode;
        const usePrev = !usePick && Boolean(prev) && shippingDetailField(prev, 'code') === (selected?.code || '');
        const slot = usePick
            ? (pick.deliverySlot || null)
            : usePrev
                ? (shippingDetailField(prev, 'deliverySlot') || firstActiveSlot(selected)?.code || null)
                : (firstActiveSlot(selected)?.code || null);
        const date = toOccLocalDateTime(
            usePick
                ? (pick.deliveryDate || occDate(selected))
                : usePrev
                    ? (shippingDetailField(prev, 'deliveryDate') || occDate(selected))
                    : occDate(selected)
        );
        return {
            code: option.code,
            deliveryDetail: {
                code: selected?.code,
                deliveryDate: date,
                ...(slot ? { deliverySlot: slot } : {})
            }
        };
    }).filter(option => option.code && option.deliveryDetail.code && option.deliveryDetail.deliveryDate);
    if (rows.length || !pick.shippingCode || !pick.detailCode) {
        return rows;
    }
    const date = toOccLocalDateTime(pick.deliveryDate);
    if (!date) {
        return [];
    }
    return [{
        code: pick.shippingCode,
        deliveryDetail: {
            code: pick.detailCode,
            deliveryDate: date,
            ...(pick.deliverySlot ? { deliverySlot: pick.deliverySlot } : {})
        }
    }];
}

export function shippingOptionsCoverAllModes(
    options: ShippingOption[],
    rows?: ShippingOptionRow[] | unknown[]
): boolean {
    const payload = Array.isArray(rows) ? rows as ShippingOptionRow[] : [];
    if (!options.length) {
        return payload.length > 0;
    }
    return options.every(option => {
        const row = payload.find(item => item && item.code === option.code);
        const detailCode = shippingDetailField(row, 'code');
        const date = shippingDetailField(row, 'deliveryDate');
        const selected = (option.deliveryDetails || []).find(detail => detail.code === detailCode)
            || option.deliveryDetails?.[0];
        const needsSlot = (selected?.availableDeliverySlots || []).length > 0;
        const slot = shippingDetailField(row, 'deliverySlot');
        return Boolean(option.code && detailCode && date && (!needsSlot || slot));
    });
}

export function ciamUidOf(session: CommerceSession | null | undefined): string {
    return session?.ciamUid || session?.userId || '—';
}

export function isCiamLoggedIn(session: CommerceSession | null | undefined): boolean {
    const userId = session?.userId;
    return Boolean(session?.token && userId && userId !== 'anonymous');
}

export function guestTokenOf(session: CommerceSession | null | undefined): string {
    if (!session) {
        return '';
    }
    if (session.guestToken) {
        return session.guestToken;
    }
    if (!isCiamLoggedIn(session)) {
        return session.token || '';
    }
    return '';
}

export function userTokenOf(session: CommerceSession | null | undefined): string {
    if (!session || !isCiamLoggedIn(session)) {
        return '';
    }
    return session.userToken || session.token || '';
}

export const COMMERCE_PRODUCT_KEY = 'commerceSelectedProduct';
export const COMMERCE_CHECKOUT_KEY = 'commerceCheckoutDraft';
export const COMMERCE_MODE_KEY = 'commerceShopperMode';
export const COMMERCE_CART_VIEW_KEY = 'commerceCartView';
export const COMMERCE_FIELDS_KEY = 'commerceOccFields';
export const CAG_PAYMENT_RESPONSE_KEY = 'cagPaymentResponse';
export const CAG_PAYMENT_RAW_KEY = 'cagPaymentRaw';

type CheckoutDraftFlight = {
    flightNumber?: string;
    scheduledTime?: string;
    flightConfirmed?: boolean;
};

type CheckoutDraftDelivery = {
    confirmed?: boolean;
    addressId?: string;
    shippingCode?: string;
    detailCode?: string;
    shippingModeCount?: number;
    shippingOptions?: unknown[];
};

type CheckoutDraftLandside = {
    confirmed?: boolean;
    code?: string;
    collectionDate?: string;
    contactNumber?: string;
};

export type CheckoutCollectionDraft = {
    arrival?: CheckoutDraftFlight;
    departure?: CheckoutDraftFlight;
    delivery?: CheckoutDraftDelivery;
    landside?: CheckoutDraftLandside;
};

export function readCheckoutDraft(): CheckoutCollectionDraft {
    try {
        return JSON.parse(localStorage.getItem(COMMERCE_CHECKOUT_KEY) || '{}') as CheckoutCollectionDraft;
    } catch {
        return {};
    }
}

function flightSaved(flight?: CheckoutDraftFlight): boolean {
    return Boolean(flight?.flightConfirmed && String(flight.flightNumber || '').trim() && String(flight.scheduledTime || '').trim());
}

/** Missing Checkout 1 collection fields that must be saved before Checkout 2 / 3. */
export function checkoutCollectionGaps(
    cart: Record<string, unknown> | null | undefined,
    draft: CheckoutCollectionDraft = readCheckoutDraft()
): string[] {
    const types = cartCheckoutTypes(cart);
    const items = cartItemCount(cart);
    const missing: string[] = [];
    if (!cart || items < 1) {
        missing.push('cart items');
    }
    if (needsDeparture(types) && !flightSaved(draft.departure)) {
        missing.push('departure flight');
    }
    if (needsArrival(types) && !flightSaved(draft.arrival)) {
        missing.push('arrival flight');
    }
    if (needsHomeDelivery(types) && !(
        draft.delivery?.confirmed
        && String(draft.delivery.addressId || '').trim()
        && Array.isArray(draft.delivery.shippingOptions)
        && draft.delivery.shippingOptions.length > 0
        && (Number(draft.delivery.shippingModeCount || 0) <= 0
            || draft.delivery.shippingOptions.length >= Number(draft.delivery.shippingModeCount))
    )) {
        missing.push('home delivery');
    }
    if (needsLandside(types) && !(
        draft.landside?.confirmed
        && String(draft.landside.code || '').trim()
        && String(draft.landside.collectionDate || '').trim()
        && String(draft.landside.contactNumber || '').trim()
    )) {
        missing.push('landside collection');
    }
    return missing;
}

export function checkoutBlockedMessage(gaps: string[]): string {
    if (!gaps.length) {
        return '';
    }
    if (gaps.includes('cart items') && gaps.length === 1) {
        return 'Add items to the cart before the next page.';
    }
    const details = gaps.filter(item => item !== 'cart items');
    if (!details.length) {
        return 'Add items to the cart before the next page.';
    }
    return `Save ${details.join(', ')} before the next page.`;
}

export function productCodeOf(entry: { product?: ProductHit; offerId?: string } | null | undefined): string {
    return String(entry?.product?.code || '').trim();
}

export function commercePdpPath(code: string): string {
    return code ? `/commerce/pdp?code=${encodeURIComponent(code)}` : '';
}

export function rememberCommerceProduct(code: string) {
    if (code) {
        localStorage.setItem(COMMERCE_PRODUCT_KEY, code);
    }
}
export { OCC_FIELDS, loadOccFields } from '../../lib/hubEnv';
export type { OccFields } from '../../lib/hubEnv';

