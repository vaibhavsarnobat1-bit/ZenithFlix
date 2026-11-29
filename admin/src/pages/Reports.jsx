import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Search, Trash2, X } from 'lucide-react';
import { adminApi, hasPerm } from '../lib/api';
import { EmptyState, ErrorBanner, LoadingRows, StatusBadge, SuccessBanner, fmtDate } from '../components/ui';

export default function Reports({ admin, socketTick }) {
  const [reports, setReports] = useState([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ status: 'RESOLVED', actionTaken: '', resolutionReason: '' });
  const [busy, setBusy] = useState(false);

  const canModerate = hasPerm(admin, 'reports:moderate');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.reports({ q: q || undefined, status: statusFilter || undefined });
      setReports(res.reports || []);
      setTotal(res.total || 0);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load reports');
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load, socketTick]);

  const openEdit = (rep) => {
    setEditing(rep);
    setForm({
      status: rep.status,
      actionTaken: rep.actionTaken || '',
      resolutionReason: rep.resolutionReason || '',
    });
  };

  const submitUpdate = async (e) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await adminApi.updateReport(editing.id, form);
      setReports((prev) => prev.map((r) => (r.id === editing.id ? res.report : r)));
      setSuccess(`Report ${editing.id.slice(0, 8)} updated to ${res.report.status}.`);
      setEditing(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update report');
    } finally {
      setBusy(false);
    }
  };

  // Quick One-Click Fix: Mark as RESOLVED
  const handleQuickFix = async (rep) => {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await adminApi.updateReport(rep.id, {
        status: 'RESOLVED',
        actionTaken: 'Fixed by admin',
        resolutionReason: 'Issue resolved & verified',
      });
      setReports((prev) => prev.map((r) => (r.id === rep.id ? res.report : r)));
      setSuccess(`Report ${rep.id.slice(0, 8)} marked as Fixed & Resolved!`);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to resolve report');
    } finally {
      setBusy(false);
    }
  };

  // One-Click Delete: Remove report permanently
  const handleDelete = async (rep) => {
    if (!window.confirm('Delete this report permanently?')) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await adminApi.deleteReport(rep.id);
      setReports((prev) => prev.filter((r) => r.id !== rep.id));
      setTotal((t) => Math.max(0, t - 1));
      setSuccess(`Report ${rep.id.slice(0, 8)} deleted.`);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete report');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-white">Report Moderation</h2>
        <p className="text-xs text-textMuted">{total} report{total === 1 ? '' : 's'} in queue</p>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-textMuted" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search target ID, reason, or reporter…"
            className="w-full rounded-xl border border-white/10 bg-surface py-2 pl-10 pr-3 text-sm text-white outline-none focus:border-primary/60"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-white/10 bg-surface px-3 py-2 text-sm text-white outline-none"
        >
          <option value="">All Statuses</option>
          <option value="OPEN">Open</option>
          <option value="IN_REVIEW">In Review</option>
          <option value="RESOLVED">Resolved</option>
          <option value="DISMISSED">Dismissed</option>
        </select>
      </div>

      <ErrorBanner message={error} onRetry={load} />
      <SuccessBanner message={success} onClose={() => setSuccess('')} />

      {loading ? (
        <LoadingRows />
      ) : reports.length === 0 ? (
        <EmptyState title="No reports found" description="User-submitted reports will appear here for review." />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-textMuted">
              <tr>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Reason & Details</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Resolution</th>
                <th className="px-4 py-3">Created</th>
                {canModerate && <th className="px-4 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {reports.map((rep) => (
                <tr key={rep.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <p className="text-xs font-bold text-white">{rep.targetType}</p>
                    <p className="font-mono text-xs text-textMuted">{rep.targetId}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-xs font-semibold text-white">{rep.reason}</p>
                    {rep.details && <p className="mt-0.5 max-w-xs truncate text-xs text-textMuted">{rep.details}</p>}
                    <p className="mt-0.5 text-[11px] text-textMuted">By: {rep.reporterName || 'Anonymous'}</p>
                  </td>
                  <td className="px-4 py-3"><StatusBadge value={rep.status} /></td>
                  <td className="px-4 py-3 text-xs text-textSub">
                    {rep.actionTaken || '—'}
                    {rep.resolutionReason && <p className="text-[11px] text-textMuted">{rep.resolutionReason}</p>}
                  </td>
                  <td className="px-4 py-3 text-xs text-textMuted">{fmtDate(rep.createdAt)}</td>
                  {canModerate && (
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {rep.status !== 'RESOLVED' && (
                          <button
                            onClick={() => handleQuickFix(rep)}
                            disabled={busy}
                            title="Mark issue as Fixed"
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Fix
                          </button>
                        )}
                        <button
                          onClick={() => openEdit(rep)}
                          className="rounded-lg border border-primary/40 bg-primary/15 px-2.5 py-1 text-xs font-semibold text-white hover:bg-primary/25"
                        >
                          Review
                        </button>
                        <button
                          onClick={() => handleDelete(rep)}
                          disabled={busy}
                          title="Delete report permanently"
                          className="rounded-lg border border-red-500/30 bg-red-500/10 p-1 text-red-300 hover:bg-red-500/20 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
          <form onSubmit={submitUpdate} className="w-full max-w-md rounded-2xl border border-white/10 bg-surfaceHigh p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Moderate Report</h3>
              <button type="button" onClick={() => setEditing(null)} className="text-textMuted hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <p className="mt-1 text-xs text-textMuted">{editing.targetType}: {editing.targetId}</p>

            <label className="mt-4 block text-xs font-semibold uppercase tracking-wider text-textMuted">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none"
            >
              <option value="OPEN">OPEN</option>
              <option value="IN_REVIEW">IN_REVIEW</option>
              <option value="RESOLVED">RESOLVED</option>
              <option value="DISMISSED">DISMISSED</option>
            </select>

            <label className="mt-3 block text-xs font-semibold uppercase tracking-wider text-textMuted">Action Taken</label>
            <input
              value={form.actionTaken}
              onChange={(e) => setForm((f) => ({ ...f, actionTaken: e.target.value }))}
              placeholder="e.g. Hid group, warned user, no violation"
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none"
            />

            <label className="mt-3 block text-xs font-semibold uppercase tracking-wider text-textMuted">Reason / Notes</label>
            <textarea
              value={form.resolutionReason}
              onChange={(e) => setForm((f) => ({ ...f, resolutionReason: e.target.value }))}
              rows={3}
              placeholder="Document why this decision was made…"
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none"
            />

            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-textSub hover:text-white">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                {busy ? 'Saving…' : 'Save Decision'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
