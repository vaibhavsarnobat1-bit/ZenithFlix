import { useEffect, useState } from 'react';
import { Clock, RefreshCw, Sparkles, Wrench } from 'lucide-react';
import Logo3D from './Logo3D';

function formatCountdown(ms) {
  if (ms <= 0) return { h: '00', m: '00', s: '00', done: true };
  const totalSec = Math.floor(ms / 1000);
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return { h, m, s, done: false };
}

export default function MaintenanceScreen({ maintenance, onExpired }) {
  const [remainingMs, setRemainingMs] = useState(() => {
    if (!maintenance?.endsAt) return null;
    return Math.max(0, new Date(maintenance.endsAt).getTime() - Date.now());
  });

  useEffect(() => {
    if (!maintenance?.endsAt) {
      setRemainingMs(null);
      return undefined;
    }
    const target = new Date(maintenance.endsAt).getTime();
    const tick = () => {
      const diff = Math.max(0, target - Date.now());
      setRemainingMs(diff);
      if (diff <= 0) {
        onExpired?.();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [maintenance?.endsAt, onExpired]);

  const time = remainingMs !== null ? formatCountdown(remainingMs) : null;

  return (
    <div className="fixed inset-0 z-[9999] flex min-h-screen items-center justify-center overflow-y-auto bg-[#07070b] p-5 text-white">
      {/* Ambient glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-primary/20 blur-[130px]" />
        <div className="absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-secondary/20 blur-[130px]" />
      </div>

      <div className="relative w-full max-w-lg rounded-3xl border border-white/10 bg-white/[0.04] p-7 text-center shadow-2xl backdrop-blur-2xl sm:p-10">
        <div className="mx-auto mb-5 flex justify-center">
          <Logo3D size="sm" />
        </div>

        <div className="mx-auto mb-4 inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3.5 py-1.5 text-xs font-bold uppercase tracking-widest text-amber-300">
          <Wrench className="h-3.5 w-3.5 animate-pulse" />
          Website Updating
        </div>

        <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
          We&apos;re Upgrading ZenithFlix
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-textSub">
          {maintenance?.message || 'ZenithFlix is currently being updated with new improvements. Please check back shortly!'}
        </p>

        {time && (
          <div className="mt-7">
            <div className="mb-2 flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-textMuted">
              <Clock className="h-3.5 w-3.5 text-primaryLight" />
              Back Online In
            </div>
            <div className="mx-auto grid max-w-xs grid-cols-3 gap-2.5">
              {[
                { label: 'Hours', val: time.h },
                { label: 'Minutes', val: time.m },
                { label: 'Seconds', val: time.s },
              ].map((unit) => (
                <div key={unit.label} className="rounded-2xl border border-white/10 bg-black/50 py-3.5 shadow-inner">
                  <div className="font-mono text-2xl font-black tabular-nums text-white sm:text-3xl">
                    {unit.val}
                  </div>
                  <div className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-textMuted">
                    {unit.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-7 flex items-center justify-center gap-3">
          <button
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/[0.12]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Check Again
          </button>
        </div>

        <p className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-textMuted">
          <Sparkles className="h-3 w-3 text-primaryLight" />
          Auto-resumes live as soon as the upgrade finishes
        </p>
      </div>
    </div>
  );
}
