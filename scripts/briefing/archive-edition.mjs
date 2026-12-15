#!/usr/bin/env node
// Keeps a copy of a Briefing edition at /briefing/<Monday>/ and rebuilds the
// /briefing/editions/ list. (Not /briefing/ itself: Netlify serves that path as
// /briefing, i.e. the live briefing.html.)
//
//   node scripts/briefing/archive-edition.mjs                 archive the live public/briefing.html
//   node scripts/briefing/archive-edition.mjs <file>          archive an edition saved elsewhere
//   node scripts/briefing/archive-edition.mjs --index-only    rebuild the list only
//
// An edition already archived is left as it is (pass --force to replace it), so
// running this on the live page after a mid-week fix does not rewrite history.
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ORIGIN = 'https://ealing.civiccommons.co.uk';
// Archived pages and the list use the current stylesheet version.
const CSS_HREF = '/briefing.css?v=20261215-1';
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const stripTags = value => String(value).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const escapeHtml = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// "Week of 14 December 2026" from the page's briefing-meta line.
export function editionOf(html) {
  const meta = html.match(/<p class="briefing-meta">([\s\S]*?)<\/p>/);
  const edition = meta ? stripTags(meta[1]).split('·')[0].trim() : '';
  const match = edition.match(/^Week of (\d{1,2}) ([A-Za-z]+) (\d{4})$/);
  const month = match ? MONTHS.indexOf(match[2].toLowerCase()) : -1;
  if (!match || month < 0) throw new Error(`No "Week of <day> <month> <year>" line found (got "${edition}")`);
  const date = `${match[3]}-${String(month + 1).padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  return { edition, date };
}

export function headlinesOf(html) {
  return [...html.matchAll(/<article class="briefing-story"[^>]*>[\s\S]*?<h2>([\s\S]*?)<\/h2>/g)].map(([, h]) => stripTags(h));
}

function replaceOnce(html, pattern, replacement, what) {
  if (!pattern.test(html)) throw new Error(`Cannot archive: ${what} not found in the page`);
  return html.replace(pattern, replacement);
}

// The edition as published, marked as a past edition, without the sign-up form.
export function archivedPage(html) {
  const { edition, date } = editionOf(html);
  const url = `${ORIGIN}/briefing/${date}/`;
  const title = `The Briefing, ${edition.replace(/^Week/, 'week')} — Ealing Civic Commons`;
  let page = html;
  page = replaceOnce(page, /<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>\n  <link rel="canonical" href="${url}" />`, 'the <title>');
  page = page.replace(/<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${escapeHtml(title)}" />`);
  page = page.replace(/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${url}" />`);
  page = replaceOnce(page, /<form class="briefing-signup"[\s\S]*?<\/form>/,
    '<p class="briefing-archive-note"><strong>Past edition</strong>, kept as it was published. Links and dates are as they were that week. <a href="/briefing.html">Read this week\'s Briefing</a> · <a href="/briefing/editions/">All editions</a></p>',
    'the sign-up form');
  page = page.replace(/\/briefing\.css\?v=[^"]*/, CSS_HREF);
  page = page.replace(/<h1>This week in Ealing<\/h1>/, `<h1>The week in Ealing</h1>`);
  page = page.replace(/Nothing for this town in this week's Briefing\./, 'Nothing for this town in this edition.');
  return { edition, date, page };
}

export function indexPage(editions) {
  const items = editions.map(({ edition, date, headlines }) => `        <li class="briefing-edition">
          <h2><a href="/briefing/${date}/">${escapeHtml(edition)}</a></h2>
          ${headlines.length ? `<ul class="briefing-edition-headlines">${headlines.map(h => `<li>${escapeHtml(h)}</li>`).join('')}</ul>` : ''}
        </li>`).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <script data-appearance-boot>(function(){var d=document.documentElement,m;try{m=localStorage.getItem('civic-commons:appearance')}catch(e){}var dark=m==='dark'||(m!=='light'&&window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches);d.dataset.theme=dark?'dark':'light';d.style.colorScheme=dark?'dark':'light'})()</script>
  <link rel="stylesheet" href="/appearance.css" data-appearance="true" />
  <script src="/appearance.js" defer data-appearance="true"></script>
  <title>Past editions of the Briefing — Ealing Civic Commons</title>
  <link rel="canonical" href="${ORIGIN}/briefing/editions/" />
  <meta name="description" content="Every edition of the Briefing, Ealing Civic Commons' weekly plain-English read on the borough's seven towns." />
  <meta property="og:title" content="Past editions of the Briefing — Ealing Civic Commons" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${ORIGIN}/briefing/editions/" />
  <meta property="og:site_name" content="Ealing Civic Commons" />
  <link rel="stylesheet" href="/styles.css" />
  <link rel="stylesheet" href="${CSS_HREF}" />
</head>
<body>
  <!-- Generated by scripts/briefing/archive-edition.mjs. Do not edit by hand. -->
  <header class="site-header"><div class="wrap header-inner"><div><a class="brand" href="/">Civic Commons</a><div class="strap">Ealing</div></div><nav aria-label="Primary"><a href="/">Latest</a><a href="/briefing.html" aria-current="page">Briefing</a><a href="/explore.html">Explore</a><a href="/documents/">Documents</a><a href="/#about">About</a></nav></div></header>

  <main>
    <section class="briefing-hero"><div class="wrap">
      <p class="eyebrow">The Briefing</p>
      <h1>Past editions</h1>
      <p class="briefing-dek">Every edition of the Briefing, newest first, kept as it was published. <a href="/briefing.html">Read this week's Briefing</a>.</p>
    </div></section>

    <section class="briefing-body"><div class="wrap briefing-column">
      <ol class="briefing-editions" reversed>
${items}
      </ol>
    </div></section>
  </main>

  <footer><div class="wrap footer-inner"><span>Ealing Civic Commons — The Briefing</span><span>Original sources remain canonical.</span></div></footer>
  <script src="/site-shell.js?v=20261205-1"></script>
</body>
</html>
`;
}

// True when target already holds this edition (as opposed to a page copied in
// with last week's folder, which is replaced).
export async function alreadyArchived(target, date) {
  if (!existsSync(target)) return false;
  try { return editionOf(await readFile(target, 'utf8')).date === date; } catch { return false; }
}

export async function rebuildIndex(dir) {
  const editions = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^\d{4}-\d{2}-\d{2}$/.test(entry.name)) continue;
    const file = path.join(dir, entry.name, 'index.html');
    if (!existsSync(file)) continue;
    const html = await readFile(file, 'utf8');
    const found = editionOf(html);
    // A page copied in with another week's folder is not that week's edition.
    if (found.date !== entry.name) { console.warn(`Skipped public/briefing/${entry.name}/index.html: it holds the ${found.edition} edition`); continue; }
    editions.push({ ...found, headlines: headlinesOf(html) });
  }
  editions.sort((a, b) => b.date.localeCompare(a.date));
  await mkdir(path.join(dir, 'editions'), { recursive: true });
  await writeFile(path.join(dir, 'editions', 'index.html'), indexPage(editions));
  return editions;
}

async function main(argv) {
  const force = argv.includes('--force');
  const indexOnly = argv.includes('--index-only');
  const source = argv.find(arg => !arg.startsWith('--')) || path.join(ROOT, 'public/briefing.html');
  const dir = path.join(ROOT, 'public/briefing');
  if (!indexOnly) {
    const { edition, date, page } = archivedPage(await readFile(source, 'utf8'));
    const target = path.join(dir, date, 'index.html');
    if (!force && await alreadyArchived(target, date)) {
      console.log(`${edition} is already archived at public/briefing/${date}/ (left as it is; --force replaces it)`);
    } else {
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, page);
      console.log(`Archived ${edition} at public/briefing/${date}/`);
    }
  }
  const editions = await rebuildIndex(dir);
  console.log(`public/briefing/editions/index.html lists ${editions.length} edition${editions.length === 1 ? '' : 's'}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exit(1); });
}
