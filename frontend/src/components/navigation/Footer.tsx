import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUp, Globe } from 'lucide-react';
import { User } from '../../types';
import { useTheme } from '../../themes/ThemeContext';
import { sectionPath } from '../../routes/sections';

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
  const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  return (
    <footer className="border-t border-line bg-surface">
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
            <span>&copy; {new Date().getFullYear()} Department of Computer Science &amp; Engineering</span>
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
    </footer>
  );
}
