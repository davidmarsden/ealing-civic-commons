import { cachedSourceFetch, defaultSourceCacheStore } from './source-cache.mjs';

// Open Council Network as an index only. Its headlines and summaries are written
// by AI and have contained errors about Ealing (and its own policy says to check
// the source), so none of that text enters the Commons. We take the meeting title
// and date, and links to the council's own page and papers on ModernGov.
export const OCN_LABEL = 'AI-generated index: check the council papers.';
const COUNCIL_HOST = 'ealing.moderngov.co.uk';
const MAX_MEETINGS = 8;
const LIST_MAX_AGE_MS = 3 * 60 * 60 * 1000;
const MEETING_MAX_AGE_MS = 24 * 60 * 60 * 1000;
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

// Past meetings from the "Recent meetings" tab; cancelled and postponed ones are
// left out because they have nothing to link to.
export function parseMeetingList(html, now = Date.now()) {
  const start = html.search(/id="meetings_tabs_council_\d+-recent"/);
  if (start < 0) return [];
  const rest = html.slice(start);
  const end = rest.search(/id="meetings_tabs_council_\d+-upcoming"/);
  const meetings = [];
  for (const block of (end < 0 ? rest : rest.slice(0, end)).split(/(?=<a\b[^>]*\btimeline-button\b)/).slice(1)) {
    const link = /href="\/meetings\/(\d+)"[^>]*>([\s\S]*?)<\/a>\s*<p\b[^>]*>([\s\S]*?)<\/p>/.exec(block);
    if (!link || /\b(cancelled|postponed)\b/i.test(text(link[2]))) continue;
    const title = text(link[3]);
    const publishedAt = meetingDate(title);
    if (!publishedAt || Date.parse(publishedAt) > now) continue;
    meetings.push({ id: link[1], title, publishedAt, ocnUrl: `https://opencouncil.network/meetings/${link[1]}` });
  }
  return meetings.slice(0, MAX_MEETINGS);
}

// The council's meeting page, and its agenda, reports pack and minutes if published.
export function parseMeetingPage(html) {
  const councilPage = councilUrl(/<a\b[^>]*href="([^"]+)"[^>]*>\s*View on council website/i.exec(html)?.[1]);
  const urls = [...html.matchAll(/data-pdf-viewer-original-url-value="([^"]+)"/g)].map(match => councilUrl(match[1])).filter(Boolean);
  const papers = [['Agenda', /\/Agenda%20frontsheet/i], ['Reports pack', /\/Public%20reports%20pack/i], ['Minutes', /\/Printed%20minutes/i]]
    .map(([title, pattern]) => ({ title, url: urls.find(url => pattern.test(url)) }))
    .filter(paper => paper.url);
  return { councilPage, papers };
}

async function fetchPage(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(12000),
    headers: { accept: 'text/html', 'accept-language': 'en-GB,en;q=0.9', 'user-agent': 'Southall-Ealing-Civic-Commons/0.1 (+public-interest prototype)' }
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

export async function fetchOcnMeetings(source, { blobs = defaultSourceCacheStore(), now = Date.now(), topicsFor = () => source.defaultTopics } = {}) {
  const { value: meetings } = await cachedSourceFetch({
    blobs, key: 'ocn/meetings', now, successMaxAgeMs: LIST_MAX_AGE_MS,
    fetch: async () => {
      const found = parseMeetingList(await fetchPage(source.url), now);
      if (!found.length) throw new Error('No recent Ealing meetings found');
      return found;
    }
  });
  // A meeting whose council page is unknown is left out, not shown without its
  // source: the archive keeps the first copy of an item it is given.
  const settled = await Promise.allSettled(meetings.map(async meeting => {
    const { value: page } = await cachedSourceFetch({
      blobs, key: `ocn/meeting/${meeting.id}`, now, successMaxAgeMs: MEETING_MAX_AGE_MS,
      fetch: async () => {
        const parsed = parseMeetingPage(await fetchPage(meeting.ocnUrl));
        if (!parsed.councilPage) throw new Error('No council page link');
        return parsed;
      }
    });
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
