'use strict';
// Folders that join the window and go out of it (src/joining.js, docs/notes/151). VS Code is stood in for as 1.148 does
// it: a folder asked for is in `workspaceFolders` at once; VS Code may ask about trust first, for as long as it takes;
// it tells of the folder after a Yes and a No, and after a No it ends the extensions; of what it gives up, and of a folder
// that isn't there, it says nothing; until it has told of a change it refuses the next; and a change by somebody else
// takes what was asked for out of `workspaceFolders` again, with its question still standing.
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createJoining } = require('../src/joining.js');
const { createJoinRecord } = require('../src/joinRecord.js');

const WAITS = { look: 20, no: 60, record: 200, trust: 100 };
// for what mustn't wait: with one of these in it, it would take far longer than SOON
const LONG = 20000, SOON = 1500;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const uri = (p, scheme = 'file') => ({ scheme, fsPath: p, path: p, toString: () => `${scheme}://${p}` });
const until = async (what, fn) => { for (const end = Date.now() + 5000; Date.now() < end;) { if (fn()) return; await wait(5); } throw new Error(`gave up waiting until ${what}`); };

/**
 * A window on `file` ('' for a folder's) with `folders` of these names below `dir`, where `make` are made, and `virtual`
 * ones of those paths that are on no disk here. `asks`: names that VS Code asks about; `answer(name, 'yes' | 'no' |
 * 'gives up')` ends such a question. `tells(names)`: the user changes the folders himself. `distrusts`: folders of the
 * window that it doesn't trust; once all of those are out it trusts the window again. `joining`: what is written down.
 * `waits`: null for those it has by itself. `silent`: VS Code takes a change, and says nothing more of it
 */
function windowOn({ file = 'w.code-workspace', folders = ['home'], virtual = [], make = [], asks = [], dir, state = new Map(), record = true, distrusts = [], joining = [], waits = WAITS } = {}) {
  dir = dir || fs.mkdtempSync(path.join(os.tmpdir(), 'joining-'));
  const at = (name) => path.join(dir, name);
  for (const name of [...folders, ...make]) fs.mkdirSync(at(name), { recursive: true });
  const calls = [], lines = [], open = new Map(), heard = new Set(), granted = new Set();
  let confirmed = [...folders.map((n) => uri(at(n))), ...virtual.map((n) => uri(at(n), 'vscode-vfs'))], asked = null;
  const listed = () => (asked || confirmed).map((u, index) => ({ uri: u, name: path.basename(u.fsPath), index }));
  const w = { dir, at, calls, lines, state, refuses: false, fails: false, silent: false, ended: false };
  const trusts = () => !confirmed.some((u) => distrusts.includes(path.relative(dir, u.fsPath)));
  let trusted = trusts();
  const tell = (next) => {
    const not = (a, b) => a.filter((u) => !b.some((x) => String(x) === String(u))).map((u) => ({ uri: u, name: path.basename(u.fsPath) }));
    const event = { added: not(next, confirmed), removed: not(confirmed, next) };
    confirmed = next; asked = null;
    for (const fn of [...heard]) fn(event);
    if (!trusted && trusts()) setTimeout(() => { trusted = true; for (const fn of [...granted]) fn(); }, 5);
  };
  const settle = async (next, adds) => {
    for (const u of adds) {
      if (!fs.existsSync(u.fsPath) || !fs.statSync(u.fsPath).isDirectory()) return;   // passed over, with nothing said
      const name = path.relative(dir, u.fsPath);
      if (!asks.includes(name)) continue;
      const said = await new Promise((r) => open.set(name, r));
      open.delete(name);
      if (said === 'gives up') { asked = null; return; }
      if (said === 'no') { tell(next); w.ended = true; return; }
    }
    tell(next);
  };
  const vscode = {
    Uri: { file: (p) => uri(p) },
    workspace: {
      get workspaceFile() { return file ? (file === 'untitled' ? uri('1', 'untitled') : uri(at(file))) : undefined; },
      get workspaceFolders() { const all = listed(); return all.length || file ? all : undefined; },
      onDidChangeWorkspaceFolders: (fn) => { heard.add(fn); return { dispose: () => heard.delete(fn) }; },
      get isTrusted() { return trusted; },
      onDidGrantWorkspaceTrust: (fn) => { granted.add(fn); return { dispose: () => granted.delete(fn) }; },
      updateWorkspaceFolders: (start, del, ...adds) => {
        if (w.fails) throw new Error('not now');
        const took = asked === null && !w.refuses && !w.ended;
        calls.push([took ? 'asked for' : 'refused', start, del, ...adds.map((a) => path.relative(dir, a.uri.fsPath))]);
        if (!took) return false;
        const next = confirmed.slice();
        next.splice(start, del, ...adds.map((a) => a.uri));
        asked = next;
        if (!w.silent) setTimeout(() => settle(next, adds.map((a) => a.uri)), 5);
        return true;
      },
    },
  };
  const store = at('.store');
  const context = { storageUri: record ? uri(store) : undefined,
    workspaceState: { get: (k) => state.get(k), update: async (k, v) => { if (v === undefined) state.delete(k); else state.set(k, v); } } };
  const log = (l) => lines.push(String((l && l.message) || l));
  for (const name of joining) createJoinRecord(context, log).add(at(name));
  Object.assign(w, { vscode, context, log, store,
    has: () => confirmed.map((u) => path.relative(dir, u.fsPath)),
    tells: (names) => tell(names.map((n) => uri(at(n)))),
    listening: () => heard.size + granted.size,
    answer: async (name, said) => { await until(`VS Code asks about ${name}`, () => open.has(name)); open.get(name)(said); await wait(2); },
    asking: () => [...open.keys()],
    written: () => createJoinRecord(context, log).list().map((p) => path.relative(dir, p)),
    joining: createJoining({ vscode, context, log, ...(waits && { waits }) }) });
  return w;
}

test('a folder joins after the others, in the workspace it was asked for in, saved or untitled', async () => {
  for (const file of ['w.code-workspace', 'untitled']) {
    const w = windowOn({ file, folders: ['home', 'a'], make: ['b'] });
    assert.strictEqual(await w.joining.join(w.at('b'), w.joining.window()), true);
    assert.deepStrictEqual([w.has(), w.calls], [['home', 'a', 'b'], [['asked for', 2, 0, 'b']]]);
    w.joining.dispose();
  }
});

test('nothing joins a window on a folder, one with none, or another one than it was asked for in', async () => {
  const here = (w) => w.joining.window();
  for (const o of [{ file: '' }, { file: '', folders: [] }, { folders: [] }]) {
    const w = windowOn({ ...o, make: ['b'] });
    assert.strictEqual(here(w), '');
    assert.strictEqual(await w.joining.join(w.at('b'), here(w)), false);
    assert.strictEqual(await w.joining.join(w.at('b'), 'file:///another.code-workspace'), false);
    assert.deepStrictEqual(w.calls, []);
  }
  const w = windowOn({ make: ['b'] });
  for (const window of ['file:///another.code-workspace', '', undefined, null]) assert.strictEqual(await w.joining.join(w.at('b'), window), false);
  assert.deepStrictEqual(w.calls, []);
});

test('a folder of the window that is on no disk here has its place, and no path', async () => {
  const w = windowOn({ virtual: ['b'], make: ['b'] });
  assert.deepStrictEqual([w.joining.placeOf(w.at('b')), w.joining.paths()], ['', [w.at('home')]]);
  assert.strictEqual(await w.joining.join(w.at('b'), w.joining.window()), true);
  assert.deepStrictEqual(w.calls, [['asked for', 2, 0, 'b']]);
  w.joining.dispose();
});

test('nor one that is in the window already, inside one of its folders too, or that is no folder', async () => {
  const w = windowOn({ folders: ['home', 'a'], make: ['home/b', 'ab'] });
  fs.writeFileSync(w.at('file'), '');
  for (const name of ['home', 'a', 'home/b']) assert.strictEqual(await w.joining.join(w.at(name), w.joining.window()), true, name);
  for (const name of ['file', 'nowhere']) assert.strictEqual(await w.joining.join(w.at(name), w.joining.window()), false, name);
  assert.deepStrictEqual(w.calls, []);
  // one beside it whose name only begins as its does
  assert.strictEqual(await w.joining.join(w.at('ab'), w.joining.window()), true);
  assert.deepStrictEqual(w.has(), ['home', 'a', 'ab']);
  // Add to Window puts one that is inside another beside it all the same: it was asked for
  await wait(WAITS.no + 20);
  assert.strictEqual(await w.joining.add(w.at('home/b')), true);
  assert.deepStrictEqual(w.has(), ['home', 'a', 'ab', 'home/b']);
  w.joining.dispose();
});

test('it is written down before VS Code is asked, and until a while after it has joined', async () => {
  const w = windowOn({ make: ['b'], asks: ['b'] });
  const joins = w.joining.join(w.at('b'), w.joining.window());
  await until('VS Code asks', () => w.asking().length);
  assert.deepStrictEqual(w.written(), ['b']);
  await wait(WAITS.record + 50);
  assert.deepStrictEqual(w.written(), ['b'], 'for as long as the question stands');
  await w.answer('b', 'yes');
  assert.strictEqual(await joins, true);
  await wait(WAITS.no);
  assert.deepStrictEqual(w.written(), ['b'], 'VS Code would tell of it after a No too, and end the extensions then');
  await until('it is taken off the list', () => !w.written().length);
  w.joining.dispose();
});

test('a folder that joins again is written down for as long as any', async () => {
  const asks = [], w = windowOn({ make: ['b'], asks });
  await w.joining.add(w.at('b'));
  await w.joining.remove(w.at('b'));
  asks.push('b');
  const again = w.joining.add(w.at('b'));
  await until('VS Code asks', () => w.asking().length);
  await wait(WAITS.record + 20);   // the time of the first is over
  assert.deepStrictEqual(w.written(), ['b']);
  await w.answer('b', 'yes');
  assert.strictEqual(await again, true);
  w.joining.dispose();
});

test('how long it waits by itself: seconds until the next folder, and until one that joined is taken off the list', async () => {
  const w = windowOn({ make: ['b', 'c'], waits: null }), window = w.joining.window();
  assert.strictEqual(await w.joining.join(w.at('b'), window), true);
  w.joining.join(w.at('c'), window);
  await wait(300);
  assert.deepStrictEqual([w.calls.length, w.written()], [1, ['b']]);
  w.joining.dispose();
  // and for VS Code to trust a window again
  const o = windowOn({ folders: ['home', 'a', 'b'], distrusts: ['b'], joining: ['a', 'b'], waits: null });
  assert.strictEqual(await o.joining.undo(), true);
  assert.deepStrictEqual(o.has(), ['home', 'a']);
  o.joining.dispose();
});

test('no longer than it has to: as soon as VS Code tells of it, or the window closes, and nothing is listened to after it', async () => {
  const w = windowOn({ make: ['b', 'c'], asks: ['c'], waits: { ...WAITS, look: LONG } }), t0 = Date.now();
  assert.strictEqual(await w.joining.add(w.at('b')), true);
  assert.strictEqual(w.listening(), 0);
  const c = w.joining.add(w.at('c'));
  await until('VS Code asks', () => w.asking().length);
  w.joining.dispose();
  assert.strictEqual(await c, false);
  assert.strictEqual(w.listening(), 0);
  assert.ok(Date.now() - t0 < SOON);
});

test('one at a time: VS Code refuses the next until it has told of the last', async () => {
  const w = windowOn({ make: ['b', 'c', 'd'], asks: ['b'] });
  const window = w.joining.window(), all = ['b', 'c', 'd'].map((n) => w.joining.join(w.at(n), window));
  await until('VS Code asks', () => w.asking().length);
  await wait(WAITS.no + 40);
  assert.deepStrictEqual(w.calls, [['asked for', 1, 0, 'b']], 'the others wait for the answer');
  await w.answer('b', 'yes');
  assert.deepStrictEqual(await Promise.all(all), [true, true, true]);
  assert.deepStrictEqual([w.has(), w.calls.map(([took]) => took)], [['home', 'b', 'c', 'd'], ['asked for', 'asked for', 'asked for']]);
  w.joining.dispose();
});

test('after a No nothing more is asked of VS Code, and the record says which folder it was', async () => {
  const w = windowOn({ make: ['b', 'c'], asks: ['b'] });
  const window = w.joining.window();
  w.joining.join(w.at('b'), window); w.joining.join(w.at('c'), window);
  await w.answer('b', 'no');
  await wait(WAITS.no / 2);   // the extensions have ended by now
  assert.ok(w.ended);
  w.joining.dispose();
  await wait(WAITS.no + 40);
  assert.deepStrictEqual([w.calls, w.written()], [[['asked for', 1, 0, 'b']], ['b']]);
});

test('what VS Code gives up, and a folder deleted while it asks, holds up nothing', async () => {
  const w = windowOn({ make: ['b', 'c', 'd'], asks: ['b', 'c'] });
  const window = w.joining.window(), [b, c, d] = ['b', 'c', 'd'].map((n) => w.joining.join(w.at(n), window));
  await w.answer('b', 'gives up');
  assert.strictEqual(await b, false);
  await until('VS Code asks about c', () => w.asking().includes('c'));
  fs.rmSync(w.at('c'), { recursive: true });
  assert.strictEqual(await c, false);
  // VS Code still has its own question: it refuses d. Nothing waits for it
  assert.strictEqual(await d, false);
  assert.ok(w.lines.some((l) => l.includes(w.at('d'))), 'and the log says so');
  w.joining.dispose();
});

test('after one that did not join, by an error of VS Code\'s too, the next is asked for at once', async () => {
  const w = windowOn({ make: ['b', 'c', 'd'], waits: { ...WAITS, no: LONG } }), t0 = Date.now();
  w.fails = true;
  assert.strictEqual(await w.joining.add(w.at('b')), false);
  assert.match(w.lines.join('\n'), /not now/);
  w.fails = false; w.refuses = true;
  assert.strictEqual(await w.joining.add(w.at('c')), false);
  w.refuses = false;
  assert.strictEqual(await w.joining.add(w.at('d')), true);
  assert.ok(Date.now() - t0 < SOON);
  w.joining.dispose();
});

test('VS Code tells of another change, or of nothing: what isn\'t in the window did not join, and what is still there is not out', async () => {
  const w = windowOn({ make: ['b', 'x'], asks: ['b'] }), b = w.joining.add(w.at('b'));
  await until('VS Code asks', () => w.asking().length);
  w.tells(['home', 'x']);
  assert.strictEqual(await b, false);
  assert.strictEqual(w.state.size, 0, 'nor is it remembered');
  w.silent = true;
  const out = w.joining.remove(w.at('x'));
  await until('VS Code is asked', () => w.calls.length === 2);
  w.tells(['home', 'x']);
  assert.strictEqual(await out, false);
  assert.strictEqual(await w.joining.remove(w.at('x')), false);
  assert.strictEqual(w.lines.filter((l) => /VS Code did not take .*x out of this window/.test(l)).length, 2, w.lines.join('\n'));
  w.joining.dispose();
  // one that joins as another goes and a third comes, all told of at once, did join. So did one after which VS Code tells
  // of another at once; not one that goes again at once
  for (const [told, joined] of [[[['home', 'x', 'b']], true], [[['home', 'a', 'b'], ['home', 'a', 'b', 'x']], true], [[['home', 'a', 'b'], ['home', 'a']], false]]) {
    const v = windowOn({ folders: ['home', 'a'], make: ['b', 'x'], asks: ['b'] }), joins = v.joining.add(v.at('b'));
    await until('VS Code asks', () => v.asking().length);
    for (const names of told) v.tells(names);
    assert.strictEqual(await joins, joined, JSON.stringify(told));
    v.joining.dispose();
  }
});

test('somebody else changes the folders while VS Code asks: its question still stands, and the folder stays written down', async () => {
  // it goes, with another's coming, or with nothing of the folders changed (the workspace's name, say)
  for (const now of [['home'], ['home', 'a', 'x'], ['home', 'a']]) {
    const w = windowOn({ folders: ['home', 'a'], make: ['b', 'c', 'x'], asks: ['b'] }), window = w.joining.window();
    const b = w.joining.join(w.at('b'), window);
    await until('VS Code asks', () => w.asking().length);
    w.tells(now);
    assert.strictEqual(await b, false, 'it is not in the window');
    await wait(WAITS.record + 50);
    assert.deepStrictEqual(w.written(), ['b']);
    // what comes after it isn't held up, and is taken off the list in its time
    assert.strictEqual(await w.joining.join(w.at('c'), window), true);
    await until('c is off the list', () => !w.written().includes('c'));
    assert.deepStrictEqual(w.written(), ['b']);
    await w.answer('b', 'no');
    assert.deepStrictEqual([w.ended, w.has().includes('b'), w.written()], [true, true, ['b']], 'so it goes out again');
    w.joining.dispose();
  }
  // asked for once more, and trusted: off the list in its time
  const v = windowOn({ make: ['b'], asks: ['b'] }), b = v.joining.add(v.at('b'));
  await until('VS Code asks', () => v.asking().length);
  v.tells(['home']);
  assert.strictEqual(await b, false);
  const again = v.joining.add(v.at('b'));
  await until('VS Code is asked once more', () => v.calls.length === 2);
  await wait(10);
  await v.answer('b', 'yes');
  assert.strictEqual(await again, true);
  await until('b is off the list', () => !v.written().length);
  v.joining.dispose();
});

test('VS Code refusing it: false, and the log says so', async () => {
  const w = windowOn({ make: ['b'] });
  w.refuses = true;
  assert.strictEqual(await w.joining.add(w.at('b')), false);
  assert.deepStrictEqual(w.calls, [['refused', 1, 0, 'b']]);
  assert.match(w.lines.join('\n'), /VS Code did not add .*b to this window/);
  w.joining.dispose();
});

test('with nowhere to write it down nothing joins by itself: a No would leave the window untrusted. Add to Window adds it', async () => {
  const w = windowOn({ make: ['b'], record: false });
  assert.strictEqual(await w.joining.join(w.at('b'), w.joining.window()), false);
  assert.deepStrictEqual(w.calls, []);
  assert.match(w.lines.join('\n'), /b does not join the window/);
  assert.strictEqual(await w.joining.add(w.at('b')), true);
  assert.deepStrictEqual(w.has(), ['home', 'b']);
  w.joining.dispose();
  // a store that can't be written to
  const d = windowOn({ make: ['b'] });
  fs.writeFileSync(d.store, 'a file where the folder would be');
  assert.strictEqual(await d.joining.join(d.at('b'), d.joining.window()), false);
  assert.deepStrictEqual(d.calls, []);
  assert.ok(d.lines.some((l) => l.includes(d.store)), `the log says why: ${d.lines.join('\n')}`);
  d.joining.dispose();
});

test('folders go out, each in its turn: the last first, as their places move', async () => {
  const w = windowOn({ folders: ['home', 'a', 'b', 'a/c', 'd'] });
  const inside = (p) => p === w.at('a') || p.startsWith(w.at('a') + path.sep);
  assert.strictEqual(await w.joining.takeOut(inside), true);
  assert.deepStrictEqual([w.has(), w.calls], [['home', 'b', 'd'], [['asked for', 3, 1], ['asked for', 1, 1]]]);
  assert.strictEqual(await w.joining.takeOut(() => false), true);
  assert.strictEqual(w.calls.length, 2, 'none of them: nothing is asked');
  // VS Code refusing: no more is tried
  w.refuses = true;
  assert.strictEqual(await w.joining.takeOut((p) => p !== w.at('home')), false);
  assert.deepStrictEqual([w.has(), w.calls.length], [['home', 'b', 'd'], 3]);
  w.joining.dispose();
});

test('what a folder is to the window: its first, one more, or none of them', () => {
  const w = windowOn({ folders: ['home', 'a', 'a/inner'], make: ['b', 'home/c'] }), { joining } = w;
  assert.deepStrictEqual(['home', 'a', 'a/inner', 'b', 'home/c'].map((n) => joining.placeOf(w.at(n))), ['first', 'more', 'more', '', '']);
  assert.strictEqual(joining.placeOf(w.at('a') + path.sep), 'more', 'however its path is written');
  const folder = windowOn({ file: '' });
  assert.deepStrictEqual([folder.joining.placeOf(folder.at('home')), windowOn({ file: '', folders: [] }).joining.placeOf('/a')], ['first', '']);
});

test('Remove from Window: that folder alone, in its turn, and never the first', async () => {
  const w = windowOn({ folders: ['home', 'a', 'b', 'a/inner'], make: ['c'], asks: ['c'] }), { joining } = w;
  const added = joining.add(w.at('c')), out = joining.remove(w.at('a'));
  await until('VS Code asks', () => w.asking('c'));
  assert.deepStrictEqual(w.calls, [['asked for', 4, 0, 'c']], 'after what came before it');
  await w.answer('c', 'yes');
  assert.deepStrictEqual([await added, await out], [true, true]);
  assert.deepStrictEqual(w.has(), ['home', 'b', 'a/inner', 'c']);
  for (const name of ['home', 'a', 'elsewhere']) assert.strictEqual(await joining.remove(w.at(name)), true, `${name}: nothing to take out`);
  assert.deepStrictEqual([w.has().length, w.calls.length], [4, 2]);
  await joining.remove(w.at('c'));
  assert.deepStrictEqual([w.has(), w.state.size], [['home', 'b', 'a/inner'], 0], 'and it counts as joined no more');
  w.refuses = true;
  assert.strictEqual(await joining.remove(w.at('b')), false);
});

test('folders that joined and are gone from the disk go out; another one that is gone is the user\'s', async () => {
  const w = windowOn({ folders: ['home', 'own', 'b', 'c', 'far/d', 'disk/g', 'e', 'f'] });
  w.state.set('gannet.joined.v1', ['b', 'c', 'far/d', 'disk/g', 'e', 'f', 'out'].map(w.at));
  for (const n of ['own', 'b', 'far', 'disk/g', 'c', 'f']) fs.rmSync(w.at(n), { recursive: true });
  fs.writeFileSync(w.at('c'), 'a file now');
  await w.joining.sweep();
  // own never joined by Repos; c is a file now; the folder that held far/d is gone too, and the one that held disk/g is
  // empty, as with a disk that isn't there: its place may go with it, or stay
  assert.deepStrictEqual(w.has(), ['home', 'own', 'c', 'far/d', 'disk/g', 'e']);
  assert.deepStrictEqual(w.state.get('gannet.joined.v1'), ['c', 'far/d', 'disk/g', 'e'].map(w.at), 'one that the user took out is forgotten too');
  const calls = w.calls.length;
  await w.joining.sweep();
  assert.strictEqual(w.calls.length, calls, 'nothing is gone: nothing is asked');
  w.joining.dispose();
});

test("gone is what has no place on the disk any more: not a link that leads nowhere for now, nor what can't be looked at", async (t) => {
  const w = windowOn({ folders: ['home', 'link', 'shut/b', 'gone'] });
  w.state.set('gannet.joined.v1', ['link', 'shut/b', 'gone'].map(w.at));
  for (const n of ['link', 'gone']) fs.rmSync(w.at(n), { recursive: true });
  fs.symlinkSync(w.at('unplugged/disk'), w.at('link'));
  fs.chmodSync(w.at('shut'), 0o400);   // the names in it can be read, and no more
  t.after(() => fs.chmodSync(w.at('shut'), 0o700));
  await w.joining.sweep();
  assert.deepStrictEqual(w.has(), ['home', 'link', 'shut/b']);
  w.joining.dispose();
});

test('it remembers which joined, until they are out of the window', async () => {
  const w = windowOn({ folders: ['home', 'a'], make: ['b', 'c', 'd'] }), joined = () => (w.state.get('gannet.joined.v1') || []).map((p) => path.relative(w.dir, p));
  assert.strictEqual(await w.joining.join(w.at('b'), w.joining.window()), true);
  for (const n of ['c', 'd', 'a']) assert.strictEqual(await w.joining.add(w.at(n)), true);
  assert.deepStrictEqual(joined(), ['b', 'c', 'd'], 'not one that was there already');
  // one that the user took out himself and added again counts once
  w.tells(['home', 'a', 'c', 'd']);
  await w.joining.add(w.at('b'));
  assert.deepStrictEqual(joined(), ['c', 'd', 'b']);
  await w.joining.takeOut((p) => p === w.at('b'));
  assert.deepStrictEqual(joined(), ['c', 'd']);
  w.refuses = true;
  await w.joining.takeOut((p) => p === w.at('c'));
  assert.deepStrictEqual(joined(), ['c', 'd'], 'VS Code left it there');
  w.joining.dispose();
  // where that can't be kept, the folder joins all the same
  const o = windowOn({ make: ['b'], state: Object.assign(new Map(), { set() { throw new Error('no room'); } }) });
  assert.strictEqual(await o.joining.add(o.at('b')), true);
  assert.match(o.lines.join('\n'), /no room/);
  o.joining.dispose();
});

test('in a window that VS Code trusts no longer, what was written down goes out, and it trusts it again', async () => {
  const w = windowOn({ folders: ['home', 'a', 'b'], distrusts: ['b'], joining: ['b'] });
  const t0 = Date.now();
  assert.strictEqual(await w.joining.undo(), true);
  assert.deepStrictEqual([w.has(), w.calls, w.written()], [['home', 'a'], [['asked for', 2, 1]], []]);
  assert.ok(Date.now() - t0 < WAITS.trust, 'and nothing more is waited for');
  w.joining.dispose();
});

test('the last first, and no more once VS Code trusts the window: one before it had its Yes', async () => {
  const w = windowOn({ folders: ['home', 'a', 'b'], distrusts: ['b'], joining: ['a', 'b'] });
  assert.strictEqual(await w.joining.undo(), true);
  assert.deepStrictEqual([w.has(), w.written()], [['home', 'a'], ['a']]);
  w.joining.dispose();
  // the other way round, each goes: the last one never came into the window, and the user took the next out himself
  const o = windowOn({ folders: ['home', 'a', 'b'], make: ['c', 'd'], distrusts: ['a'], joining: ['a', 'b', 'd', 'c'] });
  assert.strictEqual(await o.joining.undo(), true);
  assert.deepStrictEqual([o.has(), o.written(), o.calls.length], [['home'], [], 2]);
  o.joining.dispose();
  // where nothing went out there is no trust to wait for
  const n = windowOn({ folders: ['home', 'a'], make: ['c', 'd'], distrusts: ['a'], joining: ['a', 'd', 'c'], waits: { ...WAITS, trust: LONG } }), t0 = Date.now();
  assert.strictEqual(await n.joining.undo(), true);
  assert.ok(Date.now() - t0 < SOON);
  n.joining.dispose();
});

test("when that isn't enough, or VS Code refuses, it says so; the window's first folder stays", async () => {
  const t0 = Date.now();
  for (const [o, has, written] of [
    [{ folders: ['home', 'b'], distrusts: ['home'], joining: ['b'] }, ['home'], []],
    [{ folders: ['b', 'home'], distrusts: ['b'], joining: ['b'], waits: { ...WAITS, trust: LONG } }, ['b', 'home'], []],
    [{ folders: ['home'], distrusts: ['home'] }, ['home'], []],
    [{ folders: ['home', 'a', 'b'], distrusts: ['b'], joining: ['a', 'b'], refuses: true }, ['home', 'a', 'b'], ['a', 'b']],
  ]) {
    const w = windowOn(o);
    w.refuses = !!o.refuses;
    assert.strictEqual(await w.joining.undo(), false);
    assert.deepStrictEqual([w.has(), w.written(), w.listening()], [has, written, 0]);
    w.joining.dispose();
  }
  assert.ok(Date.now() - t0 < SOON);
});

test('as the window closes nothing is waited for any more, and what was written down stays for its next start', async () => {
  const w = windowOn({ make: ['b', 'c'], asks: ['b'] });
  const t0 = Date.now(), joins = [w.joining.join(w.at('b'), w.joining.window()), w.joining.join(w.at('c'), w.joining.window())];
  await until('VS Code asks', () => w.asking().length);
  w.joining.dispose();
  assert.deepStrictEqual(await Promise.all(joins), [false, false]);
  assert.ok(Date.now() - t0 < SOON);
  // and two that joined a moment before
  const o = windowOn({ make: ['b', 'c'] });
  for (const n of ['b', 'c']) assert.strictEqual(await o.joining.add(o.at(n)), true);
  o.joining.dispose();
  await wait(WAITS.record + 40);
  assert.deepStrictEqual([w.written(), w.calls.length, o.written()], [['b'], 1, ['b', 'c']]);
});

test('the record: several, each once, and none once it is cleared', () => {
  const w = windowOn(), r = createJoinRecord(w.context, w.log), file = path.join(w.store, 'joining.json');
  assert.deepStrictEqual(r.list(), []);
  for (const p of ['/x/b', '/x/c', '/x/b']) assert.strictEqual(r.add(p), true);
  assert.deepStrictEqual(r.list(), ['/x/c', '/x/b']);
  r.drop('/x/other'); assert.deepStrictEqual(r.list(), ['/x/c', '/x/b']);
  r.drop('/x/c'); assert.deepStrictEqual(r.list(), ['/x/b']);
  r.clear(); assert.deepStrictEqual(r.list(), []);
  // with none there, nothing is written as a window starts
  fs.rmSync(file);
  r.clear(); r.drop('/x/b'); assert.ok(!fs.existsSync(file));
  // one that can't be read, or holds something else, names none
  for (const text of ['', '{', '{"a":1}', 'null', '[7, "/x/b", ""]']) { fs.writeFileSync(file, text); assert.deepStrictEqual(r.list(), text.startsWith('[') ? ['/x/b'] : []); }
  assert.deepStrictEqual(w.lines, []);
  w.joining.dispose();
});
