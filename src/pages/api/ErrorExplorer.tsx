import React, { useState } from 'react';
import { ShieldAlert, Search, RefreshCw, AlertTriangle, Eye, ShieldCheck, Play, ArrowRight } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { base44 } from '../../lib/base44';

interface ErrorRecord {
  id: string;
  timestamp: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  environment: string;
  statusCode: number;
  message: string;
  suiteId?: string;
  suiteName?: string;
  stackTrace: string;
  requestHeaders: Record<string, string>;
  requestBody?: string;
}

const ERROR_RECORDS: ErrorRecord[] = [
  {
    id: 'err-1',
    timestamp: new Date(Date.now() - 15 * 60 * 1000).toISOString(), // 15 mins ago
    method: 'POST',
    path: '/api/v1/auth/renew',
    environment: 'Development',
    statusCode: 500,
    message: 'NullPointerException at TokenService.java:142',
    suiteId: 'suite-3',
    suiteName: 'Identity API Validation Suite',
    stackTrace: `java.lang.NullPointerException: Cannot invoke "String.equals(Object)" because "token" is null
  at de.hybris.platform.oauth2.TokenService.validateSignature(TokenService.java:142)
  at de.hybris.platform.oauth2.TokenService.renewSessionToken(TokenService.java:96)
  at de.hybris.platform.oauth2.AuthController.renew(AuthController.java:234)
  at java.base/jdk.internal.reflect.NativeMethodAccessorImpl.invoke0(Native Method)
  at java.base/jdk.internal.reflect.NativeMethodAccessorImpl.invoke(NativeMethodAccessorImpl.java:77)`,
    requestHeaders: {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 Automation-Agent/3.1',
      'Authorization': 'Bearer null'
    },
    requestBody: '{\n  "refreshToken": null\n}'
  },
  {
    id: 'err-2',
    timestamp: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
    method: 'POST',
    path: '/api/v1/payments/authorize-charge',
    environment: 'Production',
    statusCode: 403,
    message: 'Stripe Radar Pre-Checkout Fraud Flag: High Risk Score 82',
    suiteId: 'suite-1',
    suiteName: 'Core Checkout Pipeline',
    stackTrace: `stripe.exception.PermissionException: Card auth rejected by Radar filters.
  at com.stripe.net.RadarFilter.evaluate(RadarFilter.java:82)
  at com.stripe.model.Charge.create(Charge.java:145)
  at de.hybris.platform.payment.StripeService.authorizeCard(StripeService.java:204)
  at de.hybris.platform.payment.CheckoutController.authorize(CheckoutController.java:89)`,
    requestHeaders: {
      'Content-Type': 'application/json',
      'X-Stripe-Mock-Gate': 'true'
    },
    requestBody: '{\n  "cardToken": "tok_radar_highRisk",\n  "amount": 974.24\n}'
  },
  {
    id: 'err-3',
    timestamp: new Date(Date.now() - 120 * 60 * 1000).toISOString(),
    method: 'GET',
    path: '/api/v1/products/9845722/stock',
    environment: 'UAT (User Acceptance)',
    statusCode: 503,
    message: 'ConnectTimeoutException to SAP ERP inventory server: Connection refused',
    suiteId: 'suite-2',
    suiteName: 'SAP CronJob Sync Tests',
    stackTrace: `org.apache.http.conn.ConnectTimeoutException: Connect to erp.sap.internal:8080 refused
  at org.apache.http.impl.conn.DefaultHttpClientConnectionOperator.connect(DefaultHttpClientConnectionOperator.java:151)
  at org.apache.http.impl.conn.PoolingHttpClientConnectionManager.connect(PoolingHttpClientConnectionManager.java:374)
  at de.hybris.platform.sap.core.JaloERPConnector.queryStockLevels(JaloERPConnector.java:280)
  at de.hybris.platform.sap.core.StockController.checkStock(StockController.java:54)`,
    requestHeaders: {
      'Accept': 'application/json',
      'X-Correlation-ID': 'corr-abc-8827110'
    }
  },
  {
    id: 'err-4',
    timestamp: new Date(Date.now() - 360 * 60 * 1000).toISOString(),
    method: 'PUT',
    path: '/api/v1/customers/me/address',
    environment: 'Staging',
    statusCode: 400,
    message: 'ConstraintViolationException: postalCode format invalid for region "CA"',
    stackTrace: `javax.validation.ConstraintViolationException: PostalCode format failed regex validation.
  at de.hybris.platform.validation.AddressValidator.validate(AddressValidator.java:78)
  at de.hybris.platform.customer.CustomerController.updateAddress(CustomerController.java:119)
  at java.base/jdk.internal.reflect.DelegatingMethodAccessorImpl.invoke(DelegatingMethodAccessorImpl.java:43)`,
    requestHeaders: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer Token-182312'
    },
    requestBody: '{\n  "street": "250 Market St",\n  "city": "San Francisco",\n  "zip": "ABC-123",\n  "region": "CA"\n}'
  }
];

export const ErrorExplorer: React.FC = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filteredErrors = ERROR_RECORDS.filter(err => {
    const matchesSearch = err.path.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          err.message.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'all' || err.statusCode.toString() === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleTriggerSuite = (suiteId: string, suiteName: string) => {
    // Generate queued run inside base44
    base44.entities.TestRun.create({
      suite_id: suiteId,
      suite_name: suiteName,
      environment_id: 'env-1',
      environment_name: 'Development',
      status: 'queued',
      progress: 0,
      total_tests: 10,
      passed_tests: 0,
      failed_tests: 0,
      skipped_tests: 0,
      duration_ms: 0,
      started_at: new Date().toISOString(),
      triggered_by: 'manual',
      logs: `[${new Date().toLocaleTimeString()}] INFO - QA Debug trigger initialized for suite: ${suiteName}. Diagnosing server response codes.`,
      steps: [{ name: 'Diagnostics Bootstrap', status: 'queued', duration_ms: 0 }]
    }).then(() => {
      // Trigger update
      window.dispatchEvent(new Event('storage'));
      toast.success('Diagnostics Run Queued', `Test suite "${suiteName}" was triggered for debugging.`);
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-primary animate-pulse" />
          <span>API Outage & Error Explorer</span>
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Trace downstream server exceptions, aggregate standard HTTP status crashes, inspect client payload dumps, and run isolated sanity checks.
        </p>
      </div>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="border rounded-xl bg-card p-4 shadow-sm text-left">
          <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block font-sans">Active Server Outages</span>
          <span className="text-xl font-bold font-mono text-rose-500 mt-1 block">1 Outage</span>
        </div>

        <div className="border rounded-xl bg-card p-4 shadow-sm text-left">
          <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block font-sans">Crashes Today</span>
          <span className="text-xl font-bold font-mono text-foreground mt-1 block">4 Crashes</span>
        </div>

        <div className="border rounded-xl bg-card p-4 shadow-sm text-left">
          <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block font-sans">Mean Time to Detect (MTTD)</span>
          <span className="text-xl font-bold font-mono text-foreground mt-1 block">1.8 Mins</span>
        </div>

        <div className="border rounded-xl bg-card p-4 shadow-sm text-left">
          <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block font-sans">Health Compliance</span>
          <span className="text-xl font-bold font-mono text-emerald-500 mt-1 block">99.85%</span>
        </div>
      </div>

      {/* Filter and Search controls */}
      <div className="border rounded-xl bg-card p-4 shadow-sm flex flex-wrap gap-4 items-center justify-between">
        <div className="flex flex-1 min-w-[240px] items-center gap-2 border px-3 py-1.5 rounded-lg bg-background">
          <Search className="w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search endpoint path or error stack trace message..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full bg-transparent text-xs text-foreground focus:outline-none placeholder:text-muted-foreground/60"
          />
        </div>

        <div className="flex items-center gap-3">
          <label className="text-[10px] font-bold uppercase text-muted-foreground">HTTP Status</label>
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="p-2 text-xs border rounded-lg bg-background text-foreground focus:outline-none"
          >
            <option value="all">All Response Statuses</option>
            <option value="400">400 Bad Request</option>
            <option value="403">403 Forbidden</option>
            <option value="500">500 Internal Server Error</option>
            <option value="503">503 Service Unavailable</option>
          </select>
        </div>
      </div>

      {/* Error Records List */}
      <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4 text-left">
        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2 flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4 text-rose-500 animate-bounce" />
          API Incident Ledger Logs ({filteredErrors.length} matches)
        </span>

        <div className="divide-y divide-border/60">
          {filteredErrors.length > 0 ? (
            filteredErrors.map(err => {
              const isExpanded = expandedId === err.id;
              const statusColor = err.statusCode >= 500 ? 'text-rose-500 bg-rose-500/10 border-rose-500/20' : 'text-amber-500 bg-amber-500/10 border-amber-500/20';
              
              return (
                <div key={err.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className={`px-2 py-0.5 rounded border text-[9px] font-mono font-bold ${statusColor}`}>
                        {err.statusCode}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-foreground bg-muted px-1.5 py-0.5 rounded">
                            {err.method}
                          </span>
                          <span className="font-mono text-xs font-semibold text-foreground truncate max-w-[280px] sm:max-w-md">
                            {err.path}
                          </span>
                          <span className="text-[10px] text-muted-foreground">({err.environment})</span>
                        </div>
                        <span className="text-xs text-rose-500 font-medium block truncate max-w-[280px] sm:max-w-xl mt-1">
                          {err.message}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono text-muted-foreground">
                        {new Date(err.timestamp).toLocaleTimeString()}
                      </span>
                      <button
                        onClick={() => setExpandedId(isExpanded ? null : err.id)}
                        className="p-1 border rounded hover:bg-accent text-foreground transition-colors flex items-center gap-1 text-[10px] font-bold"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isExpanded ? 'Collapse' : 'Inspect'}</span>
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 p-4 rounded-xl border bg-background/50 animate-fadeIn">
                      {/* Stack Trace Monospace panel */}
                      <div className="lg:col-span-2 space-y-2">
                        <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Java Stack Trace Exception Output</span>
                        <div className="border rounded-lg bg-slate-950 p-3.5 font-mono text-[9px] text-slate-200 overflow-x-auto leading-relaxed h-[200px] shadow-inner text-left select-all">
                          <pre className="whitespace-pre">{err.stackTrace}</pre>
                        </div>
                      </div>

                      {/* Request Info & Action Triggers */}
                      <div className="space-y-4 text-left">
                        {/* Action Box to Trigger suite */}
                        {err.suiteId && err.suiteName && (
                          <div className="p-3 border border-dashed rounded-lg bg-primary/5 space-y-2.5">
                            <div className="space-y-1">
                              <span className="text-[9px] font-bold text-primary uppercase block">QA Solution Suggestion</span>
                              <span className="text-[10px] text-muted-foreground block leading-relaxed">
                                Failures occurred within <strong>{err.suiteName}</strong>. Run instant suite diagnostics to verify.
                              </span>
                            </div>
                            <button
                              onClick={() => handleTriggerSuite(err.suiteId!, err.suiteName!)}
                              className="w-full py-1.5 bg-primary text-primary-foreground hover:bg-primary/95 text-[10px] font-bold rounded flex items-center justify-center gap-1 transition-colors"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>Execute Suite Diagnoses</span>
                            </button>
                          </div>
                        )}

                        {/* Request parameters details */}
                        <div className="space-y-2 text-xs">
                          <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Request Context</span>
                          <div className="space-y-1 p-2 border rounded bg-background/60 text-[10px] font-mono text-foreground space-y-1.5">
                            <div>
                              <span className="text-muted-foreground block font-sans">HTTP Headers:</span>
                              {Object.entries(err.requestHeaders).map(([k, v]) => (
                                <div key={k} className="truncate">
                                  {k}: <span className="text-primary font-bold">{v}</span>
                                </div>
                              ))}
                            </div>
                            {err.requestBody && (
                              <div className="border-t pt-1.5 mt-1.5">
                                <span className="text-muted-foreground block font-sans">Payload:</span>
                                <pre className="text-[9px] whitespace-pre-wrap">{err.requestBody}</pre>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="py-12 text-center text-muted-foreground space-y-2">
              <ShieldCheck className="w-10 h-10 mx-auto text-emerald-500 stroke-1 animate-pulse" />
              <p className="text-xs">No active API exceptions matched your criteria. Everything looks stable.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
