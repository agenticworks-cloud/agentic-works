'use strict';
// A workspace's Permissions tab (note 108, "A workspace's tab"): one tab per workspace, what it asks the Agents part,
// what the page's messages may make it do, and the page's words.
const assert = require('assert');
const { fakeVscode, installVscode, Uri } = require('./stubs');

const vs = fakeVscode();
installVscode(vs);
const rec = vs._rec;
const { createPermissionsPanels } = require('../src/permissionsPanel.js');
const PAGE = require('../media/permissions.js');

const IDS = ['read', 'edit', 'delete', 'shell', 'commit', 'push', 'web', 'mcpRead', 'mcpChange', 'agents'];
const viewOf = (path, over = {}) => ({ path, title: 'Acme AI Gateway', all: true, rows: IDS.map((id) => ({ id, label: id, value: true })), ...over });
const flush = () => new Promise((r) => setImmediate(r));
const txt = (h) => h.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&');

(async () => {
  const runs = [];
  let run = async (id, arg) => { runs.push([id, arg]); return viewOf(arg.path || arg); };
  let listed = ['/git', '/home/lee'];
  const panels = createPermissionsPanels({
    vscode: vs, media: Uri.file('/ext/repos/media'), run: (...a) => run(...a), listed: () => listed,
    label: (p) => (p === '/home/lee' ? '~' : p), home: '/home/lee',
    realpath: (p) => { if (p === '/data/users') return '/home'; throw new Error(`ENOENT: ${p}`); },   // /data/users a link to /home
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
    vscode: vs, media: Uri.file('/ext/repos/media'), run: (...a) => run(...a), listed: () => listed, label: (x) => x, home: '/Users/Jos\u00e9 Wei\u00df',
    realpath: (x) => { if (x === '/Users/Jos\u00e9 Wei\u00df') return '/Volumes/data/jose'; throw new Error(`ENOENT: ${x}`); },
  });
  for (const w of listed) {
    await macPanels.open({ path: w });
    assert.strictEqual(await homeFlag(rec.panels[rec.panels.length - 1]), true, JSON.stringify(w));
  }
  macPanels.dispose();

  // ---- the page
  const view = viewOf('/git');
  const html = PAGE.viewHtml(view, '/git');
  assert.ok(html.includes("What Agentic Works' Claude tabs may do in /git's folders without asking first."));
  // dot folders are covered as any other (Sean, 2026-12-01: "do not exclude dot folders"), but for home's own
  assert.ok(html.includes("Covers every folder in /git and everything inside them, dot folders included, such as a repository's .git, .vscode and .claude."));
  assert.ok(!/does not start with a dot|always asks|Home/.test(txt(html)), 'no folder left out, nothing said of home');
  const homes = "Covers every folder in ~ and everything inside them, dot folders included, such as a repository's .git, .vscode and .claude. Home's own dot folders, such as ~/.ssh and ~/.config, and ~/Library are never covered.";
  assert.ok(txt(PAGE.viewHtml(viewOf('/home/lee'), '~', true)).includes(homes), 'home, or a workspace holding it');
  assert.ok(txt(PAGE.notRunningHtml('~', true)).includes(homes), 'and when the Agents part did not answer');
  assert.ok(html.includes('Permissions — /git'));
  assert.ok(html.includes('Acme AI Gateway'), "the column's title");
  const note = "Found in the command's words. To be asked before every command, turn Run shell commands off.";
  assert.strictEqual(html.split(note).length - 1, 3, 'under delete, commit and push');
  assert.ok(html.indexOf('data-row="delete"') < html.indexOf(note) && html.indexOf(note) < html.indexOf('data-row="shell"'));
  assert.ok(PAGE.viewHtml({ ...view, broken: true }, '/git').includes('The switches could not be read, so every tab asks.'));
  assert.ok(!html.includes('The switches could not be read'));
  // All: on, off, neither
  const allOf = (h) => /data-row="all"[^>]*aria-checked="([a-z]+)"/.exec(h)[1];
  assert.strictEqual(allOf(html), 'true');
  assert.strictEqual(allOf(PAGE.viewHtml({ ...view, all: false }, '/git')), 'false');
  assert.strictEqual(allOf(PAGE.viewHtml({ ...view, all: null }, '/git')), 'mixed');
  assert.deepStrictEqual(PAGE.setMessage(view, 'all'), { type: 'set', row: 'all', value: false });
  assert.deepStrictEqual(PAGE.setMessage({ ...view, all: false }, 'all'), { type: 'set', row: 'all', value: true });
  assert.deepStrictEqual(PAGE.setMessage({ ...view, all: null }, 'all'), { type: 'set', row: 'all', value: true });
  assert.deepStrictEqual(PAGE.setMessage(view, 'push'), { type: 'set', row: 'push', value: false });
  assert.strictEqual(PAGE.setMessage(view, 'nonsense'), null);
  // everything drawn is escaped
  const evil = '<img src=x onerror=alert(1)>';
  const bad = PAGE.viewHtml({ ...view, title: evil, rows: [{ id: 'read', label: evil, value: false }] }, evil);
  assert.ok(!bad.includes('<img'), 'no tag from a label, a title or the path');
  assert.ok(txt(bad).includes(evil));
  // the page when the Agents part did not answer
  const gone = PAGE.notRunningHtml('/git');
  assert.ok(gone.includes('The Agents part did not answer, so the switches cannot be shown.') && gone.includes('data-act="retry"'));
  assert.strictEqual(PAGE.clickMessage({ act: 'retry' }).type, 'retry');

  console.log('PERMISSIONS PANEL OK');
})().catch((e) => { console.error(e); process.exit(1); });
