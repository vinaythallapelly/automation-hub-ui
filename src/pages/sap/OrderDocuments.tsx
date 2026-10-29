import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Eye, FileText, Play, RefreshCw, AlertTriangle } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { useApp } from '../../components/AppContext';
import { HubEnvironmentCard } from '../../api/systemApi';
import { LAST_LMS_ORDER_KEY } from '../../api/hacFileApi';
import {
    documentOpenUrl,
    findOrderDocuments,
    getOrderDocumentTypes,
    OrderDocumentPayload,
    OrderDocumentType,
    previewOrderDocuments
} from '../../api/orderDocumentsApi';
import { HacFilePayload } from '../../api/hacFileApi';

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

function looksLikeTrexId(orderId: string): boolean {
    const value = orderId.trim();
    return /-[0-9]{3,5}(-[A-Z])?$/i.test(value);
}

function s3EnvFolder(env: string): string {
    if (env === 'uat' || env === 'uat2') {
        return 'uat';
    }
    if (env === 'prod' || env === 'production') {
        return 'prod';
    }
    if (env === 'dev') {
        return 'dev';
    }
    return 'local';
}

export const OrderDocuments: React.FC = () => {
    const { activeEnv } = useApp();
    const env = activeEnv?.id || 'local';
    const hacFromEnv = (activeEnv as HubEnvironmentCard | null)?.hac_url || '';
    const [searchParams] = useSearchParams();
    const autoRan = useRef(false);

    const queryOrder = (searchParams.get('order') || '').trim();
    const [types, setTypes] = useState<OrderDocumentType[]>([]);
    const [selected, setSelected] = useState<string[]>(['RECEIPT_A', 'RECEIPT_B', 'DO_SLIP', 'ACK_SLIP']);
    const [orderCode, setOrderCode] = useState(() =>
        queryOrder || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(LAST_LMS_ORDER_KEY) || '' : '')
    );
    const [hacUrl, setHacUrl] = useState('');
    const [headless, setHeadless] = useState(false);
    const [busy, setBusy] = useState(false);
    const [files, setFiles] = useState<HacFilePayload[]>([]);
    const [output, setOutput] = useState('Paste a Hybris order code and Find PDFs on S3.');

    useEffect(() => {
        getOrderDocumentTypes()
            .then(setTypes)
            .catch(error => toast.error('Document types', parseError(error)));
    }, []);

    useEffect(() => {
        setHacUrl(hacFromEnv);
    }, [hacFromEnv]);

    const payload = (): OrderDocumentPayload => ({
        env,
        hacUrl: hacUrl.trim() || undefined,
        orderCode: orderCode.trim(),
        documents: selected,
        presign: true,
        headless
    });

    const find = async () => {
        const order = orderCode.trim();
        if (!order) {
            toast.error('ORDER_CODE required');
            return;
        }
        if (selected.length === 0) {
            toast.error('Select at least one document type');
            return;
        }
        setBusy(true);
        setOutput(`Finding PDFs on HAC S3 for ${order}…`);
        try {
            sessionStorage.setItem(LAST_LMS_ORDER_KEY, order);
            const result = await findOrderDocuments(payload());
            setFiles(result.files || []);
            if (result.ok) {
                setOutput(result.output || 'HAC finished.');
                toast.success('Find finished', `${(result.files || []).length} file(s)`);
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
        setOrderCode(order);
        void find();
    }, [queryOrder, searchParams]);

    const preview = async () => {
        setBusy(true);
        try {
            const result = await previewOrderDocuments(payload());
            setOutput(`Preview mapped for ${result.hacUrl}\n\n${result.script || ''}`);
            toast.success('Groovy mapped', result.hacUrl);
        } catch (error) {
            toast.error('Preview failed', parseError(error));
        } finally {
            setBusy(false);
        }
    };

    const toggleDoc = (id: string) => {
        setSelected(prev => prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]);
    };

    return (
        <div className="space-y-4">
            <div>
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                    <FileText className="w-5 h-5 text-primary" />
                    Order documents
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                    Opens the order folder on S3 from creation time:
                    <span className="font-mono"> {s3EnvFolder(env)}/{'{year}'}/{'{Month}'}/{'{dd}'}/{orderCode || '{order}'}/</span>
                </p>
            </div>

            <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 items-start">
                <div className="space-y-4">
                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-bold">Document types</h3>
                            <span className="text-[10px] font-mono text-muted-foreground">{selected.length} selected</span>
                        </div>
                        <div className="grid sm:grid-cols-2 gap-2">
                            {types.map(type => (
                                <label key={type.id} className="flex items-start gap-2 text-xs border rounded-lg px-2 py-2">
                                    <input
                                        type="checkbox"
                                        checked={selected.includes(type.id)}
                                        onChange={() => toggleDoc(type.id)}
                                        className="mt-0.5"
                                    />
                                    <span className="font-semibold">{type.label}</span>
                                </label>
                            ))}
                        </div>
                    </section>

                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <label className="space-y-1 block">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">ORDER_CODE</span>
                            <input
                                value={orderCode}
                                onChange={e => setOrderCode(e.target.value)}
                                onKeyDown={e => {
                                    if (e.key === 'Enter') {
                                        void find();
                                    }
                                }}
                                placeholder="C2609222004"
                                className="w-full p-2 text-xs border rounded-lg font-mono"
                            />
                        </label>
                        {looksLikeTrexId(orderCode) && (
                            <p className="flex items-start gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-2">
                                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                                That looks like a TREX commercial id. S3 lookup uses the Hybris order code (example C2609222004).
                            </p>
                        )}
                        <label className="space-y-1 block">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">HAC URL (override)</span>
                            <input
                                value={hacUrl}
                                onChange={e => setHacUrl(e.target.value)}
                                className="w-full p-2 text-xs border rounded-lg font-mono"
                                placeholder="https://localhost:9002/hac"
                            />
                        </label>
                        <p className="text-[11px] text-muted-foreground font-mono">
                            env={env} · s3 folder={s3EnvFolder(env)} · HAC={hacUrl || hacFromEnv || '(from env)'}
                        </p>
                        <label className="flex items-center gap-2 text-xs">
                            <input type="checkbox" checked={headless} onChange={e => setHeadless(e.target.checked)} />
                            Headless HAC
                        </label>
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
                                disabled={busy || !orderCode.trim()}
                                onClick={() => void find()}
                                className="px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                            >
                                {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                                {busy ? 'Searching S3…' : 'Find PDFs'}
                            </button>
                        </div>
                        <p className="flex items-start gap-2 text-[11px] text-muted-foreground bg-muted/40 border rounded-lg px-2 py-2">
                            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                            Path is built from the order creation time, e.g.
                            <span className="font-mono"> local/2026/October/05/C2610052001/</span>.
                            First folder is local, dev, uat, or prod.
                        </p>
                    </section>
                </div>

                <div className="space-y-4">
                    <section className="border rounded-xl bg-card p-4 space-y-2">
                        <h3 className="text-sm font-bold">PDFs on S3</h3>
                        {files.length === 0 ? (
                            <p className="text-xs text-muted-foreground">None loaded yet. Click Find PDFs.</p>
                        ) : (
                            <ul className="space-y-2">
                                {files.map((file, index) => {
                                    const url = documentOpenUrl(file);
                                    return (
                                        <li key={`${file.kind}-${file.s3}-${index}`} className="border rounded-lg px-3 py-2 text-xs space-y-1">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-semibold">{file.kind.replaceAll('_', ' ')}</span>
                                                {file.existsOnS3 === false ? (
                                                    <span className="text-[10px] text-amber-700">missing</span>
                                                ) : (
                                                    <span className="text-[10px] text-emerald-700">on S3</span>
                                                )}
                                            </div>
                                            <p className="font-mono text-[10px] text-muted-foreground break-all">{file.name}</p>
                                            <p className="font-mono text-[10px] text-muted-foreground break-all">{file.s3}</p>
                                            {url ? (
                                                <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary font-semibold">
                                                    <Download className="w-3.5 h-3.5" />
                                                    Open PDF
                                                </a>
                                            ) : (
                                                <span className="text-muted-foreground">Listed — copy the s3:// path if the signed URL is empty</span>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </section>
                    <section className="border rounded-xl bg-card p-4 space-y-2">
                        <h3 className="text-sm font-bold">HAC console</h3>
                        <pre className="text-[11px] whitespace-pre-wrap font-mono bg-muted/40 rounded-lg p-3 max-h-[420px] overflow-auto">{output}</pre>
                    </section>
                </div>
            </div>
        </div>
    );
};
