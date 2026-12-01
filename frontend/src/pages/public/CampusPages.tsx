import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Briefcase,
  Calendar,
  Check,
  ChevronDown,
  Copy,
  Maximize2,
  Server,
  Trophy,
} from 'lucide-react';
import { Entry, MediaAsset } from '../../types';
import { api } from '../../services/api';
import {
  Badge,
  CompactTabs,
  EmptyState,
  ExpandableText,
  GalleryLightbox,
  LightboxItem,
  PaginationBar,
  SearchFilterBar,
} from '../../components/ui/UiPrimitives';
import { PublicSectionShell } from './PublicSectionShell';

const LAB_VISUALS = [
  '/showcase/ai-hpc-lab.svg',
  '/showcase/systems-security-lab.svg',
  '/showcase/iot-robotics-lab.svg',
];

const GALLERY_ALBUMS = [
  { imageUrl: '/showcase/gallery-hackathon.svg', album: 'Hackathons', title: 'CodeSprint 24-Hour Demo Day', caption: 'Student engineering prototypes and industry evaluation showcase.' },
  { imageUrl: '/showcase/gallery-orientation.svg', album: 'Campus Life', title: 'First-Year Orientation & Lab Tour', caption: 'Guided walkthrough across AI, Cloud, and Systems computing labs.' },
  { imageUrl: '/showcase/gallery-research.svg', album: 'Symposiums', title: 'Annual CSE Research Colloquium', caption: 'Faculty and doctoral poster presentations and best paper honors.' },
];

/* ============================================================================
 * 06.06 Infrastructure — Compact 2-Col Lab Cards + Pagination
 * ========================================================================== */

export function InfrastructurePage({ entries }: { entries: Entry[] }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(4);
  const records = entries.filter((e) => e.published && e.category === 'Infrastructure');
  const totalPages = Math.max(1, Math.ceil(records.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = records.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <PublicSectionShell
      sectionName="Infrastructure"
      title="Laboratories & Computing Facilities"
      subtitle="Purpose-built computing studios, multi-GPU inference clusters, networking sandboxes, and robotics workshops."
    >
      <div className="flex flex-col gap-4">
        <PaginationBar page={safePage} totalItems={records.length} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {pageItems.map((lab, idx) => {
            const globalIdx = (safePage - 1) * pageSize + idx;
            const img = LAB_VISUALS[globalIdx % LAB_VISUALS.length];
            return (
              <section
                key={lab.id}
                className="studio-card flex flex-col overflow-hidden border border-line bg-surface shadow-xs"
              >
                <img src={img} alt={lab.title} className="aspect-[16/9] w-full border-b border-line object-cover" loading="lazy" />
                <div className="flex flex-1 flex-col gap-2 p-3.5 sm:p-4">
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px] font-bold text-accent-text">
                    <span className="inline-flex items-center gap-1.5">
                      <Server className="h-3.5 w-3.5" /> LAB {String(globalIdx + 1).padStart(2, '0')}
                    </span>
                    <Badge variant="outline">Block B</Badge>
                  </div>
                  <h2 className="text-base font-extrabold text-ink sm:text-lg">{lab.title}</h2>
                  <ExpandableText text={lab.body} maxChars={150} />
                </div>
              </section>
            );
          })}
        </div>
        {!records.length && <EmptyState message="No laboratory facilities published yet." />}
      </div>
    </PublicSectionShell>
  );
}

/* ============================================================================
 * 06.07 Achievements — Paginated Milestones + Compact Spotlight
 * ========================================================================== */

export function AchievementsPage({ entries }: { entries: Entry[] }) {
  const [cat, setCat] = useState<'All' | 'Student' | 'Faculty' | 'Competitions'>('All');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [page, setPage] = useState(1);

  const records = entries.filter((e) => e.published && e.category === 'Achievements');
  const filtered = records.filter((e) => {
    const t = (e.title + ' ' + e.body).toLowerCase();
    if (cat === 'Student' && !t.includes('student') && !t.includes('team')) return false;
    if (cat === 'Faculty' && !t.includes('dr.') && !t.includes('prof.')) return false;
    if (cat === 'Competitions' && !t.includes('hackathon') && !t.includes('icpc')) return false;
    return true;
  });

  const pageSize = 4;
  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const activeItem = filtered.find((f) => f.id === selectedId) || pageItems[0] || filtered[0];

  return (
    <PublicSectionShell
      sectionName="Achievements"
      title="Honors & Department Milestones"
      subtitle="Student hackathon wins, ACM ICPC regional qualifications, and faculty peer-reviewed awards."
      rightSlot={
        <CompactTabs
          ariaLabel="Filter achievements"
          active={cat}
          onChange={(tab) => {
            setCat(tab);
            setPage(1);
          }}
          tabs={[
            { id: 'All', label: 'All' },
            { id: 'Student', label: 'Student' },
            { id: 'Faculty', label: 'Faculty' },
            { id: 'Competitions', label: 'Competitions' },
          ]}
        />
      }
    >
      {filtered.length ? (
        <div className="flex flex-col gap-4">
          {activeItem && (
            <aside className="studio-card border border-line border-l-4 border-l-accent bg-surface p-4 shadow-xs">
              <div className="flex items-center gap-2">
                <Badge variant="solid">Selected Highlight</Badge>
                <span className="font-mono text-[11px] font-bold text-muted">#{String(activeItem.id).padStart(3, '0')}</span>
              </div>
              <h2 className="mt-2 text-lg font-extrabold text-ink sm:text-xl">{activeItem.title}</h2>
              <ExpandableText text={activeItem.body} maxChars={190} />
            </aside>
          )}

          <PaginationBar page={safePage} totalItems={filtered.length} pageSize={pageSize} onPageChange={setPage} />

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {pageItems.map((item) => {
              const selected = activeItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`studio-card flex min-h-[48px] items-start gap-3 border p-3.5 text-left transition ${
                    selected ? 'border-accent bg-accent/8 shadow-xs' : 'border-line bg-surface hover:border-accent-text'
                  }`}
                >
                  <Trophy className={`mt-0.5 h-4 w-4 shrink-0 ${selected ? 'text-accent-text' : 'text-muted'}`} />
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] font-bold text-accent-text">
                      MILESTONE #{String(item.id).padStart(3, '0')}
                    </span>
                    <h3 className="text-sm font-bold text-ink">{item.title}</h3>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <EmptyState
          message="No achievements match the selected category."
          actionLabel="Show all honors"
          onAction={() => setCat('All')}
        />
      )}
    </PublicSectionShell>
  );
}

/* ============================================================================
 * 06.08 Events — Paginated Agenda + Collapsible Mobile Calendar
 * ========================================================================== */

export function EventsPage({ entries }: { entries: Entry[] }) {
  const records = entries.filter((e) => e.published && e.category === 'Events');
  const [selectedId, setSelectedId] = useState<number | null>(records[0]?.id ?? null);
  const [showCalendarMobile, setShowCalendarMobile] = useState(false);
  const [page, setPage] = useState(1);

  const pageSize = 4;
  const safePage = Math.min(page, Math.max(1, Math.ceil(records.length / pageSize)));
  const pageItems = records.slice((safePage - 1) * pageSize, safePage * pageSize);
  const activeEvent = records.find((e) => e.id === selectedId) || pageItems[0] || records[0];

  const highlightedDays = new Set([6, 12, 19, 25]);
  const days = Array.from({ length: 30 }, (_, i) => i + 1);

  return (
    <PublicSectionShell
      sectionName="Events"
      title="Department Events & Calendar"
      subtitle="Hackathons, hands-on technical workshops, alumni seminars, and student registration portal."
      rightSlot={
        <Link
          to="/portal"
          className="studio-btn inline-flex min-h-[44px] items-center gap-1.5 bg-accent px-4 py-2 text-xs font-bold text-white hover:brightness-90"
        >
          Event Registration →
        </Link>
      }
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[290px_1fr]">
        <div>
          <button
            type="button"
            onClick={() => setShowCalendarMobile((s) => !s)}
            aria-expanded={showCalendarMobile}
            className="mb-2 flex min-h-[44px] w-full items-center justify-between rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-bold text-ink lg:hidden"
          >
            <span className="inline-flex items-center gap-2">
              <Calendar className="h-4 w-4 text-accent-text" /> Term Calendar Preview
            </span>
            <ChevronDown className={`h-4 w-4 transition ${showCalendarMobile ? 'rotate-180' : ''}`} />
          </button>

          <aside className={`${showCalendarMobile ? 'block' : 'hidden'} studio-card border border-line bg-surface p-4 shadow-xs lg:block`}>
            <div className="mb-2.5 flex items-center justify-between">
              <span className="font-mono text-xs font-bold uppercase text-ink">Academic Term Calendar</span>
              <Calendar className="h-4 w-4 text-accent-text" />
            </div>
            <div className="grid grid-cols-7 gap-1 text-center font-mono text-[10px] font-bold text-muted">
              {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, idx) => (
                <div key={idx} className="py-0.5">{d}</div>
              ))}
              {days.map((day) => (
                <div
                  key={day}
                  className={`rounded py-1 text-xs ${highlightedDays.has(day) ? 'bg-accent font-bold text-white' : 'bg-bg text-ink'}`}
                >
                  {day}
                </div>
              ))}
            </div>
          </aside>
        </div>

        <div className="flex flex-col gap-4">
          {activeEvent && (
            <article className="studio-card border border-line bg-surface p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="solid">Featured / Selected Event</Badge>
                <span className="font-mono text-xs text-muted">Ref #{activeEvent.id}</span>
              </div>
              <h2 className="mt-2 text-lg font-extrabold text-ink sm:text-xl">{activeEvent.title}</h2>
              <ExpandableText text={activeEvent.body} maxChars={190} />
              <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                <Link
                  to="/portal"
                  className="studio-btn inline-flex min-h-[40px] items-center bg-accent px-4 py-2 text-xs font-bold text-white hover:brightness-90"
                >
                  Register via Student Portal →
                </Link>
              </div>
            </article>
          )}

          <PaginationBar page={safePage} totalItems={records.length} pageSize={pageSize} onPageChange={setPage} />

          <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {pageItems.map((ev) => {
              const isSelected = activeEvent?.id === ev.id;
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setSelectedId(ev.id)}
                  className={`flex min-h-[48px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition ${
                    isSelected ? 'bg-accent/8' : 'hover:bg-bg'
                  }`}
                >
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] font-bold text-accent-text">
                      EVENT #{String(ev.id).padStart(3, '0')}
                    </span>
                    <h3 className="truncate text-sm font-bold text-ink">{ev.title}</h3>
                  </div>
                  <Badge variant={isSelected ? 'solid' : 'outline'}>
                    {isSelected ? 'Viewing' : 'Inspect'}
                  </Badge>
                </button>
              );
            })}
          </div>

          {!records.length && <EmptyState message="No events scheduled right now." />}
        </div>
      </div>
    </PublicSectionShell>
  );
}

/* ============================================================================
 * 06.09 Gallery — 2-Column Mobile Mosaic + Pagination + Lightbox
 * ========================================================================== */

export function GalleryPage({ entries }: { entries: Entry[] }) {
  const [albumFilter, setAlbumFilter] = useState('All');
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [page, setPage] = useState(1);

  const { data: mediaList = [] } = useQuery<MediaAsset[]>({
    queryKey: ['public-media'],
    queryFn: () => api<MediaAsset[]>('media'),
  });

  const cmsStories = entries.filter((e) => e.published && e.category === 'Gallery');
  const uploadedImages = mediaList.filter((m) => m.mime.startsWith('image/'));

  const allItems: Array<LightboxItem & { album: string }> = [
    ...GALLERY_ALBUMS.map((g, i) => ({
      title: cmsStories[i]?.title || g.title,
      caption: cmsStories[i]?.body || g.caption,
      imageUrl: g.imageUrl,
      badge: g.album,
      album: g.album,
    })),
    ...uploadedImages.map((m) => ({
      title: m.title,
      caption: `Uploaded campus media · ${m.original_name}`,
      imageUrl: m.url,
      badge: 'Uploads',
      album: 'Uploads',
    })),
  ];

  const albums = ['All', ...Array.from(new Set(allItems.map((i) => i.album)))];
  const visible = albumFilter === 'All' ? allItems : allItems.filter((i) => i.album === albumFilter);
  const pageSize = 6;
  const safePage = Math.min(page, Math.max(1, Math.ceil(visible.length / pageSize)));
  const pageItems = visible.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <PublicSectionShell
      sectionName="Gallery"
      title="Campus Gallery"
      subtitle="Curated department showcase albums across hackathons, orientations, and symposiums."
      rightSlot={
        <CompactTabs
          ariaLabel="Gallery album tabs"
          active={albumFilter}
          onChange={(alb) => {
            setAlbumFilter(alb);
            setPage(1);
          }}
          tabs={albums.map((a) => ({ id: a, label: a }))}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <PaginationBar page={safePage} totalItems={visible.length} pageSize={pageSize} onPageChange={setPage} />

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
          {pageItems.map((item, idx) => (
            <button
              key={`${item.title}-${idx}`}
              type="button"
              onClick={() => setLightboxIdx((safePage - 1) * pageSize + idx)}
              className="group relative flex flex-col overflow-hidden rounded-xl border border-line bg-surface text-left shadow-xs transition hover:border-accent-text"
            >
              {item.imageUrl && (
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  loading="lazy"
                  className="aspect-[4/3] w-full border-b border-line object-cover transition duration-300 group-hover:scale-[1.03]"
                />
              )}
              <div className="p-2.5 sm:p-3.5">
                <div className="flex items-center justify-between gap-1">
                  <Badge variant="soft">{item.album}</Badge>
                  <Maximize2 className="h-3.5 w-3.5 text-muted group-hover:text-accent-text" />
                </div>
                <h2 className="mt-1.5 line-clamp-1 text-xs font-bold text-ink sm:text-sm">{item.title}</h2>
                {item.caption && <p className="mt-0.5 line-clamp-1 text-[11px] text-muted">{item.caption}</p>}
              </div>
            </button>
          ))}
        </div>

        {!visible.length && <EmptyState message="No gallery images in this album." />}

        <GalleryLightbox
          items={visible}
          activeIndex={lightboxIdx}
          onClose={() => setLightboxIdx(null)}
          onNavigate={setLightboxIdx}
        />
      </div>
    </PublicSectionShell>
  );
}

/* ============================================================================
 * 06.10 Placements — Paginated Strips + Recruiters
 * ========================================================================== */

export function PlacementsPage({ entries }: { entries: Entry[] }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const records = entries.filter((e) => e.published && e.category === 'Placements');
  const recruiterMatch = records
    .map((r) => r.body.match(/Top recruiters include ([^.]+)\./i))
    .find(Boolean);
  const recruiters = recruiterMatch
    ? recruiterMatch[1].split(/,|and/i).map((s) => s.trim()).filter(Boolean)
    : [];

  const safePage = Math.min(page, Math.max(1, Math.ceil(records.length / pageSize)));
  const pageItems = records.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <PublicSectionShell
      sectionName="Placements"
      title="Careers, Internships & Placements"
      subtitle="Published departmental placement records, industry recruiter partners, and weekly readiness clinics."
    >
      <div className="flex flex-col gap-4">
        <PaginationBar
          page={safePage}
          totalItems={records.length}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />

        {/* Compact Mobile Strip List (< md) */}
        <div className="flex flex-col gap-2.5 md:hidden">
          {pageItems.map((r) => (
            <article key={r.id} className="studio-card border border-line bg-surface p-3.5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold text-accent-text">
                  PLC-{String(r.id).padStart(3, '0')}
                </span>
                <Briefcase className="h-3.5 w-3.5 text-muted" />
              </div>
              <h2 className="mt-1 text-sm font-bold text-ink">{r.title}</h2>
              <div className="mt-1">
                <ExpandableText text={r.body} maxChars={140} />
              </div>
            </article>
          ))}
        </div>

        {/* Desktop & Tablet Table (>= md) */}
        <div className="hidden overflow-x-auto rounded-xl border border-line bg-surface shadow-xs md:block">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-line bg-bg font-mono text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Record</th>
                <th className="px-4 py-3">Placement &amp; Internship Update</th>
                <th className="px-4 py-3">Verified Summary (Published CMS)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {pageItems.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3.5 font-mono text-xs font-bold text-accent-text">
                    PLC-{String(r.id).padStart(3, '0')}
                  </td>
                  <td className="px-4 py-3.5 font-bold text-ink">{r.title}</td>
                  <td className="px-4 py-3.5 text-xs leading-relaxed text-muted">{r.body}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {!records.length && <EmptyState message="No verified placement records published yet." />}

        {recruiters.length > 0 && (
          <section className="border-t border-line pt-4">
            <div className="mb-2.5 flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-accent-text" />
              <h2 className="text-xs font-bold uppercase tracking-widest text-muted">
                Recruiting Organizations
              </h2>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {recruiters.map((org) => (
                <div
                  key={org}
                  className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-bold text-ink shadow-xs"
                >
                  {org}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </PublicSectionShell>
  );
}

/* ============================================================================
 * 06.13 Notice Board — Paginated Compact Strip List + Expandable Notice Text
 * ========================================================================== */

export function NoticesPage({ entries }: { entries: Entry[] }) {
  const [query, setQuery] = useState('');
  const [priority, setPriority] = useState<'all' | 'exam' | 'deadline' | 'general'>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [page, setPage] = useState(1);

  const records = entries.filter((e) => e.published && e.category === 'Notices');

  const classifyPriority = (n: Entry) => {
    const t = (n.title + ' ' + n.body).toLowerCase();
    if (t.includes('exam') || t.includes('practical')) return 'exam';
    if (t.includes('deadline') || t.includes('noc') || t.includes('submission')) return 'deadline';
    return 'general';
  };

  const filtered = records
    .filter((n) => {
      if (priority !== 'all' && classifyPriority(n) !== priority) return false;
      return (n.title + ' ' + n.body).toLowerCase().includes(query.toLowerCase());
    })
    .sort((a, b) => (sortOrder === 'newest' ? b.id - a.id : a.id - b.id));

  const pageSize = 5;
  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const copyNotice = async (e: Entry) => {
    try {
      await navigator.clipboard.writeText(`${e.title}\n\n${e.body}`);
      setCopiedId(e.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <PublicSectionShell
      sectionName="Notices"
      title="Official Department Notice Board"
      subtitle="Chronological announcements, practical examination schedules, and academic circulars."
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-[1.5fr_auto_auto]">
          <SearchFilterBar
            value={query}
            onChange={(v) => {
              setQuery(v);
              setPage(1);
            }}
            label="Search notices"
            placeholder="Filter notices by keyword..."
          />
          <select
            aria-label="Filter by notice priority"
            value={priority}
            onChange={(e) => {
              setPriority(e.target.value as any);
              setPage(1);
            }}
            className="min-h-[44px]"
          >
            <option value="all">All Categories</option>
            <option value="exam">Exams &amp; Practicals</option>
            <option value="deadline">Deadlines &amp; NOC</option>
            <option value="general">General Notices</option>
          </select>
          <select
            aria-label="Sort notices"
            value={sortOrder}
            onChange={(e) => {
              setSortOrder(e.target.value as any);
              setPage(1);
            }}
            className="min-h-[44px]"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
          </select>
        </div>

        <PaginationBar page={safePage} totalItems={filtered.length} pageSize={pageSize} onPageChange={setPage} />

        <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {pageItems.map((n, idx) => {
            const pKind = classifyPriority(n);
            return (
              <article
                key={n.id}
                className="grid grid-cols-1 gap-2.5 p-3.5 sm:grid-cols-[110px_1fr_auto] sm:items-start sm:gap-4"
              >
                <div className="flex flex-wrap items-center gap-1.5 sm:flex-col sm:items-start">
                  <span className="font-mono text-xs font-bold text-accent-text">
                    #{String(n.id).padStart(3, '0')}
                  </span>
                  <Badge variant={pKind === 'exam' ? 'danger' : pKind === 'deadline' ? 'warning' : 'soft'}>
                    {pKind}
                  </Badge>
                  {safePage === 1 && idx === 0 && sortOrder === 'newest' && <Badge variant="solid">Latest</Badge>}
                </div>

                <div>
                  <h2 className="text-sm font-bold text-ink sm:text-base">{n.title}</h2>
                  <div className="mt-1">
                    <ExpandableText text={n.body} maxChars={150} />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => copyNotice(n)}
                  className="inline-flex min-h-[40px] items-center gap-1 self-start rounded-lg border border-line bg-bg px-3 py-1.5 text-xs font-semibold text-muted hover:text-ink"
                >
                  {copiedId === n.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </>
                  )}
                </button>
              </article>
            );
          })}
        </div>

        {!filtered.length && (
          <EmptyState
            message="No notices match the selected priority or search filter."
            actionLabel="Reset filters"
            onAction={() => {
              setQuery('');
              setPriority('all');
            }}
          />
        )}
      </div>
    </PublicSectionShell>
  );
}
