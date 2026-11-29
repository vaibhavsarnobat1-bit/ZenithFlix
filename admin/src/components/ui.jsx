import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

const TONES = {
  ACTIVE: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  APPROVED: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  RESOLVED: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  SUSPENDED: 'border-red-500/30 bg-red-500/15 text-red-300',
  REMOVED: 'border-red-500/30 bg-red-500/15 text-red-300',
  OPEN: 'border-amber-500/30 bg-amber-500/15 text-amber-300',
  HIDDEN: 'border-amber-500/30 bg-amber-500/15 text-amber-300',
  IN_REVIEW: 'border-sky-500/30 bg-sky-500/15 text-sky-300',
  ARCHIVED: 'border-white/15 bg-white/10 text-textSub',
  DISMISSED: 'border-white/15 bg-white/10 text-textMuted',
  SUPER_ADMIN: 'border-primary/40 bg-primary/15 text-rose-300',
  MODERATOR: 'border-secondary/40 bg-secondary/15 text-violet-300',
  SUPPORT: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
  USER: 'border-white/10 bg-white/5 text-textMuted',
};

export function StatusBadge({ value }) {
  const cls = TONES[value] || 'border-white/10 bg-white/5 text-textSub';
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${cls}`}>
      {value || '—'}
    </span>
  );
}

export function ErrorBanner({ message, onRetry }) {
  if (!message) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button onClick={onRetry} className="rounded-lg border border-red-400/30 px-3 py-1 text-xs font-semibold hover:bg-red-500/20">
          Retry
        </button>
      )}
    </div>
  );
}

export function SuccessBanner({ message, onClose }) {
  if (!message) return null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
      <div className="flex items-center gap-2">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onClose && (
        <button onClick={onClose} className="text-emerald-300/80 hover:text-white"><X className="h-4 w-4" /></button>
      )}
    </div>
  );
}

export function EmptyState({ title, description }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.07] bg-surface px-6 py-12 text-center">
      <Info className="h-8 w-8 text-textMuted/70" />
      <p className="mt-3 text-sm font-semibold text-white">{title}</p>
      {description && <p className="mt-1 max-w-md text-xs text-textMuted">{description}</p>}
    </div>
  );
}

export function LoadingRows({ count = 5 }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-14 animate-pulse rounded-xl border border-white/[0.05] bg-surfaceHigh" />
      ))}
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  tone = 'danger',
  requireReason = false,
  reasonLabel = 'Reason',
  reasonPlaceholder = 'Optional reason for audit log…',
  busy = false,
  onCancel,
  onConfirm,
}) {
  const [reason, setReason] = useState('');
  if (!open) return null;

  const btnCls =
    tone === 'danger'
      ? 'bg-red-600 hover:bg-red-500 text-white'
      : 'bg-primary hover:bg-primary/90 text-white';

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-surfaceHigh p-6 shadow-2xl">
        <h3 className="text-base font-bold text-white">{title}</h3>
        {description && <p className="mt-1.5 text-sm text-textSub">{description}</p>}

        {requireReason && (
          <div className="mt-4">
            <label className="block text-xs font-semibold uppercase tracking-wider text-textMuted">{reasonLabel}</label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder={reasonPlaceholder}
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-primary/60"
            />
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => { setReason(''); onCancel(); }}
            className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-textSub hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onConfirm(reason.trim())}
            className={`rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 ${btnCls}`}
          >
            {busy ? 'Processing…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function fmtDate(value) {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleString();
  } catch {
    return String(value);
  }
}
