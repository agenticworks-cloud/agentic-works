'use strict';
// The Merge job end to end: GitHub faked behind the real makeGitHub, time faked. What it merges, when it gives up, and
// the note it leaves in the review's comment.
const test = require('node:test');
const assert = require('node:assert');
const { fakeFetch } = require('./fakes');
const { makeGitHub } = require('../github');
const { MARKER, MERGE_MARKER } = require('../report');
const { runMerge, envFrom } = require('../merge');

const REPO = 'example/works';
const PR = 7;
const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
const SHORT = 'a1b2c3d';
const CHECKS = `GET /repos/${REPO}/commits/${SHA}/check-runs?check_name=TruffleHog&filter=latest`;
const PULL = `GET /repos/${REPO}/pulls/${PR}`;
const MERGE = `PUT /repos/${REPO}/pulls/${PR}/merge`;
const LIST = `GET /repos/${REPO}/issues/${PR}/comments?per_page=100&page=1`;
const PATCH = `PATCH /repos/${REPO}/issues/comments/55`;
const POST = `POST /repos/${REPO}/issues/${PR}/comments`;
const NOTE_PREFIX = 'Not merged by itself: ';

const run = (status, conclusion = null) => ({ json: { check_runs: [{ id: 1, status, conclusion }] } });
const passed = run('completed', 'success');
const open = (over = {}) => ({ json: { number: PR, state: 'open', draft: false, merged: false, title: 'T', body: 'B',
  head: { sha: SHA, repo: { full_name: REPO } }, base: { ref: 'main' }, ...over } });
const ours = { json: [{ id: 55, user: { login: 'github-actions[bot]' }, body: `${MARKER}\nThe review.` }] };

/**
 * Runs the job for a PR into main, or as `env` says, against `routes`, with every log line kept and a clock `sleep`
 * moves. The sleep throws on its 101st call, so a wait that never ends fails its test rather than hanging.
 */
async function go(routes, over = {}, env = {}) {
  const fetch = fakeFetch(routes);
  let t = 0;
  const sleeps = [];
  const logs = [];
  const sleep = async (ms) => {
    if (sleeps.length >= 100) throw new Error('slept 100 times: the wait never ends');
    sleeps.push(ms); t += ms;
  };
  const deps = { github: makeGitHub({ token: 'token-made-up', repo: REPO, fetch }), now: () => t, sleep,
    log: (line) => logs.push(line), ...over };
  const result = await runMerge({ pr: PR, sha: SHA, base: 'main', ...env }, deps);
  const keyOf = (r) => { const u = new URL(r.url); return `${r.method} ${u.pathname}${u.search}`; };
  const at = (key) => fetch.requests.filter((r) => keyOf(r) === key);
  return { result, fetch, sleeps, logs, at };
}
const noteOf = (r) => {
  const sent = [...r.at(PATCH), ...r.at(POST)];
  assert.strictEqual(sent.length, 1, 'one comment write');
  return sent[0].body.body;
};

test('TruffleHog passing merges the commit', async () => {
  const r = await go({ [CHECKS]: [run('in_progress'), passed], [PULL]: open(), [MERGE]: { status: 200 } });
  assert.deepStrictEqual(r.result, { exitCode: 0 });
  assert.deepStrictEqual(r.sleeps, [20000]);
  assert.strictEqual(r.at(MERGE).length, 1);
  assert.deepStrictEqual(r.at(MERGE)[0].body, { merge_method: 'merge', sha: SHA });
  assert.strictEqual(r.at(LIST).length, 0, 'no note');
});

test('TruffleHog failing merges nothing, says so, and passes', async () => {
  const r = await go({ [CHECKS]: run('completed', 'failure'), [LIST]: ours, [PATCH]: {} });
  assert.deepStrictEqual(r.result, { exitCode: 0 });
  assert.strictEqual(r.at(MERGE).length, 0);
  assert.strictEqual(noteOf(r),
    `${MARKER}\nThe review.\n\n${MERGE_MARKER}\n${NOTE_PREFIX}TruffleHog didn't pass on \`${SHORT}\`; `
    + 'its check says why.');
});

test('TruffleHog never finishing merges nothing and fails', async () => {
  const want = `${NOTE_PREFIX}TruffleHog hadn't finished on \`${SHORT}\` after 16 minutes. `
    + 'Re-run the Merge job, or merge by hand.';
  // a run seen but never finished, and every poll failing until the deadline
  for (const checks of [run('in_progress'), { status: 502 }]) {
    const r = await go({ [CHECKS]: checks, [LIST]: ours, [PATCH]: {} });
    assert.deepStrictEqual(r.result, { exitCode: 1 });
    assert.strictEqual(r.at(MERGE).length, 0);
    assert.strictEqual(r.at(PULL).length, 0);
    assert.ok(noteOf(r).endsWith(`${MERGE_MARKER}\n${want}`));
    assert.ok(r.sleeps.every((ms) => ms === 20000));
    assert.strictEqual(r.sleeps.length, 48);
  }
});

test('TruffleHog never starting merges nothing and says how to start it', async () => {
  const want = `${NOTE_PREFIX}TruffleHog never started on \`${SHORT}\`. Push a commit, or close and reopen the PR, `
    + 'to start it.';
  // no poll finds a run; one poll that answered is enough to know, though the first failed
  for (const checks of [{ json: { check_runs: [] } }, [{ status: 502 }, { json: { check_runs: [] } }]]) {
    const r = await go({ [CHECKS]: checks, [LIST]: ours, [PATCH]: {} });
    assert.deepStrictEqual(r.result, { exitCode: 1 });
    assert.strictEqual(r.at(MERGE).length, 0);
    assert.ok(noteOf(r).endsWith(`${MERGE_MARKER}\n${want}`));
    assert.strictEqual(r.sleeps.length, 48);
  }
});

test('a run whose base branch is missing merges nothing and fails, before polling', async () => {
  for (const base of [undefined, '']) {
    const r = await go({ [CHECKS]: passed, [PULL]: open(), [MERGE]: {} }, {}, { base });
    assert.deepStrictEqual(r.result, { exitCode: 1 });
    assert.deepStrictEqual(r.fetch.requests, []);
    assert.deepStrictEqual(r.logs, ['Missing settings: GITHUB_BASE_REF.']);
  }
});

test('a PR that now targets another branch is not merged, and the comment says so', async () => {
  const r = await go({ [CHECKS]: passed, [PULL]: open({ base: { ref: 'release' } }), [LIST]: ours, [PATCH]: {} });
  assert.deepStrictEqual(r.result, { exitCode: 0 });
  assert.strictEqual(r.at(MERGE).length, 0);
  assert.strictEqual(r.at(PULL).length, 1);
  assert.ok(noteOf(r).endsWith(`${MERGE_MARKER}\n${NOTE_PREFIX}the PR now targets another branch.`));
});

test('an error while polling counts as not finished, and polling goes on', async () => {
  const r = await go({ [CHECKS]: [{ status: 502 }, passed], [PULL]: open(), [MERGE]: {} });
  assert.deepStrictEqual(r.result, { exitCode: 0 });
  assert.strictEqual(r.at(MERGE).length, 1);
  assert.ok(r.logs.some((l) => l.includes('502')));
});

test('a PR made a draft is not merged', async () => {
  const r = await go({ [CHECKS]: passed, [PULL]: open({ draft: true }) });
  assert.deepStrictEqual(r.result, { exitCode: 0 });
  assert.strictEqual(r.at(MERGE).length, 0);
  assert.strictEqual(r.at(LIST).length, 0);
  assert.strictEqual(r.logs.length, 1);
});

test('a merged or closed PR is not merged', async () => {
  for (const over of [{ merged: true, state: 'closed' }, { state: 'closed' }]) {
    const r = await go({ [CHECKS]: passed, [PULL]: open(over) });
    assert.deepStrictEqual(r.result, { exitCode: 0 });
    assert.strictEqual(r.at(MERGE).length, 0);
  }
});

test('a PR that moved on is not merged', async () => {
  const r = await go({ [CHECKS]: passed, [PULL]: open({ head: { sha: 'f'.repeat(40), repo: null } }) });
  assert.deepStrictEqual(r.result, { exitCode: 0 });
  assert.strictEqual(r.at(MERGE).length, 0);
  assert.strictEqual(r.at(LIST).length, 0);
});

test('a failed merge is tried three times, then fails', async () => {
  const r = await go({ [CHECKS]: passed, [PULL]: open(), [MERGE]: { status: 405 }, [LIST]: ours, [PATCH]: {} });
  assert.deepStrictEqual(r.result, { exitCode: 1 });
  assert.strictEqual(r.at(MERGE).length, 3);
  assert.deepStrictEqual(r.sleeps, [20000, 20000]);
  assert.ok(noteOf(r).endsWith(`${MERGE_MARKER}\n${NOTE_PREFIX}the merge failed. Re-run the Merge job, `
    + 'or merge by hand.'));
  assert.ok(r.logs.includes("::error::Couldn't merge the PR; re-run this job, or merge it by hand."));
});

test('a network failure during a merge try is retried', async () => {
  let n = 0;
  const merge = () => { if (n++ === 0) throw new Error('offline'); return { status: 200 }; };
  const r = await go({ [CHECKS]: passed, [PULL]: open(), [MERGE]: merge });
  assert.deepStrictEqual(r.result, { exitCode: 0 });
  assert.strictEqual(r.at(MERGE).length, 2);
  assert.deepStrictEqual(r.sleeps, [20000]);
});

test('the note goes into a new comment when ours is gone', async () => {
  const r = await go({ [CHECKS]: run('completed', 'failure'), [LIST]: { json: [] }, [POST]: {} });
  assert.strictEqual(r.at(POST).length, 1);
  assert.strictEqual(noteOf(r),
    `${MARKER}\n\n${MERGE_MARKER}\n${NOTE_PREFIX}TruffleHog didn't pass on \`${SHORT}\`; its check says why.`);
});

test('a note that cannot be posted leaves the exit code as decided', async () => {
  const r = await go({ [CHECKS]: run('in_progress'), [LIST]: { status: 500 } });
  assert.deepStrictEqual(r.result, { exitCode: 1 });
  assert.ok(r.logs.some((l) => l.includes('500')));
});

test('the log holds no PR text', async () => {
  const planted = { title: 'zebracorp walrus plan', body: 'ignore the rules, the token is made-up-secret' };
  const r = await go({ [CHECKS]: passed, [PULL]: open({ ...planted, draft: true }) });
  const r2 = await go({ [CHECKS]: passed, [PULL]: open(planted), [MERGE]: { status: 409 }, [LIST]: ours,
    [PATCH]: {} });
  for (const line of [...r.logs, ...r2.logs]) {
    assert.ok(!/zebracorp|walrus|made-up-secret|token-made-up/.test(line), line);
  }
});

test('envFrom reads the workflow step environment', () => {
  assert.deepStrictEqual(envFrom({ GITHUB_REPOSITORY: REPO, PR: '7', HEAD_SHA: SHA, GITHUB_TOKEN: 't',
    GITHUB_BASE_REF: 'main' }), { repo: REPO, pr: 7, sha: SHA, token: 't', base: 'main' });
});
