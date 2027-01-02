'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { SWITCHES, offRules, offNames, offSaid } = require('../src/switches');

const get = (o) => (key) => o[key];

test('the three switches, in the order they are said', () => {
  assert.deepStrictEqual(SWITCHES, [
    { rule: 'oneOnOne', setting: 'needsYou.oneToOne', name: 'one-to-one chats' },
    { rule: 'groupMention', setting: 'needsYou.groupMentions', name: '@mentions of you in group chats' },
    { rule: 'channelMention', setting: 'needsYou.channelMentions', name: '@mentions of you in channels' }]);
});

test('a rule is off only when its setting is false', () => {
  assert.deepStrictEqual([...offRules(get({ 'needsYou.oneToOne': true, 'needsYou.mentionsOnly': false }))], [], 'unset or true is on');
  for (const s of SWITCHES) assert.deepStrictEqual([...offRules(get({ [s.setting]: false }))], [s.rule]);
});

test("the channels' rule is named only while channels are on", () => {
  const all = new Set(SWITCHES.map((s) => s.rule));
  assert.deepStrictEqual(offNames(all, { channelsOn: true }), SWITCHES.map((s) => s.name));
  assert.deepStrictEqual(offNames(all, { channelsOn: false }), ['one-to-one chats', '@mentions of you in group chats']);
  // only those that are off
  assert.deepStrictEqual(offNames(new Set(['channelMention', 'oneOnOne']), { channelsOn: true }), ['one-to-one chats', '@mentions of you in channels']);
  assert.deepStrictEqual(offNames(new Set(), { channelsOn: true }), []);
});

test('what the heading and the empty line say', () => {
  assert.strictEqual(offSaid([]), null);
  assert.deepStrictEqual(offSaid(['one-to-one chats']), {
    line: '1 rule off', empty: 'Nothing needs you. Switched off: one-to-one chats.',
    hover: 'Switched off: one-to-one chats.\nIts switch is in the Rules tab of the AI Agents side bar, or in Settings.' });
  assert.deepStrictEqual(offSaid(['a', 'b']), {
    line: '2 rules off', empty: 'Nothing needs you. Switched off: a, b.',
    hover: 'Switched off: a, b.\nTheir switches are in the Rules tab of the AI Agents side bar, or in Settings.' });
});
