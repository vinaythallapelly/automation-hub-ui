import React, { useEffect, useState } from 'react';
import { ToggleLeft, Plus, Shield } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { FeatureFlag } from '../../lib/base44';

const STORAGE_KEY = 'hub_feature_flags';

const defaultFlags: FeatureFlag[] = [
  {
    id: 'flag-screenshots',
    key: 'capture-screenshots',
    name: 'Capture screenshots',
    description: 'Write PNG evidence for each Playwright storefront/HAC step.',
    is_enabled: true,
    environments: ['uat']
  },
  {
    id: 'flag-video',
    key: 'capture-video',
    name: 'Capture video',
    description: 'Record headed Chromium sessions to artifacts/videos/{runId}.',
    is_enabled: true,
    environments: ['uat']
  },
  {
    id: 'flag-logs',
    key: 'capture-logs',
    name: 'Write evidence JSON',
    description: 'Save BCRS assertion payloads under artifacts/logs.',
    is_enabled: true,
    environments: ['uat']
  },
  {
    id: 'flag-headed',
    key: 'headed-chromium',
    name: 'Headed Chromium',
    description: 'Run Playwright with a visible browser. Matches uat.playwright-headless=false.',
    is_enabled: true,
    environments: ['uat']
  }
];

function loadFlags(): FeatureFlag[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as FeatureFlag[];
      if (Array.isArray(parsed) && parsed.length) return parsed;
    }
  } catch {
    // fall through
  }
  return defaultFlags;
}

export const FeatureFlags: React.FC = () => {
  const [flags, setFlags] = useState<FeatureFlag[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    setFlags(loadFlags());
    setIsLoading(false);
  }, []);

  const persist = (next: FeatureFlag[]) => {
    setFlags(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  };

  const handleToggle = (id: string, keyName: string, active: boolean) => {
    persist(flags.map(flag => flag.id === id ? { ...flag, is_enabled: active } : flag));
    toast.success(active ? 'Flag enabled' : 'Flag disabled', keyName);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !key) {
      toast.error('Missing fields', 'Name and key are required.');
      return;
    }
    persist([
      ...flags,
      {
        id: `flag-${Date.now()}`,
        key: key.toLowerCase().replace(/ /g, '-'),
        name,
        description,
        is_enabled: false,
        environments: ['uat']
      }
    ]);
    toast.success('Feature flag created', name);
    setIsDialogOpen(false);
    setName('');
    setKey('');
    setDescription('');
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            <ToggleLeft className="w-5 h-5 text-primary" />
            <span>Feature Flags</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Playwright evidence flags for UAT2. These are stored in this browser until the run form reads them.
          </p>
        </div>
        <button
          onClick={() => setIsDialogOpen(true)}
          className="px-3.5 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          New flag
        </button>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[1, 2].map(n => <div key={n} className="h-44 border rounded-xl bg-card animate-pulse" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-left">
          {flags.map(flag => (
            <div key={flag.id} className="border rounded-xl bg-card p-5 shadow-sm flex flex-col justify-between h-[180px]">
              <div className="flex justify-between items-start gap-4">
                <div>
                  <h3 className="text-xs font-bold text-foreground flex items-center gap-2">
                    {flag.name}
                    <code className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                      {flag.key}
                    </code>
                  </h3>
                  <p className="text-[10px] text-muted-foreground mt-1 line-clamp-2">{flag.description}</p>
                </div>
                <input
                  type="checkbox"
                  checked={flag.is_enabled}
                  onChange={e => handleToggle(flag.id, flag.key, e.target.checked)}
                  className="h-5 w-9 accent-primary cursor-pointer"
                />
              </div>
              <div className="border-t pt-3 flex justify-between items-center text-[10px]">
                <div className="flex flex-wrap gap-1.5">
                  {flag.environments.map(env => (
                    <span key={env} className="px-1.5 py-0.5 rounded text-[8px] font-bold uppercase bg-primary/10 text-primary border border-primary/20">
                      {env}
                    </span>
                  ))}
                </div>
                <span className="text-[9px] font-mono text-muted-foreground uppercase flex items-center gap-0.5">
                  <Shield className="w-3.5 h-3.5" /> Hub
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {isDialogOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card border rounded-xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col text-left">
            <div className="flex justify-between items-center px-5 py-4 border-b">
              <h3 className="text-xs font-bold text-foreground">Create feature flag</h3>
              <button onClick={() => setIsDialogOpen(false)} className="text-xs font-bold px-2 py-1 rounded bg-muted">
                Cancel
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase text-muted-foreground">Name</label>
                  <input value={name} onChange={e => setName(e.target.value)} required className="w-full p-2 border rounded-lg bg-background" />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase text-muted-foreground">Key</label>
                  <input value={key} onChange={e => setKey(e.target.value)} required className="w-full p-2 border rounded-lg bg-background font-mono" />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase text-muted-foreground">Description</label>
                <textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} className="w-full p-2 border rounded-lg bg-background resize-none" />
              </div>
              <button type="submit" className="w-full py-2.5 bg-primary text-primary-foreground text-xs font-semibold rounded-lg">
                Create flag
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
