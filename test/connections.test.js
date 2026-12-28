'use strict';
// Agentic Works: Connections' host (src/connections.js), driven through Agentic Works as test/getStarted.test.js drives Get
// started: the command and its one panel; the asks of the parts' <prefix>.connectionState, faked in ui.commands, on a
// fake clock and fake timers; Check all; the parts' change signals; the page's messages, of which it takes only those
// for what it drew; and Teams' and Jira's Sign In with a token file a tools row keeps. HOME is a throwaway folder, and
// Tools and gh are fakes: nothing here reaches the real home. The page itself is test/connectionsPage.test.js's; a few
// tests here run it too (jsdom from parts/agents), joined to its panel, where what matters is the two together.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temps = [];
process.on('exit', () => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-connections-home-'));
temps.push(home);
process.env.HOME = home;   // before anything reads os.homedir(): the company's skills, Get started's request file

const { JSDOM, VirtualConsole } = require(require.resolve('jsdom', { paths: [path.join(__dirname, '..', 'parts', 'agents')] }));
const stub = require('./vscodeStub');
const { fakeSpawn, CODE_TEXT } = require('./fakeGh');
const { LOGIN_ARGS } = require('../src/githubSignIn');
const { STEP_IDS } = require('../src/getStarted');
const { CONNECTION_KEYS, stepsOff } = require('../src/connections');
const { HANDLED } = require('../src/signInActions');

const src = path.join(__dirname, '..', 'src');
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
// A run that stops before it says how it went fails: on a wait that never ends, with nothing left to keep it running,
// node stops, and with 0 unless this says otherwise. The end sets it again
process.exitCode = 1;
const tick = () => new Promise((r) => setImmediate(r));
const settle = async () => { for (let i = 0; i < 10; i++) await tick(); };

const FOLDERS = { agents: ['agents', 'Agents (Claude Code and Codex)'], jira: ['jira', 'Jira & Confluence'], 'pull-requests': ['pullRequests', 'PRs'], repos: ['repos', 'Repos'], teams: ['teams', 'Teams'] };
const PREFIX = { agents: 'perch', jira: 'jay', teams: 'chirp', pullRequests: 'kestrel', repos: 'gannet' };
const fake = { parts: {}, calls: [] };
global.__agenticWorksFake = fake;

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-connections-'));
  temps.push(root);
  for (const [folder, [id, title]] of Object.entries(FOLDERS)) {
    const dir = path.join(root, 'parts', folder);
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'part.json'), JSON.stringify({ id, title, entry: 'src/extension.js', needs: [] }));
    fs.writeFileSync(
      path.join(dir, 'src', 'extension.js'),
      `const f = global.__agenticWorksFake;
module.exports = {
  activate: (context) => { f.calls.push(['activate', ${JSON.stringify(id)}]); const p = f.parts[${JSON.stringify(id)}]; return p && p.activate ? p.activate(context) : undefined; },
  deactivate: () => { f.calls.push(['deactivate', ${JSON.stringify(id)}]); const p = f.parts[${JSON.stringify(id)}]; return p && p.deactivate ? p.deactivate() : undefined; },
  confirmStop: () => { const p = f.parts[${JSON.stringify(id)}]; return p && p.confirmStop ? p.confirmStop() : Promise.resolve(true); },
};\n`,
    );
  }
  return root;
}

function setup(config = {}) {
  const ui = stub.install();
  ui.config = config;
  for (const f of ['extension.js', 'parts.js', 'getStarted.js']) delete require.cache[path.join(src, f)];
  const extension = require(path.join(src, 'extension.js'));
  const root = fixture();
  const base = {
    subscriptions: [],
    extensionPath: root,
    extensionUri: ui.vscode.Uri.file(root),
    asAbsolutePath: (rel) => path.join(root, rel),
    globalState: { get: () => undefined, update: async () => {} },
    workspaceState: { get: () => undefined, update: async () => {} },
    secrets: { get: async () => undefined, store: async () => {} },
    globalStorageUri: ui.vscode.Uri.file(path.join(root, 'global')),
    storageUri: ui.vscode.Uri.file(path.join(root, 'ws')),
    logUri: ui.vscode.Uri.file(path.join(root, 'log')),
    extensionMode: 1,
    extension: { id: 'agenticworks.agentic-works' },
  };
  fake.parts = {};
  fake.calls = [];
  process.env.AGENTIC_WORKS_COMPANY_FILE = path.join(root, 'no-company.json');
  return { ui, extension, root, base };
}

async function setEnabled(ui, id, on) {
  ui.config[`agenticWorks.${id}.enabled`] = on;
  ui.changeConfig([`agenticWorks.${id}.enabled`]);
  await settle();
}

// A memento over a Map, as VS Code's globalState
function memento(init = {}) {
  const m = new Map(Object.entries(init));
  return { get: (k) => m.get(k), update: async (k, v) => { m.set(k, v); } };
}

const NOW = new Date(2026, 10, 30, 14, 5).getTime();   // 30 Nov 2026, 14:05 here
const MIN = 60000;
const TOKEN_FILE = '/home/lee/.acme-365-token.json';
const ACME = {
  name: 'Acme', title: 'Acme Works',
  gateway: { name: 'Acme AI Gateway', baseUrls: ['https://ai.acme.example/llm-api'], keyPage: 'https://ai.acme.example/keys' },
  mcpServers: [
    { id: 'acme365', name: 'Acme 365', about: 'mail, calendar and chats', register: { type: 'stdio', command: '/opt/acme/acme365-mcp' },
      connect: { kind: 'mcpTool', tool: 'login', complete: { complete: true }, doneWhen: { file: TOKEN_FILE } } },
    { id: 'acmeDocs', name: 'Acme Docs', about: 'the docs', register: { type: 'http', url: 'https://mcp.acme.example/mcp' },
      connect: { kind: 'tokenPage', page: 'https://mcp.acme.example/token' } },
  ],
};

// What each part answers when all is well
const answersNow = () => ({
  agents: { rows: [{ id: 'claude', state: 'connected', who: 'Acme AI Gateway', asOf: NOW }, { id: 'codex', state: 'connected', who: 'ChatGPT', asOf: NOW }] },
  jira: { rows: [{ id: 'jira', state: 'connected', who: 'lee@acme.example on https://acme.atlassian.net', asOf: NOW }] },
  teams: { rows: [{ id: 'teams', state: 'connected', who: 'lee@acme.example', asOf: NOW }] },
  pullRequests: { rows: [{ id: 'github', state: 'connected', who: 'lee', accounts: [{ login: 'lee', via: 'gh', state: 'connected' }], asOf: NOW }] },
  repos: { rows: [{ id: 'github', state: 'connected', who: 'lee, mina', accounts: [{ login: 'lee', via: 'gh', state: 'connected' }, { login: 'mina', via: 'vscode', state: 'connected' }], asOf: NOW }] },
});
// What Agents answers with profiles (note 230): a row per profile, `profile:<id>`, in the pill's order; none marked as
// the walkthrough's yet
const profilesNow = () => ({ rows: [
  { id: 'profile:company', name: 'Acme', vendor: 'claude', way: 'gateway', company: true, walkthrough: false, removable: false, state: 'connected', who: 'Acme AI Gateway', asOf: NOW },
  { id: 'profile:p-1', name: 'claude (personal)', vendor: 'claude', way: 'signIn', company: false, walkthrough: false, removable: true, state: 'signedOut', asOf: NOW },
  { id: 'profile:p-c', name: 'codex', vendor: 'codex', way: 'chatgpt', company: false, walkthrough: false, removable: true, state: 'connected', who: 'ChatGPT', asOf: NOW },
] });

// The parts' <prefix>.connectionState, faked in ui.commands: each ask is noted as [part, ...its arguments] (a plain ask
// has none); answers[part] is the answer, or a function returning it (a promise of it, or throwing)
function fakeParts(ui) {
  const f = { asks: [], answers: answersNow() };
  for (const [part, prefix] of Object.entries(PREFIX)) {
    ui.commands[`${prefix}.connectionState`] = (...args) => {
      f.asks.push([part, ...args]);
      const a = f.answers[part];
      return typeof a === 'function' ? a(...args) : a;
    };
  }
  f.of = (part) => f.asks.filter(([p]) => p === part).map(([, ...args]) => args);
  return f;
}

// Timers in the shape the host takes ({ set(fn, ms), clear(id) }), on a clock that moves only with advance(ms): each
// timer due on the way runs at its time, in order, and everything settles after each
function fakeTime(start = NOW) {
  const t = { now: start, timers: [], seq: 0 };
  t.set = (fn, ms) => { const id = ++t.seq; t.timers.push({ id, at: t.now + ms, fn }); return id; };
  t.clear = (id) => { t.timers = t.timers.filter((x) => x.id !== id); };
  t.advance = async (ms) => {
    const end = t.now + ms;
    for (;;) {
      await settle();
      const due = t.timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!due) break;
      t.timers = t.timers.filter((x) => x !== due);
      t.now = due.at;
      due.fn();
    }
    t.now = end;
    await settle();
  };
  return t;
}

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

// Connect Your Tools' Tools, faked: its rows never checked until a test says so; each check and sign-in is noted, and
// what it was made with kept (options). Its window-start pass (moveEntries) is noted apart, in moves, as the parts
// activated by then; it answers moveErrors, or throws it when it is an Error.
function fakeTools({ moveErrors = [] } = {}) {
  const made = [];
  const makeTools = (options) => {
    const { company, onChange } = options;
    const rows = company.mcpServers.map((s) => ({ id: s.id, name: s.name, about: s.about, kind: s.connect.kind, page: s.connect.page || '', button: '',
      state: 'unknown', reason: '', prompt: null, conflict: false, signedIn: false, action: '', notYet: false, checkedAt: null }));
    const find = (id) => rows.find((r) => r.id === id);
    const t = {
      options,
      calls: [],
      moves: [],
      moveEntries: () => {
        t.moves.push(fake.calls.filter(([what]) => what === 'activate').map(([, id]) => id).sort());
        if (moveErrors instanceof Error) throw moveErrors;
        return moveErrors.slice();
      },
      rows: () => rows.map((r) => ({ ...r })),
      allConnected: () => rows.length > 0 && rows.every((r) => r.state === 'connected'),
      rowForTokenFile: (file) => {
        const s = company.mcpServers.find((x) => x.connect.doneWhen && path.resolve(x.connect.doneWhen.file) === path.resolve(String(file || '')));
        return s ? s.id : null;
      },
      set: (id, patch) => { Object.assign(find(id), patch); onChange(t.rows()); return { ...find(id) }; },
      check: async (id) => { t.calls.push(['check', id]); return { ...find(id) }; },
      checkAll: async () => { t.calls.push(['checkAll']); },
      saveToken: async (id) => { t.calls.push(['saveToken', id]); return { ...find(id) }; },
      connectCommand: async (id) => { t.calls.push(['connectCommand', id]); return { ...find(id) }; },
      connectMcpTool: async (id, opts) => { t.calls.push(['connectMcpTool', id]); t.onPrompt = opts.onPrompt; return { ...find(id) }; },
      connectNone: async (id) => { t.calls.push(['connectNone', id]); return { ...find(id) }; },
      connectChecked: async (id) => { t.calls.push(['connectChecked', id]); return { ...find(id) }; },
      dispose: () => {},
    };
    made.push(t);
    return t;
  };
  return { made, makeTools };
}

// The page itself (src/connectionsPage.js) in a DOM, joined to its panel as VS Code joins them: what the page posts goes
// to the host (panel.receive), and sync() hands the page, once settled, what the host has posted since
function livePage(panel) {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => { throw new Error('PAGE SCRIPT ERROR: ' + ((e.detail && e.detail.message) || e.message)); });
  const html = panel.webview.html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
  const dom = new JSDOM(html, { runScripts: 'dangerously', virtualConsole, beforeParse(w) {
    w.acquireVsCodeApi = () => ({ postMessage: (m) => { panel.receive(JSON.parse(JSON.stringify(m))); } });
  } });
  const w = dom.window, d = w.document;
  const shown = (el) => { for (let e = el; e && e !== d.body; e = e.parentElement) if (e.hidden) return false; return true; };
  let given = 0;
  return {
    sync: async () => {
      await settle();
      while (given < panel.posted.length) w.dispatchEvent(new w.MessageEvent('message', { data: panel.posted[given++] }));
    },
    d,
    row: (id) => d.querySelector(`.step[data-id="${id}"]`),
    button: (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent === text && shown(b)),
    details: () => d.querySelector('#details .detailsTitle').textContent,
    list: () => [...d.getElementById('rows').children].map((e) => e.dataset.id || e.textContent),   // the rows, and Add, in order
  };
}

// Agentic Works activated with a company file (ACME, or none), its first start and Get started done (so neither opens
// anything), the parts' answers, Tools, gh and the clock faked; the page not opened yet. open(...a) runs Agentic Works:
// Connections, and a page made by it sends its ready; stateOf(), once settled, the last state the page was sent.
// moveErrors: what the fake Tools' window-start pass answers (fakeTools); keepSignIns: a stand-in for the keeper of the
// company's sign-ins (note 140), with none otherwise.
async function pageSetup({ company = ACME, config = {}, moveErrors, keepSignIns } = {}) {
  const env = setup(config);
  if (company) {
    const file = path.join(env.root, 'company.json');
    fs.writeFileSync(file, JSON.stringify(company));
    process.env.AGENTIC_WORKS_COMPANY_FILE = file;
  }
  env.base.globalState = memento({ 'agenticWorks.firstStart.done': true, 'agenticWorks.getStarted.done': Object.fromEntries(STEP_IDS.map((id) => [id, true])) });
  const time = fakeTime();
  const fakes = fakeTools({ moveErrors });
  const gh = fakeSpawn();
  const agenticWorks = await env.extension.start(env.base, { makeTools: fakes.makeTools, ghLogins: async () => [], spawnGh: gh.spawn, now: () => time.now, timers: time, keepSignIns });
  await agenticWorks.ready;
  await agenticWorks.firstStarted;
  const parts = fakeParts(env.ui);
  const run = (id, ...a) => env.ui.vscode.commands.executeCommand(id, ...a);
  const pages = () => env.ui.panels.filter((p) => p.viewType === 'agenticWorks.connections');
  const page = () => pages().filter((p) => !p.disposed).pop();
  const open = async (...a) => {
    const had = page();
    await run('agenticWorks.connections', ...a);
    const p = page();
    if (p && p !== had) await p.receive({ type: 'ready' });
    await settle();
    return p;
  };
  const stateOf = async (p = page()) => {
    await settle();
    const m = p.posted.filter((x) => x.type === 'state').pop();
    return m && m.state;
  };
  const row = async (id, p) => (await stateOf(p)).rows.find((r) => r.id === id);
  const toolCalls = (kind) => fakes.made[0].calls.filter((c) => c[0].startsWith(kind));
  return { ...env, agenticWorks, time, fakes, tools: () => fakes.made[0], gh, parts, run, pages, page, open, stateOf, row, toolCalls };
}

test('the command opens one page; a second open brings it forward, at the new row', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.deepStrictEqual(pkg.contributes.commands.filter((c) => c.command === 'agenticWorks.connections'), [{ command: 'agenticWorks.connections', title: 'Agentic Works: Connections' }]);
  assert.deepStrictEqual(pkg.contributes.menus.commandPalette.filter((e) => e.command === 'agenticWorks.connections'), [{ command: 'agenticWorks.connections', when: '!agenticWorks.off' }], 'in the Command Palette, but in a folder VS Code doesn\'t trust');
  const s = await pageSetup();
  const p = await s.open();
  assert.deepStrictEqual([s.pages().length, p.title, p.column, p.options], [1, 'Connections', -1, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] }]);
  assert.match(p.webview.html, /script-src 'nonce-[0-9a-f]+'/);
  let st = await s.stateOf();
  assert.deepStrictEqual([st.title, st.pick, st.rows.map((r) => r.id)], ['Acme Works', null, ['claude', 'github', 'tools', 'teams', 'jira', 'codex']]);
  // a view's link: the same page, brought forward, at its row
  await s.open({ row: 'teams' });
  st = await s.stateOf();
  assert.deepStrictEqual([s.pages().length, p.revealed, st.pick, st.pickSeq], [1, 1, 'teams', 1]);
  await s.open({ row: 'jira' });
  st = await s.stateOf();
  assert.deepStrictEqual([p.revealed, st.pick, st.pickSeq], [2, 'jira', 2]);
  // a row it doesn't draw, or none: forward, the pick left as it was
  for (const opts of [{ row: 'gcloud' }, { row: 'constructor' }, { row: 7 }, 'teams', null]) await s.open(opts);
  await s.open();
  st = await s.stateOf();
  assert.deepStrictEqual([s.pages().length, p.revealed, st.pick, st.pickSeq], [1, 8, 'jira', 2]);
  // closed; then the palette and a view's link in the same moment: one page, at the row asked for
  p.dispose();
  await Promise.all([s.run('agenticWorks.connections'), s.run('agenticWorks.connections', { row: 'teams' })]);
  const open = s.pages().filter((x) => !x.disposed);
  assert.strictEqual(open.length, 1, 'one page');
  await open[0].receive({ type: 'ready' });
  st = await s.stateOf(open[0]);
  assert.deepStrictEqual([st.pick, st.pickSeq, open[0].revealed], ['teams', 3, 1]);
  await s.extension.deactivate();
  assert.ok(s.pages().every((x) => x.disposed), 'the page closes when Agentic Works stops');
  // no company file: Agentic Works' own title and order
  const n = await pageSetup({ company: null });
  await n.open();
  st = await n.stateOf();
  assert.deepStrictEqual([st.title, st.rows.map((r) => r.id)], ['Agentic Works', ['claude', 'teams', 'jira', 'github', 'codex']]);
  await n.extension.deactivate();
});

test('opening asks every running part, plainly, and checks the tools never checked', async () => {
  const s = await pageSetup({ config: { 'agenticWorks.repos.enabled': false } });
  const t = s.agenticWorks.toolsNow();
  t.set('acmeDocs', { state: 'connected', checkedAt: NOW - 5 * MIN });
  await settle();
  assert.deepStrictEqual(s.parts.asks, [], 'nothing asked before the page is opened');
  await s.open();
  assert.deepStrictEqual(s.parts.asks, [['agents'], ['jira'], ['teams'], ['pullRequests']], 'each once, with no argument; Repos is off');
  assert.deepStrictEqual(t.calls, [['check', 'acme365']], 'the row never checked, and no Check all');
  const st = await s.stateOf();
  assert.deepStrictEqual([st.checkedAt, st.checkedText, st.checking], [NOW, 'Checked 14:05', false]);
  assert.deepStrictEqual(st.rows.map((r) => [r.id, r.mark, r.line, r.asOfText]), [
    ['claude', '✓', 'Connected with Acme AI Gateway', 'as of 14:05'],
    ['github', '✓', 'Signed in as lee', 'as of 14:05'],
    ['tools', '!', 'Not checked yet', 'as of 14:00'],
    ['teams', '✓', 'Signed in as lee@acme.example', 'as of 14:05'],
    ['jira', '✓', 'Signed in as lee@acme.example on https://acme.atlassian.net', 'as of 14:05'],
    ['codex', '✓', 'Connected with ChatGPT', 'as of 14:05'],
  ]);
  assert.deepStrictEqual([st.tools.map((r) => r.id), Object.keys(st.controls)], [['acme365', 'acmeDocs'], ['claude', 'github', 'teams', 'jira']]);
  // a tools row that changes is drawn again at once
  t.set('acme365', { state: 'connected', checkedAt: NOW });
  const tools = await s.row('tools');
  assert.deepStrictEqual([tools.mark, tools.line, (await s.stateOf()).tools[0].state], ['✓', 'Connected', 'connected']);
  await s.time.advance(10 * MIN);
  assert.strictEqual(s.parts.asks.length, 4, 'and asked nothing more by itself');
  await s.extension.deactivate();
});

test("Connect your tools is given aw-mcp-filter's shim in Agentic Works' global storage, where the Agents part writes it", async () => {
  const s = await pageSetup();
  const t = s.agenticWorks.toolsNow();
  const want = process.platform === 'win32' ? null : path.join(s.base.globalStorageUri.fsPath, 'aw-mcp-filter');
  assert.deepStrictEqual([t.options.filterShim, t.options.company.name], [want, 'Acme']);
  await s.extension.deactivate();
});

test('at each window start, once the parts have started, Connect your tools moves the entries it wrote: once, with no check', async () => {
  const s = await pageSetup({ moveErrors: ['acmeDocs: the settings are not a JSON object; it was left alone'] });
  await s.agenticWorks.toolsMoved;
  const t = s.tools();
  assert.deepStrictEqual([s.fakes.made.length, t.moves, t.calls], [1, [['agents', 'jira', 'pullRequests', 'repos', 'teams']], []],
    'once, after every part started, and nothing checked');
  assert.ok(s.ui.out.includes('Connect your tools: acmeDocs: the settings are not a JSON object; it was left alone'), s.ui.out.join('\n'));
  await s.extension.deactivate();
  // a pass that throws: logged, and nothing else stops
  const f = await pageSetup({ moveErrors: new Error('the pass broke') });
  await f.agenticWorks.toolsMoved;
  assert.ok(f.ui.out.some((l) => l.startsWith('Connect your tools could not move its entries: Error: the pass broke')), f.ui.out.join('\n'));
  await f.extension.deactivate();
  // no company file, or one with no servers: no Tools made, and no pass
  for (const company of [null, { ...ACME, mcpServers: [] }]) {
    const n = await pageSetup({ company });
    await n.agenticWorks.toolsMoved;
    assert.strictEqual(n.fakes.made.length, 0, company ? 'no servers' : 'no company file');
    await n.extension.deactivate();
  }
});

test('the window closing before its parts have started: no pass', async () => {
  const env = setup();
  const file = path.join(env.root, 'company.json');
  fs.writeFileSync(file, JSON.stringify(ACME));
  process.env.AGENTIC_WORKS_COMPANY_FILE = file;
  env.base.globalState = memento({ 'agenticWorks.firstStart.done': true, 'agenticWorks.getStarted.done': Object.fromEntries(STEP_IDS.map((id) => [id, true])) });
  const time = fakeTime();
  const fakes = fakeTools();
  const agenticWorks = env.extension.start(env.base, { makeTools: fakes.makeTools, ghLogins: async () => [], spawnGh: fakeSpawn().spawn, now: () => time.now, timers: time });
  await env.extension.deactivate();
  await agenticWorks.toolsMoved;
  assert.deepStrictEqual(fakes.made.length, 0);
});

test('coming to the front asks again; Check all asks fresh, and checks the tools', async () => {
  const s = await pageSetup();
  const p = await s.open();
  const t = s.tools();
  assert.strictEqual(s.parts.asks.length, 5);
  p.setActive(false);
  await settle();
  assert.strictEqual(s.parts.asks.length, 5, 'behind another tab: nothing asked');
  await s.time.advance(MIN);
  p.setActive(true);
  let st = await s.stateOf();
  assert.deepStrictEqual(s.parts.asks.slice(5), [['agents'], ['jira'], ['teams'], ['pullRequests'], ['repos']], 'in front again: every part, plainly');
  assert.deepStrictEqual([st.checkedAt, st.checkedText], [NOW + MIN, 'Checked 14:06']);
  p.setActive(true);   // a change that leaves it in front (it moved to another group): nothing asked
  await settle();
  assert.strictEqual(s.parts.asks.length, 10);
  assert.deepStrictEqual(t.calls, [['check', 'acme365'], ['check', 'acmeDocs']], 'the tools checked only when the page was made');
  // Check all: every part asked fresh, the tools checked; Teams takes too long
  const slow = deferred();
  s.parts.answers.teams = () => slow.promise;
  await s.time.advance(MIN);
  await p.receive({ type: 'checkAll' });
  st = await s.stateOf();
  assert.deepStrictEqual(s.parts.asks.slice(10), ['agents', 'jira', 'teams', 'pullRequests', 'repos'].map((id) => [id, { fresh: true }]));
  assert.deepStrictEqual(t.calls.slice(2), [['checkAll']]);
  assert.deepStrictEqual([st.checking, st.checkedText], [true, 'Checked 14:07'], 'checking until every part has answered');
  await s.time.advance(9999);
  assert.strictEqual((await s.stateOf()).checking, true, 'a fresh ask waits 10 s');
  await s.time.advance(1);
  st = await s.stateOf();
  const teams = st.rows.find((r) => r.id === 'teams');
  assert.deepStrictEqual([st.checking, teams.line, teams.reason], [false, 'Not checked yet', "Teams didn't answer in time."]);
  slow.resolve(answersNow().teams);
  await settle();
  assert.strictEqual((await s.row('teams')).reason, "Teams didn't answer in time.", 'its late answer is dropped');
  // a Check all whose checks throw still ends, with a last state that says so
  s.parts.answers.jira = () => { throw new Error('jay broke'); };
  t.checkAll = async () => { throw new Error('the tools broke'); };
  const sent = p.posted.length;
  await p.receive({ type: 'checkAll' });
  st = await s.stateOf();
  assert.ok(p.posted.slice(sent).some((m) => m.type === 'state' && m.state.checking === true), 'it said it was checking');
  assert.deepStrictEqual([st.checking, (await s.row('jira')).line], [false, "Jira & Confluence isn't running."]);
  assert.ok(s.ui.out.some((l) => l.includes('the tools broke')), "the tools' failure is logged");
  await s.extension.deactivate();
});

test("a part that throws or has no command isn't running; one past the limit didn't answer in time", async () => {
  const s = await pageSetup();
  const late = deferred();
  s.parts.answers.jira = () => { throw new Error('jay broke'); };
  s.parts.answers.repos = async () => { throw new Error('gannet broke'); };
  s.parts.answers.agents = () => late.promise;
  delete s.ui.commands['chirp.connectionState'];
  await s.open();
  let st = await s.stateOf();
  const row = (id) => st.rows.find((r) => r.id === id);
  assert.deepStrictEqual([row('jira').state, row('jira').mark, row('jira').line], ['notRunning', '✗', "Jira & Confluence isn't running."], 'it threw');
  assert.strictEqual(row('teams').line, "Teams isn't running.", 'no command');
  assert.strictEqual(row('github').line, 'Signed in as lee', 'Repos rejected: the GitHub row shows what PRs answered');
  assert.deepStrictEqual([row('claude').line, row('claude').reason], ['Not checked yet', ''], 'Agents is still out');
  await s.time.advance(1999);
  assert.strictEqual((await s.row('claude')).reason, '', 'a plain ask waits 2 s');
  await s.time.advance(1);
  st = await s.stateOf();
  for (const id of ['claude', 'codex']) {
    assert.deepStrictEqual([row(id).state, row(id).line, row(id).reason], ['unchecked', 'Not checked yet', "Agents (Claude Code and Codex) didn't answer in time."], id);
  }
  late.resolve(answersNow().agents);
  await settle();
  assert.strictEqual((await s.row('claude')).reason, "Agents (Claude Code and Codex) didn't answer in time.", 'the late answer is dropped');
  // past the limit its slot is free: its signal asks it at once, and that answer is taken
  await s.run('setContext', 'perch.connection', 2);
  await settle();
  assert.deepStrictEqual([s.parts.of('agents').length, (await s.row('claude')).line], [2, 'Connected with Acme AI Gateway']);
  assert.ok(s.ui.out.some((l) => l === 'Connections: jay.connectionState: jay broke'), 'a part that throws is logged');
  await s.extension.deactivate();
});

test("an answer that can't be cleaned isn't running, at once and logged, with nothing left unhandled", async () => {
  const s = await pageSetup();
  const unhandled = [];
  const onUnhandled = (e) => unhandled.push(e);
  process.on('unhandledRejection', onUnhandled);
  try {
    s.parts.answers.teams = { rows: [{ get id() { throw new Error('a row that throws'); } }] };
    await s.open();
    await settle();
    const row = await s.row('teams');
    assert.deepStrictEqual([row.state, row.line], ['notRunning', "Teams isn't running."], 'at once, not at the 2 s limit');
    assert.ok(s.ui.out.includes('Connections: chirp.connectionState: a row that throws'), "logged as the part's");
    await s.time.advance(2000);
    assert.strictEqual((await s.row('teams')).state, 'notRunning', 'and no timeout after');
    await settle();
    assert.deepStrictEqual(unhandled.map((e) => (e && e.message) || String(e)), [], 'no unhandled rejection');
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
  await s.extension.deactivate();
});

test('fifty change signals make one more ask, not fifty', async () => {
  assert.deepStrictEqual(CONNECTION_KEYS, ['perch.connection', 'jay.connection', 'chirp.connection', 'kestrel.connection', 'gannet.connection']);
  const s = await pageSetup();
  const out = [];
  s.parts.answers.teams = () => { const d = deferred(); out.push(d); return d.promise; };
  await s.open();
  assert.strictEqual(out.length, 1, 'the first ask is out');
  for (let i = 1; i <= 50; i++) await s.run('setContext', 'chirp.connection', i);   // a network flapping
  await settle();
  assert.strictEqual(out.length, 1, 'still the one out');
  out[0].resolve(answersNow().teams);
  await settle();
  assert.strictEqual(out.length, 2, 'one more, for all fifty');
  out[1].resolve(answersNow().teams);
  await settle();
  assert.deepStrictEqual([out.length, s.parts.of('teams')], [2, [[], []]], 'and no more, each plain');
  await s.run('setContext', 'jay.connection', 1);
  await settle();
  assert.deepStrictEqual([s.parts.of('jira').length, out.length], [2, 2], "a part's signal asks that part only");
  await s.run('setContext', 'agenticWorks.other.connection', 1);   // not a part's
  await settle();
  assert.strictEqual(s.parts.asks.length, 7);
  await s.extension.deactivate();
});

test('Check all pressed again while one is out asks nothing more, with a slow plain ask out and a change signal waiting', async () => {
  const s = await pageSetup();
  const slow = [];
  s.parts.answers.teams = () => { const d = deferred(); slow.push(d); return d.promise; };
  const p = await s.open();
  assert.strictEqual(slow.length, 1, "Teams' plain ask is out");
  await s.run('setContext', 'chirp.connection', 1);   // a change signal: one more ask waits behind it
  await settle();
  await p.receive({ type: 'checkAll' });
  await settle();
  await p.receive({ type: 'checkAll' });               // pressed again while the first is out
  await settle();
  assert.strictEqual((await s.stateOf()).checking, true, 'the first is out: Teams has not answered');
  for (const part of ['agents', 'jira', 'pullRequests', 'repos']) assert.deepStrictEqual(s.parts.of(part), [[], [{ fresh: true }]], `${part}: once plainly, then once fresh`);
  assert.deepStrictEqual(s.tools().calls.filter((c) => c[0] === 'checkAll'), [['checkAll']], 'the tools checked once');
  assert.deepStrictEqual(s.parts.of('teams'), [[]], 'Teams: still the one out');
  slow[0].resolve(answersNow().teams);
  await settle();
  slow[1].resolve(answersNow().teams);
  await settle();
  assert.deepStrictEqual([(await s.stateOf()).checking, s.parts.of('teams').length], [false, 2], 'it ends once Teams has answered both');
  await p.receive({ type: 'checkAll' });   // pressed once it has ended: a Check all again
  await settle();
  assert.deepStrictEqual([s.parts.of('jira').length, s.tools().calls.filter((c) => c[0] === 'checkAll').length], [3, 2]);
  await s.extension.deactivate();
});

test('a fresh ask joins the plain ask waiting behind the one out and makes it fresh, and Check all waits for it', async () => {
  const s = await pageSetup();
  const slow = [];
  s.parts.answers.teams = () => { const d = deferred(); slow.push(d); return d.promise; };
  const p = await s.open();
  await s.run('setContext', 'chirp.connection', 1);   // a plain ask waits behind the one out
  await settle();
  await p.receive({ type: 'checkAll' });               // Check all's fresh ask joins the one waiting
  await settle();
  assert.deepStrictEqual(s.parts.of('teams'), [[]], 'still the one out');
  slow[0].resolve(answersNow().teams);
  await settle();
  assert.deepStrictEqual(s.parts.of('teams'), [[], [{ fresh: true }]], 'the one that waited, made fresh: one ask, not two');
  assert.strictEqual((await s.stateOf()).checking, true, 'Check all waits for it');
  slow[1].resolve({ rows: [{ id: 'teams', state: 'signedOut', asOf: NOW }] });
  await settle();
  const st = await s.stateOf();
  assert.deepStrictEqual([st.checking, st.rows.find((r) => r.id === 'teams').state], [false, 'signedOut'], 'and ends with its answer');
  await s.time.advance(10 * MIN);
  assert.strictEqual(s.parts.of('teams').length, 2, 'and asks no more');
  await s.extension.deactivate();
});

test('Publish Company File… runs the command, with no arguments of the page, and with every part off', async () => {
  const s = await pageSetup();
  const ran = [];
  assert.strictEqual(typeof s.ui.commands['agenticWorks.publishCompany'], 'function', 'the command it runs is there');
  s.ui.commands['agenticWorks.publishCompany'] = (...a) => { ran.push(a); };
  const p = await s.open();
  assert.deepStrictEqual(ran, [], 'opening the page publishes nothing');
  await p.receive({ type: 'publish', target: '/somewhere/else' });
  assert.deepStrictEqual(ran, [[]]);
  for (const id of ['agents', 'jira', 'teams', 'pullRequests', 'repos']) await setEnabled(s.ui, id, false);
  await p.receive({ type: 'publish' });
  assert.deepStrictEqual(ran, [[], []], 'it needs no part');
});

test('codexLogin runs only while a Codex row is drawn running and Agents runs', async () => {
  const s = await pageSetup();
  const ran = [];
  s.ui.commands['perch.codexLogin'] = (...a) => { ran.push(a); };
  // Agents runs, but its answer throws: the Codex row is drawn not running, with no buttons
  s.parts.answers.agents = () => { throw new Error('perch broke'); };
  const p = await s.open();
  assert.strictEqual((await s.row('codex')).state, 'notRunning');
  await p.receive({ type: 'codexLogin', device: false });
  assert.deepStrictEqual(ran, [], 'no Codex row drawn running: nothing');
  // drawn connected, and Agents not running: as between a part's stop and the page's next state
  s.parts.answers.agents = answersNow().agents;
  await s.run('setContext', 'perch.connection', 1);
  assert.strictEqual((await s.row('codex')).state, 'connected');
  const agents = s.agenticWorks.entry('agents');
  agents.state = 'off';
  try { await p.receive({ type: 'codexLogin', device: true }); } finally { agents.state = 'on'; }
  assert.deepStrictEqual(ran, [], 'Agents not running: nothing');
  // both: it runs
  await p.receive({ type: 'codexLogin', device: true });
  assert.deepStrictEqual(ran, [[{ device: true }]]);
  // Agents switched off: no Codex row at all
  await setEnabled(s.ui, 'agents', false);
  assert.strictEqual(await s.row('codex'), undefined);
  await p.receive({ type: 'codexLogin', device: false });
  assert.deepStrictEqual(ran, [[{ device: true }]], 'no Codex row: nothing');
  await s.extension.deactivate();
});

test('a profile action runs only while its row is drawn', async () => {
  const s = await pageSetup();
  const ran = [];
  s.ui.commands['perch.profileAction'] = (...a) => { ran.push(a); };
  const late = deferred();
  s.parts.answers.agents = () => late.promise;
  const p = await s.open();
  // Agents hasn't answered yet: Claude's place shows today's row, and no profile's is drawn
  assert.deepStrictEqual((await s.stateOf()).rows.map((r) => r.id), ['claude', 'github', 'tools', 'teams', 'jira', 'codex']);
  await p.receive({ type: 'profile', action: 'remove', id: 'p-1' });
  assert.deepStrictEqual(ran, [], 'not before');
  late.resolve(profilesNow());
  const st = await s.stateOf();
  assert.deepStrictEqual([st.rows.map((r) => r.id), st.addAt], [['profile:company', 'profile:p-1', 'profile:p-c', 'github', 'tools', 'teams', 'jira'], 3]);
  // drawn: the page's own Remove runs it, with the profile's id
  const page = livePage(p);
  await page.sync();
  page.button(page.row('profile:p-1'), 'Remove').click();
  await settle();
  assert.deepStrictEqual(ran, [[{ action: 'remove', id: 'p-1' }]], 'once drawn');
  for (const action of ['signIn', 'deviceCode', 'change', 'rename']) await p.receive({ type: 'profile', action, id: 'p-c' });
  assert.deepStrictEqual(ran.slice(1), ['signIn', 'deviceCode', 'change', 'rename'].map((action) => [{ action, id: 'p-c' }]));
  // an action of no row's, an id it didn't draw, or none: nothing
  for (const m of [{ action: 'delete', id: 'p-1' }, { action: 'constructor', id: 'p-1' }, { action: ['remove'], id: 'p-1' }, { id: 'p-1' },
    { action: 'remove', id: 'p-9' }, { action: 'remove', id: 'profile:p-1' }, { action: 'remove', id: 7 }, { action: 'remove' }]) await p.receive({ type: 'profile', ...m });
  assert.strictEqual(ran.length, 5);
  // Add a profile… needs Agents running only, and passes no id on
  await p.receive({ type: 'profile', action: 'add', id: 'p-9' });
  assert.deepStrictEqual(ran.pop(), [{ action: 'add' }]);
  // drawn, and Agents not running (between its stop and the page's next state): nothing, Add neither
  const agents = s.agenticWorks.entry('agents');
  agents.state = 'off';
  try { for (const action of ['remove', 'add']) await p.receive({ type: 'profile', action, id: 'p-1' }); } finally { agents.state = 'on'; }
  assert.strictEqual(ran.length, 5, 'Agents not running');
  // the row gone, its profile removed in another window: nothing
  s.parts.answers.agents = { rows: profilesNow().rows.filter((r) => r.id !== 'profile:p-1') };
  await s.run('setContext', 'perch.connection', 1);
  assert.ok(!(await s.stateOf()).rows.some((r) => r.id === 'profile:p-1'));
  await p.receive({ type: 'profile', action: 'remove', id: 'p-1' });
  assert.strictEqual(ran.length, 5, 'its row gone');
  await s.extension.deactivate();
});

// a group of two of the profiles (note 232), and Agents' answer with it
const groupedNow = () => ({ rows: [...profilesNow().rows, { id: 'profile:p-2', name: 'second', vendor: 'claude', way: 'signIn', state: 'connected' }],
  groups: [{ key: 'personal', name: 'personal', ids: ['profile:p-1', 'profile:p-2'] }] });
// that answer, with the Due date of the group's first account on or off
const dueNow = (answer, on) => ({ ...answer, rows: answer.rows.map((r) => (r.id === 'profile:p-1' ? { ...r, due: { on, resets: 'Monday 9:00 PM' } } : r.id === 'profile:p-2' ? { ...r, due: { on: false, resets: '' } } : r)) });

// the groups, each as [name, whether its first account's Due date is on], of every state posted to panel `p` after its first `had` messages
const statesSince = (p, had) => p.posted.slice(had).filter((m) => m.type === 'state').map((m) => m.state.groups.map((g) => [g.name, m.state.rows.find((r) => r.id === g.ids[0]).due.on]));

// a page with the group drawn, whose command changes what Agents answers from then on. `hold()`: the next ask of Agents
// is left open, `asked` once made, with `was`, what it would have answered then
async function groupPage() {
  const s = await pageSetup();
  let kept = dueNow(groupedNow(), false);
  const held = [];
  s.parts.answers.agents = () => { const h = held.shift(); if (!h) return kept; h.was = kept; h.asked = true; return h.promise; };
  s.ui.commands['perch.groupAction'] = (o) => {
    kept = o.action === 'due' ? dueNow(kept, o.on) : { ...kept, groups: [{ ...kept.groups[0], key: 'home', name: 'Home' }] };
  };
  const p = await s.open();
  await settle();
  const hold = () => { const h = deferred(); held.push(h); return h; };
  const send = async (m) => { p.receive({ type: 'groupAction', group: 'personal', ...m }); await settle(); };
  return { s, p, hold, send };
}

test("an account's kept Due date and its group's name show as its command ends, with a Check all still out (note 232)", async () => {
  const { s, p, hold, send } = await groupPage();
  const fresh = hold();
  p.receive({ type: 'checkAll' });
  await settle();
  assert.ok(fresh.asked, 'the fresh ask is out');
  let had = p.posted.length;
  await send({ action: 'due', id: 'p-1', on: true });
  assert.deepStrictEqual(statesSince(p, had), [[['personal', true]]], 'Due date, once');
  had = p.posted.length;
  await send({ action: 'rename' });
  assert.deepStrictEqual(statesSince(p, had), [[['Home', true]]], 'the name, once');
  // the ask begun before answers as things were then: not kept, and asked again in its place
  had = p.posted.length;
  const asks = s.parts.of('agents').length;
  fresh.resolve(fresh.was);
  await settle();
  const after = statesSince(p, had);
  assert.ok(after.length && after.every((x) => x.length === 1 && x[0][0] === 'Home' && x[0][1] === true), JSON.stringify(after));
  assert.strictEqual(s.parts.of('agents').length, asks + 1, "Check all's answer was dropped, so it is asked again");
  // nor is it kept when the ask after the command failed, and so brought nothing newer
  const again = hold(), after2 = hold();
  p.receive({ type: 'checkAll' });
  await settle();
  p.receive({ type: 'groupAction', group: 'home', action: 'due', id: 'p-1', on: false });
  await settle();
  assert.ok(again.asked && after2.asked);
  after2.resolve(Promise.reject(new Error('no answer')));
  await settle();
  had = p.posted.length;
  again.resolve(again.was);
  await settle();
  assert.deepStrictEqual(statesSince(p, had).pop(), [['Home', false]], 'asked once more, and that is kept');
  await s.extension.deactivate();
});

test("nothing old is sent while the group's new answer is out, and one that fails or is slow is asked for again", async () => {
  const { s, p, hold, send } = await groupPage();
  // a plain ask begun before the command, ending while the one after it is out
  const before = hold(), after = hold();
  await s.run('setContext', 'perch.connection', 1);
  await settle();
  let had = p.posted.length;
  await send({ action: 'due', id: 'p-1', on: true });
  assert.ok(before.asked && after.asked);
  before.resolve(before.was);
  await settle();
  assert.deepStrictEqual(statesSince(p, had), [], 'nothing until the new answer');
  const asks = s.parts.of('agents').length;
  after.resolve(after.was);
  await settle();
  assert.deepStrictEqual([statesSince(p, had), s.parts.of('agents').length], [[[['personal', true]]], asks], 'kept: nothing more to ask');
  // one that fails, said in the output, or answers with no rows: the last answer, once, and Agents is asked again
  let week = true;
  for (const [answer, more] of [[Promise.reject(new Error('no answer')), 1], [{}, 0]]) {
    const failing = hold(), again = hold(), n = s.parts.of('agents').length, lines = s.ui.out.length;
    answer.catch?.(() => {});
    had = p.posted.length;
    await send({ action: 'due', id: 'p-1', on: !week });
    failing.resolve(answer);
    await settle();
    assert.deepStrictEqual([statesSince(p, had), s.parts.of('agents').length, s.ui.out.length], [[[['personal', week]]], n + 2, lines + more]);
    again.resolve(again.was);
    await settle();
    week = !week;
    assert.deepStrictEqual(statesSince(p, had).pop(), [['personal', week]], 'what was kept shows');
  }
  assert.ok(s.ui.out.includes('Connections: perch.connectionState: no answer'));
  // one that is slow: after 2 s the same, and what it answers then is dropped
  const slow = hold(), again = hold();
  had = p.posted.length;
  await send({ action: 'due', id: 'p-1', on: false });
  await s.time.advance(1999);
  assert.deepStrictEqual(statesSince(p, had), []);
  await s.time.advance(1);
  assert.deepStrictEqual(statesSince(p, had), [[['personal', true]]]);
  assert.ok(again.asked, 'asked again');
  again.resolve(again.was);
  await settle();
  assert.deepStrictEqual(statesSince(p, had).pop(), [['personal', false]]);
  had = p.posted.length;
  slow.resolve(dueNow(groupedNow(), false));
  await settle();
  assert.deepStrictEqual(statesSince(p, had), []);
  // changed again elsewhere, and asked for and answered while the one after a command is out: that one is older, and
  // doesn't take the newer one's place
  const older = hold();
  await send({ action: 'due', id: 'p-1', on: true });
  assert.ok(older.asked);
  s.ui.commands['perch.groupAction']({ action: 'rename' });
  await s.run('setContext', 'perch.connection', 1);
  await settle();
  older.resolve(older.was);
  await settle();
  assert.deepStrictEqual(statesSince(p, had).pop(), [['Home', true]]);
  await s.extension.deactivate();
});

test('a group action runs only for a group the page drew, and the state is sent again after it', async () => {
  const s = await pageSetup();
  const ran = [];
  let fail = false;
  s.ui.commands['perch.groupAction'] = (...a) => { ran.push(a); if (fail) throw new Error('boom'); };
  const late = deferred();
  s.parts.answers.agents = () => late.promise;
  const p = await s.open();
  const send = (m) => p.receive({ type: 'groupAction', group: 'personal', ...m });
  await send({ action: 'remove' });
  assert.deepStrictEqual(ran, [], 'not before it is drawn');
  late.resolve(dueNow(groupedNow(), false));
  s.parts.answers.agents = dueNow(groupedNow(), false);
  let st = await s.stateOf();
  assert.deepStrictEqual([st.groups, st.rows.map((r) => r.id).slice(0, 4)], [[{ key: 'personal', name: 'personal', ids: ['profile:p-1', 'profile:p-2'] }], ['profile:company', 'profile:p-1', 'profile:p-2', 'profile:p-c']]);
  // the page itself draws the box, and its buttons and its accounts' switches run the command
  const page = livePage(p);
  await page.sync();
  assert.strictEqual(page.d.querySelector('.group h3').textContent, 'personal');
  page.button(page.d.querySelector('.group'), 'Rename').click();
  page.d.querySelector('.group [data-id="profile:p-2"] button.sw').click();
  await settle();
  await send({ action: 'remove', id: 'p-1', on: true, extra: 1 });
  await send({ action: 'due', id: 'p-1', on: false });
  const drawn = { group: 'personal', name: 'personal' };   // the key, and the drawn name for the words
  assert.deepStrictEqual(ran, [[{ action: 'rename', ...drawn }], [{ action: 'due', ...drawn, id: 'p-2', on: true }], [{ action: 'remove', ...drawn }], [{ action: 'due', ...drawn, id: 'p-1', on: false }]]);
  ran.length = 0;
  for (const m of [{ action: 'delete' }, { action: 'constructor' }, { action: ['remove'] }, {}, { action: 'remove', group: 'work' }, { action: 'remove', group: 7 }, { action: 'remove', group: undefined },
    { action: 'due' }, { action: 'due', id: 'p-1' }, { action: 'due', id: 'p-1', on: 1 }, { action: 'due', on: true }, { action: 'due', id: 'p-c', on: true }, { action: 'due', id: 'profile:p-1', on: true }, { action: 'due', id: 7, on: true }]) await send(m);
  assert.deepStrictEqual(ran, [], 'none for a group not drawn, an unknown action, or a Due date of no account of it, or with no choice');
  // sent again, whatever came of the command, with what is kept by then
  for (const failing of [false, true]) {
    fail = failing;
    const had = p.posted.length;
    s.parts.answers.agents = dueNow(groupedNow(), !failing);
    await send({ action: 'due', id: 'p-1', on: !failing });
    await settle();
    assert.deepStrictEqual(statesSince(p, had), [[['personal', !failing]]], failing ? 'after one that threw' : 'after it');
  }
  assert.ok(s.ui.out.includes('Connections: groupAction: boom'), 'and the throw is logged');
  ran.length = 0; fail = false;
  // Agents not running: nothing
  const agents = s.agenticWorks.entry('agents');
  agents.state = 'off';
  try { await send({ action: 'remove' }); } finally { agents.state = 'on'; }
  assert.deepStrictEqual(ran, [], 'Agents not running');
  // the group gone
  s.parts.answers.agents = profilesNow();
  await s.run('setContext', 'perch.connection', 1);
  st = await s.stateOf();
  assert.deepStrictEqual(st.groups, []);
  await send({ action: 'remove' });
  assert.deepStrictEqual(ran, [], 'not drawn any more');
  await s.extension.deactivate();
});

test("a view's link to a profile's row opens the page at it, once Agents' answer draws it (R62)", async () => {
  const s = await pageSetup();
  const late = deferred();
  s.parts.answers.agents = () => late.promise;
  // the Sessions view's Connections button, the page closed: picked, though Agents has yet to answer (a connected row,
  // which only the pick opens)
  const p = await s.open({ row: 'profile:p-c' });
  const page = livePage(p);
  await page.sync();
  let st = await s.stateOf();
  assert.deepStrictEqual([st.pick, st.pickSeq, st.rows.some((r) => r.id === 'profile:p-c')], ['profile:p-c', 1, false]);
  late.resolve(profilesNow());
  await page.sync();
  assert.deepStrictEqual([page.row('profile:p-c').classList.contains('open'), page.details()], [true, 'codex'], 'drawn once it comes: open, and its details shown');
  // the page open: a profile's row it draws
  await s.open({ row: 'profile:company' });
  st = await s.stateOf();
  assert.deepStrictEqual([st.pick, st.pickSeq, p.revealed], ['profile:company', 2, 1]);
  await page.sync();
  assert.deepStrictEqual([page.row('profile:company').classList.contains('open'), page.details()], [true, 'Acme']);
  // one it doesn't draw, while no answer of Agents' is to come: forward, the pick left as it was
  for (const row of ['profile:p-9', 'profile:', 'profile']) await s.open({ row });
  st = await s.stateOf();
  assert.deepStrictEqual([st.pick, st.pickSeq, p.revealed], ['profile:company', 2, 4]);
  // a profile added, and Agents' answer still out: picked, drawn once it comes
  const later = deferred();
  s.parts.answers.agents = () => later.promise;
  await s.run('setContext', 'perch.connection', 1);
  await s.open({ row: 'profile:p-2' });
  st = await s.stateOf();
  assert.deepStrictEqual([st.pick, st.pickSeq], ['profile:p-2', 3]);
  const added = profilesNow();
  added.rows.push({ id: 'profile:p-2', name: 'Work', vendor: 'claude', way: 'apiKey', company: false, walkthrough: false, removable: true, state: 'connected', who: 'your Anthropic API key', asOf: NOW });
  later.resolve(added);
  await page.sync();
  assert.deepStrictEqual([page.row('profile:p-2').classList.contains('open'), page.details()], [true, 'Work']);
  // Agents off: no profile's row to pick
  await setEnabled(s.ui, 'agents', false);
  await s.open({ row: 'profile:p-1' });
  st = await s.stateOf();
  assert.deepStrictEqual([st.pick, st.pickSeq], ['profile:p-2', 3]);
  await s.extension.deactivate();
});

test("Connect Claude's messages are taken while the walkthrough's row is drawn, and with none marked not at all (R64)", async () => {
  const s = await pageSetup();
  const asked = [];
  s.ui.commands['perch.connectClaude.request'] = (req) => { asked.push(req.type); return []; };
  s.parts.answers.agents = profilesNow();
  const p = await s.open();
  const request = { type: 'agents', request: { type: 'gatewayReady' } };
  await p.receive(request);
  assert.deepStrictEqual(asked, [], "no profile is the walkthrough's: no row has its control");
  const marked = profilesNow();
  marked.rows[0].walkthrough = true;
  s.parts.answers.agents = marked;
  await s.run('setContext', 'perch.connection', 1);
  await settle();
  await p.receive(request);
  assert.deepStrictEqual(asked, ['gatewayReady'], "the walkthrough's row drawn");
  // an older Agents part's claude row has it, as before
  s.parts.answers.agents = answersNow().agents;
  await s.run('setContext', 'perch.connection', 2);
  await settle();
  await p.receive(request);
  assert.deepStrictEqual(asked, ['gatewayReady', 'gatewayReady']);
  await s.extension.deactivate();
});

test("Agents running with no profile yet: ＋ Add a profile… stands alone in Claude's place", async () => {
  const s = await pageSetup();
  const ran = [];
  s.ui.commands['perch.profileAction'] = (...a) => { ran.push(a); };
  const late = deferred();
  s.parts.answers.agents = () => late.promise;
  const p = await s.open();
  const page = livePage(p);
  await page.sync();
  let st = await s.stateOf();
  assert.deepStrictEqual([st.rows.map((r) => r.id), st.addAt, page.list()], [['claude', 'github', 'tools', 'teams', 'jira', 'codex'], null,
    ['claude', 'github', 'tools', 'teams', 'jira', 'codex']], "not answered yet: today's rows, and no Add");
  // Agents answers: it has no profile
  late.resolve({ rows: [] });
  await page.sync();
  st = await s.stateOf();
  assert.deepStrictEqual([st.rows.map((r) => r.id), st.addAt], [['github', 'tools', 'teams', 'jira'], 0], "no row in Claude's place or Codex's");
  assert.deepStrictEqual(page.list(), ['＋ Add a profile…', 'github', 'tools', 'teams', 'jira'], "Add in Claude's place, first");
  page.button(page.d.body, '＋ Add a profile…').click();
  await settle();
  assert.deepStrictEqual(ran, [[{ action: 'add' }]]);
  await s.extension.deactivate();
});

test("a select or githubAccount for something it didn't draw, or a link, does nothing", async () => {
  const s = await pageSetup();
  const ran = [];
  for (const id of ['gannet.signIn', 'perch.codexLogin']) s.ui.commands[id] = (...a) => { ran.push([id, ...a]); };
  const p = await s.open();
  const before = await s.stateOf();
  assert.deepStrictEqual(before.rows.find((r) => r.id === 'github').accounts.map((a) => `${a.login} · ${a.via}`), ['lee · gh', 'mina · vscode']);
  const sent = p.posted.length;
  for (const m of [
    { type: 'select', row: 'gcloud' }, { type: 'select', row: 7 }, { type: 'select' },
    { type: 'githubAccount', login: 'mina', via: 'gh' }, { type: 'githubAccount', login: 'lee', via: 'vscode' },
    { type: 'githubAccount', login: 'lee', via: 'ssh' }, { type: 'githubAccount', login: 'eve', via: 'gh' },
    { type: 'githubAccount', login: ['lee'], via: 'gh' }, { type: 'githubAccount' },
    ...['http://acme.example', 'command:workbench.action.reloadWindow', 'file:///etc/passwd', 'javascript:alert(1)', 'vscode://x', '/relative', '', 7, null].map((url) => ({ type: 'openLink', url })),
    { type: 'openLink' },
  ]) await p.receive(m);
  await settle();
  assert.deepStrictEqual([ran, s.gh.calls.length, s.ui.opened, s.agenticWorks.github, p.posted.length], [[], 0, [], null, sent], 'nothing run, opened, signed in or sent');
  // what it drew
  await p.receive({ type: 'select', row: 'teams' });
  await p.receive({ type: 'githubAccount', login: 'mina', via: 'vscode' });
  assert.deepStrictEqual(ran, [['gannet.signIn']], "a VS Code account: Repos' sign-in");
  await p.receive({ type: 'githubAccount', login: 'lee', via: 'gh' });
  await settle();
  assert.deepStrictEqual(s.gh.calls.map((c) => c.args), [LOGIN_ARGS], "a gh account: Agentic Works' GitHub sign-in");
  assert.strictEqual((await s.stateOf()).controls.github.running, true, 'its control shows it running');
  s.gh.calls[0].child.err('error: failed to authenticate via web browser: access_denied\n');
  s.gh.calls[0].child.exit(1);
  await settle();
  assert.deepStrictEqual([(await s.stateOf()).controls.github.running, (await s.stateOf()).controls.github.note],
    [false, "GitHub's sign-in didn't finish: error: failed to authenticate via web browser: access_denied"], 'and how it went');
  // a link on the page is VS Code's to open (2026-12-05): the host opens none the page names, https or not
  await p.receive({ type: 'openLink', url: 'https://acme.atlassian.net' });
  assert.deepStrictEqual(s.ui.opened, []);
  await p.receive({ type: 'codexLogin', device: true });
  await p.receive({ type: 'codexLogin', device: 'yes' });
  await p.receive({ type: 'codexLogin' });
  assert.deepStrictEqual(ran.slice(1), [['perch.codexLogin', { device: true }], ['perch.codexLogin', { device: false }], ['perch.codexLogin', { device: false }]]);
  await s.extension.deactivate();
});

test("a sign-in control's message is taken only while its row is drawn, and one of a flow that runs whenever it runs (call 35)", async () => {
  const s = await pageSetup({ config: { 'agenticWorks.pullRequests.enabled': false, 'agenticWorks.repos.enabled': false } });
  const ran = [];
  for (const id of ['perch.connectClaude.request', 'jay.signInWith', 'jay.signIn', 'jay.refresh', 'chirp.signIn', 'chirp.refresh', 'chirp.copyCode', 'chirp.cancelSignIn']) {
    s.ui.commands[id] = (...a) => { ran.push(id); return id === 'perch.connectClaude.request' ? [] : undefined; };
  }
  for (const part of ['agents', 'teams', 'jira']) s.parts.answers[part] = () => { throw new Error(`${part} broke`); };
  const p = await s.open();
  const st = await s.stateOf();
  assert.deepStrictEqual(st.rows.filter((r) => r.id !== 'tools').map((r) => [r.id, r.state]), [['claude', 'notRunning'], ['teams', 'notRunning'], ['jira', 'notRunning'], ['codex', 'notRunning']],
    'no GitHub row (Pull Requests and Repos off), and the others drawn not running');
  // every message of the sign-in controls, for rows it didn't draw (or drew with no controls)
  const messages = {
    agents: { type: 'agents', request: { type: 'gatewaySave', baseUrl: '', token: 'sk-typed', models: {}, force: false } },
    jiraForm: { type: 'jiraForm', site: 'https://acme.atlassian.net', email: 'lee@acme.example', token: 'tok-typed' },
    jiraSignIn: { type: 'jiraSignIn' }, github: { type: 'github' }, githubCopyCode: { type: 'githubCopyCode' }, githubOpenPage: { type: 'githubOpenPage' },
    githubCancel: { type: 'githubCancel' }, teamsSignIn: { type: 'teamsSignIn' }, teamsCopyCode: { type: 'teamsCopyCode' }, teamsCancel: { type: 'teamsCancel' },
  };
  assert.deepStrictEqual(Object.keys(messages).sort(), [...HANDLED].sort(), 'each of them');
  const sent = p.posted.length;
  for (const m of Object.values(messages)) await p.receive(m);
  await s.time.advance(5000);
  assert.deepStrictEqual([ran, s.gh.calls.length, s.toolCalls('connect'), s.ui.opened, p.posted.length], [[], 0, [], [], sent], 'nothing run, signed in, opened or sent');
  // a flow that runs, its row not drawn: its code and its Cancel are taken, so it can always be stopped
  s.agenticWorks.startGithubSignIn();
  await settle();
  const gh = s.gh.calls[0].child;
  gh.out(CODE_TEXT);
  await settle();
  await p.receive({ type: 'githubCopyCode' });
  assert.deepStrictEqual([s.ui.clipboard, s.ui.opened], [['AB12-CD34'], ['https://github.com/login/device']], "GitHub's Copy code & open");
  await p.receive({ type: 'githubCancel' });
  await settle();
  assert.strictEqual(gh.killed, true, "GitHub's Cancel");
  s.ui.commands['chirp.signInCode'] = async () => ({ userCode: 'K7Q4-M2XP', verificationUri: 'https://microsoft.com/devicelogin' });
  await s.run('setContext', 'chirp.signInCodeWaiting', true);
  await settle();
  await p.receive({ type: 'teamsCopyCode' });
  await p.receive({ type: 'teamsCancel' });
  await p.receive({ type: 'teamsSignIn' });
  assert.deepStrictEqual(ran, ['chirp.copyCode', 'chirp.cancelSignIn'], "Teams' Copy code & open and Cancel while its code waits; not a new sign-in");
  await s.extension.deactivate();
  // with its row drawn, a message is taken as before: GitHub's Sign In runs gh
  const d = await pageSetup();
  const q = await d.open();
  assert.ok((await d.row('github')).state === 'connected');
  await q.receive({ type: 'github' });
  await settle();
  assert.deepStrictEqual(d.gh.calls.map((c) => c.args), [LOGIN_ARGS], "GitHub's row drawn: its Sign In runs gh");
  await d.extension.deactivate();
});

test("Get a key's Cancel is taken while a key is being fetched, though Claude's row no longer is drawn", async () => {
  const s = await pageSetup({ company: { ...ACME, gateway: { ...ACME.gateway, keyCommand: ['/opt/acme/acme-get-key'] } } });
  const asked = [];
  const key = deferred();
  // (keyStatus, the page's own poll of the helper while it runs, is not the user's)
  s.ui.commands['perch.connectClaude.request'] = (req) => { if (req.type !== 'keyStatus') asked.push(req.type); return req.type === 'getKey' ? key.promise : []; };
  const p = await s.open();
  const getting = p.receive({ type: 'agents', request: { type: 'getKey' } });
  await settle();
  assert.strictEqual((await s.stateOf()).controls.claude.keyRunning, true);
  s.parts.answers.agents = () => { throw new Error('perch broke'); };
  await s.run('setContext', 'perch.connection', 1);
  assert.strictEqual((await s.row('claude')).state, 'notRunning');
  await p.receive({ type: 'agents', request: { type: 'gatewaySave', baseUrl: '', token: 'sk-typed', models: {}, force: false } });
  await p.receive({ type: 'agents', request: { type: 'cancelKey' } });
  assert.deepStrictEqual(asked, ['getKey', 'cancelKey'], 'its Cancel, and nothing else of the form');
  key.resolve([]);
  await getting;
  await s.extension.deactivate();
});

test("Jira's Sign In with a token file refreshes first, then signs in with the tool 5 s later, if still signed out", async () => {
  const s = await pageSetup({ config: { 'jira.signIn.tokenFile': TOKEN_FILE } });
  const ran = [];
  for (const id of ['jay.refresh', 'jay.signIn']) s.ui.commands[id] = () => { ran.push(id); };
  const p = await s.open();
  const t = s.tools();
  let st = await s.stateOf();
  assert.strictEqual(st.controls.jira.rowId, '', "the tool keeps Jira's token file, and Jira's control shows its own Sign In");
  assert.strictEqual(st.rows.find((r) => r.id === 'jira').details.does, "Refreshes Jira, then runs Acme 365's sign-in if Jira is still signed out.");
  t.set('acme365', { state: 'connected', checkedAt: NOW });   // the tool's check passes; Jira is signed out all the same
  await p.receive({ type: 'jiraSignIn' });
  assert.deepStrictEqual(ran, ['jay.refresh'], "Jira's own refresh first");
  await s.time.advance(4999);
  assert.deepStrictEqual(s.toolCalls('connect'), [], 'not yet');
  await s.time.advance(1);
  assert.deepStrictEqual(s.toolCalls('connect'), [['connectMcpTool', 'acme365']], "5 s on, still signed out: the tool's sign-in, though its check passed");
  const revealed = p.revealed;
  t.onPrompt();
  assert.strictEqual(p.revealed, revealed + 1, "the tool's prompt brings the page forward");
  // pressed twice, and signed in by the refresh: one refresh, and no tool sign-in
  await p.receive({ type: 'jiraSignIn' });
  await p.receive({ type: 'jiraSignIn' });
  await s.run('setContext', 'jay.signedIn', true);
  await s.time.advance(5000);
  assert.deepStrictEqual([ran, s.toolCalls('connect').length], [['jay.refresh', 'jay.refresh'], 1]);
  // signed out again, and the refresh fails: logged as the page's, and the tool's sign-in still follows
  await s.run('setContext', 'jay.signedIn', false);
  s.ui.commands['jay.refresh'] = () => { throw new Error('jay is offline'); };
  await p.receive({ type: 'jiraSignIn' });
  assert.ok(s.ui.out.includes('Connections: jiraSignIn: jay is offline'), 'logged as the Connections page');
  await s.time.advance(5000);
  assert.strictEqual(s.toolCalls('connect').length, 2);
  await s.extension.deactivate();
  // Teams the same way, with its own refresh, and its words
  const m = await pageSetup({ config: { 'teams.signIn.tokenFile': TOKEN_FILE } });
  const teamsRan = [];
  for (const id of ['chirp.refresh', 'chirp.signIn']) m.ui.commands[id] = (...a) => { teamsRan.push([id, ...a]); };
  const q = await m.open();
  assert.strictEqual((await m.row('teams')).details.does, "Refreshes Teams, then runs Acme 365's sign-in if Teams is still signed out. Teams comes back once it has written its file.");
  await q.receive({ type: 'teamsSignIn' });
  await m.time.advance(5000);
  assert.deepStrictEqual([teamsRan, m.toolCalls('connect')], [[['chirp.refresh', { signIn: true }]], [['connectMcpTool', 'acme365']]], 'its refresh clears a Sign Out made in its view first');
  await m.extension.deactivate();
  // no token file: the page's Sign In is Get started's, the part's own sign-in at once
  const n = await pageSetup();
  const own = [];
  for (const id of ['jay.refresh', 'jay.signIn']) n.ui.commands[id] = () => { own.push(id); };
  const r = await n.open();
  await r.receive({ type: 'jiraSignIn' });
  await n.time.advance(5000);
  assert.deepStrictEqual([own, n.toolCalls('connect')], [['jay.signIn'], []]);
  await n.extension.deactivate();
});

test("a part whose sign-in is kept in VS Code's storage says so, as its keeper has it each time the rows are made (note 140)", async () => {
  const OTHER = '/home/lee/.acme-tickets.json', asked = [], kept = new Set([TOKEN_FILE]);
  const keepSignIns = () => ({ begin() {}, settingChanged() {}, stop: async () => {}, service: { keptHere: (file) => { asked.push(file); return kept.has(file); } } });
  const tickets = { id: 'acmeTickets', name: 'Acme Tickets', about: 'the tickets', register: { type: 'stdio', command: '/opt/acme/tickets-mcp' },
    connect: { kind: 'command', command: ['/opt/acme/tickets-login'], doneWhen: { file: OTHER } } };
  const s = await pageSetup({ company: { ...ACME, mcpServers: [tickets, ...ACME.mcpServers] }, config: { 'jira.signIn.tokenFile': TOKEN_FILE }, keepSignIns });
  assert.deepStrictEqual(asked, [], 'nobody asks before the page is opened');
  await s.open();
  const line = async () => (await s.row('jira')).details.kept;
  assert.strictEqual(await line(), "Kept in VS Code's storage; the file has the next hour's token at most.");
  assert.deepStrictEqual([...new Set(asked)], [OTHER, TOKEN_FILE], "each tool's file, and none for the tool that has none");
  kept.clear();   // put back into its file: the page says so the next time it is drawn
  s.tools().set('acmeDocs', { state: 'connected', checkedAt: NOW });
  assert.strictEqual(await line(), undefined);
  await s.extension.deactivate();
});

test("with a tools row keeping their token files, Teams and Jira show their own Sign In on the page; Get started has the tool's step", async () => {
  const s = await pageSetup({ config: { 'teams.signIn.tokenFile': TOKEN_FILE, 'jira.signIn.tokenFile': TOKEN_FILE } });
  const ran = [];
  for (const id of ['chirp.refresh', 'jay.refresh', 'chirp.signIn', 'jay.signIn']) s.ui.commands[id] = () => { ran.push(id); };
  s.parts.answers.teams = { rows: [{ id: 'teams', state: 'signedOut', asOf: NOW }] };
  s.parts.answers.jira = { rows: [{ id: 'jira', state: 'signedOut', asOf: NOW }] };
  const panel = await s.open();
  const st = await s.stateOf();
  assert.deepStrictEqual([st.controls.teams.rowId, st.controls.jira.rowId], ['', ''], 'no tools row in their controls');
  // the page itself: each shows its own Sign In, and the tool's Connect stays in the tools row
  const page = livePage(panel);
  await page.sync();
  for (const id of ['teams', 'jira']) assert.strictEqual(page.row(id).querySelectorAll('.tool').length, 0, `no tool's row in ${id}'s`);
  assert.ok(page.button(page.row('tools'), 'Connect'), "the tool's own Connect, in the tools row");
  page.button(page.row('teams'), 'Sign In to Teams').click();
  await settle();
  assert.deepStrictEqual([ran, s.toolCalls('connect')], [['chirp.refresh'], []], "Teams' Sign In: its refresh first");
  await s.time.advance(5000);
  assert.deepStrictEqual(s.toolCalls('connect'), [['connectMcpTool', 'acme365']], "5 s on, still signed out: the tool's sign-in");
  page.button(page.row('jira'), 'Sign In').click();
  await settle();
  assert.deepStrictEqual(ran, ['chirp.refresh', 'jay.refresh'], "Jira's: its refresh first");
  await s.time.advance(5000);
  assert.deepStrictEqual(s.toolCalls('connect'), [['connectMcpTool', 'acme365'], ['connectMcpTool', 'acme365']], 'then the tool\'s');
  page.button(page.row('tools'), 'Connect').click();
  await settle();
  assert.strictEqual(s.toolCalls('connect').length, 3, "the tools row's Connect signs the tool in at once");
  // Get started, in the same window: the tool's step stands for both, and their controls would still show its row
  await s.run('agenticWorks.getStarted');
  const getStarted = s.ui.panels.find((x) => x.viewType === 'agenticWorks.getStarted');
  await getStarted.receive({ type: 'ready' });
  await settle();
  const gs = getStarted.posted.filter((m) => m.type === 'state').pop().state;
  assert.deepStrictEqual(gs.steps.map((x) => x.id).filter((id) => ['tool:acme365', 'teams', 'jira'].includes(id)), ['tool:acme365']);
  assert.deepStrictEqual([gs.teams.rowId, gs.jira.rowId], ['acme365', 'acme365']);
  await s.extension.deactivate();
});

// The rows come in Get started's order (note 110, call 25), read from the two pages of one window: Get started's
// steps, kept to the ids both have, are the rows' ids in the same order. With a company file that names every step
// (its email, its sign-in profile, its tools), both have claude, github, tools, teams and jira (note 821 moved GitHub
// after Claude on both); without one, claude, teams, jira and github. The company's tools are one row, `tools`, here,
// and a step each there (Sean, 2026-12-24)
test("the rows' order is Get started's, on the ids both have, with a company file and without", async () => {
  const BOTH = ['claude', 'github', 'tools', 'teams', 'jira'];
  const both = (ids) => ids.map((id) => (id.startsWith('tool:') ? 'tools' : id)).filter((id, i, all) => BOTH.includes(id) && all[i - 1] !== id);
  const EVERY_STEP = { ...ACME, email: { domain: 'acme.example' }, signIn: { name: 'Claude Enterprise' } };
  for (const [company, ids] of [[EVERY_STEP, BOTH], [null, ['claude', 'teams', 'jira', 'github']]]) {
    const s = await pageSetup({ company });
    const rows = (await s.stateOf(await s.open())).rows.map((r) => r.id);
    await s.run('agenticWorks.getStarted');
    const getStarted = s.ui.panels.find((x) => x.viewType === 'agenticWorks.getStarted');
    await getStarted.receive({ type: 'ready' });
    await settle();
    const steps = getStarted.posted.filter((m) => m.type === 'state').pop().state.steps.map((x) => x.id);
    const which = company ? 'a company file' : 'none';
    assert.deepStrictEqual(both(steps), ids, `${which}: Get started's steps`);
    assert.deepStrictEqual(both(rows), both(steps), `${which}: the rows in Get started's order`);
    await s.extension.deactivate();
  }
});

test('once closed, the page asks nothing', async () => {
  const s = await pageSetup();
  const out = [];
  s.parts.answers.teams = () => { const d = deferred(); out.push(d); return d.promise; };
  const p = await s.open();
  await s.run('setContext', 'chirp.connection', 1);   // one more waits behind the one out
  await settle();
  p.dispose();
  const asked = s.parts.asks.length;
  out[0].resolve(answersNow().teams);
  await settle();
  for (const key of CONNECTION_KEYS) await s.run('setContext', key, 9);   // the parts' signals
  s.tools().set('acme365', { state: 'connected', checkedAt: NOW });       // a tools row changes
  await setEnabled(s.ui, 'jira', false);                                   // a part stops, and starts
  await setEnabled(s.ui, 'jira', true);
  p.setActive(true);
  await p.receive({ type: 'checkAll' });
  await s.time.advance(10 * MIN);
  assert.deepStrictEqual([s.parts.asks.length, out.length], [asked, 1], 'nothing asked, not even the ask that waited');
  // opened again: every part asked
  await s.open();
  assert.strictEqual(s.parts.asks.length, asked + 5);
  await s.extension.deactivate();
});

test('a Teams code waiting from the Teams view shows on the page', async () => {
  const s = await pageSetup({ company: null });
  const CODE = { userCode: 'K7Q4-M2XP', verificationUri: 'https://microsoft.com/devicelogin' };
  const copied = [];
  s.ui.commands['chirp.signInCode'] = async () => ({ ...CODE });
  s.ui.commands['chirp.copyCode'] = async () => { copied.push('copied'); };
  // the Teams view's own sign-in waits on a code before the page is opened
  await s.run('setContext', 'chirp.signInCodeWaiting', true);
  await settle();
  const p = await s.open();
  assert.deepStrictEqual((await s.stateOf()).controls.teams.code, CODE);
  await p.receive({ type: 'teamsCopyCode' });
  assert.deepStrictEqual(copied, ['copied'], "Copy code & open is Teams' own");
  await s.run('setContext', 'chirp.signedIn', true);
  await s.run('setContext', 'chirp.signInCodeWaiting', false);
  assert.strictEqual((await s.stateOf()).controls.teams.code, null, 'signed in: the code goes');
  // another started from the view while the page is open
  await s.run('setContext', 'chirp.signedIn', false);
  await s.run('setContext', 'chirp.signInCodeWaiting', true);
  assert.deepStrictEqual((await s.stateOf()).controls.teams.code, CODE);
  assert.ok(!s.ui.out.some((l) => l.includes(CODE.userCode)), 'the code is never logged');
  await s.extension.deactivate();
});

test('closed while a Teams sign-in waits, and opened again, the row still waits, with its code', async () => {
  const s = await pageSetup({ company: null });
  const CODE = { userCode: 'K7Q4-M2XP', verificationUri: 'https://microsoft.com/devicelogin' };
  const signIns = [];
  let finish;
  s.ui.commands['chirp.signIn'] = (...a) => { signIns.push(a); return new Promise((r) => { finish = r; }); };
  s.ui.commands['chirp.signInCode'] = async () => ({ ...CODE });
  let teamsState = 'signedOut';
  s.parts.answers.teams = () => ({ rows: [{ id: 'teams', state: teamsState, asOf: s.time.now }] });
  const p = await s.open();
  const pending = p.receive({ type: 'teamsSignIn' });
  await settle();
  assert.deepStrictEqual(signIns, [[{ inPlace: true }]], "Teams' own sign-in, in place");
  teamsState = 'waiting';
  await s.run('setContext', 'chirp.signInCodeWaiting', true);
  await s.run('setContext', 'chirp.connection', 1);
  let st = await s.stateOf();
  assert.deepStrictEqual([st.rows.find((r) => r.id === 'teams').line, st.controls.teams.code], ['Waiting for a sign-in', CODE]);
  p.dispose();
  await s.time.advance(MIN);
  const q = await s.open();
  assert.notStrictEqual(q, p, 'a new page');
  st = await s.stateOf(q);
  const teams = st.rows.find((r) => r.id === 'teams');
  assert.deepStrictEqual([teams.state, teams.line, teams.open, st.controls.teams.code], ['waiting', 'Waiting for a sign-in', true, CODE], 'still waiting, with its code');
  // signed in: the row ticks, and the code goes
  teamsState = 'connected';
  await s.run('setContext', 'chirp.signedIn', true);
  await s.run('setContext', 'chirp.signInCodeWaiting', false);
  await s.run('setContext', 'chirp.connection', 2);
  finish();
  await pending;
  st = await s.stateOf(q);
  assert.deepStrictEqual([st.rows.find((r) => r.id === 'teams').state, st.controls.teams.code], ['connected', null]);
  await s.extension.deactivate();
});

test('a part switched on while the page is open is asked; one switched off goes, with its answer', async () => {
  const s = await pageSetup();
  const page = livePage(await s.open());
  const accounts = async () => (await s.row('github')).accounts.map((a) => `${a.login} · ${a.via}`);
  assert.deepStrictEqual(await accounts(), ['lee · gh', 'mina · vscode']);
  await setEnabled(s.ui, 'repos', false);
  assert.deepStrictEqual(await accounts(), ['lee · gh'], 'Repos off: its account goes with it');
  s.parts.answers.pullRequests = { rows: [{ id: 'github', state: 'signedOut', accounts: [{ login: 'lee', via: 'gh', state: 'signedOut' }], asOf: NOW }] };
  await s.run('setContext', 'kestrel.connection', 1);
  assert.strictEqual((await s.row('github')).details.stopped, 'The Pull Requests list.', 'signed out, and the row is no longer Repos\' too');
  s.parts.answers.pullRequests = answersNow().pullRequests;
  await s.run('setContext', 'kestrel.connection', 2);
  await setEnabled(s.ui, 'repos', true);
  assert.deepStrictEqual([s.parts.of('repos').length, await accounts()], [2, ['lee · gh', 'mina · vscode']], 'on again: asked at once');
  // switched on and still starting: it isn't running until it has started, and is asked then
  await setEnabled(s.ui, 'teams', false);
  assert.strictEqual(await s.row('teams'), undefined, 'off: no row');
  await page.sync();
  assert.strictEqual(page.row('teams'), null, 'none on the page either');
  let started;
  fake.parts.teams = { activate: () => new Promise((r) => { started = r; }) };
  await setEnabled(s.ui, 'teams', true);
  assert.deepStrictEqual([(await s.row('teams')).line, s.parts.of('teams').length], ["Teams isn't running.", 1]);
  started();
  await settle();
  assert.deepStrictEqual([(await s.row('teams')).line, s.parts.of('teams').length], ['Signed in as lee@acme.example', 2]);
  // one that failed to start: turned on, it keeps its row, which isn't running, has no buttons, and is not asked
  await setEnabled(s.ui, 'jira', false);
  fake.parts.jira = { activate: () => { throw new Error('boom'); } };
  await setEnabled(s.ui, 'jira', true);
  const jira = await s.row('jira');
  assert.deepStrictEqual([jira.state, jira.line, s.parts.of('jira').length], ['notRunning', "Jira & Confluence isn't running.", 1]);
  await page.sync();
  assert.deepStrictEqual([!!page.row('jira'), page.row('jira').querySelectorAll('button').length], [true, 0], 'its row, with no buttons');
  await s.extension.deactivate();
});

test("a part's answer reaches the page cut to Row's fields: no token, no time ahead, a reason of 300 characters", async () => {
  const s = await pageSetup();
  s.parts.answers.teams = { token: 'tok-secret-1', rows: [{ id: 'teams', state: 'signedOut', who: 'lee@acme.example', reason: 'x'.repeat(1024 * 1024),
    since: NOW + 60 * MIN, asOf: NOW, token: 'tok-secret-2', extra: 'leak-me', notes: Array.from({ length: 10 }, (_, i) => `note ${i}`) }] };
  s.parts.answers.jira = { rows: [{ id: 'jira', state: 'melted', who: 'lee@acme.example' }] };
  s.parts.answers.agents = 'Claude is fine';
  s.parts.answers.repos = { rows: [{ id: 'github', state: 'connected', accounts: Array.from({ length: 50 }, (_, i) => ({ login: `mina${i}`, via: 'vscode', state: 'connected', key: 'tok-secret-3' })) }] };
  await s.open();
  const st = await s.stateOf();
  const row = (id) => st.rows.find((r) => r.id === id);
  assert.deepStrictEqual([row('teams').line, row('teams').reason.length, row('teams').reason.slice(-2), row('teams').since, row('teams').notes.length], ['Signed out', 300, 'x…', null, 5]);
  assert.strictEqual(row('jira').line, 'Not checked yet', 'a state it does not know');
  assert.strictEqual(row('claude').line, "Agents (Claude Code and Codex) isn't running.", 'an answer with no rows');
  assert.strictEqual(row('github').accounts.length, 20);
  const sent = JSON.stringify(s.page().posted);
  assert.ok(!sent.includes('tok-secret') && !sent.includes('leak-me'), 'nothing else from it reaches the page');
  assert.ok(!JSON.stringify(s.agenticWorks.connections.answers).includes('tok-secret'), 'nor is it kept');
  await s.extension.deactivate();
});

// the company's file (note 822): a row only with agenticWorks.companySource set, first, from what the start found
test("the company file's row shows only with agenticWorks.companySource set, and follows the sync", async () => {
  const none = await pageSetup();
  await none.open();
  assert.ok(!(await none.stateOf()).rows.some((r) => r.id === 'companyFile'), 'no location, no row');
  await none.extension.deactivate();
  const s = await pageSetup({ config: { 'agenticWorks.companySource': 'https://files.example.com/acme.agenticworks?k=1' } });
  s.agenticWorks.companySync = { state: 'pending', version: 2, reason: '', required: '' };
  await s.open();
  let st = await s.stateOf();
  assert.deepStrictEqual(st.rows.map((r) => r.id).slice(0, 2), ['companyFile', 'claude']);
  assert.deepStrictEqual([st.rows[0].state, st.rows[0].line], ['checking', 'checking files.example.com']);
  // the background sync finishing: the page is sent the row again
  s.agenticWorks.companySync = { ...s.agenticWorks.companySync, state: 'updated' };
  s.agenticWorks.connections.send();
  st = await s.stateOf();
  assert.deepStrictEqual([st.rows[0].state, st.rows[0].line], ['connected', 'version 2']);
  await s.extension.deactivate();
});

// the company's short list (note 822): a step left out of Get started has no row here
test('a step in agenticWorks.getStarted.stepsOff has no row on the page', async () => {
  // baseline: with the company's tools (hasTools()) and nothing off, the tools and claude rows are there
  const base = await pageSetup();
  assert.strictEqual(base.agenticWorks.hasTools(), true, 'the tools row can show');
  await base.open();
  assert.deepStrictEqual((await base.stateOf()).rows.map((r) => r.id), ['claude', 'github', 'tools', 'teams', 'jira', 'codex']);
  await base.extension.deactivate();
  // tools alone off: only its row goes
  const t = await pageSetup({ config: { 'agenticWorks.getStarted.stepsOff': ['tools'] } });
  assert.strictEqual(t.agenticWorks.hasTools(), true);
  await t.open();
  assert.deepStrictEqual((await t.stateOf()).rows.map((r) => r.id), ['claude', 'github', 'teams', 'jira', 'codex']);
  await t.extension.deactivate();
  // claude and a step with no row (secrets) off
  const s = await pageSetup({ config: { 'agenticWorks.getStarted.stepsOff': ['tools', 'claude', 'secrets'] } });
  await s.open();
  const st = await s.stateOf();
  assert.deepStrictEqual(st.rows.map((r) => r.id), ['github', 'teams', 'jira', 'codex']);
  await s.extension.deactivate();
});

test('stepsOff() keeps the allowed names of an array, and nothing else', () => {
  const read = (v) => stepsOff({ workspace: { getConfiguration: () => ({ get: () => v }) } });
  assert.deepStrictEqual(read(['tools', 'secrets']), ['tools', 'secrets']);
  assert.deepStrictEqual(read(['tools', 'parts', 'bogus', 7, null]), ['tools'], 'a name outside STEPS_OFF_ALLOWED');
  for (const v of ['tools', 7, {}, null, undefined, true]) assert.deepStrictEqual(read(v), [], `not an array: ${JSON.stringify(v)}`);
});

(async () => {
  let failed = 0;
  for (const { name, fn } of tests) {
    try {
      await fn();
      console.log(`ok - ${name}`);
    } catch (e) {
      failed++;
      console.log(`not ok - ${name}\n${e.stack}`);
    }
  }
  console.log(failed ? `${failed} of ${tests.length} failed` : `connections.test.js passed (${tests.length})`);
  process.exitCode = failed ? 1 : 0;
})();
