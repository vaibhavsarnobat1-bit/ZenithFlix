import axios from 'axios';
import { API, getLanguage, getRegion } from './config';

const http = axios.create({ baseURL: API, timeout: 20000 });

const ctx = (extra = {}) => ({
  language: getLanguage(),
  region: getRegion(),
  ...extra,
});

const clientFeedCache = new Map();
const FEED_CACHE_MAX = 60;
const FEED_PERSIST_TTL_MS = 30 * 60 * 1000; // 30 min stale-while-revalidate

function persistKey(k) {
  return `zf.cache.${k}`;
}

function readPersistedFeeds(k) {
  try {
    const raw = localStorage.getItem(persistKey(k));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.data)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writePersistedFeeds(k, data) {
  try {
    // Only persist non-empty feed responses so we never lock in an outage
    if (!Array.isArray(data) || !data.some((f) => f.results?.length)) return;
    localStorage.setItem(persistKey(k), JSON.stringify({ at: Date.now(), data }));
  } catch {
    // Storage full or unavailable — ignore cleanly
  }
}

/** Bounded so a long phone session cannot grow the map without limit. */
function cacheFeed(key, data) {
  if (clientFeedCache.size >= FEED_CACHE_MAX) clientFeedCache.delete(clientFeedCache.keys().next().value);
  clientFeedCache.set(key, data);
}

/** Read any cached feeds synchronously so Browse can paint real posters at 0ms. */
export function getCachedHomeFeeds(names) {
  const k = `feeds:${names.join(',')}:{}:${getLanguage()}:${getRegion()}`;
  if (clientFeedCache.has(k)) return clientFeedCache.get(k);
  const persisted = readPersistedFeeds(k);
  if (persisted?.data?.length) return persisted.data;
  return null;
}

/* ── cold-start warmer ───────────────────────────────────────
   On the hosted build the API is a serverless function that goes cold after a
   few idle minutes, so the first tap on mobile pays the whole boot (that is the
   "server slow to start" wait). A /health ping costs nothing, and firing it
   again when the tab returns pre-warms the function before any real request. */
export function warmBackend() {
  const ping = () => http.get('/health', { timeout: 8000 }).catch(() => {});
  setTimeout(ping, 400);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') ping();
  });
}

/**
 * Every TMDB read in the app goes through here. The key never reaches the
 * browser — the backend proxy owns it.
 */
export const tmdb = {
  feeds: (names, params = {}) => {
    const k = `feeds:${names.join(',')}:${JSON.stringify(params)}:${getLanguage()}:${getRegion()}`;
    if (clientFeedCache.has(k)) return Promise.resolve(clientFeedCache.get(k));
    const persisted = readPersistedFeeds(k);
    const fresh = persisted && Date.now() - persisted.at < FEED_PERSIST_TTL_MS;
    if (fresh) {
      cacheFeed(k, persisted.data);
      return Promise.resolve(persisted.data);
    }
    return http.get('/tmdb/feeds', { params: ctx({ names: names.join(','), ...params }) }).then((r) => {
      const data = r.data.feeds || [];
      if (data.some((f) => f.results?.length)) {
        cacheFeed(k, data);
        writePersistedFeeds(k, data);
      }
      return data;
    });
  },

  feed: (name, params = {}) => {
    const k = `feed:${name}:${JSON.stringify(params)}:${getLanguage()}:${getRegion()}`;
    if (clientFeedCache.has(k)) return Promise.resolve(clientFeedCache.get(k));
    return http.get('/tmdb/feed', { params: ctx({ name, ...params }) }).then((r) => {
      const data = r.data.results || [];
      clientFeedCache.set(k, data);
      return data;
    });
  },

  discover: (params = {}) =>
    http.get('/tmdb/discover', { params: ctx(params) }).then((r) => r.data.results || []),

  details: (type, id, params = {}) =>
    http.get('/tmdb/details', { params: ctx({ type, id, ...params }) }).then((r) => r.data),

  season: (id, season) => http.get('/tmdb/season', { params: ctx({ id, season }) }).then((r) => r.data),

  videos: (type, id) => http.get('/tmdb/videos', { params: ctx({ type, id }) }).then((r) => r.data),

  search: (q, params = {}) =>
    http.get('/tmdb/search', { params: ctx({ q, ...params }) }).then((r) => r.data.results || []),

  similar: (type, id) =>
    http.get('/tmdb/similar', { params: ctx({ type, id }) }).then((r) => r.data.results || []),

  recommendations: (type, id) =>
    http.get('/tmdb/recommendations', { params: ctx({ type, id }) }).then((r) => r.data.results || []),

  genres: (type = 'movie') => http.get('/tmdb/genres', { params: { type } }).then((r) => r.data.genres || []),

  meta: () => http.get('/tmdb/meta').then((r) => r.data),
};

/* Sports score board — cricket + football cards. Scores only, no stream. */
export const sports = {
  live: () => http.get('/sports/live', { timeout: 20000 }).then((r) => r.data),
};

export const player = {
  providers: () => http.get('/proxy/providers').then((r) => r.data),
  health: () => http.get('/health').then((r) => r.data),
};

export default http;
