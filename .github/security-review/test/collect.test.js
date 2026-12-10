'use strict';
// Reading a PR from git as the Review job does, on temp repos built with real git: the end result's added lines and
// every commit's, merges included, the paths, each commit's message, author and committer, images as bytes, what can't
// be read (a name that isn't UTF-8 among it), a change under .github/, and a failed git call, which never shows a path.
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const { makeRepo } = require('./gitRepo');
const { makeGit, collect, collectTree, collectMerges } = require('../collect');

const pr = { number: 7, title: 'Add the notes', body: 'Notes for the team.' };
/** The PR from main's tip to the current branch's, read as the workflow reads it. */
const read = (repo, body = pr.body) =>
  collect({ git: makeGit(repo.dir), baseSha: repo.sha('main'), headSha: repo.sha(), pr: { ...pr, body } });
const short = (sha) => sha.slice(0, 7);
/** A PNG's signature and the start of its header, NUL bytes included, then `rest`. */
const png = (rest) =>
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]), Buffer.from(rest)]);
/** A file name in Latin-1, one byte per character: with \xe9 in it, its bytes aren't UTF-8. */
const latin1 = (name) => Buffer.from(name, 'latin1');

test("the end result's added lines carry the head's line numbers", () => {
  const repo = makeRepo({ 'a.txt': 'one\ntwo\nthree\n' }).branch('pr');
  repo.write('a.txt', 'one\ntwo\nthree\nfour\n').commit('Add four');
  repo.write('a.txt', 'zero\none\nTWO\nthree\nfour\n').write('b.txt', 'first\nsecond\n').commit('Add zero and b');
  assert.deepStrictEqual(read(repo).lines, [
    { path: 'a.txt', line: 1, text: 'zero', commit: null },
    { path: 'a.txt', line: 3, text: 'TWO', commit: null },
    { path: 'a.txt', line: 5, text: 'four', commit: null },   // line 4 in the commit that added it
    { path: 'b.txt', line: 1, text: 'first', commit: null },
    { path: 'b.txt', line: 2, text: 'second', commit: null },
  ]);
});

test('a line a later commit removes is read, with its commit', () => {
  const repo = makeRepo().branch('pr');
  const first = repo.write('a.txt', 'key here\n').commit('Add a');
  repo.write('a.txt', 'nothing here\n').commit('Take it out');
  assert.deepStrictEqual(read(repo).lines, [
    { path: 'a.txt', line: 1, text: 'nothing here', commit: null },
    { path: 'a.txt', line: 1, text: 'key here', commit: short(first) },
  ]);
});

test('a text removed later is read once, from the first commit that adds it', () => {
  const repo = makeRepo().branch('pr');
  const first = repo.write('a.txt', 'key here\n').commit('Add it');
  repo.remove('a.txt').commit('Remove it');
  repo.write('b.txt', 'key here\n').commit('Add it again');
  repo.remove('b.txt').commit('Remove it again');
  assert.deepStrictEqual(read(repo).lines, [{ path: 'a.txt', line: 1, text: 'key here', commit: short(first) }]);
});

test('a line still in the end result is read once', () => {
  const repo = makeRepo().branch('pr');
  repo.write('a.txt', 'stays\n').commit('Add a');
  repo.write('a.txt', 'above\nstays\n').commit('Add a line above');
  assert.deepStrictEqual(read(repo).lines.filter((l) => l.text === 'stays'),
    [{ path: 'a.txt', line: 2, text: 'stays', commit: null }]);
});

test('a rename reads only its changed lines', () => {
  const repo = makeRepo({ 'a.txt': 'one\ntwo\nthree\n' }).branch('pr');
  repo.git('config', 'diff.renames', 'false');   // the rename is found whatever the settings
  repo.rename('a.txt', 'b.txt').write('b.txt', 'one\nTWO\nthree\n').commit('Rename a to b');
  const m = read(repo);
  assert.deepStrictEqual(m.lines, [{ path: 'b.txt', line: 2, text: 'TWO', commit: null }]);
  assert.deepStrictEqual(m.paths, ['b.txt']);
});

test("a merge commit's resolution lines are read, main's are not", () => {
  const repo = makeRepo({ 'x.txt': 'start\nkeep\nend\n' }).branch('pr');
  const first = repo.write('x.txt', 'branch\nkeep\nend\n').commit('On the branch');
  // main changes the same line, and another of x.txt's lines that doesn't conflict
  repo.switch('main').write('main.txt', 'from main\n').write('x.txt', 'main\nkeep\nmain end\n').commit('On main');
  // the resolution keeps main's line inside the conflict's hunk: main's, so it isn't read
  const merge = repo.switch('pr').merge('main', { 'x.txt': 'resolved\nmain\nkeep\nmain end\n' });
  const last = repo.write('x.txt', 'final\nmain\nkeep\nmain end\n').commit('Last on the branch');
  const m = read(repo);   // from main's tip
  assert.deepStrictEqual(m.commits.map((c) => [c.sha, c.merge]), [[first, false], [merge, true], [last, false]]);
  assert.deepStrictEqual(m.lines, [   // nothing from main.txt, nor main's lines
    { path: 'x.txt', line: 1, text: 'final', commit: null },
    { path: 'x.txt', line: 1, text: 'branch', commit: short(first) },
    { path: 'x.txt', line: 1, text: 'resolved', commit: short(merge) },
  ]);
  assert.deepStrictEqual(m.paths, ['x.txt']);
});

test("a merge's own binaries are read: an image as bytes, another as not reviewed", () => {
  const repo = makeRepo({ 'logo.png': png('start'), 'shared.png': png('shared') }).branch('pr');
  const first = repo.write('logo.png', png('branch')).commit('On the branch');
  repo.switch('main').write('logo.png', png('main')).write('main.png', png('main only')).commit('On main');
  const merge = repo.switch('pr')
    .merge('main', { 'logo.png': png('resolved'), 'merge.bin': Buffer.from([0, 9]), 'shared.png': null });
  repo.write('logo.png', png('final')).remove('merge.bin').commit('Last on the branch');
  const m = read(repo);
  assert.deepStrictEqual(m.images, [   // nothing from main.png, nor shared.png, which the merge deletes
    { path: 'logo.png', commit: null, mediaType: 'image/png', data: png('final') },
    { path: 'logo.png', commit: short(first), mediaType: 'image/png', data: png('branch') },
    { path: 'logo.png', commit: short(merge), mediaType: 'image/png', data: png('resolved') },
  ]);
  assert.deepStrictEqual(m.notReviewed, [{ path: 'merge.bin', commit: short(merge), why: 'binary' }]);
});

test('commit messages, authors and committers are read', () => {
  const repo = makeRepo().branch('pr');
  const sha = repo.write('a.txt', 'a\n').commit('first\n\nbody', { author: 'Example Dev <example.dev@example.com>' });
  assert.deepStrictEqual(read(repo).commits, [{ sha, short: short(sha), merge: false,
    author: { name: 'Example Dev', email: 'example.dev@example.com' },
    committer: { name: 'Acme Works', email: 'dev@example.com' }, message: 'first\n\nbody' }]);
});

test('paths include renames and files later deleted', () => {
  const repo = makeRepo({ 'a.txt': 'notes\n', 'gone.txt': 'old\n' }).branch('pr');
  repo.rename('a.txt', 'acme-notes.txt').commit('Rename the notes');
  repo.write('tmp.txt', 'scratch\n').commit('Add a scratch file');
  repo.remove('tmp.txt').remove('gone.txt').commit('Remove it, and an old file');
  assert.deepStrictEqual(read(repo).paths, ['acme-notes.txt', 'tmp.txt']);   // not a.txt or gone.txt, from main
});

test('a path with a space and a quote is read whole', () => {
  const repo = makeRepo().branch('pr');
  repo.write('dir/a "b" c.txt', 'hello\n').commit('Add a file with an odd name');
  const m = read(repo);
  assert.deepStrictEqual(m.paths, ['dir/a "b" c.txt']);
  assert.deepStrictEqual(m.lines, [{ path: 'dir/a "b" c.txt', line: 1, text: 'hello', commit: null }]);
});

test("a file whose name isn't UTF-8 is listed as not reviewed, and never read", () => {
  const repo = makeRepo();
  repo.write(latin1('caf\xe8.txt'), 'old words\n').commit('A name that is not UTF-8, on main');
  // main's goes and one whose name reads the same comes, with an image so named, and a UTF-8 name read as usual
  repo.branch('pr').remove(latin1('caf\xe8.txt')).write(latin1('caf\xe9.txt'), 'hidden words\n')
    .write(latin1('logo\xe9.png'), png('logo')).write('na\xefve.txt', 'read as usual\n').commit('Add three files');
  const m = read(repo);
  assert.deepStrictEqual(m.notReviewed, [
    { path: 'caf\uFFFD.txt', commit: null, why: 'unreadable name' },
    { path: 'logo\uFFFD.png', commit: null, why: 'unreadable name' },
  ]);
  assert.deepStrictEqual([m.paths, m.lines.map((l) => l.text), m.images], [['na\xefve.txt'], ['read as usual'], []]);
});

test("a file whose name isn't UTF-8 that a later commit removes is listed with its commit, never read", () => {
  const repo = makeRepo().branch('pr');
  const first = repo.write(latin1('caf\xe9.txt'), 'hidden words\n').commit('Add it');
  repo.remove(latin1('caf\xe9.txt')).commit('Remove it');
  const m = read(repo);
  assert.deepStrictEqual(m.notReviewed, [{ path: 'caf\uFFFD.txt', commit: short(first), why: 'unreadable name' }]);
  assert.deepStrictEqual([m.paths, m.lines], [[], []]);
});

test("a file whose name isn't UTF-8 in a merge's conflict is listed, never read", () => {
  const repo = makeRepo();
  repo.write(latin1('caf\xe9.txt'), 'start\n').commit('A name that is not UTF-8, on main');
  repo.branch('pr').write(latin1('caf\xe9.txt'), 'branch\n').commit('On the branch');
  repo.switch('main').write(latin1('caf\xe9.txt'), 'main\n').commit('On main');
  repo.switch('pr').merge('main', [[latin1('caf\xe9.txt'), 'resolved\n']]);
  repo.write(latin1('caf\xe9.txt'), 'final\n').commit('Last on the branch');
  const m = read(repo);
  assert.deepStrictEqual(m.notReviewed, [{ path: 'caf\uFFFD.txt', commit: null, why: 'unreadable name' }]);
  assert.deepStrictEqual([m.paths, m.lines], [[], []]);
});

test('an image is read as bytes; another binary is not reviewed', () => {
  const repo = makeRepo().branch('pr');
  const first = repo.write('logo.png', png('one')).write('data.bin', Buffer.from([1, 0, 2])).commit('Add them');
  repo.write('logo.png', png('two')).write('data.bin', Buffer.from([3, 0, 4])).commit('Change them');
  const m = read(repo);
  assert.deepStrictEqual(m.images, [   // one entry per version
    { path: 'logo.png', commit: null, mediaType: 'image/png', data: png('two') },
    { path: 'logo.png', commit: short(first), mediaType: 'image/png', data: png('one') },
  ]);
  assert.deepStrictEqual(m.notReviewed, [{ path: 'data.bin', commit: null, why: 'binary' }]);   // once
});

test('an image over 5 MB is not reviewed', () => {
  const repo = makeRepo().branch('pr');
  repo.write('edge.png', Buffer.alloc(5 * 1024 * 1024)).write('big.png', Buffer.alloc(5 * 1024 * 1024 + 1))
    .commit('Add two big images');
  const m = read(repo);
  assert.deepStrictEqual(m.images.map((i) => [i.path, i.data.length]), [['edge.png', 5 * 1024 * 1024]]);
  assert.deepStrictEqual(m.notReviewed, [{ path: 'big.png', commit: null, why: 'image too large' }]);
});

test('a deletion has no lines, path or bytes to read', () => {
  const repo = makeRepo({ 'old.txt': 'old\n', 'old.png': png('old'), 'old.bin': Buffer.from([0, 1]) }).branch('pr');
  repo.remove('old.txt').remove('old.png').remove('old.bin').commit('Remove the old files');
  const m = read(repo);
  assert.deepStrictEqual([m.lines, m.paths, m.images, m.notReviewed], [[], [], [], []]);
});

test('a change under .github/ is noticed, a deletion too', () => {
  const repo = makeRepo({ '.github/workflows/x.yml': 'on: push\n', 'src/a.js': 'a();\n' });
  repo.branch('deletes').remove('.github/workflows/x.yml').commit('Remove a workflow');
  assert.strictEqual(read(repo).touchesGithub, true);
  repo.switch('main').branch('moves').rename('.github/workflows/x.yml', 'docs/x.yml').commit('Move it out');
  assert.strictEqual(read(repo).touchesGithub, true, 'the old path counts');
  repo.switch('main').branch('comes-and-goes').write('.github/y.yml', 'on: push\n').commit('Add one');
  repo.remove('.github/y.yml').commit('Remove it');
  assert.strictEqual(read(repo).touchesGithub, true, "a commit's change counts");
  repo.switch('main').branch('unreadable').write(latin1('.github/caf\xe9.yml'), 'on: push\n').commit('Add one');
  assert.strictEqual(read(repo).touchesGithub, true, "a name that isn't UTF-8 counts");
  repo.switch('main').branch('elsewhere').write('src/a.js', 'b();\n').commit('Change a source file');
  assert.strictEqual(read(repo).touchesGithub, false);
});

test('a PR with no description has an empty body', () => {
  const repo = makeRepo().branch('pr');
  repo.write('a.txt', 'a\n').commit('Add a');
  assert.deepStrictEqual(read(repo, null).pr, { number: 7, title: 'Add the notes', body: '', branch: '' });
});

test("the PR's branch name is kept with its title", () => {
  const repo = makeRepo().branch('pr');
  repo.write('a.txt', 'a\n').commit('Add a');
  const material = collect({ git: makeGit(repo.dir), baseSha: repo.sha('main'), headSha: repo.sha(),
    pr: { ...pr, headRef: 'notes/walrus-plan' } });
  assert.strictEqual(material.pr.branch, 'notes/walrus-plan');
});

test("a failed git call names only its subcommand and exit status, and git's message never reaches stderr", () => {
  const repo = makeRepo();
  // in a child process, so what git writes to stderr is caught here; the path holds a made-up private word. `held` is
  // all the error holds, as a crash would print it and its byte values read as text.
  const script = `const { makeGit } = require(${JSON.stringify(require.resolve('../collect'))});
    try { makeGit(process.argv[1])(['show', 'HEAD:docs/zebracorp-notes.md']); } catch (err) {
      const held = [require('util').inspect(err), ...Object.values(err).flat().map(String)].join('\\n');
      process.stdout.write(JSON.stringify({ message: err.message, held }));
    }`;
  const child = spawnSync(process.execPath, ['-e', script, repo.dir], { encoding: 'utf8' });
  assert.strictEqual(child.stderr, '');
  const { message, held } = JSON.parse(child.stdout);
  assert.strictEqual(message, 'git show failed (exit 128)');
  assert.doesNotMatch(held, /zebracorp/i);
});

test('collectTree: every file of the commit, its lines from 1, its images, what it cannot read', () => {
  const pic = png('tree');
  const repo = makeRepo({ 'a.txt': 'x\ny\n', 'img.png': pic, 'bin.dat': Buffer.from([1, 0, 2]),
    '.github/w.yml': 'on: push\n' });
  const m = collectTree({ git: makeGit(repo.dir), sha: repo.sha() });
  assert.strictEqual(m.scope, 'tree');
  assert.deepStrictEqual(m.pr, { number: null, title: '', body: '', branch: '' });
  assert.deepStrictEqual(m.commits, []);
  assert.deepStrictEqual(m.lines.filter((l) => l.path === 'a.txt'), [
    { path: 'a.txt', line: 1, text: 'x', commit: null }, { path: 'a.txt', line: 2, text: 'y', commit: null }]);
  assert.deepStrictEqual(m.images, [{ path: 'img.png', commit: null, mediaType: 'image/png', data: pic }]);
  assert.deepStrictEqual(m.notReviewed, [{ path: 'bin.dat', commit: null, why: 'binary' }]);
  assert.deepStrictEqual(m.paths, ['.github/w.yml', 'a.txt', 'bin.dat', 'img.png']);
  assert.strictEqual(m.touchesGithub, true);
});

test("collectMerges: each merge's own changes, with its title and no author", () => {
  const repo = makeRepo({ 'b.txt': 'same\n' });
  repo.branch('f1').write('a.txt', 'one\n').commit('One');
  repo.switch('main');
  const m1 = repo.merge('f1', {}, 'Add one (#1)');
  repo.branch('f2').write('a.txt', 'two\n').rename('b.txt', 'c.txt').commit('Two');
  repo.switch('main');
  const m2 = repo.merge('f2', {}, 'Two (#2)');
  const m = collectMerges({ git: makeGit(repo.dir),
    merges: [{ sha: m1, title: 'Add one' }, { sha: m2, title: 'Two' }] });
  assert.strictEqual(m.scope, 'merges');
  assert.deepStrictEqual(m.commits, [
    { sha: m1, short: short(m1), merge: true, author: null, committer: null, message: 'Add one' },
    { sha: m2, short: short(m2), merge: true, author: null, committer: null, message: 'Two' }]);
  assert.deepStrictEqual(m.lines, [
    { path: 'a.txt', line: 1, text: 'one', commit: short(m1) },
    { path: 'a.txt', line: 1, text: 'two', commit: short(m2) }]);
  assert.ok(m.paths.includes('c.txt'));
});

test('collectMerges: a binary changed in two merges is listed under each', () => {
  const repo = makeRepo({ 'b.txt': 'same\n' });
  repo.branch('f1').write('bin.dat', Buffer.from([1, 0, 2])).commit('One');
  repo.switch('main');
  const m1 = repo.merge('f1', {}, 'Add bin (#1)');
  repo.branch('f2').write('bin.dat', Buffer.from([3, 0, 4])).commit('Two');
  repo.switch('main');
  const m2 = repo.merge('f2', {}, 'Change bin (#2)');
  const m = collectMerges({ git: makeGit(repo.dir),
    merges: [{ sha: m1, title: 'Add bin' }, { sha: m2, title: 'Change bin' }] });
  assert.deepStrictEqual(m.notReviewed, [{ path: 'bin.dat', commit: short(m1), why: 'binary' },
    { path: 'bin.dat', commit: short(m2), why: 'binary' }]);
  assert.deepStrictEqual(m.paths, ['bin.dat']);
});
