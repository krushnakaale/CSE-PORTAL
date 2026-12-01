import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, BookOpen, ChevronDown, Home, LayoutGrid, LogIn, Menu, Search, UserCheck, X } from 'lucide-react';
import { APPEARANCE_MODES, AppearanceMode, THEMES, User } from '../../types';
import { useTheme } from '../../themes/ThemeContext';
import { ALL_PUBLIC_PATHS, sectionPath } from '../../routes/sections';

interface NavbarProps {
  user: User | null;
  onOpenSearch: () => void;
}

const PRIMARY_LINKS = ['Home', 'About', 'Academics', 'Faculty', 'Projects', 'Events', 'Notices'];

const EXPLORE_GROUPS = [
  {
    heading: 'Department',
    items: [
      { name: 'About', desc: 'Vision, mission & objectives' },
      { name: 'HOD Desk', desc: 'Leadership & priorities' },
      { name: 'Faculty', desc: 'Educators & expertise' },
      { name: 'Infrastructure', desc: 'Labs & learning spaces' },
      { name: 'Contact', desc: 'Office & communication' },
    ],
  },
  {
    heading: 'Academics & Research',
    items: [
      { name: 'Academics', desc: 'Curriculum & schedules' },
      { name: 'Research', desc: 'Areas & publications' },
      { name: 'Projects', desc: 'Student innovation' },
      { name: 'Placements', desc: 'Careers & recruitment' },
      { name: 'Downloads', desc: 'Forms & resources' },
    ],
  },
  {
    heading: 'Campus & Updates',
    items: [
      { name: 'Notices', desc: 'Official announcements' },
      { name: 'Events', desc: 'Workshops & seminars' },
      { name: 'Achievements', desc: 'Student & faculty honors' },
      { name: 'Gallery', desc: 'Campus life in focus' },
    ],
  },
];

export function Navbar({ user, onOpenSearch }: NavbarProps) {
  const [exploreOpen, setExploreOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const exploreRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const { theme, mode, setTheme, setMode } = useTheme();

  useEffect(() => {
    setExploreOpen(false);
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    function handlePointerDown(e: MouseEvent) {
      if (exploreRef.current && !exploreRef.current.contains(e.target as Node)) {
        setExploreOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setExploreOpen(false);
        setMobileOpen(false);
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const inPortal = location.pathname.startsWith('/portal');

  return (
    <>
    <header className="sticky top-0 z-40 border-b border-line bg-surface/90 backdrop-blur-md shadow-xs">
      {/* Top Institutional Utility Bar */}
      <div className="hidden border-b border-line bg-accent/5 text-xs text-muted sm:block">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-1 sm:px-8 lg:px-14">
          <span className="font-medium tracking-wide">
            Department of Computer Science &amp; Engineering · Learn. Innovate. Lead.
          </span>
          <div className="flex items-center gap-5 font-semibold">
            <Link to="/notices" className="transition-colors hover:text-accent-text">
              Notices
            </Link>
            <Link to="/downloads" className="transition-colors hover:text-accent-text">
              Downloads
            </Link>
            <Link to="/contact" className="transition-colors hover:text-accent-text">
              Contact
            </Link>
          </div>
        </div>
      </div>

      {/* Main Navbar */}
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 px-3 py-2 sm:gap-3 sm:px-6 sm:py-2.5 lg:px-8 xl:px-14">
        <Link
          className="inline-flex shrink-0 items-center gap-2 text-lg tracking-tight text-ink no-underline sm:gap-2.5 sm:text-xl"
          to="/"
          aria-label="CSE Portal Home"
        >
          <span
            className="h-3.5 w-3.5 shrink-0 rotate-45 rounded-[4px] border-[3px] border-accent-text"
            aria-hidden="true"
          />
          <span className="inline-flex items-baseline gap-1.5">
            <strong className="font-black">CSE</strong>
            <span className="hidden text-sm font-medium tracking-wider text-muted xl:inline">/ PORTAL</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-0.5 text-[13px] font-semibold lg:flex xl:gap-1 xl:text-sm" aria-label="Main navigation">
          {PRIMARY_LINKS.map((p) => {
            const target = sectionPath(p);
            const active = location.pathname === target;
            return (
              <Link
                key={p}
                to={target}
                aria-current={active ? 'page' : undefined}
                className={
                  active
                    ? 'whitespace-nowrap rounded-lg bg-accent/12 px-2 py-2 text-accent-text xl:px-2.5'
                    : 'whitespace-nowrap rounded-lg px-2 py-2 text-muted transition-colors hover:bg-accent/8 hover:text-ink xl:px-2.5'
                }
              >
                {p}
              </Link>
            );
          })}

          <div className="relative" ref={exploreRef}>
            <button
              type="button"
              aria-expanded={exploreOpen}
              aria-haspopup="true"
              onClick={() => setExploreOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-2 font-semibold transition-colors xl:px-2.5 ${
                exploreOpen
                  ? 'bg-accent/10 text-ink'
                  : 'text-muted hover:bg-accent/8 hover:text-ink'
              }`}
            >
              Explore
              <ChevronDown
                className={`h-4 w-4 transition-transform duration-150 ${exploreOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            {exploreOpen && (
              <div
                role="region"
                aria-label="All department sections"
                className="absolute left-1/2 top-[calc(100%+10px)] z-50 grid w-[min(720px,90vw)] -translate-x-1/2 grid-cols-3 gap-5 rounded-2xl border border-line bg-surface p-5 shadow-2xl"
              >
                {EXPLORE_GROUPS.map((group) => (
                  <div key={group.heading}>
                    <small className="mb-2.5 block px-2 font-mono text-[11px] font-bold uppercase tracking-widest text-muted">
                      {group.heading}
                    </small>
                    <div className="flex flex-col gap-1">
                      {group.items.map((item) => {
                        const target = sectionPath(item.name);
                        const active = location.pathname === target;
                        return (
                          <Link
                            key={item.name}
                            to={target}
                            onClick={() => setExploreOpen(false)}
                            className={`flex flex-col rounded-xl px-2.5 py-2 transition-colors ${
                              active ? 'bg-accent/12' : 'hover:bg-accent/8'
                            }`}
                          >
                            <span
                              className={`text-sm font-semibold ${
                                active ? 'text-accent-text' : 'text-ink'
                              }`}
                            >
                              {item.name}
                            </span>
                            <span className="text-xs text-muted">{item.desc}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Open global search (Ctrl+K)"
            title="Search portal (Ctrl+K)"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-lg border border-line bg-bg px-2.5 text-xs font-semibold text-muted transition hover:border-accent-text hover:text-ink"
          >
            <Search className="h-4 w-4" />
            <span className="hidden 2xl:inline">Search</span>
            <kbd className="hidden rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px] 2xl:inline">
              Ctrl K
            </kbd>
          </button>

          <div className="hidden items-center gap-1.5 lg:flex">
            <select
              aria-label="Color theme"
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              className="max-w-[125px] rounded-lg bg-bg px-2 py-1.5 text-xs font-semibold"
            >
              {THEMES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              aria-label="Appearance mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as AppearanceMode)}
              className="rounded-lg bg-bg px-2 py-1.5 text-xs font-semibold"
            >
              {APPEARANCE_MODES.map((m) => (
                <option key={m} value={m}>
                  {m.charAt(0).toUpperCase() + m.slice(1)}
                </option>
              ))}
            </select>
          </div>

          <Link
            to={user ? '/portal' : '/login'}
            aria-current={
              user
                ? location.pathname.startsWith('/portal')
                  ? 'page'
                  : undefined
                : location.pathname === '/login'
                ? 'page'
                : undefined
            }
            className="studio-btn inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap bg-accent px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:brightness-90 sm:gap-2 sm:px-4"
          >
            {user ? (
              <>
                <span
                  className="h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-white/30"
                  aria-hidden="true"
                />
                Portal · {user.role.toUpperCase()}
              </>
            ) : (
              'Sign in'
            )}
          </Link>

          <button
            type="button"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-line bg-bg text-ink lg:hidden"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div
          id="mobile-nav-drawer"
          className="max-h-[75vh] overflow-y-auto border-t border-line bg-surface px-4 pb-5 pt-4 sm:px-8 lg:hidden"
        >
          <div className="mb-4 grid grid-cols-2 gap-1.5">
            {ALL_PUBLIC_PATHS.map((p) => {
              const active = location.pathname === p.path;
              return (
                <Link
                  key={p.name}
                  to={p.path}
                  onClick={() => setMobileOpen(false)}
                  className={`flex min-h-[44px] items-center rounded-lg px-3 py-2 text-sm font-semibold ${
                    active
                      ? 'bg-accent/12 text-accent-text'
                      : 'text-muted hover:bg-accent/8 hover:text-ink'
                  }`}
                >
                  {p.name}
                </Link>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-3 border-t border-line pt-3">
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
              Theme
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
                className="min-h-[44px] w-full text-xs"
              >
                {THEMES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
              Appearance
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as AppearanceMode)}
                className="min-h-[44px] w-full text-xs"
              >
                {APPEARANCE_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m.charAt(0).toUpperCase() + m.slice(1)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
    </header>

    {/* Compact Public Mobile Bottom Bar (<= 5 items + More Drawer) */}
    {!inPortal && (
      <nav
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 px-1.5 py-1 backdrop-blur-md shadow-lg lg:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 gap-1">
          {[
            { label: 'Home', to: '/', icon: Home, match: (p: string) => p === '/' },
            { label: 'Academics', to: '/academics', icon: BookOpen, match: (p: string) => p === '/academics' },
            { label: 'Notices', to: '/notices', icon: Bell, match: (p: string) => p === '/notices' },
            {
              label: user ? 'Portal' : 'Sign in',
              to: user ? '/portal' : '/login',
              icon: user ? UserCheck : LogIn,
              match: (p: string) => p === '/login' || p === '/auth' || p.startsWith('/portal'),
            },
          ].map((item) => {
            const active = item.match(location.pathname);
            return (
              <Link
                key={item.label}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-[11px] font-semibold transition ${
                  active ? 'bg-accent/12 text-accent-text' : 'text-muted hover:text-ink'
                }`}
              >
                <item.icon className="h-4 w-4" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setMobileOpen((prev) => !prev);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-expanded={mobileOpen}
            className={`flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-[11px] font-semibold transition ${
              mobileOpen ? 'bg-accent text-white' : 'text-muted hover:text-ink'
            }`}
          >
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            <span>More</span>
          </button>
        </div>
      </nav>
    )}
    </>
  );
}
