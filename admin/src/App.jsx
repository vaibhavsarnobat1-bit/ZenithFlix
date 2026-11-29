import { useEffect, useState } from 'react';
import { BrowserRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { io } from 'socket.io-client';
import {
  Activity, ExternalLink, Flag, LayoutDashboard, LogOut, Menu, Settings as SettingsIcon,
  ShieldCheck, Tv, Users as UsersIcon, X,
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

  useEffect(() => {
    const onUnauth = () => setAdmin(null);
    window.addEventListener('zf-admin-unauthorized', onUnauth);
    return () => window.removeEventListener('zf-admin-unauthorized', onUnauth);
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
    const token = getToken();
    if (!admin || !token || !API_ORIGIN) return undefined;
    const sock = io(API_ORIGIN, { transports: ['websocket', 'polling'] });
    sock.on('connect', () => {
      sock.emit('admin:subscribe', token);
    });
    sock.on('admin:activity', () => {
      setSocketTick((t) => t + 1);
    });
    return () => sock.disconnect();
  }, [admin]);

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
        Verifying admin session…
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
    { to: '/reports', label: 'Reports', icon: Flag, show: hasPerm(admin, 'reports:view') },
    { to: '/audit-logs', label: 'Audit Logs', icon: Activity, show: hasPerm(admin, 'audit:view') },
    { to: '/settings', label: 'Settings', icon: SettingsIcon, show: hasPerm(admin, 'settings:manage') },
  ].filter((item) => item.show);

  const SidebarContent = () => (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 border-b border-white/[0.08] px-5 py-4">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-primary/15 text-primary">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div>
          <p className="text-sm font-bold text-white">ZenithFlix</p>
          <p className="text-[11px] text-textMuted">Admin Console</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 p-3">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                isActive ? 'bg-primary/15 text-white' : 'text-textMuted hover:bg-white/[0.04] hover:text-white'
              }`
            }
          >
            <item.icon className="h-4 w-4" />
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="space-y-3 border-t border-white/[0.08] p-4">
        <div className="rounded-xl border border-white/[0.07] bg-surfaceHigh p-3">
          <p className="truncate text-xs font-semibold text-white">{admin.username}</p>
          <p className="truncate text-[11px] text-textMuted">{admin.email}</p>
          <div className="mt-1.5"><StatusBadge value={admin.role} /></div>
        </div>
        <a
          href={PUBLIC_WEB_ORIGIN}
          target="_blank"
          rel="noreferrer"
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold text-textSub hover:text-white"
        >
          <ExternalLink className="h-3.5 w-3.5" /> Public Website
        </a>
        <button
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20"
        >
          <LogOut className="h-3.5 w-3.5" /> Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <BrowserRouter>
      <div className="flex min-h-screen bg-background text-textMain">
        <aside className="hidden w-64 shrink-0 border-r border-white/[0.08] bg-surface md:block">
          <SidebarContent />
        </aside>

        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div className="w-64 border-r border-white/[0.08] bg-surface">
              <div className="flex justify-end p-2">
                <button onClick={() => setMobileOpen(false)} className="p-2 text-textMuted hover:text-white">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <SidebarContent />
            </div>
            <div className="flex-1 bg-black/60" onClick={() => setMobileOpen(false)} />
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-between border-b border-white/[0.08] bg-surface px-4 py-3 md:hidden">
            <button onClick={() => setMobileOpen(true)} className="rounded-lg border border-white/10 p-2 text-textSub">
              <Menu className="h-4 w-4" />
            </button>
            <span className="text-sm font-bold text-white">ZenithFlix Admin</span>
            <StatusBadge value={admin.role} />
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 p-5 sm:p-8">
            <Routes>
              <Route path="/" element={<Dashboard socketTick={socketTick} />} />
              <Route path="/users" element={<Users admin={admin} socketTick={socketTick} />} />
              <Route path="/groups" element={<Groups admin={admin} socketTick={socketTick} />} />
              <Route path="/reports" element={<Reports admin={admin} socketTick={socketTick} />} />
              <Route path="/audit-logs" element={<AuditLogs socketTick={socketTick} />} />
              <Route path="/settings" element={<Settings admin={admin} />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
      </div>
    </BrowserRouter>
  );
}
