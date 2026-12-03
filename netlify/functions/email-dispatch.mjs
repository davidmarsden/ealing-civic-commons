import { XMLParser } from 'fast-xml-parser';
import combinedFeedHandler from './combined-feed.mjs';
import { loadPublishedContributions, renderPersonalFeed } from './personal-feed.mjs';
import { briefingEmail, parseBriefing } from '../lib/briefing-email.mjs';
import {
  followCount,
  htmlEscape,
  mailConfigured,
  personalFeedUrl,
  publicOrigin,
  sendMail,
  store
} from '../lib/email-alerts.mjs';

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text' });
const arr = value => value == null ? [] : Array.isArray(value) ? value : [value];
const textValue = value => typeof value === 'object' && value !== null ? value['#text'] ?? '' : value ?? '';
const MAX_SEEN_GUIDS = 300;
const MAX_ENTRIES_PER_EMAIL = 25;
// A new Briefing edition waits this long after it first appears on the live page before it is
// emailed, so the editor can fix a slip after merging without it landing in inboxes.
const BRIEFING_HOLD_MS = 60 * 60 * 1000;
const BRIEFING_STATE_KEY = 'briefing/state';

// Returns the parsed live Briefing if its edition has been live for at least BRIEFING_HOLD_MS.
async function loadReadyBriefing(blobs, origin) {
  const response = await fetch(new URL('/briefing.html', origin), { headers: { 'cache-control': 'no-cache' } });
  if (!response.ok) throw new Error(`Briefing page returned HTTP ${response.status}`);
  const parsed = parseBriefing(await response.text(), origin);
  if (!parsed.edition || !parsed.sections.some(section => section.stories.length)) throw new Error('Briefing page could not be parsed');
  const state = await blobs.get(BRIEFING_STATE_KEY, { type: 'json', consistency: 'strong' });
  if (state?.edition !== parsed.edition) {
    await blobs.setJSON(BRIEFING_STATE_KEY, { edition: parsed.edition, firstSeenAt: new Date().toISOString() });
    console.log(`Briefing edition "${parsed.edition}" seen; emails held for ${BRIEFING_HOLD_MS / 60000} minutes`);
    return null;
  }
  return Date.now() - Date.parse(state.firstSeenAt) >= BRIEFING_HOLD_MS ? parsed : null;
}

async function processBriefing(blobs, key, briefing, origin) {
  const current = await activeSubscription(blobs, key);
  if (!current?.briefing || current.lastBriefingEdition === briefing.edition) return { sent: 0 };
  const unsubscribeUrl = `${origin}/.netlify/functions/email-unsubscribe?token=${encodeURIComponent(current.unsubscribeToken)}`;
  const { subject, html, text } = briefingEmail(briefing, unsubscribeUrl);
  await sendMail({ to: current.email, subject, html, text });
  await persistCursorIfActive(blobs, key, { lastBriefingEdition: briefing.edition, lastBriefingSentAt: new Date().toISOString() });
  return { sent: 1 };
}

function plain(value = '') {
  return String(value).replace(/\s+/g, ' ').trim();
}

function normaliseDate(value) {
  if (!value) return null;
  const timestamp = Date.parse(String(value));
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString();
}

function parseFeed(xml) {
  const parsed = parser.parse(xml);
  const items = arr(parsed?.rss?.channel?.item);
  return items.map(item => ({
    guid: plain(textValue(item.guid) || item.link || item.title),
    title: plain(textValue(item.title) || 'Civic Commons update'),
    link: plain(textValue(item.link)),
    description: plain(textValue(item.description)),
    publishedAt: normaliseDate(textValue(item.pubDate))
  })).filter(item => item.guid && item.link);
}

// The combined feed and published contributions are loaded once per dispatch run
// and every subscriber's personal feed is rendered from them in-process, so the
// run costs one upstream fan-out regardless of subscriber count.
async function loadSharedFeedInputs(origin) {
  const [feedResponse, contributions] = await Promise.all([
    combinedFeedHandler(new Request(new URL('/.netlify/functions/combined-feed', origin))),
    loadPublishedContributions(origin)
  ]);
  if (!feedResponse?.ok) throw new Error(`Combined feed returned HTTP ${feedResponse?.status || 'unknown'}`);
  return { feedData: await feedResponse.json(), contributions };
}

async function fetchPersonalFeed(origin, follows, shared) {
  const response = await renderPersonalFeed(new Request(personalFeedUrl(origin, follows)), shared);
  if (!response.ok) throw new Error(`Personal RSS returned HTTP ${response.status}`);
  return parseFeed(await response.text());
}

function newEntriesFor(subscription, items) {
  const seen = new Set(subscription.seenGuids || []);
  if (!subscription.lastSentAt) {
    const confirmedAt = Date.parse(subscription.confirmedAt || subscription.createdAt || 0);
    return items.filter(item => item.publishedAt && Date.parse(item.publishedAt) > confirmedAt);
  }
  return items.filter(item => !seen.has(item.guid));
}

function digestText(entries, unsubscribeUrl) {
  const lines = ['New Civic Commons updates matching your follows:', ''];
  entries.forEach((entry, index) => {
    lines.push(`${index + 1}. ${entry.title}`);
    if (entry.description) lines.push(entry.description.slice(0, 700));
    lines.push(entry.link, '');
  });
  lines.push('Chronological alerts. No engagement ranking. No open or click tracking.', '', `Unsubscribe: ${unsubscribeUrl}`);
  return lines.join('\n');
}

function digestHtml(entries, unsubscribeUrl) {
  const cards = entries.map(entry => `<article style="margin:0 0 24px"><h2 style="font-size:20px;margin:0 0 8px"><a href="${htmlEscape(entry.link)}" style="color:#1f5b42">${htmlEscape(entry.title)}</a></h2>${entry.description ? `<p style="margin:0;color:#46514a">${htmlEscape(entry.description.slice(0, 700))}</p>` : ''}</article>`).join('');
  return `<div style="font-family:system-ui,-apple-system,sans-serif;color:#18221d;line-height:1.5;max-width:680px"><h1 style="font-family:Georgia,serif">Civic Commons updates</h1><p>New chronological civic information matching your follows.</p>${cards}<hr style="border:0;border-top:1px solid #d9d8cf"><p style="font-size:13px;color:#68726c">No engagement ranking. No open or click tracking. <a href="${htmlEscape(unsubscribeUrl)}">Unsubscribe from these alerts</a>.</p></div>`;
}

async function activeSubscription(blobs, key) {
  const current = await blobs.get(key, { type: 'json', consistency: 'strong' });
  return current?.status === 'active' && current.email && current.unsubscribeToken ? current : null;
}

async function persistCursorIfActive(blobs, key, patch) {
  const current = await activeSubscription(blobs, key);
  if (!current) return false;
  await blobs.setJSON(key, { ...current, ...patch });
  return true;
}

async function processSubscription(blobs, key, subscription, origin, shared) {
  if (subscription?.status !== 'active' || !subscription.email || !subscription.unsubscribeToken) return { skipped: true };
  // Briefing-only subscribers follow nothing: an empty follow set must not mean "everything".
  if (!followCount(subscription.follows || {})) return { skipped: true };

  let items;
  try {
    items = await fetchPersonalFeed(origin, subscription.follows, shared);
  } catch (error) {
    console.error(`Email alert feed failed for ${subscription.id}`, error);
    return { failed: true };
  }

  const current = await activeSubscription(blobs, key);
  if (!current) return { skipped: true };

  const now = new Date().toISOString();
  const firstDelivery = !current.lastSentAt;
  const candidates = newEntriesFor(current, items).slice(0, MAX_ENTRIES_PER_EMAIL);
  const currentGuids = items.map(item => item.guid);

  if (!candidates.length) {
    const seededSeen = firstDelivery
      ? currentGuids.slice(0, MAX_SEEN_GUIDS)
      : current.seenGuids || [];
    await persistCursorIfActive(blobs, key, { lastCheckedAt: now, seenGuids: seededSeen });
    return { sent: 0 };
  }

  const beforeSend = await activeSubscription(blobs, key);
  if (!beforeSend) return { skipped: true };

  const unsubscribeUrl = `${origin}/.netlify/functions/email-unsubscribe?token=${encodeURIComponent(beforeSend.unsubscribeToken)}`;
  await sendMail({
    to: beforeSend.email,
    subject: candidates.length === 1 ? `Civic Commons: ${candidates[0].title}` : `Civic Commons: ${candidates.length} new updates`,
    text: digestText(candidates, unsubscribeUrl),
    html: digestHtml(candidates, unsubscribeUrl)
  });

  const seen = firstDelivery
    ? currentGuids.slice(0, MAX_SEEN_GUIDS)
    : [...new Set([...(beforeSend.seenGuids || []), ...candidates.map(item => item.guid)])].slice(-MAX_SEEN_GUIDS);
  await persistCursorIfActive(blobs, key, { lastCheckedAt: now, lastSentAt: now, seenGuids: seen });
  return { sent: candidates.length };
}

export default async request => {
  if (!mailConfigured()) {
    console.log('Email dispatcher skipped: RESEND_API_KEY / EMAIL_FROM not configured');
    return;
  }

  const origin = publicOrigin(request.url);
  const blobs = store();
  const listing = await blobs.list({ prefix: 'subscription/' });
  if (!listing.blobs.length) {
    console.log('Civic Commons email dispatch: 0 subscriptions');
    return;
  }

  let shared;
  try {
    shared = await loadSharedFeedInputs(origin);
  } catch (error) {
    console.error('Email dispatch skipped: combined feed unavailable', error);
    return;
  }

  let sent = 0;
  let failed = 0;
  let briefingSent = 0;
  let briefingSubscribers = 0;
  const statusCounts = {};

  let briefing = null;
  try {
    briefing = await loadReadyBriefing(blobs, origin);
  } catch (error) {
    console.error('Briefing email skipped: page unavailable', error);
  }

  for (const blob of listing.blobs) {
    const subscription = await blobs.get(blob.key, { type: 'json', consistency: 'strong' });
    const status = subscription?.status || 'unknown';
    statusCounts[status] = (statusCounts[status] || 0) + 1;
    if (subscription?.briefing && status === 'active') briefingSubscribers += 1;
    if (briefing && subscription?.briefing && status === 'active') {
      try {
        briefingSent += (await processBriefing(blobs, blob.key, briefing, origin)).sent;
      } catch (error) {
        failed += 1;
        console.error(`Briefing email failed for ${blob.key}`, error);
      }
    }
    try {
      const result = await processSubscription(blobs, blob.key, subscription, origin, shared);
      sent += result?.sent || 0;
      if (result?.failed) failed += 1;
    } catch (error) {
      failed += 1;
      console.error(`Email alert dispatch failed for ${blob.key}`, error);
    }
  }

  // Counts only: never log addresses.
  const counts = Object.entries(statusCounts).map(([status, n]) => `${n} ${status}`).join(', ');
  console.log(`Civic Commons email dispatch complete: ${listing.blobs.length} subscriptions (${counts}; ${briefingSubscribers} Briefing); ${briefingSent} Briefing emails sent; ${sent} entries sent; ${failed} subscriptions failed`);
};

export const config = {
  schedule: '*/15 * * * *'
};
