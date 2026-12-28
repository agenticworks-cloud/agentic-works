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

test('detailPrs batches 20 and maps one PR to the exact Pr', async () => {
  const f = fake((body) => ok({ data: { nodes: body.variables.ids.length === 20 ? [detail.data.nodes[0]] : [null, null, null, null, null], rateLimit: detail.data.rateLimit || { remaining: 4900, resetAt: 'r', cost: 1 } } }));
  const ids = Array.from({ length: 25 }, (_, i) => `PR_${i}`);
  const r = await createClient({ request: f.request }).detailPrs('tok', ids);
  assert.strictEqual(f.calls.length, 2);
  assert.strictEqual(f.calls[0].body.variables.ids.length, 20);
  assert.strictEqual(f.calls[1].body.variables.ids.length, 5);
  assert.match(f.calls[0].body.query, /isDraft createdAt updatedAt/);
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
    mergeMethods: { squash: true, merge: false, rebase: true },
  }]);
  assert.strictEqual(r.rateLimit.cost, 2);
  assert.deepStrictEqual((await createClient({ request: fake(ok(page1)).request }).detailPrs('tok', [])).prs, []);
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

test('more than 50 checks: a synthetic pending check keeps the row running, never mergeable', async () => {
  const { rowState } = require('../src/model');
  const node = JSON.parse(JSON.stringify(detail.data.nodes[0]));
  node.mergeStateStatus = 'CLEAN';
  node.reviewDecision = null;
  const ctx = node.commits.nodes[0].commit.statusCheckRollup.contexts;
  ctx.nodes = [{ __typename: 'CheckRun', name: 'test', status: 'COMPLETED', conclusion: 'SUCCESS' }];
  ctx.pageInfo = { hasNextPage: true };
  const f = fake(ok({ data: { nodes: [node], rateLimit: { remaining: 4000, resetAt: 'r', cost: 1 } } }));
  const [pr] = (await createClient({ request: f.request }).detailPrs('tok', ['PR_7'])).prs;
  assert.match(f.calls[0].body.query, /contexts\(first: 50\) \{ pageInfo \{ hasNextPage \}/);
  assert.strictEqual(pr.checks.length, 2);
  assert.strictEqual(pr.checks[1].state, 'pending');
  assert.strictEqual(rowState(pr).rule, 6);
  ctx.pageInfo = { hasNextPage: false };
  const g = fake(ok({ data: { nodes: [node], rateLimit: { remaining: 4000, resetAt: 'r', cost: 1 } } }));
  const [done] = (await createClient({ request: g.request }).detailPrs('tok', ['PR_7'])).prs;
  assert.strictEqual(rowState(done).rule, 9);
  // the review bot's blockers on the head: a pending commit status no longer counts, but checks past the first page
  // may still be running (design 530, "States", rule 6)
  const marker = Buffer.from(JSON.stringify({ blockers: ['touches control paths'], findings: [] })).toString('base64');
  node.reviews.nodes = [{ author: { login: 'review-bot' }, body: `<!-- pr-auto-review-findings: ${marker} -->`, state: 'COMMENTED',
    commit: { oid: node.headRefOid }, submittedAt: '2026-01-05T00:03:00Z' }];
  ctx.pageInfo = { hasNextPage: true };
  const h = fake(ok({ data: { nodes: [node], rateLimit: { remaining: 4000, resetAt: 'r', cost: 1 } } }));
  const [held] = (await createClient({ request: h.request }).detailPrs('tok', ['PR_7'])).prs;
  assert.strictEqual(rowState(held).rule, 6, 'the bot\'s blockers on the head: more checks past the first page still running');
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
  const f = fake(ok({ data: { repository: { pullRequests: { totalCount: 31, nodes } }, rateLimit: RL } }));
  const r = await createClient({ request: f.request }).repoPulls('tok', WIDGETS);
  assert.deepStrictEqual(f.calls[0].body.variables, { owner: 'acme', name: 'widgets' });
  assert.match(f.calls[0].body.query, /states: OPEN/);
  assert.match(f.calls[0].body.query, /first: 30/);
  assert.match(f.calls[0].body.query, /orderBy: \{ field: UPDATED_AT, direction: DESC \}/);
  assert.strictEqual(r.prs.length, 2);
  assert.strictEqual(r.prs[0].number, 48);
  assert.strictEqual(r.total, 31);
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
  await createClient({ request: f.request }).repoPulls('tok', { ...WIDGETS, base: 'release/2026.1' });
  assert.deepStrictEqual(f.calls[0].body.variables, { owner: 'acme', name: 'widgets', base: 'release/2026.1' });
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
});

test('an x-github-sso header makes kind sso, with its url', async () => {
  const url = 'https://github.com/orgs/acme/sso?authorization_request=1';
  const errors = [{ type: 'FORBIDDEN', message: 'Resource protected by organization SAML enforcement.' }];
  const c = createClient({ request: fake(ok({ data: { repository: null }, errors }, { 'x-github-sso': `required; url=${url}` })).request });
  await assert.rejects(c.repoPulls('tok', WIDGETS),
    (e) => kindOf('sso', { ssoUrl: url })(e) && e.message === 'Resource protected by organization SAML enforcement.');
  await assert.rejects(c.pullPage('tok', { ...WIDGETS, number: 45 }), kindOf('sso', { ssoUrl: url }));
  // the PRs panel's own readings keep the kind they had
  await assert.rejects(c.listPrs('tok'), kindOf('partial'));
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

/** GitHub's answer to a query: of `whole`, only the fields the query names. */
function answered(query, whole) {
  const words = query.replace(/\([^)]*\)/g, '').match(/\.{3} on \w+|\w+|[{}]/g).slice(2);   // past `query {`
  const fields = () => {
    const out = [];
    for (let w; (w = words.shift()) !== '}';) out.push([w, words[0] === '{' ? (words.shift(), fields()) : null]);
    return out;
  };
  const give = (o, want) => (Array.isArray(o) ? o.map((x) => give(x, want)) : !o || !want ? o
    : Object.assign({}, ...want.map(([w, sub]) => (w.startsWith('...') ? give(o, sub) : { [w]: give(o[w], sub) }))));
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
