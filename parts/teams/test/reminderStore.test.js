'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createReminderStore } = require('../src/reminderStore');

function tmp() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reminder-store-'));
  return { root, dir: path.join(root, 'teams', 'reminders', 'acct-1') };
}
const cleanup = (t, root) => t.after(() => fs.rmSync(root, { recursive: true, force: true }));

test('silence and unsilence an id and a series round-trip through a second store on the same dir', (t) => {
  const { root, dir } = tmp(); cleanup(t, root);
  const a = createReminderStore({ dir });
  const b = createReminderStore({ dir });
  t.after(() => { a.dispose(); b.dispose(); });
  assert.deepStrictEqual([...b.state().silenced], []);
  a.silence('m1');
  a.silenceSeries('s1');
  assert.deepStrictEqual([...b.state().silenced], ['m1']);
  assert.deepStrictEqual([...b.state().silencedSeries], ['s1']);
  assert.ok(b.state().answers instanceof Map);
  b.unsilence('m1');
  b.unsilenceSeries('s1');
  assert.deepStrictEqual([...a.state().silenced], []);
  assert.deepStrictEqual([...a.state().silencedSeries], []);
});

test("two windows' silences, each read before the other wrote, are all kept", (t) => {
  const { root, dir } = tmp(); cleanup(t, root);
  const a = createReminderStore({ dir });
  const b = createReminderStore({ dir });
  t.after(() => { a.dispose(); b.dispose(); });
  a.state(); b.state();   // both have looked before either writes
  a.silence('x');
  b.silence('y');
  a.silence('z');
  const c = createReminderStore({ dir });
  t.after(() => c.dispose());
  for (const s of [a, b, c]) assert.deepStrictEqual([...s.state().silenced].sort(), ['x', 'y', 'z']);
});

test('answers merge: snooze then dismiss keeps both fields', (t) => {
  const { root, dir } = tmp(); cleanup(t, root);
  const s = createReminderStore({ dir });
  t.after(() => s.dispose());
  s.answer('m1', 1000, { snoozedUntil: 5000, snoozes: 1 });
  s.answer('m1', 1000, { dismissed: true });
  assert.deepStrictEqual(s.state().answers.get('m1'), { snoozedUntil: 5000, snoozes: 1, dismissed: true, start: 1000 });
  // the meeting moved: the old answers no longer apply
  s.answer('m1', 2000, { joined: true });
  assert.deepStrictEqual(s.state().answers.get('m1'), { joined: true, start: 2000 });
});

test('claimDialog is true once across two stores', (t) => {
  const { root, dir } = tmp(); cleanup(t, root);
  const a = createReminderStore({ dir });
  const b = createReminderStore({ dir });
  t.after(() => { a.dispose(); b.dispose(); });
  assert.strictEqual(a.claimDialog('m1@1000:soon'), true);
  assert.strictEqual(b.claimDialog('m1@1000:soon'), false);
  assert.strictEqual(a.claimDialog('m1@1000:soon'), false);
  assert.strictEqual(b.claimDialog('m1@1000:now:0'), true);
});

test("prune drops an ended meeting's answer and claims, keeps the series list", (t) => {
  const { root, dir } = tmp(); cleanup(t, root);
  const s = createReminderStore({ dir });
  t.after(() => s.dispose());
  s.silence('m1');
  s.silenceSeries('s1');
  s.answer('m1', 1000, { dismissed: true });
  s.answer('m2', 1000, { dismissed: true });
  s.answer('gone', 1000, { dismissed: true });
  s.claimDialog('m1@1000:soon');
  s.claimDialog('m1@1000:now:0');
  s.claimDialog('m2@1000:soon');
  s.claimDialog('gone@1000:soon');
  const meetings = [{ id: 'm1', start: 1000, end: 2000 }, { id: 'm2', start: 1000, end: 9000 }];
  s.prune(meetings, 2000);
  assert.deepStrictEqual([...s.state().answers.keys()], ['m2']);
  assert.strictEqual(s.claimDialog('m1@1000:soon'), true, 'an ended meeting\'s claim is gone');
  assert.strictEqual(s.claimDialog('m1@1000:now:0'), true);
  assert.strictEqual(s.claimDialog('gone@1000:soon'), true, 'a meeting no longer listed loses its claims');
  assert.strictEqual(s.claimDialog('m2@1000:soon'), false, 'a running meeting keeps its claim');
  assert.deepStrictEqual([...s.state().silenced], ['m1']);
  assert.deepStrictEqual([...s.state().silencedSeries], ['s1']);
});

test('onChange fires in the other store after a silence', async (t) => {
  const { root, dir } = tmp(); cleanup(t, root);
  const a = createReminderStore({ dir });
  const b = createReminderStore({ dir });
  t.after(() => { a.dispose(); b.dispose(); });
  let fired;
  const heard = new Promise((resolve) => { fired = resolve; });
  const sub = a.onChange(() => fired());
  t.after(() => sub.dispose());
  b.silence('m1');
  await Promise.race([heard, new Promise((_, rej) => setTimeout(() => rej(new Error('no change heard in 3 s')), 3000).unref())]);
  // a burst of writes is heard once
  let n = 0;
  sub.dispose();
  const sub2 = a.onChange(() => { n++; });
  t.after(() => sub2.dispose());
  for (let i = 0; i < 5; i++) b.silence('x' + i);
  await new Promise((r) => setTimeout(r, 500));
  assert.strictEqual(n, 1);
});

test('files are 600 and the folder 700', (t) => {
  const { root, dir } = tmp(); cleanup(t, root);
  const s = createReminderStore({ dir });
  t.after(() => s.dispose());
  s.silence('m1');
  s.answer('m1', 1000, { joined: true });
  s.claimDialog('m1@1000:soon');
  const mode = (p) => fs.statSync(p).mode & 0o777;
  assert.strictEqual(mode(dir), 0o700);
  assert.strictEqual(mode(path.join(dir, 'answers')), 0o700);
  assert.strictEqual(mode(path.join(dir, 'claims')), 0o700);
  assert.strictEqual(mode(path.join(dir, 'silenced.json')), 0o600);
  for (const sub of ['answers', 'claims']) {
    const names = fs.readdirSync(path.join(dir, sub));
    assert.strictEqual(names.length, 1);
    assert.strictEqual(mode(path.join(dir, sub, names[0])), 0o600);
  }
});

test('an answer given in another window is heard, as the silenced list is', async (t) => {
  const { root, dir } = tmp(); cleanup(t, root); let heard = 0;
  const a = createReminderStore({ dir }), b = createReminderStore({ dir }); t.after(() => { a.dispose(); b.dispose(); });
  b.answer('m0', 1, { joined: true });   // its folder is there before the watching starts
  a.onChange(() => { heard++; }); b.answer('m1', 1, { joined: true }); await new Promise((r) => setTimeout(r, 300)); assert.ok(heard > 0);
});
