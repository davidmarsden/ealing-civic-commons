#!/usr/bin/env node
// Briefing council diary from ModernGov's meetings calendar (ICS) and papers RSS,
// and the relay's rolling calendar URL.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseIcs, toMeeting, diary, diaryLine, cardItem, friendlyTime, recentPapers } from './briefing/council-diary.mjs';
import { calendarUrl, FEEDS } from '../ops/moderngov-relay/server.mjs';

// Exported from ModernGov on 14 Dec 2026 (David's committee selection, second version).
const events = parseIcs(await readFile('scripts/fixtures/moderngov-calendar.ics', 'utf8'));
assert.equal(events.length, 57);

// Folded lines are joined and escapes undone.
const hass = toMeeting(events.find(e => e.UID === 'mg6909-51@ealing.gov.uk'));
assert.equal(hass.committee, 'Health and Adult Social Services Scrutiny Panel');
assert.equal(hass.date, '2027-02-04');
assert.equal(hass.time, '19:00');
assert.match(hass.location, /^The Liz Cantell Room, Perceval House, 14-16 Uxbridge Road, Ealing, W5 2HL/);
assert.equal(hass.url, 'https://ealing.moderngov.co.uk/ieListDocuments.aspx?MId=6909');

// No-time meetings in summer are exported as 23:00 UTC the day before: the date
// must come from the title.
const planningApril = toMeeting(events.find(e => e.UID === 'mg6939-51@ealing.gov.uk'));
assert.equal(planningApril.date, '2027-04-21');
assert.equal(planningApril.time, null);
// Summer times use the local time in the description, not DTSTART (16:00Z).
assert.equal(toMeeting(events.find(e => e.UID === 'mg6932-51@ealing.gov.uk')).time, '17:00');

// The week of 14 December 2026 (checked against the ModernGov month view).
const { listed, moved } = diary(events, { from: '2026-12-14', days: 14 });
assert.deepEqual(listed.map(m => [m.date, m.committee, m.status]), [
  ['2026-12-14', 'Licensing Sub-Committee', 'SCHEDULED'],
  ['2026-12-16', 'Planning Committee', 'CANCELLED'],
  ['2026-12-17', 'Overview and Scrutiny Committee', 'SCHEDULED'],
  ['2026-12-23', 'Licensing Sub-Committee', 'SCHEDULED']
]);
assert.deepEqual(moved.map(m => m.url), ['https://ealing.moderngov.co.uk/ieListDocuments.aspx?MId=6879']);

assert.equal(diaryLine(listed[1]), '<li><strong>Wednesday 16 December: Planning Committee</strong> Cancelled. <a href="https://ealing.moderngov.co.uk/ieListDocuments.aspx?MId=6893">Details</a></li>');
assert.equal(diaryLine(listed[2]), '<li><strong>Thursday 17 December, 7pm: Overview and Scrutiny Committee</strong> Councillors who check the council’s decisions. At Perceval House. <a href="https://ealing.moderngov.co.uk/ieListDocuments.aspx?MId=6890">Agenda</a></li>');
assert.deepEqual(cardItem(listed[1]), ['Wed 16 Dec', 'Planning Committee: cancelled']);
assert.deepEqual(cardItem(listed[3]), ['Wed 23 Dec, 2pm', 'Licensing Sub-Committee']);

const council = toMeeting(events.find(e => e.UID === 'mg6919-51@ealing.gov.uk'));
assert.match(diaryLine(council), /^<li><strong>Tuesday 2 March, 7pm: Full Council<\/strong> All councillors meet\. At Perceval House\./);
assert.equal(friendlyTime('14:30'), '2.30pm');
assert.equal(friendlyTime('00:00'), '12am');

// Newly ticked committees come through, with the date from the title.
const schools = toMeeting(events.find(e => e.UID === 'mg6934-51@ealing.gov.uk'));
assert.deepEqual([schools.committee, schools.date, schools.time], ['Ealing Schools Forum', '2027-04-29', null]);
assert.equal(diary(events, { from: '2027-01-12', days: 1 }).listed[0].committee, 'Ealing Safer Neighbourhood Board');

assert.equal(diary(events, { from: '2027-05-05', days: 1 }).listed.at(-1).committee, 'Victoria Hall Trust Advisory Committee');

// Committees outside the list of interest are dropped unless --all.
const extra = parseIcs('BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:mg1-51@ealing.gov.uk\nSUMMARY:Boundaries Panel meeting\; 15/12/2026\nDESCRIPTION:19:00\nEND:VEVENT\nEND:VCALENDAR\n');
assert.equal(diary(extra, { from: '2026-12-14' }).listed.length, 0);
assert.equal(diary(extra, { from: '2026-12-14', all: true }).listed.length, 1);

// Papers RSS: recent items only, newest first.
const rss = `<?xml version="1.0"?><rss version="2.0"><channel><title>Papers</title>
<item><title>Cabinet, 27/01/2027 - Agenda frontsheet</title><link>https://Ealing.moderngov.co.uk/documents/g6895/Agenda.pdf</link><pubDate>Tue, 19 Jan 2027 10:00:00 GMT</pubDate></item>
<item><title>Old report</title><link>https://Ealing.moderngov.co.uk/documents/old.pdf</link><pubDate>Mon, 04 Jan 2027 10:00:00 GMT</pubDate></item>
</channel></rss>`;
const papers = recentPapers(rss, { now: new Date('2027-01-20T09:00:00Z'), days: 7 });
assert.deepEqual(papers.map(p => p.title), ['Cabinet, 27/01/2027 - Agenda frontsheet']);
assert.equal(papers[0].url, 'https://ealing.moderngov.co.uk/documents/g6895/Agenda.pdf');

// The relay rolls the calendar's date range forward: today to a year ahead.
assert.equal(
  calendarUrl(new Date('2026-12-14T09:00:00Z')),
  'https://ealing.moderngov.co.uk/mgAddCommitteesToVCalendar.aspx?XXR=0&TPID=4565135&AC=ICS&DR=14%2F12%2F2026-14%2F12%2F2027&PID=4565131&$LO$=1'
);
assert.match(calendarUrl(new Date('2027-03-01T00:30:00Z')), /DR=01%2F03%2F2027-01%2F03%2F2028&/);
assert.ok(FEEDS.calendar.valid('BEGIN:VCALENDAR\nEND:VCALENDAR'));
assert.ok(!FEEDS.calendar.valid('<!DOCTYPE html><title>Just a moment...</title>'));

console.log('council diary: ok');
