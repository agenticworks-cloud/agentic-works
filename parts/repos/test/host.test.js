'use strict';
// The extension as VS Code runs it: what activation registers and cleans up, and what each command does.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const childProcess = require('child_process');
const { fakeVscode, installVscode, makeMemento, Uri } = require('./stubs.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gannet-host-'));
const sh = (cmd, cwd) => childProcess.execSync(cmd, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).toString();
const manifest = require('../package.json');
// what Gannet keeps per machine lives in a file in its storage folder (on the remote under Remote-SSH), not globalState
const machineFile = (c) => path.join(c.globalStorageUri.fsPath, 'machine.json');
const machine = (c) => { try { return JSON.parse(fs.readFileSync(machineFile(c), 'utf8')); } catch { return {}; } };
const seed = (c, k, v) => { const m = machine(c); m[k] = v; fs.mkdirSync(path.dirname(machineFile(c)), { recursive: true }); fs.writeFileSync(machineFile(c), JSON.stringify(m)); return c; };

(async () => {
  try {
    const home = path.join(tmp, 'home');
    const folder = path.join(home, 'github');
    fs.mkdirSync(path.join(folder, 'left.gannet-partial'), { recursive: true });   // cut off by a restart
    const src = path.join(tmp, 'src');
    fs.mkdirSync(src);
    sh('git init -q -b main && echo hi > a.txt && git add a.txt && git commit -qm one', src);
    const bare = path.join(tmp, 'perch.git');
    sh(`git clone -q --bare "${src}" "${bare}"`, tmp);

    fs.mkdirSync(path.join(tmp, 'ws', '.git'), { recursive: true });   // one repo opened alone: not a workspace
    const opts = { folders: [path.join(tmp, 'ws')], openDialog: [path.join(tmp, 'picked')] };
    const vscode = fakeVscode(opts);
    installVscode(vscode);
    const { runProcess } = require('../src/accounts.js');
    const run = async (cmd, args) => {
      if (cmd === 'gh' && args.join(' ') === 'auth status --hostname github.com') return { code: 0, stdout: 'Logged in to github.com account seanahn (keyring)\n', stderr: '' };
      if (cmd === 'gh' && args[1] === 'token') return { code: 0, stdout: 'gho_test\n', stderr: '' };
      return runProcess(cmd, args);
    };
    const fetch = async () => ({ status: 200, ok: true, headers: { get: () => null }, json: async () => [] });
    const ext = require('../src/extension.js');
    // never this machine's own /git: a test that wants extra directories passes them
    const activateWith = ext.activateWith;
    ext.activateWith = (c, o = {}) => activateWith(c, { extraDirectories: [], ...o });
    const context = { globalState: makeMemento(), subscriptions: [], globalStorageUri: Uri.file(path.join(tmp, 'store')), extensionPath: path.join(__dirname, '..') };
    await ext.activateWith(context, { run, fetch, home });
    const rec = vscode._rec;

    // registered: the view, the read-only provider, every command the manifest lists
    assert.ok(rec.webviews.some((w) => w.id === 'gannet.main'), 'one webview view');
    assert.strictEqual(rec.trees.length, 0, 'no tree views');
    const prov = rec.providers.find((p) => p.scheme === 'gannet');
    assert.ok(prov && prov.opts.isReadonly === true);
    for (const c of manifest.contributes.commands) assert.ok(rec.commands.has(c.command), 'registered ' + c.command);
    // the repo's tab: its command, for the other parts and not the palette, and its serializer; a tab VS Code brings
    // back starts the part
    assert.ok(rec.commands.has('gannet.openRepoPanel'), 'registered gannet.openRepoPanel');
    assert.ok(!manifest.contributes.commands.some((c) => c.command === 'gannet.openRepoPanel'), 'not in the manifest');
    assert.ok(rec.serializers['gannet.repo'], 'a serializer for gannet.repo');
    assert.ok(manifest.activationEvents.includes('onWebviewPanel:gannet.repo'));
    assert.ok(!fs.existsSync(path.join(folder, 'left.gannet-partial')), 'a partial clone left by a restart is removed');
    assert.ok(fs.existsSync(path.join(tmp, 'store', 'gannet-credential')), 'the helper shim is written');

    const account = { login: 'seanahn', source: 'gh' };
    const repo = { fullName: 'seanahn/perch', owner: 'seanahn', name: 'perch', cloneUrl: bare, htmlUrl: 'https://github.com/seanahn/perch', defaultBranch: 'main' };
    const node = { kind: 'repo', account, repo };

    // Check out: cloned into the folder, pushes as the account, appended to the workspace, no new window
    await vscode.commands.executeCommand('gannet.checkout', node);
    const target = path.join(folder, 'perch');
    assert.ok(fs.existsSync(path.join(target, 'a.txt')));
    assert.ok(rec.progress.some((p) => p.cancellable === true && p.location === vscode.ProgressLocation.Notification));
    assert.deepStrictEqual(rec.folderUpdates.at(-1), { start: 1, del: 0, adds: [{ uri: Uri.file(target) }] });
    assert.ok(!rec.executed.some((e) => e.id === 'vscode.openFolder'), 'no new window');
    assert.ok(sh('git config --local --get-all credential.https://github.com.helper', target).includes('gh auth token --hostname github.com --user seanahn'));
    assert.deepStrictEqual(context.globalState.get('gannet.recent').seanahn, ['seanahn/perch']);

    // Check out to…: into the picked folder; VS Code refusing the folder offers Add to workspace
    opts.refuseFolders = true;
    await vscode.commands.executeCommand('gannet.checkoutTo', { kind: 'repo', account, repo: { ...repo, fullName: 'seanahn/rookery', name: 'rookery' } });
    assert.ok(fs.existsSync(path.join(tmp, 'picked', 'rookery', 'a.txt')));
    const refused = rec.messages.at(-1);
    assert.ok(refused.items.includes('Add to workspace'), JSON.stringify(refused));
    opts.refuseFolders = false;
    assert.deepStrictEqual(machine(context)['gannet.workspaces'], [folder], 'the old checkout folder, carried over; not the picked folder, nor the window');

    // a failing clone: git's line, nothing left behind
    await vscode.commands.executeCommand('gannet.checkout', { kind: 'repo', account, repo: { ...repo, fullName: 'seanahn/nope', name: 'nope', cloneUrl: path.join(tmp, 'missing.git') } });
    assert.strictEqual(rec.messages.at(-1).level, 'error');
    assert.ok(!fs.existsSync(path.join(folder, 'nope.gannet-partial')));

    // Push as: a repo found on disk gets the account's settings
    const byHand = path.join(folder, 'byhand');
    sh(`git clone -q "${bare}" byhand && git -C byhand remote set-url origin https://github.com/seanahn/byhand.git`, folder);
    await vscode.commands.executeCommand('gannet.refresh');
    await ext._state().local.scan(folder);
    await vscode.commands.executeCommand('gannet.pushAs', { kind: 'repo', account, repo: { ...repo, fullName: 'seanahn/byhand', name: 'byhand' } });
    assert.strictEqual(sh('git config --local credential.https://github.com.username', byHand).trim(), 'seanahn');
    assert.strictEqual(ext._state().local.checkoutsOf('seanahn/byhand')[0].login, 'seanahn');

    // Hide account writes the user setting
    await vscode.commands.executeCommand('gannet.hideAccount', { kind: 'account', account });
    assert.deepStrictEqual(rec.configWrites.at(-1), { key: 'repos.hiddenAccounts', v: ['seanahn'], target: vscode.ConfigurationTarget.Global });

    // Hide owner writes its own setting; an account node is not an owner to hide
    await vscode.commands.executeCommand('gannet.hideOwner', { kind: 'owner', account, owner: 'bpmn2', own: false });
    assert.deepStrictEqual(rec.configWrites.at(-1), { key: 'repos.hiddenOwners', v: ['bpmn2'], target: vscode.ConfigurationTarget.Global });
    const writes = rec.configWrites.length;
    await vscode.commands.executeCommand('gannet.hideOwner', { kind: 'owner', account, owner: 'seanahn', own: true });
    await vscode.commands.executeCommand('gannet.hideOwner', { kind: 'owner', account, owner: 'BPMN2', own: false });
    assert.strictEqual(rec.configWrites.length, writes, 'own login and an owner already hidden: no write');
    // Show Owner / Show Account take a hidden one back out of its setting (any case); the rest stay
    vscode._config['repos.hiddenOwners'] = ['bpmn2', 'tmio'];
    await vscode.commands.executeCommand('gannet.showOwner', { kind: 'hiddenOwner', owner: 'BPMN2' });
    assert.deepStrictEqual(rec.configWrites.at(-1), { key: 'repos.hiddenOwners', v: ['tmio'], target: vscode.ConfigurationTarget.Global });
    vscode._config['repos.hiddenAccounts'] = ['old', 'other'];
    await vscode.commands.executeCommand('gannet.showAccount', { kind: 'hiddenAccount', login: 'old' });
    assert.deepStrictEqual(rec.configWrites.at(-1), { key: 'repos.hiddenAccounts', v: ['other'], target: vscode.ConfigurationTarget.Global });
    const nW = rec.configWrites.length;
    await vscode.commands.executeCommand('gannet.showOwner', { kind: 'owner', owner: 'tmio' });
    await vscode.commands.executeCommand('gannet.showOwner', { kind: 'hiddenOwner', owner: 'nothidden' });
    assert.strictEqual(rec.configWrites.length, nW, 'only a hidden one, and only when it is hidden');
    vscode._config['repos.hiddenOwners'] = []; vscode._config['repos.hiddenAccounts'] = [];
    for (const [id, item] of [['gannet.showOwner', 'hidden-owner'], ['gannet.showAccount', 'hidden-account']]) {
      assert.strictEqual(manifest.contributes.menus.commandPalette.find((m) => m.command === id).when, 'false', id);
      assert.ok(manifest.contributes.menus['webview/context'].some((m) => m.command === id && m.when.includes(`viewItem == ${item}`)), id);
    }
    const hideMenu = manifest.contributes.menus['webview/context'].find((m) => m.command === 'gannet.hideOwner');
    assert.ok(/viewItem == owner\b/.test(hideMenu.when), hideMenu.when);

    // 0.5.7: Add to Recent / Remove from Recent, kept in global state; only a repo of the matching place
    await vscode.commands.executeCommand('gannet.removeFromRecent', { kind: 'repo', place: 'recent', account, repo });
    assert.deepStrictEqual(context.globalState.get('gannet.recentOut').seanahn, ['seanahn/perch']);
    assert.ok(!(context.globalState.get('gannet.recent').seanahn || []).includes('seanahn/perch'));
    await vscode.commands.executeCommand('gannet.addToRecent', { kind: 'repo', place: 'all', account, repo });
    assert.deepStrictEqual(context.globalState.get('gannet.recentOut').seanahn, []);
    assert.strictEqual(context.globalState.get('gannet.recent').seanahn[0], 'seanahn/perch');
    await vscode.commands.executeCommand('gannet.removeFromRecent', { kind: 'repo', place: 'all', account, repo });
    await vscode.commands.executeCommand('gannet.addToRecent', { kind: 'owner', account, owner: 'x' });
    assert.deepStrictEqual(context.globalState.get('gannet.recentOut').seanahn, [], 'not from All repos, not an owner');
    for (const id of ['gannet.addToRecent', 'gannet.removeFromRecent']) assert.strictEqual(manifest.contributes.menus.commandPalette.find((m) => m.command === id).when, 'false', id);

    // a file over 10 MB: a note with Open on GitHub, not opened
    const before = rec.executed.filter((e) => e.id === 'vscode.open').length;
    await vscode.commands.executeCommand('gannet.openFile', { kind: 'entry', account, repo, entry: { name: 'big.bin', path: 'big.bin', type: 'file', size: 11 * 1024 * 1024, htmlUrl: 'https://github.com/seanahn/perch/blob/main/big.bin' } });
    assert.strictEqual(rec.messages.at(-1).msg, 'This file is over 10 MB.');
    assert.ok(rec.messages.at(-1).items.includes('Open on GitHub'));
    assert.strictEqual(rec.executed.filter((e) => e.id === 'vscode.open').length, before);
    // a normal one opens as gannet:
    await vscode.commands.executeCommand('gannet.openFile', { kind: 'entry', account, repo, entry: { name: 'a.js', path: 'src/a.js', type: 'file', size: 3 } });
    const opened = rec.executed.filter((e) => e.id === 'vscode.open').at(-1);
    assert.strictEqual(opened.args[0].scheme, 'gannet');
    assert.strictEqual(opened.args[0].path, '/seanahn/perch/src/a.js');

    // review fix: refresh reads gh's tokens afresh (after gh auth login, say)
    {
      const st = ext._state();
      await st.accounts.token('seanahn');
      assert.strictEqual(st.accounts.cached('seanahn'), true);
      await vscode.commands.executeCommand('gannet.refresh');
      assert.strictEqual(st.accounts.cached('seanahn'), false, 'refresh drops cached tokens');
    }

    // switched off with the window open: confirmStop says yes, and the stop that follows (the subscriptions, then
    // deactivate, as Agentic Works runs it) closes the repo's tabs rather than leave them with no host
    {
      assert.strictEqual(await vscode.commands.executeCommand('gannet.openRepoPanel', { repo: 'acme/widgets', account: 'lee' }), 'shown');
      const tab = rec.panels.at(-1);
      assert.strictEqual(tab.viewType, 'gannet.repo');
      assert.strictEqual(await ext.confirmStop(), true);
      for (const d of context.subscriptions.splice(0)) d.dispose();
      assert.ok(tab.disposed, 'the repo tab closes');
      assert.strictEqual(rec.serializers['gannet.repo'], undefined);
    }
    await ext.deactivate();

    // review fix: a checkout cut off by an extension restart is resumed on the next start;
    // and with no helper for VS Code accounts, no broken push setting is written
    {
      const context2 = seed({ globalState: makeMemento(), subscriptions: [], globalStorageUri: Uri.file(path.join(tmp, 'store2')), extensionPath: path.join(__dirname, '..') }, 'gannet.pending', [{ repo: { ...repo, fullName: 'seanahn/later', name: 'later' }, account: { login: 'vsuser', source: 'vscode' }, folder: path.join(tmp, 'resumed') }]);
      vscode.accounts.push({ id: 'v', label: 'vsuser' });
      vscode.tokens.vsuser = 'vs-token';
      await ext.activateWith(context2, { run, fetch, home, startServer: async () => { throw new Error('no sockets here'); } });
      await ext._state().resumed;
      const later = path.join(tmp, 'resumed', 'later');
      assert.ok(fs.existsSync(path.join(later, 'a.txt')), 'resumed');
      assert.deepStrictEqual(machine(context2)['gannet.pending'], [], 'and no longer pending');
      const helpers = (() => { try { return sh('git config --local --get-all credential.https://github.com.helper', later); } catch { return ''; } })();
      assert.strictEqual(helpers, '', 'no helper written when it cannot work');
      assert.strictEqual(ext._state().local.checkoutsOf('seanahn/later')[0].login, null, 'so the tree offers Push as later');
      assert.ok(rec.messages.some((m) => /cannot push as vsuser/.test(m.msg)), JSON.stringify(rec.messages.map((m) => m.msg)));
      await ext.deactivate();
    }
    // ---- 0.3.0: workspaces are directories ----
    const W = require('../src/workspaces.js');
    const R = (name) => ({ ...repo, fullName: 'seanahn/' + name, name });
    const ckout = (name) => vscode.commands.executeCommand('gannet.checkout', { kind: 'repo', account, repo: R(name) });
    const t = path.join(tmp, 'w3');
    fs.mkdirSync(t);
    const ctx = (name, state = {}) => ({ globalState: makeMemento(state), subscriptions: [], globalStorageUri: Uri.file(path.join(t, name)), extensionPath: path.join(__dirname, '..') });
    const picks = () => rec.quickPicks.length;

    // upgrading from 0.2.0: its list carried over, the old checkout folder added, partials cleaned there
    {
      const hA = path.join(t, 'hA');
      const F = path.join(t, 'F');
      fs.mkdirSync(path.join(hA, 'github', 'x.gannet-partial-999999999'), { recursive: true });
      fs.mkdirSync(F);
      const c = seed(ctx('storeA'), 'gannet.workspaces', [{ kind: 'folder', path: F, name: 'F' }]);
      opts.folders = [path.join(tmp, 'ws')];
      await ext.activateWith(c, { run, fetch, home: hA });
      assert.deepStrictEqual(machine(c)['gannet.workspaces'], [F, path.join(hA, 'github')]);
      assert.ok(!fs.existsSync(path.join(hA, 'github', 'x.gannet-partial-999999999')));
      await ext.deactivate();
    }

    // in Agentic Works: the standalone Gannet's directories and checkouts come along, and its checkouts use our shim
    {
      const hS = path.join(t, 'hS');
      const F2 = path.join(t, 'F2');
      fs.mkdirSync(F2);
      const gs = path.join(t, 'gs');
      const oldShim = path.join(gs, 'seanahn.gannet', 'gannet-credential');
      const co = path.join(F2, 'rookery');
      fs.mkdirSync(co, { recursive: true });
      const git = (...a) => require('child_process').execFileSync('git', ['-C', co, ...a], { encoding: 'utf8' });
      git('init', '-q'); git('config', '--local', 'credential.https://github.com.helper', `!"${oldShim}" co-sahn`);
      fs.mkdirSync(path.join(gs, 'seanahn.gannet'), { recursive: true });
      fs.writeFileSync(path.join(gs, 'seanahn.gannet', 'machine.json'), JSON.stringify({ 'gannet.workspaces': [F2], 'gannet.local': { 'co-e/rookery': [{ path: co, login: 'co-sahn', byGannet: true }] } }));
      const store = path.join(gs, 'agenticworks.agentic-works');
      const c = { globalState: makeMemento(), subscriptions: [], globalStorageUri: Uri.file(store), extensionPath: path.join(__dirname, '..') };
      const before = { ...vscode._config };
      delete vscode._config['repos.hiddenOwners'];
      vscode._config['gannet.hiddenOwners'] = ['legacy'];   // set in the standalone's day
      await ext.activateWith(c, { run, fetch, home: hS });
      assert.ok(machine(c)['gannet.workspaces'].includes(F2), 'the standalone\'s directories carried over');
      await new Promise((r) => setImmediate(r));
      assert.deepStrictEqual(vscode._config['repos.hiddenOwners'], ['legacy'], 'gannet.hiddenOwners carried over to repos.hiddenOwners');
      assert.strictEqual(git('config', '--local', '--get-all', 'credential.https://github.com.helper').trim(), `!"${path.join(store, 'gannet-credential')}" co-sahn`, 'its checkout pushes through this part');
      assert.ok(!fs.existsSync(oldShim), 'no shim made in the standalone\'s folder');
      await ext.deactivate();
      for (const k of Object.keys(vscode._config)) delete vscode._config[k];
      Object.assign(vscode._config, before);
    }

    // a machine without directories starts with the folders of repos: /git on Linux (here gitD), then under home
    {
      const hD = path.join(t, 'hD');
      fs.mkdirSync(path.join(hD, 'code', 'a', '.git'), { recursive: true });
      const gitD = path.join(t, 'gitD');
      fs.mkdirSync(path.join(gitD, 'perch', '.git'), { recursive: true });
      const c = { globalState: makeMemento(), subscriptions: [], globalStorageUri: Uri.file(path.join(t, 'store-d')), extensionPath: path.join(__dirname, '..') };
      await ext.activateWith(c, { run, fetch, home: hD, extraDirectories: [gitD, path.join(t, 'none')] });
      assert.deepStrictEqual(machine(c)['gannet.workspaces'], [gitD, path.join(hD, 'code')], '/git\'s, then home\'s');
      await ext.deactivate();
      // once: a machine whose directories were all removed keeps none
      fs.writeFileSync(path.join(t, 'store-d', 'machine.json'), JSON.stringify({ ...machine(c), 'gannet.workspaces': [] }));
      await ext.activateWith(c, { run, fetch, home: hD, extraDirectories: [gitD, path.join(t, 'none')] });
      assert.deepStrictEqual(machine(c)['gannet.workspaces'], [], 'not added again');
      await ext.deactivate();
      // no folders of repos anywhere: home
      const hE = path.join(t, 'hE'); fs.mkdirSync(hE);
      const e = { globalState: makeMemento(), subscriptions: [], globalStorageUri: Uri.file(path.join(t, 'store-e')), extensionPath: path.join(__dirname, '..') };
      await ext.activateWith(e, { run, fetch, home: hE, extraDirectories: [path.join(t, 'none')] });
      assert.deepStrictEqual(machine(e)['gannet.workspaces'], [hE], 'home');
      await ext.deactivate();
    }

    // Final review: the first question's Choose a folder… refuses a git repo, as + does
    {
      const hC = path.join(t, 'hC');
      const inRepo = path.join(hC, 'proj');
      fs.mkdirSync(path.join(inRepo, '.git'), { recursive: true });
      const c = seed(ctx('storeC'), 'repos.directoriesDefaulted', true);   // no directories: the first question
      await ext.activateWith(c, { run, fetch, home: hC });
      opts.quickPick = (items) => items.find((i) => i.choose);
      opts.openDialog = [inRepo];
      await ckout('nested');
      assert.ok(!fs.existsSync(path.join(inRepo, 'nested')), 'not cloned inside a repo');
      assert.deepStrictEqual(ext._state().workspaces.list(), [], 'not listed');
      assert.strictEqual(rec.messages.at(-1).level, 'error');
      opts.quickPick = undefined;
      opts.openDialog = [path.join(tmp, 'picked')];
      await ext.deactivate();
    }

    const hB = path.join(t, 'hB');
    fs.mkdirSync(hB);
    const ghB = path.join(hB, 'github');
    {
      const c = seed(ctx('storeB'), 'repos.directoriesDefaulted', true);
      opts.folders = [path.join(tmp, 'ws')];
      // seanahn was hidden above; here GitHub lists seanahn/perch, so the page's rows reach its checkouts
      await vscode.workspace.getConfiguration('repos').update('hiddenAccounts', [], vscode.ConfigurationTarget.Global);
      const ghRepos = [{ full_name: 'seanahn/perch', owner: { login: 'seanahn' }, name: 'perch', clone_url: bare, html_url: 'https://github.com/seanahn/perch', default_branch: 'main' }];
      const fetchB = async (url) => ({ status: 200, ok: true, headers: { get: () => null }, json: async () => (/\/user\/repos/.test(String(url)) ? ghRepos : []) });
      await ext.activateWith(c, { run, fetch: fetchB, home: hB });
      const st = ext._state();

      // no workspace yet: asked where, ~/github offered, made and listed
      let before = picks();
      opts.quickPick = (items) => items.find((i) => i.label === '~/github');
      const ups = rec.folderUpdates.length;
      await ckout('perch');
      assert.strictEqual(picks(), before + 1);
      const first = rec.quickPicks.at(-1);
      assert.strictEqual(first.opts.title, 'Where should Repos check out repos?');
      assert.deepStrictEqual(first.items.map((i) => [i.label, i.description]), [['~/github', 'will be created'], ['Choose a folder…', undefined]]);
      assert.ok(fs.existsSync(path.join(ghB, 'perch', 'a.txt')));
      assert.deepStrictEqual(st.workspaces.list(), [ghB]);
      assert.strictEqual(rec.folderUpdates.length, ups + 1, 'added to the window');

      // one workspace, a new repo: no question
      before = picks();
      await ckout('rookery');
      assert.strictEqual(picks(), before, 'not asked');
      assert.ok(fs.existsSync(path.join(ghB, 'rookery', 'a.txt')));

      // already checked out: asked, Other folder… last; the same workspace gives the next free name
      before = picks();
      await ckout('perch');
      assert.strictEqual(picks(), before + 1);
      const again = rec.quickPicks.at(-1).items;
      assert.deepStrictEqual(again.map((i) => i.label), ['~/github', 'Other folder…']);
      assert.ok(/perch/.test(again[0].description), 'names the copy already there: ' + again[0].description);
      assert.ok(fs.existsSync(path.join(ghB, 'seanahn-perch', 'a.txt')));
      assert.strictEqual(st.tree.getTreeItem({ kind: 'repo', account, repo: R('perch') }).contextValue, 'repo-multi');

      // several workspaces: the one holding this window's folders first; cancelling clones nothing
      const work = path.join(hB, 'work');
      fs.mkdirSync(work);
      await st.workspaces.add(work);
      opts.folders = [path.join(work, 'proj')];
      opts.quickPick = () => undefined;
      await ckout('third');
      assert.deepStrictEqual(rec.quickPicks.at(-1).items.map((i) => i.label), ['~/work', '~/github']);
      assert.ok(!fs.existsSync(path.join(work, 'third')) && !fs.existsSync(path.join(ghB, 'third')));

      // a Missing workspace is not offered; with one live one left, no question
      fs.rmSync(work, { recursive: true });
      before = picks();
      opts.quickPick = undefined;
      await ckout('fourth');
      assert.strictEqual(picks(), before);
      assert.ok(fs.existsSync(path.join(ghB, 'fourth')));

      // the window is home (seclab): a checkout inside it is not added again
      opts.folders = [hB];
      const ups2 = rec.folderUpdates.length;
      await ckout('sec');
      assert.ok(fs.existsSync(path.join(ghB, 'sec')));
      assert.strictEqual(rec.folderUpdates.length, ups2);

      // + adds a directory (not a repo); Remove forgets it and deletes nothing; Reveal shows it
      const extra = path.join(hB, 'extra');
      fs.mkdirSync(extra);
      opts.openDialog = [extra];
      const sv = vscode._resolveView('gannet.main');
      await vscode.commands.executeCommand('gannet.addWorkspace');
      assert.ok(st.workspaces.list().includes(extra));
      assert.ok(sv._posted.filter((m) => m.type === 'workspaces').at(-1).items.some((w) => w.path === extra), 'the panel shows it');
      opts.openDialog = [path.join(ghB, 'perch')];
      await vscode.commands.executeCommand('gannet.addWorkspace');
      assert.ok(!st.workspaces.list().includes(path.join(ghB, 'perch')), 'a repo is not a workspace');
      assert.strictEqual(rec.messages.at(-1).level, 'error');
      // Reveal: inside the window's folders, in VS Code's Explorer; outside, the OS file manager, except in a remote
      // window, where there is none to open: the command does nothing (the panel has no Reveal button)
      await vscode.commands.executeCommand('gannet.revealWorkspace', { kind: 'workspace', path: extra });
      assert.strictEqual(rec.executed.at(-1).id, 'revealInExplorer');
      assert.strictEqual(rec.executed.at(-1).args[0].fsPath, extra);
      const far = path.join(tmp, 'far');
      fs.mkdirSync(far);
      await st.workspaces.add(far);
      await vscode.commands.executeCommand('gannet.revealWorkspace', { path: far });
      assert.strictEqual(rec.executed.at(-1).id, 'revealFileInOS');
      assert.strictEqual(rec.executed.at(-1).args[0].fsPath, far);
      opts.remoteName = 'ssh-remote';
      const ranR = rec.executed.length;
      await vscode.commands.executeCommand('gannet.revealWorkspace', { path: far });
      assert.strictEqual(rec.executed.length, ranR + 1, 'only the Gannet command itself ran');
      vscode._foldersChanged.fire({ added: [], removed: [] });
      const panel = sv._posted.filter((m) => m.type === 'workspaces').at(-1).items;
      assert.ok(panel.every((w) => !('reveal' in w)), 'the panel has no Reveal');
      opts.remoteName = undefined;
      await st.workspaces.remove(far);
      await vscode.commands.executeCommand('gannet.removeWorkspace', { kind: 'workspace', path: extra });
      assert.ok(!st.workspaces.list().includes(extra));
      assert.ok(fs.existsSync(extra), 'nothing deleted');
      opts.openDialog = [path.join(tmp, 'picked')];

      // Reveal and Push as act on one checkout: on a repo with two, they are on each checkout node
      // a right-click names its row: reach the second checkout through the page's messages
      await sv._send({ type: 'ready' });
      const rowsOf = (parent) => sv._posted.filter((m) => m.type === 'rows' && m.parent === parent).at(-1).rows;
      const ownerRow = rowsOf(null).find((r) => r.label === 'seanahn');
      await sv._send({ type: 'expand', id: ownerRow.id });
      const perchRow = rowsOf(ownerRow.id).find((r) => r.label === 'perch');
      assert.strictEqual(perchRow.contextValue, 'repo-multi');
      await sv._send({ type: 'expand', id: perchRow.id });
      const second = rowsOf(perchRow.id).find((r) => st.sidebar.resolve({ nodeId: r.id }).checkout.path === path.join(ghB, 'seanahn-perch'));
      await vscode.commands.executeCommand('gannet.pushAs', { webviewSection: 'row', viewItem: second.contextValue, nodeId: second.id });
      assert.strictEqual(sh('git config --local credential.https://github.com.username', path.join(ghB, 'seanahn-perch')).trim(), 'seanahn');
      await vscode.commands.executeCommand('gannet.revealLocal', { kind: 'repo', account, repo: R('perch') });
      assert.notStrictEqual(rec.executed.at(-1).args[0] && rec.executed.at(-1).args[0].fsPath, path.join(ghB, 'perch'), 'a repo with two checkouts reveals neither');
      await ext.deactivate();
    }

    // resume: a clone already in place is only set up; one with no target is cloned; a live window's is left alone
    {
      const resumed = path.join(ghB, 'resumed');
      sh(`git clone -q "${bare}" resumed && git -C resumed remote set-url origin https://github.com/seanahn/resumed.git`, ghB);
      // Final review: a 0.2.0 job whose clone was renamed into place before the restart
      const done = path.join(ghB, 'done');
      sh(`git clone -q "${bare}" done && git -C done remote set-url origin https://github.com/seanahn/done.git`, ghB);
      const c = seed(ctx('storeB'), 'gannet.pending', [
        { id: 'a', repo: R('resumed'), account, folder: ghB, target: resumed, pid: 999999999 },
        { repo: R('fresh'), account, folder: ghB, workspace: null, pid: 999999999 },   // 0.2.0's shape
        { repo: R('done'), account, folder: ghB, workspace: null, pid: 999999999 },    // 0.2.0's, already cloned
        { id: 'c', repo: R('busy'), account, folder: ghB, target: null, pid: process.pid },
      ]);
      await ext.activateWith(c, { run, fetch, home: hB });
      await ext._state().resumed;
      assert.ok(!fs.existsSync(path.join(ghB, 'seanahn-resumed')), 'not cloned twice');
      assert.strictEqual(sh('git config --local credential.https://github.com.username', resumed).trim(), 'seanahn');
      assert.ok(fs.existsSync(path.join(ghB, 'fresh', 'a.txt')));
      assert.ok(!fs.existsSync(path.join(ghB, 'seanahn-done')), "0.2.0's finished clone is not cloned again");
      assert.strictEqual(sh('git config --local credential.https://github.com.username', done).trim(), 'seanahn');
      assert.ok(!fs.existsSync(path.join(ghB, 'busy')), 'another window is still on it');
      assert.deepStrictEqual(machine(c)['gannet.pending'].map((j) => j.repo.name), ['busy']);
      await ext.deactivate();
    }

    // 0.5.0: New Folder…, Move to Owner…, Forget; ⟳ rescans the workspace directories
    {
      const hN = path.join(t, 'hN');
      const wsN = path.join(hN, 'github');
      fs.mkdirSync(wsN, { recursive: true });
      const c = seed(ctx('storeN'), 'gannet.workspaces', [wsN]);
      opts.folders = [path.join(tmp, 'ws')];
      const ghRepos = [
        { full_name: 'seanahn/perch', owner: { login: 'seanahn' }, name: 'perch', clone_url: bare, html_url: 'https://github.com/seanahn/perch', default_branch: 'main' },
        { full_name: 'co-e/hub', owner: { login: 'co-e' }, name: 'hub', clone_url: bare, html_url: 'https://github.com/co-e/hub', default_branch: 'main' },
      ];
      const fetchN = async (url) => ({ status: 200, ok: true, headers: { get: () => null }, json: async () => (/\/user\/repos/.test(String(url)) ? ghRepos : []) });
      await ext.activateWith(c, { run, fetch: fetchN, home: hN });
      const st = ext._state();
      const nf = () => machine(c)['gannet.newFolders'] || [];
      const pickOwner = (name) => (items) => items.find((i) => i.label === name);

      // name checks in the input box (Review Focus 3); Escape at the name: nothing
      opts.inputBox = undefined;
      await vscode.commands.executeCommand('gannet.newFolder', { path: wsN });
      const box = rec.inputBoxes.at(-1);
      assert.ok(box.validateInput('..') && box.validateInput('a/b'), 'refused with a message');
      assert.ok(!box.validateInput('my thing'));
      fs.mkdirSync(path.join(wsN, 'old'));
      assert.strictEqual(box.validateInput('old'), 'old exists: it will be put under an owner');
      assert.deepStrictEqual(fs.readdirSync(wsN).sort(), ['old']);
      assert.deepStrictEqual(nf(), []);

      // Escape at the owner: nothing
      opts.inputBox = 'newthing';
      opts.quickPick = () => undefined;
      await vscode.commands.executeCommand('gannet.newFolder', { path: wsN });
      assert.ok(!fs.existsSync(path.join(wsN, 'newthing')));
      assert.deepStrictEqual(nf(), []);
      assert.deepStrictEqual(rec.quickPicks.at(-1).items.map((i) => [i.label, i.description]), [['co-e', 'via seanahn'], ['co-e', 'via vsuser'], ['seanahn', undefined], ['seanahn', 'via vsuser'], ['vsuser', undefined]], 'the owner rows the sidebar shows');

      // created, recorded before the window changes, added to the window
      opts.quickPick = pickOwner('co-e');
      const update = vscode.workspace.updateWorkspaceFolders;
      let recordedFirst = null;
      vscode.workspace.updateWorkspaceFolders = (...a) => { recordedFirst = nf().some((r) => r.path === path.join(wsN, 'newthing')); return update(...a); };
      await vscode.commands.executeCommand('gannet.newFolder', { path: wsN });
      vscode.workspace.updateWorkspaceFolders = update;
      assert.ok(fs.statSync(path.join(wsN, 'newthing')).isDirectory());
      assert.deepStrictEqual(nf(), [{ path: path.join(wsN, 'newthing'), owner: 'co-e', account: 'seanahn' }]);
      assert.strictEqual(recordedFirst, true, 'the record is written before the folder is added to the window');
      assert.ok(opts.folders.includes(path.join(wsN, 'newthing')), 'added to the window');

      // adopted: no mkdir; inside a window folder: not added again
      opts.folders = [hN];
      const ups = rec.folderUpdates.length;
      opts.inputBox = 'old';
      opts.quickPick = pickOwner('seanahn');
      await vscode.commands.executeCommand('gannet.newFolder', { path: wsN });
      assert.deepStrictEqual(nf().map((r) => [path.basename(r.path), r.owner]), [['newthing', 'co-e'], ['old', 'seanahn']]);
      assert.strictEqual(rec.folderUpdates.length, ups);

      // already recorded, or already a GitHub clone: refused, nothing recorded
      const errs = () => rec.messages.filter((m) => m.level === 'error').length;
      let e0 = errs();
      await vscode.commands.executeCommand('gannet.newFolder', { path: wsN });
      assert.strictEqual(errs(), e0 + 1, 'already recorded');
      sh(`git clone -q "${bare}" cloned && git -C cloned remote set-url origin https://github.com/seanahn/perch.git`, wsN);
      opts.inputBox = 'cloned';
      e0 = errs();
      await vscode.commands.executeCommand('gannet.newFolder', { path: wsN });
      assert.strictEqual(errs(), e0 + 1, 'a GitHub clone');
      assert.strictEqual(nf().length, 2);

      // mkdir failing (the name taken by a file after the check): an error, nothing recorded
      opts.inputBox = (o) => { fs.writeFileSync(path.join(wsN, 'race'), 'x'); return 'race'; };
      opts.quickPick = pickOwner('co-e');
      e0 = errs();
      await vscode.commands.executeCommand('gannet.newFolder', { path: wsN });
      assert.strictEqual(errs(), e0 + 1);
      assert.strictEqual(nf().length, 2);

      // typed in place in the sidebar: the name comes with the command, no input box; the page asks for the check
      const nBoxes = rec.inputBoxes.length;
      opts.quickPick = pickOwner('co-e');
      const nPicks = rec.quickPicks.length;
      await vscode.commands.executeCommand('gannet.newFolder', { path: wsN, name: 'inplace', owner: 'co-e', account: 'seanahn' });
      assert.strictEqual(rec.inputBoxes.length, nBoxes);
      assert.strictEqual(rec.quickPicks.length, nPicks, 'the owner was picked in place');
      assert.deepStrictEqual(nf().find((r) => r.path === path.join(wsN, 'inplace')), { path: path.join(wsN, 'inplace'), owner: 'co-e', account: 'seanahn' });
      assert.ok(nf().some((r) => r.path === path.join(wsN, 'inplace')));
      const view = vscode._resolveView('gannet.main');
      await view._send({ type: 'listOwners' });
      assert.deepStrictEqual(view._posted.at(-1).items.map((i) => [i.owner, i.account, i.description]),
        [['co-e', 'seanahn', 'via seanahn'], ['co-e', 'vsuser', 'via vsuser'], ['seanahn', 'seanahn', null], ['seanahn', 'vsuser', 'via vsuser'], ['vsuser', 'vsuser', null]]);
      await view._send({ type: 'checkName', path: wsN, name: 'inplace' });
      assert.deepStrictEqual(view._posted.at(-1), { type: 'nameCheck', path: wsN, name: 'inplace', message: 'inplace is already under an owner.', error: true });
      fs.mkdirSync(path.join(wsN, 'plain'));
      await view._send({ type: 'checkName', path: wsN, name: 'plain' });
      assert.deepStrictEqual(view._posted.at(-1), { type: 'nameCheck', path: wsN, name: 'plain', message: 'plain exists: it will be put under an owner', error: false });
      // 2026-12-01: the folders already there, listed under the name box; a clone picked from them goes back into
      // Recent when it isn't shown there, and stays where it is when it is; one under an owner, or a plain one, is left
      // to the name box (Sean: "if an existing folder is chosen and if the folder is not already pinned, pin it")
      {
        await view._send({ type: 'listFolders', path: wsN });
        assert.deepStrictEqual(view._posted.at(-1).items.map((f) => [f.name, f.kind, f.full || f.owner || null]),
          [['cloned', 'clone', 'seanahn/perch'], ['inplace', 'recorded', 'co-e'], ['newthing', 'recorded', 'co-e'], ['old', 'recorded', 'seanahn'], ['plain', 'plain', null]]);
        const who = st.tree.listedBy('seanahn/perch').login;
        const recentOf = () => (c.globalState.get('gannet.recent') || {})[who] || [];
        await vscode.commands.executeCommand('gannet.removeFromRecent', { kind: 'repo', place: 'recent', account: { login: who }, repo: { fullName: 'seanahn/perch' } });
        assert.strictEqual(await st.tree.inRecent(who, 'seanahn/perch'), false, 'taken out of Recent');
        await view._send({ type: 'ws', act: 'pin', path: wsN, name: 'cloned' });
        assert.strictEqual(await st.tree.inRecent(who, 'seanahn/perch'), true, 'pinned again');
        assert.strictEqual(recentOf()[0], 'seanahn/perch');
        await vscode.commands.executeCommand('gannet.addToRecent', { kind: 'repo', place: 'all', account: { login: who }, repo: { fullName: 'co-e/hub' } });
        await view._send({ type: 'ws', act: 'pin', path: wsN, name: 'cloned' });
        assert.deepStrictEqual(recentOf().slice(0, 2), ['co-e/hub', 'seanahn/perch'], 'in Recent already: left where it is');
        const kept = JSON.stringify(c.globalState.get('gannet.recent'));
        for (const name of ['plain', 'old']) await view._send({ type: 'ws', act: 'pin', path: wsN, name });
        assert.strictEqual(JSON.stringify(c.globalState.get('gannet.recent')), kept, 'a plain folder, or one under an owner: nothing');
        // a clone of a repo no account lists: says so, pins nothing
        fs.mkdirSync(path.join(wsN, 'stray', '.git'), { recursive: true });
        fs.writeFileSync(path.join(wsN, 'stray', '.git', 'config'), '[remote "origin"]\n\turl = https://github.com/nobody/stray.git\n');
        const nInfo = rec.messages.length;
        await view._send({ type: 'ws', act: 'pin', path: wsN, name: 'stray' });
        assert.strictEqual(rec.messages.length, nInfo + 1);
        assert.ok(JSON.stringify(rec.messages.at(-1)).includes('stray is a clone of nobody/stray, which none of your accounts lists'), JSON.stringify(rec.messages.at(-1)));
        assert.strictEqual(JSON.stringify(c.globalState.get('gannet.recent')), kept);
        fs.rmSync(path.join(wsN, 'stray'), { recursive: true, force: true });
      }
      await vscode.commands.executeCommand('gannet.forgetNewFolder', { kind: 'newFolder', owner: 'co-e', account: { login: 'seanahn' }, rec: { path: path.join(wsN, 'inplace') } });
      // Move to Owner… (picked, or dropped on a row) and Forget
      const node = { kind: 'newFolder', owner: 'co-e', account: { login: 'seanahn' }, rec: nf()[0], pending: null };
      opts.quickPick = pickOwner('seanahn');
      await vscode.commands.executeCommand('gannet.moveNewFolder', node);
      assert.deepStrictEqual(nf()[0], { path: path.join(wsN, 'newthing'), owner: 'seanahn', account: 'seanahn' });
      const before = rec.quickPicks.length;
      await vscode.commands.executeCommand('gannet.moveNewFolder', node, { kind: 'owner', owner: 'co-e', account: { login: 'seanahn' } });
      assert.strictEqual(rec.quickPicks.length, before, 'a drop asks nothing');
      assert.deepStrictEqual(nf()[0].owner, 'co-e');
      await vscode.commands.executeCommand('gannet.forgetNewFolder', node);
      assert.deepStrictEqual(nf().map((r) => path.basename(r.path)), ['old']);
      assert.ok(fs.existsSync(path.join(wsN, 'newthing')), 'the folder stays');

      // Reveal and Add to Window work on its row
      await vscode.commands.executeCommand('gannet.revealLocal', { kind: 'newFolder', owner: 'seanahn', account: { login: 'seanahn' }, rec: nf()[0] });
      assert.strictEqual(rec.executed.at(-1).args[0].fsPath, path.join(wsN, 'old'));

      // in a remote window: inside a window folder, the Explorer; outside, no file manager to call, a message
      opts.remoteName = 'ssh-remote';
      opts.folders = [hN];
      await vscode.commands.executeCommand('gannet.revealLocal', { kind: 'newFolder', owner: 'seanahn', account: { login: 'seanahn' }, rec: nf()[0] });
      assert.deepStrictEqual([rec.executed.at(-1).id, rec.executed.at(-1).args[0].fsPath], ['revealInExplorer', path.join(wsN, 'old')]);
      opts.folders = [path.join(tmp, 'ws')];
      const nExec = rec.executed.length, nMsg = rec.messages.length;
      await vscode.commands.executeCommand('gannet.revealLocal', { kind: 'newFolder', owner: 'seanahn', account: { login: 'seanahn' }, rec: nf()[0] });
      assert.strictEqual(rec.executed.length, nExec + 1, 'no revealFileInOS in a remote window');
      assert.strictEqual(rec.messages.length, nMsg + 1);
      opts.remoteName = undefined;
      // ⟳ rescans: a clone made by hand after start is found
      sh(`git clone -q "${bare}" later && git -C later remote set-url origin https://github.com/seanahn/later.git`, wsN);
      assert.strictEqual(st.local.checkoutsOf('seanahn/later').length, 0);
      await vscode.commands.executeCommand('gannet.refresh');
      assert.strictEqual(st.local.checkoutsOf('seanahn/later').length, 1);
      // 2026-12-01: Delete… on a workspace's tree, and on a workspace (Sean: "there's no way to delete the isec folder or a
      // folder under isec folder"; "we prob need a confirmation dialog for the deletion act regardless"). 2026-12-02: it
      // asks in a box in the Repos view, under the line it is about, and fills it in as git answers (Sean: "it takes
      // forever to generate the list on what's not pushed, then it shows this giant ugly confirmation dialog")
      {
        const view = vscode._resolveView('gannet.main');
        const boxes = () => view._posted.filter((m) => m.type === 'deleteBox');
        const box = () => { const b = boxes().at(-1); return b ? b.box : undefined; };
        const until = async (what, ok, ms = 10000) => {
          const end = Date.now() + ms;
          while (!ok()) { if (Date.now() > end) throw new Error('timed out: ' + what); await new Promise((r) => setTimeout(r, 10)); }
        };
        const open = async (arg) => {
          const n = boxes().length;
          await vscode.commands.executeCommand('gannet.delete', arg);
          await until('a box', () => boxes().length > n);
          return box();
        };
        const ready = async (arg) => { await open(arg); await until('every repo answered', () => box() && box().ready); return box(); };
        const go = (name) => view._send({ type: 'deleteGo', token: box().token, name });
        const rowOf = async (label) => {
          await view._send({ type: 'expand', id: 'w:' + wsN });
          return view._posted.filter((m) => m.type === 'rows' && m.parent === 'w:' + wsN).at(-1).rows.find((r) => r.label === label);
        };
        const errsNow = () => rec.messages.filter((m) => m.level === 'error').length;
        const warned = rec.messages.filter((m) => m.level === 'warning').length;
        const junk = path.join(wsN, 'junk');
        sh('git init -q junk && git -C junk -c user.name=t -c user.email=t@t commit -q --allow-empty -m one', wsN);
        fs.writeFileSync(path.join(junk, 'draft.md'), 'x');
        // refused, said in the box: the home folder, a folder outside every workspace, one not there; with no path, there
        // is no line to put a box under: a message
        for (const p of [hN, tmp, path.join(wsN, 'nope')]) {
          const b = await open({ path: p });
          assert.deepStrictEqual([b.at, b.state], ['w:' + p, 'refused']);
          assert.match(b.error, /^Can't delete: /);
        }
        assert.match(box().error, /nope is not there\.$/);
        let e0 = errsNow();
        await vscode.commands.executeCommand('gannet.delete', {});
        assert.strictEqual(errsNow(), e0 + 1);
        assert.ok(fs.existsSync(hN) && fs.existsSync(tmp));
        // a folder's bin: its box under its row, what Delete does at once, then what git says; never VS Code's dialog
        const jrow = await rowOf('junk');
        let b = await ready({ nodeId: jrow.id });
        assert.deepStrictEqual([b.at, b.state, b.title, b.lines, b.facts.split(' · ')[0]], [jrow.id, 'checking', 'Delete ~/github/junk?', ['Goes to the Trash.'], '1 repo']);
        assert.deepStrictEqual(b.atStake.map((x) => [x.name, x.what, x.dir]), [['junk', '1 unpushed · 1 changed', junk]]);
        assert.strictEqual(b.name, 'junk', 'work on no remote: its name is typed to delete it');
        assert.strictEqual(rec.messages.filter((m) => m.level === 'warning').length, warned, 'no dialog');
        // Cancel: gone, nothing deleted; Delete with the name not typed: nothing
        await view._send({ type: 'deleteCancel', token: b.token });
        assert.strictEqual(box(), null);
        b = await ready({ nodeId: jrow.id });
        await go('jun');
        assert.ok(fs.existsSync(junk) && box().state === 'checking', 'still there');
        // the Trash refusing it: said in the box, and no deleting for good instead
        opts.trashFails = true; e0 = errsNow();
        await go('junk');
        assert.deepStrictEqual([box().state, box().error], ['failed', 'Could not delete ~/github/junk: no trash here']);
        assert.ok(fs.existsSync(junk), 'still there');
        assert.strictEqual(errsNow(), e0, 'said in the box only');
        await view._send({ type: 'deleteCancel', token: box().token });
        opts.trashFails = false;
        // Delete, on a laptop: to the Trash; a window folder that was in it leaves the window; the box goes
        opts.folders = [path.join(tmp, 'ws'), path.join(junk)];
        const t0 = (rec.trashed || []).length;
        await ready({ nodeId: (await rowOf('junk')).id });
        await go('junk');
        assert.deepStrictEqual(rec.trashed.slice(t0), [{ path: junk, opts: { recursive: true, useTrash: true } }]);
        assert.ok(!fs.existsSync(junk));
        assert.deepStrictEqual(opts.folders, [path.join(tmp, 'ws')], 'its window folder went with it');
        assert.strictEqual(box(), null);
        assert.strictEqual(await rowOf('junk'), undefined, 'its line gone');
        // a right-click on a row in the sidebar names the row: the box goes under it
        fs.writeFileSync(path.join(wsN, 'scratch.txt'), 'x');
        const row = await rowOf('scratch.txt');
        assert.strictEqual(row.contextValue, 'ws-file');
        const clone = await rowOf('later');
        assert.deepStrictEqual([clone.icon.id, clone.description, clone.contextValue], ['github-alt', 'seanahn/later', 'ws-dir'], 'a clone: the cat and its repo');
        opts.remoteName = 'ssh-remote';   // in a remote window: for good, as the box says; no Trash to send it to
        b = await ready({ webviewSection: 'row', viewItem: 'ws-file', nodeId: row.id, preventDefaultContextMenuItems: true });
        assert.deepStrictEqual([b.at, b.lines, b.forGood, b.name], [row.id, [`Deleted for good: this window runs on ${os.hostname()}, which has no trash.`], true, null]);
        await go('');
        assert.ok(!fs.existsSync(path.join(wsN, 'scratch.txt')));
        assert.strictEqual(rec.trashed.length, t0 + 1, 'not through the Trash');
        opts.remoteName = undefined;
        // a workspace itself: its name typed, then deleted, and off the list
        const isec = path.join(hN, 'isec');
        fs.mkdirSync(path.join(isec, 'old'), { recursive: true });
        await st.workspaces.add(isec);
        b = await ready({ path: isec });
        assert.deepStrictEqual([b.at, b.lines, b.name], ['w:' + isec, ['Goes to the Trash and leaves the Workspaces list.'], 'isec']);
        await go('');
        assert.ok(fs.existsSync(isec), 'not without its name');
        await go('isec');
        assert.ok(!fs.existsSync(isec));
        assert.ok(!st.workspaces.list().includes(isec), 'off the list');
        assert.ok(st.workspaces.list().includes(wsN));
        assert.strictEqual(rec.messages.filter((m) => m.level === 'warning').length, warned, 'no dialog, ever');
      }
      opts.inputBox = undefined; opts.quickPick = undefined; opts.folders = [path.join(tmp, 'ws')];
      await ext.deactivate();
    }

    // the commands the manifest lists are the ones registered; 0.2.0's workspace-file commands are gone
    for (const id of ['gannet.openWorkspace', 'gannet.openWorkspaceHere', 'gannet.setRepoFolder']) {
      assert.ok(!manifest.contributes.commands.some((c) => c.command === id), id);
      assert.ok(!rec.commands.has(id), id);
    }
    assert.ok(!('dependencies' in manifest) || !manifest.dependencies['jsonc-parser']);
    assert.ok(!manifest.contributes.configuration.properties['gannet.checkoutFolder'], 'retired');
    // the sidebar's title is the part's name, Repos: it shows repos, GitHub's now and other hosts' later (Sean, 2026-11-27;
    // it said GitHub while this was the standalone Gannet)
    assert.strictEqual(manifest.contributes.viewsContainers.activitybar.find((c) => c.id === 'gannet').title, 'Repos');
    // its activity-bar icon is the cat the rows use (codicon github-alt without its circle), not a gannet
    {
      const bar = manifest.contributes.viewsContainers.activitybar.find((c) => c.id === 'gannet');
      const svg = fs.readFileSync(path.join(__dirname, '..', bar.icon), 'utf8');
      assert.ok(svg.includes(require('../media/page.js').ICONS['github-alt'].match(/d="([^"]+)"/)[1]), bar.icon);
    }
    // 0.4.0: one webview view; right-click menus on its rows; title buttons on it
    assert.deepStrictEqual(manifest.contributes.views.gannet, [{ type: 'webview', id: 'gannet.main', name: '' }]);
    assert.ok(!('view/item/context' in manifest.contributes.menus));
    assert.ok(manifest.contributes.menus['webview/context'].length > 0);
    for (const m of manifest.contributes.menus['webview/context']) assert.ok(m.when.startsWith("webviewId == 'gannet.main' && webviewSection == 'row'"), m.when);
    for (const m of manifest.contributes.menus['view/title']) assert.strictEqual(m.when, 'view == gannet.main');
    // 0.5.0: the new-folder commands, hidden from the palette, on the newfolder row
    for (const id of ['gannet.newFolder', 'gannet.moveNewFolder', 'gannet.forgetNewFolder']) {
      assert.ok(manifest.contributes.commands.some((cm) => cm.command === id), id);
      assert.strictEqual(manifest.contributes.menus.commandPalette.find((m) => m.command === id).when, 'false', id);
    }
    const wctx = manifest.contributes.menus['webview/context'];
    for (const id of ['gannet.moveNewFolder', 'gannet.forgetNewFolder', 'gannet.revealLocal', 'gannet.addToWorkspace']) {
      assert.ok(wctx.some((m) => m.command === id && /newfolder/.test(m.when)), id + ' on a new folder');
    }
    for (const id of ['gannet.revealWorkspace', 'gannet.removeWorkspace']) {
      assert.ok(manifest.contributes.menus.commandPalette.some((c) => c.command === id && c.when === 'false'), id);
    }
    assert.ok(!fs.existsSync(path.join(__dirname, '..', 'src', 'workspaceTree.js')));

    // where 0.1.0 kept repos in globalState, those still on disk carry over, with their push account
    {
      const old = path.join(ghB, 'rookery');
      const c6 = { globalState: makeMemento({ 'gannet.local': { 'seanahn/rookery': { path: old, login: 'seanahn', byGannet: true }, 'x/gone': { path: path.join(t, 'nowhere'), login: 'x', byGannet: true } } }), subscriptions: [], globalStorageUri: Uri.file(path.join(t, 'store-m')), extensionPath: path.join(__dirname, '..') };
      await ext.activateWith(c6, { run, fetch, home: hB });
      assert.strictEqual(ext._state().local.checkoutsOf('seanahn/rookery')[0].login, 'seanahn');
      assert.deepStrictEqual(ext._state().local.checkoutsOf('x/gone'), []);
      await ext.deactivate();
    }

    // a repo tab's branch (note 109) is read with the part's GitHub client, and a pick is kept under the home the part
    // was started with, never the real one; so is the file of the page in front, for the chat
    {
      const hR = path.join(t, 'hR');
      fs.mkdirSync(hR);
      const SHA = '4e2f9a1b2c3d4e5f60718293a4b5c6d7e8f90a1b';
      const runR = async (cmd, args) => (cmd === 'gh' && args.join(' ') === 'auth status --hostname github.com'
        ? { code: 0, stdout: 'Logged in to github.com account lee (keyring)\n', stderr: '' } : run(cmd, args));
      const fetchR = async (url) => ({ status: 200, ok: true, headers: { get: () => null },
        json: async () => (url === 'https://api.github.com/repos/acme/widgets' ? { full_name: 'acme/widgets', default_branch: 'main' }
          : url === 'https://api.github.com/repos/acme/widgets/branches/main' ? { name: 'main' }
            : url === `https://api.github.com/repos/acme/widgets/commits/${SHA}` ? { sha: SHA, author: { login: 'lee' }, html_url: `https://github.com/acme/widgets/commit/${SHA}`,
              commit: { message: 'Cache the token per account', author: { name: 'Lee' }, committer: { date: '2026-11-29T08:00:00Z' } }, stats: { additions: 1, deletions: 0 }, files: [] }
              : []) });
      const c = { globalState: makeMemento(), subscriptions: [], globalStorageUri: Uri.file(path.join(t, 'store-r')), extensionPath: path.join(__dirname, '..') };
      await ext.activateWith(c, { run: runR, fetch: fetchR, home: hR });
      assert.strictEqual(await vscode.commands.executeCommand('gannet.openRepoPanel', { repo: 'acme/widgets', account: 'lee' }), 'shown');
      const tab = rec.panels.at(-1);
      const links = () => tab.webview.posted.at(-1).view.links;
      for (let i = 0; i < 500 && !(links() && links().branch === 'main'); i++) await new Promise((r) => setTimeout(r, 2));
      assert.deepStrictEqual(links(), { shown: 'prs', branch: 'main', choices: [{ name: 'main', count: 0 }] }, 'GitHub\'s default, which it has');
      await tab.webview._send({ type: 'branch', name: 'main' });
      assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(hR, '.config', 'agentic-works', 'repo-branches.json'), 'utf8')), { 'acme/widgets': 'main' });
      // the page in front, named by a command for the Agents part that no manifest declares
      assert.ok(rec.commands.has('gannet.activeRepoPageFile'), 'registered gannet.activeRepoPageFile');
      assert.ok(!manifest.contributes.commands.some((cm) => cm.command === 'gannet.activeRepoPageFile'), 'not in the manifest');
      assert.strictEqual(await vscode.commands.executeCommand('gannet.activeRepoPageFile'), null, 'a list: no page');
      await tab.webview._send({ type: 'commit', sha: SHA });
      const file = path.join(hR, '.cache', 'agentic-works', 'repo-pages', 'acme', 'widgets', 'commit-4e2f9a1b2c3d.md');
      assert.deepStrictEqual(await vscode.commands.executeCommand('gannet.activeRepoPageFile'), { path: file, label: 'commit' });
      assert.ok(fs.readFileSync(file, 'utf8').startsWith('# Commit 4e2f9a1 in acme/widgets: Cache the token per account\n'));
      for (const d of c.subscriptions.splice(0)) d.dispose();
      await ext.deactivate();
    }

    // the Connections page's question (note 110): gannet.connectionState answers the GitHub row from the last read and the
    // tree's errors, never in the manifest; gannet.connection rises whenever the answer changes, as-of included
    {
      assert.ok(!manifest.contributes.commands.some((cm) => cm.command === 'gannet.connectionState'), 'not in the manifest, so not in the palette');
      const hC = path.join(t, 'hC');
      vscode.accounts.length = 0;
      vscode.accounts.push({ id: 'm', label: 'mina' });
      vscode.tokens.mina = 'tok-mina';
      const others = vscode._sessionsChanged.listeners.splice(0);   // earlier tests' windows are not listening here
      let ghOn = true, ghHold = null;   // ghHold: gh auth status answers only once it resolves
      const runC = async (cmd, args) => (cmd === 'gh' && args.join(' ') === 'auth status --hostname github.com'
        ? ghHold || { code: 0, stdout: ghOn ? 'Logged in to github.com account lee (keyring)\n' : '', stderr: '' }
        : cmd === 'gh' && args[1] === 'token' ? { code: 0, stdout: 'gho_lee\n', stderr: '' } : run(cmd, args));
      let clock = 1000;
      const c = { globalState: makeMemento(), subscriptions: [], globalStorageUri: Uri.file(path.join(t, 'store-c')), extensionPath: path.join(__dirname, '..') };
      await ext.activateWith(c, { run: runC, fetch, home: hC, now: () => clock });
      const ask = (o) => vscode.commands.executeCommand('gannet.connectionState', o);
      const raised = () => rec.executed.filter((e) => e.id === 'setContext' && e.args[0] === 'gannet.connection').map((e) => e.args[1]);
      const settle = () => new Promise((r) => setImmediate(r));
      const before = raised().length;
      // lee through gh and mina through VS Code: the first ask reads once
      let a = await ask();
      assert.deepStrictEqual(a, { rows: [{
        id: 'github', state: 'connected', who: 'lee, mina', since: 1000, asOf: 1000,
        accounts: [{ login: 'lee', via: 'gh', state: 'connected' }, { login: 'mina', via: 'vscode', state: 'connected' }],
      }] });
      await settle();
      assert.strictEqual(raised().length, before + 1, 'the first answer raised the key');
      assert.ok(!JSON.stringify(a).includes('tok-mina') && !JSON.stringify(a).includes('gho_lee'), 'never a token');
      // a plain ask answers from the last read: a change of VS Code's accounts shows only once read
      clock = 2000;
      await ask();
      assert.strictEqual((await ask()).rows[0].asOf, 1000, 'a plain ask does not read again');
      assert.strictEqual(raised().length, before + 1, 'nothing changed: no raise');
      assert.strictEqual((await ask({ fresh: true })).rows[0].asOf, 2000, 'a fresh ask reads the accounts again');
      await settle();
      assert.strictEqual(raised().length, before + 2, 'as-of is part of the answer');
      // a read that takes too long: a fresh ask gives up after 8 s, below the root's 10 s, and answers from the last read
      {
        let release;
        ghHold = new Promise((r) => { release = r; });
        const realSet = global.setTimeout; const waits = [];
        global.setTimeout = (fn, ms, ...x) => { waits.push(ms); return realSet(fn, ms === 8000 ? 0 : ms, ...x); };
        let slow;
        try { slow = await ask({ fresh: true }); } finally { global.setTimeout = realSet; }
        assert.ok(waits.includes(8000), 'an 8 s limit');
        assert.deepStrictEqual([slow.rows[0].state, slow.rows[0].asOf], ['connected', 2000], 'from the last read');
        ghHold = null;
        release({ code: 0, stdout: 'Logged in to github.com account lee (keyring)\n', stderr: '' });
        await settle(); await settle();
      }
      // one repo's or folder's error stays on its node; only failing to reach GitHub at all marks the account
      {
        const { GitHubError } = require('../src/github.js');
        const tr = ext._state().tree, lee = { login: 'lee', source: 'gh' }, widgets = { owner: 'acme', name: 'widgets' };
        const node = tr.errorNode(new GitHubError('other', 403, 'Repository access blocked'), { account: lee, repo: widgets });
        assert.strictEqual(node.label, 'Repository access blocked', 'it shows on its node');
        tr.errorNode(new GitHubError('other', 503, 'Service Unavailable'), { account: lee, repo: widgets });
        await settle();
        a = await ask();
        assert.strictEqual(a.rows[0].state, 'connected', 'a 403 or 5xx on one repo leaves the row connected');
        assert.ok(a.rows[0].accounts.every((x) => x.state === 'connected') && !a.rows[0].stopped);
        assert.strictEqual(ext._state().sidebar.features().connections, false, 'no link');
        tr.errorNode(new GitHubError('other', 0, 'Could not reach GitHub: getaddrinfo ENOTFOUND'), { account: lee, repo: widgets });
        a = await ask();
        assert.deepStrictEqual(a.rows[0].accounts[0], { login: 'lee', via: 'gh', state: 'unreachable', reason: 'Could not reach GitHub: getaddrinfo ENOTFOUND' });
        assert.strictEqual(a.rows[0].state, 'unreachable');
        tr.noteProblem('lee', null);
        await settle();
      }
      const base = raised().length;
      // mina signed out of VS Code: the tree's read meets a 401, and the row is signedOut with her reason
      clock = 3000;
      delete vscode.tokens.mina;
      ext._state().accounts.forgetAll();
      ext._state().tree.refresh();
      await ext._state().tree.getChildren();
      await settle();
      a = await ask();
      assert.deepStrictEqual(a.rows[0], {
        id: 'github', state: 'signedOut', who: 'lee, mina', reason: 'Signed out', stopped: "Repos' GitHub rows.", since: 3000, asOf: 3000,
        accounts: [{ login: 'lee', via: 'gh', state: 'connected' }, { login: 'mina', via: 'vscode', state: 'signedOut', reason: 'Signed out' }],
      });
      assert.strictEqual(raised().length, base + 1, 'the change raised the key once');
      // no account in gh or VS Code
      ghOn = false;
      vscode.accounts.length = 0;
      clock = 4000;
      const n = raised().length;
      vscode._sessionsChanged.fire({ provider: { id: 'github' } });
      await settle(); await settle();
      assert.strictEqual(raised().length, n + 1, 'VS Code\'s sessions changing raised it');
      a = await ask();
      assert.deepStrictEqual(a.rows[0], { id: 'github', state: 'signedOut', reason: 'No GitHub account in gh or VS Code.', stopped: "Repos' GitHub rows.", since: 3000, asOf: 4000 });
      vscode._sessionsChanged.fire({ provider: { id: 'github' } });
      await settle(); await settle();
      assert.strictEqual(raised().length, n + 1, 'the same answer: not raised again');
      vscode._sessionsChanged.listeners.push(...others);
      for (const d of c.subscriptions.splice(0)) d.dispose();
      await ext.deactivate();
    }
    console.log('HOST OK');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(1); });
