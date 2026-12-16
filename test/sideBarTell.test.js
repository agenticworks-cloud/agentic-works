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

function fakeView(visible) {
  const v = { visible, vis: [], gone: [] };
  v.onDidChangeVisibility = (fn) => { v.vis.push(fn); return { dispose() {} }; };
  v.onDidDispose = (fn) => { v.gone.push(fn); return { dispose() {} }; };
  v.set = (to) => { v.visible = to; v.vis.forEach((f) => f()); };
  v.dispose = () => { v.visible = false; v.gone.forEach((f) => f()); };
  return v;
}

// what the view tells, as it is resolved, shown, hidden and disposed; the provider still resolves it, its answer
// passed back
{
  const services = new Services({ log: () => {} });
  const told = [];
  services.offer('agenticWorks', 'sideBarViews', { shown: (id, visible) => told.push([id, visible]) });
  const context = { services: services.forPart('teams'), subscriptions: [] };
  const resolved = [];
  const provider = { resolveWebviewView: (view, ctx, token) => { resolved.push([view, ctx, token]); return 'done'; } };
  const wrapped = toldSideBar(context, 'chirp.sidebar', provider);
  assert.notStrictEqual(wrapped, provider);
  assert.strictEqual(context.subscriptions.length, 1, 'its use is disposed with the part');
  const view = fakeView(true);
  assert.strictEqual(wrapped.resolveWebviewView(view, 'ctx', 'token'), 'done');
  assert.deepStrictEqual(resolved, [[view, 'ctx', 'token']]);
  view.set(false); view.set(true); view.dispose();
  assert.deepStrictEqual(told, [['chirp.sidebar', true], ['chirp.sidebar', false], ['chirp.sidebar', true], ['chirp.sidebar', false]]);
  // the service gone (Agentic Works stopping): nothing is told, nothing throws
  context.subscriptions[0].dispose();
  view.set(true);
  assert.strictEqual(told.length, 4);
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
