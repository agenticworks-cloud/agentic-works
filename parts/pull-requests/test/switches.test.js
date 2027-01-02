'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { SWITCHES, offRules, offNames, offSaid } = require('../src/switches');

const get = (o) => (key) => o[key];

test('the two switches', () => {
  assert.deepStrictEqual(SWITCHES, [
    { rule: 'reviews', setting: 'needsYou.reviews', name: 'reviews asked of you' },
    { rule: 'yours', setting: 'needsYou.yours', name: 'your own PRs that need you' },
  ]);
});

test('a rule is off only when its setting is false', () => {
  assert.deepStrictEqual([...offRules(get({}))], [], 'unset is on');
  for (const { rule, setting } of SWITCHES) {
    for (const value of [true, null, undefined, 0, '']) assert.deepStrictEqual([...offRules(get({ [setting]: value }))], [], `${rule} ${value}`);
    assert.deepStrictEqual([...offRules(get({ [setting]: false }))], [rule]);
  }
  assert.deepStrictEqual([...offRules(() => false)], ['reviews', 'yours']);
});

test('the names of those that are off, in the order of their lines', () => {
  assert.deepStrictEqual(offNames(new Set(['yours', 'reviews'])), ['reviews asked of you', 'your own PRs that need you']);
  assert.deepStrictEqual(offNames(new Set(['yours'])), ['your own PRs that need you']);
  assert.deepStrictEqual(offNames(new Set()), []);
});

test('what the heading and the empty line say', () => {
  assert.strictEqual(offSaid([]), null);
  assert.deepStrictEqual(offSaid(['reviews asked of you']), {
    line: '1 rule off', empty: 'Nothing needs you. Switched off: reviews asked of you.',
    hover: 'Switched off: reviews asked of you.\nIts switch is in the Rules tab of the AI Agents side bar, or in Settings.' });
  assert.deepStrictEqual(offSaid(['a', 'b']), {
    line: '2 rules off', empty: 'Nothing needs you. Switched off: a, b.',
    hover: 'Switched off: a, b.\nTheir switches are in the Rules tab of the AI Agents side bar, or in Settings.' });
});
