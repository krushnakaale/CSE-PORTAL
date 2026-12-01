import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUp, ExternalLink, Globe, MoreVertical, X } from 'lucide-react';
import { User } from '../../types';
import { useTheme } from '../../themes/ThemeContext';
import { sectionPath } from '../../routes/sections';
import { ModalDialog } from '../ui/UiPrimitives';

const DEPARTMENT_LINKS = [
  'About',
  'HOD Desk',
  'Faculty',
  'Infrastructure',
  'Achievements',
  'Contact',
];

const ACADEMICS_LINKS = [
  'Academics',
  'Research',
  'Projects',
  'Placements',
  'Events',
  'Gallery',
];

const RESOURCE_LINKS = ['Notices', 'Downloads'];

const DEVELOPER_LINKS = [
  { label: 'GitHub', href: 'https://github.com/krushnakaale' },
  { label: 'Portfolio', href: 'https://krushnakaale.vercel.app' },
  { label: 'LinkedIn', href: 'https://www.linkedin.com/in/krushnakaale/' },
  { label: 'Instagram', href: 'https://www.instagram.com/krushnakaale/' },
];

export function Footer({ user }: { user: User | null }) {
  const { theme } = useTheme();
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [policyModal, setPolicyModal] = useState<'privacy' | 'terms' | null>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const year = new Date().getFullYear();

  const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  useEffect(() => {
    if (!overflowOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOverflowOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOverflowOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [overflowOpen]);

  return (
    <footer className="border-t border-line bg-surface">
      {/* =====================================================================
       * MOBILE-ONLY ULTRA-THIN OPTION C FOOTER (< 768px)
       * =================================================================== */}
      <div
        ref={menuContainerRef}
        className="relative flex min-h-[54px] items-center justify-between gap-2 px-3 py-1.5 md:hidden"
      >
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[11px] font-medium text-muted">
            &copy; {year} Dept. of CSE · CSE-PORTAL
          </p>
          <p className="mt-0.5 truncate text-[11px] text-ink">
            Developed by{' '}
            <a
              href="https://krushnakaale.vercel.app"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-accent-text underline-offset-2 hover:underline"
            >
              Krushna Kale
            </a>
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <a
            href="https://github.com/krushnakaale"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Developer GitHub"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-ink transition hover:bg-bg hover:text-accent-text"
          >
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] fill-current" aria-hidden="true">
              <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.11.78-.25.78-.55v-1.95c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11.03 11.03 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.07.78 2.15v3.19c0 .31.21.67.79.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
            </svg>
          </a>

          <button
            type="button"
            aria-label="Footer overflow links and policies"
            aria-expanded={overflowOpen}
            aria-haspopup="menu"
            onClick={() => setOverflowOpen((prev) => !prev)}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-ink transition hover:bg-bg hover:text-accent-text"
          >
            {overflowOpen ? <X className="h-[18px] w-[18px]" /> : <MoreVertical className="h-[18px] w-[18px]" />}
          </button>
        </div>

        {overflowOpen && (
          <div
            role="menu"
            aria-label="Footer quick links and developer resources"
            className="fixed inset-x-3 bottom-16 z-50 max-h-[70vh] overflow-y-auto rounded-2xl border border-line bg-surface p-4 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between border-b border-line pb-2.5">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-ink">CSE-PORTAL Directory</p>
                <p className="text-[11px] text-muted">
                  Dept. of CSE · Theme: {theme}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOverflowOpen(false)}
                aria-label="Close footer menu"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-line bg-bg text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-widest text-muted">
                  Developer Links
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <a
                    href="https://krushnakaale.vercel.app"
                    target="_blank"
                    rel="noopener noreferrer"
                    role="menuitem"
                    className="flex min-h-[44px] items-center justify-between rounded-lg border border-line bg-bg px-3 font-semibold text-ink hover:border-accent-text"
                  >
                    <span>Portfolio</span>
                    <ExternalLink className="h-3.5 w-3.5 text-accent-text" />
                  </a>
                  <a
                    href="https://github.com/krushnakaale"
                    target="_blank"
                    rel="noopener noreferrer"
                    role="menuitem"
                    className="flex min-h-[44px] items-center justify-between rounded-lg border border-line bg-bg px-3 font-semibold text-ink hover:border-accent-text"
                  >
                    <span>GitHub</span>
                    <ExternalLink className="h-3.5 w-3.5 text-accent-text" />
                  </a>
                  <a
                    href="https://www.linkedin.com/in/krushnakaale"
                    target="_blank"
                    rel="noopener noreferrer"
                    role="menuitem"
                    className="flex min-h-[44px] items-center justify-between rounded-lg border border-line bg-bg px-3 font-semibold text-ink hover:border-accent-text"
                  >
                    <span>LinkedIn</span>
                    <ExternalLink className="h-3.5 w-3.5 text-accent-text" />
                  </a>
                  <a
                    href="https://www.instagram.com/krushnakaale/"
                    target="_blank"
                    rel="noopener noreferrer"
                    role="menuitem"
                    className="flex min-h-[44px] items-center justify-between rounded-lg border border-line bg-bg px-3 font-semibold text-ink hover:border-accent-text"
                  >
                    <span>Social Profile</span>
                    <ExternalLink className="h-3.5 w-3.5 text-accent-text" />
                  </a>
                </div>
              </div>

              <div>
                <span className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-widest text-muted">
                  Quick Links &amp; Department
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { label: 'Department Home', to: '/' },
                    { label: user ? `Workspace (${user.role})` : 'Member Sign In', to: user ? '/portal' : '/login' },
                    ...DEPARTMENT_LINKS.map((item) => ({ label: item, to: sectionPath(item) })),
                  ].map((item) => (
                    <Link
                      key={item.to + item.label}
                      to={item.to}
                      role="menuitem"
                      onClick={() => setOverflowOpen(false)}
                      className="flex min-h-[44px] items-center rounded-lg border border-line bg-bg px-3 font-medium text-ink hover:border-accent-text hover:text-accent-text"
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-widest text-muted">
                  Academic Resources
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {[...ACADEMICS_LINKS, ...RESOURCE_LINKS].map((item) => (
                    <Link
                      key={item}
                      to={sectionPath(item)}
                      role="menuitem"
                      onClick={() => setOverflowOpen(false)}
                      className="flex min-h-[44px] items-center rounded-lg border border-line bg-bg px-3 font-medium text-ink hover:border-accent-text hover:text-accent-text"
                    >
                      {item}
                    </Link>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-widest text-muted">
                  Contact, Support &amp; Legal
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <Link
                    to="/contact"
                    role="menuitem"
                    onClick={() => setOverflowOpen(false)}
                    className="flex min-h-[44px] items-center rounded-lg border border-line bg-bg px-3 font-semibold text-ink hover:border-accent-text"
                  >
                    Contact &amp; Support
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOverflowOpen(false);
                      setPolicyModal('privacy');
                    }}
                    className="flex min-h-[44px] items-center rounded-lg border border-line bg-bg px-3 text-left font-semibold text-ink hover:border-accent-text"
                  >
                    Privacy Policy
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOverflowOpen(false);
                      setPolicyModal('terms');
                    }}
                    className="flex min-h-[44px] items-center rounded-lg border border-line bg-bg px-3 text-left font-semibold text-ink hover:border-accent-text"
                  >
                    Terms &amp; Conditions
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOverflowOpen(false);
                      scrollToTop();
                    }}
                    className="flex min-h-[44px] items-center justify-between rounded-lg border border-line bg-bg px-3 font-semibold text-ink hover:border-accent-text"
                  >
                    <span>Back to top</span>
                    <ArrowUp className="h-3.5 w-3.5 text-accent-text" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* =====================================================================
       * EXISTING DESKTOP & TABLET FOOTER (>= 768px) — PRESERVED EXACTLY
       * =================================================================== */}
      <div className="hidden md:block">
        <div className="mx-auto max-w-[1440px] px-4 pb-7 pt-10 sm:px-8 lg:px-14 lg:pt-14">
          <div className="grid grid-cols-1 gap-8 border-b border-line pb-9 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1.15fr]">
            <div>
              <Link className="inline-flex items-center gap-2.5 text-xl tracking-tight text-ink" to="/">
                <span
                  className="h-3.5 w-3.5 shrink-0 rotate-45 rounded-[4px] border-[3px] border-accent-text"
                  aria-hidden="true"
                />
                <span className="inline-flex items-baseline gap-1.5">
                  <strong className="font-black">CSE</strong>
                  <span className="text-sm font-medium tracking-wider text-muted">/ PORTAL</span>
                </span>
              </Link>
              <p className="mt-3 mb-2 text-sm font-bold tracking-wide text-accent-text">
                Learn. Innovate. Lead.
              </p>
              <p className="mb-4 max-w-xs text-sm leading-relaxed text-muted">
                Official departmental website and academic workspace connecting
                students, faculty, and leadership in Computer Science &amp; Engineering.
              </p>
              <div className="inline-flex items-center gap-2 rounded-full border border-line bg-bg px-3 py-1.5 text-xs font-semibold text-muted">
                <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
                <span>Theme: {theme}</span>
              </div>
            </div>

            <div>
              <h3 className="mb-3.5 text-xs font-bold uppercase tracking-widest text-ink">
                Department
              </h3>
              <ul className="flex flex-col gap-2.5 text-sm">
                {DEPARTMENT_LINKS.map((item) => (
                  <li key={item}>
                    <Link
                      to={sectionPath(item)}
                      className="inline-block font-medium text-muted transition-all hover:translate-x-1 hover:text-accent-text"
                    >
                      {item}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="mb-3.5 text-xs font-bold uppercase tracking-widest text-ink">
                Academics &amp; Campus
              </h3>
              <ul className="flex flex-col gap-2.5 text-sm">
                {ACADEMICS_LINKS.map((item) => (
                  <li key={item}>
                    <Link
                      to={sectionPath(item)}
                      className="inline-block font-medium text-muted transition-all hover:translate-x-1 hover:text-accent-text"
                    >
                      {item}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="mb-3.5 text-xs font-bold uppercase tracking-widest text-ink">
                Resources &amp; Portal
              </h3>
              <ul className="flex flex-col gap-2.5 text-sm">
                {RESOURCE_LINKS.map((item) => (
                  <li key={item}>
                    <Link
                      to={sectionPath(item)}
                      className="inline-block font-medium text-muted transition-all hover:translate-x-1 hover:text-accent-text"
                    >
                      {item}
                    </Link>
                  </li>
                ))}
                <li>
                  <Link
                    to={user ? '/portal' : '/login'}
                    className="inline-block font-medium text-muted transition-all hover:translate-x-1 hover:text-accent-text"
                  >
                    {user ? `Workspace (${user.role})` : 'Member Sign In'}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/"
                    className="inline-block font-medium text-muted transition-all hover:translate-x-1 hover:text-accent-text"
                  >
                    Department Home
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="mb-3.5 text-xs font-bold uppercase tracking-widest text-ink">
                Developer
              </h3>
              <p className="mb-1 text-[15px] font-bold text-ink">Krushna Kale</p>
              <p className="mb-3.5 text-xs leading-relaxed text-muted">
                Project Creator · Python &amp; Web Developer
              </p>
              <div className="flex flex-wrap gap-2">
                {DEVELOPER_LINKS.map((link) => (
                  <a
                    key={link.label}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-bg px-3 py-1.5 text-xs font-semibold text-ink transition-all hover:-translate-y-0.5 hover:border-accent-text hover:bg-accent/10 hover:text-accent-text"
                  >
                    <Globe className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
                    <span>{link.label}</span>
                  </a>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-5 text-xs text-muted">
            <div className="flex flex-wrap items-center gap-2.5">
              <span>&copy; {year} Department of Computer Science &amp; Engineering</span>
              <span aria-hidden="true">·</span>
              <span>CSE-PORTAL · Academic Workspace</span>
            </div>
            <button
              type="button"
              onClick={scrollToTop}
              aria-label="Back to top"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg px-3.5 py-2 text-xs font-semibold text-ink transition hover:border-accent-text hover:text-accent-text"
            >
              Back to top <ArrowUp className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Policy Modal triggered from Mobile Footer Menu */}
      <ModalDialog
        open={policyModal !== null}
        title={policyModal === 'privacy' ? 'Privacy Policy' : 'Terms & Conditions'}
        onClose={() => setPolicyModal(null)}
        maxWidth="max-w-lg"
      >
        {policyModal === 'privacy' ? (
          <div className="space-y-3 text-xs leading-relaxed text-muted">
            <p>
              <strong className="text-ink">Institutional Data Collection:</strong> CSE-PORTAL processes academic enrollment identifiers, session tokens, attendance records, and verification codes strictly for departmental educational workflows.
            </p>
            <p>
              <strong className="text-ink">Cookies &amp; Device Security:</strong> Authentication and trusted-device tokens use HTTP-only cookies and hashed server storage. Credentials and recovery keys are never exposed in client storage.
            </p>
            <Link
              to="/contact"
              onClick={() => setPolicyModal(null)}
              className="inline-flex min-h-[44px] items-center font-bold text-accent-text hover:underline"
            >
              Contact Department Office for Data Inquiries →
            </Link>
          </div>
        ) : (
          <div className="space-y-3 text-xs leading-relaxed text-muted">
            <p>
              <strong className="text-ink">Authorized Use:</strong> Access to Faculty, HOD, Student, and Administrative modules is restricted to verified members of the Department of Computer Science &amp; Engineering.
            </p>
            <p>
              <strong className="text-ink">Academic Integrity:</strong> Attendance logs, examination marks, and timetable records displayed here are governed by institutional academic policy.
            </p>
            <Link
              to="/contact"
              onClick={() => setPolicyModal(null)}
              className="inline-flex min-h-[44px] items-center font-bold text-accent-text hover:underline"
            >
              Report a Portal Support Issue →
            </Link>
          </div>
        )}
      </ModalDialog>
    </footer>
  );
}
