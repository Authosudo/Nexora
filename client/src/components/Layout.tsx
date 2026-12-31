import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Bell,
  Building2,
  Compass,
  Cpu,
  Database,
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  ScrollText,
  Settings,
  ShieldCheck,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { getInitials, ROLE_META } from '../config/permissions';
import { useAuth } from '../context/AuthContext';
import { useTutorial } from '../context/TutorialContext';
import { NotificationBell } from './NotificationBell';

interface NavItem {
  to: string;
  label: string;
  tourId: string;
  icon: React.ComponentType<{ className?: string }>;
  restricted?: boolean;
}

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, currentWorkspace, logout, can, mode } = useAuth();
  const { activeTargetId, startTour } = useTutorial();
  const location = useLocation();

  if (!currentUser || !currentWorkspace) return null;

  const roleMeta = ROLE_META[currentUser.role];

  const opsItems: NavItem[] = [
    { to: '/', label: 'Dashboard', tourId: 'nav-dashboard', icon: LayoutDashboard },
    { to: '/enquiries', label: 'Enquiries & Pipeline', tourId: 'nav-enquiries', icon: FileSpreadsheet },
    { to: '/customers', label: 'Customers CRM', tourId: 'nav-customers', icon: Building2 },
    { to: '/materials', label: 'Materials Master', tourId: 'nav-materials', icon: Database },
    { to: '/notifications', label: 'Gmail & Notifications', tourId: 'nav-notifications', icon: Bell },
  ];

  const adminItems: NavItem[] = [
    { to: '/team', label: 'Team & Roles', tourId: 'nav-team', icon: Users, restricted: !can('users:manage') },
    { to: '/audit', label: 'Audit Log', tourId: 'nav-audit', icon: ScrollText, restricted: !can('users:manage') },
    { to: '/settings', label: 'Settings', tourId: 'nav-settings', icon: Settings, restricted: !can('settings:manage') },
    { to: '/account', label: 'My Account', tourId: 'nav-account', icon: KeyRound },
  ];

  const pageTitle = (() => {
    if (location.pathname === '/') return 'Executive Pipeline Dashboard';
    if (location.pathname.startsWith('/enquiries/')) return '8-Step Manufacturing Workflow';
    if (location.pathname.startsWith('/enquiries')) return 'Enquiries & Pipeline';
    if (location.pathname.startsWith('/customers')) return 'Customers CRM Directory';
    if (location.pathname.startsWith('/materials')) return 'Materials Master & Scrap Rates';
    if (location.pathname.startsWith('/notifications')) return 'Gmail & Notifications Center';
    if (location.pathname.startsWith('/team')) return 'Team Logins & Role Management';
    if (location.pathname.startsWith('/audit')) return 'Security & ERP Audit Trail';
    if (location.pathname.startsWith('/settings')) return 'Company Settings, GST & Terms';
    if (location.pathname.startsWith('/account')) return 'My Account & Security';
    return 'NEXORA AI';
  })();

  const renderLink = (item: NavItem, isAdminSection: boolean) => {
    const Icon = item.icon;
    const isHighlighted = activeTargetId === item.tourId;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.to === '/'}
        data-tour-id={item.tourId}
        className={({ isActive }) =>
          `flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
            isHighlighted
              ? 'ring-2 ring-amber-300 bg-white/15 text-white shadow-lg shadow-amber-400/20'
              : isActive
                ? isAdminSection
                  ? 'bg-gradient-to-r from-nexora-violet to-nexora-blue text-white shadow-md shadow-violet-600/25'
                  : 'bg-gradient-to-r from-nexora-blue to-nexora-blue/80 text-white shadow-md shadow-nexora-blue/25'
                : item.restricted
                  ? 'text-slate-400 hover:bg-white/5 hover:text-slate-300'
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
          }`
        }
      >
        <span className="flex items-center gap-3">
          <Icon className="h-4 w-4 shrink-0" />
          {item.label}
        </span>
        {item.restricted && (
          <span
            title="Admin access required"
            className="inline-flex items-center rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300"
          >
            <Lock className="h-3 w-3" />
          </span>
        )}
      </NavLink>
    );
  };

  return (
    <div className="flex min-h-screen bg-nexora-surface">
      {/* Sidebar */}
      <aside className="flex w-72 shrink-0 flex-col bg-nexora-navy text-white border-r border-white/10">
        {/* Brand */}
        <div className="flex items-center gap-3 px-6 py-5 border-b border-white/10">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-nexora-blue to-nexora-violet shadow-lg shadow-nexora-blue/30">
            <Cpu className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-lg font-extrabold tracking-tight">NEXORA</span>
              <span className="rounded bg-nexora-violet/30 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-violet-200 border border-violet-400/30">
                AI
              </span>
            </div>
            <p className="text-[11px] font-medium text-blue-200 truncate max-w-[165px]">
              {currentWorkspace.name}
            </p>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1 px-3.5 py-5 overflow-y-auto">
          <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Operations
          </p>
          {opsItems.map((item) => renderLink(item, false))}

          <p className="px-3 pt-5 pb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Administration &amp; Security
          </p>
          {adminItems.map((item) => renderLink(item, true))}
        </nav>

        {/* Bottom User Profile & Sign Out */}
        <div className="border-t border-white/10 p-4 space-y-3 bg-black/15">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ring-2 ring-white/15 ${roleMeta.avatarBg}`}
            >
              {getInitials(currentUser.name)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">{currentUser.name}</p>
              <p className="truncate text-xs text-slate-400">{currentUser.department}</p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${roleMeta.badgeClasses}`}
            >
              <ShieldCheck className="h-3 w-3" />
              {currentUser.role}
            </span>
            <span className="text-[11px] text-slate-400 truncate">{roleMeta.shortTitle}</span>
          </div>
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-rose-600/20 hover:border-rose-400/40 hover:text-rose-200"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-6 backdrop-blur gap-3">
          <h1 className="text-lg font-bold text-nexora-navy truncate">{pageTitle}</h1>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={startTour}
              title={`Replay ${currentUser.role} guided tour`}
              className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-nexora-blue hover:bg-blue-100 transition"
            >
              <Compass className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Guide Tour</span>
            </button>

            <NotificationBell />

            <span className="hidden lg:inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-nexora-navy">
              <Building2 className="h-3.5 w-3.5 text-nexora-violet" />
              {currentWorkspace.name}
            </span>
            <div
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                mode === 'api'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-700'
              }`}
              title={
                mode === 'api'
                  ? 'Connected to Node.js + Express + Prisma backend'
                  : 'Using browser local storage (PostgreSQL offline)'
              }
            >
              {mode === 'api' ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {mode === 'api' ? 'Live API Mode' : 'Local Storage'}
            </div>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
