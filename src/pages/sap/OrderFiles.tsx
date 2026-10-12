import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Copy, Eye, FileText, Play, RefreshCw, AlertTriangle } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { useApp } from '../../components/AppContext';
import { HubEnvironmentCard } from '../../api/systemApi';
import {
    HacFilePayload,
    HacFileRequest,
    LAST_LMS_ORDER_KEY,
    previewHacFiles,
    runHacFiles
} from '../../api/hacFileApi';
import { LmsFileList } from '../../components/lms/LmsFilePopup';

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
        /* keep */
    }
    return text;
}

async function copyText(label: string, value?: string) {
    const text = (value || '').trim();
    if (!text) {
        toast.error('Nothing to copy', label);
        return;
    }
    await navigator.clipboard.writeText(text);
    toast.success('Copied', label);
}

function parseKinds(raw: string | null): {
    xml: boolean;
    txt: boolean;
    cdi: boolean;
    returnXml: boolean;
    returnTxt: boolean;
    shopTogether: boolean;
    customer: boolean;
    master: boolean;
    merchant: boolean;
} | null {
    if (!raw) {
        return null;
    }
    const parts = new Set(raw.toLowerCase().split(/[,\s]+/).filter(Boolean));
    if (parts.size === 0) {
        return null;
    }
    const cdi = parts.has('cdi');
    return {
        xml: parts.has('xml'),
        txt: parts.has('txt'),
        cdi,
        returnXml: parts.has('returnxml') || parts.has('refundxml'),
        returnTxt: parts.has('returntxt') || parts.has('refundtxt'),
        shopTogether: parts.has('shoptogether') || cdi,
        customer: parts.has('customer'),
        master: parts.has('master') || parts.has('mastersales'),
        merchant: parts.has('merchant') || parts.has('merchantsales')
    };
}

export const OrderFiles: React.FC = () => {
    const { activeEnv } = useApp();
    const env = activeEnv?.id || 'local';
    const hacFromEnv = (activeEnv as HubEnvironmentCard | null)?.hac_url || '';
    const [searchParams] = useSearchParams();
    const kinds = parseKinds(searchParams.get('kinds'));
    const queryOrder = (searchParams.get('order') || '').trim();

    const [orderCode, setOrderCode] = useState(
        queryOrder || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(LAST_LMS_ORDER_KEY) || '' : '')
    );
    const [includeXml, setIncludeXml] = useState(kinds ? kinds.xml : true);
    const [includeTxt, setIncludeTxt] = useState(kinds ? kinds.txt : true);
    const [includeCdi, setIncludeCdi] = useState(kinds ? kinds.cdi : true);
    const [includeReturnXml, setIncludeReturnXml] = useState(kinds ? kinds.returnXml : true);
    const [includeReturnTxt, setIncludeReturnTxt] = useState(kinds ? kinds.returnTxt : true);
    const [includeShopTogether, setIncludeShopTogether] = useState(kinds ? kinds.shopTogether : true);
    const [includeCustomerFile, setIncludeCustomerFile] = useState(kinds ? kinds.customer : false);
    const [includeMasterSales, setIncludeMasterSales] = useState(kinds ? kinds.master : true);
    const [includeMerchantSales, setIncludeMerchantSales] = useState(kinds ? kinds.merchant : true);
    const [forceGenerate, setForceGenerate] = useState(false);
    const [headless, setHeadless] = useState(false);
    const [hacUrl, setHacUrl] = useState('');
    const [files, setFiles] = useState<HacFilePayload[]>([]);
    const [output, setOutput] = useState('Enter an order code. Find lists LMS XML/TXT/CDI and builds Master/Merchant sales rows for this order.');
    const [busy, setBusy] = useState(false);
    const autoRan = useRef(false);

    useEffect(() => {
        setHacUrl(hacFromEnv);
    }, [hacFromEnv]);

    useEffect(() => {
        if (queryOrder) {
            setOrderCode(queryOrder);
        }
        if (kinds) {
            setIncludeXml(kinds.xml);
            setIncludeTxt(kinds.txt);
            setIncludeCdi(kinds.cdi);
            setIncludeReturnXml(kinds.returnXml);
            setIncludeReturnTxt(kinds.returnTxt);
            setIncludeShopTogether(kinds.shopTogether);
            setIncludeCustomerFile(kinds.customer);
            setIncludeMasterSales(kinds.master);
            setIncludeMerchantSales(kinds.merchant);
        }
    }, [queryOrder, searchParams]);

    const payload = (generate: boolean, overrides: Partial<HacFileRequest> = {}): HacFileRequest => ({
        env,
        hacUrl: hacUrl.trim() || undefined,
        orderCode: orderCode.trim(),
        includeXml,
        includeTxt,
        includeCdi,
        includeReturnXml,
        includeReturnTxt,
        includeShopTogether,
        includeCustomerFile,
        includeMasterSales,
        includeMerchantSales,
        generateIfMissing: generate,
        forceGenerate: generate && forceGenerate,
        printContent: true,
        commit: generate,
        headless,
        ...overrides
    });

    const find = async (generate: boolean, overrides: Partial<HacFileRequest> = {}) => {
        const request = payload(generate, overrides);
        const order = request.orderCode.trim();
        if (!order) {
            toast.error('ORDER_CODE required');
            return;
        }
        if (generate && !window.confirm('Generate writes files to S3 and needs HAC commit. Continue?')) {
            return;
        }
        setBusy(true);
        setOutput(generate ? 'Generating missing files on HAC (commit on)…' : 'Finding XML / TXT / CDI / master / merchant sales on HAC…');
        try {
            sessionStorage.setItem(LAST_LMS_ORDER_KEY, order);
            const result = await runHacFiles(request);
            setFiles(result.files || []);
            if (result.ok) {
                setOutput(result.output || 'HAC finished.');
                toast.success(generate ? 'Generate finished' : 'Find finished', `${(result.files || []).length} file(s)`);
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

    useEffect(() => {
        if (autoRan.current) {
            return;
        }
        if (searchParams.get('auto') !== '1') {
            return;
        }
        const order = (queryOrder || orderCode).trim();
        if (!order) {
            return;
        }
        autoRan.current = true;
        void find(false, { orderCode: order });
    }, [queryOrder, orderCode, searchParams]);

    const preview = async () => {
        setBusy(true);
        try {
            const result = await previewHacFiles(payload(false));
            setOutput(`Preview mapped for ${result.hacUrl}\n\n${result.script || ''}`);
            toast.success('Groovy mapped', result.hacUrl);
        } catch (error) {
            toast.error('Preview failed', parseError(error));
        } finally {
            setBusy(false);
        }
    };

    const xmlOnly = () => {
        const flags = {
            includeXml: true,
            includeTxt: false,
            includeCdi: false,
            includeReturnXml: false,
            includeReturnTxt: false,
            includeShopTogether: false,
            includeCustomerFile: false,
            includeMasterSales: false,
            includeMerchantSales: false
        };
        setIncludeXml(true);
        setIncludeTxt(false);
        setIncludeCdi(false);
        setIncludeReturnXml(false);
        setIncludeReturnTxt(false);
        setIncludeShopTogether(false);
        setIncludeCustomerFile(false);
        setIncludeMasterSales(false);
        setIncludeMerchantSales(false);
        void find(false, flags);
    };

    return (
        <div className="space-y-4">
            <div>
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                    <FileText className="w-5 h-5 text-primary" />
                    Order files
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                    Paste an order number and Find. That runs HAC Groovy against the header env ({activeEnv?.name || env})
                    and prints LMS XML / TXT, CDI CSV, plus Master / Merchant sales rows for this order.
                </p>
            </div>

            <div className="grid lg:grid-cols-[340px_minmax(0,1fr)] gap-4 items-start">
                <div className="space-y-4">
                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <label className="block space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">ORDER_CODE</span>
                            <input
                                value={orderCode}
                                onChange={e => setOrderCode(e.target.value)}
                                onKeyDown={e => {
                                    if (e.key === 'Enter') {
                                        void find(false);
                                    }
                                }}
                                placeholder="C2609222004"
                                className="w-full p-2 text-xs border rounded-lg font-mono"
                            />
                        </label>
                        <div className="space-y-1 text-xs">
                            <label className="flex items-center gap-2"><input type="checkbox" checked={includeXml} onChange={e => setIncludeXml(e.target.checked)} /> XML</label>
                            <label className="flex items-center gap-2"><input type="checkbox" checked={includeTxt} onChange={e => setIncludeTxt(e.target.checked)} /> TXT</label>
                            <label className="flex items-center gap-2"><input type="checkbox" checked={includeCdi} onChange={e => setIncludeCdi(e.target.checked)} /> CDI</label>
                            <label className="flex items-center gap-2"><input type="checkbox" checked={includeReturnXml} onChange={e => setIncludeReturnXml(e.target.checked)} /> Refund XML</label>
                            <label className="flex items-center gap-2"><input type="checkbox" checked={includeReturnTxt} onChange={e => setIncludeReturnTxt(e.target.checked)} /> Refund TXT</label>
                            <label className="flex items-center gap-2"><input type="checkbox" checked={includeShopTogether} onChange={e => setIncludeShopTogether(e.target.checked)} /> ShopTogether CDI</label>
                            <label className="flex items-center gap-2"><input type="checkbox" checked={includeCustomerFile} onChange={e => setIncludeCustomerFile(e.target.checked)} /> Customer CDI</label>
                            <label className="flex items-center gap-2"><input type="checkbox" checked={includeMasterSales} onChange={e => setIncludeMasterSales(e.target.checked)} /> Master sales</label>
                            <label className="flex items-center gap-2"><input type="checkbox" checked={includeMerchantSales} onChange={e => setIncludeMerchantSales(e.target.checked)} /> Merchant sales</label>
                        </div>
                        <label className="block space-y-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">HAC URL</span>
                            <input value={hacUrl} onChange={e => setHacUrl(e.target.value)} className="w-full p-2 text-xs border rounded-lg font-mono" />
                        </label>
                        <label className="flex items-center gap-2 text-xs">
                            <input type="checkbox" checked={headless} onChange={e => setHeadless(e.target.checked)} />
                            Headless Playwright
                        </label>
                        <label className="flex items-center gap-2 text-xs">
                            <input type="checkbox" checked={forceGenerate} onChange={e => setForceGenerate(e.target.checked)} />
                            Force generate (even if file exists)
                        </label>
                        {forceGenerate && (
                            <p className="flex items-start gap-2 text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2 py-2">
                                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                                Generate writes to S3. HAC commit will be on. Date-range CDI restore can fail — check Backoffice after.
                            </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                            <button type="button" disabled={busy} onClick={() => void preview()} className="px-3 py-2 border text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1">
                                <Eye className="w-3.5 h-3.5" /> Preview
                            </button>
                            <button type="button" disabled={busy} onClick={() => void find(false)} className="px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1">
                                {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                                Find
                            </button>
                            <button type="button" disabled={busy} onClick={() => xmlOnly()} className="px-3 py-2 border text-xs font-bold rounded-lg disabled:opacity-40">
                                XML only
                            </button>
                            <button type="button" disabled={busy} onClick={() => void find(true)} className="px-3 py-2 bg-rose-600 text-white text-xs font-bold rounded-lg disabled:opacity-40">
                                Generate if missing
                            </button>
                        </div>
                    </section>
                    <section className="border rounded-xl bg-card p-4 space-y-2">
                        <h3 className="text-sm font-bold">Files {files.length ? `(${files.length})` : ''}</h3>
                        <p className="text-[11px] text-muted-foreground">Click a file. XML, TXT, CDI, and Master/Merchant sales open in a popup.</p>
                        <div className="max-h-[360px] overflow-auto">
                            <LmsFileList files={files} empty="None yet. Run Find." />
                        </div>
                    </section>
                </div>

                <div className="space-y-4">
                    <section className="border rounded-xl bg-card p-4 space-y-2">
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm font-bold">HAC log / Groovy preview</h3>
                            {output && (
                                <button type="button" onClick={() => void copyText('HAC output', output)} className="px-2 py-1 border text-[11px] font-bold rounded-lg inline-flex items-center gap-1">
                                    <Copy className="w-3 h-3" /> Copy
                                </button>
                            )}
                        </div>
                        <pre className="text-[10px] whitespace-pre-wrap font-mono bg-muted/40 rounded-lg p-3 max-h-[240px] overflow-auto">{output}</pre>
                    </section>
                </div>
            </div>
        </div>
    );
};
