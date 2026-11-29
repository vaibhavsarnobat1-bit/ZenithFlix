import { useCallback, useEffect, useState } from 'react';
import {
  RefreshCw, Trash2, Server, Wifi, WifiOff, AlertTriangle,
  Info, CheckCircle2, XCircle, Loader2, Globe, Mic2, Shield, Zap,
  Power, Clock, Megaphone, Wrench, Play, Square, Save,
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
  if (status === 'up')   return <CheckCircle2 className={`${size} text-emerald-400`} />;
  if (status === 'down') return <XCircle className={`${size} text-red-400`} />;
  if (status === 'info') return <Info className={`${size} text-sky-400`} />;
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

function formatCountdown(ms) {
  if (ms == null || ms <= 0) return '00:00:00';
  const totalSec = Math.floor(ms / 1000);
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

/* ── ServerCard ───────────────────────────────────────────────────── */
function ServerCard({ s, onToggle, toggling }) {
  const [expanded, setExpanded] = useState(false);
  const enabled = s.enabled !== false;

  return (
    <div
      className={`admin-glass rounded-3xl border p-4 transition-all select-none ${
        !enabled
          ? 'border-white/[0.06] opacity-60'
          : s.status === 'up'
          ? 'border-emerald-500/20 bg-emerald-500/[0.04]'
          : s.status === 'down'
          ? 'border-red-500/20 bg-red-500/[0.04]'
          : s.status === 'info'
          ? 'border-sky-500/20 bg-sky-500/[0.04]'
          : 'border-white/[0.08]'
      }`}
    >
      {/* Top row */}
      <div className="flex items-start justify-between gap-2">
        <div
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2"
          onClick={() => setExpanded((v) => !v)}
        >
          <StatusIcon status={s.status} />
          <span className="truncate text-sm font-bold text-white">{s.label}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <StatusBadge status={s.status} />
          {s.latencyMs != null && (
            <span className={`font-mono text-xs ${latencyColor(s.latencyMs)}`}>
              {s.latencyMs}ms
            </span>
          )}
        </div>
      </div>

      {/* Start / Stop Control Bar */}
      <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-white/[0.06] bg-black/30 px-3 py-2">
        <span className="text-[11px] font-semibold text-textMuted">
          Public Site:{' '}
          <strong className={enabled ? 'text-emerald-400' : 'text-red-400'}>
            {enabled ? 'ACTIVE (Running)' : 'STOPPED (Hidden)'}
          </strong>
        </span>
        <button
          type="button"
          disabled={toggling}
          onClick={() => onToggle(s.id, !enabled)}
          className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-bold transition ${
            enabled
              ? 'border border-red-500/35 bg-red-500/15 text-red-300 hover:bg-red-500/25'
              : 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
          } disabled:opacity-50`}
        >
          {enabled ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          {enabled ? 'Stop' : 'Start'}
        </button>
      </div>

      {/* Dub langs */}
      {s.dubbing?.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <Mic2 className="h-3 w-3 shrink-0 text-textMuted" />
          {s.dubbing.map((lang) => (
            <span
              key={lang}
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${DUB_LANG_COLOR[lang] || 'bg-white/10 text-textSub'}`}
            >
              {lang}
            </span>
          ))}
        </div>
      )}

      {/* Warning / known issue */}
      {s.knownIssue && (
        <div className="mt-2 flex items-start gap-1.5 rounded-xl border border-amber-500/20 bg-amber-500/10 px-2.5 py-2">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-400" />
          <span className="text-[11px] text-amber-300">{s.knownIssue}</span>
        </div>
      )}

      {/* Expanded details */}
      {expanded && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-white/[0.06] pt-3 text-xs">
          <dt className="text-textMuted">Kind</dt>
          <dd className="font-mono text-white">{s.kind}</dd>
          {s.quality && (<><dt className="text-textMuted">Quality</dt><dd className="text-white">{s.quality}</dd></>)}
          <dt className="text-textMuted">Sandbox OK</dt>
          <dd className={s.sandboxOk ? 'text-emerald-400' : 'text-amber-400'}>{s.sandboxOk ? 'Yes' : 'No (uncaged)'}</dd>
          {s.statusCode && (<><dt className="text-textMuted">HTTP Status</dt><dd className="font-mono text-white">{s.statusCode}</dd></>)}
          {s.pingError && (<><dt className="text-textMuted">Ping Note</dt><dd className="text-textSub">{s.pingError}</dd></>)}
        </dl>
      )}
    </div>
  );
}

/* ── Main Settings Page ───────────────────────────────────────────── */
export default function Settings({ admin, socketTick }) {
  const [settings, setSettings] = useState(null);
  const [health, setHealth] = useState(null);
  const [siteState, setSiteState] = useState(null);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [error, setError] = useState('');
  const [healthError, setHealthError] = useState('');
  const [success, setSuccess] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const [togglingId, setTogglingId] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');

  // Live Website Stop / Updating Mode form
  const [maintMessage, setMaintMessage] = useState('ZenithFlix is currently upgrading. We will be back shortly!');
  const [maintMinutes, setMaintMinutes] = useState(15);
  const [maintCountdownMs, setMaintCountdownMs] = useState(null);

  // Live Public Site Config form
  const [announcement, setAnnouncement] = useState('');
  const [announcementActive, setAnnouncementActive] = useState(false);
  const [watchPartyEnabled, setWatchPartyEnabled] = useState(true);

  const canManage = hasPerm(admin, 'settings:manage');

  const loadSettings = useCallback(async () => {
    setLoadingSettings(true);
    setError('');
    try {
      const [res, ss] = await Promise.all([
        adminApi.settings(),
        adminApi.siteState(),
      ]);
      setSettings(res.settings);
      setSiteState(ss);
      if (ss?.maintenance?.message) setMaintMessage(ss.maintenance.message);
      if (ss?.siteConfig) {
        setAnnouncement(ss.siteConfig.announcement || '');
        setAnnouncementActive(Boolean(ss.siteConfig.announcementActive));
        setWatchPartyEnabled(ss.siteConfig.watchPartyEnabled !== false);
      }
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
  }, [canManage, loadSettings, checkHealth, socketTick]);

  // Live countdown ticker in Admin UI
  useEffect(() => {
    const endsAt = siteState?.maintenance?.endsAt;
    if (!siteState?.maintenance?.active || !endsAt) {
      setMaintCountdownMs(null);
      return undefined;
    }
    const target = new Date(endsAt).getTime();
    const tick = () => setMaintCountdownMs(Math.max(0, target - Date.now()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [siteState?.maintenance]);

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

  const handleToggleMaintenance = async (active) => {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await adminApi.setMaintenance({
        active,
        message: maintMessage,
        durationMinutes: active && Number(maintMinutes) > 0 ? Number(maintMinutes) : null,
      });
      setSiteState(res);
      setSuccess(
        active
          ? `Public website STOPPED (Updating Mode ON${Number(maintMinutes) > 0 ? ` with ${maintMinutes}m countdown` : ''}). Applied live!`
          : 'Public website RESUMED LIVE immediately!'
      );
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update maintenance mode');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSiteConfig = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await adminApi.setSiteConfig({
        announcement,
        announcementActive,
        watchPartyEnabled,
      });
      setSiteState(res);
      setSuccess('Public website settings updated & applied live immediately!');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update public site config');
    } finally {
      setBusy(false);
    }
  };

  const handlePushAppUpdate = async () => {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await adminApi.pushUpdate();
      setSiteState(res);
      setSuccess(`Live App Update (v${res.appVersion}) pushed! All open apps & browsers will prompt to update.`);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to push app update');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleServer = async (id, nextEnabled) => {
    setTogglingId(id);
    setError('');
    setSuccess('');
    try {
      const res = await adminApi.toggleServer(id, nextEnabled);
      setHealth((prev) =>
        prev
          ? {
              ...prev,
              servers: prev.servers.map((srv) => (srv.id === id ? { ...srv, enabled: res.enabled } : srv)),
            }
          : prev
      );
      setSuccess(`Server "${id}" is now ${res.enabled ? 'STARTED (Active)' : 'STOPPED (Hidden)'} on the public site!`);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to toggle server');
    } finally {
      setTogglingId('');
    }
  };

  if (!canManage) {
    return <ErrorBanner message="Forbidden: System settings are restricted to Super Admins." />;
  }

  const servers = health?.servers || [];
  const filtered = filterStatus === 'all' ? servers : servers.filter((s) => s.status === filterStatus);
  const summary = health?.summary;
  const maintActive = Boolean(siteState?.maintenance?.active);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-white">System Settings & Live Control</h2>
          <p className="text-xs text-textMuted">Instant live website stop/countdown, server toggles, and cache control</p>
        </div>
        <button
          onClick={() => { loadSettings(); checkHealth(); }}
          className="inline-flex items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-textSub hover:bg-white/[0.08] hover:text-white"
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
          <div className="admin-glass rounded-3xl border border-white/[0.08] p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-white">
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

          <div className="admin-glass rounded-3xl border border-white/[0.08] p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-white">
              <Zap className="h-4 w-4 text-primary" /> TMDB Cache
            </h3>
            <p className="mt-1 text-xs text-textMuted">
              Cached entries in backend memory:{' '}
              <strong className="text-white">{settings.tmdbCacheEntries}</strong>
            </p>
            <button
              onClick={() => setConfirmClear(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear TMDB Cache
            </button>
          </div>
        </div>
      ) : null}

      {/* ── Live Website Stop / Updating Mode + Countdown ─────────── */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div
          className={`admin-glass rounded-3xl border p-5 ${
            maintActive ? 'border-amber-500/40 bg-amber-500/[0.06]' : 'border-white/[0.08]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-bold text-white">
              <Power className={`h-4 w-4 ${maintActive ? 'text-amber-400' : 'text-emerald-400'}`} />
              Live Website Control (Stop / Updating)
            </h3>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                maintActive ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {maintActive ? 'UPDATING MODE' : 'LIVE'}
            </span>
          </div>
          <p className="mt-1 text-xs text-textMuted">
            Stop the live website anytime. Anyone opening ZenithFlix immediately sees &ldquo;Website Updating&rdquo; with a live countdown timer.
          </p>

          {maintActive && maintCountdownMs !== null && (
            <div className="mt-4 flex items-center justify-between rounded-2xl border border-amber-500/30 bg-black/40 px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                <Clock className="h-4 w-4 animate-pulse" /> Live Countdown Remaining:
              </div>
              <span className="font-mono text-lg font-black tabular-nums text-white">
                {formatCountdown(maintCountdownMs)}
              </span>
            </div>
          )}

          <div className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-textMuted">
                Updating Message (shown to visitors)
              </label>
              <input
                value={maintMessage}
                onChange={(e) => setMaintMessage(e.target.value)}
                placeholder="ZenithFlix is currently upgrading..."
                className="w-full rounded-2xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-primary/60"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-textMuted">
                Auto-Resume Countdown Timer (Select Hours / Minutes)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { label: 'No Timer', min: 0 },
                  { label: '15m', min: 15 },
                  { label: '30m', min: 30 },
                  { label: '1h', min: 60 },
                  { label: '2h', min: 120 },
                  { label: '4h', min: 240 },
                  { label: '6h', min: 360 },
                  { label: '12h', min: 720 },
                  { label: '24h (1 Day)', min: 1440 },
                ].map((preset) => (
                  <button
                    key={preset.min}
                    type="button"
                    onClick={() => setMaintMinutes(preset.min)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      Number(maintMinutes) === preset.min
                        ? 'border border-primary/50 bg-primary/20 text-white'
                        : 'border border-white/10 bg-white/[0.03] text-textSub hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
                <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/40 px-3 py-1">
                  <span className="text-[11px] font-semibold text-textMuted">Custom:</span>
                  <input
                    type="number"
                    min={0}
                    max={10080}
                    value={maintMinutes}
                    onChange={(e) => setMaintMinutes(e.target.value)}
                    className="w-16 bg-transparent text-center text-xs font-bold text-white outline-none"
                    placeholder="min"
                  />
                  <span className="text-[10px] text-textMuted">min</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              {!maintActive ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleToggleMaintenance(true)}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border border-red-500/40 bg-red-500/20 px-4 py-2.5 text-xs font-bold text-red-200 transition hover:bg-red-500/30 disabled:opacity-50"
                >
                  <Wrench className="h-4 w-4" /> Stop Live Website & Start Updating Timer
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleToggleMaintenance(true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-amber-500/40 bg-amber-500/20 px-4 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30 disabled:opacity-50"
                  >
                    <Clock className="h-3.5 w-3.5" /> Update Timer
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleToggleMaintenance(false)}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/20 px-4 py-2.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/30 disabled:opacity-50"
                  >
                    <Play className="h-4 w-4" /> Resume Live Website Now
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* ── Live Public Site Customization & Announcement ──────── */}
        <form onSubmit={handleSaveSiteConfig} className="admin-glass rounded-3xl border border-white/[0.08] p-5">
          <h3 className="flex items-center gap-2 text-base font-bold text-white">
            <Megaphone className="h-4 w-4 text-primary" />
            Live Website Banner & Features
          </h3>
          <p className="mt-1 text-xs text-textMuted">
            Changes apply immediately on the public ZenithFlix website without redeploying.
          </p>

          <div className="mt-4 space-y-3.5">
            <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-white/[0.08] bg-black/30 px-4 py-3">
              <div>
                <p className="text-xs font-bold text-white">Show Announcement Banner</p>
                <p className="text-[11px] text-textMuted">Displays a live banner across the top of the public site</p>
              </div>
              <input
                type="checkbox"
                checked={announcementActive}
                onChange={(e) => setAnnouncementActive(e.target.checked)}
                className="h-4 w-4 accent-rose-500"
              />
            </label>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-textMuted">
                Announcement Text
              </label>
              <input
                value={announcement}
                onChange={(e) => setAnnouncement(e.target.value)}
                placeholder="e.g. New Hindi dubbed servers added! Enjoy zero-ad Watch Parties."
                className="w-full rounded-2xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-primary/60"
              />
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-white/[0.08] bg-black/30 px-4 py-3">
              <div>
                <p className="text-xs font-bold text-white">Watch Party Feature</p>
                <p className="text-[11px] text-textMuted">Allow users to create new synchronized Watch Party rooms</p>
              </div>
              <input
                type="checkbox"
                checked={watchPartyEnabled}
                onChange={(e) => setWatchPartyEnabled(e.target.checked)}
                className="h-4 w-4 accent-rose-500"
              />
            </label>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-primary to-secondary px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-primary/20 transition hover:opacity-95 disabled:opacity-50"
            >
              <Save className="h-4 w-4" /> Save & Apply Live Instantly
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handlePushAppUpdate}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-sky-500/35 bg-sky-500/15 px-4 py-2.5 text-xs font-bold text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-50"
            >
              <RefreshCw className="h-4 w-4" /> Push App & Website Update Prompt
            </button>
          </div>
        </form>
      </div>

      {/* ── Server Health & Start/Stop Monitor ────────────────────── */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-bold text-white">
            <Server className="h-4 w-4 text-primary" />
            Streaming Servers (Start / Stop & Health)
            {loadingHealth && <Loader2 className="h-3.5 w-3.5 animate-spin text-textMuted" />}
          </h3>
          <button
            onClick={checkHealth}
            disabled={loadingHealth}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-semibold text-textSub hover:text-white disabled:opacity-50"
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
              <div key={label} className="admin-glass flex items-center gap-3 rounded-2xl border border-white/[0.08] p-3.5">
                {icon}
                <div>
                  <div className={`text-lg font-black ${cls}`}>{value}</div>
                  <div className="text-[11px] text-textMuted">{label}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {summary && (
          <p className="mb-3 text-[11px] text-textMuted">
            Last checked: {new Date(summary.checkedAt).toLocaleString()} · Use Start/Stop on any card to enable or hide that server on the live website immediately.
          </p>
        )}

        {/* Filter tabs */}
        {health && (
          <div className="mb-4 flex flex-wrap gap-2">
            {['all', 'up', 'down', 'info', 'unknown'].map((f) => (
              <button
                key={f}
                onClick={() => setFilterStatus(f)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  filterStatus === f
                    ? 'border border-primary/40 bg-primary/20 text-primaryLight'
                    : 'border border-white/10 bg-white/[0.03] text-textSub hover:text-white'
                }`}
              >
                {f === 'all' ? `All (${servers.length})`
                  : f === 'up' ? `Online (${servers.filter((s) => s.status === 'up').length})`
                  : f === 'down' ? `Offline (${servers.filter((s) => s.status === 'down').length})`
                  : f === 'info' ? `Info (${servers.filter((s) => s.status === 'info').length})`
                  : `Unknown (${servers.filter((s) => s.status === 'unknown').length})`}
              </button>
            ))}
          </div>
        )}

        {/* Server cards grid */}
        {loadingHealth && !health ? (
          <LoadingRows count={6} />
        ) : filtered.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((s) => (
              <ServerCard
                key={s.id}
                s={s}
                onToggle={handleToggleServer}
                toggling={togglingId === s.id}
              />
            ))}
          </div>
        ) : health ? (
          <p className="py-10 text-center text-sm text-textMuted">No servers match the selected filter.</p>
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
