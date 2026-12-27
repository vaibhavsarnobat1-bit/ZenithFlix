import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import axios from 'axios';
import { CheckCircle2, Flag, Loader2, Send, X } from 'lucide-react';
import { API, getUserName } from '../lib/config';

const ISSUE_PRESETS = [
  'Video / Server not playing',
  'Audio / Dubbing issue',
  'Buffering or slow loading',
  'UI / Mobile layout bug',
  'Page or link error',
  'Other issue',
];

export default function GlobalReportButton() {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(ISSUE_PRESETS[0]);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const pageRef = `${location.pathname}${location.search}` || '/';

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const token = localStorage.getItem('token');
      await axios.post(
        `${API}/reports`,
        {
          targetType: 'CONTENT',
          targetId: pageRef.slice(0, 120),
          reason,
          details: details.trim()
            ? `[Page: ${pageRef}] ${details.trim()}`
            : `Reported from page: ${pageRef}`,
          reporterName: getUserName() || 'Visitor',
        },
        token ? { headers: { Authorization: `Bearer ${token}` } } : undefined
      );
      setDone(true);
      setDetails('');
      setTimeout(() => {
        setDone(false);
        setOpen(false);
      }, 1800);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not submit report. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => { setOpen(true); setError(''); setDone(false); }}
        title="Report Issue"
        aria-label="Report Issue"
        className="group fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-[80] flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/80 text-textSub shadow-cinema backdrop-blur-xl transition-all hover:w-auto hover:gap-1.5 hover:border-primary/50 hover:bg-primary/25 hover:px-3 hover:text-white active:scale-95"
      >
        <Flag className="h-3.5 w-3.5 flex-shrink-0 text-primaryLight" />
        <span className="hidden max-w-0 overflow-hidden whitespace-nowrap text-xs font-bold transition-all duration-200 group-hover:inline group-hover:max-w-[120px]">
          Report
        </span>
      </button>

      {open && (
        <div className="fixed inset-0 z-[120] grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/10 bg-[#11111a] p-5 shadow-2xl sm:p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-primary/20 text-primaryLight">
                  <Flag className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Report an Issue</h3>
                  <p className="font-mono text-[11px] text-textMuted">Page: {pageRef}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-textMuted hover:bg-white/[0.06] hover:text-white"
                aria-label="Close report dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {done ? (
              <div className="my-6 flex flex-col items-center gap-2 text-center">
                <CheckCircle2 className="h-10 w-10 text-emerald-400" />
                <p className="text-sm font-bold text-white">Report Sent to Admin!</p>
                <p className="text-xs text-textMuted">Thank you — our team can see it immediately.</p>
              </div>
            ) : (
              <form onSubmit={submit} className="mt-5 space-y-4">
                <div>
                  <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-textMuted">
                    What went wrong?
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {ISSUE_PRESETS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setReason(p)}
                        className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                          reason === p
                            ? 'border border-primary/50 bg-primary/20 text-white'
                            : 'border border-white/10 bg-white/[0.03] text-textSub hover:text-white'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-textMuted">
                    Extra Details (optional)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={800}
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    placeholder="Tell us what happened (movie name, server, or bug)..."
                    className="w-full rounded-2xl border border-white/10 bg-black/45 p-3 text-sm text-white outline-none focus:border-primary/60"
                  />
                </div>

                {error && (
                  <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                    {error}
                  </p>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-textSub hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-primary to-secondary px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                    Submit Report
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
