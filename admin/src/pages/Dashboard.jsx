import { useCallback, useEffect, useState } from 'react';
import { Users, Tv, Flag, Activity, RefreshCw } from 'lucide-react';
import { adminApi } from '../lib/api';
import { EmptyState, ErrorBanner, LoadingRows, StatusBadge, fmtDate } from '../components/ui';

function StatCard({ icon: Icon, label, value, sub, accent }) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-surface p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-textMuted">{label}</span>
        <div className={`grid h-9 w-9 place-items-center rounded-xl ${accent}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="mt-3 text-3xl font-bold text-white">{value}</p>
      <p className="mt-1 text-xs text-textMuted">{sub}</p>
    </div>
  );
}

export default function Dashboard({ socketTick }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.dashboard();
      setData(res);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load dashboard metrics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, socketTick]);

  const c = data?.counts;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Dashboard Overview</h2>
          <p className="text-xs text-textMuted">Live counts and recent activity from the shared database</p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-surface px-3.5 py-2 text-xs font-semibold text-textSub hover:text-white disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <ErrorBanner message={error} onRetry={load} />

      {loading && !data ? (
        <LoadingRows count={4} />
      ) : c ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              icon={Users}
              label="Total Users"
              value={c.users.total}
              sub={`${c.users.active} active · ${c.users.suspended} suspended`}
              accent="bg-sky-500/15 text-sky-400"
            />
            <StatCard
              icon={Tv}
              label="Watch Groups"
              value={c.groups.total}
              sub={`${c.groups.approved} approved · ${c.groups.hidden + c.groups.archived + c.groups.removed} moderated`}
              accent="bg-emerald-500/15 text-emerald-400"
            />
            <StatCard
              icon={Flag}
              label="Reports"
              value={c.reports.total}
              sub={`${c.reports.open} open · ${c.reports.inReview} in review · ${c.reports.resolved} resolved`}
              accent="bg-amber-500/15 text-amber-400"
            />
            <StatCard
              icon={Activity}
              label="Staff Accounts"
              value={c.users.admins}
              sub="Super Admin, Moderator & Support"
              accent="bg-primary/15 text-primary"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-white/[0.08] bg-surface p-5">
              <h3 className="text-sm font-bold text-white">Recent Moderation & Admin Activity</h3>
              <div className="mt-4 space-y-2.5">
                {data.recentActivity.auditLogs.length === 0 ? (
                  <EmptyState title="No audit activity yet" description="Admin actions will appear here automatically." />
                ) : (
                  data.recentActivity.auditLogs.map((log) => (
                    <div key={log.id} className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.05] bg-surfaceHigh px-3.5 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-white">{log.action}</p>
                        <p className="truncate text-[11px] text-textMuted">
                          {log.adminEmail} ({log.adminRole}) · {log.targetType} {log.targetId || ''}
                        </p>
                      </div>
                      <span className="shrink-0 text-[11px] text-textMuted">{fmtDate(log.createdAt)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-surface p-5">
              <h3 className="text-sm font-bold text-white">Recent Reports</h3>
              <div className="mt-4 space-y-2.5">
                {data.recentActivity.reports.length === 0 ? (
                  <EmptyState title="No reports submitted" description="Reports filed from the public site will appear here." />
                ) : (
                  data.recentActivity.reports.map((rep) => (
                    <div key={rep.id} className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.05] bg-surfaceHigh px-3.5 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-white">
                          {rep.targetType}: {rep.targetId}
                        </p>
                        <p className="truncate text-[11px] text-textMuted">{rep.reason}</p>
                      </div>
                      <StatusBadge value={rep.status} />
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
