import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { adminApi } from '../lib/api';
import { EmptyState, ErrorBanner, LoadingRows, StatusBadge, fmtDate } from '../components/ui';

export default function AuditLogs({ socketTick }) {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [action, setAction] = useState('');
  const [targetType, setTargetType] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.auditLogs({ action: action || undefined, targetType: targetType || undefined });
      setLogs(res.logs || []);
      setTotal(res.total || 0);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  }, [action, targetType]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load, socketTick]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Audit Logs</h2>
          <p className="text-xs text-textMuted">{total} recorded event{total === 1 ? '' : 's'}</p>
        </div>
        <button onClick={load} className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-surface px-3.5 py-2 text-xs font-semibold text-textSub hover:text-white">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-textMuted" />
          <input
            value={action}
            onChange={(e) => setAction(e.target.value)}
            placeholder="Filter by action (e.g. GROUP_HIDDEN, USER_SUSPENDED)…"
            className="w-full rounded-xl border border-white/10 bg-surface py-2 pl-10 pr-3 text-sm text-white outline-none focus:border-primary/60"
          />
        </div>
        <select
          value={targetType}
          onChange={(e) => setTargetType(e.target.value)}
          className="rounded-xl border border-white/10 bg-surface px-3 py-2 text-sm text-white outline-none"
        >
          <option value="">All Targets</option>
          <option value="AUTH">Auth</option>
          <option value="USER">User</option>
          <option value="GROUP">Group</option>
          <option value="REPORT">Report</option>
          <option value="SYSTEM">System</option>
        </select>
      </div>

      <ErrorBanner message={error} onRetry={load} />

      {loading ? (
        <LoadingRows />
      ) : logs.length === 0 ? (
        <EmptyState title="No audit logs found" description="Every admin login, moderation action, and setting change is recorded here." />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-textMuted">
              <tr>
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Admin</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Changes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-white/[0.02]">
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-textMuted">{fmtDate(log.createdAt)}</td>
                  <td className="px-4 py-3">
                    <p className="text-xs font-semibold text-white">{log.adminEmail}</p>
                    <div className="mt-0.5"><StatusBadge value={log.adminRole} /></div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-white">{log.action}</td>
                  <td className="px-4 py-3 text-xs text-textSub">
                    {log.targetType} {log.targetId ? `· ${log.targetId}` : ''}
                  </td>
                  <td className="max-w-xs truncate px-4 py-3 font-mono text-[11px] text-textMuted" title={log.changes || ''}>
                    {log.changes || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
