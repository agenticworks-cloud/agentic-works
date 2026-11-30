'use strict';
// Branch names, and the file that keeps each repo's branch (note 109).
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { isBranch, createBranchStore, DEFAULT_FILE } = require('../src/branchStore.js');
assert.strictEqual(DEFAULT_FILE, path.join(os.homedir(), '.config', 'agentic-works', 'repo-branches.json'));
for (const n of ['main', 'develop', 'release/2026.1', 'feature/a-b_c', 'v1.2.3', 'fix/"q"&<x>']) assert.ok(isBranch(n), n);
assert.ok(isBranch('a\u00a0b'), 'only the ASCII space is barred, as in git');
for (const n of ['', ' ', 'a b', '-x', '/x', 'x/', 'x.', 'a..b', 'a//b', '.x', 'a/.b', 'x.lock', 'a/x.lock/b', 'a@{b',
  'a~1', 'a^', 'a:b', 'a?', 'a*', 'a[b', 'a\\b', 'a\tb', 'x'.repeat(256), 7, null]) assert.ok(!isBranch(n), JSON.stringify(n));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'branch-store-'));
const file = path.join(dir, 'conf', 'repo-branches.json');
const s = createBranchStore({ file });
assert.strictEqual(s.get('acme/widgets'), null, 'no file: nothing kept');
assert.strictEqual(s.set('Acme/Widgets', 'develop'), true);
assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { 'acme/widgets': 'develop' }, 'by the name in lower case');
assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
assert.strictEqual(s.get('ACME/widgets'), 'develop');
assert.strictEqual(s.set('acme/gears', 'release/2026.1'), true);
assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { 'acme/widgets': 'develop', 'acme/gears': 'release/2026.1' });
assert.deepStrictEqual(fs.readdirSync(path.dirname(file)), ['repo-branches.json'], 'no temporary file left');
assert.strictEqual(s.set('acme/widgets', 'a b'), false, 'no branch: nothing written');

// a hand-edited file: what is no branch is passed over, a key in any case is the repo's
fs.writeFileSync(file, JSON.stringify({ 'acme/widgets': 'a b', 'acme/gears': 'main', 'Acme/Tools': 'dev' }));
assert.strictEqual(s.get('acme/widgets'), null);
assert.strictEqual(s.get('acme/gears'), 'main');
assert.strictEqual(s.get('acme/tools'), 'dev');
assert.strictEqual(s.set('acme/tools', 'main'), true);
assert.deepStrictEqual(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8'))).sort(), ['acme/gears', 'acme/tools', 'acme/widgets']);
// a file that is no JSON object is left alone, never written over
for (const text of ['{not json', '[]', '"main"', 'null']) {
  fs.writeFileSync(file, text);
  assert.strictEqual(s.get('acme/gears'), null, text);
  assert.strictEqual(s.set('acme/gears', 'main'), false, text);
  assert.strictEqual(fs.readFileSync(file, 'utf8'), text, 'left as it was');
}
// a file that cannot be written: false, nothing thrown
fs.writeFileSync(path.join(dir, 'a-file'), '');
const blocked = createBranchStore({ file: path.join(dir, 'a-file', 'repo-branches.json') });
assert.strictEqual(blocked.set('acme/widgets', 'main'), false);
assert.strictEqual(blocked.get('acme/widgets'), null);
// a stale temporary file from a crashed process with this pid, left loose: the file written is still 0600
fs.writeFileSync(file, '{}');
const stale = `${file}.${process.pid}.tmp`;
fs.writeFileSync(stale, 'stale');
fs.chmodSync(stale, 0o644);
assert.strictEqual(s.set('acme/widgets', 'main'), true);
assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600, 'a stale temporary file does not lend its mode');
assert.deepStrictEqual(fs.readdirSync(path.dirname(file)), ['repo-branches.json'], 'no temporary file left');
// the folders a pick makes on a fresh home are the user's alone (0700), as the other writers of ~/.config/agentic-works
// make them, under a umask of 002 too; a folder already there is left as it is, since those writers share it
{
  const umask = process.umask(0o002);
  try {
    const home = path.join(dir, 'home');
    const conf = path.join(home, '.config');
    const ours = path.join(conf, 'agentic-works');
    fs.mkdirSync(home);
    assert.strictEqual(createBranchStore({ file: path.join(ours, 'repo-branches.json') }).set('acme/widgets', 'develop'), true);
    assert.deepStrictEqual([fs.statSync(conf).mode & 0o777, fs.statSync(ours).mode & 0o777], [0o700, 0o700], 'a fresh home');
    const shared = path.join(dir, 'home2', '.config', 'agentic-works');
    fs.mkdirSync(shared, { recursive: true });
    fs.chmodSync(shared, 0o755);
    assert.strictEqual(createBranchStore({ file: path.join(shared, 'repo-branches.json') }).set('acme/widgets', 'develop'), true);
    assert.strictEqual(fs.statSync(shared).mode & 0o777, 0o755, 'a folder already there is left as it is');
  } finally { process.umask(umask); }
}
fs.rmSync(dir, { recursive: true, force: true });
console.log('BRANCH STORE OK');
