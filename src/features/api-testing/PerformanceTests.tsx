import React, { useState, useEffect } from 'react';
import { Activity, Play, StopCircle, Sliders, Server, Zap, RefreshCw, AlertTriangle } from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { toast } from '../../components/ui/Toast';
import { base44 } from '../../lib/base44';

interface PerformanceDataPoint {
  time: string;
  latencyMs: number;
  throughput: number;
  errorRate: number;
}

export const PerformanceTests: React.FC = () => {
  const [endpoint, setEndpoint] = useState('search');
  const [concurrency, setConcurrency] = useState(50);
  const [duration, setDuration] = useState(30);
  const [isRunning, setIsRunning] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const [chartData, setChartData] = useState<PerformanceDataPoint[]>([]);
  const [logs, setLogs] = useState<string[]>(['Load test daemon standing by. Choose thresholds and run simulations.']);
  
  // Realtime KPIs
  const [avgLatency, setAvgLatency] = useState(0);
  const [p95Latency, setP95Latency] = useState(0);
  const [reqsCompleted, setReqsCompleted] = useState(0);
  const [errorPercentage, setErrorPercentage] = useState(0);

  // Active Simulation thread
  useEffect(() => {
    let timer: number | undefined;
    let dataInterval: number | undefined;

    if (isRunning && secondsRemaining > 0) {
      // Countdown timer
      timer = window.setInterval(() => {
        setSecondsRemaining(prev => {
          if (prev <= 1) {
            setIsRunning(false);
            toast.success('Performance Test Completed', `Simulated load test finished. P95 latency: ${p95Latency}ms.`);
            setLogs(l => [...l, `[SUCCESS] - Performance test completed cleanly. Logs dump saved.`]);
            
            // Add entry in audit logs
            base44.entities.AuditLog.create({
              action: 'API Load Test Completed',
              module: 'api',
              details: `Executed simulated API load test on endpoint "${endpoint}" with ${concurrency} VUs. Avg Latency: ${avgLatency}ms. Reqs: ${reqsCompleted}`,
              environment_name: 'Staging',
              user_email: 'vinay.developer@commerce-hub.com',
              severity: 'info',
              created_at: new Date().toISOString()
            }).then(() => {
              window.dispatchEvent(new Event('storage'));
            });

            return 0;
          }
          return prev - 1;
        });
      }, 1000);

      // Generate Data Points every 1.5s
      dataInterval = window.setInterval(() => {
        setChartData(prev => {
          const nextSec = duration - secondsRemaining + 1.5;
          const label = `${Math.floor(nextSec)}s`;
          
          // Generate fluctuating metrics based on endpoint & VUs
          let baseLatency = 45;
          let fluctuation = Math.random() * 20;
          let baseThroughput = 120;

          if (endpoint === 'search') {
            baseLatency = 85 + (concurrency * 0.8);
            baseThroughput = 220 + (concurrency * 1.5);
          } else if (endpoint === 'cart') {
            baseLatency = 140 + (concurrency * 1.2);
            baseThroughput = 110 + (concurrency * 0.9);
          } else if (endpoint === 'payment') {
            baseLatency = 420 + (concurrency * 2.8);
            baseThroughput = 35 + (concurrency * 0.2);
          }

          const latencyMs = Math.round(baseLatency + fluctuation);
          const throughput = Math.round(baseThroughput + (Math.random() * 30));
          const hasError = Math.random() > (0.97 - (concurrency * 0.0001)); // Error rate scales slightly with VUs
          const errorRate = hasError ? Math.round(Math.random() * 2 + 1) : 0;

          // Update statistics
          const newPoint = { time: label, latencyMs, throughput, errorRate };
          const updatedList = [...prev, newPoint].slice(-15); // keep last 15 points

          // Recalculate summary metrics
          const sumLat = updatedList.reduce((acc, p) => acc + p.latencyMs, 0);
          const newAvg = Math.round(sumLat / updatedList.length);
          setAvgLatency(newAvg);
          setP95Latency(Math.round(newAvg * 1.18));
          setReqsCompleted(prevReqs => prevReqs + Math.round(throughput * 1.5));
          setErrorPercentage(Number((updatedList.reduce((acc, p) => acc + p.errorRate, 0) / updatedList.length).toFixed(2)));

          // Append simulated console output
          const logMsg = `[LOAD TEST RUNNER] - Dispatched ${throughput} reqs | Avg Latency: ${latencyMs}ms | Errors: ${errorRate}%`;
          setLogs(l => [...l, logMsg]);

          if (latencyMs > 500) {
            setLogs(l => [...l, `[WARNING] - Latency limit exceeded 500ms threshold on host API servers.`]);
          }

          return updatedList;
        });
      }, 1500);
    }

    return () => {
      if (timer) clearInterval(timer);
      if (dataInterval) clearInterval(dataInterval);
    };
  }, [isRunning, secondsRemaining]);

  const handleStartTest = () => {
    setIsRunning(true);
    setSecondsRemaining(duration);
    setChartData([]);
    setAvgLatency(0);
    setP95Latency(0);
    setReqsCompleted(0);
    setErrorPercentage(0);
    setLogs([
      `[LOAD TEST START] - Initializing performance runner context...`,
      `[LOAD TEST START] - Concurrency target: ${concurrency} Virtual Users (VUs).`,
      `[LOAD TEST START] - End Point: ${endpoint.toUpperCase()} API service URL.`,
      `[LOAD TEST START] - Ramping up connections to cloud API hosts... SUCCESS.`
    ]);
    toast.success('Performance Test Triggered', 'Ramping up Virtual Users...');
  };

  const handleStopTest = () => {
    setIsRunning(false);
    toast.success('Test Stopped', 'Load testing terminated by administrator.');
    setLogs(l => [...l, `[STOP] - Performance test interrupted.`]);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
          <Activity className="w-5 h-5 text-primary animate-pulse" />
          <span>API Performance Load Simulator</span>
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Benchmark REST performance by hammering API routes with virtual concurrent threads. Analyze response times, throughput spikes, and connection failure ratios under heavy loads.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Controls Side Panel */}
        <div className="border rounded-xl bg-card p-5 space-y-4 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2 flex items-center gap-1">
            <Sliders className="w-4 h-4 text-primary" />
            Load Configuration Knobs
          </span>

          <div className="space-y-4">
            {/* Target Endpoint */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase text-muted-foreground">Target Route Endpoint</label>
              <select
                value={endpoint}
                onChange={e => setEndpoint(e.target.value)}
                disabled={isRunning}
                className="w-full p-2 text-xs border rounded-lg bg-background text-foreground focus:outline-none"
              >
                <option value="search">GET /api/v1/products/search (Solr Query)</option>
                <option value="cart">POST /api/v1/carts/entries (Cart Insert)</option>
                <option value="payment">POST /api/v1/payments/authorize (Stripe Gateway)</option>
              </select>
            </div>

            {/* Virtual Users (VU) Slider */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-[10px] font-bold uppercase text-muted-foreground">
                <span>Concurrency (VUs)</span>
                <span className="text-primary font-mono">{concurrency} Users</span>
              </div>
              <input
                type="range"
                min="10"
                max="500"
                step="10"
                value={concurrency}
                onChange={e => setConcurrency(Number(e.target.value))}
                disabled={isRunning}
                className="w-full accent-primary h-1 bg-muted rounded-lg appearance-none cursor-pointer"
              />
            </div>

            {/* Duration Slider */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-[10px] font-bold uppercase text-muted-foreground">
                <span>Test Duration</span>
                <span className="text-primary font-mono">{duration} Seconds</span>
              </div>
              <input
                type="range"
                min="10"
                max="120"
                step="5"
                value={duration}
                onChange={e => setDuration(Number(e.target.value))}
                disabled={isRunning}
                className="w-full accent-primary h-1 bg-muted rounded-lg appearance-none cursor-pointer"
              />
            </div>

            {/* Trigger Button */}
            {isRunning ? (
              <button
                onClick={handleStopTest}
                className="w-full py-2 bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold rounded-lg shadow-sm flex items-center justify-center gap-1.5 transition-colors"
              >
                <StopCircle className="w-4 h-4" />
                <span>Stop Load Test ({secondsRemaining}s)</span>
              </button>
            ) : (
              <button
                onClick={handleStartTest}
                className="w-full py-2 bg-primary hover:bg-primary/95 text-primary-foreground text-xs font-semibold rounded-lg shadow-sm flex items-center justify-center gap-1.5 transition-colors"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Execute Load Simulator</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Performance Analytics */}
        <div className="lg:col-span-2 space-y-6">
          {/* Metrics KPIs Dashboard */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="border rounded-xl bg-card p-4 shadow-sm text-left">
              <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Average Latency</span>
              <span className="text-xl font-bold font-mono text-foreground mt-1 block">
                {avgLatency > 0 ? `${avgLatency} ms` : '—'}
              </span>
            </div>

            <div className="border rounded-xl bg-card p-4 shadow-sm text-left">
              <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">P95 Latency</span>
              <span className="text-xl font-bold font-mono text-primary mt-1 block">
                {p95Latency > 0 ? `${p95Latency} ms` : '—'}
              </span>
            </div>

            <div className="border rounded-xl bg-card p-4 shadow-sm text-left">
              <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Requests Sent</span>
              <span className="text-xl font-bold font-mono text-foreground mt-1 block">
                {reqsCompleted > 0 ? reqsCompleted.toLocaleString() : '—'}
              </span>
            </div>

            <div className="border rounded-xl bg-card p-4 shadow-sm text-left">
              <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Failure Rate</span>
              <span className={`text-xl font-bold font-mono mt-1 block ${errorPercentage > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                {isRunning ? `${errorPercentage}%` : '0%'}
              </span>
            </div>
          </div>

          {/* Recharts Area Line Graphs */}
          <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2 flex items-center justify-between">
              <span>Dynamic Telemetry Analysis</span>
              {isRunning && (
                <span className="flex items-center gap-1 text-[9px] font-bold text-sky-500 animate-pulse">
                  <Zap className="w-3 h-3 fill-current" /> DYNAMIC TELEMETRY SYNCING
                </span>
              )}
            </span>

            <div className="h-[280px] w-full text-xs">
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorLatency" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.25}/>
                        <stop offset="95%" stopColor="var(--primary)" stopOpacity={0}/>
                      </linearGradient>
                      <linearGradient id="colorThroughput" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.25}/>
                        <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="time" stroke="currentColor" opacity={0.4} />
                    <YAxis stroke="currentColor" opacity={0.4} />
                    <Tooltip contentStyle={{ backgroundColor: 'var(--card)', borderRadius: '8px', border: '1px solid var(--border)' }} />
                    <Legend />
                    <Area type="monotone" name="Latency (ms)" dataKey="latencyMs" stroke="var(--primary)" fillOpacity={1} fill="url(#colorLatency)" strokeWidth={2} />
                    <Area type="monotone" name="Reqs Throughput (req/s)" dataKey="throughput" stroke="#0ea5e9" fillOpacity={1} fill="url(#colorThroughput)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-muted-foreground select-none">
                  <div className="text-center space-y-1">
                    <Server className="w-8 h-8 mx-auto stroke-1" />
                    <p className="text-xs">No active performance telemetry found. Click "Execute Load Simulator" to generate graph feeds.</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Load Test Runner Monospace Console */}
          <div className="border rounded-xl bg-slate-950 p-4 font-mono text-[10px] text-slate-200 h-[220px] flex flex-col justify-between shadow-inner">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2">
              <span className="font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <RefreshCw className={`w-3.5 h-3.5 text-primary ${isRunning ? 'animate-spin' : ''}`} />
                Load Test Engine Event Registry
              </span>
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400 font-mono uppercase">LOAD LOGGER</span>
            </div>

            <div className="flex-grow overflow-y-auto pr-1 whitespace-pre-wrap leading-relaxed text-left space-y-1">
              {logs.map((log, index) => {
                let color = 'text-slate-300';
                if (log.includes('SUCCESS') || log.includes('LOAD TEST START')) color = 'text-emerald-400 font-semibold';
                if (log.includes('WARNING') || log.includes('VUs')) color = 'text-amber-400';
                if (log.includes('STOP') || log.includes('interrupted')) color = 'text-rose-400';
                return (
                  <div key={index} className={color}>
                    {log}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
