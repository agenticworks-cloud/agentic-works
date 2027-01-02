'use strict';
// What of Repos changes the window's folders (src/joining.js, docs/notes/151), through its own activation: in a window on
// a workspace with a folder, a repo checked out and a folder made for one join it by themselves; what is deleted, or gone
// from the disk, goes out. test/joining.test.js has the rules themselves, test/host.test.js a window on a folder.
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fakeVscode, installVscode, makeMemento, Uri } = require('./stubs.js');

const opts = {}, vscode = fakeVscode(opts), rec = vscode._rec;
installVscode(vscode);
const ext = require('../src/extension.js');
const { runProcess } = require('../src/accounts.js');

const WAITS = { look: 20, no: 30, record: 150 };
const HERE = '/w/acme.code-workspace', HERE_URI = String(Uri.file(HERE));
const until = async (what, ok) => { for (const end = Date.now() + 10000; Date.now() < end;) { if (ok()) return; await new Promise((r) => setTimeout(r, 5)); } throw new Error(`gave up waiting until ${what}`); };
const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).toString();

const account = { login: 'lee', source: 'gh' };
const run = async (cmd, args) => {
  if (cmd !== 'gh') return runProcess(cmd, args);
  return args[1] === 'token' ? { code: 0, stdout: 'gho_test\n', stderr: '' } : { code: 0, stdout: 'Logged in to github.com account lee (keyring)\n', stderr: '' };
};
const fetch = async () => ({ status: 200, ok: true, headers: { get: () => null }, text: async () => '', json: async () => [] });

/**
 * Repos started in a window of `folders` (names below its home), on the workspace HERE unless `file` says otherwise, with
 * these checkouts `pending` and these `workspaces` listed. `at`: a path below the home; `updates()`: what VS Code was asked
 * for since the last time; `remembered()`: the folders that joined; `written()`: those written down as joining;
 * `repo(name)`: one that `gannet.checkout` can clone; `close()`: the window closes, at the latest as the test ends.
 */
async function started(t, { folders = ['works'], make = [], file = HERE, pending = [], workspaces = ['code'], joined } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'joining-host-')), at = (name) => path.join(home, name);
  for (const name of [...workspaces, ...folders, ...make]) fs.mkdirSync(at(name), { recursive: true });
  const src = at('src'), bare = at('widgets.git');
  fs.mkdirSync(src);
  git(src, 'init', '-q', '-b', 'main'); fs.writeFileSync(path.join(src, 'a.txt'), 'hi'); git(src, 'add', '.'); git(src, 'commit', '-qm', 'one');
  git(home, 'clone', '-q', '--bare', src, bare);
  const repo = (name, r = {}) => ({ fullName: `acme/${name}`, owner: 'acme', name, cloneUrl: bare, htmlUrl: `https://github.com/acme/${name}`, defaultBranch: 'main', ...r });
  const store = at('.store');
  fs.mkdirSync(store);
  const machineFile = path.join(store, 'machine.json'), machine = () => JSON.parse(fs.readFileSync(machineFile, 'utf8'));
  fs.writeFileSync(machineFile, JSON.stringify({ 'gannet.workspaces': workspaces.map(at), 'repos.directoriesDefaulted': true, 'gannet.pending': pending.map((j) => ({ account, folder: at('code'), target: null, pid: 999999999, ...j, repo: repo(j.repo) })) }));
  Object.assign(opts, { folders: folders.map(at), workspaceFile: file, asksTrust: false, refuseFolders: false });
  rec.folderUpdates.length = 0; rec.messages.length = 0; rec.executed.length = 0;
  const context = { globalState: makeMemento(), workspaceState: makeMemento(joined ? { 'gannet.joined.v1': joined.map(at) } : {}), subscriptions: [], globalStorageUri: Uri.file(store), storageUri: Uri.file(at('.window')), extensionPath: path.join(__dirname, '..') };
  await ext.activateWith(context, { run, fetch, home, extraDirectories: [], joinWaits: WAITS });
  const close = async () => { for (const d of context.subscriptions.splice(0)) d.dispose(); await ext.deactivate(); };
  t.after(close);
  return {
    home, at, context, machine, repo, st: ext._state(),
    command: (id, ...args) => vscode.commands.executeCommand(id, ...args),
    updates: () => rec.folderUpdates.splice(0).map((u) => [u.start, u.del, ...u.adds.map((a) => path.relative(home, a.uri.fsPath))]),
    folders: () => opts.folders.map((p) => path.relative(home, p)),
    remembered: () => (context.workspaceState.get('gannet.joined.v1') || []).map((p) => path.relative(home, p)),
    written: () => { try { return JSON.parse(fs.readFileSync(at('.window/joining.json'), 'utf8')).map((p) => path.relative(home, p)); } catch (_) { return []; } },
    close,
  };
}

test('a repo checked out joins the window by itself, after its others; nothing is said and nothing loads again', async (t) => {
  const s = await started(t, { folders: ['works', 'other'] });
  await s.command('gannet.checkout', { kind: 'repo', account, repo: s.repo('widgets') });
  await until('it joined', () => s.folders().length > 2);
  assert.deepStrictEqual([s.updates(), s.folders(), s.written()], [[[2, 0, 'code/widgets']], ['works', 'other', 'code/widgets'], ['code/widgets']]);
  // the next one after it, wherever it goes
  opts.openDialog = [s.at('elsewhere')];
  await s.command('gannet.checkoutTo', { kind: 'repo', account, repo: s.repo('gadgets') });
  await until('that one too', () => s.folders().length > 3);
  assert.deepStrictEqual(s.folders().at(-1), 'elsewhere/gadgets');
  assert.deepStrictEqual([rec.messages, rec.executed.filter((e) => /openFolder|reloadWindow|revealInExplorer/.test(e.id))], [[], []]);
});

test('not one that goes inside a folder of the window, which has it there, nor one that fails', async (t) => {
  const s = await started(t, { folders: ['works', 'code'] });
  await s.command('gannet.checkout', { kind: 'repo', account, repo: s.repo('widgets') });
  assert.ok(fs.existsSync(s.at('code/widgets/a.txt')));
  opts.openDialog = [s.at('elsewhere')];
  await s.command('gannet.checkoutTo', { kind: 'repo', account, repo: s.repo('nope', { cloneUrl: s.at('missing.git') }) });
  assert.match(rec.messages.at(-1).msg, /could not check out acme\/nope/);
  await new Promise((r) => setTimeout(r, 50));
  assert.deepStrictEqual(s.updates(), []);
});

test('while VS Code asks about trust the checkout is done: no start goes on with it', async (t) => {
  const s = await started(t);
  opts.asksTrust = true;
  await s.command('gannet.checkout', { kind: 'repo', account, repo: s.repo('widgets') });
  await until('VS Code asks', () => rec.folderUpdates.length);
  assert.deepStrictEqual([s.machine()['gannet.pending'], s.written()], [[], ['code/widgets']]);
  // its answer, a minute later
  await new Promise((r) => setTimeout(r, WAITS.record + 50));
  assert.deepStrictEqual(s.written(), ['code/widgets']);
  vscode._toldFolders();
  await until('the record goes', () => !s.written().length);
});

test('the workspace it was asked for in is in its record; one that a start goes on with joins there alone', async (t) => {
  const s = await started(t);
  let during = null;
  const withProgress = vscode.window.withProgress;
  vscode.window.withProgress = (...a) => { during = s.machine()['gannet.pending']; return withProgress(...a); };
  try { await s.command('gannet.checkout', { kind: 'repo', account, repo: s.repo('widgets') }); } finally { vscode.window.withProgress = withProgress; }
  const [{ id, ...job }, ...more] = during;
  assert.ok(id && !more.length);
  assert.deepStrictEqual(job, { repo: s.repo('widgets'), account, folder: s.at('code'), target: null, window: HERE_URI, pid: process.pid }, 'with all that a start needs to go on with it');
  await s.close();
  // of an older version: it says nothing; of a window on a folder; of another workspace; and of this one
  const next = await started(t, { pending: [{ id: 'a', repo: 'older' }, { id: 'b', repo: 'folder', window: '' }, { id: 'c', repo: 'another', window: 'file:///w/another.code-workspace' }, { id: 'd', repo: 'here', window: HERE_URI }] });
  await next.st.resumed;
  assert.deepStrictEqual(['older', 'folder', 'another', 'here'].filter((n) => !fs.existsSync(next.at(`code/${n}/a.txt`))), [], 'all of them are checked out');
  await until('it joined', () => next.folders().length > 1);
  await new Promise((r) => setTimeout(r, 2 * WAITS.no));
  assert.deepStrictEqual([next.updates(), next.folders()], [[[1, 0, 'code/here']], ['works', 'code/here']]);
});

test('the window goes to another workspace while it clones: it does not join that', async (t) => {
  const s = await started(t);
  const withProgress = vscode.window.withProgress;
  vscode.window.withProgress = (...a) => { opts.workspaceFile = '/w/another.code-workspace'; return withProgress(...a); };
  try { await s.command('gannet.checkout', { kind: 'repo', account, repo: s.repo('widgets') }); } finally { vscode.window.withProgress = withProgress; }
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(fs.existsSync(s.at('code/widgets')));
  assert.deepStrictEqual(s.updates(), []);
});

test('a folder made for a repo not on GitHub yet joins too, also one that was there; pinning a folder adds nothing', async (t) => {
  const s = await started(t, { make: ['code/there', 'code/clone'] });
  git(s.at('code/clone'), 'init', '-q'); git(s.at('code/clone'), 'remote', 'add', 'origin', 'https://github.com/acme/clone.git');
  await s.command('gannet.pinFolder', { path: s.at('code/clone') });
  for (const name of ['new', 'there']) await s.command('gannet.newFolder', { path: s.at('code'), name, owner: 'acme', account: 'lee' });
  await until('both joined', () => s.folders().length > 2);
  assert.deepStrictEqual(s.folders(), ['works', 'code/new', 'code/there']);
  // a name that can't be used: nothing
  await s.command('gannet.newFolder', { path: s.at('code'), name: 'new', owner: 'acme', account: 'lee' });
  await new Promise((r) => setTimeout(r, 50));
  assert.strictEqual(s.updates().length, 2);
});

test('Add to Window goes the same way: written down first, after one that is joining', async (t) => {
  const s = await started(t, { make: ['code/widgets', 'code/gadgets'] });
  const open = (name) => s.command('gannet.openRepoPanel', { repo: `acme/${name}`, account: 'lee', copy: s.at(`code/${name}`) });
  for (const name of ['widgets', 'gadgets']) {
    git(s.at(`code/${name}`), 'init', '-q'); git(s.at(`code/${name}`), 'remote', 'add', 'origin', `https://github.com/acme/${name}.git`);
    await s.st.local.remember(`acme/${name}`, { path: s.at(`code/${name}`), login: 'lee' });
  }
  opts.asksTrust = true;
  assert.strictEqual(await open('widgets'), 'shown');
  const first = rec.panels.at(-1);
  assert.strictEqual(await open('gadgets'), 'shown');
  const both = [first.webview._send({ type: 'addToWindow', path: s.at('code/widgets') }), rec.panels.at(-1).webview._send({ type: 'addToWindow', path: s.at('code/gadgets') })];
  await until('VS Code asks', () => rec.folderUpdates.length);
  await new Promise((r) => setTimeout(r, 2 * WAITS.no));
  assert.deepStrictEqual([s.updates(), s.written(), rec.messages], [[[1, 0, 'code/widgets']], ['code/widgets'], []], 'the other waits for the answer');
  opts.asksTrust = false;
  vscode._toldFolders();
  await Promise.all(both);
  assert.deepStrictEqual([s.folders(), rec.messages], [['works', 'code/widgets', 'code/gadgets'], []]);
});

test('Remove from Window, in the menu of a copy that joined: it goes out and stays on the disk; the rows follow', async (t) => {
  const s = await started(t, { make: ['code/widgets'] });
  const view = vscode._resolveView('gannet.main');
  // the copies' rows, as the page has them now: a folder not on GitHub yet, and one that is a repo's copy
  const rows = async () => {
    await view._send({ type: 'ready' });
    const all = [];
    for (let parents = [null]; parents.length;) {
      const next = [];
      for (const parent of parents) {
        if (parent) await view._send({ type: 'expand', id: parent });
        for (const r of (view._posted.filter((m) => m.type === 'rows' && m.parent === parent).at(-1) || { rows: [] }).rows) {
          all.push(r);
          if (/^(owner|account-)/.test(r.contextValue)) next.push(r.id);
        }
      }
      parents = next;
    }
    return all;
  };
  const row = async (label) => { const r = (await rows()).find((x) => x.label === label); assert.ok(r, `a row of ${label}`); return r; };
  const menu = (id, r) => s.command(id, { webviewSection: 'row', viewItem: r.contextValue, nodeId: r.id });
  for (const name of ['code/widgets', 'works']) await s.st.tree.newFolders.add({ path: s.at(name), owner: 'lee', account: 'lee' });
  s.st.tree.redraw();
  assert.deepStrictEqual([(await row('widgets')).windowPlace, (await row('works')).windowPlace], ['', 'first']);
  const resets = () => view._posted.filter((m) => m.type === 'reset').length;
  let n = resets();
  await menu('gannet.addToWorkspace', await row('widgets'));
  assert.ok(resets() > n, 'the rows are drawn again as the window has it');
  assert.deepStrictEqual([s.folders(), s.remembered(), (await row('widgets')).windowPlace], [['works', 'code/widgets'], ['code/widgets'], 'more']);
  s.updates();
  // the window's first folder: nothing, were it asked for
  await menu('gannet.removeFromWindow', await row('works'));
  assert.deepStrictEqual([s.updates(), s.folders()], [[], ['works', 'code/widgets']]);
  n = resets();
  await menu('gannet.removeFromWindow', await row('widgets'));
  assert.ok(resets() > n);
  assert.deepStrictEqual([s.updates(), s.folders(), s.remembered(), (await row('widgets')).windowPlace], [[[1, 1]], ['works'], [], '']);
  assert.ok(fs.existsSync(s.at('code/widgets')));
  assert.deepStrictEqual(rec.messages, []);
  for (const arg of [undefined, {}, { nodeId: 'gone' }]) await s.command('gannet.removeFromWindow', arg);
  assert.deepStrictEqual(s.updates(), []);
  // VS Code refusing it: said, with the button again
  await menu('gannet.addToWorkspace', await row('widgets'));
  s.updates();
  opts.refuseFolders = true;
  let picks = 0;
  opts.pick = (msg, items) => { picks++; opts.refuseFolders = picks < 2; return items[0]; };
  try { await menu('gannet.removeFromWindow', await row('widgets')); } finally { opts.pick = undefined; }
  const refused = { level: 'info', msg: `VS Code did not take ${s.at('code/widgets')} out of this window.`, items: ['Remove from Window'] };
  assert.deepStrictEqual([rec.messages, s.updates().length, s.folders()], [[refused, refused], 3, ['works']]);
  // and that closed: no more of it
  await menu('gannet.addToWorkspace', await row('widgets'));
  rec.messages.length = 0;
  opts.refuseFolders = true;
  await menu('gannet.removeFromWindow', await row('widgets'));
  assert.deepStrictEqual([rec.messages, s.folders()], [[refused], ['works', 'code/widgets']]);
});

test('Delete… takes every folder of the window in what was deleted out of it, the last first', async (t) => {
  const s = await started(t, { folders: ['works', 'code/widgets', 'code/gadgets', 'code/widgets/inner'] });
  const view = vscode._resolveView('gannet.main');
  const box = () => { const b = view._posted.filter((m) => m.type === 'deleteBox').at(-1); return b && b.box; };
  await view._send({ type: 'ready' });
  await view._send({ type: 'expand', id: `w:${s.at('code')}` });
  const row = view._posted.filter((m) => m.type === 'rows' && m.parent === `w:${s.at('code')}`).at(-1).rows.find((r) => r.label === 'widgets');
  s.command('gannet.delete', { webviewSection: 'row', viewItem: row.contextValue, nodeId: row.id });
  await until('the box is ready', () => box() && box().ready);
  await view._send({ type: 'deleteGo', token: box().token, name: box().name || '' });
  await until('both are out', () => s.folders().length < 3);
  assert.ok(!fs.existsSync(s.at('code/widgets')));
  assert.deepStrictEqual([s.updates(), s.folders()], [[[3, 1], [1, 1]], ['works', 'code/gadgets']]);
});

test('with several workspaces, a checkout asks where: first the one with more of the window\'s folders, then as they are listed', async (t) => {
  const s = await started(t, { workspaces: ['a', 'b', 'c', 'd'], folders: ['works', 'c/one', 'd/one', 'd/two'] });
  await s.command('gannet.checkout', { kind: 'repo', account, repo: s.repo('widgets') });
  assert.deepStrictEqual(rec.quickPicks.at(-1).items.map((i) => path.relative(s.home, i.dir)), ['d', 'c', 'a', 'b']);
});

test('Rename… refuses a folder that holds one of the window\'s, a folder not on GitHub yet, or a listed workspace', async (t) => {
  const s = await started(t, { workspaces: ['code', 'code/team/more'], folders: ['works', 'code/plans/mine'], make: ['code/drafts/new', 'code/others/new', 'code/free'] });
  for (const name of ['code/drafts/new', 'code/others/new']) await s.st.tree.newFolders.add({ path: s.at(name), owner: 'lee', account: 'lee' });
  const view = vscode._resolveView('gannet.main'), ws = `w:${s.at('code')}`;
  await view._send({ type: 'ready' });
  await view._send({ type: 'expand', id: ws });
  const { rows } = view._posted.filter((m) => m.type === 'rows' && m.parent === ws).at(-1), said = {};
  for (const name of ['plans', 'drafts', 'others', 'team', 'free']) {
    await view._send({ type: 'renameCheck', id: rows.find((r) => r.label === name).id, name: 'other' });
    said[name] = view._posted.at(-1).message;
  }
  assert.deepStrictEqual(said, { plans: "Can't rename: it holds a folder open in this window.", drafts: "Can't rename: it holds a new folder Repos lists.",
    others: "Can't rename: it holds a new folder Repos lists.", team: "Can't rename: it holds a listed workspace.", free: null });
});

test('folders that joined and are gone from the disk go out at a start, and at ⟳', async (t) => {
  const s = await started(t, { folders: ['works', 'code/old', 'code/widgets', 'own'], make: ['code/more'], joined: ['code/old', 'code/widgets'] });
  await s.command('gannet.refresh');
  await new Promise((r) => setTimeout(r, 50));
  assert.deepStrictEqual(s.updates(), [], 'all of them are there');
  for (const name of ['code/old', 'own']) fs.rmSync(s.at(name), { recursive: true });
  await s.command('gannet.refresh');
  await until('it is out', () => s.remembered().length < 2);
  assert.deepStrictEqual(s.folders(), ['works', 'code/widgets', 'own'], 'one that the user added himself stays');
  // one that went while the window was closed
  await s.close();
  fs.rmSync(s.at('code/widgets'), { recursive: true });
  await ext.activateWith(s.context, { run, fetch, home: s.home, extraDirectories: [], joinWaits: WAITS });
  await until('it is out', () => !s.remembered().length);
  assert.deepStrictEqual(s.folders(), ['works', 'own']);
});

test('as the window closes, a join that waits for its answer ends with it, and stays written down', async (t) => {
  const s = await started(t);
  opts.asksTrust = true;
  await s.command('gannet.checkout', { kind: 'repo', account, repo: s.repo('widgets') });
  await until('VS Code asks', () => rec.folderUpdates.length);
  await s.close();
  vscode._toldFolders();
  await new Promise((r) => setTimeout(r, WAITS.record + 50));
  assert.deepStrictEqual(s.written(), ['code/widgets']);
});
