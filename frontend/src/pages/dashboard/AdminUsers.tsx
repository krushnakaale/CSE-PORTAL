import React, { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { User } from '../../types';
import { Badge, ModalDialog, StatusAlert } from '../../components/ui/UiPrimitives';

interface AdminUsersProps {
  currentUser: User;
  onError: (msg: string) => void;
}

const ROLES: Array<'student' | 'faculty' | 'hod' | 'admin'> = [
  'student',
  'faculty',
  'hod',
  'admin',
];

export function AdminUsers({ currentUser, onError }: AdminUsersProps) {
  const [users, setUsers] = useState<User[]>([]);
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [semester, setSemester] = useState('Semester VI');
  const [role, setRole] = useState<'student' | 'faculty' | 'hod' | 'admin'>('student');
  const [password, setPassword] = useState('');
  const [filterRole, setFilterRole] = useState<string>('all');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const [resetTarget, setResetTarget] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [editTarget, setEditTarget] = useState<User | null>(null);
  const [instRole, setInstRole] = useState<'student' | 'faculty' | 'hod' | 'admin'>('student');
  const [instName, setInstName] = useState('');
  const [instEmail, setInstEmail] = useState('');
  const [instEnroll, setInstEnroll] = useState('');
  const [instRoll, setInstRoll] = useState('');
  const [instEmpId, setInstEmpId] = useState('');
  const [instDesig, setInstDesig] = useState('');
  const [instSem, setInstSem] = useState('');
  const [instDiv, setInstDiv] = useState('');

  async function refresh() {
    try {
      const list = await api<User[]>('admin/users');
      setUsers(list);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatus('');
    onError('');
    try {
      await api('admin/users', 'POST', {
        username,
        role,
        password,
        full_name: fullName,
        email,
        semester: role === 'student' ? semester : '',
      });
      setStatus(`Created ${role} account "${username.trim()}".`);
      setUsername('');
      setFullName('');
      setEmail('');
      setPassword('');
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleActive(target: User) {
    onError('');
    setStatus('');
    const nextActive = target.active === false;
    try {
      await api(`admin/users/${encodeURIComponent(target.username)}/status`, 'PATCH', {
        active: nextActive,
      });
      setStatus(
        `${nextActive ? 'Activated' : 'Deactivated'} user "${target.username}".`
      );
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleResetPassword(e: React.FormEvent, targetUsername: string) {
    e.preventDefault();
    setBusy(true);
    setStatus('');
    onError('');
    try {
      await api(`admin/users/${encodeURIComponent(targetUsername)}/password`, 'PUT', {
        password: newPassword,
      });
      setStatus(`Password updated for "${targetUsername}".`);
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(targetUsername: string) {
    if (!confirm(`Delete user "${targetUsername}"? Their active sessions will be revoked.`)) {
      return;
    }
    setStatus('');
    onError('');
    try {
      await api(`admin/users/${encodeURIComponent(targetUsername)}`, 'DELETE');
      setStatus(`Deleted user "${targetUsername}".`);
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  }

  const visibleUsers =
    filterRole === 'all' ? users : users.filter((u) => u.role === filterRole);

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-accent-text">
            ACCESS CONTROL
          </span>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Users &amp; roles
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge>{users.length} total users</Badge>
          {ROLES.map((r) => (
            <Badge key={r}>
              {users.filter((u) => u.role === r).length} {r}
            </Badge>
          ))}
        </div>
      </div>

      <StatusAlert kind="success" message={status} onClose={() => setStatus('')} />

      <form
        onSubmit={handleCreate}
        className="studio-card flex max-w-4xl flex-col gap-4 border border-line bg-surface p-6 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-ink">Create new account</h3>
          <small className="text-xs font-medium text-muted">
            Password must be 12–256 characters
          </small>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
            Username
            <input
              required
              minLength={2}
              maxLength={100}
              placeholder="e.g. cs2026_01"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
            Role
            <select
              value={role}
              onChange={(e) =>
                setRole(e.target.value as 'student' | 'faculty' | 'hod' | 'admin')
              }
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r.toUpperCase()}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
            Password (12+ chars)
            <input
              required
              type="password"
              minLength={12}
              maxLength={256}
              placeholder="Minimum 12 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
            Full Name
            <input
              placeholder="Optional full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
            Email
            <input
              type="email"
              placeholder="Optional academic email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>

          {role === 'student' && (
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              Semester
              <input
                placeholder="e.g. Semester VI"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
              />
            </label>
          )}
        </div>

        <div>
          <button
            disabled={busy}
            className="studio-btn bg-accent px-5 py-2.5 text-sm font-bold text-white transition hover:brightness-90 disabled:opacity-60"
          >
            {busy ? 'Creating...' : 'Create user'}
          </button>
        </div>
      </form>

      <div className="flex flex-wrap gap-2.5" role="tablist" aria-label="Filter users by role">
        <button
          type="button"
          onClick={() => setFilterRole('all')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition ${
            filterRole === 'all'
              ? 'border-accent bg-accent text-white'
              : 'border-line bg-surface text-ink hover:border-accent-text'
          }`}
        >
          All <span className="rounded-full bg-current/15 px-2 py-0.5">{users.length}</span>
        </button>
        {ROLES.map((r) => (
          <button
            type="button"
            key={r}
            onClick={() => setFilterRole(r)}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition ${
              filterRole === r
                ? 'border-accent bg-accent text-white'
                : 'border-line bg-surface text-ink hover:border-accent-text'
            }`}
          >
            {r.toUpperCase()}{' '}
            <span className="rounded-full bg-current/15 px-2 py-0.5">
              {users.filter((u) => u.role === r).length}
            </span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visibleUsers.map((u) => {
          const isSelf = u.username === currentUser.username;
          const isResetting = resetTarget === u.username;
          const isActive = u.active !== false;

          return (
            <article
              key={u.username}
              className="studio-card flex flex-col border border-line bg-surface p-5 shadow-xs"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Badge variant={u.role === 'admin' ? 'solid' : 'soft'}>
                    {u.role.toUpperCase()}
                  </Badge>
                  {!isActive && <Badge variant="danger">Inactive</Badge>}
                </div>
                {isSelf && (
                  <small className="font-mono text-[11px] font-semibold text-muted">
                    Current session
                  </small>
                )}
              </div>
              <h3 className="text-lg font-bold text-ink">{u.username}</h3>
              {(u.full_name || u.semester) && (
                <p className="text-xs text-muted">
                  {u.full_name} {u.semester ? `· ${u.semester}` : ''}
                </p>
              )}

              {isResetting ? (
                <form
                  className="mt-3.5 flex flex-col gap-3"
                  onSubmit={(e) => handleResetPassword(e, u.username)}
                >
                  <input
                    required
                    type="password"
                    minLength={12}
                    maxLength={256}
                    placeholder="New password (12+ chars)"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full"
                  />
                  <div className="flex items-center gap-2 border-t border-line pt-3">
                    <button
                      disabled={busy}
                      className="studio-btn bg-accent px-4 py-2 text-xs font-bold text-white"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResetTarget(null);
                        setNewPassword('');
                      }}
                      className="studio-btn border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditTarget(u);
                      setInstRole(u.role as any);
                      setInstName(u.full_name || '');
                      setInstEmail(u.email || '');
                      setInstEnroll(u.enrollment_number || '');
                      setInstRoll(u.roll_number || '');
                      setInstEmpId(u.employee_id || '');
                      setInstDesig(u.designation || '');
                      setInstSem(u.semester || '');
                      setInstDiv(u.division || '');
                    }}
                    className="studio-btn border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-accent-text hover:text-accent-text"
                  >
                    Institutional Info
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setResetTarget(u.username);
                      setNewPassword('');
                    }}
                    className="studio-btn border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-accent-text hover:text-accent-text"
                  >
                    Reset password
                  </button>
                  {!isSelf && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(u)}
                        className="studio-btn border border-line bg-bg px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent-text"
                      >
                        {isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(u.username)}
                        className="studio-btn ml-auto border border-red-500/35 px-3 py-1.5 text-xs font-bold text-red-600 transition hover:bg-red-500/10"
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
      <ModalDialog
        open={Boolean(editTarget)}
        title={editTarget ? `Institutional Record · @${editTarget.username}` : 'Institutional Record'}
        onClose={() => setEditTarget(null)}
        maxWidth="max-w-xl"
      >
        {editTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              onError('');
              try {
                await api(`admin/users/${encodeURIComponent(editTarget.username)}`, 'PUT', {
                  role: instRole,
                  full_name: instName,
                  email: instEmail,
                  enrollment_number: instEnroll,
                  roll_number: instRoll,
                  employee_id: instEmpId,
                  designation: instDesig,
                  semester: instSem,
                  division: instDiv,
                });
                setStatus(`Updated institutional record for "@${editTarget.username}".`);
                setEditTarget(null);
                await refresh();
              } catch (err) {
                onError(err instanceof Error ? err.message : 'Failed to update record');
              } finally {
                setBusy(false);
              }
            }}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          >
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Role
              <select value={instRole} onChange={(e) => setInstRole(e.target.value as any)} disabled={editTarget.username === currentUser.username}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>{r.toUpperCase()}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Official Full Name
              <input value={instName} onChange={(e) => setInstName(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Official Email
              <input type="email" value={instEmail} onChange={(e) => setInstEmail(e.target.value)} />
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
            <div className="mt-2 flex gap-2 sm:col-span-2">
              <button disabled={busy} className="studio-btn bg-accent px-4 py-2 text-xs font-bold text-white">
                {busy ? 'Saving...' : 'Save Institutional Changes'}
              </button>
              <button type="button" onClick={() => setEditTarget(null)} className="studio-btn border border-line px-4 py-2 text-xs font-semibold text-ink">
                Cancel
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </section>
  );
}
