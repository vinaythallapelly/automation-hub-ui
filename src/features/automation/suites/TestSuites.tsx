import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Play, Plus } from 'lucide-react';
import { SuiteBuilder } from './SuiteBuilder';
import { VoucherScenarios, voucherSuite, type VoucherOptions } from './VoucherScenarios';
import { SuitePicker } from './SuitePicker';
import { defaultRunSettings, effectiveSettings, getRunTargets, getSuites, getSuiteSteps, runSuite, runSuites, saveSuiteRunSettings, type RunSettings, type SuiteRunOptions } from './suiteApi';

const field = 'mt-1 block w-full rounded-lg border bg-background p-2.5 text-sm';
const targetName = (key: string) => key === 'configured' ? 'Configured default' : key.toUpperCase();
const defaultCart = { add: true, increase: true, decrease: true, remove: false, collection: 'home', addQty: 1, increaseQty: 3, decreaseQty: 1, placeOrder: false };
const changingActions = /PLACE_ORDER|CANCEL_ORDER|CREATE_RETURN|PUBLISH|APPROVAL|SET_ENABLE|IMPORT_IMPEX|ADD_TO_CART/;

export function TestSuites() {
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const [preselect, setPreselect] = useState(params.get('suite'));
    const queryClient = useQueryClient();
    const [createOpen, setCreateOpen] = useState(false);
    const [editCode, setEditCode] = useState<string | null>(null);
    const [suite, setSuite] = useState('');
    const [selected, setSelected] = useState<string[]>([]);
    const [voucher, setVoucher] = useState<VoucherOptions>({ voucherCodes: {}, provisionVouchers: false });
    const hasWallet = selected.includes(voucherSuite);
    const walletOnly = hasWallet && selected.length === 1;
    const [settings, setSettings] = useState<Required<RunSettings>>({ ...defaultRunSettings });
    const [locale, setLocale] = useState('en');
    const [mpCodes, setMpCodes] = useState('');
    const [productCode, setProductCode] = useState('');
    const [productCount, setProductCount] = useState(1);
    const [confirmed, setConfirmed] = useState(false);
    const [cart, setCart] = useState(defaultCart);
    const suites = useQuery({ queryKey: ['suites'], queryFn: getSuites });
    const targets = useQuery({ queryKey: ['run-targets'], queryFn: getRunTargets });
    const restrictions = (suites.data ?? []).filter(item => item.active !== false && item.suiteName.startsWith('Cart restriction · '));
    const restrictionCodes = restrictions.map(item => item.suiteCode);
    const restrictionSelection = selected.length === 1 && restrictionCodes.includes(selected[0]) ? selected[0]
        : selected.length === restrictions.length && restrictionCodes.every(code => selected.includes(code)) ? 'all' : '';
    const previewCodes = suite && !selected.includes(suite) ? [...selected, suite] : selected;
    const previews = useQueries({
        queries: previewCodes.map(code => ({ queryKey: ['suite-steps', code], queryFn: () => getSuiteSteps(code) })),
    });
    const selectedSteps = previews.slice(0, selected.length);
    const editSuite = suites.data?.find(item => item.suiteCode === editCode);
    const editSteps = editCode ? previews[previewCodes.indexOf(editCode)]?.data : undefined;
    const runOptions: SuiteRunOptions = {
        ...(hasWallet ? voucher : {}), ...settings, locale, productCode: productCode.trim(), bcrsMpNumbers: mpCodes, bcrsProductCount: productCount,
        cartOperations: (['add', 'increase', 'decrease', 'remove'] as const).filter(key => cart[key]).join(','),
        cartCollection: cart.collection, cartAddQty: cart.addQty, cartIncreaseQty: cart.increaseQty,
        cartDecreaseQty: cart.decreaseQty, cartPlaceOrder: cart.placeOrder,
    };
    const saveDefaults = useMutation({
        mutationFn: () => saveSuiteRunSettings(suite, { ...runOptions, cartPlaceOrder: false }),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['suites'] }),
    });
    const run = useMutation({
        mutationFn: async () => selected.length === 1
            ? [await runSuite(selected[0], runOptions)]
            : runSuites(selected, runOptions),
        onSuccess: runs => {
            const query = new URLSearchParams();
            if (runs.length === 1) query.set('run', runs[0].runId);
            else runs.forEach(({ runId }) => query.append('batchRun', runId));
            navigate(`/automation/runs?${query}`);
        },
    });

    function reviewSuite(code: string) {
        setSuite(code);
    }

    function changeSelection(codes: string[]) {
        setSelected(codes);
        setConfirmed(false);
        if (!selected.length || !codes.length) selectSuite(codes[0] ?? '');
        else if (!codes.includes(suite)) reviewSuite(codes[0]);
    }

    function selectSuite(code: string) {
        const selected = suites.data?.find(item => item.suiteCode === code);
        setSuite(code);
        const saved = selected?.runSettings;
        setSettings(code === voucherSuite ? { ...effectiveSettings(saved), headless: false, captureVideo: false } : effectiveSettings(saved));
        setLocale(saved?.locale ?? 'en');
        setMpCodes(saved?.bcrsMpNumbers ?? '');
        setProductCode(saved?.productCode ?? '');
        setProductCount(saved?.bcrsProductCount ?? 1);
        const operations = saved?.cartOperations?.split(',');
        setCart({
            ...defaultCart,
            add: operations?.includes('add') ?? defaultCart.add,
            increase: operations?.includes('increase') ?? defaultCart.increase,
            decrease: operations?.includes('decrease') ?? defaultCart.decrease,
            remove: operations?.includes('remove') ?? defaultCart.remove,
            collection: saved?.cartCollection ?? defaultCart.collection,
            addQty: saved?.cartAddQty ?? defaultCart.addQty,
            increaseQty: saved?.cartIncreaseQty ?? defaultCart.increaseQty,
            decreaseQty: saved?.cartDecreaseQty ?? defaultCart.decreaseQty,
        });
        saveDefaults.reset();
        setConfirmed(false);
        run.reset();
    }

    useEffect(() => {
        if (preselect && suites.isSuccess) {
            const entry = suites.data?.find(item => item.suiteCode === preselect && item.active !== false && item.stepCount !== 0);
            if (entry) {
                setSelected([entry.suiteCode]);
                selectSuite(entry.suiteCode);
            }
            setPreselect(null);
        }
    }, [preselect, suites.isSuccess]);

    const batchSteps = selectedSteps.flatMap(result => result.data ?? []);
    const needsProduct = hasWallet || batchSteps.some(step => step.actionCode === 'FIND_STOREFRONT_PRODUCT' && !step.parameters?.sku && !step.parameters?.skuKey);
    const productReady = !needsProduct || /^[A-Za-z0-9_-]+$/.test(productCode.trim());
    const hasCartOptions = batchSteps.some(step => step.actionCode === 'VERIFY_BCRS_CART');
    const requiresConfirmation = hasWallet || (hasCartOptions && cart.placeOrder) || batchSteps.some(step => changingActions.test(step.actionCode));
    const canRun = !!targets.data && selected.length > 0 && productReady && selectedSteps.every(result => !!result.data?.length)
        && (!hasCartOptions || !!runOptions.cartOperations || cart.placeOrder)
        && (!hasWallet || voucher.scenarioIds?.length !== 0) && (!requiresConfirmation || confirmed);
    const targetSelect = (label: string, key: 'storefrontTarget' | 'hacTarget' | 'backofficeTarget', choices?: Record<string, string>) => (
        <label className="block text-sm font-medium">
            {label}
            <select className={field} value={settings[key]} onChange={event => {
                const selected = event.target.value;
                setConfirmed(false);
                setSettings(current => key === 'storefrontTarget' ? {
                    ...current,
                    storefrontTarget: selected,
                    hacTarget: targets.data?.hac[selected] ? selected : 'configured',
                    backofficeTarget: targets.data?.backoffice[selected] ? selected : 'configured',
                } : { ...current, [key]: selected });
            }}>
                {Object.keys(choices ?? { configured: '' }).map(value => <option key={value} value={value}>{targetName(value)}</option>)}
                {key === 'storefrontTarget' && <option value="hub" disabled>Automation Hub · action support pending</option>}
            </select>
            <span className="mt-1 block break-all text-xs text-muted-foreground">{choices?.[settings[key]]}</span>
        </label>
    );

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (canRun && !run.isPending) run.mutate();
    };

    function renderSteps(code: string) {
        const preview = previews[previewCodes.indexOf(code)];
        if (code === voucherSuite && preview.data && hasWallet) {
            return <VoucherScenarios steps={preview.data} value={voucher} onChange={value => {
                setVoucher(value);
                setConfirmed(false);
            }} />;
        }
        const title = suites.data?.find(item => item.suiteCode === code)?.suiteName ?? code;
        return (
            <section className="mt-2 border-t pt-2" aria-label={`Steps for ${title}`}>
                <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">
                        {selected.includes(code) ? 'Steps' : `Steps for ${title}`}
                        {preview.data ? ` (${preview.data.length})` : ''}
                    </h3>
                    {preview.data && code !== voucherSuite && <button type="button" className="rounded border px-2 py-1 text-sm text-primary"
                        aria-label={`Edit steps for ${title}`} onClick={() => setEditCode(code)}>Edit steps</button>}
                </div>
                {preview.isPending && <p role="status" className="mt-2 text-sm">Loading steps…</p>}
                {preview.isError && <button type="button" className="mt-2 text-sm underline" onClick={() => void preview.refetch()}>
                    Retry loading steps for {title}
                </button>}
                {preview.data && (preview.data.length > 0 ? (
                    <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
                        {preview.data.map((step, position) => <li key={position}>
                            {step.actionName}{step.domain && <span className="text-muted-foreground"> · {step.domain}</span>}
                        </li>)}
                    </ol>
                ) : <p className="mt-2 text-sm">No steps saved.</p>)}
            </section>
        );
    }

    return (
        <main className="mx-auto max-w-3xl space-y-5">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-bold">Test Suite Runner</h2>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                    <Link className="text-primary hover:underline" to="/automation/promo-label-tester">Promo Label Tester</Link>
                    <button type="button" onClick={() => setCreateOpen(true)} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2">
                        <Plus className="h-4 w-4" /> Create suite
                    </button>
                </div>
            </header>

            <form onSubmit={submit} className="space-y-4 rounded-xl border bg-card p-5">
                <fieldset className="space-y-4" disabled={run.isPending}>
                    {restrictions.length > 0 && <label className="mb-4 block text-sm font-medium">
                        Cart restriction code
                        <select className={field} value={restrictionSelection} onChange={event => {
                            const value = event.target.value;
                            const codes = value === 'all' ? restrictionCodes : value ? [value] : [];
                            setSelected(codes);
                            setSuite(codes[0] ?? '');
                            setConfirmed(false);
                            run.reset();
                        }}>
                            <option value="">Select a restriction</option>
                            <option value="all">All cart restrictions ({restrictions.length})</option>
                            {restrictions.map(item => <option key={item.suiteCode} value={item.suiteCode}>
                                {item.suiteName.slice('Cart restriction · '.length)}
                            </option>)}
                        </select>
                        <span className="mt-1 block text-xs font-normal text-muted-foreground">
                            Uses a temporary cart on matching UAT and HAC targets. Missing fixtures are reported as blocked.
                        </span>
                    </label>}
                    <SuitePicker suites={suites.data ?? []} selected={selected}
                        onChange={changeSelection} onFocus={reviewSuite} renderSteps={renderSteps} />
                    {suite && !selected.includes(suite) && <div className="rounded-lg border px-3 pb-3">{renderSteps(suite)}</div>}
                    {selected.length > 1 && <p className="text-sm text-muted-foreground">
                        Suites run in the order shown above using the settings below. Each suite gets its own run record.
                    </p>}
                    {(suites.isLoading || targets.isLoading) && <p role="status" className="text-sm">Loading suite configuration…</p>}
                    {suites.isError && <button type="button" className="text-sm underline" onClick={() => void suites.refetch()}>Retry loading suites</button>}
                    {targets.isError && <button type="button" className="text-sm underline" onClick={() => void targets.refetch()}>Retry loading targets</button>}
                    {hasWallet && <p className="rounded-lg border p-3 text-sm">
                        Req 8 uses AEM UAT2 in English and SAP UAT. Validation stops at checkout before payment.
                    </p>}
                    {!walletOnly && <><div className="grid gap-4 sm:grid-cols-2">
                        {targetSelect('Environment preset', 'storefrontTarget', targets.data?.storefronts)}
                        <label className="block text-sm font-medium">Channel
                            <select className={field} value={settings.channel} onChange={event => setSettings({ ...settings, channel: event.target.value as RunSettings['channel'] ?? 'ISC' })}>
                                <option value="ISC">ISC</option>
                                <option value="WECHAT" disabled>WeChat · action support pending</option>
                            </select>
                        </label>
                    </div>

                    {targets.data && <div className="grid gap-2 text-xs sm:grid-cols-2">
                        <p className="break-all"><strong>SAP HAC</strong> {targets.data.hac[settings.hacTarget]}</p>
                        <p className="break-all"><strong>SAP Backoffice</strong> {targets.data.backoffice[settings.backofficeTarget]}</p>
                    </div>}
                    <details className="rounded-lg border p-3">
                        <summary className="cursor-pointer text-sm font-medium">Override SAP targets</summary>
                        <div className="mt-3 grid gap-4 sm:grid-cols-2">
                            {targetSelect('SAP HAC', 'hacTarget', targets.data?.hac)}
                            {targetSelect('SAP Backoffice', 'backofficeTarget', targets.data?.backoffice)}
                        </div>
                    </details></>}

                    {needsProduct && <label className="block text-sm font-medium">
                        Test product code
                        <input className={field} value={productCode} placeholder="Enter a product code available in the selected environment"
                            onChange={event => { setProductCode(event.target.value); setConfirmed(false); }} />
                    </label>}

                    <details className="rounded-lg border p-3">
                        <summary className="cursor-pointer text-sm font-medium">
                            Run settings <span className="ml-2 font-normal text-muted-foreground">
                                {settings.headless ? 'Headless' : 'Headed'} · {settings.screenshotMode === 'FAILURE' ? 'Screenshots on failure' : settings.screenshotMode === 'ALL' ? 'Screenshots every step' : 'Screenshots off'}
                            </span>
                        </summary>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            <label className="text-sm">Browser
                                <select className={field} value={settings.headless ? 'headless' : 'headed'}
                                    onChange={e => setSettings({ ...settings, headless: e.target.value === 'headless', inspectionSeconds: 0 })}>
                                    <option value="headless">Headless</option><option value="headed">Headed</option>
                                </select>
                            </label>
                            {!walletOnly && !settings.headless && <label className="text-sm">Keep browser open after completion
                                <select className={field} value={settings.inspectionSeconds}
                                    onChange={e => setSettings({ ...settings, inspectionSeconds: Number(e.target.value) })}>
                                    <option value={0}>Close automatically</option><option value={30}>30 seconds</option>
                                    <option value={60}>60 seconds</option><option value={120}>120 seconds</option>
                                </select>
                            </label>}
                            <label className="text-sm">Screenshots
                                <select className={field} value={settings.screenshotMode}
                                    onChange={e => setSettings({ ...settings, screenshotMode: e.target.value as Required<RunSettings>['screenshotMode'] })}>
                                    <option value="FAILURE">On failure</option><option value="ALL">Every step</option><option value="OFF">Off</option>
                                </select>
                            </label>
                            <label className="text-sm">Video
                                <select className={field} value={!settings.captureVideo ? 'OFF' : settings.retainVideoOnFailure ? 'FAILURE' : 'ALL'}
                                    onChange={e => setSettings({ ...settings, captureVideo: e.target.value !== 'OFF', retainVideoOnFailure: e.target.value === 'FAILURE' })}>
                                    <option value="FAILURE">On failure</option><option value="ALL">Every run</option><option value="OFF">Off</option>
                                </select>
                            </label>
                            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={settings.captureLogs}
                                onChange={e => setSettings({ ...settings, captureLogs: e.target.checked })} /> Capture step logs</label>
                            {!walletOnly && <><label className="text-sm">Storefront language
                                <select className={field} value={locale} onChange={e => setLocale(e.target.value)}>
                                    <option value="en">English</option><option value="zh">Chinese</option>
                                </select>
                            </label>
                            <label className="text-sm">BCRS product count
                                <input className={field} type="number" min={1} max={25} value={productCount} onChange={e => setProductCount(Number(e.target.value))} />
                            </label>
                            </>}
                            {batchSteps.some(step => step.actionCode.includes('BCRS')) && <label className="text-sm">BCRS MP numbers (optional)
                                <input className={field} value={mpCodes} onChange={e => setMpCodes(e.target.value)} />
                            </label>}
                        </div>
                        {hasCartOptions && (
                            <div className="mt-4 grid gap-3 border-t pt-3 sm:grid-cols-2">
                                {(['add', 'increase', 'decrease', 'remove'] as const).map(key => (
                                    <label key={key} className="flex items-center gap-2 text-sm capitalize">
                                        <input type="checkbox" checked={cart[key]}
                                            onChange={e => setCart({ ...cart, [key]: e.target.checked })} /> {key}
                                    </label>
                                ))}
                                {(['addQty', 'increaseQty', 'decreaseQty'] as const).map((key, index) => (
                                    <label key={key} className="text-sm">{['Add quantity', 'Increase to quantity', 'Decrease to quantity'][index]}
                                        <input className={field} type="number" min={1} max={25} value={cart[key]}
                                            onChange={e => setCart({ ...cart, [key]: Number(e.target.value) })} />
                                    </label>
                                ))}
                                <label className="text-sm">Collection
                                    <select className={field} value={cart.collection} onChange={e => setCart({ ...cart, collection: e.target.value })}>
                                        <option value="home">Home delivery</option><option value="arrival">Arrival</option><option value="departure">Departure</option>
                                    </select>
                                </label>
                                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cart.placeOrder}
                                    onChange={e => { setCart({ ...cart, placeOrder: e.target.checked }); setConfirmed(false); }} /> Place order</label>
                            </div>
                        )}
                    </details>
                    {!hasWallet && selected.length === 1 && selected[0] === suite && (
                        <div className="flex flex-wrap items-center gap-3">
                            <button type="button" className="text-sm text-primary underline" disabled={saveDefaults.isPending || !targets.data}
                                onClick={() => saveDefaults.mutate()}>Save as suite defaults</button>
                            {saveDefaults.isSuccess && <span role="status" className="text-sm">Defaults saved</span>}
                            {saveDefaults.isError && <span role="alert" className="text-sm text-rose-500">{saveDefaults.error.message}</span>}
                        </div>
                    )}
                    {requiresConfirmation && (
                        <label className="flex gap-2 rounded-lg border border-amber-500/40 p-3 text-sm">
                            <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
                            I reviewed the steps that can change data in the selected environment.
                        </label>
                    )}
                    {run.isError && <p role="alert" className="text-sm text-rose-500">{run.error.message}</p>}
                    <button type="submit" disabled={!canRun} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                        <Play className="h-4 w-4" /> {run.isPending ? 'Queuing…' : selected.length > 1 ? `Run ${selected.length} suites` : 'Run suite'}
                    </button>
                    {!hasWallet && selected.length === 1 && selected[0] === suite && productReady && <Link className="ml-4 text-sm text-primary hover:underline" to="/automation/scheduler"
                        state={{ suiteCode: suite, runSettings: { ...runOptions, cartPlaceOrder: false } }}>Schedule this suite</Link>}
                </fieldset>
            </form>
            {createOpen && <SuiteBuilder onClose={() => setCreateOpen(false)} />}
            {editSuite && editSteps && <SuiteBuilder key={editSuite.suiteCode} onClose={() => setEditCode(null)}
                initial={{ suiteName: editSuite.suiteName, suiteCode: editSuite.suiteCode, steps: editSteps }} />}
        </main>
    );
}
