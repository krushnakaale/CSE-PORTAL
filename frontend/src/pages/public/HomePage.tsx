import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  Bell,
  BookOpen,
  Briefcase,
  Calendar,
  Cpu,
  Download,
  FileText,
  FlaskConical,
  FolderGit2,
  Mail,
  MoreHorizontal,
  Quote,
  Users,
} from 'lucide-react';
import { api } from '../../services/api';
import { DepartmentStats, Entry, User } from '../../types';
import { CompactTabs } from '../../components/ui/UiPrimitives';
import { CseHologram } from '../../components/home/CseHologram';
import { AnimatedStatNumber } from '../../components/home/AnimatedStatNumber';
import { parseAboutVisionMission } from '../../utils/contentParsers';

const DESKTOP_SHORTCUTS = [
  { label: 'Academics', to: '/academics', icon: BookOpen },
  { label: 'Faculty', to: '/faculty', icon: Users },
  { label: 'Projects', to: '/projects', icon: FolderGit2 },
  { label: 'Research', to: '/research', icon: FlaskConical },
  { label: 'Placements', to: '/placements', icon: Briefcase },
  { label: 'Downloads', to: '/downloads', icon: Download },
  { label: 'Notices', to: '/notices', icon: FileText },
  { label: 'Contact', to: '/contact', icon: Mail },
];

const PROJECT_THUMBS = [
  '/showcase/project-neuronav.svg',
  '/showcase/project-medvault.svg',
  '/showcase/project-devmentor.svg',
  '/showcase/project-energy.svg',
];

function formatCompactDate(iso?: string): string {
  if (!iso) return 'Published';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Published';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export function HomePage({ entries, user = null }: { entries: Entry[]; user?: User | null }) {
  const [updatesTab, setUpdatesTab] = useState<'notices' | 'events' | 'achievements'>('notices');
  const [overviewTab, setOverviewTab] = useState<'about' | 'vision' | 'mission' | 'hod'>('about');
  const [moreOpen, setMoreOpen] = useState(false);

  const { data: liveStats } = useQuery<DepartmentStats>({
    queryKey: ['public-department-stats'],
    queryFn: () => api<DepartmentStats>('public/department-stats'),
    staleTime: 60_000,
  });

  const publishedEntries = useMemo(() => entries.filter((e) => e.published), [entries]);
  const byCategory = useMemo(() => {
    const map: Record<string, Entry[]> = {};
    for (const item of publishedEntries) {
      (map[item.category] ||= []).push(item);
    }
    return map;
  }, [publishedEntries]);

  const notices = (byCategory.Notices || []).slice(0, 3);
  const events = (byCategory.Events || []).slice(0, 3);
  const achievements = (byCategory.Achievements || []).slice(0, 3);
  const projects = (byCategory.Projects || []).slice(0, 3);
  const researchCount = (byCategory.Research || []).length;
  const placementCount = (byCategory.Placements || []).length;

  const urgentNotice = useMemo(
    () =>
      (byCategory.Notices || []).find((n) =>
        /urgent|deadline|exam|important|schedule/i.test(`${n.title} ${n.body}`)
      ) || notices[0],
    [byCategory.Notices, notices]
  );

  const aboutRows = byCategory.About || [];
  const vmEntry = aboutRows.find((e) => {
    const parsed = parseAboutVisionMission(e.body);
    return Boolean(parsed.vision || parsed.mission);
  });
  const vm = vmEntry ? parseAboutVisionMission(vmEntry.body) : { vision: '', mission: '' };
  const aboutSummary =
    aboutRows.find((e) => e.id !== vmEntry?.id)?.body ||
    vmEntry?.body ||
    'TGPCET Computer Science & Engineering blends algorithmic rigor with AI systems, cloud engineering, and industry-aligned laboratories.';
  const hodEntry = (byCategory['HOD Desk'] || [])[0];

  // Genuine MongoDB counts (never hardcoded fallbacks)
  const statItems = [
    {
      label: 'Faculty',
      value: liveStats?.faculty_count ?? (byCategory.Faculty || []).length,
      icon: Users,
      to: '/faculty',
    },
    {
      label: 'Courses',
      value: liveStats?.courses_count ?? (byCategory.Academics || []).length,
      icon: BookOpen,
      to: '/academics',
    },
    {
      label: 'Labs',
      value: liveStats?.labs_count ?? (byCategory.Infrastructure || []).length,
      icon: Cpu,
      to: '/infrastructure',
    },
    {
      label: 'Projects',
      value: liveStats?.projects_count ?? (byCategory.Projects || []).length,
      icon: FolderGit2,
      to: '/projects',
    },
  ];

  const portalTarget = user ? '/portal' : '/auth?mode=login';
  const portalLabel = user ? `${String(user.role).toUpperCase()} Workspace` : 'Portal Workspace';

  const urgentNoticeId = urgentNotice?.id;
  const activeUpdates =
    updatesTab === 'notices' ? notices : updatesTab === 'events' ? events : achievements;
  const updatesViewAllPath =
    updatesTab === 'notices' ? '/notices' : updatesTab === 'events' ? '/events' : '/achievements';
  const overviewReadMorePath = overviewTab === 'hod' ? '/hod-desk' : '/about';

  return (
    <div className="flex flex-col gap-2 sm:gap-3.5">
      {/* 1. COMPACT HERO + INTEGRATED CSE HOLOGRAM */}
      <section
        data-home-hero="true"
        aria-label="Department identity"
        className="hero-stage studio-card relative border border-line bg-surface px-3 py-2.5 shadow-xs sm:px-6 sm:py-4"
      >
        <div className="flex items-center justify-between gap-2.5 sm:gap-6">
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-accent-text sm:text-xs">
                  TGPCET · Department of CSE
                </p>
                <h1 className="mt-0.5 text-[clamp(1.38rem,3.2vw,2.15rem)] font-black leading-[1.12] tracking-tight text-ink">
                  Computer Science &amp; Engineering
                </h1>
                <p className="mt-0.5 line-clamp-1 text-xs font-medium text-muted sm:line-clamp-none sm:text-sm">
                  <strong className="text-ink">Learn. Innovate. Lead.</strong>{' '}
                  <span className="hidden sm:inline">— Autonomous computing labs, applied AI research, and academic governance.</span>
                </p>
              </div>
              <CseHologram className="md:hidden" />
            </div>

            {/* Primary Actions (2 only — crisp single row on mobile 375px+) */}
            <div className="mt-2 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <Link
                to="/about"
                className="studio-btn inline-flex min-h-[44px] items-center justify-center gap-1 bg-accent px-2.5 py-2 text-xs font-bold whitespace-nowrap text-white hover:brightness-95 sm:px-4 sm:text-sm"
              >
                <span>Explore Dept</span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
              </Link>
              <Link
                to={portalTarget}
                className="studio-btn inline-flex min-h-[44px] items-center justify-center gap-1 border border-line bg-bg px-2.5 py-2 text-xs font-semibold whitespace-nowrap text-ink hover:border-accent-text hover:text-accent-text sm:px-4 sm:text-sm"
              >
                <span className="truncate">{portalLabel}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </Link>
            </div>
          </div>

          <CseHologram className="hidden md:flex" />
        </div>
      </section>

      {/* 2. INTEGRATED HORIZONTAL DEPARTMENT STATISTICS STRIP */}
      <section
        data-home-stats="true"
        aria-label="Live MongoDB department statistics"
        className="reveal-stage studio-card overflow-hidden border border-line bg-surface shadow-xs"
      >
        <div className="grid grid-cols-2 divide-x divide-y divide-line min-[360px]:grid-cols-4 min-[360px]:divide-y-0">
          {statItems.map((st) => (
            <Link
              key={st.label}
              to={st.to}
              className="group flex min-h-[48px] items-center justify-center gap-1.5 px-2 py-1.5 transition-colors hover:bg-bg sm:min-h-[54px] sm:gap-2.5 sm:px-3"
            >
              <st.icon className="h-3.5 w-3.5 shrink-0 text-accent-text sm:h-4 sm:w-4" />
              <div className="flex items-baseline gap-1 min-[360px]:flex-col min-[360px]:items-start min-[360px]:gap-0 sm:flex-row sm:items-baseline sm:gap-1.5">
                <span className="text-sm font-black text-ink group-hover:text-accent-text sm:text-lg">
                  <AnimatedStatNumber value={st.value} />
                </span>
                <span className="text-[11px] font-semibold text-muted sm:text-xs">{st.label}</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 3. BENTO GRID: MOBILE SEQUENCE QUICK ACCESS -> UPDATES; DESKTOP SIDE-BY-SIDE */}
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-[1.35fr_0.9fr] lg:gap-4">
        {/* QUICK ACCESS: 4 mobile slots (Academics, Faculty, Projects, More); 8 shortcuts on desktop */}
        <section
          data-home-quick="true"
          aria-label="Quick navigation shortcuts"
          className="reveal-stage order-1 studio-card relative border border-line bg-surface p-2 sm:p-4 shadow-xs lg:order-2"
        >
          <div className="mb-2 hidden items-center justify-between md:flex">
            <h2 className="text-sm font-extrabold text-ink sm:text-base">Quick Access</h2>
            <span className="font-mono text-[10px] font-bold uppercase text-muted">8 Sections</span>
          </div>

          {/* Mobile 4-slot horizontal dock */}
          <div className="grid grid-cols-4 gap-1.5 md:hidden">
            {[
              { label: 'Academics', to: '/academics', icon: BookOpen },
              { label: 'Faculty', to: '/faculty', icon: Users },
              { label: 'Projects', to: '/projects', icon: FolderGit2 },
            ].map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="studio-btn flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl border border-line bg-bg px-1 py-1 text-[11px] font-bold text-ink hover:border-accent-text"
              >
                <item.icon className="h-4 w-4 text-accent-text" />
                <span className="truncate">{item.label}</span>
              </Link>
            ))}
            <button
              type="button"
              aria-expanded={moreOpen}
              aria-haspopup="menu"
              onClick={() => setMoreOpen((v) => !v)}
              className="studio-btn flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl border border-line bg-bg px-1 py-1 text-[11px] font-bold text-ink hover:border-accent-text"
            >
              <MoreHorizontal className="h-4 w-4 text-accent-text" />
              <span>More</span>
            </button>
          </div>

          {/* Accessible Mobile More Menu */}
          {moreOpen && (
            <div
              role="menu"
              aria-label="Additional department sections"
              className="tab-stage mt-2 grid grid-cols-2 gap-1.5 border-t border-line pt-2 md:hidden"
            >
              {DESKTOP_SHORTCUTS.slice(3).map((item) => (
                <Link
                  key={item.to}
                  role="menuitem"
                  to={item.to}
                  onClick={() => setMoreOpen(false)}
                  className="studio-btn flex min-h-[44px] items-center gap-2 rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-accent-text"
                >
                  <item.icon className="h-3.5 w-3.5 text-accent-text" />
                  <span>{item.label}</span>
                </Link>
              ))}
            </div>
          )}

          {/* Desktop 8-shortcut grid */}
          <div className="hidden grid-cols-2 gap-2 md:grid">
            {DESKTOP_SHORTCUTS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="studio-btn flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-line bg-bg px-3 py-2 text-xs font-bold text-ink hover:border-accent-text hover:text-accent-text"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <item.icon className="h-4 w-4 shrink-0 text-accent-text" />
                  <span className="truncate">{item.label}</span>
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted" />
              </Link>
            ))}
          </div>
        </section>

        {/* DEPARTMENT UPDATES: Notices, Events & Achievements Tabbed Workspace */}
        <section
          id="updates"
          data-home-updates="true"
          aria-label="Department updates"
          className="reveal-stage order-2 studio-card flex flex-col justify-between border border-line bg-surface p-2.5 sm:p-4 shadow-xs lg:order-1"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-line pb-1.5">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-extrabold text-ink sm:text-base">Department Updates</h2>
                <Link
                  to={updatesViewAllPath}
                  className="inline-flex min-h-[44px] items-center text-xs font-bold text-accent-text hover:underline sm:min-h-[32px]"
                >
                  View All ↗
                </Link>
              </div>
              <div className="grid w-full grid-cols-3 gap-1 rounded-xl border border-line bg-bg p-0.5 sm:w-auto sm:flex" role="tablist" aria-label="Department updates categories">
                {[
                  { id: 'notices' as const, label: 'Notices', count: notices.length, icon: FileText },
                  { id: 'events' as const, label: 'Events', count: events.length, icon: Calendar },
                  { id: 'achievements' as const, label: 'Honors', count: achievements.length, icon: Award },
                ].map((t) => {
                  const active = updatesTab === t.id;
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setUpdatesTab(t.id)}
                      className={`inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition sm:min-h-[34px] sm:px-2.5 sm:text-xs ${
                        active ? 'bg-accent text-white shadow-xs' : 'text-muted hover:text-ink'
                      }`}
                    >
                      <Icon className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
                      <span>{t.label}</span>
                      <span className={`hidden sm:inline rounded-full px-1.5 py-0.5 font-mono text-[10px] ${active ? 'bg-white/20 text-white' : 'bg-surface text-ink'}`}>
                        {t.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div key={updatesTab} className="tab-stage divide-y divide-line pt-0.5">
              {activeUpdates.length ? (
                activeUpdates.map((item, idx) => {
                  const isUrgent = updatesTab === 'notices' && urgentNoticeId === item.id;
                  return (
                    <Link
                      key={item.id}
                      to={updatesViewAllPath}
                      className={`min-h-[44px] items-center justify-between gap-2 py-1 text-xs transition-colors hover:text-accent-text ${
                        idx === 2 ? 'hidden sm:flex' : 'flex'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        {isUrgent ? (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-700 dark:text-amber-300">
                            <Bell className="h-2.5 w-2.5" /> Urgent
                          </span>
                        ) : updatesTab === 'notices' ? (
                          <FileText className="h-3.5 w-3.5 shrink-0 text-accent-text" />
                        ) : updatesTab === 'events' ? (
                          <Calendar className="h-3.5 w-3.5 shrink-0 text-accent-text" />
                        ) : (
                          <Award className="h-3.5 w-3.5 shrink-0 text-accent-text" />
                        )}
                        <span className="truncate font-bold text-ink">{item.title}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-mono text-[10px] text-muted">
                          {formatCompactDate(item.updated_at)}
                        </span>
                        <span className="font-bold text-accent-text">→</span>
                      </div>
                    </Link>
                  );
                })
              ) : (
                <p className="py-3 text-xs text-muted">No published updates in this category.</p>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* 4. COMBINED DEPARTMENT OVERVIEW (About, Vision, Mission, HOD Desk Tabs) */}
      <section
        id="overview"
        data-home-overview="true"
        aria-label="Department overview"
        className="reveal-stage studio-card border border-line bg-surface p-2.5 sm:p-4 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-line pb-1.5">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-extrabold text-ink sm:text-base">Department Overview</h2>
            <Link
              to={overviewReadMorePath}
              className="inline-flex min-h-[44px] items-center gap-0.5 text-xs font-bold text-accent-text hover:underline sm:min-h-[32px]"
            >
              Read More <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <CompactTabs
            ariaLabel="Department overview sections"
            active={overviewTab}
            onChange={setOverviewTab}
            tabs={[
              { id: 'about', label: 'About' },
              { id: 'vision', label: 'Vision' },
              { id: 'mission', label: 'Mission' },
              { id: 'hod', label: 'HOD Desk' },
            ]}
          />
        </div>

        <div key={overviewTab} className="tab-stage pt-2 text-xs sm:text-sm">
          {overviewTab === 'about' && (
            <p className="line-clamp-2 leading-relaxed text-muted">{aboutSummary}</p>
          )}
          {overviewTab === 'vision' && (
            <p className="line-clamp-2 font-semibold leading-relaxed text-ink">
              {vm.vision ||
                'To evolve as a center of excellence in Computer Science & Engineering empowering ethical technologists and applied researchers.'}
            </p>
          )}
          {overviewTab === 'mission' && (
            <p className="line-clamp-2 leading-relaxed text-muted">
              {vm.mission ||
                'Deliver outcome-based computing education, industry-grade GPU & IoT laboratories, mentorship, and transparent evaluation.'}
            </p>
          )}
          {overviewTab === 'hod' && (
            <p className="line-clamp-2 leading-relaxed text-ink">
              <Quote className="mr-1.5 inline h-3.5 w-3.5 text-accent-text" />
              {hodEntry?.body ||
                'Focused on strong algorithmic foundations paired with hands-on systems engineering, cybersecurity, and student research mentorship.'}
            </p>
          )}
        </div>
      </section>

      {/* 5. COMPACT PROJECTS, RESEARCH & PLACEMENTS STRIP */}
      <section
        id="showcase"
        aria-label="Featured projects, research and placements"
        className="reveal-stage grid grid-cols-1 gap-2.5 lg:grid-cols-[1.35fr_0.9fr] lg:gap-4"
      >
        {/* Featured Projects Compact Row */}
        <div className="studio-card border border-line bg-surface p-2.5 sm:p-4 shadow-xs">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-ink sm:text-base">Featured Projects</h2>
            <Link
              to="/projects"
              className="inline-flex min-h-[44px] items-center text-xs font-bold text-accent-text hover:underline sm:min-h-[32px]"
            >
              All Projects ↗
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {projects.map((p, idx) => (
              <Link
                key={p.id}
                to={`/projects/${p.id}`}
                className={`group flex min-h-[48px] items-center gap-2.5 rounded-xl border border-line bg-bg p-2 transition hover:border-accent-text ${
                  idx === 2 ? 'hidden sm:flex' : 'flex'
                }`}
              >
                <img
                  src={PROJECT_THUMBS[idx % PROJECT_THUMBS.length]}
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  className="h-9 w-9 shrink-0 rounded-lg border border-line object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-bold text-ink group-hover:text-accent-text">
                    {p.title}
                  </div>
                  <div className="truncate text-[11px] text-muted">Capstone #{p.id}</div>
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Research & Placements Compact Paired Tiles */}
        <div className="grid grid-cols-2 gap-2.5">
          <Link
            to="/research"
            className="studio-card group flex min-h-[68px] flex-col justify-between border border-line bg-surface p-3 shadow-xs transition hover:border-accent-text"
          >
            <div className="flex items-center justify-between gap-1">
              <FlaskConical className="h-4 w-4 text-accent-text" />
              <span className="font-mono text-[10px] font-bold text-muted">{researchCount} items</span>
            </div>
            <div>
              <div className="text-xs font-extrabold text-ink group-hover:text-accent-text sm:text-sm">Research</div>
              <div className="text-[11px] text-muted">Groups &amp; Papers →</div>
            </div>
          </Link>

          <Link
            to="/placements"
            className="studio-card group flex min-h-[68px] flex-col justify-between border border-line bg-surface p-3 shadow-xs transition hover:border-accent-text"
          >
            <div className="flex items-center justify-between gap-1">
              <Briefcase className="h-4 w-4 text-accent-text" />
              <span className="font-mono text-[10px] font-bold text-muted">{placementCount} drives</span>
            </div>
            <div>
              <div className="text-xs font-extrabold text-ink group-hover:text-accent-text sm:text-sm">Placements</div>
              <div className="text-[11px] text-muted">Careers &amp; Offers →</div>
            </div>
          </Link>
        </div>
      </section>
    </div>
  );
}
