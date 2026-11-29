import { useEffect, useState } from 'react';
import { BrowserRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { io } from 'socket.io-client';
import {
  Activity, Download, ExternalLink, Flag, LayoutDashboard, LogOut, Menu,
  Settings as SettingsIcon, ShieldCheck, Smartphone, Tv, Users as UsersIcon, Wifi, X,
} from 'lucide-react';
import { API_ORIGIN, PUBLIC_WEB_ORIGIN, adminApi, clearSession, getStoredAdmin, getToken, hasPerm } from './lib/api';
import { StatusBadge } from './components/ui';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Users from './pages/Users';
import Groups from './pages/Groups';
import Reports from './pages/Reports';
import AuditLogs from './pages/AuditLogs';
import Settings from './pages/Settings';

export default function App() {
  const [admin, setAdmin] = useState(() => getStoredAdmin());
  const [checking, setChecking] = useState(() => Boolean(getToken()));
  const [mobileOpen, setMobileOpen] = useState(false);
  const [socketTick, setSocketTick] = useState(0);
  const [socketConnected, setSocketConnected] = useState(false);
  const [openReportsCount, setOpenReportsCount] = useState(0);
  const [reportAlert, setReportAlert] = useState(null);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(() =>
    typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator.standalone === true)
  );
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  useEffect(() => {
    const onUnauth = () => setAdmin(null);
    window.addEventListener('zf-admin-unauthorized', onUnauth);
    return () => window.removeEventListener('zf-admin-unauthorized', onUnauth);
  }, []);

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setIsInstalled(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setChecking(false);
      return;
    }
    adminApi
      .me()
      .then((res) => setAdmin(res.admin))
      .catch(() => {
        clearSession();
        setAdmin(null);
      })
      .finally(() => setChecking(false));
  }, []);

  useEffect(() => {
    if (!admin) return;
    adminApi
      .dashboard()
      .then((res) => setOpenReportsCount(res?.counts?.reports?.open || 0))
      .catch(() => {});
  }, [admin, socketTick]);

  useEffect(() => {
    const token = getToken();
    if (!admin || !token || !API_ORIGIN) return undefined;
    const sock = io(API_ORIGIN, { transports: ['websocket', 'polling'] });
    sock.on('connect', () => {
      setSocketConnected(true);
      sock.emit('admin:subscribe', token);
    });
    sock.on('disconnect', () => setSocketConnected(false));
    sock.on('admin:activity', (payload) => {
      setSocketTick((t) => t + 1);
      if (payload?.type === 'REPORT_CREATED') {
        setReportAlert(payload);
        setOpenReportsCount((c) => c + 1);

        // System Push Notification when App / Browser has permission
        if (typeof window !== 'undefined' && 'Notification' in window) {
          if (Notification.permission === 'granted') {
            try {
              new Notification('🚨 1 New Issue Report on ZenithFlix', {
                body: `${payload.reason || 'New issue submitted'}${payload.details ? ` - ${payload.details}` : ''}`,
                icon: '/logo.png',
                badge: '/logo.png',
                tag: 'zf-report-alert',
              });
            } catch {
              // fallback
            }
          } else if (Notification.permission === 'default') {
            Notification.requestPermission().catch(() => {});
          }
        }
      }
    });
    sock.on('site:state', () => {
      setSocketTick((t) => t + 1);
    });
    return () => sock.disconnect();
  }, [admin]);

  useEffect(() => {
    if (admin && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  }, [admin]);

  const handleInstall = async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const res = await installPrompt.userChoice;
      if (res.outcome === 'accepted') setInstallPrompt(null);
    } else {
      setShowInstallGuide(true);
    }
  };

  const handleLogout = async () => {
    try {
      await adminApi.logout();
    } catch {
      // ignore
    } finally {
      clearSession();
      setAdmin(null);
    }
  };

  if (checking) {
    return (
      <div className="grid min-h-screen place-items-center bg-background text-sm text-textMuted">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span>Verifying admin session…</span>
        </div>
      </div>
    );
  }

  if (!admin) {
    return <Login onSuccess={(a) => setAdmin(a)} />;
  }

  const navItems = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, show: true },
    { to: '/users', label: 'Users', icon: UsersIcon, show: hasPerm(admin, 'users:view') },
    { to: '/groups', label: 'Groups', icon: Tv, show: hasPerm(admin, 'groups:view') },
    { to: '/reports', label: 'Reports', icon: Flag, show: hasPerm(admin, 'reports:view'), badge: openReportsCount },
    { to: '/audit-logs', label: 'Audit Logs', icon: Activity, show: hasPerm(admin, 'audit:view') },
    { to: '/settings', label: 'Settings & Control', icon: SettingsIcon, show: hasPerm(admin, 'settings:manage') },
  ].filter((item) => item.show);

  const SidebarContent = () => (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
        <div className="flex items-center gap-3">
          <img src="/logo.png" alt="ZenithFlix Admin" className="h-10 w-10 rounded-2xl object-cover shadow-md ring-1 ring-white/10" />
          <div>
            <p className="text-sm font-black tracking-tight text-white">ZenithFlix</p>
            <p className="text-[11px] font-medium text-textMuted">Admin Command</p>
          </div>
        </div>
        <span
          title={socketConnected ? 'Real-time sync connected' : 'Connecting...'}
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
            socketConnected
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
          }`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${socketConnected ? 'animate-pulse bg-emerald-400' : 'bg-amber-400'}`} />
          {socketConnected ? 'Live' : 'Sync'}
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1.5 p-3">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `group flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition-all ${
                isActive
                  ? 'bg-gradient-to-r from-primary/20 via-primary/10 to-transparent text-white ring-1 ring-primary/30 shadow-lg shadow-primary/5'
                  : 'text-textMuted hover:bg-white/[0.04] hover:text-white'
              }`
            }
          >
            <item.icon className="h-4 w-4 shrink-0" />
            <span className="flex-1 truncate">{item.label}</span>
            {item.badge > 0 && (
              <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-black text-white">
                {item.badge}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Bottom Actions */}
      <div className="space-y-2.5 border-t border-white/[0.07] p-4">
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-xs font-bold text-white">{admin.username}</p>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              Active
            </span>
          </div>
          <p className="mt-0.5 truncate text-[11px] text-textMuted">{admin.email}</p>
          <div className="mt-2"><StatusBadge value={admin.role} /></div>
        </div>

        {!isInstalled && (
          <button
            onClick={handleInstall}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-primary/35 bg-primary/15 px-3 py-2 text-xs font-bold text-white transition hover:bg-primary/25"
          >
            <Download className="h-3.5 w-3.5 text-primaryLight" /> Install Admin App
          </button>
        )}

        <div className="grid grid-cols-2 gap-2">
          <a
            href={PUBLIC_WEB_ORIGIN}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2 text-xs font-semibold text-textSub transition hover:bg-white/[0.07] hover:text-white"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Public
          </a>
          <button
            onClick={handleLogout}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-2.5 py-2 text-xs font-semibold text-red-300 transition hover:bg-red-500/20"
          >
            <LogOut className="h-3.5 w-3.5" /> Out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <BrowserRouter>
      <div className="relative flex min-h-screen bg-[#07070b] text-textMain">
        {/* Ambient Cinema Glow */}
        <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
          <div className="absolute -left-40 -top-40 h-96 w-96 rounded-full bg-primary/10 blur-[140px]" />
          <div className="absolute -bottom-40 -right-40 h-[28rem] w-[28rem] rounded-full bg-secondary/10 blur-[140px]" />
        </div>

        {/* Desktop Sidebar */}
        <aside className="admin-glass sticky top-0 z-20 hidden h-screen w-64 shrink-0 border-r border-white/[0.07] md:block">
          <SidebarContent />
        </aside>

        {/* Mobile Drawer (Clean, Solid Black Background, High Contrast, No Overlap) */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div className="relative flex h-full w-[85%] max-w-[320px] flex-col border-r border-white/10 bg-[#0a0a0f] shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
                <span className="text-xs font-bold text-textMuted uppercase tracking-wider">Navigation Menu</span>
                <button
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl border border-white/10 bg-white/[0.05] p-2 text-white hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto no-scrollbar">
                <SidebarContent />
              </div>
            </div>
            <div
              className="flex-1 bg-black/80 backdrop-blur-md transition-opacity"
              onClick={() => setMobileOpen(false)}
            />
          </div>
        )}

        {/* Main Content */}
        <div className="relative z-10 flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
          {/* Mobile Top Header */}
          <header className="admin-glass sticky top-0 z-30 flex items-center justify-between border-b border-white/[0.07] px-4 py-3 md:hidden">
            <div className="flex items-center gap-2.5">
              <button onClick={() => setMobileOpen(true)} className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-textSub">
                <Menu className="h-4 w-4" />
              </button>
              <span className="text-sm font-black text-white">ZenithFlix Admin</span>
            </div>
            <div className="flex items-center gap-2">
              {!isInstalled && (
                <button
                  onClick={handleInstall}
                  className="inline-flex items-center gap-1 rounded-xl border border-primary/40 bg-primary/20 px-2.5 py-1.5 text-[11px] font-bold text-white"
                >
                  <Download className="h-3 w-3" /> App
                </button>
              )}
              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${socketConnected ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'}`}>
                <Wifi className="h-3 w-3" />
              </span>
            </div>
          </header>

          <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
            {reportAlert && (
              <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-red-500/40 bg-red-500/15 px-4 py-3 text-xs text-red-100 shadow-lg">
                <div className="flex items-center gap-2.5">
                  <Flag className="h-4 w-4 shrink-0 animate-bounce text-red-400" />
                  <span>
                    <strong>New Issue Report Received!</strong> ({reportAlert.targetType}: {reportAlert.targetId})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <NavLink
                    to="/reports"
                    onClick={() => setReportAlert(null)}
                    className="rounded-xl bg-red-500 px-3 py-1 font-bold text-white hover:bg-red-600"
                  >
                    View Report
                  </NavLink>
                  <button onClick={() => setReportAlert(null)} className="text-red-300 hover:text-white">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
            <Routes>
              <Route path="/" element={<Dashboard socketTick={socketTick} />} />
              <Route path="/users" element={<Users admin={admin} socketTick={socketTick} />} />
              <Route path="/groups" element={<Groups admin={admin} socketTick={socketTick} />} />
              <Route path="/reports" element={<Reports admin={admin} socketTick={socketTick} />} />
              <Route path="/audit-logs" element={<AuditLogs socketTick={socketTick} />} />
              <Route path="/settings" element={<Settings admin={admin} socketTick={socketTick} />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>

          {/* Mobile Bottom Nav */}
          <nav className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-white/10 bg-[#07070b]/95 backdrop-blur-xl px-2 py-2 md:hidden">
            {navItems.slice(0, 5).map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex flex-col items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-bold transition-all ${
                    isActive ? 'bg-primary/20 text-white border border-primary/30 shadow-sm' : 'text-textMuted hover:text-white'
                  }`
                }
              >
                <item.icon className="h-4 w-4" />
                <span className="truncate">{item.label.split(' ')[0]}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Install App Guide Modal */}
        {showInstallGuide && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#12121b] p-6 shadow-2xl">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 place-items-center rounded-2xl bg-primary/20 text-primaryLight">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Install ZenithFlix Admin</h3>
                  <p className="text-xs text-textMuted">Add to Android, iPhone or Desktop</p>
                </div>
              </div>
              <ul className="mt-4 space-y-2.5 text-xs text-textSub">
                <li className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-3">
                  <strong className="text-white">Android (Chrome):</strong> Tap the <strong>3-dot menu (⋮)</strong> at top-right → tap <strong>&ldquo;Install app&rdquo;</strong> or <strong>&ldquo;Add to Home screen&rdquo;</strong>.
                </li>
                <li className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-3">
                  <strong className="text-white">iPhone / iPad (Safari):</strong> Tap <strong>Share (↑)</strong> → <strong>&ldquo;Add to Home Screen&rdquo;</strong>.
                </li>
                <li className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-3">
                  <strong className="text-white">Desktop (Chrome / Edge):</strong> Click the <strong>Install icon</strong> in the browser address bar.
                </li>
              </ul>
              <button
                onClick={() => setShowInstallGuide(false)}
                className="mt-5 w-full rounded-xl bg-gradient-to-r from-primary to-secondary py-2.5 text-xs font-bold text-white"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </div>
    </BrowserRouter>
  );
}
