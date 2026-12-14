import { XMLParser } from 'fast-xml-parser';

const BOROUGH_TOWNS = ['Ealing', 'Acton', 'Greenford', 'Hanwell', 'Northolt', 'Perivale', 'Southall'];

const RSS_SOURCES = [
  {
    id: 'positive-greenford',
    name: 'Positive Greenford',
    url: 'https://positivegreenford.com/feed/',
    homepage: 'https://positivegreenford.com/',
    sourceClass: 'Journalism / publishing',
    towns: ['Greenford'],
    defaultTopics: ['Community']
  },
  {
    id: 'ealing-wildlife-group',
    name: 'Ealing Wildlife Group',
    url: 'https://ealingwildlifegroup.com/feed/',
    fallbackUrl: 'https://ealingwildlifegroup.com/blog/',
    homepage: 'https://ealingwildlifegroup.com/',
    sourceClass: 'Organisation / campaign',
    towns: BOROUGH_TOWNS,
    boroughWide: true,
    defaultTopics: ['Environment', 'Community']
  },
  {
    // Borough-wide independent publication (Substack): events, openings,
    // interviews, local businesses and civic stories. Added Dec 2026.
    id: 'this-is-ealing',
    name: 'This Is Ealing',
    url: 'https://thisisealing.substack.com/feed',
    homepage: 'https://thisisealing.substack.com/',
    sourceClass: 'Journalism / publishing',
    towns: BOROUGH_TOWNS,
    boroughWide: true,
    defaultTopics: ['Community']
  },
  {
    // Ealing edition of the Neighbour Net network (with ChiswickW4 and ActonW3):
    // local news, events and local democracy reporting. A single-page app, so
    // its own articles exist only at #pages/... addresses; the fragment is kept.
    id: 'ealing-today',
    name: 'Ealing Today',
    url: 'https://www.ealingtoday.co.uk/rss.xml',
    homepage: 'https://www.ealingtoday.co.uk/',
    sourceClass: 'Journalism / publishing',
    towns: BOROUGH_TOWNS,
    boroughWide: true,
    keepFragment: true,
    defaultTopics: ['Community']
  },
  {
    id: 'around-ealing',
    name: 'Around Ealing',
    url: 'https://www.aroundealing.com/feed/',
    homepage: 'https://www.aroundealing.com/',
    sourceClass: 'Official record',
    towns: BOROUGH_TOWNS,
    boroughWide: true,
    authoritativeTownCategories: true,
    defaultTopics: ['Community']
  }
];

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text' });
const arr = value => value == null ? [] : Array.isArray(value) ? value : [value];

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…', pound: '£' };

function decodeEntities(value = '') {
  return String(value)
    .replace(/&#x([0-9a-f]+);?/gi, (match, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isInteger(code) && code >= 0 && code <= 0x10FFFF ? String.fromCodePoint(code) : match;
    })
    .replace(/&#([0-9]+);?/g, (match, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isInteger(code) && code >= 0 && code <= 0x10FFFF ? String.fromCodePoint(code) : match;
    })
    .replace(/&([a-z][a-z0-9]+);/gi, (match, name) => entities[name.toLowerCase()] ?? match);
}

function strip(html = '') {
  return decodeEntities(String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function normaliseDate(value) {
  const timestamp = Date.parse(String(value || ''));
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString();
}

function topicGuess(text = '', defaults = []) {
  const value = String(text).toLowerCase();
  const rules = [
    ['Planning & development', /planning|development|regeneration|construction|section 106|public realm|active travel/],
    ['Housing', /housing|homes|tenant|rent|homeless/],
    ['Environment', /wildlife|nature|beaver|hedgehog|peregrine|biodiversity|park|green space|climate|environment|river|tree/],
    ['Transport', /transport|traffic|bus|rail|station|road|parking|cycle|active travel|step-free/],
    ['Schools & young people', /school|children|young people|youth|education/],
    ['Policing & safety', /police|crime|antisocial|anti-social|safety|arrest/],
    ['Culture & history', /history|heritage|arts|culture|museum|festival/],
    ['Council & democracy', /council|councillor|election|ward|consultation|committee|section 106/]
  ];
  return [...new Set([...rules.filter(([, rx]) => rx.test(value)).map(([name]) => name), ...defaults])].slice(0, 3);
}

async function fetchText(url, accept) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        accept: accept || 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        'accept-language': 'en-GB,en;q=0.9',
        'user-agent': 'Southall-Ealing-Civic-Commons/0.1 (+public-interest prototype)'
      }
    });
    return { response, text: response.ok ? await response.text() : '' };
  } finally {
    clearTimeout(timer);
  }
}

function categoryText(category) {
  return strip(category?.['#text'] ?? category ?? '');
}

function rssItems(source, xml = '') {
  const parsed = parser.parse(xml);
  const entries = arr(parsed?.rss?.channel?.item);
  const items = [];

  for (const entry of entries) {
    const title = strip(entry?.title?.['#text'] ?? entry?.title ?? '');
    const link = String(entry?.link?.['#text'] ?? entry?.link ?? '').trim();
    const publishedAt = normaliseDate(entry?.pubDate?.['#text'] ?? entry?.pubDate ?? entry?.['dc:date']);
    if (!title || !link || !publishedAt) continue;

    let canonicalUrl;
    try {
      const url = new URL(link, source.homepage);
      if (!/^https?:$/.test(url.protocol)) continue;
      if (!source.keepFragment) url.hash = '';
      canonicalUrl = url.toString();
    } catch {
      continue;
    }

    const summaryText = strip(entry?.['content:encoded']?.['#text'] ?? entry?.['content:encoded'] ?? entry?.description?.['#text'] ?? entry?.description ?? '');
    const summary = summaryText.length > 420 ? `${summaryText.slice(0, 417).trimEnd()}…` : summaryText;
    const categories = arr(entry?.category).map(categoryText).filter(Boolean);
    const taggedTowns = source.authoritativeTownCategories
      ? BOROUGH_TOWNS.filter(town => categories.some(category => category.toLowerCase() === town.toLowerCase()))
      : [];
    const boroughWide = source.authoritativeTownCategories ? taggedTowns.length === 0 : source.boroughWide === true;
    const towns = source.authoritativeTownCategories ? (taggedTowns.length ? taggedTowns : BOROUGH_TOWNS) : source.towns;

    items.push({
      id: `${source.id}:${canonicalUrl}`,
      sourceId: source.id,
      source: source.name,
      sourceClass: source.sourceClass,
      sourceHomepage: source.homepage,
      mediaType: null,
      title,
      url: canonicalUrl,
      canonicalUrl,
      summary,
      publishedAt,
      towns,
      boroughWide,
      topics: topicGuess(`${title} ${summary} ${categories.join(' ')}`, source.defaultTopics),
      derived: false,
      aiGenerated: false
    });
  }

  return items.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

function datedHtmlFallbackItems(source, html = '') {
  const items = new Map();
  const anchorRx = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = anchorRx.exec(html))) {
    let url;
    try {
      url = new URL(decodeEntities(match[1]), source.fallbackUrl || source.homepage);
    } catch {
      continue;
    }
    if (url.hostname.replace(/^www\./, '') !== new URL(source.homepage).hostname.replace(/^www\./, '')) continue;
    const dateMatch = url.pathname.match(/^\/(20\d{2})\/(\d{2})\/(\d{2})\//);
    if (!dateMatch) continue;
    const title = strip(match[2]);
    if (title.length < 8 || title.length > 220 || /^(?:read more|older posts|newer posts|next|previous)$/i.test(title)) continue;
    const publishedAt = normaliseDate(`${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}T12:00:00Z`);
    if (!publishedAt) continue;
    url.hash = '';
    const canonicalUrl = url.toString();
    const nearby = strip(html.slice(anchorRx.lastIndex, Math.min(html.length, anchorRx.lastIndex + 900)));
    const summary = nearby.length > 420 ? `${nearby.slice(0, 417).trimEnd()}…` : nearby;
    items.set(canonicalUrl, {
      id: `${source.id}:${canonicalUrl}`,
      sourceId: source.id,
      source: source.name,
      sourceClass: source.sourceClass,
      sourceHomepage: source.homepage,
      mediaType: null,
      title,
      url: canonicalUrl,
      canonicalUrl,
      summary,
      publishedAt,
      towns: source.towns,
      boroughWide: source.boroughWide === true,
      topics: topicGuess(`${title} ${summary}`, source.defaultTopics),
      derived: true,
      derivedFrom: 'Dated article link on the publisher’s public blog page',
      aiGenerated: false
    });
  }
  return [...items.values()].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

async function fetchRssSource(source) {
  const started = Date.now();
  const diagnostics = [];
  let feedMessage = null;
  try {
    const { response, text } = await fetchText(source.url, 'application/rss+xml,application/xml,text/xml;q=0.9,*/*;q=0.5');
    diagnostics.push({ mode: 'rss', outcome: 'http-response', httpStatus: response.status, elapsedMs: Date.now() - started });
    if (response.ok) {
      const all = rssItems(source, text);
      if (all.length) {
        return {
          items: all.slice(0, 12),
          archiveItems: all.slice(0, 80),
          health: { id: source.id, name: source.name, homepage: source.homepage, ok: true, status: 'ok', error: null, itemCount: all.length, diagnostics }
        };
      }
      feedMessage = 'Feed responded but no dated entries were parsed';
    } else {
      feedMessage = `HTTP ${response.status}`;
    }
  } catch (error) {
    feedMessage = error?.name === 'AbortError' ? 'Timed out' : String(error?.message || error);
    diagnostics.push({ mode: 'rss', outcome: 'transport-error', error: feedMessage, elapsedMs: Date.now() - started });
  }

  if (source.fallbackUrl) {
    const fallbackStarted = Date.now();
    try {
      const { response, text } = await fetchText(source.fallbackUrl);
      diagnostics.push({ mode: 'dated-blog-fallback', outcome: 'http-response', httpStatus: response.status, elapsedMs: Date.now() - fallbackStarted });
      if (response.ok) {
        const all = datedHtmlFallbackItems(source, text);
        if (all.length) {
          return {
            items: all.slice(0, 12),
            archiveItems: all.slice(0, 80),
            health: { id: source.id, name: source.name, homepage: source.homepage, ok: true, status: 'ok', error: null, itemCount: all.length, diagnostics }
          };
        }
        feedMessage = `${feedMessage || 'Feed unavailable'}; fallback page contained no reliably dated article links`;
      } else {
        feedMessage = `${feedMessage || 'Feed unavailable'}; fallback HTTP ${response.status}`;
      }
    } catch (error) {
      const fallbackMessage = error?.name === 'AbortError' ? 'Fallback timed out' : String(error?.message || error);
      diagnostics.push({ mode: 'dated-blog-fallback', outcome: 'transport-error', error: fallbackMessage, elapsedMs: Date.now() - fallbackStarted });
      feedMessage = `${feedMessage || 'Feed unavailable'}; ${fallbackMessage}`;
    }
  }

  return {
    items: [],
    archiveItems: [],
    health: { id: source.id, name: source.name, homepage: source.homepage, ok: false, status: 'error', error: feedMessage || 'Source unavailable', itemCount: 0, diagnostics }
  };
}

// Visions for Northolt retired (14 Dec 2026): visionsfornortholt.co.uk has returned
// HTTP 503 "This site has been temporarily disabled" since 23 Nov 2026. Items already
// archived stay in the civic archive; the page is no longer fetched.
export async function fetchBoroughTownSources() {
  const results = await Promise.all(RSS_SOURCES.map(fetchRssSource));
  return {
    generatedAt: new Date().toISOString(),
    items: results.flatMap(result => result.items || []),
    archiveItems: results.flatMap(result => result.archiveItems || []),
    health: results.map(result => result.health)
  };
}

export default async () => {
  const data = await fetchBoroughTownSources();
  return new Response(JSON.stringify(data), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=300, stale-while-revalidate=900', 'netlify-cdn-cache-control': 'public, durable, s-maxage=300, stale-while-revalidate=900',
      'access-control-allow-origin': '*'
    }
  });
};