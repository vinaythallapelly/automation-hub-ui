import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { 
  Bell, Sun, Moon, Database, ChevronDown, Check, User, LogOut, ShieldAlert, CheckCircle, Info, AlertTriangle, Plus
} from 'lucide-react';
import { useApp } from './AppContext';
import { base44, Notification } from '../lib/base44';
import { toast } from './ui/Toast';
import {
    HUB_CHANNEL_CHANGED_EVENT,
    HUB_LANG_CHANGED_EVENT,
    COMMERCE_SESSION_KEY,
    persistHubChannel,
    persistHubLang,
    readHubCommerceChannel,
    readHubCommerceLang,
    wechatAllowedForEnv,
    channelOfSession
} from '../lib/hubEnv';

export const Header: React.FC = () => {
  const { 
    environments, activeEnv, setActiveEnv, isDark, toggleTheme, unreadCount, refreshNotifications 
  } = useApp();
  
  const location = useLocation();
  const navigate = useNavigate();
  const [envOpen, setEnvOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifs, setNotifs] = useState<Notification[]>([]);
  const liveChannel = () => {
    try {
      const raw = localStorage.getItem(COMMERCE_SESSION_KEY);
      if (raw) {
        const session = JSON.parse(raw) as { token?: string; channel?: string; clientId?: string };
        if (session?.token) {
          return channelOfSession(session);
        }
      }
    } catch {
      /* ignore */
    }
    return readHubCommerceChannel(activeEnv?.id);
  };
  const [channel, setChannel] = useState(liveChannel);
  const [lang, setLang] = useState(readHubCommerceLang);

  useEffect(() => {
    setChannel(liveChannel());
    setLang(readHubCommerceLang());
  }, [activeEnv?.id]);

  useEffect(() => {
    const onChannel = () => {
      setChannel(liveChannel());
      setLang(readHubCommerceLang());
    };
    const onLang = () => setLang(readHubCommerceLang());
    window.addEventListener(HUB_CHANNEL_CHANGED_EVENT, onChannel);
    window.addEventListener(HUB_LANG_CHANGED_EVENT, onLang);
    return () => {
      window.removeEventListener(HUB_CHANNEL_CHANGED_EVENT, onChannel);
      window.removeEventListener(HUB_LANG_CHANGED_EVENT, onLang);
    };
  }, [activeEnv?.id]);

  const wechatOn = Boolean(activeEnv?.wechatEnabled) || wechatAllowedForEnv(activeEnv?.id);
  const selectChannel = (next: 'isc' | 'wechat') => {
    if (next === 'wechat' && !wechatOn) {
      toast.info('WECHAT is ISC-only on DEV', 'DEV/SIT has no WeChat mini client. Staying on ISC.');
      return;
    }
    persistHubChannel(next, { clearSession: true });
    setChannel(next);
    setLang(readHubCommerceLang());
    toast.info(
        `${next.toUpperCase()} token`,
        next === 'wechat'
            ? 'Hybris will treat shopper APIs as WECHAT from the WeChat OCC client token. Default language is ZH.'
            : 'Hybris will treat shopper APIs as ISC from the trusted OCC client token. Default language is EN.'
    );
  };

  const selectLang = (next: 'en' | 'zh') => {
    persistHubLang(next);
    setLang(next);
    toast.info(
        next === 'zh' ? 'Language ZH' : 'Language EN',
        'Search, PDP, and cart names now follow this OCC lang. Channel and token stay the same.'
    );
  };

  // Page title mapping based on route
  const getPageTitle = () => {
    const path = location.pathname;
    if (path === '/') return 'Mission Control Dashboard';
    
    // Split and capitalize
    const segments = path.split('/').filter(Boolean);
    return segments
      .map(seg => seg.charAt(0).toUpperCase() + seg.slice(1).replace('-', ' '))
      .join(' ❯ ');
  };

  const loadNotifications = async () => {
    try {
      const list = await base44.entities.Notification.list();
      setNotifs(list.slice(0, 5)); // show recent 5
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    if (notifOpen) {
      loadNotifications();
    }
  }, [notifOpen]);

  // Handle outside clicks to close dropdowns
  useEffect(() => {
    const closeDropdowns = () => {
      setEnvOpen(false);
      setNotifOpen(false);
      setProfileOpen(false);
    };
    window.addEventListener('click', closeDropdowns);
    return () => window.removeEventListener('click', closeDropdowns);
  }, []);

  const markAllRead = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const list = await base44.entities.Notification.list();
      for (const n of list) {
        if (!n.is_read) {
          await base44.entities.Notification.update(n.id, { is_read: true });
        }
      }
      toast.success('All notifications marked as read');
      refreshNotifications();
      loadNotifications();
    } catch (err) {
      console.error(err);
    }
  };

  const getNotifIcon = (type: string) => {
    switch (type) {
      case 'success': return <CheckCircle className="w-4 h-4 text-emerald-500" />;
      case 'error': return <ShieldAlert className="w-4 h-4 text-rose-500" />;
      case 'warning': return <AlertTriangle className="w-4 h-4 text-amber-500" />;
      default: return <Info className="w-4 h-4 text-sky-500" />;
    }
  };

  const getEnvStatusColor = (status: string) => {
    switch (status) {
      case 'online': return 'bg-emerald-500';
      case 'degraded': return 'bg-amber-500';
      case 'maintenance': return 'bg-slate-400';
      default: return 'bg-rose-500'; // offline
    }
  };

  return (
    <header className="flex items-center justify-between h-14 px-6 border-b bg-card/60 backdrop-blur-md sticky top-0 z-10">
      {/* Title */}
      <div className="flex items-center gap-2">
        <h1 className="text-sm font-bold tracking-tight text-foreground/90">
          {getPageTitle()}
        </h1>
      </div>

      {/* Global Actions */}
      <div className="flex items-center gap-4">
        {/* Environment Selector Dropdown */}
        <div className="relative" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => setEnvOpen(!envOpen)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg border bg-card/85 text-xs font-semibold hover:bg-accent hover:text-foreground transition-all"
          >
            <Database className="w-3.5 h-3.5 text-primary" />
            <span className="truncate max-w-[120px]">
              {activeEnv ? activeEnv.name : 'Select Env'}
            </span>
            {activeEnv && (
              <span className={`w-1.5 h-1.5 rounded-full ${getEnvStatusColor(activeEnv.status)}`} />
            )}
            <ChevronDown className="w-3 h-3 text-muted-foreground ml-1" />
          </button>
          
          {envOpen && (
            <div className="absolute right-0 mt-1.5 w-56 rounded-lg border bg-popover shadow-lg py-1 text-xs z-30 animate-in fade-in slide-in-from-top-1">
              <div className="px-3 py-1 text-[10px] font-bold text-muted-foreground uppercase border-b mb-1">
                Target Environments
              </div>
              {environments.map(env => (
                <button
                  key={env.id}
                  onClick={() => {
                    setActiveEnv(env);
                    setEnvOpen(false);
                    toast.info(`Switched to ${env.name}`, 'Login, search, checkout, and orders now use this target.');
                  }}
                  className="flex items-center justify-between w-full px-3 py-2 text-left hover:bg-accent text-foreground transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${getEnvStatusColor(env.status)}`} />
                    <span className="font-medium truncate">{env.name}</span>
                    <span className="text-[10px] px-1 bg-muted text-muted-foreground rounded uppercase font-semibold">
                      {env.slug}
                    </span>
                  </div>
                  {activeEnv?.id === env.id && <Check className="w-3.5 h-3.5 text-primary flex-shrink-0" />}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setEnvOpen(false);
                  navigate('/system/environments');
                }}
                className="flex items-center gap-2 w-full px-3 py-2 text-left border-t mt-1 hover:bg-accent text-primary font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                Create environment
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center rounded-lg border bg-card/85 p-0.5">
          <button
            type="button"
            onClick={() => selectChannel('isc')}
            className={`px-2.5 py-1 rounded-md text-[10px] font-bold tracking-wide ${
              channel === 'isc' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            ISC
          </button>
          <button
            type="button"
            disabled={!wechatOn}
            title={wechatOn ? 'WECHAT OCC client token' : 'WECHAT is not available on DEV'}
            onClick={() => selectChannel('wechat')}
            className={`px-2.5 py-1 rounded-md text-[10px] font-bold tracking-wide disabled:opacity-40 ${
              channel === 'wechat' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            WECHAT
          </button>
        </div>

        <div className="flex items-center rounded-lg border bg-card/85 p-0.5" title="OCC lang for product names">
          <button
            type="button"
            onClick={() => selectLang('en')}
            className={`px-2.5 py-1 rounded-md text-[10px] font-bold tracking-wide ${
              lang === 'en' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => selectLang('zh')}
            className={`px-2.5 py-1 rounded-md text-[10px] font-bold tracking-wide ${
              lang === 'zh' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            ZH
          </button>
        </div>

        {/* Theme Toggle */}
        <button
          onClick={toggleTheme}
          className="p-2 rounded-lg border bg-card/85 hover:bg-accent text-muted-foreground hover:text-foreground transition-all"
          title="Toggle Theme"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4" />}
        </button>

        {/* Notification Bell Dropdown */}
        <div className="relative" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => setNotifOpen(!notifOpen)}
            className="relative p-2 rounded-lg border bg-card/85 hover:bg-accent text-muted-foreground hover:text-foreground transition-all"
            title="Notifications"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute top-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[9px] font-bold text-white shadow-sm shadow-rose-500/30">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-1.5 w-80 rounded-lg border bg-popover shadow-lg py-1 text-xs z-30 animate-in fade-in slide-in-from-top-1">
              <div className="flex items-center justify-between px-3 py-2 border-b">
                <span className="font-bold text-foreground">Recent Alerts</span>
                {unreadCount > 0 && (
                  <button 
                    onClick={markAllRead}
                    className="text-[10px] text-primary hover:underline font-semibold"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <div className="divide-y max-h-64 overflow-y-auto">
                {notifs.length === 0 ? (
                  <div className="px-4 py-8 text-center text-muted-foreground">
                    No recent alerts
                  </div>
                ) : (
                  notifs.map(n => (
                    <div 
                      key={n.id} 
                      className={`p-3 transition-colors ${n.is_read ? 'opacity-70 bg-card/40' : 'bg-primary/5 hover:bg-primary/10'}`}
                    >
                      <div className="flex gap-2 items-start">
                        <div className="mt-0.5 flex-shrink-0">{getNotifIcon(n.type)}</div>
                        <div className="flex-grow min-w-0">
                          <h5 className="font-semibold text-foreground truncate">{n.title}</h5>
                          <p className="text-[10px] text-muted-foreground mt-0.5 leading-snug">{n.message}</p>
                          <span className="text-[9px] text-muted-foreground/60 block mt-1">
                            {new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Profile Avatar Dropdown */}
        <div className="relative" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => setProfileOpen(!profileOpen)}
            className="flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-full border bg-card/85 hover:bg-accent text-xs font-medium transition-all"
          >
            <img
              src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=80&fit=crop&q=80"
              alt="Avatar"
              className="w-6 h-6 rounded-full object-cover border"
            />
            <span className="font-semibold text-foreground/80 hidden sm:inline">Vinay Dev</span>
            <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-1.5 w-48 rounded-lg border bg-popover shadow-lg py-1 text-xs z-30 animate-in fade-in slide-in-from-top-1">
              <div className="px-3 py-2 border-b">
                <p className="font-semibold text-foreground">Vinay Developer</p>
                <p className="text-[10px] text-muted-foreground truncate">vinay.developer@commerce-hub.com</p>
              </div>
              <button
                onClick={() => {
                  setProfileOpen(false);
                  toast.info('Role profile is admin');
                }}
                className="flex items-center gap-2 w-full px-3 py-2 text-left hover:bg-accent text-foreground transition-colors"
              >
                <User className="w-3.5 h-3.5 text-muted-foreground" />
                <span>My Profile (Admin)</span>
              </button>
              <button
                onClick={() => {
                  setProfileOpen(false);
                  toast.warning('Mock log out triggered');
                }}
                className="flex items-center gap-2 w-full px-3 py-2 text-left hover:bg-accent text-rose-500 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5 text-rose-500" />
                <span>Log Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
