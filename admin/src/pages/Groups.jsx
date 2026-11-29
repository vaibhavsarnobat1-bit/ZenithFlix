import { useCallback, useEffect, useState } from 'react';
import { Archive, Check, Eye, EyeOff, Search, Trash2, X } from 'lucide-react';
import { adminApi, hasPerm, PUBLIC_WEB_ORIGIN } from '../lib/api';
import { ConfirmModal, EmptyState, ErrorBanner, LoadingRows, StatusBadge, SuccessBanner, fmtDate } from '../components/ui';

export default function Groups({ admin, socketTick }) {
  const [groups, setGroups] = useState([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [selected, setSelected] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [busy, setBusy] = useState(false);

  const canModerate = hasPerm(admin, 'groups:moderate');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.groups({ q: q || undefined, status: statusFilter || undefined });
      setGroups(res.groups || []);
      setTotal(res.total || 0);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load groups');
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load, socketTick]);

  const openDetails = async (g) => {
    try {
      const res = await adminApi.groupDetails(g.id);
      setSelected(res.group);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load group details');
    }
  };

  const applyStatus = async (reason) => {
    if (!confirmState) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const { group, nextStatus } = confirmState;
      const res = await adminApi.setGroupStatus(group.id, nextStatus, reason);
      setGroups((prev) => prev.map((g) => (g.id === group.id ? res.group : g)));
      if (selected?.id === group.id) setSelected((s) => ({ ...s, ...res.group }));
      setSuccess(`Group "${group.name}" updated to ${res.group.status}. Public site notified.`);
      setConfirmState(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update group');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-white">Watch Party Groups</h2>
        <p className="text-xs text-textMuted">{total} group{total === 1 ? '' : 's'} recorded in database</p>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-textMuted" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search room name, room ID, host, or title…"
            className="w-full rounded-xl border border-white/10 bg-surface py-2 pl-10 pr-3 text-sm text-white outline-none focus:border-primary/60"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-white/10 bg-surface px-3 py-2 text-sm text-white outline-none"
        >
          <option value="">All Statuses</option>
          <option value="APPROVED">Approved</option>
          <option value="HIDDEN">Hidden</option>
          <option value="ARCHIVED">Archived</option>
          <option value="REMOVED">Removed</option>
        </select>
      </div>

      <ErrorBanner message={error} onRetry={load} />
      <SuccessBanner message={success} onClose={() => setSuccess('')} />

      {loading ? (
        <LoadingRows />
      ) : groups.length === 0 ? (
        <EmptyState title="No watch groups found" description="Groups created on the public site will appear here." />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-textMuted">
              <tr>
                <th className="px-4 py-3">Group</th>
                <th className="px-4 py-3">Host / Content</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {groups.map((g) => (
                <tr key={g.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-white">{g.name}</p>
                    <p className="font-mono text-xs text-textMuted">Room: {g.roomId}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-xs text-white">{g.hostUsername || 'Guest'}</p>
                    <p className="text-xs text-textMuted">{g.title || 'No title selected'}</p>
                  </td>
                  <td className="px-4 py-3"><StatusBadge value={g.status} /></td>
                  <td className="px-4 py-3 text-xs text-textMuted">{fmtDate(g.createdAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <button onClick={() => openDetails(g)} className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-xs font-semibold text-textSub hover:text-white">
                        <Eye className="h-3.5 w-3.5" /> View
                      </button>
                      {canModerate && (
                        <>
                          {g.status !== 'APPROVED' && (
                            <button onClick={() => setConfirmState({ group: g, nextStatus: 'APPROVED' })} className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20">
                              <Check className="h-3.5 w-3.5" /> Approve
                            </button>
                          )}
                          {g.status !== 'HIDDEN' && (
                            <button onClick={() => setConfirmState({ group: g, nextStatus: 'HIDDEN' })} className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-500/20">
                              <EyeOff className="h-3.5 w-3.5" /> Hide
                            </button>
                          )}
                          {g.status !== 'ARCHIVED' && (
                            <button onClick={() => setConfirmState({ group: g, nextStatus: 'ARCHIVED' })} className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-semibold text-textSub hover:text-white">
                              <Archive className="h-3.5 w-3.5" /> Archive
                            </button>
                          )}
                          {g.status !== 'REMOVED' && (
                            <button onClick={() => setConfirmState({ group: g, nextStatus: 'REMOVED' })} className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-xs font-semibold text-red-300 hover:bg-red-500/20">
                              <Trash2 className="h-3.5 w-3.5" /> Remove
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-surfaceHigh p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Group Details</h3>
              <button onClick={() => setSelected(null)} className="text-textMuted hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div><dt className="text-textMuted">Name</dt><dd className="mt-0.5 font-semibold text-white">{selected.name}</dd></div>
              <div><dt className="text-textMuted">Room ID</dt><dd className="mt-0.5 font-mono text-white">{selected.roomId}</dd></div>
              <div><dt className="text-textMuted">Host</dt><dd className="mt-0.5 text-white">{selected.hostUsername || 'Guest'}</dd></div>
              <div><dt className="text-textMuted">Status</dt><dd className="mt-1"><StatusBadge value={selected.status} /></dd></div>
              <div><dt className="text-textMuted">Title</dt><dd className="mt-0.5 text-white">{selected.title || '—'}</dd></div>
              <div><dt className="text-textMuted">Provider</dt><dd className="mt-0.5 text-white">{selected.provider || '—'}</dd></div>
              <div><dt className="text-textMuted">Reports</dt><dd className="mt-0.5 text-white">{selected.reportsCount ?? 0}</dd></div>
              <div><dt className="text-textMuted">Public Link</dt><dd className="mt-0.5"><a href={`${PUBLIC_WEB_ORIGIN}/room/${selected.roomId}`} target="_blank" rel="noreferrer" className="text-primary hover:underline">Open room</a></dd></div>
              {selected.moderationReason && (
                <div className="col-span-2 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3">
                  <dt className="text-amber-300">Moderation Reason</dt>
                  <dd className="mt-0.5 text-white">{selected.moderationReason}</dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmState)}
        title={`Set "${confirmState?.group?.name}" to ${confirmState?.nextStatus}?`}
        description="This change is saved to the shared database and reflected on the public website immediately."
        confirmLabel={`Confirm ${confirmState?.nextStatus || ''}`}
        tone={confirmState?.nextStatus === 'APPROVED' ? 'primary' : 'danger'}
        requireReason={confirmState?.nextStatus !== 'APPROVED'}
        busy={busy}
        onCancel={() => setConfirmState(null)}
        onConfirm={applyStatus}
      />
    </div>
  );
}
