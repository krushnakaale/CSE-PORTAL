import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  FileEdit,
  KeyRound,
  LogOut,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  UserCog,
  Users,
} from 'lucide-react';
import { api } from '../../services/api';
import { Entry, NotificationItem, User } from '../../types';
import { Badge, StatusAlert } from '../../components/ui/UiPrimitives';
import { AdminOverview } from './AdminOverview';
import { AdminStudio } from './AdminStudio';
import { AdminUsers } from './AdminUsers';
import { AcademicModule } from './AcademicModule';
import { EventsAndCommsPanel } from './EventsAndCommsPanel';
import { ThemeStudio } from './ThemeStudio';
import { ProfileWorkspace } from './ProfileWorkspace';
import { IntegrationsManager } from './IntegrationsManager';

type WorkspaceTab =
  | 'overview'
  | 'academics'
  | 'events'
  | 'profile'
  | 'content'
  | 'users'
  | 'themes'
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
  const [error, setError] = useState('');

  const defaultTab: WorkspaceTab =
    user?.role === 'admin' || user?.role === 'hod' ? 'overview' : 'academics';

  const tabFromPath = (): WorkspaceTab | null => {
    if (location.pathname === '/portal/profile') return 'profile';
    if (location.pathname === '/portal/settings/integrations') return 'integrations';
    if (location.pathname === '/portal/settings/themes') return 'themes';
    return null;
  };

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() => tabFromPath() ?? defaultTab);

  useEffect(() => {
    const resolved = tabFromPath();
    if (resolved) setActiveTab(resolved);
  }, [location.pathname]);

  const { data: notifications = [] } = useQuery<NotificationItem[]>({
    queryKey: ['notifications-bell', user?.username],
    queryFn: () => api<NotificationItem[]>('notifications'),
    enabled: Boolean(user),
  });

  if (!user) {
    return (
      <section className="studio-card mx-auto my-12 max-w-md border border-line bg-surface p-8 text-center shadow-sm">
        <h1 className="mb-2 text-2xl font-bold text-ink">Private Workspace</h1>
        <p className="mb-5 text-sm text-muted">
          Sign in with your department credentials to access role-based academic tools, your profile, and settings.
        </p>
        <Link
          to="/login"
          className="studio-btn inline-flex items-center bg-accent px-5 py-2.5 text-sm font-bold text-white transition hover:brightness-90"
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
    path: string;
    icon: React.ComponentType<{ className?: string }>;
    roles: string[];
  }> = [
    { id: 'overview', label: 'Analytics Overview', path: '/portal', icon: BarChart3, roles: ['admin', 'hod'] },
    { id: 'academics', label: 'Academic Suite', path: '/portal', icon: BookOpen, roles: ['admin', 'hod', 'faculty', 'student'] },
    { id: 'events', label: 'Events, Enquiries & Alerts', path: '/portal', icon: CalendarClock, roles: ['admin', 'hod', 'faculty', 'student'] },
    { id: 'profile', label: 'My Profile & Account', path: '/portal/profile', icon: UserCog, roles: ['admin', 'hod', 'faculty', 'student'] },
    { id: 'content', label: `Content Studio (${entries.length})`, path: '/portal', icon: FileEdit, roles: ['admin'] },
    { id: 'users', label: 'Users & Roles', path: '/portal', icon: Users, roles: ['admin'] },
    { id: 'themes', label: 'Theme Studio', path: '/portal/settings/themes', icon: Palette, roles: ['admin'] },
    { id: 'integrations', label: 'Settings → API Keys', path: '/portal/settings/integrations', icon: KeyRound, roles: ['admin'] },
  ];

  const allowedNav = navItems.filter((item) => item.roles.includes(user.role));

  const switchTab = (item: (typeof navItems)[number]) => {
    setActiveTab(item.id);
    if (location.pathname !== item.path) {
      navigate(item.path);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
        <div>
          <div className="mb-1.5 flex items-center gap-2.5">
            <Badge variant="solid">{user.role.toUpperCase()}</Badge>
            <small className="font-mono text-[11px] font-bold uppercase tracking-widest text-muted">
              PRIVATE SAAS WORKSPACE
            </small>
          </div>
          <h1 className="text-3xl font-extrabold capitalize tracking-tight text-ink sm:text-4xl">
            {user.role} dashboard
          </h1>
          <p className="mt-1 text-sm text-muted">
            Signed in as <strong className="text-ink">{user.full_name || user.username}</strong>{' '}
            {user.semester ? `· ${user.semester}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => switchTab(navItems.find((i) => i.id === 'events')!)}
            className="studio-btn inline-flex items-center gap-1.5 border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:border-accent-text"
          >
            <Bell className="h-4 w-4 text-accent-text" />
            Alerts
            {unreadCount > 0 && (
              <span className="rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => switchTab(navItems.find((i) => i.id === 'profile')!)}
            className="studio-btn inline-flex items-center gap-1.5 border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:border-accent-text"
          >
            <Settings className="h-4 w-4" /> Profile &amp; Security
          </button>
          <button
            type="button"
            onClick={async () => {
              await onLogout();
              navigate('/', { replace: true });
            }}
            className="studio-btn inline-flex items-center gap-1.5 border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink hover:border-red-500/40 hover:text-red-600"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </div>

      <StatusAlert kind="error" message={error} onClose={() => setError('')} />

      {/* Sidebar + Main Area */}
      <div
        className={`grid grid-cols-1 gap-6 ${
          sidebarOpen ? 'lg:grid-cols-[248px_minmax(0,1fr)]' : 'lg:grid-cols-[72px_minmax(0,1fr)]'
        }`}
      >
        <aside className="studio-card self-start border border-line bg-surface p-3 shadow-xs">
          <div className="mb-2 hidden items-center justify-between px-2 lg:flex">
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
          <nav className="flex flex-wrap gap-1.5 lg:flex-col" aria-label="Dashboard sections">
            {allowedNav.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item)}
                  title={item.label}
                  className={`studio-btn flex items-center gap-2.5 px-3 py-2.5 text-left text-xs font-bold transition ${
                    active
                      ? 'bg-accent text-white shadow-xs'
                      : 'text-ink hover:bg-bg hover:text-accent-text'
                  }`}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  <span className={sidebarOpen ? 'inline' : 'lg:hidden'}>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="min-w-0">
          {activeTab === 'overview' && (user.role === 'admin' || user.role === 'hod') && (
            <AdminOverview user={user} />
          )}
          {activeTab === 'content' && user.role === 'admin' && (
            <AdminStudio
              entries={entries}
              onRefresh={onRefreshContent}
              onError={setError}
            />
          )}
          {activeTab === 'users' && user.role === 'admin' && (
            <AdminUsers currentUser={user} onError={setError} />
          )}
          {activeTab === 'themes' && user.role === 'admin' && <ThemeStudio />}
          {activeTab === 'integrations' && user.role === 'admin' && <IntegrationsManager />}
          {activeTab === 'integrations' && user.role !== 'admin' && (
            <StatusAlert kind="error" message="Forbidden: Administrator access required for API Key Integrations." />
          )}
          {activeTab === 'profile' && (
            <ProfileWorkspace user={user} onUserUpdated={onUserUpdated} />
          )}
          {activeTab === 'academics' && <AcademicModule user={user} />}
          {activeTab === 'events' && <EventsAndCommsPanel user={user} entries={entries} />}
        </div>
      </div>
    </div>
  );
}
