'use strict';
// A conversation tab's page script, run in jsdom with a fake acquireVsCodeApi.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { JSDOM } = require('jsdom');

const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'media', 'conversation.js'), 'utf8');
const KEPT = fs.readFileSync(path.join(__dirname, '..', 'media', 'keptPage.js'), 'utf8');   // loaded before the page script
const PASTED = fs.readFileSync(path.join(__dirname, '..', 'media', 'pastedImage.js'), 'utf8');   // and this one
const LINKS = fs.readFileSync(path.join(__dirname, '..', 'src', 'jiraLinks.js'), 'utf8');   // the host inlines it before the page script
const ICON = fs.readFileSync(path.join(__dirname, '..', 'src', 'chatIcon.js'), 'utf8');   // and this one
const { SPLASH, CUBE } = require('../../../test/chatIconOffer');
const CSS =fs.readFileSync(path.join(__dirname, '..', 'media', 'conversation.css'), 'utf8');

// VS Code's own handling of a click in a webview, as 1.148 has it (webview/browser/pre/index.html, handleInnerClick): on
// the page's window, after the page's own handlers, it opens any link clicked whose href isn't "#", whether or not the
// page prevented the default, and in a trusted workspace without asking. Every page here has it, as in VS Code.
function vscodeOpens(w) {
  const opened = [];
  w.addEventListener('click', (e) => {
    for (const n of e.composedPath()) {
      if (n.tagName && n.tagName.toLowerCase() === 'a' && n.href) { if (n.getAttribute('href') !== '#') opened.push(n.href); e.preventDefault(); return; }
    }
  });
  return opened;
}

/** Sends a page the host's messages. What a listener of the page's own throws, jsdom would only print: it is thrown here. */
function sendTo(w) {
  const threw = []; w.addEventListener('error', (e) => threw.push(e.error));
  return (data) => { w.dispatchEvent(new w.MessageEvent('message', { data })); if (threw.length) throw threw[0]; };
}

/** The page as the host makes it, its tab's title and its workspace's word (`here`) on the body. `state`: what VS Code kept
 *  for it over a reload; `storage` and `shared`: what the window, and every window, keeps for its pages, refused without;
 *  `keyboard`: it has the focus as it loads. */
function page({ state, tab = 'Teams', here = 'w1', storage, shared, keyboard } = {}) {
  const dom = new JSDOM(`<!doctype html><body data-kind="chirp.conversation" data-tab="${tab}" data-here="${here}"></body>`, { runScripts: 'outside-only' });
  const w = dom.window, posted = []; let saved = state;
  if (storage) Object.defineProperty(w, 'sessionStorage', { configurable: true, value: storage });
  if (shared) Object.defineProperty(w, 'localStorage', { configurable: true, value: shared });
  if (keyboard) w.document.hasFocus = () => true;
  const opened = vscodeOpens(w);
  w.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))), getState: () => saved, setState: (s) => { saved = s; } });
  w.eval(LINKS); w.eval(ICON); w.eval(KEPT); w.eval(PASTED); w.eval(SCRIPT);
  const send = sendTo(w);
  return { w, d: w.document, posted, send, saved: () => saved, opened };
}
const m = (id, o) => Object.assign({ id, from: 'Ben Doe', mine: false, time: '2026-11-18T15:52:00Z', html: 'hi', reactions: [], attachments: [] }, o);
const INIT = { type: 'init', ref: { kind: 'chat', id: 'c1' }, title: 'Design Team Chat', members: ['Sean Ahn', 'Mia Torres'], kind: 'chat' };

test('init: header, saved state, ready posted first', () => {
  const p = page();
  assert.deepStrictEqual(p.posted[0], { type: 'ready' });
  p.send(INIT);
  assert.strictEqual(p.d.querySelector('.header .title').textContent, 'Design Team Chat');
  assert.strictEqual(p.d.querySelector('.header .members').textContent, 'Sean Ahn, Mia Torres');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.saved())), { ref: { kind: 'chat', id: 'c1' } });
});

// what the host marks a chat read by beside VS Code's word on its window's focus, which can stay wrong (note 620)
test('the page says when it has the keyboard and when it loses it, and as it loads, after ready, when it has it by then', () => {
  const said = (p) => p.posted.filter((x) => x.type === 'focus').map((x) => x.on);
  const p = page();
  assert.deepStrictEqual(said(p), []);
  for (const type of ['focus', 'blur', 'focus']) p.w.dispatchEvent(new p.w.FocusEvent(type));
  assert.deepStrictEqual(said(p), [true, false, true]);
  mainBox(p).dispatchEvent(new p.w.FocusEvent('blur'));
  assert.deepStrictEqual(said(p), [true, false, true], 'from one of its boxes to another is no change');
  assert.deepStrictEqual(page({ keyboard: true }).posted, [{ type: 'ready' }, { type: 'focus', on: true }]);
});

test('renders oldest first and own on the right', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, more: true, messages: [m('1', { html: 'first' }), m('2', { html: 'second', mine: true, from: 'Sean Ahn' })] });
  const msgs = [...p.d.querySelectorAll('.messages .msg')];
  assert.deepStrictEqual(msgs.map((x) => x.querySelector('.body').textContent), ['first', 'second']);
  assert.deepStrictEqual(msgs.map((x) => x.classList.contains('mine')), [false, true]);
  assert.strictEqual(msgs[0].querySelector('.sender').textContent, 'Ben Doe');
  assert.ok(msgs[0].querySelector('.time').textContent.length > 0);
  p.send({ type: 'messages', messages: [m('3', { html: 'third' })] });
  assert.deepStrictEqual([...p.d.querySelectorAll('.messages .msg .body')].map((x) => x.textContent), ['first', 'second', 'third'], 'new messages append');
  p.send({ type: 'messages', messages: [m('2', { html: 'second, edited', mine: true })] });
  assert.deepStrictEqual([...p.d.querySelectorAll('.messages .msg .body')].map((x) => x.textContent), ['first', 'second, edited', 'third'], 'a known id is replaced in place');
});

test('sanitizes hostile html', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: '<p>Hi <at id="0">Sean Ahn</at></p><img src=x onerror="window.pwned=1"><script>window.pwned=2</script><a href="javascript:window.pwned=3">bad</a><a href="https://example.com/x" onclick="x()">good</a><div onclick="window.pwned=4" style="color:red">d</div><iframe src="https://x"></iframe>' })] });
  const body = p.d.querySelector('.msg .body');
  assert.strictEqual(p.w.pwned, undefined);
  assert.strictEqual(body.querySelector('script, iframe, img'), null);
  assert.strictEqual(body.querySelectorAll('[onclick], [onerror], [style]').length, 0);
  assert.deepStrictEqual([...body.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]), [['bad', null], ['good', 'https://example.com/x']]);
  const mention = body.querySelector('span.mention');
  assert.strictEqual(mention.textContent, 'Sean Ahn');
  assert.ok(body.textContent.includes('[image]'));
  assert.ok(!body.textContent.includes('pwned=2'), 'script text is dropped');
});

// 2026-12-05: "when i click a link, the page shows up in my external browser. but, meanwhile, it shows the dialog to
// confirm to open it": the host opened it a second time, with openExternal, which asks first for a domain VS Code
// doesn't trust; then "make attachment links open without the dialog too"
test('a link in a message, or an attachment, opens once, by VS Code; for an attachment the host only says so', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: '<a href="https://example.com/a">a</a>', attachments: [{ name: 'deck.pptx', url: 'https://contoso.sharepoint.com/deck.pptx' }] })] });
  p.d.querySelector('.body a').dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepStrictEqual([p.opened, p.posted.filter((x) => x.type === 'link')], [['https://example.com/a'], []], 'VS Code opens it; the host is not asked to as well');
  p.d.querySelector('.attachments a').dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepStrictEqual([p.opened, p.posted.filter((x) => x.type === 'link' || x.type === 'opening')], [['https://example.com/a', 'https://contoso.sharepoint.com/deck.pptx'], [{ type: 'opening', attachment: 'deck.pptx' }]], 'an attachment too: the host only says it is one');
  assert.strictEqual(p.d.querySelector('.attachments a').textContent, 'deck.pptx');
});

test('an attachment whose address is not https is its name, not a link', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { attachments: [{ name: 'run.sh', url: 'file:///etc/passwd' }, { name: 'plain', url: 'http://example.com/x' }, { name: 'none' }] })] });
  const links = [...p.d.querySelectorAll('.attachments a')];
  assert.deepStrictEqual(links.map((a) => [a.textContent, a.getAttribute('href')]), [['run.sh', null], ['plain', null], ['none', null]]);
  for (const a of links) a.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepStrictEqual([p.opened, p.posted.filter((x) => x.type === 'link' || x.type === 'opening')], [[], []], 'nothing opens, and nothing is said');
});

test('reactions show as emoji with counts', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { reactions: [{ emoji: '❤️', count: 2 }, { emoji: '👍', count: 1 }] })] });
  assert.deepStrictEqual([...p.d.querySelectorAll('.reactions .reaction')].map((r) => r.textContent), ['❤️ 2', '👍 1']);
});

test('a reaction has no fill: its count dimmer, a faint background on hover, mine outlined', () => {
  const rule = (sel) => { const r = CSS.match(new RegExp(sel + '\\s*\\{([^}]*)\\}')); return r ? r[1] : ''; };
  const chip = rule('\\.msg \\.reaction'), mine = rule('\\.msg \\.reaction\\.mine'), hover = rule('\\.msg \\.reaction:hover');
  assert.match(chip, /background:\s*none/, 'no fill');
  assert.match(chip, /color:\s*var\(--vscode-descriptionForeground\)/, 'the count dimmer; an emoji keeps its own colors');
  assert.ok(!/\.reaction[^{]*\{[^}]*--vscode-badge-/.test(CSS), 'not drawn in the badge colors');
  assert.match(mine, /border-color:\s*var\(--vscode-focusBorder\)/, 'mine outlined');
  assert.ok(!/background/.test(mine), 'mine outlined, not filled');
  assert.match(hover, /background:\s*var\(--vscode-toolbar-hoverBackground\)/, 'a faint background on hover');
  assert.ok(!/border-color/.test(hover), "a hover doesn't look like mine");
});

// 2026-12-30: "so rendering table in our teams tab is broken": its cells ran together as one paragraph (note 310)
test('a table in a message is drawn as one, its cells through the same list of tags', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: `<p>Two trees:</p>
<table border="9" onclick="window.pwned=1" style="width:9000px"><caption>Trees</caption><colgroup><col></colgroup><thead><tr><th>Tree</th><th colspan="2" rowspan="1">Oak</th></tr></thead>
<tbody class="x"><tr bgcolor="red"><td rowspan="2" onclick="x()"><b>Height</b></td><td>12 m<script>window.pwned=2</script></td><td><a href="https://example.com/x">here</a> <a href="javascript:1">bad</a></td></tr>
<tr><td colspan="99999999">a</td><td colspan="0" rowspan="-1">b</td></tr></tbody><tfoot><tr><td colspan="x">end</td></tr></tfoot></table>` })] });
  const table = p.d.querySelector('.msg .body > .table > table');
  assert.deepStrictEqual([...table.rows].map((r) => [...r.cells].map((c) => `${c.tagName} ${c.textContent}`)),
    [['TH Tree', 'TH Oak'], ['TD Height', 'TD 12 m', 'TD here bad'], ['TD a', 'TD b'], ['TD end']]);
  assert.deepStrictEqual([!!table.tHead, table.tBodies.length, !!table.tFoot, table.caption.textContent], [true, 1, true, 'Trees']);
  // merged cells stay merged, within bounds; no other attribute comes along
  const attributes = [...p.d.querySelectorAll('.msg .body .table, .msg .body .table *')].flatMap((x) => [...x.attributes].map((a) => `${x.tagName} ${a.name}=${a.value}`));
  assert.deepStrictEqual(attributes, ['DIV class=table', 'TH colspan=2', 'TH rowspan=1', 'TD rowspan=2', 'A href=https://example.com/x', 'TD colspan=1000']);
  assert.strictEqual(p.w.pwned, undefined);
});
test('a table: thin borders, words kept whole, a wide one scrolls in itself; a long one waits behind Show more', () => {
  const p = page(); p.send(INIT);
  // as Teams keeps one: a line break between any two tags, which is no line of the message
  const rows = (n) => `<table>\n<tbody>\n${'<tr>\n<td>a</td>\n<td>b</td>\n</tr>\n'.repeat(n)}</tbody>\n</table>`;
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: rows(6) }), m('2', { html: rows(7) })] });
  const [short, long] = p.d.querySelectorAll('.msg');
  assert.strictEqual(short.querySelector('.more'), null);
  assert.ok(long.querySelector('.body').classList.contains('clamped') && long.querySelector('.more'));
  // -webkit-line-clamp counts no line inside a table, so such a body is cut by its height
  assert.match(CSS, /\.msg \.body\.clamped:has\(table\)\s*\{[^}]*display:\s*block[^}]*max-height:\s*8\.4em/);
  assert.match(CSS, /\.msg \.body \.table\s*\{[^}]*overflow-x:\s*auto/);
  assert.match(CSS, /\.msg \.body table\s*\{[^}]*border-collapse:\s*collapse[^}]*overflow-wrap:\s*break-word/);
  assert.match(CSS, /\.msg \.body th, \.msg \.body td\s*\{[^}]*border:\s*1px solid/);
});
test('a quoted table reads as the host reads it: a line a row, its cells between bars', () => {
  const { htmlToText } = require('../src/html');
  const html = 'Trees<table><caption>of ours</caption><tr><th></th><th>Oak</th></tr><tr><td>x | y</td><td>1<br>2 <table><tr><td>in</td></tr></table></td></tr><tr><td></td><td>&nbsp;</td></tr></table>end';
  const p = page(); p.send(Object.assign({}, INIT, { canSend: true }));
  p.send({ type: 'messages', reset: true, messages: [m('1', { html })] });
  pick(more(p, p.d.querySelector('.msg')), 'Reply with quote');
  assert.strictEqual(p.d.querySelector('.composer .quote-text').textContent, htmlToText(html).replace(/\s+/g, ' '));
});
test('show more clamps long bodies', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: Array.from({ length: 10 }, (_, i) => 'line ' + i).join('<br>') }), m('2', { html: 'short' })] });
  const [long, short] = p.d.querySelectorAll('.msg');
  assert.ok(long.querySelector('.body').classList.contains('clamped'));
  assert.strictEqual(short.querySelector('.more'), null);
  long.querySelector('.more').dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
  assert.ok(!long.querySelector('.body').classList.contains('clamped'));
  assert.strictEqual(long.querySelector('.more'), null);
});

test('scroll to top asks for older, once', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, more: true, messages: [m('5')] });
  const list = p.d.querySelector('.messages');
  list.scrollTop = 0; list.dispatchEvent(new p.w.Event('scroll'));
  list.dispatchEvent(new p.w.Event('scroll'));
  assert.strictEqual(p.posted.filter((x) => x.type === 'older').length, 1);
  p.send({ type: 'older', more: false, messages: [m('3', { html: 'older' }), m('4')] });
  assert.deepStrictEqual([...p.d.querySelectorAll('.msg')].map((x) => x.dataset.id), ['3', '4', '5']);
  list.dispatchEvent(new p.w.Event('scroll'));
  assert.strictEqual(p.posted.filter((x) => x.type === 'older').length, 1, 'no more to load');
});

// ---- sending (Task 10)
const key = (p, k, o) => { const ta = p.d.querySelector('.composer textarea'); ta.dispatchEvent(new p.w.KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, o))); };

test('Enter sends, Shift+Enter is newline', () => {
  const p = page(); p.send(Object.assign({}, INIT, { canSend: true }));
  const ta = p.d.querySelector('.composer textarea');
  assert.strictEqual(ta.disabled, false);
  ta.value = 'line one'; key(p, 'Enter', { shiftKey: true });
  key(p, 'Enter', { isComposing: true });   // it ends a word of an input method
  assert.strictEqual(p.posted.filter((x) => x.type === 'send').length, 0);
  ta.value = '   '; key(p, 'Enter');
  assert.strictEqual(p.posted.filter((x) => x.type === 'send').length, 0, 'blank text is not sent');
  ta.value = 'hello <b>there</b>'; key(p, 'Enter');
  const sent = p.posted.filter((x) => x.type === 'send');
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].text, 'hello <b>there</b>');
  assert.ok(sent[0].pendingId);
  assert.strictEqual(ta.value, '');
  const pending = p.d.querySelector('.msg.pending');
  assert.strictEqual(pending.querySelector('.body').textContent, 'hello <b>there</b>', 'shown at once, as text');
  assert.ok(pending.classList.contains('mine'));
});

test('composer is disabled until sending is allowed', () => {
  const p = page(); p.send(INIT);
  assert.strictEqual(p.d.querySelector('.composer textarea').disabled, true);
});

test('pending replaced by sent', () => {
  const p = page(); p.send(Object.assign({}, INIT, { canSend: true }));
  p.d.querySelector('.composer textarea').value = 'hi'; key(p, 'Enter');
  const { pendingId } = p.posted.find((x) => x.type === 'send');
  p.send({ type: 'sent', pendingId, message: m('n1', { html: 'hi', mine: true }) });
  assert.strictEqual(p.d.querySelectorAll('.msg').length, 1);
  assert.strictEqual(p.d.querySelector('.msg').dataset.id, 'n1');
  assert.ok(!p.d.querySelector('.msg').classList.contains('pending'));
  p.send({ type: 'messages', messages: [m('n1', { html: 'hi', mine: true })] });
  assert.strictEqual(p.d.querySelectorAll('.msg').length, 1, 'the poll brings it again: still one');
});

test('failed shows Retry', () => {
  const p = page(); p.send(Object.assign({}, INIT, { canSend: true }));
  p.d.querySelector('.composer textarea').value = 'hi'; key(p, 'Enter');
  const { pendingId } = p.posted.find((x) => x.type === 'send');
  p.send({ type: 'failed', pendingId, error: 'Not sent (no answer from Teams)', retryable: true });
  const box = p.d.querySelector('.msg.pending');
  assert.strictEqual(box.querySelector('.error').textContent.startsWith('Not sent (no answer from Teams)'), true);
  box.querySelector('button.retry').dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
  const sends = p.posted.filter((x) => x.type === 'send');
  assert.deepStrictEqual(sends.map((x) => [x.text, x.pendingId]), [['hi', pendingId], ['hi', pendingId]]);
  assert.strictEqual(box.querySelector('.error'), null, 'the error goes while it retries');
});

// ---- channels (Task 11)
const CINIT = { type: 'init', ref: { kind: 'channel', teamId: 'T', id: 'C' }, title: 'Product Team › chirp-test', members: [], kind: 'channel' };
test('channel cards with last two replies and N more', () => {
  const p = page(); p.send(CINIT);
  const replies = Array.from({ length: 5 }, (_, i) => m('r' + i, { html: 'reply ' + i }));
  p.send({ type: 'messages', reset: true, messages: [m('p1', { html: 'first post', subject: 'Release', replies }), m('p2', { html: 'second post', replies: [] })] });
  const cards = [...p.d.querySelectorAll('.messages .card')];
  assert.strictEqual(cards.length, 2);
  assert.strictEqual(cards[0].querySelector('.post .subject').textContent, 'Release');
  assert.deepStrictEqual([...cards[0].querySelectorAll('.replies .msg .body')].map((x) => x.textContent), ['reply 3', 'reply 4']);
  const more = cards[0].querySelector('.show-replies');
  assert.strictEqual(more.textContent, '3 more replies');
  more.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
  assert.strictEqual(cards[0].querySelectorAll('.replies .msg').length, 5);
  assert.strictEqual(cards[1].querySelector('.show-replies'), null);
  p.send({ type: 'messages', messages: [m('p1', { html: 'first post', replies: replies.concat([m('r5', { html: 'reply 5' })]) })] });
  const again = p.d.querySelector('.card');
  assert.strictEqual(again.querySelectorAll('.replies .msg').length, 6, 'an expanded card stays expanded when updated');
});

// ---- posting in channels (Task 12)
test('reply goes to its post id', () => {
  const p = page(); p.send(Object.assign({}, CINIT, { canSend: true }));
  p.send({ type: 'messages', reset: true, messages: [m('p1', { replies: [] }), m('p2', { replies: [] })] });
  const box = p.d.querySelectorAll('.card')[1].querySelector('.reply textarea');
  assert.strictEqual(box.placeholder, 'Reply');
  box.value = 'my reply';
  box.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  const sent = p.posted.filter((x) => x.type === 'send');
  assert.deepStrictEqual([sent[0].text, sent[0].target], ['my reply', { postId: 'p2' }]);
  assert.strictEqual(p.d.querySelectorAll('.card')[1].querySelector('.replies .msg.pending .body').textContent, 'my reply', 'pending under its post');
  const main = p.d.querySelector('.composer textarea');
  assert.strictEqual(main.placeholder, 'Start a new post');
  main.value = 'new post'; main.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  assert.strictEqual(p.posted.filter((x) => x.type === 'send').at(-1).target, undefined, 'a new post has no target');
});

test('forbidden disables all boxes with the reason', () => {
  const p = page(); p.send(Object.assign({}, CINIT, { canSend: true }));
  p.send({ type: 'messages', reset: true, messages: [m('p1', { replies: [] })] });
  const main = p.d.querySelector('.composer textarea');
  main.value = 'x'; main.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  const { pendingId } = p.posted.find((x) => x.type === 'send');
  p.send({ type: 'failed', pendingId, error: 'Forbidden', retryable: true, forbidden: true });
  assert.ok([...p.d.querySelectorAll('textarea')].every((t) => t.disabled));
  assert.strictEqual(p.d.querySelector('.readonly').textContent, 'Teams refused posting here (403).');
  p.send({ type: 'messages', messages: [m('p9', { replies: [] })] });
  assert.ok([...p.d.querySelectorAll('textarea')].every((t) => t.disabled), 'new cards come disabled too');
});

test('emoji show as their character', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: '<p>nice <emoji id="smile" alt="🙂" title="Smile"></emoji></p>' }), m('2', { html: '<img alt="👍" itemtype="http://schema.skype.com/Emoji" src="https://x/y.png">' })] });
  assert.deepStrictEqual([...p.d.querySelectorAll('.msg .body')].map((b) => b.textContent), ['nice 🙂', '👍']);
});

test('a reply being typed survives its card being redrawn', () => {
  const p = page(); p.send(Object.assign({}, CINIT, { canSend: true }));
  p.send({ type: 'messages', reset: true, messages: [m('p1', { replies: [] })] });
  const box = p.d.querySelector('.card .reply textarea');
  box.value = 'half a thought'; box.focus();
  p.send({ type: 'messages', messages: [m('p1', { replies: [m('r1', { html: 'someone replied' })] })] });
  const after = p.d.querySelector('.card .reply textarea');
  assert.strictEqual(after.value, 'half a thought');
  assert.ok(after === box && p.d.activeElement === box, 'the same box, and he can go on typing in it');
  for (const text of ['sent now', 'and more']) { box.value = text; box.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); }
  p.send({ type: 'messages', messages: [m('p1', { replies: [m('r1', { html: 'someone replied' }), m('r2', { html: 'another' })] })] });
  assert.deepStrictEqual([...p.d.querySelectorAll('.card .replies .msg.pending .body')].map((b) => b.textContent), ['sent now', 'and more'], 'pending replies stay until they are answered');
});

test('a load error shows in the tab', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'error', text: "Couldn't load this conversation. Retrying." });
  assert.strictEqual(p.d.querySelector('.load-error').textContent, "Couldn't load this conversation. Retrying.");
  p.send({ type: 'messages', reset: true, messages: [m('1')] });
  assert.strictEqual(p.d.querySelector('.load-error'), null, 'gone once it loads');
});

// ---- @mentions in the message box
const PEOPLE = [{ id: 'j', name: 'Jordan Lee' }, { id: 'p', name: 'Priya Shah' }, { id: 'm', name: 'Mia Torres' }];
function typeIn(p, ta, text) { ta.value = text; ta.selectionStart = ta.selectionEnd = text.length; ta.dispatchEvent(new p.w.Event('input', { bubbles: true })); }
const keyOn = (p, ta, k) => ta.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

test('typing @ lists matching members; Enter picks one', () => {
  const p = page(); p.send(Object.assign({}, INIT, { canSend: true, people: PEOPLE }));
  const ta = p.d.querySelector('.composer textarea');
  typeIn(p, ta, 'hello @');
  assert.deepStrictEqual([...p.d.querySelectorAll('.mention-list .person')].map((x) => x.textContent), ['Jordan Lee', 'Mia Torres', 'Priya Shah']);
  typeIn(p, ta, 'hello @pri');
  assert.deepStrictEqual([...p.d.querySelectorAll('.mention-list .person')].map((x) => x.textContent), ['Priya Shah']);
  keyOn(p, ta, 'Enter');
  assert.strictEqual(ta.value, 'hello @Priya Shah ');
  assert.strictEqual(p.d.querySelector('.mention-list'), null, 'the list closes');
  assert.strictEqual(p.posted.filter((x) => x.type === 'send').length, 0, 'Enter picked, it did not send');
  typeIn(p, ta, ta.value + 'thanks');
  keyOn(p, ta, 'Enter');
  const sent = p.posted.find((x) => x.type === 'send');
  assert.deepStrictEqual([sent.text, sent.mentions], ['hello @Priya Shah thanks', [{ name: 'Priya Shah', userId: 'p' }]]);
});

test('arrow keys move, Escape closes, a removed name is not mentioned', () => {
  const p = page(); p.send(Object.assign({}, INIT, { canSend: true, people: PEOPLE }));
  const ta = p.d.querySelector('.composer textarea');
  typeIn(p, ta, '@');
  keyOn(p, ta, 'ArrowDown');
  assert.strictEqual(p.d.querySelector('.mention-list .person.selected').textContent, 'Mia Torres');
  keyOn(p, ta, 'Tab');
  assert.strictEqual(ta.value, '@Mia Torres ');
  typeIn(p, ta, 'x @');
  keyOn(p, ta, 'Escape');
  assert.strictEqual(p.d.querySelector('.mention-list'), null);
  keyOn(p, ta, 'Enter');
  const sent = p.posted.find((x) => x.type === 'send');
  assert.deepStrictEqual(sent.mentions, [], 'Mia was picked, then her name was typed over');
});

test('clicking a name picks it; no people, no list', () => {
  const p = page(); p.send(Object.assign({}, INIT, { canSend: true, people: PEOPLE }));
  const ta = p.d.querySelector('.composer textarea');
  typeIn(p, ta, 'cc @jo');
  p.d.querySelector('.mention-list .person').dispatchEvent(new p.w.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  assert.strictEqual(ta.value, 'cc @Jordan Lee ');
  const q = page(); q.send(Object.assign({}, CINIT, { canSend: true }));
  const box = q.d.querySelector('.composer textarea');
  typeIn(q, box, 'hey @');
  assert.strictEqual(q.d.querySelector('.mention-list'), null, 'channels have no list yet');
});

test('a header update refreshes the title, members and @ list', () => {
  const p = page(); p.send(Object.assign({}, INIT, { canSend: true, people: [{ id: 'j', name: 'Jordan Lee' }] }));
  p.send({ type: 'header', title: 'Jordan, Mia', members: ['Jordan Lee', 'Mia Torres', 'Sean Ahn'], people: [{ id: 'j', name: 'Jordan Lee' }, { id: 'm', name: 'Mia Torres' }] });
  assert.strictEqual(p.d.querySelector('.header .title').textContent, 'Jordan, Mia');
  assert.strictEqual(p.d.querySelector('.header .members').textContent, 'Jordan Lee, Mia Torres, Sean Ahn');
  const ta = p.d.querySelector('.composer textarea');
  typeIn(p, ta, '@mi');
  assert.deepStrictEqual([...p.d.querySelectorAll('.mention-list .person')].map((x) => x.textContent), ['Mia Torres']);
});

test('an attachment click says it is an attachment', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { attachments: [{ name: 'report.html', url: 'https://contoso.sharepoint.com/report.html' }] })] });
  p.d.querySelector('.attachments a').dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepStrictEqual([p.opened, p.posted.filter((x) => x.type === 'opening')], [['https://contoso.sharepoint.com/report.html'], [{ type: 'opening', attachment: 'report.html' }]]);
});

test('hovering a reaction shows who reacted', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { reactions: [{ emoji: '👍', count: 2, who: 'Like: Ben Doe, You' }] })] });
  const r = p.d.querySelector('.reactions .reaction');
  assert.strictEqual(r.textContent, '👍 2');
  assert.strictEqual(r.getAttribute('title'), 'Like: Ben Doe, You');
});

// ---- reactions: chips toggle mine, a hover bar of quick ones, and a picker with every emoji
const EMOJI_DATA = fs.readFileSync(path.join(__dirname, '..', 'media', 'emoji-data.js'), 'utf8');
function emojiPage() {
  const dom = new JSDOM('<!doctype html><body data-kind="chirp.conversation" data-tab="Teams" data-here="w1"></body>', { runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window, posted = [];
  w.acquireVsCodeApi = () => ({ postMessage: (x) => posted.push(JSON.parse(JSON.stringify(x))), getState: () => undefined, setState: () => {} });
  w.eval(LINKS); w.eval(ICON); w.eval(EMOJI_DATA); w.eval(KEPT); w.eval(SCRIPT);
  const send = sendTo(w);
  return { w, d: w.document, posted, send };
}
const reacts = (p) => p.posted.filter((x) => x.type === 'react');
const chips = (box) => [...box.querySelectorAll('.reactions .reaction')].map((r) => [r.textContent, r.classList.contains('mine')]);

test('a reaction chip shows mine, and a click takes it back at once, asking the host', () => {
  const p = emojiPage(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { reactions: [{ emoji: '👍', count: 2, who: 'You, Ben', mine: true }, { emoji: '❤️', count: 1, who: 'Ben', mine: false }] })] });
  const box = p.d.querySelector('.msg');
  assert.deepStrictEqual(chips(box), [['👍 2', true], ['❤️ 1', false]]);
  box.querySelector('.reaction.mine').click();
  assert.deepStrictEqual(chips(box), [['👍 1', false], ['❤️ 1', false]]);
  box.querySelectorAll('.reaction')[1].click();
  assert.deepStrictEqual(chips(box), [['👍 1', false], ['❤️ 2', true]]);
  assert.deepStrictEqual(reacts(p), [{ type: 'react', id: '1', emoji: '👍', on: false }, { type: 'react', id: '1', emoji: '❤️', on: true }]);
  p.send({ type: 'messages', messages: [m('1', { reactions: [{ emoji: '❤️', count: 2, who: 'Ben, You', mine: true }] })] });
  assert.deepStrictEqual(chips(p.d.querySelector('.msg')), [['❤️ 2', true]], 'the host\'s answer replaces the guess');
});

test('the hover bar offers six quick reactions; one of mine there takes it back', () => {
  const p = emojiPage(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { reactions: [{ emoji: '😆', count: 1, mine: true }] })] });
  const bar = p.d.querySelector('.msg .react-bar');
  assert.deepStrictEqual([...bar.querySelectorAll('button.quick')].map((b) => b.textContent), ['👍', '❤️', '😆', '😮', '😢', '😡']);
  assert.ok(bar.querySelector('button.add'), 'and a way to every emoji');
  bar.querySelectorAll('button.quick')[0].click();
  bar.querySelectorAll('button.quick')[2].click();
  assert.deepStrictEqual(reacts(p).map((x) => [x.emoji, x.on]), [['👍', true], ['😆', false]]);
});

test('a pending message has no reactions to give', () => {
  const p = emojiPage(); p.send(Object.assign({}, INIT, { canSend: true }));
  const ta = p.d.querySelector('.composer textarea'); ta.value = 'hi';
  ta.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter' }));
  assert.strictEqual(p.d.querySelector('.msg.pending .react-bar'), null);
});

test('a reply\'s reaction names its post', () => {
  const p = emojiPage(); p.send(Object.assign({}, INIT, { kind: 'channel', ref: { kind: 'channel', id: 'ch', teamId: 't' } }));
  p.send({ type: 'messages', reset: true, messages: [m('p1', { replies: [m('r1')] })] });
  p.d.querySelector('.replies .msg .react-bar button.quick').click();
  assert.deepStrictEqual(reacts(p), [{ type: 'react', id: 'r1', replyTo: 'p1', emoji: '👍', on: true }]);
});

test('the picker: search, a skin tone, recent ones first, Escape closes', () => {
  const p = emojiPage(); p.send(Object.assign({}, INIT, { emoji: { recent: ['🎉'], tone: '' } }));
  p.send({ type: 'messages', reset: true, messages: [m('1')] });
  p.d.querySelector('.msg .react-bar button.add').click();
  const picker = p.d.querySelector('body > .emoji-picker');
  assert.ok(picker, 'opened on the page itself, not inside the message');
  assert.strictEqual(picker.querySelector('.recent button').textContent, '🎉');
  assert.ok(picker.querySelectorAll('.grid button').length > 1500, 'every emoji');
  const search = picker.querySelector('input.search');
  search.value = 'thumbs up'; search.dispatchEvent(new p.w.Event('input'));
  assert.deepStrictEqual([...picker.querySelectorAll('.grid button:not([hidden])')].map((b) => b.textContent), ['👍']);
  picker.querySelectorAll('.tones button')[3].click();   // medium
  assert.strictEqual(picker.querySelector('.grid button:not([hidden])').textContent, '👍\u{1F3FD}');
  picker.querySelector('.grid button:not([hidden])').click();
  assert.deepStrictEqual(reacts(p).at(-1), { type: 'react', id: '1', emoji: '👍\u{1F3FD}', on: true });
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'emojiPrefs').at(-1), { type: 'emojiPrefs', recent: ['👍\u{1F3FD}', '🎉'], tone: '\u{1F3FD}' });
  assert.strictEqual(p.d.querySelector('.emoji-picker'), null, 'a pick closes it');
  p.d.querySelector('.msg .react-bar button.add').click();
  p.d.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.strictEqual(p.d.querySelector('.emoji-picker'), null);
});

test('a refused reaction says so on its message', () => {
  const p = emojiPage(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1')] });
  p.send({ type: 'reactFailed', id: '1', error: 'Teams refused the reaction (403).' });
  assert.strictEqual(p.d.querySelector('.msg .error').textContent, 'Teams refused the reaction (403).');
});

// ---- More options
const more = (p, box) => { box.querySelector(':scope > .react-bar button.more-options').click(); return p.d.querySelector('body > .menu'); };
const labels = (menu) => [...menu.querySelectorAll('button.item')].map((b) => b.textContent);
const pick = (menu, label) => [...menu.querySelectorAll('button.item')].find((b) => b.textContent === label).click();
const kd = (p, k) => p.d.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

test('⋯ is last on the hover bar; Copy link needs a link; Delete is on my own messages only', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { link: true }), m('2', { mine: true, from: 'Sean Ahn', link: true }), m('3', { mine: true })] });
  const [a, b, c] = p.d.querySelectorAll('.msg');
  const btn = a.querySelector(':scope > .react-bar').lastElementChild;
  assert.deepStrictEqual([btn.className, btn.textContent, btn.title], ['more-options', '⋯', 'More options']);
  assert.deepStrictEqual(labels(more(p, a)), ['Copy link']);
  assert.deepStrictEqual(labels(more(p, b)), ['Copy link', 'Delete']);
  assert.strictEqual(p.d.querySelector('.menu button.item.danger').textContent, 'Delete');
  assert.deepStrictEqual(labels(more(p, c)), ['Delete']);
  assert.strictEqual(p.d.querySelectorAll('.menu').length, 1, 'one menu at a time');
});

test('the menu: arrows move and wrap, Enter picks, Escape, a click elsewhere or scrolling closes it', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { mine: true, link: true })] });
  const box = p.d.querySelector('.msg');
  const menu = more(p, box);
  assert.strictEqual(menu.querySelector('.selected').textContent, 'Copy link');
  kd(p, 'ArrowDown'); assert.strictEqual(menu.querySelector('.selected').textContent, 'Delete');
  kd(p, 'ArrowDown'); assert.strictEqual(menu.querySelector('.selected').textContent, 'Copy link', 'wraps');
  kd(p, 'Escape'); assert.strictEqual(p.d.querySelector('.menu'), null);
  more(p, box); p.d.body.dispatchEvent(new p.w.MouseEvent('mousedown', { bubbles: true }));
  assert.strictEqual(p.d.querySelector('.menu'), null, 'a click elsewhere');
  more(p, box); p.d.querySelector('.messages').dispatchEvent(new p.w.Event('scroll'));
  assert.strictEqual(p.d.querySelector('.menu'), null, 'scrolling');
  more(p, box); kd(p, 'Enter');
  assert.deepStrictEqual(p.posted.at(-1), { type: 'copyLink', id: '1' });
  assert.strictEqual(p.d.querySelector('.menu'), null, 'a pick closes it');
});

test('Delete shows the deleted line at once and asks the host; Undo shows Restoring…; the host\'s answer replaces both', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { mine: true, from: 'Sean Ahn', html: 'oops', reactions: [{ emoji: '👍', count: 1 }], attachments: [{ name: 'a.txt', url: 'https://example.com/a.txt' }] })] });
  pick(more(p, p.d.querySelector('.msg')), 'Delete');
  assert.deepStrictEqual(p.posted.at(-1), { type: 'delete', id: '1' });
  const box = p.d.querySelector('.msg');
  assert.ok(box.classList.contains('deleted'));
  assert.strictEqual(box.querySelector('.body').textContent, 'This message has been deleted. Undo');
  assert.strictEqual(box.querySelector('.react-bar, .reactions, .attachments'), null);
  box.querySelector('.body a.undo').click();
  assert.deepStrictEqual(p.posted.at(-1), { type: 'undoDelete', id: '1' });
  assert.strictEqual(p.d.querySelector('.msg .body').textContent, 'Restoring…');
  p.send({ type: 'messages', messages: [m('1', { mine: true, from: 'Sean Ahn', html: 'oops' })] });
  assert.strictEqual(p.d.querySelector('.msg .body').textContent, 'oops');
});

test('deleted messages from the host: others\' without Undo; a deleted post keeps its card, replies and reply box', () => {
  const p = page(); p.send(Object.assign({}, CINIT, { canSend: true }));
  p.send({ type: 'messages', reset: true, messages: [m('p1', { deleted: true, html: '', from: '', replies: [m('r1', { deleted: true, html: '' }), m('r2', { mine: true, deleted: true, restoring: true, html: '' })] })] });
  const card = p.d.querySelector('.card');
  assert.deepStrictEqual([card.querySelector('.post .body').textContent, card.querySelector('.post .react-bar')], ['This message has been deleted.', null]);
  assert.deepStrictEqual([...card.querySelectorAll('.replies .msg .body')].map((b) => b.textContent), ['This message has been deleted.', 'Restoring…']);
  assert.ok(card.querySelector(':scope > .reply textarea'));
});

test('a refused delete on a reply: a note on it; after deleteOff, Delete is dimmed with the reason and skipped', () => {
  const p = page(); p.send(CINIT);
  const post = m('p1', { replies: [m('r1', { mine: true, from: 'Sean Ahn', html: 'mine', link: true })] });
  p.send({ type: 'messages', reset: true, messages: [post] });
  pick(more(p, p.d.querySelector('.replies .msg')), 'Delete');
  assert.deepStrictEqual(p.posted.at(-1), { type: 'delete', id: 'r1', replyTo: 'p1' });
  const why = "chirp can't delete channel messages with this login.";
  p.send({ type: 'messages', messages: [post] }); p.send({ type: 'note', id: 'r1', text: why }); p.send({ type: 'deleteOff', reason: why });
  const reply = p.d.querySelector('.replies .msg');
  assert.deepStrictEqual([reply.classList.contains('deleted'), reply.querySelector('.error').textContent], [false, why]);
  const menu = more(p, reply);
  const del = [...menu.querySelectorAll('button.item')].find((b) => b.textContent === 'Delete');
  assert.deepStrictEqual([del.disabled, del.title], [true, why]);
  kd(p, 'ArrowDown'); assert.strictEqual(menu.querySelector('.selected').textContent, 'Copy link', 'arrows skip it');
});

test('Copy link asks the host, and "Link copied" shows on the message', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { link: true })] });
  pick(more(p, p.d.querySelector('.msg')), 'Copy link');
  assert.deepStrictEqual(p.posted.at(-1), { type: 'copyLink', id: '1' });
  p.send({ type: 'copied', id: '1' });
  assert.strictEqual(p.d.querySelector('.msg .meta .copied').textContent, 'Link copied');
});

test('a sent reply sits in its card, with its post; a sent post is a card', () => {
  const p = page(); p.send(Object.assign({}, CINIT, { canSend: true }));
  p.send({ type: 'messages', reset: true, messages: [m('p1', { replies: [] })] });
  const box = p.d.querySelector('.card .reply textarea');
  box.value = 'oops'; box.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  p.send({ type: 'sent', pendingId: p.posted.find((x) => x.type === 'send').pendingId, message: m('r9', { mine: true, html: 'oops' }) });
  const reply = p.d.querySelector('.card .replies .msg');
  assert.deepStrictEqual([reply.dataset.id, reply.dataset.replyTo, p.d.querySelectorAll('.msg.pending').length], ['r9', 'p1', 0]);
  pick(more(p, reply), 'Delete');
  assert.deepStrictEqual(p.posted.at(-1), { type: 'delete', id: 'r9', replyTo: 'p1' });
  const main = p.d.querySelector('.composer textarea'); main.value = 'post';
  main.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  p.send({ type: 'sent', pendingId: p.posted.filter((x) => x.type === 'send').at(-1).pendingId, message: m('p9', { mine: true, html: 'post', replies: [] }) });
  assert.ok(p.d.querySelector('.card[data-id="p9"] > .reply textarea'), 'with its reply box');
});

test('near the bottom the menu opens above ⋯, inside the window', () => {
  const p = emojiPage(); p.send(INIT);   // jsdom's window: 1024 × 768
  p.send({ type: 'messages', reset: true, messages: [m('1', { mine: true, link: true })] });
  const btn = p.d.querySelector('.msg .react-bar button.more-options');
  btn.getBoundingClientRect = () => ({ top: 740, bottom: 760, left: 990, right: 1014 });
  btn.click();
  const menu = p.d.querySelector('body > .menu');
  assert.deepStrictEqual([menu.style.top, menu.style.left], ['672px', '814px']);   // two items: 8 + 2 × 28 high
});

test('the menu offers Reply with quote first where the box can send, and not where it can\'t', () => {
  const p = page(); p.send(Object.assign({}, INIT, { canSend: true }));
  p.send({ type: 'messages', reset: true, messages: [m('1', { mine: true, link: true })] });
  assert.deepStrictEqual(labels(more(p, p.d.querySelector('.msg'))), ['Reply with quote', 'Copy link', 'Delete']);
  const q = page(); q.send(INIT);
  q.send({ type: 'messages', reset: true, messages: [m('1', { link: true })] });
  assert.deepStrictEqual(labels(more(q, q.d.querySelector('.msg'))), ['Copy link']);
});

test('Reply with quote: a card above the chat\'s box; × drops it; another quote replaces it', () => {
  const p = page(); p.send(Object.assign({}, INIT, { canSend: true }));
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: '<p>are you <b>all</b>\nok?</p>' }), m('2', { from: 'Mia Torres', html: 'x'.repeat(300) })] });
  const [a, b] = p.d.querySelectorAll('.msg');
  pick(more(p, a), 'Reply with quote');
  const ta = p.d.querySelector('.composer textarea'), card = p.d.querySelector('.composer > .quote');
  assert.strictEqual(card.nextElementSibling, ta, 'right above the box');
  assert.deepStrictEqual([card.querySelector('.sender').textContent, card.querySelector('.quote-text').textContent], ['Ben Doe', 'are you all ok?']);
  assert.ok(card.querySelector('.time').textContent.length > 0);
  assert.strictEqual(p.d.activeElement, ta);
  pick(more(p, b), 'Reply with quote');
  assert.strictEqual(p.d.querySelectorAll('.composer > .quote').length, 1, 'replaced, not added');
  assert.strictEqual(p.d.querySelector('.composer .quote-text').textContent, 'x'.repeat(120));
  p.d.querySelector('.composer .quote button.drop').click();
  assert.strictEqual(p.d.querySelector('.composer .quote'), null);
});

test('a quote card reads as the host\'s preview: lines apart, and without the older Reply blockquote', () => {
  const p = page(); p.send(Object.assign({}, INIT, { canSend: true }));
  p.send({ type: 'messages', reset: true, messages: [
    m('1', { html: '<p>line one</p><p>line two</p>' }),
    m('2', { html: 'first<br>second' }),
    m('3', { html: '<blockquote itemtype="http://schema.skype.com/Reply"><p>old</p></blockquote>new' })] });
  const quoted = (box) => { pick(more(p, box), 'Reply with quote'); return p.d.querySelector('.composer > .quote .quote-text').textContent; };
  assert.deepStrictEqual([...p.d.querySelectorAll('.msg')].map((box) => quoted(box)), ['line one line two', 'first second', 'new']);
  pick(more(p, p.d.querySelector('.msg')), 'Reply with quote');
  p.d.querySelector('.composer textarea').value = 'yes'; key(p, 'Enter');
  assert.strictEqual(p.d.querySelector('.msg.pending .quote-text').textContent, 'line one line two', 'and on the pending message');
});

test('Enter sends the text with its quote; the pending message shows the card; Retry sends the quote again', () => {
  const p = page(); p.send(Object.assign({}, INIT, { canSend: true }));
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: 'the question' })] });
  pick(more(p, p.d.querySelector('.msg')), 'Reply with quote');
  key(p, 'Enter');
  assert.deepStrictEqual([p.posted.filter((x) => x.type === 'send').length, !!p.d.querySelector('.composer .quote')], [0, true], 'not without text; the card stays');
  p.d.querySelector('.composer textarea').value = 'yes'; key(p, 'Enter');
  const s = p.posted.filter((x) => x.type === 'send').at(-1);
  assert.deepStrictEqual([s.text, s.quoteId], ['yes', '1']);
  assert.strictEqual(p.d.querySelector('.msg.pending .quote .sender').textContent, 'Ben Doe');
  assert.strictEqual(p.d.querySelector('.composer .quote'), null, 'the box is clear again');
  p.send({ type: 'failed', pendingId: s.pendingId, error: 'Not sent (no answer from Teams)', retryable: true });
  p.d.querySelector('.msg.pending button.retry').click();
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'send').map((x) => x.quoteId), ['1', '1']);
  p.send({ type: 'failed', pendingId: s.pendingId, error: 'Not sent: the quoted message is gone.', retryable: false });
  assert.strictEqual(p.d.querySelectorAll('.msg.pending button.retry').length, 0);
});

test('in a channel the quote goes in the reply box of the post the message is under', () => {
  const p = page(); p.send(Object.assign({}, CINIT, { canSend: true }));
  p.send({ type: 'messages', reset: true, messages: [m('p1', { replies: [m('r1', { html: 'a reply' })] }), m('p2', { replies: [] })] });
  pick(more(p, p.d.querySelector('.replies .msg')), 'Reply with quote');
  const [c1, c2] = p.d.querySelectorAll('.card');
  const ta = c1.querySelector(':scope > .reply textarea');
  assert.ok(c1.querySelector(':scope > .reply > .quote'));
  ta.value = 'agreed'; ta.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  const s = p.posted.filter((x) => x.type === 'send').at(-1);
  assert.deepStrictEqual([s.target, s.quoteId], [{ postId: 'p1' }, 'r1']);
  pick(more(p, c2.querySelector('.post')), 'Reply with quote');
  assert.ok(c2.querySelector(':scope > .reply > .quote'), 'a post is quoted in its own reply box');
  assert.strictEqual(p.d.querySelector('.composer .quote'), null, 'never the new-post box');
});

test('a quote someone sent shows as a card above the text; the older blockquote stays in the text', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [
    m('1', { html: '<attachment id="9"></attachment><p>my answer</p>', quote: { id: '9', from: 'Jordan Lee', time: '2026-11-17T22:19:03Z', text: 'are you all ok?' } }),
    m('2', { html: '<blockquote itemtype="http://schema.skype.com/Reply"><p>old</p></blockquote>new' })] });
  const [a, b] = p.d.querySelectorAll('.msg');
  const card = a.querySelector(':scope > .quote');
  assert.strictEqual(card.nextElementSibling, a.querySelector(':scope > .body'), 'above the text');
  assert.deepStrictEqual([card.querySelector('.sender').textContent, card.querySelector('.quote-text').textContent, a.querySelector('.body').textContent], ['Jordan Lee', 'are you all ok?', 'my answer']);
  assert.strictEqual(card.querySelector('button.drop'), null);
  assert.ok(b.querySelector('.body blockquote'));
});

test('open chat: the footer is the last thing in the page, only with chat: true; a click posts openChat; notes are text', () => {
  const p = page();
  p.send(INIT);
  assert.strictEqual(p.d.querySelector('.footer').hidden, true, 'no chat: no footer');
  p.send(Object.assign({}, INIT, { chat: true }));
  const foot = p.d.querySelector('.footer');
  assert.strictEqual(p.d.body.lastElementChild, foot);
  assert.strictEqual(foot.hidden, false);
  // Sean, 2026-12-02: "the Ask link in the main editor tabs' footers, does not have tooltip"
  assert.strictEqual(foot.querySelector('a').title, "Open this conversation's Claude chat");
  // its icon is the one a new chat would open with (Sean, 2026-12-28); with none, a pill (Sean, 2026-12-10: "the Ask
  // links in the main tab, can we do pills?")
  const button = () => [foot.querySelector('a').className, foot.querySelector('a').textContent, [...foot.querySelectorAll('a img')].map((i) => i.getAttribute('src'))];
  assert.deepStrictEqual(button(), ['link pill', 'Claude chat', []]);
  p.send({ type: 'chatIcon', icon: SPLASH }); p.send({ type: 'chatIcon', icon: CUBE });
  assert.deepStrictEqual(button(), ['link chaticon', '', [CUBE.light, CUBE.dark]], 'the last it was told');
  assert.ok(/\.link\.pill\s*\{[^}]*border-radius/.test(require('fs').readFileSync(require('path').join(__dirname, '..', 'media', 'conversation.css'), 'utf8')), 'conversation.css rounds it');
  assert.ok(foot.contains(foot.ownerDocument.querySelector('.chatnote')), 'the note is in the pinned footer');
  assert.ok(p.d.querySelector('.composer').compareDocumentPosition(foot) & p.w.Node.DOCUMENT_POSITION_FOLLOWING, 'after the composer');
  p.send({ type: 'messages', reset: true, messages: [m('1', { link: true, mine: true, from: 'Sean Ahn' })] });
  assert.deepStrictEqual(labels(more(p, p.d.querySelector('.msg'))), ['Copy link', 'Delete'], 'no Open chat in the more options menu');
  foot.querySelector('a').dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'openChat'), [{ type: 'openChat' }]);
  assert.strictEqual(p.d.querySelector('.chatnote').hidden, true);
  p.send({ type: 'chatNote', text: 'Its chat is open in the <b>acme</b> window.' });
  assert.strictEqual(p.d.querySelector('.chatnote').textContent, 'Its chat is open in the <b>acme</b> window.');
  assert.strictEqual(p.d.querySelector('.chatnote b'), null);
  p.send(Object.assign({}, INIT, { chat: true }));
  assert.strictEqual(p.d.querySelector('.chatnote').hidden, true, 'the next init clears the note');
  const q = page();
  q.send(INIT);
  q.send({ type: 'chat', chat: true });
  assert.strictEqual(q.d.querySelector('.footer').hidden, false, 'Perch started later');
  const c = page();
  c.send(Object.assign({}, CINIT, { chat: true }));
  assert.strictEqual(c.d.querySelector('.footer a').title, "Open this channel's Claude chat", 'a channel says so');
});

// a message's Ask (Sean, 2026-12-06): the conversation's chat, with a line naming the message in its box
const askOf = (box) => box.querySelector(':scope > .react-bar button.ask');
test('a message\'s Ask: on the hover bar just before ⋯, there while the footer\'s Ask is; a click names the message', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1'), m('2', { mine: true, from: 'Sean Ahn' }), m('3', { deleted: true })] });
  const [a, b, gone] = p.d.querySelectorAll('.msg');
  assert.deepStrictEqual([askOf(a).textContent, askOf(a).hidden, askOf(b).hidden], ['Ask', true, true], 'no chat: not there');
  assert.strictEqual(askOf(gone), null, 'none on a deleted message');
  p.send({ type: 'chat', chat: true });
  assert.deepStrictEqual([askOf(a).hidden, askOf(b).hidden], [false, false], 'Perch started later: there');
  assert.strictEqual(askOf(a).title, "Ask about this message in this conversation's Claude chat");
  assert.strictEqual(askOf(a).nextElementSibling, a.querySelector(':scope > .react-bar').lastElementChild, 'just before ⋯');
  assert.strictEqual(askOf(a).nextElementSibling.className, 'more-options');
  askOf(a).click();
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'askMessage'), [{ type: 'askMessage', id: '1' }]);
  assert.strictEqual(p.d.querySelector('.menu'), null, 'no menu opens');
  p.send({ type: 'messages', messages: [m('4')] });
  assert.strictEqual(askOf(p.d.querySelectorAll('.msg')[3]).hidden, false, 'a new message has it too');
  p.send(INIT);
  assert.strictEqual(askOf(a).hidden, true, 'gone with the footer\'s');
  assert.ok(/\.react-bar button\.ask\s*\{[^}]*width:\s*auto/.test(CSS), 'a word, sized for it, among the emoji');
  assert.ok(/\.react-bar button\[hidden\][^{]*\{[^}]*display:\s*none/.test(CSS), 'not drawn while hidden');
});

test('a message\'s Ask in a channel names a post, or a reply and its post', () => {
  const c = page(); c.send(Object.assign({}, CINIT, { chat: true }));
  c.send({ type: 'messages', reset: true, messages: [m('p1', { replies: [m('r1')] })] });
  const post = c.d.querySelector('.card > .msg.post'), reply = c.d.querySelector('.card .replies .msg');
  assert.deepStrictEqual([askOf(post).title, askOf(reply).title], ["Ask about this post in this channel's Claude chat", "Ask about this reply in this channel's Claude chat"]);
  askOf(post).click(); askOf(reply).click();
  assert.deepStrictEqual(c.posted.filter((x) => x.type === 'askMessage'), [{ type: 'askMessage', id: 'p1' }, { type: 'askMessage', id: 'r1', replyTo: 'p1' }]);
});

test('a message\'s Ask: the host\'s word goes under the message, as text, not as an error', () => {
  const p = page(); p.send(Object.assign({}, INIT, { chat: true }));
  p.send({ type: 'messages', reset: true, messages: [m('1')] });
  p.send({ type: 'notice', id: '1', text: 'Its chat is open in the <b>acme</b> window. The line about this message is on the clipboard.' });
  const box = p.d.querySelector('.msg'), n = box.querySelector(':scope > .notice');
  assert.strictEqual(n.textContent, 'Its chat is open in the <b>acme</b> window. The line about this message is on the clipboard.');
  assert.deepStrictEqual([n.querySelector('b'), box.querySelector('.error')], [null, null]);
  p.send({ type: 'notice', id: 'nope', text: 'x' });
  assert.strictEqual(p.d.querySelectorAll('.notice').length, 1, 'a message not on the page: nothing');
  assert.ok(/\.msg \.notice\s*\{[^}]*--vscode-descriptionForeground/.test(CSS), 'in the quiet color, as "Link copied" is');
});

// A finger can't hover (note 101, Buttons a finger can reach): a tap on a message shows its hover bar (its reactions, Ask
// and ⋯) as a hover does, until a tap elsewhere. jsdom has no PointerEvent: a pointerup with its pointerType set on it
// stands in for one.
function pointer(p, node, type, pointerType, x = 20, y = 20) {
  const e = new p.w.MouseEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y });
  Object.defineProperty(e, 'pointerType', { value: pointerType });
  node.dispatchEvent(e);
}
function tap(p, node, pointerType = 'touch') {
  pointer(p, node, 'pointerdown', pointerType);
  pointer(p, node, 'pointerup', pointerType);
}
const tappedOnes = (p) => [...p.d.querySelectorAll('.msg')].map((x) => x.classList.contains('tapped'));

test('a tap on a message shows its hover bar until a tap elsewhere; a redraw keeps it', () => {
  const p = page(); p.send(Object.assign({}, INIT, { chat: true }));
  p.send({ type: 'messages', reset: true, messages: [m('1'), m('2'), m('3')] });
  tap(p, p.d.querySelectorAll('.msg')[1].querySelector('.body'));
  assert.deepStrictEqual(tappedOnes(p), [false, true, false], 'the message tapped, anywhere in it');
  tap(p, p.d.querySelectorAll('.msg')[0].querySelector('.meta'));
  assert.deepStrictEqual(tappedOnes(p), [true, false, false], 'another: that one only');
  p.send({ type: 'messages', messages: [m('1', { reactions: [{ emoji: '👍', count: 1, who: 'You', mine: true }] })] });
  assert.deepStrictEqual(tappedOnes(p), [true, false, false], 'redrawn with the host\'s answer: still that one');
  tap(p, p.d.querySelector('.composer'));
  assert.deepStrictEqual(tappedOnes(p), [false, false, false], 'a tap elsewhere: none');
  tap(p, p.d.querySelectorAll('.msg')[2], 'pen');
  assert.deepStrictEqual(tappedOnes(p), [false, false, true], "a pen's tap too");
  const box = p.d.querySelectorAll('.msg')[2];
  tap(p, askOf(box));
  askOf(box).click();
  assert.deepStrictEqual([tappedOnes(p), p.posted.filter((x) => x.type === 'askMessage')], [[false, false, true], [{ type: 'askMessage', id: '3' }]], 'its Ask, tapped then');
  assert.ok(/\.msg\.tapped > \.react-bar[^{]*\{[^}]*display:\s*flex/.test(CSS), 'shown as on hover');
});

test('a mouse\'s click marks no message, its hover shows the bar; a click off the tapped one unmarks it', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1'), m('2')] });
  const [a, b] = p.d.querySelectorAll('.msg');
  tap(p, a, 'mouse');
  assert.deepStrictEqual(tappedOnes(p), [false, false], 'a click: nothing marked');
  tap(p, a);
  tap(p, a.querySelector('.body'), 'mouse');
  assert.deepStrictEqual(tappedOnes(p), [true, false], 'a click on the tapped message: it stays');
  tap(p, b, 'mouse');
  assert.deepStrictEqual(tappedOnes(p), [false, false], 'a click off it: unmarked, and nothing else marked');
});

test('a finger dragged across a message, when nothing scrolls, is no tap: it marks nothing and unmarks nothing', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1'), m('2')] });
  const [a, b] = p.d.querySelectorAll('.msg');
  pointer(p, b, 'pointerdown', 'touch', 20, 200); pointer(p, b, 'pointerup', 'touch', 20, 40);
  assert.deepStrictEqual(tappedOnes(p), [false, false], 'dragged on a message: not marked');
  tap(p, a);
  pointer(p, b, 'pointerdown', 'touch', 20, 200); pointer(p, b, 'pointerup', 'touch', 24, 195);
  assert.deepStrictEqual(tappedOnes(p), [false, true], 'a tap that moved a few pixels is still a tap');
  const ta = p.d.querySelector('.composer textarea');
  pointer(p, ta, 'pointerdown', 'touch', 20, 400); pointer(p, ta, 'pointerup', 'touch', 20, 300);
  assert.deepStrictEqual(tappedOnes(p), [false, true], 'dragged elsewhere: still marked');
});

test('in a channel, a tapped reply is its own: its post isn\'t tapped with it, and a redrawn card keeps it', () => {
  const c = page(); c.send(Object.assign({}, CINIT, { chat: true }));
  c.send({ type: 'messages', reset: true, messages: [m('p1', { replies: [m('r1'), m('r2')] }), m('p2')] });
  tap(c, c.d.querySelector('.card .replies .msg').querySelector('.body'));
  assert.deepStrictEqual(tappedOnes(c), [false, true, false, false], 'the reply, not its post');
  c.send({ type: 'messages', messages: [m('p1', { replies: [m('r1', { reactions: [{ emoji: '👍', count: 1, who: 'You', mine: true }] }), m('r2')] })] });
  assert.deepStrictEqual(tappedOnes(c), [false, true, false, false], 'the card drawn again: still that reply');
  tap(c, c.d.querySelector('.card > .reply textarea'));
  assert.deepStrictEqual(tappedOnes(c), [false, false, false, false], "the post's reply box is elsewhere");
});

// ---- images and files (design 310, "Images and files")
/** A page with a fake IntersectionObserver: io.show(node) scrolls a watched node into view. */
function pageWithIO() {
  const dom = new JSDOM('<!doctype html><body data-kind="chirp.conversation" data-tab="Teams" data-here="w1"></body>', { runScripts: 'outside-only' });
  const w = dom.window, posted = [];
  const io = { watched: new Set() };
  w.IntersectionObserver = class {
    constructor(fn) { this.fn = fn; io.fn = fn; io.obs = this; }
    observe(n) { io.watched.add(n); }
    unobserve(n) { io.watched.delete(n); }
  };
  io.show = (n) => io.fn([{ target: n, isIntersecting: true }], io.obs);
  io.showAll = () => { for (const n of [...io.watched]) if (n.isConnected) io.show(n); };
  const opened = vscodeOpens(w);
  w.acquireVsCodeApi = () => ({ postMessage: (x) => posted.push(JSON.parse(JSON.stringify(x))), getState: () => undefined, setState: () => {} });
  w.eval(LINKS); w.eval(ICON); w.eval(KEPT); w.eval(PASTED); w.eval(SCRIPT);
  const send = sendTo(w);
  return { w, d: w.document, posted, send, io, opened };
}
const H1 = 'https://graph.microsoft.com/v1.0/chats/c1/messages/1/hostedContents/h1/$value';
const H2 = 'https://graph.microsoft.com/v1.0/chats/c1/messages/1/hostedContents/h2/$value';
const PNG_URI = 'data:image/png;base64,iVBORw0KGgo=';
const asks = (p) => p.posted.filter((x) => x.type === 'media');
const click = (p, n, o) => n.dispatchEvent(new p.w.MouseEvent('click', Object.assign({ bubbles: true, cancelable: true }, o)));

test('a pasted image is asked for once it scrolls into view, and shows fitted, its alt as title; a click toggles full size', () => {
  const p = pageWithIO(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: `<p>look</p><img src="${H1}" alt="the chart"><img src="${H2}">`, images: [H1, H2] })] });
  assert.deepStrictEqual(asks(p), [], 'nothing asked before it is in view');
  assert.strictEqual(p.d.querySelector('.msg .body').textContent, 'look[image: the chart][image]');
  p.io.showAll();
  assert.deepStrictEqual(asks(p), [{ type: 'media', id: '1', kind: 'image', index: 0 }, { type: 'media', id: '1', kind: 'image', index: 1 }]);
  p.io.showAll();
  assert.strictEqual(asks(p).length, 2, 'asked once each');
  p.send({ type: 'media', id: '1', kind: 'image', index: 0, image: PNG_URI });
  const img = p.d.querySelector('.msg .body img.inline');
  assert.strictEqual(img.getAttribute('src'), PNG_URI);
  assert.strictEqual(img.title, 'the chart');
  assert.ok(!img.classList.contains('full'));
  click(p, img); assert.ok(img.classList.contains('full'));
  click(p, img); assert.ok(!img.classList.contains('full'));
  const rule = CSS.match(/\.media img\.inline\s*\{([^}]*)\}/);
  assert.ok(rule && /max-width:\s*100%/.test(rule[1]) && /max-height:\s*320px/.test(rule[1]), 'fitted to the chat');
});

test('a pasted image that fails, or whose answer is not a png, jpeg, gif or webp data URI, stays [image]', () => {
  const p = pageWithIO(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: `<img src="${H1}"><img src="${H2}">`, images: [H1, H2] })] });
  p.io.showAll();
  p.send({ type: 'media', id: '1', kind: 'image', index: 0, failed: true });
  p.send({ type: 'media', id: '1', kind: 'image', index: 1, image: 'data:image/svg+xml;base64,PHN2Zz4=' });
  assert.strictEqual(p.d.querySelector('.msg .body img'), null);
  assert.strictEqual(p.d.querySelector('.msg .body').textContent, '[image][image]');
});

test('an image not hosted by Graph is never asked for', () => {
  const p = pageWithIO(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: '<img src="https://evil.example/x.png">', images: [H1] })] });
  p.io.showAll();
  assert.deepStrictEqual(asks(p), []);
  assert.strictEqual(p.d.querySelector('.msg .body').textContent, '[image]');
});

test('an attached document: its link at first, then a card with thumbnail, name and size; Download and Open ask the host', () => {
  const p = pageWithIO(); p.send(Object.assign({}, INIT, { kind: 'channel' }));
  const reply = m('r1', { attachments: [{ name: 'plan.docx', url: 'https://acme.sharepoint.com/plan.docx', image: false }] });
  p.send({ type: 'messages', reset: true, messages: [m('p1', { replies: [reply] })] });
  const at = () => p.d.querySelector('.replies .msg .attachments');
  assert.strictEqual(at().querySelector('a').textContent, 'plan.docx');
  p.io.showAll();
  assert.deepStrictEqual(asks(p), [{ type: 'media', id: 'r1', replyTo: 'p1', kind: 'file', index: 0 }]);
  p.send({ type: 'media', id: 'r1', replyTo: 'p1', kind: 'file', index: 0, card: { name: 'plan.docx', size: 1536000, thumb: 'data:image/jpeg;base64,/9j/' }, open: true });
  const card = at().querySelector('.file-card');
  assert.ok(card, 'a card');
  assert.strictEqual(card.querySelector('img.thumb').getAttribute('src'), 'data:image/jpeg;base64,/9j/');
  assert.strictEqual(card.querySelector('.file-name').textContent, 'plan.docx');
  assert.strictEqual(card.querySelector('.file-size').textContent, '1.5 MB');
  click(p, card.querySelector('button.download'));
  click(p, card.querySelector('button.open'));
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'saveMedia'), [
    { type: 'saveMedia', id: 'r1', replyTo: 'p1', kind: 'file', index: 0 },
    { type: 'saveMedia', id: 'r1', replyTo: 'p1', kind: 'file', index: 0, open: true }]);
});

test('a document card without a thumbnail shows its type; an attached image shows inline with its actions', () => {
  const p = pageWithIO(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { attachments: [{ name: 'notes.pdf', url: 'https://acme.sharepoint.com/notes.pdf' }, { name: 'photo.png', url: 'https://acme.sharepoint.com/photo.png', image: true }] })] });
  p.io.showAll();
  p.send({ type: 'media', id: '1', kind: 'file', index: 0, card: { name: 'notes.pdf', size: 900, thumb: null } });
  p.send({ type: 'media', id: '1', kind: 'file', index: 1, image: PNG_URI, name: 'photo.png', size: 10, open: true });
  const card = p.d.querySelector('.file-card');
  assert.strictEqual(card.querySelector('img'), null);
  assert.strictEqual(card.querySelector('.file-type').textContent, 'PDF');
  assert.strictEqual(card.querySelector('.file-size').textContent, '900 B');
  const img = p.d.querySelector('.attachments img.inline');
  assert.strictEqual(img.title, 'photo.png');
  const actions = img.closest('.media').querySelectorAll('.media-actions button');
  assert.deepStrictEqual([...actions].map((b) => b.className), ['download', 'open']);
  click(p, actions[0]);
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'saveMedia'), [{ type: 'saveMedia', id: '1', kind: 'file', index: 1 }]);
});

test('a pasted image\'s actions ask the host for that image', () => {
  const p = pageWithIO(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: `<img src="${H1}">`, images: [H1] })] });
  p.io.showAll();
  p.send({ type: 'media', id: '1', kind: 'image', index: 0, image: PNG_URI, open: true });
  click(p, p.d.querySelector('.body .media-actions button.open'));
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'saveMedia'), [{ type: 'saveMedia', id: '1', kind: 'image', index: 0, open: true }]);
});

test('Open shows only where the host offers it: a file whose app could run it, or an answer that does not say, gets Download alone', () => {
  const p = pageWithIO(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: '<img src="' + H1 + '">', images: [H1],
    attachments: [{ name: 'run.command', url: 'https://acme.sharepoint.com/run.command' }, { name: 'old.bin', url: 'https://acme.sharepoint.com/old.bin' }] })] });
  p.io.showAll();
  p.send({ type: 'media', id: '1', kind: 'file', index: 0, card: { name: 'run.command', size: 9, thumb: null }, open: false });
  p.send({ type: 'media', id: '1', kind: 'file', index: 1, card: { name: 'old.bin', size: 9, thumb: null } });
  p.send({ type: 'media', id: '1', kind: 'image', index: 0, image: PNG_URI });
  const buttons = [...p.d.querySelectorAll('.media-actions')].map((bar) => [...bar.querySelectorAll('button')].map((b) => b.className));
  assert.deepStrictEqual(buttons, [['download'], ['download'], ['download']]);
});

test('an attachment that fails keeps its link, which opens in the browser', () => {
  const p = pageWithIO(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { attachments: [{ name: 'plan.docx', url: 'https://acme.sharepoint.com/plan.docx' }] })] });
  p.io.showAll();
  p.send({ type: 'media', id: '1', kind: 'file', index: 0, failed: true });
  const a = p.d.querySelector('.attachments a');
  assert.strictEqual(p.d.querySelector('.file-card'), null);
  click(p, a);
  assert.deepStrictEqual([p.opened, p.posted.filter((x) => x.type === 'link' || x.type === 'opening')], [['https://acme.sharepoint.com/plan.docx'], [{ type: 'opening', attachment: 'plan.docx' }]]);
});

test('a message redrawn shows what it was given at once, without asking again', () => {
  const p = pageWithIO(); p.send(INIT);
  const v = m('1', { html: `<img src="${H1}">`, images: [H1] });
  p.send({ type: 'messages', reset: true, messages: [v] });
  p.io.showAll();
  p.send({ type: 'media', id: '1', kind: 'image', index: 0, image: PNG_URI });
  p.send({ type: 'messages', messages: [Object.assign({}, v, { reactions: [{ emoji: '👍', count: 1 }] })] });
  assert.strictEqual(p.d.querySelector('.msg .body img.inline').getAttribute('src'), PNG_URI);
  p.io.showAll();
  assert.strictEqual(asks(p).length, 1);
});

test('without IntersectionObserver, images are asked for at once', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: `<img src="${H1}">`, images: [H1] })] });
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'media'), [{ type: 'media', id: '1', kind: 'image', index: 0 }]);
});

test('a quote in a message shows all its text, however narrow the tab: no line clamp', () => {
  const r = CSS.match(/\.quote-text\s*\{([^}]*)\}/);
  assert.ok(r, 'a .quote-text rule');
  assert.ok(!/line-clamp|text-overflow/.test(r[1]), 'the preview is at most 120 characters, so it wraps rather than ending in …');
});

test('a click on a quote goes to the quoted message when the tab has it, and marks it a moment', () => {
  const p = page(); p.send(INIT);
  const scrolled = [];
  p.w.Element.prototype.scrollIntoView = function () { scrolled.push(this.dataset.id); };
  const q = (id) => ({ id, from: 'Ben Doe', time: '2026-11-18T15:52:00Z', text: 'look at this 📷' });
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: 'look at this' }), m('2', { html: 'yes', quote: q('1') }), m('3', { html: 'and', quote: q('999') })] });
  const [, two, three] = p.d.querySelectorAll('.msg');
  const card = two.querySelector('.quote');
  assert.ok(card.classList.contains('goes'), 'it looks clickable');
  assert.strictEqual(card.title, 'Go to the quoted message');
  card.click();
  assert.deepStrictEqual(scrolled, ['1']);
  assert.ok(p.d.querySelector('.msg').classList.contains('found'), 'the quoted message marked');
  const other = three.querySelector('.quote');
  assert.ok(!other.classList.contains('goes'), 'a quote of a message the tab doesn\'t have isn\'t offered');
  other.click();
  assert.deepStrictEqual(scrolled, ['1'], 'and does nothing');
  assert.deepStrictEqual(p.opened, [], 'nothing opened outside');
});

test('a sender with a faceSrc gets a round photo before the name, in a message and in its quote', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [
    m('1', { faceSrc: 'vscode-resource:/p/u1.jpg?v=1', quote: { id: '0', from: 'Mia Torres', time: null, text: 'q', faceSrc: 'vscode-resource:/p/u2.jpg' } }),
    m('2', { from: 'Mia Torres' })] });
  const [a, b] = [...p.d.querySelectorAll('.messages .msg')];
  const img = a.querySelector('.meta img.avatar');
  assert.strictEqual(img.getAttribute('src'), 'vscode-resource:/p/u1.jpg?v=1');
  assert.strictEqual(img.nextElementSibling.className, 'sender');
  assert.strictEqual(b.querySelector('img.avatar'), null);
  const q = a.querySelector('.quote-meta img.avatar');
  assert.strictEqual(q.getAttribute('src'), 'vscode-resource:/p/u2.jpg');
  assert.strictEqual(q.nextElementSibling.className, 'sender');
});

test('a message\'s photo is centered on its sender line, not hung below the name', () => {
  // the line is a flex row, where an img's vertical-align does nothing: without this, the name sat at the top of the
  // photo's 20px and the photo's middle was about 4px below the name's (in Chrome, as VS Code draws it)
  assert.ok(/\.msg \.meta\s*\{[^}]*display:\s*flex[^}]*\}/.test(CSS), 'the sender line is a flex row');
  assert.ok(/\.msg \.meta\s*\{[^}]*align-items:\s*center/.test(CSS), 'centering the photo and the name');
});

test('a re-posted message with a new faceSrc updates the photo', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { faceSrc: 'x/u1.jpg' })] });
  p.send({ type: 'messages', messages: [m('1', { faceSrc: 'x/u1.jpg?v=2' })] });
  assert.strictEqual(p.d.querySelectorAll('.msg img.avatar').length, 1);
  assert.strictEqual(p.d.querySelector('.msg img.avatar').getAttribute('src'), 'x/u1.jpg?v=2');
});

test('the conversation CSP keeps img-src ${csp} https: data:', () => {
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'src', 'conversation.js'), 'utf8'), /img-src \$\{csp\} https: data:;/);
});

test('your own message gets no avatar img even with a faceSrc', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { mine: true, faceSrc: 'x/me.jpg' })] });
  assert.strictEqual(p.d.querySelector('.msg.mine img.avatar'), null);
});

// a link to the Jira part's site, or a key of its projects, opens there (design note 411)
const SITE = 'https://example.atlassian.net';
const RULES = { type: 'linkRules', rules: { site: SITE, pages: true, projects: ['PLAT'] } };
const TICKET_URL = SITE + '/browse/PLAT-123456';

test('a plain click on a ticket link opens it in the Jira part, and VS Code never sees it', () => {
  const p = page(); p.send(INIT); p.send(RULES);
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: `<p><a href="${TICKET_URL}">PLAT-123456</a> done, see PLAT-9</p>` })] });
  const a = p.d.querySelector('.body a:not(.jira-key)');
  click(p, a);
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'openTicket'), [{ type: 'openTicket', key: 'PLAT-123456', url: TICKET_URL }]);
  assert.deepStrictEqual(p.opened, [], 'VS Code did not see the click');
  const k = p.d.querySelector('.body a.jira-key');
  assert.strictEqual(k.textContent, 'PLAT-9');
  click(p, k);
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'openTicket').at(-1), { type: 'openTicket', key: 'PLAT-9' });
  assert.deepStrictEqual(p.opened, []);
});

test('a Ctrl-click on a ticket link is VS Code\'s', () => {
  const p = page(); p.send(INIT); p.send(RULES);
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: `<p><a href="${TICKET_URL}">PLAT-123456</a></p>` })] });
  click(p, p.d.querySelector('.body a'), { ctrlKey: true });
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'openTicket' || x.type === 'openPage'), []);
  assert.deepStrictEqual(p.opened, [TICKET_URL]);
});

test('rules arriving later link the messages already shown, and an empty list unlinks them', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: 'see PLAT-9' })] });
  assert.strictEqual(p.d.querySelector('a.jira-key'), null);
  p.send(RULES);
  assert.strictEqual(p.d.querySelectorAll('.body a.jira-key').length, 1);
  p.send({ type: 'linkRules', rules: { site: null, pages: false, projects: [] } });
  assert.strictEqual(p.d.querySelector('a.jira-key'), null);
  assert.strictEqual(p.d.querySelector('.body').textContent, 'see PLAT-9');
});

test('a quote card\'s text holds no ticket link', () => {
  const p = page(); p.send(INIT); p.send(RULES);
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: '<attachment id="9"></attachment><p>ok</p>', quote: { id: '9', from: 'Jordan Lee', time: null, text: 'is PLAT-9 done?' } })] });
  assert.strictEqual(p.d.querySelector('.quote-text').textContent, 'is PLAT-9 done?');
  assert.strictEqual(p.d.querySelector('.quote-text a'), null);
});

// ---- what the page holds, over a reload and a restart of the extensions (note 310, "After a reload"; note 320, "After the
// extensions restart"): text not sent, and a message sent whose answer the page has not heard
/** What a window keeps for its pages, or every window: each page made with it has the same. */
const store = () => new JSDOM('', { url: 'https://example.com/' }).window.sessionStorage;
const plain = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const CHAT = { ...INIT, canSend: true, people: PEOPLE }, CHANNEL = { ...CINIT, canSend: true };
const QUESTION = { id: '1', from: 'Ben Doe', time: '2026-11-18T15:52:00Z', text: 'the question' };
const post = (id, o) => m(id, { replies: [], ...o });
const loads = (p, ...messages) => p.send({ type: 'messages', reset: true, more: true, messages });
const shown = (init, ...messages) => { const p = page(); p.send(init); loads(p, ...messages); return p; };
/** The page made again, with what VS Code kept for it. */
const again = (p) => page({ state: plain(p.saved()) });
const said = (p, type) => p.posted.filter((x) => x.type === type);
const mainBox = (p) => p.d.querySelector('.composer textarea');
const cardOf = (p, id) => p.d.querySelector(`.card[data-id="${id}"]`);
const replyBox = (p, id) => cardOf(p, id).querySelector(':scope > .reply textarea');
const cards = (p) => [...p.d.querySelectorAll('.messages > .card')].map((c) => c.dataset.id);
const bodies = (box, which = '.msg') => [...box.querySelectorAll(which + ' .body')].map((b) => b.textContent);
/** Types a message and sends it: what the host is asked. */
const sendIn = (p, ta, text) => { typeIn(p, ta, text); keyOn(p, ta, 'Enter'); return said(p, 'send').at(-1); };
const went = (p, { pendingId, text }, id) => p.send({ type: 'sent', pendingId, message: m(id, { mine: true, html: text }) });
const failed = (p, { pendingId }) => p.send({ type: 'failed', pendingId, error: 'Not sent', retryable: true });
const quotes = (p, box) => pick(more(p, box), 'Reply with quote');
/** The elements the page scrolls into view from now on. */
const scrolls = (p) => { const to = []; p.w.Element.prototype.scrollIntoView = function () { to.push(this); }; return to; };

test('what he types is kept as he types it, with its quote and the names he picked, until it is cleared or sent', () => {
  const storage = store(), p = page({ storage }); p.send(CHAT); loads(p, m('1', { html: '<p>the</p><p>question</p>' }));
  const ta = mainBox(p), picks = [{ name: 'Priya Shah', userId: 'p' }];
  const held = () => { const { ref, ...rest } = plain(p.saved()); assert.deepStrictEqual([ref, JSON.parse(storage.getItem('chirp.conversation:Teams'))], [INIT.ref, { ref, ...rest }]); return rest; };
  typeIn(p, ta, 'hello @pri');
  assert.deepStrictEqual(held(), { boxes: [{ text: 'hello @pri', picks: [] }] });
  keyOn(p, ta, 'Enter');
  assert.deepStrictEqual(held(), { boxes: [{ text: 'hello @Priya Shah ', picks }] });
  quotes(p, p.d.querySelector('.msg'));
  assert.deepStrictEqual(held(), { boxes: [{ text: 'hello @Priya Shah ', picks, quote: QUESTION }] });
  typeIn(p, ta, '');
  assert.deepStrictEqual(held().boxes.map((b) => [b.text, b.quote]), [['', QUESTION]], 'the quote alone');
  p.d.querySelector('.composer .quote button.drop').click();
  assert.deepStrictEqual(held(), {});
  typeIn(p, ta, ' \n');
  assert.deepStrictEqual(held(), {}, 'blank');
  const s = sendIn(p, ta, 'hello'), { outs: [{ at, ...out }], ...rest } = held();
  assert.deepStrictEqual([out, rest, Math.round((Date.now() - at) / 60000)], [{ pendingId: s.pendingId, text: 'hello', mentions: [] }, {}, 0], 'until the host has answered it');
  went(p, s, '2');
  assert.deepStrictEqual(held(), {});
});

test("in a channel each box's text is kept with the post it is under, the one he typed in last at the end", () => {
  const p = shown(CHANNEL, post('p1', { html: '<p>first</p><p>post</p>' }), post('p2', { from: 'Mia Torres', html: 'x'.repeat(300) }));
  typeIn(p, replyBox(p, 'p1'), 'one'); typeIn(p, replyBox(p, 'p2'), 'two'); typeIn(p, mainBox(p), 'a post'); typeIn(p, replyBox(p, 'p1'), 'one more');
  const { time } = QUESTION;
  assert.deepStrictEqual(plain(p.saved()), { ref: CINIT.ref, boxes: [{ text: 'two', picks: [], post: { id: 'p2', from: 'Mia Torres', time, text: 'x'.repeat(120) } },
    { text: 'a post', picks: [] }, { text: 'one more', picks: [], post: { id: 'p1', from: 'Ben Doe', time, text: 'first post' } }] });
});

test('a page that comes back has the text in its box at once, with its quote; sent, the quote and the names he picked go with it, and none with the next', () => {
  const left = shown(CHAT, m('1', { html: 'the question' })), adds = (p, text) => typeIn(p, mainBox(p), mainBox(p).value + text), picks = (p, some) => { adds(p, some); keyOn(p, mainBox(p), 'Enter'); };
  picks(left, '@pri'); picks(left, '@mi');
  quotes(left, left.d.querySelector('.msg'));
  const p = again(left), ta = mainBox(p), quote = () => p.d.querySelector('.composer > .quote');
  assert.deepStrictEqual([ta.value, quote().querySelector('.quote-text').textContent, quote().nextElementSibling === ta, p.d.activeElement === ta], ['@Priya Shah @Mia Torres ', 'the question', true, false]);
  p.send(CHAT); loads(p, m('2'));
  assert.deepStrictEqual(plain(p.saved()), plain(left.saved()));
  picks(p, '@jo'); adds(p, 'yes'); keyOn(p, ta, 'Enter');
  const [{ text, mentions, quoteId }] = said(p, 'send');
  assert.deepStrictEqual([text, mentions.map((x) => x.userId), quoteId, ta.value, quote()], ['@Priya Shah @Mia Torres @Jordan Lee yes', ['p', 'm', 'j'], '1', '', null]);
  assert.deepStrictEqual(sendIn(p, ta, '@Priya Shah again').mentions, [], 'not picked this time');
});

test('a page keeps who typed in it, also as it comes back and has yet to hear who he is now', () => {
  const me = { id: 'me' }, left = shown({ ...CHAT, me }, m('1', { html: 'the question' }));
  typeIn(left, mainBox(left), 'yes'); quotes(left, left.d.querySelector('.msg'));
  const p = again(left);
  p.d.querySelector('.composer .quote button.drop').click();
  assert.deepStrictEqual([plain(left.saved()).me, plain(p.saved())], [me, { ref: INIT.ref, me, boxes: [{ text: 'yes', picks: [] }] }]);
});

test('a quote that came back can be dropped, and the text stays', () => {
  const p = page({ state: { ref: INIT.ref, boxes: [{ text: 'yes', picks: [], quote: QUESTION }] } }); p.send(CHAT); loads(p, m('1'));
  p.d.querySelector('.composer .quote button.drop').click();
  assert.deepStrictEqual([plain(p.saved()).boxes, mainBox(p).value, p.d.activeElement === mainBox(p)], [[{ text: 'yes', picks: [] }], 'yes', true]);
});

test('half-typed replies come back in the boxes of their posts, the one he typed in last in view', () => {
  const all = ['p1', 'p2', 'p3'].map((id) => post(id)), left = shown(CHANNEL, ...all);
  typeIn(left, replyBox(left, 'p2'), 'to two'); typeIn(left, replyBox(left, 'p1'), 'to one'); typeIn(left, mainBox(left), 'a post');
  sendIn(left, replyBox(left, 'p3'), 'on its way');
  const p = again(left), into = scrolls(p); p.send(CHANNEL); loads(p, ...all);
  assert.deepStrictEqual([...p.d.querySelectorAll('textarea')].map((t) => [t.value, t.disabled]), [['to one', false], ['to two', false], ['', false], ['a post', false]]);
  assert.deepStrictEqual([into.length, into[0] === replyBox(p, 'p1')], [1, true]);
  assert.deepStrictEqual(plain(p.saved()), plain(left.saved()));
});

test('a half-typed reply to a post not loaded comes back in a card that says which; sent, it shows there; the post, once loaded, takes the place of what the card had', () => {
  const left = shown(CHANNEL, post('p1', { html: 'first post', replies: [m('r1', { html: 'a reply' })] }));
  quotes(left, left.d.querySelector('.replies .msg'));
  typeIn(left, replyBox(left, 'p1'), 'agreed');
  const p = again(left); p.send(CHANNEL); loads(p, post('p8'), post('p9'));
  const card = cardOf(p, 'p1'), box = replyBox(p, 'p1');
  assert.deepStrictEqual(cards(p), ['p1', 'p8', 'p9'], 'it is older than those loaded');
  assert.deepStrictEqual([...card.querySelectorAll(':scope > .quote .sender, :scope > .quote .quote-text')].map((x) => x.textContent), ['Ben Doe', 'first post']);
  assert.deepStrictEqual([box.value, box.disabled, box.placeholder, card.querySelector('.reply .quote-text').textContent], ['agreed', false, 'Reply', 'a reply']);
  keyOn(p, box, 'Enter');
  const [s] = said(p, 'send');
  assert.deepStrictEqual([s.target, s.quoteId, bodies(card, '.replies .msg.pending')], [{ postId: 'p1' }, 'r1', ['agreed']]);
  went(p, s, 's1');
  assert.deepStrictEqual([bodies(card, '.replies .msg:not(.pending)'), card.querySelector('.react-bar')], [['agreed'], null], 'with none of what needs its post: no hover bar');
  sendIn(p, box, 'and more'); typeIn(p, box, 'half a thought'); box.focus();
  p.send({ type: 'older', more: false, messages: [post('p0'), post('p1', { html: 'first post', replies: [m('r1', { html: 'a reply' }), m('s1', { mine: true, html: 'agreed' })] }), post('p2')] });
  assert.deepStrictEqual(cards(p), ['p0', 'p1', 'p2', 'p8', 'p9'], 'among the posts');
  assert.deepStrictEqual([cardOf(p, 'p1') === card, replyBox(p, 'p1') === box, box.value, p.d.activeElement === box], [true, true, 'half a thought', true]);
  assert.deepStrictEqual([card.querySelector(':scope > .quote'), bodies(card)], [null, ['first post', 'a reply', 'agreed', 'and more']]);
  p.send({ type: 'messages', messages: [post('p1', { html: 'first post, edited' }), post('p10')] });
  assert.deepStrictEqual([cards(p), bodies(card, '.post')], [['p0', 'p1', 'p2', 'p8', 'p9', 'p10'], ['first post, edited']], 'from then on it is one like the others');
});

/** A page that comes back with a half-typed reply in the box of each of these posts, the last one typed in last. */
const halfTyped = (...ids) => page({ state: { ref: CINIT.ref, boxes: ids.map((id) => ({ text: 'half', picks: [], post: { ...QUESTION, id } })) } });
/** The page's list with a layout, as jsdom has none: each thing in it is 100 px high, a card's box at its end, and 10 px more for each message in a card. */
function laidOut(p) {
  const list = p.d.querySelector('.messages'), height = (these) => these.reduce((n, x) => n + 100 + 10 * x.querySelectorAll('.msg').length, 0);
  p.w.Element.prototype.getBoundingClientRect = function () { const these = [...list.children]; return { top: height(these.slice(0, these.indexOf(this.closest('.card')) + 1)) - 50 - list.scrollTop }; };
  Object.defineProperty(list, 'scrollHeight', { get: () => height([...list.children]) });
  return list;
}

test('older posts come in above what he is reading, which stays where it is: the first one there, or the box in the card whose post comes with them, the topmost of two', () => {
  const all = ['p0', 'p1', 'p2', 'p3'];
  for (const [typedIn, older, stays] of [[[], all, 'p8'], [['p1'], all, 'p1'], [['p1'], ['p2', 'p3'], 'p1'], [['p1', 'p3'], all, 'p3'], [['p3', 'p1'], all, 'p1']]) {
    const p = halfTyped(...typedIn), list = laidOut(p);
    p.send(CHANNEL); loads(p, post('p8'), post('p9'));
    assert.strictEqual(list.scrollTop, list.scrollHeight, 'at the end as it loads');
    list.scrollTop = 0;
    const top = () => replyBox(p, stays).getBoundingClientRect().top, was = top();
    p.send({ type: 'older', more: false, messages: older.map((id) => post(id)) });
    assert.deepStrictEqual([top(), list.scrollTop > 0], [was, true], `${typedIn} and ${older}`);
  }
});

test('a post not loaded that a poll brings, as one with a new reply, is shown in the card he has for it, which goes to its place once the older ones come', () => {
  const p = halfTyped('p1'); p.send(CHANNEL); loads(p, post('p8'), post('p9'));
  const card = cardOf(p, 'p1'), box = replyBox(p, 'p1'), p1 = post('p1', { html: 'first post', replies: [m('r1', { html: 'a reply' })] }); box.focus();
  p.send({ type: 'messages', messages: [p1, post('p10')] });
  assert.deepStrictEqual([cards(p), bodies(card), [...card.children].map((x) => x.classList[0])], [['p1', 'p8', 'p9', 'p10'], ['first post', 'a reply'], ['msg', 'replies', 'reply']]);
  p.send({ type: 'older', more: false, messages: [post('p0'), p1, post('p2')] });
  assert.deepStrictEqual(cards(p), ['p0', 'p1', 'p2', 'p8', 'p9', 'p10']);
  assert.deepStrictEqual([replyBox(p, 'p1') === box, box.value, p.d.activeElement === box], [true, 'half', true]);
});

test('one that a poll brings and he has no card for is last, and stays there as older ones come, as does what he is reading', () => {
  const p = page(), list = laidOut(p); p.send(CHANNEL); loads(p, post('p8'), post('p9'));
  p.send({ type: 'messages', messages: [post('p1')] }); list.scrollTop = 0;
  const top = () => replyBox(p, 'p8').getBoundingClientRect().top, was = top();
  p.send({ type: 'older', more: false, messages: [post('p0'), post('p1'), post('p2')] });
  assert.deepStrictEqual([cards(p), top()], [['p0', 'p2', 'p8', 'p9', 'p1'], was]);
});

test('a message he sends shows at the end, which comes into view; a reply shows under its post, and the list stays where it is', () => {
  const p = shown(CHANNEL, post('p1'), post('p2')), list = laidOut(p);
  for (const [box, at] of [[replyBox(p, 'p1'), () => 7], [mainBox(p), () => list.scrollHeight]]) { list.scrollTop = 7; sendIn(p, box, 'hello'); assert.strictEqual(list.scrollTop, at()); }
});

test('messages whose answer the page had not heard come back as on their way, and are asked after once the chat has loaded; none is sent again but by Retry', () => {
  const left = shown(CHAT, m('1', { html: 'the question' })), ta = mainBox(left);
  quotes(left, left.d.querySelector('.msg'));
  typeIn(left, ta, '@pri'); keyOn(left, ta, 'Enter');
  const a = sendIn(left, ta, ta.value + 'yes'), b = sendIn(left, ta, 'and more');
  const DAY = 24 * 3600000, state = plain(left.saved()); state.outs[0].at -= DAY;
  const p = page({ state }); p.send(CHAT);
  assert.deepStrictEqual(said(p, 'look'), []);
  loads(p, m('1', { html: 'the question', time: new Date(state.outs[0].at).toISOString() }));
  assert.deepStrictEqual([bodies(p.d), bodies(p.d, '.msg.mine.pending'), p.d.querySelector('.msg.pending .quote-text').textContent], [['the question', a.text, 'and more'], [a.text, 'and more'], 'the question']);
  const [asked, sentThen] = [...p.d.querySelectorAll('.msg > .meta .time')].map((x) => x.textContent);
  assert.ok(asked === sentThen && asked, 'with the time he sent it');
  assert.deepStrictEqual(said(p, 'look').map(({ ago, ...x }) => [x, Math.round(ago / DAY)]),
    [[{ type: 'look', pendingId: a.pendingId, text: a.text }, 1], [{ type: 'look', pendingId: b.pendingId, text: 'and more' }, 0]]);
  went(p, b, 's2'); failed(p, a);
  assert.deepStrictEqual([bodies(p.d, '.msg:not(.pending)'), bodies(p.d, '.msg.pending'), said(p, 'send')], [['the question', 'and more'], [a.text], []]);
  assert.deepStrictEqual(plain(p.saved()).outs, [state.outs[0]]);
  p.d.querySelector('.msg.pending button.retry').click();
  assert.deepStrictEqual([said(p, 'send'), a.quoteId, a.mentions.length], [[a], '1', 1], 'as it was the first time');
});

test('in a channel each comes back in its place: under its post, in a card for one not loaded, or among the posts', () => {
  const left = shown(CHANNEL, post('p1', { html: 'first post' }), post('p2'));
  const sent = [sendIn(left, replyBox(left, 'p1'), 'to one'), sendIn(left, replyBox(left, 'p2'), 'to two'), sendIn(left, mainBox(left), 'a post')];
  const p = again(left), into = scrolls(p); p.send(CHANNEL); loads(p, post('p2'), post('p3'));
  const places = () => [bodies(cardOf(p, 'p1'), '.replies .msg'), bodies(cardOf(p, 'p2'), '.replies .msg'), p.d.querySelector('.messages').lastElementChild.querySelector('.body').textContent];
  assert.deepStrictEqual([places(), cards(p)], [[['to one'], ['to two'], 'a post'], ['p1', 'p2', 'p3']]);
  assert.deepStrictEqual(said(p, 'look').map((x) => [x.pendingId, x.target]), [[sent[0].pendingId, { postId: 'p1' }], [sent[1].pendingId, { postId: 'p2' }], [sent[2].pendingId, undefined]]);
  assert.deepStrictEqual([into.length, into[0] === cardOf(p, 'p2').querySelector('.msg.pending')], [1, true], 'the last reply in view');
  typeIn(p, replyBox(p, 'p1'), 'and one more');
  assert.deepStrictEqual(plain(p.saved()).boxes, [{ text: 'and one more', picks: [], post: { ...QUESTION, id: 'p1', text: 'first post' } }], 'he can reply in that card');
  typeIn(p, replyBox(p, 'p1'), '');
  sent.forEach((s, i) => went(p, s, 's' + i));
  assert.deepStrictEqual([places(), cards(p), p.d.querySelector('.pending'), plain(p.saved())], [[['to one'], ['to two'], 'a post'], ['p1', 'p2', 'p3', 's2'], null, { ref: CINIT.ref }]);
});

test('a message that failed keeps the tab as unsent text does, until it has gone out; one on its way for the first time does not', () => {
  const p = shown(CHAT, m('1')), told = () => said(p, 'dirty').map((x) => x.on);
  const a = sendIn(p, mainBox(p), 'one');
  assert.deepStrictEqual(told(), [true, false], 'typed, then sent');
  failed(p, a);
  assert.deepStrictEqual(told(), [true, false, true]);
  went(p, sendIn(p, mainBox(p), 'two'), '2');
  p.d.querySelector('button.retry').click();
  assert.deepStrictEqual(told(), [true, false, true], 'the other sent, and this one tried again');
  went(p, a, '3'); failed(p, a);
  assert.deepStrictEqual(told(), [true, false, true, false], 'whatever comes after that');
});

test('a page that comes back says first whether it has unsent text in it; a new one has nothing to say', () => {
  const boxes = [{ text: ' \n', picks: [], quote: QUESTION }, { text: 'half', picks: [], post: { ...QUESTION, id: 'p1' } }];
  for (const [held, on] of [[{}, false], [{ boxes: boxes.slice(0, 1) }, false], [{ boxes }, true], [{ outs: [{ pendingId: 'p', at: 1, text: 'hello', mentions: [] }] }, true]]) {
    assert.deepStrictEqual(page({ state: { ref: CINIT.ref, ...held }, storage: store() }).posted, [{ type: 'dirty', on }, { type: 'ready', ...(on ? { typed: ['Teams'] } : {}) }]);
  }
  assert.deepStrictEqual(page({ storage: store() }).posted, [{ type: 'ready' }]);
});

test('ready, and the answer when the host asks, name the tabs whose pages hold text not sent, or a message nobody has answered', () => {
  const shared = store(), left = page({ tab: 'left', shared }), p = page({ shared });
  left.send(CHAT);
  const answer = () => { p.send({ type: 'typed' }); return p.posted.at(-1); };
  assert.deepStrictEqual(answer(), { type: 'typed', typed: [] });
  typeIn(left, mainBox(left), 'hello');
  assert.deepStrictEqual([answer(), page({ tab: 'new', shared }).posted], [{ type: 'typed', typed: ['left'] }, [{ type: 'ready', typed: ['left'] }]]);
  keyOn(left, mainBox(left), 'Enter');
  assert.deepStrictEqual(answer(), { type: 'typed', typed: ['left'] });
  went(left, said(left, 'send')[0], '1');
  assert.deepStrictEqual(answer(), { type: 'typed', typed: [] });
});

test('an answer that comes before the chat has loaded: a message that went out is not asked after, one that failed is', () => {
  const outs = ['a', 'b'].map((pendingId) => ({ pendingId, at: Date.now(), text: 'message ' + pendingId, mentions: [] }));
  const p = page({ state: { ref: INIT.ref, outs } }); p.send(CHAT);
  went(p, outs[0], 's1'); failed(p, outs[1]);
  loads(p, m('s1', { mine: true, html: 'message a' }));
  assert.deepStrictEqual([bodies(p.d), bodies(p.d, '.pending'), p.d.querySelector('.error'), said(p, 'look').map((x) => x.pendingId)], [['message a', 'message b'], ['message b'], null, ['b']]);
  assert.deepStrictEqual(said(p, 'dirty').map((x) => x.on), [true], 'that one still keeps the tab');
});

test('loaded a second time, the page has each still, once, and asks again after one it has no word of', () => {
  const p = shown(CHANNEL, post('p1', { html: 'first post' }), post('p2'));
  const a = sendIn(p, replyBox(p, 'p1'), 'failed'); failed(p, a);
  sendIn(p, mainBox(p), 'on its way'); typeIn(p, replyBox(p, 'p1'), 'half');
  for (let i = 0; i < 2; i++) loads(p, post('p2'));
  p.send({ type: 'messages', messages: [post('p2')] });   // a poll's: nothing is asked again
  assert.deepStrictEqual([cards(p), bodies(p.d, '.pending'), replyBox(p, 'p1').value], [['p1', 'p2'], ['failed', 'on its way'], 'half']);
  assert.deepStrictEqual(said(p, 'look').map((x) => x.pendingId), [a.pendingId, a.pendingId], 'the other is on its way for the first time');
  failed(p, a); failed(p, a);
  assert.strictEqual(p.d.querySelectorAll('.error').length, 1);
});

// ---- images he pastes into a box (note 310, "An image he pastes"). A file's bytes here are its name, so that a test can
// tell which one is where
const LOST = 'Image not kept: paste it again';
const until = async (is) => { for (let i = 0; i < 400 && !is(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(is(), String(is)); };
/** Lets the page read pictures, which jsdom can't: each is 800 by 400, and one named broken.png can't be read. With
 *  `later`, each waits for the test to call its turn there. */
function canRead(p, later) {
  p.w.createImageBitmap = async (file) => {
    if (later) await new Promise((go) => later.push(go));
    if (file.name === 'broken.png') throw new Error('The source image could not be decoded.');
    return { width: 800, height: 400, close() {} };
  };
  return p;
}
const image = (name) => ({ type: 'image/png', data: Buffer.from(name).toString('base64'), width: 800, height: 400, size: name.length });
const nameOf = (img) => Buffer.from(img.src.split(',')[1], 'base64').toString();
const names = (box) => [...box.querySelectorAll('img.inline')].map(nameOf);
/** Pastes files by their names; whether the page took the paste, which is the box's own otherwise. */
function pasteIn(p, ta, ...files) {
  const e = new p.w.Event('paste', { bubbles: true, cancelable: true });
  const items = files.map((name) => new p.w.File([name], name, { type: name.endsWith('.pdf') ? 'application/pdf' : 'image/png' })).map((f) => ({ kind: 'file', type: f.type, getAsFile: () => f }));
  e.clipboardData = { items, getData: () => (files.length ? '' : 'some text') };
  ta.dispatchEvent(e);
  return e.defaultPrevented;
}
/** What is above a box: each image by its name, else the words there. */
const above = (ta) => { const row = ta.parentElement.querySelector(':scope > .pasted'); return row.hidden ? [] : [...row.children].map((x) => (x.querySelector('img') ? nameOf(x.querySelector('img')) : x.firstChild.textContent)); };
const allRead = (p) => until(() => ![...p.d.querySelectorAll('textarea')].some((ta) => above(ta).includes('…')));
const paste = async (p, ta, ...files) => { pasteIn(p, ta, ...files); await allRead(p); };
const dropOf = (ta, i) => ta.parentElement.querySelectorAll('.pasted button.drop')[i];

test('an image he pastes shows above the box, and Enter sends it with the text, or by itself; its message shows it at once', async () => {
  const p = canRead(shown(CHAT, m('1'))), ta = mainBox(p);
  assert.deepStrictEqual([pasteIn(p, ta), above(ta)], [false, []], "text is the box's own");
  assert.deepStrictEqual([pasteIn(p, ta, 'a.png', 'b.png'), above(ta)], [true, ['…', '…']]);
  await allRead(p);
  assert.deepStrictEqual(above(ta), ['a.png', 'b.png']);
  const s = sendIn(p, ta, 'a < b');
  assert.deepStrictEqual([s.text, s.images, ta.value, above(ta)], ['a < b', [image('a.png'), image('b.png')], '', []]);
  await paste(p, ta, 'c.png');
  for (const [blank, i] of [['', 1], [' \n', 2]]) {
    if (i === 2) await paste(p, ta, 'c.png');
    const { text, images } = sendIn(p, ta, blank);
    assert.deepStrictEqual([text, images, said(p, 'send').length], ['', [image('c.png')], i + 1]);
  }
  const pending = [...p.d.querySelectorAll('.msg.pending')];
  assert.deepStrictEqual(pending.map((x) => [x.querySelector('.body').textContent, x.querySelectorAll('.body br').length, names(x)]), [['a < b', 2, ['a.png', 'b.png']], ['', 0, ['c.png']], ['', 0, ['c.png']]], 'with no Download on it: the host has yet to have it');
  assert.deepStrictEqual(said(p, 'media'), []);
});

test('it goes with the post or the reply whose box he pasted it into, with a quote there too; × takes one out', async () => {
  const p = canRead(shown(CHANNEL, post('p1', { html: 'the question' }), post('p2'))), box = replyBox(p, 'p1');
  await paste(p, box, 'a.png', 'b.png');
  quotes(p, cardOf(p, 'p1').querySelector('.post'));
  await paste(p, mainBox(p), 'c.png');
  assert.deepStrictEqual([box, replyBox(p, 'p2'), mainBox(p)].map(above), [['a.png', 'b.png'], [], ['c.png']]);
  mainBox(p).focus(); dropOf(box, 0).click();
  assert.deepStrictEqual([above(box), p.d.activeElement === box, box.previousElementSibling.className], [['b.png'], true, 'quote']);
  keyOn(p, box, 'Enter'); keyOn(p, mainBox(p), 'Enter');
  assert.deepStrictEqual(said(p, 'send').map((x) => [x.target, x.quoteId, x.images]), [[{ postId: 'p1' }, 'p1', [image('b.png')]], [undefined, undefined, [image('c.png')]]]);
  await paste(p, box, 'd.png'); dropOf(box, 0).click(); keyOn(p, box, 'Enter');
  assert.deepStrictEqual([above(box), said(p, 'send').length], [[], 2], 'nothing left to send');
});

test('Enter while an image is still being read sends the message once it is, with one pasted meanwhile, and only once', async () => {
  const later = [], p = canRead(shown(CHAT, m('1')), later), ta = mainBox(p), next = async () => { await until(() => later.length); later.shift()(); };
  pasteIn(p, ta, 'a.png'); typeIn(p, ta, 'look'); keyOn(p, ta, 'Enter'); keyOn(p, ta, 'Enter');
  assert.deepStrictEqual([said(p, 'send'), ta.readOnly, ta.value], [[], true, 'look'], 'what he types now would be lost');
  pasteIn(p, ta, 'b.png');
  await next(); await until(() => above(ta).includes('a.png'));
  assert.deepStrictEqual(said(p, 'send'), []);
  await next(); await until(() => said(p, 'send').length);
  await new Promise((r) => setTimeout(r, 20));
  assert.deepStrictEqual([said(p, 'send').map((x) => [x.text, x.images]), ta.readOnly, ta.value, above(ta)], [[['look', [image('a.png'), image('b.png')]]], false, '', []]);
});

test("one that can't go is left out with the reason, and an Enter that waited for it doesn't send the rest", async () => {
  const p = canRead(shown(CHAT, m('1'))), ta = mainBox(p);
  pasteIn(p, ta, 'broken.png'); typeIn(p, ta, 'look'); keyOn(p, ta, 'Enter');
  await until(() => !ta.readOnly);
  assert.deepStrictEqual([above(ta), ta.value, said(p, 'send')], [["This image can't be read"], 'look', []]);
  await paste(p, ta, 'a.png', 'report.pdf');
  assert.deepStrictEqual(above(ta), ['a.png', 'Only PNG, JPEG, GIF and WebP images can be pasted here']);
  keyOn(p, ta, 'Enter');
  assert.deepStrictEqual([said(p, 'send').map((x) => x.images), above(ta)], [[[image('a.png')]], []]);
});

test("one he takes out while it is being read is gone: it doesn't come back, nor does a word on it, and an Enter that waited for it sends nothing", async () => {
  const later = [], p = canRead(shown(CHAT, m('1')), later), ta = mainBox(p);
  for (const name of ['a.png', 'broken.png']) {
    pasteIn(p, ta, name); typeIn(p, ta, 'look'); keyOn(p, ta, 'Enter'); await until(() => later.length);
    dropOf(ta, 0).click(); later.shift()(); await until(() => !ta.readOnly);
    assert.deepStrictEqual([above(ta), ta.value, said(p, 'send')], [[], 'look', []], name);
  }
  typeIn(p, ta, '');
  assert.deepStrictEqual(plain(p.saved()), { ref: INIT.ref });
});

test('each image has the room those before it in its message leave, of the 4 MB Teams takes', async () => {
  const p = canRead(shown(CHANNEL, post('p1'))), rooms = [], read = p.w.readImage;
  p.w.readImage = (file, room) => { rooms.push([file.name, 4e6 - room]); return read(file, room); };
  await paste(p, mainBox(p), 'one.png', 'two.png'); await paste(p, mainBox(p), 'three.png'); await paste(p, replyBox(p, 'p1'), 'four.png');
  assert.deepStrictEqual(rooms, [['one.png', 0], ['two.png', 12], ['three.png', 24], ['four.png', 0]]);
});

test('sent, its images stay as they are, now with Download and Open: the host is asked only for those the page has not got', async () => {
  const p = canRead(shown(CHAT, m('1'))), ta = mainBox(p), sent = (s, id, ...urls) => { p.send({ type: 'sent', pendingId: s.pendingId, message: m(id, { mine: true, html: urls.map((u) => `<img src="${u}">`).join(''), images: urls }) }); return p.d.querySelector(`.msg[data-id="${id}"]`); };
  await paste(p, ta, 'a.png', 'b.png'); const one = sent(sendIn(p, ta, ''), '2', H1, H2);
  assert.deepStrictEqual([names(one), [...one.querySelectorAll('.media-actions button')].map((b) => b.textContent), said(p, 'media')], [['a.png', 'b.png'], ['Download', 'Open', 'Download', 'Open'], []]);
  p.send({ type: 'messages', messages: [m('2', { mine: true, html: `edited <img src="${H1}"><img src="${H2}">`, images: [H1, H2] })] });
  assert.deepStrictEqual([names(p.d.querySelector('.msg[data-id="2"]')), said(p, 'media')], [['a.png', 'b.png'], []], 'also drawn again');
  await paste(p, ta, 'c.png'); const other = sent(sendIn(p, ta, ''), '3', H1, H2);
  assert.deepStrictEqual([names(other), said(p, 'media').map((x) => [x.id, x.index])], [[], [['3', 0], ['3', 1]]], "not as many as he sent: which is which can't be told");
});

test('a sent reply keeps its images too, under its post; with that not loaded, no Download, until it is', async () => {
  const p = canRead(halfTyped('p1')); p.send(CHANNEL); loads(p, post('p2'));
  const reply = (id) => m(id, { mine: true, html: `<img src="${H1}">`, images: [H1] }), shows = (id) => { const x = p.d.querySelector(`.msg[data-id="${id}"]`); return [names(x), x.querySelectorAll('.media-actions').length]; };
  for (const [postId, id] of [['p1', 'r1'], ['p2', 'r2']]) {
    await paste(p, replyBox(p, postId), id + '.png');
    p.send({ type: 'sent', pendingId: sendIn(p, replyBox(p, postId), '').pendingId, message: reply(id) });
  }
  assert.deepStrictEqual([shows('r1'), shows('r2')], [[['r1.png'], 0], [['r2.png'], 1]]);
  p.send({ type: 'older', more: false, messages: [post('p1', { replies: [reply('r1')] })] });
  assert.deepStrictEqual([shows('r1'), said(p, 'media')], [[['r1.png'], 1], []]);
});

test('Retry sends its images again', async () => {
  const p = canRead(shown(CHAT, m('1'))), ta = mainBox(p);
  await paste(p, ta, 'a.png'); const s = sendIn(p, ta, 'look'); failed(p, s);
  p.d.querySelector('button.retry').click();
  assert.deepStrictEqual([said(p, 'send'), s.images], [[s, s], [image('a.png')]]);
  loads(p, m('1'));
  assert.deepStrictEqual(names(p.d.querySelector('.msg.pending')), ['a.png'], 'the chat loaded a second time');
});

test("an image counts as typed; over a reload only its size is kept, and its place says to paste it again: it isn't sent without", async () => {
  const storage = store(), left = canRead(page({ storage })), box = mainBox(left); left.send(CHAT); loads(left, m('1'));
  await paste(left, box, 'a.png', 'bb.png');
  const kept = { ref: INIT.ref, boxes: [{ text: '', picks: [], images: [{ size: 5 }, { size: 6 }] }] };
  assert.deepStrictEqual([plain(left.saved()), JSON.parse(storage.getItem('chirp.conversation:Teams')), said(left, 'dirty').map((x) => x.on)], [kept, kept, [true]]);
  left.send({ type: 'typed' });
  assert.deepStrictEqual(left.posted.at(-1), { type: 'typed', typed: ['Teams'] });
  const p = canRead(again(left)), ta = mainBox(p); p.send(CHAT); loads(p, m('1'));
  assert.deepStrictEqual([p.posted[0], above(ta), plain(p.saved())], [{ type: 'dirty', on: true }, [LOST, LOST], kept]);
  typeIn(p, ta, 'look'); keyOn(p, ta, 'Enter');
  assert.deepStrictEqual([said(p, 'send'), ta.value, above(ta)], [[], 'look', [LOST, LOST, 'Paste the image again, or remove it, to send this']]);
  await paste(p, ta, 'c.png');
  assert.deepStrictEqual(above(ta), ['c.png', LOST], "in the first one's place");
  dropOf(ta, 1).click(); keyOn(p, ta, 'Enter');
  assert.deepStrictEqual(said(p, 'send').map((x) => [x.text, x.images]), [['look', [image('c.png')]]]);
});

test("a message with images that nobody answered is asked after by their sizes; if it didn't go out it can only be removed, as they are gone", async () => {
  const left = canRead(shown(CHAT, m('1'))); await paste(left, mainBox(left), 'a.png');
  const s = sendIn(left, mainBox(left), 'look'), t = sendIn(left, mainBox(left), 'no image');
  assert.deepStrictEqual(plain(left.saved()).outs.map((x) => x.images), [[{ size: 5 }], undefined]);
  const p = again(left); p.send(CHAT); loads(p, m('1'));
  assert.deepStrictEqual([bodies(p.d, '.pending'), said(p, 'media'), said(p, 'look').map((x) => [x.text, x.images])], [['look[image]', 'no image'], [], [['look', [{ size: 5 }]], ['no image', undefined]]]);
  failed(p, s); failed(p, t);
  const says = () => [...p.d.querySelectorAll('.pending .error')].map((x) => [x.firstChild.textContent, x.querySelector('button').textContent]);
  assert.deepStrictEqual(says(), [["Not sent. It can't be sent again: a pasted image isn't kept over a reload.", 'Remove'], ['Not sent', 'Retry']]);
  p.d.querySelector('.error button').click();
  assert.deepStrictEqual([bodies(p.d), plain(p.saved()).outs.map((x) => x.text), said(p, 'dirty').map((x) => x.on)], [['hi', 'no image'], ['no image'], [true]]);
  went(p, t, '2'); failed(p, s);
  assert.deepStrictEqual([bodies(p.d), plain(p.saved()), said(p, 'dirty').map((x) => x.on)], [['hi', 'no image'], { ref: INIT.ref }, [true, false]]);
});

test('one found in Teams after a reload shows the images Teams has, as the page has them no more', async () => {
  const left = canRead(shown(CHAT, m('1'))); await paste(left, mainBox(left), 'a.png');
  const s = sendIn(left, mainBox(left), 'look'), p = again(left); p.send(CHAT); loads(p, m('1'));
  p.send({ type: 'sent', pendingId: s.pendingId, message: m('2', { mine: true, html: `look<br><img src="${H1}">`, images: [H1] }) });
  assert.deepStrictEqual([names(p.d.querySelector('.msg[data-id="2"]')), said(p, 'media').map((x) => [x.id, x.index])], [[], [['2', 0]]]);
});

test('the end of the list stays in view as he sends an image, in a reply too, and as it gets its height, on its way and once sent; not if he has scrolled up', async () => {
  const p = canRead(shown(CHANNEL, post('p1'))), list = p.d.querySelector('.messages'); let loaded = 0;
  const height = () => 1000 + 50 * list.querySelectorAll('.msg').length + loaded;
  Object.defineProperty(list, 'scrollHeight', { get: height });
  const send = async (ta) => { await paste(p, ta, 'a.png'); return sendIn(p, ta, ''); };
  const goes = (s, id) => p.send({ type: 'sent', pendingId: s.pendingId, message: post(id, { mine: true, html: `<img src="${H1}">`, images: [H1] }) });
  const grows = (of) => { loaded += 300; p.d.querySelector(`.msg${of} img.inline`).dispatchEvent(new p.w.Event('load')); return height() - list.scrollTop; };
  for (const [ta, id] of [[mainBox(p), 'p2'], [replyBox(p, 'p1'), 'r1']]) {
    list.scrollTop = height(); const s = await send(ta);
    assert.deepStrictEqual([height() - list.scrollTop, grows('.pending')], [0, 0], id);
    goes(s, id); assert.strictEqual(grows(`[data-id="${id}"]`), 0, id);
  }
  const s = await send(mainBox(p)); list.scrollTop = 7; goes(s, 'p3'); grows('[data-id="p3"]');
  const reply = await send(replyBox(p, 'p1')); grows('.pending'); goes(reply, 'r2'); grows('[data-id="r2"]');
  assert.strictEqual(list.scrollTop, 7);
});

test('the end of the list stays in view as images, or a word on one, take their height from it; not if he has scrolled up', async () => {
  const left = canRead(shown(CHAT, m('1'))); await paste(left, mainBox(left), 'a.png');
  const p = canRead(again(left)); p.send(CHAT); loads(p, m('1'));
  const ta = mainBox(p), list = p.d.querySelector('.messages'), row = p.d.querySelector('.composer > .pasted'); let top = 1000;
  const height = () => 500 - (row.hidden ? 0 : 70) - (row.querySelector('.note') ? 50 : 0), end = () => 1000 - height();
  Object.defineProperties(list, { scrollHeight: { get: () => 1000 }, clientHeight: { get: height }, scrollTop: { get: () => Math.min(top, end()), set: (to) => { top = to; } } });
  list.scrollTop = end(); keyOn(p, ta, 'Enter');
  assert.deepStrictEqual([above(ta).length, end(), list.scrollTop], [2, 620, 620], 'told to paste it again');
  dropOf(ta, 0).click(); list.scrollTop = end(); await paste(p, ta, 'b.png');
  assert.deepStrictEqual([above(ta).length, end(), list.scrollTop], [1, 570, 570]);
  list.scrollTop = 100; await paste(p, ta, 'report.pdf');
  assert.deepStrictEqual([above(ta).length, end(), list.scrollTop], [2, 620, 100]);
});

test('with no image the row above a box is hidden and takes no room: a flex box needs a rule for that, which jsdom does without', () => {
  const p = shown(CHANNEL, post('p1'));
  assert.deepStrictEqual([...p.d.querySelectorAll('.pasted')].map((row) => row.hidden), [true, true]);
  assert.match(CSS, /^\.pasted\[hidden\] \{ display: none; \}$/m);
});

// ---- people's status (note 331)
test('a chat of two has the other\'s status beside its name, and the header follows it', () => {
  const p = page(), line = () => p.d.querySelector('.header .person-status');
  assert.strictEqual(line().hidden, true, 'none before the page is told');
  p.send({ ...INIT, title: 'Ben Doe', status: { kind: 'away', text: 'Be right back' } });
  assert.strictEqual(line().hidden, false); assert.strictEqual(line().textContent, 'Be right back');
  assert.ok(line().querySelector('.status-dot.away'));
  const header = { type: 'header', title: 'Ben Doe', members: [], people: [] };
  p.send({ ...header, status: { kind: 'available', text: 'Available' } });
  assert.strictEqual(line().textContent, 'Available'); assert.ok(line().querySelector('.status-dot.available')); assert.strictEqual(line().querySelector('.away'), null);
  p.send({ ...header, status: null }); assert.strictEqual(line().hidden, true);
  p.send(INIT); assert.strictEqual(line().hidden, true, 'none for a group');
  assert.ok(/\.person-status\[hidden\]\s*\{[^}]*display:\s*none/.test(CSS), 'a flex box with hidden set stays laid out');
});
