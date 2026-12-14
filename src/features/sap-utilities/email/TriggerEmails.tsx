import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Mail, Play, Eye, AlertTriangle, RefreshCw } from 'lucide-react';
import { toast } from '../../../components/ui/Toast';
import { useApp } from '../../../components/AppContext';
import { HubEnvironmentCard } from '../../../api/systemApi';
import {
    getHacEmailTypes,
    HacEmailPayload,
    HacEmailType,
    previewHacEmails,
    runHacEmails
} from './hacEmailApi';

const LANG_OPTIONS = ['en', 'zh'] as const;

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

export const TriggerEmails: React.FC = () => {
    const { activeEnv } = useApp();
    const env = activeEnv?.id || 'local';
    const hacFromEnv = (activeEnv as HubEnvironmentCard | null)?.hac_url || '';
    const [searchParams] = useSearchParams();

    const [types, setTypes] = useState<HacEmailType[]>([]);
    const [selected, setSelected] = useState<string[]>(['LANDSIDE_REMINDER']);
    const [langs, setLangs] = useState<string[]>(['en', 'zh']);
    const [forceEnableEmail, setForceEnableEmail] = useState(true);
    const [headless, setHeadless] = useState(false);
    const [waitSeconds, setWaitSeconds] = useState(20);
    const [baseStoreUid, setBaseStoreUid] = useState('cag');
    const [orderCode, setOrderCode] = useState(() => (searchParams.get('order') || '').trim());
    const [cartCode, setCartCode] = useState('');
    const [consignmentCode, setConsignmentCode] = useState('');
    const [returnCode, setReturnCode] = useState('');
    const [shopTogetherId, setShopTogetherId] = useState('');
    const [productCode, setProductCode] = useState('');
    const [hacUrl, setHacUrl] = useState('');
    const [script, setScript] = useState('');
    const [output, setOutput] = useState('Pick email types, fill the codes, then Dry run (safe) or Send (real inbox).');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        getHacEmailTypes()
            .then(setTypes)
            .catch(error => toast.error('Email types', parseError(error)));
    }, []);

    useEffect(() => {
        setHacUrl(hacFromEnv);
    }, [hacFromEnv]);

    const neededFields = useMemo(() => {
        const fields = new Set<string>();
        for (const type of types) {
            if (selected.includes(type.id) || selected.includes('ALL')) {
                type.fields.forEach(field => fields.add(field));
            }
        }
        return fields;
    }, [types, selected]);

    const payload = (send: boolean): HacEmailPayload => ({
        env,
        hacUrl: hacUrl.trim() || undefined,
        dryRun: !send,
        commit: send,
        forceEnableEmail,
        restoreNonProdAfterSend: true,
        headless,
        waitSeconds,
        baseStoreUid,
        emails: selected,
        langs,
        orderCode: orderCode.trim(),
        cartCode: cartCode.trim(),
        shopTogetherId: shopTogetherId.trim(),
        productCode: productCode.trim(),
        consignmentCode: consignmentCode.trim(),
        returnCode: returnCode.trim()
    });

    const toggleEmail = (id: string) => {
        setSelected(prev => prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]);
    };

    const toggleLang = (iso: string) => {
        setLangs(prev => {
            if (prev.includes(iso)) {
                return prev.length === 1 ? prev : prev.filter(item => item !== iso);
            }
            return [...prev, iso];
        });
    };

    const preview = async () => {
        setBusy(true);
        try {
            const result = await previewHacEmails(payload(false));
            setScript(result.script || '');
            setOutput(`Preview ready for ${result.hacUrl}\nDRY_RUN=${result.dryRun} COMMIT=${result.commit}\nEMAILS=${(result.emails || []).join(', ')}`);
            toast.success('Script mapped', result.hacUrl);
        } catch (error) {
            toast.error('Preview failed', parseError(error));
        } finally {
            setBusy(false);
        }
    };

    const run = async (send: boolean) => {
        if (send && !window.confirm('Send for real: HAC commit stays on, Hybris starts the email process, and SendGrid can deliver. Continue?')) {
            return;
        }
        setBusy(true);
        setOutput(send
            ? `SEND on ${hacUrl || hacFromEnv || env} — starting email processes…`
            : `DRY RUN on ${hacUrl || hacFromEnv || env} — looking up the order, nothing will be sent.`);
        try {
            const result = await runHacEmails(payload(send));
            setScript(result.script || script);
            if (result.ok) {
                setOutput(result.output || 'HAC finished with empty output.');
                toast.success(send ? 'Send finished — check inbox / HAC process' : 'Dry run finished — nothing was sent', result.hacUrl);
            } else {
                setOutput(result.error || result.output || 'HAC run failed');
                toast.error('HAC run failed', result.error || 'See console');
            }
        } catch (error) {
            setOutput(parseError(error));
            toast.error('HAC run failed', parseError(error));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-4">
            <div>
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                    <Mail className="w-5 h-5 text-primary" />
                    Trigger emails
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                    Runs on the HAC of the header target ({activeEnv?.name || env}).
                    Dry run only prints what it would send. Send starts the real Hybris process and can hit SendGrid.
                </p>
            </div>

            <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 items-start">
                <div className="space-y-4">
                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-bold">Email types</h3>
                            <span className="text-[10px] font-mono text-muted-foreground">{selected.length} selected</span>
                        </div>
                        <div className="grid sm:grid-cols-2 gap-2">
                            {types.map(type => (
                                <label key={type.id} className="flex items-start gap-2 text-xs border rounded-lg px-2 py-2">
                                    <input
                                        type="checkbox"
                                        checked={selected.includes(type.id)}
                                        onChange={() => toggleEmail(type.id)}
                                        className="mt-0.5"
                                    />
                                    <span>
                                        <span className="font-semibold">{type.label}</span>
                                        <span className="block text-[10px] font-mono text-muted-foreground">{type.id}</span>
                                        <span className="block text-[10px] text-muted-foreground">{type.needs}</span>
                                    </span>
                                </label>
                            ))}
                        </div>
                    </section>

                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <h3 className="text-sm font-bold">Required inputs</h3>
                        <div className="grid sm:grid-cols-2 gap-2">
                            {neededFields.has('orderCode') && (
                                <Field label="ORDER_CODE" value={orderCode} onChange={setOrderCode} placeholder="C2609232003" />
                            )}
                            {neededFields.has('cartCode') && (
                                <Field label="CART_CODE" value={cartCode} onChange={setCartCode} placeholder="cart code" />
                            )}
                            {neededFields.has('consignmentCode') && (
                                <Field label="CONSIGNMENT_CODE" value={consignmentCode} onChange={setConsignmentCode} placeholder="LC2609232003" />
                            )}
                            {neededFields.has('returnCode') && (
                                <Field label="RETURN_CODE" value={returnCode} onChange={setReturnCode} placeholder="optional if order has a return" />
                            )}
                            {neededFields.has('shopTogetherId') && (
                                <Field label="SHOP_TOGETHER_ID" value={shopTogetherId} onChange={setShopTogetherId} />
                            )}
                            {neededFields.has('productCode') && (
                                <Field label="PRODUCT_CODE" value={productCode} onChange={setProductCode} placeholder="optional notify-me MP" />
                            )}
                        </div>
                        {neededFields.size === 0 && (
                            <p className="text-xs text-muted-foreground">Select an email type to see its required codes.</p>
                        )}
                    </section>

                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <h3 className="text-sm font-bold">Run options</h3>
                        <div className="grid sm:grid-cols-2 gap-2 text-[11px]">
                            <div className="border rounded-lg p-2 bg-muted/40">
                                <p className="font-bold">Dry run</p>
                                <p className="text-muted-foreground mt-1">Finds the order / consignment and prints <span className="font-mono">DRY_RUN: would start …</span>. No email process. Inbox stays empty. Safe.</p>
                            </div>
                            <div className="border border-rose-200 rounded-lg p-2 bg-rose-50">
                                <p className="font-bold text-rose-800">Send</p>
                                <p className="text-rose-800/80 mt-1">Turns HAC commit on, starts the Hybris email process, and SendGrid can deliver. Use this when you want the mail.</p>
                            </div>
                        </div>
                        <p className="text-[11px] text-muted-foreground font-mono">
                            env={env} · HAC={hacUrl || hacFromEnv || '(from env)'}
                        </p>
                        <label className="block space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">HAC URL (override)</span>
                            <input
                                value={hacUrl}
                                onChange={e => setHacUrl(e.target.value)}
                                className="w-full p-2 text-xs border rounded-lg font-mono"
                                placeholder="https://localhost:9002/hac"
                            />
                        </label>
                        <div className="flex flex-wrap gap-3 text-xs">
                            {LANG_OPTIONS.map(iso => (
                                <label key={iso} className="flex items-center gap-1">
                                    <input type="checkbox" checked={langs.includes(iso)} onChange={() => toggleLang(iso)} />
                                    {iso}
                                </label>
                            ))}
                        </div>
                        <label className="flex items-center gap-2 text-xs">
                            <input type="checkbox" checked={forceEnableEmail} onChange={e => setForceEnableEmail(e.target.checked)} />
                            Force enable email (flip BaseStore.nonProductionEnvironment for the send)
                        </label>
                        <label className="flex items-center gap-2 text-xs">
                            <input type="checkbox" checked={headless} onChange={e => setHeadless(e.target.checked)} />
                            Headless Playwright
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                            <label className="space-y-1">
                                <span className="text-[10px] font-bold uppercase text-muted-foreground">WAIT_SECONDS</span>
                                <input
                                    type="number"
                                    min={5}
                                    max={120}
                                    value={waitSeconds}
                                    onChange={e => setWaitSeconds(Number(e.target.value) || 20)}
                                    className="w-full p-2 text-xs border rounded-lg"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="text-[10px] font-bold uppercase text-muted-foreground">BASE_STORE_UID</span>
                                <input
                                    value={baseStoreUid}
                                    onChange={e => setBaseStoreUid(e.target.value)}
                                    className="w-full p-2 text-xs border rounded-lg font-mono"
                                />
                            </label>
                        </div>
                        <p className="flex items-start gap-2 text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2 py-2">
                            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                            Landside reminder only runs if the order has a LANDSIDE consignment (or you paste that CONSIGNMENT_CODE). Home-delivery orders will print SKIP.
                        </p>
                        <div className="flex flex-wrap gap-2">
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => void preview()}
                                className="px-3 py-2 border text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                            >
                                <Eye className="w-3.5 h-3.5" />
                                Preview Groovy
                            </button>
                            <button
                                type="button"
                                disabled={busy || selected.length === 0}
                                onClick={() => void run(false)}
                                className="px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                            >
                                {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                                {busy ? 'Running HAC…' : "Dry run (won't send)"}
                            </button>
                            <button
                                type="button"
                                disabled={busy || selected.length === 0}
                                onClick={() => void run(true)}
                                className="px-3 py-2 bg-rose-600 text-white text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                            >
                                Send emails
                            </button>
                        </div>
                    </section>
                </div>

                <div className="space-y-4">
                    <section className="border rounded-xl bg-card p-4 space-y-2">
                        <h3 className="text-sm font-bold">HAC console</h3>
                        <pre className="text-[11px] whitespace-pre-wrap font-mono bg-muted/40 rounded-lg p-3 max-h-[280px] overflow-auto">{output}</pre>
                    </section>
                    <section className="border rounded-xl bg-card p-4 space-y-2">
                        <h3 className="text-sm font-bold">Mapped Groovy</h3>
                        <pre className="text-[10px] whitespace-pre font-mono bg-muted/40 rounded-lg p-3 max-h-[420px] overflow-auto">
                            {script || 'Click Preview Groovy to see ORDER_CODE / EMAILS / DRY_RUN mapped into the script.'}
                        </pre>
                    </section>
                </div>
            </div>
        </div>
    );
};

function Field({
    label,
    value,
    onChange,
    placeholder
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
}) {
    return (
        <label className="space-y-1 block">
            <span className="text-[10px] font-bold uppercase text-muted-foreground">{label}</span>
            <input
                value={value}
                onChange={e => onChange(e.target.value)}
                placeholder={placeholder}
                className="w-full p-2 text-xs border rounded-lg font-mono"
            />
        </label>
    );
}
