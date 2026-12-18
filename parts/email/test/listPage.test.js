'use strict';
// The Email list page's script, run in jsdom with a fake acquireVsCodeApi.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { JSDOM } = require('jsdom');

const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'media', 'list.js'), 'utf8');
const CSS = fs.readFileSync(path.join(__dirname, '..', 'media', 'list.css'), 'utf8');

/** The page; `css`: with its stylesheet, for what the page looks like (getComputedStyle, the sheet's rules). */
function page({ css = false } = {}) {
  const dom = new JSDOM(`<!doctype html><head>${css ? `<style>${CSS}</style>` : ''}</head><body></body>`, { runScripts: 'outside-only' });
  const w = dom.window, posted = []; let saved;
  w.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))), getState: () => saved, setState: (s) => { saved = s; } });
  w.eval(SCRIPT);
  const send = (data) => w.dispatchEvent(new w.MessageEvent('message', { data }));
  return { w, d: w.document, posted, send };
}
const row = (o) => Object.assign({ id: 'r1', name: 'Ben Carter', time: 'Mon', subject: 'FW: Nightly job failed', preview: 'Can you look?', face: { key: 'b@x.com', name: 'Ben Carter' }, faceSrc: 'vscode-resource://faces/b.png?v=1', clearable: false, draft: false }, o);
const state = (o) => Object.assign({
  type: 'state', view: 'ready', needs: { count: 2, line: '2 · Last checked 05:40', rows: [], note: null },
  quickLinks: [{ key: 'inbox', name: 'Inbox' }, { key: 'sent', name: 'Sent Items' }],
  folders: [{ key: 'inbox', name: 'Inbox', indent: 0 }, { key: 'sent-id', name: 'Sent Items', indent: 0 }, { key: 'f1', name: 'Projects', indent: 1 }],
  pick: { key: 'inbox', kind: 'folder', name: 'Inbox' }, tab: null, rows: [], more: false, note: null,
}, o);
const click = (w, e) => e.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

test('posts ready on load', () => { assert.deepStrictEqual(page().posted[0], { type: 'ready' }); });

test('quick links render, the Inbox and Sent Items; click posts show', () => {
  const p = page(); p.send(state());
  const q = [...p.d.querySelectorAll('.quicklink')];
  assert.deepStrictEqual(q.map((x) => x.textContent), ['Inbox', 'Sent Items']);
  assert.ok(q[0].classList.contains('selected'));
  click(p.w, q[1]);
  assert.deepStrictEqual(p.posted.at(-1), { type: 'show', key: 'sent' });
});

// Needs you: a section above the quick links, its emails under its line, as in Teams (Sean, 2026-12-15)
const needsRows = [row({ id: 'n1', clearable: true }), row({ id: 'n2', name: 'Ana Silva', clearable: true })];
const shown = (p, e) => { for (let x = e; x; x = x.parentElement) if (p.w.getComputedStyle(x).display === 'none') return false; return true; };

test('Needs you is a section first, its line and its rows above the quick links; a row opens, its ✕ clears', () => {
  const p = page({ css: true }); p.send(state({ needs: { count: 2, line: '2 · Last checked 05:40', rows: needsRows, note: null }, rows: [row({ id: 'i1' })] }));
  const sec = p.d.querySelector('.needs'), head = sec.querySelector('.needs-head');
  // first of what shows, above the quick links: only the search box, while 🔍 has it open, comes before it
  assert.strictEqual([...p.d.querySelector('.main').children].find((e) => !e.hidden), sec, 'first, above the quick links');
  assert.deepStrictEqual([head.querySelector('.ql-name').textContent, head.querySelector('.ql-line').textContent], ['Needs you', '2 · Last checked 05:40']);
  const rows = [...sec.querySelectorAll('.row')];
  assert.deepStrictEqual(rows.map((r) => r.querySelector('.name').textContent), ['Ben Carter', 'Ana Silva']);
  assert.ok(rows.every((r) => shown(p, r)), 'open at first');
  assert.deepStrictEqual([...p.d.querySelectorAll('.list:not(.needs-list) .row')].length, 1, "the picked folder's rows stay in the list below");
  click(p.w, rows[1]);
  assert.deepStrictEqual(p.posted.at(-1), { type: 'open', id: 'n2' });
  click(p.w, rows[0].querySelector('.clear'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'clear', id: 'n1' });
});

test('Needs you folds by a click on its line, or Enter or Space, open at first, and stays as left as states come', () => {
  const p = page({ css: true }); p.send(state({ needs: { count: 2, line: '2', rows: needsRows, note: null } }));
  const head = p.d.querySelector('.needs-head');
  const rowsShown = () => [...p.d.querySelectorAll('.needs .row')].filter((r) => shown(p, r)).length;
  assert.deepStrictEqual([head.getAttribute('role'), head.getAttribute('aria-expanded'), head.querySelector('.tw').textContent, rowsShown()], ['button', 'true', '▾', 2]);
  const before = p.posted.length;
  click(p.w, head);
  assert.deepStrictEqual([head.getAttribute('aria-expanded'), head.querySelector('.tw').textContent, rowsShown()], ['false', '▸', 0], 'folded');
  assert.strictEqual(p.posted.length, before, 'folding asks the extension nothing');
  p.send(state({ needs: { count: 1, line: '1', rows: [needsRows[0]], note: null } }));
  assert.deepStrictEqual([rowsShown(), head.querySelector('.ql-line').textContent], [0, '1'], 'folded as the next state comes; its line still says how many');
  head.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.strictEqual(rowsShown(), 1, 'Enter opens it');
  head.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  assert.strictEqual(rowsShown(), 0, 'Space folds it');
});

test("Needs you with none: one line in its rows' place, Checking… pulsing till the first check, then Nothing needs you.", () => {
  const p = page({ css: true });
  p.send(state({ needs: { count: 0, line: 'Checking…', rows: [], note: { text: 'Checking…', retry: false, loading: true } } }));
  const note = p.d.querySelector('.needs .needs-note');
  assert.deepStrictEqual([note.hidden, note.textContent, note.classList.contains('loading')], [false, 'Checking…', true]);
  assert.ok(p.w.getComputedStyle(note).animation.includes('infinite'), 'it pulses');
  p.send(state({ needs: { count: 0, line: 'Last checked 05:40', rows: [], note: { text: 'Nothing needs you.', retry: false } } }));
  assert.deepStrictEqual([note.textContent, note.classList.contains('loading'), p.d.querySelectorAll('.needs .row').length], ['Nothing needs you.', false, 0]);
  p.send(state({ needs: { count: 1, line: '1', rows: [needsRows[0]], note: null } }));
  assert.deepStrictEqual([note.hidden, p.d.querySelectorAll('.needs .row').length], [true, 1]);
});

test('All folders control renders folders and picking posts show', () => {
  const p = page(); p.send(state());
  const sel = p.d.querySelector('select.folders');
  assert.strictEqual(sel.options.length, 3);
  sel.value = 'f1'; sel.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'show', key: 'f1' });
});

test('Focused/Other toggle only when tab is non-null', () => {
  const p = page(); p.send(state());
  assert.strictEqual(p.d.querySelector('.tabs').hidden, true);
  p.send(state({ tab: 'focused' }));
  const tabs = p.d.querySelector('.tabs');
  assert.strictEqual(tabs.hidden, false);
  const b = [...tabs.querySelectorAll('button')];
  assert.deepStrictEqual(b.map((x) => x.textContent), ['Focused', 'Other']);
  assert.ok(b[0].classList.contains('selected'));
  click(p.w, b[1]);
  assert.deepStrictEqual(p.posted.at(-1), { type: 'tab', tab: 'other' });
});

test('rows: four parts, avatar, open, clear only when clearable', () => {
  const p = page(); p.send(state({ rows: [row({ clearable: true }), row({ id: 'r2', clearable: false })] }));
  const rows = [...p.d.querySelectorAll('.row')];
  assert.strictEqual(rows.length, 2);
  const r = rows[0];
  assert.strictEqual(r.querySelector('.name').textContent, 'Ben Carter');
  assert.strictEqual(r.querySelector('.time').textContent, 'Mon');
  assert.strictEqual(r.querySelector('.subject').textContent, 'FW: Nightly job failed');
  assert.strictEqual(r.querySelector('.preview').textContent, 'Can you look?');
  assert.strictEqual(r.querySelector('img.avatar').getAttribute('src'), 'vscode-resource://faces/b.png?v=1');
  assert.ok(r.querySelector('.clear'));
  assert.strictEqual(rows[1].querySelector('.clear'), null);
  click(p.w, r.querySelector('.clear'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'clear', id: 'r1' });
  assert.ok(!p.posted.some((m) => m.type === 'open'), 'clear does not open the row');
  click(p.w, rows[1]);
  assert.deepStrictEqual(p.posted.at(-1), { type: 'open', id: 'r2' });
});

test('no unread styling', () => {
  assert.ok(!/unread/.test(CSS) && !/unread/.test(SCRIPT));
  assert.ok(!/font-weight:\s*(bold|[6-9]00)/.test(/\.row[^{]*\{[^}]*\}/.exec(CSS) ? CSS.match(/\.row[^{]*\{[^}]*\}/g).join('') : ''));
});

test('More… posts more, and is gone when there are no more', () => {
  const p = page(); p.send(state({ rows: [row()], more: true, pick: { key: 'search', kind: 'search', name: 'invoice' } }));
  const more = [...p.d.querySelectorAll('button')].find((b) => b.textContent === 'More…');
  click(p.w, more);
  assert.deepStrictEqual(p.posted.at(-1), { type: 'more' });
  p.send(state({ rows: [row()], more: false }));
  assert.ok(![...p.d.querySelectorAll('button')].some((b) => b.textContent === 'More…'));
});

// ---- the search box, under the title bar's 🔍 (Sean, 2026-12-15: "can we show the search entry just below it in the sidebar?")
const box = (p) => p.d.querySelector('.searchbox');
const input = (p) => p.d.querySelector('.searchbox input');
const key = (w, e, k) => e.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

test('the search box shows only while the state opens it, above Needs you, with the last words selected and the cursor in it', () => {
  const p = page(); p.send(state());
  assert.strictEqual(box(p).hidden, true, 'no box at first');
  p.send(state({ searchBox: { open: false, words: 'budget', focus: 0 } }));
  assert.strictEqual(box(p).hidden, true);
  p.send(state({ searchBox: { open: true, words: 'budget', focus: 1 } }));
  assert.strictEqual(box(p).hidden, false);
  assert.strictEqual(p.d.querySelector('.main').firstElementChild, box(p), 'just under the title bar');
  assert.ok(box(p).compareDocumentPosition(p.d.querySelector('.needs')) & p.w.Node.DOCUMENT_POSITION_FOLLOWING, 'above Needs you');
  assert.strictEqual(input(p).value, 'budget');
  assert.strictEqual(p.d.activeElement, input(p), 'the cursor in it');
  assert.deepStrictEqual([input(p).selectionStart, input(p).selectionEnd], [0, 6], 'the words selected');
  p.send(state({ searchBox: { open: false, words: 'budget', focus: 1 } }));
  assert.strictEqual(box(p).hidden, true, 'closed');
});

test('Enter posts the trimmed words, and nothing with none; Escape and the ✕ post closeSearch', () => {
  const p = page(); p.send(state({ searchBox: { open: true, words: '', focus: 1 } }));
  const before = p.posted.length;
  input(p).value = '   '; key(p.w, input(p), 'Enter');
  assert.strictEqual(p.posted.length, before, 'nothing typed: nothing posted');
  input(p).value = '  invoice from:ana '; key(p.w, input(p), 'Enter');
  assert.deepStrictEqual(p.posted.slice(before), [{ type: 'search', words: 'invoice from:ana' }]);
  key(p.w, input(p), 'Escape');
  assert.deepStrictEqual(p.posted.at(-1), { type: 'closeSearch' });
  const n = p.posted.length;
  click(p.w, box(p).querySelector('.close-search'));
  assert.deepStrictEqual(p.posted.slice(n), [{ type: 'closeSearch' }]);
});

test('with the box open, a Needs you row under it still opens its thread, and the box keeps what he typed', () => {
  const p = page(); p.send(state({ needs: { count: 2, line: '2', rows: needsRows, note: null }, searchBox: { open: true, words: 'budget', focus: 1 } }));
  input(p).value = 'budg';   // he is typing
  const n = p.posted.length;
  click(p.w, p.d.querySelector('.needs .row'));
  assert.deepStrictEqual(p.posted.slice(n), [{ type: 'open', id: 'n1' }], 'its thread, and nothing asked of the box');
  assert.deepStrictEqual([box(p).hidden, input(p).value], [false, 'budg']);
});

test('the Enter that ends a word being composed (Korean, say) is not a search', () => {
  const p = page(); p.send(state({ searchBox: { open: true, words: '', focus: 1 } }));
  const before = p.posted.length;
  input(p).value = '예산';
  input(p).dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }));
  assert.strictEqual(p.posted.length, before, 'still composing: nothing posted');
  key(p.w, input(p), 'Enter');
  assert.deepStrictEqual(p.posted.slice(before), [{ type: 'search', words: '예산' }]);
});

test("what he types survives the states that follow; 🔍 again puts the cursor back; opened again, the box has the last search's words", () => {
  const p = page(); p.send(state({ searchBox: { open: true, words: 'budget', focus: 1 } }));
  input(p).value = 'budg';   // he is typing
  p.send(state({ rows: [row()], searchBox: { open: true, words: 'budget', focus: 1 } }));   // a round's rows meanwhile
  assert.strictEqual(input(p).value, 'budg', 'not put back under him');
  p.d.querySelector('.row').focus();   // he moves on to the list
  p.send(state({ rows: [row()], searchBox: { open: true, words: 'budget', focus: 1 } }));   // another round
  assert.notStrictEqual(p.d.activeElement, input(p), 'a state with no 🔍 in it leaves the cursor where he put it');
  p.d.querySelector('.row').focus();
  p.send(state({ rows: [row()], searchBox: { open: true, words: 'budget', focus: 2 } }));   // 🔍 again
  assert.deepStrictEqual([p.d.activeElement, input(p).value], [input(p), 'budg'], 'the cursor back in the box, with what he typed');
  p.send(state({ searchBox: { open: false, words: 'budget', focus: 2 } }));
  p.send(state({ searchBox: { open: true, words: 'budget', focus: 3 } }));
  assert.strictEqual(input(p).value, 'budget', 'the last words, not what was left typed');
});

test('state screens', () => {
  for (const [view, id] of [['signedOut', 'pigeon.signIn'], ['mailNotAllowed', 'pigeon.allowMail'], ['teamsOff', 'pigeon.switchTeamsOn']]) {
    const p = page(); p.send(state({ view }));
    const b = p.d.querySelector('.screen button');
    assert.ok(b, view); click(p.w, b);
    assert.deepStrictEqual(p.posted.at(-1), { type: 'cmd', id });
    assert.strictEqual(p.d.querySelectorAll('.quicklink').length, 0);
  }
  const p = page(); p.send(state({ view: 'cantRead' }));
  assert.ok(p.d.querySelector('.screen').textContent.length > 0);
});

test('note renders with Retry when retry:true', () => {
  const p = page(); p.send(state({ note: { text: "Couldn't read this folder.", retry: true } }));
  assert.ok(p.d.querySelector('.main > .note').textContent.includes("Couldn't read"));
  click(p.w, p.d.querySelector('.main > .note button'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'cmd', id: 'pigeon.refresh' });
});

test('a loading note pulses till what replaces it, and is still with reduced motion; the list is busy meanwhile', () => {
  const p = page({ css: true });
  p.send(state({ note: { text: 'Loading emails…', retry: false, loading: true } }));
  const note = p.d.querySelector('.main > .note'); const list = p.d.querySelector('.main > .list');   // the folder list's, not Needs you's
  assert.deepStrictEqual([note.hidden, note.textContent, note.querySelector('button')], [false, 'Loading emails…', null]);
  const rules = [...p.d.styleSheets[0].cssRules];
  const keyframes = rules.filter((r) => r.type === 7).map((r) => r.name);   // 7: CSSRule.KEYFRAMES_RULE
  const pulse = p.w.getComputedStyle(note).animation.split(/\s+/);
  assert.ok(pulse.some((t) => keyframes.includes(t)) && pulse.includes('infinite'), 'it pulses, till it is replaced');
  const reduced = rules.filter((r) => r.type === 4 && /prefers-reduced-motion:\s*reduce/.test(r.media.mediaText))   // 4: MEDIA_RULE
    .flatMap((m) => [...m.cssRules]).filter((r) => note.matches(r.selectorText));
  assert.ok(reduced.some((r) => r.style.animation === 'none'), 'with reduced motion it is still');
  assert.strictEqual(list.getAttribute('aria-busy'), 'true');
  p.send(state({ note: { text: 'Nothing here.', retry: false } }));
  assert.deepStrictEqual([note.textContent, p.w.getComputedStyle(note).animation, list.getAttribute('aria-busy')],
    ['Nothing here.', '', null], 'the note that replaces it is still, and the list no longer busy');
});

test('XSS: message data is text, not markup', () => {
  const p = page(); const evil = '<img src=x onerror=alert(1)>';
  p.send(state({ rows: [row({ name: evil, subject: evil, preview: evil })], searchBox: { open: true, words: evil, focus: 1 } }));
  const r = p.d.querySelector('.row');
  assert.strictEqual(r.querySelector('.name').textContent, evil);
  assert.strictEqual(r.querySelectorAll('img').length, 1);
  assert.strictEqual(p.d.querySelector('.searchbox input').value, evil, "the search's words too");
  assert.strictEqual(p.d.querySelectorAll('img').length, 1);
});

test('a row with a tip has it as its title; one without has none', () => {
  const p = page();
  p.send(state({ needs: { count: 2, line: 'x', rows: [row({ id: 'n1', tip: 'Line one\n\nBen · now' }), row({ id: 'n2' })], note: null } }));
  const rows = [...p.d.querySelectorAll('.row')];
  assert.strictEqual(rows[0].title, 'Line one\n\nBen · now');
  assert.ok(!rows[1].hasAttribute('title'));
});
