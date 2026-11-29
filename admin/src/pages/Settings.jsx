import { useCallback, useEffect, useState } from 'react';
import {
  RefreshCw, Trash2, Server, Wifi, WifiOff, AlertTriangle,
  Info, CheckCircle2, XCircle, Loader2, Globe, Mic2, Shield, Zap,
} from 'lucide-react';
import { adminApi, hasPerm } from '../lib/api';
import { ConfirmModal, ErrorBanner, LoadingRows, SuccessBanner } from '../components/ui';

/* ── helpers ─────────────────────────────────────────────────────── */
function latencyColor(ms) {
  if (ms == null) return 'text-textMuted';
  if (ms < 800) return 'text-emerald-400';
  if (ms < 2500) return 'text-amber-400';
  return 'text-red-400';
}

function StatusIcon({ status, size = 'h-4 w-4' }) {
  if (status === 'up')      return <CheckCircle2 className={`${size} text-emerald-400`} />;
  if (status === 'down')    return <XCircle       className={`${size} text-red-400`} />;
  if (status === 'info')    return <Info          className={`${size} text-sky-400`} />;
  return <AlertTriangle className={`${size} text-amber-400`} />;
}

function StatusBadge({ status }) {
  const map = {
    up:      'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    down:    'bg-red-500/15 text-red-300 border-red-500/30',
    info:    'bg-sky-500/15 text-sky-300 border-sky-500/30',
    unknown: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  };
  const label = { up: 'ONLINE', down: 'OFFLINE', info: 'INFO', unknown: 'UNKNOWN' };
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wide ${map[status] || map.unknown}`}>
      {label[status] || status.toUpperCase()}
    </span>
  );
}

const DUB_LANG_COLOR = {
  Hindi: 'bg-orange-500/20 text-orange-300',
  Tamil: 'bg-purple-500/20 text-purple-300',
  Telugu: 'bg-cyan-500/20 text-cyan-300',
  Malayalam: 'bg-pink-500/20 text-pink-300',
  Kannada: 'bg-yellow-500/20 text-yellow-300',
  EN: 'bg-blue-500/20 text-blue-300',
  DE: 'bg-green-500/20 text-green-300',
  IT: 'bg-red-500/20 text-red-300',
  FR: 'bg-indigo-500/20 text-indigo-300',
  ES: 'bg-teal-500/20 text-teal-300',
};

/* ── ServerCard ───────────────────────────────────────────────────── */
function ServerCard({ s }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div
      className={`rounded-2xl border p-4 transition-colors cursor-pointer select-none
        ${s.status === 'up'   ? 'border-emerald-500/20 bg-emerald-500/5 hover:bg-emerald-500/10'
        : s.status === 'down' ? 'border-red-500/20 bg-red-500/5 hover:bg-red-500/10'
        : s.status === 'info' ? 'border-sky-500/20 bg-sky-500/5 hover:bg-sky-500/10'
                              : 'border-white/[0.08] bg-surface hover:bg-white/[0.04]'}`}
      onClick={() => setExpanded(v => !v)}
    >
      {/* Top row */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <StatusIcon status={s.status} />
          <span className="text-sm font-semibold text-white truncate">{s.label}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <StatusBadge status={s.status} />
          {s.latencyMs != null && (
            <span className={`text-xs font-mono ${latencyColor(s.latencyMs)}`}>
              {s.latencyMs}ms
            </span>
          )}
        </div>
      </div>

      {/* Dub langs */}
      {s.dubbing?.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5 items-center">
          <Mic2 className="h-3 w-3 text-textMuted shrink-0" />
          {s.dubbing.map(lang => (
            <span key={lang} className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${DUB_LANG_COLOR[lang] || 'bg-white/10 text-textSub'}`}>
              {lang}
            </span>
          ))}
        </div>
      )}

      {/* Warning / known issue */}
      {s.knownIssue && (
        <div className="mt-2 flex items-start gap-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20 px-2.5 py-2">
          <AlertTriangle className="h-3 w-3 text-amber-400 shrink-0 mt-0.5" />
          <span className="text-[11px] text-amber-300">{s.knownIssue}</span>
        </div>
      )}

      {/* Expanded details */}
      {expanded && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs border-t border-white/[0.06] pt-3">
          <dt className="text-textMuted">Kind</dt>
          <dd className="text-white font-mono">{s.kind}</dd>
          {s.quality && (<><dt className="text-textMuted">Quality</dt><dd className="text-white">{s.quality}</dd></>)}
          <dt className="text-textMuted">Sandbox OK</dt>
          <dd className={s.sandboxOk ? 'text-emerald-400' : 'text-amber-400'}>{s.sandboxOk ? 'Yes' : 'No (uncaged iframe)'}</dd>
          {s.statusCode && (<><dt className="text-textMuted">HTTP Status</dt><dd className="text-white font-mono">{s.statusCode}</dd></>)}
          {s.pingError && (<><dt className="text-textMuted">Ping Note</dt><dd className="text-textSub">{s.pingError}</dd></>)}
        </dl>
      )}
    </div>
  );
}

/* ── Main Settings Page ───────────────────────────────────────────── */
export default function Settings({ admin }) {
  const [settings, setSettings]     = useState(null);
  const [health, setHealth]         = useState(null);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [loadingHealth, setLoadingHealth]     = useState(false);
  const [error, setError]           = useState('');
  const [healthError, setHealthError] = useState('');
  const [success, setSuccess]       = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy]             = useState(false);
  const [filterStatus, setFilterStatus] = useState('all');

  const canManage = hasPerm(admin, 'settings:manage');

  const loadSettings = useCallback(async () => {
    setLoadingSettings(true);
    setError('');
    try {
      const res = await adminApi.settings();
      setSettings(res.settings);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load system settings');
    } finally {
      setLoadingSettings(false);
    }
  }, []);

  const checkHealth = useCallback(async () => {
    setLoadingHealth(true);
    setHealthError('');
    try {
      const res = await adminApi.serverHealth();
      setHealth(res);
    } catch (err) {
      setHealthError(err.response?.data?.error || 'Health check failed — backend may be unreachable.');
    } finally {
      setLoadingHealth(false);
    }
  }, []);

  useEffect(() => {
    if (canManage) {
      loadSettings();
      checkHealth();
    } else {
      setLoadingSettings(false);
    }
  }, [canManage, loadSettings, checkHealth]);

  const handleClearCache = async () => {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await adminApi.clearCache();
      setSuccess(`Cleared ${res.clearedEntries} cached TMDB entries.`);
      setConfirmClear(false);
      loadSettings();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to clear cache');
    } finally {
      setBusy(false);
    }
  };

  if (!canManage) {
    return <ErrorBanner message="Forbidden: System settings are restricted to Super Admins." />;
  }

  /* filter servers */
  const servers = health?.servers || [];
  const filtered = filterStatus === 'all' ? servers : servers.filter(s => s.status === filterStatus);
  const summary = health?.summary;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">System Settings & Cache</h2>
          <p className="text-xs text-textMuted">Backend readiness, TMDB cache, and streaming server health</p>
        </div>
        <button
          onClick={() => { loadSettings(); checkHealth(); }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-surface px-3.5 py-2 text-xs font-semibold text-textSub hover:text-white"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${(loadingSettings || loadingHealth) ? 'animate-spin' : ''}`} />
          Refresh All
        </button>
      </div>

      <ErrorBanner message={error} onRetry={loadSettings} />
      <SuccessBanner message={success} onClose={() => setSuccess('')} />

      {/* Backend Status + TMDB Cache */}
      {loadingSettings ? (
        <LoadingRows count={2} />
      ) : settings ? (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-white/[0.08] bg-surface p-5">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Shield className="h-4 w-4 text-primary" /> Backend Status
            </h3>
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
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Zap className="h-4 w-4 text-primary" /> TMDB Cache
            </h3>
            <p className="mt-1 text-xs text-textMuted">
              Cached entries in backend memory:{' '}
              <strong className="text-white">{settings.tmdbCacheEntries}</strong>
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

      {/* ── Server Health Monitor ─────────────────────────────────── */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Server className="h-4 w-4 text-primary" />
            Streaming Server Health
            {loadingHealth && <Loader2 className="h-3.5 w-3.5 animate-spin text-textMuted" />}
          </h3>
          <button
            onClick={checkHealth}
            disabled={loadingHealth}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-surface px-3 py-1.5 text-xs font-semibold text-textSub hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loadingHealth ? 'animate-spin' : ''}`} />
            Re-check
          </button>
        </div>

        {healthError && <ErrorBanner message={healthError} onRetry={checkHealth} />}

        {/* Summary bar */}
        {summary && (
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Total Servers', value: summary.total, icon: <Globe className="h-4 w-4 text-primary" />, cls: 'text-white' },
              { label: 'Online', value: summary.up, icon: <Wifi className="h-4 w-4 text-emerald-400" />, cls: 'text-emerald-400' },
              { label: 'Offline', value: summary.down, icon: <WifiOff className="h-4 w-4 text-red-400" />, cls: 'text-red-400' },
              { label: 'Info / N/A', value: summary.info, icon: <Info className="h-4 w-4 text-sky-400" />, cls: 'text-sky-400' },
            ].map(({ label, value, icon, cls }) => (
              <div key={label} className="rounded-2xl border border-white/[0.08] bg-surface p-3 flex items-center gap-3">
                {icon}
                <div>
                  <div className={`text-lg font-bold ${cls}`}>{value}</div>
                  <div className="text-[11px] text-textMuted">{label}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {summary && (
          <p className="text-[11px] text-textMuted mb-3">
            Last checked: {new Date(summary.checkedAt).toLocaleString()} · Click a card to expand details
          </p>
        )}

        {/* Filter tabs */}
        {health && (
          <div className="mb-4 flex gap-2 flex-wrap">
            {['all', 'up', 'down', 'info', 'unknown'].map(f => (
              <button
                key={f}
                onClick={() => setFilterStatus(f)}
                className={`rounded-xl px-3 py-1 text-xs font-semibold transition-colors
                  ${filterStatus === f
                    ? 'bg-primary/20 text-primary border border-primary/40'
                    : 'bg-surface border border-white/10 text-textSub hover:text-white'}`}
              >
                {f === 'all' ? `All (${servers.length})`
                 : f === 'up' ? `Online (${servers.filter(s=>s.status==='up').length})`
                 : f === 'down' ? `Offline (${servers.filter(s=>s.status==='down').length})`
                 : f === 'info' ? `Info (${servers.filter(s=>s.status==='info').length})`
                 : `Unknown (${servers.filter(s=>s.status==='unknown').length})`}
              </button>
            ))}
          </div>
        )}

        {/* Server cards grid */}
        {loadingHealth && !health ? (
          <LoadingRows count={6} />
        ) : filtered.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map(s => <ServerCard key={s.id} s={s} />)}
          </div>
        ) : health ? (
          <p className="text-sm text-textMuted text-center py-10">No servers match the selected filter.</p>
        ) : null}
      </div>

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
