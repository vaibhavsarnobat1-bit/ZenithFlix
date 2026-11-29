// Probe candidate new providers: HEAD each with timeout, check frameability
const https = require('https');
const http = require('http');

const CANDIDATES = [
  // VidSrc variants
  { id: 'vidsrc-xyz',    label: 'VidSrc.xyz',      url: 'https://vidsrc.xyz/embed/movie?tmdb=550',           movieTpl: 'https://vidsrc.xyz/embed/movie?tmdb={tmdbId}',              tvTpl: 'https://vidsrc.xyz/embed/tv?tmdb={tmdbId}&season={season}&episode={episode}' },
  { id: 'vidsrc-me',     label: 'VidSrc.me',       url: 'https://vidsrc.me/embed/movie?tmdb=550',            movieTpl: 'https://vidsrc.me/embed/movie?tmdb={tmdbId}',               tvTpl: 'https://vidsrc.me/embed/tv?tmdb={tmdbId}&season={season}&episode={episode}' },
  { id: 'vidsrc-rip',    label: 'VidSrc.rip',      url: 'https://vidsrc.rip/embed/movie?tmdb=550',           movieTpl: 'https://vidsrc.rip/embed/movie?tmdb={tmdbId}',              tvTpl: 'https://vidsrc.rip/embed/tv?tmdb={tmdbId}&season={season}&episode={episode}' },
  { id: 'vidsrc-cc',     label: 'VidSrc.cc',       url: 'https://vidsrc.cc/v2/embed/movie/550',              movieTpl: 'https://vidsrc.cc/v2/embed/movie/{tmdbId}',                 tvTpl: 'https://vidsrc.cc/v2/embed/tv/{tmdbId}/{season}/{episode}' },
  // AutoEmbed variants
  { id: 'autoembed-cc',  label: 'AutoEmbed.cc',    url: 'https://autoembed.cc/movie/tmdb/550',               movieTpl: 'https://autoembed.cc/movie/tmdb/{tmdbId}',                  tvTpl: 'https://autoembed.cc/tv/tmdb/{tmdbId}-{season}-{episode}' },
  // Other known providers
  { id: 'multiembed-vip', label: 'MultiEmbed.vip', url: 'https://multiembed.mov/directstream.php?video_id=550&tmdb=1', movieTpl: 'https://multiembed.mov/directstream.php?video_id={tmdbId}&tmdb=1', tvTpl: 'https://multiembed.mov/directstream.php?video_id={tmdbId}&tmdb=1&s={season}&e={episode}' },
  { id: 'warezcdn',      label: 'WarezCDN',         url: 'https://embed.warezcdn.link/filme/550',             movieTpl: 'https://embed.warezcdn.link/filme/{tmdbId}',                tvTpl: 'https://embed.warezcdn.link/serie/{tmdbId}/{season}/{episode}' },
  { id: 'frembed-pro',   label: 'Frembed.pro',      url: 'https://frembed.pro/api/film.php?id=550',           movieTpl: 'https://frembed.pro/api/film.php?id={tmdbId}',             tvTpl: 'https://frembed.pro/api/serie.php?id={tmdbId}&sa={season}&epi={episode}' },
  { id: 'vidmoly',       label: 'VidMoly',          url: 'https://vidmoly.to/embed/movie/{tmdbId}',           movieTpl: 'https://vidmoly.to/embed/movie/{tmdbId}',                   tvTpl: 'https://vidmoly.to/embed/tv/{tmdbId}/{season}/{episode}' },
  { id: 'embedsu',       label: 'Embed.su',         url: 'https://embed.su/embed/movie/550',                  movieTpl: 'https://embed.su/embed/movie/{tmdbId}',                     tvTpl: 'https://embed.su/embed/tv/{tmdbId}/{season}/{episode}' },
  { id: '111movies',     label: '111Movies',         url: 'https://111movies.com/movie/550',                   movieTpl: 'https://111movies.com/movie/{tmdbId}',                      tvTpl: 'https://111movies.com/tv/{tmdbId}/{season}/{episode}' },
  { id: 'moviesapi-to',  label: 'MoviesAPI.to',     url: 'https://moviesapi.to/movie/550',                    movieTpl: 'https://moviesapi.to/movie/{tmdbId}',                       tvTpl: 'https://moviesapi.to/tv/{tmdbId}/{season}/{episode}' },
  { id: 'player-vdoplay',label: 'VdoPlay',          url: 'https://vdoplay.net/movie/{tmdbId}',                movieTpl: 'https://vdoplay.net/movie/{tmdbId}',                        tvTpl: 'https://vdoplay.net/tv/{tmdbId}/{season}/{episode}' },
  { id: 'fsapi',         label: 'FsAPI',            url: 'https://fsapi.xyz/tmdb-movie/550',                  movieTpl: 'https://fsapi.xyz/tmdb-movie/{tmdbId}',                     tvTpl: 'https://fsapi.xyz/tmdb-tv/{tmdbId}/{season}/{episode}' },
  { id: 'nunflix',       label: 'Nunflix',           url: 'https://nunflix.org/movie/550',                     movieTpl: 'https://nunflix.org/movie/{tmdbId}',                        tvTpl: 'https://nunflix.org/tv/{tmdbId}/{season}/{episode}' },
  { id: 'enjoytown',     label: 'EnjoyTown',         url: 'https://enjoytown.netlify.app/movie/550',           movieTpl: 'https://enjoytown.netlify.app/movie/{tmdbId}',              tvTpl: 'https://enjoytown.netlify.app/tv/{tmdbId}/{season}/{episode}' },
  { id: 'supernova',     label: 'SuperNova',         url: 'https://supernova.to/embed/movie/550',              movieTpl: 'https://supernova.to/embed/movie/{tmdbId}',                 tvTpl: 'https://supernova.to/embed/tv/{tmdbId}/{season}/{episode}' },
  { id: 'player-autoembed-co', label: 'AutoEmbed.co', url: 'https://player.autoembed.co/embed/movie/550', movieTpl: 'https://player.autoembed.co/embed/movie/{tmdbId}', tvTpl: 'https://player.autoembed.co/embed/tv/{tmdbId}/{season}/{episode}' },
];

function probe(urlStr) {
  return new Promise((resolve) => {
    const start = Date.now();
    let parsed;
    try { parsed = new URL(urlStr.replace('{tmdbId}','550').replace('{season}','1').replace('{episode}','1')); }
    catch { return resolve({ ok: false, ms: 0, status: null, err: 'bad url', xfo: null }); }
    const mod = parsed.protocol === 'https:' ? https : http;
    const req = mod.request(
      { hostname: parsed.hostname, port: parsed.port || (parsed.protocol==='https:'?443:80),
        path: parsed.pathname + parsed.search, method: 'HEAD',
        headers: { 'User-Agent': 'Mozilla/5.0 ZenithFlix-Probe/1.0' }, timeout: 7000 },
      (res) => {
        req.destroy();
        const ms = Date.now() - start;
        const xfo = res.headers['x-frame-options'] || null;
        const csp = res.headers['content-security-policy'] || '';
        const blocked = xfo === 'SAMEORIGIN' || xfo === 'DENY' || csp.includes('frame-ancestors');
        resolve({ ok: res.statusCode < 500 && !blocked, ms, status: res.statusCode, err: null, xfo, blocked });
      }
    );
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, ms: 7000, status: null, err: 'TIMEOUT', xfo: null, blocked: false }); });
    req.on('error', (e) => resolve({ ok: false, ms: Date.now()-start, status: null, err: e.message, xfo: null, blocked: false }));
    req.end();
  });
}

async function main() {
  console.log('Probing', CANDIDATES.length, 'candidate servers...\n');
  const results = await Promise.all(CANDIDATES.map(async c => {
    const r = await probe(c.url);
    return { ...c, ...r };
  }));
  const alive = results.filter(r => r.ok);
  const dead = results.filter(r => !r.ok);
  console.log('=== ALIVE (' + alive.length + ') ===');
  alive.forEach(r => console.log(`✅  ${r.id.padEnd(22)} ${String(r.status).padEnd(4)} ${r.ms}ms  xfo=${r.xfo||'none'}`));
  console.log('\n=== DEAD/BLOCKED (' + dead.length + ') ===');
  dead.forEach(r => console.log(`❌  ${r.id.padEnd(22)} ${String(r.status||'').padEnd(4)} ${r.ms}ms  ${r.err||''} xfo=${r.xfo||'none'}`));
  console.log('\n=== ADD TO providers.js ===');
  alive.forEach(r => console.log(`id="${r.id}" label="${r.label}" movie="${r.movieTpl}" tv="${r.tvTpl}"`));
}
main().catch(console.error);
