import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  FileText,
  History,
  Image as ImageIcon,
  Paperclip,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { ContentRevision, Entry, MediaAsset } from '../../types';
import { api, uploadMediaFile } from '../../services/api';
import { SECTION_DEFS } from '../../routes/sections';
import { formatBytes } from '../../utils/contentParsers';
import {
  Badge,
  ModalDialog,
  PaginationBar,
  StatusAlert,
} from '../../components/ui/UiPrimitives';

interface AdminStudioProps {
  entries: Entry[];
  onRefresh: () => void;
  onError: (msg: string) => void;
}

interface OfficialSource {
  key: string;
  title: string;
  body: string;
  category: string;
  url: string;
  verified_on: string;
  existing_id: number | null;
}

const TEMPLATES: Record<string, string> = {
  Faculty:
    'Designation: Assistant Professor\nHigher Education: M.Tech. (CSE)\nExperience: 6+ Years\nPublications: 10+ Research Papers\nOffice: Block B, Room 310\nPhone: +91 20 2550 7100\nPhoto: /faculty/f1.svg\nSpecialization: AI, Systems, Cloud\nEmail: faculty@campus.edu\nBio: Faculty mentor focusing on core computing systems.',
  Academics:
    'Type: Curriculum\nSemester: Semester VI\nUpdated: April 2026\nImage: /academics/curriculum-preview.svg\nPDF: /academics/btech-cse-curriculum-2026.pdf\nPDF Label: Official Booklet PDF\nSummary: Detailed syllabus, credits, and lab structure.',
};

export function AdminStudio({ entries, onRefresh, onError }: AdminStudioProps) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState('Notices');
  const [editing, setEditing] = useState<number | null>(null);
  const [published, setPublished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [importingSource, setImportingSource] = useState<string | null>(null);

  const [filterSection, setFilterSection] = useState('All');
  const [filterStatus, setFilterStatus] = useState<'all' | 'published' | 'draft'>('all');
  const [search, setSearch] = useState('');
  const [cmsPage, setCmsPage] = useState(1);

  // Media Upload state
  const [mediaTitle, setMediaTitle] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaStatus, setMediaStatus] = useState('');

  // Revisions Modal state
  const [revTargetId, setRevTargetId] = useState<number | null>(null);
  const [revisions, setRevisions] = useState<ContentRevision[]>([]);

  const { data: mediaList = [], refetch: refetchMedia } = useQuery<MediaAsset[]>({
    queryKey: ['studio-media'],
    queryFn: () => api<MediaAsset[]>('media'),
  });
  const officialSources = useQuery<OfficialSource[]>({
    queryKey: ['studio-official-sources'],
    queryFn: () => api<OfficialSource[]>('admin/content/official-sources'),
  });

  async function importOfficialDraft(source: OfficialSource) {
    setImportingSource(source.key);
    onError('');
    try {
      await api('admin/content/official-sources/' + encodeURIComponent(source.key), 'POST');
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not import the draft.');
    } finally {
      await officialSources.refetch();
      setImportingSource(null);
    }
  }

  const sectionOptions = SECTION_DEFS.map((s) => s.name);
  const publishedCount = entries.filter((e) => e.published).length;
  const draftCount = entries.length - publishedCount;

  function resetEditor() {
    setEditing(null);
    setTitle('');
    setBody('');
    setPublished(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    onError('');
    try {
      await api(
        'admin/content' + (editing ? '/' + editing : ''),
        editing ? 'PUT' : 'POST',
        { title, body, category, published }
      );
      resetEditor();
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadMedia(e: React.FormEvent) {
    e.preventDefault();
    if (!mediaFile) return;
    setMediaBusy(true);
    setMediaStatus('');
    onError('');
    try {
      const kind = mediaFile.type === 'application/pdf' ? 'pdf' : 'image';
      const uploaded = await uploadMediaFile(mediaFile, mediaTitle || mediaFile.name, kind);
      setMediaStatus(`Uploaded "${uploaded.title}" -> ${uploaded.url}`);
      setMediaFile(null);
      setMediaTitle('');
      await refetchMedia();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setMediaBusy(false);
    }
  }

  async function openRevisions(id: number) {
    onError('');
    try {
      const list = await api<ContentRevision[]>(`admin/content/${id}/revisions`);
      setRevisions(list);
      setRevTargetId(id);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load revisions');
    }
  }

  async function handleRestore(id: number, rev: number) {
    onError('');
    try {
      await api(`admin/content/${id}/restore/${rev}`, 'POST');
      setRevTargetId(null);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Restore failed');
    }
  }

  const insertUrlIntoBody = (asset: MediaAsset) => {
    const key = asset.mime === 'application/pdf' ? 'PDF' : 'Image';
    setBody((prev) => (prev ? `${prev}\n${key}: ${asset.url}` : `${key}: ${asset.url}`));
  };

  const filtered = entries.filter((e) => {
    if (filterSection !== 'All' && e.category !== filterSection) return false;
    if (filterStatus === 'published' && !e.published) return false;
    if (filterStatus === 'draft' && e.published) return false;
    if (
      search &&
      !(e.title + ' ' + e.body + ' ' + e.category)
        .toLowerCase()
        .includes(search.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-accent-text">
            ADMINISTRATION · CMS v2
          </span>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Content studio &amp; media vault
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge>{entries.length} total</Badge>
          <Badge variant="success">{publishedCount} published</Badge>
          <Badge variant="warning">{draftCount} drafts</Badge>
        </div>
      </div>

      <details className="studio-card border border-line bg-surface px-4">
        <summary className="flex min-h-[44px] cursor-pointer items-center font-semibold">Official TGPCET sources</summary>
        {officialSources.isError && <p className="pb-3 text-sm text-muted">Source previews could not be loaded.</p>}
        {officialSources.isPending && <p className="pb-3 text-sm text-muted">Loading source previews…</p>}
        <ul className="divide-y divide-line">
          {officialSources.data?.map((source) => (
            <li key={source.key} className="grid gap-2 py-3 sm:grid-cols-[1fr_auto]">
              <div>
                <h3 className="font-semibold">{source.title}</h3>
                <p className="whitespace-pre-line text-sm text-muted">{source.body}</p>
                <a href={source.url} className="text-sm text-accent-text underline">
                  TGPCET CSE · Verified {source.verified_on}
                </a>
              </div>
              <button
                type="button"
                disabled={source.existing_id !== null || importingSource !== null}
                onClick={() => void importOfficialDraft(source)}
                className="studio-btn min-h-[44px] self-center border border-line px-3 text-sm disabled:opacity-60"
              >
                {source.existing_id !== null ? 'In Content Studio' : importingSource === source.key ? 'Importing…' : 'Import draft'}
              </button>
            </li>
          ))}
        </ul>
      </details>

      {/* Editor + Media Library Split */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.25fr_1fr]">
        <form
          onSubmit={handleSubmit}
          className="studio-card flex flex-col gap-4 border border-line bg-surface p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-bold text-ink">
              {editing ? `Editing entry #${editing}` : 'Create new entry'}
            </h3>
            <div className="flex items-center gap-2">
              {TEMPLATES[category] && !editing && (
                <button
                  type="button"
                  onClick={() => setBody(TEMPLATES[category])}
                  className="rounded-lg border border-line bg-bg px-2.5 py-1 text-xs font-semibold text-accent-text hover:border-accent-text"
                >
                  Insert {category} Template
                </button>
              )}
              {editing && <Badge variant="solid">Edit Mode</Badge>}
            </div>
          </div>

          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
            Section
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {sectionOptions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
            Title
            <input
              required
              maxLength={200}
              placeholder="Enter announcement or section title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
            Content
            <textarea
              required
              maxLength={20000}
              rows={6}
              placeholder="Write content or structured Key: Value fields..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </label>

          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink">
            <input
              type="checkbox"
              checked={published}
              onChange={(e) => setPublished(e.target.checked)}
              className="h-4 w-4 accent-accent"
            />
            <span>Publish immediately to public website</span>
          </label>

          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              disabled={busy}
              className="studio-btn bg-accent px-5 py-2.5 text-sm font-bold text-white transition hover:brightness-90 disabled:opacity-60"
            >
              {busy ? 'Saving...' : editing ? 'Update entry' : 'Create entry'}
            </button>
            <button
              type="button"
              onClick={resetEditor}
              className="studio-btn border border-line bg-surface px-5 py-2.5 text-sm font-semibold text-ink transition hover:border-accent-text hover:text-accent-text"
            >
              Clear
            </button>
          </div>
        </form>

        {/* Media Upload & Picker */}
        <div className="studio-card flex flex-col gap-4 border border-line bg-surface p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Paperclip className="h-4 w-4 text-accent-text" />
              <h3 className="text-lg font-bold text-ink">Media &amp; PDF Uploader</h3>
            </div>
            <Badge>{mediaList.length} files</Badge>
          </div>

          <StatusAlert kind="success" message={mediaStatus} onClose={() => setMediaStatus('')} />

          <form onSubmit={handleUploadMedia} className="flex flex-col gap-3 rounded-xl border border-line bg-bg p-4">
            <input
              placeholder="Document or photo title (optional)"
              value={mediaTitle}
              onChange={(e) => setMediaTitle(e.target.value)}
              className="text-xs"
            />
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.pdf"
              onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
              className="text-xs"
            />
            <button
              type="submit"
              disabled={!mediaFile || mediaBusy}
              className="studio-btn inline-flex items-center justify-center gap-1.5 bg-accent px-4 py-2 text-xs font-bold text-white hover:brightness-90 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {mediaBusy ? 'Uploading...' : 'Upload Image / PDF (max 10 MB)'}
            </button>
          </form>

          <div className="flex max-h-60 flex-col gap-2 overflow-y-auto pr-1">
            {mediaList.map((asset) => (
              <div
                key={asset.media_id}
                className="flex items-center justify-between gap-2 rounded-xl border border-line bg-bg px-3 py-2 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  {asset.mime.startsWith('image/') ? (
                    <ImageIcon className="h-4 w-4 shrink-0 text-accent-text" />
                  ) : (
                    <FileText className="h-4 w-4 shrink-0 text-red-500" />
                  )}
                  <div className="min-w-0">
                    <div className="truncate font-bold text-ink">{asset.title}</div>
                    <div className="truncate font-mono text-[10px] text-muted">
                      {formatBytes(asset.size_bytes)} · {asset.url}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => insertUrlIntoBody(asset)}
                    className="rounded border border-line bg-surface px-2 py-1 font-semibold text-accent-text hover:border-accent-text"
                  >
                    + Insert
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${asset.title}`}
                    onClick={async () => {
                      if (!confirm(`Delete uploaded asset "${asset.title}"?`)) return;
                      await api(`media/${asset.media_id}`, 'DELETE');
                      await refetchMedia();
                    }}
                    className="rounded p-1 text-red-600 hover:bg-red-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
            {!mediaList.length && (
              <p className="text-xs text-muted">No files uploaded to Media Library yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-[1.5fr_1fr_1fr]">
        <input
          type="search"
          aria-label="Filter content entries"
          className="col-span-2 min-h-[44px] min-w-0 py-1.5 md:col-span-1"
          placeholder="Search entries..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Filter by section"
          className="compact-filter-select"
          value={filterSection}
          onChange={(e) => setFilterSection(e.target.value)}
        >
          <option value="All">All sections</option>
          {sectionOptions.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by status"
          className="compact-filter-select"
          value={filterStatus}
          onChange={(e) =>
            setFilterStatus(e.target.value as 'all' | 'published' | 'draft')
          }
        >
          <option value="all">All statuses</option>
          <option value="published">Published only</option>
          <option value="draft">Drafts only</option>
        </select>
      </div>

      <PaginationBar
        page={Math.min(cmsPage, Math.max(1, Math.ceil(filtered.length / 6)))}
        totalItems={filtered.length}
        pageSize={6}
        onPageChange={setCmsPage}
      />

      {/* Entries Grid */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
        {filtered.slice((cmsPage - 1) * 6, cmsPage * 6).map((e) => (
          <article
            key={e.id}
            className="studio-card flex flex-col border border-line bg-surface p-5 shadow-xs transition hover:border-accent/50"
          >
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <Badge variant={e.published ? 'solid' : 'soft'}>
                {e.category} · {e.published ? 'Published' : 'Draft'}
              </Badge>
              <span className="font-mono text-[11px] font-bold text-muted">#{e.id}</span>
            </div>
            <h3 className="mb-1.5 text-lg font-bold text-ink">{e.title}</h3>
            <p className="mb-4 flex-1 whitespace-pre-wrap text-sm leading-relaxed text-muted">
              {e.body}
            </p>
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3.5">
              <button
                type="button"
                onClick={() => {
                  setEditing(e.id);
                  setTitle(e.title);
                  setBody(e.body);
                  setCategory(e.category);
                  setPublished(e.published);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="studio-btn bg-accent px-3.5 py-1.5 text-xs font-bold text-white transition hover:brightness-90"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => openRevisions(e.id)}
                className="studio-btn inline-flex items-center gap-1 border border-line bg-bg px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent-text"
              >
                <History className="h-3.5 w-3.5" /> Revisions
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!confirm('Delete this record?')) return;
                  onError('');
                  try {
                    await api('admin/content/' + e.id, 'DELETE');
                    onRefresh();
                  } catch (err) {
                    onError(err instanceof Error ? err.message : String(err));
                  }
                }}
                className="studio-btn ml-auto border border-red-500/35 px-3 py-1.5 text-xs font-bold text-red-600 transition hover:bg-red-500/10"
              >
                Delete
              </button>
            </div>
          </article>
        ))}
      </div>

      {/* Revisions History Modal */}
      <ModalDialog
        open={revTargetId !== null}
        title={`Revision History · Entry #${revTargetId}`}
        onClose={() => setRevTargetId(null)}
      >
        <div className="flex flex-col gap-3">
          {revisions.map((rev) => (
            <div
              key={rev.revision}
              className="rounded-xl border border-line bg-bg p-4"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <Badge variant="outline">
                  v{rev.revision} · {rev.action} · {rev.edited_by}
                </Badge>
                <button
                  type="button"
                  onClick={() => revTargetId !== null && handleRestore(revTargetId, rev.revision)}
                  className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1 text-xs font-bold text-white hover:brightness-90"
                >
                  <RotateCcw className="h-3 w-3" /> Restore v{rev.revision}
                </button>
              </div>
              <div className="text-sm font-bold text-ink">{rev.title}</div>
              <p className="mt-1 line-clamp-3 text-xs text-muted">{rev.body}</p>
            </div>
          ))}
          {!revisions.length && (
            <p className="text-sm text-muted">
              No revision snapshots saved for this entry yet (revisions are recorded on every create/update).
            </p>
          )}
        </div>
      </ModalDialog>
    </section>
  );
}
