'use strict';
// Gannet: the GitHub repos your accounts can reach, as a tree. Wires the parts together and owns the commands.
const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createClient } = require('./github.js');
const { createAccounts, runProcess } = require('./accounts.js');
const { createRecent } = require('./recent.js');
const { createLocalRepos } = require('./localRepos.js');
const { createCheckout, ghHelper } = require('./checkout.js');
const { startTokenServer, writeShim, socketDir } = require('./tokenServer.js');
const { GannetFs, toUri } = require('./fsProvider.js');
const { GannetTree } = require('./tree.js');
const W = require('./workspaces.js');
const { createMachineState } = require('./machineState.js');
const { carryMachineState, repointCheckouts, repointOwnShim } = require('./standalone.js');
const { alive, expandHome, parseOrigin, originOf } = require('./localRepos.js');
const { GannetSidebar, PRS_SWITCH } = require('./sidebar.js');
const { createWaiting } = require('./waiting.js');
const { createRepoCache } = require('./repoCache.js');
const { createNewFolders, checkName, listFolders } = require('./newFolders.js');
const { createRepoPanels } = require('./repoPanel.js');
const { createAddedFolder } = require('./addedFolder.js');
const { createJoining } = require('./joining.js');
const { createBranchStore } = require('./branchStore.js');
const { createPullLists } = require('./pullLists.js');
const { createPageFiles, specOfPageFile, CURRENT } = require('./pageFiles.js');
const { holderFor } = require('./secretHide.js');
const { createCopiesOpen, clearOnce } = require('./copiesOpen.js');
const { createPermissionsPanels } = require('./permissionsPanel.js');
const { createSwitches } = require('./switches.js');
const D = require('./deleting.js');
const { createDeleteBox } = require('./deleteBox.js');
const { createGitAsker } = require('./gitAsk.js');
const { createGitWatcher } = require('./gitWatch.js');
const { createBehind } = require('./behind.js');

let state = null;

const settings = () => vscode.workspace.getConfiguration('repos');
const { carryOverSettings, settingKeys } = require('./settingsCarryOver.js');

const PENDING = 'gannet.pending';

const FRESH_MS = 8000;   // how long a fresh ask for the Connections page waits for a read of the accounts: below the root's 10 s (note 110, call 47)
const STOPPED = "Repos' GitHub rows.";
const NO_ACCOUNT = 'No GitHub account in gh or VS Code.';
// the worst state first, as the page's marks go: ✗ signedOut, refused, unreachable; ! throttled; ✓ connected
const WORST = ['signedOut', 'refused', 'unreachable', 'throttled', 'connected'];

async function activateWith(context, { run = runProcess, fetch = globalThis.fetch, home = os.homedir(), startServer = startTokenServer, extraDirectories = W.platformDirectories(process.platform), now = Date.now, copiesOpenDir, joinWaits } = {}) {
  const store = context.globalStorageUri.fsPath;
  // Gannet's settings became repos.*: each one set is copied over once (the old ones stay)
  carryOverSettings(vscode, context.globalState, { from: 'gannet', to: 'repos', keys: settingKeys(require('../package.json'), 'repos'), log: () => {} }).catch(() => {});
  const accounts = createAccounts({ vscode, run, hidden: () => settings().get('hiddenAccounts', []) });
  const clients = new Map();
  const clientFor = (login) => {
    if (!clients.has(login)) clients.set(login, createClient({ fetch, token: (refused) => accounts.token(login, refused) }));
    return clients.get(login);
  };
  try { carryMachineState(store); } catch (e) { /* the standalone's state is a nicety */ }
  const machine = createMachineState(path.join(store, 'machine.json'));
  const recent = createRecent(context.globalState, machine);   // a copy's pin is this machine's
  if (!machine.exists()) {   // 0.1.0 kept checkouts in globalState: carry them over; forgetMissing drops other machines'
    const old = context.globalState.get('gannet.local');
    if (old) await machine.update('gannet.local', old);
  }
  // 0.2.0's workspaces, and the checkout folder setting 0.3.0 retires, become the list of directories, once
  await W.migrate({ memento: machine, home, checkoutFolder: vscode.workspace.getConfiguration('gannet').get('checkoutFolder') });
  const local = createLocalRepos({ memento: machine, home });
  const workspaces = W.createWorkspaces({ memento: machine, home });
  const listed = () => workspaces.list().filter(W.exists);
  // every copy Repos remembers, with its repo and its account: a copy's path opens its repo's tab (note 710)
  const copies = () => [...local.all().entries()].flatMap(([repo, cs]) => (cs || []).filter((c) => c && typeof c.path === 'string').map((c) => ({ path: c.path, repo, login: c.login })));
  // one set of switches for the repo's tab (a copy's) and the workspace's tab: both ask the Agents part through it
  const switches = createSwitches({
    run: (...a) => vscode.commands.executeCommand(...a), listed, copies, tilde: (p) => W.tilde(p, home),
    label: (p) => W.labelOf(p, workspaces.list(), home), home,
  });
  const out = typeof vscode.window.createOutputChannel === 'function' ? vscode.window.createOutputChannel('Repos') : null;
  const log = (e) => { try { if (out) out.appendLine(`${(e && e.message) || e}`); } catch (_) { /* the channel is gone */ } };
  const secretUse = context.services ? context.services.use('secretValues') : undefined;
  if (secretUse) context.subscriptions.push(secretUse);
  const holder = holderFor(secretUse);
  // one list of the pages this window shows (each instance writes the whole file)
  const copiesOpen = createCopiesOpen({ part: 'repos', dir: copiesOpenDir || path.join(home, '.local', 'share', 'agentic-works', 'copies-open') });
  // the pages: ~/.cache/agentic-works/copies/repos/<owner>/<name>/; the two current files at the top of ~/.cache/agentic-works
  const sharedDir = path.join(home, '.cache', 'agentic-works');
  const pagesDir = path.join(sharedDir, 'copies', 'repos');
  const currentFiles = Object.values(CURRENT).map((n) => path.join(sharedDir, n));
  context.subscriptions.push({ dispose: () => { holder.releaseAll(); holder.dispose(); copiesOpen.dispose(); } });
  // how far each copy is behind GitHub, and the pull its ↓ runs (note 510, "The arrow that pulls"): one store for the
  // sidebar's rows and the repos' tabs
  const behind = createBehind({ run, clientFor, accounts, now, log });

  // The window's folders (joining.js, note 151). In a window on a workspace that has one, a repo checked out and a folder
  // made for one join by themselves, and what Repos keeps of the window goes on. In any other Repos adds one only when
  // asked to, with Add to Window: for a folder added, VS Code makes an untitled workspace of a window of one folder, and
  // opens it at every start from then on (Sean, 2026-12-31, of one that a checkout had made: "why do i have it? i killed
  // it earlier"; note 510, "Add to Window")
  const joining = createJoining({ vscode, context, log, waits: joinWaits });
  context.subscriptions.push(joining);
  const { inWindow, isFolder, join } = joining;   // joining is waited for by nobody: VS Code may have a question first
  /**
   * What Add to Window asks first of the folder `p`: what comes to the window besides the folder. One more folder of a
   * workspace is just added: no lines. Its first one loads the window again (addedFolder.js). So does the folder of a
   * window that is no workspace, which becomes one with no name, a new one to VS Code: a browser begins it with no tabs;
   * the app, over SSH too, keeps the tabs there, but not the chats', and opens it at every start from then on.
   */
  function addAsks(p) {
    const workspace = !!vscode.workspace.workspaceFile, empty = !(vscode.workspace.workspaceFolders || []).length;
    const web = vscode.env.uiKind === vscode.UIKind.Web;
    const lines = workspace ? (empty ? ['The window reloads, so chats that are working stop.'] : [])
      : web ? ['The window becomes an untitled workspace.', 'It reloads, and all its tabs and terminals close. Open its chats again from Sessions.']
        : ['The window becomes an untitled workspace, which VS Code opens at every start until you save or discard it.', 'It reloads, and the chats open in it close. Open them again from Sessions.'];
    return { title: `Add ${W.tilde(p, home)} to this window?`, lines };
  }
  const added = createAddedFolder({ vscode, context, log });
  const reloading = await added.take();
  /** The folder `p` into the window, after its others; one of its folders already is shown in the Explorer. */
  async function addToWindow(p) {
    const uri = vscode.Uri.file(p), all = () => vscode.workspace.workspaceFolders || [];
    if (isFolder(p)) { await vscode.commands.executeCommand('revealInExplorer', uri); return; }
    if (!addAsks(p).lines.length) {
      if (await joining.add(p)) return;
    } else {
      await added.leave([...all().map((f) => f.uri), uri]);
      if (vscode.workspace.updateWorkspaceFolders(all().length, 0, { uri })) return;
      await added.leave();
    }
    const again = await vscode.window.showInformationMessage(`VS Code did not add ${p} to this window.`, 'Add to Window');
    if (again) await addToWindow(p);
  }
  /** The folder `p` out of the window again, unless it is its first. It stays on the disk. */
  async function removeFromWindow(p) {
    if (await joining.remove(p)) return;
    const again = await vscode.window.showInformationMessage(`VS Code did not take ${p} out of this window.`, 'Remove from Window');
    if (again) await removeFromWindow(p);
  }

  // a repo's tab (note 520): made before the slow starts below, so a tab VS Code brings back gets its page sooner. Its
  // branch is read with this part's GitHub client and kept per repo under home, and the page it shows is written there
  // for the chat (note 521). The PR lists it reads are kept in this part's storage folder, so that a tab with none to
  // show draws the last one at once (note 520, "The PR list"). It pins a copy and checks the repo out again as the copy's
  // row did (note 510, "One button on a checked-out repo's row"), with the tree, which such a tab may be drawn before
  let tree = null, sidebar = null;
  const panels = createRepoPanels({
    vscode, extensionUri: context.extensionUri || vscode.Uri.file(context.extensionPath), workspaceState: context.workspaceState, local,
    clientFor, branches: createBranchStore({ file: path.join(home, '.config', 'agentic-works', 'repo-branches.json') }),
    pages: createPageFiles({ dir: pagesDir, currentDir: sharedDir }), lists: createPullLists({ dir: path.join(store, 'pull-lists') }), switches, holder, copiesOpen, log,
    rowActions: {
      pinned: (login, repo, dir) => (tree && tree.listedIn(login, repo) ? tree.pinnedCopies(login, repo).some((c) => c.path === dir) : undefined),
      pin: async (login, repo, dir, on) => { await (on ? tree.pin(login, repo, [dir]) : tree.unpin(login, repo, [dir])); tree.redraw(); },
      checkOut: (login, repo) => checkOut({ account: { login }, repo: tree.listedIn(login, repo) }),
      adding: (p) => (inWindow(p) ? null : addAsks(p)),
      addToWindow,
    },
    behind, services: context.services, reloading,
  });
  context.subscriptions.push(panels, behind);
  // Pages written before they were hidden go, once (the page files under copies/repos and the two current files; the
  // shared folder's other files are the other parts'); then the pages no window shows any more (a window that died with
  // tabs open), before any tab loads
  const pageFilesIn = (d, want) => { try { return fs.readdirSync(d).filter(want).map((n) => path.join(d, n)); } catch (_) { return []; } };
  const isPage = (n) => /^(?:pr-\d+|commit-[0-9a-f]+)\.md$/.test(n);
  const pageFolders = () => {
    const folders = [];
    for (const owner of pageFilesIn(pagesDir, (n) => !n.startsWith('.') && !n.endsWith('.md'))) {
      for (const repo of pageFilesIn(owner, (n) => !n.startsWith('.'))) folders.push(repo);
    }
    return folders;
  };
  const allPages = () => pageFolders().flatMap((d) => pageFilesIn(d, isPage));
  clearOnce(pagesDir, () => {
    try {
      for (const f of [...allPages(), ...currentFiles]) fs.rmSync(f, { force: true });
    } catch (e) { log(e); throw e; }
  });
  try { copiesOpen.sweep(allPages()); } catch (e) { log(e); }
  // a workspace's tab, which its line's gear opens (note 710); a copy's path opens its repo's tab instead
  const permissions = createPermissionsPanels({
    vscode, media: vscode.Uri.joinPath(context.extensionUri || vscode.Uri.file(context.extensionPath), 'media'), switches,
    openCopy: (c) => {
      // the account the sidebar lists the repo under, as a row's click would give, and GitHub's spelling of its name
      const listed = c && typeof c.repo === 'string' && tree ? tree.listedBy(c.repo) : null;
      return panels.openCopy(listed ? { path: c.path, repo: listed.fullName, login: listed.login } : c);
    },
    // its Delete, last in the tab, whose box is drawn there (Sean, 2026-12-13: "can we move the trash icon function
    // into the permissions panel?"): none for home or a folder holding it, which Delete refuses whatever is asked
    deleting: {
      can: (p) => !(home && D.within(path.resolve(home), path.resolve(p))),
      open: (p) => deleteBox.open({ path: p, at: 'w:' + p }),
      go: (token, name) => deleteBox.go(token, name),
      cancel: (token) => deleteBox.cancel(token),
      closed: (p) => { if (boxIn && boxIn.tab === p) deleteBox.cancel(boxIn.token); },   // its box goes with it
      resend: () => deleteBox.resend(),
    },
    reloading,
  });
  context.subscriptions.push(permissions);
  // once per machine, one with no directories yet starts with the folders that hold repos (/git on Linux, and those
  // under home), else home itself
  if (!machine.get('repos.directoriesDefaulted')) {
    if (!workspaces.list().length) for (const d of W.defaultDirectories({ home, extra: extraDirectories })) await workspaces.add(d);
    await machine.update('repos.directoriesDefaulted', true);
  }

  // after a restart (adding a workspace folder can cause one): drop half clones, forget deleted ones, find clones
  for (const f of listed()) local.cleanPartials(f);
  await local.forgetMissing();
  for (const f of listed()) await local.scan(f);

  // Pushing as a VS Code account needs this window to serve tokens, and a shim git can run. Without them (or on
  // Windows, where the helper cannot find the named pipe) such repos are checked out without a push account.
  let shim = '';
  let server = null;
  if (process.platform !== 'win32') {
    try {
      server = await startServer({ dir: store, token: (login) => accounts.token(login) });
      shim = writeShim({ dir: store, execPath: process.execPath, script: path.join(context.extensionPath, 'bin', 'gannet-credential.js'), socketDir: socketDir(store) });
    } catch (e) {
      shim = '';
    }
  }
  // repos the standalone Gannet checked out named its shim, gone with it: once, point those it knew of at this one
  if (shim && !machine.get('repos.checkoutsRepointed')) {
    try { await repointCheckouts({ run, local, shim }); await machine.update('repos.checkoutsRepointed', true); } catch (e) { /* tried again next start */ }
  }
  // this store's own old shim (the one an older version wrote beside the new one): its checkouts move to the new one, at each start, and it
  // goes once none names it and the older version that runs it is removed
  if (shim) {
    try { await repointOwnShim({ store, shim, local, run }); } catch (e) { /* tried again next start */ }
  }
  const helperCommand = (account) => {
    if ((account.source || accounts.sourceOf(account.login)) !== 'vscode') return ghHelper(account.login);
    if (shim) return `!"${shim}" ${account.login}`;
    vscode.window.showWarningMessage(`Repos cannot push as ${account.login} from this window; the repo uses your usual git sign-in. Add the account to gh to push as it.`);
    return '';
  };
  const checkout = createCheckout({ run, local, accounts, helperCommand, home });

  const newFolders = createNewFolders({ memento: machine });
  // The connection's answer for the Connections page (note 110): the accounts as last read, and the errors the tree met
  // with them. gannet.connection is a number raised whenever the answer's JSON differs from the last raised.
  const conn = { accounts: null, asOf: null, state: 'unchecked', since: now(), raisedFor: '', number: 0, queued: false };
  function connectionRow() {
    const accountRows = (conn.accounts || []).map((a) => {
      const p = tree && tree.problems.get(a.login);
      return p ? { login: a.login, via: a.source, state: p.state, reason: p.reason } : { login: a.login, via: a.source, state: 'connected' };
    });
    let state = 'unchecked', reason;
    if (conn.accounts !== null) {
      if (!accountRows.length) { state = 'signedOut'; reason = NO_ACCOUNT; } else {
        const worst = accountRows.reduce((w, a) => (WORST.indexOf(a.state) < WORST.indexOf(w.state) ? a : w));
        state = worst.state; reason = worst.reason;
      }
    }
    if (state !== conn.state) { conn.state = state; conn.since = now(); }
    const row = { id: 'github', state };
    if (accountRows.length) { row.who = accountRows.map((a) => a.login).join(', '); row.accounts = accountRows; }
    if (reason) row.reason = reason;
    if (state !== 'connected' && state !== 'unchecked') row.stopped = STOPPED;
    row.since = conn.since;
    if (conn.asOf !== null) row.asOf = conn.asOf;
    return row;
  }
  // asked after every change of what the row is made of; one raise for the changes of one tick
  function signalConnection() {
    if (conn.queued) return;
    conn.queued = true;
    Promise.resolve().then(async () => {
      conn.queued = false;
      const json = JSON.stringify(connectionRow());
      if (json === conn.raisedFor) return;
      conn.raisedFor = json;
      await vscode.commands.executeCommand('setContext', 'gannet.connection', ++conn.number);
      if (sidebar) await sidebar.update();   // the link in the GitHub section shows, or goes
    }).catch((e) => log(e));
  }
  const noteAccounts = (list) => { conn.accounts = list; conn.asOf = now(); signalConnection(); };
  /** The accounts read again; the tree's errors stay as they are until it reads them again. */
  const readAccounts = async () => { noteAccounts(await accounts.list()); };
  /** The answer to gannet.connectionState: { fresh: true } reads the accounts again, up to 8 s; a plain ask answers from the
   *  last read, and reads once if there was none. Never throws. */
  async function connectionState(opts) {
    try {
      if ((opts && opts.fresh === true) || conn.accounts === null) {
        let timer;
        await Promise.race([readAccounts(), new Promise((r) => { timer = setTimeout(r, FRESH_MS); })]).finally(() => clearTimeout(timer));
      }
      return { rows: [connectionRow()] };
    } catch (e) { log(e); return { rows: [{ id: 'github', state: 'unchecked' }] }; }
  }
  const lost = () => { const r = connectionRow(); return r.state !== 'connected' && r.state !== 'unchecked'; };

  const deleteRoots = () => [...workspaces.list(), ...[...local.all().values()].flat().map((c) => c.path), ...newFolders.list().map((r) => r.path)];
  // one git run per checkout gives its colours and its workspace line's "N changed" (note 510); the sidebar asks for
  // the checkouts its rows show
  const git = createGitAsker({ run, log });
  tree = new GannetTree({ vscode, accounts, clientFor, recent, onAccounts: noteAccounts, onProblem: signalConnection, local, cache: createRepoCache(store), workspaces, home, newFolders, hiddenOwners: () => settings().get('hiddenOwners', []), hiddenAccounts: () => settings().get('hiddenAccounts', []),
    countOf: (dir) => { const m = git.last(dir); return m ? m.count : null; }, windowPlace: joining.placeOf });
  // a copy added, removed, moved or pinned changes what a repo's tab may show: its header and its Permissions page look
  // again; a tab drawn before the tree was there does now
  context.subscriptions.push(tree.onDidChangeTreeData(() => panels.recheck()));
  panels.recheck();
  const gfs = new GannetFs({ vscode, clientFor, accounts });
  sidebar = new GannetSidebar({ vscode, tree, workspaces, home, extensionUri: context.extensionUri || vscode.Uri.file(context.extensionPath), checkName: (dir, name) => nameCheck(dir, name), listFolders: (dir) => listFolders(dir, newFolders.list()), lost, run, git, services: context.services,
    // the checkouts with a row open, watched while the sidebar shows; what git's last answer lists as ignored asks
    // nothing when it changes (note 510)
    watch: (onChange) => createGitWatcher({ vscode, onChange, answerOf: (root) => git.last(root) }),
    behind,
    log,   // a redraw of the git colours that failed: a bug, to the Repos output channel as the asker's are
    // what Rename… may act on (renaming.js): Delete's roots, and what Repos lists and the window has open
    rules: () => ({
      roots: deleteRoots(), home, keep: [__dirname, process.execPath],
      known: { copies: [...local.all().values()].flat().map((c) => c.path), newFolders: newFolders.list().map((r) => r.path), workspaces: workspaces.list(), windowFolders: joining.paths() },
    }),
    renameFile: async (from, to) => {
      try {
        const edit = new vscode.WorkspaceEdit();
        edit.renameFile(vscode.Uri.file(from), vscode.Uri.file(to), { overwrite: false });
        return (await vscode.workspace.applyEdit(edit)) === true;
      } catch { return false; }
    } });
  // Needs you and Review requests (note 512): what the PRs part says waits on him. The cat's count is a hidden, always
  // empty tree view's, so it shows before the sidebar is ever opened, as Email's and Jira's do
  const badgeView = vscode.window.createTreeView('gannet.badge', { treeDataProvider: { getChildren: () => [], getTreeItem: (e) => e } });
  const waiting = sidebar.waiting = createWaiting({ vscode, badge: badgeView, post: (m) => sidebar.post(m), isOn: () => sidebar.features().prs, copyOf: (repo) => (local.checkoutsOf(repo)[0] || {}).path });
  context.subscriptions.push(badgeView);
  const refreshAll = () => { tree.redraw(); sidebar.refreshWorkspaces(); };   // only ⟳ reads the repo lists again
  // Delete…'s box is drawn under its line: a row's in the Repos view, a workspace's own (w:<path>, no rows) in that
  // workspace's tab (note 710). One box at a time: the place it was drawn in hears when it moves or closes.
  let boxIn = null;   // where the box is drawn: { token, tab }, tab the workspace's path, or null for the Repos view
  const drawBox = (tab, box) => (tab === null ? sidebar.post({ type: 'deleteBox', box }) : permissions.postBox(tab, box));
  const postBox = (box) => {
    const now = box ? { token: box.token, tab: !box.rows && typeof box.at === 'string' && box.at.startsWith('w:') ? box.at.slice(2) : null } : null;
    if (boxIn && (!now || now.tab !== boxIn.tab)) drawBox(boxIn.tab, null);
    if (now) drawBox(now.tab, box);
    boxIn = now;
  };
  const deleteBox = createDeleteBox({
    run, home, keep: [__dirname, process.execPath], remove: removeOne, tidy: tidyAfter,
    workspaces: () => workspaces.list(),
    // where Delete… may act: the listed directories, and every copy and new folder Repos remembers, wherever it is
    roots: deleteRoots,
    remote: () => (vscode.env.remoteName ? os.hostname() : null),
    unsaved: () => (vscode.workspace.textDocuments || []).filter((d) => d.isDirty && d.uri.scheme === 'file').map((d) => d.uri.fsPath),
    gone: (token, ids) => {
      sidebar.post({ type: 'deleted', token, ids });
      if (ids.length && boxIn && boxIn.token === token && boxIn.tab !== null) permissions.close(boxIn.tab);   // the workspace's folder went: its tab closes
    },
    post: postBox,
  });
  sidebar.deleteBox = deleteBox;
  if (out) context.subscriptions.push(out);
  state = { accounts, recent, local, tree, server, checkout, workspaces, sidebar, panels };

  const pickFolder = async (title, openLabel = 'Check out here') => {
    const r = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, canSelectMany: false, openLabel, title });
    return r && r[0] ? r[0].fsPath : undefined;
  };

  // shown in VS Code's Explorer when inside the window's folders; else the OS file manager, which a remote window lacks
  const reveal = async (p) => {
    if (inWindow(p)) return vscode.commands.executeCommand('revealInExplorer', vscode.Uri.file(p));
    if (!vscode.env.remoteName) return vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(p));
    vscode.window.showInformationMessage(`${p} is not in this window; Add to Window to see it in the Explorer.`);
  };

  // a workspace is a folder that holds repos, never a repo, so nothing is ever cloned inside one
  const isRepo = (f) => {
    if (!W.isGitRepo(f)) return false;
    vscode.window.showErrorMessage(`Repos: ${f} is a git repo; add the folder that holds your repos.`);
    return true;
  };

  /** Where Check out puts a repo: asked when there is no workspace, several, or a copy already. */
  async function whereTo(repo) {
    const live = listed();
    const copies = local.checkoutsOf(repo.fullName);
    if (!live.length) {
      const gh = path.join(home, 'github');
      const pick = await vscode.window.showQuickPick([
        { label: '~/github', description: W.exists(gh) ? undefined : 'will be created', dir: gh },
        { label: 'Choose a folder…', choose: true },
      ], { title: 'Where should Repos check out repos?' });
      if (!pick) return undefined;
      const dir = pick.choose ? await pickFolder('Where Repos checks out repos', 'Use this folder') : pick.dir;
      if (!dir || isRepo(dir)) return undefined;
      fs.mkdirSync(dir, { recursive: true });
      await workspaces.add(dir);
      sidebar.refreshWorkspaces();
      return dir;
    }
    if (live.length === 1 && !copies.length) return live[0];
    const wf = joining.paths();
    const items = live.map((w, i) => ({ w, i, n: wf.filter((d) => D.within(d, w)).length }))
      .sort((a, b) => (b.n - a.n) || (a.i - b.i))
      .map(({ w }) => {
        const here = copies.filter((c) => W.workspaceOf(c.path, live) === w).map((c) => path.basename(c.path));
        return { label: W.tilde(w, home), description: here.length ? `has ${here.join(', ')}` : undefined, dir: w };
      });
    if (copies.length) items.push({ label: 'Other folder…', other: true });
    const pick = await vscode.window.showQuickPick(items, { title: `Check out ${repo.fullName} to…` });
    if (!pick) return undefined;
    return pick.other ? pickFolder(`Check out ${repo.fullName} to…`) : pick.dir;
  }

  // checkouts under way, kept so one cut off by an extension restart is resumed on the next start
  const pending = () => machine.get(PENDING, []) || [];
  const setPending = (list) => machine.update(PENDING, list);
  let seq = 0;
  const newId = () => `${process.pid}-${Date.now()}-${++seq}`;

  // `window`: the workspace whose window the new copy joins, the one it was asked for in
  async function doCheckout(node, folder, { target = null, id = null, window = joining.window() } = {}) {
    if (!node || !node.repo) return;
    const { repo, account } = node;
    const job = { id: id || newId(), repo, account, folder, target, window, pid: process.pid };   // the process doing it
    await setPending([...pending().filter((j) => j.id !== job.id), job]);
    try {
      const onTarget = (t) => setPending(pending().map((j) => (j.id === job.id ? { ...j, target: t } : j)));
      const res = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Checking out ${repo.fullName}`, cancellable: true },
        (progress, token) => checkout.checkout({ repo, account, folder, target, onTarget, token, onProgress: (line) => progress.report({ message: line }) }));
      await tree.pin(account.login, repo.fullName, [res.path]);   // the new copy; any other stays as it was
      sidebar.gitAfter([res.path]);   // a checkout holding the new copy is asked again
      refreshAll();
      join(res.path, window);
    } catch (e) {
      if (e && e.message === 'cancelled') return;
      if (e && e.kind === 'auth') accounts.forget(account.login);
      vscode.window.showErrorMessage(`Repos: could not check out ${repo.fullName}: ${e && e.message ? e.message : e}`);
    } finally {
      await setPending(pending().filter((j) => j.id !== job.id));
    }
  }

  /** Check Out, from a repo's row, its menu or its tab: into the folder whereTo says, if any. */
  async function checkOut(node) {
    const dir = await whereTo(node.repo);
    if (dir) await doCheckout(node, dir);
  }

  /** The one checkout a command acts on: a checkout node's, or the only one a repo row stands for. */
  const oneCheckout = (node) => {
    if (!node) return null;
    if (node.kind === 'checkout') return node.checkout;
    if (node.kind === 'newFolder') return { path: node.rec.path };
    const copies = node.repo ? tree.copiesOf(node) : [];
    return copies.length === 1 ? copies[0] : null;
  };
  /** What a pin of a row in `place` moves: a copy row's copy, a repo row's copies (none: the repo as a whole); null
   *  for any other row, or a row of the other place. */
  const pinPaths = (node, place) => {
    if (!node || !node.account || !node.repo || node.place !== place) return null;
    if (node.kind === 'checkout') return node.checkout && node.checkout.path ? [node.checkout.path] : null;
    return node.kind === 'repo' ? tree.copiesOf(node).map((c) => c.path) : null;
  };
  async function addWorkspace() {
    const f = await pickFolder('Add a folder Repos checks repos out into', 'Add');
    if (!f) return;
    if (isRepo(f)) return;
    await workspaces.add(f);
    local.cleanPartials(f);
    await local.scan(f);
    refreshAll();
  }

  // a folder not on GitHub yet: Gannet records which owner row it sits under; it never runs git in it
  const recorded = (p) => newFolders.list().some((r) => r.path === p);
  const nameCheck = (dir, name) => {
    const c = checkName(dir, name);
    if (c.ok && c.adopt && recorded(path.join(dir, name))) return { ok: false, message: `${name} is already under an owner.` };
    return c;
  };
  async function pickOwner(title, except = null) {
    const items = (await tree.owners())
      .filter((o) => !(except && o.owner.toLowerCase() === except.owner.toLowerCase() && o.account.login === except.account))
      .map((o) => ({ label: o.owner, description: o.own ? undefined : `via ${o.account.login}`, o }));
    const pick = await vscode.window.showQuickPick(items, { title });
    return pick ? { owner: pick.o.owner, account: pick.o.account.login } : null;
  }
  async function newFolder(node) {
    const dir = node && node.path;
    if (!dir) return;
    // the sidebar names it in place; with no name (a caller other than the page) it asks in an input box
    const name = typeof node.name === 'string' ? node.name : await vscode.window.showInputBox({
      title: `New folder in ${W.tilde(dir, home)}`, prompt: 'A folder for a repo not on GitHub yet',
      validateInput: (v) => { const c = nameCheck(dir, v); return !c.ok ? c.message : c.adopt ? `${v} exists: it will be put under an owner` : null; },
    });
    if (name === undefined) return;
    const c = nameCheck(dir, name);
    if (!c.ok) { vscode.window.showErrorMessage(`Repos: ${c.message}`); return; }   // e.g. taken since it was checked
    const p = path.join(dir, name);
    const to = node.owner && node.account ? { owner: node.owner, account: node.account } : await pickOwner(`Put ${name} under…`);   // picked in place
    if (!to) return;
    if (!c.adopt) {
      try { fs.mkdirSync(p); } catch (e) { vscode.window.showErrorMessage(`Repos: could not create ${p}: ${e.message}`); return; }
    }
    await newFolders.add({ path: p, ...to });
    tree.redraw();
    join(p, joining.window());
  }

  // a folder already there, picked from New Folder…'s list: a clone of a repo an account lists goes into its owner's
  // Recent when it is not shown there (Sean, 2026-12-01: "if an existing folder is chosen and if the folder is not
  // already pinned, pin it"). One recorded under an owner is first under it already; a plain one is put under an owner
  // by the name box's own owner pick, as before.
  async function pinFolder(node) {
    const p = node && node.path;
    if (!p) return;
    const full = parseOrigin(originOf(p));
    if (!full || recorded(p)) return;
    const listed = tree.listedBy(full);
    if (!listed) {
      vscode.window.showInformationMessage(`Repos: ${path.basename(p)} is a clone of ${full}, which none of your accounts lists.`);
      return;
    }
    // a copy of the repo (one cloned in a terminal since the last scan, too); shown already: pinned, in its repo's
    // Recent row; else pinned, and the repo used
    if (!local.checkoutsOf(full).some((c) => c.path === p)) await local.remember(full, { path: p });
    const shown = (await tree.inRecent(listed.login, listed.fullName)) && tree.pinnedCopies(listed.login, listed.fullName).some((c) => c.path === p);
    if (!shown) await tree.pin(listed.login, listed.fullName, [p]);
    tree.redraw();
  }

  // Delete… on a workspace's tree (Sean, 2026-12-01: "on each node, we can add delete that deletes the folder/file").
  // It asks in a box in the Repos view, right under the row it is about (Sean, 2026-12-02; deleteBox.js), which says
  // whether it goes to the Trash or for good (a remote window has no trash) and names the repos inside with work on no
  // remote as git answers. Refused outside the listed directories, on the home folder or one holding it, and on one
  // holding this VS Code: the box says so. A workspace's own Delete is in its tab (note 710), not here.
  // `arg`: { nodeId } (a row's menu or bin: the rows selected with it), or { ids, at } (the page's own: the rows, and
  // the row the box goes under). Rows name paths on this side only.
  function deletePath(arg) {
    const named = arg && (Array.isArray(arg.ids) ? { ids: arg.ids, at: arg.at } : typeof arg.nodeId === 'string' ? { ids: sidebar.selectionWith(arg.nodeId), at: arg.nodeId } : null);
    if (!named) { vscode.window.showErrorMessage("Repos: can't delete: no row named."); return; }   // no line to put a box under
    if (typeof named.at !== 'string') return;
    const rows = sidebar.rowsFor(named.ids);
    if (!rows) return;   // not in the tree drawn: it is being drawn again
    if (rows.refused) deleteBox.open({ at: named.at, refused: rows.refused });
    else deleteBox.open({ paths: rows.items.map((r) => r.path), ids: rows.items.map((r) => r.id), stays: rows.items.filter((r) => r.stays).map((r) => r.id), at: named.at });
  }

  // Add to Chat on a workspace's folder or file (2026-12-03; note 223): its path to the Agents part's chat tab
  // used last, through perch.addToChat, with its workspace as the folder for a new tab when none is open (the Agents
  // part looks for the file's repo first). `arg`: a row's context, { nodeId }. Without the part: a word, nothing else.
  async function addToChat(arg) {
    const node = arg && arg.nodeId ? sidebar.resolve(arg) : null;
    if (!node || node.kind !== 'disk' || !node.ws || typeof node.path !== 'string') return;
    let has = false; try { has = (await vscode.commands.getCommands(true)).includes('perch.addToChat'); } catch (_) { /* no list: no part */ }
    if (!has) { vscode.window.showInformationMessage('Repos: Add to Chat needs the Agents part, which is off or not installed.'); return; }
    const ws = workspaces.list().find((w) => D.within(path.resolve(node.path), path.resolve(w)));
    try { await vscode.commands.executeCommand('perch.addToChat', Object.assign({ paths: [node.path] }, ws ? { dir: ws } : {})); } catch (e) { log(e); }
  }

  // Delete, from the box: to the Trash, or for good on a remote host, as the box said. Throws what went wrong, for the
  // box to say.
  async function removeOne(p, { forGood }) {
    if (forGood) await fs.promises.rm(p, { recursive: true, force: false });
    else await vscode.workspace.fs.delete(vscode.Uri.file(p), { recursive: true, useTrash: true });
  }

  // After the box's last word: what Repos kept about the paths that went goes with them, in this order: the list's
  // entry, the new folders' records, Recent for a repo with no copy left, the copies' records, git's answers for the
  // checkouts that went (and an ask for those that held what went), the tree, and last the window's folders that were
  // in them. A step that throws is logged; the rest run.
  async function tidyAfter(paths) {
    const at = (x) => paths.some((p) => D.within(path.resolve(x), p));
    const step = async (fn) => { try { await fn(); } catch (e) { log(e); } };
    // every listed workspace that is one of the paths that went, as the only path or one of several rows
    for (const w of workspaces.list()) if (paths.some((p) => path.resolve(p) === path.resolve(w))) await step(() => workspaces.remove(w));
    for (const r of newFolders.list()) if (at(r.path)) await step(() => newFolders.forget(r.path));
    for (const [key, copies] of local.all()) {
      if (!copies.some((c) => at(c.path)) || local.checkoutsOf(key).length) continue;
      await step(async () => { const listed = tree.listedBy(key); if (listed) await recent.touch(listed.login, listed.fullName); });
    }
    await step(() => local.forgetMissing());
    await step(() => sidebar.gitAfter(paths));
    await step(() => refreshAll());
    await step(() => joining.takeOut(at));
  }

  const commands = {
    'gannet.refresh': async () => {
      accounts.forgetAll();
      for (const f of listed()) { local.cleanPartials(f); await local.scan(f); }   // clones made by hand since start
      sidebar.gitRefresh();   // git's waits end: each checkout listed after it is asked at once
      tree.refresh();
      joining.sweep().catch(log);
      // the folders on top are the PRs part's reading
      if (sidebar.features().prs) Promise.resolve(vscode.commands.executeCommand('kestrel.refresh')).catch(() => { /* it isn't running */ });
    },
    'gannet.newFolder': newFolder,
    'gannet.pinFolder': pinFolder,
    'gannet.delete': deletePath,
    'gannet.rename': (arg) => { if (arg && typeof arg.nodeId === 'string') sidebar.openRename(arg.nodeId); },
    'gannet.deleteLocalCopy': deletePath,
    'gannet.addToChat': addToChat,
    'gannet.moveNewFolder': async (node, target) => {
      if (!node || node.kind !== 'newFolder') return;
      const to = target && target.kind === 'owner' && target.owner && target.account
        ? { owner: target.owner, account: target.account.login }
        : await pickOwner(`Move ${path.basename(node.rec.path)} to…`, { owner: node.owner, account: node.account.login });
      if (!to) return;
      await newFolders.move(node.rec.path, to);
      tree.redraw();
    },
    'gannet.forgetNewFolder': async (node) => {
      if (!node || node.kind !== 'newFolder') return;
      await newFolders.forget(node.rec.path);   // the folder stays on disk
      tree.redraw();
    },
    // gh signs another account in, on the Connections page, so that the PRs tab has it too (note 110, "GitHub accounts");
    // with no gh that can hold it, or no such page, VS Code does, and Repos alone has it
    'gannet.addAccount': async () => {
      if (await accounts.canAddToGh() && await sidebar.openConnections({ add: true })) return;
      const a = await accounts.addVsCodeAccount();
      if (a) tree.redraw();
    },
    'gannet.signIn': async () => { await accounts.addVsCodeAccount(); tree.redraw(); },
    'gannet.hideAccount': async (node) => {
      if (!node || !node.account) return;
      const hidden = settings().get('hiddenAccounts', []) || [];
      if (!hidden.includes(node.account.login)) await settings().update('hiddenAccounts', [...hidden, node.account.login], vscode.ConfigurationTarget.Global);
    },
    'gannet.hideOwner': async (node) => {
      if (!node || node.kind !== 'owner' || node.own || !node.owner) return;
      const hidden = settings().get('hiddenOwners', []) || [];
      if (hidden.some((o) => String(o).toLowerCase() === node.owner.toLowerCase())) return;
      await settings().update('hiddenOwners', [...hidden, node.owner], vscode.ConfigurationTarget.Global);
    },
    // a repo between Recent and All repos: its pin button, or a drop; the redraw shows it moved. A copy row's pin moves
    // that copy, a repo row's the copies it stands for, or the repo as a whole when none is here (2026-12-05)
    'gannet.addToRecent': async (node) => {
      const paths = pinPaths(node, 'all');
      if (paths) { await tree.pin(node.account.login, node.repo.fullName, paths); tree.redraw(); }
    },
    'gannet.removeFromRecent': async (node) => {
      const paths = pinPaths(node, 'recent');
      if (paths) { await tree.unpin(node.account.login, node.repo.fullName, paths); tree.redraw(); }
    },
    // the Hidden row's eye: out of the setting again (any case); the config change redraws
    'gannet.showOwner': async (node) => {
      if (!node || node.kind !== 'hiddenOwner') return;
      const hidden = settings().get('hiddenOwners', []) || [];
      const left = hidden.filter((o) => String(o).toLowerCase() !== node.owner.toLowerCase());
      if (left.length !== hidden.length) await settings().update('hiddenOwners', left, vscode.ConfigurationTarget.Global);
    },
    'gannet.showAccount': async (node) => {
      if (!node || node.kind !== 'hiddenAccount') return;
      const hidden = settings().get('hiddenAccounts', []) || [];
      const left = hidden.filter((l) => l !== node.login);
      if (left.length !== hidden.length) await settings().update('hiddenAccounts', left, vscode.ConfigurationTarget.Global);
    },
    'gannet.checkout': async (node) => { if (node && node.repo) await checkOut(node); },
    'gannet.checkoutTo': async (node) => {
      if (!node || !node.repo) return;
      const f = await pickFolder(`Check out ${node.repo.fullName} to…`);
      if (f) await doCheckout(node, f);
    },
    'gannet.openOnGitHub': (node) => {
      const url = node && (node.repo ? node.repo.htmlUrl : node.fullName && `https://github.com/${node.fullName}`);
      return url && vscode.env.openExternal(vscode.Uri.parse(url));
    },
    'gannet.revealLocal': async (node) => { const c = oneCheckout(node); if (c) await reveal(c.path); },
    'gannet.addWorkspace': addWorkspace,
    'gannet.removeWorkspace': async (node) => { if (node && node.path) { await workspaces.remove(node.path); refreshAll(); } },
    'gannet.revealWorkspace': async (node) => {
      if (!node || !node.path) return;
      if (inWindow(node.path)) await vscode.commands.executeCommand('revealInExplorer', vscode.Uri.file(node.path));
      else if (!vscode.env.remoteName) await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(node.path));
    },
    // Add to Window, from a row's menu: asked in the box under the row first, when VS Code does more than add the folder
    'gannet.addToWorkspace': async (arg) => {
      const c = oneCheckout(sidebar.resolve(arg));
      if (!c) return;
      const asks = addAsks(c.path);
      if (isFolder(c.path) || !asks.lines.length) await addToWindow(c.path);
      else deleteBox.ask({ at: arg.nodeId, ...asks, yes: 'Add to Window', does: () => addToWindow(c.path) });
    },
    'gannet.removeFromWindow': async (node) => { const c = oneCheckout(node); if (c) await removeFromWindow(c.path); },
    'gannet.pushAs': async (node) => {
      const c = oneCheckout(node);
      if (!c || !node.account || !node.repo) return;
      const { account, repo } = node;
      try {
        await checkout.configurePush(c.path, account.login, helperCommand(account));
        await local.remember(repo.fullName, { path: c.path, login: account.login, byGannet: c.byGannet });
        refreshAll();
        vscode.window.showInformationMessage(`${repo.fullName} at ${c.path} now pushes as ${account.login}.`);
      } catch (e) { vscode.window.showErrorMessage(`Repos: ${e.message}`); }
    },
    'gannet.openFile': async (node) => {
      if (!node || !node.entry) return;
      if (node.entry.size > 10 * 1024 * 1024) {
        const pick = await vscode.window.showInformationMessage('This file is over 10 MB.', 'Open on GitHub');
        if (pick === 'Open on GitHub') await vscode.env.openExternal(vscode.Uri.parse(node.entry.htmlUrl));
        return;
      }
      await vscode.commands.executeCommand('vscode.open', toUri(vscode, node.account.login, node.repo.owner, node.repo.name, node.entry.path));
    },
    'gannet.openUrl': (url) => url && vscode.env.openExternal(vscode.Uri.parse(String(url))),
    // for the repo line's button and the PRs part: { repo, account?, number?, copy?, view? }, checked by the
    // panels; the account is needed except for Permissions
    'gannet.openRepoPanel': (spec) => panels.open(spec),
    // for the Agents part: the file of the repo tab's page in front, { path, label }, or null
    'gannet.activeRepoPageFile': () => panels.activePageFile(),
    // for the Agents part (note 224, *A tab that read an item*): the Open chat spec of the commit or PR a page's file
    // under ~/.cache/agentic-works/copies/repos holds, or one of the two current files at the top of ~/.cache/agentic-works,
    // as its Ask would send it; null for any other file. Only its head is read
    'gannet.itemChatOfFile': (file) => {
      if (typeof file !== 'string' || !file) return null;
      const abs = path.resolve(file), rel = path.relative(pagesDir, abs);
      const page = !!rel && !rel.startsWith('..') && !path.isAbsolute(rel) && abs.endsWith('.md');
      if (!page && !currentFiles.includes(abs)) return null;
      try {
        const fd = fs.openSync(abs, 'r');
        try { const b = Buffer.alloc(4096); return specOfPageFile(b.toString('utf8', 0, fs.readSync(fd, b, 0, b.length, 0))); } finally { fs.closeSync(fd); }
      } catch (_) { return null; }
    },
    // for the PRs part: what waits on him is no longer what it last said
    'gannet.waitingChanged': () => waiting.ask(),
    // and who is asked to review a PR has changed in its panel: { repo, number }, checked by the panels
    'gannet.pullChanged': (spec) => panels.pullChanged(spec),
    // the listed workspaces that exist, for the Agents part; and the gear's tab: { path }, checked by the panels
    'gannet.workspaces': () => listed(),
    'gannet.openPermissions': (spec) => permissions.open(spec),
    // every copy Repos remembers, { path, repo }; and the title bar's shield: the central tab, the Agents part's, for
    // this window, also where a tab in front shows a chat of another window
    'gannet.copies': () => copies().map(({ path, repo }) => ({ path, repo })),
    'gannet.openCentralPermissions': () => vscode.commands.executeCommand('perch.permissions.open', { own: true }),
  };

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(GannetSidebar.viewType, toldSideBar(context, GannetSidebar.viewType, sidebar)),
    sidebar,
    git,
    vscode.workspace.registerFileSystemProvider('gannet', gfs, { isReadonly: true, isCaseSensitive: true }),
    // a command run from a row's right-click menu gets the row's context; it names the node
    ...Object.entries(commands).map(([id, fn]) => vscode.commands.registerCommand(id, NODE_COMMANDS.has(id) ? (arg, ...rest) => fn(sidebar.resolve(arg) || arg, ...rest) : fn)),
    accounts.onDidChange(() => { tree.redraw(); readAccounts().catch((e) => log(e)); }),
    // for the Connections page in Agentic Works: one row, never throwing; not in the manifest, so not in the palette
    vscode.commands.registerCommand('gannet.connectionState', (opts) => connectionState(opts)),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('repos')) refreshAll(); }),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration(PRS_SWITCH)) waiting.ask().catch((err) => log(err)); }),
    vscode.workspace.onDidChangeWorkspaceFolders(refreshAll),   // the rows' menus and, as the tree changes, the tabs' Add to Window
    { dispose: () => { if (server) server.close(); } },
  );

  waiting.ask().catch((e) => log(e));   // the PRs part may have started first
  joining.sweep().catch(log);   // folders that went while the window was closed

  // resume checkouts an extension restart cut off, one after another, without holding up activation
  state.resumed = (async () => {
    // 0.2.0's jobs had no id or target; its clone went to <folder>/<repo>, so look there first, and never clone twice.
    // Those of before note 151 don't say whose window they were asked for in: they join none
    await setPending(pending().map((j) => (j.id ? j : {
      ...j, id: newId(), target: j.target || (j.folder && j.repo ? path.join(path.resolve(expandHome(j.folder, home)), j.repo.name) : null),
    })));
    for (const job of pending().filter((j) => !(j.pid && alive(j.pid)))) {
      await doCheckout({ kind: 'repo', repo: job.repo, account: job.account }, job.folder, { target: job.target || null, id: job.id, window: job.window || '' });
    }
  })();
}

// gannet.delete, gannet.deleteLocalCopy, gannet.rename, gannet.addToWorkspace and gannet.addToChat are not here: they name
// the row themselves (the box goes under it; a path of a workspace's tree only)
const NODE_COMMANDS = new Set(['gannet.checkout', 'gannet.checkoutTo', 'gannet.openOnGitHub', 'gannet.revealLocal', 'gannet.removeFromWindow', 'gannet.pushAs', 'gannet.hideAccount', 'gannet.hideOwner', 'gannet.signIn', 'gannet.moveNewFolder', 'gannet.forgetNewFolder', 'gannet.showOwner', 'gannet.showAccount', 'gannet.addToRecent', 'gannet.removeFromRecent']);

function activate(context) { return activateWith(context); }

async function deactivate() {
  if (state && state.server) await state.server.close();
  state = null;
}

/** Asked by a host that switches the part off while the window stays open (Agentic Works), just before it does: the
 *  part never says no, and the stop then closes the repos' tabs instead of leaving them with no host. */
async function confirmStop() {
  if (state && state.panels) state.panels.switchOff();
  return true;
}

// the side bar's view at a start (note 101): the view tells Agentic Works when it shows or hides
const { toldSideBar } = require('./sideBarTell');

module.exports = { activate, activateWith, deactivate, confirmStop, _state: () => state };
