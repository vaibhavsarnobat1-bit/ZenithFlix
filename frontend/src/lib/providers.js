/**
 * Browser side of the provider registry.
 *
 * Templates are fetched from the backend (GET /api/proxy/providers) so the URL
 * shapes live in exactly one file — backend/lib/providers.js. `FALLBACK` keeps
 * the server bar usable during the first paint or if the API call is slow.
 */
import { API } from './config';
import { titleLanguageMetadata } from './audio.js';

// Ignore legacy registry claims: no iframe provider has a verified track API.
function unsupportedAudio(provider) {
  return {
    ...provider,
    audio: [],
    langParam: null,
    ownAudioMenu: false,
    audioControl: {
      status: 'unsupported',
      canSelect: false,
      reason: 'No verified audio-track API is connected for this iframe provider.',
    },
  };
}

const FALLBACK = [
  { id: 'trailer', label: 'HD Trailer', kind: 'trailer', quality: '1080p', tier: 2, blurb: 'Trailer listed by TMDB. Availability and embedding permission depend on YouTube and the uploader.', patterns: null },
  {
    id: 'nxsha-nitro', label: '⚡ Hindi Hub 1 · Nitro - [Multi-Lang]', kind: 'embed', quality: '1080p', tier: 1, subs: true, sandboxOk: true,
    blurb: 'Nxsha Nitro Multi-Language server (Hindi / Multi-Audio, fast startup, strict ad-free sandbox).',
    patterns: { movie: 'https://nxsha.space/embed/movie/{tmdbId}?server=Nitro%20-%20%5BMulti-Lang%5D', tv: 'https://nxsha.space/embed/tv/{tmdbId}/{season}/{episode}?server=Nitro%20-%20%5BMulti-Lang%5D' },
  },
  {
    id: 'nxsha-awsply', label: '⚡ Hindi Hub 2 · AwsPly - [Multi-Lang]', kind: 'embed', quality: '1080p', tier: 1, subs: true, sandboxOk: true,
    blurb: 'Nxsha AwsPly Multi-Language server (Hindi / Multi-Audio, strict ad-free sandbox).',
    patterns: { movie: 'https://nxsha.space/embed/movie/{tmdbId}?server=AwsPly-%5BMulti-Lang%5D', tv: 'https://nxsha.space/embed/tv/{tmdbId}/{season}/{episode}?server=AwsPly-%5BMulti-Lang%5D' },
  },
  {
    id: 'nxsha-mahalala', label: '⚡ Hindi Hub 3 · Mahalala - [Multi-Lang]', kind: 'embed', quality: '1080p', tier: 1, subs: true, sandboxOk: true,
    blurb: 'Nxsha Mahalala Multi-Language server (Hindi / Multi-Audio, strict ad-free sandbox).',
    patterns: { movie: 'https://nxsha.space/embed/movie/{tmdbId}?server=Mahalala%20-%20%5BMulti-Lang%5D', tv: 'https://nxsha.space/embed/tv/{tmdbId}/{season}/{episode}?server=Mahalala%20-%20%5BMulti-Lang%5D' },
  },
  {
    id: 'nxsha-multibill', label: '⚡ Hindi Hub 4 · Multi-bill - [Multi-Lang]', kind: 'embed', quality: '1080p', tier: 1, subs: true, sandboxOk: true,
    blurb: 'Nxsha Multi-bill Multi-Language server (Hindi / Multi-Audio, strict ad-free sandbox).',
    patterns: { movie: 'https://nxsha.space/embed/movie/{tmdbId}?server=Multi-bill-%5BMulti-Lang%5D', tv: 'https://nxsha.space/embed/tv/{tmdbId}/{season}/{episode}?server=Multi-bill-%5BMulti-Lang%5D' },
  },
  {
    id: 'autoembed-multi', label: '🔥 Nxsha · Auto Multi-Lang', kind: 'embed', quality: '1080p', tier: 1, subs: true, sandboxOk: true,
    blurb: 'Nxsha Multi-Language player with built-in server menu (Nitro, AwsPly, Mahalala, Multi-bill, CastVid, Icemango, StremFx).',
    patterns: { movie: 'https://nxsha.space/embed/movie/{tmdbId}', tv: 'https://nxsha.space/embed/tv/{tmdbId}/{season}/{episode}' },
  },
  {
    id: 'zxc-tamil', label: '⚡ Tamil Dub', kind: 'embed', quality: '1080p', tier: 2, subs: true,
    blurb: 'Tamil Dub priority stream (?dubLang=ta).',
    patterns: { movie: 'https://zxcstream.cc/player/movie/{tmdbId}?dubLang=ta', tv: 'https://zxcstream.cc/player/tv/{tmdbId}/{season}/{episode}?dubLang=ta' },
  },
  {
    id: 'zxc-telugu', label: '⚡ Telugu Dub', kind: 'embed', quality: '1080p', tier: 2, subs: true,
    blurb: 'Telugu Dub priority stream (?dubLang=te).',
    patterns: { movie: 'https://zxcstream.cc/player/movie/{tmdbId}?dubLang=te', tv: 'https://zxcstream.cc/player/tv/{tmdbId}/{season}/{episode}?dubLang=te' },
  },
  {
    id: 'vidlink', label: 'Server 1 · VidLink', kind: 'embed', quality: 'up to 1080p', tier: 2, subs: true,
    blurb: 'Lean player, least overlay chrome.',
    patterns: { movie: 'https://vidlink.pro/movie/{tmdbId}', tv: 'https://vidlink.pro/tv/{tmdbId}/{season}/{episode}' },
  },
  {
    id: 'vidsrcpm', label: 'Server 2 · VidSrc.pm', kind: 'embed', quality: 'up to 1080p', tier: 2, subs: true,
    blurb: 'Full HTML5 player: subtitles, auto next-episode.',
    patterns: { movie: 'https://vidsrc.pm/embed/movie/{tmdbId}', tv: 'https://vidsrc.pm/embed/tv/{tmdbId}/{season}/{episode}' },
  },
  {
    id: '2embed', label: 'Server 3 · 2Embed', kind: 'embed', quality: 'up to 1080p', tier: 2,
    blurb: 'Has its own internal server picker — uncaged fallback.',
    patterns: { movie: 'https://www.2embed.cc/embed/{tmdbId}', tv: 'https://www.2embed.cc/embedtv/{tmdbId}?s={season}&e={episode}' },
  },
  {
    id: 'autoembed', label: 'Server 4 · AutoEmbed', kind: 'embed', quality: 'up to 1080p', tier: 2,
    blurb: 'Embedded player on player.autoembed.co.',
    patterns: { movie: 'https://player.autoembed.co/embed/movie/{tmdbId}', tv: 'https://player.autoembed.co/embed/tv/{tmdbId}/{season}/{episode}' },
  },
  {
    id: 'smashy', label: 'Server 5 · SmashyStream', kind: 'embed', quality: 'up to 1080p', tier: 2,
    blurb: 'Aggregator across several internal servers.',
    patterns: { movie: 'https://player.smashystream.com/playere.php?tmdb={tmdbId}', tv: 'https://player.smashystream.com/playere.php?tmdb={tmdbId}&season={season}&episode={episode}' },
  },
  {
    id: 'vidfast', label: 'Server 6 · VidFast', kind: 'embed', quality: 'up to 4K', tier: 3, subs: true,
    blurb: '4K source — use VidNest or PrimeSrc if it stalls.',
    patterns: { movie: 'https://vidfast.pro/movie/{tmdbId}?autoPlay=true', tv: 'https://vidfast.pro/tv/{tmdbId}/{season}/{episode}?autoPlay=true' },
  },
  {
    id: 'videasy', label: 'Server 7 · Videasy', kind: 'embed', quality: 'up to 1080p', tier: 2, subs: true,
    blurb: 'Subtitles and source fallback.',
    patterns: { movie: 'https://player.videasy.net/movie/{tmdbId}', tv: 'https://player.videasy.net/tv/{tmdbId}/{season}/{episode}' },
  },
  {
    id: 'vidfastvc', label: 'Server 8 · VidFast Mirror', kind: 'embed', quality: 'up to 4K', tier: 3, subs: true,
    blurb: 'VidFast second domain.',
    patterns: { movie: 'https://vidfast.vc/movie/{tmdbId}?autoPlay=true', tv: 'https://vidfast.vc/tv/{tmdbId}/{season}/{episode}?autoPlay=true' },
  },
  {
    id: 'vidnest', label: 'Server 9 · VidNest (Multi-Audio)', kind: 'embed', quality: 'up to 1080p', tier: 2, subs: true,
    blurb: 'Multi-audio player with built-in server/audio switcher and sandbox support.',
    patterns: { movie: 'https://vidnest.fun/movie/{tmdbId}', tv: 'https://vidnest.fun/tv/{tmdbId}/{season}/{episode}' },
  },
  {
    id: 'primesrc', label: 'Server 10 · PrimeSrc', kind: 'embed', quality: 'up to 1080p', tier: 2, subs: true,
    blurb: 'Multi-source aggregator fallback with sandbox support.',
    patterns: { movie: 'https://primesrc.me/embed/movie?tmdb={tmdbId}', tv: 'https://primesrc.me/embed/tv?tmdb={tmdbId}&season={season}&episode={episode}' },
  },
  {
    id: '111movies', label: 'Server 11 · 111Movies', kind: 'embed', quality: 'up to 1080p', tier: 2, subs: true,
    blurb: 'Fast player with subtitles, multi-audio picker & sandbox support.',
    patterns: { movie: 'https://111movies.net/movie/{tmdbId}', tv: 'https://111movies.net/tv/{tmdbId}/{season}/{episode}' },
  },
  {
    id: 'vidsrcsu', label: 'Server 12 · VidSrc.su', kind: 'embed', quality: 'up to 1080p', tier: 2, subs: true,
    blurb: 'VidSrc mirror with multi-server sources and sandbox support.',
    patterns: { movie: 'https://vidsrc.su/embed/movie/{tmdbId}', tv: 'https://vidsrc.su/embed/tv/{tmdbId}/{season}/{episode}' },
  },
  {
    id: 'vidfastin', label: 'Server 13 · VidFast India', kind: 'embed', quality: 'up to 4K', tier: 3, subs: true,
    blurb: 'VidFast .in mirror (up to 4K).',
    patterns: { movie: 'https://vidfast.in/movie/{tmdbId}?autoPlay=true', tv: 'https://vidfast.in/tv/{tmdbId}/{season}/{episode}?autoPlay=true' },
  },
  {
    id: 'vidrock', label: 'Server 14 · VidRock', kind: 'embed', quality: 'up to 1080p', tier: 2, subs: true,
    blurb: 'Backup multi-source player (runs uncaged).',
    patterns: { movie: 'https://vidrock.net/movie/{tmdbId}', tv: 'https://vidrock.net/tv/{tmdbId}/{season}/{episode}' },
  },
  {
    id: 'vidapi', label: 'Server 15 · VidAPI', kind: 'embed', quality: 'up to 1080p', tier: 2, subs: true,
    blurb: 'Backup aggregator player (runs uncaged).',
    patterns: { movie: 'https://vidapi.xyz/embed/movie/{tmdbId}', tv: 'https://vidapi.xyz/embed/tv/{tmdbId}/{season}/{episode}' },
  },
].map(unsupportedAudio);

const FALLBACK_ORDER = [
  'nxsha-nitro', 'nxsha-awsply', 'nxsha-mahalala', 'nxsha-multibill', 'autoembed-multi',
  'vidsrcpm', 'vidlink', 'smashy', 'autoembed', '2embed', 'vidnest', 'primesrc',
  '111movies', 'vidsrcsu', 'vidfastin', 'vidfast', 'vidfastvc', 'videasy', 'vidrock', 'vidapi',
];

// Hosts that detect iframe sandbox and show a wall instead of playing.
const CAGE_SNIFFERS = ['zxc-tamil', 'zxc-telugu', 'vidlink', 'autoembed', '2embed', 'vidrock', 'vidapi'];
for (const p of FALLBACK) {
  if (p.kind === 'embed') p.sandboxOk = !CAGE_SNIFFERS.includes(p.id);
}

/**
 * Server a viewer lands on before the backend health probe answers.
 * Nitro - [Multi-Lang] leads so shows don't get stuck on Multi-bill's infinite spinner.
 */
export const DEFAULT_SERVER = 'nxsha-nitro';

let registry = null;
let healthPromise = null;
let health = null;

/**
 * Ask the backend which embed hosts are alive and frameable right now.
 * Resolves to { servers: {id:{ok,reason}}, working: [ids] } — never rejects,
 * because a failed probe must not take the player down with it.
 */
export function loadHealth() {
  if (health) return Promise.resolve(health);
  if (!healthPromise) {
    healthPromise = fetch(`${API}/proxy/health`, { signal: AbortSignal.timeout?.(15000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        health = data && data.servers ? data : { servers: {}, working: FALLBACK_ORDER };
        return health;
      })
      .catch(() => {
        health = { servers: {}, working: FALLBACK_ORDER };
        return health;
      });
  }
  return healthPromise;
}

export function healthSnapshot() {
  return health;
}

export async function loadProviders(force = false) {
  if (registry && !force) return registry;
  try {
    const res = await fetch(`${API}/proxy/providers`, { signal: AbortSignal.timeout?.(9000) });
    if (!res.ok) throw new Error(`providers ${res.status}`);
    const data = await res.json();
    registry = {
      providers: data.providers?.length ? data.providers.map(unsupportedAudio) : FALLBACK,
      fallbackOrder: data.fallbackOrder?.length ? data.fallbackOrder : FALLBACK_ORDER,
    };
  } catch {
    registry = { providers: FALLBACK, fallbackOrder: FALLBACK_ORDER };
  }
  return registry;
}

export function resetProvidersCache() {
  registry = null;
  health = null;
  healthPromise = null;
}

export function providersSync() {
  return registry?.providers || FALLBACK;
}

export function findProvider(id) {
  return providersSync().find((p) => p.id === id) || null;
}

export function interpolate(pattern, args) {
  return String(pattern)
    .replace(/\{tmdbId\}/g, String(args.tmdbId))
    .replace(/\{season\}/g, String(args.season || 1))
    .replace(/\{episode\}/g, String(args.episode || 1));
}

/**
 * Audio language requests are ignored without a verified audio-track API.
 * @returns {{ok:boolean, url?:string, kind?:string, provider?:object, reason?:string, langApplied:boolean}}
 */
export function buildSource(providerId, args) {
  const provider = findProvider(providerId);
  if (!provider) return { ok: false, reason: `Server "${providerId}" is not in the registry`, langApplied: false };

  if (provider.kind === 'trailer') {
    if (!args.youtubeKey) return { ok: false, reason: 'No official trailer on TMDB for this title', langApplied: false };
    // YouTube throws "Error 153" when enablejsapi is on but the player cannot
    // resolve its embedding origin, so always pass it explicitly.
    const origin = typeof window === 'undefined' ? '' : `&origin=${encodeURIComponent(window.location.origin)}`;
    return {
      ok: true,
      kind: 'trailer',
      provider,
      url: `https://www.youtube-nocookie.com/embed/${args.youtubeKey}?autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1${origin}`,
      langApplied: false,
    };
  }

  if (provider.kind === 'hls') {
    const key = args.type === 'tv' ? 'tv' : 'movie';
    const url = provider.patterns?.[key] || provider.patterns?.movie || args.customHlsUrl;
    if (!url) return { ok: false, reason: 'No HLS stream URL configured', langApplied: false };
    return { ok: true, kind: 'hls', provider, url, langApplied: false };
  }

  const key = args.type === 'tv' ? 'tv' : 'movie';
  if (!provider.patterns?.[key]) return { ok: false, reason: `${provider.label} has no ${key} template`, langApplied: false };
  const url = interpolate(provider.patterns[key], args);
  return { ok: true, kind: 'embed', provider, url, langApplied: false };
}

/** Servers the watchdog may auto-advance through (never auto-lands on trailer). */
export function embedServerIds() {
  return providersSync().filter((p) => p.kind === 'embed' || p.kind === 'hls').map((p) => p.id);
}

export const AUDIO_LABELS = {
  original: 'Original audio',
  hi: 'Hindi dubbed',
  ta: 'Tamil dubbed',
  te: 'Telugu dubbed',
  ml: 'Malayalam dubbed',
  kn: 'Kannada dubbed',
  mr: 'Marathi dubbed',
  bn: 'Bengali dubbed',
  pa: 'Punjabi dubbed',
  gu: 'Gujarati dubbed',
  ur: 'Urdu dubbed',
  en: 'English',
  ja: 'Japanese',
  ko: 'Korean',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  it: 'Italian',
  pt: 'Portuguese',
  ru: 'Russian',
  zh: 'Chinese',
  ar: 'Arabic',
  tr: 'Turkish',
  id: 'Indonesian',
  th: 'Thai',
  vi: 'Vietnamese',
  // TMDB reports these for Hollywood titles too; without a name the UI falls
  // back to the raw code and "HE dubbed" reads like a typo.
  he: 'Hebrew',
  uk: 'Ukrainian',
  fa: 'Persian',
  el: 'Greek',
  cs: 'Czech',
  da: 'Danish',
  nl: 'Dutch',
  fi: 'Finnish',
  hu: 'Hungarian',
  no: 'Norwegian',
  pl: 'Polish',
  ro: 'Romanian',
  sv: 'Swedish',
  tl: 'Filipino',
  ms: 'Malay',
};

/** ISO 639-1 → display name for title language metadata, not observed tracks. */
export function languageName(code) {
  if (!code) return '';
  if (code === 'original') return 'Original audio';
  return AUDIO_LABELS[code]?.replace(/ dubbed$/, '') || code.toUpperCase();
}

/**
 * Load per-title language metadata, not evidence of this iframe's audio tracks.
 * Cache successful metadata only; failures remain retryable. Concurrent requests
 * for the same title share one in-flight request.
 */
const dubCache = new Map();
const dubInflight = new Map();
export async function loadDubs(type, id) {
  const unavailable = () => ({ ...titleLanguageMetadata(null), type, id: Number(id) || id });
  if (!Number.isSafeInteger(Number(id)) || Number(id) <= 0) return unavailable();
  const key = `${type}:${id}`;
  if (dubCache.has(key)) return dubCache.get(key);
  if (dubInflight.has(key)) return dubInflight.get(key);
  const job = fetch(`${API}/tmdb/dubs?type=${type}&id=${id}`, { signal: AbortSignal.timeout?.(9000) })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      const metadata = titleLanguageMetadata(data);
      if (metadata.status === 'unavailable') return unavailable();
      dubCache.set(key, metadata);
      return metadata;
    })
    .catch(unavailable)
    .finally(() => dubInflight.delete(key));
  dubInflight.set(key, job);
  return job;
}
