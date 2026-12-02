'use strict';
// A conversation tab's page script, run in jsdom with a fake acquireVsCodeApi.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { JSDOM } = require('jsdom');

const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'media', 'conversation.js'), 'utf8');
const CSS = fs.readFileSync(path.join(__dirname, '..', 'media', 'conversation.css'), 'utf8');

function page() {
  const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
  const w = dom.window, posted = []; let saved;
  w.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))), getState: () => saved, setState: (s) => { saved = s; } });
  w.eval(SCRIPT);
  const send = (data) => w.dispatchEvent(new w.MessageEvent('message', { data }));
  return { w, d: w.document, posted, send, saved: () => saved };
}
const m = (id, o) => Object.assign({ id, from: 'Ben Carter', mine: false, time: '2026-11-18T15:52:00Z', html: 'hi', reactions: [], attachments: [] }, o);
const INIT = { type: 'init', ref: { kind: 'chat', id: 'c1' }, title: 'Design Team Chat', members: ['Sean Ahn', 'Mia Torres'], kind: 'chat' };

test('init: header, saved state, ready posted first', () => {
  const p = page();
  assert.deepStrictEqual(p.posted[0], { type: 'ready' });
  p.send(INIT);
  assert.strictEqual(p.d.querySelector('.header .title').textContent, 'Design Team Chat');
  assert.strictEqual(p.d.querySelector('.header .members').textContent, 'Sean Ahn, Mia Torres');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.saved())), { ref: { kind: 'chat', id: 'c1' } });
});

test('renders oldest first and own on the right', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, more: true, messages: [m('1', { html: 'first' }), m('2', { html: 'second', mine: true, from: 'Sean Ahn' })] });
  const msgs = [...p.d.querySelectorAll('.messages .msg')];
  assert.deepStrictEqual(msgs.map((x) => x.querySelector('.body').textContent), ['first', 'second']);
  assert.deepStrictEqual(msgs.map((x) => x.classList.contains('mine')), [false, true]);
  assert.strictEqual(msgs[0].querySelector('.sender').textContent, 'Ben Carter');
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

test('links open through the host', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: '<a href="https://example.com/a">a</a>', attachments: [{ name: 'deck.pptx', url: 'https://contoso.sharepoint.com/deck.pptx' }] })] });
  p.d.querySelector('.body a').dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  p.d.querySelector('.attachments a').dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'link'), [{ type: 'link', url: 'https://example.com/a' }, { type: 'link', url: 'https://contoso.sharepoint.com/deck.pptx', attachment: 'deck.pptx' }]);
  assert.strictEqual(p.d.querySelector('.attachments a').textContent, 'deck.pptx');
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
  box.value = 'half a thought';
  p.send({ type: 'messages', messages: [m('p1', { replies: [m('r1', { html: 'someone replied' })] })] });
  const after = p.d.querySelector('.card .reply textarea');
  assert.strictEqual(after.value, 'half a thought');
  assert.strictEqual(after, box, 'the same box, so focus stays too');
  box.value = 'sent now'; box.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  p.send({ type: 'messages', messages: [m('p1', { replies: [m('r1', { html: 'someone replied' }), m('r2', { html: 'another' })] })] });
  assert.ok(p.d.querySelector('.card .replies .msg.pending'), 'a pending reply stays until it is answered');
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
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'link').at(-1), { type: 'link', url: 'https://contoso.sharepoint.com/report.html', attachment: 'report.html' });
});

test('hovering a reaction shows who reacted', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { reactions: [{ emoji: '👍', count: 2, who: 'Like: Ben Carter, You' }] })] });
  const r = p.d.querySelector('.reactions .reaction');
  assert.strictEqual(r.textContent, '👍 2');
  assert.strictEqual(r.getAttribute('title'), 'Like: Ben Carter, You');
});

// ---- reactions: chips toggle mine, a hover bar of quick ones, and a picker with every emoji
const EMOJI_DATA = fs.readFileSync(path.join(__dirname, '..', 'media', 'emoji-data.js'), 'utf8');
function emojiPage() {
  const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window, posted = [];
  w.acquireVsCodeApi = () => ({ postMessage: (x) => posted.push(JSON.parse(JSON.stringify(x))), getState: () => undefined, setState: () => {} });
  w.eval(EMOJI_DATA); w.eval(SCRIPT);
  const send = (data) => w.dispatchEvent(new w.MessageEvent('message', { data }));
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
  assert.deepStrictEqual([card.querySelector('.sender').textContent, card.querySelector('.quote-text').textContent], ['Ben Carter', 'are you all ok?']);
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
  assert.strictEqual(p.d.querySelector('.msg.pending .quote .sender').textContent, 'Ben Carter');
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
  assert.strictEqual(foot.querySelector('a').textContent, 'Ask');
  // Sean, 2026-12-02: "the Ask link in the main editor tabs' footers, does not have tooltip"
  assert.strictEqual(foot.querySelector('a').title, "Open this conversation's Claude chat and ask for the latest");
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
  assert.strictEqual(c.d.querySelector('.footer a').title, "Open this channel's Claude chat and ask for the latest", 'a channel says so');
});
