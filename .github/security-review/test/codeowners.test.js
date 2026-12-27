'use strict';
// .github/CODEOWNERS: whose review GitHub asks for as a PR opens. A PR of Dependabot's shows in Needs you, in the Repos
// side bar, because it asks for the maintainer's review by name (note 911, "Dependabot's PRs").
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

test("every file is the maintainer's, by name, so each PR he didn't open asks for his review", () => {
  const text = fs.readFileSync(path.join(__dirname, '..', '..', 'CODEOWNERS'), 'utf8');
  const rules = text.split('\n').map((line) => line.replace(/#.*/, '').trim()).filter(Boolean);
  // one rule and no more: of the rules that match a file, GitHub goes by the last
  assert.deepStrictEqual(rules, ['* @seanahn']);
});
