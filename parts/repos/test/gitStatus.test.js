'use strict';
// What git status --porcelain=v2 says, as a checkout's colour map: parsed, mapped as the Git extension decorates,
// capped at 10,000 entries with the count whole; and real git in a temporary repo.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const G = require('../src/gitStatus.js');

const H = 'N... 100644 100644 100644 ' + 'a'.repeat(40) + ' ' + 'b'.repeat(40);
const one = (xy, p) => `1 ${xy} ${H} ${p}`;
const m = (records, o) => G.colourMap(G.parseStatus(records.join('\0') + '\0'), o);

assert.deepStrictEqual(G.parseStatus([one('.M', 'src/a b.js'), `2 R. ${H} R100 new name.md`, 'old.md', 'u UU N... 100644 100644 100644 100644 h1 h2 h3 c.txt', '? we\nird.txt', '? café/', '! node_modules/', '# branch.oid x'].join('\0') + '\0'), [
  { type: '1', xy: '.M', sub: 'N...', path: 'src/a b.js' },
  { type: '2', xy: 'R.', sub: 'N...', path: 'new name.md', orig: 'old.md' },
  { type: 'u', xy: 'UU', sub: 'N...', path: 'c.txt' },
  { type: '?', xy: '', sub: '', path: 'we\nird.txt' },
  { type: '?', xy: '', sub: '', path: 'café/' },
  { type: '!', xy: '', sub: '', path: 'node_modules/' },
]);
for (const [xy, letter, colour, tip] of [['.M', 'M', 'modified', 'Modified'], ['M.', 'M', 'stageModified', 'Index Modified'], ['MM', 'M', 'modified', 'Modified'],
  ['A.', 'A', 'added', 'Index Added'], ['.A', 'A', 'added', 'Intent to Add'], ['AM', 'M', 'modified', 'Modified'], ['.T', 'T', 'modified', 'Type Changed']])
  assert.deepStrictEqual(m([one(xy, 'f')]).files.f, { letter, colour, tip }, xy);
for (const xy of ['T.', '.D', 'D.']) assert.deepStrictEqual(m([one(xy, 'd/f')]), { count: 1, files: {}, under: {}, folders: {}, submodules: {} }, xy);
assert.deepStrictEqual(m([`2 R. ${H} R100 docs/new.md`, 'old.md']).files, { 'docs/new.md': { letter: 'R', colour: 'renamed', tip: 'Index Renamed' } });
assert.strictEqual(m([`2 RM ${H} R100 new.md`, 'old.md']).files['new.md'].letter, 'M', 'renamed, then changed');
assert.deepStrictEqual(m([`2 C. ${H} C100 copy.md`, 'orig.md']).files['copy.md'], { letter: 'C', colour: 'renamed', tip: 'Index Copied' });
assert.deepStrictEqual(m([`2 .R ${H} R100 moved.md`, 'was.md']).files['moved.md'], { letter: 'R', colour: 'renamed', tip: 'Intent to Rename' });
for (const [xy, t] of Object.entries({ DD: 'Both Deleted', AU: 'Added By Us', UD: 'Deleted By Them', UA: 'Added By Them', DU: 'Deleted By Us', AA: 'Both Added', UU: 'Both Modified' }))
  assert.deepStrictEqual(m([`u ${xy} N... 100644 100644 100644 100644 h1 h2 h3 c.txt`]).files['c.txt'], { letter: '!', colour: 'conflicting', tip: 'Conflict: ' + t });
const a = m([one('.M', 'docs/a.md'), '? docs/notes/203.md', '? newdir/', '! newdir/x.log', '! node_modules/', '! .env', one('D.', 'gone.md'), '? gone.md']);
assert.deepStrictEqual(a.files['docs/notes/203.md'], { letter: 'U', colour: 'untracked', tip: 'Untracked' });
assert.deepStrictEqual([a.files['newdir/x.log'], a.files['.env']], [{ letter: '', colour: 'ignored', tip: '' }, { letter: '', colour: 'ignored', tip: '' }]);
assert.deepStrictEqual(a.under, { newdir: { letter: 'U', colour: 'untracked', tip: 'Untracked' }, node_modules: { letter: '', colour: 'ignored', tip: '' } });
assert.strictEqual(a.files['gone.md'].letter, 'U', 'the working tree over the index');
assert.deepStrictEqual(a.folders, { '': 'modified', docs: 'modified', 'docs/notes': 'untracked' });
assert.strictEqual(a.count, 5);
assert.strictEqual(m([one('.M', 'x/a'), 'u UU N... 100644 100644 100644 100644 h1 h2 h3 x/b']).folders.x, 'conflicting');
assert.strictEqual(m([one('M.', 'x/a'), one('.A', 'x/b'), '? x/c']).folders.x, 'stageModified');
const s = m([`1 .M S.M. 160000 160000 160000 ${'a'.repeat(40)} ${'b'.repeat(40)} lib/sub`], { submodules: ['lib/sub', 'vendor/other'] });
assert.deepStrictEqual(s.submodules, { 'lib/sub': true, 'vendor/other': false });
assert.strictEqual(s.folders.lib, 'modified', "the outer's own change reaches its folders");
const many = m(Array.from({ length: 10050 }, (_, i) => `? f${i}`));
assert.deepStrictEqual([many.count, Object.keys(many.files).length, many.files.f10000], [10050, 10000, undefined]);
// names Object.prototype has are a checkout's own folders and files: a change inside `constructor/` gives that
// folder its dot, and an untracked `__proto__/` its colour, each an own key of the map, as the page gets it (JSON)
// and reads it
{
  const { decoOf } = require('../media/page.js');
  const DOT = (colour) => ({ colour, letter: '', tip: 'Contains emphasized items', dot: true });
  const asJson = (map) => JSON.parse(JSON.stringify(map));
  const odd = asJson(m([one('.M', 'constructor/a.txt'), '? __proto__/', one('.M', 'toString')]));
  const at = (rel) => ({ root: '/r', rel });
  assert.deepStrictEqual([decoOf(odd, at('constructor'), true), decoOf(odd, at('__proto__'), true)],
    [DOT('modified'), DOT('untracked')]);
  assert.deepStrictEqual(decoOf(odd, at('__proto__/n.txt'), false),
    { colour: 'untracked', letter: 'U', tip: 'Untracked', dot: false });
  assert.deepStrictEqual(decoOf(odd, at('toString'), false), { colour: 'modified', letter: 'M', tip: 'Modified', dot: false });
  const subs = asJson(m([], { submodules: ['__proto__'] })).submodules;
  assert.deepStrictEqual(Object.entries(subs), [['__proto__', false]], 'a submodule');
}

assert.deepStrictEqual(G.statusArgs('/x'), ['--no-optional-locks', '-C', '/x', 'status', '--porcelain=v2', '-z', '--untracked-files=normal', '--ignored=traditional']);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gannet-gitstatus-'));
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gannet-gitstatus-home-'));
try {
  assert.deepStrictEqual(G.readSubmodules(tmp), []);
  fs.writeFileSync(path.join(tmp, '.gitmodules'), '[submodule "a"]\n\tpath = lib/sub\n\turl = ../a\n[submodule "b"]\n\tpath = "vendor/other"\n');
  assert.deepStrictEqual(G.readSubmodules(tmp), ['lib/sub', 'vendor/other']);

  const env = { ...process.env, HOME: home, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const repo = path.join(tmp, 'repo');
  fs.mkdirSync(repo);
  const w = (f, t) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), t); };
  git(repo, 'init', '-q', '-b', 'main');
  w('a.txt', '1'); w('old.md', 'old'); w('keep me.txt', '1'); w('.gitignore', 'node_modules/\n*.log\n');
  git(repo, 'add', '.'); git(repo, 'commit', '-q', '-m', 'one');
  w('a.txt', '2');
  git(repo, 'mv', 'old.md', 'new.md');
  w('keep me.txt', '2'); git(repo, 'add', 'keep me.txt'); w('keep me.txt', '3');
  w('newdir/n.txt', 'n'); w('newdir/x.log', 'x'); w('node_modules/p/i.js', 'i');
  git(repo, 'init', '-q', 'inner');
  const got = G.colourMap(G.parseStatus(execFileSync('git', G.statusArgs(repo), { env, encoding: 'utf8' })));
  assert.deepStrictEqual([got.files['a.txt'].tip, got.files['new.md'].tip, got.files['keep me.txt'].tip], ['Modified', 'Index Renamed', 'Modified']);
  assert.deepStrictEqual(Object.keys(got.under).sort(), ['inner', 'newdir', 'node_modules']);
  assert.deepStrictEqual([got.under.inner.letter, got.files['newdir/x.log'].colour, got.count], ['U', 'ignored', 5]);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(home, { recursive: true, force: true });
}
console.log('GIT STATUS OK');
