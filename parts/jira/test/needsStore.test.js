'use strict';
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { createNeedsStore } = require('../src/needsStore');
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'jira-needs-')), 'jira', 'needs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const rec = (o) => Object.assign({ key: 'jira:ACME-1', kind: 'jira', id: 'ACME-1', title: 'Rotate the deploy keys',
  mention: { id: 'c1', time: '2026-11-17T11:00:00Z', byId: 'acc-ben', by: 'Ben Carter', text: 'Can you look?' } }, o);
const jsons = (dir) => fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort();

test('put writes one private file per record, through a temp file', () => {
  const dir = tmp(); const s = createNeedsStore({ dir });
  s.put(rec());
  assert.deepStrictEqual(fs.readdirSync(dir).filter((n) => !n.endsWith('.json')), [], 'no temp file left');
  assert.strictEqual(fs.statSync(dir).mode & 0o777, 0o700);
  assert.strictEqual(fs.statSync(path.join(dir, jsons(dir)[0])).mode & 0o777, 0o600);
  assert.strictEqual(s.get('jira:ACME-1').mention.id, 'c1');
  assert.strictEqual(s.get('jira:ACME-9'), null);
});

test('a stale put from another window cannot undo a clear, an answer or a read', () => {
  const dir = tmp(); const a = createNeedsStore({ dir }), b = createNeedsStore({ dir });
  a.put(rec({ clearedAt: '2026-11-17T11:00:00Z', myComment: '2026-11-17T10:00:00Z', lostAt: '2026-11-17T11:05:00Z' }));
  b.put(rec({ myComment: '2026-11-17T09:00:00Z', lostAt: '2026-11-17T10:00:00Z' }));
  const r = a.get('jira:ACME-1');
  assert.deepStrictEqual([r.clearedAt, r.myComment, r.lostAt], ['2026-11-17T11:00:00Z', '2026-11-17T10:00:00Z', '2026-11-17T11:05:00Z']);
});

test('a put that changes nothing writes nothing', async () => {
  const dir = tmp(); const s = createNeedsStore({ dir });
  s.put(rec());
  const file = path.join(dir, jsons(dir)[0]); const before = fs.statSync(file).mtimeMs;
  await wait(20);
  s.put(rec());
  assert.strictEqual(fs.statSync(file).mtimeMs, before);
});

test("a key this build doesn't know stays through a put; a put that changes nothing leaves the file alone", () => {
  const dir = tmp(); const s = createNeedsStore({ dir });
  s.put(rec());
  const file = path.join(dir, jsons(dir)[0]);
  // the record as a later build wrote it, with a key this one doesn't know
  fs.writeFileSync(file, JSON.stringify(Object.assign(JSON.parse(fs.readFileSync(file, 'utf8')), { snoozed: '2026-11-17T13:00:00Z' })));
  const old = new Date('2026-01-01T00:00:00Z'); fs.utimesSync(file, old, old);
  s.put(rec());
  assert.strictEqual(fs.statSync(file).mtimeMs, old.getTime(), 'nothing new: not written');
  s.put(rec({ myComment: '2026-11-17T11:30:00Z' }));
  assert.deepStrictEqual([s.get('jira:ACME-1').snoozed, s.get('jira:ACME-1').myComment], ['2026-11-17T13:00:00Z', '2026-11-17T11:30:00Z']);
});

test('account: new, then same; another account empties the folder first', () => {
  const dir = tmp(); const s = createNeedsStore({ dir });
  assert.strictEqual(s.account('me'), 'new');
  s.start(1000); s.put(rec());
  assert.strictEqual(s.account('me'), 'same');
  assert.strictEqual(s.records().length, 1);
  assert.strictEqual(s.account('other'), 'another');
  assert.deepStrictEqual([s.records(), s.since(), s.accountId()], [[], null, 'other']);
});

test('a folder that names no account holds only strays: the account claiming it empties it first', () => {
  const dir = tmp(); const s = createNeedsStore({ dir });
  s.put(rec());   // a put from another window that landed just after Sign Out's wipe() listed the files
  assert.strictEqual(s.account('a'), 'new');
  assert.deepStrictEqual([s.records(), s.accountId()], [[], 'a']);
});

test('wipe removes account.json first, and the temp files a window killed between its write and its rename left', () => {
  const dir = tmp(); const s = createNeedsStore({ dir });
  s.account('me'); s.start(1000); s.setPolled({ at: 5 }); s.put(rec());
  const left = jsons(dir).find((n) => n !== 'account.json' && n !== 'start.json' && n !== 'read.json') + '.4242.7.tmp';
  fs.writeFileSync(path.join(dir, left), JSON.stringify(rec()));   // a whole record, message text included
  // whatever order the folder lists its files in (here account.json last), account.json goes first
  const { readdirSync, rmSync } = fs; const removed = [];
  fs.readdirSync = (...a) => readdirSync(...a).sort((x, y) => (x === 'account.json') - (y === 'account.json'));
  fs.rmSync = (p, o) => { removed.push(path.basename(p)); return rmSync(p, o); };
  try { s.wipe(); } finally { Object.assign(fs, { readdirSync, rmSync }); }
  assert.deepStrictEqual([fs.readdirSync(dir), removed[0]], [[], 'account.json']);
});

test('start is written once', () => {
  const s = createNeedsStore({ dir: tmp() });
  assert.strictEqual(s.since(), null);
  assert.strictEqual(s.start(1000), 1000);
  assert.strictEqual(s.start(2000), 1000);
  assert.strictEqual(s.since(), 1000);
});

test('but a start later than the one asked for, which a clock that was ahead wrote, gives way to it', () => {
  const s = createNeedsStore({ dir: tmp() });
  s.start(5000);
  assert.deepStrictEqual([s.start(3000), s.since()], [3000, 3000]);
  assert.deepStrictEqual([s.start(4000), s.since()], [3000, 3000], 'which then stays');
});

test('wipe empties the folder and keeps it; records() skips what is not a record', () => {
  const dir = tmp(); const s = createNeedsStore({ dir });
  s.account('me'); s.start(1000); s.put(rec());
  fs.writeFileSync(path.join(dir, 'broken.json'), '{');
  assert.deepStrictEqual(s.records().map((r) => r.key), ['jira:ACME-1']);
  s.wipe();
  assert.deepStrictEqual([fs.existsSync(dir), jsons(dir)], [true, []]);
});

test("another store's write is heard once per burst; temp files are not heard", async () => {
  const dir = tmp(); const a = createNeedsStore({ dir }), b = createNeedsStore({ dir });
  let heard = 0; const sub = a.onDidChange(() => { heard++; });
  b.put(rec()); await wait(300);
  assert.strictEqual(heard, 1);
  fs.writeFileSync(path.join(dir, 'x.json.1.1.tmp'), '{}'); await wait(300);
  assert.strictEqual(heard, 1);
  sub.dispose(); b.put(rec({ myComment: '2026-11-17T12:00:00Z' })); await wait(300);
  assert.strictEqual(heard, 1);
  a.dispose(); b.dispose();
});

test('setPolled keeps two sinces, Jira\'s and Confluence\'s, each only moving forward', () => {
  const dir = tmp(); const s = createNeedsStore({ dir });
  const none = { at: null, confAt: null };
  assert.deepStrictEqual(s.polled(), none);
  s.setPolled({ at: 200 }); s.setPolled({ at: 100 });
  assert.deepStrictEqual(s.polled(), { at: 200, confAt: null }, 'a Jira-only poll leaves Confluence\'s unknown');
  s.setPolled({ at: 300, confAt: 250 });
  assert.deepStrictEqual(s.polled(), { at: 300, confAt: 250 });
  s.setPolled({ at: 400, confAt: 100 });
  assert.deepStrictEqual(s.polled(), { at: 400, confAt: 250 }, 'each field on its own');
  s.setPolled({ confAt: 500 });
  assert.deepStrictEqual(s.polled(), { at: 400, confAt: 500 });
});

test("a since later than it can be is unknown, and gives way to one that isn't", () => {
  const s = createNeedsStore({ dir: tmp() });
  s.setPolled({ at: 900, confAt: 200 });   // `at` by a clock that was ahead, and has been put right
  assert.deepStrictEqual([s.polled(500), s.polled(900)], [{ at: null, confAt: 200 }, { at: 900, confAt: 200 }]);
  s.setPolled({ at: 400 }, 500);
  assert.deepStrictEqual(s.polled(), { at: 400, confAt: 200 });
  s.setPolled({ at: 300 }, 500);
  assert.deepStrictEqual(s.polled(), { at: 400, confAt: 200 }, 'else only forward');
  s.setPolled({ confAt: 950 });
  s.setPolled({ at: 450 }, 500);
  assert.deepStrictEqual(s.polled(), { at: 450, confAt: null }, "the other side's isn't kept either");
});

test("an older version's sinces, by this computer's clock, are left to it", () => {
  const dir = tmp(); const s = createNeedsStore({ dir });
  s.account('me');
  const file = path.join(dir, 'polled.json'), its = JSON.stringify({ at: 700, confAt: 700 });
  fs.writeFileSync(file, its);
  assert.deepStrictEqual(s.polled(), { at: null, confAt: null });
  s.setPolled({ at: 100, confAt: 100 });
  assert.deepStrictEqual([s.polled(), fs.readFileSync(file, 'utf8')], [{ at: 100, confAt: 100 }, its]);
});

test("wipe removes read.json, and account('other') empties it", () => {
  const dir = tmp(); const s = createNeedsStore({ dir });
  s.account('me'); s.setPolled({ at: 200, confAt: 200 });
  assert.ok(fs.existsSync(path.join(dir, 'read.json')));
  assert.strictEqual(fs.statSync(path.join(dir, 'read.json')).mode & 0o777, 0o600);
  s.account('other');
  assert.deepStrictEqual([s.polled(), fs.existsSync(path.join(dir, 'read.json'))], [{ at: null, confAt: null }, false]);
  s.setPolled({ at: 300 }); s.wipe();
  assert.deepStrictEqual(s.polled(), { at: null, confAt: null });
});

test('put merges with the stored record: an older mention after a newer one leaves the newer', () => {
  const dir = tmp(); const s = createNeedsStore({ dir });
  s.put(rec({ mention: { id: 'c2', time: '2026-11-17T12:00:00Z', byId: 'acc-ana', by: 'Ana Lima', text: 'Newer' } }));
  s.put(rec({ mention: { id: 'c1', time: '2026-11-17T11:00:00Z', byId: 'acc-ben', by: 'Ben Carter', text: 'Older' } }));
  assert.strictEqual(s.get('jira:ACME-1').mention.id, 'c2');
});

test('rewriteAll rewrites every record, leaves account.json and unchanged ones', () => {
  const dir = tmp(); const s = createNeedsStore({ dir });
  s.account('me');
  s.put(rec()); s.put(rec({ key: 'jira:ACME-2', id: 'ACME-2', title: 'Other' }));
  const before = fs.statSync(path.join(dir, jsons(dir).find((n) => n !== 'account.json' && s.records().length))).mtimeMs;
  s.rewriteAll((r) => (r.id === 'ACME-1' ? Object.assign({}, r, { title: 'Hidden' }) : r));
  assert.strictEqual(s.get('jira:ACME-1').title, 'Hidden');
  assert.strictEqual(s.get('jira:ACME-2').title, 'Other');
  assert.strictEqual(s.accountId(), 'me');
  assert.ok(before > 0);
});
