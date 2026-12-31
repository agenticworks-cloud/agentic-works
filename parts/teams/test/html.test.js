'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { htmlToText, textToHtml, sameText, textWithoutQuote } = require('../src/html');

test('teams html to text', () => {
  assert.strictEqual(htmlToText('<p>Hi <at id="0">Sean Ahn</at>,</p><p>a &amp; b<br>c</p>'), 'Hi @Sean Ahn,\na & b\nc');
  assert.strictEqual(htmlToText('<ul><li>one</li><li>two</li></ul>'), '- one\n- two');
  assert.strictEqual(htmlToText('x<img src="u" alt="chart">'), 'x[image: chart]');
  assert.strictEqual(htmlToText('x<img src="u">'), 'x[image]');
  assert.strictEqual(htmlToText('&#128512; &#x41;&nbsp;'), '😀 A');
  assert.strictEqual(htmlToText('<script>alert(1)</script>ok'), 'alert(1)ok');
  assert.strictEqual(htmlToText('<p>a</p><p></p><p></p><p>b</p>'), 'a\n\nb');
  assert.strictEqual(htmlToText(''), '');
  assert.strictEqual(htmlToText(null), '');
});

test('text to html escapes and keeps lines', () => {
  assert.strictEqual(textToHtml('a < b & "c"\nd'), 'a &lt; b &amp; &quot;c&quot;<br>d');
  assert.strictEqual(textToHtml("it's"), 'it&#39;s');
});

test('sameText ignores whitespace shape', () => {
  assert.ok(sameText('a  b\nc', ' a b c '));
  assert.ok(!sameText('a b', 'a c'));
});

test('emoji keep their character', () => {
  assert.strictEqual(htmlToText('ok <emoji id="smile" alt="🙂" title="Smile"></emoji>'), 'ok 🙂');
  assert.strictEqual(htmlToText('<emoji id="x" alt="👍" title="Like"></emoji>'), '👍');
  assert.strictEqual(htmlToText('a<img alt="🙂" itemtype="http://schema.skype.com/Emoji" src="u">'), 'a🙂');
});

// ---- @mentions in sent messages
const { withMentions } = require('../src/html');
test('picked names become Teams mentions, in order', () => {
  const r = withMentions('hi @Jordan Lee and @Priya Shah!', [{ name: 'Priya Shah', userId: 'p' }, { name: 'Jordan Lee', userId: 'j' }]);
  assert.strictEqual(r.html, 'hi <at id="0">Jordan Lee</at> and <at id="1">Priya Shah</at>!');
  assert.deepStrictEqual(r.mentions, [
    { id: 0, mentionText: 'Jordan Lee', mentioned: { user: { id: 'j', displayName: 'Jordan Lee', userIdentityType: 'aadUser' } } },
    { id: 1, mentionText: 'Priya Shah', mentioned: { user: { id: 'p', displayName: 'Priya Shah', userIdentityType: 'aadUser' } } },
  ]);
  assert.strictEqual(htmlToText(r.html), 'hi @Jordan Lee and @Priya Shah!', 'the double-post check still matches the typed text');
});
test('a picked name no longer in the text is not mentioned; names are escaped', () => {
  const r = withMentions('a & b, @O\'Neil <x>', [{ name: "O'Neil <x>", userId: 'o' }, { name: 'Gone Person', userId: 'g' }]);
  assert.strictEqual(r.html, 'a &amp; b, <at id="0">O&#39;Neil &lt;x&gt;</at>');
  assert.strictEqual(r.mentions.length, 1);
  assert.deepStrictEqual(withMentions('plain\ntext', []), { html: 'plain<br>text', mentions: [] });
});

test('a body\'s text without its quote: Teams\' form and the older blockquote', () => {
  assert.strictEqual(textWithoutQuote('<attachment id="171"></attachment><p>my answer</p>'), 'my answer');
  assert.strictEqual(textWithoutQuote('<blockquote itemtype="http://schema.skype.com/Reply" itemid="171"><strong>Ben</strong><p>the question</p></blockquote><p>my answer</p>'), 'my answer');
  const plain = '<blockquote><p>a plain quote</p></blockquote>mine';
  assert.strictEqual(textWithoutQuote(plain), htmlToText(plain), 'other blockquotes stay text');
});

// ---- tables (note 310, "Message bodies")
test('a table: a line a row, its cells between bars', () => {
  // as Teams keeps one: a line break between any two tags
  const table = "<table>\n<tbody>\n<tr>\n<th></th>\n<th>Oak</th>\n<th>Fir &amp; elm</th>\n</tr>\n<tr>\n<td><b>Height</b></td>\n<td>12 m</td>\n<td><p>20 m</p>\n<p>or more</p></td>\n</tr>\n</tbody>\n</table>";
  assert.strictEqual(htmlToText(`<p>Two trees:</p>\n${table}\n<p>Which one?</p>`), "Two trees:\n\n| | Oak | Fir & elm |\n| Height | 12 m | 20 m or more |\n\nWhich one?");
  assert.strictEqual(htmlToText("before<table><tr><td>a</td><td>b</td></tr></table>after"), "before\n| a | b |\nafter");
});
test('what a cell holds stays in its cell', () => {
  const cell = (html) => htmlToText(`<table><tr><td>${html}</td><td>z</td></tr></table>`);
  assert.strictEqual(cell("a<br>b<br><ul><li>c</li><li>d</li></ul>"), "| a b - c - d | z |");
  assert.strictEqual(cell("x | y"), "| x \\| y | z |", "a bar of its own");
  assert.strictEqual(cell("a &lt;td&gt; b"), "| a <td> b | z |");
  assert.strictEqual(cell("&nbsp;"), "| | z |", "an empty cell keeps its place");
  assert.strictEqual(cell("<at id=\"0\">Mia Torres</at>"), "| @Mia Torres | z |");
  assert.strictEqual(cell("<table><tr><td>in</td><td>side</td></tr></table>"), "| \\| in \\| side \\| | z |", "a table in a cell");
});
test('a table with nothing in it, words outside its cells, or no end', () => {
  assert.strictEqual(htmlToText("a<table><tr><td></td><td>&nbsp;</td></tr></table>b"), "a\nb");
  assert.strictEqual(htmlToText("<table><caption>Trees</caption><tr><td>oak</td></tr></table>"), "Trees\n| oak |");
  assert.strictEqual(htmlToText("<table><tr><td>oak</td></tr>"), "| oak |");
  assert.strictEqual(htmlToText("<TABLE class=\"t\"><TR><TD colspan=\"2\">oak</TD></TR></TABLE>"), "| oak |");
});
