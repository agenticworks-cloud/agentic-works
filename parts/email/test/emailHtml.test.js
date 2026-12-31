'use strict';
// An email as the thread tab shows it (media/emailHtml.js), run in jsdom: the page is given the tree the host made of
// the email's HTML (src/htmlTree.js) and builds the email's box from it; what an email may show there, and what it may
// never do there (note 320, *As it's written*).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const path = require('node:path');
const { JSDOM } = require('jsdom');

const { treeOf, loadParser, KEEP } = require('../src/htmlTree');
test.before(() => loadParser());   // parse5, which treeOf needs, as the worker imports it

const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'media', 'emailHtml.js'), 'utf8');

/** A page in jsdom. Its clock stands still, so which of an email's styles apply is their budget's choice, however long
 *  jsdom takes to match them: by a running clock the page stops matching after 300 ms, too soon on a busy computer. A
 *  test of the page's times sets a clock of its own. */
function page() {
  const w = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' }).window;
  w.performance.now = () => 0;
  return w;
}

/** The email's HTML as the page is given it, the host's tree of it, built by the page in window w. */
function rendered(w, html, links = []) {
  if (!w.pigeonEmailHtml) w.eval(SCRIPT);
  return w.pigeonEmailHtml.render(treeOf(html).tree, { onLink: (url) => links.push(url) });
}

/** The email's HTML as the page shows it: the root it builds, put on a page, and the links it opened. */
function show(html) {
  const w = page(), links = [];
  const r = rendered(w, html, links);
  w.document.body.append(r.root);
  return Object.assign(r, { w, links, q: (s) => r.root.querySelector(s), all: (s) => [...r.root.querySelectorAll(s)] });
}

/** Whether a node is the page's end to a stretch of words Chromium shapes in one go: an empty span set to its line's top. */
const ENDS_SHAPING = (n) => n.nodeType === 1 && n.tagName === 'SPAN' && !n.firstChild && n.getAttribute('style') === 'vertical-align: top;';

test('an email keeps its layout: tables, cells, their colours and sizes, and its emphasis', () => {
  const r = show('<table width="600" cellpadding="0" cellspacing="0" bgcolor="#ffffff" align="center"><tr>'
    + '<td bgcolor="#464775" style="padding:12px 16px; color:#fff; font-size:20px">Microsoft Teams</td></tr><tr>'
    + '<td valign="top" style="font-family:Segoe UI, sans-serif"><b>Hi, Ben Carter</b><br><span style="color:#616161">Ana Silva sent a message</span></td>'
    + '</tr></table>');
  const table = r.q('table');
  assert.deepStrictEqual(['width', 'cellpadding', 'cellspacing', 'bgcolor', 'align'].map((a) => table.getAttribute(a)), ['600', '0', '0', '#ffffff', 'center']);
  const [head, cell] = r.all('td');
  assert.strictEqual(head.getAttribute('bgcolor'), '#464775');
  assert.deepStrictEqual([head.style.paddingTop, head.style.paddingLeft, head.style.color, head.style.fontSize], ['12px', '16px', 'rgb(255, 255, 255)', '20px']);
  assert.strictEqual(cell.getAttribute('valign'), 'top');
  assert.strictEqual(r.q('b').textContent, 'Hi, Ben Carter');
  assert.ok(r.q('br'));
  assert.strictEqual(r.q('span').style.color, 'rgb(97, 97, 97)');
  assert.strictEqual(r.root.textContent, 'Microsoft TeamsHi, Ben CarterAna Silva sent a message');
  assert.strictEqual(r.any, true);
  assert.strictEqual(r.over, null, 'its layout is within what the page lets an email cost');
});

test('nothing in an email runs, loads or submits: scripts, frames, forms, objects and handlers are gone', () => {
  const r = show('<script>alert(1)</script><iframe src="https://evil.example"></iframe><object data="x"></object><embed src="x">'
    + '<form action="https://evil.example/steal"><input name="p" value="secret"><button>Go</button>Form words</form>'
    + '<div onclick="alert(1)" onmouseover="alert(2)">Click</div><img src="x" onerror="alert(3)"><a href="javascript:alert(4)">JS link</a>'
    + '<svg><script>alert(5)</script></svg><math><mi>m</mi></math><link rel="stylesheet" href="https://evil.example/x.css">'
    + '<meta http-equiv="refresh" content="0;url=https://evil.example"><base href="https://evil.example/"><template><b>t</b></template>'
    + '<noscript>ns</noscript><audio src="https://a.example/a.mp3"></audio><video src="https://a.example/v.mp4"></video>'
    + '<!--[if mso]><table><tr><td>Only Outlook</td></tr></table><![endif]-->Tom &amp; Jerry &lt;b&gt;');
  for (const tag of ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'svg', 'math', 'link', 'meta', 'base', 'template', 'noscript', 'audio', 'video', 'table']) {
    assert.strictEqual(r.q(tag), null, tag);
  }
  for (const e of r.all('*')) for (const a of e.attributes) assert.ok(!/^on/i.test(a.name), `${e.tagName} ${a.name}`);
  assert.strictEqual(r.q('a'), null, 'a javascript: address is no link');
  for (const words of ['Click', 'JS link', 'Form words', 'Tom & Jerry <b>']) assert.ok(r.root.textContent.includes(words), words);
  for (const words of ['alert', 'secret', 'Only Outlook', 'ns']) assert.ok(!r.root.textContent.includes(words), words);
  assert.strictEqual(r.q('b'), null, 'escaped markup stays text');
  for (const i of r.all('img')) assert.strictEqual(i.getAttribute('src'), null);
});

test('the page never parses an email: it builds the box from the tree the host made of it', () => {
  const w = page();
  const parsed = [];
  const no = (what) => function () { parsed.push(what); throw new Error(`${what} parses`); };
  // but an empty string, which parses nothing: a document in quirks mode, for this email of no doctype, as only a parser
  // makes one
  const parse = w.DOMParser.prototype.parseFromString;
  w.DOMParser.prototype.parseFromString = function (s, type) { return s === '' ? parse.call(this, s, type) : no('DOMParser')(); };
  for (const name of ['innerHTML', 'outerHTML']) {
    const at = Object.getOwnPropertyDescriptor(w.Element.prototype, name);
    Object.defineProperty(w.Element.prototype, name, { ...at, set: no(name) });
  }
  w.Element.prototype.insertAdjacentHTML = no('insertAdjacentHTML');
  w.Range.prototype.createContextualFragment = no('createContextualFragment');
  w.Document.prototype.write = no('write');
  w.Document.prototype.writeln = no('writeln');
  const r = rendered(w, '<html><head><style>p.x { color: red } td b { font-style: italic }</style></head><body bgcolor="#eee">'
    + '<p class="x">Hi <a href="https://a.example/">there</a></p><table><tr><td><b>cell</b><img src="cid:a@b" alt="A"></td></tr></table>'
    + '<script>alert(1)</script></body></html>');
  assert.deepStrictEqual(parsed, []);
  assert.strictEqual(r.root.textContent, 'Hi therecell');
  assert.deepStrictEqual([r.root.querySelector('p').style.color, r.root.querySelector('b').style.fontStyle], ['red', 'italic']);
  assert.deepStrictEqual([...r.cids], ['a@b']);
  assert.strictEqual(r.root.style.backgroundColor, 'rgb(238, 238, 238)');
});

test("the page keeps the tags the host's tree keeps", () => {
  const w = page();
  w.eval(SCRIPT);
  assert.deepStrictEqual([...w.pigeonEmailHtml.KEEP].sort(), [...KEEP].sort());
});

test("styles that could load something, cover the page or move out of the email's box are left out", () => {
  const r = show('<div style="position:fixed; top:0; left:0; z-index:9; background-image:url(https://t.example/x.png); color:red; transform:translate(10px)">x</div>'
    + '<p style="background:url(https://t.example/y.png) #eee; list-style-image:url(https://t.example/z.png); cursor:url(https://t.example/c.cur), auto">y</p>');
  const [div, p] = [r.q('div'), r.q('p')];
  assert.strictEqual(div.style.color, 'red');
  for (const prop of ['position', 'top', 'left', 'z-index', 'background-image', 'transform']) assert.strictEqual(div.style.getPropertyValue(prop), '', prop);
  assert.strictEqual(p.style.backgroundColor, 'rgb(238, 238, 238)', 'the colour of a background with a picture stays');
  for (const prop of ['background-image', 'list-style-image', 'cursor']) assert.strictEqual(p.style.getPropertyValue(prop), '', prop);
  for (const e of [r.root, ...r.all('*')]) assert.ok(!/url\(/i.test(e.getAttribute('style') || ''), e.outerHTML);
});

test('attribute values that are not what their attribute takes are left out', () => {
  const r = show('<table width="100%;background:red" border="1"><tr><td colspan="2x" bgcolor="javascript:x" width="50%" height="20px">x</td></tr></table>'
    + '<font color="red" size="9" face="Arial">f</font><p align="center" dir="rtl" lang="en-US" title="Hi">p</p><p align="expression(1)">q</p>');
  const td = r.q('td');
  assert.strictEqual(r.q('table').getAttribute('width'), null);
  assert.strictEqual(r.q('table').getAttribute('border'), '1');
  assert.deepStrictEqual(['colspan', 'bgcolor', 'width', 'height'].map((a) => td.getAttribute(a)), [null, null, '50%', '20px']);
  assert.deepStrictEqual(['color', 'size', 'face'].map((a) => r.q('font').getAttribute(a)), ['red', null, 'Arial']);
  const [p, q] = r.all('p');
  assert.deepStrictEqual(['align', 'dir', 'lang', 'title'].map((a) => p.getAttribute(a)), ['center', 'rtl', 'en-US', 'Hi']);
  assert.strictEqual(q.getAttribute('align'), null);
});

test('a link shows its words and opens through the host; only an https address is a link', () => {
  const url = 'https://nam12.safelinks.protection.outlook.com/?url=https%3A%2F%2Fteams.microsoft.com%2Fl%2Fchat&data=05';
  const r = show(`<a href="${url.replace(/&/g, '&amp;')}" target="_blank" id="x" name="y" title="Theirs">Open the <b>chat</b></a> `
    + '<a href="http://plain.example">plain</a> <a href="mailto:ana@example.com">mail</a> <a href="#top">top</a>');
  const links = r.all('a');
  assert.strictEqual(links.length, 1);
  const [a] = links;
  assert.strictEqual(a.getAttribute('href'), '#', "VS Code opens no address of a link's own");
  assert.strictEqual(a.title, url, 'its address shows on hover');
  assert.strictEqual(a.textContent, 'Open the chat');
  for (const at of ['target', 'id', 'name']) assert.strictEqual(a.getAttribute(at), null, at);
  a.click();
  assert.deepStrictEqual(r.links, [url]);
  assert.strictEqual(r.root.textContent, 'Open the chat plain mail top');
});

test('a link hands the host its click event too, for the keys held', () => {
  const w = page(), got = [];
  w.eval(SCRIPT);
  const r = w.pigeonEmailHtml.render(treeOf('<a href="https://example.com/x">x</a>').tree, { onLink: (url, e) => got.push([url, e]) });
  w.document.body.append(r.root);
  const a = r.root.querySelector('a');
  a.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
  a.click();
  assert.deepStrictEqual(got.map(([url, e]) => [url, e.type, e.ctrlKey]), [['https://example.com/x', 'click', true], ['https://example.com/x', 'click', false]]);
});

test('pictures: one sent with the email waits for the host, one on the web for Show pictures, one written in shows; no other loads', () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const r = show('<img src="cid:ana%40teams" alt="Ana" width="32" height="32"><img src=" https://p.example/logo.png?a=1&amp;b=2 " alt="Logo">'
    + `<img src="${png}" alt="dot"><img src="http://insecure.example/b.png" alt="B"><img src="data:image/svg+xml;base64,PHN2Zz4=" alt="S">`
    + '<img src="//cdn.example/c.png" alt="C"><img src="CID:ana@teams" alt="Ana again"><img src="https://p.example/logo.png?a=1&amp;b=2" alt="Logo again">');
  assert.deepStrictEqual([...r.cids], ['ana@teams']);   // copied: arrays made in the page's window aren't Node's
  assert.deepStrictEqual([...r.web], ['https://p.example/logo.png?a=1&b=2']);
  const imgs = r.all('img');
  assert.deepStrictEqual(imgs.map((i) => i.alt), ['Ana', 'Logo', 'dot', 'B', 'S', 'C', 'Ana again', 'Logo again']);
  assert.deepStrictEqual(imgs.map((i) => i.getAttribute('src')), [null, null, png, null, null, null, null, null]);
  assert.deepStrictEqual([imgs[0].dataset.cid, imgs[0].getAttribute('width'), imgs[0].getAttribute('height')], ['ana@teams', '32', '32']);
  assert.strictEqual(imgs[1].dataset.web, 'https://p.example/logo.png?a=1&b=2');
  for (const i of [3, 4, 5]) assert.deepStrictEqual([imgs[i].dataset.web, imgs[i].dataset.cid], [undefined, undefined], imgs[i].alt + ' never loads');
  assert.strictEqual(r.any, true);
});

test("the email's own style block is applied to what it matches, by specificity, its style attributes winning; @-rules are left out", () => {
  const r = show(`<html><head><style><!--
p.MsoNormal, li.MsoNormal { margin: 0cm; font-size: 11pt; color: navy }
p::before { content: "}" }
/* a { in a comment */
@import url(https://evil.example/x.css);
p { color: pink; margin-top: 2em }
@media (max-width: 600px) { p { color: purple; font-style: italic } }
.warn { position: fixed; color: green; background-image: url(https://t.example/x.png) }
@font-face { font-family: X; src: url(https://evil.example/f.woff) }
a:hover { color: red }
.keep { color: teal !important }
--></style></head><body><p class="MsoNormal">Hi</p><p class="MsoNormal warn" style="color: red">Bye</p><p>Plain</p>`
    + '<p class="keep" style="color: red">Keep</p><a href="https://x.example">L</a></body></html>');
  const [hi, bye, plain, keep] = r.all('p');
  assert.deepStrictEqual([hi.style.marginTop, hi.style.fontSize, hi.style.color], ['0cm', '11pt', 'navy']);
  assert.strictEqual(bye.style.color, 'red', 'its own style attribute wins');
  assert.deepStrictEqual([bye.style.getPropertyValue('position'), bye.style.getPropertyValue('background-image')], ['', '']);
  assert.deepStrictEqual([plain.style.color, plain.style.marginTop], ['pink', '2em']);
  for (const p of [hi, bye, plain]) assert.strictEqual(p.style.fontStyle, '', 'an @media rule is left out');
  assert.strictEqual(keep.style.color, 'teal', "an !important rule wins over a style attribute that isn't");
  assert.strictEqual(r.q('a').style.color, '', 'a :hover rule matches nothing');
  assert.strictEqual(r.q('style'), null);
  assert.strictEqual(r.root.textContent, 'HiByePlainKeepL');
});

test("a tag the page leaves out is matched by the email's style rules as itself: a form, Outlook's o:p, a video", () => {
  const html = '<style>form p { color: red } .f b { color: blue } video + p { font-style: italic } p > o\\:p + b { font-weight: 700 }</style>'
    + '<form class="f"><p>x<b>y</b></p></form><video></video><p>z</p><p>w<o:p>v</o:p><b>u</b></p><bdi>t</bdi><input><base href="https://b.example/">';
  const r = show(html);
  const [x, z] = r.all('p'), [y, u] = r.all('b');
  assert.deepStrictEqual([x.style.color, y.style.color, z.style.fontStyle, u.style.fontWeight], ['red', 'blue', 'italic', '700']);
  assert.strictEqual(r.root.textContent, 'xyzwvut');
  for (const tag of ['form', 'video']) assert.strictEqual(r.q(tag), null, tag);
  // there, each is an element of no kind HTML has, which does nothing one would (a <bdi> decides no direction), but
  // Outlook's o:p, which no HTML element is, and the tags the page keeps
  let kinds = null;
  askedOf(html, (doc) => {
    kinds = kinds || Object.fromEntries(['form', 'video', 'bdi', 'input', 'base', 'o\\:p', 'p', 'b'].map((s) => [s, doc.querySelector(s).namespaceURI]));
  });
  const XHTML = 'http://www.w3.org/1999/xhtml';
  assert.deepStrictEqual(Object.entries(kinds).filter(([, ns]) => ns === XHTML).map(([s]) => s), ['o\\:p', 'p', 'b']);
});

test('a style is read from its text, declaration by declaration: a ; in quotes or brackets, a comment, !important', () => {
  const r = show(`<p style="font-family: 'Segoe UI', &quot;Helvetica;Neue&quot;, sans-serif; /* color: blue; */ color: green !important; `
    + `background: url(https://t.example/a;b.png) #eee; margin: 1px 2px; color: red">x</p><p style="color">y</p><p style=";;color:red;;">z</p>`);
  const [a, b, c] = r.all('p');
  assert.ok(/Helvetica;Neue["']?, sans-serif$/.test(a.style.fontFamily), a.style.fontFamily);
  assert.deepStrictEqual([a.style.color, a.style.getPropertyPriority('color')], ['green', 'important'], 'a later plain color does not replace an important one');
  assert.strictEqual(a.style.backgroundColor, 'rgb(238, 238, 238)');
  assert.strictEqual(a.style.marginLeft, '2px');
  assert.strictEqual(b.getAttribute('style'), null, 'a declaration with no value sets nothing');
  assert.strictEqual(c.style.color, 'red');
});

test("a style's own names (custom properties, --x) are passed over as it's read: none is kept, and each set would grow a list Chromium goes through for the next", () => {
  // In Chromium, a style attribute of 80,000 custom properties (734 KB) kept the page busy 15 s, and a rule of them 19 s;
  // 80,000 colours took 41 ms
  const w = page();
  const set = [];
  const setProperty = w.CSSStyleDeclaration.prototype.setProperty;
  w.CSSStyleDeclaration.prototype.setProperty = function (name, ...rest) { set.push(name); return setProperty.call(this, name, ...rest); };
  const own = Array.from({ length: 50 }, (_, i) => `--a${i}: ${i}`).join('; ');
  const r = rendered(w, `<style>p { ${own}; color: red; --B: x }</style><p style="${own}; margin-left: 3px; -\\-c: 1">x</p>`);
  assert.deepStrictEqual(set.filter((n) => /^-(-|\\)/.test(n)), [], 'no custom property was set');
  const p = r.root.querySelector('p');
  assert.deepStrictEqual([p.style.color, p.style.marginLeft], ['red', '3px']);
});

test("an email's hidden words stay hidden, as a preview line is", () => {
  const r = show('<div style="display:none; max-height:0; overflow:hidden; opacity:0">Preview line</div><div>Shown</div>');
  const hidden = r.q('div');
  assert.deepStrictEqual([hidden.style.display, hidden.style.overflow, hidden.style.opacity], ['none', 'hidden', '0']);
  assert.ok(/^0(px)?$/.test(hidden.style.maxHeight), hidden.style.maxHeight);
});

test("tags it doesn't know keep their words", () => {
  const r = show('<p class="MsoNormal">Hi<o:p></o:p></p><custom-tag>there</custom-tag><label>l</label><center>c</center>');
  assert.strictEqual(r.root.textContent, 'Hitherelc');
  assert.ok(r.q('center'));
  assert.strictEqual(r.q('custom-tag'), null);
});

test("an email's class names are left out: its rules for them are on its elements already, and one named as the box's own (email-root) must not take the box's rules", () => {
  const r = show('<style>.header { color: navy } table.body { background-color: #eee }</style>'
    + '<table class="body"><tr><td class="header">Hi</td></tr></table><p class="msg notice">Words</p>'
    + '<img class="avatar" src="cid:a@b" width="48"><div class="reply MsoNormal">Reply</div><span class="email-root">!</span>');
  assert.deepStrictEqual(r.all('[class]').map((e) => e.className), [], 'no element in the box has a class');
  assert.strictEqual(r.q('td').style.color, 'navy', "the email's own rule for its class still applies");
  assert.strictEqual(r.q('table').style.backgroundColor, 'rgb(238, 238, 238)');
  assert.strictEqual(r.q('img').getAttribute('width'), '48');
  assert.strictEqual(r.root.textContent, 'HiWordsReply!');
});

test("the email's body gives the box its colours and font, and its style rules", () => {
  const r = show('<html><body bgcolor="#f3f2f1" text="#333333" style="font-family: Arial; position: absolute">x</body></html>');
  assert.strictEqual(r.root.className, 'email-root');
  assert.deepStrictEqual([r.root.style.backgroundColor, r.root.style.color, r.root.style.fontFamily], ['rgb(243, 242, 241)', 'rgb(51, 51, 51)', 'Arial']);
  assert.strictEqual(r.root.style.getPropertyValue('position'), '');
  const s = show('<html lang="en"><style>body.b { font-size: 12px } [lang=en] p { color: red }</style><body class="b"><p>x</p></body></html>');
  assert.deepStrictEqual([s.root.style.fontSize, s.q('p').style.color], ['12px', 'red']);
});

test("an attribute named as an object's own (constructor, __proto__) is left out, and the email still shows", () => {
  const r = show('<p constructor="x" __proto__="y" title="Hi">Words</p><td constructor="1">cell</td><img constructor="z" src="cid:a">');
  const p = r.q('p');
  assert.strictEqual(r.root.textContent, 'Wordscell');
  for (const a of ['constructor', '__proto__']) assert.strictEqual(p.getAttribute(a), null, a);
  assert.strictEqual(p.title, 'Hi');
  assert.strictEqual(r.q('img').getAttribute('constructor'), null);
});

test("an element's attributes are read from the tree by the names it may keep: the page goes through no element's", () => {
  // Chromium makes each attribute an object of its own to go through them, finding each in a list of those made so far:
  // a <div> of 60,000 attributes (305 KB) kept the page busy 9 s
  const w = page();
  let goneThrough = 0;
  const each = w.NamedNodeMap.prototype[Symbol.iterator];
  w.NamedNodeMap.prototype[Symbol.iterator] = function () { goneThrough++; return each.call(this); };
  const item = w.NamedNodeMap.prototype.item;
  w.NamedNodeMap.prototype.item = function (i) { goneThrough++; return item.call(this, i); };
  const many = Array.from({ length: 2000 }, (_, i) => `a${i}="x"`).join(' ');
  const r = rendered(w, `<style>td { color: red }</style><table ${many} width="600"><tr><td ${many} bgcolor="#fff" title="T" onclick="x()">cell</td></tr>`
    + `</table><a href="https://a.example/" ${many} dir="rtl">link</a><img src="cid:p@x" ${many} alt="P">`);
  assert.strictEqual(goneThrough, 0, 'no element had its attributes gone through');
  const kept = (e) => e.getAttributeNames().sort().join(' ');
  assert.deepStrictEqual([kept(r.root.querySelector('table')), kept(r.root.querySelector('td')), kept(r.root.querySelector('a')),
    kept(r.root.querySelector('img'))], ['width', 'bgcolor style title', 'dir href title', 'alt data-cid']);
});

test("the document an email's style rules are matched in is given no style, direction, picture or handler, and at most 64 attributes an element, its class and id first", () => {
  // Chromium looks for each attribute set among those an element has: 64 each keeps that small
  const w = page();
  const given = new Map();   // each element of that document, the names it was given
  const setAttribute = w.Element.prototype.setAttribute;
  w.Element.prototype.setAttribute = function (name, value) {
    if (this.ownerDocument !== w.document) given.set(this, [...(given.get(this) || []), name]);
    return setAttribute.call(this, name, value);
  };
  const many = Array.from({ length: 100 }, (_, i) => `a${i}="x"`).join(' ');
  const r = rendered(w, '<style>p.c { color: red } [a5] b { color: blue } #i { font-style: italic }</style>'
    + `<p ${many} style="color: green" dir="auto" onclick="x()" class="c" id="i">x<b>y</b><img src="https://p.example/a.png" srcset="https://p.example/b.png 2x" alt="A"></p>`
    + '<table background="https://p.example/t.png"><tr><td background="https://p.example/c.png">c</td></tr></table><bdi dir="rtl">b</bdi>');
  const names = [...given.values()].flat();
  for (const no of ['style', 'dir', 'onclick', 'src', 'srcset', 'background']) assert.ok(!names.includes(no), no);
  assert.deepStrictEqual([...given.values()].map((n) => n.length).sort((a, b) => b - a)[0], 64);
  const p = [...given].find(([e]) => e.localName === 'p')[1];
  assert.deepStrictEqual(p.slice(0, 3), ['class', 'id', 'a0']);
  assert.ok(names.includes('alt'));
  const [x] = r.root.querySelectorAll('p'), [y] = r.root.querySelectorAll('b');
  assert.deepStrictEqual([x.style.color, x.style.fontStyle, y.style.color], ['green', 'italic', 'blue']);
});

test("each element is put in its box while it holds nothing: in Chromium, putting one in another goes through each element it holds", () => {
  // built from the bottom up, an element 500 deep would be gone through by each of its 500 boxes as each was put in its own
  const w = page();
  const late = [];
  const told = (how) => (n) => { if (n && n.nodeType === 1 && n.firstElementChild) late.push(`${how} ${n.localName}`); };
  const append = w.Element.prototype.append;
  w.Element.prototype.append = function (...nodes) { nodes.forEach(told('append')); return append.apply(this, nodes); };
  const appendChild = w.Node.prototype.appendChild;
  w.Node.prototype.appendChild = function (n) { told('appendChild')(n); return appendChild.call(this, n); };
  const insertBefore = w.Node.prototype.insertBefore;
  w.Node.prototype.insertBefore = function (n, before) { told('insertBefore')(n); return insertBefore.call(this, n, before); };
  const r = rendered(w, '<style>td b { color: red }</style><table><tr><td><b>x<i>y</i></b><a href="https://a.example/"><b>l</b></a></td></tr></table>'
    + '<bdi><i>z</i></bdi><form><p><u>f</u></p></form>');
  assert.deepStrictEqual(late, []);
  assert.strictEqual(r.root.textContent, 'xylzf');
  assert.strictEqual(r.root.querySelector('b').style.color, 'red');
});

test('a link inside another link opens its own address only', () => {
  const r = show('<a href="https://outer.example/">Outer <table><tr><td><a href="https://inner.example/">Inner</a> words</td></tr></table></a>');
  const inner = r.all('a').find((a) => a.textContent === 'Inner');
  inner.click();
  assert.deepStrictEqual(r.links, ['https://inner.example/']);
  r.all('a').find((a) => a.textContent.startsWith('Outer')).click();
  assert.deepStrictEqual(r.links, ['https://inner.example/', 'https://outer.example/']);
});

test('words a mail reader hides stay hidden: noframes, noembed', () => {
  const r = show('<p>Shown</p><noframes>No frames</noframes><noembed>No embed</noembed>');
  assert.strictEqual(r.root.textContent, 'Shown');
});

test("an email's style blocks are applied within a budget: past it their rules are left out, and its style attributes stay", () => {
  // more rules than the budget: the first applies, the last is left out
  const many = Array.from({ length: 600 }, (_, i) => `.c${i} { color: red }`).join('\n');
  const a = show(`<style>${many}</style><p class="c0">first</p><p class="c599">last</p><p style="color: blue">own</p>`);
  const [first, last, own] = a.all('p');
  assert.deepStrictEqual([first.style.color, last.style.color, own.style.color], ['red', '', 'blue']);
  // rules that each match every element use up the budget before the rules after them
  const spans = '<span>s</span>'.repeat(2000);
  const wide = '* { margin: 0; padding: 0; color: red }\n'.repeat(200);
  const b = show(`<style>${wide} .late { font-style: italic }</style>${spans}<p class="late" style="color: green">L</p>`);
  assert.strictEqual(b.q('span').style.color, 'red', 'the first rules apply');
  assert.strictEqual(b.q('p').style.fontStyle, '', 'a rule past the budget is left out');
  assert.strictEqual(b.q('p').style.color, 'green', 'its own style attribute stays');
  // a :has() selector, which can cost as much as the whole email squared, is never matched
  const c = show('<style>p:has(b) { color: red }</style><p><b>x</b></p>');
  assert.strictEqual(c.q('p').style.color, '');
});

/** The selectors the page asks the document of the email's elements to match, rendering html. jsdom's engine isn't
 *  Chromium's (it reads no CSS escape, and what is slow in one may not be in the other), so the page's own question is
 *  what's looked at. */
function askedOf(html, onAsk = () => {}) {
  const w = page();
  const asked = [];
  const match = w.Document.prototype.querySelectorAll;
  w.Document.prototype.querySelectorAll = function (sel) { asked.push(sel); onAsk(this, sel, w); return match.call(this, sel); };
  rendered(w, html);
  return asked;
}

test("a :has() never reaches the selector engine, however it's written: in capitals, inside :is(), or with CSS escapes", () => {
  // Chromium reads p:h\61s(b) as p:has(b)
  assert.deepStrictEqual(askedOf('<style>p:HAS(b), p:is(:has(b)), p:h\\61s(b), p:h\\000061 s(b), p:\\has(b), b { color: red }</style>'
    + '<p><b>x</b></p>'), ['b']);
});

test("a selector whose brackets hold a combinator, an of, or a :not(), :is() or :where() of their own never reaches the selector engine: matching one can cost the email's size cubed", () => {
  // In Chromium, :is(:is(x ~ b) ~ b) ~ b over 400 elements (2.8 KB) took 4.7 s, and :is(x ~ b) ~ b over 2,000, 5.7 s.
  // A comment or a quoted ] can't hide a combinator; an escaped one (\7e, with its space) is part of a name.
  const costly = [':is(:is(x ~ b) ~ b) ~ b', ':is(x ~ b) ~ b', ':not(:not(:not(x ~ b)))', 'b:nth-child(1 of x ~ b)', ':is(div > b)',
    ':where(a + b)', ':is(p b)', ':not(:is(.a))', ':is(p\\ ~b)', ':is(/* " */ x ~ b /* " */) ~ b', ':is([t="]"] ~ b) ~ b'];
  const plain = ['b:nth-child(2n + 1)', 'b:not( .x , [title="a b"] )', 'b:is(.p,.q)', 'b:nth-last-child(-n+3)', 'b:is(x\\7e b)',
    'b:not(:nth-child(2))'];
  assert.deepStrictEqual(askedOf(`<style>${costly.join(', ')} { color: red } ${plain.join(', ')} { color: blue }</style><b>x</b>`), plain);
});

test("a selector with a ~, or a :lang(), never reaches the selector engine: each element would look through all its earlier siblings, or up through its parents at each parent", () => {
  // In Chromium, :last-child ~ b over 20,000 siblings took 1.1 s, and :lang(xx) b over 20,000 elements 500 deep 3.9 s.
  // A + looks at one sibling.
  const costly = [':last-child ~ b', 'x ~ b', 'b ~ b', ':lang(xx) b', 'p:LANG(en)', 'p:l\\61ng(en)'];
  const plain = ['b + b'];
  assert.deepStrictEqual(askedOf(`<style>${costly.join(', ')} { color: red } ${plain.join(', ')} { color: blue }</style><b>x</b><b>y</b>`), plain);
});

test("only a selector the page can match in time reaches the selector engine: names, ids, classes, attributes whole or by their start or end, and a few pseudo-classes, joined by a space, a > or a +", () => {
  // Each of these looks at an element itself, or at the element next to it, and not through its words, all its
  // siblings or a whole value. In Chromium, :empty br from ancestors starting with 150 KB of spaces took 9.6 s;
  // div:first-of-type br from ancestors after 25,000 comments, 12.4 s; :nth-of-type(2) over 40,000 tags of different
  // names, 6.1 s; and 1,000 [title*="…" i] on a 400 KB title, 11.6 s. A brackets left open at the end, which an engine
  // closes, is passed over too, and so is one an engine can't read (an attribute with no name, a \ before a line break).
  const passedOver = [':empty br', 'p:EMPTY', 'p:\\65mpty', 'div:first-of-type br', 'b:last-of-type', 'b:only-of-type',
    ':nth-of-type(2)', 'b:nth-last-of-type(1)', '[title*="a"]', '[title*="a" i]', 'b[title~="a"]', 'b:dir(ltr)', 'p::before',
    'p:first-line', 'a:hover', 'p:focus-within', 'p:checked', ':scope p', 'ns|p', '*|p', '|p', 'p:nth-child(2n of .x)', '& p',
    '[="a"]', 'p\\\n.a'];
  const plain = ['b', '*', '.a', '#x', '[title]', '[title="a"]', '[title^="a" i]', '[title$=a s]', '[lang|=en]', 'b:first-child',
    'b:last-child', 'b:only-child', 'a:link', 'a:any-link', 'a:visited', ':root', 'tr:nth-child(even) td', 'li:not(:last-child)',
    'b:is(.p, .q)', 'b:where(.p)', 'h1 + p', 'div > b', 'div b', 'B:FIRST-CHILD', 'b:\\66irst-child', 'b[title="x\\"y"]'];
  const open = [':is(x ~ b', 'b:not(.a', 'b:nth-child(2n+1'];
  assert.deepStrictEqual(askedOf(`<style>${passedOver.join(', ')} { color: red } ${plain.join(', ')} { color: blue }`
    + open.map((s) => ` ${s} { color: green }`).join('') + '</style><b>x</b>'), plain);
});

test("an email's selectors are matched in a document of its elements alone, no words or comments: a check of an element's place among its siblings looks at the element next to it", () => {
  // In Chromium, div:last-child br from four ancestors each followed by 33,000 comments took 10.2 s, and
  // div:only-child br from four each after them 12.8 s: a check steps over each node between two elements
  let others = null;
  const look = (doc) => {
    if (others) return;
    others = [];
    const walk = doc.createTreeWalker(doc, 0xFFFFFFFF);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.nodeType !== 1 && n.nodeType !== 10) others.push(n.nodeName);
  };
  askedOf('<style>b:only-child { color: red } i + b { color: blue }</style>'
    + '<div><!-- a --><b>x</b><!--[if mso]>y<![endif]--></div><p>one<!-- c -->two<!-- d --> three<i></i><!-- e --><b>z</b></p>', look);
  assert.deepStrictEqual(others, []);
  const r = show('<style>b:only-child { color: red } i + b { color: blue }</style>'
    + '<div><!-- a --><b>x</b><!--[if mso]>y<![endif]--></div><p>one<!-- c -->two<!-- d --> three<i></i><!-- e --><b>z</b></p>');
  assert.deepStrictEqual(r.all('b').map((b) => b.style.color), ['red', 'blue']);
  assert.strictEqual(r.root.textContent, 'xonetwo threez', 'its words are as they were');
});

const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('\n');
const spaced = (n, f) => many(n, f).replace(/\n/g, ' ');
// an element's first 64 attributes are in the document its rules are matched in
const attrs64 = spaced(64, (i) => `a${i}`);

test("an element's classes and attributes count too: a selector that looks for a class or an attribute costs the page each one it looks through, and past the budget it's passed over", () => {
  // Chromium looks for a class through an element's class names one by one, and for an attribute through its
  // attributes: from 2,000 words under a div of 20,000 class names, each rule looking for a class looks through all of
  // them 2,000 times. A rule looking for neither, from the same words, costs the page their depths only.
  const rules = many(50, (i) => `.n${i} b { margin-left: ${i}px }`) + '\n' + many(50, (i) => `p${i} b { margin-left: ${i}px }`)
    + '\n' + many(50, (i) => `[n${i}] b { margin-left: ${i}px }`);
  const words = '<b>x</b>'.repeat(2000);
  const asked = (open) => {
    const a = askedOf(`<style>${rules}</style>${open}${words}`);
    return ['.n', '[n', 'p'].map((p) => a.filter((s) => s.startsWith(p)).length);
  };
  assert.deepStrictEqual(asked('<div>'), [50, 50, 50]);
  const [byClass, byAttribute, byName] = asked(`<div class="${spaced(20000, (i) => `c${i}`)}">`);
  assert.ok(byClass < 10 && byAttribute === 50 && byName === 50, `${byClass}, ${byAttribute}, ${byName} of 50`);
  // 80 divs deep, each of 64 attributes
  const [byClass2, byAttribute2, byName2] = asked(`<div ${attrs64}>`.repeat(80));
  assert.ok(byClass2 === 50 && byAttribute2 < 10 && byName2 === 50, `${byClass2}, ${byAttribute2}, ${byName2} of 50`);
});

test("a + looks at the element before each one on the way up: its classes and attributes count too, and past the budget the selector is passed over", () => {
  // In Chromium, :is([z0], … [z79]) + div > b, from 20,000 words in a div after an element of 20,000 attributes (234 KB),
  // kept the page busy 26 s: each word looks through that element's attributes 80 times. A + after a + would look at
  // the element before that one, which nothing counts, so such a selector is passed over.
  const rules = many(50, (i) => `.n${i} + div > b { margin-left: ${i}px }`) + '\n'
    + many(50, (i) => `p${i} + div > b { margin-left: ${i}px }`) + '\n' + many(50, (i) => `[n${i}] + div > b { margin-left: ${i}px }`);
  const words = '<b>x</b>'.repeat(3000);
  const asked = (before) => {
    const a = askedOf(`<style>${rules}</style>${before}${words}`);
    return ['.n', '[n', 'p'].map((p) => a.filter((s) => s.startsWith(p)).length);
  };
  assert.deepStrictEqual(asked('<i></i><div>'), [50, 50, 50]);
  const [byClass, byAttribute, byName] = asked(`<i class="${spaced(20000, (i) => `c${i}`)}"></i><div>`);
  assert.ok(byClass < 10 && byAttribute === 50 && byName === 50, `${byClass}, ${byAttribute}, ${byName} of 50`);
  // 40 divs deep, each after an element of 64 attributes
  const [byClass2, byAttribute2, byName2] = asked(`<i ${attrs64}></i><div>`.repeat(40));
  assert.ok(byClass2 === 50 && byAttribute2 < 10 && byName2 === 50, `${byClass2}, ${byAttribute2}, ${byName2} of 50`);
  assert.deepStrictEqual(askedOf('<style>i + i + b, i + b + b, i + b b + b, i b + b, body > i + b { color: red }</style><i></i><b>x</b><b>y</b>'),
    ['i + b b + b', 'i b + b', 'body > i + b']);
  // the element before each one is looked at too: from 2,000 words 300 divs deep, a + of 500 characters costs twice
  // what a > does, past the budget, and the > after it is matched
  const tail = 'b'.repeat(490);
  const deep = '<div>'.repeat(300) + '<b>x</b>'.repeat(2000) + '</div>'.repeat(300);
  assert.deepStrictEqual(askedOf(`<style>div > i + ${tail}, div > i > ${tail} { color: red }</style>${deep}`), [`div > i > ${tail}`]);
});

test("a selector with an :nth-child() or :nth-last-child() costs the page the siblings of each element on the way, 32 a side at most: past the budget it's passed over", () => {
  // Chromium finds an element's place by walking its siblings before it (or after it) each time it's looked at, till a
  // walk passes 32 of them, when it keeps that parent's places. :nth-child(n) 36 times, then :first-child, looked for
  // above each of 18,600 empty elements 50 divs deep, each div after 32 others, took it 2.5 s for what counted 497
  // million without the walks (the third re-review of the seventh review)
  const asked = (html) => {
    const w = page();
    w.eval(SCRIPT);
    const a = [];
    w.Document.prototype.querySelectorAll = function (sel) { a.push(sel); return []; };   // jsdom's matching isn't Chromium's
    w.pigeonEmailHtml.render(treeOf(html).tree, {});
    return a;
  };
  const levels = (n, level) => (n ? level(levels(n - 1, level)) : '<b>x</b>'.repeat(2000));
  const plain = ':first-child'.repeat(40) + ' b';   // as long, looking at the element next to each only
  // 20 divs deep, each after 32 others, then each before 32 others
  const nth = ':nth-child(n)'.repeat(36) + ':first-child b';
  const before = levels(20, (inner) => '<i></i>'.repeat(32) + `<div>${inner}</div>`);
  assert.deepStrictEqual(asked(`<style>${nth}, ${plain} { color: red }</style>${before}`), [plain]);
  const last = ':nth-last-child(n)'.repeat(26) + ':last-child b';
  const after = levels(20, (inner) => `<div>${inner}</div>` + '<i></i>'.repeat(32));
  assert.deepStrictEqual(asked(`<style>${last}, ${plain} { color: red }</style>${after}`), [plain]);
  // so does a check in a list: :where() of 35 :nth-child(9), 499 characters (the fourth re-review)
  const listed = `:where(${Array(35).fill(':nth-child(9)').join(',')}) b`;
  assert.deepStrictEqual(asked(`<style>${listed}, ${plain} { color: red }</style>${before}`), [plain]);
  // a + finds the place of the element before each one too: twice what a > costs, past the budget
  const plus = ':nth-child(n) + ' + 'b'.repeat(184), child = ':nth-child(n) > ' + 'b'.repeat(184);
  assert.deepStrictEqual(asked(`<style>${plus}, ${child} { color: red }</style>${before}`), [child]);
  // an element between 32 siblings and 32 more may be walked to from either side: it costs 64
  const middle = levels(20, (inner) => '<i></i>'.repeat(32) + `<div>${inner}</div>` + '<i></i>'.repeat(32));
  const both = ':nth-last-child(n) ' + 'b'.repeat(181);
  assert.deepStrictEqual(asked(`<style>${both}, ${plain} { color: red }</style>${middle}`), [plain]);
  // past 32, Chromium walks a parent's children once and keeps their places: 2,000 words side by side cost 64 each
  const side = 'b' + ':nth-child(2n)'.repeat(30);
  assert.deepStrictEqual(asked(`<style>${side} { color: red }</style><div>${'<b>x</b>'.repeat(2000)}</div>`), [side]);
});

test("a build stops once the page's clock passes the time it was given (until): render gives no box and says so; given none, it builds it all", () => {
  const html = '<p>x</p>'.repeat(3000);
  const w = page();
  w.eval(SCRIPT);
  let now = 0;
  w.performance.now = () => ++now;   // the clock goes on a millisecond each time it's read
  const asked = [];
  const match = w.Document.prototype.querySelectorAll;
  w.Document.prototype.querySelectorAll = function (sel) { asked.push(sel); return match.call(this, sel); };
  const stopped = w.pigeonEmailHtml.render(treeOf(html).tree, { until: now + 3 });
  assert.deepStrictEqual([stopped.stopped, stopped.root], [true, undefined]);
  const all = w.pigeonEmailHtml.render(treeOf(html).tree, {});
  assert.deepStrictEqual([all.stopped, all.root.querySelectorAll('p').length], [undefined, 3000]);
  // elements with no words stop it too
  assert.strictEqual(w.pigeonEmailHtml.render(treeOf('<br>'.repeat(3000)).tree, { until: now + 3 }).stopped, true);
  // making the document its style rules are matched in stops too, before a selector is matched
  const styled = '<style>p { color: red }</style>' + html;
  assert.strictEqual(w.pigeonEmailHtml.render(treeOf(styled).tree, { until: now + 3 }).stopped, true);
  assert.deepStrictEqual(asked, []);
  assert.strictEqual(w.pigeonEmailHtml.render(treeOf(styled).tree, {}).root.querySelector('p').style.color, 'red');
  assert.deepStrictEqual(asked, ['p']);
  // and matching: the clock is read before each selector
  const rules = Array.from({ length: 10 }, (_, i) => `.c${i} { color: red }`).join('\n');
  w.Document.prototype.querySelectorAll = function (sel) { asked.push(sel); now += 100; return match.call(this, sel); };
  asked.length = 0;
  assert.strictEqual(w.pigeonEmailHtml.render(treeOf(`<style>${rules}</style><p class="c0">a</p>`).tree, { until: now + 150 }).stopped, true);
  assert.deepStrictEqual(asked, ['.c0', '.c1']);
  // a text of many pieces stops as it's put in
  w.Document.prototype.querySelectorAll = match;
  assert.strictEqual(w.pigeonEmailHtml.render(treeOf(`<p>${'word '.repeat(200000)}</p>`).tree, { until: now + 3 }).stopped, true);
});

test("a selector isn't begun when what it counts may take the build past its time: the build stops before it", () => {
  // a list of 245 one-letter names, looked for above each of 1,500 words 500 divs deep: it counts about 440 million,
  // which took Chromium 0.72 s (1.65 ms a million), and the page reckons it at 2.5 ms a million, 1.1 s
  const html = `<style>:where(${Array(245).fill('a').join(',')}) b { color: red }</style>` + '<div>'.repeat(500) + '<b>x</b>'.repeat(1500);
  const w = page();
  w.eval(SCRIPT);
  w.performance.now = () => 0;   // the clock stands still: what's left is all the time the selector is given
  const asked = [];
  w.Document.prototype.querySelectorAll = function (sel) { asked.push(sel); return []; };   // jsdom's matching isn't Chromium's
  const tree = treeOf(html).tree;
  const stopped = w.pigeonEmailHtml.render(tree, { until: 1050 });
  assert.deepStrictEqual([stopped.stopped, asked], [true, []]);
  const built = w.pigeonEmailHtml.render(tree, { until: 1150 });
  assert.deepStrictEqual([built.stopped, asked.length], [undefined, 1]);
});

test("matching an email's selectors stops once it has taken 300 ms: the rules after are left out, and its style attributes stay", () => {
  // the page's clock goes on 100 ms with each selector matched: three are matched, and the fourth is past the time. The
  // page has been open for five seconds: the time counts from the first selector
  const w = page();
  let now = 5000;
  w.performance.now = () => now;
  const asked = [];
  const match = w.Document.prototype.querySelectorAll;
  w.Document.prototype.querySelectorAll = function (sel) { asked.push(sel); now += 100; return match.call(this, sel); };
  const rules = Array.from({ length: 10 }, (_, i) => `.c${i} { color: red }`).join('\n');
  const r = rendered(w, `<style>${rules}</style><p class="c0">a</p><p class="c9" style="color: blue">b</p>`);
  assert.deepStrictEqual(asked, ['.c0', '.c1', '.c2']);
  const [a, b] = r.root.querySelectorAll('p');
  assert.deepStrictEqual([a.style.color, b.style.color], ['red', 'blue']);
});

test("past 300 ms of matching, the selectors left are passed over before any is reckoned against the build's time: they don't stop the build", () => {
  // when the build's time was reckoned first, a selector the 300 ms would pass over stopped the build: an email Chromium
  // built as written in 0.6 s showed as text (the third re-review of the seventh review)
  const html = '<style>i { color: red } div b { color: blue }</style>' + '<div>'.repeat(50) + '<b>x</b>'.repeat(2000);
  const w = page();
  w.eval(SCRIPT);
  let now = 0;
  w.performance.now = () => now;
  const asked = [];
  w.Document.prototype.querySelectorAll = function (sel) { asked.push(sel); now += 400; return []; };   // each takes 0.4 s
  // the second, div b, counts about half a million: more, at the page's rate, than the millisecond left
  const built = w.pigeonEmailHtml.render(treeOf(html).tree, { until: 401 });
  assert.deepStrictEqual([built.stopped, asked], [undefined, ['i']]);
});

test("a selector that looks up through an element's parents costs the page each element's depth: past the budget it's passed over, and the rest still apply", () => {
  // 200 rules matching nothing, each looking up from 2,000 elements: all are matched in a shallow email; 250 deep,
  // only the first of them are, and a rule after them that looks at each element once still applies
  const rules = Array.from({ length: 200 }, (_, i) => `div b.n${i} { margin-left: ${i}px }`).join('\n') + '\nb.k { color: red }';
  const words = '<b class="k">x</b>'.repeat(2000);
  const asked = (html) => askedOf(html).filter((s) => s.startsWith('div b.n')).length;
  assert.strictEqual(asked(`<style>${rules}</style><div>${words}</div>`), 200);
  const deep = `<style>${rules}</style>${'<div>'.repeat(250)}${words}`;
  const n = asked(deep);
  assert.ok(n > 0 && n < 200, `${n} of the 200 looked up through 250 parents`);
  assert.strictEqual(show(deep).q('b').style.color, 'red');
  // 200 rules that look at each element once cost no more for its depth: all of them are matched
  const once = Array.from({ length: 200 }, (_, i) => `b.none-of-these-words-${i} { color: blue }`).join('\n');
  assert.strictEqual(askedOf(`<style>${once}</style>${'<div>'.repeat(250)}${words}`).length, 200);
});

test("each selector of a list in brackets counts against the budget, as each of a rule's own does", () => {
  // 60 in each, in 17 rules: past the 1,000 in the 17th, so it and the rules after it are left out
  const list = Array.from({ length: 60 }, (_, j) => `.c${j}`).join(',');
  const rules = Array.from({ length: 17 }, (_, i) => `p:is(${list}) { color: red; margin-left: ${i}px }`).join('\n');
  const r = show(`<style>${rules}\np { font-style: italic }</style><p class="c0">x</p>`);
  assert.deepStrictEqual([r.q('p').style.color, r.q('p').style.marginLeft, r.q('p').style.fontStyle], ['red', '15px', '']);
});

test("an email's styles can't keep the page busy: reading them takes time in step with their size", () => {
  const timed = (html) => { const t = Date.now(); const r = show(html); return Object.assign(r, { ms: Date.now() - t }); };
  // 300 KB of semicolons with no rule in them: each read once, not once for each semicolon after it
  const a = timed(`<style>${'a;'.repeat(160000)}</style><p>x</p>`);
  assert.ok(a.ms < 2000, `300 KB of semicolons: ${a.ms} ms`);
  assert.strictEqual(a.root.textContent, 'x');
  // a selector longer than any email's own (a tag name of 60,000 escaped brackets, which is CSS) is left out, and the
  // rules after it still apply
  const b = timed(`<style>p${'\\['.repeat(60000)} { color: red } p { color: blue }</style><p>x</p>`);
  assert.ok(b.ms < 1500, `a 120 KB selector: ${b.ms} ms`);
  assert.strictEqual(b.q('p').style.color, 'blue');
});

test("an element whose words decide its direction (dir=\"auto\", or a <bdi>) is given it once they're in: nothing is put in one after", () => {
  // Chromium looks through such an element's words again for each child put in it: built a child at a time, 50,000
  // line breaks in one dir="auto" took the page 11 s more than the parse did (note 320)
  const w = page();
  const late = [];
  const decides = (e) => {   // what decides e's direction, if its words do: the nearest with a dir of its own, or a <bdi>
    for (let x = e; x && x.nodeType === 1; x = x.parentNode) {
      const dir = (x.getAttribute('dir') || '').toLowerCase();
      if (dir === 'ltr' || dir === 'rtl') return null;
      if (dir === 'auto' || x.localName === 'bdi') return x;
    }
    return null;
  };
  const append = w.Element.prototype.append;
  w.Element.prototype.append = function (...nodes) { const x = decides(this); if (x) late.push(x.localName); return append.apply(this, nodes); };
  const r = rendered(w, '<div dir="auto">' + '<div dir="AUTO"><b>x</b><br>y</div>'.repeat(3)
    + '<bdi>z<i>w</i></bdi><bdi dir="rtl">v<b>u</b></bdi><a href="https://a.example/" dir="auto" title="T"><b>link</b></a></div>');
  assert.deepStrictEqual(late, []);
  // and the directions are as the email wrote them
  const dirs = [...r.root.querySelectorAll('*')].filter((e) => e.hasAttribute('dir') || e.localName === 'bdi');
  assert.deepStrictEqual(dirs.map((e) => `${e.localName} ${e.getAttribute('dir')}`),
    ['div auto', 'div AUTO', 'div AUTO', 'div AUTO', 'bdi null', 'bdi rtl', 'a auto']);
  assert.strictEqual(r.root.querySelector('a').title, 'https://a.example/', "a link's title is still where it goes");
  assert.strictEqual(r.root.textContent, 'xyxyxyzwvulink');
});

test("an element's display is kept when it's one an email lays out with; any other is left out: nested, some crash Chromium", () => {
  // nested 500 deep, a ruby-text, an inline box of WebKit's and an inline flow-root crashed its renderer; and no email
  // lays out with a ruby, a math, or its parent's (note 320). A display of two words is kept or not as the browser reads
  // it back. jsdom 29 reads one as Chromium 140 and Chrome 150 do: an inline flow-root as an inline-block, kept and
  // counted as one (emailLayout.test.js); an inline list-item as itself, left out. Chromium 124, VS Code 1.94's, reads an
  // inline flow-root as itself too, left out, which this test can't see.
  const kept = ['none', 'block', 'inline', 'inline-block', 'flex', 'inline-flex', 'grid', 'inline-grid', 'table', 'inline-table',
    'table-row-group', 'table-header-group', 'table-footer-group', 'table-row', 'table-cell', 'table-column-group',
    'table-column', 'table-caption', 'list-item', 'flow-root', 'contents'];
  const left = ['ruby-text', 'ruby', '-webkit-inline-box', '-webkit-box', 'math', 'run-in', 'inherit', 'revert',
    'inline list-item'];
  const twoWords = { 'inline flow-root': 'inline-block', 'block flex': 'flex' };
  const r = show([...kept, ...left, ...Object.keys(twoWords)].map((v) => `<div style="display:${v}">x</div>`).join('')
    + '<style>p { display: RUBY-TEXT } b { display: INLINE-TABLE }</style><p>p</p><b>b</b>');
  assert.deepStrictEqual(r.all('div').map((e) => e.style.display), [...kept, ...left.map(() => ''), ...Object.values(twoWords)]);
  assert.deepStrictEqual([r.q('p').style.display, r.q('b').style.display], ['', 'inline-table']);
});

test("a long text is laid out in pieces of at most 200 characters, each a text node of its own, so it shows as written: Chromium goes through a text's runs of one script or font again for each of its lines", () => {
  // 10,000 "a中 " 1 px wide took Chromium 1.2 s as one text, and 0.05 s as 100 text nodes, which it lays out as one
  // text, in the same box; 100,000 in a box 100 px wide, 47.6 s and 0.25 s (note 320)
  const cut = (text, tag = 'p') => {
    const r = show(`<${tag}>${text}</${tag}>`);
    const kids = [...r.root.querySelector(tag).childNodes].filter((n) => !ENDS_SHAPING(n));
    assert.strictEqual(r.over, null);
    assert.ok(kids.every((n) => n.nodeType === 3), 'text nodes');
    assert.strictEqual(kids.map((n) => n.data).join(''), text, 'the text as it was');
    return kids.map((n) => n.data);
  };
  const lengths = (text) => cut(text).map((s) => s.length);
  const words = cut('a中 '.repeat(10000));
  assert.ok(words.length === 152 && words.every((s) => s.length <= 200));
  assert.ok(words.slice(0, -1).every((s) => s.length > 100 && s.endsWith(' ')), 'each piece ends after a space in its second half');
  assert.deepStrictEqual(cut('hello, world'), ['hello, world'], 'a short text is one');
  assert.deepStrictEqual(lengths('a'.repeat(200)), [200]);
  assert.deepStrictEqual(lengths('a'.repeat(201)), [200, 1]);
  assert.deepStrictEqual(lengths(`${'a'.repeat(150)} ${'b'.repeat(150)}`), [151, 150]);
  assert.deepStrictEqual(lengths(`${'a'.repeat(50)} ${'b'.repeat(250)}`), [200, 101], 'a space in its first half is passed over');
  assert.deepStrictEqual(lengths('中'.repeat(450)), [200, 200, 50], 'with no space, it ends where a character does');
  assert.deepStrictEqual(cut(`${'a'.repeat(150)}\n${'b'.repeat(150)}`, 'pre').map((s) => s.length), [151, 150], 'a newline is a space too');
  // never inside a character as the reader sees one
  assert.deepStrictEqual(lengths(`a${'😀'.repeat(150)}`), [199, 102], "not between a character's two halves");
  assert.deepStrictEqual(lengths(`a${'👨‍👩‍👧'.repeat(50)}`), [193, 200, 8], 'emoji joined into one');
  assert.deepStrictEqual(lengths(`x${'🇰🇷'.repeat(60)}`), [197, 44], 'a flag');
  assert.deepStrictEqual(lengths(`x${'é'.repeat(150)}`), [199, 102], 'a letter and its accent');
  assert.deepStrictEqual(lengths(`x${'각'.repeat(100)}`), [199, 102], 'a Korean syllable in its parts');
  assert.deepStrictEqual(lengths(`${'a'.repeat(160)} ́${'b'.repeat(100)}`), [200, 62], 'a space with an accent on it');
  assert.deepStrictEqual(lengths(`e${'́'.repeat(500)} tail`), [501, 5], 'one longer than a piece, whole');
});

test("a stretch of words Chromium shapes in one go is ended by an empty span set to its line's top once it has 1,000 characters, where nothing joins over it: Chromium's time for a stretch grows with the square of the places in it where its font lacks a character", () => {
  // 150,000 Korean words, with spaces between them that the first font has, took it 1.8 s in one stretch, in one text
  // or many, and 0.13 s with such a span after every 50 words; so did Chinese words or Arabic ones with spaces, and
  // 150,000 "1中" with none (1.7 s). The span ends a stretch as a <br> does, and moves nothing; no selector of the
  // email's sees it, as they are matched in a document of its own elements (note 320)
  const ends = (html) => {
    const r = show(html);
    assert.strictEqual(r.over, null);
    return r.all('*').filter(ENDS_SHAPING);
  };
  const korean = '한국어 '.repeat(1000);   // 4,000 characters, in pieces of 200
  const r = show(`<style>span { display: block; border: 1px solid red }</style><p>${korean}</p>`);
  const e = r.all('span').filter(ENDS_SHAPING);
  assert.strictEqual(e.length, 3, 'after each 1,000 characters, where a piece starts');
  assert.ok(e.every((s) => s.parentNode === r.q('p') && s.previousSibling.data.endsWith(' ')), 'after a space');
  assert.strictEqual(r.q('p').textContent, korean);
  assert.strictEqual(ends(`<p>${'مرحبا '.repeat(700)}</p>`).length, 3, 'Arabic words with spaces');
  assert.strictEqual(ends(`<p>${'中1'.repeat(1500)}</p>`).length, 2, 'no space: between characters that join nothing');
  assert.strictEqual(ends(`<p>${'<span>中1中1中1中1</span>'.repeat(300)}</p>`).length, 2, 'and between texts');
  // next to a stop or a sign, or between letters that join, an end shows (Chromium trims a Chinese stop's space by
  // what's beside it; an Arabic lam and alef are drawn as one), so one goes there only once a stretch has gone 2,000
  // characters with no other place
  assert.strictEqual(ends(`<p>${'中，'.repeat(1500)}</p>`).length, 1, 'next to a stop, only then');
  assert.strictEqual(ends(`<p>${'م'.repeat(3000)}</p>`).length, 1, 'between letters that join, only then');
  assert.strictEqual(ends(`<p>${'ᠮ1'.repeat(1500)}</p>`).length, 1, 'or next to one');
  assert.strictEqual(ends(`<p>${`${'a'.repeat(199)}م`.repeat(15)}</p>`).length, 1, 'after one, only then');
  // 150,000 "م😀" took it 45 s in a paragraph with no end
  assert.strictEqual(ends(`<p>${'م😀'.repeat(1000)}</p>`).length, 1, 'next to an emoji, only then');
  assert.strictEqual(ends(`<p>${'😀'.repeat(1500)}</p>`).length, 1, 'and between two');
  assert.strictEqual(ends(`<p>${'🇰🇷a'.repeat(600)}</p>`).length, 1, "and next to a flag, but never between a flag's halves");
  assert.strictEqual(ends(`<p>${'a‍'.repeat(1500)}</p>`).length, 0, 'never next to a joiner');
  assert.strictEqual(ends(`<p>${'a '.repeat(500)}<span>́b</span></p>`).length, 0, 'nor between a space and an accent on it');
  assert.strictEqual(ends(`<p>${`́${'a'.repeat(198)}\t`.repeat(15)}</p>`).length, 0, 'nor between a tab and an accent after it');
  assert.strictEqual(ends(`<p>${'a '.repeat(500)}<span>b</span></p>`).length, 1);
  assert.strictEqual(ends(`<p>${'한국어 '.repeat(200)}<br>${'한국어 '.repeat(200)}</p>`).length, 0, 'a line break ends a stretch');
  assert.strictEqual(ends(`<p>${'한국어 '.repeat(200)}<br style="display:none">${'한국어 '.repeat(200)}</p>`).length, 1, 'but not one not shown');
  assert.strictEqual(ends(`<p>${'한국어 '.repeat(200)}</p>`.repeat(2)).length, 0, 'and so does a block');
});

test("a word that goes 1,000 characters with no space gets a place a line may break (a <wbr>) where two letters meet: Chromium looks for where a line may break from each line's start to the next such place, so its time for a long word grows with its square", () => {
  // 300,000 Myanmar letters with no space took it 39.7 s in a paragraph, and as an email's text; 150,000 Thai letters
  // with a vowel sign each, 4.6 s (note 320)
  const breaks = (html) => {
    const r = show(html);
    assert.strictEqual(r.over, null);
    return r.all('wbr');
  };
  const myanmar = 'က'.repeat(5000);
  const r = show(`<p>${myanmar}</p>`);
  const w = r.all('wbr');
  assert.strictEqual(w.length, 4, 'after each 1,000 characters, where a piece starts');
  assert.ok(w.every((b) => b.parentNode === r.q('p') && b.nextSibling.data === 'က'.repeat(200)));
  assert.strictEqual(r.q('p').textContent, myanmar, 'the words as they were');
  assert.strictEqual(breaks(`<p>${'กิ'.repeat(2500)}</p>`).length, 4, 'after a vowel sign that joins nothing to it');
  assert.strictEqual(breaks(`<p>${'中'.repeat(3000)}</p>`).length, 2);
  assert.strictEqual(breaks(`<p>${'a'.repeat(1000)}</p>`).length, 0, 'a word of 1,000, none');
  assert.strictEqual(breaks(`<p>${'a'.repeat(1001)}</p>`).length, 1);
  assert.strictEqual(breaks(`<p>${'a '.repeat(3000)}</p>`).length, 0, 'words with spaces, none');
  assert.strictEqual(breaks(`<p>${'a'.repeat(900)} ${'a'.repeat(900)}</p>`).length, 0, 'a space starts a word');
  assert.strictEqual(breaks(`<p>x ${'a'.repeat(150)}<b>${'a'.repeat(900)}</b>${'a'.repeat(100)}</p>`).length, 1,
    "a word's letters after the space count");
  assert.strictEqual(breaks(`<p>${'a'.repeat(600)}<br>${'a'.repeat(600)}</p>`).length, 0, 'and so does a line break');
  assert.strictEqual(breaks(`<p>${'a'.repeat(600)}</p><p>${'a'.repeat(600)}</p>`).length, 0, 'and a block');
  assert.strictEqual(breaks(`<p>${'a'.repeat(600)}<span>${'a'.repeat(600)}</span></p>`).length, 1, 'a word goes on across elements');
  assert.strictEqual(breaks(`<p><a href="https://example.com/">${'a'.repeat(1200)}</a></p>`).length, 1, "and a link's words");
  // next to a stop or a sign, between letters that join, or after a mark that joins the next letter to it (a Khmer
  // letter under another), one shows, so it goes there only once a word has gone 2,000 characters with no other place
  assert.strictEqual(breaks(`<p>${'中，'.repeat(1500)}</p>`).length, 1, 'next to a stop, only then');
  assert.strictEqual(breaks(`<p>${'م'.repeat(3000)}</p>`).length, 1, 'between letters that join, only then');
  assert.strictEqual(breaks(`<p>${'ក្'.repeat(1500)}</p>`).length, 1, 'after a mark that joins, only then');
  assert.strictEqual(breaks(`<p>${'😀'.repeat(1500)}</p>`).length, 1, 'between emoji, only then');
  assert.strictEqual(breaks(`<p>${'a‍'.repeat(1500)}</p>`).length, 0, 'never next to a joiner');
  // nor inside a character as the reader sees one, which an email's elements can split: a Korean syllable in its parts
  const split = show(`<p>${'a'.repeat(999)}ᄀ<b>ᅡ${'a'.repeat(400)}</b></p>`);
  assert.strictEqual(split.q('b').firstChild.data, `ᅡ${'a'.repeat(199)}`, "not between a syllable's parts");
  assert.deepStrictEqual([split.all('wbr').length, split.all('*').filter(ENDS_SHAPING).length], [1, 1], 'but a piece later');
});

test("an email in quirks mode (no doctype, as Outlook's) has its rules' classes matched in any case, as Chromium matches them there; one with a doctype in theirs", () => {
  const html = '<style>.head { color: blue } p.MsoNormal { font-style: italic }</style><p class="Head">x</p><p class="MsoNormal">y</p>';
  const quirks = show(html);
  assert.deepStrictEqual(quirks.all('p').map((p) => [p.style.color, p.style.fontStyle]), [['blue', ''], ['', 'italic']]);
  const standards = show('<!doctype html>' + html);
  assert.deepStrictEqual(standards.all('p').map((p) => [p.style.color, p.style.fontStyle]), [['', ''], ['', 'italic']]);
});

test('an email with nothing to show says so', () => {
  assert.strictEqual(show('<div> &nbsp; </div><p></p>').any, false);
  assert.strictEqual(show('').any, false);
  assert.strictEqual(show(null).any, false);
  assert.strictEqual(show('<img src="cid:a">').any, true);
});

test("a tree the page can't read shows nothing, and throws nothing", () => {
  const w = page();
  w.eval(SCRIPT);
  for (const tree of [null, 42, 'x', {}, { kids: 'x' }, { kids: [42, [1, 2, 3], ['b', 'x', 'y'], ['p', [], ['ok']]], styles: [3], body: 'x' }]) {
    const r = w.pigeonEmailHtml.render(tree, {});
    assert.strictEqual(r.root.className, 'email-root', JSON.stringify(tree));
  }
  assert.strictEqual(w.pigeonEmailHtml.render({ kids: [42, ['b', 'x', 'y'], ['p', [], ['ok']]] }, {}).root.textContent, 'ok');
  // a stand-in gone shows nothing, whatever it holds; an attribute twice is the first, as the DOM's would be
  const r = w.pigeonEmailHtml.render({ kids: [['-script', [], ['alert(1)', ['b', [], ['bold']]]], ['p', ['title', 'a', 'title', 'b'], ['x']]] }, {});
  assert.deepStrictEqual([r.root.textContent, r.root.querySelector('p').title], ['x', 'a']);
});
