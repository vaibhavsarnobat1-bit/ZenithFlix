/**
 * Player source registry — the single source of truth for every stream URL.
 *
 * `kind: 'trailer'` → built from TMDB's YouTube trailer list. Availability,
 *                      embedding permission and rights depend on the uploader.
 * `kind: 'embed'`   → third-party iframe player, framed directly.
 * `kind: 'proxy'`   → same upstream, fetched by /api/proxy/stream and stripped
 *                      of ad scripts before it reaches the iframe. No registry
 *                      entry ships as a proxy any more: the strip needs an
 *                      always-on host, so the server bar is embeds only. The
 *                      route stays for local experimentation.
 *
 * URLs live in `patterns` (string templates) so the browser can interpolate the
 * exact same shape the server uses — no duplicated templates, no drift.
 */

const P = (id, label, extra = {}) => ({
  id,
  label,
  ...extra,
  audio: [],
  langParam: null,
  ownAudioMenu: false,
  audioControl: {
    status: 'unsupported',
    canSelect: false,
    reason: 'No verified audio-track API is connected for this iframe provider.',
  },
});

/** Substitute {tmdbId} {season} {episode} placeholders. */
function interpolate(pattern, args) {
  return pattern
    .replace(/\{tmdbId\}/g, String(args.tmdbId))
    .replace(/\{season\}/g, String(args.season || 1))
    .replace(/\{episode\}/g, String(args.episode || 1));
}

const PROVIDERS = [
  P('trailer', 'HD Trailer', {
    kind: 'trailer',
    blurb: 'Trailer listed by TMDB. Availability and embedding permission depend on YouTube and the uploader.',
    quality: '1080p',
  }),

  P('autoembed-multi', '⚡ Nxsha · Multi-Lang (Mahalala / Nitro / CastVid)', {
    kind: 'embed',
    blurb: 'Nxsha Multi-Language player with Mahalala - [Multi-Lang], Multi-bill-[Multi-Lang], CastVid, Nitro - [Multi-Lang], Icemango, AwsPly-[Multi-Lang] & StremFx built-in servers (strict ad-free sandbox).',
    quality: '1080p',
    tier: 1,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://nxsha.space/embed/movie/{tmdbId}',
      tv: 'https://nxsha.space/embed/tv/{tmdbId}/{season}/{episode}',
    },
  }),
];

const byId = (id) => PROVIDERS.find((p) => p.id === id);

/**
 * Order the watchdog walks when a server refuses to start.
 * Cage-tolerant hosts lead: with the pop-up guard on, a host that sulks inside
 * a sandbox wastes the whole startup budget before the watchdog moves on.
 */
const FALLBACK_ORDER = ['autoembed-multi'];

/** Embed servers only — used for host allowlisting and reachability probes. */
const EMBED_IDS = PROVIDERS.filter((p) => p.kind === 'embed').map((p) => p.id);

/**
 * Upstream URL for a provider. Proxy entries resolve through their `upstream`,
 * so each host's URL shape is declared exactly once.
 * Audio language requests are ignored without a verified audio-track API.
 */
function buildUpstreamUrl(providerId, args) {
  const provider = byId(providerId);
  if (!provider) return null;
  const source = provider.kind === 'proxy' ? byId(provider.upstream) : provider;
  if (!source?.patterns) return null;
  const key = args.type === 'tv' ? 'tv' : 'movie';
  return interpolate(source.patterns[key], args);
}

/**
 * Resolve what the <iframe> should load.
 * Returns { ok:false, reason } instead of throwing, so the player can show a
 * per-server explanation rather than a blank black box.
 */
function resolve(providerId, args) {
  const provider = byId(providerId);
  if (!provider) return { ok: false, reason: `Unknown server "${providerId}"` };

  if (provider.kind === 'trailer') {
    if (!args.youtubeKey) return { ok: false, reason: 'No official trailer on TMDB for this title' };
    // YouTube throws "Error 153" when enablejsapi is on but the embedding
    // origin cannot be resolved, so pass it through when the caller knows it.
    const origin = args.origin ? `&origin=${encodeURIComponent(args.origin)}` : '';
    return {
      ok: true,
      kind: 'trailer',
      provider,
      url: `https://www.youtube-nocookie.com/embed/${args.youtubeKey}?autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1${origin}`,
    };
  }

  if (provider.kind === 'proxy') {
    const qs = new URLSearchParams({ provider: provider.id, tmdbId: String(args.tmdbId), type: args.type || 'movie' });
    if (args.type === 'tv') {
      qs.set('season', String(args.season || 1));
      qs.set('episode', String(args.episode || 1));
    }
    return { ok: true, kind: 'proxy', provider, url: `${args.origin || ''}/api/proxy/stream?${qs.toString()}` };
  }

  if (provider.kind === 'hls') {
    const key = args.type === 'tv' ? 'tv' : 'movie';
    const url = provider.patterns?.[key] || provider.patterns?.movie || args.customHlsUrl;
    return { ok: true, kind: 'hls', provider, url };
  }

  return { ok: true, kind: 'embed', provider, url: buildUpstreamUrl(provider.id, args) };
}

/** JSON shape served at GET /api/proxy/providers (browser interpolates it). */
function serialize() {
  return PROVIDERS.map((p) => ({
    id: p.id,
    label: p.label,
    kind: p.kind,
    upstream: p.upstream || null,
    blurb: p.blurb,
    audio: [],
    quality: p.quality,
    tier: p.tier || 1,
    subs: Boolean(p.subs),
    langParam: null,
    sandboxOk: Boolean(p.sandboxOk),
    ownAudioMenu: false,
    audioControl: {
      status: 'unsupported',
      canSelect: false,
      reason: 'No verified audio-track API is connected for this iframe provider.',
    },
    patterns: p.patterns || null,
  }));
}

module.exports = {
  PROVIDERS,
  byId,
  resolve,
  buildUpstreamUrl,
  interpolate,
  serialize,
  FALLBACK_ORDER,
  EMBED_IDS,
};
