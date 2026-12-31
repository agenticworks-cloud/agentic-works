'use strict';
// Row state (design 530, "States").
const test = require('node:test'); const assert = require('node:assert');
const { rowState, ACTIONABLE_RULES } = require('../src/model');

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const summary = (blockers, findings, oid = 'head1') => ({
  body: `ok\n<!-- pr-auto-review-findings: ${b64(JSON.stringify({ blockers: Array(blockers).fill(0), findings: Array(findings).fill(0) }))} -->`,
  commitOid: oid,
  submittedAt: '2026-01-02T00:00:00Z',
});
const pr = (o = {}) => ({
  id: 'PR_1', url: 'https://github.com/acme/widgets/pull/42', number: 42, title: 'Add widget', repo: 'acme/widgets',
  account: 'octo-dev', isDraft: false, updatedAt: '2026-01-01T00:00:00Z', headOid: 'head1',
  mergeable: 'MERGEABLE', mergeState: 'CLEAN', reviewDecision: null,
  checks: [{ name: 'test', state: 'success' }], reviews: [], unresolvedThreads: 0,
  mergeMethods: { squash: true, merge: true, rebase: true },
  ...o,
});
const ref = 'acme/widgets#42';
const url = 'https://github.com/acme/widgets/pull/42';
const prompt = (p) => ({ kind: 'prompt', prompt: p });

test('state table', () => {
  const cases = [
    [1, pr({ isDraft: true }), 'draft', 'dim', prompt(`PR ${ref} is a draft; check whether it is ready to mark ready for review (${url})`)],
    [2, pr({ mergeable: 'CONFLICTING' }), 'conflicts', 'red', prompt(`resolve the merge conflicts on PR ${ref} (${url})`)],
    [3, pr({ checks: [{ name: 'test', state: 'failure' }] }), 'CI failed: test', 'red', prompt(`check the failing \`test\` check on PR ${ref} (${url})`)],
    [3, pr({ checks: [{ name: 'test', state: 'failure' }, { name: 'lint', state: 'failure' }, { name: 'a', state: 'success' }] }), 'CI failed: test and 1 more', 'red', prompt(`check the failing \`test\` check on PR ${ref} (${url})`)],
    [4, pr({ reviews: [summary(1, 0)] }), 'needs human review', 'dim', { kind: 'open' }],
    [4, pr({ reviews: [summary(2, 0)], mergeState: 'BLOCKED' }), 'needs human review', 'dim', { kind: 'open' }],
    [5, pr({ reviewDecision: 'CHANGES_REQUESTED' }), 'changes requested', 'red', prompt(`check only the blocking review comments ([severe] or critical) on PR ${ref} (${url}) and fix those; leave the minor ones`)],
    [6, pr({ checks: [{ name: 'a', state: 'success' }, { name: 'b', state: 'pending' }, { name: 'c', state: 'pending' }] }), 'checks 1/3', 'running', null],
    [6, pr({ mergeable: 'UNKNOWN', checks: [] }), 'waiting for GitHub', 'running', null],
    [6, pr({ mergeState: 'UNKNOWN' }), 'waiting for GitHub', 'running', null],
    [6, pr({ mergeable: 'UNKNOWN', checks: [{ name: 'a', state: 'success' }, { name: 'b', state: 'pending' }] }), 'checks 1/2', 'running', null],
    [7, pr({ mergeState: 'BEHIND' }), 'update branch', 'red', { kind: 'update', prompt: `update PR ${ref} with its base branch (${url})` }],
    [7, pr({ mergeState: 'BLOCKED', canUpdateBranch: true }), 'update branch', 'red', { kind: 'update', prompt: `update PR ${ref} with its base branch (${url})` }],
    [8, pr({ mergeState: 'BLOCKED' }), 'blocked', 'dim', { kind: 'open' }],
    [8, pr({ mergeState: 'BLOCKED', reviewDecision: 'REVIEW_REQUIRED' }), 'needs human review', 'dim', { kind: 'open' }],
    [8, pr({ mergeState: 'DIRTY' }), 'blocked', 'dim', { kind: 'open' }],
    [9, pr(), 'merge', 'green', { kind: 'merge' }],
    [9, pr({ mergeState: 'UNSTABLE' }), 'merge', 'green', { kind: 'merge' }],
    [9, pr({ mergeState: 'HAS_HOOKS' }), 'merge', 'green', { kind: 'merge' }],
  ];
  for (const [rule, p, text, dot, action] of cases) {
    const s = rowState(p);
    assert.strictEqual(s.rule, rule, text);
    assert.strictEqual(s.text, text);
    assert.strictEqual(s.dot, dot, text);
    assert.deepStrictEqual(s.action, action, text);
  }
});

test('failure beats running', () => {
  assert.strictEqual(rowState(pr({ checks: [{ name: 'test', state: 'failure' }, { name: 'lint', state: 'pending' }] })).rule, 3);
});

test('conflict beats failure', () => {
  assert.strictEqual(rowState(pr({ mergeable: 'CONFLICTING', checks: [{ name: 'test', state: 'failure' }] })).rule, 2);
});

test('draft beats everything', () => {
  assert.strictEqual(rowState(pr({ isDraft: true, mergeable: 'CONFLICTING' })).rule, 1);
});

test('stale summary ignored', () => {
  const s = rowState(pr({ reviews: [summary(2, 3, 'old')] }));
  assert.strictEqual(s.rule, 9);
  assert.strictEqual(s.extra, null);
});

test('no checks at all is mergeable', () => {
  assert.strictEqual(rowState(pr({ checks: [] })).rule, 9);
});

test('progress is not part of the key', () => {
  const mk = (done) => pr({ checks: [...Array(done).fill({ name: 'a', state: 'success' }), ...Array(5 - done).fill({ name: 'b', state: 'pending' })] });
  const a = rowState(mk(3)); const b = rowState(mk(4));
  assert.strictEqual(a.text, 'checks 3/5');
  assert.strictEqual(b.text, 'checks 4/5');
  assert.strictEqual(a.key, b.key);
});

test('key differs with rule or reason', () => {
  const f = (name) => rowState(pr({ checks: [{ name, state: 'failure' }] })).key;
  assert.notStrictEqual(f('test'), f('lint'));
  assert.strictEqual(rowState(pr({ reviews: [summary(1, 0)] })).key, rowState(pr({ reviews: [summary(2, 0)] })).key, 'a different count of approval blockers is still the same wait');
  assert.notStrictEqual(rowState(pr()).key, rowState(pr({ mergeState: 'BEHIND' })).key);
  assert.strictEqual(typeof rowState(pr()).key, 'string');
});

test('findings ride on merge', () => {
  const s = rowState(pr({ reviews: [summary(0, 3)] }));
  assert.strictEqual(s.rule, 9);
  assert.deepStrictEqual(s.extra, { text: '3 findings', prompt: `check the findings on PR ${ref} (${url})` });
  assert.strictEqual(rowState(pr({ reviews: [summary(0, 1)] })).extra.text, '1 finding');
});

test('unresolved fallback', () => {
  const s = rowState(pr({ unresolvedThreads: 1 }));
  assert.deepStrictEqual(s.extra, { text: '1 unresolved comment', prompt: `check the unresolved review comments on PR ${ref} (${url})` });
  assert.strictEqual(rowState(pr({ unresolvedThreads: 2 })).extra.text, '2 unresolved comments');
});

test('unresolved ignored when a summary is on head', () => {
  assert.strictEqual(rowState(pr({ reviews: [summary(0, 0)], unresolvedThreads: 4 })).extra, null);
});

test('extra is null for draft, blockers and running', () => {
  assert.strictEqual(rowState(pr({ isDraft: true, unresolvedThreads: 2 })).extra, null);
  assert.strictEqual(rowState(pr({ reviews: [summary(1, 2)], unresolvedThreads: 2 })).extra, null);
  assert.strictEqual(rowState(pr({ mergeState: 'UNKNOWN', unresolvedThreads: 2 })).extra, null);
});

test('extra on other rules', () => {
  assert.strictEqual(rowState(pr({ mergeState: 'BEHIND', unresolvedThreads: 2 })).extra.text, '2 unresolved comments');
});

test('actionable is true exactly for ACTIONABLE_RULES', () => {
  assert.deepStrictEqual(ACTIONABLE_RULES, [2, 3, 5, 7, 9]);
  const prs = [pr({ isDraft: true }), pr({ mergeable: 'CONFLICTING' }), pr({ checks: [{ name: 't', state: 'failure' }] }),
    pr({ reviews: [summary(1, 0)] }), pr({ reviewDecision: 'CHANGES_REQUESTED' }), pr({ checks: [{ name: 't', state: 'pending' }] }),
    pr({ mergeState: 'BEHIND' }), pr({ mergeState: 'BLOCKED' }), pr()];
  prs.forEach((p, i) => {
    const s = rowState(p);
    assert.strictEqual(s.rule, i + 1);
    assert.strictEqual(s.actionable, ACTIONABLE_RULES.includes(s.rule));
  });
});

test('changes requested on an older commit yields to checks still running on the head', () => {
  const stale = { body: 'x', state: 'CHANGES_REQUESTED', commitOid: 'old1', submittedAt: '2026-01-01T00:00:00Z' };
  const running = [{ name: 'review', state: 'pending' }, { name: 'test', state: 'success' }];
  const s = rowState(pr({ reviewDecision: 'CHANGES_REQUESTED', reviews: [stale], checks: running }));
  assert.strictEqual(s.rule, 6);
  assert.strictEqual(s.text, 'checks 1/2');
  // the reviewer finished and still wants changes, on the head this time
  const fresh = { ...stale, commitOid: pr().headOid, submittedAt: '2026-01-02T00:00:00Z' };
  assert.strictEqual(rowState(pr({ reviewDecision: 'CHANGES_REQUESTED', reviews: [stale, fresh], checks: running })).rule, 5);
  // nothing running: the old request still stands
  assert.strictEqual(rowState(pr({ reviewDecision: 'CHANGES_REQUESTED', reviews: [stale], checks: [{ name: 'test', state: 'success' }] })).rule, 5);
  // no review states known (a person's review fetched without state): keep changes requested
  assert.strictEqual(rowState(pr({ reviewDecision: 'CHANGES_REQUESTED', reviews: [], checks: running })).rule, 5);
});

test('blocked and behind: update branch comes before needs human review', () => {
  const both = rowState(pr({ reviews: [summary(1, 0)], mergeState: 'BLOCKED', reviewDecision: 'REVIEW_REQUIRED', canUpdateBranch: true }));
  assert.strictEqual(both.rule, 7);
  assert.strictEqual(both.text, 'update branch');
  assert.strictEqual(rowState(pr({ reviews: [summary(1, 0)], mergeState: 'BEHIND' })).rule, 7);
  // a CLEAN PR that is behind but not required to be up to date is still mergeable
  assert.strictEqual(rowState(pr({ canUpdateBranch: true })).rule, 9);
});

test('needs human review waits on someone else: not in the badge, reasons in the detail', () => {
  assert.ok(!ACTIONABLE_RULES.includes(4));
  assert.ok(ACTIONABLE_RULES.includes(7));
  const body = `ok\n<!-- pr-auto-review-findings: ${b64(JSON.stringify({ blockers: ['touches control paths: `.github/x.py`'], findings: [] }))} -->`;
  const s = rowState(pr({ reviews: [{ body, state: 'COMMENTED', commitOid: 'head1', submittedAt: '2026-01-02T00:00:00Z' }] }));
  assert.strictEqual(s.rule, 4);
  assert.strictEqual(s.actionable, false);
  assert.deepStrictEqual(s.detail, ['The auto-review may not approve: touches control paths: `.github/x.py`']);
  assert.deepStrictEqual(rowState(pr({ mergeState: 'BLOCKED', reviewDecision: 'REVIEW_REQUIRED' })).detail, ['A review is required before merging.']);
  assert.deepStrictEqual(rowState(pr()).detail, []);
});

test('a PR that only waits for a review says for whom, once somebody is asked, and its link asks', () => {
  const mina = { kind: 'user', id: 'mina-dev', name: 'Mina Park' }, lee = { kind: 'user', id: 'lee', name: null };
  const platform = { kind: 'team', id: 'platform', name: 'Platform' };
  const bot = { reviews: [summary(1, 0)] }, required = { mergeState: 'BLOCKED', reviewDecision: 'REVIEW_REQUIRED' };
  for (const [rule, why] of [[4, bot], [8, required]]) {
    const says = (asked) => rowState(pr({ ...why, canAsk: true, asked }));
    assert.deepStrictEqual([[], [mina], [lee], [platform], [mina, lee], [mina, lee, platform]].map((asked) => says(asked).text), [
      'needs human review', 'waiting for Mina Park', 'waiting for lee', 'waiting for Platform', 'waiting for Mina Park and lee', 'waiting for Mina Park and 2 more',
    ], `rule ${rule}`);
    assert.deepStrictEqual([[], [mina]].map((asked) => says(asked).waits), [false, true]);
    for (const asked of [[], [mina]]) assert.deepStrictEqual(says(asked).action, { kind: 'ask' }, 'with somebody asked too: another can be');
    assert.deepStrictEqual(rowState(pr({ ...why, canAsk: false, asked: [mina] })).action, { kind: 'open' }, 'he may not ask there: GitHub, as before');
    // asking is no event: the row keeps its place, and its reasons
    const was = says([]), is = says([mina]);
    assert.deepStrictEqual([is.rule, is.key, is.dot, is.actionable, is.detail], [was.rule, was.key, was.dot, was.actionable, was.detail]);
    assert.deepStrictEqual([is.rule, is.key], [rule, String(rule)]);
  }
  assert.strictEqual(rowState(pr({ ...required, canAsk: true, unresolvedThreads: 2 })).extra.text, '2 unresolved comments', 'the second link stays');
});

test('who is asked changes nothing in any other state', () => {
  const asked = [{ kind: 'user', id: 'mina-dev', name: 'Mina Park' }];
  for (const o of [{ isDraft: true }, { mergeable: 'CONFLICTING' }, { checks: [{ name: 'test', state: 'failure' }] }, { reviewDecision: 'CHANGES_REQUESTED' },
    { mergeState: 'BEHIND' }, { mergeState: 'UNKNOWN' }, { mergeState: 'BLOCKED' }, {}]) {
    assert.deepStrictEqual(rowState(pr({ ...o, canAsk: true, asked })), rowState(pr(o)), JSON.stringify(o));
  }
});

test('a commit status left pending once the review bot may not approve waits on a person, not on checks', () => {
  // The bot posts its summary, then holds a commit status pending until someone approves: no spinner forever.
  const held = { name: 'sign-off', state: 'pending', commitStatus: true };
  const s = rowState(pr({ reviews: [summary(1, 0)], mergeState: 'BLOCKED', reviewDecision: 'REVIEW_REQUIRED',
    checks: [{ name: 'test', state: 'success' }, held] }));
  assert.strictEqual(s.rule, 4);
  assert.strictEqual(s.text, 'needs human review');
  assert.strictEqual(s.dot, 'dim');
  assert.deepStrictEqual(s.action, { kind: 'open' });
  // nothing else running: updating the branch restarts nothing
  assert.deepStrictEqual(rowState(pr({ reviews: [summary(1, 0)], mergeState: 'BEHIND', checks: [held] })).detail, []);
});

test('a pending commit status still spins without the review bot\'s blockers on the head', () => {
  const status = { name: 'ci/legacy', state: 'pending', commitStatus: true };
  assert.strictEqual(rowState(pr({ checks: [status] })).rule, 6);
  assert.strictEqual(rowState(pr({ reviews: [summary(0, 2)], checks: [status] })).rule, 6, 'findings only: the bot may approve');
  assert.strictEqual(rowState(pr({ reviews: [summary(1, 0, 'old')], checks: [status] })).rule, 6, 'blockers on an older commit');
});

test('check runs still running spin even when the review bot may not approve', () => {
  const held = { name: 'sign-off', state: 'pending', commitStatus: true };
  const s = rowState(pr({ reviews: [summary(1, 0)], checks: [{ name: 'test', state: 'pending' }, held] }));
  assert.strictEqual(s.rule, 6);
  assert.strictEqual(s.text, 'checks 0/2');
  // past the first page of checks: unknown ones may still be running
  assert.strictEqual(rowState(pr({ reviews: [summary(1, 0)], checks: [held, { name: 'more checks', state: 'pending' }] })).rule, 6);
});

test('an older request for changes stands once only the held commit status is pending', () => {
  // The bot has reviewed the head, so no re-review is under way to replace the request (design 530, "States", rule 5).
  const stale = { body: 'x', state: 'CHANGES_REQUESTED', commitOid: 'old1', submittedAt: '2026-01-01T00:00:00Z' };
  const held = { name: 'sign-off', state: 'pending', commitStatus: true };
  const s = rowState(pr({ reviewDecision: 'CHANGES_REQUESTED', reviews: [stale, summary(1, 0)],
    checks: [{ name: 'test', state: 'success' }, held] }));
  assert.strictEqual(s.rule, 5);
  assert.strictEqual(s.text, 'changes requested');
});

test('behind base comes before checks running: the update restarts them anyway', () => {
  const running = [{ name: 'review', state: 'pending' }, { name: 'test', state: 'success' }];
  const s = rowState(pr({ mergeState: 'BEHIND', checks: running }));
  assert.strictEqual(s.rule, 7);
  assert.strictEqual(s.text, 'update branch');
  assert.deepStrictEqual(s.detail, ['Checks still running: 1/2. Updating restarts them.']);
  assert.strictEqual(rowState(pr({ mergeState: 'BLOCKED', canUpdateBranch: true, checks: running })).rule, 7);
  // not behind: still running
  assert.strictEqual(rowState(pr({ mergeState: 'BLOCKED', checks: running })).rule, 6);
  // a failed check still comes first
  assert.strictEqual(rowState(pr({ mergeState: 'BEHIND', checks: [{ name: 't', state: 'failure' }] })).rule, 3);
  assert.deepStrictEqual(rowState(pr({ mergeState: 'BEHIND' })).detail, []);
});
