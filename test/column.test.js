'use strict';
// Where a tab that is not a chat opens (parts/*/src/column.js, the same bytes in the Repos and Agents parts): the
// repo's tab and a workspace's Permissions tab in the Repos part, the central Permissions tab in the Agents part. The
// rule's own cases are in parts/repos/test/repoPanel.test.js; the central tab's in
// parts/agents/test/permissionsTab.test.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

test('the two copies are byte for byte the same', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', 'parts', p, 'src', 'column.js'));
  assert.ok(read('repos').equals(read('agents')), 'agents');
});

test('the Repos part takes the rule from it', () => {
  const { pickColumn } = require('../parts/repos/src/column');
  assert.strictEqual(require('../parts/repos/src/repoPanel').pickColumn, pickColumn);
});

// A chat that runs in another window has a tab of a type of its own here (note 225): a chat's tab like any other
test("a chat of another window's is a chat", () => {
  const { pickColumn } = require('../parts/repos/src/column'), [own, shared] = ['perch.session', 'perch.shared'].map((type) => `mainThreadWebview-${type}`);
  const opens = (...groups) => pickColumn(groups.map(([isActive, ...viewTypes], i) => ({ viewColumn: i + 1, isActive, viewTypes })));
  assert.strictEqual(opens([true, shared], [false, '']), 2, 'never in a group of them');
  assert.strictEqual(opens([true, own, shared], [false, '']), 2, 'nor in one of both');
  assert.strictEqual(opens([true, shared], [false, own]), 'beside');
  for (const other of ['perch.sharedPermissions', 'perch.permissions', 'gannet.repo']) assert.strictEqual(opens([true, `mainThreadWebview-${other}`], [false, '']), 1, other);
});
