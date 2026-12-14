#!/usr/bin/env node
// Council diary for The Briefing, from ModernGov's meetings calendar (ICS) and,
// when configured, its committee papers RSS. Both are read through the
// ModernGov relay, because Ealing's Cloudflare blocks most automated traffic.
//
// Usage:
//   node scripts/briefing/council-diary.mjs [--from=YYYY-MM-DD] [--days=14] [--all]
//        [--ics=<file or URL>] [--papers[=<file or URL>]] [--papers-days=7]
//
// Prints, for the window (default: today and the next 13 days):
//   1. <li> lines for the <ul class="briefing-diary"> in public/briefing.html
//   2. "items" for the diary card in cards.json
//   3. with --papers: committee papers published in the last --papers-days days,
//      as story leads (not for publishing as-is).
// Meetings marked MOVED are listed on stderr, not in the diary: the calendar
// doesn't say where they moved to.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { XMLParser } from 'fast-xml-parser';

const RELAY = process.env.MODERNGOV_RELAY_BASE || 'https://chat-dev.ealing.civiccommons.co.uk/_relay/moderngov';
const MODERNGOV = 'https://ealing.moderngov.co.uk';

// Committees of interest for the diary: meetings residents can attend or watch.
// The calendar export only holds the committees ticked on ModernGov, so this
// list is a second filter; pass --all to skip it.
export const COMMITTEES_OF_INTEREST = [
  'Council', 'Cabinet', 'Overview and Scrutiny Committee',
  "Children's Services Scrutiny Panel", 'Economy and Sustainability Scrutiny Panel',
  'Health and Adult Social Services Scrutiny Panel', 'Housing and Environment Scrutiny Panel',
  'Strategy and Change Scrutiny Panel', 'Planning Committee', 'Planning Advisory Committee',
  'Licensing Sub-Committee', 'Housing Delivery Cabinet Committee', 'Health and Wellbeing Board',
  'General Purposes Committee', 'Audit Committee', 'Pension Fund Panel',
  'Licensing Committee', 'Ealing Safer Neighbourhood Board', 'Ealing Schools Forum',
  'Corporate Parent Committee', 'Standards Committee', 'Shareholder Committee',
  'Ealing Business Partnership', 'Standing Advisory Council on Religious Education',
  'Victoria Hall Trust Advisory Committee'
];
const DISPLAY_NAMES = { Council: 'Full Council' };
const DESCRIPTIONS = {
  Council: 'All councillors meet.',
  Cabinet: 'The councillors who run the council make decisions.',
  'Overview and Scrutiny Committee': 'Councillors who check the council’s decisions.',
  'Planning Committee': 'Councillors decide planning applications.'
};

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// RFC 5545: unfold continuation lines, then unescape text values.
export function parseIcs(text) {
  const lines = text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const events = [];
  let current = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { current = {}; continue; }
    if (line === 'END:VEVENT') { if (current) events.push(current); current = null; continue; }
    if (!current) continue;
    const i = line.indexOf(':');
    if (i < 0) continue;
    const name = line.slice(0, i).split(';')[0].toUpperCase();
    current[name] = line.slice(i + 1).replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
  }
  return events;
}

// The date comes from the title ("…; 16/12/2026") and the time from the start of
// the description ("19:00 …"). DTSTART can't be trusted for either: meetings with
// no time are exported as midnight UTC, which is 11pm the day before in summer.
export function toMeeting(event) {
  const summary = (event.SUMMARY || '').trim();
  const m = summary.match(/^(?:(CANCELLED|MOVED|POSTPONED)\s*-\s*)?(.+?)\s+meeting\s*;\s*(\d{2})\/(\d{2})\/(\d{4})\s*$/i);
  if (!m) return null;
  const [, flag, committee, dd, mm, yyyy] = m;
  const time = (event.DESCRIPTION || '').match(/^\s*(\d{2}):(\d{2})\b/);
  const id = (event.DESCRIPTION || '').match(/ieagenda\.aspx\?M=(\d+)/i)?.[1] || (event.UID || '').match(/^mg(\d+)-/)?.[1];
  return {
    committee: committee.trim(),
    status: flag ? flag.toUpperCase() : 'SCHEDULED',
    date: `${yyyy}-${mm}-${dd}`,
    time: time ? `${time[1]}:${time[2]}` : null,
    location: (event.LOCATION || '').trim() || null,
    url: id ? `${MODERNGOV}/ieListDocuments.aspx?MId=${id}` : null
  };
}

function dateParts(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  return { day: DAYS[d.getUTCDay()], date: d.getUTCDate(), month: MONTHS[d.getUTCMonth()] };
}

export function friendlyTime(hhmm) {
  if (!hhmm) return null;
  let [h, min] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return min ? `${h}.${String(min).padStart(2, '0')}${suffix}` : `${h}${suffix}`;
}

function where(location) {
  if (!location) return '';
  if (/perceval house/i.test(location)) return 'At Perceval House.';
  if (/virtual|online|remote/i.test(location)) return 'Online.';
  return `At ${location.split(' - ')[0].split(',')[0]}.`;
}

const escapeHtml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function diaryLine(meeting) {
  const { day, date, month } = dateParts(meeting.date);
  const time = friendlyTime(meeting.time);
  const name = DISPLAY_NAMES[meeting.committee] || meeting.committee;
  const when = `${day} ${date} ${month}${time && meeting.status !== 'CANCELLED' ? `, ${time}` : ''}`;
  const cancelled = meeting.status === 'CANCELLED' || meeting.status === 'POSTPONED';
  const words = cancelled
    ? (meeting.status === 'CANCELLED' ? 'Cancelled.' : 'Postponed.')
    : [DESCRIPTIONS[meeting.committee], where(meeting.location)].filter(Boolean).join(' ');
  const link = meeting.url ? ` <a href="${escapeHtml(meeting.url)}">${cancelled ? 'Details' : 'Agenda'}</a>` : '';
  return `<li><strong>${escapeHtml(when)}: ${escapeHtml(name)}</strong>${words ? ` ${escapeHtml(words)}` : ''}${link}</li>`;
}

export function cardItem(meeting) {
  const { day, date, month } = dateParts(meeting.date);
  const time = friendlyTime(meeting.time);
  const name = DISPLAY_NAMES[meeting.committee] || meeting.committee;
  const cancelled = meeting.status === 'CANCELLED' || meeting.status === 'POSTPONED';
  return [`${day.slice(0, 3)} ${date} ${month.slice(0, 3)}${time && !cancelled ? `, ${time}` : ''}`, cancelled ? `${name}: ${meeting.status.toLowerCase()}` : name];
}

export function diary(events, { from, days = 14, all = false } = {}) {
  const start = from;
  const end = new Date(Date.parse(`${from}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
  const meetings = events.map(toMeeting).filter(Boolean)
    .filter(m => m.date >= start && m.date < end)
    .filter(m => all || COMMITTEES_OF_INTEREST.includes(m.committee))
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  return {
    listed: meetings.filter(m => m.status !== 'MOVED'),
    moved: meetings.filter(m => m.status === 'MOVED')
  };
}

// Committee papers RSS: items published in the last `days` days, newest first.
export function recentPapers(xml, { now = new Date(), days = 7 } = {}) {
  const parsed = new XMLParser({ ignoreAttributes: true }).parse(xml);
  const items = [parsed?.rss?.channel?.item || []].flat();
  const since = now.getTime() - days * 86400000;
  return items.map(item => ({
    title: String(item.title || '').replace(/\s+/g, ' ').trim(),
    url: String(item.link || '').trim().replace(/^https?:\/\/ealing\.moderngov\.co\.uk/i, MODERNGOV),
    published: item.pubDate ? new Date(item.pubDate).toISOString() : null
  })).filter(p => p.title && (!p.published || Date.parse(p.published) >= since))
    .sort((a, b) => String(b.published).localeCompare(String(a.published)));
}

async function load(source) {
  if (/^https?:/i.test(source)) {
    const res = await fetch(source, { headers: { 'user-agent': 'Ealing-Civic-Commons-Briefing/1.0 (+https://ealing.civiccommons.co.uk/)' } });
    if (!res.ok) throw new Error(`${source} returned HTTP ${res.status}`);
    return res.text();
  }
  return readFile(source, 'utf8');
}

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).map(a => {
    const [k, ...v] = a.replace(/^--/, '').split('=');
    return [k, v.length ? v.join('=') : true];
  }));
  const from = args.from || new Date().toISOString().slice(0, 10);
  const days = Number(args.days || 14);
  const events = parseIcs(await load(args.ics || `${RELAY}/calendar`));
  const { listed, moved } = diary(events, { from, days, all: Boolean(args.all) });

  console.log(`<!-- Council diary ${from} + ${days} days: ${listed.length} meetings -->`);
  listed.forEach(m => console.log(`        ${diaryLine(m)}`));
  console.log('\n// cards.json diary "items"');
  console.log(JSON.stringify(listed.map(cardItem), null, 2));
  moved.forEach(m => console.error(`Left out (MOVED, new date not given): ${m.committee}, ${m.date}${m.time ? ` ${m.time}` : ''} ${m.url || ''}`));

  if (args.papers) {
    const source = args.papers === true ? `${RELAY}/papers` : args.papers;
    let papers;
    try {
      papers = recentPapers(await load(source), { days: Number(args['papers-days'] || 7) });
    } catch (error) {
      console.error(`Committee papers not read (${error.message}). Is PAPERS_URL set in the relay?`);
      return;
    }
    console.log(`\n# Committee papers, last ${args['papers-days'] || 7} days (story leads)`);
    papers.forEach(p => console.log(`- ${p.published ? p.published.slice(0, 10) : '????-??-??'} ${p.title}\n  ${p.url}`));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exit(1); });
}
