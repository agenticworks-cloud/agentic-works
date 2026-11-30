'use strict';
// Reading a branch's commits for the repo tab (note 109, call 20): at most 30, what GitHub says of the branch, and the
// words for a failure.
const assert = require('assert');
const { readCommits, readCommit, isSha, COMMITS_SHOWN } = require('../src/repoCommits.js');
const { GitHubError } = require('../src/github.js');

const commit = (i) => ({ sha: String(i).padStart(7, '0'), headline: `Commit ${i}`, login: 'lee', name: 'Lee', at: '2026-11-29T10:00:00Z', url: `https://github.com/acme/widgets/commit/${i}` });
const many = (n) => Array.from({ length: n }, (_, i) => commit(i));
const REPO = { repo: 'acme/widgets', account: 'lee', branch: 'develop' };
const fake = (o = {}) => {
  const calls = [];
  const client = {
    getRepo: async () => ({ defaultBranch: 'main' }),
    hasBranch: async () => true,
    listCommits: async () => many(3),
    ...o,
  };
  const wrapped = new Proxy(client, { get: (t, m) => (...a) => { calls.push([m, ...a]); return t[m](...a); } });
  return { client: wrapped, calls };
};

(async () => {
  assert.strictEqual(COMMITS_SHOWN, 30);

  // more than 30 given: 30 shown, and there may be more
  {
    const r = await readCommits({ client: fake({ listCommits: async () => many(35) }).client, ...REPO });
    assert.deepStrictEqual([r.ok, r.commits.length, r.full], [true, 30, true]);
  }
  // the three readings start together: both others are asked while the list is still out
  {
    let release;
    const held = new Promise((r) => { release = r; });
    const { client, calls } = fake({ listCommits: () => held.then(() => many(3)) });
    const reading = readCommits({ client, ...REPO });
    await new Promise((r) => setTimeout(r, 5));
    assert.deepStrictEqual(calls.map(([m]) => m).sort(), ['getRepo', 'hasBranch', 'listCommits']);
    assert.deepStrictEqual(calls.find(([m]) => m === 'getRepo'), ['getRepo', 'acme', 'widgets']);
    release();
    assert.strictEqual((await reading).ok, true);
  }

  // full: GitHub gave all 30
  {
    const { client, calls } = fake({ listCommits: async () => many(30) });
    const r = await readCommits({ client, ...REPO });
    assert.deepStrictEqual([r.ok, r.commits.length, r.full], [true, 30, true]);
    assert.deepStrictEqual(calls.find(([m]) => m === 'listCommits'), ['listCommits', 'acme', 'widgets', 'develop', { perPage: 30 }]);
    assert.deepStrictEqual(calls.find(([m]) => m === 'hasBranch'), ['hasBranch', 'acme', 'widgets', 'develop']);
  }
  {
    const r = await readCommits({ client: fake({ listCommits: async () => many(29) }).client, ...REPO });
    assert.deepStrictEqual([r.ok, r.commits.length, r.full], [true, 29, false]);
  }

  // a branch GitHub no longer has wins over a failed list
  {
    const { client } = fake({ hasBranch: async () => false, listCommits: async () => { throw new GitHubError('notFound', 404, 'No commit found for SHA: develop'); } });
    assert.deepStrictEqual(await readCommits({ client, ...REPO }), { ok: false, missing: true });
  }
  // a repo this account cannot read answers 404 to everything: the repo is what is missing, not the branch
  {
    const nf = async () => { throw new GitHubError('notFound', 404, 'Not Found'); };
    const { client } = fake({ getRepo: nf, hasBranch: async () => false, listCommits: nf });
    assert.deepStrictEqual(await readCommits({ client, ...REPO }),
      { ok: false, error: { kind: 'notFound', message: 'GitHub has no acme/widgets that lee can read.' } });
  }
  // an empty repo: GitHub reads the repo, its default branch main, but has no branch at all and answers the list 409
  // "Git Repository is empty.": the words of an empty repo, never those of a missing branch (note 109, call 39)
  {
    const { client } = fake({ hasBranch: async () => false, listCommits: async () => { throw new GitHubError('empty', 409, 'Git Repository is empty.'); } });
    assert.deepStrictEqual(await readCommits({ client, ...REPO, branch: 'main' }),
      { ok: false, error: { kind: 'empty', message: 'acme/widgets has no commits yet.' } });
  }
  // an SSO failure carries GitHub's link
  {
    const url = 'https://github.com/orgs/acme/sso?authorization_request=1';
    const { client } = fake({ listCommits: async () => { throw new GitHubError('sso', 403, 'x', { ssoUrl: url }); } });
    assert.deepStrictEqual(await readCommits({ client, ...REPO }), { ok: false, error: { kind: 'sso', message: 'acme needs SSO authorization.', url } });
  }
  // a failing branch check alone does not spoil a list that was read
  {
    const { client } = fake({ hasBranch: async () => { throw new GitHubError('other', 500, 'down'); } });
    assert.strictEqual((await readCommits({ client, ...REPO })).ok, true);
  }

  // a commit's page: the merged PR into the branch, else the first merged one, else none; 50 files at most
  {
    const SHA = '4e2f9a1b2c3d4e5f60718293a4b5c6d7e8f90a1b';
    const file = (i) => ({ path: `f${i}.js`, additions: 1, deletions: 0 });
    const got = (n) => ({ sha: SHA, headline: 'H', rest: '', login: 'lee', name: 'Lee', at: 'x', url: 'u', additions: n, deletions: 0, files: Array.from({ length: n }, (_, i) => file(i)), filesMore: false });
    const pulls = [{ number: 52, merged: false, base: 'main' }, { number: 47, merged: true, base: 'develop' }];
    const run = (o, branch = 'develop') => readCommit({ client: fake({ getCommit: async () => got(3), commitPulls: async () => pulls, ...o }).client, ...REPO, branch, sha: SHA });
    const r = await run({});
    assert.deepStrictEqual([r.ok, r.pr, r.commit.files.length, r.commit.filesTotal, r.commit.filesMore], [true, { number: 47 }, 3, 3, false]);
    assert.deepStrictEqual((await run({ commitPulls: async () => [{ number: 5, merged: true, base: 'main' }, { number: 6, merged: true, base: 'x' }] })).pr, { number: 5 });
    assert.strictEqual((await run({ commitPulls: async () => [pulls[0]] })).pr, null);
    assert.strictEqual((await run({ commitPulls: async () => { throw new GitHubError('other', 500, 'down'); } })).pr, null);
    const big = await run({ getCommit: async () => ({ ...got(120), filesMore: true }) });
    assert.deepStrictEqual([big.commit.files.length, big.commit.filesTotal, big.commit.filesMore], [50, 120, true]);
    const e = await run({ getCommit: async () => { throw new GitHubError('notFound', 404, 'x'); } });
    assert.deepStrictEqual(e, { ok: false, error: { kind: 'notFound', message: 'GitHub has no acme/widgets that lee can read.' } });
  }

  // isSha: 7 to 40 characters of 0-9a-f
  for (const s of ['4e2f9a1', '4e2f9a1b2c3d4e5f60718293a4b5c6d7e8f90a1b']) assert.strictEqual(isSha(s), true, s);
  for (const s of ['4E2F9A1', '4e2f9a', '4e2f9a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2', 'zzzzzzz', '', null, undefined, 4, '4e2f9a1\n']) assert.strictEqual(isSha(s), false, String(s));

  console.log('REPO COMMITS OK');
})().catch((e) => { console.error(e); process.exit(1); });
