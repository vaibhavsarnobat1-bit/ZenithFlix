import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { adminApi, hasPerm } from '../lib/api';
import { ConfirmModal, ErrorBanner, LoadingRows, SuccessBanner } from '../components/ui';

export default function Settings({ admin }) {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);

  const canManage = hasPerm(admin, 'settings:manage');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.settings();
      setSettings(res.settings);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load system settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canManage) load();
    else setLoading(false);
  }, [canManage, load]);

  const handleClearCache = async () => {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await adminApi.clearCache();
      setSuccess(`Cleared ${res.clearedEntries} cached TMDB entries.`);
      setConfirmClear(false);
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to clear cache');
    } finally {
      setBusy(false);
    }
  };

  if (!canManage) {
    return (
      <ErrorBanner message="Forbidden: System settings are restricted to Super Admins." />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">System Settings & Cache</h2>
          <p className="text-xs text-textMuted">Backend readiness flags and TMDB cache control</p>
        </div>
        <button onClick={load} className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-surface px-3.5 py-2 text-xs font-semibold text-textSub hover:text-white">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <ErrorBanner message={error} onRetry={load} />
      <SuccessBanner message={success} onClose={() => setSuccess('')} />

      {loading ? (
        <LoadingRows count={2} />
      ) : settings ? (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-white/[0.08] bg-surface p-5">
            <h3 className="text-sm font-bold text-white">Backend Status</h3>
            <dl className="mt-4 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <dt className="text-textMuted">Environment</dt>
                <dd className="font-mono text-white">{settings.nodeEnv}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-textMuted">TMDB API Key</dt>
                <dd className={settings.tmdbConfigured ? 'text-emerald-400' : 'text-red-400'}>
                  {settings.tmdbConfigured ? 'Configured' : 'Missing'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-textMuted">CORS Origin Allowlist</dt>
                <dd className={settings.corsConfigured ? 'text-emerald-400' : 'text-amber-400'}>
                  {settings.corsConfigured ? 'Configured' : 'Default / Local'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-surface p-5">
            <h3 className="text-sm font-bold text-white">TMDB Cache</h3>
            <p className="mt-1 text-xs text-textMuted">
              Cached entries currently in backend memory: <strong className="text-white">{settings.tmdbCacheEntries}</strong>
            </p>
            <button
              onClick={() => setConfirmClear(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear TMDB Cache
            </button>
          </div>
        </div>
      ) : null}

      <ConfirmModal
        open={confirmClear}
        title="Clear backend TMDB cache?"
        description="This forces the backend to fetch fresh catalogue data from TMDB on the next public request."
        confirmLabel="Clear Cache"
        tone="danger"
        busy={busy}
        onCancel={() => setConfirmClear(false)}
        onConfirm={handleClearCache}
      />
    </div>
  );
}
