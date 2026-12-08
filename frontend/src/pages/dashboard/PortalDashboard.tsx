import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  FileEdit,
  GraduationCap,
  KeyRound,
  LayoutGrid,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../services/api';
import { Entry, NotificationItem, User } from '../../types';
import { Badge, SkeletonGrid, StatusAlert } from '../../components/ui/UiPrimitives';

const AdminOverview = lazy(() => import('./AdminOverview').then((m) => ({ default: m.AdminOverview })));
const AdminStudio = lazy(() => import('./AdminStudio').then((m) => ({ default: m.AdminStudio })));
const AdminUsers = lazy(() => import('./AdminUsers').then((m) => ({ default: m.AdminUsers })));
const AcademicModule = lazy(() => import('./AcademicModule').then((m) => ({ default: m.AcademicModule })));
const AcademicGovernancePanel = lazy(() =>
  import('./AcademicGovernancePanel').then((m) => ({ default: m.AcademicGovernancePanel }))
);
const EventsAndCommsPanel = lazy(() =>
  import('./EventsAndCommsPanel').then((m) => ({ default: m.EventsAndCommsPanel }))
);
const ProfileWorkspace = lazy(() =>
  import('./ProfileWorkspace').then((m) => ({ default: m.ProfileWorkspace }))
);
const IntegrationsManager = lazy(() =>
  import('./IntegrationsManager').then((m) => ({ default: m.IntegrationsManager }))
);
const SecurityCenter = lazy(() => import('./SecurityCenter').then((m) => ({ default: m.SecurityCenter })));

type WorkspaceTab =
  | 'overview'
  | 'academics'
  | 'governance'
  | 'events'
  | 'profile'
  | 'content'
  | 'users'
  | 'security'
  | 'integrations';

export function PortalDashboard({
  user,
  entries,
  onUserUpdated,
  onLogout,
  onRefreshContent,
}: {
  user: User | null;
  entries: Entry[];
  onUserUpdated: (u: User) => void;
  onLogout: () => Promise<void>;
  onRefreshContent: () => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [moreDrawerOpen, setMoreDrawerOpen] = useState(false);
  const [error, setError] = useState('');

  const defaultTab: WorkspaceTab =
    user?.role === 'admin' || user?.role === 'hod' ? 'overview' : 'academics';

  const tabFromPath = (): WorkspaceTab | null => {
    if (location.pathname === '/portal/profile') return 'profile';
    if (location.pathname === '/portal/settings/integrations') return 'integrations';
    if (location.pathname === '/portal/security') return 'security';
    if (location.pathname === '/portal/governance') return 'governance';
    return null;
  };

  const [selectedTab, setActiveTab] = useState<WorkspaceTab>(() => tabFromPath() ?? defaultTab);
  const requiresMfaSetup = Boolean(user?.mfa_enrollment_required);
  const activeTab = requiresMfaSetup ? 'profile' : selectedTab;

  useEffect(() => {
    const resolved = tabFromPath();
    if (resolved) setActiveTab(resolved);
    setMoreDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (user?.mfa_enrollment_required && location.pathname !== '/portal/profile') {
      navigate('/portal/profile', { replace: true });
    }
  }, [user?.mfa_enrollment_required, location.pathname, navigate]);

  const { data: notifications = [] } = useQuery<NotificationItem[]>({
    queryKey: ['notifications-bell', user?.username],
    queryFn: () => api<NotificationItem[]>('notifications'),
    enabled: Boolean(user && !user.mfa_enrollment_required),
  });

  if (!user) {
    return (
      <section className="studio-card mx-auto my-8 max-w-md border border-line bg-surface p-6 text-center shadow-sm">
        <h1 className="mb-2 text-2xl font-bold text-ink">Private Workspace</h1>
        <p className="mb-4 text-sm text-muted">
          Sign in with your department credentials to access role-based academic tools, your profile, and settings.
        </p>
        <Link
          to="/login"
          className="studio-btn inline-flex min-h-[44px] items-center bg-accent px-5 py-2.5 text-sm font-bold text-white transition hover:brightness-90"
        >
          Sign in to access the portal
        </Link>
      </section>
    );
  }

  const unreadCount = notifications.filter((n) => !n.read).length;

  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    shortLabel: string;
    path: string;
    icon: React.ComponentType<{ className?: string }>;
    roles: string[];
  }> = [
    { id: 'overview', label: 'Analytics Overview', shortLabel: 'Overview', path: '/portal', icon: BarChart3, roles: ['admin', 'hod'] },
    { id: 'academics', label: 'Academic Suite', shortLabel: 'Academics', path: '/portal', icon: BookOpen, roles: ['admin', 'hod', 'faculty', 'student'] },
    { id: 'governance', label: 'Master & Allocations', shortLabel: 'Governance', path: '/portal/governance', icon: GraduationCap, roles: ['admin', 'hod'] },
    { id: 'events', label: 'Events & Alerts', shortLabel: 'Alerts', path: '/portal', icon: CalendarClock, roles: ['admin', 'hod', 'faculty', 'student'] },
    { id: 'profile', label: 'My Profile & Account', shortLabel: 'Profile', path: '/portal/profile', icon: UserCog, roles: ['admin', 'hod', 'faculty', 'student'] },
    { id: 'content', label: `Content Studio (${entries.length})`, shortLabel: 'CMS', path: '/portal', icon: FileEdit, roles: ['admin'] },
    { id: 'users', label: 'Users & Roles', shortLabel: 'Users', path: '/portal', icon: Users, roles: ['admin'] },
    { id: 'security', label: 'Security Center', shortLabel: 'Security', path: '/portal/security', icon: ShieldCheck, roles: ['admin'] },
    { id: 'integrations', label: 'Settings & Keys', shortLabel: 'Settings', path: '/portal/settings/integrations', icon: KeyRound, roles: ['admin'] },
  ];

  const allowedNav = navItems.filter((item) => item.roles.includes(user.role));

  // Role-aware <= 4 primary bottom-nav actions + "More" drawer
  const mobilePrimaryIds: WorkspaceTab[] =
    user.role === 'admin'
      ? ['overview', 'users', 'governance', 'security']
      : user.role === 'hod'
      ? ['overview', 'governance', 'academics', 'events']
      : ['academics', 'events', 'profile'];
  const mobileBottomItems = allowedNav.filter((i) => mobilePrimaryIds.includes(i.id)).slice(0, 4);

  const switchTab = (item: (typeof navItems)[number]) => {
    setActiveTab(item.id);
    setMoreDrawerOpen(false);
    if (location.pathname !== item.path) {
      navigate(item.path);
    }
  };

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {/* Compact Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3.5">
        <div className="min-w-0">
          <div className="mb-1 flex items-center gap-2">
            <Badge variant="solid">{user.role.toUpperCase()}</Badge>
            <small className="truncate font-mono text-[10px] font-bold uppercase tracking-widest text-muted">
              WORKSPACE
            </small>
          </div>
          <h1 className="text-2xl font-extrabold capitalize tracking-tight text-ink sm:text-3xl">
            {user.role} dashboard
          </h1>
          <p className="truncate text-xs text-muted sm:text-sm">
            <strong className="text-ink">{user.full_name || user.username}</strong>
            {user.semester ? ` · ${user.semester}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {!requiresMfaSetup && <button
            type="button"
            onClick={() => switchTab(navItems.find((i) => i.id === 'events')!)}
            aria-label="Open notifications"
            className="studio-btn inline-flex min-h-[44px] items-center gap-1.5 border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent-text sm:min-h-[38px]"
          >
            <Bell className="h-4 w-4 text-accent-text" />
            <span className="hidden sm:inline">Alerts</span>
            {unreadCount > 0 && (
              <span className="rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </button>}
          {!requiresMfaSetup && <button
            type="button"
            onClick={() => switchTab(navItems.find((i) => i.id === 'profile')!)}
            className="studio-btn inline-flex min-h-[44px] items-center gap-1.5 border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent-text sm:min-h-[38px]"
          >
            <Settings className="h-4 w-4" />
            <span className="hidden sm:inline">Profile</span>
          </button>}
          <button
            type="button"
            onClick={async () => {
              await onLogout();
              navigate('/', { replace: true });
            }}
            className="studio-btn inline-flex min-h-[44px] items-center gap-1.5 border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-red-500/40 hover:text-red-600 sm:min-h-[38px]"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </button>
        </div>
      </div>

      <StatusAlert kind="error" message={error} onClose={() => setError('')} />
      {(user.mfa_enrollment_required || user.mfa_setup_recommended) && !user.mfa_enabled && (
        <div className="studio-card flex flex-wrap items-center justify-between gap-2 border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs">
          <span>
            <strong>{user.mfa_enrollment_required ? 'MFA required' : 'MFA recommended'}</strong>
            {' · '}Set up an authenticator app.
          </span>
          {!requiresMfaSetup && <button
            type="button"
            onClick={() => switchTab(navItems.find((i) => i.id === 'profile')!)}
            className="studio-btn min-h-[44px] sm:min-h-[36px] bg-accent px-3 py-1 font-bold text-white"
          >
            Enroll MFA Now
          </button>}
        </div>
      )}

      {/* Desktop Sidebar + Lazy Workspace Content */}
      <div
        className={`grid grid-cols-1 gap-5 ${
          requiresMfaSetup ? '' : sidebarOpen ? 'lg:grid-cols-[232px_minmax(0,1fr)]' : 'lg:grid-cols-[70px_minmax(0,1fr)]'
        }`}
      >
        {!requiresMfaSetup && <aside className="studio-card hidden self-start border border-line bg-surface p-2.5 shadow-xs lg:block">
          <div className="mb-2 flex items-center justify-between px-2">
            {sidebarOpen && (
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-muted">
                WORKSPACE NAV
              </span>
            )}
            <button
              type="button"
              onClick={() => setSidebarOpen((p) => !p)}
              aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
              className="rounded-lg p-1.5 text-muted hover:bg-bg hover:text-ink"
            >
              {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
            </button>
          </div>
          <nav className="flex flex-col gap-1" aria-label="Dashboard sections">
            {allowedNav.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item)}
                  title={item.label}
                  className={`studio-btn flex items-center gap-2.5 px-3 py-2 text-left text-xs font-bold transition ${
                    active ? 'bg-accent text-white shadow-xs' : 'text-ink hover:bg-bg hover:text-accent-text'
                  }`}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  <span className={sidebarOpen ? 'inline' : 'hidden'}>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>}

        <div className="min-w-0">
          <Suspense fallback={<SkeletonGrid count={3} />}>
            {activeTab === 'overview' && (user.role === 'admin' || user.role === 'hod') && (
              <AdminOverview user={user} />
            )}
            {activeTab === 'content' && user.role === 'admin' && (
              <AdminStudio entries={entries} onRefresh={onRefreshContent} onError={setError} />
            )}
            {activeTab === 'users' && user.role === 'admin' && (
              <AdminUsers currentUser={user} onError={setError} />
            )}
            {activeTab === 'security' && user.role === 'admin' && <SecurityCenter user={user} />}
            {activeTab === 'governance' && (user.role === 'admin' || user.role === 'hod') && (
              <AcademicGovernancePanel user={user} />
            )}
            {activeTab === 'integrations' && user.role === 'admin' && <IntegrationsManager />}
            {activeTab === 'integrations' && user.role !== 'admin' && (
              <StatusAlert kind="error" message="Forbidden: Administrator access required for API Key Integrations." />
            )}
            {activeTab === 'profile' && (
              <ProfileWorkspace user={user} onUserUpdated={(updated) => {
                setActiveTab('profile');
                onUserUpdated(updated);
              }} />
            )}
            {activeTab === 'academics' && <AcademicModule user={user} />}
            {activeTab === 'events' && <EventsAndCommsPanel user={user} entries={entries} />}
          </Suspense>
        </div>
      </div>

      {/* Mobile Dashboard Navigation Drawer */}
      {!requiresMfaSetup && moreDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="All workspace modules"
          className="fixed inset-x-3 bottom-16 z-50 max-h-[65vh] overflow-y-auto rounded-2xl border border-line bg-surface p-4 shadow-2xl lg:hidden"
        >
          <div className="mb-3 flex items-center justify-between border-b border-line pb-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-ink">
              {user.role.toUpperCase()} Modules
            </span>
            <button
              type="button"
              onClick={() => setMoreDrawerOpen(false)}
              aria-label="Close workspace navigation"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-line bg-bg text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {allowedNav.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item)}
                  className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3 text-left text-xs font-bold ${
                    active ? 'border-accent bg-accent text-white' : 'border-line bg-bg text-ink hover:border-accent-text'
                  }`}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Mobile Dashboard Role-Aware Fixed Bottom Nav Bar (<= 5 destinations) */}
      {!requiresMfaSetup && <nav
        aria-label="Dashboard mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 px-1.5 py-1 backdrop-blur-md shadow-lg lg:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 gap-1">
          {mobileBottomItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item)}
                className={`flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-[11px] font-semibold transition ${
                  active ? 'bg-accent/12 text-accent-text' : 'text-muted hover:text-ink'
                }`}
              >
                <item.icon className="h-4 w-4" />
                <span className="truncate">{item.shortLabel}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreDrawerOpen((o) => !o)}
            aria-expanded={moreDrawerOpen}
            className={`col-start-5 flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-[11px] font-semibold transition ${
              moreDrawerOpen ? 'bg-accent text-white' : 'text-muted hover:text-ink'
            }`}
          >
            <LayoutGrid className="h-4 w-4" />
            <span>More</span>
          </button>
        </div>
      </nav>}
    </div>
  );
}
