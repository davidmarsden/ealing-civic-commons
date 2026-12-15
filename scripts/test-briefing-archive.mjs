// Briefing archive: an edition is copied to /briefing/<Monday>/ unchanged apart
// from its past-edition marking, the list is newest first, and the live page
// still parses for the email.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { alreadyArchived, archivedPage, editionOf, headlinesOf, rebuildIndex } from './briefing/archive-edition.mjs';
import { parseBriefing } from '../netlify/lib/briefing-email.mjs';

const live = await readFile(new URL('../public/briefing.html', import.meta.url), 'utf8');
const { edition, date } = editionOf(live);
assert.match(edition, /^Week of \d{1,2} [A-Z][a-z]+ \d{4}$/);
assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
assert.equal(new Date(`${date}T12:00:00Z`).getUTCDay(), 1, 'an edition is dated by its Monday');
assert.deepEqual(editionOf(live.replace(/Week of [^·<]+/, 'Week of 7 December 2026 ')), { edition: 'Week of 7 December 2026', date: '2026-12-07' });
assert.throws(() => editionOf('<p class="briefing-meta">This week</p>'));

// The live page's email edition is unaffected by the "Past editions" link.
const parsed = parseBriefing(live, 'https://example.org');
assert.equal(parsed.edition, edition);
assert.ok(parsed.sections.some(section => section.stories.length));
assert.ok(!JSON.stringify(parsed).includes('Past editions'));
assert.match(live, /href="\/briefing\/editions\/">Past editions<\/a>/);

const archived = archivedPage(live);
assert.equal(archived.date, date);
assert.ok(!/briefing-signup"/.test(archived.page), 'no sign-up form on a past edition');
assert.match(archived.page, /class="briefing-archive-note"><strong>Past edition<\/strong>/);
assert.match(archived.page, /href="\/briefing\/editions\/">All editions/);
assert.match(archived.page, new RegExp(`<link rel="canonical" href="https://ealing.civiccommons.co.uk/briefing/${date}/" />`));
assert.match(archived.page, new RegExp(`og:url" content="https://ealing.civiccommons.co.uk/briefing/${date}/"`));
assert.deepEqual(headlinesOf(archived.page), headlinesOf(live), 'stories kept as published');
assert.equal(parseBriefing(archived.page, 'https://example.org').edition, edition);

// The list: newest first, headlines under each edition, only dated folders with a page.
const dir = await mkdtemp(path.join(tmpdir(), 'briefing-archive-'));
for (const [d, text] of [['2026-11-30', 'Week of 30 November 2026'], ['2026-12-14', 'Week of 14 December 2026']]) {
  await mkdir(path.join(dir, d), { recursive: true });
  await writeFile(path.join(dir, d, 'index.html'), archivedPage(live.replace(/Week of [^·<]+/, `${text} `)).page);
}
await mkdir(path.join(dir, '2026-12-07'));
// Last week's page copied into a new week's folder: not listed, and replaced when that week is archived.
await mkdir(path.join(dir, '2026-12-21'));
await writeFile(path.join(dir, '2026-12-21', 'index.html'), await readFile(path.join(dir, '2026-12-14', 'index.html'), 'utf8'));
assert.equal(await alreadyArchived(path.join(dir, '2026-12-21', 'index.html'), '2026-12-21'), false);
assert.equal(await alreadyArchived(path.join(dir, '2026-12-14', 'index.html'), '2026-12-14'), true);
assert.equal(await alreadyArchived(path.join(dir, '2026-12-28', 'index.html'), '2026-12-28'), false);
const editions = await rebuildIndex(dir);
assert.deepEqual(editions.map(e => e.date), ['2026-12-14', '2026-11-30']);
const index = await readFile(path.join(dir, 'editions', 'index.html'), 'utf8');
assert.ok(index.indexOf('/briefing/2026-12-14/') < index.indexOf('/briefing/2026-11-30/'));
assert.ok(index.includes(headlinesOf(live)[0].replace(/&/g, '&amp;')));

// The committed archive is complete and its list is up to date.
const publicDir = new URL('../public/briefing/', import.meta.url);
const committed = await readFile(new URL('editions/index.html', publicDir), 'utf8');
assert.ok(!existsSync(new URL('index.html', publicDir)), 'no /briefing/index.html: Netlify serves /briefing/ as briefing.html');
// A missing current edition only warns: it must never stop that week's Briefing deploying.
await readFile(new URL(`${date}/index.html`, publicDir), 'utf8').catch(() => console.warn(`WARNING: this week's Briefing (${date}) is not archived yet: run node scripts/briefing/archive-edition.mjs`));
for (const [, d] of committed.matchAll(/href="\/briefing\/(\d{4}-\d{2}-\d{2})\/"/g)) await readFile(new URL(`${d}/index.html`, publicDir), 'utf8');

console.log('Briefing archive: edition pages, list and live-page email parsing OK.');
