'use strict';
// The to-do list at the top of the side bar (note 290): what each change makes of it, and its file, against a throwaway folder.
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const TodoList = require('../src/todoList');

const folder = (t) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-todo-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return path.join(dir, 'todo'); };
const A = { id: 'a', text: 'fix the bell', copied: false }, B = { id: 'b', text: 'ask Lee', copied: true }, C = { id: 'c', text: 'read the notes', copied: false };
const LIST = [A, B, C];

test('one is added at the end, as one line of text, with an id of its own', () => {
  const [a, b, c, one, ...none] = TodoList.changed(LIST, { do: 'add', text: '  try\n the\ttablet  ' });
  assert.deepStrictEqual([a, b, c, none], [A, B, C, []]);
  assert.deepStrictEqual({ ...one, id: '' }, { id: '', text: 'try the tablet', copied: false });
  const [other] = TodoList.changed([], { do: 'add', text: 'try the tablet' });
  assert.ok(one.id && other.id && one.id !== other.id);
  assert.strictEqual(TodoList.changed([], { do: 'add', text: 'x'.repeat(501) })[0].text.length, 500);
  assert.strictEqual(TodoList.changed([], { do: 'add', text: 'x'.repeat(500) })[0].text.length, 500);
});

test('one is copied, edited, removed and put back', () => {
  assert.deepStrictEqual(TodoList.changed(LIST, { do: 'copied', id: 'c' }), [A, B, { ...C, copied: true }]);
  assert.deepStrictEqual(TodoList.changed(LIST, { do: 'edit', id: 'b', text: ' ask\nKim ' }), [A, { ...B, text: 'ask Kim' }, C]);
  assert.deepStrictEqual(TodoList.changed(LIST, { do: 'remove', id: 'b' }), [A, C]);
  assert.deepStrictEqual(TodoList.changed([A, C], { do: 'put', ...B, before: 'c' }), LIST);
  assert.deepStrictEqual(TodoList.changed([A, B], { do: 'put', ...C, before: '' }), LIST, 'it was the last');
  assert.deepStrictEqual(TodoList.changed([A, B], { do: 'put', ...C, before: 'gone' }), LIST, 'the one after it has gone since');
});

test('what changes nothing gives the list itself, so that nothing is written', () => {
  for (const m of [{ do: 'add', text: ' \n ' }, { do: 'add' }, { do: 'add', text: 5 }, { do: 'copied', id: 'b' }, { do: 'copied', id: 'z' }, { do: 'edit', id: 'a', text: ' ' }, { do: 'edit', id: 'a', text: 'fix the bell' },
    { do: 'edit', id: 'z', text: 'x' }, { do: 'edit', id: 'a' }, { do: 'remove', id: 'z' }, { do: 'put', ...B, before: 'a' }, { do: 'put', id: '', text: 'x' }, { do: 'put', id: 5, text: 'x' }, { do: 'put', id: 'z', text: ' ' }, { do: 'other', id: 'a' }, {}]) {
    assert.strictEqual(TodoList.changed(LIST, m), LIST, JSON.stringify(m));
  }
});

// ---- alerts
const NOW = 1800000000000, WHEN = { at: NOW, zone: 'Asia/Seoul' };
const SET = { ...A, text: 'fix it in 1h', alert: { due: NOW + 3600000, said: ['in 1h'] } };
const after = (items, asked, now = NOW) => TodoList.changed(items, asked, now);

test('words that are added or changed wait to be read for a time, from when they were typed', () => {
  const [one] = after([], { do: 'add', text: 'fix it in 1h', typed: WHEN });
  assert.deepStrictEqual({ ...one, id: '' }, { id: '', text: 'fix it in 1h', copied: false, typed: WHEN });
  assert.deepStrictEqual(after([SET, B], { do: 'edit', id: 'a', text: 'fix it in 2h', typed: WHEN }), [{ ...A, text: 'fix it in 2h', typed: WHEN }, B], 'its alert goes with the old words');
  assert.deepStrictEqual(after([SET], { do: 'edit', id: 'a', text: 'fix it' }), [{ ...A, text: 'fix it' }], 'and none wait where nothing reads them');
  for (const typed of [null, 5, {}, { at: 'x' }, { at: -1 }, { at: 1.5 }]) assert.ok(!('typed' in after([], { do: 'add', text: 'x', typed })[0]), JSON.stringify(typed));
  assert.deepStrictEqual({ ...after([], { do: 'add', text: SET.text, alert: SET.alert })[0], id: 'a' }, SET, 'one that was offered under an answer has its alert already');
  assert.deepStrictEqual(after([], { do: 'add', text: 'x', typed: { at: NOW, zone: 5 } })[0].typed, { at: NOW, zone: '' });
});

test('once read they have an alert, or wait no longer', () => {
  const waits = { ...A, text: 'fix it in 1h', typed: WHEN }, alert = SET.alert;
  assert.deepStrictEqual(after([waits, B], { do: 'read', id: 'a', text: waits.text, typed: WHEN, alert }), [SET, B]);
  assert.deepStrictEqual(after([waits, B], { do: 'read', id: 'a', text: waits.text, typed: WHEN }), [{ ...A, text: waits.text }, B], 'they name no time');
  assert.deepStrictEqual(after([{ ...waits, copied: true }], { do: 'read', id: 'a', text: waits.text, typed: WHEN, alert }), [{ ...SET, copied: true }], 'one that was copied stays grey');
  for (const m of [{ text: 'fix it' }, { typed: { ...WHEN, at: NOW - 1 } }, { id: 'b' }, { id: 'z' }]) {   // changed meanwhile, or another window was first
    const list = [waits, B]; assert.strictEqual(after(list, { do: 'read', id: 'a', text: waits.text, typed: WHEN, alert, ...m }), list, JSON.stringify(m));
  }
  const read = [SET]; assert.strictEqual(after(read, { do: 'read', id: 'a', text: SET.text, typed: WHEN, alert }), read);
});

test('an alert rings from its time on, until it is stopped or its bell is switched off', () => {
  const { due } = SET.alert, rings = (alert, now = due) => TodoList.rings({ ...SET, alert: { ...SET.alert, ...alert } }, now);
  assert.deepStrictEqual([rings({}, due - 1), rings({}), rings({}, due + 1e9), rings({ off: true }), rings({ seen: true })], [false, true, true, false, false]);
  assert.strictEqual(TodoList.rings(A, due), false);
  assert.strictEqual(TodoList.rings({ ...SET, alert: { due: 1, said: [] } }), true, 'by the clock');
  const stopped = { ...SET, alert: { ...SET.alert, seen: true } };
  assert.deepStrictEqual(after([SET, B], { do: 'seen', id: 'a' }, due), [stopped, B]);
  assert.deepStrictEqual(after([SET], { do: 'copied', id: 'a' }, due), [{ ...stopped, copied: true }]);
  const grey = { ...SET, copied: true };
  assert.deepStrictEqual(after([grey], { do: 'copied', id: 'a' }, due), [{ ...stopped, copied: true }], 'one that is grey too');
  assert.deepStrictEqual(after([SET], { do: 'copied', id: 'a' }, due - 1), [grey], 'a copy before its time leaves it set');
  for (const m of [{ do: 'seen', id: 'b' }, { do: 'seen', id: 'z' }]) { const list = [SET, B]; assert.strictEqual(after(list, m, due), list); }
  for (const [list, now] of [[[SET], due - 1], [[stopped], due]]) assert.strictEqual(after(list, { do: 'seen', id: 'a' }, now), list);
});

test('its bell is switched off and on', () => {
  const off = { ...SET, alert: { ...SET.alert, off: true } };
  assert.deepStrictEqual(after([SET, B], { do: 'bell', id: 'a', off: true }), [off, B]);
  assert.deepStrictEqual(after([off, B], { do: 'bell', id: 'a', off: false }), [SET, B]);
  for (const [list, m] of [[[off], { off: true }], [[SET], { off: false }], [[SET], {}], [[A], { off: true }], [[SET], { id: 'z', off: true }]]) assert.strictEqual(after(list, { do: 'bell', id: 'a', ...m }), list, JSON.stringify(m));
});

test('one that is put back has its alert, or waits to be read, as it did', () => {
  const waits = { ...A, typed: WHEN }, off = { ...SET, alert: { ...SET.alert, off: true } }, seen = { ...SET, alert: { ...SET.alert, seen: true } };
  for (const one of [SET, waits, off, seen]) assert.deepStrictEqual(after([B], { type: 'todo', do: 'put', ...one, rings: true, before: 'b' }), [one, B], 'as the page asks for it');
  assert.deepStrictEqual(after([], { do: 'put', ...A, alert: { due: 'soon' }, typed: {} }), [A]);
});

test('the file keeps the alerts, and a line of it that has one amiss is a line without', (t) => {
  const dir = folder(t), file = path.join(dir, TodoList.NAME), list = [SET, { ...B, typed: WHEN }, { ...C, alert: { due: 5, said: [], off: true, seen: true } }];
  fs.mkdirSync(dir); fs.writeFileSync(file, JSON.stringify({ items: list }));
  assert.deepStrictEqual(TodoList.read(dir), list);
  TodoList.change(dir, { do: 'bell', id: 'a', off: true });
  assert.deepStrictEqual(TodoList.read(dir), [{ ...SET, alert: { ...SET.alert, off: true } }, ...list.slice(1)]);
  fs.writeFileSync(file, JSON.stringify({ items: [{ ...A, alert: { due: 'x' } }, { ...B, alert: 5, typed: 'x' }, { ...C, alert: { due: 7, said: ['in 1h', 5], off: 1, seen: 'x' } }] }));
  assert.deepStrictEqual(TodoList.read(dir), [A, B, { ...C, alert: { due: 7, said: ['in 1h'] } }]);
});

test('what a later version keeps with a line stays, until its words are others', (t) => {
  const dir = folder(t), file = path.join(dir, TodoList.NAME), later = { ...SET, color: 'red', alert: { ...SET.alert, every: 'week' } }, waits = { ...B, color: 'red', typed: WHEN };
  const made = (...asked) => { for (const m of asked) TodoList.change(dir, m, SET.alert.due); return TodoList.read(dir); };
  fs.mkdirSync(dir); fs.writeFileSync(file, JSON.stringify({ items: [later, waits] })); assert.deepStrictEqual(TodoList.read(dir), [later, waits]);
  assert.deepStrictEqual(made({ do: 'bell', id: 'a', off: true }, { do: 'bell', id: 'a', off: false }, { do: 'seen', id: 'a' }, { do: 'copied', id: 'a' }, { do: 'read', id: 'b', text: B.text, typed: WHEN, alert: SET.alert }),
    [{ ...later, copied: true, alert: { ...later.alert, seen: true } }, { ...B, color: 'red', alert: SET.alert }]);
  assert.deepStrictEqual(made({ do: 'remove', id: 'a' }, { do: 'put', ...later, rings: true, before: 'b' })[0], later, 'put back as the page has it, which knows too whether it rings');
  assert.deepStrictEqual(made({ do: 'edit', id: 'a', text: 'ask Kim' })[0], { ...A, text: 'ask Kim' });
});

test('the file: none yet is an empty list, and a change is there for every window, the owner alone reading it', (t) => {
  const dir = folder(t), file = path.join(dir, TodoList.NAME);
  assert.deepStrictEqual(TodoList.read(dir), []);
  assert.deepStrictEqual([TodoList.change(dir, { do: 'add', text: ' ' }), fs.existsSync(file)], [false, false], 'nothing to write');
  TodoList.change(dir, { do: 'add', text: 'one' }); TodoList.change(dir, { do: 'add', text: 'two' });
  const [one, two] = TodoList.read(dir);
  assert.deepStrictEqual([one.text, two.text], ['one', 'two']);
  TodoList.change(dir, { do: 'copied', id: one.id });
  assert.deepStrictEqual(TodoList.read(dir), [{ ...one, copied: true }, two]);
  if (process.platform !== 'win32') assert.deepStrictEqual([file, dir].map((one) => fs.statSync(one).mode & 0o777), [0o600, 0o700]);
  assert.deepStrictEqual(fs.readdirSync(dir), [TodoList.NAME]);
});

/**
 * Runs `code` in `n` programs at the same moment, as so many windows do what they heard of together: each with `me`, its
 * number, `dir` and the list's module. They are all there by then.
 */
function atOnce(n, dir, code) {
  const start = Date.now() + 400, from = JSON.stringify(path.join(__dirname, '..', 'src', 'todoList.js'));
  const program = (me) => `const TodoList = require(${from}), fs = require('fs'), dir = ${JSON.stringify(dir)}, me = ${me}; while (Date.now() < ${start}); ${code}`;
  return Promise.all(Array.from({ length: n }, (_, me) => new Promise((resolve, reject) => {
    let said = ''; const one = spawn(process.execPath, ['-e', program(me)], { stdio: ['ignore', 'pipe', 'pipe'] });
    for (const out of [one.stdout, one.stderr]) out.on('data', (d) => { said += d; });
    one.on('error', reject); one.on('close', (status) => (status ? reject(new Error(said)) : resolve(said)));
  })));
}

test('windows that change the list at the same moment: no change is lost', async (t) => {
  const dir = folder(t); TodoList.change(dir, { do: 'add', text: 'first' });
  await atOnce(4, dir, "for (let i = 0; i < 25; i++) TodoList.change(dir, { do: 'add', text: `to-do ${me} ${i}` });");
  const words = TodoList.read(dir).map((x) => x.text), all = Array.from({ length: 100 }, (_, i) => `to-do ${i % 4} ${Math.floor(i / 4)}`);
  assert.deepStrictEqual([words.length, all.filter((one) => !words.includes(one))], [101, []]);
  assert.deepStrictEqual(fs.readdirSync(dir), [TodoList.NAME], 'and nothing is left beside it');
});

test('a window that went in the middle of a change keeps no other from the list', (t) => {
  const dir = folder(t), lock = (n) => path.join(dir, `${TodoList.NAME}.lock${n}`), there = () => fs.readdirSync(dir).sort(); fs.mkdirSync(dir);
  const ago = (n, ms) => { const at = (Date.now() - ms) / 1000; fs.writeFileSync(lock(n), ''); fs.utimesSync(lock(n), at, at); };
  ago(0, 60000); ago(1, 5000); let began = Date.now(); TodoList.change(dir, { do: 'add', text: 'one' });
  assert.ok(Date.now() - began < 1000, 'what it left is not waited for'); assert.deepStrictEqual([TodoList.read(dir).length, there()], [1, [TodoList.NAME, `${TodoList.NAME}.lock0`, `${TodoList.NAME}.lock1`]], 'and stays, as two could take it away and each then find the way free');
  // one that may still be at it is waited for, but not for ever
  ago(2, 1700); began = Date.now(); TodoList.change(dir, { do: 'add', text: 'two' });
  assert.ok(Date.now() - began >= 200 && Date.now() - began < 2000, `${Date.now() - began} ms`); assert.strictEqual(TodoList.read(dir).length, 2);
  // a clock that was set back since
  for (const n of [0, 1, 2]) fs.rmSync(lock(n)); ago(0, -60000); began = Date.now(); TodoList.change(dir, { do: 'add', text: 'three' });
  assert.ok(Date.now() - began < 1000); assert.strictEqual(TodoList.read(dir).length, 3);
});

test('a change that fails leaves the way free, and one that is made counts, whatever becomes of its lock', (t) => {
  const dir = folder(t); TodoList.change(dir, { do: 'add', text: 'one' });
  const full = t.mock.method(fs, 'renameSync', () => { throw new Error('no space left'); });
  assert.throws(() => TodoList.change(dir, { do: 'add', text: 'two' }), /no space left/); full.mock.restore();
  assert.deepStrictEqual(fs.readdirSync(dir), [TodoList.NAME]);
  const stuck = t.mock.method(fs, 'unlinkSync', () => { throw new Error('EPERM'); });
  assert.strictEqual(TodoList.change(dir, { do: 'add', text: 'two' }), true); stuck.mock.restore(); assert.strictEqual(TodoList.read(dir).length, 2);
});

test('a lock that goes as it is looked at is taken, and a folder that lets nobody write is said at once', (t) => {
  const dir = folder(t), open = fs.openSync, tried = [], add = () => TodoList.change(dir, { do: 'add', text: 'one' }); fs.mkdirSync(dir);
  const once = (code) => t.mock.method(fs, 'openSync', (file, ...more) => {
    if (String(file).includes('.lock') && tried.push(path.basename(file)) === 1) throw Object.assign(new Error(code), { code });
    return open(file, ...more);
  });
  const taken = once('EEXIST'); assert.strictEqual(add(), true); taken.mock.restore();
  assert.deepStrictEqual(tried.splice(0), [`${TodoList.NAME}.lock0`, `${TodoList.NAME}.lock0`], 'it was not one that was left');
  const closed = once('EACCES'); assert.throws(add, { code: 'EACCES' }); closed.mock.restore(); assert.strictEqual(tried.length, 1);
});

test('a file that is no such list is said, and never written over', (t) => {
  const dir = folder(t), file = path.join(dir, TodoList.NAME);
  fs.mkdirSync(dir);
  const noJson = ['{ "items": [', '', 'call Kim', '{"items":[{"id":"a","text":"call Kim"} x]}'];
  for (const text of [...noJson, 'null', '[]', '{}', '{"items":{}}', '{"items":["x"]}', '{"items":[null]}', '{"items":[{"id":"a"}]}', '{"items":[{"id":"","text":"x"}]}', '{"items":[{"text":"x"}]}', '{"items":[{"id":"a","text":"x"},{"id":"b"}]}']) {
    fs.writeFileSync(file, text);
    // in words that never quote what is in it, as they are in the output too
    assert.throws(() => TodoList.read(dir), { message: `${file}: ${noJson.includes(text) ? 'it is not valid JSON' : 'it holds no list of to-dos'}` }, text);
    assert.throws(() => TodoList.change(dir, { do: 'add', text: 'one' }));
    assert.strictEqual(fs.readFileSync(file, 'utf8'), text);
  }
  // one written by hand, without what a line may lack
  fs.writeFileSync(file, '{"items":[{"id":"a","text":"x"},{"id":"b","text":"y","copied":"no"}]}');
  assert.deepStrictEqual(TodoList.read(dir), [{ id: 'a', text: 'x', copied: false }, { id: 'b', text: 'y', copied: false }]);
  // and one that is there, but can't be read, is no empty list
  fs.rmSync(file); fs.mkdirSync(file); assert.throws(() => TodoList.read(dir), (e) => e.message.startsWith(`${file}: EISDIR`)); assert.throws(() => TodoList.change(dir, { do: 'add', text: 'one' }));
});

test("its folder is in the user's own settings folder, and the one for agents in that", () => {
  assert.strictEqual(TodoList.todoDir('/home/lee'), path.join('/home/lee', '.config', 'agentic-works', 'todo'));
  assert.strictEqual(TodoList.newDir('/home/lee'), path.join('/home/lee', '.config', 'agentic-works', 'todo', 'new'));
});

/** The folder that agents leave to-dos in, beside the list in `dir`: what is in it, and one more, as written at `at`. */
function agents(dir) {
  const left = path.join(dir, 'new'); fs.mkdirSync(left, { recursive: true });
  return { left, names: () => fs.readdirSync(left).sort(), put(name, text, at) { const file = path.join(left, name); fs.writeFileSync(file, text); if (at) fs.utimesSync(file, at / 1000, at / 1000); return file; } };
}

const SEOUL = 'Asia/Seoul', said = (items) => items.map((x) => [x.text, x.typed && x.typed.at]);

test('what agents left for the list is on it, the oldest first, as if typed when it was written, and no longer in their folder', (t) => {
  const dir = folder(t); assert.deepStrictEqual([TodoList.takeNew(dir, SEOUL, NOW), fs.existsSync(dir)], [[], false], 'no folder yet');
  const { put, names } = agents(dir); assert.deepStrictEqual([TodoList.takeNew(dir, SEOUL, NOW), fs.existsSync(path.join(dir, TodoList.NAME))], [[], false]);
  TodoList.change(dir, { do: 'add', text: 'first' }, NOW); const [first] = TodoList.read(dir);
  put('a.txt', `${'x'.repeat(600)}\n`, NOW - 1000); put('b.txt', '  ask Lee\n\ttomorrow\n', NOW - 5000); put('C.MD', 'call Kim', NOW + 60000);
  const taken = TodoList.takeNew(dir, SEOUL, NOW); assert.deepStrictEqual(said(taken), [['ask Lee tomorrow', NOW - 5000], ['x'.repeat(500), NOW - 1000], ['call Kim', NOW]]);
  assert.deepStrictEqual({ ...taken[0], id: '' }, { id: '', text: 'ask Lee tomorrow', copied: false, by: 'agent', typed: { at: NOW - 5000, zone: SEOUL } });
  assert.deepStrictEqual([TodoList.read(dir), names(), new Set([first, ...taken].map((x) => x.id)).size], [[first, ...taken], [], 4]);
  assert.deepStrictEqual([TodoList.takeNew(dir, SEOUL, NOW), TodoList.read(dir).length], [[], 4], 'once');
  put('d.txt', 'ask Kim', NOW - 999.6); assert.deepStrictEqual(said(TodoList.takeNew(dir, SEOUL, NOW)), [['ask Kim', NOW - 1000]], 'to the millisecond, as the list keeps it');
  // the same words again are another to-do; and with no time zone they do not wait to be read
  put('d.txt', 'ask Kim', NOW - 500); const [again] = TodoList.takeNew(dir, undefined, NOW); assert.deepStrictEqual({ ...again, id: '' }, { id: '', text: 'ask Kim', copied: false, by: 'agent' }); assert.strictEqual(TodoList.read(dir).length, 6);
});

test('two files with the same words, written at the same moment, are two to-dos, and so is a later one of that name', (t) => {
  const dir = folder(t), { put } = agents(dir), ids = new Set(), take = () => { for (const { id } of TodoList.takeNew(dir, SEOUL, NOW)) ids.add(id); return ids.size; };
  put('a.txt', 'ask Lee', NOW); put('b.txt', 'ask Lee', NOW); assert.strictEqual(take(), 2);
  put('a.txt', 'ask Kim', NOW); assert.strictEqual(take(), 3, 'also where a file system tells no two moments apart');
});

test('the mark of one that an agent left stays with its words, and goes with them', (t) => {
  const dir = folder(t), { put } = agents(dir); put('a.txt', 'ask Lee in 1h', NOW); const [{ id, typed }] = TodoList.takeNew(dir, SEOUL, NOW), by = () => TodoList.read(dir)[0].by;
  for (const m of [{ do: 'read', id, text: 'ask Lee in 1h', typed, alert: SET.alert }, { do: 'copied', id }, { do: 'bell', id, off: true }]) { assert.ok(TodoList.change(dir, m, NOW)); assert.strictEqual(by(), 'agent', m.do); }
  const [one] = TodoList.read(dir); TodoList.change(dir, { do: 'remove', id }); TodoList.change(dir, { do: 'put', ...one, before: '' }); assert.strictEqual(by(), 'agent', 'put back');
  TodoList.change(dir, { do: 'edit', id, text: 'ask Kim in 1h' }); assert.strictEqual(by(), undefined, 'the words are his now');
});

test('a list that cannot be read or written leaves what agents left where it is', (t) => {
  const dir = folder(t), { put, names } = agents(dir), file = path.join(dir, TodoList.NAME); put('a.txt', 'ask Lee', NOW); put('b.txt', 'call Kim', NOW);
  fs.writeFileSync(file, '{'); assert.throws(() => TodoList.takeNew(dir, SEOUL, NOW), /list\.json: /); assert.deepStrictEqual([names(), fs.readFileSync(file, 'utf8')], [['a.txt', 'b.txt'], '{']);
  fs.rmSync(file); const full = t.mock.method(fs, 'renameSync', () => { throw new Error('no space left'); });
  assert.throws(() => TodoList.takeNew(dir, SEOUL, NOW), /no space left/); full.mock.restore(); assert.deepStrictEqual(names(), ['a.txt', 'b.txt']);
  assert.strictEqual(TodoList.takeNew(dir, SEOUL, NOW).length, 2); assert.deepStrictEqual([TodoList.read(dir).length, names()], [2, []]);
});

test('windows that look there at the same moment: each to-do is on the list once', async (t) => {
  const dir = folder(t), { put, names } = agents(dir), all = Array.from({ length: 30 }, (_, i) => `to-do ${i}`); all.forEach((text, i) => put(`${i}.txt`, text, NOW - i));
  await atOnce(4, dir, "TodoList.takeNew(dir, 'UTC'); for (let i = 0; i < 5; i++) TodoList.change(dir, { do: 'add', text: `own ${me} ${i}` });");
  const words = TodoList.read(dir).map((x) => x.text); assert.deepStrictEqual([words.length, all.filter((one) => !words.includes(one)), names()], [50, [], []]);
});

test('what an agent left waits for a window that changes the list just then', (t) => {
  const dir = folder(t), { put } = agents(dir), lock = path.join(dir, `${TodoList.NAME}.lock0`), since = (Date.now() - 1700) / 1000; put('a.txt', 'ask Lee', NOW);
  fs.writeFileSync(lock, ''); fs.utimesSync(lock, since, since); const began = Date.now();   // its window has 300 ms left
  assert.deepStrictEqual([said(TodoList.takeNew(dir, SEOUL, NOW)), Date.now() - began >= 200], [[['ask Lee', NOW]], true]);
});

test('what is no to-do there stays', (t) => {
  const dir = folder(t), { left, put, names } = agents(dir), more = put('more.txt', 'ask Lee', NOW);
  put('empty.txt', ' \n'); put('.a.txt', 'x'); put('a.txt.tmp.12.34', 'half of it'); put('a.txt~', 'x'); put('run.sh', 'x'); put('long.txt', 'x'.repeat(20001)); fs.mkdirSync(path.join(left, 'sub.txt'));
  const all = names().filter((name) => name !== 'more.txt');
  if (process.platform !== 'win32') { fs.symlinkSync(put('.secret', 'x'), path.join(left, 'link.txt')); all.push('.secret', 'link.txt'); all.sort(); }
  assert.deepStrictEqual([said(TodoList.takeNew(dir, SEOUL, NOW)), names(), fs.existsSync(more)], [[['ask Lee', NOW]], all, false]);
  put('empty.txt', 'written now', NOW); assert.deepStrictEqual(said(TodoList.takeNew(dir, SEOUL, NOW)), [['written now', NOW]]);
  assert.deepStrictEqual(['a.txt', 'A b.md', '.a.txt', 'a.txt~', 'a.txt.tmp.1.2', 'list.json', ''].filter(TodoList.isNew), ['a.txt', 'A b.md']);
  fs.writeFileSync(path.join(dir, TodoList.NAME), '{'); assert.deepStrictEqual(TodoList.takeNew(dir, SEOUL, NOW), [], 'nor is the list read for them');
});

test('one whose file cannot be taken away, or whose window went before it was, is on the list once', (t) => {
  const dir = folder(t), { put, names } = agents(dir), texts = () => TodoList.read(dir).map((x) => x.text); put('a.txt', 'ask Lee', NOW - 1); put('b.txt', 'call Kim', NOW);
  const gone = fs.unlinkSync, unlink = t.mock.method(fs, 'unlinkSync', (file) => { if (file.endsWith('a.txt')) throw new Error('EPERM'); gone(file); });
  assert.deepStrictEqual([TodoList.takeNew(dir, SEOUL, NOW).length, texts(), names()], [2, ['ask Lee', 'call Kim'], ['a.txt']]);
  TodoList.change(dir, { do: 'edit', id: TodoList.read(dir)[0].id, text: 'ask Kim' });
  const wrote = t.mock.method(fs, 'renameSync');
  assert.deepStrictEqual([TodoList.takeNew(dir, SEOUL, NOW), texts(), names(), wrote.mock.callCount()], [[], ['ask Kim', 'call Kim'], ['a.txt'], 0], 'nor is the list written again, which each window would hear');
  unlink.mock.restore(); assert.deepStrictEqual([TodoList.takeNew(dir, SEOUL, NOW), texts(), names()], [[], ['ask Kim', 'call Kim'], []]);
});
