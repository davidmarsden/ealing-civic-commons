#!/usr/bin/env node
// Third-party retrieval fallback: when it retries, what it returns, its budget,
// and that failures stay failures.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { annotateRetrieval, fallbackAttempts, fallbackHosts, installFetchFallback, isBotChallenge, siteOf } from '../netlify/lib/fetch-fallback.mjs';

const challengePage = await readFile(new URL('./data/source-fixtures/ealinglabour-bot-verification.html', import.meta.url), 'utf8');
const calls = [];
let actorReply = url => [{ raw: `<html>${url}</html>`, fetch: { httpStatusCode: 200, contentType: 'text/html; charset=utf-8' } }];
const sites = {
  'https://blocked.example/news/': () => new Response('denied', { status: 403 }),
  'https://blocked.example/other/': () => new Response('denied', { status: 403 }),
  'https://ok.example/': () => new Response('fine', { status: 200 }),
  'https://walled.example/': () => new Response(challengePage, { status: 200, headers: { 'content-type': 'text/html' } }),
  'https://mentions.example/': () => new Response('<html><title>News</title><p>Sites now show a "Bot Verification" page.</p></html>', { status: 200, headers: { 'content-type': 'text/html' } }),
  'https://missing.example/': () => new Response('gone', { status: 404 }),
  'https://reset.example/': () => { throw new TypeError('fetch failed'); },
  'https://slow.example/': () => { const error = new Error('aborted'); error.name = 'AbortError'; throw error; },
  'https://commons.example/.netlify/functions/feed': () => new Response('own', { status: 403 })
};
const base = async (input, init = {}) => {
  const url = String(typeof input === 'string' ? input : input.url);
  calls.push({ url, method: init.method || 'GET' });
  if (url.startsWith('https://api.apify.com/')) {
    const { url: target } = JSON.parse(init.body);
    const reply = actorReply(target);
    return reply instanceof Response ? reply : new Response(JSON.stringify(reply), { status: 201 });
  }
  return sites[url]();
};
globalThis.fetch = base;

// Without a token nothing changes.
const off = installFetchFallback({ token: '' });
assert.equal(off.active, false);
assert.equal((await fetch('https://blocked.example/news/')).status, 403);
off.restore();

const run = installFetchFallback({ token: 'test-token', budget: 2, ownHosts: ['https://commons.example'] });
// A refused page is fetched through the fallback and labelled as such.
const page = await fetch('https://blocked.example/news/', { headers: { 'user-agent': 'x' } });
assert.equal(page.status, 200);
assert.equal(await page.text(), '<html>https://blocked.example/news/</html>');
assert.equal(page.headers.get('x-retrieved-via'), 'apify-web-fetch');
const actorCall = calls.find(call => call.url.startsWith('https://api.apify.com/'));
assert.ok(actorCall && actorCall.method === 'POST' && actorCall.url.includes('token=test-token'));
// Successes, real 404s, own-site requests, non-GET requests and the adapter's own timeouts are left alone.
assert.equal((await fetch('https://ok.example/')).status, 200);
assert.equal((await fetch('https://missing.example/')).status, 404);
assert.equal((await fetch('https://commons.example/.netlify/functions/feed')).status, 403);
assert.equal((await fetch('https://blocked.example/news/', { method: 'POST', body: 'x' })).status, 403);
await assert.rejects(fetch('https://slow.example/'), /aborted/);
// A refused connection is retried too.
assert.equal((await fetch('https://reset.example/')).status, 200);
// The budget caps fallback use per run; beyond it the original result stands.
assert.equal((await fetch('https://blocked.example/other/')).status, 403);
assert.deepEqual(run.log.map(entry => entry.outcome), ['retrieved', 'retrieved', 'budget-exhausted']);
assert.equal(fallbackAttempts(run.log), 2, 'requests skipped once the budget is spent are not counted');
run.restore();
assert.equal(globalThis.fetch, base, 'restore puts the original fetch back');

// A failed fallback returns the original response, not a fabricated page, and
// the same URL is not sent to the fallback again in that run.
const failing = installFetchFallback({ token: 't' });
actorReply = () => new Response('quota', { status: 402 });
assert.equal((await fetch('https://blocked.example/news/')).status, 403);
actorReply = () => [{ raw: null, fetch: { httpStatusCode: 0 } }];
await assert.rejects(fetch('https://reset.example/'), /fetch failed/);
const actorCallsBefore = calls.filter(call => call.url.startsWith('https://api.apify.com/')).length;
assert.equal((await fetch('https://blocked.example/news/', { headers: { 'user-agent': 'browser' } })).status, 403);
assert.equal(calls.filter(call => call.url.startsWith('https://api.apify.com/')).length, actorCallsBefore, 'a failed URL is not retried through the fallback');
assert.deepEqual(failing.log.map(entry => entry.outcome), ['failed', 'failed']);
failing.restore();

// A retrieved URL fetched again in the same run reuses the retrieved page.
actorReply = url => [{ raw: `<html>${url}</html>`, fetch: { httpStatusCode: 200, contentType: 'text/html' } }];
const reuse = installFetchFallback({ token: 't' });
await (await fetch('https://blocked.example/news/')).text();
const again = await fetch('https://blocked.example/news/');
assert.equal(await again.text(), '<html>https://blocked.example/news/</html>');
assert.equal(fallbackAttempts(reuse.log), 1);
reuse.restore();

// A failed fetcher attempt is retried once; a page the site still refused is a failure.
let flaky = 0;
actorReply = url => (flaky++ === 0 ? new Response('busy', { status: 502 }) : [{ raw: `<html>${url}</html>`, fetch: { httpStatusCode: 200, contentType: 'text/html' } }]);
const retrying = installFetchFallback({ token: 't' });
assert.equal((await fetch('https://blocked.example/news/')).status, 200);
assert.equal(flaky, 2, 'one retry after a failed attempt');
actorReply = () => [{ raw: 'still blocked', fetch: { httpStatusCode: 403 } }];
assert.equal((await fetch('https://blocked.example/other/')).status, 403);
assert.equal(retrying.log.at(-1).outcome, 'failed');
assert.match(fallbackHosts(retrying.log)['blocked.example'].lastError, /HTTP 403 from the site/);
retrying.restore();
actorReply = url => [{ raw: `<html>${url}</html>`, fetch: { httpStatusCode: 200, contentType: 'text/html' } }];

// Concurrent requests for the same refused URL share one fallback request.
const concurrent = installFetchFallback({ token: 't' });
const before = calls.filter(call => call.url.startsWith('https://api.apify.com/')).length;
const pages = await Promise.all([fetch('https://blocked.example/news/'), fetch('https://blocked.example/news/'), fetch('https://blocked.example/news/')]);
assert.deepEqual(pages.map(page => page.status), [200, 200, 200]);
assert.equal(calls.filter(call => call.url.startsWith('https://api.apify.com/')).length - before, 1);
assert.equal(fallbackAttempts(concurrent.log), 1);
concurrent.restore();

// Between runs (with a Blobs store): a retrieved page is reused for CACHE_SUCCESS_MS (6 h), and a
// URL whose fallback failed is held back, 1 h after the first failure, doubling.
{
  const { backoffMs, CACHE_SUCCESS_MS } = await import('../netlify/lib/fetch-fallback.mjs');
  assert.equal(CACHE_SUCCESS_MS, 6 * 3600000, 'retrieved pages are reused for 6 hours by default');
  const kv = new Map();
  const cache = { get: async key => kv.get(key) ?? null, setJSON: async (key, value) => { kv.set(key, JSON.parse(JSON.stringify(value))); } };
  let clock = Date.parse('2026-12-14T10:00:00Z');
  const now = () => clock;
  const actorCalls = () => calls.filter(call => call.url.startsWith('https://api.apify.com/')).length;
  actorReply = url => [{ raw: `<html>${url}</html>`, fetch: { httpStatusCode: 200, contentType: 'text/html' } }];

  let r = installFetchFallback({ token: 't', cache, now });
  let n = actorCalls();
  assert.equal(await (await fetch('https://blocked.example/news/')).text(), '<html>https://blocked.example/news/</html>');
  assert.equal(actorCalls() - n, 1);
  r.restore();

  clock += 30 * 60 * 1000; // next runs, within the cache period: no paid request
  r = installFetchFallback({ token: 't', cache, now });
  n = actorCalls();
  const cachedPage = await fetch('https://blocked.example/news/');
  assert.equal(await cachedPage.text(), '<html>https://blocked.example/news/</html>');
  assert.equal(actorCalls() - n, 0, 'reused within the cache period');
  assert.equal(fallbackAttempts(r.log), 0, 'a reused page is not counted as a fallback request');
  assert.deepEqual(r.log.map(entry => entry.outcome), ['cached']);
  assert.equal(annotateRetrieval([{ id: 'a', homepage: 'https://blocked.example/' }], r.log)[0].retrievedVia, 'third-party fetcher', 'still labelled');
  assert.equal(fallbackHosts(r.log)['blocked.example'].cached, 1);
  // The direct request is still made, so an unblocked site is read directly.
  assert.ok(calls.at(-1).url === 'https://blocked.example/news/' || calls.some(call => call.url === 'https://blocked.example/news/'));
  r.restore();

  clock += CACHE_SUCCESS_MS; // past the cache period since the retrieval: fetched again
  r = installFetchFallback({ token: 't', cache, now });
  n = actorCalls();
  await fetch('https://blocked.example/news/');
  assert.equal(actorCalls() - n, 1);
  r.restore();

  // Failures back off: 1 h, then 2 h, then 4 h…, capped at 24 h.
  assert.deepEqual([1, 2, 3, 6, 10].map(backoffMs).map(ms => ms / 3600000), [1, 2, 4, 24, 24]);
  actorReply = () => new Response('quota', { status: 402 });
  r = installFetchFallback({ token: 't', cache, now });
  assert.equal((await fetch('https://blocked.example/other/')).status, 403);
  r.restore();
  clock += 45 * 60 * 1000;
  r = installFetchFallback({ token: 't', cache, now });
  n = actorCalls();
  assert.equal((await fetch('https://blocked.example/other/')).status, 403, 'original response during backoff');
  assert.equal(actorCalls() - n, 0, 'no paid request during backoff');
  assert.deepEqual(r.log.map(entry => entry.outcome), ['backoff']);
  r.restore();
  clock += 20 * 60 * 1000; // 65 min after the first failure: tried again, fails again
  r = installFetchFallback({ token: 't', cache, now });
  n = actorCalls();
  await fetch('https://blocked.example/other/');
  assert.ok(actorCalls() - n >= 1);
  r.restore();
  clock += 90 * 60 * 1000; // second failure: 2 h backoff, so 90 min later still held back
  r = installFetchFallback({ token: 't', cache, now });
  n = actorCalls();
  await fetch('https://blocked.example/other/');
  assert.equal(actorCalls() - n, 0);
  r.restore();
  // A later retrieval resets the backoff.
  clock += 31 * 60 * 1000;
  actorReply = url => [{ raw: `<html>${url}</html>`, fetch: { httpStatusCode: 200, contentType: 'text/html' } }];
  r = installFetchFallback({ token: 't', cache, now });
  assert.equal((await fetch('https://blocked.example/other/')).status, 200);
  r.restore();
  assert.ok([...kv.values()].every(entry => !entry.failures), 'retrieval clears the failure count');
}

// Health entries are marked by host.
const health = annotateRetrieval([{ id: 'a', homepage: 'https://www.blocked.example/' }, { id: 'b', homepage: 'https://ok.example/' }], run.log);
assert.equal(health[0].retrievedVia, 'third-party fetcher');
assert.equal(health[0].fallbackRequests, 1);
assert.equal(health[1].retrievedVia, undefined);
// On a host shared by several sources, only the source whose URL was retrieved is marked.
const shared = annotateRetrieval([
  { id: 'yt-a', homepage: 'https://www.youtube.com/@channel-a', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCa' },
  { id: 'yt-b', homepage: 'https://www.youtube.com/@channel-b', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCb' }
], [{ url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCa', host: 'youtube.com', outcome: 'retrieved' }]);
assert.equal(shared[0].retrievedVia, 'third-party fetcher');
assert.equal(shared[1].retrievedVia, undefined, 'a shared host does not mark every source on it');
// Pages on another host of the same site count for that site's only source.
assert.deepEqual(['news.met.police.uk', 'met.police.uk', 'www.bbc.co.uk', 'ealingindependents.org', 'a.b.example.com'].map(siteOf), ['met.police.uk', 'met.police.uk', 'bbc.co.uk', 'ealingindependents.org', 'example.com']);
const met = annotateRetrieval([{ id: 'met', homepage: 'https://news.met.police.uk/latest_news' }, { id: 'other', homepage: 'https://www.ealing.gov.uk/' }],
  [{ url: 'https://www.met.police.uk/area/your-area/met/ealing/x/contact-us/our-priorities', host: 'met.police.uk', outcome: 'retrieved' }]);
assert.deepEqual([met[0].retrievedVia, met[1].retrievedVia], ['third-party fetcher', undefined]);
assert.deepEqual(fallbackHosts(run.log), { 'blocked.example': { retrieved: 1, failed: 0, skipped: 1 }, 'reset.example': { retrieved: 1, failed: 0, skipped: 0 } });

// Bot-check pages served with HTTP 200 count as refusals.
assert.equal(isBotChallenge(challengePage), true, 'LiteSpeed reCAPTCHA wall');
assert.equal(isBotChallenge('<html><head><title>Just a moment...</title></head><body><script src="/cdn-cgi/challenge-platform/h/b/orchestrate/jsch/v1"></script></body></html>'), true, 'Cloudflare challenge');
assert.equal(isBotChallenge('<html><title>News</title><p>Sites now show a "Bot Verification" page.</p></html>'), false, 'a page that only mentions it');
assert.equal(isBotChallenge(''), false);
actorReply = url => [{ raw: `<html>${url}</html>`, fetch: { httpStatusCode: 200, contentType: 'text/html' } }];
const walled = installFetchFallback({ token: 't' });
const unwalled = await fetch('https://walled.example/');
assert.equal(unwalled.status, 200);
assert.equal(await unwalled.text(), '<html>https://walled.example/</html>', 'a bot-check page is retried through the fallback');
assert.equal(walled.log.at(-1).direct, '200 bot check');
assert.equal(await (await fetch('https://mentions.example/')).text(), '<html><title>News</title><p>Sites now show a "Bot Verification" page.</p></html>', 'ordinary pages are untouched');
walled.restore();
// A fallback that gets the same bot-check page has failed, and the caller sees the original.
actorReply = () => [{ raw: challengePage, fetch: { httpStatusCode: 200, contentType: 'text/html' } }];
const stillWalled = installFetchFallback({ token: 't' });
const original = await fetch('https://walled.example/');
assert.equal(isBotChallenge(await original.text()), true, 'the original body is still readable');
assert.equal(stillWalled.log.at(-1).outcome, 'failed');
assert.match(stillWalled.log.at(-1).error, /bot-check page/);
stillWalled.restore();

console.log('Fetch fallback: retry rules, labelled responses, budget, failures and health annotation OK.');
