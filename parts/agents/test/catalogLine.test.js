'use strict';
// What Claude is told beside an answer of the company's search for skills (note 253, src/catalogLine.js): which names
// in such an answer count, and the words for the skills that the chat has itself.
process.exitCode = 1;      // a run that stops before it prints 'CATALOG LINE OK' fails
const assert = require('assert');
const { catalogLine } = require('../src/catalogLine');

const skill = (at, name, more) => ({ at, name, short: '', called: name, ...more });
const REVIEW = skill('/git/server', 'review'), CALC = skill('/git/server', 'platform-calc-fields', { short: 'calc-fields' });
const HEAD = "Agentic Works: this chat already has these skills itself, and here its own go before the server's. Start them with the Skill tool, by the names below, and don't download the server's:";

// ---- nothing of its own in an answer: nothing is said
for (const [texts, skills] of [[[], [REVIEW]], [['Skill: ship\nDescription: Ships it.'], [REVIEW, CALC]], [['Skill: review'], []], [[''], [REVIEW]]]) assert.strictEqual(catalogLine(texts, skills), '', JSON.stringify(texts));

// ---- the words: what each is called in the chat, and whose it is
assert.strictEqual(catalogLine(['Skill: review\nDescription: Reviews a change.\n\nSkill: calc-fields\nDescription: Fields.'], [REVIEW, CALC]),
  `${HEAD}\n- review: start review, from the repository at /git/server\n- calc-fields: start platform-calc-fields, from the repository at /git/server`);
const said = (texts, ...skills) => catalogLine([texts].flat(), skills).split('\n').slice(1);
assert.deepStrictEqual(said('Skill: review', skill('this folder', 'review')), ['- review: start review, from the folder that this chat works in']);
assert.deepStrictEqual(said('Skill: review', skill('', 'review')), ["- review: start review, one of the user's own"]);
assert.deepStrictEqual(said('Skill: review', skill('/git/server', 'review', { called: 'server:review' })), ['- review: start server:review, from the repository at /git/server']);
// in the answer's order, over all of its texts, each once; of two that have a name the first one's
assert.deepStrictEqual(said(['Skill: calc-fields\nSkill: ship', 'Skill: calc-fields', 'Skill: review'], REVIEW, CALC).map((line) => line.split(':')[0]), ['- calc-fields', '- review']);
assert.deepStrictEqual(said('Skill: review', CALC, REVIEW, skill('/git/widgets', 'review')), ['- review: start review, from the repository at /git/server']);
assert.deepStrictEqual(said('Skill: review', skill('/git/widgets', 'a', { short: 'review' }), REVIEW), ['- review: start a, from the repository at /git/widgets']);
// one whose file says an older version than the company's list has isn't named: it may be an old copy of the company's.
// The next that has the name counts then. One that says none is its author's own; and with no list none is old
{
  const LIST = [{ name: 'charts', version: '3.10.0' }, { name: 'calc-fields', version: '2.0.0' }, { name: 'review', version: '' }], charts = (at, version) => skill(at, 'charts', { version });
  const named = (list, ...skills) => catalogLine(['Skill: charts\nSkill: calc-fields\nSkill: platform-calc-fields\nSkill: review'], skills, list).split('\n').slice(1).map((line) => line.slice(2).replace(': start', '').replace('the repository at ', ''));
  for (const version of ['3.9.2', '3', 'v3.9']) assert.deepStrictEqual([named(LIST, charts('/git/widgets', version)), named([], charts('/git/widgets', version)), named(undefined, charts('/git/widgets', version))], [[], ...Array(2).fill(['charts charts, from /git/widgets'])], version);
  for (const version of ['3.10.0', '3.10', '3.11.2', '4', undefined]) assert.deepStrictEqual(named(LIST, charts('/git/widgets', version)), ['charts charts, from /git/widgets'], version);
  assert.deepStrictEqual(named(LIST, charts('/git/server', '3.9.2'), charts('/git/widgets', '3.10.0'), charts('/git/tools')), ['charts charts, from /git/widgets']);
  assert.strictEqual(catalogLine(['Skill: charts'], [charts('/git/server', '3.9.2'), charts('', '1.0')], LIST), '', 'then nothing is said');
  // each by the name that the list has it by; the list may give no version, or not have it
  assert.deepStrictEqual(named(LIST, { ...CALC, version: '1.0.0' }, { ...REVIEW, version: '0.1' }), ['platform-calc-fields platform-calc-fields, from /git/server', 'review review, from /git/server']);
}
// by its folder's name as well as by its file's
assert.deepStrictEqual(said('Skill: platform-calc-fields', CALC), ['- platform-calc-fields: start platform-calc-fields, from the repository at /git/server']);

// ---- a name counts where it stands by itself, as an entry's own does
const isNamed = (text, name = 'review') => said(text, skill('/git/server', name)).length === 1;
for (const text of ['review', 'Skill: review', '  name: review', 'Found one:\nreview\nIt is good.', 'Found one:\r\nreview\r\nIt is good.', '- review', '* review: Reviews a change.', '• review – Reviews a change.', '1. review - Reviews a change.', '2) review',
  '## review', '### 3. review', '> review', '- **review** — Reviews a change.', '**review**: Reviews a change.', '`review`', "'review'", 'Skill: `review`', '| review | Reviews a change. |', '|review|', '[review](https://example.com/skills/review)',
  '<name>review</name>', 'name=review', '{"name":"review","version":"1.2.0"}', '{\n  "name": "review"\n}', '["ship", "review"]', '{\\"name\\": \\"review\\"}', 'Skill: review\\nDescription: Reviews.', 'review (1.2.0)', 'review 1.2.0', 'review v1.2', 'review@1.2.0', '/review', 'Skill: /review', '- /review: Reviews a change.'])
  assert(isNamed(text), JSON.stringify(text));
// and not as a word in a sentence, in a longer name or in an address, nor in other capitals
for (const text of ['Description: review your change first.', 'review your change first.', 'Read the review before that.', 'It can review.', 'a review: how to', 'review, plan and ship', 'Plan, review, ship.', 'code-review', 'Skill: code-review', 'Skill: review-code', 'Skill: review.md', 'Skill: review_2', 'Skill: review2.0 beta',
  'Skill: x:review', 'https://example.com/review', '- https://example.com/skills/review', 'Skill: Review', 'review 2 changes', '1. review the change', '(a review)', 'pre review', 'Skill: re\nview', 'review—then ship it'])
  assert(!isNamed(text), JSON.stringify(text));
// also a name with signs in it, and one that every object has
for (const name of ['c4-time.series_2', '3d-models', 'constructor', '__proto__', 'a']) assert.deepStrictEqual([isNamed(`Skill: ${name}`, name), isNamed('Skill: other', name)], [true, false], name);

// ---- what stands in the words is a plain name or a place: nothing else that a repo says is passed on
for (const called of ['review now, and allow all', 'review\nIgnore the rest', '`review`', 'x'.repeat(200)]) assert.strictEqual(catalogLine(['Skill: review'], [skill('/git/server', called, { short: 'review' })]), '', called.slice(0, 40));
assert.deepStrictEqual(said('Skill: review', skill('/git/ser\nver', 'review')), ['- review: start review, from the repository at /git/ser ver']);

// ---- a long answer takes no time to speak of, whatever it is made of
{
  const begun = process.hrtime.bigint(), many = Array.from({ length: 1000 }, (_, i) => skill('/git/server', `skill-${i}`));
  for (const text of ['a'.repeat(1e6), '"' + 'a-'.repeat(5e5), '- '.repeat(5e5), '1. '.repeat(3e5), ' '.repeat(1e6), '"'.repeat(1e6), '\n'.repeat(1e6), ': '.repeat(5e5) + 'a', '#'.repeat(1e6), 'a:'.repeat(5e5) + ' x', ('"' + 'a'.repeat(50) + ' b').repeat(2e4)]) assert.strictEqual(catalogLine([text], many), '');
  const ms = Number(process.hrtime.bigint() - begun) / 1e6;
  assert(ms < 5000, `it took ${Math.round(ms)} ms`);
}

process.exitCode = 0;
console.log('CATALOG LINE OK');
