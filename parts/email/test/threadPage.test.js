'use strict';
// A thread tab's page script, run in jsdom with a fake acquireVsCodeApi, as Teams' conversation page is tested.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const path = require('node:path');
const { JSDOM } = require('jsdom');

const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'media', 'thread.js'), 'utf8');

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

function page({ state } = {}) {
  const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
  const w = dom.window, posted = []; let saved = state;
  const opened = vscodeOpens(w);
  w.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))), getState: () => saved, setState: (s) => { saved = s; } });
  w.eval(SCRIPT);
  const send = (data) => w.dispatchEvent(new w.MessageEvent('message', { data }));
  return { w, d: w.document, posted, send, saved: () => saved, opened };
}
const m = (id, over) => Object.assign({
  id, from: 'Ana Silva', to: ['Ben Carter'], cc: [], when: '13:30', segments: ['hello'], attachments: [], mine: false,
}, over);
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
  assert.deepStrictEqual(p.posted.slice(1), [{ type: 'openLink', url }]);
  assert.deepStrictEqual(p.opened, [], 'VS Code opens nothing of its own: the link has no href of its own');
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

// ---- Ask (note 117)
const CSS = fs.readFileSync(path.join(__dirname, '..', 'media', 'thread.css'), 'utf8');
const askOf = (box) => box.querySelector(':scope > button.ask');
const footerAsk = (p) => p.d.querySelector('.ask-footer a');

test("the footer's Ask: after the reply box, there once the host says so, with its tooltip; a click posts openChat; notes are text", () => {
  const p = page();
  p.send(thread([m('1')]));
  const foot = p.d.querySelector('.ask-footer');
  assert.strictEqual(foot.hidden, true, 'no command: no Ask');
  assert.strictEqual(p.d.body.lastElementChild, foot);
  p.send({ type: 'chat', chat: true });
  assert.strictEqual(foot.hidden, false);
  assert.strictEqual(footerAsk(p).textContent, 'Ask');
  assert.strictEqual(footerAsk(p).title, "Open this email thread's Claude chat");
  // Sean, 2026-12-10: "the Ask links in the main tab, can we do pills?"
  assert.ok(footerAsk(p).classList.contains('pill'), 'the Ask is a pill');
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
