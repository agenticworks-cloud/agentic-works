'use strict';
// Publish's git runner and its reading of the private main's first-parent history, on temp repos built with real git:
// the title a merge recorded, the first-parent line after a commit, where a tree last stood, and a failed call's error.
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';
const test = require('node:test');
const assert = require('node:assert');
const { makeRepo } = require('../../security-review/test/gitRepo');
const { makeGit, authEnv, GitError } = require('../git');
const { treeOf, firstParents, findPlace, titleOf, subtreeOf, findSubtreePlace } = require('../history');

/** main with three merged PRs; returns the repo and the three merges' SHAs. */
function threeMerges() {
  const r = makeRepo({ 'a.txt': 'one\n' });
  const merges = [];
  for (const n of [1, 2, 3]) {
    r.branch(`p${n}`);
    r.write(`f${n}.txt`, `file ${n}\n`).commit(`Work ${n}`);
    r.switch('main');
    merges.push(r.merge(`p${n}`, {}, `Change ${['', 'one', 'two', 'three'][n]} (#${n})`));
  }
  return { r, merges };
}

test('titleOf: the title as the merge recorded it, without its number', () => {
  assert.deepStrictEqual(titleOf('Email: the inbox (note 117) (#12)'), { pr: 12, title: 'Email: the inbox (note 117)' });
  assert.deepStrictEqual(titleOf('Fix (#3) parsing (#14)\n\nbody'), { pr: 14, title: 'Fix (#3) parsing' });
  assert.deepStrictEqual(titleOf('Merge pull request #7 from acme/land\n\nLand the email part'),
    { pr: 7, title: 'Land the email part' });
  assert.strictEqual(titleOf('Merge pull request #7 from acme/land'), null);
  assert.strictEqual(titleOf('A commit'), null);
});

test('firstParents: the first-parent line after a commit, oldest first', () => {
  const { r, merges: [m1, m2, m3] } = threeMerges();
  const git = makeGit(r.dir);
  assert.deepStrictEqual(firstParents(git, m3, m1).map((c) => c.sha), [m2, m3]);
  const [, last] = firstParents(git, m3, m1);
  assert.strictEqual(last.parents[1], r.sha('p3'));
  assert.strictEqual(last.message, 'Change three (#3)');
  assert.strictEqual(last.short, m3.slice(0, 7));
  assert.strictEqual(last.tree, treeOf(git, m3));
  assert.strictEqual(last.time, Number(r.git('log', '-1', '--format=%ct', m3)));
  const all = firstParents(git, m3);
  assert.strictEqual(all[0].message, 'First commit');
  assert.deepStrictEqual(all[0].parents, []);
  assert.strictEqual(all.length, 4);
});

test('findPlace: the newest first-parent commit with that tree', () => {
  const { r, merges: [m1, m2] } = threeMerges();
  r.branch('undo').remove('f2.txt').commit('Undo two');
  const onlyOnBranch = treeOf(makeGit(r.dir), 'HEAD');
  r.remove('f3.txt').commit('Undo three');
  r.switch('main');
  const m4 = r.merge('undo', {}, 'Undo (#4)');
  const git = makeGit(r.dir);
  assert.strictEqual(findPlace(git, m4, treeOf(git, m1)), m4);
  assert.strictEqual(findPlace(git, m4, onlyOnBranch), null);
  assert.strictEqual(findPlace(git, m4, treeOf(git, m2)), m2);
});

/** Merges one PR that writes `files` onto main; returns the merge's SHA. */
function mergePr(r, name, files) {
  r.branch(name);
  for (const [file, text] of Object.entries(files)) r.write(file, text);
  r.commit(`Work ${name}`);
  r.switch('main');
  return r.merge(name, {}, `Change ${name} (#1)`);
}

test("subtreeOf: a folder's tree, and null where the commit has no such folder", () => {
  const r = makeRepo({ 'a.txt': 'one\n' });
  const git = makeGit(r.dir);
  const first = r.sha();
  const merged = mergePr(r, 'p1', { 'site/index.html': '<p>hi</p>\n' });
  assert.strictEqual(subtreeOf(git, first, 'site'), null);
  assert.strictEqual(subtreeOf(git, merged, 'site'), r.git('rev-parse', `${merged}:site`));
  assert.strictEqual(subtreeOf(git, merged, 'a.txt'), null);   // a file, not a folder
  assert.strictEqual(subtreeOf(git, merged, 'nope'), null);
});

test('findSubtreePlace: the newest commit up to end whose folder is that tree, end included', () => {
  const r = makeRepo({ 'a.txt': 'one\n' });
  const git = makeGit(r.dir);
  const m2 = mergePr(r, 'p2', { 'site/index.html': '<p>hi</p>\n' });
  const T = r.git('rev-parse', `${m2}:site`);
  const m3 = mergePr(r, 'p3', { 'a.txt': 'two\n' });
  const m4 = mergePr(r, 'p4', { 'site/index.html': '<p>new</p>\n' });
  const U = r.git('rev-parse', `${m4}:site`);
  assert.strictEqual(findSubtreePlace(git, m4, 'site', T), m3);
  assert.strictEqual(findSubtreePlace(git, m3, 'site', T), m3);
  assert.strictEqual(findSubtreePlace(git, m4, 'site', U), m4);
  assert.strictEqual(findSubtreePlace(git, m2, 'site', U), null);   // U only after end
  assert.strictEqual(findSubtreePlace(git, m4, 'site', 'f'.repeat(40)), null);
});

test("git: a failure says its subcommand and exit; git's words stay on the error", () => {
  const r = makeRepo({ 'a.txt': 'one\n' });
  const git = makeGit(r.dir);
  assert.throws(() => git(['rev-parse', '--verify', 'nope']), (err) => {
    assert.ok(err instanceof GitError);
    assert.strictEqual(err.name, 'GitError');
    assert.strictEqual(err.message, 'git rev-parse failed (exit 128)');
    assert.strictEqual(err.code, 128);
    assert.notStrictEqual(err.stderr, '');
    return true;
  });
  assert.match(git(['hash-object', '--stdin'], { input: 'hello\n' }), /^[0-9a-f]{40}\n$/);
  assert.ok(Buffer.isBuffer(git(['rev-parse', 'HEAD'], { buffer: true })));
  assert.strictEqual(authEnv('t0k').GIT_CONFIG_VALUE_0,
    `AUTHORIZATION: basic ${Buffer.from('x-access-token:t0k').toString('base64')}`);
  assert.strictEqual(authEnv('t0k').GIT_CONFIG_COUNT, '1');
  assert.strictEqual(authEnv('t0k').GIT_CONFIG_KEY_0, 'http.extraHeader');
});
