'use strict';
// The repo tab's host (note 106, "The buttons and the panel"; note 109, "The tab's branch"): one tab per repo, where it
// opens, the branch it is on, what it reads from the PRs part and draws, what the page's messages may make it do, and
// what it takes back after a reload.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fakeVscode, installVscode, makeMemento, Uri } = require('./stubs');

const vs = fakeVscode();
installVscode(vs);
const rec = vs._rec;
const { createRepoPanels, pickColumn } = require('../src/repoPanel.js');
const { createLocalRepos } = require('../src/localRepos.js');
const { createBranchStore } = require('../src/branchStore.js');
const { createPageFiles, commitText, pullText } = require('../src/pageFiles.js');
const { GitHubError } = require('../src/github.js');
const { timeLine, timeLineOf, withTime } = require('../src/frontTime.js');

// acme/widgets has two copies, the first in a folder named as the design's /git/widgets
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-panel-'));
function copyAt(dir, branch) {
  fs.mkdirSync(path.join(dir, '.git'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.git', 'HEAD'), `ref: refs/heads/${branch}\n`);
  return dir;
}
const WIDGETS = copyAt(path.join(root, 'git', 'widgets'), 'main');
const WIDGETS2 = copyAt(path.join(root, 'git', 'widgets-2'), 'token-cache');
const local = createLocalRepos({ memento: makeMemento() });
local.remember('acme/widgets', { path: WIDGETS, login: 'lee' });
local.remember('acme/widgets', { path: WIDGETS2, login: 'lee' });
const HEADER = { repo: 'acme/widgets', place: `${WIDGETS} · main`, copies: [WIDGETS, WIDGETS2], copy: 0 };
const extensionUri = Uri.file('/ext/repos');
const CHAT = 'mainThreadWebview-perch.session';
const NOT_RUNNING = { kind: 'notRunning', message: 'The PRs part is not running.' };

// the Repos part's own GitHub client, faked: each method answers from `gh`, and every call is kept in `ghCalls` with
// the login it was made for
const ghCalls = [];
const gh = {};
const clientFor = (login) => new Proxy({}, { get: (_, m) => (...a) => { ghCalls.push([m, login, ...a]); return gh[m](...a); } });
const resetGh = () => {
  gh.getRepo = async () => ({ defaultBranch: 'main' });
  gh.hasBranch = async (owner, repo, name) => ['main', 'develop', 'release/2026.1'].includes(name);
  gh.listBranches = async () => ['develop', 'main', 'release/2026.1'];
  gh.listCommits = async () => COMMITS;
  gh.getCommit = async (o, r, sha) => ({ ...COMMIT, sha });
  gh.commitPulls = async () => [{ number: 47, url: 'p', merged: true, base: 'develop' }];
};
const SHA = '4e2f9a1b2c3d4e5f60718293a4b5c6d7e8f90a1b';
const COMMITS = [
  { sha: SHA, headline: 'Cache the token per account', login: 'lee', name: 'Lee', at: new Date(Date.now() - 7.2e6).toISOString(), url: `https://github.com/acme/widgets/commit/${SHA}` },
  { sha: '9c8b7a6d5e4f0a1b2c3d4e5f60718293a4b5c6d', headline: 'Read the gears once', login: 'mina', name: 'Mina', at: new Date(Date.now() - 1.08e7).toISOString(), url: 'x' },
  { sha: '1111111222222233333334444444555555566666', headline: 'Start', login: null, name: 'Ghost', at: new Date(Date.now() - 2e8).toISOString(), url: 'y' },
];
const COMMIT = { ...COMMITS[0], rest: 'Each account keeps its own token.', additions: 3, deletions: 1, files: [{ path: 'src/token.js', additions: 3, deletions: 1 }], filesMore: false };
// the file each repo's branch is kept in: shared by every block below, so a block that wants nothing kept clears it
const BRANCHES = path.join(root, 'conf', 'repo-branches.json');
const branches = createBranchStore({ file: BRANCHES });
// what a tab on acme/widgets offers with nothing kept: main and develop, which GitHub has, the two PRs going into main
const ON_MAIN = [{ name: 'main', count: 2 }, { name: 'develop', count: 0 }];

// the PRs part's commands, faked: each answer comes from `answers`, and every call is kept in `calls`
const calls = [];
const answers = {};
function prsPart(on) {
  for (const name of ['repoPulls', 'repoBases', 'pullPage', 'pullAct', 'openPullChat']) {
    if (on) vs.commands.registerCommand(`kestrel.${name}`, (spec) => { calls.push([name, spec]); return answers[name](spec); });
    else rec.commands.delete(`kestrel.${name}`);
  }
}
// as VS Code does, a command nobody registered is refused
const tries = [];
const execute = vs.commands.executeCommand;
vs.commands.executeCommand = async (id, ...args) => {
  if (id.startsWith('kestrel.') && !rec.commands.has(id)) { tries.push(id); throw new Error(`command '${id}' not found`); }
  return execute(id, ...args);
};

const NOW = Date.now();
const iso = (agoMs) => new Date(NOW - agoMs).toISOString();
const PULLS = {
  ok: true, total: 2,
  pulls: [
    { number: 48, title: 'Read the gears once', author: 'mina', updatedAt: iso(7.2e6), url: 'https://github.com/acme/widgets/pull/48', state: { text: 'checks 3/5', dot: 'running' } },
    { number: 45, title: 'Cache the token per account', author: 'lee', updatedAt: iso(1.08e7), url: 'https://github.com/acme/widgets/pull/45', state: { text: 'changes requested', dot: 'red' } },
  ],
};
let actionKind = 'merge';
const pageOf = (spec) => ({
  ok: true,
  page: {
    number: spec.number, title: 'Cache the token per account', url: `https://github.com/acme/widgets/pull/${spec.number}`,
    state: 'OPEN', isDraft: false, author: 'lee', mergedBy: null, createdAt: iso(1.08e8), updatedAt: iso(1.08e7),
    base: 'main', head: 'token-cache', additions: 84, deletions: 12, changedFiles: 5, commits: { headlines: ['Cache it', 'Test it'], total: 2 },
    bodyHtml: '<p>Caches the token.</p><script>alert(1)</script>',
    timeline: [{
      kind: 'review', login: 'mina', at: iso(1.08e7), state: 'CHANGES_REQUESTED', bodyHtml: '<p>One thing.</p><script>alert(2)</script>',
      lines: [{ path: 'src/token.js', line: 42, bodyHtml: '<p>Here.</p><script>alert(3)</script>' }],
    }],
    earlier: 0, checks: { total: 6, passed: 6, failed: 0, running: 0 }, reviewers: [{ login: 'mina', state: 'CHANGES_REQUESTED' }],
    line: { text: 'changes requested', dot: 'red' },
    tracked: { text: 'changes requested', dot: 'red', actionKind, extraText: '2 unresolved comments', busy: false, busyText: null, error: null },
    chat: true,
  },
});
const reset = () => {
  answers.repoPulls = async () => PULLS;
  answers.repoBases = async () => ({ ok: true, bases: [{ name: 'main', count: 2 }], total: 2 });
  answers.pullPage = async (spec) => pageOf(spec);
  answers.pullAct = async () => true;
  answers.openPullChat = async () => ({ result: 'opened' });
  resetGh();
};

const posts = (p) => p.webview.posted;
const lastView = (p) => posts(p)[posts(p).length - 1].view;
const body = (p) => lastView(p).body;
const send = (p, m) => p.webview._send(m);
const tick = () => new Promise((r) => setTimeout(r, 5));
async function until(what, ok) {
  for (let i = 0; i < 500; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 2)); }
  assert.fail(`waited in vain for ${what}`);
}

(async () => {
  reset();
  prsPart(true);

  // pickColumn: where a file would open, never among the chats
  assert.strictEqual(pickColumn([{ viewColumn: 2, isActive: true, viewTypes: [''] }, { viewColumn: 1, isActive: false, viewTypes: [''] }]), 2);
  assert.strictEqual(pickColumn([{ viewColumn: 1, isActive: false, viewTypes: [''] }, { viewColumn: 2, isActive: true, viewTypes: [CHAT, CHAT] }]), 1);
  assert.strictEqual(pickColumn([{ viewColumn: 1, isActive: false, viewTypes: [CHAT] }, { viewColumn: 3, isActive: true, viewTypes: [CHAT] }, { viewColumn: 2, isActive: false, viewTypes: [] }]), 2, 'an empty group is not for chats');
  assert.strictEqual(pickColumn([{ viewColumn: 2, isActive: true, viewTypes: [CHAT] }, { viewColumn: 1, isActive: false, viewTypes: [CHAT, ''] }]), 1, 'a group with a file in it is not for chats');
  assert.strictEqual(pickColumn([{ viewColumn: 1, isActive: true, viewTypes: [CHAT] }, { viewColumn: 2, isActive: false, viewTypes: [CHAT] }]), 'beside');

  // a repo's tab: one panel, beside the files, with the repo's name and cat
  const state = makeMemento();
  const panels = createRepoPanels({ vscode: vs, extensionUri, workspaceState: state, local, clientFor, branches });
  assert.ok(rec.serializers['gannet.repo'], 'a tab comes back after a reload');
  vs.window.tabGroups.all = [
    { viewColumn: 1, isActive: false, tabs: [{ input: { uri: Uri.file(path.join(WIDGETS, 'README.md')) } }] },
    { viewColumn: 2, isActive: true, tabs: [{ input: { viewType: CHAT } }] },
  ];
  assert.strictEqual(await panels.open({ repo: 'acme/widgets', account: 'lee' }), 'shown');
  assert.strictEqual(rec.panels.length, 1);
  const p = rec.panels[0];
  assert.strictEqual(p.viewType, 'gannet.repo');
  assert.strictEqual(p.title, 'widgets', 'the repo\'s name alone (Sean, 2026-11-29: "show just the repo name")');
  assert.strictEqual(p.showOptions, 1, 'beside the files, not among the chats');
  assert.deepStrictEqual([p.iconPath.light.path, p.iconPath.dark.path], ['/ext/repos/media/cat-light.svg', '/ext/repos/media/cat-dark.svg']);
  assert.strictEqual(p.options.enableScripts, true);
  assert.strictEqual(p.options.retainContextWhenHidden, true);
  assert.deepStrictEqual(p.options.localResourceRoots.map((u) => u.path), ['/ext/repos/media']);

  // the page's policy: no inline script, its one script by nonce
  const html = p.webview.html;
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(html);
  const script = /<script nonce="([A-Za-z0-9]+)" src="([^"]+)"><\/script>/.exec(html);
  assert.ok(csp && script, html);
  assert.strictEqual(csp[1], `default-src 'none'; style-src vscode-res:; img-src vscode-res: https://github.com https://*.githubusercontent.com; script-src 'nonce-${script[1]}'`);
  assert.ok(script[2].endsWith('/ext/repos/media/repo.js'), script[2]);
  assert.strictEqual(html.match(/<script/g).length, 1);

  // reading…, then the list, read with the row's account; the header shows the first copy as the tree does. Until its
  // branch is settled the tab names none; then, with nothing kept, the branch most open PRs go into, and the PRs into it
  await until('the list', () => posts(p).length >= 2);
  assert.ok(HEADER.place.endsWith('/git/widgets · main'), HEADER.place);
  assert.deepStrictEqual(posts(p)[0], { type: 'draw', view: { header: HEADER, links: { shown: 'prs', branch: null, choices: [] }, want: { kind: 'list' }, body: { kind: 'reading' } } });
  assert.deepStrictEqual(posts(p)[1], { type: 'draw', view: { header: HEADER, links: { shown: 'prs', branch: 'main', choices: ON_MAIN }, want: { kind: 'list' },
    body: { kind: 'list', pulls: PULLS.pulls, total: 2, login: 'lee', branch: 'main' } } });
  assert.deepStrictEqual(calls.splice(0), [['repoBases', { repo: 'acme/widgets', account: 'lee' }], ['repoPulls', { repo: 'acme/widgets', account: 'lee', base: 'main' }]]);
  assert.ok(ghCalls.length > 0 && ghCalls.every(([, login, owner, name]) => login === 'lee' && owner === 'acme' && name === 'widgets'), JSON.stringify(ghCalls));
  ghCalls.length = 0;
  assert.deepStrictEqual(state.get('gannet.repoTabs.v1'), { 'acme/widgets': 'lee' });

  // a page that loads again is drawn what it showed
  let n = posts(p).length;
  await send(p, { type: 'ready' });
  assert.deepStrictEqual(posts(p).slice(n), [posts(p)[n - 1]]);
  assert.deepStrictEqual(calls, []);

  // one tab per repo: opening it again shows it; another account reads with that one
  assert.strictEqual(await panels.open({ repo: 'Acme/Widgets', account: 'lee' }), 'shown');
  assert.strictEqual(rec.panels.length, 1);
  assert.strictEqual(p.revealed, 1);
  await tick();
  assert.deepStrictEqual(calls, []);
  assert.strictEqual(await panels.open({ repo: 'acme/widgets', account: 'mina' }), 'shown');
  await until('the list with mina', () => body(p).login === 'mina');
  assert.deepStrictEqual(calls.splice(0), [['repoBases', { repo: 'acme/widgets', account: 'mina' }], ['repoPulls', { repo: 'acme/widgets', account: 'mina', base: 'main' }]]);
  assert.ok(ghCalls.length > 0 && ghCalls.every(([, login]) => login === 'mina'), 'GitHub read again, with that account');
  ghCalls.length = 0;
  assert.strictEqual(rec.panels.length, 1);
  assert.deepStrictEqual(state.get('gannet.repoTabs.v1'), { 'acme/widgets': 'mina' });

  // a repo with no copy and no line still gets its tab
  assert.strictEqual(await panels.open({ repo: 'acme/gears', account: 'lee' }), 'shown');
  const g = rec.panels[1];
  await until('the gears list', () => posts(g).length >= 2);
  assert.deepStrictEqual(posts(g)[0].view.header, { repo: 'acme/gears', place: 'only on GitHub', copies: [], copy: 0 });
  assert.strictEqual(body(g).kind, 'list');
  calls.length = 0;

  // a spec that cannot name a repo, an account or a PR opens nothing
  for (const bad of [undefined, null, 'acme/widgets', {}, { repo: 'acme/widgets' }, { repo: '../x', account: 'lee' },
    { repo: 'acme/widgets/x', account: 'lee' }, { repo: 'a<b>/c', account: 'lee' }, { repo: 'acme/widgets', account: '-lee' },
    { repo: 'acme/widgets', account: 'lee', number: '45' }, { repo: 'acme/widgets', account: 'lee', number: 0 },
    { repo: 'acme/widgets', account: 'lee', number: 1.5 }]) {
    assert.strictEqual(await panels.open(bad), undefined, JSON.stringify(bad));
  }
  assert.strictEqual(rec.panels.length, 2);
  assert.strictEqual(p.revealed, 2);
  await tick();
  assert.deepStrictEqual(calls, []);

  // a PR's page, read with the account (lee again, so the branch is settled again first), with every piece of PR text
  // cleaned; a page has no row of links, its own back link instead
  await panels.open({ repo: 'acme/widgets', account: 'lee', number: 45 });
  await until('PR 45', () => body(p).kind === 'pull');
  assert.deepStrictEqual(calls.splice(0), [['repoBases', { repo: 'acme/widgets', account: 'lee' }], ['pullPage', { repo: 'acme/widgets', number: 45, account: 'lee' }]]);
  assert.deepStrictEqual(posts(p)[posts(p).length - 2].view, { header: HEADER, links: null, want: { kind: 'pull', number: 45 }, body: { kind: 'reading' } });
  assert.deepStrictEqual([lastView(p).links, lastView(p).want], [null, { kind: 'pull', number: 45 }]);
  assert.strictEqual(body(p).login, 'lee');
  assert.strictEqual(body(p).busy, null);
  const drawn = JSON.stringify(posts(p).at(-1));
  assert.ok(!/<script|alert/i.test(drawn), drawn);
  for (const kept of ['<p>Caches the token.</p>', '<p>One thing.</p>', '<p>Here.</p>', 'src/token.js']) assert.ok(drawn.includes(kept), kept);

  // a link opens in the browser only when it is https
  rec.opened.length = 0;
  await send(p, { type: 'link', url: 'https://github.com/acme/widgets/pull/45' });
  for (const url of ['javascript:x', 'JaVaScRiPt:x', ' javascript:x', 'command:workbench.action.reloadWindow', 'vscode://x',
    'file:///etc/passwd', 'http://github.com/acme/widgets', 'not a link', 42, null]) await send(p, { type: 'link', url });
  assert.deepStrictEqual(rec.opened, ['https://github.com/acme/widgets/pull/45']);

  // the reason link acts on the PR drawn last, whatever the message names; busy words while it runs, then read again
  let finish;
  answers.pullAct = () => new Promise((r) => { finish = r; });
  const acting = send(p, { type: 'act', which: 'action', url: 'https://evil.example/x', number: 99, repo: 'acme/gears' });
  await until('the act', () => calls.length === 1);
  // what the tab drew goes with the click, from the host's memory: the PRs part runs it only while its row shows it
  assert.deepStrictEqual(calls[0], ['pullAct', { repo: 'acme/widgets', number: 45, which: 'action', expect: { kind: 'merge', text: 'changes requested' } }]);
  assert.strictEqual(body(p).busy, 'merging…');
  assert.strictEqual(body(p).page.number, 45);
  finish(true);
  await acting;
  assert.deepStrictEqual(calls.splice(0).slice(1), [['pullPage', { repo: 'acme/widgets', number: 45, account: 'lee' }]]);
  assert.strictEqual(body(p).kind, 'pull');
  assert.strictEqual(body(p).busy, null);
  async function busyWhile(kind, which) {
    actionKind = kind;
    await send(p, { type: 'refresh' });
    let done;
    answers.pullAct = () => new Promise((r) => { done = r; });
    calls.length = 0;
    const running = send(p, { type: 'act', which });
    await until('the act', () => calls.length === 1);
    const busy = body(p).busy;
    done(true);
    await running;
    calls.length = 0;
    return busy;
  }
  assert.strictEqual(await busyWhile('update', 'action'), 'updating…');
  assert.strictEqual(await busyWhile('prompt', 'action'), null);
  assert.strictEqual(await busyWhile('merge', 'extra'), null);
  answers.pullAct = async () => true;
  await send(p, { type: 'act', which: 'extra', text: 'merge' });
  assert.deepStrictEqual(calls.splice(0)[0], ['pullAct', { repo: 'acme/widgets', number: 45, which: 'extra', expect: { text: '2 unresolved comments' } }]);
  await send(p, { type: 'act', which: 'merge' });
  assert.deepStrictEqual(calls, []);

  // its chat, for the PR drawn
  await send(p, { type: 'chat', number: 99, url: 'https://evil.example/x' });
  assert.deepStrictEqual(calls.splice(0), [['openPullChat', { repo: 'acme/widgets', number: 45, dir: WIDGETS }]]);
  // a chat elsewhere, being opened, or not to be opened: said under the footer; a command that throws or is missing too
  for (const [answer, text] of [[{ result: 'elsewhere', window: 'acme' }, 'Its chat is open in the acme window.'], [{ result: 'pending', window: 'acme' }, 'Its chat is being opened in the acme window.'],
    [{ result: 'elsewhere' }, 'Its chat is open in another window.'], [{ result: 'pending', window: '' }, 'Its chat is being opened in another window.'], [{ result: 'none' }, "Couldn't open its chat; see the Agents output."]]) {
    answers.openPullChat = async () => answer;
    const n = posts(p).length;
    await send(p, { type: 'chat' });
    assert.deepStrictEqual(posts(p).slice(n), [{ type: 'chatNote', text }]);
  }
  answers.openPullChat = async () => { throw new Error('boom'); };
  { const n = posts(p).length; await send(p, { type: 'chat' }); assert.deepStrictEqual(posts(p).slice(n).map((x) => x.text), ["Couldn't open its chat; see the Agents output."]); }
  answers.openPullChat = async () => ({ result: 'opened' });
  { const n = posts(p).length; await send(p, { type: 'chat' }); assert.strictEqual(posts(p).length, n, 'opened: nothing to say'); }
  calls.length = 0;

  // a PR's number, as a whole number only
  for (const number of ['45', -1, 1.5, 0, 2147483648, null, undefined]) await send(p, { type: 'pull', number });
  assert.deepStrictEqual(calls, []);
  await send(p, { type: 'pull', number: 45 });
  assert.deepStrictEqual(calls.splice(0), [['pullPage', { repo: 'acme/widgets', number: 45, account: 'lee' }]]);

  // GitHub: the repo, the PR on screen, the repo's open PRs into the tab's branch; nothing else
  rec.opened.length = 0;
  for (const what of ['repo', 'pull', 'pulls', 'issues', undefined]) await send(p, { type: 'github', what });
  assert.deepStrictEqual(rec.opened, ['https://github.com/acme/widgets', 'https://github.com/acme/widgets/pull/45',
    `https://github.com/acme/widgets/pulls?q=${encodeURIComponent('is:pr is:open base:main')}`]);

  // ← PRs reads the list again only when the last reading is over a minute old
  await send(p, { type: 'list' });
  assert.deepStrictEqual(calls.splice(0), [['repoPulls', { repo: 'acme/widgets', account: 'lee', base: 'main' }]]);
  const listView = lastView(p);
  await send(p, { type: 'pull', number: 45 });
  calls.length = 0;
  await send(p, { type: 'list' });
  assert.deepStrictEqual(calls, []);
  assert.deepStrictEqual(lastView(p), listView);
  const realNow = Date.now;
  Date.now = () => realNow() + 61000;
  try {
    await send(p, { type: 'pull', number: 45 });
    calls.length = 0;
    await send(p, { type: 'list' });
    assert.deepStrictEqual(calls.splice(0), [['repoPulls', { repo: 'acme/widgets', account: 'lee', base: 'main' }]]);
  } finally { Date.now = realNow; }

  // on the list there is no PR to open, act on or chat about
  rec.opened.length = 0;
  for (const m of [{ type: 'github', what: 'pull' }, { type: 'act', which: 'action' }, { type: 'chat' }]) await send(p, m);
  assert.deepStrictEqual(rec.opened, []);
  assert.deepStrictEqual(calls, []);

  // the refresh button reads now, and settles the branch again: GitHub is asked whether it still has main
  await send(p, { type: 'refresh' });
  assert.deepStrictEqual(calls.splice(0), [['repoBases', { repo: 'acme/widgets', account: 'lee' }], ['repoPulls', { repo: 'acme/widgets', account: 'lee', base: 'main' }]]);
  assert.ok(ghCalls.some(([m, , , , name]) => m === 'hasBranch' && name === 'main'), JSON.stringify(ghCalls));
  ghCalls.length = 0;

  // the copy chooser: another copy's place, over what the tab shows
  n = posts(p).length;
  for (const index of [5, '1', -1]) await send(p, { type: 'copy', index });
  assert.strictEqual(posts(p).length, n);
  await send(p, { type: 'copy', index: 1 });
  assert.deepStrictEqual(lastView(p).header, { repo: 'acme/widgets', place: `${WIDGETS2} · token-cache`, copies: [WIDGETS, WIDGETS2], copy: 1 });
  assert.strictEqual(body(p).kind, 'list');
  assert.deepStrictEqual(calls, []);
  await send(p, { type: 'refresh' });
  assert.strictEqual(lastView(p).header.copy, 1);
  calls.length = 0;

  // a PR whose reading fails says so, under the PR's own row
  answers.pullPage = async () => ({ ok: false, error: { kind: 'other', message: 'acme/widgets has no PR #45.' } });
  await send(p, { type: 'pull', number: 45 });
  assert.deepStrictEqual(body(p), { kind: 'error', error: { kind: 'other', message: 'acme/widgets has no PR #45.' }, number: 45 });
  rec.opened.length = 0;
  await send(p, { type: 'github', what: 'pull' });
  assert.deepStrictEqual(rec.opened, ['https://github.com/acme/widgets/pull/45']);
  reset();
  calls.length = 0;

  // only the latest request is drawn: a list reading held open, then a PR answered
  await send(p, { type: 'list' });
  let release;
  answers.repoPulls = () => new Promise((r) => { release = r; });
  const held = send(p, { type: 'refresh' });
  await until('the held reading', () => typeof release === 'function');
  await send(p, { type: 'pull', number: 45 });
  assert.strictEqual(body(p).kind, 'pull');
  n = posts(p).length;
  release(PULLS);
  await held;
  assert.strictEqual(posts(p).length, n);
  reset();
  calls.length = 0;

  // the PRs part not running, then running
  await send(p, { type: 'list' });
  prsPart(false);
  await send(p, { type: 'refresh' });
  assert.deepStrictEqual(body(p), { kind: 'error', error: NOT_RUNNING });
  vs.commands.registerCommand('kestrel.repoPulls', () => undefined);   // an answer the tab cannot read
  await send(p, { type: 'refresh' });
  assert.deepStrictEqual(body(p), { kind: 'error', error: NOT_RUNNING });
  prsPart(true);
  await send(p, { type: 'refresh' });
  assert.strictEqual(body(p).kind, 'list');
  calls.length = 0;

  // a closed tab is forgotten, and opening its repo makes a new tab: beside, when every group holds chats
  g.dispose();
  assert.deepStrictEqual(state.get('gannet.repoTabs.v1'), { 'acme/widgets': 'lee' });
  vs.window.tabGroups.all = [{ viewColumn: 1, isActive: true, tabs: [{ input: { viewType: CHAT } }] }];
  assert.strictEqual(await panels.open({ repo: 'acme/gears', account: 'lee' }), 'shown');
  assert.strictEqual(rec.panels.length, 3);
  const g2 = rec.panels[2];
  assert.strictEqual(g2.showOptions, vs.ViewColumn.Beside);
  await until('the new gears list', () => posts(g2).length >= 2);
  calls.length = 0;

  // the part stopping leaves its tabs to VS Code and keeps them: they come back after a reload
  panels.dispose();
  assert.strictEqual(rec.serializers['gannet.repo'], undefined);
  await send(g2, { type: 'refresh' });
  assert.strictEqual(await panels.open({ repo: 'acme/widgets', account: 'lee' }), undefined);
  p.dispose();
  g2.dispose();
  await tick();
  assert.deepStrictEqual(calls, []);
  assert.deepStrictEqual(state.get('gannet.repoTabs.v1'), { 'acme/widgets': 'lee', 'acme/gears': 'lee' });

  // after a reload: the repo's name and the PR's number, checked, and the account kept for the repo; nothing else
  async function restore(saved, o = {}) {
    const workspaceState = makeMemento({ 'gannet.repoTabs.v1': o.kept === undefined ? { 'acme/widgets': 'mina' } : o.kept });
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState, local, clientFor, branches, restoreWaitMs: o.restoreWaitMs });
    if (o.open) { await inst.open(o.open); await until('the open tab', () => calls.some(([name]) => name === 'repoPulls')); }
    const panel = vs._makePanel('gannet.repo', 'acme/widgets');
    calls.length = 0;
    await rec.serializers['gannet.repo'].deserializeWebviewPanel(panel, saved);
    return { inst, panel };
  }
  for (const saved of [{ repo: 'acme/widgets', number: 45 }]) {
    const { inst, panel } = await restore(saved);
    await until('the restored PR', () => posts(panel).length > 0 && body(panel).kind === 'pull');
    assert.deepStrictEqual(posts(panel)[0].view, { header: HEADER, links: null, want: { kind: 'pull', number: 45 }, body: { kind: 'reading' } });
    assert.deepStrictEqual(calls.splice(0), [['repoBases', { repo: 'acme/widgets', account: 'mina' }], ['pullPage', { repo: 'acme/widgets', number: 45, account: 'mina' }]]);
    assert.ok(/<script nonce="[A-Za-z0-9]+" src="[^"]+\/media\/repo\.js"><\/script>/.test(panel.webview.html));
    rec.opened.length = 0;
    await send(panel, { type: 'github', what: 'pull' });
    assert.deepStrictEqual(rec.opened, ['https://github.com/acme/widgets/pull/45']);
    inst.dispose();
  }
  for (const saved of [undefined, null, 'acme/widgets', {}, { repo: '../x' }, { repo: 'acme/widgets/x' }, { repo: 'a<b>/c' },
    { repo: 'acme/widgets', number: '45' }, { repo: 'acme/widgets', number: null }, { repo: 'acme/widgets', number: -1 },
    { repo: 'acme/widgets', number: 45, url: 'https://evil.example/x', account: 'lee' }]) {   // other keys close the tab
    const { inst, panel } = await restore(saved);
    await tick();
    assert.ok(panel.disposed, JSON.stringify(saved));
    assert.deepStrictEqual([posts(panel), calls], [[], []], JSON.stringify(saved));
    inst.dispose();
  }
  {
    const { inst, panel } = await restore({ repo: 'Acme/Widgets' }, { open: { repo: 'acme/widgets', account: 'mina' } });
    await tick();
    assert.ok(panel.disposed, 'a second tab for a repo whose tab is open');
    assert.deepStrictEqual([posts(panel), calls], [[], []]);
    inst.dispose();
  }
  {
    const { inst, panel } = await restore({ repo: 'acme/widgets', number: 45 }, { kept: {} });
    await tick();
    assert.deepStrictEqual(body(panel), { kind: 'error', error: { kind: 'other', message: "Open this repo's panel again from Repos or the PRs panel." } });
    assert.deepStrictEqual(calls, []);
    const picks = rec.quickPicks.length;
    ghCalls.length = 0;
    await send(panel, { type: 'otherBranch' });
    assert.deepStrictEqual([rec.quickPicks.length, ghCalls], [picks, []], 'no account: no branches to read');
    inst.dispose();
  }

  // two repos of the same name, a fork and its own say: while both have a tab here, open or kept, both tabs carry the
  // owner too, as VS Code names two files of the same name
  {
    const workspaceState = makeMemento();
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState, local, clientFor, branches });
    await inst.open({ repo: 'acme/widgets', account: 'lee' });
    const a = rec.panels.at(-1);
    assert.strictEqual(a.title, 'widgets');
    await inst.open({ repo: 'Lee/Widgets', account: 'lee' });
    const b = rec.panels.at(-1);
    assert.deepStrictEqual([a.title, b.title], ['acme/widgets', 'Lee/Widgets']);
    await tick();
    b.dispose();
    assert.strictEqual(a.title, 'widgets', 'the other one closed');
    inst.dispose(); a.dispose();
    const another = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento({ 'gannet.repoTabs.v1': { 'lee/widgets': 'lee' } }), local, clientFor, branches });
    await another.open({ repo: 'acme/widgets', account: 'lee' });
    assert.strictEqual(rec.panels.at(-1).title, 'acme/widgets', 'one kept for after a reload counts');
    await tick();
    another.dispose(); rec.panels.at(-1).dispose();
  }

  // a tab VS Code brings back after a reload but has not shown has no page, so no dispose tells of its closing: the tab
  // groups do, and its account goes. A second tab's closing, or one after the part stops, keeps the account. Such a
  // tab is known by its title: the repo's name alone, which tells the repo when only one kept has it, or with its owner
  {
    const workspaceState = makeMemento({ 'gannet.repoTabs.v1': { 'acme/widgets': 'mina', 'acme/gears': 'lee', 'lee/gears': 'lee' } });
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState, local, clientFor, branches });
    const tab = (label) => ({ label, input: { viewType: 'mainThreadWebview-gannet.repo' } });
    vs._closeTabs([tab('Widgets'), tab('gears')]);
    await tick();
    assert.deepStrictEqual(workspaceState.get('gannet.repoTabs.v1'), { 'acme/gears': 'lee', 'lee/gears': 'lee' }, 'gears could be either');
    inst.dispose();
  }
  {
    const workspaceState = makeMemento({ 'gannet.repoTabs.v1': { 'acme/widgets': 'mina', 'acme/gears': 'lee' } });
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState, local, clientFor, branches });
    const kept = () => workspaceState.get('gannet.repoTabs.v1');
    const tab = (label, viewType = 'mainThreadWebview-gannet.repo') => ({ label, input: { viewType } });
    vs._closeTabs([tab('acme/gears', CHAT), tab('Acme/Widgets'), tab('acme/elsewhere'), { label: 'acme/gears' }]);
    await tick();
    assert.deepStrictEqual(kept(), { 'acme/gears': 'lee' });
    assert.strictEqual(await inst.open({ repo: 'acme/gears', account: 'lee' }), 'shown');
    vs._closeTabs([tab('acme/gears')]);
    await tick();
    assert.deepStrictEqual(kept(), { 'acme/gears': 'lee' }, 'a second tab for a repo whose tab is open');
    inst.dispose();
    vs._closeTabs([tab('acme/gears')]);
    await tick();
    assert.deepStrictEqual(kept(), { 'acme/gears': 'lee' }, 'after the part stops');
  }

  // after a reload a repo's tab VS Code has not shown yet has no page: opening the repo puts its one tab in that tab's
  // group and closes the old one, rather than a second tab that would close itself once clicked (note 106: "One tab
  // per repo"). The old tab is named as tabs are now, or with the owner, as they were before.
  for (const label of ['Widgets', 'Acme/Widgets']) {
    const workspaceState = makeMemento({ 'gannet.repoTabs.v1': { 'acme/widgets': 'mina' } });
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState, local, clientFor, branches });
    const repoTab = (l) => ({ label: l, input: { viewType: 'mainThreadWebview-gannet.repo' } });
    const unshown = repoTab(label), gears = repoTab('acme/gears');
    vs.window.tabGroups.all = [
      { viewColumn: 1, isActive: true, tabs: [{ input: { uri: Uri.file(path.join(WIDGETS, 'README.md')) } }] },
      { viewColumn: 3, isActive: false, tabs: [gears, { input: { viewType: CHAT } }, unshown] },
    ];
    const closed = [];
    // as VS Code does, the tab groups tell of the closing a little later
    vs.window.tabGroups.close = async (t) => { const list = [].concat(t); closed.push(...list); setTimeout(() => vs._closeTabs(list), 1); return true; };
    const made = rec.panels.length;
    calls.length = 0;
    assert.strictEqual(await inst.open({ repo: 'acme/widgets', account: 'lee', number: 45 }), 'shown');
    await tick();
    assert.deepStrictEqual(closed, [unshown], 'the tab with no page goes, and only it');
    assert.strictEqual(rec.panels.length, made + 1, 'one new tab');
    assert.strictEqual(rec.panels.at(-1).showOptions, 3, 'in the group the old tab was in');
    assert.deepStrictEqual(workspaceState.get('gannet.repoTabs.v1'), { 'acme/widgets': 'lee' }, 'the new tab keeps its account');
    await until('the PR read', () => calls.some(([name]) => name === 'pullPage'));
    assert.deepStrictEqual(calls.find(([name]) => name === 'pullPage'), ['pullPage', { repo: 'acme/widgets', number: 45, account: 'lee' }]);
    delete vs.window.tabGroups.close;
    vs.window.tabGroups.all = [];
    inst.dispose();
  }

  // switched off with the window open (the part's confirmStop): the stop closes the tabs, forgotten as if closed by hand
  {
    const workspaceState = makeMemento();
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState, local, clientFor, branches });
    assert.strictEqual(await inst.open({ repo: 'acme/widgets', account: 'lee' }), 'shown');
    const tab = rec.panels.at(-1);
    assert.deepStrictEqual(workspaceState.get('gannet.repoTabs.v1'), { 'acme/widgets': 'lee' });
    inst.switchOff();
    assert.ok(!tab.disposed, 'only the stop closes them');
    inst.dispose();
    assert.ok(tab.disposed, 'the stop closes the tab');
    assert.strictEqual(workspaceState.get('gannet.repoTabs.v1'), undefined);
    assert.strictEqual(rec.serializers['gannet.repo'], undefined);
  }

  // the PRs part late: reading… while it tries again, then the not-running line; or the PR, once the part is there.
  // The wait is one for the whole reading: where open PRs go takes it all here, and the page is asked once, at its end
  prsPart(false);
  tries.length = 0;
  {
    const { inst, panel } = await restore({ repo: 'acme/widgets', number: 45 }, { restoreWaitMs: 50 });
    assert.deepStrictEqual(posts(panel)[0].view.body, { kind: 'reading' });
    await until('the not-running line', () => body(panel).kind === 'error');
    assert.deepStrictEqual(body(panel), { kind: 'error', error: NOT_RUNNING, number: 45 });
    assert.ok(tries.filter((id) => id === 'kestrel.repoBases').length >= 2, `tried ${tries.join(', ')}`);
    assert.deepStrictEqual(tries.filter((id) => id !== 'kestrel.repoBases'), ['kestrel.pullPage'], 'no wait left for the page');
    assert.strictEqual(posts(panel).length, 2);
    inst.dispose();
  }
  tries.length = 0;
  {
    const { inst, panel } = await restore({ repo: 'acme/widgets', number: 45 }, { restoreWaitMs: 50 });
    await until('a first try', () => tries.length >= 1);
    prsPart(true);
    await until('the PR', () => body(panel).kind === 'pull');
    assert.deepStrictEqual(calls.splice(0), [['repoBases', { repo: 'acme/widgets', account: 'mina' }], ['pullPage', { repo: 'acme/widgets', number: 45, account: 'mina' }]]);
    inst.dispose();
  }

  // a tab reads again what it shows once that is over a minute old: when the tab is shown again, when its repo's button
  // is clicked, and every minute while it is in view; never while it is hidden (Sean, 2026-11-29: "PR 504 is merged, but
  // it does not go away": the tab had read its list before the merge, and nothing read it again)
  {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const realNow = Date.now;
    let later = 0;
    Date.now = () => realNow() + later;
    try {
      // shown again, and the repo's button: with no poll to speak of
      reset(); calls.length = 0;
      const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches, pollMs: 1e9 });
      const made = rec.panels.length;
      await inst.open({ repo: 'acme/widgets', account: 'lee' });
      const p = rec.panels[made];
      await until('the list', () => posts(p).length && body(p).kind === 'list');
      calls.length = 0;
      p._setVisible(false); p._setVisible(true); await inst.open({ repo: 'acme/widgets', account: 'lee' }); await tick();
      assert.deepStrictEqual(calls, [], 'a reading under a minute old is kept');
      later += 61000;
      answers.repoPulls = async () => ({ ok: true, total: 1, pulls: [PULLS.pulls[0]] });   // #45 merged meanwhile
      p._setVisible(false); await tick();
      assert.deepStrictEqual(calls, [], 'hidden: not read');
      p._setVisible(true);
      await until('read on being shown', () => calls.length === 1);
      await until('#45 gone', () => body(p).pulls.length === 1);
      assert.deepStrictEqual(calls.splice(0), [['repoPulls', { repo: 'acme/widgets', account: 'lee', base: 'main' }]], 'the branch not settled again');
      later += 61000;
      await inst.open({ repo: 'acme/widgets', account: 'lee' });
      await until('read on its button', () => calls.length >= 1);
      await tick();
      assert.deepStrictEqual(calls.splice(0), [['repoPulls', { repo: 'acme/widgets', account: 'lee', base: 'main' }]], 'once, though the button also shows it');
      inst.dispose(); p.dispose();

      // every minute while in view, a PR's page as well as the list; not while hidden, and not once the part stops
      reset(); calls.length = 0;
      const polled = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches, pollMs: 10 });
      const at = rec.panels.length;
      await polled.open({ repo: 'acme/widgets', account: 'lee', number: 45 });
      const q = rec.panels[at];
      await until('the PR', () => posts(q).length && body(q).kind === 'pull');
      calls.length = 0;
      await wait(40);
      assert.deepStrictEqual(calls, [], 'fresh: not read');
      later += 61000;
      q._setVisible(false); calls.length = 0; await wait(40);
      assert.deepStrictEqual(calls, [], 'hidden: not read by the minute either');
      q.visible = true;   // in view again, VS Code saying nothing
      await until('read by the minute', () => calls.length >= 1);
      assert.deepStrictEqual(calls[0], ['pullPage', { repo: 'acme/widgets', number: 45, account: 'lee' }]);
      polled.dispose(); calls.length = 0; later += 61000; await wait(40);
      assert.deepStrictEqual(calls, [], 'stopped: not read');
      q.dispose();
    } finally { Date.now = realNow; }
  }

  // a PR GitHub has not yet worked out the merge state of is read again 10 s on, three times running at most, while the
  // tab is in view; after that it is left to the minute (Sean, 2026-11-29: "PR 451 is not running any github action
  // atm, why does it show the spinner?": GitHub had not yet worked out whether #451 could merge when the tab read it)
  {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const SETTLING = { text: 'waiting for GitHub', dot: 'running', settling: true };
    const listOf = (state) => ({ ok: true, total: 1, pulls: [{ ...PULLS.pulls[1], state }] });
    const pageWith = (spec, o) => { const r = pageOf(spec); r.page = { ...r.page, ...o }; return r; };
    const fresh = () => createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches, pollMs: 1e9, settleMs: 20 });
    async function opened(inst) {
      const made = rec.panels.length;
      await inst.open({ repo: 'acme/widgets', account: 'lee' });
      const panel = rec.panels[made];
      await until('the list', () => posts(panel).length && body(panel).kind === 'list');
      return panel;
    }

    // settled on the next reading: nothing more
    reset(); calls.length = 0;
    let n = 0;
    answers.repoPulls = async () => listOf(++n === 1 ? SETTLING : { text: 'update branch', dot: 'red' });
    let inst = fresh();
    let p = await opened(inst);
    await until('settled', () => body(p).pulls[0].state.text === 'update branch');
    await wait(80);
    assert.deepStrictEqual(calls.map(([name]) => name), ['repoBases', 'repoPulls', 'repoPulls'], 'settled: not read again');
    inst.dispose(); p.dispose();

    // never settled: three more readings, then none till the minute; the branch is settled once, as the tab opens
    reset(); calls.length = 0;
    answers.repoPulls = async () => listOf(SETTLING);
    inst = fresh();
    p = await opened(inst);
    await until('three more readings', () => calls.length === 5);
    await wait(80);
    assert.deepStrictEqual(calls.map(([name]) => name), ['repoBases', ...Array(4).fill('repoPulls')], 'three times running, then left to the minute');

    // another view counts again: a PR's page, and of a PR the panel tracks, the panel's line, which is what it shows
    const pageReads = async (number, o, many) => {
      calls.length = 0;
      answers.pullPage = async (spec) => pageWith(spec, o);
      send(p, { type: 'pull', number });
      await until(`PR #${number} read`, () => calls.length === many);
      await wait(80);
      assert.deepStrictEqual(calls.map(([name, spec]) => `${name} ${spec.number}`), Array(many).fill(`pullPage ${number}`));
    };
    await pageReads(45, { tracked: null, line: SETTLING }, 4);
    await pageReads(46, { tracked: { ...pageOf({ number: 46 }).page.tracked, settling: true } }, 4);
    await pageReads(47, { line: SETTLING }, 1);   // the panel's line is settled

    // back to a list that was still settling: read again, not drawn from memory, and counted again
    calls.length = 0;
    send(p, { type: 'list' });
    await until('the list read again', () => calls.length === 4);
    await wait(80);
    assert.deepStrictEqual(calls.map(([name]) => name), Array(4).fill('repoPulls'));
    inst.dispose(); p.dispose();

    // hidden when its time comes: read once it is shown again; and not once the part stops
    reset(); calls.length = 0;
    answers.repoPulls = async () => listOf(SETTLING);
    inst = fresh();
    p = await opened(inst);
    p._setVisible(false);
    calls.length = 0;
    await wait(80);
    assert.deepStrictEqual(calls, [], 'hidden: not read');
    p._setVisible(true);
    await until('read on being shown', () => calls.length === 1);
    await tick();
    inst.dispose(); calls.length = 0; await wait(80);
    assert.deepStrictEqual(calls, [], 'stopped: not read');
    p.dispose();

    // another branch counts again too: three times running on it, though the last branch had used its three up
    reset(); calls.length = 0;
    answers.repoPulls = async () => listOf(SETTLING);
    inst = fresh();
    p = await opened(inst);
    await until('three more readings', () => calls.length === 5);
    await wait(80);
    calls.length = 0;
    send(p, { type: 'branch', name: 'develop' });
    await until('develop read, then three more', () => calls.length === 5);
    await wait(80);
    assert.deepStrictEqual(calls.map(([name, spec]) => (spec.base ? `${name} ${spec.base}` : name)), ['repoBases', ...Array(4).fill('repoPulls develop')]);
    inst.dispose(); p.dispose();
    fs.rmSync(BRANCHES, { force: true });   // nothing kept for the blocks below
  }

  // ---- the tab's branch (note 109). BRANCHES is shared by every block, so a block that wants nothing kept for its repo
  // clears it first

  // none kept: on the branch most open PRs go into, its PRs listed; nothing written until a pick
  {
    fs.rmSync(BRANCHES, { force: true });
    reset(); calls.length = 0;
    const panels = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches });
    answers.repoBases = async () => ({ ok: true, bases: [{ name: 'develop', count: 12 }, { name: 'main', count: 1 }], total: 13 });
    await panels.open({ repo: 'acme/widgets', account: 'lee' }); const p = rec.panels.at(-1);
    await until('the list', () => body(p).kind === 'list');
    assert.deepStrictEqual(lastView(p).links, { shown: 'prs', branch: 'develop', choices: [{ name: 'main', count: 1 }, { name: 'develop', count: 12 }] });
    assert.deepStrictEqual(calls.splice(0), [['repoBases', { repo: 'acme/widgets', account: 'lee' }], ['repoPulls', { repo: 'acme/widgets', account: 'lee', base: 'develop' }]]);
    assert.strictEqual(fs.existsSync(BRANCHES), false);
    // a pick: kept for the repo, its PRs read; the header as it was, the folder untouched. At once, reading… under the
    // pick's name: the other branch's PRs never stand under it while its own are read
    const k = posts(p).length;
    send(p, { type: 'branch', name: 'main' });
    assert.deepStrictEqual([posts(p)[k].view.links.branch, posts(p)[k].view.body], ['main', { kind: 'reading' }]);
    await until('main', () => body(p).kind === 'list' && body(p).branch === 'main');
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(BRANCHES, 'utf8')), { 'acme/widgets': 'main' });
    assert.deepStrictEqual(lastView(p).header, HEADER);
    assert.strictEqual(fs.readFileSync(path.join(WIDGETS, '.git', 'HEAD'), 'utf8'), 'ref: refs/heads/main\n');
    // what the tab did not offer is ignored
    const n = calls.length; send(p, { type: 'branch', name: 'evil' }); send(p, { type: 'branch', name: 'a b' }); await tick();
    assert.strictEqual(calls.length, n);
    // a pick while a reading is out: the late answer is never drawn
    let release; answers.repoPulls = (spec) => (spec.base === 'develop' ? new Promise((r) => { release = () => r(PULLS); }) : PULLS);
    send(p, { type: 'branch', name: 'develop' }); await until('asked', () => release);
    send(p, { type: 'branch', name: 'main' }); await until('main again', () => body(p).branch === 'main');
    const drawn = posts(p).length;
    release(); await tick();
    assert.strictEqual(body(p).branch, 'main');
    assert.strictEqual(posts(p).length, drawn, 'nothing drawn for it');
    answers.repoPulls = async () => PULLS;
    // the same while the pick's branch is being settled: where open PRs go, or GitHub, answering late is never taken
    for (const late of ['repoBases', 'getRepo']) {
      const was = late === 'repoBases' ? answers.repoBases : gh.getRepo;
      let answer;
      const held = (...a) => new Promise((r) => { answer = () => r(was(...a)); });
      if (late === 'repoBases') answers.repoBases = held; else gh.getRepo = held;
      send(p, { type: 'branch', name: 'develop' }); await until(`${late} asked`, () => answer);
      if (late === 'repoBases') answers.repoBases = was; else gh.getRepo = was;
      send(p, { type: 'branch', name: 'main' }); await until('main again', () => body(p).kind === 'list' && body(p).branch === 'main');
      const before = posts(p).length, read = ghCalls.length, asked = calls.length;
      answer(); await tick();
      assert.strictEqual(posts(p).length, before, `${late} late: nothing drawn`);
      assert.strictEqual(ghCalls.length, read, `${late} late: GitHub not read for it`);
      assert.strictEqual(calls.length, asked, `${late} late: nor the PRs part asked`);
      await send(p, { type: 'ready' });   // drawn again from what the tab holds
      assert.deepStrictEqual([lastView(p).links.branch, body(p).branch], ['main', 'main'], `${late} late: the tab still on main`);
    }
    assert.ok(!posts(p).some((m) => m.view.links && m.view.body.branch && m.view.links.branch !== m.view.body.branch), 'never one branch named, another shown');
    // the more line: the open PRs into the branch on GitHub
    rec.opened.length = 0; send(p, { type: 'github', what: 'pulls' }); await tick();
    assert.deepStrictEqual(rec.opened, [`https://github.com/acme/widgets/pulls?q=${encodeURIComponent('is:pr is:open base:main')}`]);
    panels.dispose(); p.dispose();
  }

  // ← PRs draws the list in memory only while it is the tab's branch's: a pick cut short before its PRs came, by a PR
  // opened from the PRs panel say, has them read then, never the other branch's drawn under its name
  {
    fs.rmSync(BRANCHES, { force: true });
    reset(); calls.length = 0;
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches });
    await inst.open({ repo: 'acme/widgets', account: 'lee' });
    const p = rec.panels.at(-1);
    await until('main\'s list', () => body(p).kind === 'list' && body(p).branch === 'main');
    let answer;
    answers.repoBases = () => new Promise((r) => { answer = () => r({ ok: true, bases: [{ name: 'main', count: 2 }], total: 2 }); });
    send(p, { type: 'branch', name: 'develop' }); await until('develop being settled', () => answer);
    reset();
    await inst.open({ repo: 'acme/widgets', account: 'lee', number: 45 });
    await until('the page', () => body(p).kind === 'pull');
    calls.length = 0;
    await send(p, { type: 'list' });
    assert.deepStrictEqual([body(p).kind, body(p).branch, lastView(p).links.branch], ['list', 'develop', 'develop']);
    assert.deepStrictEqual(calls, [['repoPulls', { repo: 'acme/widgets', account: 'lee', base: 'develop' }]]);
    answer(); await tick();
    assert.strictEqual(body(p).branch, 'develop');
    assert.ok(!posts(p).some((m) => m.view.links && m.view.body.branch && m.view.links.branch !== m.view.body.branch), 'never one branch named, another shown');
    inst.dispose(); p.dispose();
  }

  // a kept branch GitHub no longer has: the tab stays on it and says so in the list's place, with no PRs read into it;
  // the chooser picks another
  {
    fs.mkdirSync(path.dirname(BRANCHES), { recursive: true });
    fs.writeFileSync(BRANCHES, JSON.stringify({ 'acme/gears': 'gone' }));
    reset(); calls.length = 0; ghCalls.length = 0;
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches });
    await inst.open({ repo: 'acme/gears', account: 'lee' });
    const p = rec.panels.at(-1);
    await until('the missing line', () => body(p).kind === 'missing');
    assert.deepStrictEqual(body(p), { kind: 'missing', branch: 'gone' });
    assert.strictEqual(lastView(p).links.branch, 'gone');
    assert.ok(lastView(p).links.choices.some((c) => c.name === 'gone'), JSON.stringify(lastView(p).links.choices));
    assert.ok(ghCalls.some(([m, login, owner, name, branch]) => m === 'hasBranch' && login === 'lee' && owner === 'acme' && name === 'gears' && branch === 'gone'));
    assert.ok(!calls.some(([name, spec]) => name === 'repoPulls' && spec.repo === 'acme/gears'), JSON.stringify(calls));
    await send(p, { type: 'branch', name: 'develop' });
    assert.deepStrictEqual([body(p).kind, body(p).branch, lastView(p).links.branch], ['list', 'develop', 'develop']);
    // gone from GitHub while a PR's page is shown: ← PRs then says so, rather than draw develop's list from memory (a
    // branch other than the default, which GitHub lets no one delete and the tab never calls missing, call 39)
    await send(p, { type: 'pull', number: 45 });
    gh.hasBranch = async (owner, repo, name) => name === 'main';
    await send(p, { type: 'refresh' });
    assert.strictEqual(body(p).kind, 'pull');
    await send(p, { type: 'list' });
    assert.deepStrictEqual(body(p), { kind: 'missing', branch: 'develop' });
    inst.dispose(); p.dispose();
  }

  // the counts unread: the default; the default unread too: no branch, why, Try again
  {
    fs.rmSync(BRANCHES, { force: true });
    reset(); calls.length = 0;
    answers.repoBases = async () => ({ ok: false, error: { kind: 'other', message: 'x' } });
    gh.getRepo = async () => { throw new GitHubError('other', 0, 'Could not reach GitHub: down'); };
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches });
    await inst.open({ repo: 'acme/widgets', account: 'lee' });
    const p = rec.panels.at(-1);
    await until('the reason', () => body(p).kind === 'error');
    assert.deepStrictEqual(body(p), { kind: 'error', error: { kind: 'other', message: 'Could not reach GitHub: down' } });
    assert.strictEqual(lastView(p).links.branch, null);
    assert.deepStrictEqual(calls, [['repoBases', { repo: 'acme/widgets', account: 'lee' }]], 'nothing listed');
    rec.opened.length = 0;
    await send(p, { type: 'github', what: 'pulls' });
    assert.deepStrictEqual(rec.opened, ['https://github.com/acme/widgets/pulls'], 'no branch: the repo\'s PRs');
    // a repo GitHub answers for with no default branch: still a reason to give
    gh.getRepo = async () => ({ defaultBranch: null });
    await send(p, { type: 'refresh' });
    assert.deepStrictEqual(body(p), { kind: 'error', error: { kind: 'other', message: 'GitHub could not be read.' } });
    gh.getRepo = async () => ({ defaultBranch: 'trunk' });
    gh.hasBranch = async (owner, repo, name) => name === 'trunk';
    calls.length = 0;
    await send(p, { type: 'refresh' });
    assert.deepStrictEqual([body(p).kind, body(p).branch], ['list', 'trunk']);
    assert.deepStrictEqual(lastView(p).links, { shown: 'prs', branch: 'trunk', choices: [{ name: 'trunk', count: 0 }] });
    assert.deepStrictEqual(calls, [['repoBases', { repo: 'acme/widgets', account: 'lee' }], ['repoPulls', { repo: 'acme/widgets', account: 'lee', base: 'trunk' }]]);
    inst.dispose(); p.dispose();
  }

  // Another branch…: VS Code's quick pick over the repo's branches on GitHub; one that cannot read them says why, and
  // picking that changes nothing
  {
    fs.rmSync(BRANCHES, { force: true });
    reset(); calls.length = 0;
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches });
    await inst.open({ repo: 'acme/widgets', account: 'lee' });
    const p = rec.panels.at(-1);
    await until('the list', () => body(p).kind === 'list');
    const showQuickPick = vs.window.showQuickPick;
    const asked = [];
    let answer = (items) => items.find((i) => i.label === 'release/2026.1');
    // the items come as a promise, which VS Code shows busy until it settles: seen before it is awaited, and asserted
    // after the message, since an assert in here would end in the tab's own catch
    vs.window.showQuickPick = async (items, o) => {
      const promised = !!items && typeof items.then === 'function';
      const its = await items;
      asked.push({ promised, items: its, opts: o });
      return answer(its);
    };
    try {
      calls.length = 0;
      const k = posts(p).length;
      await send(p, { type: 'otherBranch' });
      assert.ok(asked[0].promised, 'the items as a promise, so VS Code shows it busy');
      assert.strictEqual(asked[0].opts.placeHolder, 'Which branch of acme/widgets?');
      assert.deepStrictEqual(asked[0].items.map((i) => i.label), ['develop', 'main', 'release/2026.1']);
      // at once, reading… under the pick, which the chooser offers, so that it shows the pick and not another branch
      assert.deepStrictEqual([posts(p)[k].view.body, posts(p)[k].view.links.branch], [{ kind: 'reading' }, 'release/2026.1']);
      assert.ok(posts(p)[k].view.links.choices.some((c) => c.name === 'release/2026.1'), JSON.stringify(posts(p)[k].view.links));
      assert.deepStrictEqual([body(p).kind, body(p).branch], ['list', 'release/2026.1']);
      assert.deepStrictEqual(JSON.parse(fs.readFileSync(BRANCHES, 'utf8')), { 'acme/widgets': 'release/2026.1' });
      assert.ok(lastView(p).links.choices.some((c) => c.name === 'release/2026.1'));
      assert.ok(calls.some(([name, spec]) => name === 'repoPulls' && spec.base === 'release/2026.1'), JSON.stringify(calls));
      rec.opened.length = 0;
      await send(p, { type: 'github', what: 'pulls' });
      assert.deepStrictEqual(rec.opened, [`https://github.com/acme/widgets/pulls?q=${encodeURIComponent('is:pr is:open base:release/2026.1')}`]);
      // GitHub can't list them
      gh.listBranches = async () => { throw new GitHubError('other', 0, 'Could not reach GitHub: down'); };
      answer = (items) => items[0];
      const m = posts(p).length;
      calls.length = 0;
      await send(p, { type: 'otherBranch' });
      assert.deepStrictEqual(asked[1].items.map((i) => [i.label, i.detail]), [["Couldn't read acme/widgets's branches", 'Could not reach GitHub: down']]);
      assert.strictEqual(body(p).branch, 'release/2026.1');
      assert.deepStrictEqual([posts(p).length, calls], [m, []], 'nothing drawn or read');
      // answered once the tab is closed: nothing kept
      resetGh();
      answer = (items) => { p.dispose(); return items.find((i) => i.label === 'develop'); };
      await send(p, { type: 'otherBranch' });
      assert.deepStrictEqual(JSON.parse(fs.readFileSync(BRANCHES, 'utf8')), { 'acme/widgets': 'release/2026.1' });
    } finally { vs.window.showQuickPick = showQuickPick; }
    inst.dispose(); p.dispose();
  }

  // a first reading cut short by another, a PR asked for from the PRs panel say: that one settles the branch
  {
    fs.rmSync(BRANCHES, { force: true });
    reset(); calls.length = 0;
    let answer;
    answers.repoBases = () => new Promise((r) => { answer = () => r({ ok: true, bases: [{ name: 'main', count: 2 }], total: 2 }); });
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches });
    await inst.open({ repo: 'acme/widgets', account: 'lee', number: 45 });
    const p = rec.panels.at(-1);
    await until('where open PRs go asked', () => answer);
    answers.repoBases = async () => ({ ok: true, bases: [{ name: 'develop', count: 12 }], total: 12 });
    await inst.open({ repo: 'acme/widgets', account: 'lee', number: 46 });
    await until('PR 46', () => body(p).kind === 'pull' && body(p).page.number === 46);
    answer(); await tick();
    await send(p, { type: 'list' });
    assert.deepStrictEqual([body(p).kind, body(p).branch, lastView(p).links.branch], ['list', 'develop', 'develop']);
    inst.dispose(); p.dispose();
  }

  // a file that cannot be written: the pick holds for this tab alone, and nothing is shown for it
  {
    const plain = path.join(root, 'plain');
    fs.writeFileSync(plain, 'a file, where the folder would be');
    const stuck = createBranchStore({ file: path.join(plain, 'repo-branches.json') });
    reset(); calls.length = 0;
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches: stuck });
    await inst.open({ repo: 'acme/widgets', account: 'lee' });
    const p = rec.panels.at(-1);
    await until('the list', () => body(p).kind === 'list');
    await send(p, { type: 'branch', name: 'develop' });
    assert.deepStrictEqual([body(p).kind, body(p).branch], ['list', 'develop']);
    await send(p, { type: 'refresh' });
    assert.deepStrictEqual([body(p).kind, body(p).branch], ['list', 'develop'], 'still the pick');
    assert.ok(!posts(p).some((m) => m.view.body.kind === 'error'), 'no error drawn');
    inst.dispose(); p.dispose();
  }

  // after a reload, the PRs part a moment late: still where most open PRs go, not the default branch
  {
    fs.rmSync(BRANCHES, { force: true });
    reset();
    answers.repoBases = async () => ({ ok: true, bases: [{ name: 'develop', count: 12 }, { name: 'main', count: 1 }], total: 13 });
    prsPart(false);
    const { inst, panel } = await restore({ repo: 'acme/widgets' }, { restoreWaitMs: 500 });
    await new Promise((r) => setTimeout(r, 50));
    prsPart(true);
    await until('the list', () => body(panel).kind === 'list');
    assert.deepStrictEqual([lastView(panel).links.branch, body(panel).branch], ['develop', 'develop']);
    assert.deepStrictEqual(calls.find(([name]) => name === 'repoPulls'), ['repoPulls', { repo: 'acme/widgets', account: 'mina', base: 'develop' }]);
    inst.dispose(); panel.dispose();
  }

  // ---- Commits (note 109, call 20): the branch's commits, read by this part, whatever the PRs part does
  // a tab on develop, settled there (where open PRs go: develop, 12), and what each view reads; with `pages`, the
  // pages' files for the chat
  const onDevelop = async (o = {}) => {
    fs.rmSync(BRANCHES, { force: true });
    reset(); calls.length = 0; ghCalls.length = 0;
    answers.repoBases = async () => ({ ok: true, bases: [{ name: 'develop', count: 12 }, { name: 'main', count: 1 }], total: 13 });
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches, pages: o.pages, now: o.now, isFocused: o.isFocused });
    await inst.open({ repo: 'acme/widgets', account: 'lee' });
    const p = rec.panels.at(-1);
    await until('develop\'s list', () => body(p).kind === 'list' && body(p).branch === 'develop');
    return { inst, p };
  };

  // Commits lists the branch's commits and reads that GitHub still has the branch
  {
    const { inst, p } = await onDevelop();
    ghCalls.length = 0;
    await send(p, { type: 'commits' });
    assert.deepStrictEqual([body(p).kind, body(p).branch, body(p).full, body(p).login, body(p).commits.length], ['commits', 'develop', false, 'lee', 3]);
    assert.deepStrictEqual([lastView(p).links.shown, lastView(p).links.branch, lastView(p).want], ['commits', 'develop', { kind: 'commits' }]);
    assert.ok(ghCalls.some((c) => JSON.stringify(c) === JSON.stringify(['listCommits', 'lee', 'acme', 'widgets', 'develop', { perPage: 30 }])), JSON.stringify(ghCalls));
    assert.ok(ghCalls.some((c) => JSON.stringify(c) === JSON.stringify(['hasBranch', 'lee', 'acme', 'widgets', 'develop'])), JSON.stringify(ghCalls));
    inst.dispose(); p.dispose();
  }

  // a branch gone from GitHub, on Commits: both views say so, and the PRs list is dropped
  {
    const { inst, p } = await onDevelop();
    await send(p, { type: 'commits' });
    gh.hasBranch = async (owner, repo, name) => name !== 'develop' && ['main', 'release/2026.1'].includes(name);
    await send(p, { type: 'refresh' });
    assert.deepStrictEqual(body(p), { kind: 'missing', branch: 'develop' });
    calls.length = 0;
    await send(p, { type: 'list' });
    assert.deepStrictEqual([body(p), calls], [{ kind: 'missing', branch: 'develop' }, []], 'the PRs of a branch GitHub no longer has are not read');
    inst.dispose(); p.dispose();
  }
  // the branch found missing by the commits reading alone (settled earlier, then deleted): the list agrees
  {
    const { inst, p } = await onDevelop();
    gh.hasBranch = async () => false;
    gh.listCommits = async () => { throw new GitHubError('notFound', 404, 'No commit found'); };
    await send(p, { type: 'commits' });
    assert.deepStrictEqual(body(p), { kind: 'missing', branch: 'develop' });
    calls.length = 0;
    await send(p, { type: 'list' });
    assert.deepStrictEqual([body(p), calls], [{ kind: 'missing', branch: 'develop' }, []]);
    inst.dispose(); p.dispose();
  }

  // an SSO error on Commits carries its link; an account that cannot read the repo is told so, not that the branch is gone
  {
    const { inst, p } = await onDevelop();
    const ssoUrl = 'https://github.com/orgs/acme/sso?authorization_request=1';
    gh.listCommits = async () => { throw new GitHubError('sso', 403, 'x', { ssoUrl }); };
    await send(p, { type: 'commits' });
    assert.deepStrictEqual(body(p), { kind: 'error', error: { kind: 'sso', message: 'acme needs SSO authorization.', url: ssoUrl } });
    const nf = async () => { throw new GitHubError('notFound', 404, 'Not Found'); };
    gh.getRepo = nf; gh.listCommits = nf; gh.hasBranch = async () => false;
    await send(p, { type: 'commits' });
    assert.deepStrictEqual(body(p), { kind: 'error', error: { kind: 'notFound', message: 'GitHub has no acme/widgets that lee can read.' } });
    inst.dispose(); p.dispose();
  }

  // an empty repo (note 109, call 39): GitHub reads it, its default branch main, but answers 404 for every branch and
  // 409 "Git Repository is empty." for its commits. The tab says there are no open PRs into main and no commits yet, on
  // opening and again on a refresh or Try again, and never that main isn't on GitHub: with nothing kept, with main
  // kept, and after a reload on Commits
  {
    const R = require('../media/repo.js');
    // what the page shows a person for the view drawn last
    const shown = (p) => R.viewHtml(lastView(p), Date.now()).replace(/<[^>]*>/g, ' ').replace(/&#39;/g, '\'').replace(/\s+/g, ' ');
    const says = (p, words) => { const s = shown(p); assert.ok(s.includes(words) && !s.includes('isn\'t on GitHub'), s); };
    const emptyRepo = () => {
      reset(); calls.length = 0;
      answers.repoBases = async () => ({ ok: true, bases: [], total: 0 });
      answers.repoPulls = async () => ({ ok: true, pulls: [], total: 0 });
      gh.hasBranch = async () => false;
      gh.listCommits = async () => { throw new GitHubError('empty', 409, 'Git Repository is empty.'); };
    };
    for (const kept of [null, 'main']) {
      fs.rmSync(BRANCHES, { force: true });
      if (kept) assert.strictEqual(branches.set('acme/widgets', kept), true);
      emptyRepo();
      const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches });
      await inst.open({ repo: 'acme/widgets', account: 'lee' });
      const p = rec.panels.at(-1);
      await until('the first reading', () => body(p).kind !== 'reading');
      says(p, 'No open PRs into main.');
      await send(p, { type: 'refresh' });
      says(p, 'No open PRs into main.');
      await send(p, { type: 'commits' });
      says(p, 'acme/widgets has no commits yet.');
      assert.ok(R.viewHtml(lastView(p), Date.now()).includes('data-act="refresh">Try again</button>'), 'with Try again');
      await send(p, R.clickMessage({ act: 'refresh' }));   // Try again
      says(p, 'acme/widgets has no commits yet.');
      await send(p, { type: 'list' });
      says(p, 'No open PRs into main.');
      inst.dispose(); p.dispose();
    }
    emptyRepo();
    const r = await restore({ repo: 'acme/widgets', view: 'commits' });
    await until('the commits read', () => body(r.panel).kind !== 'reading');
    says(r.panel, 'acme/widgets has no commits yet.');
    r.inst.dispose(); r.panel.dispose();
  }

  // ← PRs and Commits use what was read less than a minute ago; a pick or another account drops both
  {
    const { inst, p } = await onDevelop();
    await send(p, { type: 'commits' });
    await send(p, { type: 'list' });
    ghCalls.length = 0; calls.length = 0;
    await send(p, { type: 'commits' });
    assert.deepStrictEqual([body(p).kind, ghCalls.filter(([m]) => m === 'listCommits').length, calls.length], ['commits', 0, 0]);
    await send(p, { type: 'list' });
    assert.deepStrictEqual([body(p).kind, calls.length], ['list', 0]);
    // a pick reads the want the tab is on, of the other branch
    await send(p, { type: 'commits' });
    ghCalls.length = 0;
    await send(p, { type: 'branch', name: 'main' });
    assert.deepStrictEqual([body(p).kind, body(p).branch, lastView(p).links.shown], ['commits', 'main', 'commits']);
    assert.deepStrictEqual(ghCalls.find(([m]) => m === 'listCommits'), ['listCommits', 'lee', 'acme', 'widgets', 'main', { perPage: 30 }]);
    // another account reads again with it
    ghCalls.length = 0;
    await send(p, { type: 'list' }); await send(p, { type: 'commits' });
    await inst.open({ repo: 'acme/widgets', account: 'mina' });
    await until('mina\'s commits', () => ghCalls.some(([m, login]) => m === 'listCommits' && login === 'mina'));
    await until('drawn', () => body(p).kind === 'commits' && body(p).login === 'mina');
    inst.dispose(); p.dispose();
  }
  // old readings: a stale minute reads again
  {
    const { inst, p } = await onDevelop();
    await send(p, { type: 'commits' });
    const realNow = Date.now;
    Date.now = () => realNow() + 61000;
    try {
      await send(p, { type: 'list' });
      ghCalls.length = 0;
      await send(p, { type: 'commits' });
      assert.ok(ghCalls.some(([m]) => m === 'listCommits'));
    } finally { Date.now = realNow; }
    inst.dispose(); p.dispose();
  }

  // Commits after a reload; "More commits on GitHub ↗" opens the branch's commits, its name encoded
  {
    const { inst, p } = await onDevelop();
    await send(p, { type: 'commits' });
    rec.opened.length = 0;
    await send(p, { type: 'github', what: 'commits' });
    assert.deepStrictEqual(rec.opened, ['https://github.com/acme/widgets/commits/develop']);
    inst.dispose(); p.dispose();
    fs.rmSync(BRANCHES, { force: true });
    fs.mkdirSync(path.dirname(BRANCHES), { recursive: true });
    fs.writeFileSync(BRANCHES, JSON.stringify({ 'acme/widgets': 'release/2026.1' }));
    reset(); ghCalls.length = 0;
    const r = await restore({ repo: 'acme/widgets', view: 'commits' });
    await until('the commits', () => body(r.panel).kind === 'commits');
    assert.deepStrictEqual([lastView(r.panel).want, lastView(r.panel).links.shown, body(r.panel).branch], [{ kind: 'commits' }, 'commits', 'release/2026.1']);
    rec.opened.length = 0;
    await send(r.panel, { type: 'github', what: 'commits' });
    assert.deepStrictEqual(rec.opened, ['https://github.com/acme/widgets/commits/release/2026.1']);
    r.inst.dispose(); r.panel.dispose();
  }

  // a commit's page (note 109, call 21): opened from Commits, ← Commits draws the cached list, #47 opens that PR
  {
    const { inst, p } = await onDevelop();
    await send(p, { type: 'commits' });
    ghCalls.length = 0;
    await send(p, { type: 'commit', sha: SHA });
    assert.deepStrictEqual([body(p).kind, lastView(p).links, lastView(p).want], ['commit', null, { kind: 'commit', sha: SHA }]);
    assert.deepStrictEqual([body(p).pr, body(p).branch, body(p).login, body(p).commit.filesTotal, body(p).commit.sha], [{ number: 47 }, 'develop', 'lee', 1, SHA]);
    assert.deepStrictEqual(ghCalls.filter(([m]) => m === 'getCommit'), [['getCommit', 'lee', 'acme', 'widgets', SHA]]);
    rec.opened.length = 0;
    await send(p, { type: 'github', what: 'commit' });
    assert.deepStrictEqual(rec.opened, ['https://github.com/acme/widgets/commit/' + SHA]);
    await send(p, { type: 'pull', number: 47 });
    assert.strictEqual(body(p).kind, 'pull');
    await send(p, { type: 'commit', sha: SHA });
    ghCalls.length = 0;
    await send(p, { type: 'commits' });
    assert.deepStrictEqual([body(p).kind, ghCalls.filter(([m]) => m === 'listCommits').length], ['commits', 0]);
    // a hash that is no hash is ignored
    ghCalls.length = 0;
    for (const sha of ['xyz', 'ZZZZZZZ', '4E2F9A1', undefined, 4, null, '4e2f9a1/../x']) await send(p, { type: 'commit', sha });
    assert.deepStrictEqual([body(p).kind, ghCalls.filter(([m]) => m === 'getCommit').length], ['commits', 0]);
    // its chat: the footer needs perch.openItemChat; the message opens it with the commit's key, words and the first copy
    await send(p, { type: 'commit', sha: SHA });
    assert.strictEqual(body(p).chat, false);
    const specs = [];
    let answer = { result: 'opened' };
    vs.commands.registerCommand('perch.openItemChat', (spec) => { specs.push(spec); if (answer instanceof Error) throw answer; return answer; });
    await send(p, { type: 'commit', sha: SHA });
    assert.strictEqual(body(p).chat, true);
    const n = posts(p).length;
    await send(p, { type: 'commitChat', sha: 'ffffffff' });
    const full = body(p).commit.sha;
    assert.deepStrictEqual(specs.splice(0), [{
      key: 'commit:acme/widgets@' + full, name: full.slice(0, 7), tooltip: `acme/widgets@${full} ${body(p).commit.headline}`,
      prompt: `This chat is about the commit ${full} in acme/widgets: ${body(p).commit.headline}. Tell me in one line what it changes.`, dir: WIDGETS,
    }]);
    assert.strictEqual(posts(p).length, n, 'opened: nothing to say');
    answer = { result: 'elsewhere', window: 'acme' };
    await send(p, { type: 'commitChat' });
    assert.deepStrictEqual(posts(p).slice(n), [{ type: 'chatNote', text: 'Its chat is open in the acme window.' }]);
    answer = new Error('boom');
    await send(p, { type: 'commitChat' });
    assert.deepStrictEqual(posts(p).at(-1), { type: 'chatNote', text: "Couldn't open its chat; see the Agents output." });
    rec.commands.delete('perch.openItemChat');
    await send(p, { type: 'commit', sha: SHA });
    assert.strictEqual(body(p).chat, false);
    specs.length = 0;
    await send(p, { type: 'commitChat' });
    assert.deepStrictEqual(specs, [], 'no command: nothing called');
    await send(p, { type: 'commits' });
    // no commit page on screen: no commit link
    rec.opened.length = 0;
    await send(p, { type: 'github', what: 'commit' });
    assert.deepStrictEqual(rec.opened, []);
    inst.dispose(); p.dispose();
  }
  // a commit's answer that comes late is not drawn; a second commit from a commit page reads again (reading… first)
  {
    const { inst, p } = await onDevelop();
    await send(p, { type: 'commits' });
    let release;
    gh.getCommit = (o, r, sha) => new Promise((res) => { release = () => res({ ...COMMIT, sha }); });
    const held = send(p, { type: 'commit', sha: SHA });
    await until('the held commit', () => typeof release === 'function');
    await send(p, { type: 'commits' });
    assert.strictEqual(body(p).kind, 'commits');
    const n = posts(p).length;
    release();
    await held;
    assert.deepStrictEqual([body(p).kind, posts(p).length], ['commits', n]);
    gh.getCommit = async (o, r, sha) => ({ ...COMMIT, sha });
    await send(p, { type: 'commit', sha: SHA });
    const SHA2 = '9c8b7a6d5e4f0a1b2c3d4e5f60718293a4b5c6d';
    const n2 = posts(p).length;
    await send(p, { type: 'commit', sha: SHA2 });
    assert.deepStrictEqual(posts(p).slice(n2).map((x) => x.view.body.kind), ['reading', 'commit']);
    assert.strictEqual(body(p).commit.sha, SHA2);
    inst.dispose(); p.dispose();
  }
  // a commit that cannot be read: why, under ← Commits
  {
    const { inst, p } = await onDevelop();
    gh.getCommit = async () => { throw new GitHubError('notFound', 404, 'No commit found'); };
    await send(p, { type: 'commit', sha: SHA });
    assert.deepStrictEqual(body(p), { kind: 'error', error: { kind: 'notFound', message: 'GitHub has no acme/widgets that lee can read.' }, sha: SHA });
    inst.dispose(); p.dispose();
  }
  // a commit after a reload, and the saved states that close the tab
  {
    fs.rmSync(BRANCHES, { force: true });
    reset(); ghCalls.length = 0;
    const r = await restore({ repo: 'acme/widgets', sha: SHA });
    await until('the commit', () => body(r.panel).kind === 'commit');
    assert.deepStrictEqual([lastView(r.panel).want, lastView(r.panel).links], [{ kind: 'commit', sha: SHA }, null]);
    r.inst.dispose(); r.panel.dispose();
    for (const saved of [{ repo: 'acme/widgets', sha: 'zz' }, { repo: 'acme/widgets', sha: SHA, number: 4 }, { repo: 'acme/widgets', view: 'settings' }, { repo: 'acme/widgets', foo: 1 }, { repo: 'acme/widgets', sha: SHA, view: 'commits' }]) {
      const { inst, panel } = await restore(saved);
      await tick();
      assert.ok(panel.disposed, JSON.stringify(saved));
      inst.dispose();
    }
  }
  // the PRs part switched off: where open PRs go is not asked, nor waited for; a new tab opens on Commits, on the
  // default branch
  {
    fs.rmSync(BRANCHES, { force: true });
    reset(); calls.length = 0; tries.length = 0;
    answers.repoBases = async () => ({ ok: true, bases: [{ name: 'develop', count: 12 }], total: 12 });   // were it asked
    const aw = vs.workspace.getConfiguration('agenticWorks');
    await aw.update('pullRequests.enabled', false);
    prsPart(false);
    try {
      const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches });
      await inst.open({ repo: 'acme/widgets', account: 'lee' });
      const p = rec.panels.at(-1);
      await until('the commits', () => body(p).kind === 'commits');
      assert.deepStrictEqual(lastView(p).want, { kind: 'commits' });
      assert.strictEqual(lastView(p).links.branch, 'main');
      assert.ok(!calls.some(([name]) => name === 'repoBases') && !tries.includes('kestrel.repoBases'), JSON.stringify([calls, tries]));
      // the PRs list stays reachable, and says the part is not running
      await send(p, { type: 'list' });
      assert.deepStrictEqual(body(p), { kind: 'error', error: NOT_RUNNING });
      inst.dispose(); p.dispose();
    } finally { await aw.update('pullRequests.enabled', true); prsPart(true); }
  }

  // ---- the page in front, for the chat (note 109, calls 24 and 25): a PR's or a commit's page, written to a file that
  // is named while its tab is the one last in front, on screen and on that page; the Agents part told when that changes
  const PAGES = path.join(root, 'cache', 'repo-pages');
  const pages = createPageFiles({ dir: PAGES });
  const told = [];
  vs.commands.registerCommand('perch.frontChanged', () => { told.push(true); });
  const FILE = path.join(PAGES, 'acme', 'widgets', 'commit-4e2f9a1b2c3d.md');

  // a commit's page is named once drawn, its file written from what was drawn; leaving it drops the file at once, while
  // the next page is read; an answer for a page already left is dropped: no file, no word
  {
    const SHA2 = '9c8b7a6d5e4f0a1b2c3d4e5f60718293a4b5c6d';
    const COMMIT2 = { ...COMMIT, sha: SHA2, headline: 'Read the gears once' };
    const { inst, p } = await onDevelop({ pages });
    await send(p, { type: 'commits' });
    told.length = 0;
    send(p, { type: 'commit', sha: SHA }); await until('the page', () => body(p).kind === 'commit');
    const file = path.join(PAGES, 'acme', 'widgets', 'commit-4e2f9a1b2c3d.md');
    await until('named', () => inst.activePageFile() !== null);
    assert.deepStrictEqual(inst.activePageFile(), { path: file, label: 'commit' });
    assert.ok(told.length >= 1, 'the Agents part was told');
    assert.strictEqual(fs.readFileSync(file, 'utf8'), commitText({ repo: 'acme/widgets', branch: 'develop', commit: body(p).commit, pr: body(p).pr }));
    assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
    // another commit, slow: the first page's file is dropped at once, while the next is read
    let release; gh.getCommit = (o, r, sha) => (sha === SHA2 ? new Promise((res) => { release = () => res(COMMIT2); }) : COMMIT);
    const t = told.length;
    send(p, { type: 'commit', sha: SHA2 }); await until('asked', () => release);
    assert.strictEqual(inst.activePageFile(), null);
    assert.ok(told.length > t);
    // left before its answer came: dropped, no file, no word
    send(p, { type: 'commits' }); await until('the list', () => body(p).kind === 'commits');
    const t2 = told.length; release(); await tick();
    assert.strictEqual(inst.activePageFile(), null);
    assert.strictEqual(fs.existsSync(path.join(PAGES, 'acme', 'widgets', `commit-${SHA2.slice(0, 12)}.md`)), false);
    assert.strictEqual(told.length, t2);
    inst.dispose(); p.dispose();
  }

  // a commit asked for by a short hash: its file is named from the hash GitHub gave, by its first 12 as any commit's,
  // so that one commit has one file. An answer whose hash is no hash is drawn, and names no file
  {
    const { inst, p } = await onDevelop({ pages });
    gh.getCommit = async (o, r, sha) => ({ ...COMMIT, sha: SHA.startsWith(sha) ? SHA : sha });   // as GitHub answers a prefix
    await send(p, { type: 'commit', sha: SHA.slice(0, 7) });
    assert.deepStrictEqual([body(p).kind, body(p).commit.sha], ['commit', SHA]);
    assert.deepStrictEqual(inst.activePageFile(), { path: path.join(PAGES, 'acme', 'widgets', `commit-${SHA.slice(0, 12)}.md`), label: 'commit' });
    assert.strictEqual(fs.existsSync(path.join(PAGES, 'acme', 'widgets', `commit-${SHA.slice(0, 7)}.md`)), false);
    gh.getCommit = async () => ({ ...COMMIT, sha: '../../x' });
    await send(p, { type: 'commit', sha: COMMITS[1].sha });
    assert.deepStrictEqual([body(p).kind, inst.activePageFile()], ['commit', null], 'no hash, no file');
    assert.strictEqual(fs.existsSync(path.join(PAGES, 'acme', 'widgets', 'x.md')), false);
    inst.dispose(); p.dispose();
  }

  // a PR's page is named, written from the page drawn: GitHub's HTML as the tab cleaned it, and the PRs part asked once
  {
    const { inst, p } = await onDevelop({ pages });
    calls.length = 0;
    await send(p, { type: 'pull', number: 45 });
    const file = path.join(PAGES, 'acme', 'widgets', 'pr-45.md');
    assert.deepStrictEqual(inst.activePageFile(), { path: file, label: 'PR' });
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(text.startsWith('# PR #45 in acme/widgets: Cache the token per account\n'), text);
    assert.ok(text.includes('<p>Caches the token.</p>') && !/<script/i.test(text), text);
    assert.strictEqual(text, pullText({ repo: 'acme/widgets', page: body(p).page }));
    assert.deepStrictEqual(calls.map(([name]) => name), ['pullPage']);
    inst.dispose(); p.dispose();
  }

  // lists are not told: the PR list and Commits name no page, at once when the tab goes back to one drawn from memory;
  // nor does a page read again that could not be read
  {
    const { inst, p } = await onDevelop({ pages });
    assert.strictEqual(inst.activePageFile(), null, 'the PR list');
    await send(p, { type: 'commits' });
    assert.strictEqual(inst.activePageFile(), null, 'Commits');
    await send(p, { type: 'commit', sha: SHA });
    assert.strictEqual(inst.activePageFile().label, 'commit');
    ghCalls.length = 0;
    await send(p, { type: 'commits' });
    assert.deepStrictEqual([body(p).kind, inst.activePageFile(), ghCalls.length], ['commits', null, 0], '← Commits, from memory');
    await send(p, { type: 'pull', number: 45 });
    assert.strictEqual(inst.activePageFile().label, 'PR');
    calls.length = 0;
    await send(p, { type: 'list' });
    assert.deepStrictEqual([body(p).kind, inst.activePageFile(), calls.length], ['list', null, 0], '← PRs, from memory');
    await send(p, { type: 'pull', number: 45 });
    answers.pullPage = async () => ({ ok: false, error: { kind: 'other', message: 'acme/widgets has no PR #45.' } });
    const t = told.length;
    await send(p, { type: 'refresh' });
    assert.deepStrictEqual([body(p).kind, inst.activePageFile(), told.length], ['error', null, t + 1], 'read again, and failing');
    inst.dispose(); p.dispose();
  }

  // off screen: not told; on screen again, the file again
  {
    const { inst, p } = await onDevelop({ pages });
    await send(p, { type: 'commit', sha: SHA });
    assert.deepStrictEqual(inst.activePageFile(), { path: FILE, label: 'commit' });
    const t = told.length;
    p._setVisible(false);
    assert.deepStrictEqual([inst.activePageFile(), told.length], [null, t + 1]);
    p._setVisible(true);
    assert.deepStrictEqual([inst.activePageFile(), told.length], [{ path: FILE, label: 'commit' }, t + 2]);
    inst.dispose(); p.dispose();
  }

  // two repo tabs: the one last in front counts, and the Agents part is told as each comes in front; closed, it names
  // nothing
  {
    const { inst, p } = await onDevelop({ pages });
    await send(p, { type: 'commit', sha: SHA });
    assert.deepStrictEqual(inst.activePageFile(), { path: FILE, label: 'commit' });
    const t = told.length;
    await inst.open({ repo: 'acme/gears', account: 'lee' });
    const g = rec.panels.at(-1);
    await until('the gears list', () => posts(g).length && body(g).kind === 'list');
    assert.deepStrictEqual([inst.activePageFile(), told.length], [null, t + 1], 'gears in front, on its list');
    p._setVisible(true);   // widgets in front again
    assert.deepStrictEqual([inst.activePageFile(), told.length], [{ path: FILE, label: 'commit' }, t + 2]);
    g.dispose();
    assert.deepStrictEqual([inst.activePageFile(), told.length], [{ path: FILE, label: 'commit' }, t + 2], 'the other tab closed');
    p.dispose();
    assert.deepStrictEqual([inst.activePageFile(), told.length], [null, t + 3], 'closed');
    inst.dispose();
  }

  // the part switched off with a page in front: the stop closes its tab, so the page is named no more, and the Agents
  // part is told
  {
    const { inst, p } = await onDevelop({ pages });
    await send(p, { type: 'commit', sha: SHA });
    assert.deepStrictEqual(inst.activePageFile(), { path: FILE, label: 'commit' });
    const t = told.length;
    inst.switchOff();
    inst.dispose();
    assert.ok(p.disposed, 'the stop closes the tab');
    assert.deepStrictEqual([inst.activePageFile(), told.length], [null, t + 1]);
  }

  // after a reload: a tab VS Code brings back in front names its page; one brought back behind it takes nothing
  {
    fs.rmSync(BRANCHES, { force: true });
    reset();
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento({ 'gannet.repoTabs.v1': { 'acme/widgets': 'lee' } }), local, clientFor, branches, pages });
    const panel = vs._makePanel('gannet.repo', 'widgets');
    await rec.serializers['gannet.repo'].deserializeWebviewPanel(panel, { repo: 'acme/widgets', sha: SHA });
    await until('the commit', () => posts(panel).length && body(panel).kind === 'commit');
    assert.deepStrictEqual(inst.activePageFile(), { path: FILE, label: 'commit' });
    const behind = vs._makePanel('gannet.repo', 'gears');
    behind.active = false;
    await rec.serializers['gannet.repo'].deserializeWebviewPanel(behind, { repo: 'acme/gears' });
    assert.deepStrictEqual(inst.activePageFile(), { path: FILE, label: 'commit' }, 'brought back behind: not in front');
    inst.dispose(); panel.dispose(); behind.dispose();
  }

  // a file that cannot be written: no page named, and nothing to tell; the page is drawn all the same
  {
    const plain = path.join(root, 'plain-pages');
    fs.writeFileSync(plain, 'a file, where the folder would be');
    const { inst, p } = await onDevelop({ pages: createPageFiles({ dir: path.join(plain, 'repo-pages') }) });
    const t = told.length;
    await send(p, { type: 'commit', sha: SHA });
    assert.deepStrictEqual([body(p).kind, inst.activePageFile()], ['commit', null]);
    await send(p, { type: 'pull', number: 45 });
    assert.deepStrictEqual([body(p).kind, inst.activePageFile()], ['pull', null]);
    assert.strictEqual(told.length, t);
    inst.dispose(); p.dispose();
  }
  // the page read again: its file written again, and no word, since the answer is the same. Written once, then not: the
  // page read again names none, rather than the file of the reading before
  {
    let fail = false;
    const writes = [];
    const { inst, p } = await onDevelop({ pages: { write: (name, text) => { writes.push(name); return fail ? null : pages.write(name, text); } } });
    await send(p, { type: 'commit', sha: SHA });
    assert.deepStrictEqual(inst.activePageFile(), { path: FILE, label: 'commit' });
    let t = told.length;
    await send(p, { type: 'refresh' });
    assert.deepStrictEqual([body(p).kind, inst.activePageFile(), told.length, writes.length], ['commit', { path: FILE, label: 'commit' }, t, 2]);
    fail = true;
    t = told.length;
    await send(p, { type: 'refresh' });
    assert.deepStrictEqual([body(p).kind, inst.activePageFile(), told.length], ['commit', null, t + 1]);
    inst.dispose(); p.dispose();
  }

  // ---- the two copies (note 113): current-pr.md and current-commit.md, the page in front, with when it was brought there
  {
    const PR_COPY = path.join(PAGES, 'current-pr.md');
    const COMMIT_COPY = path.join(PAGES, 'current-commit.md');
    const rm = () => { fs.rmSync(PR_COPY, { force: true }); fs.rmSync(COMMIT_COPY, { force: true }); };
    const slurp = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
    const T0 = Date.parse('2026-12-02T22:03:05Z');
    let clock = T0;
    const now = () => clock;
    const windowState = new vs.EventEmitter();
    const had = { state: vs.window.state, listen: vs.window.onDidChangeWindowState };   // restored below: no later block is focused
    vs.window.state = { focused: true };
    vs.window.onDidChangeWindowState = windowState.event;
    try {
    const focus = (focused) => { vs.window.state = { focused }; windowState.fire({ focused }); };
    // a tab VS Code brings back after a reload, on a page, with nothing picked
    const restored = async (inst, sha) => {
      const panel = vs._makePanel('gannet.repo', 'widgets');
      await rec.serializers['gannet.repo'].deserializeWebviewPanel(panel, { repo: 'acme/widgets', sha });
      await until('the commit', () => posts(panel).length && body(panel).kind === 'commit');
      return panel;
    };

    // a PR page drawn in the active tab of a focused window: the page's text with the time line after its title; read
    // again a minute on, it keeps the line; another PR's copy there is left byte for byte; a commit has its own copy;
    // the tab closed, both stay
    {
      rm(); clock = T0;
      const { inst, p } = await onDevelop({ pages, now });
      await send(p, { type: 'pull', number: 45 });
      const text = pullText({ repo: 'acme/widgets', page: body(p).page });
      const copy = slurp(PR_COPY);
      assert.strictEqual(copy, withTime(text, timeLine(T0)));
      assert.deepStrictEqual(copy.split('\n').slice(0, 2), [text.split('\n')[0], '# Brought to the front: 2026-12-02T22:03:05Z']);
      assert.strictEqual(fs.statSync(PR_COPY).mode & 0o777, 0o600);
      assert.strictEqual(slurp(COMMIT_COPY), null, 'a PR is no commit');
      clock = T0 + 60000;
      await send(p, { type: 'refresh' });
      assert.strictEqual(slurp(PR_COPY), copy, 'read again: the line stays');
      const other = '# PR #46 in acme/widgets: Another\n# Brought to the front: 2026-12-02T23:00:00Z\n\nbody\n';
      fs.writeFileSync(PR_COPY, other);
      await send(p, { type: 'refresh' });
      assert.strictEqual(slurp(PR_COPY), other, 'another item\'s copy, as it was');
      await send(p, { type: 'commit', sha: SHA });
      assert.strictEqual(slurp(COMMIT_COPY), withTime(commitText({ repo: 'acme/widgets', branch: 'develop', commit: body(p).commit, pr: body(p).pr }), timeLine(T0 + 60000)));
      p.dispose();
      assert.ok(slurp(PR_COPY) !== null && slurp(COMMIT_COPY) !== null, 'the tab closed: both stay');
      inst.dispose();
    }

    // not focused and not picked: no copy; the window gets its focus back: the copy, with the time then
    {
      rm(); clock = T0; let focused = false;
      fs.rmSync(BRANCHES, { force: true });
      reset();
      const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento({ 'gannet.repoTabs.v1': { 'acme/widgets': 'lee' } }), local, clientFor, branches, pages, now, isFocused: () => focused });
      const panel = await restored(inst, SHA);
      assert.deepStrictEqual(inst.activePageFile(), { path: FILE, label: 'commit' });
      assert.strictEqual(slurp(COMMIT_COPY), null, 'no focus, nothing picked');
      clock = T0 + 5000; focused = true; focus(true);
      assert.strictEqual(slurp(COMMIT_COPY), withTime(fs.readFileSync(FILE, 'utf8'), timeLine(T0 + 5000)));
      // another editor in front when the focus comes back: nothing
      rm(); panel._setActive(false); clock = T0 + 9000; focus(true);
      assert.strictEqual(slurp(COMMIT_COPY), null, 'the tab is not the active editor');
      inst.dispose(); panel.dispose();
      assert.strictEqual(windowState.listeners.length, 0, 'the focus listener goes with the panels');
    }

    // a tab made active is the user's own move: in a window that reports no focus, its page is copied, with the time
    // then; a tab created active isn't made active, so neither its page drawn nor a view change while it stays active
    // makes a copy (R13)
    {
      rm(); clock = T0;
      fs.rmSync(BRANCHES, { force: true });
      reset();
      const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento({ 'gannet.repoTabs.v1': { 'acme/widgets': 'lee' } }), local, clientFor, branches, pages, now, isFocused: () => false });
      const panel = await restored(inst, SHA);
      assert.strictEqual(slurp(COMMIT_COPY), null, 'created active, its page drawn: no copy');
      clock = T0 + 5000; panel._setActive(true);
      assert.strictEqual(slurp(COMMIT_COPY), null, 'a view change while it stays active: no copy');
      panel._setActive(false); clock = T0 + 10000; panel.reveal();
      assert.strictEqual(slurp(COMMIT_COPY), withTime(fs.readFileSync(FILE, 'utf8'), timeLine(T0 + 10000)), 'made active: copied, with the time then');
      inst.dispose(); panel.dispose();
    }

    // a tab restored on screen in another group, made active while its page is still read, in a window that reports
    // no focus: the page is copied once it is there, with the time then, as a ticket's tab made active before its load
    {
      rm(); clock = T0;
      fs.rmSync(BRANCHES, { force: true });
      reset();
      let release; answers.pullPage = (spec) => new Promise((res) => { release = () => res(pageOf(spec)); });
      const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento({ 'gannet.repoTabs.v1': { 'acme/widgets': 'lee' } }), local, clientFor, branches, pages, now, isFocused: () => false });
      const panel = vs._makePanel('gannet.repo', 'widgets');
      panel.active = false;
      await rec.serializers['gannet.repo'].deserializeWebviewPanel(panel, { repo: 'acme/widgets', number: 45 });
      await until('asked', () => release);
      clock = T0 + 5000; panel.reveal();
      assert.strictEqual(slurp(PR_COPY), null, 'no page yet: no copy');
      clock = T0 + 7000; release();
      await until('the PR', () => body(panel).kind === 'pull'); await tick();
      assert.strictEqual(slurp(PR_COPY), withTime(fs.readFileSync(path.join(PAGES, 'acme', 'widgets', 'pr-45.md'), 'utf8'), timeLine(T0 + 7000)), 'its page, once there: copied');
      reset();
      inst.dispose(); panel.dispose();
    }

    // not focused but picked, by a pull message: a copy, and the pick is spent
    {
      rm(); clock = T0;
      const { inst, p } = await onDevelop({ pages, now, isFocused: () => false });
      await send(p, { type: 'pull', number: 45 });
      assert.strictEqual(slurp(PR_COPY), withTime(fs.readFileSync(path.join(PAGES, 'acme', 'widgets', 'pr-45.md'), 'utf8'), timeLine(T0)));
      inst.dispose(); p.dispose();
    }

    // in an unfocused window: the tab made active again, copied then (R13); the same PR picked again while it is shown,
    // by a message or by a command opening it: copied then, with that time, the pick spent, so a read again keeps it
    {
      rm(); clock = T0;
      const { inst, p } = await onDevelop({ pages, now, isFocused: () => false });
      await inst.open({ repo: 'acme/widgets', account: 'lee', number: 45 });
      await until('the PR', () => body(p).kind === 'pull');
      assert.strictEqual(timeLineOf(slurp(PR_COPY)), timeLine(T0));
      clock = T0 + 5000; p._setActive(false); p.reveal();
      assert.strictEqual(timeLineOf(slurp(PR_COPY)), timeLine(T0 + 5000), 'made active: copied, whatever focus the window reports');
      clock = T0 + 10000;
      await send(p, { type: 'pull', number: 45 });
      assert.strictEqual(timeLineOf(slurp(PR_COPY)), timeLine(T0 + 10000), 'picked again: copied');
      clock = T0 + 20000;
      await send(p, { type: 'refresh' });
      assert.strictEqual(timeLineOf(slurp(PR_COPY)), timeLine(T0 + 10000), 'the pick is spent: read again, the line stays');
      clock = T0 + 30000;
      await inst.open({ repo: 'acme/widgets', account: 'lee', number: 45 });
      await tick();
      assert.strictEqual(timeLineOf(slurp(PR_COPY)), timeLine(T0 + 30000), 'opened by a command again: copied');
      // a pick of a page left before it came is dropped: the next page is not copied for it
      let release; answers.pullPage = (spec) => (spec.number === 46 ? new Promise((res) => { release = () => res(pageOf(spec)); }) : pageOf(spec));
      clock = T0 + 40000;
      send(p, { type: 'pull', number: 46 }); await until('asked', () => release);
      await send(p, { type: 'commit', sha: SHA });
      assert.strictEqual(slurp(COMMIT_COPY), withTime(fs.readFileSync(FILE, 'utf8'), timeLine(T0 + 40000)), 'its own pick');
      rm(); release(); await tick();
      assert.strictEqual(slurp(PR_COPY), null, 'PR 46 left before its answer: no copy');
      reset();
      inst.dispose(); p.dispose();
    }

    // a page back after a read that failed keeps its time; so does one after a page file that could not be written
    {
      rm(); clock = T0;
      let failWrite = false;
      const brittle = { read: pages.read, remove: pages.remove, write: (n, t) => (failWrite && !n.startsWith('current') ? null : pages.write(n, t)) };
      const { inst, p } = await onDevelop({ pages: brittle, now });
      await send(p, { type: 'pull', number: 45 });
      assert.strictEqual(timeLineOf(slurp(PR_COPY)), timeLine(T0));
      answers.pullPage = async () => ({ ok: false, error: { kind: 'other', message: 'down' } });
      clock = T0 + 60000;
      await send(p, { type: 'refresh' });
      assert.strictEqual(body(p).kind, 'error');
      reset();
      clock = T0 + 120000;
      await send(p, { type: 'refresh' });
      assert.strictEqual(body(p).kind, 'pull');
      assert.strictEqual(timeLineOf(slurp(PR_COPY)), timeLine(T0), 'after a failed read: the line stays');
      failWrite = true; clock = T0 + 180000;
      await send(p, { type: 'refresh' });
      assert.strictEqual(inst.activePageFile(), null, 'its file was not written');
      failWrite = false; clock = T0 + 240000;
      await send(p, { type: 'refresh' });
      assert.ok(inst.activePageFile());
      assert.strictEqual(timeLineOf(slurp(PR_COPY)), timeLine(T0), 'after a failed write: the line stays');
      // a page that moves is brought to the front all the same
      await send(p, { type: 'commit', sha: SHA });
      await send(p, { type: 'pull', number: 45 });
      assert.strictEqual(timeLineOf(slurp(PR_COPY)), timeLine(T0 + 240000), 'back from another page: brought to the front');
      inst.dispose(); p.dispose();
    }

    // a PR retitled between two reads is the same page: the copy is rewritten, its line kept
    {
      rm(); clock = T0;
      const { inst, p } = await onDevelop({ pages, now });
      await send(p, { type: 'pull', number: 45 });
      answers.pullPage = async (spec) => { const r = pageOf(spec); r.page.title = 'Cache tokens'; return r; };
      clock = T0 + 60000;
      await send(p, { type: 'refresh' });
      const copy = slurp(PR_COPY);
      assert.ok(copy.startsWith('# PR #45 in acme/widgets: Cache tokens\n# Brought to the front: 2026-12-02T22:03:05Z\n'), copy);
      reset();
      inst.dispose(); p.dispose();
    }

    // opened on a PR by a command: picked
    {
      rm(); clock = T0;
      const { inst, p } = await onDevelop({ pages, now, isFocused: () => false });
      await inst.open({ repo: 'acme/widgets', account: 'lee', number: 45 });
      await until('the PR', () => body(p).kind === 'pull');
      assert.ok(timeLineOf(slurp(PR_COPY)), 'a copy');
      inst.dispose(); p.dispose();
    }

    // the tab made active again after another editor was active, its page unchanged: a new copy, with the later time
    {
      rm(); clock = T0;
      const { inst, p } = await onDevelop({ pages, now });
      await send(p, { type: 'commit', sha: SHA });
      assert.strictEqual(timeLineOf(slurp(COMMIT_COPY)), timeLine(T0));
      clock = T0 + 30000; p._setActive(false);
      assert.strictEqual(timeLineOf(slurp(COMMIT_COPY)), timeLine(T0), 'another editor active: no copy');
      assert.deepStrictEqual(inst.activePageFile(), { path: FILE, label: 'commit' }, 'still on screen');
      clock = T0 + 60000; p.reveal();
      assert.strictEqual(slurp(COMMIT_COPY), withTime(fs.readFileSync(FILE, 'utf8'), timeLine(T0 + 60000)));
      inst.dispose(); p.dispose();
    }

    // a read that fails leaves the copy
    {
      rm(); clock = T0; let fail = false;
      const flaky = { write: pages.write, remove: pages.remove, read: (n) => (fail ? null : pages.read(n)) };
      const { inst, p } = await onDevelop({ pages: flaky, now });
      await send(p, { type: 'pull', number: 45 });
      const copy = slurp(PR_COPY);
      assert.ok(copy);
      fail = true; clock = T0 + 60000;
      answers.pullPage = async (spec) => { const r = pageOf(spec); r.page.bodyHtml = '<p>Changed.</p>'; return r; };   // the page differs now
      await send(p, { type: 'refresh' });
      assert.ok(body(p).page.bodyHtml.includes('Changed'));
      assert.strictEqual(slurp(PR_COPY), copy, 'not rewritten from a read that failed');
      // a picked page whose GitHub read fails leaves the old copy byte for byte
      answers.pullPage = async () => ({ ok: false, error: { kind: 'other', message: 'down' } });
      await send(p, { type: 'pull', number: 46 });
      assert.strictEqual(body(p).kind, 'error');
      assert.strictEqual(slurp(PR_COPY), copy);
      reset();
      inst.dispose(); p.dispose();
    }

    // switched off: both copies go, and the tabs closing afterwards write none, nor a page read again
    {
      rm(); clock = T0;
      const { inst, p } = await onDevelop({ pages, now });
      await send(p, { type: 'commit', sha: SHA });
      await inst.open({ repo: 'acme/gears', account: 'lee', number: 7 });
      const g = rec.panels.at(-1);
      await until('the PR', () => posts(g).length && body(g).kind === 'pull');
      assert.ok(slurp(PR_COPY) !== null && slurp(COMMIT_COPY) !== null, 'two copies');
      inst.switchOff();
      assert.deepStrictEqual([slurp(PR_COPY), slurp(COMMIT_COPY)], [null, null], 'switched off: both gone');
      const planted = '# Commit 4e2f9a1 in acme/widgets: Cache the token per account\n# Brought to the front: 2026-12-02T20:00:00Z\n\nplanted\n';
      fs.writeFileSync(COMMIT_COPY, planted);
      await send(p, { type: 'refresh' });   // a page read again
      assert.strictEqual(slurp(COMMIT_COPY), planted, 'not rewritten once switched off');
      fs.rmSync(COMMIT_COPY);
      g.dispose(); p.reveal(); focus(true);   // as VS Code brings the other tab in front
      p.dispose(); inst.dispose();
      await tick();
      assert.deepStrictEqual([slurp(PR_COPY), slurp(COMMIT_COPY)], [null, null]);
    }
    rm();
    } finally {
      for (const [k, v] of [['state', had.state], ['onDidChangeWindowState', had.listen]]) { if (v === undefined) delete vs.window[k]; else vs.window[k] = v; }
    }
  }

  // the Agents part not there: the word to it fails, and nothing breaks
  {
    const was = rec.commands.get('perch.frontChanged');
    rec.commands.set('perch.frontChanged', async () => { throw new Error("command 'perch.frontChanged' not found"); });
    try {
      const { inst, p } = await onDevelop({ pages });
      await send(p, { type: 'commit', sha: SHA });
      assert.deepStrictEqual(inst.activePageFile(), { path: FILE, label: 'commit' });
      await send(p, { type: 'commits' });
      assert.strictEqual(inst.activePageFile(), null);
      await tick();   // a refusal let through would end the test here
      inst.dispose(); p.dispose();
    } finally { rec.commands.set('perch.frontChanged', was); }
  }

  fs.rmSync(root, { recursive: true, force: true });
  console.log('REPO PANEL OK');
})().catch((e) => { console.error(e); process.exit(1); });
