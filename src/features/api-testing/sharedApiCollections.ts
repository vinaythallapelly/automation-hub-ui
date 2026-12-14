import type { ApiCollection, ApiRequest } from '../../lib/base44';

function req(
    folder: string,
    name: string,
    method: ApiRequest['method'],
    path: string,
    body?: string,
    extra?: Partial<ApiRequest>
): ApiRequest {
    return {
        folder,
        name,
        method,
        path,
        expected_status: extra?.expected_status ?? 200,
        headers: extra?.headers ?? { 'Content-Type': 'application/json' },
        body,
        description: extra?.description
    };
}

const occJson = (obj: unknown) => JSON.stringify(obj, null, 2);

export const SHARED_API_SEED_KEY = 'b44_apiCollections_seed';
export const SHARED_API_SEED_VERSION = '2026-10-23-isc-wechat-token';
export const SHARED_API_MOCK_IDS = new Set(['col-1', 'col-2']);

export const sharedApiCollections: ApiCollection[] = [
    {
        id: 'shared-hub',
        name: 'Hub (shared Postman)',
        description: 'Hub-ops on 8083. Shopper journey wrappers are in the Hub collection from catalog.json (folders 1–8).',
        base_url: '',
        environment_id: 'hub',
        kind: 'hub',
        requests: [
            req('Auth', 'Login', 'POST', '/api/auth/login', occJson({
                email: 'ui@local.test',
                password: 'Passw0rd!'
            }), { description: 'Saves hub JWT via the usual UI login path. Register first if the local user does not exist.' }),
            req('Auth', 'Register', 'POST', '/api/auth/register', occJson({
                name: 'BCRS UI',
                email: 'ui@local.test',
                password: 'Passw0rd!',
                role: 'ADMIN'
            }), { expected_status: 200, description: 'Creates the local hub user used by the UI.' }),
            req('Catalog', 'List actions', 'GET', '/api/actions', undefined, { description: 'Automation action catalog.' }),
            req('Catalog', 'List suites', 'GET', '/api/test-suites', undefined, { description: 'Saved test suites.' }),
            req('Runs', 'List runs', 'GET', '/api/runs', undefined, { description: 'Recent automation runs.' }),
            req('Runs', 'Start run', 'POST', '/api/runs', occJson({
                suiteId: '{{suiteId}}',
                runMode: 'FULL',
                environment: 'UAT',
                locale: 'en'
            }), { description: 'Replace suiteId with a real suite from List suites. Environment enum is DEV or UAT.' }),
            req('Commerce', 'OCC targets', 'GET', '/api/commerce/targets', undefined, { description: 'local / uat / sit host map used by Place Order and OCC.' }),
            req('System', 'Environments', 'GET', '/api/system/environments', undefined)
        ]
    },
    {
        id: 'shared-occ',
        name: 'OCC / iShop',
        description: 'Shopper journey through the hub: guest token → search → PDP → cart → flight/delivery → validate → CR/SkyTrax → preparePayment / zero placeOrder / 2C2P callback. Session vars fill from Commerce login.',
        base_url: '',
        environment_id: 'occ',
        kind: 'occ',
        requests: [
            req('1. Token', 'ISC token', 'POST', '/api/commerce/token', occJson({ env: '{{env}}', channel: 'isc', lang: 'en' }), {
                description: 'Guest/app token for iShop (ISC). Send stores {{token}} for Search and later calls.'
            }),
            req('1. Token', 'WeChat token', 'POST', '/api/commerce/token', occJson({ env: '{{env}}', channel: 'wechat', lang: 'zh' }), {
                description: 'Guest/app token for WeChat Mini. Send replaces {{token}} for later requests.'
            }),
            req('2. Search', 'Search products', 'POST', '/api/commerce/search', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                query: '{{search_query}}',
                currentPage: 0,
                pageSize: 20,
                fields: '{{fields}}'
            })),
            req('3. PDP', 'Product by code', 'POST', '/api/commerce/products', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                productCode: '{{productCode}}',
                fields: '{{fields}}'
            }), { description: 'PDP. Set productCode to an MP / variant code.' }),
            req('4. Cart', 'Create cart', 'POST', '/api/commerce/carts', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}'
            })),
            req('4. Cart', 'Get cart', 'POST', '/api/commerce/carts/get', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                cartId: '{{cartId}}',
                fields: '{{fields}}'
            })),
            req('4. Cart', 'Add offer', 'POST', '/api/commerce/carts/entries', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                cartId: '{{cartId}}',
                productCode: '{{productCode}}',
                quantity: 1,
                checkoutType: '{{checkoutType}}'
            })),
            req('4. Cart', 'Apply voucher', 'POST', '/api/commerce/carts/vouchers', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                cartId: '{{cartId}}',
                voucherId: '{{voucherId}}'
            })),
            req('5. Flight & delivery', 'Find flight', 'POST', '/api/commerce/flights/search', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                flightType: 'ARRIVAL',
                flightNumber: '{{_flightNumber}}',
                formattedDate: '{{_flightDate}}'
            })),
            req('5. Flight & delivery', 'Save flight', 'POST', '/api/commerce/flights/save', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                cartId: '{{cartId}}',
                flightType: 'ARRIVAL',
                flightNumber: '{{_flightNumber}}',
                scheduledTime: '{{_scheduledDate}}'
            })),
            req('5. Flight & delivery', 'Delivery options', 'POST', '/api/commerce/carts/delivery', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                cartId: '{{cartId}}'
            })),
            req('6. Validate', 'Validate cart', 'POST', '/api/commerce/carts/validate', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                cartId: '{{cartId}}'
            })),
            req('7. CR & SkyTrax', 'CR details', 'POST', '/api/commerce/carts/rewards', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                cartId: '{{cartId}}'
            }), { description: 'Changi Reward balance + cart earn (crPoints).' }),
            req('7. CR & SkyTrax', 'Apply CR points', 'POST', '/api/commerce/carts/rewards/cr', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                cartId: '{{cartId}}',
                redemptionValue: 1
            })),
            req('7. CR & SkyTrax', 'Reset CR points', 'POST', '/api/commerce/carts/rewards/cr/reset', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                cartId: '{{cartId}}'
            })),
            req('7. CR & SkyTrax', 'Apply SkyTrax', 'POST', '/api/commerce/carts/rewards/evs', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                cartId: '{{cartId}}'
            })),
            req('7. CR & SkyTrax', 'Redeem SkyTrax voucher', 'POST', '/api/commerce/carts/rewards/evs/redeem', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                cartId: '{{cartId}}'
            }), { description: 'Call before preparePayment / zero placeOrder if SkyTrax is applied.' }),
            req('8. Payment', 'Prepare payment (2C2P)', 'POST', '/api/commerce/payment/prepare', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                cartId: '{{cartId}}',
                paymentType: 'CREDIT_CARD'
            }), { description: 'Builds 2C2P payload from OCC cart. Do not send PAN.' }),
            req('8. Payment', 'Place order (zero payable)', 'POST', '/api/commerce/orders/place', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                cartId: '{{cartId}}'
            }), { description: 'OCC OrdersController.placeOrder when amount payable is 0. Not 2C2P backEndPlaceOrder.' }),
            req('8. Payment', '2C2P callback (frontEndValidate)', 'POST', '/api/commerce/orders/validate', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                cartId: '{{cartId}}',
                paymentResponse: '{{_paymentResponse}}'
            }), { description: 'Paste the 2C2P payment response. Not a fake bank.' }),
            req('8. Payment', '2C2P message relay', 'POST', '/api/commerce/payment/relay', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                cartId: '{{cartId}}'
            })),
            req('9. Orders', 'List active orders', 'POST', '/api/commerce/active-orders', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                fields: '{{fields}}'
            })),
            req('9. Orders', 'List orders', 'POST', '/api/commerce/orders', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                fields: '{{fields}}'
            })),
            req('9. Orders', 'Order detail', 'POST', '/api/commerce/orders/detail', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                orderCode: '{{orderCode}}',
                fields: '{{fields}}'
            })),
            req('9. Orders', 'Cancel order (OCC)', 'POST', '/api/commerce/orders/cancel', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                orderCode: '{{orderCode}}',
                reason: 'CUSTOMER_REQUEST'
            }))
        ]
    },
    {
        id: 'shared-fluent',
        name: 'Fluent / middleware',
        description: 'Hybris middleware OCC used by WMS / Fluent. Create Mirakl uses trusted-client auth (cag_trusted_client), not shopper CIAM — works with or without login. Cancel and revise need the full entity envelope.',
        base_url: '',
        environment_id: 'occ',
        kind: 'occ',
        requests: [
            req('Orders', 'Create Mirakl / TREX order', 'POST', '/api/commerce/orders/middleware/createmirakl', occJson({
                env: '{{env}}',
                payload: {
                    entityId: '{{fluentEntityId}}',
                    rootEntityRef: '{{consignmentCode}}'
                }
            }), { description: 'Trusted-client OCC (cag_trusted_client client_credentials), not the shopper CIAM token. Works with or without login. entityId = Fluent fulfilment id. rootEntityRef = consignment code. Pushes the order to TREX (Mirakl).' }),
            req('Orders', 'Middleware cancel', 'POST', '/api/commerce/orders/middleware/cancel', occJson({
                env: '{{env}}',
                payload: {
                    id: '{{consignmentCode}}',
                    name: 'ORDER_CANCELLED',
                    accountId: 'CAGPROD',
                    retailerId: '1',
                    entityId: '{{consignmentCode}}',
                    entityRef: '{{consignmentCode}}',
                    entityType: 'ORDER',
                    entitySubtype: 'CC',
                    entityStatus: 'ORDER_READY_TO_SHIP',
                    type: 'NORMAL',
                    attributes: {
                        cancelReason: 'CUSTOMER_REQUEST',
                        cancelComment: 'QA cancel from API Collections'
                    },
                    meta: { simulation: false, models: [] },
                    trailLogs: [],
                    errorLogs: [],
                    rootEntityId: '{{consignmentCode}}',
                    rootEntityType: 'ORDER',
                    rootEntityRef: '{{consignmentCode}}'
                }
            }), { description: 'Same envelope as Commerce Operations cancel. Copy from Order Inspector if status/entityId differ.' }),
            req('Orders', 'Middleware revise', 'POST', '/api/commerce/orders/middleware/revise', occJson({
                env: '{{env}}',
                payload: {
                    id: '{{consignmentCode}}',
                    name: 'ORDER_REVISION',
                    accountId: 'CAGPROD',
                    retailerId: '1',
                    entityId: '{{consignmentCode}}',
                    entityRef: '{{consignmentCode}}',
                    entityType: 'ORDER',
                    entitySubtype: 'CC',
                    entityStatus: 'ORDER_READY_TO_SHIP',
                    type: 'NORMAL',
                    attributes: {
                        REVISED_ITEMS: [{ item_ref: '{{productCode}}', quantity: 1, revisionReason: 'CUSTOMER_REQUEST', comment: 'QA revise' }],
                        revisedItems: [{ item_ref: '{{productCode}}', quantity: 1, revisionReason: 'CUSTOMER_REQUEST', comment: 'QA revise' }],
                        cancelReason: 'CUSTOMER_REQUEST',
                        cancelComment: 'QA revise from API Collections'
                    },
                    meta: { simulation: false, models: [] },
                    trailLogs: [],
                    errorLogs: [],
                    rootEntityId: '{{consignmentCode}}',
                    rootEntityType: 'ORDER',
                    rootEntityRef: '{{consignmentCode}}'
                }
            }))
        ]
    },
    {
        id: 'shared-trex',
        name: 'TREX / Mirakl',
        description: 'Marketplace (Mirakl). Hub create-order is on Fluent collection. Native TREX needs the UAT host + API key — paste them below, then Send. UI never shows MIRAKL; this is the operator API.',
        base_url: 'https://YOUR-TREX-HOST',
        environment_id: 'trex',
        kind: 'proxy',
        requests: [
            req('Orders', 'List orders', 'GET', '/api/orders?max=10', undefined, {
                headers: { Authorization: '{{trexApiKey}}', Accept: 'application/json' },
                description: 'Mirakl OR11. Replace YOUR-TREX-HOST and {{trexApiKey}}.'
            }),
            req('Orders', 'Get order', 'GET', '/api/orders/{{trexOrderId}}', undefined, {
                headers: { Authorization: '{{trexApiKey}}', Accept: 'application/json' },
                description: 'Mirakl OR31. trexOrderId is the marketplace order id, not Hybris S…'
            }),
            req('Orders', 'Accept order lines', 'PUT', '/api/orders/{{trexOrderId}}/accept', occJson({
                order_lines: [
                    { accepted: true, id: '{{trexOrderLineId}}' }
                ]
            }), {
                headers: { Authorization: '{{trexApiKey}}', 'Content-Type': 'application/json', Accept: 'application/json' },
                description: 'Mirakl OR21 accept. Adjust line ids from Get order.'
            }),
            req('Refunds', 'Create refund', 'PUT', '/api/orders/{{trexOrderId}}/refund', occJson({
                refunds: [
                    {
                        amount: 1.0,
                        order_line_id: '{{trexOrderLineId}}',
                        quantity: 1,
                        reason_code: '15',
                        shipping_amount: 0
                    }
                ]
            }), {
                headers: { Authorization: '{{trexApiKey}}', 'Content-Type': 'application/json', Accept: 'application/json' },
                description: 'Mirakl OR28. Hybris maps this return source to TREX (never display MIRAKL).'
            }),
            req('Messages', 'List reasons', 'GET', '/api/reasons', undefined, {
                headers: { Authorization: '{{trexApiKey}}', Accept: 'application/json' },
                description: 'Refund / cancel reason codes for the shop.'
            })
        ]
    },
    {
        id: 'shared-atlas',
        name: 'Atlas',
        description: 'Third-party Atlas. Host is not in this repo — paste the UAT base URL. Send goes through the hub proxy (no browser CORS). Replace paths if Atlas OpenAPI differs.',
        base_url: 'https://YOUR-ATLAS-HOST',
        environment_id: 'atlas',
        kind: 'proxy',
        requests: [
            req('System', 'Health', 'GET', '/health', undefined, {
                headers: { Accept: 'application/json' },
                description: 'Connectivity check. Change path if Atlas uses /actuator/health or /api/status.'
            }),
            req('Orders', 'Get order', 'GET', '/api/v1/orders/{{orderCode}}', undefined, {
                headers: { Authorization: 'Bearer {{atlasToken}}', Accept: 'application/json' },
                description: 'Lookup Hybris order on Atlas OMS / fulfilment.'
            }),
            req('Catalog', 'Get product', 'GET', '/api/v1/products/{{productCode}}', undefined, {
                headers: { Authorization: 'Bearer {{atlasToken}}', Accept: 'application/json' }
            }),
            req('BCRS', 'Offer eligibility', 'POST', '/api/v1/bcrs/eligibility', occJson({
                customerId: '{{userId}}',
                memberType: 'Gold',
                productCodes: ['{{productCode}}'],
                channel: '{{channel}}'
            }), {
                headers: { Authorization: 'Bearer {{atlasToken}}', 'Content-Type': 'application/json', Accept: 'application/json' },
                description: 'BCRS category / offer check if Atlas is the eligibility source. Drop this if Atlas is OMS-only.'
            })
        ]
    },
    {
        id: 'shared-ciam',
        name: 'CIAM',
        description: 'Direct UAT CIAM OIDC (same token URL as hub commerce.ciamTokenUrl). Do not hang the browser on /ciam/token via Hybris — this hits CIAM itself.',
        base_url: 'https://uat-auth1.changiairport.com',
        environment_id: 'ciam',
        kind: 'proxy',
        requests: [
            req('OIDC', 'Token (client credentials)', 'POST', '/oidc/op/v1.0/4_083EHoJrHrapb5XyILE8Gg/token',
                'grant_type=client_credentials&client_id={{ciamClientId}}&client_secret={{ciamClientSecret}}',
                {
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
                    description: 'Uses hub commerce CIAM client id if you leave {{ciamClientId}} as the default. Paste client secret locally — it is not stored in git.'
                }),
            req('OIDC', 'Userinfo', 'GET', '/oidc/op/v1.0/4_083EHoJrHrapb5XyILE8Gg/userinfo', undefined, {
                headers: { Authorization: 'Bearer {{ciamAccessToken}}', Accept: 'application/json' },
                description: 'Needs an access token from a real shopper login (Place Order CIAM), not client credentials.'
            })
        ]
    },
    {
        id: 'shared-2c2p',
        name: '2C2P / payment',
        description: 'Payment prepare + messageRelay through the hub (no bank APIs). Use after a cart is ready on the current session.',
        base_url: '',
        environment_id: 'occ',
        kind: 'occ',
        requests: [
            req('Payment', 'Prepare payment', 'POST', '/api/commerce/payment/prepare', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                cartId: '{{cartId}}',
                paymentType: 'CREDIT_CARD'
            }), { description: 'Builds 2C2P payload from OCC cart. Do not call issuer / bank endpoints from here.' }),
            req('Payment', 'Message relay', 'POST', '/api/commerce/payment/relay', occJson({
                env: '{{env}}',
                token: '{{token}}',
                channel: '{{channel}}',
                lang: '{{lang}}',
                userId: '{{userId}}',
                cartId: '{{cartId}}'
            }), { description: 'Hub commerce.messageRelayUrl (Lambda). Same path Place Order uses after 2C2P/Atome.' })
        ]
    }
];

export function mergeSharedApiCollections(existing: ApiCollection[]): ApiCollection[] {
    const version = localStorage.getItem(SHARED_API_SEED_KEY);
    if (version === SHARED_API_SEED_VERSION) {
        return existing;
    }
    const custom = existing.filter(col => !col.id.startsWith('shared-') && !SHARED_API_MOCK_IDS.has(col.id));
    const merged = [...sharedApiCollections, ...custom];
    localStorage.setItem('b44_apiCollections', JSON.stringify(merged));
    localStorage.setItem(SHARED_API_SEED_KEY, SHARED_API_SEED_VERSION);
    return merged;
}

export function resetSharedApiCollections(existing: ApiCollection[]): ApiCollection[] {
    const custom = existing.filter(col => !col.id.startsWith('shared-') && !SHARED_API_MOCK_IDS.has(col.id));
    const merged = [...sharedApiCollections, ...custom];
    localStorage.setItem('b44_apiCollections', JSON.stringify(merged));
    localStorage.setItem(SHARED_API_SEED_KEY, SHARED_API_SEED_VERSION);
    return merged;
}
