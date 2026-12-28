'use strict';
// A thread tab's page script, run in jsdom with a fake acquireVsCodeApi, as Teams' conversation page is tested.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const path = require('node:path');
const { JSDOM } = require('jsdom');
const { SPLASH, CUBE } = require('../../../test/chatIconOffer');

const { treeOf, loadParser } = require('../src/htmlTree');
test.before(() => loadParser());   // parse5, which treeOf needs, as the worker imports it

const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'media', 'thread.js'), 'utf8');
const EMAIL_SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'media', 'emailHtml.js'), 'utf8');
const LINKS_SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'src', 'jiraLinks.js'), 'utf8');
const ICON_SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'src', 'chatIcon.js'), 'utf8');
const KEPT_SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'media', 'keptPage.js'), 'utf8');

/** An IntersectionObserver the test drives: what the page watches, under what options, and an element scrolled in. */
function seeing(w) {
  const watched = new Set();
  let callback = null, options = null;
  w.IntersectionObserver = class {
    constructor(cb, opts) { callback = cb; options = opts; }
    observe(e) { watched.add(e); }
    unobserve(e) { watched.delete(e); }
    disconnect() { watched.clear(); }
  };
  return { watched, options: () => options, show: (e) => callback([{ isIntersecting: true, target: e }]) };
}

/** A ResizeObserver the test drives: what the page watches, and an element that changed size. */
function resizing(w) {
  const watched = new Set();
  let callback = null;
  w.ResizeObserver = class {
    constructor(cb) { callback = cb; }
    observe(e) { watched.add(e); }
    unobserve(e) { watched.delete(e); }
    disconnect() { watched.clear(); }
  };
  return { watched, grow: (e) => callback([{ target: e }]) };
}

// VS Code's own handling of a click in a webview: on the page's window, after the page's own handlers, it opens any link
// clicked whose href isn't "#", prevented or not. Every page here has it, so a link with a real href would open twice.
function vscodeOpens(w) {
  const opened = [];
  w.addEventListener('click', (e) => {
    for (const n of e.composedPath()) {
      if (n.tagName && n.tagName.toLowerCase() === 'a' && n.href) { if (n.getAttribute('href') !== '#') opened.push(n.href); e.preventDefault(); return; }
    }
  });
  return opened;
}

// the email box's stylesheet, as the host puts its text on the page's body
const BOX_CSS = fs.readFileSync(path.join(__dirname, '..', 'media', 'emailHtml.css'), 'utf8');
const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** A window that makes stylesheets of text and gives them to a shadow root, as Chromium's does (jsdom's doesn't): the
 *  sheets made, each with the text it was given; with `empty`, one that makes them with no rules (a policy that won't
 *  have them). */
function makesSheets(w, empty) {
  const made = [];
  w.CSSStyleSheet = class { constructor() { this.text = null; this.cssRules = []; made.push(this); }
    replaceSync(t) { this.text = t; this.cssRules = empty ? [] : [t]; } };
  Object.defineProperty(w.ShadowRoot.prototype, 'adoptedStyleSheets', { configurable: true,
    get() { return this.adopted || []; }, set(v) { this.adopted = [...v]; } });
  return made;
}

// the page as the host makes it: its tab's title on the body, its workspace's word (here), the email box's stylesheet
// named there, and its text; emailHtml.js and keptPage.js loaded before thread.js. The page's clock stands still unless a
// test gives it one (clock): what a read spends building boxes is the page's time, and jsdom's isn't Chromium's. VS Code
// keeps nothing for its pages, as one that refuses storage, unless a test gives it what the window keeps (storage), or
// every window (shared).
function page({ state, tab = 'Email', here = 'w1', storage, shared, io, sizes, sheets, clock } = {}) {
  const dom = new JSDOM(`<!doctype html><body data-kind="pigeon.thread" data-tab="${attr(tab)}" data-here="${here}" data-email-css="res:/media/emailHtml.css" data-email-style="${attr(BOX_CSS)}"></body>`,
    { runScripts: 'outside-only' });
  const w = dom.window, posted = []; let saved = state;
  if (storage) Object.defineProperty(w, 'sessionStorage', { configurable: true, value: storage });
  if (shared) Object.defineProperty(w, 'localStorage', { configurable: true, value: shared });
  w.performance.now = clock || (() => 0);
  const opened = vscodeOpens(w);
  const watching = io ? seeing(w) : null;
  const sizing = sizes ? resizing(w) : null;
  const made = sheets ? makesSheets(w, sheets === 'empty') : null;
  w.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))), getState: () => saved, setState: (s) => { saved = s; } });
  w.eval(LINKS_SCRIPT);
  w.eval(ICON_SCRIPT);
  w.eval(EMAIL_SCRIPT);
  w.eval(KEPT_SCRIPT);
  w.eval(SCRIPT);
  const send = (data) => w.dispatchEvent(new w.MessageEvent('message', { data }));
  return { w, d: w.document, posted, send, saved: () => saved, opened, watching, sizing, made };
}
/** A message as the host sends it; with html, the tree and key the host makes of it (src/htmlTree.js). */
const m = (id, { html, ...over } = {}) => {
  const made = typeof html === 'string' ? treeOf(html) : null;
  return Object.assign({
    id, from: 'Ana Silva', to: ['Ben Carter'], cc: [], when: '13:30', segments: ['hello'], attachments: [], mine: false,
  }, made && made.tree ? { tree: made.tree, key: made.key } : {}, over);
};
const thread = (messages, over) => Object.assign({ type: 'thread', conversationId: 'conv-1', subject: 'Nightly job failed', counting: true, messages }, over);
const bodies = (p) => [...p.d.querySelectorAll('.messages .msg .body')].map((x) => x.textContent);

test('the page says it is ready first, and keeps which thread it shows', () => {
  const p = page();
  assert.deepStrictEqual(p.posted, [{ type: 'ready' }]);
  p.send(thread([m('1')]));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.saved())), { conversationId: 'conv-1', draft: '', all: true });
  assert.strictEqual(p.d.querySelector('.header .title').textContent, 'Nightly job failed');
});

test('each message shows its sender, time, To and CC, and body', () => {
  const p = page();
  p.send(thread([m('1', { to: ['Ben Carter', 'ops@example.com'], cc: ['Kim Lee'], segments: ['The job failed.'] }), m('2', { cc: [], when: 'Dec 3, 09:05', from: 'Ben Carter', mine: true })]));
  const msgs = [...p.d.querySelectorAll('.messages .msg')];
  assert.strictEqual(msgs.length, 2);
  assert.strictEqual(msgs[0].querySelector('.sender').textContent, 'Ana Silva');
  assert.strictEqual(msgs[0].querySelector('.when').textContent, '13:30');
  assert.strictEqual(msgs[0].querySelector('.to').textContent, 'To: Ben Carter, ops@example.com');
  assert.strictEqual(msgs[0].querySelector('.cc').textContent, 'CC: Kim Lee');
  assert.strictEqual(msgs[0].querySelector('.body').textContent, 'The job failed.');
  assert.strictEqual(msgs[1].querySelector('.cc'), null, 'no CC line without CC');
  assert.strictEqual(msgs[1].querySelector('.when').textContent, 'Dec 3, 09:05');
  assert.deepStrictEqual(msgs.map((x) => x.classList.contains('mine')), [false, true]);
});

test('bodies are text: markup in an email shows as text', () => {
  const p = page();
  const evil = '<img src=x onerror=alert(1)>';
  p.send(thread([m('1', { from: '<b>Ana</b>', to: ['<i>x</i>'], segments: [evil, { text: '<u>link</u>', url: 'https://example.com/a' }] })], { subject: '<script>alert(1)</script>' }));
  assert.strictEqual(p.d.querySelector('.messages .body').textContent, evil + '<u>link</u>');
  assert.strictEqual(p.d.querySelector('.sender').textContent, '<b>Ana</b>');
  assert.strictEqual(p.d.querySelector('.header .title').textContent, '<script>alert(1)</script>');
  for (const tag of ['img', 'script', 'b', 'i', 'u']) assert.strictEqual(p.d.querySelector(tag), null, tag + ' was made from message data');
});

test('a link shows by its text and opens through the host', () => {
  const p = page();
  const url = 'https://filter.example.com/?url=https%3A%2F%2Fdash.example.com';
  p.send(thread([m('1', { segments: ['See ', { text: 'Dashboard', url }, ' now'] })]));
  const a = p.d.querySelector('.messages .body a');
  assert.strictEqual(a.textContent, 'Dashboard');
  assert.strictEqual(p.d.querySelector('.messages .body').textContent, 'See Dashboard now');
  a.click();
  assert.deepStrictEqual(p.posted.slice(1), [{ type: 'openLink', url, plain: true }]);
  assert.deepStrictEqual(p.opened, [], 'VS Code opens nothing of its own: the link has no href of its own');
});

const SITE_RULES = { site: 'https://example.atlassian.net', pages: true, projects: ['PLAT'] };

test("a link says whether its click was plain: a Ctrl-click is not, in the text and in an email's HTML", () => {
  const p = page();
  const url = 'https://example.com/a';
  p.send(thread([m('1', { segments: [{ text: 'Text link', url }] }), m('2', { html: `<p><a href="${url}">HTML link</a></p>` })]));
  const click = (a, init) => a.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true, composed: true, ...init }));
  const [html, text] = [...p.d.querySelectorAll('.messages .msg .body')].map((b) => b.shadowRoot ? b.shadowRoot.querySelector('a') : b.querySelector('a'));
  p.posted.length = 0;
  for (const a of [text, html]) { click(a, {}); click(a, { ctrlKey: true }); click(a, { shiftKey: true }); click(a, { button: 1 }); }
  assert.deepStrictEqual(p.posted.map((x) => x.plain), [true, false, false, false, true, false, false, false]);
  assert.ok(p.posted.every((x) => x.type === 'openLink' && x.url === url));
});

test("a key of a known project in an email's HTML, in its shadow root, and in a text body is a link that posts openTicket", () => {
  const p = page();
  p.send({ type: 'linkRules', rules: SITE_RULES });
  p.send(thread([m('1', { html: '<p>See PLAT-12 and UTF-8, <code>PLAT-3</code>.</p>' }), m('2', { segments: ['Fixed in PLAT-12 (and OTHER-4).'] })]));
  const [html, text] = [...p.d.querySelectorAll('.messages .msg .body')];
  const inHtml = [...html.shadowRoot.querySelectorAll('a.jira-key')], inText = [...text.querySelectorAll('a.jira-key')];
  assert.deepStrictEqual([inHtml.map((a) => a.textContent), inText.map((a) => a.textContent)], [['PLAT-12'], ['PLAT-12']]);
  assert.strictEqual(inHtml[0].title, 'Open PLAT-12 in Jira');
  p.posted.length = 0;
  inHtml[0].click(); inText[0].click();
  assert.deepStrictEqual(p.posted, [{ type: 'openTicket', key: 'PLAT-12' }, { type: 'openTicket', key: 'PLAT-12' }]);
  assert.deepStrictEqual(p.opened, []);
});

test('keys are linked when the rules come after the email, and unlinked when they go', () => {
  const p = page();
  p.send(thread([m('1', { html: '<p>See PLAT-12.</p>' }), m('2', { segments: ['See PLAT-12.'] })]));
  const bodies2 = () => [...p.d.querySelectorAll('.messages .msg .body')];
  assert.strictEqual(p.d.querySelectorAll('a.jira-key').length + bodies2()[0].shadowRoot.querySelectorAll('a.jira-key').length, 0);
  p.send({ type: 'linkRules', rules: SITE_RULES });
  assert.strictEqual(bodies2()[0].shadowRoot.querySelectorAll('a.jira-key').length, 1);
  assert.strictEqual(bodies2()[1].querySelectorAll('a.jira-key').length, 1);
  p.send({ type: 'linkRules', rules: { site: null, pages: false, projects: [] } });
  assert.strictEqual(bodies2()[0].shadowRoot.querySelectorAll('a.jira-key').length + bodies2()[1].querySelectorAll('a.jira-key').length, 0);
  assert.strictEqual(bodies2()[1].textContent, 'See PLAT-12.');
});

test("a junk email's body has no key links, and a message of rules that is not rules changes nothing", () => {
  const p = page();
  p.send({ type: 'linkRules', rules: SITE_RULES });
  p.send(thread([m('1', { segments: ['Win PLAT-12 now'], mark: 'Junk', junk: true }), m('2', { segments: ['PLAT-13'] })]));
  const [junk, other] = [...p.d.querySelectorAll('.messages .msg .body')];
  assert.strictEqual(junk.querySelectorAll('a.jira-key').length, 0);
  assert.strictEqual(other.querySelectorAll('a.jira-key').length, 1);
  p.send({ type: 'linkRules', rules: SITE_RULES });
  assert.strictEqual(junk.querySelectorAll('a.jira-key').length, 0, 'not by a later rules message either');
  p.send({ type: 'linkRules' }); p.send({ type: 'linkRules', rules: { projects: 'PLAT' } });
  assert.strictEqual(other.querySelectorAll('a.jira-key').length, 0, 'no projects, no links');
});

test('a link whose address is not https shows as text, with nothing to click', () => {
  const p = page();
  p.send(thread([m('1', { segments: [{ text: 'Run', url: 'javascript:alert(1)' }, ' ', { text: 'Old', url: 'http://example.com/a' }, ' ', { text: 'Write', url: 'mailto:a@example.com' }] })]));
  assert.strictEqual(p.d.querySelector('.messages .body').textContent, 'Run Old Write');
  assert.strictEqual(p.d.querySelector('.messages .body a'), null);
});

test('attachments are listed by name and size', () => {
  const p = page();
  p.send(thread([m('1', { attachments: [{ name: 'log.txt', size: 2048 }, { name: 'photo.png', size: 1572864 }, { name: 'tiny.bin', size: 12 }, { name: 'odd.dat' }] }), m('2')]));
  const items = [...p.d.querySelectorAll('.msg')[0].querySelectorAll('.attachments .attachment')];
  assert.deepStrictEqual(items.map((x) => x.textContent), ['log.txt · 2 KB', 'photo.png · 1.5 MB', 'tiny.bin · 12 B', 'odd.dat']);
  assert.strictEqual(p.d.querySelectorAll('.msg')[1].querySelector('.attachments'), null);
});

test('a message with no text says so and points to Outlook', () => {
  const p = page();
  p.send(thread([m('1', { segments: [] }), m('2', { segments: ['  \n '] }), m('3', { segments: ['text'] })]));
  assert.deepStrictEqual(bodies(p), ['No text to show. Open in Outlook shows it.', 'No text to show. Open in Outlook shows it.', 'text']);
  assert.ok(p.d.querySelectorAll('.msg .body')[0].classList.contains('empty'));
});

test('oldest at the top, scrolled to the bottom', () => {
  const p = page();
  const list = p.d.querySelector('.messages');
  Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => 900 });
  p.send(thread([m('1', { segments: ['first'] }), m('2', { segments: ['second'] }), m('3', { segments: ['third'] })]));
  assert.deepStrictEqual(bodies(p), ['first', 'second', 'third']);
  assert.strictEqual(list.scrollTop, 900);
});

test('a new read keeps the place of a reader who scrolled up, and follows one at the bottom', () => {
  const p = page();
  const list = p.d.querySelector('.messages');
  let height = 900;
  Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => height });
  Object.defineProperty(list, 'clientHeight', { configurable: true, get: () => 300 });
  p.send(thread([m('1')]));
  assert.strictEqual(list.scrollTop, 900);
  height = 1200;
  p.send(thread([m('1'), m('2')]));
  assert.strictEqual(list.scrollTop, 1200, 'at the bottom: follows');
  list.scrollTop = 100; height = 1500;
  p.send(thread([m('1'), m('2'), m('3')]));
  assert.strictEqual(list.scrollTop, 100, 'scrolled up: stays');
});

test('Open in Outlook, and Clear while the thread counts', () => {
  const p = page();
  p.send(thread([m('1')], { counting: true }));
  const outlook = p.d.querySelector('.header button.outlook'), clear = p.d.querySelector('.header button.clear');
  assert.strictEqual(outlook.textContent, 'Open in Outlook');
  assert.strictEqual(clear.hidden, false);
  assert.strictEqual(clear.textContent, '✓');
  assert.strictEqual(clear.title, 'Clear: done, or not for me');
  outlook.click(); clear.click();
  assert.deepStrictEqual(p.posted.slice(1), [{ type: 'openOutlook' }, { type: 'clear' }]);
  p.send(thread([m('1')], { counting: false }));
  assert.strictEqual(p.d.querySelector('.header button.clear').hidden, true);
});

test("a thread that could not be read says so, until it is read", () => {
  const p = page();
  p.send({ type: 'failed', conversationId: 'conv-1' });
  assert.strictEqual(p.d.querySelector('.load-error').textContent, "Couldn't read this thread.");
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.saved())), { conversationId: 'conv-1', draft: '', all: true });
  p.send(thread([m('1')]));
  assert.strictEqual(p.d.querySelector('.load-error'), null);
  // a later failure does not take away what is shown
  p.send({ type: 'failed', conversationId: 'conv-1' });
  assert.strictEqual(p.d.querySelector('.load-error'), null);
  assert.strictEqual(p.d.querySelectorAll('.msg').length, 1);
});

test("the page keeps whose mailbox it shows, from a read or a failed one, across a reload", () => {
  const p = page();
  p.send({ type: 'failed', conversationId: 'conv-1', account: 'u1' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.saved())), { conversationId: 'conv-1', draft: '', all: true, account: 'u1' });
  const q = page();
  q.send(thread([m('1')], { account: 'u1' }));
  assert.strictEqual(q.saved().account, 'u1');
  const again = page({ state: q.saved() });
  again.send(thread([m('1')]));   // a read that names none keeps it
  assert.strictEqual(again.saved().account, 'u1');
});

test('a message of another kind is ignored', () => {
  const p = page();
  p.send(thread([m('1')]));
  p.send({ type: 'nonsense' }); p.send(null); p.send('x');
  assert.strictEqual(p.d.querySelectorAll('.msg').length, 1);
});

// ---- the reply box

const LINE_ALL = "Replying to Ana Silva's email of 13:30 · To: Ana Silva · CC: Kim Lee";
const LINE_ONE = "Replying to Ana Silva's email of 13:30 · To: Ana Silva";
const reply = (over) => Object.assign({
  answering: 'm1', newer: false,
  all: { line: LINE_ALL, title: 'To: Ana Silva <ana.silva@example.com>\nCC: Kim Lee <kim.lee@example.com>' },
  one: { line: LINE_ONE, title: 'To: Ana Silva <ana.silva@example.com>' },
}, over);
const withReply = (p, over, threadOver) => { p.send(thread([m('1')], Object.assign({ reply: reply(over) }, threadOver))); return p; };
const box = (p) => ({
  text: p.d.querySelector('.reply textarea'), send: p.d.querySelector('.reply button.send'), retry: p.d.querySelector('.reply button.retry'),
  line: p.d.querySelector('.reply .reply-line'), sw: p.d.querySelector('.reply input[type=checkbox]'), status: p.d.querySelector('.reply .reply-status'),
});
const type = (p, text) => { const t = box(p).text; t.value = text; t.dispatchEvent(new p.w.Event('input', { bubbles: true })); };
const key = (p, init) => { const e = new p.w.KeyboardEvent('keydown', Object.assign({ key: 'Enter', bubbles: true, cancelable: true }, init)); box(p).text.dispatchEvent(e); return e; };
const sends = (p) => p.posted.filter((x) => x.type === 'send');

test('Ctrl+Enter sends; Enter starts a new line; the box is locked while it sends', () => {
  const p = withReply(page());
  const b = box(p);
  assert.strictEqual(b.send.textContent, 'Send');
  assert.strictEqual(b.send.disabled, true, 'nothing to send yet');
  type(p, 'On it.');
  assert.strictEqual(b.send.disabled, false);
  assert.strictEqual(key(p, {}).defaultPrevented, false, 'Enter is left to the box: a new line');
  assert.strictEqual(key(p, { shiftKey: true }).defaultPrevented, false);
  assert.deepStrictEqual(sends(p), []);
  assert.strictEqual(key(p, { ctrlKey: true }).defaultPrevented, true);
  assert.strictEqual(sends(p).length, 1);
  const sent = sends(p)[0];
  assert.deepStrictEqual({ ...sent, pendingId: typeof sent.pendingId }, { type: 'send', text: 'On it.', all: true, answering: 'm1', pendingId: 'string' });
  assert.ok(sent.pendingId.length > 8);
  // locked: the box, the switch and Send, and pressing again sends nothing more
  assert.strictEqual(b.text.disabled, true);
  assert.strictEqual(b.send.disabled, true);
  assert.strictEqual(b.sw.disabled, true);
  key(p, { ctrlKey: true }); b.send.click();
  assert.strictEqual(sends(p).length, 1);
  // Cmd+Enter is Ctrl+Enter on a Mac; and the button sends too
  const q = withReply(page());
  type(q, 'Hello'); key(q, { metaKey: true });
  assert.strictEqual(sends(q).length, 1);
  const r = withReply(page());
  type(r, 'Hello'); box(r).send.click();
  assert.strictEqual(sends(r).length, 1);
});

test('Send stays off for empty or blank text, whatever is pressed', () => {
  const p = withReply(page());
  for (const text of ['', '   ', '\n \n\t']) {
    type(p, text);
    assert.strictEqual(box(p).send.disabled, true, JSON.stringify(text));
    key(p, { ctrlKey: true }); box(p).send.click();
  }
  assert.deepStrictEqual(sends(p), []);
});

test('the switch: Reply all by default, Reply for the sender only; the line follows it', () => {
  const p = withReply(page());
  const b = box(p);
  assert.strictEqual(b.sw.checked, true);
  assert.strictEqual(b.sw.parentNode.textContent.trim(), 'Reply all');
  assert.strictEqual(b.line.textContent, LINE_ALL);
  assert.strictEqual(b.line.title, 'To: Ana Silva <ana.silva@example.com>\nCC: Kim Lee <kim.lee@example.com>');
  b.sw.checked = false; b.sw.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  assert.strictEqual(b.line.textContent, LINE_ONE);
  assert.strictEqual(b.line.title, 'To: Ana Silva <ana.silva@example.com>');
  assert.strictEqual(p.saved().all, false);
  type(p, 'Only you'); key(p, { ctrlKey: true });
  assert.strictEqual(sends(p)[0].all, false);
  // his own email: Reply all only, the switch can't be turned off, and Reply is never asked for
  const q = withReply(page(), { one: null });
  q.send(thread([m('1')], { reply: reply({ one: null }) }));
  const c = box(q);
  assert.strictEqual(c.sw.checked, true);
  assert.strictEqual(c.sw.disabled, true);
  type(q, 'x'); key(q, { ctrlKey: true });
  assert.strictEqual(sends(q)[0].all, true);
});

test('a newer email changes the line before Send, and Send answers the one the page showed', () => {
  const p = withReply(page());
  type(p, 'Draft');
  p.send(thread([m('1'), m('2')], { reply: reply({ answering: 'm2', newer: true,
    all: { line: "Now replying to Kim Lee's newer email of 14:20 · To: Kim Lee", title: 'To: Kim Lee <kim.lee@example.com>' },
    one: { line: "Now replying to Kim Lee's newer email of 14:20 · To: Kim Lee", title: 'To: Kim Lee <kim.lee@example.com>' } }) }));
  assert.strictEqual(box(p).line.textContent, "Now replying to Kim Lee's newer email of 14:20 · To: Kim Lee");
  assert.strictEqual(box(p).text.value, 'Draft', 'what he wrote stays');
  key(p, { ctrlKey: true });
  assert.strictEqual(sends(p)[0].answering, 'm2');
});

test('unsent text survives a reload', () => {
  const p = withReply(page());
  type(p, 'Half a rep');
  const b = box(p);
  b.sw.checked = false; b.sw.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.saved())), { conversationId: 'conv-1', draft: 'Half a rep', all: false });
  // the page loads again with the state VS Code kept
  const again = page({ state: p.saved() });
  withReply(again);
  assert.strictEqual(box(again).text.value, 'Half a rep');
  assert.strictEqual(box(again).sw.checked, false);
  assert.strictEqual(box(again).line.textContent, LINE_ONE);
  assert.strictEqual(box(again).send.disabled, false);
  // a state from before the reply box has no draft: an empty box, Reply all
  const old = page({ state: { conversationId: 'conv-1' } });
  withReply(old);
  assert.strictEqual(box(old).text.value, '');
  assert.strictEqual(box(old).sw.checked, true);
});

// ---- after the extensions restart (note 320): the page is left in its tab, heard by nobody, and a new one takes its place
/** What VS Code keeps for its pages: a window's own while it is open, or every window's, over a quit too. Each page made
 *  with it has the same. */
const store = () => new JSDOM('', { url: 'https://example.com/' }).window.sessionStorage;
const plain = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
/** The first page of a tab that takes the place of the one titled `was` (media/keptPage.js alone), as the host makes it. */
function firstPage({ was, storage }) {
  const { window: w } = new JSDOM(`<!doctype html><body data-kind="pigeon.thread" data-was="${attr(was)}"></body>`, { runScripts: 'outside-only' });
  const posted = []; let saved;
  if (storage) Object.defineProperty(w, 'sessionStorage', { configurable: true, value: storage });
  w.acquireVsCodeApi = () => ({ postMessage: (x) => posted.push(plain(x)), getState: () => saved, setState: (s) => { saved = s; } });
  w.eval(KEPT_SCRIPT);
  return { posted, saved: () => plain(saved) };
}

test("what the page holds is written down in the window too, under its tab's title, as it changes; that it holds unsent text, for every window", () => {
  const storage = store(), shared = store(), p = page({ tab: 'Email\u2064', here: 'w1', storage, shared });
  p.send({ type: 'checking', pendingId: 'p0', text: 'Another reply', startedAt: 1 }); p.send({ type: 'sent', pendingId: 'p0' });
  assert.deepStrictEqual([storage.length, shared.length], [0, 0], 'nothing before it has a thread, though told of a reply on it');
  const held = () => { const s = JSON.parse(storage.getItem('pigeon.thread:Email\u2064')); assert.deepStrictEqual(plain(p.saved()), s); return s; };
  const mark = [['pigeon.unsent:w1:Email\u2064', '1']];   // and not the text; both by the names 1.1.57 writes, whose tabs an update leaves
  withReply(p, {}, { account: 'u1' });
  assert.deepStrictEqual([held(), Object.entries(shared)], [{ conversationId: 'conv-1', draft: '', all: true, account: 'u1' }, []]);
  type(p, 'On it.');
  assert.deepStrictEqual([held().draft, Object.entries(shared)], ['On it.', mark]);
  key(p, { ctrlKey: true });
  const [{ pendingId }] = sends(p);
  assert.deepStrictEqual([held().out.pendingId, held().out.text, Object.entries(shared)], [pendingId, 'On it.', mark], 'a Send, until the host answers it');
  p.send({ type: 'sent', pendingId });
  assert.deepStrictEqual([held(), Object.entries(shared)], [{ conversationId: 'conv-1', draft: '', all: true, account: 'u1' }, []]);
  assert.strictEqual(storage.length, 1);
});

test('a page that comes back writes down what it came back with; a new one lets go of what a tab of its title left', () => {
  const storage = store(), shared = store(), state = { conversationId: 'conv-1', draft: 'Half a rep', all: true };
  page({ storage, shared, state });
  assert.deepStrictEqual([JSON.parse(storage.getItem('pigeon.thread:Email')), shared.length], [state, 1]);
  page({ storage, shared });
  assert.deepStrictEqual([storage.length, shared.length], [0, 0]);
});

// a page left in a window of its own, or before VS Code quit: the window of the one that asks has nothing of it
test("ready names the workspace's tabs whose pages hold text not sent, in whichever window: typed, or with a Send nobody has answered", () => {
  const shared = store();
  shared.setItem('of another page', 'no mark');
  page({ tab: 'from before the reply box', storage: store(), shared, state: { conversationId: 'conv-1' } });
  for (const [tab, text, here] of [['typed', 'On it.'], ['blank', ' \n'], ['none', ''], ['sent', 'On it.'], ['a Send of another tab, on record', ''],
    ["another workspace's", 'On it.', 'w2']]) {
    const p = withReply(page({ tab, here, storage: store(), shared }));
    if (text) type(p, text);
    if (tab === 'sent') key(p, { ctrlKey: true });
    if (tab === 'a Send of another tab, on record') { p.send({ type: 'checking', pendingId: 'p1', text: 'On it.', startedAt: 1 }); assert.strictEqual(p.saved().out.pendingId, 'p1'); }
  }
  assert.deepStrictEqual(page({ storage: store(), shared }).posted, [{ type: 'ready', typed: ['typed', 'sent'] }]);
});

// A mark can be missing: a folder added to the workspace restarts the extensions too, and gives it another word; a page
// with the same title and word, as another window of a browser can have, takes the mark away; and it may be refused.
test('ready names the tabs of its own window whose pages hold text not sent, by what they wrote down in it, each once', () => {
  const storage = store(), shared = store();
  storage.setItem('of another page', 'nothing written down');
  page({ tab: 'from before the reply box', storage, state: { conversationId: 'conv-1' } });
  for (const [tab, text, marks] of [['typed', 'On it.'], ['blank', ' \n'], ['none', ''], ['sent', 'On it.'], ['marked too', 'On it.', shared]]) {
    const p = withReply(page({ tab, storage, shared: marks }));
    if (text) type(p, text);
    if (tab === 'sent') key(p, { ctrlKey: true });
  }
  assert.deepStrictEqual(page({ storage, shared }).posted, [{ type: 'ready', typed: ['marked too', 'typed', 'sent'] }]);
});

test('asked which they are, as its tab is shown again, the page names them as they are by then', () => {
  const shared = store(), left = withReply(page({ tab: 'left', shared })), p = page({ shared });   // though their window keeps nothing
  const answer = () => { p.send({ type: 'typed' }); return p.posted.at(-1); };
  assert.deepStrictEqual(answer(), { type: 'typed', typed: [] });
  type(left, 'On it.');
  assert.deepStrictEqual(answer(), { type: 'typed', typed: ['left'] });
});

test('the first page of a tab in place of one left takes over what that one wrote down, and the thread goes on from there', () => {
  const storage = store(), state = { conversationId: 'conv-1', draft: 'On it.', all: true, account: 'u1' };
  for (const [tab, text] of [['Email\u2064', 'On it.'], ['Email', 'To another']]) type(withReply(page({ tab, storage }), {}, { account: 'u1' }), text);
  const first = firstPage({ was: 'Email\u2064', storage });
  assert.deepStrictEqual([first.saved(), first.posted], [state, [{ type: 'was', state }]], "in its tab's own keeping, and told to the host");
  const next = withReply(page({ tab: 'Email\u2064\u2064', storage, state: first.saved() }));
  assert.strictEqual(box(next).text.value, 'On it.');
  assert.deepStrictEqual(JSON.parse(storage.getItem('pigeon.thread:Email\u2064\u2064')), state);
});

test('a new read keeps what he is writing', () => {
  const p = withReply(page());
  type(p, 'Typing');
  box(p).text.focus();
  p.send(thread([m('1'), m('2')], { reply: reply() }));
  assert.strictEqual(box(p).text.value, 'Typing');
  assert.strictEqual(p.d.activeElement, box(p).text);
  assert.strictEqual(p.d.querySelectorAll('.reply').length, 1);
});

test('sent: the box and the draft are emptied and it can be written in again', () => {
  const p = withReply(page());
  type(p, 'On it.'); key(p, { ctrlKey: true });
  p.send({ type: 'sent', pendingId: sends(p)[0].pendingId });
  const b = box(p);
  assert.strictEqual(b.text.value, '');
  assert.strictEqual(b.text.disabled, false);
  assert.strictEqual(b.send.disabled, true, 'empty again');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.saved())), { conversationId: 'conv-1', draft: '', all: true });
  assert.strictEqual(b.status.textContent, '');
});

test('checking says so under the box and keeps it locked', () => {
  const p = withReply(page());
  type(p, 'On it.'); key(p, { ctrlKey: true });
  p.send({ type: 'checking', pendingId: sends(p)[0].pendingId });
  assert.strictEqual(box(p).status.textContent, 'Checking whether it went…');
  assert.strictEqual(box(p).text.disabled, true);
  assert.strictEqual(box(p).send.disabled, true);
  assert.strictEqual(box(p).text.value, 'On it.');
});

test('a refusal says why, keeps the text, and Send works again', () => {
  const p = withReply(page());
  type(p, 'On it.'); key(p, { ctrlKey: true });
  p.send({ type: 'failed', error: 'Not sent: The message is too old.', retry: false, pendingId: sends(p)[0].pendingId });
  const b = box(p);
  assert.strictEqual(b.status.textContent, 'Not sent: The message is too old.');
  assert.ok(b.status.classList.contains('error'));
  assert.strictEqual(b.text.value, 'On it.');
  assert.strictEqual(b.text.disabled, false);
  assert.strictEqual(b.send.disabled, false);
  assert.strictEqual(b.retry.hidden, true);
  box(p).send.click();
  assert.strictEqual(sends(p).length, 2);
  assert.notStrictEqual(sends(p)[0].pendingId, sends(p)[1].pendingId, 'each Send is its own');
});

test('an unclear one holds its text with Retry, which asks for that reply and attempt and no other', () => {
  const p = withReply(page());
  type(p, 'On it.'); key(p, { ctrlKey: true });
  const id = sends(p)[0].pendingId;
  p.send({ type: 'failed', error: 'Not sent', retry: true, pendingId: id, answers: id, text: 'On it.', attempt: 1, startedAt: 1000 });
  const b = box(p);
  assert.strictEqual(b.status.textContent, 'Not sent');
  assert.strictEqual(b.retry.hidden, false);
  assert.strictEqual(b.retry.textContent, 'Retry');
  assert.strictEqual(b.send.disabled, true, 'Send is not offered while the reply is out');
  assert.strictEqual(b.text.readOnly, true);
  b.retry.click();
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'retry'), [{ type: 'retry', pendingId: id, attempt: 1 }]);
  assert.strictEqual(box(p).retry.disabled, true, 'locked while it looks');
  // the Retry's answers: the same reply, at its next attempt
  p.send({ type: 'checking', pendingId: id, answers: id, text: 'On it.', attempt: 2, startedAt: 1000 });
  p.send({ type: 'failed', error: 'Not sent (could not check whether the first try went out)', retry: true, pendingId: id, answers: id, text: 'On it.', attempt: 2, startedAt: 1000 });
  assert.strictEqual(box(p).status.textContent, 'Not sent (could not check whether the first try went out)');
  assert.strictEqual(box(p).retry.disabled, false);
  box(p).retry.click();
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'retry').pop(), { type: 'retry', pendingId: id, attempt: 2 });
  p.send({ type: 'sent', pendingId: id, answers: id, text: 'On it.' });
  assert.strictEqual(box(p).retry.hidden, true);
  assert.strictEqual(box(p).text.readOnly, false);
  assert.strictEqual(box(p).text.value, '');
  // a tab opened again has no text of its own: the reply's own text fills the box
  const q = withReply(page());
  q.send({ type: 'failed', error: 'Not sent', retry: true, pendingId: 'p-9', text: 'From another window', attempt: 1, startedAt: 1000 });
  assert.strictEqual(box(q).text.value, 'From another window');
});

test('a thread with no email from a person offers Open in Outlook in place of the box', () => {
  const p = page();
  p.send(thread([m('1')], { reply: null }));
  assert.strictEqual(p.d.querySelector('.reply .reply-form').hidden, true);
  assert.strictEqual(p.d.querySelector('.reply .no-reply').hidden, false);
  const open = p.d.querySelector('.reply button.outlook');
  assert.ok(/no email from a person/i.test(p.d.querySelector('.reply').textContent));
  open.click();
  assert.deepStrictEqual(p.posted.slice(1), [{ type: 'openOutlook' }]);
  // and the box comes back when one is there
  p.send(thread([m('1')], { reply: reply() }));
  assert.strictEqual(p.d.querySelector('.reply .reply-form').hidden, false);
  assert.strictEqual(p.d.querySelector('.reply .no-reply').hidden, true);
});

test("the line is text: markup in a name shows as text", () => {
  const p = withReply(page(), { all: { line: "Replying to <b>Ana</b>'s email", title: '<i>x</i>' } });
  assert.strictEqual(box(p).line.textContent, "Replying to <b>Ana</b>'s email");
  assert.strictEqual(p.d.querySelector('.reply b'), null);
  assert.strictEqual(p.d.querySelector('.reply i'), null);
});

test("another window's reply is never taken for this box's own: what he is writing is left alone", () => {
  const p = withReply(page());
  type(p, 'My own words');
  // a reply of another window, in another text, is looked for, goes, or is refused: nothing of this box changes
  p.send({ type: 'checking', pendingId: 'theirs', text: 'Their reply' });
  assert.strictEqual(box(p).text.disabled, false);
  assert.strictEqual(box(p).status.textContent, '');
  p.send({ type: 'failed', error: 'Not sent', retry: true, pendingId: 'theirs', text: 'Their reply' });
  assert.strictEqual(box(p).text.value, 'My own words');
  assert.strictEqual(box(p).text.readOnly, false);
  assert.strictEqual(box(p).retry.hidden, true);
  assert.strictEqual(box(p).status.textContent, '');
  p.send({ type: 'sent', pendingId: 'theirs', text: 'Their reply' });
  assert.strictEqual(box(p).text.value, 'My own words');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.saved())).draft, 'My own words');
  assert.strictEqual(box(p).send.disabled, false);
  // an empty box takes the reply that is out: its text, locked, with Retry
  const q = withReply(page());
  q.send({ type: 'checking', pendingId: 'theirs', text: 'Their reply', attempt: 1, startedAt: 1000 });
  assert.strictEqual(box(q).text.value, 'Their reply');
  assert.strictEqual(box(q).text.disabled, true);
  q.send({ type: 'failed', error: 'Not sent', retry: true, pendingId: 'theirs', text: 'Their reply', attempt: 1, startedAt: 1000 });
  assert.strictEqual(box(q).retry.hidden, false);
  // a box holding that very text is that reply, as after a reload
  const r = withReply(page({ state: { conversationId: 'conv-1', draft: 'On it.', all: true } }));
  r.send({ type: 'checking', pendingId: 'p1', text: 'On it.', attempt: 1, startedAt: 1000 });
  assert.strictEqual(box(r).text.disabled, true);
  r.send({ type: 'sent', pendingId: 'p1', text: 'On it.' });
  assert.strictEqual(box(r).text.value, '');
});

test("an answer to what the box asked unlocks it, whatever the answer is about", () => {
  const p = withReply(page());
  type(p, 'B text'); key(p, { ctrlKey: true });
  const id = sends(p)[0].pendingId;
  assert.strictEqual(box(p).text.disabled, true);
  p.send({ type: 'failed', error: 'Not sent: an earlier reply on this thread is still unclear.', retry: false, pendingId: id, answers: id, text: 'B text' });
  assert.strictEqual(box(p).text.disabled, false);
  assert.strictEqual(box(p).text.value, 'B text');
  assert.strictEqual(box(p).send.disabled, false);
  assert.strictEqual(box(p).status.textContent, 'Not sent: an earlier reply on this thread is still unclear.');
  // a Retry answered with another reply's text keeps the box's text and offers no Retry for it
  const q = withReply(page());
  q.send({ type: 'failed', error: 'Not sent', retry: true, pendingId: 'a1', text: 'A text', attempt: 1, startedAt: 1000 });
  box(q).retry.click();
  q.send({ type: 'failed', error: 'Not sent', retry: true, pendingId: 'z', answers: 'a1', text: 'Z text' });
  assert.strictEqual(box(q).text.value, 'A text');
  assert.strictEqual(box(q).retry.hidden, true);
  assert.strictEqual(box(q).text.readOnly, false);
  assert.strictEqual(box(q).text.disabled, false);
});

const state = (p) => JSON.parse(JSON.stringify(p.saved()));

test('the page keeps the Send that is out in its state, and reports it when it loads again', () => {
  const p = withReply(page());
  type(p, 'On it.');
  const before = Date.now();
  key(p, { ctrlKey: true });
  const id = sends(p)[0].pendingId;
  const out = state(p).out;
  assert.deepStrictEqual({ ...out, at: typeof out.at }, { pendingId: id, text: 'On it.', at: 'number' });
  assert.ok(out.at >= before && out.at <= Date.now(), 'when Send was pressed');
  // the page loads again (VS Code reloaded it): its first word reports the Send that is out
  const again = page({ state: p.saved() });
  assert.deepStrictEqual(again.posted, [{ type: 'ready', out }]);
  // its own sent ends it, and the state forgets it
  p.send({ type: 'sent', pendingId: id, answers: id, text: 'On it.' });
  assert.deepStrictEqual(state(p), { conversationId: 'conv-1', draft: '', all: true });
  assert.deepStrictEqual(page({ state: p.saved() }).posted, [{ type: 'ready' }]);
  // a failed with no Retry ends it too, and the text goes back into the box, as the draft
  const q = withReply(page());
  type(q, 'Restarting it now.'); key(q, { ctrlKey: true });
  const qid = sends(q)[0].pendingId;
  q.send({ type: 'failed', error: 'Not sent', retry: false, pendingId: qid, answers: qid, text: 'Restarting it now.' });
  assert.deepStrictEqual(state(q), { conversationId: 'conv-1', draft: 'Restarting it now.', all: true });
  assert.strictEqual(box(q).text.value, 'Restarting it now.');
});

test("the Send a page keeps is timed by the clock the host's posts tell, whatever its own computer's says", () => {
  const T = 1700000000000, HOUR = 3600000;
  const p = page();
  let own = T + HOUR;                             // the page's computer (a tablet, say) is an hour ahead of Microsoft
  p.w.Date.now = () => own;
  withReply(p, {}, { now: T });
  own += 60000;
  type(p, 'On it.'); key(p, { ctrlKey: true });
  assert.strictEqual(state(p).out.at, T + 60000);
  // each post tells it anew: that computer's clock was put right meanwhile
  p.send({ type: 'sent', pendingId: sends(p)[0].pendingId, answers: sends(p)[0].pendingId, text: 'On it.' });
  own = T + 90000;
  withReply(p, {}, { now: T + 90000 });
  own += 30000;
  type(p, 'And done.'); key(p, { ctrlKey: true });
  assert.strictEqual(state(p).out.at, T + 120000);
});

test('a page loaded again with a Send out shows its text locked until the host answers for it', () => {
  const kept = { conversationId: 'conv-1', draft: 'older draft', all: true, out: { pendingId: 'p1', text: 'On it.', at: 1000 } };
  const p = withReply(page({ state: kept }));
  const b = box(p);
  const locked = () => [b.text.value, b.text.disabled, b.send.disabled, b.retry.hidden];
  assert.deepStrictEqual(locked(), ['On it.', true, true, true]);
  // words about another reply leave it as it is
  p.send({ type: 'checking', pendingId: 'theirs', text: 'Their reply', attempt: 1, startedAt: 500 });
  p.send({ type: 'failed', error: 'Not sent', retry: true, pendingId: 'theirs', text: 'Their reply', attempt: 1, startedAt: 500 });
  p.send({ type: 'sent', pendingId: 'theirs', text: 'Their reply' });
  assert.deepStrictEqual(locked(), ['On it.', true, true, true]);
  assert.deepStrictEqual(state(p).out, kept.out);
  // the host's answer for it: here, it went
  p.send({ type: 'sent', pendingId: 'p1', answers: 'p1', text: 'On it.' });
  assert.deepStrictEqual([b.text.value, b.text.disabled, b.text.readOnly], ['', false, false]);
  assert.strictEqual(state(p).out, undefined);
  // or it can't be found: Not sent, the text back in the box, and Send works
  const q = withReply(page({ state: kept }));
  q.send({ type: 'failed', error: 'Not sent', retry: false, pendingId: 'p1', answers: 'p1', text: 'On it.' });
  assert.deepStrictEqual([box(q).text.value, box(q).text.disabled, box(q).text.readOnly, box(q).send.disabled], ['On it.', false, false, false]);
  assert.strictEqual(box(q).status.textContent, 'Not sent');
  // or it is unclear: Retry for the attempt the host names
  const r = withReply(page({ state: kept }));
  r.send({ type: 'failed', error: 'Not sent', retry: true, pendingId: 'p1', answers: 'p1', text: 'On it.', attempt: 2, startedAt: 1000 });
  assert.deepStrictEqual([box(r).retry.hidden, box(r).retry.disabled, box(r).text.readOnly, box(r).send.disabled], [false, false, true, true]);
});

// nobody heard one pressed since the extensions restarted, and the host then counts its text as a draft (thread.test.js)
test('a page loaded again with a Send out tells whether it holds unsent text once the host has answered, not before', () => {
  const answers = { pendingId: 'p1', answers: 'p1', text: 'On it.' };
  const lost = { type: 'failed', error: 'Not sent', retry: false, ...answers };
  const unclear = { type: 'failed', error: 'Not sent', retry: true, attempt: 1, startedAt: 1000, ...answers };
  for (const [last, on] of [[{ type: 'sent', ...answers }, false], [lost, true]]) {
    const p = withReply(page({ state: { conversationId: 'conv-1', draft: 'On it.', all: true, out: { pendingId: 'p1', text: 'On it.', at: 1000 } } }));
    const words = () => p.posted.filter((x) => x.type === 'dirty').map((x) => x.on);
    p.send({ type: 'checking', attempt: 1, startedAt: 1000, ...answers }); p.send(unclear);
    assert.deepStrictEqual(words(), [], 'its text is still in the page alone');
    box(p).retry.click(); p.send(last);
    assert.deepStrictEqual(words(), [on]);
    type(p, 'More'); key(p, { ctrlKey: true });
    assert.deepStrictEqual(words(), on ? [true, false] : [false, true, false], 'and as he types and sends, as ever');
  }
});

test('Retry asks for the attempt it was offered for', () => {
  const p = withReply(page());
  type(p, 'On it.'); key(p, { ctrlKey: true });
  const id = sends(p)[0].pendingId;
  p.send({ type: 'failed', error: 'Not sent', retry: true, pendingId: id, answers: id, text: 'On it.', attempt: 3, startedAt: 1000 });
  box(p).retry.click();
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'retry'), [{ type: 'retry', pendingId: id, attempt: 3 }]);
});

test("a box that takes up another window's reply keeps it, with the time it began", () => {
  // an empty box takes the reply that is out
  const q = withReply(page());
  q.send({ type: 'checking', pendingId: 'theirs', text: 'Their reply', attempt: 1, startedAt: 500 });
  assert.deepStrictEqual(state(q).out, { pendingId: 'theirs', text: 'Their reply', at: 500 });
  assert.deepStrictEqual(page({ state: q.saved() }).posted, [{ type: 'ready', out: { pendingId: 'theirs', text: 'Their reply', at: 500 } }]);
  // a Send of the words of a reply that is out is answered with that reply: the box keeps it, and its Retry is for it
  const p = withReply(page());
  type(p, 'On it.'); key(p, { ctrlKey: true });
  const id = sends(p)[0].pendingId;
  p.send({ type: 'checking', pendingId: 'p0', answers: id, text: 'On it.', attempt: 2, startedAt: 500 });
  assert.deepStrictEqual(state(p).out, { pendingId: 'p0', text: 'On it.', at: 500 });
  p.send({ type: 'failed', error: 'Not sent', retry: true, pendingId: 'p0', text: 'On it.', attempt: 2, startedAt: 500 });
  box(p).retry.click();
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'retry'), [{ type: 'retry', pendingId: 'p0', attempt: 2 }]);
});

test('what is hidden does not show: the box or the line about Outlook, by what the page is given', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'media', 'thread.css'), 'utf8');
  const shown = (p, sel) => p.w.getComputedStyle(p.d.querySelector(sel)).display;
  const styled = () => { const p = page(); const st = p.d.createElement('style'); st.textContent = css; p.d.head.append(st); return p; };
  const p = styled();
  p.send(thread([m('1')], { reply: reply() }));
  assert.strictEqual(shown(p, '.reply .no-reply'), 'none', 'the Outlook line is not shown above a box');
  assert.notStrictEqual(shown(p, '.reply .reply-form'), 'none');
  p.send(thread([m('1')], { reply: null }));
  assert.notStrictEqual(shown(p, '.reply .no-reply'), 'none');
  assert.strictEqual(shown(p, '.reply .reply-form'), 'none');
});

// ---- Ask (note 320)
const CSS = fs.readFileSync(path.join(__dirname, '..', 'media', 'thread.css'), 'utf8');
const askOf = (box) => box.querySelector(':scope > button.ask');
const footerAsk = (p) => p.d.querySelector('.ask-footer a');

test("the footer's button: after the reply box, there once the host says so, with its tooltip; a click posts openChat; notes are text", () => {
  const p = page();
  p.send(thread([m('1')]));
  const foot = p.d.querySelector('.ask-footer');
  assert.strictEqual(foot.hidden, true, 'no command: no button');
  assert.strictEqual(p.d.body.lastElementChild, foot);
  p.send({ type: 'chat', chat: true });
  assert.strictEqual(foot.hidden, false);
  assert.strictEqual(footerAsk(p).title, "Open this email thread's Claude chat");
  // its icon is the one a new chat would open with (Sean, 2026-12-28); with none, a pill (Sean, 2026-12-10: "the Ask
  // links in the main tab, can we do pills?")
  const button = () => [footerAsk(p).className, footerAsk(p).textContent, [...footerAsk(p).children].map((i) => i.getAttribute('src'))];
  assert.deepStrictEqual(button(), ['link pill', 'Claude chat', []]);
  p.send({ type: 'chatIcon', icon: SPLASH }); p.send({ type: 'chatIcon', icon: CUBE });
  assert.deepStrictEqual(button(), ['link chaticon', '', [CUBE.light, CUBE.dark]], 'the last it was told');
  assert.ok(/\.link\.pill\s*\{[^}]*border-radius/.test(require('fs').readFileSync(require('path').join(__dirname, '..', 'media', 'thread.css'), 'utf8')), 'thread.css rounds it');
  footerAsk(p).dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  footerAsk(p).dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'openChat'), [{ type: 'openChat' }, { type: 'openChat' }]);
  const note = p.d.querySelector('.chatnote');
  assert.strictEqual(note.hidden, true);
  p.send({ type: 'chatNote', text: 'Its chat is open in the <b>acme</b> window.' });
  assert.strictEqual(note.textContent, 'Its chat is open in the <b>acme</b> window.');
  assert.strictEqual(note.querySelector('b'), null);
  assert.ok(foot.contains(note));
  p.send({ type: 'chat', chat: false });
  assert.strictEqual(foot.hidden, true);
});

test("a message's Ask: on each message, there while the footer's is; a click names the message; tooltip", () => {
  const p = page();
  p.send(thread([m('1'), m('2', { mine: true })]));
  const [a, b] = p.d.querySelectorAll('.messages .msg');
  assert.deepStrictEqual([askOf(a).textContent, askOf(a).hidden, askOf(b).hidden], ['Ask', true, true], 'no command: not there');
  p.send({ type: 'chat', chat: true });
  assert.deepStrictEqual([askOf(a).hidden, askOf(b).hidden], [false, false]);
  assert.strictEqual(askOf(a).title, "Ask about this email in this thread's Claude chat");
  askOf(b).click();
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'askMessage'), [{ type: 'askMessage', id: '2' }]);
  p.send(thread([m('1'), m('2'), m('3')]));
  assert.deepStrictEqual([...p.d.querySelectorAll('.messages .msg')].map((x) => askOf(x).hidden), [false, false, false], 'a new draw keeps it');
  assert.ok(/\.msg\s*\{[^}]*position:\s*relative/.test(CSS), 'the Ask sits at the message\'s top right');
  assert.ok(/\.msg > button\.ask[^{]*\{[^}]*position:\s*absolute/.test(CSS));
  assert.ok(/button\.ask\[hidden\][^{]*\{[^}]*display:\s*none/.test(CSS));
});

test("a message's notice goes under the message as text, for a message on the page", () => {
  const p = page();
  p.send(thread([m('1')]));
  p.send({ type: 'notice', id: '1', text: 'Its chat is open in the <b>acme</b> window. The line about this email is on the clipboard.' });
  const n = p.d.querySelector('.msg > .notice');
  assert.strictEqual(n.textContent, 'Its chat is open in the <b>acme</b> window. The line about this email is on the clipboard.');
  assert.strictEqual(n.querySelector('b'), null);
  p.send({ type: 'notice', id: 'nope', text: 'x' });
  assert.strictEqual(p.d.querySelectorAll('.notice').length, 1);
  assert.ok(/\.msg \.notice\s*\{[^}]*--vscode-descriptionForeground/.test(CSS));
});

test('Ask shows only once a thread is drawn: not on a tab still loading, nor one whose read failed', () => {
  const p = page();
  p.send({ type: 'chat', chat: true });
  assert.strictEqual(p.d.querySelector('.ask-footer').hidden, true, 'not read yet: no footer Ask');
  p.send({ type: 'failed', conversationId: 'conv-1' });
  assert.strictEqual(p.d.querySelector('.ask-footer').hidden, true, 'a failed read: none');
  p.send(thread([m('1')]));
  assert.strictEqual(p.d.querySelector('.ask-footer').hidden, false, 'the thread is drawn: there');
  assert.strictEqual(askOf(p.d.querySelector('.messages .msg')).hidden, false);
  const q = page();
  q.send(thread([m('1')]));
  q.send({ type: 'chat', chat: true });
  assert.strictEqual(q.d.querySelector('.ask-footer').hidden, false, 'the thread first, then the command');
});

// A finger can't hover (note 101, Buttons a finger can reach): a tap on a message shows its Ask as a hover does, until a
// tap elsewhere. jsdom has no PointerEvent: a pointerup with its pointerType set on it stands in for one.
function pointer(p, node, type, pointerType, x = 20, y = 20) {
  const e = new p.w.MouseEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y });
  Object.defineProperty(e, 'pointerType', { value: pointerType });
  node.dispatchEvent(e);
}
function tap(p, node, pointerType = 'touch') {
  pointer(p, node, 'pointerdown', pointerType);
  pointer(p, node, 'pointerup', pointerType);
}
const tappedOnes = (p) => [...p.d.querySelectorAll('.messages .msg')].map((x) => x.classList.contains('tapped'));

test("a tap on a message shows its Ask until a tap elsewhere, and a redraw keeps it", () => {
  const p = page();
  p.send(thread([m('1'), m('2'), m('3')]));
  p.send({ type: 'chat', chat: true });
  const [a, b] = p.d.querySelectorAll('.messages .msg');
  tap(p, b.querySelector('.body'));
  assert.deepStrictEqual(tappedOnes(p), [false, true, false], 'the message tapped, anywhere in it');
  tap(p, a.querySelector('.meta .sender'));
  assert.deepStrictEqual(tappedOnes(p), [true, false, false], 'another: that one only');
  p.send(thread([m('1'), m('2'), m('3'), m('4')]));
  assert.deepStrictEqual(tappedOnes(p), [true, false, false, false], 'the thread drawn again: still that one');
  tap(p, p.d.querySelector('.reply-text'));
  assert.deepStrictEqual(tappedOnes(p), [false, false, false, false], 'a tap elsewhere: none');
  tap(p, p.d.querySelectorAll('.messages .msg')[2], 'pen');
  assert.deepStrictEqual(tappedOnes(p), [false, false, true, false], "a pen's tap too");
  askOf(p.d.querySelectorAll('.messages .msg')[2]).click();
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'askMessage'), [{ type: 'askMessage', id: '3' }], 'its Ask, tapped then');
  assert.ok(/\.msg\.tapped > button\.ask[^{]*\{[^}]*display:\s*block/.test(CSS), 'shown as on hover');
});

test("a mouse's click marks no message, its hover shows the Ask; a click off the tapped one unmarks it", () => {
  const p = page();
  p.send(thread([m('1'), m('2')]));
  const [a, b] = p.d.querySelectorAll('.messages .msg');
  tap(p, a, 'mouse');
  assert.deepStrictEqual(tappedOnes(p), [false, false], 'a click: nothing marked');
  tap(p, a);
  tap(p, a.querySelector('.body'), 'mouse');
  assert.deepStrictEqual(tappedOnes(p), [true, false], 'a click on the tapped message: it stays');
  tap(p, b, 'mouse');
  assert.deepStrictEqual(tappedOnes(p), [false, false], 'a click off it: unmarked, and nothing else marked');
});

test('a finger dragged across a message, when nothing scrolls, is no tap: it marks nothing and unmarks nothing', () => {
  const p = page();
  p.send(thread([m('1'), m('2')]));
  const [a, b] = p.d.querySelectorAll('.messages .msg');
  pointer(p, b, 'pointerdown', 'touch', 20, 200); pointer(p, b, 'pointerup', 'touch', 20, 40);
  assert.deepStrictEqual(tappedOnes(p), [false, false], 'dragged on a message: not marked');
  tap(p, a);
  pointer(p, b, 'pointerdown', 'touch', 20, 200); pointer(p, b, 'pointerup', 'touch', 24, 195);
  assert.deepStrictEqual(tappedOnes(p), [false, true], 'a tap that moved a few pixels is still a tap');
  pointer(p, p.d.querySelector('.reply-text'), 'pointerdown', 'touch', 20, 400); pointer(p, p.d.querySelector('.reply-text'), 'pointerup', 'touch', 20, 300);
  assert.deepStrictEqual(tappedOnes(p), [false, true], 'dragged elsewhere: still marked');
});

test('a deleted or a junk email shows its mark beside its time', () => {
  const p = page();
  p.send(thread([m('1', { mark: 'Deleted' }), m('2')]));
  const [a, b] = p.d.querySelectorAll('.messages .msg');
  assert.strictEqual(a.querySelector('.meta .mark').textContent, 'Deleted');
  assert.strictEqual(b.querySelector('.mark'), null);
});

test('a thread with older emails says they are in Outlook, with Open in Outlook', () => {
  const p = page();
  p.send(thread([m('1')], { older: true }));
  const line = p.d.querySelector('.older');
  assert.strictEqual(line.hidden, false);
  assert.match(line.textContent, /^Older emails of this thread are in Outlook\./);
  p.posted.length = 0;
  line.querySelector('button').click();
  assert.deepStrictEqual(p.posted, [{ type: 'openOutlook' }]);
  p.send(thread([m('1')]));
  const none = p.d.querySelector('.older');
  assert.ok(!none || none.hidden, 'no line without older');
});

test('an avatar img (the host-given src) comes before the sender and before each To and CC person', () => {
  const p = page();
  p.send(thread([m('1', {
    to: ['Ben Carter', 'ops@example.com'], cc: ['Kim Lee'],
    fromFace: 'face:ana', toFaces: ['face:ben', 'face:ops'], ccFaces: ['face:kim'],
  })]));
  const msg = p.d.querySelector('.messages .msg');
  const meta = msg.querySelector('.meta');
  const first = meta.firstElementChild;
  assert.ok(first.matches('img.avatar'));
  assert.strictEqual(first.getAttribute('src'), 'face:ana');
  assert.ok(first.nextElementSibling.matches('.sender'));
  assert.deepStrictEqual([...msg.querySelectorAll('.to img.avatar')].map((i) => i.getAttribute('src')), ['face:ben', 'face:ops']);
  assert.deepStrictEqual([...msg.querySelectorAll('.cc img.avatar')].map((i) => i.getAttribute('src')), ['face:kim']);
  const img = msg.querySelector('.to img.avatar');
  assert.ok(img.nextSibling.textContent.startsWith('Ben Carter'));   // each before its name
  assert.strictEqual(msg.querySelector('.to').textContent, 'To: Ben Carter, ops@example.com');
  assert.strictEqual(msg.querySelector('.cc').textContent, 'CC: Kim Lee');
});

test('a thread posted again with a new src updates the avatar; no src draws no img', () => {
  const p = page();
  p.send(thread([m('1', { fromFace: 'face:a?v=1', toFaces: ['face:b'] })]));
  assert.strictEqual(p.d.querySelector('.meta img.avatar').getAttribute('src'), 'face:a?v=1');
  p.send(thread([m('1', { fromFace: 'face:a?v=2', toFaces: ['face:b'] })]));
  assert.strictEqual(p.d.querySelectorAll('.meta img.avatar').length, 1);
  assert.strictEqual(p.d.querySelector('.meta img.avatar').getAttribute('src'), 'face:a?v=2');
  p.send(thread([m('1')]));
  assert.strictEqual(p.d.querySelectorAll('img.avatar').length, 0);
});

test('the sender\'s photo is centered on the sender line, not hung below the name', () => {
  // the line is a flex row, where an img's vertical-align does nothing: without this, the name sat at the top of the
  // photo's 28px and the photo's middle was 6 to 8px below the name's (in Chrome, as VS Code draws it)
  assert.ok(/\.msg \.meta\s*\{[^}]*display:\s*flex[^}]*\}/.test(CSS), 'the sender line is a flex row');
  assert.ok(/\.msg \.meta\s*\{[^}]*align-items:\s*center/.test(CSS), 'centering the photo and the name');
});

// ---- as it's written (note 320): an email's HTML, in a box of its own
const msgs = (p) => [...p.d.querySelectorAll('.messages .msg')];
const emailOf = (p, i = 0) => msgs(p)[i].querySelector('.body.email');
const inside = (p, i = 0) => emailOf(p, i).shadowRoot;
const asked = (p, type) => p.posted.filter((x) => x.type === type);
const PNG_A = 'data:image/png;base64,QUFB', PNG_B = 'data:image/png;base64,QkJC';

test("an email with HTML shows as it's written, in a box of its own that a new read keeps", () => {
  const p = page();
  const html = '<table bgcolor="#464775"><tr><td style="color:#fff; padding:12px">Microsoft Teams</td></tr></table><p>Hi, <b>Ben</b></p>';
  p.send(thread([m('1', { html, segments: ['Microsoft Teams Hi, Ben'] })]));
  const box = emailOf(p);
  assert.ok(box, 'the body is the email box');
  assert.strictEqual(inside(p).querySelector('.email-root').textContent, 'Microsoft TeamsHi, Ben');
  assert.strictEqual(inside(p).querySelector('table').getAttribute('bgcolor'), '#464775');
  assert.deepStrictEqual([inside(p).querySelector('td').style.color, inside(p).querySelector('td').style.paddingTop], ['rgb(255, 255, 255)', '12px']);
  assert.strictEqual(inside(p).querySelector('link[rel=stylesheet]').getAttribute('href'), 'res:/media/emailHtml.css',
    "its own stylesheet, in its box: linked, as this page can't make it (jsdom)");
  assert.strictEqual(p.d.querySelector('.messages b'), null, "the email's markup is in its box, not on the page");
  p.send(thread([m('1', { html }), m('2')]));
  assert.strictEqual(emailOf(p), box, 'a new read keeps the box: it is not drawn again');
  p.send(thread([m('1', { html: '<p>Edited</p>' }), m('2')]));
  assert.notStrictEqual(emailOf(p), box, 'other HTML: a new box');
  assert.strictEqual(inside(p).querySelector('.email-root').textContent, 'Edited');
});

test("each box has its stylesheet before Chromium lays it out: one the page makes once of the host's text", () => {
  // a stylesheet linked in a box comes after the page has laid the box out, and Chromium lays all of it out again when
  // it comes, in the email's font: an email near its limits held the tab 2.5 s so, twice its time (note 320)
  const p = page({ sheets: true });
  p.send(thread([m('1', { html: '<p>One</p>' }), m('2', { html: '<p>Two</p>' })]));
  const boxes = [...p.d.querySelectorAll('.messages .msg .body.email')];
  assert.strictEqual(boxes.length, 2);
  assert.strictEqual(p.made.length, 1, 'made once, for all the boxes');
  assert.strictEqual(p.made[0].text, BOX_CSS, "of the host's text: the part's stylesheet");
  for (const b of boxes) {
    assert.deepStrictEqual(b.shadowRoot.adoptedStyleSheets, [p.made[0]]);
    assert.strictEqual(b.shadowRoot.querySelector('link'), null, 'no stylesheet to wait for');
  }
  // one the page can make, but with none of the rules (a policy that won't have them): the box links the part's
  const q = page({ sheets: 'empty' });
  q.send(thread([m('1', { html: '<p>One</p>' })]));
  assert.deepStrictEqual(emailOf(q).shadowRoot.adoptedStyleSheets, []);
  assert.strictEqual(inside(q).querySelector('link[rel=stylesheet]').getAttribute('href'), 'res:/media/emailHtml.css');
});

test('nothing in an email runs, and its links open through the host, once', () => {
  const p = page();
  const url = 'https://nam12.safelinks.protection.outlook.com/?url=x&data=05';
  p.send(thread([m('1', { html: `<script>alert(1)</script><div onclick="alert(2)">Hi</div><a href="${url.replace('&', '&amp;')}">Reply in <b>Teams</b></a>` })]));
  assert.strictEqual(inside(p).querySelector('script'), null);
  assert.strictEqual(inside(p).querySelector('[onclick]'), null);
  const a = inside(p).querySelector('a');
  assert.strictEqual(a.textContent, 'Reply in Teams');
  a.querySelector('b').click();
  assert.deepStrictEqual(asked(p, 'openLink'), [{ type: 'openLink', url, plain: true }]);
  assert.deepStrictEqual(p.opened, [], 'VS Code opens nothing of its own: the link has no href of its own');
});

test("an email the page can't rebuild shows its text, and the thread's other emails show as they are", () => {
  const p = page();
  const render = p.w.pigeonEmailHtml.render;
  p.w.pigeonEmailHtml.render = (tree, o) => { if (JSON.stringify(tree).includes('bad')) throw new p.w.TypeError('no'); return render(tree, o); };
  p.send(thread([m('1', { html: '<p>good</p>' }), m('2', { html: '<p>bad</p>', segments: ['bad as text'] }), m('3', { segments: ['text'] })]));
  assert.strictEqual(msgs(p).length, 3);
  assert.deepStrictEqual(bodies(p), ['', 'bad as text', 'text'], 'the box has its words in its own root; the others are text');
  assert.strictEqual(inside(p, 0).querySelector('.email-root').textContent, 'good');
});

test('an email whose HTML has nothing to show, or that has none, shows its text', () => {
  const p = page();
  p.send(thread([m('1', { html: '<div> &nbsp; </div>', segments: ['plain words'] }), m('2', { segments: ['no html'] }),
    m('3', { tree: 42, key: 'k', segments: ['odd'] }), m('4', { tree: treeOf('<p>no key</p>').tree, segments: ['no key'] })]));
  assert.deepStrictEqual(bodies(p), ['plain words', 'no html', 'odd', 'no key']);
  assert.strictEqual(p.d.querySelector('.body.email'), null);
});

test("an email whose HTML shows nothing, or can't be rebuilt, is built once: the next read shows its text without building it again", () => {
  // 47,000 empty paragraphs (a megabyte) took the page 0.3 s to build at each read, for nothing (the seventh review)
  const p = page();
  let built = 0;
  const render = p.w.pigeonEmailHtml.render;
  p.w.pigeonEmailHtml.render = (tree, o) => { built++; if (JSON.stringify(tree).includes('bad')) throw new p.w.TypeError('no'); return render(tree, o); };
  const t = thread([m('1', { html: '<p style="color: red"> </p>', segments: ['its text'] }), m('2', { html: '<p>bad</p>', segments: ['bad as text'] })]);
  p.send(t);
  p.send(t);
  assert.deepStrictEqual([bodies(p), built], [['its text', 'bad as text'], 2]);
  assert.deepStrictEqual(asked(p, 'asText'), [], 'the host is told of no limit: there was none');
  p.send(thread([m('1', { html: '<p>words now</p>', segments: ['its text'] }), m('2', { html: '<p>bad</p>', segments: ['bad as text'] })]));
  assert.strictEqual(built, 3, 'other HTML is built');
  assert.strictEqual(inside(p, 0).querySelector('.email-root').textContent, 'words now');
});

test("an email that would take Chromium too long to lay out shows its text: the page tells the host why, once, and doesn't build it again for the same HTML", () => {
  const p = page();
  const html = `<div dir="rtl">${'x<br>'.repeat(10001)}</div>`;
  p.send(thread([m('1', { html, segments: ['as text'] }), m('2', { html: '<p>fine</p>' })]));
  assert.deepStrictEqual(bodies(p), ['as text', '']);
  assert.strictEqual(inside(p, 1).querySelector('.email-root').textContent, 'fine');
  assert.deepStrictEqual(asked(p, 'asText'), [{ type: 'asText', why: 'rtl' }]);
  let built = 0;
  const render = p.w.pigeonEmailHtml.render;
  p.w.pigeonEmailHtml.render = (tree, o) => { built++; return render(tree, o); };
  p.send(thread([m('1', { html, segments: ['as text'] }), m('2', { html: '<p>fine</p>' })]));
  assert.deepStrictEqual([bodies(p), built, asked(p, 'asText').length], [['as text', ''], 0, 1]);
  p.send(thread([m('1', { html: '<p>edited</p>', segments: ['as text'] }), m('2', { html: '<p>fine</p>' })]));
  assert.strictEqual(built, 1, 'other HTML is built');
  assert.strictEqual(inside(p, 0).querySelector('.email-root').textContent, 'edited');
});

test("an email's text is laid out a hundred lines to a block: Chromium's time for one block of mixed directions grows with the square of its lines", () => {
  // 50,000 lines of Hebrew words in one block took it 2.7 s, and in blocks of 100 lines 0.08 s. A mark that ends a
  // paragraph shows as a line break, which it is (note 320)
  const p = page();
  const line = 'שלום x\n', text = line.repeat(250), cut = line.length * 120;
  const url = 'https://example.com/a';
  p.send(thread([m('1', { segments: [text.slice(0, cut), { text: 'link', url }, ' after\n', text.slice(cut), 'a\u{2029}b\u0085c\u001cd'] })]));
  const body = p.d.querySelector('.messages .body');
  assert.deepStrictEqual([...body.children].map((b) => [b.tagName, (b.textContent.match(/\n/g) || []).length]), [['DIV', 100], ['DIV', 100], ['DIV', 54]]);
  assert.strictEqual(body.textContent, `${text.slice(0, cut)}link after\n${text.slice(cut)}a\nb\nc\nd`);
  assert.ok(body.children[0].textContent.endsWith('\n') && body.children[1].textContent.endsWith('\n'), 'each block ends where a line does');
  body.querySelector('a').click();
  assert.deepStrictEqual(asked(p, 'openLink'), [{ type: 'openLink', url, plain: true }]);
});

test("an email's text is laid out 500 runs of right-to-left words to a block at most, a line cut where one ends: Chromium's time for one block grows with the square of its runs too", () => {
  // 25,000 Hebrew words on one line, each after a Latin one, took it 0.73 s in one block; Hebrew words with spaces and
  // stops between them are one run (note 320)
  const p = page();
  const line = 'a א '.repeat(1200), marks = 'a⁧b⁩'.repeat(300);   // a run each א, and each mark of an isolate
  p.send(thread([m('1', { segments: [line, '\n', marks] })]));
  const body = p.d.querySelector('.messages .body');
  const runs = (s) => (s.match(/[א⁧⁩]/g) || []).length;
  assert.deepStrictEqual([...body.children].map((b) => runs(b.textContent)), [500, 500, 500, 300]);
  assert.strictEqual(body.textContent, `${line}\n${marks}`);
  assert.ok(body.children[0].textContent.endsWith('א') && body.children[1].textContent.startsWith(' a א'), 'cut where a run ends');
  const q = page();
  q.send(thread([m('1', { segments: ['שלום, עולם. '.repeat(2000), 'a א '.repeat(498)] })]));
  assert.strictEqual(q.d.querySelector('.messages .body').children.length, 1, 'Hebrew words with spaces and stops between them: one run');
});

test("an email's lines of right-to-left words alone are each a line of a block too", () => {
  const p = page();
  p.send(thread([m('1', { segments: ['שלום\n'.repeat(250)] })]));
  const body = p.d.querySelector('.messages .body');
  assert.deepStrictEqual([...body.children].map((b) => (b.textContent.match(/\n/g) || []).length), [100, 100, 50]);
  assert.strictEqual(body.textContent, 'שלום\n'.repeat(250));
});

test("an email's text is laid out in pieces of at most 200 characters, each a text node of its own, cut where the email's HTML is: Chromium goes through a text's runs of one script or font again for each of its lines", () => {
  // one line of 200,000 "a中 " took it 59 s as one text, and 0.4 s as 2,000 text nodes (note 320)
  // each text node's words, | for an end to a stretch Chromium shapes in one go, and ^ for a place a line may break
  const nodes = (e) => [...e.childNodes].map((n) => (n.nodeType === 3 ? n.data : n.tagName === 'SPAN' && !n.firstChild && n.style.verticalAlign === 'top' ? '|'
    : n.tagName === 'WBR' ? '^' : '?'));
  const texts = (e) => [...e.childNodes].filter((n) => n.nodeType === 3);
  const samples = ['a中 '.repeat(1000), '中'.repeat(450), `${'a'.repeat(50)} ${'b'.repeat(250)}`, `a${'😀'.repeat(150)}`,
    `a${'👨‍👩‍👧'.repeat(50)}`, `x${'🇰🇷'.repeat(60)}`, `x${'é'.repeat(150)}`, `${'a'.repeat(160)} ́${'b'.repeat(100)}`,
    `e${'́'.repeat(500)} tail`, 'مرحبا '.repeat(700), '中1'.repeat(1500), 'م'.repeat(3000), '😀'.repeat(1500)];
  const words = ['က'.repeat(5000), 'กิ'.repeat(2500), '中，'.repeat(1500), 'ᠮ1'.repeat(1500), 'ក្'.repeat(1500),
    `${'a'.repeat(900)} ${'a'.repeat(1200)}`, `${'a'.repeat(199)}م`.repeat(15), `́${'a'.repeat(198)}\t`.repeat(15),
    'a‍'.repeat(1500)];
  for (const s of [...samples, ...words]) {
    const p = page();
    p.send(thread([m('1', { segments: [s] })]));
    const shown = nodes(p.d.querySelector('.messages .body').firstElementChild);
    const html = p.w.pigeonEmailHtml.render({ kids: [['p', [], [s]]] }, {}).root.querySelector('p');
    assert.ok(shown.length > 1, s.slice(0, 10));
    assert.deepStrictEqual(shown, nodes(html), s.slice(0, 10));
  }
  const k = page();
  k.send(thread([m('1', { segments: ['한국어 '.repeat(1000)] })]));
  assert.strictEqual(nodes(k.d.querySelector('.messages .body').firstElementChild).filter((n) => n === '|').length, 3, 'after each 1,000 characters');
  // a word that goes 1,000 characters with no space gets a place a line may break, as an email's does: 300,000 Myanmar
  // letters with no space took Chromium 39.9 s as an email's text (note 320)
  const placesIn = (s) => {
    const t = page();
    t.send(thread([m('1', { segments: [s] })]));
    return nodes(t.d.querySelector('.messages .body').firstElementChild).filter((n) => n === '^').length;
  };
  assert.strictEqual(placesIn('က'.repeat(5000)), 4);
  assert.strictEqual(placesIn(`${'a'.repeat(600)}\n${'a'.repeat(600)}`), 0, 'a line break starts a word');
  assert.strictEqual(placesIn('a '.repeat(3000)), 0);
  const across = page();
  across.send(thread([m('1', { segments: [`x ${'a'.repeat(150)}`, { text: 'a'.repeat(900), url: 'https://example.com/' }, 'a'.repeat(100)] })]));
  assert.strictEqual(nodes(across.d.querySelector('.messages .body').firstElementChild).filter((n) => n === '^').length, 1,
    "a word's letters after the space count, across a link");
  assert.strictEqual(placesIn('a‍'.repeat(1500)), 0, 'never next to a joiner');
  const syllable = page();
  syllable.send(thread([m('1', { segments: [`${'a'.repeat(999)}ᄀ`, { text: `ᅡ${'a'.repeat(400)}`, url: 'https://example.com/' }] })]));
  assert.strictEqual(syllable.d.querySelector('.messages .body a').firstChild.data, `ᅡ${'a'.repeat(199)}`,
    "never inside a character as the reader sees one: not between a syllable's parts, across a link");
  const cut = page();
  cut.send(thread([m('1', { segments: ['אa'.repeat(600)] })]));
  const cutBlocks = [...cut.d.querySelector('.messages .body').children];
  assert.strictEqual(cutBlocks.length, 2);
  assert.strictEqual(cutBlocks.flatMap(nodes).filter((n) => n === '^').length, 0, 'a block that ends inside a line ends its word');
  const p = page(), url = 'https://example.com/a';
  p.send(thread([m('1', { segments: [{ text: 'a中 '.repeat(1000), url }] })]));
  const a = p.d.querySelector('.messages .body a');
  assert.ok(texts(a).length > 10 && texts(a).every((n) => n.data.length <= 200) && nodes(a).includes('|'), "a link's words too");
  assert.ok(nodes(a).every((n) => n !== '?'));
  assert.strictEqual(a.textContent, 'a中 '.repeat(1000));
  const q = page();
  q.send(thread([m('1', { segments: ['a א '.repeat(1200)] })]));
  const blocks = [...q.d.querySelector('.messages .body').children];
  assert.deepStrictEqual(blocks.map((b) => texts(b).length), [10, 11, 5], 'and in a block that ends inside a line');
  assert.ok(blocks.every((b) => texts(b).every((n) => n.data.length <= 200)));
  assert.deepStrictEqual(blocks.map((b) => nodes(b).filter((n) => n === '|').length), [1, 1, 0], 'each block a stretch of its own');
});

test("an email's text that would take Chromium more than 1.2 s to lay out, in a tab as narrow as VS Code makes one, shows up to there, and a line says the rest is in Outlook", () => {
  // in a tab 220 px wide, Myanmar letters in words of 1,000 took it 9 µs each, and Latin words 0.2 µs a letter (note 320)
  const shown = (segments) => { const p = page(); p.send(thread([m('1', { segments })])); return p.d.querySelector('.messages .body'); };
  const REST = 'The rest of this email is too long to show here. Open in Outlook shows it.';
  const whole = shown(['က'.repeat(80000)]);
  assert.strictEqual(whole.textContent, 'က'.repeat(80000));
  assert.strictEqual(whole.querySelector('.rest'), null);
  const cut = shown(['က'.repeat(100000), 'after']);
  assert.strictEqual(cut.lastElementChild.className, 'rest');
  assert.strictEqual(cut.lastElementChild.textContent, REST);
  assert.ok(/\.msg \.body \.rest\s*\{[^}]*color:\s*var\(--vscode-descriptionForeground\)[^}]*white-space:\s*normal/.test(CSS),
    "the line is the tab's note, not the email's words");
  assert.strictEqual(cut.textContent, 'က'.repeat(85400) + REST, 'up to the piece that would pass it, and nothing after');
  assert.strictEqual(shown(['word '.repeat(200000)]).querySelector('.rest'), null, 'a megabyte of Latin words, whole');
  const link = shown(['က'.repeat(85000), { text: 'က'.repeat(2000), url: 'https://example.com/' }, 'after']);
  assert.deepStrictEqual([link.querySelector('a').textContent, link.lastElementChild.className], ['က'.repeat(400), 'rest'], "a link's words count too");
  // an email whose words would take too long to lay out as written shows its text, and the page says why
  const p = page();
  p.send(thread([m('1', { html: `<p>${'က'.repeat(12000)}</p>`, segments: ['as text'] })]));
  assert.deepStrictEqual([bodies(p), asked(p, 'asText')], [['as text'], [{ type: 'asText', why: 'words' }]]);
});

test("each link in an email's text counts to what laying the text out costs, as its words do: making one and laying it out took the page up to 9 µs", () => {
  // in a tab 220 px wide, links of a word each ("Picture", as the host names a picture's address) took the page 9 to
  // 12 µs each, of which the word 2.5: 240,000 of them 2.2 s (note 320)
  const shown = (segments) => { const p = page(); p.send(thread([m('1', { segments })])); return p.d.querySelector('.messages .body'); };
  const links = (n) => Array.from({ length: n }, () => [{ text: 'Picture', url: 'https://a.example/' }, ' ']).flat();
  const many = shown(links(240000));
  assert.strictEqual(many.lastElementChild.className, 'rest');
  const kept = many.querySelectorAll('a').length;
  assert.ok(kept > 90000 && kept < 100000, `up to where they would take too long: ${kept}`);
  assert.strictEqual(many.querySelectorAll('a')[kept - 1].textContent, 'Picture', 'the last of them whole');
  assert.strictEqual(shown(links(50000)).querySelector('.rest'), null, '50,000, whole');
  assert.strictEqual(shown(['Picture '.repeat(240000)]).querySelector('.rest'), null, 'the same words with no links, whole');
  // Chinese letters, 2 µs each, 10 µs short of what a text may cost: the link's 10 fit, and its word doesn't; 40 short,
  // both (its letters, going on from the Chinese word, 1.5 each)
  const link = { text: 'Picture', url: 'https://a.example/' };
  const none = shown(['中'.repeat(599995), link]);
  assert.deepStrictEqual([none.querySelectorAll('a').length, none.lastElementChild.className], [0, 'rest'], 'a link cut before its words: none');
  assert.strictEqual(shown(['中'.repeat(599980), link]).querySelector('a').textContent, 'Picture');
});

test("a text with a word the page may put no break in for a long way (a format character between each two letters) is cut sooner: Chromium's time for such a word grows with the square of its length", () => {
  // in a tab 220 px wide, 400,000 characters of Chinese and a word joiner by turns took Chromium 13.5 s, and 200,000
  // 3.4 s; of "a" and one 4.6 s and 1.2 s (note 320)
  const shown = (segments) => { const p = page(); p.send(thread([m('1', { segments })])); return p.d.querySelector('.messages .body'); };
  const REST = 'The rest of this email is too long to show here. Open in Outlook shows it.';
  const stuck = shown(['中⁠'.repeat(200000)]);
  assert.strictEqual(stuck.lastElementChild.className, 'rest');
  const kept = stuck.textContent.length - REST.length;
  assert.ok(kept > 30000 && kept < 40000, `up to where it would take too long: ${kept}`);
  assert.strictEqual(shown(['中'.repeat(400000)]).querySelector('.rest'), null, 'Chinese with no word joiner, whole');
  assert.strictEqual(shown([`${'中⁠'.repeat(1000)} `.repeat(200)]).querySelector('.rest'), null, 'with a space each 2,000');
  assert.strictEqual(shown(['a⁠'.repeat(200000)]).lastElementChild.className, 'rest', '"a" and a word joiner');
});

test("a read lays its emails out newest first while what they cost comes to at most 1.25 times what one may: a box past what's left shows as text, and so do the boxes before it; a text past it is cut, and the emails before it are left out, as older ones are", () => {
  // a thread of several emails, each near what one may cost, would keep the tab busy for all of them at each read
  const big = `<p>${'က'.repeat(7000)}</p>`;   // a box of load 0.7
  const p = page();
  const boxes = () => msgs(p).map((e) => !!e.querySelector('.body.email'));
  p.send(thread([m('1', { html: big, segments: ['one'] }), m('2', { html: big, segments: ['two'] }), m('3', { html: big, segments: ['three'] })]));
  assert.deepStrictEqual(boxes(), [false, false, true]);
  assert.deepStrictEqual(bodies(p).slice(0, 2), ['one', 'two']);
  assert.deepStrictEqual(asked(p, 'asText'), [], 'neither is past what one email may cost');
  assert.strictEqual(p.d.querySelector('.older').hidden, true);
  p.send(thread([m('1', { html: big, segments: ['one'] }), m('2', { html: '<p>small</p>', segments: ['two'] }), m('3', { html: big, segments: ['three'] })]));
  assert.deepStrictEqual(boxes(), [false, true, true], 'a box kept from the last read counts as it did');
  p.send(thread([m('1', { html: '<p>small</p>', segments: ['one'] }), m('2', { html: big, segments: ['two'] }), m('3', { html: big, segments: ['three'] })]));
  assert.deepStrictEqual(boxes(), [false, false, true], 'the boxes before one past the read show as text, however small');
  // texts: the newest of 50,000 Myanmar letters, 14 µs each in words of 1,000 (0.58), and the next cut at what's left
  const q = page();
  q.send(thread([m('a', { segments: ['old'] }), m('b', { segments: ['က'.repeat(100000)] }), m('c', { segments: ['က'.repeat(50000)] })]));
  const REST = 'The rest of this email is too long to show here. Open in Outlook shows it.';
  assert.deepStrictEqual(bodies(q), ['က'.repeat(56800) + REST, 'က'.repeat(50000)]);
  assert.deepStrictEqual(msgs(q).map((e) => e.dataset.id), ['b', 'c']);
  assert.strictEqual(q.d.querySelector('.older').hidden, false, 'and the line says the older emails are in Outlook');
});

test("an email of which what's left of the read would show none of its words is left out, as the older ones are", () => {
  const p = page();
  const loadOf = (html) => p.w.pigeonEmailHtml.render(treeOf(html).tree, {}).load;
  const big = `<p>${'က'.repeat(7000)}</p>`;
  // the next as many letters as leave a sliver of the read: less than its first 200 letters cost as text
  let lo = 1, hi = 12000;
  while (lo < hi) { const n = Math.ceil((lo + hi) / 2); if (loadOf(`<p>${'က'.repeat(n)}</p>`) <= 1.25 - loadOf(big) - 0.0005) lo = n; else hi = n - 1; }
  const left = 1.25 - loadOf(big) - loadOf(`<p>${'က'.repeat(lo)}</p>`);
  assert.ok(left > 0 && left < 0.0015, `a sliver: ${left}`);
  p.send(thread([m('1', { segments: ['က'.repeat(500)] }), m('2', { html: `<p>${'က'.repeat(lo)}</p>` }), m('3', { html: big })]));
  assert.deepStrictEqual(msgs(p).map((e) => e.dataset.id), ['2', '3']);
  assert.strictEqual(p.d.querySelector('.older').hidden, false);
  assert.strictEqual(p.d.querySelector('.messages .rest'), null, 'no "the rest" of none of it');
  // its first words a link after a space: the space and the link's own cost fit in the sliver, and its words don't
  const link = { text: 'က'.repeat(500), url: 'https://example.com/' };
  p.send(thread([m('1', { segments: [' ', link] }), m('2', { html: `<p>${'က'.repeat(lo)}</p>` }), m('3', { html: big })]));
  assert.deepStrictEqual(msgs(p).map((e) => e.dataset.id), ['2', '3'], 'a link');
  assert.strictEqual(p.d.querySelector('.messages .rest'), null);
});

test("an email whose box is past what's left of the read asks for none of its pictures: they're asked for once it shows", () => {
  // this page has no IntersectionObserver, so a box shown asks for its pictures at once
  const big = `<p>${'က'.repeat(7000)}</p>`;   // a box of load 0.7
  const p = page();
  p.send(thread([m('1', { html: `<img src="cid:ana@teams">${big}`, segments: ['one'] }), m('2', { html: big, segments: ['two'] })]));
  assert.deepStrictEqual(msgs(p).map((e) => !!e.querySelector('.body.email')), [false, true]);
  assert.deepStrictEqual(asked(p, 'pictures'), [], 'it shows as text');
  p.send(thread([m('1', { html: `<img src="cid:ana@teams">${big}`, segments: ['one'] })]));
  assert.ok(emailOf(p), 'alone, its box shows');
  assert.deepStrictEqual(asked(p, 'pictures'), [{ type: 'pictures', id: '1' }]);
});

test("the page's time building an email's box counts to what the read may cost, whatever the build gives: boxes quick to lay out but slow to build show newest first while it lasts", () => {
  // twelve reports of 12,000 rows, each built in 80 ms and then shown as text, held the tab 2.2 s (the seventh review)
  let now = 0;
  const p = page({ clock: () => now });
  const render = p.w.pigeonEmailHtml.render;
  let built = 0;
  p.w.pigeonEmailHtml.render = (tree, o) => { built++; now += 400; return render(tree, o); };   // each build takes 0.4 s
  const five = thread(['1', '2', '3', '4', '5'].map((id) => m(id, { html: `<p>${id}</p>`, segments: [`text ${id}`] })));
  p.send(five);
  // a read may spend 1.5 s: 5, 4 and 3 are built by 1.2 s; 2's build takes it past 1.5 s, and the emails before are left out
  assert.deepStrictEqual(msgs(p).map((e) => e.dataset.id), ['3', '4', '5']);
  assert.ok(msgs(p).every((e) => e.querySelector('.body.email')), 'each as written');
  assert.strictEqual(p.d.querySelector('.older').hidden, false, 'the line says the older emails are in Outlook');
  assert.strictEqual(built, 4);
  // at the next read the boxes built cost no building: all five show
  p.send(five);
  assert.deepStrictEqual(msgs(p).map((e) => [e.dataset.id, !!e.querySelector('.body.email')]), [['1', true], ['2', true], ['3', true], ['4', true], ['5', true]]);
  assert.strictEqual(built, 5);
  // an email built and shown as text (past its limits) costs its build too
  const q = page({ clock: () => now });
  const qRender = q.w.pigeonEmailHtml.render;
  q.w.pigeonEmailHtml.render = (tree, o) => { now += 700; return qRender(tree, o); };
  const over = `<div dir="rtl">${'x<br>'.repeat(10001)}</div>`;
  q.send(thread([m('a', { html: '<p>a</p>' }), m('b', { html: over, segments: ['b as text'] }), m('c', { html: over, segments: ['c as text'] })]));
  assert.deepStrictEqual([msgs(q).map((e) => e.dataset.id), bodies(q)], [['b', 'c'], ['b as text', 'c as text']]);
});

test("a build the read's time runs out in is stopped where it is: the email is left out with the older ones, and built at the next read", () => {
  let now = 0;
  const p = page({ clock: () => now });
  const render = p.w.pigeonEmailHtml.render;
  const until = [];
  // each build takes 0.5 s, and stops at the time it was given (emailHtml.js's render)
  p.w.pigeonEmailHtml.render = (tree, o) => { until.push(o.until); now += 500; return now >= o.until ? { stopped: true } : render(tree, o); };
  const four = thread(['1', '2', '3', '4'].map((id) => m(id, { html: `<p>${id}</p>`, segments: [`text ${id}`] })));
  p.send(four);
  // a build is given what one email may cost (1.2 s), and no more than what's left of the read (1.5 s): 4 is built by
  // 0.5 s and 3 by 1 s; 2's build is given till 1.5 s, when the read's time is up
  assert.deepStrictEqual(until.map(Math.round), [1200, 1500, 1500]);
  assert.deepStrictEqual(msgs(p).map((e) => e.dataset.id), ['3', '4']);
  assert.strictEqual(p.d.querySelector('.older').hidden, false);
  assert.deepStrictEqual(asked(p, 'asText'), [], 'its HTML is past no limit');
  p.send(four);
  assert.deepStrictEqual(msgs(p).map((e) => [e.dataset.id, !!e.querySelector('.body.email')]), [['1', true], ['2', true], ['3', true], ['4', true]]);
});

test("a build stopped at what one email may cost (1.2 s) shows the email's text, from then on, and the host is told why", () => {
  let now = 0;
  const p = page({ clock: () => now });
  const render = p.w.pigeonEmailHtml.render;
  const until = [];
  // each build would take 1.3 s, and is stopped at the time it was given
  p.w.pigeonEmailHtml.render = (tree, o) => {
    until.push(o.until);
    if (now + 1300 < o.until) { now += 1300; return render(tree, o); }
    now = o.until;
    return { stopped: true };
  };
  const two = thread([m('1', { html: '<p>1</p>', segments: ['text 1'] }), m('2', { html: '<p>2</p>', segments: ['text 2'] })]);
  p.send(two);
  // 2's build is stopped at 1.2 s: its text shows in what's left of the read; 1's build is given that, is stopped, and
  // 1 is left out
  assert.deepStrictEqual(until.map(Math.round), [1200, 1500]);
  assert.deepStrictEqual([msgs(p).map((e) => e.dataset.id), bodies(p)], [['2'], ['text 2']]);
  assert.strictEqual(p.d.querySelector('.older').hidden, false);
  assert.deepStrictEqual(asked(p, 'asText'), [{ type: 'asText', why: 'build' }]);
  // at the next read 2 isn't built again; 1 is given 1.2 s, and is stopped there too
  p.send(two);
  assert.deepStrictEqual(until.map(Math.round), [1200, 1500, 2700]);
  assert.deepStrictEqual([msgs(p).map((e) => e.dataset.id), bodies(p)], [['1', '2'], ['text 1', 'text 2']]);
  assert.strictEqual(asked(p, 'asText').length, 2);
});

test("a build that ran what one email may cost (1.2 s), whatever it was given, shows the email's text from then on: it isn't tried again", () => {
  // a selector that took Chromium longer than its count foretold ran a build given 1.14 s to 2.5 s, and the next read
  // gave it 1.2 s and ran it 2.5 s again (the third re-review of the seventh review)
  let now = 0;
  const p = page({ clock: () => now });
  const render = p.w.pigeonEmailHtml.render;
  let slow = 0;
  // y's build takes 0.3 s; x's runs 2.5 s, past the time it's given, and is stopped then, as a step begun runs to its end
  p.w.pigeonEmailHtml.render = (tree, o) => {
    if (JSON.stringify(tree).includes('["x"]')) { slow++; now += 2500; return { stopped: true }; }
    now += 300;
    return render(tree, o);
  };
  const x = m('x', { html: '<p>x</p>', segments: ['x as text'] }), y = m('y', { html: '<p>y</p>', segments: ['y as text'] });
  p.send(thread([x, y]));
  // y's build leaves a little less than one email's 1.2 s: x's build is given that, and runs 2.5 s; x is left out
  assert.deepStrictEqual(msgs(p).map((e) => e.dataset.id), ['y']);
  assert.deepStrictEqual(asked(p, 'asText'), [{ type: 'asText', why: 'build' }]);
  p.send(thread([x, y]));
  // a read could give it 1.2 s now: it isn't built again, and its text shows
  assert.deepStrictEqual(msgs(p).map((e) => [e.dataset.id, !!e.querySelector('.body.email')]), [['x', false], ['y', true]]);
  assert.deepStrictEqual(bodies(p).slice(0, 1), ['x as text']);
  assert.strictEqual(slow, 1);
});

test("a build stopped at the end of a read isn't tried again with little more time: the email's text shows in what's left, till a read can give it a quarter more", () => {
  // an older email built in 0.4 s behind a newer box of load 0.99 was left out at every read, and the emails before it
  // too (the re-review of the seventh review)
  let now = 0;
  const p = page({ clock: () => now });
  const render = p.w.pigeonEmailHtml.render;
  let slow = 0;
  // c's build takes 0.5 s, and stops at the time it was given; a's takes 60 ms, and its box is of load 0.9
  p.w.pigeonEmailHtml.render = (tree, o) => {
    const text = JSON.stringify(tree);
    if (text.includes('slow')) { slow++; now += 500; return now >= o.until ? { stopped: true } : render(tree, o); }
    if (text.includes('["a"]')) { now += 60; return { ...render(tree, o), load: 0.9 }; }
    return render(tree, o);
  };
  const o = m('o', { html: '<p>oldest</p>', segments: ['o as text'] }), c = m('c', { html: '<p>slow</p>', segments: ['c as text'] });
  const three = thread([o, c, m('a', { html: '<p>a</p>', segments: ['a as text'] })]);
  p.send(three);
  // a's build and box leave 0.3 of the read: c's build is given 0.36 s, and is stopped; c and o are left out
  assert.deepStrictEqual(msgs(p).map((e) => e.dataset.id), ['a']);
  p.send(three);
  // a's box costs no build now: c could be given 0.42 s, not a quarter more, and isn't built again; its text shows, and
  // o's, as the boxes before one that doesn't fit aren't built
  assert.deepStrictEqual(msgs(p).map((e) => [e.dataset.id, !!e.querySelector('.body.email')]), [['o', false], ['c', false], ['a', true]]);
  assert.deepStrictEqual(bodies(p).slice(0, 2), ['o as text', 'c as text']);
  assert.strictEqual(slow, 1);
  // with a gone, a read can give c 1.2 s: it is built, and o after it
  p.send(thread([o, c]));
  assert.deepStrictEqual(msgs(p).map((e) => [e.dataset.id, !!e.querySelector('.body.email')]), [['o', true], ['c', true]]);
});

test("a post names a tree the page was sent before by its key alone: the page builds the email from the one it kept", () => {
  // the host sends each tree once (src/thread.js _postView): the tab's copy of the trees in every post held it 2.1 s
  // for thirty reports (the re-review of the seventh review)
  let now = 0;
  const p = page({ clock: () => now });
  const render = p.w.pigeonEmailHtml.render;
  p.w.pigeonEmailHtml.render = (tree, o) => { now += 900; return now >= o.until ? { stopped: true } : render(tree, o); };
  const sent = (id) => m(id, { html: `<p>${id}</p>`, segments: [`text ${id}`] });
  const named = (id) => { const { tree, ...rest } = sent(id); return rest; };
  p.send(thread([sent('1'), sent('2')]));
  // 2 is built in 0.9 s; 1's build is given what's left, and is stopped: 1 is left out
  assert.deepStrictEqual(msgs(p).map((e) => e.dataset.id), ['2']);
  p.send(thread([named('1'), named('2')]));
  // 2's box is there; 1 is built from the tree it was sent before
  assert.deepStrictEqual(msgs(p).map((e) => [e.dataset.id, !!e.querySelector('.body.email')]), [['1', true], ['2', true]]);
});

test("the page keeps a tree for the HTML a post names its email by alone, and lets it go once a post doesn't name it so: the host sends it again", () => {
  let now = 0;
  const p = page({ clock: () => now });
  const render = p.w.pigeonEmailHtml.render;
  p.w.pigeonEmailHtml.render = (tree, o) => { now += 900; return now >= o.until ? { stopped: true } : render(tree, o); };
  const sent = (id) => m(id, { html: `<p>${id}</p>`, segments: [`text ${id}`] });
  const named = (id, over) => { const { tree, ...rest } = sent(id); return { ...rest, ...over }; };
  const shown = () => msgs(p).map((e) => [e.dataset.id, !!e.querySelector('.body.email')]);
  p.send(thread([sent('1'), sent('2')]));   // 2 is built; 1's build is stopped, and 1 left out: its tree is kept
  p.send(thread([named('1', { key: 'other HTML' }), named('2')]));
  assert.deepStrictEqual(shown(), [['1', false], ['2', true]], 'the tree kept is of other HTML: it is not built');
  p.send(thread([named('1'), named('2')]));
  assert.deepStrictEqual(shown(), [['1', false], ['2', true]], 'the post before named 1 by other HTML: its tree was let go');
  p.send(thread([sent('1'), named('2')]));
  assert.deepStrictEqual(shown(), [['1', true], ['2', true]], 'sent again, it is built');
});

test("a build stopped at the end of a read is tried again when a read can give it all one email may have, or its HTML is other", () => {
  let now = 0;
  // x's build takes 1.15 s, y's 0.4 s, x's edited HTML's 0.1 s, w's none, and its box is of load 0.45; each build stops
  // at the time it was given
  const timed = (pg) => {
    const render = pg.w.pigeonEmailHtml.render;
    pg.w.pigeonEmailHtml.render = (tree, o) => {
      const t = JSON.stringify(tree);
      now += t.includes('["y"]') ? 400 : t.includes('["x"]') ? 1150 : t.includes('edited') ? 100 : 0;
      if (now >= o.until) return { stopped: true };
      const r = render(tree, o);
      return t.includes('["w"]') ? { ...r, load: 0.45 } : r;
    };
    return pg;
  };
  const x = m('x', { html: '<p>x</p>', segments: ['x as text'] }), y = m('y', { html: '<p>y</p>', segments: ['y as text'] });
  const shown = (pg) => msgs(pg).map((e) => [e.dataset.id, !!e.querySelector('.body.email')]);
  const p = timed(page({ clock: () => now }));
  p.send(thread([x, y]));
  // y's build leaves 0.92 of the read: x's is given 1.1 s, and is stopped
  assert.deepStrictEqual(shown(p), [['y', true]]);
  p.send(thread([x, y]));
  // y's box costs no build now: x can be given 1.2 s, less than a quarter more, but all one email may have
  assert.deepStrictEqual(shown(p), [['x', true], ['y', true]]);
  // its HTML other (an edited draft), it is built in what's left, as any other: here 0.96 s, behind a newer box
  const q = timed(page({ clock: () => now }));
  q.send(thread([x, y]));
  assert.deepStrictEqual(shown(q), [['y', true]]);
  q.send(thread([m('x', { html: '<p>x, edited</p>', segments: ['x as text'] }), y, m('w', { html: '<p>w</p>' })]));
  assert.deepStrictEqual(shown(q), [['x', true], ['y', true], ['w', true]]);
});

test("a build stopped at the end of a read is tried again when a read can give it a quarter more time; once built, its box shows in what any read has left", () => {
  let now = 0;
  const p = page({ clock: () => now });
  const render = p.w.pigeonEmailHtml.render;
  // z's build takes 0.65 s, b's 0.2 s and its box is of load 0.6; c's takes none, of load 0.15; each build stops at the
  // time it was given
  p.w.pigeonEmailHtml.render = (tree, o) => {
    const t = JSON.stringify(tree);
    now += t.includes('["z"]') ? 650 : t.includes('["b"]') ? 200 : 0;
    if (now >= o.until) return { stopped: true };
    const r = render(tree, o);
    return t.includes('["b"]') ? { ...r, load: 0.6 } : t.includes('["c"]') ? { ...r, load: 0.15 } : r;
  };
  const z = m('z', { html: '<p>z</p>', segments: ['z as text'] }), b = m('b', { html: '<p>b</p>' }), c = m('c', { html: '<p>c</p>' });
  const shown = () => msgs(p).map((e) => [e.dataset.id, !!e.querySelector('.body.email')]);
  p.send(thread([z, b]));
  // b's build and box leave 0.48 of the read: z's build is given 0.58 s, and is stopped
  assert.deepStrictEqual(shown(), [['b', true]]);
  p.send(thread([z, b]));
  // b's box costs no build now: z can be given 0.78 s, more than a quarter more, and it is built
  assert.deepStrictEqual(shown(), [['z', true], ['b', true]]);
  p.send(thread([z, b, c]));
  // with c, z could be given 0.6 s: its box is built, and costs no build
  assert.deepStrictEqual(shown(), [['z', true], ['b', true], ['c', true]]);
});

test("the page counts what an email's text costs as emailHtml.js counts an email's words: its kinds and its count are that file's, line for line", () => {
  // the page shows an email's text whether emailHtml.js loaded or not, so it has a copy of its own
  const END = '    return cost;\n  }\n';
  const shared = (script) => {
    const from = script.indexOf('  const LATIN = 0'), to = script.indexOf(END, from);
    assert.ok(from > 0 && to > from, 'the kinds, and costOf after them');
    return script.slice(from, to + END.length);
  };
  assert.ok(/function kindOf[\s\S]*function costOf/.test(shared(SCRIPT)));
  assert.strictEqual(shared(SCRIPT), shared(EMAIL_SCRIPT));
});

test('pictures sent with an email: asked for once, and filled from what the host sends', () => {
  const p = page();
  const html = '<img src="cid:ana@teams" alt="Ana"><img src="cid:BEN@TEAMS" alt="Ben"><img src="cid:kim@teams" alt="Kim"><img src="cid:lee@teams" alt="Lee">';
  const read = () => p.send(thread([m('1', { html }), m('2', { html: '<p>no pictures</p>' })]));
  read(); read();
  assert.deepStrictEqual(asked(p, 'pictures'), [{ type: 'pictures', id: '1' }], 'once, and only for an email with such pictures');
  p.send({ type: 'pictures', id: '1', pictures: { 'ana@teams': PNG_A, 'ben@teams': PNG_B, 'kim@teams': 'data:text/html;base64,PHA+', 'lee@teams': 'https://evil.example/x.png' } });
  const srcs = () => [...inside(p).querySelectorAll('img')].map((i) => i.getAttribute('src'));
  assert.deepStrictEqual(srcs(), [PNG_A, PNG_B, null, null], 'by Content-ID, in any case; only a picture');
  read();
  assert.deepStrictEqual(srcs(), [PNG_A, PNG_B, null, null], 'a new read keeps them');
  p.send(thread([m('1', { html: html + '<p>edited</p>' }), m('2', { html: '<p>no pictures</p>' })]));
  assert.deepStrictEqual(srcs(), [PNG_A, PNG_B, null, null], 'and so does a box drawn again for other HTML');
  assert.strictEqual(asked(p, 'pictures').length, 1, 'without asking again');
  p.send({ type: 'pictures', id: '9', pictures: { 'ana@teams': PNG_B } });
  assert.deepStrictEqual(srcs(), [PNG_A, PNG_B, null, null], "another email's pictures are its own");
});

test("an email's pictures are asked for as it scrolls into view", () => {
  const p = page({ io: true });
  p.send(thread([m('1', { html: '<img src="cid:a@x">' }), m('2', { html: '<p>none</p>' })]));
  assert.deepStrictEqual(asked(p, 'pictures'), [], 'not yet: out of view');
  assert.strictEqual(p.watching.options().root, p.d.querySelector('.messages'));
  assert.ok(!p.watching.watched.has(emailOf(p, 1)), 'an email with no such pictures is not watched');
  p.watching.show(emailOf(p, 0));
  assert.deepStrictEqual(asked(p, 'pictures'), [{ type: 'pictures', id: '1' }]);
  assert.ok(!p.watching.watched.has(emailOf(p, 0)), 'and is watched no more');
});

test("pictures the host couldn't read are asked for again at the next read, not before; once come, never again", () => {
  const p = page({ io: true });
  const read = () => p.send(thread([m('1', { html: '<img src="cid:a@x">' })]));
  read();
  p.watching.show(emailOf(p));
  assert.strictEqual(asked(p, 'pictures').length, 1);
  p.send({ type: 'pictures', id: '1', failed: true });
  assert.strictEqual(asked(p, 'pictures').length, 1, 'not at once');
  assert.ok(!p.watching.watched.has(emailOf(p)));
  read();
  assert.ok(p.watching.watched.has(emailOf(p)), 'the next read watches its box again');
  p.watching.show(emailOf(p));
  assert.deepStrictEqual(asked(p, 'pictures'), [{ type: 'pictures', id: '1' }, { type: 'pictures', id: '1' }], 'and asks once it is in view');
  p.send({ type: 'pictures', id: '1', pictures: { 'a@x': PNG_A } });
  assert.strictEqual(inside(p).querySelector('img').getAttribute('src'), PNG_A);
  read();
  assert.ok(!p.watching.watched.has(emailOf(p)), 'come: a read watches it no more');
  assert.strictEqual(asked(p, 'pictures').length, 2);
  // with no IntersectionObserver, the next read asks at once
  const q = page();
  const again = () => q.send(thread([m('1', { html: '<img src="cid:a@x">' })]));
  again();
  q.send({ type: 'pictures', id: '1', failed: true });
  assert.strictEqual(asked(q, 'pictures').length, 1);
  again();
  assert.strictEqual(asked(q, 'pictures').length, 2);
  again();
  assert.strictEqual(asked(q, 'pictures').length, 2, 'asked, not yet answered: not asked again');
});

test('Show pictures: on an email with web pictures; its click asks for each once and fills them, in that email', () => {
  const p = page();
  const logo = 'https://p.example/logo.png', photo = 'https://p.example/photo.jpg', odd = 'https://p.example/odd.svg';
  const html = `<img src="${logo}" alt="Logo"><img src="${photo}" alt="Photo"><img src="${logo}" alt="Logo again"><img src="${odd}" alt="Odd">`;
  const read = () => p.send(thread([m('1', { html }), m('2', { html: `<img src="${logo}">` }), m('3', { html: '<p>words only</p>' })]));
  read();
  const show = (i) => msgs(p)[i].querySelector('.meta button.show-pictures');
  assert.ok(show(0) && show(1));
  assert.strictEqual(show(2), null, 'none without web pictures');
  assert.strictEqual(show(0).textContent, 'Show pictures');
  assert.strictEqual(show(0).title, "Load this email's pictures from the web. The sender may learn you opened it.");
  assert.deepStrictEqual(asked(p, 'webPicture'), [], 'nothing loads before the click');
  show(0).click();
  assert.deepStrictEqual(asked(p, 'webPicture'), [logo, photo, odd].map((url) => ({ type: 'webPicture', id: '1', url })));
  assert.strictEqual(show(0), null, 'the button goes once clicked');
  p.send({ type: 'webPicture', id: '1', url: logo, src: PNG_A });
  p.send({ type: 'webPicture', id: '1', url: photo, failed: true });
  p.send({ type: 'webPicture', id: '1', url: odd, src: 'data:image/svg+xml;base64,PHN2Zz4=' });
  const srcs = (i) => [...inside(p, i).querySelectorAll('img')].map((x) => x.getAttribute('src'));
  assert.deepStrictEqual(srcs(0), [PNG_A, null, PNG_A, null], 'each of its own; a failed one or one not a picture stays empty');
  assert.deepStrictEqual(srcs(1), [null], "another email's picture waits for its own click");
  read();
  assert.deepStrictEqual([srcs(0), show(0)], [[PNG_A, null, PNG_A, null], null], 'a new read keeps them, with no button');
  p.send(thread([m('1', { html: html + '<p>edited</p>' }), m('2', { html: `<img src="${logo}">` }), m('3', { html: '<p>words only</p>' })]));
  assert.deepStrictEqual([srcs(0), show(0)], [[PNG_A, null, PNG_A, null], null], 'and so does a box drawn again for other HTML');
  read();
  show(1).click();
  assert.deepStrictEqual(srcs(1), [PNG_A], 'fetched already: shown at once');
  assert.strictEqual(asked(p, 'webPicture').length, 3, 'and not asked for again');
});

test("an email's box that grows as its pictures come keeps a reader at the bottom there, and leaves one who scrolled up where he is", () => {
  const p = page({ sizes: true });
  const list = p.d.querySelector('.messages');
  let height = 900;
  Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => height });
  Object.defineProperty(list, 'clientHeight', { configurable: true, get: () => 300 });
  const scrolled = (top) => { list.scrollTop = top; list.dispatchEvent(new p.w.Event('scroll')); };   // as he scrolls
  p.send(thread([m('1'), m('2', { html: '<img src="cid:a@x"><p>Hi</p>' })]));
  assert.strictEqual(list.scrollTop, 900);
  const box = emailOf(p, 1);
  assert.ok(box && p.sizing.watched.has(box), "the email's box is watched for its size");
  height = 1300; p.sizing.grow(box);   // its pictures came
  assert.strictEqual(list.scrollTop, 1300, 'at the bottom: still there');
  scrolled(200);
  height = 1600; p.sizing.grow(box);
  assert.strictEqual(list.scrollTop, 200, 'scrolled up: where he was');
  scrolled(1300);   // back at the bottom
  height = 1700; p.sizing.grow(box);
  assert.strictEqual(list.scrollTop, 1700);
  p.send(thread([m('1'), m('2', { html: '<p>Edited</p>' })]));
  assert.ok(!p.sizing.watched.has(box) && p.sizing.watched.has(emailOf(p, 1)), 'a box drawn again is watched in its place');
});

test("a reader at the bottom stays there when a box grows again before the page's own scroll is told", () => {
  // A browser tells a scroll at the next frame, before that frame's sizes: by then a second picture may have grown the
  // box, and the page's scroll to the bottom no longer looks like the bottom. The list here keeps a browser's order.
  const p = page({ sizes: true });
  const list = p.d.querySelector('.messages');
  let height = 900, top = 0;
  const told = [];   // scrolls the browser tells at the next frame
  Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => height });
  Object.defineProperty(list, 'clientHeight', { configurable: true, get: () => 300 });
  Object.defineProperty(list, 'scrollTop', { configurable: true, get: () => top,
    set: (v) => { const was = top; top = Math.max(0, Math.min(v, height - 300)); if (top !== was) told.push(1); } });
  const frame = (grown) => {   // the next frame: its scrolls told first, then its sizes
    while (told.length) { told.pop(); list.dispatchEvent(new p.w.Event('scroll')); }
    if (grown) p.sizing.grow(grown);
  };
  const scrolled = (to) => { top = to; told.push(1); frame(); };   // as he scrolls
  p.send(thread([m('1', { html: '<img src="cid:a@x"><img src="cid:b@x"><p>Hi</p>' })]));
  const box = emailOf(p, 0);
  frame();
  assert.strictEqual(top, 600, 'at the bottom after the read');
  height = 1300; frame(box);   // the first picture came
  assert.strictEqual(top, 1000, 'still at the bottom');
  height = 1700; frame(box);   // the second came before the next frame
  assert.strictEqual(top, 1400, 'and still there after the second');
  scrolled(500);
  scrolled(1400);   // back at the bottom, just where the page last put him
  height = 2000; frame(box);
  assert.strictEqual(top, 1700, 'one who scrolled back to the bottom is followed again');
  scrolled(500);
  height = 2100; frame(box);
  assert.strictEqual(top, 500, 'one who scrolled up is left where he is');
});

test("Show pictures asks for an email's first 100 web pictures, no more", () => {
  const p = page();
  const urls = Array.from({ length: 150 }, (_, i) => `https://p.example/${i}.png`);
  p.send(thread([m('1', { html: urls.map((u) => `<img src="${u}">`).join('') })]));
  msgs(p)[0].querySelector('.meta button.show-pictures').click();
  assert.deepStrictEqual(asked(p, 'webPicture').map((x) => x.url), urls.slice(0, 100));
});

test("the email's box is light whatever the theme, and lays the email out as it's written", () => {
  assert.ok(/\.msg \.body\.email\s*\{[^}]*background:\s*#fff/.test(CSS), 'a light box');
  assert.ok(/\.msg \.body\.email\s*\{[^}]*white-space:\s*normal/.test(CSS), "not the text bodies' pre-wrap");
  assert.ok(/\.msg \.body\.email\s*\{[^}]*overflow-x:\s*auto/.test(CSS), 'a wide email scrolls in its box');
  assert.ok(/\.msg \.body\.email\s*\{[^}]*contain:\s*paint/.test(CSS), 'nothing in it paints outside its box');
  assert.ok(/\.msg \.body\.email\s*\{[^}]*overflow-wrap:\s*break-word/.test(CSS), 'a long address breaks rather than widening the box');
  const inner = fs.readFileSync(path.join(__dirname, '..', 'media', 'emailHtml.css'), 'utf8');
  assert.ok(/\.email-root\s*\{[^}]*color:\s*#000/.test(inner), 'black words on white, as a mail reader shows them');
  assert.ok(/\.email-root\s*\{[^}]*line-height:\s*normal/.test(inner), "not the tab's line height");
  assert.ok(/\.email-root\s*\{[^}]*overflow-wrap:\s*break-word/.test(inner), 'a long address breaks, as a mail reader breaks it');
});
