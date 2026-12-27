'use strict';
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { createStore } = require('../src/store');
const { ruleKey } = require('../src/rules');

const sha1 = (s) => crypto.createHash('sha1').update(s).digest('hex');
const DAY = 24 * 3600 * 1000;
const T0 = Date.UTC(2026, 11, 1, 12, 0, 0);

const made = [];
function tmp() { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pigeon-store-')); made.push(d); return path.join(d, 'email'); }
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

/** A clock the test moves by hand. */
function clock(start = T0) { const c = { t: start, now: () => c.t }; return c; }
/** A watch that records what is watched and lets the test fire events on the watchers still open. */
function fakeWatch() {
  const w = { opened: [], closed: 0 };
  w.fireOn = (p, name, type = 'change') => { for (const o of [...w.opened]) if (!o.closed && o.path === p) o.cb(type, name); };
  w.fire = (name = 'x.json') => { for (const o of [...w.opened]) if (!o.closed) o.cb('rename', name); };
  w.watch = (p, cb) => { const o = { path: p, cb, closed: false }; w.opened.push(o); return { close() { o.closed = true; w.closed++; } }; };
  return w;
}
const rec = (id, over) => Object.assign({
  id, conversationId: 'conv-' + id, receivedDateTime: '2026-12-01T10:00:00Z',
  from: { name: 'Ana Silva', address: 'ana.silva@example.com' }, subject: 'Acme order ' + id,
  preview: 'Please confirm', webLink: 'https://example.com/m/' + id, state: 'counting',
}, over);
const byId = (store) => Object.fromEntries(store.emails().map((r) => [r.id, r]));
const mode = (p) => fs.statSync(p).mode & 0o777;

test('one file per email, mode 600, in folders of mode 700', () => {
  const dir = tmp(); const c = clock();
  const s = createStore({ dir, now: c.now });
  s.put(rec('a')); s.put(rec('b'));
  s.setCheck({ since: 's', deltaLink: 'd', lastChecked: 1, sentUntil: 2 });
  s.update('conv-a', () => ({ conversationId: 'conv-a', text: 'hi', all: false, answering: 'a', startedAt: 5 }));
  s.account('acct-1');
  assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'emails')).sort(), [sha1('a') + '.json', sha1('b') + '.json'].sort());
  assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'pending')), [sha1('conv-a') + '.json']);
  for (const d of [dir, path.join(dir, 'emails'), path.join(dir, 'pending')]) assert.strictEqual(mode(d), 0o700, d);
  for (const f of ['account.json', 'check.json', 'emails/' + sha1('a') + '.json', 'pending/' + sha1('conv-a') + '.json']) {
    assert.strictEqual(mode(path.join(dir, f)), 0o600, f);
  }
  // No temp file is left behind.
  assert.ok(fs.readdirSync(path.join(dir, 'emails')).every((n) => n.endsWith('.json')));
  assert.strictEqual(s.emails().length, 2);
  s.dispose();
});

test('folders that are already there, but open to others, are made 700 again by the writes into them', () => {
  const dir = tmp(); const c = clock();
  const dirs = [dir, path.join(dir, 'emails'), path.join(dir, 'pending')];
  for (const d of dirs) { fs.mkdirSync(d, { recursive: true }); fs.chmodSync(d, 0o755); }
  const s = createStore({ dir, now: c.now });
  s.put(rec('a'));
  s.update('conv-a', () => ({ conversationId: 'conv-a', text: 'hi', all: false, answering: 'a', startedAt: 5 }));
  s.account('acct-1');
  for (const d of dirs) assert.strictEqual(mode(d), 0o700, d);
  s.dispose();
});

test('watching folders open to others closes them once, and the watchers, which hear each chmod, settle', async () => {
  const dir = tmp(); const c = clock();
  const dirs = [dir, path.join(dir, 'emails'), path.join(dir, 'pending'), path.join(dir, 'rules')];
  for (const d of dirs) { fs.mkdirSync(d, { recursive: true }); fs.chmodSync(d, 0o755); }
  let opened = 0;   // past 50 the watchers hear nothing more: a store that opens them for ever fails here, and stops
  const s = createStore({ dir, now: c.now, watch: (d, cb) => { opened++; return fs.watch(d, (...a) => { if (opened <= 50) cb(...a); }); } });
  const sub = s.onDidChange(() => {});
  await new Promise((r) => setTimeout(r, 400));
  for (const d of dirs) assert.strictEqual(mode(d), 0o700, d);
  // 4, and the three subfolders' again for each of the three chmods heard: 13, with room for an event heard twice
  assert.ok(opened <= 20, `the watchers were opened ${opened} times`);
  sub.dispose(); s.dispose();
});

/** Runs the writer script as its own process, as another window would. */
function writer(dir, mode, id) {
  return new Promise((resolve, reject) => {
    const c = spawn(process.execPath, [path.join(__dirname, 'storeWriter.js'), dir, mode, id], { stdio: 'inherit' });
    c.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`writer ${id} exited ${code}`))));
  });
}

test('two windows writing at once lose nothing', async () => {
  const dir = tmp();
  await Promise.all([writer(dir, 'put', 'a'), writer(dir, 'put', 'b')]);
  const s = createStore({ dir, now: clock().now });
  assert.strictEqual(s.emails().length, 100);
  s.dispose();
});

test('two windows clearing at once lose neither clear', async () => {
  const dir = tmp(); const c = clock();
  const s = createStore({ dir, now: c.now });
  for (const id of ['a', 'b']) for (let i = 0; i < 50; i++) s.put(rec(`${id}-${i}`, { conversationId: `conv-${id}-${i}` }));
  await Promise.all([writer(dir, 'clear', 'a'), writer(dir, 'clear', 'b')]);
  assert.strictEqual(s.emails().length, 100);
  assert.ok(s.emails().every((r) => r.state === 'cleared'));
  s.dispose();
});

test('clear turns only the counting records of that conversation into cleared', () => {
  const dir = tmp(); const c = clock();
  const s = createStore({ dir, now: c.now });
  s.put(rec('a', { conversationId: 'c1' })); s.put(rec('b', { conversationId: 'c1', state: 'answered' }));
  s.put(rec('c', { conversationId: 'c2' }));
  c.t += 1000; s.clear('c1');
  const r = byId(s);
  assert.strictEqual(r.a.state, 'cleared'); assert.strictEqual(r.a.changedAt, T0 + 1000);
  assert.strictEqual(r.b.state, 'answered'); assert.strictEqual(r.b.changedAt, T0);
  assert.strictEqual(r.c.state, 'counting');
  s.dispose();
});

test('a clear holds against a later counting write', () => {
  const dir = tmp(); const c = clock();
  const s = createStore({ dir, now: c.now });
  s.put(rec('a')); s.clear('conv-a');
  c.t += 5000; s.put(rec('a')); // an older check's write
  assert.strictEqual(byId(s).a.state, 'cleared');
  assert.strictEqual(byId(s).a.changedAt, T0);
  // Another window's store sees the same.
  const other = createStore({ dir, now: c.now });
  other.put(rec('a'));
  assert.strictEqual(byId(other).a.state, 'cleared');
  s.dispose(); other.dispose();
});

test('answered stays answered; gone may count again, as an email moved back', () => {
  const dir = tmp(); const c = clock();
  const s = createStore({ dir, now: c.now });
  s.put(rec('a', { state: 'answered' })); c.t += 1000; s.put(rec('a', { state: 'counting' }));
  assert.strictEqual(byId(s).a.state, 'answered');
  s.put(rec('g', { state: 'gone' })); const goneAt = c.t; c.t += 1000;
  s.put(rec('g', { state: 'gone' }));
  assert.strictEqual(byId(s).g.changedAt, goneAt, 'an unchanged state keeps changedAt');
  s.put(rec('g', { state: 'counting' }));
  assert.strictEqual(byId(s).g.state, 'counting');
  assert.strictEqual(byId(s).g.changedAt, c.t);
  s.dispose();
});

test('changedAt is when the state last changed', () => {
  const dir = tmp(); const c = clock();
  const s = createStore({ dir, now: c.now });
  s.put(rec('a')); assert.strictEqual(byId(s).a.changedAt, T0);
  c.t += 1000; s.put(rec('a', { subject: 'Acme order, edited' }));
  assert.strictEqual(byId(s).a.changedAt, T0);
  assert.strictEqual(byId(s).a.subject, 'Acme order, edited');
  c.t += 1000; s.put(rec('a', { state: 'answered' }));
  assert.strictEqual(byId(s).a.changedAt, T0 + 2000);
  s.dispose();
});

test("another window's change is heard", () => {
  const dir = tmp(); const c = clock(); const w = fakeWatch();
  const mock = require('node:test').mock; mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const s = createStore({ dir, now: c.now, watch: w.watch });
    let heard = 0; const sub = s.onDidChange(() => { heard++; });
    assert.ok(w.opened.length >= 1);
    w.fire('a.json'); w.fire('b.json'); w.fire('b.json');
    assert.strictEqual(heard, 0, 'not before the burst ends');
    mock.timers.tick(200);
    assert.strictEqual(heard, 1, 'once per burst');
    w.fire('tmp.123.tmp'); mock.timers.tick(200);
    assert.strictEqual(heard, 1, 'a temp file is no change');
    w.fire('c.json'); mock.timers.tick(200);
    assert.strictEqual(heard, 2);
    sub.dispose(); w.fire('d.json'); mock.timers.tick(200);
    assert.strictEqual(heard, 2);
    s.dispose();
  } finally { mock.timers.reset(); }
});

test('dispose closes every watcher and the pending timer', () => {
  const dir = tmp(); const c = clock(); const w = fakeWatch();
  const mock = require('node:test').mock; mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const s = createStore({ dir, now: c.now, watch: w.watch });
    let heard = 0; s.onDidChange(() => { heard++; });
    const n = w.opened.length;
    w.fire(); s.dispose();
    assert.strictEqual(w.closed, n);
    mock.timers.tick(500);
    assert.strictEqual(heard, 0);
  } finally { mock.timers.reset(); }
});

test('a different account wipes everything first', () => {
  const dir = tmp(); const c = clock();
  const s = createStore({ dir, now: c.now });
  assert.strictEqual(s.account('one'), 'new');
  assert.strictEqual(s.account('one'), 'same');
  s.put(rec('a')); s.setCheck({ since: 's', deltaLink: 'd', lastChecked: 1, sentUntil: 2 });
  s.update('conv-a', () => ({ conversationId: 'conv-a', text: 't', all: true, answering: 'a', startedAt: 1 }));
  assert.strictEqual(s.account('two'), 'another');
  assert.deepStrictEqual(s.emails(), []);
  assert.strictEqual(s.check(), null);
  assert.strictEqual(s.pending('conv-a'), null);
  assert.strictEqual(s.account('two'), 'same');
  s.wipe();
  assert.strictEqual(fs.existsSync(path.join(dir, 'account.json')), false);
  assert.strictEqual(s.account('two'), 'new');
  s.dispose();
});

test('answered and gone records over 30 days old are dropped; cleared ones are kept', () => {
  const dir = tmp(); const c = clock();
  const s = createStore({ dir, now: c.now });
  s.put(rec('ans', { state: 'answered' })); s.put(rec('gone', { state: 'gone' }));
  s.put(rec('clr')); s.clear('conv-clr'); s.put(rec('cnt'));
  c.t += 29 * DAY; s.put(rec('fresh', { state: 'answered' }));
  c.t += 2 * DAY; // 31 days since the first four, 2 since fresh
  s.prune();
  assert.deepStrictEqual(Object.keys(byId(s)).sort(), ['clr', 'cnt', 'fresh']);
  assert.strictEqual(fs.readdirSync(path.join(dir, 'emails')).length, 3);
  s.dispose();
});

// ---- a reply's record: one per thread, changed only under its lock (note 320)

const lockOf = (dir, id) => path.join(dir, 'pending', sha1(id) + '.lock');
const pendingFiles = (dir) => fs.readdirSync(path.join(dir, 'pending')).sort();

test("update makes a reply's record, changes it and removes it, and leaves no lock behind", () => {
  const dir = tmp(); const c = clock();
  const s = createStore({ dir, now: c.now });
  const p = { conversationId: 'conv-a', text: 'On it', all: false, answering: 'a', pendingId: 'p1', attempt: 1, startedAt: 7, triedAt: 7 };
  const seen = [];
  assert.deepStrictEqual(s.update('conv-a', (r) => { seen.push(r); return p; }), { ok: true, record: p });
  assert.deepStrictEqual(createStore({ dir, now: c.now }).pending('conv-a'), p, 'another window reads it');
  assert.strictEqual(mode(path.join(dir, 'pending', sha1('conv-a') + '.json')), 0o600);
  assert.deepStrictEqual(pendingFiles(dir), [sha1('conv-a') + '.json'], 'no lock and no temp file left');
  // undefined: as it was
  assert.deepStrictEqual(s.update('conv-a', (r) => { seen.push(r); return undefined; }), { ok: true, record: p });
  s.update('conv-a', (r) => Object.assign({}, r, { attempt: r.attempt + 1 }));
  assert.strictEqual(s.pending('conv-a').attempt, 2);
  // null: removed
  assert.deepStrictEqual(s.update('conv-a', () => null), { ok: true, record: null });
  assert.strictEqual(s.pending('conv-a'), null);
  assert.deepStrictEqual(pendingFiles(dir), []);
  assert.deepStrictEqual(seen, [null, p], 'fn is given the record as it is, or null');
  assert.deepStrictEqual(s.update('never', () => null), { ok: true, record: null }, 'nothing there is fine');
  s.dispose();
});

test('update changes nothing while another window holds the lock; a lock left over 10 s ago is removed', () => {
  const dir = tmp(); const c = clock();
  const s = createStore({ dir, now: c.now });
  s.update('conv-a', () => ({ conversationId: 'conv-a', n: 1 }));
  const lock = lockOf(dir, 'conv-a');
  const madeAt = (ms) => { const t = new Date(ms); fs.utimesSync(lock, t, t); };
  fs.writeFileSync(lock, '');   // another window is changing the record now
  madeAt(c.t - 5000);
  let ran = false;
  assert.deepStrictEqual(s.update('conv-a', () => { ran = true; return null; }), { ok: false });
  assert.strictEqual(ran, false, 'fn is not run');
  assert.strictEqual(s.pending('conv-a').n, 1);
  assert.ok(fs.existsSync(lock), "the other window's lock is left alone");
  madeAt(c.t - 10001);   // that window died holding it
  assert.deepStrictEqual(s.update('conv-a', (r) => ({ conversationId: 'conv-a', n: r.n + 1 })), { ok: true, record: { conversationId: 'conv-a', n: 2 } });
  assert.deepStrictEqual(pendingFiles(dir), [sha1('conv-a') + '.json']);
  s.dispose();
});

test('the lock is let go when fn throws', () => {
  const dir = tmp();
  const s = createStore({ dir, now: clock().now });
  assert.throws(() => s.update('conv-a', () => { throw new Error('boom'); }), /boom/);
  assert.strictEqual(fs.existsSync(lockOf(dir, 'conv-a')), false);
  assert.deepStrictEqual(s.update('conv-a', () => ({ conversationId: 'conv-a' })), { ok: true, record: { conversationId: 'conv-a' } });
  s.dispose();
});

test('two windows each adding one 200 times to one record under its lock make it 400', async () => {
  const dir = tmp();
  await Promise.all([writer(dir, 'count', 'a'), writer(dir, 'count', 'b')]);
  const s = createStore({ dir, now: clock().now });
  assert.strictEqual(s.pending('conv-count').n, 400);
  assert.deepStrictEqual(pendingFiles(dir), [sha1('conv-count') + '.json'], 'no lock and no temp file left');
  s.dispose();
});

test('the check state is kept and read back', () => {
  const dir = tmp(); const s = createStore({ dir, now: clock().now });
  assert.strictEqual(s.check(), null);
  const st = { since: '2026-12-01T00:00:00Z', deltaLink: 'dl', lastChecked: 10, sentUntil: 20 };
  s.setCheck(st);
  assert.deepStrictEqual(s.check(), st);
  s.dispose();
});

test('readers ignore other files and skip one that does not parse', () => {
  const dir = tmp(); const s = createStore({ dir, now: clock().now });
  s.put(rec('a'));
  fs.writeFileSync(path.join(dir, 'emails', 'junk.json'), '{ not json');
  fs.writeFileSync(path.join(dir, 'emails', 'x.tmp'), '{}');
  fs.writeFileSync(path.join(dir, 'check.json'), 'oops');
  assert.deepStrictEqual(s.emails().map((r) => r.id), ['a']);
  assert.strictEqual(s.check(), null);
  s.dispose();
});

test('a store over a folder that does not exist yet reads as empty', () => {
  const s = createStore({ dir: tmp(), now: clock().now });
  assert.deepStrictEqual(s.emails(), []); assert.strictEqual(s.check(), null); assert.strictEqual(s.pending('x'), null);
  s.prune(); s.wipe(); s.dispose();
});

test('watchers on a folder that was wiped are opened again, and still hear', () => {
  const dir = tmp(); const c = clock(); const w = fakeWatch();
  const mock = require('node:test').mock; mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const s = createStore({ dir, now: c.now, watch: w.watch });
    let heard = 0; s.onDidChange(() => { heard++; });
    const emailsDir = path.join(dir, 'emails');
    const before = w.opened.filter((o) => o.path === emailsDir).length;
    w.fireOn(dir, 'emails', 'rename');   // another window removed and made emails/ again
    mock.timers.tick(200);
    assert.strictEqual(heard, 1, 'the wipe itself is a change');
    const mine = w.opened.filter((o) => o.path === emailsDir);
    assert.strictEqual(mine.length, before + 1);
    assert.ok(mine[0].closed && !mine[mine.length - 1].closed);
    w.fireOn(emailsDir, 'a.json', 'rename');
    mock.timers.tick(200);
    assert.strictEqual(heard, 2, 'the new watcher is heard');
    // A subfolder reporting its own removal does the same.
    w.fireOn(path.join(dir, 'pending'), 'pending', 'rename');
    mock.timers.tick(200);
    assert.strictEqual(heard, 3);
    assert.strictEqual(w.opened.filter((o) => o.path === path.join(dir, 'pending') && !o.closed).length, 1);
    s.dispose();
  } finally { mock.timers.reset(); }
});

test('pending/ removed and made again, told by the root, has its watcher opened again', () => {
  const dir = tmp(); const w = fakeWatch();
  const mock = require('node:test').mock; mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const s = createStore({ dir, now: clock().now, watch: w.watch });
    let heard = 0; s.onDidChange(() => { heard++; });
    const pendingDir = path.join(dir, 'pending');
    const before = w.opened.filter((o) => o.path === pendingDir).length;
    w.fireOn(dir, 'pending', 'rename');
    mock.timers.tick(200);
    const mine = w.opened.filter((o) => o.path === pendingDir);
    assert.deepStrictEqual([heard, mine.length, mine.filter((o) => !o.closed).length], [1, before + 1, 1]);
    s.dispose();
  } finally { mock.timers.reset(); }
});

test('with the real fs.watch, a wiped and remade folder is still heard', async () => {
  const dir = tmp(); const s = createStore({ dir, now: clock().now });
  let heard = 0; s.onDidChange(() => { heard++; });
  const waitFor = async (n) => { for (let i = 0; i < 40 && heard < n; i++) await new Promise((r) => setTimeout(r, 50)); };
  s.put(rec('a')); await waitFor(1);
  assert.ok(heard >= 1);
  fs.rmSync(path.join(dir, 'emails'), { recursive: true }); await new Promise((r) => setTimeout(r, 300));
  const base = heard;
  s.put(rec('b')); await waitFor(base + 1);   // makes emails/ again and writes into it
  await new Promise((r) => setTimeout(r, 300));
  const after = heard; s.put(rec('c')); await waitFor(after + 1);
  assert.ok(heard > after, 'a write into the remade folder is heard');
  s.dispose();
});

test('prune re-reads a record before removing it', (t) => {
  const dir = tmp(); const c = clock();
  const s = createStore({ dir, now: c.now });
  s.put(rec('g', { state: 'gone' })); s.put(rec('h', { state: 'gone' }));
  c.t += 31 * DAY;
  const file = path.join(dir, 'emails', sha1('g') + '.json');
  const original = fs.readFileSync; let reads = 0;
  // Another window turns g back to counting after prune has listed it and before prune reads it again.
  t.mock.method(fs, 'readFileSync', (p, ...args) => {
    if (p === file && ++reads === 2) {
      const r = JSON.parse(original(p, 'utf8'));
      fs.writeFileSync(file, JSON.stringify(Object.assign(r, { state: 'counting', changedAt: c.t })));
    }
    return original(p, ...args);
  });
  s.prune();
  t.mock.restoreAll();
  assert.deepStrictEqual(Object.keys(byId(s)), ['g']);
  assert.strictEqual(byId(s).g.state, 'counting');
  s.dispose();
});

test('a settled reply reads as gone after its 10 minutes and is left in place; prune removes it under its lock', () => {
  let t = 1000000;
  const dir = tmp();
  const s = createStore({ dir, now: () => t, watch: () => ({ close() {}, on() {} }) });
  const p = { conversationId: 'conv-a', text: 'hi', all: true, answering: 'a', startedAt: 5, triedAt: 5, pendingId: 'p1', attempt: 1 };
  // written as another window writes it
  const file = (id) => path.join(dir, 'pending', sha1(id) + '.json');
  const write = (id, r) => { fs.mkdirSync(path.join(dir, 'pending'), { recursive: true }); fs.writeFileSync(file(id), JSON.stringify(r)); };
  write('conv-a', Object.assign({ settled: 'sent', settledAt: t }, p));
  t += 10 * 60 * 1000;
  assert.strictEqual(s.pending('conv-a').settled, 'sent', 'still there at 10 minutes');
  t += 1;
  assert.strictEqual(s.pending('conv-a'), null);
  assert.deepStrictEqual(pendingFiles(dir), [sha1('conv-a') + '.json'], 'reading it leaves it');
  // under its lock it reads as gone too
  let seen;
  s.update('conv-a', (r) => { seen = r; return undefined; });
  assert.strictEqual(seen, null);
  // prune removes it, and keeps a reply still out and one settled a minute ago
  write('conv-b', Object.assign({}, p, { conversationId: 'conv-b' }));
  write('conv-c', Object.assign({}, p, { conversationId: 'conv-c', settled: 'refused', settledAt: t - 60000 }));
  s.prune();
  assert.deepStrictEqual(pendingFiles(dir), [sha1('conv-b') + '.json', sha1('conv-c') + '.json'].sort());
});

test("a settled reply's 10 minutes go by the time at Microsoft; when an email's record changed, by this computer's", () => {
  const HOUR = 3600 * 1000, dir = tmp(), c = clock(), site = clock();
  const s = createStore({ dir, now: c.now, siteNow: site.now, watch: fakeWatch().watch });
  s.update('conv-a', () => ({ conversationId: 'conv-a', settled: 'sent', settledAt: site.t }));
  for (const off of [3 * HOUR, -3 * HOUR]) {
    c.t = site.t + off;
    assert.strictEqual(s.pending('conv-a').settled, 'sent', "this computer's clock set " + off);
  }
  site.t += 10 * 60000 + 1;
  assert.strictEqual(s.pending('conv-a'), null);
  s.prune();
  assert.deepStrictEqual(pendingFiles(dir), []);
  s.put(rec('a'));
  assert.strictEqual(byId(s).a.changedAt, c.t);
  s.dispose();
});

test("a lock's age goes by this computer's clock, as the disk dates it: with the time at Microsoft an hour later, a new one is left alone", () => {
  const dir = tmp(), c = clock(), rename = fs.renameSync;
  const s = createStore({ dir, now: c.now, siteNow: () => c.t + 3600 * 1000 });
  s.update('conv-a', () => ({ conversationId: 'conv-a' }));
  const lock = lockOf(dir, 'conv-a');
  const madeAt = (ms) => { const t = new Date(ms); fs.utimesSync(lock, t, t); };
  /** An update, and which files it moved; `asItGoes`: what another window does just before each move. */
  const update = (asItGoes = () => {}) => {
    const moved = [];
    fs.renameSync = (from, to) => { moved.push(from); asItGoes(); return rename(from, to); };
    try { return { ...s.update('conv-a', () => null), moved }; } finally { fs.renameSync = rename; }
  };
  fs.writeFileSync(lock, '');                     // another window's, made just now
  madeAt(c.t);
  assert.deepStrictEqual(update(), { ok: false, moved: [] });
  madeAt(c.t - 60000);                            // an old one, which another window replaces by its own as this one takes it
  assert.deepStrictEqual(update(() => madeAt(c.t)), { ok: false, moved: [lock] });
  assert.ok(fs.existsSync(lock), 'put back');
  assert.ok(s.pending('conv-a'), 'and the record is as it was');
  s.dispose();
});

test('clear with a time clears only the emails received before it', () => {
  const s = createStore({ dir: tmp(), now: () => 1000, watch: () => ({ close() {}, on() {} }) });
  const rec = (id, at) => ({ id, conversationId: 'conv-a', receivedDateTime: at, from: { name: 'A', address: 'a@example.com' }, subject: 's', preview: 'p', webLink: 'https://example.com/' + id, state: 'counting' });
  s.put(rec('early', '2026-12-05T13:00:00.000Z'));
  s.put(rec('late', '2026-12-05T14:54:00.000Z'));
  s.clear('conv-a', { before: '2026-12-05T14:00:00.000Z' });
  assert.deepStrictEqual(s.emails().map((r) => [r.id, r.state]).sort(), [['early', 'cleared'], ['late', 'counting']]);
  s.clear('conv-a');
  assert.deepStrictEqual(s.emails().map((r) => r.state), ['cleared', 'cleared']);
});

test('rewriteAll rewrites cleared and answered records too', () => {
  const dir = tmp(); const store = createStore({ dir, now: clock().now, watch: () => ({ close() {} }) });
  store.put(rec('a')); store.put(rec('b', { state: 'cleared' })); store.put(rec('c', { state: 'answered' }));
  store.rewriteAll((r) => Object.assign({}, r, { subject: 'X ' + r.id }));
  const got = Object.fromEntries(store.emails().map((r) => [r.id, [r.subject, r.state]]));
  assert.deepStrictEqual(got, { a: ['X a', 'counting'], b: ['X b', 'cleared'], c: ['X c', 'answered'] });
  store.dispose();
});

// ---- the TL;DR in a record (note 630)
const TLDR = { lines: ['Ana asks for the Acme order.'], count: 2, unit: 'email', to: '2026-12-01T10:00:00.000Z', at: '2026-12-01T10:01:00.000Z' };

test('putTldr writes into a counting record, keeping its changedAt; a put without one keeps it', () => {
  const c = clock(), s = createStore({ dir: tmp(), now: c.now, watch: fakeWatch().watch });
  s.account('acct-1'); s.put(rec('a')); c.t += 5000;
  const before = s.emails()[0].changedAt;
  assert.strictEqual(s.putTldr('a', Object.assign({ extra: 1 }, TLDR)), true);
  assert.deepStrictEqual(s.emails()[0].tldr, TLDR);
  assert.strictEqual(s.emails()[0].changedAt, before);
  c.t += 5000; s.put(rec('a'));
  assert.deepStrictEqual(s.emails()[0].tldr, TLDR);
  s.dispose();
});

test('putTldr leaves a cleared, answered or missing record alone and says so', () => {
  const s = createStore({ dir: tmp(), now: clock().now, watch: fakeWatch().watch });
  s.account('acct-1'); s.put(rec('a', { state: 'cleared' })); s.put(rec('b', { state: 'answered' }));
  assert.strictEqual(s.putTldr('a', TLDR), false);
  assert.strictEqual(s.putTldr('b', TLDR), false);
  assert.strictEqual(s.putTldr('nope', TLDR), false);
  assert.ok(s.emails().every((r) => !('tldr' in r)));
  s.dispose();
});

test('wipe removes claims/', () => {
  const dir = tmp(), s = createStore({ dir, now: clock().now, watch: fakeWatch().watch });
  fs.mkdirSync(path.join(dir, 'claims'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'claims', 'x.json'), '{}');
  s.wipe();
  assert.ok(!fs.existsSync(path.join(dir, 'claims')));
  s.dispose();
});

// ---- the verdict and Needs me (note 610)
const V = { asks: false, kind: 'newsletter', for: '2026-12-01T10:00:00Z', at: '2026-12-01T10:01:00Z' };

test('a check\'s put keeps the stored verdict and held', () => {
  const s = createStore({ dir: tmp(), now: clock().now, watch: fakeWatch().watch });
  s.put(rec('a'));
  assert.strictEqual(s.putTldr('a', TLDR, V), true);
  assert.strictEqual(s.hold('a'), true);
  s.put(rec('a', { subject: 'Acme order a again' }));
  const r = s.emails()[0];
  assert.deepStrictEqual(r.verdict, V);
  assert.strictEqual(r.held, '2026-12-01T10:00:00Z');
  assert.ok(r.tldr);
  s.put(rec('a', { verdict: Object.assign({}, V, { asks: true, kind: null }) }));
  assert.strictEqual(s.emails()[0].verdict.asks, true);
  s.dispose();
});

test("a check's put keeps a stored rule and its mark (note 611); a record with its own rule replaces both", () => {
  const s = createStore({ dir: tmp(), now: clock().now, watch: fakeWatch().watch });
  const KEY = 'a'.repeat(40);
  s.put(rec('a', { rule: KEY, unconfirmed: true })); s.put(rec('b', { rule: KEY }));
  s.put(rec('a')); s.put(rec('b'));   // a check that read the rules before Add rule wrote
  const got = () => Object.fromEntries(s.emails().map((r) => [r.id, [r.rule, 'unconfirmed' in r ? r.unconfirmed : 'none']]));
  assert.deepStrictEqual(got(), { a: [KEY, true], b: [KEY, 'none'] });
  s.put(rec('a', { rule: KEY }));   // judged again, its sender confirmed now
  assert.deepStrictEqual(got().a, [KEY, 'none']);
  s.dispose();
});

test("a check's put keeps no rule of another shape (another version's, say), and never a mark alone", () => {
  const s = createStore({ dir: tmp(), now: clock().now, watch: fakeWatch().watch });
  s.put(rec('a', { rule: 7, unconfirmed: true })); s.put(rec('b', { unconfirmed: true }));
  s.put(rec('a')); s.put(rec('b'));
  assert.deepStrictEqual(s.emails().map((r) => [r.id, 'rule' in r, 'unconfirmed' in r]).sort(), [['a', false, false], ['b', false, false]]);
  s.dispose();
});

test('putTldr with a verdict stores both; without, no verdict', () => {
  const s = createStore({ dir: tmp(), now: clock().now, watch: fakeWatch().watch });
  s.put(rec('a')); s.put(rec('b'));
  s.putTldr('a', TLDR, V); s.putTldr('b', TLDR);
  const by = new Map(s.emails().map((r) => [r.id, r]));
  assert.deepStrictEqual(by.get('a').verdict, V);
  assert.deepStrictEqual(by.get('a').tldr, TLDR);
  assert.ok(!('verdict' in by.get('b')));
  s.dispose();
});

test('hold writes only a counting record', () => {
  const s = createStore({ dir: tmp(), now: clock().now, watch: fakeWatch().watch });
  s.put(rec('a')); s.put(rec('b'));
  s.clear('conv-b');
  assert.strictEqual(s.hold('b'), false);
  assert.strictEqual(s.hold('missing'), false);
  assert.strictEqual(s.hold('a'), true);
  const by = new Map(s.emails().map((r) => [r.id, r]));
  assert.strictEqual(by.get('a').held, '2026-12-01T10:00:00Z');
  assert.ok(!('held' in by.get('b')));
  s.dispose();
});

test('clear through clears the email at that time and leaves one a second later', () => {
  const s = createStore({ dir: tmp(), now: clock().now, watch: fakeWatch().watch });
  const c = { conversationId: 'conv' };
  s.put(rec('a', Object.assign({ receivedDateTime: '2026-12-01T10:00:00Z' }, c)));
  s.put(rec('b', Object.assign({ receivedDateTime: '2026-12-01T10:00:01Z' }, c)));
  s.put(rec('z', Object.assign({ receivedDateTime: '2026-12-01T09:00:00Z' }, c)));
  s.clear('conv', { through: '2026-12-01T10:00:00Z' });
  const by = new Map(s.emails().map((r) => [r.id, r.state]));
  assert.deepStrictEqual([by.get('a'), by.get('b'), by.get('z')], ['cleared', 'counting', 'cleared']);
  s.clear('conv', { before: '2026-12-01T10:00:01Z', through: '2026-12-01T10:00:01Z' });
  assert.strictEqual(new Map(s.emails().map((r) => [r.id, r.state])).get('b'), 'counting');
  s.dispose();
});

test('putTldr keeps the verdict\'s by', () => {
  const s = createStore({ dir: tmp(), now: clock().now, watch: fakeWatch().watch });
  s.account('acct-1'); s.put(rec('a')); s.put(rec('b'));
  const v = { asks: false, kind: 'newsletter', for: '2026-12-01T09:00:00.000Z', at: '2026-12-01T10:01:00.000Z' };
  assert.strictEqual(s.putTldr('a', TLDR, Object.assign({ by: 'codex' }, v)), true);
  assert.strictEqual(s.putTldr('b', TLDR, v), true);
  const byId = new Map(s.emails().map((r) => [r.id, r.verdict]));
  assert.deepStrictEqual([byId.get('a').by, 'by' in byId.get('b')], ['codex', false]);
  s.dispose();
});

// ---- his rules (note 611): one file each in rules/, for the account
const RULE = { address: 'notifications@acmecharge.example', subject: 'Rate change at your station', start: '2026-12-01T10:00:00.000Z' };
const other = (n) => Object.assign({}, RULE, { subject: 'Rate change at station ' + n });
const rulesDir = (dir) => path.join(dir, 'rules');
const ruleName = (account, r) => `${sha1(account)}-${ruleKey(r.address, r.subject)}.json`;
function ruleStore(dir = tmp(), c = clock()) {
  const s = createStore({ dir, now: c.now, watch: fakeWatch().watch });
  s.account('acct-1');
  return s;
}

test('a rule is one file in rules/, named by its account and its address and subject, mode 600; the same rule twice is one file, written afresh', () => {
  const dir = tmp(); const c = clock();
  const s = ruleStore(dir, c);
  const key = ruleKey(RULE.address, RULE.subject);
  assert.strictEqual(s.addRule(RULE), key);
  c.t += 1000;
  const again = Object.assign({}, RULE, { address: 'Notifications@AcmeCharge.example', start: '2026-12-02T10:00:00.000Z' });
  assert.strictEqual(s.addRule(again), key);
  assert.deepStrictEqual(fs.readdirSync(rulesDir(dir)), [ruleName('acct-1', RULE)]);
  assert.strictEqual(mode(rulesDir(dir)), 0o700);
  assert.strictEqual(mode(path.join(rulesDir(dir), ruleName('acct-1', RULE))), 0o600);
  assert.deepStrictEqual(s.rules(), { list: [Object.assign({ key }, again, { made: T0 + 1000 })], unreadable: 0 });
  s.dispose();
});

test("rules() lists the current account's rules, oldest first; another account sees none, and they are back with it", () => {
  const dir = tmp(); const c = clock();
  const s = ruleStore(dir, c);
  // made in the reverse of their files' order, so the order can only be by `made`
  const three = [1, 2, 3].map(other).sort((a, b) => (ruleKey(a.address, a.subject) < ruleKey(b.address, b.subject) ? 1 : -1));
  for (const r of three) { s.addRule(r); c.t += 1000; }
  const subjects = () => s.rules().list.map((r) => r.subject);
  assert.deepStrictEqual(subjects(), three.map((r) => r.subject));
  s.account('acct-2');
  assert.deepStrictEqual(s.rules(), { list: [], unreadable: 0 });
  s.account('acct-1');
  assert.deepStrictEqual(subjects(), three.map((r) => r.subject));
  s.dispose();
});

test('with no account there are no rules, and none is added or removed', () => {
  const dir = tmp(); const s = ruleStore(dir);
  const key = s.addRule(RULE);
  fs.rmSync(path.join(dir, 'account.json'));
  assert.deepStrictEqual(s.rules(), { list: [], unreadable: 0 });
  assert.strictEqual(s.addRule(other(1)), null);
  assert.strictEqual(s.removeRule(key), false);
  assert.deepStrictEqual(fs.readdirSync(rulesDir(dir)), [ruleName('acct-1', RULE)]);
  s.dispose();
});

test("with no account the rules folder isn't read: one that can't be read counts no rule", () => {
  const dir = tmp(); const s = ruleStore(dir);
  fs.rmSync(path.join(dir, 'account.json'));
  fs.rmSync(rulesDir(dir), { recursive: true, force: true });
  fs.writeFileSync(rulesDir(dir), 'a file where the folder goes');
  assert.deepStrictEqual(s.rules(), { list: [], unreadable: 0 });
  s.dispose();
});

test('wipe (Sign Out) leaves the rules', () => {
  const s = ruleStore();
  s.addRule(RULE);
  s.wipe();
  s.account('acct-1');
  assert.deepStrictEqual(s.rules().list.map((r) => r.subject), [RULE.subject]);
  s.dispose();
});

test("a rule file that can't be read is counted, not listed, and left as it is; adding the rule again rewrites it", () => {
  const dir = tmp(); const s = ruleStore(dir);
  s.addRule(RULE);
  const file = (account, r) => path.join(rulesDir(dir), ruleName(account, r));
  const bad = [
    '{not json', 'null',
    JSON.stringify({ address: RULE.address, subject: RULE.subject }),
    JSON.stringify(Object.assign({}, RULE, { start: 'soon' })),
    JSON.stringify(Object.assign({}, RULE, { address: 7 })),
    JSON.stringify(Object.assign({}, RULE, { subject: undefined })),
    JSON.stringify(Object.assign({}, RULE, { start: 2026 })),   // a time, but not as a rule writes one
  ];
  bad.forEach((text, i) => fs.writeFileSync(file('acct-1', other(i)), text));
  fs.writeFileSync(file('acct-2', other(0)), '{not json');
  const got = s.rules();
  assert.deepStrictEqual(got.list.map((r) => r.subject), [RULE.subject]);
  assert.strictEqual(got.unreadable, bad.length);
  bad.forEach((text, i) => assert.strictEqual(fs.readFileSync(file('acct-1', other(i)), 'utf8'), text));
  s.addRule(other(0));
  assert.strictEqual(s.rules().unreadable, bad.length - 1);
  assert.strictEqual(s.rules().list.length, 2);
  s.dispose();
});

test("removeRule removes the current account's rule; a key that isn't 40 hex characters, or another account's, removes nothing", () => {
  const dir = tmp(); const s = ruleStore(dir);
  const key = s.addRule(RULE); s.addRule(other(1));
  s.account('acct-2');
  assert.strictEqual(s.removeRule(key), false);
  s.account('acct-1');
  // a file a bad key would name
  const odd = path.join(rulesDir(dir), `${sha1('acct-1')}-nope.json`);
  fs.writeFileSync(odd, '{}');
  for (const bad of ['nope', '', key + '0', undefined]) assert.strictEqual(s.removeRule(bad), false, String(bad));
  assert.ok(fs.existsSync(odd));
  assert.strictEqual(s.removeRule(key), true);
  assert.strictEqual(s.removeRule(key), false, 'gone already');
  fs.rmSync(odd);
  assert.deepStrictEqual(s.rules().list.map((r) => r.subject), [other(1).subject]);
  s.dispose();
});

test('a rule file removed while rules() lists the folder is no rule, and not counted as one that can\'t be read', (t) => {
  const dir = tmp(); const s = ruleStore(dir);
  s.addRule(RULE);
  const key = s.addRule(other(1));
  const original = fs.readdirSync;
  // another window removes a rule after this one has listed it and before it reads it
  t.mock.method(fs, 'readdirSync', (p, ...args) => {
    const names = original(p, ...args);
    if (p === rulesDir(dir)) s.removeRule(key);
    return names;
  });
  const got = s.rules();
  t.mock.restoreAll();
  assert.deepStrictEqual([got.list.map((r) => r.subject), got.unreadable], [[RULE.subject], 0]);
  s.dispose();
});

test("a rule's temp file in rules/ (another window's write under way, or one a crash left) is neither listed nor counted as one that can't be read", () => {
  const dir = tmp(); const s = ruleStore(dir);
  s.addRule(RULE);
  const name = ruleName('acct-1', other(1));
  fs.writeFileSync(path.join(rulesDir(dir), `${name}.4242.1.tmp`), JSON.stringify(Object.assign({ made: T0 }, other(1))));
  fs.writeFileSync(path.join(rulesDir(dir), `${name}.4242.2.tmp`), '{"address": "notifi');
  const got = s.rules();
  assert.deepStrictEqual([got.list.map((r) => r.subject), got.unreadable], [[RULE.subject], 0]);
  s.dispose();
});

test("a rules folder that can't be read counts as one rule that can't be read; none there yet is no rule at all", () => {
  const dir = tmp(); const s = ruleStore(dir);
  assert.deepStrictEqual(s.rules(), { list: [], unreadable: 0 }, 'none yet');
  s.addRule(RULE);
  if (process.getuid && process.getuid() !== 0) {   // root reads it all the same
    fs.chmodSync(rulesDir(dir), 0o000);
    try { assert.deepStrictEqual(s.rules(), { list: [], unreadable: 1 }, 'chmod 000'); } finally { fs.chmodSync(rulesDir(dir), 0o700); }
  }
  fs.rmSync(rulesDir(dir), { recursive: true });
  fs.writeFileSync(rulesDir(dir), 'a file where the folder goes');
  assert.deepStrictEqual(s.rules(), { list: [], unreadable: 1 }, 'not a folder');
  s.dispose();
});

test('two stores on one folder adding different rules at once keep both', () => {
  const dir = tmp(); const a = ruleStore(dir); const b = ruleStore(dir);
  a.addRule(other(1)); b.addRule(other(2));
  for (const s of [a, b]) assert.deepStrictEqual(s.rules().list.map((r) => r.subject).sort(), [other(1).subject, other(2).subject]);
  a.dispose(); b.dispose();
});

test('a rule added or removed in another window is heard', () => {
  const dir = tmp(); const w = fakeWatch();
  const mock = require('node:test').mock; mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const s = createStore({ dir, now: clock().now, watch: w.watch });
    let heard = 0; s.onDidChange(() => { heard++; });
    w.fireOn(rulesDir(dir), 'a.json', 'rename'); w.fireOn(rulesDir(dir), 'a.json');
    mock.timers.tick(200);
    assert.strictEqual(heard, 1);
    // rules/ removed and made again: told by the root, or by the folder itself, its watcher is opened again
    for (const [on, times] of [[dir, 2], [rulesDir(dir), 3]]) {
      const before = w.opened.filter((o) => o.path === rulesDir(dir)).length;
      w.fireOn(on, 'rules', 'rename');
      mock.timers.tick(200);
      assert.strictEqual(heard, times);
      const mine = w.opened.filter((o) => o.path === rulesDir(dir));
      assert.strictEqual(mine.length, before + 1);
      assert.strictEqual(mine.filter((o) => !o.closed).length, 1);
    }
    s.dispose();
  } finally { mock.timers.reset(); }
});
