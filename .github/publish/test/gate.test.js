'use strict';
// The gate a merge passes to go public: Check main's status words, and which of the review, Main check or the allow
// list lets a merge out. Statuses come from a Map, no GitHub.
const test = require('node:test');
const assert = require('node:assert');
const { checkDescription, readsEveryFile, gateOf, REVIEW_CONTEXT, CHECK_CONTEXT } = require('../gate');

test('checkDescription: every file or this merge, findings and files not read', () => {
  const d = (scope, findings, notRead) => checkDescription(scope, { findings, notRead });
  assert.strictEqual(d('tree', 0, 0), 'Every file: nothing found');
  assert.strictEqual(d('tree', 1, 0), 'Every file: 1 finding');
  assert.strictEqual(d('tree', 2, 1), 'Every file: 2 findings, 1 not read');
  assert.strictEqual(d('merge', 0, 3), 'This merge: 3 not read');
  assert.strictEqual(readsEveryFile('Every file: 1 finding'), true);
  assert.strictEqual(readsEveryFile('This merge: nothing found'), false);
});

test('gateOf: the review on the merged commit, then Main check on the merge, then allow', async () => {
  const merge = { sha: 'm'.repeat(40), parents: ['a'.repeat(40), 'b'.repeat(40)] };
  const gate = (statuses, allow = [], pr = 12) => {
    const map = new Map(statuses.map(([sha, context, state]) => [`${sha} ${context}`, { state, description: '' }]));
    return gateOf(merge, { pr, allow, statusOf: async (sha, context) => map.get(`${sha} ${context}`) || null });
  };
  assert.strictEqual(await gate([[merge.parents[1], REVIEW_CONTEXT, 'success']]), 'review');
  assert.notStrictEqual(await gate([[merge.sha, REVIEW_CONTEXT, 'success']]), 'review');
  assert.strictEqual(await gate([[merge.parents[1], REVIEW_CONTEXT, 'failure'], [merge.sha, CHECK_CONTEXT, 'success']]),
    'check');
  assert.strictEqual(await gate([], [12]), 'allow');
  assert.strictEqual(await gate([], []), null);
  assert.strictEqual(await gate([[merge.sha, CHECK_CONTEXT, 'pending']]), null);
});
