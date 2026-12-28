'use strict';
// Meetings from Graph's calendarView, shaped for the Today section and the Calendar tab (note 313). Pure: no vscode.
// Graph answers in UTC (no Prefer header is sent): a timed event's times are UTC; an all-day event's date is taken as
// written, never shifted by a zone.

/** How often the calendar is read while Teams polls or the tab is visible. */
const CALENDAR_MS = 300000;

const SELECT = 'subject,start,end,isAllDay,isCancelled,isOnlineMeeting,onlineMeeting,location,organizer,responseStatus,showAs,webLink,type,seriesMasterId';

const RESPONSES = { accepted: 'accepted', tentativelyAccepted: 'tentative', organizer: 'organizer' };

/** Local midnight of a 'YYYY-MM-DD…' date as written, in ms. */
function localMidnight(dateTime) {
  const [y, m, d] = String(dateTime).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

/**
 * A Graph event as a Meeting, or null for a cancelled or declined one.
 * @returns {{ id, title, start: number, end: number, allDay: boolean, day: string|null, place: string, online: boolean,
 *   joinUrl: string|null, webLink: string|null, organizer: string, response: 'accepted'|'tentative'|'none'|'organizer', seriesId: string|null }|null}
 */
function toMeeting(event) {
  const response = (event.responseStatus && event.responseStatus.response) || 'none';
  if (event.isCancelled || response === 'declined') return null;
  const allDay = !!event.isAllDay;
  const startAt = event.start.dateTime; const endAt = event.end.dateTime;
  const who = (event.organizer && event.organizer.emailAddress) || {};
  return {
    id: event.id,
    title: event.subject || '',
    start: allDay ? localMidnight(startAt) : Date.parse(startAt + 'Z'),
    end: allDay ? localMidnight(endAt) : Date.parse(endAt + 'Z'),
    allDay,
    day: allDay ? startAt.slice(0, 10) : null,
    place: (event.location && event.location.displayName) || '',
    online: !!event.isOnlineMeeting,
    joinUrl: (event.onlineMeeting && event.onlineMeeting.joinUrl) || null,
    webLink: event.webLink || null,
    organizer: who.name || who.address || '',
    response: RESPONSES[response] || 'none',
    seriesId: event.seriesMasterId || null,
  };
}

/** The meetings in [from, to), cancelled and declined ones left out. */
async function readMeetings(g, { from, to }) {
  const path = `/me/calendarView?startDateTime=${from.toISOString()}&endDateTime=${to.toISOString()}&$select=${SELECT}&$orderby=start/dateTime&$top=100`;
  const events = await g.getAll(path, 1000);
  return events.map(toMeeting).filter(Boolean);
}

/** Local midnight of `now`'s day to the next local midnight. */
function dayBounds(now) {
  return { from: new Date(now.getFullYear(), now.getMonth(), now.getDate()), to: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) };
}

/** dayBounds, its end moved to 10 minutes past next midnight from 11:50 PM, so a just-after-midnight meeting is read in time. */
function remindBounds(now) {
  const b = dayBounds(now);
  if (now.getHours() === 23 && now.getMinutes() >= 50) b.to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 10);
  return b;
}

const byStart = (a, b) => a.start - b.start;

/** The meetings on `day`'s local day: timed ones overlapping it and all-day ones covering it; all-day first, then by start. */
function onDay(meetings, day) {
  const { from, to } = dayBounds(day);
  return meetings.filter((m) => m.start < to.getTime() && m.end > from.getTime())
    .sort((a, b) => (b.allDay - a.allDay) || byStart(a, b));
}

/** The timed meetings not ended by `now` (ms), by start. */
function stillToCome(meetings, now) {
  return meetings.filter((m) => !m.allDay && m.end > now).sort(byStart);
}

/** Whether a meeting may have a chat to open. `noChat`: Teams said it has none. */
const mayChat = (m, noChat) => m.online && !!m.joinUrl && !noChat;
/** A meeting as a page gets it: without its links, which only the host's clicks use, whether it can be joined, whether
 *  it may have a chat, and its bell ('on' | 'off' | 'seriesOff', null: none drawn). */
function meetingView(m, bell = null, noChat = false) {
  const v = Object.assign({}, m, { joinable: !!m.joinUrl, chat: mayChat(m, noChat), bell });
  delete v.joinUrl; delete v.webLink;
  return v;
}

/** The meeting chat's id (`19:meeting_…@thread.v2`) in a meetup-join link, else null. */
function chatIdFromJoinUrl(url) {
  const hit = /\/meetup-join\/([^/?#]+)/.exec(url || '');
  if (!hit) return null;
  let id;
  try { id = decodeURIComponent(hit[1]); } catch (_) { return null; }
  return /^19:meeting_[^@]+@thread\.v2$/.test(id) ? id : null;
}

module.exports = { readMeetings, toMeeting, dayBounds, remindBounds, onDay, stillToCome, chatIdFromJoinUrl, mayChat, meetingView, CALENDAR_MS };
