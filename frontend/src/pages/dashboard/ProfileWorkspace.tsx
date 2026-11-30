import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  Camera,
  CheckCircle2,
  KeyRound,
  Laptop,
  Lock,
  Palette,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import {
  ActiveSessionItem,
  APPEARANCE_MODES,
  AppearanceMode,
  AuditLogItem,
  NotificationPreferences,
  THEMES,
  User,
} from '../../types';
import { api, zodValidator } from '../../services/api';
import { useTheme } from '../../themes/ThemeContext';
import { Badge, SkeletonGrid, StatusAlert } from '../../components/ui/UiPrimitives';
import { getInitials } from '../../utils/contentParsers';

const optionalHttpUrl = z
  .string()
  .max(250)
  .refine(
    (v) => !v.trim() || v.trim().startsWith('https://') || v.trim().startsWith('http://'),
    'Links must start with https:// or http://'
  );

const profileSchema = z.object({
  full_name: z.string().min(2, 'Full name should be at least 2 characters').max(120),
  phone: z.string().max(40),
  alternate_email: z
    .string()
    .max(150)
    .refine((v) => !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()), 'Enter a valid email address'),
  bio: z.string().max(1000),
  office_location: z.string().max(120),
  github: optionalHttpUrl,
  linkedin: optionalHttpUrl,
  portfolio: optionalHttpUrl,
  orcid: optionalHttpUrl,
});

type ProfileFormValues = z.infer<typeof profileSchema>;

const passwordSchema = z
  .object({
    current_password: z.string().min(1, 'Current password is required'),
    new_password: z.string().min(12, 'New password must be at least 12 characters').max(256),
    confirm_password: z.string().min(12, 'Please confirm your new password'),
    revoke_other_sessions: z.boolean(),
  })
  .refine((d) => d.new_password === d.confirm_password, {
    message: 'New password and confirmation do not match',
    path: ['confirm_password'],
  });

type PasswordFormValues = z.infer<typeof passwordSchema>;

export function ProfileWorkspace({
  user,
  onUserUpdated,
}: {
  user: User;
  onUserUpdated: (updated: User) => void;
}) {
  const [subTab, setSubTab] = useState<'profile' | 'security' | 'preferences' | 'sessions'>('profile');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);

  const { theme, mode, setTheme, setMode } = useTheme();

  const {
    data: profile,
    isLoading,
    refetch: refetchProfile,
  } = useQuery<User>({
    queryKey: ['my-profile', user.username],
    queryFn: () => api<User>('profile'),
  });

  const { data: sessions = [], refetch: refetchSessions } = useQuery<ActiveSessionItem[]>({
    queryKey: ['my-sessions', user.username],
    queryFn: () => api<ActiveSessionItem[]>('profile/sessions'),
    enabled: subTab === 'sessions',
  });

  const { data: activity = [] } = useQuery<AuditLogItem[]>({
    queryKey: ['my-activity', user.username],
    queryFn: () => api<AuditLogItem[]>('profile/activity'),
    enabled: subTab === 'sessions',
  });

  const activeUser = profile ?? user;
  const completion = activeUser.profile_completion ?? {
    percent: 0,
    completed: 0,
    total: 6,
    missing: [],
  };

  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(
    activeUser.notification_prefs ?? {
      email_alerts: true,
      academic_updates: true,
      event_reminders: true,
      notice_digest: true,
    }
  );

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodValidator(profileSchema),
    values: {
      full_name: activeUser.full_name || '',
      phone: activeUser.phone || '',
      alternate_email: activeUser.alternate_email || '',
      bio: activeUser.bio || '',
      office_location: activeUser.office_location || '',
      github: activeUser.social_links?.github || '',
      linkedin: activeUser.social_links?.linkedin || '',
      portfolio: activeUser.social_links?.portfolio || '',
      orcid: activeUser.social_links?.orcid || '',
    },
  });

  const {
    register: registerPw,
    handleSubmit: handlePwSubmit,
    reset: resetPw,
    formState: { errors: pwErrors, isSubmitting: pwSubmitting },
  } = useForm<PasswordFormValues>({
    resolver: zodValidator(passwordSchema),
    defaultValues: {
      current_password: '',
      new_password: '',
      confirm_password: '',
      revoke_other_sessions: true,
    },
  });

  const onSaveProfile = async (vals: ProfileFormValues) => {
    setError('');
    setStatus('');
    try {
      const updated = await api<User>('profile', 'PUT', {
        full_name: vals.full_name,
        phone: vals.phone,
        alternate_email: vals.alternate_email,
        bio: vals.bio,
        office_location: vals.office_location,
        social_links: {
          github: vals.github,
          linkedin: vals.linkedin,
          portfolio: vals.portfolio,
          orcid: vals.orcid,
        },
        notification_prefs: notifPrefs,
      });
      onUserUpdated(updated);
      await refetchProfile();
      setStatus('Personal profile updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile');
    }
  };

  const handlePhotoUpload = async (file: File | null) => {
    if (!file) return;
    setError('');
    setStatus('');
    setPhotoBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const response = await fetch('/api/v1/profile/photo', {
        method: 'POST',
        credentials: 'same-origin',
        body: form,
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.detail || `Photo upload failed (${response.status})`);
      }
      const updated = (await response.json()) as User;
      onUserUpdated(updated);
      await refetchProfile();
      setStatus('Profile photograph updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload profile photo');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSavePreferences = async () => {
    setError('');
    setStatus('');
    try {
      const updated = await api<User>('profile', 'PUT', {
        full_name: activeUser.full_name || '',
        phone: activeUser.phone || '',
        alternate_email: activeUser.alternate_email || '',
        bio: activeUser.bio || '',
        office_location: activeUser.office_location || '',
        social_links: activeUser.social_links || { github: '', linkedin: '', portfolio: '', orcid: '' },
        notification_prefs: notifPrefs,
      });
      onUserUpdated(updated);
      await refetchProfile();
      setStatus('Notification and appearance preferences saved to MongoDB.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save preferences');
    }
  };

  const onChangePassword = async (vals: PasswordFormValues) => {
    setError('');
    setStatus('');
    try {
      await api('auth/change-password', 'POST', {
        current_password: vals.current_password,
        new_password: vals.new_password,
        revoke_other_sessions: vals.revoke_other_sessions,
      });
      resetPw();
      setStatus(
        vals.revoke_other_sessions
          ? 'Password updated cleanly and other active sessions revoked.'
          : 'Password updated cleanly.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password change failed');
    }
  };

  if (isLoading && !profile) {
    return <SkeletonGrid count={2} />;
  }

  return (
    <section className="flex flex-col gap-6">
      {/* Header + Completion Bar */}
      <div className="studio-card flex flex-col gap-5 border border-line bg-surface p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="relative h-20 w-20 shrink-0">
            <div className="h-full w-full overflow-hidden rounded-2xl border-2 border-accent bg-bg">
              {activeUser.profile_photo_url ? (
                <img
                  src={activeUser.profile_photo_url}
                  alt={activeUser.full_name || activeUser.username}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="grid h-full w-full place-items-center bg-accent font-mono text-xl font-extrabold text-white">
                  {getInitials(activeUser.full_name || activeUser.username)}
                </div>
              )}
            </div>
            <label
              title="Upload profile photo (PNG/JPG/WebP, max 5MB)"
              className="absolute -right-1.5 -bottom-1.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-line bg-surface text-accent-text shadow-md hover:border-accent"
            >
              <Camera className="h-4 w-4" />
              <input
                type="file"
                accept=".png,.jpg,.jpeg,.webp"
                disabled={photoBusy}
                onChange={(e) => handlePhotoUpload(e.target.files?.[0] ?? null)}
                className="sr-only"
              />
            </label>
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="solid">{activeUser.role.toUpperCase()}</Badge>
              <span className="font-mono text-xs text-muted">@{activeUser.username}</span>
            </div>
            <h2 className="mt-1 text-xl font-extrabold text-ink sm:text-2xl">
              {activeUser.full_name || activeUser.username}
            </h2>
            <p className="text-xs text-muted">
              {activeUser.department || 'Computer Science & Engineering'}
              {activeUser.updated_at
                ? ` · Last updated ${activeUser.updated_at.slice(0, 16).replace('T', ' ')} UTC`
                : ''}
            </p>
          </div>
        </div>

        {/* Completion Progress Indicator */}
        <div className="min-w-[220px] sm:max-w-xs">
          <div className="mb-1 flex items-center justify-between text-xs font-bold">
            <span className="text-muted">Profile Completion</span>
            <span className="text-accent-text">{completion.percent}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-bg">
            <div
              className="h-full bg-accent transition-all"
              style={{ width: `${completion.percent}%` }}
            />
          </div>
          {completion.missing.length > 0 ? (
            <p className="mt-1.5 text-[11px] text-muted">
              Recommended: {completion.missing.slice(0, 2).join(', ')}
            </p>
          ) : (
            <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
              <CheckCircle2 className="h-3.5 w-3.5" /> All profile sections completed
            </p>
          )}
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist">
        {[
          { id: 'profile', label: 'Edit Profile', icon: UserIcon },
          { id: 'security', label: 'Password & Security', icon: KeyRound },
          { id: 'preferences', label: 'Notifications & Theme', icon: Palette },
          { id: 'sessions', label: 'Active Sessions & Activity', icon: Laptop },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={subTab === tab.id}
            onClick={() => setSubTab(tab.id as any)}
            className={`studio-btn inline-flex items-center gap-2 border px-4 py-2 text-xs font-bold transition ${
              subTab === tab.id
                ? 'border-accent bg-accent text-white'
                : 'border-line bg-surface text-ink hover:border-accent-text'
            }`}
          >
            <tab.icon className="h-3.5 w-3.5" />
            {tab.label}
          </button>
        ))}
      </div>

      <StatusAlert kind="success" message={status} onClose={() => setStatus('')} />
      <StatusAlert kind="error" message={error} onClose={() => setError('')} />

      {/* TAB 1: PROFILE & RESTRICTED INSTITUTIONAL RECORD */}
      {subTab === 'profile' && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.35fr_0.9fr]">
          <form
            onSubmit={handleSubmit(onSaveProfile)}
            className="studio-card flex flex-col gap-4 border border-line bg-surface p-6 shadow-xs"
            noValidate
          >
            <h3 className="text-lg font-bold text-ink">Personal &amp; Contact Information</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Full Name
                <input {...register('full_name')} />
                {errors.full_name && <span className="text-xs text-red-600">{errors.full_name.message}</span>}
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Phone Number
                <input placeholder="+91 ..." {...register('phone')} />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Alternate / Personal Email
                <input type="email" placeholder="personal@example.com" {...register('alternate_email')} />
                {errors.alternate_email && (
                  <span className="text-xs text-red-600">{errors.alternate_email.message}</span>
                )}
              </label>
              {activeUser.role !== 'student' && (
                <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                  Office / Cabin Location
                  <input placeholder="Block B, Room 304" {...register('office_location')} />
                </label>
              )}
            </div>

            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Short Bio / Research Interests
              <textarea rows={3} placeholder="Introduce your academic interests or specialization..." {...register('bio')} />
            </label>

            <h4 className="mt-1 text-sm font-bold text-ink">Academic &amp; Social Links</h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                GitHub URL
                <input placeholder="https://github.com/..." {...register('github')} />
                {errors.github && <span className="text-xs text-red-600">{errors.github.message}</span>}
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                LinkedIn URL
                <input placeholder="https://linkedin.com/in/..." {...register('linkedin')} />
                {errors.linkedin && <span className="text-xs text-red-600">{errors.linkedin.message}</span>}
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Portfolio / Personal Site
                <input placeholder="https://..." {...register('portfolio')} />
                {errors.portfolio && <span className="text-xs text-red-600">{errors.portfolio.message}</span>}
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                ORCID / Google Scholar
                <input placeholder="https://orcid.org/..." {...register('orcid')} />
                {errors.orcid && <span className="text-xs text-red-600">{errors.orcid.message}</span>}
              </label>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmitting}
                className="studio-btn bg-accent px-5 py-2.5 text-xs font-bold text-white hover:brightness-90 disabled:opacity-60"
              >
                {isSubmitting ? 'Saving...' : 'Save Personal Profile'}
              </button>
            </div>
          </form>

          {/* Read-Only Institutional Identity Box */}
          <aside className="studio-card self-start border border-line bg-surface p-6 shadow-xs">
            <div className="mb-3 flex items-center gap-2 text-accent-text">
              <Lock className="h-4 w-4" />
              <h3 className="text-base font-bold text-ink">Institutional Records (Verified)</h3>
            </div>
            <p className="mb-4 text-xs text-muted">
              Role assignments and official institutional identifiers are locked and managed solely by Department Administrators.
            </p>

            <dl className="divide-y divide-line border-y border-line text-xs">
              <div className="flex justify-between py-2.5">
                <dt className="text-muted">Official Email</dt>
                <dd className="font-bold text-ink">{activeUser.email || '—'}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-muted">Role</dt>
                <dd className="font-bold uppercase text-accent-text">{activeUser.role}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-muted">Department</dt>
                <dd className="font-bold text-ink">{activeUser.department || 'CSE'}</dd>
              </div>
              {activeUser.role === 'student' ? (
                <>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted">Enrollment Number</dt>
                    <dd className="font-mono font-bold text-ink">{activeUser.enrollment_number || 'Unassigned'}</dd>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted">Roll Number</dt>
                    <dd className="font-mono font-bold text-ink">{activeUser.roll_number || 'Unassigned'}</dd>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted">Semester / Division</dt>
                    <dd className="font-bold text-ink">
                      {activeUser.semester || '—'} {activeUser.division ? `· Div ${activeUser.division}` : ''}
                    </dd>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted">Employee ID</dt>
                    <dd className="font-mono font-bold text-ink">{activeUser.employee_id || 'Unassigned'}</dd>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted">Designation</dt>
                    <dd className="font-bold text-ink">{activeUser.designation || '—'}</dd>
                  </div>
                </>
              )}
            </dl>
          </aside>
        </div>
      )}

      {/* TAB 2: SECURITY & PASSWORD */}
      {subTab === 'security' && (
        <form
          onSubmit={handlePwSubmit(onChangePassword)}
          className="studio-card max-w-xl flex flex-col gap-4 border border-line bg-surface p-6 shadow-xs"
          noValidate
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-accent-text" />
            <h3 className="text-lg font-bold text-ink">Update Account Password</h3>
          </div>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Current Password
            <input type="password" autoComplete="current-password" {...registerPw('current_password')} />
            {pwErrors.current_password && <span className="text-xs text-red-600">{pwErrors.current_password.message}</span>}
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            New Password (minimum 12 characters)
            <input type="password" autoComplete="new-password" {...registerPw('new_password')} />
            {pwErrors.new_password && <span className="text-xs text-red-600">{pwErrors.new_password.message}</span>}
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Confirm New Password
            <input type="password" autoComplete="new-password" {...registerPw('confirm_password')} />
            {pwErrors.confirm_password && <span className="text-xs text-red-600">{pwErrors.confirm_password.message}</span>}
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold text-ink">
            <input type="checkbox" {...registerPw('revoke_other_sessions')} />
            <span>Sign out all other devices immediately upon password change</span>
          </label>
          <div>
            <button
              type="submit"
              disabled={pwSubmitting}
              className="studio-btn bg-accent px-5 py-2.5 text-xs font-bold text-white hover:brightness-90 disabled:opacity-60"
            >
              {pwSubmitting ? 'Updating...' : 'Change Password'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: NOTIFICATION & THEME PREFERENCES */}
      {subTab === 'preferences' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="studio-card flex flex-col gap-4 border border-line bg-surface p-6 shadow-xs">
            <div className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-accent-text" />
              <h3 className="text-lg font-bold text-ink">Notification Preferences</h3>
            </div>
            {(
              [
                ['email_alerts', 'Official Department Email Alerts'],
                ['academic_updates', 'Attendance, Timetable & Assignment Alerts'],
                ['event_reminders', 'Hackathons, Seminars & Workshop Reminders'],
                ['notice_digest', 'Weekly Published Notice Board Summary'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between rounded-xl border border-line bg-bg px-4 py-3 text-xs font-semibold text-ink">
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={notifPrefs[key]}
                  onChange={(e) => setNotifPrefs((p) => ({ ...p, [key]: e.target.checked }))}
                />
              </label>
            ))}
            <div>
              <button
                type="button"
                onClick={handleSavePreferences}
                className="studio-btn bg-accent px-4 py-2 text-xs font-bold text-white"
              >
                Save Notification Settings
              </button>
            </div>
          </div>

          <div className="studio-card flex flex-col gap-4 border border-line bg-surface p-6 shadow-xs">
            <div className="flex items-center gap-2">
              <Palette className="h-5 w-5 text-accent-text" />
              <h3 className="text-lg font-bold text-ink">Persistent Theme Preferences</h3>
            </div>
            <p className="text-xs text-muted">
              Changes sync automatically to MongoDB and follow your account across browsers.
            </p>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Built-in Color Theme
              <select value={theme} onChange={(e) => setTheme(e.target.value)}>
                {THEMES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Appearance Mode
              <select value={mode} onChange={(e) => setMode(e.target.value as AppearanceMode)}>
                {APPEARANCE_MODES.map((m) => (
                  <option key={m} value={m}>{m.charAt(0).toUpperCase() + m.slice(1)}</option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}

      {/* TAB 4: ACTIVE SESSIONS & AUDIT LOGS */}
      {subTab === 'sessions' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="studio-card flex flex-col gap-4 border border-line bg-surface p-6 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-ink">Active Login Sessions</h3>
              <button
                type="button"
                onClick={async () => {
                  const res = await api<{ revoked: number }>('profile/sessions/revoke-others', 'POST');
                  setStatus(`Signed out ${res.revoked} other session(s).`);
                  await refetchSessions();
                }}
                className="studio-btn border border-line bg-bg px-3 py-1.5 text-xs font-bold text-ink hover:border-red-500/40 hover:text-red-600"
              >
                Revoke Other Devices
              </button>
            </div>
            <div className="flex flex-col gap-2.5">
              {sessions.map((s) => (
                <div
                  key={s.session_id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-line bg-bg p-3.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <strong className="font-mono text-ink">{s.ip_address}</strong>
                      {s.is_current && <Badge variant="success">Current Session</Badge>}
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
                      onClick={async () => {
                        await api(`profile/sessions/${encodeURIComponent(s.session_id)}`, 'DELETE');
                        await refetchSessions();
                      }}
                      className="rounded-lg border border-red-500/35 px-3 py-1.5 font-bold text-red-600 hover:bg-red-500/10"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="studio-card flex flex-col gap-4 border border-line bg-surface p-6 shadow-xs">
            <h3 className="text-lg font-bold text-ink">My Security &amp; Profile Audit History</h3>
            <div className="divide-y divide-line border-y border-line text-xs">
              {activity.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between gap-3 py-2.5">
                  <div>
                    <span className="font-mono font-bold text-accent-text">{item.action}</span>
                    {item.details && <p className="text-muted">{item.details}</p>}
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-muted">
                    {item.created_at?.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
              ))}
              {!activity.length && <p className="py-4 text-muted">No recent profile activity logged.</p>}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
