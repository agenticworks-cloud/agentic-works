'use strict';
// GitHub GraphQL client (design 530, "The query" and "Polling"); a fake request, never the network.
const test = require('node:test'); const assert = require('node:assert');
const { createClient, GitHubError, normalizeChecks } = require('../src/github');
const page1 = require('./fixtures/list-page1.json');
const page2 = require('./fixtures/list-page2.json');
const detail = require('./fixtures/detail-pr.json');

/** A fake request that records calls and answers from a queue (or a function). */
function fake(...answers) {
  const calls = [];
  const request = async (token, body) => {
    calls.push({ token, body });
    const a = answers.length > 1 ? answers.shift() : answers[0];
    const r = typeof a === 'function' ? a(body) : a;
    if (r instanceof Error) throw r;
    return r;
  };
  return { calls, request };
}
const ok = (json, headers = {}) => ({ status: 200, headers, json });
const fail = (status, json = null, headers = {}) => ({ status, headers, json });
const kindOf = (kind, extra = {}) => (e) => e instanceof GitHubError && e.kind === kind
  && Object.entries(extra).every(([k, v]) => e[k] === v);

test('listPrs maps fixture fields to ListItem and sends the search query', async () => {
  const f = fake(ok({ data: { search: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [page1.data.search.nodes[1]] }, rateLimit: page1.data.rateLimit } }));
  const r = await createClient({ request: f.request }).listPrs('tok');
  assert.deepStrictEqual(r.items, [{
    id: 'PR_2', url: 'https://github.com/acme/api/pull/2', updatedAt: '2026-01-02T00:00:00Z', headOid: 'oid2',
    mergeable: 'UNKNOWN', canUpdateBranch: false, mergeState: 'UNKNOWN', isDraft: true, reviewDecision: 'REVIEW_REQUIRED', rollup: null,
  }]);
  assert.match(f.calls[0].body.query, /viewerCanUpdateBranch/);
  assert.deepStrictEqual(r.rateLimit, { remaining: 4990, resetAt: '2026-01-01T01:00:00Z', cost: 1 });
  assert.strictEqual(f.calls[0].token, 'tok');
  assert.strictEqual(f.calls[0].body.variables.q, 'is:pr is:open author:@me archived:false');
  assert.match(f.calls[0].body.query, /first: 50/);
  assert.match(f.calls[0].body.query, /rateLimit \{ remaining resetAt cost \}/);
});

test('paginates search', async () => {
  const f = fake(ok(page1), ok(page2));
  const r = await createClient({ request: f.request }).listPrs('tok');
  assert.deepStrictEqual(r.items.map((i) => i.id), ['PR_1', 'PR_2', 'PR_3']);
  assert.strictEqual(r.items[0].rollup, 'SUCCESS');
  assert.strictEqual(r.items[2].rollup, null);
  assert.strictEqual(f.calls.length, 2);
  assert.ok(!f.calls[0].body.variables.after);
  assert.strictEqual(f.calls[1].body.variables.after, 'CUR1');
  assert.strictEqual(r.rateLimit.remaining, 4989);
  assert.strictEqual(r.rateLimit.cost, 2);
});

test('listPrs stops after 4 pages', async () => {
  const f = fake(ok(page1));
  const r = await createClient({ request: f.request }).listPrs('tok');
  assert.strictEqual(f.calls.length, 4);
  assert.strictEqual(r.items.length, 8);
});

test('detailPrs reads six PRs to a request and maps one PR to the exact Pr', async () => {
  const known = { PR_7: detail.data.nodes[0], PR_8: {} };   // PR_8 is no PR; of the others GitHub shows nothing
  const f = fake((body) => ok({ data: { nodes: body.variables.ids.map((id) => known[id] || null), rateLimit: { remaining: 4900, resetAt: 'r', cost: 1 } } }));
  const ids = Array.from({ length: 13 }, (_, i) => `PR_${i}`);
  const r = await createClient({ request: f.request }).detailPrs('tok', ids);
  assert.deepStrictEqual(f.calls.map((c) => c.body.variables), [{ ids: ids.slice(0, 6) }, { ids: ids.slice(6, 12) }, { ids: ['PR_12'] }]);
  assert.match(f.calls[0].body.query, /isDraft createdAt updatedAt/);
  assert.match(f.calls[0].body.query, /reviewThreads\(first: 50\) \{ nodes \{ isResolved \} \}/, 'not what a thread says: nothing shows it, and it was most of what a reading cost');
  assert.deepStrictEqual(r.prs, [{
    id: 'PR_7', url: 'https://github.com/acme/widgets/pull/7', number: 7, title: 'Add widget', repo: 'acme/widgets', account: '',
    state: 'OPEN', author: 'octo-dev', origin: null, canUpdateBranch: false, isDraft: false, createdAt: '2025-12-01T00:00:00Z', updatedAt: '2026-01-05T00:00:00Z', headOid: 'head7', mergeable: 'MERGEABLE', mergeState: 'BLOCKED',
    reviewDecision: 'REVIEW_REQUIRED',
    checks: [{ name: 'test', state: 'success' }, { name: 'ci/legacy', state: 'pending', commitStatus: true }],
    reviews: [
      { body: 'looks fine', state: 'COMMENTED', commitOid: 'head7', submittedAt: '2026-01-05T00:01:00Z' },
      { body: '', state: 'CHANGES_REQUESTED', commitOid: null, submittedAt: '2026-01-05T00:02:00Z' },
    ],
    unresolvedThreads: 2,
    asked: [], canAsk: false,
    mergeMethods: { squash: true, merge: false, rebase: true },
  }]);
  assert.strictEqual(r.rateLimit.cost, 3);
  const none = fake(ok(page1));
  assert.deepStrictEqual((await createClient({ request: none.request }).detailPrs('tok', [])).prs, []);
  assert.strictEqual(none.calls.length, 0);
});

test('prByUrl uses resource(url:) and returns a Pr or null', async () => {
  const f = fake(ok({ data: { resource: detail.data.nodes[0], rateLimit: { remaining: 1, resetAt: 'r', cost: 1 } } }));
  const c = createClient({ request: f.request });
  const pr = await c.prByUrl('tok', 'https://github.com/acme/widgets/pull/7');
  assert.strictEqual(pr.number, 7);
  assert.strictEqual(pr.account, '');
  assert.strictEqual(f.calls[0].body.variables.url, 'https://github.com/acme/widgets/pull/7');
  assert.match(f.calls[0].body.query, /resource\(url:/);
  assert.match(f.calls[0].body.query, /\bstate\b/);
  assert.match(f.calls[0].body.query, /author \{ login \}/);
  assert.strictEqual(pr.state, 'OPEN');
  assert.strictEqual(pr.author, 'octo-dev');
  for (const resource of [null, { __typename: 'Issue' }, {}]) {
    const g = fake(ok({ data: { resource, rateLimit: { remaining: 1, resetAt: 'r', cost: 1 } } }));
    assert.strictEqual(await createClient({ request: g.request }).prByUrl('tok', 'https://github.com/acme/widgets/issues/1'), null);
  }
});

test('normalizes status contexts', () => {
  assert.deepStrictEqual(normalizeChecks([
    { __typename: 'StatusContext', context: 'ci/legacy', state: 'ERROR' },
    { __typename: 'StatusContext', context: 'ci/other', state: 'PENDING' },
    { __typename: 'CheckRun', name: 'test', status: 'IN_PROGRESS' },
    { __typename: 'CheckRun', name: 'build', status: 'COMPLETED', conclusion: 'TIMED_OUT' },
  ]).map((c) => c.state), ['failure', 'pending', 'pending', 'failure']);
  assert.deepStrictEqual(normalizeChecks([
    { __typename: 'StatusContext', context: 'a', state: 'EXPECTED' },
    { __typename: 'StatusContext', context: 'b', state: 'FAILURE' },
    { __typename: 'StatusContext', context: 'c', state: 'SUCCESS' },
    { __typename: 'CheckRun', name: 'd', status: 'COMPLETED', conclusion: 'NEUTRAL' },
    { __typename: 'CheckRun', name: 'e', status: 'COMPLETED', conclusion: 'SKIPPED' },
    { __typename: 'CheckRun', name: 'f', status: 'COMPLETED', conclusion: 'CANCELLED' },
    { __typename: 'CheckRun', name: 'g', status: 'COMPLETED', conclusion: 'ACTION_REQUIRED' },
    { __typename: 'CheckRun', name: 'h', status: 'COMPLETED', conclusion: 'STARTUP_FAILURE' },
    { __typename: 'CheckRun', name: 'i', status: 'COMPLETED', conclusion: 'FAILURE' },
    { __typename: 'CheckRun', name: 'j', status: 'QUEUED' },
  ]), [
    { name: 'a', state: 'pending', commitStatus: true }, { name: 'b', state: 'failure', commitStatus: true },
    { name: 'c', state: 'success', commitStatus: true },
    { name: 'd', state: 'success' }, { name: 'e', state: 'success' }, { name: 'f', state: 'failure' },
    { name: 'g', state: 'failure' }, { name: 'h', state: 'failure' }, { name: 'i', state: 'failure' }, { name: 'j', state: 'pending' },
  ]);
  assert.deepStrictEqual(normalizeChecks(null), []);
});

test('a commit status is marked as one, a check run is not', () => {
  // A bot can hold a commit status pending until a person approves (design 530, "States", rule 6).
  const [status, untyped, run] = normalizeChecks([
    { __typename: 'StatusContext', context: 'sign-off', state: 'PENDING' },
    { context: 'old/ci', state: 'PENDING' },
    { __typename: 'CheckRun', name: 'test', status: 'IN_PROGRESS' },
  ]);
  assert.strictEqual(status.commitStatus, true);
  assert.strictEqual(untyped.commitStatus, true, 'a status read without its __typename');
  assert.strictEqual(run.commitStatus, undefined);
});

// ---- a workflow that ran more than once on a commit (design 530, "Which run of a check counts")
/** A check of a workflow's run: `no` is the run's number; ids grow with time. */
const inRun = (no, id, name, conclusion, { event = 'pull_request', workflow = 'W_ci' } = {}) => ({
  __typename: 'CheckRun', name, status: conclusion === 'RUNNING' ? 'IN_PROGRESS' : 'COMPLETED', conclusion: conclusion === 'RUNNING' ? null : conclusion,
  databaseId: id, checkSuite: { workflowRun: { runNumber: no, event, workflow: { id: workflow } } },
});
/** What counts of these checks, whichever way round GitHub lists them. */
function counted(...nodes) {
  const say = (list) => normalizeChecks(list).map((c) => `${c.name} ${c.state}`).sort();
  assert.deepStrictEqual(say([...nodes].reverse()), say(nodes), 'the order of the list says nothing');
  return say(nodes);
}

test('of a check that ran again on the commit the newest run counts', () => {
  const twice = (first, then) => counted(inRun(1, 10, 'review', first), inRun(2, 20, 'review', then));
  for (const first of ['CANCELLED', 'FAILURE', 'SUCCESS', 'SKIPPED', 'RUNNING']) {
    assert.deepStrictEqual(twice(first, 'SUCCESS'), ['review success'], first);
    assert.deepStrictEqual(twice(first, 'RUNNING'), ['review pending'], first);
    assert.deepStrictEqual(twice(first, 'FAILURE'), ['review failure'], first);
    assert.deepStrictEqual(twice(first, 'CANCELLED'), ['review failure'], `${first}, then cancelled: that run has not finished`);
  }
  assert.deepStrictEqual(counted(inRun(1, 10, 'review', 'CANCELLED')), ['review failure'], 'cancelled, and never run again');
  assert.deepStrictEqual(counted(inRun(1, 10, 'review', 'FAILURE'), inRun(2, 20, 'review', 'CANCELLED'), inRun(3, 30, 'review', 'SUCCESS')), ['review success']);
  // an older run that a person starts again keeps its number, but its checks are new, and so are their ids
  assert.deepStrictEqual(counted(inRun(1, 30, 'review', 'SUCCESS'), inRun(2, 20, 'review', 'CANCELLED')), ['review success']);
  assert.deepStrictEqual(counted(null, inRun(1, 10, 'review', 'CANCELLED'), inRun(2, 20, 'review', 'SUCCESS'), null), ['review success'], 'one given as null is none');
});

test('checks that only share a name all count', () => {
  const both = (a, b) => assert.deepStrictEqual(counted(a, b), ['test failure', 'test success']);
  both(inRun(1, 10, 'test', 'FAILURE'), inRun(1, 20, 'test', 'SUCCESS'));   // two jobs of one run, as a matrix can make them
  both(inRun(1, 10, 'test', 'CANCELLED'), inRun(1, 20, 'test', 'SUCCESS'));
  both(inRun(1, 10, 'test', 'CANCELLED'), inRun(2, 20, 'test', 'SUCCESS', { workflow: 'W_other' }));
  both(inRun(1, 10, 'test', 'CANCELLED', { event: 'push' }), inRun(2, 20, 'test', 'SUCCESS'));
  // another app's check is of no workflow
  for (const checkSuite of [{ workflowRun: null }, null, undefined]) {
    both({ ...inRun(1, 10, 'test', 'CANCELLED'), checkSuite }, { ...inRun(2, 20, 'test', 'SUCCESS'), checkSuite });
    both({ ...inRun(1, 10, 'test', 'CANCELLED'), checkSuite }, inRun(2, 20, 'test', 'SUCCESS'));
    both(inRun(1, 10, 'test', 'CANCELLED'), { ...inRun(2, 20, 'test', 'SUCCESS'), checkSuite });
  }
  both(inRun(1, 10, 'test', 'CANCELLED'), { __typename: 'StatusContext', context: 'test', state: 'SUCCESS' });
});

test('a run that skips a check does not undo what an older one found', () => {
  assert.deepStrictEqual(counted(inRun(1, 10, 'test', 'FAILURE'), inRun(2, 20, 'test', 'SKIPPED'), inRun(2, 21, 'labels', 'SUCCESS')),
    ['labels success', 'test failure', 'test success']);
  // An edit of the PR's text cancels the run, and the new one has nothing to do for an edit: the check never ran
  assert.deepStrictEqual(counted(inRun(1, 10, 'analyze', 'CANCELLED'), inRun(1, 11, 'release', 'SKIPPED'), inRun(2, 20, 'analyze', 'SKIPPED'), inRun(2, 21, 'release', 'SKIPPED')),
    ['analyze failure', 'analyze success', 'release success', 'release success']);
});

test('a cancelled check does not count while its workflow runs again, nor when the new run finds it needs none', () => {
  const first = [inRun(1, 10, 'changes', 'CANCELLED'), inRun(1, 11, 'build', 'CANCELLED'), inRun(1, 12, 'shard ${{ matrix.n }}', 'CANCELLED')];
  assert.deepStrictEqual(counted(...first, inRun(2, 20, 'changes', 'RUNNING')), ['changes pending'], 'it has not come to the others yet');
  assert.deepStrictEqual(counted(...first, inRun(2, 20, 'changes', 'SUCCESS'), inRun(2, 21, 'build', 'SKIPPED'), inRun(2, 22, 'shard 1', 'SUCCESS')),
    ['build success', 'changes success', 'shard 1 success']);
  assert.deepStrictEqual(counted(...first, inRun(2, 20, 'changes', 'FAILURE')), ['changes failure']);
  assert.deepStrictEqual(counted(...first, inRun(2, 20, 'changes', 'CANCELLED')), ['build failure', 'changes failure', 'shard ${{ matrix.n }} failure'], 'the new run was cancelled too');
  assert.strictEqual(counted(...first, inRun(2, 20, 'changes', 'SUCCESS', { event: 'push' })).length, 4, 'a run for another event is none of its');
  // what failed stands till it has run again, and an older run says nothing of a newer one
  assert.deepStrictEqual(counted(inRun(1, 11, 'build', 'FAILURE'), inRun(2, 20, 'changes', 'RUNNING')), ['build failure', 'changes pending']);
  assert.deepStrictEqual(counted(inRun(1, 10, 'changes', 'SUCCESS'), inRun(2, 20, 'build', 'CANCELLED')), ['build failure', 'changes success']);
});

test('a PR whose edit started its review again says merge, not that CI failed, wherever it is read', async () => {
  const { rowState } = require('../src/model');
  const pr = JSON.parse(JSON.stringify(detail.data.nodes[0]));
  Object.assign(pr, { mergeStateStatus: 'CLEAN', reviewDecision: 'APPROVED', reviews: { nodes: [] }, reviewThreads: { nodes: [] } });
  const review = { event: 'pull_request_target', workflow: 'W_review' };
  pr.commits.nodes[0].commit.statusCheckRollup.contexts = { pageInfo: { hasNextPage: false }, nodes: [
    inRun(165, 100000000010, 'review', 'CANCELLED', review), inRun(166, 100000000040, 'review', 'SUCCESS', review),
    inRun(40, 100000000020, 'test', 'SUCCESS'), inRun(41, 100000000021, 'test', 'SUCCESS', { event: 'push' }),
    inRun(12, 100000000030, 'test', 'SUCCESS', { workflow: 'W_other' }),   // another workflow's of the same name: not that one again
  ] };
  const whole = { nodes: [pr], resource: pr, repository: { pullRequests: { totalCount: 1, nodes: [pr] }, pullRequest: pr }, rateLimit: RL };
  const c = createClient({ request: fake(({ query }) => ok({ data: answered(query, whole) })).request });
  const read = [(await c.detailPrs('tok', ['PR_7'])).prs[0], await c.prByUrl('tok', pr.url), (await c.repoPulls('tok', WIDGETS)).prs[0], await c.pullPage('tok', { ...WIDGETS, number: 7 })];
  for (const p of read) {
    assert.deepStrictEqual(p.checks, ['review', 'test', 'test', 'test'].map((name) => ({ name, state: 'success' })));
    assert.strictEqual(rowState(p).text, 'merge');
  }
});

test('a sign-in that may not read workflow runs still gets its PRs, with every run of a check counted', async () => {
  const pr = JSON.parse(JSON.stringify(detail.data.nodes[0]));
  const hidden = (c) => ({ ...c, checkSuite: { workflowRun: null } });
  pr.commits.nodes[0].commit.statusCheckRollup.contexts.nodes = [hidden(inRun(1, 10, 'review', 'CANCELLED')), hidden(inRun(2, 20, 'review', 'SUCCESS'))];
  const denied = (...rest) => ({ type: 'FORBIDDEN', message: 'Resource not accessible by personal access token',
    path: ['nodes', 0, 'commits', 'nodes', 0, 'commit', 'statusCheckRollup', 'contexts', 'nodes', 0, ...rest] });
  const read = (...errors) => createClient({ request: fake(ok({ data: { nodes: [pr], rateLimit: RL }, errors })).request }).detailPrs('tok', ['PR_7']);
  assert.deepStrictEqual((await read(denied('checkSuite', 'workflowRun'), denied('checkSuite', 'workflowRun', 'workflow'))).prs[0].checks,
    [{ name: 'review', state: 'failure' }, { name: 'review', state: 'success' }]);
  // a check it may not read at all is an error for the whole, as ever: it could be the one that failed
  await assert.rejects(read(denied('checkSuite', 'workflowRun'), denied()), kindOf('partial'));
});

test('errors map to kinds', async () => {
  const call = (r) => createClient({ request: fake(r).request }).listPrs('tok');
  await assert.rejects(call(fail(401, { message: 'Bad credentials' })), kindOf('auth', { status: 401 }));
  await assert.rejects(call(fail(429)), kindOf('throttle', { status: 429 }));
  await assert.rejects(call(fail(403, null, { 'retry-after': '30' })), kindOf('throttle', { retryAfterMs: 30000 }));
  await assert.rejects(call(fail(429, null, { 'retry-after': '30' })), kindOf('throttle', { retryAfterMs: 30000 }));
  await assert.rejects(call(fail(403, { message: 'You have exceeded a secondary rate limit.' })), kindOf('throttle'));
  await assert.rejects(call(fail(403, { message: 'Resource not accessible' })), kindOf('http', { status: 403 }));
  await assert.rejects(call(fail(502)), kindOf('http', { status: 502 }));
  await assert.rejects(call(ok({ data: null, errors: [{ message: 'SAML enforcement' }, { message: 'second' }] })), (e) => kindOf('partial')(e) && e.message === 'SAML enforcement');
  for (const code of ['ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT']) {
    await assert.rejects(call(Object.assign(new Error(code), { code })), kindOf('offline'));
  }
});

test('merge sends mergePullRequest and maps errors to refused', async () => {
  const f = fake(ok({ data: { mergePullRequest: { pullRequest: { id: 'PR_7' } } } }));
  const c = createClient({ request: f.request });
  assert.strictEqual(await c.merge('tok', { id: 'PR_7', method: 'SQUASH', expectedHeadOid: 'head7' }), undefined);
  assert.match(f.calls[0].body.query, /mergePullRequest/);
  assert.deepStrictEqual(f.calls[0].body.variables.input, { pullRequestId: 'PR_7', mergeMethod: 'SQUASH', expectedHeadOid: 'head7' });
  const g = fake(ok({ data: null, errors: [{ message: 'Head branch was modified' }] }));
  await assert.rejects(createClient({ request: g.request }).merge('tok', { id: 'PR_7', method: 'MERGE', expectedHeadOid: 'x' }),
    (e) => kindOf('refused')(e) && e.message === 'Head branch was modified');
  const h = fake(fail(401));
  await assert.rejects(createClient({ request: h.request }).merge('tok', { id: 'PR_7', method: 'MERGE', expectedHeadOid: 'x' }), kindOf('auth'));
});

test('updateBranch merges the base in, guarded by the head commit; errors map to refused', async () => {
  const f = fake(ok({ data: { updatePullRequestBranch: { pullRequest: { id: 'PR_7' } } } }));
  const c = createClient({ request: f.request });
  assert.strictEqual(await c.updateBranch('tok', { id: 'PR_7', expectedHeadOid: 'head7' }), undefined);
  assert.match(f.calls[0].body.query, /updatePullRequestBranch/);
  assert.deepStrictEqual(f.calls[0].body.variables.input, { pullRequestId: 'PR_7', expectedHeadOid: 'head7', updateMethod: 'MERGE' });
  const g = fake(ok({ data: null, errors: [{ message: 'merge conflict between base and head' }] }));
  await assert.rejects(createClient({ request: g.request }).updateBranch('tok', { id: 'PR_7', expectedHeadOid: 'x' }),
    (e) => kindOf('refused')(e) && e.message === 'merge conflict between base and head');
  await assert.rejects(createClient({ request: () => Promise.resolve({ status: 200, headers: {}, json: null }) }).updateBranch('tok', { id: 'PR_7' }),
    (e) => e instanceof GitHubError);
});

test('a 2xx without JSON data is an http error, never an empty success', async () => {
  const bad = [ok(null), ok({ data: null }), ok({})];
  for (const r of bad) {
    await assert.rejects(createClient({ request: fake(r).request }).listPrs('tok'), kindOf('http', { status: 200 }));
  }
  await assert.rejects(createClient({ request: fake(ok(null)).request }).detailPrs('tok', ['PR_1']), kindOf('http', { status: 200 }));
  await assert.rejects(createClient({ request: fake(ok({ data: null })).request }).detailPrs('tok', ['PR_1']), kindOf('http', { status: 200 }));
});

// ---- a PR with more than 100 checks (design 530, "All of a PR's checks")
const passed = (n, from = 1) => Array.from({ length: n }, (_, i) => inRun(1, from + i, `job ${from + i}`, 'SUCCESS'));
const says = (pr) => require('../src/model').rowState(pr).text;
const MORE = { name: 'more checks', state: 'pending' };

/**
 * A client of a GitHub that has these PRs, by id, each with its checks, all approved; `since` says what became of one after its
 * id was given: null for a PR that GitHub no longer shows. Of a PR's checks an answer has what the query asks for: so many from
 * the first, or from the place a cursor names, and for a cursor that names none from the first again, as GitHub does. `cursor`
 * writes such a place; `spoil` may change an answer on its way, keep it waiting, or give an error. `busy.most` is the most
 * requests that were under way at once.
 */
function gitHub(lists, { cursor = (place) => `at${place}`, spoil = (answer) => answer, since = {} } = {}) {
  const asked = [], busy = { now: 0, most: 0 };
  const rollup = (id, query, after) => {
    const [, first, further] = /contexts\(first: (\d+)(, after: \$after)?\)/.exec(query);
    const from = further ? Math.max(0, lists[id].findIndex((_, i) => cursor(i, id) === after)) : 0;
    const to = Math.min(lists[id].length, from + Number(first));
    return { __typename: 'StatusCheckRollup', id: `SCR_${id}`,
      contexts: { pageInfo: { hasNextPage: to < lists[id].length, endCursor: cursor(to, id) }, nodes: lists[id].slice(from, to) } };
  };
  const pr = (id, query) => (since[id] === null ? null : { ...detail.data.nodes[0], __typename: 'PullRequest', id, mergeStateStatus: 'CLEAN', reviewDecision: 'APPROVED',
    reviews: { nodes: [] }, reviewThreads: { nodes: [] }, commits: { nodes: [{ commit: { statusCheckRollup: lists[id].length ? rollup(id, query) : null } }] }, ...since[id] });
  const request = async (token, { query, variables }) => {
    if (token !== 'tok') return fail(401);   // every request needs the sign-in, not the first alone
    asked.push(variables);
    busy.most = Math.max(busy.most, ++busy.now);
    const onlyIds = !/contexts/.test(query);
    const nodes = (variables.ids || Object.keys(lists)).map((id) => (onlyIds ? { id } : id.startsWith('SCR_') ? rollup(id.slice(4), query, variables.after) : pr(id, query)));
    const whole = { nodes, resource: nodes[0], repository: { pullRequests: { totalCount: nodes.length, nodes }, pullRequest: nodes[0] },
      rateLimit: { remaining: 100 - asked.length, resetAt: 'r', cost: 1 } };
    const answer = await spoil(ok({ data: answered(query, whole) }), variables);
    busy.now--;
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { client: createClient({ request }), asked, busy };
}

test('every check of a PR is read, however many: the rest of all the PRs at once, a page at a time', async () => {
  const lists = { PR_1: passed(320), PR_2: passed(2), PR_3: passed(140), PR_4: passed(100), PR_5: passed(200), PR_6: [] };
  const { client, asked } = gitHub(lists);
  const { prs, rateLimit } = await client.detailPrs('tok', Object.keys(lists));
  assert.deepStrictEqual(prs.map((p) => p.checks), Object.values(lists).map((l) => l.map(({ name }) => ({ name, state: 'success' }))));
  assert.deepStrictEqual(prs.map(says), Object.keys(lists).map(() => 'merge'));
  assert.deepStrictEqual(asked, [{ ids: Object.keys(lists) },
    { ids: ['SCR_PR_1', 'SCR_PR_3', 'SCR_PR_5'], after: 'at100' }, { ids: ['SCR_PR_1'], after: 'at200' }, { ids: ['SCR_PR_1'], after: 'at300' }]);
  assert.deepStrictEqual(rateLimit, { remaining: 96, resetAt: 'r', cost: 4 });
});

test('a check past the first 100 counts like any other', async () => {
  const row = async (...checks) => says((await gitHub({ PR_1: checks }).client.detailPrs('tok', ['PR_1'])).prs[0]);
  const status = (state) => ({ __typename: 'StatusContext', context: 'sign-off', state });
  assert.strictEqual(await row(...passed(110), inRun(1, 900, 'lint', 'FAILURE'), status('SUCCESS')), 'CI failed: lint');
  assert.strictEqual(await row(...passed(110), inRun(1, 900, 'lint', 'RUNNING')), 'checks 110/111');
  assert.strictEqual(await row(...passed(110), status('PENDING')), 'checks 110/111');
  assert.strictEqual(await row(...passed(110), status('SUCCESS')), 'merge');
  // the newest run of a check counts, whichever of the two is past the first 100
  const twice = [inRun(1, 900, 'review', 'CANCELLED'), inRun(2, 901, 'review', 'SUCCESS')];
  assert.strictEqual(await row(twice[0], ...passed(110), twice[1]), 'merge');
  assert.strictEqual(await row(twice[1], ...passed(110), twice[0]), 'merge');
  assert.strictEqual(await row(...passed(110), ...twice), 'merge');
});

test('the checks past the first 100 are read wherever a PR is', async () => {
  const { client } = gitHub({ PR_7: [...passed(110), inRun(1, 900, 'lint', 'FAILURE')], PR_8: [...passed(120), inRun(1, 901, 'test', 'FAILURE')] });
  const read = async (prs) => prs.map((p) => [p.checks.length, says(p)]);
  const [seven, eight] = [[111, 'CI failed: lint'], [121, 'CI failed: test']];
  assert.deepStrictEqual(await read((await client.detailPrs('tok', ['PR_7', 'PR_8'])).prs), [seven, eight]);
  assert.deepStrictEqual(await read((await client.repoPulls('tok', WIDGETS)).prs), [seven, eight]);
  assert.deepStrictEqual(await read([await client.prByUrl('tok', 'https://github.com/acme/widgets/pull/7')]), [seven]);
  assert.deepStrictEqual(await read([await client.pullPage('tok', { ...WIDGETS, number: 7 })]), [seven]);
});

test("each PR's checks are read on from where its own ended, and are put with its own", async () => {
  const lists = { PR_1: passed(270), PR_2: passed(120, 400), PR_3: passed(260, 600) };
  const names = (l) => l.map((c) => c.name);
  const read = async (how) => (await gitHub(lists, how).client.detailPrs('tok', Object.keys(lists))).prs.map((p) => names(p.checks));
  const all = Object.values(lists).map(names);
  assert.deepStrictEqual(await read({ spoil: (answer, { after }) => { if (after) answer.json.data.nodes.reverse(); return answer; } }), all, 'whichever way round they come');
  // GitHub names a place alike for every list, but doesn't say that it always will
  const cursor = (place, id) => `${id} at ${place}`;
  assert.deepStrictEqual(await read({ cursor }), all);
  assert.deepStrictEqual(await read({ cursor, spoil: (answer, { after }) => (after === 'PR_1 at 100' ? fail(502) : answer) }),
    [[...all[0].slice(0, 100), 'more checks'], all[1], all[2]]);
});

test('checks that GitHub does not give cost only themselves: the PR stands, never as one to merge, and is read again', async () => {
  const lists = { PR_1: passed(110), PR_2: passed(310), PR_3: passed(2) };
  const wrong = (path) => ({ message: 'Something went wrong while executing your query', ...(path ? { path } : {}) });
  const read = async (spoil) => (await gitHub(lists, { spoil }).client.detailPrs('tok', Object.keys(lists))).prs;
  const counts = (prs) => prs.map((p) => [says(p), p.checks.filter((c) => c.state === 'success').length]);
  // nothing of a page: a gateway that gave up, and a query that did
  for (const none of [fail(502), ok({ data: null, errors: [wrong()] }), ok(null)]) {
    const prs = await read((answer, { after }) => (after === 'at100' ? none : answer));
    assert.deepStrictEqual(counts(prs), [['checks 100/101', 100], ['checks 100/101', 100], ['merge', 2]]);
    assert.deepStrictEqual(prs.map((p) => p.checks[100]), [MORE, MORE, undefined], 'no mark that says there is nothing to read again for');
  }
  // what was read before it stays
  const later = await read((answer, { after }) => (after === 'at200' ? fail(502) : answer));
  assert.deepStrictEqual(counts(later), [['merge', 110], ['checks 200/201', 200], ['merge', 2]]);
  assert.deepStrictEqual(later[1].checks[200], MORE);
  // one PR's alone: the others are read to the end
  const one = await read((answer, { after }) => { if (after === 'at100') answer.json.errors = [wrong(['nodes', 0, 'contexts'])]; return answer; });
  assert.deepStrictEqual(counts(one), [['checks 100/101', 100], ['merge', 310], ['merge', 2]]);
  const gone = await read((answer, { after }) => { if (after === 'at100') answer.json.data.nodes[0] = null; return answer; });
  assert.deepStrictEqual(counts(gone), [['checks 100/101', 100], ['merge', 310], ['merge', 2]]);
});

test('a limit, no network or a refused sign-in on the way to the rest of the checks is an error for the whole', async () => {
  const read = (none) => gitHub({ PR_1: passed(110) }, { spoil: (answer, { after }) => (after ? none : answer) }).client.detailPrs('tok', ['PR_1']);
  await assert.rejects(read(fail(401)), kindOf('auth'));
  await assert.rejects(read(fail(429)), kindOf('throttle'));
  await assert.rejects(read(ok({ data: null, errors: [{ type: 'RATE_LIMITED', message: 'x' }] })), kindOf('rate'));
  await assert.rejects(read(new Error('ECONNRESET')), kindOf('offline'));
});

test('at most 1,000 checks of a PR are read, and one with more still runs', async () => {
  const { client, asked } = gitHub({ PR_1: passed(1001), PR_2: passed(1000), PR_3: passed(1300) });
  const [one, all, more] = (await client.detailPrs('tok', ['PR_1', 'PR_2', 'PR_3'])).prs;
  assert.strictEqual(asked.length, 10);
  for (const over of [one, more]) {
    assert.strictEqual(over.checks.length, 1001);
    assert.deepStrictEqual(over.checks[1000], { ...MORE, tooMany: true }, 'reading it again finds no more');
    assert.strictEqual(says(over), 'checks 1000/1001');
  }
  assert.strictEqual(all.checks.length, 1000);
  assert.strictEqual(says(all), 'merge');
  // the mark is theirs alone: a PR read after them, whose rest GitHub doesn't give, is read again
  const next = gitHub({ PR_4: passed(110) }, { spoil: (answer, { after }) => (after ? fail(502) : answer) });
  assert.deepStrictEqual((await next.client.detailPrs('tok', ['PR_4'])).prs[0].checks[100], MORE);
});

// ---- several PRs (design 530, "Six PRs to a request, five requests at once")
const prIds = (n) => Array.from({ length: n }, (_, i) => `PR_${i + 1}`);
const each = (ids, n = 1) => Object.fromEntries(ids.map((id) => [id, passed(n)]));
/** Each answer comes sooner than the one to the request before it, when that is still under way. */
function lastFirst() {
  let turns = 40;
  return async (answer) => { for (let i = turns--; i > 0; i--) await new Promise(setImmediate); return answer; };
}

test("a repo's 30 PRs: first their ids, then six to a request, five requests at once, in the order of the ids", async () => {
  const ids = prIds(30);
  const { client, asked, busy } = gitHub(each(ids), { spoil: lastFirst() });
  const { prs, total } = await client.repoPulls('tok', { ...WIDGETS, base: 'main' });
  assert.deepStrictEqual(asked, [{ ...WIDGETS, base: 'main' }, ...[0, 6, 12, 18, 24].map((i) => ({ ids: ids.slice(i, i + 6) }))]);
  assert.strictEqual(busy.most, 5);
  assert.deepStrictEqual(prs.map((p) => [p.id, says(p)]), ids.map((id) => [id, 'merge']), 'whichever answer comes first');
  assert.strictEqual(total, 30);
});

test('the panel reads his PRs the same way, and never has more than five requests under way', async () => {
  const ids = prIds(70);
  const { client, asked, busy } = gitHub(each(ids), { spoil: lastFirst() });
  const { prs, rateLimit } = await client.detailPrs('tok', ids);
  assert.deepStrictEqual(prs.map((p) => p.id), ids);
  assert.deepStrictEqual(asked.map((v) => v.ids.length), [...Array(11).fill(6), 4]);
  assert.deepStrictEqual([busy.most, rateLimit.cost], [5, 12]);
});

test('each request reads on for its own PRs, without waiting for the others', async () => {
  const ids = prIds(8), lists = ids.map((id) => `SCR_${id}`);
  const { client, asked } = gitHub(each(ids, 110), { spoil: async (answer, { ids: [first] }) => {
    for (let i = 0; first === 'PR_1' && i < 50; i++) await new Promise(setImmediate);   // the first answer comes late
    return answer;
  } });
  const { prs, rateLimit } = await client.detailPrs('tok', ids);
  assert.deepStrictEqual(prs.map((p) => [p.id, p.checks.length, says(p)]), ids.map((id) => [id, 110, 'merge']));
  assert.deepStrictEqual(asked, [{ ids: ids.slice(0, 6) }, { ids: ids.slice(6) }, { ids: lists.slice(6), after: 'at100' }, { ids: lists.slice(0, 6), after: 'at100' }]);
  assert.strictEqual(rateLimit.cost, 4);
});

test('a PR merged or closed since its id was given is out of the list, and out of the count', async () => {
  const ids = prIds(9), since = { PR_2: { state: 'MERGED' }, PR_3: { state: 'CLOSED' }, PR_8: null };
  const { client } = gitHub(each(ids), { since });
  const { prs, total } = await client.repoPulls('tok', WIDGETS);
  assert.deepStrictEqual(prs.map((p) => p.id), ['PR_1', 'PR_4', 'PR_5', 'PR_6', 'PR_7', 'PR_9']);
  assert.strictEqual(total, 6);
  assert.deepStrictEqual((await client.detailPrs('tok', ids)).prs.map((p) => p.state), ['OPEN', 'MERGED', 'CLOSED', 'OPEN', 'OPEN', 'OPEN', 'OPEN', 'OPEN'], 'the panel is told');
});

test('an error in any of the requests is one for the whole reading, and none is sent after it', async () => {
  const ids = prIds(40);   // five requests, then two
  const wrong = ok({ data: null, errors: [{ message: 'Something went wrong' }] });
  for (const [none, kind] of [[fail(502), 'http'], [fail(401), 'auth'], [fail(429), 'throttle'], [new Error('ECONNRESET'), 'offline'], [wrong, 'partial']]) {
    for (const its of ['PR_1', 'PR_13', 'PR_25']) {
      const { client, asked } = gitHub(each(ids), { spoil: (answer, v) => (v.ids && v.ids[0] === its ? none : answer) });
      await assert.rejects(client.detailPrs('tok', ids), kindOf(kind));
      assert.strictEqual(asked.length, 5);
      await assert.rejects(gitHub(each(ids.slice(0, 30)), { spoil: (answer, v) => (v.ids && v.ids[0] === its ? none : answer) }).client.repoPulls('tok', WIDGETS), kindOf(kind));
    }
  }
});

test('GraphQL RATE_LIMITED and a 403 with no remaining points are rate waits until x-ratelimit-reset', async () => {
  const T = Date.parse('2026-03-01T09:00:00Z');
  const reset = Math.floor(T / 1000) + 300;
  const d = new Date(reset * 1000);
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const call = (r) => createClient({ request: fake(r).request, now: () => T }).listPrs('tok');
  const isRate = (ms) => (e) => kindOf('rate', { retryAfterMs: ms })(e) && e.message === `GitHub rate limit, resuming at ${hhmm}`;
  await assert.rejects(call(ok({ data: null, errors: [{ type: 'RATE_LIMITED', message: 'API rate limit exceeded' }] }, { 'x-ratelimit-reset': String(reset) })), isRate(300000));
  await assert.rejects(call(fail(403, { message: 'API rate limit exceeded' }, { 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': String(reset) })), isRate(300000));
  await assert.rejects(call(fail(403, null, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(T / 1000) - 10) })), kindOf('rate', { retryAfterMs: 5000 }));
  await assert.rejects(call(ok({ data: null, errors: [{ type: 'RATE_LIMITED', message: 'x' }] })), kindOf('rate', { retryAfterMs: 60000 }));
  await assert.rejects(call(ok({ data: null, errors: [{ message: 'y' }, { type: 'RATE_LIMITED', message: 'x' }] })), kindOf('rate', { retryAfterMs: 60000 }));
  await assert.rejects(call(fail(403, null, { 'x-ratelimit-remaining': '12' })), kindOf('http', { status: 403 }));
});

// The repo's tab (note 520, "The PR list" and "The PR page").
const node = (over = {}) => ({ ...detail.data.nodes[0], ...over });
const RL = { remaining: 1, resetAt: 'r', cost: 1 };
const pullOf = (pullRequest) => ok({ data: { repository: { pullRequest }, rateLimit: RL } });
const at = (min) => new Date(Date.UTC(2026, 10, 28, 8, 0) + min * 60000).toISOString();
const WIDGETS = { owner: 'acme', name: 'widgets' };

test("repoPulls asks for the repo's open PRs, updated last first, 30 at most", async () => {
  const nodes = [node({ id: 'PR_48', number: 48 }), node({ id: 'PR_45', number: 45 })];
  const f = fake(ok({ data: { repository: { pullRequests: { totalCount: 31, nodes: [...nodes.map(({ id }) => ({ id })), null, {}] } }, rateLimit: RL } }), ok({ data: { nodes, rateLimit: RL } }));
  const r = await createClient({ request: f.request }).repoPulls('tok', WIDGETS);
  assert.deepStrictEqual(f.calls.map((c) => [c.token, c.body.variables]), [['tok', { owner: 'acme', name: 'widgets' }], ['tok', { ids: ['PR_48', 'PR_45'] }]]);
  assert.match(f.calls[0].body.query, /states: OPEN/);
  assert.match(f.calls[0].body.query, /first: 30/);
  assert.match(f.calls[0].body.query, /orderBy: \{ field: UPDATED_AT, direction: DESC \}/);
  assert.match(f.calls[0].body.query, /totalCount\s+nodes \{ id \}/, 'their ids alone: GitHub gives up on a query after some 10 s');
  assert.strictEqual(r.prs.length, 2);
  assert.strictEqual(r.prs[0].number, 48);
  assert.strictEqual(r.total, 31);
  assert.deepStrictEqual(await createClient({ request: fake(ok({ data: { repository: null, rateLimit: RL } })).request }).repoPulls('tok', WIDGETS), { prs: [], total: 0 });
});

test("pullPage carries the PR's text, branches, size and who merged it", async () => {
  const extra = { bodyHTML: '<p>Keeps one token</p>', createdAt: at(0), baseRefName: 'main', headRefName: 'token-cache',
    additions: 84, deletions: 12, changedFiles: 5 };
  const f = fake(pullOf(node({ number: 45, ...extra, mergedBy: { login: 'lee' } })));
  const p = await createClient({ request: f.request }).pullPage('tok', { ...WIDGETS, number: 45 });
  assert.deepStrictEqual(f.calls[0].body.variables, { owner: 'acme', name: 'widgets', number: 45 });
  assert.match(f.calls[0].body.query, /pullRequest\(number: \$number\)/);
  assert.strictEqual(p.number, 45);
  assert.strictEqual(p.bodyHtml, '<p>Keeps one token</p>');
  assert.strictEqual(p.createdAt, at(0));
  assert.strictEqual(p.base, 'main');
  assert.strictEqual(p.head, 'token-cache');
  assert.deepStrictEqual([p.additions, p.deletions, p.changedFiles], [84, 12, 5]);
  assert.strictEqual(p.mergedBy, 'lee');
  const g = fake(pullOf(node({ number: 45, ...extra })));
  assert.strictEqual((await createClient({ request: g.request }).pullPage('tok', { ...WIDGETS, number: 45 })).mergedBy, null);
});

test('repoPulls with a base asks for the open PRs into it alone', async () => {
  const f = fake(ok({ data: { repository: { pullRequests: { totalCount: 0, nodes: [] } }, rateLimit: RL } }));
  assert.deepStrictEqual(await createClient({ request: f.request }).repoPulls('tok', { ...WIDGETS, base: 'release/2026.1' }), { prs: [], total: 0 });
  assert.deepStrictEqual(f.calls.map((c) => c.body.variables), [{ owner: 'acme', name: 'widgets', base: 'release/2026.1' }], 'and with none there, for nothing more');
  assert.match(f.calls[0].body.query, /\$base: String\)/);
  assert.match(f.calls[0].body.query, /baseRefName: \$base/);
});

test('repoBases counts where the 100 most recently updated open PRs go, the most first', async () => {
  const nodes = ['develop', 'release', 'main', 'develop', 'release', 'develop', 'main', 'alpha'].map((b) => ({ baseRefName: b }));
  const f = fake(ok({ data: { repository: { pullRequests: { totalCount: 140, nodes } }, rateLimit: RL } }));
  const r = await createClient({ request: f.request }).repoBases('tok', WIDGETS);
  assert.deepStrictEqual(f.calls[0].body.variables, { owner: 'acme', name: 'widgets' });
  assert.match(f.calls[0].body.query, /pullRequests\(states: OPEN, first: 100, orderBy: \{ field: UPDATED_AT, direction: DESC \}\)/);
  assert.deepStrictEqual(r, { bases: [{ name: 'develop', count: 3 }, { name: 'main', count: 2 }, { name: 'release', count: 2 }, { name: 'alpha', count: 1 }], total: 140 });
});

test('pullPage keeps the latest 30 comments and reviews together, oldest first', async () => {
  const comments = Array.from({ length: 25 }, (_, i) => ({ author: { login: 'mina' }, createdAt: at(i * 2), bodyHTML: `<p>comment ${i}</p>` }));
  const reviews = Array.from({ length: 10 }, (_, i) => ({ author: { login: 'lee' }, state: 'COMMENTED',
    submittedAt: at(i * 2 + 1), bodyHTML: `<p>r${i}</p>`, comments: { nodes: [] } }));
  reviews[9] = { ...reviews[9], state: 'CHANGES_REQUESTED',
    comments: { nodes: [{ path: 'src/token.js', line: 42, originalLine: 40, bodyHTML: '<p>here</p>' }] } };
  reviews[8] = { ...reviews[8], comments: { nodes: [{ path: 'src/old.js', line: null, originalLine: 7, bodyHTML: '<p>was here</p>' }] } };
  const f = fake(pullOf(node({ comments: { totalCount: 40, nodes: comments }, pageReviews: { totalCount: 12, nodes: reviews } })));
  const p = await createClient({ request: f.request }).pullPage('tok', { ...WIDGETS, number: 45 });
  assert.strictEqual(p.timeline.length, 30);
  assert.deepStrictEqual(p.timeline.map((t) => t.at), p.timeline.map((t) => t.at).sort());
  assert.strictEqual(p.timeline[0].at, at(5));
  assert.strictEqual(p.earlier, 22);
  assert.deepStrictEqual(p.timeline.find((t) => t.at === at(19)), { kind: 'review', login: 'lee', at: at(19),
    state: 'CHANGES_REQUESTED', bodyHtml: '<p>r9</p>', lines: [{ path: 'src/token.js', line: 42, bodyHtml: '<p>here</p>' }] });
  assert.deepStrictEqual(p.timeline.find((t) => t.at === at(17)).lines, [{ path: 'src/old.js', line: 7, bodyHtml: '<p>was here</p>' }]);
  assert.deepStrictEqual(p.timeline.find((t) => t.at === at(6)),
    { kind: 'comment', login: 'mina', at: at(6), state: null, bodyHtml: '<p>comment 3</p>', lines: [] });
});

test('pullPage leaves out a review with no text and no line comments', async () => {
  const reviews = [
    { author: { login: 'mina' }, state: 'COMMENTED', submittedAt: at(1), bodyHTML: '', comments: { nodes: [] } },
    { author: { login: 'review-bot' }, state: 'APPROVED', submittedAt: at(2), bodyHTML: '', comments: { nodes: [] } },
    { author: { login: 'lee' }, state: 'COMMENTED', submittedAt: at(3), bodyHTML: '',
      comments: { nodes: [{ path: 'a.js', line: 1, originalLine: 1, bodyHTML: '<p>x</p>' }] } },
  ];
  const comments = { totalCount: 1, nodes: [{ author: { login: 'mina' }, createdAt: at(0), bodyHTML: '<p>hi</p>' }] };
  const f = fake(pullOf(node({ comments, pageReviews: { totalCount: 3, nodes: reviews } })));
  const p = await createClient({ request: f.request }).pullPage('tok', { ...WIDGETS, number: 45 });
  assert.deepStrictEqual(p.timeline.map((t) => [t.kind, t.login]), [['comment', 'mina'], ['review', 'lee']]);
  assert.strictEqual(p.earlier, 0);
  // every review still counts for who approved or asked for changes
  assert.deepStrictEqual(p.reviewStates, [{ login: 'mina', state: 'COMMENTED', at: at(1) },
    { login: 'review-bot', state: 'APPROVED', at: at(2) }, { login: 'lee', state: 'COMMENTED', at: at(3) }]);
});

test('pullPage names up to three commits', async () => {
  const nodes = ['Cache the token per account', 'Drop the cache on a 401', 'Name the cache'].map((m) => ({ commit: { messageHeadline: m } }));
  const f = fake(pullOf(node({ firstCommits: { totalCount: 5, nodes } })));
  const p = await createClient({ request: f.request }).pullPage('tok', { ...WIDGETS, number: 45 });
  assert.deepStrictEqual(p.commits, { headlines: ['Cache the token per account', 'Drop the cache on a 401', 'Name the cache'], total: 5 });
  assert.match(f.calls[0].body.query, /firstCommits: commits\(first: 3\)/);
});

test('pullPage answers null for a PR GitHub does not have', async () => {
  const read = (r) => createClient({ request: fake(r).request }).pullPage('tok', { ...WIDGETS, number: 99 });
  assert.strictEqual(await read(pullOf(null)), null);
  // GitHub's own answer: the null beside a NOT_FOUND error on repository.pullRequest
  assert.strictEqual(await read(ok({ data: { repository: { pullRequest: null } }, errors: [{ type: 'NOT_FOUND',
    path: ['repository', 'pullRequest'], message: 'Could not resolve to a PullRequest with the number of 99.' }] })), null);
  // a repo GitHub does not have stays an error, in GitHub's words
  await assert.rejects(read(ok({ data: { repository: null }, errors: [{ type: 'NOT_FOUND', path: ['repository'],
    message: "Could not resolve to a Repository with the name 'acme/widgets'." }] })),
  (e) => kindOf('partial')(e) && /Could not resolve to a Repository/.test(e.message));
  // nor is a null beside anything else GitHub's way of saying it has none
  const none = { type: 'NOT_FOUND', path: ['repository', 'pullRequest'], message: 'Could not resolve to a PullRequest with the number of 99.' };
  for (const errors of [[none, { message: 'Something went wrong' }], [none, null], [{ ...none, type: 'FORBIDDEN' }], [{ ...none, path: undefined }]]) {
    await assert.rejects(read(ok({ data: { repository: { pullRequest: null } }, errors })), (e) => kindOf('partial')(e) && e.message === none.message, JSON.stringify(errors));
  }
  await assert.rejects(read(ok({ data: null, errors: [{}] })), (e) => kindOf('partial')(e) && e.message === 'GitHub returned an error');
});

test('an x-github-sso header makes kind sso, with its url', async () => {
  const url = 'https://github.com/orgs/acme/sso?authorization_request=1';
  const errors = [{ type: 'FORBIDDEN', message: 'Resource protected by organization SAML enforcement.' }];
  const c = createClient({ request: fake(ok({ data: { repository: null }, errors }, { 'x-github-sso': `required; url=${url}` })).request });
  await assert.rejects(c.repoPulls('tok', WIDGETS),
    (e) => kindOf('sso', { ssoUrl: url })(e) && e.message === 'Resource protected by organization SAML enforcement.');
  await assert.rejects(c.pullPage('tok', { ...WIDGETS, number: 45 }), kindOf('sso', { ssoUrl: url }));
  // nor does it matter which of a list's requests meets it
  const ids = ok({ data: { repository: { pullRequests: { totalCount: 1, nodes: [{ id: 'PR_7' }] } }, rateLimit: RL } });
  const late = fake(ids, ok({ data: { nodes: [null] }, errors }, { 'x-github-sso': `required; url=${url}` }));
  await assert.rejects(createClient({ request: late.request }).repoPulls('tok', WIDGETS), kindOf('sso', { ssoUrl: url }));
  // the PRs panel's own readings keep the kind they had
  await assert.rejects(c.listPrs('tok'), kindOf('partial'));
  await assert.rejects(c.detailPrs('tok', ['PR_7']), kindOf('partial'));
  // a header with no address to authorize at is not one
  const d = createClient({ request: fake(ok({ data: { repository: null }, errors }, { 'x-github-sso': 'partial-results; organizations=1' })).request });
  await assert.rejects(d.repoPulls('tok', WIDGETS), kindOf('partial'));
});

// ---- the PRs that ask for his review (design 530, "Review requests")
const found = (number, more = {}) => ({ url: `https://github.com/acme/widgets/pull/${number}`, number, title: `Change ${number}`, isDraft: false,
  createdAt: '2025-06-01T00:00:00Z', updatedAt: '2026-01-02T00:00:00Z', author: { login: 'octo-ben', __typename: 'User', name: 'Ben Doe' }, repository: { nameWithOwner: 'acme/widgets' }, ...more });
const searched = (nodes, issueCount = nodes.length, next = null) => ok({ data: { search: { issueCount, pageInfo: { hasNextPage: !!next, endCursor: next }, nodes }, rateLimit: page1.data.rateLimit } });

test('reviewRequests asks by name and with his teams, and says who opened each', async () => {
  const f = fake(searched([found(1)]), searched([found(1), found(2, { author: { login: 'octo-bot', __typename: 'Bot' }, isDraft: true }), found(3, { author: null }), found(4, { author: { login: 'octo-ann', __typename: 'User', name: null } }), null, {}]));
  const r = await createClient({ request: f.request }).reviewRequests('tok');
  assert.deepStrictEqual(f.calls.map((c) => c.body.variables), [
    { q: 'is:pr is:open archived:false user-review-requested:@me sort:updated-desc' },
    { q: 'is:pr is:open archived:false review-requested:@me sort:updated-desc' },
  ]);
  assert.deepStrictEqual(f.calls.map((c) => c.token), ['tok', 'tok']);
  assert.deepStrictEqual(r.named, [{ url: 'https://github.com/acme/widgets/pull/1', repo: 'acme/widgets', number: 1, title: 'Change 1', author: 'Ben Doe', bot: false, isDraft: false, createdAt: '2025-06-01T00:00:00Z', updatedAt: '2026-01-02T00:00:00Z' }]);
  assert.ok(f.calls.every((c) => /\bcreatedAt\b/.test(c.body.query)), 'asked for');
  assert.deepStrictEqual(r.all.map((x) => [x.number, x.author, x.bot, x.isDraft]), [[1, 'Ben Doe', false, false], [2, 'octo-bot', true, true], [3, 'ghost', false, false], [4, 'octo-ann', false, false]]);
});

test('reviewRequests reads every page, four at most, and counts what it left', async () => {
  const f = fake(searched([found(1)], 2, 'c1'), searched([found(2)], 2), ...[3, 4, 5, 6].map((n) => searched([found(n)], 9, `c${n}`)));
  const r = await createClient({ request: f.request }).reviewRequests('tok');
  assert.deepStrictEqual(r.named.map((x) => x.number), [1, 2]);
  assert.strictEqual(f.calls[1].body.variables.after, 'c1');
  assert.deepStrictEqual(r.all.map((x) => x.number), [3, 4, 5, 6]);
  assert.strictEqual(f.calls.length, 6);
  assert.strictEqual(r.more, 5);
});

/** GitHub's answer to a query: of `whole`, only the fields the query names for its type, one with an alias under that name. */
function answered(query, whole) {
  const words = query.replace(/\([^)]*\)/g, '').replace(/: \w+/g, '').match(/\.{3} on \w+|\w+|[{}]/g).slice(2);   // past `query {`
  const fields = () => {
    const out = [];
    for (let w; (w = words.shift()) !== '}';) out.push([w, words[0] === '{' ? (words.shift(), fields()) : null]);
    return out;
  };
  const give = (o, want) => (Array.isArray(o) ? o.map((x) => give(x, want)) : !o || !want ? o
    : Object.assign({}, ...want.map(([w, sub]) => (!w.startsWith('...') ? { [w]: give(o[w], sub) } : o.__typename && w !== `... on ${o.__typename}` ? {} : give(o, sub)))));
  return give(whole, fields());
}

test('reviewRequests asks for all that a row shows, for the next page and for how many there are', async () => {
  const bots = found(2, { author: { login: 'octo-bot', __typename: 'Bot' }, isDraft: true });
  const f = fake(({ query, variables: { after } }) => ok({ data: answered(query, { rateLimit: page1.data.rateLimit,
    search: { issueCount: 5, pageInfo: { hasNextPage: !after, endCursor: 'c1' }, nodes: [after ? bots : found(1)] } }) }));
  const r = await createClient({ request: f.request }).reviewRequests('tok');
  const row = { repo: 'acme/widgets', createdAt: '2025-06-01T00:00:00Z', updatedAt: '2026-01-02T00:00:00Z' };
  assert.deepStrictEqual(r.all, [
    { ...row, url: 'https://github.com/acme/widgets/pull/1', number: 1, title: 'Change 1', author: 'Ben Doe', bot: false, isDraft: false },
    { ...row, url: 'https://github.com/acme/widgets/pull/2', number: 2, title: 'Change 2', author: 'octo-bot', bot: true, isDraft: true },
  ]);
  assert.strictEqual(r.more, 3);
});

test('reviewRequests: an error GitHub gives with part of the answer is a partial one', async () => {
  const f = fake(ok({ data: { search: { nodes: [] } }, errors: [{ message: 'Something went wrong' }] }));
  await assert.rejects(createClient({ request: f.request }).reviewRequests('tok'), kindOf('partial'));
});
