'use strict';
// The item-chat record, the per-item claim and the open-tabs list (src/itemChats.js), in a throwaway folder.
// a run that stops before it prints 'ITEMCHATS OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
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
  const r = { session: 's1', dir: '/w/x', title: 'PROJ-1', at: 5 };
  assert.strictEqual(rec.get('jira:PROJ-1'), null);
  await rec.put('jira:PROJ-1', r);
  await rec.put('jira:PROJ-2', { session: 's2', dir: '/w/y', title: 't', at: 6 });
  assert.deepStrictEqual(rec.get('jira:PROJ-1'), r);
  await rec.drop('jira:PROJ-1');
  assert.strictEqual(rec.get('jira:PROJ-1'), null);
  assert.strictEqual(rec.get('jira:PROJ-2').session, 's2');
  // a session found not to be the item's chat: the item has none on record, and that session, no other, is known not to be
  // it, for that item, until the item's chat is recorded
  await rec.refuse('jira:PROJ-2', 's2');
  assert.deepStrictEqual([rec.get('jira:PROJ-2'), rec.refused('jira:PROJ-2', 's2'), rec.refused('jira:PROJ-2', 's3'), rec.refused('jira:PROJ-1', 's2')], [null, true, false, false]);
  // the record's place is left empty: a window still on 1.1.60 takes whatever is there for the item's chat. It may record
  // such a session again: still none here, also once another is found not to be it either; any other session is the item's
  assert.strictEqual(store.has(C.RECORD_PREFIX + 'jira:PROJ-2'), false);
  await rec.refuse('jira:PROJ-2', 's3');
  const recorded = (session) => { store.set(C.RECORD_PREFIX + 'jira:PROJ-2', { session }); return rec.get('jira:PROJ-2'); };
  assert.deepStrictEqual(['s2', 's3', 's4'].map(recorded), [null, null, { session: 's4' }]);
  await rec.put('jira:PROJ-2', { session: 's2b', dir: '/w/y', title: 't', at: 7 });
  assert.deepStrictEqual([rec.get('jira:PROJ-2').session, rec.refused('jira:PROJ-2', 's2'), rec.refused('jira:PROJ-2', 's2b')], ['s2b', false, false]);
  // one that is recorded after all (Claude Code has linked it to the PR since) is the item's chat, and nothing else is kept
  await rec.refuse('jira:PROJ-2', 's2b'); await rec.put('jira:PROJ-2', { session: 's2b' });
  assert.deepStrictEqual([rec.get('jira:PROJ-2'), [...store.keys()]], [{ session: 's2b' }, [C.RECORD_PREFIX + 'jira:PROJ-2']]);
  // one key per item: two windows putting different items, each from its own stale copy, both survive
  const shared = new Map();
  const win = () => { const seen = new Map(shared); return { get: (k, def) => (seen.has(k) ? seen.get(k) : def), update: async (k, v) => { seen.set(k, v); shared.set(k, v); } }; };
  const w1 = C.records(win()), w2 = C.records(win());
  await w1.put('jira:A', { session: 'sa' }); await w2.put('jira:B', { session: 'sb' });
  assert.deepStrictEqual([C.records(win()).get('jira:A').session, C.records(win()).get('jira:B').session], ['sa', 'sb']);
  assert.deepStrictEqual([...shared.keys()].sort(), [C.RECORD_PREFIX + 'jira:A', C.RECORD_PREFIX + 'jira:B']);
  // a session continued as a copy (note 230): every record naming it names the copy, the rest of each as it was; other
  // records and other keys are left alone
  {
    const kept = new Map([[C.RECORD_PREFIX + 'jira:A', { session: 'x', dir: '/w', title: 'A', at: 1 }], [C.RECORD_PREFIX + 'github:acme/web#7', { session: 'x', dir: '/w', title: 'PR', at: 2 }],
      [C.RECORD_PREFIX + 'jira:B', { session: 'y', dir: '/w', title: 'B', at: 3 }], ['perch.other', { session: 'x' }]]);
    const m = { get: (k, def) => (kept.has(k) ? kept.get(k) : def), update: async (k, v) => { kept.set(k, v); }, keys: () => [...kept.keys()] };
    assert.deepStrictEqual(await C.records(m).moveSession('x', 'x2'), ['jira:A', 'github:acme/web#7']);
    assert.deepStrictEqual([...kept.entries()].map(([k, v]) => [k, v.session]), [[C.RECORD_PREFIX + 'jira:A', 'x2'], [C.RECORD_PREFIX + 'github:acme/web#7', 'x2'], [C.RECORD_PREFIX + 'jira:B', 'y'], ['perch.other', 'x']]);
    assert.deepStrictEqual(kept.get(C.RECORD_PREFIX + 'jira:A'), { session: 'x2', dir: '/w', title: 'A', at: 1 });
    // one found not to be an item's chat goes on as that, under both sessions, and is not said to be the item's; another
    // one stays as it was
    await C.records(m).refuse('jira:B', 'y'); await C.records(m).refuse('jira:D', 'z');
    assert.deepStrictEqual(await C.records(m).moveSession('y', 'y2'), []);
    assert.deepStrictEqual([C.records(m).get('jira:B'), ...['y', 'y2'].map((s) => C.records(m).refused('jira:B', s)), ...['z', 'y2'].map((s) => C.records(m).refused('jira:D', s))],
      [null, true, true, true, false]);
    // all are changed at once, before the first is written: the turn that starts right after (itemSession) finds each so.
    // An item whose chat has been recorded since has none found not to be it any more
    await C.records(m).refuse('jira:C', 'y2'); await C.records(m).put('jira:D', { session: 'd' });
    const moving = C.records(m).moveSession('y2', 'y3');
    assert.deepStrictEqual(['jira:B', 'jira:C', 'jira:D'].map((k) => C.records(m).refused(k, 'y3')), [true, true, false]);
    await moving;
    // what can't be written is told to whoever asked
    const full = C.records(Object.assign({}, m, { update: async () => { throw new Error('the disk is full'); } }));
    for (const write of [() => full.moveSession('x2', 'x3'), () => full.put('jira:A', { session: 'a' }), () => full.refuse('jira:A', 'a')]) await assert.rejects(write(), /the disk is full/);
    // a memento that can't list its keys moves nothing
    assert.deepStrictEqual(await C.records(memento).moveSession('s2', 's3'), []);
  }

  // ---- the claim
  const claims = path.join(d, 'claims');
  const a = C.claim(claims, 'jira:PROJ-1', { pid: process.pid, window: 'works' });
  assert.ok(a.file && fs.existsSync(a.file));
  assert.deepStrictEqual(C.claim(claims, 'jira:PROJ-1', { pid: process.ppid, window: 'other' }), { held: { pid: process.pid, window: 'works' } });
  assert.ok(C.claim(claims, 'jira:PROJ-2', { pid: process.ppid, window: 'other' }).file, 'another item is free');
  C.release(a.file);
  assert.ok(!fs.existsSync(a.file));
  const b = C.claim(claims, 'jira:PROJ-1', { pid: process.ppid, window: 'other' });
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
  // a claim file nobody can read: being written while under 2 s old (held, by nobody known), taken over after
  const junk = C.claim(claims, 'k-junk', { pid: process.pid, window: 'w' });
  for (const text of ['not json', '']) {
    fs.writeFileSync(junk.file, text);
    assert.deepStrictEqual(C.claim(claims, 'k-junk', { pid: process.ppid, window: 'other' }), { held: { pid: 0, window: '' } }, JSON.stringify(text));
  }
  const ago = (Date.now() - 3000) / 1000; fs.utimesSync(junk.file, ago, ago);
  assert.ok(C.claim(claims, 'k-junk', { pid: process.pid, window: 'w' }).file);
  // taken over, yet there again on the second try (another window's, each time): held, never let through
  const stuck = C.claim(claims, 'k-stuck', { pid: process.pid, window: 'w' });
  fs.unlinkSync(stuck.file); fs.mkdirSync(stuck.file); fs.utimesSync(stuck.file, ago, ago);   // a file that can't be read or removed
  assert.deepStrictEqual(C.claim(claims, 'k-stuck', { pid: process.pid, window: 'w' }), { held: { pid: 0, window: '' } });
  fs.rmdirSync(stuck.file);

  // a claim whose chat has its session id names it: another window's click uses that session, even once the window is gone
  const made = C.claim(claims, 'k-made', { pid: process.ppid, window: 'maker' });
  C.settleClaim(made.file, { key: 'k-made', pid: process.ppid, window: 'maker', session: 'sess-made' });
  assert.deepStrictEqual(C.claim(claims, 'k-made', { pid: process.pid, window: 'w' }), { found: { session: 'sess-made', window: 'maker' } });
  C.settleClaim(made.file, { key: 'k-made', pid: DEAD, window: 'maker', session: 'sess-made' });
  assert.deepStrictEqual(C.claim(claims, 'k-made', { pid: process.pid, window: 'w' }), { found: { session: 'sess-made', window: 'maker' } });
  C.settleClaim('', { key: 'k', pid: 1, window: 'w', session: 's' });   // no claim: nothing written, no throw

  // a claim kept while its chat waits for its first message: written again with the time now, so it never goes stale
  const waits = C.claim(claims, 'k-waits', { pid: process.ppid, window: 'works', now: t0 });
  assert.strictEqual(C.keepClaim(waits.file, { key: 'k-waits', pid: process.ppid, window: 'works', now: t0 + 9 * 60000 }), true);
  assert.deepStrictEqual(C.claim(claims, 'k-waits', { pid: process.pid, window: 'w', now: t0 + 15 * 60000 }), { held: { pid: process.ppid, window: 'works' } }, 'held past 10 minutes from the first');
  // only a claim still the window's own, for its item, with no session named: another's, another item's, one naming its
  // session, and one gone are left as they are
  const theirs = fs.readFileSync(waits.file, 'utf8');
  for (const [o, why] of [[{ key: 'k-waits', pid: DEAD }, 'another window\'s'], [{ key: 'k-other', pid: process.ppid }, 'another item\'s']]) {
    assert.strictEqual(C.keepClaim(waits.file, Object.assign({ window: 'works', now: t0 + 20 * 60000 }, o)), false, why);
    assert.strictEqual(fs.readFileSync(waits.file, 'utf8'), theirs, why);
  }
  C.settleClaim(waits.file, { key: 'k-waits', pid: process.ppid, window: 'works', session: 'sess-w', now: t0 + 9 * 60000 });
  const settledText = fs.readFileSync(waits.file, 'utf8');
  assert.strictEqual(C.keepClaim(waits.file, { key: 'k-waits', pid: process.ppid, window: 'works', now: t0 + 20 * 60000 }), false, 'naming its session');
  assert.strictEqual(fs.readFileSync(waits.file, 'utf8'), settledText);
  C.release(waits.file);
  assert.deepStrictEqual([C.keepClaim(waits.file, { key: 'k-waits', pid: process.ppid, window: 'works' }), fs.existsSync(waits.file)], [false, false], 'gone: not made again');
  assert.strictEqual(C.keepClaim('', { key: 'k', pid: 1, window: 'w' }), false);   // no claim: nothing written, no throw

  // ---- the open-tabs list: what a window says of itself and of its tabs, and which window has a session or a tab
  const open = path.join(d, 'open'), listed = path.join(open, process.ppid + '.json');
  const works = { pid: process.ppid, window: 'works', how: 'desktop', sessions: ['s1', 's1b'], codex: ['c1', 'c1b'], tabs: ['t1', 't2'], sharing: true };
  C.publishOpen(open, { ...works, now: Date.now() - 1000 });
  const { at, ...said } = JSON.parse(fs.readFileSync(listed, 'utf8'));
  assert.deepStrictEqual(said, works); assert.ok(at >= Date.now() - 5000 && at <= Date.now() - 1000);
  const { sessions, codex, ...found } = { ...works, claims: false };
  for (const id of [...sessions, ...codex, ...found.tabs]) {
    assert.deepStrictEqual(C.openElsewhere(open, id, { pid: process.pid }), found, id);
    assert.strictEqual(C.openElsewhere(open, id, { pid: process.ppid }), null, `${id}: not in another window than the one that looks`);
  }
  for (const id of ['s2', '', undefined, 'works', 'desktop']) assert.strictEqual(C.openElsewhere(open, id, { pid: process.pid }), null);
  // whether it shares its chats, and claims its conversations, only it can say. Of an older one is known what that
  // wrote; and what isn't as this version writes it counts for nothing
  for (const [x, now] of [
    [{ ...works, sharing: false }, { ...found, sharing: false }], [{ ...works, claims: true }, { ...found, claims: true }],
    [{ pid: process.ppid, window: 'works', sessions }, { ...found, how: '', tabs: [], sharing: false }],
    [{ ...works, window: 7, how: {}, codex: 'c1', tabs: 't1', sharing: 'yes', claims: 1 }, { ...found, window: '', how: '', tabs: [], sharing: false }],
    [{ ...works, tabs: ['t1', 7, ''] }, { ...found, tabs: ['t1'] }],
  ]) { C.publishOpen(open, x); assert.deepStrictEqual(C.openElsewhere(open, 's1', { pid: process.pid }), now); }
  for (const odd of ['null', '7', '[]', '{}', 'half']) { fs.writeFileSync(listed, odd); assert.strictEqual(C.openElsewhere(open, 's1', { pid: process.pid }), null); }
  // of two windows that have it, the one that claims nothing is found, whichever file is first; of two that claim, none
  for (const [newer, old] of [[process.pid, process.ppid], [process.ppid, process.pid]]) {
    C.publishOpen(open, { ...works, pid: newer, claims: true }); C.publishOpen(open, { pid: old, window: 'api', sessions });
    assert.strictEqual(C.openElsewhere(open, 's1', { pid: 1, older: true })?.pid, old);
    C.publishOpen(open, { ...works, pid: old, claims: true }); assert.strictEqual(C.openElsewhere(open, 's1', { pid: 1, older: true }), null);
    C.unpublish(open, process.pid);
  }
  C.publishOpen(open, works);
  // a window that reads it just as it is written again has the one or the other, whole
  const was = fs.readFileSync(listed, 'utf8'), reader = fs.openSync(listed, 'r');
  C.publishOpen(open, { ...works, sharing: false });
  assert.deepStrictEqual([fs.readFileSync(reader, 'utf8'), fs.readFileSync(listed, 'utf8') === was, fs.readdirSync(open)], [was, false, [path.basename(listed)]]); fs.closeSync(reader);
  C.unpublish(open, process.ppid);
  assert.strictEqual(C.openElsewhere(open, 's1', { pid: process.pid }), null);
  C.unpublish(open, process.ppid);   // already gone: no throw
  // a dead window's file is ignored and removed
  C.publishOpen(open, { pid: DEAD, window: 'gone', sessions: ['s3'] });
  assert.strictEqual(C.openElsewhere(open, 's3', { pid: process.pid }), null);
  assert.ok(!fs.existsSync(path.join(open, DEAD + '.json')));
  assert.strictEqual(C.openElsewhere(path.join(d, 'none'), 's1', { pid: 1 }), null);
  // a live pid's file not rewritten for 4 minutes (the pid may be another process's now) is ignored and removed
  C.publishOpen(open, { pid: process.ppid, window: 'old', sessions: ['s4'], now: Date.now() - 4 * 60000 });
  assert.strictEqual(C.openElsewhere(open, 's4', { pid: process.pid }), null);
  assert.ok(!fs.existsSync(path.join(open, process.ppid + '.json')));
  C.publishOpen(open, { pid: process.ppid, window: 'recent', sessions: ['s4'], now: Date.now() - 2 * 60000 });
  assert.strictEqual(C.openElsewhere(open, 's4', { pid: process.pid }).window, 'recent', 'two minutes old: still there');
  C.unpublish(open, process.ppid);

  // an older version's open-tabs folder, read with `keep`: a dead window's file, or one not rewritten for long, is skipped and left
  const older = path.join(d, 'older-open');
  C.publishOpen(older, { pid: DEAD, window: 'gone', sessions: ['s5'] });
  C.publishOpen(older, { pid: process.ppid, window: 'stale', sessions: ['s6'], now: Date.now() - 4 * 60000 });
  C.publishOpen(older, { pid: process.pid, window: 'older', sessions: ['s7'] });
  const olderBefore = fs.readdirSync(older).sort().map((f) => [f, fs.readFileSync(path.join(older, f), 'utf8')]);
  assert.strictEqual(C.openElsewhere(older, 's5', { pid: 1, keep: true }), null, 'a dead window\'s file does not count');
  assert.strictEqual(C.openElsewhere(older, 's6', { pid: 1, keep: true }), null, 'nor a stale one');
  assert.strictEqual(C.openElsewhere(older, 's7', { pid: 1, keep: true }).window, 'older', 'a live one does');
  assert.deepStrictEqual(fs.readdirSync(older).sort().map((f) => [f, fs.readFileSync(path.join(older, f), 'utf8')]), olderBefore, 'every file is as it was');

  // ---- heldIn: an older version's claims, judged as `claim` does, and never written or removed
  const olderClaims = path.join(d, 'older-claims');
  const oc = C.claim(olderClaims, 'k-live', { pid: process.ppid, window: 'older', now: t0 });
  C.claim(olderClaims, 'k-gone', { pid: DEAD, window: 'gone', now: t0 });
  const settled = C.claim(olderClaims, 'k-settled', { pid: DEAD, window: 'maker', now: t0 });
  C.settleClaim(settled.file, { key: 'k-settled', pid: DEAD, window: 'maker', session: 'sess-old', now: t0 });
  const snapshot = () => fs.readdirSync(olderClaims).sort().map((f) => [f, fs.readFileSync(path.join(olderClaims, f), 'utf8')]);
  const claimsBefore = snapshot();
  assert.deepStrictEqual(C.heldIn(olderClaims, 'k-live', { now: t0 + 60000 }), { held: { pid: process.ppid, window: 'older' } }, 'a live window\'s claim holds');
  assert.strictEqual(C.heldIn(olderClaims, 'k-gone', { now: t0 + 60000 }), null, 'a dead one\'s does not');
  assert.strictEqual(C.heldIn(olderClaims, 'k-live', { now: t0 + 11 * 60000 }), null, 'nor one past 10 minutes');
  assert.strictEqual(C.heldIn(olderClaims, 'k-none', { now: t0 }), null, 'an item with no claim');
  assert.strictEqual(C.heldIn(path.join(d, 'no-such-folder'), 'k-live', {}), null, 'no folder');
  assert.deepStrictEqual(snapshot(), claimsBefore, 'every claim is as it was');
  // a settled claim's session is found, the window gone or not, for as long as the claim is recent
  assert.deepStrictEqual(C.heldIn(olderClaims, 'k-settled', { now: t0 + 60000 }), { found: { session: 'sess-old', window: 'maker' } });
  assert.strictEqual(C.heldIn(olderClaims, 'k-settled', { now: t0 + 11 * 60000 }), null, 'a settled claim past 10 minutes is no more');
  // one being written is held by nobody known; once it has lain 2 s it is nothing
  fs.writeFileSync(oc.file, 'half');
  assert.deepStrictEqual(C.heldIn(olderClaims, 'k-live', {}), { held: { pid: 0, window: '' } });
  const long = (Date.now() - 3000) / 1000; fs.utimesSync(oc.file, long, long);
  assert.strictEqual(C.heldIn(olderClaims, 'k-live', {}), null);
  assert.ok(fs.existsSync(oc.file), 'left, though nothing');
  // heldIn and claim judge one file alike: what heldIn answers, claim answers; where heldIn says none, claim makes its own
  for (const [why, make] of [
    ['live', (dir) => C.claim(dir, 'k-same', { pid: process.ppid, window: 'w', now: t0 })],
    ['dead', (dir) => C.claim(dir, 'k-same', { pid: DEAD, window: 'w', now: t0 })],
    ['settled', (dir) => { const x = C.claim(dir, 'k-same', { pid: DEAD, window: 'w', now: t0 }); C.settleClaim(x.file, { key: 'k-same', pid: DEAD, window: 'w', session: 's', now: t0 }); }],
    ['unreadable', (dir) => { fs.writeFileSync(C.claim(dir, 'k-same', { pid: 1, window: 'w' }).file, 'not json'); }],
  ]) {
    for (const now of [t0 + 60000, t0 + 11 * 60000, Date.now() + 60000]) {
      const dir = path.join(d, 'same-' + why + '-' + now); make(dir);
      const seen = C.heldIn(dir, 'k-same', { now }), got = C.claim(dir, 'k-same', { pid: process.pid, window: 'me', now });
      assert.deepStrictEqual(seen ? got : Object.keys(got), seen || ['file'], why + ' at ' + now);
    }
  }
  assert.deepStrictEqual(C.OLD_RECORD_NAMES, { claims: 'perch-item-claims', openTabs: 'perch-open-tabs', notedMerges: 'perch-noted-merges' });

  // ---- claims that can't be written: go on without
  const plain = path.join(d, 'plain'); fs.writeFileSync(plain, 'x');
  assert.deepStrictEqual(C.claim(path.join(plain, 'sub'), 'k', { pid: process.pid, window: 'w' }), { file: '' });

  fs.rmSync(d, { recursive: true, force: true });
  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('ITEMCHATS OK');
})().catch((e) => { console.error(e); process.exit(1); });
