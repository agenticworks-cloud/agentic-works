'use strict';
// A workspace's Permissions tab (note 710, "A workspace's tab"): one tab per workspace, what it asks the Agents part,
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
  {   // what the tab holds first, then the switches' view, then the search view; searchSet runs the set
    const kinds = p.webview.posted.map((m) => m.type);
    assert.deepStrictEqual(kinds.slice(0, 3), ['workspace', 'view', 'search'], 'what it holds, the switches, then search');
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
  // a closed tab is made again, beside the chats where they have the only column
  p.dispose();
  vs.window.tabGroups.all = [{ viewColumn: 1, isActive: true, tabs: [{ label: 'A chat', input: { viewType: 'mainThreadWebview-perch.session' } }] }];
  await panels.open({ path: '/git' });
  vs.window.tabGroups.all = [];
  assert.deepStrictEqual([rec.panels.length, rec.panels[1].showOptions], [2, vs.ViewColumn.Beside]);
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
    assert.deepStrictEqual(cruns.at(-1), ['perch.permissions.open', { own: true }]);
    // a workspace that left the list while its tab is open: nothing is asked
    cl = [];
    const j = cruns.length;
    await ws.webview._send({ type: 'ready' }); await ws.webview._send({ type: 'retry' });
    await ws.webview._send({ type: 'set', row: 'push', value: false }); await flush();
    assert.strictEqual(cruns.slice(j).filter(([id]) => /^perch\.permissions\.(get|set|getCopy|setCopy)$/.test(id)).length, 0, 'asks nothing once unlisted');
    pp.dispose();
  }

  // ---- the tab's Delete (Sean, 2026-12-13: "can we move the trash icon function into the permissions panel?"): the
  // page is told first what the tab holds; Delete Recursively… opens the box, whose buttons are passed on; the box is
  // drawn in the tab the host sends it to; a folder that went closes its tab
  {
    const calls = [];
    const deleting = {
      can: (x) => x === '/git', open: (x) => calls.push(['open', x]), go: (t, n) => calls.push(['go', t, n]),
      cancel: (t) => calls.push(['cancel', t]), closed: (x) => calls.push(['closed', x]), resend: () => calls.push(['resend']),
    };
    run = async (id, arg) => { runs.push([id, arg]); return viewOf(arg.path || arg); };
    let dl = ['/git', '/home/lee'];
    const sw = () => createSwitches({ run: (...a) => run(...a), listed: () => dl, label: (x) => (x === '/home/lee' ? '~' : x), home: '/home/lee' });
    const dp = createPermissionsPanels({ vscode: vs, media: Uri.file('/ext/repos/media'), switches: sw(), deleting });
    await dp.open({ path: '/git' });
    const t = rec.panels.at(-1);
    await t.webview._send({ type: 'ready' }); await flush();
    assert.deepStrictEqual(t.webview.posted[0], { type: 'workspace', path: '/git', label: '/git', agents: true, deletable: true, forGood: false }, 'first, what the tab holds');
    assert.deepStrictEqual(t.webview.posted.slice(1).map((m) => m.type), ['view', 'search']);
    assert.deepStrictEqual(calls, [['resend']], 'a box open in it is drawn again');
    calls.length = 0;
    await t.webview._send({ type: 'delete' });
    await t.webview._send({ type: 'deleteGo', token: 4, name: 'git' });
    await t.webview._send({ type: 'deleteCancel', token: 4 });
    for (const m of [{ type: 'deleteGo', token: '4', name: 'git' }, { type: 'deleteGo', token: 4, name: 5 }, { type: 'deleteCancel', token: null }]) await t.webview._send(m);
    assert.deepStrictEqual(calls, [['open', '/git'], ['go', 4, 'git'], ['cancel', 4]], 'only well-formed ones are passed on');
    // home's tab has no Delete
    await dp.open({ path: '/home/lee' });
    const h = rec.panels.at(-1);
    await h.webview._send({ type: 'ready' }); await flush();
    assert.strictEqual(h.webview.posted[0].deletable, false);
    calls.length = 0;
    await h.webview._send({ type: 'delete' });
    assert.deepStrictEqual(calls, [], 'nothing to open there');
    // the box goes to its workspace's tab alone
    const box = { token: 4, at: 'w:/git', state: 'checking' };
    dp.postBox('/git', box);
    assert.deepStrictEqual(t.webview.posted.at(-1), { type: 'deleteBox', box });
    dp.postBox('/nowhere', box);
    assert.ok(!h.webview.posted.some((m) => m.type === 'deleteBox'), 'not to another tab');
    // the Agents part off: the tab holds only Delete, and nothing is asked of the part; switched on, it is drawn again
    await vs.workspace.getConfiguration('agenticWorks').update('agents.enabled', false); await flush();
    t.webview.posted.length = 0;
    const n = runs.length;
    await t.webview._send({ type: 'ready' }); await flush();
    assert.deepStrictEqual(t.webview.posted, [{ type: 'workspace', path: '/git', label: '/git', agents: false, deletable: true, forGood: false }]);
    assert.strictEqual(runs.length, n, 'nothing asked of the Agents part');
    await vs.workspace.getConfiguration('agenticWorks').update('agents.enabled', true); await flush();
    assert.deepStrictEqual(t.webview.posted.slice(1).map((m) => m.type), ['workspace', 'view', 'search'], 'the open tabs drawn again');
    // a workspace that left the list: its Delete is not passed on
    dl = ['/home/lee'];
    calls.length = 0;
    await t.webview._send({ type: 'delete' }); await t.webview._send({ type: 'deleteGo', token: 4, name: 'git' });
    assert.deepStrictEqual(calls, []);
    dl = ['/git', '/home/lee'];
    // a folder that went: its tab closes; a tab closed, by hand or so, is told to the host
    dp.close('/git');
    assert.strictEqual(t.disposed, true);
    assert.deepStrictEqual(calls, [['closed', '/git']]);
    dp.close('/nowhere');
    h.dispose();
    assert.deepStrictEqual(calls, [['closed', '/git'], ['closed', '/home/lee']]);
    dp.dispose();
    // a remote window has no Trash: the tab says the folder goes for good
    const vr = fakeVscode({ remoteName: 'ssh-remote' });
    const rp = createPermissionsPanels({ vscode: vr, media: Uri.file('/ext/repos/media'), switches: sw(), deleting });
    await rp.open({ path: '/git' });
    const r = vr._rec.panels.at(-1);
    await r.webview._send({ type: 'ready' }); await flush();
    assert.strictEqual(r.webview.posted[0].forGood, true);
    rp.dispose();
  }

  // ---- the page: the html, and the workspace tab's bootstrap run in a webview's place
  const html = rec.panels[0].webview.html;
  const at = (s) => html.indexOf(s);
  assert.ok(at('switches.css') > 0 && at('switches.css') < at('deletebox.css') && at('deletebox.css') < at('permissions.css'), "the box's look, then the tab's");
  assert.ok(at('permissions.css') < at('switches.js') && at('switches.js') < at('deletebox.js') && at('deletebox.js') < at('permissions.js'));
  const nonces = [...html.matchAll(/<script nonce="([^"]+)"/g)].map((m) => m[1]);
  assert.strictEqual(nonces.length, 3);
  assert.ok(nonces.every((x) => x === nonces[0]));
  assert.ok(html.includes(`'nonce-${nonces[0]}'`));
  {
    const SW = require('../media/switches.js');
    const DB = require('../media/deletebox.js');
    const posted = [], saved = [], winOn = {};
    const on = (o) => (type, fn) => { (o[type] = o[type] || []).push(fn); };
    const clone = (m) => JSON.parse(JSON.stringify(m));
    // the page's parts, each its own element; a click's or a key's target is a stand-in with the data it would have
    const els = [];
    const element = () => { const o = { id: '', innerHTML: '', on: {}, contains: () => true, querySelector: () => null, focus() {} }; o.addEventListener = on(o.on); els.push(o); return o; };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'media', 'permissions.js'), 'utf8'), {
      acquireVsCodeApi: () => ({ postMessage: (m) => posted.push(clone(m)), setState: (s) => saved.push(clone(s)), getState: () => undefined }),
      document: { createElement: element, body: { append: () => {} }, activeElement: null },
      window: { addEventListener: on(winOn), gannetSwitches: SW, GannetDeleteBox: DB },
      CSS: { escape: (s) => s },
    });
    const byId = (id) => els.find((e) => e.id === id);
    const [head, root, search, del] = ['head', 'root', 'search', 'delete'].map(byId);
    assert.ok(head && root && search && del, 'its heading, Permissions, Codebase search, then Delete');
    assert.deepStrictEqual(els.map((e) => e.id), ['head', 'root', 'search', 'delete']);
    assert.deepStrictEqual(posted, [{ type: 'ready' }]);
    const send = (data) => winOn.message.forEach((f) => f({ data }));
    const fire = (el, type, e) => el.on[type].forEach((f) => f(e));
    const target = (dataset, o = {}) => { const x = { dataset, matches: () => false, ...o }; x.closest = () => x; return x; };
    const ws = { type: 'workspace', path: '/git', label: '/git', agents: true, deletable: true, forGood: false };
    send(ws);
    assert.strictEqual(head.innerHTML, '<h1>/git</h1>', "the tab's heading, the workspace's name");
    assert.strictEqual(del.innerHTML, DB.sectionHtml('/git', { forGood: false }));
    assert.deepStrictEqual(saved.pop(), { path: '/git' }, 'kept for a reload, the Agents part on or off');
    const v = viewOf('/git');
    send({ type: 'view', view: v, label: '/git', home: false, path: '/git' });
    assert.strictEqual(root.innerHTML, SW.viewHtml(v, '/git', false, 'workspace', false));
    assert.deepStrictEqual(saved.pop(), { path: '/git' });
    send({ type: 'search', view: { value: true, machine: true } });
    assert.strictEqual(search.innerHTML, SW.searchHtml({ value: true, machine: true }, '/git'));
    send({ type: 'notRunning', label: '/git', home: false, path: '/git' });
    assert.strictEqual(root.innerHTML, SW.notRunningHtml('/git', false, 'workspace', false));
    assert.deepStrictEqual(saved.pop(), { path: '/git' });
    // Delete Recursively… asks for the box; the box is drawn under it; the name typed turns Delete on
    posted.length = 0;
    fire(del, 'click', { target: target({ act: 'delete' }), preventDefault() {} });
    assert.deepStrictEqual(posted, [{ type: 'delete' }]);
    const box = { token: 4, at: 'w:/git', path: '/git', state: 'checking', title: 'Delete /git?', ready: true, name: 'git', atStake: [{ dir: '/git/a', name: 'a', what: '1 changed' }], unread: [] };
    send({ type: 'deleteBox', box });
    assert.strictEqual(del.innerHTML, DB.sectionHtml('/git', { forGood: false, del: { box, typed: '', more: {} } }));
    posted.length = 0;
    fire(del, 'click', { target: target({ del: 'go' }), preventDefault() {} });
    assert.deepStrictEqual(posted, [], 'Delete is off until the name is typed');
    fire(del, 'input', { target: target({}, { matches: (s) => s === 'input.delname', value: 'git' }) });
    assert.ok(del.innerHTML.includes('value="git"') && !del.innerHTML.includes('data-del="go" disabled'), 'on once it is');
    fire(del, 'keydown', { key: 'Enter', target: target({}, { matches: (s) => s === 'input.delname' }), preventDefault() {} });
    assert.deepStrictEqual(posted, [{ type: 'deleteGo', token: 4, name: 'git' }]);
    send({ type: 'deleteBox', box: { ...box, state: 'deleting', doing: 1 } });
    assert.ok(del.innerHTML.includes('Moving to the Trash…'));
    posted.length = 0;
    fire(del, 'keydown', { key: 'Escape', target: target({}), preventDefault() {} });
    assert.deepStrictEqual(posted, [], 'a delete under way goes on');
    send({ type: 'deleteBox', box: null });
    assert.strictEqual(del.innerHTML, DB.sectionHtml('/git', { forGood: false }), 'the box closed');
    // Cancel: the box goes at once, and the host's late news of it is not drawn
    send({ type: 'deleteBox', box: { ...box, token: 5 } });
    fire(del, 'click', { target: target({ del: 'cancel' }), preventDefault() {} });
    assert.deepStrictEqual(posted, [{ type: 'deleteCancel', token: 5 }]);
    assert.strictEqual(del.innerHTML, DB.sectionHtml('/git', { forGood: false }));
    send({ type: 'deleteBox', box: { ...box, token: 5, checked: 2 } });
    assert.ok(!del.innerHTML.includes('delbox'), 'late news of a box closed here');
    // "N more" opens the rest of a list
    const many = Array.from({ length: 7 }, (_, i) => ({ dir: `/git/r${i}`, name: `r${i}`, what: '1 changed' }));
    send({ type: 'deleteBox', box: { ...box, token: 6, atStake: many } });
    assert.ok(del.innerHTML.includes('2 more'));
    fire(del, 'click', { target: target({ del: 'more', list: 'stake' }), preventDefault() {} });
    assert.ok(!del.innerHTML.includes('2 more') && del.innerHTML.includes('r6'));
    // the Agents part off: Permissions and Codebase search go, Delete stays; home's tab has no Delete
    send({ ...ws, agents: false });
    assert.deepStrictEqual([root.innerHTML, search.innerHTML], ['', '']);
    assert.ok(del.innerHTML.includes('Delete Recursively…'));
    send({ ...ws, path: '/home/lee', label: '~', deletable: false });
    assert.strictEqual(del.innerHTML, '');
    assert.strictEqual(head.innerHTML, '<h1>~</h1>');
  }

  // ---- the Delete section's words, and its box, the Repos view's own drawn without the inline style the tab's CSP
  // blocks
  {
    const DB = require('../media/deletebox.js');
    const P = require('../media/page.js');
    assert.strictEqual(P.deleteBoxHtml, DB.deleteBoxHtml, "the Repos view's box is the same");
    assert.strictEqual(P.canDelete, DB.canDelete);
    assert.strictEqual(P.ICONS.loading, DB.LOADING, 'with the same spinner');
    const s = DB.sectionHtml('/git');
    assert.ok(s.startsWith('<div class="del"><h2>Delete</h2>'));
    assert.strictEqual(txt(s), 'DeleteMoves /git and everything in it to the Trash, and takes it off the Workspaces list.Delete Recursively…');
    assert.ok(s.includes('<button type="button" class="dbtn" data-act="delete">Delete Recursively…</button>'));
    assert.ok(txt(DB.sectionHtml('/git', { forGood: true })).includes('Deletes /git and everything in it for good, and takes it off the Workspaces list.'), 'a remote window has no Trash');
    const box = { token: 3, at: 'w:/git', path: '/git', state: 'checking', title: 'Delete /git?', ready: false, checked: 0, total: 2, name: null, atStake: [], unread: [] };
    const withBox = DB.sectionHtml('/git', { del: { box, typed: '', more: {} } });
    assert.ok(withBox.indexOf('data-act="delete"') < withBox.indexOf('class="delbox"'), 'the box under the button');
    assert.ok(withBox.includes(DB.deleteBoxHtml(box, { indent: null })) && !withBox.includes('style='), 'no inline style');
    assert.ok(DB.deleteBoxHtml(box).includes('style="margin-left: 38px"'), "the Repos view's still indented");
    const evil = DB.sectionHtml('<img src=x onerror=alert(1)>');
    assert.ok(!evil.includes('<img') && evil.includes('&lt;img src=x onerror=alert(1)&gt;'), 'escaped');
  }

  console.log('PERMISSIONS PANEL OK');
})().catch((e) => { console.error(e); process.exit(1); });
