import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Download,
  ExternalLink,
  FileText,
  FlaskConical,
  Maximize2,
} from 'lucide-react';
import { Entry, MediaAsset } from '../../types';
import { api } from '../../services/api';
import { formatBytes, parseAcademicDetails } from '../../utils/contentParsers';
import {
  Badge,
  EmptyState,
  GalleryLightbox,
  LightboxItem,
  SearchFilterBar,
} from '../../components/ui/UiPrimitives';
import { PublicSectionShell } from './PublicSectionShell';

interface PublicCourse {
  code: string;
  name: string;
  semester: string;
  credits: number;
}

const PROJECT_IMAGES = [
  '/showcase/project-energy.svg',
  '/showcase/project-devmentor.svg',
  '/showcase/project-medvault.svg',
  '/showcase/project-neuronav.svg',
];

function extractTechTags(text: string): string[] {
  const tags = ['FastAPI', 'React', 'Python', 'MongoDB', 'IoT', 'AI', 'Cloud', 'Graph', 'Docker'];
  const lower = text.toLowerCase();
  const matched = tags.filter((t) => lower.includes(t.toLowerCase()));
  return matched.length ? matched : ['CSE Build'];
}

/* ============================================================================
 * 06.05 Academics Page — Semester Tabs, Real Curriculum Table & Calendar
 * ========================================================================== */

export function AcademicsPage({ entries }: { entries: Entry[] }) {
  const [activeTab, setActiveTab] = useState<'curriculum' | 'calendar' | 'resources'>('curriculum');
  const [semesterFilter, setSemesterFilter] = useState('All');
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const { data: courses = [], isLoading: coursesLoading } = useQuery<PublicCourse[]>({
    queryKey: ['public-curriculum'],
    queryFn: () => api<PublicCourse[]>('public/curriculum'),
  });

  const records = entries.filter((e) => e.published && e.category === 'Academics');
  const semesters = ['All', ...Array.from(new Set(courses.map((c) => c.semester).filter(Boolean)))];
  const visibleCourses =
    semesterFilter === 'All' ? courses : courses.filter((c) => c.semester === semesterFilter);

  const calendarRecords = records.filter((r) =>
    parseAcademicDetails(r.body).type.toLowerCase().includes('calendar')
  );
  const guidelineRecords = records.filter(
    (r) => !parseAcademicDetails(r.body).type.toLowerCase().includes('calendar')
  );

  const lightboxItems: LightboxItem[] = records
    .filter((e) => parseAcademicDetails(e.body).image)
    .map((e) => {
      const ac = parseAcademicDetails(e.body);
      return {
        title: e.title,
        caption: ac.summary,
        imageUrl: ac.image,
        badge: ac.type || 'Academics',
      };
    });

  return (
    <PublicSectionShell
      sectionName="Academics"
      title="Curriculum, Course Catalog & Calendar"
      subtitle="Verified semester course structure, academic schedules, and official PDF evaluation guidelines."
      rightSlot={
        <div className="flex max-w-full flex-wrap rounded-xl border border-line bg-surface p-1" role="tablist">
          {[
            { id: 'curriculum', label: 'Curriculum Table' },
            { id: 'calendar', label: 'Academic Calendar' },
            { id: 'resources', label: 'Syllabus & Guidelines' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                activeTab === tab.id ? 'bg-accent text-white' : 'text-muted hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      }
    >
      {activeTab === 'curriculum' && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Semester filter">
              {semesters.map((sem) => (
                <button
                  key={sem}
                  type="button"
                  role="tab"
                  aria-selected={semesterFilter === sem}
                  onClick={() => setSemesterFilter(sem)}
                  className={`rounded-full border px-3.5 py-1 text-xs font-semibold transition ${
                    semesterFilter === sem
                      ? 'border-accent bg-accent text-white'
                      : 'border-line bg-surface text-muted hover:text-ink'
                  }`}
                >
                  {sem}
                </button>
              ))}
            </div>
            <span className="font-mono text-xs text-muted">
              {visibleCourses.length} courses listed
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-xs">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-line bg-bg font-mono text-xs uppercase text-muted">
                <tr>
                  <th className="px-4 py-3">Course Code</th>
                  <th className="px-4 py-3">Subject Title</th>
                  <th className="px-4 py-3">Semester</th>
                  <th className="px-4 py-3 text-right">Credits</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visibleCourses.map((c) => (
                  <tr key={c.code} className="hover:bg-bg/60">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-accent-text">
                      {c.code}
                    </td>
                    <td className="px-4 py-3 font-bold text-ink">{c.name}</td>
                    <td className="px-4 py-3 text-xs text-muted">{c.semester}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-ink">
                      {c.credits}
                    </td>
                  </tr>
                ))}
                {!coursesLoading && !visibleCourses.length && (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-muted">
                      No curriculum subjects configured for this semester yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'calendar' && (
        <div className="flex flex-col gap-6">
          {(calendarRecords.length ? calendarRecords : records).map((e) => {
            const ac = parseAcademicDetails(e.body);
            const lbIdx = ac.image ? lightboxItems.findIndex((i) => i.title === e.title) : -1;
            const summaryItems = ac.summary
              .split('|')
              .map((s) => s.trim())
              .filter(Boolean);

            return (
              <div
                key={e.id}
                className="grid grid-cols-1 gap-6 border-b border-line pb-8 lg:grid-cols-[1.15fr_1fr]"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-accent-text" />
                    <span className="font-mono text-xs font-bold uppercase text-accent-text">
                      {ac.semester || 'Academic Term'} · {ac.updated}
                    </span>
                  </div>
                  <h2 className="mt-2 text-2xl font-bold text-ink">{e.title}</h2>
                  <div className="mt-4 divide-y divide-line border-y border-line">
                    {summaryItems.map((line, i) => (
                      <div key={i} className="flex items-center gap-3 py-3 text-sm">
                        <span className="font-mono text-xs font-bold text-accent-text">
                          0{i + 1}
                        </span>
                        <span className="font-medium text-ink">{line}</span>
                      </div>
                    ))}
                  </div>
                  {ac.pdf && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <a
                        href={ac.pdf}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="studio-btn inline-flex items-center gap-1.5 border border-line bg-surface px-4 py-2 text-xs font-bold text-ink hover:border-accent-text"
                      >
                        View Official PDF <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      <a
                        href={ac.pdf}
                        download
                        className="studio-btn inline-flex items-center gap-1.5 bg-accent px-4 py-2 text-xs font-bold text-white hover:brightness-90"
                      >
                        Download Schedule <Download className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  )}
                </div>

                {ac.image && (
                  <button
                    type="button"
                    onClick={() => lbIdx >= 0 && setLightboxIdx(lbIdx)}
                    className="group relative overflow-hidden rounded-xl border border-line bg-surface text-left shadow-xs"
                  >
                    <img
                      src={ac.image}
                      alt={e.title}
                      className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.02]"
                    />
                    <span className="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-lg bg-slate-900/80 px-2.5 py-1 text-xs font-bold text-white">
                      <Maximize2 className="h-3.5 w-3.5" /> Expand Preview
                    </span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {activeTab === 'resources' && (
        <div className="divide-y divide-line border-y border-line">
          {guidelineRecords.map((e) => {
            const ac = parseAcademicDetails(e.body);
            const fileName = ac.pdf ? ac.pdf.split('/').pop() || 'document.pdf' : '';
            const lbIdx = ac.image ? lightboxItems.findIndex((i) => i.title === e.title) : -1;
            return (
              <article
                key={e.id}
                className="grid grid-cols-1 gap-5 py-6 md:grid-cols-[220px_1fr_auto] md:items-center"
              >
                {ac.image ? (
                  <button
                    type="button"
                    onClick={() => lbIdx >= 0 && setLightboxIdx(lbIdx)}
                    className="overflow-hidden rounded-xl border border-line bg-bg"
                  >
                    <img src={ac.image} alt={e.title} className="aspect-[5/2] w-full object-cover" />
                  </button>
                ) : (
                  <div className="grid aspect-[5/2] place-items-center rounded-xl border border-line bg-bg font-mono text-xs font-bold text-accent-text">
                    {ac.type || 'DOCUMENT'}
                  </div>
                )}

                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge>{ac.type || 'Syllabus'}</Badge>
                    {ac.semester && <span className="text-xs font-semibold text-muted">{ac.semester}</span>}
                  </div>
                  <h3 className="mt-1.5 text-lg font-bold text-ink">{e.title}</h3>
                  <p className="mt-1 text-sm text-muted">{ac.summary || e.body}</p>
                </div>

                {ac.pdf && (
                  <div className="flex shrink-0 gap-2">
                    <a
                      href={ac.pdf}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="studio-btn inline-flex items-center gap-1 border border-line bg-surface px-3 py-2 text-xs font-bold text-ink"
                    >
                      View <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <a
                      href={ac.pdf}
                      download={fileName}
                      className="studio-btn inline-flex items-center gap-1 bg-accent px-3 py-2 text-xs font-bold text-white"
                    >
                      PDF <Download className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <GalleryLightbox
        items={lightboxItems}
        activeIndex={lightboxIdx}
        onClose={() => setLightboxIdx(null)}
        onNavigate={setLightboxIdx}
      />
    </PublicSectionShell>
  );
}

/* ============================================================================
 * 06.11 Research Page — Cluster Filter + Publications & Track Directory Table
 * ========================================================================== */

export function ResearchPage({ entries }: { entries: Entry[] }) {
  const [query, setQuery] = useState('');
  const [cluster, setCluster] = useState('All');

  const records = entries.filter((e) => e.published && e.category === 'Research');
  const clusters = ['All', 'AI & Healthcare', 'Cloud & Security', 'Compilers & Analysis'];

  const filtered = records.filter((e) => {
    const text = (e.title + ' ' + e.body).toLowerCase();
    if (cluster === 'AI & Healthcare' && !text.includes('ai')) return false;
    if (cluster === 'Cloud & Security' && !text.includes('security') && !text.includes('cloud')) return false;
    if (cluster === 'Compilers & Analysis' && !text.includes('compiler')) return false;
    return text.includes(query.toLowerCase());
  });

  return (
    <PublicSectionShell
      sectionName="Research"
      title="Research Clusters & Publications Directory"
      subtitle="Faculty-mentored research groups, systems labs, and technical publication tracks."
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1">
            <SearchFilterBar
              value={query}
              onChange={setQuery}
              label="Search research publications"
              placeholder="Search research areas, frameworks, or topics..."
            />
          </div>
          <div className="flex flex-wrap gap-1.5" role="tablist">
            {clusters.map((c) => (
              <button
                key={c}
                type="button"
                role="tab"
                aria-selected={cluster === c}
                onClick={() => setCluster(c)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  cluster === c
                    ? 'border-accent bg-accent text-white'
                    : 'border-line bg-surface text-muted hover:text-ink'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-xs">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-line bg-bg font-mono text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Ref ID</th>
                <th className="px-4 py-3">Research Track / Publication Area</th>
                <th className="px-4 py-3">Focus Abstract</th>
                <th className="px-4 py-3">Faculty Link</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filtered.map((r) => (
                <tr key={r.id} className="hover:bg-bg/50">
                  <td className="px-4 py-4 font-mono text-xs font-bold text-accent-text">
                    RES-{String(r.id).padStart(3, '0')}
                  </td>
                  <td className="px-4 py-4 font-bold text-ink">
                    <div className="flex items-center gap-2">
                      <FlaskConical className="h-4 w-4 shrink-0 text-accent-text" />
                      <span>{r.title}</span>
                    </div>
                  </td>
                  <td className="px-4 py-4 text-xs leading-relaxed text-muted">{r.body}</td>
                  <td className="px-4 py-4">
                    <Link to="/faculty" className="text-xs font-bold text-accent-text hover:underline whitespace-nowrap">
                      Mentors ↗
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {!filtered.length && (
          <EmptyState
            message="No research entries match your filter."
            actionLabel="Reset filters"
            onAction={() => {
              setQuery('');
              setCluster('All');
            }}
          />
        )}
      </div>
    </PublicSectionShell>
  );
}

/* ============================================================================
 * 06.12 Projects Showcase + Deep-Link Project Detail Page (/projects/:id)
 * ========================================================================== */

export function ProjectsPage({ entries }: { entries: Entry[] }) {
  const [techFilter, setTechFilter] = useState('All');
  const [query, setQuery] = useState('');

  const records = entries.filter((e) => e.published && e.category === 'Projects');
  const allTags = ['All', ...Array.from(new Set(records.flatMap((r) => extractTechTags(r.title + ' ' + r.body))))];

  const filtered = records.filter((r) => {
    const tags = extractTechTags(r.title + ' ' + r.body);
    if (techFilter !== 'All' && !tags.includes(techFilter)) return false;
    return (r.title + ' ' + r.body).toLowerCase().includes(query.toLowerCase());
  });

  const featured = filtered[0];
  const rest = filtered.slice(1);

  return (
    <PublicSectionShell
      sectionName="Projects"
      title="Student Innovation & Capstone Showcase"
      subtitle="Inspect software prototypes, distributed platforms, and applied hardware-software builds by CSE teams."
    >
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1">
            <SearchFilterBar
              value={query}
              onChange={setQuery}
              label="Filter projects"
              placeholder="Search student projects or technology..."
            />
          </div>
          <div className="flex flex-wrap gap-1.5" role="tablist">
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                role="tab"
                aria-selected={techFilter === tag}
                onClick={() => setTechFilter(tag)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  techFilter === tag
                    ? 'border-accent bg-accent text-white'
                    : 'border-line bg-surface text-muted hover:text-ink'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        </div>

        {/* Featured Spotlight Project */}
        {featured && (
          <article className="grid grid-cols-1 overflow-hidden rounded-2xl border border-line bg-surface shadow-sm lg:grid-cols-[1.1fr_1fr]">
            <div className="aspect-[16/9] w-full overflow-hidden border-b border-line lg:aspect-auto lg:border-r lg:border-b-0">
              <img
                src={PROJECT_IMAGES[0]}
                alt={featured.title}
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex flex-col justify-between p-6 sm:p-8">
              <div>
                <Badge variant="solid">Featured Capstone</Badge>
                <h2 className="mt-3 text-2xl font-extrabold text-ink">{featured.title}</h2>
                <p className="mt-3 text-sm leading-relaxed text-muted">{featured.body}</p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {extractTechTags(featured.title + ' ' + featured.body).map((t) => (
                    <Badge key={t} variant="outline">{t}</Badge>
                  ))}
                </div>
              </div>
              <Link
                to={`/projects/${featured.id}`}
                className="studio-btn mt-6 inline-flex items-center gap-1.5 self-start bg-accent px-4 py-2 text-xs font-bold text-white hover:brightness-90"
              >
                View Full Architecture <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
          </article>
        )}

        {/* Remaining Projects List */}
        {rest.length > 0 && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {rest.map((p, idx) => {
              const img = PROJECT_IMAGES[(idx + 1) % PROJECT_IMAGES.length];
              return (
                <article
                  key={p.id}
                  className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-xs transition hover:border-accent-text"
                >
                  <img src={img} alt={p.title} className="aspect-[16/9] w-full border-b border-line object-cover" loading="lazy" />
                  <div className="flex flex-1 flex-col p-5">
                    <span className="font-mono text-[11px] font-bold text-accent-text">
                      PROJECT #{p.id}
                    </span>
                    <h3 className="mt-1 text-lg font-bold text-ink">{p.title}</h3>
                    <p className="mt-1.5 flex-1 text-sm text-muted">{p.body}</p>
                    <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                      <div className="flex flex-wrap gap-1">
                        {extractTechTags(p.title + ' ' + p.body).map((t) => (
                          <span key={t} className="rounded bg-bg px-2 py-0.5 font-mono text-[10px] font-bold text-ink">
                            {t}
                          </span>
                        ))}
                      </div>
                      <Link to={`/projects/${p.id}`} className="text-xs font-bold text-accent-text hover:underline">
                        Details →
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {!filtered.length && (
          <EmptyState
            message="No projects match your selected technology filter."
            actionLabel="Reset filters"
            onAction={() => {
              setQuery('');
              setTechFilter('All');
            }}
          />
        )}
      </div>
    </PublicSectionShell>
  );
}

export function ProjectDetailPage({ entries }: { entries: Entry[] }) {
  const { id } = useParams();
  const numericId = Number(id);
  const allProjects = entries.filter((e) => e.published && e.category === 'Projects');
  const idx = allProjects.findIndex((p) => p.id === numericId);
  const project = idx >= 0 ? allProjects[idx] : undefined;

  if (!project) {
    return (
      <div className="mx-auto my-12 max-w-md text-center">
        <EmptyState title="Project not found" message="The requested project record does not exist or is unpublished." />
        <Link to="/projects" className="mt-4 inline-block text-sm font-bold text-accent-text hover:underline">
          ← Back to Projects
        </Link>
      </div>
    );
  }

  const tags = extractTechTags(project.title + ' ' + project.body);
  const img = PROJECT_IMAGES[idx % PROJECT_IMAGES.length];

  return (
    <div className="flex flex-col gap-8">
      <Link to="/projects" className="inline-flex items-center gap-1.5 text-xs font-bold text-accent-text hover:underline">
        <ArrowLeft className="h-3.5 w-3.5" /> All Student Projects
      </Link>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.2fr_0.9fr]">
        <div>
          <span className="font-mono text-xs font-bold text-accent-text">CAPSTONE PROJECT #{project.id}</span>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-ink sm:text-5xl">
            {project.title}
          </h1>
          <p className="mt-5 text-base leading-relaxed text-muted">{project.body}</p>

          <div className="mt-6 flex flex-wrap gap-2">
            {tags.map((t) => (
              <Badge key={t} variant="soft">{t}</Badge>
            ))}
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 border-t border-line pt-6 sm:grid-cols-2">
            <div>
              <span className="font-mono text-[10px] font-bold uppercase text-muted">DEPARTMENT</span>
              <p className="mt-1 text-sm font-bold text-ink">Computer Science &amp; Engineering</p>
            </div>
            <div>
              <span className="font-mono text-[10px] font-bold uppercase text-muted">VERIFICATION STATUS</span>
              <p className="mt-1 text-sm font-bold text-emerald-600 dark:text-emerald-400">Published Showcase</p>
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
          <img src={img} alt={project.title} className="w-full object-cover" />
          <div className="border-t border-line p-4 text-xs text-muted">
            Architecture preview diagram for <strong className="text-ink">{project.title}</strong>.
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 06.14 Downloads Page — Resource Table with Metadata & Download Actions
 * ========================================================================== */

export function DownloadsPage({ entries }: { entries: Entry[] }) {
  const [query, setQuery] = useState('');
  const [sourceTab, setSourceTab] = useState<'all' | 'files' | 'forms'>('all');

  const { data: uploadedMedia = [] } = useQuery<MediaAsset[]>({
    queryKey: ['public-media'],
    queryFn: () => api<MediaAsset[]>('media'),
  });

  const cmsRecords = entries.filter((e) => e.published && e.category === 'Downloads');
  const q = query.toLowerCase();

  const fileRows = uploadedMedia
    .filter((m) => (m.title + ' ' + m.original_name + ' ' + m.kind).toLowerCase().includes(q))
    .map((m) => ({
      id: `file-${m.media_id}`,
      title: m.title,
      description: m.original_name,
      category: m.kind.toUpperCase(),
      size: formatBytes(m.size_bytes),
      url: m.url,
      downloadName: m.original_name,
      source: 'files' as const,
    }));

  const formRows = cmsRecords
    .filter((e) => (e.title + ' ' + e.body).toLowerCase().includes(q))
    .map((e) => ({
      id: `cms-${e.id}`,
      title: e.title,
      description: e.body,
      category: 'DEPARTMENT FORM / GUIDE',
      size: 'CMS Reference',
      url: '',
      downloadName: '',
      source: 'forms' as const,
    }));

  const rows = [
    ...(sourceTab === 'all' || sourceTab === 'files' ? fileRows : []),
    ...(sourceTab === 'all' || sourceTab === 'forms' ? formRows : []),
  ];

  return (
    <PublicSectionShell
      sectionName="Downloads"
      title="Academic Resource Repository"
      subtitle="Official syllabus booklets, departmental request formats, guidelines, and uploaded files."
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1">
            <SearchFilterBar
              value={query}
              onChange={setQuery}
              label="Search downloads"
              placeholder="Filter forms, syllabus PDFs, or uploaded files..."
            />
          </div>
          <div className="flex gap-1.5" role="tablist">
            {[
              { id: 'all', label: `All (${fileRows.length + formRows.length})` },
              { id: 'files', label: `Files (${fileRows.length})` },
              { id: 'forms', label: `Guides (${formRows.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={sourceTab === t.id}
                onClick={() => setSourceTab(t.id as any)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  sourceTab === t.id
                    ? 'border-accent bg-accent text-white'
                    : 'border-line bg-surface text-muted hover:text-ink'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-xs">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-line bg-bg font-mono text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Document / Resource</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Size / Type</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-bg/50">
                  <td className="px-4 py-4">
                    <div className="flex items-start gap-2.5">
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" />
                      <div>
                        <div className="font-bold text-ink">{row.title}</div>
                        <p className="mt-0.5 text-xs text-muted">{row.description}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-4">
                    <Badge variant="outline">{row.category}</Badge>
                  </td>
                  <td className="px-4 py-4 font-mono text-xs text-muted">{row.size}</td>
                  <td className="px-4 py-4 text-right">
                    {row.url ? (
                      <a
                        href={row.url}
                        download={row.downloadName}
                        className="studio-btn inline-flex items-center gap-1 bg-accent px-3 py-1.5 text-xs font-bold text-white hover:brightness-90"
                      >
                        <Download className="h-3.5 w-3.5" /> Download
                      </a>
                    ) : (
                      <Link
                        to="/academics"
                        className="text-xs font-bold text-accent-text hover:underline"
                      >
                        Academic Cell ↗
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {!rows.length && (
          <EmptyState
            message="No downloadable resources match your search."
            actionLabel="Reset search"
            onAction={() => setQuery('')}
          />
        )}
      </div>
    </PublicSectionShell>
  );
}
