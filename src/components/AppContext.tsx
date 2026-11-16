import React, { createContext, useContext, useState, useEffect } from 'react';
import { Environment, base44 } from '../lib/base44';
import { getEnvironments } from '../api/systemApi';
import { canonicalCommerceEnv, persistHubEnv, readHubCommerceEnv } from '../lib/hubEnv';

interface AppContextType {
  environments: Environment[];
  activeEnv: Environment | null;
  setActiveEnv: (env: Environment) => void;
  isDark: boolean;
  toggleTheme: () => void;
  unreadCount: number;
  setUnreadCount: React.Dispatch<React.SetStateAction<number>>;
  refreshNotifications: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [environments, setEnvironments] = useState<Environment[]>([]);
  const [activeEnv, setActiveEnvState] = useState<Environment | null>(null);
  const [isDark, setIsDark] = useState<boolean>(false);
  const [unreadCount, setUnreadCount] = useState<number>(0);

  // Load environments
  const loadEnvironments = async () => {
    try {
      const list = await getEnvironments();
      setEnvironments(list);
      
      const savedEnvId = readHubCommerceEnv();
      const found = list.find(e =>
        canonicalCommerceEnv(e.slug) === savedEnvId
        || e.slug === savedEnvId
        || e.id === savedEnvId
        || canonicalCommerceEnv(e.id) === savedEnvId);
      if (found) {
        setActiveEnvState(found);
        persistHubEnv(canonicalCommerceEnv(found.slug) || found.slug || found.id);
      } else if (list.length > 0) {
        const preferred = list.find(e => e.slug === 'sit' || canonicalCommerceEnv(e.slug) === 'sit')
          || list.find(e => e.slug === 'uat' || canonicalCommerceEnv(e.slug) === 'uat')
          || list.find(e => e.slug === 'local' || e.id === 'local')
          || list[0];
        setActiveEnvState(preferred);
        persistHubEnv(canonicalCommerceEnv(preferred.slug) || preferred.slug || preferred.id);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const refreshNotifications = async () => {
    try {
      const list = await base44.entities.Notification.list();
      const unread = list.filter(n => !n.is_read).length;
      setUnreadCount(unread);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    loadEnvironments();
    refreshNotifications();

    // Listen for storage events (e.g. background worker updating databases)
    const handleStorageChange = () => {
      loadEnvironments();
      refreshNotifications();
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Theme support
  useEffect(() => {
    const savedTheme = localStorage.getItem('b44_theme');
    const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const initialDark = savedTheme === 'dark' || (!savedTheme && systemPrefersDark);
    
    setIsDark(initialDark);
    if (initialDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  const toggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    if (nextDark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('b44_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('b44_theme', 'light');
    }
  };

  const setActiveEnv = (env: Environment) => {
    setActiveEnvState(env);
    persistHubEnv(canonicalCommerceEnv(env.slug) || env.slug || env.id, { clearMismatchedSession: true });
    window.dispatchEvent(new Event('storage'));
  };

  return (
    <AppContext.Provider value={{
      environments,
      activeEnv,
      setActiveEnv,
      isDark,
      toggleTheme,
      unreadCount,
      setUnreadCount,
      refreshNotifications
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
