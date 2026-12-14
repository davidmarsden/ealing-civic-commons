import http from 'node:http';
import { pathToFileURL } from 'node:url';

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 8788);
// Fixed upstreams only: this is not a general-purpose proxy.
// The meetings calendar is ModernGov's "download meeting dates" ICS export for the
// committees the editor ticked (TPID/PID identify that selection; the export works
// logged out). Its date range is rolled forward on every fetch: today to a year ahead.
const CALENDAR_TPID = '4565135';
const CALENDAR_PID = '4565131';
// ModernGov's "automatic download of committee papers" RSS for the same committees.
// (RCP identifies that selection; the feed works logged out.) MODERNGOV_PAPERS_URL
// on the host overrides it.
const PAPERS_URL = process.env.MODERNGOV_PAPERS_URL || 'https://ealing.moderngov.co.uk/mgRss.aspx?XXR=0&RCP=922&$LO$=1';

const ddmmyyyy = date => [date.getUTCDate(), date.getUTCMonth() + 1, date.getUTCFullYear()]
  .map((n, i) => String(n).padStart(i < 2 ? 2 : 4, '0')).join('/');

export function calendarUrl(now = new Date()) {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const to = new Date(Date.UTC(from.getUTCFullYear() + 1, from.getUTCMonth(), from.getUTCDate()));
  const range = encodeURIComponent(`${ddmmyyyy(from)}-${ddmmyyyy(to)}`);
  return `https://ealing.moderngov.co.uk/mgAddCommitteesToVCalendar.aspx?XXR=0&TPID=${CALENDAR_TPID}&AC=ICS&DR=${range}&PID=${CALENDAR_PID}&$LO$=1`;
}

const RSS_ACCEPT = 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.5';
const looksLikeFeed = body => /<(?:rss|feed)\b/i.test(body);
export const FEEDS = {
  rss: { url: () => 'https://ealing.moderngov.co.uk/mgRss.aspx?XXR=0', accept: RSS_ACCEPT, valid: looksLikeFeed, type: 'application/rss+xml; charset=utf-8' },
  petitions: { url: () => 'https://ealing.moderngov.co.uk/mgRss.aspx?f=2', accept: RSS_ACCEPT, valid: looksLikeFeed, type: 'application/rss+xml; charset=utf-8' },
  calendar: { url: () => calendarUrl(), accept: 'text/calendar, */*;q=0.5', valid: body => /^\s*BEGIN:VCALENDAR/.test(body), type: 'text/calendar; charset=utf-8' },
  ...(PAPERS_URL ? { papers: { url: () => PAPERS_URL, accept: RSS_ACCEPT, valid: looksLikeFeed, type: 'application/rss+xml; charset=utf-8' } } : {})
};
const CACHE_TTL_MS = 5 * 60 * 1000;
const STALE_TTL_MS = 30 * 60 * 1000;

const caches = new Map(Object.entries(FEEDS).map(([key, feed]) => [key, {
  body: null,
  contentType: feed.type,
  fetchedAt: 0,
  upstreamStatus: null,
  error: null
}]));

function json(res, status, payload) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

async function fetchUpstream(key) {
  const feed = FEEDS[key];
  const upstream = feed.url();
  let cache = caches.get(key);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  const startedAt = Date.now();

  try {
    const response = await fetch(upstream, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        accept: feed.accept,
        'accept-language': 'en-GB,en;q=0.9',
        'user-agent': 'Ealing-Civic-Commons-ModernGov-Relay/1.1 (+https://ealing.civiccommons.co.uk/)'
      }
    });

    const body = await response.text();
    cache.upstreamStatus = response.status;

    if (!response.ok) throw new Error(`ModernGov returned HTTP ${response.status}`);
    if (!feed.valid(body)) throw new Error(`ModernGov response did not look like the expected ${key} format`);

    cache = {
      body,
      contentType: response.headers.get('content-type') || feed.type,
      fetchedAt: Date.now(),
      upstreamStatus: response.status,
      error: null,
      elapsedMs: Date.now() - startedAt
    };
    caches.set(key, cache);
    return { ...cache, cacheState: 'miss' };
  } catch (error) {
    const message = error?.name === 'AbortError' ? 'ModernGov request timed out' : String(error?.message || error);
    cache.error = message;
    caches.set(key, cache);
    if (cache.body && Date.now() - cache.fetchedAt <= STALE_TTL_MS) return { ...cache, cacheState: 'stale', error: message };
    throw new Error(message);
  } finally {
    clearTimeout(timeout);
  }
}

async function getFeed(key) {
  const cache = caches.get(key);
  if (cache.body && Date.now() - cache.fetchedAt <= CACHE_TTL_MS) return { ...cache, cacheState: 'hit' };
  return fetchUpstream(key);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { allow: 'GET, HEAD' });
    return res.end();
  }

  if (url.pathname === '/health') {
    const feeds = Object.fromEntries(Object.entries(FEEDS).map(([key, feed]) => {
      const cache = caches.get(key);
      return [key, {
        upstream: feed.url(),
        cached: Boolean(cache.body),
        fetchedAt: cache.fetchedAt ? new Date(cache.fetchedAt).toISOString() : null,
        ageSeconds: cache.fetchedAt ? Math.floor((Date.now() - cache.fetchedAt) / 1000) : null,
        upstreamStatus: cache.upstreamStatus,
        lastError: cache.error
      }];
    }));
    return json(res, 200, { ok: true, service: 'ealing-moderngov-relay', feeds });
  }

  const key = url.pathname.slice(1);
  if (!Object.hasOwn(FEEDS, key)) return json(res, 404, { ok: false, error: 'Not found' });

  try {
    const result = await getFeed(key);
    res.writeHead(200, {
      'content-type': result.contentType,
      'cache-control': 'public, max-age=60, stale-while-revalidate=300',
      'x-civic-commons-relay-cache': result.cacheState,
      'x-content-type-options': 'nosniff'
    });
    if (req.method === 'HEAD') return res.end();
    res.end(result.body);
  } catch (error) {
    json(res, 502, { ok: false, error: String(error?.message || error), upstream: FEEDS[key].url() });
  }
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  server.listen(PORT, HOST, () => {
    console.log(`ModernGov relay listening on http://${HOST}:${PORT}`);
  });
}
