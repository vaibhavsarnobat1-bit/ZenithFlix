import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, Check, Expand, Gauge, Languages, Loader, Maximize, Minimize, RefreshCw, Server, Shield, ShieldOff, SkipForward, Sliders, Users, Volume2 } from 'lucide-react';
import { buildSource, loadDubs, loadProviders, loadHealth, providersSync, findProvider, DEFAULT_SERVER } from '../lib/providers';
import { iframeAudioState, iframeQualityState } from '../lib/audio';
import { DirectHlsPlayer } from '../lib/hlsPlayer';
import { applyYouTubeSync, loadYouTubeApi } from '../lib/youtube';
import { getPreferred, getPreferredServer, setPreferred, setPreferredServer } from '../lib/config';
import { useForeignScrollGuard } from '../lib/scroll';
import { spring, stagger } from '../lib/motion';
import { Badge, Spinner, toast } from './ui';
import PlaybackPanel from './PlaybackPanel';

const STARTUP_BUDGET_MS = 16000;
const FRAME_REVEAL_MS = 2600;
const YT_REASON = {
  2: 'the trailer id was malformed',
  5: 'the trailer is not playable in this player',
  100: 'that trailer is no longer on YouTube',
  101: 'the rights holder blocked embedding',
  150: 'the rights holder blocked embedding',
  153: 'YouTube could not verify the embedding origin or referrer',
  203: "YouTube's servers could not deliver the trailer",
};
/**
 * A cross-origin embed never tells us whether a video actually started, and its
 * `load` event fires even when it rendered a "title not found" page. So once a
 * frame has answered, we wait this long before pushing the manual "switch
 * server" control into the viewer's face — we never reroute a loaded frame on
 * our own, because that would interrupt a stream that is working fine.
 */
const SILENT_FRAME_BUDGET_MS = 14000;

/** These are server-ranking preferences, never observed stream resolutions. */
const QUALITY_SHORT = { '1080': 'Prefer HD servers', '4k': 'Prefer 4K servers' };

/** Default preference: auto / adaptive for low-bandwidth data saving */
const DEFAULT_QUALITY = 'auto';

/** Dub shortcuts map to embed hosts that request the language via URL param. */
const DUB_SERVER = {
  hi: ['nxsha-nitro', 'nxsha-awsply', 'nxsha-mahalala', 'nxsha-multibill', 'autoembed-multi'],
  ta: ['nxsha-nitro', 'nxsha-awsply', 'nxsha-mahalala', 'autoembed-multi', 'vidnest', 'primesrc', 'zxc-tamil'],
  te: ['nxsha-nitro', 'nxsha-awsply', 'nxsha-mahalala', 'autoembed-multi', 'vidnest', 'primesrc', 'zxc-telugu'],
  ml: ['nxsha-nitro', 'nxsha-awsply', 'nxsha-mahalala', 'autoembed-multi', 'vidnest', 'primesrc'],
  kn: ['nxsha-nitro', 'nxsha-awsply', 'nxsha-mahalala', 'autoembed-multi', 'vidnest', 'primesrc'],
  en: ['vidsrcpm', 'vidlink', '2embed', 'autoembed', 'smashy', 'vidnest', 'primesrc', '111movies', 'vidsrcsu', 'vidfastin', 'vidfast', 'vidfastvc', 'videasy', 'vidrock', 'vidapi', 'nxsha-nitro', 'autoembed-multi'],
};
const DUB_LANGS = [
  { code: 'hi', label: 'Hindi (हिन्दी)' },
  { code: 'en', label: 'English' },
  { code: 'ta', label: 'Tamil (தமிழ்)' },
  { code: 'te', label: 'Telugu (తెలుగు)' },
  { code: 'ml', label: 'Malayalam (മലയാളം)' },
  { code: 'kn', label: 'Kannada (ಕನ್ನಡ)' },
  { code: 'original', label: 'Original' },
];
const SERVER_DUB = {};
for (const [lang, ids] of Object.entries(DUB_SERVER)) {
  for (const id of ids) {
    // Keep the highest-priority (first, e.g. 'hi') language when a host supports multiple languages
    if (!SERVER_DUB[id]) SERVER_DUB[id] = lang;
  }
}

/**
 * What a caged frame is still allowed to do.
 *
 * `allow-popups` is deliberately absent, and that absence is the whole point: an
 * iframe sandboxed without it cannot open a tab or a window, at browser level, in
 * any browser, with no extension installed. That kills the popunder that appears
 * the moment a film starts. Everything a player legitimately needs stays —
 * scripts, its own storage, forms, its modal, pointer lock for the theatre view.
 * What is also gone is the host's ability to detect the cage and sulk, which is
 * why only servers flagged `sandboxOk` (no sandbox sniffing in their own page)
 * ever get framed like this.
 */
const CAGE = 'allow-scripts allow-same-origin allow-forms allow-modals allow-pointer-lock allow-orientation-lock';

/**
 * The watch player.
 *
 * Nothing here can confirm a third-party iframe actually started a video — the
 * cross-origin document gives us no such event — so the honest model is:
 *   1. the backend health probe picks a server that is alive right now,
 *   2. onLoad tells us *something* answered,
 *   3. a watchdog auto-advances the server list if nothing answers,
 *   4. "Nothing playing? Switch server" hands the choice to the viewer.
 */
export default function Player({
  tmdbId,
  type = 'movie',
  season = 1,
  episode = 1,
  provider,
  onProviderChange,
  youtubeKey,
  title = '',
  compact = false,
  party = null,
  follow = false,
  sync = null,
  onPlaybackStatus,
}) {
  /** The last server a viewer used is where the next title starts (if still active). */
  const preferredServer = () => {
    let saved = getPreferredServer();
    try {
      if (saved === 'autoembed-multi' && !localStorage.getItem('zf.v3.nxsha_nitro')) {
        localStorage.setItem('zf.v3.nxsha_nitro', '1');
        setPreferredServer('nxsha-nitro');
        saved = 'nxsha-nitro';
      }
    } catch { /* ignore */ }
    return saved && findProvider(saved) ? saved : null;
  };
  const validProp = provider && findProvider(provider) ? provider : null;
  const [localServer, setServer] = useState(validProp || preferredServer() || DEFAULT_SERVER);
  // Party source changes render only after an authoritative server snapshot.
  const server = party && provider ? provider : localServer;

  const [ready, setReady] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [nudge, setNudge] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ytError, setYtError] = useState(null);
  const [triedIds, setTriedIds] = useState([]);
  const [frameKey, setFrameKey] = useState(0);
  const [theater, setTheater] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [providers, setProviders] = useState(providersSync());
  const [health, setHealth] = useState(null);
  const [dubs, setDubs] = useState(null);
  const [panel, setPanel] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState(() => {
    return SERVER_DUB[provider || preferredServer() || DEFAULT_SERVER] || 'hi';
  });
  // Ignore the legacy zf.pref.lang: no iframe API acknowledges an active track.
  const [quality, setQualityState] = useState(() => {
    const saved = getPreferred('quality', DEFAULT_QUALITY);
    return ['auto', '1080', '4k'].includes(saved) ? saved : DEFAULT_QUALITY;
  });
  const [subsOnly, setSubsOnlyState] = useState(() => getPreferred('subs', false));
  /** Pop-under guard, on by default: an ad tab is not a price of watching here. */
  const [blockPopups, setBlockPopupsState] = useState(() => getPreferred('popups', true));
  const wrapRef = useRef(null);
  const frameRef = useRef(null);
  const videoRef = useRef(null);
  const hlsPlayerRef = useRef(null);
  const rootRef = useRef(null);
  const autoPicked = useRef(Boolean(provider) || Boolean(preferredServer()));
  const [hlsAudioState, setHlsAudioState] = useState(null);
  const [hlsQualityState, setHlsQualityState] = useState(null);
  const [showCornerControls, setShowCornerControls] = useState(true);
  const cornerTimerRef = useRef(null);

  // Auto-hide corner controls when movie starts/is ready
  useEffect(() => {
    if (ready) {
      if (cornerTimerRef.current) clearTimeout(cornerTimerRef.current);
      cornerTimerRef.current = setTimeout(() => {
        setShowCornerControls(false);
      }, 2500);
    } else {
      setShowCornerControls(true);
    }
    return () => {
      if (cornerTimerRef.current) clearTimeout(cornerTimerRef.current);
    };
  }, [ready, frameKey]);

  const wakeCornerControls = useCallback(() => {
    setShowCornerControls(true);
    if (cornerTimerRef.current) clearTimeout(cornerTimerRef.current);
    cornerTimerRef.current = setTimeout(() => {
      setShowCornerControls(false);
    }, 3000);
  }, []);

  /* Server preferences survive reload; active audio/quality cannot be persisted. */
  const setQuality = (q) => {
    setQualityState(q);
    setPreferred('quality', q);
  };
  const setSubsOnly = (on) => {
    setSubsOnlyState(on);
    setPreferred('subs', on);
  };
  const setBlockPopups = (on) => {
    setBlockPopupsState(on);
    setPreferred('popups', on);
  };

  /* registry */
  useEffect(() => {
    let dead = false;
    loadProviders().then((r) => !dead && setProviders(r.providers));
    loadHealth().then((h) => {
      if (dead) return;
      setHealth(h);
      // Switch away from the active default only if backend confirms the current server is dead (`ok === false`).
      const currentConfirmedDead = !provider && h?.servers?.[server]?.ok === false;
      if (currentConfirmedDead && h?.working?.length) {
        // Cageable first: an embed that detects the sandbox sulks, and the
        // watchdog would spend its whole startup budget discovering that.
        const sameLangList = DUB_SERVER[selectedCategory || 'hi'] || [];
        const rank = (id) => {
          const p = findProvider(id);
          if (!p) return 99;
          if (p.kind !== 'embed') return 20;
          const langPenalty = sameLangList.includes(id) ? 0 : 10;
          return langPenalty + (blockPopups && p.sandboxOk === false ? 1 : 0);
        };
        const usable = [...h.working]
          .sort((a, b) => rank(a) - rank(b))
          .find((id) => buildSource(id, { tmdbId, type, season, episode, youtubeKey }).ok);
        if (usable) {
          autoPicked.current = true;
          setServer(usable);
          onProviderChange?.(usable);
        }
      }
    });
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Title-language metadata is catalogue information, not a track manifest. */
  useEffect(() => {
    let dead = false;
    setDubs(null);
    loadDubs(type, tmdbId).then((d) => !dead && setDubs(d));
    return () => {
      dead = true;
    };
  }, [type, tmdbId]);

  /* respect an externally-changed server (watch party, saved preference) */
  useEffect(() => {
    if (provider && provider !== server) setServer(provider);
  }, [provider]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * A saved preference or an old room link can name a server we have since
   * dropped from the registry. Landing on an unknown id would show a failure
   * panel, so swap it for a real one and let the health probe refine the choice.
   */
  useEffect(() => {
    if (!providers.length || providers.some((p) => p.id === server)) return;
    const cageable = (p) => p.kind === 'embed' && (!blockPopups || p.sandboxOk !== false);
    const first = providers.find(cageable) || providers.find((p) => p.kind === 'embed');
    if (!first) return;
    autoPicked.current = false;
    setServer(first.id);
    onProviderChange?.(first.id);
  }, [providers, server]); // eslint-disable-line react-hooks/exhaustive-deps

  const source = buildSource(server, { tmdbId, type, season, episode, youtubeKey });
  // Derived from THIS source on every render: no stale selected-language state
  // can survive a server change, episode change or reload.
  const audioState = source.kind === 'hls' && hlsAudioState ? hlsAudioState : iframeAudioState(source);
  const qualityState = source.kind === 'hls' && hlsQualityState ? hlsQualityState : iframeQualityState(source);

  /**
   * The pop-under guard, resolved up here because both the iframe and the
   * watchdog need it: a frame sandboxed without `allow-popups` cannot open a tab,
   * and if one never answers we un-cage that same server before walking away from
   * it. `cageOff` is the one-shot escape described at the watchdog.
   */
  const [cageOff, setCageOff] = useState(false);
  // Only servers that do not detect the sandbox get framed like this; a host
  // When Block Pop-ups is ON (default), always enforce the CAGE sandbox so
  // third-party iframes can never open external ad tabs (e.g. yourbestplace.top)
  // in either browser or installed PWA app.
  const sniffsCage = findProvider(server)?.sandboxOk === false;
  // Cage all compatible servers to kill pop-ups at browser level; hosts that
  // actively block sandboxed iframes (e.g. ZXCStream Hindi Dub, VidLink, 2Embed)
  // run uncaged so playback works while SW + window.open shields guard ads.
  const cage = blockPopups && source.kind === 'embed' && !sniffsCage && !cageOff;

  /**
   * Anchor the scroll guard on the whole player block — not just the frame — so
   * the Playback trigger above it stays on screen too. Cross-origin embeds are
   * allowed to scroll our window, and several of their ad scripts do exactly
   * that, which is how a watch page ends up 4,000 pixels below the player while
   * the viewer sees a black box. YouTube never does this, so the guard only arms
   * for embeds and sanitized proxies.
   */
  const playerEl = useCallback(() => rootRef.current, []);
  useForeignScrollGuard(source.kind === 'embed', playerEl);

  /**
   * Shared fallback order for manual switches and the watchdog. Health measures
   * host reachability/frameability, not actual title playback. Subtitle and
   * quality preferences use advertised metadata, never observed media tracks.
   * Direct embeds precede proxies because sanitization can break a working host.
   */
  const serverRing = useCallback(
    (fromId) => {
      const dead = (id) => health?.servers?.[id]?.ok === false;
      const playable = providers.filter((p) => p.kind === 'embed');

      // Registry language claims cannot filter the playback ring. No selected
      // source has an observed audio-track list.
      const subsPool = playable.filter((p) => !subsOnly || p.subs);
      const list = subsPool.length ? subsPool : playable;
      const pool = list.map((p) => p.id);
      const want = quality === '4k' ? 3 : quality === '720' || quality === '1080' ? 2 : 0;
      const meets = (id) => (findProvider(id)?.tier || 1) >= want;
      /**
       * Quality is a preference with teeth.
       *
       * Sorting HD-first left 720p-only hosts in the ring, so a viewer who asked
       * for Full HD still got bounced onto one the moment the top servers were
       * busy. Now the sub-HD hosts are dropped from the ring entirely — but only
       * while at least two servers still qualify. Below that the ceiling stops
       * being a filter and goes back to being a sort order, because a viewer with
       * one HD host left is better off watching it than reading "no server could
       * start this title" on three hosts we never tried.
       */
      const ceilinged = want > 0 ? pool.filter(meets) : pool;
      const qualityRing = ceilinged.length >= 2 ? ceilinged : pool;
      /**
       * The pop-under guard is a preference with the same teeth.
       *
       * A server we can cage (no sandbox sniffing in its page) cannot open an ad
       * tab at all, so with the guard on it is worth more than a host that plays
       * an ad-free-looking frame while firing three domains in the background.
       * Same escape hatch as quality: if fewer than two servers survive, the
       * guard stops filtering and only sorts, because "no server could start this
       * title" is a worse outcome than an ad.
       */
      const cur = fromId || server;
      const activeLang = selectedCategory || SERVER_DUB[cur] || 'hi';
      const preferredIds = DUB_SERVER[activeLang] || [];
      const cageOk = (id) => Boolean(findProvider(id)?.sandboxOk);
      const caged = blockPopups ? qualityRing.filter(cageOk) : qualityRing;
      const ring = caged.length >= 2 ? caged : qualityRing;
      // Keep every server in the ring as a fallback instead of discarding
      // hosts that challenged the datacenter probe (e.g. Cloudflare 403/429).
      // Confirmed-working hosts score highest; confirmed-dead hosts rank last.
      const proven = (health?.working || []).filter((id) => ring.includes(id));
      const rest = ring.filter((id) => !proven.includes(id));
      // Keep auto-switching inside the active language (Hindi -> Hindi, English -> English)
      // before ever crossing to another language, while still prioritizing healthy & caged servers.
      const score = (id) => {
        const langIdx = preferredIds.indexOf(id);
        const sameLang = langIdx !== -1 ? 10 + (preferredIds.length - langIdx) * 0.01 : 0;
        const hEntry = health?.servers?.[id];
        const healthScore = hEntry?.ok === true ? 2 : dead(id) ? -5 : 0;
        return sameLang + healthScore + Number(meets(id)) + (blockPopups && cageOk(id) ? 0.5 : 0);
      };
      const order = [...proven, ...rest].sort((a, b) => score(b) - score(a));
      const at = order.indexOf(cur);
      // Rotate beyond the current server; exhausted history offers explicit
      // retry rather than endlessly bouncing between the same two hosts.
      const seq = at === -1 ? order : [...order.slice(at + 1), ...order.slice(0, at)];
      return { order, seq, cur };
    },
    [providers, health, server, quality, subsOnly, blockPopups, selectedCategory]
  );

  const advance = useCallback(
    (fromId, restart = false) => {
      const { seq, cur } = serverRing(fromId);
      for (const candidate of seq) {
        if (candidate === cur || (!restart && triedIds.includes(candidate))) continue;
        if (!buildSource(candidate, { tmdbId, type, season, episode, youtubeKey }).ok) continue;
        setServer(candidate);
        onProviderChange?.(candidate);
        setTriedIds((t) => [...new Set([...t, candidate])]);
        return candidate;
      }
      return null;
    },
    [serverRing, tmdbId, type, season, episode, youtubeKey, onProviderChange, triedIds]
  );

  // Reload Nxsha cleanly when it's the only active embed server; otherwise advance.
  const switchServer = useCallback(() => {
    const { order } = serverRing(server);
    if (order.length <= 1) {
      setFrameKey((k) => k + 1);
      toast('Reloading Nxsha player…');
      return;
    }
    const seen = new Set([...triedIds, server]);
    if (order.length && order.every((id) => seen.has(id))) {
      setFailed(true);
      return;
    }
    const nextId = advance(server);
    if (nextId) {
      toast(`Switched to ${findProvider(nextId)?.label || nextId}`);
    } else {
      setFailed(true);
    }
  }, [advance, serverRing, server, triedIds]);

  // Ensure stale removed server IDs never linger in state, and honour guard/subs preferences.
  useEffect(() => {
    if (follow || !providers.length) return;
    const cur = providers.find((p) => p.id === server);
    if (!cur) {
      setServer(DEFAULT_SERVER);
      setPreferredServer(DEFAULT_SERVER);
      onProviderChange?.(DEFAULT_SERVER);
      return;
    }
    if (cur.kind === 'trailer') return;
    const cageOk = (p) => Boolean(p?.sandboxOk);
    const brokeSubs = subsOnly && !cur.subs;
    const brokeCage = blockPopups && !cageOk(cur);
    if (!brokeSubs && !brokeCage) return;
    const { order } = serverRing(server);
    const best = brokeCage ? order.find((id) => cageOk(findProvider(id))) : order[0];
    if (best && best !== server) {
      setServer(best);
      setTriedIds((t) => [...new Set([...t, best])]);
      onProviderChange?.(best);
      toast('Moved to a server matching your playback preferences');
    }
    // Only a user changing these preferences should interrupt playback.
  }, [subsOnly, blockPopups]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setTriedIds([]);
  }, [tmdbId, type, season, episode]);

  /**
   * Watchdog.
   *
   * Both budgets are driven by one 1-second ticker rather than a pair of
   * setTimeouts. A timer armed in an effect is only as fresh as the closure that
   * armed it — `ready` had to be read through the render that scheduled it, and
   * any re-arm race silently cancelled the reroute, which is how a hung embed
   * ended up stuck on screen. Deadlines in refs plus a tick cannot go stale.
   */
  const readyRef = useRef(false);
  const startBy = useRef(0);
  const silentBy = useRef(0);
  const nudged = useRef(false);
  // Existing one-shot uncaged retry for a nonloading iframe. Compatibility is
  // not guaranteed, and the visible guard badge follows the actual cage state.
  const cageTried = useRef(false);
  /**
   * Which frame the deadlines below belong to.
   *
   * `health` resolves a beat after first paint, and every dependency change used
   * to clear readiness and re-arm the startup budget — including the ones that
   * do not touch the frame at all. A frame that had already answered was then
   * declared silent 13 s later: it lost its ad cage mid-film, or worse, the
   * watchdog walked away from a stream that was playing. Only a real change of
   * source (server, reload counter, cage state, URL) may re-arm these refs.
   */
  const armedFor = useRef('');

  useEffect(() => {
    cageTried.current = false;
    setCageOff(false);
  }, [server]);

  const frameId = `${server}|${frameKey}|${cage ? 'caged' : 'open'}|${source.url}`;
  useEffect(() => {
    // The backend already knows this host is dead or refuses framing. An iframe
    // pointed at it still fires onLoad — with a browser error page — which is
    // exactly how the player ends up as a permanent black rectangle. Skip it.
    const hServer = health?.servers?.[server];
    const knownDead = !follow && server !== 'trailer' && hServer?.ok === false && hServer?.status !== 403 && hServer?.status !== 429;

    if (armedFor.current === frameId) {
      // Same frame, only health or parent state changed: fail faster on a host we
      // actually know is dead/blocked, but never interrupt an answered frame.
      if (knownDead && !readyRef.current) {
        startBy.current = Math.min(startBy.current || Infinity, Date.now() + 1800);
      }
      return;
    }
    armedFor.current = frameId;

    readyRef.current = false;
    nudged.current = false;
    silentBy.current = 0;
    setReady(false);
    setRevealed(false);
    setNudge(false);
    setYtError(null);
    setFailed(!source.ok);
    if (!source.ok) return;

    startBy.current = Date.now() + (knownDead ? 1800 : STARTUP_BUDGET_MS);
  }, [frameId, source.ok, follow, server, health]);

  // Browser-side reachability & frame reveal: many SPA embeds paint their UI in ~2-4s
  // while blocked ad/tracker scripts delay iframe.onLoad indefinitely. Reveal the frame
  // cleanly and probe reachability from the user's own browser/VPN so working players
  // never stay hidden behind "Warming up..." or get killed by the watchdog.
  useEffect(() => {
    if (!source.ok) return undefined;
    const revealTimer = setTimeout(() => {
      if (armedFor.current === frameId) setRevealed(true);
    }, FRAME_REVEAL_MS);

    const onBlur = () => {
      if (armedFor.current === frameId && document.activeElement === frameRef.current) {
        readyRef.current = true;
        startBy.current = 0;
        setReady(true);
        setRevealed(true);
      }
    };
    window.addEventListener('blur', onBlur);

    let ac;
    let probeTimer;
    if (!follow && source.kind === 'embed' && source.url) {
      ac = new AbortController();
      probeTimer = setTimeout(() => ac.abort(), 7500);
      fetch(source.url, { mode: 'no-cors', redirect: 'follow', signal: ac.signal })
        .then(() => {
          if (armedFor.current !== frameId) return;
          readyRef.current = true;
          startBy.current = 0;
          if (!silentBy.current) silentBy.current = Date.now() + SILENT_FRAME_BUDGET_MS;
          setReady(true);
          setRevealed(true);
        })
        .catch(() => {
          if (armedFor.current !== frameId || readyRef.current) return;
          startBy.current = Math.min(startBy.current || Infinity, Date.now() + 700);
        })
        .finally(() => clearTimeout(probeTimer));
    }

    return () => {
      clearTimeout(revealTimer);
      clearTimeout(probeTimer);
      ac?.abort();
      window.removeEventListener('blur', onBlur);
    };
  }, [frameId, source.ok, source.kind, source.url, follow]);

  useEffect(() => {
    const tick = setInterval(() => {
      if (follow) return;
      const now = Date.now();
      if (!readyRef.current) {
        if (startBy.current && now > startBy.current) {
          startBy.current = 0;
          const { order } = serverRing(server);
          if (order.length <= 1) {
            // Single unified Nxsha player: keep the iframe revealed and running rather than
            // replacing it with a false "No server could start this title" wall.
            setRevealed(true);
            return;
          }
          // Auto-switch to the next working server (same language first)
          const nextId = advance();
          if (nextId) {
            const nextP = findProvider(nextId);
            toast(`Server stalled — auto-switched to ${nextP?.label || nextId}`);
          } else {
            setFailed(true);
          }
        }
        return;
      }
      if (!nudged.current && silentBy.current && now > silentBy.current) {
        nudged.current = true;
        // A cross-origin frame never reports playback, so show a quick 1-tap switch
        // bar if audio is wrong or video isn't playing.
        setNudge(true);
      }
    }, 1000);
    // Also listen for explicit player error postMessages from cooperative embed hosts
    const onMsg = (e) => {
      if (follow || !e?.data || !source.url?.startsWith(e.origin)) return;
      const payload = typeof e.data === 'string' ? e.data : JSON.stringify(e.data);
      if (/"(?:event|type)"\s*:\s*"error"|"fatal"\s*:\s*true/i.test(payload)) {
        const nextId = advance();
        if (nextId) {
          const nextP = findProvider(nextId);
          toast(`Stream error reported — switched to ${nextP?.label || nextId}`);
        }
      }
    };
    window.addEventListener('message', onMsg);
    return () => {
      clearInterval(tick);
      window.removeEventListener('message', onMsg);
    };
  }, [follow, advance, serverRing, server, cage, source.url]);


  useEffect(() => {
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  /**
   * YouTube is the one source that talks back. Its iframe API posts an onError
   * event to us, which is a real "this will never play" signal — so a blocked or
   * removed trailer reroutes to a live embed server instead of freezing on
   * "Video unavailable". The embed hosts are cross-origin and stay silent.
   */
  // Real transport commands and measured telemetry are available only through
  // the official ready YouTube API. Opaque movie frames remain cue-only.
  const youtubePlayer = useRef(null);
  const youtubeReady = useRef(false);
  const pendingSync = useRef(sync);
  const playbackCallback = useRef(onPlaybackStatus);
  const errorAdvance = useRef(advance);
  const followRef = useRef(follow);
  playbackCallback.current = onPlaybackStatus;
  errorAdvance.current = advance;
  followRef.current = follow || Boolean(party);

  useEffect(() => {
    pendingSync.current = sync;
    if (server === 'trailer' && youtubeReady.current) {
      applyYouTubeSync(youtubePlayer.current, sync);
    }
  }, [sync, server]);

  useEffect(() => {
    let disposed = false;
    let instance = null;
    let telemetry = null;
    let autoplayBlocked = false;
    let playbackError = null;
    youtubeReady.current = false;
    youtubePlayer.current = null;
    playbackCallback.current?.({ ready: false, currentTime: null, isPlaying: false, buffering: false });
    if (server !== 'trailer' || !source.ok) return undefined;
    const frame = frameRef.current;
    const report = () => {
      if (disposed || !youtubeReady.current || !instance || playbackError) return;
      const state = instance.getPlayerState();
      if (state === 1) autoplayBlocked = false;
      playbackCallback.current?.({
        ready: true,
        currentTime: instance.getCurrentTime(),
        isPlaying: state === 1,
        buffering: state === 3,
        blocked: autoplayBlocked,
      });
    };
    loadYouTubeApi().then((YT) => {
      if (disposed || !frame || frameRef.current !== frame) return;
      instance = new YT.Player(frame, {
        events: {
          onReady: () => {
            if (disposed) return;
            youtubeReady.current = true;
            youtubePlayer.current = instance;
            applyYouTubeSync(instance, pendingSync.current);
            report();
            telemetry = setInterval(report, 1000);
          },
          onStateChange: report,
          onAutoplayBlocked: () => { autoplayBlocked = true; report(); },
          onError: (event) => {
            if (disposed) return;
            playbackError = YT_REASON[event.data] || 'the trailer could not play';
            youtubeReady.current = false;
            clearInterval(telemetry);
            setYtError(playbackError);
            playbackCallback.current?.({ ready: false, error: 'YouTube playback failed.', currentTime: null, isPlaying: false, buffering: false });
            if (!followRef.current) errorAdvance.current('trailer');
          },
        },
      });
    }).catch((error) => {
      if (!disposed) playbackCallback.current?.({ ready: false, error: error.message, currentTime: null, isPlaying: false, buffering: false });
    });
    return () => {
      disposed = true;
      clearInterval(telemetry);
      youtubeReady.current = false;
      youtubePlayer.current = null;
      instance?.destroy();
    };
  }, [server, source.url, source.ok, frameKey]);

  /* Direct HLS Engine lifecycle */
  useEffect(() => {
    if (source.kind !== 'hls' || !source.ok) {
      if (hlsPlayerRef.current) {
        hlsPlayerRef.current.destroy();
        hlsPlayerRef.current = null;
      }
      setHlsAudioState(null);
      setHlsQualityState(null);
      return undefined;
    }

    const videoEl = videoRef.current;
    if (!videoEl) return undefined;

    let hls = new DirectHlsPlayer(videoEl, {
      onAudioTracksChange: (state) => {
        setHlsAudioState(state);
      },
      onLevelsChange: (state) => {
        setHlsQualityState(state);
      },
      onReady: () => {
        setReady(true);
        setFailed(false);
        playbackCallback.current?.({ ready: true, isPlaying: !videoEl.paused, currentTime: videoEl.currentTime, buffering: false });
      },
      onError: () => {
        setFailed(true);
      },
    });

    hlsPlayerRef.current = hls;
    hls.load(source.url);

    const onPlay = () => playbackCallback.current?.({ ready: true, isPlaying: true, currentTime: videoEl.currentTime, buffering: false });
    const onPause = () => playbackCallback.current?.({ ready: true, isPlaying: false, currentTime: videoEl.currentTime, buffering: false });
    const onTimeUpdate = () => playbackCallback.current?.({ ready: true, isPlaying: !videoEl.paused, currentTime: videoEl.currentTime, buffering: false });

    videoEl.addEventListener('play', onPlay);
    videoEl.addEventListener('pause', onPause);
    videoEl.addEventListener('timeupdate', onTimeUpdate);

    return () => {
      videoEl.removeEventListener('play', onPlay);
      videoEl.removeEventListener('pause', onPause);
      videoEl.removeEventListener('timeupdate', onTimeUpdate);
      hls.destroy();
      hlsPlayerRef.current = null;
    };
  }, [server, source.kind, source.url, source.ok, frameKey]);

  useEffect(() => {
    const keys = (e) => {
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
      if (e.key === 'f' || e.key === 'F') toggleFullscreen();
      if (e.key === 't' || e.key === 'T') setTheater((v) => !v);
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  });

  const toggleFullscreen = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen?.();
    else el.requestFullscreen?.();
  }, []);

  const pick = (id, explicitLang = null) => {
    setServer(id);
    if (explicitLang && explicitLang !== 'all') {
      setSelectedCategory(explicitLang);
    } else if (!DUB_SERVER[selectedCategory]?.includes(id) && SERVER_DUB[id]) {
      setSelectedCategory(SERVER_DUB[id]);
    }
    setTriedIds((t) => [...new Set([...t, id])]);
    setPreferredServer(id);
    onProviderChange?.(id);
  };

  /** Map a dubbing choice to its embed host (Hindi/Tamil/Telugu) or back to the default source. */
  const selectDub = (code) => {
    setSelectedCategory(code);
    if (code === 'original') {
      pick(findProvider(preferredServer()) ? preferredServer() : DEFAULT_SERVER, 'hi');
    } else {
      const candidates = DUB_SERVER[code] || [];
      const target = candidates.find((id) => findProvider(id)) || candidates[0];
      if (target) pick(target, code);
    }
  };
  const currentDub = selectedCategory || SERVER_DUB[server] || 'hi';

  /**
   * Reload the frame without changing server — the other escape hatch.
   *
   * Switching servers throws away the page that may already be twenty minutes
   * into a film. Sometimes the stream is fine and only the host's player froze:
   * paused with a dead play button, which is what one of their popunder scripts
   * looks like when it swallows the click. Remounting the iframe re-requests the
   * same URL, and re-arming the watchdog comes free because `frameKey` is one of
   * its dependencies. It is the only control we have over a cross-origin player.
   */
  const reloadFrame = useCallback(() => setFrameKey((k) => k + 1), []);

  const active = findProvider(server);
  /** Live verdict for the server in use — drives the dot on the Playback trigger. */
  const currentVerdict = server === 'trailer' ? null : health?.servers?.[server];
  const currentDead = currentVerdict && currentVerdict.ok === false;

  // Unknown stream audio is never presented as selected or confirmed missing.
  const dubNotice = { tone: 'gold', text: audioState.reason };

  /** Whatever the slide has changed beyond its default, summarised on its trigger. */
  const playbackChips = [
    quality !== DEFAULT_QUALITY && quality !== 'auto' && QUALITY_SHORT[quality],
    subsOnly && 'Subs only',
    !blockPopups && 'Ads allowed',
  ].filter(Boolean);

  const aspect = compact ? 'aspect-video' : theater || fullscreen ? 'aspect-video' : 'aspect-video';

  return (
    <div ref={rootRef} className="flex w-full flex-col">
      {/* server bar */}
      <div className="mb-2.5 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {follow ? (
            <div className="flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-1.5 text-[11.5px] font-bold text-textSub">
              <Users className="h-3.5 w-3.5 text-primary" />
              <span>{active?.label || server}</span>
              <span className="font-normal text-textMuted">host picks the server</span>
            </div>
          ) : (
            <motion.button
              type="button"
              onClick={() => setPanel(true)}
              whileTap={{ scale: 0.97 }}
              transition={spring.snappy}
              title="All Servers & Audio Settings"
              className="group flex items-center gap-2 rounded-xl border border-primary/50 bg-primary/[0.15] px-3.5 py-1.5 text-[12px] font-bold text-white shadow-glow-sm transition-all hover:bg-primary/[0.25]"
            >
              <Sliders className="h-4 w-4 text-primary" />
              <span>Audio & Server Settings</span>
              <span className="rounded-md bg-white/15 px-2 py-0.5 text-[10.5px] font-bold text-primary">
                {DUB_LANGS.find((l) => l.code === currentDub)?.label || 'Hindi (हिन्दी)'}
              </span>
              <span className={`h-2 w-2 shrink-0 rounded-full ${currentDead ? 'bg-gold' : currentVerdict ? 'bg-lime' : 'bg-white/35'}`} />
            </motion.button>
          )}

          {!follow && youtubeKey && server !== 'trailer' && (
            <button
              onClick={() => pick('trailer')}
              title="Play the official HD trailer instead"
              className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.03] px-2.5 py-1.5 text-[11.5px] font-bold text-textSub transition-colors hover:border-white/30 hover:text-white"
            >
              <Check className="h-3 w-3" /> Trailer
            </button>
          )}

          <div className="ml-auto flex items-center gap-1.5">
            <span
              className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-bold text-emerald-400"
              title="Zenith Ad-Shield VPN Active: Popups and ad redirects blocked"
            >
              <Shield className="h-3 w-3 text-emerald-400" />
              <span>Ad-Shield VPN</span>
            </span>
            {party && (
              <Badge tone="violet" title="Room state">
                <Gauge className="h-2.5 w-2.5" /> {party}
              </Badge>
            )}
            {active?.subs && <Badge tone="cyan">Subs</Badge>}
            {!follow && (
              <button onClick={reloadFrame} title="Reload this server" className="grid h-7 w-7 place-items-center rounded-lg border border-white/12 text-textSub hover:border-primary/40 hover:text-white">
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            )}
            {!follow && (
              <button onClick={switchServer} title="Try next server" className="grid h-7 w-7 place-items-center rounded-lg border border-white/12 text-textSub hover:border-primary/40 hover:text-white">
                <SkipForward className="h-3.5 w-3.5" />
              </button>
            )}
            {!follow && (
              <button
                onClick={(e) => { e.stopPropagation(); setTheater((v) => !v); }}
                title={theater ? 'Exit Theater mode (T)' : 'Theater mode (T)'}
                className={`grid h-7 w-7 place-items-center rounded-lg border transition-colors ${theater ? 'border-primary/45 bg-primary/25 text-white' : 'border-white/12 text-textSub hover:border-primary/40 hover:text-white'}`}
              >
                {theater ? <Minimize className="h-3.5 w-3.5" /> : <Expand className="h-3.5 w-3.5" />}
              </button>
            )}
            <button
              onClick={(e) => { e.stopPropagation(); toggleFullscreen(); }}
              title={fullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F)'}
              className={`grid h-7 w-7 place-items-center rounded-lg border transition-colors ${fullscreen ? 'border-primary/45 bg-primary/25 text-white' : 'border-white/12 text-textSub hover:border-primary/40 hover:text-white'}`}
            >
              {fullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* Dubbing shortcuts / Language Category Tabs */}
        {!follow && false && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            <span className="mr-1 flex shrink-0 items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-textMuted">
              <Languages className="h-3 w-3 text-primary" /> Audio Language:
            </span>
            {DUB_LANGS.map((l) => {
              const isSelected = selectedCategory === l.code || (l.code === 'original' && selectedCategory === 'original');
              return (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => selectDub(l.code)}
                  aria-pressed={isSelected}
                  title={`Show ${l.label} servers`}
                  className={`shrink-0 rounded-lg border px-3 py-1 text-[11.5px] font-bold transition-all ${
                    isSelected
                      ? 'border-primary bg-primary text-white shadow-glow-sm'
                      : 'border-white/10 bg-white/[0.04] text-textSub hover:border-white/25 hover:text-white'
                  }`}
                >
                  {l.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Filtered Servers under selected language category */}
        {!follow && false && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            <span className="text-[11px] font-bold uppercase tracking-wider text-textMuted shrink-0 mr-1 flex items-center gap-1">
              <Server className="h-3 w-3 text-secondary" /> {DUB_LANGS.find((l) => l.code === selectedCategory)?.label || 'Selected'} Servers:
            </span>
            {providers
              .filter((p) => p.kind === 'embed' || p.id === 'hls-direct')
              .filter((p) => {
                if (selectedCategory === 'original') return true;
                const allowed = DUB_SERVER[selectedCategory];
                if (allowed) return allowed.includes(p.id);
                return true;
              })
              .map((p) => {
                const isCurrent = p.id === server;
                const isMultiAudio = ['autoembed-multi', '111movies-hindi', 'hindi-smashystream', 'vidnest', 'embedmaster', 'mapple', 'hls-direct', 'vidsrcpm', 'smashy', 'videasy'].includes(p.id);
                const resolved = buildSource(p.id, { tmdbId, type, season, episode, youtubeKey }).provider;
                const popsAds = blockPopups && resolved?.sandboxOk === false;
                return (
                  <button
                    key={p.id}
                    onClick={() => pick(p.id)}
                    title={popsAds ? `${p.blurb}\n\n⚠ This host detects the pop-up cage and refuses to play inside it, so its frame is uncaged.` : p.blurb}
                    className={`shrink-0 flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11.5px] font-semibold transition-all ${
                      isCurrent
                        ? 'border-secondary bg-secondary/80 text-white shadow-sm ring-1 ring-secondary'
                        : 'border-white/10 bg-white/[0.03] text-textSub hover:border-white/25 hover:text-white hover:bg-white/[0.07]'
                    }`}
                  >
                    <span>{p.label.replace('Server ', 'S').replace(' · ', ': ')}</span>
                    {popsAds && <AlertTriangle className="h-2.5 w-2.5 text-gold" />}
                    {isMultiAudio && (
                      <span className={`text-[9px] px-1 py-0.2 rounded font-bold uppercase tracking-wider ${isCurrent ? 'bg-black/30 text-lime' : 'bg-lime/15 text-lime'}`}>
                        Audio
                      </span>
                    )}
                  </button>
                );
              })}
          </div>
        )}
        {!follow && source.kind === 'embed' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-1.5 text-[11px] text-textSub">
            <span className="truncate">
              Playing: <strong className="text-white">{active?.label || server}</strong>
              {nudge ? ' · Wrong language or not playing?' : ''}
            </span>
            <button
              type="button"
              onClick={switchServer}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-primary/45 bg-primary/15 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-primary/25"
            >
              {providers.filter((p) => p.kind === 'embed').length <= 1 ? (
                <>
                  <RefreshCw className="h-3 w-3" />
                  Reload Player
                </>
              ) : (
                <>
                  <SkipForward className="h-3 w-3" />
                  {currentDub === 'hi' ? 'Next Hindi Server' : currentDub === 'en' ? 'Next English Server' : 'Next Server'}
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* dub notice removed */}
      <AnimatePresence>
        {false && dubNotice && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            transition={spring.soft}
            className={`-mt-0.5 mb-2.5 flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] leading-relaxed ${
              dubNotice.tone === 'gold' ? 'border-gold/30 bg-gold/[0.07] text-gold' : 'border-accent/30 bg-accent/[0.07] text-accent'
            }`}
          >
            <Volume2 className="mt-0.5 h-3 w-3 shrink-0" />
            <span className="min-w-0 flex-1">{dubNotice.text}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* YouTube told us the trailer is unplayable — say so, then keep going */}
      <AnimatePresence>
        {ytError && (
          <motion.p
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={spring.snappy}
            className="mb-2 flex items-center gap-1.5 rounded-lg border border-gold/30 bg-gold/10 px-2.5 py-1.5 text-[11.5px] text-gold"
          >
            <AlertTriangle className="h-3 w-3 shrink-0" /> HD trailer: {ytError} — moved you to {active?.label || 'the next server'}.
          </motion.p>
        )}
      </AnimatePresence>

      {/* frame */}
      <motion.div
        ref={wrapRef}
        layout
        initial={false}
        animate={{ scale: 1 }}
        className={`film-grain relative overflow-hidden rounded-xl border bg-black shadow-cinema transition-[max-height] duration-500 ease-cinema max-sm:order-first max-sm:-mx-3 max-sm:mb-3 sm:rounded-2xl ${
          fullscreen ? 'h-screen rounded-none border-0' : `${aspect} border-white/[0.07] ${theater ? 'max-h-[78vh]' : ''}`
        }`}
      >
        <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(circle_at_50%_45%,#12121c_0%,#05050a_70%)]">
          {/* pre-roll animation while the upstream answers */}
          {!ready && !revealed && !failed && (
            <motion.div variants={stagger(0, 0.1)} initial="hidden" animate="show" className="absolute inset-0 z-20 grid place-items-center bg-black/85 backdrop-blur-sm">
              <div className="text-center">
                <div className="mx-auto mb-4 flex h-10 items-end gap-1.5">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <span key={i} className="w-1.5 origin-bottom animate-eq rounded-full bg-primary" style={{ height: 26, animationDelay: `${i * 0.12}s` }} />
                  ))}
                </div>
                <p className="font-display text-[15px] font-bold text-white">{follow ? 'Starting with the party' : `Warming up ${active?.label || 'server'}`}</p>
                <p className="mt-1 max-w-[34ch] text-[12px] text-textMuted">
                  {source.ok ? (follow ? 'Your host picked this server — the stream should come up any second' : 'Loading stream… switching server automatically if it stalls') : source.reason}
                </p>
                {!follow && (
                  <button onClick={switchServer} className="mt-4 flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-[11px] font-bold text-textSub hover:border-primary/45 hover:text-white">
                    <RefreshCw className="h-3 w-3" /> Try another server
                  </button>
                )}
              </div>
            </motion.div>
          )}
          {!ready && revealed && !failed && !follow && (
            <div className="pointer-events-none absolute inset-x-0 top-2.5 z-20 flex justify-center px-3">
              <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/15 bg-black/75 px-3 py-1 text-[11px] text-textSub backdrop-blur-md">
                <Spinner size={12} />
                <span>Connecting {active?.label || 'server'}…</span>
                <button onClick={switchServer} className="font-bold text-primary hover:underline">Next server</button>
              </div>
            </div>
          )}

          {failed && follow && (
            <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={spring.soft} className="z-20 max-w-[38ch] px-6 text-center">
              <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl border border-primary/35 bg-primary/10">
                <Users className="h-6 w-6 text-primary" />
              </div>
              <p className="font-display text-base font-bold text-white">This server is stalling for you</p>
              <p className="mt-2 text-[13px] leading-relaxed text-textSub">
                Your host chooses the server so everyone watches the same feed. Ask them to switch, or leave and rejoin the room.
              </p>
            </motion.div>
          )}

          {failed && !follow && (
            <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={spring.soft} className="z-20 max-w-[42ch] px-6 text-center">
              <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl border border-gold/35 bg-gold/10">
                <AlertTriangle className="h-6 w-6 text-gold" />
              </div>
              <p className="font-display text-base font-bold text-white">{ready ? 'Every server we know has now been on screen' : 'No server could start this title'}</p>
              <p className="mt-2 text-[13px] leading-relaxed text-textSub">
                {source.ok === false ? source.reason : `The attempted server chain for ${type === 'tv' ? `S${season}E${episode}` : 'this film'} is exhausted.`}{' '}
                We cannot inspect the video inside these external players, so this does not confirm that the title or an audio track is unavailable. Retry, choose a server manually, or use an official trailer.
                {ready ? ' That also means this panel can be wrong: if the frame behind it is in fact playing, say so and it stays.' : ''}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {ready && (
                  <button
                    onClick={() => {
                      setFailed(false);
                      setNudge(false);
                      nudged.current = true;
                    }}
                    className="flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-[13px] font-bold text-white hover:bg-primaryLight"
                  >
                    <Check className="h-3.5 w-3.5" /> It is playing — carry on
                  </button>
                )}
                <button onClick={() => { setFailed(false); setTriedIds([]); if (!advance(server, true)) reloadFrame(); }} className="flex items-center gap-1.5 rounded-xl border border-white/15 px-4 py-2 text-[13px] font-bold text-textSub hover:text-white">
                  <RefreshCw className="h-3.5 w-3.5" /> Retry chain
                </button>
                {youtubeKey && (
                  <button onClick={() => pick('trailer')} className="flex items-center gap-1.5 rounded-xl border border-white/15 px-4 py-2 text-[13px] font-bold text-textSub hover:text-white">
                    <Check className="h-3.5 w-3.5" /> Play HD trailer instead
                  </button>
                )}
              </div>
            </motion.div>
          )}

          {source.ok && source.kind === 'hls' ? (
            <video
              ref={videoRef}
              key={`hls-${server}-${tmdbId}-${frameKey}`}
              controls
              playsInline
              className="absolute inset-0 z-10 h-full w-full object-contain bg-black"
            />
          ) : source.ok ? (
            <iframe
              ref={frameRef}
              key={`${server}-${tmdbId}-${type}-${season}-${episode}-${frameKey}-${cage ? 'caged' : 'open'}`}
              src={source.url}
              // The pop-under cage itself: omitting `allow-popups` is what stops a
              // third-party frame from opening an ad tab, at browser level. Without
              // this attribute the badge below would be describing nothing.
              sandbox={cage ? CAGE : undefined}
              title={title || 'ZenithFlix player'}
              onLoad={() => {
                readyRef.current = true;
                startBy.current = 0;
                silentBy.current = source.kind === 'trailer' ? 0 : Date.now() + SILENT_FRAME_BUDGET_MS;
                setReady(true);
                setFailed(false);
              }}
              onError={() => {
                if (!follow) {
                  const nextId = advance();
                  if (nextId) {
                    toast(`Server failed — switched to ${findProvider(nextId)?.label || nextId}`);
                    return;
                  }
                }
                setFailed(true);
              }}
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              allowFullScreen
              referrerPolicy="origin-when-cross-origin"
              className={`absolute inset-0 z-10 h-full w-full border-0 ${ready || revealed ? 'opacity-100' : 'opacity-0'} transition-opacity duration-500`}
            />
          ) : (
            <div className="absolute inset-0 z-10 grid place-items-center">
              <Spinner size={22} />
            </div>
          )}
        </div>



        {/* Player controls: pinned bottom-right INSIDE the fullscreen container.
            Auto-hides cleanly when movie starts, reveals on hover or touch */}
        <div
          onMouseEnter={wakeCornerControls}
          onMouseMove={wakeCornerControls}
          onTouchStart={wakeCornerControls}
          className={`absolute right-2 bottom-2 z-40 flex items-center gap-1 p-1 rounded-xl transition-all duration-300 ${
            showCornerControls
              ? 'opacity-100 pointer-events-auto'
              : 'opacity-0 pointer-events-none hover:opacity-100 hover:pointer-events-auto'
          }`}
        >
          {!follow && (
            <button
              onClick={(e) => { e.stopPropagation(); setPanel(true); }}
              title="Playback settings"
              className={`grid h-8 w-8 place-items-center rounded-lg border backdrop-blur-md transition-colors ${panel ? 'border-primary/45 bg-primary/25 text-white' : 'border-white/15 bg-black/60 text-white/80 hover:text-white'}`}
            >
              <Sliders className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            onClick={(e) => { e.stopPropagation(); setTheater((v) => !v); }}
            title={theater ? 'Exit Theater mode (T)' : 'Theater mode (T)'}
            className={`grid h-8 w-8 place-items-center rounded-lg border backdrop-blur-md transition-colors ${theater ? 'border-primary/45 bg-primary/25 text-white' : 'border-white/15 bg-black/60 text-white/80 hover:text-white'}`}
          >
            {theater ? <Minimize className="h-3.5 w-3.5" /> : <Expand className="h-3.5 w-3.5" />}
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); toggleFullscreen(); }}
            title={fullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F)'}
            className={`grid h-8 w-8 place-items-center rounded-lg border backdrop-blur-md transition-colors ${fullscreen ? 'border-primary/45 bg-primary/25 text-white' : 'border-white/15 bg-black/60 text-white/80 hover:text-white'}`}
          >
            {fullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
          </button>
        </div>
      </motion.div>

      <PlaybackPanel
        open={panel}
        onClose={() => setPanel(false)}
        providers={providers}
        health={health}
        server={server}
        onServer={pick}
        audioState={audioState}
        qualityState={qualityState}
        quality={quality}
        onQuality={setQuality}
        subsOnly={subsOnly}
        onSubsOnly={setSubsOnly}
        blockPopups={blockPopups}
        onBlockPopups={setBlockPopups}
        dubs={dubs && dubs.type === type && String(dubs.id) === String(tmdbId) ? dubs : null}
        title={title}
        onSelectAudioTrack={(trackId) => hlsPlayerRef.current?.setAudioTrack(trackId)}
        onSelectLevel={(levelId) => hlsPlayerRef.current?.setLevel(levelId)}
      />
    </div>
  );
}
