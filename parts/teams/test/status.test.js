'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createStatus, fromPresence, fromView, AT_ONCE, KEEP_MS, CALENDAR_EVERY_MS } = require('../src/status');

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NOW = Date.parse('2026-12-17T10:02:30Z');
const fail = (status) => Object.assign(new Error(`HTTP ${status}`), { status });

/** A status with a stand-in Graph: `answer(path, body)` answers each request, all of which are kept in `asked`. */
function make({ ways = ['presence', 'calendar'], people = [{ id: id(1), mail: 'ana@example.com' }], answer = () => ({ value: [] }), key = () => 't1' } = {}) {
  const w = { now: NOW, ways, people, asked: [], changes: 0, answer, key };
  w.st = createStatus({ g: { post: async (path, body) => { w.asked.push({ path, body }); return w.answer(path, body); } }, now: () => w.now,
    ways: () => w.ways, people: () => w.people, key: () => w.key(), changed: () => { w.changes++; }, log: () => {} });
  return w;
}
const presence = (...rows) => ({ value: rows.map(([n, availability, activity, more]) => ({ id: id(n), availability, activity, ...more })) });
const schedule = (views) => (path, body) => ({ value: body.schedules.map((m) => ({ scheduleId: m, availabilityView: views[m] })) });

test('each of Microsoft\'s states is a kind and its words', () => {
  const says = (availability, activity, more) => { const s = fromPresence({ availability, activity, ...more }); return s && `${s.kind}: ${s.text}`; };
  assert.strictEqual(says('Available', 'Available'), 'available: Available');
  assert.strictEqual(says('AvailableIdle', 'Available'), 'available: Available');
  assert.strictEqual(says('Busy', 'Busy'), 'busy: Busy');
  assert.strictEqual(says('BusyIdle', 'Busy'), 'busy: Busy');
  assert.strictEqual(says('Busy', 'InACall'), 'busy: In a call');
  assert.strictEqual(says('Busy', 'InAConferenceCall'), 'busy: In a call');
  assert.strictEqual(says('Busy', 'InAMeeting'), 'busy: In a meeting');
  assert.strictEqual(says('InACall', 'Busy'), 'busy: In a call', 'either field may say it');
  assert.strictEqual(says('DoNotDisturb', 'DoNotDisturb'), 'dnd: Do not disturb');
  assert.strictEqual(says('DoNotDisturb', 'Presenting'), 'dnd: Presenting');
  assert.strictEqual(says('Focusing', 'DoNotDisturb'), 'dnd: Focusing');
  assert.strictEqual(says('DoNotDisturb', 'UrgentInterruptionsOnly'), 'dnd: Do not disturb');
  assert.strictEqual(says('Away', 'Away'), 'away: Away');
  assert.strictEqual(says('BeRightBack', 'BeRightBack'), 'away: Be right back');
  assert.strictEqual(says('Offline', 'Offline'), 'offline: Offline');
  assert.strictEqual(says('Offline', 'OffWork'), 'offline: Offline');
  assert.strictEqual(says('Offline', 'Offline', { outOfOfficeSettings: { message: null, isOutOfOffice: false } }), 'offline: Offline');
  assert.strictEqual(says('PresenceUnknown', 'PresenceUnknown'), null);
  assert.strictEqual(says('SomethingNew', 'SomethingNew'), null, 'a state Microsoft adds later shows nothing');
  assert.strictEqual(fromPresence(null), null);
});

test('out of office shows over offline and away; someone there all the same keeps his state, and the words say both', () => {
  const out = { outOfOfficeSettings: { isOutOfOffice: true } };
  assert.deepStrictEqual(fromPresence({ availability: 'Offline', activity: 'Offline', ...out }), { kind: 'out', text: 'Out of office' });
  assert.deepStrictEqual(fromPresence({ availability: 'Away', activity: 'Away', ...out }), { kind: 'out', text: 'Out of office' });
  assert.deepStrictEqual(fromPresence({ availability: 'Offline', activity: 'OutOfOffice' }), { kind: 'out', text: 'Out of office' });
  assert.deepStrictEqual(fromPresence({ availability: 'PresenceUnknown', activity: 'PresenceUnknown', ...out }), { kind: 'out', text: 'Out of office' });
  assert.deepStrictEqual(fromPresence({ availability: 'Available', activity: 'OutOfOffice' }), { kind: 'available', text: 'Available, out of office' });
  assert.deepStrictEqual(fromPresence({ availability: 'Busy', activity: 'InACall', ...out }), { kind: 'busy', text: 'In a call, out of office' });
});

test('a calendar says busy and out of office, and says it is the calendar', () => {
  assert.deepStrictEqual(fromView('2'), { kind: 'busy', text: 'Busy (from the calendar)' });
  assert.deepStrictEqual(fromView('3'), { kind: 'out', text: 'Out of office (from the calendar)' });
  for (const c of ['0', '1', '4', '', undefined]) assert.strictEqual(fromView(c), null, `${c}: it can't say who is there`);
});

test('presence is asked by user id, each person once, and what it says is kept', async () => {
  const w = make({ people: [{ id: id(1), mail: 'ana@example.com' }, { id: id(2) }, { id: id(1) }], answer: () => presence([1, 'Busy', 'InAMeeting'], [2, 'Away', 'Away']) });
  await w.st.run();
  assert.deepStrictEqual(w.asked, [{ path: '/communications/getPresencesByUserId', body: { ids: [id(1), id(2)] } }]);
  assert.deepStrictEqual(w.st.of(id(1)), { kind: 'busy', text: 'In a meeting' });
  assert.deepStrictEqual(w.st.of(id(2)), { kind: 'away', text: 'Away' });
  assert.strictEqual(w.st.of(id(3)), null);
  assert.strictEqual(w.st.of(undefined), null);
});

test('one id Microsoft would refuse the whole request for is left out', async () => {
  const w = make({ people: [{ id: 'bot:28:x' }, { id: id(2) }, { id: null }] });
  await w.st.run();
  assert.deepStrictEqual(w.asked[0].body.ids, [id(2)]);
});

test('more than 650 people are asked in several requests', async () => {
  const w = make({ people: Array.from({ length: 651 }, (_, i) => ({ id: id(i) })), answer: (p, b) => ({ value: b.ids.map((x) => ({ id: x, availability: 'Available', activity: 'Available' })) }) });
  await w.st.run();
  assert.deepStrictEqual(w.asked.map((a) => a.body.ids.length), [650, 1]);
  assert.strictEqual(w.st.of(id(0)).kind, 'available'); assert.strictEqual(w.st.of(id(650)).kind, 'available');
});

test('nobody to ask about, or no way to ask: no request', async () => {
  const none = make({ people: [] }); await none.st.run(); assert.deepStrictEqual(none.asked, []);
  const cal = make({ ways: ['calendar'], people: [{ id: id(1) }] }); await cal.st.run(); assert.deepStrictEqual(cal.asked, [], 'no address yet');
  const off = make({ ways: [] }); await off.st.run(); assert.deepStrictEqual(off.asked, []);
});

test('changed is told only when what shows differs', async () => {
  const w = make({ answer: () => presence([1, 'Available', 'Available']) });
  await w.st.run(); assert.strictEqual(w.changes, 1);
  await w.st.run(); assert.strictEqual(w.changes, 1);
  w.answer = () => presence([1, 'Away', 'Away']);
  await w.st.run(); assert.strictEqual(w.changes, 2);
});

test('someone the answer no longer names has no status', async () => {
  const w = make({ answer: () => presence([1, 'Available', 'Available']) });
  await w.st.run();
  w.answer = () => presence();
  await w.st.run();
  assert.strictEqual(w.st.of(id(1)), null); assert.strictEqual(w.changes, 2);
});

test('the calendar is asked two hours ahead in steps of five minutes, twenty addresses at once', async () => {
  const people = Array.from({ length: AT_ONCE + 1 }, (_, i) => ({ id: id(i), mail: `p${i}@example.com` }));
  const w = make({ ways: ['calendar'], people, answer: schedule({ 'p0@example.com': '2'.padEnd(24, '0') }) });
  await w.st.run();
  assert.deepStrictEqual(w.asked.map((a) => a.body.schedules.length), [20, 1]);
  const { path, body } = w.asked[0];
  assert.strictEqual(path, '/me/calendar/getSchedule');
  assert.deepStrictEqual([body.startTime, body.endTime, body.availabilityViewInterval],
    [{ dateTime: '2026-12-17T10:00:00', timeZone: 'UTC' }, { dateTime: '2026-12-17T12:00:00', timeZone: 'UTC' }, 5]);
  assert.strictEqual(w.st.of(id(0)).kind, 'busy');
  assert.strictEqual(w.st.of(id(1)), null);
});

test('the calendars of the first two hundred people are asked for, no more', async () => {
  const w = make({ ways: ['calendar'], people: Array.from({ length: 201 }, (_, i) => ({ id: id(i), mail: `p${i}@example.com` })), answer: schedule({}) });
  await w.st.run(); await w.st.run();
  const asked = w.asked.flatMap((a) => a.body.schedules);
  assert.deepStrictEqual([asked.length, asked[0], asked.at(-1)], [200, 'p0@example.com', 'p199@example.com']);
});

test('a meeting starts and ends by the clock, with no request between', async () => {
  // free until 10:05, busy until 10:15, then out
  const w = make({ ways: ['calendar'], answer: schedule({ 'ana@example.com': '022' + '3'.repeat(21) }) });
  await w.st.run(); assert.strictEqual(w.st.of(id(1)), null); assert.strictEqual(w.changes, 0);
  w.now = Date.parse('2026-12-17T10:05:00Z'); await w.st.run();
  assert.strictEqual(w.st.of(id(1)).kind, 'busy'); assert.strictEqual(w.changes, 1);
  w.now = Date.parse('2026-12-17T10:11:00Z');
  assert.strictEqual(w.st.of(id(1)).kind, 'busy');
  assert.strictEqual(w.asked.length, 1);
});

test('the calendar is read again after ten minutes, and an answer runs out with its two hours', async () => {
  const w = make({ ways: ['calendar'], answer: schedule({ 'ana@example.com': '2'.repeat(24) }) });
  await w.st.run();
  w.now = NOW + CALENDAR_EVERY_MS - 1; await w.st.run(); assert.strictEqual(w.asked.length, 1);
  w.now = NOW + CALENDAR_EVERY_MS; await w.st.run(); assert.strictEqual(w.asked.length, 2);
  w.now += 2 * 3600000; assert.strictEqual(w.st.of(id(1)), null);
});

test('someone new is asked about at once, the others not again', async () => {
  const w = make({ ways: ['calendar'], answer: schedule({}) });
  await w.st.run();
  w.people = [...w.people, { id: id(2), mail: 'ben@example.com' }];
  w.now += 60000; await w.st.run();
  assert.deepStrictEqual(w.asked[1].body.schedules, ['ben@example.com']);
});

test('an address the calendar has no answer for shows nothing, and the case of an address is no matter', async () => {
  const w = make({ ways: ['calendar'], people: [{ id: id(1), mail: 'Ana@Example.com' }, { id: id(2), mail: 'ben@example.com' }, { id: id(3), mail: 'mia@example.com' }],
    answer: () => ({ value: [{ scheduleId: 'ana@example.com', availabilityView: '2'.repeat(24) }, { scheduleId: 'ben@example.com', error: { responseCode: 'ErrorMailRecipientNotFound' }, availabilityView: '2'.repeat(24) }, { scheduleId: 'Mia@Example.com', availabilityView: '3'.repeat(24) }] }) });
  await w.st.run();
  assert.strictEqual(w.st.of(id(1)).kind, 'busy'); assert.strictEqual(w.st.of(id(2)), null);
  assert.strictEqual(w.st.of(id(3)).kind, 'out', 'nor in the answer');
});

test('several calendars in one answer are each kept, an address it leaves out too', async () => {
  const w = make({ ways: ['calendar'], people: ['ana', 'ben', 'mia'].map((n, i) => ({ id: id(i), mail: `${n}@example.com` })),
    answer: () => ({ value: [{ scheduleId: 'ana@example.com', availabilityView: '2'.repeat(24) }, { scheduleId: 'ben@example.com', availabilityView: '3'.repeat(24) }] }) });
  await w.st.run();
  assert.deepStrictEqual([0, 1, 2].map((n) => (w.st.of(id(n)) || {}).kind), ['busy', 'out', undefined]);
  w.now += 60000; await w.st.run(); assert.strictEqual(w.asked.length, 1, 'nobody is asked about again within ten minutes');
});

test('an answer with nothing in it is no error', async () => {
  for (const way of ['presence', 'calendar']) for (const says of [null, undefined, {}]) {
    const w = make({ ways: [way], answer: () => says });
    await w.st.run(); assert.deepStrictEqual([w.st.of(id(1)), w.asked.length], [null, 1]);
  }
});

test('presence refused: the calendar is asked in the same run, and presence not again with this token', async () => {
  const w = make({ answer: (p, b) => { if (/Presences/.test(p)) throw fail(403); return schedule({ 'ana@example.com': '2'.repeat(24) })(p, b); } });
  await w.st.run();
  assert.strictEqual(w.st.of(id(1)).text, 'Busy (from the calendar)');
  w.now += CALENDAR_EVERY_MS; await w.st.run();
  assert.deepStrictEqual(w.asked.map((a) => /Presences/.test(a.path)), [true, false, false]);
  w.key = () => 't2'; w.now += 60000; await w.st.run();
  assert.strictEqual(/Presences/.test(w.asked[3].path), true, 'a new token is another answer');
  w.st.clear(); await w.st.run();
  assert.strictEqual(/Presences/.test(w.asked[4].path), true, 'and so is a new sign-in');
});

test('with no token known yet it is asked all the same', async () => {
  const w = make({ key: () => undefined }); await w.st.run();
  assert.strictEqual(w.asked.length, 1);
});

test('both refused: nothing shows, and nothing more is asked', async () => {
  const w = make({ answer: () => { throw fail(403); } });
  await w.st.run(); await w.st.run();
  assert.strictEqual(w.asked.length, 2); assert.strictEqual(w.st.of(id(1)), null);
});

test('presence taking over from the calendar shows no calendar word any more', async () => {
  const w = make({ ways: ['calendar'], answer: schedule({ 'ana@example.com': '2'.repeat(24) }) });
  await w.st.run();
  w.ways = ['presence', 'calendar']; w.answer = () => presence();
  await w.st.run();
  assert.strictEqual(w.st.of(id(1)), null);
});

test('a failure is the poller\'s to wait on; what is known shows a while longer, then goes', async () => {
  const w = make({ answer: () => presence([1, 'Available', 'Available']) });
  await w.st.run();
  w.answer = () => { throw fail(429); };
  w.now = NOW + KEEP_MS - 1; await assert.rejects(w.st.run(), { status: 429 });
  assert.strictEqual(w.st.of(id(1)).kind, 'available');
  w.now = NOW + KEEP_MS; await assert.rejects(w.st.run(), { status: 429 });
  assert.strictEqual(w.st.of(id(1)), null); assert.strictEqual(w.changes, 2, 'and the page hears it is gone');
});

test('switched off, or signed out while an answer is on its way: nothing is kept', async () => {
  const w = make({ answer: () => presence([1, 'Available', 'Available']) });
  await w.st.run();
  w.ways = []; await w.st.run();
  assert.strictEqual(w.st.of(id(1)), null);
  let go; const late = make({ answer: () => new Promise((r) => { go = r; }) });
  const run = late.st.run(); late.st.clear(); go(presence([1, 'Available', 'Available'])); await run;
  assert.strictEqual(late.st.of(id(1)), null); assert.strictEqual(late.changes, 0);
  const cal = make({ ways: ['calendar'], answer: schedule({ 'ana@example.com': '2'.repeat(24) }) });
  await cal.st.run(); cal.ways = []; await cal.st.run();
  assert.strictEqual(cal.st.of(id(1)), null);
});

test('the next account starts from nothing: neither what the last one knew, nor an answer of his that comes late', async () => {
  for (const [way, answer] of [['presence', () => presence([1, 'Busy', 'Busy'])], ['calendar', schedule({ 'ana@example.com': '2'.repeat(24) })]]) {
    let go; const held = () => new Promise((r) => { go = r; });
    const w = make({ ways: [way], answer });
    await w.st.run(); assert.strictEqual(w.st.of(id(1)).kind, 'busy');
    w.answer = held; w.st.clear(); w.st.run();
    assert.strictEqual(w.st.of(id(1)), null, `${way}: known`);
    const late = make({ ways: [way], answer: (p, b) => held().then(() => answer(p, b)) });
    const run = late.st.run(); late.st.clear(); go(); await run;
    late.answer = held; late.st.run();
    assert.deepStrictEqual([late.st.of(id(1)), late.asked.length], [null, 2], `${way}: late`);
  }
});

test('a request that fails after Sign Out is nobody\'s: no other way is tried, and the poller hears nothing', async () => {
  for (const code of [403, 429]) {
    let no; const w = make({ answer: () => new Promise((_, r) => { no = r; }) });
    const run = w.st.run(); w.st.clear(); no(fail(code)); await run;
    assert.strictEqual(w.asked.length, 1, String(code));
  }
});

test('clear tells the page, when something showed', async () => {
  const w = make({ answer: () => presence([1, 'Available', 'Available']) });
  w.st.clear(); assert.strictEqual(w.changes, 0);
  await w.st.run(); w.st.clear();
  assert.strictEqual(w.st.of(id(1)), null); assert.strictEqual(w.changes, 2);
});

test('two readings at once, both refused presence: the calendar is not taken for refused too', async () => {
  const w = make({ answer: async (p, b) => { if (/Presences/.test(p)) throw fail(403); return schedule({ 'ana@example.com': '2'.repeat(24) })(p, b); } });
  await Promise.all([w.st.run(), w.st.run()]);
  assert.strictEqual(w.st.of(id(1)).kind, 'busy');
  w.now += CALENDAR_EVERY_MS; const n = w.asked.length; await w.st.run();
  assert.strictEqual(w.asked.length, n + 1); assert.strictEqual(w.st.of(id(1)).kind, 'busy');
});
