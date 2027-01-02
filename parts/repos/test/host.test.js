'use strict';
// The extension as VS Code runs it: what activation registers and cleans up, and what each command does.
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const childProcess = require('child_process');
const { fakeVscode, installVscode, makeMemento, Uri } = require('./stubs.js');
const { Services } = require('../../../src/services');
const { SPLASH, offering } = require('../../../test/chatIconOffer');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gannet-host-'));
process.exitCode = 1;   // cleared at the end: a promise never kept would end the process quietly, as if all had passed
const sh = (cmd, cwd) => childProcess.execSync(cmd, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).toString();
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
    let ghToken = 'gho_test', ranOut = null;   // the token gh gives, and one GitHub takes no more
    const run = async (cmd, args) => {
      if (cmd === 'gh' && args.join(' ') === 'auth status --hostname github.com') return { code: 0, stdout: 'Logged in to github.com account seanahn (keyring)\n', stderr: '' };
      if (cmd === 'gh' && args[1] === 'token') return { code: 0, stdout: ghToken + '\n', stderr: '' };
      return runProcess(cmd, args);
    };
    const fetch = async (url, { headers }) => {
      const ok = headers.Authorization !== 'Bearer ' + ranOut;
      return { status: ok ? 200 : 401, ok, headers: { get: () => null }, text: async () => '', json: async () => (ok ? [] : { message: 'Bad credentials' }) };
    };
    const ext = require('../src/extension.js');
    // never this machine's own /git: a test that wants extra directories passes them; and short waits after a folder joins
    const activateWith = ext.activateWith, joinWaits = { look: 20, no: 0, record: 50, trust: 50 };
    ext.activateWith = (c, o = {}) => activateWith(c, { extraDirectories: [], joinWaits, ...o });
    const context = { globalState: makeMemento(), subscriptions: [], globalStorageUri: Uri.file(path.join(tmp, 'store')), extensionPath: path.join(__dirname, '..') };
    await ext.activateWith(context, { run, fetch, home });
    const rec = vscode._rec;

    // registered: the view, the read-only provider, every command the manifest lists
    assert.ok(rec.webviews.some((w) => w.id === 'gannet.main'), 'one webview view');
    assert.deepStrictEqual(rec.trees.map((t) => t.id), ['gannet.badge'], "the only tree is the hidden one with the cat's count");
    assert.deepStrictEqual(rec.trees[0].provider.getChildren(), []);
    assert.deepStrictEqual(manifest.contributes.views.gannet.find((v) => v.id === 'gannet.badge'), { id: 'gannet.badge', name: 'Badge', when: 'false' });
    const prov = rec.providers.find((p) => p.scheme === 'gannet');
    assert.ok(prov && prov.opts.isReadonly === true);
    for (const c of manifest.contributes.commands) assert.ok(rec.commands.has(c.command), 'registered ' + c.command);
    // Needs you (note 512): asked at the start, and again when the PRs part says so, when its switch moves, and at Refresh
    {
      const badge = () => rec.trees[0].view.badge;
      const ready = (n) => ({ signedIn: true, checked: true, notes: [], needsYou: Array.from({ length: n }, (_, i) => ({ url: `u${i}`, repo: 'acme/widgets', number: i, title: 't' })), requests: { you: [], teams: [], bots: [], more: 0 } });
      const settled = () => new Promise((r) => setImmediate(r));
      assert.ok(rec.executed.some((e) => e.id === 'kestrel.waiting'), 'asked at the start: the PRs part may be there already');
      assert.strictEqual(badge(), undefined);
      let n = 2, refreshed = 0;
      rec.commands.set('kestrel.waiting', () => ready(n));
      rec.commands.set('kestrel.refresh', () => { refreshed++; });
      await vscode.commands.executeCommand('gannet.waitingChanged');
      assert.strictEqual(badge().value, 2);
      const view = vscode._resolveView('gannet.main');
      await view._send({ type: 'ready' });
      assert.strictEqual(view._posted.find((m) => m.type === 'waiting').view.needsYou.length, 2, 'the page is told');
      await vscode.workspace.getConfiguration('agenticWorks').update('pullRequests.enabled', false); await settled();
      assert.strictEqual(badge(), undefined, 'switched off');
      await vscode.commands.executeCommand('gannet.refresh');
      assert.strictEqual(refreshed, 0);
      n = 3;
      await vscode.workspace.getConfiguration('agenticWorks').update('pullRequests.enabled', true); await settled();
      assert.strictEqual(badge().value, 3);
      await vscode.commands.executeCommand('gannet.refresh');
      assert.strictEqual(refreshed, 1);
      rec.commands.delete('kestrel.waiting'); rec.commands.delete('kestrel.refresh');
    }
    // the repo's tab: its command, for the other parts and not the palette, and its serializer; a tab VS Code brings
    // back starts the part
    assert.ok(rec.commands.has('gannet.openRepoPanel'), 'registered gannet.openRepoPanel');
    assert.ok(!manifest.contributes.commands.some((c) => c.command === 'gannet.openRepoPanel'), 'not in the manifest');
    assert.ok(rec.serializers['gannet.repo'], 'a serializer for gannet.repo');
    assert.ok(manifest.activationEvents.includes('onWebviewPanel:gannet.repo'));
    assert.ok(!fs.existsSync(path.join(folder, 'left.gannet-partial')), 'a partial clone left by a restart is removed');
    assert.ok(fs.existsSync(path.join(tmp, 'store', 'agentic-works-credential')), 'the helper shim is written');
    assert.ok(!fs.existsSync(path.join(tmp, 'store', 'gannet-credential')), 'and none under the old name');

    const account = { login: 'seanahn', source: 'gh' };
    const repo = { fullName: 'seanahn/perch', owner: 'seanahn', name: 'perch', cloneUrl: bare, htmlUrl: 'https://github.com/seanahn/perch', defaultBranch: 'main' };
    const node = { kind: 'repo', account, repo };

    // the git asker goes with the extension (note 510)
    assert.ok(context.subscriptions.includes(ext._state().sidebar.git));
    // Check out: cloned into the folder, pushes as the account, and the window, which has no workspace, left as it is
    // (Sean, 2026-12-31: "why do i have it? i killed it earlier", of the unnamed workspace that VS Code makes for a folder
    // added there), nothing said; git is asked about a checkout holding the new copy (note 510). A window on a workspace
    // gets the folder by itself: joiningHost.test.js
    const sidebar0 = ext._state().sidebar, gitAfter = sidebar0.gitAfter.bind(sidebar0), touched = [];
    sidebar0.gitAfter = (paths) => { touched.push(paths); return gitAfter(paths); };
    const nSaid = rec.messages.length;
    await vscode.commands.executeCommand('gannet.checkout', node);
    delete sidebar0.gitAfter;
    const target = path.join(folder, 'perch');
    assert.deepStrictEqual(touched, [[target]]);
    assert.ok(fs.existsSync(path.join(target, 'a.txt')));
    assert.ok(rec.progress.some((p) => p.cancellable === true && p.location === vscode.ProgressLocation.Notification));
    assert.deepStrictEqual([rec.folderUpdates, rec.messages.slice(nSaid)], [[], []]);
    assert.ok(!rec.executed.some((e) => e.id === 'vscode.openFolder'), 'no new window');
    assert.ok(sh('git config --local --get-all credential.https://github.com.helper', target).includes('gh auth token --hostname github.com --user seanahn'));
    assert.deepStrictEqual(context.globalState.get('gannet.recent').seanahn, ['seanahn/perch']);

    // Check out to…: into the picked folder, the window left as it is too
    await vscode.commands.executeCommand('gannet.checkoutTo', { kind: 'repo', account, repo: { ...repo, fullName: 'seanahn/rookery', name: 'rookery' } });
    assert.ok(fs.existsSync(path.join(tmp, 'picked', 'rookery', 'a.txt')));
    assert.deepStrictEqual([rec.folderUpdates, rec.messages.slice(nSaid)], [[], []]);
    assert.deepStrictEqual(machine(context)['gannet.workspaces'], [folder], 'the old checkout folder, carried over; not the picked folder, nor the window');

    // a failing clone: git's line, nothing left behind
    await vscode.commands.executeCommand('gannet.checkout', { kind: 'repo', account, repo: { ...repo, fullName: 'seanahn/nope', name: 'nope', cloneUrl: path.join(tmp, 'missing.git') } });
    assert.strictEqual(rec.messages.at(-1).level, 'error');
    assert.ok(!fs.readdirSync(folder).some((n) => n.startsWith('nope') && n.includes('-partial')));

    // Push as: a repo found on disk gets the account's settings
    const byHand = path.join(folder, 'byhand');
    sh(`git clone -q "${bare}" byhand && git -C byhand remote set-url origin https://github.com/seanahn/byhand.git`, folder);
    await vscode.commands.executeCommand('gannet.refresh');
    await ext._state().local.scan(folder);
    await vscode.commands.executeCommand('gannet.pushAs', { kind: 'repo', account, repo: { ...repo, fullName: 'seanahn/byhand', name: 'byhand' } });
    assert.strictEqual(sh('git config --local credential.https://github.com.username', byHand).trim(), 'seanahn');
    assert.strictEqual(ext._state().local.checkoutsOf('seanahn/byhand')[0].login, 'seanahn');

    // the shield's copies (note 710): every copy Repos remembers, with its repo; the title bar's shield opens the central tab
    {
      const got = await vscode.commands.executeCommand('gannet.copies');
      assert.ok(Array.isArray(got) && got.some((c) => c.path === byHand && c.repo === 'seanahn/byhand'), JSON.stringify(got));
      assert.ok(got.every((c) => typeof c.path === 'string' && typeof c.repo === 'string'));
      assert.ok(got.every((c) => JSON.stringify(Object.keys(c).sort()) === '["path","repo"]'), 'path and repo only');
      // a copy's path opens its repo's tab, on Permissions, not a tab of its own
      assert.strictEqual(await vscode.commands.executeCommand('gannet.openPermissions', { path: byHand }), 'shown');
      assert.strictEqual(rec.panels.at(-1).viewType, 'gannet.repo');
      assert.strictEqual(rec.panels.at(-1).title, 'byhand');
      rec.panels.at(-1).dispose();
      const cmd = manifest.contributes.commands.find((c) => c.command === 'gannet.openCentralPermissions');
      assert.ok(cmd && cmd.title === 'Permissions' && cmd.icon === '$(shield)', 'the command');
      const t = manifest.contributes.menus['view/title'].find((m) => m.command === 'gannet.openCentralPermissions');
      assert.deepStrictEqual([t.when, t.group], ['view == gannet.main && config.agenticWorks.agents.enabled', 'navigation@3']);
      const n = rec.executed.length;
      await vscode.commands.executeCommand('gannet.openCentralPermissions');
      assert.deepStrictEqual([rec.executed[n + 1].id, rec.executed[n + 1].args], ['perch.permissions.open', [{ own: true }]], 'runs the Agents part\'s command, for this window\'s own');
    }

    // a workspace's Delete is in its tab, which its line's gear opens (Sean, 2026-12-13: "can we move the trash icon
    // function into the permissions panel?"): its box is drawn there, a row's in the Repos view, one box at a time; the
    // folder gone, the workspace leaves the list and its tab closes; a tab closed with its box open closes the box
    {
      const st = ext._state();
      const view = vscode._resolveView('gannet.main');
      await view._send({ type: 'ready' });
      const wd = path.join(tmp, 'wsdel'), keep = path.join(tmp, 'wskeep');
      for (const d of [wd, keep]) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'a.txt'), 'x'); }
      await st.workspaces.add(wd);
      await st.workspaces.add(keep);
      const until = async (what, ok, ms = 10000) => {
        const end = Date.now() + ms;
        while (!ok()) { if (Date.now() > end) throw new Error('timed out: ' + what); await new Promise((r) => setTimeout(r, 10)); }
      };
      const boxes = (posted) => posted.filter((m) => m.type === 'deleteBox').map((m) => m.box);
      const last = (posted) => boxes(posted).at(-1);
      const tabOf = async (p) => {
        assert.strictEqual(await vscode.commands.executeCommand('gannet.openPermissions', { path: p }), 'shown');
        const tab = rec.panels.at(-1);
        assert.strictEqual(tab.viewType, 'gannet.permissions');
        await tab.webview._send({ type: 'ready' });
        return tab;
      };
      const t = await tabOf(wd);
      assert.ok(t.webview.posted[0].type === 'workspace' && t.webview.posted[0].deletable === true, 'the tab has a Delete');
      const inView = boxes(view._posted).length;
      await t.webview._send({ type: 'delete' });
      await until('the box in the tab', () => last(t.webview.posted) && last(t.webview.posted).ready);
      assert.deepStrictEqual([last(t.webview.posted).at, last(t.webview.posted).path, last(t.webview.posted).state], ['w:' + wd, wd, 'checking']);
      assert.strictEqual(boxes(view._posted).length, inView, 'not in the Repos view');
      // a row's Delete… in the Repos view: the box moves there, and the tab's closes; the tab's again: back to the tab
      await view._send({ type: 'expand', id: 'w:' + keep });
      const rowsOf = () => view._posted.filter((m) => m.type === 'rows' && m.parent === 'w:' + keep).at(-1);
      await until('its rows', () => rowsOf());
      const row = rowsOf().rows.find((r) => r.label === 'a.txt');
      await view._send({ type: 'delete', ids: [row.id], at: row.id });
      await until('the box in the view', () => boxes(view._posted).length > inView);
      assert.strictEqual(last(view._posted).at, row.id);
      assert.strictEqual(last(t.webview.posted), null, "the tab's closed");
      await t.webview._send({ type: 'delete' });
      await until('the box back in the tab', () => last(t.webview.posted) && last(t.webview.posted).ready);
      assert.strictEqual(last(view._posted), null, "the view's closed");
      // Delete: to the Trash; the view drops the workspace's rows, the list loses it, and its tab closes
      const b = last(t.webview.posted);
      const t0 = (rec.trashed || []).length;
      await t.webview._send({ type: 'deleteGo', token: b.token, name: b.name || '' });
      await until('its tab closed', () => t.disposed);
      assert.deepStrictEqual(rec.trashed.slice(t0).map((x) => x.path), [wd]);
      assert.deepStrictEqual(view._posted.filter((m) => m.type === 'deleted').at(-1), { type: 'deleted', token: b.token, ids: ['w:' + wd] });
      await until('off the list', () => !st.workspaces.list().includes(wd));
      // a tab closed with its box open: the box closes, so its Delete does nothing
      const k = await tabOf(keep);
      await k.webview._send({ type: 'delete' });
      await until('its box', () => last(k.webview.posted) && last(k.webview.posted).ready);
      const kb = last(k.webview.posted);
      k.dispose();
      await view._send({ type: 'deleteGo', token: kb.token, name: kb.name || '' });
      await new Promise((r) => setTimeout(r, 50));
      assert.ok(fs.existsSync(path.join(keep, 'a.txt')) && st.workspaces.list().includes(keep), 'still there');
      // a tab closed while its delete is under way: the delete goes on, and what went wrong shows when it opens again
      let free;
      opts.trashHold = new Promise((r) => { free = r; });
      opts.trashFails = true;
      const k2 = await tabOf(keep);
      await k2.webview._send({ type: 'delete' });
      await until('its box again', () => last(k2.webview.posted) && last(k2.webview.posted).ready);
      const kb2 = last(k2.webview.posted);
      const going = k2.webview._send({ type: 'deleteGo', token: kb2.token, name: kb2.name || '' });   // held at the Trash
      await until('deleting', () => last(k2.webview.posted).state === 'deleting');
      k2.dispose();
      free();
      opts.trashHold = null;
      await going;
      const k3 = await tabOf(keep);
      await until('what went wrong, in the tab opened again', () => last(k3.webview.posted) && last(k3.webview.posted).state === 'failed');
      assert.strictEqual(last(k3.webview.posted).token, kb2.token);
      assert.ok(fs.existsSync(path.join(keep, 'a.txt')) && st.workspaces.list().includes(keep), 'still there');
      opts.trashFails = false;
      await k3.webview._send({ type: 'deleteCancel', token: kb2.token });
      assert.strictEqual(last(k3.webview.posted), null, 'closed with Close');
      k3.dispose();
      await st.workspaces.remove(keep);
    }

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

    // 0.5.7: Add to Recent / Remove from Recent; only a repo of the matching place. Copies have their own pins
    // (2026-12-05): a checked-out repo's copies go out and back in the machine's file, a repo with no copy here as a
    // whole, in global state
    const copiesOut = () => (machine(context)['gannet.copiesOut'] || {}).seanahn;
    const reposOut = () => (context.globalState.get('gannet.recentOut') || {}).seanahn || [];
    await vscode.commands.executeCommand('gannet.removeFromRecent', { kind: 'repo', place: 'recent', account, repo });
    assert.deepStrictEqual([copiesOut(), reposOut()], [{ 'seanahn/perch': [target] }, []]);
    await vscode.commands.executeCommand('gannet.addToRecent', { kind: 'repo', place: 'all', account, repo });
    assert.deepStrictEqual(copiesOut(), {});
    assert.strictEqual(context.globalState.get('gannet.recent').seanahn[0], 'seanahn/perch');
    const copyRow = (place) => ({ kind: 'checkout', place, account, repo, checkout: { path: target } });
    await vscode.commands.executeCommand('gannet.removeFromRecent', copyRow('recent'));
    assert.deepStrictEqual(copiesOut(), { 'seanahn/perch': [target] }, 'a copy row: that copy');
    await vscode.commands.executeCommand('gannet.addToRecent', copyRow('all'));
    assert.deepStrictEqual(copiesOut(), {});
    const remote = { ...repo, fullName: 'seanahn/remote', name: 'remote' };
    await vscode.commands.executeCommand('gannet.removeFromRecent', { kind: 'repo', place: 'recent', account, repo: remote });
    assert.deepStrictEqual(reposOut(), ['seanahn/remote'], 'no copy here: as a whole');
    await vscode.commands.executeCommand('gannet.addToRecent', { kind: 'repo', place: 'all', account, repo: remote });
    assert.deepStrictEqual(reposOut(), []);
    await vscode.commands.executeCommand('gannet.removeFromRecent', { kind: 'repo', place: 'all', account, repo });
    await vscode.commands.executeCommand('gannet.removeFromRecent', copyRow('all'));
    await vscode.commands.executeCommand('gannet.addToRecent', copyRow('recent'));
    await vscode.commands.executeCommand('gannet.addToRecent', { kind: 'owner', account, owner: 'x' });
    assert.deepStrictEqual([copiesOut(), reposOut()], [{}, []], 'not from the other place, not an owner');
    for (const id of ['gannet.addToRecent', 'gannet.removeFromRecent']) assert.strictEqual(manifest.contributes.menus.commandPalette.find((m) => m.command === id).when, 'false', id);
    // a long press (Sean, 2026-12-13, on a tablet): a row's pin is on its menu too, the one its button is (the row says which)
    for (const [id, pin] of [['gannet.addToRecent', 'add'], ['gannet.removeFromRecent', 'remove']]) {
      const m = manifest.contributes.menus['webview/context'].find((x) => x.command === id) || {};
      assert.deepStrictEqual([m.when, m.group], [`webviewId == 'gannet.main' && webviewSection == 'row' && gannetPin == '${pin}'`, '1_recent@1'], id);
    }
    // a second copy, checked out while the repo is out as a whole: the first stays out, the new one is pinned
    await context.globalState.update('gannet.recentOut', { seanahn: ['seanahn/perch'] });
    const another = path.join(tmp, 'another');
    opts.openDialog = [another];
    await vscode.commands.executeCommand('gannet.checkoutTo', { kind: 'repo', account, repo });
    opts.openDialog = [path.join(tmp, 'picked')];
    assert.ok(fs.existsSync(path.join(another, 'perch', 'a.txt')));
    assert.deepStrictEqual([copiesOut(), reposOut()], [{ 'seanahn/perch': [target] }, []]);
    // a repo row in Recent standing for one of its copies: the commands for one copy act on that one
    const pinnedRow = { kind: 'repo', place: 'recent', account, repo, copies: [{ path: path.join(another, 'perch') }] };
    await vscode.commands.executeCommand('gannet.revealLocal', pinnedRow);
    assert.strictEqual(rec.executed.at(-1).args[0].fsPath, path.join(another, 'perch'));
    await vscode.commands.executeCommand('gannet.addToRecent', copyRow('all'));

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

    // a token that has run out, gh having another by then: GitHub is read with that one, and no one is said to be signed out
    {
      const { accounts, tree } = ext._state();
      ranOut = await accounts.token('seanahn'); ghToken = 'gho_next';
      tree.refresh();
      const labels = [];
      for (const root of await tree.getChildren()) labels.push(...(await tree.getChildren(root)).map((n) => tree.getTreeItem(n).label));
      assert.deepStrictEqual([labels.includes('Signed out'), [...tree.problems], await accounts.token('seanahn')], [false, [], 'gho_next'], labels.join(', '));
      ranOut = null; ghToken = 'gho_test';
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
    const ctx = (name, state = {}) => ({ globalState: makeMemento(state), workspaceState: makeMemento(), subscriptions: [], globalStorageUri: Uri.file(path.join(t, name)), extensionPath: path.join(__dirname, '..') });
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
      git('init', '-q'); git('config', '--local', 'credential.https://github.com.helper', `!"${oldShim}" contoso-sean`);
      fs.mkdirSync(path.join(gs, 'seanahn.gannet'), { recursive: true });
      fs.writeFileSync(path.join(gs, 'seanahn.gannet', 'machine.json'), JSON.stringify({ 'gannet.workspaces': [F2], 'gannet.local': { 'contoso/rookery': [{ path: co, login: 'contoso-sean', byGannet: true }] } }));
      const store = path.join(gs, 'agenticworks.agentic-works');
      const c = { globalState: makeMemento(), subscriptions: [], globalStorageUri: Uri.file(store), extensionPath: path.join(__dirname, '..') };
      const before = { ...vscode._config };
      delete vscode._config['repos.hiddenOwners'];
      vscode._config['gannet.hiddenOwners'] = ['legacy'];   // set in the standalone's day
      await ext.activateWith(c, { run, fetch, home: hS });
      assert.ok(machine(c)['gannet.workspaces'].includes(F2), 'the standalone\'s directories carried over');
      await new Promise((r) => setImmediate(r));
      assert.deepStrictEqual(vscode._config['repos.hiddenOwners'], ['legacy'], 'gannet.hiddenOwners carried over to repos.hiddenOwners');
      assert.strictEqual(git('config', '--local', '--get-all', 'credential.https://github.com.helper').trim(), `!"${path.join(store, 'agentic-works-credential')}" contoso-sean`, 'its checkout pushes through this part');
      assert.ok(!fs.existsSync(oldShim), 'no shim made in the standalone\'s folder');
      await ext.deactivate();
      for (const k of Object.keys(vscode._config)) delete vscode._config[k];
      Object.assign(vscode._config, before);
    }

    // this store's own old shim (note 131), from a version before the new names: at the start its checkouts move to
    // agentic-works-credential, and it goes once none names it and the program it ran is gone
    {
      const store = path.join(t, 'store-o');
      const oldShim = path.join(store, 'gannet-credential');
      const co = path.join(t, 'FO', 'rookery');
      fs.mkdirSync(co, { recursive: true });
      const git = (...a) => require('child_process').execFileSync('git', ['-C', co, ...a], { encoding: 'utf8' });
      git('init', '-q'); git('config', '--local', 'credential.https://github.com.helper', `!"${oldShim}" contoso-sean`);
      fs.mkdirSync(store, { recursive: true });
      // as an older version wrote it, naming its script, gone since that version left
      fs.writeFileSync(oldShim, `#!/bin/sh\nGANNET_SOCKET_DIR="${path.join(t, 'gone')}" ELECTRON_RUN_AS_NODE=1 exec "${process.execPath}" "${path.join(t, 'gone', 'bin', 'gannet-credential.js')}" "$@"\n`);
      const c = seed({ globalState: makeMemento(), subscriptions: [], globalStorageUri: Uri.file(store), extensionPath: path.join(__dirname, '..') },
        'gannet.local', { 'contoso/rookery': [{ path: co, login: 'contoso-sean', byGannet: true }] });
      await ext.activateWith(c, { run, fetch, home: path.join(t, 'hO') });
      assert.strictEqual(git('config', '--local', '--get-all', 'credential.https://github.com.helper').trim(), `!"${path.join(store, 'agentic-works-credential')}" contoso-sean`, 'its checkout pushes through the new shim');
      assert.ok(!fs.existsSync(oldShim), 'the old shim is gone: no checkout names it, and its program is gone');
      await ext.deactivate();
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

    // the icon on the button of a page's chat is the one the Agents part offers (note 224), until the part stops
    {
      const agents = offering(SPLASH), services = new Services({ log: assert.fail });
      services.offer('agents', 'newChatIcon', agents.value);
      const c = { ...ctx('storeI'), services: services.forPart('repos') };
      await ext.activateWith(c, { run, fetch, home: path.join(t, 'hI') });
      assert.strictEqual(await vscode.commands.executeCommand('gannet.openRepoPanel', { repo: 'acme/widgets', account: 'lee' }), 'shown');
      const tab = rec.panels.at(-1);
      await tab.webview._send({ type: 'ready' });
      assert.deepStrictEqual(tab.webview.posted.filter((m) => m.type === 'chatIcon').map((m) => m.icon), [SPLASH]);
      // and so it is on the side bar's rows of PRs, whose new chats start in the repo's copy here, if there is one
      const side = vscode._resolveView('gannet.main'), url = 'https://github.com/acme/widgets/pull/7', asked = [], copy = path.join(t, 'hI', 'widgets');
      const far = 'https://github.com/acme/tools/pull/8';
      sh(`git init -q "${copy}" && git -C "${copy}" remote add origin https://github.com/acme/widgets.git`, t);
      await ext._state().local.scan(path.dirname(copy));
      const needsYou = [{ url, repo: 'acme/widgets', number: 7, title: 't', author: null }, { url: far, repo: 'acme/tools', number: 8, title: 'u', author: 'kim' }];
      rec.commands.set('kestrel.waiting', () => ({ signedIn: true, checked: true, notes: [], needsYou, requests: { you: [], teams: [], bots: [], more: 0 } }));
      rec.commands.set('kestrel.openPullChat', (spec) => { asked.push(spec); return { result: 'none' }; });
      await vscode.commands.executeCommand('gannet.waitingChanged');
      await side._send({ type: 'ready' });
      assert.deepStrictEqual(side._posted.filter((m) => m.type === 'claudeChatIcon').map((m) => m.icon), [SPLASH]);
      await side._send({ type: 'claudeChat', row: `needs:${url}`, url });
      assert.deepStrictEqual(asked.splice(0), [{ repo: 'acme/widgets', number: 7, title: 't', mine: true, dir: copy }]);
      assert.deepStrictEqual(side._posted.at(-1), { type: 'claudeChatNote', row: `needs:${url}`, text: "Couldn't open its chat; see the Agents output." });
      await side._send({ type: 'claudeChat', row: `needs:${far}`, url: far });
      assert.deepStrictEqual(asked, [{ repo: 'acme/tools', number: 8, title: 'u', mine: false, dir: undefined }]);
      rec.commands.delete('kestrel.waiting'); rec.commands.delete('kestrel.openPullChat');
      for (const d of c.subscriptions.splice(0)) d.dispose();
      assert.strictEqual(agents.listening.size, 0);
      tab.dispose();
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
      const fetchB = async (url) => ({ status: 200, ok: true, headers: { get: () => null }, text: async () => '', json: async () => (/\/user\/repos/.test(String(url)) ? ghRepos : []) });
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
      assert.strictEqual(rec.folderUpdates.length, ups, 'the window has the folders it had, wherever a repo went');

      // + adds a directory (not a repo); Remove forgets it and deletes nothing; Reveal shows it
      opts.folders = [hB];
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
      const lists = () => sv._posted.filter((m) => m.type === 'workspaces'), nLists = lists().length;
      vscode._foldersChanged.fire({ added: [], removed: [] });
      const panel = lists().at(-1).items;
      assert.strictEqual(lists().length, nLists + 1, 'the list is drawn again as the window\'s folders change');
      assert.ok(panel.every((w) => !('reveal' in w)), 'the panel has no Reveal');
      opts.remoteName = undefined;
      await st.workspaces.remove(far);
      await vscode.commands.executeCommand('gannet.removeWorkspace', { kind: 'workspace', path: extra });
      assert.ok(!st.workspaces.list().includes(extra));
      assert.ok(fs.existsSync(extra), 'nothing deleted');
      // a long press on a workspace's line (Sean, 2026-12-13, on a tablet): its menu's Remove from List, given the line's context
      await st.workspaces.add(far);
      await vscode.commands.executeCommand('gannet.removeWorkspace', { webview: 'gannet.main', webviewSection: 'workspace', path: far, preventDefaultContextMenuItems: true });
      assert.ok(!st.workspaces.list().includes(far) && fs.existsSync(far));
      const wsMenu = manifest.contributes.menus['webview/context'].find((m) => m.command === 'gannet.removeWorkspace') || {};
      assert.deepStrictEqual([wsMenu.when, wsMenu.group], ["webviewId == 'gannet.main' && webviewSection == 'workspace'", '1_list@1']);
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
      // a long press on a copy row in Recent (2026-12-13): its menu's Remove from Recent, given the context the page drew
      // on the row, takes that copy out. The page asks for the rows again first, as it does after the refresh Push as made
      await sv._send({ type: 'ready' });
      await sv._send({ type: 'expand', id: ownerRow.id });
      await sv._send({ type: 'expand', id: perchRow.id });
      const copyNow = rowsOf(perchRow.id).find((r) => r.id === second.id);
      assert.ok(copyNow && st.sidebar.resolve({ nodeId: copyNow.id }), 'the same row, by the same id');
      const menuArg = JSON.parse(require('../media/page.js').rowHtml(copyNow, 2, {}).match(/data-vscode-context='([^']*)'/)[1]
        .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
      assert.strictEqual(menuArg.gannetPin, 'remove');
      await vscode.commands.executeCommand('gannet.removeFromRecent', { webview: 'gannet.main', ...menuArg });
      assert.deepStrictEqual(((machine(c)['gannet.copiesOut'] || {}).seanahn || {})['seanahn/perch'], [path.join(ghB, 'seanahn-perch')], 'that copy out of Recent');
      await vscode.commands.executeCommand('gannet.addToRecent', { kind: 'checkout', place: 'all', account, repo: R('perch'), checkout: { path: path.join(ghB, 'seanahn-perch') } });
      assert.deepStrictEqual(((machine(c)['gannet.copiesOut'] || {}).seanahn || {})['seanahn/perch'], undefined, 'and back');
      await ext.deactivate();
    }

    // 2026-12-05 (note 510): several rows, Delete… on the GitHub side too, and Delete Local Copy…
    {
      const hM = path.join(t, 'hM');
      const gh2 = path.join(tmp, 'gh2'), away = path.join(tmp, 'away');
      for (const d of [hM, gh2, away]) fs.mkdirSync(d, { recursive: true });
      for (const d of [gh2, away]) sh(`git clone -q "${bare}" perch && git -C perch remote set-url origin https://github.com/seanahn/perch.git`, d);
      const inGh = path.join(gh2, 'perch'), inAway = path.join(away, 'perch');
      fs.writeFileSync(path.join(inAway, 'a.txt'), 'changed');   // an uncommitted change
      for (const n of ['u.txt', 'v.txt', 'w.txt']) fs.writeFileSync(path.join(inAway, n), 'x');   // and untracked files
      const c = seed(ctx('storeM'), 'repos.directoriesDefaulted', true);
      opts.folders = [path.join(tmp, 'ws')];
      const ghRepos = [{ full_name: 'seanahn/perch', owner: { login: 'seanahn' }, name: 'perch', clone_url: bare, html_url: 'https://github.com/seanahn/perch', default_branch: 'main' }];
      const fetchM = async (url) => ({ status: 200, ok: true, headers: { get: () => null }, text: async () => '', json: async () => (/\/user\/repos/.test(String(url)) ? ghRepos : []) });
      await ext.activateWith(c, { run, fetch: fetchM, home: hM });
      const st = ext._state();
      await st.workspaces.add(gh2);
      await st.local.scan(gh2);
      await st.local.remember('seanahn/perch', { path: inGh, login: 'seanahn' });
      await st.local.remember('seanahn/perch', { path: inAway, login: 'seanahn' });   // a copy outside every workspace
      st.tree.redraw();
      assert.strictEqual(st.tree.getTreeItem({ kind: 'repo', account, repo: R('perch') }).contextValue, 'repo-multi');
      const view = vscode._resolveView('gannet.main');
      const boxes = () => view._posted.filter((m) => m.type === 'deleteBox');
      const box = () => { const b = boxes().at(-1); return b ? b.box : undefined; };
      const until = async (what, ok, ms = 10000) => {
        const end = Date.now() + ms;
        while (!ok()) { if (Date.now() > end) throw new Error('timed out: ' + what); await new Promise((r) => setTimeout(r, 10)); }
      };
      // the page's own way to rows: expand them one parent at a time
      const rowsOf = (parent) => view._posted.filter((m) => m.type === 'rows' && m.parent === parent).at(-1).rows;
      // a tree drawn again while a parent was being read drops that answer: ask again
      const under = async (parent, label) => {
        const n = () => view._posted.filter((m) => m.type === 'rows' && m.parent === parent).length, n0 = n();
        for (let i = 0; i < 20 && n() === n0; i++) { await view._send({ type: 'expand', id: parent }); if (n() === n0) await new Promise((r) => setTimeout(r, 50)); }
        return rowsOf(parent).find((r) => r.label === label);
      };
      const perchRow = async () => {
        for (let i = 0; i < 3; i++) {   // the first read of All repos draws the tree again: from the top once more
          await view._send({ type: 'ready' });
          const owner = rowsOf(null).find((r) => r.label === 'seanahn');
          await view._send({ type: 'expand', id: owner.id });
          const shown = rowsOf(owner.id).find((r) => r.label === 'perch');   // in Recent, else under All repos
          if (shown) return shown;
          const n = view._posted.length;
          await view._send({ type: 'expand', id: rowsOf(owner.id).find((r) => r.contextValue === 'group-all').id });
          const found = view._posted.slice(n).filter((m) => m.type === 'rows').flatMap((m) => m.rows).find((r) => r.label === 'perch');
          if (found) return found;
        }
        throw new Error('no perch row');
      };
      const copyRow = async (dir) => {
        const p = await perchRow();
        await view._send({ type: 'expand', id: p.id });
        return rowsOf(p.id).find((r) => st.sidebar.resolve({ nodeId: r.id }).checkout.path === dir);
      };
      const fileRow = async (dir, name) => under((await copyRow(dir)).id, name);
      const opened = async (send) => { const n = boxes().length; await send(); await until('a box', () => boxes().length > n); return box(); };
      const readyBox = async (send) => { await opened(send); await until('every repo answered', () => box() && box().ready); return box(); };
      const del = (ids, at) => () => view._send({ type: 'delete', ids, at });
      const close = () => view._send({ type: 'deleteCancel', token: box().token });

      // one file in the copy outside every workspace, in a repo with work at stake: the box opens at once, ready, no
      // name to type (a file's, not the repo's); Delete sends it to the Trash and tells the page which row went
      const w = await fileRow(inAway, 'w.txt');
      assert.strictEqual(w.contextValue, 'disk-file');
      let b = await opened(del([w.id], w.id));
      assert.deepStrictEqual([b.at, b.state, b.ready, b.name, b.atStake], [w.id, 'checking', true, null, []]);
      const t0 = (rec.trashed || []).length;
      await view._send({ type: 'deleteGo', token: b.token, name: '' });
      assert.deepStrictEqual(rec.trashed.slice(t0).map((x) => x.path), [path.join(inAway, 'w.txt')]);
      assert.deepStrictEqual(view._posted.filter((m) => m.type === 'deleted').at(-1), { type: 'deleted', token: b.token, ids: [w.id] });
      assert.strictEqual(box(), null);

      // the selection: a menu on a selected row is about all of them; on one outside it, about that row alone
      const f1 = await fileRow(inAway, 'u.txt'), f2 = await fileRow(inAway, 'v.txt'), f3 = await fileRow(inAway, 'a.txt');
      await view._send({ type: 'selection', ids: [f1.id, f2.id] });
      b = await opened(() => vscode.commands.executeCommand('gannet.delete', { webviewSection: 'row', viewItem: 'disk-file', nodeId: f2.id }));
      assert.deepStrictEqual([b.at, b.title], [f2.id, 'Delete 2 files?']);
      await close();
      b = await opened(() => vscode.commands.executeCommand('gannet.delete', { webviewSection: 'row', viewItem: 'disk-file', nodeId: f3.id }));
      assert.deepStrictEqual([b.at, /a\.txt\?$/.test(b.title)], [f3.id, true]);
      await close();
      await view._send({ type: 'selection', ids: [] });

      // rows in more than one place, or not on this machine at all: said in a box, nothing deleted
      const wsRow = await under('w:' + gh2, 'perch');
      const checkout = await copyRow(inAway);
      b = await opened(del([wsRow.id, checkout.id], checkout.id));
      assert.deepStrictEqual([b.state, b.error], ['refused', "Can't delete: the rows are in more than one place."]);
      await view._send({ type: 'ready' });
      const owner = rowsOf(null).find((r) => r.label === 'seanahn');
      b = await opened(del([owner.id], owner.id));
      assert.deepStrictEqual([b.state, b.error], ['refused', "Can't delete: one of them is not on this machine."]);
      assert.ok(fs.existsSync(path.join(inAway, 'u.txt')) && fs.existsSync(inGh));

      // a file with unsaved changes in an editor is said
      opts.documents = [{ path: path.join(inAway, 'u.txt'), dirty: true }, { path: path.join(inAway, 'v.txt'), dirty: false }];
      b = await opened(del([f1.id], f1.id));
      assert.strictEqual(b.unsaved, '⚠ It has unsaved changes in an editor, which go too.');
      await close();
      b = await opened(del([f2.id], f2.id));
      assert.strictEqual(b.unsaved, null, 'a file with nothing unsaved');
      await close();
      opts.documents = [];

      // A5 (final review): a listed workspace that goes as one of several rows leaves the list
      const subws = path.join(inAway, 'subws');
      fs.mkdirSync(subws); fs.writeFileSync(path.join(subws, 'k.txt'), 'x');
      await st.workspaces.add(subws);
      assert.ok(st.workspaces.list().includes(subws));
      await view._send({ type: 'ready' });
      const subRow = await under((await copyRow(inAway)).id, 'subws'), vRow = await fileRow(inAway, 'v.txt');
      await readyBox(del([subRow.id, vRow.id], vRow.id));
      await view._send({ type: 'deleteGo', token: box().token, name: box().name || '' });
      await until('the box closed', () => box() === null);
      assert.ok(!fs.existsSync(subws) && !fs.existsSync(path.join(inAway, 'v.txt')));
      await until('the list tidied', () => !st.workspaces.list().includes(subws));

      // B4: Rename… on the GitHub side, on a file under a local copy (a place of its own): it works, and the row has its new id
      const uRow = await fileRow(inAway, 'u.txt');
      await view._send({ type: 'rename', id: uRow.id, name: 'u2.txt' });
      const done = view._posted.filter((m) => m.type === 'renamed').at(-1);
      assert.deepStrictEqual(done, { type: 'renamed', id: uRow.id, to: uRow.id.replace(/d:u\.txt$/, 'd:u2.txt') });
      assert.ok(fs.existsSync(path.join(inAway, 'u2.txt')) && !fs.existsSync(path.join(inAway, 'u.txt')));

      // Add to Window, the one way a folder gets into the window: in the menu of a copy's row, or of a repo's that stands
      // for one copy, and in the repo's tab. Where VS Code does more to the window than add the folder, it is asked
      // first, in the box that Delete… asks in, under the row
      {
        const one = [path.join(tmp, 'ws')], row = await copyRow(inAway);
        const UNNAMED = 'The window becomes an untitled workspace, which VS Code opens at every start until you save or discard it.';
        const CLOSE = 'It reloads, and the chats open in it close. Open them again from Sessions.', AGAIN = 'The window reloads, so chats that are working stop.';
        // (the rows are drawn again as the window's folders change, and the page asks for them)
        const menu = async () => { await copyRow(inAway); await vscode.commands.executeCommand('gannet.addToWorkspace', { webviewSection: 'row', viewItem: row.contextValue, nodeId: row.id }); };
        const ups = () => rec.folderUpdates.splice(0).map((u) => [u.start, u.del, u.adds.map((a) => a.uri.fsPath)]);
        const windowIs = (folders, o = {}) => { opts.folders = [...folders]; opts.workspaceFile = o.file; opts.web = o.web; };
        const question = (lines) => ({ at: row.id, state: 'asks', rows: true, title: `Add ${inAway} to this window?`, lines, yes: 'Add to Window' });
        ups();
        // a window of one folder, or of none, becomes a workspace, a new one, which knows none of its chats; one that is a
        // workspace already gets its first folder, and keeps them: each loads the window again. In a browser the new one
        // has none of its tabs, and none is opened at a start
        for (const [folders, o, lines] of [[one, {}, [UNNAMED, CLOSE]], [[], {}, [UNNAMED, CLOSE]],
          [one, { web: true }, ['The window becomes an untitled workspace.', 'It reloads, and all its tabs and terminals close. Open its chats again from Sessions.']], [[], { file: 'untitled' }, [AGAIN]], [[], { file: '/w/acme.code-workspace', web: true }, [AGAIN]]]) {
          windowIs(folders, o);
          const { token, ...asked } = await opened(menu);
          assert.deepStrictEqual(asked, question(lines));
          // Cancel, and the button of a box that is gone: nothing
          await close();
          await view._send({ type: 'deleteGo', token, name: '' });
          assert.deepStrictEqual([box(), ups()], [null, []]);
          // its button adds the folder after the others, once however often it is clicked
          await opened(menu);
          const yes = { type: 'deleteGo', token: box().token, name: '' };
          await Promise.all([view._send(yes), view._send(yes)]);
          assert.deepStrictEqual([box(), ups()], [null, [[folders.length, 0, [inAway]]]]);
        }
        // a workspace with a folder just gets one more, and nothing is asked
        const nBoxes = boxes().length;
        for (const file of ['untitled', '/w/acme.code-workspace']) { windowIs(one, { file }); await menu(); assert.deepStrictEqual(ups(), [[1, 0, [inAway]]]); }
        // one of its folders already, also where its path is written otherwise, as Windows lets one do: shown in the
        // Explorer. Inside one, it can still be a folder of the window's own
        for (const [file, its] of [['untitled', inAway], [undefined, inAway], ['untitled', inAway + path.sep], [undefined, inAway + path.sep]]) {
          windowIs([...one, its], { file });
          await menu();
          assert.deepStrictEqual([ups(), rec.executed.at(-1).id, rec.executed.at(-1).args[0].fsPath], [[], 'revealInExplorer', inAway]);
        }
        // (one of the same path on another file system isn't it)
        for (const folder of [away, vscode.Uri.file(inAway).with({ scheme: 'elsewhere' })]) {
          windowIs([folder], { file: 'untitled' });
          await menu();
          assert.deepStrictEqual([ups(), boxes().length], [[[1, 0, [inAway]]], nBoxes]);
        }
        // with no row, with one gone, and on a repo's that stands for two copies: nothing
        const two = await perchRow(), said = rec.messages.length;
        assert.strictEqual(two.contextValue, 'repo-multi');
        for (const arg of [undefined, {}, { nodeId: 'gone' }, { nodeId: two.id }]) await vscode.commands.executeCommand('gannet.addToWorkspace', arg);
        assert.deepStrictEqual([ups(), boxes().length, rec.messages.length], [[], nBoxes, said]);
        // VS Code refusing it: said, with the button again
        windowIs(one, { file: 'untitled' });
        opts.refuseFolders = true;
        let picks = 0;
        opts.pick = (msg, items) => { picks++; opts.refuseFolders = picks < 2; return items[0]; };
        await menu();
        opts.pick = undefined;
        const refused = { level: 'info', msg: `VS Code did not add ${inAway} to this window.`, items: ['Add to Window'] };
        assert.deepStrictEqual([rec.messages.slice(-2), ups().length, opts.folders], [[refused, refused], 3, [...one, inAway]]);
        opts.refuseFolders = true;
        windowIs(one, { file: 'untitled' });
        await menu();
        assert.deepStrictEqual([rec.messages.at(-1), ups().length], [refused, 1], 'closed: not tried again');
        opts.refuseFolders = false;

        // in the repo's tab: offered for a copy that is in none of the window's folders, with what to ask first; gone
        // once the window has it, and there again once it hasn't
        windowIs(one);
        assert.strictEqual(await vscode.commands.executeCommand('gannet.openRepoPanel', { repo: 'seanahn/perch', account: 'seanahn', copy: inAway }), 'shown');
        const tab = rec.panels.at(-1);
        const draws = () => tab.webview.posted.filter((m) => m.type === 'draw'), add = () => draws().at(-1).view.header.add;
        await until('the tab drawn', () => draws().length > 0);
        const ask = { title: `Add ${inAway} to this window?`, lines: [UNNAMED, CLOSE] };
        assert.deepStrictEqual(add(), ask);
        for (const [folders, o, want] of [[[...one, inAway], { file: 'untitled' }, undefined], [[away], {}, undefined], [one, { file: 'untitled' }, { ...ask, lines: [] }], [[], { file: 'untitled' }, { ...ask, lines: [AGAIN] }]]) {
          windowIs(folders, o);
          vscode._foldersChanged.fire({});
          assert.deepStrictEqual(add(), want);
        }
        await tab.webview._send({ type: 'addToWindow', path: inAway });
        assert.deepStrictEqual(ups(), [[0, 0, [inAway]]], 'the page has asked');
        tab.dispose();
        windowIs(one);
      }

      // Delete Local Copy… on a copy that is a window folder: the page hears which row went and the box closes before
      // the window changes; the tree is drawn again before it too
      opts.folders = [inGh];
      const update = vscode.workspace.updateWorkspaceFolders;
      let seen = null;
      vscode.workspace.updateWorkspaceFolders = (...a) => {
        const posted = view._posted, d = posted.map((m) => m.type).lastIndexOf('deleted');
        seen = { box: box(), deleted: d >= 0, resetAfter: posted.slice(d + 1).some((m) => m.type === 'reset') };
        return update(...a);
      };
      const gh2Copy = await copyRow(inGh);
      assert.strictEqual(gh2Copy.contextValue, 'checkout-local');
      await readyBox(() => vscode.commands.executeCommand('gannet.deleteLocalCopy', { webviewSection: 'row', viewItem: 'checkout-local', nodeId: gh2Copy.id }));
      await view._send({ type: 'deleteGo', token: box().token, name: box().name || '' });
      vscode.workspace.updateWorkspaceFolders = update;
      assert.ok(!fs.existsSync(inGh));
      assert.deepStrictEqual(seen, { box: null, deleted: true, resetAfter: true });
      assert.deepStrictEqual(opts.folders, []);

      // the last copy of a repo goes: it is back at the top of its owner's Recent, though taken out of it
      const who = st.tree.listedBy('seanahn/perch').login;
      const recentOf = () => (c.globalState.get('gannet.recent') || {})[who] || [];
      await vscode.commands.executeCommand('gannet.removeFromRecent', { kind: 'repo', place: 'recent', account: { login: who }, repo: { fullName: 'seanahn/perch' } });
      // with a copy here, taking the repo out of Recent unpins that copy (pins per copy, 2026-12-05), kept in the machine's file
      assert.ok(!recentOf().includes('seanahn/perch'), 'out of Recent');
      assert.deepStrictEqual(((machine(c)['gannet.copiesOut'] || {})[who] || {})['seanahn/perch'], [inAway], 'its one copy unpinned');
      const one = await perchRow();
      assert.strictEqual(one.contextValue, 'repo-local');
      await readyBox(() => vscode.commands.executeCommand('gannet.deleteLocalCopy', { webviewSection: 'row', viewItem: 'repo-local', nodeId: one.id }));
      assert.strictEqual(box().at, one.id);
      assert.ok(box().name, 'work at stake: a name to type');
      const deletedBefore = view._posted.filter((m) => m.type === 'deleted').length;
      await view._send({ type: 'deleteGo', token: box().token, name: box().name });
      assert.ok(!fs.existsSync(inAway));
      assert.ok(view._posted.filter((m) => m.type === 'deleted').slice(deletedBefore).every((m) => !m.ids.includes(one.id)), 'A2: the repo row stays, so it is not reported gone');
      assert.strictEqual(recentOf()[0], 'seanahn/perch');
      assert.ok(!((c.globalState.get('gannet.recentOut') || {})[who] || []).includes('seanahn/perch'), 'out of recentOut');
      assert.deepStrictEqual(st.local.checkoutsOf('seanahn/perch'), []);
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
        { full_name: 'contoso/hub', owner: { login: 'contoso' }, name: 'hub', clone_url: bare, html_url: 'https://github.com/contoso/hub', default_branch: 'main' },
      ];
      const fetchN = async (url) => ({ status: 200, ok: true, headers: { get: () => null }, text: async () => '', json: async () => (/\/user\/repos/.test(String(url)) ? ghRepos : []) });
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
      assert.deepStrictEqual(rec.quickPicks.at(-1).items.map((i) => [i.label, i.description]), [['contoso', 'via seanahn'], ['contoso', 'via vsuser'], ['seanahn', undefined], ['seanahn', 'via vsuser'], ['vsuser', undefined]], 'the owner rows the sidebar shows');

      // created and recorded, the window left as it is, as after a checkout
      opts.quickPick = pickOwner('contoso');
      const ups = rec.folderUpdates.length;
      await vscode.commands.executeCommand('gannet.newFolder', { path: wsN });
      assert.ok(fs.statSync(path.join(wsN, 'newthing')).isDirectory());
      assert.deepStrictEqual(nf(), [{ path: path.join(wsN, 'newthing'), owner: 'contoso', account: 'seanahn' }]);
      assert.deepStrictEqual([rec.folderUpdates.length, opts.folders], [ups, [path.join(tmp, 'ws')]]);

      // adopted: no mkdir
      opts.folders = [hN];
      opts.inputBox = 'old';
      opts.quickPick = pickOwner('seanahn');
      await vscode.commands.executeCommand('gannet.newFolder', { path: wsN });
      assert.deepStrictEqual(nf().map((r) => [path.basename(r.path), r.owner]), [['newthing', 'contoso'], ['old', 'seanahn']]);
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
      opts.quickPick = pickOwner('contoso');
      e0 = errs();
      await vscode.commands.executeCommand('gannet.newFolder', { path: wsN });
      assert.strictEqual(errs(), e0 + 1);
      assert.strictEqual(nf().length, 2);

      // typed in place in the sidebar: the name comes with the command, no input box; the page asks for the check
      const nBoxes = rec.inputBoxes.length;
      opts.quickPick = pickOwner('contoso');
      const nPicks = rec.quickPicks.length;
      await vscode.commands.executeCommand('gannet.newFolder', { path: wsN, name: 'inplace', owner: 'contoso', account: 'seanahn' });
      assert.strictEqual(rec.inputBoxes.length, nBoxes);
      assert.strictEqual(rec.quickPicks.length, nPicks, 'the owner was picked in place');
      assert.deepStrictEqual(nf().find((r) => r.path === path.join(wsN, 'inplace')), { path: path.join(wsN, 'inplace'), owner: 'contoso', account: 'seanahn' });
      assert.ok(nf().some((r) => r.path === path.join(wsN, 'inplace')));
      const view = vscode._resolveView('gannet.main');
      await view._send({ type: 'listOwners' });
      assert.deepStrictEqual(view._posted.at(-1).items.map((i) => [i.owner, i.account, i.description]),
        [['contoso', 'seanahn', 'via seanahn'], ['contoso', 'vsuser', 'via vsuser'], ['seanahn', 'seanahn', null], ['seanahn', 'vsuser', 'via vsuser'], ['vsuser', 'vsuser', null]]);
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
          [['cloned', 'clone', 'seanahn/perch'], ['inplace', 'recorded', 'contoso'], ['newthing', 'recorded', 'contoso'], ['old', 'recorded', 'seanahn'], ['plain', 'plain', null]]);
        const who = st.tree.listedBy('seanahn/perch').login;
        const recentOf = () => (c.globalState.get('gannet.recent') || {})[who] || [];
        await vscode.commands.executeCommand('gannet.removeFromRecent', { kind: 'repo', place: 'recent', account: { login: who }, repo: { fullName: 'seanahn/perch' } });
        assert.strictEqual(await st.tree.inRecent(who, 'seanahn/perch'), false, 'taken out of Recent');
        await view._send({ type: 'ws', act: 'pin', path: wsN, name: 'cloned' });
        assert.strictEqual(await st.tree.inRecent(who, 'seanahn/perch'), true, 'pinned again');
        assert.strictEqual(recentOf()[0], 'seanahn/perch');
        // cloned in a terminal since the last scan: a copy of the repo now, the one pinned (2026-12-05)
        assert.deepStrictEqual(st.tree.pinnedCopies(who, 'seanahn/perch').map((x) => x.path), [path.join(wsN, 'cloned')]);
        await vscode.commands.executeCommand('gannet.addToRecent', { kind: 'repo', place: 'all', account: { login: who }, repo: { fullName: 'contoso/hub' } });
        await view._send({ type: 'ws', act: 'pin', path: wsN, name: 'cloned' });
        assert.deepStrictEqual(recentOf().slice(0, 2), ['contoso/hub', 'seanahn/perch'], 'in Recent already: left where it is');
        // unpinned while another copy keeps the repo in Recent: picked, pinned again
        const otherCopy = path.join(tmp, 'perch-other');
        fs.mkdirSync(otherCopy);
        await st.local.remember('seanahn/perch', { path: otherCopy });
        await vscode.commands.executeCommand('gannet.removeFromRecent', { kind: 'checkout', place: 'recent', account: { login: who }, repo: { fullName: 'seanahn/perch' }, checkout: { path: path.join(wsN, 'cloned') } });
        assert.deepStrictEqual([await st.tree.inRecent(who, 'seanahn/perch'), st.tree.pinnedCopies(who, 'seanahn/perch').map((x) => x.path)], [true, [otherCopy]]);
        await view._send({ type: 'ws', act: 'pin', path: wsN, name: 'cloned' });
        assert.deepStrictEqual(st.tree.pinnedCopies(who, 'seanahn/perch').map((x) => x.path), [path.join(wsN, 'cloned'), otherCopy]);
        fs.rmSync(otherCopy, { recursive: true });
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
      await vscode.commands.executeCommand('gannet.forgetNewFolder', { kind: 'newFolder', owner: 'contoso', account: { login: 'seanahn' }, rec: { path: path.join(wsN, 'inplace') } });
      // Move to Owner… (picked, or dropped on a row) and Forget
      const node = { kind: 'newFolder', owner: 'contoso', account: { login: 'seanahn' }, rec: nf()[0], pending: null };
      opts.quickPick = pickOwner('seanahn');
      await vscode.commands.executeCommand('gannet.moveNewFolder', node);
      assert.deepStrictEqual(nf()[0], { path: path.join(wsN, 'newthing'), owner: 'seanahn', account: 'seanahn' });
      const before = rec.quickPicks.length;
      await vscode.commands.executeCommand('gannet.moveNewFolder', node, { kind: 'owner', owner: 'contoso', account: { login: 'seanahn' } });
      assert.strictEqual(rec.quickPicks.length, before, 'a drop asks nothing');
      assert.deepStrictEqual(nf()[0].owner, 'contoso');
      await vscode.commands.executeCommand('gannet.forgetNewFolder', node);
      assert.deepStrictEqual(nf().map((r) => path.basename(r.path)), ['old']);
      assert.ok(fs.existsSync(path.join(wsN, 'newthing')), 'the folder stays');

      // Reveal and Add to Window work on its row, which the second asks under (its other cases: with the copies, above)
      await vscode.commands.executeCommand('gannet.revealLocal', { kind: 'newFolder', owner: 'seanahn', account: { login: 'seanahn' }, rec: nf()[0] });
      assert.strictEqual(rec.executed.at(-1).args[0].fsPath, path.join(wsN, 'old'));
      const rowsUnder = async (parent) => {
        await view._send(parent === null ? { type: 'ready' } : { type: 'expand', id: parent });
        return view._posted.filter((m) => m.type === 'rows' && m.parent === parent).at(-1).rows;
      };
      const oldRow = (await rowsUnder((await rowsUnder(null)).find((r) => r.label === 'seanahn').id)).find((r) => r.contextValue === 'newfolder');
      await vscode.commands.executeCommand('gannet.addToWorkspace', { webviewSection: 'row', viewItem: 'newfolder', nodeId: oldRow.id });
      const asks = view._posted.filter((m) => m.type === 'deleteBox').at(-1).box;
      assert.deepStrictEqual([asks.at, asks.state, asks.title], [oldRow.id, 'asks', 'Add ~/github/old to this window?']);
      await view._send({ type: 'deleteCancel', token: asks.token });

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
          while (!(await ok())) { if (Date.now() > end) throw new Error('timed out: ' + what); await new Promise((r) => setTimeout(r, 10)); }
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
        // note 510: one git run gives junk's colours and its line's "N changed", asked as its line is listed; after ⟳,
        // asked again at once, however fresh its answer
        const junkAnswers = () => view._posted.filter((m) => m.type === 'git' && m.root === junk && m.map).length;
        await until("junk's count", async () => /1 changed/.test((await rowOf('junk')).description));
        assert.ok(junkAnswers() > 0, "junk's colours went to the page");
        // the page reports junk's row open: the extension's watch is on its folder (note 510); closed again after
        await view._send({ type: 'open', ids: ['w:' + wsN, (await rowOf('junk')).id] });
        assert.ok(rec.watchers.some((x) => !x.disposed && x.glob.base === junk), 'a watcher on the open checkout');
        await view._send({ type: 'open', ids: [] });
        // the sidebar's log (a redraw that fails) is the part's own: its Repos output channel (one per activation)
        st.sidebar.log('a probe');
        assert.ok(rec.outputs.some((o) => o.name === 'Repos' && o.lines.at(-1) === 'a probe'), 'logged to the Repos channel');
        const answered = junkAnswers();
        await vscode.commands.executeCommand('gannet.refresh');
        await until('junk asked again after ⟳', async () => { await rowOf('junk'); return junkAnswers() > answered; });
        // a workspace's own Delete is in its tab (note 710), never under its line: home's tab has none; the tab of a
        // workspace whose folder went asks nothing more, so opens no box; a call that names no row gets a message, as
        // there is no line to put a box under (the box's own refusals: deleteBox.test.js)
        const tabOf = async (p) => {
          assert.strictEqual(await vscode.commands.executeCommand('gannet.openPermissions', { path: p }), 'shown');
          const tab = rec.panels.at(-1);
          await tab.webview._send({ type: 'ready' });
          return tab;
        };
        const tabBox = (tab) => { const m = tab.webview.posted.filter((x) => x.type === 'deleteBox').at(-1); return m ? m.box : undefined; };
        await st.workspaces.add(hN);
        const homeTab = await tabOf(hN);
        assert.strictEqual(homeTab.webview.posted[0].deletable, false, "home's tab has no Delete");
        await homeTab.webview._send({ type: 'delete' });
        assert.strictEqual(tabBox(homeTab), undefined);
        homeTab.dispose();
        await st.workspaces.remove(hN);
        const went = path.join(wsN, 'went');
        fs.mkdirSync(went);
        await st.workspaces.add(went);
        const wentTab = await tabOf(went);
        assert.strictEqual(wentTab.webview.posted[0].deletable, true);
        fs.rmSync(went, { recursive: true });
        await wentTab.webview._send({ type: 'delete' });
        assert.strictEqual(tabBox(wentTab), undefined);
        wentTab.dispose();
        await st.workspaces.remove(went);
        let e0 = errsNow();
        for (const arg of [{}, { path: wsN }]) await vscode.commands.executeCommand('gannet.delete', arg);
        assert.strictEqual(errsNow(), e0 + 2, 'no row named: a message');
        assert.ok(fs.existsSync(hN) && fs.existsSync(wsN));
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
        assert.ok(!st.sidebar.git.roots().includes(junk), 'git forgot it (Review Focus 4)');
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
        // a workspace itself, from its tab: its name typed, then deleted, off the list, and its tab closed
        const isec = path.join(hN, 'isec');
        fs.mkdirSync(path.join(isec, 'old'), { recursive: true });
        await st.workspaces.add(isec);
        const isecTab = await tabOf(isec);
        await isecTab.webview._send({ type: 'delete' });
        await until('every repo answered', () => tabBox(isecTab) && tabBox(isecTab).ready);
        b = tabBox(isecTab);
        assert.deepStrictEqual([b.at, b.lines, b.name], ['w:' + isec, ['Goes to the Trash and leaves the Workspaces list.'], 'isec']);
        await isecTab.webview._send({ type: 'deleteGo', token: b.token, name: '' });
        assert.ok(fs.existsSync(isec), 'not without its name');
        await isecTab.webview._send({ type: 'deleteGo', token: b.token, name: 'isec' });
        assert.ok(!fs.existsSync(isec));
        assert.ok(!st.workspaces.list().includes(isec), 'off the list');
        assert.ok(isecTab.disposed, 'its tab closed');
        assert.ok(st.workspaces.list().includes(wsN));
        assert.strictEqual(rec.messages.filter((m) => m.level === 'warning').length, warned, 'no dialog, ever');
        // 2026-12-03: Add to Chat on a workspace's folder or file (note 223): the path goes to the Agents part's chat tab
        // used last, through its command, with the workspace for a new tab's folder; without the part, a word, no throw
        fs.writeFileSync(path.join(wsN, 'notes.md'), 'x');
        const said = [];
        const nInfo = rec.messages.filter((m) => m.level === 'info').length;
        await vscode.commands.executeCommand('gannet.addToChat', { webviewSection: 'row', viewItem: 'ws-file', nodeId: (await rowOf('notes.md')).id });
        assert.strictEqual(said.length, 0);
        assert.deepStrictEqual(rec.messages.filter((m) => m.level === 'info').slice(nInfo).map((m) => m.msg), ['Repos: Add to Chat needs the Agents part, which is off or not installed.']);
        rec.commands.set('perch.addToChat', async (spec) => { said.push(spec); return { result: 'added' }; });
        await vscode.commands.executeCommand('gannet.addToChat', { nodeId: (await rowOf('notes.md')).id });
        await vscode.commands.executeCommand('gannet.addToChat', { nodeId: clone.id });
        await vscode.commands.executeCommand('gannet.addToChat', { nodeId: 'made-up' });
        await vscode.commands.executeCommand('gannet.addToChat', {});
        assert.deepStrictEqual(said, [{ paths: [path.join(wsN, 'notes.md')], dir: wsN }, { paths: [path.join(wsN, 'later')], dir: wsN }], 'a row of a workspace\'s tree only');
        rec.commands.delete('perch.addToChat');
        // 2026-12-05: Rename… (note 510): the menu asks the page for its box; the page names the row, VS Code renames it
        fs.writeFileSync(path.join(wsN, 'ren.txt'), 'x');
        const renRow = await rowOf('ren.txt');
        const sent = view._posted.length;
        await vscode.commands.executeCommand('gannet.rename', { webviewSection: 'row', viewItem: 'ws-file', nodeId: renRow.id });
        assert.deepStrictEqual(view._posted.slice(sent), [{ type: 'renameOpen', id: renRow.id }]);
        await vscode.commands.executeCommand('gannet.rename', { nodeId: 'made-up' });
        await vscode.commands.executeCommand('gannet.rename', {});
        assert.strictEqual(view._posted.length, sent + 1, 'a row of a workspace\'s tree only');
        await view._send({ type: 'renameCheck', id: clone.id, name: 'later2' });
        assert.deepStrictEqual(view._posted.at(-1), { type: 'renameCheck', id: clone.id, name: 'later2', ok: false, message: "Can't rename: it is a local copy Repos lists.", same: false });
        const nEdits = rec.edits.length;
        opts.applyFails = true;
        await view._send({ type: 'rename', id: renRow.id, name: 'ren2.txt' });
        assert.deepStrictEqual(view._posted.at(-1), { type: 'renameError', id: renRow.id, name: 'ren2.txt', message: "VS Code didn't rename it." });
        assert.ok(fs.existsSync(path.join(wsN, 'ren.txt')) && !fs.existsSync(path.join(wsN, 'ren2.txt')));
        opts.applyFails = false;
        await view._send({ type: 'rename', id: clone.id, name: 'later2' });
        assert.strictEqual(rec.edits.length, nEdits + 1, 'a copy is not renamed (only the failed try above reached VS Code)');
        const at = view._posted.length;
        await view._send({ type: 'rename', id: renRow.id, name: 'ren2.txt' });
        assert.ok(!fs.existsSync(path.join(wsN, 'ren.txt')) && fs.existsSync(path.join(wsN, 'ren2.txt')));
        const edit = rec.edits.at(-1);
        assert.deepStrictEqual(edit.map((e) => [e.from.fsPath, e.to.fsPath, e.opts]), [[path.join(wsN, 'ren.txt'), path.join(wsN, 'ren2.txt'), { overwrite: false }]]);
        assert.ok(edit[0].from instanceof Uri, 'as Uris');
        const after = view._posted.slice(at).map((m) => m.type);
        assert.deepStrictEqual(after.slice(0, 2), ['renamed', 'reset']);
        assert.deepStrictEqual(view._posted[at], { type: 'renamed', id: renRow.id, to: renRow.id.replace(/d:ren\.txt$/, 'd:ren2.txt') });
        fs.rmSync(path.join(wsN, 'ren2.txt'));
        // 2026-12-05: Delete… on a row of either side, Delete Local Copy… on a copy; neither in the palette, nor on Add to Chat's many rows
        const menu = (id) => manifest.contributes.menus['webview/context'].find((m) => m.command === id);
        assert.deepStrictEqual([menu('gannet.delete').when, menu('gannet.delete').group], ["webviewId == 'gannet.main' && webviewSection == 'row' && viewItem =~ /^(ws|disk)-(dir|file)$|^newfolder$/", '9_delete@2']);
        assert.deepStrictEqual([menu('gannet.deleteLocalCopy').when, menu('gannet.deleteLocalCopy').group], ["webviewId == 'gannet.main' && webviewSection == 'row' && viewItem =~ /^(checkout|repo)-local/", '9_delete@2']);
        assert.ok(menu('gannet.addToChat').when.endsWith(' && !gannetMany'));
        assert.deepStrictEqual([menu('gannet.rename').when, menu('gannet.rename').group], ["webviewId == 'gannet.main' && webviewSection == 'row' && viewItem =~ /^(ws|disk)-(dir|file)$/ && !gannetMany", '9_delete@1']);
        assert.strictEqual(manifest.contributes.menus.commandPalette.find((m) => m.command === 'gannet.rename').when, 'false');
        assert.deepStrictEqual(manifest.contributes.commands.find((m) => m.command === 'gannet.rename'), { command: 'gannet.rename', title: 'Rename…', category: 'Repos' });
        assert.strictEqual(manifest.contributes.menus.commandPalette.find((m) => m.command === 'gannet.deleteLocalCopy').when, 'false');
        assert.deepStrictEqual(manifest.contributes.commands.find((m) => m.command === 'gannet.deleteLocalCopy'), { command: 'gannet.deleteLocalCopy', title: 'Delete Local Copy…', category: 'Repos' });
        assert.strictEqual(manifest.contributes.menus.commandPalette.find((m) => m.command === 'gannet.addToChat').when, 'false');
        assert.ok(manifest.contributes.menus['webview/context'].some((m) => m.command === 'gannet.addToChat' && m.when.includes('viewItem =~ /^ws-(dir|file)$/')), 'on a right-click of a workspace\'s folder or file');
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
    // 0.4.0: one webview view, and the hidden one with the cat's count; right-click menus on its rows; title buttons on it
    assert.deepStrictEqual(manifest.contributes.views.gannet, [{ type: 'webview', id: 'gannet.main', name: '' }, { id: 'gannet.badge', name: 'Badge', when: 'false' }]);
    assert.ok(!('view/item/context' in manifest.contributes.menus));
    assert.ok(manifest.contributes.menus['webview/context'].length > 0);
    // on a row, or (2026-12-13) a workspace's line: its Remove from List
    for (const m of manifest.contributes.menus['webview/context']) {
      assert.ok(m.when.startsWith("webviewId == 'gannet.main' && webviewSection == 'row'")
        || (m.command === 'gannet.removeWorkspace' && m.when === "webviewId == 'gannet.main' && webviewSection == 'workspace'"), m.when);
    }
    for (const m of manifest.contributes.menus['view/title']) assert.strictEqual(m.when, m.command === 'gannet.openCentralPermissions' ? 'view == gannet.main && config.agenticWorks.agents.enabled' : 'view == gannet.main');
    // an account is added from GitHub's own line, or the palette; the title has no + (Sean, 2026-12-29)
    assert.deepStrictEqual(manifest.contributes.menus['view/title'].map((m) => m.command), ['gannet.refresh', 'gannet.openCentralPermissions']);
    assert.ok(!manifest.contributes.menus.commandPalette.some((m) => m.command === 'gannet.addAccount'));
    // 0.5.0: the new-folder commands, hidden from the palette, on the newfolder row
    for (const id of ['gannet.newFolder', 'gannet.moveNewFolder', 'gannet.forgetNewFolder']) {
      assert.ok(manifest.contributes.commands.some((cm) => cm.command === id), id);
      assert.strictEqual(manifest.contributes.menus.commandPalette.find((m) => m.command === id).when, 'false', id);
    }
    const wctx = manifest.contributes.menus['webview/context'];
    for (const id of ['gannet.moveNewFolder', 'gannet.forgetNewFolder', 'gannet.revealLocal', 'gannet.addToWorkspace']) {
      assert.ok(wctx.some((m) => m.command === id && /newfolder/.test(m.when)), id + ' on a new folder');
    }
    // one command, one name: in the menu, in the repo's tab and in what Repos says of it
    assert.strictEqual(manifest.contributes.commands.find((cm) => cm.command === 'gannet.addToWorkspace').title, 'Add to Window');
    // a copy the window hasn't has that one; one that joined has Remove from Window in its place; the window's first
    // folder neither (note 151)
    assert.strictEqual(manifest.contributes.commands.find((cm) => cm.command === 'gannet.removeFromWindow').title, 'Remove from Window');
    assert.strictEqual(manifest.contributes.menus.commandPalette.find((m) => m.command === 'gannet.removeFromWindow').when, 'false');
    const inMenu = (id) => wctx.filter((m) => m.command === id).map((m) => [m.when, m.group]);
    const ONE_COPY = "webviewId == 'gannet.main' && webviewSection == 'row' && viewItem =~ /^((repo|checkout)-local|newfolder$)/";
    assert.deepStrictEqual([inMenu('gannet.addToWorkspace'), inMenu('gannet.removeFromWindow')],
      [[[`${ONE_COPY} && !gannetWindow`, '1_checkout@4']], [[`${ONE_COPY} && gannetWindow == 'more'`, '1_checkout@4']]]);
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

    // a repo tab's branch (note 521) is read with the part's GitHub client, and a pick is kept under the home the part
    // was started with, never the real one; so is the file of the page in front, for the chat
    {
      const hR = path.join(t, 'hR');
      fs.mkdirSync(hR);
      const SHA = '4e2f9a1b2c3d4e5f60718293a4b5c6d7e8f90a1b';
      const runR = async (cmd, args) => (cmd === 'gh' && args.join(' ') === 'auth status --hostname github.com'
        ? { code: 0, stdout: 'Logged in to github.com account lee (keyring)\n', stderr: '' } : run(cmd, args));
      const fetchR = async (url) => ({ status: 200, ok: true, headers: { get: () => null }, text: async () => '',
        json: async () => (url === 'https://api.github.com/repos/acme/widgets' ? { full_name: 'acme/widgets', default_branch: 'main' }
          : url === 'https://api.github.com/repos/acme/widgets/branches/main' ? { name: 'main' }
            : url === `https://api.github.com/repos/acme/widgets/commits/${SHA}` ? { sha: SHA, author: { login: 'lee' }, html_url: `https://github.com/acme/widgets/commit/${SHA}`,
              commit: { message: 'Cache the token per account', author: { name: 'Lee' }, committer: { date: '2026-11-29T08:00:00Z' } }, stats: { additions: 1, deletions: 0 }, files: [] }
              : []) });
      const c = { globalState: makeMemento(), subscriptions: [], globalStorageUri: Uri.file(path.join(t, 'store-r')), extensionPath: path.join(__dirname, '..') };
      await ext.activateWith(c, { run: runR, fetch: fetchR, home: hR });
      // the PRs part, faked: where open PRs go, and the open PRs into main
      const prsPart = [
        vscode.commands.registerCommand('kestrel.repoBases', async () => ({ ok: true, bases: [], total: 0 })),
        vscode.commands.registerCommand('kestrel.repoPulls', async () => ({ ok: true, total: 1, pulls: [{ number: 7, title: 'Keep the list', author: 'lee',
          updatedAt: '2026-12-15T08:00:00Z', url: 'https://github.com/acme/widgets/pull/7', state: { text: 'can merge', dot: 'green' } }] })),
      ];
      assert.strictEqual(await vscode.commands.executeCommand('gannet.openRepoPanel', { repo: 'acme/widgets', account: 'lee' }), 'shown');
      const tab = rec.panels.at(-1);
      const links = () => tab.webview.posted.at(-1).view.links;
      for (let i = 0; i < 500 && !(links() && links().branch === 'main'); i++) await new Promise((r) => setTimeout(r, 2));
      assert.deepStrictEqual(links(), { shown: 'prs', branch: 'main', choices: [{ name: 'main', count: 0 }] }, 'GitHub\'s default, which it has');
      await tab.webview._send({ type: 'branch', name: 'main' });
      assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(hR, '.config', 'agentic-works', 'repo-branches.json'), 'utf8')), { 'acme/widgets': 'main' });
      // the list read is kept in the part's storage folder, for the next tab with none to show (note 520, "The PR list")
      assert.strictEqual(tab.webview.posted.at(-1).view.body.kind, 'list');
      const listsDir = path.join(t, 'store-r', 'pull-lists');
      const keptFiles = fs.existsSync(listsDir) ? fs.readdirSync(listsDir) : [];
      assert.strictEqual(keptFiles.length, 1, keptFiles.join());
      assert.ok(fs.readFileSync(path.join(listsDir, keptFiles[0]), 'utf8').includes('Keep the list'));
      // told by the PRs part of a PR changed in its panel: the list in view is read again
      const asked = () => rec.executed.filter((e) => e.id === 'kestrel.repoPulls').length, before = asked();
      await vscode.commands.executeCommand('gannet.pullChanged', { repo: 'acme/widgets', number: 7 });
      await new Promise((r) => setTimeout(r, 5));
      assert.strictEqual(asked(), before + 1);
      assert.ok(!manifest.contributes.commands.some((cm) => cm.command === 'gannet.pullChanged'), 'not in the manifest');
      for (const d of prsPart) d.dispose();
      // the page in front, named by a command for the Agents part that no manifest declares
      assert.ok(rec.commands.has('gannet.activeRepoPageFile'), 'registered gannet.activeRepoPageFile');
      assert.ok(!manifest.contributes.commands.some((cm) => cm.command === 'gannet.activeRepoPageFile'), 'not in the manifest');
      assert.strictEqual(await vscode.commands.executeCommand('gannet.activeRepoPageFile'), null, 'a list: no page');
      await tab.webview._send({ type: 'commit', sha: SHA });
      const shared = path.join(hR, '.cache', 'agentic-works');
      const file = path.join(shared, 'copies', 'repos', 'acme', 'widgets', `commit-${SHA.slice(0, 12)}.md`);
      assert.deepStrictEqual(await vscode.commands.executeCommand('gannet.activeRepoPageFile'), { path: file, label: 'commit' });
      assert.ok(fs.readFileSync(file, 'utf8').startsWith('# Commit 4e2f9a1 in acme/widgets: Cache the token per account\n'));
      // and which commit a page's file holds, as its Ask names it (note 224): only a file under copies/repos, or one of
      // the two current files at the top of the shared folder
      assert.ok(!manifest.contributes.commands.some((cm) => cm.command === 'gannet.itemChatOfFile'), 'not in the manifest');
      const spec = await vscode.commands.executeCommand('gannet.itemChatOfFile', file);
      assert.deepStrictEqual([spec.key, spec.name], ['commit:acme/widgets@' + SHA, '4e2f9a1']);
      const forged = path.join(hR, 'forged.md'); fs.copyFileSync(file, forged);
      assert.strictEqual(await vscode.commands.executeCommand('gannet.itemChatOfFile', forged), null, 'outside the pages');
      // the current file (written whole at the top of the shared folder, with the time line over the page)
      const current = path.join(shared, 'current-commit.md');
      assert.ok(fs.existsSync(current), 'current-commit.md is at the top of the shared folder');
      assert.ok(!fs.existsSync(path.join(shared, 'copies', 'repos', 'current-commit.md')), 'and not beside the pages');
      assert.strictEqual((await vscode.commands.executeCommand('gannet.itemChatOfFile', current)).key, 'commit:acme/widgets@' + SHA);
      // nothing else at the top counts, whatever its head: a sibling of another part, a page's copy under another name
      for (const other of ['current.teams', 'current-other.md', 'current-pr.md.1.tmp', 'copy.md']) {
        const f = path.join(shared, other); fs.copyFileSync(file, f);
        assert.strictEqual(await vscode.commands.executeCommand('gannet.itemChatOfFile', f), null, other + ' is refused');
      }
      assert.strictEqual(await vscode.commands.executeCommand('gannet.itemChatOfFile', path.join(path.dirname(file), 'pr-1.md')), null, 'no such file');
      assert.strictEqual(await vscode.commands.executeCommand('gannet.itemChatOfFile', 7), null);
      for (const d of c.subscriptions.splice(0)) d.dispose();
      await ext.deactivate();
    }

    // a copy's path alone (note 710, "Opened by a path"): a copy with no login of its own, of a repo an account's list
    // has, is read with that account, and the tab is titled as GitHub spells the repo
    {
      const hP = path.join(t, 'hP');
      const copy = path.join(t, 'acme-widgets-copy');
      fs.mkdirSync(hP); fs.mkdirSync(copy);
      const runP = async (cmd, args) => (cmd === 'gh' && args.join(' ') === 'auth status --hostname github.com'
        ? { code: 0, stdout: 'Logged in to github.com account lee (keyring)\n', stderr: '' } : run(cmd, args));
      const listed = [{ full_name: 'Acme/Widgets', owner: { login: 'Acme' }, name: 'Widgets', clone_url: bare,
        html_url: 'https://github.com/Acme/Widgets', default_branch: 'main' }];
      const fetchP = async (url) => ({ status: 200, ok: true, headers: { get: () => null }, text: async () => '',
        json: async () => (/\/user\/repos/.test(String(url)) ? listed : []) });
      const workspaceState = makeMemento();
      const c = { globalState: makeMemento(), workspaceState, subscriptions: [],
        globalStorageUri: Uri.file(path.join(t, 'store-p')), extensionPath: path.join(__dirname, '..') };
      await ext.activateWith(c, { run: runP, fetch: fetchP, home: hP });
      const st = ext._state();
      await st.tree.getChildren();
      for (let i = 0; i < 500 && !st.tree.listedBy('acme/widgets'); i++) await new Promise((r) => setTimeout(r, 5));
      const who = st.tree.listedBy('acme/widgets');
      assert.ok(who, 'the sidebar lists the repo');
      await st.local.remember('acme/widgets', { path: copy, login: null });
      assert.strictEqual(await vscode.commands.executeCommand('gannet.openPermissions', { path: copy }), 'shown');
      const tab = rec.panels.at(-1);
      assert.strictEqual(tab.title, 'Widgets', 'titled as GitHub spells it');
      const keptFor = (workspaceState.get('gannet.repoTabs.v1') || {})['acme/widgets'];
      assert.strictEqual(keptFor, who.login, 'the account the sidebar lists it under');
      tab.dispose();
      for (const d of c.subscriptions.splice(0)) d.dispose();
      await ext.deactivate();
    }

    // a copy's pin and Check Out Another Copy are in its repo's tab (Sean, 2026-12-22): the tab pins the copy for its
    // account as the row's menu does, and checks out as Check Out does, asking where as a copy is here already
    {
      const hK = path.join(t, 'hK'), dirK = path.join(hK, 'code'), copy = path.join(dirK, 'widgets');
      fs.mkdirSync(dirK, { recursive: true });
      const url = 'https://github.com/acme/widgets.git';
      sh(`git clone -q "${bare}" widgets && git -C widgets remote set-url origin ${url}`, dirK);
      const runK = async (cmd, args) => (cmd === 'gh' && args.join(' ') === 'auth status --hostname github.com'
        ? { code: 0, stdout: 'Logged in to github.com account lee (keyring)\n', stderr: '' } : run(cmd, args));
      const row = (owner, name) => ({ full_name: `${owner}/${name}`, owner: { login: owner }, name, clone_url: `https://github.com/${owner}/${name}.git`,
        html_url: `https://github.com/${owner}/${name}`, default_branch: 'main' });
      const fetchK = async (u) => ({ status: 200, ok: true, headers: { get: () => null }, text: async () => '', json: async () => (/\/user\/repos/.test(String(u)) ? [row('acme', 'widgets')] : []) });
      const c = seed(ctx('storeK'), 'gannet.workspaces', [dirK]);
      await ext.activateWith(c, { run: runK, fetch: fetchK, home: hK });
      const st = ext._state();
      await st.tree.getChildren();
      for (let i = 0; i < 500 && !st.tree.listedBy('acme/widgets'); i++) await new Promise((r) => setTimeout(r, 5));
      const tabOf = async (spec) => {
        assert.strictEqual(await vscode.commands.executeCommand('gannet.openRepoPanel', { account: 'lee', ...spec }), 'shown');
        return rec.panels.at(-1);
      };
      const header = (p) => p.webview.posted.filter((m) => m.view).at(-1).view.header;
      const outNow = () => (machine(c)['gannet.copiesOut'] || {}).lee || {};
      const tab = await tabOf({ repo: 'acme/widgets', copy });
      assert.deepStrictEqual([header(tab).copy, header(tab).pinned], [copy, true]);
      await tab.webview._send({ type: 'removeRecent', path: copy });
      assert.deepStrictEqual([outNow(), header(tab).pinned], [{ 'acme/widgets': [copy] }, false], 'out of Recent, and the tab says so');
      await tab.webview._send({ type: 'addRecent', path: copy });
      assert.deepStrictEqual([outNow(), header(tab).pinned], [{}, true]);
      // Check Out Another Copy: closed without a pick, nothing; a pick, a clone there from GitHub's address (kept from
      // the network here by git's own insteadOf), which the tab then lists
      const here = () => fs.readdirSync(dirK).sort(), told = rec.messages.length;
      opts.quickPick = () => undefined;
      await tab.webview._send({ type: 'checkout' });
      assert.deepStrictEqual([rec.quickPicks.at(-1).opts.title, rec.quickPicks.at(-1).items.map((i) => [i.label, i.description])],
        ['Check out acme/widgets to…', [['~/code', 'has widgets'], ['Other folder…', undefined]]]);
      assert.deepStrictEqual([here(), rec.messages.length], [['widgets'], told], 'and says nothing');
      const env = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `url.${bare}.insteadOf`, GIT_CONFIG_VALUE_0: url };
      const was = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
      Object.assign(process.env, env);
      opts.quickPick = (items) => items[0];
      try { await tab.webview._send({ type: 'checkout' }); } finally {
        opts.quickPick = undefined;
        for (const [k, v] of Object.entries(was)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
      }
      const second = path.join(dirK, 'acme-widgets');
      assert.deepStrictEqual(here(), ['acme-widgets', 'widgets'], JSON.stringify(rec.messages.at(-1)));
      assert.strictEqual(sh('git config --local credential.https://github.com.username', second).trim(), 'lee', 'it pushes as the tab\'s account');
      assert.deepStrictEqual([[...header(tab).copies].sort(), header(tab).copy, header(tab).pinned], [[second, copy], copy, true], 'the tab stays on its copy');
      // each copy has its own pin: one taken out or put back leaves the other as it was
      const pinOf = async (dir) => { await tab.webview._send({ type: 'copy', path: dir }); return header(tab).pinned; };
      const after = async (type, dir) => { await tab.webview._send({ type, path: dir }); return [await pinOf(copy), await pinOf(second)]; };
      assert.deepStrictEqual(await after('removeRecent', copy), [false, true]);
      assert.deepStrictEqual(await after('removeRecent', second), [false, false]);
      assert.deepStrictEqual(await after('addRecent', second), [false, true]);
      assert.deepStrictEqual(await after('addRecent', copy), [true, true]);
      tab.dispose();
      // a repo here that the account's list doesn't have has no row under the account, so its tab has neither
      const gears = path.join(dirK, 'gears');
      sh(`git clone -q "${bare}" gears && git -C gears remote set-url origin https://github.com/acme/gears.git`, dirK);
      await st.local.scan(dirK);
      const other = await tabOf({ repo: 'acme/gears', copy: gears });
      assert.deepStrictEqual([header(other).copy, 'pinned' in header(other)], [gears, false]);
      const asked = rec.quickPicks.length;
      for (const m of [{ type: 'removeRecent', path: gears }, { type: 'checkout' }]) await other.webview._send(m);
      for (const none of [undefined, {}]) await vscode.commands.executeCommand('gannet.checkout', none);
      assert.deepStrictEqual([outNow(), rec.quickPicks.length], [{}, asked], 'and a click does nothing, nor Check Out with no repo');
      other.dispose();
      for (const d of c.subscriptions.splice(0)) d.dispose();
      await ext.deactivate();
      // the window reloaded: a tab VS Code brings back is drawn while the part still starts, before it has its tree, and
      // gets the pin once it has it: the lists kept on disk have the repo
      let go, starting = false;
      const held = new Promise((r) => { go = r; });   // the token server's start, one of the slow ones before the tree
      const c2 = { ...ctx('storeK'), workspaceState: makeMemento({ 'gannet.repoTabs.v1': { 'acme/widgets': 'lee' } }) };
      const started = ext.activateWith(c2, { run: runK, fetch: fetchK, home: hK, startServer: async () => { starting = true; await held; throw new Error('no sockets here'); } });
      for (let i = 0; i < 1000 && !starting; i++) await new Promise((r) => setTimeout(r, 5));
      const logged = () => rec.outputs.filter((o) => o.name === 'Repos').flatMap((o) => o.lines), before = logged().length;
      const back = vscode.window.createWebviewPanel('gannet.repo', 'widgets', 1, {});
      await rec.serializers['gannet.repo'].deserializeWebviewPanel(back, { repo: 'acme/widgets' });
      const bodyOf = (p) => p.webview.posted.filter((m) => m.view).at(-1).view.body.kind;
      for (let i = 0; i < 500 && bodyOf(back) === 'reading'; i++) await new Promise((r) => setTimeout(r, 5));
      assert.notStrictEqual(bodyOf(back), 'reading', 'its page is drawn');
      assert.deepStrictEqual([starting, header(back).copies.length, 'pinned' in header(back)], [true, 2, false], 'with no pin yet');
      assert.deepStrictEqual(logged().slice(before), [], 'which is no fault to log');
      assert.strictEqual(header(back).add && header(back).add.title, `Add ~/code/${path.basename(header(back).copy)} to this window?`, 'Add to Window needs no tree');
      go();
      await started;
      assert.strictEqual(header(back).pinned, true, 'and with it once the tree is there');
      back.dispose();
      for (const d of c2.subscriptions.splice(0)) d.dispose();
      await ext.deactivate();
    }

    // after the yes of Add to Window (note 510, "Add to Window") VS Code starts the extensions again, in what is another
    // workspace to it, with nothing kept of the window before, whose tabs nobody hears. They load the window again, and
    // the account each repo's tab reads with goes along
    {
      const hW = path.join(t, 'hW'), dirW = path.join(hW, 'code'), copy = path.join(dirW, 'widgets'), ws = path.join(tmp, 'ws');
      fs.mkdirSync(dirW, { recursive: true });
      sh(`git clone -q "${bare}" widgets && git -C widgets remote set-url origin https://github.com/acme/widgets.git`, dirW);
      const runW = async (cmd, args) => (cmd === 'gh' && args.join(' ') === 'auth status --hostname github.com'
        ? { code: 0, stdout: 'Logged in to github.com account lee (keyring)\n', stderr: '' } : run(cmd, args));
      const fetchW = async () => ({ status: 200, ok: true, headers: { get: () => null }, text: async () => '', json: async () => [] });
      const was = { folders: opts.folders, workspaceFile: opts.workspaceFile, remoteName: opts.remoteName, web: opts.web };
      // what every window reads, and a window's own, as VS Code keeps them: read back at once, written down a moment later.
      // One can refuse a key
      const slowly = (kept) => {
        const m = makeMemento(kept), down = makeMemento(kept);
        return { ...m, written: down.get, async update(k, v) {
          if (k === this.refuses) throw new Error('the disk is full');
          m.update(k, v); await new Promise((r) => setTimeout(r, 5)); await down.update(k, v);
        } };
      };
      const said = () => rec.outputs.at(-1).lines.filter((l) => l.includes('the disk is full')).length;
      const globalState = slowly(), ACCOUNTS = 'gannet.repoTabs.v1', LEFT = 'gannet.added.v1';
      /** The extensions started in a window of these folders; `use` then has its workspace's own memory and the clock. */
      const startedIn = async (folders, o, use, kept) => {
        Object.assign(opts, { folders: [...folders], workspaceFile: undefined, remoteName: undefined, web: undefined, refuseFolders: false, ...o });
        const c = { ...seed(ctx('storeW'), 'gannet.workspaces', [dirW]), globalState, workspaceState: slowly(kept) };
        const loaded = [];   // what was written down as the window was loaded again: all that its next start has
        rec.commands.set('workbench.action.reloadWindow', () => { loaded.push([c.workspaceState.written(ACCOUNTS), globalState.written(LEFT)]); });
        await ext.activateWith(c, { run: runW, fetch: fetchW, home: hW, now: () => o.at || 1000000 });
        try { return await use({ c, loaded }); } finally {
          rec.commands.delete('workbench.action.reloadWindow');
          for (const d of c.subscriptions.splice(0)) d.dispose();
          await ext.deactivate();
        }
      };
      /** The yes in the tab of acme/widgets; the folders the window has after it. */
      const yes = (folders, o = {}) => startedIn(folders, o, async ({ c, loaded }) => {
        assert.strictEqual(await vscode.commands.executeCommand('gannet.openRepoPanel', { repo: 'acme/widgets', account: 'lee', copy }), 'shown');
        await rec.panels.at(-1).webview._send({ type: 'addToWindow', path: copy });
        assert.deepStrictEqual([opts.folders.at(-1), c.workspaceState.get(ACCOUNTS), loaded], [copy, { 'acme/widgets': 'lee' }, []]);
        return [...opts.folders];
      });
      /** The accounts the window's tabs have, and for each time it was loaded again what its next start has. */
      const seen = ({ c, loaded }) => [c.workspaceState.get(ACCOUNTS), loaded];
      const LEE = { 'acme/widgets': 'lee' }, KIM = { 'acme/widgets': 'kim' };
      // what the next start needs is written down before VS Code is asked for the folder: it may end the extensions at once
      {
        const update = vscode.workspace.updateWorkspaceFolders, before = [];
        vscode.workspace.updateWorkspaceFolders = (...a) => { before.push(globalState.written(LEFT)); return update(...a); };
        try { await yes([ws]); } finally { vscode.workspace.updateWorkspaceFolders = update; }
        assert.deepStrictEqual(before, [{ folders: [ws, copy].map((p) => String(Uri.file(p))), accounts: LEE }]);
      }
      // on the desktop, from a window of one folder and from one of none: loaded again, once, with the accounts
      for (const from of [[ws], []]) {
        const both = await yes(from);
        assert.deepStrictEqual([both, globalState.written(LEFT).accounts], [[...from, copy], LEE]);
        assert.deepStrictEqual(await startedIn(both, { workspaceFile: 'untitled' }, seen), [LEE, [[LEE, undefined]]]);
        assert.deepStrictEqual(await startedIn(both, { workspaceFile: 'untitled' }, seen), [undefined, []], 'and never again');
      }
      // the tabs of ours that stood in that window have no page, as after any start of the extensions alone: new ones
      // take their place then (note 520, "After the extensions restart"), but none in a window that is loaded again
      {
        const stands = (viewType, label, viewColumn) => ({ viewColumn, isActive: viewColumn === 1, tabs: [{ label, isActive: true, input: { viewType: `mainThreadWebview-${viewType}` } }] });
        const made = async ({ loaded }) => {
          const before = rec.panels.length;
          await new Promise((r) => setTimeout(r, 1100));
          return [loaded.length, rec.panels.slice(before).map((p) => p.title)];
        };
        const starts = async (o, kept) => {
          vscode.window.tabGroups.all = [stands('gannet.repo', 'widgets', 1), stands('gannet.permissions', '~/code', 2)];
          try { return await startedIn([ws, copy], { workspaceFile: 'untitled', ...o }, made, kept); } finally { vscode.window.tabGroups.all = []; }
        };
        const SSH = { remoteName: 'ssh-remote' }, KEPT = { [ACCOUNTS]: LEE }, NEW = [0, ['widgets', '~/code']];
        await yes([ws]);
        assert.deepStrictEqual([await starts(), await starts({}, KEPT)], [[1, []], NEW]);
        // nor is it loaded again over SSH, where VS Code has done so, nor when what was left can't be taken away
        await yes([ws], SSH);
        assert.deepStrictEqual(await starts(SSH), NEW);
        await yes([ws]);
        globalState.refuses = LEFT;
        assert.deepStrictEqual(await starts({}, KEPT), NEW);
        globalState.refuses = null;
      }
      // over SSH VS Code has loaded it by itself: only the accounts are taken. In a browser it has opened the new workspace
      // with no tabs: nothing is, and none is left for another window
      for (const [o, want] of [[{ remoteName: 'ssh-remote' }, [LEE, []]], [{ web: true, remoteName: 'localhost:8800' }, [undefined, []]]]) {
        const both = await yes([ws], o);
        assert.deepStrictEqual(await startedIn(both, { ...o, workspaceFile: 'untitled' }, seen), want);
        assert.strictEqual(globalState.get(LEFT), undefined);
      }
      // the first folder of a workspace: the same one goes on, and what it kept is its own
      {
        const one = await yes([], { workspaceFile: '/w/acme.code-workspace' });
        assert.deepStrictEqual(await startedIn(one, { workspaceFile: '/w/acme.code-workspace' }, seen, { [ACCOUNTS]: KIM }), [KIM, [[KIM, undefined]]]);
      }
      // another window that starts meanwhile, of other folders: nothing. This one however late: VS Code may have asked first
      // whether the new folder is trusted, and starts no extensions in a window that it doesn't trust until it does
      const both = await yes([ws]);
      for (const folders of [[ws], [copy, ws], [ws, copy, tmp]]) assert.deepStrictEqual(await startedIn(folders, { workspaceFile: 'untitled' }, seen), [undefined, []]);
      assert.deepStrictEqual(await startedIn(both, { workspaceFile: 'untitled', at: 1000000 + 30 * 24 * 3600 * 1000 }, seen), [LEE, [[LEE, undefined]]]);
      // VS Code didn't add the folder: nothing is left of that yes. What another window has left stays
      const refused = (folders, o) => startedIn(folders, { ...o, refuseFolders: true }, async () => {
        await vscode.commands.executeCommand('gannet.openRepoPanel', { repo: 'acme/widgets', account: 'lee', copy });
        await rec.panels.at(-1).webview._send({ type: 'addToWindow', path: copy });
        assert.deepStrictEqual([opts.folders, rec.messages.at(-1).msg], [folders, `VS Code did not add ${copy} to this window.`]);
        return !!globalState.written(LEFT);
      });
      await yes([ws]);
      assert.deepStrictEqual([await refused([tmp], { workspaceFile: 'untitled' }), await refused([ws])], [true, false]);
      // what can't be written is logged, and the folder is added all the same. What can't be taken away again loads nothing:
      // the window would be loaded again and again
      globalState.refuses = LEFT;
      await yes([ws]);
      assert.strictEqual(said(), 1);
      globalState.refuses = null;
      const again = await yes([ws]);
      globalState.refuses = LEFT;
      assert.deepStrictEqual(await startedIn(again, { workspaceFile: 'untitled' }, seen), [undefined, []]);
      assert.strictEqual(said(), 1);
      globalState.refuses = null;
      // a folder that is just added to a workspace: nothing is left for a start
      await globalState.update(LEFT, undefined);
      await yes([ws], { workspaceFile: 'untitled' });
      assert.deepStrictEqual(await startedIn([ws, copy], { workspaceFile: 'untitled' }, seen), [undefined, []]);
      Object.assign(opts, was);
    }

    // the ↓ that pulls (note 510, "The arrow that pulls"): a copy's row and its repo's tab say the same of it, from one
    // store that asks GitHub once for both; a click in either gets the commits as the account the repo is listed under,
    // though origin's address is an SSH one
    {
      const HTTPS = 'https://github.com/acme/widgets.git', SSH = 'git@github.com:acme/widgets.git';
      const hD = path.join(t, 'hD'), dirD = path.join(hD, 'code'), copy = path.join(dirD, 'widgets');
      const hub = path.join(t, 'widgets.git'), lee = path.join(t, 'lee-widgets');
      fs.mkdirSync(dirD, { recursive: true });
      sh(`git clone -q --bare "${src}" "${hub}" && git clone -q "${hub}" "${lee}" && git clone -q "${hub}" "${copy}" && git -C "${copy}" remote set-url origin ${SSH}`, t);
      const headOf = (dir) => sh('git rev-parse main', dir).trim();
      const push = (msg) => sh(`git commit -q --allow-empty -m ${msg} && git push -q origin main`, lee);
      const was = headOf(copy);
      push('two'); push('three');
      // the bare repo in GitHub's place: what is sent to acme/widgets over HTTPS goes there, and git may use no protocol
      // but its own files, so nothing here reaches the network
      const signedIn = [];
      const runD = (cmd, args, o = {}) => {
        if (cmd === 'gh' && args.join(' ') === 'auth status --hostname github.com') return Promise.resolve({ code: 0, stdout: 'Logged in to github.com account lee (keyring)\n', stderr: '' });
        if (cmd !== 'git') return run(cmd, args);
        const env = { ...(o.env || process.env), GIT_ALLOW_PROTOCOL: 'file' };
        for (const [k, v] of Object.entries(env)) if (/^GIT_CONFIG_KEY_/.test(k) && v === `url.${HTTPS}.insteadOf`) env[k] = `url.${hub}.insteadOf`;
        if (args.includes('fetch')) signedIn.push(Object.values(env).includes('Authorization: Basic ' + Buffer.from('x-access-token:gho_test').toString('base64')));
        return runProcess(cmd, args, { ...o, env });
      };
      const asked = [];
      const fetchD = async (u) => {
        const at = new URL(String(u)).pathname, between = (/\/compare\/(\w+)\.\.\.(\w+)$/.exec(at) || []).slice(1);
        if (between.length || at.includes('/commits/heads/')) asked.push(at);
        return { status: 200, ok: true, headers: { get: () => null }, text: async () => headOf(hub),
          json: async () => (at === '/user/repos' ? [{ full_name: 'acme/widgets', owner: { login: 'acme' }, name: 'widgets', clone_url: HTTPS, html_url: 'https://github.com/acme/widgets', default_branch: 'main' }]
            : between.length ? { ahead_by: Number(sh(`git rev-list --count ${between.join('..')}`, hub)) } : []) };
      };
      vscode.accounts.length = 0;   // gh's lee only
      const c = seed(ctx('storeD'), 'gannet.workspaces', [dirD]);
      await ext.activateWith(c, { run: runD, fetch: fetchD, home: hD });
      const store = ext._state().sidebar.behind;
      const until = async (what, ok) => { for (let i = 0; i < 1000 && !ok(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(ok(), what); };
      const view = vscode._resolveView('gannet.main');
      const rowOf = (label) => view._posted.filter((m) => m.type === 'rows').flatMap((m) => m.rows).filter((r) => r.label === label).at(-1);
      const inSidebar = () => { const m = view._posted.filter((x) => x.type === 'behind' && x.root === copy).at(-1); return m && m.behind && m.behind.text; };
      await view._send({ type: 'ready' });
      await until('the owner', () => rowOf('acme'));
      await view._send({ type: 'expand', id: rowOf('acme').id });
      await until('the ↓ in the sidebar', () => inSidebar());
      assert.strictEqual(await vscode.commands.executeCommand('gannet.openRepoPanel', { repo: 'acme/widgets', account: 'lee', copy }), 'shown');
      const tab = rec.panels.at(-1);
      const inTab = () => { const { behind } = tab.webview.posted.filter((m) => m.view).at(-1).view.header; return behind && behind.text; };
      assert.deepStrictEqual([inSidebar(), inTab()], ['2 commits behind', '2 commits behind']);
      assert.deepStrictEqual(asked, ['/repos/acme/widgets/commits/heads/main', `/repos/acme/widgets/compare/${was}...${headOf(hub)}`], 'GitHub, asked once for both');
      await tab.webview._send({ type: 'pullBranch', path: copy });
      assert.deepStrictEqual([headOf(copy), inSidebar(), inTab()], [headOf(hub), null, undefined], 'clicked in the tab: gone from both');
      // ⟳ asks at once, the page asking for its rows again after it, and the row's own ↓ does the same
      push('four');
      await vscode.commands.executeCommand('gannet.refresh');
      await view._send({ type: 'ready' });
      await view._send({ type: 'expand', id: rowOf('acme').id });
      await until('the ↓ in both again', () => inSidebar() && inTab());
      assert.deepStrictEqual([inSidebar(), inTab()], ['1 commit behind', '1 commit behind']);
      await view._send({ type: 'act', act: 'pullBranch', id: rowOf('widgets').id });
      assert.deepStrictEqual([headOf(copy), inSidebar(), inTab()], [headOf(hub), null, undefined], 'clicked in the sidebar: gone from both');
      assert.deepStrictEqual(signedIn, [true, true], 'each fetch signed in as the account');
      // it stops with the extension: GitHub is asked nothing more
      tab.dispose();
      for (const d of c.subscriptions.splice(0)) d.dispose();
      await ext.deactivate();
      const n = asked.length;
      push('five');
      store.refresh(); await store.look(copy, 'lee');
      assert.deepStrictEqual([asked.length, store.last(copy)], [n, null]);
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
    // Add GitHub Account (note 110, "GitHub accounts"): gh signs another one in, on the Connections page, so that the PRs
    // tab has it too. With no such page (Repos by itself), or no gh that can hold it, it is VS Code's own sign-in, whose
    // account only Repos has, and the tree lists it; and a VS Code account's Sign in is always that
    {
      const others = vscode._sessionsChanged.listeners.splice(0);
      const enoent = Object.assign(new Error('spawn gh ENOENT'), { code: 'ENOENT' });
      let ghVersion = '2.45.0';
      const runG = async (cmd, args) => { if (cmd === 'gh' && !ghVersion) throw enoent; return cmd === 'gh' && args[0] === '--version' ? { code: 0, stdout: `gh version ${ghVersion}\n`, stderr: '' } : run(cmd, args); };
      const opened = [], signIns = () => rec.sessionCalls.filter((c) => c.opts.createIfNone).length;
      vscode._rec.commands.set('agenticWorks.connections', (o) => { opened.push(o); });
      const c = { globalState: makeMemento(), subscriptions: [], globalStorageUri: Uri.file(path.join(t, 'store-add')), extensionPath: path.join(__dirname, '..') };
      await ext.activateWith(c, { run: runG, fetch, home: path.join(t, 'hAdd') });
      const redrawn = [];
      ext._state().tree.onDidChangeTreeData(() => redrawn.push(1));
      const n = signIns();
      await vscode.commands.executeCommand('gannet.addAccount');
      assert.deepStrictEqual([opened, signIns(), redrawn.length], [[{ row: 'github', add: true }], n, 0], 'the page, with its sign-in begun');
      await vscode.commands.executeCommand('gannet.signIn');
      assert.deepStrictEqual([opened.length, signIns()], [1, n + 1], "a VS Code account's own");
      opts.addAccount = { id: 'k', label: 'kim' };
      ghVersion = ''; redrawn.length = 0;
      await vscode.commands.executeCommand('gannet.addAccount');
      assert.deepStrictEqual([opened.length, signIns(), redrawn.length], [1, n + 2, 1], 'no gh');
      ghVersion = '2.39.2'; redrawn.length = 0;
      await vscode.commands.executeCommand('gannet.addAccount');
      assert.deepStrictEqual([opened.length, signIns(), redrawn.length], [1, n + 3, 1], 'one that holds one account only');
      ghVersion = '2.45.0'; redrawn.length = 0;
      vscode._rec.commands.delete('agenticWorks.connections');
      vscode._extensionsChanged.fire();
      await vscode.commands.executeCommand('gannet.addAccount');
      assert.deepStrictEqual([opened.length, signIns(), redrawn.length], [1, n + 4, 1], 'no Connections page');
      delete opts.addAccount;
      redrawn.length = 0;
      await vscode.commands.executeCommand('gannet.addAccount');
      assert.deepStrictEqual([signIns(), redrawn.length], [n + 5, 0], 'given up: nothing to list');
      vscode.accounts.length = 0;
      vscode._sessionsChanged.listeners.push(...others);
      for (const d of c.subscriptions.splice(0)) d.dispose();
      await ext.deactivate();
    }
    // note 721: pages written before they were hidden go once, the two current files with them; then the pages no window
    // shows go. The pages are under copies/repos, the current files at the top of the shared folder, whose other files
    // (the other parts') are never touched
    {
      const hP = path.join(t, 'hPages');
      const shared = path.join(hP, '.cache', 'agentic-works');
      const dirP = path.join(shared, 'copies', 'repos');
      const putAt = (base, rel) => { const f = path.join(base, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'old'); return f; };
      const put = (rel) => putAt(dirP, rel);
      const current = (name) => putAt(shared, name);
      const old = [put('acme/widgets/pr-4.md'), put('acme/widgets/commit-aaaaaaaaaaaa.md'), current('current-pr.md'), current('current-commit.md')];
      // the other parts' files in the same folders
      const others = [putAt(shared, 'current.teams'), putAt(shared, 'copies/teams/chats/chat-1.md'), putAt(shared, 'copies/jira/issues/ACME-1.md'), putAt(shared, 'current-other.md')];
      const c = ctx('storeP');
      await ext.activateWith(c, { run, fetch, home: hP, startServer: async () => { throw new Error('no sockets here'); } });
      assert.deepStrictEqual(old.map((f) => fs.existsSync(f)), [false, false, false, false], 'the first start clears them');
      assert.ok(fs.existsSync(path.join(dirP, '.hidden-1')), 'once: the marker');
      assert.deepStrictEqual(others.map((f) => fs.readFileSync(f, 'utf8')), ['old', 'old', 'old', 'old'], 'the other parts\' files are left');
      for (const d of c.subscriptions.splice(0)) d.dispose();
      await ext.deactivate();
      // later starts: a page no window shows goes (the sweep), the marker is not cleared again
      const stray = put('acme/widgets/pr-9.md');
      const cur = current('current-pr.md');
      const c2 = ctx('storeP2');
      await ext.activateWith(c2, { run, fetch, home: hP, startServer: async () => { throw new Error('no sockets here'); } });
      assert.strictEqual(fs.existsSync(stray), false, 'swept');
      assert.strictEqual(fs.existsSync(cur), true, 'current-pr.md stays after the once-clear');
      assert.deepStrictEqual(others.map((f) => fs.readFileSync(f, 'utf8')), ['old', 'old', 'old', 'old'], 'and the sweep leaves the other parts\' files');
      for (const d of c2.subscriptions.splice(0)) d.dispose();
      await ext.deactivate();
    }

    // the start's once-clear and sweep at the new places leave repo-pages alone: the old pages and current files of an older
    // version are not this version's to remove. HOME is a fresh temp folder and the part starts with `home` left to its
    // default, which is os.homedir(), so a clear or sweep that looked at the old place would find these
    {
      const hOld = path.join(t, 'hOld');
      fs.mkdirSync(hOld);
      const sharedOld = path.join(hOld, '.cache', 'agentic-works');
      const oldPages = path.join(sharedOld, 'repo-pages');
      const putOld = (base, rel) => { const f = path.join(base, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `old ${rel}\n`); return f; };
      const files = [
        putOld(oldPages, 'acme/widgets/pr-4.md'), putOld(oldPages, 'acme/widgets/commit-aaaaaaaaaaaa.md'),
        putOld(oldPages, 'current-pr.md'), putOld(oldPages, 'current-commit.md'), putOld(oldPages, 'acme/widgets/pr-9.md'),
        // the shared folder's other files, made up here
        putOld(sharedOld, 'current.teams'), putOld(sharedOld, 'copies/teams/chats/chat-1.md'),
      ];
      const before = files.map((f) => fs.readFileSync(f, 'utf8'));
      const hadHome = Object.prototype.hasOwnProperty.call(process.env, 'HOME');
      const homeWas = process.env.HOME;
      process.env.HOME = hOld;
      try {
        assert.strictEqual(os.homedir(), hOld, 'the default home is the temp folder');
        const c = ctx('storeOld');
        await ext.activateWith(c, { run, fetch, startServer: async () => { throw new Error('no sockets here'); } });
        for (const d of c.subscriptions.splice(0)) d.dispose();
        await ext.deactivate();
      } finally {
        if (hadHome) process.env.HOME = homeWas; else delete process.env.HOME;
      }
      assert.ok(fs.existsSync(path.join(sharedOld, 'copies', 'repos', '.hidden-1')), 'the new place was the one cleared (the marker)');
      assert.deepStrictEqual(files.map((f) => fs.readFileSync(f, 'utf8')), before, 'the old place and the other parts\' files are left byte for byte');
      assert.ok(!fs.existsSync(path.join(oldPages, '.hidden-1')), 'no marker in the old place');
    }
    console.log('HOST OK');
    process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(1); });
