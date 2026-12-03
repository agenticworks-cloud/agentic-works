'use strict';
// The sidebar webview provider: answers the page from the tree model, runs clicks and buttons, and names the row a
// right-click was on.
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { fakeVscode, installVscode } = require('./stubs.js');
const vscode = fakeVscode();
installVscode(vscode);
const { makeTreeFixture } = require('./fixture.js');
const { GannetSidebar } = require('../src/sidebar.js');

(async () => {
  const fx = await makeTreeFixture(vscode);
  try {
    const rec = vscode._rec;
    const gh = path.join(fx.home, 'github'), gone = path.join(fx.home, 'gone');
    await fx.workspaces.add(gone);
    const sidebar = new GannetSidebar({ vscode, tree: fx.tree, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext'), canReveal: (p) => p === gh || p === gone });
    assert.strictEqual(GannetSidebar.viewType, 'gannet.main');
    vscode.window.registerWebviewViewProvider(GannetSidebar.viewType, sidebar);
    const view = vscode._resolveView('gannet.main');
    assert.strictEqual(view.webview.options.enableScripts, true);
    assert.ok(view.webview.html.includes('Content-Security-Policy'));
    assert.ok(view.webview.html.includes('/ext/media/page.js'));
    await view._send({ type: 'ready' });
    assert.deepStrictEqual(view._posted[0], { type: 'features', prs: true, agents: true, connections: false }, 'first, so the first rows drawn have their buttons');
    assert.deepStrictEqual(view._posted[1], { type: 'workspaces', items: [{ path: gh, label: '~/github', missing: false, deletable: true }, { path: gone, label: '~/gone', missing: true, deletable: false }] }, 'no reveal flag: the rows have no Reveal');
    assert.strictEqual(view._posted[2].type, 'rows');
    assert.strictEqual(view._posted[2].parent, null);
    const owner = view._posted[2].rows[0];
    assert.strictEqual(owner.label, 'co-e');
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
    assert.strictEqual(sidebar.resolve({ webviewSection: 'row', nodeId: owner.id }).owner, 'co-e');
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
    // 0.5.0: New Folder from the panel; a drop moves a new folder onto an owner, and nothing else moves
    await view._send({ type: 'ws', act: 'create', path: gh, name: 'newthing', owner: 'co-e', account: 'co-sahn' });
    assert.deepStrictEqual(rec.executed.at(-1), { id: 'gannet.newFolder', args: [{ path: gh, name: 'newthing', owner: 'co-e', account: 'co-sahn' }] });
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
        listFolders: (dir) => { asked.push(dir); return [{ name: 'hub', kind: 'clone', full: 'co-e/hub' }]; } });
      vscode.window.registerWebviewViewProvider('gannet.folders', sb);
      const v = vscode._resolveView('gannet.folders');
      await v._send({ type: 'listFolders', path: gh });
      assert.deepStrictEqual(v._posted.at(-1), { type: 'folderChoices', path: gh, items: [{ name: 'hub', kind: 'clone', full: 'co-e/hub' }] });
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
      for (const id of ['w:/etc', 'w:' + path.join(gh, 'stuff'), 'w:' + gone]) await view._send({ type: 'expand', id });
      assert.strictEqual(view._posted.length, n, 'not a listed directory, or not there: nothing read');
      // the row's id goes with it: its box opens under that row (2026-12-02)
      await view._send({ type: 'act', act: 'delete', id: stuff.id });
      assert.deepStrictEqual(rec.executed.at(-1), { id: 'gannet.delete', args: [{ nodeId: stuff.id }] });
      assert.strictEqual(sidebar.resolve(rec.executed.at(-1).args[0]).path, path.join(gh, 'stuff'));
      const ran = rec.executed.length;
      await view._send({ type: 'act', act: 'delete', id: view._posted.find((m) => m.type === 'rows' && m.parent == null).rows[0].id });
      await view._send({ type: 'ws', act: 'delete', path: '/etc' });
      assert.strictEqual(rec.executed.length, ran, 'not a GitHub row, not a directory not listed');
      await view._send({ type: 'ws', act: 'delete', path: gh });
      assert.deepStrictEqual(rec.executed.at(-1), { id: 'gannet.delete', args: [{ path: gh }] });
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
    // Sean, 2026-12-01: a workspace's rows come at once, its repos' changed counts after; when they come, the open
    // folder is drawn again with them
    {
      fs.mkdirSync(path.join(gh, 'proj', '.git'), { recursive: true });
      fx.tree.repoState = async () => ({ changed: 3 });
      await view._send({ type: 'expand', id: 'w:' + gh });
      const first = view._posted.at(-1);
      assert.strictEqual(first.parent, 'w:' + gh);
      assert.ok(!/changed/.test(first.rows.find((r) => r.label === 'proj').description), 'no count yet');
      await new Promise((r) => setTimeout(r, 50));
      const again = view._posted.filter((m) => m.type === 'rows' && m.parent === 'w:' + gh).at(-1);
      assert.notStrictEqual(again, first, 'drawn again');
      assert.match(again.rows.find((r) => r.label === 'proj').description, /3 changed/);
      fx.tree.repoState = null;
      fs.rmSync(path.join(gh, 'proj'), { recursive: true, force: true });
    }
    {
      const ownerA = { kind: 'owner', owner: 'co-e', account: { login: 'co-sahn' }, own: false };
      const ownerB = { kind: 'owner', owner: 'seanahn', account: { login: 'seanahn' }, own: true };
      const nfNode = { kind: 'newFolder', owner: 'co-e', account: ownerA.account, rec: { path: '/w/x', owner: 'co-e', account: 'co-sahn' }, pending: null };
      const repoNode = { kind: 'repo', account: ownerA.account, repo: { fullName: 'co-e/hub', name: 'hub' } };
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
      assert.deepStrictEqual(v._posted.at(-1), { type: 'ownerChoices', items: [{ owner: 'co-e', account: 'co-sahn', description: 'via co-sahn' }, { owner: 'seanahn', account: 'seanahn', description: null }] }, 'the owner rows the tree shows');
      for (const [name, message, error] of [['..', 'no', true], ['old', 'old exists: it will be put under an owner', false], ['fresh', null, false]]) {
        await v._send({ type: 'checkName', path: '/w', name });
        assert.deepStrictEqual(v._posted.at(-1), { type: 'nameCheck', path: '/w', name, message, error });
      }
      await v._send({ type: 'act', act: 'hideOwner', id: rA.id });
      assert.deepStrictEqual([rec.executed.at(-1).id, rec.executed.at(-1).args[0]], ['gannet.hideOwner', ownerA], 'the eye on an owner row');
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
      const acct = { login: 'co-sahn' };
      const owner = { kind: 'owner', owner: 'co-e', account: acct, own: false };
      const other = { kind: 'owner', owner: 'zz', account: acct, own: false };
      const all = { kind: 'group', which: 'all', owner: 'co-e', account: acct };
      const hub = { kind: 'repo', place: 'recent', account: acct, repo: { fullName: 'co-e/hub', name: 'hub', owner: 'co-e' } };
      const zeta = { kind: 'repo', place: 'all', account: acct, repo: { fullName: 'CO-E/zeta', name: 'zeta', owner: 'CO-E' } };
      const small = {
        onDidChangeTreeData: () => {},
        getTreeItem: (n) => ({ label: n.owner || (n.repo && n.repo.name) || 'All repos', collapsibleState: n.kind === 'repo' ? 0 : 1,
          contextValue: { owner: 'owner', group: 'group-all' }[n.kind] || 'repo-remote' }),
        getChildren: async (n) => (!n ? [owner, other] : n === owner ? [hub, all] : n === all ? [zeta] : []),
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
      assert.deepStrictEqual(v._posted[0], { type: 'features', prs: true, agents: true, connections: false }, 'the PRs part on, its default');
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
      assert.deepStrictEqual(v._posted.at(-1), { type: 'features', prs: false, agents: true, connections: false }, 'the switch changed: posted again');
      const n = v._posted.length;
      await v._send({ type: 'ready' });
      assert.deepStrictEqual(v._posted[n], { type: 'features', prs: false, agents: true, connections: false }, 'ready, with the PRs part off');
      await aw.update('pullRequests.enabled', true);
      assert.deepStrictEqual(v._posted.at(-1), { type: 'features', prs: true, agents: true, connections: false });
      // the Agents part's switch says whether a workspace line has the shield
      await aw.update('agents.enabled', false);
      assert.deepStrictEqual(v._posted.at(-1), { type: 'features', prs: true, agents: false, connections: false }, 'the Agents switch changed: posted again');
      await aw.update('agents.enabled', true);
      assert.deepStrictEqual(v._posted.at(-1), { type: 'features', prs: true, agents: true, connections: false });
      await v._send({ type: 'ws', act: 'permissions', path: '/git' });
      assert.deepStrictEqual(rec.executed.at(-1), { id: 'gannet.openPermissions', args: [{ path: '/git' }] });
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
      isLost = false;
      await sb.update();
      assert.strictEqual(link(), false, 'connected again: the link goes');
      sb.dispose();
      vscode._rec.commands.delete('agenticWorks.connections');
    }
    // a repo row's branch drop-down: the host lists, fetches and switches in the row's one checkout, which it finds
    // itself from the row; the page names only the row and a branch the host lists again
    {
      const { execFileSync } = require('child_process');
      const { runProcess } = require('../src/accounts.js');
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
      const sb = new GannetSidebar({ vscode, tree: fx.tree, workspaces: fx.workspaces, home: fx.home, extensionUri: vscode.Uri.file('/ext'), run });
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

      // a switch: the rows that show the repo are drawn again with the new branch
      const before = v._posted.length;
      await v._send({ type: 'branchSwitch', id: row.id, kind: 'local', name: 'topic' });
      assert.strictEqual(git(fx.perch, 'symbolic-ref', '--short', 'HEAD'), 'topic');
      assert.deepStrictEqual(last('branchDone'), { type: 'branchDone', id: row.id });
      const redrawn = v._posted.slice(before).filter((m) => m.type === 'rows' && m.parent === ownerRow.id).at(-1);
      assert.strictEqual(redrawn.rows.find((r) => r.id === row.id).branch, 'topic');
      // remote-only, then a new one
      await v._send({ type: 'branchSwitch', id: row.id, kind: 'remote', name: 'release' });
      assert.strictEqual(git(fx.perch, 'symbolic-ref', '--short', 'HEAD'), 'release');
      await v._send({ type: 'branchSwitch', id: row.id, kind: 'create', name: 'acme/new' });
      assert.strictEqual(git(fx.perch, 'symbolic-ref', '--short', 'HEAD'), 'acme/new');
      // refused: the reason in the drop-down, nothing switched, no row drawn
      const n = v._posted.length;
      await v._send({ type: 'branchSwitch', id: row.id, kind: 'local', name: '--orphan=x' });
      assert.strictEqual(v._posted.length, n + 1);
      assert.strictEqual(last('branchError').id, row.id);
      assert.ok(last('branchError').error);
      assert.strictEqual(git(fx.perch, 'symbolic-ref', '--short', 'HEAD'), 'acme/new');

      // fetch: git fetch origin, said done, then the list for what is typed again
      git(up, 'branch', 'later');
      runs.length = 0;
      await v._send({ type: 'branchFetch', id: row.id, query: 'lat' });
      assert.ok(runs.includes('fetch origin'), runs.join('\n'));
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
      // several checkouts: the row has no branch to switch, and the host none to list
      const second = path.join(fx.home, 'github', 'acme-copy');
      fs.mkdirSync(second);
      await fx.local.remember(row.id.split('/r:')[1], { path: second });
      await v._send({ type: 'branches', id: row.id, query: '' });
      await v._send({ type: 'branchSwitch', id: row.id, kind: 'local', name: 'main' });
      assert.strictEqual(v._posted.length, m);
      assert.deepStrictEqual(runs, []);
      sb.dispose();
    }
    console.log('SIDEBAR OK');
  } finally { fx.cleanup(); }
})().catch((e) => { console.error(e); process.exit(1); });
