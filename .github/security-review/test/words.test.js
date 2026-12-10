'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { parseWords, wordLines, hasWord } = require('../words');

test('a plain word matches in any case, as a whole word', () => {
  const { matchers } = parseWords('ZebraCorp\n\n');
  assert.deepStrictEqual(wordLines(matchers, 'fine\nzebracorp here\nzebracorpx'), [2]);
});
test('a line between slashes is a regular expression with its flags', () => {
  const { matchers } = parseWords('/\\bZQ\\b/\n/\\bzq-[a-z]/i');
  assert.deepStrictEqual(wordLines(matchers, 'zq\nZQ ok\nZQ-skill'), [2, 3]);
});
test('a regular expression with the g flag matches every time', () => {
  const { matchers } = parseWords('/zebra/gi');
  assert.ok(hasWord(matchers, 'Zebra')); assert.ok(hasWord(matchers, 'Zebra'));
});
test('a line that does not compile is reported by its number only', () => {
  const r = parseWords('fine\n/([/\n');
  assert.deepStrictEqual(r.badLines, [2]); assert.strictEqual(r.matchers.length, 1);
});
test('padded lines are trimmed', () => assert.ok(hasWord(parseWords('  ZebraCorp  ').matchers, 'a zebracorp')));
test('a slash line that is not /source/flags with real flags is a bad line, by number only', () => {
  for (const bad of ['/abc/I', '/abc/zz', '//', '/', '/abc', '//i']) {
    const r = parseWords(`fine\n${bad}`);
    assert.deepStrictEqual(r.badLines, [2], bad); assert.strictEqual(r.matchers.length, 1, bad);
  }
});
test('a regular expression that matches the empty string is a bad line', () => {
  for (const bad of ['/a*/', '/x?/', '/(?:)/']) {
    const r = parseWords(bad);
    assert.deepStrictEqual(r.badLines, [1], bad); assert.strictEqual(r.matchers.length, 0, bad);
  }
});
test('a valid /zq/i still works', () => assert.deepStrictEqual(wordLines(parseWords('/zq/i').matchers, 'a\nZQ'), [2]));
test('an anchored pattern finds its line in CRLF text', () =>
  assert.deepStrictEqual(wordLines(parseWords('/^zebracorp$/').matchers, 'a\r\nzebracorp\r\nb'), [2]));

test('a word whose edges are Latin letters matches whole, in any case', () => {
  const { matchers } = parseWords('Éclair');
  for (const text of ['an Éclair here', '(Éclair)', 'an éclair here']) assert.ok(hasWord(matchers, text), text);
  assert.ok(!hasWord(matchers, 'Éclairs'));
});
test('a word in another script matches inside a longer word', () => {
  const { matchers } = parseWords('얼룩말');
  for (const text of ['얼룩말은', ' 얼룩말 ']) assert.ok(hasWord(matchers, text), text);
});
test('an edge that is punctuation or a symbol matches inside longer text', () => {
  const found = { 'Acme Inc.': ['at Acme Inc. today', 'Acme Inc.,'], 'C++': ['in C++ code', 'C++11'],
    '.net': ['a .net app', 'asp.net'], '@zebra': ['ping @zebra now', 'foo@zebra'] };
  for (const [word, texts] of Object.entries(found)) {
    const { matchers, badLines } = parseWords(word);
    assert.deepStrictEqual(badLines, [], word);
    for (const text of texts) assert.ok(hasWord(matchers, text), `${word} in ${text}`);
  }
  assert.ok(!hasWord(parseWords('C++').matchers, 'AC++'), 'its letter edge is still whole');
});
test('an ASCII word still matches only as a whole word', () => {
  const { matchers } = parseWords('zebracorp');
  for (const text of ['zebracorpworks', 'myzebracorp']) assert.ok(!hasWord(matchers, text), text);
});
test('a word and a text match in either Unicode form', () => {
  const nfc = 'Caf\u00e9'; const nfd = 'Cafe\u0301';
  assert.ok(hasWord(parseWords(nfc).matchers, `un ${nfd} noir`));
  assert.ok(hasWord(parseWords(nfd).matchers, `un ${nfc} noir`));
  assert.deepStrictEqual(wordLines(parseWords(nfc).matchers, `tea\nun ${nfd} noir`), [2]);
  assert.ok(!hasWord(parseWords('Cafe').matchers, `un ${nfd} noir`), 'a mark after the edge is part of the word');
});
test('a PRIVATE_WORDS text with CRLF line ends has no bad line, and each of its words matches', () => {
  const { matchers, badLines } = parseWords('zebracorp\r\n/^tusk$/\r\nAcme Inc.\r\n');
  assert.deepStrictEqual(badLines, []);
  const texts = ['a zebracorp plan', 'tusk', 'at Acme Inc. today'];
  assert.deepStrictEqual(matchers.map((m, i) => hasWord([m], texts[i])), [true, true, true]);
});
test('an anchored pattern finds a line that ends in CR', () => {
  const { matchers } = parseWords('/^zebracorp$/');
  assert.ok(hasWord(matchers, 'zebracorp\r'));
  assert.deepStrictEqual(wordLines(matchers, 'a\nzebracorp\r'), [2]);
});
test("a plain word's regular expression characters are literal", () => {
  const dot = parseWords('a.b').matchers;
  assert.ok(hasWord(dot, 'a.b')); assert.ok(!hasWord(dot, 'axb'));
  for (const word of ['(x)', '[y]']) {
    const { matchers, badLines } = parseWords(word);
    assert.deepStrictEqual(badLines, [], word); assert.ok(hasWord(matchers, word), word);
  }
});
test("a word's edge touches a letter of another script: Hangul, kana, Han or Thai still matches", () => {
  const { matchers } = parseWords('Zebracorp');
  for (const text of ['Zebracorp는', 'Zebracorp에서 배포', 'Zebracorpの計画',
    '对Zebracorp公司', 'ของZebracorp']) assert.ok(hasWord(matchers, text), text);
});
test('a word still does not match beside a Latin, Greek or Cyrillic letter, a digit or _', () => {
  const { matchers } = parseWords('Zebracorp');
  for (const text of ['Zebracorpworks', 'myZebracorp', 'Zebracorp_x', 'éZebracorp', 'Zebracorpα',
    'жZebracorp', 'Zebracorp7']) assert.ok(!hasWord(matchers, text), text);
});
