'use strict';
// A new meeting's host side (note 313, "A new meeting"), with a fake Graph: made-up rooms and people.
const test = require('node:test'); const assert = require('node:assert');
const { createGraph, GraphError, GraphTimeout } = require('../src/graph');
const { Offline } = require('../src/tokenStore');
const N = require('../src/newMeeting');

const START = Date.UTC(2026, 11, 17, 18), END = START + 45 * 60000;   // 10:00 to 10:45 in Los Angeles
const settle = (ms = 10) => new Promise((r) => setTimeout(r, ms));
const query = (path) => new URLSearchParams(path.slice(path.indexOf('?')));
const DRAFT = { title: ' Plan ', start: START, end: END, zone: 'America/Los_Angeles', people: [{ name: 'Ben Doe', mail: 'ben@example.com' }], room: { name: 'Room-2 Elm', mail: 'elm@example.com' }, online: true, key: 'k1' };

/** A graph of answers by path: o.get(path), o.post(path, body), either may throw. */
function fake(o = {}) {
  const calls = [];
  const run = (method, fn) => async (path, body) => { calls.push({ method, path, body }); return fn ? fn(path, body) : { value: [] }; };
  return { calls, get: run('GET', o.get), post: run('POST', o.post), getAll: async (path, max) => { calls.push({ method: 'GET', path, max }); const r = o.get ? await o.get(path) : { value: [] }; return r.value; } };
}

test('canCreate: a token that lists Calendars.ReadWrite; not a read-only one, nor one that lists nothing', () => {
  assert.deepStrictEqual([['Calendars.Read', 'Calendars.ReadWrite'], ['Calendars.ReadWrite.Shared'], ['Calendars.Read'], ['Calendars.ReadBasic'], [], undefined].map(N.canCreate), [true, true, false, false, false, false]);
});

test('wallClock: the time on a zone\'s clocks, summer and winter, and midnight as 00', () => {
  assert.strictEqual(N.wallClock(START, 'America/Los_Angeles'), '2026-12-17T10:00:00');
  assert.strictEqual(N.wallClock(Date.UTC(2026, 6, 1, 17, 5), 'America/Los_Angeles'), '2026-07-01T10:05:00');
  assert.strictEqual(N.wallClock(Date.UTC(2026, 11, 17, 8), 'America/Los_Angeles'), '2026-12-17T00:00:00');
  assert.strictEqual(N.wallClock(START, 'Asia/Kolkata'), '2026-12-17T23:30:00');
});

test('readRooms: the accounts whose names start so, a quote in it doubled; one without an address is left out', async () => {
  const g = fake({ get: () => ({ value: [{ displayName: "Room-'A", mail: 'a@example.com' }, { displayName: 'Room-B', mail: null }] }) });
  assert.deepStrictEqual(await N.readRooms(g, "Room-'"), [{ name: "Room-'A", mail: 'a@example.com' }]);
  assert.strictEqual(query(g.calls[0].path).get('$filter'), "startswith(displayName,'Room-''')");
});

test('rooms he uses most come first, then by name with 2 before 10', () => {
  const used = N.placesUsed([{ location: { displayName: 'Online; Room-10 Oak' } }, { location: { displayName: 'Room-10 Oak' } }, { location: { displayName: 'Room-3 Fir' } }, { location: null }, null]);
  assert.deepStrictEqual(used, { Online: 1, 'Room-10 Oak': 2, 'Room-3 Fir': 1 });
  const rooms = ['Room-10 Ash', 'Room-2 Elm', 'Room-3 Fir', 'Room-10 Oak', 'constructor'].map((name) => ({ name, mail: 'x' }));
  assert.deepStrictEqual(N.byUse(rooms, used).map((r) => r.name), ['Room-10 Oak', 'Room-3 Fir', 'constructor', 'Room-2 Elm', 'Room-10 Ash']);
});

test('readBusy: one interval as long as the meeting; each state; an address it refuses or leaves out is unknown', async () => {
  const views = { 'free@example.com': '0', 'else@example.com': '4', 'maybe@example.com': '1', 'busy@example.com': '2', 'out@example.com': '3', 'Case@example.com': '0' };
  const g = fake({ post: (_, b) => ({ value: b.schedules.filter((m) => m !== 'left@example.com').map((m) => (views[m] ? { scheduleId: m.toLowerCase(), availabilityView: views[m] } : { scheduleId: m, error: { message: 'no' } })) }) });
  const mails = [...Object.keys(views), 'no@example.com', 'left@example.com'];
  assert.deepStrictEqual(await N.readBusy(g, mails, START, END), { 'free@example.com': 'free', 'else@example.com': 'free', 'maybe@example.com': 'tentative', 'busy@example.com': 'busy', 'out@example.com': 'out', 'Case@example.com': 'free', 'no@example.com': 'unknown', 'left@example.com': 'unknown' });
  assert.deepStrictEqual(g.calls[0], { method: 'POST', path: '/me/calendar/getSchedule', body: { schedules: mails, startTime: { dateTime: '2026-12-17T18:00:00', timeZone: 'UTC' }, endTime: { dateTime: '2026-12-17T18:45:00', timeZone: 'UTC' }, availabilityViewInterval: 45 } });
});

test('meetingIn: what the page sends is checked', () => {
  assert.deepStrictEqual(N.meetingIn(DRAFT), { ...DRAFT, title: 'Plan' });
  assert.strictEqual(N.meetingIn({ ...DRAFT, room: null }).room, null);
  for (const bad of [null, { ...DRAFT, title: ' ' }, { ...DRAFT, end: START }, { ...DRAFT, start: 'x' }, { ...DRAFT, key: '' }, { ...DRAFT, people: [{ name: 'x', mail: 'not one' }] }, { ...DRAFT, people: [...DRAFT.people, null] }, { ...DRAFT, room: { name: 'x' } }]) assert.strictEqual(N.meetingIn(bad), null, JSON.stringify(bad));
});

test('createMeeting: in his zone, people required, the room a resource and the place; a Teams link only when asked', async () => {
  const g = fake({ post: () => ({ id: 'e1' }) });
  await N.createMeeting(g, N.meetingIn(DRAFT));
  assert.deepStrictEqual(g.calls, [{ method: 'POST', path: '/me/events', body: {
    subject: 'Plan', start: { dateTime: '2026-12-17T10:00:00', timeZone: 'America/Los_Angeles' }, end: { dateTime: '2026-12-17T10:45:00', timeZone: 'America/Los_Angeles' }, transactionId: 'k1',
    attendees: [{ emailAddress: { address: 'ben@example.com', name: 'Ben Doe' }, type: 'required' }, { emailAddress: { address: 'elm@example.com', name: 'Room-2 Elm' }, type: 'resource' }],
    isOnlineMeeting: true, onlineMeetingProvider: 'teamsForBusiness', location: { displayName: 'Room-2 Elm', locationEmailAddress: 'elm@example.com', locationType: 'conferenceRoom' } } }]);
  await N.createMeeting(g, N.meetingIn({ ...DRAFT, people: [], room: null, online: false }));
  const b = g.calls[1].body;
  assert.deepStrictEqual([b.attendees, b.isOnlineMeeting, 'onlineMeetingProvider' in b, 'location' in b], [[], false, false, false]);
  await N.createMeeting(g, N.meetingIn({ ...DRAFT, people: [...DRAFT.people, { name: 'Cy Roe', mail: 'cy@example.org' }] }));
  assert.deepStrictEqual(g.calls[2].body.attendees.map((a) => a.emailAddress.address), ['ben@example.com', 'cy@example.org', 'elm@example.com'], 'everyone added is invited');
});

test('createMeeting: a zone Graph or this computer doesn\'t know goes as UTC; another refusal is not tried again', async () => {
  let refusal = new GraphError(400, 'TimeZoneNotSupportedException', 'no');
  const g = fake({ post: (_, b) => { if (b.start.timeZone !== 'UTC') throw refusal; return { id: 'e' }; } });
  await N.createMeeting(g, N.meetingIn(DRAFT));
  assert.deepStrictEqual(g.calls.map((c) => [c.body.start, c.body.transactionId]), [[{ dateTime: '2026-12-17T10:00:00', timeZone: 'America/Los_Angeles' }, 'k1'], [{ dateTime: '2026-12-17T18:00:00', timeZone: 'UTC' }, 'k1']]);
  await N.createMeeting(g, N.meetingIn({ ...DRAFT, zone: 'No/Where' }));
  assert.strictEqual(g.calls.at(-1).body.start.timeZone, 'UTC');
  refusal = new GraphError(400, 'ErrorInvalidRequest', 'bad'); const n = g.calls.length;
  await assert.rejects(N.createMeeting(g, N.meetingIn(DRAFT)), /bad/); assert.strictEqual(g.calls.length, n + 1);
});

test('readRoomAnswers: only his own meetings; a room\'s answer, or that it is waited for; people are left out', async () => {
  const room = (name, response) => ({ type: 'resource', emailAddress: { name }, status: { response } });
  const g = fake({ get: () => ({ value: [{ id: 'a', attendees: [room('Elm', 'accepted'), room('Oak', 'declined'), room('Fir', 'none'), { type: 'required', emailAddress: { name: 'Ben Doe' }, status: { response: 'none' } }] }, { id: 'b' }] }) });
  const r = await N.readRoomAnswers(g, { from: new Date(START), to: new Date(END) });
  assert.deepStrictEqual([...r], [['a', [{ name: 'Elm', answer: 'accepted' }, { name: 'Oak', answer: 'declined' }, { name: 'Fir', answer: 'waiting' }]], ['b', []]]);
  assert.strictEqual(query(g.calls[0].path).get('$filter'), 'isOrganizer eq true');
});

// ---- the form's messages
function form(o = {}) {
  const h = { mode: 'here', prefix: 'Room-', account: 1, now: START, posted: [], opened: [], warned: [], changed: 0, refused: 0, timers: [] };
  h.g = fake(o);
  h.m = N.createNewMeeting({ graph: h.g, mode: () => h.mode, prefix: () => h.prefix, account: () => h.account, me: () => 'me', now: () => h.now, openOutside: (u) => { h.opened.push(u); },
    changed: () => { h.changed++; }, refused: () => { h.refused++; }, warn: (t) => h.warned.push(t),
    timers: { set: (fn, ms) => { const t = { fn, ms }; h.timers.push(t); return t; }, clear: (t) => { h.timers = h.timers.filter((x) => x !== t); } } });
  h.say = (m) => h.m.receive(m, (x) => h.posted.push(x));
  h.tick = async () => { const t = h.timers.shift(); await t.fn(); return t.ms; };
  return h;
}
const roomAnswers = (...states) => ({ attendees: states.map((response, i) => ({ type: 'resource', emailAddress: { name: 'Room-' + i }, status: { response } })) });

test('rooms: none without the setting; read once, with those of his last 60 days first; again after a failure or for another account', async () => {
  let fail = false;
  const h = form({ get: (p) => { if (fail && p.startsWith('/users')) throw new GraphError(500); return { value: p.startsWith('/users') ? [{ displayName: 'Room-1', mail: 'r1@example.com' }, { displayName: 'Room-2', mail: 'r2@example.com' }] : [{ location: { displayName: 'Room-2' } }] }; } });
  h.prefix = ''; await h.say({ type: 'rooms' }); assert.deepStrictEqual([h.posted.pop(), h.g.calls.length], [{ type: 'rooms', rooms: null }, 0]);
  h.prefix = 'Room-'; await h.say({ type: 'rooms' });
  assert.deepStrictEqual(h.posted.pop(), { type: 'rooms', rooms: [{ name: 'Room-2', mail: 'r2@example.com' }, { name: 'Room-1', mail: 'r1@example.com' }], prefix: 'Room-' });
  const cal = query(h.g.calls.find((c) => c.path.startsWith('/me/calendarView')).path);
  assert.deepStrictEqual([cal.get('startDateTime'), cal.get('endDateTime')], [new Date(START - 60 * 86400000).toISOString(), new Date(START).toISOString()]);
  await h.say({ type: 'rooms' }); assert.strictEqual(h.g.calls.length, 2, 'kept');
  h.now += 13 * 3600000; await h.say({ type: 'rooms' }); assert.strictEqual(h.g.calls.length, 4, 'read again after half a day');
  h.account = 2; fail = true; h.posted.length = 0; await h.say({ type: 'rooms' });
  assert.deepStrictEqual(h.posted.pop(), { type: 'rooms', rooms: [], prefix: 'Room-', error: "Couldn't read the rooms." });
  fail = false; await h.say({ type: 'rooms' }); assert.strictEqual(h.posted.pop().rooms.length, 2);
});

test('rooms: his calendar out of reach only costs the order', async () => {
  const h = form({ get: (p) => { if (p.startsWith('/me/calendarView')) throw new GraphError(500); return { value: [{ displayName: 'Room-1', mail: 'r1@example.com' }] }; } });
  await h.say({ type: 'rooms' }); assert.deepStrictEqual(h.posted.pop().rooms, [{ name: 'Room-1', mail: 'r1@example.com' }]);
});

test('busy: 20 at a time, 4 at once, in the order asked; a newer question stops the older', async () => {
  const waiting = [];
  const h = form({ post: (_, b) => new Promise((ok) => waiting.push({ mails: b.schedules, ok: () => ok({ value: b.schedules.map((m) => ({ scheduleId: m, availabilityView: '0' })) }) })) });
  const mails = Array.from({ length: 101 }, (_, i) => `r${i}@example.com`);
  h.say({ type: 'busy', n: 1, start: START, end: END, mails }); await settle();
  assert.deepStrictEqual(waiting.map((w) => [w.mails[0], w.mails.length]), [['r0@example.com', 20], ['r20@example.com', 20], ['r40@example.com', 20], ['r60@example.com', 20]]);
  waiting[0].ok(); await settle();
  assert.deepStrictEqual([h.posted.length, h.posted[0].n, Object.keys(h.posted[0].states).length, waiting.length], [1, 1, 20, 5]);
  h.say({ type: 'busy', n: 2, start: START, end: END, mails: ['x@example.com', 'not an address', 7] }); await settle();
  assert.deepStrictEqual(waiting.at(-1).mails, ['x@example.com']);
  for (const w of waiting) w.ok(); await settle();
  assert.deepStrictEqual([h.posted.length, h.posted[1].n, waiting.length], [2, 2, 6], 'nothing more of the first, posted or asked');
});

test('busy: a failed read is unknown, the rest goes on; under 5 minutes asks nothing', async () => {
  let n = 0;
  const h = form({ post: (_, b) => { if (n++ === 0) throw new GraphError(429); return { value: b.schedules.map((m) => ({ scheduleId: m, availabilityView: '2' })) }; } });
  await h.say({ type: 'busy', n: 1, start: START, end: END, mails: Array.from({ length: 21 }, (_, i) => `r${i}@example.com`) });
  assert.deepStrictEqual(h.posted.map((p) => [Object.values(p.states)[0], Object.keys(p.states).length]).sort(), [['busy', 1], ['unknown', 20]]);
  await h.say({ type: 'busy', n: 2, start: START, end: START + 4 * 60000, mails: ['a@example.com'] }); assert.strictEqual(n, 2);
});

test('findPeople: not himself, a room, or one without an address; two letters at least', async () => {
  const h = form({ get: () => ({ value: [{ id: 'me', displayName: 'Ann Sample', mail: 'ann@example.com' }, { id: 'b', displayName: 'Ben Doe', mail: 'ben@example.com' }, { id: 'r', displayName: 'Room-B', mail: 'b@example.com' }, { id: 'n', displayName: 'No Mail', mail: null }] }) });
  await h.say({ type: 'findPeople', query: 'be' }); assert.deepStrictEqual(h.posted, [{ type: 'people', query: 'be', people: [{ name: 'Ben Doe', mail: 'ben@example.com' }] }]);
  await h.say({ type: 'findPeople', query: 'b' }); assert.strictEqual(h.g.calls.length, 1);
  h.prefix = ''; await h.say({ type: 'findPeople', query: 'be' }); assert.deepStrictEqual(h.posted.at(-1).people.map((p) => p.name), ['Ben Doe', 'Room-B'], 'without the setting nobody is taken for a room');
});

test('send: made, said, the calendar read again, and the room watched until it answers', async () => {
  let answer = roomAnswers('none');
  const h = form({ post: () => ({ id: 'e/1' }), get: () => answer });
  await h.say({ type: 'send', meeting: DRAFT });
  assert.deepStrictEqual([h.posted, h.changed, h.timers.length], [[{ type: 'sent', key: 'k1', error: null }], 1, 1]);
  assert.strictEqual(await h.tick(), 5000); assert.strictEqual(h.g.calls.at(-1).path, '/me/events/e%2F1?$select=attendees');
  assert.deepStrictEqual([h.changed, h.timers.length], [1, 1]);
  answer = roomAnswers('accepted'); assert.strictEqual(await h.tick(), 10000);
  assert.deepStrictEqual([h.changed, h.timers.length, h.warned], [2, 0, []]);
});

test('send: a room that declines is told; one that never answers is left after the fourth look', async () => {
  const h = form({ post: () => ({ id: 'e' }), get: () => roomAnswers('declined') });
  await h.say({ type: 'send', meeting: DRAFT }); await h.tick();
  assert.deepStrictEqual(h.warned, ['Room-0 declined “Plan”. The meeting stands, without that room.']);
  const k = form({ post: () => ({ id: 'e' }), get: () => roomAnswers('none') });
  await k.say({ type: 'send', meeting: DRAFT }); const ms = []; while (k.timers.length) ms.push(await k.tick());
  assert.deepStrictEqual([ms, k.changed, k.warned], [[5000, 10000, 25000, 80000], 1, []]);
  // no room: nothing to watch; another account since: nothing said or looked at
  const n = form({ post: () => ({ id: 'e' }) }); await n.say({ type: 'send', meeting: { ...DRAFT, room: null } }); assert.strictEqual(n.timers.length, 0);
  const a = form({ post: () => ({ id: 'e' }), get: () => roomAnswers('declined') }); await a.say({ type: 'send', meeting: DRAFT }); a.account = 2; const calls = a.g.calls.length; await a.tick();
  assert.deepStrictEqual([a.warned, a.g.calls.length], [[], calls]);
  const gone = form({ post: () => ({ id: 'e' }), get: () => { throw new GraphError(404); } }); await gone.say({ type: 'send', meeting: DRAFT }); await gone.tick(); assert.strictEqual(gone.timers.length, 0, 'deleted since');
  const d = form({ post: () => ({ id: 'e' }) }); await d.say({ type: 'send', meeting: DRAFT }); d.m.dispose(); assert.strictEqual(d.timers.length, 0);
  let down = true; const late = form({ post: () => ({ id: 'e' }), get: () => { if (down) throw new GraphError(500); return roomAnswers('declined'); } });
  await late.say({ type: 'send', meeting: DRAFT }); await late.tick(); down = false; await late.tick(); assert.strictEqual(late.warned.length, 1, 'a look that fails is only that one');
});

test('send: what went wrong, in words; one made the first time counts as sent', async () => {
  for (const [err, said, refused] of [[new GraphTimeout(), N.NO_ANSWER, 0], [new Offline(), N.NO_ANSWER, 0], [new GraphError(503), N.NO_ANSWER, 0], [new GraphError(403), N.CANT, 1],
    [new GraphError(429), 'Microsoft is busy. Try again in a minute.', 0], [new GraphError(400, 'X', 'Bad room'), "Microsoft didn't take it: Bad room", 0], [new GraphError(409), null, 0]]) {
    const h = form({ post: () => { throw err; } }); await h.say({ type: 'send', meeting: DRAFT });
    assert.deepStrictEqual([h.posted, h.refused, h.changed, h.timers.length], [[{ type: 'sent', key: 'k1', error: said }], refused, said ? 0 : 1, 0], String(err && err.message));
  }
  const h = form(); await h.say({ type: 'send', meeting: { ...DRAFT, title: '' } }); assert.deepStrictEqual([h.posted[0].error, h.g.calls.length], ["That can't be sent as it is.", 0]);
  h.mode = 'outlook'; await h.say({ type: 'send', meeting: DRAFT }); assert.deepStrictEqual([h.posted[1].error, h.g.calls.length], [N.CANT, 0]);
  await h.say({ type: 'rooms' }); assert.strictEqual(h.g.calls.length, 0, 'nor anything read');
});

test('another account while something is read: nothing of the first one\'s is posted, nor watched', async () => {
  const h = form({ get: () => { h.account++; return { value: [{ id: 'b', displayName: 'Ben Doe', mail: 'ben@example.com' }] }; }, post: (p) => { h.account++; return p === '/me/events' ? { id: 'e' } : { value: [] }; } });
  await h.say({ type: 'rooms' }); await h.say({ type: 'findPeople', query: 'be' }); await h.say({ type: 'busy', n: 1, start: START, end: END, mails: ['a@example.com'] });
  assert.deepStrictEqual([h.posted, h.g.calls.length], [[], 4]);
  const w = form({ post: () => ({ id: 'e' }), get: () => { w.account++; return roomAnswers('declined'); } }); await w.say({ type: 'send', meeting: DRAFT }); await w.tick();
  assert.deepStrictEqual([w.warned, w.changed], [[], 1]);
});

test('the setting changed: the rooms are read again', async () => {
  const h = form(); await h.say({ type: 'rooms' }); h.prefix = 'Hall-'; await h.say({ type: 'rooms' });
  assert.deepStrictEqual(h.g.calls.filter((c) => c.path.startsWith('/users')).map((c) => query(c.path).get('$filter')), ["startswith(displayName,'Room-')", "startswith(displayName,'Hall-')"]);
});

test('another account while it is sent: nothing told to the page', async () => {
  const h = form({ post: () => { h.account = 2; return { id: 'e' }; } }); await h.say({ type: 'send', meeting: DRAFT });
  assert.deepStrictEqual([h.posted, h.changed, h.timers.length], [[], 0, 0]);
});

test("Outlook's own form, with the time; and a message that isn't the form's", async () => {
  const h = form(); await h.say({ type: 'newInOutlook', start: START, end: END });
  const u = new URL(h.opened[0]); assert.deepStrictEqual([u.origin, u.searchParams.get('startdt'), u.searchParams.get('enddt')], ['https://outlook.office.com', '2026-12-17T18:00:00.000Z', '2026-12-17T18:45:00.000Z']);
  assert.ok(!N.outlookForm('x', null).includes('startdt')); assert.strictEqual(h.say({ type: 'ready' }), false);
});

test("through graph.js: a busy answer's body, and a made meeting's id", async () => {
  const seen = [];
  const g = createGraph({ tokens: { accessToken: async () => 't', refresh: async () => 't' }, fetch: async (url, i) => { seen.push([i.method, new URL(url).pathname]); return new Response(JSON.stringify({ id: 'e9' }), { status: 201 }); } });
  assert.deepStrictEqual([await N.createMeeting(g, N.meetingIn(DRAFT)), seen], [{ id: 'e9' }, [['POST', '/v1.0/me/events']]]);
});
