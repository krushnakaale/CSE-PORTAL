import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  BookMarked,
  Database,
  Download,
  FileCheck2,
  MailQuestion,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { api } from '../../services/api';
import { AnalyticsOverview, AuditLogItem, User } from '../../types';
import { Badge, CompactTabs, PaginationBar, SkeletonGrid } from '../../components/ui/UiPrimitives';

const PIE_COLORS = ['#2563EB', '#047857', '#4F46E5', '#9F1239'];

export function AdminOverview({ user }: { user: User }) {
  const [viewTab, setViewTab] = useState<'charts' | 'audit'>('charts');
  const [auditPage, setAuditPage] = useState(1);

  const { data: overview, isLoading } = useQuery<AnalyticsOverview>({
    queryKey: ['analytics-overview'],
    queryFn: () => api<AnalyticsOverview>('analytics/overview'),
  });

  const { data: auditLogs = [] } = useQuery<AuditLogItem[]>({
    queryKey: ['audit-logs'],
    queryFn: () => api<AuditLogItem[]>('admin/audit-logs?limit=25'),
    enabled: user.role === 'admin' && viewTab === 'audit',
  });

  const handleDownloadBackup = async () => {
    const data = await api('admin/backup/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cse-portal-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading || !overview) {
    return <SkeletonGrid count={4} />;
  }

  const c = overview.counts;
  const kpis = [
    { label: 'Published CMS', val: `${c.content_published}/${c.content_total}`, icon: FileCheck2 },
    { label: 'Active Users', val: c.users, icon: Users },
    { label: 'Subjects / Logs', val: `${c.subjects}/${c.attendance_entries}`, icon: BookMarked },
    { label: 'Open Enquiries', val: c.open_enquiries, icon: MailQuestion },
  ];

  const auditPageSize = 5;
  const safeAuditPage = Math.min(auditPage, Math.max(1, Math.ceil(auditLogs.length / auditPageSize)));
  const pagedAudits = auditLogs.slice((safeAuditPage - 1) * auditPageSize, safeAuditPage * auditPageSize);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-accent-text">
            REAL-TIME MONGODB TELEMETRY
          </span>
          <h2 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
            Department analytics overview
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {user.role === 'admin' && (
            <CompactTabs
              ariaLabel="Overview sections"
              active={viewTab}
              onChange={setViewTab}
              tabs={[
                { id: 'charts', label: 'Analytics Charts', icon: Activity },
                { id: 'audit', label: 'Audit Trail', icon: ShieldAlert },
              ]}
            />
          )}
          {user.role === 'admin' && (
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="studio-btn inline-flex min-h-[40px] items-center gap-1.5 border border-line bg-surface px-3 py-1.5 text-xs font-bold text-ink shadow-xs transition hover:border-accent-text"
            >
              <Download className="h-3.5 w-3.5 text-accent-text" />
              Export Backup
            </button>
          )}
        </div>
      </div>

      {/* Compact 2x2 / 4-col KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3.5">
        {kpis.map((item) => (
          <div
            key={item.label}
            className="studio-card flex items-center justify-between border border-line border-l-4 border-l-accent bg-surface p-3 shadow-xs sm:p-4"
          >
            <div className="min-w-0">
              <span className="block truncate text-[11px] font-semibold text-muted">{item.label}</span>
              <div className="mt-0.5 text-lg font-extrabold text-ink sm:text-2xl">{item.val}</div>
            </div>
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent/12 text-accent-text sm:h-9 sm:w-9">
              <item.icon className="h-4 w-4" />
            </div>
          </div>
        ))}
      </div>

      {/* Recharts Visualizations */}
      {viewTab === 'charts' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.5fr_1fr]">
          <div className="studio-card border border-line bg-surface p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-ink sm:text-base">CMS Entries by Section</h3>
                <p className="text-xs text-muted">Published vs total persisted items</p>
              </div>
              <Activity className="h-4 w-4 text-accent-text" />
            </div>
            <div className="h-56 w-full sm:h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={overview.content_by_category.slice(0, 10)}
                  margin={{ top: 8, right: 12, left: -16, bottom: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                  <XAxis
                    dataKey="category"
                    tick={{ fontSize: 10, fill: 'var(--muted)' }}
                    angle={-25}
                    textAnchor="end"
                    height={46}
                  />
                  <YAxis tick={{ fontSize: 10, fill: 'var(--muted)' }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--surface)',
                      borderColor: 'var(--line)',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="published" name="Published" fill="var(--accent)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="total" name="Total" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="studio-card border border-line bg-surface p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-ink sm:text-base">User Accounts by Role</h3>
                <p className="text-xs text-muted">Role distribution in users collection</p>
              </div>
              <Database className="h-4 w-4 text-accent-text" />
            </div>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={overview.users_by_role}
                    dataKey="count"
                    nameKey="role"
                    innerRadius={40}
                    outerRadius={72}
                    paddingAngle={4}
                  >
                    {overview.users_by_role.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              {overview.users_by_role.map((r, i) => (
                <span key={r.role} className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }}
                  />
                  {r.role.toUpperCase()} ({r.count})
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Paginated Audit Trail */}
      {viewTab === 'audit' && user.role === 'admin' && (
        <div className="studio-card flex flex-col gap-3 border border-line bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-accent-text" />
              <h3 className="text-sm font-bold text-ink sm:text-base">Recent Security &amp; System Audit Trail</h3>
            </div>
            <Badge>{auditLogs.length} events</Badge>
          </div>
          <PaginationBar page={safeAuditPage} totalItems={auditLogs.length} pageSize={auditPageSize} onPageChange={setAuditPage} />
          <div className="divide-y divide-line text-xs">
            {pagedAudits.map((log, i) => (
              <div key={i} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <span className="font-mono font-bold text-accent-text">{log.action}</span>{' '}
                  <span className="font-semibold text-ink">{log.actor} ({log.role})</span> →{' '}
                  <span className="text-ink">{log.target}</span>
                  {log.details && <p className="truncate text-[11px] text-muted">{log.details}</p>}
                </div>
                <span className="font-mono text-[10px] text-muted">
                  {log.created_at ? log.created_at.slice(0, 19).replace('T', ' ') : '—'}
                </span>
              </div>
            ))}
            {!auditLogs.length && <p className="py-4 text-center text-muted">No audit events recorded yet.</p>}
          </div>
        </div>
      )}
    </section>
  );
}

