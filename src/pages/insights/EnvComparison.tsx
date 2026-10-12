import React from 'react';
import { Columns, ShieldCheck, RefreshCw, Network, Zap, CheckCircle2 } from 'lucide-react';
import { toast } from '../../components/ui/Toast';

interface MatrixRow {
  parameter: string;
  dev: string | React.ReactNode;
  uat: string | React.ReactNode;
  staging: string | React.ReactNode;
  prod: string | React.ReactNode;
}

const COMPARISON_ROWS: MatrixRow[] = [
  {
    parameter: 'Active Release Version',
    dev: <code className="text-[10px] font-mono text-primary font-bold">v4.2.1-rc1</code>,
    uat: <code className="text-[10px] font-mono text-foreground">v4.2.0-rc3</code>,
    staging: <code className="text-[10px] font-mono text-foreground">v4.1.8</code>,
    prod: <code className="text-[10px] font-mono text-emerald-500 font-bold">v4.1.7 (Stable)</code>
  },
  {
    parameter: 'Build ID Reference',
    dev: <span className="font-mono text-muted-foreground">#1892</span>,
    uat: <span className="font-mono text-muted-foreground">#1880</span>,
    staging: <span className="font-mono text-muted-foreground">#1872</span>,
    prod: <span className="font-mono text-muted-foreground">#1860</span>
  },
  {
    parameter: 'Operational Health Status',
    dev: <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">Online</span>,
    uat: <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-amber-500/10 text-amber-500 border border-amber-500/20 animate-pulse">Degraded (4.5s wait)</span>,
    staging: <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">Online</span>,
    prod: <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">Online</span>
  },
  {
    parameter: 'Average Host Latency',
    dev: <span className="font-mono font-semibold text-foreground">85 ms</span>,
    uat: <span className="font-mono font-semibold text-rose-500">450 ms</span>,
    staging: <span className="font-mono font-semibold text-foreground">115 ms</span>,
    prod: <span className="font-mono font-semibold text-foreground">182 ms</span>
  },
  {
    parameter: 'Automated Test Compliance',
    dev: <span className="font-mono font-semibold text-foreground">98.5%</span>,
    uat: <span className="font-mono font-semibold text-amber-500">91.0%</span>,
    staging: <span className="font-mono font-semibold text-foreground">96.2%</span>,
    prod: <span className="font-mono font-bold text-emerald-500">100.0%</span>
  },
  {
    parameter: 'Solr Search Index Status',
    dev: <span className="text-[11px] text-muted-foreground">Synced</span>,
    uat: <span className="text-[11px] text-amber-500 font-semibold">Jitter Sync Delay (4m)</span>,
    staging: <span className="text-[11px] text-muted-foreground">Synced</span>,
    prod: <span className="text-[11px] text-muted-foreground">Synced</span>
  },
  {
    parameter: 'Database Infrastructure',
    dev: <span className="text-[11px] text-muted-foreground">H2 Local In-Memory</span>,
    uat: <span className="text-[11px] text-muted-foreground">Oracle 19c Partitioned</span>,
    staging: <span className="text-[11px] text-muted-foreground">Oracle 19c Partitioned</span>,
    prod: <span className="text-[11px] text-foreground font-semibold">Oracle 19c Exadata (HA Cluster)</span>
  },
  {
    parameter: 'Payment Gateway Configuration',
    dev: <span className="text-[11px] text-emerald-500 font-bold uppercase">Stripe Mock (Sandbox)</span>,
    uat: <span className="text-[11px] text-emerald-500 font-bold uppercase">Stripe Mock (Sandbox)</span>,
    staging: <span className="text-[11px] text-emerald-500 font-bold uppercase">Stripe Mock (Sandbox)</span>,
    prod: <span className="text-[11px] text-rose-500 font-bold uppercase">Stripe LIVE Gateway</span>
  }
];

export const EnvComparison: React.FC = () => {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
          <Columns className="w-5 h-5 text-primary animate-pulse" />
          <span>Cross-Environment Comparison</span>
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Map build versions, operational health status parameters, automated compliance ratios, and server settings across the entire infrastructure footprint.
        </p>
      </div>

      {/* Compliance Notice Alert Banner */}
      <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 text-xs text-emerald-600 dark:text-emerald-400 flex items-start gap-3 text-left">
        <ShieldCheck className="w-5 h-5 flex-shrink-0 text-emerald-500 animate-pulse mt-0.5" />
        <div className="space-y-1">
          <span className="font-bold block">Production Environment Fully Compliant</span>
          <span>Outbound sales pipeline checks successfully validated (100% test success rate) in production. UAT contains active latency alerts which are being tracked by the DevOps incident response team.</span>
        </div>
      </div>

      {/* Release comparison matrix table */}
      <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4 text-left">
        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2 flex items-center gap-1.5">
          <Network className="w-4 h-4 text-primary" />
          Cross-Environment Compliance Release Matrix
        </span>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse min-w-[700px]">
            <thead>
              <tr className="border-b text-muted-foreground font-bold">
                <th className="py-3 w-1/3">Parameter / Feature</th>
                <th className="py-3 text-center">Development (DEV)</th>
                <th className="py-3 text-center">UAT (User Acceptance)</th>
                <th className="py-3 text-center">Staging (STAGING)</th>
                <th className="py-3 text-center bg-primary/5 text-primary">Production (PROD)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {COMPARISON_ROWS.map((row, idx) => (
                <tr key={idx} className="hover:bg-accent/30 transition-colors">
                  <td className="py-4 font-semibold text-foreground">{row.parameter}</td>
                  <td className="py-4 text-center">{row.dev}</td>
                  <td className="py-4 text-center">{row.uat}</td>
                  <td className="py-4 text-center">{row.staging}</td>
                  <td className="py-4 text-center bg-primary/5 font-bold">{row.prod}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Action items bottom summary card */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-left">
        <div className="border rounded-xl bg-card p-5 shadow-sm space-y-3">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2">
            Build Delta Analysis
          </span>
          <p className="text-xs text-muted-foreground leading-relaxed">
            The active release version on Development (<code className="text-[10px] font-mono text-primary font-bold">v4.2.1-rc1</code>) is currently <strong>2 micro versions ahead</strong> of Production (<code className="text-[10px] font-mono text-emerald-500 font-bold">v4.1.7</code>). Ramping up automated QA performance stress testing schedules in Staging to prepare for next Thursday's deployment cycle.
          </p>
        </div>

        <div className="border rounded-xl bg-card p-5 shadow-sm space-y-3">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2">
            Environment Sync Commands
          </span>
          <div className="flex gap-3 text-xs">
            <button 
              onClick={() => toast.success('Sync Request Dispatched', 'Dispatched cache flush signals to DEV, UAT, Staging.')}
              className="flex-1 py-2 border hover:bg-accent text-foreground font-semibold rounded-lg text-center transition-colors flex items-center justify-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Flush Host Cache</span>
            </button>
            <button 
              onClick={() => toast.success('Outbound Check Dispatched', 'Triggered full infrastructure latency handshakes.')}
              className="flex-1 py-2 bg-primary hover:bg-primary/95 text-primary-foreground font-semibold rounded-lg text-center transition-colors flex items-center justify-center gap-1 shadow-sm"
            >
              <Zap className="w-3.5 h-3.5 fill-current" />
              <span>Sanity Ping All</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
