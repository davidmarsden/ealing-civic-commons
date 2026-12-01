#!/usr/bin/env node
// Document Watch: health tracking for alerts, and the archive fallback when the
// council's document feeds return nothing (HTTP 500 on every feed, Nov 2026).
import assert from 'node:assert/strict';
import { documentWatchHealth, feedProblems } from '../netlify/lib/feed-alerts.mjs';
import { buildDocumentWatch } from '../netlify/functions/document-watch.mjs';

const feeds = (ok, failed) => [...Array(ok)].map((_, i) => ({ categoryId: `ok${i}`, ok: true })).concat([...Array(failed)].map((_, i) => ({ categoryId: `f${i}`, ok: false, error: 'HTTP 500' })));
const result = (responding, enabled, items) => ({ ok: responding > 0, error: responding ? null : 'All enabled Ealing Council document feeds unavailable', items: [...Array(items)].map((_, i) => ({ id: `d${i}`, publishedAt: `2026-11-0${(i % 9) + 1}T00:00:00Z` })), diagnostics: { enabledFeeds: enabled, respondingFeeds: responding, feeds: feeds(responding, enabled - responding) } });
const t0 = '2026-11-20T10:00:00.000Z';
const t1 = '2026-11-21T12:00:00.000Z';

// Healthy: most feeds respond with documents.
assert.equal(documentWatchHealth(result(70, 78, 40), null, t0).state, 'current');
// The November 2026 failure: 4 of 78 respond, all empty. That is a failure, though result.ok is true.
const first = documentWatchHealth(result(4, 78, 0), null, t0);
assert.equal(first.state, 'unavailable');
assert.equal(first.failingSince, t0);
assert.match(first.error, /4 of 78 council document feeds responding, 0 documents; most common error: HTTP 500/);
// Failing since is kept across runs; a recovery clears it.
const second = documentWatchHealth(result(4, 78, 0), first, t1);
assert.deepEqual([second.failingSince, second.consecutiveFailures], [t0, 2]);
assert.equal(documentWatchHealth(result(70, 78, 40), second, t1).failingSince, null);
// Fewer than half responding is a failure even with some documents.
assert.equal(documentWatchHealth(result(30, 78, 12), null, t0).state, 'unavailable');
// A thrown fetch (null result) is a failure.
assert.equal(documentWatchHealth(null, null, t0).state, 'unavailable');

// The alert check reports it after 24 hours, like any source.
const now = Date.parse('2026-11-21T12:00:00Z');
const snapshot = { generatedAt: new Date(now).toISOString(), health: [] };
assert.deepEqual(feedProblems({ snapshot, extraHealth: [second], now }).map(p => p.key), ['source:ealing-council-documents']);
assert.match(feedProblems({ snapshot, extraHealth: [second], now })[0].text, /Ealing Council — Document Watch has been unavailable for 26 h/);
assert.deepEqual(feedProblems({ snapshot, extraHealth: [documentWatchHealth(result(4, 78, 0), null, '2026-11-21T11:00:00.000Z')], now }), [], 'not before 24 hours');

// Live documents are served as before.
const live = await buildDocumentWatch({ fetchDocuments: async () => result(70, 78, 3), listArchive: async () => { throw new Error('should not be called'); } });
assert.equal(live.items.length, 3);
assert.equal(live.archiveFallback, null);
assert.equal(live.items[0].publishedAt, '2026-11-03T00:00:00Z', 'newest first');

// No live documents: archived ones are shown, marked stale with when they were last confirmed.
let asked;
const fallback = await buildDocumentWatch({
  fetchDocuments: async () => result(4, 78, 0),
  listArchive: async query => { asked = query; return { matchedSize: 250, records: [
    { archivedAt: '2026-10-01T00:00:00Z', item: { id: 'a', sourceId: 'ealing-council-documents', publishedAt: '2026-09-01T00:00:00Z' } },
    { archivedAt: '2026-10-05T00:00:00Z', item: { id: 'b', sourceId: 'ealing-council-documents', publishedAt: '2026-09-20T00:00:00Z' } }
  ] }; }
});
assert.deepEqual(asked, { sourceId: 'ealing-council-documents', limit: 100 });
assert.deepEqual(fallback.items.map(item => [item.id, item.stale, item.staleSince]), [['b', true, '2026-10-05T00:00:00Z'], ['a', true, '2026-10-01T00:00:00Z']]);
assert.deepEqual([fallback.archiveFallback.used, fallback.archiveFallback.shown, fallback.archiveFallback.archivedDocuments], [true, 2, 250]);
assert.equal(fallback.ok, true);
// An empty archive is not reported as a fallback in use.
const emptyArchive = await buildDocumentWatch({ fetchDocuments: async () => result(4, 78, 0), listArchive: async () => ({ matchedSize: 0, records: [] }) });
assert.deepEqual([emptyArchive.items.length, emptyArchive.archiveFallback.used], [0, false]);
assert.match(emptyArchive.archiveFallback.reason, /no archived documents to show/);
// Archive unavailable too: an honest empty result.
const none = await buildDocumentWatch({ fetchDocuments: async () => result(0, 78, 0), listArchive: async () => { throw new Error('blobs down'); } });
assert.deepEqual([none.items.length, none.archiveFallback.used, none.ok], [0, false, false]);

console.log('Document Watch: failure detection, alerting after 24 h, and archive fallback OK.');
