import { useCallback, useEffect, useState } from 'react';
import { Eye, Search, Shield, UserCheck, UserX, X } from 'lucide-react';
import { adminApi, hasPerm } from '../lib/api';
import { ConfirmModal, EmptyState, ErrorBanner, LoadingRows, StatusBadge, SuccessBanner, fmtDate } from '../components/ui';

export default function Users({ admin, socketTick }) {
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [selected, setSelected] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [busy, setBusy] = useState(false);

  const canSuspend = hasPerm(admin, 'users:suspend');
  const canChangeRole = hasPerm(admin, 'users:role');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.users({ q: q || undefined, status: statusFilter || undefined, role: roleFilter || undefined });
      setUsers(res.users || []);
      setTotal(res.total || 0);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter, roleFilter]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load, socketTick]);

  const openDetails = async (u) => {
    try {
      const res = await adminApi.userDetails(u.id);
      setSelected(res.user);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load user details');
    }
  };

  const handleStatusConfirm = async (reason) => {
    if (!confirmState) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const { user, nextStatus } = confirmState;
      const res = await adminApi.setUserStatus(user.id, nextStatus, reason);
      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, ...res.user } : u)));
      if (selected?.id === user.id) setSelected((s) => ({ ...s, ...res.user }));
      setSuccess(`User ${user.username} is now ${res.user.status}.`);
      setConfirmState(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (userId, nextRole) => {
    setError('');
    setSuccess('');
    try {
      const res = await adminApi.setUserRole(userId, nextRole);
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, ...res.user } : u)));
      if (selected?.id === userId) setSelected((s) => ({ ...s, ...res.user }));
      setSuccess(`Updated role to ${res.user.role}.`);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update role');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">User Management</h2>
          <p className="text-xs text-textMuted">{total} registered account{total === 1 ? '' : 's'}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-textMuted" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search username, email, or ID…"
            className="w-full rounded-xl border border-white/10 bg-surface py-2 pl-10 pr-3 text-sm text-white outline-none focus:border-primary/60"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-white/10 bg-surface px-3 py-2 text-sm text-white outline-none"
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-xl border border-white/10 bg-surface px-3 py-2 text-sm text-white outline-none"
        >
          <option value="">All Roles</option>
          <option value="USER">User</option>
          <option value="SUPPORT">Support</option>
          <option value="MODERATOR">Moderator</option>
          <option value="SUPER_ADMIN">Super Admin</option>
        </select>
      </div>

      <ErrorBanner message={error} onRetry={load} />
      <SuccessBanner message={success} onClose={() => setSuccess('')} />

      {loading ? (
        <LoadingRows />
      ) : users.length === 0 ? (
        <EmptyState title="No matching users" description="Adjust your search or filters to see accounts." />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-textMuted">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-white">{u.username}</p>
                    <p className="text-xs text-textMuted">{u.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    {canChangeRole && u.id !== admin.id ? (
                      <select
                        value={u.role}
                        onChange={(e) => handleRoleChange(u.id, e.target.value)}
                        className="rounded-lg border border-white/10 bg-surfaceHigh px-2 py-1 text-xs text-white outline-none"
                      >
                        <option value="USER">USER</option>
                        <option value="SUPPORT">SUPPORT</option>
                        <option value="MODERATOR">MODERATOR</option>
                        <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                      </select>
                    ) : (
                      <StatusBadge value={u.role} />
                    )}
                  </td>
                  <td className="px-4 py-3"><StatusBadge value={u.status} /></td>
                  <td className="px-4 py-3 text-xs text-textMuted">{fmtDate(u.createdAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => openDetails(u)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-xs font-semibold text-textSub hover:text-white"
                      >
                        <Eye className="h-3.5 w-3.5" /> View
                      </button>
                      {canSuspend && u.id !== admin.id && (
                        u.status === 'ACTIVE' ? (
                          <button
                            onClick={() => setConfirmState({ user: u, nextStatus: 'SUSPENDED' })}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-xs font-semibold text-red-300 hover:bg-red-500/20"
                          >
                            <UserX className="h-3.5 w-3.5" /> Suspend
                          </button>
                        ) : (
                          <button
                            onClick={() => setConfirmState({ user: u, nextStatus: 'ACTIVE' })}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                          >
                            <UserCheck className="h-3.5 w-3.5" /> Restore
                          </button>
                        )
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
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-primary" />
                <h3 className="text-base font-bold text-white">Account Details</h3>
              </div>
              <button onClick={() => setSelected(null)} className="text-textMuted hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div><dt className="text-textMuted">Username</dt><dd className="mt-0.5 font-semibold text-white">{selected.username}</dd></div>
              <div><dt className="text-textMuted">Email</dt><dd className="mt-0.5 font-semibold text-white">{selected.email}</dd></div>
              <div><dt className="text-textMuted">Role</dt><dd className="mt-1"><StatusBadge value={selected.role} /></dd></div>
              <div><dt className="text-textMuted">Status</dt><dd className="mt-1"><StatusBadge value={selected.status} /></dd></div>
              <div><dt className="text-textMuted">Groups Created</dt><dd className="mt-0.5 font-semibold text-white">{selected.groupsCount ?? 0}</dd></div>
              <div><dt className="text-textMuted">Reports Against</dt><dd className="mt-0.5 font-semibold text-white">{selected.reportsAgainst ?? 0}</dd></div>
              <div className="col-span-2"><dt className="text-textMuted">User ID</dt><dd className="mt-0.5 font-mono text-[11px] text-textSub">{selected.id}</dd></div>
              {selected.suspendedReason && (
                <div className="col-span-2 rounded-xl border border-red-500/20 bg-red-500/10 p-3">
                  <dt className="text-red-300">Suspension Reason</dt>
                  <dd className="mt-0.5 text-white">{selected.suspendedReason}</dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.nextStatus === 'SUSPENDED' ? `Suspend ${confirmState?.user?.username}?` : `Restore ${confirmState?.user?.username}?`}
        description={
          confirmState?.nextStatus === 'SUSPENDED'
            ? 'This immediately blocks the user from signing in to ZenithFlix.'
            : 'This restores full account access for the user.'
        }
        confirmLabel={confirmState?.nextStatus === 'SUSPENDED' ? 'Suspend Account' : 'Restore Account'}
        tone={confirmState?.nextStatus === 'SUSPENDED' ? 'danger' : 'primary'}
        requireReason={confirmState?.nextStatus === 'SUSPENDED'}
        busy={busy}
        onCancel={() => setConfirmState(null)}
        onConfirm={handleStatusConfirm}
      />
    </div>
  );
}
