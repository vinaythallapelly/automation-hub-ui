import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { toast } from '../../../components/ui/Toast';
import { useApp } from '../../../components/AppContext';
import { HubEnvironmentCard } from '../../../api/systemApi';
import {
    ExportBlock,
    ExportOrder,
    ExportReport,
    ExportTable,
    parseOrderCodes,
    runHacExport
} from './orderExportApi';

const FIELD_KEY = 'hub.orderExport.fields';
const MAX_ORDERS = 15;
const SAMPLE = 'S2610080001, S2610080002, S2610080003, C2610080006, C2610080007, C2610080008';

const FIXED = [
    { id: 'orderCode', header: 'Order code', merge: true },
    { id: 'orderStatus', header: 'Order status', merge: true },
    { id: 'consignmentCodes', header: 'Consignment codes', merge: true },
    { id: 'paymentMode', header: 'Payment mode', merge: true },
    { id: 'row', header: 'Row' },
    { id: 'code', header: 'Code' },
    { id: 'product', header: 'Product' },
    { id: 'qty', header: 'Qty' },
    { id: 'returnSource', header: 'Return source' },
    { id: 'returnStatus', header: 'Return status' }
] as const;

type SheetCol = { id: string; header: string; merge?: boolean; table?: string };
type SheetRow = {
    kind: string;
    order: ExportOrder;
    block?: ExportBlock;
    parent?: ExportBlock;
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
        /* keep */
    }
    return text;
}

function fieldId(tableId: string, key: string): string {
    return `${tableId}.${key}`;
}

function allFieldIds(tables: ExportTable[]): string[] {
    return tables.flatMap(table => (table.fields || []).map(field => fieldId(table.id, field.key)));
}

function readSavedFields(): string[] | null {
    try {
        const raw = localStorage.getItem(FIELD_KEY);
        return raw ? JSON.parse(raw) as string[] : null;
    } catch {
        return null;
    }
}

function cellValue(col: SheetCol, row: SheetRow): string | number {
    const order = row.order;
    const info = row.block?.info;
    const parent = row.parent?.info;
    if (col.id === 'orderCode') {
        return order.code || '';
    }
    if (col.id === 'orderStatus') {
        return order.info?.status || '';
    }
    if (col.id === 'consignmentCodes') {
        return order.info?.consignmentCodes || '';
    }
    if (col.id === 'paymentMode') {
        return order.info?.paymentMode || '';
    }
    if (col.id === 'row') {
        return row.kind;
    }
    if (col.id === 'code') {
        return info?.code || order.code || '';
    }
    if (col.id === 'product') {
        const code = info?.productCode || '';
        const name = info?.productName || '';
        return [code, name].filter(Boolean).join(' ');
    }
    if (col.id === 'qty') {
        return info?.quantity ?? '';
    }
    if (col.id === 'returnSource') {
        return info?.returnSource || parent?.returnSource || '';
    }
    if (col.id === 'returnStatus') {
        return (row.kind === 'RETURN' ? info?.status : parent?.status) || '';
    }
    if (col.table === 'order') {
        const key = col.id.slice('order.'.length);
        const value = order.amounts?.[key];
        return value == null ? '' : value;
    }
    if (col.table && row.block?.amounts) {
        const prefix = `${col.table}.`;
        if (col.id.startsWith(prefix)) {
            const value = row.block.amounts[col.id.slice(prefix.length)];
            return value == null ? '' : value;
        }
    }
    return '';
}

function expandOrder(order: ExportOrder): SheetRow[] {
    const rows: SheetRow[] = [{ kind: 'ORDER', order, block: { info: { code: order.code, ...order.info }, amounts: order.amounts } }];
    for (const block of order.payments || []) {
        rows.push({ kind: 'PAYMENT', order, block });
    }
    for (const block of order.promotions || []) {
        rows.push({ kind: 'PROMOTION', order, block });
    }
    for (const block of order.consignments || []) {
        rows.push({ kind: 'CONSIGNMENT', order, block });
    }
    for (const block of order.entries || []) {
        rows.push({ kind: 'ENTRY', order, block });
    }
    for (const request of order.returns || []) {
        rows.push({ kind: 'RETURN', order, block: request });
        for (const entry of request.entries || []) {
            rows.push({ kind: 'RETURN ENTRY', order, block: entry, parent: request });
        }
    }
    return rows;
}

function buildColumns(tables: ExportTable[], selected: Set<string>): SheetCol[] {
    const cols: SheetCol[] = FIXED.map(col => ({ ...col }));
    for (const table of tables) {
        for (const field of table.fields || []) {
            const id = fieldId(table.id, field.key);
            if (!selected.has(id)) {
                continue;
            }
            cols.push({
                id,
                header: `${table.label} · ${field.label}`,
                table: table.id,
                merge: table.id === 'order'
            });
        }
    }
    return cols;
}

function downloadExcel(report: ExportReport, selected: Set<string>) {
    const tables = report.tables || [];
    const columns = buildColumns(tables, selected);
    const aoa: Array<Array<string | number>> = [columns.map(col => col.header)];
    const merges: XLSX.Range[] = [];
    let excelRow = 1;
    (report.orders || []).forEach((order, index) => {
        if (order.error) {
            aoa.push(columns.map(col => {
                if (col.id === 'orderCode') {
                    return order.code || '';
                }
                if (col.id === 'row') {
                    return 'ERROR';
                }
                if (col.id === 'code') {
                    return order.error || '';
                }
                return '';
            }));
            excelRow += 1;
            return;
        }
        const block = expandOrder(order);
        const start = excelRow;
        block.forEach((row, offset) => {
            aoa.push(columns.map(col => (col.merge && offset > 0 ? '' : cellValue(col, row))));
            excelRow += 1;
        });
        const end = excelRow - 1;
        if (end > start) {
            columns.forEach((col, colIndex) => {
                if (col.merge) {
                    merges.push({ s: { r: start, c: colIndex }, e: { r: end, c: colIndex } });
                }
            });
        }
        if (index < (report.orders || []).length - 1) {
            aoa.push([]);
            excelRow += 1;
        }
    });
    const sheet = XLSX.utils.aoa_to_sheet(aoa);
    sheet['!merges'] = merges;
    sheet['!cols'] = columns.map(col => ({ wch: Math.min(28, Math.max(12, col.header.length + 2)) }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Orders');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '');
    XLSX.writeFile(book, `order-export-${stamp}.xlsx`);
}

export const OrderExport: React.FC = () => {
    const { activeEnv } = useApp();
    const env = activeEnv?.id || 'local';
    const hacFromEnv = (activeEnv as HubEnvironmentCard | null)?.hac_url || '';
    const [searchParams] = useSearchParams();
    const queryOrders = (searchParams.get('orders') || searchParams.get('order') || '').trim();
    const [orderCodes, setOrderCodes] = useState(queryOrders || SAMPLE);
    const [hacUrl, setHacUrl] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [report, setReport] = useState<ExportReport | null>(null);
    const [selected, setSelected] = useState<Set<string>>(new Set());

    useEffect(() => {
        setHacUrl(hacFromEnv);
    }, [hacFromEnv]);

    useEffect(() => {
        if (queryOrders) {
            setOrderCodes(queryOrders);
        }
    }, [queryOrders]);

    const codes = useMemo(() => parseOrderCodes(orderCodes), [orderCodes]);
    const tables = report?.tables || [];
    const columns = useMemo(() => buildColumns(tables, selected), [tables, selected]);
    const preview = useMemo(() => {
        const rows: SheetRow[] = [];
        for (const order of report?.orders || []) {
            if (order.error) {
                rows.push({ kind: 'ERROR', order, block: { info: { code: order.error } } });
            } else {
                rows.push(...expandOrder(order));
            }
        }
        return rows;
    }, [report]);

    const run = async () => {
        if (!codes.length) {
            toast.error('Paste at least one order code');
            return;
        }
        if (codes.length > MAX_ORDERS) {
            toast.error(`Maximum ${MAX_ORDERS} order codes`);
            return;
        }
        setBusy(true);
        setError('');
        try {
            const result = await runHacExport({
                env,
                hacUrl: hacUrl.trim() || hacFromEnv.trim() || undefined,
                orderCode: codes.join(','),
                headless: true
            });
            if (result.ok && result.snapshot?.orders?.length) {
                const next = result.snapshot;
                setReport(next);
                const available = allFieldIds(next.tables || []);
                const saved = readSavedFields();
                const nextSelected = new Set<string>();
                if (!saved?.length) {
                    available.forEach(id => nextSelected.add(id));
                } else {
                    const savedSet = new Set(saved);
                    const savedTables = new Set(saved.map(id => id.split('.')[0]));
                    available.forEach(id => {
                        const table = id.split('.')[0];
                        if (savedSet.has(id) || !savedTables.has(table)) {
                            nextSelected.add(id);
                        }
                    });
                    if (nextSelected.size === 0) {
                        available.forEach(id => nextSelected.add(id));
                    }
                }
                setSelected(nextSelected);
            } else {
                setReport(null);
                setError(result.error || result.snapshot?.error || 'Hybris export failed');
            }
        } catch (caught) {
            setReport(null);
            setError(parseError(caught));
        } finally {
            setBusy(false);
        }
    };

    const toggleField = (id: string) => {
        setSelected(current => {
            const next = new Set(current);
            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }
            localStorage.setItem(FIELD_KEY, JSON.stringify([...next]));
            return next;
        });
    };

    const toggleTable = (table: ExportTable, on: boolean) => {
        setSelected(current => {
            const next = new Set(current);
            for (const field of table.fields || []) {
                const id = fieldId(table.id, field.key);
                if (on) {
                    next.add(id);
                } else {
                    next.delete(id);
                }
            }
            localStorage.setItem(FIELD_KEY, JSON.stringify([...next]));
            return next;
        });
    };

    return (
        <div className="-m-6 min-h-full bg-background p-6 space-y-4">
            <div>
                <h1 className="text-xl font-semibold">Order Excel</h1>
                <p className="text-sm text-muted-foreground mt-1">
                    Paste 1–{MAX_ORDERS} order codes. Hub runs HAC Groovy, then you pick amount fields and download one sheet.
                </p>
            </div>

            <div className="bg-card border rounded-xl p-4 space-y-3">
                <label className="block">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Order codes</span>
                    <textarea
                        value={orderCodes}
                        onChange={e => setOrderCodes(e.target.value)}
                        rows={3}
                        className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm font-mono"
                        placeholder={SAMPLE}
                    />
                    <span className="text-xs text-muted-foreground">{codes.length} / {MAX_ORDERS} orders</span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
                    <label className="flex-1">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">HAC URL</span>
                        <input value={hacUrl} onChange={e => setHacUrl(e.target.value)} className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm font-mono" />
                    </label>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => void run()}
                        className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-40"
                    >
                        {busy ? 'Fetching from HAC…' : 'Fetch orders'}
                    </button>
                    <button
                        type="button"
                        disabled={!report || busy}
                        onClick={() => {
                            if (report) {
                                downloadExcel(report, selected);
                            }
                        }}
                        className="px-4 py-2 rounded-lg border text-sm font-semibold disabled:opacity-40"
                    >
                        Download Excel
                    </button>
                </div>
                {error ? <p className="text-sm text-destructive">{error}</p> : null}
            </div>

            {report ? (
                <>
                    <div className="bg-card border rounded-xl p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 className="text-sm font-semibold">Amount fields</h2>
                            <span className="text-xs text-muted-foreground">{selected.size} selected · unchecked columns stay out of Excel</span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                            {tables.map(table => (
                                <div key={table.id} className="border rounded-lg p-3">
                                    <div className="flex items-center justify-between gap-2 mb-2">
                                        <span className="text-sm font-semibold">{table.label}</span>
                                        <span className="flex gap-2 text-[11px]">
                                            <button type="button" className="text-primary font-semibold" onClick={() => toggleTable(table, true)}>All</button>
                                            <button type="button" className="text-muted-foreground font-semibold" onClick={() => toggleTable(table, false)}>None</button>
                                        </span>
                                    </div>
                                    <div className="max-h-48 overflow-auto space-y-1">
                                        {(table.fields || []).length ? (table.fields || []).map(field => {
                                            const id = fieldId(table.id, field.key);
                                            return (
                                                <label key={id} className="flex items-center gap-2 text-xs">
                                                    <input type="checkbox" checked={selected.has(id)} onChange={() => toggleField(id)} />
                                                    <span className="font-mono">{field.label}</span>
                                                </label>
                                            );
                                        }) : <p className="text-xs text-muted-foreground">No numeric fields on these orders</p>}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="bg-card border rounded-xl overflow-hidden">
                        <div className="px-4 py-3 flex items-center justify-between">
                            <h2 className="text-sm font-semibold">Preview</h2>
                            <span className="text-xs text-muted-foreground">{preview.length} rows · order columns merge in Excel</span>
                        </div>
                        <div className="overflow-auto max-h-[480px]">
                            <table className="min-w-full text-left text-xs">
                                <thead className="bg-muted sticky top-0">
                                    <tr>
                                        {columns.map(col => (
                                            <th key={col.id} className="px-2 py-1.5 font-semibold whitespace-nowrap">{col.header}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {preview.map((row, index) => (
                                        <tr key={`${row.order.code}-${row.kind}-${index}`} className={row.kind === 'ORDER' ? 'bg-muted/40 font-medium' : 'border-t'}>
                                            {columns.map(col => (
                                                <td key={col.id} className="px-2 py-1 whitespace-nowrap">{cellValue(col, row)}</td>
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            ) : null}
        </div>
    );
};
