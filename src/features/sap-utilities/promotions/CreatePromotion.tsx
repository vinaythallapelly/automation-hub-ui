import React, { useEffect, useMemo, useState } from 'react';
import { BadgePercent, RefreshCw, Save, Upload } from 'lucide-react';
import { toast } from '../../../components/ui/Toast';
import { useApp } from '../../../components/AppContext';
import { HubEnvironmentCard } from '../../../api/systemApi';
import {
    BuilderNode,
    CreatePromotionResult,
    PromoType,
    PromotionTemplate,
    RuleDefinition,
    TemplateNeeds,
    buildHubPromoCode,
    runCreatePromotion
} from './createPromotionApi';
import { RuleBuilder, toBuilderPayload } from './RuleBuilder';

type CreationMode = 'label' | 'builder' | 'manual';

/** Coupon choice applies to any promo mode (none / new / existing) or coupon only. */
const PROMO_TYPES: Array<{ id: PromoType; label: string }> = [
    { id: 'PROMO_CODELESS', label: 'No coupon (codeless promo)' },
    { id: 'COUPON_AND_PROMO', label: 'New coupon + promo' },
    { id: 'PROMO_WITH_CODE', label: 'Existing coupon + promo' },
    { id: 'COUPON_ONLY', label: 'Coupon only (no promo)' }
];

const inputCls = 'mt-1 w-full border rounded-lg px-2 py-1.5 text-sm';

function parseError(error: unknown): string {
    if (!(error instanceof Error)) return 'Request failed';
    const text = error.message.trim();
    try {
        const json = JSON.parse(text) as { error?: string };
        if (json.error) return json.error;
    } catch { /* keep */ }
    return text;
}

function todayPlus(days: number): string {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
}

function csv(value: string): string[] {
    return value.split(/[,;\s]+/).map(s => s.trim()).filter(Boolean);
}

function toggleId(list: string[], id: string, on: boolean): string[] {
    return on ? Array.from(new Set([...list, id])) : list.filter(x => x !== id);
}

function isLocalHacHost(urlOrEnv: string): boolean {
    const raw = (urlOrEnv || '').trim().toLowerCase();
    if (!raw) return true;
    if (raw === 'local' || raw === 'localhost') return true;
    try {
        const host = raw.includes('://') ? new URL(raw).hostname : raw;
        return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.local');
    } catch {
        return /localhost|127\.0\.0\.1/.test(raw);
    }
}

/** Local HAC → admin/nimda; remote → thallapelly.vinay. Keyed by HAC URL host. */
function hacCredsForTarget(envId: string, hacUrl: string): { username: string; password: string } {
    const local = hacUrl.trim() ? isLocalHacHost(hacUrl) : isLocalHacHost(envId);
    return local
        ? { username: 'admin', password: 'nimda' }
        : { username: 'thallapelly.vinay', password: 'thallapelly.vinay' };
}

export const CreatePromotion: React.FC = () => {
    const { activeEnv } = useApp();
    const env = activeEnv?.id || 'local';
    const hacFromEnv = (activeEnv as HubEnvironmentCard | null)?.hac_url || '';
    const initialCreds = hacCredsForTarget(env, hacFromEnv);

    // HAC connection
    const [hacUrl, setHacUrl] = useState('');
    const [hacUsername, setHacUsername] = useState(initialCreds.username);
    const [hacPassword, setHacPassword] = useState(initialCreds.password);
    const [headless, setHeadless] = useState(true);
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<CreatePromotionResult | null>(null);

    // Promo type + creation mode
    const [promoType, setPromoType] = useState<PromoType>('PROMO_CODELESS');
    const [creationMode, setCreationMode] = useState<CreationMode>('label');

    // Group A label mode
    const [templates, setTemplates] = useState<PromotionTemplate[]>([]);
    const [groupALabel, setGroupALabel] = useState('');
    const [templateCode, setTemplateCode] = useState('');

    // Rule builder mode (Backoffice-style conditions/actions with parameters)
    const [builderConditions, setBuilderConditions] = useState<BuilderNode[]>([]);
    const [builderActions, setBuilderActions] = useState<BuilderNode[]>([]);

    // Definitions from HAC META (used by builder + manual)
    const [conditions, setConditions] = useState<RuleDefinition[]>([]);
    const [actions, setActions] = useState<RuleDefinition[]>([]);

    // Manual mode (unchanged behaviour)
    const [conditionIds, setConditionIds] = useState<string[]>([]);
    const [actionIds, setActionIds] = useState<string[]>([]);
    const [actionPercent, setActionPercent] = useState(10);

    // Coupons
    const [coupons, setCoupons] = useState<Array<{ couponId: string; name?: string; active?: boolean }>>([]);
    const [existingCouponId, setExistingCouponId] = useState('');
    const [couponId, setCouponId] = useState('');
    const [couponName, setCouponName] = useState('');
    const [couponStart, setCouponStart] = useState(todayPlus(0));
    const [couponEnd, setCouponEnd] = useState(todayPlus(30));
    const [couponActive, setCouponActive] = useState(true);
    const [maxRedemptionsPerCustomer, setMaxRedemptionsPerCustomer] = useState('1');
    const [maxTotalRedemptions, setMaxTotalRedemptions] = useState('1000');
    const [dailyTopUp, setDailyTopUp] = useState('');
    const [totalMaxRedemptions, setTotalMaxRedemptions] = useState('');
    const [tenantCoupon, setTenantCoupon] = useState(false);
    const [paymentCoupon, setPaymentCoupon] = useState(false);
    const [firstTimeCustomer, setFirstTimeCustomer] = useState(false);
    const [isPaylater, setIsPaylater] = useState(false);
    const [bin, setBin] = useState('');
    const [webPayment, setWebPayment] = useState('');

    // Promotion fields
    const [code, setCode] = useState('');
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [startDate, setStartDate] = useState(todayPlus(0));
    const [endDate, setEndDate] = useState(todayPlus(30));
    const [priority, setPriority] = useState(1000);
    const [maxAllowedRuns, setMaxAllowedRuns] = useState(1);
    const [stackable, setStackable] = useState(true);
    const [specialPromo, setSpecialPromo] = useState(false);
    const [bannerApproved, setBannerApproved] = useState(false);
    const [promotionLink, setPromotionLink] = useState('');
    const [linkName, setLinkName] = useState('');

    // Template params
    const [offers, setOffers] = useState('');
    const [giftOffer, setGiftOffer] = useState('');
    const [products, setProducts] = useState('');
    const [categories, setCategories] = useState('');
    const [shop, setShop] = useState('');
    const [minSpend, setMinSpend] = useState('');
    const [discount, setDiscount] = useState('');
    const [percent, setPercent] = useState('10');
    const [maxDiscount, setMaxDiscount] = useState('');
    const [quantity, setQuantity] = useState('1');

    useEffect(() => { setHacUrl(hacFromEnv); }, [hacFromEnv]);

    useEffect(() => {
        const creds = hacCredsForTarget(env, hacUrl || hacFromEnv);
        setHacUsername(creds.username);
        setHacPassword(creds.password);
    }, [env, hacUrl, hacFromEnv]);

    const labelOptions = useMemo(() => {
        const seen = new Map<string, number>();
        templates.forEach(t => {
            if (t.groupALabel && !seen.has(t.groupALabel)) seen.set(t.groupALabel, t.groupAPriority ?? 99);
        });
        return Array.from(seen.entries()).sort((a, b) => a[1] - b[1]).map(([label]) => label);
    }, [templates]);

    const templatesForLabel = useMemo(
        () => templates.filter(t => t.groupALabel === groupALabel),
        [templates, groupALabel]
    );

    const selected = useMemo(
        () => templates.find(t => t.code === templateCode) || null,
        [templates, templateCode]
    );
    const needs: TemplateNeeds = selected?.needs || {};

    const isCouponOnly = promoType === 'COUPON_ONLY';
    const showNewCoupon = promoType === 'COUPON_AND_PROMO' || isCouponOnly;
    const showExistingCoupon = promoType === 'PROMO_WITH_CODE';
    const showCouponSection = showNewCoupon || showExistingCoupon;

    const baseCreds = useMemo(() => ({
        env,
        hacUrl: hacUrl.trim() || undefined,
        hacUsername: hacUsername.trim() || undefined,
        hacPassword: hacPassword || undefined,
        headless
    }), [env, hacUrl, hacUsername, hacPassword, headless]);

    const refreshCode = (label: string) => setCode(buildHubPromoCode(label));

    const applyTemplate = (t: PromotionTemplate) => {
        setTemplateCode(t.code);
        setGroupALabel(t.groupALabel || '');
        refreshCode(t.groupALabel || t.code);
        if (t.name) setName(t.name);
        setDescription(t.description || t.name || '');
        // Priority 1 (Buy X Get Y) is always 100% off the partner products.
        if (t.groupALabel === 'Buy X Get Y') setPercent('100');
    };

    const onSelectLabel = (label: string) => {
        setGroupALabel(label);
        const first = templates.find(t => t.groupALabel === label);
        if (first) applyTemplate(first);
    };

    const onSelectTemplate = (codeValue: string) => {
        const t = templates.find(x => x.code === codeValue);
        if (t) applyTemplate(t);
    };

    const onChangeCreationMode = (mode: CreationMode) => {
        setCreationMode(mode);
        if (mode === 'label') {
            if (groupALabel) refreshCode(groupALabel);
        } else if (mode === 'builder') {
            refreshCode('Custom');
        } else {
            setCode('');
        }
    };

    const newCouponPayload = () => ({
        couponId: couponId.trim(),
        name: couponName.trim() || couponId.trim(),
        startDate: couponStart,
        endDate: couponEnd,
        active: couponActive,
        maxRedemptionsPerCustomer,
        maxTotalRedemptions,
        dailyTopUp,
        totalMaxRedemptions,
        tenantCoupon,
        paymentCoupon,
        firstTimeCustomer,
        isPaylater,
        bin,
        webPayment
    });

    const loadMeta = async () => {
        setBusy(true);
        try {
            const meta = await runCreatePromotion({ ...baseCreds, mode: 'META' });
            if (!meta.ok) throw new Error(meta.error || meta.output || 'META failed');
            const list = meta.templates || [];
            setTemplates(list);
            setConditions(meta.conditions || []);
            setActions(meta.actions || []);
            if (!templateCode && list.length > 0) {
                applyTemplate(list[0]);
            }
            const couponsRes = await runCreatePromotion({ ...baseCreds, mode: 'LIST_COUPONS' });
            if (couponsRes.ok) {
                setCoupons(couponsRes.coupons || []);
                if (!existingCouponId && (couponsRes.coupons || []).length > 0) {
                    setExistingCouponId(couponsRes.coupons![0].couponId);
                }
            }
            toast.success(`Loaded ${list.length} Group A template(s)`);
        } catch (error) {
            toast.error('Load failed', parseError(error));
        } finally {
            setBusy(false);
        }
    };

    useEffect(() => {
        void loadMeta();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [env]);

    const buildParams = (): Record<string, unknown> => {
        const params: Record<string, unknown> = { currency: 'SGD' };
        if (needs.needsOffers) params.offers = csv(offers);
        if (needs.needsGiftOffer) params.giftOffer = giftOffer.trim();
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
            if (maxDiscount.trim()) params.maxDiscount = maxDiscount.trim();
            if (minSpend.trim()) params.minSpend = minSpend.trim();
        }
        if (needs.needsQuantity) params.quantity = quantity.trim() || '1';
        return params;
    };

    const validateCoupon = (): string | null => {
        if (!couponId.trim()) return 'Coupon id is required';
        return null;
    };

    const validatePromo = (): string | null => {
        if (!code.trim()) return 'Promotion code is required';
        if (creationMode === 'builder' && builderActions.length === 0) return 'Add at least one action';
        if (creationMode === 'label') {
            if (!templateCode.trim()) return 'Select a Group A label';
            if (needs.needsOffers && csv(offers).length === 0) return 'Enter qualifying offer id(s)';
            if (needs.needsGiftOffer && !giftOffer.trim()) return 'Enter free-gift offer id';
            if (needs.needsProducts && csv(products).length === 0) return 'Enter product code(s)';
            if (needs.needsCategories && csv(categories).length === 0) return 'Enter category code(s)';
            if (needs.needsShop && !shop.trim()) return 'Enter shop code';
            if (needs.needsMoney && !needs.needsGiftOffer && !needs.needsPercent) {
                if (!minSpend.trim()) return 'Enter min spend (SGD)';
                if (!discount.trim()) return 'Enter fixed discount amount (SGD)';
            }
            if (needs.needsMoney && needs.needsGiftOffer && !minSpend.trim()) return 'Enter min spend (SGD)';
            if (needs.needsPercent && !percent.trim()) return 'Enter percent';
            if (needs.needsPercent && needs.needsShop && !minSpend.trim()) return 'Enter min spend (SGD)';
        }
        if (promoType === 'COUPON_AND_PROMO' && !couponId.trim()) return 'New coupon id is required';
        if (promoType === 'PROMO_WITH_CODE' && !existingCouponId.trim()) return 'Select an existing coupon';
        return null;
    };

    const submitCoupon = async () => {
        const err = validateCoupon();
        if (err) {
            toast.error(err);
            return;
        }
        setBusy(true);
        setResult(null);
        try {
            const response = await runCreatePromotion({
                ...baseCreds,
                mode: 'CREATE_COUPON',
                promoType: 'COUPON_ONLY',
                coupon: newCouponPayload()
            });
            setResult(response);
            if (response.ok) toast.success('Coupon created', response.couponId || '');
            else toast.error('Create coupon failed', response.error || 'See output');
        } catch (error) {
            toast.error('Create coupon failed', parseError(error));
        } finally {
            setBusy(false);
        }
    };

    const submitPromo = async (publish: boolean) => {
        const err = validatePromo();
        if (err) {
            toast.error(err);
            return;
        }
        setBusy(true);
        setResult(null);
        try {
            const isLabel = creationMode === 'label';
            const isBuilder = creationMode === 'builder';
            const response = await runCreatePromotion({
                ...baseCreds,
                mode: 'CREATE_PROMO',
                promoType,
                publish,
                code: code.trim(),
                name: name.trim() || selected?.name || code.trim(),
                description: description.trim() || name.trim() || code.trim(),
                startDate,
                endDate,
                priority,
                maxAllowedRuns,
                stackable,
                specialPromo,
                bannerApproved,
                promotionLink: promotionLink.trim() || undefined,
                linkName: linkName.trim() || undefined,
                website: 'cagPromoGroup',
                existingCouponId: showExistingCoupon ? existingCouponId.trim() : undefined,
                newCoupon: promoType === 'COUPON_AND_PROMO' ? newCouponPayload() : undefined,
                templateCode: isLabel ? templateCode.trim() : undefined,
                currency: 'SGD',
                params: isLabel ? buildParams() : undefined,
                builderConditions: isBuilder ? toBuilderPayload(builderConditions) : undefined,
                builderActions: isBuilder ? toBuilderPayload(builderActions) : undefined,
                conditionIds: isLabel || isBuilder ? [] : conditionIds,
                actionIds: isLabel || isBuilder ? [] : actionIds,
                actionPercent
            });
            setResult(response);
            if (response.ok) {
                toast.success(publish ? 'Created & publish requested' : 'Promotion saved', response.code || '');
                if (isLabel && groupALabel) refreshCode(groupALabel);
                if (isBuilder) refreshCode('Custom');
            } else {
                toast.error('Create failed', response.error || 'See output');
            }
        } catch (error) {
            toast.error('Create failed', parseError(error));
        } finally {
            setBusy(false);
        }
    };

    const couponSection = showCouponSection && (
        <section className="border rounded-xl bg-card p-4 space-y-3">
            <h3 className="text-sm font-bold">Coupon</h3>
            {showExistingCoupon ? (
                <label className="block text-xs font-semibold">Existing coupon *
                    <select className={`${inputCls} font-mono`}
                        value={existingCouponId} onChange={e => setExistingCouponId(e.target.value)}>
                        <option value="">Select…</option>
                        {coupons.map(c => (
                            <option key={c.couponId} value={c.couponId}>
                                {c.couponId}{c.name ? ` — ${c.name}` : ''}{c.active === false ? ' (inactive)' : ''}
                            </option>
                        ))}
                    </select>
                </label>
            ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                    <label className="block text-xs font-semibold">Coupon id *
                        <input className={`${inputCls} font-mono`} value={couponId} onChange={e => setCouponId(e.target.value)} /></label>
                    <label className="block text-xs font-semibold">Name
                        <input className={inputCls} value={couponName} onChange={e => setCouponName(e.target.value)} /></label>
                    <label className="block text-xs font-semibold">Start
                        <input type="date" className={inputCls} value={couponStart} onChange={e => setCouponStart(e.target.value)} /></label>
                    <label className="block text-xs font-semibold">End
                        <input type="date" className={inputCls} value={couponEnd} onChange={e => setCouponEnd(e.target.value)} /></label>
                    <label className="block text-xs font-semibold">Max redemptions / customer
                        <input className={inputCls} value={maxRedemptionsPerCustomer} onChange={e => setMaxRedemptionsPerCustomer(e.target.value)} /></label>
                    <label className="block text-xs font-semibold">Max total redemptions
                        <input className={inputCls} value={maxTotalRedemptions} onChange={e => setMaxTotalRedemptions(e.target.value)} /></label>
                    <label className="block text-xs font-semibold">Daily top up
                        <input className={inputCls} value={dailyTopUp} onChange={e => setDailyTopUp(e.target.value)} /></label>
                    <label className="block text-xs font-semibold">Total max redemptions
                        <input className={inputCls} value={totalMaxRedemptions} onChange={e => setTotalMaxRedemptions(e.target.value)} /></label>
                    <label className="block text-xs font-semibold">BIN
                        <input className={inputCls} value={bin} onChange={e => setBin(e.target.value)} /></label>
                    <label className="block text-xs font-semibold">Web payment
                        <input className={inputCls} value={webPayment} onChange={e => setWebPayment(e.target.value)} /></label>
                    <div className="sm:col-span-2 flex flex-wrap gap-4 text-xs">
                        <label className="flex items-center gap-2"><input type="checkbox" checked={couponActive} onChange={e => setCouponActive(e.target.checked)} /> Active</label>
                        <label className="flex items-center gap-2"><input type="checkbox" checked={tenantCoupon} onChange={e => setTenantCoupon(e.target.checked)} /> Tenant coupon</label>
                        <label className="flex items-center gap-2"><input type="checkbox" checked={paymentCoupon} onChange={e => setPaymentCoupon(e.target.checked)} /> Payment coupon</label>
                        <label className="flex items-center gap-2"><input type="checkbox" checked={firstTimeCustomer} onChange={e => setFirstTimeCustomer(e.target.checked)} /> First time customer</label>
                        <label className="flex items-center gap-2"><input type="checkbox" checked={isPaylater} onChange={e => setIsPaylater(e.target.checked)} /> iPayLater</label>
                    </div>
                </div>
            )}
        </section>
    );

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                        <BadgePercent className="w-5 h-5 text-primary" />
                        Create Promotion
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                        Group A labels (ISCCR-23521) map to existing <code>PromotionSourceRuleTemplate</code>s only.
                        Rule builder mirrors Backoffice conditions/actions; manual (IDs) mode is unchanged.
                        Website <code>cagPromoGroup</code>, currency SGD.
                    </p>
                </div>
                <button type="button" disabled={busy} onClick={() => void loadMeta()}
                    className="inline-flex items-center gap-2 border text-sm font-semibold px-3 py-2 rounded-lg disabled:opacity-50">
                    <RefreshCw className="w-4 h-4" /> Refresh templates
                </button>
            </div>

            <section className="border rounded-xl bg-card p-4 space-y-3">
                <h3 className="text-sm font-bold">HAC connection</h3>
                <div className="grid sm:grid-cols-2 gap-3">
                    <label className="block text-xs font-semibold">HAC URL
                        <input className={`${inputCls} font-mono`} value={hacUrl} onChange={e => setHacUrl(e.target.value)} /></label>
                    <label className="flex items-center gap-2 text-xs font-semibold mt-6">
                        <input type="checkbox" checked={headless} onChange={e => setHeadless(e.target.checked)} /> Headless
                    </label>
                    <label className="block text-xs font-semibold">HAC username
                        <input className={`${inputCls} font-mono`} value={hacUsername} onChange={e => setHacUsername(e.target.value)} /></label>
                    <label className="block text-xs font-semibold">HAC password
                        <input type="password" className={inputCls} value={hacPassword} onChange={e => setHacPassword(e.target.value)}
                            placeholder={isLocalHacHost(hacUrl || env) ? 'local HAC → nimda' : 'remote HAC → thallapelly.vinay'} /></label>
                </div>
            </section>

            <section className="border rounded-xl bg-card p-4 space-y-3">
                <h3 className="text-sm font-bold">Coupon <span className="font-normal text-xs text-muted-foreground">(optional for any promo; or coupon only)</span></h3>
                <div className="flex flex-wrap gap-4 text-xs">
                    {PROMO_TYPES.map(pt => (
                        <label key={pt.id} className="flex items-center gap-2">
                            <input type="radio" checked={promoType === pt.id} onChange={() => setPromoType(pt.id)} />
                            {pt.label}
                        </label>
                    ))}
                </div>
            </section>

            {isCouponOnly ? (
                couponSection
            ) : (
                <>
                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <h3 className="text-sm font-bold">Creation mode</h3>
                        <div className="flex flex-wrap gap-4 text-xs">
                            <label className="flex items-center gap-2">
                                <input type="radio" checked={creationMode === 'label'} onChange={() => onChangeCreationMode('label')} />
                                Group A label
                            </label>
                            <label className="flex items-center gap-2">
                                <input type="radio" checked={creationMode === 'builder'} onChange={() => onChangeCreationMode('builder')} />
                                Rule builder (like Backoffice)
                            </label>
                            <label className="flex items-center gap-2">
                                <input type="radio" checked={creationMode === 'manual'} onChange={() => onChangeCreationMode('manual')} />
                                Manual (IDs)
                            </label>
                        </div>
                    </section>

                    {creationMode === 'label' ? (
                        <>
                            <section className="border rounded-xl bg-card p-4 space-y-3">
                                <h3 className="text-sm font-bold">Group A label</h3>
                                {labelOptions.length === 0 && (
                                    <p className="text-xs text-muted-foreground">
                                        No Group A templates found in this env. Click Refresh templates.
                                    </p>
                                )}
                                <div className="grid sm:grid-cols-2 gap-3">
                                    <label className="block text-xs font-semibold">Label *
                                        <select className={inputCls} value={groupALabel} onChange={e => onSelectLabel(e.target.value)}>
                                            <option value="">Select…</option>
                                            {labelOptions.map(l => <option key={l} value={l}>{l}</option>)}
                                        </select></label>
                                    <label className="block text-xs font-semibold">Template *
                                        <select className={`${inputCls} font-mono`} value={templateCode} onChange={e => onSelectTemplate(e.target.value)}
                                            disabled={!groupALabel}>
                                            <option value="">Select…</option>
                                            {templatesForLabel.map(t => (
                                                <option key={t.code} value={t.code}>{t.name || t.code} ({t.code})</option>
                                            ))}
                                        </select></label>
                                </div>
                                {selected?.description && <p className="text-xs text-muted-foreground">{selected.description}</p>}
                            </section>

                            <section className="border rounded-xl bg-card p-4 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h3 className="text-sm font-bold">Template parameters (SGD)</h3>
                                    <span className="text-[11px] text-muted-foreground font-mono">currency=SGD</span>
                                </div>
                                {!templateCode && <p className="text-xs text-muted-foreground">Select a label to see required fields.</p>}
                                <div className="grid sm:grid-cols-2 gap-3">
                                    {needs.needsShop && (
                                        <label className="block text-xs font-semibold">Shop code *
                                            <input className={`${inputCls} font-mono`} value={shop} onChange={e => setShop(e.target.value)} /></label>
                                    )}
                                    {needs.needsOffers && (
                                        <label className="block text-xs font-semibold sm:col-span-2">Qualifying offer id(s) *
                                            <input className={`${inputCls} font-mono`} value={offers} onChange={e => setOffers(e.target.value)}
                                                placeholder="comma-separated Offer.offerId" /></label>
                                    )}
                                    {needs.needsGiftOffer && (
                                        <label className="block text-xs font-semibold">Free gift offer id *
                                            <input className={`${inputCls} font-mono`} value={giftOffer} onChange={e => setGiftOffer(e.target.value)} /></label>
                                    )}
                                    {needs.needsProducts && (
                                        <label className="block text-xs font-semibold sm:col-span-2">Product code(s) *
                                            <input className={`${inputCls} font-mono`} value={products} onChange={e => setProducts(e.target.value)}
                                                placeholder="code or code::cagProductCatalog" /></label>
                                    )}
                                    {needs.needsCategories && (
                                        <label className="block text-xs font-semibold sm:col-span-2">Category code(s) *
                                            <input className={`${inputCls} font-mono`} value={categories} onChange={e => setCategories(e.target.value)}
                                                placeholder="code or code::cagProductCatalog" /></label>
                                    )}
                                    {(needs.needsMoney || needs.needsPercent) && (
                                        <label className="block text-xs font-semibold">Min spend / threshold (SGD)
                                            <input className={inputCls} value={minSpend} onChange={e => setMinSpend(e.target.value)} /></label>
                                    )}
                                    {needs.needsMoney && !needs.needsPercent && (
                                        <label className="block text-xs font-semibold">Fixed discount amount (SGD)
                                            <input className={inputCls} value={discount} onChange={e => setDiscount(e.target.value)} /></label>
                                    )}
                                    {needs.needsPercent && (
                                        <>
                                            <label className="block text-xs font-semibold">Percent *
                                                <input className={inputCls} value={percent} onChange={e => setPercent(e.target.value)} /></label>
                                            <label className="block text-xs font-semibold">Max discount cap (SGD)
                                                <input className={inputCls} value={maxDiscount} onChange={e => setMaxDiscount(e.target.value)} /></label>
                                        </>
                                    )}
                                    {needs.needsQuantity && (
                                        <label className="block text-xs font-semibold">Quantity
                                            <input className={inputCls} value={quantity} onChange={e => setQuantity(e.target.value)} /></label>
                                    )}
                                </div>
                            </section>
                        </>
                    ) : creationMode === 'builder' ? (
                        <section className="border rounded-xl bg-card p-4 space-y-4">
                            <div>
                                <h3 className="text-sm font-bold">Rule builder</h3>
                                <p className="text-xs text-muted-foreground">
                                    Same conditions and actions as Backoffice. Add a definition, then fill its parameters
                                    (SGD amounts, offer/product/category codes, shop). A container takes nested conditions
                                    (e.g. x1 same product / x2 different products).
                                </p>
                            </div>
                            {conditions.length === 0 && (
                                <p className="text-xs text-muted-foreground">Click Refresh templates to load definitions from HAC.</p>
                            )}
                            <div className="space-y-2">
                                <h4 className="text-xs font-bold">Conditions (when)</h4>
                                <RuleBuilder nodes={builderConditions} definitions={conditions} childDefinitions={conditions}
                                    onChange={setBuilderConditions} addLabel="Add condition" />
                            </div>
                            <div className="space-y-2">
                                <h4 className="text-xs font-bold">Actions (then) *</h4>
                                <RuleBuilder nodes={builderActions} definitions={actions} childDefinitions={[]}
                                    onChange={setBuilderActions} addLabel="Add action" />
                            </div>
                        </section>
                    ) : (
                        <section className="border rounded-xl bg-card p-4 space-y-3">
                            <h3 className="text-sm font-bold">Conditions (select — HAC builds JSON)</h3>
                            <div className="max-h-56 overflow-auto border rounded-lg p-2 grid sm:grid-cols-2 gap-1 text-xs">
                                {conditions.length === 0 && <p className="text-muted-foreground p-2">Click Refresh templates to load from HAC.</p>}
                                {conditions.map(c => (
                                    <label key={c.id} className="flex items-start gap-2 py-1">
                                        <input type="checkbox" checked={conditionIds.includes(c.id)}
                                            onChange={e => setConditionIds(toggleId(conditionIds, c.id, e.target.checked))} />
                                        <span><span className="font-mono">{c.id}</span>{c.name ? ` — ${c.name}` : ''}</span>
                                    </label>
                                ))}
                            </div>
                            <h3 className="text-sm font-bold">Actions (select — HAC builds JSON)</h3>
                            <label className="block text-xs font-semibold max-w-xs">Action percent (for percentage actions)
                                <input type="number" className={inputCls} value={actionPercent} onChange={e => setActionPercent(Number(e.target.value))} /></label>
                            <div className="max-h-56 overflow-auto border rounded-lg p-2 grid sm:grid-cols-2 gap-1 text-xs">
                                {actions.length === 0 && <p className="text-muted-foreground p-2">Click Refresh templates to load from HAC.</p>}
                                {actions.map(a => (
                                    <label key={a.id} className="flex items-start gap-2 py-1">
                                        <input type="checkbox" checked={actionIds.includes(a.id)}
                                            onChange={e => setActionIds(toggleId(actionIds, a.id, e.target.checked))} />
                                        <span><span className="font-mono">{a.id}</span>{a.name ? ` — ${a.name}` : ''}</span>
                                    </label>
                                ))}
                            </div>
                        </section>
                    )}

                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <h3 className="text-sm font-bold">Promotion fields</h3>
                        <div className="grid sm:grid-cols-2 gap-3">
                            <label className="block text-xs font-semibold sm:col-span-2">Code *{creationMode !== 'manual' ? ` (auto: HUB_<date>_${creationMode === 'builder' ? 'Custom' : '<label>'})` : ''}
                                <div className="mt-1 flex gap-2">
                                    <input className={`${inputCls} mt-0 font-mono`} value={code}
                                        onChange={e => setCode(e.target.value.replace(/[^A-Za-z0-9_]/g, '_'))} />
                                    {creationMode !== 'manual' && (
                                        <button type="button" className="border rounded-lg px-2 text-xs font-semibold whitespace-nowrap"
                                            onClick={() => refreshCode(creationMode === 'builder' ? 'Custom' : (groupALabel || 'PROMO'))}>Regenerate</button>
                                    )}
                                </div>
                            </label>
                            <label className="block text-xs font-semibold">Name
                                <input className={inputCls} value={name} onChange={e => setName(e.target.value)} /></label>
                            <label className="block text-xs font-semibold">Priority
                                <input type="number" className={inputCls} value={priority} onChange={e => setPriority(Number(e.target.value))} /></label>
                            <label className="block text-xs font-semibold sm:col-span-2">Description
                                <input className={inputCls} value={description} onChange={e => setDescription(e.target.value)} /></label>
                            <label className="block text-xs font-semibold">Start date
                                <input type="date" className={inputCls} value={startDate} onChange={e => setStartDate(e.target.value)} /></label>
                            <label className="block text-xs font-semibold">End date
                                <input type="date" className={inputCls} value={endDate} onChange={e => setEndDate(e.target.value)} /></label>
                            <label className="block text-xs font-semibold">Max allowed runs
                                <input type="number" className={inputCls} value={maxAllowedRuns} onChange={e => setMaxAllowedRuns(Number(e.target.value))} /></label>
                            <label className="block text-xs font-semibold">Promotion link
                                <input className={inputCls} value={promotionLink} onChange={e => setPromotionLink(e.target.value)} /></label>
                            <label className="block text-xs font-semibold">Link name
                                <input className={inputCls} value={linkName} onChange={e => setLinkName(e.target.value)} /></label>
                        </div>
                        <div className="flex flex-wrap gap-4 text-xs">
                            <label className="flex items-center gap-2"><input type="checkbox" checked={stackable} onChange={e => setStackable(e.target.checked)} /> Stackable</label>
                            <label className="flex items-center gap-2"><input type="checkbox" checked={specialPromo} onChange={e => setSpecialPromo(e.target.checked)} /> Special promo</label>
                            <label className="flex items-center gap-2"><input type="checkbox" checked={bannerApproved} onChange={e => setBannerApproved(e.target.checked)} /> Banner approved</label>
                        </div>
                    </section>

                    {couponSection}

                    <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={busy} onClick={() => void submitPromo(false)}
                            className="inline-flex items-center gap-2 border text-sm font-semibold px-3 py-2 rounded-lg disabled:opacity-50">
                            <Save className="w-4 h-4" /> {busy ? 'Working…' : 'Save only'}
                        </button>
                        <button type="button" disabled={busy} onClick={() => void submitPromo(true)}
                            className="inline-flex items-center gap-2 bg-primary text-primary-foreground text-sm font-semibold px-3 py-2 rounded-lg disabled:opacity-50">
                            <Upload className="w-4 h-4" /> {busy ? 'Working…' : 'Save & Publish'}
                        </button>
                    </div>
                </>
            )}

            {isCouponOnly && (
                <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={busy} onClick={() => void submitCoupon()}
                        className="inline-flex items-center gap-2 bg-primary text-primary-foreground text-sm font-semibold px-3 py-2 rounded-lg disabled:opacity-50">
                        <Save className="w-4 h-4" /> {busy ? 'Working…' : 'Create coupon'}
                    </button>
                </div>
            )}

            {result && (
                <section className="border rounded-xl bg-card p-4 space-y-2">
                    <p className="text-sm font-semibold">{result.ok ? 'OK' : 'Failed'} — {result.mode}</p>
                    {result.error && <p className="text-xs text-red-700">{result.error}</p>}
                    <p className="text-xs font-mono">
                        code={result.code || '—'} pk={result.pk || '—'} template={result.template || '—'} coupon={result.couponId || '—'} result={result.result || '—'}
                    </p>
                    {result.output && (
                        <pre className="text-[11px] overflow-auto max-h-64 bg-muted/40 p-2 rounded-lg whitespace-pre-wrap">{result.output}</pre>
                    )}
                </section>
            )}
        </div>
    );
};
