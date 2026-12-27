import { store } from './feed-snapshot.mjs';
import { discoverDocumentFeedsFromHtml, inferTowns, SOURCE_ID } from '../functions/ealing-council-documents.mjs';

// New council documents found on the council's own download pages. The RSS feeds
// Document Watch was built on stopped working in October 2026; the pages carry the
// same documents, with the same file numbers, but no dates. So a document is dated
// by when the Commons first saw it, and only if its page had been read before.
//
// refreshDownloadPages runs in the background ingest and reads every category page
// twice a day. readDownloadPages only reads the stored result.
const INDEX_URL = 'https://www.ealing.gov.uk/downloads';
const STATE_KEY = 'document-watch/download-pages';
const CHECK_EVERY_MS = 12 * 60 * 60 * 1000;
const RETRY_AFTER_MS = 60 * 60 * 1000;
const PAGE_TIMEOUT_MS = 15000;
const TIME_LIMIT_MS = 2 * 60 * 1000;
const CONCURRENCY = 3;
const MAX_DOCUMENTS = 300;
// The newest document RSS delivered before it failed. File numbers only go up.
export const LAST_RSS_FILE = 21628;
export const LAST_RSS_DATE = '2026-10-13T07:50:20.000Z';

// Kept from before the ingest wraps fetch: a refusal here must not be retried
// through the paid fetcher, 112 pages at a time.
const directFetch = globalThis.fetch;

const defaultStore = () => { try { return store(); } catch { return null; } };
const text = value => String(value || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&pound;/gi, '£').replace(/&#0?39;|&rsquo;/gi, '’').replace(/&quot;/gi, '"').replace(/&ndash;/gi, '–').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim();
export const fileNumber = url => Number(String(url || '').match(/\/downloads\/file\/(\d+)(?:\/|$)/)?.[1]) || null;

async function fetchPage(url) {
  const response = await directFetch(url, {
    signal: AbortSignal.timeout(PAGE_TIMEOUT_MS), redirect: 'follow',
    headers: { accept: 'text/html', 'accept-language': 'en-GB,en;q=0.9', 'user-agent': 'Southall-Ealing-Civic-Commons/0.1 (+public-interest prototype)' }
  });
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { refused: [403, 429].includes(response.status) });
  return response.text();
}

export function parseDownloadPage(html) {
  const documents = [];
  let group = '';
  for (const match of String(html).matchAll(/<a\b[^>]*href="[^"]*\/downloads\/download\/\d+\/[^"]*"[^>]*>([\s\S]*?)<\/a>|<a\b[^>]*href="[^"]*\/download\/downloads\/id\/(\d+)\/([^"/?#]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    if (!match[2]) { group = text(match[1]); continue; }
    const slug = match[3].replace(/\.[a-z0-9]{2,5}$/i, '');
    documents.push({ file: Number(match[2]), group, name: text(match[4]), url: `https://www.ealing.gov.uk/downloads/file/${match[2]}/${slug}` });
  }
  return documents;
}

// "November 2026" or "EIA" means nothing without the heading it is listed under.
export function documentTitle({ group, name }) {
  const plain = value => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!name) return group || 'Untitled council document';
  if (!group || plain(name).includes(plain(group).replace(/s$/, ''))) return name;
  if (plain(group).endsWith(` ${plain(name)}`)) return group;
  const words = name.split(' ').length;
  if (words > 2 && plain(group).includes(plain(name))) return name;
  return words <= 4 ? `${group} — ${name}` : name;
}

const linkedCategories = html => {
  const paths = new Map([...String(html).matchAll(/href="[^"]*\/downloads\/(20\d{4})\/([\w-]+)"/g)].map(match => [match[1], match[2]]));
  return discoverDocumentFeedsFromHtml(html).filter(category => paths.has(category.categoryId))
    .map(({ categoryId, label, topics }) => ({ categoryId, label, topics, url: `${INDEX_URL}/${categoryId}/${paths.get(categoryId)}` }));
};

async function readPages({ fetch: get, started, clock }) {
  const known = new Map(linkedCategories(await get(INDEX_URL)).map(category => [category.categoryId, category]));
  if (!known.size) throw new Error('No document categories found');
  const queue = [...known.values()];
  const pages = [];
  let failed = 0;
  let stopped = null;
  const worker = async () => {
    while (queue.length && !stopped) {
      if (clock() - started > TIME_LIMIT_MS) { stopped = 'time limit reached'; return; }
      const category = queue.shift();
      try {
        const html = await get(category.url);
        pages.push({ category, documents: parseDownloadPage(html) });
        for (const found of linkedCategories(html)) if (!known.has(found.categoryId)) { known.set(found.categoryId, found); queue.push(found); }
      } catch (error) {
        failed += 1;
        if (error?.refused) stopped = `council site refused the request (${error.message})`;
      }
    }
  };
  // Pages can link to further categories, so start again while any are waiting.
  while (queue.length && !stopped) await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return { pages, total: known.size, failed: failed + queue.length, stopped };
}

function documentItem(document, category, { seenAt, dated }) {
  const title = documentTitle(document);
  // “Ealing” in these titles is nearly always the council or borough, not the town.
  const towns = inferTowns(`${document.group} ${document.name}`).filter(town => town !== 'Ealing');
  return {
    id: `${SOURCE_ID}:${document.url}`, sourceId: SOURCE_ID, source: 'Ealing Council — Document Watch', sourceClass: 'Official record', sourceHomepage: 'https://www.ealing.gov.uk/',
    title, rawSourceTitle: document.name, url: document.url, canonicalUrl: document.url,
    summary: `Official Ealing Council document listed under “${category.label}”. The council’s download pages do not say when it was published.`,
    publishedAt: null, seenAt, ...(dated ? { firstSeenAt: seenAt } : { addedAfter: LAST_RSS_DATE }),
    towns, boroughWide: towns.length === 0, topics: category.topics, officialCategories: [category.label], documentCategory: category.label,
    topicProvenance: 'Ealing Council download pages', documentFeedCategoryId: category.categoryId
  };
}

export async function refreshDownloadPages({ blobs = defaultStore(), clock = Date.now, fetch: get = fetchPage } = {}) {
  const now = clock();
  const previous = blobs ? await blobs.get(STATE_KEY, { type: 'json' }) : null;
  if (previous && now < Date.parse(previous.nextCheckAt)) return previous;
  const seenAt = new Date(now).toISOString();
  const save = async state => { if (blobs) await blobs.setJSON(STATE_KEY, state); return state; };
  const retryAt = new Date(now + RETRY_AFTER_MS).toISOString();

  let read;
  try {
    read = await readPages({ fetch: get, started: now, clock });
    if (!read.pages.length) throw new Error(read.stopped || 'No download pages could be read');
  } catch (error) {
    return save({ readBefore: [], documents: [], checkedAt: null, ...previous, nextCheckAt: retryAt, error: String(error?.message || error) });
  }

  const readBefore = new Set(previous?.readBefore || []);
  const kept = new Map((previous?.documents || []).map(item => [fileNumber(item.url), item]));
  const readNow = new Set(read.pages.map(page => page.category.categoryId));
  // A file listed under several categories is filed under the smallest, which is
  // usually the most specific.
  const listed = new Map();
  for (const { category, documents } of [...read.pages].sort((a, b) => a.documents.length - b.documents.length || a.category.categoryId.localeCompare(b.category.categoryId))) {
    for (const document of documents) {
      if (document.file <= LAST_RSS_FILE) continue;
      const entry = listed.get(document.file) || { document, category, categories: [] };
      entry.categories.push(category.categoryId);
      listed.set(document.file, entry);
    }
  }
  const documents = new Map();
  for (const [file, { document, category, categories }] of listed) {
    documents.set(file, kept.get(file) || documentItem(document, category, { seenAt, dated: categories.some(id => readBefore.has(id)) }));
  }
  // Keep a document whose page could not be read this time; drop one the council
  // has taken off a page that was read.
  for (const [file, item] of kept) if (!documents.has(file) && !readNow.has(item.documentFeedCategoryId)) documents.set(file, item);

  return save({
    checkedAt: seenAt, nextCheckAt: read.failed ? retryAt : new Date(now + CHECK_EVERY_MS).toISOString(),
    error: read.failed ? `${read.failed} of ${read.total} pages not read${read.stopped ? `: ${read.stopped}` : ''}` : null,
    pagesRead: read.pages.length, pagesTotal: read.total,
    readBefore: [...new Set([...readBefore, ...readNow])],
    documents: [...documents].sort((a, b) => b[0] - a[0]).slice(0, MAX_DOCUMENTS).map(([, item]) => item)
  });
}

export async function readDownloadPages({ blobs = defaultStore() } = {}) {
  return blobs ? blobs.get(STATE_KEY, { type: 'json' }) : null;
}
