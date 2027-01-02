'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { SWITCHES, offRules, offNames, offSaid } = require('../src/switches');

const get = (o) => (key) => o[key];

test('the one switch', () => {
  assert.deepStrictEqual(SWITCHES, [{ rule: 'toYou', setting: 'needsYou.toYou', name: 'email to you from a person' }]);
});

test('a rule is off only when its setting is false', () => {
  assert.deepStrictEqual([...offRules(get({}))], [], 'unset is on');
  for (const value of [true, null, undefined, 0, '']) assert.deepStrictEqual([...offRules(get({ 'needsYou.toYou': value }))], [], String(value));
  assert.deepStrictEqual([...offRules(get({ 'needsYou.toYou': false }))], ['toYou']);
});

test('the names of those that are off', () => {
  assert.deepStrictEqual(offNames(new Set(['toYou'])), ['email to you from a person']);
  assert.deepStrictEqual(offNames(new Set()), []);
});

test('what the heading and the empty line say', () => {
  assert.strictEqual(offSaid([]), null);
  assert.deepStrictEqual(offSaid(['email to you from a person']), {
    line: '1 rule off', empty: 'Nothing needs you. Switched off: email to you from a person.',
    hover: 'Switched off: email to you from a person.\nIts switch is in the Rules tab of the AI Agents side bar, or in Settings.' });
  assert.deepStrictEqual(offSaid(['a', 'b']), {
    line: '2 rules off', empty: 'Nothing needs you. Switched off: a, b.',
    hover: 'Switched off: a, b.\nTheir switches are in the Rules tab of the AI Agents side bar, or in Settings.' });
});
