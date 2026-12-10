'use strict';
// segments(): Graph's text form read into text and links. Pure.
const test = require('node:test'); const assert = require('node:assert');
const { segments } = require('../src/text');

const URL1 = 'https://filter.example.com/?url=https%3A%2F%2Fdash.example.com';

test('segments: a link shows by its text', () => {
  assert.deepStrictEqual(segments(`See Dashboard<${URL1}> now`), ['See ', { text: 'Dashboard', url: URL1 }, ' now']);
});

test('segments: a bare <url> keeps the url as its text', () => {
  assert.deepStrictEqual(segments('Open <https://example.com/a?b=1> please'),
    ['Open ', { text: 'https://example.com/a?b=1', url: 'https://example.com/a?b=1' }, ' please']);
  assert.deepStrictEqual(segments('<https://example.com/x>'), [{ text: 'https://example.com/x', url: 'https://example.com/x' }]);
});

test('segments: text with < that is not a link stays text', () => {
  assert.deepStrictEqual(segments('if a < b and c > d'), ['if a < b and c > d']);
  assert.deepStrictEqual(segments('<img src=x onerror=alert(1)>'), ['<img src=x onerror=alert(1)>']);
  assert.deepStrictEqual(segments('<b>bold</b> <not a link>'), ['<b>bold</b> <not a link>']);
});

test('segments: several links, and a link next to punctuation', () => {
  assert.deepStrictEqual(segments('A<https://example.com/1>, B<https://example.com/2>.'), [
    { text: 'A', url: 'https://example.com/1' }, ', ',
    { text: 'B', url: 'https://example.com/2' }, '.',
  ]);
});

test('segments: a url that is not https is still a link segment, for the page to decide', () => {
  assert.deepStrictEqual(segments('Mail<mailto:ana.silva@example.com>'), [{ text: 'Mail', url: 'mailto:ana.silva@example.com' }]);
});

test('segments: a picture alone on its line is left out with its line', () => {
  assert.deepStrictEqual(segments('Hi Ana,\n[https://cdn.example.com/logo.png]\nThanks\n'), ['Hi Ana,\nThanks\n']);
  assert.deepStrictEqual(segments('Hi\r\n  [http://t.example.com/open?u=1]  \r\nBye'), ['Hi\r\nBye']);
  assert.deepStrictEqual(segments('Bye\n[https://t.example.com/o/x.gif]'), ['Bye\n']);
  assert.deepStrictEqual(segments('[cid:image001.png@01DA2B3C.4D5E6F70]\nKim Lee'), ['Kim Lee']);
  assert.deepStrictEqual(segments('[https://cdn.example.com/only.png]'), []);
});

test('segments: a picture that is a link leaves its link, named Picture', () => {
  assert.deepStrictEqual(segments('[https://cdn.example.com/logo.png] <https://www.example.com/>\nHi'),
    [{ text: 'Picture', url: 'https://www.example.com/' }, '\nHi']);
  assert.deepStrictEqual(segments('Follow us[https://cdn.example.com/a.png]<https://a.example.com/>'),
    ['Follow us ', { text: 'Picture', url: 'https://a.example.com/' }]);
  const icons = '[https://cdn.example.com/a.png]<https://a.example.com/>[cid:b.png]<https://b.example.com/>';
  assert.deepStrictEqual(segments(icons), [
    { text: 'Picture', url: 'https://a.example.com/' }, ' ', { text: 'Picture', url: 'https://b.example.com/' },
  ]);
});

test('segments: a picture inside a line is left out with the spaces after it', () => {
  assert.deepStrictEqual(segments('Logo [http://cdn.example.com/l.png] here'), ['Logo here']);
});

test('segments: other text in brackets stays', () => {
  for (const t of ['[FIRING:1] warning', '[Cloud Platform] My Console', '[ftp://files.example.com/a]',
    '[https://example.com/a b]', '[https://example.com/a<b>]', 'see [https://example.com/a',
    '[mailto:ana.silva@example.com]']) {
    assert.deepStrictEqual(segments(t), [t]);
  }
});

test('segments: an empty or missing body is no segments', () => {
  assert.deepStrictEqual(segments(''), []);
  assert.deepStrictEqual(segments(undefined), []);
  assert.deepStrictEqual(segments(null), []);
});

test('segments: a long run with no link is read at once', () => {
  const long = 'x'.repeat(200000) + '<';
  const t = Date.now();
  assert.deepStrictEqual(segments(long), [long]);
  const bracket = '[https://' + 'x'.repeat(200000) + ' <https://' + 'y'.repeat(200000);
  assert.deepStrictEqual(segments(bracket), [bracket]);
  assert.ok(Date.now() - t < 1000);
});
