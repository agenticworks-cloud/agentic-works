'use strict';
// Asking each VS Code window about the values it holds (note 123), over fake windows on sockets in temp folders.
const assert = require('assert');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { socketDir, privateFolder, listSockets, request, lookForHeld } = require('../src/secretWindows');
const { shortTmp } = require('./shortTmp');

assert.strictEqual(socketDir({ env: { AW_SECRET_SOCKET_DIR: '/d' } }), '/d');
assert.strictEqual(socketDir({ env: {}, home: '/h' }), '/h/.local/share/perch/secret-windows');
assert.strictEqual(socketDir({ env: {}, home: '/' + 'h'.repeat(90), uid: 7 }), path.join(os.tmpdir(), 'aw-secret-7'));
assert.strictEqual(socketDir({ env: { AW_SECRET_SOCKET_DIR: '/' + 'd'.repeat(95) }, uid: 7 }), path.join(os.tmpdir(), 'aw-secret-7'));
// the edge: a socket path of 100 characters (the folder's 80, then /window-9999999.sock) stays; one of 101 falls back
assert.strictEqual(socketDir({ env: { AW_SECRET_SOCKET_DIR: '/' + 'd'.repeat(79) }, uid: 7 }), '/' + 'd'.repeat(79));
assert.strictEqual(socketDir({ env: { AW_SECRET_SOCKET_DIR: '/' + 'd'.repeat(80) }, uid: 7 }), path.join(os.tmpdir(), 'aw-secret-7'));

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
  const hits = await lookForHeld(['t0', 't1'], { dir: d4 });
  assert.deepStrictEqual(hits.map((h) => h.handle).sort(), ['aaaaaa', 'bbbbbb']);
  assert.deepStrictEqual(a.got, [{ op: 'any' }, { op: 'look', texts: ['t0', 't1'] }]);
  assert.deepStrictEqual(b.ops(), ['any', 'look']);
  assert.deepStrictEqual(none.ops(), ['any']);
  // the same windows in a folder open to others: not one is sent anything
  fs.chmodSync(d4, 0o755);
  assert.deepStrictEqual(await lookForHeld(['t0', 't1'], { dir: d4 }), []);
  assert.deepStrictEqual([a.ops(), b.ops(), none.ops()], [['any', 'look'], ['any', 'look'], ['any']], 'nothing sent');
  fs.chmodSync(d4, 0o700);

  // at most 100 hits
  const d5 = tmp();
  await fake(d5, 1, (m) => (m.op === 'any' ? { any: true } : { hits: Array.from({ length: 80 }, (_, i) => hit(0, 'h' + i)) }));
  await fake(d5, 2, (m) => (m.op === 'any' ? { any: true } : { hits: Array.from({ length: 80 }, (_, i) => hit(0, 'g' + i)) }));
  assert.strictEqual((await lookForHeld(['o'], { dir: d5 })).length, 100);

  // a window that does not answer within timeoutMs gives no hits and does not hold up the others; a bad hits reply too
  const d6 = tmp();
  await fake(d6, 1, () => undefined);
  await fake(d6, 2, (m) => (m.op === 'any' ? { any: true } : { hits: 'no' }));
  await fake(d6, 3, (m) => (m.op === 'any' ? { any: true } : { hits: [hit(0, 'cccccc')] }));
  const t0 = Date.now();
  assert.deepStrictEqual((await lookForHeld(['o'], { dir: d6, timeoutMs: 100 })).map((h) => h.handle), ['cccccc']);
  assert.ok(Date.now() - t0 < 1000, 'windows are asked at once');

  // no folder, no windows: nothing
  assert.deepStrictEqual(await lookForHeld(['o'], { dir: path.join(d6, 'none') }), []);

  await Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
  for (const d of [d0, dl, d1, d2, d3, d4, d5, d6]) fs.rmSync(d, { recursive: true, force: true });
  console.log('secretWindows tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
