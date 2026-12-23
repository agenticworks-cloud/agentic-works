'use strict';
// Which copies each live window shows (note 721): parts/*/src/copiesOpen.js, the same bytes in the Teams, Email, Jira
// and Repos parts.
require('./ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createCopiesOpen, clearOnce, defaultDir } = require('../parts/teams/src/copiesOpen');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'aw-copiesopen-'));

test('the default folder is ~/.local/share/agentic-works/copies-open', () => {
  assert.strictEqual(defaultDir(), path.join(os.homedir(), '.local', 'share', 'agentic-works', 'copies-open'));
});
const F = '/x/copies/chat-one.md';

test('a copy shown in two windows stays until the last one closes', () => {
  const dir = tmp();
  const live = new Set([101, 102]), o = { part: 'teams', dir, alive: (p) => live.has(p) };
  const a = createCopiesOpen({ ...o, pid: 101 }), b = createCopiesOpen({ ...o, pid: 102 });
  a.opened(F); b.opened(F);
  assert.strictEqual(a.closed(F), false);
  assert.strictEqual(b.closed(F), true);
});

test('a copy shown only here is closed at once', () => {
  const dir = tmp();
  const a = createCopiesOpen({ part: 'teams', dir, pid: 101, alive: () => true });
  a.opened(F);
  assert.strictEqual(a.closed(F), true);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'teams-101.json'), 'utf8')), []);
});

test("a dead window's list is ignored and removed", () => {
  const dir = tmp();
  const live = new Set([101]), o = { part: 'teams', dir, alive: (p) => live.has(p) };
  const a = createCopiesOpen({ ...o, pid: 101 }), b = createCopiesOpen({ ...o, pid: 102 });
  a.opened(F); b.opened(F);
  assert.strictEqual(a.closed(F), true);
  assert.ok(!fs.existsSync(path.join(dir, 'teams-102.json')));
});

test('a list that cannot be parsed is ignored and left in place while its window lives', () => {
  const dir = tmp();
  const a = createCopiesOpen({ part: 'teams', dir, pid: 101, alive: () => true });
  a.opened(F);
  fs.writeFileSync(path.join(dir, 'teams-102.json'), '{not json');
  assert.strictEqual(a.closed(F), true);
  assert.ok(fs.existsSync(path.join(dir, 'teams-102.json')));
});

test('sweep deletes the copies no live window shows', () => {
  const dir = tmp(), cp = tmp();
  const live = new Set([101, 102]), o = { part: 'teams', dir, alive: (p) => live.has(p) };
  const a = createCopiesOpen({ ...o, pid: 101 }), b = createCopiesOpen({ ...o, pid: 102 });
  const mine = path.join(cp, 'mine.md'), theirs = path.join(cp, 'theirs.md'), stale = path.join(cp, 'stale.md');
  for (const f of [mine, theirs, stale]) fs.writeFileSync(f, 'x');
  a.opened(mine); b.opened(theirs);
  const gone = a.sweep([mine, theirs, stale, path.join(cp, 'missing.md')]);
  assert.deepStrictEqual(gone, [stale]);   // a file already gone is no error, and is not listed
  assert.ok(fs.existsSync(mine) && fs.existsSync(theirs) && !fs.existsSync(stale));
});

test("another part's lists do not count", () => {
  const dir = tmp();
  const o = { dir, alive: () => true };
  const t = createCopiesOpen({ ...o, part: 'teams', pid: 101 }), j = createCopiesOpen({ ...o, part: 'jira', pid: 102 });
  t.opened(F); j.opened(F);
  assert.strictEqual(t.closed(F), true);
});

test('dispose empties and removes this window\'s list', () => {
  const dir = tmp();
  const a = createCopiesOpen({ part: 'teams', dir, pid: 101, alive: () => true });
  a.opened(F);
  assert.ok(fs.existsSync(path.join(dir, 'teams-101.json')));
  a.dispose();
  assert.ok(!fs.existsSync(path.join(dir, 'teams-101.json')));
});

test('the list is 0600 in a 0700 folder', { skip: process.platform === 'win32' }, () => {
  const dir = path.join(tmp(), 'copies-open');
  const a = createCopiesOpen({ part: 'teams', dir, pid: 101, alive: () => true });
  a.opened(F);
  assert.strictEqual(fs.statSync(dir).mode & 0o777, 0o700);
  assert.strictEqual(fs.statSync(path.join(dir, 'teams-101.json')).mode & 0o777, 0o600);
  assert.deepStrictEqual(fs.readdirSync(dir), ['teams-101.json']);
});

test('clearOnce runs once per folder; a throw leaves it for the next start', () => {
  const dir = path.join(tmp(), 'copies');
  let n = 0;
  assert.strictEqual(clearOnce(dir, () => { n++; throw new Error('no'); }), false);
  assert.ok(!fs.existsSync(path.join(dir, '.hidden-1')));
  assert.strictEqual(clearOnce(dir, () => { n++; }), true);
  assert.ok(fs.existsSync(path.join(dir, '.hidden-1')));
  assert.strictEqual(clearOnce(dir, () => { n++; }), false);
  assert.strictEqual(n, 2);
});

test('the copies are byte for byte the same', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', 'parts', p, 'src', 'copiesOpen.js'));
  for (const p of ['email', 'jira', 'repos']) assert.ok(read('teams').equals(read(p)), p + ' copiesOpen.js');
});
