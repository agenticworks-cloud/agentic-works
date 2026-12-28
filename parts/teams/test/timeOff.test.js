'use strict';
// Time off's host side (note 314), with a made-up company program, a fake Graph and a memento.
const test = require('node:test'); const assert = require('node:assert');
const { GraphError } = require('../src/graph');
const { createTimeOff, questionIn, LOOK_MS } = require('../src/timeOff');

const settle = () => new Promise((r) => setTimeout(r, 5));
const NOW = new Date(2026, 11, 17, 10).getTime();
const HOLIDAYS = [{ year: 2026, url: 'https://hr.example.com/2026', locations: [{ name: 'Italy', days: [{ day: '2026-06-29', name: 'Patron Saints', note: 'Rome only' }] }] }];
const VACATION = { id: '7', type: 'Vacation', from: '2026-12-21', to: '2026-12-22', status: 'approved', said: 'Approved' };
const ASKED = { from: '2027-01-04', to: '2027-01-05', kind: 'Vacation', message: ' Away ', hours: null };
const LINE = 'You are requesting 2 days.';
const FILED = ['info', "Filed, waiting for approval. You'll be told.", 'Open Calendar'];

/** What the host side is made with. o.answers: the program's, by question, over those of a program that takes everything. */
function make(o = {}) {
  const kept = new Map(Object.entries(o.state || {})), h = { asked: [], posted: [], graph: [], said: [], changed: 0, now: NOW, yes: true, list: [VACATION], can: true, me: 'ann' };
  const answers = {
    kept: () => ({ ok: true, holidays: HOLIDAYS, fresh: true, signedIn: true }), holidays: () => ({ ok: true, holidays: [...HOLIDAYS, { year: 2027, url: 'https://hr.example.com/2027', locations: [] }] }),
    list: () => ({ ok: true, requests: h.list }), types: () => ({ ok: true, types: [{ name: 'Vacation', left: '3 days available' }] }), signIn: () => ({ ok: true }),
    request: (q) => (q.confirm ? { ok: true, id: '900', done: 'Filed: 900.' } : { ok: true, line: LINE, left: '3', already: ['7: Vacation'] }),
    cancel: (q) => (q.confirm ? { ok: true, id: q.id, done: 'Cancelled: 7.' } : { ok: true, line: 'Cancel request 7.' }), ...o.answers,
  };
  h.answers = answers;
  h.program = { name: 'Acme HR', ask: async (q) => { h.asked.push(q); return answers[q.ask](q); } };
  const g = (method) => async (path, body) => { h.graph.push({ method, path, ...(body ? { body } : {}) }); return o.graph ? o.graph(method, path, body) : { id: 'ev1' }; };
  h.t = createTimeOff({ program: () => h.program, state: { get: (k) => kept.get(k), update: async (k, v) => { kept.set(k, JSON.parse(JSON.stringify(v))); } }, graph: { get: g('GET'), post: g('POST'), del: g('DELETE') },
    canBlock: () => h.can, me: () => h.me, ask: async (...a) => { h.said.push(['ask', ...a]); return h.yes; }, offer: async (...a) => { h.said.push(['offer', ...a]); return h.yes; },
    info: o.info || (async (...x) => { h.said.push(['info', ...x]); return !!h.press; }), openDay: (day) => h.said.push(['day', day]), warn: (x) => h.said.push(['warn', x]), openOutside: (u) => h.said.push(['open', u]), changed: () => { h.changed++; }, now: () => h.now, news: o.news });
  h.kept = kept;
  h.t.attach((m) => h.posted.push(JSON.parse(JSON.stringify(m))));
  h.last = (type = 'timeOff') => h.posted.filter((m) => m.type === type).at(-1);
  h.questions = () => h.asked.map((q) => q.ask);
  return h;
}

test('with no program the page hears that there is none, and nothing is asked', async () => {
  const h = make(); h.program = undefined; h.t.send();
  assert.deepStrictEqual(h.last(), { type: 'timeOff', name: null });
  await h.t.look(true); await h.t.receive({ type: 'timeOffTypes' });
  assert.deepStrictEqual(h.asked, []);
});

test('looking: what is kept at once, then his days off; holidays only when not looked for today; again after half an hour or when asked', async () => {
  const h = make(); assert.deepStrictEqual([h.last().name, h.last().requests], ['Acme HR', []]);
  await h.t.look();
  assert.deepStrictEqual(h.questions(), ['kept', 'list']);
  const s = h.last();
  assert.deepStrictEqual([s.connect, s.busy, s.note, s.canBlock, s.place, s.lastType], [false, '', '', true, '', '']);
  assert.deepStrictEqual(s.requests, [{ ...VACATION, hours: null }]);
  assert.deepStrictEqual(h.kept.get('chirp.timeOff.days').map((r) => r.id), ['7'], 'kept for the next start');
  assert.deepStrictEqual(s.holidays, [{ year: 2026, problem: '', link: true, locations: [{ name: 'Italy', note: '', days: [{ day: '2026-06-29', name: 'Patron Saints', note: 'Rome only' }] }] }], 'and no address in the page');
  assert.ok(h.posted.some((m) => m.busy === 'Refreshing days off…'), 'it says it is working');
  h.now += LOOK_MS - 1; await h.t.look(); assert.strictEqual(h.asked.length, 2, 'not on every show');
  h.now += 1; h.answers.kept = () => ({ ok: true, holidays: HOLIDAYS, fresh: false, signedIn: true });
  await h.t.look(); assert.deepStrictEqual(h.questions().slice(2), ['kept', 'list', 'holidays']);
  assert.deepStrictEqual(h.last().holidays.map((y) => y.year), [2026, 2027]);
  h.answers.kept = () => ({ ok: true, holidays: [{ ...HOLIDAYS[0], problem: 'no table for France' }], fresh: true, signedIn: true });
  await Promise.all([h.t.look(true), h.t.look(true)]); assert.deepStrictEqual(h.questions().slice(5), ['kept', 'list', 'holidays'], 'Refresh tries a document it could not read again; one read at a time');
  h.answers.kept = () => ({ ok: true, holidays: [...HOLIDAYS, { ...HOLIDAYS[0], year: 2027, problem: 'no table' }], fresh: true, signedIn: true });
  h.now += LOOK_MS; await h.t.look(); assert.deepStrictEqual(h.questions().slice(8), ['kept', 'list'], 'a look of its own does not');
  await h.t.look(true); assert.deepStrictEqual(h.questions().slice(10), ['kept', 'list', 'holidays'], 'whichever year it is');
});

test('the days off last read show before the program answers', () => {
  const h = make({ state: { 'chirp.timeOff.days': [VACATION], 'chirp.timeOff.place': 'Italy' } });
  assert.deepStrictEqual([h.last().requests.map((r) => r.id), h.last().place], [['7'], 'Italy']);
});

test('what is not well formed in an answer is left out', async () => {
  const h = make(); h.list = [VACATION, null, { ...VACATION, id: 8 }, { ...VACATION, from: 'soon' }, { ...VACATION, to: '2026-12-01' }, { id: '9', from: '2026-12-28', to: '2026-12-28', status: 'maybe', hours: 4 }];
  h.answers.kept = () => ({ ok: true, fresh: true, holidays: [null, { year: '2026' }, { year: 2026, url: 'file:///etc/passwd', locations: [{}, { name: 'Italy', days: [{ day: 'x', name: 'y' }, { day: '2026-01-01' }] }] }] });
  await h.t.look();
  assert.deepStrictEqual(h.last().requests.map((r) => [r.id, r.type, r.status, r.hours]), [['7', 'Vacation', 'approved', null], ['9', 'Time off', 'other', 4]]);
  assert.deepStrictEqual(h.last().holidays, [{ year: 2026, problem: '', link: false, locations: [{ name: 'Italy', note: '', days: [] }] }]);
});

test('not signed in: Connect, and nothing opened by itself; signing in then reads; a closed window says nothing', async () => {
  const h = make({ answers: { kept: () => ({ ok: true, holidays: [], signedIn: false }) } });
  await h.t.look(); assert.deepStrictEqual([h.questions(), h.last().connect, h.last().note], [['kept'], true, '']);
  h.answers.signIn = () => ({ ok: false, error: 'the window was closed', closed: true });
  await h.t.receive({ type: 'timeOffConnect' }); assert.deepStrictEqual([h.said, h.last().connect, h.last().busy], [[], true, '']);
  h.answers.signIn = () => ({ ok: false, error: 'not from here' });
  await h.t.receive({ type: 'timeOffConnect' }); assert.deepStrictEqual(h.said, [['warn', 'not from here']]);
  h.answers.signIn = () => ({ ok: true }); h.answers.kept = () => ({ ok: true, holidays: HOLIDAYS, fresh: true, signedIn: true });
  await h.t.receive({ type: 'timeOffConnect' }); assert.deepStrictEqual([h.questions().slice(-3), h.last().connect, h.last().requests.length], [['signIn', 'kept', 'list'], false, 1]);
});

test('a sign-in that ended brings Connect back; another failure is a note, and what was shown stays', async () => {
  const h = make(); await h.t.look();
  h.answers.list = () => ({ ok: false, error: 'no network' }); await h.t.look(true);
  assert.deepStrictEqual([h.last().note, h.last().connect, h.last().requests.length], ["Couldn't refresh your days off: no network", false, 1]);
  h.answers.list = () => ({ ok: false, error: 'signed out', signIn: true }); await h.t.look(true);
  assert.deepStrictEqual([h.last().note, h.last().connect, h.last().requests.length], ['', true, 1]);
});

test('questionIn: what the page sends is checked', () => {
  assert.deepStrictEqual(questionIn(ASKED), { from: '2027-01-04', to: '2027-01-05', type: 'Vacation', message: 'Away' });
  assert.deepStrictEqual(questionIn({ ...ASKED, to: ASKED.from, message: '', hours: 2.5 }), { from: '2027-01-04', to: '2027-01-04', type: 'Vacation', hours: '2.5' });
  for (const bad of [null, { ...ASKED, from: 'x' }, { ...ASKED, to: '2027-01-01' }, { ...ASKED, kind: '' }, { ...ASKED, hours: 4 }, { ...ASKED, to: ASKED.from, hours: -1 }]) assert.strictEqual(questionIn(bad), null, JSON.stringify(bad));
});

test('review asks and files nothing; its line goes back with the number it was asked under', async () => {
  const h = make(); await h.t.receive({ type: 'timeOffReview', n: 5, request: ASKED });
  assert.deepStrictEqual(h.asked, [{ ask: 'request', from: '2027-01-04', to: '2027-01-05', type: 'Vacation', message: 'Away' }]);
  assert.deepStrictEqual(h.last('timeOffLine'), { type: 'timeOffLine', n: 5, line: LINE, already: ['7: Vacation'] });
  h.answers.request = () => ({ ok: true }); await h.t.receive({ type: 'timeOffReview', n: 6, request: ASKED });
  assert.match(h.last('timeOffLine').error, /didn't say what would be requested/);
  assert.deepStrictEqual(h.graph, []);
});

test('submit gives the line back, shows it waiting, and marks him out of office all day in his own calendar', async () => {
  const h = make(); await h.t.look(); h.list = [VACATION, { ...VACATION, id: '900', from: '2027-01-04', to: '2027-01-05', status: 'pending' }];
  await h.t.receive({ type: 'timeOffSubmit', n: 6, request: ASKED, confirm: LINE, block: { zone: 'Asia/Kolkata' } });
  assert.deepStrictEqual(h.asked.filter((q) => q.ask === 'request'), [{ ask: 'request', from: '2027-01-04', to: '2027-01-05', type: 'Vacation', message: 'Away', confirm: LINE }], 'once');
  assert.deepStrictEqual([h.last('timeOffFiled'), h.said, h.last().requests.map((r) => [r.id, r.status])], [{ type: 'timeOffFiled', n: 6 }, [FILED], [['7', 'approved'], ['900', 'pending']]]);
  assert.deepStrictEqual(h.graph, [{ method: 'POST', path: '/me/events', body: { subject: 'Out of office', showAs: 'oof', isReminderOn: false, isAllDay: true, transactionId: 'time-off-900',
    start: { dateTime: '2027-01-04T00:00:00', timeZone: 'Asia/Kolkata' }, end: { dateTime: '2027-01-06T00:00:00', timeZone: 'Asia/Kolkata' } } }], 'no one invited, nothing of what it is');
  assert.deepStrictEqual([h.changed, h.t.covers('ev1'), h.t.isBlock('ev1'), h.t.covers('else'), h.t.isBlock('else'), h.last().lastType], [1, true, true, false, false, 'Vacation']);
});

test('hours: the entry is for those he picked, and stays drawn beside the day off', async () => {
  const h = make(), start = Date.UTC(2027, 0, 4, 21), one = { ...ASKED, to: ASKED.from, hours: 4 };
  h.list = [{ ...VACATION, id: '900', from: ASKED.from, to: ASKED.from, hours: 4 }];
  await h.t.receive({ type: 'timeOffSubmit', n: 1, request: one, confirm: LINE, block: { zone: 'America/Los_Angeles', start, end: start + 4 * 3600000 } });
  const { body } = h.graph[0];
  assert.deepStrictEqual([body.isAllDay, body.start, body.end], [false, { dateTime: '2027-01-04T13:00:00', timeZone: 'America/Los_Angeles' }, { dateTime: '2027-01-04T17:00:00', timeZone: 'America/Los_Angeles' }]);
  assert.deepStrictEqual([h.t.covers('ev1'), h.t.isBlock('ev1')], [false, true]);
});

test('no entry when he unticked it; one that can\'t be made is said, the request filed all the same', async () => {
  const h = make(); await h.t.receive({ type: 'timeOffSubmit', n: 1, request: ASKED, confirm: LINE, block: null });
  assert.deepStrictEqual([h.graph, h.said.filter((x) => x[0] === 'warn')], [[], []]);
  h.can = false; await h.t.receive({ type: 'timeOffSubmit', n: 2, request: ASKED, confirm: LINE, block: { zone: 'UTC' } });
  assert.deepStrictEqual([h.graph, h.said.filter((x) => x[0] === 'warn').length], [[], 1], 'ticked, but the sign-in can no longer write: said');
  const f = make({ graph: () => { throw new GraphError(500, 'x', 'y'); } }); await f.t.receive({ type: 'timeOffSubmit', n: 1, request: ASKED, confirm: LINE, block: { zone: 'UTC' } });
  assert.deepStrictEqual([f.last('timeOffFiled').error, f.said[1][0]], [undefined, 'warn']); assert.match(f.said[1][1], /^Your request is filed, but/);
  const z = make({ graph: (_, __, b) => { if (b.start.timeZone !== 'UTC') throw new GraphError(400, 'TimeZoneNotSupportedException', 'no'); return { id: 'ev' }; } });
  await z.t.receive({ type: 'timeOffSubmit', n: 1, request: ASKED, confirm: LINE, block: { zone: 'Asia/Kolkata' } });
  assert.deepStrictEqual([z.graph.length, z.graph[1].body.start.dateTime], [2, '2027-01-04T00:00:00'], 'the same day in UTC');
});

test('an entry Microsoft gave no answer for is sent again, and found when it was made the first time', async () => {
  const send = async (graph) => { const h = make({ graph }); await h.t.receive({ type: 'timeOffSubmit', n: 1, request: ASKED, confirm: LINE, block: { zone: 'UTC' } }); return h; };
  let n = 0;
  const twice = await send(() => { if (!n++) throw new Error('no answer'); return { id: 'ev2' }; });
  assert.deepStrictEqual([twice.graph.map((x) => x.method), twice.t.isBlock('ev2'), twice.said.map((x) => x[0])], [['POST', 'POST'], true, ['info']]);
  n = 0; const there = (value) => (method) => { if (method === 'GET') return { value }; if (!n++) throw new Error('no answer'); throw new GraphError(409, 'x', 'y'); };
  const found = await send(there([{ id: 'other', transactionId: 'time-off-1' }, { id: 'ev3', transactionId: 'time-off-900' }]));
  assert.deepStrictEqual([found.graph.at(-1).path, found.t.isBlock('ev3'), found.said.map((x) => x[0])], ['/me/calendarView?startDateTime=2027-01-03T00:00:00Z&endDateTime=2027-01-07T00:00:00Z&$select=id,transactionId&$top=200', true, ['info']]);
  n = 0; const lost = await send(there([])); assert.deepStrictEqual(lost.said.map((x) => x[0]), ['info', 'warn']);
  const refused = await send(() => { throw new GraphError(403, 'x', 'y'); }); assert.strictEqual(refused.graph.length, 1, 'a refusal is one');
});

test('an entry belongs to the account it was made in: with another signed in it is neither deleted nor asked about', async () => {
  const h = make(); await h.t.receive({ type: 'timeOffSubmit', n: 1, request: ASKED, confirm: LINE, block: { zone: 'UTC' } });
  h.list = [{ ...VACATION, id: '900', from: ASKED.from, to: ASKED.to }]; await h.t.look(true); h.graph.length = h.said.length = 0; h.me = 'ben';
  await h.t.receive({ type: 'timeOffCancel', id: '900' });
  assert.deepStrictEqual([h.graph, h.said.map((x) => x[0])], [[], ['ask', 'warn', 'info']]); assert.match(h.said[1][1], /the account you filed it with/);
  const away = make({ state: { 'chirp.timeOff.blocks': { 7: { ...BLOCKS[7], who: 'ann' } } } }); away.me = 'ben'; away.list = []; await away.t.look(); await settle();
  assert.deepStrictEqual([away.said, away.t.isBlock('ev/7')], [[], true]); away.me = 'ann'; await away.t.look(true); await settle(); assert.strictEqual(away.said[0][0], 'offer', 'back in his own, he is');
  // the account changes while the request is being filed
  const mid = make(); mid.answers.request = () => { mid.me = 'ben'; return { ok: true, id: '900', done: 'Filed.' }; };
  await mid.t.receive({ type: 'timeOffSubmit', n: 1, request: ASKED, confirm: LINE, block: { zone: 'UTC' } }); assert.deepStrictEqual([mid.graph, mid.said.map((x) => x[0])], [[], ['info', 'warn']]);
});

test('a submit that fails is said, puts nothing in Outlook, and reads the list again: it may be there', async () => {
  const h = make({ answers: { request: () => ({ ok: false, error: 'look first' }) } });
  await h.t.receive({ type: 'timeOffSubmit', n: 3, request: ASKED, confirm: LINE, block: { zone: 'UTC' } });
  assert.deepStrictEqual([h.last('timeOffFiled'), h.questions(), h.graph], [{ type: 'timeOffFiled', n: 3, error: 'look first' }, ['request', 'list'], []]);
  await h.t.receive({ type: 'timeOffSubmit', n: 4, request: ASKED, confirm: '', block: null });
  assert.strictEqual(h.asked.filter((q) => q.ask === 'request').length, 1, 'nothing is filed without the line');
});

const BLOCKS = { 7: { event: 'ev/7', from: '2026-12-21', to: '2026-12-22', allDay: true, at: NOW - 86400000 } };
test('cancel: only after his yes to the line; his Outlook entry goes with it', async () => {
  const h = make({ state: { 'chirp.timeOff.blocks': BLOCKS } }); await h.t.look();
  h.yes = false; await h.t.receive({ type: 'timeOffCancel', id: '7' });
  assert.deepStrictEqual([h.said, h.asked.at(-1), h.graph], [[['ask', 'Cancel this request?', 'Cancel request 7.', 'Yes, Cancel It']], { ask: 'cancel', id: '7', from: '2026-12-21', to: '2026-12-22' }, []]);
  h.yes = true; h.list = []; const going = h.t.receive({ type: 'timeOffCancel', id: '7' }); assert.deepStrictEqual(h.last().cancelling, ['7']); h.t.receive({ type: 'timeOffCancel', id: '7' }); await going;
  assert.deepStrictEqual(h.asked.filter((q) => q.confirm), [{ ask: 'cancel', id: '7', from: '2026-12-21', to: '2026-12-22', confirm: 'Cancel request 7.' }], 'once');
  assert.deepStrictEqual([h.graph, h.last().requests, h.last().cancelling, h.said.at(-1), h.t.isBlock('ev/7')], [[{ method: 'DELETE', path: '/me/events/ev%2F7' }], [], [], ['info', 'Cancelled: 7.'], false]);
  await h.t.receive({ type: 'timeOffCancel', id: 'other' }); assert.strictEqual(h.asked.filter((q) => q.ask === 'cancel').length, 3, 'one not shown is not asked about');
});

test('a cancel refused keeps the request and the entry', async () => {
  const h = make({ state: { 'chirp.timeOff.blocks': BLOCKS }, answers: { cancel: (q) => (q.confirm ? { ok: false, error: 'still approved' } : { ok: true, line: 'x' }) } }); await h.t.look();
  await h.t.receive({ type: 'timeOffCancel', id: '7' });
  assert.deepStrictEqual([h.said.at(-1), h.graph, h.last().requests.length, h.last().cancelling, h.t.isBlock('ev/7')], [['warn', 'still approved'], [], 1, [], true]);
});

test('an entry whose request is not among the days off is drawn as any meeting', async () => {
  const h = make({ state: { 'chirp.timeOff.blocks': BLOCKS, 'chirp.timeOff.days': [VACATION] } }); assert.strictEqual(h.t.covers('ev/7'), true);
  h.list = []; h.yes = false; h.now = NOW - 86400000; await h.t.look(); assert.deepStrictEqual([h.t.covers('ev/7'), h.t.isBlock('ev/7')], [false, true]);
});

test('an entry already gone from Outlook is fine; one that can\'t be deleted is said', async () => {
  for (const [status, words] of [[404, null], [500, /still in Outlook/]]) {
    const h = make({ state: { 'chirp.timeOff.blocks': BLOCKS }, graph: () => { throw new GraphError(status, 'x', 'y'); } }); await h.t.look(); h.list = [];
    await h.t.receive({ type: 'timeOffCancel', id: '7' });
    const warned = h.said.filter((x) => x[0] === 'warn'); assert.strictEqual(warned.length, words ? 1 : 0); if (words) assert.match(warned[0][1], words);
  }
});

test('a request gone from elsewhere: he is asked once whether its Outlook entry goes; not for one over or just filed', async () => {
  const over = { event: 'ev8', from: '2026-12-01', to: '2026-12-01', allDay: true, at: 0 }, young = { event: 'ev9', from: '2027-01-04', to: '2027-01-04', allDay: true, at: NOW - 60000 };
  const h = make({ state: { 'chirp.timeOff.blocks': { ...BLOCKS, 8: over, 9: young } } }); h.list = [];
  await h.t.look(); await settle();
  assert.deepStrictEqual([h.said.map((x) => x[0]), h.graph], [['offer'], [{ method: 'DELETE', path: '/me/events/ev%2F7' }]]);
  assert.match(h.said[0][1], /^Your request for Dec 21 to Dec 22 was rejected or cancelled/);
  assert.deepStrictEqual(Object.keys(h.kept.get('chirp.timeOff.blocks')), ['9']);
  await h.t.look(true); await settle(); assert.strictEqual(h.said.length, 1);
  const no = make({ state: { 'chirp.timeOff.blocks': BLOCKS } }); no.list = []; no.yes = false; await no.t.look(); await settle(); assert.deepStrictEqual(no.graph, [], 'only when he says so');
});

test('types: the last ones at once, then the new; the place and a document', async () => {
  const h = make(); await h.t.look();
  await h.t.receive({ type: 'timeOffTypes' }); assert.deepStrictEqual(h.posted.filter((m) => m.type === 'timeOffTypes'), [{ type: 'timeOffTypes', types: [{ name: 'Vacation', left: '3 days available' }] }]);
  h.answers.types = () => ({ ok: false, error: 'no' }); await h.t.receive({ type: 'timeOffTypes' });
  assert.deepStrictEqual(h.posted.filter((m) => m.type === 'timeOffTypes').slice(1).map((m) => [m.types.length, !!m.more, m.error]), [[1, true, undefined], [1, false, 'no']]);
  await h.t.receive({ type: 'timeOffPlace', place: 'Italy' }); assert.deepStrictEqual([h.last().place, h.kept.get('chirp.timeOff.place')], ['Italy', 'Italy']);
  h.t.receive({ type: 'holidayDocument', year: 2026 }); h.t.receive({ type: 'holidayDocument', year: 1999 }); assert.deepStrictEqual(h.said, [['open', 'https://hr.example.com/2026']]);
  assert.strictEqual(h.t.receive({ type: 'rooms' }), false, "the meeting form's own messages pass");
  h.t.detach(); const n = h.posted.length; h.t.send(); assert.strictEqual(h.posted.length, n);
});

test("a location's note goes with its holidays; a type with no name is left out", async () => {
  const h = make(); h.answers.kept = () => ({ ok: true, fresh: true, holidays: [{ year: 2026, url: '', locations: [{ name: 'Italy', note: 'Lazio', days: [] }] }] });
  await h.t.look(); assert.deepStrictEqual(h.last().holidays[0].locations, [{ name: 'Italy', note: 'Lazio', days: [] }]);
  h.answers.types = () => ({ ok: true, types: [{ name: '' }, { left: '1 day available' }, { name: 'Jury Duty' }] });
  await h.t.receive({ type: 'timeOffTypes' }); assert.deepStrictEqual(h.last('timeOffTypes').types, [{ name: 'Jury Duty', left: '' }]);
});

test('the bar says what went wrong: no start, a refusal with no words, no new holidays; a good read clears it', async () => {
  const h = make(); h.answers.kept = () => ({ ok: false, error: "can't be started" });
  await h.t.look(true); assert.deepStrictEqual([h.questions(), h.last().note], [['kept'], "can't be started"]);
  h.answers.kept = () => ({ ok: true, holidays: HOLIDAYS, fresh: true, signedIn: true }); h.answers.list = () => ({ ok: false });
  await h.t.look(true); assert.strictEqual(h.last().note, "Couldn't refresh your days off: Acme HR didn't answer.");
  h.answers.list = () => ({ ok: true, requests: [] }); await h.t.look(true); assert.strictEqual(h.last().note, '');
  h.answers.kept = () => ({ ok: true, holidays: HOLIDAYS, fresh: false, signedIn: true }); h.answers.holidays = () => ({ ok: false, error: 'no network' });
  await h.t.look(true); assert.ok(h.posted.some((m) => m.busy === 'Looking for holidays…'), 'it says what it is doing');
  assert.deepStrictEqual([h.last().note, h.last().holidays.map((y) => y.year)], ["Couldn't look for new holidays: no network", [2026]], 'those it has stay');
  h.answers.holidays = () => ({ ok: false, error: 'signed out', signIn: true }); await h.t.look(true); assert.deepStrictEqual([h.last().note, h.last().connect], ['', true], 'Connect says it');
  h.asked.length = 0; h.answers.list = () => ({ ok: false, error: 'no network' }); await h.t.look(true); assert.deepStrictEqual(h.questions(), ['kept', 'list'], 'and no holidays are looked for after it');
});

test('the box for Outlook is there only while this sign-in can write', () => {
  const h = make(); h.can = false; h.t.send(); assert.strictEqual(h.last().canBlock, false);
});

test("a time zone this computer doesn't know: the entry is made in UTC", async () => {
  const h = make(); await h.t.receive({ type: 'timeOffSubmit', n: 1, request: ASKED, confirm: LINE, block: { zone: 'Mars/Olympus' } });
  assert.deepStrictEqual(h.graph.map((x) => x.body.start), [{ dateTime: '2027-01-04T00:00:00', timeZone: 'UTC' }]);
});

test('a single day gone is told as one; his calendar is read again once its entry is off it', async () => {
  const h = make({ state: { 'chirp.timeOff.blocks': { 7: { ...BLOCKS[7], to: '2026-12-21' } } } }); h.list = []; await h.t.look(); await settle();
  assert.match(h.said[0][1], /^Your request for Dec 21 was rejected or cancelled/); assert.strictEqual(h.changed, 1);
});

test('signed out by the time he asks: Connect comes with the answer', async () => {
  for (const [ask, m] of [['request', { type: 'timeOffReview', n: 1, request: ASKED }], ['types', { type: 'timeOffTypes' }]]) {
    const h = make({ answers: { [ask]: () => ({ ok: false, error: 'signed out', signIn: true }) } }); assert.strictEqual(h.last().connect, false);
    await h.t.receive(m); assert.strictEqual(h.last().connect, true, ask);
  }
});

test('one just filed stands beside the others at once, hours and all; then what the list says', async () => {
  const h = make(); await h.t.look(); let answer = null; h.answers.list = () => new Promise((r) => { answer = r; });
  const filing = h.t.receive({ type: 'timeOffSubmit', n: 1, request: { ...ASKED, to: ASKED.from, hours: 4 }, confirm: LINE, block: null }); await settle();
  assert.deepStrictEqual(h.last().requests.map((r) => [r.id, r.status, r.hours]), [['7', 'approved', null], ['900', 'pending', 4]]);
  assert.ok(answer, 'the list is read again'); answer({ ok: true, requests: [] }); await filing; assert.deepStrictEqual(h.last().requests, []);
});

test('the list is read again after a cancel, one that failed too; one cancelled goes though it can\'t be read', async () => {
  const h = make(); await h.t.look(); h.asked.length = 0; h.answers.cancel = (q) => (q.confirm ? { ok: false, error: 'no answer' } : { ok: true, line: 'x' });
  await h.t.receive({ type: 'timeOffCancel', id: '7' }); assert.deepStrictEqual(h.questions(), ['cancel', 'cancel', 'list'], 'it may be gone all the same');
  h.answers.cancel = () => ({ ok: true, line: 'x' }); h.answers.list = () => ({ ok: false, error: 'no network' });
  await h.t.receive({ type: 'timeOffCancel', id: '7' }); assert.deepStrictEqual([h.questions().slice(3), h.last().requests], [['cancel', 'cancel', 'list'], []]);
});

test("why one can't be cancelled is said, and he is asked nothing", async () => {
  const h = make(); await h.t.look();
  for (const [answer, words] of [[{ ok: true }, "Acme HR didn't say what would be cancelled."], [{ ok: false, error: 'locked' }, 'locked']]) {
    h.said.length = 0; h.answers.cancel = () => answer; await h.t.receive({ type: 'timeOffCancel', id: '7' }); assert.deepStrictEqual(h.said, [['warn', words]]);
  }
});

test('Connect signs in once, however often it is pressed, and the bar says so', async () => {
  const h = make(); await Promise.all([h.t.receive({ type: 'timeOffConnect' }), h.t.receive({ type: 'timeOffConnect' })]);
  assert.strictEqual(h.questions().filter((q) => q === 'signIn').length, 1); assert.ok(h.posted.some((m) => m.busy === 'Signing in to Acme HR…'));
});

/** timeOffNews.js, as far as this file goes: what it is told, and the records o.records. */
function newsOf(records = []) {
  const n = { heard: [], list: records, wanted: true };
  return Object.assign(n, { took: (r, there) => n.heard.push(['took', r.map((x) => x.id), [...there]]), filed: (r) => n.heard.push(['filed', r.id, r.from, r.to, r.hours]), cancelled: (r) => n.heard.push(['cancelled', r.id]),
    drop: (id) => n.heard.push(['drop', id]), records: () => n.list, signInWanted: () => { const w = n.wanted; n.wanted = false; return w; } });
}

test('what came of a request: every list read is passed on, with the ids that are not well formed; so is what he files and cancels', async () => {
  const news = newsOf(), h = make({ news }); h.list = [VACATION, { ...VACATION, id: '9', from: 'soon' }, null]; await h.t.look();
  assert.deepStrictEqual(news.heard, [['took', ['7'], ['7', '9']]]);
  h.list = [VACATION]; await h.t.receive({ type: 'timeOffSubmit', n: 1, request: ASKED, confirm: LINE, block: null });
  assert.deepStrictEqual(news.heard.slice(1), [['filed', '900', '2027-01-04', '2027-01-05', null], ['took', ['7'], ['7']]], 'filed first: the list can lag behind');
  news.heard.length = 0; h.list = []; await h.t.receive({ type: 'timeOffCancel', id: '7' });
  assert.deepStrictEqual(news.heard, [['cancelled', '7'], ['took', [], []]]);
  news.heard.length = 0; h.answers.list = () => ({ ok: false, error: 'no network' }); await h.t.look(true); assert.deepStrictEqual(news.heard, [], 'a list that could not be read says nothing');
});

test('a request he keeps, or that could not be cancelled, still waits', async () => {
  const news = newsOf(), h = make({ news }); await h.t.look(); news.heard.length = 0;
  h.yes = false; await h.t.receive({ type: 'timeOffCancel', id: '7' }); assert.deepStrictEqual(news.heard, []);
  h.yes = true; h.answers.cancel = (q) => (q.confirm ? { ok: false, error: 'locked', signIn: true } : { ok: true, line: 'Cancel request 7.' }); await h.t.receive({ type: 'timeOffCancel', id: '7' }); assert.deepStrictEqual(news.heard, []);
});

test('Submit says it waits in one short line, with a button for its day: a notice shows one line, and the program can say a lot', async () => {
  const filing = async (o, press) => { const h = make(o); h.press = press; await h.t.receive({ type: 'timeOffSubmit', n: 1, request: ASKED, confirm: LINE, block: null }); return h.said; };
  assert.deepStrictEqual(await filing({ answers: { request: () => ({ ok: true, id: '900' }) } }, false), [FILED], 'closed, nothing opens');
  assert.deepStrictEqual(await filing({ answers: { request: () => ({ ok: true, id: '900', done: `Filed: ${'x'.repeat(200)}` }) } }, true), [FILED, ['day', '2027-01-04']]);
});

test("Submit doesn't wait for its notice, which can stay up", async () => {
  const news = newsOf(), h = make({ news, info: () => new Promise(() => {}) }); await h.t.receive({ type: 'timeOffSubmit', n: 1, request: ASKED, confirm: LINE, block: { zone: 'UTC' } });
  assert.deepStrictEqual([h.graph.length, h.questions()], [1, ['request', 'list']]);
});

test('the calendar shows what another window read: approved, or refused and still on its day until he drops it', async () => {
  const waits = { ...VACATION, id: '8', status: 'pending', from: '2026-12-28', to: '2026-12-28' }, rec = (r, state) => ({ ...r, hours: null, state });
  const news = newsOf(), h = make({ news }); h.list = [waits]; await h.t.look(); const shown = () => h.last().requests.map((r) => [r.id, r.status]);
  news.list = [rec(waits, 'waiting')]; h.t.send(); assert.deepStrictEqual(shown(), [['8', 'pending']]);
  news.list = [rec(waits, 'approved')]; h.t.send(); assert.deepStrictEqual(shown(), [['8', 'approved']]);
  news.list = []; h.t.send(); assert.deepStrictEqual(shown(), [['8', 'approved']], 'seen: it stays approved');
  news.list = [{ ...rec(waits, 'refused'), seen: true, hours: 4 }, rec({ ...waits, id: '5' }, 'cancelled')]; h.t.send(); assert.deepStrictEqual(shown(), [['8', 'refused']]);
  h.asked.length = 0; await h.t.receive({ type: 'timeOffCancel', id: '8' }); assert.deepStrictEqual(h.asked, [], 'nothing left to cancel');
  assert.deepStrictEqual([h.last().requests[0].type, h.last().requests[0].from, h.last().requests[0].hours], ['Vacation', '2026-12-28', 4]);
  await h.t.receive({ type: 'timeOffDrop', id: '8' }); assert.deepStrictEqual(news.heard.at(-1), ['drop', '8']);
  news.list = []; h.t.send(); assert.deepStrictEqual(shown(), []);
});

test('asked with the calendar closed: the list only, no holidays looked for, and nothing shown as busy', async () => {
  const news = newsOf(), h = make({ news, answers: { kept: () => ({ ok: true, holidays: HOLIDAYS, fresh: false, signedIn: true }) } }); await h.t.check();
  assert.deepStrictEqual([h.questions(), news.heard.length, h.posted.filter((m) => m.busy).length, h.said], [['kept', 'list'], 1, 0, []]);
  const heard = () => [h.last().requests.map((r) => r.id), h.last().holidays.map((y) => y.year)]; assert.deepStrictEqual(heard(), [['7'], [2026]], 'an open calendar hears it');
  h.answers.list = () => ({ ok: false, error: 'no network' }); await h.t.check(); assert.deepStrictEqual(h.said, []);
  h.asked.length = 0; h.answers.kept = () => ({ ok: false, error: "can't be started" }); await h.t.check(); assert.deepStrictEqual([h.questions(), heard()], [['kept'], [['7'], [2026]]], 'a program that is not there is asked no more');
  h.program = undefined; h.asked.length = 0; await h.t.check(); assert.deepStrictEqual(h.asked, []);
});

test('asked while the calendar reads: one read does for both', async () => {
  const h = make({ news: newsOf() }); await Promise.all([h.t.look(), h.t.check()]); assert.deepStrictEqual(h.questions(), ['kept', 'list']);
});

test('filed, and the program gives it no id: no other request is taken for it', async () => {
  const news = newsOf(), h = make({ news, answers: { request: () => ({ ok: true }) } }); await h.t.look();
  await h.t.receive({ type: 'timeOffSubmit', n: 1, request: ASKED, confirm: LINE, block: null }); assert.deepStrictEqual(news.heard.filter((x) => x[0] === 'filed'), []);
});

test('asked with the calendar closed and the sign-in run out: said once, with Connect', async () => {
  for (const ends of [{ kept: () => ({ ok: true, holidays: [], signedIn: false }) }, { list: () => ({ ok: false, error: 'signed out', signIn: true }) }]) {
    const news = newsOf(), h = make({ news, answers: ends }); h.yes = false; await h.t.check(); await settle();
    assert.deepStrictEqual([h.said, h.questions().includes('signIn'), h.last().connect], [[['offer', "You aren't signed in to Acme HR, so you can't be told what comes of your time off.", 'Connect Acme HR']], false, true]);
    await h.t.check(); await settle(); assert.strictEqual(h.said.length, 1);
    news.wanted = true; h.yes = true; h.answers.kept = () => ({ ok: true, holidays: [], fresh: true, signedIn: h.asked.some((q) => q.ask === 'signIn') });
    h.answers.list = () => ({ ok: true, requests: [VACATION] }); await h.t.check(); await settle(20);
    if (ends.kept) assert.deepStrictEqual(h.questions().slice(-4), ['kept', 'signIn', 'kept', 'list']);
    const alone = make({ answers: ends }); await alone.t.check(); assert.deepStrictEqual([alone.said, alone.last().connect], [[], true], 'with nothing that keeps what was said: Connect alone');
  }
});

// for a window whose person is at another computer, where a window of the program's would be out of their sight
const PAGE = 'https://hr.example.com/time-off';
test("the company's own page: Time off opens it, the tab hears only that there is one, and what the program reads here still shows", async () => {
  const h = make(); assert.strictEqual(h.last().page, false);
  await h.t.receive({ type: 'timeOffPage' }); assert.deepStrictEqual(h.said, [], 'none here');
  h.program.page = PAGE; await h.t.receive({ type: 'timeOffPage' }); assert.deepStrictEqual(h.said, [['open', PAGE]]);
  await h.t.look(); assert.deepStrictEqual([h.last().page, h.last().requests.length, h.last().holidays.length], [true, 1, 1]);
  assert.strictEqual(JSON.stringify(h.posted).includes(PAGE), false);
  h.asked.length = 0; await h.t.check(); assert.deepStrictEqual(h.questions(), ['kept', 'list'], 'and what waits is asked about with the calendar closed');
});

test("the company's own page: no Connect, no notice of a sign-in, and not a word of a program that isn't there; a read that fails is said", async () => {
  const news = newsOf(), h = make({ news }), { kept } = h.answers, gone = () => ({ ok: false, error: "The program for Acme HR can't be started." }); h.program.page = PAGE;
  h.answers.kept = gone; await h.t.look(); assert.deepStrictEqual([h.last().note, h.last().connect], ['', false]);
  h.answers.kept = () => ({ ok: true, holidays: HOLIDAYS, signedIn: false }); await h.t.look(true); assert.deepStrictEqual([h.last().connect, h.last().holidays.length], [false, 1]);
  await h.t.check(); await settle(); assert.deepStrictEqual([h.said, news.wanted], [[], true], 'a window at this computer is left to say it');
  Object.assign(h.answers, { kept, list: () => ({ ok: false, error: 'no network' }) }); await h.t.look(true); assert.strictEqual(h.last().note, "Couldn't refresh your days off: no network");
  h.answers.kept = gone; await h.t.look(true); assert.strictEqual(h.last().note, '', 'which goes with the program');
});

test('requests waiting when this came are waited for', () => {
  const news = newsOf(), waits = { ...VACATION, id: '8', status: 'pending' };
  make({ news, state: { 'chirp.timeOff.days': [VACATION, waits] } }); assert.deepStrictEqual(news.heard, [['filed', '8', waits.from, waits.to, null]]);
  const known = newsOf([{ ...waits, state: 'cancelled' }]); make({ news: known, state: { 'chirp.timeOff.days': [waits] } }); assert.deepStrictEqual(known.heard, [], 'but not one it knows of');
});

test('two refused with entries in Outlook: each is offered for removal, though both days stay in the calendar', async () => {
  const b = (n) => ({ event: `ev${n}`, who: 'ann', from: `2026-12-2${n}`, to: `2026-12-2${n}`, allDay: true, at: 0 });
  const news = newsOf(), h = make({ news, state: { 'chirp.timeOff.blocks': { 1: b(1), 2: b(2) } } }); h.list = [];
  news.list = ['1', '2'].map((id) => ({ id, type: 'Vacation', from: b(id).from, to: b(id).to, hours: null, state: 'refused' }));
  h.t.send(); assert.strictEqual(h.t.covers('ev1'), false, 'heard from another window: the entry still in Outlook shows beside the day struck out');
  await h.t.look(); await settle(); assert.deepStrictEqual([h.said.filter((x) => x[0] === 'offer').length, h.graph.map((x) => x.path)], [2, ['/me/events/ev1', '/me/events/ev2']]);
  assert.deepStrictEqual([h.last().requests.map((r) => r.status), h.t.covers('ev1')], [['refused', 'refused'], false]);
});
