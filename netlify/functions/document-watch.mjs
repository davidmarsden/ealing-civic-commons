import { fetchEalingCouncilDocuments, SOURCE_ID } from './ealing-council-documents.mjs';
import { listArchivedItems } from '../lib/civic-items.mjs';
import { fetchOcnCommitteePapers } from '../lib/ocn-meetings.mjs';
import { fileNumber, readDownloadPages } from '../lib/ealing-download-pages.mjs';
import { topicGuess } from './feed.mjs';

const PAPERS_WAIT_MS = 6000;
const dateOf = item => Date.parse(item.publishedAt || item.meetingAt || item.seenAt || '') || 0;
const byDate = (a, b) => dateOf(b) - dateOf(a);

// Usually served from the cache the ingest keeps warm. A slow or failed index must
// not hold up the council's own document feeds.
async function committeePapersInTime() {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Timed out')), PAPERS_WAIT_MS); });
  try { return await Promise.race([fetchOcnCommitteePapers({ topicsFor: title => topicGuess(title, []) }), late]); }
  finally { clearTimeout(timer); }
}

// When the council's document feeds return nothing (they failed with HTTP 500 in
// November 2026), the page shows the documents the Commons archived, marked
// stale with the date each was first archived (the archive does not record later
// sightings, so that is not a "last confirmed" date), rather than an empty list.
export async function buildDocumentWatch({ fetchDocuments = fetchEalingCouncilDocuments, listArchive = listArchivedItems, fetchPapers = async () => [], readDownloads = async () => null } = {}) {
  const [result, papers, downloads] = await Promise.all([
    fetchDocuments(),
    fetchPapers().then(items => ({ items, error: null }), error => ({ items: [], error: String(error?.message || error) })),
    readDownloads().catch(error => { console.error('Download pages result unavailable', error); return null; })
  ]);
  // RSS carries real dates, so its copy of a document wins over the page listing.
  const inFeeds = new Set((result.items || []).map(item => fileNumber(item.url)).filter(Boolean));
  const listed = (downloads?.documents || []).filter(item => !inFeeds.has(fileNumber(item.url)));
  const listedIds = new Set(listed.map(item => item.id));
  const live = [...(result.items || [])].sort(byDate);
  let items = live;
  let archiveFallback = null;
  if (!live.length) {
    try {
      const archived = await listArchive({ sourceId: SOURCE_ID, limit: 100 });
      items = (archived.records || [])
        .filter(record => !listedIds.has(record.item?.id))
        .map(record => ({ ...record.item, stale: true, archivedAt: record.archivedAt || null }))
        .sort(byDate);
      const reason = result.error || 'The council document feeds returned no documents';
      archiveFallback = items.length
        ? { used: true, reason, archivedDocuments: archived.matchedSize ?? items.length, shown: items.length }
        : { used: false, reason: `${reason}; no archived documents to show` };
    } catch (error) {
      console.error('Document Watch archive fallback failed', error);
      archiveFallback = { used: false, reason: 'Archive unavailable' };
    }
  }
  items = [...papers.items, ...listed, ...items].sort(byDate);
  return { generatedAt: new Date().toISOString(), source: result.source, items, archiveFallback, committeePapers: { count: papers.items.length, error: papers.error }, downloadPages: downloads ? { count: listed.length, checkedAt: downloads.checkedAt, pagesRead: downloads.pagesRead ?? 0, pagesTotal: downloads.pagesTotal ?? 0, error: downloads.error || null } : null, diagnostics: result.diagnostics, ok: result.ok || items.length > 0 };
}

export default async () => {
  try {
    const { ok, ...body } = await buildDocumentWatch({ fetchPapers: committeePapersInTime, readDownloads: readDownloadPages });
    return new Response(JSON.stringify(body), {
      status: ok ? 200 : 503,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'public, max-age=300, stale-while-revalidate=900', 'netlify-cdn-cache-control': 'public, durable, s-maxage=300, stale-while-revalidate=900',
        'access-control-allow-origin': '*'
      }
    });
  } catch (error) {
    console.error('Document Watch failed', error);
    return new Response(JSON.stringify({ error: 'Document Watch is temporarily unavailable.' }), {
      status: 503,
      headers: { 'content-type': 'application/json; charset=utf-8' }
    });
  }
};
