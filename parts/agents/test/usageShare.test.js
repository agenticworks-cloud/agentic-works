'use strict';
// usageShare: one usage reading per sign-in, kept in a file every window reads (note 230, "One reading for every window").
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const S = require('../src/usageShare');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-usage-share-'));
const LIM = [{ kind: 'session', percent: 10, resetsAt: '2026-12-07T05:00:00Z' }];

try {
  // where: ~/.config/agentic-works/usage, else the environment's; ~/.claude's file and a folder's own
  assert.strictEqual(S.usageDir({ HOME: '/h' }, '/h'), path.join('/h', '.config', 'agentic-works', 'usage'));
  assert.strictEqual(S.usageDir({ AGENTIC_WORKS_USAGE_DIR: '/x' }, '/h'), '/x');
  assert.strictEqual(path.basename(S.fileFor(dir, '')), 'claude.json');
  const a = S.fileFor(dir, '/home/me/.claude-work'), b = S.fileFor(dir, '/home/me/.claude-play');
  assert(/^claude-[0-9a-f]{16}\.json$/.test(path.basename(a)) && a !== b, 'a folder of its own has a file of its own');
  assert.strictEqual(S.fileFor(dir, '/home/me/.claude-work'), a, 'the same folder, the same file');

  // a missing or broken file reads as nothing; a written one reads back, its owner's only
  const f = S.fileFor(dir, '');
  assert.deepStrictEqual(S.read(f), {});
  fs.writeFileSync(f, '{not json'); assert.deepStrictEqual(S.read(f), {}, 'a broken file is nothing, not an error');
  S.write(f, { limits: LIM, fetchedAt: 5 });
  assert.deepStrictEqual(S.read(f), { limits: LIM, fetchedAt: 5 });
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(f).mode & 0o777, 0o600);

  // due: never asked, yes; inside a refusal's wait, never, forced or not; a reading younger than the interval, not unless
  // forced; with no reading yet, again after the fast retry; a timer firing a moment early still counts
  const every = 300000, now = 1e12;
  assert.strictEqual(S.due({}, { now, every }), true);
  assert.strictEqual(S.due({ backoffUntil: now + 1 }, { now, every, force: true }), false);
  assert.strictEqual(S.due({ limits: LIM, askedAt: now - 60000 }, { now, every }), false);
  assert.strictEqual(S.due({ limits: LIM, askedAt: now - 60000 }, { now, every, force: true }), true);
  assert.strictEqual(S.due({ limits: LIM, askedAt: now - every + 1000 }, { now, every }), true, 'a timer a second early still asks');
  assert.strictEqual(S.due({ limits: LIM, askedAt: now - every + 5000 }, { now, every }), false, 'another window asked 5 s before this one\'s turn');
  assert.strictEqual(S.due({ askedAt: now - 10000 }, { now, every }), false, 'no reading yet: the fast retry');
  assert.strictEqual(S.due({ askedAt: now - 15000 }, { now, every }), true);

  // an answer: a reading resets the wait; a refusal doubles it, from a minute up to half an hour, or Retry-After's longer
  let s = S.answered({ backoffMs: 120000, backoffUntil: 1 }, { limits: LIM, error: null }, now);
  assert.deepStrictEqual([s.limits, s.fetchedAt, s.error, s.backoffMs, s.backoffUntil, s.answeredAt], [LIM, now, null, 0, 0, now]);
  s = S.answered(s, { limits: null, error: 'rate-limited', retryAfterMs: 0 }, now);
  assert.deepStrictEqual([s.limits, s.error, s.backoffMs, s.backoffUntil], [LIM, 'rate-limited', 60000, now + 60000], 'the reading is kept');
  s = S.answered(s, { limits: null, error: 'rate-limited' }, now); assert.strictEqual(s.backoffMs, 120000);
  s = S.answered(s, { limits: null, error: 'rate-limited', retryAfterMs: 900000 }, now); assert.strictEqual(s.backoffMs, 900000);
  for (let i = 0; i < 4; i++) s = S.answered(s, { limits: null, error: 'rate-limited' }, now);
  assert.strictEqual(s.backoffMs, 30 * 60000);
  assert.strictEqual(S.answered({}, { limits: null, error: 'rate-limited', retryAfterMs: 2 * 3600000 }, now).backoffMs, 2 * 3600000, 'Retry-After longer than half an hour is honoured');
  assert.strictEqual(S.answered({}, { limits: null, error: 'rate-limited', retryAfterMs: 9 * 24 * 3600000 }, now).backoffMs, 24 * 3600000, 'but no longer than a day');
  s = S.answered(s, { limits: null, error: 'network' }, now);
  assert.deepStrictEqual([s.error, s.backoffMs, s.limits], ['network', 30 * 60000, LIM], 'another failure leaves the wait and the reading');

  // a login refused, kept by when its token runs out: what fails after says nothing of it, so it stays; not once it is
  // let in, signed out, or another is asked with. One with no such time can't be told from the next, and isn't kept
  const no = (error, login) => ({ limits: null, error, login });
  s = S.answered({ limits: LIM }, no('token-expired', 7), now);
  assert.deepStrictEqual([s.error, s.refused, s.limits], ['token-expired', 7, LIM]);
  for (const e of ['network', 'bad-response', 'rate-limited', 'idle']) { s = S.answered(s, no(e, 7), now); assert.deepStrictEqual([s.error, s.refused], [e, 7]); }
  s = S.answered(s, no('keychain', null), now); assert.strictEqual(s.refused, 7, 'a Keychain that can\'t be read: it may be there still');
  assert.strictEqual(S.answered(s, { limits: LIM, error: null, login: 7 }, now).refused, null, 'let in');
  assert.strictEqual(S.answered(s, no('no-credentials', null), now).refused, null, 'signed out');
  assert.strictEqual(S.answered(s, no('network', 8), now).refused, null, 'another login');
  assert.strictEqual(S.answered(s, no('token-expired', 8), now).refused, 8, 'another, refused too');
  assert.deepStrictEqual([S.answered({}, no('token-expired', 0), now).refused, S.answered({}, no('network', 8), now).refused], [null, null]);

  // the claim: one window asks; another is refused while it holds; a release lets the next; a claim left by a window
  // that died is taken over once it is past its time, and the old holder's release does not free the new one's
  const g = S.fileFor(dir, '/home/me/.claude-work');
  const c1 = S.claim(g, { now }); assert(c1, 'free: taken');
  assert.strictEqual(S.claim(g, { now: now + 1000 }), null, 'held: refused');
  c1.release(); const c2 = S.claim(g, { now: now + 2000 }); assert(c2, 'released: taken again');
  const c3 = S.claim(g, { now: Date.now() + S.CLAIM_MS + 1000 }); assert(c3, 'past its time: taken over');
  c2.release(); assert.strictEqual(S.claim(g, { now: Date.now() }), null, 'the dead holder\'s release left the new claim alone');
  c3.release();
  // a folder that cannot be written: asked all the same, alone (no claim to share)
  fs.writeFileSync(path.join(dir, 'a-file'), '');
  const ro = S.claim(path.join(dir, 'a-file', 'usage', 'claude.json'), { now });
  assert(ro && ro.unshared, 'unwritable: the window asks on its own');
  ro.release();
  console.log('usageShare OK');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
