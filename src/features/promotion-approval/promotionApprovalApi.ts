import { artifactUrl, hubJson } from '../../api/client';

export type PromotionApprovalReq1Payload = {
    env: string;
    backofficeUrl?: string;
    makerUsername?: string;
    makerPassword?: string;
    ownerUsername?: string;
    ownerPassword?: string;
    hacUsername?: string;
    hacPassword?: string;
    couponPromoCode?: string;
    noCouponPromoCode?: string;
    seedViaHac: boolean;
    createPromos: boolean;
    submitForT4: boolean;
    headless: boolean;
    captureVideo: boolean;
    tests: string[];
    resumeFrom?: string;
};

export type PromotionApprovalCase = {
    id: string;
    ok: boolean;
    summary?: string;
    detail?: string;
    screenshot?: string;
};

export type PromotionApprovalReq1Result = {
    ok: boolean;
    env: string;
    backofficeUrl: string;
    runId?: string;
    makerUsername?: string;
    ownerUsername?: string;
    couponPromoCode?: string;
    noCouponPromoCode?: string;
    error?: string;
    cases?: PromotionApprovalCase[];
    screenshots?: string[];
    videos?: string[];
};

export type PromotionApprovalSuiteId =
    | 'req1'
    | 'req2'
    | 'req4'
    | 'req56'
    | 'req7'
    | 'req910'
    | 'req1112'
    | 'req13'
    | 'req14'
    | 'req1516'
    | 'req17'
    | 'req1820';

export type PromotionApprovalSuite = {
    id: PromotionApprovalSuiteId;
    label: string;
    story: string;
    path: string;
};

export const PROMOTION_APPROVAL_SUITES: PromotionApprovalSuite[] = [
    { id: 'req1', label: 'Maker / Owner toolbar', story: 'Coupon vs coupon-less toolbar and Owner approve path', path: '/api/backoffice/promotion-approval/req1' },
    { id: 'req2', label: 'Draft → submit → reject → approve', story: 'Maker lock, Owner reject then approve & publish', path: '/api/backoffice/promotion-approval/req2' },
    { id: 'req4', label: 'Eligible Control Owners', story: 'Team-scoped owner list and SoD on submit dialog', path: '/api/backoffice/promotion-approval/req4' },
    { id: 'req56', label: 'Submit audit + lock', story: 'Request id, audit row, Save blocked while submitted', path: '/api/backoffice/promotion-approval/req56' },
    { id: 'req7', label: 'Submit email notify', story: 'Control Owner notification after submit', path: '/api/backoffice/promotion-approval/req7' },
    { id: 'req910', label: 'Approve + approved email', story: 'Approve & publish and Maker notification', path: '/api/backoffice/promotion-approval/req910' },
    { id: 'req1112', label: 'Reject + rejection email', story: 'Reject reason, Maker email, re-submit path', path: '/api/backoffice/promotion-approval/req1112' },
    { id: 'req13', label: 'Post-approval new version', story: 'Fork draft with previousVersion after live edit', path: '/api/backoffice/promotion-approval/req13' },
    { id: 'req14', label: 'Unpublish', story: 'Unpublish live rule and audit', path: '/api/backoffice/promotion-approval/req14' },
    { id: 'req1516', label: 'Approval status + audit', story: 'Approval Status display and chronological audit', path: '/api/backoffice/promotion-approval/req1516' },
    { id: 'req17', label: 'Compliance export', story: 'Filter dimensions, canExport, BLOCKED rows', path: '/api/backoffice/promotion-approval/req17' },
    { id: 'req1820', label: 'Legacy + config + UAT bypass', story: 'Legacy stay-live, CONFIG_CHANGE, UAT bypass gate', path: '/api/backoffice/promotion-approval/req1820' }
];

const runners: Record<PromotionApprovalSuiteId, (payload: PromotionApprovalReq1Payload) => Promise<PromotionApprovalReq1Result>> = {
    req1: (payload) => hubJson('/api/backoffice/promotion-approval/req1', { method: 'POST', body: JSON.stringify(payload) }),
    req2: (payload) => hubJson('/api/backoffice/promotion-approval/req2', { method: 'POST', body: JSON.stringify(payload) }),
    req4: (payload) => hubJson('/api/backoffice/promotion-approval/req4', { method: 'POST', body: JSON.stringify(payload) }),
    req56: (payload) => hubJson('/api/backoffice/promotion-approval/req56', { method: 'POST', body: JSON.stringify(payload) }),
    req7: (payload) => hubJson('/api/backoffice/promotion-approval/req7', { method: 'POST', body: JSON.stringify(payload) }),
    req910: (payload) => hubJson('/api/backoffice/promotion-approval/req910', { method: 'POST', body: JSON.stringify(payload) }),
    req1112: (payload) => hubJson('/api/backoffice/promotion-approval/req1112', { method: 'POST', body: JSON.stringify(payload) }),
    req13: (payload) => hubJson('/api/backoffice/promotion-approval/req13', { method: 'POST', body: JSON.stringify(payload) }),
    req14: (payload) => hubJson('/api/backoffice/promotion-approval/req14', { method: 'POST', body: JSON.stringify(payload) }),
    req1516: (payload) => hubJson('/api/backoffice/promotion-approval/req1516', { method: 'POST', body: JSON.stringify(payload) }),
    req17: (payload) => hubJson('/api/backoffice/promotion-approval/req17', { method: 'POST', body: JSON.stringify(payload) }),
    req1820: (payload) => hubJson('/api/backoffice/promotion-approval/req1820', { method: 'POST', body: JSON.stringify(payload) })
};

export const runPromotionApprovalSuite = (
    suiteId: PromotionApprovalSuiteId,
    payload: PromotionApprovalReq1Payload
) => runners[suiteId](payload);

/** @deprecated use runPromotionApprovalSuite('req1', …) */
export const runPromotionApprovalReq1 = (payload: PromotionApprovalReq1Payload) =>
    runPromotionApprovalSuite('req1', payload);
export const runPromotionApprovalReq2 = (payload: PromotionApprovalReq1Payload) =>
    runPromotionApprovalSuite('req2', payload);
export const runPromotionApprovalReq4 = (payload: PromotionApprovalReq1Payload) =>
    runPromotionApprovalSuite('req4', payload);
export const runPromotionApprovalReq56 = (payload: PromotionApprovalReq1Payload) =>
    runPromotionApprovalSuite('req56', payload);
export const runPromotionApprovalReq7 = (payload: PromotionApprovalReq1Payload) =>
    runPromotionApprovalSuite('req7', payload);
export const runPromotionApprovalReq910 = (payload: PromotionApprovalReq1Payload) =>
    runPromotionApprovalSuite('req910', payload);
export const runPromotionApprovalReq1112 = (payload: PromotionApprovalReq1Payload) =>
    runPromotionApprovalSuite('req1112', payload);
export const runPromotionApprovalReq13 = (payload: PromotionApprovalReq1Payload) =>
    runPromotionApprovalSuite('req13', payload);
export const runPromotionApprovalReq14 = (payload: PromotionApprovalReq1Payload) =>
    runPromotionApprovalSuite('req14', payload);
export const runPromotionApprovalReq1516 = (payload: PromotionApprovalReq1Payload) =>
    runPromotionApprovalSuite('req1516', payload);
export const runPromotionApprovalReq17 = (payload: PromotionApprovalReq1Payload) =>
    runPromotionApprovalSuite('req17', payload);
export const runPromotionApprovalReq1820 = (payload: PromotionApprovalReq1Payload) =>
    runPromotionApprovalSuite('req1820', payload);

export const screenshotHref = (path?: string) => artifactUrl(path);
