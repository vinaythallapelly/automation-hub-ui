import React, { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { 
    Ban, LayoutDashboard, PlaySquare, History, Calendar, MonitorPlay, 
  ShoppingCart, LogIn, Search, Package, MapPin, Save, CreditCard, Receipt, Workflow, RotateCcw,
  Mail, Files, Cloud, FlaskConical, BadgePercent,
  FolderGit2, Activity, ShieldAlert, Tag, ClipboardList,
  Image, Video, FileJson, FileText, FileSpreadsheet,
  Network, Users2, ToggleLeft, Settings2, ShieldCheck, ClipboardCheck, Table2, KanbanSquare,
  ChevronLeft, ChevronRight, ChevronDown, CpuIcon
} from 'lucide-react';

interface SidebarProps {
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
}

const SECTION_KEY = 'hub.sidebar.sections';

function readOpenSections(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(SECTION_KEY);
    return raw ? JSON.parse(raw) as Record<string, boolean> : {};
  } catch {
    return {};
  }
}

export const Sidebar: React.FC<SidebarProps> = ({ collapsed, setCollapsed }) => {
  const location = useLocation();
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(readOpenSections);

  const groups = useMemo(() => [
    {
      title: 'Dashboard',
      items: [
        { label: 'Dashboard', path: '/', icon: LayoutDashboard }
      ]
    },
    {
      title: 'Commerce Operations',
      items: [
        { label: 'Storefront', path: '/commerce/home', icon: ShoppingCart },
        { label: 'Login', path: '/commerce/login', icon: LogIn },
        { label: 'ShopTogether', path: '/commerce/shoptogether', icon: Users2 },
        { label: 'Search', path: '/commerce/search', icon: Search },
        { label: 'Deals', path: '/commerce/deals', icon: Tag },
        { label: 'PDP', path: '/commerce/pdp', icon: Package },
        { label: 'Cart', path: '/commerce/cart', icon: ShoppingCart },
        { label: 'Checkout 1', path: '/commerce/checkout/1', icon: MapPin },
        { label: 'Checkout 2', path: '/commerce/checkout/2', icon: Save },
        { label: 'Checkout 3', path: '/commerce/checkout/3', icon: CreditCard },
        { label: 'Active orders', path: '/orders', icon: Receipt },
        { label: 'Orders', path: '/orders/history', icon: ClipboardList },
        { label: 'Rewards inspector', path: '/commerce/rewards', icon: ShieldCheck },
        { label: 'BCRS tally', path: '/commerce/bcrs-tally', icon: ClipboardCheck }
      ]
    },
    {
      title: 'Order Operations',
      items: [
        { label: 'Place Order', path: '/placeOrder/place', icon: ShoppingCart },
        { label: 'Order process', path: '/commerce/order-process', icon: Workflow },
        { label: 'Return process', path: '/commerce/return-process', icon: RotateCcw },
        { label: 'MW Cancellation', path: '/cancel', icon: Ban }
      ]
    },
    {
      title: 'SAP Utilities',
      items: [
        { label: 'Trigger Emails', path: '/sap/emails', icon: Mail },
        { label: 'Promo emails & slips', path: '/sap/promo-notify', icon: BadgePercent },
        { label: 'Create Promotion', path: '/sap/create-promotion', icon: BadgePercent },
        { label: 'Promo Maker–Checker', path: '/sap/promotion-approval', icon: ClipboardCheck },
        { label: 'Order Documents', path: '/sap/documents', icon: FileText },
        { label: 'Order Files', path: '/sap/files', icon: Files },
        { label: 'Order Inspector', path: '/sap/inspector', icon: Search },
        { label: 'Order Breakdown', path: '/sap/breakdown', icon: Table2 },
        { label: 'Order Excel', path: '/sap/export', icon: FileSpreadsheet },
        { label: 'Simulator', path: '/simulator', icon: FlaskConical }
      ]
    },
    {
      title: 'TREX Utilities',
      items: [
        { label: 'TREX GraphQL', path: '/trex', icon: Cloud }
      ]
    },
    {
      title: 'Artifacts',
      items: [
        { label: 'All artifacts', path: '/artifacts/all', icon: Files },
        { label: 'Screenshots', path: '/artifacts/screenshots', icon: Image },
        { label: 'Videos', path: '/artifacts/videos', icon: Video },
        { label: 'HAR Files', path: '/artifacts/har', icon: FileJson },
        { label: 'Logs', path: '/artifacts/logs', icon: FileText }
      ]
    },
    {
      title: 'API Testing',
      items: [
        { label: 'API Collections', path: '/api/collections', icon: FolderGit2 },
        { label: 'Performance Tests', path: '/api/performance', icon: Activity },
        { label: 'Error Explorer', path: '/api/errors', icon: ShieldAlert }
      ]
    },
    {
      title: 'System',
      items: [
        { label: 'Environments', path: '/system/environments', icon: Network },
        { label: 'Users & Roles', path: '/system/users', icon: Users2 },
        { label: 'Feature Flags', path: '/system/flags', icon: ToggleLeft },
        { label: 'Settings', path: '/system/settings', icon: Settings2 },
        { label: 'Audit Logs', path: '/system/audit', icon: ShieldCheck }
      ]
    },
    {
      title: 'Automation',
      items: [
        { label: 'Test Suites', path: '/automation/suites', icon: PlaySquare },
        { label: 'Promo Label Tester', path: '/automation/promo-label-tester', icon: BadgePercent },
        { label: 'Runs History', path: '/automation/runs', icon: History },
        { label: 'Scheduler', path: '/automation/scheduler', icon: Calendar },
        { label: 'Queue Monitor', path: '/automation/queue', icon: MonitorPlay }
        ,{ label: 'Sprint Manager', path: '/automation/sprints', icon: KanbanSquare }
      ]
    }
  ], []);

  useEffect(() => {
    const active = groups.find(group => group.items.some(item =>
      item.path === '/'
        ? location.pathname === '/'
        : location.pathname === item.path || location.pathname.startsWith(`${item.path}/`)
    ));
    if (!active) {
      return;
    }
    setOpenSections(current => {
      if (current[active.title] !== false && current[active.title] !== undefined) {
        return current;
      }
      if (current[active.title] === undefined) {
        const next = { ...current, [active.title]: true };
        localStorage.setItem(SECTION_KEY, JSON.stringify(next));
        return next;
      }
      return current;
    });
  }, [groups, location.pathname]);

  const isOpen = (title: string) => openSections[title] !== false;

  const toggleSection = (title: string) => {
    setOpenSections(current => {
      const next = { ...current, [title]: !isOpen(title) };
      localStorage.setItem(SECTION_KEY, JSON.stringify(next));
      return next;
    });
  };

  return (
    <aside 
      className={`relative flex flex-col border-r bg-card/75 backdrop-blur-md transition-all duration-300 select-none z-20 ${
        collapsed ? 'w-16' : 'w-60'
      }`}
    >
      <div className="flex items-center justify-between h-14 px-4 border-b">
        <div className="flex items-center gap-2 overflow-hidden">
          <div className="p-1.5 rounded-lg bg-primary/10 text-primary flex-shrink-0 animate-pulse">
            <CpuIcon className="w-5 h-5" />
          </div>
          {!collapsed && (
            <span className="font-bold text-sm tracking-wide bg-gradient-to-r from-primary to-sky-500 bg-clip-text text-transparent truncate">
              AUTOMATION HUB
            </span>
          )}
        </div>
        <button 
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="p-1 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground hidden md:block"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-4 px-3 space-y-2">
        {groups.map(group => {
          const open = collapsed || isOpen(group.title);
          return (
            <div key={group.title} className="space-y-0.5">
              {!collapsed && (
                <button
                  type="button"
                  onClick={() => toggleSection(group.title)}
                  className="w-full flex items-center justify-between px-2 py-1 rounded-md text-[10px] font-bold tracking-wider text-muted-foreground/80 uppercase hover:bg-accent/50 hover:text-foreground"
                >
                  <span>{group.title}</span>
                  {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                </button>
              )}
              {open && (
                <div className="space-y-0.5">
                  {group.items.map(item => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.path}
                        to={item.path}
                        end={item.path === '/' || item.path === '/orders' || item.path === '/orders/history' || item.path === '/cancel'}
                        className={({ isActive }) => 
                          `flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                            isActive 
                              ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/25' 
                              : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                          }`
                        }
                        title={collapsed ? item.label : undefined}
                      >
                        <Icon className="w-4 h-4 flex-shrink-0" />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </NavLink>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
};

