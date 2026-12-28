'use strict';
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { takeLocks, touchLocks, holdsLocks, releaseLocks } = require('../src/refreshLock');

const limit = { timeout: 10000 };   // a lock that is waited for without end fails its test
function folders(...names) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'refresh-lock-'));
  return names.map((n) => { const dir = path.join(root, n); fs.mkdirSync(dir); return dir; });
}
const lockOf = (dir) => path.join(dir, 'refresh.lock');
const age = (file) => { const t = new Date(Date.now() - 100_000); fs.utimesSync(file, t, t); };
// Gives up at the nth time it is asked: a wait for a held lock, counted in tries rather than in time.
const after = (n) => { let asked = 0; return () => ++asked >= n; };
// The lock files that `call` was asked about while `run` ran, in order.
async function seen(call, run) {
  const real = fs[call], files = [];
  fs[call] = (p, ...rest) => { if (path.basename(String(p)) === 'refresh.lock') files.push(String(p)); return real(p, ...rest); };
  try { await run(); } finally { fs[call] = real; }
  return files;
}

test('the places are taken in order, and released in the reverse order', limit, async () => {
  const dirs = folders('a', 'b', 'c');
  let held;
  const taken = await seen('openSync', async () => { held = await takeLocks([{ dir: dirs[0], make: true }, { dir: dirs[1], make: false }, { dir: dirs[2], make: true }]); });
  assert.deepStrictEqual(taken, dirs.map(lockOf));
  assert.ok(dirs.every((d) => fs.existsSync(lockOf(d))), 'all three held');
  const released = await seen('unlinkSync', async () => releaseLocks(held));
  assert.deepStrictEqual(released, dirs.map(lockOf).reverse());
  assert.ok(!dirs.some((d) => fs.existsSync(lockOf(d))));
});

test('a folder is made for `make`, and without it a folder that is not there is passed over', limit, async () => {
  const [root] = folders('a');
  const made = path.join(root, 'made', 'deeper'), absent = path.join(root, 'absent');
  const held = await takeLocks([{ dir: absent, make: false }, { dir: made, make: true }]);
  assert.ok(fs.existsSync(lockOf(made))); assert.ok(!fs.existsSync(absent));
  releaseLocks(held);
  assert.ok(!fs.existsSync(lockOf(made)));
});

test('a folder that is not there is no try: giving up is not asked for it', limit, async () => {
  const [dir] = folders('a');
  const held = await takeLocks([{ dir, make: true }, { dir: path.join(dir, 'absent'), make: false }], { giveUp: after(2) });
  assert.ok(held, 'asked once, for the one try');
  releaseLocks(held);
});

test('a place with `make` that throws releases those before it', limit, async () => {
  const dirs = folders('a', 'b', 'c');
  const real = fs.openSync;
  fs.openSync = (p, ...rest) => { if (String(p) === lockOf(dirs[2])) throw Object.assign(new Error('EACCES: open'), { code: 'EACCES' }); return real(p, ...rest); };
  try { await assert.rejects(takeLocks(dirs.map((dir) => ({ dir, make: true }))), { code: 'EACCES' }); } finally { fs.openSync = real; }
  assert.ok(!dirs.some((d) => fs.existsSync(lockOf(d))));
});

test('giving up while another holds a later lock answers null, with nothing held', limit, async () => {
  const dirs = folders('a', 'b', 'c');
  fs.writeFileSync(lockOf(dirs[2]), 'another');
  // Asked before each of the three first tries, then after each wait for the third.
  const held = await takeLocks(dirs.map((dir) => ({ dir, make: true })), { pollMs: 1, giveUp: after(6) });
  assert.strictEqual(held, null);
  assert.ok(!fs.existsSync(lockOf(dirs[0])) && !fs.existsSync(lockOf(dirs[1])));
  assert.strictEqual(fs.readFileSync(lockOf(dirs[2]), 'utf8'), 'another');
});

test('giving up is asked before the first try: nothing is opened', limit, async () => {
  const [dir] = folders('a');
  const opened = await seen('openSync', async () => assert.strictEqual(await takeLocks([{ dir, make: true }], { giveUp: () => true }), null));
  assert.deepStrictEqual(opened, []);
});

test('a held lock 100 s old is taken over, and is not once it has been touched', limit, async () => {
  const dirs = folders('a', 'b');
  const places = dirs.map((dir) => ({ dir, make: true }));
  const first = await takeLocks(places);
  dirs.forEach((d) => age(lockOf(d)));
  touchLocks(first);
  for (const d of dirs) assert.strictEqual(await takeLocks([{ dir: d, make: true }], { pollMs: 1, giveUp: after(5) }), null, 'touched: still held');

  dirs.forEach((d) => age(lockOf(d)));
  const second = await takeLocks(places, { pollMs: 1, giveUp: after(20) });
  assert.ok(second, 'left as it was: taken over');
  const ids = dirs.map((d) => fs.readFileSync(lockOf(d), 'utf8'));
  releaseLocks(first);
  assert.deepStrictEqual(dirs.map((d) => fs.readFileSync(lockOf(d), 'utf8')), ids, 'the former owner removes only what is still its own');
  releaseLocks(second);
  assert.ok(!dirs.some((d) => fs.existsSync(lockOf(d))));
});

test('touching never throws, and goes on to the next lock', limit, async () => {
  const dirs = folders('a', 'b');
  const held = await takeLocks(dirs.map((dir) => ({ dir, make: true })));
  dirs.forEach((d) => age(lockOf(d)));
  const real = fs.futimesSync; let calls = 0;
  fs.futimesSync = (...args) => { if (++calls === 1) throw Object.assign(new Error('EPERM: futimes'), { code: 'EPERM' }); return real(...args); };
  try { touchLocks(held); } finally { fs.futimesSync = real; }
  assert.ok(Date.now() - fs.statSync(lockOf(dirs[1])).mtimeMs < 50_000);
  releaseLocks(held);
});

test('a second release, or a touch after one, leaves alone whatever has the descriptor number by then', limit, async () => {
  const [dir] = folders('a');
  const held = await takeLocks([{ dir, make: true }]);
  const [{ fd }] = held;
  releaseLocks(held);
  const file = path.join(dir, 'other'); fs.writeFileSync(file, ''); age(file);
  const other = fs.openSync(file, 'r+'), before = fs.statSync(file).mtimeMs;
  assert.strictEqual(other, fd, 'another file has the freed number');
  try {
    touchLocks(held);
    assert.strictEqual(fs.statSync(file).mtimeMs, before, 'its time is as it was');
    releaseLocks(held);
    assert.doesNotThrow(() => fs.fstatSync(other), 'it stays open');
  } finally { try { fs.closeSync(other); } catch { /* the failure above says so */ } }
});

// The stale lock changes between being judged and being moved aside. Only that one try is made: what was moved has to
// be back in its place after it. The time is a whole second, so that another file can be given exactly the same one.
async function changedBeforeTheMove(change) {
  const [dir] = folders('a');
  const first = await takeLocks([{ dir, make: true }]);
  const t = new Date((Math.floor(Date.now() / 1000) - 100) * 1000);
  fs.utimesSync(lockOf(dir), t, t);
  const real = fs.renameSync; let changed = false;
  fs.renameSync = (from, to) => { if (!changed && String(from) === lockOf(dir)) { changed = true; change(first, lockOf(dir), t); } return real(from, to); };
  try { assert.strictEqual(await takeLocks([{ dir, make: true }], { pollMs: 1, giveUp: after(2) }), null); } finally { fs.renameSync = real; }
  assert.ok(changed, 'it was judged stale');
  return { first, dir };
}

test('a lock touched just before it is moved aside is put back', limit, async () => {
  let id;
  const { first, dir } = await changedBeforeTheMove((held, lock) => { id = fs.readFileSync(lock, 'utf8'); touchLocks(held); });
  assert.strictEqual(fs.readFileSync(lockOf(dir), 'utf8'), id);
  releaseLocks(first);
});

test('another file of the same time, there just before the move, is put back', limit, async () => {
  const { first, dir } = await changedBeforeTheMove((held, lock, t) => {
    const next = `${lock}.next`, time = fs.statSync(lock).mtimeMs;
    fs.writeFileSync(next, 'another'); fs.utimesSync(next, t, t);
    assert.strictEqual(fs.statSync(next).mtimeMs, time);
    fs.renameSync(next, lock);
  });
  assert.strictEqual(fs.readFileSync(lockOf(dir), 'utf8'), 'another');
  releaseLocks(first);
});

test('a place without `make` is passed over only for what says it cannot be written', limit, async () => {
  const dirs = folders('a', 'b');
  const real = fs.openSync;
  fs.openSync = (p, ...rest) => { if (String(p) === lockOf(dirs[1])) throw Object.assign(new Error('EMFILE: open'), { code: 'EMFILE' }); return real(p, ...rest); };
  try { await assert.rejects(takeLocks([{ dir: dirs[0], make: true }, { dir: dirs[1], make: false }]), { code: 'EMFILE' }); } finally { fs.openSync = real; }
  assert.ok(!fs.existsSync(lockOf(dirs[0])));
});

test('a touch after a takeover leaves the new owner its own time', limit, async () => {
  const [dir] = folders('a');
  const first = await takeLocks([{ dir, make: true }]);
  age(lockOf(dir));
  const second = await takeLocks([{ dir, make: true }], { pollMs: 1, giveUp: after(20) });
  age(lockOf(dir));
  const before = fs.statSync(lockOf(dir)).mtimeMs;
  touchLocks(first);
  assert.strictEqual(fs.statSync(lockOf(dir)).mtimeMs, before);
  releaseLocks(first); releaseLocks(second);
});

test('a lock 60 s old is not taken over, nor one whose time is 60 s ahead', limit, async () => {
  for (const ms of [-60_000, 60_000]) {
    const [dir] = folders('a');
    fs.writeFileSync(lockOf(dir), 'another');
    const t = new Date(Date.now() + ms); fs.utimesSync(lockOf(dir), t, t);
    assert.strictEqual(await takeLocks([{ dir, make: true }], { pollMs: 1, giveUp: after(5) }), null);
    assert.strictEqual(fs.readFileSync(lockOf(dir), 'utf8'), 'another');
  }
});

test('a lock that a crash left is taken over also where the clock has been set back 2 hours since', limit, async () => {
  const [dir] = folders('a');
  fs.writeFileSync(lockOf(dir), 'another');
  const t = new Date(Date.now() + 7_200_000); fs.utimesSync(lockOf(dir), t, t);
  const held = await takeLocks([{ dir, make: true }], { pollMs: 1, giveUp: after(20) });
  assert.ok(held);
  releaseLocks(held);
});

test('whether the locks are all still held, which are new then', limit, async () => {
  const dirs = folders('a', 'b');
  const places = dirs.map((dir) => ({ dir, make: true }));
  const held = await takeLocks(places);
  dirs.forEach((d) => age(lockOf(d)));
  assert.strictEqual(holdsLocks(held), true, 'old ones too, which nobody has taken over');
  for (const d of dirs) assert.strictEqual(await takeLocks([{ dir: d, make: true }], { pollMs: 1, giveUp: after(5) }), null, 'and nobody does now');

  for (const d of dirs) {
    const id = fs.readFileSync(lockOf(d), 'utf8');
    age(lockOf(d));
    const other = await takeLocks([{ dir: d, make: true }], { pollMs: 1, giveUp: after(20) });
    assert.strictEqual(holdsLocks(held), false, 'another has one of them');
    releaseLocks(other);
    assert.strictEqual(holdsLocks(held), false, 'or had it, and has let it go');
    fs.writeFileSync(lockOf(d), id);
    assert.strictEqual(holdsLocks(held), true);
  }
  releaseLocks(held);
});

test('a lock that is taken over just before it is made new is not held', limit, async () => {
  const [dir] = folders('a');
  const held = await takeLocks([{ dir, make: true }]);
  const real = fs.futimesSync;
  fs.futimesSync = (...args) => { fs.unlinkSync(lockOf(dir)); fs.writeFileSync(lockOf(dir), 'another'); return real(...args); };
  try { assert.strictEqual(holdsLocks(held), false); } finally { fs.futimesSync = real; }
  releaseLocks(held);
});

test('a lock whose id cannot be written is closed and removed, and the next taker has it at once', limit, async () => {
  const [dir] = folders('a');
  const realWrite = fs.writeSync, realClose = fs.closeSync; let fd, closed = [];
  fs.writeSync = (to, ...rest) => { if (fs.existsSync(lockOf(dir))) { fd = to; throw Object.assign(new Error('ENOSPC: write'), { code: 'ENOSPC' }); } return realWrite(to, ...rest); };
  fs.closeSync = (which) => { closed.push(which); return realClose(which); };
  try { await assert.rejects(takeLocks([{ dir, make: true }]), { code: 'ENOSPC' }); } finally { fs.writeSync = realWrite; fs.closeSync = realClose; }
  assert.ok(closed.includes(fd), 'closed');
  assert.ok(!fs.existsSync(lockOf(dir)), 'removed');
  const held = await takeLocks([{ dir, make: true }], { giveUp: after(2) });
  assert.ok(held, 'taken at the first try');
  releaseLocks(held);
});
