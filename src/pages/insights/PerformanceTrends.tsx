import React from 'react';
import { TrendingUp, Activity, Clock, Server, Zap, ShieldCheck } from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend, BarChart, Bar } from 'recharts';

interface LatencyProfile {
  path: string;
  method: 'GET' | 'POST' | 'PUT';
  avgMs: number;
  p95Ms: number;
  slaLimit: number;
  status: 'passed' | 'warning' | 'failed';
}

const ENDPOINT_PROFILES: LatencyProfile[] = [
  { path: '/api/v1/products/search', method: 'GET', avgMs: 85, p95Ms: 120, slaLimit: 200, status: 'passed' },
  { path: '/api/v1/carts/me/entries', method: 'POST', avgMs: 142, p95Ms: 220, slaLimit: 250, status: 'passed' },
  { path: '/api/v1/payments/authorize-charge', method: 'POST', avgMs: 580, p95Ms: 960, slaLimit: 800, status: 'warning' },
  { path: '/api/v1/orders/submit', method: 'POST', avgMs: 310, p95Ms: 440, slaLimit: 500, status: 'passed' }
];

const HOURLY_LATENCY_DATA = [
  { time: '00:00', Avg: 110, P95: 180 },
  { time: '04:00', Avg: 95, P95: 160 },
  { time: '08:00', Avg: 182, P95: 340 },
  { time: '12:00', Avg: 210, P95: 410 },
  { time: '16:00', Avg: 195, P95: 380 },
  { time: '20:00', Avg: 140, P95: 250 }
];

const CHECKOUT_DURATION_DATA = [
  { day: 'Mon', Duration: 3.4 },
  { day: 'Tue', Duration: 3.1 },
  { day: 'Wed', Duration: 4.2 },
  { day: 'Thu', Duration: 3.8 },
  { day: 'Fri', Duration: 4.8 },
  { day: 'Sat', Duration: 2.9 },
  { day: 'Sun', Duration: 2.5 }
];

export const PerformanceTrends: React.FC = () => {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
          <TrendingUp className="w-5 h-5 text-primary animate-pulse" />
          <span>Latency & Performance Trends</span>
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Audit API endpoint latency over time, review peak load performance thresholds, inspect Apdex compliance indexes, and monitor outbound gateway response graphs.
        </p>
      </div>

      {/* Latency KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="border rounded-xl bg-card p-4 shadow-sm text-left">
          <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Average API Latency</span>
          <span className="text-xl font-bold font-mono text-foreground mt-1 block">182 ms</span>
        </div>

        <div className="border rounded-xl bg-card p-4 shadow-sm text-left">
          <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">95th Percentile Latency</span>
          <span className="text-xl font-bold font-mono text-primary mt-1 block">340 ms</span>
        </div>

        <div className="border rounded-xl bg-card p-4 shadow-sm text-left">
          <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Apdex Rating (Satisfied)</span>
          <span className="text-xl font-bold font-mono text-emerald-500 mt-1 block">0.94 / 1.0</span>
        </div>

        <div className="border rounded-xl bg-card p-4 shadow-sm text-left">
          <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Jitter Threshold</span>
          <span className="text-xl font-bold font-mono text-foreground mt-1 block">1.2 ms</span>
        </div>
      </div>

      {/* Latency Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Hourly Latency Area Chart */}
        <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2 flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-primary animate-pulse" />
            24-Hour Average vs P95 API Latency Timeline (ms)
          </span>

          <div className="h-[280px] w-full text-xs">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={HOURLY_LATENCY_DATA} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorAvg" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.25}/>
                    <stop offset="95%" stopColor="var(--primary)" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="colorP95" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.25}/>
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                <XAxis dataKey="time" stroke="currentColor" opacity={0.4} />
                <YAxis stroke="currentColor" opacity={0.4} />
                <Tooltip contentStyle={{ backgroundColor: 'var(--card)', borderRadius: '8px', border: '1px solid var(--border)' }} />
                <Legend />
                <Area type="monotone" name="Avg Latency" dataKey="Avg" stroke="var(--primary)" fillOpacity={1} fill="url(#colorAvg)" strokeWidth={2} />
                <Area type="monotone" name="P95 Latency" dataKey="P95" stroke="#f59e0b" fillOpacity={1} fill="url(#colorP95)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* E2E Checkout Speed Bar Chart */}
        <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2 flex items-center gap-1.5">
            <Server className="w-4 h-4 text-primary" />
            E2E Transaction Checkout Completion Speed (Seconds)
          </span>

          <div className="h-[280px] w-full text-xs">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={CHECKOUT_DURATION_DATA} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                <XAxis dataKey="day" stroke="currentColor" opacity={0.4} />
                <YAxis stroke="currentColor" opacity={0.4} />
                <Tooltip contentStyle={{ backgroundColor: 'var(--card)', borderRadius: '8px', border: '1px solid var(--border)' }} />
                <Legend />
                <Bar name="Checkout Duration (s)" dataKey="Duration" fill="var(--primary)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Latency SLAs endpoint profiles */}
      <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4 text-left">
        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2 flex items-center gap-1.5">
          <Zap className="w-4 h-4 text-primary animate-pulse" />
          Critical Path Endpoint Latency SLA Compliance Profiles
        </span>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b text-muted-foreground font-bold">
                <th className="py-2.5">Endpoint Path</th>
                <th className="py-2.5">HTTP Method</th>
                <th className="py-2.5 text-right font-mono">Avg Latency</th>
                <th className="py-2.5 text-right font-mono">P95 Latency</th>
                <th className="py-2.5 text-right font-mono">SLA Threshold</th>
                <th className="py-2.5 text-center">Compliance Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {ENDPOINT_PROFILES.map((prof, idx) => (
                <tr key={idx} className="hover:bg-accent/30 transition-colors">
                  <td className="py-3 font-mono font-bold text-foreground">{prof.path}</td>
                  <td className="py-3">
                    <span className="px-1.5 py-0.5 rounded bg-muted text-[10px] font-bold font-mono text-foreground">
                      {prof.method}
                    </span>
                  </td>
                  <td className="py-3 text-right font-semibold font-mono text-foreground">{prof.avgMs} ms</td>
                  <td className="py-3 text-right font-semibold font-mono text-foreground">{prof.p95Ms} ms</td>
                  <td className="py-3 text-right font-semibold font-mono text-muted-foreground">&lt; {prof.slaLimit} ms</td>
                  <td className="py-3 text-center">
                    <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                      prof.status === 'passed' ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' :
                      prof.status === 'warning' ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20 animate-pulse' :
                      'bg-rose-500/10 text-rose-500 border border-rose-500/20'
                    }`}>
                      {prof.status === 'passed' ? 'PASSED SLA' : 'WARNING'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
