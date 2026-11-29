import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, Tv, Flag, Activity, RefreshCw, Globe, Wrench, ArrowRight } from 'lucide-react';
import { adminApi } from '../lib/api';
import { EmptyState, ErrorBanner, LoadingRows, StatusBadge, fmtDate } from '../components/ui';

function StatCard({ icon: Icon, label, value, sub, gradient }) {
  return (
    <div className="admin-glass group relative overflow-hidden rounded-3xl border border-white/[0.08] p-5 transition-all hover:border-white/20">
      <div className={`pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full opacity-20 blur-2xl transition-opacity group-hover:opacity-40 ${gradient}`} />
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-textMuted">{label}</span>
        <div className={`grid h-10 w-10 place-items-center rounded-2xl border border-white/10 bg-white/[0.04]`}>
          <Icon className="h-4 w-4 text-white" />
        </div>
      </div>
      <p className="mt-3 text-3xl font-black tracking-tight text-white">{value}</p>
      <p className="mt-1 text-xs text-textMuted">{sub}</p>
    </div>
  );
}

export default function Dashboard({ socketTick }) {
  const [data, setData] = useState(null);
  const [siteState, setSiteState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [res, ss] = await Promise.all([
        adminApi.dashboard(),
        adminApi.siteState().catch(() => null),
      ]);
      setData(res);
      if (ss) setSiteState(ss);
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
  const maint = siteState?.maintenance;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-white">Dashboard Overview</h2>
          <p className="text-xs text-textMuted">Real-time control and analytics from shared database</p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-textSub transition hover:bg-white/[0.08] hover:text-white disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Live Website Status Banner */}
      {siteState && (
        <div
          className={`admin-glass flex flex-wrap items-center justify-between gap-3 rounded-3xl border p-4 ${
            maint?.active
              ? 'border-amber-500/35 bg-amber-500/10'
              : 'border-emerald-500/30 bg-emerald-500/5'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className={`grid h-10 w-10 place-items-center rounded-2xl ${maint?.active ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
              {maint?.active ? <Wrench className="h-5 w-5 animate-pulse" /> : <Globe className="h-5 w-5" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white">
                  Public Website: {maint?.active ? 'UPDATING / STOPPED' : 'LIVE & ONLINE'}
                </span>
                <span className={`h-2 w-2 rounded-full ${maint?.active ? 'animate-ping bg-amber-400' : 'animate-pulse bg-emerald-400'}`} />
              </div>
              <p className="text-xs text-textMuted">
                {maint?.active
                  ? maint.endsAt
                    ? `Scheduled resume: ${new Date(maint.endsAt).toLocaleString()}`
                    : 'Manual maintenance mode active'
                  : `${siteState.disabledServers?.length || 0} streaming server(s) disabled`}
              </p>
            </div>
          </div>
          <Link
            to="/settings"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-white/[0.12]"
          >
            Manage Site & Servers <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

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
              gradient="bg-sky-500"
            />
            <StatCard
              icon={Tv}
              label="Watch Groups"
              value={c.groups.total}
              sub={`${c.groups.approved} approved · ${c.groups.hidden + c.groups.archived + c.groups.removed} moderated`}
              gradient="bg-emerald-500"
            />
            <StatCard
              icon={Flag}
              label="Reports"
              value={c.reports.total}
              sub={`${c.reports.open} open · ${c.reports.inReview} in review · ${c.reports.resolved} resolved`}
              gradient="bg-amber-500"
            />
            <StatCard
              icon={Activity}
              label="Staff Accounts"
              value={c.users.admins}
              sub="Super Admin, Moderator & Support"
              gradient="bg-primary"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="admin-glass rounded-3xl border border-white/[0.08] p-5">
              <h3 className="text-sm font-bold text-white">Recent Moderation & Admin Activity</h3>
              <div className="mt-4 space-y-2.5">
                {data.recentActivity.auditLogs.length === 0 ? (
                  <EmptyState title="No audit activity yet" description="Admin actions will appear here automatically." />
                ) : (
                  data.recentActivity.auditLogs.map((log) => (
                    <div key={log.id} className="flex items-start justify-between gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5">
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

            <div className="admin-glass rounded-3xl border border-white/[0.08] p-5">
              <h3 className="text-sm font-bold text-white">Recent Reports</h3>
              <div className="mt-4 space-y-2.5">
                {data.recentActivity.reports.length === 0 ? (
                  <EmptyState title="No reports submitted" description="Reports filed from the public site will appear here." />
                ) : (
                  data.recentActivity.reports.map((rep) => (
                    <div key={rep.id} className="flex items-start justify-between gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5">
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
