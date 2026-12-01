import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  CheckCircle2,
  KeyRound,
  Mail,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { api } from '../../services/api';
import { SecurityCenterOverview, User } from '../../types';
import { Badge, CompactTabs, SearchFilterBar, StatusAlert } from '../../components/ui/UiPrimitives';

export function SecurityCenter({ user }: { user: User }) {
  const [secTab, setSecTab] = useState<'approvals' | 'invite' | 'logs'>('approvals');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  // Invite privileged account form
  const [invRole, setInvRole] = useState<'faculty' | 'hod' | 'admin'>('faculty');
  const [invEmail, setInvEmail] = useState('');
  const [invName, setInvName] = useState('');
  const [invEmployeeId, setInvEmployeeId] = useState('');
  const [generatedLink, setGeneratedLink] = useState('');

  const { data, refetch } = useQuery<SecurityCenterOverview>({
    queryKey: ['admin-security-center', search, page],
    queryFn: () =>
      api(
        `admin/security-center?q=${encodeURIComponent(search)}&page=${page}&limit=12`
      ),
    enabled: user.role === 'admin',
  });

  const handleDecision = async (username: string, decision: 'approve' | 'reject') => {
    setError('');
    try {
      await api(`hod/student-approvals/${encodeURIComponent(username)}`, 'POST', { decision });
      setStatus(`Account ${username} ${decision === 'approve' ? 'approved & activated' : 'declined'}.`);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval update failed');
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setGeneratedLink('');
    try {
      const res = await api<{
        ok: boolean;
        email_sent: boolean;
        manual_invite_link: string | null;
        expires_at: string;
      }>('admin/invitations', 'POST', {
        role: invRole,
        email: invEmail,
        full_name: invName,
        employee_id: invEmployeeId,
        department: user.department || 'Computer Science & Engineering',
      });
      setStatus(
        res.email_sent
          ? `Invitation dispatched to ${invEmail}.`
          : 'Invitation token created cleanly (email provider not configured; copy single-use invite link below).'
      );
      if (res.manual_invite_link) setGeneratedLink(res.manual_invite_link);
      setInvEmail('');
      setInvName('');
      setInvEmployeeId('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invitation creation failed');
    }
  };

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h2 className="text-xl font-bold text-ink">Admin Security Center</h2>
        <p className="text-xs text-muted">
          Live active sessions, MFA compliance coverage, pending registrations, privileged
          invitations, failed authentication monitor, and audit history.
        </p>
      </div>

      <StatusAlert kind="success" message={status} onClose={() => setStatus('')} />
      <StatusAlert kind="error" message={error} onClose={() => setError('')} />

      {/* Top Security Metrics */}
      {data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ['Active Sessions', data.summary.active_sessions, Activity],
            ['Failed Logins (24h)', data.summary.failed_logins_24h, ShieldAlert],
            ['Pending Approvals', data.summary.pending_approvals, CheckCircle2],
            ['Restricted / Inactive', data.summary.suspended_or_inactive, KeyRound],
          ].map(([label, val, Icon]: any) => (
            <div key={label} className="studio-card border border-line bg-surface p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-muted">
                <span>{label}</span>
                <Icon className="h-4 w-4 text-accent-text" />
              </div>
              <div className="mt-1 text-2xl font-extrabold text-ink">{val}</div>
            </div>
          ))}
        </div>
      )}

      <CompactTabs
        ariaLabel="Security Center sections"
        active={secTab}
        onChange={setSecTab}
        tabs={[
          { id: 'approvals', label: 'Approvals & MFA', badge: data?.summary.pending_approvals },
          { id: 'invite', label: 'Invite Staff' },
          { id: 'logs', label: 'Auth & Audit Logs' },
        ]}
      />

      {/* MFA Enrollment Status */}
      {data && secTab === 'approvals' && (
        <div className="studio-card border border-line bg-surface p-3.5 shadow-xs">
          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-accent-text">
            <ShieldCheck className="h-4 w-4" /> Multi-Factor Authentication Coverage
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <div className="rounded-lg border border-line bg-bg p-2.5">
              Admins: <strong>{data.mfa_stats.admin_enrolled} / {data.mfa_stats.admin_total}</strong>
            </div>
            <div className="rounded-lg border border-line bg-bg p-2.5">
              HODs: <strong>{data.mfa_stats.hod_enrolled} / {data.mfa_stats.hod_total}</strong>
            </div>
            <div className="rounded-lg border border-line bg-bg p-2.5">
              Faculty: <strong>{data.mfa_stats.faculty_enrolled}</strong>
            </div>
            <div className="rounded-lg border border-line bg-bg p-2.5">
              Students: <strong>{data.mfa_stats.student_enrolled}</strong>
            </div>
          </div>
        </div>
      )}

      {/* Single-Use Privileged Account Invitation */}
      {secTab === 'invite' && (
      <form onSubmit={handleCreateInvite} className="studio-card border border-line bg-surface p-4 shadow-xs space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-ink">
          <UserPlus className="h-4 w-4 text-accent-text" /> Issue Privileged Account Invitation
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-5">
          <select value={invRole} onChange={(e) => setInvRole(e.target.value as any)}>
            <option value="faculty">Faculty</option>
            <option value="hod">HOD</option>
            <option value="admin">Admin</option>
          </select>
          <input type="email" value={invEmail} onChange={(e) => setInvEmail(e.target.value)} placeholder="Verified Email *" required />
          <input value={invName} onChange={(e) => setInvName(e.target.value)} placeholder="Full Name" />
          <input value={invEmployeeId} onChange={(e) => setInvEmployeeId(e.target.value)} placeholder="Employee ID" />
          <button type="submit" className="studio-btn min-h-[44px] bg-accent px-3 py-2 text-xs font-bold text-white">
            Create Invitation
          </button>
        </div>
        {generatedLink && (
          <div className="rounded-lg border border-line bg-bg p-2.5 text-xs">
            <div className="mb-1 flex items-center gap-1 font-bold text-ink">
              <Mail className="h-3.5 w-3.5 text-accent-text" /> Single-Use Invite URL (expires in 48h):
            </div>
            <input readOnly value={generatedLink} className="w-full font-mono text-[11px]" onFocus={(e) => e.currentTarget.select()} />
          </div>
        )}
      </form>
      )}

      {/* Pending Approvals Queue */}
      {secTab === 'approvals' && (
      <div className="studio-card border border-line bg-surface p-4 shadow-xs">
        <h3 className="mb-2 text-sm font-bold text-ink">
          Student Account Approval Queue ({data?.pending_approvals.length ?? 0})
        </h3>
        {data?.pending_approvals.length ? (
          <div className="space-y-2">
            {data.pending_approvals.map((p) => (
              <div key={p.username} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-bg px-3 py-2 text-xs">
                <div>
                  <strong className="text-ink">{p.full_name || p.username}</strong>{' '}
                  <span className="text-muted">({p.enrollment_number} · {p.semester} Div {p.division})</span>
                </div>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => handleDecision(p.username, 'approve')} className="studio-btn min-h-[38px] bg-emerald-600 px-3 py-1 font-bold text-white">Approve</button>
                  <button type="button" onClick={() => handleDecision(p.username, 'reject')} className="studio-btn min-h-[38px] border border-red-500/40 px-3 py-1 font-bold text-red-600">Decline</button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted">No pending student approvals in the queue.</p>
        )}
      </div>
      )}

      {/* Authentication Attempts & Security Events */}
      {secTab === 'logs' && (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="studio-card border border-line bg-surface p-4 shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-ink">Authentication Attempts Log</h3>
          <SearchFilterBar value={search} onChange={setSearch} label="Filter auth attempts" placeholder="Filter by username or email..." />
          <div className="max-h-72 overflow-auto text-xs">
            {(data?.auth_attempts.items ?? []).map((a, i) => (
              <div key={i} className="flex items-center justify-between border-t border-line py-2">
                <div>
                  <strong className="font-mono text-ink">{a.identifier}</strong>
                  <div className="text-[11px] text-muted">{a.event} · IP {a.ip_address} · {a.reason}</div>
                </div>
                <Badge variant={a.success ? 'solid' : 'outline'}>
                  {a.success ? 'PASS' : 'FAIL'}
                </Badge>
              </div>
            ))}
          </div>
          {data && (
            <div className="flex items-center justify-between text-xs text-muted">
              <span>Page {data.auth_attempts.page} / {data.auth_attempts.pages}</span>
              <div className="flex gap-1.5">
                <button type="button" disabled={data.auth_attempts.page <= 1} onClick={() => setPage((p) => p - 1)} className="min-h-[36px] rounded-lg border border-line px-2.5 py-1 disabled:opacity-45">Prev</button>
                <button type="button" disabled={data.auth_attempts.page >= data.auth_attempts.pages} onClick={() => setPage((p) => p + 1)} className="min-h-[36px] rounded-lg border border-line px-2.5 py-1 disabled:opacity-45">Next</button>
              </div>
            </div>
          )}
        </div>

        <div className="studio-card border border-line bg-surface p-4 shadow-xs space-y-2">
          <h3 className="text-sm font-bold text-ink">Recent Security &amp; Recovery Audit Events</h3>
          <div className="max-h-80 overflow-auto text-xs">
            {(data?.security_events ?? []).map((ev, i) => (
              <div key={i} className="border-t border-line py-2">
                <div className="flex justify-between">
                  <strong className="font-mono text-accent-text">{ev.action}</strong>
                  <span className="text-muted">{ev.actor}</span>
                </div>
                <div className="text-[11px] text-muted">{ev.target} — {ev.details}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      )}
    </section>
  );
}
