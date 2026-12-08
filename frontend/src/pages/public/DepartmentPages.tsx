import React, { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  Building2,
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  FileText,
  GraduationCap,
  History,
  LayoutGrid,
  Mail,
  MapPin,
  Phone,
  Send,
  Table2,
  Target,
} from 'lucide-react';
import { Entry } from '../../types';
import { api, zodValidator } from '../../services/api';
import {
  getInitials,
  parseAboutVisionMission,
  parseFacultyDetails,
} from '../../utils/contentParsers';
import {
  Badge,
  CompactTabs,
  EmptyState,
  ExpandableText,
  ModalDialog,
  PaginationBar,
  SearchFilterBar,
  StatusAlert,
} from '../../components/ui/UiPrimitives';
import { CseHologram } from '../../components/home/CseHologram';
import { PublicSectionShell } from './PublicSectionShell';

/* ============================================================================
 * 06.02 About Page — Department Investigation Workspace
 * ========================================================================== */

interface MilestoneRecord {
  year: string;
  title: string;
  detail: string;
}

interface PeoRecord {
  no: string;
  title: string;
  text: string;
}

const DEFAULT_MILESTONES: MilestoneRecord[] = [
  {
    year: '2012',
    title: 'Department Established',
    detail:
      'Commenced B.Tech. Computer Science & Engineering program with foundational programming laboratories.',
  },
  {
    year: '2018',
    title: 'Postgraduate & Research Expansion',
    detail:
      'Launched specialized M.Tech. tracks, doctoral mentorship, and ACM/IEEE student chapters.',
  },
  {
    year: '2023',
    title: 'AI, Cloud & Security CoE',
    detail:
      'Deployed multi-GPU deep learning compute nodes, Docker/Kubernetes lab clusters, and cybersecurity sandboxes.',
  },
  {
    year: '2026',
    title: 'Unified Digital Academic Portal',
    detail:
      'Consolidated CMS publishing, structured attendance/timetables, and academic workflows under CSE-PORTAL.',
  },
];

const DEFAULT_PEOS: PeoRecord[] = [
  {
    no: 'PEO 01',
    title: 'Core Systems & Algorithmic Rigor',
    text: 'Analyze and build scalable software grounded in OS, DBMS, networking, and algorithms.',
  },
  {
    no: 'PEO 02',
    title: 'Applied Research & Innovation',
    text: 'Translate theory into deployable prototypes across AI, cloud architecture, and security.',
  },
  {
    no: 'PEO 03',
    title: 'Engineering Ethics & Teamwork',
    text: 'Lead multidisciplinary engineering teams with clarity and lifelong technical learning.',
  },
];

function stripNoticeBanner(text: string): string {
  return text
    .split('\n')
    .filter((line) => !line.trim().startsWith('[DEMONSTRATION'))
    .join('\n')
    .trim();
}

function parseMilestonesFromBody(body: string): MilestoneRecord[] {
  const clean = stripNoticeBanner(body);
  const segments = clean
    .split(/\s*\|\s*|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const parsed: MilestoneRecord[] = [];
  for (const seg of segments) {
    const match = seg.match(/^((?:19|20)\d{2})\s*[:\-–]\s*(.+)$/);
    if (match) {
      parsed.push({
        year: match[1],
        title: `Milestone ${match[1]}`,
        detail: match[2].trim(),
      });
    }
  }
  return parsed;
}

function parsePeosFromBody(body: string): PeoRecord[] {
  const clean = stripNoticeBanner(body);
  const lines = clean
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const parsed: PeoRecord[] = [];
  for (const line of lines) {
    const match = line.match(/^(?:PEO\s*)?0?(\d+)[.):\-–]\s*(.+)$/i);
    if (match) {
      const idx = match[1].padStart(2, '0');
      const statement = match[2].trim();
      const splitColon = statement.match(/^([^:]{4,48}):\s*(.+)$/);
      parsed.push({
        no: `PEO ${idx}`,
        title: splitColon ? splitColon[1].trim() : `Educational Objective ${idx}`,
        text: splitColon ? splitColon[2].trim() : statement,
      });
    }
  }
  return parsed;
}

export function AboutPage({ entries }: { entries: Entry[] }) {
  const [activeId, setActiveId] = useState<string>('identity');
  const navRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const records = entries.filter((e) => e.published && e.category === 'About');

  const vmEntry = records.find((e) => {
    const parsed = parseAboutVisionMission(e.body);
    return Boolean(parsed.vision || parsed.mission);
  });
  const vm = vmEntry ? parseAboutVisionMission(vmEntry.body) : { vision: '', mission: '' };

  const milestoneEntry = records.find(
    (e) =>
      e.id !== vmEntry?.id &&
      /milestone|timeline|history/i.test(e.title) &&
      parseMilestonesFromBody(e.body).length > 0
  );
  const milestones = milestoneEntry ? parseMilestonesFromBody(milestoneEntry.body) : DEFAULT_MILESTONES;

  const peoEntry = records.find(
    (e) =>
      e.id !== vmEntry?.id &&
      e.id !== milestoneEntry?.id &&
      /peo|educational objective|objectives/i.test(e.title) &&
      parsePeosFromBody(e.body).length > 0
  );
  const peos = peoEntry ? parsePeosFromBody(peoEntry.body) : DEFAULT_PEOS;

  const consumedIds = new Set(
    [vmEntry?.id, milestoneEntry?.id, peoEntry?.id].filter((id): id is number => typeof id === 'number')
  );
  const remainingEntries = records.filter((e) => !consumedIds.has(e.id));

  const overviewEntry =
    remainingEntries.find((e) => /overview|identity|accredit/i.test(e.title)) || remainingEntries[0];
  const pedagogyEntry = remainingEntries.find(
    (e) => e.id !== overviewEntry?.id && /pedagogy|teaching|method/i.test(e.title)
  );
  const extraEntries = remainingEntries.filter(
    (e) => e.id !== overviewEntry?.id && e.id !== pedagogyEntry?.id
  );

  const navItems: Array<{
    id: string;
    refCode: string;
    title: string;
    shortTitle: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    extraEntry?: Entry;
  }> = [
    {
      id: 'identity',
      refCode: '01',
      title: 'Department Identity',
      shortTitle: 'Department Identity',
      subtitle: overviewEntry?.title || 'Core programs, capabilities, and institutional overview',
      icon: Building2,
    },
    {
      id: 'vision',
      refCode: '02',
      title: 'Vision & Mission',
      shortTitle: 'Vision & Mission',
      subtitle: vmEntry?.title || 'Foundational purpose and strategic direction',
      icon: Compass,
    },
    {
      id: 'milestones',
      refCode: '03',
      title: 'Department Milestones',
      shortTitle: 'Milestones',
      subtitle: milestoneEntry?.title || 'Verified chronological institutional progression',
      icon: History,
    },
    {
      id: 'peos',
      refCode: '04',
      title: 'Program Educational Objectives',
      shortTitle: 'Objectives (PEOs)',
      subtitle: peoEntry?.title || 'Core long-term graduate engineering competencies',
      icon: Target,
    },
    ...extraEntries.map((entry, idx) => ({
      id: `record-${entry.id}`,
      refCode: String(idx + 5).padStart(2, '0'),
      title: entry.title,
      shortTitle: entry.title,
      subtitle: 'Published department charter record',
      icon: FileText,
      extraEntry: entry,
    })),
  ];

  const activeItem = navItems.find((item) => item.id === activeId) || navItems[0];
  const overviewText = overviewEntry
    ? stripNoticeBanner(overviewEntry.body)
    : 'The Department of Computer Science & Engineering integrates core systems rigor with applied AI, cloud native engineering, and industry-mentored research.';
  const pedagogyText = pedagogyEntry ? stripNoticeBanner(pedagogyEntry.body) : '';

  const identityMetadata = [
    { k: 'DEGREE PROGRAMS', v: 'B.Tech · M.Tech · Ph.D.' },
    { k: 'SPECIALIZATIONS', v: 'AI, Cloud, Security' },
    { k: 'TEACHING METHODOLOGY', v: 'Outcome-Based (OBE)' },
    { k: 'STUDENT CHAPTERS', v: 'IEEE & ACM Active' },
    {
      k: 'ACCREDITATIONS',
      v: overviewEntry && /accredit/i.test(overviewEntry.title)
        ? 'Overview & Accreditations'
        : 'Department Charter',
    },
    {
      k: 'ESTABLISHED',
      v: milestones[0]?.year ? `Since ${milestones[0].year}` : 'CSE Department',
    },
  ];

  const handleNavKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % navItems.length;
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + navItems.length) % navItems.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = navItems.length - 1;
    }
    if (nextIdx >= 0) {
      e.preventDefault();
      setActiveId(navItems[nextIdx].id);
      navRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <PublicSectionShell
      sectionName="About"
      title="Department Investigation Workspace"
      subtitle="Identity, vision & mission, chronological milestones, and educational objectives."
      compactHeader
      hideSectionFlow
    >
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-[224px_minmax(0,1fr)] md:gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] lg:gap-4">
        {/* Mobile Record Selector (< 768px) */}
        <div
          data-about-mobile-selector
          className="rounded-xl border border-line bg-surface p-2.5 shadow-xs md:hidden"
        >
          <label
            htmlFor="about-record-selector"
            className="mb-1 flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-widest text-accent-text"
          >
            <span>INVESTIGATION INDEX</span>
            <span className="text-muted">
              {activeItem.refCode} / {String(navItems.length).padStart(2, '0')}
            </span>
          </label>
          <select
            id="about-record-selector"
            aria-label="Select department record"
            value={activeItem.id}
            onChange={(e) => setActiveId(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border border-line bg-bg px-3 py-1.5 text-sm font-bold text-ink"
          >
            {navItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.refCode} — {item.title}
              </option>
            ))}
          </select>
        </div>

        {/* Desktop & Adaptive Tablet Department Index (>= 768px) */}
        <aside data-about-index className="hidden self-start md:block md:sticky md:top-20">
          <div className="rounded-xl border border-line bg-surface p-2 shadow-xs">
            <div className="mb-1.5 flex items-center justify-between border-b border-line px-2 pb-1.5">
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-muted">
                DEPT INDEX
              </span>
              <span className="font-mono text-[10px] font-bold text-accent-text">
                {String(navItems.length).padStart(2, '0')} REC
              </span>
            </div>

            <div
              role="tablist"
              aria-orientation="vertical"
              aria-label="Department investigation records"
              className="flex flex-col gap-1"
            >
              {navItems.map((item, idx) => {
                const Icon = item.icon;
                const isActive = item.id === activeItem.id;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      navRefs.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`about-tab-${item.id}`}
                    aria-selected={isActive}
                    aria-controls={`about-panel-${item.id}`}
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => setActiveId(item.id)}
                    onKeyDown={(e) => handleNavKeyDown(e, idx)}
                    className={`group relative flex min-h-[54px] w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors duration-200 ${
                      isActive
                        ? 'border-accent/45 bg-accent/10 text-ink shadow-2xs'
                        : 'border-transparent text-muted hover:border-line hover:bg-bg/70 hover:text-ink'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-accent transition-all duration-200 ${
                        isActive ? 'scale-y-100 opacity-100' : 'scale-y-50 opacity-0'
                      }`}
                    />
                    <span
                      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors ${
                        isActive
                          ? 'border-accent/40 bg-accent text-white'
                          : 'border-line bg-bg text-muted group-hover:text-accent-text'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-mono text-[10px] font-bold leading-none tracking-wider text-accent-text">
                        {item.refCode}
                      </span>
                      <span className="mt-0.5 block truncate text-xs font-bold leading-snug lg:hidden">
                        {item.shortTitle}
                      </span>
                      <span className="mt-0.5 hidden text-xs font-bold leading-snug lg:block">
                        {item.title}
                      </span>
                    </span>
                    <ChevronRight
                      className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
                        isActive
                          ? 'translate-x-0.5 text-accent-text'
                          : 'text-muted/60 group-hover:translate-x-0.5'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Right Investigation Window */}
        <section
          data-about-investigation
          role="tabpanel"
          id={`about-panel-${activeItem.id}`}
          aria-labelledby={`about-tab-${activeItem.id}`}
          className="min-w-0 overflow-hidden border-t border-line md:rounded-xl md:border md:bg-surface md:shadow-xs"
        >
          {/* Stable Window Chrome Header */}
          <div className="hidden flex-wrap items-center justify-between gap-2 border-b border-line bg-bg/60 px-4 py-2 md:flex">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-accent" />
              <span className="whitespace-nowrap font-mono text-[10px] font-bold uppercase tracking-wider text-accent-text sm:tracking-widest">
                Investigation Window
              </span>
              <span aria-hidden="true" className="text-line">/</span>
              <span className="shrink-0 font-mono text-[10px] font-bold text-ink sm:text-[11px]">
                REC {activeItem.refCode}
              </span>
            </div>
            <span className="hidden shrink-0 sm:inline-flex">
              <Badge variant="outline" className="font-mono text-[10px]">
                CSE // {activeItem.refCode} of {String(navItems.length).padStart(2, '0')}
              </Badge>
            </span>
          </div>

          <div className="border-b border-line/70 py-2 md:px-4 md:py-2.5">
            <h2
              data-about-window-title
              className="text-base font-extrabold tracking-tight text-ink sm:text-lg"
            >
              {activeItem.title}
            </h2>
            <p className="mt-0.5 text-xs text-muted">{activeItem.subtitle}</p>
          </div>

          {/* Animated Record Content Stage */}
          <div key={activeItem.id} className="investigation-stage py-3 md:p-4">
            {activeItem.id === 'identity' && (
              <div className="flex flex-col gap-2.5 sm:gap-3">
                {/* Compact Department Profile + Embedded CSE Hologram */}
                <div className="md:rounded-xl md:border md:border-line md:bg-bg/50 md:p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="soft">CSE Department</Badge>
                        <span className="font-mono text-[10px] font-semibold text-muted sm:text-[11px]">
                          Outcome-Based Engineering
                        </span>
                      </div>
                      <div className="hidden sm:block">
                        <ExpandableText
                          text={overviewText}
                          maxChars={420}
                          className="text-xs leading-relaxed text-ink sm:text-sm"
                        />
                      </div>
                    </div>
                    <CseHologram compact className="shrink-0" />
                  </div>
                  <div className="mt-2 sm:hidden">
                    <ExpandableText
                      text={overviewText}
                      maxChars={420}
                      className="text-xs leading-relaxed text-ink"
                    />
                  </div>
                </div>

                {/* Integrated Compact Metadata Grid (Single-Column Narrow Fallback < 360px) */}
                <dl className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 lg:grid-cols-3 sm:gap-2.5">
                  {identityMetadata.map((item) => (
                    <div
                      key={item.k}
                      className="border-t border-line py-2 md:rounded-lg md:border md:bg-bg md:px-3"
                    >
                      <dt className="font-mono text-[10px] font-bold uppercase tracking-widest text-accent-text">
                        {item.k}
                      </dt>
                      <dd className="mt-0.5 text-xs font-bold leading-snug text-ink sm:text-[13px]">
                        {item.v}
                      </dd>
                    </div>
                  ))}
                </dl>

                {pedagogyText && (
                  <div className="rounded-lg border border-line bg-bg/40 p-3">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-accent-text">
                      {pedagogyEntry?.title || 'Teaching & Mentoring Pedagogy'}
                    </span>
                    <ExpandableText
                      text={pedagogyText}
                      maxChars={360}
                      className="mt-1 text-xs leading-relaxed text-muted sm:text-[13px]"
                    />
                  </div>
                )}
              </div>
            )}

            {activeItem.id === 'vision' && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <article className="flex flex-col justify-between rounded-xl border border-line border-l-4 border-l-accent bg-bg p-3.5 sm:p-4">
                  <div>
                    <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-accent-text">
                      01 // VISION STATEMENT
                    </span>
                    <p className="mt-2 text-sm font-bold leading-relaxed text-ink sm:text-base">
                      {vm.vision ||
                        'Center of excellence in computing education and applied ethical AI innovation.'}
                    </p>
                  </div>
                  <span className="mt-3 font-mono text-[10px] uppercase tracking-wider text-muted">
                    Long-Horizon Departmental Aspiration
                  </span>
                </article>

                <article className="flex flex-col justify-between rounded-xl border border-line bg-bg p-3.5 sm:p-4">
                  <div>
                    <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-accent-text">
                      02 // DEPARTMENT MISSION
                    </span>
                    <p className="mt-2 text-xs leading-relaxed text-ink sm:text-sm">
                      {vm.mission ||
                        'Deliver rigorous outcome-based computing curricula and hands-on system research.'}
                    </p>
                  </div>
                  <span className="mt-3 font-mono text-[10px] uppercase tracking-wider text-muted">
                    Academic & Research Execution Charter
                  </span>
                </article>
              </div>
            )}

            {activeItem.id === 'milestones' && (
              <ol className="relative space-y-3 border-l-2 border-line pl-4 sm:pl-5">
                {milestones.map((m) => (
                  <li key={m.year} className="relative rounded-lg border border-line bg-bg p-3">
                    <span
                      aria-hidden="true"
                      className="absolute -left-[23px] top-4 h-3 w-3 rounded-full border-2 border-accent bg-surface sm:-left-[27px]"
                    />
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3.5">
                      <span className="inline-flex w-fit shrink-0 rounded-md bg-accent/12 px-2 py-0.5 font-mono text-xs font-extrabold text-accent-text">
                        {m.year}
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-bold text-ink">{m.title}</h3>
                        <p className="mt-0.5 text-xs leading-relaxed text-muted">{m.detail}</p>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}

            {activeItem.id === 'peos' && (
              <div className="space-y-2.5">
                {peos.map((peo) => (
                  <div
                    key={peo.no}
                    className="flex flex-col gap-2 rounded-xl border border-line bg-bg p-3 sm:flex-row sm:items-start sm:gap-3.5 sm:p-3.5"
                  >
                    <span className="inline-flex w-fit shrink-0 items-center rounded-md border border-accent/35 bg-accent/10 px-2.5 py-1 font-mono text-xs font-extrabold text-accent-text">
                      {peo.no}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold text-ink">{peo.title}</h3>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted sm:text-[13px]">
                        {peo.text}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeItem.extraEntry && (
              <div className="rounded-xl border border-line bg-bg p-3.5 sm:p-4">
                <ExpandableText
                  text={stripNoticeBanner(activeItem.extraEntry.body)}
                  maxChars={500}
                  className="whitespace-pre-line text-xs leading-relaxed text-ink sm:text-sm"
                />
              </div>
            )}
          </div>
        </section>
      </div>
    </PublicSectionShell>
  );
}

/* ============================================================================
 * 06.03 HOD Desk — Compact Profile Strip + Expandable Editorial Letter
 * ========================================================================== */

export function HodDeskPage({ entries }: { entries: Entry[] }) {
  const messages = entries.filter((e) => e.published && e.category === 'HOD Desk');
  const hodFaculty = entries.find(
    (e) => e.published && e.category === 'Faculty' && e.body.toLowerCase().includes('hod')
  );
  const hodInfo = hodFaculty ? parseFacultyDetails(hodFaculty.body) : null;

  return (
    <PublicSectionShell
      sectionName="HOD Desk"
      title="Leadership Desk"
      subtitle="Academic philosophy, research direction, and departmental commitments from the Head of Department."
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[300px_1fr] lg:gap-8">
        <aside className="self-start lg:sticky lg:top-24">
          <div className="flex items-center gap-3.5 overflow-hidden rounded-2xl border border-line bg-surface p-3 shadow-xs lg:block lg:p-0">
            <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-secondary to-accent lg:aspect-[4/3] lg:h-auto lg:w-full lg:rounded-none">
              {hodInfo?.photo ? (
                <img
                  src={hodInfo.photo}
                  alt={hodFaculty?.title || 'Head of Department'}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="grid h-full w-full place-items-center font-mono text-2xl font-black text-white lg:text-4xl">
                  {getInitials(hodFaculty?.title || 'HOD')}
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1 lg:p-4">
              <Badge variant="solid">Head of Department</Badge>
              <h2 className="mt-1.5 truncate text-base font-extrabold text-ink lg:text-lg">
                {hodFaculty?.title || 'Dr. A. R. Deshmukh'}
              </h2>
              <p className="truncate text-xs font-semibold text-accent-text">
                {hodInfo?.qualification || 'Ph.D. (CSE) · M.Tech.'}
              </p>

              <dl className="mt-2.5 hidden space-y-1.5 border-t border-line pt-2.5 text-xs text-muted lg:block">
                {hodInfo?.experience && (
                  <div className="flex justify-between">
                    <dt className="font-semibold">Experience</dt>
                    <dd className="font-bold text-ink">{hodInfo.experience}</dd>
                  </div>
                )}
                {hodInfo?.office && (
                  <div className="flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 text-accent-text" />
                    <span>{hodInfo.office}</span>
                  </div>
                )}
                {hodInfo?.email && (
                  <a href={`mailto:${hodInfo.email}`} className="flex items-center gap-2 hover:text-accent-text">
                    <Mail className="h-3.5 w-3.5 text-accent-text" />
                    <span>{hodInfo.email}</span>
                  </a>
                )}
              </dl>
            </div>
          </div>
        </aside>

        <article className="flex flex-col gap-5">
          {messages.map((m) => (
            <div key={m.id} className="studio-card border border-line bg-surface compact-card shadow-xs">
              <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-accent-text">
                OFFICIAL STATEMENT // #{String(m.id).padStart(3, '0')}
              </span>
              <h2 className="mt-1 text-lg font-extrabold text-ink sm:text-2xl">{m.title}</h2>
              <div className="mt-2.5">
                <ExpandableText text={m.body} maxChars={280} className="whitespace-pre-wrap text-sm leading-relaxed text-muted" />
              </div>
            </div>
          ))}

          {!messages.length && (
            <EmptyState message="No official HOD messages published at the moment." />
          )}

          <div className="studio-card border border-line bg-surface compact-card shadow-xs">
            <h3 className="mb-3 text-base font-extrabold text-ink">Department Strategic Priorities</h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-xs">
              {[
                ['Systems & Core Computing', 'Deep grounding in OS, DBMS, Networking, and Algorithms alongside modern toolchains.'],
                ['Research & Open Source', 'Guide student teams toward peer-reviewed publications and live engineering builds.'],
                ['Industry Collaboration', 'Expand internship cohorts, capstone reviews, and applied labs with technical mentors.'],
              ].map(([t, d]) => (
                <div key={t} className="rounded-xl border border-line bg-bg p-3">
                  <div className="font-bold text-ink">{t}</div>
                  <p className="mt-1 text-muted">{d}</p>
                </div>
              ))}
            </div>
          </div>
        </article>
      </div>
    </PublicSectionShell>
  );
}

/* ============================================================================
 * 06.04 Faculty Page — Paginated Compact Cards / Table View Toggle
 * ========================================================================== */

export function FacultyPage({ entries }: { entries: Entry[] }) {
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'All' | 'Professor & HOD' | 'Associate' | 'Assistant'>('All');
  const [viewMode, setViewMode] = useState<'directory' | 'table'>('directory');
  const [selectedFaculty, setSelectedFaculty] = useState<Entry | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);

  const records = entries.filter((e) => e.published && e.category === 'Faculty');
  const filtered = records.filter((e) => {
    const info = parseFacultyDetails(e.body);
    if (roleFilter === 'Professor & HOD' && !info.designation.toLowerCase().includes('professor &')) return false;
    if (roleFilter === 'Associate' && !info.designation.toLowerCase().includes('associate')) return false;
    if (roleFilter === 'Assistant' && !info.designation.toLowerCase().includes('assistant')) return false;
    return (e.title + ' ' + e.body).toLowerCase().includes(query.toLowerCase());
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <PublicSectionShell
      sectionName="Faculty"
      title="Faculty Directory"
      subtitle="Educators, research mentors, and laboratory coordinators driving teaching and innovation."
      rightSlot={
        <div className="inline-flex rounded-xl border border-line bg-surface p-1" role="group" aria-label="View mode">
          <button
            type="button"
            onClick={() => setViewMode('directory')}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              viewMode === 'directory' ? 'bg-accent text-white' : 'text-muted hover:text-ink'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" /> Directory
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              viewMode === 'table' ? 'bg-accent text-white' : 'text-muted hover:text-ink'
            }`}
          >
            <Table2 className="h-3.5 w-3.5" /> Table View
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1">
            <SearchFilterBar
              value={query}
              onChange={(v) => {
                setQuery(v);
                setPage(1);
              }}
              label="Search faculty directory"
              placeholder="Search by name, qualification, or specialization..."
            />
          </div>
          <CompactTabs
            ariaLabel="Filter by designation"
            active={roleFilter}
            onChange={(tab) => {
              setRoleFilter(tab);
              setPage(1);
            }}
            tabs={[
              { id: 'All', label: 'All' },
              { id: 'Professor & HOD', label: 'Prof & HOD' },
              { id: 'Associate', label: 'Associate' },
              { id: 'Assistant', label: 'Assistant' },
            ]}
          />
        </div>

        <PaginationBar
          page={safePage}
          totalItems={filtered.length}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />

        {viewMode === 'table' ? (
          <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-xs">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-line bg-bg font-mono text-xs uppercase text-muted">
                <tr>
                  <th className="px-4 py-3">Faculty Member</th>
                  <th className="px-4 py-3">Designation</th>
                  <th className="px-4 py-3">Qualification</th>
                  <th className="px-4 py-3">Focus Areas</th>
                  <th className="px-4 py-3">Contact / Room</th>
                  <th className="px-4 py-3">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {pageItems.map((e) => {
                  const info = parseFacultyDetails(e.body);
                  return (
                    <tr key={e.id} className="hover:bg-bg/60">
                      <td className="px-4 py-3 font-bold text-ink">{e.title}</td>
                      <td className="px-4 py-3 text-xs font-semibold text-accent-text">{info.designation || 'Faculty'}</td>
                      <td className="px-4 py-3 text-xs text-muted">{info.qualification || '—'}</td>
                      <td className="px-4 py-3 text-xs text-muted">{info.specialization.slice(0, 3).join(', ') || '—'}</td>
                      <td className="px-4 py-3 text-xs text-muted">
                        <div>{info.email || '—'}</div>
                        <div>{info.office || ''}</div>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setSelectedFaculty(e)}
                          className="min-h-[36px] text-xs font-bold text-accent-text hover:underline"
                        >
                          Inspect →
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {pageItems.map((e) => {
              const info = parseFacultyDetails(e.body);
              return (
                <article
                  key={e.id}
                  className="studio-card flex flex-col justify-between gap-3 border border-line bg-surface p-3.5 shadow-xs sm:p-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full bg-bg sm:h-14 sm:w-14 sm:rounded-xl sm:border sm:border-line">
                      {info.photo ? (
                        <img src={info.photo} alt={e.title} className="h-full w-full object-cover" loading="lazy" />
                      ) : (
                        <div className="grid h-full w-full place-items-center bg-accent font-mono text-sm font-bold text-white">
                          {getInitials(e.title)}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-sm font-bold text-ink sm:text-base">{e.title}</h2>
                      {info.designation && <Badge variant="soft" className="mt-0.5">{info.designation}</Badge>}
                      {info.qualification && (
                        <p className="mt-1 truncate text-xs font-semibold text-accent-text">
                          {info.qualification}
                        </p>
                      )}
                    </div>
                  </div>

                  {info.specialization.length > 0 && (
                    <div className="flex flex-wrap gap-x-3 gap-y-1 sm:gap-1">
                      {info.specialization.slice(0, 3).map((spec) => (
                        <button
                          key={spec}
                          type="button"
                          onClick={() => {
                            setQuery(spec);
                            setPage(1);
                          }}
                          className="min-h-[44px] text-xs font-medium text-accent-text hover:underline sm:min-h-[32px] sm:rounded-md sm:border sm:border-line sm:bg-bg sm:px-2 sm:text-ink"
                        >
                          {spec}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:border-t sm:border-line sm:pt-2.5">
                    <span className="truncate text-muted">
                      {info.experience || 'Faculty'} {info.office ? `· ${info.office}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedFaculty(e)}
                      className="inline-flex min-h-[44px] items-center font-bold text-accent-text hover:underline sm:rounded-lg sm:border sm:border-line sm:bg-bg sm:px-3"
                    >
                      Profile →
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {!filtered.length && (
          <EmptyState
            message={query ? `No faculty members match "${query}".` : 'No faculty profiles published yet.'}
            actionLabel="Reset filters"
            onAction={() => {
              setQuery('');
              setRoleFilter('All');
            }}
          />
        )}

        <ModalDialog
          open={Boolean(selectedFaculty)}
          title={selectedFaculty?.title || 'Faculty Profile'}
          onClose={() => setSelectedFaculty(null)}
        >
          {selectedFaculty && (() => {
            const info = parseFacultyDetails(selectedFaculty.body);
            return (
              <div className="flex flex-col gap-4">
                <div className="flex items-center gap-4">
                  <div className="h-20 w-20 overflow-hidden rounded-2xl border-2 border-accent">
                    {info.photo ? (
                      <img src={info.photo} alt={selectedFaculty.title} className="h-full w-full object-cover" />
                    ) : (
                      <div className="grid h-full w-full place-items-center bg-accent text-xl font-bold text-white">
                        {getInitials(selectedFaculty.title)}
                      </div>
                    )}
                  </div>
                  <div>
                    {info.designation && <Badge variant="solid">{info.designation}</Badge>}
                    <p className="mt-1.5 text-sm font-semibold text-accent-text">{info.qualification}</p>
                    <p className="text-xs text-muted">
                      {info.experience} {info.publications ? `· ${info.publications}` : ''}
                    </p>
                  </div>
                </div>
                {info.bio && <p className="text-sm leading-relaxed text-ink">{info.bio}</p>}
                {info.specialization.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {info.specialization.map((s) => (
                      <Badge key={s} variant="outline">{s}</Badge>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-bg p-4 text-xs sm:grid-cols-3">
                  <div>
                    <span className="block font-mono text-[10px] text-muted">EMAIL</span>
                    <strong className="text-ink">{info.email || '—'}</strong>
                  </div>
                  <div>
                    <span className="block font-mono text-[10px] text-muted">PHONE</span>
                    <strong className="text-ink">{info.phone || '—'}</strong>
                  </div>
                  <div>
                    <span className="block font-mono text-[10px] text-muted">OFFICE</span>
                    <strong className="text-ink">{info.office || '—'}</strong>
                  </div>
                </div>
              </div>
            );
          })()}
        </ModalDialog>
      </div>
    </PublicSectionShell>
  );
}

/* ============================================================================
 * 06.15 Contact Page — Department Information + FAQ + Enquiry Form
 * ========================================================================== */

const enquirySchema = z.object({
  name: z.string().min(2, 'Please enter your full name'),
  email: z.string().email('Please enter a valid email address'),
  topic: z.string().min(2, 'Please select a topic'),
  message: z.string().min(10, 'Message must be at least 10 characters'),
});

type EnquiryFormData = z.infer<typeof enquirySchema>;

const FAQS = [
  {
    q: 'How do students apply for Internship NOC and Bonafide letters?',
    a: 'Download the standard template from Downloads, attach your official internship offer copy, and submit it at the CSE Department Office (Block B, Room 301).',
  },
  {
    q: 'How can faculty or students access Attendance and Results?',
    a: 'Sign in at /login using credentials issued by the administrator to access your dedicated Portal workspace.',
  },
  {
    q: 'Where can visitors follow official notices and schedules?',
    a: 'All circulars, practical exam dates, and academic calendars are published continuously under Notices and Academics.',
  },
];

export function ContactPage({ entries }: { entries: Entry[] }) {
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const records = entries.filter((e) => e.published && e.category === 'Contact');

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<EnquiryFormData>({
    resolver: zodValidator(enquirySchema),
    defaultValues: { name: '', email: '', topic: 'Academic Enquiry', message: '' },
  });

  const onSubmit = async (data: EnquiryFormData) => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      await api('enquiries', 'POST', data);
      setStatusMsg('Your enquiry has been persisted cleanly and routed to CSE leadership.');
      reset();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit enquiry');
    }
  };

  return (
    <PublicSectionShell
      sectionName="Contact"
      title="Connect With CSE Department"
      subtitle="Department contact information and enquiries."
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_1.1fr] lg:gap-10">
        <div className="flex flex-col gap-4 lg:gap-6">
          <div className="space-y-2 border-b border-line pb-3 lg:space-y-4 lg:pb-6">
            <div className="flex items-start gap-3">
              <Building2 className="mt-1 h-5 w-5 text-accent-text" />
              <div>
                <h2 className="text-lg font-bold text-ink">
                  {records[0]?.title || 'CSE Department Office & Academic Desk'}
                </h2>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-muted">
                  {records[0]?.body || 'TGPCET, Mohagaon, Wardha Road, Nagpur 441108, Maharashtra.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-x-4 text-xs text-muted">
              <div className="flex items-center gap-2">
                <a className="min-h-[44px] content-center text-accent-text underline" href="https://tgpcet.edu.in/CSE-dept.php">
                  Official department page
                </a>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-accent-text" />
                <a className="min-h-[44px] content-center text-accent-text underline" href="mailto:hod.cse@tgpcet.com">
                  hod.cse@tgpcet.com
                </a>
              </div>
            </div>
          </div>

          <div>
            <h3 className="mb-3 text-base font-bold text-ink">Frequently Asked Questions</h3>
            <div className="divide-y divide-line border-y border-line">
              {FAQS.map((faq, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={faq.q}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="flex min-h-[44px] w-full items-center justify-between gap-3 py-2 text-left text-sm font-bold text-ink sm:py-3.5"
                    >
                      <span>{faq.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-accent-text transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="pb-4 text-xs leading-relaxed text-muted">{faq.a}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="border-t border-line pt-3 md:rounded-xl md:border md:bg-surface md:p-8">
          <h2 className="text-center text-2xl font-bold text-ink">Department Enquiry Form</h2>
          <p className="mt-1 mb-5 text-sm text-muted">
            Enquiries are logged directly for review by HOD and Administration staff.
          </p>

          <StatusAlert kind="success" message={statusMsg} onClose={() => setStatusMsg('')} />
          <StatusAlert kind="error" message={errorMsg} onClose={() => setErrorMsg('')} />

          <form onSubmit={handleSubmit(onSubmit)} className="mt-4 flex flex-col gap-4" noValidate>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              Full Name
              <input placeholder="e.g. Aarav Sharma" {...register('name')} />
              {errors.name && <span className="text-xs text-red-600">{errors.name.message}</span>}
            </label>

            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              Email Address
              <input type="email" placeholder="you@example.edu" {...register('email')} />
              {errors.email && <span className="text-xs text-red-600">{errors.email.message}</span>}
            </label>

            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              Topic
              <select {...register('topic')}>
                <option value="Academic Enquiry">Academic Enquiry</option>
                <option value="Student Admissions & Transfer">Student Admissions &amp; Transfer</option>
                <option value="Placements & Internships">Placements &amp; Internships</option>
                <option value="Industry / Research Collaboration">Industry / Research Collaboration</option>
                <option value="Portal Technical Support">Portal Technical Support</option>
              </select>
              {errors.topic && <span className="text-xs text-red-600">{errors.topic.message}</span>}
            </label>

            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              Message
              <textarea rows={4} placeholder="Describe your enquiry..." {...register('message')} />
              {errors.message && <span className="text-xs text-red-600">{errors.message.message}</span>}
            </label>

            <button
              type="submit"
              disabled={isSubmitting}
              className="studio-btn inline-flex items-center justify-center gap-2 bg-accent px-5 py-3 text-sm font-bold text-white transition hover:brightness-90 disabled:opacity-60"
            >
              <Send className="h-4 w-4" />
              {isSubmitting ? 'Submitting...' : 'Submit Enquiry'}
            </button>
          </form>
        </div>
      </div>
    </PublicSectionShell>
  );
}
