import React, { useState } from 'react';
import { HeartHandshake, AlertCircle, RefreshCw, ToggleLeft, ShieldAlert, Sparkles, CheckCircle2 } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import { toast } from '../../components/ui/Toast';

interface FlakyTest {
  id: string;
  name: string;
  module: string;
  flakeRate: number;
  autoRetry: boolean;
  lastFailureDate: string;
}

const INITIAL_FLAKY_TESTS: FlakyTest[] = [
  { id: 'flake-1', name: 'Authorize Credit Card via Stripe Payment Gateway', module: 'Commerce', flakeRate: 14.2, autoRetry: true, lastFailureDate: '2026-05-22 14:15' },
  { id: 'flake-2', name: 'Solr Product Reindexing Outbound Sync CronJob', module: 'SAP Commerce', flakeRate: 8.5, autoRetry: true, lastFailureDate: '2026-05-21 16:30' },
  { id: 'flake-3', name: 'Retrieve Customer Digital Profile session token', module: 'API Identity', flakeRate: 5.1, autoRetry: false, lastFailureDate: '2026-05-20 09:12' }
];

const ROOT_CAUSE_DATA = [
  { name: 'Gateway Timeout', value: 45, color: '#f43f5e' },
  { name: 'DOM Assertions Mismatch', value: 30, color: '#f59e0b' },
  { name: 'SAP ERP Thread Locks', value: 15, color: '#0ea5e9' },
  { name: 'API Schema Violations', value: 10, color: '#a855f7' }
];

const FLAKY_CHART_DATA = [
  { name: 'Stripe Auth', rate: 14 },
  { name: 'Solr Sync', rate: 8 },
  { name: 'Session Token', rate: 5 },
  { name: 'Tax Rates API', rate: 3 },
  { name: 'Address Validation', rate: 2 }
];

export const ReliabilityMetrics: React.FC = () => {
  const [flakyTests, setFlakyTests] = useState<FlakyTest[]>(INITIAL_FLAKY_TESTS);

  const handleToggleRetry = (id: string, name: string) => {
    setFlakyTests(prev => prev.map(t => {
      if (t.id === id) {
        const nextState = !t.autoRetry;
        toast.success(
          nextState ? 'Auto-Retry Enabled' : 'Auto-Retry Disabled',
          `Tests "${name}" will ${nextState ? 'now automatically retry up to 3 times on failure.' : 'no longer auto-retry.'}`
        );
        return { ...t, autoRetry: nextState };
      }
      return t;
    }));
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
          <HeartHandshake className="w-5 h-5 text-primary animate-pulse" />
          <span>Reliability & Flakiness Metrics</span>
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Diagnose automated test suite flakiness, isolate downstream failure root causes with visual charts, and configure auto-retry heuristics.
        </p>
      </div>

      {/* High level reliability KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="border rounded-xl bg-card p-4 shadow-sm text-left">
          <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Mean Time to Repair (MTTR)</span>
          <span className="text-xl font-bold font-mono text-foreground mt-1 block">14.5 Mins</span>
        </div>

        <div className="border rounded-xl bg-card p-4 shadow-sm text-left">
          <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">System Reliability Index</span>
          <span className="text-xl font-bold font-mono text-emerald-500 mt-1 block">98.42%</span>
        </div>

        <div className="border rounded-xl bg-card p-4 shadow-sm text-left">
          <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Flaky Test Cases Detected</span>
          <span className="text-xl font-bold font-mono text-amber-500 mt-1 block">3 Flakes</span>
        </div>

        <div className="border rounded-xl bg-card p-4 shadow-sm text-left">
          <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Auto-Retry Coverage</span>
          <span className="text-xl font-bold font-mono text-foreground mt-1 block">66.7%</span>
        </div>
      </div>

      {/* Failure Root Cause charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Root cause donut chart */}
        <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2 flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 text-rose-500" />
            Downstream Failures Root Cause Distribution
          </span>

          <div className="h-[260px] w-full text-xs">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={ROOT_CAUSE_DATA}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={90}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {ROOT_CAUSE_DATA.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend verticalAlign="bottom" height={36} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Flakiest tests horizontal bar chart */}
        <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2 flex items-center gap-1.5">
            <RefreshCw className="w-4 h-4 text-primary animate-spin" />
            Flakiest Codebase Test Cases (Flake Rate %)
          </span>

          <div className="h-[260px] w-full text-xs">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart layout="vertical" data={FLAKY_CHART_DATA} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                <XAxis type="number" stroke="currentColor" opacity={0.4} />
                <YAxis dataKey="name" type="category" stroke="currentColor" opacity={0.4} width={80} />
                <Tooltip contentStyle={{ backgroundColor: 'var(--card)', borderRadius: '8px', border: '1px solid var(--border)' }} />
                <Bar name="Flake Percentage" dataKey="rate" fill="var(--primary)" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Flaky Tests Shield Manager list */}
      <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4 text-left">
        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2 flex items-center gap-1.5">
          <ToggleLeft className="w-4 h-4 text-primary" />
          Flaky Tests Shield Manager & Retry Configurations
        </span>

        <div className="divide-y divide-border/60">
          {flakyTests.map(test => (
            <div key={test.id} className="flex flex-wrap items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div className={`p-2 rounded bg-amber-500/10 text-amber-500 border border-amber-500/20 flex-shrink-0`}>
                  <ShieldAlert className="w-4 h-4 animate-bounce" />
                </div>
                <div className="min-w-0">
                  <span className="font-bold text-xs text-foreground block">{test.name}</span>
                  <div className="flex gap-2 text-[10px] text-muted-foreground mt-1 flex-wrap">
                    <span>Module: <strong className="text-foreground">{test.module}</strong></span>
                    <span>•</span>
                    <span>Flake Probability: <strong className="text-amber-500 font-bold">{test.flakeRate}%</strong></span>
                    <span>•</span>
                    <span>Last Fault Trace: <strong className="text-foreground font-mono">{test.lastFailureDate}</strong></span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2 border px-3 py-1.5 rounded-lg bg-background/50 text-xs">
                  <div className="flex flex-col text-right">
                    <span className="font-bold text-foreground text-[10px]">AUTO-RETRY SHIELD</span>
                    <span className="text-[8px] text-muted-foreground">Retry 3x on crash</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={test.autoRetry}
                    onChange={() => handleToggleRetry(test.id, test.name)}
                    className="rounded border-border bg-background h-4 w-4 text-primary focus:ring-0 focus:outline-none accent-primary cursor-pointer"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
