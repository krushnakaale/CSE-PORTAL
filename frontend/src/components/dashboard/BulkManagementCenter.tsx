import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Mail,
  RotateCcw,
  ShieldAlert,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { api } from '../../services/api';
import type {
  BulkFacultyDirectoryItem,
  BulkOptionsResponse,
  BulkPreviewResponse,
  CoordinatorAssignment,
  ImportBatchItem,
  User,
} from '../../types';
import {
  Badge,
  CompactTabs,
  EmptyState,
  ModalDialog,
  PaginationBar,
  SearchFilterBar,
  StatusAlert,
} from '../ui/UiPrimitives';

type ImportType = 'student' | 'faculty' | 'allocation';
type PreviewFilter = 'all' | 'valid' | 'issues';

function triggerDownload(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

async function downloadBlobFromPost(path: string, payload: unknown, fallbackFilename: string) {
  const resp = await fetch(`/api/v1/${path.replace(/^\/+/, '')}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    throw new Error(`Export failed (${resp.status})`);
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackFilename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const WIZARD_META: Record<
  ImportType,
  {
    title: string;
    subtitle: string;
    templateName: string;
    sheetName: string;
    columns: Array<{ key: string; label: string }>;
  }
> = {
  student: {
    title: 'Student Bulk Registration',
    subtitle: 'Active Semesters 3–8 (SE, TE, BE) · First-login email OTP activation (no default passwords).',
    templateName: 'Student_Registration.xlsx',
    sheetName: 'Students',
    columns: [
      { key: 'enrollment_id', label: 'Enrollment ID' },
      { key: 'name', label: 'Name' },
      { key: 'email', label: 'Email' },
      { key: 'division', label: 'Div' },
      { key: 'roll_number', label: 'Roll No' },
    ],
  },
  faculty: {
    title: 'Faculty Bulk Registration',
    subtitle: 'Auto-assigns Faculty role · Preserves Faculty ID leading zeros · OTP activation on first login.',
    templateName: 'Faculty_Registration.xlsx',
    sheetName: 'Faculty',
    columns: [
      { key: 'faculty_id', label: 'Faculty ID' },
      { key: 'name', label: 'Name' },
      { key: 'email', label: 'Email' },
      { key: 'phone', label: 'Phone' },
      { key: 'designation', label: 'Designation' },
    ],
  },
  allocation: {
    title: 'Faculty Teaching Allocation',
    subtitle: 'Supports Theory, Practical (with Batch), and Tutorial mappings across Semesters 3–8.',
    templateName: 'Faculty_Teaching_Allocation.xlsx',
    sheetName: 'Teaching Allocations',
    columns: [
      { key: 'faculty_id', label: 'Faculty ID' },
      { key: 'semester', label: 'Semester' },
      { key: 'division', label: 'Div' },
      { key: 'subject_code', label: 'Subject' },
      { key: 'type', label: 'Type' },
      { key: 'batch', label: 'Batch' },
    ],
  },
};

export function BulkWizardSection({
  user,
  bulkOpts,
  onCommitted,
}: {
  user: User;
  bulkOpts?: BulkOptionsResponse;
  onCommitted?: () => void;
}) {
  const [importType, setImportType] = useState<ImportType>('student');
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Student cohort controls
  const [stuSem, setStuSem] = useState('Semester 3');
  const [stuAY, setStuAY] = useState('');
  const [divMode, setDivMode] = useState<'per_row' | 'common'>('per_row');
  const [commonDiv, setCommonDiv] = useState('A');

  // Faculty designation controls
  const [desigMode, setDesigMode] = useState<'per_row' | 'common'>('per_row');
  const [commonDesig, setCommonDesig] = useState('Assistant Professor');

  // Allocation controls
  const [allocAY, setAllocAY] = useState('');

  // Preview & filter state
  const [preview, setPreview] = useState<BulkPreviewResponse | null>(null);
  const [previewFilter, setPreviewFilter] = useState<PreviewFilter>('all');
  const [previewPage, setPreviewPage] = useState(1);
  const [commitResult, setCommitResult] = useState<{
    import_ref: string;
    successful: number;
    skipped: number;
    rejected: number;
    pending_activation_accounts?: number;
  } | null>(null);

  const meta = WIZARD_META[importType];
  const dept = bulkOpts?.department || user.department || 'Computer Science & Engineering';
  const semesters = bulkOpts?.semesters ?? [];
  const divisions = bulkOpts?.divisions ?? [];
  const years = bulkOpts?.academic_years ?? [];
  const designations = bulkOpts?.designations ?? [];
  const effectiveAY = (importType === 'student' ? stuAY : allocAY) || bulkOpts?.default_academic_year || '';

  const derivedStudentYear = useMemo(() => {
    const num = Number((stuSem.match(/\d+/) || ['3'])[0]);
    if (num === 3 || num === 4) return 'Second Year (SE)';
    if (num === 5 || num === 6) return 'Third Year (TE)';
    if (num === 7 || num === 8) return 'Final Year (BE)';
    return '';
  }, [stuSem]);

  const switchModule = (next: ImportType) => {
    setImportType(next);
    setStep(1);
    setPreview(null);
    setCommitResult(null);
    setError('');
    setStatus('');
    setPreviewFilter('all');
    setPreviewPage(1);
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setStatus('');
    setCommitResult(null);
    setBusy(true);
    try {
      const form = new FormData();
      form.append('department', dept);
      if (importType === 'student') {
        form.append('semester', stuSem);
        if (effectiveAY) form.append('academic_year', effectiveAY);
        form.append('division_mode', divMode);
        if (divMode === 'common') form.append('common_division', commonDiv);
      } else if (importType === 'faculty') {
        form.append('designation_mode', desigMode);
        if (desigMode === 'common') form.append('common_designation', commonDesig);
      } else {
        if (effectiveAY) form.append('academic_year', effectiveAY);
      }
      form.append('file', file);

      const resp = await fetch(`/api/v1/bulk/${importType}/preview`, {
        method: 'POST',
        credentials: 'same-origin',
        body: form,
      });
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        throw new Error(body.detail || `Spreadsheet validation failed (${resp.status})`);
      }
      const data = (await resp.json()) as BulkPreviewResponse;
      setPreview(data);
      setPreviewFilter('all');
      setPreviewPage(1);
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async () => {
    if (!preview) return;
    const validRows = preview.rows.filter((r) => r.valid);
    if (!validRows.length) {
      setError('No valid rows available to import. Fix errors and re-upload.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const allInputRows = preview.rows.map((r) => r.data);
      let payload: Record<string, any> = {
        department: dept,
        filename: preview.filename || meta.templateName,
        rows: allInputRows,
      };
      if (importType === 'student') {
        payload = {
          ...payload,
          academic_year: preview.academic_year || effectiveAY,
          semester: preview.semester || stuSem,
          division_mode: divMode,
          common_division: divMode === 'common' ? commonDiv : '',
        };
      } else if (importType === 'faculty') {
        payload = {
          ...payload,
          designation_mode: desigMode,
          common_designation: desigMode === 'common' ? commonDesig : '',
        };
      } else {
        payload = {
          ...payload,
          academic_year: preview.academic_year || effectiveAY,
        };
      }
      const res = await api<typeof commitResult>(`bulk/${importType}/commit`, 'POST', payload);
      setCommitResult(res);
      setStep(4);
      setStatus(
        `Batch ${res?.import_ref} committed cleanly: ${res?.successful} imported, ${res?.skipped} skipped, ${res?.rejected} rejected.`
      );
      onCommitted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk commit failed');
    } finally {
      setBusy(false);
    }
  };

  const handleReminders = async (roleTarget: 'student' | 'faculty') => {
    setError('');
    setBusy(true);
    try {
      const res = await api<{ sent: number; failed: number; total_pending: number }>(
        `bulk/reminders/pending-activation?role=${roleTarget}`,
        'POST'
      );
      setStatus(
        `Activation reminders dispatched: ${res.sent} sent, ${res.failed} failed (${res.total_pending} pending ${roleTarget} accounts checked).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reminder dispatch failed');
    } finally {
      setBusy(false);
    }
  };

  const filteredPreviewRows = useMemo(() => {
    if (!preview) return [];
    if (previewFilter === 'valid') return preview.rows.filter((r) => r.valid);
    if (previewFilter === 'issues') return preview.rows.filter((r) => !r.valid);
    return preview.rows;
  }, [preview, previewFilter]);

  const pageSize = 10;
  const visiblePreviewRows = filteredPreviewRows.slice((previewPage - 1) * pageSize, previewPage * pageSize);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CompactTabs
          ariaLabel="Bulk import module"
          active={importType}
          onChange={switchModule}
          tabs={[
            { id: 'student', label: '1. Students (Sem 3–8)', icon: Users },
            { id: 'faculty', label: '2. Faculty', icon: UserPlus },
            { id: 'allocation', label: '3. Teaching Allocations', icon: FileSpreadsheet },
          ]}
        />
        <Badge variant="outline">{dept}</Badge>
      </div>

      {/* 4-Step Progress Indicator */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { num: 1, label: '1. Template & Config' },
          { num: 2, label: '2. Upload File' },
          { num: 3, label: '3. Validate Preview' },
          { num: 4, label: '4. Confirm & Notify' },
        ].map((s) => (
          <button
            key={s.num}
            type="button"
            disabled={(s.num === 3 && !preview) || (s.num === 4 && !commitResult && !(preview && preview.valid_rows > 0))}
            onClick={() => setStep(s.num as 1 | 2 | 3 | 4)}
            className={`min-h-[44px] rounded-xl border px-3 py-2 text-left text-xs font-bold transition disabled:opacity-45 ${
              step === s.num
                ? 'border-accent bg-accent/10 text-accent-text'
                : 'border-line bg-surface text-muted hover:text-ink'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <StatusAlert kind="success" message={status} onClose={() => setStatus('')} />
      <StatusAlert kind="error" message={error} onClose={() => setError('')} />

      {/* STEP 1: CONFIGURATION & SMART TEMPLATE DOWNLOAD */}
      {step === 1 && (
        <div className="studio-card space-y-4 border border-line bg-surface p-4 sm:p-5">
          <div>
            <h3 className="text-base font-bold text-ink">{meta.title}</h3>
            <p className="text-xs text-muted">{meta.subtitle}</p>
          </div>

          {importType === 'student' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Active Semester (3–8 Only)
                <select value={stuSem} onChange={(e) => setStuSem(e.target.value)} className="min-h-[44px]">
                  {(semesters.length ? semesters : [3, 4, 5, 6, 7, 8].map((n) => ({ number: n, name: `Semester ${n}` }))).map(
                    (s) => (
                      <option key={s.number} value={s.name}>
                        {s.name}
                      </option>
                    )
                  )}
                </select>
                <span className="text-[11px] font-normal text-muted">Auto-derived: {derivedStudentYear}</span>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Academic Year
                <select value={stuAY} onChange={(e) => setStuAY(e.target.value)} className="min-h-[44px]">
                  <option value="">Default ({bulkOpts?.default_academic_year || 'Current AY'})</option>
                  {years.map((y) => (
                    <option key={y.year} value={y.year}>
                      {y.year}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Division Mode
                <select
                  value={divMode}
                  onChange={(e) => setDivMode(e.target.value as 'per_row' | 'common')}
                  className="min-h-[44px]"
                >
                  <option value="per_row">Per-Row Div Column (Mixed)</option>
                  <option value="common">Common Single Division</option>
                </select>
              </label>
              {divMode === 'common' && (
                <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                  Common Division
                  <select value={commonDiv} onChange={(e) => setCommonDiv(e.target.value)} className="min-h-[44px]">
                    {(divisions.length ? divisions : [{ code: 'A', batches: [] }, { code: 'B', batches: [] }]).map((d) => (
                      <option key={d.code} value={d.code}>
                        Division {d.code}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}

          {importType === 'faculty' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Designation Mode
                <select
                  value={desigMode}
                  onChange={(e) => setDesigMode(e.target.value as 'per_row' | 'common')}
                  className="min-h-[44px]"
                >
                  <option value="per_row">Per-Row Designation Column</option>
                  <option value="common">Common Single Designation</option>
                </select>
              </label>
              {desigMode === 'common' && (
                <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                  Common Designation
                  <select value={commonDesig} onChange={(e) => setCommonDesig(e.target.value)} className="min-h-[44px]">
                    {designations.map((d) => (
                      <option key={d.name} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}

          {importType === 'allocation' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Academic Year
                <select value={allocAY} onChange={(e) => setAllocAY(e.target.value)} className="min-h-[44px]">
                  <option value="">Default ({bulkOpts?.default_academic_year || 'Current AY'})</option>
                  {years.map((y) => (
                    <option key={y.year} value={y.year}>
                      {y.year}
                    </option>
                  ))}
                </select>
              </label>
              <div className="rounded-xl border border-line bg-bg p-3 text-xs text-muted">
                Practical allocations require a configured Batch (e.g. A1, B2) from Division settings. Re-importing
                identical active mappings is safely blocked as a conflict.
              </div>
            </div>
          )}

          {/* Smart Excel & CSV Templates */}
          <div className="rounded-xl border border-line bg-bg p-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <strong className="text-ink">
                Download Smart Template ({meta.templateName} · Sheet: &ldquo;{meta.sheetName}&rdquo;)
              </strong>
              <span className="text-muted">Includes locked headers, live dropdowns &amp; leading-zero protection</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => triggerDownload(`/api/v1/bulk/templates/${importType}?fmt=xlsx&filled=false`)}
                className="studio-btn inline-flex min-h-[44px] items-center gap-1.5 border border-line bg-surface px-3.5 py-2 text-xs font-bold text-ink hover:border-accent-text"
              >
                <Download className="h-3.5 w-3.5 text-accent-text" /> Blank .xlsx
              </button>
              <button
                type="button"
                onClick={() => triggerDownload(`/api/v1/bulk/templates/${importType}?fmt=xlsx&filled=true`)}
                className="studio-btn inline-flex min-h-[44px] items-center gap-1.5 border border-line bg-surface px-3.5 py-2 text-xs font-bold text-ink hover:border-accent-text"
              >
                <Download className="h-3.5 w-3.5 text-accent-text" /> Sample Filled .xlsx
              </button>
              <button
                type="button"
                onClick={() => triggerDownload(`/api/v1/bulk/templates/${importType}?fmt=csv&filled=false`)}
                className="studio-btn inline-flex min-h-[44px] items-center gap-1.5 border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-muted hover:text-ink"
              >
                <Download className="h-3.5 w-3.5" /> Blank .csv
              </button>
              <button
                type="button"
                onClick={() => triggerDownload(`/api/v1/bulk/templates/${importType}?fmt=csv&filled=true`)}
                className="studio-btn inline-flex min-h-[44px] items-center gap-1.5 border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-muted hover:text-ink"
              >
                <Download className="h-3.5 w-3.5" /> Sample .csv
              </button>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="studio-btn min-h-[44px] bg-accent px-5 py-2 text-xs font-bold text-white"
            >
              Continue to Step 2: Upload File →
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: UPLOAD SPREADSHEET */}
      {step === 2 && (
        <div className="studio-card space-y-4 border border-line bg-surface p-5">
          <div>
            <h3 className="text-base font-bold text-ink">Step 2 · Upload {meta.title} Spreadsheet</h3>
            <p className="text-xs text-muted">
              Accepted formats: <span className="font-mono">.xlsx</span> or <span className="font-mono">.csv</span>{' '}
              (max 5 MB, up to 1,000 rows). Zip bombs and formula injection cells are rejected automatically.
            </p>
          </div>

          <label className="flex min-h-[140px] cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line bg-bg p-6 text-center transition hover:border-accent">
            <Upload className="h-7 w-7 text-accent-text" />
            <span className="text-sm font-bold text-ink">
              {busy ? 'Validating spreadsheet against institutional schema...' : 'Select or Drop .xlsx / .csv File'}
            </span>
            <span className="text-xs text-muted">
              Required sheet for Excel: &ldquo;{meta.sheetName}&rdquo;
            </span>
            <input
              type="file"
              accept=".xlsx,.csv"
              disabled={busy}
              onChange={(e) => {
                handleFileUpload(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="sr-only"
            />
          </label>

          <div className="flex justify-between gap-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="studio-btn min-h-[44px] border border-line bg-bg px-4 py-2 text-xs font-semibold text-ink"
            >
              ← Back to Config
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: PREVIEW & VALIDATION REPORT */}
      {step === 3 && preview && (
        <div className="studio-card space-y-4 border border-line bg-surface p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-ink">
                Step 3 · Preview &amp; Validation ({preview.filename})
              </h3>
              <p className="text-xs text-muted">
                {preview.department} {preview.semester ? `· ${preview.semester}` : ''}{' '}
                {preview.academic_year ? `· AY ${preview.academic_year}` : ''}
              </p>
            </div>
            {(preview.invalid_rows > 0 || preview.duplicate_rows > 0 || preview.conflict_rows > 0) && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const errRows = preview.rows
                      .filter((r) => !r.valid)
                      .map((r) => ({
                        row_number: r.row_number,
                        identifier: String(r.data.enrollment_id || r.data.faculty_id || ''),
                        errors: r.errors,
                      }));
                    await downloadBlobFromPost(
                      'bulk/errors/export',
                      { import_type: importType, rows: errRows },
                      `${importType}_validation_errors.csv`
                    );
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Error CSV download failed');
                  }
                }}
                className="studio-btn inline-flex min-h-[44px] items-center gap-1.5 border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-xs font-bold text-red-600"
              >
                <Download className="h-3.5 w-3.5" /> Download Error Report CSV
              </button>
            )}
          </div>

          {/* Summary Stat Strip */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <div className="rounded-xl border border-line bg-bg p-2.5 text-center">
              <div className="text-lg font-extrabold text-ink">{preview.total_rows}</div>
              <div className="text-[11px] text-muted">Total Rows</div>
            </div>
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-center">
              <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-300">{preview.valid_rows}</div>
              <div className="text-[11px] text-emerald-700 dark:text-emerald-300">Valid Ready</div>
            </div>
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-2.5 text-center">
              <div className="text-lg font-extrabold text-amber-700 dark:text-amber-300">{preview.duplicate_rows}</div>
              <div className="text-[11px] text-amber-700 dark:text-amber-300">Duplicates</div>
            </div>
            <div className="rounded-xl border border-orange-500/35 bg-orange-500/10 p-2.5 text-center">
              <div className="text-lg font-extrabold text-orange-700 dark:text-orange-300">{preview.conflict_rows}</div>
              <div className="text-[11px] text-orange-700 dark:text-orange-300">Conflicts</div>
            </div>
            <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-2.5 text-center">
              <div className="text-lg font-extrabold text-red-600">{preview.invalid_rows}</div>
              <div className="text-[11px] text-red-600">Invalid</div>
            </div>
          </div>

          <CompactTabs
            ariaLabel="Filter preview rows"
            active={previewFilter}
            onChange={(f) => {
              setPreviewFilter(f);
              setPreviewPage(1);
            }}
            tabs={[
              { id: 'all', label: 'All Rows', badge: preview.rows.length },
              { id: 'valid', label: 'Valid Only', badge: preview.valid_rows },
              {
                id: 'issues',
                label: 'Issues',
                badge: preview.duplicate_rows + preview.conflict_rows + preview.invalid_rows,
              },
            ]}
          />

          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line bg-bg text-muted">
                <tr>
                  <th className="p-2.5">Row</th>
                  {meta.columns.map((c) => (
                    <th key={c.key} className="p-2.5">
                      {c.label}
                    </th>
                  ))}
                  <th className="p-2.5">Status &amp; Diagnostics</th>
                </tr>
              </thead>
              <tbody>
                {visiblePreviewRows.map((r) => (
                  <tr key={r.row_number} className="border-t border-line">
                    <td className="p-2.5 font-mono text-muted">#{r.row_number}</td>
                    {meta.columns.map((c) => (
                      <td key={c.key} className="p-2.5 font-mono text-[11px]">
                        {r.data[c.key] || '—'}
                      </td>
                    ))}
                    <td className="p-2.5">
                      {r.valid ? (
                        <Badge variant="success">Valid</Badge>
                      ) : (
                        <div className="space-y-0.5">
                          <Badge variant={r.status === 'duplicate' || r.status === 'conflict' ? 'warning' : 'danger'}>
                            {r.status.toUpperCase()}
                          </Badge>
                          <div className="text-[11px] text-red-600">{r.errors.join('; ')}</div>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
                {!visiblePreviewRows.length && (
                  <tr>
                    <td colSpan={meta.columns.length + 2} className="p-5 text-center text-muted">
                      No rows match this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <PaginationBar
            page={previewPage}
            totalItems={filteredPreviewRows.length}
            pageSize={pageSize}
            onPageChange={setPreviewPage}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="studio-btn min-h-[44px] border border-line bg-bg px-4 py-2 text-xs font-semibold text-ink"
            >
              ← Re-upload File
            </button>
            <button
              type="button"
              disabled={busy || preview.valid_rows === 0}
              onClick={handleCommit}
              className="studio-btn min-h-[44px] bg-accent px-5 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              {busy ? 'Importing Valid Records...' : `Confirm & Import ${preview.valid_rows} Valid Row(s)`}
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: COMMIT CONFIRMATION & ACTIVATION REMINDERS */}
      {step === 4 && commitResult && (
        <div className="studio-card space-y-4 border border-emerald-500/35 bg-emerald-500/5 p-5">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
            <div>
              <h3 className="text-base font-bold text-ink">Import Batch Completed: {commitResult.import_ref}</h3>
              <p className="text-xs text-muted">
                <strong>{commitResult.successful}</strong> records imported cleanly ·{' '}
                <strong>{commitResult.skipped}</strong> skipped (duplicates/conflicts) ·{' '}
                <strong>{commitResult.rejected}</strong> invalid.
                {(importType === 'student' || importType === 'faculty') &&
                  ' Newly created accounts require first-login email OTP verification & password creation.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {(importType === 'student' || importType === 'faculty') && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleReminders(importType)}
                className="studio-btn inline-flex min-h-[44px] items-center gap-1.5 border border-line bg-surface px-4 py-2 text-xs font-bold text-ink hover:border-accent-text disabled:opacity-55"
              >
                <Mail className="h-3.5 w-3.5 text-accent-text" /> Send Pending Activation Emails
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setStep(1);
                setPreview(null);
                setCommitResult(null);
              }}
              className="studio-btn min-h-[44px] bg-accent px-4 py-2 text-xs font-bold text-white"
            >
              Start Another Import
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function FacultyWorkloadAndCoordinatorsSection({
  user,
  bulkOpts,
  onChanged,
}: {
  user: User;
  bulkOpts?: BulkOptionsResponse;
  onChanged?: () => void;
}) {
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  // Individual Faculty form
  const [showAddFac, setShowAddFac] = useState(false);
  const [facId, setFacId] = useState('');
  const [facName, setFacName] = useState('');
  const [facEmail, setFacEmail] = useState('');
  const [facPhone, setFacPhone] = useState('');
  const [facDesig, setFacDesig] = useState('Assistant Professor');

  // Admin Designation creation
  const [newDesig, setNewDesig] = useState('');

  // Coordinator assignment
  const [coordFac, setCoordFac] = useState('');
  const [coordAY, setCoordAY] = useState('');
  const [coordSem, setCoordSem] = useState('Semester 3');
  const [coordDiv, setCoordDiv] = useState('A');
  const [coordType, setCoordType] = useState<'class' | 'batch'>('class');
  const [coordBatch, setCoordBatch] = useState('');

  const dept = bulkOpts?.department || user.department || 'Computer Science & Engineering';
  const designations = bulkOpts?.designations ?? [];
  const semesters = bulkOpts?.semesters ?? [];
  const divisions = bulkOpts?.divisions ?? [];
  const years = bulkOpts?.academic_years ?? [];

  const { data: facResp, refetch: refetchFac } = useQuery<{
    items: BulkFacultyDirectoryItem[];
    total: number;
    page: number;
    pages: number;
  }>({
    queryKey: ['bulk-faculty-dir', q, statusFilter, page],
    queryFn: () =>
      api(`bulk/faculty?q=${encodeURIComponent(q)}&status=${encodeURIComponent(statusFilter)}&page=${page}&limit=10`),
  });

  const { data: coordinators = [], refetch: refetchCoords } = useQuery<CoordinatorAssignment[]>({
    queryKey: ['bulk-coordinators'],
    queryFn: () => api('bulk/coordinators'),
  });

  const handleAddIndividualFaculty = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatus('');
    try {
      const res = await api<{ username: string }>('bulk/faculty/individual', 'POST', {
        faculty_id: facId,
        name: facName,
        email: facEmail,
        phone: facPhone,
        designation: facDesig,
        department: dept,
      });
      setFacId('');
      setFacName('');
      setFacEmail('');
      setFacPhone('');
      setShowAddFac(false);
      setStatus(`Faculty "${res.username}" created (pending first-login OTP activation).`);
      await refetchFac();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create faculty');
    }
  };

  const handleAssignCoordinator = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatus('');
    try {
      await api('bulk/coordinators', 'POST', {
        faculty_username: coordFac || (facResp?.items[0]?.username ?? ''),
        department: dept,
        academic_year: coordAY || bulkOpts?.default_academic_year || '',
        semester: coordSem,
        division: coordDiv,
        coordinator_type: coordType,
        batch: coordType === 'batch' ? coordBatch : '',
      });
      setStatus('Coordinator assignment saved cleanly.');
      await Promise.all([refetchCoords(), refetchFac()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Coordinator assignment failed');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <StatusAlert kind="success" message={status} onClose={() => setStatus('')} />
      <StatusAlert kind="error" message={error} onClose={() => setError('')} />

      {/* Top Actions & Exports */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowAddFac((v) => !v)}
            className="studio-btn inline-flex min-h-[44px] items-center gap-1.5 bg-accent px-4 py-2 text-xs font-bold text-white"
          >
            <UserPlus className="h-3.5 w-3.5" /> {showAddFac ? 'Hide Form' : 'Add Individual Faculty'}
          </button>
          <button
            type="button"
            onClick={() => triggerDownload('/api/v1/bulk/export/faculty?fmt=xlsx')}
            className="studio-btn inline-flex min-h-[44px] items-center gap-1.5 border border-line bg-surface px-3.5 py-2 text-xs font-bold text-ink hover:border-accent-text"
          >
            <Download className="h-3.5 w-3.5 text-accent-text" /> Export Faculty (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => triggerDownload('/api/v1/bulk/export/allocation?fmt=xlsx')}
            className="studio-btn inline-flex min-h-[44px] items-center gap-1.5 border border-line bg-surface px-3.5 py-2 text-xs font-bold text-ink hover:border-accent-text"
          >
            <Download className="h-3.5 w-3.5 text-accent-text" /> Export Allocations (.xlsx)
          </button>
        </div>
        {user.role === 'admin' && (
          <div className="flex items-center gap-1.5">
            <input
              value={newDesig}
              onChange={(e) => setNewDesig(e.target.value)}
              placeholder="New Designation (e.g. Professor of Practice)"
              className="min-h-[44px] w-56 text-xs"
            />
            <button
              type="button"
              onClick={async () => {
                if (!newDesig.trim()) return;
                setError('');
                try {
                  await api('bulk/designations', 'POST', { name: newDesig.trim(), order: 10, active: true });
                  setNewDesig('');
                  setStatus('Designation added cleanly.');
                  onChanged?.();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Failed to save designation');
                }
              }}
              className="studio-btn min-h-[44px] border border-line bg-surface px-3 py-2 text-xs font-bold text-ink"
            >
              Add Role Title
            </button>
          </div>
        )}
      </div>

      {/* Individual Faculty Form */}
      {showAddFac && (
        <form
          onSubmit={handleAddIndividualFaculty}
          className="studio-card grid grid-cols-1 gap-2.5 border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-6"
        >
          <input value={facId} onChange={(e) => setFacId(e.target.value)} aria-label="Faculty ID" placeholder="Faculty ID (AT000001)" pattern="[Aa][Tt][0-9]{6}" maxLength={8} required className="min-h-[44px]" />
          <input value={facName} onChange={(e) => setFacName(e.target.value)} placeholder="Full Name" required className="min-h-[44px]" />
          <input type="email" value={facEmail} onChange={(e) => setFacEmail(e.target.value)} placeholder="Institutional Email" required className="min-h-[44px]" />
          <input value={facPhone} onChange={(e) => setFacPhone(e.target.value)} placeholder="Phone (+91...)" required className="min-h-[44px]" />
          <select value={facDesig} onChange={(e) => setFacDesig(e.target.value)} className="min-h-[44px]">
            {designations.map((d) => (
              <option key={d.name} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
          <button type="submit" className="studio-btn min-h-[44px] bg-accent px-4 py-2 text-xs font-bold text-white">
            Register Faculty
          </button>
        </form>
      )}

      {/* Search & Status Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-[220px] flex-1">
          <SearchFilterBar value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search faculty ID, name, designation..." label="Search faculty directory" />
        </div>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="min-h-[44px] text-xs font-semibold">
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="pending_activation">Pending Activation</option>
        </select>
      </div>

      {/* Faculty Directory & Live Weekly Workload */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {(facResp?.items ?? []).map((f) => (
          <div key={f.username} className="studio-card flex flex-col gap-2.5 border border-line bg-surface p-4 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono font-bold text-accent-text">{f.faculty_id}</span>
                  <strong className="text-sm text-ink">{f.full_name}</strong>
                </div>
                <div className="text-muted">
                  {f.email} · {f.phone}
                </div>
              </div>
              <Badge variant={f.status === 'active' ? 'success' : 'warning'}>{f.status}</Badge>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-bg px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="text-muted">Designation:</span>
                <select
                  value={f.designation}
                  onChange={async (e) => {
                    const nextD = e.target.value;
                    setError('');
                    try {
                      await api(`bulk/faculty/${encodeURIComponent(f.username)}/designation?designation=${encodeURIComponent(nextD)}`, 'PATCH');
                      setStatus(`Updated ${f.username} designation to ${nextD}.`);
                      await refetchFac();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Designation update failed');
                    }
                  }}
                  className="min-h-[36px] text-xs font-semibold"
                >
                  {designations.map((d) => (
                    <option key={d.name} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <span className="font-mono font-bold text-ink">
                Workload: {f.workload.weekly_hours}h/wk (T:{f.workload.theory_hours}h · P:{f.workload.practical_hours}h · Tu:{f.workload.tutorial_hours}h)
              </span>
            </div>

            {f.allocations.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {f.allocations.map((a, i) => (
                  <Badge key={a._id || i} variant="outline">
                    {a.subject_code} ({a.teaching_type || 'Theory'} · Sem {a.semester_num || a.semester} Div {a.division}
                    {a.batch ? ` ${a.batch}` : ''})
                  </Badge>
                ))}
              </div>
            )}
          </div>
        ))}
        {!(facResp?.items ?? []).length && <EmptyState message="No faculty records match the current filter." />}
      </div>

      {facResp && facResp.total > 10 && (
        <PaginationBar page={facResp.page} totalItems={facResp.total} pageSize={10} onPageChange={setPage} />
      )}

      {/* Class & Batch Coordinator Assignments */}
      <div className="studio-card space-y-3 border border-line bg-surface p-4">
        <h3 className="text-sm font-bold text-ink">Class &amp; Batch Coordinator Assignments</h3>
        <form onSubmit={handleAssignCoordinator} className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <select value={coordFac} onChange={(e) => setCoordFac(e.target.value)} className="min-h-[44px]" required>
            <option value="">Select Faculty...</option>
            {(facResp?.items ?? []).map((f) => (
              <option key={f.username} value={f.username}>
                {f.full_name} ({f.faculty_id})
              </option>
            ))}
          </select>
          <select value={coordAY} onChange={(e) => setCoordAY(e.target.value)} className="min-h-[44px]">
            <option value="">Default AY</option>
            {years.map((y) => (
              <option key={y.year} value={y.year}>
                {y.year}
              </option>
            ))}
          </select>
          <select value={coordSem} onChange={(e) => setCoordSem(e.target.value)} className="min-h-[44px]">
            {semesters.map((s) => (
              <option key={s.number} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
          <select value={coordDiv} onChange={(e) => setCoordDiv(e.target.value)} className="min-h-[44px]">
            {divisions.map((d) => (
              <option key={d.code} value={d.code}>
                Div {d.code}
              </option>
            ))}
          </select>
          <select
            value={coordType}
            onChange={(e) => setCoordType(e.target.value as 'class' | 'batch')}
            className="min-h-[44px]"
          >
            <option value="class">Class Coordinator</option>
            <option value="batch">Batch Coordinator</option>
          </select>
          <div className="flex gap-1.5">
            {coordType === 'batch' && (
              <input
                value={coordBatch}
                onChange={(e) => setCoordBatch(e.target.value)}
                placeholder="Batch A1"
                className="min-h-[44px] w-24"
                required
              />
            )}
            <button type="submit" className="studio-btn min-h-[44px] flex-1 bg-accent px-3 py-2 text-xs font-bold text-white">
              Assign
            </button>
          </div>
        </form>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          {coordinators.map((c) => (
            <div key={c._id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-bg px-3 py-2">
              <div>
                <strong className="text-ink">{c.faculty_name || c.faculty_username}</strong>
                <div className="text-muted">
                  {c.coordinator_type === 'batch' ? `Batch ${c.batch}` : 'Class'} · {c.semester} Div {c.division} ({c.academic_year})
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await api(`bulk/coordinators/${c._id}`, 'DELETE');
                  await Promise.all([refetchCoords(), refetchFac()]);
                }}
                className="min-h-[36px] text-xs font-bold text-red-600 hover:underline"
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ImportHistorySection({ user, onRolledBack }: { user: User; onRolledBack?: () => void }) {
  const [q, setQ] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  // Admin Safe Rollback dialog state
  const [rbBatch, setRbBatch] = useState<ImportBatchItem | null>(null);
  const [rbConfirmText, setRbConfirmText] = useState('');
  const [rbPassword, setRbPassword] = useState('');
  const [rbTotp, setRbTotp] = useState('');
  const [rbBusy, setRbBusy] = useState(false);

  const { data: histResp, refetch } = useQuery<{
    items: ImportBatchItem[];
    total: number;
    page: number;
    pages: number;
  }>({
    queryKey: ['bulk-history', q, typeFilter, page],
    queryFn: () =>
      api(`bulk/history?q=${encodeURIComponent(q)}&import_type=${encodeURIComponent(typeFilter)}&page=${page}&limit=10`),
  });

  const executeRollback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rbBatch || rbConfirmText.trim().toUpperCase() !== rbBatch.import_ref) {
      setError(`Type "${rbBatch?.import_ref}" exactly to confirm rollback.`);
      return;
    }
    setError('');
    setRbBusy(true);
    try {
      await api('auth/reauthenticate', 'POST', {
        password: rbPassword,
        ...(user.mfa_enabled ? { totp_code: rbTotp } : {}),
      });
      const res = await api<{ removed: number; preserved: number }>(
        `bulk/history/${encodeURIComponent(rbBatch.import_ref)}/rollback`,
        'POST',
        { confirm: true }
      );
      setStatus(
        `Batch ${rbBatch.import_ref} safely rolled back: ${res.removed} unactivated/pending record(s) removed, ${res.preserved} activated/referenced record(s) preserved.`
      );
      setRbBatch(null);
      setRbPassword('');
      setRbTotp('');
      setRbConfirmText('');
      await refetch();
      onRolledBack?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rollback failed');
    } finally {
      setRbBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <StatusAlert kind="success" message={status} onClose={() => setStatus('')} />
      <StatusAlert kind="error" message={error} onClose={() => setError('')} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-[220px] flex-1">
          <SearchFilterBar value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search by Import Ref, filename, or user..." label="Filter import history" />
        </div>
        <select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }} className="min-h-[44px] text-xs font-semibold">
          <option value="all">All Modules</option>
          <option value="student">Student</option>
          <option value="faculty">Faculty</option>
          <option value="allocation">Allocation</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-line bg-bg text-muted">
            <tr>
              <th className="p-3">Import Ref</th>
              <th className="p-3">Module &amp; Cohort</th>
              <th className="p-3">File</th>
              <th className="p-3">Counts</th>
              <th className="p-3">Imported By</th>
              <th className="p-3">Action</th>
            </tr>
          </thead>
          <tbody>
            {(histResp?.items ?? []).map((b) => (
              <tr key={b.import_ref} className="border-t border-line">
                <td className="p-3 font-mono font-bold text-ink">{b.import_ref}</td>
                <td className="p-3">
                  <Badge variant="outline">{b.import_type.toUpperCase()}</Badge>
                  <div className="mt-1 text-muted">
                    {b.semester || b.department} {b.academic_year ? `(${b.academic_year})` : ''}
                  </div>
                </td>
                <td className="p-3 font-mono text-[11px]">{b.filename}</td>
                <td className="p-3 font-mono text-[11px]">
                  <span className="text-emerald-600">{b.successful} OK</span> · {b.skipped} skip ·{' '}
                  <span className="text-red-600">{b.rejected} err</span>
                </td>
                <td className="p-3 text-muted">
                  @{b.imported_by}
                  <div className="text-[11px]">{b.created_at ? b.created_at.slice(0, 16).replace('T', ' ') : ''}</div>
                </td>
                <td className="p-3">
                  {b.status === 'rolled_back' ? (
                    <Badge variant="warning">Rolled Back</Badge>
                  ) : user.role === 'admin' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setRbBatch(b);
                        setRbConfirmText('');
                        setRbPassword('');
                        setRbTotp('');
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-red-500/35 px-2.5 py-1 text-xs font-bold text-red-600 hover:bg-red-500/10"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Safe Rollback
                    </button>
                  ) : (
                    <Badge variant="success">Completed</Badge>
                  )}
                </td>
              </tr>
            ))}
            {!(histResp?.items ?? []).length && (
              <tr>
                <td colSpan={6} className="p-6 text-center text-muted">
                  No bulk import batches recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {histResp && histResp.total > 10 && (
        <PaginationBar page={histResp.page} totalItems={histResp.total} pageSize={10} onPageChange={setPage} />
      )}

      <ModalDialog
        open={Boolean(rbBatch)}
        title={`Confirm Safe Batch Rollback: ${rbBatch?.import_ref || ''}`}
        onClose={() => setRbBatch(null)}
      >
        <form onSubmit={executeRollback} className="space-y-3 text-xs">
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-amber-800 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <strong>Safe Rollback Guarantee:</strong> Only unactivated (<span className="font-mono">pending_activation</span>)
              users and unreferenced allocations from this batch will be removed. Already activated users and historical
              attendance/assignments/grades are never deleted.
            </div>
          </div>
          <label className="flex flex-col gap-1 font-semibold text-ink">
            Type <span className="font-mono text-red-600">{rbBatch?.import_ref}</span> to confirm:
            <input
              value={rbConfirmText}
              onChange={(e) => setRbConfirmText(e.target.value)}
              placeholder={rbBatch?.import_ref}
              className="min-h-[44px] font-mono"
              required
            />
          </label>
          <label className="flex flex-col gap-1 font-semibold text-ink">
            Administrator Password (Reauthentication Required):
            <input
              type="password"
              value={rbPassword}
              onChange={(e) => setRbPassword(e.target.value)}
              className="min-h-[44px]"
              required
            />
          </label>
          {user.mfa_enabled && (
            <label className="flex flex-col gap-1 font-semibold text-ink">
              6-Digit Authenticator TOTP Code:
              <input
                value={rbTotp}
                onChange={(e) => setRbTotp(e.target.value)}
                placeholder="123456"
                className="min-h-[44px] font-mono"
                required
              />
            </label>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setRbBatch(null)}
              className="studio-btn min-h-[44px] border border-line bg-bg px-4 py-2 font-semibold text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={rbBusy}
              className="studio-btn min-h-[44px] bg-red-600 px-4 py-2 font-bold text-white disabled:opacity-55"
            >
              {rbBusy ? 'Rolling Back...' : 'Execute Safe Rollback'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

export function RollAndTransferToolbar({
  bulkOpts,
  selectedStudentIds,
  onCompleted,
}: {
  bulkOpts?: BulkOptionsResponse;
  selectedStudentIds: string[];
  onCompleted: () => void;
}) {
  const [ay, setAy] = useState('');
  const [sem, setSem] = useState('Semester 3');
  const [divCode, setDivCode] = useState('A');
  const [prefix, setPrefix] = useState('CSE');
  const [targetDiv, setTargetDiv] = useState('B');
  const [reauthPw, setReauthPw] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const years = bulkOpts?.academic_years ?? [];
  const semesters = bulkOpts?.semesters ?? [];
  const divisions = bulkOpts?.divisions ?? [];
  const useAY = ay || bulkOpts?.default_academic_year || '2025-26';

  return (
    <div className="studio-card space-y-3 border border-line bg-surface p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="flex items-center gap-1.5 text-sm text-ink">
          <AlertTriangle className="h-4 w-4 text-accent-text" /> Roll Number Allocation, Division Transfer &amp; Exports
        </strong>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => triggerDownload('/api/v1/bulk/export/student?fmt=xlsx')}
            className="studio-btn inline-flex min-h-[40px] items-center gap-1 border border-line bg-bg px-3 py-1 font-bold text-ink"
          >
            <Download className="h-3.5 w-3.5 text-accent-text" /> Export Students (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => triggerDownload('/api/v1/bulk/export/student?fmt=csv')}
            className="studio-btn inline-flex min-h-[40px] items-center gap-1 border border-line bg-bg px-3 py-1 font-semibold text-muted hover:text-ink"
          >
            <Download className="h-3.5 w-3.5" /> .csv
          </button>
        </div>
      </div>

      <StatusAlert kind="success" message={msg} onClose={() => setMsg('')} />
      <StatusAlert kind="error" message={err} onClose={() => setErr('')} />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="space-y-2 rounded-xl border border-line bg-bg p-3">
          <strong className="block text-ink">Auto-Allocate Roll Numbers (Alphabetical/Enrollment Order)</strong>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <select value={ay} onChange={(e) => setAy(e.target.value)} className="min-h-[40px]">
              <option value="">AY {useAY}</option>
              {years.map((y) => (
                <option key={y.year} value={y.year}>
                  {y.year}
                </option>
              ))}
            </select>
            <select value={sem} onChange={(e) => setSem(e.target.value)} className="min-h-[40px]">
              {semesters.map((s) => (
                <option key={s.number} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
            <select value={divCode} onChange={(e) => setDivCode(e.target.value)} className="min-h-[40px]">
              {divisions.map((d) => (
                <option key={d.code} value={d.code}>
                  Div {d.code}
                </option>
              ))}
            </select>
            <input value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="Prefix" className="min-h-[40px]" />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setErr('');
              setMsg('');
              setBusy(true);
              try {
                const res = await api<{ updated: number }>('bulk/students/roll-numbers', 'POST', {
                  academic_year: useAY,
                  semester: sem,
                  division: divCode,
                  mode: 'auto',
                  prefix,
                  assignments: [],
                });
                setMsg(`Assigned roll numbers to ${res.updated} student(s) in ${sem} Div ${divCode}.`);
                onCompleted();
              } catch (e) {
                setErr(e instanceof Error ? e.message : 'Roll allocation failed');
              } finally {
                setBusy(false);
              }
            }}
            className="studio-btn min-h-[40px] bg-accent px-3.5 py-1.5 font-bold text-white"
          >
            Auto-Assign Ordered Rolls
          </button>
        </div>

        <div className="space-y-2 rounded-xl border border-line bg-bg p-3">
          <strong className="block text-ink">
            Bulk Division Transfer ({selectedStudentIds.length} student(s) checked below)
          </strong>
          <div className="flex flex-wrap gap-2">
            <select value={targetDiv} onChange={(e) => setTargetDiv(e.target.value)} className="min-h-[40px]">
              {divisions.map((d) => (
                <option key={d.code} value={d.code}>
                  Move to Div {d.code}
                </option>
              ))}
            </select>
            <input
              type="password"
              value={reauthPw}
              onChange={(e) => setReauthPw(e.target.value)}
              placeholder="Confirm password"
              className="min-h-[40px] min-w-[140px] flex-1"
            />
            <button
              type="button"
              disabled={busy || !selectedStudentIds.length}
              onClick={async () => {
                setErr('');
                setMsg('');
                setBusy(true);
                try {
                  if (reauthPw.trim()) {
                    await api('auth/reauthenticate', 'POST', { password: reauthPw });
                    setReauthPw('');
                  }
                  const res = await api<{ transferred: number; target_division: string }>(
                    'bulk/students/transfer-division',
                    'POST',
                    { student_ids: selectedStudentIds, target_division: targetDiv }
                  );
                  setMsg(`Transferred ${res.transferred} student(s) to Division ${res.target_division}.`);
                  onCompleted();
                } catch (e) {
                  setErr(e instanceof Error ? e.message : 'Transfer failed (confirm password first)');
                } finally {
                  setBusy(false);
                }
              }}
              className="studio-btn min-h-[40px] bg-accent px-3.5 py-1.5 font-bold text-white disabled:opacity-50"
            >
              Transfer Selected ({selectedStudentIds.length})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
