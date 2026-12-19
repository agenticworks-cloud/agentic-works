'use strict';
// Asking each VS Code window about the values it holds (note 123), and asking one to hide an MCP answer (note 126), over
// fake windows on sockets in temp folders.
const assert = require('assert');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { windowsDir, oldSocketDir, socketDir, socketDirs, privateFolder, listSockets, request, lookForHeld, hideInWindows } = require('../src/secretWindows');
const { shortTmp } = require('./shortTmp');

// the home a call that names none would use: a folder of the test's, never this machine's (an older version's windows
// are asked too, when their folder exists)
const homeOfTest = shortTmp('secret-home-');
process.env.HOME = homeOfTest;
assert.strictEqual(socketDir({ env: { AW_SECRET_SOCKET_DIR: '/d' } }), '/d');
assert.strictEqual(socketDir({ env: {}, home: '/h' }), '/h/.local/share/agentic-works/secret-windows');
assert.strictEqual(windowsDir('/h'), '/h/.local/share/agentic-works/secret-windows');
assert.strictEqual(oldSocketDir('/h'), '/h/.local/share/perch/secret-windows');
assert.strictEqual(socketDir({ env: {}, home: '/' + 'h'.repeat(90), uid: 7 }), path.join(os.tmpdir(), 'aw-secret-7'));
assert.strictEqual(socketDir({ env: { AW_SECRET_SOCKET_DIR: '/' + 'd'.repeat(95) }, uid: 7 }), path.join(os.tmpdir(), 'aw-secret-7'));
// the edge: a socket path of 100 characters (the folder's 80, then /window-9999999.sock) stays; one of 101 falls back
assert.strictEqual(socketDir({ env: { AW_SECRET_SOCKET_DIR: '/' + 'd'.repeat(79) }, uid: 7 }), '/' + 'd'.repeat(79));
assert.strictEqual(socketDir({ env: { AW_SECRET_SOCKET_DIR: '/' + 'd'.repeat(80) }, uid: 7 }), path.join(os.tmpdir(), 'aw-secret-7'));
// shortTmp leaves room for the deepest socket these tests make (a home's file/, then the windows' folder), whatever the
// temp folder's length: with one of 12-20 characters, the room it left was too little, and the windows' folder fell
// back to the temp folder under the tests that expect it in the home (2026-12-18). Each temp folder is this run's own,
// a new name of that length under /tmp (mkdtemp's six characters after a prefix), so runs at the same moment don't
// meet in it, and it goes whole when done.
{
  const before = process.env.TMPDIR;
  for (const length of [11, 14, 19, 24, 32]) {   // /tmp/ and a name: under 12, the band 12-20 that failed, and over 20
    const t = fs.mkdtempSync('/tmp/' + 'q'.repeat(length - '/tmp/'.length - 6));   // not path.join: an empty name drops the /
    let home = null;
    try {
      assert.strictEqual(t.length, length);
      process.env.TMPDIR = t;
      home = shortTmp('secret-windows-');
      assert.ok(path.join(windowsDir(path.join(home, 'file')), 'window-9999999.sock').length <= 100, `a temp folder of ${t.length} characters`);
    } finally {
      if (before === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = before;
      if (home) fs.rmSync(home, { recursive: true, force: true });
      fs.rmSync(t, { recursive: true, force: true });
    }
  }
}

const servers = [];
/** A fake window: answers reply(msg) (a string is sent as is, undefined says nothing) and records the ops it got. */
function fake(dir, n, reply) {
  const got = [];
  const server = net.createServer((c) => {
    let buf = '';
    c.on('error', () => {});
    c.on('data', (d) => {
      buf += d;
      const nl = buf.indexOf('\n');
      if (nl < 0) return;
      const msg = JSON.parse(buf.slice(0, nl)); buf = '';
      got.push(msg);
      const r = reply(msg);
      if (r !== undefined) c.end((typeof r === 'string' ? r : JSON.stringify(r)) + '\n');
    });
  });
  servers.push(server);
  const sock = path.join(dir, `window-${n}.sock`);
  return new Promise((res) => server.listen(sock, () => res({ sock, got, ops: () => got.map((m) => m.op) })));
}
const tmp = () => shortTmp('secret-windows-');   // short, as a socket's path must be, whatever TMPDIR is
const hit = (i, h) => ({ index: i, start: 0, end: 3, rule: 'r', handle: h });
// where a call that names no folder would ask (socketDir()): an empty folder of the test's, never the home's windows
const nowhere = tmp();
process.env.AW_SECRET_SOCKET_DIR = nowhere;

(async () => {
  // listSockets: window-<pid>.sock only; a missing folder is empty
  const d0 = tmp();
  for (const n of ['window-12.sock', 'window-3.sock', 'window-x.sock', 'token-1.sock', 'window-4.txt']) fs.writeFileSync(path.join(d0, n), '');
  assert.deepStrictEqual(listSockets(d0), [path.join(d0, 'window-12.sock'), path.join(d0, 'window-3.sock')]);
  assert.deepStrictEqual(listSockets(path.join(d0, 'none')), []);

  // the folder: one only this user can open, or no sockets at all. In the temp folder's fallback another user can make
  // the folder first, and whatever answers there would be sent every output and could answer for the windows
  const two = [path.join(d0, 'window-12.sock'), path.join(d0, 'window-3.sock')];
  assert.deepStrictEqual(listSockets(d0, { uid: process.getuid() + 1 }), [], "another user's folder: no sockets");
  const dl = tmp(), link = path.join(dl, 'w');
  fs.symlinkSync(d0, link);
  assert.deepStrictEqual(listSockets(link), [], 'a link to a good folder: not followed');
  fs.chmodSync(d0, 0o755);
  assert.deepStrictEqual(listSockets(d0), [], 'open to others');
  fs.chmodSync(d0, 0o710);
  assert.deepStrictEqual(listSockets(d0), [], 'open to its group');
  fs.chmodSync(d0, 0o700);
  assert.deepStrictEqual(listSockets(d0), two);
  // the one check, as the server makes it too
  assert.strictEqual(privateFolder(d0), true, "this user's own, 0700");
  assert.strictEqual(privateFolder(d0, { uid: process.getuid() + 1 }), false, "another user's");
  assert.strictEqual(privateFolder(d0, { uid: null }), false, 'no getuid (Windows): none is');
  assert.strictEqual(privateFolder(link), false, 'a link');
  fs.chmodSync(d0, 0o755);
  assert.strictEqual(privateFolder(d0), false, 'open to others');
  fs.chmodSync(d0, 0o700);
  assert.deepStrictEqual([privateFolder(two[0]), privateFolder(path.join(d0, 'none'))], [false, false], 'a file, or nothing');

  // request: one line each way; a long reply is buffered to its newline
  const d1 = tmp();
  const big = 'x'.repeat(3_000_000);
  const w = await fake(d1, 1, (m) => (m.op === 'big' ? { big } : { echo: m }));
  assert.deepStrictEqual(await request(w.sock, { op: 'any' }), { echo: { op: 'any' } });
  assert.strictEqual((await request(w.sock, { op: 'big' })).big.length, big.length);
  // not JSON, silence, and a missing socket: null
  const bad = await fake(d1, 2, () => 'not json');
  assert.strictEqual(await request(bad.sock, { op: 'any' }), null);
  const mute = await fake(d1, 3, () => undefined);
  assert.strictEqual(await request(mute.sock, { op: 'any' }, { timeoutMs: 100 }), null);
  assert.strictEqual(await request(path.join(d1, 'window-99.sock'), { op: 'any' }), null);

  // a dead socket file (nothing listening, or not a socket) is removed
  const d2 = tmp();
  const dead = await fake(d2, 5, () => ({}));
  await new Promise((r) => servers.pop().close(r));
  fs.writeFileSync(dead.sock, '');   // close() removed the file; put a plain file there: ENOTSOCK or ECONNREFUSED
  assert.strictEqual(await request(dead.sock, { op: 'any' }), null);
  assert.ok(!fs.existsSync(dead.sock), 'the dead socket file is removed');

  // lookForHeld: a window holding nothing is not sent the output
  const d3 = tmp();
  const w1 = await fake(d3, 1, () => ({ any: false }));
  assert.deepStrictEqual(await lookForHeld(['out'], { dir: d3 }), []);
  assert.deepStrictEqual(w1.ops(), ['any']);
  // a reply of anything but { any: true } counts as nothing
  const w2 = await fake(d3, 2, () => ({ any: 'yes' }));
  assert.deepStrictEqual(await lookForHeld(['out'], { dir: d3 }), []);
  assert.deepStrictEqual(w2.ops(), ['any']);

  // hits from two windows are joined, each window sent the texts
  const d4 = tmp();
  const a = await fake(d4, 1, (m) => (m.op === 'any' ? { any: true } : { hits: [hit(0, 'aaaaaa')] }));
  const b = await fake(d4, 2, (m) => (m.op === 'any' ? { any: true } : { hits: [hit(1, 'bbbbbb')] }));
  const none = await fake(d4, 3, () => ({ any: false }));
  const hits = await lookForHeld(['t00', 't11'], { dir: d4 });
  assert.deepStrictEqual(hits.map((h) => h.handle).sort(), ['aaaaaa', 'bbbbbb']);
  assert.deepStrictEqual(a.got, [{ op: 'any' }, { op: 'look', texts: ['t00', 't11'] }]);
  assert.deepStrictEqual(b.ops(), ['any', 'look']);
  assert.deepStrictEqual(none.ops(), ['any']);
  // the same windows in a folder open to others: not one is sent anything
  fs.chmodSync(d4, 0o755);
  assert.deepStrictEqual(await lookForHeld(['t00', 't11'], { dir: d4 }), []);
  assert.deepStrictEqual([a.ops(), b.ops(), none.ops()], [['any', 'look'], ['any', 'look'], ['any']], 'nothing sent');
  fs.chmodSync(d4, 0o700);

  // at most 100 hits
  const d5 = tmp();
  const t160 = Array.from({ length: 160 }, (_, i) => String(i).padStart(3, '0'));
  await fake(d5, 1, (m) => (m.op === 'any' ? { any: true } : { hits: Array.from({ length: 80 }, (_, i) => hit(i, 'h' + i)) }));
  await fake(d5, 2, (m) => (m.op === 'any' ? { any: true } : { hits: Array.from({ length: 80 }, (_, i) => hit(80 + i, 'g' + i)) }));
  assert.strictEqual((await lookForHeld(t160, { dir: d5 })).length, 100);

  // one hit per value the hits cover, the first in the windows' order, before the 100: a value repeated 101 times, then
  // another, leaves the other its hit, though a window gives a hit for each place the first stands. A hit that covers
  // no text (it doesn't fit) is left out, as the hide and the check leave it out
  const d7 = tmp();
  const X = 'held-value-x', Y = 'held-value-y', rep = Array(101).fill(X).join(' ') + ' ' + Y;
  const each = Array.from({ length: 100 }, (_, i) => ({ index: 0, start: i * (X.length + 1), end: i * (X.length + 1) + X.length, rule: 'r', handle: 'xxxxxx' }));
  await fake(d7, 1, (m) => (m.op === 'any' ? { any: true } : { hits: each }));
  await fake(d7, 2, (m) => (m.op === 'any' ? { any: true } : { hits: [{ ...each[0], handle: 'x2x2x2' },
    { index: 0, start: rep.length - Y.length, end: rep.length, rule: 'r', handle: 'yyyyyy' }, { index: 1, start: 0, end: 1, rule: 'r', handle: 'zzzzzz' }] }));
  assert.deepStrictEqual((await lookForHeld([rep], { dir: d7 })).map((h) => [rep.slice(h.start, h.end), h.handle]), [[X, 'xxxxxx'], [Y, 'yyyyyy']]);

  // a window that does not answer within timeoutMs gives no hits and does not hold up the others; a bad hits reply too
  const d6 = tmp();
  await fake(d6, 1, () => undefined);
  await fake(d6, 2, (m) => (m.op === 'any' ? { any: true } : { hits: 'no' }));
  await fake(d6, 3, (m) => (m.op === 'any' ? { any: true } : { hits: [hit(0, 'cccccc')] }));
  const t0 = Date.now();
  assert.deepStrictEqual((await lookForHeld(['out'], { dir: d6, timeoutMs: 100 })).map((h) => h.handle), ['cccccc']);
  assert.ok(Date.now() - t0 < 1000, 'windows are asked at once');

  // no folder, no windows: nothing
  assert.deepStrictEqual(await lookForHeld(['o'], { dir: path.join(d6, 'none') }), []);

  // hideInWindows (note 126): an MCP answer's texts sent to the windows' hide request, with their holder and where they
  // came from. The window AW_SECRET_WINDOW names is asked first, when it is listed, then the others listed, one at a
  // time, until a reply is one: an object with as many strings as were sent, and a notice that is null or a string
  const d9 = tmp();
  {
    const asked = [], H = { pid: 4242, start: 's1' };
    const replies = { 'window-1.sock': { refused: 'not-running' }, 'window-2.sock': {}, 'window-3.sock': { texts: ['h'], notice: null } };
    const opts = { env: { AW_SECRET_WINDOW: '2' }, socketDirs: () => ['/d'], listSockets: () => ['/d/window-1.sock', '/d/window-2.sock', '/d/window-3.sock'],
      request: async (sock, msg) => { asked.push([path.basename(sock), msg]); return replies[path.basename(sock)]; } };
    assert.deepStrictEqual(await hideInWindows(['t'], { fields: [null], holder: H, where: { item: 'i' } }, opts), { texts: ['h'], notice: null });
    assert.deepStrictEqual(asked.map((a) => a[0]), ['window-2.sock', 'window-1.sock', 'window-3.sock']);
    assert.deepStrictEqual(asked[0][1], { op: 'hide', texts: ['t'], fields: [null], holder: H, where: { item: 'i' } }, 'no hits given: none sent');
    // the look's hits, given, are sent
    const found = [hit(0, 'aaaaaa')];
    asked.length = 0;
    assert.deepStrictEqual(await hideInWindows(['t'], { fields: [null], holder: H, where: { item: 'i' }, hits: found }, opts), { texts: ['h'], notice: null });
    assert.deepStrictEqual(asked.map((a) => a[1]), Array(3).fill({ op: 'hide', texts: ['t'], fields: [null], holder: H, where: { item: 'i' }, hits: found }));
    // a reply that isn't one is none, and the next window is asked: too many texts (and no notice), a notice that isn't
    // a string, nothing, a rejection, a throw. All of them none: null
    const none = [{ texts: ['a', 'b'] }, { texts: ['a'], notice: 3 }, null, new Error('gone'), new Error('bad state')];
    const socks = none.map((_, i) => `/d/window-${i + 1}.sock`), tried = [];
    const ask = (sock) => {
      const i = socks.indexOf(sock);
      tried.push(i);
      if (i === 3) return Promise.reject(none[i]);
      if (i === 4) throw none[i];
      return Promise.resolve(none[i]);
    };
    assert.strictEqual(await hideInWindows(['t'], { fields: [null], holder: H, where: { item: 'i' } },
      { env: {}, socketDirs: () => ['/d'], listSockets: () => socks, request: ask }), null);
    assert.deepStrictEqual(tried, [0, 1, 2, 3, 4], 'each asked in turn');
    // a request that never settles: null within timeoutMs, given no more than it (raced, so that a hide that never
    // settles fails here rather than hanging)
    const given = [];
    const t0 = Date.now();
    const hung = new Promise((resolve) => setTimeout(resolve, 1000, 'not settled').unref());
    assert.strictEqual(await Promise.race([hideInWindows(['t'], { fields: [null], holder: H, where: { item: 'i' } }, { env: {}, timeoutMs: 50,
      socketDirs: () => ['/d'], listSockets: () => ['/d/window-1.sock', '/d/window-2.sock'],
      request: (sock, msg, o) => { given.push(o.timeoutMs); return new Promise(() => {}); } }), hung]), null);
    assert.ok(Date.now() - t0 < 1000, `null after ${Date.now() - t0} ms`);
    assert.ok(given.length >= 1 && given.every((ms) => ms > 0 && ms <= 50), JSON.stringify(given));
    // no socket listed: null, with nothing asked
    asked.length = 0;
    assert.strictEqual(await hideInWindows(['t'], { fields: [null], holder: H, where: { item: 'i' } }, { ...opts, listSockets: () => [] }), null);
    assert.deepStrictEqual(asked, [], 'nothing asked');
    // by default, this module's own: the sockets in the folder the env names, asked on them
    const w9 = await fake(d9, 1, (m) => ({ texts: m.texts.map((t) => t.toUpperCase()), notice: 'N' }));
    assert.deepStrictEqual(await hideInWindows(['t'], { fields: [null], holder: H, where: { item: 'i' } }, { env: { AW_SECRET_SOCKET_DIR: d9 } }),
      { texts: ['T'], notice: 'N' });
    assert.deepStrictEqual(w9.got, [{ op: 'hide', texts: ['t'], fields: [null], holder: H, where: { item: 'i' } }]);
  }

  // an older version's folder (note 131): listed after the new one, and only while it is a folder
  {
    const home = tmp(), oldDir = oldSocketDir(home), newDir = windowsDir(home);
    assert.deepStrictEqual(socketDirs({ env: {}, home }), [newDir], 'no old folder: not listed');
    fs.mkdirSync(oldDir, { recursive: true, mode: 0o700 });
    assert.deepStrictEqual(socketDirs({ env: {}, home }), [newDir, oldDir], 'the old folder, after the new');
    assert.deepStrictEqual(socketDirs({ env: { AW_SECRET_SOCKET_DIR: oldDir }, home }), [oldDir], 'not listed twice');
    const fb = path.join(os.tmpdir(), 'aw-secret-7');
    assert.deepStrictEqual(socketDirs({ env: {}, home: path.join(home, 'h'.repeat(90)), uid: 7 }), [fb], 'the fall-back, with no old folder under that home');
    fs.rmSync(path.join(home, '.local', 'share', 'perch'), { recursive: true, force: true });
    fs.writeFileSync(path.join(home, 'file'), '');
    assert.deepStrictEqual(socketDirs({ env: {}, home: path.join(home, 'file') }), [windowsDir(path.join(home, 'file'))], 'no folder at all');
    fs.rmSync(home, { recursive: true, force: true });
  }

  // an older window's socket in the old folder is asked, after the new folder's; a dead one there is left
  {
    const home = tmp(), newDir = windowsDir(home), oldDir = oldSocketDir(home);
    for (const d of [newDir, oldDir]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
    const H = { pid: 4242, start: 's1' };
    const fresh = await fake(newDir, 5, () => ({}));   // a window of the new version that doesn't answer the hide
    const older = await fake(oldDir, 6, (m) => (m.op === 'hide' ? { texts: ['old'], notice: null } : m.op === 'any' ? { any: true } : { hits: [hit(0, 'oldold')] }));
    assert.deepStrictEqual(await hideInWindows(['t'], { fields: [null], holder: H, where: { item: 'i' } }, { env: { AW_SECRET_WINDOW: '5' }, socketDirs: () => socketDirs({ env: {}, home }) }),
      { texts: ['old'], notice: null });
    assert.deepStrictEqual([fresh.ops(), older.ops()], [['hide'], ['hide']], 'the new folder first, then the old');
    // the window AW_SECRET_WINDOW names is asked first wherever its socket is listed
    fresh.got.length = older.got.length = 0;
    assert.deepStrictEqual(await hideInWindows(['t'], { fields: [null], holder: H, where: { item: 'i' } }, { env: { AW_SECRET_WINDOW: '6' }, socketDirs: () => socketDirs({ env: {}, home }) }),
      { texts: ['old'], notice: null });
    assert.deepStrictEqual([fresh.ops(), older.ops()], [[], ['hide']], 'the named window, in the old folder, first');
    // the look asks both folders
    assert.deepStrictEqual((await lookForHeld(['abc'], { dirs: socketDirs({ env: {}, home }) })).map((h) => h.handle), ['oldold']);
    // a dead socket in the old folder is left; one in the new folder is removed
    fs.writeFileSync(path.join(oldDir, 'window-77.sock'), '');
    fs.writeFileSync(path.join(newDir, 'window-78.sock'), '');
    assert.strictEqual(await hideInWindows(['t'], { fields: [null], holder: H, where: { item: 'i' } }, { env: {}, timeoutMs: 500,
      socketDirs: () => socketDirs({ env: {}, home }), request: (s, m, o) => request(s, m, o).then((r) => (path.basename(s) === 'window-5.sock' || path.basename(s) === 'window-6.sock' ? null : r)) }), null);
    assert.ok(!fs.existsSync(path.join(newDir, 'window-78.sock')), 'a dead socket in the new folder is removed');
    assert.ok(fs.existsSync(path.join(oldDir, 'window-77.sock')), 'a dead socket in the old folder is left');
    assert.strictEqual(await request(path.join(oldDir, 'window-77.sock'), { op: 'any' }, { keepDead: true }), null);
    assert.ok(fs.existsSync(path.join(oldDir, 'window-77.sock')), 'left with keepDead');
    assert.strictEqual(await request(path.join(oldDir, 'window-77.sock'), { op: 'any' }), null);
    assert.ok(!fs.existsSync(path.join(oldDir, 'window-77.sock')), 'removed without it');
    fs.rmSync(home, { recursive: true, force: true });
  }

  await Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
  fs.rmSync(homeOfTest, { recursive: true, force: true });
  for (const d of [nowhere, d0, dl, d1, d2, d3, d4, d5, d6, d7, d9]) fs.rmSync(d, { recursive: true, force: true });
  console.log('secretWindows tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
