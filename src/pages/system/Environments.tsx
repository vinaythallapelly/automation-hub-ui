import React, { useEffect, useState } from 'react';
import { Network, Globe, Link2, RefreshCw, Server, Pencil, Save, X, Plus } from 'lucide-react';
import { createEnvironment, getEnvironments, saveEnvironment } from '../../api/systemApi';
import { toast } from '../../components/ui/Toast';

type EnvCard = {
  id: string;
  name: string;
  slug: string;
  base_url: string;
  sap_commerce_url: string;
  status: string;
  description: string;
  is_active: boolean;
  hac_url?: string;
  commerce_url?: string;
  custom?: boolean;
};

type Draft = {
  name: string;
  description: string;
  base_url: string;
  hac_url: string;
  sap_commerce_url: string;
  commerce_url: string;
};

export const Environments: React.FC = () => {
  const [environments, setEnvironments] = useState<EnvCard[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [createDraft, setCreateDraft] = useState<Draft & { id: string } | null>(null);

  const loadEnvironments = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const list = await getEnvironments();
      setEnvironments(list as EnvCard[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load environments.');
      setEnvironments([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadEnvironments();
  }, []);

  const startEdit = (env: EnvCard) => {
    setEditingId(env.id);
    setDraft({
      name: env.name || '',
      description: env.description || '',
      base_url: env.base_url || '',
      hac_url: env.hac_url || '',
      sap_commerce_url: env.sap_commerce_url || '',
      commerce_url: env.commerce_url || ''
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraft(null);
  };

  const save = async (id: string) => {
    if (!draft) {
      return;
    }
    setSaving(true);
    try {
      const saved = await saveEnvironment(id, {
        name: draft.name,
        description: draft.description,
        baseUrl: draft.base_url,
        hacUrl: draft.hac_url,
        backofficeUrl: draft.sap_commerce_url,
        commerceUrl: draft.commerce_url
      });
      setEnvironments(current => current.map(item => item.id === id ? { ...item, ...saved } as EnvCard : item));
      setEditingId(null);
      setDraft(null);
      window.dispatchEvent(new Event('storage'));
      toast.success('Environment saved', saved.name || id);
    } catch (e) {
      toast.error('Save failed', e instanceof Error ? e.message : 'Could not save environment.');
    } finally {
      setSaving(false);
    }
  };

  const startCreate = () => {
    setEditingId(null);
    setDraft(null);
    setCreateDraft({
      id: '',
      name: '',
      description: '',
      base_url: 'https://dev.ishopchangi.com',
      hac_url: '',
      sap_commerce_url: '',
      commerce_url: 'https://api-sap-dev.ishopchangi.com'
    });
  };

  const create = async () => {
    if (!createDraft) {
      return;
    }
    const id = createDraft.id.trim().toLowerCase();
    if (!id) {
      toast.error('Slug required', 'Use a short id like lab or staging. It appears in the header dropdown.');
      return;
    }
    if (!createDraft.commerce_url.trim()) {
      toast.error('OCC required', 'Set the OCC host (api-sap-* or localhost Hybris).');
      return;
    }
    setSaving(true);
    try {
      const saved = await createEnvironment({
        id,
        name: createDraft.name || id,
        description: createDraft.description,
        baseUrl: createDraft.base_url,
        hacUrl: createDraft.hac_url,
        backofficeUrl: createDraft.sap_commerce_url,
        commerceUrl: createDraft.commerce_url
      });
      setEnvironments(current => {
        if (current.some(item => item.id === saved.id)) {
          return current.map(item => item.id === saved.id ? { ...item, ...saved } as EnvCard : item);
        }
        return [...current, saved as EnvCard];
      });
      setCreateDraft(null);
      window.dispatchEvent(new Event('storage'));
      toast.success('Environment created', `${saved.name} is in the header dropdown.`);
    } catch (e) {
      toast.error('Create failed', e instanceof Error ? e.message : 'Could not create environment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            <Network className="w-5 h-5 text-primary" />
            <span>Environments</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Live targets from automation-be. OCC is the API host (api-sap-*). HAC/Backoffice are sb-commerce-* and are not used for product search.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={startCreate}
            className="px-3 py-1.5 bg-primary text-primary-foreground rounded-lg text-xs font-semibold flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Create environment
          </button>
          <button
            onClick={() => void loadEnvironments()}
            className="px-3 py-1.5 border rounded-lg text-xs font-semibold hover:bg-accent flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-400 text-xs">{error}</div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[1, 2].map(n => <div key={n} className="h-48 border rounded-xl bg-card animate-pulse" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 text-left">
          {createDraft && (
            <div className="border rounded-xl bg-card p-5 space-y-4 shadow-sm border-primary/30">
              <div className="flex justify-between items-start gap-4">
                <div className="flex-1 min-w-0 space-y-2">
                  <h3 className="text-sm font-bold">New environment</h3>
                  <p className="text-[11px] text-muted-foreground">
                    The slug is the dropdown id. OCC is the API host used by login, search, cart, and orders.
                  </p>
                  <input
                    value={createDraft.id}
                    onChange={e => setCreateDraft({ ...createDraft, id: e.target.value.toLowerCase() })}
                    placeholder="slug (lab, staging)"
                    className="w-full p-2 text-sm font-mono border rounded-lg"
                  />
                  <input
                    value={createDraft.name}
                    onChange={e => setCreateDraft({ ...createDraft, name: e.target.value })}
                    placeholder="Display name"
                    className="w-full p-2 text-sm font-bold border rounded-lg"
                  />
                  <textarea
                    value={createDraft.description}
                    onChange={e => setCreateDraft({ ...createDraft, description: e.target.value })}
                    rows={2}
                    placeholder="What this target is for"
                    className="w-full p-2 text-[11px] border rounded-lg"
                  />
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void create()}
                    className="px-2.5 py-1.5 bg-primary text-primary-foreground text-[11px] font-bold rounded-lg inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    <Save className="w-3.5 h-3.5" /> Save
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setCreateDraft(null)}
                    className="px-2.5 py-1.5 border text-[11px] font-bold rounded-lg inline-flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" /> Cancel
                  </button>
                </div>
              </div>
              <div className="space-y-2 text-xs font-mono">
                <EditRow icon={<Globe className="w-4 h-4" />} label="Storefront" value={createDraft.base_url} onChange={value => setCreateDraft({ ...createDraft, base_url: value })} />
                <EditRow icon={<Server className="w-4 h-4" />} label="HAC" value={createDraft.hac_url} onChange={value => setCreateDraft({ ...createDraft, hac_url: value })} />
                <EditRow icon={<Link2 className="w-4 h-4" />} label="Backoffice" value={createDraft.sap_commerce_url} onChange={value => setCreateDraft({ ...createDraft, sap_commerce_url: value })} />
                <EditRow icon={<Server className="w-4 h-4" />} label="OCC" value={createDraft.commerce_url} onChange={value => setCreateDraft({ ...createDraft, commerce_url: value })} />
              </div>
            </div>
          )}
          {environments.map(env => {
            const editing = editingId === env.id && draft;
            return (
              <div key={env.id} className="border rounded-xl bg-card p-5 space-y-4 shadow-sm">
                <div className="flex justify-between items-start gap-4">
                  <div className="flex-1 min-w-0">
                    {editing ? (
                      <div className="space-y-2">
                        <input
                          value={draft.name}
                          onChange={e => setDraft({ ...draft, name: e.target.value })}
                          className="w-full p-2 text-sm font-bold border rounded-lg"
                        />
                        <textarea
                          value={draft.description}
                          onChange={e => setDraft({ ...draft, description: e.target.value })}
                          rows={2}
                          className="w-full p-2 text-[11px] border rounded-lg"
                        />
                      </div>
                    ) : (
                      <>
                        <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                          {env.name}
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground uppercase font-bold">
                            {env.slug}
                          </span>
                          {env.custom && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-primary/10 text-primary uppercase font-bold">
                              custom
                            </span>
                          )}
                        </h3>
                        <p className="text-[11px] text-muted-foreground mt-1">{env.description}</p>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2 py-1 text-[9px] font-extrabold uppercase rounded-lg text-emerald-500 border border-emerald-500/20 bg-emerald-500/5">
                      {env.status}
                    </span>
                    {editing ? (
                      <>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void save(env.id)}
                          className="px-2.5 py-1.5 bg-primary text-primary-foreground text-[11px] font-bold rounded-lg inline-flex items-center gap-1 disabled:opacity-40"
                        >
                          <Save className="w-3.5 h-3.5" /> Save
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={cancelEdit}
                          className="px-2.5 py-1.5 border text-[11px] font-bold rounded-lg inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" /> Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startEdit(env)}
                        className="px-2.5 py-1.5 border text-[11px] font-bold rounded-lg inline-flex items-center gap-1 hover:bg-accent"
                      >
                        <Pencil className="w-3.5 h-3.5" /> Edit
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-2 text-xs font-mono">
                  {editing ? (
                    <>
                      <EditRow icon={<Globe className="w-4 h-4" />} label="Storefront" value={draft.base_url} onChange={value => setDraft({ ...draft, base_url: value })} />
                      <EditRow icon={<Server className="w-4 h-4" />} label="HAC" value={draft.hac_url} onChange={value => setDraft({ ...draft, hac_url: value })} />
                      <EditRow icon={<Link2 className="w-4 h-4" />} label="Backoffice" value={draft.sap_commerce_url} onChange={value => setDraft({ ...draft, sap_commerce_url: value })} />
                      <EditRow icon={<Server className="w-4 h-4" />} label="OCC" value={draft.commerce_url} onChange={value => setDraft({ ...draft, commerce_url: value })} />
                    </>
                  ) : (
                    <>
                      <UrlRow icon={<Globe className="w-4 h-4" />} label="Storefront" href={env.base_url} />
                      {env.hac_url && <UrlRow icon={<Server className="w-4 h-4" />} label="HAC" href={env.hac_url} />}
                      {env.sap_commerce_url && <UrlRow icon={<Link2 className="w-4 h-4" />} label="Backoffice" href={env.sap_commerce_url} />}
                      {env.commerce_url && <UrlRow icon={<Server className="w-4 h-4" />} label="OCC" href={env.commerce_url} />}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

const UrlRow: React.FC<{ icon: React.ReactNode; label: string; href: string }> = ({ icon, label, href }) => (
  <div className="flex items-center gap-2 p-2 border rounded-lg bg-background/50">
    <span className="text-muted-foreground/80 flex-shrink-0">{icon}</span>
    <span className="text-muted-foreground mr-1">{label}:</span>
    <a href={href} target="_blank" rel="noreferrer" className="text-primary hover:underline truncate">
      {href}
    </a>
  </div>
);

const EditRow: React.FC<{
  icon: React.ReactNode;
  label: string;
  value: string;
  onChange: (value: string) => void;
}> = ({ icon, label, value, onChange }) => (
  <label className="flex items-center gap-2 p-2 border rounded-lg bg-background">
    <span className="text-muted-foreground/80 flex-shrink-0">{icon}</span>
    <span className="text-muted-foreground w-20 shrink-0">{label}:</span>
    <input
      value={value}
      onChange={e => onChange(e.target.value)}
      className="flex-1 bg-transparent text-xs text-foreground focus:outline-none min-w-0"
    />
  </label>
);
