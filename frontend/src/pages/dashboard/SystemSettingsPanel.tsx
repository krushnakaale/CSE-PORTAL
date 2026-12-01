import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Database,
  History,
  Laptop,
  Mail,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Trash2,
} from 'lucide-react';
import { api } from '../../services/api';
import { TrustedDeviceItem } from '../../types';
import { Badge, StatusAlert } from '../../components/ui/UiPrimitives';

type RuntimeSettings = {
  version: number;
  email_provider: 'auto' | 'gmail_smtp' | 'custom_smtp' | 'resend_email' | 'sendgrid_email' | 'disabled';
  from_address: string;
  reply_to_address: string;
  smtp_host: string;
  smtp_port: number;
  smtp_security: 'starttls' | 'ssl' | 'none';
  smtp_username: string;
  smtp_password_masked: string;
  has_smtp_password: boolean;
  otp_expiry_minutes: number;
  otp_resend_cooldown_seconds: number;
  otp_max_attempts: number;
  reset_token_expiry_minutes: number;
  password_recovery_enabled: boolean;
  session_ttl_hours: number;
  session_idle_minutes: number;
  student_signup_enabled: boolean;
  require_student_approval: boolean;
  require_admin_hod_mfa_notice: boolean;
  allow_optional_user_mfa: boolean;
  portal_title: string;
  maintenance_banner: string;
  trusted_device_enabled: boolean;
  trusted_device_days_admin: number;
  trusted_device_days_hod: number;
  trusted_device_days_faculty: number;
  trusted_device_days_student: number;
  updated_by?: string;
  updated_at?: string;
};

export function SystemSettingsPanel({
  mode,
  onRequireReauth,
}: {
  mode: 'email' | 'policies' | 'history';
  onRequireReauth: () => void;
}) {
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [smtpPasswordInput, setSmtpPasswordInput] = useState('');
  const [draft, setDraft] = useState<RuntimeSettings | null>(null);
  const [deviceFilterUser, setDeviceFilterUser] = useState('');

  const { data, refetch } = useQuery<{
    settings: RuntimeSettings;
    email_status: { configured: boolean; provider: string | null; source?: string; from_address?: string; error?: string };
    trusted_device_stats?: { active_count: number };
    infrastructure: {
      mongodb_mode: string;
      mongodb_host: string;
      mongodb_database: string;
      api_keys_master_key_configured: boolean;
      cookie_secure: boolean;
      app_origin: string;
    };
  }>({
    queryKey: ['admin-system-settings'],
    queryFn: () => api('admin/system-settings'),
  });

  const { data: trustedDevices = [], refetch: refetchTrustedDevices } = useQuery<TrustedDeviceItem[]>({
    queryKey: ['admin-trusted-devices', deviceFilterUser],
    queryFn: () =>
      api<TrustedDeviceItem[]>(
        `admin/trusted-devices${deviceFilterUser.trim() ? `?username=${encodeURIComponent(deviceFilterUser.trim())}` : ''}`
      ),
    enabled: mode === 'policies',
  });

  const { data: history = [], refetch: refetchHistory } = useQuery<Array<RuntimeSettings & { action?: string }>>({
    queryKey: ['admin-system-settings-history'],
    queryFn: () => api('admin/system-settings/history'),
    enabled: mode === 'history',
  });

  useEffect(() => {
    if (data?.settings && !draft) {
      setDraft(data.settings);
    }
  }, [data]);

  const form = draft ?? data?.settings;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setError('');
    setStatus('');
    setSaving(true);
    try {
      const res = await api<{ settings: RuntimeSettings; email_status: any }>(
        'admin/system-settings',
        'PUT',
        {
          email_provider: form.email_provider,
          from_address: form.from_address,
          reply_to_address: form.reply_to_address,
          smtp_host: form.email_provider === 'gmail_smtp' ? 'smtp.gmail.com' : form.smtp_host,
          smtp_port: Number(form.smtp_port),
          smtp_security: form.smtp_security,
          smtp_username: form.smtp_username,
          smtp_password: smtpPasswordInput.trim() ? smtpPasswordInput.trim() : null,
          otp_expiry_minutes: Number(form.otp_expiry_minutes),
          otp_resend_cooldown_seconds: Number(form.otp_resend_cooldown_seconds),
          otp_max_attempts: Number(form.otp_max_attempts),
          reset_token_expiry_minutes: Number(form.reset_token_expiry_minutes),
          password_recovery_enabled: form.password_recovery_enabled,
          session_ttl_hours: Number(form.session_ttl_hours),
          session_idle_minutes: Number(form.session_idle_minutes),
          student_signup_enabled: form.student_signup_enabled,
          require_student_approval: form.require_student_approval,
          require_admin_hod_mfa_notice: form.require_admin_hod_mfa_notice,
          allow_optional_user_mfa: form.allow_optional_user_mfa,
          portal_title: form.portal_title,
          maintenance_banner: form.maintenance_banner,
          trusted_device_enabled: form.trusted_device_enabled ?? true,
          trusted_device_days_admin: Number(form.trusted_device_days_admin ?? 15),
          trusted_device_days_hod: Number(form.trusted_device_days_hod ?? 15),
          trusted_device_days_faculty: Number(form.trusted_device_days_faculty ?? 30),
          trusted_device_days_student: Number(form.trusted_device_days_student ?? 30),
        }
      );
      setDraft(res.settings);
      setSmtpPasswordInput('');
      setStatus(`Saved runtime configuration v${res.settings.version} cleanly (applied immediately).`);
      await Promise.all([refetch(), refetchHistory()]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const low = msg.toLowerCase();
      if (
        low.includes('reauthentication') ||
        low.includes('confirmation required') ||
        low.includes('verified mfa authentication')
      ) {
        onRequireReauth();
      }
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  if (!form) return null;

  return (
    <div className="flex flex-col gap-4">
      <StatusAlert kind="success" message={status} onClose={() => setStatus('')} />
      <StatusAlert kind="error" message={error} onClose={() => setError('')} />

      {/* EMAIL SERVICE & SMTP CONFIGURATION */}
      {mode === 'email' && (
        <form onSubmit={handleSave} className="studio-card flex flex-col gap-4 border border-line bg-surface p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-accent-text" />
              <h3 className="text-base font-bold text-ink">Transactional Email Service Configuration</h3>
            </div>
            <Badge variant={data?.email_status.configured ? 'success' : 'outline'}>
              {data?.email_status.configured
                ? `Active: ${data.email_status.provider} (${data.email_status.source || 'config'})`
                : 'Unconfigured / Disabled'}
            </Badge>
          </div>

          {data?.email_status.error && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
              {data.email_status.error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            <label className="flex flex-col gap-1 font-semibold text-ink">
              Email Provider Mode
              <select
                value={form.email_provider}
                onChange={(e) => {
                  const val = e.target.value as RuntimeSettings['email_provider'];
                  setDraft({
                    ...form,
                    email_provider: val,
                    smtp_host: val === 'gmail_smtp' ? 'smtp.gmail.com' : form.smtp_host,
                    smtp_port: val === 'gmail_smtp' ? 587 : form.smtp_port,
                    smtp_security: val === 'gmail_smtp' ? 'starttls' : form.smtp_security,
                  });
                }}
              >
                <option value="auto">Auto (Database SMTP / API Vault / Env)</option>
                <option value="gmail_smtp">Gmail SMTP (smtp.gmail.com + App Password)</option>
                <option value="custom_smtp">Custom SMTP Server</option>
                <option value="resend_email">Resend API (key via API Vault / Env)</option>
                <option value="sendgrid_email">SendGrid API (key via API Vault / Env)</option>
                <option value="disabled">Disabled</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 font-semibold text-ink">
              Sender Address (From)
              <input
                type="email"
                value={form.from_address}
                onChange={(e) => setDraft({ ...form, from_address: e.target.value })}
                placeholder="noreply@example.com or gmail@gmail.com"
                required
              />
            </label>

            <label className="flex flex-col gap-1 font-semibold text-ink">
              Reply-To Address (optional)
              <input
                type="email"
                value={form.reply_to_address}
                onChange={(e) => setDraft({ ...form, reply_to_address: e.target.value })}
                placeholder="support@example.com"
              />
            </label>

            <label className="flex flex-col gap-1 font-semibold text-ink">
              SMTP Host
              <input
                value={form.email_provider === 'gmail_smtp' ? 'smtp.gmail.com' : form.smtp_host}
                disabled={form.email_provider === 'gmail_smtp'}
                onChange={(e) => setDraft({ ...form, smtp_host: e.target.value })}
                placeholder="smtp.gmail.com or mail.example.com"
              />
            </label>

            <label className="flex flex-col gap-1 font-semibold text-ink">
              SMTP Port
              <input
                type="number"
                value={form.smtp_port}
                onChange={(e) => setDraft({ ...form, smtp_port: Number(e.target.value) })}
              />
            </label>

            <label className="flex flex-col gap-1 font-semibold text-ink">
              Transport Security
              <select
                value={form.smtp_security}
                onChange={(e) => setDraft({ ...form, smtp_security: e.target.value as any })}
              >
                <option value="starttls">STARTTLS (Port 587 recommended)</option>
                <option value="ssl">SSL / TLS (Port 465)</option>
                <option value="none">Plain (Not recommended)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 font-semibold text-ink">
              SMTP Username
              <input
                value={form.smtp_username}
                onChange={(e) => setDraft({ ...form, smtp_username: e.target.value })}
                placeholder="your-account@gmail.com"
              />
            </label>

            <label className="flex flex-col gap-1 font-semibold text-ink sm:col-span-2">
              SMTP / Gmail App Password (AES-256-GCM Encrypted)
              <input
                type="password"
                value={smtpPasswordInput}
                onChange={(e) => setSmtpPasswordInput(e.target.value)}
                placeholder={
                  form.has_smtp_password
                    ? `Saved (${form.smtp_password_masked}) — leave blank to keep`
                    : 'Paste 16-char Gmail App Password or SMTP password'
                }
                autoComplete="new-password"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="studio-btn inline-flex items-center gap-1.5 bg-accent px-4 py-2 text-xs font-bold text-white"
            >
              <Save className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Email Configuration'}
            </button>
            <button
              type="button"
              disabled={testingConn}
              onClick={async () => {
                setError('');
                setStatus('');
                setTestingConn(true);
                try {
                  const res = await api<{ message: string; provider: string }>('admin/system-settings/email/test-connection', 'POST');
                  setStatus(res.message);
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Connection test failed');
                } finally {
                  setTestingConn(false);
                }
              }}
              className="studio-btn inline-flex items-center gap-1.5 border border-line bg-bg px-4 py-2 text-xs font-bold text-ink hover:border-accent-text"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> {testingConn ? 'Testing...' : 'Test Connection'}
            </button>
          </div>
        </form>
      )}

      {/* SECURITY, OTP, RECOVERY & REGISTRATION POLICY */}
      {mode === 'policies' && (
        <form onSubmit={handleSave} className="studio-card flex flex-col gap-4 border border-line bg-surface p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-accent-text" />
            <h3 className="text-base font-bold text-ink">OTP, Session, Recovery &amp; Registration Policies (Live)</h3>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            <label className="flex flex-col gap-1 font-semibold text-ink">
              OTP Expiration (5–30 minutes)
              <input type="number" min={5} max={30} value={form.otp_expiry_minutes} onChange={(e) => setDraft({ ...form, otp_expiry_minutes: Number(e.target.value) })} />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-ink">
              OTP Resend Cooldown (30–300 sec)
              <input type="number" min={30} max={300} value={form.otp_resend_cooldown_seconds} onChange={(e) => setDraft({ ...form, otp_resend_cooldown_seconds: Number(e.target.value) })} />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-ink">
              OTP Max Attempts (3–10)
              <input type="number" min={3} max={10} value={form.otp_max_attempts} onChange={(e) => setDraft({ ...form, otp_max_attempts: Number(e.target.value) })} />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-ink">
              Reset Link Expiry (5–60 minutes)
              <input type="number" min={5} max={60} value={form.reset_token_expiry_minutes} onChange={(e) => setDraft({ ...form, reset_token_expiry_minutes: Number(e.target.value) })} />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-ink">
              Session Absolute TTL (1–72 hours)
              <input type="number" min={1} max={72} value={form.session_ttl_hours} onChange={(e) => setDraft({ ...form, session_ttl_hours: Number(e.target.value) })} />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-ink">
              Session Idle Timeout (10–240 min)
              <input type="number" min={10} max={240} value={form.session_idle_minutes} onChange={(e) => setDraft({ ...form, session_idle_minutes: Number(e.target.value) })} />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-ink sm:col-span-2">
              Portal Title
              <input value={form.portal_title} onChange={(e) => setDraft({ ...form, portal_title: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-ink">
              Maintenance Banner (optional)
              <input value={form.maintenance_banner} onChange={(e) => setDraft({ ...form, maintenance_banner: e.target.value })} placeholder="Leave blank when normal" />
            </label>
          </div>

          <div className="rounded-xl border border-line bg-bg p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-accent-text" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-ink">
                  Trusted Device Verification Policy
                </h4>
              </div>
              <Badge variant={form.trusted_device_enabled ? 'success' : 'outline'}>
                {data?.trusted_device_stats?.active_count ?? 0} Active Trusted Device(s)
              </Badge>
            </div>
            <p className="mb-3 text-xs text-muted">
              Admin &amp; HOD trust windows are capped at 15 days and never disable mandatory TOTP MFA on untrusted devices or sensitive operations.
            </p>
            <div className="mb-3">
              <label className="flex items-center justify-between rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs font-semibold text-ink">
                <span>Allow users to remember verified devices (HttpOnly server-bound trust token)</span>
                <input
                  type="checkbox"
                  checked={Boolean(form.trusted_device_enabled ?? true)}
                  onChange={(e) => setDraft({ ...form, trusted_device_enabled: e.target.checked })}
                />
              </label>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              {(
                [
                  ['trusted_device_days_admin', 'Admin Window', [0, 7, 15]],
                  ['trusted_device_days_hod', 'HOD Window', [0, 7, 15]],
                  ['trusted_device_days_faculty', 'Faculty Window', [0, 7, 15, 30]],
                  ['trusted_device_days_student', 'Student Window', [0, 7, 15, 30]],
                ] as Array<[keyof RuntimeSettings, string, number[]]>
              ).map(([field, label, choices]) => (
                <label key={field} className="flex flex-col gap-1 font-semibold text-ink">
                  {label}
                  <select
                    value={Number(form[field] ?? choices[choices.length - 1])}
                    disabled={!form.trusted_device_enabled}
                    onChange={(e) => setDraft({ ...form, [field]: Number(e.target.value) })}
                  >
                    {choices.map((d) => (
                      <option key={d} value={d}>
                        {d === 0 ? 'Every login (0 days)' : `${d} days`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
            {[
              ['student_signup_enabled', 'Allow Public Verified Student Signup'],
              ['require_student_approval', 'Require HOD / Admin Approval After Email Verification'],
              ['password_recovery_enabled', 'Enable Self-Service Forgot Password Flow'],
              ['allow_optional_user_mfa', 'Allow Optional TOTP MFA Enrollment for Students & Faculty'],
            ].map(([k, lbl]) => (
              <label key={k} className="flex items-center justify-between rounded-xl border border-line bg-bg px-3.5 py-2.5 font-semibold text-ink">
                <span>{lbl}</span>
                <input
                  type="checkbox"
                  checked={Boolean((form as any)[k])}
                  onChange={(e) => setDraft({ ...form, [k]: e.target.checked })}
                />
              </label>
            ))}
          </div>

          <div>
            <button type="submit" disabled={saving} className="studio-btn inline-flex items-center gap-1.5 bg-accent px-4 py-2 text-xs font-bold text-white">
              <Save className="h-3.5 w-3.5" /> {saving ? 'Applying...' : 'Apply Policies Immediately'}
            </button>
          </div>
        </form>
      )}

      {mode === 'policies' && (
        <div className="studio-card flex flex-col gap-3 border border-line bg-surface p-5 shadow-xs text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Laptop className="h-4 w-4 text-accent-text" />
              <h3 className="text-sm font-bold text-ink">Trusted Devices Audit &amp; Revocation</h3>
            </div>
            <div className="flex items-center gap-2">
              <input
                value={deviceFilterUser}
                onChange={(e) => setDeviceFilterUser(e.target.value)}
                placeholder="Filter by username..."
                className="min-h-[34px] w-44 text-xs"
              />
              {deviceFilterUser.trim() && (
                <button
                  type="button"
                  onClick={async () => {
                    setError('');
                    try {
                      const res = await api<{ revoked: number }>(
                        `admin/users/${encodeURIComponent(deviceFilterUser.trim())}/trusted-devices/revoke-all`,
                        'POST'
                      );
                      setStatus(`Revoked ${res.revoked} trusted device(s) for ${deviceFilterUser.trim()}.`);
                      await Promise.all([refetchTrustedDevices(), refetch()]);
                    } catch (err) {
                      const msg = err instanceof Error ? err.message : String(err);
                      if (
                        msg.toLowerCase().includes('reauthentication') ||
                        msg.toLowerCase().includes('confirmation required') ||
                        msg.toLowerCase().includes('verified mfa authentication')
                      ) {
                        onRequireReauth();
                      }
                      setError(msg);
                    }
                  }}
                  className="studio-btn border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-[11px] font-bold text-red-600"
                >
                  Revoke All for User
                </button>
              )}
            </div>
          </div>
          <div className="max-h-72 overflow-auto divide-y divide-line border-y border-line">
            {trustedDevices.map((d) => (
              <div key={d.device_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="font-semibold text-ink">{d.username}</strong>
                    <span className="text-muted">· {d.device_name}</span>
                    <Badge variant={d.status === 'active' ? 'success' : d.status === 'revoked' ? 'danger' : 'warning'}>
                      {d.status}
                    </Badge>
                    <Badge variant="outline">{d.verification_method}</Badge>
                  </div>
                  <p className="mt-0.5 font-mono text-[10px] text-muted">
                    IP: {d.last_ip_address || d.ip_address} · Last used: {d.last_used_at?.slice(0, 16).replace('T', ' ') || '-'} · Expires: {d.expires_at?.slice(0, 10) || '-'}
                    {d.revocation_reason ? ` · Reason: ${d.revocation_reason}` : ''}
                  </p>
                </div>
                {d.status === 'active' && (
                  <button
                    type="button"
                    onClick={async () => {
                      setError('');
                      try {
                        await api(`admin/trusted-devices/${encodeURIComponent(d.device_id)}/revoke`, 'POST');
                        setStatus(`Revoked trusted device ${d.device_id}.`);
                        await Promise.all([refetchTrustedDevices(), refetch()]);
                      } catch (err) {
                        const msg = err instanceof Error ? err.message : String(err);
                        if (
                          msg.toLowerCase().includes('reauthentication') ||
                          msg.toLowerCase().includes('confirmation required') ||
                          msg.toLowerCase().includes('verified mfa authentication')
                        ) {
                          onRequireReauth();
                        }
                        setError(msg);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-500/35 px-2.5 py-1 text-[11px] font-bold text-red-600 hover:bg-red-500/10"
                  >
                    <Trash2 className="h-3 w-3" /> Revoke
                  </button>
                )}
              </div>
            ))}
            {!trustedDevices.length && <p className="py-4 text-muted">No trusted devices recorded.</p>}
          </div>
        </div>
      )}

      {/* HISTORY ROLLBACK & READ-ONLY INFRASTRUCTURE STATUS */}
      {mode === 'history' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="studio-card border border-line bg-surface p-5 shadow-xs text-xs space-y-3">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-accent-text" />
              <h3 className="text-sm font-bold text-ink">Read-Only Deployment Infrastructure Health</h3>
            </div>
            <p className="text-muted">
              Infrastructure secrets (`MONGODB_URI`, `API_KEYS_MASTER_KEY`, `COOKIE_SECURE`, `APP_ORIGIN`) remain strictly isolated in environment configuration.
            </p>
            {data?.infrastructure && (
              <dl className="divide-y divide-line border-y border-line">
                {[
                  ['Database Engine', `${data.infrastructure.mongodb_mode.toUpperCase()} (${data.infrastructure.mongodb_host})`],
                  ['Database Name', data.infrastructure.mongodb_database],
                  ['Master Encryption Key', data.infrastructure.api_keys_master_key_configured ? 'Configured (32+ chars)' : 'Missing / Disabled'],
                  ['COOKIE_SECURE', String(data.infrastructure.cookie_secure)],
                  ['Trusted Origin Allowlist', data.infrastructure.app_origin || 'Unset'],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between py-2">
                    <dt className="text-muted">{k}</dt>
                    <dd className="font-mono font-semibold text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          <div className="studio-card border border-line bg-surface p-5 shadow-xs text-xs space-y-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-accent-text" />
              <h3 className="text-sm font-bold text-ink">Configuration Version History &amp; Rollback</h3>
            </div>
            <div className="max-h-64 overflow-auto divide-y divide-line">
              {history.map((h) => (
                <div key={h.version} className="flex items-center justify-between py-2.5 gap-2">
                  <div>
                    <strong className="font-mono text-ink">v{h.version}</strong> · {h.email_provider} ·{' '}
                    <span className="text-muted">by {h.updated_by} ({h.action})</span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setError('');
                      setStatus('');
                      try {
                        const res = await api<{ settings: RuntimeSettings }>(`admin/system-settings/rollback/${h.version}`, 'POST');
                        setDraft(res.settings);
                        setStatus(`Rolled back system settings cleanly to v${h.version} (now v${res.settings.version}).`);
                        await Promise.all([refetch(), refetchHistory()]);
                      } catch (err) {
                        const msg = err instanceof Error ? err.message : String(err);
                        const low = msg.toLowerCase();
                        if (
                          low.includes('reauthentication') ||
                          low.includes('confirmation required') ||
                          low.includes('verified mfa authentication')
                        ) {
                          onRequireReauth();
                        }
                        setError(msg);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg px-2.5 py-1 font-semibold text-ink hover:border-accent-text"
                  >
                    <RotateCcw className="h-3 w-3" /> Rollback
                  </button>
                </div>
              ))}
              {!history.length && <p className="py-4 text-muted">No saved runtime setting revisions yet.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
