import React from 'react';
import { BarChart3, TrendingUp, HelpCircle, CheckCircle, Activity, Award, ShieldCheck } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, AreaChart, Area } from 'recharts';

interface SprintMetric {
  label: string;
  current: string | number;
  previous: string | number;
  change: string;
  isPositive: boolean;
}

const SPRINT_METRICS: SprintMetric[] = [
  { label: 'Total Test Runs', current: 1420, previous: 1150, change: '+23.4%', isPositive: true },
  { label: 'Automation Success Rate', current: '94.5%', previous: '91.2%', change: '+3.3%', isPositive: true },
  { label: 'Average Execution Time', current: '8.4 min', previous: '11.2 min', change: '-25.0%', isPositive: true },
  { label: 'Test Coverage Ratio', current: '88.2%', previous: '84.0%', change: '+4.2%', isPositive: true }
];

const MODULE_DATA = [
  { name: 'Commerce E2E', Passed: 450, Failed: 12 },
  { name: 'SAP Integration', Passed: 380, Failed: 34 },
  { name: 'Identity APIs', Passed: 512, Failed: 8 },
  { name: 'HAC Groovy Scripts', Passed: 95, Failed: 2 }
];

const RUN_TRENDS_DATA = [
  { day: 'Mon', Runs: 120, AvgDuration: 9.8 },
  { day: 'Tue', Runs: 145, AvgDuration: 9.2 },
  { day: 'Wed', Runs: 190, AvgDuration: 8.9 },
  { day: 'Thu', Runs: 165, AvgDuration: 8.5 },
  { day: 'Fri', Runs: 210, AvgDuration: 8.4 },
  { day: 'Sat', Runs: 95, AvgDuration: 8.0 },
  { day: 'Sun', Runs: 80, AvgDuration: 7.9 }
];

export const AnalyticsOverview: React.FC = () => {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-primary animate-pulse" />
          <span>Analytics & Sprint Overview</span>
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          View comparative QA quality metrics, analyze sprint execution velocity, monitor code coverage gains, and track cross-module execution trends.
        </p>
      </div>

      {/* Sprint Comparative KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {SPRINT_METRICS.map((metric, idx) => (
          <div key={idx} className="border rounded-xl bg-card p-4 shadow-sm space-y-1 relative text-left">
            <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">
              {metric.label}
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-xl font-extrabold font-mono text-foreground">{metric.current}</span>
              <span className={`text-[10px] font-bold ${metric.isPositive ? 'text-emerald-500' : 'text-rose-500'}`}>
                {metric.change}
              </span>
            </div>
            <span className="text-[8px] text-muted-foreground block leading-none">
              vs Previous Sprint ({metric.previous})
            </span>
          </div>
        ))}
      </div>

      {/* Recharts comparison charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Module Success Bar Chart */}
        <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2 flex items-center gap-1.5">
            <CheckCircle className="w-4 h-4 text-emerald-500" />
            Active Sprints - Success vs Failure by Module
          </span>

          <div className="h-[280px] w-full text-xs">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={MODULE_DATA} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                <XAxis dataKey="name" stroke="currentColor" opacity={0.4} />
                <YAxis stroke="currentColor" opacity={0.4} />
                <Tooltip contentStyle={{ backgroundColor: 'var(--card)', borderRadius: '8px', border: '1px solid var(--border)' }} />
                <Legend />
                <Bar name="Passed Tests" dataKey="Passed" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar name="Failed Tests" dataKey="Failed" fill="#f43f5e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Daily execution counts and duration area chart */}
        <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2 flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-primary animate-pulse" />
            Weekly Execution Volumes & Runtime Trends
          </span>

          <div className="h-[280px] w-full text-xs">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={RUN_TRENDS_DATA} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorRuns" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.25}/>
                    <stop offset="95%" stopColor="var(--primary)" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                <XAxis dataKey="day" stroke="currentColor" opacity={0.4} />
                <YAxis stroke="currentColor" opacity={0.4} />
                <Tooltip contentStyle={{ backgroundColor: 'var(--card)', borderRadius: '8px', border: '1px solid var(--border)' }} />
                <Legend />
                <Area type="monotone" name="Total Runs Completed" dataKey="Runs" stroke="var(--primary)" fillOpacity={1} fill="url(#colorRuns)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Coverage Grid & QA Badges */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="border rounded-xl bg-card p-5 shadow-sm space-y-3 text-left">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2">
            Coverage Health Distribution
          </span>

          <div className="space-y-3.5">
            {[
              { name: 'API Coverage (REST Routes)', percent: 92, color: 'bg-emerald-500' },
              { name: 'Commerce Funnel (Browsing, Checkout)', percent: 86, color: 'bg-primary' },
              { name: 'SAP ERP Integration Syncs', percent: 74, color: 'bg-amber-500' }
            ].map((cov, idx) => (
              <div key={idx} className="space-y-1 text-xs">
                <div className="flex justify-between font-semibold">
                  <span>{cov.name}</span>
                  <span className="font-mono text-primary">{cov.percent}%</span>
                </div>
                <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                  <div className={`h-full ${cov.color}`} style={{ width: `${cov.percent}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="border rounded-xl bg-card p-5 shadow-sm space-y-3 text-left">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2">
            Sprint Quality Awards
          </span>

          <div className="space-y-3 text-xs leading-relaxed text-muted-foreground">
            <div className="flex gap-2.5 items-start">
              <div className="p-1 rounded bg-emerald-500/10 text-emerald-500 flex-shrink-0">
                <Award className="w-4 h-4" />
              </div>
              <div>
                <span className="font-bold text-foreground block">Zero Critical Production Outages</span>
                Successfully executed all staging/release sanity checks with zero regressions hitting live customers.
              </div>
            </div>

            <div className="flex gap-2.5 items-start">
              <div className="p-1 rounded bg-sky-500/10 text-sky-500 flex-shrink-0">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <span className="font-bold text-foreground block">25% Average Execution Speedup</span>
                Improved browser webdriver caching and concurrency queues reducing automated pipeline waits.
              </div>
            </div>
          </div>
        </div>

        <div className="border rounded-xl bg-card p-5 shadow-sm space-y-3 text-left">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2">
            Compliance & SLAs Audit
          </span>

          <div className="p-3.5 border rounded-lg bg-background/50 text-xs flex flex-col justify-center gap-2">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Sprint SLA Target</span>
              <span className="font-bold text-foreground font-mono">99.90% SLA</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Incident MTTR (Resolve)</span>
              <span className="font-bold text-foreground font-mono">14.2 Mins</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">QA Security Compliance</span>
              <span className="font-bold text-emerald-500 font-bold uppercase text-[10px] flex items-center gap-0.5">
                <ShieldCheck className="w-3.5 h-3.5" /> SECURE-GOLD
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
