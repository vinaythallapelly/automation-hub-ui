import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardCheck, Play, Square } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { useApp } from '../../components/AppContext';
import { HubEnvironmentCard } from '../../api/systemApi';
import {
    PROMOTION_APPROVAL_SUITES,
    PromotionApprovalReq1Payload,
    PromotionApprovalReq1Result,
    PromotionApprovalSuiteId,
    runPromotionApprovalSuite,
    screenshotHref
} from '../../api/promotionApprovalApi';

type RunMode = 'full' | 'single';

type SuiteRunRow = {
    suiteId: PromotionApprovalSuiteId;
    label: string;
    status: 'pending' | 'running' | 'passed' | 'failed' | 'skipped';
    result?: PromotionApprovalReq1Result;
    error?: string;
};

function parseError(error: unknown): string {
    if (!(error instanceof Error)) {
        return 'Request failed';
    }
    const text = error.message.trim();
    try {
        const json = JSON.parse(text) as { error?: string };
        if (json.error) {
            return json.error;
        }
    } catch {
        /* keep text */
    }
    return text;
}

export const PromotionMakerChecker: React.FC = () => {
    const { activeEnv } = useApp();
    const env = activeEnv?.id || 'local';
    const boFromEnv = (activeEnv as HubEnvironmentCard | null)?.backoffice_url
        || (activeEnv as HubEnvironmentCard | null)?.sap_commerce_url
        || '';

    const [mode, setMode] = useState<RunMode>('full');
    const [suiteId, setSuiteId] = useState<PromotionApprovalSuiteId>('req1');
    const [backofficeUrl, setBackofficeUrl] = useState('https://localhost:9002/backoffice');
    const [makerUsername, setMakerUsername] = useState('emp.promomaker');
    const [makerPassword, setMakerPassword] = useState('');
    const [ownerUsername, setOwnerUsername] = useState('emp.promoowner');
    const [ownerPassword, setOwnerPassword] = useState('');
    const [hacUsername, setHacUsername] = useState(
        env === 'local' || env === 'localhost' ? 'admin' : 'thallapelly.vinay'
    );
    const [hacPassword, setHacPassword] = useState(
        env === 'local' || env === 'localhost' ? 'nimda' : 'thallapelly.vinay'
    );
    const [couponPromoCode, setCouponPromoCode] = useState('');
    const [noCouponPromoCode, setNoCouponPromoCode] = useState('');
    const [resumeFrom, setResumeFrom] = useState('');
    const [seedViaHac, setSeedViaHac] = useState(true);
    const [headless, setHeadless] = useState(false);
    const [captureVideo, setCaptureVideo] = useState(true);
    const [stopOnFail, setStopOnFail] = useState(true);
    const [t1, setT1] = useState(true);
    const [t2, setT2] = useState(true);
    const [t4, setT4] = useState(true);
    const [busy, setBusy] = useState(false);
    const [rows, setRows] = useState<SuiteRunRow[]>([]);
    const cancelRef = useRef(false);

    const selectedSuite = useMemo(
        () => PROMOTION_APPROVAL_SUITES.find(suite => suite.id === suiteId) || PROMOTION_APPROVAL_SUITES[0],
        [suiteId]
    );

    useEffect(() => {
        if (env === 'local' || env === 'localhost') {
            setBackofficeUrl('https://localhost:9002/backoffice');
            setHacUsername('admin');
            setHacPassword('nimda');
            return;
        }
        setHacUsername('thallapelly.vinay');
        setHacPassword('thallapelly.vinay');
        if (boFromEnv && /backoffice/i.test(boFromEnv)) {
            setBackofficeUrl(boFromEnv);
        }
    }, [boFromEnv, env]);

    const buildPayload = (forSuite: PromotionApprovalSuiteId): PromotionApprovalReq1Payload => {
        const tests = forSuite === 'req1'
            ? [t1 ? 'T1' : '', t2 ? 'T2' : '', t4 ? 'T4' : ''].filter(Boolean)
            : [];
        return {
            env,
            backofficeUrl: backofficeUrl.trim() || undefined,
            makerUsername: makerUsername.trim() || undefined,
            makerPassword: makerPassword || undefined,
            ownerUsername: ownerUsername.trim() || undefined,
            ownerPassword: ownerPassword || undefined,
            hacUsername: hacUsername.trim() || undefined,
            hacPassword: hacPassword || undefined,
            couponPromoCode: couponPromoCode.trim() || undefined,
            noCouponPromoCode: noCouponPromoCode.trim() || undefined,
            seedViaHac: seedViaHac && !couponPromoCode.trim(),
            createPromos: false,
            submitForT4: true,
            headless,
            captureVideo,
            tests,
            resumeFrom: mode === 'single' ? (resumeFrom.trim() || undefined) : undefined
        };
    };

    const patchRow = (id: PromotionApprovalSuiteId, patch: Partial<SuiteRunRow>) => {
        setRows(prev => prev.map(row => (row.suiteId === id ? { ...row, ...patch } : row)));
    };

    const run = async () => {
        if (mode === 'single' && suiteId === 'req1') {
            const tests = [t1 ? 'T1' : '', t2 ? 'T2' : '', t4 ? 'T4' : ''].filter(Boolean);
            if (tests.length === 0) {
                toast.error('Select at least T1, T2, or T4');
                return;
            }
        }

        const plan = mode === 'full'
            ? PROMOTION_APPROVAL_SUITES
            : PROMOTION_APPROVAL_SUITES.filter(suite => suite.id === suiteId);

        setBusy(true);
        cancelRef.current = false;
        setRows(plan.map(suite => ({
            suiteId: suite.id,
            label: suite.label,
            status: 'pending'
        })));

        let failed = false;
        let lastCoupon = couponPromoCode.trim();
        let lastNoCoupon = noCouponPromoCode.trim();

        for (const suite of plan) {
            if (cancelRef.current) {
                patchRow(suite.id, { status: 'skipped' });
                continue;
            }
            if (failed && stopOnFail) {
                patchRow(suite.id, { status: 'skipped' });
                continue;
            }

            patchRow(suite.id, { status: 'running' });
            try {
                const payload = buildPayload(suite.id);
                if (mode === 'full') {
                    payload.couponPromoCode = lastCoupon || undefined;
                    payload.noCouponPromoCode = lastNoCoupon || undefined;
                    payload.seedViaHac = seedViaHac && !lastCoupon;
                    payload.resumeFrom = undefined;
                }
                const result = await runPromotionApprovalSuite(suite.id, payload);
                if (result.couponPromoCode) {
                    lastCoupon = result.couponPromoCode;
                    setCouponPromoCode(result.couponPromoCode);
                }
                if (result.noCouponPromoCode) {
                    lastNoCoupon = result.noCouponPromoCode;
                    setNoCouponPromoCode(result.noCouponPromoCode);
                }
                patchRow(suite.id, {
                    status: result.ok ? 'passed' : 'failed',
                    result,
                    error: result.error
                });
                if (!result.ok) {
                    failed = true;
                    toast.error(`${suite.label} failed`, result.error || 'See cases');
                } else {
                    toast.success(`${suite.label} passed`, result.runId || '');
                }
            } catch (error) {
                failed = true;
                const message = parseError(error);
                patchRow(suite.id, { status: 'failed', error: message });
                toast.error(`${suite.label} failed`, message);
            }
        }

        setBusy(false);
        if (!failed) {
            toast.success(mode === 'full' ? 'Full E2E passed' : 'Suite passed');
        }
    };

    const passedCount = rows.filter(row => row.status === 'passed').length;
    const failedCount = rows.filter(row => row.status === 'failed').length;

    return (
        <div className="space-y-4">
            <div>
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                    <ClipboardCheck className="w-5 h-5 text-primary" />
                    Promo Maker–Checker
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                    ISCCR-23944 — one place for Full E2E or a single story suite. Passwords stay in the run body
                    or env vars; blank local emp.promo* passwords default to uid.
                </p>
            </div>

            <section className="border rounded-xl bg-card p-4 space-y-3">
                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={() => setMode('full')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                            mode === 'full' ? 'bg-primary text-primary-foreground border-primary' : 'bg-background'
                        }`}
                    >
                        Full E2E ({PROMOTION_APPROVAL_SUITES.length} suites)
                    </button>
                    <button
                        type="button"
                        onClick={() => setMode('single')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                            mode === 'single' ? 'bg-primary text-primary-foreground border-primary' : 'bg-background'
                        }`}
                    >
                        Single suite
                    </button>
                </div>

                {mode === 'single' && (
                    <label className="block text-xs font-semibold">
                        Suite
                        <select
                            className="mt-1 w-full border rounded-lg px-2 py-1.5 text-sm"
                            value={suiteId}
                            onChange={event => setSuiteId(event.target.value as PromotionApprovalSuiteId)}
                        >
                            {PROMOTION_APPROVAL_SUITES.map(suite => (
                                <option key={suite.id} value={suite.id}>
                                    {suite.label}
                                </option>
                            ))}
                        </select>
                        <span className="mt-1 block font-normal text-muted-foreground">{selectedSuite.story}</span>
                    </label>
                )}

                <label className="block text-xs font-semibold">
                    Backoffice URL
                    <input
                        className="mt-1 w-full border rounded-lg px-2 py-1.5 text-sm font-mono"
                        value={backofficeUrl}
                        onChange={event => setBackofficeUrl(event.target.value)}
                    />
                </label>

                <div className="grid sm:grid-cols-2 gap-3">
                    <label className="block text-xs font-semibold">Maker uid
                        <input className="mt-1 w-full border rounded-lg px-2 py-1.5 text-sm font-mono"
                            value={makerUsername} onChange={event => setMakerUsername(event.target.value)} /></label>
                    <label className="block text-xs font-semibold">Maker password
                        <input type="password" className="mt-1 w-full border rounded-lg px-2 py-1.5 text-sm"
                            value={makerPassword} onChange={event => setMakerPassword(event.target.value)}
                            placeholder="blank = uid" /></label>
                    <label className="block text-xs font-semibold">Owner uid
                        <input className="mt-1 w-full border rounded-lg px-2 py-1.5 text-sm font-mono"
                            value={ownerUsername} onChange={event => setOwnerUsername(event.target.value)} /></label>
                    <label className="block text-xs font-semibold">Owner password
                        <input type="password" className="mt-1 w-full border rounded-lg px-2 py-1.5 text-sm"
                            value={ownerPassword} onChange={event => setOwnerPassword(event.target.value)}
                            placeholder="blank = uid" /></label>
                    <label className="block text-xs font-semibold">HAC admin uid
                        <input className="mt-1 w-full border rounded-lg px-2 py-1.5 text-sm font-mono"
                            value={hacUsername} onChange={event => setHacUsername(event.target.value)} /></label>
                    <label className="block text-xs font-semibold">HAC admin password
                        <input type="password" className="mt-1 w-full border rounded-lg px-2 py-1.5 text-sm"
                            value={hacPassword} onChange={event => setHacPassword(event.target.value)}
                            placeholder={env === 'local' || env === 'localhost' ? 'local default nimda' : 'dev/uat default thallapelly.vinay'} /></label>
                    <label className="block text-xs font-semibold">Coupon promo (resume)
                        <input className="mt-1 w-full border rounded-lg px-2 py-1.5 text-sm font-mono"
                            value={couponPromoCode} onChange={event => setCouponPromoCode(event.target.value)} /></label>
                    <label className="block text-xs font-semibold">Coupon-less promo (resume)
                        <input className="mt-1 w-full border rounded-lg px-2 py-1.5 text-sm font-mono"
                            value={noCouponPromoCode} onChange={event => setNoCouponPromoCode(event.target.value)} /></label>
                    {mode === 'single' && (
                        <label className="block text-xs font-semibold">Resume from case id
                            <input className="mt-1 w-full border rounded-lg px-2 py-1.5 text-sm font-mono"
                                value={resumeFrom} onChange={event => setResumeFrom(event.target.value)}
                                placeholder="e.g. R2-05" /></label>
                    )}
                </div>

                <div className="flex flex-wrap gap-4 text-xs">
                    <label className="flex items-center gap-2">
                        <input type="checkbox" checked={seedViaHac} onChange={event => setSeedViaHac(event.target.checked)} />
                        Seed via HAC
                    </label>
                    <label className="flex items-center gap-2">
                        <input type="checkbox" checked={headless} onChange={event => setHeadless(event.target.checked)} />
                        Headless
                    </label>
                    <label className="flex items-center gap-2">
                        <input type="checkbox" checked={captureVideo} onChange={event => setCaptureVideo(event.target.checked)} />
                        Record video
                    </label>
                    {mode === 'full' && (
                        <label className="flex items-center gap-2">
                            <input type="checkbox" checked={stopOnFail} onChange={event => setStopOnFail(event.target.checked)} />
                            Stop on first failure
                        </label>
                    )}
                    {mode === 'single' && suiteId === 'req1' && (
                        <>
                            <label className="flex items-center gap-2">
                                <input type="checkbox" checked={t1} onChange={event => setT1(event.target.checked)} /> T1 Maker coupon
                            </label>
                            <label className="flex items-center gap-2">
                                <input type="checkbox" checked={t2} onChange={event => setT2(event.target.checked)} /> T2 Maker coupon-less
                            </label>
                            <label className="flex items-center gap-2">
                                <input type="checkbox" checked={t4} onChange={event => setT4(event.target.checked)} /> T4 Owner submitted
                            </label>
                        </>
                    )}
                </div>

                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => void run()}
                        className="inline-flex items-center gap-2 bg-primary text-primary-foreground text-sm font-semibold px-3 py-2 rounded-lg disabled:opacity-50"
                    >
                        <Play className="w-4 h-4" />
                        {busy
                            ? 'Running…'
                            : mode === 'full'
                                ? 'Run Full E2E'
                                : `Run: ${selectedSuite.label}`}
                    </button>
                    {busy && (
                        <button
                            type="button"
                            onClick={() => { cancelRef.current = true; }}
                            className="inline-flex items-center gap-2 border text-sm font-semibold px-3 py-2 rounded-lg"
                        >
                            <Square className="w-4 h-4" />
                            Skip remaining
                        </button>
                    )}
                </div>
            </section>

            {rows.length > 0 && (
                <section className="border rounded-xl bg-card p-4 space-y-3">
                    <p className="text-sm font-semibold">
                        Results — {passedCount} passed · {failedCount} failed
                        {busy ? ' · running…' : ''}
                    </p>
                    <ul className="space-y-3">
                        {rows.map(row => (
                            <li key={row.suiteId} className="border rounded-lg p-3 space-y-1">
                                <div className="flex flex-wrap items-center gap-2 text-sm">
                                    <span className="font-semibold">{row.label}</span>
                                    <span className={`text-xs px-2 py-0.5 rounded-full border ${
                                        row.status === 'passed' ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                            : row.status === 'failed' ? 'bg-red-50 text-red-800 border-red-200'
                                                : row.status === 'running' ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                    : 'bg-muted text-muted-foreground'
                                    }`}>
                                        {row.status}
                                    </span>
                                    {row.result?.runId && (
                                        <span className="text-xs font-mono text-muted-foreground">{row.result.runId}</span>
                                    )}
                                </div>
                                {row.error && <p className="text-xs text-red-700">{row.error}</p>}
                                {row.result && (
                                    <>
                                        <p className="text-xs">
                                            Coupon {row.result.couponPromoCode || '—'} · No coupon {row.result.noCouponPromoCode || '—'}
                                        </p>
                                        <ul className="text-xs space-y-0.5">
                                            {(row.result.cases || []).map(item => (
                                                <li key={`${row.suiteId}-${item.id}`}>
                                                    <span className="font-semibold">{item.id}</span>{' '}
                                                    {item.ok ? 'OK' : 'FAIL'} — {item.detail || item.summary}
                                                </li>
                                            ))}
                                        </ul>
                                        <div className="flex flex-wrap gap-2">
                                            {(row.result.screenshots || []).map(path => (
                                                <a key={path} href={screenshotHref(path)} target="_blank" rel="noreferrer"
                                                    className="text-xs text-primary underline">{path}</a>
                                            ))}
                                        </div>
                                        {(row.result.videos || []).map(path => (
                                            <video key={path} controls className="w-full max-w-3xl rounded-lg border bg-black"
                                                src={screenshotHref(path)} />
                                        ))}
                                    </>
                                )}
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    );
};
