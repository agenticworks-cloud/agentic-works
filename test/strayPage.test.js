'use strict';
// A restored page that VS Code draws over the expanded group (src/strayPage.js, note 116). The page's check is run here as
// a window would, against a fake editor area with VS Code's toggle and layout.
const test = require('node:test'); const assert = require('node:assert'); const vm = require('node:vm');
const { createStrayPage } = require('../src/strayPage');

const TOGGLE = 'workbench.action.toggleMaximizeEditorGroup';
const PAGE = '<html><head><style nonce="abc"></style></head><body><script nonce="abc">const api = acquireVsCodeApi(); api.postMessage({ type: "ready" });</script>'
  + '<script nonce="abc">second()</script></body></html>';

function setup({ fail = false } = {}) {
  const s = { ran: [], logged: [], expanded: true };
  const vscode = { commands: { executeCommand: async (id) => {
    if (id === 'vscode.getEditorLayout') return { groups: [{ size: 393 }, { size: s.expanded ? 786 : 393 }] };
    s.ran.push(id);
    if (fail) throw new Error('no toggle');
    if (id === TOGGLE) s.expanded = !s.expanded;
    return undefined;
  } } };
  s.stray = createStrayPage({ vscode, log: (e) => s.logged.push(e.message) });
  return s;
}
/** A panel whose html is an accessor of its class, as VS Code's is. */
class Webview {
  constructor() { this.set = []; this.heard = []; }
  get html() { return this.set[this.set.length - 1] || ''; }
  set html(v) { this.set.push(v); }
  onDidReceiveMessage(f) { this.heard.push(f); return { dispose: () => { this.heard = this.heard.filter((x) => x !== f); } }; }
}
const panelOf = () => ({ webview: new Webview() });

/** The page's scripts run in a window of this size, which `later` may change before its timers do. Its messages go to the panel. */
function open(panel, { width, height, later }) {
  const html = panel.webview.set[panel.webview.set.length - 1], timers = [], sent = [];
  let taken = false;
  const w = { innerWidth: width, innerHeight: height, setTimeout: (f) => timers.push(f), second() {},
    acquireVsCodeApi() {
      if (taken) throw new Error('An instance of the VS Code API has already been acquired');
      taken = true;
      return { postMessage: (sentHere) => { const m = JSON.parse(JSON.stringify(sentHere)); sent.push(m); for (const f of panel.webview.heard) f(m); } };
    } };
  w.window = w;
  vm.createContext(w);
  for (const m of html.matchAll(/<script nonce="abc">([\s\S]*?)<\/script>/g)) vm.runInContext(m[1], w);
  Object.assign(w, later);
  for (const f of timers) f();
  return sent;
}
const settle = () => new Promise((r) => setTimeout(r, 5));
const STRAY = { width: 300, height: 150 };

test('a page left at a frame\'s own size: the group is brought back and expanded again, once', async () => {
  const s = setup(), one = panelOf(), two = panelOf();
  for (const p of [one, two]) { s.stray.watch(p); p.webview.html = PAGE; }
  const sent = open(one, STRAY); open(two, STRAY); await settle();
  assert.deepStrictEqual(s.ran, [TOGGLE, TOGGLE], 'both ways, and not again for the second page');
  assert.strictEqual(s.expanded, true, 'as he left it');
  assert.deepStrictEqual(sent[0], { type: 'ready' }, 'the page has its own acquireVsCodeApi');
  assert.deepStrictEqual(s.logged, []);
});

test('a page laid out in its group: nothing moves', async () => {
  for (const size of [{ width: 786, height: 799 }, { width: 300, height: 799 }, { width: 786, height: 150 }]) {
    const s = setup(), p = panelOf();
    s.stray.watch(p); p.webview.html = PAGE;
    assert.deepStrictEqual(open(p, size), [{ type: 'ready' }], JSON.stringify(size));
    await settle();
    assert.deepStrictEqual(s.ran, []);
  }
});

test('a page that is laid out a moment after it opens: nothing moves', async () => {
  const s = setup(), p = panelOf();
  s.stray.watch(p); p.webview.html = PAGE;
  open(p, { ...STRAY, later: { innerWidth: 786, innerHeight: 799 } }); await settle();
  assert.deepStrictEqual(s.ran, []);
});

test('the check goes into every page set, before the page\'s first script; what was set reads back as it was', () => {
  const s = setup(), p = panelOf();
  s.stray.watch(p);
  for (const html of [PAGE, PAGE.replace('second()', 'third()')]) {
    p.webview.html = html;
    assert.strictEqual(p.webview.html, html);
    const set = p.webview.set[p.webview.set.length - 1];
    assert.strictEqual(set.match(/<script nonce="abc">/g).length, 3);
    assert.ok(set.indexOf('innerWidth') < set.indexOf('type: "ready"'), 'first');
  }
});

test('a page that lets no script run is set as it is', () => {
  const s = setup(), p = panelOf();
  s.stray.watch(p); p.webview.html = '<html><body>Not signed in</body></html>';
  assert.deepStrictEqual(p.webview.set, ['<html><body>Not signed in</body></html>']);
});

test('the parts\' own messages do nothing here', async () => {
  const s = setup(), p = panelOf();
  s.stray.watch(p);
  for (const m of [{ type: 'ready' }, null, undefined, 'text']) for (const f of p.webview.heard) f(m);
  await settle();
  assert.deepStrictEqual(s.ran, []);
});

test('a toggle VS Code refuses, or a panel that can\'t be watched, is logged and nothing else', async () => {
  const s = setup({ fail: true }), p = panelOf();
  s.stray.watch(p); p.webview.html = PAGE;
  open(p, STRAY); await settle();
  assert.deepStrictEqual(s.logged, ['no toggle']);
  s.stray.watch({ webview: Object.freeze(new Webview()) });
  s.stray.watch({});
  assert.strictEqual(s.logged.length, 3);
});
