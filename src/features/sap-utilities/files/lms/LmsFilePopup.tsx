import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Download, X } from 'lucide-react';
import { toast } from '../../../../components/ui/Toast';
import { HacFilePayload } from '../hacFileApi';
import {
    FieldDoc,
    catalogFiles,
    cdiFieldDoc,
    displayName,
    fileChannel,
    fileFormat,
    fileHeading,
    isS3Uri,
    parseCsv,
    s3Trail,
    prettyXml,
    txtFieldDoc,
    xmlFieldDoc
} from './lmsFileMeta';

function downloadMime(file: HacFilePayload): string {
    const format = fileFormat(file);
    if (format === 'xml') {
        return 'application/xml;charset=utf-8';
    }
    if (format === 'cdi') {
        return 'text/csv;charset=utf-8';
    }
    return 'text/plain;charset=utf-8';
}

export function downloadLmsFile(file: HacFilePayload) {
    const body = file.content || '';
    const name = file.name || `${file.kind || 'file'}.txt`;
    const blob = new Blob([body], { type: downloadMime(file) });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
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

export function LmsFileList({ files, empty }: { files: HacFilePayload[]; empty?: string }) {
    const [open, setOpen] = useState<HacFilePayload | null>(null);
    const catalog = catalogFiles(files);
    if (!catalog.length) {
        return <p className="text-xs text-muted-foreground">{empty || 'No LMS files yet.'}</p>;
    }
    const groups = [
        { title: 'Sales XML', items: catalog.filter(file => fileFormat(file) === 'xml' && fileChannel(file) === 'Sales') },
        { title: 'Return XML', items: catalog.filter(file => fileFormat(file) === 'xml' && fileChannel(file) === 'Return') },
        { title: 'Sales TXT', items: catalog.filter(file => fileFormat(file) === 'txt' && fileChannel(file) === 'Sales') },
        { title: 'Return TXT', items: catalog.filter(file => fileFormat(file) === 'txt' && fileChannel(file) === 'Return') },
        { title: 'Sales CDI', items: catalog.filter(file => fileFormat(file) === 'cdi' && fileChannel(file) === 'Sales') },
        { title: 'Return CDI', items: catalog.filter(file => fileFormat(file) === 'cdi' && fileChannel(file) === 'Return') },
        { title: 'Customer CDI', items: catalog.filter(file => fileFormat(file) === 'cdi' && fileChannel(file) === 'Customer') },
        { title: 'Master sales', items: catalog.filter(file => fileChannel(file) === 'Master') },
        { title: 'Merchant sales', items: catalog.filter(file => fileChannel(file) === 'Merchant') }
    ];
    return (
        <>
            <div className="space-y-3">
                {groups.map(group => (
                    group.items.length === 0 ? null : (
                        <div key={group.title} className="space-y-1">
                            <p className="text-[10px] font-bold uppercase text-muted-foreground">{group.title}</p>
                            {group.items.map(file => (
                                <button
                                    key={`${file.kind}-${file.s3}-${displayName(file)}`}
                                    type="button"
                                    onClick={() => setOpen(file)}
                                    className="w-full text-left px-2 py-2 rounded-lg border text-[11px] hover:border-primary hover:bg-primary/5"
                                >
                                    <span className="flex flex-wrap items-center gap-1.5">
                                        <ChannelBadge channel={fileChannel(file)} />
                                        <span className="font-semibold">{fileHeading(file)}</span>
                                        {file.truncated && <span className="text-amber-700">truncated</span>}
                                    </span>
                                    <span className="block font-mono truncate mt-0.5">{displayName(file)}</span>
                                    {s3Trail(file) ? (
                                        <span className="block text-[10px] font-mono text-muted-foreground truncate mt-0.5">{s3Trail(file)}</span>
                                    ) : null}
                                </button>
                            ))}
                        </div>
                    )
                ))}
            </div>
            {open && <LmsFilePopup file={open} onClose={() => setOpen(null)} />}
        </>
    );
}

export function S3Details({ file }: { file: HacFilePayload }) {
    if (!isS3Uri(file) && !file.s3) {
        return null;
    }
    if (String(file.s3 || '').startsWith('generated://')) {
        return <p className="text-[10px] text-muted-foreground">Not on S3 — generated in HAC for this run.</p>;
    }
    const trail = s3Trail(file);
    return (
        <div className="text-[10px] font-mono text-muted-foreground space-y-0.5 break-all">
            {trail && <p>{trail}</p>}
            {file.s3Bucket && <p>bucket: {file.s3Bucket}</p>}
            {file.s3Folder && <p>folder: {file.s3Folder}</p>}
            {file.s3Key && <p>key: {file.s3Key}</p>}
            {file.s3Endpoint && <p>endpoint: {file.s3Endpoint}</p>}
            {file.s3 && <p>{file.s3}</p>}
            {file.env && <p>env: {file.env} (Hybris config for this env; next Find refreshes it)</p>}
        </div>
    );
}

function ChannelBadge({ channel }: { channel: ReturnType<typeof fileChannel> }) {
    const cls = channel === 'Return'
        ? 'bg-rose-100 text-rose-900'
        : channel === 'Customer'
            ? 'bg-sky-100 text-sky-900'
            : channel === 'Master'
                ? 'bg-violet-100 text-violet-900'
                : channel === 'Merchant'
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-emerald-100 text-emerald-900';
    return <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${cls}`}>{channel}</span>;
}

export function LmsFilePopup({ file, onClose }: { file: HacFilePayload; onClose: () => void }) {
    const channel = fileChannel(file);
    const format = fileFormat(file);
    const [doc, setDoc] = useState<FieldDoc & { value?: string } | null>(null);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const select = (next: FieldDoc, value?: string) => setDoc({ ...next, value });

    return (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
            <div
                className="bg-card border rounded-xl shadow-2xl w-full max-w-6xl max-h-[90vh] overflow-hidden flex flex-col"
                onClick={event => event.stopPropagation()}
            >
                <header className="px-4 py-3 border-b flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                            <ChannelBadge channel={channel} />
                            <p className="text-sm font-bold">{fileHeading(file)}</p>
                        </div>
                        <p className="text-[11px] font-mono break-all">{displayName(file)}</p>
                        <S3Details file={file} />
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                        {file.content && (
                            <>
                                <button type="button" onClick={() => void copyText(file.kind || 'file', file.content)} className="px-2 py-1 border text-[11px] font-bold rounded-lg inline-flex items-center gap-1">
                                    <Copy className="w-3 h-3" /> Copy
                                </button>
                                <button type="button" onClick={() => downloadLmsFile(file)} className="px-2 py-1 border text-[11px] font-bold rounded-lg inline-flex items-center gap-1">
                                    <Download className="w-3 h-3" /> Download
                                </button>
                            </>
                        )}
                        <button type="button" onClick={onClose} className="p-1.5 border rounded-lg" aria-label="Close">
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                </header>
                <div className="flex-1 min-h-0 overflow-auto p-4">
                    {!file.content ? (
                        <p className="text-xs text-muted-foreground">
                            {(file.s3 || '').startsWith('generated://')
                                ? 'This report was listed but the CSV body was not printed. Check the HAC log.'
                                : 'File is listed on S3 but the body was not printed. Check HAC log, or Generate if missing.'}
                        </p>
                    ) : format === 'cdi' ? (
                        <CdiTable
                            text={file.content}
                            onSelect={select}
                            hint={channel === 'Master' || channel === 'Merchant'
                                ? `${channel} sales CSV for this order — same converters as the Hybris Excel download. Click a header or cell.`
                                : undefined}
                        />
                    ) : format === 'xml' ? (
                        <XmlView text={file.content} onSelect={select} />
                    ) : (
                        <TxtView text={file.content} onSelect={select} />
                    )}
                </div>
                {doc && (
                    <aside className="border-t bg-muted/40 px-4 py-3 text-xs space-y-1">
                        <p className="font-bold">{doc.label}</p>
                        <p><span className="text-muted-foreground">Hybris source: </span>{doc.hybris}</p>
                        <p><span className="text-muted-foreground">What this field is: </span>{doc.formula}</p>
                        {doc.value != null && doc.value !== '' && (
                            <p><span className="text-muted-foreground">Clicked: </span><span className="font-mono break-all">{doc.value}</span></p>
                        )}
                    </aside>
                )}
            </div>
        </div>
    );
}

function TxtView({ text, onSelect }: { text: string; onSelect: (doc: FieldDoc, value?: string) => void }) {
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    return (
        <div className="space-y-2">
            <p className="text-[10px] text-muted-foreground">Shown as the TXT file. Click a value — descriptions follow the LMS record type on that line (101 header, 111 item, 131 tender, …).</p>
            <pre className="text-[11px] leading-5 font-mono whitespace-pre bg-zinc-950 text-zinc-100 rounded-lg p-3 overflow-auto min-h-[240px]">
                {lines.map((line, index) => {
                    const cols = line.includes('|') ? line.split('|') : null;
                    return (
                    <div key={index}>
                        {cols
                            ? cols.map((col, colIndex) => (
                                <span key={colIndex}>
                                    {colIndex > 0 ? <span className="text-zinc-500">|</span> : null}
                                    <button
                                        type="button"
                                        className="hover:bg-amber-400/30 hover:text-white rounded-sm"
                                        onClick={() => onSelect(txtFieldDoc(cols, colIndex), col)}
                                    >
                                        {col || ' '}
                                    </button>
                                </span>
                            ))
                            : <span>{line || ' '}</span>}
                        {'\n'}
                    </div>
                    );
                })}
            </pre>
        </div>
    );
}

function CdiTable({ text, onSelect, hint }: { text: string; onSelect: (doc: FieldDoc, value?: string) => void; hint?: string }) {
    const rows = useMemo(() => parseCsv(text), [text]);
    const rawHeader = rows[0] || [];
    const body = rows.slice(1);
    const width = Math.max(rawHeader.length, ...body.map(row => row.length), 0);
    const header = Array.from({ length: width }, (_, index) => rawHeader[index]?.replace(/^\uFEFF/, '') || `Column ${index + 1}`);
    if (!rows.length) {
        return <p className="text-xs text-muted-foreground">CSV file is empty.</p>;
    }
    return (
        <div className="space-y-2">
            <p className="text-[10px] text-muted-foreground">
                {hint || `${width} columns from this CDI extract. Scroll sideways for the rest. Click a header or cell for the field logic.`}
            </p>
            <div className="overflow-auto border rounded-lg max-h-[60vh]">
            <table className="text-[11px] text-left min-w-max">
                <thead className="bg-muted/50 sticky top-0">
                    <tr>
                        {header.map((col, index) => (
                            <th key={index} className="px-2 py-1.5 font-semibold border-b whitespace-nowrap">
                                <button type="button" className="hover:text-primary" onClick={() => onSelect(cdiFieldDoc(col, index), col)}>
                                    {col}
                                </button>
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {body.map((row, rowIndex) => (
                        <tr key={rowIndex} className="odd:bg-muted/20">
                            {header.map((col, index) => {
                                const cell = row[index] ?? '';
                                return (
                                <td key={index} className="px-2 py-1 border-b font-mono whitespace-nowrap">
                                    <button type="button" className="hover:text-primary" onClick={() => onSelect(cdiFieldDoc(col, index), cell)}>
                                        {cell || '—'}
                                    </button>
                                </td>
                                );
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
            </div>
        </div>
    );
}

function XmlView({ text, onSelect }: { text: string; onSelect: (doc: FieldDoc, value?: string) => void }) {
    const pretty = useMemo(() => prettyXml(text), [text]);
    const lines = pretty.split('\n');
    const stack: string[] = [];
    return (
        <div className="space-y-2">
            <p className="text-[10px] text-muted-foreground">Click a tag name or its value — descriptions follow the LMS XML command, same idea as TXT record types.</p>
            <pre className="text-[11px] font-mono whitespace-pre bg-muted/30 rounded-lg p-3 overflow-auto">
                {lines.map((line, index) => {
                    const parsed = parseXmlLine(line);
                    const path = parsed?.tag && !parsed.closing ? [...stack, parsed.tag] : [...stack];
                    const node = <XmlLine key={index} line={line} path={path} onSelect={onSelect} />;
                    if (parsed?.opening && !parsed.selfClose && !parsed.closing && !/<\/[\w.:-]+>\s*$/.test(parsed.tail)) {
                        stack.push(parsed.tag);
                    }
                    if (parsed?.closing && stack.length) {
                        stack.pop();
                    }
                    return node;
                })}
            </pre>
        </div>
    );
}

function parseXmlLine(line: string): { indent: string; opening: boolean; closing: boolean; selfClose: boolean; tag: string; rest: string; tail: string } | null {
    const match = /^( *)(<\/?)((?:[\w.-]+:)?[\w.-]+)([^>]*)>(.*)$/.exec(line);
    if (!match) {
        return null;
    }
    const rest = match[4] || '';
    const opening = match[2] === '<';
    const closing = match[2] === '</';
    return {
        indent: match[1],
        opening,
        closing,
        selfClose: opening && /\/\s*$/.test(rest),
        tag: match[3],
        rest,
        tail: match[5] || ''
    };
}

function XmlLine({ line, path, onSelect }: { line: string; path: string[]; onSelect: (doc: FieldDoc, value?: string) => void }) {
    const parsed = parseXmlLine(line);
    if (!parsed) {
        return <span>{line}{'\n'}</span>;
    }
    const closeMatch = /<\/[\w.:-]+>\s*$/.exec(parsed.tail);
    const inner = closeMatch ? parsed.tail.slice(0, parsed.tail.length - closeMatch[0].length) : parsed.tail;
    const textValue = inner.trim();
    const doc = xmlFieldDoc(parsed.tag, path);
    return (
        <span>
            {parsed.indent}
            {parsed.closing ? '</' : '<'}
            <button type="button" className="text-sky-700 hover:underline" onClick={() => onSelect(doc, textValue || undefined)}>
                {parsed.tag}
            </button>
            {parsed.rest.replace(/\/\s*$/, '')}
            {parsed.selfClose ? ' /' : ''}
            {'>'}
            {textValue ? (
                <button type="button" className="text-amber-700 hover:underline" onClick={() => onSelect(doc, textValue)}>
                    {inner}
                </button>
            ) : inner}
            {closeMatch ? closeMatch[0] : ''}
            {'\n'}
        </span>
    );
}
