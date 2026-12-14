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
  type: 'state', view: 'ready', needs: { count: 2, line: '2 · Last checked 05:40' },
  quickLinks: [{ key: 'needs', name: 'Needs you' }, { key: 'inbox', name: 'Inbox' }, { key: 'sent', name: 'Sent Items' }],
  folders: [{ key: 'needs', name: 'Needs you', indent: 0 }, { key: 'inbox', name: 'Inbox', indent: 0 }, { key: 'f1', name: 'Projects', indent: 1 }],
  pick: { key: 'inbox', kind: 'folder', name: 'Inbox' }, tab: null, rows: [], more: false, note: null,
}, o);
const click = (w, e) => e.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

test('posts ready on load', () => { assert.deepStrictEqual(page().posted[0], { type: 'ready' }); });

test('quick links render; Needs you shows its line; click posts show', () => {
  const p = page(); p.send(state());
  const q = [...p.d.querySelectorAll('.quicklink')];
  assert.strictEqual(q.length, 3);
  assert.ok(q[0].textContent.includes('2 · Last checked 05:40'));
  assert.ok(!q[1].textContent.includes('Last checked'));
  assert.ok(q[1].classList.contains('selected'));
  click(p.w, q[2]);
  assert.deepStrictEqual(p.posted.at(-1), { type: 'show', key: 'sent' });
});

test('Needs you is disabled when empty: dimmed, no role, a click posts nothing', () => {
  const p = page(); p.send(state({ needs: { count: 0, line: 'Nothing needs you' }, pick: { key: 'inbox', kind: 'folder', name: 'Inbox' } }));
  const needs = p.d.querySelector('.quicklink');
  assert.ok(needs.classList.contains('disabled'));
  assert.strictEqual(needs.getAttribute('role'), null);
  assert.strictEqual(needs.getAttribute('aria-disabled'), 'true');
  const before = p.posted.length;
  click(p.w, needs);
  assert.strictEqual(p.posted.length, before, 'a disabled Needs you posts nothing');
});

test('a move flash fades the list in once', () => {
  const p = page(); p.send(state({ flash: 'inbox' }));
  assert.ok(p.d.querySelector('.list').classList.contains('flash-move'), 'the list animates on the flash');
  // a plain state does not animate (the class is otherwise owned by animationend, which jsdom does not fire)
  const p2 = page(); p2.send(state({ flash: null }));
  assert.ok(!p2.d.querySelector('.list').classList.contains('flash-move'));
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

test('More… and search close', () => {
  const p = page(); p.send(state({ rows: [row()], more: true, pick: { key: 'search', kind: 'search', name: 'invoice' } }));
  const more = [...p.d.querySelectorAll('button')].find((b) => b.textContent === 'More…');
  click(p.w, more);
  assert.deepStrictEqual(p.posted.at(-1), { type: 'more' });
  click(p.w, p.d.querySelector('.close-search'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'closeSearch' });
  p.send(state({ rows: [row()], more: false }));
  assert.strictEqual(p.d.querySelector('.close-search'), null);
  assert.ok(![...p.d.querySelectorAll('button')].some((b) => b.textContent === 'More…'));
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
  assert.ok(p.d.querySelector('.note').textContent.includes("Couldn't read"));
  click(p.w, p.d.querySelector('.note button'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'cmd', id: 'pigeon.refresh' });
});

test('a loading note pulses till what replaces it, and is still with reduced motion; the list is busy meanwhile', () => {
  const p = page({ css: true });
  p.send(state({ note: { text: 'Loading emails…', retry: false, loading: true } }));
  const note = p.d.querySelector('.note'); const list = p.d.querySelector('.list');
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
  p.send(state({ rows: [row({ name: evil, subject: evil, preview: evil })] }));
  const r = p.d.querySelector('.row');
  assert.strictEqual(r.querySelector('.name').textContent, evil);
  assert.strictEqual(r.querySelectorAll('img').length, 1);
  assert.strictEqual(p.d.querySelectorAll('img').length, 1);
});
