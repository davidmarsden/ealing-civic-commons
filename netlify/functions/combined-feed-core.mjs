import localFeedHandler from './feed.mjs';
import { fetchGlaFeed } from './gla-feed.mjs';
import { fetchCommunityPageFeed } from './community-page-feed.mjs';
import { fetchLivingPageFeed } from './living-page-feed.mjs';
import { fetchRichSourceFeed } from './rich-source-feed.mjs';
import { fetchStopTowersFeed } from './stop-towers-feed.mjs';
import { fetchVictoriaHallChronology } from './victoria-hall-chronology.mjs';
import { fetchSouthallExtraSources } from './southall-extra-sources.mjs';
import { fetchBoroughTownSources } from './borough-town-sources.mjs';
import { fetchMetEalingFeed } from './met-ealing-feed.mjs';
import { fetchEalingCitizensFeed } from './ealing-citizens-feed.mjs';
import { fetchEalingNewsFeed } from './ealing-news-feed.mjs';
import { fetchEalingCultureFeed } from './ealing-culture-feed.mjs';
import { fetchFilteredVideoFeed } from './filtered-video-feed.mjs';
import { fetchFaithCommunityFeed } from './faith-community-feed.mjs';
import { fetchLocalPoliticalEnvironmentFeed } from './local-political-environment-feed.mjs';
import { fetchModernGovWhatsNew } from './moderngov-whatsnew.mjs';
import { fetchEalingPetitions } from './ealing-petitions.mjs';
import { listPublishedContributions } from '../lib/public-contributions.mjs';
import { getArchivedItem, stableItemKey } from '../lib/civic-items.mjs';

const LIVE_LIMIT = 220;
const COVERAGE_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

function canonical(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    url.hash = '';
    url.hostname = url.hostname.toLowerCase();
    if (url.pathname !== '/') url.pathname = url.pathname.replace(/\/+$/, '');
    return url.toString();
  } catch {
    return String(value).trim();
  }
}

function itemKey(item) {
  return canonical(item?.canonicalUrl) || item?.dedupeKey || item?.id || null;
}

function publishedTime(item) {
  const value = Date.parse(item?.publishedAt || '');
  return Number.isFinite(value) ? value : 0;
}

function dedupe(items = []) {
  const seen = new Set();
  return items.filter(item => {
    const key = itemKey(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function coveragePreservingSlice(items = [], limit = LIVE_LIMIT) {
  const sorted = [...items].sort((a, b) => publishedTime(b) - publishedTime(a));
  const cutoff = Date.now() - COVERAGE_WINDOW_MS;
  const reservedBySource = new Map();

  for (const item of sorted) {
    if (!item?.sourceId || item.sourceClass === 'Official record') continue;
    if (publishedTime(item) < cutoff) continue;
    if (!reservedBySource.has(item.sourceId)) reservedBySource.set(item.sourceId, item);
  }

  const selected = new Map();
  for (const item of reservedBySource.values()) {
    const key = itemKey(item);
    if (key) selected.set(key, item);
  }

  for (const item of sorted) {
    if (selected.size >= limit) break;
    const key = itemKey(item);
    if (key && !selected.has(key)) selected.set(key, item);
  }

  return [...selected.values()]
    .sort((a, b) => publishedTime(b) - publishedTime(a))
    .slice(0, limit);
}

function alphabetiseHealth(entries = []) {
  return [...entries].sort((a, b) => String(a?.name || '').localeCompare(String(b?.name || ''), 'en-GB', { sensitivity: 'base' }));
}

async function reviewedContextActivity() {
  try {
    const published = await listPublishedContributions({ limit: 24 });
    const recent = published.slice(-12);
    const activities = await Promise.all(recent.map(async contribution => {
      const key = stableItemKey(contribution.itemId);
      const archived = await getArchivedItem(key).catch(() => null);
      if (!archived?.item) return null;
      const parent = archived.item;
      return {
        id: parent.id,
        sourceId: 'civic-commons-context',
        source: 'Civic Commons',
        sourceClass: 'Reviewed civic context',
        sourceHomepage: '/',
        title: `New local context — ${parent.title}`,
        url: parent.url || `/items/${key}`,
        canonicalUrl: parent.canonicalUrl || parent.url || null,
        summary: contribution.body,
        publishedAt: contribution.publishedAt || contribution.submittedAt || null,
        originalPublishedAt: parent.publishedAt || null,
        originalSource: parent.source || null,
        towns: Array.isArray(parent.towns) ? parent.towns : [],
        topics: Array.isArray(parent.topics) ? parent.topics : [],
        derived: true,
        derivedFrom: 'Human-reviewed contribution to an archived Civic Commons item',
        activityType: 'new-context',
        parentItemKey: key,
        parentItemId: parent.id,
        contributionId: contribution.id
      };
    }));
    return activities.filter(Boolean);
  } catch (error) {
    console.error('Reviewed civic context activity unavailable', error);
    return [];
  }
}

// Every upstream fetcher, in one table: its result key, how to fetch it, and the
// placeholder used when the whole fetcher fails. Health entries record how long
// each fetcher took, and `fetcherFailed` marks a failure of the fetcher itself.
export const SOURCES = [
  { key: 'modernGov', fetch: () => fetchModernGovWhatsNew(), fallback: error => ({ items: [], health: [{ id: 'modern-gov', name: 'Ealing Council — ModernGov', homepage: 'https://ealing.moderngov.co.uk/', ok: false, status: 'upstream', error: String(error?.message || error), itemCount: 0 }] }) },
  { key: 'petitions', fetch: () => fetchEalingPetitions(), fallback: error => ({ items: [], health: [{ id: 'ealing-council-petitions', name: 'Ealing Council — Petitions', homepage: 'https://ealing.moderngov.co.uk/mgEPetitionListDisplay.aspx?bcr=1', ok: false, status: 'upstream', error: String(error?.message || error), itemCount: 0 }] }) },
  { key: 'gla', fetch: () => fetchGlaFeed(), fallback: error => ({ generatedAt: new Date().toISOString(), items: [], health: [{ id: 'gla-filtered', name: 'London City Hall / Assembly', ok: false, status: 'error', error: String(error?.message || error), itemCount: 0 }] }) },
  { key: 'community', fetch: () => fetchCommunityPageFeed(), fallback: error => ({ generatedAt: new Date().toISOString(), items: [], health: [{ id: 'community-page-watch', name: 'Community page watch', ok: false, status: 'error', error: String(error?.message || error), itemCount: 0 }] }) },
  { key: 'living', fetch: () => fetchLivingPageFeed(), fallback: error => ({ generatedAt: new Date().toISOString(), items: [], health: [{ id: 'living-page-watch', name: 'Living publication pages', ok: false, status: 'error', error: String(error?.message || error), itemCount: 0 }] }) },
  { key: 'rich', fetch: () => fetchRichSourceFeed(), fallback: error => ({ generatedAt: new Date().toISOString(), items: [], archiveItems: [], health: [{ id: 'rich-source-watch', name: 'Rich civic source sites', ok: false, status: 'error', error: String(error?.message || error), itemCount: 0 }] }) },
  { key: 'stopTowers', fetch: () => fetchStopTowersFeed(), fallback: error => ({ generatedAt: new Date().toISOString(), items: [], archiveItems: [], health: [{ id: 'stop-the-towers-news', name: 'Stop The Towers — Campaign News', homepage: 'https://stopthetowers.info/', ok: false, status: 'error', error: String(error?.message || error), itemCount: 0 }] }) },
  { key: 'victoriaHall', fetch: () => fetchVictoriaHallChronology(), fallback: error => ({ generatedAt: new Date().toISOString(), items: [], archiveItems: [], health: [{ id: 'friends-victoria-hall-chronology', name: 'Friends of the Victoria Hall — Chronology', homepage: 'https://savethevictoriahall.weebly.com/', ok: false, status: 'error', error: String(error?.message || error), itemCount: 0 }] }) },
  { key: 'southallExtras', fetch: () => fetchSouthallExtraSources(), fallback: error => ({ generatedAt: new Date().toISOString(), items: [], archiveItems: [], health: [{ id: 'southall-extra-sources', name: 'Additional Southall sources', ok: false, status: 'error', error: String(error?.message || error), itemCount: 0 }] }) },
  { key: 'boroughTown', fetch: () => fetchBoroughTownSources(), fallback: error => ({ generatedAt: new Date().toISOString(), items: [], archiveItems: [], health: [{ id: 'borough-town-sources', name: 'Additional borough town sources', ok: false, status: 'error', error: String(error?.message || error), itemCount: 0 }] }) },
  { key: 'met', fetch: () => fetchMetEalingFeed(), fallback: error => ({ generatedAt: new Date().toISOString(), items: [], health: [{ id: 'met-ealing', name: 'Metropolitan Police — Ealing', ok: false, status: 'error', error: String(error?.message || error), itemCount: 0 }] }) },
  { key: 'citizens', fetch: () => fetchEalingCitizensFeed(), fallback: error => ({ generatedAt: new Date().toISOString(), items: [], health: [{ id: 'ealing-citizens', name: 'Ealing Citizens / Citizens UK', ok: false, status: 'error', error: String(error?.message || error), itemCount: 0 }] }) },
  { key: 'ealingNews', fetch: () => fetchEalingNewsFeed(), fallback: error => ({ generatedAt: new Date().toISOString(), items: [], archiveItems: [], health: [{ id: 'ealing-news', name: 'EALING.NEWS', homepage: 'https://www.ealing.news/', ok: false, status: 'error', error: String(error?.message || error), itemCount: 0 }] }) },
  { key: 'ealingCulture', fetch: () => fetchEalingCultureFeed(), fallback: error => ({ generatedAt: new Date().toISOString(), items: [], archiveItems: [], references: { venues: [], creatives: [] }, health: [{ id: 'ealing-culture', name: 'Ealing Culture — Ealing Council', homepage: 'https://ealingculture.org/', ok: false, status: 'upstream', error: String(error?.message || error), itemCount: 0 }] }) },
  { key: 'videos', fetch: () => fetchFilteredVideoFeed(), fallback: error => ({ generatedAt: new Date().toISOString(), items: [], health: [{ id: 'filtered-video', name: 'Filtered civic video sources', ok: false, status: 'error', error: String(error?.message || error), itemCount: 0 }] }) },
  { key: 'faith', fetch: () => fetchFaithCommunityFeed(), fallback: error => ({ generatedAt: new Date().toISOString(), items: [], health: [{ id: 'faith-community', name: 'Faith and community sources', ok: false, status: 'error', error: String(error?.message || error), itemCount: 0 }] }) },
  { key: 'localPoliticalEnvironment', fetch: () => fetchLocalPoliticalEnvironmentFeed(), fallback: error => ({ generatedAt: new Date().toISOString(), items: [], health: [{ id: 'local-political-environment', name: 'Local political and environmental sources', ok: false, status: 'error', error: String(error?.message || error), itemCount: 0 }] }) }
];

// Health entries and item sourceIds do not always share an ID (the Met adapter
// reports one `met-ealing` entry for `met-ealing-news` and per-ward items), so each
// entry records which item sourceIds it covers and which fetcher group it belongs
// to. Source states use this to keep and restore the right last-good items.
export function linkHealthToItems(value, group, extra = {}) {
  const ids = [...new Set((value?.items || []).map(item => item?.sourceId).filter(Boolean))];
  const health = value?.health || [];
  return health.map(entry => {
    const own = health.length === 1 ? ids : ids.filter(id => id === entry.id || id.startsWith(`${entry.id}-`) || id.startsWith(`${entry.id}:`));
    return { ...entry, ...extra, group, itemSourceIds: own.length ? own : [entry.id] };
  });
}

async function runSource(source) {
  const started = Date.now();
  let value, fetcherFailed = false;
  try { value = await source.fetch(); }
  catch (error) { value = source.fallback(error); fetcherFailed = true; }
  const durationMs = Date.now() - started;
  return [source.key, { ...value, health: linkHealthToItems(value, source.key, { durationMs, ...(fetcherFailed ? { fetcherFailed: true } : {}) }) }];
}

async function fetchLocalFeeds(request) {
  const started = Date.now();
  try {
    const response = await localFeedHandler(request);
    const data = response?.ok ? await response.json() : { items: [], health: [], enrichment: {} };
    return { ...data, health: linkHealthToItems(data, 'local', { durationMs: Date.now() - started }) };
  } catch (error) {
    return { items: [], enrichment: {}, health: [{ id: 'local-feeds', name: 'Local RSS feeds', ok: false, status: 'error', error: String(error?.message || error), itemCount: 0, durationMs: Date.now() - started, fetcherFailed: true, group: 'local', itemSourceIds: ['local-feeds'] }] };
  }
}

export default async request => {
  const [localRaw, sourceResults, contextActivity] = await Promise.all([
    fetchLocalFeeds(request),
    Promise.all(SOURCES.map(runSource)),
    reviewedContextActivity()
  ]);
  const { modernGov, petitions, gla, community, living, rich, stopTowers, victoriaHall, southallExtras, boroughTown, met, citizens, ealingNews, ealingCulture, videos, faith, localPoliticalEnvironment } = Object.fromEntries(sourceResults);

  const local = {
    ...localRaw,
    items: (localRaw.items || []).filter(item => item.sourceId !== 'modern-gov' && item.sourceId !== 'ealing-council-petitions'),
    health: (localRaw.health || []).filter(entry => entry.id !== 'modern-gov' && entry.id !== 'ealing-council-petitions')
  };
  const combined = dedupe([...(contextActivity || []), ...(modernGov.items || []), ...(petitions.items || []), ...(local.items || []), ...(rich.items || []), ...(stopTowers.items || []), ...(victoriaHall.items || []), ...(southallExtras.items || []), ...(boroughTown.items || []), ...(gla.items || []), ...(community.items || []), ...(living.items || []), ...(met.items || []), ...(citizens.items || []), ...(ealingNews.items || []), ...(ealingCulture.items || []), ...(videos.items || []), ...(faith.items || []), ...(localPoliticalEnvironment.items || [])]);
  const items = coveragePreservingSlice(combined);
  const health = alphabetiseHealth([...(modernGov.health || []), ...(petitions.health || []), ...(local.health || []), ...(rich.health || []), ...(stopTowers.health || []), ...(victoriaHall.health || []), ...(southallExtras.health || []), ...(boroughTown.health || []), ...(gla.health || []), ...(community.health || []), ...(living.health || []), ...(met.health || []), ...(citizens.health || []), ...(ealingNews.health || []), ...(ealingCulture.health || []), ...(videos.health || []), ...(faith.health || []), ...(localPoliticalEnvironment.health || [])]);

  return new Response(JSON.stringify({
    generatedAt: new Date().toISOString(),
    items,
    health,
    references: {
      ealingCulture: ealingCulture.references || { venues: [], creatives: [] }
    },
    enrichment: {
      ...(local.enrichment || {}),
      modernGovPublishing: { included: modernGov.items?.length || 0, method: 'Official Ealing ModernGov RSS publication events are fetched through the Civic Commons static-egress relay on the DigitalOcean server, with the existing public RSS-reader bridge and official What’s New page retained as resilience fallbacks. Original ModernGov publisher links are retained and event GUIDs/dedupe keys preserve separate agenda, minutes and decision publications even when they share a destination.' },
      ealingCouncilPetitions: { included: petitions.items?.length || 0, method: 'Official Ealing Council petition entries are fetched from the dedicated ModernGov petitions RSS feed through the Civic Commons static-egress relay and surfaced as a distinct official source.' },
      reviewedCivicContext: { included: contextActivity.length, method: 'Human-approved contributions resurface their stable archived civic item as new Commons activity without changing the original publisher or publication date.' },
      liveSourceCoverage: { method: 'Chronological live feed capped at 220 items while reserving the newest item from each non-official source published in the last 90 days, preventing high-volume official feeds from crowding quieter civic sources out entirely.' },
      richSourceSites: { included: rich.items?.length || 0, archiveCandidates: rich.archiveItems?.length || 0, method: 'Dated first-party archive/listing surfaces from evidence-rich civic sites are extracted separately from the live-feed cutoff so their older material can become durable civic memory.' },
      campaignSources: { included: (stopTowers.items?.length || 0) + (victoriaHall.items?.length || 0), archiveCandidates: (stopTowers.archiveItems?.length || 0) + (victoriaHall.archiveItems?.length || 0), method: 'First-party campaign news and dated civic chronologies are parsed with source-specific adapters; chronology entries keep stable event identities even when several events share one source page.' },
      southallAdditionalSources: { included: southallExtras.items?.length || 0, archiveCandidates: southallExtras.archiveItems?.length || 0, method: 'Open first-party RSS feeds and public-page fallbacks are normalised as distinct publishers. Publisher claims remain attributable to their source and do not become Commons assertions.' },
      boroughTownSources: { included: boroughTown.items?.length || 0, archiveCandidates: boroughTown.archiveItems?.length || 0, method: 'Greenford and wildlife publishers use first-party RSS; Around Ealing uses its publisher-assigned town categories as authoritative place metadata; Visions for Northolt was retired on 14 Dec 2026 (site disabled since 23 Nov), and its previously archived entries are kept for civic memory.' },
      cityHallEalingFilter: { included: gla.items?.length || 0, method: 'Exact locality, constituency and locally significant institution terms in City Hall RSS titles/descriptions.' },
      communityPageWatch: { included: community.items?.length || 0, method: 'Source-specific structured public-page extraction. A watched page returns no items rather than guessing when its expected dated-card structure is not found.' },
      livingPublicationWatch: { included: living.items?.length || 0, method: 'Content-hashed snapshots of configured living publication sections. No publication date is invented when the publisher does not expose one.' },
      metropolitanPoliceEaling: { included: met.items?.length || 0, method: 'Official Met newsroom items filtered for explicit Ealing-area terms plus content-hashed current priorities for Southall/Norwood Green Safer Neighbourhood teams.' },
      ealingCitizens: { included: citizens.items?.length || 0, method: 'Citizens UK West London news archive filtered for explicit Ealing-area relevance.' },
      ealingNews: { included: ealingNews.items?.length || 0, archiveCandidates: ealingNews.archiveItems?.length || 0, method: 'EALING.NEWS main RSS is filtered conservatively for council, democracy, housing, planning, environment, public services, transport, education, health, policing and other explicit civic-interest signals. Routine sport, food/drink, reviews, event listings and commercial promotion are excluded; publisher opinion is retained with an explicit Opinion content label.' },
      ealingCulture: { included: ealingCulture.items?.length || 0, venues: ealingCulture.references?.venues?.length || 0, creatives: ealingCulture.references?.creatives?.length || 0, method: 'Official Ealing Culture WordPress REST collections. News and events are surfaced as attributed official-source items; venue and creative-directory entries remain reference-only and preserve all source locations. Creative listings are never auto-promoted into civic person profiles.' },
      filteredCivicVideo: { included: videos.items?.length || 0, method: 'Official YouTube Atom feeds filtered to retain explicit local/civic material and suppress routine high-frequency worship/video output.' },
      faithCommunity: { included: faith.items?.length || 0, method: 'First-party faith/community and education pages monitored only for civic, interfaith, outreach or explicitly local public-interest material.' },
      localPoliticalEnvironment: { included: localPoliticalEnvironment.items?.length || 0, method: 'First-party LAGER Can blog and local party publication pages. All four political parties use the same source class and extraction rules; political claims remain attributable to the publishing party. LAGER Can is read from its blog rather than the compromised/spam-injected homepage body.' }
    }
  }), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=300, stale-while-revalidate=900', 'netlify-cdn-cache-control': 'public, durable, s-maxage=300, stale-while-revalidate=900',
      'access-control-allow-origin': '*'
    }
  });
};