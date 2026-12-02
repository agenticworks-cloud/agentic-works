'use strict';
// A tab's topic: which messages are worth asking about, what Haiku is asked, and what of its answer is kept.
const assert = require('assert');
const Topic = require('../src/topic');

// ---- short messages are answers and nudges, not new subjects: no call
for (const m of ['yes', 'sub-agent', 'choose B', 'merged', 'write handoff note, copiable', '', '   ', 'one two three four five'])
  assert.strictEqual(Topic.worthAsking(m), false, JSON.stringify(m));
for (const m of ['one two three four five six', 'please look at why the secret check fires on tool output', '  a\nb\tc  d e f '])
  assert.strictEqual(Topic.worthAsking(m), true, JSON.stringify(m));
assert.strictEqual(Topic.words('write handoff note, copiable'), 4);
assert.strictEqual(Topic.words(' a\n\nb\tc '), 3);

// ---- the prompt: the current topic, or none, and the message cut to its first 1,500 characters
{
  const p = Topic.prompt('', 'why does the secret check fire on tool output here');
  assert(p.includes('Current topic: none\n'), p);
  assert(p.includes('<message>\nwhy does the secret check fire on tool output here\n</message>'), p);
  assert(/reply exactly SAME/.test(p) && /2 to 4 words, lower case, no trailing punctuation/.test(p), p);
  const q = Topic.prompt('secret check', 'x'.repeat(1499) + 'yz' + 'w'.repeat(3000));
  assert(q.includes('Current topic: secret check\n'));
  assert(q.includes('x'.repeat(1499) + 'y\n</message>'), 'cut at 1,500 characters');
  assert(!q.includes('yz'));
}

// ---- the answer
const same = { same: true };
for (const a of ['SAME', 'same', 'Same.', ' "SAME" ', '**SAME**', 'SAME\n', "'same'!"]) assert.deepStrictEqual(Topic.parse(a), same, JSON.stringify(a));
assert.deepStrictEqual(Topic.parse('secret check in tool output'), { topic: 'secret check in tool output' });
assert.deepStrictEqual(Topic.parse('  "Release notes draft."  \n'), { topic: 'Release notes draft' }, 'trimmed, unquoted, trailing punctuation gone');
assert.deepStrictEqual(Topic.parse('`acme   login\n flow`'), { topic: 'acme login flow' }, 'whitespace collapsed');
assert.deepStrictEqual(Topic.parse('panel'), { topic: 'panel' }, 'one word is kept');
assert.deepStrictEqual(Topic.parse('one two three four five six'), { topic: 'one two three four five six' }, 'six words are kept');
for (const a of ['', '  ', '...', '""', 'one two three four five six seven', 'a'.repeat(41), 'The message is about something else entirely and so here is a long topic', undefined, null])
  assert.strictEqual(Topic.parse(a), null, JSON.stringify(a));

// ---- a Codex tab's small model: the first fast, cheap one its catalog lists (newest first), else none
const cat = (...slugs) => ({ defaultModel: { label: '', slug: '' }, models: slugs.map((v) => ({ value: v, label: v.toUpperCase(), efforts: ['low', 'medium'] })) });
assert.strictEqual(Topic.smallModel(cat('gpt-6.2-sol', 'gpt-6-luna', 'gpt-5.6-luna')), 'gpt-6-luna', 'the newest of the small ones');
assert.strictEqual(Topic.smallModel(cat('gpt-7', 'gpt-7-mini', 'gpt-7-nano')), 'gpt-7-mini');
assert.strictEqual(Topic.smallModel(cat('gpt-6.2-sol', 'gpt-6.2-astra')), '', 'none offered');
assert.strictEqual(Topic.smallModel(cat('lunatic-1')), '', 'a word, not a part of one');
assert.strictEqual(Topic.smallModel(null), '');

console.log('TOPIC OK');
