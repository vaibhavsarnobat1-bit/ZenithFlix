import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, Radio, RefreshCw, Trophy } from 'lucide-react';
import { sports } from '../lib/api';
import { spring } from '../lib/motion';

const REFRESH_MS = 45000;

const STATE_STYLE = {
  live: 'border-red-500/40 bg-red-500/15 text-red-300',
  upcoming: 'border-white/15 bg-white/[0.06] text-textSub',
  finished: 'border-white/10 bg-white/[0.03] text-textMuted',
};

const STATE_LABEL = { live: 'LIVE', upcoming: 'Upcoming', finished: 'Result' };

function StatusChip({ status }) {
  const state = status?.state || 'upcoming';
  const pulse = state === 'live';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${STATE_STYLE[state] || STATE_STYLE.upcoming}`}>
      {pulse && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />}
      {STATE_LABEL[state] || 'Upcoming'}
    </span>
  );
}

function TeamRow({ team, sport }) {
  return (
    <div className="flex items-center gap-2.5">
      {sport === 'football' ? (
        team.logo ? (
          <img src={team.logo} alt="" loading="lazy" className="h-6 w-6 flex-shrink-0 object-contain" />
        ) : (
          <span className="grid h-6 w-6 flex-shrink-0 place-items-center rounded-full bg-white/[0.06] text-[10px] font-bold text-textMuted">
            {(team.short || team.name || '?').slice(0, 2).toUpperCase()}
          </span>
        )
      ) : (
        <span className="grid h-6 w-9 flex-shrink-0 place-items-center rounded-md bg-white/[0.06] text-[10px] font-bold text-textSub">
          {team.short || (team.name || '?').slice(0, 3).toUpperCase()}
        </span>
      )}
      <span className={`min-w-0 flex-1 truncate text-[13px] ${team.winner ? 'font-bold text-white' : 'font-semibold text-textMain'}`}>
        {team.name}
      </span>
      {team.score !== '' && team.score !== null && (
        <span className={`tabular text-[12.5px] ${team.winner ? 'font-bold text-white' : 'font-semibold text-textSub'}`}>{team.score}</span>
      )}
    </div>
  );
}

function MatchCard({ match, sport }) {
  const time = match.startTime
    ? new Date(match.startTime).toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '';
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={spring.soft}
      className={`rounded-2xl border bg-surface/70 p-3.5 ${match.status?.state === 'live' ? 'border-red-500/25 shadow-[0_0_24px_-12px_rgba(239,68,68,0.55)]' : 'border-white/[0.07]'}`}
    >
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-bold uppercase tracking-wide text-primaryLight">{match.series || match.league}</p>
          <p className="truncate text-[10.5px] text-textMuted">
            {[match.desc || match.status?.detail || match.status?.detail, match.venue].filter(Boolean).join(' · ')}
          </p>
        </div>
        <StatusChip status={match.status} />
      </div>

      <div className="space-y-2">
        <TeamRow team={match.home} sport={sport} />
        <TeamRow team={match.away} sport={sport} />
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2">
        <p className={`min-w-0 truncate text-[11.5px] ${match.status?.state === 'live' ? 'font-semibold text-red-300' : 'text-textSub'}`}>
          {match.status?.label || 'Scheduled'}
        </p>
        {time && <p className="flex-shrink-0 tabular text-[10.5px] text-textMuted">{time}</p>}
      </div>
    </motion.div>
  );
}

function Section({ title, emoji, icon: Icon, matches, error, loading, empty }) {
  return (
    <section className="mt-7">
      <div className="mb-3 flex items-center gap-2">
        <span className="text-lg leading-none">{emoji}</span>
        <h2 className="font-display text-[17px] font-bold text-white">{title}</h2>
        <span className="rounded-full bg-white/[0.06] px-2 py-0.5 tabular text-[10.5px] font-bold text-textMuted">{matches.length}</span>
        <Icon className="ml-auto h-3.5 w-3.5 text-textMuted" />
      </div>

      {error && (
        <div className="mb-3 flex items-start gap-2 rounded-xl border border-gold/30 bg-gold/[0.07] px-3 py-2 text-[12px] text-gold">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          <span>{title} feed is not answering right now. Tap refresh in a moment.</span>
        </div>
      )}

      {loading && matches.length === 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="shimmer h-[126px] rounded-2xl bg-surface" />
          ))}
        </div>
      ) : matches.length === 0 ? (
        <p className="rounded-2xl border border-white/[0.07] bg-white/[0.02] px-4 py-6 text-center text-[12.5px] text-textMuted">
          {empty}
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {matches.map((m) => (
            <MatchCard key={m.id} match={m} sport={title === 'Football' ? 'football' : 'cricket'} />
          ))}
        </div>
      )}
    </section>
  );
}

export default function Sports() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback((silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    sports
      .live()
      .then((res) => setData(res))
      .catch((e) => setError(e?.response?.data?.detail || e.message || 'Sports feed failed'))
      .finally(() => {
        setLoading(false);
        setRefreshing(false);
      });
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(() => load(true), REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  const liveCount = useMemo(
    () => [...(data?.cricket || []), ...(data?.football || [])].filter((m) => m.status?.state === 'live').length,
    [data]
  );

  const updated = data?.updatedAt
    ? new Date(data.updatedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div className="min-h-screen bg-background px-[4vw] pb-24 pt-[calc(var(--nav-h,94px)+18px)]">
      <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="mb-1 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-primary">
            <Radio className="h-3 w-3" /> Scores board
          </div>
          <h1 className="font-display text-[28px] font-extrabold tracking-tighter2 text-white sm:text-[34px]">Cricket &amp; Football</h1>
          <p className="mt-1.5 max-w-[64ch] text-[12.5px] leading-relaxed text-textSub">
            Live scores and results only. These cards do not play a stream — tap a match to see the public score page.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-xl border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-bold text-red-300">
            {liveCount} live now
          </span>
          <button
            onClick={() => load(true)}
            disabled={refreshing}
            className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-1.5 text-[11.5px] font-bold text-textSub transition-colors hover:border-primary/45 hover:text-white disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {updated && <p className="text-[11px] text-textMuted">Updated {updated} · auto-refresh every 45s</p>}

      {error && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-gold/30 bg-gold/[0.07] px-4 py-3 text-[12.5px] text-gold">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <span>Scores could not load: {error}</span>
        </div>
      )}

      <Section
        title="Cricket"
        emoji="🏏"
        icon={Trophy}
        matches={data?.cricket || []}
        error={data?.cricketError}
        loading={loading}
        empty="No cricket matches in the list right now."
      />

      <Section
        title="Football"
        emoji="⚽"
        icon={Trophy}
        matches={data?.football || []}
        error={data?.footballError}
        loading={loading}
        empty="No football matches on the board right now."
      />

      <p className="mt-8 text-center text-[11px] leading-relaxed text-textMuted">
        Scores from public cricket and football score feeds. No video stream is hosted or embedded on this page.
      </p>
    </div>
  );
}
