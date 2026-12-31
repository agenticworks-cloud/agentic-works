'use strict';
// The connection between the VS Code windows of one machine (src/windowLink.js, note 225): two or three links in this
// process, over real sockets in a folder of each check's own, under made-up process numbers, and plain sockets for what
// no window would send. One window is a process of its own, to be killed.
// a run that stops before it prints 'WINDOW LINK OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'perch-link-'));
delete process.env.AW_WINDOWS_DIR;
const assert = require('assert');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const fs = require('fs'), net = require('net'), os = require('os'), path = require('path'), v8 = require('v8'), vm = require('vm');
const { NUMBER, MAX_LINE, STALLED_BYTES, TIMES, linkDir, howOpen, windowSaid, lineReader, createWindowLink } = require('../src/windowLink');
const { shortTmp } = require('./shortTmp');

// every timer the links have running: none is left once they are closed, and none would keep a process from ending
const running = new Set(), holding = new Set();
const { setTimeout: once, setInterval: often, clearTimeout: stopOnce, clearInterval: stopOften } = global;
const kept = (t) => { running.add(t); queueMicrotask(() => { if (t.hasRef()) holding.add(t); }); return t; };
global.setTimeout = (fn, ms) => { const t = kept(once(() => { running.delete(t); fn(); }, ms)); return t; };
global.setInterval = (fn, ms) => kept(often(fn, ms));
global.clearTimeout = (t) => { running.delete(t); stopOnce(t); };
global.clearInterval = (t) => { running.delete(t); stopOften(t); };

const sleep = (ms) => new Promise((r) => once(r, ms));
/** Waits until something is so, for 10 s at most. */
const until = async (so, what) => { for (const end = Date.now() + 10000; !so(); await sleep(2)) if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); };
/** What a promise gives, waited for no longer than that. */
const given = (promise, what) => new Promise((resolve, reject) => {
  const late = once(() => reject(new Error(`timed out waiting for ${what}`)), 10000);
  promise.then((x) => { stopOnce(late); resolve(x); }, reject);
});
const LONG = 60000;   // a time that never comes here
const NAMES = ['office', 'officeSaid', 'officeQuiet', 'officeGone', 'guest', 'guestSaid', 'guestGone'];
const facts = ({ pid, version, number, window, how, began, same }) => ({ pid, version, number, window, how, began, same });
const mode = (f) => fs.statSync(f).mode & 0o777;
/** What a window says first, on the wire. */
const hello = (pid, more) => ({ t: 'hello', number: 1, version: '1.2.0', window: 'works', how: 'SSH', pid, ...more });
/** Whether each of these windows has all the others, both ways. */
const joined = (...all) => () => all.every((w) => w.offices().length === all.length - 1 && w.guests().length === all.length - 1);
/** A folder's watch that says something only when it is rung. */
const bell = () => {
  const b = { closed: 0, watch(dir, fn) { b.dir = dir; b.ring = fn; return { on() {}, close() { b.closed++; } }; } };
  return b;
};

/** A plain end of a connection: `say` writes lines as they are given, `got` has what came, `closed` when it ended. */
function follow(c) {
  const p = { c, got: [], closed: 0, say: (...lines) => c.write(lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l)) + '\n').join('')) };
  let rest = '';
  c.setEncoding('utf8');
  c.on('data', (d) => { const lines = (rest + d).split('\n'); rest = lines.pop(); p.got.push(...lines.map((l) => JSON.parse(l))); });
  c.on('error', () => {});
  c.on('close', () => { p.closed = Date.now(); });
  return p;
}

/**
 * One check, by its name, in a folder of its own: `open` makes a window there, `plain` connects to one as any program
 * could, and `serve` puts a plain server in a window's place. All of them are closed as it ends, and the folder goes.
 */
async function check(name, run) {
  const root = shortTmp('aw-wl-'), dir = path.join(root, 'w'), living = new Set(), ends = [];
  const sockOf = (pid) => path.join(dir, `window-${pid}.sock`);
  /** A window under process number `pid`: its link, all it was told, as [name, pid, …], and what it logged. */
  const open = (pid, { window = 'works', how = 'desktop', version = '1.2.0', began, times, hear = {}, ...o } = {}) => {
    const told = [], logs = [], on = {};
    for (const k of NAMES) on[k] = (end, ...rest) => { told.push([k, end.pid, ...rest]); if (hear[k]) hear[k](end, ...rest); };
    living.add(pid);
    const link = createWindowLink({ dir, pid, hello: { version, window, how, began }, on, alive: (p) => living.has(p), log: (l) => logs.push(l),
      times: { hello: LONG, life: LONG, poll: LONG, stalled: LONG, retry: [], ...times }, ...o });
    ends.push(() => link.close());
    return { pid, ...link, start: () => given(link.start(), `window ${pid} to have started`), guest: (p) => link.guests().find((g) => g.pid === p),
      told, logs, hear, heard: (k) => told.filter(([n]) => n === k) };
  };
  const plain = (pid, ...lines) => new Promise((resolve) => {
    const p = follow(net.connect(sockOf(pid)));
    ends.push(() => p.c.destroy());
    p.c.on('connect', () => { if (lines.length) p.say(...lines); resolve(p); });
  });
  /** `each` is given every connection, once it has been told `lines`. */
  const serve = (pid, { file = sockOf(pid), lines = [hello(pid)], each = () => {} } = {}) => new Promise((resolve) => {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    living.add(pid);
    const conns = [], s = net.createServer((c) => { const p = follow(c); conns.push(p); if (lines.length) p.say(...lines); each(p); });
    const close = () => { s.close(); for (const p of conns) p.c.destroy(); };
    ends.push(close);
    s.listen(file, () => resolve({ conns, close }));
  });
  try {
    await run({ root, dir, living, sockOf, open, plain, serve });
    for (const end of ends.splice(0)) end();
    assert.strictEqual(running.size, 0, 'a timer is left once every link is closed');
  } catch (e) {
    throw Object.assign(e, { check: name });
  } finally {
    for (const end of ends) end();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

(async () => {
  // ---- the note's values, the folder, and what a window is called
  assert.deepStrictEqual([NUMBER, MAX_LINE, STALLED_BYTES], [1, 67108864, 67108864]);
  assert.deepStrictEqual(TIMES, { hello: 10000, life: 10000, poll: 10000, stalled: 10000, retry: [0, 250, 1000, 5000] });
  assert.strictEqual(linkDir({ env: { AW_WINDOWS_DIR: '/x' }, home: '/home/kim', uid: 7 }), '/x');
  assert.strictEqual(linkDir({ env: {}, home: '/home/kim', uid: 7 }), '/home/kim/.local/share/agentic-works/windows');
  assert.strictEqual(linkDir({ env: {}, home: '/' + 'h'.repeat(80), uid: 7 }), path.join(os.tmpdir(), 'aw-windows-7'));
  // a socket's path of 100 characters is the longest that stays where it is
  const inHome = path.join('.local', 'share', 'agentic-works', 'windows'), room = 100 - path.join('/', inHome, 'window-9999999.sock').length;
  assert.deepStrictEqual([room, room + 1].map((n) => linkDir({ env: {}, home: '/' + 'h'.repeat(n - 1), uid: 7 })),
    [path.join('/' + 'h'.repeat(room - 1), inHome), path.join(os.tmpdir(), 'aw-windows-7')]);
  // told nothing, it goes by this process's own: its home, its user and its environment
  assert.strictEqual(linkDir({ env: {} }), linkDir({ env: {}, home: process.env.HOME, uid: process.getuid() }));
  assert.strictEqual(linkDir({ env: {}, home: '/' + 'h'.repeat(80) }), path.join(os.tmpdir(), `aw-windows-${process.getuid()}`));
  process.env.AW_WINDOWS_DIR = '/y'; assert.strictEqual(linkDir(), '/y'); delete process.env.AW_WINDOWS_DIR;
  const { getuid } = process;
  process.getuid = undefined;   // as on Windows
  try { assert.strictEqual(linkDir({ env: {}, home: '/' + 'h'.repeat(80) }), path.join(os.tmpdir(), 'aw-windows-0')); } finally { process.getuid = getuid; }
  const UIKind = { Desktop: 1, Web: 2 };
  assert.deepStrictEqual([[2, 'ssh-remote'], [1, 'ssh-remote'], [1, 'wsl'], [1, undefined], [2, undefined]]
    .map(([uiKind, remoteName]) => howOpen({ uiKind, UIKind, remoteName })), ['browser', 'SSH', 'wsl', 'desktop', 'browser']);
  assert.strictEqual(windowSaid({ window: 'works', how: 'SSH' }), 'works (SSH)');
  assert.strictEqual(windowSaid({ window: 'works' }), 'works');

  await check('two windows find each other', async ({ open, plain }) => {
    const a = open(101, { began: 1000 }), listed = [], b = open(102, { window: 'site', how: 'browser', version: '1.3.0', began: 2000 });
    const A = { pid: 101, version: '1.2.0', number: 1, window: 'works', how: 'desktop', began: 1000, same: true };
    const B = { pid: 102, version: '1.3.0', number: 1, window: 'site', how: 'browser', began: 2000, same: true };
    for (const w of [a, b]) { w.hear.office = (o) => listed.push(w.offices().includes(o)); w.hear.guest = (g) => listed.push(w.guests().includes(g)); }
    assert.deepStrictEqual([await a.start(), a.offices(), a.guests()], ['', [], []]);
    // the one that comes later has the other by the time it has started; the earlier one hears of it from the folder
    assert.strictEqual(await b.start(), '');
    assert.deepStrictEqual([b.offices().map(facts), a.guests().map(facts)], [[A], [B]]);
    await until(joined(a, b), 'the earlier one to connect');
    assert.deepStrictEqual([a.offices().map(facts), b.guests().map(facts)], [[B], [A]]);
    assert.deepStrictEqual([a.told.sort(), b.told.sort()], [[['guest', 102], ['office', 102]], [['guest', 101], ['office', 101]]]);
    assert.deepStrictEqual(listed, [true, true, true, true], 'known, and in the list, as it is told of');
    const shape = ['began', 'drop', 'how', 'number', 'pid', 'same', 'send', 'version', 'window'];
    assert.deepStrictEqual([Object.keys(a.guests()[0]).sort(), Object.keys(a.offices()[0]).sort()], [shape, [...shape.slice(0, 8), 'watch', 'window']]);
    // what one sends comes to the other, both ways and over both connections
    assert.deepStrictEqual([b.offices()[0], b.guests()[0], a.offices()[0], a.guests()[0]].map((end, i) => end.send({ t: 'x', a: i })), [true, true, true, true]);
    await until(() => a.told.length === 4 && b.told.length === 4, 'the four messages');
    assert.deepStrictEqual([a.told.slice(2).sort(), b.told.slice(2).sort()],
      [[['guestSaid', 102, { t: 'x', a: 0 }], ['officeSaid', 102, { t: 'x', a: 1 }]], [['guestSaid', 101, { t: 'x', a: 2 }], ['officeSaid', 101, { t: 'x', a: 3 }]]]);
    // a third one
    const c = open(103);
    assert.strictEqual(await c.start(), '');
    await until(joined(a, b, c), 'three windows');
    const pids = (ends) => ends.map((x) => x.pid).sort();
    assert.deepStrictEqual([a, b, c].map((w) => [pids(w.offices()), pids(w.guests())]), [[102, 103], [101, 103], [101, 102]].map((p) => [p, p]));
    // one that says no time, or what is none, began before any that does, and is a window like them
    for (const [i, began] of [undefined, null, '3000', true].entries()) {
      await plain(101, hello(501 + i, { began })); await until(() => a.guest(501 + i), 'its hello');
      assert.strictEqual(a.guest(501 + i).began, 0, String(began));
    }
    assert.deepStrictEqual([a.logs, b.logs, c.logs], [[], [], []]);
  });

  await check('two windows find each other, started at once', async ({ open }) => {
    const all = [open(101, { times: { retry: [0, 10, 50] } }), open(102, { times: { retry: [0, 10, 50] } }), open(103, { times: { retry: [0, 10, 50] } })];
    assert.deepStrictEqual(await Promise.all(all.map((w) => w.start())), ['', '', '']);
    await until(joined(...all), 'three windows');
    assert.deepStrictEqual(all.map((w) => [w.heard('office').length, w.heard('guest').length]), [[2, 2], [2, 2], [2, 2]], 'one connection each way');
  });

  await check('two windows find each other, hello first', async ({ open, plain, serve }) => {
    // what a callback sends as it is told of another window comes after this one's own hello, over either connection
    const first = (end) => end.send({ t: 'first' }), a = open(101, { hear: { office: first, guest: first } }), o = await serve(201);
    await a.start();
    const p = await plain(101, hello(501));
    await until(() => p.got.length === 2 && o.conns[0].got.length === 2, 'both messages');
    assert.deepStrictEqual([p.got, o.conns[0].got].map((got) => got.map((m) => m.t)), [['hello', 'first'], ['hello', 'first']]);
  });

  await check('the folder and the socket are yours alone', async ({ root, dir, sockOf, open, serve }) => {
    const umask = process.umask(0), a = open(101), b = open(102);
    try { assert.strictEqual(await a.start(), ''); } finally { process.umask(umask); }
    assert.strictEqual(await b.start(), '');
    assert.deepStrictEqual([mode(dir), mode(sockOf(101)), mode(sockOf(102)), fs.statSync(sockOf(101)).isSocket()], [0o700, 0o600, 0o600, true]);
    // a folder made before, that others can open: it says so, no socket is made there, and none there is connected to
    const loose = path.join(root, 'loose');
    fs.mkdirSync(loose); fs.chmodSync(loose, 0o755);
    const there = await serve(201, { file: path.join(loose, 'window-201.sock') }), c = open(103, { dir: loose });
    assert.strictEqual(await c.start(), `${loose} is not a folder only this user can open`);
    await sleep(30);
    assert.deepStrictEqual([fs.readdirSync(loose), there.conns.length, mode(loose)], [['window-201.sock'], 0, 0o755]);
    // one opened to others later: who comes there then isn't connected to until it is closed to them again
    const d = open(104, { times: { poll: 20 } });
    await d.start();
    fs.chmodSync(dir, 0o755);
    const later = await serve(202);
    await sleep(80);
    assert.strictEqual(later.conns.length, 0);
    fs.chmodSync(dir, 0o700);
    await until(() => d.offices().some((o) => o.pid === 202), 'the folder closed to others again');
    // no folder at all: why, and nothing thrown
    fs.writeFileSync(path.join(root, 'file'), '');
    assert.match(await open(105, { dir: path.join(root, 'file') }).start(), /EEXIST/);
    assert.match(await open(106, { dir: path.join(root, 'd'.repeat(120)) }).start(), /EINVAL|ENAMETOOLONG/);   // no room for a socket's path
  });

  await check('a socket others could open', async ({ dir, sockOf, open }) => {
    // its mode can't be set: it doesn't stay
    const a = open(101), { chmodSync } = fs;
    fs.chmodSync = () => { throw new Error('no such luck'); };
    try { assert.strictEqual(await a.start(), 'no such luck'); } finally { fs.chmodSync = chmodSync; }
    assert.deepStrictEqual([fs.existsSync(sockOf(101)), fs.readdirSync(dir)], [false, []]);
  });

  await check('a line in pieces', async ({ open, plain }) => {
    const read = (max, ...texts) => { const got = [], take = lineReader({ max, onLine: (l) => got.push(l), onTooLong: (n) => got.push(n) }); texts.forEach((t) => take(t)); return got; };
    assert.deepStrictEqual(read(10, 'ab', 'c\nde\n\nf', '', 'g\n', '\n', 'h'), ['abc', 'de', 'fg'], 'a line once its end has come, and no empty one');
    assert.deepStrictEqual(read(3, 'abc\n', 'ab', 'c\nabcd\nab\n', 'c\n'), ['abc', 'abc', 4], 'one too long is the last it reads');
    assert.deepStrictEqual(read(3, 'ab', 'cd', 'e\nfg\n'), [4], 'said as soon as it is too long');
    const a = open(101);
    await a.start();
    const p = await plain(101, hello(501)), said = () => a.heard('guestSaid').map(([, , msg]) => msg);
    await until(() => a.guests().length, 'its hello');
    for (const byte of Buffer.from(JSON.stringify({ t: 'x', text: 'été' }) + '\n')) {
      p.c.write(Buffer.from([byte]));
      await new Promise((r) => setImmediate(() => setImmediate(r)));   // read by the window before the next one goes
    }
    await until(() => said().length, 'a message cut at every byte');
    p.c.write('{"t":"one"}\n\n\n{"t":"two"}\n');
    await until(() => said().length === 3, 'two in one piece');
    assert.deepStrictEqual([said(), a.logs], [[{ t: 'x', text: 'été' }, { t: 'one' }, { t: 'two' }], []]);
    // what is no message is logged by its length, never its words, and the next line still comes
    const none = ['not json', '7', 'null', '"words"', 'true', '["t"]', '{"a":"words"}', '{"t":7}'];
    for (const [i, line] of none.entries()) {
      p.say(line, { t: 'next', i });
      await until(() => said().length === 4 + i, line);
      assert.strictEqual(a.logs.length, i + 1, line);
      assert.match(a.logs[i], new RegExp(`^other windows: window 501: .*\\b${line.length} characters`));
    }
    assert.deepStrictEqual([said().slice(3).map((m) => m.i), a.logs.some((l) => /json|words/.test(l)), a.told.length], [[...none.keys()], false, 12]);
    // with no log, nothing is said and nothing is thrown
    const quiet = open(102, { log: undefined }), q = (await quiet.start(), await plain(102, hello(502), 'not json', { t: 'next' }));
    await until(() => quiet.heard('guestSaid').length, 'the line after it');
    q.c.destroy();
  });

  await check('a long line', async ({ open, plain }) => {
    const a = open(101), b = open(102), c = open(103, { maxLine: 1000 });
    for (const w of [a, b, c]) await w.start();
    const pictures = Array.from({ length: 8 }, (_, i) => String(i).repeat(5000000));
    assert.strictEqual(b.offices()[0].send({ t: 'say', pictures }), true);
    await until(() => a.heard('guestSaid').length, 'eight large pictures');
    const [, from, msg] = a.heard('guestSaid')[0];
    assert.ok(from === 102 && msg.t === 'say' && msg.pictures.length === 8 && msg.pictures.every((x, i) => x === pictures[i]), 'whole');
    // of a line of 1000 characters and one of 1001, the longer one ends its connection, and no other
    const line = (n) => { const text = (pad) => JSON.stringify({ t: 'x', pad }); return text('é'.repeat(n - text('').length)); };
    const p = await plain(103, hello(501)), q = await plain(103, hello(502)), r = await plain(103, hello(503));
    await until(() => c.guests().length === 5, 'their hellos');
    p.say(line(1000)); q.say(line(1001), { t: 'after' });
    await until(() => q.closed, 'the end of its connection');
    r.c.write('x'.repeat(5000));   // one with no end
    await until(() => r.closed, 'the end of its connection');
    p.say({ t: 'on' });
    await until(() => c.heard('guestSaid').length === 2, 'the other connection to go on');
    assert.deepStrictEqual(c.heard('guestSaid').map(([, pid, m]) => [pid, m.t]), [[501, 'x'], [501, 'on']]);
    assert.deepStrictEqual([c.heard('guestGone'), c.guests().map((g) => g.pid).sort()], [[['guestGone', 502], ['guestGone', 503]], [101, 102, 501]]);
    assert.deepStrictEqual(c.logs.map((l) => /^other windows: window (\d+): .*\b(\d+) characters/.exec(l).slice(1)), [['502', '1001'], ['503', '5000']]);
    // told no limit, it is 64 Mi characters
    const most = await plain(101, hello(504));
    most.c.write('x'.repeat(MAX_LINE));
    await until(() => !most.c.writableLength, 'all of it to be read');
    await sleep(50);
    assert.strictEqual(most.closed, 0);
    most.c.write('x');
    await until(() => most.closed, 'one more than that');
    assert.match(a.logs.join('\n'), /^other windows: window 504: .*\b67108865 characters/);
  });

  await check('a number that differs', async ({ open, plain, serve }) => {
    const a = open(101, { times: { life: 20 } }), b = open(102, { number: 2, times: { life: 20 } });
    await a.start(); await b.start();
    await until(joined(a, b), 'both to know each other');
    assert.deepStrictEqual([a, b].map((w) => [...w.offices(), ...w.guests()].map(({ pid, number, same }) => [pid, number, same])),
      [[[102, 2, false], [102, 2, false]], [[101, 1, false], [101, 1, false]]]);
    for (const w of [a, b]) for (const end of [...w.offices(), ...w.guests()]) assert.strictEqual(end.send({ t: 'x' }), false);
    // on the wire there is the hello and nothing else, whatever is sent, asked or said
    const p = await plain(101, hello(501, { number: 2 })), o = await serve(201, { lines: [hello(201, { number: 2 })] });
    await until(() => a.guests().length === 2 && a.offices().length === 2, 'the plain ones');
    const guest = a.guests()[1], office = a.offices()[1];
    office.watch(true);
    assert.deepStrictEqual([guest.send({ t: 'x' }), office.send({ t: 'x' })], [false, false]);
    p.say({ t: 'x' }, { t: 'life' }); o.conns[0].say({ t: 'x' }, { t: 'life' });
    await sleep(120);
    const mine = { t: 'hello', number: 1, version: '1.2.0', window: 'works', how: 'desktop', pid: 101 };
    assert.deepStrictEqual([p.got, o.conns[0].got], [[mine], [mine]]);
    assert.deepStrictEqual([...a.told, ...b.told].map(([k]) => k).filter((k) => !['office', 'guest'].includes(k)), [], 'what it says is not passed on');
  });

  await check('no hello', async ({ open, plain, serve }) => {
    const a = open(101, { times: { hello: 300 }, watch: bell().watch }), good = hello(501), t0 = Date.now();   // it connects to nobody
    await a.start();
    const all = await Promise.all([
      [], [{ ...good, t: 'x' }], [{ t: 'x' }, good], ['not json', good],   // nothing, or something else first, a hello after it or not
      ...['number', 'version', 'window', 'how', 'pid'].flatMap((k) => [[{ ...good, [k]: undefined }], [{ ...good, [k]: typeof good[k] === 'number' ? '7' : 7 }]]),
      [{ ...good, number: 1.5 }], [{ ...good, pid: 1.5 }], [{ ...good, pid: 0 }],
    ].map((lines) => plain(101, ...lines)));
    await until(() => all.every((p) => p.closed), 'all of them to be dropped');
    assert.ok(all.every((p) => p.closed - t0 >= 298), 'when their time is up');
    assert.deepStrictEqual([a.told, a.guests(), all.flatMap((p) => p.got)], [[], [], []]);
    const logged = (text) => a.logs.filter((l) => l.replace(/\d+/, 'N') === `other windows: a connection: ${text}`).length;
    assert.deepStrictEqual([logged('no hello in its time'), logged('left a line of N characters: no hello'), a.logs.length],
      [all.length, all.length - 1, 2 * all.length - 1], 'of each its first line, if there was one, and its end');
    // the same of a window this one connects to, and of one that isn't the window its socket is named for
    const none = await serve(201, { lines: [] }), other = await serve(202, { lines: [hello(209)] }), b = open(102, { times: { hello: 300 } });
    assert.strictEqual(await b.start(), '', 'it has started once each has said hello or failed');
    assert.deepStrictEqual([b.told, none.conns.length, other.conns.length], [[['office', 101]], 1, 1]);
    await until(() => none.conns[0].closed && other.conns[0].closed, 'both to be dropped');
    // one that has said hello is no more waited for: its time would be up with theirs
    await sleep(100);
    assert.deepStrictEqual([a.guests().map((g) => g.pid), b.offices().map((o) => o.pid)], [[102], [101]]);
  });

  await check('hello again from the same window', async ({ open, plain }) => {
    const a = open(101);
    await a.start();
    const p = await plain(101, hello(501), { t: 'one' });
    await until(() => a.told.length === 2, 'its first message');
    const [first] = a.guests(), q = await plain(101, hello(501, { window: 'site' }));
    await until(() => a.told.length === 4, 'its second hello');
    assert.deepStrictEqual(a.told, [['guest', 501], ['guestSaid', 501, { t: 'one' }], ['guestGone', 501], ['guest', 501]]);
    assert.deepStrictEqual([a.guests().map((g) => g.window), first.send({ t: 'x' })], [['site'], false]);
    p.say({ t: 'late' }); q.say({ t: 'two' });
    await until(() => p.closed && a.told.length === 5, 'the second connection to go on');
    // a hello on a connection that has said one is nothing new
    q.say(hello(501), { t: 'three' });
    await until(() => a.told.length === 6, 'the message after it');
    assert.deepStrictEqual([a.told.slice(4).map(([k, , m]) => [k, m.t]), a.guests().length, q.closed], [[['guestSaid', 'two'], ['guestSaid', 'three']], 1, 0]);
  });

  await check('a sign of life', async ({ open, serve }) => {
    const o = await serve(201), a = open(101, { times: { life: 40 } });
    await a.start();
    const [office] = a.offices(), [c] = o.conns, asked = () => c.got.filter((m) => m.t === 'life').length;
    const quiet = () => a.heard('officeQuiet').map(([, , yes]) => yes);
    await sleep(120);
    assert.deepStrictEqual(c.got.map((m) => m.t), ['hello'], 'not watched: nothing is asked');
    const t0 = Date.now();
    office.watch(true);
    await until(() => quiet().length, 'one that answers nothing to be quiet');
    assert.ok(Date.now() - t0 >= 78, 'by the second time it is asked, not the first');
    await sleep(150);
    assert.deepStrictEqual([a.heard('officeQuiet'), c.got[1]], [[['officeQuiet', 201, true]], { t: 'life' }], 'said once');
    office.watch(false);
    await sleep(20);
    const before = asked();
    await sleep(120);
    assert.strictEqual(asked(), before, 'no longer watched: asked no more');
    c.say('any line');   // no message, even
    await until(() => quiet().length === 2, 'any line to be a sign of life');
    c.say({ t: 'alive' }, { t: 'x' });
    await until(() => a.heard('officeSaid').length, 'a message');
    assert.deepStrictEqual(quiet(), [true, false], 'and that said once too');
    // watched again as it is, the time goes on: here every 10 ms, a fourth of it
    for (let i = 0; i < 12; i++) { office.watch(true); await sleep(10); }
    assert.ok(asked() > before, 'asked all the same');
    // begun anew while it is quiet, it is said anew
    await until(() => quiet().length === 3, 'quiet again');
    office.watch(false); office.watch(true);
    await until(() => quiet().length === 4, 'quiet, for who has just begun to watch');
    // and a line from it then is a sign of life, for who was told before that it is quiet
    office.watch(false); office.watch(true); c.say({ t: 'alive' });
    await until(() => quiet().length === 5, 'a sign of life');
    assert.deepStrictEqual([quiet(), a.told.map(([k]) => k).filter((k) => !k.endsWith('Quiet'))], [[true, false, true, true, false], ['office', 'officeSaid']]);
    // one that has gone is asked nothing, whether it was watched as it went or is only then
    c.c.destroy();
    await until(() => a.heard('officeGone').length, 'its end');
    const left = running.size;
    office.watch(true); office.watch(false); office.watch(true);
    assert.strictEqual(running.size, left, 'no timer for one that has gone');
  });

  await check('a sign of life, from a window', async ({ open }) => {
    const a = open(101, { times: { life: 100 } }), b = open(102);
    await b.start(); await a.start();
    a.offices()[0].watch(true);
    await sleep(450);
    assert.deepStrictEqual([a.heard('officeQuiet'), a.heard('officeSaid'), b.heard('guestSaid')], [[], [], []], 'answered, and nobody is told of it');
  });

  await check('a reader that stops', async ({ open, plain }) => {
    const a = open(101, { stalledBytes: 1e6, times: { stalled: 500 } });
    await a.start();
    const stuck = await plain(101, hello(501)), slow = await plain(101, hello(502)), less = await plain(101, hello(503)), stops = await plain(101, hello(504));
    await until(() => a.guests().length === 4, 'their hellos');
    const [toStuck, toSlow, toLess, toStops] = [501, 502, 503, 504].map(a.guest), text = 'x'.repeat(100000), t0 = Date.now();
    const send = (end, n) => { for (let i = 0; i < n; i++) assert.strictEqual(end.send({ t: 'x', text }), true); };
    for (const p of [stuck, slow, less, stops]) { p.c.pause(); p.c.removeAllListeners('data'); }
    send(toStuck, 20); send(toSlow, 80); send(toStops, 40);
    toLess.send({ t: 'x', text: 'x'.repeat(1e6 - '{"t":"x","text":""}\n'.length) });   // the size itself, and no more
    assert.ok(Date.now() - t0 < 1000, `15 MB sent at once, not in ${Date.now() - t0} ms`);
    /** Reads up to `most` bytes, some 64 KB every 10 ms. */
    const read = async (p, most) => { for (let n = 0; n < most && !p.closed; await sleep(10)) { const d = p.c.read(); if (d) n += d.length; else p.c.read(0); } };
    // one reads on, slowly: more than a million bytes wait for it well past the time, and it is kept
    const reading = read(slow, 80 * text.length), halfway = read(stops, 5 * text.length);
    // what is sent meanwhile doesn't put off the end of one that has stopped
    while (a.guest(501)) { assert.ok(Date.now() - t0 < 8000, 'the stuck one is kept'); toStuck.send({ t: 'more' }); await sleep(20); }
    assert.ok(Date.now() - t0 >= 498, 'let go when its time was up');
    assert.deepStrictEqual([toStuck.send({ t: 'x' }), a.heard('guestGone')[0]], [false, ['guestGone', 501]]);
    // one that has read some and then stops is let go too, with nothing more sent to it
    await halfway;
    await until(() => !a.guest(504), 'the one that stopped halfway');
    await reading;
    assert.deepStrictEqual([a.guests().map((g) => g.pid), a.heard('guestGone').length], [[502, 503], 2], 'one that reads on is kept, and one with less waiting');
    assert.ok(Date.now() - t0 > 800, `the slow one took ${Date.now() - t0} ms, too few to say anything`);
    assert.deepStrictEqual(a.logs.map((l) => /^other windows: window (\d+): .*0\.5 s/.exec(l)[1]), ['501', '504']);
    slow.c.on('data', () => {}); slow.c.resume();
    assert.strictEqual(toSlow.send({ t: 'x' }), true);
    assert.strictEqual(toLess.send({ t: 'x' }), true);   // more than the size now: its time runs as the link is closed
  });

  await check('a reader that stops, at the note\'s size', async ({ open, plain }) => {
    const a = open(101, { times: { stalled: 100 } });
    await a.start();
    const p = await plain(101, hello(501)), q = await plain(101, hello(502));
    await until(() => a.guests().length === 2, 'their hellos');
    p.c.pause(); q.c.pause();
    const text = 'x'.repeat(30 * 1024 * 1024);
    for (let i = 0; i < 2; i++) a.guest(501).send({ t: 'x', text });   // 60 MB
    for (let i = 0; i < 3; i++) a.guest(502).send({ t: 'x', text });   // 90
    await until(() => a.guests().length === 1, 'the one with more than 64 MB waiting');
    await sleep(150);
    assert.deepStrictEqual(a.guests().map((g) => g.pid), [501]);
  });

  await check('a window that goes', async ({ open, sockOf }) => {
    const a = open(101), b = open(102);
    await a.start(); await b.start();
    await until(joined(a, b), 'both');
    const [office] = a.offices(), [guest] = a.guests(), ends = (pid, dead) => [['guestGone', pid], ['officeGone', pid, { dead }]];
    let inside = null;
    a.hear.officeGone = () => { inside = [a.offices(), office.send({ t: 'x' })]; };
    a.told.length = b.told.length = 0;
    b.close();
    assert.deepStrictEqual([fs.existsSync(sockOf(102)), b.offices(), b.guests(), b.told.sort()], [false, [], [], ends(101, false)], 'its own are told as gone as it closes');
    b.close();
    await until(() => a.told.length === 2, 'the other to be told');
    assert.deepStrictEqual([a.told.sort(), a.offices(), a.guests(), office.send({ t: 'x' }), guest.send({ t: 'x' })], [ends(102, false), [], [], false, false]);
    assert.deepStrictEqual(inside, [[], false], 'gone by the time it is told');
    // back again, it is found at once: by the folder's watch, as there is no other try here and no poll
    assert.strictEqual(await b.start(), '');
    await until(joined(a, b), 'both again');
    assert.notStrictEqual(a.offices()[0], office);
    assert.strictEqual(a.offices()[0].send({ t: 'again' }), true);
    await until(() => b.heard('guestSaid').length, 'a message over the new connection');
    assert.deepStrictEqual([a.logs, b.logs], [[], []]);
  });

  await check('a window that goes, and is forgotten', async ({ open, plain }) => {
    // the ends of a window's day would add up otherwise
    let end = null;
    const a = open(101, { hear: { guest: (g) => { end = new WeakRef(g); } } });
    await a.start();
    const p = await plain(101, hello(501));
    await until(() => end, 'its hello');
    p.c.destroy();
    await until(() => a.heard('guestGone').length, 'its end');
    v8.setFlagsFromString('--expose-gc');
    const gc = vm.runInNewContext('gc');
    await until(() => { gc(); return !end.deref(); }, 'nothing to be left of it');
  });

  await check('a window whose process has gone', async ({ living, open, serve }) => {
    // the connection ends a moment before the process does, so its death is mostly seen only then: said once more
    const a = open(101, { times: { retry: [0, 30, 30, 30, 30, 30, 30, 30, 30, 30] } }), b = open(102), c = open(103);
    await a.start(); await b.start(); await c.start();
    await until(joined(a, b, c), 'all three');
    living.delete(102);
    b.close();
    await until(() => a.heard('officeGone').length, 'one whose process had gone already');
    c.close();
    await until(() => a.heard('officeGone').length === 2, 'one whose process is still there');
    await sleep(50);
    living.delete(103);
    await until(() => a.heard('officeGone').length === 3, 'its process to be found gone');
    await sleep(150);
    // another process under that number, which never says hello and goes too: nothing is told of it or the one before
    const o = await serve(103, { lines: [], each: (p) => p.c.end() });
    await until(() => o.conns.length, 'a connection to it');
    living.delete(103);
    await sleep(100);
    assert.deepStrictEqual(a.heard('officeGone'), [['officeGone', 102, { dead: true }], ['officeGone', 103, { dead: false }], ['officeGone', 103, { dead: true }]]);
    assert.deepStrictEqual(a.logs, [], 'and no try was made where no socket is');
  });

  await check('a window that is killed', async ({ dir, sockOf, open }) => {
    // a process of its own, told nothing that has a value by itself: its number, how to see who is alive, and the times
    const child = spawn(process.execPath, ['-e', `
      const { createWindowLink } = require(${JSON.stringify(require.resolve('../src/windowLink'))});
      const on = new Proxy({}, { get: () => () => {} });
      createWindowLink({ dir: process.argv[1], hello: { version: '1.2.0', window: 'works', how: 'SSH' }, on }).start().then((why) => process.send({ why }));
    `, dir], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    try {
      assert.deepStrictEqual(await new Promise((r) => { child.once('message', r); child.once('exit', r); }), { why: '' });
      const a = open(process.pid, { alive: undefined, times: { retry: TIMES.retry } });
      assert.strictEqual(await a.start(), '');
      assert.deepStrictEqual(a.offices().map(facts), [{ pid: child.pid, version: '1.2.0', number: 1, window: 'works', how: 'SSH', began: 0, same: true }]);
      child.kill('SIGKILL');
      await until(() => a.heard('officeGone').some(([, , { dead }]) => dead), 'its death to be told');
      assert.deepStrictEqual([a.offices(), fs.existsSync(sockOf(child.pid))], [[], true], 'what it left stays there');
    } finally { child.kill('SIGKILL'); }
  });

  await check('connected again by the `retry` times', async ({ open, serve, sockOf, living }) => {
    // the folder's watch says nothing, and there is no poll
    const a = open(101, { watch: bell().watch, times: { retry: [0, 20, 40, 80, 160, 320, 640, 1280] } }), b = open(102);
    await b.start(); await a.start();
    b.close();
    await until(() => a.heard('officeGone').length, 'its end');
    await sleep(40);   // the first tries find nothing
    await b.start();
    await until(() => a.offices().length, 'a later try');
    a.close(); b.close();
    // one that ends each connection, before its hello or right after it, is tried as often as there are times, and then
    // once for each time the folder is looked at
    for (const [pid, lines] of [[201, []], [202, [hello(202)]]]) {
      const o = await serve(pid, { lines, each: (p) => p.c.end() }), ring = bell(), c = open(pid + 100, { watch: ring.watch, times: { retry: [0, 5, 10] } });
      await c.start();
      await until(() => o.conns.length === 4, 'three more tries');
      await sleep(60);
      assert.strictEqual(o.conns.length, 4, `${pid}: no more than that`);
      ring.ring();
      await until(() => o.conns.length === 5, 'one more');
      await sleep(60);
      assert.strictEqual(o.conns.length, 5, `${pid}: one`);
      c.close();   // started again, the link has all the tries again too
      await c.start();
      await until(() => o.conns.length === 9, 'as many as at first');
      c.close(); o.close(); living.delete(pid);
    }
    // two such at once: a try at the one doesn't give the other its tries again, which would go on without end
    const two = [], f = open(105, { watch: bell().watch, times: { retry: [0, 5, 10] } });
    for (const [pid, ms] of [[205, 15], [206, 22]]) two.push(await serve(pid, { each: (p) => once(() => p.c.end(), ms) }));
    await f.start();
    await until(() => two.every((o) => o.conns.length >= 4), 'three more tries at both');
    await sleep(150);
    assert.deepStrictEqual(two.map((o) => o.conns.length), [4, 4], 'no more than that');
    f.close();
    for (const o of two) o.close();
    living.delete(205); living.delete(206);
    // nor does a look at the folder while one is waited for that never says hello
    const rung = bell(), never = await serve(207, { lines: [], each: () => rung.ring() }), g = open(107, { watch: rung.watch, times: { hello: 20, retry: [0] } });
    await g.start();
    await until(() => never.conns.length === 2, 'one more try');
    await sleep(120);
    assert.strictEqual(never.conns.length, 2, 'no more than that');
    g.close(); never.close(); living.delete(207);
    // a connection that has stood until the folder was looked at again: its end has all the tries again
    const o = await serve(203), ring = bell(), d = open(103, { watch: ring.watch, times: { retry: [0] } });
    await d.start();
    for (let i = 1; i <= 3; i++) {
      ring.ring();
      o.conns[o.conns.length - 1].c.destroy();
      await until(() => d.heard('office').length === i + 1 && d.offices().length, `try ${i}`);
    }
    d.close(); o.close(); living.delete(203);
    // a socket nobody is behind any more, though its number is a living process's: said once, not at each try, and once
    // more when there has been a window behind it
    const lasting = async () => { const s = await serve(204, { file: sockOf(204) + '.new' }); fs.renameSync(sockOf(204) + '.new', sockOf(204)); return s; };
    const again = bell(), e = open(104, { watch: again.watch, times: { retry: [0, 5] } });
    const refused = async () => {
      await sleep(60); again.ring(); await sleep(30);
      assert.deepStrictEqual(e.logs.splice(0).map((l) => l.replace(/ \/.*/, '')), ['other windows: window 204: connect ECONNREFUSED']);
    };
    (await lasting()).close();
    await e.start();
    await refused();
    const back = await lasting();
    again.ring();
    await until(() => e.offices().length, 'a window behind it');
    back.conns[0].say('not json');   // and what is wrong with one that is there is said, though the try before had failed
    await until(() => e.logs.length, 'a line that is no message');
    assert.deepStrictEqual(e.logs.splice(0), ['other windows: window 204: left a line of 8 characters: no message']);
    back.close();
    await until(() => !e.offices().length, 'its end');
    await refused();
  });

  await check('found by the poll', async ({ open }) => {
    // the folder's watch says nothing, and there are no other tries
    const a = open(101, { watch: bell().watch, times: { poll: 30 } }), b = open(102);
    await a.start(); await b.start();
    await until(joined(a, b), 'one that comes');
    b.close();
    await until(() => !a.offices().length, 'its end');
    await b.start();
    await until(joined(a, b), 'one that comes back');
  });

  await check('dropped by either side', async ({ open, plain }) => {
    const retry = [0, 20, 40], a = open(101, { times: { retry } }), b = open(102, { times: { retry } });
    await a.start(); await b.start();
    await until(joined(a, b), 'both');
    for (const [end, w, other] of [[a.offices()[0], a, b], [a.guests()[0], b, a]]) {   // a's connection to b, then b's to a
      a.told.length = b.told.length = 0;
      end.drop(); end.drop();
      await until(() => w.heard('office').length && other.heard('guest').length, 'the next connection');
      assert.deepStrictEqual([w.told, other.told], [[['officeGone', other.pid, { dead: false }], ['office', other.pid]], [['guestGone', w.pid], ['guest', w.pid]]]);
      assert.ok(joined(a, b)());
    }
    // dropped by what the first of three lines brought: the other two aren't taken
    a.hear.guestSaid = (g) => g.drop();
    const p = await plain(101, hello(501), { t: 'one' }, { t: 'two' }, { t: 'three' });
    await until(() => p.closed, 'its end');
    assert.deepStrictEqual(a.told.filter(([, pid]) => pid === 501), [['guest', 501], ['guestSaid', 501, { t: 'one' }], ['guestGone', 501]]);
  });

  await check('sockets of windows that have gone', async ({ dir, living, sockOf, open, serve }) => {
    const gone = await serve(201), others = [];
    living.delete(201);
    for (const name of ['window-202.sock.old', 'old-window-202.sock', 'window-.sock', 'window-x.sock', 'handles.key']) others.push(await serve(202, { file: path.join(dir, name) }));
    // one left under this window's own number, by an earlier process that had it
    const left = await serve(101, { file: path.join(dir, 'left') });
    fs.renameSync(path.join(dir, 'left'), sockOf(101)); left.close();
    const names = fs.readdirSync(dir).sort(), ring = bell(), a = open(101, { watch: ring.watch }), b = open(102);
    assert.strictEqual(await a.start(), '');
    assert.strictEqual(ring.dir, dir);
    ring.ring();
    await b.start();
    assert.deepStrictEqual(b.offices().map((o) => o.pid), [101], 'the new socket has a window behind it');
    await sleep(30);
    assert.deepStrictEqual([gone, ...others].map((o) => o.conns.length), [0, 0, 0, 0, 0, 0]);
    b.close();
    assert.deepStrictEqual([fs.readdirSync(dir).sort(), ring.closed], [names, 0], 'what others left is left');
    a.close();
    assert.strictEqual(ring.closed, 1);
  });

  await check('an error ends nothing', async ({ open, plain }) => {
    // each callback throws, one of them nothing at all
    const throws = Object.fromEntries(NAMES.map((k) => [k, () => { throw k === 'guestSaid' ? null : new Error(`no ${k}`); }]));
    const a = open(101, { hear: throws, times: { life: 20, retry: [0, 10, 10] } }), b = open(102);
    await b.start(); await a.start();
    await until(joined(a, b), 'both');
    b.guests()[0].send({ t: 'x' }); b.offices()[0].send({ t: 'x' });
    await until(() => a.told.length === 4, 'both messages');
    b.close();
    await until(() => a.told.length === 6, 'both ends');
    await b.start();
    await until(joined(a, b), 'both again');
    const said = ['office', 'guest', 'officeSaid', 'guestSaid', 'officeGone', 'guestGone'];
    for (const k of said) assert.ok(a.logs.some((l) => l.startsWith(`other windows: ${k}: ${k === 'guestSaid' ? 'null' : `Error: no ${k}\n`}`)), k);
    // a socket's: this end closed with something unread
    const p = await plain(101, hello(501));
    await until(() => a.guests().length === 2, 'its hello');
    p.c.pause();
    a.guests()[1].send({ t: 'x', text: 'x'.repeat(300000) });   // more than a paused one reads
    await sleep(20);
    p.c.destroy();
    await until(() => a.guests().length === 1, 'its end');
    assert.match(a.logs.join('\n'), /^other windows: window 501: .*(ECONNRESET|EPIPE)/m);
  });

  await check('an error of the watch, or of the server', async ({ open }) => {
    // no watch to be had, and one that fails later: the poll finds who comes
    const watch = Object.assign(new EventEmitter(), { close() {} }), { createServer } = net;
    let server = null;
    net.createServer = (...x) => { server = createServer(...x); return server; };
    const a = open(101, { watch: () => { throw new Error('no watch to be had'); }, times: { poll: 20 } }), b = open(102, { watch: () => watch, times: { poll: 20 } });
    try { assert.deepStrictEqual([await a.start(), await b.start()], ['', '']); } finally { net.createServer = createServer; }
    watch.emit('error', new Error('the watch is gone'));
    for (let i = 0; i < 2; i++) server.emit('error', new Error('too many files open'));   // as when it can't take a connection
    const c = open(103);
    await c.start();
    await until(joined(a, b, c), 'all three');
    assert.deepStrictEqual(a.logs, ['other windows: the folder\'s watch: no watch to be had']);
    assert.deepStrictEqual(b.logs, ['other windows: the folder\'s watch: the watch is gone', ...Array(2).fill('other windows: this window\'s socket: too many files open')]);
  });

  await check('closed as it starts', async ({ dir, living, sockOf, open, serve }) => {
    const o = await serve(201, { lines: [] }), a = open(101), ring = bell(), b = open(102, { watch: ring.watch });
    a.close();   // before it has begun
    let starting = b.start();
    b.close();   // in the same breath
    assert.deepStrictEqual([await starting, fs.existsSync(sockOf(102)), ring.ring, o.conns.length], ['', false, undefined, 0]);
    starting = a.start();
    await until(() => o.conns.length, 'its first try');
    // while it waits for that one's hello, another that comes is found
    const other = open(108), otherStarting = other.start();
    await until(() => a.offices().length && a.guests().length, 'one that comes meanwhile');
    a.close(); other.close();   // still waiting
    assert.deepStrictEqual([await starting, await otherStarting], ['', '']);
    o.close(); living.delete(201);
    // the tries that were still to come, for two windows, don't come
    const c = open(103, { times: { retry: [30] } }), two = [open(104), open(107)];
    for (const w of [...two, c]) await w.start();
    for (const w of two) w.close();
    await until(() => c.heard('officeGone').length === 2, 'their ends');
    c.close();
    const back = [await serve(104), await serve(107)];
    await sleep(60);
    assert.deepStrictEqual([back.map((s) => s.conns.length), fs.readdirSync(dir).sort()], [[0, 0], ['window-104.sock', 'window-107.sock']]);
    for (const s of back) s.close();
    living.delete(104); living.delete(107);
    // nor one that a look at the folder came before
    const f = await serve(105, { lines: [], each: (p) => p.c.end() }), bells = bell(), g = open(106, { watch: bells.watch, times: { retry: [60, LONG] } });
    await g.start();
    bells.ring();
    await until(() => f.conns.length === 2, 'the one that looked');
    await sleep(20);
    g.close();
    await sleep(80);
    assert.strictEqual(f.conns.length, 2);
    f.close(); living.delete(105);
    // the net.connect of VS Code's extensions can connect a socket a while later, even one that was destroyed meanwhile
    const late = await serve(109), h = open(110), { connect } = net;
    let asked = 0;
    net.connect = (...x) => { const c = new net.Socket(); asked++; once(() => c.connect(...x), 30); return c; };
    try {
      starting = h.start();
      await until(() => asked, 'its first try');
      h.close();
      assert.strictEqual(await starting, '');
      await until(() => late.conns.length && late.conns[0].closed, 'the late connection to go');
    } finally { net.connect = connect; }
    assert.deepStrictEqual(late.conns.map((p) => p.got), [[]], 'and it says nothing');
  });

  assert.strictEqual(holding.size, 0, 'a timer would keep a process from ending');
  process.exitCode = 0;
  console.log('WINDOW LINK OK');
})().catch((e) => { console.error(`WINDOW LINK FAILED${e.check ? `, ${e.check}` : ''}:`, e.stack || e); process.exit(1); });
