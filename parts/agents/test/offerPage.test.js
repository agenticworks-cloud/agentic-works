'use strict';
// The to-do that is offered under a chat's answer (note 290), as the real page draws it in a DOM, driven as the host does.
const test = require('node:test');
const assert = require('node:assert');
const { JSDOM, VirtualConsole } = require('jsdom');
const { getHtml } = require('../src/webview');

const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
const OFFER = { text: 'Check whether the errors are gone, in 1 day' };
// added: its alert is at 10:04 PM, a day that is the same in every year's calendar words
const due = new Date(); due.setDate(due.getDate() + 1); due.setHours(22, 4, 0, 0);
const ADDED = { ...OFFER, due: due.getTime() }, DAY = due.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const DONE = { kind: 'result', ok: true, duration_ms: 1200, at: 'u-1', session: 's-1', cost: 0.5, costTurn: 0.1 }, OVER = { kind: 'busy', busy: false };
const MODEL = { value: '', label: 'default · Opus 5.5', title: '', efforts: [], defaultEffort: '' };

/** A page with two chats, 'a' in front, each after a turn that answered; `touch`: as it is on a screen that can't hover. */
function chat(t, { touch = false } = {}) {
  const out = [], faults = [], virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', (e) => faults.push(e));
  const html = getHtml({ nonce: 'n', cspSource: 'x' }).replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '').replace('@media (hover: none)', (was) => (touch ? '@media screen' : was));
  const { window: w } = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole, beforeParse(win) {
    win.acquireVsCodeApi = () => ({ postMessage: (m) => { if (m.type !== 'frame') out.push(JSON.parse(JSON.stringify(m))); }, setState() {}, getState: () => null });
    win.HTMLElement.prototype.scrollIntoView = () => {};
  } });
  t.after(() => { w.close(); assert.deepStrictEqual(faults, []); });
  const d = w.document, now = { a: {}, b: {} }, host = (m) => w.dispatchEvent(new w.MessageEvent('message', { data: m }));
  const tab = (id) => ({ id, kind: 'claude', title: 'Chat ' + id, busy: false, attention: false, started: true, icon: 'claude', actualModel: '', backend: '', queued: 0, ide: false, approvals: '', topic: 'acme login',
    model: '', models: [MODEL], effort: '', efforts: [{ value: '', label: 'default' }], fast: false, fastState: '', mode: 'default', modes: ['default', 'plan'], context: null, cache: null, chips: [], waiting: null, ...now[id] });
  const o = {
    w, d, out, host,
    /** Chat `id`'s tab, with `x` changed from now on; undefined takes a thing away. */
    tabs(id, x) { Object.assign(now[id], x); host(JSON.parse(JSON.stringify({ type: 'tabs', tabs: ['a', 'b'].map(tab), active: 'a' }))); },
    ev: (id, ...evs) => { for (const ev of evs) host({ type: 'event', sid: id, ev }); },
    log: (id) => d.querySelectorAll('.pane')[id === 'a' ? 0 : 1].querySelector('.log'),
    box: (id = 'a') => { const all = o.log(id).querySelectorAll('.offer'); assert.ok(all.length < 2, `${all.length} of them`); return all[0] || null; },
    /** Its two buttons, by what they read. */
    button: (reads) => [...o.box().querySelectorAll('button')].find((b) => b.textContent === reads),
  };
  o.ready = out.splice(0); o.tabs('a', {});
  for (const id of ['a', 'b']) o.ev(id, { kind: 'user', text: 'fix it' }, { kind: 'text', text: 'The fix is live. Check again in a day.' }, DONE, OVER);
  out.length = 0;
  return o;
}
const words = (box) => box.querySelector('.t').textContent.replace(/[^\S\n]/g, ' ');   // the space before PM is a narrow one

test('the page says as it starts where he is, for a day that an answer names', (t) => {
  assert.deepStrictEqual(chat(t).ready, [{ type: 'ready', zone }]);
});

test("it is under the last turn's line, which has its topic, its words and its icons as before", (t) => {
  const o = chat(t), line = o.log('a').lastElementChild, had = line.textContent, icons = line.querySelectorAll('.acts button').length;
  assert.deepStrictEqual([o.box(), /^acme login · done · 1\.2s/.test(had), icons], [null, true, 2]);
  o.tabs('a', { offer: OFFER });
  const box = o.box(); assert.deepStrictEqual([line === o.log('a').lastElementChild, box === line.lastElementChild, words(box), !!box.querySelector('.ic svg'), box.className], [true, true, OFFER.text, true, 'offer']);
  assert.deepStrictEqual([line.textContent, line.querySelectorAll('.acts button').length], [had + OFFER.text + 'Add to-do×', icons]);
  assert.ok(box.title && box.title !== line.title, "on hover it doesn't say what the turn cost");
  assert.deepStrictEqual([o.box('b'), o.out], [null, []], "the other chat's has none");
  o.tabs('a', { offer: undefined }); assert.deepStrictEqual([o.box(), line.textContent], [null, had]);
});

test('its words are text, never markup', (t) => {
  const o = chat(t), text = '<b id="x">Merge</b> PR 12, in 2 hours'; o.tabs('a', { offer: { text } });
  assert.deepStrictEqual([o.d.querySelector('#x'), words(o.box())], [null, text]);
});

test('its buttons are as high as its line, larger for a finger, and its words are level with them', (t) => {
  for (const [touch, size] of [[false, 20], [true, 32]]) {
    const o = chat(t, { touch }); o.tabs('a', { offer: OFFER });
    const box = o.box(), px = (n, p) => parseFloat(o.w.getComputedStyle(n).getPropertyValue(p)) || 0, above = (size - px(box, 'line-height')) / 2;
    assert.deepStrictEqual([...box.querySelectorAll('button')].map((b) => [px(b, 'min-width'), px(b, 'height')]), [[size, size], [size, size]], touch ? 'a finger' : 'a mouse');
    assert.deepStrictEqual(['.ic', '.t'].map((s) => px(box.querySelector(s), 'margin-top')), [above, above], touch ? 'a finger' : 'a mouse');
  }
});

test('a click on either button is told to the host, which says what comes of it', (t) => {
  const o = chat(t); o.tabs('a', { offer: OFFER }); const box = o.box();
  o.button('Add to-do').click(); assert.deepStrictEqual(o.out.splice(0), [{ type: 'offer', sid: 'a', do: 'add', text: OFFER.text, zone }]);
  o.button('×').click(); assert.deepStrictEqual(o.out.splice(0), [{ type: 'offer', sid: 'a', do: 'drop', text: OFFER.text, zone }]);
  assert.strictEqual(o.box(), box, 'as it is till then: the list may be one that no to-do can be added to');
  assert.deepStrictEqual([...box.querySelectorAll('button')].map((b) => [b.type, !!b.title, b.getAttribute('aria-label') || b.textContent]), [['button', true, 'Add to-do'], ['button', true, 'Close']]);
});

test('once it is on the list it says when it alerts, and has nothing to click', (t) => {
  const o = chat(t), place = o.d.querySelector('#heard'), reads = `Added to your to-dos. Alerts on ${DAY}, 10:04 PM`; o.tabs('a', { offer: OFFER }); assert.strictEqual(place.textContent, '');
  o.tabs('a', { offer: ADDED }); const box = o.box(); assert.deepStrictEqual([words(box), box.title, box.querySelectorAll('button').length, box.className], [reads, OFFER.text, 0, 'offer added']);
  assert.strictEqual(place.textContent.replace(/\s/g, ' '), reads, 'a screen reader hears it, in a place that was there before');
  place.textContent = ''; o.tabs('a', { title: 'Renamed' }); assert.strictEqual(place.textContent, '', 'once');
  o.tabs('a', { offer: undefined }); assert.strictEqual(o.box(), null);
});

test('it is drawn once, or a button pressed just then would hear no click, and goes along to the line of the last turn', (t) => {
  const o = chat(t); o.tabs('a', { offer: OFFER }); const box = o.box(), first = box.parentNode, add = o.button('Add to-do'), same = (what) => assert.deepStrictEqual([o.box() === box, o.button('Add to-do') === add], [true, true], what);
  o.tabs('a', { title: 'Renamed' }); o.tabs('b', { busy: true }); same('the tabs told again');
  // a note comes below that line, and work in the background starts a turn by itself
  o.ev('a', { kind: 'note', text: 'Noted.' }); same('a note'); assert.strictEqual(box.parentNode, first);
  o.tabs('a', { busy: true, busySince: Date.now() }); o.ev('a', { kind: 'busy', busy: true }, { kind: 'text', text: 'The build is done too.' }); same('a turn'); assert.strictEqual(box.parentNode, first);
  o.ev('a', { ...DONE, at: 'u-2' }); o.tabs('a', { busy: false }); o.ev('a', OVER); same('its end');
  assert.deepStrictEqual([box.parentNode !== first, box.parentNode === o.log('a').lastElementChild, first.querySelector('.offer')], [true, true, null]);
  o.tabs('a', { offer: { text: 'Merge PR 12, in 2 hours' } }); assert.deepStrictEqual([o.box() === box, words(o.box())], [false, 'Merge PR 12, in 2 hours']);
});

test('a page that is given the chat again has it under the last line', (t) => {
  const o = chat(t); o.tabs('a', { offer: OFFER });
  o.ev('a', { kind: 'clear' }); assert.strictEqual(o.box(), null, 'no line to be under');
  o.ev('a', { kind: 'user', text: 'one' }, { kind: 'text', text: 'First.' }, DONE); assert.ok(o.box());
  o.ev('a', { kind: 'user', text: 'two' }, { kind: 'text', text: 'Second.' }, { ...DONE, at: 'u-2' }, OVER);
  assert.deepStrictEqual([o.log('a').querySelectorAll('.result').length, o.box().parentNode === o.log('a').lastElementChild], [2, true]);
});

test('a transcript that is at its end stays there as it comes, and one that is not stays where it is', async (t) => {
  const o = chat(t), log = o.log('a'), frame = () => new Promise((go) => o.w.requestAnimationFrame(() => o.w.requestAnimationFrame(go)));
  let height = 1000; Object.defineProperty(log, 'scrollHeight', { get: () => height }); Object.defineProperty(log, 'clientHeight', { get: () => 200 });
  await frame(); log.scrollTop = 1000;
  height = 1026; o.tabs('a', { offer: OFFER }); await frame(); assert.strictEqual(log.scrollTop, 1026);
  o.w.dispatchEvent(new o.w.Event('wheel')); log.dispatchEvent(new o.w.Event('wheel', { bubbles: true })); log.scrollTop = 300; log.dispatchEvent(new o.w.Event('scroll')); await frame();
  height = 1052; o.tabs('a', { offer: { text: 'Merge PR 12, in 2 hours' } }); await frame(); assert.strictEqual(log.scrollTop, 300);
});

test('the keyboard goes to the message box when the button it was on has gone, and stays where it was otherwise', (t) => {
  const o = chat(t), input = o.d.querySelector('#input'), on = () => o.d.activeElement;
  for (const [reads, next] of [['Add to-do', ADDED], ['×', undefined]]) {
    o.tabs('a', { offer: OFFER }); const b = o.button(reads); b.focus(); o.tabs('a', { title: 'T ' + reads }); assert.strictEqual(on(), b);
    o.tabs('a', { offer: next }); assert.strictEqual(on(), input, reads);
  }
  const other = o.d.querySelector('#todo-new'); o.host({ type: 'todo', items: [], error: '' });
  o.tabs('a', { offer: OFFER }); other.focus(); o.tabs('a', { offer: ADDED }); o.tabs('a', { offer: undefined }); assert.strictEqual(on(), other);
});
