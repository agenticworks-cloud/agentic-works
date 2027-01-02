'use strict';
// The to-do list at the top of the side bar (note 290), as the real page draws it in a DOM, driven as the host does.
const test = require('node:test');
const assert = require('node:assert');
const { JSDOM, VirtualConsole } = require('jsdom');
const { getHtml } = require('../src/webview');

const A = { id: 'a', text: 'fix the bell', copied: false }, B = { id: 'b', text: 'ask Lee', copied: true }, C = { id: 'c', text: 'read the notes', copied: false };
const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
// one that says when: tomorrow at 10:04 PM, on this computer's clock
const due = new Date(); due.setDate(due.getDate() + 1); due.setHours(22, 4, 0, 0);
const X = { id: 'x', text: 'check PR 12 in 1 day', copied: false, alert: { due: due.getTime(), said: ['in 1 day'] } };
const onDay = (d) => `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]}, ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]} ${d.getDate()}`;
const hover = (n) => n.title.replace(/[^\S\n]/g, ' ');   // the space before PM is a narrow one

/**
 * The side bar's page with these to-dos; `later` are its waits, run by hand. The clock of its keyboard (100 ms, note 221)
 * is none of them, and what it tells its window of that (`frame`) isn't in `out`. `touch`: as the page is on a screen
 * that can't hover.
 */
function sideBar(t, items = [A, B, C], { touch = false } = {}) {
  const out = [], later = [], inSight = [], faults = [], virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', (e) => faults.push(e));
  const html = getHtml({ nonce: 'n', cspSource: 'x', marks: { cube: { glyph: 'x', tint: 'currentColor' } } }).replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '').replace('@media (hover: none)', (was) => (touch ? '@media screen' : was));
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole, beforeParse(w) {
    w.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} };
    w.Element.prototype.scrollIntoView = function (o) { inSight.push([this.dataset.id, o.block]); };
    w.document.hasFocus = () => true;
    w.acquireVsCodeApi = () => ({ postMessage: (m) => { if (m.type !== 'frame') out.push(JSON.parse(JSON.stringify(m))); }, setState() {}, getState: () => null });
    w.setTimeout = (f, ms) => { if (ms === 100) return 0; later.push({ f, ms }); return later.length; }; w.clearTimeout = (n) => { if (later[n - 1]) later[n - 1].f = () => {}; };
  } });
  const w = dom.window, d = w.document, $ = (s) => d.querySelector(s), $$ = (s) => [...d.querySelectorAll(s)];
  t.after(() => { w.close(); assert.deepStrictEqual(faults, []); });
  const host = (m) => w.dispatchEvent(new w.MessageEvent('message', { data: m }));
  const key = (n, k, more) => { const e = new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }); n.dispatchEvent(e); return e; };
  const todo = (list, more) => host({ type: 'todo', items: list, error: '', ...more });
  const row = (id) => $(`#todo [data-id="${id}"]`), button = (id, does) => row(id).querySelector(`[data-does="${does}"]`);
  const words = () => $$('#todo .items > *').map((n) => (n.querySelector('.t') || n).textContent);
  host({ type: 'tabs', tabs: [], active: null });
  if (items) todo(items);
  out.length = 0;
  return { w, d, $, $$, host, key, todo, row, button, words, out, later, inSight, box: $('#todo-new') };
}

test('it stands above everything in the side bar, and is not there before the host sends it', (t) => {
  const { $, d, todo, words } = sideBar(t, null);
  assert.strictEqual($('#todo').hidden, true, 'as in a tab, which is never sent one');
  todo([]);
  assert.deepStrictEqual([$('#todo').hidden, words()], [false, []]);
  assert.strictEqual([...d.body.children].find((n) => n.id !== 'nt-anchor').id, 'todo');
  todo([A, B, C]);
  assert.deepStrictEqual(words(), ['fix the bell', 'ask Lee', 'read the notes']);
});

test('a line: its words, whole on hover; grey once copied; and its two buttons say what they do', (t) => {
  const { $, row, button } = sideBar(t);
  assert.deepStrictEqual(['a', 'b', 'c'].map((id) => [row(id).querySelector('.t').title, row(id).classList.contains('copied'), button(id, 'copy').title, button(id, 'remove').title]), [
    ['fix the bell\nDouble-click to edit', false, 'Copy', 'Remove'],
    ['ask Lee\nDouble-click to edit', true, 'Copied already. Copy again', 'Remove'],
    ['read the notes\nDouble-click to edit', false, 'Copy', 'Remove']]);
  assert.deepStrictEqual([button('b', 'copy').getAttribute('aria-label'), button('b', 'remove').getAttribute('aria-label')], ['Copied already. Copy again: ask Lee', 'Remove: ask Lee']);
  const words = row('b').querySelector('.t'); assert.deepStrictEqual([words.getAttribute('role'), words.getAttribute('aria-label')], ['button', 'Edit: ask Lee']);
  button('b', 'remove').click(); assert.strictEqual($('#todo .gone').getAttribute('role'), 'status');
});

test('words are text, never markup', (t) => {
  const { $, todo, words } = sideBar(t); todo([{ ...A, text: '<b id="x">hi</b>' }]);
  assert.deepStrictEqual([$('#x'), words()], [null, ['<b id="x">hi</b>']]);
});

test('Enter adds what is typed and leaves the box ready for the next', (t) => {
  const { box, key, out, d, todo } = sideBar(t);
  assert.strictEqual(box.maxLength, 500);
  box.focus(); box.value = '  try the tablet '; key(box, 'a'); assert.deepStrictEqual(out, []);
  key(box, 'Enter', { isComposing: true }); assert.deepStrictEqual(out, [], 'a word still being composed');
  key(box, 'Enter');
  assert.deepStrictEqual([out.splice(0), box.value], [[{ type: 'todo', do: 'add', text: 'try the tablet', zone }], '']);
  todo([A, B, C, { id: 'd', text: 'try the tablet', copied: false }]);
  assert.strictEqual(d.activeElement, box);
  box.value = '  '; key(box, 'Enter'); assert.deepStrictEqual(out, [], 'nothing typed');
});

test('one that is added is in sight at the end of a long list, which stays where it is otherwise', (t) => {
  const { $, box, key, todo, button } = sideBar(t), list = $('#todo .items'), D = { id: 'd', text: 'try the tablet', copied: false };
  Object.defineProperty(list, 'scrollHeight', { value: 900 }); list.scrollTop = 40;
  todo([A, B, C, D]); assert.strictEqual(list.scrollTop, 40, 'added in another window');
  button('a', 'copy').click(); todo([A, B, C]); assert.strictEqual(list.scrollTop, 40);
  box.value = 'try the tablet'; key(box, 'Enter'); todo([A, B, C, D]); assert.strictEqual(list.scrollTop, 900);
  list.scrollTop = 40; todo([A, B, D]); assert.strictEqual(list.scrollTop, 40, 'once');
});

test('words that could not be kept come back to the box, unless there are others in it', (t) => {
  const { box, todo } = sideBar(t);
  todo([A], { back: 'try the tablet' }); assert.strictEqual(box.value, 'try the tablet');
  todo([A], { back: 'another' }); assert.strictEqual(box.value, 'try the tablet');
});

test('copy asks the host by the line, and shows a tick for a moment', (t) => {
  const { button, out, todo, later } = sideBar(t), plain = button('a', 'copy').innerHTML;
  button('c', 'copy').click(); button('a', 'copy').click();
  assert.deepStrictEqual(out.splice(0), [{ type: 'todo', do: 'copy', id: 'c' }, { type: 'todo', do: 'copy', id: 'a' }]);
  assert.deepStrictEqual([button('c', 'copy').innerHTML, button('a', 'copy').innerHTML], [plain, plain], 'not before they are on the clipboard');
  todo([A, B, C], { failed: true }); assert.strictEqual(button('c', 'copy').innerHTML, plain, 'nor where they never were');
  todo([A, B, { ...C, copied: true }], { copied: 'c' }); todo([{ ...A, copied: true }, B, C], { copied: 'a' });
  assert.deepStrictEqual([button('c', 'copy').innerHTML, button('a', 'copy').textContent], [plain, '✓'], 'the last one');
  assert.deepStrictEqual([button('a', 'copy').getAttribute('aria-label'), button('c', 'copy').getAttribute('aria-label')], ['Copied: fix the bell', 'Copy: read the notes']);
  todo([{ ...A, copied: true }, B, C]); assert.strictEqual(button('a', 'copy').textContent, '✓', 'told again meanwhile');
  todo([{ ...A, copied: true }, B, C], { copied: 'a' });   // the same one once more
  const [first, second, third] = later.filter((x) => x.ms === 1200);
  first.f(); second.f(); assert.strictEqual(button('a', 'copy').textContent, '✓', "the earlier ones' moments are over, not this one's");
  third.f(); assert.strictEqual(button('a', 'copy').innerHTML, plain);
});

test('what stays is changed in place: a button that is pressed as the list changes still gets its click', (t) => {
  const { $$, w, row, button, todo, words, key, out } = sideBar(t);
  const were = ['a', 'c'].flatMap((id) => [row(id), row(id).querySelector('.t'), button(id, 'copy'), button(id, 'remove')]), moved = [];
  const { insertBefore } = w.Node.prototype; w.Node.prototype.insertBefore = function (n, at) { moved.push(n); return insertBefore.call(this, n, at); };
  const D = { id: 'd', text: 'try the tablet', copied: false };
  todo([D, { ...A, text: 'fix it', copied: true }, C]);
  assert.deepStrictEqual([words(), row('a').classList.contains('copied'), moved.map((n) => n.dataset.id)], [['try the tablet', 'fix it', 'read the notes'], true, ['d']]);
  row('a').querySelector('.t').dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true })); const box = row('a').querySelector('input');
  assert.strictEqual(box.value, 'fix it', 'its words as they are now'); box.value = 'fix them'; key(box, 'Enter');
  ['a', 'c'].flatMap((id) => [row(id), row(id).querySelector('.t'), button(id, 'copy'), button(id, 'remove')]).forEach((n, i) => assert.ok(n === were[i], `${i}`));
  out.length = 0; button('a', 'remove').click(); const undo = $$('#todo .gone button')[0]; todo([D, C]); assert.ok($$('#todo .gone button')[0] === undo);
  undo.click(); assert.deepStrictEqual(out[1], { type: 'todo', do: 'put', id: 'a', text: 'fix them', copied: true, before: 'c' });
  const fault = () => $$('#todo .fault')[0]; todo([], { error: 'x' }); const said = fault(); todo([], { error: 'x' }); assert.ok(fault() === said, 'said once');
  todo([], { error: 'y' }); assert.deepStrictEqual($$('#todo .fault').map((n) => n.textContent), ['y']);
});

test('Undo stays through a list from before the removal, and goes where it failed', (t) => {
  const { button, todo, words } = sideBar(t), without = ['Removed · Undo', 'ask Lee', 'read the notes'];
  button('a', 'remove').click(); todo([{ ...A, copied: true }, B, C]); assert.deepStrictEqual(words(), without, 'the answer to a copy just before');
  todo([B, C]); assert.deepStrictEqual(words(), without);
  todo([A, B, C]); assert.deepStrictEqual(words(), ['fix the bell', 'ask Lee', 'read the notes'], 'put back in another window');
  button('a', 'remove').click(); todo([A, B, C], { failed: true }); assert.deepStrictEqual(words(), ['fix the bell', 'ask Lee', 'read the notes'], 'it could not be removed');
});

test('one removed can be put back where it was, for a while', (t) => {
  const { w, $, button, out, todo, words, later } = sideBar(t);
  button('b', 'remove').click();
  assert.deepStrictEqual([out.splice(0), words()], [[{ type: 'todo', do: 'remove', id: 'b' }], ['fix the bell', 'Removed · Undo', 'read the notes']]);
  todo([A, C]); assert.deepStrictEqual(words(), ['fix the bell', 'Removed · Undo', 'read the notes']);
  assert.strictEqual($('#todo .gone').title, 'ask Lee');
  assert.strictEqual(w.getComputedStyle($('#todo .gone')).getPropertyValue('gap'), '2px', 'Undo, a word, has its space before it');
  $('#todo .gone button').click();
  assert.deepStrictEqual([out.splice(0), words()], [[{ type: 'todo', do: 'put', id: 'b', text: 'ask Lee', copied: true, before: 'c' }], ['fix the bell', 'read the notes']]);
  todo([A, B, C]);
  // the last one, and one with nobody undoing it
  button('c', 'remove').click(); assert.deepStrictEqual(words(), ['fix the bell', 'ask Lee', 'Removed · Undo']);
  $('#todo .gone button').click(); assert.deepStrictEqual(out.splice(0).at(-1), { type: 'todo', do: 'put', id: 'c', text: 'read the notes', copied: false, before: '' });
  todo([A, B, C]); button('a', 'remove').click(); todo([B, C]);
  assert.deepStrictEqual(later.at(-1).ms, 8000); later.at(-1).f();
  assert.deepStrictEqual(words(), ['ask Lee', 'read the notes']);
});

test('each removed has its own while, and one that the host still has is no longer said to be gone', (t) => {
  const { button, todo, words, later } = sideBar(t);
  assert.strictEqual(later.length, 0);
  button('a', 'remove').click(); todo([B, C]); const first = later.at(-1);
  button('b', 'remove').click(); todo([C]); first.f();
  assert.deepStrictEqual(words(), ['Removed · Undo', 'read the notes'], "the first one's while is over, not the second's");
  todo([B, C]); assert.deepStrictEqual(words(), ['ask Lee', 'read the notes'], "it couldn't be removed, or another window put it back");
});

test('a double-click edits the words in place', (t) => {
  const { w, d, row, key, out, todo, words } = sideBar(t);
  const edit = (id) => { row(id).querySelector('.t').dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true })); return row(id).querySelector('input'); };
  let box = edit('a'), heard = 0; d.body.addEventListener('keydown', () => { heard++; });
  assert.deepStrictEqual([box.value, d.activeElement === box, box.selectionEnd - box.selectionStart, box.maxLength], ['fix the bell', true, 12, 500]);
  key(box, 'x'); assert.strictEqual(heard, 0, 'what is typed is no shortcut of the page');
  box.value = ' fix the other bell '; key(box, 'Enter', { isComposing: true }); assert.deepStrictEqual(out, []); key(box, 'Enter');
  assert.deepStrictEqual([out.splice(0), words()[0], !!row('a').querySelector('input')], [[{ type: 'todo', do: 'edit', id: 'a', text: 'fix the other bell', zone }], 'fix the other bell', false]);
  box = edit('b'); box.value = 'x'; key(box, 'Escape');
  assert.deepStrictEqual([out, words()[1]], [[], 'ask Lee'], 'Escape leaves it');
  box = edit('b'); box.value = 'ask Kim'; box.blur(); assert.strictEqual(d.activeElement, d.body, 'the focus is left where the click put it');
  assert.deepStrictEqual(out.splice(0), [{ type: 'todo', do: 'edit', id: 'b', text: 'ask Kim', zone }], 'a click elsewhere keeps what was typed');
  box = edit('b'); box.value = ' '; key(box, 'Enter'); assert.deepStrictEqual([out, words()[1]], [[], 'ask Kim'], 'no words: as it was');
  box = edit('b'); key(box, 'Enter'); assert.deepStrictEqual(out, [], 'the same words');
  // another window changes the list meanwhile: what is being typed stays, and the list is right after it
  box = edit('b'); box.value = 'ask Bo'; todo([A, B]);
  assert.deepStrictEqual([d.activeElement === box, box.value, words().length], [true, 'ask Bo', 3]);
  key(box, 'Escape'); assert.deepStrictEqual(words(), ['fix the bell', 'ask Lee']);
});

test('the keyboard: Enter or F2 on the words edits, and stays where it was as the list is drawn again', (t) => {
  const { $, d, row, key, button, todo, box } = sideBar(t);
  for (const k of ['Enter', 'F2']) {
    const words = row('c').querySelector('.t'); words.focus(); key(words, 'x'); assert.ok(!row('c').querySelector('input')); assert.strictEqual(key(words, k).defaultPrevented, true);
    key(row('c').querySelector('input'), 'Escape'); assert.strictEqual(d.activeElement, row('c').querySelector('.t'), 'back on the words');
  }
  button('c', 'copy').focus(); todo([B, { ...C, copied: true }]); assert.strictEqual(d.activeElement, button('c', 'copy'));
  button('c', 'remove').focus(); button('c', 'remove').click(); assert.strictEqual(d.activeElement, $('#todo .gone button'), 'on Undo, not nowhere');
  $('#todo .gone button').click(); assert.strictEqual(d.activeElement, box);
  button('b', 'remove').click(); assert.strictEqual(d.activeElement, box, 'by a click that moves no focus, it stays');
});

test('the keyboard goes to the box when Undo goes from under it, and stays elsewhere otherwise', (t) => {
  const { $, d, button, later, box, todo } = sideBar(t);
  button('c', 'remove').focus(); button('c', 'remove').click(); todo([A, B]); later.at(-1).f();
  assert.strictEqual(d.activeElement, box);
  button('b', 'remove').focus(); button('b', 'remove').click(); todo([A]); $('#input').disabled = false; button('a', 'copy').focus(); later.at(-1).f();
  assert.strictEqual(d.activeElement, button('a', 'copy'));
  todo([]); assert.strictEqual(d.activeElement, box, 'and when its line was removed in another window');
  d.activeElement.blur(); todo([A]); todo([]); assert.strictEqual(d.activeElement, d.body, 'but takes nothing that it had not');
});

test('one that says when has the bell of Teams before its two buttons: when, on hover, and a click switches it off or on', (t) => {
  const { w, row, key, button, out, todo } = sideBar(t, [A, X]), bell = button('x', 'bell'), drawn = bell.innerHTML;
  assert.deepStrictEqual([...row('x').children].map((n) => n.dataset.does || n.className), ['edit', 'bell', 'copy', 'remove', 'more']);
  assert.deepStrictEqual([button('a', 'bell').hidden, bell.hidden, hover(bell)], [true, false, `Alerts on ${onDay(due)}, 10:04 PM\nClick to switch it off`]);
  assert.ok(drawn.includes('M8 1.5a4 4 0 0 0-4 4v2.6L2.8 10.5V12h10.4v-1.5L12 8.1V5.5a4 4 0 0 0-4-4zM6.5 13a1.5 1.5 0 0 0 3 0z') && !drawn.includes('M2 2l12 12'), drawn);
  assert.strictEqual(bell.getAttribute('aria-label').replace(/\s/g, ' '), `Alerts on ${onDay(due)}, 10:04 PM. Click to switch it off: check PR 12 in 1 day`);
  bell.click(); assert.deepStrictEqual(out.splice(0), [{ type: 'todo', do: 'bell', id: 'x', off: true }]);
  todo([A, { ...X, alert: { ...X.alert, off: true } }]);
  assert.deepStrictEqual([button('x', 'bell') === bell, hover(bell), bell.innerHTML.includes('M2 2l12 12')], [true, `Switched off. It was set for ${onDay(due)}, 10:04 PM\nClick to switch it on`, true]);
  bell.click(); assert.deepStrictEqual(out.splice(0), [{ type: 'todo', do: 'bell', id: 'x', off: false }]);
  // one that was stopped has none any more; and the year is said of one far off
  todo([A, { ...X, alert: { ...X.alert, seen: true } }]); assert.strictEqual(bell.hidden, true);
  const far = new Date(due); far.setFullYear(far.getFullYear() + 2);
  todo([A, { ...X, alert: { ...X.alert, due: far.getTime() } }]); assert.strictEqual(hover(bell).split('\n')[0], `Alerts on ${onDay(far)}, ${far.getFullYear()}, 10:04 PM`);
  // other words may say another time: none until they are read
  row('x').querySelector('.t').dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true })); const box = row('x').querySelector('input');
  box.value = 'check PR 12 in 2 days'; key(box, 'Enter'); assert.deepStrictEqual([bell.hidden, button('x', 'copy').title], [true, 'Copy']);
});

test('at its time the words pulse, in red alone where motion is reduced, until they are clicked', (t) => {
  const { w, d, row, button, out, todo } = sideBar(t, [A, X]), words = row('x').querySelector('.t'), style = () => w.getComputedStyle(words);
  const was = style().animation; words.click(); assert.deepStrictEqual([out, hover(words)], [[], 'check PR 12 in 1 day\nDouble-click to edit'], 'a click does nothing before that');
  todo([A, { ...X, rings: true }]);
  assert.match(style().animation, /^todo-ring .*infinite$/); assert.notStrictEqual(was, style().animation);
  assert.ok(/@keyframes todo-ring { 50% { color: var\(--vscode-charts-red\); } }/.test(d.head.innerHTML));
  assert.strictEqual(w.getComputedStyle(row('a').querySelector('.t')).animation, was);
  assert.deepStrictEqual([hover(words), words.getAttribute('aria-label'), hover(button('x', 'bell'))],
    ['check PR 12 in 1 day\nClick to stop the alert\nDouble-click to edit', 'Stop the alert: check PR 12 in 1 day', `Alerting since ${onDay(due)}, 10:04 PM\nClick to switch it off`]);
  d.body.classList.add('vscode-reduce-motion'); assert.deepStrictEqual([style().animation, style().color, style().fontWeight], ['none', 'var(--vscode-charts-red)', '600'], 'and bold, as a colour alone may not be seen'); d.body.classList.remove('vscode-reduce-motion');
  words.click(); assert.deepStrictEqual(out.splice(0), [{ type: 'todo', do: 'seen', id: 'x' }]);
  todo([A, { ...X, alert: { ...X.alert, seen: true } }]); assert.deepStrictEqual([style().animation, words.getAttribute('aria-label')], [was, 'Edit: check PR 12 in 1 day']);
});

test('the keyboard stops an alert: Space does no more, and Enter and F2 edit the words as well', (t) => {
  const { row, key, out, todo } = sideBar(t, [A, X]), words = row('x').querySelector('.t'), seen = { type: 'todo', do: 'seen', id: 'x' };
  assert.deepStrictEqual([key(words, ' ').defaultPrevented, out], [false, []]);
  todo([A, { ...X, rings: true }]);
  assert.deepStrictEqual([key(words, ' ').defaultPrevented, out.splice(0), !!row('x').querySelector('input')], [true, [seen], false]);
  for (const k of ['Enter', 'F2']) {
    key(words, k); assert.deepStrictEqual([out.splice(0), !!row('x').querySelector('input')], [[seen], true], k);
    key(row('x').querySelector('input'), 'Escape'); assert.deepStrictEqual(out, []);
  }
  key(words, 'x'); assert.deepStrictEqual(out, []);
});

test('one that starts to pulse is brought in sight, once, and not from under an edit', (t) => {
  const { w, row, key, todo, inSight } = sideBar(t, [A, X]), ringing = { ...X, rings: true };
  assert.deepStrictEqual(inSight, []);
  todo([A, ringing]); assert.deepStrictEqual(inSight.splice(0), [['x', 'nearest']]);
  todo([{ ...A, copied: true }, ringing]); assert.deepStrictEqual(inSight, [], 'it was there, and may have been scrolled away');
  todo([A, X]); row('a').querySelector('.t').dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true }));
  todo([A, { ...ringing, id: 'y' }, ringing]); assert.deepStrictEqual(inSight, []);
  key(row('a').querySelector('input'), 'Escape'); assert.deepStrictEqual(inSight, [['y', 'nearest']], 'the first one');
});

test('a screen reader hears of an alert as it begins, once', (t) => {
  const { $, w, todo } = sideBar(t, [A, X]), place = $('#heard'), ringing = { ...X, rings: true }, look = w.getComputedStyle(place);
  assert.deepStrictEqual([place.getAttribute('role'), place.textContent, look.display, look.position, look.width], ['status', '', 'block', 'absolute', '1px'], 'a place that is there before, and that nobody sees');
  todo([A, ringing]); assert.strictEqual(place.textContent, 'To-do alert: check PR 12 in 1 day');
  place.textContent = ''; todo([{ ...A, copied: true }, ringing]); assert.strictEqual(place.textContent, '', 'it was said');
  todo([A, X]); todo([{ ...A, rings: true }, ringing]); assert.strictEqual(place.textContent, 'To-do alert: fix the bell; check PR 12 in 1 day', 'each of those that begin at once');
});

test('and five seconds later it is not there to be come across', (t) => {
  const { $, todo, later } = sideBar(t, [A, X]), place = $('#heard'), ringing = { ...X, rings: true };
  todo([A, ringing]); todo([{ ...A, rings: true }, ringing]); const [first, second, ...more] = later.filter((one) => one.ms === 5000); assert.strictEqual(more.length, 0);
  first.f(); assert.strictEqual(place.textContent, 'To-do alert: fix the bell', 'what was told since stays for its own time');
  second.f(); assert.strictEqual(place.textContent, '');
});

test('where nothing hovers, what else a to-do\'s tooltips say is under its words', (t) => {
  const { row, todo } = sideBar(t, [A, X]), at = `${onDay(due)}, 10:04 PM`, more = (id) => row(id).querySelector('.more').textContent.replace(/\s/g, ' ');
  assert.deepStrictEqual([more('a'), more('x')], ['', `Alerts on ${at}`]);
  todo([A, { ...X, rings: true }]); assert.strictEqual(more('x'), `Alerting since ${at}`);
  todo([A, { ...X, alert: { ...X.alert, off: true } }]); assert.strictEqual(more('x'), `Switched off. It was set for ${at}`);
  todo([A, { ...X, alert: { ...X.alert, seen: true } }]); assert.strictEqual(more('x'), '', 'as it has no bell');
  todo([{ ...A, typed: { at: 1, zone: '' } }, { ...X, by: 'agent' }], { why: 'offline' });
  assert.deepStrictEqual([more('a'), more('x')], ['Not read for a time yet: offline', `Alerts on ${at}. Left here by an agent`]);
  // on such a screen alone, on a line of its own; and there the words wrap
  const looks = (touch) => {
    const s = sideBar(t, [A, X], { touch }), of = (n, ...names) => names.map((p) => s.w.getComputedStyle(n).getPropertyValue(p)), line = s.row('x');
    return [...of(line.querySelector('.more'), 'display'), ...of(line, 'flex-wrap'), ...of(line.querySelector('.more'), 'flex-basis'), ...of(line.querySelector('.t'), 'white-space')];
  };
  assert.deepStrictEqual(looks(true), ['block', 'wrap', '100%', 'normal']);
  assert.deepStrictEqual(looks(false), ['none', 'nowrap', 'auto', 'nowrap']);
});

test('the icons of a line are as near to each other as in VS Code\'s own lists, further apart for a finger, and away from the words', (t) => {
  for (const [touch, wide, high] of [[false, 18, 22], [true, 28, 28]]) {
    const { w, row, button } = sideBar(t, [X], { touch }), who = touch ? 'a finger' : 'a mouse';
    const px = (n, p) => parseFloat(w.getComputedStyle(n).getPropertyValue(p)) || 0, icons = ['bell', 'copy', 'remove'].map((does) => button('x', does));
    assert.deepStrictEqual(icons.map((b) => [px(b, 'min-width'), px(b, 'height')]), Array(3).fill([wide, high]), who);
    // no wider than that with a picture in it, and nothing between two of them: 4 px from one picture to the next, by a mouse
    for (const b of icons) assert.ok(px(b, 'padding-left') + 14 + px(b, 'padding-right') <= wide, `${who}: ${b.dataset.does}`);
    assert.strictEqual(px(icons[0].querySelector('svg'), 'width'), 14);
    assert.deepStrictEqual([px(row('x'), 'gap'), px(row('x'), 'column-gap'), ...icons.map((b) => px(b, 'margin-left') + px(b, 'margin-right'))], [0, 0, 0, 0, 0], who);
    // the words end a little before them, and so does the box that they are edited in
    const words = row('x').querySelector('.t'); assert.strictEqual(px(words, 'margin-right'), 4, who);
    words.dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true })); assert.strictEqual(px(row('x').querySelector('input'), 'margin-right'), 4, who);
  }
});

test('the lines are as near to each other as the sessions below them, a little further apart for a finger', (t) => {
  for (const [touch, high] of [[false, 22], [true, 28]]) {
    const { w, $, host, row, button } = sideBar(t, [X, A], { touch }), who = touch ? 'a finger' : 'a mouse';
    const px = (n, ...names) => names.map((p) => parseFloat(w.getComputedStyle(n).getPropertyValue(p)) || 0), around = ['margin-top', 'padding-top', 'padding-bottom', 'margin-bottom'];
    // a line is as high as its buttons, with nothing above or below them; "Removed · Undo" in its place is no lower or higher
    const line = (n) => [...px(n, ...around), ...[...n.querySelectorAll('button')].map((b) => px(b, 'height')[0])];
    assert.deepStrictEqual([...line(row('x')), ...px(row('x'), 'row-gap')], [0, 0, 0, 0, high, high, high, 0], who);
    button('a', 'remove').click(); assert.deepStrictEqual(line($('#todo .gone')), [0, 0, 0, 0, high], who);
    // and a session's row: what is above and below its words, and the line of its ✎, which is higher than they are
    host({ type: 'past', tab: 'sessions', failed: [], sessions: [{ key: 'claude:c1', kind: 'claude', title: 'gate run', when: '2m', open: false }] });
    const session = $('#past .row'); assert.strictEqual([...px(session, ...around), ...px(session.querySelector('.rename'), 'line-height')].reduce((a, b) => a + b), 22, who);
    // words that wrap keep a little from the next ones; and what is under them is nearer to them than to those
    const words = row('x').querySelector('.t'), more = row('x').querySelector('.more');
    assert.deepStrictEqual(px(words, ...around), touch ? [0, 4, 4, 0] : [0, 0, 0, 0], who);
    assert.deepStrictEqual([w.getComputedStyle(more).position, ...px(more, 'top', ...around)], touch ? ['relative', -3, 0, 0, 0, 0] : ['static', 0, 0, 0, 0, 0], who);
    // the box that the words are edited in leaves the line as it is
    words.dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true })); const box = row('x').querySelector('input');
    assert.deepStrictEqual([w.getComputedStyle(box).boxSizing, ...px(box, 'height', ...around)], ['border-box', 22, 0, 0, 0, 0], who);
    // the keyboard's ring around a button is inside it: around it, the list's edge would cut it on the first line and the last
    for (const b of [button('x', 'copy'), $('#todo .gone button')]) { $('#todo-new').focus(); b.focus(); assert.deepStrictEqual([b.matches(':focus-visible'), ...px(b, 'outline-offset')], [true, -2], who); }
  }
});

test('one that an agent left says so on hover, until its words are changed', (t) => {
  const { w, row, key, todo } = sideBar(t), words = row('a').querySelector('.t');
  todo([{ ...A, by: 'agent' }, B]); assert.deepStrictEqual([hover(words), hover(row('b').querySelector('.t'))], ['fix the bell\nLeft here by an agent\nDouble-click to edit', 'ask Lee\nDouble-click to edit']);
  words.dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true })); const box = row('a').querySelector('input'); box.value = 'fix both'; key(box, 'Enter');
  assert.strictEqual(hover(words), 'fix both\nDouble-click to edit');
});

test('⧉ says which words the copy is without', (t) => {
  const { button, todo } = sideBar(t, [X]), says = () => button('x', 'copy').title;
  assert.strictEqual(says(), 'Copy without "in 1 day"');
  todo([{ ...X, copied: true, alert: { ...X.alert, said: ['remind me to', 'at 3pm'], seen: true } }]); assert.strictEqual(says(), 'Copied already. Copy again without "remind me to" and "at 3pm"');
  todo([{ ...X, alert: { ...X.alert, said: [] } }]); assert.strictEqual(says(), 'Copy');
});

test('with the alerts switched off there is no bell, and a copy has all the words', (t) => {
  const { button, todo } = sideBar(t, [X]), now = () => [button('x', 'bell').hidden, button('x', 'copy').title];
  todo([X], { alerts: false }); assert.deepStrictEqual(now(), [true, 'Copy']);
  todo([X]); assert.deepStrictEqual(now(), [false, 'Copy without "in 1 day"']);
});

test('words that wait to be read for a time say why, where the last try failed', (t) => {
  const { row, todo } = sideBar(t), says = (id) => row(id).querySelector('.t').title, waits = { ...A, typed: { at: 1, zone: '' } };
  todo([waits, B], { why: 'offline' });
  assert.deepStrictEqual([says('a'), says('b')], ['fix the bell\nNot read for a time yet: offline\nDouble-click to edit', 'ask Lee\nDouble-click to edit']);
  todo([waits, B]); assert.strictEqual(says('a'), 'fix the bell\nDouble-click to edit');
});

test('Undo brings back the alert too', (t) => {
  const { $, button, out } = sideBar(t, [X, C]);
  button('x', 'remove').click(); $('#todo .gone button').click();
  assert.deepStrictEqual(out.at(-1), { type: 'todo', do: 'put', ...X, before: 'c' });
});

test('a file that cannot be read is said under the box', (t) => {
  const { $, todo, words } = sideBar(t);
  todo([], { error: 'The to-do list could not be read. /x/list.json: bad' });
  assert.deepStrictEqual(words(), ['The to-do list could not be read. /x/list.json: bad']);
  assert.strictEqual($('#todo .items > *').getAttribute('role'), 'alert');
  todo([A]); assert.deepStrictEqual(words(), ['fix the bell']);
});
