'use strict';
process.env.TZ = 'America/Los_Angeles'; // fixed before any Date use, so local midnights are the same everywhere
const test = require('node:test'); const assert = require('node:assert');
const { readMeetings, toMeeting, dayBounds, remindBounds, onDay, stillToCome, chatIdFromJoinUrl, meetingView, CALENDAR_MS } = require('../src/calendar');

let seq = 0;
/** A Graph calendar event, as calendarView answers it (UTC, no Prefer header). */
function ev(o = {}) {
  return Object.assign({
    id: 'ev' + (++seq),
    subject: 'Acme sync',
    start: { dateTime: o.start || '2026-12-17T18:00:00.0000000', timeZone: 'UTC' },
    end: { dateTime: o.end || '2026-12-17T18:30:00.0000000', timeZone: 'UTC' },
    isAllDay: false,
    isCancelled: false,
    isOnlineMeeting: false,
    onlineMeeting: null,
    location: { displayName: 'Room 4B' },
    organizer: { emailAddress: { name: 'Ann Sample', address: 'ann@example.com' } },
    responseStatus: { response: 'accepted' },
    showAs: 'busy',
    webLink: 'https://outlook.office365.com/owa/?itemid=abc',
  }, Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'start' && k !== 'end')));
}

test('toMeeting: a timed meeting in UTC becomes epoch ms; cancelled and declined are dropped', () => {
  const m = toMeeting(ev({ start: '2026-12-17T18:00:00.0000000', end: '2026-12-17T18:30:00.0000000' }));
  assert.strictEqual(m.start, Date.parse('2026-12-17T18:00:00Z'));
  assert.strictEqual(m.end, Date.parse('2026-12-17T18:30:00Z'));
  assert.strictEqual(m.allDay, false);
  assert.strictEqual(m.day, null);
  assert.strictEqual(m.title, 'Acme sync');
  assert.strictEqual(m.place, 'Room 4B');
  assert.strictEqual(m.organizer, 'Ann Sample');
  assert.strictEqual(m.response, 'accepted');
  assert.strictEqual(m.online, false);
  assert.strictEqual(m.joinUrl, null);
  assert.strictEqual(m.webLink, 'https://outlook.office365.com/owa/?itemid=abc');
  assert.strictEqual(toMeeting(ev({ isCancelled: true })), null);
  assert.strictEqual(toMeeting(ev({ responseStatus: { response: 'declined' } })), null);
});

test('toMeeting: the response, the join link and missing fields', () => {
  assert.strictEqual(toMeeting(ev({ responseStatus: { response: 'tentativelyAccepted' } })).response, 'tentative');
  assert.strictEqual(toMeeting(ev({ responseStatus: { response: 'organizer' } })).response, 'organizer');
  assert.strictEqual(toMeeting(ev({ responseStatus: { response: 'notResponded' } })).response, 'none');
  assert.strictEqual(toMeeting(ev({ responseStatus: { response: 'none' } })).response, 'none');
  const online = toMeeting(ev({ isOnlineMeeting: true, onlineMeeting: { joinUrl: 'https://teams.microsoft.com/meet/123?p=x' } }));
  assert.strictEqual(online.online, true);
  assert.strictEqual(online.joinUrl, 'https://teams.microsoft.com/meet/123?p=x');
  const bare = toMeeting(ev({ subject: null, location: null, organizer: { emailAddress: { address: 'bo@example.com' } }, responseStatus: null, webLink: null }));
  assert.strictEqual(bare.title, '');
  assert.strictEqual(bare.place, '');
  assert.strictEqual(bare.organizer, 'bo@example.com');
  assert.strictEqual(bare.response, 'none');
  assert.strictEqual(bare.webLink, null);
});

test('toMeeting: an all-day event keeps its written date, whatever the zone', () => {
  const m = toMeeting(ev({ isAllDay: true, start: '2026-12-17T00:00:00.0000000', end: '2026-12-18T00:00:00.0000000' }));
  assert.strictEqual(m.day, '2026-12-17'); assert.strictEqual(new Date(m.start).getDate(), 17);
  assert.strictEqual(m.allDay, true);
  assert.strictEqual(m.start, new Date(2026, 11, 17).getTime());
  assert.strictEqual(m.end, new Date(2026, 11, 18).getTime());
});

test('dayBounds: local midnight to the next local midnight', () => {
  const { from, to } = dayBounds(new Date(2026, 11, 17, 15, 42));
  assert.strictEqual(from.getTime(), new Date(2026, 11, 17).getTime());
  assert.strictEqual(to.getTime(), new Date(2026, 11, 18).getTime());
  // The day the clocks go back in Los Angeles is 25 hours long.
  const fall = dayBounds(new Date(2026, 10, 1, 12));
  assert.strictEqual(fall.to.getTime() - fall.from.getTime(), 25 * 3600000);
});

test('onDay: a meeting from yesterday running into today shows today; all-day first', () => {
  // 2026-12-17 in Los Angeles is 08:00Z on the 17th to 08:00Z on the 18th.
  const overnight = toMeeting(ev({ subject: 'Overnight', start: '2026-12-17T06:00:00.0000000', end: '2026-12-17T09:00:00.0000000' }));
  const late = toMeeting(ev({ subject: 'Late', start: '2026-12-17T22:00:00.0000000', end: '2026-12-17T22:30:00.0000000' }));
  const early = toMeeting(ev({ subject: 'Early', start: '2026-12-17T17:00:00.0000000', end: '2026-12-17T17:30:00.0000000' }));
  const yesterday = toMeeting(ev({ subject: 'Yesterday', start: '2026-12-17T05:00:00.0000000', end: '2026-12-17T08:00:00.0000000' }));
  const tomorrow = toMeeting(ev({ subject: 'Tomorrow', start: '2026-12-18T08:00:00.0000000', end: '2026-12-18T09:00:00.0000000' }));
  const allDay = toMeeting(ev({ subject: 'Offsite', isAllDay: true, start: '2026-12-16T00:00:00.0000000', end: '2026-12-18T00:00:00.0000000' }));
  const allDayNext = toMeeting(ev({ subject: 'Holiday', isAllDay: true, start: '2026-12-18T00:00:00.0000000', end: '2026-12-19T00:00:00.0000000' }));
  const day = new Date(2026, 11, 17, 9);
  const titles = onDay([late, tomorrow, early, allDayNext, yesterday, overnight, allDay], day).map((m) => m.title);
  assert.deepStrictEqual(titles, ['Offsite', 'Overnight', 'Early', 'Late']);
  assert.deepStrictEqual(onDay([allDay, allDayNext], new Date(2026, 11, 18)).map((m) => m.title), ['Holiday']);
});

test('stillToCome: ended ones left out; the one going on stays', () => {
  const at = (h, m) => Date.parse(`2026-12-17T${h}:${m}:00Z`);
  const ended = toMeeting(ev({ subject: 'Ended', start: '2026-12-17T17:00:00.0000000', end: '2026-12-17T17:30:00.0000000' }));
  const now = toMeeting(ev({ subject: 'Now', start: '2026-12-17T18:00:00.0000000', end: '2026-12-17T18:30:00.0000000' }));
  const next = toMeeting(ev({ subject: 'Next', start: '2026-12-17T19:00:00.0000000', end: '2026-12-17T19:30:00.0000000' }));
  const allDay = toMeeting(ev({ subject: 'Offsite', isAllDay: true, start: '2026-12-17T00:00:00.0000000', end: '2026-12-18T00:00:00.0000000' }));
  assert.deepStrictEqual(stillToCome([next, allDay, ended, now], at('18', '10')).map((m) => m.title), ['Now', 'Next']);
  assert.deepStrictEqual(stillToCome([next, now], at('18', '30')).map((m) => m.title), ['Next'], 'ending exactly now is ended');
});

test('chatIdFromJoinUrl: the thread id of a meetup-join link; a short meet link has none', () => {
  assert.strictEqual(chatIdFromJoinUrl('https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc%40thread.v2/0?context=x'),
    '19:meeting_abc@thread.v2');
  assert.strictEqual(chatIdFromJoinUrl('https://teams.microsoft.com/meet/123?p=x'), null);
  assert.strictEqual(chatIdFromJoinUrl(null), null);
  assert.strictEqual(chatIdFromJoinUrl(''), null);
  assert.strictEqual(chatIdFromJoinUrl('https://teams.microsoft.com/l/meetup-join/%E0%A4%A/0'), null, 'a bad escape');
  assert.strictEqual(chatIdFromJoinUrl('https://teams.microsoft.com/l/meetup-join/19%3aabc%40thread.skype/0'), null, 'not a meeting thread');
});

test('meetingView: joinable only with a join link, not for every online meeting', () => {
  const linked = toMeeting(ev({ isOnlineMeeting: true, onlineMeeting: { joinUrl: 'https://teams.microsoft.com/meet/123?p=x' } }));
  const unlinked = toMeeting(ev({ isOnlineMeeting: true, onlineMeeting: null }));
  assert.strictEqual(meetingView(linked).joinable, true);
  assert.strictEqual(meetingView(unlinked).joinable, false, 'online, but no link to join by: no Join');
  assert.strictEqual(meetingView(toMeeting(ev())).joinable, false);
});

test("meetingView: a chat to open for an online meeting with a join link, until Teams says it has none", () => {
  const joinUrl = 'https://teams.microsoft.com/meet/123?p=x';
  const linked = toMeeting(ev({ isOnlineMeeting: true, onlineMeeting: { joinUrl } }));
  assert.deepStrictEqual([meetingView(linked).chat, meetingView(linked, null, true).chat], [true, false]);
  assert.strictEqual(meetingView(toMeeting(ev({ isOnlineMeeting: true, onlineMeeting: null }))).chat, false, 'no link to find it by');
  assert.strictEqual(meetingView(toMeeting(ev({ onlineMeeting: { joinUrl } }))).chat, false, 'not online');
});

test('readMeetings: asks calendarView for the range with the $select, at most 1000 meetings; the cancelled dropped', async () => {
  const calls = [];
  const g = {
    async getAll(path, max) {
      calls.push({ path, max });
      return [
        ev({ subject: 'Acme sync' }),
        ev({ subject: 'Dropped', isCancelled: true }),
        ev({ subject: 'Bo 1:1', organizer: { emailAddress: { name: 'Bo Example', address: 'bo@example.com' } } }),
      ];
    },
  };
  const from = new Date(Date.UTC(2026, 11, 17, 8)); const to = new Date(Date.UTC(2026, 11, 18, 8));
  const out = await readMeetings(g, { from, to });
  assert.deepStrictEqual(calls, [{
    path: '/me/calendarView?startDateTime=2026-12-17T08:00:00.000Z&endDateTime=2026-12-18T08:00:00.000Z&$select=subject,start,end,isAllDay,isCancelled,isOnlineMeeting,onlineMeeting,location,organizer,responseStatus,showAs,webLink,type,seriesMasterId&$orderby=start/dateTime&$top=100',
    max: 1000,
  }]);
  assert.deepStrictEqual(out.map((m) => m.title), ['Acme sync', 'Bo 1:1']);
  assert.strictEqual(out[1].organizer, 'Bo Example');
});

test('CALENDAR_MS: five minutes', () => {
  assert.strictEqual(CALENDAR_MS, 300000);
});

test('an occurrence carries its series id; a single meeting null', () => {
  assert.strictEqual(toMeeting(ev({ seriesMasterId: 'S1', type: 'occurrence' })).seriesId, 'S1');
  assert.strictEqual(toMeeting(ev()).seriesId, null);
});
test('the read selects type and seriesMasterId', async () => {
  let path; await readMeetings({ getAll: async (p) => { path = p; return []; } }, dayBounds(new Date(2026, 11, 18)));
  assert.match(path, /\$select=[^&]*type/); assert.match(path, /\$select=[^&]*seriesMasterId/);
});
test('remindBounds reaches 10 minutes into tomorrow from 11:50 PM', () => {
  assert.deepStrictEqual(remindBounds(new Date(2026, 11, 18, 23, 49)), dayBounds(new Date(2026, 11, 18, 23, 49)));
  assert.strictEqual(remindBounds(new Date(2026, 11, 18, 23, 50)).to.getTime(), new Date(2026, 11, 19, 0, 10).getTime());
});
