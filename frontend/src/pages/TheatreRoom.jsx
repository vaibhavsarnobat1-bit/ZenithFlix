import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft, Check, ChevronLeft, ChevronRight, Copy, Crown, Flag, Link2, MessageSquare, Monitor, Play,
  QrCode, RefreshCw, Search, Send, Share2, Users, Wifi, X,
} from 'lucide-react';
import Player from '../components/Player';
import NeedsBackend from '../components/NeedsBackend';
import { API, IMG, PUBLIC_WEB_ORIGIN, SOCKET_ORIGIN, mediaTypeOf, poster, printQualityOf, titleOf, yearOf } from '../lib/config';
import { DEFAULT_SERVER } from '../lib/providers';
import { matchesYouTubeSync } from '../lib/youtube';
import { partyRequest, roomCredentials, saveRoomCredentials, P2PRoomSocket } from '../lib/party';
import { copyText, partyInvite, validRoomId } from '../lib/invite';
import { tmdb } from '../lib/api';
import { item, spring, stagger } from '../lib/motion';
import { Badge, QualityBadge, SmartImage, toast } from '../components/ui';

const clock = (s) => {
  const s2 = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s2 / 3600);
  const m = Math.floor((s2 % 3600) / 60);
  const sec = String(s2 % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};
const seconds = (value, fallback = 0) => Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : fallback;
const sourceKey = (now) => now ? [now.type, now.tmdbId, now.youtubeKey, now.season, now.episode, now.provider].join(':') : 'idle';
const emptyRoom = () => ({ name: 'Theatre Room', hostId: null, isHost: false, users: [], nowPlaying: null, currentTime: 0, isPlaying: false, syncMode: null });
const emptyPlayback = () => ({ ready: false, currentTime: 0, isPlaying: false, buffering: false, blocked: false, error: null, measuredAt: 0 });
const errorText = (error, fallback) => typeof error === 'string' ? error : error?.message || error?.error || fallback;

function Avatar({ name = '?', isHost, size = 'sm' }) {
  const palette = ['from-ember-500 to-primary', 'from-violet-500 to-secondary', 'from-cyan-500 to-sky-600', 'from-amber-500 to-orange-600', 'from-lime-500 to-emerald-600'];
  const c = palette[(String(name).charCodeAt(0) || 0) % palette.length];
  const s = size === 'sm' ? 'h-8 w-8 text-[11px]' : 'h-10 w-10 text-xs';
  return (
    <div className={`relative grid ${s} flex-shrink-0 place-items-center rounded-full bg-gradient-to-br ${c} font-black text-white`}>
      {String(name)[0]?.toUpperCase() || 'G'}
      {isHost && (
        <span className="absolute -right-1 -top-1 grid h-3.5 w-3.5 place-items-center rounded-full bg-gold">
          <Crown className="h-2 w-2 text-black" />
        </span>
      )}
    </div>
  );
}

function Message({ msg, mine }) {
  if (msg.system) {
    return (
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="py-1 text-center text-[11px] font-semibold uppercase tracking-[0.14em] text-textMuted">
        {msg.message}
      </motion.p>
    );
  }
  return (
    <motion.div initial={{ opacity: 0, y: 8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={spring.snappy} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
      {!mine && <span className="mb-1 px-1 text-[10px] font-semibold text-textMuted">{msg.username}</span>}
      <div className={`max-w-[85%] break-words rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed ${mine ? 'rounded-tr-sm bg-ember-gradient text-white shadow-glow-sm' : 'rounded-tl-sm border border-white/[0.07] bg-white/[0.05] text-textMain'}`}>
        {msg.message}
      </div>
      <span className="mt-1 px-1 text-[9.5px] tabular text-textMuted/70">{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
    </motion.div>
  );
}

/** Full details + Top Billed cast + Seasons/Episodes list + Similar titles inside Watch Party (matches /watch page) */
function PartyTitleDetails({ now, joined, onSelectEpisode, onSelectTitle }) {
  const [details, setDetails] = useState(null);
  const [episodes, setEpisodes] = useState([]);
  const [similar, setSimilar] = useState([]);
  const [activeSeason, setActiveSeason] = useState(now?.season || 1);

  const type = now?.type === 'tv' ? 'tv' : 'movie';
  const id = now?.tmdbId;
  const currentSeason = now?.season || 1;
  const currentEpisode = now?.episode || 1;

  useEffect(() => {
    setActiveSeason(currentSeason);
  }, [id, currentSeason]);

  useEffect(() => {
    if (!id) {
      setDetails(null);
      setSimilar([]);
      return undefined;
    }
    let dead = false;
    setDetails(null);
    tmdb.details(type, id).then((d) => !dead && setDetails(d)).catch(() => {});
    tmdb.similar(type, id).then((r) => !dead && setSimilar((r || []).slice(0, 14))).catch(() => {});
    return () => { dead = true; };
  }, [type, id]);

  useEffect(() => {
    if (type !== 'tv' || !id) {
      setEpisodes([]);
      return undefined;
    }
    let dead = false;
    tmdb.season(id, activeSeason).then((d) => !dead && setEpisodes(d?.episodes || [])).catch(() => !dead && setEpisodes([]));
    return () => { dead = true; };
  }, [type, id, activeSeason]);

  if (!id || !details) return null;

  const seasonCount = Math.max(1, details.number_of_seasons || 1);

  return (
    <div className="mt-4 space-y-6 pb-8">
      {/* Meta + Overview + Genres */}
      <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 sm:p-5">
        <div className="mb-2.5 flex flex-wrap items-center gap-2">
          <QualityBadge quality={printQualityOf(details)} />
          {details.status && <Badge tone="muted">{details.status}</Badge>}
          {yearOf(details) && <span className="text-[12px] tabular text-textMuted">{yearOf(details)}</span>}
          {details.vote_average ? <span className="text-[12px] font-bold tabular text-gold">{details.vote_average.toFixed(1)} ★</span> : null}
        </div>
        <h2 className="font-display text-lg font-extrabold text-white sm:text-xl">{titleOf(details)}</h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-textSub">
          {(details.overview || '').trim() || 'No synopsis available yet.'}
        </p>
        {(details.genres || []).length > 0 && (
          <div className="mt-3.5 flex flex-wrap gap-2">
            {details.genres.map((g) => (
              <span
                key={g.id}
                className="rounded-full border border-white/10 bg-white/[0.035] px-3 py-1 text-[11px] font-semibold text-textSub"
              >
                {g.name}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Top Billed Cast */}
      {details.credits?.cast?.length > 0 && (
        <div>
          <h3 className="mb-3 text-[10.5px] font-bold uppercase tracking-[0.2em] text-textMuted">Top billed</h3>
          <div className="no-scrollbar flex w-full gap-3 overflow-x-auto pb-1">
            {details.credits.cast.slice(0, 14).map((c) => (
              <div key={c.id} className="w-[84px] flex-shrink-0 text-center">
                <div className="h-[84px] w-[84px] overflow-hidden rounded-2xl border border-white/10 bg-surface">
                  <SmartImage
                    src={c.profile_path ? `${IMG.face}${c.profile_path}` : null}
                    alt={c.name}
                    className="h-full w-full rounded-2xl"
                    fallbackLabel={c.name?.[0]}
                    loading="lazy"
                  />
                </div>
                <p className="mt-1.5 line-clamp-2 text-[10.5px] font-semibold leading-tight text-textMain">{c.name}</p>
                <p className="mt-0.5 line-clamp-1 text-[10px] text-textMuted">{c.character}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Seasons & Full Episodes List (for TV / Series) */}
      {type === 'tv' && (
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h3 className="font-display text-[16px] font-bold text-white">Episodes</h3>
            <div className="no-scrollbar ml-auto flex gap-1.5 overflow-x-auto">
              {Array.from({ length: seasonCount }, (_, i) => i + 1).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setActiveSeason(s)}
                  className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-[12px] font-bold transition-colors ${
                    s === activeSeason
                      ? 'border-primary/50 bg-primary/20 text-white'
                      : 'border-white/10 bg-white/[0.03] text-textMuted hover:text-white'
                  }`}
                >
                  Season {s}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            {episodes.map((e) => {
              const isCurrent = activeSeason === currentSeason && e.episode_number === currentEpisode;
              return (
                <button
                  key={e.id}
                  type="button"
                  disabled={!joined}
                  onClick={() => onSelectEpisode(activeSeason, e.episode_number)}
                  className={`group flex w-full gap-3 rounded-2xl border p-2.5 text-left transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                    isCurrent
                      ? 'border-primary/50 bg-primary/[0.1] shadow-glow-sm'
                      : 'border-white/[0.07] bg-white/[0.025] hover:border-white/20 hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="relative aspect-video w-[130px] flex-shrink-0 overflow-hidden rounded-xl sm:w-[175px]">
                    <SmartImage
                      src={poster(e.still_path, 'still')}
                      alt={e.name}
                      className="h-full w-full rounded-xl"
                      fallbackLabel={`E${e.episode_number}`}
                      loading="lazy"
                    />
                    <span
                      className={`absolute inset-0 grid place-items-center bg-black/55 transition-opacity ${
                        isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      <Play className="h-6 w-6 fill-white text-white" />
                    </span>
                  </div>
                  <div className="min-w-0 flex-1 py-0.5">
                    <div className="flex items-baseline gap-2">
                      <span className="tabular text-[12px] font-extrabold text-textMuted">{e.episode_number}</span>
                      <span className={`truncate text-[13.5px] font-bold ${isCurrent ? 'text-primaryLight' : 'text-white'}`}>
                        {e.name}
                      </span>
                      {e.runtime ? <span className="ml-auto tabular text-[10.5px] text-textMuted">{e.runtime}m</span> : null}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-textSub">{e.overview}</p>
                    <div className="mt-1.5 flex items-center gap-2 text-[10.5px] tabular text-textMuted">
                      {e.air_date}
                      {e.vote_average ? <span className="text-gold">{e.vote_average.toFixed(1)} ★</span> : null}
                      {isCurrent && <Badge tone="ember">Now playing</Badge>}
                    </div>
                  </div>
                </button>
              );
            })}
            {!episodes.length && (
              <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-5 text-center text-sm text-textMuted">
                No episodes listed for season {activeSeason} yet.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Similar titles to switch easily */}
      {similar.length > 0 && (
        <div>
          <h3 className="mb-3 font-display text-[15px] font-bold text-white">More like this</h3>
          <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
            {similar.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={!joined}
                onClick={() => onSelectTitle({ ...m, media_type: m.media_type || type })}
                className="group w-[112px] flex-shrink-0 overflow-hidden rounded-xl border border-white/[0.08] bg-surface text-left transition-colors hover:border-primary/50 disabled:opacity-50"
              >
                <div className="aspect-[2/3]">
                  <SmartImage
                    src={poster(m.poster_path, 'poster')}
                    alt={titleOf(m)}
                    className="h-full w-full"
                    fallbackLabel={titleOf(m)}
                    imgClassName="object-cover transition-transform duration-300 group-hover:scale-105"
                    loading="lazy"
                  />
                </div>
                <p className="truncate px-1.5 pt-1.5 text-[11px] font-semibold text-textMain">{titleOf(m)}</p>
                <p className="truncate px-1.5 pb-1.5 text-[9.5px] text-textMuted">{yearOf(m) || '—'}</p>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Search-and-queue drawer, available inside the room. */
function QueuePanel({ onClose, onPick }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const deb = useRef(null);

  useEffect(() => {
    let active = true;
    clearTimeout(deb.current);
    setBusy(true);
    deb.current = setTimeout(() => {
      const run = q.trim().length >= 2 ? tmdb.search(q) : tmdb.feed('trending_day');
      run
        .then((r) => active && setRows((r || []).slice(0, 14)))
        .catch(() => active && setRows([]))
        .finally(() => active && setBusy(false));
    }, q.trim() ? 300 : 0);
    return () => { active = false; clearTimeout(deb.current); };
  }, [q]);

  return (
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={spring.soft}
      className="max-h-[42dvh] flex-shrink-0 overflow-y-auto border-b border-white/[0.08] bg-[#090a11]/95 backdrop-blur-xl"
    >
      <div className="mx-auto max-w-[1500px] px-4 py-3">
        <div className="flex items-center gap-2.5 rounded-xl border border-white/12 bg-black/60 px-3 py-2.5">
          {busy ? (
            <span className="h-4 w-4 flex-shrink-0 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          ) : (
            <Search className="h-4 w-4 flex-shrink-0 text-primaryLight" />
          )}
          <input
            autoFocus
            type="search"
            aria-label="Search for a title"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search a movie or series to play in this room…"
            className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-textMuted/60"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-textMuted transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Close title search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-2 mt-2.5 text-[10px] font-bold uppercase tracking-[0.18em] text-textMuted">
          {q.trim().length >= 2 ? 'Search results' : 'Trending now'}
        </p>

        <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
          {rows.map((m) => (
            <button
              key={`${m.media_type}-${m.id}`}
              type="button"
              onClick={() => onPick(m)}
              className="group w-[96px] flex-shrink-0 overflow-hidden rounded-xl border border-white/[0.08] bg-surface text-left transition-colors hover:border-primary/60"
            >
              <div className="aspect-[2/3]">
                <SmartImage
                  src={poster(m.poster_path, 'face')}
                  alt={titleOf(m)}
                  className="h-full w-full"
                  fallbackLabel={titleOf(m)}
                  imgClassName="object-cover transition-transform duration-300 group-hover:scale-105"
                />
              </div>
              <p className="truncate px-1.5 pt-1.5 text-[10.5px] font-semibold text-textMain">{titleOf(m)}</p>
              <p className="truncate px-1.5 pb-1.5 text-[9px] uppercase tracking-wide text-textMuted">
                {mediaTypeOf(m) === 'tv' ? 'Series' : 'Film'} · {yearOf(m)}
              </p>
            </button>
          ))}
          {!rows.length && !busy && <p className="py-4 text-xs text-textMuted">Nothing found for “{q}”.</p>}
        </div>
      </div>
    </motion.div>
  );
}

/** Invite Modal with Room Code, QR Code, Copy Link and native Share */
function InviteModal({ roomId, roomName, invite, copied, inviteError, onCopy, onShare, onClose }) {
  const [codeCopied, setCodeCopied] = useState(false);
  const qrSrc = invite?.url
    ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=10&bgcolor=ffffff&color=000000&data=${encodeURIComponent(invite.url)}`
    : null;

  const copyCode = async () => {
    try {
      await copyText(roomId);
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 1800);
    } catch { /* ignore */ }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-[10050] grid place-items-center bg-black/75 p-4 backdrop-blur-md"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 8 }}
        transition={spring.soft}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm overflow-hidden rounded-3xl border border-white/12 bg-[#0b0d14] shadow-cinema"
      >
        <div className="h-[3px] bg-ember-gradient" />
        <div className="p-5 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">Invite Friends</p>
              <h3 className="mt-0.5 font-display text-lg font-extrabold text-white">{roomName}</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invite modal"
              className="rounded-xl border border-white/10 p-1.5 text-textMuted transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* QR Code */}
          {qrSrc && (
            <div className="mx-auto mb-4 flex w-fit flex-col items-center rounded-2xl bg-white p-2.5 shadow-lift">
              <img
                src={qrSrc}
                alt={`QR code to join room ${roomId}`}
                className="h-44 w-44 rounded-lg"
                loading="eager"
              />
            </div>
          )}
          <p className="mb-4 text-center text-[11.5px] text-textMuted">
            Scan QR code with phone camera to join directly
          </p>

          {/* Room Code */}
          <div className="mb-4 flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/50 px-4 py-2.5">
            <div>
              <p className="text-[9.5px] font-bold uppercase tracking-[0.18em] text-textMuted">Room Code</p>
              <p className="font-display text-xl font-extrabold tracking-[0.24em] text-white">{roomId}</p>
            </div>
            <button
              type="button"
              onClick={copyCode}
              className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-white/[0.12]"
            >
              {codeCopied ? <Check className="h-3.5 w-3.5 text-lime" /> : <Copy className="h-3.5 w-3.5" />}
              {codeCopied ? 'Copied' : 'Copy'}
            </button>
          </div>

          {/* Action buttons */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onCopy}
              disabled={!invite.url}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] py-2.5 text-xs font-bold text-white transition-colors hover:bg-white/[0.1] disabled:opacity-40"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-lime" /> : <Link2 className="h-3.5 w-3.5" />}
              {copied ? 'Link Copied!' : 'Copy Link'}
            </button>
            <button
              type="button"
              onClick={onShare}
              disabled={!invite.url}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-ember-gradient py-2.5 text-xs font-bold text-white shadow-glow-sm transition-all hover:brightness-110 disabled:opacity-40"
            >
              <Share2 className="h-3.5 w-3.5" />
              Share
            </button>
          </div>

          {!invite.isPublic && invite.reason && (
            <p className="mt-3 text-center text-[11px] text-gold">{invite.reason}</p>
          )}
          {inviteError && (
            <p role="alert" className="mt-2 text-center text-[11px] text-gold">{inviteError}</p>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

/**
 * A theatre is a WebSocket, and a WebSocket is a process that never sleeps.
 * This build has no such backend configured, so the honest answer is to say so
 * and point at the watch-together link, which needs nothing but the two phones.
 * The wrapper exists so the guard never sits between React and its hooks.
 */
export default function TheatreRoom() {
  return <TheatreRoomInner />;
}

function TheatreRoomInner() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  // Invitations identify an existing room only. Never seed media from query strings.
  const [username] = useState(() => {
    try {
      const saved = roomCredentials(roomId);
      if (saved?.username) return saved.username;
    } catch { /* ignore */ }
    try {
      const user = JSON.parse(localStorage.getItem('user') || 'null');
      if (user?.username) return user.username;
    } catch { /* Guests do not need browser storage. */ }
    return `Guest-${Math.floor(Math.random() * 9000 + 1000)}`;
  });
  const [room, setRoom] = useState(emptyRoom);
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState('joining');
  const [joinError, setJoinError] = useState('');
  const [actionError, setActionError] = useState('');
  const [pending, setPending] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [showChat, setShowChat] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 768);
  const [showInvite, setShowInvite] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentMessage, setRecentMessage] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [chatHovered, setChatHovered] = useState(false);
  const [tab, setTab] = useState('chat');
  const [showQueue, setShowQueue] = useState(false);
  const [copied, setCopied] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [sync, setSync] = useState(null);
  const [playback, setPlayback] = useState(emptyPlayback);
  const [drift, setDrift] = useState(null);
  const [hostMeasured, setHostMeasured] = useState(false);
  const [hostSyncPending, setHostSyncPending] = useState(false);
  const hostSyncTargetRef = useRef(null);
  const [seekTime, setSeekTime] = useState('0');
  const [stream, setStream] = useState(null);
  const [legacyPreview, setLegacyPreview] = useState(false);
  const [moderatedError, setModeratedError] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Inappropriate content');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const socketRef = useRef(null);
  const roomRef = useRef(room);
  const isHostRef = useRef(false);
  const joinedRef = useRef(false);
  const hasJoinedRef = useRef(false);
  const leavingRef = useRef(false);
  const joinAttemptRef = useRef(0);
  const joinRef = useRef(null);
  const stateVersionRef = useRef(0);
  const pendingRef = useRef(null);
  const nonceRef = useRef(0);
  const lastControlRef = useRef(null);
  const playbackRef = useRef(playback);
  const timeRef = useRef(0);
  const playingRef = useRef(false);
  const sourceKeyRef = useRef('idle');
  const hostMeasuredRef = useRef(false);
  const lastReportRef = useRef(0);
  const lastRoleRef = useRef(null);
  const copyTimerRef = useRef(null);
  const streamRef = useRef(null);
  const screenRef = useRef(null);
  const endRef = useRef(null);
  const chatToggleRef = useRef(null);
  const railCloseRef = useRef(null);
  const now = room.nowPlaying;
  const playerKey = sourceKey(now);
  const drivable = now?.provider === 'trailer';
  const joined = status === 'joined' && connected;
  const canHost = joined && room.isHost && !pending && !leaving;
  const tv = now?.type === 'tv';
  const invite = useMemo(() => partyInvite(roomId, window.location.origin, PUBLIC_WEB_ORIGIN), [roomId]);

  const resetTelemetry = useCallback(() => {
    playbackRef.current = emptyPlayback();
    timeRef.current = 0;
    playingRef.current = false;
    hostMeasuredRef.current = false;
    lastReportRef.current = 0;
    lastRoleRef.current = null;
    hostSyncTargetRef.current = null;
    setHostSyncPending(false);
    setPlayback(emptyPlayback());
    setHostMeasured(false);
    setDrift(null);
  }, []);

  const queueSync = useCallback((state, action = 'snapshot') => {
    if (roomRef.current.nowPlaying?.provider !== 'trailer') return;
    if (isHostRef.current) {
      hostSyncTargetRef.current = { currentTime: state.currentTime, isPlaying: state.isPlaying };
      setHostSyncPending(true);
    }
    setSync({ action, currentTime: state.currentTime, isPlaying: state.isPlaying, syncMode: state.syncMode, nonce: ++nonceRef.current });
  }, []);

  const applySnapshot = useCallback((state, reset = false) => {
    if (!state || typeof state !== 'object') return;
    const previous = roomRef.current;
    const next = {
      name: state.name || 'Theatre Room',
      hostId: state.hostId ?? null,
      isHost: socketRef.current?.isP2P
        ? Boolean(socketRef.current?.isHost ?? state.isHost)
        : (state.hostId ? state.hostId === socketRef.current?.id : Boolean(state.isHost)),
      users: Array.isArray(state.users) ? state.users : [],
      nowPlaying: state.nowPlaying || null,
      currentTime: seconds(state.currentTime),
      isPlaying: Boolean(state.isPlaying),
      syncMode: state.syncMode ?? null,
    };
    const key = sourceKey(next.nowPlaying);
    const needsSync = reset || key !== sourceKeyRef.current || previous.hostId !== next.hostId;
    if (needsSync) resetTelemetry();
    sourceKeyRef.current = key;
    roomRef.current = next;
    isHostRef.current = next.isHost;
    stateVersionRef.current += 1;
    setRoom(next);
    if (next.nowPlaying?.provider === 'trailer') {
      const measured = playbackRef.current;
      if (needsSync || !measured.ready || (!measured.buffering && !measured.blocked && measured.ready &&
          (Math.abs(measured.currentTime - next.currentTime) > 2 || measured.isPlaying !== next.isPlaying))) queueSync(next);
    } else setSync(null);
  }, [queueSync, resetTelemetry]);

  const applyTitle = useCallback((payload) => {
    if (payload?.state) return applySnapshot(payload.state);
    const title = payload && Object.prototype.hasOwnProperty.call(payload, 'nowPlaying') ? payload.nowPlaying : payload;
    const next = {
      ...roomRef.current,
      nowPlaying: title || null,
      currentTime: seconds(payload?.currentTime, roomRef.current.currentTime),
      isPlaying: typeof payload?.isPlaying === 'boolean' ? payload.isPlaying : roomRef.current.isPlaying,
      syncMode: payload?.syncMode ?? roomRef.current.syncMode,
    };
    applySnapshot(next, true);
  }, [applySnapshot]);

  const applySource = useCallback((payload) => {
    if (payload?.state) return applySnapshot(payload.state, true);
    if (payload && Object.prototype.hasOwnProperty.call(payload, 'nowPlaying')) return applyTitle(payload);
    if (!roomRef.current.nowPlaying || !payload?.provider) return;
    applyTitle({ ...payload, nowPlaying: { ...roomRef.current.nowPlaying, provider: payload.provider } });
  }, [applySnapshot, applyTitle]);

  const applyControl = useCallback((payload) => {
    if (!payload) return;
    if (payload.nonce != null && payload.nonce === lastControlRef.current) return;
    lastControlRef.current = payload.nonce ?? null;
    const previous = roomRef.current;
    const next = {
      ...previous,
      currentTime: seconds(payload.currentTime, previous.currentTime),
      isPlaying: typeof payload.isPlaying === 'boolean' ? payload.isPlaying : payload.action === 'play' ? true : payload.action === 'pause' ? false : previous.isPlaying,
      syncMode: payload.syncMode ?? previous.syncMode,
    };
    roomRef.current = next;
    stateVersionRef.current += 1;
    setRoom(next);
    // Opaque embeds receive a shared cue, never an iframe playback command.
    queueSync(next, payload.action || 'snapshot');
  }, [queueSync]);

  const receiveHostSync = useCallback((payload) => {
    if (!joinedRef.current || isHostRef.current || roomRef.current.nowPlaying?.provider !== 'trailer') return;
    if (!Number.isFinite(payload?.currentTime) || payload.currentTime < 0) return;
    const next = {
      ...roomRef.current,
      currentTime: payload.currentTime,
      isPlaying: typeof payload.isPlaying === 'boolean' ? payload.isPlaying : roomRef.current.isPlaying,
      syncMode: payload.syncMode ?? roomRef.current.syncMode,
    };
    roomRef.current = next;
    stateVersionRef.current += 1;
    setRoom(next);
    hostMeasuredRef.current = true;
    setHostMeasured(true);
    const measured = playbackRef.current;
    if (!measured.ready || measured.buffering || measured.blocked || measured.error || Date.now() - measured.measuredAt > 2000) {
      setDrift(null);
      return;
    }
    const difference = Math.abs(next.currentTime - timeRef.current);
    setDrift(difference);
    if (difference > 2 || next.isPlaying !== playingRef.current) queueSync(next);
  }, [queueSync]);

  useEffect(() => {
    let active = true;
    hasJoinedRef.current = false;
    joinedRef.current = false;
    leavingRef.current = false;
    isHostRef.current = false;
    lastControlRef.current = null;
    roomRef.current = emptyRoom();
    sourceKeyRef.current = 'idle';
    setRoom(emptyRoom());
    setSync(null);
    setConnected(false);
    setMessages([]);
    setJoinError('');
    setActionError('');
    setPending(false);
    setLeaving(false);
    setShowQueue(false);
    resetTelemetry();
    if (!validRoomId(roomId)) {
      setStatus('error');
      setJoinError('This invitation has an invalid room ID. Ask the host for a new invite, or create a new party.');
      return undefined;
    }
    setStatus('joining');
    let sock;
    if (SOCKET_ORIGIN && typeof window !== 'undefined' && !window.location.hostname.includes('vercel.app')) {
      sock = io(SOCKET_ORIGIN, { transports: ['websocket', 'polling'], autoConnect: false });
    } else {
      sock = new P2PRoomSocket(roomId, username);
    }
    socketRef.current = sock;
    const join = async () => {
      if (!active || !sock.connected || leavingRef.current) return;
      const attempt = ++joinAttemptRef.current;
      joinedRef.current = false;
      isHostRef.current = false;
      setStatus(hasJoinedRef.current ? 'reconnecting' : 'joining');
      setJoinError('');
      resetTelemetry();
      let saved = roomCredentials(roomId) || {};
      const payload = { roomId, username };
      if (typeof saved.hostToken === 'string') payload.hostToken = saved.hostToken;
      if (typeof saved.resumeToken === 'string') payload.resumeToken = saved.resumeToken;
      try {
        let result;
        try {
          result = await partyRequest(sock, 'join_room', payload);
        } catch (error) {
          if (error.code !== 'INVALID_HOST_TOKEN' && error.code !== 'INVALID_RESUME_TOKEN') throw error;
          if (!active || attempt !== joinAttemptRef.current || !sock.connected || leavingRef.current) return;
          delete payload.hostToken;
          delete saved.hostToken;
          if (error.code === 'INVALID_RESUME_TOKEN') {
            delete payload.resumeToken;
            delete saved.resumeToken;
          }
          saveRoomCredentials(roomId, saved);
          result = await partyRequest(sock, 'join_room', payload);
        }
        if (!active || attempt !== joinAttemptRef.current || !sock.connected || leavingRef.current) return;
        if (!result.state) throw new Error('The party server returned no room state. Please retry.');
        saveRoomCredentials(roomId, { ...saved, resumeToken: result.resumeToken });
        // Rejoining always replaces stale title, source, time and host ownership.
        applySnapshot(result.state, true);
        joinedRef.current = true;
        hasJoinedRef.current = true;
        setStatus('joined');
      } catch (error) {
        if (!active || attempt !== joinAttemptRef.current || leavingRef.current) return;
        joinedRef.current = false;
        isHostRef.current = false;
        setStatus('error');
        setJoinError(errorText(error, 'Unable to join this party. The invitation may have expired.'));
      }
    };
    joinRef.current = join;
    sock.on('connect', () => { setConnected(true); join(); });
    sock.on('disconnect', () => {
      if (!active || leavingRef.current) return;
      joinAttemptRef.current += 1;
      joinedRef.current = false;
      isHostRef.current = false;
      pendingRef.current = null;
      setPending(false);
      setConnected(false);
      setStatus(hasJoinedRef.current ? 'reconnecting' : 'joining');
      setJoinError('Connection lost. Trying to rejoin the party…');
      resetTelemetry();
    });
    sock.on('connect_error', () => {
      if (!active || leavingRef.current) return;
      setConnected(false);
      setStatus('error');
      setJoinError('Cannot reach the party server. Check your connection and the backend address, then retry.');
    });
    sock.on('room_state', (state) => { if (active && sock.connected && !leavingRef.current) applySnapshot(state, !joinedRef.current); });
    sock.on('update_users', (list) => {
      const users = Array.isArray(list) ? list : list?.users;
      if (!Array.isArray(users)) return;
      roomRef.current = { ...roomRef.current, users };
      setRoom(roomRef.current);
    });
    sock.on('receive_message', (message) => {
      setMessages((previous) => [...previous, message]);
      setUnreadCount((c) => c + 1);
      setRecentMessage(message);
      setTimeout(() => {
        setRecentMessage((prev) => (prev?.id === message.id ? null : prev));
      }, 5000);
    });
    sock.on('now_playing', applyTitle);
    sock.on('source_changed', applySource);
    sock.on('party_control', applyControl);
    sock.on('host_sync', receiveHostSync);
    sock.on('force_sync', receiveHostSync);
    sock.on('new_host', () => {
      // The following room_state is authoritative. Keep the old hostId until
      // it arrives so promotion forces a sync before new-host telemetry sends.
      isHostRef.current = false;
      resetTelemetry();
    });
    sock.on('party_error', (error) => {
      if (error.event !== 'join_room') setActionError(errorText(error, 'The party request was rejected.'));
    });
    sock.on('session_replaced', () => {
      sock.disconnect();
      joinedRef.current = false;
      setConnected(false);
      setStatus('error');
      setJoinError('This session resumed on another connection. Retry only if you want to resume it here.');
    });
    sock.on('user_joined', ({ username: name }) => { if (joinedRef.current && name !== username) toast(`${name} joined`); });
    sock.on('group_moderated', (payload) => {
      if (payload?.roomId === roomId && payload?.status && payload.status !== 'APPROVED') {
        setModeratedError(`This watch party was ${payload.status.toLowerCase()} by a moderator${payload.reason ? `: ${payload.reason}` : '.'}`);
      }
    });

    // Check backend group moderation status on mount
    fetch(`${API}/groups/${encodeURIComponent(roomId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.group && data.group.status !== 'APPROVED') {
          setModeratedError(`This watch party is ${data.group.status.toLowerCase()}${data.group.moderationReason ? `: ${data.group.moderationReason}` : '.'}`);
        }
      })
      .catch(() => {});

    sock.connect();
    return () => {
      active = false;
      joinAttemptRef.current += 1;
      joinedRef.current = false;
      isHostRef.current = false;
      pendingRef.current = null;
      joinRef.current = null;
      socketRef.current = null;
      // An incidental disconnect retains the saved resume token.
      sock.removeAllListeners();
      sock.disconnect();
    };
  }, [roomId, username, applySnapshot, applyTitle, applySource, applyControl, receiveHostSync, resetTelemetry]);

  const onPlaybackStatus = useCallback((reported) => {
    if (playerKey !== sourceKeyRef.current || roomRef.current.nowPlaying?.provider !== 'trailer' || pendingRef.current?.sourceChange) return;
    const currentTime = reported?.currentTime;
    const ready = reported?.ready === true && Number.isFinite(currentTime) && currentTime >= 0 && typeof reported.isPlaying === 'boolean';
    const measured = {
      ready,
      currentTime: ready ? currentTime : 0,
      isPlaying: ready && reported.isPlaying,
      buffering: Boolean(reported?.buffering),
      blocked: Boolean(reported?.blocked),
      error: reported?.error ? errorText(reported.error, `Playback error: ${reported.error}`) : null,
      measuredAt: ready ? Date.now() : 0,
    };
    const changed = measured.isPlaying !== playingRef.current || measured.buffering !== playbackRef.current.buffering || measured.ready !== playbackRef.current.ready;
    playbackRef.current = measured;
    timeRef.current = measured.currentTime;
    playingRef.current = measured.isPlaying;
    setPlayback(measured);
    const sock = socketRef.current;
    if (!joinedRef.current || !sock?.connected || leavingRef.current || !ready || measured.blocked || measured.error) {
      setDrift(null);
      return;
    }
    if (isHostRef.current && hostSyncTargetRef.current) {
      if (!matchesYouTubeSync(measured, hostSyncTargetRef.current)) return;
      hostSyncTargetRef.current = null;
      setHostSyncPending(false);
    }
    if (!isHostRef.current && hostMeasuredRef.current && !measured.buffering) setDrift(Math.abs(roomRef.current.currentTime - currentTime));
    else setDrift(null);
    const role = isHostRef.current ? 'host' : 'member';
    const interval = isHostRef.current ? 500 : 3000;
    if (lastRoleRef.current !== role || (isHostRef.current && changed) || Date.now() - lastReportRef.current >= interval) {
      lastRoleRef.current = role;
      lastReportRef.current = Date.now();
      if (isHostRef.current) {
        sock.emit('sync_state', { roomId, currentTime, isPlaying: measured.isPlaying, syncMode: roomRef.current.syncMode });
      } else {
        sock.emit('report_drift', { roomId, clientTime: currentTime, buffering: measured.buffering });
      }
    }
  }, [playerKey, roomId]);

  const requestHost = useCallback(async (event, payload) => {
    const sock = socketRef.current;
    // In P2P mode: anyone joined can send host commands (the room is P2P, host state is local)
    const isP2P = sock?.isP2P === true;
    if (!joinedRef.current || !sock?.connected || (!isHostRef.current && !isP2P) || leavingRef.current) {
      setActionError('Only the joined, connected host can change the party.');
      return null;
    }
    if (pendingRef.current) return null;
    const request = { sourceChange: event === 'select_title' || event === 'change_source' };
    const attempt = joinAttemptRef.current;
    const version = stateVersionRef.current;
    pendingRef.current = request;
    setPending(true);
    setActionError('');
    if (request.sourceChange) resetTelemetry();
    try {
      const result = await partyRequest(sock, event, { ...payload, roomId });
      if (socketRef.current !== sock || !sock.connected || !joinedRef.current || (!isHostRef.current && !sock.isP2P) || attempt !== joinAttemptRef.current || leavingRef.current) return null;
      if (result.state) applySnapshot(result.state);
      else if (result.control) applyControl(result.control);
      else if (stateVersionRef.current === version) {
        // Only an acknowledged request may supply a fallback when no broadcast arrived.
        if (event === 'party_control') applyControl(result.action ? result : payload);
        if (event === 'select_title') applyTitle({ nowPlaying: payload.nowPlaying });
        if (event === 'change_source') applySource(payload);
      }
      return result;
    } catch (error) {
      if (socketRef.current === sock && attempt === joinAttemptRef.current && !leavingRef.current) setActionError(errorText(error, 'The party request failed. Please retry.'));
      return null;
    } finally {
      if (pendingRef.current === request) { pendingRef.current = null; setPending(false); }
    }
  }, [roomId, applySnapshot, applyControl, applyTitle, applySource, resetTelemetry]);

  const control = useCallback((action, target) => {
    const state = roomRef.current;
    const measured = playbackRef.current;
    const hasMeasurement = state.nowPlaying?.provider === 'trailer' && measured.ready && !measured.error && !measured.blocked;
    const currentTime = target == null
      ? hasMeasurement ? timeRef.current : state.currentTime
      : seconds(target, state.currentTime);
    const wasPlaying = hasMeasurement ? playingRef.current : state.isPlaying;
    return requestHost('party_control', {
      action, currentTime,
      isPlaying: action === 'play' ? true : action === 'pause' ? false : wasPlaying,
      syncMode: state.syncMode,
    });
  }, [requestHost]);

  const restart = async () => {
    if (!await control('seek', 0)) return;
    if (!await control('play', 0)) return;
    toast(roomRef.current.nowPlaying?.provider === 'trailer' ? 'Trailer restart acknowledged; playback must be confirmed by the player.' : 'Restart cue shared. Restart playback manually in your own player.');
  };
  const pickTitle = async (movie) => {
    const result = await requestHost('select_title', { nowPlaying: {
      type: mediaTypeOf(movie), tmdbId: movie.id, title: titleOf(movie), season: 1, episode: 1,
      provider: roomRef.current.nowPlaying?.provider === 'trailer' ? DEFAULT_SERVER : roomRef.current.nowPlaying?.provider || DEFAULT_SERVER, youtubeKey: null, poster: movie.poster_path,
    } });
    if (result) setShowQueue(false);
  };
  const retry = () => {
    if (leavingRef.current || !validRoomId(roomId)) return;
    setJoinError('');
    setStatus(hasJoinedRef.current ? 'reconnecting' : 'joining');
    if (socketRef.current?.connected) joinRef.current?.();
    else socketRef.current?.connect();
  };
  const leave = async (destination = '/') => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    setLeaving(true);
    joinAttemptRef.current += 1;
    let released = false;
    try {
      if (socketRef.current?.connected) {
        await partyRequest(socketRef.current, 'leave_room', { roomId });
        released = true;
      }
    } catch (error) {
      toast(errorText(error, 'Could not confirm departure with the server.'));
    } finally {
      // A failed/offline departure retains the resume bearer rather than leaking
      // an unreachable membership that still counts against room capacity.
      if (released && validRoomId(roomId)) saveRoomCredentials(roomId, {});
      joinedRef.current = false;
      socketRef.current?.disconnect();
      navigate(destination);
    }
  };
  const send = (event) => {
    event.preventDefault();
    if (!draft.trim() || !joinedRef.current || !socketRef.current?.connected || leavingRef.current) return;
    socketRef.current.emit('send_message', { roomId, username, message: draft.trim() });
    setDraft('');
  };
  const copyInvite = async () => {
    setInviteError('');
    try {
      await copyText(invite.url);
      setCopied(true);
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      setInviteError(errorText(error, 'Clipboard unavailable. Select and copy the displayed URL.'));
    }
  };
  const shareInvite = async () => {
    setInviteError('');
    if (!invite.isPublic || !navigator.share) return copyInvite();
    try {
      await navigator.share({ title: room.name, text: 'Join my ZenithFlix watch party', url: invite.url });
    } catch (error) {
      if (error?.name === 'AbortError') return;
      await copyInvite();
    }
  };

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [messages]);
  useEffect(() => { if (!canHost) setShowQueue(false); }, [canHost]);
  useEffect(() => {
    if (!showChat) return undefined;
    if (window.innerWidth < 640) railCloseRef.current?.focus();
    const escape = (event) => {
      if (event.key === 'Escape') { setShowChat(false); chatToggleRef.current?.focus(); }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [showChat]);
  // Track browser fullscreen state
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);
  useEffect(() => () => clearTimeout(copyTimerRef.current), []);
  useEffect(() => {
    setLegacyPreview(false);
    setStream(null);
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [playerKey, roomId, joined]);
  useEffect(() => { if (screenRef.current) screenRef.current.srcObject = stream; }, [stream]);
  const previewScreen = async () => {
    if (!joinedRef.current || roomRef.current.nowPlaying?.type !== 'screen') return;
    const key = sourceKeyRef.current;
    const attempt = joinAttemptRef.current;
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('Screen preview is unavailable in this browser.');
      // A deliberate local-preview click is the only place that asks for capture permission.
      const media = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      if (!joinedRef.current || key !== sourceKeyRef.current || attempt !== joinAttemptRef.current) { media.getTracks().forEach((track) => track.stop()); return; }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = media;
      setStream(media);
      media.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (streamRef.current !== media) return;
        media.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setStream(null);
      });
    } catch (error) { setActionError(errorText(error, 'Screen preview permission was not granted.')); }
  };
  const legacySrc = useMemo(() => {
    if (now?.type !== 'legacy' || !now.url) return null;
    try {
      const url = new URL(now.url);
      return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
    } catch { return null; }
  }, [now?.type, now?.url]);

  const syncLabel = !joined ? 'Playback unverified while reconnecting'
    : !drivable ? 'Shared title/server · playback cues only'
      : playback.error ? `Trailer playback error · ${playback.error}`
        : playback.blocked ? 'Autoplay blocked · press play in your trailer player'
          : !playback.ready ? 'Trailer API not ready · playback unverified'
            : playback.buffering ? 'Trailer buffering · sync correction paused'
              : room.isHost && hostSyncPending ? 'Applying authoritative trailer state · waiting for player confirmation'
                : room.isHost ? 'Trailer API ready · measured playback'
                : !hostMeasured || drift == null ? 'Trailer API ready · waiting for host reference'
                  : `Trailer clock difference · ${drift.toFixed(1)}s${room.isPlaying !== playback.isPlaying ? ' · playback state differs' : ''}`;
  const participants = room.users.filter((user) => user.connected !== false).length;
  const playing = joined && room.isHost && drivable && playback.ready && !playback.error && !playback.blocked ? playback.isPlaying : room.isPlaying;
  const btn = 'flex items-center justify-center gap-1.5 rounded-xl border border-white/12 px-3 py-1.5 text-[12px] font-bold text-textSub transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-background font-sans">
      <header className="z-20 flex-shrink-0 border-b border-white/[0.08] bg-[#08090f]/95 backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
          {/* Left: Leave + Room name + Host + Room code */}
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button onClick={() => leave()} disabled={leaving} className={`${btn} shrink-0`} aria-label="Leave Party">
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">{leaving ? 'Leaving…' : 'Leave'}</span>
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="truncate font-display text-[13.5px] font-extrabold tracking-tighter2 text-white">{room.name}</p>
                <button
                  type="button"
                  onClick={() => {
                    copyText(roomId).then(() => toast(`Room code ${roomId} copied`)).catch(() => {});
                  }}
                  title="Copy room code"
                  className="hidden items-center gap-1 rounded-md border border-white/12 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-primaryLight transition-colors hover:bg-white/[0.1] sm:inline-flex"
                >
                  {roomId}
                  <Copy className="h-2.5 w-2.5" />
                </button>
                {joined && room.isHost && (
                  <Badge tone="gold" title="Room Host">
                    <Crown className="h-2.5 w-2.5" /> Host
                  </Badge>
                )}
              </div>
              <p className="truncate text-[10.5px] text-textMuted">
                {now ? now.title || 'Untitled' : 'Choose a movie or series to start'}
              </p>
            </div>
          </div>

          {/* Right: Status + Search + Invite + Watching + Chat + Report */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              disabled={!joined || leaving}
              onClick={() => setShowQueue((value) => !value)}
              className={`${btn} border-primary/50 bg-primary/20 font-bold text-white shadow-glow-sm hover:bg-primary/30`}
            >
              <Search className="h-3.5 w-3.5 text-primaryLight" />
              <span className="hidden md:inline">Search &amp; Change Movie</span>
              <span className="md:hidden">Movie</span>
            </button>

            <button
              type="button"
              onClick={() => setShowInvite(true)}
              className={`${btn} border-white/12 bg-white/[0.05] text-white hover:bg-white/[0.1]`}
            >
              <QrCode className="h-3.5 w-3.5 text-primaryLight" />
              <span className="hidden sm:inline">Invite</span>
            </button>

            <span className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11.5px] font-semibold text-textSub md:flex">
              <Users className="h-3.5 w-3.5" />
              {participants} watching
            </span>

            <Badge tone={joined ? 'live' : 'muted'} className="hidden sm:inline-flex">
              <Wifi className="h-2.5 w-2.5" /> {leaving ? 'Leaving' : joined ? 'Live' : status === 'error' ? 'Error' : 'Joining'}
            </Badge>

            <button
              type="button"
              onClick={() => setReportOpen(true)}
              title="Report this watch party"
              className={btn}
              aria-label="Report room"
            >
              <Flag className="h-3.5 w-3.5" />
            </button>

            <button
              ref={chatToggleRef}
              onClick={() => {
                setShowChat((value) => !value);
                setUnreadCount(0);
              }}
              aria-expanded={showChat}
              aria-controls="theatre-room-rail"
              aria-label={showChat ? 'Close chat and participants' : 'Open chat and participants'}
              className={`relative ${btn} ${showChat ? 'border-primary/40 bg-primary/15 text-white' : ''}`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Chat</span>
              {unreadCount > 0 && !showChat && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-ember-500 px-1 text-[9px] font-bold text-white shadow-glow-sm animate-pulse">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {actionError && (
          <div role="alert" className="flex items-start justify-between gap-2 border-t border-white/[0.06] px-4 py-2 text-xs text-gold">
            <span>{actionError}</span>
            <button aria-label="Dismiss party error" onClick={() => setActionError('')}><X className="h-3.5 w-3.5" /></button>
          </div>
        )}
      </header>

      <AnimatePresence>
        {showInvite && (
          <InviteModal
            roomId={roomId}
            roomName={room.name}
            invite={invite}
            copied={copied}
            inviteError={inviteError}
            onCopy={copyInvite}
            onShare={shareInvite}
            onClose={() => setShowInvite(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>{showQueue && joined && <QueuePanel onClose={() => setShowQueue(false)} onPick={pickTitle} />}</AnimatePresence>
      <div className="relative flex min-h-0 flex-1">
        <main className="relative flex min-w-0 flex-1 flex-col overflow-y-auto bg-black">
          {!joined && <div role={status === 'error' ? 'alert' : 'status'} className={`z-10 flex-shrink-0 border-b border-white/10 px-4 py-3 ${status === 'error' ? 'bg-gold/10' : 'bg-primary/10'}`}>
            <p className="text-sm font-bold text-white">{status === 'error' ? 'Unable to join this party' : status === 'reconnecting' ? 'Reconnecting to your party…' : 'Joining your party…'}</p>
            {joinError && <p className="mt-1 break-words text-xs text-textSub">{joinError}</p>}
            <p className="mt-1 text-xs text-textMuted">{status === 'error' ? 'Unknown or expired rooms cannot be created by opening an invite. Ask the host for a fresh link or create a new party.' : 'Waiting for the authoritative room state. Playback and host controls are unverified until joined.'}</p>
            <div className="mt-2 flex flex-wrap gap-2"><button disabled={leaving || !validRoomId(roomId)} onClick={retry} className={btn}><RefreshCw className="h-3.5 w-3.5" /> Retry join</button><Link to="/create-group" onClick={(event) => { event.preventDefault(); leave('/create-group'); }} className={`${btn} border-primary/40 text-primary`}>Create new party</Link><button disabled={leaving} onClick={() => leave()} className={btn}>Leave Party</button></div>
          </div>}
          {status === 'error' ? <div className="grid min-h-[140px] flex-1 place-items-center px-6 text-center"><div><Users className="mx-auto mb-3 h-10 w-10 text-white/25" /><p className="text-sm text-textMuted">No playback is loaded from an invalid or expired invitation.</p></div></div>
            : now?.type === 'screen' || now?.type === 'legacy' ? <div className="flex flex-1 flex-col gap-3 p-4">
              <div className="rounded-2xl border border-gold/25 bg-gold/[0.06] p-4 text-center"><Monitor className="mx-auto mb-2 h-8 w-8 text-gold" /><p className="font-display text-lg font-bold text-white">Local preview only · shared playback unsupported</p><p className="mt-2 text-sm text-textMuted">Screen capture and legacy embeds are not streamed to party members. No permission request or legacy media is opened from invite query parameters.</p>
                {now.type === 'screen' && !stream && <button disabled={!joined} onClick={previewScreen} className={`${btn} mx-auto mt-3`}>Preview my screen locally</button>}
                {now.type === 'legacy' && legacySrc && !legacyPreview && <button disabled={!joined} onClick={() => setLegacyPreview(true)} className={`${btn} mx-auto mt-3`}>Open unsupported local preview</button>}
              </div>
              {stream && <><video ref={screenRef} autoPlay muted className="min-h-0 w-full flex-1 object-contain" /><button className={btn} onClick={() => { streamRef.current?.getTracks().forEach((track) => track.stop()); streamRef.current = null; setStream(null); }}>Stop local screen preview</button></>}
              {legacyPreview && legacySrc && <iframe src={legacySrc} title="Unsupported local legacy preview — not synchronized" className="min-h-[240px] w-full flex-1 border-0" allow="fullscreen; encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-forms allow-presentation" />}
            </div>
              : now ? <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-3 px-3 py-3 sm:px-6"><div className="w-full"><Player
                key={playerKey}
                tmdbId={now.tmdbId} type={now.type} season={now.season} episode={now.episode}
                provider={now.provider} youtubeKey={now.youtubeKey} title={now.title}
                party={`${participants} participants · ${drivable ? playback.ready && !playback.blocked && !playback.error && joined ? 'measured trailer playback' : 'trailer playback unverified' : 'playback cues only'}`}
                follow={!joined || !room.isHost || leaving} sync={drivable ? sync : null}
                onPlaybackStatus={onPlaybackStatus}
                onProviderChange={(provider) => requestHost('change_source', { provider, tmdbId: now.tmdbId, type: now.type, season: now.season, episode: now.episode })}
              /></div>

              {/* Same rich Details + Top Billed Cast + Seasons/Episodes list + Similar row as /watch */}
              <PartyTitleDetails
                now={now}
                joined={joined}
                onSelectEpisode={(s, ep) =>
                  requestHost('select_title', {
                    nowPlaying: { ...now, season: s, episode: ep },
                  })
                }
                onSelectTitle={(m) => pickTitle(m)}
              />
              </div>
                : <div className="grid min-h-[200px] flex-1 place-items-center px-6 py-6 text-center"><motion.div variants={stagger(0, 0.08)} initial="hidden" animate="show">
                  <motion.div variants={item} className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-3xl border border-white/10 bg-white/[0.03]"><Play className="h-7 w-7 text-white/25" /></motion.div>
                  <motion.h2 variants={item} className="font-display text-2xl font-extrabold tracking-tighter2 text-white">{joined ? 'Room is empty of content' : 'Waiting for the party'}</motion.h2>
                  <motion.p variants={item} className="mx-auto mt-2 max-w-[44ch] text-sm leading-relaxed text-textMuted">{joined && room.isHost ? 'Queue a film or series to share its title, episode and server. Trailer playback can synchronize once the YouTube API is ready.' : 'The host will choose a title for this party. Your invite never starts a movie or screen capture by itself.'}</motion.p>
                  {joined && room.isHost && <motion.div variants={item} className="mt-5"><button disabled={!canHost} onClick={() => setShowQueue(true)} className="mx-auto flex items-center gap-2 rounded-2xl bg-ember-gradient px-5 py-2.5 text-sm font-bold text-white shadow-glow-md disabled:opacity-40"><Search className="h-4 w-4" /> Find something to watch</button></motion.div>}
                </motion.div></div>}
        </main>

        {/* Fullscreen message popup / floating preview when chat is closed */}
        <AnimatePresence>
          {!showChat && recentMessage && (
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              onClick={() => {
                setShowChat(true);
                setUnreadCount(0);
              }}
              className="pointer-events-auto fixed bottom-6 right-6 z-[10000] flex max-w-sm cursor-pointer items-center gap-3 rounded-2xl border border-white/15 bg-black/80 px-4 py-3 shadow-2xl backdrop-blur-2xl transition hover:border-primary/50"
              style={{ backdropFilter: 'blur(20px)' }}
            >
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ember-gradient font-bold text-white shadow-glow-sm">
                <MessageSquare className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-xs font-bold text-primary">{recentMessage.username}</p>
                  <span className="text-[10px] text-textMuted">Tap to reply</span>
                </div>
                <p className="truncate text-[13px] text-white/90">{recentMessage.message}</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>{showChat && <motion.aside
          id="theatre-room-rail"
          aria-label="Room chat and participants"
          onMouseEnter={() => setChatHovered(true)}
          onMouseLeave={() => setChatHovered(false)}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 24 }}
          transition={spring.snappy}
          className="pointer-events-auto fixed bottom-0 right-0 top-0 z-[9999] flex w-[300px] sm:w-[320px] flex-col overflow-hidden border-l border-white/[0.12] bg-[#0c0c14]/90 shadow-2xl backdrop-blur-2xl"
          style={{ backdropFilter: 'blur(24px) saturate(1.5)' }}
        >
          <div className="flex flex-shrink-0 gap-1 border-b border-white/[0.07] p-2">
            {[{ id: 'chat', icon: MessageSquare, label: `Chat ${messages.length ? `(${messages.length})` : ''}` }, { id: 'members', icon: Users, label: `Members (${room.users.length})` }].map((entry) => <button key={entry.id} onClick={() => setTab(entry.id)} aria-pressed={tab === entry.id} className={`relative min-w-0 flex-1 rounded-xl py-2 text-[11.5px] font-bold transition-colors ${tab === entry.id ? 'text-white' : 'text-textMuted hover:text-textSub'}`}>
              {tab === entry.id && <motion.span layoutId="room-rail" className="absolute inset-0 rounded-xl bg-ember-gradient opacity-85" transition={spring.pop} />}<span className="relative flex items-center justify-center gap-1.5"><entry.icon className="h-3.5 w-3.5" /> {entry.label}</span>
            </button>)}
            <button ref={railCloseRef} onClick={() => { setShowChat(false); chatToggleRef.current?.focus(); }} aria-label="Close chat and participants" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-textMuted hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col">{tab === 'chat' ? <>
            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3.5">{!messages.length && <p className="pt-10 text-center text-[12.5px] text-textMuted">No messages yet — say hi.</p>}{messages.map((message, index) => <Message key={`${message.timestamp}-${index}`} msg={message} mine={(message.id ? message.id === socketRef.current?.id : message.username === username) && !message.system} />)}<div ref={endRef} /></div>
            <form onSubmit={send} className="flex flex-shrink-0 items-center gap-2 border-t border-white/[0.07] bg-black/25 p-3"><input aria-label="Message the room" value={draft} disabled={!joined || leaving} onChange={(event) => setDraft(event.target.value)} placeholder={joined ? 'Message the room…' : 'Join the party to chat…'} className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/45 px-3 py-2.5 text-sm text-white outline-none focus:border-primary/50 disabled:opacity-50" /><motion.button whileTap={{ scale: 0.92 }} type="submit" disabled={!joined || leaving || !draft.trim()} aria-label="Send message" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ember-gradient text-white shadow-glow-sm disabled:opacity-40"><Send className="h-3.5 w-3.5" /></motion.button></form>
          </> : <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
            {!room.users.length && <p className="py-6 text-center text-xs text-textMuted">Participants appear after the server confirms your join.</p>}
            {room.users.map((user, index) => <motion.div key={user.id} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * 0.04 }} className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.03] p-2.5"><Avatar name={user.username} isHost={user.id === room.hostId} /><div className="min-w-0 flex-1"><p className="truncate text-[13px] font-semibold text-white">{user.username}{user.id === socketRef.current?.id ? ' (you)' : ''}</p>{user.id === room.hostId && <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-gold"><Crown className="h-2.5 w-2.5" /> Host</p>}<p className="text-[10px] text-textMuted">{user.connected === false ? 'Reconnecting' : user.connected === true ? 'Connected' : 'Participant'}</p></div>{typeof user.connected === 'boolean' && <span title={user.connected ? 'Connected' : 'Disconnected'} className={`h-2 w-2 shrink-0 rounded-full ${user.connected ? 'bg-lime' : 'bg-white/25'}`} />}</motion.div>)}
            <div className="mt-3 rounded-2xl border border-primary/20 bg-primary/[0.06] p-3.5"><p className="mb-2 text-[11.5px] font-semibold text-textSub">Invite link</p><p className="select-all break-all rounded-xl bg-black/40 px-2.5 py-2 text-[11px] text-primary">{invite.url || invite.reason}</p><button disabled={!invite.url} onClick={copyInvite} className={`${btn} mt-2 w-full`}>{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{invite.isPublic ? 'Copy Invite Link' : 'Copy local link'}</button>{!invite.isPublic && <p className="mt-2 text-[11px] text-gold">Local development link, not usable on another network.</p>}</div>
          </div>}</div>
        </motion.aside>}</AnimatePresence>
      </div>

      {moderatedError && (
        <div className="fixed inset-0 z-[10000] grid place-items-center bg-black/90 p-6 backdrop-blur-xl">
          <div className="w-full max-w-md rounded-3xl border border-red-500/30 bg-[#12121a] p-6 text-center shadow-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-400">Room Unavailable</p>
            <h2 className="mt-2 font-display text-xl font-bold text-white">Watch Party Moderated</h2>
            <p className="mt-2 text-sm text-textSub">{moderatedError}</p>
            <button onClick={() => navigate('/')} className="mt-5 rounded-xl bg-ember-gradient px-5 py-2.5 text-sm font-bold text-white">Back to Home</button>
          </div>
        </div>
      )}

      {reportOpen && (
        <div className="fixed inset-0 z-[10000] grid place-items-center bg-black/75 p-4 backdrop-blur-md">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setReportBusy(true);
              try {
                const token = localStorage.getItem('token');
                const res = await fetch(`${API}/reports`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                  body: JSON.stringify({ targetType: 'GROUP', targetId: roomId, reason: reportReason, details: reportDetails, reporterName: username }),
                });
                if (!res.ok) throw new Error('Failed to submit report');
                toast('Report submitted to moderators');
                setReportOpen(false);
                setReportDetails('');
              } catch (err) {
                toast(err.message || 'Could not submit report', { tone: 'warn' });
              } finally {
                setReportBusy(false);
              }
            }}
            className="w-full max-w-md rounded-3xl border border-white/10 bg-[#12121a] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">Report Watch Party</h3>
              <button type="button" onClick={() => setReportOpen(false)} className="text-textMuted hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <p className="mt-1 text-xs text-textMuted">Room ID: {roomId}</p>
            <label className="mt-4 block text-xs font-bold uppercase tracking-wider text-textMuted">Reason</label>
            <select value={reportReason} onChange={(e) => setReportReason(e.target.value)} className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2.5 text-sm text-white outline-none">
              <option>Inappropriate content</option>
              <option>Spam or misleading room</option>
              <option>Abusive chat behavior</option>
              <option>Broken or malicious stream</option>
            </select>
            <label className="mt-3 block text-xs font-bold uppercase tracking-wider text-textMuted">Details (optional)</label>
            <textarea value={reportDetails} onChange={(e) => setReportDetails(e.target.value)} rows={3} placeholder="Add context for moderators…" className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-sm text-white outline-none" />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setReportOpen(false)} className={btn}>Cancel</button>
              <button type="submit" disabled={reportBusy} className="rounded-xl bg-ember-gradient px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{reportBusy ? 'Submitting…' : 'Submit Report'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
