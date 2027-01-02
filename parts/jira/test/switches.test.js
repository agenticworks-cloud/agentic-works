'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { SWITCHES, offRules, offNames, offSaid } = require('../src/switches');

const get = (o) => (key) => o[key];

test('the six switches, in the order they are said', () => {
  assert.deepStrictEqual(SWITCHES, [
    { rule: 'mentions', setting: 'needsYou.mentions', name: 'mentions of you in Jira' },
    { rule: 'assigned', setting: 'needsYou.assigned', name: 'tickets assigned to you' },
    { rule: 'comments', setting: 'needsYou.comments', name: 'comments on your tickets' },
    { rule: 'reported', setting: 'needsYou.reported', name: 'tickets you reported' },
    { rule: 'pageMentions', setting: 'needsYou.pageMentions', name: 'mentions of you in Confluence' },
    { rule: 'pageComments', setting: 'needsYou.pageComments', name: 'comments on your pages' }]);
});

test('a rule is off only when its setting is false', () => {
  assert.deepStrictEqual([...offRules(get({ 'needsYou.mentions': true, 'needsYou.assigned': null }))], [], 'unset or true is on');
  for (const s of SWITCHES) assert.deepStrictEqual([...offRules(get({ [s.setting]: false }))], [s.rule]);
});

test("Confluence's two are named only while Confluence is on", () => {
  const all = new Set(SWITCHES.map((s) => s.rule));
  assert.deepStrictEqual(offNames(all, { confluenceOn: true }), SWITCHES.map((s) => s.name));
  assert.deepStrictEqual(offNames(all, { confluenceOn: false }), SWITCHES.slice(0, 4).map((s) => s.name));
  // only those that are off
  assert.deepStrictEqual(offNames(new Set(['pageComments', 'assigned']), { confluenceOn: true }),
    ['tickets assigned to you', 'comments on your pages']);
  assert.deepStrictEqual(offNames(new Set(), { confluenceOn: true }), []);
});

test('what the heading and the empty line say', () => {
  assert.strictEqual(offSaid([]), null);
  assert.deepStrictEqual(offSaid(['mentions of you in Jira']), {
    line: '1 rule off', empty: 'Nothing needs you. Switched off: mentions of you in Jira.',
    hover: 'Switched off: mentions of you in Jira.\nIts switch is in the Rules tab of the AI Agents side bar, or in Settings.' });
  assert.deepStrictEqual(offSaid(['a', 'b']), {
    line: '2 rules off', empty: 'Nothing needs you. Switched off: a, b.',
    hover: 'Switched off: a, b.\nTheir switches are in the Rules tab of the AI Agents side bar, or in Settings.' });
});
