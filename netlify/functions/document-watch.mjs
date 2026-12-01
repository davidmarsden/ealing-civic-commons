import { fetchEalingCouncilDocuments } from './ealing-council-documents.mjs';
import { listArchivedItems } from '../lib/civic-items.mjs';

const SOURCE_ID = 'ealing-council-documents';
const byDate = (a, b) => (b.publishedAt ? Date.parse(b.publishedAt) : 0) - (a.publishedAt ? Date.parse(a.publishedAt) : 0);

// When the council's document feeds return nothing (they failed with HTTP 500 in
// November 2026), the page shows the documents the Commons archived, marked
// stale with the date each was first archived (the archive does not record later
// sightings, so that is not a "last confirmed" date), rather than an empty list.
export async function buildDocumentWatch({ fetchDocuments = fetchEalingCouncilDocuments, listArchive = listArchivedItems } = {}) {
  const result = await fetchDocuments();
  const live = [...(result.items || [])].sort(byDate);
  let items = live;
  let archiveFallback = null;
  if (!live.length) {
    try {
      const archived = await listArchive({ sourceId: SOURCE_ID, limit: 100 });
      items = (archived.records || [])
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
  return { generatedAt: new Date().toISOString(), source: result.source, items, archiveFallback, diagnostics: result.diagnostics, ok: result.ok || items.length > 0 };
}

export default async () => {
  try {
    const { ok, ...body } = await buildDocumentWatch();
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
