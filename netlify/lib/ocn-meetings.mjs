import { cachedSourceFetch, defaultSourceCacheStore } from './source-cache.mjs';

// Open Council Network as an index only. Its headlines and summaries are written
// by AI and have contained errors about Ealing (and its own policy says to check
// the source), so none of that text enters the Commons. We take the meeting title
// and date, and links to the council's own page and papers on ModernGov.
export const OCN_LABEL = 'AI-generated index: check the council papers.';
const COUNCIL_HOST = 'ealing.moderngov.co.uk';
const MAX_MEETINGS = 8;
const MAX_UPCOMING = 10;
const LIST_MAX_AGE_MS = 3 * 60 * 60 * 1000;
const MEETING_MAX_AGE_MS = 24 * 60 * 60 * 1000;
// Papers for a coming meeting are published in stages, so look more often.
const UPCOMING_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const decode = value => String(value ?? '').replace(/&nbsp;/g, ' ').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const text = html => decode(String(html ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

// "Cabinet - Wednesday, 2 December 2026 7.00 pm". Noon UTC, so the calendar date
// reads the same in UK winter and summer time.
export function meetingDate(title) {
  const match = /\b(\d{1,2})\s+([a-z]+)\s+(20\d{2})\b/i.exec(String(title || ''));
  const month = match ? MONTHS.indexOf(match[2].toLowerCase()) : -1;
  if (month < 0) return null;
  const date = new Date(Date.UTC(Number(match[3]), month, Number(match[1]), 12));
  return date.getUTCDate() === Number(match[1]) ? date.toISOString() : null;
}

function councilUrl(value) {
  try {
    const url = new URL(decode(value));
    return url.protocol === 'https:' && url.hostname === COUNCIL_HOST ? url.toString() : null;
  } catch { return null; }
}

// Meetings from the "Recent" or "Upcoming meetings" tab; cancelled and postponed
// ones are left out because they have nothing to link to.
export function parseMeetingList(html, now = Date.now(), tab = 'recent') {
  const start = html.search(new RegExp(`id="meetings_tabs_council_\\d+-${tab}"`));
  if (start < 0) return [];
  const rest = html.slice(start);
  const end = tab === 'recent' ? rest.search(/id="meetings_tabs_council_\d+-upcoming"/) : -1;
  const meetings = [];
  for (const block of (end < 0 ? rest : rest.slice(0, end)).split(/(?=<a\b[^>]*\btimeline-button\b)/).slice(1)) {
    const link = /href="\/meetings\/(\d+)"[^>]*>([\s\S]*?)<\/a>\s*<p\b[^>]*>([\s\S]*?)<\/p>/.exec(block);
    if (!link || /\b(cancelled|postponed)\b/i.test(text(link[2]))) continue;
    const title = text(link[3]);
    const publishedAt = meetingDate(title);
    if (!publishedAt || (tab === 'recent') !== (Date.parse(publishedAt) <= now)) continue;
    meetings.push({ id: link[1], title, publishedAt, ocnUrl: `https://opencouncil.network/meetings/${link[1]}` });
  }
  return meetings.slice(0, tab === 'recent' ? MAX_MEETINGS : MAX_UPCOMING);
}

// The council's meeting page, and its agenda, reports pack and minutes if published.
export function parseMeetingPage(html) {
  const councilPage = councilUrl(/<a\b[^>]*href="([^"]+)"[^>]*>\s*View on council website/i.exec(html)?.[1]);
  const urls = [...html.matchAll(/data-pdf-viewer-original-url-value="([^"]+)"/g)].map(match => councilUrl(match[1])).filter(Boolean);
  const papers = [['Agenda', /\/Agenda%20frontsheet/i], ['Reports pack', /\/Public%20reports%20pack/i], ['Minutes', /\/Printed%20minutes/i]]
    .map(([title, pattern]) => ({ title, url: urls.find(url => pattern.test(url)) }))
    .filter(paper => paper.url);
  // Individually named reports ("s" documents), as opposed to the packs above.
  const documents = [...html.matchAll(/js-pdf-modal-trigger[^>]*data-target="pdf-viewer-modal-\d+"[^>]*>([^<]*)<\/a>(?:(?!js-pdf-modal-trigger)[\s\S])*?data-pdf-viewer-original-url-value="([^"]+)"/g)]
    .map(match => ({ title: text(match[1]).replace(/(\.(pdf|docx?|xlsx?))+$/i, ''), url: councilUrl(match[2]) }))
    .filter(document => document.title && document.url && /\/documents\/s\d+\//.test(document.url));
  return { councilPage, papers, documents };
}

async function fetchPage(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(12000),
    headers: { accept: 'text/html', 'accept-language': 'en-GB,en;q=0.9', 'user-agent': 'Southall-Ealing-Civic-Commons/0.1 (+public-interest prototype)' }
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

async function meetingLists({ url, blobs, now }) {
  const { value } = await cachedSourceFetch({
    blobs, key: 'ocn/meeting-lists', now, successMaxAgeMs: LIST_MAX_AGE_MS,
    fetch: async () => {
      const html = await fetchPage(url);
      const recent = parseMeetingList(html, now);
      if (!recent.length) throw new Error('No recent Ealing meetings found');
      return { recent, upcoming: parseMeetingList(html, now, 'upcoming') };
    }
  });
  return value;
}

async function meetingPage(meeting, { blobs, now }) {
  const { value } = await cachedSourceFetch({
    blobs, key: `ocn/meeting-page/${meeting.id}`, now,
    successMaxAgeMs: Date.parse(meeting.publishedAt) > now ? UPCOMING_MAX_AGE_MS : MEETING_MAX_AGE_MS,
    fetch: async () => {
      const parsed = parseMeetingPage(await fetchPage(meeting.ocnUrl));
      if (!parsed.councilPage) throw new Error('No council page link');
      return parsed;
    }
  });
  return value;
}

export async function fetchOcnMeetings(source, { blobs = defaultSourceCacheStore(), now = Date.now(), topicsFor = () => source.defaultTopics } = {}) {
  const { recent: meetings } = await meetingLists({ url: source.url, blobs, now });
  // A meeting whose council page is unknown is left out, not shown without its
  // source: the archive keeps the first copy of an item it is given.
  const settled = await Promise.allSettled(meetings.map(async meeting => {
    const page = await meetingPage(meeting, { blobs, now });
    return {
      id: `${source.id}:${meeting.ocnUrl}`,
      sourceId: source.id,
      source: source.name,
      sourceClass: source.sourceClass,
      sourceHomepage: source.homepage,
      mediaType: null,
      title: meeting.title,
      url: page.councilPage,
      canonicalUrl: meeting.ocnUrl,
      summary: OCN_LABEL,
      papers: page.papers,
      publishedAt: meeting.publishedAt,
      towns: source.towns,
      boroughWide: true,
      topics: topicsFor(meeting.title),
      derived: true,
      derivedFrom: 'Meeting title, date and council links from Open Council Network’s Ealing page; its AI summaries are not used',
      aiGenerated: true
    };
  }));
  const items = settled.filter(result => result.status === 'fulfilled').map(result => result.value);
  if (!items.length) throw new Error('No council links found for recent Ealing meetings');
  return items;
}

// Document Watch's "Committee papers" collection: the council's own papers for
// recent and coming meetings, found through OCN's index. The date is the meeting's;
// OCN does not say when each paper was published.
export const COMMITTEE_PAPERS = 'Committee papers';
const OCN_EALING = 'https://opencouncil.network/councils/ealing';
// Hearings about individual cases (mostly licensing) file residents' letters and
// e-mails under their names, so for those only the council's packs are listed.
const CASE_HEARING = /licensing|sub-committee|appeal/i;
const PERSONAL_PAPER = /\b(e-?mails?|objections?|representations?|witness)\b/i;
const ROUTINE_PAPER = /^minutes (of (the )?previous meeting|public pack|\d{6,8}\b)|\bdraft minutes\b|procedure guidance note/i;

export function committeePapers(meeting, page, topicsFor = () => []) {
  const committee = meeting.title.replace(/\s+-\s+[a-z]+day,.*$/i, '');
  const named = CASE_HEARING.test(committee) ? [] : (page.documents || []).filter(paper => !PERSONAL_PAPER.test(paper.title) && !ROUTINE_PAPER.test(paper.title));
  return [...page.papers, ...named].map(paper => ({
    id: `committee-papers:${paper.url}`,
    title: `${paper.title} — ${committee}`,
    url: paper.url,
    documentCategory: COMMITTEE_PAPERS,
    publishedAt: null,
    meetingAt: meeting.publishedAt,
    meetingUrl: page.councilPage,
    boroughWide: true,
    towns: [],
    topics: [...new Set(['Council & democracy', ...topicsFor(paper.title.replace(/\bgreen (amendment|motion|group|party)\b/i, ' '))])].slice(0, 3)
  }));
}

export async function fetchOcnCommitteePapers({ blobs = defaultSourceCacheStore(), now = Date.now(), topicsFor } = {}) {
  const { recent, upcoming } = await meetingLists({ url: OCN_EALING, blobs, now });
  const meetings = [...upcoming, ...recent];
  const settled = await Promise.allSettled(meetings.map(async meeting => committeePapers(meeting, await meetingPage(meeting, { blobs, now }), topicsFor)));
  const items = settled.flatMap(result => result.status === 'fulfilled' ? result.value : []);
  if (!items.length) throw new Error('No committee papers found');
  const seen = new Set();
  return items.filter(item => !seen.has(item.url) && seen.add(item.url));
}
