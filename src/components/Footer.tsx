import React from 'react';
import { useApp } from './AppContext';
import { Network, GitBranch, ShieldCheck } from 'lucide-react';

export const Footer: React.FC = () => {
  const { activeEnv } = useApp();

  return (
    <footer className="flex items-center justify-between h-8 px-6 border-t bg-card/45 backdrop-blur-md text-[10px] text-muted-foreground select-none z-10">
      <div className="flex items-center gap-4">
        <span className="flex items-center gap-1">
          <GitBranch className="w-3.5 h-3.5" />
          <span>Version: 1.0.0-enterprise</span>
        </span>
        <span className="flex items-center gap-1 border-l pl-3">
          <Network className="w-3.5 h-3.5" />
          <span>Active Context: <strong className="uppercase text-foreground">{activeEnv?.slug || 'none'}</strong></span>
        </span>
      </div>

      <div className="flex items-center gap-4">
        <span className="flex items-center gap-1.5 text-emerald-500 dark:text-emerald-400 font-semibold">
          <span className="relative flex h-1.5 w-1.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500"></span>
          </span>
          <span className="text-[10px]">Connected to Base44 Cloud BaaS Emulator</span>
        </span>
        <span className="flex items-center gap-1 border-l pl-3">
          <ShieldCheck className="w-3.5 h-3.5 text-primary" />
          <span>Role: System Admin</span>
        </span>
      </div>
    </footer>
  );
};
