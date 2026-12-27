#!/usr/bin/env node
// Council documents found on the download pages: parsing, honest dates, failures.
import assert from 'node:assert/strict';
import { buildDocumentWatch } from '../netlify/functions/document-watch.mjs';
import { documentTitle, fileNumber, parseDownloadPage, readDownloadPages, refreshDownloadPages } from '../netlify/lib/ealing-download-pages.mjs';

const base = 'https://www.ealing.gov.uk';
const category = (id, slug, label) => `<a href="${base}/downloads/${id}/${slug}">${label}</a>`;
const group = (title, ...files) => `<h3><a href="${base}/downloads/download/1/x">${title}</a></h3>${files.map(([id, name, file]) => `<h4><a class="ico-download" href="${base}/download/downloads/id/${id}/${file}">${name}</a></h4>`).join('')}`;

const parsed = parseDownloadPage(group('Spend over &pound;250', [21711, 'November 2026', 'november_2026.csv']) + group('Parking policy', [21660, 'EIA', 'eia.pdf']));
assert.deepEqual(parsed[0], { file: 21711, group: 'Spend over £250', name: 'November 2026', url: `${base}/downloads/file/21711/november_2026` });
assert.equal(documentTitle(parsed[0]), 'Spend over £250 — November 2026');
assert.equal(documentTitle(parsed[1]), 'Parking policy — EIA');
assert.equal(documentTitle({ group: 'Recipe book', name: 'Recipe book' }), 'Recipe book');
assert.equal(documentTitle({ group: 'Vehicle policy and EIA', name: 'EIA' }), 'Vehicle policy and EIA');
assert.equal(documentTitle({ group: 'ESAB annual reports', name: 'ESAB annual report 2024-25' }), 'ESAB annual report 2024-25');
assert.equal(fileNumber(parsed[0].url), 21711);

const memory = () => { const data = new Map(); return { get: async key => data.has(key) ? JSON.parse(data.get(key)) : null, setJSON: async (key, value) => { data.set(key, JSON.stringify(value)); } }; };
const hour = 3600000;
let time = Date.parse('2026-12-28T09:00:00Z');
let calls = [];
let site = {
  '/downloads': category('201041', 'budgets', 'Council budgets and spending') + category('201155', 'planning', 'Planning'),
  '/downloads/201041/budgets': group('Spend', [21624, 'August 2026', 'august_2026.csv'], [21711, 'November 2026', 'november_2026.csv']),
  '/downloads/201155/planning': category('201164', 'local_plan', 'Local Plan') + group('Plans', [21695, 'Development scheme for Southall', 'lds.pdf']),
  '/downloads/201164/local_plan': new Error('HTTP 500')
};
const fetchPage = async url => { const path = url.slice(base.length); calls.push(path); if (site[path] instanceof Error) throw site[path]; return site[path]; };
const blobs = memory();
const refresh = () => refreshDownloadPages({ blobs, clock: () => time, fetch: fetchPage });
const files = state => state.documents.map(item => fileNumber(item.url));

// First read: only files newer than the last RSS document, with no invented date.
let state = await refresh();
assert.deepEqual(files(state), [21711, 21695]);
assert.ok(state.documents.every(item => item.publishedAt === null && !item.firstSeenAt && item.addedAfter.startsWith('2026-10-13')));
assert.equal(state.documents[0].id, `ealing-council-documents:${base}/downloads/file/21711/november_2026`, 'same identity as the RSS item');
assert.deepEqual(state.documents[1].towns, ['Southall']);
assert.match(state.error, /1 of 3 pages not read/);

// Not read again until due.
calls = []; time += hour / 2; await refresh(); assert.deepEqual(calls, []);

// A new file on a page read before gets a first-seen date; one on a page read for
// the first time does not. Known documents keep what was first recorded.
time += hour;
site['/downloads/201041/budgets'] += group('Spend', [21720, 'December 2026', 'december_2026.csv']);
site['/downloads/201164/local_plan'] = group('Local Plan', [21700, 'Topic paper on housing need', 'topic.pdf']);
state = await refresh();
assert.deepEqual(files(state), [21720, 21711, 21700, 21695]);
assert.equal(state.documents[0].firstSeenAt, new Date(time).toISOString());
assert.equal(state.documents[2].firstSeenAt, undefined);
assert.equal(state.documents[1].seenAt, '2026-12-28T09:00:00.000Z');
assert.equal(state.error, null);

// A page that fails keeps its documents; a file taken off a page that was read goes.
time += 12 * hour;
site['/downloads/201041/budgets'] = new Error('HTTP 500');
site['/downloads/201164/local_plan'] = '';
assert.deepEqual(files(await refresh()), [21720, 21711, 21695]);

// A refusal stops the run; a failed index keeps the last good result.
time += 2 * hour; calls = [];
site['/downloads/201041/budgets'] = Object.assign(new Error('HTTP 403'), { refused: true });
state = await refresh();
assert.match(state.error, /refused/);
assert.equal(files(state).length, 3);
const checked = state.checkedAt;
time += 2 * hour; site['/downloads'] = new Error('HTTP 503');
state = await refresh();
assert.deepEqual([state.error, state.checkedAt, files(state).length], ['HTTP 503', checked, 3]);
assert.deepEqual(await readDownloadPages({ blobs }), state);

// Document Watch: page documents join the archived ones without repeats, and the
// feeds are still reported as failing.
const dead = { ok: true, items: [], error: null, diagnostics: { enabledFeeds: 78, respondingFeeds: 4 } };
const archived = id => ({ archivedAt: '2026-10-13T08:00:00Z', item: { id, publishedAt: '2026-10-13T07:50:20Z' } });
const listArchive = async () => ({ matchedSize: 2, records: [archived('old'), archived(state.documents[0].id)] });
const watch = await buildDocumentWatch({ fetchDocuments: async () => dead, listArchive, readDownloads: async () => state });
assert.deepEqual(watch.items.map(item => item.stale === true), [false, false, false, true]);
assert.deepEqual([watch.archiveFallback.shown, watch.downloadPages.count, watch.diagnostics.respondingFeeds], [1, 3, 4]);
// If RSS returns, its dated copy wins.
const rss = { ok: true, diagnostics: {}, items: [{ id: 'rss', url: `${base}/downloads/file/21711/november_2026`, publishedAt: '2026-12-20T00:00:00Z' }] };
const back = await buildDocumentWatch({ fetchDocuments: async () => rss, readDownloads: async () => state });
assert.deepEqual([back.items.length, back.items.filter(item => fileNumber(item.url) === 21711).map(item => item.id)], [3, ['rss']]);
console.log('Council download pages tests passed');
