'use strict';
// The Email list page's script, run in jsdom with a fake acquireVsCodeApi.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { JSDOM } = require('jsdom');

const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'media', 'list.js'), 'utf8');
const CSS = fs.readFileSync(path.join(__dirname, '..', 'media', 'list.css'), 'utf8');

/** The page; `css`: with its stylesheet, for what the page looks like (getComputedStyle, the sheet's rules); `width`:
 *  the view's width as the page loads (jsdom's 1024 otherwise). `errors`: what its handlers threw. */
function page({ css = false, width } = {}) {
  const dom = new JSDOM(`<!doctype html><head>${css ? `<style>${CSS}</style>` : ''}</head><body></body>`, { runScripts: 'outside-only' });
  const w = dom.window, posted = [], errors = []; let saved;
  w.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))), getState: () => saved, setState: (s) => { saved = s; } });
  w.addEventListener('error', (e) => errors.push(String(e.error)));
  if (width) w.innerWidth = width;
  w.eval(SCRIPT);
  const send = (data) => w.dispatchEvent(new w.MessageEvent('message', { data }));
  return { w, d: w.document, posted, send, errors };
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

test('Needs you is a section first, its line and its rows above the quick links; a row opens, its ✓ clears', () => {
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

// Sean, 2026-12-28, of the empty heading: "[it] should be aligned to the CHATS level, right?"
test('css: empty, Needs you starts where the quick links under it do; with a row its arrow has its place', () => {
  const p = page({ css: true }), css = (e, prop) => p.w.getComputedStyle(e)[prop];
  const head = p.d.querySelector('.needs-head'), arrow = head.querySelector('.tw');
  p.send(state({ needs: { count: 0, line: '', rows: [], note: { text: 'Nothing needs you.', retry: false } } }));
  assert.deepStrictEqual([css(arrow, 'display'), css(head, 'paddingLeft')], ['none', css(p.d.querySelector('.quicklink'), 'paddingLeft')]);
  p.send(state({ needs: { count: 1, line: '1', rows: [needsRows[0]], note: null } }));
  assert.deepStrictEqual([arrow.textContent, css(arrow, 'width'), css(head, 'paddingLeft')], ['▾', '12px', '6px']);
  assert.notStrictEqual(css(arrow, 'display'), 'none');
});

// Sean, 2026-12-27: "need you folders on sidebars, they currently are still clickable when empty. can we make it not
// clickable when empty?"
test('Needs you with none is a plain line: no click, key or arrow, its words under it also after he had folded it', () => {
  const p = page({ css: true }), css = (e, prop) => p.w.getComputedStyle(e)[prop];
  const NONE = { count: 0, line: 'Last checked 05:40', rows: [], note: { text: 'Nothing needs you.', retry: false } };
  const head = p.d.querySelector('.needs-head'), note = p.d.querySelector('.needs-note'), key = (k) => head.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: k, bubbles: true }));
  const is = () => [head.getAttribute('role'), head.tabIndex, head.getAttribute('aria-expanded'), head.querySelector('.tw').textContent, css(head, 'cursor'), shown(p, note)];
  const PLAIN = [null, -1, null, '', 'default', true];
  assert.deepStrictEqual(is(), [...PLAIN.slice(0, 5), false], 'as the page loads too, with nothing told it and no words yet');
  p.send(state({ needs: NONE }));
  assert.deepStrictEqual(is(), PLAIN);
  click(p.w, head); key('Enter'); key(' '); click(p.w, head);
  assert.deepStrictEqual(is(), PLAIN, 'a click or a key does nothing');
  key('Enter');   // an odd number of them, so that none folded what comes next
  assert.ok(/\.needs-head\.plain:hover \{ background: none; \}/.test(CSS), 'nor does the pointer light it up');
  // an email comes: it folds again, and is open, as the clicks before folded nothing
  p.send(state({ needs: { count: 1, line: '1', rows: [needsRows[0]], note: null } }));
  assert.deepStrictEqual(is(), ['button', 0, 'true', '▾', 'pointer', false]);
  // folded, then empty, then not: his fold is kept
  click(p.w, head); p.send(state({ needs: NONE }));
  assert.deepStrictEqual(is(), PLAIN, 'folded by him: its words show all the same');
  p.send(state({ needs: { count: 1, line: '1', rows: [needsRows[0]], note: null } }));
  assert.deepStrictEqual([is().slice(0, 5), shown(p, p.d.querySelector('.needs .row'))], [['button', 0, 'false', '▸', 'pointer'], false]);
  // Not for you's rows alone are nothing to fold (Sean, 2026-12-28: "didn't we say that Needs you folder clicking will be
  // disabled if there's nothing?"): their line shows, though he had folded Needs you, and opens with its own arrow
  p.send(state({ needs: { ...NONE, folded: [row({ id: 'f1' })] } }));
  assert.deepStrictEqual([is(), shown(p, foldHead(p))], [PLAIN, true]);
  click(p.w, head); key('Enter'); key(' ');
  assert.deepStrictEqual([is(), shown(p, foldHead(p))], [PLAIN, true], 'a click or a key does nothing');
  click(p.w, foldHead(p));
  assert.deepStrictEqual([is(), foldHead(p).getAttribute('aria-expanded'), shown(p, foldOf(p).querySelector('.row'))], [PLAIN, 'true', true]);
  p.send(state({ needs: { count: 1, line: '1', rows: [needsRows[0]], note: null, folded: [row({ id: 'f1' })] } }));
  assert.deepStrictEqual([is().slice(0, 4), shown(p, foldHead(p))], [['button', 0, 'false', '▸'], false], 'his fold is back with the next email');
  assert.deepStrictEqual(p.errors, []);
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

// ---- the switch of its rule (note 613)
const OFF = { line: '1 rule off', hover: 'Switched off: email to you from a person.\nIts switch is …', empty: 'Nothing needs you. Switched off: email to you from a person.' };
const needs = (o) => ({ count: 1, line: '1 · Last checked 05:40', rows: [needsRows[0]], note: null, ...o });

test('✓ posts the email its row shows, as well as the thread', () => {
  const p = page(); p.send(state({ needs: needs({ rows: [row({ id: 'n1', clearable: true, emailId: 'e1' })] }) }));
  click(p.w, p.d.querySelector('.needs .clear'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'clear', id: 'n1', emailId: 'e1' });
  assert.deepStrictEqual(p.errors, []);
});

test('the heading says how many rules are off after its own words, folded too, with its hover', () => {
  const p = page();
  const off = () => { const e = p.d.querySelector('.needs-head .needs-off'); return [e.hidden, e.textContent, e.title]; };
  p.send(state({ needs: needs({}) }));
  assert.deepStrictEqual(off(), [true, '', '']);
  p.send(state({ needs: needs({ off: OFF }) }));
  assert.deepStrictEqual(off(), [false, '1 rule off', OFF.hover]);
  const head = p.d.querySelector('.needs-head');
  assert.strictEqual(head.querySelector('.needs-off').previousElementSibling, head.querySelector('.ql-line'));
  assert.strictEqual(head.querySelector('.ql-line').textContent, '1 · Last checked 05:40');
  click(p.w, head);   // folded, it still says so
  p.send(state({ needs: needs({ off: OFF }) }));
  assert.deepStrictEqual(off(), [false, '1 rule off', OFF.hover]);
  p.send(state({ needs: needs({ off: null }) }));   // on again
  assert.deepStrictEqual(off(), [true, '', '']);
});

test("the empty line has the hover of what is off while it says it; \"Checking…\" and the plain line have none", () => {
  const p = page();
  const note = (n) => { p.send(state({ needs: needs({ count: 0, rows: [], off: OFF, note: n }) })); const e = p.d.querySelector('.needs-note'); return [e.textContent, e.title]; };
  assert.deepStrictEqual(note({ text: OFF.empty, title: OFF.hover, retry: false }), [OFF.empty, OFF.hover]);
  assert.deepStrictEqual(note({ text: 'Checking…', retry: false, loading: true }), ['Checking…', '']);
  assert.deepStrictEqual(note({ text: OFF.empty, title: OFF.hover, retry: false }), [OFF.empty, OFF.hover]);
  assert.deepStrictEqual(note({ text: 'Nothing needs you.', retry: false }), ['Nothing needs you.', '']);
  note({ text: OFF.empty, title: OFF.hover, retry: false });
  p.send(state({ needs: needs({ note: null }) }));
  assert.strictEqual(p.d.querySelector('.needs-note').title, '');
});

/** The heading of a page with its sheet in: how it is laid out, and what its words' hover says. */
function heading(p) {
  const css = (e, prop) => p.w.getComputedStyle(e)[prop];
  const head = p.d.querySelector('.needs-head');
  const [line, off, name, tw] = ['.ql-line', '.needs-off', '.ql-name', '.tw'].map((s) => head.querySelector(s));
  return { css, head, line, off, name, tw };
}
/** As with no switch: no `short`, no hover on the words, which may wrap and aren't cut. */
function asWithNoneOff(p, why) {
  const { css, head, line, name } = heading(p);
  assert.deepStrictEqual([head.classList.contains('short'), line.title], [false, ''], why);
  assert.notStrictEqual(css(head, 'whiteSpace'), 'nowrap', why);
  assert.notStrictEqual(css(line, 'textOverflow'), 'ellipsis', why);
  assert.notStrictEqual(css(line, 'overflow'), 'hidden', why);
  assert.notStrictEqual(css(name, 'flexShrink'), '0', why);
}

test('css: with no rule off the heading is as it was: its words wrap, and have no hover', () => {
  const p = page({ css: true });
  p.send(state({ needs: needs({ unreadable: 0 }) }));
  asWithNoneOff(p, 'never one off');
  p.send(state({ needs: needs({ off: OFF, unreadable: 0 }) }));
  p.send(state({ needs: needs({ off: null, unreadable: 0 }) }));
  asWithNoneOff(p, 'on again');
});

test('css: "1 rule off" is dim as the words before it; a narrow side bar cuts those first, whole on hover', () => {
  const p = page({ css: true }); p.send(state({ needs: needs({ off: OFF, unreadable: 0 }) }));
  const { css, head, line, off, name, tw } = heading(p);
  const dim = (e) => ['fontWeight', 'fontSize', 'color'].map((x) => css(e, x));
  assert.deepStrictEqual(dim(off), dim(line));
  assert.deepStrictEqual(dim(off).slice(0, 2), ['normal', '11px']);
  assert.deepStrictEqual([head.classList.contains('short'), line.title], [true, '1 · Last checked 05:40']);
  assert.deepStrictEqual(['minWidth', 'overflow', 'textOverflow'].map((x) => css(line, x)), ['0px', 'hidden', 'ellipsis']);
  // the arrow and the name don't shrink, the words give way long before "1 rule off", and the heading doesn't wrap
  assert.deepStrictEqual([tw, name, line].map((e) => css(e, 'flexShrink')), ['0', '0', '1000']);
  assert.notStrictEqual(css(off, 'flexShrink'), '0');
  const laid = [css(head, 'whiteSpace'), css(head, 'display'), css(name, 'flexGrow')];
  assert.deepStrictEqual(laid, ['nowrap', 'flex', '1']);
});

test("css: words that say a rule can't be read are never cut: they wrap, \"1 rule off\" after them", () => {
  const p = page({ css: true });
  const words = "1 · Last checked 05:40; a rule can't be read";
  p.send(state({ needs: needs({ off: OFF, line: words, unreadable: 1 }) }));
  asWithNoneOff(p, "a rule can't be read");
  const { css, line, off } = heading(p);
  const shown = [line.textContent, off.hidden, off.textContent, off.title];
  assert.deepStrictEqual(shown, [words, false, '1 rule off', OFF.hover]);
  assert.strictEqual(css(line, 'flexShrink'), '1000', 'they give way first all the same');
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
  // an unread email is meant: the page's `needs.unreadable`, a rule's file that can't be read, is not one
  assert.ok(!/unread(?!able)/.test(CSS) && !/unread(?!able)/.test(SCRIPT));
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

// ---- Not for you (note 610): the threads a model is sure ask nothing of him, folded at the bottom of Needs you, each
// with its kind in its preview's place, Needs me beside its Clear, and Clear all on the line while it is open
const foldRows = [
  row({ id: 'f1', name: 'Kim Lee', subject: 'Acme weekly', preview: 'a newsletter', clearable: true, fold: true, kind: 'newsletter', emailId: 'e1' }),
  row({ id: 'f2', name: 'Ben Carter', subject: 'Office closed Friday', preview: 'an announcement', clearable: true, fold: true, kind: 'announcement', emailId: 'e2' }),
];
const withFold = (o) => state({ needs: Object.assign({ count: 1, line: '1 · Last checked 05:40', rows: [needsRows[0]], folded: foldRows, note: null }, o) });
const foldOf = (p) => p.d.querySelector('.needs .fold');
const foldHead = (p) => p.d.querySelector('.needs .fold .fold-head');
const foldShown = (p) => [...p.d.querySelectorAll('.fold .fold-list .row')].filter((r) => shown(p, r));

test("Not for you: a line after Needs you's rows with its count, closed at first; a click opens it, its rows say their kind and have Needs me before their Clear", () => {
  const p = page({ css: true }); p.send(withFold());
  const head = foldHead(p);
  assert.ok(p.d.querySelector('.needs-list').compareDocumentPosition(foldOf(p)) & p.w.Node.DOCUMENT_POSITION_FOLLOWING, "after Needs you's list");
  assert.deepStrictEqual([shown(p, head), head.getAttribute('role'), head.querySelector('.tw').textContent, head.querySelector('.ql-name').textContent,
    head.querySelector('.ql-line').textContent, head.getAttribute('aria-expanded')], [true, 'button', '▸', 'Not for you — model\'s guess', '2', 'false']);
  assert.strictEqual(foldOf(p).querySelector('.fold-list').getAttribute('aria-label'), 'Not for you — model\'s guess', 'its list goes by the same name');
  assert.deepStrictEqual([foldShown(p).length, shown(p, head.querySelector('button.clear-all'))], [0, false], 'closed: no rows, no Clear all');
  const before = p.posted.length;
  click(p.w, head);
  assert.strictEqual(p.posted.length, before, 'opening it asks the extension nothing');
  const rows = foldShown(p);
  assert.deepStrictEqual([head.getAttribute('aria-expanded'), head.querySelector('.tw').textContent], ['true', '▾']);
  assert.deepStrictEqual(rows.map((r) => [r.querySelector('.name').textContent, r.querySelector('.subject').textContent, r.querySelector('.preview').textContent]),
    [['Kim Lee', 'Acme weekly', 'a newsletter'], ['Ben Carter', 'Office closed Friday', 'an announcement']]);
  const me = rows[0].querySelector('button.needs-me');
  assert.deepStrictEqual([me.textContent, me.title], ['Needs me', 'Needs me: back to Needs you']);
  assert.ok(me.compareDocumentPosition(rows[0].querySelector('button.clear')) & p.w.Node.DOCUMENT_POSITION_FOLLOWING, 'beside Clear, before it');
  assert.ok(shown(p, head.querySelector('button.clear-all')), 'open: Clear all on its line');
  assert.strictEqual(p.d.querySelectorAll('.needs-list .needs-me').length, 0, "Needs you's own rows have no Needs me");
  p.send(withFold());
  assert.strictEqual(foldShown(p).length, 2, 'open as the next state comes, for the page');
  key(p.w, head.querySelector('button.clear-all'), 'Enter');
  assert.strictEqual(head.getAttribute('aria-expanded'), 'true', 'Enter on Clear all folds nothing');
  key(p.w, head, 'Enter');
  assert.deepStrictEqual([head.getAttribute('aria-expanded'), foldShown(p).length], ['false', 0], 'Enter on its line closes it');
  key(p.w, head, ' ');
  assert.deepStrictEqual([head.getAttribute('aria-expanded'), foldShown(p).length], ['true', 2], 'Space opens it');
});

// Clear is a check mark with its whole tooltip, as in the thread tab and in Teams' and Jira's Needs you (Sean,
// 2026-12-21: "dismissing one line sometimes is x mark, other times check mark. can we unify?", then "yes" to ✓)
test('Clear on a row of Needs you and of Not for you is a ✓: "Clear: done, or not for me"', () => {
  const p = page({ css: true }); p.send(withFold());
  click(p.w, foldHead(p));
  const clears = [...p.d.querySelectorAll('.needs-list .row button.clear'), ...foldShown(p).map((r) => r.querySelector('button.clear'))];
  assert.ok(p.d.querySelector('.needs-list .row button.clear') && foldShown(p).length, 'rows of both, each with a Clear');
  for (const c of clears) {
    assert.deepStrictEqual([c.textContent, c.title, c.getAttribute('aria-label')], ['✓', 'Clear: done, or not for me', 'Clear']);
  }
});

test('Not for you: Needs me posts the thread and the email its row was shown for, Clear on its row posts clear, neither opens it; the row opens', () => {
  const p = page(); p.send(withFold());
  click(p.w, foldHead(p));
  const r = p.d.querySelectorAll('.fold-list .row')[1];
  const n = p.posted.length;
  click(p.w, r.querySelector('button.needs-me'));
  click(p.w, r.querySelector('button.clear'));
  assert.deepStrictEqual(p.posted.slice(n), [{ type: 'needsMe', id: 'f2', emailId: 'e2' }, { type: 'clear', id: 'f2', emailId: 'e2' }]);
  click(p.w, r);
  assert.deepStrictEqual(p.posted.at(-1), { type: 'open', id: 'f2' });
});

test('Not for you: Clear all posts the rows shown, each thread with its email, and leaves the line open', () => {
  const p = page(); p.send(withFold());
  const head = foldHead(p);
  click(p.w, head);
  const n = p.posted.length;
  click(p.w, head.querySelector('button.clear-all'));
  assert.deepStrictEqual(p.posted.slice(n), [{ type: 'clearAll', rows: [{ id: 'f1', emailId: 'e1' }, { id: 'f2', emailId: 'e2' }] }]);
  assert.deepStrictEqual([head.getAttribute('aria-expanded'), p.d.querySelectorAll('.fold-list .row').length], ['true', 2], 'still open');
});

test('Not for you: none folded, no line; Needs you folded, it goes with it', () => {
  const p = page({ css: true }); p.send(state({ needs: { count: 1, line: '1', rows: [needsRows[0]], note: null } }));
  assert.strictEqual(shown(p, foldHead(p)), false, 'a state with no fold');
  p.send(withFold({ folded: [] }));
  assert.strictEqual(shown(p, foldHead(p)), false, 'none folded');
  p.send(withFold());
  assert.strictEqual(shown(p, foldHead(p)), true);
  click(p.w, p.d.querySelector('.needs-head'));
  assert.strictEqual(shown(p, foldHead(p)), false, 'Needs you folded');
});

// the side bar dragged closed (note 101, 2026-12-20): the host hears when the view is at the side bar's
// minimum width, so it can tell a drag that shut the side bar from Ctrl+B
test('the host hears when the view is at the side bar\'s minimum width, and when it is wide again', () => {
  const p = page();
  const narrow = () => p.posted.filter((m) => m.type === 'sideBarNarrow').map((m) => m.narrow);
  const width = (w) => { p.w.innerWidth = w; p.w.dispatchEvent(new p.w.Event('resize')); };
  assert.deepStrictEqual(narrow(), [], 'wide at load: nothing to say');
  width(170); width(172);
  assert.deepStrictEqual(narrow(), [true], 'at the minimum, said once');
  width(0);
  assert.deepStrictEqual(narrow(), [true], 'hidden is no width');
  width(300);
  assert.deepStrictEqual(narrow(), [true, false], 'wide again');
  width(0);
  assert.deepStrictEqual(narrow(), [true, false], 'hidden from wide, as Ctrl+B does: nothing said');
  const n = page({ width: 176 });
  assert.deepStrictEqual(n.posted.filter((m) => m.type === 'sideBarNarrow').map((m) => m.narrow), [true], 'at the minimum when loaded: said at once');
});

// A click is a press and a release on the same row. A state arriving in between rebuilt every row, so the browser
// dropped the click. A state arriving while the button is down waits; the latest is painted just after the click.
test('a state arriving between press and release waits, so the click still opens its email', async () => {
  const p = page(); p.send(state({ rows: [row({ id: 'r1' }), row({ id: 'r2', name: 'Ana Silva' })] }));
  const press = (t, type, button = 0) => t.dispatchEvent(new p.w.MouseEvent(type, { bubbles: true, button }));
  const rows = () => [...p.d.querySelectorAll('.row')].filter((x) => !x.closest('.needs'));
  const r = rows().find((x) => x.textContent.includes('Ana Silva'));
  press(r, 'pointerdown');
  p.send(state({ rows: [row({ id: 'r0', name: 'Cy Day' }), row({ id: 'r1' }), row({ id: 'r2', name: 'Ana Silva' })] }));
  assert.ok(r.isConnected, 'the pressed row is still there');
  press(r, 'pointerup'); click(p.w, r);
  assert.deepStrictEqual(p.posted.at(-1), { type: 'open', id: 'r2' });
  await new Promise((res) => setTimeout(res, 5));
  assert.ok(rows().some((x) => x.textContent.includes('Cy Day')), 'then the latest state is painted');
  // a right-button press holds nothing
  press(rows()[0], 'pointerdown', 2);
  p.send(state({ rows: [row({ id: 'r9', name: 'Di Ng' })] }));
  assert.ok(rows().some((x) => x.textContent.includes('Di Ng')));
});

// ---- your own rules (note 611): Needs me on an Inbox row, Add rule's line, "your rule" and the mark
const ADDRESS = 'notifications@acmecharge.example', SUBJECT = 'Rate change at your station';
const ADD_LINE = `In Needs you from now on: from ${ADDRESS}, with the subject "${SUBJECT}"`;
const RULE_LINE = `Your rule: from ${ADDRESS}, with the subject "${SUBJECT}"`;
const inboxRow = (o) => row(Object.assign({ id: 't1', emailId: 'e1', name: 'Acme Charge', subject: SUBJECT, needsMe: true, ruleOf: { address: ADDRESS, subject: SUBJECT } }, o));
const inboxRows = [inboxRow(), inboxRow({ id: 't2', emailId: 'e2', name: 'Ana Silva' }), row({ id: 't3', emailId: 'e3', needsMe: false })];
const RULE = { key: 'a'.repeat(40), address: ADDRESS, subject: SUBJECT };
const ruleRow = (o) => row(Object.assign({ id: 'n1', emailId: 'e9', name: 'Acme Charge', clearable: true, rule: RULE, unconfirmed: false }, o));
const inList = (p) => [...p.d.querySelectorAll('.main > .list .row')];
const inNeeds = (p) => [...p.d.querySelectorAll('.needs-list .row')];
const lines = (p) => [...p.d.querySelectorAll('.rule-line')];
const textOf = (line) => line.querySelector('.rule-text').textContent;
const buttons = (line) => [...line.querySelectorAll('button')].map((b) => b.textContent);
const press = (p, root, label) => click(p.w, [...root.querySelectorAll('button')].find((b) => b.textContent === label));
const since = (p, n) => p.posted.slice(n);

test('an Inbox row with needsMe has Needs me; a click opens the line with its address and subject; Add rule posts addRule with its email id, and neither opens the email', () => {
  const p = page(); p.send(state({ rows: inboxRows }));
  const rows = inList(p);
  assert.deepStrictEqual(rows.map((r) => !!r.querySelector('button.needs-me')), [true, true, false]);
  const me = rows[0].querySelector('.subject-line button.needs-me');
  assert.deepStrictEqual([me.textContent, me.title], ['Needs me', 'Needs me: emails like this one in Needs you']);
  const n = p.posted.length;
  click(p.w, me);
  assert.strictEqual(lines(p).length, 1);
  const line = inList(p)[0].querySelector('.rule-line');
  assert.strictEqual(line.previousElementSibling.className, 'line subject-line', 'under the subject');
  assert.deepStrictEqual([textOf(line), buttons(line)], [ADD_LINE, ['Add rule', 'Cancel']]);
  click(p.w, line.querySelector('.rule-text'));
  assert.deepStrictEqual(since(p, n), [], 'the line is not the row: nothing opens');
  press(p, line, 'Add rule');
  assert.deepStrictEqual(since(p, n), [{ type: 'addRule', emailId: 'e1' }]);
  assert.strictEqual(lines(p).length, 0, 'its own line is closed');
});

test('the line closes on Cancel, on Escape and on a click outside it, and stays open through a new state', () => {
  const p = page(); p.send(state({ rows: inboxRows }));
  const open = (i = 0) => click(p.w, inList(p)[i].querySelector('button.needs-me'));
  const n = p.posted.length;
  open(); press(p, lines(p)[0], 'Cancel');
  assert.strictEqual(lines(p).length, 0, 'Cancel');
  open(); key(p.w, p.d.body, 'Escape');
  assert.strictEqual(lines(p).length, 0, 'Escape');
  open(); click(p.w, p.d.body);
  assert.strictEqual(lines(p).length, 0, 'a click outside');
  assert.deepStrictEqual(since(p, n), [], 'none of them asks the extension anything');
  open(); p.send(state({ rows: inboxRows }));
  assert.deepStrictEqual(lines(p).map(textOf), [ADD_LINE], 'open as the next state comes');
  open(1);
  assert.deepStrictEqual([lines(p).length, !!inList(p)[1].querySelector('.rule-line')], [1, true], 'one at a time');
  click(p.w, inList(p)[2]);
  assert.deepStrictEqual([lines(p).length, since(p, n)], [0, [{ type: 'open', id: 't3' }]], 'a click on another row closes it and opens that email');
  open(); p.send(state({ rows: [inboxRows[1]] })); p.send(state({ rows: inboxRows }));
  assert.strictEqual(lines(p).length, 0, 'its row gone, it is closed');
  open(); p.send(state({ view: 'signedOut' })); p.send(state({ rows: inboxRows }));
  assert.strictEqual(lines(p).length, 0, 'Sign Out closes it');
  open(); p.send(state({ rows: [inboxRow({ needsMe: false })] })); p.send(state({ rows: inboxRows }));
  assert.strictEqual(lines(p).length, 0, 'its row without Needs me, it is closed');
});

test('Escape in the search box closes the search, not an open line', () => {
  const p = page();
  const searching = state({ rows: inboxRows, searchBox: { open: true, words: 'rate' } });
  p.send(searching);
  click(p.w, inList(p)[0].querySelector('button.needs-me'));
  const n = p.posted.length;
  key(p.w, input(p), 'Escape');
  assert.deepStrictEqual([since(p, n), lines(p).map(textOf)], [[{ type: 'closeSearch' }], [ADD_LINE]]);
});

test("the extension's line, hidden behind a line the page opened, comes back with how it went", () => {
  const p = page();
  const say = (kind, text) => p.send(state({ rows: inboxRows, ruleLine: { emailId: 'e2', kind, text, retry: false } }));
  say('adding', 'Adding the rule…');
  const n = p.posted.length;
  click(p.w, inList(p)[0].querySelector('button.needs-me'));
  assert.deepStrictEqual(lines(p).map(textOf), [ADD_LINE]);
  const out = 'Rule added. This email stays out: you answered it.';
  say('out', out);
  assert.deepStrictEqual(lines(p).map(textOf), [ADD_LINE], 'one line at a time');
  press(p, lines(p)[0], 'Cancel');
  assert.deepStrictEqual([lines(p).map(textOf), !!inList(p)[1].querySelector('.rule-line')], [[out], true]);
  assert.deepStrictEqual(since(p, n), [], 'nothing was asked of the extension');
});

test("the extension's line: adding, then out with OK, or failed with Try again and Cancel, or OK alone", () => {
  const p = page();
  const say = (o) => p.send(state({ rows: inboxRows, ruleLine: o && Object.assign({ emailId: 'e2', retry: false }, o) }));
  const line = () => inList(p)[1].querySelector('.rule-line');
  say({ kind: 'adding', text: 'Adding the rule…' });
  assert.deepStrictEqual([lines(p).length, textOf(line()), buttons(line())], [1, 'Adding the rule…', []]);
  let n = p.posted.length;
  key(p.w, p.d.body, 'Escape'); click(p.w, p.d.body);
  assert.deepStrictEqual(since(p, n), [], 'nothing closes it while it is being added: how it went would be lost');
  const out = 'Rule added. This email stays out: you answered it.';
  say({ kind: 'out', text: out });
  assert.deepStrictEqual([textOf(line()), buttons(line())], [out, ['OK']]);
  press(p, line(), 'OK');
  assert.deepStrictEqual(since(p, n), [{ type: 'closeRuleLine' }]);
  const failed = "Couldn't reach Microsoft: no rule was added.";
  say({ kind: 'failed', text: failed, retry: true });
  assert.deepStrictEqual([textOf(line()), buttons(line())], [failed, ['Try again', 'Cancel']]);
  n = p.posted.length;
  press(p, line(), 'Try again'); press(p, line(), 'Cancel');
  assert.deepStrictEqual(since(p, n), [{ type: 'addRule', emailId: 'e2' }, { type: 'closeRuleLine' }]);
  say({ kind: 'failed', text: 'This email is gone: no rule was added.' });
  assert.deepStrictEqual(buttons(line()), ['OK']);
  n = p.posted.length;
  key(p.w, p.d.body, 'Escape'); click(p.w, p.d.body);
  assert.deepStrictEqual(since(p, n), [{ type: 'closeRuleLine' }, { type: 'closeRuleLine' }], 'Escape and a click outside close it too');
  n = p.posted.length;
  click(p.w, inList(p)[0].querySelector('button.needs-me'));
  assert.deepStrictEqual([since(p, n), lines(p).map(textOf)], [[{ type: 'closeRuleLine' }], [ADD_LINE]], 'one line at a time');
  say(null);
  press(p, lines(p)[0], 'Cancel');
  assert.strictEqual(lines(p).length, 0);
});

test('a row with a rule shows · your rule after its name; a click shows the rule with Remove rule, which posts its key; a state without the rule closes the line', () => {
  const p = page();
  const needs = (rows) => state({ needs: { count: rows.length, line: '1', rows, note: null } });
  p.send(needs([ruleRow(), row({ id: 'n2', rule: null, unconfirmed: false })]));
  const [r, plain] = inNeeds(p);
  assert.deepStrictEqual([...r.querySelector('.top').children].map((e) => e.textContent), ['Acme Charge', '·', 'your rule', 'Mon']);
  assert.strictEqual(plain.querySelector('.your-rule'), null);
  const mine = r.querySelector('button.your-rule');
  assert.strictEqual(mine.title, RULE_LINE);
  const n = p.posted.length;
  click(p.w, mine);
  const line = () => inNeeds(p)[0].querySelector('.rule-line');
  assert.strictEqual(line().previousElementSibling.className, 'line subject-line', 'under the subject');
  assert.deepStrictEqual([textOf(line()), buttons(line()), since(p, n)], [RULE_LINE, ['Remove rule', 'Cancel'], []]);
  press(p, line(), 'Cancel');
  assert.strictEqual(lines(p).length, 0);
  click(p.w, inNeeds(p)[0].querySelector('.your-rule'));
  p.send(needs([ruleRow()]));
  assert.strictEqual(lines(p).length, 1, 'open as the next state comes');
  press(p, line(), 'Remove rule');
  assert.deepStrictEqual(since(p, n), [{ type: 'removeRule', key: RULE.key }]);
  p.send(needs([ruleRow({ rule: null })]));
  assert.deepStrictEqual([lines(p).length, p.d.querySelector('.your-rule')], [0, null], 'the rule gone, the line is closed');
  p.send(needs([ruleRow()]));
  assert.strictEqual(lines(p).length, 0, 'and stays closed');
});

test('a row marked unconfirmed shows · sender not confirmed, after your rule', () => {
  const p = page();
  p.send(state({ needs: { count: 2, line: '2', rows: [ruleRow({ unconfirmed: true }), ruleRow({ id: 'n2', rule: null, unconfirmed: true })], note: null } }));
  const tops = inNeeds(p).map((r) => [...r.querySelector('.top').children].map((e) => e.textContent));
  assert.deepStrictEqual(tops, [['Acme Charge', '·', 'your rule', '·', 'sender not confirmed', 'Mon'], ['Acme Charge', '·', 'sender not confirmed', 'Mon']]);
  assert.strictEqual(p.d.querySelector('.unconfirmed').title, "Microsoft didn't confirm this sender: it may not be who it says.");
});

test('XSS: the address and the subject in the lines are text', () => {
  const p = page(); const evil = '<img src=x onerror=alert(1)>', of = { address: evil, subject: evil };
  p.send(state({ rows: [inboxRow({ ruleOf: of })], needs: { count: 1, line: '1', rows: [ruleRow({ rule: { key: RULE.key, ...of } })], note: null } }));
  const images = p.d.querySelectorAll('img').length;   // the rows' avatars
  click(p.w, inList(p)[0].querySelector('button.needs-me'));
  assert.strictEqual(textOf(lines(p)[0]), `In Needs you from now on: from ${evil}, with the subject "${evil}"`);
  click(p.w, p.d.querySelector('.your-rule'));
  assert.strictEqual(textOf(lines(p)[0]), `Your rule: from ${evil}, with the subject "${evil}"`);
  assert.strictEqual(p.d.querySelectorAll('img').length, images);
  p.send(state({ rows: [inboxRow()], ruleLine: { emailId: 'e1', kind: 'out', text: evil, retry: false } }));
  assert.strictEqual(textOf(lines(p)[0]), evil);
  assert.strictEqual(p.d.querySelectorAll('img').length, 1, "the row's avatar, no more");
});

test('Needs me on an Inbox row is hidden until hover, and always there where nothing hovers', () => {
  const p = page({ css: true }); p.send(state({ rows: [inboxRow()] }));
  const me = inList(p)[0].querySelector('button');
  assert.ok(me.classList.contains('needs-me'));
  assert.strictEqual(p.w.getComputedStyle(me).visibility, 'hidden');
  // jsdom computes neither :hover nor (hover: none): the sheet's own rules say so
  const touch = [...p.d.styleSheets[0].cssRules].filter((r) => r.type === 4 && /hover:\s*none/.test(r.media.mediaText)).flatMap((m) => [...m.cssRules]);
  assert.ok(touch.some((r) => r.selectorText.split(',').map((s) => s.trim()).includes('.row .needs-me') && r.style.visibility === 'visible'));
});

// ---- focus on the lines (note 611, the final review): where it goes as a line opens, is drawn again and closes
const buttonIn = (root, label) => [...root.querySelectorAll('button')].find((b) => b.textContent === label);
const bothKinds = (o) => state(Object.assign({ rows: inboxRows, needs: { count: 1, line: '1', rows: [ruleRow()], note: null } }, o));

test("a rule's line opens with its Cancel focused: a held or second Enter on your rule doesn't remove the rule; Add rule's opens with Add rule", () => {
  const p = page(); p.send(bothKinds());
  click(p.w, inNeeds(p)[0].querySelector('button.your-rule'));
  assert.strictEqual(p.d.activeElement, buttonIn(lines(p)[0], 'Cancel'));
  press(p, lines(p)[0], 'Cancel');
  click(p.w, inList(p)[0].querySelector('button.needs-me'));
  assert.strictEqual(p.d.activeElement, buttonIn(lines(p)[0], 'Add rule'));
});

/** A keyboard's Enter on a line's button: the focus on it, then its click. */
const enter = (p, line, label) => { const b = buttonIn(line, label); b.focus(); click(p.w, b); };

test('a new state keeps the focus on the open line\'s Cancel; Cancel or Escape gives it back to the Needs me or your rule that opened the line', () => {
  const p = page(); p.send(bothKinds());
  const needsMe = () => inList(p)[1].querySelector('button.needs-me');
  const yourRule = () => inNeeds(p)[0].querySelector('button.your-rule');
  click(p.w, yourRule());
  p.send(bothKinds());
  assert.strictEqual(p.d.activeElement, buttonIn(lines(p)[0], 'Cancel'), 'a new state: on the Cancel drawn again');
  enter(p, lines(p)[0], 'Cancel');
  assert.strictEqual(p.d.activeElement, yourRule(), 'your rule, Cancel');
  click(p.w, needsMe());
  enter(p, lines(p)[0], 'Cancel');
  assert.strictEqual(p.d.activeElement, needsMe(), 'Needs me, Cancel');
  click(p.w, needsMe());
  key(p.w, p.d.activeElement, 'Escape');
  assert.deepStrictEqual([lines(p).length, p.d.activeElement === needsMe()], [0, true], 'Needs me, Escape');
  assert.deepStrictEqual(p.errors, []);
});

test("OK, Cancel or Escape on the extension's line gives the focus back to its row's Needs me once the line is gone; with the row gone too, to nothing", () => {
  const p = page();
  const say = (ruleLine, rows = inboxRows) => p.send(state({ rows, ruleLine }));
  const needsMe = () => inList(p)[1].querySelector('button.needs-me');
  const out = { emailId: 'e2', kind: 'out', text: 'Rule added. This email stays out: you answered it.', retry: false };
  const failed = { emailId: 'e2', kind: 'failed', text: "Couldn't reach Microsoft: no rule was added.", retry: true };
  say(out);
  const n = p.posted.length;
  enter(p, lines(p)[0], 'OK');
  say(null);
  assert.deepStrictEqual([since(p, n), p.d.activeElement === needsMe()], [[{ type: 'closeRuleLine' }], true], 'OK');
  say(failed);
  enter(p, lines(p)[0], 'Cancel');
  say(null);
  assert.strictEqual(p.d.activeElement, needsMe(), 'Cancel');
  say(failed);
  buttonIn(lines(p)[0], 'Try again').focus();
  key(p.w, p.d.activeElement, 'Escape');
  say(null);
  assert.strictEqual(p.d.activeElement, needsMe(), 'Escape');
  say(out);
  enter(p, lines(p)[0], 'OK');
  say(null, [inboxRows[0]]);
  assert.strictEqual(p.d.activeElement, p.d.body, 'its row gone with it: nothing');
  assert.deepStrictEqual(p.errors, []);
});

// ---- the pass over the conditions (note 611, the final review): what each of them is for
const FAILED = { emailId: 'e2', kind: 'failed', text: "Couldn't reach Microsoft: no rule was added.", retry: true };
const ADDING = { emailId: 'e2', kind: 'adding', text: 'Adding the rule…', retry: false };

test("a click in the search box, which closes Add rule's line, leaves the focus there", () => {
  const p = page(); p.send(state({ rows: inboxRows, searchBox: { open: true, words: '', focus: 1 } }));
  click(p.w, inList(p)[0].querySelector('button.needs-me'));
  input(p).focus(); click(p.w, input(p));
  assert.deepStrictEqual([lines(p).length, p.d.activeElement === input(p)], [0, true]);
});

test("Cancel on Add rule's line gives the focus back to its Needs me, though the extension's line, back on another row, has a Cancel too", () => {
  const p = page();
  p.send(state({ rows: inboxRows, ruleLine: ADDING }));
  click(p.w, inList(p)[0].querySelector('button.needs-me'));
  p.send(state({ rows: inboxRows, ruleLine: FAILED }));
  enter(p, lines(p)[0], 'Cancel');
  assert.deepStrictEqual([buttons(lines(p)[0]), p.d.activeElement === inList(p)[0].querySelector('button.needs-me')],
    [['Try again', 'Cancel'], true]);
});

test('Try again with the focus on it: the line says Adding the rule… with no button, and nothing throws', () => {
  const p = page();
  p.send(state({ rows: inboxRows, ruleLine: FAILED }));
  enter(p, lines(p)[0], 'Try again');
  p.send(state({ rows: inboxRows, ruleLine: ADDING }));
  assert.deepStrictEqual([lines(p).map(textOf), p.errors], [['Adding the rule…'], []]);
});

test('a line stays open on keys other than Escape, and on the Escape that ends a word being composed', () => {
  const p = page(); p.send(state({ rows: inboxRows }));
  click(p.w, inList(p)[0].querySelector('button.needs-me'));
  for (const k of ['a', 'Tab', 'Enter']) key(p.w, p.d.body, k);
  p.d.body.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, cancelable: true }));
  assert.deepStrictEqual(lines(p).map(textOf), [ADD_LINE]);
});

test("a rule's line closes once its row is gone, though another rule's row stays; its row back, it stays closed", () => {
  const p = page();
  const needs = (rows) => state({ needs: { count: rows.length, line: '2', rows, note: null } });
  const two = [ruleRow(), ruleRow({ id: 'n2', emailId: 'e8' })];
  p.send(needs(two));
  click(p.w, inNeeds(p)[0].querySelector('button.your-rule'));
  p.send(needs([two[1]]));
  p.send(needs(two));
  assert.strictEqual(lines(p).length, 0);
});

test("a rule's line is drawn on its own row only: not on the Inbox's row of its thread, nor on another rule's row", () => {
  const p = page();
  p.send(state({ rows: [row({ id: 'n1', emailId: 'e9', name: 'Acme Charge' })],
    needs: { count: 2, line: '2', rows: [ruleRow(), ruleRow({ id: 'n2', emailId: 'e8' })], note: null } }));
  click(p.w, inNeeds(p)[0].querySelector('button.your-rule'));
  assert.deepStrictEqual([lines(p).length, !!inNeeds(p)[0].querySelector('.rule-line'), p.errors], [1, true, []]);
});

test("a row's body is its top line, its subject line and its preview: no line between them while none is open", () => {
  const p = page(); p.send(state({ rows: inboxRows }));
  assert.deepStrictEqual([...inList(p)[0].querySelector('.body').childNodes].map((e) => e.className), ['line top', 'line subject-line', 'preview']);
});

test('Not for you closed draws none of its rows; open, all of them', () => {
  const p = page(); p.send(withFold());
  const drawn = () => p.d.querySelectorAll('.fold .fold-list .row').length;
  assert.strictEqual(drawn(), 0);
  click(p.w, foldHead(p));
  assert.strictEqual(drawn(), 2);
});

test('a state without Needs you, without its rows, or without rows draws none, and closes a line open; nothing throws', () => {
  const p = page();
  p.send(bothKinds());
  click(p.w, inList(p)[0].querySelector('button.needs-me'));
  p.send(state({ rows: undefined }));
  assert.deepStrictEqual([inList(p).length, lines(p).length], [0, 0], 'no rows');
  for (const needs of [undefined, { count: 0, line: '', note: null }]) {
    p.send(bothKinds());
    click(p.w, inNeeds(p)[0].querySelector('button.your-rule'));
    p.send(state({ needs }));
    assert.deepStrictEqual([inNeeds(p).length, lines(p).length], [0, 0], JSON.stringify(needs));
  }
  assert.deepStrictEqual(p.errors, []);
});
