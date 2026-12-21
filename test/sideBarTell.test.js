'use strict';
// A part's side bar view telling Agentic Works when it shows or hides (src/sideBarTell.js, docs/notes/101,
// 2026-12-15): what it tells, nothing without the service, its copies in the parts byte for byte, and each part's view
// registered through it.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { Services } = require('../src/services');
const { toldSideBar } = require('../src/sideBarTell');

const ROOT = path.join(__dirname, '..');
// each part with a side bar view, and the view's id as its registration names it
const PARTS = { agents: "'perch.main'", email: "'pigeon.list'", jira: "'jay.sidebar'", repos: 'GannetSidebar.viewType', teams: "'chirp.sidebar'" };

function fakeView(visible, { webview = true } = {}) {
  const v = { visible, vis: [], gone: [], msg: [] };
  v.onDidChangeVisibility = (fn) => { v.vis.push(fn); return { dispose() {} }; };
  v.onDidDispose = (fn) => { v.gone.push(fn); return { dispose() {} }; };
  if (webview) v.webview = { onDidReceiveMessage: (fn) => { v.msg.push(fn); return { dispose() {} }; } };
  v.set = (to) => { v.visible = to; v.vis.forEach((f) => f()); };
  v.dispose = () => { v.visible = false; v.gone.forEach((f) => f()); };
  v.post = (m) => v.msg.forEach((f) => f(m));   // the page's postMessage
  return v;
}

// what the view tells, as it is resolved, shown, hidden and disposed; the provider still resolves it, its answer
// passed back
{
  const services = new Services({ log: () => {} });
  const told = [], narrowed = [];
  services.offer('agenticWorks', 'sideBarViews', { shown: (id, visible) => told.push([id, visible]), narrowed: (id, n) => narrowed.push([id, n]) });
  const context = { services: services.forPart('teams'), subscriptions: [] };
  const resolved = [];
  const provider = { resolveWebviewView: (view, ctx, token) => { resolved.push([view, ctx, token]); return 'done'; } };
  const wrapped = toldSideBar(context, 'chirp.sidebar', provider);
  assert.notStrictEqual(wrapped, provider);
  assert.strictEqual(context.subscriptions.length, 1, 'its use is disposed with the part');
  const view = fakeView(true);
  assert.strictEqual(wrapped.resolveWebviewView(view, 'ctx', 'token'), 'done');
  assert.deepStrictEqual(resolved, [[view, 'ctx', 'token']]);
  // the page saying it is at the side bar's minimum width, and wide again (docs/notes/101, 2026-12-20): passed on as
  // it is; anything else from the page is the provider's, a message of another type with a boolean narrow too
  view.post({ type: 'sideBarNarrow', narrow: true }); view.post({ type: 'open', id: 'x' }); view.post({ type: 'sideBarNarrow', narrow: 'yes' }); view.post(null);
  view.post({ type: 'open', narrow: false });
  view.post({ type: 'sideBarNarrow', narrow: false }); view.post({ type: 'sideBarNarrow', narrow: true });
  assert.deepStrictEqual(narrowed, [['chirp.sidebar', true], ['chirp.sidebar', false], ['chirp.sidebar', true]]);
  view.set(false); view.set(true); view.dispose();
  assert.deepStrictEqual(told, [['chirp.sidebar', true], ['chirp.sidebar', false], ['chirp.sidebar', true], ['chirp.sidebar', false]]);
  assert.deepStrictEqual(narrowed.at(-1), ['chirp.sidebar', false], 'disposed: no longer narrow, before it is told hidden');
  // the service gone (Agentic Works stopping): nothing is told, nothing throws
  context.subscriptions[0].dispose();
  view.set(true); view.post({ type: 'sideBarNarrow', narrow: true });
  assert.deepStrictEqual([told.length, narrowed.length], [4, 4]);
}

// an older root, whose service has no narrowed, and a view without a webview: nothing throws, shown is still told
{
  const services = new Services({ log: () => {} });
  const told = [];
  services.offer('agenticWorks', 'sideBarViews', { shown: (id, visible) => told.push([id, visible]) });
  const context = { services: services.forPart('jira'), subscriptions: [] };
  const wrapped = toldSideBar(context, 'jay.sidebar', { resolveWebviewView() {} });
  const view = fakeView(true);
  wrapped.resolveWebviewView(view);
  view.post({ type: 'sideBarNarrow', narrow: true }); view.dispose();
  const bare = fakeView(true, { webview: false });
  wrapped.resolveWebviewView(bare); bare.set(false);
  assert.deepStrictEqual(told, [['jay.sidebar', true], ['jay.sidebar', false], ['jay.sidebar', true], ['jay.sidebar', false]]);
}

// a part on its own, without the service: its provider as it is
{
  const provider = { resolveWebviewView() {} };
  assert.strictEqual(toldSideBar({ subscriptions: [] }, 'perch.main', provider), provider);
  assert.strictEqual(toldSideBar(undefined, 'perch.main', provider), provider);
  assert.strictEqual(toldSideBar({ services: { offer() {} }, subscriptions: [] }, 'perch.main', provider), provider, 'services that only offer');
}

// the parts' copies, byte for byte, and each part's view registered through it
{
  const own = fs.readFileSync(path.join(ROOT, 'src', 'sideBarTell.js'), 'utf8');
  for (const [part, id] of Object.entries(PARTS)) {
    assert.strictEqual(fs.readFileSync(path.join(ROOT, 'parts', part, 'src', 'sideBarTell.js'), 'utf8'), own, `${part}'s copy`);
    const ext = fs.readFileSync(path.join(ROOT, 'parts', part, 'src', 'extension.js'), 'utf8');
    const reg = new RegExp(`registerWebviewViewProvider\\(${id.replace(/[.']/g, (c) => (c === '.' ? '\\.' : "'"))}, toldSideBar\\(context, ${id.replace(/[.']/g, (c) => (c === '.' ? '\\.' : "'"))}, `);
    assert.match(ext, reg, `${part} registers its side bar view through toldSideBar`);
    assert.match(ext, /require\('\.\/sideBarTell'\)/, `${part} requires its copy`);
  }
}

console.log('sideBarTell.test.js passed');
