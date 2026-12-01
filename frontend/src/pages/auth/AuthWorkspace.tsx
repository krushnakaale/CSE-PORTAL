import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MailCheck,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { api } from '../../services/api';
import { SignupOptionsResponse, User } from '../../types';
import { Badge, StatusAlert } from '../../components/ui/UiPrimitives';

export type AuthMode =
  | 'login'
  | 'activate'
  | 'signup'
  | 'forgot'
  | 'reset'
  | 'verify'
  | 'otp'
  | 'mfa'
  | 'device_otp'
  | 'invite'
  | 'pending'
  | 'recovery';

const VALID_MODES = new Set<AuthMode>([
  'login',
  'activate',
  'signup',
  'forgot',
  'reset',
  'verify',
  'otp',
  'mfa',
  'device_otp',
  'invite',
  'pending',
  'recovery',
]);

function evaluateStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: 'Enter a 12+ character password', color: 'bg-line' };
  let s = 0;
  if (pw.length >= 12) s++;
  if (pw.length >= 16) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^a-zA-Z0-9]/.test(pw)) s++;
  if (pw.length < 12) return { score: 1, label: 'Too short (minimum 12 characters)', color: 'bg-red-500' };
  if (s <= 2) return { score: 2, label: 'Fair — add numbers or symbols', color: 'bg-amber-500' };
  if (s <= 4) return { score: 3, label: 'Strong academic passphrase', color: 'bg-emerald-500' };
  return { score: 4, label: 'Very strong passphrase', color: 'bg-emerald-600' };
}

export function AuthWorkspace({
  onLogin,
  defaultMode = 'login',
}: {
  onLogin: (user: User) => void;
  defaultMode?: AuthMode;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const rawMode = (searchParams.get('mode') || defaultMode).toLowerCase() as AuthMode;
  const mode: AuthMode = VALID_MODES.has(rawMode) ? rawMode : 'login';
  const queryToken = searchParams.get('token') || '';

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  // Login state
  const [loginIdent, setLoginIdent] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [trustDevice, setTrustDevice] = useState(false);

  // MFA challenge state
  const [mfaCode, setMfaCode] = useState('');
  const [mfaHintUser, setMfaHintUser] = useState('');
  const [mfaTrustDays, setMfaTrustDays] = useState(15);

  // Device Email OTP challenge state
  const [deviceOtpCode, setDeviceOtpCode] = useState('');
  const [deviceOtpUser, setDeviceOtpUser] = useState('');
  const [deviceOtpMaskEmail, setDeviceOtpMaskEmail] = useState('');
  const [deviceOtpTrustDays, setDeviceOtpTrustDays] = useState(30);

  // Signup state
  const [sFullName, setSFullName] = useState('');
  const [sEnroll, setSEnroll] = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sAY, setSAY] = useState('');
  const [sSemester, setSSemester] = useState('');
  const [sDivision, setSDivision] = useState('');
  const [sBatch, setSBatch] = useState('');
  const [sUsername, setSUsername] = useState('');
  const [sPassword, setSPassword] = useState('');
  const [sConfirm, setSConfirm] = useState('');
  const [showSignupPw, setShowSignupPw] = useState(false);

  // Verify / OTP state
  const [verifyEmail, setVerifyEmail] = useState('');
  const [maskedVerifyEmail, setMaskedVerifyEmail] = useState('');
  const [verifyOtp, setVerifyOtp] = useState('');
  const [otpEmailSent, setOtpEmailSent] = useState(true);
  const [otpExpiresSec, setOtpExpiresSec] = useState(0);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);

  // Forgot & Reset state
  const [forgotIdent, setForgotIdent] = useState('');
  const [resetTokenInput, setResetTokenInput] = useState(queryToken);
  const [resetNewPw, setResetNewPw] = useState('');
  const [resetConfirmPw, setResetConfirmPw] = useState('');
  const [showResetPw, setShowResetPw] = useState(false);

  // Invite accept state
  const [inviteUsername, setInviteUsername] = useState('');
  const [inviteFullName, setInviteFullName] = useState('');
  const [invitePw, setInvitePw] = useState('');
  const [inviteConfirm, setInviteConfirm] = useState('');

  // Bulk-imported Institutional Account Activation state
  const [actIdent, setActIdent] = useState(searchParams.get('id') || '');
  const [actOtp, setActOtp] = useState('');
  const [actNewPw, setActNewPw] = useState('');
  const [actConfirmPw, setActConfirmPw] = useState('');
  const [actShowPw, setActShowPw] = useState(false);
  const [actTrustDevice, setActTrustDevice] = useState(true);
  const [actOtpDispatched, setActOtpDispatched] = useState(false);
  const [actMaskEmail, setActMaskEmail] = useState('');

  const { data: signupOpts } = useQuery<SignupOptionsResponse>({
    queryKey: ['auth-signup-options'],
    queryFn: () => api<SignupOptionsResponse>('auth/signup-options'),
  });

  const { data: invitePreview, isError: inviteInvalid } = useQuery<{
    role: string;
    email: string;
    full_name: string;
    department: string;
    designation: string;
  }>({
    queryKey: ['invite-preview', queryToken],
    queryFn: () => api(`auth/invitations/preview?token=${encodeURIComponent(queryToken)}`),
    enabled: mode === 'invite' && Boolean(queryToken),
    retry: false,
  });

  useEffect(() => {
    if (queryToken && mode === 'reset') {
      setResetTokenInput(queryToken);
    }
  }, [queryToken, mode]);

  useEffect(() => {
    if (otpExpiresSec <= 0 && resendCooldownSec <= 0) return;
    const t = window.setInterval(() => {
      setOtpExpiresSec((s) => Math.max(0, s - 1));
      setResendCooldownSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [otpExpiresSec, resendCooldownSec]);

  useEffect(() => {
    if (signupOpts) {
      if (!sAY && signupOpts.academic_years.length) setSAY(signupOpts.academic_years[0]);
      if (!sSemester && signupOpts.semesters.length) setSSemester(signupOpts.semesters[0].name);
      if (!sDivision && signupOpts.divisions.length) {
        setSDivision(signupOpts.divisions[0].code);
        if (!sBatch && signupOpts.divisions[0].batches.length) {
          setSBatch(signupOpts.divisions[0].batches[0]);
        }
      }
    }
  }, [signupOpts]);

  const switchMode = (nextMode: AuthMode, keepAlerts = false) => {
    // Clear sensitive secret fields when navigating between states
    setLoginPassword('');
    setSPassword('');
    setSConfirm('');
    setResetNewPw('');
    setResetConfirmPw('');
    setInvitePw('');
    setInviteConfirm('');
    setMfaCode('');
    setDeviceOtpCode('');
    setActOtp('');
    setActNewPw('');
    setActConfirmPw('');
    if (!keepAlerts) {
      setError('');
      setSuccess('');
    }
    const next = new URLSearchParams();
    next.set('mode', nextMode);
    setSearchParams(next);
  };

  // Auto-redeem email verification token when landed via ?mode=verify&token=...
  useEffect(() => {
    if (mode === 'verify' && queryToken) {
      setBusy(true);
      api<{ ok: boolean; status: string; message: string }>('auth/verify-email', 'POST', {
        token: queryToken,
      })
        .then((res) => {
          setSuccess(res.message);
          if (res.status === 'pending_approval') {
            switchMode('pending', true);
          }
        })
        .catch((err) => setError(err instanceof Error ? err.message : 'Verification failed'))
        .finally(() => setBusy(false));
    }
  }, [mode, queryToken]);

  const derivedYearOfStudy = useMemo(() => {
    const match = signupOpts?.semesters.find((s) => s.name === sSemester);
    return match?.year_of_study || '';
  }, [signupOpts, sSemester]);

  const availableBatches = useMemo(() => {
    const divObj = signupOpts?.divisions.find((d) => d.code === sDivision);
    return divObj?.batches ?? [];
  }, [signupOpts, sDivision]);

  const signupStrength = evaluateStrength(sPassword);
  const resetStrength = evaluateStrength(resetNewPw);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!loginIdent.trim() || !loginPassword) {
      setError('Enter your username or verified email and password.');
      return;
    }
    setBusy(true);
    try {
      const res = await api<
        User & {
          mfa_challenge_required?: boolean;
          otp_challenge_required?: boolean;
          masked_email?: string;
          expires_in_seconds?: number;
          resend_cooldown_seconds?: number;
          trust_days?: number;
          trust_requested?: boolean;
          message?: string;
        }
      >('login', 'POST', {
        username: loginIdent.trim(),
        password: loginPassword,
        trust_device: trustDevice,
      });
      setLoginPassword('');
      if (res.mfa_challenge_required) {
        setMfaHintUser(res.username || loginIdent.trim());
        setMfaTrustDays(res.trust_days ?? 15);
        if (typeof res.trust_requested === 'boolean') setTrustDevice(res.trust_requested);
        setSuccess(res.message || 'Enter your 6-digit authenticator code to continue.');
        switchMode('mfa', true);
        return;
      }
      if (res.otp_challenge_required) {
        setDeviceOtpUser(res.username || loginIdent.trim());
        setDeviceOtpMaskEmail(res.masked_email || '');
        setDeviceOtpTrustDays(res.trust_days ?? 30);
        setOtpExpiresSec(res.expires_in_seconds ?? 600);
        setResendCooldownSec(res.resend_cooldown_seconds ?? 60);
        if (typeof res.trust_requested === 'boolean') setTrustDevice(res.trust_requested);
        setSuccess(res.message || 'Enter the 6-digit verification code sent to your email.');
        switchMode('device_otp', true);
        return;
      }
      onLogin(res);
      navigate('/portal', { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign in failed';
      if (msg.toLowerCase().includes('activation')) {
        setActIdent(loginIdent.trim().toUpperCase());
        setError(msg);
        switchMode('activate', true);
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleMfaVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const user = await api<User>('auth/mfa/verify', 'POST', {
        code: mfaCode.trim(),
        trust_device: trustDevice,
      });
      setMfaCode('');
      onLogin(user);
      navigate('/portal', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'MFA verification failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDeviceOtpVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const user = await api<User>('auth/device-verify', 'POST', {
        otp: deviceOtpCode.trim(),
        trust_device: trustDevice,
      });
      setDeviceOtpCode('');
      onLogin(user);
      navigate('/portal', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Device verification failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDeviceOtpResend = async () => {
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const res = await api<{
        ok: boolean;
        masked_email?: string;
        expires_in_seconds?: number;
        resend_cooldown_seconds?: number;
        message: string;
      }>('auth/device-otp/resend', 'POST');
      if (res.masked_email) setDeviceOtpMaskEmail(res.masked_email);
      setOtpExpiresSec(res.expires_in_seconds ?? 600);
      setResendCooldownSec(res.resend_cooldown_seconds ?? 60);
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resend device OTP');
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (sPassword.length < 12) {
      setError('Password must contain at least 12 characters.');
      return;
    }
    if (sPassword !== sConfirm) {
      setError('Password and confirmation do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await api<{
        ok: boolean;
        status: string;
        masked_email?: string;
        email_delivery_configured: boolean;
        email_sent: boolean;
        expires_in_seconds?: number;
        resend_cooldown_seconds?: number;
        message: string;
      }>('auth/signup', 'POST', {
        full_name: sFullName.trim(),
        enrollment_number: sEnroll.trim(),
        registered_email: sEmail.trim(),
        academic_year: sAY,
        semester: sSemester,
        division: sDivision,
        batch: sBatch,
        username: sUsername.trim(),
        password: sPassword,
        confirm_password: sConfirm,
      });
      setVerifyEmail(sEmail.trim());
      setMaskedVerifyEmail(res.masked_email || sEmail.trim());
      setOtpEmailSent(res.email_sent);
      setOtpExpiresSec(res.expires_in_seconds ?? (res.email_sent ? 600 : 0));
      setResendCooldownSec(res.resend_cooldown_seconds ?? 0);
      setSPassword('');
      setSConfirm('');
      if (res.email_sent) {
        setSuccess(res.message);
      } else {
        setError(res.message);
      }
      switchMode('verify', true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api<{ ok: boolean; status: string; message: string }>('auth/verify-email', 'POST', {
        email: verifyEmail.trim(),
        otp: verifyOtp.trim(),
      });
      setVerifyOtp('');
      setSuccess(res.message);
      switchMode(res.status === 'pending_approval' ? 'pending' : 'login', true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed');
    } finally {
      setBusy(false);
    }
  };

  const handleResendOtp = async () => {
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const res = await api<{
        ok: boolean;
        masked_email?: string;
        email_sent?: boolean;
        expires_in_seconds?: number;
        resend_cooldown_seconds?: number;
        message: string;
      }>('auth/otp/resend', 'POST', {
        email: verifyEmail.trim(),
        purpose: 'signup_verify',
      });
      if (res.masked_email) setMaskedVerifyEmail(res.masked_email);
      setOtpEmailSent(true);
      setOtpExpiresSec(res.expires_in_seconds ?? 600);
      setResendCooldownSec(res.resend_cooldown_seconds ?? 60);
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend verification code');
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const res = await api<{ ok: boolean; email_delivery_configured: boolean; message: string }>(
        'auth/forgot-password',
        'POST',
        { identifier: forgotIdent.trim() }
      );
      if (!res.email_delivery_configured || !res.ok) {
        setError(res.message);
      } else {
        setSuccess(res.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recovery request failed');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (resetNewPw !== resetConfirmPw) {
      setError('New password and confirmation do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ ok: boolean; message: string }>('auth/reset-password', 'POST', {
        token: resetTokenInput.trim(),
        new_password: resetNewPw,
        confirm_password: resetConfirmPw,
      });
      setResetNewPw('');
      setResetConfirmPw('');
      setSuccess(res.message);
      switchMode('login', true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed');
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (invitePw !== inviteConfirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const user = await api<User>('auth/invitations/accept', 'POST', {
        token: queryToken,
        username: inviteUsername.trim(),
        full_name: inviteFullName.trim() || invitePreview?.full_name || '',
        password: invitePw,
        confirm_password: inviteConfirm,
      });
      setInvitePw('');
      setInviteConfirm('');
      onLogin(user);
      navigate('/portal', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not accept invitation');
    } finally {
      setBusy(false);
    }
  };

  const handleSendActivationOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!actIdent.trim()) {
      setError('Enter your institutional Enrollment ID, Faculty ID, or registered email.');
      return;
    }
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const res = await api<{
        ok: boolean;
        masked_email?: string;
        expires_in_seconds?: number;
        resend_cooldown_seconds?: number;
        message: string;
      }>('auth/activate/send-otp', 'POST', { identifier: actIdent.trim() });
      setActOtpDispatched(true);
      setActMaskEmail(res.masked_email || '');
      setOtpExpiresSec(res.expires_in_seconds ?? 600);
      setResendCooldownSec(res.resend_cooldown_seconds ?? 60);
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not dispatch activation OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteActivation = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (actNewPw !== actConfirmPw) {
      setError('Password and confirmation do not match.');
      return;
    }
    if (actNewPw.length < 12) {
      setError('Password must be at least 12 characters with mixed case, digits, and symbol.');
      return;
    }
    setBusy(true);
    try {
      const user = await api<User>('auth/activate/complete', 'POST', {
        identifier: actIdent.trim(),
        otp: actOtp.trim(),
        new_password: actNewPw,
        confirm_password: actConfirmPw,
        trust_device: actTrustDevice,
      });
      onLogin(user);
      navigate('/portal', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Account activation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mx-auto my-6 grid max-w-5xl grid-cols-1 items-start gap-8 lg:my-10 lg:grid-cols-[0.95fr_1.05fr] lg:gap-12">
      {/* Left Institutional Branding Panel (Preserved Across All States) */}
      <div className="flex flex-col gap-5">
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-widest text-accent-text">
          <ShieldCheck className="h-4 w-4" /> TGPCET // CSE UNIFIED AUTHENTICATION
        </span>
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            CSE Department Portal
          </h1>
          <p className="mt-2.5 max-w-md text-sm leading-relaxed text-muted">
            Single unified access gateway for Administrators, HOD, Faculty, and Verified
            Students. Role access and semester scope are determined strictly on the server.
          </p>
        </div>

        <div className="studio-card border border-line bg-surface p-4 shadow-xs">
          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-accent-text">
            <Lock className="h-3.5 w-3.5" /> Security &amp; Access Policy
          </div>
          <ul className="space-y-1.5 text-xs text-muted">
            <li>• HttpOnly + SameSite=Strict MongoDB opaque sessions with idle timeout</li>
            <li>• Argon2id 12+ character passphrase enforcement</li>
            <li>• Student self-signup verified against Student Master &amp; department approval</li>
            <li>• Privileged Admin &amp; HOD roles provisioned via single-use invitation only</li>
            <li>• TOTP Multi-Factor Authentication &amp; single-use recovery codes supported</li>
          </ul>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          {[
            ['Student Signup', 'Verified institutional record & email required'],
            ['Session Scope', 'Automatic year, semester & division filtering'],
          ].map(([t, d]) => (
            <div key={t} className="studio-card border border-line bg-surface p-3 shadow-xs">
              <strong className="block font-bold text-ink">{t}</strong>
              <span className="text-muted">{d}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Right Single Unified Authentication Container */}
      <div className="studio-card border border-line bg-surface p-5 shadow-lg sm:p-8">
        {/* Top State Switcher */}
        <div
          className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-line bg-bg p-1 sm:grid-cols-4"
          role="tablist"
          aria-label="Authentication workflow"
        >
          {[
            { id: 'login' as AuthMode, label: 'Sign In' },
            { id: 'activate' as AuthMode, label: 'Activate ID' },
            { id: 'signup' as AuthMode, label: 'Student Signup' },
            { id: 'forgot' as AuthMode, label: 'Recovery' },
          ].map((tab) => {
            const active =
              mode === tab.id ||
              (tab.id === 'forgot' && (mode === 'reset' || mode === 'recovery')) ||
              (tab.id === 'signup' && (mode === 'verify' || mode === 'otp' || mode === 'pending'));
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => switchMode(tab.id)}
                className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition ${
                  active ? 'bg-surface text-accent-text shadow-xs' : 'text-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="mb-4 space-y-2">
          <StatusAlert kind="error" message={error} onClose={() => setError('')} />
          <StatusAlert kind="success" message={success} onClose={() => setSuccess('')} />
        </div>

        {/* 1. LOGIN */}
        {mode === 'login' && (
          <form onSubmit={handleLogin} className="flex flex-col gap-4" noValidate>
            <div>
              <h2 className="text-xl font-bold text-ink">Sign in to Portal</h2>
              <p className="text-xs text-muted">
                All four roles sign in here. Enter username or verified email.
              </p>
            </div>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              Username or Verified Email
              <input
                autoComplete="username"
                placeholder="e.g. admin, hod, faculty, student"
                value={loginIdent}
                onChange={(e) => setLoginIdent(e.target.value)}
                className="min-h-[44px] w-full"
                required
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              Password
              <div className="flex items-center gap-2">
                <input
                  type={showLoginPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="min-h-[44px] min-w-0 flex-1"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPw((p) => !p)}
                  aria-label={showLoginPw ? 'Hide password' : 'Show password'}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-line bg-bg px-3 text-xs font-semibold text-ink hover:border-accent-text"
                >
                  {showLoginPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  {showLoginPw ? 'Hide' : 'Show'}
                </button>
              </div>
            </label>
            <label className="flex items-start gap-2.5 rounded-xl border border-line bg-bg px-3.5 py-2.5 text-xs text-ink">
              <input
                type="checkbox"
                checked={trustDevice}
                onChange={(e) => setTrustDevice(e.target.checked)}
                className="mt-0.5 shrink-0"
              />
              <span>
                <strong className="font-semibold">Trust this device</strong>
                <span className="mt-0.5 block text-[11px] text-muted">
                  Remember this verified browser (15 days for Admin/HOD, 30 days for Faculty/Student). Never select on shared computers.
                </span>
              </span>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="studio-btn mt-1 min-h-[44px] w-full bg-accent px-4 py-2.5 text-sm font-bold text-white transition hover:brightness-90 disabled:opacity-60"
            >
              {busy ? 'Authenticating...' : 'Sign in to Portal'}
            </button>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <button
                type="button"
                onClick={() => switchMode('forgot')}
                className="font-semibold text-accent-text hover:underline"
              >
                Forgot password?
              </button>
              <button
                type="button"
                onClick={() => switchMode('verify')}
                className="font-semibold text-muted hover:text-ink hover:underline"
              >
                Verify email OTP
              </button>
            </div>
          </form>
        )}

        {/* 2. MFA CHALLENGE */}
        {mode === 'mfa' && (
          <form onSubmit={handleMfaVerify} className="flex flex-col gap-4">
            <div className="flex items-center gap-2 text-accent-text">
              <KeyRound className="h-5 w-5" />
              <h2 className="text-xl font-bold text-ink">Two-Factor Verification</h2>
            </div>
            <p className="text-xs text-muted">
              Verify <strong>{mfaHintUser || 'your account'}</strong> using a 6-digit
              authenticator TOTP code or a single-use recovery code.
            </p>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              Authenticator or Recovery Code
              <input
                autoFocus
                autoComplete="one-time-code"
                placeholder="123456 or ABCD-EFGH"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                className="min-h-[44px] w-full font-mono tracking-wider"
                required
              />
            </label>
            {mfaTrustDays > 0 && (
              <label className="flex items-center gap-2.5 rounded-xl border border-line bg-bg px-3.5 py-2 text-xs text-ink">
                <input
                  type="checkbox"
                  checked={trustDevice}
                  onChange={(e) => setTrustDevice(e.target.checked)}
                />
                <span>Trust this browser for up to {mfaTrustDays} days after verification</span>
              </label>
            )}
            <button
              type="submit"
              disabled={busy}
              className="studio-btn min-h-[44px] w-full bg-accent px-4 py-2.5 text-sm font-bold text-white transition hover:brightness-90 disabled:opacity-60"
            >
              {busy ? 'Verifying MFA...' : 'Verify & Open Dashboard'}
            </button>
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
            </button>
          </form>
        )}

        {/* 2B. UNRECOGNIZED DEVICE EMAIL OTP CHALLENGE */}
        {mode === 'device_otp' && (
          <form onSubmit={handleDeviceOtpVerify} className="flex flex-col gap-4">
            <div className="flex items-center gap-2 text-accent-text">
              <MailCheck className="h-5 w-5" />
              <h2 className="text-xl font-bold text-ink">Verify Unrecognized Device</h2>
            </div>
            <p className="text-xs text-muted">
              A 6-digit security verification code was dispatched for{' '}
              <strong>{deviceOtpUser || 'your account'}</strong>
              {deviceOtpMaskEmail ? (
                <>
                  {' '}to <strong>{deviceOtpMaskEmail}</strong>
                </>
              ) : null}
              .
            </p>
            <div className="rounded-xl border border-line bg-bg px-3.5 py-2.5 text-xs">
              <span className="inline-flex items-center gap-1 font-semibold text-ink">
                <Clock className="h-3.5 w-3.5 text-accent-text" />
                {otpExpiresSec > 0
                  ? `Code valid for ${Math.floor(otpExpiresSec / 60)}m ${otpExpiresSec % 60}s`
                  : 'Enter your verification code'}
              </span>
            </div>
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink">
              6-Digit Security Code
              <input
                autoFocus
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                pattern="\d{6}"
                value={deviceOtpCode}
                onChange={(e) => setDeviceOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
                  if (pasted) {
                    e.preventDefault();
                    setDeviceOtpCode(pasted);
                  }
                }}
                placeholder="6-digit OTP"
                className="min-h-[44px] text-center font-mono text-base font-bold tracking-[0.4em]"
                required
              />
            </label>
            {deviceOtpTrustDays > 0 && (
              <label className="flex items-center gap-2.5 rounded-xl border border-line bg-bg px-3.5 py-2 text-xs text-ink">
                <input
                  type="checkbox"
                  checked={trustDevice}
                  onChange={(e) => setTrustDevice(e.target.checked)}
                />
                <span>Trust this browser for up to {deviceOtpTrustDays} days</span>
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={busy || deviceOtpCode.length < 6}
                className="studio-btn min-h-[44px] flex-1 bg-accent px-4 py-2.5 text-sm font-bold text-white transition hover:brightness-90 disabled:opacity-60"
              >
                {busy ? 'Verifying Device...' : 'Verify & Sign In'}
              </button>
              <button
                type="button"
                disabled={busy || resendCooldownSec > 0}
                onClick={handleDeviceOtpResend}
                className="studio-btn min-h-[44px] border border-line bg-bg px-3.5 text-xs font-semibold text-ink hover:border-accent-text disabled:opacity-50"
              >
                {resendCooldownSec > 0 ? `Resend (${resendCooldownSec}s)` : 'Resend OTP'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
            </button>
          </form>
        )}

        {/* 3. STUDENT-ONLY SEMESTER SIGNUP */}
        {mode === 'signup' && (
          <form onSubmit={handleSignup} className="flex flex-col gap-3" noValidate>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-ink">Verified Student Signup</h2>
              <Badge>STUDENT ONLY</Badge>
            </div>
            <p className="text-xs text-muted">
              Details must match your departmental Student Master record. Privileged accounts
              are invited directly by administrators.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Full Name (as per record)
                <input
                  value={sFullName}
                  onChange={(e) => setSFullName(e.target.value)}
                  placeholder="Full legal name"
                  className="min-h-[42px]"
                  required
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Enrollment Number
                <input
                  value={sEnroll}
                  onChange={(e) => setSEnroll(e.target.value)}
                  placeholder="e.g. TBCS25116"
                  className="min-h-[42px]"
                  required
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink sm:col-span-2">
                Registered Email
                <input
                  type="email"
                  value={sEmail}
                  onChange={(e) => setSEmail(e.target.value)}
                  placeholder="Registered institutional or personal email"
                  className="min-h-[42px]"
                  required
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Academic Year
                <select value={sAY} onChange={(e) => setSAY(e.target.value)} className="min-h-[42px]">
                  {(signupOpts?.academic_years ?? []).map((ay) => (
                    <option key={ay} value={ay}>{ay}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Semester {derivedYearOfStudy ? `(${derivedYearOfStudy})` : ''}
                <select
                  value={sSemester}
                  onChange={(e) => setSSemester(e.target.value)}
                  className="min-h-[42px]"
                >
                  {(signupOpts?.semesters ?? []).map((s) => (
                    <option key={s.number} value={s.name}>
                      {s.label} — {s.year_of_study}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Division
                <select
                  value={sDivision}
                  onChange={(e) => {
                    const code = e.target.value;
                    setSDivision(code);
                    const divObj = signupOpts?.divisions.find((d) => d.code === code);
                    setSBatch(divObj?.batches?.[0] || '');
                  }}
                  className="min-h-[42px]"
                >
                  {(signupOpts?.divisions ?? []).map((d) => (
                    <option key={d.code} value={d.code}>Division {d.code}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Batch
                {availableBatches.length ? (
                  <select value={sBatch} onChange={(e) => setSBatch(e.target.value)} className="min-h-[42px]">
                    {availableBatches.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                ) : (
                  <input value={sBatch} onChange={(e) => setSBatch(e.target.value)} placeholder="Batch (optional)" className="min-h-[42px]" />
                )}
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink sm:col-span-2">
                Choose Username
                <input
                  value={sUsername}
                  onChange={(e) => setSUsername(e.target.value)}
                  placeholder="Letters, numbers, dot or underscore"
                  autoComplete="username"
                  className="min-h-[42px]"
                  required
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Password (12+ chars)
                <div className="flex items-center gap-1.5">
                  <input
                    type={showSignupPw ? 'text' : 'password'}
                    value={sPassword}
                    onChange={(e) => setSPassword(e.target.value)}
                    autoComplete="new-password"
                    className="min-h-[42px] min-w-0 flex-1"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignupPw((p) => !p)}
                    aria-label="Toggle password visibility"
                    className="inline-flex min-h-[42px] items-center rounded-lg border border-line bg-bg px-2.5 text-ink"
                  >
                    {showSignupPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Confirm Password
                <input
                  type={showSignupPw ? 'text' : 'password'}
                  value={sConfirm}
                  onChange={(e) => setSConfirm(e.target.value)}
                  autoComplete="new-password"
                  className="min-h-[42px]"
                  required
                />
              </label>
            </div>

            <div>
              <div className="mb-1 h-1.5 w-full overflow-hidden rounded-full bg-bg">
                <div
                  className={`h-full transition-all ${signupStrength.color}`}
                  style={{ width: `${signupStrength.score * 25}%` }}
                />
              </div>
              <p className="text-[11px] text-muted">{signupStrength.label}</p>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="studio-btn mt-1 inline-flex min-h-[44px] w-full items-center justify-center gap-2 bg-accent px-4 py-2.5 text-sm font-bold text-white transition hover:brightness-90 disabled:opacity-60"
            >
              <UserPlus className="h-4 w-4" />
              {busy ? 'Verifying Institutional Record...' : 'Register Verified Account'}
            </button>
          </form>
        )}

        {/* 4. EMAIL / OTP VERIFICATION */}
        {(mode === 'verify' || mode === 'otp') && (
          <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-accent-text">
                <MailCheck className="h-5 w-5" />
                <h2 className="text-xl font-bold text-ink">Verify Institutional Email</h2>
              </div>
              {otpExpiresSec > 0 && (
                <Badge>
                  Expires {String(Math.floor(otpExpiresSec / 60)).padStart(2, '0')}:
                  {String(otpExpiresSec % 60).padStart(2, '0')}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted">
              {maskedVerifyEmail ? (
                <>
                  Verification target: <strong className="text-ink">{maskedVerifyEmail}</strong>.{' '}
                </>
              ) : null}
              {otpEmailSent
                ? 'Enter or paste the 6-digit single-use verification code dispatched by the server.'
                : 'Email delivery could not be completed yet. Once configured by an administrator, click Resend Code safely without restarting registration.'}
            </p>
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink">
              Registered Email
              <input
                type="email"
                value={verifyEmail}
                onChange={(e) => setVerifyEmail(e.target.value)}
                className="min-h-[44px]"
                required
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink">
              6-Digit Verification OTP
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                pattern="\d{6}"
                value={verifyOtp}
                onChange={(e) => setVerifyOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
                  if (pasted) {
                    e.preventDefault();
                    setVerifyOtp(pasted);
                  }
                }}
                placeholder="6-digit numeric OTP"
                className="min-h-[44px] text-center font-mono text-base font-bold tracking-[0.4em]"
                required
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={busy || verifyOtp.length < 6}
                className="studio-btn min-h-[44px] flex-1 bg-accent px-4 py-2.5 text-sm font-bold text-white transition hover:brightness-90 disabled:opacity-60"
              >
                {busy ? 'Verifying...' : 'Verify Email'}
              </button>
              <button
                type="button"
                disabled={busy || !verifyEmail.trim() || resendCooldownSec > 0}
                onClick={handleResendOtp}
                className="studio-btn min-h-[44px] border border-line bg-bg px-3.5 text-xs font-semibold text-ink hover:border-accent-text disabled:opacity-50"
              >
                {resendCooldownSec > 0 ? `Resend (${resendCooldownSec}s)` : otpEmailSent ? 'Resend OTP' : 'Retry Delivery'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
            </button>
          </form>
        )}

        {/* 5. FORGOT PASSWORD & PRIVILEGED RECOVERY INFO */}
        {(mode === 'forgot' || mode === 'recovery') && (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="text-xl font-bold text-ink">Password Recovery</h2>
              <p className="text-xs text-muted">
                Enter your username or verified email. Single-use reset links expire in 15 minutes
                and automatically sign out active sessions.
              </p>
            </div>
            <form onSubmit={handleForgot} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink">
                Username or Verified Email
                <input
                  value={forgotIdent}
                  onChange={(e) => setForgotIdent(e.target.value)}
                  placeholder="Username or email"
                  className="min-h-[44px]"
                  required
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="studio-btn min-h-[44px] w-full bg-accent px-4 py-2.5 text-sm font-bold text-white transition hover:brightness-90 disabled:opacity-60"
              >
                {busy ? 'Dispatching...' : 'Send Recovery Link'}
              </button>
            </form>
            <div className="rounded-xl border border-line bg-bg p-3 text-xs text-muted">
              If you no longer have access to your verified institutional email address, contact
              department portal support for identity assistance.
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => switchMode('reset')}
                className="font-semibold text-accent-text hover:underline"
              >
                Already have a reset token?
              </button>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="inline-flex items-center gap-1 font-semibold text-muted hover:text-ink"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
              </button>
            </div>
          </div>
        )}

        {/* 6. RESET PASSWORD */}
        {mode === 'reset' && (
          <form onSubmit={handleReset} className="flex flex-col gap-3.5">
            <h2 className="text-xl font-bold text-ink">Set New Passphrase</h2>
            <p className="text-xs text-muted">
              Enter your single-use recovery token and a strong 12+ character password.
            </p>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Recovery Token
              <input
                value={resetTokenInput}
                onChange={(e) => setResetTokenInput(e.target.value)}
                className="min-h-[42px] font-mono text-xs"
                required
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              New Password (12+ chars)
              <div className="flex items-center gap-1.5">
                <input
                  type={showResetPw ? 'text' : 'password'}
                  value={resetNewPw}
                  onChange={(e) => setResetNewPw(e.target.value)}
                  className="min-h-[42px] min-w-0 flex-1"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowResetPw((p) => !p)}
                  aria-label="Toggle new password visibility"
                  className="inline-flex min-h-[42px] items-center rounded-lg border border-line bg-bg px-2.5 text-ink"
                >
                  {showResetPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Confirm New Password
              <input
                type={showResetPw ? 'text' : 'password'}
                value={resetConfirmPw}
                onChange={(e) => setResetConfirmPw(e.target.value)}
                className="min-h-[42px]"
                required
              />
            </label>
            <div>
              <div className="mb-1 h-1.5 w-full overflow-hidden rounded-full bg-bg">
                <div
                  className={`h-full transition-all ${resetStrength.color}`}
                  style={{ width: `${resetStrength.score * 25}%` }}
                />
              </div>
              <p className="text-[11px] text-muted">{resetStrength.label}</p>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="studio-btn min-h-[44px] w-full bg-accent px-4 py-2.5 text-sm font-bold text-white transition hover:brightness-90 disabled:opacity-60"
            >
              {busy ? 'Resetting Password...' : 'Confirm Password Reset'}
            </button>
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
            </button>
          </form>
        )}

        {/* 7. PRIVILEGED INVITATION ACCEPTANCE */}
        {mode === 'invite' && (
          <form onSubmit={handleAcceptInvite} className="flex flex-col gap-3.5">
            <div className="flex items-center gap-2 text-accent-text">
              <UserCheck className="h-5 w-5" />
              <h2 className="text-xl font-bold text-ink">Accept Role Invitation</h2>
            </div>
            {inviteInvalid || !queryToken ? (
              <StatusAlert
                kind="error"
                message="Invitation token is missing, expired, or has already been redeemed."
              />
            ) : (
              <>
                <div className="rounded-xl border border-line bg-bg p-3 text-xs">
                  <div>
                    Role assigned: <strong>{(invitePreview?.role || '').toUpperCase()}</strong> ·{' '}
                    {invitePreview?.department}
                  </div>
                  <div className="text-muted">Verified Email: {invitePreview?.email}</div>
                </div>
                <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                  Full Name
                  <input
                    value={inviteFullName}
                    onChange={(e) => setInviteFullName(e.target.value)}
                    placeholder={invitePreview?.full_name || 'Your full name'}
                    className="min-h-[42px]"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                  Username
                  <input
                    value={inviteUsername}
                    onChange={(e) => setInviteUsername(e.target.value)}
                    placeholder="Choose your institutional username"
                    className="min-h-[42px]"
                    required
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                  Password (12+ chars)
                  <input
                    type="password"
                    value={invitePw}
                    onChange={(e) => setInvitePw(e.target.value)}
                    className="min-h-[42px]"
                    required
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                  Confirm Password
                  <input
                    type="password"
                    value={inviteConfirm}
                    onChange={(e) => setInviteConfirm(e.target.value)}
                    className="min-h-[42px]"
                    required
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="studio-btn min-h-[44px] w-full bg-accent px-4 py-2.5 text-sm font-bold text-white transition hover:brightness-90 disabled:opacity-60"
                >
                  {busy ? 'Activating Account...' : 'Complete Registration & Sign In'}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
            </button>
          </form>
        )}

        {/* 8. ACCOUNT PENDING APPROVAL / VERIFICATION */}
        {mode === 'pending' && (
          <div className="flex flex-col gap-4 py-2">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600">
              <Clock className="h-5 w-5" />
            </div>
            <h2 className="text-xl font-bold text-ink">Account Pending Activation</h2>
            <p className="text-xs leading-relaxed text-muted">
              Student accounts require verified institutional email confirmation and HOD/Admin
              approval before dashboard, attendance, timetable, and exam access is granted.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="studio-btn min-h-[42px] bg-accent px-4 py-2 text-xs font-bold text-white"
              >
                Return to Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('verify')}
                className="studio-btn min-h-[44px] border border-line bg-bg px-4 py-2 text-xs font-semibold text-ink"
              >
                Enter OTP Code
              </button>
            </div>
          </div>
        )}

        {/* 9. FIRST-LOGIN INSTITUTIONAL ACCOUNT ACTIVATION (BULK IMPORTED STUDENT / FACULTY) */}
        {mode === 'activate' && (
          <div className="flex flex-col gap-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-bold text-ink">Activate Institutional ID</h2>
                <Badge>FIRST LOGIN</Badge>
              </div>
              <p className="mt-1 text-xs text-muted">
                Imported Students (<span className="font-mono">TBCS25xxx</span>) and Faculty (<span className="font-mono">FAC-xxx</span>)
                verify via institutional email OTP and create their own secure passphrase.
              </p>
            </div>

            <form onSubmit={handleSendActivationOtp} className="flex flex-col gap-2.5 rounded-xl border border-line bg-bg p-3.5">
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                1. Enrollment ID, Faculty ID, or Registered Email
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    value={actIdent}
                    onChange={(e) => setActIdent(e.target.value)}
                    placeholder="e.g. TBCS25116 or FAC-101"
                    className="min-h-[44px] min-w-0 flex-1 font-mono"
                    required
                  />
                  <button
                    type="submit"
                    disabled={busy || resendCooldownSec > 0}
                    className="studio-btn min-h-[44px] shrink-0 bg-accent px-4 py-2 text-xs font-bold text-white transition hover:brightness-90 disabled:opacity-55"
                  >
                    {resendCooldownSec > 0
                      ? `Resend (${resendCooldownSec}s)`
                      : actOtpDispatched
                        ? 'Resend OTP'
                        : 'Send Activation OTP'}
                  </button>
                </div>
              </label>
              {actMaskEmail && (
                <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  OTP dispatched to {actMaskEmail} {otpExpiresSec > 0 ? `· expires in ${Math.ceil(otpExpiresSec / 60)}m` : ''}
                </div>
              )}
            </form>

            <form onSubmit={handleCompleteActivation} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                2. 6-Digit Email Activation OTP
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  pattern="\d{6}"
                  value={actOtp}
                  onChange={(e) => setActOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit code"
                  className="min-h-[44px] font-mono text-base font-bold tracking-[0.35em]"
                  required
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                3. Create Passphrase (12+ chars, mixed case, number &amp; symbol)
                <div className="relative">
                  <input
                    type={actShowPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={actNewPw}
                    onChange={(e) => setActNewPw(e.target.value)}
                    placeholder="Minimum 12 characters"
                    className="min-h-[44px] w-full pr-10"
                    required
                  />
                  <button
                    type="button"
                    aria-label={actShowPw ? 'Hide passphrase' : 'Show passphrase'}
                    onClick={() => setActShowPw((v) => !v)}
                    className="absolute inset-y-0 right-2 flex min-h-[44px] items-center px-1 text-muted hover:text-ink"
                  >
                    {actShowPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Confirm Passphrase
                <input
                  type={actShowPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={actConfirmPw}
                  onChange={(e) => setActConfirmPw(e.target.value)}
                  placeholder="Re-enter passphrase"
                  className="min-h-[44px]"
                  required
                />
              </label>
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-line bg-bg px-3 py-2 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  checked={actTrustDevice}
                  onChange={(e) => setActTrustDevice(e.target.checked)}
                />
                <span>Trust this browser for 30 days after activation</span>
              </label>
              <button
                type="submit"
                disabled={busy || actOtp.length < 6}
                className="studio-btn min-h-[44px] w-full bg-accent px-4 py-2.5 text-sm font-bold text-white transition hover:brightness-90 disabled:opacity-55"
              >
                {busy ? 'Activating Account...' : 'Activate Account & Open Portal'}
              </button>
            </form>
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="inline-flex min-h-[44px] items-center gap-1 self-start text-xs font-semibold text-muted hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
