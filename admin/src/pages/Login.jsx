import { useState } from 'react';
import { Lock, Mail, ShieldCheck, AlertCircle, Sparkles } from 'lucide-react';
import { adminApi, API_ORIGIN, setSession } from '../lib/api';

export default function Login({ onSuccess }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await adminApi.login(email, password);
      setSession(data.token, data.admin);
      onSuccess(data.admin);
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to sign in. Check credentials and backend connection.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#07070b] p-4">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-primary/20 blur-[140px]" />
        <div className="absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-secondary/20 blur-[140px]" />
      </div>

      <div className="admin-glass relative w-full max-w-md overflow-hidden rounded-3xl border border-white/10 shadow-2xl">
        <div className="h-1 bg-gradient-to-r from-primary via-secondary to-primary" />
        <div className="p-7 sm:p-9">
          <div className="flex items-center gap-3.5">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-primary/25 to-secondary/25 text-primaryLight ring-1 ring-white/15">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight text-white">ZenithFlix Admin</h1>
              <p className="flex items-center gap-1 text-xs text-textMuted">
                <Sparkles className="h-3 w-3 text-primaryLight" />
                Authorized Command Center
              </p>
            </div>
          </div>

          {!API_ORIGIN && (
            <div className="mt-5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
              VITE_API_BASE is not configured for this production build. Set VITE_API_BASE to your backend origin.
            </div>
          )}

          {error && (
            <div className="mt-5 flex items-center gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-textMuted">Email</label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-textMuted" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@yourdomain.com"
                  className="w-full rounded-2xl border border-white/10 bg-black/45 py-3 pl-10 pr-3 text-sm text-white outline-none transition focus:border-primary/60"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-textMuted">Password</label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-textMuted" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-2xl border border-white/10 bg-black/45 py-3 pl-10 pr-3 text-sm text-white outline-none transition focus:border-primary/60"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-2 w-full rounded-2xl bg-gradient-to-r from-primary to-secondary py-3 text-sm font-bold text-white shadow-lg shadow-primary/20 transition hover:opacity-95 disabled:opacity-50"
            >
              {loading ? 'Signing in…' : 'Sign In to Console'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
