import React from 'react';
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
import { Badge, SkeletonGrid } from '../../components/ui/UiPrimitives';

const PIE_COLORS = ['#2563EB', '#047857', '#4F46E5', '#9F1239'];

export function AdminOverview({ user }: { user: User }) {
  const { data: overview, isLoading } = useQuery<AnalyticsOverview>({
    queryKey: ['analytics-overview'],
    queryFn: () => api<AnalyticsOverview>('analytics/overview'),
  });

  const { data: auditLogs = [] } = useQuery<AuditLogItem[]>({
    queryKey: ['audit-logs'],
    queryFn: () => api<AuditLogItem[]>('admin/audit-logs?limit=20'),
    enabled: user.role === 'admin',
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
    { label: 'Published CMS Pages', val: `${c.content_published}/${c.content_total}`, icon: FileCheck2 },
    { label: 'Active Accounts', val: c.users, icon: Users },
    { label: 'Subjects & Attendance', val: `${c.subjects} / ${c.attendance_entries}`, icon: BookMarked },
    { label: 'Open Enquiries', val: c.open_enquiries, icon: MailQuestion },
  ];

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-accent-text">
            REAL-TIME MONGODB TELEMETRY
          </span>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Department analytics overview
          </h2>
        </div>
        {user.role === 'admin' && (
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="studio-btn inline-flex items-center gap-2 border border-line bg-surface px-4 py-2 text-xs font-bold text-ink shadow-xs transition hover:border-accent-text hover:text-accent-text"
          >
            <Download className="h-4 w-4 text-accent-text" />
            Export Non-Secret Backup JSON
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((item) => (
          <div
            key={item.label}
            className="studio-card flex items-center justify-between border border-line border-l-4 border-l-accent bg-surface p-5 shadow-xs"
          >
            <div>
              <span className="text-xs font-semibold text-muted">{item.label}</span>
              <div className="mt-1 text-2xl font-extrabold text-ink">{item.val}</div>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-accent/12 text-accent-text">
              <item.icon className="h-5 w-5" />
            </div>
          </div>
        ))}
      </div>

      {/* Recharts Visualizations */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="studio-card border border-line bg-surface p-5 shadow-xs">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-ink">CMS Entries by Department Section</h3>
              <p className="text-xs text-muted">Published vs total entries persisted in MongoDB</p>
            </div>
            <Activity className="h-4 w-4 text-accent-text" />
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={overview.content_by_category.slice(0, 10)}
                margin={{ top: 8, right: 12, left: -16, bottom: 20 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                <XAxis
                  dataKey="category"
                  tick={{ fontSize: 11, fill: 'var(--muted)' }}
                  angle={-25}
                  textAnchor="end"
                  height={50}
                />
                <YAxis tick={{ fontSize: 11, fill: 'var(--muted)' }} allowDecimals={false} />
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

        <div className="studio-card border border-line bg-surface p-5 shadow-xs">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-ink">User Accounts by Role</h3>
              <p className="text-xs text-muted">Role distribution in users collection</p>
            </div>
            <Database className="h-4 w-4 text-accent-text" />
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={overview.users_by_role}
                  dataKey="count"
                  nameKey="role"
                  innerRadius={45}
                  outerRadius={80}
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
          <div className="mt-2 flex flex-wrap justify-center gap-2">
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

      {/* Audit Trail */}
      {user.role === 'admin' && (
        <div className="studio-card border border-line bg-surface p-5 shadow-xs">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-accent-text" />
              <h3 className="text-base font-bold text-ink">Recent Security &amp; System Audit Trail</h3>
            </div>
            <Badge>{auditLogs.length} events</Badge>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line font-mono uppercase text-muted">
                  <th className="py-2 pr-4">Actor</th>
                  <th className="py-2 pr-4">Action</th>
                  <th className="py-2 pr-4">Target</th>
                  <th className="py-2 pr-4">Details</th>
                  <th className="py-2">Timestamp (UTC)</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((log, i) => (
                  <tr key={i} className="border-b border-line/60 last:border-b-0">
                    <td className="py-2.5 pr-4 font-semibold text-ink">
                      {log.actor} <span className="text-muted">({log.role})</span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-accent-text">{log.action}</td>
                    <td className="py-2.5 pr-4 text-ink">{log.target}</td>
                    <td className="py-2.5 pr-4 text-muted">{log.details || '—'}</td>
                    <td className="py-2.5 font-mono text-muted">
                      {log.created_at ? log.created_at.slice(0, 19).replace('T', ' ') : '—'}
                    </td>
                  </tr>
                ))}
                {!auditLogs.length && (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-muted">
                      No audit events recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
