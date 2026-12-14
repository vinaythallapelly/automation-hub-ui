import React, { useEffect, useState } from 'react';
import { ShieldCheck, Search, RefreshCw, ShieldAlert } from 'lucide-react';
import { AuditLog } from '../../lib/base44';
import { getRuns } from '../../features/automation/runs/runApi';

function severityFor(status: string): AuditLog['severity'] {
  const value = status.toLowerCase();
  if (value === 'failed' || value === 'error') return 'error';
  if (value === 'cancelled') return 'warning';
  if (value === 'running' || value === 'queued') return 'info';
  return 'info';
}

export const AuditLogs: React.FC = () => {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [error, setError] = useState<string | null>(null);

  const loadLogs = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const runs = await getRuns();
      setLogs(runs.map(run => ({
        id: run.id,
        action: `Run ${run.status}`,
        module: 'automation',
        details: `${run.suite_name} · ${run.passed_tests} passed / ${run.failed_tests} failed`,
        environment_name: run.environment_name,
        user_email: run.triggered_by,
        severity: severityFor(run.status),
        created_at: run.started_at
      })));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load audit events.');
      setLogs([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const filteredLogs = logs.filter(log => {
    const q = searchTerm.toLowerCase();
    const matchesSearch = !q
      || log.action.toLowerCase().includes(q)
      || log.details.toLowerCase().includes(q)
      || log.user_email.toLowerCase().includes(q)
      || log.id.toLowerCase().includes(q);
    const matchesSeverity = severityFilter === 'all' || log.severity === severityFilter;
    return matchesSearch && matchesSeverity;
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-primary" />
          <span>Audit Logs</span>
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Suite trigger history from automation-be runs. Failed runs show as errors.
        </p>
      </div>

      <div className="border rounded-xl bg-card p-4 shadow-sm flex flex-wrap gap-4 items-center justify-between">
        <div className="flex flex-1 min-w-[240px] items-center gap-2 border px-3 py-1.5 rounded-lg bg-background">
          <Search className="w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search run ID, suite, or trigger"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full bg-transparent text-xs text-foreground focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-2 text-xs">
          <label className="text-[10px] font-bold uppercase text-muted-foreground">Severity</label>
          <select
            value={severityFilter}
            onChange={e => setSeverityFilter(e.target.value)}
            className="p-1.5 text-xs border rounded-lg bg-background"
          >
            <option value="all">All</option>
            <option value="info">Info</option>
            <option value="warning">Warning</option>
            <option value="error">Error</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-400 text-xs">{error}</div>
      )}

      <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4 text-left">
        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-primary" />
            Run events ({filteredLogs.length})
          </span>
          <button onClick={loadLogs} className="p-1 rounded text-muted-foreground hover:bg-accent" title="Reload">
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </span>

        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map(n => <div key={n} className="h-12 border rounded-xl bg-muted/20 animate-pulse" />)}
          </div>
        ) : filteredLogs.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse min-w-[800px]">
              <thead>
                <tr className="border-b text-muted-foreground font-bold">
                  <th className="py-2.5">Timestamp</th>
                  <th className="py-2.5">Run</th>
                  <th className="py-2.5">Action</th>
                  <th className="py-2.5">Environment</th>
                  <th className="py-2.5">Triggered by</th>
                  <th className="py-2.5 text-center">Severity</th>
                  <th className="py-2.5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 font-medium">
                {filteredLogs.map(log => {
                  const severityColor = log.severity === 'error'
                    ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                    : log.severity === 'warning'
                      ? 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                      : 'bg-sky-500/10 text-sky-500 border-sky-500/20';
                  return (
                    <tr key={log.id} className="hover:bg-accent/30">
                      <td className="py-3.5 font-mono text-muted-foreground text-[10px]">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                      <td className="py-3.5 font-mono text-[10px]">{log.id}</td>
                      <td className="py-3.5 font-bold text-foreground">{log.action}</td>
                      <td className="py-3.5 font-bold">{log.environment_name}</td>
                      <td className="py-3.5 text-muted-foreground">{log.user_email}</td>
                      <td className="py-3.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase border ${severityColor}`}>
                          {log.severity}
                        </span>
                      </td>
                      <td className="py-3.5 text-muted-foreground max-w-xs truncate" title={log.details}>
                        {log.details}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-12 text-center text-muted-foreground space-y-2 border border-dashed rounded-xl bg-muted/10">
            <ShieldCheck className="w-8 h-8 mx-auto text-emerald-500 stroke-1" />
            <p className="text-xs">No run events yet.</p>
          </div>
        )}
      </div>
    </div>
  );
};
