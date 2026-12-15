'use strict';
// The PR lists a repo's tab read last, kept on disk (note 106, "The PR list", 2026-12-15): one file per account and
// repo, with the lists of the branches read last, the latest first. What is kept is checked as it is read.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createPullLists } = require('../src/pullLists.js');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pull-lists-'));
const AT = '2026-12-15T17:12:00.000Z';
const PULL = {
  number: 562, title: 'feat(jwt-oidc-kit): JWT/OIDC protection test kit', author: 'mina', updatedAt: '2026-12-14T20:00:00Z',
  url: 'https://github.com/acme/widgets/pull/562', state: { text: 'CI failed: review and 2 more', dot: 'red' },
};
const WAITING = { ...PULL, number: 545, title: 'docs: deadlines', author: null, state: { text: 'waiting for GitHub', dot: 'running', settling: true } };
const CHOICES = [{ name: 'main', count: 0 }, { name: 'develop', count: 21 }];
const LIST = { pulls: [PULL, WAITING], total: 21, at: AT, choices: CHOICES };
const files = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []);

// nothing kept: none, and no branch read last
{
  const dir = path.join(root, 'empty');
  const lists = createPullLists({ dir });
  assert.strictEqual(lists.get('lee', 'acme/widgets', 'develop'), undefined);
  assert.strictEqual(lists.last('lee', 'acme/widgets'), null);
  assert.deepStrictEqual(files(dir), [], 'reading makes no folder');
}

// kept, and read back as it was kept: the repo and the account in any case (GitHub's have none), the branch as it is
{
  const dir = path.join(root, 'kept');
  const lists = createPullLists({ dir });
  assert.strictEqual(lists.set('lee', 'acme/widgets', 'develop', LIST), true);
  assert.deepStrictEqual(lists.get('lee', 'acme/widgets', 'develop'), LIST);
  assert.deepStrictEqual(lists.get('Lee', 'Acme/Widgets', 'develop'), LIST);
  assert.strictEqual(lists.get('lee', 'acme/widgets', 'Develop'), undefined, 'a branch name has case');
  assert.strictEqual(lists.get('mina', 'acme/widgets', 'develop'), undefined, "another account's is its own");
  assert.strictEqual(lists.get('lee', 'acme/gears', 'develop'), undefined);
  assert.strictEqual(lists.get('lee', 'acme/widgets', 'main'), undefined);
  assert.strictEqual(lists.last('lee', 'acme/widgets'), 'develop');
  assert.strictEqual(lists.last('LEE', 'ACME/WIDGETS'), 'develop');
  assert.strictEqual(lists.last('mina', 'acme/widgets'), null);
  // one file for the account and repo, the user's alone, whole: no temporary file is left
  const [name] = files(dir);
  assert.deepStrictEqual(files(dir), [name]);
  assert.ok(/^[0-9a-f]{32}\.json$/.test(name), name);
  if (process.platform !== 'win32') {
    assert.strictEqual(fs.statSync(path.join(dir, name)).mode & 0o777, 0o600);
    assert.strictEqual(fs.statSync(dir).mode & 0o777, 0o700);
  }
  // only what a list is made of is kept, and handed back
  assert.strictEqual(lists.set('lee', 'acme/widgets', 'main', { ...LIST, extra: 1, pulls: [{ ...PULL, body: 'the whole description' }] }), true);
  const back = lists.get('lee', 'acme/widgets', 'main');
  assert.deepStrictEqual(back, { ...LIST, pulls: [PULL] });
  assert.ok(!fs.readFileSync(path.join(dir, name), 'utf8').includes('the whole description'));
  // the branch read last is the one kept last, and the other branch's list stays
  assert.strictEqual(lists.last('lee', 'acme/widgets'), 'main');
  assert.deepStrictEqual(lists.get('lee', 'acme/widgets', 'develop'), LIST);
  // a list kept again for a branch replaces its own, and that branch is the one read last again
  const again = { ...LIST, total: 3, at: '2026-12-15T17:20:00.000Z' };
  assert.strictEqual(lists.set('lee', 'acme/widgets', 'develop', again), true);
  assert.deepStrictEqual([lists.get('lee', 'acme/widgets', 'develop'), lists.last('lee', 'acme/widgets')], [again, 'develop']);
  assert.deepStrictEqual(files(dir), [name]);
  // an empty list is a list
  assert.strictEqual(lists.set('lee', 'acme/widgets', 'release/2026.1', { ...LIST, pulls: [], total: 0 }), true);
  assert.deepStrictEqual(lists.get('lee', 'acme/widgets', 'release/2026.1').pulls, []);
}

// the five branches read last are kept for a repo, the oldest dropped
{
  const dir = path.join(root, 'five');
  const lists = createPullLists({ dir });
  for (const b of ['b1', 'b2', 'b3', 'b4', 'b5', 'b6']) assert.strictEqual(lists.set('lee', 'acme/widgets', b, LIST), true);
  assert.strictEqual(lists.get('lee', 'acme/widgets', 'b1'), undefined);
  for (const b of ['b2', 'b3', 'b4', 'b5', 'b6']) assert.deepStrictEqual(lists.get('lee', 'acme/widgets', b), LIST, b);
  assert.strictEqual(lists.last('lee', 'acme/widgets'), 'b6');
}

// what can't be a list, an account, a repo or a branch is not kept
{
  const dir = path.join(root, 'refused');
  const lists = createPullLists({ dir });
  const bad = [
    ['-lee', 'acme/widgets', 'main', LIST], ['lee', '../widgets', 'main', LIST], ['lee', 'acme/widgets', 'a b', LIST],
    ['lee', 'acme/widgets', '__proto__/..', LIST], ['lee', 'acme/widgets', 'main', null],
    ['lee', 'acme/widgets', 'main', { ...LIST, at: 'yesterday' }], ['lee', 'acme/widgets', 'main', { ...LIST, total: -1 }],
    ['lee', 'acme/widgets', 'main', { ...LIST, pulls: [{ ...PULL, number: '562' }] }],
    ['lee', 'acme/widgets', 'main', { ...LIST, pulls: [{ ...PULL, title: 5 }] }],
    ['lee', 'acme/widgets', 'main', { ...LIST, pulls: [{ ...PULL, state: { text: 'draft' } }] }],
    ['lee', 'acme/widgets', 'main', { ...LIST, pulls: Array.from({ length: 101 }, (_, i) => ({ ...PULL, number: i + 1 })) }],
    ['lee', 'acme/widgets', 'main', { ...LIST, choices: [{ name: 'a b', count: 1 }] }],
  ];
  for (const [account, repo, branch, list] of bad) assert.strictEqual(lists.set(account, repo, branch, list), false, JSON.stringify([account, repo, branch]));
  assert.deepStrictEqual(files(dir), []);
  assert.strictEqual(lists.get('-lee', 'acme/widgets', 'main'), undefined);
  assert.strictEqual(lists.last('lee', '../widgets'), null);
}

// a file that is not one of these counts as none, and the next list kept replaces it: not JSON, another version, a
// list that does not check, beside one that does too, or the file of another account and repo (a name is a hash of
// them)
{
  const dir = path.join(root, 'odd');
  const lists = createPullLists({ dir });
  assert.strictEqual(lists.set('lee', 'acme/widgets', 'main', LIST), true);
  const widgets = path.join(dir, files(dir)[0]);
  assert.strictEqual(lists.set('lee', 'acme/gears', 'main', LIST), true);
  const gears = path.join(dir, files(dir).find((n) => path.join(dir, n) !== widgets));
  const kept = JSON.parse(fs.readFileSync(widgets, 'utf8'));
  const odd = [
    'not json', '[]', JSON.stringify({ ...kept, version: 2 }), JSON.stringify({ ...kept, lists: {} }),
    JSON.stringify({ ...kept, lists: [{ ...kept.lists[0], pulls: [{ ...PULL, url: null }] }] }),
    JSON.stringify({ ...kept, lists: [{ ...kept.lists[0], branch: 'a b' }] }),
    JSON.stringify({ ...kept, lists: [kept.lists[0], { ...kept.lists[0], branch: 'develop', total: -1 }] }),
    fs.readFileSync(gears, 'utf8'),
  ];
  for (const text of odd) {
    fs.writeFileSync(widgets, text);
    assert.strictEqual(lists.get('lee', 'acme/widgets', 'main'), undefined, text.slice(0, 60));
    assert.strictEqual(lists.last('lee', 'acme/widgets'), null, text.slice(0, 60));
  }
  assert.strictEqual(lists.set('lee', 'acme/widgets', 'develop', LIST), true);
  assert.deepStrictEqual([lists.get('lee', 'acme/widgets', 'develop'), lists.get('lee', 'acme/widgets', 'main')], [LIST, undefined]);
  assert.deepStrictEqual(lists.get('lee', 'acme/gears', 'main'), LIST, "the other repo's stays");
}

// the repos written last are kept, the files of the others removed
{
  const dir = path.join(root, 'cap');
  const lists = createPullLists({ dir, filesKept: 3 });
  ['acme/a', 'acme/b', 'acme/c'].forEach((repo, i) => {
    const before = files(dir);
    assert.strictEqual(lists.set('lee', repo, 'main', LIST), true);
    // each written a minute after the one before, as the file system dates them, and all before this run
    const name = files(dir).find((n) => !before.includes(n));
    const t = new Date(Date.parse('2020-01-01T00:00:00Z') + i * 60000);
    fs.utimesSync(path.join(dir, name), t, t);
  });
  assert.strictEqual(lists.set('lee', 'acme/d', 'main', LIST), true);   // the fourth file removes the one written first
  assert.strictEqual(files(dir).length, 3);
  assert.strictEqual(lists.get('lee', 'acme/a', 'main'), undefined);
  for (const repo of ['acme/b', 'acme/c', 'acme/d']) assert.deepStrictEqual(lists.get('lee', repo, 'main'), LIST, repo);
}

// a write that fails part way, the disk full say: the lists kept before stay as they were, and no temporary file is left
{
  const dir = path.join(root, 'full');
  let full = false;
  const disk = { ...fs, writeFileSync: (f, data, o) => {
    if (!full) return fs.writeFileSync(f, data, o);
    fs.writeFileSync(f, String(data).slice(0, 20), o);
    throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' });
  } };
  const lists = createPullLists({ dir, fs: disk });
  assert.strictEqual(lists.set('lee', 'acme/widgets', 'main', LIST), true);
  const before = files(dir);
  full = true;
  assert.strictEqual(lists.set('lee', 'acme/widgets', 'main', { ...LIST, total: 3 }), false);
  assert.strictEqual(lists.set('lee', 'acme/widgets', 'develop', LIST), false);
  full = false;
  assert.deepStrictEqual([lists.get('lee', 'acme/widgets', 'main'), lists.last('lee', 'acme/widgets')], [LIST, 'main']);
  assert.deepStrictEqual(files(dir), before);
}

// a stale temporary file from a crashed process with this pid, left loose: the file written is still the user's alone
if (process.platform !== 'win32') {
  const dir = path.join(root, 'stale');
  const lists = createPullLists({ dir });
  assert.strictEqual(lists.set('lee', 'acme/widgets', 'main', LIST), true);
  const [name] = files(dir);
  const stale = path.join(dir, `${name}.${process.pid}.tmp`);
  fs.writeFileSync(stale, 'stale');
  fs.chmodSync(stale, 0o644);
  assert.strictEqual(lists.set('lee', 'acme/widgets', 'develop', LIST), true);
  assert.strictEqual(fs.statSync(path.join(dir, name)).mode & 0o777, 0o600, 'a stale temporary file does not lend its mode');
  assert.deepStrictEqual(files(dir), [name], 'no temporary file left');
  assert.deepStrictEqual(lists.get('lee', 'acme/widgets', 'develop'), LIST);
}

// a folder that can't be written: nothing is kept, and nothing throws
{
  const blocker = path.join(root, 'a-file');
  fs.writeFileSync(blocker, 'x');
  const lists = createPullLists({ dir: path.join(blocker, 'lists') });
  assert.strictEqual(lists.set('lee', 'acme/widgets', 'main', LIST), false);
  assert.strictEqual(lists.get('lee', 'acme/widgets', 'main'), undefined);
}

fs.rmSync(root, { recursive: true, force: true });
console.log('PULL LISTS OK');
