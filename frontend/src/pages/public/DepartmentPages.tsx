import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  Building2,
  ChevronDown,
  Clock,
  GraduationCap,
  LayoutGrid,
  Mail,
  MapPin,
  Phone,
  Send,
  Table2,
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
  EmptyState,
  ModalDialog,
  SearchFilterBar,
  StatusAlert,
} from '../../components/ui/UiPrimitives';
import { PublicSectionShell } from './PublicSectionShell';

/* ============================================================================
 * 06.02 About Page — Editorial Storytelling + Split Vision/Mission + Timeline
 * ========================================================================== */

export function AboutPage({ entries }: { entries: Entry[] }) {
  const records = entries.filter((e) => e.published && e.category === 'About');
  const vmEntry = records.find((e) => {
    const parsed = parseAboutVisionMission(e.body);
    return Boolean(parsed.vision || parsed.mission);
  });
  const vm = vmEntry ? parseAboutVisionMission(vmEntry.body) : { vision: '', mission: '' };
  const narrativeEntries = records.filter((e) => e.id !== vmEntry?.id);

  const milestones = [
    { year: '2012', title: 'Department Established', detail: 'Commenced B.Tech. Computer Science & Engineering program with foundational programming laboratories.' },
    { year: '2018', title: 'Postgraduate & Research Expansion', detail: 'Launched specialized M.Tech. tracks, doctoral mentorship, and ACM/IEEE student chapters.' },
    { year: '2023', title: 'AI, Cloud & Security CoE', detail: 'Deployed multi-GPU deep learning compute nodes, Docker/Kubernetes lab clusters, and cybersecurity sandboxes.' },
    { year: '2026', title: 'Unified Digital Academic Portal', detail: 'Consolidated CMS publishing, structured attendance/timetables, and academic workflows under CSE-PORTAL.' },
  ];

  return (
    <PublicSectionShell
      sectionName="About"
      title="Department Heritage & Direction"
      subtitle="Blending foundational computing theory, systems engineering discipline, and industry-connected research since 2012."
    >
      <div className="flex flex-col gap-12">
        {/* Horizontal Facts Strip (Typographic, not boxed grid) */}
        <dl className="grid grid-cols-2 gap-6 border-b border-line pb-8 sm:grid-cols-4">
          {[
            { k: 'DEGREE PROGRAMS', v: 'B.Tech · M.Tech · Ph.D.' },
            { k: 'CORE SPECIALIZATIONS', v: 'AI, Distributed Cloud, Security' },
            { k: 'TEACHING METHODOLOGY', v: 'Outcome-Based Education (OBE)' },
            { k: 'STUDENT CHAPTERS', v: 'IEEE & ACM Active Chapters' },
          ].map((fact) => (
            <div key={fact.k}>
              <dt className="font-mono text-[10px] font-bold uppercase tracking-widest text-accent-text">
                {fact.k}
              </dt>
              <dd className="mt-1 text-sm font-bold text-ink">{fact.v}</dd>
            </div>
          ))}
        </dl>

        {/* Department Overview Narrative */}
        {narrativeEntries.length > 0 && (
          <section className="grid grid-cols-1 gap-8 lg:grid-cols-[0.9fr_1.4fr]">
            <div>
              <span className="font-mono text-xs font-bold uppercase tracking-widest text-accent-text">
                OUR IDENTITY
              </span>
              <h2 className="mt-2 text-2xl font-extrabold text-ink sm:text-3xl">
                {narrativeEntries[0].title}
              </h2>
            </div>
            <div className="space-y-4 text-base leading-relaxed text-muted">
              {narrativeEntries.map((item) => (
                <p key={item.id} className="whitespace-pre-wrap">
                  {item.body}
                </p>
              ))}
            </div>
          </section>
        )}

        {/* Vision & Mission Editorial Split */}
        {(vm.vision || vm.mission) && (
          <section className="grid grid-cols-1 divide-y divide-line border-y border-line md:grid-cols-2 md:divide-x md:divide-y-0">
            <div className="py-8 md:pr-10">
              <span className="font-mono text-xs font-bold uppercase tracking-widest text-accent-text">
                01 // VISION STATEMENT
              </span>
              <p className="mt-3 text-xl font-bold leading-relaxed text-ink sm:text-2xl">
                {vm.vision}
              </p>
            </div>
            <div className="py-8 md:pl-10">
              <span className="font-mono text-xs font-bold uppercase tracking-widest text-accent-text">
                02 // DEPARTMENT MISSION
              </span>
              <p className="mt-3 text-base leading-relaxed text-muted sm:text-lg">
                {vm.mission}
              </p>
            </div>
          </section>
        )}

        {/* Interactive Milestones Track */}
        <section>
          <span className="font-mono text-xs font-bold uppercase tracking-widest text-accent-text">
            CHRONOLOGY // 2012–2026
          </span>
          <h2 className="mt-1 mb-6 text-2xl font-extrabold text-ink">Department Milestones</h2>
          <ol className="relative space-y-6 border-l-2 border-line pl-6">
            {milestones.map((m) => (
              <li key={m.year} className="relative">
                <span
                  aria-hidden="true"
                  className="absolute -left-[31px] top-1.5 h-3.5 w-3.5 rounded-full border-2 border-accent bg-surface"
                />
                <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-6">
                  <span className="shrink-0 font-mono text-sm font-extrabold text-accent-text">
                    {m.year}
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-ink">{m.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{m.detail}</p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Objectives */}
        <section className="border-t border-line pt-8">
          <h2 className="mb-6 text-xl font-extrabold text-ink">Program Educational Objectives (PEOs)</h2>
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            {[
              { no: 'PEO 01', title: 'Core Systems & Algorithmic Rigor', text: 'Analyze and build scalable software grounded in operating systems, databases, networks, and algorithmic design.' },
              { no: 'PEO 02', title: 'Applied Research & Innovation', text: 'Translate theory into deployable prototypes across Artificial Intelligence, Cloud Architecture, and Cybersecurity.' },
              { no: 'PEO 03', title: 'Engineering Ethics & Teamwork', text: 'Lead multidisciplinary engineering teams with clarity, responsibility, and lifelong technical learning.' },
            ].map((peo) => (
              <div key={peo.no}>
                <span className="font-mono text-xs font-bold text-accent-text">{peo.no}</span>
                <h3 className="mt-1.5 text-base font-bold text-ink">{peo.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{peo.text}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </PublicSectionShell>
  );
}

/* ============================================================================
 * 06.03 HOD Desk — Executive Portrait + Editorial Letter & Priorities Table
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
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[320px_1fr]">
        {/* Sticky Executive Profile Column */}
        <aside className="self-start lg:sticky lg:top-24">
          <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
            <div className="aspect-[4/3] w-full overflow-hidden bg-gradient-to-br from-secondary to-accent">
              {hodInfo?.photo ? (
                <img
                  src={hodInfo.photo}
                  alt={hodFaculty?.title || 'Head of Department'}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="grid h-full w-full place-items-center font-mono text-4xl font-black text-white">
                  {getInitials(hodFaculty?.title || 'HOD')}
                </div>
              )}
            </div>
            <div className="p-5">
              <Badge variant="solid">Head of Department</Badge>
              <h2 className="mt-2.5 text-xl font-extrabold text-ink">
                {hodFaculty?.title || 'Dr. A. R. Deshmukh'}
              </h2>
              <p className="mt-1 text-xs font-semibold text-accent-text">
                {hodInfo?.qualification || 'Ph.D. (CSE) · M.Tech.'}
              </p>

              <dl className="mt-4 space-y-2 border-t border-line pt-4 text-xs text-muted">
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
                {hodInfo?.phone && (
                  <a href={`tel:${hodInfo.phone}`} className="flex items-center gap-2 hover:text-accent-text">
                    <Phone className="h-3.5 w-3.5 text-accent-text" />
                    <span>{hodInfo.phone}</span>
                  </a>
                )}
              </dl>
            </div>
          </div>
        </aside>

        {/* Executive Editorial Letter */}
        <article className="flex flex-col gap-8">
          {messages.map((m) => (
            <div key={m.id} className="border-b border-line pb-8">
              <span className="font-mono text-xs font-bold uppercase tracking-widest text-accent-text">
                OFFICIAL STATEMENT // #{String(m.id).padStart(3, '0')}
              </span>
              <h2 className="mt-2 text-2xl font-extrabold text-ink sm:text-3xl">{m.title}</h2>
              <p className="mt-5 max-w-3xl whitespace-pre-wrap text-base leading-8 text-muted">
                {m.body}
              </p>
            </div>
          ))}

          {!messages.length && (
            <EmptyState message="No official HOD messages published at the moment." />
          )}

          {/* Priorities Matrix Table */}
          <div>
            <h3 className="mb-4 text-lg font-extrabold text-ink">Department Strategic Priorities</h3>
            <div className="overflow-x-auto rounded-xl border border-line bg-surface">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-line bg-bg font-mono text-xs uppercase text-muted">
                  <tr>
                    <th className="px-4 py-3">Focus Area</th>
                    <th className="px-4 py-3">Core Objective</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  <tr>
                    <td className="px-4 py-3 font-bold text-ink">Systems &amp; Core Computing</td>
                    <td className="px-4 py-3 text-muted">Maintain deep grounding in OS, DBMS, Networking, and Algorithms alongside modern toolchains.</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-bold text-ink">Research &amp; Open Source</td>
                    <td className="px-4 py-3 text-muted">Guide undergraduate and postgraduate teams toward peer-reviewed publications and live engineering builds.</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-bold text-ink">Industry Collaboration</td>
                    <td className="px-4 py-3 text-muted">Expand summer internship cohorts, capstone reviews, and applied labs with technical mentors.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </article>
      </div>
    </PublicSectionShell>
  );
}

/* ============================================================================
 * 06.04 Faculty Page — Searchable Directory (List View / Table View Toggle)
 * ========================================================================== */

export function FacultyPage({ entries }: { entries: Entry[] }) {
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'All' | 'Professor & HOD' | 'Associate' | 'Assistant'>('All');
  const [viewMode, setViewMode] = useState<'directory' | 'table'>('directory');
  const [selectedFaculty, setSelectedFaculty] = useState<Entry | null>(null);

  const records = entries.filter((e) => e.published && e.category === 'Faculty');
  const filtered = records.filter((e) => {
    const info = parseFacultyDetails(e.body);
    if (roleFilter === 'Professor & HOD' && !info.designation.toLowerCase().includes('professor &')) return false;
    if (roleFilter === 'Associate' && !info.designation.toLowerCase().includes('associate')) return false;
    if (roleFilter === 'Assistant' && !info.designation.toLowerCase().includes('assistant')) return false;
    return (e.title + ' ' + e.body).toLowerCase().includes(query.toLowerCase());
  });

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
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              viewMode === 'directory' ? 'bg-accent text-white' : 'text-muted hover:text-ink'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" /> Directory
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              viewMode === 'table' ? 'bg-accent text-white' : 'text-muted hover:text-ink'
            }`}
          >
            <Table2 className="h-3.5 w-3.5" /> Table View
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        {/* Search & Designation Tabs */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1">
            <SearchFilterBar
              value={query}
              onChange={setQuery}
              label="Search faculty directory"
              placeholder="Search by name, qualification, or specialization..."
            />
          </div>
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by designation">
            {(['All', 'Professor & HOD', 'Associate', 'Assistant'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={roleFilter === tab}
                onClick={() => setRoleFilter(tab)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  roleFilter === tab
                    ? 'border-accent bg-accent text-white'
                    : 'border-line bg-surface text-muted hover:text-ink'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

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
                {filtered.map((e) => {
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
                          className="text-xs font-bold text-accent-text hover:underline"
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
          <div className="divide-y divide-line border-y border-line">
            {filtered.map((e) => {
              const info = parseFacultyDetails(e.body);
              return (
                <article
                  key={e.id}
                  className="grid grid-cols-1 gap-6 py-6 md:grid-cols-[110px_1fr_240px] md:items-start"
                >
                  <div className="h-24 w-24 overflow-hidden rounded-2xl border border-line bg-bg shadow-xs">
                    {info.photo ? (
                      <img src={info.photo} alt={e.title} className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <div className="grid h-full w-full place-items-center bg-accent font-mono text-xl font-bold text-white">
                        {getInitials(e.title)}
                      </div>
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-bold text-ink">{e.title}</h2>
                      {info.designation && <Badge variant="soft">{info.designation}</Badge>}
                    </div>
                    {info.qualification && (
                      <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-accent-text">
                        <GraduationCap className="h-4 w-4" />
                        {info.qualification}
                      </p>
                    )}
                    {info.bio && <p className="mt-2 text-sm leading-relaxed text-muted">{info.bio}</p>}

                    {info.specialization.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {info.specialization.map((spec) => (
                          <button
                            key={spec}
                            type="button"
                            onClick={() => setQuery(spec)}
                            className="rounded-md border border-line bg-surface px-2.5 py-0.5 text-xs font-medium text-ink hover:border-accent-text hover:text-accent-text"
                          >
                            {spec}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-4 text-xs">
                    {info.experience && (
                      <div className="flex justify-between">
                        <span className="text-muted">Experience</span>
                        <strong className="text-ink">{info.experience}</strong>
                      </div>
                    )}
                    {info.publications && (
                      <div className="flex justify-between">
                        <span className="text-muted">Publications</span>
                        <strong className="text-ink">{info.publications}</strong>
                      </div>
                    )}
                    {info.email && (
                      <a href={`mailto:${info.email}`} className="mt-1 inline-flex items-center gap-1.5 truncate font-semibold text-accent-text hover:underline">
                        <Mail className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{info.email}</span>
                      </a>
                    )}
                    {info.office && (
                      <span className="inline-flex items-center gap-1.5 text-muted">
                        <MapPin className="h-3.5 w-3.5 shrink-0" /> {info.office}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedFaculty(e)}
                      className="studio-btn mt-1 border border-line bg-bg px-3 py-1.5 text-center font-bold text-ink hover:border-accent-text hover:text-accent-text"
                    >
                      View Full Profile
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
      subtitle="Office directory, student support hours, frequently asked questions, and direct departmental enquiry submission."
    >
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_1.1fr]">
        <div className="flex flex-col gap-6">
          <div className="space-y-4 border-b border-line pb-6">
            <div className="flex items-start gap-3">
              <Building2 className="mt-1 h-5 w-5 text-accent-text" />
              <div>
                <h2 className="text-lg font-bold text-ink">
                  {records[0]?.title || 'CSE Department Office & Academic Desk'}
                </h2>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-muted">
                  {records[0]?.body || '3rd Floor, Academic Block B, Department of Computer Science & Engineering.'}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 pt-2 text-xs text-muted sm:grid-cols-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-accent-text" />
                <span>Mon–Fri · 9:30 AM – 5:00 PM</span>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-accent-text" />
                <span>cse.office@campus.edu</span>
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
                      className="flex w-full items-center justify-between gap-3 py-3.5 text-left text-sm font-bold text-ink"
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

        <div className="studio-card border border-line bg-surface p-6 shadow-xs sm:p-8">
          <h2 className="text-2xl font-bold text-ink">Department Enquiry Form</h2>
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
