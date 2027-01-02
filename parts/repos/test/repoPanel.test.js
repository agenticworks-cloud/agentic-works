'use strict';
// The repo tab's host (note 520, "The buttons and the panel"; note 521, "The tab's branch"): one tab per repo, where it
// opens, the branch it is on, what it reads from the PRs part and draws, what the page's messages may make it do, and
// what it takes back after a reload.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fakeVscode, installVscode, makeMemento, fakeBehind, Uri } = require('./stubs');

const vs = fakeVscode();
installVscode(vs);
const rec = vs._rec;
const { createRepoPanels, pickColumn } = require('../src/repoPanel.js');
const { createLocalRepos } = require('../src/localRepos.js');
const { createBranchStore } = require('../src/branchStore.js');
const { createPageFiles, commitText, pullText } = require('../src/pageFiles.js');
const { GitHubError } = require('../src/github.js');
const { timeLine, timeLineOf, withTime } = require('../src/frontTime.js');
const { Services } = require('../../../src/services');
const { SPLASH, CUBE, offering } = require('../../../test/chatIconOffer');

process.exitCode = 1;   // cleared at the end: a promise never kept would end the process quietly, as if all had passed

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
const HEADER = { repo: 'acme/widgets', place: `${WIDGETS} · main`, copies: [WIDGETS, WIDGETS2], copy: WIDGETS };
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

// what a tab was posted, but for the Jira link rules (rulesTold) and its chat button's icon (iconsTold): the rest is draws
const posts = (p) => p.webview.posted.filter((x) => x.type !== 'linkRules' && x.type !== 'chatIcon');
const rulesTold = (p) => p.webview.posted.filter((x) => x.type === 'linkRules').map((x) => x.rules);
const iconsTold = (p) => p.webview.posted.filter((x) => x.type === 'chatIcon').map((x) => x.icon);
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

  // the page's policy: no inline script; the switches' page code, shared with a workspace's tab (note 710), that of the
  // box it asks in, shared with the Repos view (note 510), then the tab's own, each with its styles, all by one nonce
  const html = p.webview.html;
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(html);
  const scripts = [...html.matchAll(/<script nonce="([A-Za-z0-9]+)" src="([^"]+)"><\/script>/g)];
  assert.ok(csp && scripts.length === 3, html);
  assert.strictEqual(csp[1], `default-src 'none'; style-src vscode-res:; img-src vscode-res: data: https://github.com https://*.githubusercontent.com; script-src 'nonce-${scripts[0][1]}'`);
  assert.ok(scripts.every((s) => s[1] === scripts[0][1]), 'one nonce');
  assert.ok(['switches.js', 'deletebox.js', 'repo.js'].every((f, i) => scripts[i][2].endsWith('/ext/repos/media/' + f)), html);
  // and, first, the code of the Jira links (note 411) and of the chat button's icon (note 224), written into the page
  // under the same nonce
  const inline = ['jiraLinks.js', 'chatIcon.js'].map((f) => `<script nonce="${scripts[0][1]}">${fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8')}</script>`).join('');
  assert.strictEqual(html.match(/<script nonce/g).length, 5);
  assert.ok(html.indexOf(inline) > 0 && html.indexOf(inline) < html.indexOf('/media/switches.js'), 'inline, before the others');
  const at = (s) => html.indexOf(s);
  const inOrder = ['switches.css', 'deletebox.css', 'repo.css', 'switches.js'].map((f) => at(`/media/${f}"`));
  assert.ok(inOrder.every((x, i) => x > (i ? inOrder[i - 1] : 0)), html);

  // reading…, then the list, read with the row's account; the header shows the first copy as the tree does. Until its
  // branch is settled the tab names none; then, with nothing kept, the branch most open PRs go into, and the PRs into it
  await until('the list', () => posts(p).length >= 2);
  assert.ok(HEADER.place.endsWith('/git/widgets · main'), HEADER.place);
  assert.deepStrictEqual(posts(p)[0], { type: 'draw', view: { header: HEADER, links: { shown: 'prs', branch: null, choices: [] }, want: { kind: 'list' }, body: { kind: 'reading' } }, saved: { repo: 'acme/widgets' } });
  assert.deepStrictEqual(posts(p)[1], { type: 'draw', view: { header: HEADER, links: { shown: 'prs', branch: 'main', choices: ON_MAIN }, want: { kind: 'list' },
    body: { kind: 'list', pulls: PULLS.pulls, total: 2, login: 'lee', branch: 'main' } }, saved: { repo: 'acme/widgets' } });
  assert.deepStrictEqual(calls.splice(0), [['repoBases', { repo: 'acme/widgets', account: 'lee' }], ['repoPulls', { repo: 'acme/widgets', account: 'lee', base: 'main' }]]);
  assert.ok(ghCalls.length > 0 && ghCalls.every(([, login, owner, name]) => login === 'lee' && owner === 'acme' && name === 'widgets'), JSON.stringify(ghCalls));
  ghCalls.length = 0;
  assert.deepStrictEqual(state.get('gannet.repoTabs.v1'), { 'acme/widgets': 'lee' });

  // a page that loads again is drawn what it showed
  let n = posts(p).length;
  await send(p, { type: 'ready' });
  assert.deepStrictEqual(posts(p).slice(n), [posts(p)[n - 1]]);
  assert.deepStrictEqual(rulesTold(p), [{ site: null, pages: false, projects: [] }], 'and the Jira link rules, none without the part');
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
  assert.deepStrictEqual(posts(g)[0].view.header, { repo: 'acme/gears', place: 'only on GitHub', copies: [], copy: null });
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

  // a link in the tab is VS Code's to open (2026-12-05): the host opens none the page names, https or not
  rec.opened.length = 0;
  await send(p, { type: 'link', url: 'https://github.com/acme/widgets/pull/45' });
  for (const url of ['javascript:x', 'JaVaScRiPt:x', ' javascript:x', 'command:workbench.action.reloadWindow', 'vscode://x',
    'file:///etc/passwd', 'http://github.com/acme/widgets', 'not a link', 42, null]) await send(p, { type: 'link', url });
  assert.deepStrictEqual(rec.opened, []);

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
  // a chat elsewhere, being opened, in front already (showing it changes nothing on screen: Sean, 2026-12-27, "clicking ask
  // button does nothing") or not to be opened: said beside the pill; a command that throws or is missing too
  const noteOf = async (answer) => { answers.openPullChat = async () => { if (answer instanceof Error) throw answer; return answer; }; const n = posts(p).length; await send(p, { type: 'chat' }); return posts(p).slice(n); };
  for (const [answer, text] of [[{ result: 'elsewhere', window: 'acme' }, 'Its chat is open in the acme window.'], [{ result: 'pending', window: 'acme' }, 'Its chat is being opened in the acme window.'],
    [{ result: 'elsewhere' }, 'Its chat is open in another window.'], [{ result: 'pending', window: '' }, 'Its chat is being opened in another window.'],
    [{ result: 'opened', inFront: 'Token cache' }, 'Its chat is "Token cache", already in front.'],
    [{ result: 'none' }, "Couldn't open its chat; see the Agents output."], [new Error('boom'), "Couldn't open its chat; see the Agents output."]]) {
    assert.deepStrictEqual(await noteOf(answer), [{ type: 'chatNote', text }], text);
  }
  // opened: nothing to say, and what was said of the click before goes
  assert.deepStrictEqual(await noteOf({ result: 'opened' }), [{ type: 'chatNote', text: '' }]);
  for (const answer of [{ result: 'opened' }, { result: 'created' }, { result: 'opened', inFront: true }]) assert.deepStrictEqual(await noteOf(answer), [], JSON.stringify(answer));
  // a page drawn again says nothing of it, so there is nothing to take back
  await noteOf({ result: 'none' });
  await send(p, { type: 'pull', number: 45 });
  assert.deepStrictEqual(await noteOf({ result: 'opened' }), []);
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

  // ← PRs reads the list again only when the last reading is over a minute old. The clock is moved on first: what is read
  // within half a minute of the merge and the update above is read again anyway
  const realNow = Date.now;
  let on = 61000;
  Date.now = () => realNow() + on;
  try {
    await send(p, { type: 'list' });
    assert.deepStrictEqual(calls.splice(0), [['repoPulls', { repo: 'acme/widgets', account: 'lee', base: 'main' }]]);
    const listView = lastView(p);
    await send(p, { type: 'pull', number: 45 });
    calls.length = 0;
    await send(p, { type: 'list' });
    assert.deepStrictEqual(calls, []);
    assert.deepStrictEqual(lastView(p), listView);
    on += 61000;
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

  // the copy chooser, by path (note 710, "Settled while planning"): another copy's place, over what the tab shows. Only
  // a copy of the repo's is taken
  n = posts(p).length;
  for (const m of [{ index: 1 }, { path: 5 }, { path: '/elsewhere' }]) await send(p, { type: 'copy', ...m });
  assert.strictEqual(posts(p).length, n);
  await send(p, { type: 'copy', path: WIDGETS2 });
  assert.deepStrictEqual(lastView(p).header, { repo: 'acme/widgets', place: `${WIDGETS2} · token-cache`, copies: [WIDGETS, WIDGETS2], copy: WIDGETS2 });
  assert.strictEqual(body(p).kind, 'list');
  assert.deepStrictEqual(calls, []);
  await send(p, { type: 'refresh' });
  assert.strictEqual(lastView(p).header.copy, WIDGETS2);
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
  for (const kept of [{}, { 'acme/widgets': '-lee' }]) {
    const { inst, panel } = await restore({ repo: 'acme/widgets', number: 45 }, { kept });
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
  // group and closes the old one, rather than a second tab that would close itself once clicked (note 520: "One tab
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
    // what GitHub has to work out after that has its three more readings all the same
    const since = () => calls.slice(3).filter(([name]) => name === 'repoPulls').length;
    answers.repoPulls = async () => listOf(SETTLING);
    await send(p, { type: 'refresh' });
    await until('three more readings after a settled one', () => since() === 4);
    await wait(80);
    assert.strictEqual(since(), 4, 'counted from nought again');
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
      assert.deepStrictEqual([body(p).kind, lastView(p).want.number], ['pull', number], 'and drawn');
    };
    await pageReads(45, { tracked: null, line: SETTLING }, 4);
    await pageReads(46, { tracked: { ...pageOf({ number: 46 }).page.tracked, settling: true } }, 4);
    await pageReads(47, { line: SETTLING }, 1);   // the panel's line is settled
    // a PR whose branch is being updated: its page says updating… until the PRs panel has seen the new head (note 530), and
    // is read again till then. Merged, it has nothing about to change
    await pageReads(45, { tracked: { ...pageOf({ number: 45 }).page.tracked, busy: true, busyText: 'updating…' } }, 4);
    await pageReads(46, { state: 'MERGED', tracked: null, line: null }, 1);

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

  // an Ask slow to be answered: the first search for the chat that made a PR reads every chat of a month, some 12 s. The
  // page says its chat is being looked for until the answer, and through a page read again meanwhile
  {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const LOOKING = { type: 'chatNote', text: 'Looking for its chat…' };
    const held = [];   // the Asks out: each answered by its own
    const slow = async (o = { lookingMs: 20 }) => {
      reset(); calls.length = 0; held.length = 0;
      answers.openPullChat = () => new Promise((r) => { held.push(r); });
      const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches, pollMs: 1e9, ...o });
      await inst.open({ repo: 'acme/widgets', account: 'lee', number: 45 });
      const p = rec.panels.at(-1);
      await until('PR 45', () => body(p).kind === 'pull');
      const n = posts(p).length;
      return { inst, p, since: () => posts(p).slice(n).map((x) => (x.type === 'chatNote' ? x.text : `${x.view.body.kind}${x.view.want.number ? ` ${x.view.want.number}` : ''}`)) };
    };
    const asks = () => calls.filter(([name]) => name === 'openPullChat').map(([, spec]) => spec.number);

    // said once it is slow, and taken back when the chat opens; a click meanwhile is the same Ask
    let { inst, p, since } = await slow();
    let asked = send(p, { type: 'chat' });
    assert.deepStrictEqual(since(), [], 'nothing yet: most answers come at once');
    await until('the note', () => since().length === 1);
    assert.deepStrictEqual(posts(p).at(-1), LOOKING);
    send(p, { type: 'chat' });   // not waited for: an Ask of its own would never be answered
    await wait(60);
    assert.deepStrictEqual([asks(), since()], [[45], [LOOKING.text]]);
    held[0]({ result: 'created' });
    await asked;
    assert.deepStrictEqual(since(), [LOOKING.text, '']);
    // answered, the next click is an Ask of its own; what came of it takes the note's place
    asked = send(p, { type: 'chat' });
    await until('the note again', () => since().length === 3);
    held[1]({ result: 'opened', inFront: 'Token cache' });
    await asked;
    assert.deepStrictEqual([asks(), since().slice(2)], [[45, 45], [LOOKING.text, 'Its chat is "Token cache", already in front.']]);
    // one answered at once has no such note, then or later
    asked = send(p, { type: 'chat' });
    held[2]({ result: 'elsewhere', window: 'acme' });
    await asked;
    await wait(60);
    assert.deepStrictEqual(since().slice(4), ['Its chat is open in the acme window.']);
    inst.dispose(); p.dispose();

    // slow is half a second; an answer sooner than what is slow has nothing said before it
    ({ inst, p, since } = await slow({}));
    asked = send(p, { type: 'chat' });
    const from = Date.now();
    await until('the note', () => since().length === 1);
    assert.ok(Date.now() - from >= 450, `said after ${Date.now() - from} ms`);
    held[0]({ result: 'opened' });
    await asked;
    inst.dispose(); p.dispose();
    ({ inst, p, since } = await slow({ lookingMs: 2000 }));
    asked = send(p, { type: 'chat' });
    await wait(30);
    held[0]({ result: 'opened' });
    await asked;
    assert.deepStrictEqual(since(), []);
    inst.dispose(); p.dispose();

    // the page read again while its chat is looked for says so still; read again before it is slow, it says nothing yet
    ({ inst, p, since } = await slow());
    asked = send(p, { type: 'chat' });
    await send(p, { type: 'refresh' });
    assert.deepStrictEqual(since(), ['pull 45']);
    await until('the note', () => since().length === 2);
    await send(p, { type: 'refresh' });
    assert.deepStrictEqual(since(), ['pull 45', LOOKING.text, 'pull 45', LOOKING.text]);
    held[0]({ result: 'opened' });
    await asked;
    await send(p, { type: 'refresh' });
    assert.deepStrictEqual(since().slice(4), ['', 'pull 45'], 'answered: no longer said');
    inst.dispose(); p.dispose();

    // another PR on screen by then: nothing said there, and its own Ask is one of its own; back on the first, it is said
    ({ inst, p, since } = await slow());
    asked = send(p, { type: 'chat' });
    await send(p, { type: 'pull', number: 48 });
    await wait(60);
    assert.deepStrictEqual(since(), ['reading 48', 'pull 48']);
    await send(p, { type: 'pull', number: 45 });
    assert.deepStrictEqual(since().slice(2), ['reading 45', LOOKING.text, 'pull 45', LOOKING.text]);
    await send(p, { type: 'pull', number: 48 });
    assert.deepStrictEqual(since().slice(6), ['reading 48', 'pull 48']);
    const second = send(p, { type: 'chat' });
    assert.deepStrictEqual(asks(), [45, 48]);
    const m = since().length;
    held[0]({ result: 'none' });
    await asked;
    assert.deepStrictEqual(since().slice(m), [], "the first PR's answer is not said on the second");
    send(p, { type: 'chat' });
    assert.deepStrictEqual(asks(), [45, 48], 'nor does it end the Ask that is out there');
    held[1]({ result: 'opened', inFront: 'Gears' });
    await second;
    assert.deepStrictEqual(since().slice(m), ['Its chat is "Gears", already in front.']);
    inst.dispose(); p.dispose();

    // the tab closed, or the part stopped, meanwhile: nothing more is said
    for (const stop of ['tab', 'part']) {
      ({ inst, p, since } = await slow());
      asked = send(p, { type: 'chat' });
      if (stop === 'tab') p.dispose(); else inst.dispose();
      await wait(60);
      held[0]({ result: 'none' });
      await asked;
      assert.deepStrictEqual(since(), [], stop);
      if (stop === 'tab') inst.dispose(); else p.dispose();
    }

    // a commit's Ask as a PR's
    ({ inst, p, since } = await slow());
    let opened;
    vs.commands.registerCommand('perch.openItemChat', () => new Promise((r) => { opened = r; }));
    await send(p, { type: 'commit', sha: SHA });
    asked = send(p, { type: 'commitChat' });
    await until('the note', () => posts(p).at(-1).type === 'chatNote');
    assert.deepStrictEqual(posts(p).at(-1), LOOKING);
    opened({ result: 'opened', inFront: '4e2f9a1' });
    await asked;
    assert.deepStrictEqual(posts(p).at(-1), { type: 'chatNote', text: 'Its chat is "4e2f9a1", already in front.' });
    rec.commands.delete('perch.openItemChat');
    inst.dispose(); p.dispose();
    fs.rmSync(BRANCHES, { force: true });
  }

  // ---- the tab's branch (note 521). BRANCHES is shared by every block, so a block that wants nothing kept for its repo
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
  // opened from the PRs panel say, is settled and has them read then, never the other branch's drawn under its name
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
    assert.deepStrictEqual(calls, [['repoBases', { repo: 'acme/widgets', account: 'lee' }], ['repoPulls', { repo: 'acme/widgets', account: 'lee', base: 'develop' }]]);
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
    // a PR's page needs none
    await send(p, { type: 'pull', number: 45 });
    assert.strictEqual(body(p).kind, 'pull');
    await send(p, { type: 'list' });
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

  // ---- Commits (note 521, call 20): the branch's commits, read by this part, whatever the PRs part does
  // a tab on develop, settled there (where open PRs go: develop, 12), and what each view reads; with `pages`, the
  // pages' files for the chat
  const onDevelop = async (o = {}) => {
    fs.rmSync(BRANCHES, { force: true });
    reset(); calls.length = 0; ghCalls.length = 0;
    answers.repoBases = async () => ({ ok: true, bases: [{ name: 'develop', count: 12 }, { name: 'main', count: 1 }], total: 13 });
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches, pages: o.pages, now: o.now, isFocused: o.isFocused, holder: o.holder, copiesOpen: o.open, settleMs: o.settleMs });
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

  // an empty repo (note 521, call 39): GitHub reads it, its default branch main, but answers 404 for every branch and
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
  // a merge or an update from a PR's page changes what the lists say: the PR gone from them, the others behind their
  // branch, a commit more. So ← PRs and Commits read again after one, however fresh; after any other link, from memory
  {
    const { inst, p } = await onDevelop();
    const realNow = Date.now;
    let on = 0;   // the clock, moved on a minute before each link, so that the one before counts no more
    Date.now = () => realNow() + on;
    const asked = () => [calls.filter(([m]) => m === 'repoPulls').length, ghCalls.filter(([m]) => m === 'listCommits').length];
    const askedAfter = async (kind, which) => {
      actionKind = kind;
      on += 61000;
      for (const type of ['commits', 'list']) await send(p, { type });
      await send(p, { type: 'pull', number: 45 });
      await send(p, { type: 'act', which });
      calls.length = ghCalls.length = 0;
      for (const type of ['list', 'commits']) { await send(p, { type }); assert.strictEqual(body(p).kind, type === 'list' ? 'list' : 'commits'); }
      return asked();
    };
    for (const [kind, which, again] of [['merge', 'action', 1], ['update', 'action', 1], ['prompt', 'action', 0], ['open', 'action', 0], ['merge', 'extra', 0]]) {
      assert.deepStrictEqual(await askedAfter(kind, which), [again, again], `${kind}, ${which}`);
    }

    // gone back to a list, or on to another PR, while it merges: what the tab shows by then is read again once it is over.
    // `back` answers what is read then, after `m`, a message of the page's or anything else done, came while the link ran
    actionKind = 'merge';
    const back = async (m, q = p) => {
      on += 61000;
      await send(q, { type: 'list' });
      await send(q, { type: 'pull', number: 45 });
      let finish;
      answers.pullAct = () => new Promise((r) => { finish = r; });
      const merging = send(q, { type: 'act', which: 'action' });
      await until('the merge', () => !!finish);
      await (typeof m === 'function' ? m() : send(q, m));
      calls.length = ghCalls.length = 0;
      const merged = { ...PULLS, total: 1, pulls: [PULLS.pulls[0]] };
      answers.repoPulls = async () => merged;
      finish(true);
      await merging;
      return calls.map(([name, spec]) => [name, spec.number]).concat(ghCalls.filter(([name]) => ['listCommits', 'getCommit'].includes(name)).map(([name]) => [name]));
    };
    assert.deepStrictEqual(await back({ type: 'list' }), [['repoPulls', undefined]]);
    assert.deepStrictEqual([body(p).kind, body(p).pulls.map((x) => x.number)], ['list', [48]], 'the merged PR is gone');
    assert.deepStrictEqual(await back({ type: 'commits' }), [['listCommits']]);
    assert.deepStrictEqual(await back({ type: 'pull', number: 48 }), [['pullPage', 48]]);
    // a commit's page too: one the merge brought to the branch says from then on which PR it came with
    assert.deepStrictEqual(await back({ type: 'commit', sha: SHA }), [['getCommit']]);
    // its dialog left open for over a minute: a list read meanwhile, however fresh, is one of before the merge
    await back(async () => {
      on += 61000;
      answers.repoPulls = async () => PULLS;
      await send(p, { type: 'list' });
      await send(p, { type: 'commit', sha: SHA });
    });
    calls.length = 0;
    await send(p, { type: 'list' });
    assert.deepStrictEqual([asked()[0], body(p).pulls.map((x) => x.number)], [1, [48]]);
    // a link that fails, or whose command went with the PRs part: over all the same, and the PR is read again
    for (const how of ['fails', 'gone']) {
      await send(p, { type: 'pull', number: 45 });
      if (how === 'fails') answers.pullAct = async () => { throw new Error('boom'); }; else rec.commands.delete('kestrel.pullAct');
      const drawn = posts(p).length;
      calls.length = 0;
      await send(p, { type: 'act', which: 'action' });
      assert.deepStrictEqual([posts(p).slice(drawn).map((x) => x.view.body.busy), calls.at(-1)], [['merging…', null], ['pullPage', { repo: 'acme/widgets', number: 45, account: 'lee' }]], how);
      prsPart(true);
    }
    // a list asked while it merged, its answer the last to come, is not what the tab shows
    const lists = [];
    answers.repoPulls = () => new Promise((r) => { lists.push(r); });
    await send(p, { type: 'pull', number: 45 });
    let finish;
    answers.pullAct = () => new Promise((r) => { finish = r; });
    const merging = send(p, { type: 'act', which: 'action' });
    await until('the merge', () => !!finish);
    const early = send(p, { type: 'list' });   // within half a minute of the merge before, so it is asked
    await until('a list asked while it merges', () => lists.length === 1);
    finish(true);
    await until('one asked once it is over', () => lists.length === 2);
    lists[1]({ ...PULLS, total: 1, pulls: [PULLS.pulls[0]] });
    await merging;
    lists[0](PULLS);
    await early;
    assert.deepStrictEqual(body(p).pulls.map((x) => x.number), [48]);
    answers.repoPulls = async () => PULLS;

    // one link at a time: while it merges a second click is none, and the tab, shown again over a minute after its
    // reading, is not read; the page left and come back to says merging… still, another PR's does not
    assert.deepStrictEqual(await back(async () => {
      calls.length = 0;
      for (const which of ['action', 'extra']) send(p, { type: 'act', which });
      on += 61000;
      p._setVisible(false); p._setVisible(true); await tick();
      assert.deepStrictEqual(calls, []);
      for (const [number, busy] of [[48, null], [45, 'merging…']]) {
        await send(p, { type: 'pull', number });
        assert.deepStrictEqual([body(p).page.number, body(p).busy], [number, busy]);
      }
    }), [['pullPage', 45]]);
    assert.strictEqual(body(p).busy, null);
    // closed while it merges, the tab or its window: nothing is read any more
    for (const close of [(t) => t.p.dispose(), (t) => t.inst.dispose()]) {
      const t = await onDevelop();
      assert.deepStrictEqual(await back(() => close(t), t.p), []);
      t.inst.dispose(); t.p.dispose();
    }
    // any other link: the PR's own page is read again, not drawn for the click, and nothing once the tab has moved on
    actionKind = 'prompt';
    assert.deepStrictEqual(await back(() => assert.deepStrictEqual(posts(p).slice(-2).map((x) => x.view.body.kind), ['reading', 'pull'])), [['pullPage', 45]]);
    for (const m of [{ type: 'pull', number: 48 }, { type: 'list' }, { type: 'commits' }]) assert.deepStrictEqual(await back(m), [], m.type);
    actionKind = 'merge';

    // ⟳ and a pick settle the tab's branch. Cut short there, by a page opened or by the reading once a merge is over, they
    // leave it to the next list or commits, never drawn from memory then: a branch gone from GitHub is said to be. The
    // page itself is of no branch, and is read at once
    const MISSING = { kind: 'missing', branch: 'develop' }, again = { type: 'refresh' }, list = { type: 'list' }, pr = { type: 'pull', number: 45 };
    const start = async (name) => { resetGh(); await send(p, { type: 'branch', name }); };
    const stopped = async (m) => {   // m's reading, stopped where it settles, develop gone by then; answers what lets it go on
      gh.hasBranch = async (owner, repo, name) => name === 'main';
      const { repoBases } = answers;
      let answer;
      answers.repoBases = () => new Promise((r) => { answer = () => r(repoBases()); });
      const late = send(p, m);
      await until('the branch being settled', () => answer);
      answers.repoBases = repoBases;
      return async () => { answer(); await late; };
    };
    for (const [m, from] of [[again, 'develop'], [{ type: 'branch', name: 'develop' }, 'main']]) {
      await start(from);
      let goOn = await stopped(m);
      calls.length = ghCalls.length = 0;
      await send(p, pr); await send(p, { type: 'commit', sha: SHA });
      assert.deepStrictEqual([...calls, ...ghCalls].map(([name]) => name), ['pullPage', 'getCommit', 'commitPulls'], `${m.type}, then a PR's page and a commit's`);
      await send(p, list);
      assert.deepStrictEqual(body(p), MISSING, `${m.type}, then ← PRs`);
      await goOn();
      await start(from);
      await back(async () => { await send(p, list); goOn = await stopped(m); });
      assert.deepStrictEqual(body(p), MISSING, `${m.type}, then the merge over`);
      await goOn();
      assert.deepStrictEqual(body(p), MISSING);
    }
    on += 61000;   // so that the list is one to draw from memory, but for its branch
    await start('develop');
    await send(p, pr);
    const goOn = await stopped(again);
    await send(p, list);
    assert.deepStrictEqual(body(p), MISSING, '⟳ on a PR, then ← PRs');
    await goOn();
    Date.now = realNow;
    inst.dispose(); p.dispose();
  }
  // GitHub shows a merge or an update a moment late: the updated branch's new head, the merge state of the PRs left. For
  // half a minute after one, three settleMs, a list in view is read again every settleMs, also one that could not be read
  // and however often ⟳ is pressed, and none read within it is drawn from memory, then or later. What GitHub is still
  // working out at its end has its three tries from then on. A page is read once
  {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const realNow = Date.now;
    let at = realNow(), takes = 0;   // the clock, which only moves by hand and by what a list's reading takes
    Date.now = () => at;
    const { inst, p } = await onDevelop({ settleMs: 20 });   // so the half minute is 60 of the clock's
    let says = () => PULLS;
    answers.repoPulls = async () => { at += takes; return says(); };
    gh.listCommits = async () => { at += takes; return COMMITS; };
    const list = { type: 'list' }, commits = { type: 'commits' }, commit = { type: 'commit', sha: SHA }, again = { type: 'refresh' };
    const asks = { list: 'repoPulls', commits: 'listCommits', act: 'pullPage', commit: 'getCommit' };   // what each reads
    // `ms`, messages of the page's one after another, have the first's view read `many` times in all, and no more; what
    // the PRs part tells (told) has the list read
    const told = { type: 'told', repo: 'acme/widgets', number: 45 };
    const readOn = async (ms, many, what) => {
      const reads = () => [...calls, ...ghCalls].filter(([name]) => name === (asks[ms[0].type] || asks.list)).length;
      calls.length = ghCalls.length = 0;
      for (const m of ms) await (m === told ? inst.pullChanged(told) : send(p, m));
      await until(`${what}: ${many} readings`, () => reads() >= many);
      await wait(60);
      assert.strictEqual(reads(), many, what);
    };
    // the link pressed on #45's page, over at once: the half minute starts, in which each list's reading takes `each`
    const acted = async (each, kind = 'merge') => {
      actionKind = kind;
      at += 61000; takes = 0; says = () => PULLS;
      await send(p, list); await send(p, { type: 'pull', number: 45 });
      await readOn([{ type: 'act', which: 'action' }], 1, `the PR's page after the ${kind}`);
      takes = each;
    };
    const GEARS = PULLS.pulls[0], late = { ...PULLS, pulls: [{ ...GEARS, state: { text: 'update branch', dot: 'red' } }] };
    for (const kind of ['update', 'merge']) {
      await acted(20, kind);
      await readOn([commit], 1, `a commit's page after the ${kind}`);
      const answered = [{ ok: false, error: { kind: 'other', message: 'x' } }, PULLS, late];
      says = () => answered.shift();
      await readOn([list], 3, `the list after the ${kind}`);
      assert.deepStrictEqual(body(p).pulls, late.pulls, `${kind}: what GitHub shows by then`);
      await readOn([list], 0, `${kind}: that one drawn from memory`);
    }
    await acted(1);
    at += 58;
    await readOn([commits], 2, 'Commits in the last moment of it');
    await readOn([commits], 0, 'those drawn from memory');
    await acted(0);
    await readOn([list, commit], 1, 'the list left before it is read again');
    at += 60;
    await send(p, commit);
    await readOn([list], 1, 'gone back to once the half minute is over, from a page read since');
    await readOn([list], 0, 'then drawn from memory');
    await acted(5);
    const over = at;
    says = () => (at < over + 30 ? PULLS : late);
    await readOn([list, again, again, again], 12, '⟳ pressed meanwhile uses no reading up');
    assert.deepStrictEqual(body(p).pulls, late.pulls);
    await acted(20);
    says = () => ({ ...PULLS, pulls: [{ ...GEARS, state: { text: 'waiting for GitHub', dot: 'running', settling: true } }] });
    await readOn([list], 6, 'waiting for GitHub: the half minute, then three times more');
    // a PR changed in the PRs panel, as when a review is asked for there, is a moment late too
    const quiet = async (...ms) => { at += 61000; takes = 0; says = () => PULLS; for (const m of [list, ...ms]) await send(p, m); takes = 20; };
    await quiet();
    await readOn([told], 3, 'the list in view when a PR on it changed');
    await readOn([list], 0, 'then drawn from memory');
    await quiet({ type: 'pull', number: 48 });
    await readOn([told], 0, 'another PR\'s page is left as it is');
    await readOn([list], 3, 'and the list read before it changed is not drawn from memory');
    Date.now = realNow;
    inst.dispose(); p.dispose();
  }
  // the PRs part tells of a PR changed in its panel, as when a review is asked for there (note 530): its page and the PR
  // list are read again at once, what they say standing until the answer; other pages, and other repos' tabs, are not
  {
    const { inst, p } = await onDevelop();
    const page = { type: 'pull', number: 45 };
    const told = async (spec) => { calls.length = ghCalls.length = 0; inst.pullChanged(spec); await tick(); return [...calls, ...ghCalls].map(([name]) => name); };
    const now = async (text) => { answers.pullPage = async (spec) => { const r = pageOf(spec); r.page.tracked.text = text; return r; }; };
    for (const [m, reads] of [[{ type: 'list' }, ['repoPulls']], [{ type: 'pull', number: 48 }, []], [{ type: 'commits' }, []], [{ type: 'commit', sha: SHA }, []], [page, ['pullPage']]]) {
      await send(p, m);
      const drawn = posts(p).length;
      await now('waiting for Mina Park');
      assert.deepStrictEqual(await told({ repo: 'Acme/Widgets', number: 45 }), reads, JSON.stringify(m));
      assert.ok(posts(p).slice(drawn).every((x) => x.view.body.kind !== 'reading'), 'no reading… in between');
    }
    assert.strictEqual(body(p).page.tracked.text, 'waiting for Mina Park');
    for (const spec of [undefined, null, 'acme/widgets', {}, { repo: 'acme/widgets' }, { repo: 'acme/widgets', number: '45' }, { repo: 7, number: 45 }, { repo: 'acme/apis', number: 45 }]) {
      assert.deepStrictEqual(await told(spec), [], JSON.stringify(spec));
    }
    // read before the change, an answer that comes after it isn't drawn
    let late;
    answers.pullPage = () => new Promise((r) => { late = r; });
    const before = send(p, page);
    await until('the page being read', () => late);
    await now('waiting for Kim Doe');
    assert.deepStrictEqual(await told({ repo: 'acme/widgets', number: 45 }), ['pullPage']);
    late(pageOf({ number: 45 })); await before;
    assert.strictEqual(body(p).page.tracked.text, 'waiting for Kim Doe');
    // out of view, or while one of its links is under way: once it can be
    p._setVisible(false);
    assert.deepStrictEqual(await told({ repo: 'acme/widgets', number: 45 }), []);
    p._setVisible(true); await tick();
    assert.deepStrictEqual(calls.map(([name]) => name), ['pullPage']);
    p._setVisible(false); p._setVisible(true); await tick();
    assert.strictEqual(calls.length, 1, 'once');
    let over;
    answers.pullAct = () => new Promise((r) => { over = r; });
    const link = send(p, { type: 'act', which: 'action' });
    await until('the link', () => over);
    assert.deepStrictEqual(await told({ repo: 'acme/widgets', number: 45 }), []);
    over(true); await link; await tick();
    assert.deepStrictEqual(calls.map(([name]) => name), ['pullPage']);
    inst.dispose();
    assert.deepStrictEqual(await told({ repo: 'acme/widgets', number: 45 }), [], 'the window closing');
    p.dispose();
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

  // a commit's page (note 521, call 21): opened from Commits, ← Commits draws the cached list, #47 opens that PR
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
      about: `This chat is about the commit ${full} in acme/widgets: ${body(p).commit.headline}.`, dir: WIDGETS,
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

  // ---- the page in front, for the chat (note 521, calls 24 and 25): a PR's or a commit's page, written to a file that
  // is named while its tab is the one last in front, on screen and on that page; the Agents part told when that changes
  const PAGES = path.join(root, 'cache', 'copies', 'repos');
  const pages = createPageFiles({ dir: PAGES, currentDir: path.join(root, 'cache') });   // the current files at the top, as in the part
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

  // what the secret rules find is hidden in a page, held while its tab is open, and the page goes with its last panel
  // (note 721); the commit Ask's first sentence hides it too, in the short form
  {
    const { holderFor } = require('../src/secretHide.js');
    const j = (...a) => a.join('');
    const K = j('AKIA', 'IOSFODNN7', 'EXAMPLE');
    const long = '[secret ' + 'hidden: AWS access key, handle abcdef]';
    const short = '[secret ' + 'hidden: AWS access key]';
    const holds = [];
    const service = {
      exceptions: () => ({ ignore: [], allowed: [] }), handleOf: () => 'abcdef', shim: '/aw/aw-secret',
      hold: (key, held) => holds.push(['hold', key, held]), release: (key) => holds.push(['release', key]),
    };
    const holder = holderFor({ value: service });
    const opened = []; const closedAsk = []; let last = false;
    const open = { opened: (f) => opened.push(f), closed: (f) => { closedAsk.push(f); return last; } };
    const { inst, p } = await onDevelop({ pages, holder, open });
    gh.getCommit = async (o, r, sha) => ({ ...COMMIT, sha, headline: `Use ${K}`, rest: `and ${K} again` });
    await send(p, { type: 'commit', sha: SHA });
    const file = path.join(PAGES, 'acme', 'widgets', 'commit-4e2f9a1b2c3d.md');
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(!text.includes(K), text);
    const lines = text.split('\n');
    assert.ok(lines[0].startsWith('# Commit 4e2f9a1 in acme/widgets: Use ' + long), lines[0]);
    assert.ok(lines[1] === '' && lines.slice(2, 6).every((l) => l.startsWith('> ')), text);
    assert.deepStrictEqual(opened, [file]);
    const h = holds.filter((x) => x[0] === 'hold').at(-1);
    assert.strictEqual(h[1], 'repos:acme/widgets/commit-4e2f9a1b2c3d');
    assert.strictEqual(h[2][0].value, K);
    assert.strictEqual(h[2][0].where.item, 'Use ' + long);
    // current-commit.md is a copy of the hidden page
    const cur = path.join(path.dirname(path.dirname(PAGES)), 'current-commit.md');
    if (fs.existsSync(cur)) assert.ok(!fs.readFileSync(cur, 'utf8').includes(K));
    // the Ask's first sentence: the short form
    const specs = [];
    vs.commands.registerCommand('perch.openItemChat', (spec) => { specs.push(spec); return { result: 'opened' }; });
    await send(p, { type: 'commit', sha: SHA });
    await send(p, { type: 'commitChat' });
    assert.strictEqual(specs.length, 1);
    assert.ok(!JSON.stringify(specs[0]).includes(K) && specs[0].about.includes('Use ' + short) && specs[0].tooltip.includes(short), JSON.stringify(specs[0]));
    rec.commands.delete('perch.openItemChat');
    // closed while another window shows the page: the file stays, the value is released; the last one removes it
    p.dispose();
    await tick();
    assert.deepStrictEqual(closedAsk, [file]);
    assert.ok(holds.some((x) => x[0] === 'release' && x[1] === 'repos:acme/widgets/commit-4e2f9a1b2c3d'));
    assert.ok(fs.existsSync(file), 'another window shows it');
    assert.ok(fs.existsSync(cur), 'current-commit.md stays');
    inst.dispose();
    last = true;
    const second = await onDevelop({ pages, holder, open });
    gh.getCommit = async (o, r, sha) => ({ ...COMMIT, sha, headline: `Use ${K}`, rest: `and ${K} again` });
    await send(second.p, { type: 'commit', sha: SHA });
    second.p.dispose(); await tick();
    assert.ok(!fs.existsSync(file), 'the last one removes it');
    assert.ok(fs.existsSync(cur), 'current-commit.md stays');
    second.inst.dispose();
    // a PR's page: the title held, hidden in the heading
    last = true;
    const pr = await onDevelop({ pages, holder, open });
    const was = answers.pullPage;
    answers.pullPage = async (spec) => { const r = await was(spec); return r.ok ? { ...r, page: { ...r.page, title: `Rotate ${K}` } } : r; };
    await send(pr.p, { type: 'pull', number: 45 });
    answers.pullPage = was;
    const prFile = path.join(PAGES, 'acme', 'widgets', 'pr-45.md');
    const ptext = fs.readFileSync(prFile, 'utf8');
    assert.ok(ptext.startsWith('# PR #45 in acme/widgets: Rotate ' + long + '\n\n> '), ptext);
    assert.ok(holds.some((x) => x[0] === 'hold' && x[1] === 'repos:acme/widgets/pr-45'));
    pr.p.dispose(); await tick();
    assert.ok(!fs.existsSync(prFile));
    pr.inst.dispose();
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

  // ---- the two copies (note 250): current-pr.md and current-commit.md, the page in front, with when it was brought there
  {
    const PR_COPY = path.join(path.dirname(path.dirname(PAGES)), 'current-pr.md');
    const COMMIT_COPY = path.join(path.dirname(path.dirname(PAGES)), 'current-commit.md');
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

  // ---- Permissions (note 710, "In the repo's tab"): a copy's switches, read and changed through the switches' host
  // side (src/switches.js, faked here) with no GitHub account. acme/tools has two copies here; the second's folder has
  // a quote, an ampersand, angle brackets and spaces in its name, which messages carry as it is (Review Focus 3)
  {
    fs.rmSync(BRANCHES, { force: true });   // nothing kept for acme/tools: the tab offers ON_MAIN
    reset(); calls.length = 0; ghCalls.length = 0;
    const TOOLS = copyAt(path.join(root, 'git', 'tools'), 'main');
    const TOOLS2 = copyAt(path.join(root, 'git', 'to"ol & <2>'), 'fix-x');
    local.remember('acme/tools', { path: TOOLS, login: 'lee' });
    local.remember('acme/tools', { path: TOOLS2, login: 'lee' });
    const NO_ACCOUNT = { kind: 'other', message: "Open this repo's panel again from Repos or the PRs panel." };
    // the switches' host side, faked: every call kept in `asked`, each answer from `answer`; holdNext() holds the next
    // answer until release(), and those after it come at once
    const VIEW = { title: 'Acme AI Gateway', all: true, workspace: '~/git', rows: [{ id: 'push', label: 'git push', value: true, from: 'workspace', place: '~/git' }] };
    const PUSH_OFF = { ...VIEW, all: false, rows: [{ id: 'push', label: 'git push', value: false, from: 'copy' }] };
    const viewOf = (q, view = VIEW) => ({ type: 'view', path: q, label: q, home: false, kind: 'copy', view });
    const notRunning = (q) => ({ type: 'notRunning', path: q, label: q, home: false, kind: 'copy' });
    const asked = [];
    let answer = (q) => viewOf(q);
    let release = null;
    const holdNext = () => {
      release = null;
      answer = (q) => { answer = (r) => viewOf(r); return new Promise((done) => { release = () => done(viewOf(q)); }); };
    };
    const switches = {
      read: async (q) => { asked.push(['read', q]); return answer(q); },
      set: async (q, row, value) => { asked.push(['set', q, row, value]); return answer(q); },
      back: async (q, row) => { asked.push(['back', q, row]); return answer(q); },
      openCentral: async () => { asked.push(['central']); },
      labelOf: (q) => q,
      readCopySearch: async (q) => { asked.push(['getCopy', q]); return searchAnswer(q); },
      setCopySearch: async (q, value) => { asked.push(['setCopy', q, value]); return searchAnswer(q, { value: value === null ? true : value, from: value === null ? 'workspace' : 'copy' }); },
      backCopySearch: async (q) => { asked.push(['setCopy', q, null]); return searchAnswer(q, { from: 'workspace' }); },
      buildCopy: async (q) => { asked.push(['build', q]); return true; },
    };
    const SEARCH_VIEW = (q) => ({ path: q, kind: 'copy', value: true, from: 'workspace', place: '~/git', back: null, machine: true, index: { text: 'Index: 12 files' }, ignore: { exists: false, patterns: [] } });
    let searchAnswer = (q, over = {}) => ({ ...SEARCH_VIEW(q), ...over });
    const state = makeMemento();
    const panels = createRepoPanels({ vscode: vs, extensionUri, workspaceState: state, local, clientFor, branches, pages, switches, restoreWaitMs: 50 });
    assert.strictEqual(await panels.open({ repo: 'acme/tools', account: 'lee' }), 'shown');
    const p = rec.panels.at(-1);
    await until('the list', () => posts(p).length && body(p).kind === 'list');
    // PRs offers Permissions: a copy here, and the Agents part's switch on
    assert.deepStrictEqual(lastView(p).links, { shown: 'prs', branch: 'main', choices: ON_MAIN, permissions: true, search: true });
    assert.deepStrictEqual(lastView(p).header, { repo: 'acme/tools', place: `${TOOLS} · main`, copies: [TOOLS, TOOLS2], copy: TOOLS });
    assert.deepStrictEqual(asked, []);

    // Permissions: the first copy's switches, with nothing asked of GitHub or the PRs part. The chat is told of no
    // page, so a PR's page left for it is named no more
    await send(p, { type: 'pull', number: 45 });
    assert.strictEqual(panels.activePageFile().label, 'PR');
    calls.length = 0; ghCalls.length = 0;
    await send(p, { type: 'permissions' });
    assert.deepStrictEqual(asked.at(-1), ['read', TOOLS]);
    assert.deepStrictEqual(lastView(p).links, { shown: 'permissions', permissions: true, search: true });
    assert.deepStrictEqual(lastView(p).want, { kind: 'permissions' });
    assert.deepStrictEqual(body(p), { kind: 'permissions', of: 'copy', path: TOOLS, label: TOOLS, home: false, view: VIEW });
    assert.deepStrictEqual([calls, ghCalls], [[], []], 'nothing asked of GitHub or the PRs part');
    assert.strictEqual(panels.activePageFile(), null, 'the chat is told of no page');

    // the chooser on Permissions: at once reading… under the copy picked, then that copy's switches
    let drawn = posts(p).length;
    await send(p, { type: 'copy', path: TOOLS2 });
    assert.deepStrictEqual(asked.at(-1), ['read', TOOLS2]);
    assert.strictEqual(lastView(p).header.copy, TOOLS2);
    assert.deepStrictEqual(posts(p).slice(drawn).map(({ view: v }) => [v.header.place, v.body.kind, v.body.path]),
      [[`${TOOLS2} · fix-x`, 'reading', undefined], [`${TOOLS2} · fix-x`, 'permissions', TOOLS2]]);

    // a switch changed, and a copy's own value dropped, for the copy shown: each answer drawn. back's null (a listed
    // workspace's, with nothing to go back to) draws nothing. The line linking the central tab opens it
    answer = (q) => viewOf(q, PUSH_OFF);
    await send(p, { type: 'set', row: 'push', value: false, path: TOOLS2 });
    assert.deepStrictEqual(asked.at(-1), ['set', TOOLS2, 'push', false]);
    assert.deepStrictEqual([body(p).path, body(p).view], [TOOLS2, PUSH_OFF]);
    answer = (q) => viewOf(q);
    await send(p, { type: 'back', row: 'push', path: TOOLS2 });
    assert.deepStrictEqual(asked.at(-1), ['back', TOOLS2, 'push']);
    assert.deepStrictEqual([body(p).path, body(p).view], [TOOLS2, VIEW]);
    answer = () => null;
    drawn = posts(p).length;
    await send(p, { type: 'back', row: 'push', path: TOOLS2 });
    assert.deepStrictEqual([asked.at(-1), posts(p).length], [['back', TOOLS2, 'push'], drawn]);
    answer = (q) => viewOf(q);
    await send(p, { type: 'central' });
    assert.deepStrictEqual(asked.at(-1), ['central']);

    // only a switch of one of the repo's copies, named by its path as it is, turned on or off
    let before = asked.length;
    for (const m of [{ type: 'set', row: 'push', value: 'no', path: TOOLS2 }, { type: 'set', row: 'push', value: false, path: '/elsewhere' },
      { type: 'set', row: 'push', value: false }, { type: 'set', row: 5, value: false, path: TOOLS2 },
      { type: 'set', row: 'push', value: false, path: TOOLS2.replace(/&/g, '&amp;') }, { type: 'back', path: TOOLS2 }]) await send(p, m);
    assert.strictEqual(asked.length, before);

    // the Agents part not answering a reading or a change: the page says so (no view); refresh reads again
    answer = notRunning;
    await send(p, { type: 'refresh' });
    assert.deepStrictEqual(body(p), { kind: 'permissions', of: 'copy', path: TOOLS2, label: TOOLS2, home: false, view: null });
    answer = (q) => viewOf(q);
    await send(p, { type: 'refresh' });
    assert.deepStrictEqual([asked.at(-1), body(p).view], [['read', TOOLS2], VIEW]);
    answer = notRunning;
    await send(p, { type: 'set', row: 'push', value: false, path: TOOLS2 });
    assert.strictEqual(body(p).view, null);
    answer = (q) => viewOf(q);
    await send(p, { type: 'refresh' });
    assert.deepStrictEqual(body(p).view, VIEW);

    // Review Focus 1: a change, then another copy picked before the Agents part answers: the change is the first
    // copy's, and its answer is never drawn under the other copy's header. The same for a reading
    for (const late of [{ type: 'set', row: 'push', value: false, path: TOOLS }, { type: 'refresh' }]) {
      await send(p, { type: 'copy', path: TOOLS });
      holdNext();
      const held = send(p, late);
      await until('the held answer', () => release);
      assert.deepStrictEqual(asked.at(-1).slice(0, 2), [late.type === 'set' ? 'set' : 'read', TOOLS]);
      drawn = posts(p).length;
      await send(p, { type: 'copy', path: TOOLS2 });
      release(); await held; await tick();
      assert.deepStrictEqual(posts(p).slice(drawn).map(({ view: v }) => [v.header.copy, v.body.kind, v.body.path]),
        [[TOOLS2, 'reading', undefined], [TOOLS2, 'permissions', TOOLS2]], JSON.stringify(late));
    }

    // a merge over by the time the tab shows a copy's switches, or its Search: neither is read again for it, which would
    // cut short a switch being changed
    actionKind = 'merge';
    for (const type of ['search', 'permissions']) {
      await send(p, { type: 'pull', number: 45 });
      let finish;
      answers.pullAct = () => new Promise((r) => { finish = r; });
      const merging = send(p, { type: 'act', which: 'action' });
      await until('the merge', () => !!finish);
      await send(p, { type });
      before = asked.length; drawn = posts(p).length;
      finish(true); await merging;
      assert.deepStrictEqual([body(p).kind, asked.length, posts(p).length], [type, before, drawn]);
    }

    // a switch clicked on a page not yet drawn again since the tab moved on, to another copy or another view: the
    // change is the copy's whose page it was, and what the tab moved to is still drawn once read
    holdNext();
    const picking = send(p, { type: 'copy', path: TOOLS });
    await until('the pick\'s reading', () => release);
    await send(p, { type: 'set', row: 'push', value: false, path: TOOLS2 });
    assert.deepStrictEqual(asked.slice(-2), [['read', TOOLS], ['set', TOOLS2, 'push', false]]);
    release(); await picking; await tick();
    assert.deepStrictEqual([lastView(p).header.copy, body(p).kind, body(p).path], [TOOLS, 'permissions', TOOLS]);
    let listed = null;
    gh.listCommits = () => new Promise((done) => { listed = () => done(COMMITS); });
    const leaving = send(p, { type: 'commits' });
    await until('the commits asked', () => listed);
    await send(p, { type: 'set', row: 'push', value: false, path: TOOLS });
    assert.deepStrictEqual(asked.at(-1), ['set', TOOLS, 'push', false]);
    listed(); await leaving; await tick();
    assert.deepStrictEqual([lastView(p).want.kind, body(p).kind], ['commits', 'commits']);
    resetGh();

    // Review Focus 2: the copy shown deleted: the chooser starts again on the first copy, whose switches are read; the
    // last deleted: the tab shows PRs, and offers Permissions no more. With nothing changed, nothing is drawn again
    await send(p, { type: 'copy', path: TOOLS2 });
    await send(p, { type: 'permissions' });
    assert.deepStrictEqual([lastView(p).header.copy, body(p).path], [TOOLS2, TOOLS2]);
    drawn = posts(p).length;
    panels.recheck();
    assert.strictEqual(posts(p).length, drawn, 'nothing changed: not drawn again');
    // deleted while a change for it is out: the answer, come before the tree tells of the deletion, is not drawn under
    // the copy chosen by then
    holdNext();
    const changing = send(p, { type: 'set', row: 'push', value: false, path: TOOLS2 });
    await until('the change asked', () => release);
    fs.rmSync(TOOLS2, { recursive: true });
    release(); await changing; await tick();
    assert.strictEqual(posts(p).length, drawn, 'its copy no longer chosen: not drawn');
    panels.recheck();
    assert.deepStrictEqual([lastView(p).header.copy, lastView(p).header.copies, asked.at(-1)], [TOOLS, [TOOLS], ['read', TOOLS]]);
    await until('the first copy\'s switches', () => body(p).kind === 'permissions' && body(p).path === TOOLS);
    // deleted while a reading of its switches is out, a refresh's or a pick's: the answer, come before the tree tells
    // of the deletion, is not drawn under the copy chosen by then, whose switches are read and drawn instead
    for (const how of ['refresh', 'pick']) {
      copyAt(TOOLS2, 'fix-x');
      if (how === 'refresh') await send(p, { type: 'copy', path: TOOLS2 });
      holdNext();
      drawn = posts(p).length;
      const held = send(p, how === 'refresh' ? { type: 'refresh' } : { type: 'copy', path: TOOLS2 });
      await until('the reading asked', () => release);
      assert.deepStrictEqual(asked.at(-1), ['read', TOOLS2]);
      fs.rmSync(TOOLS2, { recursive: true });
      release(); await held; await tick();
      assert.deepStrictEqual(posts(p).slice(drawn).map(({ view: v }) => [v.header.copy, v.body.kind, v.body.path]),
        [...(how === 'pick' ? [[TOOLS2, 'reading', undefined]] : []), [TOOLS, 'reading', undefined], [TOOLS, 'permissions', TOOLS]], how);
      assert.deepStrictEqual(asked.at(-1), ['read', TOOLS], how);
    }
    // the last copy deleted while its switches are read: PRs, with no Permissions link
    holdNext();
    const lastRead = send(p, { type: 'refresh' });
    await until('the reading asked', () => release);
    fs.rmSync(TOOLS, { recursive: true });
    release(); await lastRead; await tick();
    assert.deepStrictEqual([lastView(p).want.kind, body(p).kind, 'permissions' in lastView(p).links], ['list', 'list', false]);
    copyAt(TOOLS, 'main');
    await send(p, { type: 'permissions' });
    assert.deepStrictEqual([lastView(p).header.copy, body(p).path], [TOOLS, TOOLS]);
    fs.rmSync(TOOLS, { recursive: true });
    panels.recheck();
    assert.strictEqual(lastView(p).want.kind, 'list');
    assert.ok(!('permissions' in lastView(p).links), JSON.stringify(lastView(p).links));
    await until('the list', () => body(p).kind === 'list');
    assert.deepStrictEqual(lastView(p).header, { repo: 'acme/tools', place: 'only on GitHub', copies: [], copy: null });
    // checked out again: the chooser on the first, and the link back, the tab still on PRs
    copyAt(TOOLS, 'main'); copyAt(TOOLS2, 'fix-x');
    panels.recheck();
    assert.deepStrictEqual([lastView(p).want.kind, lastView(p).header.copy, lastView(p).links.permissions], ['list', TOOLS, true]);
    // a copy not chosen deleted while the tab shows PRs: drawn again under the header as it now is, nothing read
    drawn = posts(p).length;
    const counted = [asked.length, calls.length];
    fs.rmSync(TOOLS2, { recursive: true });
    panels.recheck();
    assert.deepStrictEqual([posts(p).length, lastView(p).header.copies, lastView(p).links.permissions, body(p).kind], [drawn + 1, [TOOLS], true, 'list']);
    assert.deepStrictEqual([asked.length, calls.length], counted);
    copyAt(TOOLS2, 'fix-x');
    panels.recheck();
    assert.deepStrictEqual(lastView(p).header.copies, [TOOLS, TOOLS2]);

    // ---- Search: the fourth link, a copy's switch, index line and .codebaseignore
    {
      await send(p, { type: 'search' });
      assert.deepStrictEqual(asked.at(-1), ['getCopy', TOOLS]);
      assert.deepStrictEqual(lastView(p).links, { shown: 'search', permissions: true, search: true });
      assert.deepStrictEqual(lastView(p).want, { kind: 'search' });
      assert.deepStrictEqual(body(p), { kind: 'search', path: TOOLS, label: TOOLS, view: SEARCH_VIEW(TOOLS) });
      await send(p, { type: 'searchSet', path: TOOLS, value: false });
      assert.deepStrictEqual(asked.slice(-2), [['setCopy', TOOLS, false], ['getCopy', TOOLS]], 'set, then read again');
      assert.strictEqual(body(p).kind, 'search');
      await send(p, { type: 'searchBack', path: TOOLS });
      assert.deepStrictEqual(asked.slice(-2), [['setCopy', TOOLS, null], ['getCopy', TOOLS]]);
      await send(p, { type: 'build', path: TOOLS });
      assert.deepStrictEqual(asked.slice(-2), [['build', TOOLS], ['getCopy', TOOLS]]);
      // a path that is none of the repo's copies: nothing asked
      const n = asked.length;
      for (const m of [{ type: 'searchSet', path: '/nowhere', value: true }, { type: 'searchSet', path: TOOLS, value: 'yes' }, { type: 'searchBack', path: '/nowhere' }, { type: 'build', path: '/nowhere' }, { type: 'ignore', path: '/nowhere' }]) await send(p, m);
      assert.strictEqual(asked.length, n);
      // .codebaseignore: made empty, never over one there, and opened
      const IGN = path.join(TOOLS, '.codebaseignore');
      rec.executed.length = 0;
      await send(p, { type: 'ignore', path: TOOLS });
      assert.strictEqual(fs.readFileSync(IGN, 'utf8'), '');
      const opened = rec.executed.filter((x) => x.id === 'vscode.open');
      assert.deepStrictEqual(opened.map((x) => x.args[0].fsPath), [IGN]);
      fs.writeFileSync(IGN, 'dist\n');
      await send(p, { type: 'ignore', path: TOOLS });
      assert.strictEqual(fs.readFileSync(IGN, 'utf8'), 'dist\n', 'one there is opened, not written over');
      assert.strictEqual(rec.executed.filter((x) => x.id === 'vscode.open').length, 2);
      fs.rmSync(IGN);
      // the Agents part did not answer: the not-running body
      searchAnswer = () => null;
      await send(p, { type: 'refresh' });
      assert.deepStrictEqual(body(p), { kind: 'search', path: TOOLS, label: TOOLS, view: null });
      searchAnswer = (q, over = {}) => ({ ...SEARCH_VIEW(q), ...over });
      // a pick of another copy reads that copy's Search
      await send(p, { type: 'copy', path: TOOLS2 });
      assert.deepStrictEqual([asked.at(-1), body(p).path], [['getCopy', TOOLS2], TOOLS2]);
      await send(p, { type: 'copy', path: TOOLS });
      // the Agents part switched off: Search gives way, as Permissions does, and its messages do nothing
      const aw0 = vs.workspace.getConfiguration('agenticWorks');
      try {
        await aw0.update('agents.enabled', false);
        assert.strictEqual(lastView(p).want.kind, 'list');
        assert.ok(!('search' in lastView(p).links), JSON.stringify(lastView(p).links));
        const m0 = asked.length;
        for (const m of [{ type: 'search' }, { type: 'searchSet', path: TOOLS, value: true }, { type: 'searchBack', path: TOOLS }, { type: 'build', path: TOOLS }, { type: 'ignore', path: TOOLS }]) await send(p, m);
        assert.strictEqual(asked.length, m0, 'nothing asked');
        assert.strictEqual(fs.existsSync(path.join(TOOLS, '.codebaseignore')), false);
      } finally { await aw0.update('agents.enabled', true); }
      await send(p, { type: 'permissions' });
    }

    // the Agents part switched off while the tab shows Permissions: at once PRs, with no Permissions link; a click from
    // the page drawn before (Review Focus 5) asks nothing and draws nothing. Switched on again: the link is back. A
    // PR's page, with no row of links, is not drawn again for it
    await send(p, { type: 'permissions' });
    assert.strictEqual(body(p).kind, 'permissions');
    const aw = vs.workspace.getConfiguration('agenticWorks');
    try {
      await aw.update('agents.enabled', false);
      assert.strictEqual(lastView(p).want.kind, 'list');
      assert.ok(!('permissions' in lastView(p).links), JSON.stringify(lastView(p).links));
      await until('the list', () => body(p).kind === 'list');
      drawn = posts(p).length;
      const was = [asked.length, calls.length];
      for (const m of [{ type: 'permissions' }, { type: 'set', row: 'push', value: false, path: TOOLS }, { type: 'back', row: 'push', path: TOOLS }, { type: 'central' }]) await send(p, m);
      assert.deepStrictEqual([posts(p).length, asked.length, calls.length], [drawn, ...was], 'nothing asked, nothing drawn');
    } finally { await aw.update('agents.enabled', true); }
    assert.strictEqual(lastView(p).links.permissions, true, 'switched on again: offered again');
    await send(p, { type: 'pull', number: 45 });
    drawn = posts(p).length;
    try { await aw.update('agents.enabled', false); } finally { await aw.update('agents.enabled', true); }
    assert.strictEqual(posts(p).length, drawn, 'a page has no row of links to differ');

    // open on the tab already open: a copy row's shield (Permissions, with its copy) leaves a PR's page, that copy
    // chosen; a copy named with no view is chosen where the tab is, read again on Permissions, drawn again elsewhere; a
    // copy that is not one of the repo's is ignored
    assert.strictEqual(await panels.open({ repo: 'acme/tools', account: 'lee', copy: TOOLS2, view: 'permissions' }), 'shown');
    assert.deepStrictEqual([lastView(p).want.kind, lastView(p).header.copy, asked.at(-1)], ['permissions', TOOLS2, ['read', TOOLS2]]);
    await until('its switches', () => body(p).kind === 'permissions');
    assert.strictEqual(await panels.open({ repo: 'acme/tools', account: 'lee', copy: TOOLS }), 'shown');
    assert.deepStrictEqual([lastView(p).want.kind, lastView(p).header.copy, asked.at(-1)], ['permissions', TOOLS, ['read', TOOLS]]);
    await until('its switches', () => body(p).kind === 'permissions' && body(p).path === TOOLS);
    await send(p, { type: 'list' });
    calls.length = 0;
    before = asked.length;
    assert.strictEqual(await panels.open({ repo: 'acme/tools', account: 'lee', copy: TOOLS2 }), 'shown');
    assert.deepStrictEqual([lastView(p).want.kind, body(p).kind, lastView(p).header.copy], ['list', 'list', TOOLS2]);
    assert.strictEqual(await panels.open({ repo: 'acme/tools', account: 'lee', copy: path.join(root, 'git', 'elsewhere') }), 'shown');
    assert.strictEqual(lastView(p).header.copy, TOOLS2);
    await tick();
    assert.deepStrictEqual([calls, asked.length], [[], before], 'drawn again, nothing read');
    // what opens nothing: a view other than Permissions, no account but for Permissions, a PR with a view
    for (const bad of [{ repo: 'acme/tools', view: 'commits' }, { repo: 'acme/tools' }, { repo: 'acme/tools', account: 'lee', number: 45, view: 'permissions' }]) {
      assert.strictEqual(await panels.open(bad), undefined, JSON.stringify(bad));
    }
    // with no account only Permissions opens a tab. acme/new has no copy here, so offers none: PRs says to open the tab
    // again from Repos, and no account is kept for it
    assert.strictEqual(await panels.open({ repo: 'acme/new', view: 'permissions' }), 'shown');
    const q = rec.panels.at(-1);
    await send(q, { type: 'list' });
    assert.deepStrictEqual(body(q), { kind: 'error', error: NO_ACCOUNT });
    assert.deepStrictEqual(state.get('gannet.repoTabs.v1'), { 'acme/tools': 'lee' });
    q.dispose();
    // another account on Permissions: taken and kept, with nothing read for it there; the next PRs reading settles the
    // branch with it
    await panels.open({ repo: 'acme/tools', account: 'mina', view: 'permissions' });
    await until('the switches', () => body(p).kind === 'permissions');
    await tick();
    assert.deepStrictEqual([state.get('gannet.repoTabs.v1'), calls], [{ 'acme/tools': 'mina' }, []]);
    await send(p, { type: 'list' });
    assert.deepStrictEqual(calls.slice(0, 2), [['repoBases', { repo: 'acme/tools', account: 'mina' }], ['repoPulls', { repo: 'acme/tools', account: 'mina', base: 'main' }]]);
    panels.dispose(); p.dispose();

    // a copy by its path alone (gannet.openPermissions; note 710, "Opened by a path"): its repo's tab on Permissions,
    // that copy chosen, and nothing asked of the PRs part. The account is the one kept for the repo's tab, else the one
    // the copy was checked out with, else none
    for (const [kept, login, account] of [[{ 'acme/tools': 'mina' }, 'lee', 'mina'], [{}, 'lee', 'lee'], [{}, undefined, null], [{}, '-lee', null]]) {
      const workspaceState = makeMemento({ 'gannet.repoTabs.v1': kept });
      const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState, local, clientFor, branches, switches });
      calls.length = 0;
      assert.strictEqual(await inst.openCopy({ path: TOOLS2, repo: 'acme/tools', ...(login === undefined ? {} : { login }) }), 'shown');
      const t = rec.panels.at(-1);
      await until('the switches', () => posts(t).length && body(t).kind === 'permissions');
      assert.deepStrictEqual([lastView(t).header.copy, asked.at(-1), calls], [TOOLS2, ['read', TOOLS2], []]);
      await send(t, { type: 'list' });
      if (account) assert.deepStrictEqual(calls[0], ['repoBases', { repo: 'acme/tools', account }]);
      else assert.deepStrictEqual([body(t), calls], [{ kind: 'error', error: NO_ACCOUNT }, []]);
      assert.strictEqual((workspaceState.get('gannet.repoTabs.v1') || {})['acme/tools'], account || undefined, JSON.stringify(kept));
      inst.dispose(); t.dispose();
    }

    // after a reload (Review Focus 4): back on Permissions, for the copy it showed. The Agents part starting a moment
    // after Repos: reading…, then the switches, never the page that says it did not answer
    const restored = async (saved, o = {}) => {
      const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento({ 'gannet.repoTabs.v1': { 'acme/tools': 'lee' } }),
        local, clientFor, branches, switches: o.switches === undefined ? switches : o.switches, restoreWaitMs: 50 });
      const panel = vs._makePanel('gannet.repo', 'tools');
      await rec.serializers['gannet.repo'].deserializeWebviewPanel(panel, saved);
      return { inst, panel };
    };
    {
      let tried = 0;
      answer = (r) => (++tried <= 2 ? notRunning(r) : viewOf(r));
      const { inst, panel } = await restored({ repo: 'acme/tools', view: 'permissions', copy: TOOLS2 });
      await until('the switches', () => posts(panel).length && body(panel).kind === 'permissions');
      assert.deepStrictEqual(posts(panel).map((m) => m.view.body), [{ kind: 'reading' }, { kind: 'permissions', of: 'copy', path: TOOLS2, label: TOOLS2, home: false, view: VIEW }]);
      assert.deepStrictEqual([lastView(panel).header.copy, tried], [TOOLS2, 3]);
      inst.dispose(); panel.dispose();
      answer = (r) => viewOf(r);
    }
    // the copy deleted during the wait, while the Agents part does not answer yet: it is asked for no more, and the
    // first copy is read within the wait left (answered at the second try), its switches drawn under it
    {
      let first = 0;
      answer = (r) => (r === TOOLS2 || ++first === 1 ? notRunning(r) : viewOf(r));
      const { inst, panel } = await restored({ repo: 'acme/tools', view: 'permissions', copy: TOOLS2 });
      assert.deepStrictEqual(asked.at(-1), ['read', TOOLS2]);
      fs.rmSync(TOOLS2, { recursive: true });
      const gone = asked.length;
      await until('the switches', () => posts(panel).length && body(panel).kind === 'permissions');
      assert.deepStrictEqual(posts(panel).map(({ view: v }) => [v.header.copy, v.body.kind, v.body.path, v.body.view]),
        [[TOOLS2, 'reading', undefined, undefined], [TOOLS, 'reading', undefined, undefined], [TOOLS, 'permissions', TOOLS, VIEW]]);
      assert.deepStrictEqual(asked.slice(gone), [['read', TOOLS], ['read', TOOLS]]);
      inst.dispose(); panel.dispose();
      copyAt(TOOLS2, 'fix-x');
      answer = (r) => viewOf(r);
    }
    // a copy no longer the repo's: the chooser on the first
    {
      const { inst, panel } = await restored({ repo: 'acme/tools', view: 'permissions', copy: path.join(root, 'git', 'elsewhere') });
      await until('the switches', () => posts(panel).length && body(panel).kind === 'permissions');
      assert.deepStrictEqual([lastView(panel).header.copy, body(panel).path], [TOOLS, TOOLS]);
      inst.dispose(); panel.dispose();
    }
    // Permissions not offered (here no switches, as with the Agents part's switch off): PRs
    {
      const { inst, panel } = await restored({ repo: 'acme/tools', view: 'permissions', copy: TOOLS2 }, { switches: null });
      await until('the list', () => posts(panel).length && body(panel).kind === 'list');
      assert.deepStrictEqual([lastView(panel).want, lastView(panel).links.permissions], [{ kind: 'list' }, undefined]);
      inst.dispose(); panel.dispose();
    }
    // a tab saved on Search comes back on Search with its copy; open() takes it too
    {
      const { inst, panel } = await restored({ repo: 'acme/tools', view: 'search', copy: TOOLS2 });
      await until('the search', () => posts(panel).length && body(panel).kind === 'search');
      assert.deepStrictEqual([lastView(panel).want, lastView(panel).header.copy, body(panel).path, lastView(panel).links.shown], [{ kind: 'search' }, TOOLS2, TOOLS2, 'search']);
      // open() takes view 'search' with a copy, on the tab already open
      assert.strictEqual(await inst.open({ repo: 'acme/tools', account: 'lee', copy: TOOLS, view: 'search' }), 'shown');
      await until('the first copy', () => body(panel).kind === 'search' && body(panel).path === TOOLS);
      assert.deepStrictEqual(lastView(panel).want, { kind: 'search' });
      inst.dispose(); panel.dispose();
      const off = await restored({ repo: 'acme/tools', view: 'search', copy: TOOLS2 }, { switches: null });
      await until('the list', () => posts(off.panel).length && body(off.panel).kind === 'list');
      off.inst.dispose(); off.panel.dispose();
    }
    // what closes the tab: a copy that is no path, a copy with another view or none, a view that is none of the tab's,
    // a PR together with a view
    for (const saved of [{ repo: 'acme/tools', view: 'permissions', copy: 5 }, { repo: 'acme/tools', copy: TOOLS }, { repo: 'acme/tools', view: 'commits', copy: TOOLS },
      { repo: 'acme/tools', view: 'settings' }, { repo: 'acme/tools', number: 45, view: 'permissions' }]) {
      before = asked.length;
      const { inst, panel } = await restored(saved);
      await tick();
      assert.ok(panel.disposed, JSON.stringify(saved));
      assert.deepStrictEqual([posts(panel), asked.length], [[], before], JSON.stringify(saved));
      inst.dispose();
    }

    // read again by the minute while in view, as a list is. A new tab opened on Permissions asks nothing else
    {
      const realNow = Date.now;
      let later = 0;
      Date.now = () => realNow() + later;
      try {
        calls.length = 0; ghCalls.length = 0;
        const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches, switches, pollMs: 10 });
        assert.strictEqual(await inst.open({ repo: 'acme/tools', account: 'lee', view: 'permissions' }), 'shown');
        const t = rec.panels.at(-1);
        await until('the switches', () => posts(t).length && body(t).kind === 'permissions');
        assert.deepStrictEqual([body(t).path, calls, ghCalls], [TOOLS, [], []]);
        before = asked.length;
        await new Promise((r) => setTimeout(r, 40));
        assert.strictEqual(asked.length, before, 'fresh: not read');
        later += 61000;
        await until('read by the minute', () => asked.length > before);
        assert.deepStrictEqual(asked.at(-1), ['read', TOOLS]);
        inst.dispose(); t.dispose();
      } finally { Date.now = realNow; }
    }
  }

  // the PR list as last read, kept on disk for each account, repo and branch (note 520, "The PR list", 2026-12-15): a
  // tab with nothing it may show draws the list kept, with when it was read, and reads the list again, which replaces
  // it. Kept per account, the PRs' titles with their secrets hidden (note 721)
  {
    reset();
    prsPart(true);
    fs.rmSync(BRANCHES, { force: true });
    vs.window.tabGroups.all = [{ viewColumn: 1, isActive: true, tabs: [] }];
    const { createPullLists } = require('../src/pullLists.js');
    const listsDir = path.join(root, 'lists');
    const lists = createPullLists({ dir: listsDir });
    const make = (state = makeMemento()) => createRepoPanels({ vscode: vs, extensionUri, workspaceState: state, local, clientFor, branches, lists, restoreWaitMs: 0 });
    // an answer held until released, with every one asked meanwhile
    const holding = () => {
      const waiting = [];
      return { ask: () => new Promise((r) => { waiting.push(r); }), asked: () => waiting.length, release: (a) => waiting.splice(0).forEach((r) => r(a)) };
    };
    const shown = (t) => posts(t).map((x) => ({ links: x.view.links, body: x.view.body }));
    const TOKEN = 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8';
    const [P48, P45] = PULLS.pulls;
    const DAY_BEFORE = '2026-12-14T09:12:00.000Z';

    // nothing kept: reading…, then the list, which is kept, its titles' secrets hidden
    answers.repoPulls = async () => ({ ...PULLS, pulls: [{ ...P48, title: `Rotate ${TOKEN}` }, P45] });
    const inst = make();
    await inst.open({ repo: 'acme/widgets', account: 'lee' });
    const t1 = rec.panels.at(-1);
    await until('the list', () => posts(t1).length >= 2);
    assert.deepStrictEqual(posts(t1).map((x) => x.view.body.kind), ['reading', 'list']);
    assert.ok(!('kept' in body(t1)), 'a list just read is drawn as it is');
    assert.ok(body(t1).pulls[0].title.includes(TOKEN), 'the tab shows the title as GitHub gives it');
    const kept = lists.get('lee', 'acme/widgets', 'main');
    assert.deepStrictEqual(kept.pulls, [{ ...P48, title: 'Rotate [secret hidden: GitHub token]' }, P45]);
    assert.deepStrictEqual([kept.total, kept.choices], [2, ON_MAIN]);
    assert.ok(Math.abs(Date.parse(kept.at) - Date.now()) < 10000, kept.at);
    assert.ok(fs.readdirSync(listsDir).every((f) => !fs.readFileSync(path.join(listsDir, f), 'utf8').includes(TOKEN)), 'no secret on disk');

    // closed and opened again: the list kept, at once, under its branch and with the chooser's branches as they were,
    // while it is read again; the new list replaces it, without the PR merged meanwhile, and is kept
    t1.dispose();
    const pulls = holding();
    answers.repoPulls = pulls.ask;
    calls.length = 0;
    await inst.open({ repo: 'acme/widgets', account: 'lee' });
    const t2 = rec.panels.at(-1);
    assert.deepStrictEqual(shown(t2), [{ links: { shown: 'prs', branch: 'main', choices: ON_MAIN },
      body: { kind: 'list', pulls: kept.pulls, total: 2, login: 'lee', branch: 'main', kept: { at: kept.at } } }]);
    await until('the reading', () => pulls.asked() === 1);
    pulls.release({ ok: true, total: 1, pulls: [P45] });
    await until('the new list', () => posts(t2).length === 2);
    assert.deepStrictEqual(shown(t2)[1], { links: { shown: 'prs', branch: 'main', choices: ON_MAIN },
      body: { kind: 'list', pulls: [P45], total: 1, login: 'lee', branch: 'main' } });
    assert.deepStrictEqual(calls.splice(0), [['repoBases', { repo: 'acme/widgets', account: 'lee' }], ['repoPulls', { repo: 'acme/widgets', account: 'lee', base: 'main' }]]);
    const keptAgain = lists.get('lee', 'acme/widgets', 'main');
    assert.deepStrictEqual(keptAgain.pulls, [P45]);

    // after a reload, the same
    t2.dispose();
    inst.dispose();
    const back = make(makeMemento({ 'gannet.repoTabs.v1': { 'acme/widgets': 'lee' } }));
    const t3 = vs._makePanel('gannet.repo', 'acme/widgets');
    await rec.serializers['gannet.repo'].deserializeWebviewPanel(t3, { repo: 'acme/widgets' });
    assert.deepStrictEqual(shown(t3), [{ links: { shown: 'prs', branch: 'main', choices: ON_MAIN },
      body: { kind: 'list', pulls: [P45], total: 1, login: 'lee', branch: 'main', kept: { at: keptAgain.at } } }]);
    await until('the reading', () => pulls.asked() === 1);
    const withToken = [{ ...P48, title: `Rotate ${TOKEN}` }, P45];
    pulls.release({ ...PULLS, pulls: withToken });
    await until('the new list', () => posts(t3).length === 2);
    assert.deepStrictEqual(body(t3), { kind: 'list', pulls: withToken, total: 2, login: 'lee', branch: 'main' });

    // ← PRs from a PR's page once the list is over a minute old: the list as the tab read it, its titles as GitHub gave
    // them, with when, then the new one
    await send(t3, { type: 'pull', number: 45 });
    assert.strictEqual(body(t3).kind, 'pull');
    const realNow = Date.now;
    Date.now = () => realNow() + 61000;
    try {
      calls.length = 0;
      const going = send(t3, { type: 'list' });
      await until('the reading', () => pulls.asked() === 1);
      const b = body(t3);
      assert.deepStrictEqual([lastView(t3).links.branch, b.kind, b.pulls, b.total], ['main', 'list', withToken, 2]);
      assert.ok(Math.abs(Date.parse(b.kept.at) - realNow()) < 10000, b.kept.at);
      pulls.release({ ok: true, total: 1, pulls: [P48] });
      await going;
      assert.deepStrictEqual(body(t3), { kind: 'list', pulls: [P48], total: 1, login: 'lee', branch: 'main' });
      assert.deepStrictEqual(calls.splice(0), [['repoPulls', { repo: 'acme/widgets', account: 'lee', base: 'main' }]]);
    } finally { Date.now = realNow; }

    // ← PRs after a merge, the list under a minute old: that list, with when, then the new one
    let later = 61000;   // the time the list before was read
    Date.now = () => realNow() + later;
    actionKind = 'merge';
    await send(t3, { type: 'pull', number: 48 });
    await send(t3, { type: 'act', which: 'action' });
    const afterMerge = send(t3, { type: 'list' });
    await until('the reading', () => pulls.asked() === 1);
    assert.deepStrictEqual(shown(t3).at(-1), { links: { shown: 'prs', branch: 'main', choices: ON_MAIN },
      body: { kind: 'list', pulls: [P48], total: 1, login: 'lee', branch: 'main', kept: { at: lists.get('lee', 'acme/widgets', 'main').at } } });
    pulls.release({ ok: true, total: 0, pulls: [] });
    await afterMerge;
    assert.deepStrictEqual(body(t3), { kind: 'list', pulls: [], total: 0, login: 'lee', branch: 'main' });
    later += 61000;   // from here on a list is drawn from memory again

    // a branch picked: the list kept for it, while it is read, under the chooser the tab has
    assert.strictEqual(lists.set('lee', 'acme/widgets', 'develop', { pulls: [P45], total: 1, at: DAY_BEFORE, choices: [{ name: 'develop', count: 5 }] }), true);
    const picking = send(t3, { type: 'branch', name: 'develop' });
    await until('the reading', () => pulls.asked() === 1);
    assert.deepStrictEqual(shown(t3).at(-1), { links: { shown: 'prs', branch: 'develop', choices: ON_MAIN },
      body: { kind: 'list', pulls: [P45], total: 1, login: 'lee', branch: 'develop', kept: { at: DAY_BEFORE } } });
    pulls.release({ ok: true, total: 0, pulls: [] });
    await picking;
    assert.deepStrictEqual(body(t3), { kind: 'list', pulls: [], total: 0, login: 'lee', branch: 'develop' });
    assert.deepStrictEqual(lists.get('lee', 'acme/widgets', 'develop').pulls, []);

    // only the list: from it, Commits and a PR's page say reading… while they are read, never the PR list
    let commitsRead;
    gh.listCommits = () => new Promise((r) => { commitsRead = r; });
    const toCommits = send(t3, { type: 'commits' });
    await until('the commits asked', () => typeof commitsRead === 'function');
    assert.deepStrictEqual(shown(t3).at(-1), { links: { shown: 'commits', branch: 'develop', choices: ON_MAIN }, body: { kind: 'reading' } });
    commitsRead(COMMITS);
    await toCommits;
    assert.strictEqual(body(t3).kind, 'commits');
    await send(t3, { type: 'list' });   // the list as last read, under a minute old: drawn from memory, nothing read
    assert.deepStrictEqual(body(t3), { kind: 'list', pulls: [], total: 0, login: 'lee', branch: 'develop' });
    let pageRead;
    answers.pullPage = (spec) => new Promise((r) => { pageRead = () => r(pageOf(spec)); });
    const toPage = send(t3, { type: 'pull', number: 45 });
    await until('the page asked', () => typeof pageRead === 'function');
    assert.deepStrictEqual(shown(t3).at(-1), { links: null, body: { kind: 'reading' } });
    pageRead();
    await toPage;
    assert.strictEqual(body(t3).kind, 'pull');
    resetGh();
    answers.pullPage = async (spec) => pageOf(spec);
    Date.now = realNow;
    t3.dispose();
    fs.rmSync(BRANCHES, { force: true });   // the pick, kept for the repo

    // a reading that fails: what went wrong, in place of the list kept, which stays as it was
    assert.strictEqual(lists.set('lee', 'acme/gears', 'main', { pulls: [P48], total: 1, at: DAY_BEFORE, choices: [{ name: 'main', count: 1 }] }), true);
    answers.repoPulls = async () => ({ ok: false, error: { kind: 'other', message: 'GitHub could not be reached (boom).' } });
    await back.open({ repo: 'acme/gears', account: 'lee' });
    const g = rec.panels.at(-1);
    await until('the error', () => posts(g).length === 2);
    assert.deepStrictEqual(shown(g).map((x) => [x.body.kind, x.body.kept]), [['list', { at: DAY_BEFORE }], ['error', undefined]]);
    assert.deepStrictEqual(lists.get('lee', 'acme/gears', 'main').pulls, [P48]);
    g.dispose();

    // another account's list is never drawn: a new tab reading with mina has none kept
    reset();
    await back.open({ repo: 'acme/gears', account: 'mina' });
    const gm = rec.panels.at(-1);
    await until('the list', () => posts(gm).length === 2);
    assert.deepStrictEqual(posts(gm).map((x) => x.view.body.kind), ['reading', 'list']);
    assert.deepStrictEqual(lists.get('mina', 'acme/gears', 'main').pulls, PULLS.pulls, 'kept for mina from now on');
    gm.dispose();

    // with no branch picked for the repo, a new tab starts on the branch whose list was kept last; settled on another,
    // it reads that one's
    assert.strictEqual(lists.set('lee', 'acme/gadgets', 'develop', { pulls: [P45], total: 1, at: DAY_BEFORE, choices: ON_MAIN }), true);
    calls.length = 0;
    await back.open({ repo: 'acme/gadgets', account: 'lee' });
    const gd = rec.panels.at(-1);
    await until('the list', () => posts(gd).length === 2);
    assert.deepStrictEqual(shown(gd).map((x) => [x.links.branch, x.body.branch, x.body.kept && x.body.kept.at]), [['develop', 'develop', DAY_BEFORE], ['main', 'main', undefined]]);
    assert.deepStrictEqual(calls.splice(0).at(-1), ['repoPulls', { repo: 'acme/gadgets', account: 'lee', base: 'main' }]);
    gd.dispose();
    // with a branch picked for the repo, that branch's list, though another's was kept since
    assert.strictEqual(branches.set('acme/gadgets', 'develop'), true);
    assert.strictEqual(lists.last('lee', 'acme/gadgets'), 'main');
    await back.open({ repo: 'acme/gadgets', account: 'lee' });
    const gp = rec.panels.at(-1);
    await until('the list', () => posts(gp).length === 2);
    assert.deepStrictEqual(shown(gp).map((x) => [x.links.branch, x.body.branch, x.body.kept && x.body.kept.at]), [['develop', 'develop', DAY_BEFORE], ['develop', 'develop', undefined]]);
    gp.dispose();
    fs.rmSync(BRANCHES, { force: true });

    // a settling that finds no branch: why, with no branch named over it
    assert.strictEqual(lists.set('lee', 'acme/sprockets', 'develop', { pulls: [P45], total: 1, at: DAY_BEFORE, choices: ON_MAIN }), true);
    answers.repoBases = async () => ({ ok: true, bases: [], total: 0 });
    gh.getRepo = async () => { throw new GitHubError('other', 0, 'Could not reach GitHub: down'); };
    await back.open({ repo: 'acme/sprockets', account: 'lee' });
    const gs = rec.panels.at(-1);
    await until('the error', () => posts(gs).length === 2);
    assert.deepStrictEqual(shown(gs).map((x) => [x.links.branch, x.body.kind]), [['develop', 'list'], [null, 'error']]);
    gs.dispose();
    reset();

    // a branch picked from the chooser kept, before the first reading has settled the tab's branch
    const CHOICES = [...ON_MAIN, { name: 'release/2026.1', count: 0 }];
    assert.strictEqual(lists.set('lee', 'acme/gizmos', 'main', { pulls: [P48], total: 1, at: DAY_BEFORE, choices: CHOICES }), true);
    const bases = holding();
    answers.repoBases = bases.ask;
    calls.length = 0;
    await back.open({ repo: 'acme/gizmos', account: 'lee' });
    const gz = rec.panels.at(-1);
    await until('the bases asked', () => bases.asked() === 1);
    assert.deepStrictEqual(lastView(gz).links, { shown: 'prs', branch: 'main', choices: CHOICES });
    const picked = send(gz, { type: 'branch', name: 'release/2026.1' });
    await until('the bases asked again', () => bases.asked() === 2);
    bases.release({ ok: true, bases: [{ name: 'main', count: 2 }], total: 2 });
    await picked;
    assert.deepStrictEqual([lastView(gz).links.branch, body(gz)], ['release/2026.1', { kind: 'list', pulls: PULLS.pulls, total: 2, login: 'lee', branch: 'release/2026.1' }]);
    assert.deepStrictEqual(calls.filter(([name]) => name === 'repoPulls'), [['repoPulls', { repo: 'acme/gizmos', account: 'lee', base: 'release/2026.1' }]]);
    gz.dispose();
    back.dispose();
    fs.rmSync(BRANCHES, { force: true });
    reset();
  }

  // links to the Jira part's site (note 411): its rules are told to a tab on ready and to every tab on a change; what the
  // page sends goes to the Jira part, or to the browser
  {
    reset();
    prsPart(true);
    const SITE = 'https://example.atlassian.net';
    let rules = { site: SITE, pages: true, projects: ['PLAT'] };
    const jayCalls = [];
    let ticketAnswer = true, pageAnswer = true;
    vs.commands.registerCommand('jay.linkRules', () => { jayCalls.push(['jay.linkRules']); return rules; });
    vs.commands.registerCommand('jay.openTicket', (key) => { jayCalls.push(['jay.openTicket', key]); return ticketAnswer; });
    vs.commands.registerCommand('jay.openPage', (url) => { jayCalls.push(['jay.openPage', url]); return pageAnswer; });
    const ran = (id) => jayCalls.filter(([c]) => c === id).map(([, a]) => a);
    const told = rulesTold;
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches, pollMs: 1e9 });
    await until('asked at creation', () => ran('jay.linkRules').length >= 1);
    await inst.open({ repo: 'acme/widgets', account: 'lee' }); const p = rec.panels.at(-1);
    await until('the list', () => body(p).kind === 'list');
    assert.ok(/<script nonce="[A-Za-z0-9]+">[^]*jiraLinks[^]*<\/script>/.test(p.webview.html), 'the links code is in the page, with the nonce');
    send(p, { type: 'ready' }); await tick();
    assert.deepStrictEqual(told(p).at(-1), rules, 'ready: the rules');
    // a change, found when the tab comes into view: told; no change: nobody
    rules = { site: SITE, pages: true, projects: ['OPS', 'PLAT'] };
    const n = told(p).length;
    p._setVisible(true); await until('told of the change', () => told(p).length > n);
    assert.deepStrictEqual(told(p).at(-1), rules);
    const m = told(p).length;
    p._setVisible(true); await tick(); await tick();
    assert.strictEqual(told(p).length, m, 'the same rules are not told again');
    // the clicks
    rec.opened.length = 0; jayCalls.length = 0;
    send(p, { type: 'openTicket', key: 'PLAT-1', url: SITE + '/browse/PLAT-1' }); await until('opened in Jira', () => ran('jay.openTicket').length === 1);
    assert.deepStrictEqual(ran('jay.openTicket'), ['PLAT-1']);
    send(p, { type: 'openPage', url: SITE + '/wiki/spaces/ENG/pages/42/Plan' }); await until('page', () => ran('jay.openPage').length === 1);
    send(p, { type: 'openTicket', key: 'PLAT-9' }); await until('key', () => ran('jay.openTicket').length === 2);
    assert.strictEqual(ran('jay.openTicket').at(-1), 'PLAT-9');
    send(p, { type: 'openTicket', key: 'SEC-9' }); await tick();
    assert.strictEqual(ran('jay.openTicket').length, 2, 'a key of an unlisted project opens nowhere');
    assert.deepStrictEqual(rec.opened, []);
    ticketAnswer = false;
    send(p, { type: 'openTicket', key: 'PLAT-2', url: SITE + '/browse/PLAT-2' }); await until('browser', () => rec.opened.length === 1);
    assert.deepStrictEqual(rec.opened, [SITE + '/browse/PLAT-2']);
    for (const url of ['http://example.atlassian.net/browse/PLAT-3', 'javascript:alert(1)', 42, null]) send(p, { type: 'openTicket', key: 'PLAT-3', url });
    send(p, { type: 'openPage', url: 'file:///etc/passwd' }); await tick();
    assert.strictEqual(rec.opened.length, 1, 'not https: ignored');
    // ruling 7 (note 411): the browser is given the address itself, a string, which VS Code opens as it is; a Uri's query
    // VS Code decodes and encodes again, and Safe Links' inner "?" comes out "%253F" (note 320)
    pageAnswer = false;
    const SAFE = 'https://nam02.safelinks.protection.outlook.com/?url=https%3A%2F%2Fexample.atlassian.net%2Fwiki%2Fpages%2Fviewpage.action%3FpageId%3D123&data=05%7C01%7C';
    send(p, { type: 'openPage', url: SAFE }); await until('the browser', () => rec.opened.length === 2);
    assert.deepStrictEqual([ran('jay.openPage').at(-1), rec.opened.at(-1)], [SITE + '/wiki/pages/viewpage.action?pageId=123', SAFE], 'the Jira part asked by the address inside; on its false, the browser given the Safe Links address, the same string');
    inst.dispose(); p.dispose();
    for (const id of ['jay.linkRules', 'jay.openTicket', 'jay.openPage']) rec.commands.delete(id);
  }

  // the Jira part's rules are asked again 2, 5, 15 and 45 s after the start (ruling 8, note 411: the parts start together,
  // and the Jira part has a site only once it has signed in, pages only once Confluence's check has passed), then every
  // ASK_EVERY_MS; each change is told to the tabs, and dispose clears every ask still to come. The timers are the test's,
  // run by hand: what a tab is told shows that each one asked
  {
    reset();
    prsPart(true);
    const { ASK_SOON_MS, ASK_EVERY_MS } = require('../src/jiraLinks.js');
    const SITE = 'https://example.atlassian.net';
    let rules = null;   // the Jira part still signing in
    vs.commands.registerCommand('jay.linkRules', () => rules);
    const timers = [], real = { setTimeout: global.setTimeout, setInterval: global.setInterval, clearTimeout: global.clearTimeout, clearInterval: global.clearInterval };
    const held = (make, ours) => (fn, ms, ...a) => { if (!ours(ms)) return make(fn, ms, ...a); const t = { fn, ms, unref() {} }; timers.push(t); return t; };
    global.setTimeout = held(real.setTimeout, (ms) => ASK_SOON_MS.includes(ms));
    global.setInterval = held(real.setInterval, (ms) => ms === ASK_EVERY_MS);
    let inst;
    try { inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches, pollMs: 1e9 }); }
    finally { Object.assign(global, real); }
    const soon = timers.filter((t) => ASK_SOON_MS.includes(t.ms)), every = timers.filter((t) => t.ms === ASK_EVERY_MS);
    assert.deepStrictEqual([soon.map((t) => t.ms), every.length], [[2000, 5000, 15000, 45000], 1], 'asked again 2, 5, 15 and 45 s after the start, and every ASK_EVERY_MS');
    await inst.open({ repo: 'acme/widgets', account: 'lee' }); const p = rec.panels.at(-1);
    await until('the list', () => body(p).kind === 'list');
    send(p, { type: 'ready' }); await tick();
    const NONE = { site: null, pages: false, projects: [] };
    const SIGNED_IN = { site: SITE, pages: false, projects: ['PLAT'] }, PAGES = { site: SITE, pages: true, projects: ['PLAT'] };
    assert.deepStrictEqual(rulesTold(p), [NONE], 'no site yet');
    const answers = [null, SIGNED_IN, PAGES, PAGES];   // what the Jira part says at 2, 5, 15 and 45 s
    const after = [[NONE], [NONE, SIGNED_IN], [NONE, SIGNED_IN, PAGES], [NONE, SIGNED_IN, PAGES]];
    for (const [i, t] of soon.entries()) {
      rules = answers[i];
      t.fn(); await tick(); await tick();
      assert.deepStrictEqual(rulesTold(p), after[i], t.ms + ' ms: asked, and a change told to the tab');
    }
    // five minutes on, a project the Jira part has learnt since
    const MORE = { site: SITE, pages: true, projects: ['OPS', 'PLAT'] };
    rules = MORE;
    every[0].fn(); await until('the five-minute ask told', () => rulesTold(p).length === 4);
    assert.deepStrictEqual(rulesTold(p).at(-1), MORE);
    const cleared = [];
    global.clearTimeout = (t) => { cleared.push(t); return real.clearTimeout(t); };
    global.clearInterval = (t) => { cleared.push(t); return real.clearInterval(t); };
    try { inst.dispose(); } finally { Object.assign(global, real); }
    assert.deepStrictEqual(timers.filter((t) => cleared.includes(t)).map((t) => t.ms), timers.map((t) => t.ms), 'dispose clears them all');
    p.dispose();
    rec.commands.delete('jay.linkRules');
  }

  // an answer that comes after the part has stopped is told to no tab (the window closing leaves its tabs to VS Code)
  {
    reset();
    prsPart(true);
    const pending = [];   // the Jira part's answers, held until the part has stopped
    vs.commands.registerCommand('jay.linkRules', () => new Promise((r) => pending.push(r)));
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches, pollMs: 1e9 });
    await inst.open({ repo: 'acme/widgets', account: 'lee' }); const p = rec.panels.at(-1);
    await until('the list', () => body(p).kind === 'list');
    send(p, { type: 'ready' }); await tick();
    const before = rulesTold(p).length;
    assert.ok(pending.length >= 1, 'asked, the answer not in yet');
    inst.dispose();
    assert.strictEqual(p.disposed, false, 'the window closing: the tab is left to VS Code');
    for (const answer of pending.splice(0)) answer({ site: 'https://example.atlassian.net', pages: true, projects: ['PLAT'] });
    await tick(); await tick();
    assert.strictEqual(rulesTold(p).length, before, 'an answer after the stop is told to no tab');
    p.dispose();
    rec.commands.delete('jay.linkRules');
  }

  // the icon on the button of a page's chat (note 224): a tab is told the one a new chat would open with as it is ready,
  // before its page is drawn, and every tab as it changes; with no Agents part, nothing, as a page has its words
  {
    reset();
    prsPart(true);
    const services = new Services({ log: assert.fail });
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches, services: services.forPart('repos'), pollMs: 1e9 });
    await inst.open({ repo: 'acme/widgets', account: 'lee', number: 45 }); const a = rec.panels.at(-1);
    await until('the page', () => body(a).kind === 'pull');
    await send(a, { type: 'ready' });
    assert.deepStrictEqual(iconsTold(a), []);
    const agents = offering(SPLASH);
    services.offer('agents', 'newChatIcon', agents.value);
    assert.deepStrictEqual(iconsTold(a), [SPLASH], 'the Agents part started after the tab');
    a.webview.posted.length = 0;
    await send(a, { type: 'ready' });
    assert.deepStrictEqual(a.webview.posted.map((x) => x.type), ['linkRules', 'chatIcon', 'draw']);
    await inst.open({ repo: 'acme/gizmos', account: 'lee' }); const b = rec.panels.at(-1);
    await until('the list', () => body(b).kind === 'list');
    for (const icon of [CUBE, null]) agents.change(icon);
    assert.deepStrictEqual([iconsTold(a), iconsTold(b)], [[SPLASH, CUBE, null], [CUBE, null]], 'every tab, whatever it shows');
    inst.dispose();
    assert.strictEqual(agents.listening.size, 0, 'followed no more once the part has stopped');
    a.dispose(); b.dispose();
  }

  // a copy's pin and Check Out Another Copy, which its row in the sidebar had until they hid its branch (Sean,
  // 2026-12-22): the header says whether the chosen copy is in Recent for the tab's account, and a click acts for that
  // account on this tab's repo, the pin on the copy its page was drawn for
  {
    reset();
    const out = new Set(), did = [];   // the copies out of Recent, as `login repo path`; what was asked
    const rowActions = {
      pinned: (...k) => !out.has(k.join(' ')),
      pin: async (login, repo, dir, on) => { did.push(['pin', login, repo, dir, on]); const k = [login, repo, dir].join(' '); if (on) out.delete(k); else out.add(k); },
      checkOut: async (...a) => { did.push(['checkOut', ...a]); },
      adding: () => null,
    };
    const make = (o = {}) => createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches, rowActions, pollMs: 1e9, ...o });
    const opened = async (inst, spec) => { await inst.open(spec); const p = rec.panels.at(-1); await until('its page', () => posts(p).length && body(p).kind !== 'reading'); return p; };
    const head = (p) => { const h = lastView(p).header; return [h.copy, h.pinned]; };
    const inst = make();
    const p = await opened(inst, { repo: 'acme/widgets', account: 'lee', copy: WIDGETS2 });
    assert.deepStrictEqual(lastView(p).header, { ...HEADER, place: `${WIDGETS2} · token-cache`, copy: WIDGETS2, pinned: true });
    await send(p, { type: 'removeRecent', path: WIDGETS2, repo: 'acme/gears', account: 'mina' });
    assert.deepStrictEqual(did.splice(0), [['pin', 'lee', 'acme/widgets', WIDGETS2, false]], 'this repo and account, whatever the message says');
    inst.recheck();   // as when Repos' tree is drawn again, which a pin makes it do
    assert.deepStrictEqual(head(p), [WIDGETS2, false]);
    await send(p, { type: 'checkout' });
    assert.deepStrictEqual(did.splice(0), [['checkOut', 'lee', 'acme/widgets']], 'from a copy out of Recent too');
    // each copy has its own; a click on a page not drawn again since another copy was picked is still its own copy's
    await send(p, { type: 'copy', path: WIDGETS });
    assert.deepStrictEqual(head(p), [WIDGETS, true]);
    await send(p, { type: 'addRecent', path: WIDGETS2 });
    assert.deepStrictEqual(did.splice(0), [['pin', 'lee', 'acme/widgets', WIDGETS2, true]]);
    await send(p, { type: 'checkout', path: WIDGETS, repo: 'acme/gears' });
    assert.deepStrictEqual(did.splice(0), [['checkOut', 'lee', 'acme/widgets']]);
    // on a PR's page the header has them too, and follows a pin made elsewhere (its row's menu, a drag)
    await send(p, { type: 'pull', number: 45 });
    await until('the PR', () => body(p).kind === 'pull');
    out.add(['lee', 'acme/widgets', WIDGETS].join(' '));
    inst.recheck();
    assert.deepStrictEqual([body(p).kind, ...head(p)], ['pull', WIDGETS, false]);
    // not one of the repo's copies: nothing
    for (const m of [{ type: 'addRecent' }, { type: 'removeRecent', path: '/elsewhere' }, { type: 'addRecent', path: 5 }]) await send(p, m);
    assert.deepStrictEqual(did, []);
    // another account has its own Recent
    await inst.open({ repo: 'acme/widgets', account: 'mina' });
    await until('mina\'s', () => lastView(p).header.pinned === true);
    await send(p, { type: 'removeRecent', path: WIDGETS });
    assert.deepStrictEqual(did.splice(0), [['pin', 'mina', 'acme/widgets', WIDGETS, false]]);
    p.dispose();
    // neither for a repo with no copy here, whose row keeps its own, nor for a tab with no account, nor while the
    // sidebar can't say (its tree not there yet, a repo the account's list doesn't have) or fails; nor does a click do
    // anything there. The tab is drawn all the same, and has them once the sidebar can say
    const clicks = [{ type: 'addRecent', path: WIDGETS }, { type: 'removeRecent', path: WIDGETS }, { type: 'checkout' }];
    const bare = async (what, panel) => {
      assert.ok(!('pinned' in lastView(panel).header), what);
      for (const m of clicks) await send(panel, m);
      assert.deepStrictEqual(did, [], what);
    };
    const none = await opened(inst, { repo: 'acme/gears', account: 'lee' });
    await bare('no copy here', none);
    none.dispose();
    const noone = await opened(inst, { repo: 'acme/widgets', view: 'permissions' });
    await bare('no account', noone);
    noone.dispose();
    inst.dispose();
    for (const [what, unsaid] of [['unsaid', () => undefined], ['failing', () => { throw new Error('not yet'); }]]) {
      let ready = false;
      const early = make({ rowActions: { ...rowActions, pinned: (...k) => (ready ? rowActions.pinned(...k) : unsaid()) } });
      const q = await opened(early, { repo: 'acme/widgets', account: 'mina', copy: WIDGETS2 });
      await bare(what, q);
      ready = true;
      early.recheck();
      assert.deepStrictEqual(head(q), [WIDGETS2, true], what);
      early.dispose(); q.dispose();
    }
  }

  // Add to Window (note 510): the header has what is asked first of the chosen copy when the window hasn't it, on every
  // page, for a tab with no account too; a click is for the copy its page was drawn for
  {
    reset();
    const ONE = { title: 'Add widgets?', lines: ['One.'] }, TWO = { title: 'Add widgets-2?', lines: [] };
    const did = [], asked = new Set(), outside = new Map([[WIDGETS, ONE], [WIDGETS2, TWO]]);
    let fails = false;
    const rowActions = {
      pinned: () => undefined,
      adding: (dir) => { asked.add(dir); if (fails) throw new Error('not yet'); return outside.get(dir) || null; },
      addToWindow: async (dir) => { did.push(dir); },
    };
    const inst = createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches, rowActions, pollMs: 1e9 });
    const opened = async (spec) => { await inst.open(spec); const p = rec.panels.at(-1); await until('its page', () => posts(p).length && body(p).kind !== 'reading'); return p; };
    const head = (p) => { const h = lastView(p).header; return [h.copy, 'add' in h ? h.add : 'none']; };
    const p = await opened({ repo: 'acme/widgets', account: 'lee', copy: WIDGETS2 });
    assert.deepStrictEqual(lastView(p).header, { ...HEADER, place: `${WIDGETS2} · token-cache`, copy: WIDGETS2, add: TWO });
    await send(p, { type: 'copy', path: WIDGETS });
    assert.deepStrictEqual(head(p), [WIDGETS, ONE]);
    await send(p, { type: 'pull', number: 45 });
    await until('the PR', () => body(p).kind === 'pull');
    assert.deepStrictEqual(head(p), [WIDGETS, ONE]);
    // looked at again, as when the window's folders change: none once the window has it, nor when that can't be said, and
    // the page is drawn all the same
    for (const [change, want] of [[() => outside.delete(WIDGETS), 'none'], [() => outside.set(WIDGETS, TWO), TWO], [() => { fails = true; }, 'none'], [() => { fails = false; }, TWO]]) {
      change();
      inst.recheck();
      assert.deepStrictEqual([body(p).kind, ...head(p)], ['pull', WIDGETS, want]);
    }
    // not one of the repo's copies: nothing
    for (const path of [WIDGETS2, '/elsewhere', 5, undefined]) await send(p, { type: 'addToWindow', path });
    assert.deepStrictEqual(did, [WIDGETS2]);
    p.dispose();
    const noone = await opened({ repo: 'acme/widgets', view: 'permissions' });
    assert.deepStrictEqual(head(noone), [WIDGETS, TWO]);
    noone.dispose();
    const none = await opened({ repo: 'acme/gears', account: 'lee' });
    assert.deepStrictEqual([head(none), [...asked].sort()], [[null, 'none'], [WIDGETS, WIDGETS2].sort()], 'no copy here: not asked of');
    none.dispose();
    inst.dispose();
  }

  // the ↓ that pulls (note 510, "The arrow that pulls"), beside the chosen copy's branch: the header says how far behind
  // GitHub that copy is, as the store does (behind.js), and a click pulls the copy its page was drawn for
  {
    reset();
    const b = fakeBehind(), did = () => b.calls.splice(0);
    const make = (o = {}) => createRepoPanels({ vscode: vs, extensionUri, workspaceState: makeMemento(), local, clientFor, branches, behind: b, pollMs: 1e9, ...o });
    const page = async (inst, open) => { await open(inst); const p = rec.panels.at(-1); await until('its page', () => posts(p).length && body(p).kind !== 'reading'); return p; };
    const opened = (inst, spec) => page(inst, () => inst.open(spec));
    const shown = (p) => lastView(p).header.behind;
    const says = (o = {}) => ({ branch: 'main', text: '3 commits behind', pulling: false, why: null, at: null, ...o });
    const drawn = (o = {}) => ({ text: '3 commits behind', pulling: false, why: null, ...o });
    const inst = make();
    const p = await opened(inst, { repo: 'acme/widgets', account: 'lee' });
    assert.deepStrictEqual(did(), [['look', WIDGETS, 'lee']], 'looked at as the tab opens');
    assert.deepStrictEqual(lastView(p).header, HEADER, 'nothing to get: no arrow');
    // what the store then learns is drawn at once, the view under it as it was; of another copy, nothing is
    const under = body(p);
    let n = posts(p).length;
    b.say(WIDGETS, says());
    assert.deepStrictEqual([posts(p).length - n, lastView(p).header, body(p)], [1, { ...HEADER, behind: drawn() }, under]);
    b.say(WIDGETS2, says({ branch: 'token-cache', text: '1 commit behind' }));
    assert.strictEqual(posts(p).length - n, 1);
    // the click: this tab's account, whatever the message says; then what comes of it
    await send(p, { type: 'pullBranch', path: WIDGETS, login: 'mina', at: 'x' });
    assert.deepStrictEqual(did(), [['pull', WIDGETS, { login: 'lee', at: 'tab' }]]);
    b.say(WIDGETS, says({ pulling: true, at: 'tab' }));
    assert.deepStrictEqual(shown(p), drawn({ pulling: true }));
    const why = { text: 'Not pulled: 1 file you changed would be overwritten.', items: ['a.txt'], more: 0, last: 'Nothing here was changed.' };
    b.say(WIDGETS, says({ why, at: 'tab' }));
    assert.deepStrictEqual(shown(p), drawn({ why }));
    await send(p, { type: 'closePull', path: WIDGETS });
    assert.deepStrictEqual(did(), [['close', WIDGETS]]);
    // why the sidebar's ↓ could not is said there, not here
    b.say(WIDGETS, says({ why, at: 'a row' }));
    assert.deepStrictEqual(shown(p), drawn());
    // on a page too
    await send(p, { type: 'pull', number: 45 });
    await until('the PR', () => body(p).kind === 'pull');
    assert.deepStrictEqual(shown(p), drawn());
    // another copy picked is looked at, and has its own; a click on a page not drawn again yet is still its own copy's
    did();
    await send(p, { type: 'copy', path: WIDGETS2 });
    assert.deepStrictEqual([did(), shown(p)], [[['look', WIDGETS2, 'lee']], drawn({ text: '1 commit behind' })]);
    await send(p, { type: 'pullBranch', path: WIDGETS });
    assert.deepStrictEqual(did(), [['pull', WIDGETS, { login: 'lee', at: 'tab' }]]);
    // none of the repo's copies: nothing
    for (const at of [undefined, 5, '/elsewhere', root]) for (const type of ['pullBranch', 'closePull']) await send(p, { type, path: at });
    assert.deepStrictEqual(did(), []);
    // a copy no longer on the branch that was counted, switched in a terminal: no arrow beside the new one
    copyAt(WIDGETS2, 'other'); inst.recheck();
    assert.deepStrictEqual([lastView(p).header.place, shown(p)], [`${WIDGETS2} · other`, undefined]);
    copyAt(WIDGETS2, 'token-cache'); inst.recheck();
    assert.deepStrictEqual(shown(p), drawn({ text: '1 commit behind' }));
    // and none once there is nothing left to get
    b.say(WIDGETS2, null);
    assert.ok(!('behind' in lastView(p).header));
    // ⟳ makes it time to ask GitHub, and looks; shown again, or by its row's button, the tab looks; not as it is hidden
    did();
    await send(p, { type: 'refresh' });
    assert.deepStrictEqual(did(), [['refresh'], ['look', WIDGETS2, 'lee']]);
    p._setVisible(false);
    assert.deepStrictEqual(did(), []);
    p._setVisible(true);
    assert.deepStrictEqual(did(), [['look', WIDGETS2, 'lee']]);
    p.reveal = () => {};   // in view already: VS Code says nothing of it
    await inst.open({ repo: 'acme/widgets', account: 'mina', copy: WIDGETS });
    assert.deepStrictEqual(did(), [['look', WIDGETS, 'mina']]);
    // a tab for a repo with no copy here looks at nothing, and one with no account names none
    const none = await opened(inst, { repo: 'acme/gears', account: 'lee' });
    await send(none, { type: 'refresh' });
    assert.deepStrictEqual(did(), [['refresh']]);
    none.dispose(); p.dispose();
    const noone = await opened(inst, { repo: 'acme/widgets', view: 'permissions' });
    await send(noone, { type: 'pullBranch', path: WIDGETS });
    assert.deepStrictEqual(did(), [['look', WIDGETS, null], ['pull', WIDGETS, { login: null, at: 'tab' }]]);
    // the part stopped: no longer told
    n = posts(noone).length;
    inst.dispose(); b.say(WIDGETS, says());
    assert.deepStrictEqual([posts(noone).length, b.heardBy()], [n, 0]);
    noone.dispose();
    // tabs made without it have no arrow, and a click on one does nothing
    const plain = make({ behind: null });
    const bare = await opened(plain, { repo: 'acme/widgets', account: 'lee' });
    assert.deepStrictEqual(lastView(bare).header, HEADER);
    await send(bare, { type: 'pullBranch', path: WIDGETS });
    await send(bare, { type: 'refresh' });
    assert.deepStrictEqual(did(), []);
    bare.dispose(); plain.dispose();
    // back after a reload, and by the minute while it is in view
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const polled = make({ pollMs: 10 });
    const q = await page(polled, async () => {
      const panel = vs.window.createWebviewPanel('gannet.repo', 'widgets', 1, {});
      await rec.serializers['gannet.repo'].deserializeWebviewPanel(panel, { repo: 'acme/widgets', view: 'commits' });
    });
    assert.deepStrictEqual(b.calls[0], ['look', WIDGETS, null]);
    did();
    await until('looked at twice more', () => b.calls.length >= 2);
    q._setVisible(false); did(); await wait(40);
    assert.deepStrictEqual(did(), [], 'hidden: not looked at');
    q.visible = true;   // in view again, VS Code saying nothing
    await until('looked at by the minute', () => b.calls.length >= 1);
    polled.dispose(); did(); await wait(40);
    assert.deepStrictEqual(did(), []);
    q.dispose();
  }

  fs.rmSync(root, { recursive: true, force: true });
  console.log('REPO PANEL OK');
  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
})().catch((e) => { console.error(e); process.exit(1); });
