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
