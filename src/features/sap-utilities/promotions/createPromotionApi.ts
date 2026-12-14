import { hubJson } from '../../../api/client';

export type TemplateNeeds = {
    needsOffers?: boolean;
    needsGiftOffer?: boolean;
    needsProducts?: boolean;
    needsCategories?: boolean;
    needsShop?: boolean;
    needsMoney?: boolean;
    needsPercent?: boolean;
    needsQuantity?: boolean;
};

export type PromotionTemplate = {
    code: string;
    name?: string;
    description?: string;
    labelForCode?: string;
    needs?: TemplateNeeds;
    /** Group A label (ISCCR-23521), set by BE. */
    groupALabel?: string;
    groupAPriority?: number;
};

export type PromoType = 'COUPON_AND_PROMO' | 'COUPON_ONLY' | 'PROMO_CODELESS' | 'PROMO_WITH_CODE';

/** HAC parameter metadata (RuleConditionDefinitionParameter / RuleActionDefinitionParameter). */
export type RuleParamDef = {
    id: string;
    name?: string;
    /** Hybris type, e.g. java.lang.Integer, List(ItemType(Offer)), Map(ItemType(Currency),java.math.BigDecimal). */
    type: string;
    required?: boolean;
    defaultValue?: string;
};

export type RuleDefinition = {
    id: string;
    name?: string;
    allowsChildren?: boolean;
    params?: RuleParamDef[];
};

/** Rule builder node (UI only; uid is client-side). */
export type BuilderNode = {
    uid: string;
    definitionId: string;
    params: Record<string, string>;
    children: BuilderNode[];
};

export type BuilderPayloadNode = {
    definitionId: string;
    params: Record<string, string>;
    children: BuilderPayloadNode[];
};

export type CreatePromotionPayload = {
    env: string;
    hacUrl?: string;
    hacUsername?: string;
    hacPassword?: string;
    headless?: boolean;
    mode: 'META' | 'LIST_COUPONS' | 'CREATE_COUPON' | 'CREATE_PROMO';
    publish?: boolean;
    code?: string;
    name?: string;
    description?: string;
    startDate?: string;
    endDate?: string;
    priority?: number;
    maxAllowedRuns?: number;
    stackable?: boolean;
    specialPromo?: boolean;
    bannerApproved?: boolean;
    promotionLink?: string;
    linkName?: string;
    createdBy?: string;
    website?: string;
    withCoupon?: boolean;
    couponMode?: 'existing' | 'new';
    existingCouponId?: string;
    newCoupon?: Record<string, unknown>;
    coupon?: Record<string, unknown>;
    promoType?: PromoType;
    templateCode?: string;
    currency?: string;
    params?: Record<string, unknown>;
    conditionIds?: string[];
    actionIds?: string[];
    actionPercent?: number;
    builderConditions?: BuilderPayloadNode[];
    builderActions?: BuilderPayloadNode[];
};

export type CreatePromotionResult = {
    ok: boolean;
    env: string;
    hacUrl?: string;
    mode?: string;
    output?: string;
    error?: string;
    code?: string;
    pk?: string;
    couponId?: string;
    result?: string;
    template?: string;
    templates?: PromotionTemplate[];
    conditions?: RuleDefinition[];
    actions?: RuleDefinition[];
    coupons?: Array<{
        couponId: string;
        name?: string;
        active?: boolean;
        startDate?: string;
        endDate?: string;
    }>;
};

export const runCreatePromotion = (payload: CreatePromotionPayload) =>
    hubJson<CreatePromotionResult>('/api/hac/create-promotion/run', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

/** HUB_2026_12_01_02_17_PM_LABELNAME — no special chars. */
export function buildHubPromoCode(labelName: string, at: Date = new Date()): string {
    const label = (labelName || 'TEMPLATE').replace(/[^A-Za-z0-9_]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || 'TEMPLATE';
    let hour = at.getHours() % 12;
    if (hour === 0) hour = 12;
    const ampm = at.getHours() >= 12 ? 'PM' : 'AM';
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${at.getFullYear()}_${pad(at.getMonth() + 1)}_${pad(at.getDate())}_${pad(hour)}_${pad(at.getMinutes())}_${ampm}`;
    return `HUB_${stamp}_${label}`;
}
