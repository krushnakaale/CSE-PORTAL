import React, { Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import './style.css';
import { api, ApiRequestError } from './services/api';
import { Entry, User } from './types';
import { ThemeProvider } from './themes/ThemeContext';
import { findSectionByPath, resolveLegacyHashToPath } from './routes/sections';
import { PublicLayout } from './layouts/PublicLayout';
import { SkeletonGrid } from './components/ui/UiPrimitives';

const HomePage = lazy(() =>
  import('./pages/public/HomePage').then((m) => ({ default: m.HomePage }))
);
const AboutPage = lazy(() =>
  import('./pages/public/DepartmentPages').then((m) => ({ default: m.AboutPage }))
);
const HodDeskPage = lazy(() =>
  import('./pages/public/DepartmentPages').then((m) => ({ default: m.HodDeskPage }))
);
const FacultyPage = lazy(() =>
  import('./pages/public/DepartmentPages').then((m) => ({ default: m.FacultyPage }))
);
const ContactPage = lazy(() =>
  import('./pages/public/DepartmentPages').then((m) => ({ default: m.ContactPage }))
);
const AcademicsPage = lazy(() =>
  import('./pages/public/AcademicPages').then((m) => ({ default: m.AcademicsPage }))
);
const ResearchPage = lazy(() =>
  import('./pages/public/AcademicPages').then((m) => ({ default: m.ResearchPage }))
);
const ProjectsPage = lazy(() =>
  import('./pages/public/AcademicPages').then((m) => ({ default: m.ProjectsPage }))
);
const ProjectDetailPage = lazy(() =>
  import('./pages/public/AcademicPages').then((m) => ({ default: m.ProjectDetailPage }))
);
const DownloadsPage = lazy(() =>
  import('./pages/public/AcademicPages').then((m) => ({ default: m.DownloadsPage }))
);
const InfrastructurePage = lazy(() =>
  import('./pages/public/CampusPages').then((m) => ({ default: m.InfrastructurePage }))
);
const AchievementsPage = lazy(() =>
  import('./pages/public/CampusPages').then((m) => ({ default: m.AchievementsPage }))
);
const EventsPage = lazy(() =>
  import('./pages/public/CampusPages').then((m) => ({ default: m.EventsPage }))
);
const GalleryPage = lazy(() =>
  import('./pages/public/CampusPages').then((m) => ({ default: m.GalleryPage }))
);
const PlacementsPage = lazy(() =>
  import('./pages/public/CampusPages').then((m) => ({ default: m.PlacementsPage }))
);
const NoticesPage = lazy(() =>
  import('./pages/public/CampusPages').then((m) => ({ default: m.NoticesPage }))
);
const AuthWorkspace = lazy(() =>
  import('./pages/auth/AuthWorkspace').then((m) => ({ default: m.AuthWorkspace }))
);
const PortalDashboard = lazy(() =>
  import('./pages/dashboard/PortalDashboard').then((m) => ({ default: m.PortalDashboard }))
);

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 25_000, retry: 1 } },
});

function RouteController({
  user,
  onUserChange,
}: {
  user: User | null;
  onUserChange: (u: User | null) => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();

  // Transition key changes per route (keeping nested /portal subviews smooth without shell remount)
  const routeStageKey = location.pathname.startsWith('/portal') ? '/portal' : location.pathname;

  // Redirect legacy #Section hash links seamlessly or scroll to same-page anchors cleanly
  useEffect(() => {
    if (location.hash) {
      const resolved = resolveLegacyHashToPath(location.hash);
      if (resolved) {
        navigate(resolved, { replace: true });
        return;
      }
      const target = document.getElementById(location.hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname, location.hash, navigate]);

  // Dynamic Document Title, Meta Description & Robots noindex on private dashboards
  useEffect(() => {
    const isPrivate =
      location.pathname.startsWith('/portal') ||
      location.pathname.startsWith('/login') ||
      location.pathname.startsWith('/auth');
    const sec = findSectionByPath(location.pathname);

    if (location.pathname === '/') {
      document.title = 'CSE Department Portal — Learn. Innovate. Lead.';
    } else if (location.pathname === '/login' || location.pathname.startsWith('/auth')) {
      document.title = 'Sign In · CSE Portal';
    } else if (location.pathname.startsWith('/portal')) {
      document.title = 'Workspace Dashboard · CSE Portal';
    } else if (sec) {
      document.title = `${sec.name} · CSE Department Portal`;
    } else {
      document.title = 'Page Not Found · CSE Portal';
    }

    let robotsMeta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.name = 'robots';
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.content = isPrivate ? 'noindex, nofollow' : 'index, follow';
  }, [location.pathname]);

  const isPortalRoute = location.pathname.startsWith('/portal');
  const requiresMfaSetup = isPortalRoute && Boolean(user?.mfa_enrollment_required);
  const isAdminPortal = user?.role === 'admin' && isPortalRoute && !requiresMfaSetup;
  const isAuthRoute = /^\/(?:auth|login|signup|forgot-password|reset-password)\/?$/.test(location.pathname);
  const shouldLoadEntries = !isAuthRoute && !requiresMfaSetup;
  const {
    data: entries = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<Entry[]>({
    queryKey: ['portal-entries', isAdminPortal ? user.username : null],
    queryFn: () => api<Entry[]>(isAdminPortal ? 'admin/content' : 'content'),
    enabled: shouldLoadEntries,
  });
  const accessError = error instanceof ApiRequestError && (error.status === 401 || error.status === 403);

  const handleLogout = async () => {
    await api('logout', 'POST');
    onUserChange(null);
    await queryClient.invalidateQueries({ queryKey: ['portal-entries'], refetchType: 'none' });
  };

  return (
    <PublicLayout user={user} entries={entries} formOnly={isAuthRoute}>
      {shouldLoadEntries && isError && !entries.length ? (
        <div
          role="alert"
          className="studio-card mx-auto my-8 max-w-xl border border-amber-500/40 bg-amber-500/10 p-6 text-sm text-ink"
        >
          <div className="font-bold text-amber-700 dark:text-amber-300">
            {accessError ? 'Content access unavailable' : 'Could not load portal content'}
          </div>
          <p className="mt-1.5 text-muted">
            {error instanceof Error
              ? error.message
              : 'Unable to reach /api/v1 backend service.'}{' '}
          </p>
          {!accessError && <button
            type="button"
            onClick={() => void refetch()}
            className="studio-btn mt-4 inline-flex min-h-[44px] items-center bg-accent px-4 py-2 text-xs font-bold text-white transition hover:brightness-90 sm:min-h-[36px]"
          >
            Retry Connection
          </button>}
        </div>
      ) : null}
      {!isPortalRoute && shouldLoadEntries && isLoading && !entries.length ? (
        <SkeletonGrid count={4} />
      ) : (
        <div key={routeStageKey} className="route-stage">
          <Suspense fallback={<SkeletonGrid count={4} />}>
            <Routes location={location}>
            <Route path="/" element={<HomePage entries={entries} user={user} />} />
            <Route path="/about" element={<AboutPage entries={entries} />} />
            <Route path="/hod-desk" element={<HodDeskPage entries={entries} />} />
            <Route path="/faculty" element={<FacultyPage entries={entries} />} />
            <Route path="/academics" element={<AcademicsPage entries={entries} />} />
            <Route path="/infrastructure" element={<InfrastructurePage entries={entries} />} />
            <Route path="/achievements" element={<AchievementsPage entries={entries} />} />
            <Route path="/events" element={<EventsPage entries={entries} />} />
            <Route path="/gallery" element={<GalleryPage entries={entries} />} />
            <Route path="/placements" element={<PlacementsPage entries={entries} />} />
            <Route path="/research" element={<ResearchPage entries={entries} />} />
            <Route path="/projects" element={<ProjectsPage entries={entries} />} />
            <Route path="/projects/:id" element={<ProjectDetailPage entries={entries} />} />
            <Route path="/notices" element={<NoticesPage entries={entries} />} />
            <Route path="/downloads" element={<DownloadsPage entries={entries} />} />
            <Route path="/contact" element={<ContactPage entries={entries} />} />
            <Route path="/auth" element={<AuthWorkspace onLogin={onUserChange} />} />
            <Route path="/login" element={<Navigate to="/auth?mode=login" replace />} />
            <Route path="/signup" element={<Navigate to="/auth?mode=activate" replace />} />
            <Route path="/forgot-password" element={<Navigate to="/auth?mode=forgot" replace />} />
            <Route
              path="/reset-password"
              element={
                <Navigate
                  to={`/auth${location.search ? `${location.search}&mode=reset` : '?mode=reset'}`}
                  replace
                />
              }
            />
            <Route
              path="/portal/*"
              element={
                <PortalDashboard
                  user={user}
                  entries={entries}
                  onUserUpdated={onUserChange}
                  onLogout={handleLogout}
                  onRefreshContent={() => refetch()}
                />
              }
            />
            <Route
              path="*"
              element={
                <article className="studio-card mx-auto my-12 max-w-md border border-line bg-surface p-8 text-center shadow-sm">
                  <span className="font-mono text-xs font-bold text-accent-text">ERR // 404</span>
                  <h1 className="mt-2 mb-2 text-2xl font-bold text-ink">Page not found</h1>
                  <p className="mb-5 text-sm text-muted">
                    The requested department page could not be found.
                  </p>
                  <Link
                    to="/"
                    className="studio-btn inline-flex items-center bg-accent px-5 py-2.5 text-sm font-bold text-white"
                  >
                    Return home
                  </Link>
                </article>
              }
            />
            </Routes>
          </Suspense>
        </div>
      )}
    </PublicLayout>
  );
}

function App() {
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    api<{ authenticated: boolean; user: User | null }>('auth/session')
      .then((res) => {
        if (res.authenticated && res.user) setUser(res.user);
      })
      .catch(() => {});
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider user={user}>
        <BrowserRouter>
          <RouteController user={user} onUserChange={setUser} />
        </BrowserRouter>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
