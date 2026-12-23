'use strict';
// What laying an email's box out may cost the thread tab (media/emailHtml.js, its limits), run in jsdom: an email the
// page would take too long to lay out as written shows as text, and render says why (note 117, *As it's written*).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const path = require('node:path');
const { JSDOM } = require('jsdom');

const { treeOf, loadParser } = require('../src/htmlTree');
test.before(() => loadParser());   // parse5, which treeOf needs, as the worker imports it

const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'media', 'emailHtml.js'), 'utf8');

/** The email's HTML as the page shows it: the box it builds from the host's tree of it, put on a page. */
function show(html) {
  const w = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' }).window;
  w.eval(SCRIPT);
  const r = w.pigeonEmailHtml.render(treeOf(html).tree, { onLink: () => {} });
  w.document.body.append(r.root);
  return r;
}

test("an email with inline-blocks nested more than 32 deep shows as text: nested 320 deep, they crashed Chromium's renderer", () => {
  // as an inline-table, an inline-flex and an inline-grid are each laid out as one; and a block between two counts for
  // nothing: 350 inline-blocks, each in a <div>, crashed it too (note 117)
  const ib = '<span style="display:inline-block">';
  assert.strictEqual(show(ib.repeat(32) + 'x').over, null);
  assert.strictEqual(show(ib.repeat(33) + 'x').over, 'inline-blocks');
  assert.strictEqual(show(`<div>${ib}`.repeat(33) + 'x').over, 'inline-blocks');
  assert.strictEqual(show('<span style="display:inline flow-root">'.repeat(33) + 'x').over, 'inline-blocks',
    'an inline flow-root is one, as Chrome 150 reads it (Chromium 124, in VS Code 1.94, reads it as itself: left out)');
  assert.strictEqual(show('<style>.g { display: inline-grid } .t { display: inline-table } .f { display: inline-flex }</style>'
    + '<span class="g"><span class="t"><span class="f">'.repeat(11) + 'x').over, 'inline-blocks');
  assert.strictEqual(show(`${ib}x</span>`.repeat(1000)).over, null, 'side by side, each is on its own');
});

test("an email with more than 64 inline elements nested in one block shows as text: Chromium lays out each line once more for each", () => {
  // 500 nested <span> around a million line breaks in a <pre> took it 1.7 s more than the lines alone (note 117)
  assert.strictEqual(show('<span>'.repeat(64) + 'x').over, null);
  assert.strictEqual(show('<span>'.repeat(64) + 'x<br>'.repeat(3)).over, null, 'a line break is as deep as the words beside it');
  assert.strictEqual(show('<span>'.repeat(65) + 'x').over, 'inline');
  assert.strictEqual(show('<b><i>'.repeat(32) + '<a href="https://a.example/">x</a>').over, 'inline', 'a link is one');
  // a block has lines of its own, which those around it aren't on, and so does an inline-block; one laid out as what it
  // holds (display: contents) has none
  assert.strictEqual(show(('<span>'.repeat(40) + '<div>').repeat(3) + 'x').over, null);
  assert.strictEqual(show(('<span>'.repeat(40) + '<span style="display:inline-block">').repeat(3) + 'x').over, null);
  assert.strictEqual(show(('<span>'.repeat(40) + '<span style="display:contents">').repeat(2) + 'x').over, 'inline');
});

test("an email whose boxes on its lines hold more than a million words and elements in all shows as text: Chromium lays out each line once more for each box around it", () => {
  // a background, a border, padding, a margin, a raised line, a <mark>, a <sub> or <sup>, and an element set apart for
  // its direction (a dir, a <bdi>, a <bdo>, a block laid out inline): each line in 500 of them took it 0.3 to 1 µs
  // more for each. One that draws a line under or through its words (a link, a <u>, a <del>, a style's) is drawn
  // once more on each line too: 60 <u> around 200,000 lines took it 1.6 s to draw, and 60 <span> 0.06 s (note 117)
  const words = 'x '.repeat(50000) + 'x';   // 100,001 characters, in words of a letter
  const nest = (open, n) => open.repeat(n) + words;
  // each limit is a share of what the email may cost, its load, and its words take some of it too: here 0.21
  assert.strictEqual(show(nest('<span style="background-color:#eee">', 7)).over, null);
  assert.strictEqual(show(nest('<span style="background-color:#eee">', 8)).over, 'boxes');
  assert.strictEqual(show(nest('<span style="background-color:#eee">', 10)).over, 'boxes');
  for (const open of ['<span style="padding-left:1px">', '<span style="margin:0 1px">', '<span style="border-bottom:1px solid">',
    '<span style="vertical-align:top">', '<mark>', '<sub>', '<sup>', '<span dir="ltr">', '<bdi>', '<bdo dir="ltr">', '<div style="display:inline">',
    '<u>', '<ins>', '<del>', '<s>', '<strike>', '<abbr>', '<span style="text-decoration:underline">', '<span style="text-decoration:line-through">']) {
    assert.strictEqual(show(nest(open, 10)).over, 'boxes', open);
  }
  assert.strictEqual(show(nest('<u>', 7)).over, null);
  assert.strictEqual(show('<u>'.repeat(9) + '<a href="https://a.example/">' + words + '</a>').over, 'boxes', 'a link is one');
  assert.strictEqual(show(nest('<span style="padding:0; margin:0; border:0 none; background-color:transparent; vertical-align:baseline; '
    + 'color:red; font-size:20px; text-decoration:none; line-height:2">', 10)).over, null, 'none of these makes a box');
  assert.strictEqual(show(nest('<u style="text-decoration:none">', 10)).over, null, 'one its style draws no line for');
  assert.strictEqual(show(nest('<span style="background-color:#eee"><div>', 10)).over, null, "a block's lines aren't the box's");
});

test("an email whose rounded or see-through boxes on its lines hold more than 20,000 words and elements shows as text: Chromium draws such a box as one band through all its lines, for each", () => {
  // ten rounded <span> around 50,000 lines took it 5.9 s to draw; ten see-through ones 0.4 s, as long again as they
  // took to lay out (note 117)
  const words = (n) => 'x '.repeat(n / 2);   // n characters, in words of a letter
  assert.strictEqual(show(`<span style="border-radius:4px; background-color:#eee">${words(18000)}</span>`).over, null, 'with its words, 0.94');
  assert.strictEqual(show(`<span style="border-radius:4px; background-color:#eee">${words(20002)}</span>`).over, 'painted');
  assert.strictEqual(show(`<span style="opacity:0.5">${words(20002)}</span>`).over, 'painted');
  assert.strictEqual(show(`<span style="border-radius:0; opacity:1; background-color:#eee">${words(20002)}</span>`).over, null);
  assert.strictEqual(show(`<div style="border-radius:4px; background-color:#eee; opacity:0.5">${words(20002)}</div>`).over, null,
    "a block's are drawn once");
});

test("an email with right-to-left words or directions whose blocks' line breaks would cost more than one block of 10,000 shows as text: Chromium's time for such a block grows with the square of its breaks", () => {
  // a block of 50,000 lines of left-to-right words set right to left took it 2.2 s, one of 10,000 lines 0.1 s, and a
  // hundred blocks of 5,000 lines 2.8 s; with one direction only, its time grows with its lines (note 117)
  const lines = (n, word) => `${word}<br>`.repeat(n);
  assert.strictEqual(show(`<div dir="rtl">${lines(9000, 'x')}</div>`).over, null, 'with its words, 0.93');
  assert.strictEqual(show(`<div dir="rtl">${lines(10001, 'x')}</div>`).over, 'rtl');
  assert.strictEqual(show(`<div>${lines(10001, 'שלום')}</div>`).over, 'rtl', 'Hebrew words');
  assert.strictEqual(show(`<div style="direction:rtl">${lines(10001, 'x')}</div>`).over, 'rtl');
  assert.strictEqual(show(`<div>${lines(10001, 'x')}</div><p dir="RTL">y</p>`).over, 'rtl', 'anywhere in the email');
  assert.strictEqual(show(`<div>${lines(20000, 'x')}</div>`).over, null, 'left to right alone');
  // each block's breaks are its own, and what they cost adds up: the square of each block's, summed
  assert.strictEqual(show(`<div dir="rtl"><p>${lines(6000, 'x')}</p><p>${lines(6000, 'x')}</p></div>`).over, null);
  assert.strictEqual(show(`<div dir="rtl">${`<p>${lines(6000, 'x')}</p>`.repeat(3)}</div>`).over, 'rtl');
  assert.strictEqual(show(`<div dir="rtl"><span>${lines(5001, 'x')}</span><b>${lines(5000, 'y')}</b></div>`).over, 'rtl',
    "those in its inline elements are its block's");
  // a newline its style keeps (in a <pre>, or pre-wrap) breaks its line, and so does a mark that ends a paragraph,
  // wherever it is; one that is laid out as a space doesn't
  assert.strictEqual(show(`<pre dir="rtl">${'x\n'.repeat(10001)}</pre>`).over, 'rtl');
  assert.strictEqual(show(`<div dir="rtl" style="white-space:pre-wrap">${'x\n'.repeat(10001)}</div>`).over, 'rtl');
  assert.strictEqual(show(`<pre dir="rtl" style="white-space:normal">${'x\n'.repeat(10001)}</pre>`).over, null);
  assert.strictEqual(show(`<div dir="rtl">${'x\n'.repeat(10001)}</div>`).over, null);
  assert.strictEqual(show(`<div dir="rtl">${'x\u{2029}'.repeat(10001)}</div>`).over, 'rtl');
});

test("in such an email, an inline element set apart for its direction counts as a line break does, and each break once more for each such element around it", () => {
  // 50,000 <bdi> side by side in one right-to-left block took it 2.4 s, on 10 lines or on 2,000, and 0.2 s with one
  // direction only; eight <span dir="ltr"> nested around 5,000 lines 0.5 s, and beside them 0.06 s (note 117)
  const p = (inner) => show(`<p dir="rtl">${inner}</p>`).over;
  assert.strictEqual(p('<bdi>x</bdi> '.repeat(9000)), null, 'with its words, 0.96');
  assert.strictEqual(p('<bdi>x</bdi> '.repeat(10001)), 'rtl');
  assert.strictEqual(p('<span dir="ltr">x</span><br>'.repeat(4500)), null, 'one of each on each line');
  assert.strictEqual(p('<span dir="ltr">x</span><br>'.repeat(5001)), 'rtl');
  assert.strictEqual(p('<span dir="ltr">'.repeat(8) + 'x<br>'.repeat(1000)), null, '8, and 1,000 breaks in 8: 9,008');
  assert.strictEqual(p('<span dir="ltr">'.repeat(8) + 'x<br>'.repeat(1111)), 'rtl');
  assert.strictEqual(p('<span dir="ltr"><div>'.repeat(8) + 'x<br>'.repeat(1111)), null, 'a block between starts again');
  assert.strictEqual(show('<p>' + '<bdi>'.repeat(8) + 'שלום' + '<br>'.repeat(1111) + '</p>').over, 'rtl', 'Hebrew words');
  assert.strictEqual(show('<p>' + '<bdi>x</bdi> '.repeat(20000) + '</p>').over, null, 'left to right alone');
});

test("in such an email, each stretch of right-to-left words between left-to-right words or numbers is a run of its block, and so is each mark that sets a direction apart", () => {
  // 25,000 Hebrew words in one block, each after a Latin one, took it 0.73 s, and 12,500 0.2 s; with a number between
  // them 0.58 s; with spaces and stops between them, one run, 0.04 s (note 117)
  const p = (inner) => show(`<p>${inner}</p>`).over;
  assert.strictEqual(p('a א '.repeat(9000)), null, 'with its words, 0.89');
  assert.strictEqual(p('a א '.repeat(10001)), 'rtl');
  assert.strictEqual(p('aא'.repeat(10001)), 'rtl', 'no spaces');
  assert.strictEqual(p('שלום, עולם. '.repeat(20000)), null, 'spaces and stops between them');
  assert.strictEqual(p('שלום 12 '.repeat(10001)), 'rtl', 'a number between them');
  assert.strictEqual(p('مرحبا ١٢ '.repeat(10001)), 'rtl', 'an Arabic one');
  assert.strictEqual(p('a‏ '.repeat(10001)), 'rtl', 'a right-to-left mark');
  assert.strictEqual(p('a⁧b⁩ '.repeat(4500)), null, 'an isolate in the words, its start and end');
  assert.strictEqual(p('a⁧b⁩ '.repeat(5001)), 'rtl');
  assert.strictEqual(show(`<p dir="rtl">${'a b 1 '.repeat(20000)}</p>`).over, null, 'left-to-right words alone');
  assert.strictEqual(show(`<p>${'a א '.repeat(6000)}</p><p>${'a א '.repeat(6000)}</p>`).over, null, "each block's are its own");
  assert.strictEqual(show(`<p>${'a א '.repeat(7100)}</p><p>${'a א '.repeat(7100)}</p>`).over, 'rtl');
});

test("an email whose elements set apart for their direction stand more than 2,500 side by side in one word shows as text: Chromium's time to size a table's cell grows with the square of them", () => {
  // 7,000 <bdi> in one word in a table's cell took it 0.67 s, 14,000 2.6 s, and 1,000 a cell in 49 cells 0.9 s; with a
  // space between each, or a line each, 0.05 s (note 117)
  const div = (inner, style = '') => show(`<div${style}>${inner}</div>`).over;
  assert.strictEqual(div('<bdi>x</bdi>'.repeat(2400)), null, 'with its words, 0.98');
  assert.strictEqual(div('<bdi>x</bdi>'.repeat(2501)), 'isolates');
  for (const [open, close] of [['<span dir="ltr">', '</span>'], ['<bdo dir="ltr">', '</bdo>'], ['<div style="display:inline">', '</div>']]) {
    assert.strictEqual(div(`${open}x${close}`.repeat(2501)), 'isolates', open);
  }
  assert.strictEqual(div('<bdi>x</bdi> '.repeat(20000)), null, 'a space between each');
  assert.strictEqual(div('<bdi>x y</bdi>'.repeat(20000)), null, 'a space in each');
  assert.strictEqual(div('<bdi>x</bdi><br>'.repeat(10000)), null, 'a line each');
  assert.strictEqual(div('<bdi>x</bdi>&nbsp;'.repeat(2501)), 'isolates', 'a space no line breaks at is none');
  assert.strictEqual(div('<bdi>x</bdi> '.repeat(2501), ' style="white-space:nowrap"'), 'isolates', 'nor is one where lines never break');
  assert.strictEqual(show(`<pre>${'<bdi>x</bdi> '.repeat(2501)}</pre>`).over, 'isolates', "a <pre>'s");
  assert.strictEqual(show(`<table><tr><td nowrap>${'<bdi>x</bdi> '.repeat(2501)}</td></tr></table>`).over, 'isolates', "a cell's nowrap");
  assert.strictEqual(div('<bdi>x</bdi>'.repeat(1650) + '<br>' + '<bdi>x</bdi>'.repeat(1650)), null, 'a line break starts a new word');
  assert.strictEqual(div('<bdi>x</bdi>'.repeat(1800) + '<br>' + '<bdi>x</bdi>'.repeat(1800)), 'isolates', "what each word costs is summed: the square of each's");
  assert.strictEqual(div('<bdi>x</bdi>'.repeat(1800) + '<p>y</p>' + '<bdi>x</bdi>'.repeat(1800)), 'isolates');
  assert.strictEqual(div('<bdi>x</bdi>'.repeat(1650) + '<p>y</p>' + '<bdi>x</bdi>'.repeat(1650)), null, 'a block starts one too');
});

test("an email whose elements that draw a line under or through their words stand more than 10,000 side by side in one word shows as text: Chromium draws each one's line once more for each on its line", () => {
  // 14,000 <u> in one word took it 0.33 s to draw, and 28,000 1.2 s; with a space between each, on lines of their own
  // width, 0.05 s (note 117)
  const p = (inner, style = '') => show(`<p${style}>${inner}</p>`).over;
  assert.strictEqual(p('<u>x</u>'.repeat(8500)), null, 'with its words, 0.92');
  assert.strictEqual(p('<u>x</u>'.repeat(10001)), 'underlines');
  for (const tag of ['ins', 'del', 's', 'strike', 'abbr']) assert.strictEqual(p(`<${tag}>x</${tag}>`.repeat(10001)), 'underlines', tag);
  assert.strictEqual(p('<a href="https://a.example/">x</a>'.repeat(10001)), 'underlines', 'a link');
  assert.strictEqual(p('<span style="text-decoration:underline">x</span>'.repeat(10001)), 'underlines', "a style's");
  assert.strictEqual(p('<a href="https://a.example/" style="text-decoration:none">x</a>'.repeat(10001)), null, 'a link its style draws no line for');
  assert.strictEqual(p('<b>x</b>'.repeat(20000)), null, 'one that draws none');
  assert.strictEqual(p('<u>' + '<b>x</b>'.repeat(20000) + '</u>'), null, 'one around them all is one');
  assert.strictEqual(p('<u>x</u> '.repeat(20000)), null, 'a space between each');
  assert.strictEqual(p('<u>x</u> '.repeat(10001), ' style="white-space:nowrap"'), 'underlines', 'but not where lines never break');
  assert.strictEqual(p('<u>x</u>'.repeat(5800) + '<br>' + '<u>x</u>'.repeat(5800)), null, 'a line break starts a new word');
  assert.strictEqual(p('<u>x</u>'.repeat(7100) + '<br>' + '<u>x</u>'.repeat(7100)), 'underlines', "what each word costs is summed: the square of each's");
});

test("an email with more than 1,000 quotations (<q>) shows as text: Chromium's time for them grows with the square of their number in the whole email", () => {
  // 4,000 took it 0.58 s, in one block or each in its own, with their marks or with none, and 14,000 9.8 s (note 117)
  assert.strictEqual(show('<q>x</q>'.repeat(950)).over, null, 'with its words, 0.92');
  assert.strictEqual(show('<q>x</q>'.repeat(1001)).over, 'quotes');
  assert.strictEqual(show('<p><q>x</q></p>'.repeat(1001)).over, 'quotes', 'each in its own block');
  assert.strictEqual(show('<q>x</q>'.repeat(600) + '<div><q>x</q></div>'.repeat(401)).over, 'quotes', 'anywhere in the email');
});

test("an email whose list items set to a number (<li value>), each times its list's items, pass 4 million shows as text: Chromium numbers the items after each such one again", () => {
  // 7,000 in one list took it 1.5 s, and 1,750 0.11 s; a number on one item of 7,000 0.08 s, and on each tenth 0.23 s;
  // 14 lists of 1,000 0.54 s (note 117)
  const li = (n, value = '5') => (value ? `<li value="${value}">x</li>` : '<li>x</li>').repeat(n);
  assert.strictEqual(show(`<ol>${li(1900)}</ol>`).over, null, 'with its words, 0.93');
  assert.strictEqual(show(`<ol>${li(2001)}</ol>`).over, 'numbers');
  assert.strictEqual(show(`<ol>${li(1000)}${li(2600, '')}</ol>`).over, null, '1,000 of 3,600');
  assert.strictEqual(show(`<ol>${li(1000)}${li(3001, '')}</ol>`).over, 'numbers');
  assert.strictEqual(show(`<ol>${li(1000)}${'<div style="display:list-item">x</div>'.repeat(3001)}</ol>`).over, 'numbers', 'an item by its display');
  assert.strictEqual(show(`<ul>${li(2001)}</ul>`).over, 'numbers', 'a list of bullets');
  assert.strictEqual(show(li(2001)).over, 'numbers', 'items in no list');
  assert.strictEqual(show(`<ol>${li(1300)}</ol>`.repeat(2)).over, null, "each list's are its own");
  assert.strictEqual(show(`<ol>${li(1400)}</ol>`.repeat(3)).over, 'numbers', 'and what each list costs is summed');
  assert.strictEqual(show(`<ol>${li(2001, 'five')}</ol>`).over, null, 'a number the page leaves out');
  assert.strictEqual(show(`<ol start="5" type="a" reversed>${li(5000, '')}</ol>`).over, null, "a list's own start");
});

test("an email whose small capitals have more than 5,000 stretches of lowercase letters in one block shows as text: Chromium's time to lay out such a block grows with the square of them", () => {
  // a block of 16,000 words in small capitals took it 0.76 s, and 32,000 8.9 s, on lines of their own or not; a hundred
  // blocks of 160 0.03 s, and one word of 8,000 letters 0.003 s (note 117)
  const caps = (inner, style = 'font-variant:small-caps') => show(`<p style="${style}">${inner}</p>`).over;
  assert.strictEqual(caps('word '.repeat(4800)), null, 'with its words, 0.98');
  assert.strictEqual(caps('word '.repeat(5001)), 'small-caps');
  assert.strictEqual(caps('word<br>'.repeat(5001)), 'small-caps', 'each on a line of its own');
  assert.strictEqual(caps('aB'.repeat(5001)), 'small-caps', 'in one word');
  assert.strictEqual(caps('WORD '.repeat(20000)), null, 'in capitals already');
  assert.strictEqual(caps('x'.repeat(50000)), null, 'one stretch');
  assert.strictEqual(caps('word '.repeat(20000), 'font-variant:normal'), null);
  assert.strictEqual(caps(`<span style="font-variant:normal">${'word '.repeat(20000)}</span>`), null, 'set back for some');
  assert.strictEqual(show(`<div style="font-variant:small-caps"><p>${'word '.repeat(5001)}</p></div>`).over, 'small-caps', "a block's come from its parent");
  assert.strictEqual(show(`<div style="font-variant:small-caps">${`<p>${'word '.repeat(3000)}</p>`.repeat(2)}</div>`).over, null, "each block's are its own");
  assert.strictEqual(show(`<div style="font-variant:small-caps">${`<p>${'word '.repeat(3000)}</p>`.repeat(3)}</div>`).over, 'small-caps', 'and what each block costs is summed');
});

// Chromium reads small capitals from font as from font-variant (Chromium 124, VS Code 1.94's, Chromium 140 and Chrome
// 150, as jsdom 25 did); jsdom 29 drops a font that sets them, its size and family too, so here the email shows as
// written. The page has no step of its own for font: it reads what Chromium sets.
test('small capitals set by font count as those set by font-variant',
  { todo: "known gap: jsdom 29 drops a font that sets small capitals, which Chromium reads" }, () => {
    assert.strictEqual(show(`<p style="font:small-caps 12px serif">${'word '.repeat(5001)}</p>`).over, 'small-caps');
  });

test("an email whose words would take Chromium more than 1.2 s to lay out a letter a line, as a box 1 px wide has them, shows as text: its time for a letter grows with how far into a word with no space the letter is", () => {
  // in a box 1 px wide, Myanmar letters took it 105 µs each in words of 1,000, 34 in words of 50, and 13 in words of 10;
  // Latin letters 2 µs in short words, and up to 12 in long ones (note 117)
  const p = (inner) => show(`<p>${inner}</p>`).over;
  assert.strictEqual(p('က'.repeat(9000)), null);
  assert.strictEqual(p('က'.repeat(12000)), 'words');
  assert.strictEqual(p(`${'က'.repeat(10)} `.repeat(1200)), null, 'the same letters in words of ten');
  assert.strictEqual(p(`${'က'.repeat(10)}<br>`.repeat(1200)), null, 'a line break starts a word');
  assert.strictEqual(show(`<p>${'က'.repeat(10)}</p>`.repeat(1200)).over, null, 'and so does a block');
  // a <wbr> the page puts in a word that goes 1,000 letters with no space starts one too
  assert.strictEqual(p('ก'.repeat(30000)), null);
  assert.strictEqual(p('ก'.repeat(45000)), 'words');
  // what each block costs is summed
  assert.strictEqual(show(`<p>${'က'.repeat(6000)}</p>`).over, null);
  assert.strictEqual(show(`<p>${'က'.repeat(6000)}</p>`.repeat(2)).over, 'words');
});

test("what a letter costs is its script's, as the slowest font Chromium may lay it out in takes it: a sign or a stop is its word's, and a mark costs as a Thai letter does", () => {
  // a letter a line, in its words of 1,000: Latin, Greek or Cyrillic letters took Chromium 2 µs (12 where they kern:
  // below), Chinese or Japanese 4, Thai or Khmer letters with their marks 25, Myanmar letters, or those of a script whose
  // letters join, 50 to 105, and Arabic letters 280 in the Nastaliq font an email may name (Hebrew's points 30, as
  // Myanmar's) (note 117)
  const p = (inner) => show(`<p>${inner}</p>`).over;
  assert.strictEqual(p('word '.repeat(54000)), null, '270,000 characters of Latin, in words of four letters');
  assert.strictEqual(p('中'.repeat(270000)), 'words');
  assert.strictEqual(p(`${'က'.repeat(100)} `.repeat(100)), null);
  assert.strictEqual(p(`${'م'.repeat(100)} `.repeat(100)), 'words', 'Arabic letters, as the Nastaliq font lays them out');
  assert.strictEqual(p('א'.repeat(20000)), null, 'Hebrew letters');
  assert.strictEqual(p('אָ'.repeat(10000)), 'words', 'and with their points');
  assert.strictEqual(p(String.fromCharCode(0xe9).repeat(80000)), null, 'é as one character');
  assert.strictEqual(p(('e' + String.fromCharCode(0x301)).repeat(40000)), 'words', 'a letter and a mark on it');
  assert.strictEqual(p('😀'.repeat(21500)), null, 'emoji');
  assert.strictEqual(p('𝑎'.repeat(21500)), 'words', 'letters for mathematics, past the first 65,536 characters, as Thai letters');
  assert.strictEqual(p(`a${'-'.repeat(1999)}`.repeat(2)), null);
  assert.strictEqual(p(`م${'-'.repeat(1999)}`.repeat(2)), 'words', "signs in an Arabic word cost as its letters");
});

test("a letter of Latin, Greek or the like costs more the further into its word it is, up to 14 µs: a pair that kerns (AV, 11) is shaped again at each line", () => {
  // in a box 1 px wide, "AV" in words of 1,000 took Chromium 10 µs a letter, "ΤΑ" 10, and a run of 475,000 "1" (a word
  // of 1,000 at each <wbr> the page puts) 6 s; "ab" 1.7 µs (note 117)
  const p = (inner) => show(`<p>${inner}</p>`);
  // a word of 1,000: 2.5 µs at its start, 0.12 more for each letter before it, 14 at most: 13,455 µs, and the <p>'s 13
  const one = p('1'.repeat(1000)).load;
  assert.ok(Math.abs(one - (13454.7 + 13) / 1.2e6) < 1e-6, String(one));
  assert.strictEqual(p('AV'.repeat(40000)).over, null);
  assert.strictEqual(p('AV'.repeat(45000)).over, 'words', '90,000 letters: 1.2 s');
  assert.strictEqual(p('word '.repeat(80000)).over, null, 'words of four letters: under 3 µs a letter');
});

test("an email with a word the page may put no break in for a long way (a format character between each two of its letters) shows as text sooner: Chromium's time for it grows with the square of its length", () => {
  // in a box 1 px wide, 40,000 characters of "a" and a word joiner by turns took Chromium 0.95 s, and 20,000 0.27 s; of
  // "1" and one 1.5 s and 0.53 s, of Chinese and one 1.2 s and 0.34 s, and of "a" and a zero-width no-break space 1.1 s
  // and 0.3 s (note 117)
  const p = (inner) => show(`<p>${inner}</p>`).over;
  assert.strictEqual(p('a⁠'.repeat(10000)), null, '20,000 characters');
  assert.strictEqual(p('a⁠'.repeat(16000)), 'words', '32,000');
  assert.strictEqual(p(`${'a⁠'.repeat(8000)} `.repeat(2)), null, 'a space between: two words of 16,000');
  assert.strictEqual(p(`${'a⁠'.repeat(8000)}<br>`.repeat(2)), null, 'a line break between');
  assert.strictEqual(p('ab'.repeat(16000)), null, 'where the page puts a <wbr>');
  assert.strictEqual(p('a﻿'.repeat(16000)), 'words', 'a zero-width no-break space');
  assert.strictEqual(p('a⁡'.repeat(16000)), 'words', 'an operator no one sees');
  assert.strictEqual(p('中⁠'.repeat(18000)), 'words', 'Chinese');
});

test("an email's elements count to the 1.2 s too: each took Chromium up to 13 µs to lay out", () => {
  // 59,000 numbered list items, each with a letter, took it 0.76 s in a box 1 px wide or 600 (note 117)
  const myanmar = `<p>${'က'.repeat(8000)}</p>`;   // 0.8
  assert.strictEqual(show(myanmar).over, null);
  assert.strictEqual(show(`<p>${'<b>x</b> '.repeat(20000)}</p>`).over, null, 'its elements 0.22, and its letters 0.09');
  assert.strictEqual(show(`<p>${'x '.repeat(20000)}</p>${myanmar}`).over, null, 'the letters alone');
  assert.strictEqual(show(`<p>${'<b>x</b> '.repeat(20000)}</p>${myanmar}`).over, 'words');
});

test("what each of an email's slow paths costs adds up: each takes its share of what one email may cost, its load, and an email whose load comes to more than 1 shows as text, for the path that takes the most", () => {
  // an email may come near each limit at once, and the times add: in a box 1 px wide, Myanmar letters at their limit
  // took Chromium 0.09 ms each (9,956 in 0.88 s), and 0.13 ms in 64 nested spans with a border, whose share leaves room
  // for 6,067 (0.78 s) (note 117)
  const boxes = (n) => '<span style="background-color:#eee">'.repeat(n) + 'x '.repeat(50000) + 'x';   // a tenth each
  const quotes = (n) => `<p>${'<q>x</q>'.repeat(n)}</p>`;   // what they cost grows with the square of their number
  assert.strictEqual(show(boxes(7)).over, null);
  assert.strictEqual(show(quotes(600)).over, null);
  assert.strictEqual(show(boxes(7) + quotes(600)).over, 'boxes');
  assert.strictEqual(show(boxes(3) + quotes(900)).over, 'quotes');
  // a letter at its word's start 2.62 µs, and a space 2.5, of 1.2 s: a tenth, with the <p>'s 13 µs
  const one = show(`<p>${'x '.repeat(23437)}</p>`);
  assert.ok(Math.abs(one.load - 0.1) < 0.0001, String(one.load));
  // boxes(7): its characters on the lines of seven boxes, 0.7; and the characters themselves, 0.2134
  assert.ok(Math.abs(show(boxes(7)).load - (0.7 + 0.2134)) < 0.001, String(show(boxes(7)).load));
  const myanmar = `<p>${'က'.repeat(7000)}</p>`;
  assert.ok(show(myanmar).load > 0.65 && show(myanmar).load < 0.75, 'its words');
  assert.strictEqual(show(myanmar + boxes(4)).over, 'words');
  assert.strictEqual(show('<p dir="rtl">' + 'x<br>'.repeat(8000) + '</p>' + myanmar).over, 'words', 'with right-to-left lines');
  assert.strictEqual(show('<p>' + '<bdi>x</bdi>'.repeat(1500) + '</p>' + myanmar).over, 'words', 'with isolates');
});
