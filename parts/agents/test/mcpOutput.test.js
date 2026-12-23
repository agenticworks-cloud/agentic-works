'use strict';
// An MCP output as the filter's texts (src/mcpOutput.js, note 723): the texts of an output and a way to put them back,
// the hits that fit, the hiding, and the words for the user's note. Values are joined here from pieces.
// a run that stops before it prints 'mcpOutput tests passed' fails
process.exitCode = 1;
const assert = require('assert');
const { answerParts, knownOf, hideHere, stillHolds, foundOf, hiddenRules, answerWhere, itemOf } = require('../src/mcpOutput');
const { answerNotice } = require('../src/mcpAnswers');
const { sha256Hex } = require('../src/secretCheck');

const j = (...p) => p.join('');
const K = j('AKIA', 'IOSFODNN7', 'EXAMPLE');
const S = j('q7Zk3VbN8x', 'Lm2RtYw9Hd', 'P4sGf6Jc5A', 'uE1oXn0Ba7');   // 40 characters the random rule finds
const S2 = S.split('').reverse().join('');
const R = j('mT4cV9xQ2w', 'Er7YuI0oPa', 'S5dFg8HjK3', 'lZ6bN1vMq9');
const PH = (name) => '[secret ' + 'hidden: ' + name + ']';
const PHH = (name, handle) => '[secret ' + 'hidden: ' + name + ', handle ' + handle + ']';
const RANDOM = 'Random-looking string';
const B64 = 'aGVs' + 'bG8=';

// the texts of an output: binary payloads left out, each text's field, and put
{
  const blocks = [{ type: 'text', text: 'a' }, { type: 'image', data: B64, mimeType: 'image/png' }];
  const p = answerParts(blocks);
  assert.deepStrictEqual([p.texts, p.fields], [['text', 'a', 'image', 'image/png'], ['type', 'text', 'type', 'mimeType']]);
  assert.deepStrictEqual(p.put(['text', 'A', 'image', 'image/png'], 'N'),
    [{ type: 'text', text: 'N\n\nA' }, { type: 'image', data: B64, mimeType: 'image/png' }]);
  assert.deepStrictEqual(blocks[0], { type: 'text', text: 'a' }, 'never changed');
  assert.deepStrictEqual(p.put(p.texts, null), blocks, 'no notice: nothing added');
  assert.strictEqual(answerParts('x').put(['X'], 'N'), 'N\n\nX');
  const sc = answerParts({ content: [{ type: 'text', text: 'a' }], structuredContent: { driveId: 'd', items: [{ name: 'n' }], tags: ['t'] } });
  assert.deepStrictEqual(sc.fields, ['type', 'text', 'driveId', 'name', 'tags']);
  assert.strictEqual(sc.put(sc.texts, 'N').content[0].text, 'N\n\na');
  assert.deepStrictEqual(answerParts([{ type: 'image', data: B64, mimeType: 'image/png' }, { body: 'b' }]).put(['image', 'image/png', 'B'], 'N'),
    [{ type: 'image', data: B64, mimeType: 'image/png' }, { body: 'N\n\nB' }], 'no text key: the first string changed');
  // nothing hidden, no text key: the first string whose key is not `type`
  assert.deepStrictEqual(answerParts([{ type: 'x', uri: 'u' }]).put(['x', 'u'], 'N'), [{ type: 'x', uri: 'N\n\nu' }]);
  assert.deepStrictEqual(answerParts({ type: 'x' }).put(['x'], 'N'), { type: 'N\n\nx' }, 'only a type: it takes the notice');
  // two text blocks, only the second hidden: the notice still starts the first text block, and the second holds only
  // its hidden text
  const two = answerParts([{ type: 'text', text: 'first block' }, { type: 'text', text: 'second block' }]);
  assert.deepStrictEqual(two.texts, ['text', 'first block', 'text', 'second block']);
  assert.deepStrictEqual(two.put(['text', 'first block', 'text', 'HIDDEN'], 'NOTICE'),
    [{ type: 'text', text: 'NOTICE\n\nfirst block' }, { type: 'text', text: 'HIDDEN' }],
    'the first text block takes the notice, not the changed one');
}

// hits that fit their texts
{
  const at = { index: 0, start: 4, end: 4 + R.length, rule: RANDOM, handle: 'zzzzzz' }, t = ['see ' + R + ' here'];
  assert.deepStrictEqual(knownOf(t, [at]), [{ value: R, rule: RANDOM, handle: null }]);
  assert.deepStrictEqual(knownOf(t, [at, at], () => 'abcdef'), [{ value: R, rule: RANDOM, handle: 'abcdef' }]);
  for (const bad of [{ ...at, index: 1 }, { ...at, index: -1 }, { ...at, index: 0.5 }, { ...at, end: 4 }, { ...at, end: 99 },
    { ...at, start: -1 }, { ...at, rule: '' }, { ...at, rule: 7 }, null]) assert.deepStrictEqual(knownOf(t, [bad]), [], JSON.stringify(bad));
  assert.deepStrictEqual(knownOf(t, 'no list'), []);
  assert.deepStrictEqual(knownOf(t, [{ ...at, end: 99 }, at]), [{ value: R, rule: RANDOM, handle: null }], 'a bad one does not stop the rest');

  // hiding
  const h = hideHere(['key ' + K, 'id: ' + S, 'and ' + S2], { fields: [null, null, null] });
  assert.deepStrictEqual(h.texts, ['key ' + PH('AWS access key'), 'id: ' + S, 'and ' + PH(RANDOM)]);
  assert.deepStrictEqual(h.held.map((x) => [x.value, x.handle]), [[K, null], [S2, null]]);
  assert.strictEqual(h.notice, answerNotice({ shim: null }));
  assert.deepStrictEqual(hideHere(['build ' + S]), { texts: ['build ' + S], held: [], notice: null });
  assert.strictEqual(hideHere(['key ' + K, 'and ' + S2], { exceptions: { ignore: [], allowed: [sha256Hex(S2)] } }).texts[1], 'and ' + S2);
  assert.strictEqual(hideHere(t, { hits: [at] }).texts[0], 'see ' + PH(RANDOM) + ' here');
  // a hit's value the user's exceptions cover (Not a secret, an ignore expression): kept, as a find they cover is
  for (const exceptions of [{ ignore: [], allowed: [sha256Hex(R)] }, { ignore: [R], allowed: [] }]) {
    assert.deepStrictEqual(hideHere(t, { hits: [at], exceptions }), { texts: t, held: [], notice: null }, JSON.stringify(exceptions));
  }

  // a window's reply that still holds a value the look found, whole, and the exceptions don't cover it
  assert.strictEqual(stillHolds(t, t, [at]), true, 'left as it was');
  assert.strictEqual(stillHolds(t, ['see ' + PHH(RANDOM, 'abcdef') + ' here'], [at]), false, 'hidden');
  assert.strictEqual(stillHolds(t, ['see x' + R + 'y here'], [at]), false, 'inside a longer word');
  assert.strictEqual(stillHolds(t, t, [at], { ignore: [], allowed: [sha256Hex(R)] }), false, 'Not a secret');
  assert.strictEqual(stillHolds(t, t, [at], { ignore: [R], allowed: [] }), false, 'ignored');
  assert.strictEqual(stillHolds(t, t, [{ ...at, end: 99 }]), false, 'a hit that does not fit');
  assert.strictEqual(stillHolds(t, t, []), false, 'no hits');
  const word = 'Random-looking';   // a value that is a word of a placeholder: not counted inside one
  assert.strictEqual(stillHolds([word + ' x'], [PH(RANDOM) + ' x'], [{ index: 0, start: 0, end: word.length, rule: RANDOM }]), false, 'in a placeholder');
  assert.strictEqual(stillHolds([word + ' x'], [word + ' x'], [{ index: 0, start: 0, end: word.length, rule: RANDOM }]), true);
}

// the user's note
{
  assert.deepStrictEqual(foundOf([{ value: K, rule: 'AWS access key' }, { value: S, rule: RANDOM }, { value: 'v', rule: 'Nope' }]),
    [{ rule: 'aws-key', name: 'AWS access key', value: K }, { rule: 'random', name: RANDOM, value: S }, { rule: null, name: 'Nope', value: 'v' }]);
  const was = ['a ' + PHH('AWS access key', 'abcdef') + ' ' + S];
  assert.deepStrictEqual(hiddenRules(was, ['a ' + PHH('AWS access key', 'abcdef') + ' ' + PHH(RANDOM, 'ghijkl')]), [{ rule: 'random', name: RANDOM }]);
  assert.deepStrictEqual(hiddenRules(was, was), []);
  assert.deepStrictEqual(hiddenRules(['x'], ['y']), [{ rule: null, name: null }]);
  assert.deepStrictEqual(hiddenRules(['x ' + K], ['x ' + PH('AWS access key') + ' ' + PH('AWS access key') + ' ' + PH(RANDOM)]),
    [{ rule: 'aws-key', name: 'AWS access key' }, { rule: 'random', name: RANDOM }], 'in the order first seen');
  assert.deepStrictEqual(answerWhere(['x', 'key ' + K], [{ value: K, rule: 'AWS access key' }]), ['key [AWS access key, 20 characters]']);
  assert.strictEqual(itemOf('mcp__jira__get_issue', {}), "jira's get_issue");
  assert.strictEqual(itemOf('ReadMcpResourceTool', { server: 'jira', uri: 'jira://x' }), "jira's jira://x");
  assert.deepStrictEqual([itemOf('ListMcpResourcesTool', { server: 'jira' }), itemOf('ListMcpResourcesTool', {})], ["jira's resources", 'MCP resources']);
  assert.strictEqual(itemOf('Bash', {}), 'Bash');
  assert.strictEqual(itemOf('mcp__s__' + 'x'.repeat(300), {}).length, 200);
}

console.log('mcpOutput tests passed');
process.exitCode = 0;
