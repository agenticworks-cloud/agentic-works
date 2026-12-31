'use strict';
// Why GitHub blocks a PR (design 530, "Why a PR is blocked"): a commit message rule a squash merge meets, and nothing else.
const test = require('node:test'); const assert = require('node:assert');
const { whyBlocked } = require('../src/whyBlocked');
const { rowState } = require('../src/model');
const { createClient, GitHubError } = require('../src/github');
const detail = require('./fixtures/detail-pr.json');

const KEY = '\\b[A-Z][A-Z0-9]+-[0-9]+\\b';
const rule = (type, parameters = null, enforcement = 'ACTIVE', name = 'a rule') => ({ type, parameters, repositoryRuleset: { name, enforcement } });
const keyRule = (o = {}, enforcement) => rule('COMMIT_MESSAGE_PATTERN', { name: 'a ticket key', negate: false, operator: 'regex', pattern: KEY, ...o }, enforcement, 'ticket in every commit');
const OPEN_BRANCH = {
  requiresStatusChecks: false, requiredStatusCheckContexts: [], requiresApprovingReviews: false, requiresConversationResolution: false,
  requiresCommitSignatures: false, requiresDeployments: false, requireLastPushApproval: false, restrictsPushes: false, lockBranch: false,
};
/** What the second query reads for one PR: a keyless update merge among its commits, and a squash message with a key. */
const node = ({ rules = [keyRule(), rule('DELETION'), rule('NON_FAST_FORWARD')], messages = ['Add widget (ACME-1)', "Merge branch 'main' into widget"],
  headline = 'Add widget (ACME-1) (#7)', body = '', protection = null, update = null, more = false, queue = false, total } = {}) => ({
  id: 'PR_7', isMergeQueueEnabled: queue, viewerMergeHeadlineText: headline, viewerMergeBodyText: body,
  allCommits: { totalCount: total || messages.length, nodes: messages.map((message) => ({ commit: { message } })) },
  baseRef: { branchProtectionRule: protection, refUpdateRule: update, rules: { pageInfo: { hasNextPage: more }, nodes: rules } },
});
const pr = (o = {}) => ({
  id: 'PR_7', url: 'https://github.com/acme/widgets/pull/7', number: 7, title: 'Add widget (ACME-1)', repo: 'acme/widgets', isDraft: false,
  headOid: 'head7', mergeable: 'MERGEABLE', mergeState: 'BLOCKED', reviewDecision: 'APPROVED', canUpdateBranch: false,
  checks: [{ name: 'test', state: 'success' }], reviews: [], unresolvedThreads: 0, mergeMethods: { squash: true, merge: true, rebase: true }, ...o,
});
const squash = (n, p) => whyBlocked(pr(p), node(n)).squash;
const reasons = (n, p) => whyBlocked(pr(p), node(n)).reasons.join('\n');

test('commits without the key, and a squash message with it: it can merge that way', () => {
  const w = whyBlocked(pr(), node());
  assert.strictEqual(w.squash, true);
  assert.deepStrictEqual(w.reasons, [
    'GitHub blocks it: 1 of 2 commits doesn\'t meet the rule "ticket in every commit" (a ticket key).',
    'A squash merge\'s message meets it, so it can merge that way.',
  ]);
  assert.match(reasons({ messages: ['a', 'b', 'c ACME-1'] }), /2 of 3 commits don't meet/);
  assert.strictEqual(squash({ headline: 'Add widget (#7)', body: 'for ACME-1' }), true, 'the key in the squash message\'s body counts');
  assert.strictEqual(squash({ messages: ['no key', 'subject\n\nbody ACME-2'] }), true);
});

test('a message rule that doesn\'t explain it, or that a squash doesn\'t meet, leaves it blocked', () => {
  assert.strictEqual(squash({ messages: ['one ACME-1', 'two ACME-1'] }), false, 'every commit meets it: something else blocks');
  assert.match(reasons({ messages: ['one ACME-1'] }), /doesn't say what blocks it/);
  assert.strictEqual(squash({ headline: 'Add widget (#7)' }), false);
  assert.match(reasons({ headline: 'Add widget (#7)' }), /nor does a squash merge's message/);
  assert.strictEqual(squash({ rules: [keyRule(), keyRule({ pattern: 'signed-off' })] }), false, 'each rule counts');
  assert.strictEqual(squash({ rules: [keyRule({}, 'EVALUATE')] }), false, 'a rule only being tried out blocks nothing');
  assert.strictEqual(squash({ rules: [keyRule(), keyRule({ pattern: 'signed-off' }, 'EVALUATE')] }), true);
  assert.strictEqual(squash({ rules: [keyRule({}, 'DISABLED')] }), false, 'nor does one switched off');
  assert.strictEqual(squash({ rules: [keyRule(), keyRule({ pattern: 'signed-off' }, 'DISABLED')] }), true);
  assert.strictEqual(squash({}, { mergeMethods: { squash: false, merge: true, rebase: true } }), false);
  const noSquash = { mergeMethods: { squash: false, merge: true, rebase: true } };
  assert.match(reasons({}, noSquash), /doesn't allow squash merges/);
  assert.doesNotMatch(reasons({ headline: 'Add widget (#7)' }, noSquash), /would meet it/, 'it wouldn\'t');
});

test('the operators, negate, and a pattern this can\'t run', () => {
  const only = (o, messages, headline) => squash({ rules: [keyRule(o)], messages, headline });
  assert.strictEqual(only({ operator: 'starts_with', pattern: 'feat' }, ['x feat'], 'feat: x'), true);
  assert.strictEqual(only({ operator: 'ENDS_WITH', pattern: 'end' }, ['end x'], 'the end'), true);
  assert.strictEqual(only({ operator: 'contains', pattern: 'a.b' }, ['axb'], 'x a.b x'), true);
  assert.strictEqual(only({ negate: true, operator: 'contains', pattern: 'WIP' }, ['WIP x'], 'x'), true);
  assert.strictEqual(only({ negate: true, operator: 'contains', pattern: 'WIP' }, ['x'], 'WIP x'), false);
  for (const o of [{ pattern: '(' }, { pattern: '\\Akey\\z' }, { operator: 'sounds_like' }, { pattern: null }]) {
    assert.strictEqual(squash({ rules: [keyRule(o)] }), false, JSON.stringify(o));
    assert.match(reasons({ rules: [keyRule(o)] }), /can't be checked here/, JSON.stringify(o));
  }
  const t = Date.now();
  assert.strictEqual(only({ pattern: '^(a+)+$' }, ['a'.repeat(40) + 'b'], 'a'), false, 'a pattern that never ends is stopped');
  assert.ok(Date.now() - t < 3000);
});

test('anything else the branch requires must be met, or it stays blocked', () => {
  const guarded = (o) => ({ protection: { ...OPEN_BRANCH, ...o } });
  assert.strictEqual(squash(guarded({})), true);
  const checks = guarded({ requiresStatusChecks: true, requiredStatusCheckContexts: ['test', 'scan'] });
  assert.strictEqual(squash(checks), false, 'a required check that never reported');
  assert.match(reasons(checks), /The required check "scan" hasn't passed/);
  assert.strictEqual(squash(checks, { checks: [{ name: 'test', state: 'success' }, { name: 'scan', state: 'pending' }] }), false);
  assert.strictEqual(squash(checks, { checks: [{ name: 'test', state: 'success' }, { name: 'scan', state: 'success' }] }), true);
  // the same from what a person without admin rights is told, and from a ruleset
  assert.strictEqual(squash({ update: { requiredStatusCheckContexts: ['scan'] } }), false);
  assert.strictEqual(squash({ rules: [keyRule(), rule('REQUIRED_STATUS_CHECKS', { requiredStatusChecks: [{ context: 'scan' }] })] }), false);
  assert.strictEqual(squash({ rules: [keyRule(), rule('REQUIRED_STATUS_CHECKS', { requiredStatusChecks: [{ context: 'test' }] })] }), true);
  assert.strictEqual(squash({ rules: [keyRule(), rule('REQUIRED_STATUS_CHECKS', { requiredStatusChecks: [{ context: 'test' }, { context: 'scan' }] })] }), false, 'each check a ruleset names');

  const review = { reviewDecision: null };
  assert.strictEqual(squash(guarded({ requiresApprovingReviews: true }), review), false);
  assert.strictEqual(squash(guarded({ requiresApprovingReviews: true })), true, 'approved');
  assert.strictEqual(squash({ update: { requiredApprovingReviewCount: 1 } }, review), false);
  const asks = (o) => ({ rules: [keyRule(), rule('PULL_REQUEST', { requiredApprovingReviewCount: 0, requiredReviewThreadResolution: false, requireLastPushApproval: false, ...o })] });
  assert.strictEqual(squash(asks({}), review), true);
  assert.strictEqual(squash(asks({ requiredApprovingReviewCount: 1 }), review), false);
  assert.strictEqual(squash(asks({ requireLastPushApproval: true })), false);
  assert.strictEqual(squash(asks({ allowedMergeMethods: ['MERGE'] })), false);
  assert.strictEqual(squash(asks({ allowedMergeMethods: ['MERGE', 'SQUASH'] })), true);

  const threads = { unresolvedThreads: 2 };
  assert.strictEqual(squash({}, threads), true, 'not asked for');
  for (const n of [guarded({ requiresConversationResolution: true }), { update: { requiresConversationResolution: true } }, asks({ requiredReviewThreadResolution: true })]) {
    assert.strictEqual(squash(n, threads), false);
    assert.match(reasons(n, threads), /2 review comments must be resolved/);
    assert.strictEqual(squash(n), true);
  }
});

test('what this can\'t check leaves it blocked', () => {
  for (const type of ['REQUIRED_SIGNATURES', 'WORKFLOWS', 'CODE_SCANNING', 'MERGE_QUEUE', 'UPDATE', 'SOMETHING_NEW']) {
    assert.strictEqual(squash({ rules: [keyRule(), rule(type)] }), false, type);
    assert.strictEqual(squash({ rules: [keyRule(), rule(type, null, 'EVALUATE')] }), true, `${type}, only tried out`);
  }
  assert.match(reasons({ rules: [keyRule(), rule('CODE_SCANNING')] }), /code scanning.*can't be checked here/);
  const unread = { rules: [keyRule(), rule('REQUIRED_STATUS_CHECKS')] };
  assert.strictEqual(squash(unread), false, 'a ruleset\'s required checks not read');
  assert.match(reasons(unread), /The checks the branch requires can't be checked here/);
  for (const k of ['requiresCommitSignatures', 'requiresDeployments', 'requireLastPushApproval', 'restrictsPushes', 'lockBranch']) {
    assert.strictEqual(squash({ protection: { ...OPEN_BRANCH, [k]: true } }), false, k);
  }
  assert.strictEqual(squash({ update: { requiresSignatures: true } }), false);
  assert.strictEqual(squash({ queue: true }), false, 'a merge queue');
  assert.strictEqual(squash({ more: true }), false, 'more rules than were read');
  const noWip = keyRule({ negate: true, operator: 'contains', pattern: 'WIP' });
  assert.strictEqual(squash({ rules: [noWip], messages: ['WIP'], headline: null }), false, 'no squash message to check');
  for (const n of [null, { ...node(), baseRef: null }, { ...node(), allCommits: null }]) assert.strictEqual(whyBlocked(pr(), n), null);
});

test('the row: merge with squash when that is all, else blocked with why in the tooltip', () => {
  const yes = rowState(pr({ whyBlocked: whyBlocked(pr(), node()) }));
  assert.deepStrictEqual([yes.rule, yes.text, yes.dot, yes.actionable], [9, 'merge', 'green', true]);
  assert.deepStrictEqual(yes.action, { kind: 'merge', method: 'SQUASH' });
  assert.match(yes.detail.join(' '), /1 of 2 commits.*can merge that way/);
  const no = rowState(pr({ whyBlocked: whyBlocked(pr(), node({ headline: 'x' })) }));
  assert.deepStrictEqual([no.rule, no.text, no.action], [8, 'blocked', { kind: 'open' }]);
  assert.match(no.detail.join(' '), /nor does a squash/);
  assert.deepStrictEqual(rowState(pr()).detail, [], 'not read: nothing said');
  // what comes before it still does
  const why = { squash: true, reasons: [] };
  assert.strictEqual(rowState(pr({ whyBlocked: why, reviewDecision: 'REVIEW_REQUIRED' })).text, 'needs human review');
  assert.strictEqual(rowState(pr({ whyBlocked: why, checks: [{ name: 'test', state: 'pending' }] })).rule, 6);
  assert.strictEqual(rowState(pr({ whyBlocked: why, mergeState: 'DIRTY' })).rule, 8);
  assert.deepStrictEqual(rowState(pr({ whyBlocked: why, mergeState: 'CLEAN' })).action, { kind: 'merge' });
});

// ---- the second query
const RL = { remaining: 4000, resetAt: 'r', cost: 1 };
const blockedNode = (id = 'PR_7', o = {}) => ({
  ...detail.data.nodes[0], id, reviewDecision: 'APPROVED', reviewThreads: { nodes: [] },
  commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: [{ __typename: 'CheckRun', name: 'test', status: 'COMPLETED', conclusion: 'SUCCESS' }] } } } }] }, ...o,
});
function client(nodes, why) {
  const calls = [];
  const request = async (token, body) => {
    if (token !== 'tok') return { status: 401, headers: {}, json: null };   // every request needs the sign-in
    calls.push(body);
    const json = /viewerMergeHeadlineText/.test(body.query) ? why(body.variables.ids)
      : { data: { nodes, resource: nodes[0], repository: { pullRequests: { totalCount: nodes.length, nodes }, pullRequest: nodes[0] }, rateLimit: RL } };
    if (json instanceof Error) throw json;
    return json.status ? json : { status: 200, headers: {}, json };
  };
  return { calls, c: createClient({ request }) };
}
const answer = (ids) => ({ data: { nodes: ids.map((id) => ({ ...node(), id })), rateLimit: RL } });

test('only a PR that would say "blocked" is asked about, wherever it is read', async () => {
  const { calls, c } = client([blockedNode('PR_1'), blockedNode('PR_2', { reviewDecision: 'REVIEW_REQUIRED' }), blockedNode('PR_3', { mergeStateStatus: 'CLEAN' })], answer);
  const r = await c.detailPrs('tok', ['PR_1', 'PR_2', 'PR_3']);
  assert.strictEqual(calls.length, 2);
  assert.deepStrictEqual(calls[1].variables.ids, ['PR_1']);
  assert.deepStrictEqual(r.prs.map((p) => rowState(p).text), ['merge', 'needs human review', 'merge']);
  assert.strictEqual(r.rateLimit.cost, 2, 'its cost counts');

  const one = client([blockedNode()], answer).c;
  assert.strictEqual((await one.prByUrl('tok', 'https://github.com/acme/widgets/pull/7')).whyBlocked.squash, true);
  assert.strictEqual((await one.repoPulls('tok', { owner: 'acme', name: 'widgets' })).prs[0].whyBlocked.squash, true);
  assert.strictEqual((await one.pullPage('tok', { owner: 'acme', name: 'widgets', number: 7 })).whyBlocked.squash, true);
  const none = client([blockedNode('PR_3', { mergeStateStatus: 'CLEAN' }), blockedNode('PR_4', { mergeStateStatus: 'DIRTY' })], answer);
  await none.c.detailPrs('tok', ['PR_3', 'PR_4']);
  assert.strictEqual(none.calls.length, 1, 'nothing blocked: no second query');
  const pending = { commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: [{ __typename: 'CheckRun', name: 'test', status: 'IN_PROGRESS', conclusion: null }] } } } }] } };
  const running = client([blockedNode('PR_5', pending)], answer);
  const ran = await running.c.detailPrs('tok', ['PR_5']);
  assert.deepStrictEqual([running.calls.length, rowState(ran.prs[0]).rule], [1, 6], 'blocked while its checks run: not asked');
});

test('many blocked PRs: each is asked about, with those it was read with', async () => {
  const ids = Array.from({ length: 21 }, (_, i) => `PR_${i + 1}`), byId = new Map(ids.map((id) => [id, blockedNode(id)]));
  const calls = [];
  const request = async (token, body) => {
    calls.push(body);
    const json = /viewerMergeHeadlineText/.test(body.query) ? answer(body.variables.ids) : { data: { nodes: body.variables.ids.map((id) => byId.get(id)), rateLimit: RL } };
    return { status: 200, headers: {}, json };
  };
  const r = await createClient({ request }).detailPrs('tok', ids);
  assert.deepStrictEqual(r.prs.map((p) => rowState(p).text), ids.map(() => 'merge'));
  assert.deepStrictEqual(calls.filter((b) => /viewerMergeHeadlineText/.test(b.query)).map((b) => b.variables.ids), [ids.slice(0, 6), ids.slice(6, 12), ids.slice(12, 18), ids.slice(18)]);
  assert.strictEqual(r.rateLimit.cost, 8);
});

test('each blocked PR gets its own answer, in whatever order GitHub gives them', async () => {
  const turned = (ids) => {
    const a = answer(ids);
    a.data.nodes[0].viewerMergeHeadlineText = 'no key';
    a.data.nodes.reverse();
    return a;
  };
  const ids = ['PR_1', 'PR_2', 'PR_3'];
  const r = await client(ids.map((id) => blockedNode(id)), turned).c.detailPrs('tok', ids);
  assert.deepStrictEqual(r.prs.map((p) => rowState(p).text), ['blocked', 'merge', 'merge']);
});

test('a PR whose rules GitHub won\'t show stays blocked, and costs no other PR its answer', async () => {
  const two = [blockedNode('PR_1'), blockedNode('PR_2')];
  const denied = (path) => (ids) => ({ ...answer(ids), errors: [{ message: 'Resource not accessible', path }] });
  const a = await client(two, denied(['nodes', 0, 'baseRef', 'rules'])).c.detailPrs('tok', ['PR_1', 'PR_2']);
  assert.deepStrictEqual(a.prs.map((p) => rowState(p).text), ['blocked', 'merge']);
  for (const path of [undefined, ['nodes'], ['search', 0]]) {
    const b = await client(two, denied(path)).c.detailPrs('tok', ['PR_1', 'PR_2']);
    assert.deepStrictEqual(b.prs.map((p) => rowState(p).text), ['blocked', 'blocked'], `an error that names no PR: none is believed (${path})`);
    assert.strictEqual(b.rateLimit.cost, 1, 'what reading the PRs cost still counts');
  }
  const mixed = (ids) => ({ ...answer(ids), errors: [{ message: 'Resource not accessible', path: ['nodes', 0, 'baseRef', 'rules'] }, { message: 'Something went wrong' }] });
  const m = await client(two, mixed).c.detailPrs('tok', ['PR_1', 'PR_2']);
  assert.deepStrictEqual(m.prs.map((p) => rowState(p).text), ['blocked', 'blocked'], 'nor when another error names one');
  const twice = (ids) => ({ ...answer(ids), errors: [0, 2].map((i) => ({ message: 'Resource not accessible', path: ['nodes', i, 'baseRef', 'refUpdateRule'] })) });
  const t = await client([...two, blockedNode('PR_3')], twice).c.detailPrs('tok', ['PR_1', 'PR_2', 'PR_3']);
  assert.deepStrictEqual(t.prs.map((p) => rowState(p).text), ['blocked', 'merge', 'blocked'], 'each PR an error names');
  await assert.rejects(client(two, () => ({ status: 429, headers: {}, json: null })).c.detailPrs('tok', ['PR_1']),
    (e) => e instanceof GitHubError && e.kind === 'throttle', 'a throttle is still the poller\'s to wait out');
});
