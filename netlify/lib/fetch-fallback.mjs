// Third-party retrieval fallback for feed sources. Some publishers' hosts (often
// Cloudflare bot protection) refuse requests from cloud servers such as Netlify's,
// whatever the user-agent, while the site works in a browser. During the ingest,
// a source request that is refused this way (an error status, or a 200 bot-check
// page in place of the content) is retried once through Apify's
// web-fetch actor, which fetches the page from its own network and returns the
// original body. Every use is recorded so the source's health can say how it was
// retrieved; nothing is presented as a direct fetch.
//
// Active only when APIFY_TOKEN is set, only for GET requests to other sites, and
// only up to a per-run budget, so a broken source cannot run up costs.
const ACTOR_URL = 'https://api.apify.com/v2/acts/apify~web-fetch/run-sync-get-dataset-items';
const RETRY_STATUSES = new Set([403, 429, 503, 520, 521, 522, 523, 524, 525, 526, 530]);
const DEFAULT_BUDGET = 40;
// The fallback has its own time limit rather than the adapter's: adapter timeouts
// (7.5-18 s) budget a direct fetch and are often mostly spent by the time a 403
// arrives. Fallback fetches usually take about 6 s but escalate to slower routes
// for some sites (35 s measured for ealingindependents.org on 15 Oct). 60 s bounds
// how long one source can hold the background ingest (15-minute limit); sources
// run in parallel.
const TIMEOUT_MS = 60000;

// Each fallback request is a paid Apify run, and the ingest runs every 15 minutes,
// so results are kept between runs (in Blobs, when the ingest passes a store):
// - a retrieved page is reused for CACHE_SUCCESS_MS (6 hours by default, or
//   FETCH_FALLBACK_CACHE_HOURS) before the fetcher is asked again. At one hour, the
//   dozens of blocked pages were re-fetched 24 times a day (about 900 paid requests,
//   ~$1.30/day in Dec 2026); local news can wait a few hours;
// - after a failed attempt the URL is not sent to the fetcher again until a backoff
//   has passed: 1 hour after the first failure, doubling with each further one, up
//   to 24 hours. A retrieval resets it.
// The direct request is still made every run, so a publisher that unblocks us is
// read directly at once.
export const CACHE_SUCCESS_MS = (Number(process.env.FETCH_FALLBACK_CACHE_HOURS) || 6) * 60 * 60 * 1000;
const BACKOFF_BASE_MS = 60 * 60 * 1000;
const BACKOFF_MAX_MS = 24 * 60 * 60 * 1000;
export const backoffMs = failures => Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, failures - 1));
const CACHE_PREFIX = 'fetch-fallback/';
const cacheKey = url => CACHE_PREFIX + encodeURIComponent(url).slice(0, 900);

const hostOf = value => { try { return new URL(value).hostname.replace(/^www\./, ''); } catch { return null; } };
// The site a host belongs to: news.met.police.uk and www.met.police.uk are both
// met.police.uk. UK second-level suffixes (co.uk, police.uk, …) are kept whole.
const UK_SECOND_LEVEL = new Set(['co', 'org', 'gov', 'ac', 'police', 'nhs', 'ltd', 'me', 'net', 'sch', 'plc']);
export function siteOf(host) {
  const labels = String(host || '').toLowerCase().split('.').filter(Boolean);
  const keep = labels.length >= 2 && labels.at(-1) === 'uk' && UK_SECOND_LEVEL.has(labels.at(-2)) ? 3 : 2;
  return labels.slice(-keep).join('.');
}

// Bot-check pages that some hosts serve with HTTP 200 instead of the content:
// LiteSpeed's reCAPTCHA wall ("Bot Verification", seen on ealinglabour.co.uk
// from November 2026) and Cloudflare's challenge and block pages. They are short;
// a real page that merely mentions one of these phrases is not mistaken for one.
const CHALLENGE_MARKERS = [
  /lsrecaptcha|\/\.lsrecap\/recaptcha/i,
  /<title>\s*Bot Verification\s*<\/title>/i,
  /<title>\s*Just a moment\.\.\.\s*<\/title>/i,
  /\/cdn-cgi\/challenge-platform\/|cf-chl-|_cf_chl_opt/i,
  /<title>\s*Attention Required! \| Cloudflare\s*<\/title>/i
];
const CHALLENGE_MAX_LENGTH = 64 * 1024;
export function isBotChallenge(html) {
  const text = String(html || '');
  return text.length > 0 && text.length <= CHALLENGE_MAX_LENGTH && CHALLENGE_MARKERS.some(marker => marker.test(text));
}

// A 200 response is checked for a challenge page only when it is HTML and short
// enough to be one; the body is read from a clone, so the caller's copy is intact.
async function isChallengeResponse(response) {
  if (!response?.ok || !/html/i.test(response.headers.get('content-type') || 'text/html')) return false;
  const length = Number(response.headers.get('content-length'));
  if (length > CHALLENGE_MAX_LENGTH) return false;
  try { return isBotChallenge(await response.clone().text()); } catch { return false; }
}

function shouldRetry(response, error) {
  if (error) {
    // The adapter's own timeout (AbortError) is a deliberate budget; a refused or
    // reset connection is worth one retry from another network.
    if (error?.name === 'AbortError') return false;
    return /fetch failed|ECONNRESET|ECONNREFUSED|socket|TLS|certificate/i.test(String(error?.message || error) + String(error?.cause?.code || ''));
  }
  return RETRY_STATUSES.has(response.status);
}

async function fetchOnce(originalFetch, url, token, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await originalFetch(`${ACTOR_URL}?token=${encodeURIComponent(token)}&timeout=${Math.max(5, Math.floor(timeoutMs / 1000) - 5)}`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url, formats: ['raw'] })
    });
    if (!response.ok) throw new Error(`fallback fetcher HTTP ${response.status}`);
    const [item] = await response.json();
    const status = Number(item?.fetch?.httpStatusCode) || 0;
    if (!item || typeof item.raw !== 'string' || !status) throw new Error('fallback fetcher returned no page');
    // A page the site still refused is not a retrieval.
    if (status >= 400) throw new Error(`fallback fetcher got HTTP ${status} from the site`);
    if (isBotChallenge(item.raw)) throw new Error('fallback fetcher got a bot-check page from the site');
    return new Response(item.raw, {
      status,
      headers: { 'content-type': item.fetch?.contentType || 'text/html; charset=utf-8', 'x-retrieved-via': 'apify-web-fetch' }
    });
  } finally {
    clearTimeout(timeout);
  }
}

// The fetcher's success varies between attempts for the same page (15 Oct:
// ealingsynagogue.org.uk failed in an ingest, then succeeded by hand in 3 s), so
// an attempt that fails with time to spare is tried once more within the limit.
async function fetchViaActor(originalFetch, url, token) {
  const started = Date.now();
  try {
    return await fetchOnce(originalFetch, url, token, TIMEOUT_MS);
  } catch (error) {
    const remaining = TIMEOUT_MS - (Date.now() - started);
    if (remaining < 15000) throw error;
    return fetchOnce(originalFetch, url, token, remaining);
  }
}

// Wraps globalThis.fetch for the duration of an ingest run. Returns { log, restore }.
export function installFetchFallback({ token = process.env.APIFY_TOKEN, budget = Number(process.env.FETCH_FALLBACK_BUDGET) || DEFAULT_BUDGET, ownHosts = [], cache = null, now = () => Date.now() } = {}) {
  const log = [];
  if (!token) return { log, restore: () => {}, active: false };
  const originalFetch = globalThis.fetch;
  const skipHosts = new Set(['api.apify.com', ...ownHosts.map(hostOf).filter(Boolean)]);
  let used = 0;
  // One fallback attempt per URL per run: adapters often retry a refused page
  // themselves (e.g. with a browser user-agent), and sources run in parallel, so
  // the same URL could otherwise go to the fallback more than once.
  const attempted = new Map();

  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url;
    const method = String(init?.method || (typeof input === 'object' && input?.method) || 'GET').toUpperCase();
    const host = hostOf(url);
    if (method !== 'GET' || !host || skipHosts.has(host) || !/^https?:/i.test(url)) return originalFetch(input, init);

    let response, error;
    try { response = await originalFetch(input, init); } catch (caught) { error = caught; }
    const challenged = !error && await isChallengeResponse(response);
    if (!challenged && !shouldRetry(response, error)) { if (error) throw error; return response; }
    // Concurrent and later requests for a URL share its one fallback attempt
    // (a promise of the retrieved page, or null if the fallback failed).
    if (!attempted.has(url) && cache) {
      let entry = null;
      try { entry = await cache.get(cacheKey(url), { type: 'json' }); } catch { entry = null; }
      const direct = error ? String(error?.message || error) : challenged ? `${response.status} bot check` : response.status;
      const age = entry?.at ? now() - Date.parse(entry.at) : Infinity;
      if (entry?.page && age >= 0 && age < CACHE_SUCCESS_MS) {
        log.push({ url, host, direct, outcome: 'cached', status: entry.page.status, retrievedAt: entry.at });
        attempted.set(url, Promise.resolve(entry.page));
      } else if (entry?.failures && age >= 0 && age < backoffMs(entry.failures)) {
        log.push({ url, host, direct, outcome: 'backoff', failures: entry.failures, error: entry.error });
        attempted.set(url, Promise.resolve(null));
      }
    }
    if (!attempted.has(url)) {
      if (used >= budget) {
        log.push({ url, host, direct: error ? String(error?.message || error) : challenged ? `${response.status} bot check` : response.status, outcome: 'budget-exhausted' });
        if (error) throw error;
        return response;
      }
      used += 1;
      const started = Date.now();
      const direct = error ? String(error?.message || error) : challenged ? `${response.status} bot check` : response.status;
      attempted.set(url, fetchViaActor(originalFetch, url, token).then(async fallback => {
        const page = { body: await fallback.text(), status: fallback.status, headers: Object.fromEntries(fallback.headers) };
        log.push({ url, host, direct, outcome: 'retrieved', status: page.status, ms: Date.now() - started });
        if (cache) await cache.setJSON(cacheKey(url), { at: new Date(now()).toISOString(), page }).catch(() => {});
        return page;
      }, async fallbackError => {
        const message = String(fallbackError?.message || fallbackError);
        log.push({ url, host, direct, outcome: 'failed', error: message, ms: Date.now() - started });
        if (cache) {
          let previous = null;
          try { previous = await cache.get(cacheKey(url), { type: 'json' }); } catch { previous = null; }
          await cache.setJSON(cacheKey(url), { at: new Date(now()).toISOString(), failures: (previous?.failures || 0) + 1, error: message.slice(0, 160) }).catch(() => {});
        }
        return null;
      }));
    }
    const page = await attempted.get(url);
    if (page) return new Response(page.body, { status: page.status, headers: page.headers });
    if (error) throw error;
    return response;
  };
  return { log, active: true, restore: () => { globalThis.fetch = originalFetch; } };
}

// Requests that actually went to the fallback fetcher (not those skipped once the
// budget was spent).
export const fallbackAttempts = log => log.filter(entry => entry.outcome === 'retrieved' || entry.outcome === 'failed').length;

// Marks health entries whose pages were retrieved through the fallback, so the
// site shows how each source was read. A retrieval is attributed to an entry when
// the requested URL is the entry's URL or lies under its homepage; failing that,
// by site, but only when exactly one entry uses that site (YouTube, for example,
// serves many sources and must not mark them all).
export function annotateRetrieval(health, log) {
  const retrieved = log.filter(entry => entry.outcome === 'retrieved' || entry.outcome === 'cached');
  if (!retrieved.length) return health;
  const strip = value => String(value || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/#.*$/, '').replace(/\/+(\?|$)/, '$1');
  const siteCounts = new Map();
  for (const entry of health) { const site = siteOf(hostOf(entry.homepage || entry.url || '')); if (site) siteCounts.set(site, (siteCounts.get(site) || 0) + 1); }
  return health.map(entry => {
    const own = [entry.url, entry.feedUrl, entry.homepage].filter(Boolean).map(strip);
    const site = siteOf(hostOf(entry.homepage || entry.url || ''));
    const matches = retrieved.filter(item => {
      const target = strip(item.url);
      if (own.some(base => base && (target === base || target.startsWith(`${base}/`)))) return true;
      return site && siteOf(item.host) === site && siteCounts.get(site) === 1;
    });
    return matches.length ? { ...entry, retrievedVia: 'third-party fetcher', fallbackRequests: matches.length } : entry;
  });
}

// Per-host summary of a run's fallback use, recorded with the snapshot.
export function fallbackHosts(log) {
  const hosts = {};
  for (const entry of log) {
    const host = (hosts[entry.host] = hosts[entry.host] || { retrieved: 0, failed: 0, skipped: 0 });
    if (entry.outcome === 'retrieved') host.retrieved += 1;
    else if (entry.outcome === 'failed') { host.failed += 1; host.lastError = String(entry.error || '').slice(0, 160); }
    // Served from the previous retrieval, or held back after recent failures: no request made.
    else if (entry.outcome === 'cached') host.cached = (host.cached || 0) + 1;
    else if (entry.outcome === 'backoff') { host.backoff = (host.backoff || 0) + 1; host.lastError = String(entry.error || '').slice(0, 160); }
    else host.skipped += 1;
  }
  return hosts;
}
