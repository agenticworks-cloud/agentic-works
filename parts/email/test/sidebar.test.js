'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { install } = require('./vscodeStub');
const { vscode, ui } = install();
const { EmailSidebar } = require('../src/sidebar');

const faces = { uriFor: (key, name) => `/photos/${key}.png` };
function make(extra = {}) {
  const calls = [];
  const handlers = {};
  for (const n of ['pick', 'tab', 'open', 'clear', 'needsMe', 'more', 'closeSearch', 'cmd']) handlers[n] = (...a) => calls.push([n, ...a]);
  const sb = new EmailSidebar(vscode.Uri.file('/ext'), Object.assign({ faces, photosDir: '/photos', faceRepaintMs: 5, handlers }, extra));
  ui.providers['pigeon.list'] = sb;
  return { sb, calls };
}
const next = () => ({ view: 'ready', needs: { count: 1, line: '1' }, quickLinks: [], folders: [], pick: { key: 'inbox', kind: 'folder', name: 'Inbox' }, tab: 'focused',
  rows: [{ id: 'm1', name: 'Ann', time: '1', subject: 's', preview: 'p', face: { key: 'ann@x.com', name: 'Ann' }, clearable: false, draft: false }] });
const last = (v) => v.webview.posted[v.webview.posted.length - 1];

test('resolve sets options and CSP', () => {
  const { sb } = make(); const v = ui.resolveSidebar();
  const roots = v.webview.options.localResourceRoots.map((u) => u.fsPath);
  assert.ok(roots.includes('/ext/media') && roots.includes('/photos'));
  assert.ok(v.webview.options.enableScripts);
  const h = v.webview.html;
  assert.match(h, /img-src vscode-resource: https: data:;/);
  assert.match(h, /script-src 'nonce-[^']+'/);
  assert.ok(!/img-src[^;]*http:/.test(h));
  assert.match(h, /list\.css/); assert.match(h, /list\.js/);
  sb.dispose();
});

test('update posts state with faceSrc, ?v= after facesChanged', async () => {
  const { sb } = make(); const v = ui.resolveSidebar();
  sb.update(next());
  let m = last(v);
  assert.strictEqual(m.type, 'state'); assert.strictEqual(m.rows[0].faceSrc, 'file:///photos/ann@x.com.png');
  sb.facesChanged();
  await new Promise((r) => setTimeout(r, 30));
  m = last(v);
  assert.match(m.rows[0].faceSrc, /\?v=1$/);
  assert.strictEqual(v.badge, undefined);
});

test("Needs you's rows, above the quick links, get their faces too", async () => {
  const { sb } = make(); const v = ui.resolveSidebar();
  sb.update(Object.assign(next(), { needs: { count: 1, line: '1', note: null,
    rows: [{ id: 'n1', name: 'Ben', time: '1', subject: 's', preview: 'p', face: { key: 'ben@x.com', name: 'Ben' }, clearable: true, draft: false }] } }));
  assert.strictEqual(last(v).needs.rows[0].faceSrc, 'file:///photos/ben@x.com.png');
  assert.strictEqual(sb.state.needs.rows[0].faceSrc, undefined, 'the state kept is left as it was');
  sb.facesChanged();
  await new Promise((r) => setTimeout(r, 30));
  assert.match(last(v).needs.rows[0].faceSrc, /\?v=1$/);
  sb.dispose();
});

test('routes page messages', () => {
  const { calls } = make(); const v = ui.resolveSidebar();
  const r = (m) => v.webview._receive(m);
  r({ type: 'show', key: 'inbox' }); r({ type: 'tab', tab: 'other' }); r({ type: 'open', id: 'a' }); r({ type: 'clear', id: 'b', emailId: 'e1' });
  r({ type: 'clear', id: 'c' }); r({ type: 'clear', id: 'd', emailId: 7 });
  r({ type: 'more' }); r({ type: 'closeSearch' }); r({ type: 'cmd', id: 'pigeon.signIn' });
  assert.deepStrictEqual(calls, [['pick', 'inbox'], ['tab', 'other'], ['open', 'a'], ['clear', 'b', 'e1'], ['clear', 'c', undefined], ['clear', 'd', undefined], ['more'], ['closeSearch'], ['cmd', 'pigeon.signIn']]);
});

test('ready re-posts state', () => {
  const { sb } = make(); const v = ui.resolveSidebar(); sb.update(next());
  const n = v.webview.posted.length; v.webview._receive({ type: 'ready' });
  assert.strictEqual(v.webview.posted.length, n + 1);
});

test('update before resolve is buffered and posted once resolved', () => {
  const { sb } = make();
  assert.doesNotThrow(() => sb.update(next()));
  const v = ui.resolveSidebar();
  assert.strictEqual(last(v).type, 'state'); assert.strictEqual(last(v).rows.length, 1);
});

test('dispose clears the faces timer', () => {
  const { sb } = make(); ui.resolveSidebar();
  sb.facesChanged(); assert.ok(sb.faceTimer);
  sb.dispose(); assert.strictEqual(sb.faceTimer, null);
});

test("Not for you (note 610): Needs me and Clear all reach their handlers with each thread's id and email's, as strings; Clear all's 200 at most", () => {
  const calls = [];
  const { sb } = make({ handlers: { needsMe: (r) => calls.push(['needsMe', r]), clearAll: (rows) => calls.push(['clearAll', rows]) } });
  const v = ui.resolveSidebar(); const r = (m) => v.webview._receive(m);
  r({ type: 'needsMe', id: 'conv-n', emailId: 'n1', extra: 'x' });
  r({ type: 'needsMe', id: 'conv-n' }); r({ type: 'needsMe', emailId: 'n1' }); r({ type: 'needsMe', id: 7, emailId: 'n1' });
  r({ type: 'clearAll', rows: [{ id: 'conv-n', emailId: 'n1', extra: 'x' }, { id: 'conv-o' }, null, { emailId: 'o1' }] });
  r({ type: 'clearAll' }); r({ type: 'clearAll', rows: [{ id: 'conv-o' }] });
  r({ type: 'clearAll', rows: Array.from({ length: 250 }, (_, i) => ({ id: 'c' + i, emailId: 'e' + i })) });
  assert.deepStrictEqual(calls.slice(0, 2), [['needsMe', { id: 'conv-n', emailId: 'n1' }], ['clearAll', [{ id: 'conv-n', emailId: 'n1' }]]]);
  assert.deepStrictEqual([calls.length, calls[2][1].length, calls[2][1][199]], [3, 200, { id: 'c199', emailId: 'e199' }]);
  sb.dispose();
});

test("Not for you's rows get their faces too (note 610)", () => {
  const { sb } = make(); const v = ui.resolveSidebar();
  const row = (id, key) => ({ id, name: 'Kim', time: '1', subject: 's', preview: 'a newsletter', face: { key, name: 'Kim' }, clearable: true, draft: false, fold: true });
  sb.update(Object.assign(next(), { needs: { count: 0, line: '', note: null, rows: [], folded: [row('f1', 'kim@example.com')] } }));
  assert.strictEqual(last(v).needs.folded[0].faceSrc, 'file:///photos/kim@example.com.png');
  assert.strictEqual(sb.state.needs.folded[0].faceSrc, undefined, 'the state kept is left as it was');
  sb.dispose();
});

test('addRule and closeRuleLine reach their handlers; an addRule without a string email id is dropped', () => {
  const calls = [];
  const { sb } = make({ handlers: { addRule: (id) => calls.push(['addRule', id]), closeRuleLine: () => calls.push(['closeRuleLine']) } });
  const v = ui.resolveSidebar(); const r = (m) => v.webview._receive(m);
  r({ type: 'addRule', emailId: 'n1', extra: 'x' });
  r({ type: 'addRule' }); r({ type: 'addRule', emailId: '' }); r({ type: 'addRule', emailId: 7 });
  r({ type: 'closeRuleLine' });
  assert.deepStrictEqual(calls, [['addRule', 'n1'], ['closeRuleLine']]);
  sb.dispose();
});

test('removeRule reaches its handler with a key of 40 hex characters; another is dropped', () => {
  const calls = [];
  const { sb } = make({ handlers: { removeRule: (key) => calls.push(key) } });
  const v = ui.resolveSidebar(); const r = (m) => v.webview._receive(m);
  const key = '0123456789abcdef0123456789abcdef01234567';
  r({ type: 'removeRule', key, extra: 'x' });
  for (const bad of [undefined, '', 7, [key], key.slice(1), key + '0', key.toUpperCase(), '../' + key.slice(3)]) r({ type: 'removeRule', key: bad });
  assert.deepStrictEqual(calls, [key]);
  sb.dispose();
});
