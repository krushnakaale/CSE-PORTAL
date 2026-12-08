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
  FacultyAllocation,
  MfaStatusResponse,
  NotificationPreferences,
  TrustedDeviceItem,
  User,
} from '../../types';
import { api, zodValidator } from '../../services/api';
import { NEW_PASSWORD_MESSAGE, NEW_PASSWORD_PATTERN, newPasswordInput } from '../../utils/passwordPolicy';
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
  google_scholar: optionalHttpUrl,
  skills_text: z.string().max(500),
  qualifications: z.string().max(400),
  teaching_experience: z.string().max(200),
  specializations: z.string().max(400),
  research_interests: z.string().max(500),
  publications_summary: z.string().max(1500),
  certifications: z.string().max(800),
  professional_achievements: z.string().max(800),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

const passwordSchema = z
  .object({
    current_password: z.string().min(1, 'Current password is required'),
    new_password: z.string().regex(new RegExp('^' + NEW_PASSWORD_PATTERN + '$'), NEW_PASSWORD_MESSAGE),
    confirm_password: z.string().min(1, 'Please confirm your new password'),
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
  const [subTab, setSubTab] = useState<'profile' | 'security' | 'preferences' | 'sessions'>(
    user.mfa_enrollment_required ? 'security' : 'profile'
  );
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);

  // MFA Enrollment & Recovery Codes state
  const [enrollData, setEnrollData] = useState<{ otpauth_uri: string; manual_secret: string } | null>(null);
  const [mfaConfirmCode, setMfaConfirmCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [mfaActionPw, setMfaActionPw] = useState('');

  // Verified Email Change state
  const [newEmailInput, setNewEmailInput] = useState('');
  const [emailPwInput, setEmailPwInput] = useState('');
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailOtpCode, setEmailOtpCode] = useState('');

  // Name correction request state
  const [corrOpen, setCorrOpen] = useState(false);
  const [corrName, setCorrName] = useState('');
  const [corrReason, setCorrReason] = useState('');
  const [corrBusy, setCorrBusy] = useState(false);

  const { mode, setMode } = useTheme();

  const {
    data: profile,
    isLoading,
    refetch: refetchProfile,
  } = useQuery<User>({
    queryKey: ['my-profile', user.username],
    queryFn: () => api<User>('profile'),
  });

  const { data: mfaStatus, refetch: refetchMfa } = useQuery<MfaStatusResponse>({
    queryKey: ['my-mfa-status', user.username],
    queryFn: () => api<MfaStatusResponse>('auth/mfa/status'),
    enabled: subTab === 'security',
  });

  const { data: studentHistory = [] } = useQuery<any[]>({
    queryKey: ['my-semester-history', user.username],
    queryFn: () => api('student/academic-history'),
    enabled: user.role === 'student' && subTab === 'profile',
  });

  const { data: myAllocations = [] } = useQuery<FacultyAllocation[]>({
    queryKey: ['my-faculty-allocations', user.username],
    queryFn: () => api('allocations'),
    enabled: user.role === 'faculty' && subTab === 'profile',
  });

  const { data: sessions = [], refetch: refetchSessions } = useQuery<ActiveSessionItem[]>({
    queryKey: ['my-sessions', user.username],
    queryFn: () => api<ActiveSessionItem[]>('profile/sessions'),
    enabled: subTab === 'sessions',
  });

  const { data: trustedDevices = [], refetch: refetchTrustedDevices } = useQuery<TrustedDeviceItem[]>({
    queryKey: ['my-trusted-devices', user.username],
    queryFn: () => api<TrustedDeviceItem[]>('profile/trusted-devices'),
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
      google_scholar: activeUser.social_links?.google_scholar || '',
      skills_text: (activeUser.skills || []).join(', '),
      qualifications: activeUser.qualifications || '',
      teaching_experience: activeUser.teaching_experience || '',
      specializations: activeUser.specializations || '',
      research_interests: activeUser.research_interests || '',
      publications_summary: activeUser.publications_summary || '',
      certifications: activeUser.certifications || '',
      professional_achievements: activeUser.professional_achievements || '',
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
      const skillsArr = vals.skills_text
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 30);
      const updated = await api<User>('profile', 'PUT', {
        full_name: vals.full_name,
        phone: vals.phone,
        alternate_email: vals.alternate_email,
        bio: vals.bio,
        office_location: vals.office_location,
        skills: skillsArr,
        qualifications: vals.qualifications,
        teaching_experience: vals.teaching_experience,
        specializations: vals.specializations,
        research_interests: vals.research_interests,
        publications_summary: vals.publications_summary,
        certifications: vals.certifications,
        professional_achievements: vals.professional_achievements,
        social_links: {
          github: vals.github,
          linkedin: vals.linkedin,
          portfolio: vals.portfolio,
          orcid: vals.orcid,
          google_scholar: vals.google_scholar,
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
          { id: 'preferences', label: 'Notifications & Appearance', icon: Palette },
          { id: 'sessions', label: 'Active Sessions & Activity', icon: Laptop },
        ].filter((tab) => !user.mfa_enrollment_required || tab.id === 'security').map((tab) => (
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
            <h3 className="text-center text-lg font-bold text-ink">Personal &amp; Contact Information</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {activeUser.role === 'student' || activeUser.role === 'faculty' ? (
                <div className="flex flex-col gap-1 text-xs font-semibold text-ink">
                  <div className="flex items-center justify-between gap-2">
                    <span>Institutional Full Name</span>
                    <button
                      type="button"
                      onClick={() => {
                        setCorrName(activeUser.full_name || '');
                        setCorrOpen((v) => !v);
                      }}
                      className="min-h-[36px] text-[11px] font-bold text-accent-text hover:underline"
                    >
                      {corrOpen ? 'Cancel' : 'Request Correction'}
                    </button>
                  </div>
                  <input value={activeUser.full_name || ''} disabled className="min-h-[44px] opacity-75" />
                </div>
              ) : (
                <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                  Full Name
                  <input className="min-h-[44px]" {...register('full_name')} />
                  {errors.full_name && <span className="text-xs text-red-600">{errors.full_name.message}</span>}
                </label>
              )}
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Phone Number
                <input className="min-h-[44px]" placeholder="+91 ..." {...register('phone')} />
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

            {corrOpen && (activeUser.role === 'student' || activeUser.role === 'faculty') && (
              <div className="rounded-xl border border-line bg-bg p-3.5 text-xs space-y-2.5">
                <strong className="block text-ink">Official Name Correction Request</strong>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    value={corrName}
                    onChange={(e) => setCorrName(e.target.value)}
                    placeholder="Correct official full name"
                    className="min-h-[44px]"
                  />
                  <input
                    value={corrReason}
                    onChange={(e) => setCorrReason(e.target.value)}
                    placeholder="Reason / supporting document note"
                    className="min-h-[44px]"
                  />
                </div>
                <button
                  type="button"
                  disabled={corrBusy || corrName.trim().length < 2}
                  onClick={async () => {
                    setError('');
                    setStatus('');
                    setCorrBusy(true);
                    try {
                      const res = await api<{ message: string }>('profile/name-correction-request', 'POST', {
                        requested_name: corrName.trim(),
                        reason: corrReason.trim(),
                      });
                      setStatus(res.message);
                      setCorrOpen(false);
                      setCorrReason('');
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Request failed');
                    } finally {
                      setCorrBusy(false);
                    }
                  }}
                  className="studio-btn min-h-[44px] bg-accent px-4 py-2 text-xs font-bold text-white disabled:opacity-55"
                >
                  {corrBusy ? 'Submitting...' : 'Submit Correction Request'}
                </button>
              </div>
            )}

            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Short Bio
              <textarea rows={2} placeholder="Introduce your academic background or interests..." {...register('bio')} />
            </label>

            {activeUser.role === 'student' && (
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Technical &amp; Academic Skills (comma-separated)
                <input
                  className="min-h-[44px]"
                  placeholder="Python, React, FastAPI, MongoDB, Machine Learning"
                  {...register('skills_text')}
                />
              </label>
            )}

            {(activeUser.role === 'faculty' || activeUser.role === 'hod') && (
              <div className="space-y-3 rounded-xl border border-line bg-bg/60 p-3.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted">
                  Faculty Academic &amp; Research Portfolio (Optional Self-Managed)
                </h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                    Academic Qualifications
                    <input className="min-h-[44px]" placeholder="Ph.D. CSE, M.E. Computer Engg." {...register('qualifications')} />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                    Teaching Experience
                    <input className="min-h-[44px]" placeholder="11 Years UG / PG" {...register('teaching_experience')} />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                    Areas of Specialization
                    <input className="min-h-[44px]" placeholder="Distributed Systems, AI Security" {...register('specializations')} />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                    Research Interests
                    <input className="min-h-[44px]" placeholder="Zero-Trust Systems, LLMs" {...register('research_interests')} />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                    Certifications &amp; FDPs
                    <input className="min-h-[44px]" placeholder="NPTEL Elite Gold, AWS Educator" {...register('certifications')} />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                    Professional Achievements
                    <input className="min-h-[44px]" placeholder="Best Paper Award, Patents" {...register('professional_achievements')} />
                  </label>
                </div>
                <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                  Publications Summary
                  <textarea rows={2} placeholder="Key peer-reviewed journals, IEEE/ACM papers, or books..." {...register('publications_summary')} />
                </label>
              </div>
            )}

            <h4 className="mt-1 text-sm font-bold text-ink">Academic &amp; Social Links</h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                GitHub URL
                <input className="min-h-[44px]" placeholder="https://github.com/..." {...register('github')} />
                {errors.github && <span className="text-xs text-red-600">{errors.github.message}</span>}
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                LinkedIn URL
                <input className="min-h-[44px]" placeholder="https://linkedin.com/in/..." {...register('linkedin')} />
                {errors.linkedin && <span className="text-xs text-red-600">{errors.linkedin.message}</span>}
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Portfolio / Personal Site
                <input className="min-h-[44px]" placeholder="https://..." {...register('portfolio')} />
                {errors.portfolio && <span className="text-xs text-red-600">{errors.portfolio.message}</span>}
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                ORCID Profile
                <input className="min-h-[44px]" placeholder="https://orcid.org/..." {...register('orcid')} />
                {errors.orcid && <span className="text-xs text-red-600">{errors.orcid.message}</span>}
              </label>
              {(activeUser.role === 'faculty' || activeUser.role === 'hod') && (
                <label className="flex flex-col gap-1 text-xs font-semibold text-ink sm:col-span-2">
                  Google Scholar URL
                  <input className="min-h-[44px]" placeholder="https://scholar.google.com/citations?..." {...register('google_scholar')} />
                  {errors.google_scholar && <span className="text-xs text-red-600">{errors.google_scholar.message}</span>}
                </label>
              )}
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmitting}
                className="studio-btn min-h-[44px] bg-accent px-5 py-2.5 text-xs font-bold text-white hover:brightness-90 disabled:opacity-60"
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
                    <dt className="text-muted">Year / Sem / Div</dt>
                    <dd className="font-bold text-ink">
                      {activeUser.year_of_study || '—'} · {activeUser.semester || '—'}{' '}
                      {activeUser.division ? `· Div ${activeUser.division}` : ''}{' '}
                      {activeUser.batch ? `(${activeUser.batch})` : ''}
                    </dd>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted">Academic Year</dt>
                    <dd className="font-mono font-bold text-ink">{activeUser.academic_year || '—'}</dd>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted">Verified Email</dt>
                    <dd className="font-bold text-ink">
                      {activeUser.email || 'Unset'}{' '}
                      {activeUser.email_verified ? <Badge variant="success">Verified</Badge> : <Badge>Unverified</Badge>}
                    </dd>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted">Faculty / Employee ID</dt>
                    <dd className="font-mono font-bold text-ink">{activeUser.faculty_id || activeUser.employee_id || 'Unassigned'}</dd>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted">Designation</dt>
                    <dd className="font-bold text-ink">{activeUser.designation || '—'}</dd>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted">Email Status</dt>
                    <dd className="font-bold text-ink">
                      {activeUser.email || 'Unset'}{' '}
                      {activeUser.email_verified ? <Badge variant="success">Verified</Badge> : <Badge>Unverified</Badge>}
                    </dd>
                  </div>
                </>
              )}
            </dl>

            {activeUser.role === 'student' && studentHistory.length > 0 && (
              <div className="mt-4 border-t border-line pt-3 text-xs">
                <strong className="mb-2 block text-ink">Historical Semester Records</strong>
                <div className="space-y-1.5">
                  {studentHistory.map((h, i) => (
                    <div key={i} className="flex justify-between rounded-lg border border-line bg-bg px-2.5 py-1.5">
                      <span>{h.semester} ({h.academic_year})</span>
                      <span className="font-mono text-muted">Div {h.division} · {h.academic_status}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeUser.role === 'faculty' && (myAllocations.length > 0 || (activeUser.coordinators && activeUser.coordinators.length > 0)) && (
              <div className="mt-4 border-t border-line pt-3 text-xs space-y-2.5">
                {activeUser.coordinators && activeUser.coordinators.length > 0 && (
                  <div>
                    <strong className="mb-1.5 block text-ink">Coordinator Roles</strong>
                    <div className="flex flex-wrap gap-1.5">
                      {activeUser.coordinators.map((c, idx) => (
                        <Badge key={idx} variant="solid">
                          {c.coordinator_type === 'batch' ? `Batch ${c.batch}` : 'Class Coord'} · {c.semester} Div {c.division}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
                {myAllocations.length > 0 && (
                  <div>
                    <strong className="mb-1.5 block text-ink">Authorized Teaching Allocations</strong>
                    <div className="space-y-1.5">
                      {myAllocations.map((a) => (
                        <div key={a._id} className="rounded-lg border border-line bg-bg px-2.5 py-1.5">
                          <span className="font-mono font-bold text-accent-text">{a.subject_code}</span>{' '}
                          {a.teaching_type ? <span className="font-semibold">({a.teaching_type}{a.batch ? ` · ${a.batch}` : ''})</span> : null}{' '}
                          · {a.semester} · Div {a.division} ({a.academic_year})
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* TAB 2: SECURITY, MFA, EMAIL & PASSWORD */}
      {subTab === 'security' && (
        <div className={`grid grid-cols-1 gap-6 ${user.mfa_enrollment_required ? 'mx-auto w-full max-w-lg' : 'lg:grid-cols-2'}`}>
          {!user.mfa_enrollment_required && <form
            onSubmit={handlePwSubmit(onChangePassword)}
            className="studio-card flex flex-col gap-4 border border-line bg-surface p-6 shadow-xs"
            noValidate
          >
            <div className="flex items-center justify-center gap-2 text-center">
              <ShieldCheck className="h-5 w-5 text-accent-text" />
              <h3 className="text-lg font-bold text-ink">Update Account Password</h3>
            </div>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Current Password
              <input type="password" autoComplete="current-password" {...registerPw('current_password')} />
              {pwErrors.current_password && <span className="text-xs text-red-600">{pwErrors.current_password.message}</span>}
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              New Password (6–8 digits)
              <input type="password" {...newPasswordInput} {...registerPw('new_password')} />
              {pwErrors.new_password && <span className="text-xs text-red-600">{pwErrors.new_password.message}</span>}
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Confirm New Password (6–8 digits)
              <input type="password" {...newPasswordInput} {...registerPw('confirm_password')} />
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
          </form>}

          {/* TOTP MFA + Recovery Codes + Secure Email Change */}
          <div className="flex flex-col gap-6">
            <div className="studio-card flex flex-col gap-3 border border-line bg-surface p-6 shadow-xs text-xs">
              <div className="flex flex-wrap items-center justify-center gap-2 text-center">
                <div className="flex items-center justify-center gap-2">
                  <KeyRound className="h-5 w-5 text-accent-text" />
                  <h3 className="text-base font-bold text-ink">Two-Factor Authentication (TOTP)</h3>
                </div>
                <Badge variant={mfaStatus?.mfa_enabled ? 'success' : 'outline'}>
                  {mfaStatus?.mfa_enabled ? 'Enabled' : mfaStatus?.mfa_required ? 'Required' : 'Optional'}
                </Badge>
              </div>
              <p className="text-muted">
                Protects sign-in with RFC 6238 authenticator codes and single-use hashed recovery codes.
                {(user.role === 'admin' || user.role === 'hod') && ' Mandatory for Admin and HOD roles.'}
              </p>

              {!mfaStatus?.mfa_enabled ? (
                <>
                  {!enrollData ? (
                    <button
                      type="button"
                      onClick={async () => {
                        setError('');
                        try {
                          const res = await api<{ otpauth_uri: string; manual_secret: string }>('auth/mfa/enroll', 'POST');
                          setEnrollData(res);
                          setRecoveryCodes([]);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'MFA enrollment start failed');
                        }
                      }}
                      className="studio-btn self-start bg-accent px-4 py-2 font-bold text-white"
                    >
                      Begin Authenticator Enrollment
                    </button>
                  ) : (
                    <div className="space-y-2.5 rounded-xl border border-line bg-bg p-3">
                      <p className="font-semibold text-ink">1. Add Setup Secret to Authenticator App:</p>
                      <code className="block select-all rounded bg-surface p-2 font-mono text-[11px] font-bold text-accent-text">
                        {enrollData.manual_secret}
                      </code>
                      <a href={enrollData.otpauth_uri} className="inline-block font-semibold text-accent-text hover:underline">
                        Open Authenticator App URI
                      </a>
                      <div className="flex gap-2 pt-1">
                        <input
                          value={mfaConfirmCode}
                          onChange={(e) => setMfaConfirmCode(e.target.value)}
                          placeholder="Enter 6-digit code"
                          className="min-w-0 flex-1 font-mono"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            setError('');
                            try {
                              const res = await api<{ recovery_codes: string[] }>('auth/mfa/activate', 'POST', { code: mfaConfirmCode });
                              setRecoveryCodes(res.recovery_codes);
                              setEnrollData(null);
                              setMfaConfirmCode('');
                              setStatus('Two-Factor Authentication enabled. Save your recovery codes below!');
                              onUserUpdated({ ...user, mfa_enabled: true, mfa_enrollment_required: false, mfa_setup_recommended: false });
                              await Promise.all([refetchMfa(), refetchProfile()]);
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'Invalid TOTP code');
                            }
                          }}
                          className="studio-btn bg-emerald-600 px-3 py-2 font-bold text-white"
                        >
                          Verify &amp; Enable
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-muted">
                    Remaining unused recovery codes: <strong className="text-ink">{mfaStatus.remaining_recovery_codes}</strong>
                  </p>
                  <input
                    type="password"
                    value={mfaActionPw}
                    onChange={(e) => setMfaActionPw(e.target.value)}
                    placeholder="Confirm current password to manage MFA"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        setError('');
                        try {
                          const res = await api<{ recovery_codes: string[] }>('auth/mfa/recovery-codes/regenerate', 'POST', {
                            current_password: mfaActionPw,
                          });
                          setRecoveryCodes(res.recovery_codes);
                          setMfaActionPw('');
                          setStatus('Generated fresh recovery codes (previous codes invalidated).');
                          await refetchMfa();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Regeneration failed');
                        }
                      }}
                      className="studio-btn border border-line bg-bg px-3 py-1.5 font-bold text-ink"
                    >
                      Regenerate Recovery Codes
                    </button>
                    {!mfaStatus.mfa_required && (
                      <button
                        type="button"
                        onClick={async () => {
                          setError('');
                          try {
                            await api('auth/mfa/disable', 'POST', { current_password: mfaActionPw });
                            setMfaActionPw('');
                            setRecoveryCodes([]);
                            setStatus('MFA disabled.');
                            await Promise.all([refetchMfa(), refetchProfile()]);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Disable MFA failed');
                          }
                        }}
                        className="studio-btn border border-red-500/35 px-3 py-1.5 font-bold text-red-600"
                      >
                        Disable MFA
                      </button>
                    )}
                  </div>
                </div>
              )}

              {recoveryCodes.length > 0 && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3">
                  <strong className="block text-ink">Save Single-Use Recovery Codes (shown once):</strong>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5 font-mono text-[11px] font-bold">
                    {recoveryCodes.map((c) => (
                      <span key={c} className="rounded bg-surface px-2 py-1 text-center">{c}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {!user.mfa_enrollment_required && <div className="studio-card flex flex-col gap-3 border border-line bg-surface p-6 shadow-xs text-xs">
              <h3 className="text-center text-base font-bold text-ink">Secure Verified Email Change</h3>
              <input
                type="email"
                value={newEmailInput}
                onChange={(e) => setNewEmailInput(e.target.value)}
                placeholder="New verified email address"
              />
              <input
                type="password"
                value={emailPwInput}
                onChange={(e) => setEmailPwInput(e.target.value)}
                placeholder="Current password"
              />
              <button
                type="button"
                onClick={async () => {
                  setError('');
                  try {
                    const res = await api<{ message: string; email_sent: boolean }>('profile/email/initiate', 'POST', {
                      new_email: newEmailInput,
                      current_password: emailPwInput,
                    });
                    setEmailOtpSent(true);
                    setEmailPwInput('');
                    setStatus(res.message);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Email change request failed');
                  }
                }}
                className="studio-btn self-start border border-line bg-bg px-3.5 py-2 font-bold text-ink"
              >
                Send Verification OTP
              </button>
              {emailOtpSent && (
                <div className="flex gap-2">
                  <input value={emailOtpCode} onChange={(e) => setEmailOtpCode(e.target.value)} placeholder="6-digit OTP" className="min-w-0 flex-1 font-mono" />
                  <button
                    type="button"
                    onClick={async () => {
                      setError('');
                      try {
                        await api('profile/email/confirm', 'POST', { otp: emailOtpCode });
                        setEmailOtpSent(false);
                        setEmailOtpCode('');
                        setNewEmailInput('');
                        setStatus('Verified primary email updated.');
                        await refetchProfile();
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'OTP invalid');
                      }
                    }}
                    className="studio-btn bg-accent px-3 py-2 font-bold text-white"
                  >
                    Confirm Email
                  </button>
                </div>
              )}
            </div>}
          </div>
        </div>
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
              <h3 className="text-lg font-bold text-ink">Appearance</h3>
            </div>
            <p className="text-xs text-muted">
              Changes sync automatically to MongoDB and follow your account across browsers.
            </p>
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-ink">Active Login Sessions</h3>
              <div className="flex flex-wrap gap-1.5">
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
                <button
                  type="button"
                  onClick={async () => {
                    await api('auth/logout-all', 'POST');
                    window.location.href = '/auth?mode=login';
                  }}
                  className="studio-btn border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-600"
                >
                  Sign Out All Devices
                </button>
              </div>
            </div>
            <div className="flex flex-col gap-2.5">
              {sessions.map((s) => (
                <div
                  key={s.session_id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-line bg-bg p-3.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="font-semibold text-ink">{s.device_label || 'Browser Session'}</strong>
                      <span className="font-mono text-muted">({s.ip_address})</span>
                      {s.is_current && <Badge variant="success">Current Session</Badge>}
                      {s.mfa_verified && <Badge>MFA Verified</Badge>}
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

          <div className="studio-card flex flex-col gap-4 border border-line bg-surface p-6 shadow-xs lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold text-ink">Trusted Devices &amp; Periodic Verification</h3>
                <p className="text-xs text-muted">
                  Recognized browsers can skip repeated OTP/MFA login prompts until expiry. Sensitive security actions and password changes always require fresh verification.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {trustedDevices.some((d) => d.is_current && d.status === 'active') && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api('auth/device/forget', 'POST');
                      setStatus('Current browser is no longer trusted. Future sign-ins will require verification.');
                      await refetchTrustedDevices();
                    }}
                    className="studio-btn border border-line bg-bg px-3 py-1.5 text-xs font-bold text-ink hover:border-amber-500/40 hover:text-amber-600"
                  >
                    Forget Current Device
                  </button>
                )}
                {trustedDevices.some((d) => d.status === 'active') && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await api<{ revoked: number }>('profile/trusted-devices/revoke-all', 'POST');
                      setStatus(`Revoked ${res.revoked} trusted device(s).`);
                      await refetchTrustedDevices();
                    }}
                    className="studio-btn border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-600"
                  >
                    Revoke All Trusted Devices
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {trustedDevices.map((d) => (
                <div
                  key={d.device_id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-line bg-bg p-3.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className="font-semibold text-ink">{d.device_name}</strong>
                      <Badge variant={d.status === 'active' ? 'success' : d.status === 'revoked' ? 'danger' : 'warning'}>
                        {d.status}
                      </Badge>
                      {d.is_current && <Badge variant="soft">This Browser</Badge>}
                      <Badge variant="outline">{d.verification_method}</Badge>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-muted">
                      IP: {d.last_ip_address || d.ip_address}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-muted">
                      Verified: {d.verified_at?.slice(0, 10) || '-'} · Expires: {d.expires_at?.slice(0, 10) || '-'}
                      {d.revocation_reason ? ` · Revoked: ${d.revocation_reason}` : ''}
                    </p>
                  </div>
                  {d.status === 'active' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api(`profile/trusted-devices/${encodeURIComponent(d.device_id)}`, 'DELETE');
                        setStatus(`Revoked trusted device "${d.device_name}".`);
                        await refetchTrustedDevices();
                      }}
                      className="shrink-0 rounded-lg border border-red-500/35 px-3 py-1.5 font-bold text-red-600 hover:bg-red-500/10"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
              {!trustedDevices.length && (
                <p className="text-xs text-muted md:col-span-2">
                  No trusted devices recorded. Check &ldquo;Trust this device&rdquo; during login after completing OTP or MFA verification.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
