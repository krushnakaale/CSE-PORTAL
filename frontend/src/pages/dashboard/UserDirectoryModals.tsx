import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History, KeyRound, Laptop, ShieldAlert, Trash2 } from 'lucide-react';
import { ActiveSessionItem, AuditLogItem, User } from '../../types';
import { newPasswordInput } from '../../utils/passwordPolicy';
import { api } from '../../services/api';
import { Badge, ModalDialog, StatusAlert } from '../../components/ui/UiPrimitives';

const ROLES: Array<'student' | 'faculty' | 'hod' | 'admin'> = [
  'student',
  'faculty',
  'hod',
  'admin',
];

export type ActiveModalState =
  | { type: 'edit_profile'; user: User }
  | { type: 'institutional_info'; user: User }
  | { type: 'reset_password'; user: User }
  | { type: 'active_sessions'; user: User }
  | { type: 'activity_history'; user: User }
  | { type: 'confirm_toggle'; user: User }
  | { type: 'confirm_delete'; user: User }
  | null;

interface UserDirectoryModalsProps {
  modal: ActiveModalState;
  currentUser: User;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

interface NameCorrection {
  request_id: string;
  current_name: string;
  requested_name: string;
  reason: string;
  status: 'pending' | 'applying';
}

function NameCorrectionReview({ username, currentUser, onSuccess }: {
  username: string;
  currentUser: User;
  onSuccess: (message: string) => void;
}) {
  const path = `admin/users/${encodeURIComponent(username)}/name-corrections`;
  const { data: requests = [], isError, isPending, refetch } = useQuery<NameCorrection[]>({
    queryKey: ['name-corrections', username],
    queryFn: () => api<NameCorrection[]>(path),
  });
  const [selected, setSelected] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const request = requests.find((record) => record.request_id === selected);

  async function review(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!request || busy) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const decision = submitter?.value;
    if (decision !== 'approve' && decision !== 'reject') return;
    setBusy(true);
    setError('');
    try {
      await api('auth/reauthenticate', 'POST', { password, ...(currentUser.mfa_enabled ? { totp_code: totp } : {}) });
      const result = await api<{ status: string }>(`${path}/${encodeURIComponent(request.request_id)}?decision=${decision}`, 'PATCH');
      setSelected('');
      onSuccess(result.status === 'conflict'
        ? 'The institutional name changed before review. The request was closed without applying the change.'
        : `Name correction ${result.status}.`);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not review the request.');
    } finally {
      setPassword('');
      setTotp('');
      setBusy(false);
    }
  }

  return (
    <details className="mb-4 border-b border-line pb-3">
      <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-semibold">
        Name correction requests{requests.length ? ` (${requests.length})` : ''}
      </summary>
      {isPending && <p className="text-sm text-muted">Loading requests…</p>}
      {isError && <p className="text-sm text-muted">Requests could not be loaded.</p>}
      {!isPending && !isError && !requests.length && <p className="text-sm text-muted">No pending requests.</p>}
      {requests.length > 0 && (
        <form className="grid gap-2" onSubmit={review}>
          <label className="grid gap-1 text-sm">
            Request
            <select value={selected} onChange={(event) => setSelected(event.target.value)}>
              <option value="">Select a request</option>
              {requests.map((item) => (
                <option key={item.request_id} value={item.request_id}>{item.requested_name}</option>
              ))}
            </select>
          </label>
          {request && (
            <>
              <p className="break-words text-sm text-muted">Current name {request.current_name || 'unrecorded'}. {request.reason}</p>
              <label className="grid gap-1 text-sm">
                Your current password
                <input autoComplete="current-password" type="password" required value={password} onChange={(event) => setPassword(event.target.value)} />
              </label>
              {currentUser.mfa_enabled && (
                <label className="grid gap-1 text-sm">
                  Authenticator code
                  <input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" required value={totp} onChange={(event) => setTotp(event.target.value)} />
                </label>
              )}
              <StatusAlert kind="error" message={error} onClose={() => setError('')} />
              <div className="flex flex-wrap gap-2">
                <button className="studio-btn min-h-[44px] bg-accent px-3 text-sm font-semibold text-white" value="approve" disabled={busy}>Approve</button>
                {request.status === 'pending' && (
                  <button className="studio-btn min-h-[44px] border border-line px-3 text-sm font-semibold" value="reject" disabled={busy}>Reject</button>
                )}
              </div>
            </>
          )}
        </form>
      )}
    </details>
  );
}

export function UserDirectoryModals({
  modal,
  currentUser,
  onClose,
  onSuccess,
  onError,
}: UserDirectoryModalsProps) {
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');

  // Profile fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [altEmail, setAltEmail] = useState('');
  const [office, setOffice] = useState('');
  const [bio, setBio] = useState('');

  // Institutional fields
  const [instRole, setInstRole] = useState<'student' | 'faculty' | 'hod' | 'admin'>('student');
  const [instEmail, setInstEmail] = useState('');
  const [instEnroll, setInstEnroll] = useState('');
  const [instRoll, setInstRoll] = useState('');
  const [instEmpId, setInstEmpId] = useState('');
  const [instDesig, setInstDesig] = useState('');
  const [instDept, setInstDept] = useState('');
  const [instSem, setInstSem] = useState('');
  const [instDiv, setInstDiv] = useState('');
  const [instYear, setInstYear] = useState('');

  // Reset password
  const [newPassword, setNewPassword] = useState('');

  // Sessions & Activity
  const [sessions, setSessions] = useState<ActiveSessionItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsReadyKey, setSessionsReadyKey] = useState('');
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsReadyKey, setLogsReadyKey] = useState('');

  useEffect(() => {
    setLocalError('');
    setBusy(false);
    if (!modal) return;
    const u = modal.user;
    const key = `${modal.type}:${u.username}`;

    if (modal.type === 'edit_profile') {
      setFullName(u.full_name || '');
      setPhone(u.phone || '');
      setAltEmail(u.alternate_email || '');
      setOffice(u.office_location || '');
      setBio(u.bio || '');
    } else if (modal.type === 'institutional_info') {
      setInstRole((u.role as any) || 'student');
      setFullName(u.full_name || '');
      setInstEmail(u.email || '');
      setInstEnroll(u.enrollment_number || '');
      setInstRoll(u.roll_number || '');
      setInstEmpId(u.employee_id || '');
      setInstDesig(u.designation || '');
      setInstDept(u.department || 'Computer Science & Engineering');
      setInstSem(u.semester || '');
      setInstDiv(u.division || '');
      setInstYear(u.academic_year || '');
    } else if (modal.type === 'reset_password') {
      setNewPassword('');
    } else if (modal.type === 'active_sessions') {
      setSessions([]);
      setSessionsLoading(true);
      api<ActiveSessionItem[]>(`admin/users/${encodeURIComponent(u.username)}/sessions`)
        .then((res) => {
          setSessions(res);
          setSessionsReadyKey(key);
        })
        .catch((err) => setLocalError(err instanceof Error ? err.message : 'Failed to load sessions'))
        .finally(() => setSessionsLoading(false));
    } else if (modal.type === 'activity_history') {
      setLogs([]);
      setLogsLoading(true);
      api<AuditLogItem[]>(`admin/users/${encodeURIComponent(u.username)}/activity`)
        .then((res) => {
          setLogs(res);
          setLogsReadyKey(key);
        })
        .catch((err) => setLocalError(err instanceof Error ? err.message : 'Failed to load activity'))
        .finally(() => setLogsLoading(false));
    }
  }, [modal]);

  if (!modal) return null;

  const u = modal.user;

  const titles: Record<NonNullable<ActiveModalState>['type'], string> = {
    edit_profile: `Edit Profile · @${u.username}`,
    institutional_info: `Institutional Info · @${u.username}`,
    reset_password: `Reset Password · @${u.username}`,
    active_sessions: `Active Sessions · @${u.username}`,
    activity_history: `Activity History · @${u.username}`,
    confirm_toggle: `${u.active === false ? 'Activate' : 'Deactivate'} Account · @${u.username}`,
    confirm_delete: `Delete Account · @${u.username}`,
  };

  const reloadSessions = async () => {
    setSessionsLoading(true);
    try {
      const list = await api<ActiveSessionItem[]>(
        `admin/users/${encodeURIComponent(u.username)}/sessions`
      );
      setSessions(list);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to reload sessions');
    } finally {
      setSessionsLoading(false);
    }
  };

  return (
    <ModalDialog
      open={Boolean(modal)}
      title={titles[modal.type]}
      onClose={onClose}
      maxWidth={
        modal.type === 'reset_password' ||
        modal.type === 'confirm_toggle' ||
        modal.type === 'confirm_delete'
          ? 'max-w-md'
          : 'max-w-xl'
      }
    >
      <div className="mb-3">
        <StatusAlert kind="error" message={localError} onClose={() => setLocalError('')} />
      </div>

      {/* 1. Edit Profile */}
      {modal.type === 'edit_profile' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setLocalError('');
            try {
              await api(`admin/users/${encodeURIComponent(u.username)}`, 'PUT', {
                full_name: fullName,
                phone,
                alternate_email: altEmail,
                office_location: office,
                bio,
              });
              onSuccess(`Updated profile information for "@${u.username}".`);
              onClose();
            } catch (err) {
              setLocalError(err instanceof Error ? err.message : 'Failed to save profile');
            } finally {
              setBusy(false);
            }
          }}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Full Name
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Phone
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 ..." />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Alternate Email
            <input type="email" value={altEmail} onChange={(e) => setAltEmail(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Office Location
            <input value={office} onChange={(e) => setOffice(e.target.value)} placeholder="Block B, Room 304" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink sm:col-span-2">
            Bio
            <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} />
          </label>
          <div className="mt-2 flex gap-2 sm:col-span-2">
            <button disabled={busy} className="studio-btn bg-accent px-4 py-2 text-xs font-bold text-white">
              {busy ? 'Saving...' : 'Save Profile'}
            </button>
            <button type="button" onClick={onClose} className="studio-btn border border-line px-4 py-2 text-xs font-semibold text-ink">
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* 2. Institutional Info */}
      {modal.type === 'institutional_info' && (
        <NameCorrectionReview key={u.username} username={u.username} currentUser={currentUser} onSuccess={(message) => {
          onSuccess(message);
          onClose();
        }} />
      )}
      {modal.type === 'institutional_info' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setLocalError('');
            try {
              await api(`admin/users/${encodeURIComponent(u.username)}`, 'PUT', {
                role: instRole,
                full_name: fullName,
                email: instEmail,
                enrollment_number: instEnroll,
                roll_number: instRoll,
                employee_id: instEmpId,
                designation: instDesig,
                department: instDept,
                semester: instSem,
                division: instDiv,
                academic_year: instYear,
              });
              onSuccess(`Updated institutional record for "@${u.username}".`);
              onClose();
            } catch (err) {
              setLocalError(err instanceof Error ? err.message : 'Failed to update institutional info');
            } finally {
              setBusy(false);
            }
          }}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Role
            <select
              value={instRole}
              onChange={(e) => setInstRole(e.target.value as any)}
              disabled={u.username === currentUser.username}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Official Email
            <input type="email" value={instEmail} onChange={(e) => setInstEmail(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Department
            <input value={instDept} onChange={(e) => setInstDept(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Employee ID
            <input value={instEmpId} onChange={(e) => setInstEmpId(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Designation
            <input value={instDesig} onChange={(e) => setInstDesig(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Enrollment Number
            <input value={instEnroll} onChange={(e) => setInstEnroll(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Roll Number
            <input value={instRoll} onChange={(e) => setInstRoll(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Semester / Division
            <div className="flex gap-2">
              <input placeholder="Sem" value={instSem} onChange={(e) => setInstSem(e.target.value)} className="w-2/3" />
              <input placeholder="Div" value={instDiv} onChange={(e) => setInstDiv(e.target.value)} className="w-1/3" />
            </div>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink sm:col-span-2">
            Academic Year
            <input placeholder="e.g. 2025-26" value={instYear} onChange={(e) => setInstYear(e.target.value)} />
          </label>
          <div className="mt-2 flex gap-2 sm:col-span-2">
            <button disabled={busy} className="studio-btn bg-accent px-4 py-2 text-xs font-bold text-white">
              {busy ? 'Saving...' : 'Save Institutional Changes'}
            </button>
            <button type="button" onClick={onClose} className="studio-btn border border-line px-4 py-2 text-xs font-semibold text-ink">
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* 3. Reset Password */}
      {modal.type === 'reset_password' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setLocalError('');
            try {
              await api(`admin/users/${encodeURIComponent(u.username)}/password`, 'PUT', {
                password: newPassword,
              });
              onSuccess(`Password updated for "@${u.username}".`);
              onClose();
            } catch (err) {
              setLocalError(err instanceof Error ? err.message : 'Password reset failed');
            } finally {
              setBusy(false);
            }
          }}
          className="flex flex-col gap-3"
        >
          <div className="flex items-center gap-2 text-xs text-muted">
            <KeyRound className="h-4 w-4 text-accent-text" />
            <span>Enter a password with 6–8 digits.</span>
          </div>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            New Password
            <input
              required
              type="password"
              {...newPasswordInput}
              placeholder="6–8 digits"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </label>
          <div className="mt-1 flex gap-2">
            <button disabled={busy} className="studio-btn bg-accent px-4 py-2 text-xs font-bold text-white">
              {busy ? 'Updating...' : 'Save Password'}
            </button>
            <button type="button" onClick={onClose} className="studio-btn border border-line px-4 py-2 text-xs font-semibold text-ink">
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* 4. Active Sessions */}
      {modal.type === 'active_sessions' && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-muted">
              <Laptop className="h-4 w-4 text-accent-text" />
              <span>{sessions.length} active session(s)</span>
            </div>
            {sessions.some((s) => !s.is_current) && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const res = await api<{ revoked: number }>(
                      `admin/users/${encodeURIComponent(u.username)}/sessions/revoke-all`,
                      'POST'
                    );
                    await reloadSessions();
                    onSuccess(`Revoked ${res.revoked} session(s) for "@${u.username}".`);
                  } catch (err) {
                    setLocalError(err instanceof Error ? err.message : 'Failed to revoke sessions');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="studio-btn border border-red-500/35 px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-500/10"
              >
                Revoke All
              </button>
            )}
          </div>

          {sessionsLoading || sessionsReadyKey !== `active_sessions:${u.username}` ? (
            <p className="py-4 text-xs text-muted">Loading active sessions...</p>
          ) : sessions.length ? (
            <div className="flex max-h-72 flex-col gap-2 overflow-y-auto">
              {sessions.map((s) => (
                <div
                  key={s.session_id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-line bg-bg p-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-ink">{s.ip_address}</span>
                      {s.is_current && <Badge variant="success">Current session</Badge>}
                    </div>
                    <p className="mt-0.5 truncate text-muted">{s.user_agent}</p>
                    {s.created_at && (
                      <p className="font-mono text-[10px] text-muted">
                        Started: {s.created_at.slice(0, 19).replace('T', ' ')} UTC
                      </p>
                    )}
                  </div>
                  {!s.is_current && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await api(
                            `admin/users/${encodeURIComponent(u.username)}/sessions/${encodeURIComponent(s.session_id)}`,
                            'DELETE'
                          );
                          await reloadSessions();
                        } catch (err) {
                          setLocalError(err instanceof Error ? err.message : 'Revoke failed');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="rounded-lg border border-red-500/35 px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-500/10"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-line p-4 text-center text-xs text-muted">
              No active sessions for @{u.username}.
            </p>
          )}
        </div>
      )}

      {/* 5. Activity History */}
      {modal.type === 'activity_history' && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 text-xs text-muted">
            <History className="h-4 w-4 text-accent-text" />
            <span>Audit events involving @{u.username}</span>
          </div>
          {logsLoading || logsReadyKey !== `activity_history:${u.username}` ? (
            <p className="py-4 text-xs text-muted">Loading audit logs...</p>
          ) : logs.length ? (
            <div className="max-h-80 divide-y divide-line overflow-y-auto border-y border-line text-xs">
              {logs.map((log, i) => (
                <div key={i} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-accent-text">{log.action}</div>
                    <div className="text-muted">
                      Actor: <strong className="text-ink">{log.actor}</strong> · Target: {log.target}
                    </div>
                    {log.details && <div className="truncate text-muted">{log.details}</div>}
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-muted">
                    {log.created_at ? log.created_at.slice(0, 16).replace('T', ' ') : '—'}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-line p-4 text-center text-xs text-muted">
              No audit log history recorded for @{u.username}.
            </p>
          )}
        </div>
      )}

      {/* 6. Confirm Activate / Deactivate */}
      {modal.type === 'confirm_toggle' && (
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3 rounded-lg border border-line bg-bg p-3 text-xs text-muted">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p>
              {u.active === false
                ? `Re-enabling "@${u.username}" will permit sign-in access again.`
                : `Deactivating "@${u.username}" will immediately block new logins and revoke all active sessions.`}
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="studio-btn border border-line px-4 py-2 text-xs font-semibold text-ink">
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setLocalError('');
                const nextActive = u.active === false;
                try {
                  await api(`admin/users/${encodeURIComponent(u.username)}/status`, 'PATCH', {
                    active: nextActive,
                  });
                  onSuccess(`${nextActive ? 'Activated' : 'Deactivated'} user "@${u.username}".`);
                  onClose();
                } catch (err) {
                  setLocalError(err instanceof Error ? err.message : 'Status update failed');
                } finally {
                  setBusy(false);
                }
              }}
              className={`studio-btn px-4 py-2 text-xs font-bold text-white ${
                u.active === false ? 'bg-accent' : 'bg-red-600'
              }`}
            >
              {busy ? 'Updating...' : u.active === false ? 'Confirm Activate' : 'Confirm Deactivate'}
            </button>
          </div>
        </div>
      )}

      {/* 7. Confirm Delete */}
      {modal.type === 'confirm_delete' && (
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3 rounded-lg border border-red-500/30 bg-red-500/8 p-3 text-xs text-red-700 dark:text-red-300">
            <Trash2 className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Permanently delete user <strong>@{u.username}</strong>? Active sessions will be revoked immediately and cannot be undone.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="studio-btn border border-line px-4 py-2 text-xs font-semibold text-ink">
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setLocalError('');
                try {
                  await api(`admin/users/${encodeURIComponent(u.username)}`, 'DELETE');
                  onSuccess(`Deleted user "@${u.username}".`);
                  onClose();
                } catch (err) {
                  setLocalError(err instanceof Error ? err.message : 'Delete failed');
                } finally {
                  setBusy(false);
                }
              }}
              className="studio-btn bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
            >
              {busy ? 'Deleting...' : 'Delete Permanently'}
            </button>
          </div>
        </div>
      )}
    </ModalDialog>
  );
}
