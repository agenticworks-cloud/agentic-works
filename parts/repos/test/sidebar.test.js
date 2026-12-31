'use strict';
// The sidebar webview provider: answers the page from the tree model, runs clicks and buttons, and names the row a
// right-click was on.
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { fakeVscode, installVscode, fakeBehind } = require('./stubs.js');
const vscode = fakeVscode();
installVscode(vscode);
const { makeTreeFixture } = require('./fixture.js');
const { GannetSidebar } = require('../src/sidebar.js');

/** The git asker (gitAsk.js) as the sidebar sees it: what it is asked is kept; answer() answers, as git would. */
function fakeGit() {
  const fns = [], answers = new Map(), calls = [];
  return { calls, ask: (root, why) => { calls.push(['ask', root, why]); return true; }, last: (root) => answers.get(root),
    onAnswer: (fn) => { fns.push(fn); return { dispose() {} }; }, forget: (root) => { calls.push(['forget', root]); answers.delete(root); },
    roots: () => [...answers.keys()], setActive: (on) => calls.push(['active', on]), refresh: () => calls.push(['refresh']),
    answer(root, map) { const prev = answers.get(root); answers.set(root, map); for (const fn of fns) fn(root, map, prev); } };
}

/** The watch (gitWatch.js) as the sidebar sees it: each set is kept, sorted; the sidebar's onChange is kept, for the
 *  test to call as the watch would. */
function fakeWatch() {
  const w = { sets: [], onChange: null, made: 0, disposed: false };
  w.watch = (onChange) => {
    w.made++; w.onChange = onChange;
    return { set: (roots) => { w.sets.push([...roots].sort()); }, dispose: () => { w.disposed = true; } };
  };
  return w;
}

(async () => {
  const fx = await makeTreeFixture(vscode);
  try {
    const rec = vscode._rec;
    const gh = path.join(fx.home, 'github'), gone = path.join(fx.home, 'gone');
    await fx.workspaces.add(gone);
    const g = fakeGit();
    const sidebar = new GannetSidebar({ vscode, tree: fx.tree, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext'), canReveal: (p) => p === gh || p === gone, git: g });
    assert.strictEqual(GannetSidebar.viewType, 'gannet.main');
    vscode.window.registerWebviewViewProvider(GannetSidebar.viewType, sidebar);
    const view = vscode._resolveView('gannet.main');
    assert.strictEqual(view.webview.options.enableScripts, true);
    assert.ok(view.webview.html.includes('Content-Security-Policy'));
    assert.ok(view.webview.html.includes('/ext/media/page.js'));
    assert.ok(view.webview.html.includes('/ext/media/select.js'));
    assert.ok(/src="[^"]*\/ext\/media\/deletebox\.js"/.test(view.webview.html), "the Delete… box's drawing");
    assert.ok(/href="[^"]*\/ext\/media\/deletebox\.css"/.test(view.webview.html), 'and its look');
    await view._send({ type: 'ready' });
    assert.deepStrictEqual(view._posted[0], { type: 'features', prs: true, agents: true, connections: false, git: { colors: true, badges: true } }, 'first, so the first rows drawn have their buttons');
    assert.deepStrictEqual(view._posted[1], { type: 'workspaces', items: [{ path: gh, label: '~/github', missing: false, deletable: true }, { path: gone, label: '~/gone', missing: true, deletable: false }] }, 'no reveal flag: the rows have no Reveal');
    assert.strictEqual(view._posted[2].type, 'rows');
    assert.strictEqual(view._posted[2].parent, null);
    const owner = view._posted[2].rows[0];
    assert.strictEqual(owner.label, 'contoso');
    await view._send({ type: 'expand', id: owner.id });
    assert.strictEqual(view._posted.at(-1).parent, owner.id);
    // Review Focus 1: unknown ids and messages are ignored
    const n = view._posted.length, ran = rec.executed.length;
    await view._send({ type: 'expand', id: 'o:x:x/zzz' });
    await view._send({ type: 'click', id: 'o:x:x/zzz' });
    await view._send({ type: 'act', act: 'checkout', id: 'o:x:x/zzz' });
    await view._send({ type: 'nonsense' });
    await view._send(null);
    assert.strictEqual(view._posted.length, n);
    assert.strictEqual(rec.executed.length, ran);
    // a click runs the item's own command with its own arguments
    const sean = view._posted[2].rows.find((r) => r.label === 'seanahn');
    await view._send({ type: 'expand', id: sean.id });
    const seanKids = view._posted.at(-1).rows;
    const perchRow = seanKids.find((r) => r.label === 'perch');
    await view._send({ type: 'expand', id: perchRow.id });
    const file = view._posted.at(-1).rows.find((r) => r.icon && r.icon.id === 'file');
    await view._send({ type: 'click', id: file.id });
    assert.strictEqual(rec.executed.at(-1).id, 'vscode.open');
    assert.strictEqual(rec.executed.at(-1).args[0].fsPath, path.join(fx.perch, 'a.txt'));
    // the cloud button and the workspace panel
    const repoRemote = seanKids.find((r) => r.contextValue === 'repo-remote');
    await view._send({ type: 'act', act: 'checkout', id: repoRemote.id });
    assert.strictEqual(rec.executed.at(-1).id, 'gannet.checkout');
    assert.strictEqual(rec.executed.at(-1).args[0].repo.fullName, 'seanahn/' + repoRemote.label);
    await view._send({ type: 'ws', act: 'remove', path: gh });
    assert.deepStrictEqual(rec.executed.at(-1), { id: 'gannet.removeWorkspace', args: [{ path: gh }] });
    const ranBefore = rec.executed.length;
    await view._send({ type: 'ws', act: 'reveal', path: gh });
    assert.strictEqual(rec.executed.length, ranBefore, 'the panel no longer reveals a workspace');
    await view._send({ type: 'ws', act: 'add' });
    assert.deepStrictEqual(rec.executed.at(-1), { id: 'gannet.addWorkspace', args: [] });
    // a right-click's context names the row
    assert.strictEqual(sidebar.resolve({ webviewSection: 'row', nodeId: owner.id }).owner, 'contoso');
    assert.strictEqual(sidebar.resolve({ nodeId: 'gone' }), undefined);
    const node = sidebar.resolve({ nodeId: owner.id });
    assert.strictEqual(sidebar.resolve(node), node, 'a node passes through');
    assert.strictEqual(sidebar.resolve(undefined), undefined);
    // workspaces again on request
    sidebar.refreshWorkspaces();
    assert.strictEqual(view._posted.at(-1).type, 'workspaces');
    // a change redraws: reset, ids handed out before are forgotten
    fx.tree.redraw();
    assert.deepStrictEqual(view._posted.at(-1), { type: 'reset' });
    assert.strictEqual(sidebar.resolve({ nodeId: file.id }), undefined);

    // Final review: an answer that arrives after a redraw is dropped, not posted or remembered
    {
      let fire, hold;
      const A = { kind: 'info', label: 'a' }, old = { kind: 'info', label: 'old' };
      const slow = {
        onDidChangeTreeData: (f) => { fire = f; },
        getTreeItem: (n) => ({ label: n.label, collapsibleState: n === A ? 1 : 0 }),
        getChildren: (n) => (n ? new Promise((r) => { hold = r; }) : Promise.resolve([A])),
      };
      const sb = new GannetSidebar({ vscode, tree: slow, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext') });
      vscode.window.registerWebviewViewProvider('gannet.slow', sb);
      const v = vscode._resolveView('gannet.slow');
      await v._send({ type: 'ready' });
      const aId = v._posted.at(-1).rows[0].id;
      const pending = v._send({ type: 'expand', id: aId });
      fire();                                   // the tree changed while A's children were on their way
      hold([old]);
      await pending;
      assert.deepStrictEqual(v._posted.at(-1), { type: 'reset' }, 'the late answer is not posted');
      assert.strictEqual(sb.resolve({ nodeId: aId + '/i:old' }), undefined, 'nor remembered');
    }
    {
      const pending = [];
      const sb = new GannetSidebar({
        vscode, tree: fx.tree, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext'),
        search: (options, { signal }) => new Promise((resolve) => pending.push({ options, signal, resolve })),
      });
      fs.writeFileSync(path.join(fx.perch, '.git'), 'gitdir: worktree');
      vscode.window.registerWebviewViewProvider('gannet.fileSearch', sb);
      const v = vscode._resolveView('gannet.fileSearch');
      await v._send({ type: 'ready' });
      const roots = v._posted.find((m) => m.type === 'rows').rows;
      const ownerId = roots.find((r) => r.label === 'seanahn').id;
      await v._send({ type: 'expand', id: ownerId });
      const localRepo = v._posted.at(-1).rows.find((r) => r.label === 'perch');
      const remoteRepo = v._posted.at(-1).rows.find((r) => r.label === 'rookery');
      const first = v._send({ type: 'searchFiles', request: 1, query: 'old' });
      assert.deepStrictEqual(pending[0].options.roots, [gh], 'all available workspaces by default');
      await v._send({ type: 'selectSearchScope', id: localRepo.id });
      assert.strictEqual(pending[0].signal.aborted, true);
      assert.deepStrictEqual(v._posted.at(-1), { type: 'searchScope', id: localRepo.id, label: 'perch' });
      const posted = v._posted.length;
      await v._send({ type: 'selectSearchScope', id: remoteRepo.id });
      await v._send({ type: 'selectSearchScope', id: 'w:/arbitrary' });
      assert.strictEqual(v._posted.length, posted, 'unavailable and unknown scopes leave the selected folder alone');
      fx.tree.redraw();
      // VS Code's own excludes go with it, as its Search view takes them: files.exclude, and search.exclude over it;
      // only the globs set to true (a `when` clause can't be told here)
      vscode._config['files.exclude'] = { '**/.git': true, '**/off': true, '**/*.js': { when: '$(basename).ts' } };
      vscode._config['search.exclude'] = { '**/node_modules': true, '**/off': false };
      const options = { query: 'needle', matchCase: true, wholeWord: true, regex: false, include: '*.txt', exclude: 'vendor/**' };
      const second = v._send({ type: 'searchFiles', request: 2, ...options });
      assert.deepStrictEqual(pending[1].options, { roots: [fx.perch], ...options, home: fx.home, settingsExclude: ['**/.git', '**/node_modules'] },
        'scope survives a tree reset; the home folder and the exclude settings go with it');
      delete vscode._config['files.exclude'];
      delete vscode._config['search.exclude'];
      const stale = { files: [], count: 0, limited: false };
      const match = { line: 4, text: '  needle', ranges: [{ start: 2, end: 8 }] };
      const filePath = path.join(fx.perch, 'a.txt');
      pending[1].resolve({ files: [{ path: filePath, root: fx.perch, matches: [match] }], count: 1, limited: true });
      await second;
      pending[0].resolve(stale);
      await first;
      assert.deepStrictEqual(v._posted.at(-1), {
        type: 'fileSearchResults', request: 2, count: 1, capped: true,
        files: [{ id: 0, repoId: fx.perch, repo: 'perch', file: 'a.txt', path: filePath, matches: [match] }],
      });
      const opened = rec.executed.length;
      await v._send({ type: 'openSearchMatch', request: 1, id: 0, line: 4 });
      await v._send({ type: 'openSearchMatch', request: 2, id: 0, line: 8 });
      assert.strictEqual(rec.executed.length, opened);
      await v._send({ type: 'openSearchMatch', request: 2, id: 0, line: 4, path: '/irrelevant' });
      assert.deepStrictEqual(rec.executed.at(-1), {
        id: 'vscode.openWith', args: [vscode.Uri.file(filePath), 'default', { selection: new vscode.Range(4, 2, 4, 2) }],
      });
      await v._send({ type: 'selectSearchScope', id: 'w:' + gh });
      assert.deepStrictEqual(v._posted.at(-1), { type: 'searchScope', id: 'w:' + gh, label: '~/github' });
      await v._send({ type: 'selectSearchScope', id: null });
      assert.deepStrictEqual(v._posted.at(-1), { type: 'searchScope', id: null, label: 'all workspaces' });
      const third = v._send({ type: 'searchFiles', request: 3, query: 'third' });
      await v._send({ type: 'cancelFileSearch', request: 2 });
      assert.strictEqual(pending[2].signal.aborted, false, 'a late cancel does not stop a newer request');
      v._dispose();
      assert.strictEqual(pending[2].signal.aborted, true);
      pending[2].resolve(stale);
      await third;
      assert.strictEqual(v._posted.at(-1).type, 'searchScope');
      sb.dispose();
      fs.unlinkSync(path.join(fx.perch, '.git'));
    }
    // 0.5.0: New Folder from the panel; a drop moves a new folder onto an owner, and nothing else moves
    await view._send({ type: 'ws', act: 'create', path: gh, name: 'newthing', owner: 'contoso', account: 'contoso-sean' });
    assert.deepStrictEqual(rec.executed.at(-1), { id: 'gannet.newFolder', args: [{ path: gh, name: 'newthing', owner: 'contoso', account: 'contoso-sean' }] });
    const nCheck = view._posted.length;
    await view._send({ type: 'checkName', path: gh, name: 'x' });
    assert.strictEqual(view._posted.length, nCheck, 'no checker: no answer');
    await view._send({ type: 'listFolders', path: gh });
    assert.strictEqual(view._posted.length, nCheck, 'no lister: no answer');
    // 2026-12-01: the folders already there, listed under the name box; one picked is pinned, a clone's way into Recent.
    // Only for a listed directory, and only one folder name in it
    {
      const asked = [];
      const sb = new GannetSidebar({ vscode, tree: fx.tree, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext'),
        listFolders: (dir) => { asked.push(dir); return [{ name: 'hub', kind: 'clone', full: 'contoso/hub' }]; } });
      vscode.window.registerWebviewViewProvider('gannet.folders', sb);
      const v = vscode._resolveView('gannet.folders');
      await v._send({ type: 'listFolders', path: gh });
      assert.deepStrictEqual(v._posted.at(-1), { type: 'folderChoices', path: gh, items: [{ name: 'hub', kind: 'clone', full: 'contoso/hub' }] });
      const n = v._posted.length;
      await v._send({ type: 'listFolders', path: '/etc' });
      assert.deepStrictEqual([v._posted.length, asked], [n, [gh]], 'a directory not listed is not read');
      await v._send({ type: 'ws', act: 'pin', path: gh, name: 'hub' });
      assert.deepStrictEqual(rec.executed.at(-1), { id: 'gannet.pinFolder', args: [{ path: path.join(gh, 'hub') }] });
      const ran = rec.executed.length;
      for (const [p, name] of [[gh, '..'], [gh, '../x'], [gh, 'a/b'], [gh, ''], [gh, 3], ['/etc', 'passwd']]) await v._send({ type: 'ws', act: 'pin', path: p, name });
      assert.strictEqual(rec.executed.length, ran, 'nothing but one folder name in a listed directory');
    }
    // 2026-12-01: each workspace's own tree, asked for under w:<path>, for a listed directory only; Delete… on its rows
    // and on a workspace's line, nothing else
    {
      fs.mkdirSync(path.join(gh, 'stuff', 'inner'), { recursive: true });
      fs.writeFileSync(path.join(gh, 'stuff', 'f.txt'), 'x');
      await view._send({ type: 'expand', id: 'w:' + gh });
      const kids = view._posted.at(-1);
      assert.strictEqual(kids.parent, 'w:' + gh);
      const stuff = kids.rows.find((r) => r.label === 'stuff');
      assert.ok(stuff && stuff.hasChildren && stuff.contextValue === 'ws-dir', JSON.stringify(kids.rows));
      await view._send({ type: 'expand', id: stuff.id });
      assert.deepStrictEqual(view._posted.at(-1).rows.map((r) => [r.label, r.contextValue]), [['inner', 'ws-dir'], ['f.txt', 'ws-file']]);
      const n = view._posted.length;
      for (const id of ['w:/etc', 'w:' + path.join(gh, 'stuff')]) await view._send({ type: 'expand', id });
      assert.strictEqual(view._posted.length, n, 'not a listed directory: nothing read');
      // a listed one not there: nothing read, and the workspaces again, so the page has its line missing and doesn't
      // wait for its rows
      await view._send({ type: 'expand', id: 'w:' + gone });
      assert.deepStrictEqual(view._posted.slice(n), [{ type: 'workspaces', items: sidebar.workspaceItems() }]);
      assert.ok(sidebar.workspaceItems().find((w) => w.path === gone).missing);
      // a row's bin posts `delete` with row ids now (2026-12-05); the old `act` runs nothing
      const ran1 = rec.executed.length;
      await view._send({ type: 'act', act: 'delete', id: stuff.id });
      assert.strictEqual(rec.executed.length, ran1, 'act delete runs nothing');
      assert.strictEqual(sidebar.resolve({ nodeId: stuff.id }).path, path.join(gh, 'stuff'));
      // several rows (2026-12-05): the page says which rows are selected; Delete names rows, never paths
      const other = 'w:' + gh + '/d:x';
      await view._send({ type: 'selection', ids: [stuff.id, other] });
      assert.deepStrictEqual([sidebar.selection, sidebar.selectionWith(stuff.id), sidebar.selectionWith('w:q')], [[stuff.id, other], [stuff.id, other], ['w:q']]);
      await view._send({ type: 'selection', ids: 'x' });
      assert.deepStrictEqual(sidebar.selection, []);
      await view._send({ type: 'delete', ids: [stuff.id], at: stuff.id });
      assert.deepStrictEqual(rec.executed.at(-1), { id: 'gannet.delete', args: [{ ids: [stuff.id], at: stuff.id }] });
      const ran0 = rec.executed.length;
      for (const m of [{ ids: stuff.id, at: stuff.id }, { ids: [stuff.id] }]) await view._send({ type: 'delete', ...m });
      assert.strictEqual(rec.executed.length, ran0, 'rows and a row to stand under, or nothing');
      assert.deepStrictEqual(sidebar.rowsFor([stuff.id]).items.map((r) => r.path), [path.join(gh, 'stuff')]);
      const ran = rec.executed.length;
      await view._send({ type: 'act', act: 'delete', id: view._posted.find((m) => m.type === 'rows' && m.parent == null).rows[0].id });
      await view._send({ type: 'ws', act: 'delete', path: '/etc' });
      assert.strictEqual(rec.executed.length, ran, 'not a GitHub row, not a directory not listed');
      // a workspace's own Delete is in its tab, which its line's gear opens; its line has none (Sean, 2026-12-13)
      for (const act of ['delete', 'permissions']) await view._send({ type: 'ws', act, path: gh });
      assert.strictEqual(rec.executed.length, ran, 'not from the line');
      await view._send({ type: 'ws', act: 'settings', path: gh });
      assert.deepStrictEqual(rec.executed.at(-1), { id: 'gannet.openPermissions', args: [{ path: gh }] });
      await view._send({ type: 'ws', act: 'settings', path: '/etc' });
      assert.strictEqual(rec.executed.length, ran + 1, 'a directory not listed has no tab');
      const items = sidebar.workspaceItems();
      assert.ok(items.every((w) => w.deletable === (!w.missing && w.path !== fx.home)), JSON.stringify(items));
      fs.rmSync(path.join(gh, 'stuff'), { recursive: true, force: true });
      // the box's Delete and Cancel go to the box (deleteBox.js), which knows which box is open; a page drawn again gets
      // the box again
      const calls = [];
      sidebar.deleteBox = { go: async (t, name) => { calls.push(['go', t, name]); }, cancel: (t) => calls.push(['cancel', t]), resend: () => calls.push(['resend']) };
      await view._send({ type: 'deleteGo', token: 4, name: 'stuff' });
      await view._send({ type: 'deleteGo', token: 4 });
      await view._send({ type: 'deleteCancel', token: 4 });
      await view._send({ type: 'ready' });
      assert.deepStrictEqual(calls, [['go', 4, 'stuff'], ['go', 4, ''], ['cancel', 4], ['resend']]);
      sidebar.deleteBox = null;
      await view._send({ type: 'deleteGo', token: 4, name: 'stuff' });
      await view._send({ type: 'deleteCancel', token: 4 });
      assert.strictEqual(calls.length, 4, 'no box: nothing');
    }
    // 2026-12-05 (note 510): Rename… names a row; the host finds the path, checks it, and VS Code renames it
    {
      const R = require('../src/renaming.js');
      const dir = path.join(gh, 'rn');
      fs.mkdirSync(dir, { recursive: true });
      const f = path.join(dir, 'f.txt'), g = path.join(dir, 'g.txt'), h = path.join(dir, 'h.txt');
      fs.writeFileSync(f, 'f'); fs.writeFileSync(h, 'h');
      const renamed = [];
      let answer = true;
      sidebar.rules = () => ({ roots: [gh], home: fx.home, keep: [], known: { copies: [], newFolders: [], workspaces: [gh], windowFolders: [] } });
      sidebar.renameFile = async (from, to) => { renamed.push([from, to]); return answer; };
      await view._send({ type: 'expand', id: 'w:' + gh });
      const rn = view._posted.at(-1).rows.find((r) => r.label === 'rn');
      await view._send({ type: 'expand', id: rn.id });
      const fRow = view._posted.at(-1).rows.find((r) => r.label === 'f.txt');
      const seen = () => view._posted.length;
      await view._send({ type: 'renameCheck', id: fRow.id, name: 'g.txt' });
      assert.deepStrictEqual(view._posted.at(-1), { type: 'renameCheck', id: fRow.id, name: 'g.txt', ok: true, message: null, same: false });
      await view._send({ type: 'renameCheck', id: fRow.id, name: 'h.txt' });
      assert.deepStrictEqual(view._posted.at(-1), { type: 'renameCheck', id: fRow.id, name: 'h.txt', ok: false, message: 'h.txt is already taken in this folder.', same: false });
      await view._send({ type: 'renameCheck', id: fRow.id, name: 'f.txt' });
      assert.deepStrictEqual([view._posted.at(-1).ok, view._posted.at(-1).same], [true, true]);
      // a VS Code that says no: an error under the row, and nothing renamed
      answer = false;
      await view._send({ type: 'rename', id: fRow.id, name: 'g.txt' });
      assert.deepStrictEqual(view._posted.at(-1), { type: 'renameError', id: fRow.id, name: 'g.txt', message: R.NOT_RENAMED });
      answer = true;
      renamed.length = 0;
      // a taken name is refused before VS Code is asked; the row's own name renames nothing
      const n0 = seen();
      await view._send({ type: 'rename', id: fRow.id, name: 'h.txt' });
      assert.deepStrictEqual(view._posted.at(-1), { type: 'renameError', id: fRow.id, name: 'h.txt', message: 'h.txt is already taken in this folder.' });
      // A6: the row's own name still gets an answer, or the page waits at "Renaming…" for ever
      await view._send({ type: 'rename', id: fRow.id, name: 'f.txt' });
      assert.deepStrictEqual(view._posted.slice(n0 + 1), [{ type: 'renamed', id: fRow.id, to: fRow.id }]);
      assert.deepStrictEqual(renamed, []);
      // B4: a name with a slash is refused before VS Code is asked
      for (const bad of ['../x', 'a/b']) {
        await view._send({ type: 'rename', id: fRow.id, name: bad });
        assert.deepStrictEqual([view._posted.at(-1).type, view._posted.at(-1).message], ['renameError', "A name can't contain /."], bad);
      }
      assert.deepStrictEqual(renamed, []);
      // the rename: renamed first, then the tree is drawn again
      let n1 = seen();
      await view._send({ type: 'rename', id: fRow.id, name: 'g.txt' });
      assert.deepStrictEqual(renamed, [[f, g]]);
      assert.deepStrictEqual(view._posted.slice(n1), [{ type: 'renamed', id: fRow.id, to: rn.id + '/d:g.txt' }, { type: 'reset' }]);
      // an owner row, an unknown id, a row that is not a name: nothing
      const owner = view._posted.find((m) => m.type === 'rows' && m.parent == null).rows[0];
      const n2 = seen();
      for (const id of [owner.id, 'o:x:x/zzz', 7, null]) {
        await view._send({ type: 'renameCheck', id, name: 'q' });
        await view._send({ type: 'renameOpen', id });
        sidebar.openRename(id);
      }
      for (const id of [7, null]) await view._send({ type: 'rename', id, name: 'q' });
      await view._send({ type: 'rename', id: rn.id + '/d:h.txt', name: 7 });
      assert.strictEqual(seen(), n2);
      // B2: a row the host no longer knows is answered, in the design's words, not left at "Renaming…"
      for (const id of [owner.id, 'o:x:x/zzz']) {
        await view._send({ type: 'rename', id, name: 'q' });
        assert.deepStrictEqual(view._posted.at(-1), { type: 'renameError', id, name: 'q', message: 'It is not there any more.' });
      }
      assert.strictEqual(renamed.length, 1);
      // the menu's Rename… asks the page to open its box (the tree was drawn again: its rows are asked for again)
      await view._send({ type: 'expand', id: 'w:' + gh });
      await view._send({ type: 'expand', id: rn.id });
      sidebar.openRename(rn.id + '/d:h.txt');
      assert.deepStrictEqual(view._posted.at(-1), { type: 'renameOpen', id: rn.id + '/d:h.txt' });
      // B4: the same row twice is one item
      assert.strictEqual(sidebar.rowsFor([rn.id + '/d:h.txt', rn.id + '/d:h.txt']).items.length, 1);
      fs.rmSync(dir, { recursive: true, force: true });
    }
    // Sean, 2026-12-01: a workspace's rows come at once, its repos' changed counts after. Note 510: a count comes with
    // the checkout's colours, from the git run the sidebar asks for as the rows are listed; each answer goes to the
    // page apart from the rows, and a count that moved draws its folder again
    {
      const proj = path.join(gh, 'proj'), old = path.join(gh, 'old'), away = path.join(gh, 'away'), went = path.join(gh, 'went');
      for (const r of [proj, old, away, went]) fs.mkdirSync(path.join(r, '.git'), { recursive: true });
      fs.writeFileSync(path.join(proj, 'a.txt'), 'a');
      fx.tree.countOf = (dir) => { const m = g.last(dir); return m ? m.count : null; };
      await view._send({ type: 'expand', id: 'w:' + gh });
      assert.ok(g.calls.some((c) => c[0] === 'ask' && c[1] === proj && c[2] === 'listed'));
      const map3 = { count: 3, files: {}, under: {}, folders: { '': 'modified' }, submodules: {} };
      g.answer(proj, map3);
      assert.deepStrictEqual(view._posted.at(-1), { type: 'git', root: proj, map: map3 });
      await new Promise((r) => setTimeout(r, 400));
      assert.match(view._posted.filter((m) => m.type === 'rows' && m.parent === 'w:' + gh).at(-1).rows.find((r) => r.label === 'proj').description, /3 changed/);
      const n = view._posted.length; g.answer(proj, { ...map3 }); await new Promise((r) => setTimeout(r, 400));
      assert.deepStrictEqual(view._posted.slice(n).map((m) => m.type), ['git'], 'the same count: not drawn again');
      g.answer('/nowhere', map3);
      assert.ok(g.calls.some((c) => c[0] === 'forget' && c[1] === '/nowhere') && view._posted.at(-1).root !== '/nowhere', 'a late answer');
      // Review Focus 4: a listed checkout deleted or renamed while git ran on it, whether git failed (old) or answered
      // (away): the page is told to drop its colours (map null), and the answer is forgotten, no count drawn
      for (const r of [old, away]) fs.rmSync(r, { recursive: true, force: true });
      g.answer(old, null);
      assert.deepStrictEqual([view._posted.at(-1), g.calls.at(-1)], [{ type: 'git', root: old, map: null }, ['forget', old]]);
      g.answer(away, map3);
      assert.deepStrictEqual([view._posted.at(-1), g.calls.at(-1)], [{ type: 'git', root: away, map: null }, ['forget', away]]);
      assert.ok(!sidebar.listed.has(old) && !sidebar.listed.has(away), 'no longer listed');
      // an answer that comes while the tree is drawn again, before its rows are listed again, is kept and not sent: the
      // rows listed again send it, and show its count
      let c0 = g.calls.length;
      await view._send({ type: 'expand', id: 'w:' + gh });
      assert.ok(g.calls.slice(c0).some((c) => c[0] === 'ask' && c[1] === proj && c[2] === 'listed'));
      fx.tree.redraw();
      const map5 = { ...map3, count: 5 }, n5 = view._posted.length;
      c0 = g.calls.length;
      g.answer(proj, map5);
      assert.deepStrictEqual([view._posted.slice(n5), g.calls.slice(c0)], [[], []], 'nothing sent, nothing forgotten');
      await view._send({ type: 'expand', id: 'w:' + gh });
      assert.deepStrictEqual(view._posted.at(-1), { type: 'git', root: proj, map: map5 });
      assert.match(view._posted.at(-2).rows.find((r) => r.label === 'proj').description, /5 changed/);
      // a page drawn again (its view hidden and shown) holds no colours: a checkout's come again, after its rows
      await view._send({ type: 'ready' });
      await view._send({ type: 'expand', id: 'w:' + gh });
      assert.deepStrictEqual([view._posted.at(-2).type, view._posted.at(-2).parent, view._posted.at(-1)], ['rows', 'w:' + gh, { type: 'git', root: proj, map: map5 }]);
      // git.decorations.enabled off: git is not asked for colours; a workspace's repo line still has its count asked
      // as it is listed, and the rows inside it ask nothing more
      const gitSettings = vscode.workspace.getConfiguration('git');
      await gitSettings.update('decorations.enabled', false);
      c0 = g.calls.length;
      await view._send({ type: 'expand', id: 'w:' + gh });
      assert.ok(g.calls.slice(c0).some((c) => c[0] === 'ask' && c[1] === proj && c[2] === 'listed'), "its line's count");
      c0 = g.calls.length;
      await view._send({ type: 'expand', id: 'w:' + gh + '/d:proj' });
      assert.deepStrictEqual(g.calls.slice(c0), [], 'nothing more');
      // turned on again: each checkout listed is asked for its colours
      await gitSettings.update('decorations.enabled', true);
      assert.deepStrictEqual(g.calls.slice(c0).sort(), [['ask', proj, 'listed'], ['ask', went, 'listed']]);
      // after the part's own commands, each checkout holding a path they touched is asked again; one whose folder went
      // is forgotten (a failure for a folder still there is kept)
      g.answer(went, null);
      assert.ok(!g.calls.some((c) => c[0] === 'forget' && c[1] === went));
      fs.rmSync(went, { recursive: true, force: true });
      c0 = g.calls.length;
      sidebar.gitAfter([path.join(proj, 'a.txt')]);
      assert.deepStrictEqual(g.calls.slice(c0).sort(), [['ask', proj, 'own'], ['forget', went]]);
      sidebar.gitRefresh();
      assert.deepStrictEqual(g.calls.at(-1), ['refresh'], '⟳ ends every wait');
      // a checkout inside another (a worktree, a clone, a submodule): the outer one is asked with it, for what its line
      // takes from the outer's colours; with the colours off, only for its line's count
      const outer = path.join(gh, 'outer'), inner = path.join(outer, 'inner');
      for (const r of [outer, inner]) fs.mkdirSync(path.join(r, '.git'), { recursive: true });
      await view._send({ type: 'expand', id: 'w:' + gh });
      c0 = g.calls.length;
      await view._send({ type: 'expand', id: 'w:' + gh + '/d:outer' });
      assert.deepStrictEqual(g.calls.slice(c0), [['ask', inner, 'listed'], ['ask', outer, 'listed']]);
      await gitSettings.update('decorations.enabled', false);
      c0 = g.calls.length;
      await view._send({ type: 'expand', id: 'w:' + gh + '/d:outer' });
      assert.deepStrictEqual(g.calls.slice(c0), [['ask', inner, 'listed']]);
      await gitSettings.update('decorations.enabled', true);
      // a folder drawn again for a count that moved has the checkouts it shows now asked (one cloned meanwhile)
      const late = path.join(gh, 'late');
      fs.mkdirSync(path.join(late, '.git'), { recursive: true });
      c0 = g.calls.length;
      g.answer(outer, { ...map3 });
      await new Promise((r) => setTimeout(r, 400));
      assert.ok(g.calls.slice(c0).some((c) => c[0] === 'ask' && c[1] === late && c[2] === 'listed'));
      // a rename in a checkout has it asked again
      const aRow = view._posted.filter((m) => m.type === 'rows' && m.parent === 'w:' + gh + '/d:proj').at(-1).rows.find((r) => r.label === 'a.txt');
      c0 = g.calls.length;
      await view._send({ type: 'rename', id: aRow.id, name: 'b.txt' });
      assert.deepStrictEqual(g.calls.slice(c0), [['ask', proj, 'own']]);
      fx.tree.countOf = null;
      for (const r of [proj, outer, late]) fs.rmSync(r, { recursive: true, force: true });
    }
    // note 510: a checkout with a row open (its line, or a folder in it) is watched while the sidebar shows, and an
    // open folder whose files come or go is drawn again; the window's focus and the view shown ask git again; nothing
    // is asked or watched while the view is hidden
    {
      const proj = path.join(gh, 'proj'), wsProj = 'w:' + gh + '/d:proj';
      for (const d of ['.git', 'src', 'docs']) fs.mkdirSync(path.join(proj, d), { recursive: true });
      const g = fakeGit(), w = fakeWatch();
      // the window's focus when the sidebar is made, as VS Code has it: away here; none known counts as focused
      const was = vscode.window.state;
      delete vscode.window.state;
      const unknown = new GannetSidebar({ vscode, tree: fx.tree, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext'), git: fakeGit() });
      vscode.window.state = was;
      assert.strictEqual(unknown.windowFocused, true);
      unknown.dispose();
      vscode._setFocused(false);
      const logged = [];
      const sb = new GannetSidebar({ vscode, tree: fx.tree, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext'), git: g, watch: w.watch, log: (line) => logged.push(line) });
      vscode.window.registerWebviewViewProvider('gannet.watch', sb);
      let view = vscode._resolveView('gannet.watch');
      await view._send({ type: 'expand', id: 'w:' + gh }); await view._send({ type: 'expand', id: wsProj });
      await view._send({ type: 'open', ids: ['w:' + gh, wsProj] });
      assert.deepStrictEqual(w.sets.at(-1), [proj]);
      await view._send({ type: 'open', ids: ['w:' + gh] });
      assert.deepStrictEqual(w.sets.at(-1), [], "a workspace's own folder is no checkout");
      await view._send({ type: 'expand', id: wsProj + '/d:src' });
      await view._send({ type: 'open', ids: ['w:' + gh, wsProj, wsProj + '/d:src'] });
      fs.writeFileSync(path.join(proj, 'src', 'new.md'), 'x');
      await w.onChange(proj, { ask: true, dirs: [path.join(proj, 'src')] });
      assert.ok(g.calls.some((c) => c[0] === 'ask' && c[1] === proj && c[2] === 'watch'));
      assert.ok(view._posted.filter((m) => m.type === 'rows' && m.parent === wsProj + '/d:src').at(-1).rows.some((r) => r.label === 'new.md'));
      // a folder whose row is closed is not drawn again; a change git's answer can't show asks nothing
      const n = view._posted.length;
      let c0 = g.calls.length;
      await w.onChange(proj, { ask: false, dirs: [path.join(proj, 'docs')] });
      assert.deepStrictEqual([view._posted.slice(n), g.calls.slice(c0)], [[], []]);
      // a redraw that throws (a bug: the tree turns a folder it can't read into a row saying so) is logged with its
      // stack, and the rest goes on: the other open row is drawn
      const children = sb.store.children;
      const failed = (what, message) => `git colours: could not draw the rows of ${what} again: Error: ${message}\n    at `;
      sb.store.children = (id) => { if (id === wsProj) throw new Error('boom'); return children(id); };
      const nb = view._posted.length;
      await w.onChange(proj, { ask: true, dirs: [proj, path.join(proj, 'src')] });
      assert.ok(logged.length === 1 && logged[0].startsWith(failed(wsProj, 'boom')), logged.join('\n'));
      assert.deepStrictEqual(view._posted.slice(nb).filter((m) => m.type === 'rows').map((m) => m.parent), [wsProj + '/d:src']);
      // and the moved count's redraw (gitAnswered, 300 ms on)
      sb.store.children = (id) => { if (id === 'w:' + gh) throw new Error('bang'); return children(id); };
      g.answer(proj, { count: 1, files: {}, under: {}, folders: {}, submodules: {} });
      await new Promise((r) => setTimeout(r, 400));
      sb.store.children = children;
      assert.ok(logged.length === 2 && logged[1].startsWith(failed(gh, 'bang')), logged.join('\n'));
      // the folder whose files each kind of row lists: a folder's own, a workspace's, a copy's, a new folder's, a
      // repo's one copy; none for a file, a repo with no copy here, or any other row
      assert.deepStrictEqual([
        { kind: 'disk', path: '/a', dir: true }, { kind: 'disk', path: '/a/f', dir: false },
        { kind: 'wsRoot', path: '/w' }, { kind: 'checkout', checkout: { path: '/c' } }, { kind: 'newFolder', rec: { path: '/n' } },
        { kind: 'repo', repo: { fullName: 'seanahn/perch' } }, { kind: 'repo', repo: { fullName: 'acme/none' } },
        { kind: 'owner' },
      ].map((node) => sb.listingDir(node)), ['/a', null, '/w', '/c', '/n', fx.perch, null, null]);
      // open ids that are not strings: nothing
      let s0 = w.sets.length;
      for (const ids of ['x', [wsProj, 7], null]) await view._send({ type: 'open', ids });
      assert.strictEqual(w.sets.length, s0);
      // the tree drawn again: an open row not drawn yet keeps the checkout it was in watched
      fx.tree.redraw();
      s0 = w.sets.length;
      await view._send({ type: 'open', ids: ['w:' + gh, wsProj, wsProj + '/d:src'] });
      assert.deepStrictEqual(w.sets.slice(s0), [[proj]]);
      // listed again (a redraw empties what is listed): the window's focus coming back asks each checkout listed whose
      // line shows (the sidebar was made with the window away)
      await view._send({ type: 'expand', id: 'w:' + gh }); await view._send({ type: 'expand', id: wsProj });
      c0 = g.calls.length;
      vscode._setFocused(true);
      assert.deepStrictEqual(g.calls.slice(c0), [['ask', proj, 'focus']]);
      // focused still (VS Code tells of a change of `active` alone too): nothing; the focus lost: nothing; back: asked
      vscode._setFocused(true);
      assert.deepStrictEqual(g.calls.slice(c0), [['ask', proj, 'focus']], 'focused still: nothing');
      vscode._setFocused(false);
      assert.deepStrictEqual(g.calls.slice(c0), [['ask', proj, 'focus']], 'the focus lost: nothing');
      vscode._setFocused(true);
      assert.deepStrictEqual(g.calls.slice(c0), [['ask', proj, 'focus'], ['ask', proj, 'focus']], 'back: asked');
      const focusBack = () => { vscode._setFocused(false); vscode._setFocused(true); };
      // hidden: git asks nothing, nothing is watched, and the focus back asks nothing; the checkout the watch had is
      // asked, which, with git asking nothing, only marks it for the view shown again
      c0 = g.calls.length;
      view._setVisible(false);
      assert.deepStrictEqual([g.calls.slice(c0), w.sets.at(-1)], [[['active', false], ['ask', proj, 'watch']], []]);
      focusBack();
      assert.deepStrictEqual(g.calls.slice(c0), [['active', false], ['ask', proj, 'watch']], 'a focus while hidden: nothing');
      // shown again: it counts as the focus, and the open rows' checkout is watched again
      c0 = g.calls.length;
      view._setVisible(true);
      assert.deepStrictEqual([g.calls.slice(c0), w.sets.at(-1)], [[['active', true], ['ask', proj, 'focus']], [proj]]);
      // git's colours off: nothing watched, and the focus asks nothing; on again, watched again
      const gitSettings = vscode.workspace.getConfiguration('git');
      await gitSettings.update('decorations.enabled', false);
      assert.deepStrictEqual(w.sets.at(-1), []);
      c0 = g.calls.length;
      focusBack();
      assert.deepStrictEqual(g.calls.slice(c0), [], 'colours off: the focus asks nothing');
      await gitSettings.update('decorations.enabled', true);
      assert.deepStrictEqual(w.sets.at(-1), [proj]);
      // the view gone: git asks nothing and nothing is watched, and the checkout the watch had is marked; a view
      // resolved again, shown: as the focus, and watched again
      c0 = g.calls.length;
      view._dispose();
      assert.deepStrictEqual([g.calls.slice(c0), w.sets.at(-1)], [[['active', false], ['ask', proj, 'watch']], []]);
      c0 = g.calls.length;
      view = vscode._resolveView('gannet.watch');
      assert.deepStrictEqual([g.calls.slice(c0), w.sets.at(-1)], [[['active', true], ['ask', proj, 'focus']], [proj]]);
      // an open row's checkout learned as its row is drawn: a folder that has become a checkout of its own
      const docs = path.join(proj, 'docs');
      fs.mkdirSync(path.join(docs, '.git'));
      fx.tree.redraw();
      await view._send({ type: 'open', ids: ['w:' + gh, wsProj, wsProj + '/d:docs'] });
      assert.deepStrictEqual(w.sets.at(-1), [proj]);
      await view._send({ type: 'expand', id: 'w:' + gh }); await view._send({ type: 'expand', id: wsProj });
      assert.deepStrictEqual(w.sets.at(-1), [proj, docs]);
      // a workspace whose folder is a checkout lists that checkout's rows: its line open watches it, though the line
      // takes no colour, and a file that comes at its top shows
      const wsRepo = path.join(fx.home, 'wsrepo');
      fs.mkdirSync(path.join(wsRepo, '.git'), { recursive: true });
      await fx.workspaces.add(wsRepo);
      await view._send({ type: 'expand', id: 'w:' + wsRepo });
      await view._send({ type: 'open', ids: ['w:' + wsRepo] });
      assert.deepStrictEqual(w.sets.at(-1), [wsRepo]);
      fs.writeFileSync(path.join(wsRepo, 'top.md'), 'x');
      await w.onChange(wsRepo, { ask: true, dirs: [wsRepo] });
      assert.ok(view._posted.filter((m) => m.type === 'rows' && m.parent === 'w:' + wsRepo).at(-1).rows.some((r) => r.label === 'top.md'));
      // its folder gone and the tree drawn again: the page's ask for its rows is answered with the workspaces, its line
      // missing, so the page doesn't wait for rows that won't come before it reports the rows open
      fs.rmSync(wsRepo, { recursive: true, force: true });
      fx.tree.redraw();
      const nw = view._posted.length;
      await view._send({ type: 'expand', id: 'w:' + wsRepo });
      assert.deepStrictEqual(view._posted.slice(nw).map((m) => m.type), ['workspaces']);
      assert.strictEqual(view._posted.at(-1).items.find((x) => x.path === wsRepo).missing, true);
      await fx.workspaces.remove(wsRepo);
      // the sidebar disposed: its one watch with it, and the focus heard no more (proj's line listed again, and shown
      // under its open workspace, so one heard would ask)
      await view._send({ type: 'expand', id: 'w:' + gh });
      await view._send({ type: 'open', ids: ['w:' + gh] });
      sb.dispose();
      c0 = g.calls.length;
      focusBack();
      assert.deepStrictEqual([w.made, w.disposed, g.calls.slice(c0)], [1, true, []]);
      fs.rmSync(proj, { recursive: true, force: true });
    }
    // note 510: a change while the sidebar was hidden, or its colours off, went unseen. Shown again, the sidebar asks
    // at once the checkouts the watch had when it was hidden, or went, however recent their answers; a checkout whose
    // line alone shows waits out its 30 s. The colours turned back on ask the open rows' checkouts the same way. The
    // real asker, on a fake clock, so what runs git is seen
    {
      const { createGitAsker } = require('../src/gitAsk.js');
      const proj = path.join(gh, 'proj'), other = path.join(gh, 'other'), wsProj = 'w:' + gh + '/d:proj';
      for (const r of [proj, other]) fs.mkdirSync(path.join(r, '.git'), { recursive: true });
      // git's runs, by checkout, each answered when the test says at the clock's time: so none is paced, and none stuck
      let t = 0;
      const ran = [], waiting = [];
      const run = (cmd, args) => new Promise((resolve) => {
        ran.push(args[args.indexOf('-C') + 1]);
        waiting.push(resolve);
      });
      const git = createGitAsker({ run, now: () => t, timers: { setTimeout: () => ({}), clearTimeout: () => {} } });
      const answerAll = async () => {
        for (const resolve of waiting.splice(0)) resolve({ code: 0, stdout: '' });
        await new Promise((r) => setImmediate(r));
      };
      const w = fakeWatch();
      const sb = new GannetSidebar({ vscode, tree: fx.tree, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext'), git, watch: w.watch });
      vscode.window.registerWebviewViewProvider('gannet.unseen', sb);
      const view = vscode._resolveView('gannet.unseen');
      // proj's line open, so it is watched; other's closed; both answered at 0 s
      await view._send({ type: 'expand', id: 'w:' + gh }); await view._send({ type: 'expand', id: wsProj });
      await view._send({ type: 'open', ids: ['w:' + gh, wsProj] });
      assert.deepStrictEqual([[...ran].sort(), w.sets.at(-1)], [[other, proj].sort(), [proj]]);
      await answerAll();
      await new Promise((r) => setTimeout(r, 400));   // their counts drawn, 300 ms on: fresh, they run nothing
      // hidden at 5 s, shown at 20 s
      let r0 = ran.length;
      t = 5000; view._setVisible(false);
      t = 20000; view._setVisible(true);
      assert.ok(ran.slice(r0).includes(proj), 'the checkout watched when hidden runs at once, answered 20 s ago');
      assert.ok(!ran.slice(r0).includes(other), 'a checkout whose line alone shows waits out its 30 s');
      // the colours off at 21 s, on again at 22 s: the open rows' checkout runs at once; other still waits
      await answerAll();
      const gitSettings = vscode.workspace.getConfiguration('git');
      t = 21000; await gitSettings.update('decorations.enabled', false);
      r0 = ran.length;
      t = 22000; await gitSettings.update('decorations.enabled', true);
      assert.deepStrictEqual(ran.slice(r0), [proj], "colours on again: the open rows' checkout runs, other waits");
      // the view gone at 23 s, made again at 24 s: as hidden and shown
      await answerAll();
      r0 = ran.length;
      t = 23000; view._dispose();
      t = 24000; vscode._resolveView('gannet.unseen');
      assert.deepStrictEqual(ran.slice(r0), [proj], 'the view made again: the checkout watched when it went runs');
      await answerAll();
      sb.dispose(); git.dispose();
      for (const r of [proj, other]) fs.rmSync(r, { recursive: true, force: true });
    }
    // note 510: the focus asks only the checkouts of lines that show, those listed under a row the page reports open
    // or at a tree's top. One listed only under a row since closed isn't asked, but stays listed, so an answer for it
    // still goes to the page, for its rows when that row opens again; one forgotten (its folder gone) isn't asked
    {
      const outer = path.join(gh, 'outer'), inner = path.join(outer, 'inner'), wsOuter = 'w:' + gh + '/d:outer';
      for (const r of [outer, inner]) fs.mkdirSync(path.join(r, '.git'), { recursive: true });
      const g = fakeGit();
      const sb = new GannetSidebar({ vscode, tree: fx.tree, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext'), git: g });
      vscode.window.registerWebviewViewProvider('gannet.shows', sb);
      const v = vscode._resolveView('gannet.shows');
      const focusBack = () => { vscode._setFocused(false); vscode._setFocused(true); };
      await v._send({ type: 'expand', id: 'w:' + gh }); await v._send({ type: 'expand', id: wsOuter });
      await v._send({ type: 'open', ids: ['w:' + gh, wsOuter] });
      let c0 = g.calls.length;
      focusBack();
      assert.deepStrictEqual(g.calls.slice(c0).sort(), [['ask', inner, 'focus'], ['ask', outer, 'focus']].sort(),
        'both lines show');
      // outer's line closed: inner, listed under it, is not asked; outer, whose line shows, is
      await v._send({ type: 'open', ids: ['w:' + gh] });
      c0 = g.calls.length;
      focusBack();
      assert.deepStrictEqual(g.calls.slice(c0), [['ask', outer, 'focus']]);
      const map = { count: 1, files: {}, under: {}, folders: { '': 'untracked' }, submodules: {} };
      g.answer(inner, map);
      assert.deepStrictEqual(v._posted.at(-1), { type: 'git', root: inner, map }, 'still listed: its answer goes');
      // its folder gone, an answer forgets it: no longer listed, it isn't asked, though its line shows again
      fs.rmSync(inner, { recursive: true, force: true });
      g.answer(inner, null);
      await v._send({ type: 'open', ids: ['w:' + gh, wsOuter] });
      c0 = g.calls.length;
      focusBack();
      assert.deepStrictEqual(g.calls.slice(c0), [['ask', outer, 'focus']], 'a checkout forgotten is not asked');
      sb.dispose();
      fs.rmSync(outer, { recursive: true, force: true });
    }
    {
      const ownerA = { kind: 'owner', owner: 'contoso', account: { login: 'contoso-sean' }, own: false };
      const ownerB = { kind: 'owner', owner: 'seanahn', account: { login: 'seanahn' }, own: true };
      const nfNode = { kind: 'newFolder', owner: 'contoso', account: ownerA.account, rec: { path: '/w/x', owner: 'contoso', account: 'contoso-sean' }, pending: null };
      const repoNode = { kind: 'repo', account: ownerA.account, repo: { fullName: 'contoso/hub', name: 'hub' } };
      const hiddenG = { kind: 'hidden' }, hOwner = { kind: 'hiddenOwner', owner: 'bpmn2' }, hAccount = { kind: 'hiddenAccount', login: 'old' };
      const small = {
        onDidChangeTreeData: () => {},
        getTreeItem: (n) => ({ label: n.owner || n.login || (n.rec && 'x') || (n.repo && n.repo.name) || 'Hidden', collapsibleState: n.kind === 'owner' || n.kind === 'hidden' ? 1 : 0,
          contextValue: { owner: 'owner', newFolder: 'newfolder', hidden: 'group-hidden', hiddenOwner: 'hidden-owner', hiddenAccount: 'hidden-account' }[n.kind] || 'repo-remote' }),
        getChildren: async (n) => (!n ? [ownerA, ownerB, hiddenG] : n === ownerA ? [nfNode, repoNode] : n === hiddenG ? [hOwner, hAccount] : []),
        owners: async () => [ownerA, ownerB],
      };
      const sb = new GannetSidebar({ vscode, tree: small, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext'), checkName: (dir, name) => (name === '..' ? { ok: false, message: 'no' } : name === 'old' ? { ok: true, adopt: true } : { ok: true, adopt: false }) });
      vscode.window.registerWebviewViewProvider('gannet.dnd', sb);
      const v = vscode._resolveView('gannet.dnd');
      await v._send({ type: 'ready' });
      const [rA, rB, rH] = v._posted.at(-1).rows;
      await v._send({ type: 'expand', id: rH.id });
      const [rHo, rHa] = v._posted.at(-1).rows;
      await v._send({ type: 'act', act: 'show', id: rHo.id });
      assert.deepStrictEqual([rec.executed.at(-1).id, rec.executed.at(-1).args[0]], ['gannet.showOwner', hOwner]);
      await v._send({ type: 'act', act: 'show', id: rHa.id });
      assert.deepStrictEqual([rec.executed.at(-1).id, rec.executed.at(-1).args[0]], ['gannet.showAccount', hAccount]);
      const ranShow = rec.executed.length;
      await v._send({ type: 'act', act: 'show', id: rA.id });
      assert.strictEqual(rec.executed.length, ranShow, 'show only on a hidden row');
      await v._send({ type: 'expand', id: rA.id });
      const [rNf, rRepo] = v._posted.at(-1).rows;
      await v._send({ type: 'listOwners' });
      assert.deepStrictEqual(v._posted.at(-1), { type: 'ownerChoices', items: [{ owner: 'contoso', account: 'contoso-sean', description: 'via contoso-sean' }, { owner: 'seanahn', account: 'seanahn', description: null }] }, 'the owner rows the tree shows');
      for (const [name, message, error] of [['..', 'no', true], ['old', 'old exists: it will be put under an owner', false], ['fresh', null, false]]) {
        await v._send({ type: 'checkName', path: '/w', name });
        assert.deepStrictEqual(v._posted.at(-1), { type: 'nameCheck', path: '/w', name, message, error });
      }
      await v._send({ type: 'act', act: 'hideOwner', id: rA.id });
      assert.deepStrictEqual([rec.executed.at(-1).id, rec.executed.at(-1).args[0]], ['gannet.hideOwner', ownerA], 'the pin on an owner row');
      const ranEye = rec.executed.length;
      await v._send({ type: 'act', act: 'hideOwner', id: rNf.id });
      await v._send({ type: 'act', act: 'hideOwner', id: 'nope' });
      assert.strictEqual(rec.executed.length, ranEye, 'only an owner row hides');
      await v._send({ type: 'move', id: rNf.id, to: rB.id });
      assert.strictEqual(rec.executed.at(-1).id, 'gannet.moveNewFolder');
      assert.strictEqual(rec.executed.at(-1).args[0], nfNode);
      assert.strictEqual(rec.executed.at(-1).args[1], ownerB);
      const ran2 = rec.executed.length;
      await v._send({ type: 'move', id: rRepo.id, to: rB.id });
      await v._send({ type: 'move', id: rNf.id, to: rRepo.id });
      await v._send({ type: 'move', id: 'nope', to: rB.id });
      await v._send({ type: 'move', id: rNf.id, to: 'nope' });
      assert.strictEqual(rec.executed.length, ran2, 'Review Focus 2: nothing else moves');
    }
    // 0.5.7: Recent ⇄ All repos, by drop or by button; only a repo of that owner, from the other place
    {
      const acct = { login: 'contoso-sean' };
      const owner = { kind: 'owner', owner: 'contoso', account: acct, own: false };
      const other = { kind: 'owner', owner: 'zz', account: acct, own: false };
      const all = { kind: 'group', which: 'all', owner: 'contoso', account: acct };
      const hub = { kind: 'repo', place: 'recent', account: acct, repo: { fullName: 'contoso/hub', name: 'hub', owner: 'contoso' } };
      const zeta = { kind: 'repo', place: 'all', account: acct, repo: { fullName: 'CONTOSO/zeta', name: 'zeta', owner: 'CONTOSO' } };
      // a repo's copies, each with its own pin (2026-12-05)
      const hubCopy = { kind: 'checkout', place: 'recent', account: acct, repo: hub.repo, checkout: { path: '/w/hub' } };
      const zetaCopy = { kind: 'checkout', place: 'all', account: acct, repo: zeta.repo, checkout: { path: '/w/zeta' } };
      const small = {
        onDidChangeTreeData: () => {},
        getTreeItem: (n) => ({ label: n.owner || (n.checkout && n.checkout.path) || (n.repo && n.repo.name) || 'All repos', collapsibleState: n.kind === 'repo' ? 0 : 1,
          contextValue: { owner: 'owner', group: 'group-all', checkout: 'checkout-local' }[n.kind] || 'repo-remote' }),
        getChildren: async (n) => (!n ? [owner, other] : n === owner ? [hub, all] : n === all ? [zeta] : n === hub ? [hubCopy] : n === zeta ? [zetaCopy] : []),
      };
      const sb = new GannetSidebar({ vscode, tree: small, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext') });
      vscode.window.registerWebviewViewProvider('gannet.recentdnd', sb);
      const v = vscode._resolveView('gannet.recentdnd');
      await v._send({ type: 'ready' });
      const [rOwner, rOther] = v._posted.at(-1).rows;
      await v._send({ type: 'expand', id: rOwner.id });
      const [rHub, rAll] = v._posted.at(-1).rows;
      await v._send({ type: 'expand', id: rAll.id });
      const [rZeta] = v._posted.at(-1).rows;
      const last = () => [rec.executed.at(-1).id, rec.executed.at(-1).args[0]];
      await v._send({ type: 'move', id: rZeta.id, to: rOwner.id });
      assert.deepStrictEqual(last(), ['gannet.addToRecent', zeta]);
      await v._send({ type: 'move', id: rHub.id, to: rAll.id });
      assert.deepStrictEqual(last(), ['gannet.removeFromRecent', hub]);
      await v._send({ type: 'act', act: 'addRecent', id: rZeta.id });
      assert.deepStrictEqual(last(), ['gannet.addToRecent', zeta]);
      await v._send({ type: 'act', act: 'removeRecent', id: rHub.id });
      assert.deepStrictEqual(last(), ['gannet.removeFromRecent', hub]);
      const ran = rec.executed.length;
      await v._send({ type: 'move', id: rZeta.id, to: rOther.id });
      await v._send({ type: 'move', id: rHub.id, to: rOwner.id });
      await v._send({ type: 'move', id: rZeta.id, to: rAll.id });
      await v._send({ type: 'act', act: 'addRecent', id: rHub.id });
      await v._send({ type: 'act', act: 'removeRecent', id: rZeta.id });
      assert.strictEqual(rec.executed.length, ran, 'nothing else');
      // a copy's pin: the copy's row goes with it
      await v._send({ type: 'expand', id: rHub.id });
      const [rHubCopy] = v._posted.at(-1).rows;
      await v._send({ type: 'expand', id: rZeta.id });
      const [rZetaCopy] = v._posted.at(-1).rows;
      await v._send({ type: 'act', act: 'removeRecent', id: rHubCopy.id });
      assert.deepStrictEqual(last(), ['gannet.removeFromRecent', hubCopy]);
      await v._send({ type: 'act', act: 'addRecent', id: rZetaCopy.id });
      assert.deepStrictEqual(last(), ['gannet.addToRecent', zetaCopy]);
      const ran2 = rec.executed.length;
      await v._send({ type: 'act', act: 'addRecent', id: rHubCopy.id });
      await v._send({ type: 'act', act: 'removeRecent', id: rZetaCopy.id });
      await v._send({ type: 'move', id: rHubCopy.id, to: rAll.id });
      assert.strictEqual(rec.executed.length, ran2, 'not from the other place, and not by a drag');
    }
    // the shield on the GitHub side (note 710): a copy's row opens its repo's tab on Permissions; a repo row has none
    {
      const acct = { login: 'lee' };
      const owner = { kind: 'owner', owner: 'acme', account: acct, own: false };
      const mk = (name) => ({ fullName: 'acme/' + name, name, owner: 'acme' });
      const one = { kind: 'repo', place: 'recent', account: acct, repo: mk('one'), copies: [{ path: '/git/one' }] };
      const many = { kind: 'repo', place: 'recent', account: acct, repo: mk('many') };
      const none = { kind: 'repo', place: 'recent', account: acct, repo: mk('none') };
      const copy = { kind: 'checkout', place: 'recent', account: acct, repo: many.repo, checkout: { path: '/git/many-a' } };
      const copies = { one: [{ path: '/git/one' }], many: [{ path: '/git/many-a' }, { path: '/git/many-b' }], none: [] };
      const small = {
        onDidChangeTreeData: () => {},
        checkouts: (r) => copies[r.name], copiesOf: (n) => copies[n.repo.name],
        getTreeItem: (n) => ({ label: n.owner || (n.checkout && n.checkout.path) || n.repo.name, collapsibleState: n.kind === 'owner' || n === many ? 1 : 0,
          contextValue: { owner: 'owner', checkout: 'checkout-local' }[n.kind] || (n === one ? 'repo-local' : n === many ? 'repo-multi' : 'repo-remote') }),
        getChildren: async (n) => (!n ? [owner] : n === owner ? [one, many, none] : n === many ? [copy] : []),
      };
      const sb = new GannetSidebar({ vscode, tree: small, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext') });
      vscode.window.registerWebviewViewProvider('gannet.shields', sb);
      const v = vscode._resolveView('gannet.shields');
      await v._send({ type: 'ready' });
      await v._send({ type: 'expand', id: v._posted.at(-1).rows[0].id });
      const [rOne, rMany, rNone] = v._posted.at(-1).rows;
      await v._send({ type: 'expand', id: rMany.id });
      const [rCopy] = v._posted.at(-1).rows;
      const n0 = rec.executed.length;
      await v._send({ type: 'act', act: 'permissions', id: rCopy.id });
      assert.deepStrictEqual(rec.executed.at(-1), { id: 'gannet.openRepoPanel', args: [{ repo: 'acme/many', account: 'lee', copy: '/git/many-a', view: 'permissions' }] });
      const n1 = rec.executed.length;
      for (const r of [rOne, rMany, rNone]) await v._send({ type: 'act', act: 'permissions', id: r.id });
      assert.strictEqual(rec.executed.length, n1, 'a repo row has no shield');
      assert.strictEqual(n1, n0 + 1);
      await v._send({ type: 'act', act: 'panel', id: rOne.id });
      assert.deepStrictEqual(rec.executed.at(-1), { id: 'gannet.openRepoPanel', args: [{ repo: 'acme/one', account: 'lee', copy: '/git/one' }] });
      await v._send({ type: 'act', act: 'panel', id: rMany.id });
      assert.deepStrictEqual(rec.executed.at(-1), { id: 'gannet.openRepoPanel', args: [{ repo: 'acme/many', account: 'lee' }] });
    }
    // the repo's tab: a repo line's button opens it with the line's repo and account; the PRs part's switch says
    // whether the page draws the button, on ready and whenever it changes
    {
      const lee = { login: 'lee' };
      const acme = { kind: 'owner', owner: 'acme', account: lee, own: false };
      const widgets = { kind: 'repo', place: 'recent', account: lee, repo: { fullName: 'acme/widgets', name: 'widgets', owner: 'acme' } };
      const small = {
        onDidChangeTreeData: () => {},
        getTreeItem: (n) => ({ label: n.owner || n.repo.name, collapsibleState: n.kind === 'owner' ? 1 : 0, contextValue: n.kind === 'owner' ? 'owner' : 'repo-remote' }),
        getChildren: async (n) => (!n ? [acme] : n === acme ? [widgets] : []),
      };
      const sb = new GannetSidebar({ vscode, tree: small, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext') });
      vscode.window.registerWebviewViewProvider('gannet.panel', sb);
      const v = vscode._resolveView('gannet.panel');
      await v._send({ type: 'ready' });
      assert.deepStrictEqual(v._posted[0], { type: 'features', prs: true, agents: true, connections: false, git: { colors: true, badges: true } }, 'the PRs part on, its default');
      const [rAcme] = v._posted.at(-1).rows;
      await v._send({ type: 'expand', id: rAcme.id });
      const [rWidgets] = v._posted.at(-1).rows;
      await v._send({ type: 'act', act: 'panel', id: rWidgets.id });
      assert.deepStrictEqual(rec.executed.at(-1), { id: 'gannet.openRepoPanel', args: [{ repo: 'acme/widgets', account: 'lee' }] });
      const ran = rec.executed.length;
      await v._send({ type: 'act', act: 'panel', id: rAcme.id });
      await v._send({ type: 'act', act: 'panel', id: 'nope' });
      assert.strictEqual(rec.executed.length, ran, 'only a repo line opens a repo tab');
      const aw = vscode.workspace.getConfiguration('agenticWorks');
      await aw.update('pullRequests.enabled', false);
      assert.deepStrictEqual(v._posted.at(-1), { type: 'features', prs: false, agents: true, connections: false, git: { colors: true, badges: true } }, 'the switch changed: posted again');
      const n = v._posted.length;
      await v._send({ type: 'ready' });
      assert.deepStrictEqual(v._posted[n], { type: 'features', prs: false, agents: true, connections: false, git: { colors: true, badges: true } }, 'ready, with the PRs part off');
      await aw.update('pullRequests.enabled', true);
      assert.deepStrictEqual(v._posted.at(-1), { type: 'features', prs: true, agents: true, connections: false, git: { colors: true, badges: true } });
      // the Agents part's switch says what a workspace's tab holds, so whether home's line has the gear
      await aw.update('agents.enabled', false);
      assert.deepStrictEqual(v._posted.at(-1), { type: 'features', prs: true, agents: false, connections: false, git: { colors: true, badges: true } }, 'the Agents switch changed: posted again');
      await aw.update('agents.enabled', true);
      assert.deepStrictEqual(v._posted.at(-1), { type: 'features', prs: true, agents: true, connections: false, git: { colors: true, badges: true } });
      // VS Code's own switches for the git colours (note 510), each on unless false: git's off, the page draws none;
      // the names' colours off, the letters and dots stay; the letters and dots off, the colours stay
      const gitSettings = vscode.workspace.getConfiguration('git'), explorer = vscode.workspace.getConfiguration('explorer');
      await gitSettings.update('decorations.enabled', false);
      assert.deepStrictEqual(v._posted.at(-1), { type: 'features', prs: true, agents: true, connections: false, git: null });
      await gitSettings.update('decorations.enabled', true);
      await explorer.update('decorations.colors', false);
      assert.deepStrictEqual(v._posted.at(-1), { type: 'features', prs: true, agents: true, connections: false, git: { colors: false, badges: true } });
      await explorer.update('decorations.colors', true);
      await explorer.update('decorations.badges', false);
      assert.deepStrictEqual(v._posted.at(-1).git, { colors: true, badges: false });
      await explorer.update('decorations.badges', true);
      assert.deepStrictEqual(v._posted.at(-1).git, { colors: true, badges: true });
      await v._send({ type: 'ws', act: 'settings', path: gh });
      assert.deepStrictEqual(rec.executed.at(-1), { id: 'gannet.openPermissions', args: [{ path: gh }] });
      const m = v._posted.length;
      await vscode.workspace.getConfiguration('editor').update('fontSize', 13);
      assert.strictEqual(v._posted.length, m, 'another setting: nothing');
      sb.dispose();
      await aw.update('pullRequests.enabled', false);
      assert.strictEqual(v._posted.length, m, 'disposed with the sidebar');
      await aw.update('pullRequests.enabled', true);
      await aw.update('agents.enabled', false);
      assert.strictEqual(v._posted.length, m, 'disposed with the sidebar');
    }
    // the GitHub section's link to the Connections page (note 110): shown only while an account is in error or there is
    // none, and only when the root lists agenticWorks.connections (asked once, again after the extensions change)
    {
      const P = require('../media/page.js');
      assert.ok(P.connectionsHtml({ connections: true }).includes('All connections…'));
      assert.strictEqual(P.connectionsHtml({ connections: false }), '');
      assert.strictEqual(P.connectionsHtml({}), '');
      assert.ok(require('../src/page.js').pageHtml({ cspSource: 'x', scriptUri: 'x', nonce: 'n' }).includes('id="conn"'), 'the link has its place in the GitHub section');
      let isLost = false;
      const small = { onDidChangeTreeData: () => {}, getTreeItem: () => ({ label: 'x', collapsibleState: 0 }), getChildren: async () => [] };
      const sb = new GannetSidebar({ vscode, tree: small, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext'), lost: () => isLost });
      vscode.window.registerWebviewViewProvider('gannet.conn', sb);
      const v = vscode._resolveView('gannet.conn');
      const ran = [];
      const link = () => v._posted.filter((m) => m.type === 'features').at(-1).connections;
      await v._send({ type: 'ready' });
      assert.strictEqual(link(), false, 'the connection is fine');
      isLost = true;
      await sb.update();
      assert.strictEqual(link(), false, 'lost, but the root has no Connections page');
      vscode.commands.registerCommand('agenticWorks.connections', (o) => { ran.push(o); });
      await sb.update();
      assert.strictEqual(link(), false, 'the command list is kept until the extensions change');
      vscode._extensionsChanged.fire();
      await new Promise((r) => setImmediate(r));
      assert.strictEqual(link(), true, 'lost, and the root lists it');
      const n = v._posted.length;
      await sb.update();
      assert.strictEqual(v._posted.length, n, 'nothing changed: nothing posted');
      await v._send({ type: 'connections' });
      assert.deepStrictEqual(ran, [{ row: 'github' }], 'the page opens the GitHub row');
      // GitHub's line adds an account, by the command the palette has too
      const before = vscode._rec.executed.length;
      await v._send({ type: 'addAccount' });
      assert.deepStrictEqual(vscode._rec.executed.slice(before), [{ id: 'gannet.addAccount', args: [] }]);
      isLost = false;
      await sb.update();
      assert.strictEqual(link(), false, 'connected again: the link goes');
      sb.dispose();
      vscode._rec.commands.delete('agenticWorks.connections');
    }
    // the ↓ that pulls (note 510, "The arrow that pulls"): how far behind GitHub each copy is, asked as its rows are
    // listed, as the account they are under, and told to the page apart from the rows. A click names a row, no folder
    {
      const onBranch = (branch) => { fs.mkdirSync(path.join(fx.perch, '.git'), { recursive: true }); fs.writeFileSync(path.join(fx.perch, '.git', 'HEAD'), `ref: refs/heads/${branch}\n`); };
      onBranch('develop');
      const b = fakeBehind(), g = fakeGit(), logged = [];
      const make = (o = {}) => new GannetSidebar({ vscode, tree: fx.tree, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext'), git: g, behind: b, log: (line) => logged.push(line), ...o });
      const sb = make();
      vscode.window.registerWebviewViewProvider('gannet.behind', sb);
      const v = vscode._resolveView('gannet.behind');
      const did = async (what) => { b.calls.length = 0; const n = v._posted.length; await what(); await new Promise((r) => setImmediate(r)); return { calls: b.calls.slice(), posted: v._posted.slice(n) }; };
      const told = (posted) => posted.map((m) => [m.type, m.type === 'rows' ? m.parent : m.root]);
      const three = { branch: 'develop', text: '3 commits behind', pulling: false, why: null, at: null };
      await v._send({ type: 'ready' });
      const owner = v._posted.at(-1).rows.find((r) => r.label === 'seanahn').id;
      const list = () => v._send({ type: 'expand', id: owner });
      const back = () => { vscode._setFocused(false); vscode._setFocused(true); };
      let d = await did(list);
      const rows = d.posted[0].rows, perch = rows.find((r) => r.label === 'perch'), remote = rows.find((r) => r.label === 'rookery');
      assert.deepStrictEqual([perch.branch, d.calls, told(d.posted)], ['develop', [['look', fx.perch, 'seanahn']], [['rows', owner]]], 'the one repo with a copy here');
      // what the store then learns goes to the page, and a null takes it away again
      d = await did(() => { b.say(fx.perch, null); b.say(fx.perch, three); });
      assert.deepStrictEqual(d.posted, [{ type: 'behind', root: fx.perch, behind: null }, { type: 'behind', root: fx.perch, behind: three }]);
      // listed again, the page has it still; a page drawn again hasn't, and gets it before the rows, so that they are
      // drawn with it
      assert.deepStrictEqual(told((await did(list)).posted), [['rows', owner]]);
      fx.tree.redraw();
      await v._send({ type: 'ready' });
      d = await did(list);
      assert.deepStrictEqual([told(d.posted), d.posted[0].behind, d.calls], [[['behind', fx.perch], ['rows', owner]], three, [['look', fx.perch, 'seanahn']]]);
      // the copy's line among the folders has no ↓, so nothing is asked for it
      d = await did(() => v._send({ type: 'expand', id: 'w:' + gh }));
      assert.deepStrictEqual([d.calls, told(d.posted)], [[], [['rows', 'w:' + gh]]]);
      const line = d.posted[0].rows.find((r) => r.label === 'perch');
      // a click: the row's own copy, whatever else the page sends; the × of its box; nothing on any other row
      const act = (what, id, more = {}) => did(() => v._send({ type: 'act', act: what, id, ...more }));
      assert.deepStrictEqual((await act('pullBranch', perch.id, { path: '/etc', login: 'x' })).calls, [['pull', fx.perch, { login: 'seanahn', at: perch.id }]]);
      assert.deepStrictEqual((await act('closePull', perch.id)).calls, [['close', fx.perch]]);
      await v._send({ type: 'expand', id: perch.id });
      const src = v._posted.at(-1).rows.find((r) => r.label === 'src');
      assert.ok(line.git && src.git, 'both are in a checkout');
      for (const id of [owner, remote.id, line.id, src.id, 'o:x:x/zzz', 7]) {
        for (const what of ['pullBranch', 'closePull']) assert.deepStrictEqual((await act(what, id)).calls, [], `${what} ${id}`);
      }
      // pulled, from here or from the repo's tab: git's colours and counts are asked for again
      g.answer(fx.perch, { count: 0, files: {}, under: {}, folders: {}, submodules: {} });
      g.calls.length = 0;
      b.pulled(fx.perch);
      assert.deepStrictEqual(g.calls, [['ask', fx.perch, 'own']]);
      // each answer of git's has the copy counted again; one that finds it on another branch has its row drawn again
      const answer = () => g.answer(fx.perch, { count: 0, files: {}, under: {}, folders: {}, submodules: {} });
      d = await did(answer);
      assert.deepStrictEqual([d.calls, told(d.posted)], [[['recount', fx.perch]], [['git', fx.perch]]]);
      onBranch('other');
      d = await did(answer);
      assert.deepStrictEqual(told(d.posted), [['git', fx.perch], ['rows', owner]]);
      assert.strictEqual(d.posted[1].rows.find((r) => r.id === perch.id).branch, 'other');
      assert.deepStrictEqual(told((await did(answer)).posted), [['git', fx.perch]], 'once');
      // the window's focus back looks at the copies whose rows show, and at their labels, git's colours off or on; none
      // under a closed row, and none while the view is hidden; shown again, it is as the focus
      await v._send({ type: 'open', ids: [owner] });
      const looked = [['look', fx.perch, 'seanahn']];
      assert.deepStrictEqual((await did(back)).calls, looked);
      fx.tree.redraw();
      assert.deepStrictEqual((await did(back)).calls, [], 'the tree is being drawn again: its rows are not listed yet');
      await v._send({ type: 'ready' });
      await did(list);
      const gitSettings = vscode.workspace.getConfiguration('git');
      await gitSettings.update('decorations.enabled', false);
      onBranch('develop');
      d = await did(back);
      assert.deepStrictEqual([d.calls[0], told(d.posted)], [looked[0], [['rows', owner]]]);
      await gitSettings.update('decorations.enabled', true);
      await v._send({ type: 'open', ids: [] });
      assert.deepStrictEqual((await did(back)).calls, []);
      await v._send({ type: 'open', ids: [owner] });
      v._setVisible(false);
      assert.deepStrictEqual((await did(back)).calls, []);
      assert.deepStrictEqual((await did(() => v._setVisible(true))).calls, looked);
      // two repos with a copy under one row: both are looked at, and the second one's label is read again too
      const rook = path.join(fx.home, 'github', 'rookery'), rookOn = (branch) => fs.writeFileSync(path.join(rook, '.git', 'HEAD'), `ref: refs/heads/${branch}\n`);
      fs.mkdirSync(path.join(rook, '.git'), { recursive: true });
      rookOn('main');
      await fx.local.remember('seanahn/rookery', { path: rook });
      await did(list);
      assert.deepStrictEqual((await did(back)).calls, [...looked, ['look', rook, 'seanahn']]);
      rookOn('later');
      d = await did(back);
      assert.deepStrictEqual([told(d.posted), d.posted[0].rows.find((r) => r.label === 'rookery').branch], [[['rows', owner]], 'later']);
      fs.rmSync(rook, { recursive: true, force: true });
      await did(list);
      // ⟳: GitHub is asked at once about each copy listed after it
      assert.deepStrictEqual((await did(() => sb.gitRefresh())).calls, [['refresh']]);
      // several copies: the repo's row has no branch and no ↓, each copy's own row has
      const second = path.join(fx.home, 'github', 'perch-two');
      fs.mkdirSync(second);
      await fx.local.remember('seanahn/perch', { path: second });
      d = await did(list);
      assert.deepStrictEqual([d.posted[0].rows.find((r) => r.id === perch.id).contextValue, d.calls], ['repo-multi', []]);
      assert.deepStrictEqual((await act('pullBranch', perch.id)).calls, []);
      d = await did(() => v._send({ type: 'expand', id: perch.id }));
      assert.deepStrictEqual(d.calls, [['look', fx.perch, 'seanahn'], ['look', second, 'seanahn']]);
      const twoRow = d.posted[0].rows.find((r) => r.git.root === second);
      assert.deepStrictEqual((await act('pullBranch', twoRow.id)).calls, [['pull', second, { login: 'seanahn', at: twoRow.id }]]);
      // a row that can't be drawn again, a bug, is logged
      fs.rmSync(second, { recursive: true, force: true });
      await did(list);
      const { children } = sb.store;
      sb.store.children = () => { throw new Error('boom'); };
      onBranch('other');
      await did(answer);
      assert.ok(logged.length === 1 && logged[0].includes('Error: boom\n    at '), logged.join('\n'));
      sb.store.children = children;
      sb.dispose();
      assert.deepStrictEqual([(await did(back)).calls, (await did(() => b.say(fx.perch, three))).posted], [[], []], 'disposed: nothing heard');
      // each minute while it shows, and with no asker for git at all; hidden or disposed, no more
      const every = make({ git: null, lookMs: 20 });
      vscode.window.registerWebviewViewProvider('gannet.behindTick', every);
      const w = vscode._resolveView('gannet.behindTick');
      await w._send({ type: 'ready' }); await w._send({ type: 'expand', id: owner }); await w._send({ type: 'open', ids: [owner] });
      const wait = () => new Promise((r) => setTimeout(r, 90));
      d = await did(async () => { for (let i = 0; i < 100 && b.calls.length < 2; i++) await wait(); });
      assert.deepStrictEqual(d.calls.slice(0, 2), [looked[0], looked[0]]);
      w._setVisible(false);
      assert.deepStrictEqual((await did(wait)).calls, []);
      w._setVisible(true);
      every.dispose();
      assert.deepStrictEqual((await did(wait)).calls, []);
      fs.rmSync(path.join(fx.perch, '.git'), { recursive: true, force: true });
      fx.tree.redraw();
    }
    // a repo row's branch drop-down: the host lists, fetches and switches in the row's one checkout, which it finds
    // itself from the row; the page names only the row and a branch the host lists again
    {
      const { execFileSync } = require('child_process');
      const { runProcess } = require('../src/accounts.js');
      const { fetchOrigin } = require('../src/branches.js');
      const genv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
      const git = (cwd, ...a) => execFileSync('git', a, { cwd, env: genv, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
      const up = path.join(fx.home, 'up-acme');
      fs.mkdirSync(up);
      git(up, 'init', '-q', '-b', 'main');
      git(up, 'commit', '-q', '--allow-empty', '-m', 'one');
      git(up, 'branch', 'release');
      git(fx.perch, 'init', '-q', '-b', 'main');
      git(fx.perch, 'remote', 'add', 'origin', up);
      git(fx.perch, 'fetch', '-q', 'origin');
      git(fx.perch, 'reset', '-q', '--hard', 'origin/main');
      git(fx.perch, 'branch', 'topic');
      const runs = [];
      const run = (cmd, args, opts = {}) => { runs.push(args.slice(2).join(' ')); return runProcess(cmd, args, { ...opts, env: { ...genv, ...(opts.env || {}) } }); };
      const g2 = fakeGit(), b2 = fakeBehind();
      b2.fetch = async (...a) => { b2.calls.push(['fetch', ...a]); return fetchOrigin(run, a[0]); };
      const sb = new GannetSidebar({ vscode, tree: fx.tree, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext'), run, git: g2, behind: b2 });
      vscode.window.registerWebviewViewProvider('gannet.branches', sb);
      const v = vscode._resolveView('gannet.branches');
      await v._send({ type: 'ready' });
      const ownerRow = v._posted.find((m) => m.type === 'rows' && m.parent === null).rows.find((r) => r.contextValue === 'account-vscode');
      await v._send({ type: 'expand', id: ownerRow.id });
      const row = v._posted.at(-1).rows.find((r) => /^repo-local/.test(r.contextValue));
      assert.strictEqual(row.branch, 'main', 'the row carries its branch');
      assert.ok(!/github/.test(row.description || ''), 'no path in the description');
      const last = (type) => v._posted.filter((m) => m.type === type).at(-1);

      await v._send({ type: 'branches', id: row.id, query: '' });
      assert.deepStrictEqual(last('branchList'), { type: 'branchList', id: row.id, query: '', current: 'main', local: [{ name: 'main', current: true }, { name: 'topic', current: false }], remote: [], more: 0, create: null });
      await v._send({ type: 'branches', id: row.id, query: 'rel' });
      assert.deepStrictEqual([last('branchList').remote, last('branchList').create], [['release'], 'rel']);

      // a switch: the rows that show the repo are drawn again with the new branch, and git is asked about the copy
      // again (note 510), as is how far behind GitHub that branch is
      g2.answer(fx.perch, { count: 0, files: {}, under: {}, folders: {}, submodules: {} });
      const before = v._posted.length, asked = g2.calls.length;
      b2.calls.length = 0;
      await v._send({ type: 'branchSwitch', id: row.id, kind: 'local', name: 'topic' });
      assert.deepStrictEqual(b2.calls.filter(([what]) => what === 'recount'), [['recount', fx.perch]]);
      assert.strictEqual(git(fx.perch, 'symbolic-ref', '--short', 'HEAD'), 'topic');
      assert.deepStrictEqual(last('branchDone'), { type: 'branchDone', id: row.id });
      const redrawn = v._posted.slice(before).filter((m) => m.type === 'rows' && m.parent === ownerRow.id).at(-1);
      assert.strictEqual(redrawn.rows.find((r) => r.id === row.id).branch, 'topic');
      assert.ok(g2.calls.slice(asked).some((c) => c[0] === 'ask' && c[1] === fx.perch && c[2] === 'own'), JSON.stringify(g2.calls));
      // remote-only, then a new one
      await v._send({ type: 'branchSwitch', id: row.id, kind: 'remote', name: 'release' });
      assert.strictEqual(git(fx.perch, 'symbolic-ref', '--short', 'HEAD'), 'release');
      await v._send({ type: 'branchSwitch', id: row.id, kind: 'create', name: 'acme/new' });
      assert.strictEqual(git(fx.perch, 'symbolic-ref', '--short', 'HEAD'), 'acme/new');
      // refused: the reason in the drop-down, nothing switched, no row drawn
      const n = v._posted.length;
      b2.calls.length = 0;
      await v._send({ type: 'branchSwitch', id: row.id, kind: 'local', name: '--orphan=x' });
      assert.deepStrictEqual(b2.calls, []);
      assert.strictEqual(v._posted.length, n + 1);
      assert.strictEqual(last('branchError').id, row.id);
      assert.ok(last('branchError').error);
      assert.strictEqual(git(fx.perch, 'symbolic-ref', '--short', 'HEAD'), 'acme/new');

      // fetch: git fetch origin, as the account the repo is listed under (behind.js), said done, then the list for what
      // is typed again
      git(up, 'branch', 'later');
      runs.length = 0;
      b2.calls.length = 0;
      await v._send({ type: 'branchFetch', id: row.id, query: 'lat' });
      assert.deepStrictEqual([b2.calls, runs.filter((r) => /^fetch/.test(r))], [[['fetch', fx.perch, 'seanahn']], ['fetch origin']]);
      assert.deepStrictEqual(last('branchFetched'), { type: 'branchFetched', id: row.id, query: 'lat', error: null });
      assert.deepStrictEqual(last('branchList').remote, ['later']);
      git(fx.perch, 'remote', 'set-url', 'origin', path.join(fx.home, 'no-such'));
      await v._send({ type: 'branchFetch', id: row.id, query: 'lat' });
      assert.ok(last('branchFetched').error, 'a failed fetch says why');

      // what the host does not run for: rows that are not one checkout, unknown rows, a query that is not text
      runs.length = 0;
      const m = v._posted.length;
      await v._send({ type: 'branches', id: ownerRow.id, query: '' });
      await v._send({ type: 'branches', id: 'o:x:x/zzz', query: '' });
      await v._send({ type: 'branchSwitch', id: ownerRow.id, kind: 'local', name: 'main' });
      await v._send({ type: 'branchFetch', id: 'nope' });
      await v._send({ type: 'branches', id: row.id, query: { toString: () => 'x' } });
      assert.strictEqual(v._posted.length, m);
      assert.deepStrictEqual(runs, []);
      // nor a fetch or a pull, in a sidebar made without what runs them; a switch goes through there all the same
      const bare = new GannetSidebar({ vscode, tree: fx.tree, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext'), run });
      vscode.window.registerWebviewViewProvider('gannet.noFetch', bare);
      const bv = vscode._resolveView('gannet.noFetch');
      await bv._send({ type: 'ready' });
      await bv._send({ type: 'expand', id: ownerRow.id });
      const listed = bv._posted.length;
      await bv._send({ type: 'branchFetch', id: row.id, query: '' });
      await bv._send({ type: 'act', act: 'pullBranch', id: row.id });
      assert.deepStrictEqual([bv._posted.length, runs], [listed, []]);
      await bv._send({ type: 'branchSwitch', id: row.id, kind: 'local', name: 'main' });
      assert.deepStrictEqual(bv._posted.slice(listed).filter((p) => p.type === 'rows').map((p) => p.rows.find((r) => r.id === row.id)?.branch), ['main']);
      await bv._send({ type: 'branchSwitch', id: row.id, kind: 'local', name: 'acme/new' });
      runs.length = 0;
      bare.dispose();
      // several checkouts on the row as drawn again: no branch to switch, and the host none to list
      const second = path.join(fx.home, 'github', 'acme-copy');
      fs.mkdirSync(second);
      await fx.local.remember(row.id.split('/r:')[1], { path: second });
      await v._send({ type: 'expand', id: ownerRow.id });
      assert.strictEqual(v._posted.at(-1).rows.find((r) => r.id === row.id).contextValue, 'repo-multi');
      await v._send({ type: 'selectSearchScope', id: row.id });
      assert.deepStrictEqual(sb.searchScope.roots, [fx.perch, second], 'a search in the repo: both copies');
      const m2 = v._posted.length;
      await v._send({ type: 'branches', id: row.id, query: '' });
      await v._send({ type: 'branchSwitch', id: row.id, kind: 'local', name: 'main' });
      assert.strictEqual(v._posted.length, m2);
      assert.deepStrictEqual(runs, []);
      // one of them unpinned: the row in Recent stands for the other, whose branches the host lists, and a search in
      // it searches that copy
      const { account: who, repo: perchRepo } = sb.resolve({ nodeId: row.id });
      await fx.tree.unpin(who.login, perchRepo.fullName, [second]);
      await v._send({ type: 'expand', id: ownerRow.id });
      assert.strictEqual(v._posted.at(-1).rows.find((r) => r.id === row.id).branch, 'acme/new');
      const nb = v._posted.length;
      await v._send({ type: 'branches', id: row.id, query: '' });
      assert.deepStrictEqual(v._posted.slice(nb).map((p) => [p.type, p.id, p.current]), [['branchList', row.id, 'acme/new']]);
      await v._send({ type: 'selectSearchScope', id: row.id });
      assert.deepStrictEqual(sb.searchScope.roots, [fx.perch]);
      sb.dispose();
    }
    console.log('SIDEBAR OK');
  } finally { fx.cleanup(); }
})().catch((e) => { console.error(e); process.exit(1); });
