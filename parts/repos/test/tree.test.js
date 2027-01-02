'use strict';
// The Gannet tree: one node per owner an account reaches, each with its Recent repos and All repos (the account's
// full list, kept on disk once read); each repo's files from GitHub or from disk; items that stand in for errors.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fakeVscode, installVscode, makeMemento } = require('./stubs.js');
const vscode = fakeVscode();
installVscode(vscode);
const { GitHubError } = require('../src/github.js');
const { createRecent } = require('../src/recent.js');
const { createLocalRepos } = require('../src/localRepos.js');
const { createRepoCache } = require('../src/repoCache.js');
const { createWorkspaces } = require('../src/workspaces.js');
const { GannetTree } = require('../src/tree.js');
const { createNewFolders } = require('../src/newFolders.js');
const { nodeKey, childIds } = require('../src/rows.js');

const R = (fullName, extra = {}) => ({ fullName, owner: fullName.split('/')[0], name: fullName.split('/')[1], private: false, archived: false, defaultBranch: 'main', htmlUrl: 'https://github.com/' + fullName, cloneUrl: `https://github.com/${fullName}.git`, ...extra });
const E = (name, type, extra = {}) => ({ name, path: name, type, size: 1, htmlUrl: 'https://github.com/o/r/tree/main/' + name, ...extra });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gannet-tree-'));
const S = vscode.TreeItemCollapsibleState;

(async () => {
  try {
    const home = path.join(tmp, 'home');
    fs.mkdirSync(home, { recursive: true });
    const listings = new Map();   // "login fullName path" -> { entries, truncated } | GitHubError
    const repoLists = {
      'contoso-sean': { orgs: ['contoso'], pushed: [R('contoso/hub'), R('contoso-sean/notes')], all: [R('contoso/hub'), R('contoso/zeta'), R('contoso-sean/notes'), R('contoso-team/tool')] },
      seanahn: { orgs: [], pushed: [R('seanahn/perch', { private: true }), R('seanahn/rookery', { archived: true })], all: [R('zz/last'), R('seanahn/perch', { private: true }), R('seanahn/rookery', { archived: true })] },
    };
    const calls = [];
    const clientFor = (login) => ({
      listOrgs: async () => { calls.push(['orgs', login]); const v = repoLists[login]; if (v instanceof Error) throw v; if (v.orgs instanceof Error) throw v.orgs; return v.orgs; },
      listRepos: async ({ sort }) => { calls.push(['repos', login, sort]); const v = repoLists[login]; if (v instanceof Error) throw v; return sort === 'pushed' ? v.pushed : v.all; },
      listDir: async (owner, repo, p) => { calls.push(['dir', login, `${owner}/${repo}`, p]); const v = listings.get(`${login} ${owner}/${repo} ${p}`); if (v instanceof Error) throw v; return v || { entries: [], truncated: false }; },
    });
    const accountList = [{ login: 'contoso-sean', source: 'gh' }, { login: 'seanahn', source: 'vscode' }];
    const accounts = { list: async () => accountList };
    const recent = createRecent(makeMemento());
    const local = createLocalRepos({ memento: makeMemento(), home });
    const cacheDir = path.join(tmp, 'store');
    const workspaces = createWorkspaces({ memento: makeMemento(), home });
    const make = (o = {}) => new GannetTree({ vscode, accounts, clientFor, recent, local, cache: createRepoCache(cacheDir), workspaces, home, ...o });
    const tree = make();
    const item = (n) => tree.getTreeItem(n);
    const labels = async (node, t = tree) => (await t.getChildren(node)).map((n) => t.getTreeItem(n).label);
    const fullCalls = (login) => calls.filter((c) => c[0] === 'repos' && c[1] === login && c[2] === 'full_name').length;
    const ownerNode = async (name, t = tree) => (await t.getChildren()).find((n) => t.getTreeItem(n).label === name);

    // root: one node per owner, by name; whom it is reached through; which start open
    let roots = await tree.getChildren();
    assert.deepStrictEqual(roots.map((n) => item(n).label), ['contoso', 'contoso-sean', 'seanahn'], 'owners of the pushed list and organizations');
    assert.deepStrictEqual(roots.map((n) => item(n).description), ['via contoso-sean', undefined, undefined]);
    assert.deepStrictEqual(roots.map((n) => item(n).collapsibleState), [S.Expanded, S.Collapsed, S.Expanded], 'organizations open; an account with organizations has its own login closed');
    assert.deepStrictEqual(roots.map((n) => item(n).contextValue), ['owner', 'account-gh', 'account-vscode'], 'Hide account is on the own node');
    assert.deepStrictEqual(roots.map((n) => item(n).iconPath.id), ['organization', 'account', 'account']);
    assert.deepStrictEqual(roots.map((n) => item(n).id), ['owner:contoso-sean:contoso', 'owner:contoso-sean:contoso-sean', 'owner:seanahn:seanahn'], 'ids, so VS Code remembers what is open');
    assert.ok(/Accounts menu/.test(item(roots[2]).tooltip), 'how to sign a VS Code account out');
    assert.ok(/gh CLI/.test(item(roots[1]).tooltip));

    // an owner: its recent repos, by name alone, then All repos, a row that reads "..." (Sean, 2026-11-28: 'can we do
    // "..." instead of All repos')
    const sean = roots[2];
    await recent.touch('seanahn', 'seanahn/rookery');
    assert.deepStrictEqual(await labels(sean), ['rookery', 'perch', '...']);
    assert.strictEqual(item((await tree.getChildren(sean)).at(-1)).iconPath.id, 'repos', 'All repos: the two-cat icon the page draws');
    assert.deepStrictEqual(await labels(roots[0]), ['hub', '...'], "contoso's own, not contoso-sean's");
    const [rookeryNode, perchNode, allNode] = await tree.getChildren(sean);
    assert.ok(!item(perchNode).description, 'no "private" after the name (Sean: "remove the private")');
    assert.strictEqual(item(perchNode).branch, undefined, 'only on GitHub: no branch');
    assert.strictEqual(item(rookeryNode).description, 'archived');
    assert.strictEqual(item(perchNode).contextValue, 'repo-remote');
    assert.strictEqual(item(perchNode).iconPath.id, 'github-alt', 'the Octocat without the circle');
    assert.strictEqual(item(perchNode).iconPath.color, undefined, 'not checked out: not green');
    assert.strictEqual(item(perchNode).tooltip, 'Only on GitHub');
    assert.strictEqual(item(allNode).collapsibleState, S.Collapsed);
    // the row no longer says what it is, so its tooltip does
    assert.strictEqual(item(allNode).tooltip, "The rest of this owner's repos the account can reach: those not in Recent, and copies taken out of it");
    assert.strictEqual(item(allNode).description, undefined, 'no count before the full list is read');

    // "...": the account's full list, this owner's part not in Recent, sorted; read once, then kept on disk (Sean,
    // 2026-12-01: "the number should show left over repos except the pinned(recent)")
    assert.deepStrictEqual(await labels(allNode), [], 'both are in Recent');
    await tree.getChildren(allNode);
    assert.strictEqual(fullCalls('seanahn'), 1);
    assert.ok(fs.existsSync(path.join(cacheDir, 'repos-seanahn.json')));
    // none left: the row goes ("then the ... node itself should disappear")
    assert.deepStrictEqual(await labels(sean), ['rookery', 'perch']);
    const coe = await ownerNode('contoso');
    const coeAll = (await tree.getChildren(coe)).at(-1);
    assert.deepStrictEqual(await labels(coeAll), ['zeta'], 'hub is in Recent');
    const coeAll2 = (await tree.getChildren(coe)).at(-1);
    assert.strictEqual(item(coeAll2).description, '1', 'counted once read');
    assert.ok(/^The rest of this owner's repos the account can reach: those not in Recent, and copies taken out of it\nFetched .+ — ⟳ fetches again$/.test(item(coeAll2).tooltip), item(coeAll2).tooltip);
    await recent.drop('contoso-sean', 'contoso/hub');
    const coeAll3 = (await tree.getChildren(coe)).at(-1);
    assert.deepStrictEqual([item(coeAll3).description, await labels(coeAll3)], ['2', ['hub', 'zeta']], 'out of Recent: back in "..."');
    await recent.touch('contoso-sean', 'contoso/hub');

    // Hide owner: an organization or another owner is left out (any case); an account's own login is not
    const th = make({ hiddenOwners: () => ['CONTOSO', 'seanahn'] });
    assert.deepStrictEqual(await labels(undefined, th), ['contoso-sean', 'contoso-team', 'seanahn', 'zz', 'Hidden']);
    // what is hidden stays reachable: a Hidden row last, listing hidden owners then hidden accounts, as set
    const tv = make({ hiddenOwners: () => ['bpmn2', 'tmio'], hiddenAccounts: () => ['old-login'] });
    const hiddenNode = (await tv.getChildren()).at(-1);
    const hi = tv.getTreeItem(hiddenNode);
    assert.deepStrictEqual([hiddenNode.kind, hi.label, hi.description, hi.contextValue, hi.collapsibleState, hi.iconPath.id], ['hidden', 'Hidden', '3', 'group-hidden', S.Collapsed, 'eye-closed']);
    const hk = await tv.getChildren(hiddenNode);
    assert.deepStrictEqual(hk.map((n) => [n.kind, tv.getTreeItem(n).label, tv.getTreeItem(n).description, tv.getTreeItem(n).contextValue]),
      [['hiddenOwner', 'bpmn2', 'owner', 'hidden-owner'], ['hiddenOwner', 'tmio', 'owner', 'hidden-owner'], ['hiddenAccount', 'old-login', 'account', 'hidden-account']]);
    assert.strictEqual(tv.getTreeItem(hk[0]).iconPath.color.id, 'descriptionForeground');
    assert.deepStrictEqual(childIds('hidden', hk), ['hidden/h:bpmn2', 'hidden/h:tmio', 'hidden/a:old-login']);
    assert.ok(!(await make().getChildren()).some((n) => n.kind === 'hidden'), 'nothing hidden: no row');

    // a new window (another tree on the same folder): owners found only in the kept list show, with no fetch
    const t2 = make();
    assert.deepStrictEqual(await labels(undefined, t2), ['contoso', 'contoso-sean', 'contoso-team', 'seanahn', 'zz']);
    const tae = await ownerNode('contoso-team', t2);
    assert.strictEqual(t2.getTreeItem(tae).description, 'via contoso-sean');
    assert.strictEqual(t2.getTreeItem(tae).collapsibleState, S.Collapsed, "another user's repos start closed");
    assert.deepStrictEqual(await labels((await t2.getChildren(tae)).at(-1), t2), ['tool']);
    assert.strictEqual(fullCalls('contoso-sean'), 1, 'read from disk, not GitHub');
    // ⟳: the next All repos is read from GitHub again and the file replaced
    repoLists.seanahn.all = [...repoLists.seanahn.all, R('seanahn/new')];
    t2.refresh();
    const seanAll2 = (await t2.getChildren(await ownerNode('seanahn', t2))).at(-1);
    assert.strictEqual(t2.getTreeItem(seanAll2).description, undefined, 'kept from before ⟳: shown, uncounted, though none were left');
    assert.deepStrictEqual(await labels(seanAll2, t2), ['new'], 'perch and rookery are in Recent');
    assert.strictEqual(fullCalls('seanahn'), 2);
    assert.ok(createRepoCache(cacheDir).get('seanahn').repos.some((r) => r.fullName === 'seanahn/new'));
    await t2.getChildren(seanAll2);
    assert.strictEqual(fullCalls('seanahn'), 2, 'once per refresh');
    // Final review: a checkout, a workspace change or an account change redraws, and never reads GitHub's list again
    t2.redraw();
    await t2.getChildren((await t2.getChildren(await ownerNode('seanahn', t2))).at(-1));
    assert.strictEqual(fullCalls('seanahn'), 2, 'a redraw keeps the kept list');
    const t3 = make();
    t3.redraw();
    await t3.getChildren((await t3.getChildren(await ownerNode('seanahn', t3))).at(-1));
    assert.strictEqual(fullCalls('seanahn'), 2, 'a redraw in a new window reads the file');

    // a remote repo's folders, lazily; opening it moves it to the top of Recent
    listings.set('seanahn seanahn/perch ', { entries: [E('src', 'dir'), E('big.bin', 'file', { size: 11 * 1024 * 1024 }), E('a.js', 'file'), E('lib', 'submodule'), E('link', 'symlink')], truncated: false });
    listings.set('seanahn seanahn/perch src', { entries: [E('x.js', 'file', { path: 'src/x.js' })], truncated: true });
    const top = await tree.getChildren(perchNode);
    assert.deepStrictEqual(top.map((n) => item(n).label), ['src', 'big.bin', 'a.js', 'lib', 'link']);
    assert.deepStrictEqual(await labels(sean), ['perch', 'rookery'], 'both in Recent: no "..."');
    const [srcNode, bigNode, aNode, libNode, linkNode] = top;
    assert.strictEqual(item(srcNode).collapsibleState, S.Collapsed);
    assert.strictEqual(item(aNode).collapsibleState, S.None);
    assert.strictEqual(item(aNode).command.command, 'gannet.openFile');
    assert.strictEqual(item(aNode).contextValue, 'file');
    assert.strictEqual(item(bigNode).contextValue, 'file-large');
    assert.strictEqual(item(libNode).collapsibleState, S.None, 'a submodule does not expand');
    assert.strictEqual(item(libNode).command.command, 'gannet.openUrl');
    assert.strictEqual(item(linkNode).collapsibleState, S.None);
    assert.strictEqual(item(linkNode).command.command, 'gannet.openFile', 'a symlink opens as a file');
    // icons as VS Code's own explorer draws them: the file icon theme's, from the resource; folders take the
    // theme's folder icon (none in Seti), and files the File kind, so VS Code lines them up with the folders' arrows
    for (const n of [srcNode, aNode, linkNode]) assert.strictEqual(item(n).resourceUri.scheme, 'gannet', item(n).label);
    assert.strictEqual(item(srcNode).resourceUri.path, '/seanahn/perch/src');
    assert.strictEqual(item(srcNode).iconPath, vscode.ThemeIcon.Folder);
    assert.strictEqual(item(aNode).iconPath, vscode.ThemeIcon.File);
    // a folder over GitHub's 1,000-entry limit ends with a way to see the rest
    const inSrc = await tree.getChildren(srcNode);
    assert.deepStrictEqual(inSrc.map((n) => item(n).label), ['x.js', 'More files — open on GitHub']);
    assert.strictEqual(item(inSrc[1]).command.command, 'gannet.openUrl');
    await tree.getChildren(srcNode);
    assert.strictEqual(calls.filter((c) => c[0] === 'dir' && c[3] === 'src').length, 1, 'cached');

    // an empty repo
    listings.set('contoso-sean contoso/hub ', new GitHubError('empty', 409, 'This repository is empty.'));
    const [hub] = await tree.getChildren(coe);
    assert.deepStrictEqual(await labels(hub), ['Empty repository']);
    assert.strictEqual(item(hub).contextValue, 'repo-remote', 'still offers Check out');

    // a checked-out repo lists the disk, .git hidden
    const dir = path.join(tmp, 'hub');
    fs.mkdirSync(path.join(dir, '.git'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'docs'));
    fs.writeFileSync(path.join(dir, 'README.md'), 'hi');
    fs.writeFileSync(path.join(dir, 'docs', 'n.md'), 'n');
    await local.remember('contoso/hub', { path: dir, login: 'contoso-sean', byGannet: true });
    const [hubLocal] = await tree.getChildren(coe);
    assert.strictEqual(item(hubLocal).contextValue, 'repo-local');
    const onDisk = await tree.getChildren(hubLocal);
    assert.deepStrictEqual(onDisk.map((n) => item(n).label), ['docs', 'README.md']);
    assert.strictEqual(item(onDisk[1]).command.command, 'vscode.open');
    assert.strictEqual(item(onDisk[1]).resourceUri.fsPath, path.join(dir, 'README.md'));
    assert.strictEqual(item(onDisk[0]).iconPath, vscode.ThemeIcon.Folder);
    assert.strictEqual(item(onDisk[1]).iconPath, vscode.ThemeIcon.File);
    assert.deepStrictEqual((await tree.getChildren(onDisk[0])).map((n) => item(n).label), ['n.md']);
    // found on disk with no account yet: offers Push as
    await local.remember('contoso/hub', { path: dir, login: null, byGannet: false });
    assert.strictEqual(item(hubLocal).contextValue, 'repo-local-foreign');

    // several checkouts: green, the workspaces they are in, one node per checkout
    {
      const gws = path.join(home, 'github'), other = path.join(tmp, 'git');
      await workspaces.add(gws); await workspaces.add(other);
      const p1 = path.join(gws, 'perch'), p2 = path.join(other, 'perch');
      for (const p of [p1, p2]) { fs.mkdirSync(path.join(p, '.git'), { recursive: true }); fs.writeFileSync(path.join(p, 'f.txt'), 'x'); }
      fs.writeFileSync(path.join(p1, '.git', 'HEAD'), 'ref: refs/heads/feat/x\n');
      fs.writeFileSync(path.join(p2, '.git', 'HEAD'), '0123456789abcdef0123456789abcdef01234567\n');
      await local.remember('seanahn/perch', { path: p1, login: 'seanahn', byGannet: true });
      await local.remember('seanahn/perch', { path: p2, login: null, byGannet: false });
      const perch = { kind: 'repo', account: accountList[1], repo: R('seanahn/perch', { private: true }) };
      const it = item(perch);
      // no disk path on the row: how many copies, the paths in the tooltip; no branch label to switch
      assert.strictEqual(it.description, '2 copies');
      assert.strictEqual(it.branch, undefined, 'several checkouts: no one branch to switch');
      assert.strictEqual(it.iconPath.id, 'github-alt');
      assert.strictEqual(it.iconPath.color.id, 'charts.green');
      assert.strictEqual(it.contextValue, 'repo-multi');
      // Sean: the tooltip leaves out the repo's name, and shows each checkout's branch
      assert.strictEqual(it.tooltip, `${p1} · feat/x · pushes as seanahn\n${p2} · detached at 0123456`);
      const copies = await tree.getChildren(perch);
      assert.deepStrictEqual(copies.map((n) => item(n).label), ['~/github/perch', p2]);
      assert.deepStrictEqual(copies.map((n) => item(n).contextValue), ['checkout-local', 'checkout-local-foreign']);
      assert.strictEqual(item(copies[0]).tooltip, `${p1} · feat/x · pushes as seanahn`);
      assert.strictEqual(item(copies[1]).tooltip, `${p2} · detached at 0123456`);
      // a worktree's .git is a file naming its git dir; no .git: no branch
      const { branchOf } = require('../src/localRepos.js');
      const wt = path.join(tmp, 'wt'), gd = path.join(tmp, 'wtgit');
      fs.mkdirSync(wt); fs.mkdirSync(gd);
      fs.writeFileSync(path.join(gd, 'HEAD'), 'ref: refs/heads/side\n');
      fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${gd}\n`);
      assert.strictEqual(branchOf(wt), 'side');
      fs.writeFileSync(path.join(wt, '.git'), 'gitdir: ../wtgit\n');
      assert.strictEqual(branchOf(wt), 'side', 'relative to the worktree');
      assert.strictEqual(branchOf(path.join(tmp, 'nowhere')), '');
      assert.strictEqual(item(copies[0]).collapsibleState, S.Collapsed);
      assert.deepStrictEqual((await tree.getChildren(copies[1])).map((n) => item(n).label), ['f.txt']);
      // one left: it is the repo's checkout again
      fs.rmSync(p1, { recursive: true });
      assert.strictEqual(item(perch).contextValue, 'repo-local-foreign');
      // one checkout: its branch as the row's label to switch, here a detached HEAD's short sha; no path
      assert.ok(!item(perch).description, item(perch).description);
      assert.strictEqual(item(perch).branch, '0123456');
      assert.strictEqual(item(perch).tooltip, `${p2} · detached at 0123456`);
      fs.writeFileSync(path.join(p2, '.git', 'HEAD'), 'ref: refs/heads/main\n');
      assert.strictEqual(item(perch).branch, 'main', 'read again as the row is drawn');
      const old = { ...perch, repo: { ...perch.repo, archived: true } };
      assert.deepStrictEqual([item(old).description, item(old).branch], ['archived', 'main'], 'archived stays');
      fs.writeFileSync(path.join(p2, '.git', 'HEAD'), 'garbage\n');
      assert.ok(!item(perch).branch, 'unreadable: no label');
      fs.writeFileSync(path.join(p2, '.git', 'HEAD'), '0123456789abcdef0123456789abcdef01234567\n');
      assert.deepStrictEqual((await tree.getChildren(perch)).map((n) => item(n).label), ['f.txt']);
      // a checkout outside every workspace shows the folder it sits in
      const lone = path.join(tmp, 'elsewhere', 'perch');
      fs.mkdirSync(lone, { recursive: true });
      await local.remember('seanahn/perch', { path: lone });
      assert.strictEqual(item(perch).description, '2 copies', 'outside every workspace: counted the same');
      assert.strictEqual(item({ ...perch, repo: { ...perch.repo, archived: true } }).description, 'archived · 2 copies');
      assert.strictEqual(item(perch).tooltip, `${p2} · detached at 0123456\n${lone}`, 'each path with its branch');
    }

    // Review Focus 2: an owner spelled two ways is one node
    {
      const lists = { x: { orgs: ['contoso'], pushed: [R('CONTOSO/up')], all: [] } };
      const t = make({ accounts: { list: async () => [{ login: 'x', source: 'gh' }] }, clientFor: (l) => ({ listOrgs: async () => lists[l].orgs, listRepos: async ({ sort }) => (sort === 'pushed' ? lists[l].pushed : lists[l].all) }), cache: createRepoCache(path.join(tmp, 'store-case')) });
      assert.deepStrictEqual(await labels(undefined, t), ['contoso', 'x']);
      assert.deepStrictEqual(await labels((await t.getChildren())[0], t), ['up', '...']);
    }

    // organizations not readable (no read:org): owners still come from the repos; none opens as an organization
    {
      const lists = { x: { pushed: [R('org/up')], all: [] } };
      const t = make({ accounts: { list: async () => [{ login: 'x', source: 'gh' }] }, clientFor: (l) => ({ listOrgs: async () => { throw new GitHubError('other', 403, 'no'); }, listRepos: async ({ sort }) => (sort === 'pushed' ? lists[l].pushed : lists[l].all) }), cache: createRepoCache(path.join(tmp, 'store-noorg')) });
      const r = await t.getChildren();
      assert.deepStrictEqual(r.map((n) => [t.getTreeItem(n).label, t.getTreeItem(n).collapsibleState]), [['org', S.Collapsed], ['x', S.Expanded]]);
    }

    // errors: Review Focus 4 — one account signed out leaves the other's owners alone; its own node shows the error
    repoLists.seanahn = new GitHubError('auth', 401, 'Bad credentials');
    tree.refresh();
    roots = await tree.getChildren();
    assert.deepStrictEqual(roots.map((n) => item(n).label), ['contoso', 'contoso-sean', 'contoso-team', 'seanahn'], "contoso-sean's owners as before (contoso-team from its kept list); seanahn's own node only");
    let [err] = await tree.getChildren(roots[3]);
    assert.strictEqual(item(err).label, 'Signed out');
    assert.strictEqual(item(err).command.command, 'gannet.signIn');
    assert.strictEqual(item(roots[3]).collapsibleState, S.Expanded, 'the error shows');
    repoLists['contoso-sean'] = new GitHubError('auth', 401, 'Bad credentials');
    tree.refresh();
    [err] = await tree.getChildren(await ownerNode('contoso-sean'));
    assert.strictEqual(item(err).description, 'run gh auth login');
    repoLists.seanahn = new GitHubError('sso', 403, 'SSO', { ssoUrl: 'https://github.com/orgs/contoso/sso' });
    tree.refresh();
    [err] = await tree.getChildren(await ownerNode('seanahn'));
    assert.strictEqual(item(err).contextValue, 'error-sso');
    assert.deepStrictEqual(item(err).command.arguments, ['https://github.com/orgs/contoso/sso']);
    repoLists.seanahn = new GitHubError('rate', 403, 'rate', { retryAt: new Date(2026, 10, 25, 14, 5) });
    tree.refresh();
    [err] = await tree.getChildren(await ownerNode('seanahn'));
    assert.strictEqual(item(err).label, 'Rate limited — try again at 14:05');
    repoLists.seanahn = { orgs: [], pushed: [R('seanahn/perch')], all: [R('seanahn/perch')] };

    // a repo GitHub no longer shows is dropped from Recent
    await recent.touch('seanahn', 'seanahn/gone');
    repoLists.seanahn.pushed = [R('seanahn/perch'), R('seanahn/gone')];
    tree.refresh();
    const goneNode = (await tree.getChildren(await ownerNode('seanahn')))[0];
    assert.strictEqual(item(goneNode).label, 'gone');
    listings.set('seanahn seanahn/gone ', new GitHubError('notFound', 404, 'Not Found'));
    assert.deepStrictEqual(await labels(goneNode), ['No longer on GitHub']);
    repoLists.seanahn.pushed = [R('seanahn/perch')];
    tree.refresh();
    assert.deepStrictEqual(await labels(await ownerNode('seanahn')), ['perch', 'rookery', '...'], "gone is dropped; rookery, used before, is still in the kept list");

    // a refused token is dropped, so after gh auth login and refresh the account works again
    {
      const forgotten = [];
      const t = make({ accounts: { list: async () => accountList, forget: (l) => forgotten.push(l) }, clientFor: () => ({ listOrgs: async () => [], listRepos: async () => { throw new GitHubError('auth', 401, 'Bad credentials'); } }), cache: createRepoCache(path.join(tmp, 'store-x')) });
      const [acct] = await t.getChildren();
      await t.getChildren(acct);
      assert.deepStrictEqual(forgotten, ['contoso-sean']);
    }

    // 0.5.0: folders not on GitHub yet show first under the owner row they were put under
    {
      repoLists['contoso-sean'] = { orgs: ['contoso'], pushed: [R('contoso/hub')], all: [R('contoso/hub')] };   // signed in again
      const nf = createNewFolders({ memento: makeMemento() });
      const ghW = path.join(home, 'github');
      await workspaces.add(ghW);
      const mk = (p, files = []) => { fs.mkdirSync(p, { recursive: true }); for (const f of files) fs.writeFileSync(path.join(p, f), 'x'); return p; };
      const a = mk(path.join(ghW, 'newthing'), ['notes.md']);
      const b = mk(path.join(home, 'other', 'newthing'));
      const gone = mk(path.join(ghW, 'gone'));
      const unlisted = mk(path.join(ghW, 'unlisted'));
      fs.mkdirSync(path.join(unlisted, '.git'));
      fs.writeFileSync(path.join(unlisted, '.git', 'config'), '[remote "origin"]\n\turl = https://github.com/contoso/unlisted.git\n');
      const pushed = mk(path.join(ghW, 'pushedNow'));
      fs.mkdirSync(path.join(pushed, '.git'));
      const cfg = '[remote "origin"]\n\turl = git@github.com:seanahn/perch.git\n';
      fs.writeFileSync(path.join(pushed, '.git', 'config'), cfg);
      for (const p of [a, b, gone, unlisted, pushed]) await nf.add({ path: p, owner: 'contoso', account: 'contoso-sean' });
      await nf.add({ path: mk(path.join(ghW, 'hiddenOne')), owner: 'nobody', account: 'contoso-sean' });
      fs.rmSync(gone, { recursive: true });
      const t = make({ newFolders: nf });
      let fired = 0;
      t.onDidChangeTreeData(() => { fired++; });
      const coeNode = await ownerNode('contoso', t);
      const kids = await t.getChildren(coeNode);
      const dim = kids.filter((n) => n.kind === 'newFolder');
      assert.deepStrictEqual(dim.map((n) => n.rec.path), [a, b, unlisted], 'first, in record order; gone and pushed ones not shown');
      assert.strictEqual(kids[0].kind, 'newFolder');
      const ia = t.getTreeItem(dim[0]);
      assert.strictEqual(ia.label, 'newthing');
      assert.strictEqual(ia.description, 'not on GitHub yet · ~/github');
      assert.strictEqual(ia.contextValue, 'newfolder');
      assert.strictEqual(ia.iconPath.id, 'github-alt');
      assert.strictEqual(ia.iconPath.color.id, 'descriptionForeground');
      assert.strictEqual(ia.collapsibleState, S.Collapsed);
      assert.deepStrictEqual((await t.getChildren(dim[0])).map((n) => t.getTreeItem(n).label), ['notes.md']);
      // Review Focus 5 and 1: outside every listed workspace, the parent; two of one name, two ids
      assert.strictEqual(t.getTreeItem(dim[1]).description, 'not on GitHub yet · ~/other');
      const ids = childIds('o:contoso-sean:contoso', dim);
      assert.strictEqual(new Set(ids).size, 2 + 1);
      assert.notStrictEqual(nodeKey(dim[0]), nodeKey(dim[1]));
      // a GitHub origin no list has yet: still waiting
      assert.strictEqual(t.getTreeItem(dim[2]).description, 'contoso/unlisted, not on GitHub yet');
      // gone: dropped; listed (Review Focus 4, another owner): becomes a checkout of seanahn/perch, nothing written
      const left = nf.list().map((r) => r.path);
      assert.ok(!left.includes(gone) && !left.includes(pushed), JSON.stringify(left));
      assert.ok(left.includes(unlisted) && left.includes(path.join(ghW, 'hiddenOne')), 'waiting and hidden-owner records kept');
      assert.deepStrictEqual(local.checkoutsOf('seanahn/perch').filter((c) => c.path === pushed), [{ path: pushed, login: null, byGannet: false }]);
      assert.strictEqual(fs.readFileSync(path.join(pushed, '.git', 'config'), 'utf8'), cfg, 'nothing written in the folder');
      assert.strictEqual(fired, 1, 'redrawn once, so every row of seanahn shows it');
      assert.ok(!(await t.getChildren(await ownerNode('contoso', t))).some((n) => n.kind === 'newFolder' && n.rec.path === pushed));
      const perch = (await t.getChildren(await ownerNode('seanahn', t))).find((n) => n.repo && n.repo.fullName === 'seanahn/perch');
      assert.strictEqual(t.getTreeItem(perch).iconPath.color.id, 'charts.green');
      assert.ok(t.isListed('SEANAHN/perch') && !t.isListed('contoso/unlisted'));
      // an older repo only All repos lists: the converted folder shows at the owner's top level, not only inside All repos
      repoLists['contoso-sean'].all = [R('contoso/hub'), R('contoso/old')];
      const old = mk(path.join(ghW, 'oldone'));
      fs.mkdirSync(path.join(old, '.git'));
      fs.writeFileSync(path.join(old, '.git', 'config'), '[remote "origin"]\n\turl = https://github.com/contoso/old.git\n');
      await nf.add({ path: old, owner: 'contoso', account: 'contoso-sean' });
      const t2 = make({ newFolders: nf, cache: createRepoCache(fs.mkdtempSync(path.join(tmp, 'cache2-'))) });   // not the kept list of earlier blocks
      await t2.fullList('contoso-sean');
      await t2.getChildren(await ownerNode('contoso', t2));
      const top = await t2.getChildren(await ownerNode('contoso', t2));
      assert.ok(top.some((n) => n.kind === 'repo' && n.repo.fullName === 'contoso/old'), top.map((n) => n.kind + ':' + (n.repo ? n.repo.fullName : '')).join(' '));
      // no newFolders: no rows
      assert.ok(!(await make().getChildren(await ownerNode('contoso'))).some((n) => n.kind === 'newFolder'));
    }
    // a repo as an account's own list has it, so it has a row there, and a pin in its tab: from the pushed list or the
    // full one, in any case, read this session or kept on disk; another account's having it does not count
    {
      // (GitHub's full list has the pushed ones too; here each has its own, to tell which one answered)
      const mine = { seanahn: { pushed: [R('seanahn/perch')], all: [R('zz/last')] }, 'contoso-sean': { pushed: [R('contoso/hub')], all: [R('contoso/hub')] } };
      const dir = fs.mkdtempSync(path.join(tmp, 'cacheLists-'));
      const fresh = () => make({ cache: createRepoCache(dir), clientFor: (login) => ({ listOrgs: async () => [], listRepos: async ({ sort }) => (sort === 'pushed' ? mine[login].pushed : mine[login].all) }) });
      const asks = (t) => ['SEANAHN/perch', 'zz/last', 'contoso/hub', 'contoso/unlisted'].map((r) => t.listedIn('seanahn', r));
      const [perch] = mine.seanahn.pushed, [last] = mine.seanahn.all;
      const t = fresh();
      assert.deepStrictEqual(asks(t), [null, null, null, null], 'nothing read yet');
      await t.getChildren();
      assert.deepStrictEqual(asks(t), [perch, null, null, null], 'the pushed list');
      await t.fullList('seanahn');
      assert.deepStrictEqual(asks(t), [perch, last, null, null], 'and the full one');
      assert.deepStrictEqual(asks(fresh()), [perch, last, null, null], 'kept on disk, nothing read since');
    }
    // 0.5.6: a repo checked out on this machine ranks ahead of GitHub's pushed order, most recently worked on first
    {
      const pushed = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'sec'].map((n) => R('contoso/' + n));
      const saved = repoLists['contoso-sean'];
      repoLists['contoso-sean'] = { orgs: ['contoso'], pushed, all: pushed };
      try {
        const sec = path.join(tmp, 'sec-checkout');
        fs.mkdirSync(path.join(sec, '.git', 'logs'), { recursive: true });
        fs.writeFileSync(path.join(sec, '.git', 'logs', 'HEAD'), 'x');
        const loc = createLocalRepos({ memento: makeMemento(), home });
        await loc.remember('CONTOSO/sec', { path: sec });
        const t3 = make({ local: loc, recent: createRecent(makeMemento()), cache: createRepoCache(fs.mkdtempSync(path.join(tmp, 'cache3-'))) });
        const kids = await t3.getChildren(await ownerNode('contoso', t3));
        const names = kids.filter((n) => n.kind === 'repo').map((n) => n.repo.fullName);
        assert.strictEqual(names[0], 'contoso/sec', names.join(' '));
        assert.strictEqual(names.length, 10);
        // 0.5.7: Recent rows and All repos rows say where they sit; a repo taken out gives way to the next
        assert.ok(kids.filter((n) => n.kind === 'repo').every((n) => n.place === 'recent'));
        const allG = kids.find((n) => n.kind === 'group');
        assert.ok((await t3.getChildren(allG)).every((n) => n.place === 'all'));
        const rec3 = createRecent(makeMemento());
        await rec3.drop('contoso-sean', 'contoso/sec');
        const t4 = make({ local: loc, recent: rec3, cache: createRepoCache(fs.mkdtempSync(path.join(tmp, 'cache4-'))) });
        const names4 = (await t4.getChildren(await ownerNode('contoso', t4))).filter((n) => n.kind === 'repo').map((n) => n.repo.fullName);
        assert.ok(!names4.includes('contoso/sec') && names4.length === 10 && names4[9] === 'contoso/p10', names4.join(' '));
      } finally { repoLists['contoso-sean'] = saved; }
    }
    // pins per copy (2026-12-05: "atm [the repo] has 2 local copies, don't we need to have the unpin icon on those 2
    // copies instead of [the repo's] node?"): Recent has every repo with a copy here pinned and the used ones, then GitHub's
    // up to 10; a repo shows in Recent with its pinned copies and in "..." with the others ("it will show up in the
    // hidden node, right?")
    {
      const pushed = Array.from({ length: 12 }, (_, i) => R('acme/p' + i));
      const all = ['old', 'server', 'tools', 'web', ...pushed.map((r) => r.name)].map((n) => R('acme/' + n));
      const m = makeMemento();
      const rec = createRecent(makeMemento(), m);
      const loc = createLocalRepos({ memento: makeMemento(), home });
      const now = Date.now() / 1000;
      const copy = async (full, name, ago) => {
        const p = path.join(tmp, 'pins', name);
        fs.mkdirSync(path.join(p, '.git', 'logs'), { recursive: true });
        fs.writeFileSync(path.join(p, '.git', 'logs', 'HEAD'), 'x');
        fs.utimesSync(path.join(p, '.git', 'logs', 'HEAD'), now - ago, now - ago);
        fs.writeFileSync(path.join(p, name + '.txt'), 'x');
        await loc.remember(full, { path: p });
        return p;
      };
      const s1 = await copy('acme/server', 's1', 10), s2 = await copy('acme/server', 's2', 20), t1 = await copy('acme/tools', 't1', 30);
      const t = make({ accounts: { list: async () => [{ login: 'x', source: 'gh' }] }, recent: rec, local: loc,
        clientFor: () => ({ listOrgs: async () => ['acme'], listRepos: async ({ sort }) => (sort === 'pushed' ? pushed : all), listDir: async () => ({ entries: [], truncated: false }) }),
        cache: createRepoCache(fs.mkdtempSync(path.join(tmp, 'cache-pins-'))) });
      const top = async () => t.getChildren(await ownerNode('acme', t));
      const named = (list, name) => list.find((n) => n.repo && n.repo.name === name);
      const show = (n) => [t.getTreeItem(n).label, t.copiesOf(n).map((c) => path.basename(c.path)).join(',')];
      // a row that stands for one copy, or for a folder not on GitHub yet, says what that is to the window (note 151); no
      // other row does
      {
        const asked = [], places = make({ windowPlace: (p) => { asked.push(path.basename(p)); return 'more'; } });
        const placed = (n) => places.getTreeItem(n).windowPlace, repo = R('acme/widgets'), acc = { login: 'lee' };
        const copies = (...names) => { places.copiesOf = () => names.map((n) => ({ path: path.join(tmp, n), login: 'lee' })); return { kind: 'repo', account: acc, repo }; };
        assert.strictEqual(placed(copies('one')), 'more');
        assert.strictEqual(placed({ kind: 'checkout', account: acc, repo, checkout: { path: path.join(tmp, 'two') } }), 'more');
        assert.strictEqual(placed({ kind: 'newFolder', rec: { path: path.join(tmp, 'three') } }), 'more');
        assert.deepStrictEqual([placed(copies()), placed(copies('four', 'five')), asked], [undefined, undefined, ['one', 'two', 'three']]);
      }
      const labelsOf = (list) => list.map((n) => t.getTreeItem(n).label);
      await t.fullList('x');
      await rec.touch('x', 'acme/server');
      let kids = await top();
      assert.deepStrictEqual(labelsOf(kids), ['server', 'tools', 'p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', '...'], "used and checked out here, then GitHub's up to 10");
      assert.deepStrictEqual([show(kids[0]), show(kids[1])], [['server', 's1,s2'], ['tools', 't1']]);
      assert.deepStrictEqual([t.getTreeItem(kids[0]).contextValue, t.getTreeItem(kids[0]).description], ['repo-multi', '2 copies']);
      assert.deepStrictEqual((await t.getChildren(kids[0])).map((n) => [n.kind, n.place, path.basename(n.checkout.path)]), [['checkout', 'recent', 's1'], ['checkout', 'recent', 's2']]);
      assert.strictEqual(t.getTreeItem(kids.at(-1)).description, '6');
      assert.ok(t.getTreeItem(kids.at(-1)).tooltip.startsWith("The rest of this owner's repos the account can reach: those not in Recent, and copies taken out of it\n"));

      // one copy out: the repo stays in Recent with the other, the row standing for that copy, and shows in "..." too
      await t.unpin('x', 'acme/server', [s2]);
      kids = await top();
      assert.deepStrictEqual(show(kids[0]), ['server', 's1']);
      assert.deepStrictEqual([t.getTreeItem(kids[0]).contextValue, t.getTreeItem(kids[0]).description], ['repo-local-foreign', undefined]);
      assert.deepStrictEqual(labelsOf(await t.getChildren(kids[0])), ['s1.txt']);
      assert.strictEqual(t.getTreeItem(kids.at(-1)).description, '7', 'counted in "..." too');
      let rest = await t.getChildren(kids.at(-1));
      assert.deepStrictEqual(rest.map(show), [['old', ''], ['p10', ''], ['p11', ''], ['p8', ''], ['p9', ''], ['server', 's2'], ['web', '']]);
      assert.strictEqual(named(rest, 'server').place, 'all');
      assert.deepStrictEqual(labelsOf(await t.getChildren(named(rest, 'server'))), ['s2.txt']);
      assert.ok(!rec.isOut('x', 'acme/server'), 'not taken out as a whole');
      assert.deepStrictEqual(m.get('gannet.copiesOut'), { x: { 'acme/server': [s2] } }, "in the machine's file");
      assert.strictEqual(await t.inRecent('x', 'acme/server'), true);

      // the last one out: out of Recent, though used, and GitHub's fill in; in "..." with both copies
      await t.unpin('x', 'acme/server', [s1]);
      kids = await top();
      assert.deepStrictEqual(labelsOf(kids), ['tools', 'p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', '...']);
      rest = await t.getChildren(kids.at(-1));
      assert.deepStrictEqual([show(named(rest, 'server')), t.getTreeItem(named(rest, 'server')).contextValue], [['server', 's1,s2'], 'repo-multi']);
      assert.deepStrictEqual((await t.getChildren(named(rest, 'server'))).map((n) => [n.place, path.basename(n.checkout.path)]), [['all', 's1'], ['all', 's2']]);
      assert.ok(!rec.isOut('x', 'acme/server') && !(await t.inRecent('x', 'acme/server')));

      // pinned again one at a time: the others stay out
      await t.pin('x', 'acme/server', [s1]);
      kids = await top();
      assert.deepStrictEqual(kids.slice(0, 2).map(show), [['server', 's1'], ['tools', 't1']]);
      assert.deepStrictEqual([...rec.copiesOut('x', 'acme/server')], [s2]);
      await t.pin('x', 'acme/server', [s2]);
      assert.deepStrictEqual(show((await top())[0]), ['server', 's1,s2']);
      assert.deepStrictEqual(m.get('gannet.copiesOut'), { x: {} });

      // a repo with no copy here goes out, and comes back, as a whole
      await t.unpin('x', 'acme/p0', []);
      assert.ok(rec.isOut('x', 'acme/p0') && !named(await top(), 'p0'));
      await t.pin('x', 'acme/p0', []);
      assert.deepStrictEqual((await top())[0].repo.name, 'p0', 'used: first');
      // opening one from "..." puts it in Recent, as before
      kids = await top();
      await t.getChildren(named(await t.getChildren(kids.at(-1)), 'web'));
      assert.deepStrictEqual((await top())[0].repo.name, 'web');

      // a row drawn before its repo had a copy here names none: its unpin and pin take the repo as a whole
      const late = await copy('acme/p1', 'late', 1);
      await t.unpin('x', 'acme/p1', []);
      assert.deepStrictEqual([rec.isOut('x', 'acme/p1'), t.pinnedCopies('x', 'acme/p1')], [true, []]);
      await t.pin('x', 'acme/p1', []);
      assert.deepStrictEqual(t.pinnedCopies('x', 'acme/p1').map((c) => c.path), [late]);

      // a repo taken out as a whole while checked out here (before copies had their own pins): every copy is out, a new
      // one too; pinning one leaves the others out
      await rec.drop('x', 'acme/tools');
      assert.ok(!named(await top(), 'tools'));
      assert.deepStrictEqual([t.pinnedCopies('x', 'acme/tools'), t.unpinnedCopies('x', 'acme/tools').map((c) => c.path)], [[], [t1]]);
      const t2 = await copy('acme/tools', 't2', 5);
      rest = await t.getChildren((await top()).at(-1));
      assert.deepStrictEqual(show(named(rest, 'tools')), ['tools', 't1,t2']);
      await t.pin('x', 'acme/tools', [t2]);
      assert.deepStrictEqual(show(named(await top(), 'tools')), ['tools', 't2']);
      assert.deepStrictEqual([...rec.copiesOut('x', 'acme/tools')], [t1]);

      // a row's copies are those it was drawn with that are still on disk; a row drawn elsewhere has all of them
      const drawn = named(await top(), 'server');
      fs.rmSync(s2, { recursive: true });
      assert.deepStrictEqual([show(drawn), t.getTreeItem(drawn).contextValue], [['server', 's1'], 'repo-local-foreign']);
      assert.deepStrictEqual(t.copiesOf({ kind: 'repo', account: { login: 'x' }, repo: R('acme/tools') }).map((c) => path.basename(c.path)), ['t1', 't2']);
    }
    // Sean, 2026-12-01: a workspace with many repos opened only after git status had run in every one (25 s for ~/git's
    // 101). A folder's rows come at once. Note 510: a repo's "N changed" comes from the one git run that gives its
    // colours, which the sidebar asks for as the rows are listed; the tree runs no git, and reads the count (countOf)
    // each time it draws the row.
    {
      const ws = path.join(tmp, 'many');
      for (const r of ['r1', 'r7']) fs.mkdirSync(path.join(ws, r, '.git'), { recursive: true });
      fs.mkdirSync(path.join(ws, 'plain'));
      const counts = new Map([[path.join(ws, 'r7'), 7]]);
      const t = new GannetTree({ vscode, accounts: { list: async () => [] }, clientFor: () => null, recent: null, local: null, cache: null, workspaces: null, home, countOf: (dir) => (counts.has(dir) ? counts.get(dir) : null) });
      const at = (list, name) => list.find((n) => path.basename(n.path) === name);
      let kids = await t.wsDir(ws);
      assert.strictEqual(kids.length, 3);
      assert.strictEqual(at(kids, 'r7').repo.changed, 7);
      assert.match(t.getTreeItem(at(kids, 'r7')).description, /7 changed/);
      assert.strictEqual(at(kids, 'r1').repo.changed, null, 'git has not answered: no count');
      assert.strictEqual(at(kids, 'plain').repo, undefined, 'not a repo: no count');
      counts.set(path.join(ws, 'r1'), 2);
      kids = await t.wsDir(ws);
      assert.strictEqual(at(kids, 'r1').repo.changed, 2, 'read again as the row is drawn again');
    }
    // Each row knows the checkout it is in and its path there (note 510); a checkout inside another has it as outer.
    {
      const ws = path.join(tmp, 'gitof');
      const put = (...p) => { const f = path.join(ws, ...p); fs.mkdirSync(path.dirname(f), { recursive: true }); return f; };
      fs.mkdirSync(path.join(ws, 'app', '.git'), { recursive: true });
      fs.writeFileSync(put('app', 'src', 'a.js'), '');
      fs.writeFileSync(put('app', '.worktrees', 'wt', '.git'), 'gitdir: /gone');
      fs.writeFileSync(put('app', '.worktrees', 'wt', 'b.js'), '');
      fs.mkdirSync(path.join(ws, 'lib', '.git'), { recursive: true });
      fs.writeFileSync(put('lib', 'l.js'), '');
      fs.writeFileSync(put('plain', 'p.txt'), '');
      const t = new GannetTree({ vscode, accounts: { list: async () => [] }, clientFor: () => null, recent: null, local: null, cache: null, workspaces: null, home });
      const at = (list, name) => list.find((n) => path.basename(n.path) === name);
      const kids = await t.wsDir(ws), app = at(kids, 'app');
      assert.deepStrictEqual(t.gitOf(app), { root: app.path, rel: '' });
      assert.strictEqual(t.gitOf(at(kids, 'plain')), null, 'a folder in no checkout');
      assert.strictEqual(t.gitOf(at(await t.getChildren(at(kids, 'plain')), 'p.txt')), null);
      const inApp = await t.getChildren(app);
      assert.deepStrictEqual(t.gitOf(at(inApp, 'src')), { root: app.path, rel: 'src' });
      const wt = at(await t.getChildren(at(inApp, '.worktrees')), 'wt');
      assert.deepStrictEqual(t.gitOf(wt), { root: wt.path, rel: '', outer: { root: app.path, rel: '.worktrees/wt' } });
      assert.deepStrictEqual(t.gitOf(at(await t.getChildren(wt), 'b.js')), { root: wt.path, rel: 'b.js' });
      assert.deepStrictEqual(t.getTreeItem(wt).git, t.gitOf(wt));
      const inLib = await t.getChildren({ kind: 'wsRoot', path: path.join(ws, 'lib') });   // a workspace that is a checkout
      assert.deepStrictEqual(t.gitOf(at(inLib, 'l.js')), { root: path.join(ws, 'lib'), rel: 'l.js' });

      const c1 = path.join(ws, 'app'), c2 = path.join(ws, 'lib');
      const local = { checkoutsOf: (full) => ({ 'acme/one': [{ path: c1 }], 'acme/two': [{ path: c1 }, { path: c2 }] })[full] || [] };
      const t2 = new GannetTree({ vscode, accounts: { list: async () => [] }, clientFor: () => null, recent: null, local, cache: null, workspaces: null, home });
      const repoNode = (name) => ({ kind: 'repo', repo: { fullName: `acme/${name}`, name, owner: 'acme' } });
      assert.deepStrictEqual(t2.gitOf(repoNode('one')), { root: c1, rel: '' });
      assert.strictEqual(t2.gitOf(repoNode('two')), null, 'several copies');
      assert.strictEqual(t2.gitOf(repoNode('none')), null, 'no copy');
      assert.deepStrictEqual(t2.gitOf({ kind: 'checkout', checkout: { path: c1 } }), { root: c1, rel: '' });
      for (const kind of ['entry', 'owner', 'group']) assert.strictEqual(t2.gitOf({ kind }), null, kind);
      assert.deepStrictEqual(t2.gitOf({ kind: 'newFolder', rec: { path: c1 } }), { root: c1, rel: '' });
      assert.strictEqual(t2.gitOf({ kind: 'newFolder', rec: { path: path.join(ws, 'plain') } }), null);
    }
    // At a start the owners came only after gh auth status and each account's pushed list and organizations, one
    // account after another (3 s). They are drawn at once from what the last fetch kept on disk, and fetched again in
    // the background, every account at once; the tree is drawn again only when something differs.
    {
      const dir = fs.mkdtempSync(path.join(tmp, 'kept-'));
      const lists = { alpha: { orgs: ['acme'], pushed: [R('acme/hub'), R('alpha/notes')], all: [] }, beta: { orgs: [], pushed: [R('beta/tool')], all: [] } };
      let accts = [{ login: 'alpha', source: 'gh' }, { login: 'beta', source: 'vscode' }];
      const net = [];
      let hold = null;   // set: each pushed list waits for it to open
      const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };
      const acctsK = { list: async () => { net.push(['list']); return accts; } };
      const clientK = (login) => ({
        listOrgs: async () => { net.push(['orgs', login]); const v = lists[login]; if (v instanceof Error) throw v; return v.orgs; },
        listRepos: async ({ sort }) => {
          net.push(['repos', login, sort]);
          if (hold) await hold.p;
          const v = lists[login]; if (v instanceof Error) throw v;
          return sort === 'pushed' ? v.pushed : v.all;
        },
      });
      const mk = (o = {}) => make({ accounts: acctsK, clientFor: clientK, cache: createRepoCache(dir), ...o });
      const settle = () => new Promise((r) => setTimeout(r, 20));
      const pushedAsked = () => net.filter((c) => c[0] === 'repos' && c[2] === 'pushed').map((c) => c[1]);
      const kids = async (t, owner) => labels(await ownerNode(owner, t), t);

      // nothing kept: drawn after the fetch, as before, with the accounts fetched at once
      const t1 = mk();
      hold = gate();
      const first = labels(undefined, t1);
      await settle();
      assert.deepStrictEqual(pushedAsked().sort(), ['alpha', 'beta'], 'both accounts asked before either answered');
      hold.open(); hold = null;
      assert.deepStrictEqual(await first, ['acme', 'alpha', 'beta']);
      const kept = createRepoCache(dir);
      assert.deepStrictEqual(kept.getAccounts().accounts, accts, 'the account list kept');
      assert.deepStrictEqual(kept.getOwners('alpha').pushed.map((r) => r.fullName), ['acme/hub', 'alpha/notes']);
      assert.deepStrictEqual(kept.getOwners('alpha').orgs, ['acme']);

      // kept: the owners and their rows are drawn without asking gh or GitHub anything
      net.length = 0;
      const reported = [];
      const t2 = mk({ onAccounts: (l) => reported.push(l.map((a) => a.login)) });
      let fired2 = 0; t2.onDidChangeTreeData(() => { fired2++; });
      assert.deepStrictEqual(await labels(undefined, t2), ['acme', 'alpha', 'beta']);
      assert.deepStrictEqual(await kids(t2, 'acme'), ['hub', '...']);
      assert.deepStrictEqual(net, [], 'no gh, no GitHub for the drawing');
      assert.ok(reported.length && reported.every((l) => l.join() === 'alpha,beta'), 'each drawing reports the kept accounts');
      const reportedBefore = reported.length;
      assert.ok(t2.bg, 'a fetch in the background');
      await t2.bg;
      assert.deepStrictEqual(net.filter((c) => c[0] === 'list').length, 1, 'the accounts read once');
      assert.deepStrictEqual(pushedAsked().sort(), ['alpha', 'beta']);
      assert.strictEqual(fired2, 0, 'nothing differs: not drawn again');
      assert.strictEqual(reported.length, reportedBefore, 'the same accounts: not reported again');
      net.length = 0;
      await labels(undefined, t2);
      assert.ok(!t2.bg && !net.length, 'fetched this session: no second background fetch');

      // the background fetches run at once, one at a time
      hold = gate();
      const t3 = mk();
      await labels(undefined, t3);
      const bg3 = t3.bg;
      await settle();
      assert.deepStrictEqual(pushedAsked().sort(), ['alpha', 'beta'], 'both accounts asked before either answered');
      await labels(undefined, t3);
      assert.strictEqual(t3.bg, bg3, 'one background fetch at a time');
      assert.strictEqual(pushedAsked().length, 2);
      hold.open(); hold = null;
      await bg3;

      // something differs: drawn again, and kept
      lists.beta.pushed = [R('beta/tool'), R('beta/new')];
      const t4 = mk();
      let fired4 = 0; t4.onDidChangeTreeData(() => { fired4++; });
      assert.deepStrictEqual(await kids(t4, 'beta'), ['tool', '...'], 'the kept list first');
      await t4.bg;
      assert.strictEqual(fired4, 1, 'drawn again');
      assert.deepStrictEqual(await kids(t4, 'beta'), ['tool', 'new', '...']);
      assert.deepStrictEqual(createRepoCache(dir).getOwners('beta').pushed.map((r) => r.fullName), ['beta/tool', 'beta/new']);

      // hidden accounts and owners stay hidden when drawn from what was kept
      const th = mk({ hiddenAccounts: () => ['beta'], hiddenOwners: () => ['acme'] });
      assert.deepStrictEqual(await labels(undefined, th), ['alpha', 'Hidden']);
      await th.bg;

      // GitHub fails in the background: the kept rows stay, and the account's state says why
      lists.beta = new GitHubError('rate', 403, 'rate', { retryAt: new Date(2026, 10, 25, 14, 5) });
      let noted = 0;
      const t5 = mk({ onProblem: () => { noted++; } });
      let fired5 = 0; t5.onDidChangeTreeData(() => { fired5++; });
      await labels(undefined, t5);
      await t5.bg;
      assert.strictEqual(noted, 1);
      assert.strictEqual(t5.problems.get('beta').state, 'throttled');
      assert.strictEqual(fired5, 0, 'nothing new to draw');
      assert.deepStrictEqual(await labels(undefined, t5), ['acme', 'alpha', 'beta']);
      assert.deepStrictEqual(await kids(t5, 'beta'), ['tool', 'new', '...'], 'the kept rows, not an error');
      await t5.bg;
      assert.deepStrictEqual(createRepoCache(dir).getOwners('beta').pushed.map((r) => r.fullName), ['beta/tool', 'beta/new'], 'kept through the error');

      // ⟳: everything fetched again before drawing, and kept
      lists.beta = { orgs: [], pushed: [R('beta/fresh')], all: [] };
      net.length = 0;
      t5.refresh();
      assert.deepStrictEqual(await kids(t5, 'beta'), ['fresh', '...'], 'fetched, not the kept list');
      assert.ok(net.some((c) => c[0] === 'list'));
      assert.deepStrictEqual(createRepoCache(dir).getOwners('beta').pushed.map((r) => r.fullName), ['beta/fresh']);
      assert.ok(!t5.problems.has('beta'), 'fine again');

      // an account gone from gh and VS Code goes once the fresh list is in
      accts = [{ login: 'alpha', source: 'gh' }];
      const reported6 = [];
      const t6 = mk({ onAccounts: (l) => reported6.push(l.map((a) => a.login)) });
      let fired6 = 0; t6.onDidChangeTreeData(() => { fired6++; });
      assert.deepStrictEqual(await labels(undefined, t6), ['acme', 'alpha', 'beta']);
      await t6.bg;
      assert.strictEqual(fired6, 1);
      assert.deepStrictEqual(reported6, [['alpha', 'beta'], ['alpha']], 'the kept accounts, then the fresh ones');
      assert.deepStrictEqual(await labels(undefined, t6), ['acme', 'alpha']);
      assert.deepStrictEqual(createRepoCache(dir).getAccounts().accounts, accts);

      // a kept file that cannot be read counts as none: drawn after the fetch
      fs.writeFileSync(path.join(dir, 'accounts.json'), '{"accounts": [');
      fs.writeFileSync(path.join(dir, 'owners-alpha.json'), '{"pushed": [');
      net.length = 0;
      const t7 = mk();
      assert.deepStrictEqual(await labels(undefined, t7), ['acme', 'alpha']);
      assert.ok(net.some((c) => c[0] === 'list'), 'fetched to draw');
      assert.ok(!t7.bg, 'nothing kept was drawn: no background fetch');
    }
    // GitHub fails for an account's organizations alone (a limit, an outage), its repos read: that was taken for "in no
    // organization", in the tree and on disk, so one with no repo pushed lately went from the sidebar and stayed away at
    // the next start too (found 2026-12-23). The ones kept stand.
    {
      const dir = fs.mkdtempSync(path.join(tmp, 'orgs-'));
      let orgs = ['acme'], pushed = [R('alpha/notes')];
      const net = [];
      const client = {
        listOrgs: async () => { net.push('orgs'); if (orgs instanceof Error) throw orgs; return orgs; },
        listRepos: async ({ sort }) => { net.push(sort); return sort === 'pushed' ? pushed : []; },
      };
      const mk = () => make({ accounts: { list: async () => [{ login: 'alpha', source: 'gh' }] }, clientFor: () => client, cache: createRepoCache(dir) });
      const rows = async (t) => (await t.getChildren()).map((n) => t.getTreeItem(n)).map((i) => [i.label, i.iconPath.id, i.collapsibleState]);
      const kept = () => createRepoCache(dir).getOwners('alpha');
      const both = [['acme', 'organization', S.Expanded], ['alpha', 'account', S.Collapsed]], alone = [['alpha', 'account', S.Expanded]];
      assert.deepStrictEqual(await rows(mk()), both);
      for (const [name, error] of Object.entries({
        'a limit': new GitHubError('rate', 403, 'API rate limit exceeded'),
        'an outage': new GitHubError('other', 502, 'GitHub answered 502'),
        'no network': new GitHubError('other', 0, 'Could not reach GitHub: fetch failed'),
        'signed out': new GitHubError('auth', 401, 'Bad credentials'),
        'single sign-on': new GitHubError('sso', 403, 'Resource protected by organization SAML enforcement.'),
        'not an answer of GitHub\'s': new SyntaxError('Unexpected token \'<\''),
      })) {
        orgs = error;
        const t = mk(); let fired = 0; t.onDidChangeTreeData(() => { fired++; });
        assert.deepStrictEqual(await rows(t), both);
        await t.bg;
        assert.deepStrictEqual([await rows(t), fired], [both, 0], `${name}: the organization stays`);
        t.refresh();
        assert.deepStrictEqual(await rows(t), both, `${name}: after ⟳ too`);
        assert.deepStrictEqual(kept().orgs, ['acme'], `${name}: and on disk`);
      }
      // the repos read beside them are drawn all the same
      pushed = [R('alpha/notes'), R('alpha/new')];
      const t8 = mk();
      await t8.getChildren(); await t8.bg;
      assert.deepStrictEqual(await rows(t8), both);
      assert.deepStrictEqual(await labels(await ownerNode('alpha', t8), t8), ['notes', 'new', '...']);
      // the next answer is taken: another organization joined, then none left
      for (const [now, want] of [[['acme', 'umbrella'], ['acme', 'alpha', 'umbrella']], [[], ['alpha']]]) {
        orgs = now;
        const t = mk(); await t.getChildren(); await t.bg;
        assert.deepStrictEqual([await labels(undefined, t), kept().orgs], [want, now]);
      }
      // GitHub fails for an account beside it, which is then drawn from what was kept, so both are read again after each
      // drawing: the organizations this session has read of this one stand, not the ones kept when it started
      createRepoCache(dir).setOwners('beta', { pushed: [R('beta/tool')], orgs: [] });
      const down = { ...client, listRepos: async () => { throw new GitHubError('other', 502, 'GitHub answered 502'); } };
      const two = make({ accounts: { list: async () => [{ login: 'alpha', source: 'gh' }, { login: 'beta', source: 'gh' }] }, clientFor: (login) => (login === 'beta' ? down : client), cache: createRepoCache(dir) });
      orgs = ['acme'];
      await two.getChildren(); await two.bg;
      orgs = new GitHubError('rate', 403, 'API rate limit exceeded');
      for (const when of ['this session has read them', 'read again without an answer']) {
        assert.deepStrictEqual(await labels(undefined, two), ['acme', 'alpha', 'beta'], when);
        await two.bg;
      }

      // nothing kept yet: the owners come from the repos, and no answer is kept as one, so they are asked for again
      // before the next drawing, as at a first start
      fs.rmSync(dir, { recursive: true });
      orgs = new GitHubError('other', 502, 'GitHub answered 502');
      const t9 = mk();
      assert.deepStrictEqual([await rows(t9), kept()], [alone, undefined]);
      assert.deepStrictEqual(await labels(await ownerNode('alpha', t9), t9), ['notes', 'new', '...'], 'its repos, no error');
      orgs = ['acme'];
      t9.redraw();
      assert.deepStrictEqual(await rows(t9), both, 'the same window, drawn again');

      // a token without read:org (each of VS Code's own sign-ins) is refused them. That is an answer: none, kept as such,
      // so that a start still draws at once
      orgs = new GitHubError('other', 403, 'You need at least read:org scope or user scope to list your organizations.');
      t9.refresh();
      assert.deepStrictEqual([await rows(t9), kept().orgs], [alone, []]);
      net.length = 0;
      const t10 = mk();
      assert.deepStrictEqual([await rows(t10), net], [alone, []], 'drawn from what was kept, GitHub not waited for');
      await t10.bg;
    }
    console.log('TREE OK');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(1); });
