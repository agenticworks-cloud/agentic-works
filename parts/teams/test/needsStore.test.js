'use strict';
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { createNeedsStore } = require('../src/needsStore');
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'teams-needs-')), 'teams', 'needs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const rec = (o) => Object.assign({ key: 'chat:d', kind: 'oneOnOne', id: 'd', name: 'Ben Carter', face: 'b', hidden: false,
  theirs: { id: 'm1', time: '2026-11-17T11:00:00Z', from: 'Ben Carter', text: 'Can you look?', tip: 'Can you look?' } }, o);
const jsons = (dir) => fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort();

test('put writes one private file per record, through a temp file', () => {
  const dir = tmp(); const s = createNeedsStore({ dir });
  s.put(rec());
  assert.deepStrictEqual(fs.readdirSync(dir).filter((n) => !n.endsWith('.json')), [], 'no temp file left');
  assert.strictEqual(fs.statSync(dir).mode & 0o777, 0o700);
  assert.strictEqual(fs.statSync(path.join(dir, jsons(dir)[0])).mode & 0o777, 0o600);
  assert.strictEqual(s.get('chat:d').theirs.id, 'm1');
  assert.strictEqual(s.get('chat:x'), null);
});

test('a stale put from another window cannot undo a clear, an answer or a read', () => {
  const dir = tmp(); const a = createNeedsStore({ dir }), b = createNeedsStore({ dir });
  a.put(rec({ cleared: '2026-11-17T11:00:00Z', mine: '2026-11-17T10:00:00Z', read: '2026-11-17T11:05:00Z' }));
  b.put(rec({ mine: '2026-11-17T09:00:00Z', read: '2026-11-17T10:00:00Z' }));
  const r = a.get('chat:d');
  assert.deepStrictEqual([r.cleared, r.mine, r.read], ['2026-11-17T11:00:00Z', '2026-11-17T10:00:00Z', '2026-11-17T11:05:00Z']);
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
  s.put(rec({ mine: '2026-11-17T11:30:00Z' }));
  assert.deepStrictEqual([s.get('chat:d').snoozed, s.get('chat:d').mine], ['2026-11-17T13:00:00Z', '2026-11-17T11:30:00Z']);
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
  s.account('me'); s.start(1000); s.put(rec());
  const left = jsons(dir).find((n) => n !== 'account.json' && n !== 'start.json') + '.4242.7.tmp';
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

test('wipe empties the folder and keeps it; records() skips what is not a record', () => {
  const dir = tmp(); const s = createNeedsStore({ dir });
  s.account('me'); s.start(1000); s.put(rec());
  fs.writeFileSync(path.join(dir, 'broken.json'), '{');
  assert.deepStrictEqual(s.records().map((r) => r.key), ['chat:d']);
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
  sub.dispose(); b.put(rec({ mine: '2026-11-17T12:00:00Z' })); await wait(300);
  assert.strictEqual(heard, 1);
  a.dispose(); b.dispose();
});

test('rewriteAll rewrites every record', () => {
  const dir = tmp(); const s = createNeedsStore({ dir });
  s.put(rec()); s.put(rec({ key: 'chat:e', id: 'e', name: 'Eve' }));
  fs.writeFileSync(path.join(dir, 'account.json'), JSON.stringify({ id: 'me' }));
  s.rewriteAll((r) => Object.assign({}, r, { name: r.name.toUpperCase() }));
  assert.deepStrictEqual([s.get('chat:d').name, s.get('chat:e').name], ['BEN CARTER', 'EVE']);
  assert.strictEqual(s.accountId(), 'me', 'account.json is not a record');
  assert.deepStrictEqual(fs.readdirSync(dir).filter((n) => !n.endsWith('.json')), [], 'no temp file left');
  const before = fs.statSync(path.join(dir, jsons(dir).find((n) => n !== 'account.json'))).mtimeMs;
  s.rewriteAll((r) => r);
  assert.strictEqual(fs.statSync(path.join(dir, jsons(dir).find((n) => n !== 'account.json'))).mtimeMs, before, 'an unchanged record is not written');
});

test('a put of the same tldr writes nothing, and wipe removes claims/', async () => {
  const dir = tmp(); const s = createNeedsStore({ dir });
  const tldr = { lines: ['L1'], count: 1, unit: 'message', to: '2026-11-17T11:00:00Z', at: '2026-11-17T11:00:00Z' };
  s.put(rec({ tldr }));
  const file = path.join(dir, jsons(dir)[0]); const before = fs.statSync(file).mtimeMs;
  await wait(20);
  s.put(rec({ tldr: Object.assign({}, tldr) }));
  assert.strictEqual(fs.statSync(file).mtimeMs, before);
  fs.mkdirSync(path.join(dir, 'claims')); fs.writeFileSync(path.join(dir, 'claims', 'x.json'), '{}');
  s.wipe();
  assert.ok(!fs.existsSync(path.join(dir, 'claims')));
  assert.ok(fs.existsSync(dir));
});
