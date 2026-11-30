import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Calendar, FileText, FolderGit2, Quote } from 'lucide-react';
import { Entry } from '../../types';
import { SECTION_DEFS } from '../../routes/sections';
import { SectionFlow } from '../../components/navigation/SectionFlow';

export function HomePage({ entries }: { entries: Entry[] }) {
  const [groupFilter, setGroupFilter] = useState<string>('All');
  const publishedEntries = entries.filter((e) => e.published);
  const countFor = (cat: string) => publishedEntries.filter((e) => e.category === cat).length;

  const latestNotices = publishedEntries.filter((e) => e.category === 'Notices').slice(0, 5);
  const upcomingEvents = publishedEntries.filter((e) => e.category === 'Events').slice(0, 3);
  const featuredProjects = publishedEntries.filter((e) => e.category === 'Projects').slice(0, 2);
  const hodEntry = publishedEntries.find((e) => e.category === 'HOD Desk');

  const groups = ['All', 'Department', 'Academics', 'Campus', 'Career', 'Updates', 'Resources'];
  const visibleSections =
    groupFilter === 'All' ? SECTION_DEFS : SECTION_DEFS.filter((s) => s.group === groupFilter);

  return (
    <div className="flex flex-col gap-14">
      {/* 1. Editorial Departmental Masthead */}
      <section className="grid grid-cols-1 items-end gap-10 border-b border-line pb-12 lg:grid-cols-[1.35fr_0.85fr]">
        <div>
          <p className="font-mono text-xs font-bold uppercase tracking-widest text-accent-text">
            Department of Computer Science &amp; Engineering
          </p>
          <h1 className="mt-3 text-4xl font-black leading-[1.04] tracking-tight text-ink sm:text-6xl lg:text-[64px]">
            Engineering Ideas Into{' '}
            <span className="text-accent-text">Intelligent Systems.</span>
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
            Where rigorous theoretical computing meets distributed cloud architecture, applied AI research,
            and transparent academic administration.
          </p>

          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              to="/academics"
              className="studio-btn inline-flex items-center gap-1.5 bg-accent px-5 py-3 text-sm font-bold text-white transition hover:brightness-90"
            >
              Curriculum &amp; Academics <ArrowUpRight className="h-4 w-4" />
            </Link>
            <Link
              to="/projects"
              className="studio-btn inline-flex items-center border border-line bg-surface px-5 py-3 text-sm font-semibold text-ink transition hover:border-accent-text hover:text-accent-text"
            >
              Student Capstones
            </Link>
            <Link
              to="/portal"
              className="studio-btn inline-flex items-center border border-line bg-surface px-5 py-3 text-sm font-semibold text-ink transition hover:border-accent-text hover:text-accent-text"
            >
              Member Workspace →
            </Link>
          </div>
        </div>

        {/* Live Published Quick Ledger */}
        <aside aria-label="Department snapshot" className="border-t border-line pt-6 lg:border-t-0 lg:border-l lg:pl-10 lg:pt-0">
          <div className="mb-4 flex items-center justify-between">
            <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-muted">
              LIVE REPOSITORY INDEX
            </span>
            <span className="font-mono text-xs font-bold text-accent-text">
              {publishedEntries.length} published items
            </span>
          </div>
          <div className="divide-y divide-line border-y border-line">
            {[
              { label: 'Faculty Directory', to: '/faculty', cat: 'Faculty' },
              { label: 'Academic Resources', to: '/academics', cat: 'Academics' },
              { label: 'Official Notices', to: '/notices', cat: 'Notices' },
              { label: 'Workshops & Events', to: '/events', cat: 'Events' },
            ].map((row) => (
              <Link
                key={row.cat}
                to={row.to}
                className="group flex items-center justify-between py-3 text-sm transition-colors hover:text-accent-text"
              >
                <span className="font-semibold text-ink group-hover:text-accent-text">{row.label}</span>
                <span className="inline-flex items-center gap-2 font-mono text-xs text-muted">
                  <span>{countFor(row.cat)} entries</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        </aside>
      </section>

      {/* 2. Three Editorial Focus Streams */}
      <section aria-label="Department pillars" className="grid grid-cols-1 gap-8 md:grid-cols-3">
        {[
          {
            no: '01',
            title: 'Curriculum & Compute Labs',
            body: 'Structured B.Tech, M.Tech, and Ph.D. tracks backed by GPU compute clusters, networking sandboxes, and IoT laboratories.',
            to: '/infrastructure',
            cta: 'Inspect Facilities',
          },
          {
            no: '02',
            title: 'Research & Publications',
            body: 'Faculty-mentored exploration across Explainable AI, Zero-Trust Security, Edge Computing, and Compiler Engineering.',
            to: '/research',
            cta: 'Explore Research',
          },
          {
            no: '03',
            title: 'Placements & Industry Readiness',
            body: 'Cohort internships, technical placement drives, mock interviews, and weekly competitive programming sprints.',
            to: '/placements',
            cta: 'View Placements',
          },
        ].map((p) => (
          <div key={p.no} className="flex flex-col border-t-2 border-accent pt-4">
            <span className="font-mono text-xs font-bold text-accent-text">TRACK // {p.no}</span>
            <h2 className="mt-2 text-xl font-bold text-ink">{p.title}</h2>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">{p.body}</p>
            <Link to={p.to} className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-accent-text hover:underline">
              {p.cta} <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ))}
      </section>

      {/* 3. Live Notices Ledger + Upcoming Events Agenda */}
      <section className="grid grid-cols-1 gap-10 lg:grid-cols-[1.2fr_1fr]">
        <div>
          <div className="mb-4 flex items-baseline justify-between border-b border-line pb-3">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-accent-text" />
              <h2 className="text-xl font-bold text-ink">Notice Board</h2>
            </div>
            <Link to="/notices" className="text-xs font-bold text-accent-text hover:underline">
              Full notice ledger ↗
            </Link>
          </div>
          <div className="divide-y divide-line border-b border-line">
            {latestNotices.map((n) => (
              <Link
                key={n.id}
                to="/notices"
                className="group flex flex-col gap-1 py-3.5 transition-colors sm:flex-row sm:items-baseline sm:gap-4"
              >
                <span className="shrink-0 font-mono text-xs font-bold text-accent-text">
                  #{String(n.id).padStart(3, '0')}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-bold text-ink group-hover:text-accent-text">
                    {n.title}
                  </h3>
                  <p className="mt-0.5 line-clamp-1 text-xs text-muted">{n.body}</p>
                </div>
              </Link>
            ))}
            {!latestNotices.length && (
              <p className="py-6 text-sm text-muted">No published notices at this time.</p>
            )}
          </div>
        </div>

        <div>
          <div className="mb-4 flex items-baseline justify-between border-b border-line pb-3">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-accent-text" />
              <h2 className="text-xl font-bold text-ink">Upcoming Events</h2>
            </div>
            <Link to="/events" className="text-xs font-bold text-accent-text hover:underline">
              Event calendar ↗
            </Link>
          </div>
          <div className="flex flex-col gap-3">
            {upcomingEvents.map((ev) => (
              <Link
                key={ev.id}
                to="/events"
                className="studio-card block border border-line bg-surface p-4 shadow-xs transition hover:border-accent-text"
              >
                <div className="flex items-center justify-between text-[11px] font-mono font-bold text-accent-text">
                  <span>EVENT // #{String(ev.id).padStart(3, '0')}</span>
                  <span>OPEN ↗</span>
                </div>
                <h3 className="mt-1 text-sm font-bold text-ink">{ev.title}</h3>
                <p className="mt-1 line-clamp-2 text-xs text-muted">{ev.body}</p>
              </Link>
            ))}
            {!upcomingEvents.length && (
              <p className="py-6 text-sm text-muted">No upcoming events published yet.</p>
            )}
          </div>
        </div>
      </section>

      {/* 4. Featured Student Projects & Leadership Quote */}
      <section className="grid grid-cols-1 gap-8 border-y border-line py-10 lg:grid-cols-[1.15fr_1fr]">
        <div>
          <div className="mb-4 flex items-baseline justify-between">
            <div className="flex items-center gap-2">
              <FolderGit2 className="h-4 w-4 text-accent-text" />
              <h2 className="text-xl font-bold text-ink">Featured Student Capstones</h2>
            </div>
            <Link to="/projects" className="text-xs font-bold text-accent-text hover:underline">
              All projects ↗
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {featuredProjects.map((proj) => (
              <Link
                key={proj.id}
                to={`/projects/${proj.id}`}
                className="studio-card flex flex-col justify-between border border-line bg-surface p-4 shadow-xs transition hover:border-accent-text"
              >
                <div>
                  <span className="font-mono text-[11px] font-bold text-accent-text">
                    CAPSTONE #{proj.id}
                  </span>
                  <h3 className="mt-1 text-sm font-bold text-ink">{proj.title}</h3>
                  <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-muted">
                    {proj.body}
                  </p>
                </div>
                <span className="mt-3 text-xs font-bold text-accent-text">Inspect brief →</span>
              </Link>
            ))}
          </div>
        </div>

        <blockquote className="flex flex-col justify-between border-l-4 border-accent bg-surface/60 p-6 sm:p-8">
          <div>
            <Quote className="mb-3 h-6 w-6 text-accent-text opacity-70" />
            <p className="text-base font-medium leading-relaxed text-ink">
              {hodEntry
                ? hodEntry.body
                : 'Our focus is to blend strong theoretical foundations in algorithms and systems with hands-on AI and cloud engineering.'}
            </p>
          </div>
          <div className="mt-5 flex items-center justify-between border-t border-line pt-4">
            <span className="text-xs font-bold text-muted">Head of Department · CSE</span>
            <Link to="/hod-desk" className="text-xs font-bold text-accent-text hover:underline">
              Read HOD Desk ↗
            </Link>
          </div>
        </blockquote>
      </section>

      {/* 5. Clean Compact Sitemap / Section Index Table */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-xl font-bold text-ink">All Department Sections</h2>
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter department index">
            {groups.map((g) => (
              <button
                key={g}
                type="button"
                role="tab"
                aria-selected={groupFilter === g}
                onClick={() => setGroupFilter(g)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  groupFilter === g
                    ? 'border-accent bg-accent text-white'
                    : 'border-line bg-surface text-muted hover:text-ink'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 divide-y divide-line border-y border-line sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
          {visibleSections.map((s) => (
            <Link
              key={s.slug}
              to={s.path}
              className="group flex items-center justify-between gap-4 border-b border-line py-3.5 pr-4 transition-colors hover:bg-surface/60 sm:px-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-ink group-hover:text-accent-text">
                    {s.name}
                  </span>
                  <span className="font-mono text-[10px] uppercase text-muted">{s.group}</span>
                </div>
                <p className="truncate text-xs text-muted">{s.tagline}</p>
              </div>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-muted group-hover:text-accent-text" />
            </Link>
          ))}
        </div>
      </section>

      <SectionFlow currentName="Home" />
    </div>
  );
}
