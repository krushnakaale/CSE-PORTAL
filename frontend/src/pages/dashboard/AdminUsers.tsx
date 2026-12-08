import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-react';
import { newPasswordInput } from '../../utils/passwordPolicy';
import { api } from '../../services/api';
import { User, UserDirectoryResponse } from '../../types';
import { Badge, SearchFilterBar, StatusAlert } from '../../components/ui/UiPrimitives';
import { UserActionMenu, UserMenuActionId } from '../../components/ui/UserActionMenu';
import { getInitials } from '../../utils/contentParsers';
import { ActiveModalState, UserDirectoryModals } from './UserDirectoryModals';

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
  // Create Account state (preserved untouched)
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [semester, setSemester] = useState('Semester VI');
  const [role, setRole] = useState<'student' | 'faculty' | 'hod' | 'admin'>('student');
  const [password, setPassword] = useState('');
  const [filterRole, setFilterRole] = useState<string>('all');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  // Server-backed User Directory state
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [loadingDir, setLoadingDir] = useState(false);
  const [directory, setDirectory] = useState<UserDirectoryResponse>({
    items: [],
    total: 0,
    page: 1,
    limit: 10,
    pages: 1,
    role_counts: { all: 0, student: 0, faculty: 0, hod: 0, admin: 0 },
  });

  // Contextual Menu & Active Modal state
  const [menuState, setMenuState] = useState<{
    user: User;
    anchorEl: HTMLElement;
  } | null>(null);
  const [activeModal, setActiveModal] = useState<ActiveModalState>(null);

  useEffect(() => {
    if (searchInput === debouncedQuery) return;
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput);
      setPage(1);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput, debouncedQuery]);

  async function refresh(targetPage = page) {
    setLoadingDir(true);
    try {
      const params = new URLSearchParams({
        q: debouncedQuery,
        role: filterRole,
        status: statusFilter,
        page: String(targetPage),
        limit: String(limit),
      });
      const res = await api<UserDirectoryResponse>(`admin/users/directory?${params.toString()}`);
      setDirectory(res);
      if (res.page !== page) setPage(res.page);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingDir(false);
    }
  }

  useEffect(() => {
    refresh(page);
  }, [debouncedQuery, filterRole, statusFilter, page, limit]);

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
      await refresh(1);
      setPage(1);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const handleMenuAction = (action: UserMenuActionId, user: User) => {
    if (action === 'toggle_status') {
      setActiveModal({ type: 'confirm_toggle', user });
    } else if (action === 'delete_account') {
      setActiveModal({ type: 'confirm_delete', user });
    } else {
      setActiveModal({ type: action, user });
    }
  };

  const roleCounts = directory.role_counts;
  const visibleUsers = directory.items;
  const startIdx = directory.total === 0 ? 0 : (directory.page - 1) * directory.limit + 1;
  const endIdx = Math.min(directory.page * directory.limit, directory.total);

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
          <Badge>{roleCounts.all} total users</Badge>
          {ROLES.map((r) => (
            <Badge key={r}>
              {roleCounts[r]} {r}
            </Badge>
          ))}
        </div>
      </div>

      <StatusAlert kind="success" message={status} onClose={() => setStatus('')} />

      {/* Preserved Create Account Form */}
      <form
        onSubmit={handleCreate}
        className="studio-card flex max-w-4xl flex-col gap-4 border border-line bg-surface p-6 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-center text-lg font-bold text-ink">Create new account</h3>
          <small className="text-xs font-medium text-muted">
            Password must contain 6–8 digits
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
            Password (6–8 digits)
            <input
              required
              type="password"
              {...newPasswordInput}
              placeholder="6–8 digits"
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

      {/* Preserved Role Filter Tabs */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto sm:flex-wrap sm:gap-2.5" role="tablist" aria-label="Filter users by role">
        <button
          type="button"
          onClick={() => {
            setFilterRole('all');
            setPage(1);
          }}
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-bold transition sm:gap-2 sm:rounded-xl sm:px-4 sm:py-2 ${
            filterRole === 'all'
              ? 'border-accent bg-accent text-white'
              : 'border-line bg-surface text-ink hover:border-accent-text'
          }`}
        >
          All <span className="rounded-full bg-current/15 px-2 py-0.5">{roleCounts.all}</span>
        </button>
        {ROLES.map((r) => (
          <button
            type="button"
            key={r}
            onClick={() => {
              setFilterRole(r);
              setPage(1);
            }}
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-bold transition sm:gap-2 sm:rounded-xl sm:px-4 sm:py-2 ${
              filterRole === r
                ? 'border-accent bg-accent text-white'
                : 'border-line bg-surface text-ink hover:border-accent-text'
            }`}
          >
            {r.toUpperCase()}{' '}
            <span className="rounded-full bg-current/15 px-2 py-0.5">
              {roleCounts[r]}
            </span>
          </button>
        ))}
      </div>

      {/* REDESIGNED USER DIRECTORY: Server Search, Compact Strips & Pagination */}
      <div id="user-directory" className="flex flex-col gap-3">
        {/* Directory Search, Status & Page-Size Bar */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
          <div className="col-span-2 min-w-0 sm:col-span-1">
            <SearchFilterBar
              value={searchInput}
              onChange={setSearchInput}
              label="Search users directory"
              placeholder="Search by full name, @username, email, or enrollment/employee ID..."
            />
          </div>
          <select
            aria-label="Filter by account status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | 'active' | 'inactive');
              setPage(1);
            }}
            className="compact-filter-select text-xs font-semibold"
          >
            <option value="all">All statuses</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </select>
          <select
            aria-label="Users per page"
            value={limit}
            onChange={(e) => {
              setLimit(Number(e.target.value));
              setPage(1);
            }}
            className="compact-filter-select text-xs font-semibold"
          >
            <option value={10}>10 / page</option>
            <option value={20}>20 / page</option>
            <option value={50}>50 / page</option>
          </select>
        </div>

        {/* Column Header Strip */}
        <div className="hidden items-center gap-3 px-4 pt-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-muted sm:grid sm:grid-cols-[minmax(0,1fr)_96px_96px_36px]">
          <span>User</span>
          <span>Role</span>
          <span>Status</span>
          <span className="text-right">Act</span>
        </div>

        {/* Single-Line Compact User Strips */}
        {loadingDir && !visibleUsers.length ? (
          <div className="flex flex-col gap-1.5" aria-busy="true">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-14 animate-pulse rounded-lg border border-line bg-surface px-4"
              />
            ))}
          </div>
        ) : visibleUsers.length ? (
          <div className="flex flex-col gap-1.5" role="list" aria-label="User directory">
            {visibleUsers.map((u) => {
              const isSelf = u.username === currentUser.username;
              const isActive = u.active !== false;
              const isMenuOpen = menuState?.user.username === u.username;
              const secondaryMeta = [
                `@${u.username}`,
                u.email || u.enrollment_number || u.employee_id || u.semester || '',
              ]
                .filter(Boolean)
                .join(' · ');

              return (
                <div
                  key={u.username}
                  role="listitem"
                  className="flex min-h-14 items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-2 transition-colors duration-150 hover:border-accent/40 hover:bg-bg/60 sm:grid sm:grid-cols-[minmax(0,1fr)_96px_96px_36px]"
                >
                  {/* Avatar (36px) + Name (14px medium) & Secondary Info (12px) */}
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full border border-line bg-bg">
                      {u.profile_photo_url ? (
                        <img
                          src={u.profile_photo_url}
                          alt={u.full_name || u.username}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <div className="grid h-full w-full place-items-center bg-accent/12 font-mono text-xs font-semibold text-accent-text">
                          {getInitials(u.full_name || u.username)}
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-ink">
                          {u.full_name || u.username}
                        </span>
                        {isSelf && (
                          <span className="shrink-0 rounded border border-line bg-bg px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted">
                            You
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 truncate text-xs text-muted">
                        <span className="truncate">{secondaryMeta}</span>
                        <span className="shrink-0 font-mono uppercase sm:hidden">
                          · {u.role}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Aligned Role Column (Desktop/Tablet) */}
                  <div className="hidden items-center sm:flex">
                    <span className="rounded-md border border-line bg-bg px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-ink">
                      {u.role}
                    </span>
                  </div>

                  {/* Aligned Status Column */}
                  <div className="flex shrink-0 items-center gap-1.5 text-xs">
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        isActive ? 'bg-emerald-500' : 'bg-red-500'
                      }`}
                    />
                    <span
                      className={
                        isActive
                          ? 'font-medium text-ink'
                          : 'font-medium text-red-600 dark:text-red-400'
                      }
                    >
                      {isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>

                  {/* Three-Dot Action Trigger */}
                  <div className="flex shrink-0 justify-end">
                    <button
                      type="button"
                      aria-label={`Actions for ${u.username}`}
                      aria-haspopup="menu"
                      aria-expanded={isMenuOpen}
                      onClick={(e) => {
                        const anchor = e.currentTarget;
                        setMenuState((prev) =>
                          prev?.user.username === u.username ? null : { user: u, anchorEl: anchor }
                        );
                      }}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-bg hover:text-ink"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-line bg-surface px-4 py-8 text-center text-xs text-muted">
            No user accounts match the current search or filter criteria.
          </div>
        )}

        {/* Pagination Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-xs text-muted">
          <span className="font-mono">
            Showing {startIdx}–{endIdx} of {directory.total} · Page {directory.page} / {directory.pages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={directory.page <= 1 || loadingDir}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink transition hover:border-accent-text disabled:opacity-45"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              type="button"
              disabled={directory.page >= directory.pages || loadingDir}
              onClick={() => setPage((p) => Math.min(directory.pages, p + 1))}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink transition hover:border-accent-text disabled:opacity-45"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Portal-Rendered Contextual Action Menu (Desktop Popover / Mobile Bottom Sheet) */}
      <UserActionMenu
        open={Boolean(menuState)}
        user={menuState?.user ?? null}
        isSelf={menuState?.user.username === currentUser.username}
        anchorEl={menuState?.anchorEl ?? null}
        onClose={() => setMenuState(null)}
        onAction={handleMenuAction}
      />

      {/* Action Modals (Profile, Institutional Info, Password Reset, Sessions, Activity, Confirmations) */}
      <UserDirectoryModals
        modal={activeModal}
        currentUser={currentUser}
        onClose={() => setActiveModal(null)}
        onSuccess={async (msg) => {
          setStatus(msg);
          await refresh(directory.page);
        }}
        onError={onError}
      />
    </section>
  );
}
