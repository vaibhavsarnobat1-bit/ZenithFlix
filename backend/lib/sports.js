/**
 * Sports scores layer — cricket + football match cards only.
 *
 * This module NEVER returns a stream. It collects public score data:
 *   • football → ESPN public scoreboard JSON
 *   • cricket  → Cricbuzz live-scores page (match list is embedded in the page)
 *
 * Both upstreams are polled at a polite interval and cached in memory, so the
 * browser asks our API and never hammers a third party.
 */
const axios = require('axios');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const LIVE_STATES = /(In Progress|Rain|Stumps|Break|Lunch|Tea|Drinks|Delayed|Wet|Day \d|New Innings|Paused|Still)/i;
const DONE_STATES = /(Complete|Result|Abandoned|Postponed|Cancelled|No Result)/i;

const cache = new Map();

function cached(key, ttlMs, load) {
  const hit = cache.get(key);
  const fresh = hit && Date.now() - hit.at < ttlMs;
  if (fresh) return Promise.resolve(hit.data);
  return load()
    .then((data) => {
      cache.set(key, { at: Date.now(), data });
      return data;
    })
    .catch((err) => {
      if (hit) return hit.data; // an old score beats an empty section
      throw err;
    });
}

/* ── football ─────────────────────────────────────────────── */

function footballStatus(status) {
  const type = status?.type || {};
  const state = type.state === 'in' ? 'live' : type.state === 'post' ? 'finished' : 'upcoming';
  const label =
    state === 'live' ? status.displayClock || type.shortDetail || 'Live'
      : state === 'finished' ? type.shortDetail || 'FT'
        : type.shortDetail || 'Scheduled';
  return { state, label, detail: type.detail || type.description || '' };
}

async function fetchFootball() {
  const { data } = await axios.get('https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard', {
    timeout: 12000,
    headers: { 'User-Agent': UA, Accept: 'application/json' },
  });

  const matches = (data.events || []).map((event) => {
    const competition = event.competitions?.[0] || {};
    const pick = (side) => competition.competitors?.find((c) => c.homeAway === side) || {};
    const row = (team) => ({
      name: team.team?.displayName || 'TBD',
      short: team.team?.abbreviation || team.team?.shortDisplayName || '',
      logo: team.team?.logo || null,
      score: team.score ?? null,
      winner: Boolean(team.winner),
    });
    return {
      id: `football-${event.id}`,
      league: competition.altGameNote || 'Football',
      home: row(pick('home')),
      away: row(pick('away')),
      status: footballStatus(event.status),
      startTime: event.date || null,
      venue: event.venue?.fullName || null,
      link: null,
    };
  });

  return matches;
}

/* ── cricket ──────────────────────────────────────────────── */

function unescapeJson(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '\\' && (raw[i + 1] === '"' || raw[i + 1] === '\\')) {
      out += raw[i + 1];
      i += 1;
    } else {
      out += ch;
    }
  }
  return out;
}

/** Pull the `filters + matches` object out of the Next.js payload in the page. */
function extractMatchList(html) {
  const marker = '"filters":';
  const escapedAt = html.indexOf('\\"filters\\":');
  const plainAt = html.indexOf(marker);
  const at = escapedAt >= 0 ? escapedAt : plainAt;
  if (at < 0) return null;

  let start = html.lastIndexOf('{', at);
  if (start < 0) return null;

  // Unescape from this point, then brace-match the plain JSON text.
  const text = unescapeJson(html.slice(start, start + 900000));
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(0, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function inningsScore(score) {
  if (!score) return '';
  return Object.keys(score)
    .filter((k) => /^inngs\d+$/.test(k))
    .map((k) => score[k])
    .filter((s) => s && typeof s.runs === 'number')
    .map((s) => `${s.runs}/${s.wickets ?? 0}${typeof s.overs === 'number' ? ` (${s.overs})` : ''}`)
    .join(' & ');
}

function cricketState(info) {
  const state = String(info.stateTitle || info.state || '');
  if (DONE_STATES.test(state) || DONE_STATES.test(String(info.status || ''))) return 'finished';
  if (LIVE_STATES.test(state) || LIVE_STATES.test(String(info.status || ''))) return 'live';
  return 'upcoming';
}

async function fetchCricket() {
  const { data: html } = await axios.get('https://www.cricbuzz.com/cricket-match/live-scores', {
    timeout: 15000,
    responseType: 'text',
    headers: {
      'User-Agent': UA,
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });

  const payload = extractMatchList(String(html));
  if (!payload || !Array.isArray(payload.matches)) {
    throw new Error('Cricket list not found in the upstream response');
  }

  const rows = [];
  for (const group of payload.matches) {
    for (const series of group.seriesMatches || []) {
      const wrapper = series.seriesAdWrapper;
      if (!wrapper) continue;
      for (const match of wrapper.matches || []) {
        const info = match.matchInfo || {};
        const score = match.matchScore || {};
        rows.push({
          id: `cricket-${info.matchId}`,
          series: info.seriesName || wrapper.seriesName || '',
          desc: info.matchDesc || '',
          format: info.matchFormat || '',
          home: {
            name: info.team1?.teamName || 'TBD',
            short: info.team1?.teamSName || '',
            score: inningsScore(score.team1Score),
            winner: String(info.status || '').toLowerCase().includes(String(info.team1?.teamSName || '').toLowerCase()) && /won/i.test(info.status || ''),
          },
          away: {
            name: info.team2?.teamName || 'TBD',
            short: info.team2?.teamSName || '',
            score: inningsScore(score.team2Score),
            winner: String(info.status || '').toLowerCase().includes(String(info.team2?.teamSName || '').toLowerCase()) && /won/i.test(info.status || ''),
          },
          status: {
            state: cricketState(info),
            label: info.status || info.stateTitle || info.state || 'Scheduled',
            detail: info.stateTitle || info.state || '',
          },
          venue: info.venueInfo ? [info.venueInfo.ground, info.venueInfo.city].filter(Boolean).join(', ') : null,
          startTime: info.startDate ? new Date(Number(info.startDate)).toISOString() : null,
          link: info.matchId ? `https://www.cricbuzz.com/live-cricket-scores/${info.matchId}` : null,
        });
      }
    }
  }
  return rows;
}

/* ── ordering + public shape ──────────────────────────────── */

const RANK = { live: 0, upcoming: 1, finished: 2 };

function order(rows, limit) {
  return [...rows]
    .sort((a, b) => (RANK[a.status.state] - RANK[b.status.state]) || (Date.parse(a.startTime || 0) - Date.parse(b.startTime || 0)))
    .slice(0, limit);
}

async function liveScores() {
  const [cricket, football] = await Promise.allSettled([
    cached('cricket', 45000, fetchCricket),
    cached('football', 45000, fetchFootball),
  ]);

  const bundle = {
    cricket: cricket.status === 'fulfilled' ? order(cricket.value, 24) : [],
    football: football.status === 'fulfilled' ? order(football.value, 30) : [],
    updatedAt: Date.now(),
    // Scores only. There is deliberately no stream URL in this payload.
    kind: 'scores-only',
  };

  if (cricket.status === 'rejected' && football.status === 'rejected') {
    const err = new Error('Both score sources failed');
    err.causes = [cricket.reason?.message, football.reason?.message];
    throw err;
  }
  if (cricket.status === 'rejected') bundle.cricketError = cricket.reason?.message || 'Cricket feed unavailable';
  if (football.status === 'rejected') bundle.footballError = football.reason?.message || 'Football feed unavailable';

  return bundle;
}

module.exports = { liveScores, fetchCricket, fetchFootball, extractMatchList };
