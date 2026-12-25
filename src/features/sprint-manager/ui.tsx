import React from 'react';

export const inputClass = 'w-full rounded-md border border-border bg-background px-2 py-1 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/40';
export const buttonClass = 'inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50';
export const primaryButtonClass = 'inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90 disabled:opacity-50';

export const formatMd = (value: number | null | undefined) => {
  if (value === null || value === undefined) return '—';
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? rounded.toFixed(1) : String(rounded);
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const formatDate = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const [year, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
};
export const formatShortDate = (iso: string) => {
  const [, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]}`;
};

export const toNumberOrNull = (value: string) => (value.trim() === '' ? null : Number(value));

export const Panel: React.FC<{ title: string; subtitle?: string; actions?: React.ReactNode; children: React.ReactNode; className?: string }> = ({ title, subtitle, actions, children, className = '' }) => (
  <section className={`rounded-xl border border-border bg-card shadow-sm ${className}`}>
    <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
    {children}
  </section>
);

export const Badge: React.FC<{ tone?: 'green' | 'amber' | 'red' | 'blue' | 'slate'; children: React.ReactNode }> = ({ tone = 'slate', children }) => {
  const tones = {
    green: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    amber: 'bg-amber-100 text-amber-800 border-amber-200',
    red: 'bg-red-100 text-red-700 border-red-200',
    blue: 'bg-blue-100 text-blue-800 border-blue-200',
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return <span className={`inline-flex items-center whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-medium ${tones[tone]}`}>{children}</span>;
};

export const CheckBadge: React.FC<{ check: string }> = ({ check }) => (
  <Badge tone={check === 'OK' ? 'green' : check.startsWith('Over') || check.startsWith('Outside') ? 'amber' : 'red'}>{check}</Badge>
);

export const statusTone = (status: string | null) =>
  status === 'Done' ? 'green' : status === 'Blocked' ? 'red' : status === 'In progress' ? 'blue' : 'slate';

export const Th: React.FC<{ children?: React.ReactNode; right?: boolean; className?: string }> = ({ children, right, className = '' }) => (
  <th className={`whitespace-nowrap px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground ${right ? 'text-right' : 'text-left'} ${className}`}>{children}</th>
);
export const Td: React.FC<{ children?: React.ReactNode; right?: boolean; className?: string; colSpan?: number }> = ({ children, right, className = '', colSpan }) => (
  <td colSpan={colSpan} className={`px-3 py-2 align-top ${right ? 'text-right tabular-nums' : ''} ${className}`}>{children}</td>
);

export const EmptyRow: React.FC<{ colSpan: number; children: React.ReactNode }> = ({ colSpan, children }) => (
  <tr><td colSpan={colSpan} className="px-3 py-6 text-center text-sm text-muted-foreground">{children}</td></tr>
);
