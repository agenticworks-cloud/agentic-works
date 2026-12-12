'use strict';
// Codebase search switches (src/searchSwitches.js): every fixture case through switchOf, then the store in a
// temporary folder. The same fixture as codescope_test.py: both languages must agree.
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const { copyOf, workspaceView, copyView, indexLine, indexRow } = require('../src/searchViews');
const { switchOf, createSearchSwitches, SWITCHES_FILE } = require('../src/searchSwitches');

const { cases } = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'search-switches.json'), 'utf8'));
for (const c of cases) assert.deepStrictEqual(switchOf(c.path, c), c.want, c.name);
assert.strictEqual(SWITCHES_FILE, path.join(os.homedir(), '.config', 'agentic-works', 'codebase-search.json'));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-switches-'));
try {
  const repo = path.join(dir, 'repo'), ws = path.join(dir, 'ws');
  fs.mkdirSync(repo); fs.mkdirSync(ws);
  const real = (p) => fs.realpathSync(p);
  const s = createSearchSwitches({ file: path.join(dir, 'sub', 'codebase-search.json') });
  assert.deepStrictEqual(s.read(), { workspaces: {}, copies: {} });
  s.setCopy(repo, false); s.setWorkspace(ws, false);
  assert.deepStrictEqual(s.read(), { workspaces: { [real(ws)]: false }, copies: { [real(repo)]: false } });
  assert.strictEqual(fs.statSync(s.file).mode & 0o777, 0o600);
  assert.strictEqual(fs.statSync(path.dirname(s.file)).mode & 0o777, 0o700);
  s.setWorkspace(ws, true); s.setCopy(repo, null);
  assert.deepStrictEqual(s.read(), { workspaces: {}, copies: {} }, 'on is a workspace\'s default; null drops a copy\'s own');
  s.setCopy(repo, true);
  assert.deepStrictEqual(s.read(), { workspaces: {}, copies: { [real(repo)]: true } }, 'a copy keeps true');
  fs.writeFileSync(s.file, '{'); assert.strictEqual(s.read(), null);
  s.setCopy(repo, true); assert.deepStrictEqual(s.read(), { workspaces: {}, copies: { [real(repo)]: true } }, 'an unreadable file is replaced by the change');
  fs.writeFileSync(s.file, '{"copies": {"/a": false}, "other": 1}');
  assert.deepStrictEqual(s.read(), { workspaces: {}, copies: { '/a': false } });
  fs.writeFileSync(s.file, '{"workspaces": {"/a": "no"}}'); assert.strictEqual(s.read(), null);
  fs.writeFileSync(s.file, '[]'); assert.strictEqual(s.read(), null);
  const gone = path.join(dir, 'nope');
  s.setCopy(gone, false);
  assert.deepStrictEqual(s.read().copies, { [path.resolve(gone)]: false }, 'a missing path keys by path.resolve');
  // ---- searchViews: the checkout a folder counts as
  const git = (cwd, ...a) => cp.execFileSync('git', a, { cwd, stdio: 'pipe', env: Object.assign({}, process.env, { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }) });
  const co = path.join(dir, 'co'); fs.mkdirSync(path.join(co, 'src', 'deep'), { recursive: true });
  git(co, 'init', '-q'); fs.writeFileSync(path.join(co, 'a.txt'), 'x'); git(co, 'add', '.'); git(co, 'commit', '-q', '-m', 'one');
  assert.deepStrictEqual(copyOf(path.join(co, 'src', 'deep')), { path: real(co), kind: 'checkout', main: null }, 'a subfolder counts as its checkout');
  assert.deepStrictEqual(copyOf(co), { path: real(co), kind: 'checkout', main: null });
  const wt = path.join(dir, 'wt'); git(co, 'worktree', 'add', '-q', wt, '-b', 'other');
  fs.mkdirSync(path.join(wt, 'sub'));
  assert.deepStrictEqual(copyOf(path.join(wt, 'sub')), { path: real(wt), kind: 'worktree', main: real(co) }, 'a linked worktree: its main checkout');
  const plain = path.join(dir, 'plain'); fs.mkdirSync(plain);
  assert.deepStrictEqual(copyOf(plain), { path: real(plain), kind: 'folder', main: null });
  // the views
  assert.deepStrictEqual(workspaceView('/w', { store: { workspaces: { '/w': false }, copies: {} }, machine: true }), { path: '/w', value: false, machine: true });
  assert.deepStrictEqual(workspaceView('/x', { store: { workspaces: {}, copies: {} }, machine: false }), { path: '/x', value: true, machine: false });
  const st = { workspaces: { '/ws': false }, copies: { '/ws/a': true } };
  assert.deepStrictEqual(copyView('/ws/a', { store: st, holders: ['/ws'], machine: true, kind: 'checkout', main: null }),
    { path: '/ws/a', kind: 'checkout', value: true, from: 'copy', place: '/ws/a', back: '/ws', machine: true });
  const v = copyView('/ws/b', { store: st, holders: ['/ws'], machine: true, kind: 'checkout', main: null });
  assert.deepStrictEqual([v.value, v.from, v.place, v.back], [false, 'workspace', '/ws', null]);
  // the index's line
  const row = (o) => Object.assign({ on: true, built: true, files: 10, sections: 100, vectors: 0, updating: false, failed: false, off: false, queued: null, paused: null }, o);
  assert.strictEqual(indexLine(row({ files: 12430, vectors: 64, queued: 3 }), true), 'Index: 12,430 files · keywords ready · meaning 64% · 3rd in the queue');
  assert.strictEqual(indexLine(row({ on: false }), true), 'Index: 10 files · off');
  assert.strictEqual(indexLine(row({ off: true }), true), 'Index: 10 files · off: .codebaseignore is *');
  assert.strictEqual(indexLine(row({ failed: true }), true), 'Index: 10 files · set aside: it stopped the indexer twice');
  assert.strictEqual(indexLine(row({ updating: true }), true), 'Index: 10 files · being built');
  assert.strictEqual(indexLine(row({ built: false }), false), 'Index: 10 files · not built yet');
  assert.strictEqual(indexLine(row(), false), 'Index: 10 files · keywords ready');
  assert.strictEqual(indexLine(row({ queued: 1, paused: 'battery' }), false), 'Index: 10 files · keywords ready · 1st in the queue · paused: on battery');
  assert.strictEqual(indexLine(row({ queued: 12, paused: 'disk' }), false), 'Index: 10 files · keywords ready · 12th in the queue · paused: under 2 GiB free');
  assert.strictEqual(indexLine(row({ queued: 2, paused: 'user' }), false), 'Index: 10 files · keywords ready · 2nd in the queue · paused from the status bar');
  assert.strictEqual(indexLine(row({ paused: 'user' }), false), 'Index: 10 files · keywords ready', 'paused with nothing waiting: not said');
  // the index's row, the footer panel's columns (Sean, 2026-12-11: "can we have sections and vectors, etc, on the main window tab?")
  assert.deepStrictEqual(indexRow(row({ files: 2233, sections: 41870, vectors: 41870 }), true), { files: 2233, sections: 41870, vectors: 41870, search: 'meaning', state: 'up to date' });
  assert.deepStrictEqual(indexRow(row({ vectors: 50 }), true), { files: 10, sections: 100, vectors: 50, search: 'keywords', state: 'vectors 50 of 100' });
  assert.deepStrictEqual(indexRow(row({ vectors: 50 }), false), { files: 10, sections: 100, vectors: null, search: 'keywords', state: 'up to date' });
  const state = (o, m = true) => indexRow(row(o), m).state;
  assert.deepStrictEqual([state({ on: false }), state({ off: true }), state({ failed: true }), state({ updating: true }), state({ embedding: true })],
    ['off', 'off: .codebaseignore is *', 'set aside: it stopped the indexer twice', 'indexing files', 'making vectors']);
  assert.deepStrictEqual([state({ built: false }), state({ built: false, queued: 2 }), state({ vectors: 100, queued: 3 }), state({ vectors: 0, queued: 1, paused: 'battery' }), state({ vectors: 0, queued: 1, paused: 'user' }), state({ vectors: 100, paused: 'user' })],
    ['not built yet', 'not built yet, 2nd in the queue', '3rd in the queue', 'paused: on battery', 'paused from the status bar', 'up to date']);
  assert.strictEqual(indexRow(row({ on: false }), true).search, '—');
  assert.strictEqual(indexLine(row({ queued: 21 }), false), 'Index: 10 files · keywords ready · 21st in the queue');
  console.log('searchSwitches.test: ok');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
