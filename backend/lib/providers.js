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

  P('nxsha-nitro', '⚡ Hindi Hub 1 · Nitro - [Multi-Lang]', {
    kind: 'embed',
    blurb: 'Nxsha Nitro Multi-Language server (Hindi / Multi-Audio, fast startup, strict ad-free sandbox).',
    quality: '1080p',
    tier: 1,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://nxsha.space/embed/movie/{tmdbId}?server=Nitro%20-%20%5BMulti-Lang%5D',
      tv: 'https://nxsha.space/embed/tv/{tmdbId}/{season}/{episode}?server=Nitro%20-%20%5BMulti-Lang%5D',
    },
  }),

  P('nxsha-awsply', '⚡ Hindi Hub 2 · AwsPly - [Multi-Lang]', {
    kind: 'embed',
    blurb: 'Nxsha AwsPly Multi-Language server (Hindi / Multi-Audio, strict ad-free sandbox).',
    quality: '1080p',
    tier: 1,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://nxsha.space/embed/movie/{tmdbId}?server=AwsPly-%5BMulti-Lang%5D',
      tv: 'https://nxsha.space/embed/tv/{tmdbId}/{season}/{episode}?server=AwsPly-%5BMulti-Lang%5D',
    },
  }),

  P('nxsha-mahalala', '⚡ Hindi Hub 3 · Mahalala - [Multi-Lang]', {
    kind: 'embed',
    blurb: 'Nxsha Mahalala Multi-Language server (Hindi / Multi-Audio, strict ad-free sandbox).',
    quality: '1080p',
    tier: 1,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://nxsha.space/embed/movie/{tmdbId}?server=Mahalala%20-%20%5BMulti-Lang%5D',
      tv: 'https://nxsha.space/embed/tv/{tmdbId}/{season}/{episode}?server=Mahalala%20-%20%5BMulti-Lang%5D',
    },
  }),

  P('nxsha-multibill', '⚡ Hindi Hub 4 · Multi-bill - [Multi-Lang]', {
    kind: 'embed',
    blurb: 'Nxsha Multi-bill Multi-Language server (Hindi / Multi-Audio, strict ad-free sandbox).',
    quality: '1080p',
    tier: 1,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://nxsha.space/embed/movie/{tmdbId}?server=Multi-bill-%5BMulti-Lang%5D',
      tv: 'https://nxsha.space/embed/tv/{tmdbId}/{season}/{episode}?server=Multi-bill-%5BMulti-Lang%5D',
    },
  }),

  P('autoembed-multi', '🔥 Nxsha · Auto Multi-Lang', {
    kind: 'embed',
    blurb: 'Nxsha Multi-Language player with built-in server menu (Nitro, AwsPly, Mahalala, Multi-bill, CastVid, Icemango, StremFx).',
    quality: '1080p',
    tier: 1,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://nxsha.space/embed/movie/{tmdbId}',
      tv: 'https://nxsha.space/embed/tv/{tmdbId}/{season}/{episode}',
    },
  }),

  P('zxc-tamil', '⚡ Server: Tamil Dub', {
    kind: 'embed',
    blurb: 'Tamil Dub priority stream from ZXCStream.',
    quality: 'up to 1080p',
    tier: 2,
    subs: true,
    sandboxOk: false,
    patterns: {
      movie: 'https://zxcstream.cc/player/movie/{tmdbId}?dubLang=ta',
      tv: 'https://zxcstream.cc/player/tv/{tmdbId}/{season}/{episode}?dubLang=ta',
    },
  }),

  P('zxc-telugu', '⚡ Server: Telugu Dub', {
    kind: 'embed',
    blurb: 'Telugu Dub priority stream from ZXCStream.',
    quality: 'up to 1080p',
    tier: 2,
    subs: true,
    sandboxOk: false,
    patterns: {
      movie: 'https://zxcstream.cc/player/movie/{tmdbId}?dubLang=te',
      tv: 'https://zxcstream.cc/player/tv/{tmdbId}/{season}/{episode}?dubLang=te',
    },
  }),

  P('vidlink', 'Server 1 · VidLink', {
    kind: 'embed',
    blurb: 'Lean player, least overlay chrome — starts fastest here.',
    quality: 'up to 1080p',
    tier: 2,
    subs: true,
    sandboxOk: false,
    patterns: {
      movie: 'https://vidlink.pro/movie/{tmdbId}',
      tv: 'https://vidlink.pro/tv/{tmdbId}/{season}/{episode}',
    },
  }),

  P('vidsrcpm', 'Server 2 · VidSrc.pm', {
    kind: 'embed',
    blurb: 'Full HTML5 player: subtitles, auto next-episode.',
    quality: 'up to 1080p',
    tier: 2,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://vidsrc.pm/embed/movie/{tmdbId}',
      tv: 'https://vidsrc.pm/embed/tv/{tmdbId}/{season}/{episode}',
    },
  }),

  P('2embed', 'Server 3 · 2Embed', {
    kind: 'embed',
    blurb: 'Has its own internal server picker — good last resort.',
    quality: 'up to 1080p',
    tier: 2,
    sandboxOk: false,
    patterns: {
      movie: 'https://www.2embed.cc/embed/{tmdbId}',
      tv: 'https://www.2embed.cc/embedtv/{tmdbId}?s={season}&e={episode}',
    },
  }),

  P('autoembed', 'Server 4 · AutoEmbed', {
    kind: 'embed',
    blurb: 'Embedded player on player.autoembed.co.',
    quality: 'up to 1080p',
    tier: 2,
    sandboxOk: false,
    patterns: {
      movie: 'https://player.autoembed.co/embed/movie/{tmdbId}',
      tv: 'https://player.autoembed.co/embed/tv/{tmdbId}/{season}/{episode}',
    },
  }),

  P('smashy', 'Server 5 · SmashyStream', {
    kind: 'embed',
    blurb: 'Aggregator across several internal servers — strong on older prints.',
    quality: 'up to 1080p',
    tier: 2,
    sandboxOk: true,
    patterns: {
      movie: 'https://player.smashystream.com/playere.php?tmdb={tmdbId}',
      tv: 'https://player.smashystream.com/playere.php?tmdb={tmdbId}&season={season}&episode={episode}',
    },
  }),

  P('vidfast', 'Server 6 · VidFast', {
    kind: 'embed',
    blurb: '4K advertiser — use VidNest or PrimeSrc if it stalls.',
    quality: 'up to 4K',
    tier: 3,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://vidfast.pro/movie/{tmdbId}?autoPlay=true',
      tv: 'https://vidfast.pro/tv/{tmdbId}/{season}/{episode}?autoPlay=true',
    },
  }),

  P('videasy', 'Server 7 · Videasy', {
    kind: 'embed',
    blurb: 'Subtitles and multi-source fallback player.',
    quality: 'up to 1080p',
    tier: 2,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://player.videasy.net/movie/{tmdbId}',
      tv: 'https://player.videasy.net/tv/{tmdbId}/{season}/{episode}',
    },
  }),

  P('vidfastvc', 'Server 8 · VidFast Mirror', {
    kind: 'embed',
    blurb: 'VidFast on its second domain.',
    quality: 'up to 4K',
    tier: 3,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://vidfast.vc/movie/{tmdbId}?autoPlay=true',
      tv: 'https://vidfast.vc/tv/{tmdbId}/{season}/{episode}?autoPlay=true',
    },
  }),

  P('vidnest', 'Server 9 · VidNest (Multi-Audio)', {
    kind: 'embed',
    blurb: 'Multi-audio player with built-in server/audio switcher and sandbox support.',
    quality: 'up to 1080p',
    tier: 2,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://vidnest.fun/movie/{tmdbId}',
      tv: 'https://vidnest.fun/tv/{tmdbId}/{season}/{episode}',
    },
  }),

  P('primesrc', 'Server 10 · PrimeSrc', {
    kind: 'embed',
    blurb: 'Multi-source aggregator fallback with sandbox support.',
    quality: 'up to 1080p',
    tier: 2,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://primesrc.me/embed/movie?tmdb={tmdbId}',
      tv: 'https://primesrc.me/embed/tv?tmdb={tmdbId}&season={season}&episode={episode}',
    },
  }),

  P('111movies', 'Server 11 · 111Movies', {
    kind: 'embed',
    blurb: 'Fast player with subtitles, multi-audio picker & sandbox support.',
    quality: 'up to 1080p',
    tier: 2,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://111movies.net/movie/{tmdbId}',
      tv: 'https://111movies.net/tv/{tmdbId}/{season}/{episode}',
    },
  }),

  P('vidsrcsu', 'Server 12 · VidSrc.su', {
    kind: 'embed',
    blurb: 'VidSrc mirror with multi-server sources and sandbox support.',
    quality: 'up to 1080p',
    tier: 2,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://vidsrc.su/embed/movie/{tmdbId}',
      tv: 'https://vidsrc.su/embed/tv/{tmdbId}/{season}/{episode}',
    },
  }),

  P('vidfastin', 'Server 13 · VidFast India', {
    kind: 'embed',
    blurb: 'VidFast .in mirror (up to 4K).',
    quality: 'up to 4K',
    tier: 3,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://vidfast.in/movie/{tmdbId}?autoPlay=true',
      tv: 'https://vidfast.in/tv/{tmdbId}/{season}/{episode}?autoPlay=true',
    },
  }),

  P('vidrock', 'Server 14 · VidRock', {
    kind: 'embed',
    blurb: 'Backup multi-source player (runs uncaged).',
    quality: 'up to 1080p',
    tier: 2,
    subs: true,
    sandboxOk: false,
    patterns: {
      movie: 'https://vidrock.net/movie/{tmdbId}',
      tv: 'https://vidrock.net/tv/{tmdbId}/{season}/{episode}',
    },
  }),

  P('vidapi', 'Server 15 · VidAPI', {
    kind: 'embed',
    blurb: 'Backup aggregator player (runs uncaged).',
    quality: 'up to 1080p',
    tier: 2,
    subs: true,
    sandboxOk: false,
    patterns: {
      movie: 'https://vidapi.xyz/embed/movie/{tmdbId}',
      tv: 'https://vidapi.xyz/embed/tv/{tmdbId}/{season}/{episode}',
    },
  }),
];

const byId = (id) => PROVIDERS.find((p) => p.id === id);

/**
 * Order the watchdog walks when a server refuses to start.
 * Cage-tolerant hosts lead: with the pop-up guard on, a host that sulks inside
 * a sandbox wastes the whole startup budget before the watchdog moves on.
 */
const FALLBACK_ORDER = [
  'nxsha-nitro', 'nxsha-awsply', 'nxsha-mahalala', 'nxsha-multibill', 'autoembed-multi',
  'vidsrcpm', 'vidlink', 'smashy', 'autoembed', '2embed', 'vidnest', 'primesrc',
  '111movies', 'vidsrcsu', 'vidfastin', 'vidfast', 'vidfastvc', 'videasy', 'vidrock', 'vidapi',
];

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
