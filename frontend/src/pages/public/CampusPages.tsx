import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Briefcase,
  Calendar,
  Check,
  Copy,
  Maximize2,
  Server,
  Trophy,
} from 'lucide-react';
import { Entry, MediaAsset } from '../../types';
import { api } from '../../services/api';
import {
  Badge,
  EmptyState,
  GalleryLightbox,
  LightboxItem,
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
 * 06.06 Infrastructure — Alternating Photography-Led Showcase
 * ========================================================================== */

export function InfrastructurePage({ entries }: { entries: Entry[] }) {
  const records = entries.filter((e) => e.published && e.category === 'Infrastructure');

  return (
    <PublicSectionShell
      sectionName="Infrastructure"
      title="Laboratories & Computing Facilities"
      subtitle="Purpose-built computing studios, multi-GPU inference clusters, networking sandboxes, and robotics workshops."
    >
      <div className="flex flex-col divide-y divide-line border-t border-line">
        {records.map((lab, idx) => {
          const reversed = idx % 2 === 1;
          const img = LAB_VISUALS[idx % LAB_VISUALS.length];
          return (
            <section
              key={lab.id}
              className="grid grid-cols-1 items-center gap-8 py-10 lg:grid-cols-2 lg:gap-12"
            >
              <div className={reversed ? 'lg:order-2' : ''}>
                <div className="overflow-hidden rounded-2xl border border-line shadow-sm">
                  <img src={img} alt={lab.title} className="aspect-[16/9] w-full object-cover" loading="lazy" />
                </div>
              </div>
              <div className={reversed ? 'lg:order-1' : ''}>
                <div className="flex items-center gap-2 font-mono text-xs font-bold text-accent-text">
                  <Server className="h-4 w-4" />
                  <span>FACILITY // LAB 0{idx + 1}</span>
                </div>
                <h2 className="mt-2 text-2xl font-extrabold text-ink sm:text-3xl">{lab.title}</h2>
                <p className="mt-3 text-base leading-relaxed text-muted">{lab.body}</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <Badge variant="outline">Academic Block B</Badge>
                  <Badge variant="soft">Supervised Research Access</Badge>
                </div>
              </div>
            </section>
          );
        })}
        {!records.length && <EmptyState message="No laboratory facilities published yet." />}
      </div>
    </PublicSectionShell>
  );
}

/* ============================================================================
 * 06.07 Achievements — Category Filter + Spotlight + Interactive Timeline
 * ========================================================================== */

export function AchievementsPage({ entries }: { entries: Entry[] }) {
  const [cat, setCat] = useState<'All' | 'Student' | 'Faculty' | 'Competitions'>('All');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const records = entries.filter((e) => e.published && e.category === 'Achievements');
  const filtered = records.filter((e) => {
    const t = (e.title + ' ' + e.body).toLowerCase();
    if (cat === 'Student' && !t.includes('student') && !t.includes('team')) return false;
    if (cat === 'Faculty' && !t.includes('dr.') && !t.includes('prof.')) return false;
    if (cat === 'Competitions' && !t.includes('hackathon') && !t.includes('icpc')) return false;
    return true;
  });

  const activeItem = filtered.find((f) => f.id === selectedId) || filtered[0];

  return (
    <PublicSectionShell
      sectionName="Achievements"
      title="Honors & Department Milestones"
      subtitle="Student hackathon wins, ACM ICPC regional qualifications, and faculty peer-reviewed awards."
      rightSlot={
        <div className="flex flex-wrap gap-1.5" role="tablist">
          {(['All', 'Student', 'Faculty', 'Competitions'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={cat === tab}
              onClick={() => setCat(tab)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                cat === tab ? 'border-accent bg-accent text-white' : 'border-line bg-surface text-muted'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      }
    >
      {filtered.length ? (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.2fr_1fr]">
          {/* Interactive Timeline */}
          <ol className="relative space-y-4 border-l-2 border-line pl-6">
            {filtered.map((item) => {
              const selected = activeItem?.id === item.id;
              return (
                <li key={item.id} className="relative">
                  <span
                    aria-hidden="true"
                    className={`absolute -left-[33px] top-4 grid h-5 w-5 place-items-center rounded-full border-2 ${
                      selected
                        ? 'border-accent bg-accent text-white'
                        : 'border-line bg-surface text-muted'
                    }`}
                  >
                    <Trophy className="h-2.5 w-2.5" />
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`studio-card w-full border p-4 text-left transition ${
                      selected
                        ? 'border-accent bg-accent/8 shadow-xs'
                        : 'border-line bg-surface hover:border-accent-text'
                    }`}
                  >
                    <span className="font-mono text-[11px] font-bold text-accent-text">
                      MILESTONE #{String(item.id).padStart(3, '0')}
                    </span>
                    <h3 className="mt-1 text-base font-bold text-ink">{item.title}</h3>
                  </button>
                </li>
              );
            })}
          </ol>

          {/* Detail Spotlight Pane */}
          {activeItem && (
            <aside className="studio-card self-start border border-line bg-surface p-6 shadow-sm lg:sticky lg:top-24">
              <Badge variant="solid">Selected Highlight</Badge>
              <h2 className="mt-3 text-2xl font-extrabold text-ink">{activeItem.title}</h2>
              <p className="mt-3 text-sm leading-relaxed text-muted">{activeItem.body}</p>
            </aside>
          )}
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
 * 06.08 Events — Calendar Matrix + Event Agenda & Detail View
 * ========================================================================== */

export function EventsPage({ entries }: { entries: Entry[] }) {
  const records = entries.filter((e) => e.published && e.category === 'Events');
  const [selectedId, setSelectedId] = useState<number | null>(records[0]?.id ?? null);
  const activeEvent = records.find((e) => e.id === selectedId) || records[0];

  // Visual Calendar Dates pinned to sample department slots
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
          className="studio-btn inline-flex items-center gap-1.5 bg-accent px-4 py-2 text-xs font-bold text-white hover:brightness-90"
        >
          Student Event Registration →
        </Link>
      }
    >
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[310px_1fr]">
        {/* Interactive Calendar Widget */}
        <aside className="studio-card self-start border border-line bg-surface p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <span className="font-mono text-xs font-bold uppercase text-ink">Academic Term Calendar</span>
            <Calendar className="h-4 w-4 text-accent-text" />
          </div>
          <div className="grid grid-cols-7 gap-1 text-center font-mono text-[10px] font-bold text-muted">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, idx) => (
              <div key={idx} className="py-1">{d}</div>
            ))}
            {days.map((day) => {
              const marked = highlightedDays.has(day);
              return (
                <div
                  key={day}
                  className={`rounded-md py-1.5 text-xs ${
                    marked ? 'bg-accent font-bold text-white' : 'bg-bg text-ink'
                  }`}
                >
                  {day}
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[11px] text-muted">
            Highlighted dates mark active departmental hackathons, talks, and lab sprints.
          </p>
        </aside>

        {/* Split Agenda + Selected Detail View */}
        <div className="flex flex-col gap-6">
          <div className="divide-y divide-line border-y border-line">
            {records.map((ev) => {
              const isSelected = activeEvent?.id === ev.id;
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setSelectedId(ev.id)}
                  className={`flex w-full items-center justify-between gap-4 px-3 py-4 text-left transition ${
                    isSelected ? 'bg-accent/8' : 'hover:bg-surface/70'
                  }`}
                >
                  <div className="min-w-0">
                    <span className="font-mono text-[11px] font-bold text-accent-text">
                      EVENT #{String(ev.id).padStart(3, '0')}
                    </span>
                    <h3 className="text-base font-bold text-ink">{ev.title}</h3>
                  </div>
                  <Badge variant={isSelected ? 'solid' : 'outline'}>
                    {isSelected ? 'Viewing' : 'Inspect'}
                  </Badge>
                </button>
              );
            })}
          </div>

          {activeEvent && (
            <article className="studio-card border border-line bg-surface p-6 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="solid">Event Details</Badge>
                <span className="font-mono text-xs text-muted">Ref #{activeEvent.id}</span>
              </div>
              <h2 className="mt-3 text-2xl font-extrabold text-ink">{activeEvent.title}</h2>
              <p className="mt-3 text-sm leading-relaxed text-muted">{activeEvent.body}</p>
              <div className="mt-5 flex flex-wrap gap-3 border-t border-line pt-4">
                <Link
                  to="/portal"
                  className="studio-btn bg-accent px-4 py-2 text-xs font-bold text-white hover:brightness-90"
                >
                  Register via Student Portal →
                </Link>
              </div>
            </article>
          )}

          {!records.length && <EmptyState message="No events scheduled right now." />}
        </div>
      </div>
    </PublicSectionShell>
  );
}

/* ============================================================================
 * 06.09 Gallery — Masonry Layout, Albums & Accessible Lightbox
 * ========================================================================== */

export function GalleryPage({ entries }: { entries: Entry[] }) {
  const [albumFilter, setAlbumFilter] = useState('All');
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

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

  return (
    <PublicSectionShell
      sectionName="Gallery"
      title="Campus Masonry Gallery"
      subtitle="Curated department showcase albums across hackathons, student orientations, and research symposiums."
      rightSlot={
        <div className="flex flex-wrap gap-1.5" role="tablist">
          {albums.map((alb) => (
            <button
              key={alb}
              type="button"
              role="tab"
              aria-selected={albumFilter === alb}
              onClick={() => setAlbumFilter(alb)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                albumFilter === alb ? 'border-accent bg-accent text-white' : 'border-line bg-surface text-muted'
              }`}
            >
              {alb}
            </button>
          ))}
        </div>
      }
    >
      {/* True Masonry Columns */}
      <div className="columns-1 gap-4 space-y-4 sm:columns-2 lg:columns-3">
        {visible.map((item, idx) => (
          <button
            key={`${item.title}-${idx}`}
            type="button"
            onClick={() => setLightboxIdx(idx)}
            className="group relative block w-full break-inside-avoid overflow-hidden rounded-2xl border border-line bg-surface text-left shadow-xs transition hover:border-accent-text hover:shadow-md"
          >
            {item.imageUrl && (
              <img
                src={item.imageUrl}
                alt={item.title}
                loading="lazy"
                className="w-full object-cover transition duration-300 group-hover:scale-[1.03]"
              />
            )}
            <div className="p-4">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="soft">{item.album}</Badge>
                <Maximize2 className="h-3.5 w-3.5 text-muted group-hover:text-accent-text" />
              </div>
              <h2 className="mt-2 text-base font-bold text-ink">{item.title}</h2>
              {item.caption && <p className="mt-1 text-xs leading-relaxed text-muted">{item.caption}</p>}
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
    </PublicSectionShell>
  );
}

/* ============================================================================
 * 06.10 Placements — Verified Records Table, Recruiters & Training Drives
 * ========================================================================== */

export function PlacementsPage({ entries }: { entries: Entry[] }) {
  const records = entries.filter((e) => e.published && e.category === 'Placements');
  const recruiterMatch = records
    .map((r) => r.body.match(/Top recruiters include ([^.]+)\./i))
    .find(Boolean);
  const recruiters = recruiterMatch
    ? recruiterMatch[1].split(/,|and/i).map((s) => s.trim()).filter(Boolean)
    : [];

  return (
    <PublicSectionShell
      sectionName="Placements"
      title="Careers, Internships & Placements"
      subtitle="Published departmental placement records, industry recruiter partners, and weekly readiness clinics."
    >
      <div className="flex flex-col gap-10">
        {/* Verified Placement Announcements Table */}
        <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-xs">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-line bg-bg font-mono text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Record</th>
                <th className="px-4 py-3">Placement &amp; Internship Update</th>
                <th className="px-4 py-3">Verified Summary (Published CMS)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {records.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-4 font-mono text-xs font-bold text-accent-text">
                    PLC-{String(r.id).padStart(3, '0')}
                  </td>
                  <td className="px-4 py-4 font-bold text-ink">{r.title}</td>
                  <td className="px-4 py-4 text-xs leading-relaxed text-muted">{r.body}</td>
                </tr>
              ))}
              {!records.length && (
                <tr>
                  <td colSpan={3} className="px-4 py-6 text-center text-muted">
                    No verified placement records published yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Participating Recruiters Strip (derived strictly from published CMS records) */}
        {recruiters.length > 0 && (
          <section className="border-t border-line pt-6">
            <div className="mb-3 flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-accent-text" />
              <h2 className="text-lg font-bold text-ink">Reported Hiring Organizations</h2>
            </div>
            <div className="flex flex-wrap gap-3">
              {recruiters.map((org) => (
                <div
                  key={org}
                  className="rounded-xl border border-line bg-surface px-4 py-2.5 text-xs font-bold text-ink"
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
 * 06.13 Notice Board — Priority + Date/Order Filters & Official Ledger Table
 * ========================================================================== */

export function NoticesPage({ entries }: { entries: Entry[] }) {
  const [query, setQuery] = useState('');
  const [priority, setPriority] = useState<'all' | 'exam' | 'deadline' | 'general'>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [copiedId, setCopiedId] = useState<number | null>(null);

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
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[1.5fr_auto_auto]">
          <SearchFilterBar
            value={query}
            onChange={setQuery}
            label="Search notices"
            placeholder="Filter notices by keyword..."
          />
          <select
            aria-label="Filter by notice priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as any)}
          >
            <option value="all">All Categories</option>
            <option value="exam">Exams &amp; Practicals</option>
            <option value="deadline">Deadlines &amp; NOC</option>
            <option value="general">General Notices</option>
          </select>
          <select
            aria-label="Sort notices"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as any)}
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
          </select>
        </div>

        <div className="divide-y divide-line border-y border-line">
          {filtered.map((n, idx) => {
            const pKind = classifyPriority(n);
            return (
              <article
                key={n.id}
                className="grid grid-cols-1 gap-3 py-4 sm:grid-cols-[110px_1fr_auto] sm:items-start sm:gap-5"
              >
                <div className="flex flex-wrap items-center gap-1.5 sm:flex-col sm:items-start">
                  <span className="font-mono text-xs font-bold text-accent-text">
                    #{String(n.id).padStart(3, '0')}
                  </span>
                  <Badge variant={pKind === 'exam' ? 'danger' : pKind === 'deadline' ? 'warning' : 'soft'}>
                    {pKind}
                  </Badge>
                  {idx === 0 && sortOrder === 'newest' && <Badge variant="solid">Latest</Badge>}
                </div>

                <div>
                  <h2 className="text-base font-bold text-ink">{n.title}</h2>
                  <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-muted">{n.body}</p>
                </div>

                <button
                  type="button"
                  onClick={() => copyNotice(n)}
                  className="inline-flex items-center gap-1 self-start rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-muted hover:text-ink"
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
