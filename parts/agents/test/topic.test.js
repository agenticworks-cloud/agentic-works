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
// a label before it is not the topic (Sean, 2026-12-02: the working line showed "new topic:", as Haiku had answered,
// echoing the prompt's "reply with a new topic")
for (const [a, want] of [['new topic: tab icons', 'tab icons'], ['New topic: Tab icons', 'Tab icons'], ['**New topic:** tab icons', 'tab icons'],
  ['**New topic**: tab icons', 'tab icons'], ['Topic: release notes', 'release notes'], ['"New Topic: acme login flow."', 'acme login flow']])
  assert.deepStrictEqual(Topic.parse(a), { topic: want }, JSON.stringify(a));
for (const a of ['new topic:', 'Topic:', '**New topic:**']) assert.strictEqual(Topic.parse(a), null, JSON.stringify(a));
assert.deepStrictEqual(Topic.parse('topic naming'), { topic: 'topic naming' }, 'a topic of its own that starts with the word');
// an answer that explains itself first, its topic or SAME on a line of its own at the end, as Haiku answered once in
// three when asked about Sean's message of 2026-12-02 (his "the topic is not merge, it's remove new topic:": thrown
// away, the answer left the topic before it showing): the last line
assert.deepStrictEqual(Topic.parse('The message is about the spinner above the composer, a different subject, so a new topic fits.\n\ncomposer spinner icons'), { topic: 'composer spinner icons' });
assert.deepStrictEqual(Topic.parse('It goes on with the current topic.\nSAME'), same);
assert.deepStrictEqual(Topic.parse('New topic:\n**composer spinner icons**'), { topic: 'composer spinner icons' }, 'a label on a line of its own');
assert.strictEqual(Topic.parse('The user is asking about the budget reader\nand wants a closer look at it later today'), null, 'a sentence over two lines is still no topic');
// a short line before it, which joined to it would pass for a topic: the last line still, set apart by a blank line or
// a line that ends as a sentence does (a topic broken over two lines, as above, is one topic)
assert.deepStrictEqual(Topic.parse('Sure.\nSAME'), same);
assert.deepStrictEqual(Topic.parse('Still on it.\nrelease notes draft'), { topic: 'release notes draft' });
assert.deepStrictEqual(Topic.parse('A new subject\n\nrelease notes draft'), { topic: 'release notes draft' });
assert.deepStrictEqual(Topic.parse('SAME\n\nThe message goes on with the current topic, so it stays as it is.'), null, 'its last line no answer: none (the topic stays)');
// a label before SAME is SAME, never a topic "SAME"
for (const a of ['Topic: SAME', 'New topic: same', '**New topic:** SAME', 'New topic:\nSAME']) assert.deepStrictEqual(Topic.parse(a), same, JSON.stringify(a));
// a dash for the colon is a label too, a dash in a word is not; the label's words alone are no topic
assert.deepStrictEqual(Topic.parse('New Topic - tab icons'), { topic: 'tab icons' });
assert.deepStrictEqual(Topic.parse('New topic — tab icons'), { topic: 'tab icons' });
assert.deepStrictEqual(Topic.parse('topic-modeling basics'), { topic: 'topic-modeling basics' });
for (const a of ['new topic', 'New Topic.', 'topic']) assert.strictEqual(Topic.parse(a), null, JSON.stringify(a));
// one kept with its label before: shown without it
assert.strictEqual(Topic.unlabel('new topic: tab icons'), 'tab icons');
assert.strictEqual(Topic.unlabel('tab icons'), 'tab icons');
assert.strictEqual(Topic.unlabel(''), '');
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
