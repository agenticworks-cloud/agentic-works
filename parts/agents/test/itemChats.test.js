'use strict';
// The item-chat record, the per-item claim and the open-tabs list (src/itemChats.js), in a throwaway folder.
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const C = require('../src/itemChats');

const d = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-itemchats-'));
const DEAD = 999999999;

(async () => {
  // ---- the record
  const store = new Map();
  const memento = { get: (k, def) => (store.has(k) ? store.get(k) : def), update: async (k, v) => { if (v === undefined) store.delete(k); else store.set(k, v); } };
  const rec = C.records(memento);
  const r = { session: 's1', dir: '/w/x', title: 'PTOP-1', at: 5 };
  assert.strictEqual(rec.get('jira:PTOP-1'), null);
  await rec.put('jira:PTOP-1', r);
  await rec.put('jira:PTOP-2', { session: 's2', dir: '/w/y', title: 't', at: 6 });
  assert.deepStrictEqual(rec.get('jira:PTOP-1'), r);
  await rec.drop('jira:PTOP-1');
  assert.strictEqual(rec.get('jira:PTOP-1'), null);
  assert.strictEqual(rec.get('jira:PTOP-2').session, 's2');

  // ---- the claim
  const claims = path.join(d, 'claims');
  const a = C.claim(claims, 'jira:PTOP-1', { pid: process.pid, window: 'works' });
  assert.ok(a.file && fs.existsSync(a.file));
  assert.deepStrictEqual(C.claim(claims, 'jira:PTOP-1', { pid: process.ppid, window: 'other' }), { held: { pid: process.pid, window: 'works' } });
  assert.ok(C.claim(claims, 'jira:PTOP-2', { pid: process.ppid, window: 'other' }).file, 'another item is free');
  C.release(a.file);
  assert.ok(!fs.existsSync(a.file));
  const b = C.claim(claims, 'jira:PTOP-1', { pid: process.ppid, window: 'other' });
  assert.ok(b.file);
  C.release(b.file); C.release(b.file); C.release('');   // never throws

  // a dead pid's claim is taken over
  const t0 = 1e12;
  const dead = C.claim(claims, 'k-dead', { pid: DEAD, window: 'gone', now: t0 });
  assert.ok(dead.file);
  assert.ok(C.claim(claims, 'k-dead', { pid: process.pid, window: 'works', now: t0 }).file);
  // a live pid's claim older than 10 minutes is taken over; a younger one is held
  const old = C.claim(claims, 'k-old', { pid: process.ppid, window: 'slow', now: t0 });
  assert.ok(old.file);
  assert.deepStrictEqual(C.claim(claims, 'k-old', { pid: process.pid, window: 'works', now: t0 + 9 * 60000 }), { held: { pid: process.ppid, window: 'slow' } });
  assert.ok(C.claim(claims, 'k-old', { pid: process.pid, window: 'works', now: t0 + 11 * 60000 }).file);
  // a claim file nobody can read is taken over too
  const junk = C.claim(claims, 'k-junk', { pid: process.pid, window: 'w' });
  fs.writeFileSync(junk.file, 'not json');
  assert.ok(C.claim(claims, 'k-junk', { pid: process.pid, window: 'w' }).file);

  // ---- the open-tabs list
  const open = path.join(d, 'open');
  C.publishOpen(open, { pid: process.ppid, window: 'works', sessions: ['s1'] });
  assert.ok(fs.existsSync(path.join(open, process.ppid + '.json')));
  assert.strictEqual(C.openElsewhere(open, 's1', { pid: process.pid }), 'works');
  assert.strictEqual(C.openElsewhere(open, 's1', { pid: process.ppid }), null);
  assert.strictEqual(C.openElsewhere(open, 's2', { pid: process.pid }), null);
  C.unpublish(open, process.ppid);
  assert.strictEqual(C.openElsewhere(open, 's1', { pid: process.pid }), null);
  C.unpublish(open, process.ppid);   // already gone: no throw
  // a dead window's file is ignored and removed
  C.publishOpen(open, { pid: DEAD, window: 'gone', sessions: ['s3'] });
  assert.strictEqual(C.openElsewhere(open, 's3', { pid: process.pid }), null);
  assert.ok(!fs.existsSync(path.join(open, DEAD + '.json')));
  assert.strictEqual(C.openElsewhere(path.join(d, 'none'), 's1', { pid: 1 }), null);

  // ---- claims that can't be written: go on without
  const plain = path.join(d, 'plain'); fs.writeFileSync(plain, 'x');
  assert.deepStrictEqual(C.claim(path.join(plain, 'sub'), 'k', { pid: process.pid, window: 'w' }), { file: '' });

  fs.rmSync(d, { recursive: true, force: true });
  console.log('ITEMCHATS OK');
})().catch((e) => { console.error(e); process.exit(1); });
