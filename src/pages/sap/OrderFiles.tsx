import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Copy, Eye, FileText, Play, RefreshCw, AlertTriangle, Trash2 } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { useApp } from '../../components/AppContext';
import { HubEnvironmentCard } from '../../api/systemApi';
import {
    HacFilePayload,
    HacFileRequest,
    LAST_LMS_ORDER_KEY,
    OrderFileHistoryEntry,
    clearOrderFileHistory,
    deleteOrderFileHistory,
    getOrderFileHistory,
    listOrderFileHistory,
    previewHacFiles,
    runHacFiles
} from '../../api/hacFileApi';
import { LmsFileList, LmsFilePopup } from '../../components/lms/LmsFilePopup';
import { displayName, fileHeading, s3Trail } from '../../components/lms/lmsFileMeta';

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
    returnCdi: boolean;
    shopTogether: boolean;
    shopTogetherRefund: boolean;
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
    const shopTogether = parts.has('shoptogether') || parts.has('stsales') || cdi;
    return {
        xml: parts.has('xml'),
        txt: parts.has('txt'),
        cdi: cdi || parts.has('iscsales') || parts.has('salescdi'),
        returnXml: parts.has('returnxml') || parts.has('refundxml'),
        returnTxt: parts.has('returntxt') || parts.has('refundtxt'),
        returnCdi: cdi || parts.has('refundcdi') || parts.has('iscrefund') || parts.has('returncdi'),
        shopTogether,
        shopTogetherRefund: parts.has('strefund') || parts.has('shoptogetherrefund') || shopTogether,
        customer: parts.has('customer'),
        master: parts.has('master') || parts.has('mastersales'),
        merchant: parts.has('merchant') || parts.has('merchantsales')
    };
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
    return (
        <label className="flex items-center gap-2 min-h-[28px]">
            <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
            <span>{label}</span>
        </label>
    );
}

function DateRange({
    from,
    to,
    onFrom,
    onTo,
    hint
}: {
    from: string;
    to: string;
    onFrom: (value: string) => void;
    onTo: (value: string) => void;
    hint: string;
}) {
    return (
        <div className="space-y-1">
            <div className="grid grid-cols-2 gap-2">
                <label className="space-y-0.5">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground">From</span>
                    <input type="date" value={from} onChange={e => onFrom(e.target.value)} className="w-full p-1.5 text-xs border rounded-lg font-mono" />
                </label>
                <label className="space-y-0.5">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground">To</span>
                    <input type="date" value={to} onChange={e => onTo(e.target.value)} className="w-full p-1.5 text-xs border rounded-lg font-mono" />
                </label>
            </div>
            <p className="text-[10px] text-muted-foreground leading-snug">{hint}</p>
        </div>
    );
}

function FilePair({
    left,
    right,
    note,
    children
}: {
    left: React.ReactNode;
    right: React.ReactNode;
    note?: string;
    children?: React.ReactNode;
}) {
    return (
        <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-2">
                {left}
                {right}
            </div>
            {note && <p className="text-[10px] text-muted-foreground leading-snug">{note}</p>}
            {children}
        </div>
    );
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
    const [includeReturnCdi, setIncludeReturnCdi] = useState(kinds ? kinds.returnCdi : true);
    const [includeShopTogether, setIncludeShopTogether] = useState(kinds ? kinds.shopTogether : true);
    const [includeShopTogetherRefund, setIncludeShopTogetherRefund] = useState(kinds ? kinds.shopTogetherRefund : true);
    const [includeCustomerFile, setIncludeCustomerFile] = useState(kinds ? kinds.customer : false);
    const [includeMasterSales, setIncludeMasterSales] = useState(kinds ? kinds.master : true);
    const [includeMerchantSales, setIncludeMerchantSales] = useState(kinds ? kinds.merchant : true);
    const [txtFromDate, setTxtFromDate] = useState('');
    const [txtToDate, setTxtToDate] = useState('');
    const [cdiFromDate, setCdiFromDate] = useState('');
    const [cdiToDate, setCdiToDate] = useState('');
    const [masterFromDate, setMasterFromDate] = useState('');
    const [masterToDate, setMasterToDate] = useState('');
    const [forceGenerate, setForceGenerate] = useState(false);
    const [headless, setHeadless] = useState(false);
    const [hacUrl, setHacUrl] = useState('');
    const [files, setFiles] = useState<HacFilePayload[]>([]);
    const [history, setHistory] = useState<OrderFileHistoryEntry[]>([]);
    const [historyCap, setHistoryCap] = useState(100);
    const [historyCounts, setHistoryCounts] = useState<Record<string, number>>({});
    const [openHistory, setOpenHistory] = useState<HacFilePayload | null>(null);
    const [output, setOutput] = useState('Enter an order code. Find lists LMS XML/TXT/CDI and builds Master/Merchant sales rows for this order.');
    const [busy, setBusy] = useState(false);
    const autoRan = useRef(false);

    const loadHistory = async () => {
        try {
            const result = await listOrderFileHistory();
            setHistory(result.files || []);
            setHistoryCap(result.cap || 100);
            setHistoryCounts(result.counts || {});
        } catch {
            /* hub may be down */
        }
    };

    useEffect(() => {
        setHacUrl(hacFromEnv);
    }, [hacFromEnv]);

    useEffect(() => {
        void loadHistory();
    }, []);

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
            setIncludeReturnCdi(kinds.returnCdi);
            setIncludeShopTogether(kinds.shopTogether);
            setIncludeShopTogetherRefund(kinds.shopTogetherRefund);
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
        includeReturnCdi,
        includeShopTogether,
        includeShopTogetherRefund,
        includeCustomerFile,
        includeMasterSales,
        includeMerchantSales,
        txtFromDate: txtFromDate || undefined,
        txtToDate: txtToDate || undefined,
        cdiFromDate: cdiFromDate || undefined,
        cdiToDate: cdiToDate || undefined,
        masterFromDate: masterFromDate || undefined,
        masterToDate: masterToDate || undefined,
        generateIfMissing: generate || forceGenerate,
        forceGenerate: forceGenerate,
        printContent: true,
        commit: generate || forceGenerate,
        headless,
        ...overrides
    });

    const find = async (generate: boolean, overrides: Partial<HacFileRequest> = {}) => {
        const request = payload(generate, overrides);
        const order = (request.orderCode || '').trim();
        const xml = Boolean(request.includeXml || request.includeReturnXml);
        const txt = Boolean(request.includeTxt || request.includeReturnTxt);
        const cdi = Boolean(request.includeCdi || request.includeReturnCdi || request.includeShopTogether || request.includeShopTogetherRefund || request.includeCustomerFile);
        const master = Boolean(request.includeMasterSales || request.includeMerchantSales);
        if (xml && !order) {
            toast.error('ORDER_CODE required for XML');
            return;
        }
        if (!order && txt && (!request.txtFromDate || !request.txtToDate)) {
            toast.error('Set TXT From/To dates, or enter an order code');
            return;
        }
        if (!order && cdi && (!request.cdiFromDate || !request.cdiToDate)) {
            toast.error('Set CDI From/To dates, or enter an order code');
            return;
        }
        if (!order && master && (!request.masterFromDate || !request.masterToDate)) {
            toast.error('Set Master/Merchant From/To dates, or enter an order code');
            return;
        }
        if (!xml && !txt && !cdi && !master) {
            toast.error('Select at least one file type');
            return;
        }
        const writeS3 = generate || forceGenerate;
        if (writeS3 && !window.confirm('Generate writes files to S3 and needs HAC commit. Continue?')) {
            return;
        }
        setBusy(true);
        setOutput(writeS3 ? 'Generating missing files on HAC (commit on)…' : 'Finding XML / TXT / CDI / master / merchant sales on HAC…');
        try {
            if (order) {
                sessionStorage.setItem(LAST_LMS_ORDER_KEY, order);
            }
            const result = await runHacFiles(request);
            setFiles((result.files || []).map(file => ({ ...file, env: result.env || env })));
            await loadHistory();
            if (result.ok) {
                setOutput(result.output || 'HAC finished.');
                toast.success(writeS3 ? 'Generate finished' : 'Find finished', `${(result.files || []).length} file(s)`);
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
            includeReturnCdi: false,
            includeShopTogether: false,
            includeShopTogetherRefund: false,
            includeCustomerFile: false,
            includeMasterSales: false,
            includeMerchantSales: false
        };
        setIncludeXml(true);
        setIncludeTxt(false);
        setIncludeCdi(false);
        setIncludeReturnXml(false);
        setIncludeReturnTxt(false);
        setIncludeReturnCdi(false);
        setIncludeShopTogether(false);
        setIncludeShopTogetherRefund(false);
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
                    S3 bucket → folder → key is read from that env’s Hybris integration config on every Find — UAT vs SIT vs local can differ, and a later run replaces what you see.
                </p>
            </div>

            <div className="grid lg:grid-cols-[420px_minmax(0,1fr)] gap-4 items-start">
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
                                placeholder="Required for XML. Optional for date-based TXT / CDI / Master"
                                className="w-full p-2 text-xs border rounded-lg font-mono"
                            />
                        </label>
                        <div className="space-y-3 text-xs">
                            <FilePair
                                left={<Check label="XML" checked={includeXml} onChange={setIncludeXml} />}
                                right={<Check label="Refund XML" checked={includeReturnXml} onChange={setIncludeReturnXml} />}
                                note="No date filter. Lookup is by order / consignment."
                            />
                            <FilePair
                                left={<Check label="TXT" checked={includeTxt} onChange={setIncludeTxt} />}
                                right={<Check label="Refund TXT" checked={includeReturnTxt} onChange={setIncludeReturnTxt} />}
                            >
                                {(includeTxt || includeReturnTxt) && (
                                    <DateRange from={txtFromDate} to={txtToDate} onFrom={setTxtFromDate} onTo={setTxtToDate} hint="S3 TXT names use YYMMDD. Blank from = consignment date, blank to = +30 days." />
                                )}
                            </FilePair>
                            <div className="space-y-2">
                                <p className="text-[10px] font-bold uppercase text-muted-foreground">CDI · 4 files · date based</p>
                                <FilePair
                                    left={<Check label="ISC sales CDI" checked={includeCdi} onChange={setIncludeCdi} />}
                                    right={<Check label="ISC refund CDI" checked={includeReturnCdi} onChange={setIncludeReturnCdi} />}
                                />
                                <FilePair
                                    left={<Check label="ShopTogether sales CDI" checked={includeShopTogether} onChange={setIncludeShopTogether} />}
                                    right={<Check label="ShopTogether refund CDI" checked={includeShopTogetherRefund} onChange={setIncludeShopTogetherRefund} />}
                                />
                                <Check label="Customer CDI" checked={includeCustomerFile} onChange={setIncludeCustomerFile} />
                                {(includeCdi || includeReturnCdi || includeShopTogether || includeShopTogetherRefund || includeCustomerFile) && (
                                    <DateRange from={cdiFromDate} to={cdiToDate} onFrom={setCdiFromDate} onTo={setCdiToDate} hint="Same as Backoffice dateRangeJob fromDate/toDate. Blank from = consignment created, blank to = now." />
                                )}
                            </div>
                            <FilePair
                                left={<Check label="Master sales" checked={includeMasterSales} onChange={setIncludeMasterSales} />}
                                right={<Check label="Merchant sales" checked={includeMerchantSales} onChange={setIncludeMerchantSales} />}
                            >
                                {(includeMasterSales || includeMerchantSales) && (
                                    <DateRange from={masterFromDate} to={masterToDate} onFrom={setMasterFromDate} onTo={setMasterToDate} hint="Same converters as today. Dates filter sales by consignment created and refunds by xmlGeneratedDate. Blank = all rows." />
                                )}
                            </FilePair>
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
                                Generate writes to S3. HAC commit will be on. Date-range TXT is built from consignments/returns in From/To (needs miraklOrderId + LMS receipt). Date-range CDI restore can fail — check Backoffice after.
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
                        <h3 className="text-sm font-bold">This run {files.length ? `(${files.length})` : ''}</h3>
                        <p className="text-[11px] text-muted-foreground">Click a file. XML, TXT, CDI, and Master/Merchant sales open in a popup. S3 paths are from this env and this run.</p>
                        <div className="max-h-[240px] overflow-auto">
                            <LmsFileList files={files} empty="None yet. Run Find. Past files stay in History after refresh." />
                        </div>
                    </section>
                    <OrderFileHistoryPanel
                        files={history}
                        cap={historyCap}
                        counts={historyCounts}
                        busy={busy}
                        onOpen={async id => {
                            try {
                                const file = await getOrderFileHistory(id);
                                setOpenHistory(file);
                            } catch (error) {
                                toast.error('Could not open file', parseError(error));
                            }
                        }}
                        onDelete={async id => {
                            await deleteOrderFileHistory(id);
                            await loadHistory();
                        }}
                        onClear={async () => {
                            if (!window.confirm('Clear all stored order files?')) {
                                return;
                            }
                            await clearOrderFileHistory();
                            await loadHistory();
                        }}
                    />
                    {openHistory && <LmsFilePopup file={openHistory} onClose={() => setOpenHistory(null)} />}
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

const BUCKET_LABELS: Record<string, string> = {
    xml: 'XML',
    txt: 'TXT',
    cdi: 'CDI',
    refundxml: 'Refund XML',
    refundtxt: 'Refund TXT',
    refundcdi: 'Return CDI',
    shoptogether: 'ShopTogether CDI',
    customer: 'Customer CDI',
    master: 'Master sales',
    merchant: 'Merchant sales'
};

function formatWhen(value?: string) {
    if (!value) {
        return '';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return value;
    }
    return date.toLocaleString();
}

const OrderFileHistoryPanel: React.FC<{
    files: OrderFileHistoryEntry[];
    cap: number;
    counts: Record<string, number>;
    busy: boolean;
    onOpen: (id: string) => void;
    onDelete: (id: string) => void;
    onClear: () => void;
}> = ({ files, cap, counts, busy, onOpen, onDelete, onClear }) => {
    const groups: { runId: string; orderCode: string; createdAt?: string; generate?: boolean; files: OrderFileHistoryEntry[] }[] = [];
    for (const file of files) {
        const runId = file.runId || file.id;
        const last = groups[groups.length - 1];
        if (last && last.runId === runId) {
            last.files.push(file);
        } else {
            groups.push({
                runId,
                orderCode: file.orderCode || '',
                createdAt: file.createdAt,
                generate: file.generate,
                files: [file]
            });
        }
    }
    const countBits = Object.entries(counts)
        .filter(([, count]) => count > 0)
        .map(([bucket, count]) => `${BUCKET_LABELS[bucket] || bucket} ${count}/${cap}`);
    return (
        <section className="border rounded-xl bg-card p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold">History {files.length ? `(${files.length})` : ''}</h3>
                <button
                    type="button"
                    disabled={busy || files.length === 0}
                    onClick={() => onClear()}
                    className="px-2 py-1 border text-[11px] font-bold rounded-lg disabled:opacity-40"
                >
                    Clear
                </button>
            </div>
            <p className="text-[11px] text-muted-foreground">
                Stored on the hub with the order number. Refresh keeps them. Each Find/Generate adds a new row.
                Cap is {cap} per type; the oldest of that type is dropped.
            </p>
            {countBits.length > 0 && (
                <p className="text-[10px] font-mono text-muted-foreground">{countBits.join(' · ')}</p>
            )}
            <div className="max-h-[420px] overflow-auto space-y-3">
                {groups.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No stored files yet. Run Find.</p>
                ) : groups.map(group => (
                    <div key={group.runId} className="space-y-1">
                        <p className="text-[10px] font-bold uppercase text-muted-foreground">
                            {group.orderCode || 'order'} · {formatWhen(group.createdAt)}
                            {group.generate ? ' · generate' : ' · find'}
                        </p>
                        {group.files.map(file => (
                            <div key={file.id} className="flex items-stretch gap-1">
                                <button
                                    type="button"
                                    onClick={() => onOpen(file.id)}
                                    className="flex-1 text-left px-2 py-2 rounded-lg border text-[11px] hover:border-primary hover:bg-primary/5"
                                >
                                    <span className="font-semibold">{BUCKET_LABELS[file.bucket || ''] || fileHeading(file)}</span>
                                    {file.env ? <span className="ml-1 text-[10px] text-muted-foreground">{file.env}</span> : null}
                                    <span className="block font-mono truncate mt-0.5">{displayName(file)}</span>
                                    {s3Trail(file) ? (
                                        <span className="block text-[10px] font-mono text-muted-foreground truncate mt-0.5">{s3Trail(file)}</span>
                                    ) : null}
                                </button>
                                <button
                                    type="button"
                                    title="Remove from history"
                                    onClick={() => onDelete(file.id)}
                                    className="px-2 border rounded-lg text-muted-foreground hover:text-rose-700"
                                >
                                    <Trash2 className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        ))}
                    </div>
                ))}
            </div>
        </section>
    );
};
