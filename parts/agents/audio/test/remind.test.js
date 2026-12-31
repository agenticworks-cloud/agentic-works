'use strict';
require('../../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createDesk } = require('../src/remind');

const R = { key: 'm1@100:0', id: 'm1', kind: 'now', title: 'Acme sync', place: '', start: 100, end: 200, joinable: true, text: 'Acme sync starts now' };

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'aw-remind-')); }
function notifierOf(answer, available = true) {
  const n = { available, shown: [], show: async (o) => { n.shown.push(o); return answer; } };
  return n;
}
function modalOf(answer) {
  const m = async (text, labels) => { m.shown.push({ text, labels }); return answer; };
  m.shown = [];
  return m;
}
const desk = (dir, o) => createDesk(Object.assign({ dir, notifier: notifierOf(null), focused: () => false, modal: modalOf(undefined), now: () => 5 }, o));

test('two desks on one dir: one notification', async () => {
  const dir = tmp();
  const n = notifierOf('dismiss');
  const a = desk(dir, { notifier: n }), b = desk(dir, { notifier: n });
  const [x, y] = await Promise.all([a.remind(R), b.remind(R)]);
  assert.strictEqual(n.shown.length, 1);
  assert.deepStrictEqual([x.answer, y.answer].sort(), ['dismiss', null]);
  assert.deepStrictEqual(n.shown[0].buttons.map((b) => b.id), ['join', 'snooze', 'dismiss']);
});

test('the dialog only when focused and kind now, once across desks', async () => {
  const dir = tmp();
  const m = modalOf('Join');
  const a = desk(dir, { focused: () => true, modal: m }), b = desk(dir, { focused: () => true, modal: m });
  const r = await a.remind(R);
  assert.strictEqual(r.answer, 'join');
  assert.deepStrictEqual((await b.remind({ ...R, key: R.key })).answer, 'join');   // answered: nothing more shown
  assert.strictEqual(m.shown.length, 1);
  assert.deepStrictEqual(m.shown[0].labels, ['Join', 'Snooze 5m', 'Dismiss']);

  const m2 = modalOf('Join');
  const unfocused = desk(tmp(), { focused: () => false, modal: m2 });
  assert.strictEqual((await unfocused.remind(R)).answer, null);
  const soon = desk(tmp(), { focused: () => true, modal: m2 });
  assert.strictEqual((await soon.remind({ ...R, kind: 'soon' })).answer, null);
  assert.strictEqual(m2.shown.length, 0);
});

test('two focused desks racing: one dialog', async () => {
  const dir = tmp();
  const m = modalOf('Dismiss');
  const a = desk(dir, { focused: () => true, modal: m }), b = desk(dir, { focused: () => true, modal: m });
  const [x, y] = await Promise.all([a.remind(R), b.remind(R)]);
  assert.strictEqual(m.shown.length, 1);
  assert.deepStrictEqual([x.answer, y.answer].sort(), ['dismiss', null]);
});

test('Escape in the dialog is snooze', async () => {
  const d = desk(tmp(), { focused: () => true, modal: modalOf(undefined) });
  assert.strictEqual((await d.remind(R)).answer, 'snooze');
});

test('an answer is readable by another desk\'s answers()', async () => {
  const dir = tmp();
  const a = desk(dir, { focused: () => true, modal: modalOf('Snooze 5m') });
  await a.remind(R);
  const b = desk(dir);
  assert.deepStrictEqual(b.answers([R.key, 'other']), { [R.key]: 'snooze' });
  const files = fs.readdirSync(path.join(dir, 'answers'));
  assert.strictEqual(files.length, 1);
  assert.strictEqual(fs.statSync(path.join(dir, 'answers', files[0])).mode & 0o777, 0o600);
  assert.strictEqual(fs.statSync(path.join(dir, 'answers')).mode & 0o777, 0o700);
});

test('no notifier: the dialog still shows when focused', async () => {
  const m = modalOf('Dismiss');
  const d = desk(tmp(), { notifier: notifierOf(null, false), focused: () => true, modal: m });
  assert.strictEqual((await d.remind(R)).answer, 'dismiss');
  assert.strictEqual(m.shown.length, 1);
  const none = desk(tmp(), { notifier: notifierOf(null, false) });
  assert.strictEqual((await none.remind(R)).answer, null);
});

test('an answered key returns its answer without showing anything', async () => {
  const dir = tmp();
  await desk(dir, { focused: () => true, modal: modalOf('Join') }).remind(R);
  const n = notifierOf('dismiss'), m = modalOf('Dismiss');
  const r = await desk(dir, { notifier: n, focused: () => true, modal: m }).remind(R);
  assert.strictEqual(r.answer, 'join');
  assert.strictEqual(n.shown.length + m.shown.length, 0);
});

test('the notification and the dialog together: the first answer wins and stays', async () => {
  const dir = tmp();
  let release;
  const n = { available: true, shown: [], show: () => new Promise((res) => { release = res; }) };
  const m = modalOf('Snooze 5m');
  const d = desk(dir, { notifier: n, focused: () => true, modal: m });
  const p = d.remind(R);
  assert.strictEqual((await p).answer, 'snooze');
  release('join');
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(d.answers([R.key]), { [R.key]: 'snooze' });
});

test('Join is left out when the meeting has no link', async () => {
  const n = notifierOf('snooze'), m = modalOf('Dismiss');
  const d = desk(tmp(), { notifier: n, focused: () => true, modal: m });
  await d.remind({ ...R, joinable: false });
  assert.deepStrictEqual(n.shown[0].buttons.map((b) => b.id), ['snooze', 'dismiss']);
  assert.deepStrictEqual(m.shown[0].labels, ['Snooze 5m', 'Dismiss']);
});

test('a notification closed with no button leaves the dialog to answer', async () => {
  const d = desk(tmp(), { notifier: notifierOf(null), focused: () => true, modal: modalOf('Join') });
  assert.strictEqual((await d.remind(R)).answer, 'join');
});

test('an answer held already comes back marked known: the caller records it and opens nothing', async () => {
  const dir = tmp();
  const first = await desk(dir, { focused: () => true, modal: modalOf('Join') }).remind(R);
  assert.deepStrictEqual(first, { answer: 'join' }, 'its own answer: not known');
  assert.deepStrictEqual(await desk(dir).remind(R), { answer: 'join', known: true });
});

// ---- final review, finding 1: an answer the other surface gives later, while the meeting is still on
const KEY0 = 'm1@100:now:0', KEY1 = 'm1@100:now:1';
const R0 = { ...R, key: KEY0 };
/** A dialog that stays up until the test closes it: m.close(label). */
function openModal() {
  const m = async (text, labels) => { m.shown.push({ text, labels }); return new Promise((r) => { m.close = r; }); };
  m.shown = [];
  return m;
}
/** A notification that stays out until answered (n.answer(id)) or closed by the desk (n.aborted). */
function heldNotifier() {
  const n = { available: true, shown: [], aborted: 0 };
  n.show = (o) => new Promise((res) => {
    n.shown.push(o); n.answer = res;
    if (o.signal) o.signal.addEventListener('abort', () => { n.aborted++; res(null); });
  });
  return n;
}
const tick = () => new Promise((r) => setTimeout(r, 5));

test('Snooze on the notification, then Dismiss in the dialog still up: the Dismiss counts for the meeting', async () => {
  const dir = tmp();
  const m = openModal();
  const d = desk(dir, { notifier: notifierOf('snooze'), focused: () => true, modal: m });
  assert.deepStrictEqual(await d.remind(R0), { answer: 'snooze', open: true }, 'the dialog is still up');
  const f = d.remind({ ...R0, follow: true });
  m.close('Dismiss');
  assert.deepStrictEqual(await f, { answer: 'dismiss' }, "the host following this window's dialog gets it");
  // every window sees it, for the meeting's later keys too
  const other = desk(dir);
  assert.deepStrictEqual(other.answers([KEY0, KEY1]), { [KEY0]: 'dismiss', [KEY1]: 'dismiss' });
  assert.deepStrictEqual(await other.remind({ ...R0, key: KEY1 }), { answer: 'dismiss', known: true });
});

test('Snooze on the notification, then Join in the dialog: the Join reaches the follow; a late Snooze is nothing', async () => {
  const m = openModal();
  const d = desk(tmp(), { notifier: notifierOf('snooze'), focused: () => true, modal: m });
  await d.remind(R0);
  const f = d.remind({ ...R0, follow: true });
  m.close('Join');
  assert.deepStrictEqual(await f, { answer: 'join' });

  const m2 = openModal();
  const d2 = desk(tmp(), { notifier: notifierOf('snooze'), focused: () => true, modal: m2 });
  await d2.remind(R0);
  const f2 = d2.remind({ ...R0, follow: true });
  m2.close(undefined);   // Escape: snoozed again, already snoozed
  assert.deepStrictEqual(await f2, { answer: null });
  assert.deepStrictEqual(d2.answers([KEY1]), {});
  assert.deepStrictEqual(await d2.remind({ ...R0, follow: true }), { answer: null }, 'nothing open: nothing to follow');
});

test('the dialog answering first closes the notification', async () => {
  const n = heldNotifier();
  const d = desk(tmp(), { notifier: n, focused: () => true, modal: modalOf('Join') });
  assert.deepStrictEqual(await d.remind(R0), { answer: 'join' });
  await tick();
  assert.strictEqual(n.aborted, 1, 'notify-send is stopped, its notification taken down');
});

test('a Join or Dismiss closes the notifications still out for that meeting in this desk', async () => {
  const n = heldNotifier();
  const m = openModal();
  const d = desk(tmp(), { notifier: n, focused: () => true, modal: m });
  const p0 = d.remind(R0);                   // notification and dialog
  await tick();
  n.answer('snooze');
  assert.deepStrictEqual(await p0, { answer: 'snooze', open: true });
  const p1 = d.remind({ ...R0, key: KEY1 });   // 5 minutes on: its notification; the first dialog is still up
  await tick();
  assert.strictEqual(m.shown.length, 1, 'no second dialog');
  m.close('Dismiss'); await tick();
  assert.strictEqual(n.aborted, 1, "now:1's notification is taken down");
  assert.deepStrictEqual(await p1, { answer: null });
});

// ---- final review, finding 2: the notification still out (notify-send --wait), the window brought forward later
test('a start reminder whose notification is still out gets its dialog when the window comes forward', async () => {
  const n = heldNotifier();
  const m = openModal();
  let front = false;
  const d = desk(tmp(), { notifier: n, focused: () => front, modal: m });
  const p = d.remind(R0);
  await tick();
  assert.strictEqual(m.shown.length, 0, 'not in front: no dialog');
  d.focus(); await tick();
  assert.strictEqual(m.shown.length, 0, 'focus() while still not in front: none');
  front = true; d.focus(); await tick();
  assert.strictEqual(m.shown.length, 1, 'in front: the dialog');
  d.focus(); await tick();
  assert.strictEqual(m.shown.length, 1, 'once');
  m.close('Join');
  assert.deepStrictEqual(await p, { answer: 'join' });
  await tick();
  assert.strictEqual(n.aborted, 1, 'and the notification is taken down');
});

test("Agentic Works knows that he is here where VS Code's word is no: the dialog comes with the reminder, or with the next look at the answers", async () => {
  for (const [here, focused, shown] of [[true, false, 1], [false, false, 0], [undefined, false, 0], [false, true, 1], [undefined, true, 1]]) {
    const m = modalOf('Dismiss');
    await desk(tmp(), { focused: () => focused, modal: m }).remind({ ...R, here });
    assert.strictEqual(m.shown.length, shown, `${here}, VS Code ${focused}`);
  }
  // one whose notification is still out, as he comes back
  const m = openModal(), d = desk(tmp(), { notifier: heldNotifier(), modal: m });
  d.remind({ ...R0, here: false }); d.remind({ ...R0, key: 'm2@100:soon', id: 'm2', kind: 'soon', here: true });
  await tick();
  for (const [here, shown] of [[undefined, 0], [false, 0], [true, 1], [true, 1]]) {
    assert.deepStrictEqual(d.answers([R0.key], here), {});
    await tick();
    assert.strictEqual(m.shown.length, shown, String(here));
  }
});

test('on focus: no dialog for a soon reminder, one claimed by another window, or one answered elsewhere; one at a time', async () => {
  const dir = tmp();
  let front = false;
  const m = openModal();
  const d = desk(dir, { notifier: heldNotifier(), focused: () => front, modal: m });
  d.remind({ ...R0, key: 'm1@100:soon', kind: 'soon', text: 'Acme sync in 5 min' });
  d.remind({ ...R0, key: 'm2@100:now:0', id: 'm2', text: 'Acme review starts now' });
  d.remind({ ...R0, key: 'm3@100:now:0', id: 'm3', text: 'Acme retro starts now' });
  d.remind({ ...R0, key: 'm4@100:now:0', id: 'm4', text: 'Acme planning starts now' });
  await tick();
  // m2's dialog is up in another window; m3 dismissed in another window
  const other = desk(dir, { notifier: notifierOf(null, false), focused: () => true, modal: openModal() });
  other.remind({ ...R0, key: 'm2@100:now:0', id: 'm2' });
  const third = desk(dir, { notifier: notifierOf(null, false), focused: () => true, modal: modalOf('Dismiss') });
  await third.remind({ ...R0, key: 'm3@100:now:0', id: 'm3' });
  front = true; d.focus(); await tick();
  assert.deepStrictEqual(m.shown.map((x) => x.text), ['Acme planning starts now'], 'm4 only');
  d.focus(); await tick();
  assert.strictEqual(m.shown.length, 1, 'one dialog at a time');
});

test('two start reminders out: the second dialog comes when the first closes, while in front', async () => {
  let front = false;
  const m = openModal();
  const d = desk(tmp(), { notifier: heldNotifier(), focused: () => front, modal: m });
  const p2 = d.remind({ ...R0, key: 'm2@100:now:0', id: 'm2', text: 'Acme review starts now' });
  const p3 = d.remind({ ...R0, key: 'm3@100:now:0', id: 'm3', text: 'Acme retro starts now' });
  await tick();
  front = true; d.focus(); await tick();
  m.close('Dismiss');
  assert.deepStrictEqual(await p2, { answer: 'dismiss' });
  await tick();
  assert.deepStrictEqual(m.shown.map((x) => x.text), ['Acme review starts now', 'Acme retro starts now']);
  m.close('Join');
  assert.deepStrictEqual(await p3, { answer: 'join' });
});

// ---- final review, finding 8: the claims and answers are pruned
test('prune drops claims and answers older than two days, and keeps newer ones', async () => {
  const dir = tmp();
  const DAY = 86400000;
  let t = Date.now();
  const d = desk(dir, { focused: () => true, modal: modalOf('Join'), now: () => t, notifier: notifierOf(null) });
  await d.remind({ ...R0, key: 'old@1:now:0', id: 'old' });
  const files = (sub) => fs.readdirSync(path.join(dir, sub));
  const old = Date.now() / 1000 - 3 * 86400;
  for (const sub of ['claims', 'answers']) for (const f of files(sub)) fs.utimesSync(path.join(dir, sub, f), old, old);
  await d.remind({ ...R0, key: 'new@2:now:0', id: 'new' });
  const before = [files('claims').length, files('answers').length];
  d.prune();
  assert.deepStrictEqual(d.answers(['old@1:now:0', 'new@2:now:0']), { 'new@2:now:0': 'join' }, 'the old answer is gone');
  assert.deepStrictEqual([files('claims').length, files('answers').length], [before[0] / 2, before[1] / 2]);
  t += 3 * DAY; d.prune();
  assert.deepStrictEqual([files('claims').length, files('answers').length], [0, 0], 'two days on, the rest');
  desk(tmp()).prune();   // no folders yet: nothing to do, no error
});

test('no second dialog while this desk\'s dialog is still open; the next one after it closes', async () => {
  // the first dialog stays up; its notification is answered Snooze, so the start reminder comes again (now:1)
  let close;
  const m = async (text, labels) => { m.shown.push({ text, labels }); return new Promise((r) => { close = r; }); };
  m.shown = [];
  const d = desk(tmp(), { notifier: notifierOf('snooze'), focused: () => true, modal: m });
  assert.strictEqual((await d.remind(R)).answer, 'snooze', 'from the notification, the dialog still open');
  const again = { ...R, key: 'm1@100:now:1' };
  assert.deepStrictEqual(await d.remind({ ...again }), { answer: 'snooze' }, 'its notification only');
  assert.strictEqual(m.shown.length, 1, 'no second dialog');
  close('Dismiss'); await new Promise((r) => setTimeout(r, 5));
  const third = { ...R, key: 'm1@100:now:2' };
  const p = d.remind(third);
  await new Promise((r) => setTimeout(r, 5));
  assert.strictEqual(m.shown.length, 2, 'closed: the next one shows');
  close('Join');
  assert.strictEqual((await p).answer, 'snooze', 'its notification answered first');
});
