import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, BadgePercent, Eye, Play, RefreshCw } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { useApp } from '../../components/AppContext';
import { HubEnvironmentCard } from '../../api/systemApi';
import { HacFilePayload } from '../../api/hacFileApi';
import {
    getPromoNotifyDocuments,
    getPromoNotifyEmails,
    previewPromoNotify,
    PromoNotifyPayload,
    PromoNotifyType,
    promoPdfUrl,
    runPromoNotify
} from '../../api/promoNotifyApi';

const LANG_OPTIONS = ['en', 'zh'] as const;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

export const PromoNotify: React.FC = () => {
    const { activeEnv } = useApp();
    const env = activeEnv?.id || 'local';
    const hacFromEnv = (activeEnv as HubEnvironmentCard | null)?.hac_url || '';
    const [searchParams] = useSearchParams();

    const [emailTypes, setEmailTypes] = useState<PromoNotifyType[]>([]);
    const [docTypes, setDocTypes] = useState<PromoNotifyType[]>([]);
    const [selectedEmails, setSelectedEmails] = useState<string[]>([]);
    const [selectedDocs, setSelectedDocs] = useState<string[]>(['ACK_SLIP', 'INDIVIDUAL_PICK_SLIP']);
    const [langs, setLangs] = useState<string[]>(['en', 'zh']);
    const [forceEnableEmail, setForceEnableEmail] = useState(true);
    const [headless, setHeadless] = useState(true);
    const [waitSeconds, setWaitSeconds] = useState(20);
    const [baseStoreUid, setBaseStoreUid] = useState('cag');
    const [testerEmail, setTesterEmail] = useState('');
    const [orderCode, setOrderCode] = useState(() => (searchParams.get('order') || '').trim());
    const [hacUrl, setHacUrl] = useState('');
    const [script, setScript] = useState('');
    const [output, setOutput] = useState('Select emails and slips, enter a tester inbox, then Dry run or Send.');
    const [files, setFiles] = useState<HacFilePayload[]>([]);
    const [previewFile, setPreviewFile] = useState<HacFilePayload | null>(null);
    const [pickedOrder, setPickedOrder] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        Promise.all([getPromoNotifyEmails(), getPromoNotifyDocuments()])
            .then(([emails, docs]) => {
                setEmailTypes(emails);
                setDocTypes(docs);
                setSelectedEmails(emails.map(item => item.id));
            })
            .catch(error => toast.error('Promo types', parseError(error)));
    }, []);

    useEffect(() => {
        setHacUrl(hacFromEnv);
    }, [hacFromEnv]);

    const payload = (send: boolean): PromoNotifyPayload => ({
        env,
        hacUrl: hacUrl.trim() || undefined,
        dryRun: !send,
        commit: send,
        forceEnableEmail,
        restoreNonProdAfterSend: true,
        generatePdfs: send,
        presign: true,
        headless,
        waitSeconds,
        orderScan: 80,
        baseStoreUid,
        testerEmail: testerEmail.trim(),
        orderCode: orderCode.trim(),
        emails: selectedEmails,
        documents: selectedDocs,
        langs
    });

    const toggle = (id: string, list: string[], setList: (next: string[]) => void) => {
        setList(list.includes(id) ? list.filter(item => item !== id) : [...list, id]);
    };

    const preview = async () => {
        setBusy(true);
        try {
            const result = await previewPromoNotify(payload(false));
            setScript(result.script || '');
            setOutput(`Preview ready for ${result.hacUrl}\nTESTER=${result.testerEmail || '(required on Send)'}\nORDER=${result.orderCode || '(latest eligible)'}`);
            toast.success('Script mapped', result.hacUrl);
        } catch (error) {
            toast.error('Preview failed', parseError(error));
        } finally {
            setBusy(false);
        }
    };

    const run = async (send: boolean) => {
        if (selectedEmails.length === 0 && selectedDocs.length === 0) {
            toast.error('Select at least one email or slip');
            return;
        }
        if (send) {
            if (!EMAIL_RE.test(testerEmail.trim())) {
                toast.error('Provide a tester email', 'Send always uses this inbox, never the shopper.');
                return;
            }
            if (!window.confirm('Send for real: HAC starts the Hybris email/PDF generators and SendGrid can deliver to the tester inbox. Continue?')) {
                return;
            }
        }
        setBusy(true);
        setFiles([]);
        setPreviewFile(null);
        setOutput(send
            ? `SEND on ${hacUrl || hacFromEnv || env} — tester ${testerEmail.trim()}…`
            : `DRY RUN on ${hacUrl || hacFromEnv || env} — looking up the order, nothing will be sent.`);
        try {
            const result = await runPromoNotify(payload(send));
            setScript(result.script || script);
            setPickedOrder(result.orderCode || '');
            setFiles(result.files || []);
            if (result.ok) {
                setOutput(result.output || 'HAC finished with empty output.');
                toast.success(send ? 'Finished — check tester inbox / PDFs' : 'Dry run finished', result.orderCode || result.hacUrl);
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

    const previewUrl = previewFile ? promoPdfUrl(previewFile) : '';

    return (
        <div className="space-y-4">
            <div>
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                    <BadgePercent className="w-5 h-5 text-primary" />
                    Promo emails and slips
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                    Sends the listed promo templates to your tester inbox (never the shopper).
                    Leave ORDER_CODE blank to use the newest order that can support every selected type.
                    ACK and individual pick slips generate, then show the S3 path and a preview when a signed URL exists.
                </p>
            </div>

            <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 items-start">
                <div className="space-y-4">
                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-bold">Promo emails</h3>
                            <button
                                type="button"
                                className="text-[10px] font-semibold text-primary"
                                onClick={() => setSelectedEmails(selectedEmails.length === emailTypes.length ? [] : emailTypes.map(item => item.id))}
                            >
                                {selectedEmails.length === emailTypes.length ? 'Clear' : 'Select all'}
                            </button>
                        </div>
                        <div className="grid sm:grid-cols-1 gap-2">
                            {emailTypes.map(type => (
                                <label key={type.id} className="flex items-start gap-2 text-xs border rounded-lg px-2 py-2">
                                    <input
                                        type="checkbox"
                                        checked={selectedEmails.includes(type.id)}
                                        onChange={() => toggle(type.id, selectedEmails, setSelectedEmails)}
                                        className="mt-0.5"
                                    />
                                    <span>
                                        <span className="font-semibold">{type.label}</span>
                                        <span className="block text-[10px] font-mono text-muted-foreground">{type.id}</span>
                                        <span className="block text-[10px] text-muted-foreground">{type.needs}</span>
                                        {type.populate && (
                                            <span className="block text-[10px] text-emerald-800">{type.populate}</span>
                                        )}
                                    </span>
                                </label>
                            ))}
                        </div>
                    </section>

                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <h3 className="text-sm font-bold">Promo slips</h3>
                        {docTypes.map(type => (
                            <label key={type.id} className="flex items-start gap-2 text-xs border rounded-lg px-2 py-2">
                                <input
                                    type="checkbox"
                                    checked={selectedDocs.includes(type.id)}
                                    onChange={() => toggle(type.id, selectedDocs, setSelectedDocs)}
                                    className="mt-0.5"
                                />
                                <span>
                                    <span className="font-semibold">{type.label}</span>
                                    <span className="block text-[10px] font-mono text-muted-foreground">{type.id}</span>
                                    <span className="block text-[10px] text-muted-foreground">{type.needs}</span>
                                    {type.populate && (
                                        <span className="block text-[10px] text-emerald-800">{type.populate}</span>
                                    )}
                                </span>
                            </label>
                        ))}
                    </section>

                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <h3 className="text-sm font-bold">Order and tester inbox</h3>
                        <label className="space-y-1 block">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Tester email (required to Send)</span>
                            <input
                                value={testerEmail}
                                onChange={e => setTesterEmail(e.target.value)}
                                placeholder="you@company.com"
                                className="w-full p-2 text-xs border rounded-lg font-mono"
                            />
                        </label>
                        <label className="space-y-1 block">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">ORDER_CODE (optional)</span>
                            <input
                                value={orderCode}
                                onChange={e => setOrderCode(e.target.value)}
                                placeholder="blank = newest order that matches all selected types"
                                className="w-full p-2 text-xs border rounded-lg font-mono"
                            />
                        </label>
                        {pickedOrder && (
                            <p className="text-[11px] font-mono">Used order: {pickedOrder}</p>
                        )}
                        <p className="flex items-start gap-2 text-[11px] text-muted-foreground bg-muted/40 border rounded-lg px-2 py-2">
                            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                            Latest-order matching is AND: one order must support every checked email and slip.
                            ShopTogether templates need a WeShop order; landside needs a LANDSIDE consignment; refund needs a return.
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
                                    <input
                                        type="checkbox"
                                        checked={langs.includes(iso)}
                                        onChange={() => setLangs(prev => prev.includes(iso)
                                            ? (prev.length === 1 ? prev : prev.filter(item => item !== iso))
                                            : [...prev, iso])}
                                    />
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
                            Headless Playwright (leave on — this Mac SIGKILLs headed bundled Chromium)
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
                                disabled={busy}
                                onClick={() => void run(false)}
                                className="px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                            >
                                {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                                {busy ? 'Running HAC…' : "Dry run (won't send)"}
                            </button>
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => void run(true)}
                                className="px-3 py-2 bg-rose-600 text-white text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                            >
                                Send emails + generate slips
                            </button>
                        </div>
                    </section>
                </div>

                <div className="space-y-4">
                    <section className="border rounded-xl bg-card p-4 space-y-2">
                        <h3 className="text-sm font-bold">PDFs</h3>
                        {files.length === 0 ? (
                            <p className="text-xs text-muted-foreground">None yet. Send generates ACK / pick slips and lists s3:// paths.</p>
                        ) : (
                            <ul className="space-y-2">
                                {files.map((file, index) => {
                                    const url = promoPdfUrl(file);
                                    return (
                                        <li key={`${file.kind}-${file.s3}-${index}`} className="border rounded-lg px-3 py-2 text-xs space-y-1">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-semibold">{(file.kind || 'PDF').replaceAll('_', ' ')}</span>
                                                <span className="text-[10px] text-emerald-700">on S3</span>
                                            </div>
                                            <p className="font-mono text-[10px] text-muted-foreground break-all">{file.name}</p>
                                            <p className="font-mono text-[10px] text-muted-foreground break-all">{file.s3}</p>
                                            {file.s3Folder && (
                                                <p className="font-mono text-[10px] text-muted-foreground break-all">folder={file.s3Folder}</p>
                                            )}
                                            {url ? (
                                                <button
                                                    type="button"
                                                    className="text-primary font-semibold"
                                                    onClick={() => setPreviewFile(file)}
                                                >
                                                    Show in UI
                                                </button>
                                            ) : (
                                                <span className="text-muted-foreground">Copy the s3:// path if the signed URL is empty</span>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                        {previewUrl && (
                            <iframe
                                title="PDF preview"
                                src={previewUrl}
                                className="w-full h-[480px] border rounded-lg bg-white"
                            />
                        )}
                    </section>
                    <section className="border rounded-xl bg-card p-4 space-y-2">
                        <h3 className="text-sm font-bold">HAC console</h3>
                        <pre className="text-[11px] whitespace-pre-wrap font-mono bg-muted/40 rounded-lg p-3 max-h-[280px] overflow-auto">{output}</pre>
                    </section>
                    <section className="border rounded-xl bg-card p-4 space-y-2">
                        <h3 className="text-sm font-bold">Mapped Groovy</h3>
                        <pre className="text-[10px] whitespace-pre font-mono bg-muted/40 rounded-lg p-3 max-h-[320px] overflow-auto">
                            {script || 'Click Preview Groovy to see tester email / order / templates mapped into the script.'}
                        </pre>
                    </section>
                </div>
            </div>
        </div>
    );
};
