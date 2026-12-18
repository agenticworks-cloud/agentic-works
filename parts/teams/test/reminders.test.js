'use strict';
process.env.TZ = 'America/Los_Angeles';
const test = require('node:test'); const assert = require('node:assert');
const { LEAD_MS, SNOOZE_MS, dueReminders, pendingCount, pendingReminders, bellOf } = require('../src/reminders');

const at = (hm) => Date.parse(`2026-12-18T${hm}:00Z`);
const START = at('10:00'); const END = at('10:30');
/** A Meeting, as calendar.toMeeting gives it. */
function mtg(o = {}) {
  return Object.assign({ id: 'm1', title: 'Acme sync', start: START, end: END, allDay: false, day: null, place: 'Room 4B',
    online: false, joinUrl: null, webLink: null, organizer: 'Ann Sample', response: 'accepted', seriesId: null }, o);
}
const state = (o = {}) => Object.assign({ silenced: new Set(), silencedSeries: new Set(), answers: new Map() }, o);

test('constants: five minutes each', () => {
  assert.strictEqual(LEAD_MS, 300000); assert.strictEqual(SNOOZE_MS, 300000);
});

test('soon from 9:55 to 10:00, keyed by start', () => {
  const m = mtg({ joinUrl: 'https://example.com/join' });
  assert.deepStrictEqual(dueReminders([m], at('09:54'), state()), []);
  const r = dueReminders([m], at('09:55'), state());
  assert.strictEqual(r.length, 1);
  assert.deepStrictEqual(r[0], { key: `m1@${START}:soon`, id: 'm1', kind: 'soon', title: 'Acme sync', place: 'Room 4B', start: START, end: END, joinable: true });
  assert.deepStrictEqual(dueReminders([m], at('10:00'), state()).filter((x) => x.kind === 'soon'), []);
});

test('now from the start until the end', () => {
  for (const t of ['10:00', '10:20']) {
    const r = dueReminders([mtg()], at(t), state());
    assert.strictEqual(r.length, 1);
    assert.strictEqual(r[0].kind, 'now'); assert.strictEqual(r[0].key, `m1@${START}:now:0`); assert.strictEqual(r[0].joinable, false);
  }
  assert.deepStrictEqual(dueReminders([mtg()], at('10:30'), state()), []);
});

test('woken after the start: one now, no soon', () => {
  const r = dueReminders([mtg()], at('10:07'), state());
  assert.deepStrictEqual(r.map((x) => x.kind), ['now']);
});

test('all-day, silenced, series silenced, joined, dismissed: none', () => {
  const now = at('10:01');
  assert.deepStrictEqual(dueReminders([mtg({ allDay: true })], now, state()), []);
  assert.deepStrictEqual(dueReminders([mtg()], now, state({ silenced: new Set(['m1']) })), []);
  assert.deepStrictEqual(dueReminders([mtg({ seriesId: 's1' })], now, state({ silencedSeries: new Set(['s1']) })), []);
  assert.deepStrictEqual(dueReminders([mtg()], now, state({ answers: new Map([['m1', { joined: true, start: START }]]) })), []);
  assert.deepStrictEqual(dueReminders([mtg()], now, state({ answers: new Map([['m1', { dismissed: true, start: START }]]) })), []);
});

test('snoozed: none until snoozedUntil, then a new key', () => {
  const st = state({ answers: new Map([['m1', { snoozedUntil: at('10:05'), snoozes: 1, start: START }]]) });
  assert.deepStrictEqual(dueReminders([mtg()], at('10:03'), st), []);
  const r = dueReminders([mtg()], at('10:05'), st);
  assert.strictEqual(r.length, 1); assert.strictEqual(r[0].key, `m1@${START}:now:1`);
});

test("moved meeting: an answer for the old start doesn't count", () => {
  const st = state({ answers: new Map([['m1', { dismissed: true, start: START }]]) });
  const moved = mtg({ start: at('11:00'), end: at('11:30') });
  const r = dueReminders([moved], at('10:55'), st);
  assert.deepStrictEqual(r.map((x) => x.kind), ['soon']);
});

test('pendingCount counts due, unanswered meetings', () => {
  const a = mtg(); const b = mtg({ id: 'm2', start: at('10:03'), end: at('11:00') }); const c = mtg({ id: 'm3', start: at('12:00'), end: at('12:30') });
  assert.strictEqual(pendingCount([a, b, c], at('10:01'), state()), 2);
  const st = state({ answers: new Map([['m1', { dismissed: true, start: START }]]) });
  assert.strictEqual(pendingCount([a, b, c], at('10:01'), st), 1);
});

test('pendingCount: a snoozed meeting still counts until joined, dismissed or ended (final review, finding 4)', () => {
  const snoozed = state({ answers: new Map([['m1', { snoozedUntil: at('10:05'), snoozes: 1, start: START }]]) });
  assert.deepStrictEqual(dueReminders([mtg()], at('10:03'), snoozed), [], 'nothing to deliver while snoozed');
  assert.strictEqual(pendingCount([mtg()], at('10:03'), snoozed), 1, 'but the badge stays');
  assert.deepStrictEqual(pendingReminders([mtg()], at('10:03'), snoozed).map((r) => [r.key, r.kind, r.snoozed]), [[`m1@${START}:now:1`, 'now', true]], 'its next key');
  assert.strictEqual(pendingCount([mtg()], at('10:30'), snoozed), 0, 'ended');
  const soonSnoozed = state({ answers: new Map([['m1', { snoozedUntil: START, start: START }]]) });
  assert.strictEqual(pendingCount([mtg()], at('09:57'), soonSnoozed), 1, 'the 5-minute one snoozed to the start');
  for (const st of [{ joined: true }, { dismissed: true }]) {
    assert.strictEqual(pendingCount([mtg()], at('10:03'), state({ answers: new Map([['m1', Object.assign({ snoozedUntil: at('10:05'), snoozes: 1, start: START }, st)]]) })), 0);
  }
  assert.strictEqual(pendingCount([mtg()], at('10:03'), state({ silenced: new Set(['m1']), answers: snoozed.answers })), 0, 'silenced');
});

test('bellOf: on, off, seriesOff', () => {
  assert.strictEqual(bellOf(mtg(), state()), 'on');
  assert.strictEqual(bellOf(mtg(), state({ silenced: new Set(['m1']) })), 'off');
  assert.strictEqual(bellOf(mtg({ seriesId: 's1' }), state({ silencedSeries: new Set(['s1']) })), 'seriesOff');
});
