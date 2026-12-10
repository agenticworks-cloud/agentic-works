'use strict';
// A workspace's Permissions tab (note 108, "A workspace's tab"): one tab per workspace, what it asks the Agents part,
// what the page's messages may make it do, and the page's words.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { fakeVscode, installVscode, Uri } = require('./stubs');

const vs = fakeVscode();
installVscode(vs);
const rec = vs._rec;
const { createPermissionsPanels } = require('../src/permissionsPanel.js');
const { createSwitches } = require('../src/switches.js');

const IDS = ['read', 'edit', 'delete', 'shell', 'commit', 'push', 'web', 'mcpRead', 'mcpChange', 'agents'];
const viewOf = (path, over = {}) => ({ path, title: 'Acme AI Gateway', all: true, rows: IDS.map((id) => ({ id, label: id, value: true })), ...over });
const flush = () => new Promise((r) => setImmediate(r));
const txt = (h) => h.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&');

(async () => {
  const runs = [];
  let run = async (id, arg) => { runs.push([id, arg]); return viewOf(arg.path || arg); };
  let listed = ['/git', '/home/lee'];
  const panels = createPermissionsPanels({
    vscode: vs, media: Uri.file('/ext/repos/media'),
    switches: createSwitches({
      run: (...a) => run(...a), listed: () => listed,
      label: (p) => (p === '/home/lee' ? '~' : p), home: '/home/lee',
      realpath: (p) => { if (p === '/data/users') return '/home'; throw new Error(`ENOENT: ${p}`); },   // /data/users a link to /home
    }),
  });
  assert.ok(rec.serializers['gannet.permissions'], 'a serializer brings the tab back');

  assert.strictEqual(await panels.open({ path: '/git' }), 'shown');
  await panels.open({ path: '/git' });
  assert.strictEqual(rec.panels.length, 1, 'one tab per workspace');
  const p = rec.panels[0];
  assert.strictEqual(p.viewType, 'gannet.permissions');
  assert.strictEqual(p.title, '/git');
  assert.strictEqual(p.options.retainContextWhenHidden, true);
  assert.ok(p.webview.html.includes('Content-Security-Policy') && p.webview.html.includes('/ext/repos/media/permissions.js') && p.webview.html.includes('permissions.css'));
  assert.strictEqual(await panels.open({ path: '/elsewhere' }), undefined, 'only a listed workspace');
  assert.strictEqual(await panels.open({}), undefined);

  await p.webview._send({ type: 'ready' }); await flush();
  const v = p.webview.posted.find((m) => m.type === 'view');
  assert.strictEqual(v.view.rows.length, 10); assert.strictEqual(v.label, '/git');
  assert.deepStrictEqual(runs[0], ['perch.permissions.get', '/git']);
  {   // the search view follows the switches' view; searchSet runs the set
    const kinds = p.webview.posted.map((m) => m.type);
    assert.deepStrictEqual(kinds.slice(0, 2), ['view', 'search'], 'switches first, then search');
    assert.deepStrictEqual(runs[1], ['perch.codebaseIndex.get', '/git']);
    const before = p.webview.posted.length;
    await p.webview._send({ type: 'searchSet', value: true }); await flush();
    assert.deepStrictEqual(runs.find(([id]) => id === 'perch.codebaseIndex.set').slice(1), [{ path: '/git', value: true }]);
    assert.strictEqual(p.webview.posted.length, before + 1);
    assert.strictEqual(p.webview.posted.at(-1).type, 'search');
    await p.webview._send({ type: 'searchSet', value: 'yes' }); await flush();
    assert.strictEqual(p.webview.posted.length, before + 1, 'only a boolean is passed on');
  }

  await p.webview._send({ type: 'set', row: 'push', value: false }); await flush();
  assert.deepStrictEqual(runs.find(([id]) => id === 'perch.permissions.set').slice(1), [{ path: '/git', row: 'push', value: false }]);
  assert.strictEqual(p.webview.posted.filter((m) => m.type === 'view').length, 2, 'the answer to a set is drawn');
  // the tab's own path goes to the page, whatever the answer says
  run = async () => { const { path, ...bare } = viewOf('/other'); return bare; };
  p.webview.posted.length = 0;
  await p.webview._send({ type: 'retry' }); await flush();
  assert.strictEqual(p.webview.posted.find((m) => m.type === 'view').path, '/git');
  run = async (id, arg) => { runs.push([id, arg]); return viewOf(arg.path || arg); };
  // what is not a switch is not passed on
  const before = runs.length;
  await p.webview._send({ type: 'set', row: 5, value: true }); await p.webview._send({ type: 'set', row: 'push', value: 'yes' });
  await p.webview._send(null); await p.webview._send({ type: 'unknown' });
  assert.strictEqual(runs.length, before);

  // the Agents part not answering: nothing, null, or a throw
  for (const answer of [async () => undefined, async () => null, async () => { throw new Error("command 'perch.permissions.get' not found"); }]) {
    run = answer; p.webview.posted.length = 0;
    await p.webview._send({ type: 'retry' }); await flush();
    assert.ok(p.webview.posted.some((m) => m.type === 'notRunning'));
    assert.ok(!p.webview.posted.some((m) => m.type === 'view'));
  }
  run = async (id, arg) => { runs.push([id, arg]); return viewOf('/git'); };
  p.webview.posted.length = 0;
  await p.webview._send({ type: 'retry' }); await flush();
  assert.ok(p.webview.posted.some((m) => m.type === 'view'), 'a retry reads again');

  // after a reload: a listed workspace's tab comes back, any other is closed
  const back = vs._makePanel('gannet.permissions', 'x');
  await rec.serializers['gannet.permissions'].deserializeWebviewPanel(back, { path: '/home/lee' });
  assert.strictEqual(back.title, '~'); assert.strictEqual(back.disposed, false);
  await back.webview._send({ type: 'ready' }); await flush();
  assert.ok(back.webview.posted.some((m) => m.type === 'view' && m.label === '~'));
  for (const saved of [{ path: '/gone' }, {}, null, { path: 5 }, { path: '/git' }]) {
    const other = vs._makePanel('gannet.permissions', 'x');
    await rec.serializers['gannet.permissions'].deserializeWebviewPanel(other, saved);
    assert.strictEqual(other.disposed, true, JSON.stringify(saved));
  }
  // a closed tab is made again
  p.dispose();
  await panels.open({ path: '/git' });
  assert.strictEqual(rec.panels.length, 2);
  // the page is told, with the workspace's name, whether it is home or holds it: home's own dot folders are not covered
  const homeFlag = async (panel, type = 'view') => {
    panel.webview.posted.length = 0; await panel.webview._send({ type: 'retry' }); await flush();
    return panel.webview.posted.find((m) => m.type === type).home;
  };
  assert.strictEqual(await homeFlag(rec.panels[1]), false, '/git');
  assert.strictEqual(await homeFlag(back), true, 'home itself');
  listed = [...listed, '/home', '/home/le', '/data/users', '/Home'];
  await panels.open({ path: '/home' }); assert.strictEqual(await homeFlag(rec.panels[2]), true, 'a workspace holding home');
  await panels.open({ path: '/home/le' }); assert.strictEqual(await homeFlag(rec.panels[3]), false, 'a name home\'s only starts with');
  await panels.open({ path: '/data/users' }); assert.strictEqual(await homeFlag(rec.panels[4]), true, 'a link to a folder holding home');
  await panels.open({ path: '/Home' }); assert.strictEqual(await homeFlag(rec.panels[5]), true, 'in another case, as a Mac names it');
  run = async () => { throw new Error('x'); };
  assert.strictEqual(await homeFlag(back, 'notRunning'), true, 'and when the Agents part does not answer');
  // as the Agents part judges home's own, as a Mac names it: composed or not, in any case, \u017f as s, \u1e9e as \u00df; by
  // the names given too, where home lands elsewhere
  panels.dispose();
  run = async (id, arg) => viewOf(arg.path || arg);
  listed = ['/Users/Jose\u0301 Wei\u00df', '/Users/Jos\u00e9 WEI\u1e9e', '/Users', '/U\u017fers'];
  const macPanels = createPermissionsPanels({
    vscode: vs, media: Uri.file('/ext/repos/media'),
    switches: createSwitches({
      run: (...a) => run(...a), listed: () => listed, label: (x) => x, home: '/Users/Jos\u00e9 Wei\u00df',
      realpath: (x) => { if (x === '/Users/Jos\u00e9 Wei\u00df') return '/Volumes/data/jose'; throw new Error(`ENOENT: ${x}`); },
    }),
  });
  for (const w of listed) {
    await macPanels.open({ path: w });
    assert.strictEqual(await homeFlag(rec.panels[rec.panels.length - 1]), true, JSON.stringify(w));
  }
  macPanels.dispose();

  // ---- a copy's path opens its repo's tab
  {
    const opened = [];
    const cruns = [];
    run = async (id, arg) => { cruns.push([id, arg]); return viewOf(arg.path || arg); };
    let cl = ['/git'];
    const sw = createSwitches({ run: (...a) => run(...a), listed: () => cl, label: (x) => x, copies: () => [{ path: '/git/widgets', repo: 'acme/widgets', login: 'lee' }, { path: '/git', repo: 'acme/root' }] });
    const pp = createPermissionsPanels({ vscode: vs, media: Uri.file('/ext/repos/media'), switches: sw, openCopy: async (c) => { opened.push(c); return 'shown'; } });
    const n = rec.panels.length;
    assert.strictEqual(await pp.open({ path: '/GIT/Widgets' }), 'shown');
    assert.deepStrictEqual(opened, [{ path: '/git/widgets', repo: 'acme/widgets', login: 'lee' }]);
    assert.strictEqual(rec.panels.length, n, 'no tab of its own');
    assert.strictEqual(await pp.open({ path: '/git/unknown' }), undefined);
    const old = vs._makePanel('gannet.permissions', 'x');
    await rec.serializers['gannet.permissions'].deserializeWebviewPanel(old, { path: '/git/widgets' });
    assert.strictEqual(old.disposed, true, "a copy's old tab closes");
    // a path both listed and a copy is the workspace's tab
    opened.length = 0;
    assert.strictEqual(await pp.open({ path: '/git' }), 'shown');
    assert.deepStrictEqual(opened, []);
    assert.strictEqual(rec.panels.length, n + 1);
    const ws = rec.panels.at(-1);
    assert.strictEqual(ws.title, '/git');
    // its page's back is ignored; central runs the Agents part's command
    const k = cruns.length;
    await ws.webview._send({ type: 'back', row: 'push' }); await flush();
    assert.strictEqual(cruns.length, k, 'a workspace has nothing to go back to');
    await ws.webview._send({ type: 'central' }); await flush();
    assert.deepStrictEqual(cruns.at(-1), ['perch.permissions.open', undefined]);
    // a workspace that left the list while its tab is open: nothing is asked
    cl = [];
    const j = cruns.length;
    await ws.webview._send({ type: 'ready' }); await ws.webview._send({ type: 'retry' });
    await ws.webview._send({ type: 'set', row: 'push', value: false }); await flush();
    assert.strictEqual(cruns.slice(j).filter(([id]) => /^perch\.permissions\.(get|set|getCopy|setCopy)$/.test(id)).length, 0, 'asks nothing once unlisted');
    pp.dispose();
  }

  // ---- the page: the html, and the workspace tab's bootstrap run in a webview's place
  const html = rec.panels[0].webview.html;
  const at = (s) => html.indexOf(s);
  assert.ok(at('switches.css') > 0 && at('switches.css') < at('permissions.css') && at('permissions.css') < at('switches.js') && at('switches.js') < at('permissions.js'));
  const nonces = [...html.matchAll(/<script nonce="([^"]+)"/g)].map((m) => m[1]);
  assert.strictEqual(nonces.length, 2);
  assert.strictEqual(nonces[0], nonces[1]);
  assert.ok(html.includes(`'nonce-${nonces[0]}'`));
  {
    const SW = require('../media/switches.js');
    const posted = [], saved = [], rootOn = {}, winOn = {};
    const on = (o) => (type, fn) => { (o[type] = o[type] || []).push(fn); };
    const clone = (m) => JSON.parse(JSON.stringify(m));
    const root = { innerHTML: '', addEventListener: on(rootOn), contains: () => true, querySelector: () => null };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'media', 'permissions.js'), 'utf8'), {
      acquireVsCodeApi: () => ({ postMessage: (m) => posted.push(clone(m)), setState: (s) => saved.push(clone(s)), getState: () => undefined }),
      document: { createElement: () => root, body: { append: () => {} }, activeElement: null },
      window: { addEventListener: on(winOn), gannetSwitches: SW },
      CSS: { escape: (s) => s },
    });
    assert.deepStrictEqual(posted, [{ type: 'ready' }]);
    const send = (data) => winOn.message.forEach((f) => f({ data }));
    const v = viewOf('/git');
    send({ type: 'view', view: v, label: '/git', home: false, path: '/git' });
    assert.strictEqual(root.innerHTML, SW.viewHtml(v, '/git', false, 'workspace', false));
    assert.deepStrictEqual(saved.pop(), { path: '/git' });
    send({ type: 'notRunning', label: '/git', home: false, path: '/git' });
    assert.strictEqual(root.innerHTML, SW.notRunningHtml('/git', false, 'workspace', false));
    assert.deepStrictEqual(saved.pop(), { path: '/git' });
  }

  console.log('PERMISSIONS PANEL OK');
})().catch((e) => { console.error(e); process.exit(1); });
