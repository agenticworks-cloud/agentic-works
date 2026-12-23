'use strict';
// The tree an email's HTML is given to the page as (src/htmlTree.js, note 320, *As it's written*): parsed by parse5 as
// the HTML standard parses it, scripts off, as in a document the page would have parsed; the tags the page keeps as they
// are, any other as a stand-in, its words, and its style blocks' text. An email whose tree would be past a limit has
// none, and shows as text.
const test = require('node:test'); const assert = require('node:assert');
const { treeOf, loadParser, LIMITS, KEEP, LEFT_OUT, GONE, MAX_DEPTH } = require('../src/htmlTree');
test.before(() => loadParser());   // parse5, which treeOf needs, as the worker imports it

/** The deepest an element of `kids` is, counting from 1. */
function depthOf(kids) {
  let most = 0;
  const stack = kids.map((k) => [k, 1]);
  while (stack.length) {
    const [k, d] = stack.pop();
    if (typeof k === 'string') continue;
    most = Math.max(most, d);
    for (const c of k[2]) stack.push([c, d + 1]);
  }
  return most;
}

/** Every word of `kids`, in order. */
const wordsOf = (kids) => kids.map((k) => (typeof k === 'string' ? k : wordsOf(k[2]))).join('');

test("the tags the page keeps go as they are, with their attributes; the words go, merged; comments don't", () => {
  const { tree, over, key } = treeOf('<!-- a --><table width="600" class="x"><tr><td bgcolor="#fff">Hi<!-- b --> there</td></tr></table>');
  assert.strictEqual(over, null);
  assert.deepStrictEqual(tree.kids, [['table', ['width', '600', 'class', 'x'], [['tbody', [], [['tr', [], [['td', ['bgcolor', '#fff'], ['Hi there']]]]]]]]]);
  assert.strictEqual(typeof key, 'string');
});

test("a tree says what it comes to as JSON (size), as a post to the page sends it: a control character is six", () => {
  // twenty emails of titles of control characters came to more than a post can be (the seventh review)
  for (const html of ['<p>Hi</p>', `<p title="${'\u0001'.repeat(4000)}">x</p>`]) {
    const { tree, size } = treeOf(html);
    assert.strictEqual(size, JSON.stringify(tree).length);
  }
  assert.ok(treeOf(`<p title="${'\u0001'.repeat(4000)}">x</p>`).size > 24000);
  assert.strictEqual(treeOf('<p>1</p><p>2</p>', { ...LIMITS, elements: 1 }).size, undefined, 'none with no tree');
});

test("a tree says how many arrays and strings it holds, which the tab's copy of a post takes longest over", () => {
  // the tab copies a post in time that grows with these more than with its characters: thirty reports of 12,000 rows
  // held it 2.1 s (the re-review of the seventh review)
  const count = (tree) => {
    const n = { arrays: 0, strings: 0 };
    JSON.stringify(tree, (k, v) => { if (Array.isArray(v)) n.arrays++; else if (typeof v === 'string') n.strings++; return v; });
    return n;
  };
  // html, body, styles and kids; then the p's three, and the b's: 'p', 'class', 'a', 'Hi ', 'b', 'Ben'
  const { arrays, strings } = treeOf('<p class="a">Hi <b>Ben</b></p>');
  assert.deepStrictEqual({ arrays, strings }, { arrays: 10, strings: 6 });
  for (const html of ['<p>Hi</p>', '<style>p{}</style><table><tr><td bgcolor="#fff">1<br>2</td></tr></table><o:p>x</o:p>', '<html lang="en"><body class="b">x']) {
    const t = treeOf(html);
    assert.deepStrictEqual({ arrays: t.arrays, strings: t.strings }, count(t.tree), html);
  }
  assert.strictEqual(treeOf('<p>1</p><p>2</p>', { ...LIMITS, elements: 1 }).arrays, undefined, 'none with no tree');
});

test('any other tag stands in for itself, with its attributes: left out with its words kept, or gone with all it holds', () => {
  const { tree } = treeOf('<form class="f"><label>Name <input name="n"></label></form><video src="v.mp4"><p>no</p></video><o:p>x</o:p>');
  assert.deepStrictEqual(tree.kids, [
    [LEFT_OUT + 'form', ['class', 'f'], [[LEFT_OUT + 'label', [], ['Name ', [GONE + 'input', ['name', 'n'], []]]]]],
    [GONE + 'video', ['src', 'v.mp4'], []],
    [LEFT_OUT + 'o:p', [], ['x']],
  ]);
  // an SVG or MathML part is gone whole, an HTML picture in it too; a template's content isn't there to go
  assert.deepStrictEqual(treeOf('<svg><foreignObject><img src="cid:a@x"></foreignObject></svg><math><mi><img src="cid:b@x"></mi></math><template><p>t</p></template>').tree.kids,
    [[GONE + 'svg', [], []], [GONE + 'math', [], []], [GONE + 'template', [], []]]);
  // an <image> is an img, as the standard reads it
  assert.deepStrictEqual(treeOf('<image src="cid:c@x">').tree.kids, [['img', ['src', 'cid:c@x'], []]]);
  // a tag's name longer than any HTML's own isn't kept: the stand-in is there, with its attributes
  const long = 'x'.repeat(65);
  assert.deepStrictEqual(treeOf(`<${long} id="a">w</${long}><${long.slice(1)}>v`).tree.kids, [[LEFT_OUT, ['id', 'a'], ['w']], [LEFT_OUT + long.slice(1), [], ['v']]]);
});

test("the style blocks' text, in order, wherever they are, but in a template; the html and body elements' attributes", () => {
  const { tree } = treeOf('<html lang="en"><style>a{}</style><body bgcolor="#eee" class="b"><p>x</p><style>b{}</style>'
    + '<svg><style>c{}</style></svg><template><style>t{}</style></template></body></html>');
  assert.deepStrictEqual(tree.styles, ['a{}', 'b{}', 'c{}']);
  assert.deepStrictEqual(tree.html, ['lang', 'en']);
  assert.deepStrictEqual(tree.body, ['bgcolor', '#eee', 'class', 'b']);
  assert.deepStrictEqual(tree.kids, [['p', [], ['x']], [GONE + 'style', [], []], [GONE + 'svg', [], []], [GONE + 'template', [], []]]);
});

test("a style block that doesn't apply on a screen isn't given: of a type other than CSS, for another device, or asking for a feature (a width), as the page applies no @media rule", () => {
  // a block for print, or for a narrow box, hid words Chromium shows (the seventh review)
  const styles = (attrs) => treeOf(`<style ${attrs}>p{}</style><p>x</p>`).tree.styles;
  for (const on of ['', 'type=""', 'type="text/css"', 'type="TEXT/CSS"', 'media=""', 'media="all"', 'media="screen"', 'media=" Screen "',
    'media="only screen"', 'media="print, screen"', 'media="not print"', 'type="text/css" media="all"']) {
    assert.deepStrictEqual(styles(on), ['p{}'], on);
  }
  for (const off of ['type="text/x-template"', 'type="text/css; charset=utf-8"', 'type=" text/css"', 'type="text/cſs"', 'media="print"',
    'media="(max-width:100px)"', 'media="screen and (max-width: 600px)"', 'media="not screen"', 'media="not all"', 'media="speech"',
    'media="screen "', 'media="only print"']) {   // "screen" there ends in a no-break space: not one of CSS's
    assert.deepStrictEqual(styles(off), [], off);
  }
  // an SVG's style block is of CSS only as written
  assert.deepStrictEqual(treeOf('<svg><style type="TEXT/CSS">a{}</style><style type="text/css">b{}</style></svg>').tree.styles, ['b{}']);
});

test("a MathML part's style block isn't given, as Chromium applies none: an HTML one in it is", () => {
  // one hid a paragraph Chromium shows (the re-review of the seventh review)
  assert.deepStrictEqual(treeOf('<math><style>.note { display: none }</style></math><p class="note">Hi Ben</p>').tree.styles, []);
  assert.deepStrictEqual(treeOf('<math><style type="text/css">a{}</style></math>').tree.styles, []);
  // in an <mi> the parser makes HTML's elements again
  assert.deepStrictEqual(treeOf('<math><mi><style>b{}</style></mi></math>').tree.styles, ['b{}']);
});

test("an element of 140,000 children (comments, a megabyte) is gone through: no list of them is spread into a call", () => {
  // a call's arguments are on the stack, which 140,000 pass on the host's thread (the seventh review)
  const { tree, over } = treeOf('<p>' + '<!---->'.repeat(140000) + 'x</p><style>p{}</style>');
  assert.strictEqual(over, null);
  assert.deepStrictEqual([tree.kids[0], tree.styles], [['p', [], ['x']], ['p{}']]);
  // and in an element of an SVG's style block, which may hold elements
  assert.deepStrictEqual(treeOf('<svg><style><g>' + '<!---->'.repeat(140000) + 'q{}</g></style></svg>').tree.styles, ['q{}']);
});

test("an email with no doctype, or an old one, is in quirks mode, as the parser reads it: the tree says so", () => {
  // there Chromium matches a rule's classes and ids in any case (media/emailHtml.js)
  const mode = (html) => treeOf(html).tree.quirks;
  assert.strictEqual(mode('<p class="A">x</p>'), true);
  assert.strictEqual(mode('<html xmlns:o="urn:schemas-microsoft-com:office:office"><body><p class="MsoNormal">x</p>'), true, "Outlook's");
  assert.strictEqual(mode('<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01 Transitional//EN"><p>x</p>'), true);
  assert.strictEqual(mode('<!doctype html><p>x</p>'), false);
  assert.strictEqual(mode('<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><p>x</p>'),
    false, 'limited quirks: its rules match as in a document with a doctype');
});

test('scripts are off, as in a document the page parses: what a <noscript> holds is read as tags', () => {
  // with scripts on, parse5 would read it as words, and the style block in it would be none
  assert.deepStrictEqual(treeOf('<head><noscript><style>p{color:red}</style></noscript></head><p>x</p>').tree.styles, ['p{color:red}']);
});

test('past MAX_DEPTH an element is left out, and its words kept', () => {
  const { tree, over } = treeOf('<div>'.repeat(MAX_DEPTH + 100) + 'deep' + '<b>er</b>');
  assert.strictEqual(over, null);
  assert.strictEqual(depthOf(tree.kids), MAX_DEPTH);
  assert.strictEqual(wordsOf(tree.kids), 'deeper');
});

test('an email whose tree would be past a limit has none, and the limit is said', () => {
  const small = { ...LIMITS, made: 50, elements: 5, attributes: 3, chars: 40 };
  assert.deepStrictEqual(treeOf('<p>1</p><p>2</p><p>3</p><p>4</p><p>5</p>', small).over, null);
  assert.deepStrictEqual(treeOf('<p>1</p><p>2</p><p>3</p><p>4</p><p>5</p><p>6</p>', small), { tree: null, over: 'elements' });
  // the elements the parser makes, those it rebuilds in each paragraph too, and the stand-ins
  assert.strictEqual(treeOf('<p><b><i><u>x' + '<p>x'.repeat(20), { ...LIMITS, made: 50 }).over, 'made');
  assert.strictEqual(treeOf('<p><b><i><u>x' + '<p>x'.repeat(5), { ...LIMITS, made: 50 }).over, null);
  assert.strictEqual(treeOf('<select><option>1</option><option>2</option></select><video></video><o:p></o:p>', { ...LIMITS, elements: 2 }).over, 'elements');
  assert.strictEqual(treeOf('<p a b c d>x</p>', small).over, 'attributes');
  assert.strictEqual(treeOf('<p title="' + 'x'.repeat(41) + '">x</p>', small).over, 'chars');
  assert.strictEqual(treeOf('<p>' + 'x'.repeat(41) + '</p>', small).over, 'chars');
  assert.strictEqual(treeOf('<style>' + 'x'.repeat(41) + '</style>', small).over, 'chars');
  assert.strictEqual(treeOf('<body ' + 'a'.repeat(41) + '>x', small).over, 'chars');
  assert.strictEqual(treeOf('<' + 'o'.repeat(41) + '>', small).over, 'chars', "a stand-in's name");
  assert.strictEqual(treeOf('<' + 'o'.repeat(19) + '>x', { ...small, chars: 20 }).over, null);
  assert.strictEqual(treeOf('<' + 'o'.repeat(20) + '>x', { ...small, chars: 20 }).over, 'chars');
  assert.deepStrictEqual(Object.keys(LIMITS), ['made', 'elements', 'attributes', 'chars']);
});

test("a tree that can't be made says so; HTML that isn't a string has none", () => {
  assert.deepStrictEqual(treeOf('<p>x</p>', null), { tree: null, over: 'failed' });
  assert.deepStrictEqual(treeOf(42), { tree: null, over: 'failed' });
});

test('the key names the HTML: the same HTML, the same key; other HTML, another', () => {
  assert.strictEqual(treeOf('<p>Hi</p>').key, treeOf('<p>Hi</p>').key);
  assert.notStrictEqual(treeOf('<p>Hi</p>').key, treeOf('<p>Hi!</p>').key);
});

test('the tags the page keeps are those its rebuilding keeps', () => {
  assert.ok(KEEP.has('table') && KEEP.has('a') && KEEP.has('img') && KEEP.has('bdi') && !KEEP.has('form') && !KEEP.has('video'));
});
