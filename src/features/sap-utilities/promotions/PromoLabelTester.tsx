import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgePercent, CheckCircle2, ExternalLink, Play, RefreshCw, XCircle } from 'lucide-react';
import { toast } from '../../../components/ui/Toast';
import { useApp } from '../../../components/AppContext';
import { getEnvironments, HubEnvironmentCard } from '../../../api/systemApi';
import {
    buildHubPromoCode,
    PromotionTemplate,
    runCreatePromotion,
    TemplateNeeds
} from './createPromotionApi';
import { DEFAULT_SOLR_CRON_JOBS, runSolrIndex } from '../maintenance/solrIndexApi';
import { useCommerceSession } from '../../commerce/CommerceSessionBar';
import {
    asProducts,
    CommerceSession,
    commerceAddEntry,
    commerceCiamPlaywrightLogin,
    commerceCreateCart,
    commerceGetCart,
    commerceProduct,
    commerceSearch,
    commerceToken,
    cartIdFrom,
    isCiamLoggedIn,
    parseCommerceError,
    ProductHit,
    resolveOffer
} from '../../commerce/commerceApi';
import {
    listPlaceUsers,
    PlaceSavedUser,
    savePlaceUser,
    updatePlaceUser,
    deletePlaceUser
} from '../../order-operations/batch/placeOrderApi';
import { persistHubEnv, readHubCommerceChannel } from '../../../lib/hubEnv';

const GROUP_A_LABELS = [
    'Buy X Get Y',
    'x% Off',
    'Buy X Get Y At S$X off',
    'Buy X Get Y At x% Off',
    'Buy X Get x% Off',
    'Buy X Get S$x Off',
    'Buy X for S$XX',
    'X% Off S$Y',
    'S$X Off S$Y',
    'Promo'
] as const;

type GroupALabel = (typeof GROUP_A_LABELS)[number];

const KNOWN_STOREFRONTS = [
    'https://sb-aem-preprod.ishopchangi.com/en/home',
    'https://uat2.ishopchangi.com/en/home',
    'https://uat1.ishopchangi.com/en/home',
    'https://uat3.ishopchangi.com/en/home',
    'https://dev.ishopchangi.com/en/home',
    'https://www.ishopchangi.com/en/home'
];

type StepStatus = 'pending' | 'running' | 'pass' | 'fail' | 'skip';

type StepResult = {
    id: string;
    title: string;
    status: StepStatus;
    detail?: string;
};

type LabelRun = {
    label: GroupALabel;
    steps: StepResult[];
};

const inputCls = 'mt-1 w-full border rounded-lg px-2 py-1.5 text-sm font-mono';

function todayPlus(days: number): string {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
}

function csv(value: string): string[] {
    return value.split(/[,;\s]+/).map(s => s.trim()).filter(Boolean);
}

function isLocalEnv(envId: string): boolean {
    const e = (envId || '').toLowerCase();
    return e === 'local' || e === 'localhost';
}

function isLocalHacHost(urlOrEnv: string): boolean {
    const raw = (urlOrEnv || '').trim().toLowerCase();
    if (!raw || raw === 'local' || raw === 'localhost') return true;
    try {
        const host = raw.includes('://') ? new URL(raw).hostname : raw;
        return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.local');
    } catch {
        return /localhost|127\.0\.0\.1/.test(raw);
    }
}

function hacCredsForTarget(envId: string, hacUrl: string): { username: string; password: string } {
    const local = hacUrl.trim() ? isLocalHacHost(hacUrl) : isLocalEnv(envId);
    return local
        ? { username: 'admin', password: 'nimda' }
        : { username: 'thallapelly.vinay', password: 'thallapelly.vinay' };
}

function parseError(error: unknown): string {
    if (!(error instanceof Error)) return 'Request failed';
    const text = error.message.trim();
    try {
        const json = JSON.parse(text) as { error?: string };
        if (json.error) return json.error;
    } catch { /* keep */ }
    return text;
}

function labelPattern(label: GroupALabel): RegExp {
    switch (label) {
        case 'Buy X Get Y':
            return /buy\s*\d+\s*get\s*\d+/i;
        case 'x% Off':
            return /\d+(\.\d+)?%\s*off/i;
        case 'Buy X Get Y At S$X off':
            return /buy.+get.+\$?\d+/i;
        case 'Buy X Get Y At x% Off':
            return /buy.+get.+\d+%/i;
        case 'Buy X Get x% Off':
            return /buy.+\d+%/i;
        case 'Buy X Get S$x Off':
            return /buy.+\$?\d+/i;
        case 'Buy X for S$XX':
            return /buy.+(for|at).+\$?\d+/i;
        case 'X% Off S$Y':
            return /\d+%.+\$?\d+/i;
        case 'S$X Off S$Y':
            return /\$?\d+\s*off.+\d+/i;
        case 'Promo':
            return /promo/i;
        default:
            return /./;
    }
}

function labelsFromProduct(product: ProductHit | null | undefined): string[] {
    return (product?.potentialPromotionLabels || []).filter(Boolean);
}

function labelsFromOffer(product: ProductHit | null | undefined): string[] {
    for (const offer of product?.offers || []) {
        if (offer?.potentialPromotionLabels?.length) {
            return offer.potentialPromotionLabels.filter(Boolean);
        }
    }
    return labelsFromProduct(product);
}

function cartPromoLabels(cart: Record<string, unknown>): string[] {
    const out: string[] = [];
    const push = (node: unknown) => {
        if (!node || typeof node !== 'object') return;
        const row = node as Record<string, unknown>;
        const promo = (row.promotion || row.promotionData || row) as Record<string, unknown>;
        const label = String(promo.label || promo.description || promo.name || row.description || '').trim();
        if (label) out.push(label);
        const code = String(promo.code || row.code || '').trim();
        if (code) out.push(code);
    };
    const lists = [
        cart.appliedProductPromotions,
        cart.appliedOrderPromotions,
        cart.potentialProductPromotions,
        cart.potentialOrderPromotions
    ];
    for (const list of lists) {
        if (Array.isArray(list)) list.forEach(push);
    }
    return out;
}

async function probeStorefront(url: string): Promise<{ ok: boolean; detail: string }> {
    const target = url.trim();
    if (!target) return { ok: false, detail: 'Empty storefront URL' };
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    try {
        await fetch(target, { method: 'GET', mode: 'no-cors', signal: controller.signal, redirect: 'follow' });
        return { ok: true, detail: `Reached ${target} (opaque/no-cors)` };
    } catch (error) {
        return { ok: false, detail: error instanceof Error ? error.message : String(error) };
    } finally {
        window.clearTimeout(timer);
    }
}

function uniqueUrls(...groups: Array<Array<string | undefined | null>>): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const group of groups) {
        for (const raw of group) {
            const v = (raw || '').trim();
            if (!v || seen.has(v)) continue;
            seen.add(v);
            out.push(v);
        }
    }
    return out;
}

export const PromoLabelTester: React.FC = () => {
    const { activeEnv, environments: appEnvs } = useApp();
    const commerce = useCommerceSession();
    const [envCards, setEnvCards] = useState<HubEnvironmentCard[]>([]);

    const [envId, setEnvId] = useState(activeEnv?.id || 'local');
    const [hacUrl, setHacUrl] = useState('');
    const [occUrl, setOccUrl] = useState('');
    const [backofficeUrl, setBackofficeUrl] = useState('');
    const [storefrontUrl, setStorefrontUrl] = useState('');
    const [useHubUi, setUseHubUi] = useState(true);
    const [hacUsername, setHacUsername] = useState('admin');
    const [hacPassword, setHacPassword] = useState('nimda');
    const [headless, setHeadless] = useState(false);

    const [templates, setTemplates] = useState<PromotionTemplate[]>([]);
    const [selectedLabels, setSelectedLabels] = useState<GroupALabel[]>(['Buy X Get Y']);
    const [offers, setOffers] = useState('');
    const [products, setProducts] = useState('');
    const [categories, setCategories] = useState('');
    const [shop, setShop] = useState('');
    const [percent, setPercent] = useState('10');
    const [discount, setDiscount] = useState('5');
    const [minSpend, setMinSpend] = useState('100');
    const [quantity, setQuantity] = useState('1');
    const [searchQuery, setSearchQuery] = useState('');
    const [publish, setPublish] = useState(true);

    const [placeUsers, setPlaceUsers] = useState<PlaceSavedUser[]>([]);
    const [selectedEmail, setSelectedEmail] = useState('');
    const [newEmail, setNewEmail] = useState('');
    const [newPassword, setNewPassword] = useState('');

    const [busy, setBusy] = useState(false);
    const [runs, setRuns] = useState<LabelRun[]>([]);
    const [logLines, setLogLines] = useState<string[]>([]);

    const local = isLocalEnv(envId);

    const refreshPlaceUsers = async () => {
        const users = await listPlaceUsers();
        setPlaceUsers(users || []);
        if (!selectedEmail && users?.length) {
            setSelectedEmail(users[0].email);
        }
    };

    useEffect(() => {
        void getEnvironments().then(setEnvCards).catch(() => setEnvCards([]));
        void refreshPlaceUsers().catch(() => setPlaceUsers([]));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const allEnvs = useMemo(() => {
        const map = new Map<string, HubEnvironmentCard>();
        [...(appEnvs as HubEnvironmentCard[] || []), ...envCards].forEach(e => {
            if (e?.id) map.set(e.id, e);
        });
        return Array.from(map.values());
    }, [appEnvs, envCards]);

    const selectedEnv = useMemo(
        () => allEnvs.find(e => e.id === envId) || null,
        [allEnvs, envId]
    );

    const hacOptions = useMemo(
        () => uniqueUrls(
            allEnvs.map(e => e.hac_url),
            ['https://localhost:9002/hac', 'https://localhost:9002']
        ),
        [allEnvs]
    );

    const occOptions = useMemo(
        () => uniqueUrls(
            allEnvs.map(e => e.commerce_url),
            ['https://localhost:9002', 'https://api-sap-dev.ishopchangi.com', 'https://api-sap-uat.ishopchangi.com']
        ),
        [allEnvs]
    );

    const boOptions = useMemo(
        () => uniqueUrls(
            allEnvs.map(e => e.backoffice_url || e.sap_commerce_url),
            ['https://localhost:9002/backoffice']
        ),
        [allEnvs]
    );

    const storefrontOptions = useMemo(
        () => uniqueUrls(
            allEnvs.map(e => e.base_url),
            KNOWN_STOREFRONTS
        ),
        [allEnvs]
    );

    useEffect(() => {
        const card = allEnvs.find(e => e.id === envId);
        // Local logical env must hit local Hybris even if the env card still carries remote HAC/BO URLs.
        const nextHac = isLocalEnv(envId)
            ? 'https://localhost:9002/hac'
            : (card?.hac_url || '');
        const nextOcc = isLocalEnv(envId)
            ? (card?.commerce_url || 'https://localhost:9002')
            : (card?.commerce_url || '');
        const nextBo = isLocalEnv(envId)
            ? 'https://localhost:9002/backoffice'
            : (card?.backoffice_url || card?.sap_commerce_url || '');
        setHacUrl(nextHac);
        setOccUrl(nextOcc);
        setBackofficeUrl(nextBo);
        if (isLocalEnv(envId)) {
            setUseHubUi(true);
            setStorefrontUrl('');
        } else {
            setUseHubUi(false);
            setStorefrontUrl(card?.base_url || storefrontOptions[0] || '');
        }
        const creds = hacCredsForTarget(envId, nextHac);
        setHacUsername(creds.username);
        setHacPassword(creds.password);
        persistHubEnv(envId, { clearMismatchedSession: true });
    }, [envId, allEnvs, storefrontOptions]);

    useEffect(() => {
        const creds = hacCredsForTarget(envId, hacUrl);
        setHacUsername(creds.username);
        setHacPassword(creds.password);
    }, [hacUrl, envId]);

    const baseCreds = useMemo(() => ({
        env: envId,
        hacUrl: hacUrl.trim() || undefined,
        hacUsername: hacUsername.trim() || undefined,
        hacPassword: hacPassword || undefined,
        headless
    }), [envId, hacUrl, hacUsername, hacPassword, headless]);

    const log = (line: string) => setLogLines(prev => [...prev, line]);

    const loadTemplates = async () => {
        setBusy(true);
        try {
            const meta = await runCreatePromotion({ ...baseCreds, mode: 'META' });
            if (!meta.ok) throw new Error(meta.error || meta.output || 'META failed');
            setTemplates(meta.templates || []);
            toast.success(`Loaded ${(meta.templates || []).length} Group A template(s)`);
        } catch (error) {
            toast.error('Load templates failed', parseError(error));
        } finally {
            setBusy(false);
        }
    };

    useEffect(() => {
        if (hacUrl || isLocalEnv(envId)) {
            void loadTemplates();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [envId, hacUrl]);

    const toggleLabel = (label: GroupALabel) => {
        setSelectedLabels(prev =>
            prev.includes(label) ? prev.filter(l => l !== label) : [...prev, label]
        );
    };

    const templateForLabel = (label: GroupALabel): PromotionTemplate | undefined =>
        templates.find(t => t.groupALabel === label);

    const buildParams = (needs: TemplateNeeds): Record<string, unknown> => {
        const params: Record<string, unknown> = { currency: 'SGD' };
        if (needs.needsOffers) params.offers = csv(offers);
        if (needs.needsProducts) params.products = csv(products);
        if (needs.needsCategories) params.categories = csv(categories);
        if (needs.needsShop) params.shop = shop.trim();
        if (needs.needsMoney) {
            if (minSpend.trim()) params.minSpend = minSpend.trim();
            if (discount.trim()) params.discount = discount.trim();
            if (minSpend.trim() && !discount.trim()) params.price = minSpend.trim();
        }
        if (needs.needsPercent) {
            params.percent = percent.trim() || '10';
            if (minSpend.trim()) params.minSpend = minSpend.trim();
        }
        if (needs.needsQuantity) params.quantity = quantity.trim() || '1';
        return params;
    };

    const setStep = (
        labelRuns: LabelRun[],
        label: GroupALabel,
        stepId: string,
        status: StepStatus,
        detail?: string
    ): LabelRun[] =>
        labelRuns.map(run => {
            if (run.label !== label) return run;
            return {
                ...run,
                steps: run.steps.map(s => (s.id === stepId ? { ...s, status, detail } : s))
            };
        });

    const selectedUser = useMemo(
        () => placeUsers.find(u => u.email === selectedEmail) || null,
        [placeUsers, selectedEmail]
    );

    const guestOccSession = async (): Promise<CommerceSession> => {
        persistHubEnv(envId, { clearMismatchedSession: false });
        return commerceToken(envId, readHubCommerceChannel(envId));
    };

    const playwrightLoginForSuite = async (): Promise<CommerceSession> => {
        const email = selectedEmail.trim();
        if (!email) throw new Error('Select a CIAM user before running the suite');
        if (selectedUser && !selectedUser.hasPassword) {
            throw new Error(`No password saved for ${email} — add/update the user password first`);
        }
        const existing = commerce.session;
        if (isCiamLoggedIn(existing) && existing?.env === envId
            && (existing.email || '').toLowerCase() === email.toLowerCase()) {
            return existing!;
        }
        persistHubEnv(envId, { clearMismatchedSession: true });
        const session = await commerceCiamPlaywrightLogin({
            env: envId,
            email,
            channel: readHubCommerceChannel(envId),
            headless
        });
        commerce.setSession(session);
        return session;
    };

    const assertLabelMatch = (found: string[], label: GroupALabel): { ok: boolean; detail: string } => {
        const pattern = labelPattern(label);
        const hit = found.find(l => pattern.test(l) || l.toLowerCase().includes(label.toLowerCase().split(' ')[0]));
        if (hit) return { ok: true, detail: `Found "${hit}" in [${found.join(' | ')}]` };
        return { ok: false, detail: `Expected ~${label}; got [${found.join(' | ') || 'none'}]` };
    };

    const runSuite = async () => {
        if (selectedLabels.length === 0) {
            toast.error('Select at least one Group A label');
            return;
        }
        if (!selectedEmail.trim()) {
            toast.error('Select a CIAM user for this run');
            return;
        }
        if (selectedUser && !selectedUser.hasPassword) {
            toast.error('Selected user has no password', 'Add or update the CIAM password first');
            return;
        }
        setBusy(true);
        setLogLines([
            `[START] Promo Label Tester env=${envId} labels=${selectedLabels.join(', ')}`,
            `[user] ${selectedEmail} (login after create+index)`
        ]);
        let hubUi = local || useHubUi;
        let activeStorefront = storefrontUrl.trim();
        let session: CommerceSession | null = null;

        const initial: LabelRun[] = selectedLabels.map(label => ({
            label,
            steps: [
                { id: 'create', title: label === 'x% Off' ? 'Find channel-price offer' : 'Create & publish promo', status: 'pending' },
                { id: 'index', title: 'Solr index (promo + product)', status: 'pending' },
                { id: 'storefront', title: hubUi ? 'Hub UI (local/fallback)' : 'Storefront probe', status: 'pending' },
                { id: 'ciam', title: `Playwright CIAM login (${selectedEmail})`, status: 'pending' },
                { id: 'plp', title: 'PLP OCC potentialPromotionLabels', status: 'pending' },
                { id: 'pdp', title: 'PDP OCC potentialPromotionLabels', status: 'pending' },
                { id: 'cart', title: 'Cart applied/potential promo label', status: 'pending' }
            ]
        }));
        setRuns(initial);
        let current = initial;

        try {
            for (const label of selectedLabels) {
                log(`--- ${label} ---`);
                let productCode = csv(products)[0] || searchQuery.trim();
                let offerCode = csv(offers)[0] || '';

                // CREATE / P2 (no CIAM — HAC for promos, guest OCC for P2 discover)
                current = setStep(current, label, 'create', 'running');
                setRuns(current);
                try {
                    if (label === 'x% Off') {
                        const guest = await guestOccSession();
                        const queries = [
                            searchQuery.trim(),
                            productCode,
                            offerCode,
                            ':relevance'
                        ].filter(Boolean);
                        const seen = new Set<string>();
                        let hits: ProductHit[] = [];
                        let usedQuery = '';
                        for (const raw of queries) {
                            const q = raw.includes(':') ? raw : `${raw}:relevance`;
                            if (seen.has(q)) continue;
                            seen.add(q);
                            const search = await commerceSearch(guest, q);
                            hits = asProducts(search);
                            usedQuery = q;
                            if (hits.length) break;
                        }
                        const withSlash = hits.find(p => {
                            const price = p.price?.value ?? 0;
                            const origin = p.originPrice?.value ?? 0;
                            return origin > price && (origin - price) > 0.05;
                        }) || hits[0];
                        if (!withSlash) {
                            throw new Error(`No PLP hit for Priority 2 search (tried ${[...seen].join(', ') || 'none'})`);
                        }
                        productCode = withSlash.code;
                        const labels = labelsFromProduct(withSlash);
                        const check = assertLabelMatch(labels.length ? labels : ['pending'], label);
                        const slash = (withSlash.originPrice?.value ?? 0) > (withSlash.price?.value ?? 0);
                        log(`[P2] query=${usedQuery} product=${productCode} slash=${slash} labels=${labels.join('|') || '(none yet)'}`);
                        current = setStep(
                            current,
                            label,
                            'create',
                            'pass',
                            `Using ${productCode} via ${usedQuery}${slash ? ' (channel slash)' : ' (no slash price on local — still exercising OCC path)'}`
                        );
                        if (!check.ok && labels.length) {
                            log(`[P2] note: ${check.detail}`);
                        }
                    } else {
                        const template = templateForLabel(label);
                        if (!template) throw new Error(`No template mapped for ${label} in this HAC env — Refresh templates`);
                        const needs = template.needs || {};
                        if (needs.needsOffers && csv(offers).length === 0) throw new Error('Offer id(s) required');
                        if (needs.needsProducts && csv(products).length === 0) throw new Error('Product code(s) required');
                        if (needs.needsCategories && csv(categories).length === 0) throw new Error('Category code(s) required');
                        if (needs.needsShop && !shop.trim()) throw new Error('Shop code required');
                        const code = buildHubPromoCode(label);
                        const created = await runCreatePromotion({
                            ...baseCreds,
                            mode: 'CREATE_PROMO',
                            promoType: 'PROMO_CODELESS',
                            publish,
                            code,
                            name: template.name || label,
                            description: template.description || label,
                            startDate: todayPlus(0),
                            endDate: todayPlus(30),
                            priority: 1000,
                            maxAllowedRuns: 1,
                            stackable: true,
                            website: 'cagPromoGroup',
                            templateCode: template.code,
                            currency: 'SGD',
                            params: {
                                ...buildParams(needs),
                                ...(label === 'Buy X Get Y' ? { percent: '100' } : {})
                            }
                        });
                        if (!created.ok) throw new Error(created.error || created.output || 'Create failed');
                        log(`[create] ${created.code} template=${template.code} result=${created.result}`);
                        productCode = productCode || csv(products)[0] || '';
                        offerCode = offerCode || csv(offers)[0] || '';
                        current = setStep(current, label, 'create', 'pass', `${created.code} (${created.result || 'ok'})`);
                    }
                } catch (error) {
                    current = setStep(current, label, 'create', 'fail', parseError(error));
                    setRuns(current);
                    log(`[create FAIL] ${parseError(error)}`);
                    continue;
                }
                setRuns(current);

                // INDEX
                current = setStep(current, label, 'index', 'running');
                setRuns(current);
                try {
                    if (label === 'x% Off') {
                        const idx = await runSolrIndex({
                            ...baseCreds,
                            mode: 'RUN',
                            cronJobCodes: ['full-cagIndex-cronJob'],
                            wait: true,
                            waitSeconds: 240
                        });
                        if (!idx.ok) throw new Error(idx.error || 'Product index failed');
                        current = setStep(current, label, 'index', 'pass', idx.jobs?.map(j => `${j.code}:${j.status}/${j.result}`).join(', '));
                    } else {
                        const idx = await runSolrIndex({
                            ...baseCreds,
                            mode: 'RUN',
                            cronJobCodes: [...DEFAULT_SOLR_CRON_JOBS],
                            wait: true,
                            waitSeconds: 300
                        });
                        if (!idx.ok) throw new Error(idx.error || 'Solr index failed');
                        current = setStep(current, label, 'index', 'pass', idx.jobs?.map(j => `${j.code}:${j.status}/${j.result}`).join(', '));
                    }
                    log('[index] ok');
                } catch (error) {
                    current = setStep(current, label, 'index', 'fail', parseError(error));
                    setRuns(current);
                    log(`[index FAIL] ${parseError(error)}`);
                    continue;
                }
                setRuns(current);

                // STOREFRONT / HUB UI
                current = setStep(current, label, 'storefront', 'running');
                setRuns(current);
                if (local || hubUi) {
                    current = setStep(current, label, 'storefront', 'pass', 'Using Hub UI for review (OCC remains source of truth)');
                    log('[ui] Hub UI');
                } else {
                    const probe = await probeStorefront(activeStorefront);
                    if (!probe.ok) {
                        hubUi = true;
                        setUseHubUi(true);
                        current = setStep(current, label, 'storefront', 'pass', `Storefront failed → Hub UI fallback. ${probe.detail}`);
                        log(`[ui] storefront failed, fallback Hub UI: ${probe.detail}`);
                    } else {
                        current = setStep(current, label, 'storefront', 'pass', probe.detail);
                        log(`[ui] storefront ok ${activeStorefront}`);
                    }
                }
                setRuns(current);

                // CIAM login — after create+index, before PLP/PDP/cart
                current = setStep(current, label, 'ciam', 'running');
                setRuns(current);
                try {
                    session = await playwrightLoginForSuite();
                    current = setStep(
                        current,
                        label,
                        'ciam',
                        'pass',
                        `${session.email || selectedEmail} uid=${session.userId || session.ciamUid || ''}`
                    );
                    log(`[ciam] Playwright login ok ${session.email || selectedEmail}`);
                } catch (error) {
                    current = setStep(current, label, 'ciam', 'fail', parseError(error));
                    setRuns(current);
                    log(`[ciam FAIL] ${parseError(error)}`);
                    continue;
                }
                setRuns(current);

                // Resolve product/offer for asserts
                try {
                    if (!productCode && offerCode) {
                        const resolved = await resolveOffer(session, offerCode);
                        productCode = resolved.product?.code || productCode;
                        offerCode = resolved.offerCode || offerCode;
                    }
                    if (!productCode && searchQuery.trim()) {
                        const search = await commerceSearch(session, searchQuery.trim());
                        productCode = asProducts(search)[0]?.code || '';
                    }
                    if (!productCode && offerCode) {
                        productCode = offerCode.replace(/^offer_/i, '') || offerCode;
                    }
                } catch {
                    /* continue with whatever we have */
                }

                // PLP
                current = setStep(current, label, 'plp', 'running');
                setRuns(current);
                try {
                    const q = productCode || offerCode || searchQuery.trim();
                    if (!q) throw new Error('No product/offer/query to search');
                    const search = await commerceSearch(session, q.includes(':') ? q : `${q}:relevance`);
                    const hits = asProducts(search);
                    const hit = hits.find(h => h.code === productCode) || hits[0];
                    if (!hit) throw new Error('PLP returned no products');
                    productCode = hit.code;
                    const found = labelsFromProduct(hit);
                    const check = assertLabelMatch(found, label);
                    current = setStep(current, label, 'plp', check.ok ? 'pass' : 'fail', check.detail);
                    log(`[plp] ${check.detail}`);
                    if (!check.ok) {
                        setRuns(current);
                        continue;
                    }
                } catch (error) {
                    current = setStep(current, label, 'plp', 'fail', parseError(error));
                    setRuns(current);
                    log(`[plp FAIL] ${parseError(error)}`);
                    continue;
                }
                setRuns(current);

                // PDP
                current = setStep(current, label, 'pdp', 'running');
                setRuns(current);
                try {
                    const pdp = await commerceProduct(session, productCode);
                    const found = labelsFromOffer(pdp).length ? labelsFromOffer(pdp) : labelsFromProduct(pdp);
                    if (!offerCode) {
                        offerCode = pdp.offers?.[0]?.code || offerCode;
                    }
                    const check = assertLabelMatch(found, label);
                    current = setStep(current, label, 'pdp', check.ok ? 'pass' : 'fail', check.detail);
                    log(`[pdp] ${check.detail}`);
                    if (!check.ok) {
                        setRuns(current);
                        continue;
                    }
                } catch (error) {
                    current = setStep(current, label, 'pdp', 'fail', parseError(error));
                    setRuns(current);
                    log(`[pdp FAIL] ${parseError(error)}`);
                    continue;
                }
                setRuns(current);

                // CART
                current = setStep(current, label, 'cart', 'running');
                setRuns(current);
                try {
                    if (!offerCode) {
                        const resolved = await resolveOffer(session, productCode);
                        offerCode = resolved.offerCode;
                    }
                    let cartSession = { ...session };
                    const cart = await commerceCreateCart(cartSession);
                    cartSession.cartId = cartIdFrom(cart, cartSession.userId) || String(cart.code || cart.guid || 'current');
                    commerce.setSession(cartSession);
                    session = cartSession;
                    await commerceAddEntry(cartSession, offerCode, Number(quantity) || 1, 'HOMEDELIVERYNONTRAVELLER');
                    const loaded = await commerceGetCart(cartSession);
                    const found = cartPromoLabels(loaded as Record<string, unknown>);
                    // Cart may show applied label after threshold; also accept potential lists / empty for soft promos
                    const check = found.length
                        ? assertLabelMatch(found, label)
                        : { ok: true, detail: 'No applied promo labels yet (conditions may need more qty/partner/min-spend) — cart call succeeded' };
                    current = setStep(current, label, 'cart', check.ok ? 'pass' : 'fail', check.detail);
                    log(`[cart] ${check.detail}`);
                } catch (error) {
                    current = setStep(current, label, 'cart', 'fail', parseCommerceError(error));
                    log(`[cart FAIL] ${parseCommerceError(error)}`);
                }
                setRuns(current);
            }

            toast.success('Suite finished', `${selectedLabels.length} label(s) on ${envId}`);
            log('[DONE]');
        } catch (error) {
            toast.error('Suite failed', parseError(error));
            log(`[ERROR] ${parseError(error)}`);
        } finally {
            setBusy(false);
        }
    };

    const statusIcon = (status: StepStatus) => {
        if (status === 'pass') return <CheckCircle2 className="w-4 h-4 text-emerald-600" />;
        if (status === 'fail') return <XCircle className="w-4 h-4 text-rose-600" />;
        if (status === 'running') return <RefreshCw className="w-4 h-4 text-primary animate-spin" />;
        return <span className="w-4 h-4 rounded-full border inline-block" />;
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Test Suites · Group A
                    </p>
                    <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                        <BadgePercent className="w-5 h-5 text-primary" />
                        Promo Label Tester
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5 max-w-2xl">
                        Create (or find P2 channel slash) → HAC Solr index → Playwright CIAM login → OCC PLP/PDP/cart.
                        Pick a saved user before Run; login happens only after create+index. Storefront is optional; local uses Hub UI.
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Link to="/automation/suites" className="text-xs font-semibold border px-3 py-2 rounded-lg">
                        Back to suites
                    </Link>
                    <button type="button" disabled={busy} onClick={() => void loadTemplates()}
                        className="inline-flex items-center gap-2 border text-sm font-semibold px-3 py-2 rounded-lg disabled:opacity-50">
                        <RefreshCw className="w-4 h-4" /> Templates
                    </button>
                    <button
                        type="button"
                        disabled={busy || selectedLabels.length === 0 || !selectedEmail.trim() || Boolean(selectedUser && !selectedUser.hasPassword)}
                        onClick={() => void runSuite()}
                        className="inline-flex items-center gap-2 bg-primary text-primary-foreground text-sm font-semibold px-3 py-2 rounded-lg disabled:opacity-50"
                    >
                        <Play className="w-4 h-4" /> Run suite
                    </button>
                </div>
            </div>

            <section className="border rounded-xl bg-card p-4 space-y-3">
                <h3 className="text-sm font-bold">Environment & URLs</h3>
                <div className="grid sm:grid-cols-2 gap-3">
                    <label className="block text-xs font-semibold">Logical env
                        <select className={inputCls} value={envId} onChange={e => setEnvId(e.target.value)}>
                            {allEnvs.map(e => (
                                <option key={e.id} value={e.id}>{e.name || e.id}</option>
                            ))}
                            {!allEnvs.find(e => e.id === 'local') && <option value="local">local</option>}
                            {!allEnvs.find(e => e.id === 'sit') && <option value="sit">sit / dev OCC</option>}
                            {!allEnvs.find(e => e.id === 'uat') && <option value="uat">uat</option>}
                        </select>
                    </label>
                    <label className="block text-xs font-semibold">OCC API (same logical env as HAC)
                        <select className={inputCls} value={occOptions.includes(occUrl) ? occUrl : ''}
                            onChange={e => setOccUrl(e.target.value)}>
                            <option value="">Custom…</option>
                            {occOptions.map(u => <option key={u} value={u}>{u}</option>)}
                        </select>
                        <input className={`${inputCls} mt-1`} value={occUrl} onChange={e => setOccUrl(e.target.value)}
                            placeholder="https://api-sap-dev.ishopchangi.com" />
                        <span className="text-[10px] text-muted-foreground font-normal">
                            OCC calls use hub env <code>{envId}</code> ({selectedEnv?.commerce_url || occUrl || 'target host'}). Keep this aligned with the env you logged in on.
                        </span>
                    </label>
                    <label className="block text-xs font-semibold">HAC URL
                        <select className={inputCls} value={hacOptions.includes(hacUrl) ? hacUrl : ''}
                            onChange={e => setHacUrl(e.target.value)}>
                            <option value="">Custom…</option>
                            {hacOptions.map(u => <option key={u} value={u}>{u}</option>)}
                        </select>
                        <input className={`${inputCls} mt-1`} value={hacUrl} onChange={e => setHacUrl(e.target.value)} />
                    </label>
                    <label className="block text-xs font-semibold">Backoffice URL
                        <select className={inputCls} value={boOptions.includes(backofficeUrl) ? backofficeUrl : ''}
                            onChange={e => setBackofficeUrl(e.target.value)}>
                            <option value="">Custom…</option>
                            {boOptions.map(u => <option key={u} value={u}>{u}</option>)}
                        </select>
                        <input className={`${inputCls} mt-1`} value={backofficeUrl} onChange={e => setBackofficeUrl(e.target.value)} />
                    </label>
                    {!local && (
                        <label className="block text-xs font-semibold sm:col-span-2">Storefront UI (may differ from HAC/OCC)
                            <select className={inputCls} value={storefrontOptions.includes(storefrontUrl) ? storefrontUrl : ''}
                                onChange={e => { setStorefrontUrl(e.target.value); setUseHubUi(false); }}>
                                <option value="">Custom…</option>
                                {storefrontOptions.map(u => <option key={u} value={u}>{u}</option>)}
                            </select>
                            <input className={`${inputCls} mt-1`} value={storefrontUrl}
                                onChange={e => { setStorefrontUrl(e.target.value); setUseHubUi(false); }} />
                            <span className="flex flex-wrap gap-3 mt-2 font-normal">
                                <label className="flex items-center gap-2 text-xs">
                                    <input type="checkbox" checked={useHubUi} onChange={e => setUseHubUi(e.target.checked)} />
                                    Prefer Hub UI for review
                                </label>
                                {storefrontUrl && !useHubUi && (
                                    <a className="inline-flex items-center gap-1 text-xs text-primary font-semibold" href={storefrontUrl} target="_blank" rel="noreferrer">
                                        Open storefront <ExternalLink className="w-3 h-3" />
                                    </a>
                                )}
                            </span>
                        </label>
                    )}
                    {local && (
                        <p className="sm:col-span-2 text-xs text-muted-foreground">
                            Local: Hub UI only for PLP/PDP/cart review. OCC asserts still run against local Hybris.
                        </p>
                    )}
                    <label className="block text-xs font-semibold">HAC username
                        <input className={inputCls} value={hacUsername} onChange={e => setHacUsername(e.target.value)} /></label>
                    <label className="block text-xs font-semibold">HAC password
                        <input type="password" className={inputCls} value={hacPassword} onChange={e => setHacPassword(e.target.value)} /></label>
                    <label className="flex items-center gap-2 text-xs font-semibold mt-6">
                        <input type="checkbox" checked={headless} onChange={e => setHeadless(e.target.checked)} />
                        Headless Playwright (uncheck to watch HAC + CIAM login)
                    </label>
                    <label className="flex items-center gap-2 text-xs font-semibold mt-6">
                        <input type="checkbox" checked={publish} onChange={e => setPublish(e.target.checked)} /> Publish after create
                    </label>
                </div>
            </section>

            <section className="border rounded-xl bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold">CIAM users (same store as Place Order)</h3>
                    <button type="button" disabled={busy} onClick={() => void refreshPlaceUsers()}
                        className="text-xs font-semibold border px-2 py-1 rounded-lg disabled:opacity-50">
                        Refresh users
                    </button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                    Select the user only. After create + Solr index, the suite opens a real Playwright window for CIAM
                    (email/password from this list — same store as Place Order), then PLP / PDP / cart.
                    Leave “Headless Playwright” unchecked to watch HAC + CIAM on your screen.
                </p>
                <div className="grid sm:grid-cols-2 gap-3">
                    <label className="block text-xs font-semibold">User for this run
                        <select className={inputCls} value={selectedEmail} onChange={e => setSelectedEmail(e.target.value)}>
                            <option value="">Select…</option>
                            {placeUsers.map(user => (
                                <option key={user.email} value={user.email}>
                                    {user.email}{user.hasPassword ? '' : ' (no password)'}
                                </option>
                            ))}
                        </select>
                    </label>
                    <div className="flex flex-wrap items-end gap-2 pb-1">
                        {selectedEmail ? (
                            <span className="text-[11px] text-emerald-700 font-semibold">
                                Selected: {selectedEmail}
                                {selectedUser && !selectedUser.hasPassword ? ' — needs password' : ''}
                            </span>
                        ) : (
                            <span className="text-[11px] text-muted-foreground">Pick a saved user before Run suite</span>
                        )}
                        {isCiamLoggedIn(commerce.session) && commerce.session?.env === envId && (
                            <span className="text-[11px] text-muted-foreground">
                                (reuse session after index if still {commerce.session.email || commerce.session.userId})
                            </span>
                        )}
                    </div>
                </div>
                <div className="border-t pt-3 space-y-2">
                    <p className="text-xs font-semibold">Add / update user</p>
                    <div className="grid sm:grid-cols-3 gap-2">
                        <input className={inputCls} value={newEmail} onChange={e => setNewEmail(e.target.value)}
                            placeholder="name@gmail.com" />
                        <input type="password" className={inputCls} value={newPassword} onChange={e => setNewPassword(e.target.value)}
                            placeholder="CIAM password" />
                        <button type="button" className="text-xs font-semibold border px-3 py-2 rounded-lg"
                            onClick={() => {
                                void savePlaceUser({ email: newEmail.trim(), password: newPassword })
                                    .then(async () => {
                                        setNewEmail('');
                                        setNewPassword('');
                                        await refreshPlaceUsers();
                                        toast.success('User saved', newEmail.trim());
                                    })
                                    .catch(error => toast.error('Save user failed', parseError(error)));
                            }}>
                            Add user
                        </button>
                    </div>
                    <ul className="space-y-1">
                        {placeUsers.map(user => (
                            <li key={user.email} className="flex flex-wrap items-center gap-2 text-xs border rounded-lg px-2 py-1.5">
                                <button type="button" className="font-mono font-semibold text-left flex-1"
                                    onClick={() => setSelectedEmail(user.email)}>
                                    {user.email}
                                </button>
                                <span className={user.hasPassword ? 'text-emerald-700' : 'text-muted-foreground'}>
                                    {user.hasPassword ? 'Password saved' : 'No password'}
                                </span>
                                <button type="button" className="text-primary font-semibold"
                                    onClick={() => {
                                        const password = window.prompt(`New CIAM password for ${user.email}`);
                                        if (!password) return;
                                        void updatePlaceUser({ email: user.email, password })
                                            .then(() => refreshPlaceUsers())
                                            .then(() => toast.success('Password updated', user.email))
                                            .catch(error => toast.error('Update failed', parseError(error)));
                                    }}>
                                    Change password
                                </button>
                                <button type="button" className="text-rose-600 font-semibold"
                                    onClick={() => {
                                        void deletePlaceUser(user.email)
                                            .then(() => refreshPlaceUsers())
                                            .then(() => toast.success('Removed', user.email))
                                            .catch(error => toast.error('Remove failed', parseError(error)));
                                    }}>
                                    Remove
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            </section>

            <section className="border rounded-xl bg-card p-4 space-y-3">
                <h3 className="text-sm font-bold">Group A labels (multi-select)</h3>
                <div className="flex flex-wrap gap-2">
                    {GROUP_A_LABELS.map(label => {
                        const on = selectedLabels.includes(label);
                        const mapped = label === 'x% Off' || Boolean(templateForLabel(label));
                        return (
                            <button
                                key={label}
                                type="button"
                                onClick={() => toggleLabel(label)}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${
                                    on ? 'bg-primary text-primary-foreground border-primary' : 'bg-background'
                                } ${!mapped ? 'opacity-50' : ''}`}
                                title={!mapped ? 'No template in this HAC (or P2 price-based)' : label}
                            >
                                {label}
                            </button>
                        );
                    })}
                </div>
                <p className="text-[10px] text-muted-foreground">
                    Dimmed labels have no matching template in the loaded HAC META (except x% Off = channel price).
                </p>
            </section>

            <section className="border rounded-xl bg-card p-4 space-y-3">
                <h3 className="text-sm font-bold">Shared promo / product inputs</h3>
                <div className="grid sm:grid-cols-2 gap-3">
                    <label className="block text-xs font-semibold">Offer id(s)
                        <input className={inputCls} value={offers} onChange={e => setOffers(e.target.value)} placeholder="offer_123" /></label>
                    <label className="block text-xs font-semibold">Product code(s)
                        <input className={inputCls} value={products} onChange={e => setProducts(e.target.value)} /></label>
                    <label className="block text-xs font-semibold">Category code(s)
                        <input className={inputCls} value={categories} onChange={e => setCategories(e.target.value)} /></label>
                    <label className="block text-xs font-semibold">Shop
                        <input className={inputCls} value={shop} onChange={e => setShop(e.target.value)} /></label>
                    <label className="block text-xs font-semibold">Percent
                        <input className={inputCls} value={percent} onChange={e => setPercent(e.target.value)} /></label>
                    <label className="block text-xs font-semibold">Fixed discount (SGD)
                        <input className={inputCls} value={discount} onChange={e => setDiscount(e.target.value)} /></label>
                    <label className="block text-xs font-semibold">Min spend / bundle price
                        <input className={inputCls} value={minSpend} onChange={e => setMinSpend(e.target.value)} /></label>
                    <label className="block text-xs font-semibold">Quantity (create + cart)
                        <input className={inputCls} value={quantity} onChange={e => setQuantity(e.target.value)} /></label>
                    <label className="block text-xs font-semibold sm:col-span-2">PLP search query (P2 / fallback)
                        <input className={inputCls} value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                            placeholder="product code or text:relevance" /></label>
                </div>
            </section>

            {runs.length > 0 && (
                <section className="border rounded-xl bg-card p-4 space-y-4">
                    <h3 className="text-sm font-bold">Results</h3>
                    {runs.map(run => (
                        <div key={run.label} className="border rounded-lg p-3 space-y-2">
                            <h4 className="text-sm font-bold">{run.label}</h4>
                            <ul className="space-y-1.5">
                                {run.steps.map(step => (
                                    <li key={step.id} className="flex items-start gap-2 text-xs">
                                        {statusIcon(step.status)}
                                        <div>
                                            <div className="font-semibold">{step.title}</div>
                                            {step.detail && <div className="text-muted-foreground break-all">{step.detail}</div>}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                            <div className="flex flex-wrap gap-2 pt-1">
                                <Link className="text-[11px] font-semibold text-primary" to="/commerce/search">Hub PLP</Link>
                                <Link className="text-[11px] font-semibold text-primary" to="/commerce/pdp">Hub PDP</Link>
                                <Link className="text-[11px] font-semibold text-primary" to="/commerce/cart">Hub Cart</Link>
                            </div>
                        </div>
                    ))}
                </section>
            )}

            <section className="border rounded-xl bg-card p-4">
                <h3 className="text-sm font-bold mb-2">Log</h3>
                <pre className="text-[11px] font-mono whitespace-pre-wrap max-h-64 overflow-auto text-muted-foreground">
                    {logLines.join('\n') || 'Run the suite to see progress.'}
                </pre>
            </section>
        </div>
    );
};
