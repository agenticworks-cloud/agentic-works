'use strict';
// The to-do list in a window (note 290): when its words are read for a time, and by which window, when an alert rings,
// and what the side bar and its icon are told. Its file is real, in a throwaway folder; the clock and the waits are not.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const TodoList = require('../src/todoList');
const { createTodos } = require('../src/todoHost');

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR, START = Date.UTC(2027, 0, 1, 6, 4), ZONE = 'America/Los_Angeles';
const IN_1_DAY = '{"words":["in 1 day"],"in":"1 day"}', OFFLINE = { ok: false, out: '', why: 'offline' };
const turn = () => new Promise((resolve) => setImmediate(resolve));

/**
 * A computer with a to-do list: `window()` opens a window on it, each with what it told its page (`told`), its icon's
 * number (`number`), what it asked the model (`asked`) and its waits (`waits`, each { ms, go }), its pages in the time
 * `zone`; `answer` is what the model says next, or a function of the question; `noCopy` why the clipboard takes nothing.
 */
function computer(t, items = []) {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'aw-todos-')), 'todo'), c = { at: START, answer: { ok: true, out: 'NONE', why: '' }, isOn: true, dir, windows: [] };
  // closed first: a window that is still having words read would make its folder anew
  t.after(() => { for (const w of c.windows) w.todos.close(); fs.rmSync(path.dirname(dir), { recursive: true, force: true }); });
  c.put = (now) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, TodoList.NAME), JSON.stringify({ items: now })); };
  c.list = () => TodoList.read(dir);
  /** What an agent leaves for the list, written at `at`; and what of that is still where it was left. */
  c.leave = (name, text, at) => { const file = path.join(dir, 'new', name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); fs.utimesSync(file, at / 1000, at / 1000); };
  c.left = () => fs.readdirSync(path.join(dir, 'new'));
  if (items.length) c.put(items);
  c.window = () => {
    const w = { told: [], number: null, asked: [], waits: [], copied: [], said: [], log: [], zone: ZONE };
    w.todos = createTodos({
      dir, isOn: () => c.isOn, zone: () => w.zone, now: () => c.at, random: () => 0.5,
      ask: async (question) => { w.asked.push(question); await turn(); return typeof c.answer === 'function' ? c.answer(question) : c.answer; },
      tell: (m) => w.told.push(m), badge: (n) => { w.number = n; }, copy: async (text) => { if (c.noCopy) throw new Error(c.noCopy); w.copied.push(text); }, warn: (text) => w.said.push(text), log: (l) => w.log.push(l),
      wait: (ms, go) => { const one = { ms, go, until: c.at + ms }; w.waits.push(one); return () => { w.waits = w.waits.filter((x) => x !== one); }; },
    });
    w.last = () => w.told.at(-1);
    w.add = async (text) => { await w.todos.asked({ do: 'add', text, zone: ZONE }); await w.still(); };
    w.still = async () => { for (let i = 0; i < 20; i++) await turn(); };
    w.read = () => w.asked.map((q) => /<todo>\n(.*)\n/.exec(q)[1]);   // the to-dos that it had read, in their order
    /** So much time goes by: each of its waits that is over by then goes, in their order. */
    w.pass = async (ms) => {
      const end = c.at + ms;
      for (let next; (next = w.waits.filter((x) => x.until <= end).sort((a, b) => a.until - b.until)[0]);) {
        c.at = Math.max(c.at, next.until); w.waits = w.waits.filter((x) => x !== next); next.go(); await w.still();
      }
      c.at = end;
    };
    c.windows.push(w);
    return w;
  };
  return c;
}
const A = { id: 'a', text: 'fix the bell', copied: false }, SET = { ...A, text: 'fix the bell in 1h', alert: { due: START + HOUR, said: ['in 1h'] } };

test('the page is told the list, and the words that it adds are read for a time at once', async (t) => {
  const c = computer(t, [A]), w = c.window();
  w.todos.show();
  assert.deepStrictEqual([w.told, w.number, w.waits], [[{ type: 'todo', items: [A], error: '' }], 0, []], 'nothing to wait for');
  c.answer = { ok: true, out: IN_1_DAY, why: '' };
  await w.add('check PR 12 in 1 day');
  const [, one] = c.list(), typed = { at: START, zone: ZONE };
  assert.deepStrictEqual({ ...one, id: '' }, { id: '', text: 'check PR 12 in 1 day', copied: false, alert: { due: START + DAY, said: ['in 1 day'] } });
  assert.deepStrictEqual(w.told.slice(1).map((m) => m.items[1].typed || m.items[1].alert.due), [typed, START + DAY], 'first as it was typed, then with its bell');
  assert.ok(w.asked.length === 1 && w.asked[0].includes('<todo>\ncheck PR 12 in 1 day\n</todo>') && w.asked[0].includes('at 22:04'), w.asked[0]);
  assert.deepStrictEqual(w.log, [`To-do ${one.id.slice(0, 8)}: alerts on 2027-01-01 at 22:04 (${ZONE})`]);
  assert.ok(!w.log.join().includes('PR 12'), 'its words are in no log');
});

test('one that was offered under an answer comes with its alert, and its words are not read', async (t) => {
  const c = computer(t, [A]), w = c.window(), alert = { due: START + HOUR, said: ['in 1h'] };
  w.todos.add({ text: 'ask Lee, in 1h', alert }); await w.still();
  const list = c.list(); assert.deepStrictEqual([list.map((x) => [x.text, x.alert]), w.last().items, w.asked], [[['fix the bell', undefined], ['ask Lee, in 1h', alert]], list, []]);
  await w.pass(HOUR); assert.strictEqual(w.number, 1);
  fs.writeFileSync(path.join(c.dir, TodoList.NAME), '{'); const told = w.told.length;
  assert.throws(() => w.todos.add({ text: 'ask Kim, in 1h', alert }), /list\.json: /); assert.deepStrictEqual([w.told.length, w.said], [told, []], 'whoever adds it says so');
});

test('one that an agent left is on the list as if typed here when its file was written, by the first window that looks', async (t) => {
  const c = computer(t, [A]), w = c.window(), other = c.window(); w.zone = 'Asia/Kolkata'; c.answer = { ok: true, out: IN_1_DAY, why: '' };
  w.todos.show(); assert.deepStrictEqual([w.last().items, w.log], [[A], []], 'nothing to take');
  c.leave('pr.txt', 'check PR 12 in 1 day\n', START - HOUR); c.leave('lee.txt', 'ask Lee in 1 day', START - 2 * HOUR);
  w.todos.show(); other.todos.show(); assert.deepStrictEqual(w.last().items.slice(1).map((x) => x.text), ['ask Lee in 1 day', 'check PR 12 in 1 day'], 'the page is told at once'); await w.still(); await other.still();
  assert.deepStrictEqual(c.list().slice(1).map((x) => [x.text, x.by, x.alert]), [['ask Lee in 1 day', 'agent', { due: START - 2 * HOUR + DAY, said: ['in 1 day'] }], ['check PR 12 in 1 day', 'agent', { due: START - HOUR + DAY, said: ['in 1 day'] }]]);
  assert.deepStrictEqual([w.asked.map((q) => /at \d\d:\d\d/.exec(q)[0]), other.asked, other.last().items.length, w.said, other.log], [['at 09:34', 'at 10:34'], [], 3, [], []]);
  assert.ok(w.log.includes('To-dos: 2 that agents left for the list') && !/PR 12|Lee/.test(w.log.join()), w.log.join('\n'));
  // it is read at once, as words typed here are, whatever failed before
  c.answer = OFFLINE; await w.add('one in 1 day'); await w.pass(MIN); assert.deepStrictEqual([w.asked.length, w.waits.map((x) => x.ms)], [4, [MIN, 5 * MIN]]);
  c.leave('kim.txt', 'ask Kim in 1 day', c.at); w.todos.show(); await w.still(); assert.deepStrictEqual([w.read().slice(4), w.waits.map((x) => x.ms)], [['ask Kim in 1 day'], [MIN, MIN]]);
});

test('what agents left stays where it is until a page of the window has said where the user is', async (t) => {
  const c = computer(t, [A]), w = c.window(); w.zone = null; c.leave('a.txt', 'ask Lee tomorrow', START);
  w.todos.show(); await w.still(); assert.deepStrictEqual([w.last().items, c.list(), c.left(), w.asked], [[A], [A], ['a.txt'], []]);
  w.zone = 'Asia/Seoul'; w.todos.show(); await w.still();
  assert.deepStrictEqual([c.list().length, c.left(), w.asked.map((q) => /on (.*?) \(/.exec(q)[1])], [2, [], ['Friday, January 1, 2027, at 15:04']]);
  w.zone = ''; c.leave('a.txt', 'ask Kim', START); w.todos.show(); assert.deepStrictEqual([c.list().length, c.left()], [3, []], 'a page that knows none has said so');
});

test('one that an agent left while alerts are off is on the list, and not read', async (t) => {
  const c = computer(t), w = c.window(); c.isOn = false; c.leave('a.txt', 'ask Lee tomorrow', START); w.todos.show(); await w.still();
  assert.deepStrictEqual([c.list().map((x) => [x.text, x.typed]), w.asked], [[['ask Lee tomorrow', undefined]], []]);
  c.isOn = true; w.todos.show(); await w.pass(HOUR); assert.deepStrictEqual(w.asked, []);
});

test('what agents left that cannot be put on the list stays where it is: this is said once, and tried again each minute', async (t) => {
  const c = computer(t, [A]), w = c.window(), file = path.join(c.dir, TodoList.NAME), cannot = 'what agents left for the to-do list could not be put on it: ';
  c.leave('a.txt', 'call Kim', START); fs.writeFileSync(file, '{'); w.todos.show(); w.todos.show(); await w.pass(5 * MIN);
  assert.deepStrictEqual([w.said, c.left(), w.waits.map((x) => x.ms)], [[`${cannot}${file}: it is not valid JSON`], ['a.txt'], [MIN]]);
  c.put([A]); await w.pass(MIN); assert.deepStrictEqual([c.list().map((x) => x.text), c.left(), w.waits], [['fix the bell', 'call Kim'], [], []]);
  // a list that can be read, and not written. It is said again, as it was possible meanwhile
  c.put([SET]); c.leave('b.txt', 'ask Lee', START); const full = t.mock.method(fs, 'renameSync', () => { throw new Error('no space left'); }); w.todos.show();
  assert.deepStrictEqual([w.said.slice(1), c.left(), w.last().error, w.waits.map((x) => x.ms)], [[`${cannot}no space left`], ['b.txt'], '', [MIN]]);
  full.mock.restore(); await w.pass(MIN); assert.deepStrictEqual([c.list().map((x) => x.text), c.left(), w.said.length], [['fix the bell in 1h', 'ask Lee'], [], 2]);
  w.todos.close(); c.leave('c.txt', 'later', START); w.todos.show(); assert.deepStrictEqual(c.left(), ['c.txt'], 'a window that is closed takes none');
});

test('words with no time are read once, and changed ones again', async (t) => {
  const c = computer(t), w = c.window();
  await w.add('ask Lee');
  const [one] = c.list();
  assert.deepStrictEqual(Object.keys(one), ['id', 'text', 'copied']);
  assert.deepStrictEqual(w.log, [`To-do ${one.id.slice(0, 8)}: no alert: it names no time`]);
  w.todos.show(); await w.pass(DAY); assert.strictEqual(w.asked.length, 1);
  c.at = START; c.answer = { ok: true, out: '{"words":["at 3pm"],"at":"15:00"}', why: '' };
  await w.todos.asked({ do: 'edit', id: one.id, text: 'ask Lee at 3pm', zone: 'Asia/Seoul' }); await w.still();
  assert.deepStrictEqual(c.list()[0].alert, { due: Date.UTC(2027, 0, 2, 6), said: ['at 3pm'] }, '3 PM the next day there, where it is 3:04 PM');
  await w.todos.asked({ do: 'edit', id: one.id, text: 'ask Lee at 3pm', zone: ZONE }); await w.still();
  assert.strictEqual(w.asked.length, 2, 'the same words are no change');
});

test('a to-do from before, and one that is copied, moved off or put back, is not read', async (t) => {
  const c = computer(t, [A]), w = c.window();
  for (const m of [{ do: 'copy', id: 'a' }, { do: 'remove', id: 'a' }, { do: 'put', ...A, before: '' }, { do: 'seen', id: 'a' }, { do: 'bell', id: 'a', off: true }]) { await w.todos.asked(m); await w.still(); }
  assert.deepStrictEqual([c.list(), w.asked, w.waits], [[A], [], []]);
});

test('an alert rings when its time comes, in the list and on the icon, until it is stopped', async (t) => {
  const c = computer(t, [A, { ...SET, id: 'b' }]), w = c.window(), rings = () => w.last().items.map((x) => x.rings === true);
  w.todos.show();
  assert.deepStrictEqual([rings(), w.number, w.waits.map((x) => x.ms)], [[false, false], 0, [MIN]], 'looked at each minute, as a computer that sleeps stops a longer wait');
  await w.pass(HOUR - 1); assert.deepStrictEqual([rings(), w.number, w.told.length], [[false, false], 0, 1], 'and the page is told nothing of it');
  await w.pass(1); assert.deepStrictEqual([rings(), w.number, w.waits], [[false, true], 1, []]);
  assert.deepStrictEqual(c.list()[1], { ...SET, id: 'b' }, 'nothing of that is in the file');
  await w.todos.asked({ do: 'seen', id: 'b' });
  assert.deepStrictEqual([rings(), w.number, c.list()[1].alert.seen], [[false, false], 0, true]);
});

test('the last stretch is waited for to the moment', async (t) => {
  const c = computer(t, [{ ...SET, alert: { due: START + 20000, said: [] } }, { ...SET, id: 'b', alert: { due: START + 90000, said: [] } }]), w = c.window();
  w.todos.show(); assert.deepStrictEqual(w.waits.map((x) => x.ms), [20000]);
  await w.pass(20000); assert.deepStrictEqual([w.number, w.waits.map((x) => x.ms)], [1, [MIN]]);
  await w.pass(70000); assert.deepStrictEqual([w.number, w.waits], [2, []]);
});

test('a list that cannot be read as an alert comes due: it rings once it can be', async (t) => {
  const c = computer(t, [SET]), w = c.window(); w.todos.show(); fs.writeFileSync(path.join(c.dir, TodoList.NAME), '{'); await w.pass(HOUR);
  assert.ok(w.last().error); assert.deepStrictEqual([w.number, w.waits.map((x) => x.ms)], [0, [MIN]]);
  c.put([SET]); await w.pass(MIN); assert.deepStrictEqual([w.last().error, w.number, w.waits], ['', 1, []]);
});

test('one whose time came while no window was open rings at once; one with its bell off, or stopped, does not', (t) => {
  const silent = [{ ...SET, id: 'b', alert: { ...SET.alert, off: true } }, { ...SET, id: 'c', alert: { ...SET.alert, seen: true } }];
  const before = computer(t, silent).window(); before.todos.show(); assert.deepStrictEqual(before.waits, [], 'nor are they waited for');
  const c = computer(t, [SET, ...silent]); c.at = START + DAY;
  const w = c.window(); w.todos.show();
  assert.deepStrictEqual([w.last().items.map((x) => x.rings === true), w.number, w.waits], [[true, false, false], 1, []]);
});

test('a copy is without the words that say when, and stops an alert that rings', async (t) => {
  const c = computer(t, [SET, A]), w = c.window();
  await w.todos.asked({ do: 'copy', id: 'a' });
  assert.deepStrictEqual([w.copied, w.last().copied, c.list()[0]], [['fix the bell'], 'a', { ...SET, copied: true }]);
  c.at = START + HOUR; await w.todos.asked({ do: 'copy', id: 'a' });
  assert.deepStrictEqual([w.copied.length, c.list()[0].alert.seen, w.number], [2, true, 0]);
  c.isOn = false; await w.todos.asked({ do: 'copy', id: 'a' });
  assert.strictEqual(w.copied[2], 'fix the bell in 1h', 'as typed, where the alerts are switched off');
});

test('a clipboard that takes nothing is said, and the to-do is not marked as copied', async (t) => {
  const c = computer(t, [A]), w = c.window(); c.noCopy = 'no clipboard'; await w.todos.asked({ do: 'copy', id: 'a' });
  assert.deepStrictEqual([w.said, c.list(), w.last().failed, 'copied' in w.last()], [['the to-do could not be copied: no clipboard'], [A], true, false]);
});

test('new words for one that another window removed are said, and are back in the box', async (t) => {
  const c = computer(t, [A]), w = c.window(); await w.todos.asked({ do: 'edit', id: 'z', text: 'ask Kim', zone: ZONE }); await w.still();
  assert.deepStrictEqual([w.said, w.last().back, c.list(), w.asked], [['the to-do "ask Kim" could not be saved: it was removed in another window'], 'ask Kim', [A], []]);
});

test('words that cannot be read are tried again, later each time, and count from when they were typed', async (t) => {
  const c = computer(t), w = c.window(); c.answer = OFFLINE;
  await w.add('check PR 12 in 1 day');
  const id = c.list()[0].id.slice(0, 8);
  assert.deepStrictEqual([w.last().why, w.log, w.asked.length], ['offline', [`To-do ${id}: not read for a time: offline`], 1]);
  assert.deepStrictEqual(c.list()[0].typed, { at: START, zone: ZONE });
  for (const [min, asked] of [[1, 2], [5, 3], [15, 4], [60, 5], [60, 6]]) {
    await w.pass(min * MIN - 1); assert.strictEqual(w.asked.length, asked - 1, `not before ${min} min`);
    await w.pass(1); assert.strictEqual(w.asked.length, asked, `after ${min} min`);
  }
  c.answer = { ok: true, out: IN_1_DAY, why: '' }; await w.pass(HOUR);
  assert.deepStrictEqual(c.list()[0].alert, { due: START + DAY, said: ['in 1 day'] });
  assert.deepStrictEqual(['why' in w.last(), w.log.at(-1)], [false, `To-do ${id}: alerts on 2027-01-01 at 22:04 (${ZONE})`]);
});

test('words edited to what they were ask for nothing: the wait after a failure goes on', async (t) => {
  const c = computer(t), w = c.window(), text = 'check PR 12 in 1 day'; c.answer = OFFLINE; await w.add(text); await w.pass(1000);
  await w.todos.asked({ do: 'edit', id: c.list()[0].id, text, zone: ZONE }); await w.still();
  assert.deepStrictEqual([w.asked.length, w.waits.map((x) => x.ms)], [1, [MIN - 1000]]);
});

test('a new to-do is read at once all the same, and then those before it', async (t) => {
  const c = computer(t), w = c.window(); c.answer = OFFLINE;
  await w.add('one in 1 day'); await w.pass(6 * MIN); assert.deepStrictEqual([w.asked.length, w.waits.map((x) => x.ms)], [3, [15 * MIN]]);
  await w.add('two in 1 day'); assert.deepStrictEqual([w.asked.length, w.waits.map((x) => x.ms)], [4, [MIN]], 'and its failure is the first again');
  c.answer = { ok: true, out: IN_1_DAY, why: '' };
  await w.add('three in 1 day');
  assert.deepStrictEqual(w.read().slice(3), ['two in 1 day', 'three in 1 day', 'one in 1 day', 'two in 1 day'], 'first the one that has not failed');
  assert.ok(c.list().every((x) => x.alert)); await w.pass(DAY); assert.strictEqual(w.asked.length, 7);
});

test('after one that was read, what failed before counts no more', async (t) => {
  const c = computer(t), w = c.window(), other = c.window(), bad = (q) => (q.includes('\ntwo') ? OFFLINE : { ok: true, out: 'NONE', why: '' });
  c.answer = OFFLINE; await w.add('one'); await w.add('two'); assert.deepStrictEqual([w.last().why, w.waits.map((x) => x.ms)], ['offline', [MIN]]);
  c.answer = bad; await w.pass(MIN); assert.deepStrictEqual([w.read(), w.waits.map((x) => x.ms)], [['one', 'two', 'one', 'two'], [MIN]]);
  c.answer = { ok: true, out: 'NONE', why: '' }; await w.pass(MIN); c.answer = () => new Promise(() => {}); await other.add('three'); w.todos.show();
  assert.deepStrictEqual([w.last().items.map((x) => !!x.typed), 'why' in w.last()], [[false, false, true], false], 'nor is it said of words that another window has read');
});

test('words that alone cannot be read keep no others waiting', async (t) => {
  const c = computer(t), w = c.window(); c.answer = (q) => (q.includes('\nbad') ? OFFLINE : { ok: true, out: IN_1_DAY, why: '' });
  await w.add('bad in 1 day'); await w.add('good in 1 day');
  assert.deepStrictEqual([c.list().map((x) => !!x.alert), w.last().why], [[false, true], 'offline']);
  await w.todos.asked({ do: 'remove', id: c.list()[0].id }); assert.ok(!('why' in w.last()), 'nothing waits any more');
});

test('two added at once are read one after the other, and each has its bell as soon as it was', async (t) => {
  const c = computer(t), w = c.window(), go = [], bells = () => w.last().items.map((x) => !!x.alert); c.answer = () => new Promise((resolve) => { go.push(() => resolve({ ok: true, out: IN_1_DAY, why: '' })); });
  await Promise.all([w.todos.asked({ do: 'add', text: 'one in 1 day', zone: ZONE }), w.todos.asked({ do: 'add', text: 'two in 1 day', zone: ZONE })]); await w.still();
  assert.deepStrictEqual([go.length, bells()], [1, [false, false]]);
  go[0](); await w.still(); assert.deepStrictEqual([go.length, bells()], [2, [true, false]]);
  go[1](); await w.still(); assert.deepStrictEqual([go.length, bells()], [2, [true, true]]);
});

test('words typed in another window are left to it for a while, then read here', async (t) => {
  const c = computer(t), one = c.window(), other = c.window(); c.answer = OFFLINE;
  await one.add('check PR 12 in 1 day'); other.todos.show();
  assert.deepStrictEqual([other.asked.length, other.waits.map((x) => x.ms)], [0, [1.5 * MIN]], 'between one minute and two');
  other.todos.show(); assert.strictEqual(other.waits.length, 1);
  c.answer = { ok: true, out: IN_1_DAY, why: '' }; await other.pass(1.5 * MIN);
  assert.deepStrictEqual([other.asked.length, c.list()[0].alert.due], [1, START + DAY]);
  await one.pass(1); assert.strictEqual(one.asked.length, 1, 'the first finds nothing left to read');
});

test('its own words are read at once beside them, and those not any sooner', async (t) => {
  const c = computer(t), one = c.window(), other = c.window(); c.answer = OFFLINE; await one.add('one in 1 day'); other.todos.show();
  c.answer = { ok: true, out: 'NONE', why: '' }; await other.add('two in 1 day'); assert.deepStrictEqual([other.read(), other.waits.map((x) => x.ms)], [['two in 1 day'], [1.5 * MIN]]);
  await other.pass(1.5 * MIN); assert.deepStrictEqual(other.read(), ['two in 1 day', 'one in 1 day']);
  // nor in a window that had not looked at the list before
  const next = c.window(); c.answer = OFFLINE; await one.add('three in 1 day'); c.at += 1; await next.add('four in 1 day'); assert.deepStrictEqual(next.read(), ['four in 1 day']);
});

test('an answer that comes too late changes nothing', async (t) => {
  const c = computer(t), w = c.window(); let go; c.answer = () => new Promise((resolve) => { go = () => resolve({ ok: true, out: IN_1_DAY, why: '' }); });
  await w.add('check PR 12 in 1 day'); const [{ id }] = c.list();
  c.put([{ id, text: 'check PR 13', copied: false }]); go(); await w.still();
  assert.deepStrictEqual(c.list(), [{ id, text: 'check PR 13', copied: false }], 'its words were changed meanwhile');
  await w.add('check PR 14 in 1 day'); c.put([]); go(); await w.still(); assert.deepStrictEqual(c.list(), [], 'it was removed');
  await w.add('check PR 15 in 1 day'); c.isOn = false; go(); await w.still();
  assert.deepStrictEqual([c.list()[0].typed, 'alert' in c.list()[0]], [{ at: START, zone: ZONE }, false], 'switched off: not taken');
  c.isOn = true; w.todos.show(); await w.pass(2 * MIN); go(); await w.still(); assert.ok(c.list()[0].alert, 'on again, it is read after all');
});

test('a run that fails once this is switched off is no failure', async (t) => {
  for (const ends of [(resolve) => resolve(OFFLINE), (_, reject) => reject(new Error('stopped'))]) {
    const c = computer(t), w = c.window(); let go; c.answer = () => new Promise((...either) => { go = () => ends(...either); });
    await w.add('ask Lee in 1 day'); c.isOn = false; go(); await w.still(); c.isOn = true; w.todos.show();
    assert.deepStrictEqual([w.log, 'why' in w.last(), w.waits.map((x) => x.ms)], [[], false, [1.5 * MIN]]);
  }
});

test('switched off: nothing is read, and no bell, pulse or number is shown', async (t) => {
  const c = computer(t, [SET]), w = c.window(); c.at = START + HOUR; w.todos.show(); assert.strictEqual(w.number, 1);
  c.isOn = false; w.todos.show();
  assert.deepStrictEqual([w.last(), w.number, w.waits], [{ type: 'todo', items: [SET], error: '', alerts: false }, 0, []]);
  await w.add('ask Lee in 1 day'); assert.deepStrictEqual([w.asked, Object.keys(c.list()[1])], [[], ['id', 'text', 'copied']]);
  c.isOn = true; w.todos.show(); await w.pass(HOUR);
  assert.deepStrictEqual([w.number, w.asked], [1, []], 'on again: those set ring, and what was typed meanwhile is not read');
  // one that is still to come, and words that wait to be read
  c.answer = OFFLINE; await w.add('ask Kim in 1 day'); c.put([{ ...SET, alert: { ...SET.alert, due: c.at + HOUR } }, c.list()[2]]); w.todos.show(); assert.strictEqual(w.waits.length, 2);
  c.isOn = false; await w.pass(MIN); assert.deepStrictEqual([w.asked.length, w.waits], [1, []], 'not even where the page was not told yet');
  c.isOn = true; w.todos.show(); assert.strictEqual(w.waits.length, 2); c.isOn = false; w.todos.show(); assert.deepStrictEqual(w.waits, []);
});

test('a list that cannot be read is said, and looked at again in a minute', async (t) => {
  const c = computer(t, [SET]), w = c.window(), file = path.join(c.dir, TodoList.NAME); w.todos.show();
  fs.writeFileSync(file, '{'); w.todos.show();
  assert.strictEqual(w.last().error, `The to-do list could not be read. ${file}: it is not valid JSON`);
  assert.deepStrictEqual([w.last().items, w.number, w.waits.map((x) => x.ms)], [[], 0, [MIN]]);
  await w.add('ask Lee'); assert.deepStrictEqual([w.last().back, w.last().failed, w.asked, w.said.length], ['ask Lee', true, [], 1]);
  // it can't be read by the time that the answer is there
  c.put([]); let go; c.answer = () => new Promise((resolve) => { go = () => resolve({ ok: true, out: IN_1_DAY, why: '' }); });
  await w.add('ask Lee in 1 day'); fs.writeFileSync(file, '{'); go(); await w.still(); assert.strictEqual(fs.readFileSync(file, 'utf8'), '{');
});

test('a list that cannot be read as its words are about to be: once it can, they are', async (t) => {
  const c = computer(t), w = c.window(); c.answer = OFFLINE; await w.add('ask Lee in 1 day');
  const list = c.list(); fs.writeFileSync(path.join(c.dir, TodoList.NAME), '{'); await w.pass(MIN); assert.ok(w.last().error);
  c.put(list); c.answer = { ok: true, out: IN_1_DAY, why: '' }; w.todos.show(); await w.pass(2 * MIN); assert.deepStrictEqual(c.list()[0].alert, { due: START + DAY, said: ['in 1 day'] });
});

test('a question that throws is one that failed', async (t) => {
  const c = computer(t), w = c.window(); c.answer = () => { throw new Error('no program'); };
  await w.add('ask Lee in 1 day'); assert.deepStrictEqual([w.last().why, w.waits.map((x) => x.ms)], ['no program', [MIN]]);
});

test('an answer that cannot be kept is a run that failed: it is not asked for again at once', async (t) => {
  const c = computer(t), w = c.window(); c.answer = { ok: true, out: IN_1_DAY, why: '' };
  await w.todos.asked({ do: 'add', text: 'ask Lee in 1 day', zone: ZONE });
  const full = t.mock.method(fs, 'renameSync', () => { throw new Error('no space left'); }); await w.still();
  assert.deepStrictEqual([w.asked.length, w.last().why, w.waits.map((x) => x.ms)], [1, 'no space left', [MIN]]);
  full.mock.restore(); await w.pass(MIN); assert.deepStrictEqual([w.asked.length, c.list()[0].alert.due], [2, START + DAY]);
});

test('words that another window changed while they were read are not asked about over and over', async (t) => {
  const c = computer(t), w = c.window(); let n = 0;
  // each time, the words are others by the time that the answer is there
  c.answer = () => { const [one] = c.list(); c.put([{ ...one, text: `ask Lee ${++n}` }]); return { ok: true, out: 'NONE', why: '' }; };
  await w.add('ask Lee in 1 day'); assert.deepStrictEqual([n, w.waits.map((x) => x.ms)], [1, [1.5 * MIN]]);
});

test('a window that is closed waits for nothing more', async (t) => {
  const last = computer(t, [SET]), one = last.window(); last.answer = OFFLINE; await one.add('ask Lee in 1 day'); assert.strictEqual(one.waits.length, 2); one.todos.close(); assert.deepStrictEqual(one.waits, []);
  const c = computer(t, [SET]), w = c.window(); let go; c.answer = () => new Promise((resolve) => { go = () => resolve(OFFLINE); });
  w.todos.show(); await w.add('ask Lee in 1 day'); w.todos.close(); const told = w.told.length;
  go(); await w.still(); w.todos.show(); assert.deepStrictEqual([w.waits, w.told.length], [[], told]);
});
