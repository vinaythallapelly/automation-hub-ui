import React, { useEffect, useMemo, useState } from 'react';
import { Download, Eye, FlaskConical, Play, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from '../../../components/ui/Toast';
import { useApp } from '../../../components/AppContext';
import { HubEnvironmentCard } from '../../../api/systemApi';
import { CommerceSessionBar, TokenPasteFields, useCommerceSession } from '../../commerce/CommerceSessionBar';
import {
    CHECKOUT_LABELS,
    CHECKOUT_TYPES,
    CheckoutType,
    asProducts,
    ciamUidOf,
    collectOffers,
    commerceProduct,
    commerceSearch,
    isCiamLoggedIn,
    offerChannels,
    parseCommerceError,
    termSearchQuery
} from '../../commerce/commerceApi';
import { emptyConsignment, nid, plusDays } from '../../order-operations/batch/model';
import {
    downloadSimulatorFile,
    getSimulatorTypes,
    previewSimulator,
    runSimulator,
    SimulatorBreakdownRow,
    SimulatorCancellation,
    SimulatorPayload,
    SimulatorType
} from './simulatorApi';
import { HacFilePayload } from '../files/hacFileApi';

const SOURCES = ['SAP', 'MIRAKL', 'CS'] as const;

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

function offerFor(_product: { code?: string }, checkoutType: string, hit: ReturnType<typeof asProducts>[number]) {
    const offers = collectOffers(hit);
    const match = offers.find(offer => offerChannels(offer).includes(checkoutType));
    return (match || offers[0])?.code || '';
}

export const Simulator: React.FC = () => {
    const { activeEnv } = useApp();
    const env = activeEnv?.id || 'local';
    const hacFromEnv = (activeEnv as HubEnvironmentCard | null)?.hac_url || '';
    const commerce = useCommerceSession();
    const { session } = commerce;

    const [types, setTypes] = useState<SimulatorType[]>([]);
    const [selected, setSelected] = useState<string[]>(['XML_SALES', 'TXT_SALES', 'MSR']);
    const [userUid, setUserUid] = useState('');
    const [orderCode, setOrderCode] = useState('');
    const [hacUrl, setHacUrl] = useState('');
    const [headless, setHeadless] = useState(true);
    const [consignments, setConsignments] = useState(() => [emptyConsignment('DEPARTURE')]);
    const [cancellations, setCancellations] = useState<Array<SimulatorCancellation & { id: string }>>([]);
    const [busy, setBusy] = useState(false);
    const [files, setFiles] = useState<HacFilePayload[]>([]);
    const [activeFile, setActiveFile] = useState(0);
    const [breakdown, setBreakdown] = useState<SimulatorBreakdownRow[]>([]);
    const [recon, setRecon] = useState('');
    const [output, setOutput] = useState('Set checkout type first, add products, then Simulate. Nothing is written to S3.');
    const [search, setSearch] = useState<Record<string, string>>({});
    const [hits, setHits] = useState<Record<string, ReturnType<typeof asProducts>>>({});

    useEffect(() => {
        getSimulatorTypes().then(setTypes).catch(error => toast.error('Simulator types', parseError(error)));
    }, []);

    useEffect(() => {
        setHacUrl(hacFromEnv);
    }, [hacFromEnv]);

    const dummy = !orderCode.trim();
    const usedTypes = consignments.map(item => item.checkoutType);

    const payload = (): SimulatorPayload => ({
        env,
        hacUrl: hacUrl.trim() || undefined,
        headless,
        userUid: userUid.trim(),
        orderCode: orderCode.trim() || undefined,
        paymentType: 'creditcard',
        currency: 'SGD',
        consignments: consignments.map(item => ({
            checkoutType: item.checkoutType,
            flightNumber: item.flightNumber,
            flightDate: item.flightDate,
            products: item.products.map(product => ({
                code: product.code,
                offerCode: product.offerCode,
                name: product.name,
                qty: product.qty,
                price: product.price
            }))
        })),
        cancellations: cancellations.map(item => ({
            source: item.source,
            mode: item.mode,
            consignmentIndex: item.consignmentIndex,
            lines: item.lines
        })),
        outputs: selected
    });

    const simulate = async () => {
        setBusy(true);
        setOutput('Running HAC simulator (commit off, no S3)…');
        try {
            const result = await runSimulator(payload());
            setFiles(result.files || []);
            setActiveFile(0);
            setBreakdown(result.breakdown || []);
            setRecon(result.reconciliation || '');
            if (result.ok) {
                setOutput(result.output || 'Finished.');
                toast.success('Simulation finished', `${(result.files || []).length} file(s) · ${result.mode}`);
            } else {
                setOutput(result.error || result.output || 'Failed');
                toast.error('Simulation failed', result.error || 'See console');
            }
        } catch (error) {
            setOutput(parseError(error));
            toast.error('Simulation failed', parseError(error));
        } finally {
            setBusy(false);
        }
    };

    const preview = async () => {
        setBusy(true);
        try {
            const result = await previewSimulator(payload());
            setOutput(result.script || 'Preview mapped.');
            toast.success('Groovy mapped', result.hacUrl);
        } catch (error) {
            toast.error('Preview failed', parseError(error));
        } finally {
            setBusy(false);
        }
    };

    const reset = () => {
        setConsignments([emptyConsignment('DEPARTURE')]);
        setCancellations([]);
        setFiles([]);
        setBreakdown([]);
        setRecon('');
        setOutput('Reset.');
    };

    const productSearch = (consignmentId: string, checkoutType: CheckoutType, term: string) => {
        if (!term.trim()) {
            return;
        }
        if (!session) {
            toast.error('Product search', 'Log in on Commerce Login (or paste an OCC token) first. Hybris USER_UID is still typed below.');
            return;
        }
        commerceSearch(session, termSearchQuery(term, checkoutType === 'LANDSIDE' || checkoutType === 'HOMEDELIVERYNONTRAVELLER' ? 'nonTraveller' : 'traveller'), 0, 8)
            .then(payloadResult => setHits(current => ({ ...current, [consignmentId]: asProducts(payloadResult) })))
            .catch(err => toast.error('Search', parseCommerceError(err)));
    };

    const addProduct = async (consignmentId: string, checkoutType: CheckoutType, product: ReturnType<typeof asProducts>[number]) => {
        let offerCode = offerFor(product, checkoutType, product);
        let full = product;
        if (!offerCode && session) {
            try {
                full = await commerceProduct(session, product.code);
                offerCode = offerFor(full, checkoutType, full);
            } catch {
                /* keep */
            }
        }
        setConsignments(current => current.map(item => {
            if (item.id !== consignmentId || item.checkoutType !== checkoutType) {
                return item;
            }
            if (item.products.some(row => row.code === product.code)) {
                return item;
            }
            return {
                ...item,
                products: [...item.products, {
                    id: nid('p'),
                    code: product.code,
                    offerCode,
                    checkoutType,
                    name: product.name || product.code,
                    image: '',
                    price: product.price?.formattedValue,
                    qty: 1
                }]
            };
        }));
    };

    const currentFile = files[activeFile];

    const cancellationTargets = useMemo(
        () => consignments.map((item, index) => ({
            index,
            label: `${CHECKOUT_LABELS[item.checkoutType] || item.checkoutType} (${item.products.map(p => p.code).join(', ') || 'no products'})`
        })),
        [consignments]
    );

    return (
        <div className="space-y-4">
            <div>
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                    <FlaskConical className="w-5 h-5 text-primary" />
                    Simulator
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                    Dummy unsaved Hybris models, or a real order code. XML/TXT/SDR/MSR from production beans.
                    Preview and download only — no S3, no charged payments, no saved orders.
                </p>
            </div>
            <CommerceSessionBar hook={commerce} />
            <TokenPasteFields hook={commerce} compact />
            {!isCiamLoggedIn(session) && (
                <p className="text-[11px] text-muted-foreground">OCC login is only for product search. The Hybris user UID below is what generators use.</p>
            )}

            <div className="grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] gap-4 items-start">
                <div className="space-y-4">
                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <h3 className="text-sm font-bold">Outputs</h3>
                        <div className="grid sm:grid-cols-2 gap-2">
                            {types.map(type => (
                                <label key={type.id} className="flex items-start gap-2 text-xs border rounded-lg px-2 py-2">
                                    <input
                                        type="checkbox"
                                        checked={selected.includes(type.id)}
                                        onChange={() => setSelected(prev => prev.includes(type.id) ? prev.filter(id => id !== type.id) : [...prev, type.id])}
                                        className="mt-0.5"
                                    />
                                    <span>
                                        <span className="font-semibold">{type.label}</span>
                                        <span className="block text-[10px] text-muted-foreground">{type.format}</span>
                                    </span>
                                </label>
                            ))}
                        </div>
                    </section>

                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <h3 className="text-sm font-bold">Who / which order</h3>
                        <label className="space-y-1 block">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">User UID (Hybris / CIAM)</span>
                            <div className="flex gap-2">
                                <input value={userUid} onChange={e => setUserUid(e.target.value)} className="w-full p-2 text-xs border rounded-lg font-mono" placeholder="required for dummy" />
                                {session && ciamUidOf(session) !== '—' && (
                                    <button type="button" className="px-2 text-[11px] font-bold border rounded-lg shrink-0" onClick={() => setUserUid(ciamUidOf(session))}>
                                        Use OCC uid
                                    </button>
                                )}
                            </div>
                        </label>
                        <label className="space-y-1 block">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Real ORDER_CODE (optional)</span>
                            <input value={orderCode} onChange={e => setOrderCode(e.target.value)} className="w-full p-2 text-xs border rounded-lg font-mono" placeholder="Leave blank for dummy from products below" />
                        </label>
                        <label className="space-y-1 block">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">Payment</span>
                            <select disabled className="w-full p-2 text-xs border rounded-lg bg-muted/40">
                                <option>Credit card (2C2P dummy — not charged)</option>
                            </select>
                        </label>
                        <label className="space-y-1 block">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">HAC URL (override)</span>
                            <input value={hacUrl} onChange={e => setHacUrl(e.target.value)} className="w-full p-2 text-xs border rounded-lg font-mono" placeholder="https://localhost:9002/hac" />
                        </label>
                        <label className="flex items-center gap-2 text-xs">
                            <input type="checkbox" checked={headless} onChange={e => setHeadless(e.target.checked)} />
                            Headless HAC
                        </label>
                        <p className="text-[11px] text-muted-foreground">
                            {dummy ? `Dummy · env=${env} · payment=creditcard/2C2P` : `Real order ${orderCode.trim()} · generators still skip S3`}
                        </p>
                    </section>

                    {dummy && consignments.map((consignment, index) => {
                        const flight = consignment.checkoutType === 'ARRIVAL' || consignment.checkoutType === 'DEPARTURE' || consignment.checkoutType === 'HOMEDELIVERYTRAVELLER';
                        return (
                            <section key={consignment.id} className="border rounded-xl bg-card p-4 space-y-3">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-sm font-bold">Checkout {index + 1}</h3>
                                    {consignments.length > 1 && (
                                        <button type="button" className="text-[11px] text-rose-600 font-bold" onClick={() => setConsignments(current => current.filter(item => item.id !== consignment.id))}>
                                            Remove
                                        </button>
                                    )}
                                </div>
                                <label className="space-y-1 block">
                                    <span className="text-[10px] font-bold uppercase text-muted-foreground">Checkout type (mandatory before quantity)</span>
                                    <select
                                        value={consignment.checkoutType}
                                        onChange={e => setConsignments(current => current.map(item => item.id === consignment.id ? { ...item, checkoutType: e.target.value as CheckoutType, products: [] } : item))}
                                        className="w-full p-2 text-xs border rounded-lg"
                                    >
                                        {CHECKOUT_TYPES.map(type => (
                                            <option key={type} value={type} disabled={usedTypes.includes(type) && type !== consignment.checkoutType}>
                                                {CHECKOUT_LABELS[type]} ({type})
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                {flight && (
                                    <div className="grid grid-cols-2 gap-2">
                                        <input value={consignment.flightNumber} onChange={e => setConsignments(current => current.map(item => item.id === consignment.id ? { ...item, flightNumber: e.target.value } : item))} className="p-2 text-xs border rounded-lg font-mono" placeholder="Flight e.g. SQ322" />
                                        <input type="date" value={consignment.flightDate} onChange={e => setConsignments(current => current.map(item => item.id === consignment.id ? { ...item, flightDate: e.target.value } : item))} className="p-2 text-xs border rounded-lg" />
                                    </div>
                                )}
                                <label className="space-y-1 block">
                                    <span className="text-[10px] font-bold uppercase text-muted-foreground">Product search</span>
                                    <input
                                        value={search[consignment.id] || ''}
                                        onChange={e => {
                                            const term = e.target.value;
                                            setSearch(current => ({ ...current, [consignment.id]: term }));
                                            productSearch(consignment.id, consignment.checkoutType, term);
                                        }}
                                        className="w-full p-2 text-xs border rounded-lg"
                                        placeholder="Search after checkout type is set"
                                    />
                                </label>
                                {(hits[consignment.id] || []).slice(0, 6).map(hit => (
                                    <button
                                        key={hit.code}
                                        type="button"
                                        className="w-full text-left text-[11px] border rounded-lg px-2 py-1 hover:bg-accent"
                                        onClick={() => void addProduct(consignment.id, consignment.checkoutType, hit)}
                                    >
                                        {hit.code} · {hit.name} · {hit.price?.formattedValue}
                                    </button>
                                ))}
                                {consignment.products.map(product => (
                                    <div key={product.id} className="flex items-center gap-2 text-xs border rounded-lg px-2 py-2">
                                        <span className="flex-1 font-mono truncate">{product.code} {product.price}</span>
                                        <input
                                            type="number"
                                            min={1}
                                            value={product.qty}
                                            onChange={e => setConsignments(current => current.map(item => item.id === consignment.id
                                                ? { ...item, products: item.products.map(row => row.id === product.id ? { ...row, qty: Math.max(1, Number(e.target.value) || 1) } : row) }
                                                : item))}
                                            className="w-16 p-1 border rounded"
                                        />
                                        <button type="button" onClick={() => setConsignments(current => current.map(item => item.id === consignment.id ? { ...item, products: item.products.filter(row => row.id !== product.id) } : item))}>
                                            <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                                        </button>
                                    </div>
                                ))}
                            </section>
                        );
                    })}

                    {dummy && (
                        <button
                            type="button"
                            className="px-3 py-2 border text-xs font-bold rounded-lg inline-flex items-center gap-1"
                            onClick={() => {
                                const next = CHECKOUT_TYPES.find(type => !usedTypes.includes(type));
                                if (!next) {
                                    toast.error('All checkout types already added');
                                    return;
                                }
                                const extra = emptyConsignment(next);
                                extra.flightDate = plusDays(5);
                                setConsignments(current => [...current, extra]);
                            }}
                        >
                            <Plus className="w-3.5 h-3.5" />
                            Add checkout type
                        </button>
                    )}

                    <section className="border rounded-xl bg-card p-4 space-y-3">
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm font-bold">Cancellations</h3>
                            <span className="text-[10px] text-muted-foreground">One order can have several</span>
                        </div>
                        {cancellations.map((item, index) => (
                            <div key={item.id} className="border rounded-lg p-3 space-y-2 text-xs">
                                <div className="flex justify-between">
                                    <span className="font-bold">Cancel {index + 1}</span>
                                    <button type="button" className="text-rose-600" onClick={() => setCancellations(current => current.filter(row => row.id !== item.id))}>Remove</button>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                    <select value={item.source} onChange={e => setCancellations(current => current.map(row => row.id === item.id ? { ...row, source: e.target.value } : row))} className="p-2 border rounded-lg">
                                        {SOURCES.map(source => <option key={source} value={source}>{source}</option>)}
                                    </select>
                                    <select value={item.mode} onChange={e => setCancellations(current => current.map(row => row.id === item.id ? { ...row, mode: e.target.value as 'full' | 'partial' } : row))} className="p-2 border rounded-lg">
                                        <option value="full">Full</option>
                                        <option value="partial">Partial</option>
                                    </select>
                                    <select value={item.consignmentIndex} onChange={e => setCancellations(current => current.map(row => row.id === item.id ? { ...row, consignmentIndex: Number(e.target.value) } : row))} className="p-2 border rounded-lg col-span-2">
                                        {cancellationTargets.map(target => (
                                            <option key={target.index} value={target.index}>{target.label}</option>
                                        ))}
                                    </select>
                                </div>
                                {item.mode === 'partial' && (consignments[item.consignmentIndex]?.products || []).map(product => {
                                    const line = item.lines.find(row => row.productCode === product.code);
                                    return (
                                        <label key={product.code} className="flex items-center gap-2">
                                            <span className="flex-1 font-mono">{product.code} sold {product.qty}</span>
                                            <input
                                                type="number"
                                                min={0}
                                                max={product.qty}
                                                value={line?.qty || 0}
                                                onChange={e => {
                                                    const qty = Math.max(0, Number(e.target.value) || 0);
                                                    setCancellations(current => current.map(row => {
                                                        if (row.id !== item.id) {
                                                            return row;
                                                        }
                                                        const next = row.lines.filter(l => l.productCode !== product.code);
                                                        if (qty > 0) {
                                                            next.push({ productCode: product.code, qty });
                                                        }
                                                        return { ...row, lines: next };
                                                    }));
                                                }}
                                                className="w-16 p-1 border rounded"
                                            />
                                        </label>
                                    );
                                })}
                            </div>
                        ))}
                        <button
                            type="button"
                            className="px-3 py-2 border text-xs font-bold rounded-lg inline-flex items-center gap-1"
                            onClick={() => setCancellations(current => [...current, {
                                id: nid('x'),
                                source: 'SAP',
                                mode: 'full',
                                consignmentIndex: 0,
                                lines: []
                            }])}
                        >
                            <Plus className="w-3.5 h-3.5" />
                            Add cancellation
                        </button>
                    </section>

                    <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={busy} onClick={() => void preview()} className="px-3 py-2 border text-xs font-bold rounded-lg inline-flex items-center gap-1">
                            <Eye className="w-3.5 h-3.5" /> Preview Groovy
                        </button>
                        <button type="button" disabled={busy} onClick={() => void simulate()} className="px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg inline-flex items-center gap-1">
                            {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                            Simulate
                        </button>
                        <button type="button" disabled={busy} onClick={reset} className="px-3 py-2 border text-xs font-bold rounded-lg">Reset</button>
                    </div>
                </div>

                <div className="space-y-4">
                    <section className="border rounded-xl bg-card p-4 space-y-2">
                        <h3 className="text-sm font-bold">Generated files</h3>
                        {files.length === 0 ? (
                            <p className="text-xs text-muted-foreground">None yet.</p>
                        ) : (
                            <>
                                <div className="flex flex-wrap gap-1">
                                    {files.map((file, index) => (
                                        <button
                                            key={`${file.kind}-${index}`}
                                            type="button"
                                            onClick={() => setActiveFile(index)}
                                            className={`px-2 py-1 text-[10px] rounded-lg border ${index === activeFile ? 'bg-primary text-primary-foreground' : ''}`}
                                        >
                                            {file.kind}
                                        </button>
                                    ))}
                                </div>
                                {currentFile && (
                                    <>
                                        <div className="flex justify-between text-[11px]">
                                            <span className="font-mono truncate">{currentFile.name}</span>
                                            <button type="button" className="text-primary font-bold inline-flex items-center gap-1" onClick={() => downloadSimulatorFile(currentFile)}>
                                                <Download className="w-3.5 h-3.5" /> Download
                                            </button>
                                        </div>
                                        <pre className="text-[10px] whitespace-pre font-mono bg-muted/40 rounded-lg p-3 max-h-[280px] overflow-auto">{currentFile.content || '(empty)'}</pre>
                                    </>
                                )}
                            </>
                        )}
                    </section>
                    <section className="border rounded-xl bg-card p-4 space-y-2">
                        <h3 className="text-sm font-bold">Calculation breakdown</h3>
                        {breakdown.length === 0 ? (
                            <p className="text-xs text-muted-foreground">Filled after Simulate from Hybris field sources.</p>
                        ) : (
                            <div className="overflow-auto max-h-[220px]">
                                <table className="w-full text-[10px]">
                                    <thead>
                                        <tr className="text-left text-muted-foreground">
                                            <th className="p-1">Field</th>
                                            <th className="p-1">Value</th>
                                            <th className="p-1">Formula / source</th>
                                            <th className="p-1">Hybris</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {breakdown.map((row, index) => (
                                            <tr key={`${row.name}-${index}`} className="border-t">
                                                <td className="p-1 font-semibold">{row.name}</td>
                                                <td className="p-1 font-mono">{row.value}</td>
                                                <td className="p-1">{row.formula}</td>
                                                <td className="p-1 font-mono">{row.hybris}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>
                    {recon && (
                        <section className="border rounded-xl bg-card p-4 space-y-2">
                            <h3 className="text-sm font-bold">SDR / MSR</h3>
                            <pre className="text-[11px] whitespace-pre-wrap font-mono bg-muted/40 rounded-lg p-3">{recon}</pre>
                        </section>
                    )}
                    <section className="border rounded-xl bg-card p-4 space-y-2">
                        <h3 className="text-sm font-bold">HAC console</h3>
                        <pre className="text-[10px] whitespace-pre-wrap font-mono bg-muted/40 rounded-lg p-3 max-h-[240px] overflow-auto">{output}</pre>
                    </section>
                </div>
            </div>
        </div>
    );
};
