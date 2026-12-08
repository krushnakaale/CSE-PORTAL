import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  BookOpenCheck,
  Briefcase,
  CheckCircle2,
  FileSpreadsheet,
  GraduationCap,
  History,
  Layers,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../../services/api';
import {
  BulkOptionsResponse,
  FacultyAllocation,
  SignupOptionsResponse,
  StudentMasterRecord,
  Subject,
  User,
} from '../../types';
import { Badge, CompactTabs, SearchFilterBar, StatusAlert } from '../../components/ui/UiPrimitives';
import {
  BulkWizardSection,
  FacultyWorkloadAndCoordinatorsSection,
  ImportHistorySection,
  RollAndTransferToolbar,
} from '../../components/dashboard/BulkManagementCenter';

type SubTab = 'bulk' | 'faculty' | 'master' | 'allocations' | 'history' | 'promotion' | 'config';

export function AcademicGovernancePanel({ user }: { user: User }) {
  const [subTab, setSubTab] = useState<SubTab>('bulk');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  // Student Master filters & pagination
  const [search, setSearch] = useState('');
  const [semFilter, setSemFilter] = useState('all');
  const [divFilter, setDivFilter] = useState('all');
  const [page, setPage] = useState(1);

  // Add Student Master form
  const [enrollNo, setEnrollNo] = useState('');
  const [rollNo, setRollNo] = useState('');
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [ayInput, setAyInput] = useState('2025-26');
  const [semInput, setSemInput] = useState('Semester I');
  const [divInput, setDivInput] = useState('A');
  const [batchInput, setBatchInput] = useState('A1');
  const [adding, setAdding] = useState(false);

  // CSV/XLSX Import preview state
  const [importPreview, setImportPreview] = useState<{
    total_rows: number;
    valid_rows: number;
    error_rows: number;
    rows: Array<{ row_number: number; data: any; exists_in_db: boolean; errors: string[]; valid: boolean }>;
  } | null>(null);
  const [overwriteImport, setOverwriteImport] = useState(false);

  // Allocation form state
  const [allocFaculty, setAllocFaculty] = useState('');
  const [allocSubject, setAllocSubject] = useState('');
  const [allocSem, setAllocSem] = useState('Semester VI');
  const [allocDiv, setAllocDiv] = useState('A');
  const [allocAY, setAllocAY] = useState('2025-26');
  const [allocGroup, setAllocGroup] = useState('');
  const [allocType, setAllocType] = useState<'Theory' | 'Practical' | 'Tutorial'>('Theory');
  const [masterSelectedIds, setMasterSelectedIds] = useState<string[]>([]);

  // Promotion engine state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [promoAction, setPromoAction] = useState<'promote' | 'backlog_promote' | 'detain' | 'repeat' | 'lateral_entry' | 'graduate'>('promote');
  const [promoTargetAY, setPromoTargetAY] = useState('2026-27');
  const [promoTargetDiv, setPromoTargetDiv] = useState('');
  const [promoPreview, setPromoPreview] = useState<any[] | null>(null);
  const [reauthPw, setReauthPw] = useState('');

  // Academic Config form state
  const [newAY, setNewAY] = useState('');
  const [newDivCode, setNewDivCode] = useState('');
  const [newDivBatches, setNewDivBatches] = useState('');

  const { data: opts, refetch: refetchOpts } = useQuery<SignupOptionsResponse>({
    queryKey: ['academic-gov-options'],
    queryFn: () => api('auth/signup-options'),
  });

  const { data: bulkOpts, refetch: refetchBulkOpts } = useQuery<BulkOptionsResponse>({
    queryKey: ['bulk-management-options'],
    queryFn: () => api('bulk/options'),
  });

  const { data: masterResp, refetch: refetchMaster } = useQuery<{
    items: StudentMasterRecord[];
    total: number;
    page: number;
    pages: number;
  }>({
    queryKey: ['student-master', search, semFilter, divFilter, page],
    queryFn: () => {
      const qs = new URLSearchParams({
        q: search,
        semester: semFilter,
        division: divFilter,
        page: String(page),
        limit: '12',
      });
      return api(`admin/student-master?${qs.toString()}`);
    },
  });

  const { data: allocations = [], refetch: refetchAlloc } = useQuery<FacultyAllocation[]>({
    queryKey: ['faculty-allocations'],
    queryFn: () => api('allocations'),
    enabled: subTab === 'allocations',
  });

  const { data: facultyList = [] } = useQuery<Array<{ username: string; full_name: string }>>({
    queryKey: ['faculty-accounts-list'],
    queryFn: () => api('users/faculty-accounts'),
    enabled: subTab === 'allocations',
  });

  const { data: subjects = [] } = useQuery<Subject[]>({
    queryKey: ['subjects-list'],
    queryFn: () => api('subjects'),
    enabled: subTab === 'allocations',
  });

  const { data: pendingApprovals = [], refetch: refetchApprovals } = useQuery<User[]>({
    queryKey: ['hod-student-approvals'],
    queryFn: () => api('hod/student-approvals'),
  });

  const { data: promoLogs = [], refetch: refetchPromoLogs } = useQuery<any[]>({
    queryKey: ['promotion-logs'],
    queryFn: () => api('admin/promotions/logs'),
    enabled: subTab === 'promotion',
  });

  const masterItems = masterResp?.items ?? [];

  const handleCreateMaster = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatus('');
    setAdding(true);
    try {
      await api('admin/student-master', 'POST', {
        enrollment_number: enrollNo,
        roll_number: rollNo,
        full_name: fullName,
        registered_email: regEmail,
        department: user.department || 'Computer Science & Engineering',
        academic_year: ayInput,
        current_semester: semInput,
        division: divInput,
        batch: batchInput,
      });
      setEnrollNo('');
      setRollNo('');
      setFullName('');
      setRegEmail('');
      setStatus('Student added to Student Master directory.');
      await refetchMaster();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create student record');
    } finally {
      setAdding(false);
    }
  };

  const handleUploadPreview = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setStatus('');
    const form = new FormData();
    form.append('file', file);
    try {
      const resp = await fetch('/api/v1/admin/student-master/import-preview', {
        method: 'POST',
        credentials: 'same-origin',
        body: form,
      });
      if (!resp.ok) {
        const j = await resp.json().catch(() => ({}));
        throw new Error(j.detail || 'Import preview failed');
      }
      const data = await resp.json();
      setImportPreview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Spreadsheet preview error');
    }
  };

  const handleCommitImport = async () => {
    if (!importPreview) return;
    const validRows = importPreview.rows.filter((r) => r.valid).map((r) => r.data);
    if (!validRows.length) {
      setError('No valid rows to import.');
      return;
    }
    try {
      const res = await api<{ inserted: number; updated: number; skipped: number }>(
        'admin/student-master/import-commit',
        'POST',
        { rows: validRows, overwrite_existing: overwriteImport }
      );
      setImportPreview(null);
      setStatus(`Import complete: ${res.inserted} inserted, ${res.updated} updated, ${res.skipped} skipped.`);
      await refetchMaster();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import commit failed');
    }
  };

  const handleApproval = async (username: string, decision: 'approve' | 'reject') => {
    setError('');
    try {
      await api(`hod/student-approvals/${encodeURIComponent(username)}`, 'POST', { decision });
      setStatus(`Student registration ${username} ${decision === 'approve' ? 'approved' : 'declined'}.`);
      await Promise.all([refetchApprovals(), refetchMaster()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval action failed');
    }
  };

  const handleCreateAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api('allocations', 'POST', {
        faculty_username: allocFaculty || facultyList[0]?.username || '',
        department: user.department || 'Computer Science & Engineering',
        academic_year: allocAY,
        semester: allocSem,
        division: allocDiv,
        subject_code: allocSubject || subjects[0]?.code || '',
        teaching_type: allocType,
        batch: allocGroup.trim(),
        student_group: allocGroup.trim(),
      });
      setStatus('Faculty academic allocation saved.');
      setAllocGroup('');
      await refetchAlloc();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save allocation');
    }
  };

  const handlePreviewPromotion = async () => {
    if (!selectedIds.length) {
      setError('Select at least one student from the cohort list.');
      return;
    }
    setError('');
    try {
      const items = selectedIds.map((sid) => ({
        student_id: sid,
        action: promoAction,
        target_academic_year: promoTargetAY || undefined,
        target_division: promoTargetDiv || undefined,
      }));
      const res = await api<{ items: any[] }>('admin/promotions/preview', 'POST', { items });
      setPromoPreview(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Promotion preview failed');
    }
  };

  const handleExecutePromotion = async () => {
    if (!selectedIds.length) return;
    setError('');
    try {
      if (reauthPw.trim()) {
        await api('auth/reauthenticate', 'POST', { password: reauthPw });
        setReauthPw('');
      }
      const items = selectedIds.map((sid) => ({
        student_id: sid,
        action: promoAction,
        target_academic_year: promoTargetAY || undefined,
        target_division: promoTargetDiv || undefined,
      }));
      const res = await api<{ processed: number; skipped: any[] }>('admin/promotions/execute', 'POST', { items });
      setStatus(`Promotion completed cleanly: ${res.processed} processed, ${res.skipped.length} skipped.`);
      setPromoPreview(null);
      setSelectedIds([]);
      await Promise.all([refetchMaster(), refetchPromoLogs()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Promotion failed (confirm your password above first).');
    }
  };

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink">Academic Governance &amp; Student Master</h2>
          <p className="text-xs text-muted">
            Verified enrollment master, CSV/XLSX bulk import, HOD approvals, faculty allocations,
            and controlled semester promotion.
          </p>
        </div>
        {pendingApprovals.length > 0 && (
          <Badge variant="solid">{pendingApprovals.length} Pending Approval(s)</Badge>
        )}
      </div>

      <StatusAlert kind="success" message={status} onClose={() => setStatus('')} />
      <StatusAlert kind="error" message={error} onClose={() => setError('')} />

      {/* Pending Student Approvals Quick Strip for HOD / Admin */}
      {pendingApprovals.length > 0 && (
        <div className="studio-card border border-amber-500/35 bg-amber-500/5 p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
            <CheckCircle2 className="h-4 w-4" /> Pending Student Registrations ({pendingApprovals.length})
          </div>
          <div className="flex flex-col gap-2">
            {pendingApprovals.map((st) => (
              <div
                key={st.username}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs"
              >
                <div>
                  <strong className="text-ink">{st.full_name || st.username}</strong>{' '}
                  <span className="text-muted">
                    ({st.enrollment_number} · {st.semester} Div {st.division} · status: {st.status})
                  </span>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={st.status !== 'pending_approval'}
                    onClick={() => handleApproval(st.username, 'approve')}
                    className="studio-btn bg-emerald-600 px-3 py-1 text-xs font-bold text-white disabled:opacity-45"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApproval(st.username, 'reject')}
                    className="studio-btn border border-red-500/40 bg-red-500/10 px-3 py-1 text-xs font-bold text-red-600"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sub-Tabs */}
      <CompactTabs
        ariaLabel="Academic Governance Sections"
        active={subTab}
        onChange={setSubTab}
        tabs={[
          { id: 'bulk', label: 'Bulk Center', icon: FileSpreadsheet },
          { id: 'faculty', label: 'Faculty & Workload', icon: Briefcase },
          { id: 'master', label: 'Student Master', icon: Users },
          { id: 'allocations', label: 'Manual Allocations', icon: BookOpenCheck },
          { id: 'history', label: 'Import History', icon: History },
          { id: 'promotion', label: 'Promotions', icon: ArrowUpRight },
          { id: 'config', label: 'Config', icon: Layers },
        ]}
      />

      {subTab === 'bulk' && (
        <BulkWizardSection
          user={user}
          bulkOpts={bulkOpts}
          onCommitted={() => {
            refetchMaster();
            refetchAlloc();
            refetchBulkOpts();
          }}
        />
      )}

      {subTab === 'faculty' && (
        <FacultyWorkloadAndCoordinatorsSection
          user={user}
          bulkOpts={bulkOpts}
          onChanged={() => {
            refetchBulkOpts();
          }}
        />
      )}

      {subTab === 'history' && (
        <ImportHistorySection
          user={user}
          onRolledBack={() => {
            refetchMaster();
            refetchAlloc();
          }}
        />
      )}

      {/* TAB 1: STUDENT MASTER & CSV/XLSX IMPORT */}
      {subTab === 'master' && (
        <div className="flex flex-col gap-4">
          <form onSubmit={handleCreateMaster} className="studio-card border border-line bg-surface p-4 shadow-xs">
            <h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-ink">
              <Plus className="h-4 w-4 text-accent-text" /> Add Authorized Student Master Record
            </h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <input value={enrollNo} onChange={(e) => setEnrollNo(e.target.value)} placeholder="Enrollment No (e.g. TBCS25116) *" required />
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full Name *" required />
              <input type="email" value={regEmail} onChange={(e) => setRegEmail(e.target.value)} placeholder="Registered Email *" required />
              <input value={rollNo} onChange={(e) => setRollNo(e.target.value)} placeholder="Roll No (optional)" />
              <select value={ayInput} onChange={(e) => setAyInput(e.target.value)}>
                {(opts?.academic_years ?? ['2025-26']).map((ay) => (
                  <option key={ay} value={ay}>{ay}</option>
                ))}
              </select>
              <select value={semInput} onChange={(e) => setSemInput(e.target.value)}>
                {(opts?.semesters ?? []).map((s) => (
                  <option key={s.number} value={s.name}>{s.label}</option>
                ))}
              </select>
              <select value={divInput} onChange={(e) => setDivInput(e.target.value)}>
                {(opts?.divisions ?? []).map((d) => (
                  <option key={d.code} value={d.code}>Division {d.code}</option>
                ))}
              </select>
              <div className="flex gap-2">
                <input value={batchInput} onChange={(e) => setBatchInput(e.target.value)} placeholder="Batch (A1)" className="min-w-0 flex-1" />
                <button type="submit" disabled={adding} className="studio-btn bg-accent px-3 py-2 text-xs font-bold text-white">
                  {adding ? 'Adding...' : 'Add'}
                </button>
              </div>
            </div>
          </form>

          {/* CSV / Excel Import Dropzone & Preview */}
          <div className="studio-card border border-line bg-surface p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-accent-text" />
                <strong className="text-sm text-ink">Bulk Import (.csv / .xlsx)</strong>
                <span className="text-xs text-muted">
                  Columns: enrollment_number, full_name, registered_email, academic_year, current_semester, division, batch
                </span>
              </div>
              <input
                type="file"
                accept=".csv,.xlsx"
                aria-label="Upload student CSV or Excel file"
                onChange={(e) => handleUploadPreview(e.target.files?.[0])}
                className="text-xs"
              />
            </div>

            {importPreview && (
              <div className="mt-3 space-y-2 border-t border-line pt-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Rows: <strong>{importPreview.total_rows}</strong> · Valid:{' '}
                    <strong className="text-emerald-600">{importPreview.valid_rows}</strong> · Errors:{' '}
                    <strong className="text-red-600">{importPreview.error_rows}</strong>
                  </span>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={overwriteImport}
                        onChange={(e) => setOverwriteImport(e.target.checked)}
                      />
                      Overwrite duplicates
                    </label>
                    <button
                      type="button"
                      onClick={handleCommitImport}
                      className="studio-btn bg-accent px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Commit Valid Rows
                    </button>
                  </div>
                </div>
                <div className="max-h-48 overflow-auto rounded-lg border border-line">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-bg text-muted">
                      <tr>
                        <th className="p-2">Row</th>
                        <th className="p-2">Enrollment</th>
                        <th className="p-2">Name</th>
                        <th className="p-2">Sem / Div</th>
                        <th className="p-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importPreview.rows.slice(0, 25).map((r) => (
                        <tr key={r.row_number} className="border-t border-line">
                          <td className="p-2">{r.row_number}</td>
                          <td className="p-2 font-mono">{r.data.enrollment_number}</td>
                          <td className="p-2">{r.data.full_name}</td>
                          <td className="p-2">{r.data.current_semester} / {r.data.division}</td>
                          <td className="p-2">
                            {r.valid
                              ? r.exists_in_db
                                ? 'Exists in DB'
                                : 'Ready'
                              : <span className="text-red-600">{r.errors.join(', ')}</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Search, Filter & Student Master Table */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
            <div className="col-span-2 min-w-0 sm:col-span-1">
              <SearchFilterBar value={search} onChange={setSearch} label="Search student master" placeholder="Search enrollment, name, email, or student ID..." />
            </div>
            <select aria-label="Filter by semester" value={semFilter} onChange={(e) => { setSemFilter(e.target.value); setPage(1); }} className="compact-filter-select text-xs font-semibold">
              <option value="all">All semesters</option>
              {(opts?.semesters ?? []).map((s) => (
                <option key={s.number} value={s.name}>{s.name}</option>
              ))}
            </select>
            <select aria-label="Filter by division" value={divFilter} onChange={(e) => { setDivFilter(e.target.value); setPage(1); }} className="compact-filter-select text-xs font-semibold">
              <option value="all">All divisions</option>
              {(opts?.divisions ?? []).map((d) => (
                <option key={d.code} value={d.code}>Div {d.code}</option>
              ))}
            </select>
          </div>

          <RollAndTransferToolbar
            bulkOpts={bulkOpts}
            selectedStudentIds={masterSelectedIds}
            onCompleted={() => {
              setMasterSelectedIds([]);
              refetchMaster();
            }}
          />

          <div className="overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line bg-bg text-muted">
                <tr>
                  <th className="p-3">Select</th>
                  <th className="p-3">Enrollment &amp; Roll</th>
                  <th className="p-3">Name &amp; Email</th>
                  <th className="p-3">Academic Cohort</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {masterItems.map((m) => (
                  <tr key={m.student_id} className="border-t border-line">
                    <td className="p-3">
                      <input
                        type="checkbox"
                        aria-label={`Select ${m.enrollment_number}`}
                        checked={masterSelectedIds.includes(m.student_id)}
                        onChange={(e) =>
                          setMasterSelectedIds((prev) =>
                            e.target.checked ? [...prev, m.student_id] : prev.filter((x) => x !== m.student_id)
                          )
                        }
                      />
                    </td>
                    <td className="p-3 font-mono font-bold text-ink">
                      {m.enrollment_number}
                      <div className="text-[11px] font-normal text-muted">
                        Roll: {m.roll_number || 'Unassigned'} · {m.student_id}
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="font-semibold text-ink">{m.full_name}</div>
                      <div className="text-muted">{m.registered_email}</div>
                    </td>
                    <td className="p-3">
                      {m.current_semester} · Div {m.division} {m.batch ? `(${m.batch})` : ''} · {m.academic_year}
                    </td>
                    <td className="p-3">
                      <Badge>{m.academic_status}</Badge>
                      {m.account_status && <Badge variant="outline" className="ml-1">{m.account_status}</Badge>}
                    </td>
                  </tr>
                ))}
                {!masterItems.length && (
                  <tr><td colSpan={5} className="p-6 text-center text-muted">No student master records found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {masterResp && (
            <div className="flex items-center justify-between text-xs text-muted">
              <span>Showing page {masterResp.page} / {masterResp.pages} ({masterResp.total} records)</span>
              <div className="flex gap-1.5">
                <button type="button" disabled={masterResp.page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded-lg border border-line px-2.5 py-1 disabled:opacity-45">Prev</button>
                <button type="button" disabled={masterResp.page >= masterResp.pages} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-line px-2.5 py-1 disabled:opacity-45">Next</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FACULTY ALLOCATIONS */}
      {subTab === 'allocations' && (
        <div className="flex flex-col gap-4">
          <form onSubmit={handleCreateAllocation} className="studio-card grid grid-cols-1 gap-2.5 border border-line bg-surface p-4 sm:grid-cols-3 lg:grid-cols-6">
            <select value={allocFaculty} onChange={(e) => setAllocFaculty(e.target.value)} required>
              <option value="">Select Faculty...</option>
              {facultyList.map((f) => (
                <option key={f.username} value={f.username}>{f.full_name} (@{f.username})</option>
              ))}
            </select>
            <select value={allocSubject} onChange={(e) => setAllocSubject(e.target.value)} required>
              <option value="">Select Subject...</option>
              {subjects.map((s) => (
                <option key={s.code} value={s.code}>{s.code} — {s.name}</option>
              ))}
            </select>
            <select value={allocAY} onChange={(e) => setAllocAY(e.target.value)}>
              {(opts?.academic_years ?? ['2025-26']).map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <select value={allocSem} onChange={(e) => setAllocSem(e.target.value)}>
              {(opts?.semesters ?? []).map((s) => <option key={s.number} value={s.name}>{s.name}</option>)}
            </select>
            <select value={allocDiv} onChange={(e) => setAllocDiv(e.target.value)}>
              {(opts?.divisions ?? []).map((d) => <option key={d.code} value={d.code}>Div {d.code}</option>)}
            </select>
            <select value={allocType} onChange={(e) => setAllocType(e.target.value as any)}>
              <option value="Theory">Theory</option>
              <option value="Practical">Practical</option>
              <option value="Tutorial">Tutorial</option>
            </select>
            <div className="flex gap-1.5 sm:col-span-3 lg:col-span-6">
              <input value={allocGroup} onChange={(e) => setAllocGroup(e.target.value)} placeholder="Batch (optional for Practical, e.g. A1)" className="min-w-0 flex-1" />
              <button type="submit" className="studio-btn min-h-[44px] bg-accent px-4 py-2 text-xs font-bold text-white">Assign Allocation</button>
            </div>
          </form>

          <div className="space-y-2">
            {allocations.map((a) => (
              <div key={a._id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-xs">
                <div>
                  <strong className="text-ink">{a.faculty_name}</strong> (@{a.faculty_username}) →{' '}
                  <span className="font-mono font-bold text-accent-text">{a.subject_code}</span>{' '}
                  {a.teaching_type ? <Badge variant="outline">{a.teaching_type}</Badge> : null} · {a.semester} · Div {a.division}{' '}
                  {a.batch || a.student_group ? `(${a.batch || a.student_group})` : ''} · {a.academic_year}
                </div>
                <button
                  type="button"
                  onClick={async () => { await api(`allocations/${a._id}`, 'DELETE'); await refetchAlloc(); }}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1 text-red-600 hover:bg-red-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: SEMESTER PROMOTION ENGINE */}
      {subTab === 'promotion' && (
        <div className="flex flex-col gap-4">
          <div className="studio-card border border-line bg-surface p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-ink">
              <GraduationCap className="h-4 w-4 text-accent-text" /> Cohort Promotion &amp; Status Transition
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <select value={promoAction} onChange={(e) => setPromoAction(e.target.value as any)}>
                <option value="promote">Promote to Next Semester</option>
                <option value="backlog_promote">Promote with Backlog</option>
                <option value="detain">Detain in Current Semester</option>
                <option value="repeat">Repeat Semester</option>
                <option value="lateral_entry">Lateral Entry Adjustment</option>
                <option value="graduate">Mark Graduated (Sem 8)</option>
              </select>
              <input value={promoTargetAY} onChange={(e) => setPromoTargetAY(e.target.value)} placeholder="Target AY (2026-27)" />
              <input value={promoTargetDiv} onChange={(e) => setPromoTargetDiv(e.target.value)} placeholder="New Division (optional)" />
              <input
                type="password"
                value={reauthPw}
                onChange={(e) => setReauthPw(e.target.value)}
                placeholder="Confirm your password to execute"
              />
            </div>

            <div className="max-h-56 overflow-auto rounded-lg border border-line">
              <table className="w-full text-left text-xs">
                <thead className="bg-bg text-muted">
                  <tr>
                    <th className="p-2">Select</th>
                    <th className="p-2">Enrollment</th>
                    <th className="p-2">Student</th>
                    <th className="p-2">Current Semester</th>
                    <th className="p-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {masterItems.map((m) => (
                    <tr key={m.student_id} className="border-t border-line">
                      <td className="p-2">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(m.student_id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked ? [...prev, m.student_id] : prev.filter((x) => x !== m.student_id)
                            )
                          }
                        />
                      </td>
                      <td className="p-2 font-mono">{m.enrollment_number}</td>
                      <td className="p-2">{m.full_name}</td>
                      <td className="p-2">{m.current_semester} · Div {m.division}</td>
                      <td className="p-2"><Badge>{m.academic_status}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handlePreviewPromotion} className="studio-btn border border-line bg-bg px-4 py-2 text-xs font-bold text-ink">
                Preview Promotion ({selectedIds.length})
              </button>
              <button type="button" onClick={handleExecutePromotion} className="studio-btn bg-accent px-4 py-2 text-xs font-bold text-white">
                Execute Confirmed Promotion
              </button>
            </div>

            {promoPreview && (
              <div className="rounded-lg border border-line bg-bg p-3 text-xs space-y-1">
                <strong className="block text-ink">Promotion Preview</strong>
                {promoPreview.map((p) => (
                  <div key={p.student_id} className="flex justify-between gap-2">
                    <span>{p.enrollment_number || p.student_id} ({p.full_name || ''})</span>
                    {p.eligible ? (
                      <span className="text-emerald-600 font-semibold">{p.from_semester} → {p.to_semester} ({p.to_academic_year})</span>
                    ) : (
                      <span className="text-red-600">{p.reason}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="studio-card border border-line bg-surface p-4 text-xs">
            <strong className="mb-2 block text-ink">Recent Promotion Audit History</strong>
            {promoLogs.slice(0, 10).map((pl, idx) => (
              <div key={idx} className="flex justify-between border-t border-line py-1.5">
                <span>{pl.enrollment_number}: {pl.from_semester} → {pl.to_semester} ({pl.action})</span>
                <span className="text-muted">by {pl.executed_by}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: ACADEMIC CONFIGURATION */}
      {subTab === 'config' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="studio-card border border-line bg-surface p-4 space-y-3 text-xs">
            <strong className="block text-sm text-ink">Academic Years</strong>
            <div className="flex gap-2">
              <input value={newAY} onChange={(e) => setNewAY(e.target.value)} placeholder="e.g. 2027-28" className="min-w-0 flex-1" />
              <button
                type="button"
                onClick={async () => {
                  if (!newAY.trim()) return;
                  await api('admin/academic-config/years', 'POST', { year: newAY.trim(), is_current: false, active: true });
                  setNewAY('');
                  await refetchOpts();
                }}
                className="studio-btn bg-accent px-3 py-1.5 font-bold text-white"
              >
                Add Year
              </button>
            </div>
            {(opts?.academic_years ?? []).map((y) => (
              <div key={y} className="rounded-lg border border-line px-3 py-2 font-mono">{y}</div>
            ))}
          </div>
          <div className="studio-card border border-line bg-surface p-4 space-y-3 text-xs">
            <strong className="block text-sm text-ink">Divisions &amp; Batches</strong>
            <div className="flex gap-2">
              <input value={newDivCode} onChange={(e) => setNewDivCode(e.target.value)} placeholder="Div C" className="w-24" />
              <input value={newDivBatches} onChange={(e) => setNewDivBatches(e.target.value)} placeholder="C1, C2, C3" className="min-w-0 flex-1" />
              <button
                type="button"
                onClick={async () => {
                  if (!newDivCode.trim()) return;
                  await api('admin/academic-config/divisions', 'POST', {
                    code: newDivCode.trim(),
                    batches: newDivBatches.split(',').map((s) => s.trim()).filter(Boolean),
                    active: true,
                  });
                  setNewDivCode('');
                  setNewDivBatches('');
                  await refetchOpts();
                }}
                className="studio-btn bg-accent px-3 py-1.5 font-bold text-white"
              >
                Save Div
              </button>
            </div>
            {(opts?.divisions ?? []).map((d) => (
              <div key={d.code} className="rounded-lg border border-line px-3 py-2">
                <strong>Division {d.code}</strong>: {d.batches.join(', ') || 'No batches'}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
