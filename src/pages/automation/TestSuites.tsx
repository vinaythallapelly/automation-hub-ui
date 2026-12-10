import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Play,
  Plus,
  Trash2,
  Tag,
  Layers,
  Layers2
} from 'lucide-react';

import { useNavigate } from 'react-router-dom';
import { CardSkeleton } from '../../components/ui/Skeleton';
import { toast } from '../../components/ui/Toast';
import { getSuites, runSuite } from '../../api/suiteApi';

export const TestSuites: React.FC = () => {
  const navigate = useNavigate();
  const [selectedModule, setSelectedModule] = useState<string>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedSuite, setSelectedSuite] = useState<any>(null);
  const [runModalOpen, setRunModalOpen] = useState(false);
  const [formData, setFormData] = useState<any>({});
  const [running, setRunning] = useState(false);

  // Form State
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [module, setModule] = useState<'automation' | 'commerce' | 'sap' | 'api'>('automation');
  const [testCount, setTestCount] = useState(10);
  const [tagsInput, setTagsInput] = useState('');

  const canRun = Boolean(selectedSuite?.id || selectedSuite?.suiteCode) && !running;

  const handleRunSuite = async () => {
      if (!selectedSuite) {
          return;
      }
      setRunning(true);
      try {
          const suiteId = selectedSuite.suiteCode || selectedSuite.suiteId || selectedSuite.id;
          const cartOps = [
              formData.cartAdd !== false ? 'add' : '',
              formData.cartIncrease !== false ? 'increase' : '',
              formData.cartDecrease !== false ? 'decrease' : '',
              formData.cartRemove ? 'remove' : ''
          ].filter(Boolean).join(',');
          const result: any = await runSuite(suiteId, {
              bcrsProductCount: Number(formData.bcrsProductCount) || 1,
              bcrsMpNumbers: formData.bcrsMpNumbers,
              locale: formData.locale === 'zh' ? 'zh' : 'en',
              cartOperations: cartOps,
              cartAddQty: Number(formData.cartAddQty) || 1,
              cartIncreaseQty: Number(formData.cartIncreaseQty) || 3,
              cartDecreaseQty: Number(formData.cartDecreaseQty) || 1,
              cartCollection: formData.cartCollection || 'home',
              cartPlaceOrder: formData.cartPlaceOrder !== false
          });
          toast.success(`Started ${result.runId || suiteId}`, 'Chromium will open. Watch Runs History.');
          setRunModalOpen(false);
          navigate('/automation/runs');
      } catch (error) {
          toast.error('Failed to run suite', error instanceof Error ? error.message : String(error));
      } finally {
          setRunning(false);
      }
  };

  // Queries
  const {
      data: suites = [],
      isLoading
  } = useQuery({
      queryKey: ['suites'],
      queryFn: getSuites
  });

  // Filtered suites
  const filteredSuites =
      selectedModule === 'all'
          ? suites
          : suites.filter((suite: any) =>
                suite.category
                    ?.toLowerCase()
                    .includes(selectedModule.toLowerCase())
            );

  const handleCreateSuite = (e: React.FormEvent) => {
      e.preventDefault();
  };

  const getModuleBadgeColor = (moduleName: string) => {
    switch (moduleName) {
      case 'automation': return 'bg-blue-500/10 text-blue-500 dark:text-blue-400 border-blue-500/25';
      case 'commerce': return 'bg-emerald-500/10 text-emerald-500 dark:text-emerald-400 border-emerald-500/25';
      case 'sap': return 'bg-purple-500/10 text-purple-500 dark:text-purple-400 border-purple-500/25';
      case 'api': return 'bg-orange-500/10 text-orange-500 dark:text-orange-400 border-orange-500/25';
      default: return 'bg-slate-500/10 text-slate-500 border-slate-500/25';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-foreground">QA Test Suites</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Manage, configure, and launch automated QA test cases mapped across system domains.
          </p>
        </div>
        <button
          onClick={() => setCreateOpen(true)}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/95 transition-all shadow-md shadow-primary/20"
        >
          <Plus className="w-4 h-4" />
          <span>Create New Suite</span>
        </button>
      </div>

      {/* Segment Selector Tabs */}
      <div className="flex border-b border-border/60 pb-px gap-1 overflow-x-auto select-none">
        {['all', 'automation', 'commerce', 'sap', 'api'].map(tab => (
          <button
            key={tab}
            onClick={() => setSelectedModule(tab)}
            className={`px-4 py-2 text-xs font-semibold capitalize border-b-2 -mb-px transition-all whitespace-nowrap ${
              selectedModule === tab
                ? 'border-primary text-primary font-bold'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab === 'all' ? 'All Domains' : tab}
          </button>
        ))}
      </div>

      {/* Grid of suite cards */}
      {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <CardSkeleton />
              <CardSkeleton />
              <CardSkeleton />
          </div>
      ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">

              {(selectedModule === 'all' || selectedModule === 'commerce' || selectedModule === 'sap') && (
                  <div className="rounded-xl border-2 border-primary/40 bg-card p-6 space-y-4">
                      <div className="flex items-center justify-between">
                          <span className="text-xs px-2 py-1 rounded border bg-emerald-500/10 text-emerald-600 border-emerald-500/25">
                              commerce · group-a
                          </span>
                          <span className="text-xs text-muted-foreground">6 Steps</span>
                      </div>
                      <div>
                          <h3 className="font-bold text-lg">Group A Promo Label Tester</h3>
                          <p className="text-sm text-muted-foreground mt-2">
                              Multi-select Group A labels → create/index → OCC PLP/PDP/cart asserts.
                              Env HAC/OCC/backoffice/storefront URLs with Hub UI fallback.
                          </p>
                      </div>
                      <div className="flex flex-wrap gap-1">
                          {['labels', 'solr-index', 'plp', 'pdp', 'cart'].map(tag => (
                              <span key={tag} className="text-[10px] px-2 py-1 rounded border">{tag}</span>
                          ))}
                      </div>
                      <div className="border-t pt-4 flex justify-end">
                          <button
                              type="button"
                              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground"
                              onClick={() => navigate('/automation/promo-label-tester')}
                          >
                              <Play className="w-4 h-4" />
                              Open suite
                          </button>
                      </div>
                  </div>
              )}

              {filteredSuites.map((suite: any) => (

                  <div
                      key={suite.id}
                      className="rounded-xl border bg-card p-6 space-y-4"
                  >

                      <div className="flex items-center justify-between">

                          <span className="text-xs px-2 py-1 rounded border">
                              {suite.category}
                          </span>

                          <span className="text-xs text-muted-foreground">
                              {suite.steps?.length || 0} Steps
                          </span>

                      </div>

                      <div>
                          <h3 className="font-bold text-lg">
                              {suite.name}
                          </h3>

                          <p className="text-sm text-muted-foreground mt-2">
                              {suite.description}
                          </p>
                      </div>

                      <div className="flex flex-wrap gap-1">

                          {suite.parameters?.map((parameter: any) => (
                              <span
                                  key={parameter.name}
                                  className="text-[10px] px-2 py-1 rounded border"
                              >
                                  {parameter.name}
                              </span>
                          ))}

                      </div>

                      <div className="border-t pt-4 flex justify-between items-center">

                          <div>

                              <div className="text-[10px] uppercase text-muted-foreground">
                                  Version
                              </div>

                              <div className="text-sm">
                                  {suite.version}
                              </div>

                          </div>

                          <button
                              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground"
                              onClick={() => {
                                  setSelectedSuite(suite);

                                  const initialData: any = {};

                                  suite.parameters?.forEach((param: any) => {
                                      initialData[param.name] = param.multiple ? [] : '';
                                  });

                                  initialData.environment = 'UAT';
                                  initialData.headless = false;
                                  initialData.bcrsProductCount = 1;
                                  initialData.bcrsMpNumbers = '';
                                  initialData.locale = 'en';
                                  initialData.cartAdd = true;
                                  initialData.cartIncrease = true;
                                  initialData.cartDecrease = true;
                                  initialData.cartRemove = false;
                                  initialData.cartPlaceOrder = true;
                                  initialData.cartCollection = 'home';
                                  initialData.cartAddQty = 1;
                                  initialData.cartIncreaseQty = 3;
                                  initialData.cartDecreaseQty = 1;

                                  setFormData(initialData);
                                  setRunModalOpen(true);
                              }}
                          >
                              <Play className="w-4 h-4" />
                              Trigger
                          </button>

                      </div>

                  </div>

              ))}
          {runModalOpen && selectedSuite && (

              <div
                  className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
                  onClick={() => setRunModalOpen(false)}
              >

                  <div
                      className="bg-card border rounded-xl p-6 w-[700px] max-h-[90vh] overflow-y-auto"
                      onClick={(e) => e.stopPropagation()}
                  >

                      <h2 className="text-xl font-bold">
                          Run Suite
                      </h2>

                      <p className="text-muted-foreground mt-2">
                          {selectedSuite.name}
                      </p>
                      <p className="text-xs text-muted-foreground mt-3">
                          Starts Playwright against UAT2. For PLP/PDP/cart: leave MP empty to let HAC pick products, or paste an MP. Cart suite: choose add / qty / remove, then home delivery or flight, and place order.
                      </p>

                      <div className="mt-4">

                          <label className="block text-sm font-medium mb-1">
                              Environment
                          </label>

                          <select
                              className="w-full border rounded-lg px-3 py-2 bg-background"
                              value={formData.environment}
                              onChange={(e) =>
                                  setFormData({
                                      ...formData,
                                      environment: e.target.value
                                  })
                              }
                          >
                              <option value="UAT">UAT</option>
                              <option value="DEV">DEV</option>
                          </select>

                      </div>

                      <div className="mt-4">
                          <label className="block text-sm font-medium mb-1">
                              Storefront language
                          </label>
                          <select
                              className="w-full border rounded-lg px-3 py-2 bg-background"
                              value={formData.locale === 'zh' ? 'zh' : 'en'}
                              onChange={(e) =>
                                  setFormData({
                                      ...formData,
                                      locale: e.target.value
                                  })
                              }
                          >
                              <option value="en">en — English</option>
                              <option value="zh">zh — 中文</option>
                          </select>
                      </div>

                      <div className="mt-4">
                          <label className="block text-sm font-medium mb-1">
                              MP number (optional)
                          </label>
                          <input
                              type="text"
                              placeholder="mp01761661 or paste product URL"
                              className="w-full border rounded-lg px-3 py-2 bg-background"
                              value={formData.bcrsMpNumbers ?? ''}
                              onChange={(e) =>
                                  setFormData({
                                      ...formData,
                                      bcrsMpNumbers: e.target.value
                                  })
                              }
                          />
                          <p className="text-[11px] text-muted-foreground mt-1">
                              If set, HAC still looks up SAP BCRS for this MP. Comma-separate multiple MPs.
                          </p>
                      </div>

                      <div className="mt-4">
                          <label className="block text-sm font-medium mb-1">
                              BCRS products to verify
                          </label>
                          <input
                              type="number"
                              min={1}
                              max={25}
                              className="w-full border rounded-lg px-3 py-2 bg-background"
                              value={formData.bcrsProductCount ?? 1}
                              onChange={(e) =>
                                  setFormData({
                                      ...formData,
                                      bcrsProductCount: e.target.value
                                  })
                              }
                          />
                          <p className="text-[11px] text-muted-foreground mt-1">
                              Used when MP is empty (HAC groovy). Default 1, max 25.
                          </p>
                      </div>

                      {/C1|CART/i.test(selectedSuite.suiteCode || selectedSuite.id || '') && (
                      <div className="mt-4 rounded-lg border border-border/60 p-3 space-y-3">
                          <div className="text-sm font-medium">Cart and checkout</div>
                          <div className="grid grid-cols-2 gap-2 text-sm">
                              {[
                                  ['cartAdd', 'Add to bag'],
                                  ['cartIncrease', 'Increase qty'],
                                  ['cartDecrease', 'Decrease qty'],
                                  ['cartRemove', 'Remove item']
                              ].map(([key, label]) => (
                                  <label key={key} className="flex items-center gap-2">
                                      <input
                                          type="checkbox"
                                          checked={Boolean(formData[key])}
                                          onChange={(e) =>
                                              setFormData({
                                                  ...formData,
                                                  [key]: e.target.checked
                                              })
                                          }
                                      />
                                      {label}
                                  </label>
                              ))}
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                              <label className="text-xs">
                                  Add qty
                                  <input
                                      type="number"
                                      min={1}
                                      max={25}
                                      className="mt-1 w-full border rounded-lg px-2 py-1 bg-background"
                                      value={formData.cartAddQty ?? 1}
                                      onChange={(e) =>
                                          setFormData({ ...formData, cartAddQty: e.target.value })
                                      }
                                  />
                              </label>
                              <label className="text-xs">
                                  Increase to
                                  <input
                                      type="number"
                                      min={1}
                                      max={25}
                                      className="mt-1 w-full border rounded-lg px-2 py-1 bg-background"
                                      value={formData.cartIncreaseQty ?? 3}
                                      onChange={(e) =>
                                          setFormData({ ...formData, cartIncreaseQty: e.target.value })
                                      }
                                  />
                              </label>
                              <label className="text-xs">
                                  Decrease to
                                  <input
                                      type="number"
                                      min={1}
                                      max={25}
                                      className="mt-1 w-full border rounded-lg px-2 py-1 bg-background"
                                      value={formData.cartDecreaseQty ?? 1}
                                      onChange={(e) =>
                                          setFormData({ ...formData, cartDecreaseQty: e.target.value })
                                      }
                                  />
                              </label>
                          </div>
                          <label className="block text-sm font-medium">
                              Collection / checkout
                              <select
                                  className="mt-1 w-full border rounded-lg px-3 py-2 bg-background"
                                  value={formData.cartCollection || 'home'}
                                  onChange={(e) =>
                                      setFormData({ ...formData, cartCollection: e.target.value })
                                  }
                              >
                                  <option value="home">Home delivery (traveller) — flight + address</option>
                                  <option value="arrival">Arrival — flight</option>
                                  <option value="departure">Departure — flight</option>
                              </select>
                          </label>
                          <label className="flex items-center gap-2 text-sm">
                              <input
                                  type="checkbox"
                                  checked={formData.cartPlaceOrder !== false}
                                  onChange={(e) =>
                                      setFormData({
                                          ...formData,
                                          cartPlaceOrder: e.target.checked,
                                          cartRemove: e.target.checked ? false : formData.cartRemove
                                      })
                                  }
                              />
                              Place order (login, payment, OTP)
                          </label>
                      </div>
                      )}

                      <div className="flex items-center gap-2 mt-4">

                          <input
                              type="checkbox"
                              checked={formData.headless}
                              onChange={(e) =>
                                  setFormData({
                                      ...formData,
                                      headless: e.target.checked
                                  })
                              }
                          />

                          <label>Headless Browser</label>

                      </div>

                      <div className="flex justify-end gap-2 mt-6">

                          <button
                              onClick={() => setRunModalOpen(false)}
                              className="px-4 py-2 border rounded-lg"
                          >
                              Cancel
                          </button>

                          <button
                              disabled={!canRun}
                              onClick={handleRunSuite}
                              className={`px-4 py-2 rounded-lg ${
                                  canRun
                                      ? "bg-primary text-primary-foreground"
                                      : "bg-muted text-muted-foreground cursor-not-allowed"
                              }`}
                          >
                              {running ? 'Starting…' : 'Run Suite'}
                          </button>

                      </div>

                  </div>

              </div>

          )}

          </div>
      )}

      {/* Create Suite Dialog Modal */}
      {createOpen && (
        <div 
          className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setCreateOpen(false)}
        >
          <div 
            className="w-full max-w-md rounded-xl border bg-card shadow-2xl overflow-hidden p-6 space-y-4 animate-in zoom-in-95"
            onClick={e => e.stopPropagation()}
          >
            <div>
              <h3 className="text-base font-bold text-foreground">Create QA Test Suite</h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">Define metadata and configure tests under a domain module.</p>
            </div>

            <form onSubmit={handleCreateSuite} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Suite Name</label>
                <input
                  type="text"
                  placeholder="e.g. User Profile Smoke Verification"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="w-full p-2 text-xs border rounded-lg bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Description</label>
                <textarea
                  placeholder="Summarize the core testing checklist or coverage objectives..."
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  rows={3}
                  className="w-full p-2 text-xs border rounded-lg bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Module Domain</label>
                  <select
                    value={module}
                    onChange={e => setModule(e.target.value as any)}
                    className="w-full p-2 text-xs border rounded-lg bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                  >
                    <option value="automation">Automation</option>
                    <option value="commerce">Commerce</option>
                    <option value="sap">SAP Utilities</option>
                    <option value="api">API Testing</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Test Count</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={testCount}
                    onChange={e => setTestCount(Number(e.target.value))}
                    className="w-full p-2 text-xs border rounded-lg bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-lg border hover:bg-accent text-xs font-semibold text-foreground transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={false}
                  className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/95 transition-all shadow-md shadow-primary/20 disabled:opacity-50"
                >
                  Create Suite
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
