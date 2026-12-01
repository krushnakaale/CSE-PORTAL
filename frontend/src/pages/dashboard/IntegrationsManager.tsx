import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  History,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  AuditLogItem,
  IntegrationProvider,
  IntegrationsOverview,
} from '../../types';
import { api } from '../../services/api';
import {
  Badge,
  ModalDialog,
  SkeletonGrid,
  StatusAlert,
} from '../../components/ui/UiPrimitives';
import { SystemSettingsPanel } from './SystemSettingsPanel';

export function IntegrationsManager() {
  const [settingsTab, setSettingsTab] = useState<'email' | 'keys' | 'policies' | 'history'>('email');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  // Re-authentication modal state
  const [reauthOpen, setReauthOpen] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthTotp, setReauthTotp] = useState('');
  const [reauthUnlocked, setReauthUnlocked] = useState(false);

  // Add / Rotate Key Modal
  const [editTarget, setEditTarget] = useState<IntegrationProvider | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [testEmailTo, setTestEmailTo] = useState('');
  const [emailTesting, setEmailTesting] = useState(false);

  const {
    data: overview,
    isLoading,
    refetch,
  } = useQuery<IntegrationsOverview>({
    queryKey: ['admin-integrations'],
    queryFn: () => api<IntegrationsOverview>('admin/integrations'),
  });

  const { data: emailStatus, refetch: refetchEmailStatus } = useQuery<{
    configured: boolean;
    provider: string | null;
    source?: string | null;
    from_address?: string | null;
    error?: string | null;
  }>({
    queryKey: ['admin-email-status'],
    queryFn: () => api('admin/integrations/email/status'),
  });

  const { data: audits = [], refetch: refetchAudits } = useQuery<AuditLogItem[]>({
    queryKey: ['integration-audits'],
    queryFn: () => api<AuditLogItem[]>('admin/integrations/audit'),
  });

  const handleReauth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api('auth/reauthenticate', 'POST', {
        password: reauthPassword,
        totp_code: reauthTotp.trim(),
      });
      setReauthPassword('');
      setReauthTotp('');
      setReauthUnlocked(true);
      setReauthOpen(false);
      setStatus('Administrator re-authentication verified for 10 minutes.');
      await refetchAudits();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Re-authentication failed');
    }
  };

  const runSensitiveAction = async (fn: () => Promise<void>) => {
    setError('');
    setStatus('');
    try {
      await fn();
      await refetch();
      await refetchAudits();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const low = msg.toLowerCase();
      if (
        low.includes('re-authenticated') ||
        low.includes('reauthentication') ||
        low.includes('confirmation required') ||
        low.includes('verified mfa authentication')
      ) {
        setReauthUnlocked(false);
        setReauthOpen(true);
      }
      setError(msg);
    }
  };

  const handleSaveOrRotate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setBusyId(editTarget.provider_id);
    await runSensitiveAction(async () => {
      const isRotate = editTarget.config_source === 'database';
      await api(
        `admin/integrations/${editTarget.provider_id}${isRotate ? '/rotate' : ''}`,
        isRotate ? 'POST' : 'PUT',
        {
          api_key: apiKeyInput,
          expires_at: expiresAt || null,
          note: noteInput,
        }
      );
      setApiKeyInput('');
      setNoteInput('');
      setExpiresAt('');
      setEditTarget(null);
      setStatus(
        `${isRotate ? 'Rotated' : 'Saved'} encrypted API key cleanly for ${editTarget.name}.`
      );
    });
    setBusyId(null);
  };

  if (isLoading && !overview) {
    return <SkeletonGrid count={4} />;
  }

  const integrations = overview?.integrations ?? [];
  const encryptionReady = overview?.encryption_configured ?? false;

  return (
    <section className="flex flex-col gap-6">
      {/* Header Breadcrumb: Settings → Integrations → API Keys */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-accent-text">
            SETTINGS // INTEGRATIONS // API KEYS
          </span>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Secure API Key &amp; Integration Manager
          </h2>
          <p className="mt-1 text-xs text-muted">
            AES-256-GCM encrypted credential vault with strict SSRF endpoint allowlisting and masked-only responses.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setReauthOpen(true)}
          className={`studio-btn inline-flex items-center gap-2 border px-4 py-2 text-xs font-bold transition ${
            reauthUnlocked
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
          }`}
        >
          <Lock className="h-3.5 w-3.5" />
          {reauthUnlocked ? 'Admin Vault Unlocked (10m)' : 'Unlock Sensitive Key Actions'}
        </button>
      </div>

      {!encryptionReady && (
        <div
          role="alert"
          className="studio-card flex items-start gap-3 border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-700 dark:text-red-300"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <strong>Encryption Master Key Unavailable:</strong>{' '}
            <code>API_KEYS_MASTER_KEY</code> is missing from server environment. Database key creation and rotation are locked in fail-secure mode until configured.
          </div>
        </div>
      )}

      <StatusAlert kind="success" message={status} onClose={() => setStatus('')} />
      <StatusAlert kind="error" message={error} onClose={() => setError('')} />

      {/* Centralized System Settings Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Admin configuration sections">
        {[
          { id: 'email', label: 'Email Service & SMTP' },
          { id: 'policies', label: 'OTP, Sessions & Auth Policy' },
          { id: 'keys', label: 'API Keys Vault' },
          { id: 'history', label: 'History & Infra Health' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSettingsTab(t.id as any)}
            className={`studio-btn px-3.5 py-2 text-xs font-bold transition ${
              settingsTab === t.id
                ? 'bg-accent text-white'
                : 'border border-line bg-surface text-ink hover:border-accent-text'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {settingsTab !== 'keys' && (
        <SystemSettingsPanel
          mode={settingsTab}
          onRequireReauth={() => {
            setReauthUnlocked(false);
            setReauthOpen(true);
          }}
        />
      )}

      {/* Integrations Directory */}
      {settingsTab === 'keys' && (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {integrations.map((item) => {
          const isReadOnlyEnv = !item.db_override_allowed;
          return (
            <article
              key={item.provider_id}
              className="studio-card flex flex-col justify-between gap-4 border border-line bg-surface p-5 shadow-xs"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{item.category}</Badge>
                    <Badge
                      variant={
                        item.status === 'active'
                          ? 'success'
                          : item.status === 'env_configured'
                          ? 'soft'
                          : item.status === 'disabled' || item.status === 'expired'
                          ? 'danger'
                          : 'warning'
                      }
                    >
                      {item.status.replace('_', ' ')}
                    </Badge>
                  </div>
                  <span className="font-mono text-[11px] font-bold text-muted">
                    Source: {item.config_source.toUpperCase()}
                    {item.version > 0 ? ` · v${item.version}` : ''}
                  </span>
                </div>

                <h3 className="mt-2.5 text-lg font-bold text-ink">{item.name}</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">{item.description}</p>

                {/* Masked Secret Readout */}
                <div className="mt-4 rounded-xl border border-line bg-bg p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-muted">
                      ENV: <strong>{item.env_var_name}</strong>
                    </span>
                    <span className="font-mono font-bold text-ink">
                      {item.masked_key || 'Not configured'}
                    </span>
                  </div>
                  {(item.expires_at || item.updated_at) && (
                    <div className="mt-1.5 flex flex-wrap justify-between gap-2 border-t border-line pt-1.5 font-mono text-[10px] text-muted">
                      <span>
                        Updated: {item.updated_at ? item.updated_at.slice(0, 16).replace('T', ' ') : '—'}
                      </span>
                      {item.expires_at && <span>Expires: {item.expires_at}</span>}
                    </div>
                  )}
                  {item.last_test_message && (
                    <div className="mt-1.5 flex items-center gap-1.5 border-t border-line pt-1.5 text-[11px]">
                      <Activity
                        className={`h-3.5 w-3.5 ${
                          item.last_test_status === 'success' ? 'text-emerald-600' : 'text-red-500'
                        }`}
                      />
                      <span className="text-muted">
                        {item.last_test_message}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Controls */}
              {isReadOnlyEnv ? (
                <div className="flex items-center gap-2 border-t border-line pt-3 text-xs font-semibold text-muted">
                  <ShieldCheck className="h-4 w-4 text-accent-text" />
                  Managed exclusively via environment variable (read-only)
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  <button
                    type="button"
                    disabled={!encryptionReady}
                    onClick={() => {
                      if (!reauthUnlocked) {
                        setReauthOpen(true);
                        return;
                      }
                      setApiKeyInput('');
                      setExpiresAt(item.expires_at || '');
                      setNoteInput(item.note || '');
                      setEditTarget(item);
                    }}
                    className="studio-btn inline-flex items-center gap-1 bg-accent px-3 py-1.5 text-xs font-bold text-white hover:brightness-90 disabled:opacity-50"
                  >
                    {item.config_source === 'database' ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5" /> Rotate Key
                      </>
                    ) : (
                      <>
                        <KeyRound className="h-3.5 w-3.5" /> Add Encrypted Key
                      </>
                    )}
                  </button>

                  {item.supports_connection_test && item.config_source !== 'unconfigured' && item.enabled && (
                    <button
                      type="button"
                      disabled={busyId === item.provider_id}
                      onClick={async () => {
                        setBusyId(item.provider_id);
                        setError('');
                        setStatus('');
                        try {
                          const res = await api<{ ok: boolean; message: string }>(
                            `admin/integrations/${item.provider_id}/test`,
                            'POST'
                          );
                          setStatus(`${item.name}: ${res.message}`);
                          await refetch();
                          await refetchAudits();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Test failed');
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="studio-btn inline-flex items-center gap-1 border border-line bg-bg px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent-text"
                    >
                      <Activity className="h-3.5 w-3.5 text-accent-text" />
                      {busyId === item.provider_id ? 'Testing...' : 'Test Connection'}
                    </button>
                  )}

                  {item.config_source === 'database' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (!confirm(`${item.enabled ? 'Disable' : 'Enable'} integration "${item.name}"?`)) return;
                          runSensitiveAction(async () => {
                            await api(`admin/integrations/${item.provider_id}/status`, 'PATCH', {
                              enabled: !item.enabled,
                            });
                            setStatus(`${item.name} ${item.enabled ? 'disabled' : 'enabled'}.`);
                          });
                        }}
                        className="studio-btn border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent-text"
                      >
                        {item.enabled ? 'Disable' : 'Enable'}
                      </button>

                      {item.has_previous_version && (
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              !confirm(
                                `Roll back ${item.name} to previous key (${item.previous_masked_key})?`
                              )
                            )
                              return;
                            runSensitiveAction(async () => {
                              await api(`admin/integrations/${item.provider_id}/rollback`, 'POST');
                              setStatus(`Rolled back ${item.name} to previous credential.`);
                            });
                          }}
                          className="studio-btn inline-flex items-center gap-1 border border-line bg-bg px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent-text"
                        >
                          <RotateCcw className="h-3 w-3" /> Rollback
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (
                            !confirm(
                              `Delete database-managed API key for ${item.name}? If configured in environment, it will revert to env.`
                            )
                          )
                            return;
                          runSensitiveAction(async () => {
                            await api(`admin/integrations/${item.provider_id}`, 'DELETE');
                            setStatus(`Deleted database credential for ${item.name}.`);
                          });
                        }}
                        className="studio-btn ml-auto border border-red-500/35 px-2.5 py-1.5 text-xs font-bold text-red-600 hover:bg-red-500/10"
                        aria-label={`Delete ${item.name} database key`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
      )}

      {/* Transactional Email Quick Test Box (visible on Email & Vault tabs) */}
      <div className="studio-card border border-line bg-surface p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-ink">Transactional Email Delivery &amp; OTP Gateway</h3>
            <p className="text-xs text-muted">
              Used by Student Signup OTP, Email Verification, Recovery Links, and Account Approval Notices.
            </p>
          </div>
          <Badge variant={emailStatus?.configured ? 'success' : 'outline'}>
            {emailStatus?.configured
              ? `${emailStatus.provider} (${emailStatus.source || 'env'})`
              : 'Unconfigured'}
          </Badge>
        </div>
        <div className="text-xs text-muted">
          Sender Address: <strong className="font-mono text-ink">{emailStatus?.from_address || 'EMAIL_FROM / SMTP_FROM unset'}</strong>
          {emailStatus?.error ? (
            <span className="mt-1 block font-medium text-red-600">{emailStatus.error}</span>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="email"
            value={testEmailTo}
            onChange={(e) => setTestEmailTo(e.target.value)}
            placeholder="Authorized admin test recipient email"
            className="min-w-0 flex-1 text-xs"
          />
          <button
            type="button"
            disabled={emailTesting || !testEmailTo.trim()}
            onClick={async () => {
              setError('');
              setStatus('');
              setEmailTesting(true);
              try {
                const res = await api<{ message: string; provider: string; from_address: string }>(
                  'admin/integrations/email/test',
                  'POST',
                  { recipient: testEmailTo.trim() }
                );
                setStatus(`${res.message} (${res.provider} from ${res.from_address})`);
                await Promise.all([refetchEmailStatus(), refetchAudits()]);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Test email failed');
              } finally {
                setEmailTesting(false);
              }
            }}
            className="studio-btn bg-accent px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
          >
            {emailTesting ? 'Sending Test...' : 'Send Test Email'}
          </button>
        </div>
      </div>

      {/* Integration Audit Trail */}
      <div className="studio-card border border-line bg-surface p-5 shadow-xs">
        <div className="mb-3 flex items-center gap-2">
          <History className="h-4 w-4 text-accent-text" />
          <h3 className="text-base font-bold text-ink">Credential Lifecycle &amp; Integration Audit History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line font-mono uppercase text-muted">
                <th className="py-2 pr-4">Admin</th>
                <th className="py-2 pr-4">Action</th>
                <th className="py-2 pr-4">Provider</th>
                <th className="py-2 pr-4">Sanitized Summary</th>
                <th className="py-2">Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {audits.map((log, i) => (
                <tr key={i} className="border-b border-line/60 last:border-b-0">
                  <td className="py-2 pr-4 font-semibold text-ink">{log.actor}</td>
                  <td className="py-2 pr-4 font-mono text-accent-text">{log.action}</td>
                  <td className="py-2 pr-4 font-bold text-ink">{log.target}</td>
                  <td className="py-2 pr-4 font-mono text-muted">{log.details || '—'}</td>
                  <td className="py-2 font-mono text-muted">
                    {log.created_at ? log.created_at.slice(0, 19).replace('T', ' ') : '—'}
                  </td>
                </tr>
              ))}
              {!audits.length && (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-muted">
                    No integration key operations recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Re-Authentication Modal */}
      <ModalDialog
        open={reauthOpen}
        title="Confirm Administrator Credentials"
        onClose={() => setReauthOpen(false)}
        maxWidth="max-w-md"
      >
        <p className="mb-3 text-xs leading-relaxed text-muted">
          Modifying security policies, email settings, or encrypted API keys requires recent password (and authenticator TOTP when MFA is enabled) confirmation.
        </p>
        <form onSubmit={handleReauth} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Administrator Password
            <input
              required
              type="password"
              autoComplete="current-password"
              value={reauthPassword}
              onChange={(e) => setReauthPassword(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Authenticator Code (required if MFA enabled)
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={12}
              placeholder="6-digit TOTP or recovery code"
              value={reauthTotp}
              onChange={(e) => setReauthTotp(e.target.value)}
              className="font-mono"
            />
          </label>
          <button className="studio-btn bg-accent px-4 py-2.5 text-xs font-bold text-white">
            Verify &amp; Unlock for 10 Minutes
          </button>
        </form>
      </ModalDialog>

      {/* Add / Rotate Credential Modal */}
      <ModalDialog
        open={Boolean(editTarget)}
        title={editTarget ? `Manage API Key · ${editTarget.name}` : 'Manage API Key'}
        onClose={() => {
          setApiKeyInput('');
          setEditTarget(null);
        }}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveOrRotate} className="flex flex-col gap-3">
          <p className="text-xs text-muted">
            The credential will be encrypted immediately using AES-256-GCM before storage. Existing credentials are archived cleanly for instant rollback.
          </p>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            New API Key / Token (min 8 chars)
            <input
              required
              type="password"
              minLength={8}
              autoComplete="off"
              placeholder="Paste integration secret..."
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
            />
          </label>
          {editTarget?.supports_expiration && (
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Expiration Date (optional)
              <input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            </label>
          )}
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Internal Audit Note (optional)
            <input
              maxLength={300}
              placeholder="e.g. Rotated quarterly Q2 token"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
            />
          </label>
          <div className="mt-2 flex gap-2">
            <button
              type="submit"
              disabled={busyId !== null}
              className="studio-btn bg-accent px-4 py-2 text-xs font-bold text-white"
            >
              Encrypt &amp; Save
            </button>
            <button
              type="button"
              onClick={() => {
                setApiKeyInput('');
                setEditTarget(null);
              }}
              className="studio-btn border border-line bg-bg px-4 py-2 text-xs font-semibold text-ink"
            >
              Cancel
            </button>
          </div>
        </form>
      </ModalDialog>
    </section>
  );
}
