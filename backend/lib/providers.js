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
  P('hls-direct', 'Direct HLS · Multi-Audio Test', {
    kind: 'hls',
    blurb: 'Direct HLS Engine with live multi-audio track switching (EN, DE, IT, FR, ES) and adaptive levels.',
    quality: '576p adaptive',
    tier: 2,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://storage.googleapis.com/shaka-demo-assets/angel-one-hls/hls.m3u8',
      tv: 'https://storage.googleapis.com/shaka-demo-assets/angel-one-hls/hls.m3u8',
    },
  }),

  // Probed from this machine on 2026-11-24 with `node backend/scripts/probe-providers.js`
  // plus a curl sweep of every registry host. Three entries that used to head
  // the Hindi Hub bar were removed because they could never play for anyone:
  //   · vidsrc.vip      — no DNS record at all
  //   · moviesapi.club  — no DNS record at all
  //   · multiembed.mov  — 403 with `X-Frame-Options: SAMEORIGIN`, so it can never
  //                       be framed; every mount was a black rectangle the
  //                       watchdog then spent its whole budget walking away from
  //   · embed.su        — resolves, refuses the connection
  //   · movie-box.live  — no DNS record at all
  // That is why "Hindi Hub" read as broken on every English and Hindi title: the
  // first hosts the bar offered were dead. Re-probe before adding a host back.
  P('hindi-smashystream', '⚡ Hindi Hub 1 · Smashy Multi', {
    kind: 'embed',
    blurb: 'Aggregated dual-audio Hindi server with reliable multi-stream.',
    quality: '1080p',
    tier: 1,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://player.smashystream.com/playere.php?tmdb={tmdbId}&lang=hi',
      tv: 'https://player.smashystream.com/playere.php?tmdb={tmdbId}&season={season}&episode={episode}&lang=hi',
    },
  }),

  P('autoembed-multi', '🔥 AutoEmbed · Multi-Audio (Nitro)', {
    kind: 'embed',
    blurb: 'AutoEmbed Multi-Language player with in-player Audio menu (Hindi, Tamil, Telugu, Malayalam, Kannada), Nitro server & 1080p quality selector.',
    quality: '1080p',
    tier: 1,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://nxsha.space/embed/movie/{tmdbId}',
      tv: 'https://nxsha.space/embed/tv/{tmdbId}/{season}/{episode}',
    },
  }),

  // `autoembed-hindi` (…?lang=hindi) and `autoembed-nitro` (…?one_server=true
  // &server=OrVid-[Multi-Lang]) were the same nxsha.space player with different
  // query strings, so the Hindi bar listed one host three times: three identical
  // frames, and when nxsha went down all three went down together. They are
  // collapsed into the single `autoembed-multi` slot above — its in-player Audio
  // menu already carries the Hindi/Nitro tracks.

  // `autoembed-tamil` and `autoembed-telugu` were this same nxsha.space player
  // with ?lang=tamil / ?lang=telugu, so they are folded into `autoembed-multi`
  // too: one slot per host, and one outage costs one row instead of five.

  P('zxc-hindi', '⚡ Server: Hindi Dub (Official)', {
    kind: 'embed',
    blurb: 'Dedicated Multi-Language server with direct Hindi Dub priority (?dubLang=hi, ta, te).',
    quality: 'up to 1080p',
    tier: 2,
    subs: true,
    // Proven in a live browser: inside a sandboxed frame it paints its own
    // "Sandbox Not Supported" wall instead of a player, so it must be framed
    // uncaged — which costs us the pop-up guard on this host. No server here
    // is ad-free; the dub simply has no caged alternative that carries it.
    sandboxOk: false,
    patterns: {
      movie: 'https://zxcstream.cc/player/movie/{tmdbId}?dubLang=hi',
      tv: 'https://zxcstream.cc/player/tv/{tmdbId}/{season}/{episode}?dubLang=hi',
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
  // Line-up below was widened from the curated `tmdb-embed-providers` package
  // (npm/GitHub) and every host was then probed from this machine on 2026-10-23
  // with `node backend/scripts/probe-providers.js` and driven in a real browser.
  // Dropped along the way: player.autoembed.cc (DNS gone), vidsrc.cc + vidsrc.to
  // (timeout), multiembed.mov + moviesapi.to + nontongo.win (X-Frame-Options:
  // SAMEORIGIN — can never be framed), embed.smashystream.com (dead; the
  // player.smashystream.com mirror is alive and is what ships now).
  //
  // `tier` is the advertised ceiling: 3 = 4K, 2 = 1080p, 1 = 720p.
  // No iframe provider has a verified audio-track API connected.
  //
  // `sandboxOk: false` means the host detects our pop-up cage and refuses to
  // play inside it, so it is framed uncaged and its ads fall to the browser.
  // Measured from this machine on 2026-11-01 by fetching every movie template
  // and reading its own HTML: 2Embed and its mirror ship a literal
  // "Sandbox not allowed — remove sandbox from the iframe to play" overlay with
  // an `isReallySandboxed()` probe, and VidLink, ZXCStream (Hindi/Tamil/Telugu)
  // were each seen painting the same wall in a live browser. VidSrc.pm,
  // AutoEmbed, Smashy, VidFast (both domains) and Videasy carry no such check.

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

  // Last because its own upstream API answers "(500) something went wrong" more
  // often than the rest — probed on 2026-10-23 against both a 1999 title and a
  // current Spider-Man, and it errored on both while every other host played.
  // It is still the only one advertising 4K, so it stays in the fleet.
  P('vidfast', 'Server 6 · VidFast', {
    kind: 'embed',
    blurb: 'Only 4K advertiser we have — use VidNest or PrimeSrc if it stalls.',
    quality: 'up to 4K',
    tier: 3,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://vidfast.pro/movie/{tmdbId}?autoPlay=true',
      tv: 'https://vidfast.pro/tv/{tmdbId}/{season}/{episode}?autoPlay=true',
    },
  }),

  // Two more hosts, probed from this machine on 2026-10-24 with
  // `node backend/scripts/probe-providers.js` (alive, framable, no
  // X-Frame-Options/CSP frame-ancestors). Everything else that list surfaced is
  // dead from here: vidsrc.to and vidsrc.cc time out, vidsrcinhis.top /
  // vidsrc.best / flixer.ai / vidlink.sbs have no DNS at all, widestream.io
  // answers 521, nontongo.win and moviesapi.to send SAMEORIGIN so they can never
  // be framed, and frembed.icu / vidsrc.wtf fail their TLS handshake.
  //
  // Videasy is the engine VidSrc.pm itself wraps. Its page's
  // "select_language" label refers to subtitle language, not audio tracks.
  P('videasy', 'Server 7 · Videasy', {
    kind: 'embed',
    blurb: 'The engine behind VidSrc.pm on its own domain. Its menu picks subtitle language and source — a second route to a print.',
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
    blurb: 'VidFast on its second domain — same 4K fleet, used when vidfast.pro rate-limits.',
    quality: 'up to 4K',
    tier: 3,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://vidfast.vc/movie/{tmdbId}?autoPlay=true',
      tv: 'https://vidfast.vc/tv/{tmdbId}/{season}/{episode}?autoPlay=true',
    },
  }),

  // Probed live on 2026-12-01 — removed dead/parked frembed.pro, enjoytown, 2embed.skin;
  // added live vidnest.fun and primesrc.me (200 OK, no X-Frame-Options, no sandbox check).
  P('vidnest', 'Server 9 · VidNest (Multi-Audio)', {
    kind: 'embed',
    blurb: 'Fast multi-audio & Hindi-friendly player with built-in server/audio switcher and sandbox support.',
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
    blurb: 'Reliable multi-source aggregator fallback with sandbox support.',
    quality: 'up to 1080p',
    tier: 2,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://primesrc.me/embed/movie?tmdb={tmdbId}',
      tv: 'https://primesrc.me/embed/tv?tmdb={tmdbId}&season={season}&episode={episode}',
    },
  }),

  // Verified live 2026-12-01 — 200 OK, framable, multi-audio / Hindi support.
  P('111movies-hindi', '⚡ Hindi Hub 2 · 111Movies Hindi', {
    kind: 'embed',
    blurb: '111Movies player with ?audio=hi priority and strict ad-free sandbox support.',
    quality: 'up to 1080p',
    tier: 2,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://111movies.net/movie/{tmdbId}?audio=hi',
      tv: 'https://111movies.net/tv/{tmdbId}/{season}/{episode}?audio=hi',
    },
  }),

  P('embedmaster', '⚡ Hindi Hub 3 · EmbedMaster Multi', {
    kind: 'embed',
    blurb: 'EmbedMaster multi-source player with audio switcher and strict ad-free sandbox support.',
    quality: 'up to 1080p',
    tier: 2,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://embedmaster.link/movie/{tmdbId}',
      tv: 'https://embedmaster.link/tv/{tmdbId}/{season}/{episode}',
    },
  }),

  P('mapple', '⚡ Hindi Hub 4 · MappleTV Multi', {
    kind: 'embed',
    blurb: 'MappleTV fast aggregator with multi-audio & sandbox support.',
    quality: 'up to 1080p',
    tier: 2,
    subs: true,
    sandboxOk: true,
    patterns: {
      movie: 'https://mappletv.uk/watch/movie/{tmdbId}',
      tv: 'https://mappletv.uk/watch/tv/{tmdbId}-{season}-{episode}',
    },
  }),

  P('111movies', 'Server 11 · 111Movies', {
    kind: 'embed',
    blurb: 'Clean fast player with subtitles, multi-audio picker & sandbox support.',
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
    blurb: 'Fast VidSrc mirror with multi-server sources and sandbox support.',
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
    blurb: 'VidFast .in mirror (up to 4K) — fast routing with sandbox support.',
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
  'autoembed-multi', 'hindi-smashystream', 'vidnest', 'zxc-hindi', 'vidsrcpm', 'vidlink',
  'smashy', 'autoembed', '2embed', 'primesrc',
  '111movies-hindi', 'embedmaster', '111movies', 'vidsrcsu', 'vidfastin', 'vidfast', 'vidfastvc', 'videasy', 'vidrock', 'vidapi', 'mapple',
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
