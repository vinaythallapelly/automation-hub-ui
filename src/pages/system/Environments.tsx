import React, { useEffect, useState } from 'react';
import { Network, Globe, Link2, RefreshCw, Server } from 'lucide-react';
import { getEnvironments } from '../../api/systemApi';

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
};

export const Environments: React.FC = () => {
  const [environments, setEnvironments] = useState<EnvCard[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            <Network className="w-5 h-5 text-primary" />
            <span>Environments</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Live targets from automation-be. Header TARGET ENVIRONMENTS switches Local / UAT / DEV for login and the whole order process.
          </p>
        </div>
        <button
          onClick={loadEnvironments}
          className="px-3 py-1.5 border rounded-lg text-xs font-semibold hover:bg-accent flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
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
          {environments.map(env => (
            <div key={env.id} className="border rounded-xl bg-card p-5 space-y-4 shadow-sm">
              <div className="flex justify-between items-start gap-4">
                <div>
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    {env.name}
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground uppercase font-bold">
                      {env.slug}
                    </span>
                  </h3>
                  <p className="text-[11px] text-muted-foreground mt-1">{env.description}</p>
                </div>
                <span className="px-2 py-1 text-[9px] font-extrabold uppercase rounded-lg text-emerald-500 border border-emerald-500/20 bg-emerald-500/5">
                  {env.status}
                </span>
              </div>

              <div className="space-y-2 text-xs font-mono">
                <UrlRow icon={<Globe className="w-4 h-4" />} label="Storefront" href={env.base_url} />
                {env.hac_url && <UrlRow icon={<Server className="w-4 h-4" />} label="HAC" href={env.hac_url} />}
                {env.sap_commerce_url && <UrlRow icon={<Link2 className="w-4 h-4" />} label="Backoffice" href={env.sap_commerce_url} />}
                {env.commerce_url && <UrlRow icon={<Server className="w-4 h-4" />} label="Commerce" href={env.commerce_url} />}
              </div>
            </div>
          ))}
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
