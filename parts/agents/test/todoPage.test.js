'use strict';
// The to-do list at the top of the side bar (note 290), as the real page draws it in a DOM, driven as the host does.
const test = require('node:test');
const assert = require('node:assert');
const { JSDOM, VirtualConsole } = require('jsdom');
const { getHtml } = require('../src/webview');

const A = { id: 'a', text: 'fix the bell', copied: false }, B = { id: 'b', text: 'ask Lee', copied: true }, C = { id: 'c', text: 'read the notes', copied: false };

/**
 * The side bar's page with these to-dos; `later` are its waits, run by hand. The clock of its keyboard (100 ms, note 221)
 * is none of them, and what it tells its window of that (`frame`) isn't in `out`.
 */
function sideBar(t, items = [A, B, C]) {
  const out = [], later = [], faults = [], virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', (e) => faults.push(e));
  const html = getHtml({ nonce: 'n', cspSource: 'x', marks: { cube: { glyph: 'x', tint: 'currentColor' } } }).replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole, beforeParse(w) {
    w.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} };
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
  return { w, d, $, $$, host, key, todo, row, button, words, out, later, box: $('#todo-new') };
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
  assert.deepStrictEqual([out.splice(0), box.value], [[{ type: 'todo', do: 'add', text: 'try the tablet' }], '']);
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
  const { $, button, out, todo, words, later } = sideBar(t);
  button('b', 'remove').click();
  assert.deepStrictEqual([out.splice(0), words()], [[{ type: 'todo', do: 'remove', id: 'b' }], ['fix the bell', 'Removed · Undo', 'read the notes']]);
  todo([A, C]); assert.deepStrictEqual(words(), ['fix the bell', 'Removed · Undo', 'read the notes']);
  assert.strictEqual($('#todo .gone').title, 'ask Lee');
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
  assert.deepStrictEqual([out.splice(0), words()[0], !!row('a').querySelector('input')], [[{ type: 'todo', do: 'edit', id: 'a', text: 'fix the other bell' }], 'fix the other bell', false]);
  box = edit('b'); box.value = 'x'; key(box, 'Escape');
  assert.deepStrictEqual([out, words()[1]], [[], 'ask Lee'], 'Escape leaves it');
  box = edit('b'); box.value = 'ask Kim'; box.blur(); assert.strictEqual(d.activeElement, d.body, 'the focus is left where the click put it');
  assert.deepStrictEqual(out.splice(0), [{ type: 'todo', do: 'edit', id: 'b', text: 'ask Kim' }], 'a click elsewhere keeps what was typed');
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

test('a file that cannot be read is said under the box', (t) => {
  const { $, todo, words } = sideBar(t);
  todo([], { error: 'The to-do list could not be read. /x/list.json: bad' });
  assert.deepStrictEqual(words(), ['The to-do list could not be read. /x/list.json: bad']);
  assert.strictEqual($('#todo .items > *').getAttribute('role'), 'alert');
  todo([A]); assert.deepStrictEqual(words(), ['fix the bell']);
});
