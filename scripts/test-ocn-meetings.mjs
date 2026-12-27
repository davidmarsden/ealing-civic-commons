#!/usr/bin/env node
// Open Council Network is an index only: council title, date and paper links, never
// its AI-written text. Markup trimmed from the real pages, December 2026.
import assert from 'node:assert/strict';
import { buildDocumentWatch } from '../netlify/functions/document-watch.mjs';
import { committeePapers, fetchOcnCommitteePapers, fetchOcnMeetings, meetingDate, OCN_LABEL, parseMeetingPage } from '../netlify/lib/ocn-meetings.mjs';
import { paperLinks } from '../public/paper-links.js';

const entry = (id, name, line, pill = '') => `<div><a class="button timeline-button" href="/meetings/${id}">
  <strong>${name}</strong>${pill}</a> <p class="p-0 is-size-6">${line}</p>
  <p class="pt-2"><p>AI SUMMARY of ${name}</p></p></div>`;
const list = `<h2>AI HEADLINE</h2><a href="https://opencouncil.network/meetings/1">x</a>
<div class="panel" id="meetings_tabs_council_175-recent">
${entry(171770, 'Cabinet', 'Cabinet - Wednesday, 2 December 2026 7.00 pm')}
${entry(173841, 'Planning Committee', 'Planning Committee - Wednesday, 16 December 2026', '<span>Cancelled</span>')}
${entry(174466, 'Licensing Sub-Committee', 'Licensing Sub-Committee - Wednesday, 23 December 2026 2.00 pm', '<span>Postponed</span>')}
${entry(173839, 'Overview and Scrutiny Committee', 'Overview and Scrutiny Committee - Thursday, 17 December 2026 7.00 pm')}
${entry(999, 'Health &amp; Wellbeing Board', 'Health &amp; Wellbeing Board - Thursday, 3 December 2026 2.00 pm')}
</div><div class="panel" id="meetings_tabs_council_175-upcoming">
${entry(179658, 'Cabinet', 'Cabinet - Wednesday, 27 January 2027 5.00 pm')}</div>`;
const pdf = url => `<div data-pdf-viewer-original-url-value="${url}"></div>`;
const council = 'https://ealing.moderngov.co.uk';
const cabinet = `<a target="_blank" href="${council}/ieListDocuments.aspx?CId=137&amp;MId=6885" class="x">View on council website</a><p>AI SUMMARY</p>
${pdf(`${council}/documents/g6885/Agenda%20frontsheet%20Cabinet.pdf?T=0`)}${pdf(`${council}/documents/g6885/Public%20reports%20pack%20Cabinet.pdf?T=10`)}
${pdf(`${council}/documents/g6885/Printed%20minutes%20Cabinet.pdf?T=1`)}${pdf(`${council}/documents/s1/Appendix.pdf`)}`;
const scrutiny = `<a href="${council}/ieListDocuments.aspx?CId=139&amp;MId=6890">View on council website</a>${pdf('https://evil.example/Printed%20minutes.pdf')}`;

const pages = new Map([
  ['https://opencouncil.network/councils/ealing', list],
  ['https://opencouncil.network/meetings/171770', cabinet],
  ['https://opencouncil.network/meetings/173839', scrutiny]
]);
const requested = [];
globalThis.fetch = async url => {
  requested.push(String(url));
  return pages.has(String(url)) ? new Response(pages.get(String(url))) : new Response('', { status: 500 });
};
const data = new Map();
const blobs = { get: async key => (data.has(key) ? JSON.parse(data.get(key)) : null), setJSON: async (key, value) => { data.set(key, JSON.stringify(value)); } };
const source = { id: 'open-council-network-ealing', name: 'Open Council Network — Ealing', url: 'https://opencouncil.network/councils/ealing', homepage: 'https://opencouncil.network/councils/ealing', sourceClass: 'Independent civic data / analysis', towns: ['Ealing', 'Southall'], defaultTopics: ['Council & democracy'] };
const now = Date.parse('2026-12-27T12:00:00Z');
const items = await fetchOcnMeetings(source, { blobs, now });

// Cancelled, postponed and upcoming meetings, and one whose page failed, are left out.
assert.deepEqual(items.map(item => item.title), ['Cabinet - Wednesday, 2 December 2026 7.00 pm', 'Overview and Scrutiny Committee - Thursday, 17 December 2026 7.00 pm']);
assert.equal(items[0].publishedAt, '2026-12-02T12:00:00.000Z');
assert.equal(items[0].url, `${council}/ieListDocuments.aspx?CId=137&MId=6885`);
assert.deepEqual(items[0].papers.map(paper => paper.title), ['Agenda', 'Reports pack', 'Minutes']);
assert.deepEqual(items[1].papers, [], 'only the council’s own host is accepted');
assert.ok(items.every(item => item.aiGenerated === true && item.summary === OCN_LABEL));
assert.ok(!/AI (SUMMARY|HEADLINE)/.test(JSON.stringify(items)), 'no OCN prose reaches the Commons');

// The next ingest run reuses the cache instead of fetching again.
const count = requested.length;
await fetchOcnMeetings(source, { blobs, now: now + 15 * 60 * 1000 });
assert.equal(requested.length, count);

assert.equal(meetingDate('Council - 31 February 2026'), null);
assert.equal(meetingDate('Council'), null);
assert.match(paperLinks(items[0]), /Council papers:.*Agenda ↗.*Reports pack ↗.*Minutes ↗/);
assert.equal(paperLinks({ papers: [{ title: 'x', url: 'javascript:alert(1)' }] }), '');
assert.equal(paperLinks({}), '');
// Committee papers: recent and coming meetings, dated by meeting, named reports included.
const named = (title, id) => `<a href="#" class="js-pdf-modal-trigger has-text-link" data-target="pdf-viewer-modal-${id}">${title}</a><div data-pdf-viewer-original-url-value="${council}/documents/s${id}/x.pdf"></div>`;
pages.set('https://opencouncil.network/meetings/171770', cabinet + named('HMO Licensing Renewal &amp; Fees.pdf', 1) + named('Minutes of Previous Meeting.pdf', 2) + named('Jane Resident - Email 30.11.26.pdf', 3));
pages.set('https://opencouncil.network/meetings/179658', cabinet.replaceAll('g6885', 'g7001') + named('Budget.pdf', 4));
const papers = await fetchOcnCommitteePapers({ blobs: null, now });
assert.deepEqual(papers.map(paper => paper.title), ['Agenda — Cabinet', 'Reports pack — Cabinet', 'Minutes — Cabinet', 'Budget — Cabinet', 'Agenda — Cabinet', 'Reports pack — Cabinet', 'Minutes — Cabinet', 'HMO Licensing Renewal & Fees — Cabinet']);
assert.equal(papers[3].meetingAt, '2027-01-27T12:00:00.000Z');
assert.ok(papers.every(paper => paper.publishedAt === null && paper.url.startsWith(council)));

// Case hearings list only the council's packs, never papers named after residents.
const hearing = committeePapers({ title: 'Licensing Sub-Committee - Wednesday, 13 January 2027 10.00 am', publishedAt: '2027-01-13T12:00:00.000Z' }, parseMeetingPage(cabinet + named('Jane Resident.pdf', 5)));
assert.deepEqual(hearing.map(paper => paper.title), ['Agenda — Licensing Sub-Committee', 'Reports pack — Licensing Sub-Committee', 'Minutes — Licensing Sub-Committee']);

// Document Watch carries them beside the council's documents, and copes without them.
const council1 = { ok: true, items: [{ id: 'd', publishedAt: '2026-12-20T00:00:00Z' }], diagnostics: {} };
const watch = await buildDocumentWatch({ fetchDocuments: async () => council1, fetchPapers: async () => papers });
assert.equal(watch.items.length, papers.length + 1);
assert.equal(watch.items[0].meetingAt, '2027-01-27T12:00:00.000Z', 'coming meetings first');
const without = await buildDocumentWatch({ fetchDocuments: async () => council1, fetchPapers: async () => { throw new Error('down'); } });
assert.deepEqual([without.items.length, without.committeePapers], [1, { count: 0, error: 'down' }]);
console.log('Open Council Network meeting index tests passed');
