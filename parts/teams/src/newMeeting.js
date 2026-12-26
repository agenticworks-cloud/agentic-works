'use strict';
// A new meeting, from the Calendar tab's form (note 313, "A new meeting"): the rooms, who and what is free at a time, the
// people found as he types, and the sending. The reads and the write come first, each taking the graph from graph.js;
// createNewMeeting() answers the form's messages with them. No vscode here.
const { GraphTimeout } = require('./graph');
const { Offline } = require('./tokenStore');
const { findPeople } = require('./api');

const e = encodeURIComponent;
const ROOMS_MAX = 1000;
const AT_ONCE = 20;       // addresses asked about in one getSchedule: Graph takes 100, and answers 20 in some 1 to 4 s
const PARALLEL = 4;
const LEAST_MIN = 5;      // getSchedule's shortest time
const USED_DAYS = 60;     // the days of his calendar the rooms he uses are counted from
const ROOMS_KEPT_MS = 12 * 3600000;
const ANSWER_MS = [5000, 15000, 40000, 120000];   // after sending: when the rooms' answers are looked for
const MAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;

const NO_ANSWER = "No answer from Microsoft, so it may be made already. Send it again as it is (it isn't made twice), or look at your calendar before you change it.";
const CANT = "This sign-in can't create meetings.";

/** Whether a token's scopes let it create a meeting. One that lists none doesn't say, so no. */
const canCreate = (scopes) => (scopes || []).some((x) => /^Calendars\.ReadWrite(\.Shared)?$/.test(x));

/** The time `ms` on the clocks of `zone`, as Graph takes it: '2026-12-17T10:00:00'. */
function wallClock(ms, zone) {
  const p = {};
  for (const x of new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms))) p[x.type] = x.value;
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}

/** The meeting rooms: the directory's accounts whose names start with `prefix`. (Graph's own list of rooms needs a
 *  permission only an admin can give, Place.Read.All.) */
async function readRooms(g, prefix) {
  const filter = `startswith(displayName,'${prefix.replace(/'/g, "''")}')`;
  const all = await g.getAll(`/users?$filter=${e(filter)}&$select=displayName,mail&$top=200`, ROOMS_MAX);
  return all.filter((r) => r && r.mail && r.displayName).map((r) => ({ name: r.displayName, mail: r.mail }));
}

/** How many of these events each place named in them has had: { name: count }. One with several names them "A; B". */
function placesUsed(events) {
  const n = {};
  for (const ev of events) for (const p of String((ev && ev.location && ev.location.displayName) || '').split(';')) { const k = p.trim(); if (k) n[k] = (Object.hasOwn(n, k) ? n[k] : 0) + 1; }
  return n;
}

/** The rooms, those he meets in most first, then by name, 2 before 10. */
function byUse(rooms, used) {
  const n = (r) => (Object.hasOwn(used, r.name) ? used[r.name] : 0);
  return [...rooms].sort((a, b) => n(b) - n(a) || a.name.localeCompare(b.name, 'en', { numeric: true }));
}

const stateOf = (view) => (/2/.test(view) ? 'busy' : /3/.test(view) ? 'out' : /1/.test(view) ? 'tentative' : /^[04]+$/.test(view) ? 'free' : 'unknown');

/** Each address between two times: { address: 'free' | 'tentative' | 'busy' | 'out' | 'unknown' }. Up to AT_ONCE of them. */
async function readBusy(g, mails, start, end) {
  const at = (ms) => ({ dateTime: new Date(ms).toISOString().slice(0, 19), timeZone: 'UTC' });
  const r = await g.post('/me/calendar/getSchedule', { schedules: mails, startTime: at(start), endTime: at(end), availabilityViewInterval: Math.round((end - start) / 60000) });
  const said = new Map(((r && r.value) || []).map((x) => [String(x.scheduleId).toLowerCase(), x]));
  return Object.fromEntries(mails.map((m) => { const x = said.get(m.toLowerCase()); return [m, !x || x.error ? 'unknown' : stateOf(String(x.availabilityView || ''))]; }));
}

/** What the form sent, checked: { title, start, end, zone, people: [{ name, mail }], room: { name, mail } | null, online, key }, or null. */
function meetingIn(m) {
  const who = (x) => (x && typeof x.mail === 'string' && MAIL.test(x.mail) ? { name: String(x.name || x.mail), mail: x.mail } : null);
  if (!m || typeof m.title !== 'string' || !m.title.trim() || !Number.isFinite(m.start) || !Number.isFinite(m.end) || m.end <= m.start) return null;
  const people = (Array.isArray(m.people) ? m.people : []).map(who), room = m.room ? who(m.room) : null;
  if (people.includes(null) || (m.room && !room) || typeof m.key !== 'string' || !m.key) return null;
  return { title: m.title.trim(), start: m.start, end: m.end, zone: String(m.zone || 'UTC'), people, room, online: m.online === true, key: m.key };
}

/** Makes the meeting, and with it sends the invitations. Its times are his own zone's, or UTC's where Graph doesn't know
 *  the zone. `key` is the same when the same meeting is sent again: Graph then doesn't make a second. */
async function createMeeting(g, m) {
  const body = (zone) => {
    const at = (ms) => ({ dateTime: wallClock(ms, zone), timeZone: zone });
    const guest = (x, type) => ({ emailAddress: { address: x.mail, name: x.name }, type });
    return Object.assign({
      subject: m.title, start: at(m.start), end: at(m.end), transactionId: m.key,
      attendees: [...m.people.map((p) => guest(p, 'required')), ...(m.room ? [guest(m.room, 'resource')] : [])],
      isOnlineMeeting: m.online,
    }, m.online ? { onlineMeetingProvider: 'teamsForBusiness' } : {},
    m.room ? { location: { displayName: m.room.name, locationEmailAddress: m.room.mail, locationType: 'conferenceRoom' } } : {});
  };
  let first;
  try { first = body(m.zone); } catch (_) { first = body('UTC'); }   // a zone this computer doesn't know
  try { return await g.post('/me/events', first); } catch (err) {
    if (!(err && err.status === 400 && err.code === 'TimeZoneNotSupportedException')) throw err;
    return g.post('/me/events', body('UTC'));
  }
}

const ANSWERS = { accepted: 'accepted', declined: 'declined' };
/** An event's rooms, and what each answered: [{ name, answer: 'accepted' | 'declined' | 'waiting' }]. */
const roomsOf = (ev) => ((ev && ev.attendees) || []).filter((a) => a && a.type === 'resource')
  .map((a) => ({ name: (a.emailAddress && (a.emailAddress.name || a.emailAddress.address)) || '', answer: ANSWERS[a.status && a.status.response] || 'waiting' }));

/** The rooms of the meetings he organizes in [from, to), by event id. Only his: everyone's invitees would be some 40
 *  times the calendar's own size. */
async function readRoomAnswers(g, { from, to }) {
  const events = await g.getAll(`/me/calendarView?startDateTime=${from.toISOString()}&endDateTime=${to.toISOString()}&$filter=${e('isOrganizer eq true')}&$select=id,attendees&$top=100`, 1000);
  return new Map(events.map((ev) => [ev.id, roomsOf(ev)]));
}

/** Outlook on the web's own form for a new meeting, for a sign-in that can't create one. */
const outlookForm = (start, end) => 'https://outlook.office.com/calendar/0/deeplink/compose?path=/calendar/action/compose&rru=addevent'
  + (Number.isFinite(start) && Number.isFinite(end) ? `&startdt=${e(new Date(start).toISOString())}&enddt=${e(new Date(end).toISOString())}` : '');

/**
 * The form's host side.
 * @param o.graph           graph.js's
 * @param o.mode()          'here': this sign-in can create meetings; 'outlook': it can't; null: no calendar
 * @param o.prefix()        how the rooms' names start (teams.calendar.rooms); '': no rooms
 * @param o.account()       changes with the account: what was asked for another one is dropped
 * @param o.me()            the id of the one signed in
 * @param o.openOutside(url)
 * @param o.changed()       a meeting was made, or a room answered: the calendar is read again
 * @param o.refused()       Graph said this sign-in can't create meetings
 * @param o.warn(text)
 */
function createNewMeeting({ graph: g, mode, prefix, account, me, openOutside, changed, refused, warn, log = () => {}, now = Date.now, timers = { set: setTimeout, clear: clearTimeout } }) {
  let rooms = null;     // { account, prefix, at, list: a promise }
  let asked = 0;        // the newest question of who is free: an older one's batches stop
  const waits = new Set();

  function roomList() {
    const p = prefix(), a = account();
    if (!rooms || rooms.account !== a || rooms.prefix !== p || now() - rooms.at > ROOMS_KEPT_MS) {
      const from = new Date(now() - USED_DAYS * 86400000).toISOString(), to = new Date(now()).toISOString();
      const used = g.getAll(`/me/calendarView?startDateTime=${from}&endDateTime=${to}&$select=location&$top=100`, 1000).then(placesUsed, (err) => { log(err); return {}; });
      const kept = { account: a, prefix: p, at: now(), list: Promise.all([readRooms(g, p), used]).then(([list, n]) => byUse(list, n)) };
      kept.list.catch(() => { if (rooms === kept) rooms = null; });   // asked again with the next form
      rooms = kept;
    }
    return rooms.list;
  }

  async function sendRooms(post) {
    if (!prefix()) return post({ type: 'rooms', rooms: null });
    const a = account();
    try { const list = await roomList(); if (a === account()) post({ type: 'rooms', rooms: list, prefix: prefix() }); } catch (err) {
      log(err); if (a === account()) post({ type: 'rooms', rooms: [], prefix: prefix(), error: "Couldn't read the rooms." });
    }
  }

  async function sendBusy(m, post) {
    const mails = (Array.isArray(m.mails) ? m.mails : []).filter((x) => typeof x === 'string' && MAIL.test(x)).slice(0, ROOMS_MAX);
    const n = ++asked, a = account(), batches = [];
    if (!(m.end - m.start >= LEAST_MIN * 60000)) return;
    for (let i = 0; i < mails.length; i += AT_ONCE) batches.push(mails.slice(i, i + AT_ONCE));
    const run = async () => {
      while (batches.length && n === asked) {
        const some = batches.shift();
        let states;
        try { states = await readBusy(g, some, m.start, m.end); } catch (err) { log(err); states = Object.fromEntries(some.map((x) => [x, 'unknown'])); }
        if (n === asked && a === account()) post({ type: 'busy', n: m.n, states });
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, run));
  }

  async function sendPeople(m, post) {
    const q = String(m.query || '').trim(), p = prefix(), a = account();
    if (q.length < 2) return;
    let people = [];
    try {
      people = (await findPeople(g, q)).filter((x) => x.mail && x.id !== me() && !(p && String(x.displayName || '').startsWith(p)))
        .map((x) => ({ name: x.displayName || x.mail, mail: x.mail }));
    } catch (err) { log(err); }
    if (a === account()) post({ type: 'people', query: m.query, people });
  }

  /** The rooms of a meeting just sent, looked at a few times until each has answered. */
  function watch(id, title, i = 0) {
    const a = account();
    const t = timers.set(async () => {
      waits.delete(t);
      if (a !== account()) return;
      let list = null;
      try { list = roomsOf(await g.get(`/me/events/${e(id)}?$select=attendees`)); } catch (err) { log(err); if (err && err.status === 404) return; }
      if (a !== account()) return;
      if (list && !list.some((r) => r.answer === 'waiting')) {
        for (const r of list) if (r.answer === 'declined') warn(`${r.name} declined “${title}”. The meeting stands, without that room.`);
        changed();
      } else if (i + 1 < ANSWER_MS.length) watch(id, title, i + 1);
    }, ANSWER_MS[i] - (i ? ANSWER_MS[i - 1] : 0));
    waits.add(t);
  }

  async function send(raw, post) {
    const m = meetingIn(raw), a = account(), said = (error) => { if (a === account()) post({ type: 'sent', key: raw && raw.key, error }); };
    if (!m) return said("That can't be sent as it is.");
    if (mode() !== 'here') return said(CANT);
    let made = null;
    try { made = await createMeeting(g, m); } catch (err) {
      log(err);
      if (err instanceof GraphTimeout || err instanceof Offline || (err && err.status >= 500)) return said(NO_ANSWER);
      if (err && err.status === 403) { said(CANT); return refused(); }
      if (err && err.status === 429) return said('Microsoft is busy. Try again in a minute.');
      // 409: this one was made the first time it was sent
      if (!(err && err.status === 409)) return said(`Microsoft didn't take it: ${(err && err.message) || err}`);
    }
    said(null);
    if (a !== account()) return;
    changed();
    if (m.room && made && made.id) watch(made.id, m.title);
  }

  return {
    mode,
    /** A message of the page's; false: not one of the form's. */
    receive(m, post) {
      if (m.type === 'newInOutlook') return openOutside(outlookForm(m.start, m.end));
      if (!['rooms', 'busy', 'findPeople', 'send'].includes(m.type)) return false;
      if (m.type === 'send') return send(m.meeting, post);
      if (mode() !== 'here') return undefined;
      return m.type === 'rooms' ? sendRooms(post) : m.type === 'busy' ? sendBusy(m, post) : sendPeople(m, post);
    },
    dispose() { asked++; for (const t of waits) timers.clear(t); waits.clear(); },
  };
}

module.exports = { createNewMeeting, canCreate, wallClock, readRooms, placesUsed, byUse, readBusy, meetingIn, createMeeting, readRoomAnswers, outlookForm, NO_ANSWER, CANT };
