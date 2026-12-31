'use strict';
// The reminders' host (note 313): the minute tick, delivery to the companion or the dialog, answers and the badge.
// A fake clock and timers, a store on a temp dir, a fake companion and dialog. Made-up meetings.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { createReminderStore } = require('../src/reminderStore');
const { createReminderHost, NO_COMPANION } = require('../src/reminderHost');
const { SNOOZE_MS } = require('../src/reminders');

const at = (hm) => Date.parse(`2026-12-18T${hm}:00Z`);
const START = at('10:00'); const END = at('10:30');
function mtg(o = {}) {
  return Object.assign({ id: 'm1', title: 'Acme sync', start: START, end: END, allDay: false, day: null, place: 'Room 4B',
    online: true, joinUrl: 'https://example.com/join/m1', webLink: null, organizer: 'Ann Sample', response: 'accepted', seriesId: null }, o);
}
const settle = () => new Promise((r) => setTimeout(r, 5));

function storeDir(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reminder-host-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return path.join(root, 'teams', 'reminders', 'acct-1');
}
function fakeTimers() {
  const ticks = new Map(); let n = 0;
  return { setInterval: (fn, ms) => { ticks.set(++n, { fn, ms }); return n; }, clearInterval: (id) => { ticks.delete(id); },
    fire() { for (const x of [...ticks.values()]) x.fn(); }, count: () => ticks.size, ms: () => [...ticks.values()].map((x) => x.ms) };
}
/** A companion whose answers the test gives: answer(key, a) resolves that remind; recorded[key] answers() returns. */
function fakeCompanion(present = true) {
  const asked = []; const waiting = new Map(); const recorded = {}; const looks = [];   // looks: whether he is here, by each answers()
  return {
    asked, recorded, looks,
    has: async () => present,
    // a follow (remind with follow: true) waits under `${key}#follow`
    remind: (r) => { asked.push(r); return new Promise((resolve) => waiting.set(r.follow ? r.key + '#follow' : r.key, resolve)); },
    answers: async (keys, here) => { looks.push(here); const out = {}; for (const k of keys) if (recorded[k]) out[k] = recorded[k]; return out; },
    answer(key, a) { this.answerWith(key, { answer: a }); },
    answerWith(key, res) { const f = waiting.get(key); waiting.delete(key); f(res); },
  };
}
/** A host on `dir` with a clock `clock.t`; o overrides its parts. */
function makeHost(t, dir, o = {}) {
  const clock = o.clock || { t: at('09:50') };
  const store = o.store || createReminderStore({ dir, watch: () => null });
  const badges = []; const joins = []; const logs = []; const dialogs = [];
  const timers = o.timers || fakeTimers();
  const companion = o.companion || fakeCompanion();
  const state = { list: o.meetings || [mtg()], on: true, focused: o.focused !== undefined ? o.focused : true };
  const host = createReminderHost({
    store, meetings: () => state.list, on: () => state.on, now: () => clock.t, timers, focused: () => state.focused, companion,
    modal: o.modal || ((r) => { dialogs.push(r); return new Promise((resolve) => { r.answer = resolve; }); }),
    join: async (id) => { joins.push(id); }, onBadge: (count, tooltip) => badges.push({ count, tooltip }), log: (l) => logs.push(String(l)),
  });
  t.after(() => { host.stop(); store.dispose(); });
  return { host, store, clock, badges, joins, logs, dialogs, timers, companion, state, badge: () => badges.at(-1) };
}

test('a due soon goes to the companion once, with its text', async (t) => {
  const h = makeHost(t, storeDir(t));
  assert.deepStrictEqual(h.timers.ms(), [60000], 'a tick every minute');
  await h.host.tick();
  assert.deepStrictEqual([h.companion.asked.length, h.badge()], [0, { count: 0, tooltip: '' }], 'nothing due at 9:50');
  h.clock.t = at('09:55');
  h.timers.fire(); await h.host.tick(); await h.host.tick();
  assert.strictEqual(h.companion.asked.length, 1, 'once, however many ticks');
  assert.deepStrictEqual(h.companion.asked[0], { key: `m1@${START}:soon`, id: 'm1', kind: 'soon', title: 'Acme sync', place: 'Room 4B',
    start: START, end: END, joinable: true, text: 'Acme sync in 5 min · Room 4B', here: true });
  assert.deepStrictEqual(h.badge(), { count: 1, tooltip: 'Acme sync in 5 min' });
  // at the start: the start reminder, a new key; the place left out when there is none
  h.state.list = [mtg({ place: '' })];
  h.clock.t = START; await h.host.tick();
  assert.deepStrictEqual(h.companion.asked.map((r) => r.text), ['Acme sync in 5 min · Room 4B', 'Acme sync starts now']);
  assert.deepStrictEqual(h.badge(), { count: 1, tooltip: 'Acme sync now' });
  assert.deepStrictEqual(h.dialogs, [], 'the companion shows the dialog, not this host');
  assert.deepStrictEqual(h.logs, []);
});

test('the companion is told whether he is in this window, with a reminder and with each look at the answers', async (t) => {
  const h = makeHost(t, storeDir(t), { focused: false });
  h.clock.t = START; await h.host.tick();
  h.state.focused = true; await h.host.tick();
  assert.deepStrictEqual([h.companion.asked.map((r) => r.here), h.companion.looks], [[false], [false, true]]);
});

test('no companion: now + focused shows the modal once across two hosts on one store; unfocused shows none', async (t) => {
  const dir = storeDir(t); const clock = { t: START };
  const a = makeHost(t, dir, { clock, companion: fakeCompanion(false) });
  const b = makeHost(t, dir, { clock, companion: fakeCompanion(false) });
  const c = makeHost(t, dir, { clock, companion: fakeCompanion(false), focused: false });
  await c.host.tick();
  assert.deepStrictEqual(c.dialogs, [], 'not in front: none');
  await a.host.tick(); await b.host.tick(); await a.host.tick();
  assert.deepStrictEqual([a.dialogs.length, b.dialogs.length], [1, 0]);
  assert.strictEqual(a.dialogs[0].text, 'Acme sync starts now · Room 4B');
  assert.deepStrictEqual(a.logs, [NO_COMPANION], 'logged once');
  assert.strictEqual(NO_COMPANION, "Meeting reminders: no desktop notifications in this window (Agentic Works Audio isn't running on this computer)");
  // a soon reminder without the companion: the badge only
  const d = makeHost(t, storeDir(t), { companion: fakeCompanion(false), clock: { t: at('09:56') } });
  await d.host.tick();
  assert.deepStrictEqual([d.dialogs.length, d.badge()], [0, { count: 1, tooltip: 'Acme sync in 5 min' }]);
});

test('join answer opens the meeting and marks it joined; snooze delays by 5 minutes with a new key; dismiss stops it', async (t) => {
  const dir = storeDir(t); const clock = { t: START };
  const two = mtg({ id: 'm2', title: 'Acme review', place: '' });
  const three = mtg({ id: 'm3', title: 'Acme retro', place: '' });
  const h = makeHost(t, dir, { clock, meetings: [mtg(), two, three] });
  await h.host.tick();
  assert.deepStrictEqual(h.companion.asked.map((r) => r.key), [`m1@${START}:now:0`, `m2@${START}:now:0`, `m3@${START}:now:0`]);
  assert.strictEqual(h.badge().count, 3);
  h.companion.answer(`m1@${START}:now:0`, 'join'); await settle();
  assert.deepStrictEqual(h.joins, ['m1']);
  assert.strictEqual(h.store.state().answers.get('m1').joined, true);
  h.companion.answer(`m2@${START}:now:0`, 'snooze'); await settle();
  assert.deepStrictEqual(h.store.state().answers.get('m2'), { start: START, snoozedUntil: START + SNOOZE_MS, snoozes: 1 });
  h.companion.answer(`m3@${START}:now:0`, 'dismiss'); await settle();
  assert.strictEqual(h.store.state().answers.get('m3').dismissed, true);
  assert.deepStrictEqual(h.badge(), { count: 1, tooltip: 'Acme review now' }, 'm2 snoozed keeps its badge');
  clock.t = START + SNOOZE_MS; await h.host.tick();
  assert.deepStrictEqual(h.companion.asked.slice(3).map((r) => r.key), [`m2@${START}:now:1`], 'm2 again, a new key; m1 and m3 not');
  assert.deepStrictEqual(h.badge(), { count: 1, tooltip: 'Acme review now' });
  // a snooze on the 5-minute reminder means "at the start"
  const s = makeHost(t, storeDir(t), { clock: { t: at('09:56') } });
  await s.host.tick();
  s.companion.answer(`m1@${START}:soon`, 'snooze'); await settle();
  assert.deepStrictEqual(s.store.state().answers.get('m1'), { start: START, snoozedUntil: START });
  s.clock.t = START; await s.host.tick();
  assert.deepStrictEqual(s.companion.asked.map((r) => r.key), [`m1@${START}:soon`, `m1@${START}:now:0`]);
  // no answer (the notification closed): the badge stays, nothing recorded
  s.companion.answer(`m1@${START}:now:0`, null); await settle();
  assert.deepStrictEqual([s.companion.asked.length, s.badge().count, s.store.state().answers.get('m1').snoozes], [2, 1, undefined]);
  // the dialog with no companion: Escape (snooze) and Join
  const d = makeHost(t, storeDir(t), { clock: { t: START }, companion: fakeCompanion(false) });
  await d.host.tick();
  d.dialogs[0].answer('join'); await settle();
  assert.deepStrictEqual([d.joins, d.store.state().answers.get('m1').joined], [['m1'], true]);
});

test('an answer from another window (companion.answers) clears the badge here', async (t) => {
  const dir = storeDir(t); const clock = { t: START };
  const comp = fakeCompanion();
  const h = makeHost(t, dir, { clock, companion: comp, meetings: [mtg(), mtg({ id: 'm2', title: 'Acme review' })] });
  await h.host.tick();
  assert.strictEqual(h.badge().count, 2);
  comp.recorded[`m1@${START}:now:0`] = 'join';
  comp.recorded[`m2@${START}:now:0`] = 'snooze';
  await h.host.tick();
  assert.deepStrictEqual(h.badge(), { count: 1, tooltip: 'Acme review now' }, 'm1 joined; m2 snoozed keeps its badge');
  assert.deepStrictEqual(h.joins, [], "another window's Join opens nothing here");
  assert.strictEqual(h.store.state().answers.get('m1').joined, true);
  assert.deepStrictEqual(h.store.state().answers.get('m2'), { start: START, snoozedUntil: START + SNOOZE_MS, snoozes: 1 });
  // the same snooze folded again, later, by a second window: still one snooze
  clock.t = START + 60000;
  const other = makeHost(t, dir, { clock, companion: comp, meetings: [mtg(), mtg({ id: 'm2', title: 'Acme review' })] });
  await other.host.tick();
  assert.deepStrictEqual(h.store.state().answers.get('m2'), { start: START, snoozedUntil: START + SNOOZE_MS, snoozes: 1 });
  // the own answer of the first window, arriving after the fold, is not applied twice
  h.companion.answer(`m2@${START}:now:0`, 'snooze'); await settle();
  assert.deepStrictEqual(h.store.state().answers.get('m2'), { start: START, snoozedUntil: START + SNOOZE_MS, snoozes: 1 });
});

test('a start reminder the companion answered null is sent again at the next tick, so a window brought forward gets the dialog', async (t) => {
  const h = makeHost(t, storeDir(t), { clock: { t: START } });
  await h.host.tick();
  const key = `m1@${START}:now:0`;
  h.companion.answer(key, null); await settle();   // no window in front: the companion showed only the notification
  assert.strictEqual(h.companion.asked.length, 1, 'not at once: no loop');
  h.clock.t = START + 60000; await h.host.tick();   // the minute tick, or the window coming forward
  assert.deepStrictEqual(h.companion.asked.map((r) => r.key), [key, key]);
  await h.host.tick();
  assert.strictEqual(h.companion.asked.length, 2, 'not while in flight');
  h.companion.answer(key, 'join'); await settle();
  assert.deepStrictEqual([h.joins, h.badge().count], [['m1'], 0]);
  // a 5-minute reminder answered null is not sent again (no dialog for it)
  const s = makeHost(t, storeDir(t), { clock: { t: at('09:56') } });
  await s.host.tick();
  s.companion.answer(`m1@${START}:soon`, null); await settle(); await s.host.tick();
  assert.strictEqual(s.companion.asked.length, 1);
});

test('an answer the companion already held (another window or machine) is recorded, not opened again here', async (t) => {
  const dir = storeDir(t); const clock = { t: START };
  const key = `m1@${START}:now:0`;
  // folded before delivering: the key isn't sent at all
  const comp = fakeCompanion(); comp.recorded[key] = 'join';
  const a = makeHost(t, dir, { clock, companion: comp });
  await a.host.tick();
  assert.deepStrictEqual([comp.asked.length, a.joins, a.store.state().answers.get('m1').joined, a.badge().count], [0, [], true, 0]);
  // answered elsewhere between this host's fold and its delivery: the companion says it is a known answer
  const comp2 = fakeCompanion();
  comp2.remind = (r) => { comp2.asked.push(r); return Promise.resolve({ answer: 'join', known: true }); };
  const b = makeHost(t, storeDir(t), { clock, companion: comp2 });
  await b.host.tick(); await settle();
  assert.deepStrictEqual([comp2.asked.length, b.joins, b.store.state().answers.get('m1').joined], [1, [], true]);
});

test('a look at the answers that fails is logged, and the reminder goes out all the same', async (t) => {
  const comp = Object.assign(fakeCompanion(), { answers: async () => { throw new Error('No answer.'); } });
  const h = makeHost(t, storeDir(t), { companion: comp });
  h.clock.t = at('09:55'); await h.host.tick();
  assert.deepStrictEqual([comp.asked.length, h.logs], [1, ['Error: No answer.']]);
});

test('a late answer for a dismissed or ended meeting does nothing', async (t) => {
  const dir = storeDir(t); const clock = { t: START };
  const h = makeHost(t, dir, { clock, meetings: [mtg(), mtg({ id: 'm2', title: 'Acme review' })] });
  await h.host.tick();
  h.store.answer('m1', START, { dismissed: true });   // dismissed in another window, its notification still out here
  h.companion.answer(`m1@${START}:now:0`, 'join'); await settle();
  assert.deepStrictEqual([h.joins, h.store.state().answers.get('m1').joined], [[], undefined]);
  clock.t = END;   // m2 ended, its dialog still open
  h.companion.answer(`m2@${START}:now:0`, 'snooze'); await settle();
  assert.strictEqual(h.store.state().answers.get('m2'), undefined);
  assert.deepStrictEqual(h.badge(), { count: 0, tooltip: '' });
});

test("a moved meeting: a late answer for the old start's reminder leaves the new start's dismissal alone", async (t) => {
  const START2 = at('10:15'); const END2 = at('10:45');
  const h = makeHost(t, storeDir(t), { clock: { t: START } });
  await h.host.tick();
  const oldKey = `m1@${START}:now:0`;
  assert.deepStrictEqual(h.companion.asked.map((r) => r.key), [oldKey]);
  // the meeting moves to 10:15 while the old start's notification is still out
  h.state.list = [mtg({ start: START2, end: END2 })];
  h.clock.t = at('10:10'); await h.host.tick();
  const newKey = `m1@${START2}:soon`;
  assert.deepStrictEqual(h.companion.asked.map((r) => r.key), [oldKey, newKey]);
  h.companion.answer(newKey, 'dismiss'); await settle();
  assert.deepStrictEqual(h.store.state().answers.get('m1'), { start: START2, dismissed: true });
  // the old notification's Snooze arrives late: it belongs to a start the meeting no longer has
  h.companion.answer(oldKey, 'snooze'); await settle();
  assert.deepStrictEqual(h.store.state().answers.get('m1'), { start: START2, dismissed: true }, 'the new start stays dismissed');
  await h.host.tick();
  assert.deepStrictEqual([h.companion.asked.length, h.badge()], [2, { count: 0, tooltip: '' }], 'no reminder for the new start comes back');
});

// final review, finding 1
test('a Snooze answered with the dialog still up: the host follows the dialog; its Join opens the meeting here, its Dismiss ends it', async (t) => {
  const h = makeHost(t, storeDir(t), { clock: { t: START }, meetings: [mtg(), mtg({ id: 'm2', title: 'Acme review' }), mtg({ id: 'm3', title: 'Acme retro' })] });
  await h.host.tick();
  const [k1, k2, k3] = ['m1', 'm2', 'm3'].map((id) => `${id}@${START}:now:0`);
  h.companion.answerWith(k1, { answer: 'snooze', open: true }); await settle();
  assert.deepStrictEqual(h.companion.asked.filter((r) => r.follow).map((r) => r.key), [k1], 'the open dialog is followed');
  assert.deepStrictEqual([h.store.state().answers.get('m1').snoozes, h.badge().count], [1, 3], 'snoozed, its badge kept');
  await h.host.tick();
  assert.strictEqual(h.companion.asked.filter((r) => r.follow).length, 1, 'followed once');
  h.companion.answer(k1 + '#follow', 'join'); await settle();
  assert.deepStrictEqual([h.joins, h.store.state().answers.get('m1').joined, h.badge().count], [['m1'], true, 2], 'Join in the dialog left up opens it, from this window');
  h.companion.answerWith(k2, { answer: 'snooze', open: true }); await settle();
  h.companion.answer(k2 + '#follow', 'dismiss'); await settle();
  assert.deepStrictEqual([h.store.state().answers.get('m2').dismissed, h.badge()], [true, { count: 1, tooltip: 'Acme retro now' }]);
  // the dialog closed with Snooze, or the meeting over before its Join: nothing more
  h.companion.answerWith(k3, { answer: 'snooze', open: true }); await settle();
  h.clock.t = END;
  h.companion.answer(k3 + '#follow', 'join'); await settle();
  assert.deepStrictEqual([h.joins, (h.store.state().answers.get('m3') || {}).joined], [['m1'], undefined], 'ended: nothing opens');
});

// final review, findings 1 and 4
test('during a snooze the badge stays, and a Join or Dismiss given elsewhere is folded in then', async (t) => {
  const comp = fakeCompanion();
  const h = makeHost(t, storeDir(t), { clock: { t: START }, companion: comp, meetings: [mtg(), mtg({ id: 'm2', title: 'Acme review' })] });
  await h.host.tick();
  comp.answer(`m1@${START}:now:0`, 'snooze'); comp.answer(`m2@${START}:now:0`, 'snooze'); await settle();
  assert.deepStrictEqual(h.badge(), { count: 2, tooltip: 'Acme sync now\nAcme review now' }, 'snoozed: still on the badge');
  h.clock.t = START + 60000;
  comp.recorded[`m1@${START}:now:1`] = 'dismiss';   // the dialog another window left up, answered for the meeting
  comp.recorded[`m2@${START}:now:1`] = 'join';
  await h.host.tick();
  assert.deepStrictEqual([h.store.state().answers.get('m1').dismissed, h.store.state().answers.get('m2').joined, h.joins], [true, true, []], 'recorded, opened nowhere here');
  assert.deepStrictEqual(h.badge(), { count: 0, tooltip: '' });
  assert.strictEqual(comp.asked.length, 2, 'nothing delivered during the snooze');
});

test('off (setting, signed out): badge 0, no deliveries', async (t) => {
  const h = makeHost(t, storeDir(t), { clock: { t: START } });
  h.state.on = false;
  await h.host.tick();
  assert.deepStrictEqual([h.companion.asked.length, h.badge()], [0, { count: 0, tooltip: '' }]);
  h.state.on = true; await h.host.tick();
  assert.deepStrictEqual([h.companion.asked.length, h.badge().count], [1, 1]);
  h.state.on = false; await h.host.tick();
  assert.deepStrictEqual(h.badge(), { count: 0, tooltip: '' });
  // stop: the tick's timer goes, and nothing after
  h.host.stop();
  assert.strictEqual(h.timers.count(), 0);
  h.state.on = true; await h.host.tick();
  assert.deepStrictEqual([h.companion.asked.length, h.badge()], [1, { count: 0, tooltip: '' }]);
});

test('joined(id) from Today stops its reminders', async (t) => {
  const h = makeHost(t, storeDir(t), { clock: { t: at('09:56') } });
  await h.host.tick();
  assert.strictEqual(h.badge().count, 1);
  await h.host.joined('m1');
  assert.strictEqual(h.store.state().answers.get('m1').joined, true);
  assert.deepStrictEqual(h.badge(), { count: 0, tooltip: '' });
  h.clock.t = START; await h.host.tick();
  assert.strictEqual(h.companion.asked.length, 1, 'no start reminder');
});

test('prune runs on a read meetings list only; no list (loading or failed) prunes nothing', async (t) => {
  const dir = storeDir(t);
  const h = makeHost(t, dir, { clock: { t: START } });
  h.store.answer('gone', START, { dismissed: true });
  h.state.list = null;
  await h.host.tick();
  assert.ok(h.store.state().answers.has('gone'), 'not read yet: kept');
  h.state.list = [mtg()];
  await h.host.tick();
  assert.ok(!h.store.state().answers.has('gone'), 'read: dropped');
});
