'use strict';
// The switches of the Rules tab (note 613). Parts share no files, so each has a table of its own: the tab's lines
// (parts/agents/src/ruleLines.js), the rules that Teams, Email, Jira and the PRs part say are off
// (parts/*/src/switches.js), and the settings each part declares. This holds them to one another, so that a change to
// one can't leave the others behind.
const assert = require('node:assert');
const path = require('node:path');

const root = path.join(__dirname, '..');
const { LINES, rows } = require('../parts/agents/src/ruleLines');
const { SETTINGS } = require('../src/companyChoices');
const { readParts } = require('../src/parts');

/** The settings the package.json in `dir` declares, by their whole keys. */
function settingsOf(dir) {
  const blocks = [require(path.join(dir, 'package.json')).contributes.configuration || []].flat();
  return Object.assign({}, ...blocks.map((b) => b.properties));
}
const PARTS = readParts(root);
const DECLARED = Object.fromEntries(PARTS.map((p) => [p.id, settingsOf(p.dir)]));
const SWITCHED = LINES.filter((l) => l.setting);   // the others are switched in the rule's own file, or not at all
const hasLine = (key) => SWITCHED.some((l) => l.setting === key);

// each line's setting is one of the part its key begins with: a boolean, true as it comes. It is the user's for every
// window, but for an agents.* one, which has no scope: a workspace may set its own value of those (note 613)
for (const { setting } of SWITCHED) {
  const id = setting.split('.')[0], it = (DECLARED[id] || {})[setting];
  assert.ok(it, `${setting}: no part ${id} declares it`);
  assert.strictEqual(it.type, 'boolean', `${setting}: its type`);
  assert.strictEqual(it.default, true, `${setting}: its default`);
  assert.strictEqual(it.scope, id === 'agents' ? undefined : 'application', `${setting}: its scope`);
}

// the parts whose switches.js says which of their rules are off; the PRs part's is said by the Repos part, which shows its
// lists (note 512). Another part with a line of the code's needs one too
const NAMED = ['teams', 'email', 'jira', 'pullRequests'].map((id) => ({ id, ...require(path.join(PARTS.find((p) => p.id === id).dir, 'src', 'switches')) }));
for (const { setting } of SWITCHED.filter((l) => l.letsIn)) {
  const id = setting.split('.')[0];
  assert.ok(NAMED.some((part) => part.id === id), `${setting}: no switches.js of the part ${id} here, to say when it is off`);
}

// what a part says is off is its lines, in the tab's order and by their names. Not every new message in a group chat,
// whose setting is the other way round: it comes switched off
for (const { id, SWITCHES } of NAMED) {
  const lines = SWITCHED.filter((l) => l.letsIn && l.setting.startsWith(`${id}.`) && l.setting !== 'teams.needsYou.mentionsOnly');
  // two lines of one name say where they are: "mentions of you in Jira"
  const where = (l) => (lines.some((o) => o !== l && o.name === l.name) ? l.heading.replace('Needs you', '') : '');
  assert.deepStrictEqual(SWITCHES.map((s) => [`${id}.${s.setting}`, s.name]),
    lines.map((l) => [l.setting, l.name[0].toLowerCase() + l.name.slice(1) + where(l)]), `${id}: its switches and the tab's lines`);
}

// and the words around those names are the same in each
for (const names of [[], ['a'], ['a', 'b'], ['a', 'b', 'c']]) {
  const [teams, ...others] = NAMED;
  for (const part of others) assert.deepStrictEqual(part.offSaid(names), teams.offSaid(names), `offSaid, ${names.length} off: ${part.id}'s and Teams'`);
}

// no setting of Needs you is without a line, in whichever part
for (const [id, settings] of Object.entries(DECLARED)) {
  const without = Object.keys(settings).filter((key) => /^\w+\.needsYou\b/.test(key) && !hasLine(key));
  assert.deepStrictEqual(without, [], `${id}: settings of Needs you with no line in the Rules tab`);
}

// under its name, a line of the model's says on hover what its setting's description begins with
const shown = rows({ get: () => undefined, own: null, tab: null });
for (const { id, setting } of SWITCHED.filter((l) => l.says && l.name)) {
  const [first] = DECLARED.agents[setting].description.match(/^.+?\.(?= |$)/) || [];
  assert.strictEqual(shown.find((r) => r.id === id).hover.split('\n')[1], first, `${id}: its hover and its setting's description`);
}

// a company file sets none of them (note 613, Non-goals)
assert.deepStrictEqual(SETTINGS.filter(hasLine), [], 'settings of the Rules tab that a company file sets');

// and the root's package.json, the one VS Code reads, has each as its part does
const inRoot = settingsOf(root);
for (const { setting } of SWITCHED) {
  assert.deepStrictEqual(inRoot[setting], DECLARED[setting.split('.')[0]][setting], `${setting}: the root's package.json`);
}

console.log('ruleSwitches: ok');
