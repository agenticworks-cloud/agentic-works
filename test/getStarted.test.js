'use strict';
// Agentic Works' Get started host (src/getStarted.js): the page opened by first start and by Agentic Works: Get Started, its state
// (steps shown, named and ordered from the company file, ticked from the parts' context keys and kept done), and its
// answers to the page's messages through the parts' commands. The fixture, fake parts and fake Tools are
// test/loader.test.js's.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const stub = require('./vscodeStub');
const { fakeSpawn, CODE_TEXT, UNREAD_TEXT } = require('./fakeGh');
const { LOGIN_ARGS, SETUP_GIT_ARGS } = require('../src/githubSignIn');

const src = path.join(__dirname, '..', 'src');
const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const temps = [];
process.on('exit', () => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const FOLDERS = { agents: ['agents', 'Agents (Claude Code and Codex)'], jira: ['jira', 'Jira & Confluence'], 'pull-requests': ['pullRequests', 'PRs'], repos: ['repos', 'Repos'], teams: ['teams', 'Teams'] };
const fake = { parts: {}, calls: [] };
global.__agenticWorksFake = fake;

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-getstarted-'));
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
  // Agentic Works' own skills, as the extension's folder holds them
  fs.mkdirSync(path.join(root, 'skills', 'agentic-works-items'), { recursive: true });
  fs.writeFileSync(path.join(root, 'skills', 'agentic-works-items', 'SKILL.md'), '---\nname: agentic-works-items\n---\n');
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

const tick = () => new Promise((r) => setImmediate(r));
async function setEnabled(ui, id, on) {
  ui.config[`agenticWorks.${id}.enabled`] = on;
  ui.changeConfig([`agenticWorks.${id}.enabled`]);
  for (let i = 0; i < 5; i++) await tick();
}

// A memento over a Map, as VS Code's globalState
function memento(init = {}) {
  const m = new Map(Object.entries(init));
  return { get: (k) => m.get(k), update: async (k, v) => { m.set(k, v); }, map: m };
}

// First start: globalState shared by activations; the PRs view, the page and the Perch view recorded in order
function firstStartSetup(config) {
  const env = setup(config);
  env.store = memento();
  env.base.globalState = env.store;
  env.order = [];
  env.ui.commands['workbench.view.extension.kestrel'] = () => { env.order.push('prs'); };
  env.ui.commands['workbench.view.extension.perch'] = () => { env.order.push('perch'); };
  env.ui.commands['workbench.action.terminal.focus'] = () => { env.order.push('terminal'); };
  env.walkthroughs = [];
  env.ui.commands['workbench.action.openWalkthrough'] = (...a) => { env.order.push('walkthrough'); env.walkthroughs.push(a); };
  const create = env.ui.vscode.window.createWebviewPanel;
  env.ui.vscode.window.createWebviewPanel = (type, ...a) => { if (type === 'agenticWorks.getStarted') env.order.push('page'); return create(type, ...a); };
  return env;
}
async function activateFirst(env, options = {}) {
  const agenticWorks = await env.extension.start(env.base, { ghLogins: async () => [], ...options });
  await agenticWorks.firstStarted;
  return agenticWorks;
}

const EXAMPLE = require('./fixtures/exampleCompany');
const expandHome = (p) => (p === '~' ? os.homedir() : p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p);
function fakeTools() {
  const made = [];
  const makeTools = ({ company, onChange }) => {
    const rows = company.mcpServers.map((s) => ({ id: s.id, name: s.name, about: s.about, kind: s.connect.kind, page: s.connect.page || '',
      state: 'notConnected', reason: 'Not signed in yet.', prompt: null, conflict: false, signedIn: false }));
    const find = (id) => rows.find((r) => r.id === id);
    const t = {
      calls: [], company,
      rows: () => rows.map((r) => ({ ...r })),
      allConnected: () => rows.length > 0 && rows.every((r) => r.state === 'connected'),
      rowForTokenFile: (file) => {
        const want = path.resolve(expandHome(String(file || '')));
        const s = company.mcpServers.find((x) => x.connect.doneWhen && path.resolve(expandHome(x.connect.doneWhen.file)) === want);
        return s ? s.id : null;
      },
      set: (id, patch) => { Object.assign(find(id), patch); onChange(t.rows()); return { ...find(id) }; },
      checkAll: async () => { t.calls.push(['checkAll']); },
      saveToken: async (id, token) => { t.calls.push(['saveToken', id, token]); return t.set(id, { state: 'connected', signedIn: true }); },
      connectCommand: async (id) => { t.calls.push(['connectCommand', id]); return { ...find(id) }; },
      connectMcpTool: async (id, opts) => { t.calls.push(['connectMcpTool', id, typeof opts.onPrompt]); t.onPrompt = opts.onPrompt; return { ...find(id) }; },
      connectNone: async (id) => { t.calls.push(['connectNone', id]); return { ...find(id) }; },
      connectChecked: async (id) => { t.calls.push(['connectChecked', id]); return { ...find(id) }; },
      replaceRegistration: async (id) => { t.calls.push(['replaceRegistration', id]); return t.set(id, { conflict: false }); },
      applyCatalog: async (id) => { t.calls.push(['applyCatalog', id]); return { ...find(id) }; },
      catalogList: async () => { t.calls.push(['catalogList']); return t.listAnswer === undefined ? null : t.listAnswer; },
      moveEntries: () => [],   // the window-start pass: test/connections.test.js
      dispose: () => { t.calls.push(['dispose']); },
    };
    made.push(t);
    return t;
  };
  return { made, makeTools };
}

// Agentic Works activated (its first start already recorded), with a company file or none; Agentic Works: Get Started run and the
// page's ready sent. stateOf(): a tick later, the last state posted.
async function pageSetup(company, config = {}, saved = {}, options = {}) {
  const env = setup(config);
  if (company) {
    const file = path.join(env.root, 'company.json');
    fs.writeFileSync(file, JSON.stringify(company));
    process.env.AGENTIC_WORKS_COMPANY_FILE = file;
  }
  const store = memento({ 'agenticWorks.firstStart.done': true, ...saved });
  env.base.globalState = store;
  // an unfinished walkthrough opens the page and the Perch view at start
  env.ui.commands['workbench.view.extension.perch'] = () => {};
  const fakes = fakeTools();
  const agenticWorks = await env.extension.start(env.base, { makeTools: fakes.makeTools, ghLogins: async () => [], ...options });
  await agenticWorks.ready;
  await agenticWorks.firstStarted;
  await env.ui.vscode.commands.executeCommand('agenticWorks.getStarted');
  const page = env.ui.panels.find((p) => p.viewType === 'agenticWorks.getStarted');
  await page.receive({ type: 'ready' });
  const stateOf = async () => {
    await tick();
    const m = page.posted.filter((x) => x.type === 'state').pop();
    return m && m.state;
  };
  const step = async (id) => (await stateOf()).steps.find((x) => x.id === id);
  return { ...env, agenticWorks, store, page, fakes, stateOf, step, run: (id, ...a) => env.ui.vscode.commands.executeCommand(id, ...a) };
}

test('first start opens the Get started page, not the walkthrough; Agentic Works: Get Started opens it again, one at a time', async () => {
  const env = firstStartSetup({}); await activateFirst(env);
  assert.deepStrictEqual(env.order, ['prs', 'terminal', 'page', 'perch']);   // 'page': a agenticWorks.getStarted panel was created
  assert.deepStrictEqual(env.walkthroughs, []);
  await env.ui.vscode.commands.executeCommand('agenticWorks.getStarted');
  const pages = env.ui.panels.filter((p) => p.viewType === 'agenticWorks.getStarted');
  assert.deepStrictEqual([pages.length, pages[0].title, pages[0].revealed, pages[0].options.retainContextWhenHidden], [1, 'Get started', 1, true]);
  assert.deepStrictEqual([pages[0].column, pages[0].options.enableScripts, pages[0].options.localResourceRoots], [-1, true, []]);
  assert.match(pages[0].webview.html, /script-src 'nonce-[0-9a-f]+'/);
  pages[0].dispose();
  await env.ui.vscode.commands.executeCommand('agenticWorks.getStarted');
  assert.strictEqual(env.ui.panels.filter((p) => p.viewType === 'agenticWorks.getStarted').length, 2, 'closed, then opened anew');
  await env.extension.deactivate();
  assert.ok(env.ui.panels.every((p) => p.disposed), 'the page closes when Agentic Works stops');
});

test('words and order from the company file; steps of a part that is off are hidden, at once', async () => {
  const s = await pageSetup({ ...EXAMPLE, title: 'Example Works', steps: { gateway: 'Connect Example Gateway' } });
  const st = await s.stateOf();   // the last state posted after ready
  assert.strictEqual(st.title, 'Get started with Example Works');
  assert.deepStrictEqual(st.steps.map((x) => x.id), ['github', 'claude', 'agents', 'skillPack', 'tools', 'teams', 'jira', 'secrets', 'codebase', 'parts']);
  assert.deepStrictEqual(st.steps.slice(1, 4).map((x) => x.name), ['Connect Example Gateway', 'Talk to Claude or Codex', 'Agentic Development Skill Pack']);
  assert.deepStrictEqual(st.steps.map((x) => [x.done, x.waiting]), st.steps.map(() => [false, '']));
  assert.deepStrictEqual(st.claude, { companyGateway: 'Example Gateway', keyCommand: false, keyRunning: false, refused: null });
  assert.strictEqual(st.steps.find((x) => x.id === 'agents').name, 'Talk to Claude or Codex', 'no steps.talk: the default');
  assert.deepStrictEqual(st.parts.map((p) => [p.id, p.on]), [['agents', true], ['jira', true], ['pullRequests', true], ['repos', true], ['teams', true]]);
  assert.deepStrictEqual(st.parts[0].title, 'Agents (Claude Code and Codex)');
  await setEnabled(s.ui, 'teams', false);
  const after = await s.stateOf();
  assert.ok(!after.steps.some((x) => x.id === 'teams'));
  assert.strictEqual(after.parts.find((p) => p.id === 'teams').on, false, 'the parts step follows the setting');
  await s.extension.deactivate();
});

test('steps.talk names the talk step (Sean, 2026-11-24)', async () => {
  const s = await pageSetup({ ...EXAMPLE, steps: { talk: 'Talk to Example Gateway' } });
  const st = await s.stateOf();
  assert.strictEqual(st.steps.find((x) => x.id === 'agents').name, 'Talk to Example Gateway');
  assert.strictEqual(st.steps.find((x) => x.id === 'claude').name, 'Connect Claude', 'the others keep their defaults');
  await s.extension.deactivate();
});

test('email: a step of its own after GitHub when the company file asks; saved, kept for the tools, never logged', async () => {
  const company = { ...EXAMPLE, email: { domain: 'example.com', env: 'EXAMPLE_EMAIL', example: 'first.last' }, steps: { email: 'Your work email' }, jira: { email: 'old@example.com' } };
  const s = await pageSetup(company);
  let st = await s.stateOf();
  assert.deepStrictEqual(st.steps.map((x) => x.id), ['github', 'email', 'claude', 'agents', 'skillPack', 'tools', 'teams', 'jira', 'secrets', 'codebase', 'parts']);
  const step = st.steps.find((x) => x.id === 'email');
  assert.deepStrictEqual([step.name, step.done], ['Your work email', false]);
  assert.ok(step.details, 'it has details');
  assert.deepStrictEqual(st.email, { domain: 'example.com', example: 'first.last', value: '' });
  assert.strictEqual(st.jira.email, 'old@example.com', 'nothing saved yet: the company file\'s');
  // not on the company's domain, or not an address: refused, nothing saved
  for (const bad of ['me@other.com', '@example.com', 'me', 'a b@example.com', 42]) {
    await s.page.receive({ type: 'emailSave', email: bad });
    assert.deepStrictEqual(s.page.posted.pop(), { type: 'email', error: 'Enter your address ending in @example.com.' }, String(bad));
  }
  assert.strictEqual(s.store.get('agenticWorks.email'), undefined);
  assert.strictEqual((await s.step('email')).done, false);
  await s.page.receive({ type: 'emailSave', email: '  Me.Name@Example.com ' });
  assert.ok(s.page.posted.some((m) => m.type === 'email' && m.error === null));
  assert.strictEqual(s.store.get('agenticWorks.email'), 'me.name@example.com');
  st = await s.stateOf();
  assert.strictEqual(st.steps.find((x) => x.id === 'email').done, true);
  assert.deepStrictEqual(st.email, { domain: 'example.com', example: 'first.last', value: 'me.name@example.com' });
  assert.strictEqual(st.jira.email, 'me.name@example.com', 'the saved address fills the Jira form');
  // still editable once done
  await s.page.receive({ type: 'emailSave', email: 'other.name@example.com' });
  assert.strictEqual(s.store.get('agenticWorks.email'), 'other.name@example.com');
  assert.ok(!s.ui.out.some((l) => /name@example\.com/i.test(l)), s.ui.out.join('\n'));
  await s.extension.deactivate();
  // Not Now ticks it with nothing saved
  const n = await pageSetup(company);
  await n.page.receive({ type: 'notNow', step: 'email' });
  assert.strictEqual((await n.step('email')).done, true);
  assert.strictEqual(n.store.get('agenticWorks.email'), undefined);
  await n.extension.deactivate();
  // no email section: no step, no state, and emailSave does nothing
  const x = await pageSetup(EXAMPLE);
  assert.ok(!(await x.stateOf()).steps.some((y) => y.id === 'email'));
  assert.strictEqual((await x.stateOf()).email, null);
  await x.page.receive({ type: 'emailSave', email: 'me@example.com' });
  assert.strictEqual(x.store.get('agenticWorks.email'), undefined);
  await x.extension.deactivate();
});

test('email: with the company file\'s email.gitOrgs, a save has git commit as the address in their repos (src/gitIdentity.js), and a line says so', async () => {
  const calls = [];
  let answer = (orgs) => ({ ok: true, orgs, defaultSet: false, tooOld: false, version: 'git version 2.43.0' });
  const gitAddress = async (address, orgs) => { calls.push([address, orgs]); return answer(orgs); };
  const company = { ...EXAMPLE, email: { domain: 'example.com', gitOrgs: ['acme-co', 'acme-labs'] } };
  const s = await pageSetup(company, {}, {}, { gitAddress });
  const emails = () => s.page.posted.filter((m) => m.type === 'email');
  await s.page.receive({ type: 'emailSave', email: 'me@other.com' });
  assert.deepStrictEqual(calls, [], 'refused: git is left alone');
  // the save is answered at once (the step ticks), then what git did
  const before = emails().length;
  await s.page.receive({ type: 'emailSave', email: ' Me.Name@Example.com' });
  assert.deepStrictEqual(calls, [['me.name@example.com', ['acme-co', 'acme-labs']]]);
  assert.deepStrictEqual(emails().slice(before), [{ type: 'email', error: null },
    { type: 'email', git: 'Git: your commits in acme-co and acme-labs repos use me.name@example.com.' }]);
  assert.strictEqual(s.store.get('agenticWorks.email'), 'me.name@example.com');
  assert.strictEqual((await s.step('email')).done, true);
  assert.strictEqual(s.store.get('agenticWorks.email.gitApplied'), 'me.name@example.com acme-co acme-labs', 'what git was set for');
  // git failing, or the call throwing, doesn't stop the save; the line says why, and git is set again at the next
  // start (a save of the same address may have stopped partway)
  answer = () => ({ ok: false, error: 'git is not installed' });
  await s.page.receive({ type: 'emailSave', email: 'me.name@example.com' });
  assert.strictEqual(s.store.get('agenticWorks.email'), 'me.name@example.com');
  assert.deepStrictEqual(emails().pop(), { type: 'email', git: "Git: your address isn't set for your company's repos (git is not installed)." });
  assert.strictEqual(s.store.get('agenticWorks.email.gitApplied'), undefined);
  answer = (orgs) => ({ ok: true, orgs, defaultSet: false, tooOld: false, version: 'git version 2.43.0', changed: false });
  await s.page.receive({ type: 'emailSave', email: 'me.name@example.com' });
  assert.strictEqual(s.store.get('agenticWorks.email.gitApplied'), 'me.name@example.com acme-co acme-labs');
  answer = () => { throw new Error('no git here'); };
  await s.page.receive({ type: 'emailSave', email: 'third.name@example.com' });
  assert.strictEqual(s.store.get('agenticWorks.email'), 'third.name@example.com');
  assert.deepStrictEqual(emails().pop(), { type: 'email', git: "Git: your address isn't set for your company's repos (no git here)." });
  assert.strictEqual(s.store.get('agenticWorks.email.gitApplied'), undefined);
  assert.ok(!s.ui.out.some((l) => /name@example\.com/i.test(l)), s.ui.out.join('\n'));
  await s.extension.deactivate();
  // no organizations: git is left alone, and no line
  const n = await pageSetup({ ...EXAMPLE, email: { domain: 'example.com' } }, {}, {}, { gitAddress });
  await n.page.receive({ type: 'emailSave', email: 'me.name@example.com' });
  assert.strictEqual(calls.length, 4);
  assert.deepStrictEqual(n.page.posted.filter((m) => m.type === 'email'), [{ type: 'email', error: null }]);
  await n.extension.deactivate();
});

test('email: an address saved before git was set from it (or before the company file listed its organizations, or one more) gets git set once, at start; a message says what was set', async () => {
  const KEY = 'agenticWorks.email.gitApplied';
  const calls = [];
  let answer = (orgs) => ({ ok: true, orgs, defaultSet: false, tooOld: false, version: 'git version 2.43.0', changed: true });
  const gitAddress = async (address, orgs) => { calls.push([address, orgs]); return answer(orgs); };
  const company = { ...EXAMPLE, email: { domain: 'example.com', gitOrgs: ['acme-co'] } };
  const start = async (saved, c = company) => { const s = await pageSetup(c, {}, saved, { gitAddress }); await s.agenticWorks.gitApplied; return s; };
  const me = { 'agenticWorks.email': 'me.name@example.com' };
  const s = await start(me);
  assert.deepStrictEqual(calls, [['me.name@example.com', ['acme-co']]]);
  assert.deepStrictEqual(s.ui.infos, ['Git: your commits in acme-co repos use me.name@example.com.']);
  assert.strictEqual(s.store.get(KEY), 'me.name@example.com acme-co');
  await s.extension.deactivate();
  // the next start: set already, so nothing to do (a person who undid it by hand isn't set again)
  const n = await start({ ...me, [KEY]: 'me.name@example.com acme-co' });
  assert.strictEqual(calls.length, 1);
  assert.deepStrictEqual(n.ui.infos || [], []);
  await n.extension.deactivate();
  // one more organization in the company file: set again, for them all
  const more = await start({ ...me, [KEY]: 'me.name@example.com acme-co' }, { ...EXAMPLE, email: { domain: 'example.com', gitOrgs: ['acme-co', 'Acme-Labs'] } });
  assert.deepStrictEqual(calls[1], ['me.name@example.com', ['acme-co', 'Acme-Labs']]);
  assert.strictEqual(more.store.get(KEY), 'me.name@example.com acme-co acme-labs');
  await more.extension.deactivate();
  // git as it should be already (another window set it at the same start): kept, and no message
  answer = (orgs) => ({ ok: true, orgs, defaultSet: false, tooOld: false, version: 'git version 2.43.0', changed: false });
  const other = await start({ 'agenticWorks.email': 'other.name@example.com' });
  assert.strictEqual(other.store.get(KEY), 'other.name@example.com acme-co');
  assert.deepStrictEqual(other.ui.infos || [], []);
  await other.extension.deactivate();
  // git failing: logged without the address, nothing kept (tried again at the next start), no message
  answer = () => ({ ok: false, error: 'could not set me.name@example.com' });
  const f = await start(me);
  assert.strictEqual(f.store.get(KEY), undefined);
  assert.deepStrictEqual(f.ui.infos || [], []);
  assert.ok(f.ui.out.some((l) => /could not set/.test(l)), f.ui.out.join('\n'));
  assert.ok(!f.ui.out.some((l) => /name@example\.com/i.test(l)), f.ui.out.join('\n'));
  await f.extension.deactivate();
  // nothing saved, or no organizations: git is left alone
  const before = calls.length;
  for (const [saved, c] of [[{}, company], [me, { ...EXAMPLE, email: { domain: 'example.com' } }]]) {
    const x = await start(saved, c);
    await x.extension.deactivate();
  }
  assert.strictEqual(calls.length, before);
});

test('under AGENTIC_WORKS_TEST_HARNESS_STRICT_GH, a gitAddress not stubbed refuses rather than change this machine\'s git config', async () => {
  const env = setup();
  const a = new env.extension.AgenticWorks(env.base, [], { appendLine: () => {} }, { ghLogins: async () => [] });
  await assert.rejects(() => a.gitAddress('me.name@example.com', ['acme-co']), /tests must stub gitAddress/);
});

test('no company file: Agentic Works\' words and order', async () => {
  const s = await pageSetup(null);
  const st = await s.stateOf();
  assert.strictEqual(st.title, 'Get started with Agentic Works');
  assert.deepStrictEqual(st.steps.map((x) => x.id), ['claude', 'agents', 'skillPack', 'teams', 'jira', 'github', 'secrets', 'codebase', 'parts']);
  assert.strictEqual(st.steps[0].name, 'Connect Claude');
  assert.deepStrictEqual(st.steps.slice(1).map((x) => x.name), ['Talk to Claude or Codex', 'Agentic Development Skill Pack', 'Sign in to Teams', 'Connect Jira and Confluence', 'Sign in to GitHub', 'Check messages for secrets', 'Search your code by meaning', 'Choose your parts']);
  assert.deepStrictEqual([st.claude, st.github, st.teams, st.jira], [{ companyGateway: '', keyCommand: false, keyRunning: false, refused: null }, { logins: [], running: false, phase: '', code: null, note: '' }, { rowId: '', note: '', code: null }, { rowId: '', site: '', email: '', form: true }]);
  await s.extension.deactivate();
});

test('a part that is off or failed hides its steps; Agents off hides Claude, Talk, secrets and codebase', async () => {
  fake.parts = {};
  const s = await pageSetup(null, { 'agenticWorks.agents.enabled': false, 'agenticWorks.pullRequests.enabled': false });
  assert.deepStrictEqual((await s.stateOf()).steps.map((x) => x.id), ['teams', 'jira', 'parts']);
  await s.extension.deactivate();
  const env = setup();
  env.base.globalState = memento({ 'agenticWorks.firstStart.done': true });
  fake.parts.jira = { activate: () => { throw new Error('boom'); } };
  const agenticWorks = await env.extension.start(env.base, { ghLogins: async () => [] });
  await agenticWorks.ready;
  await env.ui.vscode.commands.executeCommand('agenticWorks.getStarted');
  const page = env.ui.panels.find((p) => p.viewType === 'agenticWorks.getStarted');
  await page.receive({ type: 'ready' });
  await tick();
  assert.ok(!page.posted.filter((m) => m.type === 'state').pop().state.steps.some((x) => x.id === 'jira'), 'failed: hidden');
  await env.extension.deactivate();
});

test('a step ticks from its part\'s context key, and stays ticked', async () => {
  const s = await pageSetup(null);
  await s.ui.vscode.commands.executeCommand('setContext', 'jay.signedIn', true);
  assert.strictEqual((await s.stateOf()).steps.find((x) => x.id === 'jira').done, true);
  await s.ui.vscode.commands.executeCommand('setContext', 'jay.signedIn', false);
  assert.strictEqual((await s.stateOf()).steps.find((x) => x.id === 'jira').done, true);
  assert.deepStrictEqual(s.store.get('agenticWorks.getStarted.done'), { jira: true });
  await s.extension.deactivate();
});

test('a step done on the page shows its part in the side bar, the page keeping the keyboard; the walkthrough done, Repos', async () => {
  const views = [];
  const record = (id) => () => { views.push(id); };
  const s = await pageSetup(null, {}, {}, {});
  for (const id of ['perch', 'gannet', 'chirp', 'jay', 'kestrel']) s.ui.commands[`workbench.view.extension.${id}`] = record(id);
  await s.stateOf();
  assert.deepStrictEqual(views, [], 'opening the page switches nothing');
  const back = () => s.page.reveals.at(-1);
  await s.run('setContext', 'kestrel.signedIn', true); await s.stateOf();
  assert.deepStrictEqual(views, ['gannet'], 'GitHub signed in: Repos');
  assert.deepStrictEqual(back(), [s.page.viewColumn, false], 'the page takes the keyboard back');
  await s.run('setContext', 'jay.signedIn', true); await s.stateOf();
  await s.run('setContext', 'chirp.signedIn', true); await s.stateOf();
  await s.run('setContext', 'perch.claudeConnected', true); await s.stateOf();
  assert.deepStrictEqual(views, ['gannet', 'jay', 'chirp', 'perch']);
  await s.run('setContext', 'jay.signedIn', true); await s.stateOf();
  assert.strictEqual(views.length, 4, 'a step already done switches nothing');
  // the last ones: Repos
  await s.run('setContext', 'perch.messageSent', true);
  await s.page.receive({ type: 'notNow', step: 'skillPack' });   // left, or a pick: either ticks it
  s.ui.config['agents.codebaseIndex.enabled'] = true;
  s.ui.changeConfig(['agents.codebaseIndex.enabled']);
  await s.stateOf();
  await s.page.receive({ type: 'notNow', step: 'secrets' }); await s.stateOf();
  assert.notStrictEqual(views.at(-1), 'gannet', 'a step left: no switch yet');
  await s.page.receive({ type: 'partsDone' }); await s.stateOf();
  assert.strictEqual((await s.stateOf()).steps.every((x) => x.done), true, (await s.stateOf()).steps.filter((x) => !x.done).map((x) => x.id).join());
  assert.strictEqual(views.at(-1), 'gannet', 'the walkthrough done: Repos');
  await s.extension.deactivate();
});

// The walkthrough finished on the page is recorded on this machine then, and not a step before: no later start opens
// it by itself (Sean, 2026-12-13: "after installation is done with first walk though, the walkthrough page should not
// show up ever")
test('the last step done on the page records the walkthrough finished on this machine, not a step before', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-finished-'));
  temps.push(dir);
  const file = path.join(dir, 'get-started-finished');
  process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = file;
  try {
    const s = await pageSetup(null);
    for (const id of ['perch', 'gannet', 'chirp', 'jay', 'kestrel']) s.ui.commands[`workbench.view.extension.${id}`] = () => {};
    for (const key of ['kestrel.signedIn', 'jay.signedIn', 'chirp.signedIn', 'perch.claudeConnected', 'perch.messageSent']) {
      await s.run('setContext', key, true); await s.stateOf();
    }
    await s.page.receive({ type: 'notNow', step: 'skillPack' });
    s.ui.config['agents.codebaseIndex.enabled'] = true;
    s.ui.changeConfig(['agents.codebaseIndex.enabled']);
    await s.page.receive({ type: 'notNow', step: 'secrets' }); await s.stateOf();
    assert.strictEqual(fs.existsSync(file), false, 'Choose your parts left: not yet');
    await s.page.receive({ type: 'partsDone' }); await s.stateOf();
    assert.ok(!Number.isNaN(Date.parse(JSON.parse(fs.readFileSync(file, 'utf8')).finished)), 'recorded, with when');
    await s.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

// The side bar's view at a start (docs/notes/101, 2026-12-15): VS Code opens the Explorer on a start that isn't a
// reload, so Agentic Works opens the last of its own side bar views again, which its parts' views tell it of through
// the sideBarViews service; a view that shows by itself (a reload), the first start's Perch, or its part off, wins
test("a start reopens the side bar's last view of Agentic Works', unless it shows by itself, its part is off, or Get started opens Perch", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-finished-'));
  temps.push(dir);
  const file = path.join(dir, 'get-started-finished');
  fs.writeFileSync(file, JSON.stringify({ finished: new Date(0).toISOString() }));
  // `editor`: an editor tab is active at the start; `stopEarly`: Agentic Works stops within the start's second
  const begin = async ({ last, finished = true, config = {}, showsItself = false, editor = false, stopEarly = false }) => {
    if (finished) process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = file; else process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = path.join(dir, 'not-finished');
    const env = firstStartSetup(config);
    env.store.map.set('agenticWorks.firstStart.done', true);
    env.ws = memento(last ? { 'agenticWorks.sideBar.last': last } : {});
    env.base.workspaceState = env.ws;
    env.ui.commands['workbench.view.extension.chirp'] = () => { env.order.push('chirp'); };
    env.ui.commands['workbench.action.focusActiveEditorGroup'] = () => { env.order.push('editor'); };
    env.ui.vscode.window.tabGroups = { activeTabGroup: { activeTab: editor ? { label: 'notes.md' } : undefined } };
    // the Teams part's view: told visible as VS Code resolves it on a reload
    fake.parts.teams = { activate: (context) => {
      env.views = context.services.use('sideBarViews');
      if (showsItself) env.views.value.shown('chirp.sidebar', true);
    } };
    const r = await env.extension.start(env.base, { ghLogins: async () => [] });
    if (stopEarly) { await r.firstStarted; await env.extension.deactivate(); }
    await r.sideBarRestored;
    return env;
  };
  try {
    let env = await begin({ last: 'chirp' });
    assert.deepStrictEqual(env.order, ['chirp'], 'left on Teams: Teams again, and no editor to go back to');
    await env.extension.deactivate();
    env = await begin({ last: 'chirp', editor: true });
    assert.deepStrictEqual(env.order, ['chirp', 'editor'], 'with an editor active: Teams, then the focus back in the editor');
    await env.extension.deactivate();
    env = await begin({ last: 'chirp', stopEarly: true });
    assert.deepStrictEqual(env.order, [], 'stopped within the start\'s second: nothing opened');
    env = await begin({ last: 'chirp' });
    // what the views tell is recorded: another shown, then none of them for a second
    env.views.value.shown('chirp.sidebar', true); env.views.value.shown('chirp.sidebar', false); env.views.value.shown('perch.main', true);
    assert.strictEqual(env.ws.get('agenticWorks.sideBar.last'), 'perch');
    env.views.value.shown('perch.main', false);
    await new Promise((r) => setTimeout(r, 1100));
    assert.strictEqual(env.ws.get('agenticWorks.sideBar.last'), 'none', 'on a view not ours, or closed');
    await env.extension.deactivate();
    env = await begin({ last: 'chirp', showsItself: true });
    assert.deepStrictEqual(env.order, [], 'a reload: VS Code showed it; nothing opened');
    // a window closing: its views hide as Agentic Works stops; the "none" pending from the hide is never written,
    // nor one from a hide told after the stop (the service held from before it)
    const told = env.views.value;
    told.shown('chirp.sidebar', false);
    await env.extension.deactivate();
    told.shown('chirp.sidebar', false);
    await new Promise((r) => setTimeout(r, 1100));
    assert.strictEqual(env.ws.get('agenticWorks.sideBar.last'), 'chirp', 'a window closing records nothing');
    env = await begin({ last: 'chirp', config: { 'agenticWorks.teams.enabled': false } });
    assert.deepStrictEqual(env.order, [], 'Teams off: nothing');
    await env.extension.deactivate();
    env = await begin({ last: 'none' });
    assert.deepStrictEqual(env.order, [], 'left on a view not ours: as VS Code starts');
    await env.extension.deactivate();
    env = await begin({ last: 'chirp', finished: false });
    assert.deepStrictEqual(env.order.slice(-1), ['perch'], 'Get started unfinished: its page and the Perch view, last');
    assert.ok(!env.order.includes('chirp'), 'and not Teams after it');
    await env.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

// the other way round: Choose your parts done first, the last step is another, and it records the finish then
test('the last step, done after Choose your parts, records the walkthrough finished then, not at the next start', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-finished-'));
  temps.push(dir);
  const file = path.join(dir, 'get-started-finished');
  process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = file;
  try {
    const s = await pageSetup(null);
    for (const id of ['perch', 'gannet', 'chirp', 'jay', 'kestrel']) s.ui.commands[`workbench.view.extension.${id}`] = () => {};
    for (const key of ['kestrel.signedIn', 'jay.signedIn', 'chirp.signedIn', 'perch.claudeConnected', 'perch.messageSent']) {
      await s.run('setContext', key, true); await s.stateOf();
    }
    await s.page.receive({ type: 'partsDone' }); await s.stateOf();
    await s.page.receive({ type: 'notNow', step: 'skillPack' });
    s.ui.config['agents.codebaseIndex.enabled'] = true;
    s.ui.changeConfig(['agents.codebaseIndex.enabled']);
    await s.stateOf();
    assert.strictEqual(fs.existsSync(file), false, 'the secret check left: not yet');
    await s.page.receive({ type: 'notNow', step: 'secrets' }); await s.stateOf();
    assert.ok(!Number.isNaN(Date.parse(JSON.parse(fs.readFileSync(file, 'utf8')).finished)), 'the last step, Not Now on the secret check: recorded, with when');
    await s.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

test('the codebase step is done by the machine (user-level) switch: a folder-level true alone is not it', async () => {
  const s = await pageSetup(null);
  s.ui.config['agents.codebaseIndex.enabled'] = true;
  s.ui.inspect['agents.codebaseIndex.enabled'] = { workspaceFolderValue: true };
  s.ui.changeConfig(['agents.codebaseIndex.enabled']);
  assert.strictEqual((await s.step('codebase')).done, false, 'a folder-level true alone leaves it not done');
  s.ui.inspect['agents.codebaseIndex.enabled'] = { globalValue: true, workspaceFolderValue: false };
  s.ui.changeConfig(['agents.codebaseIndex.enabled']);
  assert.strictEqual((await s.step('codebase')).done, true, 'a user-level true makes it done');
  await s.extension.deactivate();
});

test('Not Now on a step switches nothing; only a step really done does', async () => {
  const views = [];
  const s = await pageSetup(null);
  s.ui.commands['workbench.view.extension.perch'] = () => { views.push('perch'); };
  await s.stateOf();
  await s.page.receive({ type: 'notNow', step: 'claude' }); await s.stateOf();
  assert.strictEqual((await s.step('claude')).done, true);
  assert.deepStrictEqual(views, []);
  await s.extension.deactivate();
});

test('a part that is off: its step done switches nothing', async () => {
  const views = [];
  const s = await pageSetup(null, { 'agenticWorks.repos.enabled': false });
  s.ui.commands['workbench.view.extension.gannet'] = () => { views.push('gannet'); };
  await s.stateOf();
  await s.run('setContext', 'kestrel.signedIn', true); await s.stateOf();
  assert.deepStrictEqual(views, []);
  await s.extension.deactivate();
});

test('the other signals: claude by perch.claudeConnected (or perch.gatewayReady with a company gateway), agents, github, teams, codebase, tools', async () => {
  let s = await pageSetup(null);
  await s.run('setContext', 'perch.gatewayReady', true);
  assert.strictEqual((await s.step('claude')).done, false, 'no company gateway: the gateway alone is not it');
  for (const k of ['perch.claudeConnected', 'perch.messageSent', 'kestrel.signedIn', 'chirp.signedIn']) await s.run('setContext', k, true);
  s.ui.config['agents.codebaseIndex.enabled'] = true;
  s.ui.changeConfig(['agents.codebaseIndex.enabled']);
  const st = await s.stateOf();
  assert.deepStrictEqual(st.steps.filter((x) => x.done).map((x) => x.id), ['claude', 'agents', 'teams', 'github', 'codebase']);
  await s.extension.deactivate();

  s = await pageSetup(EXAMPLE);
  await s.run('setContext', 'perch.claudeConnected', true);
  assert.strictEqual((await s.step('claude')).done, false, 'a company gateway: connected some other way is not it');
  await s.run('setContext', 'perch.gatewayReady', true);
  assert.strictEqual((await s.step('claude')).done, true);
  const [t] = s.fakes.made;
  for (const id of ['docs', 'mail', 'tickets']) t.set(id, { state: 'connected' });
  assert.strictEqual((await s.step('tools')).done, true);
  assert.strictEqual(s.page.posted.filter((m) => m.type === 'rows').pop().rows.every((r) => r.state === 'connected'), true, 'each change of the rows posted');
  await s.extension.deactivate();
});

test('agents requests go to perch.connectClaude.request; a key never reaches the page or the log; Agents not running is said', async () => {
  const s = await pageSetup(null);
  const got = []; s.ui.commands['perch.connectClaude.request'] = async (m) => { got.push(m); return [{ type: 'saved', way: 'apiKey', terminalNote: '' }]; };
  await s.page.receive({ type: 'agents', request: { type: 'apiKey', key: 'sk-ant-9' } });
  assert.deepStrictEqual(got, [{ type: 'apiKey', key: 'sk-ant-9' }]);
  assert.deepStrictEqual(s.page.posted.filter((m) => m.type === 'agents').pop(), { type: 'agents', replies: [{ type: 'saved', way: 'apiKey', terminalNote: '' }], of: 'apiKey' });
  delete s.ui.commands['perch.connectClaude.request'];
  await s.page.receive({ type: 'agents', request: { type: 'ready' } });
  assert.deepStrictEqual(s.page.posted.pop(), { type: 'agents', error: "Agents (Claude Code and Codex) isn't running." });
  assert.ok(!JSON.stringify(s.page.posted).includes('sk-ant-9') && !s.ui.out.some((l) => l.includes('sk-ant-9')));
  await s.extension.deactivate();
});

test('Claude\'s login: the step says it is waiting while the request is out, and not once the answer comes', async () => {
  const s = await pageSetup(null);
  let finish; const got = [];
  s.ui.commands['perch.connectClaude.request'] = (m) => { got.push(m.type); return m.type === 'subscription' ? new Promise((r) => { finish = r; }) : Promise.resolve([]); };
  const pending = s.page.receive({ type: 'agents', request: { type: 'subscription' } });
  assert.deepStrictEqual(got, ['subscription']);
  assert.strictEqual((await s.step('claude')).waiting, 'Signing in to Claude in the terminal…', 'as soon as the request is sent');
  await s.page.receive({ type: 'agents', request: { type: 'ready' } });
  assert.strictEqual((await s.step('claude')).waiting, 'Signing in to Claude in the terminal…', 'another request does not clear it');
  finish([{ type: 'state', state: {} }, { type: 'saved', way: 'subscription', terminalNote: '' }]);
  await pending;
  const n = s.page.posted.length;
  const lastTwo = s.page.posted.slice(n - 2);
  assert.deepStrictEqual(lastTwo.map((m) => m.type), ['agents', 'state'], 'the answer, then the state without the waiting line');
  assert.strictEqual(lastTwo[1].state.steps.find((x) => x.id === 'claude').waiting, '');
  // an error answer clears it too
  s.ui.commands['perch.connectClaude.request'] = async () => { throw new Error('gone'); };
  await s.page.receive({ type: 'agents', request: { type: 'subscription' } });
  assert.strictEqual((await s.step('claude')).waiting, '');
  // another way waits for nothing
  s.ui.commands['perch.connectClaude.request'] = async () => [];
  const before = s.page.posted.filter((m) => m.type === 'state').length;
  await s.page.receive({ type: 'agents', request: { type: 'apiKey', key: 'sk-ant-1' } });
  assert.strictEqual(s.page.posted.filter((m) => m.type === 'state').length, before, 'no state posted for an API key');
  await s.extension.deactivate();
});

test('Get a key with the company\'s key helper: the step says "Getting your <name> key…" until the answer; the key stays in Agents', async () => {
  const company = { ...EXAMPLE, gateway: { ...EXAMPLE.gateway, keyCommand: ['~/.local/bin/example-get-key'] } };
  const s = await pageSetup(company);
  assert.strictEqual((await s.stateOf()).claude.keyCommand, true, 'the page knows a helper is there');
  let finish; const got = [];
  s.ui.commands['perch.connectClaude.request'] = (m) => { got.push(m.type); return m.type === 'getKey' ? new Promise((r) => { finish = r; }) : Promise.resolve([]); };
  const pending = s.page.receive({ type: 'agents', request: { type: 'getKey' } });
  assert.deepStrictEqual(got, ['getKey'], 'the request goes to Agents as it is: no key command is run here');
  assert.strictEqual((await s.step('claude')).waiting, 'Getting your Example Gateway key…');
  assert.strictEqual((await s.stateOf()).claude.keyRunning, true, 'a page opened again mid-run knows one is running');
  // what the helper is doing, asked of Agents while it runs (Sean, 2026-11-27: a run on the saved sign-in showed no
  // window and seemed to do nothing)
  let progress = 'sign in to Example in the window that opens';
  s.ui.commands['perch.connectClaude.request'] = (m) => { got.push(m.type); return Promise.resolve(m.type === 'keyStatus' ? [{ type: 'gatewayKeyStatus', running: true, progress }] : []); };
  s.agenticWorks.getStarted.keyPollMs = 10;
  await s.agenticWorks.getStarted.pollKey();
  assert.strictEqual((await s.step('claude')).waiting, 'Getting your Example Gateway key… Sign in to Example in the window that opens.');
  progress = 'done.';
  await s.agenticWorks.getStarted.pollKey();
  assert.strictEqual((await s.step('claude')).waiting, 'Getting your Example Gateway key… Done.', 'one full stop');
  // Cancel goes to Agents like any other request; the run's own answer ends the wait
  await s.page.receive({ type: 'agents', request: { type: 'cancelKey' } });
  assert(got.includes('cancelKey'));
  finish([{ type: 'gatewayKeyFailed', text: "The sign-in wasn't completed." }]);
  await pending;
  assert.deepStrictEqual(s.page.posted.filter((m) => m.type === 'agents').pop(), { type: 'agents', replies: [{ type: 'gatewayKeyFailed', text: "The sign-in wasn't completed." }], of: 'getKey' });
  assert.strictEqual((await s.step('claude')).waiting, '', 'the waiting line goes with the answer');
  assert.strictEqual((await s.stateOf()).claude.keyRunning, false);
  const asked = got.length; await s.agenticWorks.getStarted.pollKey(); await new Promise((r) => setTimeout(r, 40));
  assert.strictEqual(got.length, asked, 'no asking once the run is over');
  // an error answer clears it too
  s.ui.commands['perch.connectClaude.request'] = async () => { throw new Error('gone'); };
  await s.page.receive({ type: 'agents', request: { type: 'getKey' } });
  assert.strictEqual((await s.step('claude')).waiting, '');
  await s.extension.deactivate();
  // without a key helper, Get a key opens the key page in Agents: nothing to wait for
  const t = await pageSetup(EXAMPLE);
  t.ui.commands['perch.connectClaude.request'] = async () => [];
  await t.stateOf();
  const before = t.page.posted.filter((m) => m.type === 'state').length;
  await t.page.receive({ type: 'agents', request: { type: 'getKey' } });
  assert.strictEqual(t.page.posted.filter((m) => m.type === 'state').length, before, 'no waiting line');
  await t.extension.deactivate();
});

test('a key or token is sent only to a part that is running: else "<part> isn\'t running." and no call', async () => {
  const s = await pageSetup(null);
  const calls = [];
  s.ui.commands['perch.connectClaude.request'] = async (m) => { calls.push(['agents', m]); return []; };
  s.ui.commands['jay.signInWith'] = async (m) => { calls.push(['jira', m]); return null; };
  await setEnabled(s.ui, 'agents', false);
  await setEnabled(s.ui, 'jira', false);
  assert.deepStrictEqual([s.agenticWorks.state('agents'), s.agenticWorks.state('jira')], ['off', 'off']);
  await s.page.receive({ type: 'agents', request: { type: 'apiKey', key: 'sk-ant-off' } });
  assert.deepStrictEqual(s.page.posted.pop(), { type: 'agents', error: "Agents (Claude Code and Codex) isn't running." });
  await s.page.receive({ type: 'jiraForm', site: 'example.atlassian.net', email: 'a@example.com', token: 'tok-off' });
  assert.deepStrictEqual(s.page.posted.pop(), { type: 'jira', error: "Jira & Confluence isn't running." });
  // still starting: switched on, its activate not done yet, so its commands may not be there
  let started;
  fake.parts.agents = { activate: () => new Promise((r) => { started = r; }) };
  await setEnabled(s.ui, 'agents', true);
  assert.strictEqual(s.agenticWorks.state('agents'), 'off', 'starting');
  await s.page.receive({ type: 'agents', request: { type: 'apiKey', key: 'sk-ant-starting' } });
  assert.deepStrictEqual(s.page.posted.pop(), { type: 'agents', error: "Agents (Claude Code and Codex) isn't running." });
  assert.deepStrictEqual(calls, [], 'no command was called');
  started();
  for (let i = 0; i < 5; i++) await tick();
  assert.strictEqual(s.agenticWorks.state('agents'), 'on');
  await s.page.receive({ type: 'agents', request: { type: 'apiKey', key: 'sk-ant-on' } });
  assert.deepStrictEqual(calls, [['agents', { type: 'apiKey', key: 'sk-ant-on' }]], 'running: the key goes to the command');
  const said = JSON.stringify(s.page.posted) + s.ui.out.join('\n');
  assert.ok(!['sk-ant-off', 'tok-off', 'sk-ant-starting', 'sk-ant-on'].some((k) => said.includes(k)), 'no key on the page or in the log');
  await s.extension.deactivate();
});

test('the gh guard reads AGENTIC_WORKS_TEST_HARNESS_STRICT_GH only: a AGENTIC_WORKS_TEST a user happens to have set is not it', async () => {
  const env = setup();
  const { AgenticWorks } = env.extension;
  const output = { appendLine: () => {} };
  assert.strictEqual(process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH, '1', 'the test stub sets it');
  try {
    delete process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH;
    process.env.AGENTIC_WORKS_TEST = '1';
    assert.doesNotThrow(() => new AgenticWorks(env.base, [], output));
    process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH = '1';
    assert.throws(() => new AgenticWorks(env.base, [], output), /tests must stub ghLogins/);
    assert.doesNotThrow(() => new AgenticWorks(env.base, [], output, { ghLogins: async () => [] }));
  } finally {
    delete process.env.AGENTIC_WORKS_TEST;
    process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH = '1';
  }
});

// A start copies the company's skills and claims an installer's request for Get started, both in the home: tests leave
// this machine's alone (a test run had removed a company's skill: the test's company file listed none)
test('under the test harness, a start leaves the home\'s skills and its Get started request alone', async () => {
  const { syncSkills } = require('../src/skills');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-home-'));
  const was = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  Object.assign(process.env, { HOME: home, USERPROFILE: home });   // the home as a start finds it (os.homedir(), Windows' too)
  try {
    // a skill an earlier start copied there and recorded, and a request waiting for the next window
    const source = path.join(home, 'source', 'acme-skill');
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(path.join(source, 'SKILL.md'), '# Acme skill\n');
    syncSkills([{ id: 'acme-skill', source }], { home });
    const record = path.join(home, '.config', 'agentic-works', 'skills.json');
    const recorded = fs.readFileSync(record, 'utf8');
    const request = path.join(home, '.config', 'agentic-works', 'open-get-started');
    fs.writeFileSync(request, '');
    const s = await pageSetup(EXAMPLE);   // its skills: none, so a pass would remove the one recorded
    for (const t of ['.claude/skills', '.agents/skills']) assert.ok(fs.existsSync(path.join(home, t, 'acme-skill', 'SKILL.md')), `${t}: kept`);
    assert.strictEqual(fs.readFileSync(record, 'utf8'), recorded, 'the record too');
    assert.ok(!fs.existsSync(`${record}.lock`), 'no pass taken the lock');
    assert.ok(fs.existsSync(request), 'the request is left for a window');
    await s.extension.deactivate();
    // a test that wants the pass gives it, and gets the company's skills
    const calls = [];
    const t = await pageSetup({ ...EXAMPLE, skills: [{ id: 'acme-skill', source }] }, {}, {}, { syncSkills: (skills, opts) => { calls.push([skills.map((k) => k.id), opts.record]); return null; } });
    assert.deepStrictEqual(calls, [[['agentic-works-items'], '.config/agentic-works/own-skills.json'], [['acme-skill'], '.config/agentic-works/skills.json']]);
    await t.extension.deactivate();
    // with no company file, a start makes one call: the own one
    const none = [];
    const u = await pageSetup(null, {}, {}, { syncSkills: (skills, opts) => { none.push([skills.map((k) => k.id), opts.record]); return null; } });
    assert.deepStrictEqual(none, [[['agentic-works-items'], '.config/agentic-works/own-skills.json']]);
    await u.extension.deactivate();
    // the user's choices (src/skillChoices.js): a skill off by default, or turned off, isn't copied, and is said to be
    // turned off; agenticWorks.syncCompanySkills, the Skills list's switch, runs the company's pass again, with the
    // company file and the choices read afresh
    const picks = [];
    const v = await pageSetup({ ...EXAMPLE, skills: [{ id: 'acme-skill', source }, { id: 'acme-extra', source, default: false }] }, {}, {},
      { syncSkills: (skills, opts) => { if (opts.record === '.config/agentic-works/skills.json') picks.push([skills.map((k) => k.id), opts.off]); return { installed: [] }; } });
    assert.deepStrictEqual(picks, [[['acme-skill'], ['acme-extra']]]);
    require('../src/skillChoices').choose(home, [{ id: 'acme-skill', default: true }, { id: 'acme-extra', default: false }], { 'acme-skill': false, 'acme-extra': true });
    assert.deepStrictEqual(await v.run('agenticWorks.syncCompanySkills'), { installed: [] }, 'the pass\'s result, for the Skills list');
    assert.deepStrictEqual(picks[1], [['acme-extra'], ['acme-skill']]);
    await v.extension.deactivate();
  } finally {
    for (const [k, v] of Object.entries(was)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    fs.rmSync(home, { recursive: true, force: true });
  }
});

// agenticWorks.applySkillCatalog, the Skills list's switch for the company's skill catalog (a server marked skillCatalog):
// Connect your tools takes it out of Claude Code or puts it back; turned on and not connected (no token yet), the
// Connections page opens on Connect your tools. No catalog in the company file: nothing to do
test('agenticWorks.applySkillCatalog applies the catalog switch, and opens Connect your tools when on and not connected', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-home-'));
  const was = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  Object.assign(process.env, { HOME: home, USERPROFILE: home });
  try {
    const data = JSON.parse(JSON.stringify(EXAMPLE));
    data.mcpServers[0].skillCatalog = true;
    const s = await pageSetup(data);
    const pages = () => s.ui.panels.filter((p) => p.viewType === 'agenticWorks.connections');
    require('../src/skillChoices').chooseCatalog(home, 'docs', false);
    assert.strictEqual((await s.run('agenticWorks.applySkillCatalog')).id, 'docs');
    const t = s.fakes.made[0];
    assert.deepStrictEqual(t.calls.filter((c) => c[0] === 'applyCatalog'), [['applyCatalog', 'docs']]);
    assert.strictEqual(pages().length, 0, 'off: no page');
    require('../src/skillChoices').chooseCatalog(home, 'docs', true);
    t.set('docs', { state: 'checking' });
    await s.run('agenticWorks.applySkillCatalog');
    assert.strictEqual(pages().length, 0, 'a check under way: no page yet');
    t.set('docs', { state: 'notConnected' });
    await s.run('agenticWorks.applySkillCatalog');
    assert.strictEqual(pages().length, 1, 'on, and not connected: Connections opens');
    await s.extension.deactivate();
    // a start applies it when off (turned off while Agentic Works wasn't running); on, a start checks nothing
    const started = s.fakes.made.length;
    require('../src/skillChoices').chooseCatalog(home, 'docs', false);
    const w = await pageSetup(data);
    assert.deepStrictEqual(w.fakes.made[0].calls.filter((c) => c[0] === 'applyCatalog'), [['applyCatalog', 'docs']], 'off: applied at start');
    await w.extension.deactivate();
    require('../src/skillChoices').chooseCatalog(home, 'docs', true);
    const x = await pageSetup(data);
    assert.deepStrictEqual((x.fakes.made[0] || { calls: [] }).calls.filter((c) => c[0] === 'applyCatalog'), [], 'on: nothing at start');
    await x.extension.deactivate();
    assert.ok(started >= 1);
    const u = await pageSetup(EXAMPLE);
    assert.strictEqual(await u.run('agenticWorks.applySkillCatalog'), null);
    await u.extension.deactivate();
  } finally {
    for (const [k, v] of Object.entries(was)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    fs.rmSync(home, { recursive: true, force: true });
  }
});

// agenticWorks.skillCatalogList, the skill catalog's skills for the Skills tab's tree (note 101): what Connect your
// tools fetched with the saved token (Tools.catalogList); no catalog with a list, null; a throw, its words as the error
test('agenticWorks.skillCatalogList gives the catalog\'s skills as Connect your tools fetched them', async () => {
  const data = JSON.parse(JSON.stringify(EXAMPLE));
  data.mcpServers[0].skillCatalog = true;
  data.mcpServers[0].skillList = { url: 'https://mcp.example.com/skills/list' };
  const s = await pageSetup(data);
  const t = s.fakes.made[0] || await (async () => { await s.run('agenticWorks.skillCatalogList'); return s.fakes.made[0]; })();
  t.listAnswer = { skills: [{ name: 'data-load', version: '1.0.0', group: 'platform', description: 'Load data.' }] };
  assert.deepStrictEqual(await s.run('agenticWorks.skillCatalogList'), t.listAnswer);
  t.catalogList = async () => { throw new Error('boom'); };
  assert.deepStrictEqual(await s.run('agenticWorks.skillCatalogList'), { error: 'boom' });
  await s.extension.deactivate();
  const u = await pageSetup(EXAMPLE);
  assert.strictEqual(await u.run('agenticWorks.skillCatalogList'), null, 'no catalog: nothing to list');
  await u.extension.deactivate();
});

// the own skills' pass has a try of its own: when it throws, that is logged and the company's pass still runs
test('a start whose pass for Agentic Works\' own skills throws logs it, and still runs the company\'s', async () => {
  const calls = [];
  const syncSkills = (skills, opts) => {
    calls.push([skills.map((k) => k.id), opts.record]);
    if (calls.length === 1) throw new Error('the own pass broke');
    return null;
  };
  const s = await pageSetup({ ...EXAMPLE, skills: [{ id: 'acme-skill', source: 'acme-skill' }] }, {}, {}, { syncSkills });
  assert.deepStrictEqual(calls, [[['agentic-works-items'], '.config/agentic-works/own-skills.json'], [['acme-skill'], '.config/agentic-works/skills.json']]);
  const failed = s.ui.out.filter((l) => l.startsWith("Skills: the pass for Agentic Works' own failed: "));
  assert.strictEqual(failed.length, 1, s.ui.out.join('\n'));
  assert.ok(failed[0].includes('the own pass broke'), failed[0]);
  assert.ok(!s.ui.out.some((l) => l.startsWith('Skills: the pass failed')), 'the company\'s pass ran without failing');
  await s.extension.deactivate();
});

test('the skills and request guards read AGENTIC_WORKS_TEST_HARNESS_STRICT_GH: without it, a start runs the real pass, and the request is the home\'s', async () => {
  const env = setup();
  const { AgenticWorks, getStartedRequestFile } = env.extension;
  const output = { appendLine: () => {} };
  const real = require('../src/skills').syncSkills;
  try {
    delete process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH;
    assert.strictEqual(new AgenticWorks(env.base, [], output).syncSkills, real);
  } finally {
    process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH = '1';
  }
  assert.notStrictEqual(new AgenticWorks(env.base, [], output, { ghLogins: async () => [] }).syncSkills, real);
  const home = path.join(os.tmpdir(), 'someone');
  assert.strictEqual(getStartedRequestFile({}, home), path.join(home, '.config', 'agentic-works', 'open-get-started'));
  assert.strictEqual(getStartedRequestFile({ AGENTIC_WORKS_TEST_HARNESS_STRICT_GH: '1' }, home), null);
  assert.strictEqual(getStartedRequestFile({ AGENTIC_WORKS_TEST_HARNESS_STRICT_GH: '1', AGENTIC_WORKS_GET_STARTED_REQUEST: '/r' }, home), '/r');
});

test('the walkthrough\'s finished record is the home\'s, beside the request; a named file instead; none under the tests unless named', () => {
  setup();
  const { finishedFile } = require('../src/getStarted');
  const home = path.join(os.tmpdir(), 'someone');
  assert.strictEqual(finishedFile({}, home), path.join(home, '.config', 'agentic-works', 'get-started-finished'));
  assert.strictEqual(finishedFile({ AGENTIC_WORKS_GET_STARTED_FINISHED: '/f' }, home), '/f');
  assert.strictEqual(finishedFile({ AGENTIC_WORKS_TEST_HARNESS_STRICT_GH: '1' }, home), null);
  assert.strictEqual(finishedFile({ AGENTIC_WORKS_TEST_HARNESS_STRICT_GH: '1', AGENTIC_WORKS_GET_STARTED_FINISHED: '/f' }, home), '/f');
});

test('a reply after the page closed is dropped quietly', async () => {
  const s = await pageSetup(null); let finish;
  s.ui.commands['perch.connectClaude.request'] = () => new Promise((r) => { finish = r; });
  const pending = s.page.receive({ type: 'agents', request: { type: 'subscription' } });
  s.page.dispose(); finish([{ type: 'saved', way: 'subscription', terminalNote: '' }]);
  await pending;   // resolves, nothing thrown, nothing logged as an error
  const n = s.page.posted.length;
  await tick();
  assert.strictEqual(s.page.posted.length, n, 'nothing posted to the closed page');
  assert.deepStrictEqual(s.ui.out, []);
  await s.extension.deactivate();
});

test('the Jira form is filled from the company file: a user-level jira.site wins, a workspace one is ignored; never a token', async () => {
  const company = { ...EXAMPLE, jira: { site: 'https://example.atlassian.net', email: 'you@example.com', token: 'tok-company-1' } };
  let s = await pageSetup(company);
  assert.deepStrictEqual((await s.stateOf()).jira, { rowId: '', site: 'https://example.atlassian.net', email: 'you@example.com', form: true });
  assert.ok(!JSON.stringify(s.page.posted).includes('tok-company-1'), 'a token in the company file is never sent');
  // a workspace-level jira.site: get() would return it, but only the user's scope counts
  s.ui.config['jira.site'] = 'https://workspace.example.com';
  s.ui.inspect['jira.site'] = { workspaceValue: 'https://workspace.example.com' };
  s.ui.changeConfig(['jira.site']);
  assert.strictEqual((await s.stateOf()).jira.site, 'https://example.atlassian.net', 'a workspace value is ignored');
  // a user-level jira.site wins over the company file's
  s.ui.inspect['jira.site'] = { globalValue: 'https://mine.example.com', workspaceValue: 'https://workspace.example.com' };
  s.ui.changeConfig(['jira.site']);
  assert.deepStrictEqual((await s.stateOf()).jira, { rowId: '', site: 'https://mine.example.com', email: 'you@example.com', form: true });
  await s.extension.deactivate();
  // a bad site or email in the company file: dropped, with a note in the output; the rest of the file still loads
  s = await pageSetup({ ...EXAMPLE, jira: { site: 'http://example.atlassian.net', email: 'not an email' } });
  const st = await s.stateOf();
  assert.deepStrictEqual(st.jira, { rowId: '', site: '', email: '', form: true });
  assert.strictEqual(st.claude.companyGateway, 'Example Gateway');
  assert.ok(s.ui.out.some((l) => l.includes('jira.site: must be an https URL')), s.ui.out.join('\n'));
  assert.ok(s.ui.out.some((l) => l.includes('jira.email: must be an email address')));
  await s.extension.deactivate();
});

test('jiraForm goes to jay.signInWith; its answer comes back; the token is in neither the page\'s messages nor the output', async () => {
  const s = await pageSetup(null, { 'jira.site': 'example.atlassian.net' });
  assert.deepStrictEqual((await s.stateOf()).jira, { rowId: '', site: 'example.atlassian.net', email: '', form: true });
  const got = [];
  s.ui.commands['jay.signInWith'] = async (m) => { got.push(m); return 'That API token was not accepted.'; };
  const form = { type: 'jiraForm', site: 'example.atlassian.net', email: 'a@example.com', token: 'tok-secret-7' };
  await s.page.receive(form);
  assert.deepStrictEqual(got, [{ site: 'example.atlassian.net', email: 'a@example.com', token: 'tok-secret-7' }]);
  assert.deepStrictEqual(s.page.posted.pop(), { type: 'jira', error: 'That API token was not accepted.' });
  s.ui.commands['jay.signInWith'] = async () => null;
  await s.page.receive(form);
  assert.deepStrictEqual(s.page.posted.pop(), { type: 'jira', error: null });
  delete s.ui.commands['jay.signInWith'];
  await s.page.receive(form);
  assert.deepStrictEqual(s.page.posted.pop(), { type: 'jira', error: "Jira & Confluence isn't running." });
  assert.ok(!JSON.stringify(s.page.posted).includes('tok-secret-7') && !s.ui.out.some((l) => l.includes('tok-secret-7')));
  await s.extension.deactivate();
  const t = await pageSetup(null, { 'jira.signIn.tokenFile': '~/.other-token.json' });
  assert.strictEqual((await t.stateOf()).jira.form, false, 'a token file of its own: no form');
  await t.extension.deactivate();
});

test('teamsSignIn with a company row signs that row in without opening Connect Your Tools; without one, chirp.signIn and waiting until chirp.signedIn', async () => {
  let s = await pageSetup(EXAMPLE, { 'teams.signIn.tokenFile': '~/.example-token.json', 'jira.signIn.tokenFile': '~/.t/credentials.json' });
  const st = await s.stateOf();
  assert.deepStrictEqual([st.teams.rowId, st.jira.rowId], ['mail', 'tickets']);
  const [t] = s.fakes.made;
  assert.deepStrictEqual(t.calls, [['checkAll']], 'opening the page checks every row once');
  await s.page.receive({ type: 'teamsSignIn' });
  assert.deepStrictEqual(t.calls.slice(1), [['connectMcpTool', 'mail', 'function']]);
  assert.ok(!s.ui.panels.some((p) => p.viewType === 'agenticWorks.tools'), 'no Connect Your Tools panel');
  const revealed = s.page.revealed;
  t.onPrompt();
  assert.strictEqual(s.page.revealed, revealed + 1, 'a sign-in prompt shows the page');
  await s.extension.deactivate();

  s = await pageSetup(null);
  const signIns = []; let finish;
  s.ui.commands['chirp.signIn'] = () => { signIns.push('chirp'); return new Promise((r) => { finish = r; }); };
  const pending = s.page.receive({ type: 'teamsSignIn' });
  assert.deepStrictEqual(signIns, ['chirp']);
  assert.strictEqual((await s.step('teams')).waiting, 'Finish signing in in your browser.');
  await s.run('setContext', 'chirp.signedIn', true);
  finish(); await pending;
  assert.deepStrictEqual([(await s.step('teams')).waiting, (await s.step('teams')).done, (await s.stateOf()).teams.note], ['', true, '']);
  await s.extension.deactivate();
});

test('teamsSignIn that resolves without signing in (cancelled, failed, offline, admin approval): the waiting line goes and a note says so', async () => {
  const s = await pageSetup(null);
  let finish;
  s.ui.commands['chirp.signIn'] = () => new Promise((r) => { finish = r; });
  const pending = s.page.receive({ type: 'teamsSignIn' });
  assert.deepStrictEqual([(await s.step('teams')).waiting, (await s.stateOf()).teams.note], ['Finish signing in in your browser.', '']);
  finish(); await pending;
  const NOTE = "Teams isn't signed in. Try again, or see the Teams view for why.";
  assert.deepStrictEqual([(await s.step('teams')).waiting, (await s.step('teams')).done, (await s.stateOf()).teams.note], ['', false, NOTE]);
  // trying again: the note goes while it waits; signed in later: no note
  s.ui.commands['chirp.signIn'] = () => new Promise((r) => { finish = r; });
  const again = s.page.receive({ type: 'teamsSignIn' });
  assert.deepStrictEqual([(await s.step('teams')).waiting, (await s.stateOf()).teams.note], ['Finish signing in in your browser.', '']);
  finish(); await again;
  assert.strictEqual((await s.stateOf()).teams.note, NOTE);
  await s.run('setContext', 'chirp.signedIn', true);
  assert.deepStrictEqual([(await s.step('teams')).done, (await s.stateOf()).teams.note], [true, '']);
  await s.extension.deactivate();
});

test('the Teams sign-in from the page is in place: its code shows in the step, Copy code & open and Cancel go to Teams; never logged', async () => {
  const s = await pageSetup(null);
  const calls = []; let finish;
  s.ui.commands['chirp.signIn'] = (...a) => { calls.push(['signIn', ...a]); return new Promise((r) => { finish = r; }); };
  s.ui.commands['chirp.signInCode'] = async () => ({ userCode: 'WXYZ-9876', verificationUri: 'https://microsoft.com/devicelogin' });
  s.ui.commands['chirp.copyCode'] = async () => { calls.push(['copyCode']); };
  s.ui.commands['chirp.cancelSignIn'] = async () => { calls.push(['cancelSignIn']); finish(); };
  const pending = s.page.receive({ type: 'teamsSignIn' });
  assert.deepStrictEqual(calls, [['signIn', { inPlace: true }]], 'chirp.signIn in place');
  assert.strictEqual((await s.stateOf()).teams.code, null, 'no code yet');
  await s.run('setContext', 'chirp.signInCodeWaiting', true);
  await tick();
  const st = await s.stateOf();
  assert.deepStrictEqual(st.teams.code, { userCode: 'WXYZ-9876', verificationUri: 'https://microsoft.com/devicelogin' });
  assert.strictEqual(st.steps.find((x) => x.id === 'teams').waiting, 'Finish signing in in your browser.', 'the waiting line stays');
  await s.page.receive({ type: 'teamsCopyCode' });
  await s.page.receive({ type: 'teamsCancel' });
  assert.deepStrictEqual(calls.slice(1), [['copyCode'], ['cancelSignIn']]);
  await s.run('setContext', 'chirp.signInCodeWaiting', false);
  await pending;
  assert.strictEqual((await s.stateOf()).teams.code, null, 'cancelled: the code goes');
  assert.ok(!s.ui.out.some((l) => l.includes('WXYZ-9876')), 'the code is never logged');
  // signed in while the code still waits: it goes too
  const again = s.page.receive({ type: 'teamsSignIn' });
  await s.run('setContext', 'chirp.signInCodeWaiting', true);
  await tick();
  assert.strictEqual((await s.stateOf()).teams.code.userCode, 'WXYZ-9876');
  await s.run('setContext', 'chirp.signedIn', true);
  assert.strictEqual((await s.stateOf()).teams.code, null, 'signed in: no code');
  finish(); await again;
  // Agentic Works: Sign In to Teams elsewhere (the walkthrough, the palette): Teams' own, not in place
  calls.length = 0;
  const palette = s.run('agenticWorks.teamsSignIn');
  assert.deepStrictEqual(calls, [['signIn']], 'not in place');
  finish(); await palette;
  await s.extension.deactivate();
});

test('a code waiting for a sign-in the page did not start is not shown in it', async () => {
  const s = await pageSetup(null);
  s.ui.commands['chirp.signInCode'] = async () => ({ userCode: 'WXYZ-9876', verificationUri: 'https://microsoft.com/devicelogin' });
  await s.run('setContext', 'chirp.signInCodeWaiting', true);
  await tick();
  assert.strictEqual((await s.stateOf()).teams.code, null);
  await s.page.receive({ type: 'teamsCopyCode' });   // nothing waits for the page: no copy
  await s.extension.deactivate();
});

// teams.codeCommand: Copy code & open runs the company's program for Microsoft's code page (a browser the company's other
// sign-ins share): the page's URL its last argument, the code in AGENTIC_WORKS_DEVICE_CODE and never in argv
function codeHelper() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-codecmd-'));
  temps.push(dir);
  const h = { out: path.join(dir, 'out.json'), stopped: path.join(dir, 'stopped'), script: path.join(dir, 'helper.js') };
  fs.writeFileSync(h.script, `const fs = require('fs');
fs.writeFileSync(${JSON.stringify(h.out)}, JSON.stringify({ argv: process.argv.slice(2), code: process.env.AGENTIC_WORKS_DEVICE_CODE || '', email: process.env.EXAMPLE_EMAIL || '' }));
process.on('SIGTERM', () => { fs.writeFileSync(${JSON.stringify(h.stopped)}, 'yes'); process.exit(0); });
setInterval(() => {}, 1000);\n`);
  return h;
}
async function codeWaiting(s, calls) {
  let finish;
  s.ui.commands['chirp.signIn'] = () => new Promise((r) => { finish = r; });
  s.ui.commands['chirp.signInCode'] = async () => ({ userCode: 'WXYZ-9876', verificationUri: 'https://microsoft.com/devicelogin' });
  s.ui.commands['chirp.copyCode'] = async () => { calls.push('copyCode'); };
  const pending = s.page.receive({ type: 'teamsSignIn' });
  await s.run('setContext', 'chirp.signInCodeWaiting', true);
  await tick();
  return async () => { finish(); await pending; };
}

test('teams.codeCommand: Copy code & open runs it with the code in its environment and copies the code; it is stopped once the code stops waiting', async () => {
  const h = codeHelper();
  const company = { ...EXAMPLE, email: { domain: 'example.com', env: 'EXAMPLE_EMAIL' }, teams: { codeCommand: [process.execPath, h.script, '--device-code'] } };
  const s = await pageSetup(company, {}, { 'agenticWorks.email': 'you@example.com' });
  const calls = [];
  const done = await codeWaiting(s, calls);
  await s.page.receive({ type: 'teamsCopyCode' });
  await until(() => fs.existsSync(h.out));
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(h.out, 'utf8')),
    { argv: ['--device-code', 'https://microsoft.com/devicelogin'], code: 'WXYZ-9876', email: 'you@example.com' });
  assert.deepStrictEqual([calls, s.ui.clipboard, s.ui.opened], [[], ['WXYZ-9876'], []], "the code copied too; not Teams' own Copy code & open, nor the browser");
  // signed in (or cancelled): the code stops waiting, and the program and its window go
  await s.run('setContext', 'chirp.signInCodeWaiting', false);
  await until(() => fs.existsSync(h.stopped));
  assert.ok(fs.existsSync(h.stopped), 'stopped');
  await done();
  assert.ok(!s.ui.out.some((l) => l.includes('WXYZ-9876')), 'the code is never logged');
  await s.extension.deactivate();
});

test("teams.codeCommand that can't be started: Microsoft's page opens in the browser, the code on the clipboard", async () => {
  const s = await pageSetup({ ...EXAMPLE, teams: { codeCommand: [path.join(os.tmpdir(), 'agentic-works-no-such-helper')] } });
  const calls = [];
  const done = await codeWaiting(s, calls);
  await s.page.receive({ type: 'teamsCopyCode' });
  await until(() => s.ui.opened.length > 0);
  assert.deepStrictEqual([calls, s.ui.clipboard, s.ui.opened], [[], ['WXYZ-9876'], ['https://microsoft.com/devicelogin']]);
  assert.ok(s.ui.out.some((l) => /Teams/.test(l) && /ENOENT/.test(l)), s.ui.out.join('\n'));
  assert.ok(!s.ui.out.some((l) => l.includes('WXYZ-9876')), 'the code is never logged');
  await done();
  await s.extension.deactivate();
});

// ---- gateway.openTabOnTalk: the talk step's Claude tab opens by itself
const AUTO = { ...EXAMPLE, gateway: { ...EXAMPLE.gateway, openTabOnTalk: true } };
// perch.sessionCount and perch.openGatewayTab, faked: `count` and `answer` are what they say, each call recorded
function fakePerch(s, { count = 0, answer = 'opened' } = {}) {
  const f = { calls: [], args: [], count, answer };
  s.ui.commands['perch.sessionCount'] = () => { f.calls.push('sessionCount'); return typeof f.count === 'function' ? f.count() : f.count; };
  s.ui.commands['perch.openGatewayTab'] = (...a) => { f.calls.push('openGatewayTab'); f.args.push(a); return typeof f.answer === 'function' ? f.answer() : f.answer; };
  return f;
}
const settle = async () => { for (let i = 0; i < 10; i++) await tick(); };
// a tab 'opened' waits up to a second for its editor group (besideWalkthrough), which the stub never makes
const until = async (pred) => { for (let i = 0; i < 300 && !pred(); i++) await new Promise((r) => setTimeout(r, 10)); };

test('openTabOnTalk: no tab before the gateway is ready, nor after a Not Now; one once it is ready, then never again', async () => {
  const s = await pageSetup(AUTO);
  const f = fakePerch(s);
  let st = await s.stateOf();
  assert.deepStrictEqual(st.agents, { autoTab: true, openTab: false }, 'the step says a tab opens; not ready, so no Open Claude Tab');
  assert.ok(st.steps.find((x) => x.id === 'agents').details.includes('by itself'), 'the details say so too');
  await s.page.receive({ type: 'notNow', step: 'claude' });
  await settle();
  assert.strictEqual((await s.step('claude')).done, true);
  assert.deepStrictEqual(f.calls, [], 'skipped with Not Now: no tab');
  await s.run('setContext', 'perch.gatewayReady', true);
  await until(() => s.store.get('agenticWorks.getStarted.autoTabOpened'));
  assert.deepStrictEqual(f.calls, ['sessionCount', 'openGatewayTab'], 'the gateway ready: the tab opens');
  assert.strictEqual(s.store.get('agenticWorks.getStarted.autoTabOpened'), true, 'and that is recorded');
  await s.run('setContext', 'perch.sessionOpen', true);
  await s.run('setContext', 'perch.gatewayReady', true);
  await s.run('setContext', 'perch.sessionOpen', false);
  await settle();
  assert.deepStrictEqual(f.calls, ['sessionCount', 'openGatewayTab'], 'once only, even once it is closed');
  st = await s.stateOf();
  assert.strictEqual(st.agents.openTab, true, 'closed: Open Claude Tab');
  await s.page.receive({ type: 'openTab' });
  assert.deepStrictEqual(f.calls.slice(2), ['openGatewayTab'], 'Open Claude Tab: the same command');
  assert.deepStrictEqual(f.args, [[{ fill: 'Hello' }], [{ fill: 'Hello' }]], '"Hello" typed in the tab, by itself and with Open Claude Tab');
  await s.extension.deactivate();
});

// ---- the gateway's key checked with the gateway (Sean, 2026-11-27: the gateway steps were ticked with a blocked key)
test('a company gateway: talking to it is ticked by the gateway answering, not by a message sent', async () => {
  const s = await pageSetup(EXAMPLE);
  await s.run('setContext', 'perch.messageSent', true);
  assert.strictEqual((await s.step('agents')).done, false, 'a message sent may have been refused');
  await s.run('setContext', 'perch.gatewayAnswered', true);
  assert.strictEqual((await s.step('agents')).done, true, 'the gateway answered');
  await s.extension.deactivate();
});

// Talk is onboarding, not the connection's state, which the Connections page shows: once done it stays done, whatever the
// gateway says later (Sean, 2026-12-12: "this one specifically is just to help people on-board. so, if we lose connection
// to the gateway or not should not un-check it")
test('a refused key: Connect and the tab record cleared, the reason shown, Talk kept; a working key ticks Connect again', async () => {
  const s = await pageSetup(AUTO, {}, { 'agenticWorks.getStarted.done': { github: true, claude: true, agents: true },
    'agenticWorks.getStarted.autoTabOpened': true });
  const f = fakePerch(s);
  let st = await s.stateOf();
  assert.strictEqual(st.claude.refused, null, 'nothing refused yet');
  await s.run('setContext', 'perch.gatewayRefused', 'Key is blocked');
  await settle();
  st = await s.stateOf();
  assert.deepStrictEqual(st.steps.filter((x) => x.done).map((x) => x.id), ['github', 'agents'], 'Connect is not done any more; Talk still is');
  assert.deepStrictEqual(st.claude.refused, { reason: 'Key is blocked' }, 'the step says why');
  assert.strictEqual(s.store.get('agenticWorks.getStarted.autoTabOpened'), undefined, 'the tab record cleared');
  assert.deepStrictEqual(s.store.get('agenticWorks.getStarted.done'), { github: true, agents: true }, 'and that is kept');
  assert.deepStrictEqual(f.calls, [], 'no tab on a refused key');
  // a new key the gateway takes: ready, Connect done again; no tab, as Talk is done (someone who has talked to it)
  await s.run('setContext', 'perch.gatewayRefused', false);
  await s.run('setContext', 'perch.gatewayReady', true);
  await settle();
  st = await s.stateOf();
  assert.deepStrictEqual([st.claude.refused, (await s.step('claude')).done, (await s.step('agents')).done, f.calls], [null, true, true, []]);
  // refused with no reason given
  await s.run('setContext', 'perch.gatewayRefused', true);
  assert.deepStrictEqual((await s.stateOf()).claude.refused, { reason: '' });
  await s.extension.deactivate();
});

test('a refused key before Talk was done: a working key opens the tab with Hello typed in, as for someone new', async () => {
  const s = await pageSetup(AUTO, {}, { 'agenticWorks.getStarted.done': { github: true, claude: true },
    'agenticWorks.getStarted.autoTabOpened': true });
  const f = fakePerch(s);
  await s.run('setContext', 'perch.gatewayRefused', 'Key is blocked');
  await settle();
  assert.deepStrictEqual([s.store.get('agenticWorks.getStarted.done'), s.store.get('agenticWorks.getStarted.autoTabOpened')], [{ github: true }, undefined]);
  await s.run('setContext', 'perch.gatewayRefused', false);
  await s.run('setContext', 'perch.gatewayReady', true);
  await settle();
  assert.strictEqual(f.calls[0], 'sessionCount', 'the tab is on its way within a settle: the no-tab check above is not too early');
  await until(() => s.store.get('agenticWorks.getStarted.autoTabOpened'));
  assert.deepStrictEqual([f.calls, f.args[0]], [['sessionCount', 'openGatewayTab'], [{ fill: 'Hello' }]]);
  assert.strictEqual((await s.step('claude')).done, true);
  await s.extension.deactivate();
});

test('a first run (asked for by the request file): the gateway ready opens a chat tab, even with Talk done and the tab opened before', async () => {
  const s = await pageSetup(AUTO, {}, { 'agenticWorks.getStarted.done': { claude: true, agents: true }, 'agenticWorks.getStarted.autoTabOpened': true });
  const f = fakePerch(s, { count: 2 });
  s.agenticWorks.getStarted.firstRun();
  await settle();
  assert.deepStrictEqual(f.calls, [], 'not before the gateway is ready (its key is being checked)');
  await s.run('setContext', 'perch.gatewayReady', true);
  await until(() => f.calls.includes('openGatewayTab'));
  assert.deepStrictEqual(f.calls, ['openGatewayTab'], 'other Perch tabs open: the gateway tab is shown or opened all the same');
  assert.deepStrictEqual(f.args, [[]], 'Talk done: nothing typed in it (Sean: "do not enter hello message for the case")');
  await s.run('setContext', 'perch.gatewayReady', true);
  await settle();
  assert.deepStrictEqual(f.calls, ['openGatewayTab'], 'once');
  await s.extension.deactivate();
});

test('a first run with Talk not done yet: the tab has "Hello" typed in, as for anyone new', async () => {
  const s = await pageSetup(AUTO);
  const f = fakePerch(s);
  s.agenticWorks.getStarted.firstRun();
  await s.run('setContext', 'perch.gatewayReady', true);
  await until(() => f.calls.includes('openGatewayTab'));
  assert.deepStrictEqual(f.args, [[{ fill: 'Hello' }]]);
  await s.extension.deactivate();
});

test('a first run with a refused key or no gateway: no chat tab', async () => {
  const s = await pageSetup(AUTO, {}, { 'agenticWorks.getStarted.done': { agents: true } });
  const f = fakePerch(s);
  s.agenticWorks.getStarted.firstRun();
  await s.run('setContext', 'perch.gatewayRefused', 'Key is blocked');
  await s.run('setContext', 'perch.gatewayReady', false);
  await settle();
  assert.deepStrictEqual(f.calls, []);
  await s.extension.deactivate();
});

test('openTabOnTalk: a Perch tab open already, the marker set, the step done, Agents off, or the page closed: no tab', async () => {
  let s = await pageSetup(AUTO);
  let f = fakePerch(s, { count: 1 });
  await s.run('setContext', 'perch.gatewayReady', true);
  await settle();
  assert.deepStrictEqual(f.calls, ['sessionCount'], 'a tab is open (restored, the first start\'s, the side bar\'s): none opened');
  await s.run('setContext', 'perch.gatewayReady', true);
  await settle();
  assert.deepStrictEqual(f.calls, ['sessionCount'], 'not asked again in this window');
  assert.strictEqual(s.store.get('agenticWorks.getStarted.autoTabOpened'), undefined, 'nothing opened, nothing recorded');
  await s.extension.deactivate();

  s = await pageSetup(AUTO, {}, { 'agenticWorks.getStarted.autoTabOpened': true });
  f = fakePerch(s);
  await s.run('setContext', 'perch.gatewayReady', true);
  await settle();
  assert.deepStrictEqual(f.calls, [], 'opened once before (a reload since): none');
  await s.extension.deactivate();

  s = await pageSetup(AUTO, {}, { 'agenticWorks.getStarted.done': { agents: true } });
  f = fakePerch(s);
  await s.run('setContext', 'perch.gatewayReady', true);
  await settle();
  assert.deepStrictEqual(f.calls, [], 'the talk step done: none');
  await s.extension.deactivate();

  s = await pageSetup(AUTO, { 'agenticWorks.agents.enabled': false });
  f = fakePerch(s);
  await s.run('setContext', 'perch.gatewayReady', true);
  await settle();
  assert.deepStrictEqual(f.calls, [], 'Agents off: none');
  await s.extension.deactivate();

  s = await pageSetup(AUTO);
  f = fakePerch(s);
  s.page.dispose();
  await s.run('setContext', 'perch.gatewayReady', true);
  await settle();
  assert.deepStrictEqual(f.calls, [], 'the page closed: none');
  await s.extension.deactivate();

  // without the opt-in: as before
  s = await pageSetup(EXAMPLE);
  f = fakePerch(s);
  await s.run('setContext', 'perch.gatewayReady', true);
  await settle();
  assert.deepStrictEqual([f.calls, (await s.stateOf()).agents], [[], { autoTab: false, openTab: false }]);
  assert.ok(!(await s.step('agents')).details.includes('by itself'));
  await s.extension.deactivate();
});

test('openTabOnTalk: one open at a time; a failed one is tried again a few times, then Open Claude Tab is offered', async () => {
  let s = await pageSetup(AUTO);
  let f = fakePerch(s);
  let release;
  f.count = () => new Promise((r) => { release = r; });
  await s.run('setContext', 'perch.gatewayReady', true);
  await s.run('setContext', 'perch.claudeConnected', true);
  await s.run('setContext', 'perch.gatewayReady', true);
  await settle();
  assert.deepStrictEqual(f.calls, ['sessionCount'], 'refreshes while one is out start no other');
  assert.strictEqual((await s.stateOf()).agents.openTab, false, 'no Open Claude Tab while it is out');
  release(0);
  await settle();
  assert.deepStrictEqual(f.calls, ['sessionCount', 'openGatewayTab']);
  await s.extension.deactivate();

  s = await pageSetup(AUTO);
  f = fakePerch(s, { answer: 'failed' });
  s.agenticWorks.getStarted.autoTabRetriesMs = [5, 5];
  await s.run('setContext', 'perch.gatewayReady', true);
  await settle();
  assert.strictEqual((await s.stateOf()).agents.openTab, false, 'a retry waits: no Open Claude Tab yet');
  await new Promise((r) => setTimeout(r, 60));
  await settle();
  assert.deepStrictEqual(f.calls.filter((c) => c === 'openGatewayTab').length, 3, 'tried, then tried again twice');
  assert.strictEqual(s.store.get('agenticWorks.getStarted.autoTabOpened'), undefined, 'a failed open records nothing');
  assert.strictEqual((await s.stateOf()).agents.openTab, true, 'Open Claude Tab');
  f.answer = () => { throw new Error('no Perch'); };
  await s.page.receive({ type: 'openTab' });
  assert.strictEqual(s.store.get('agenticWorks.getStarted.autoTabOpened'), undefined);
  f.answer = 'opened';
  await s.page.receive({ type: 'openTab' });
  assert.strictEqual(s.store.get('agenticWorks.getStarted.autoTabOpened'), true, 'Open Claude Tab opened it: recorded');
  await s.extension.deactivate();
});

test('jiraSignIn with a company row signs it in in place; tool messages go to Connect Your Tools\' host; rows are sent on ready', async () => {
  const s = await pageSetup(EXAMPLE, { 'jira.signIn.tokenFile': '~/.t/credentials.json' });
  assert.deepStrictEqual(s.page.posted.filter((m) => m.type === 'rows').pop().rows.map((r) => r.id), ['docs', 'mail', 'tickets']);
  const [t] = s.fakes.made;
  await s.page.receive({ type: 'jiraSignIn' });
  assert.deepStrictEqual(t.calls.pop(), ['connectCommand', 'tickets']);
  await s.page.receive({ type: 'tool', message: { type: 'token', id: 'docs', token: 'tool-secret-3' } });
  assert.deepStrictEqual(t.calls.pop(), ['saveToken', 'docs', 'tool-secret-3']);
  await s.page.receive({ type: 'tool', message: { type: 'connect', id: 'mail' } });
  assert.deepStrictEqual(t.calls.pop(), ['connectMcpTool', 'mail', 'function']);
  assert.ok(!s.ui.panels.some((p) => p.viewType === 'agenticWorks.tools'));
  assert.ok(!JSON.stringify(s.page.posted).includes('tool-secret-3') && !s.ui.out.some((l) => l.includes('tool-secret-3')));
  await s.extension.deactivate();
});

test('the secret check step: on by default, done only when pressed; Turn it on clears an off at the user or workspace level', async () => {
  const s = await pageSetup(null);
  let st = await s.stateOf();
  assert.deepStrictEqual(st.steps.find((x) => x.id === 'secrets'), { ...st.steps.find((x) => x.id === 'secrets'), name: 'Check messages for secrets', done: false });
  assert.ok(st.steps.find((x) => x.id === 'secrets').details.includes('Not a secret'), 'the details say how to let a test value through');
  assert.deepStrictEqual(st.secretCheck, { on: true, offHere: false }, 'unset: on (the default)');
  // Keep it on: done, nothing written
  await s.page.receive({ type: 'secretsOn' });
  assert.strictEqual((await s.step('secrets')).done, true);
  assert.deepStrictEqual(s.ui.updates.filter((u) => u[0].startsWith('agents.secretCheck')), []);
  await s.extension.deactivate();
  // off in the user's settings: Turn it on takes the off away, so the default (on) holds
  const g = await pageSetup(null, { 'agents.secretCheck.enabled': false });
  assert.deepStrictEqual((await g.stateOf()).secretCheck, { on: false, offHere: false });
  await g.page.receive({ type: 'secretsOn' });
  assert.deepStrictEqual(g.ui.updates.filter((u) => u[0] === 'agents.secretCheck.enabled'), [['agents.secretCheck.enabled', undefined, 1]]);
  st = await g.stateOf();
  assert.deepStrictEqual([st.secretCheck, st.steps.find((x) => x.id === 'secrets').done], [{ on: true, offHere: false }, true]);
  await g.extension.deactivate();
  // off for this workspace (Off for this repo): said, and Turn it on takes that off away too
  const w = await pageSetup(null, { 'agents.secretCheck.enabled': false });
  w.ui.inspect['agents.secretCheck.enabled'] = { workspaceValue: false };
  w.ui.changeConfig(['agents.secretCheck.enabled']);
  assert.deepStrictEqual((await w.stateOf()).secretCheck, { on: false, offHere: true });
  await w.page.receive({ type: 'secretsOn' });
  assert.deepStrictEqual(w.ui.updates.filter((u) => u[0] === 'agents.secretCheck.enabled'), [['agents.secretCheck.enabled', undefined, 2]]);
  await w.extension.deactivate();
  // Not Now leaves it as it is
  const n = await pageSetup(null, { 'agents.secretCheck.enabled': false });
  await n.page.receive({ type: 'notNow', step: 'secrets' });
  assert.deepStrictEqual([(await n.step('secrets')).done, n.ui.updates.length], [true, 0]);
  await n.extension.deactivate();
});

test('Not Now, Turn On, Done and All settings run the walkthrough\'s commands and tick their steps; New tab opens one', async () => {
  const s = await pageSetup(EXAMPLE);
  const ran = [];
  for (const id of ['agenticWorks.connectClaudeNotNow', 'agenticWorks.toolsNotNow', 'agenticWorks.codebaseSearchNotNow', 'agenticWorks.codebaseSearchOn', 'agenticWorks.openSettings', 'agenticWorks.newClaudeTab', 'agenticWorks.newCodexTab']) {
    s.ui.commands[id] = (...a) => { ran.push(id); if (id.startsWith('agenticWorks.new')) ran.push(a); };
  }
  await s.page.receive({ type: 'notNow', step: 'claude' });
  assert.deepStrictEqual(ran, ['agenticWorks.connectClaudeNotNow']);
  assert.strictEqual((await s.step('claude')).done, true);
  await s.page.receive({ type: 'notNow', step: 'tools' });
  await s.page.receive({ type: 'codebaseOn' });
  await s.page.receive({ type: 'openSettings' });
  await s.page.receive({ type: 'newTab', kind: 'claude' });
  await s.page.receive({ type: 'newTab', kind: 'codex' });
  await s.page.receive({ type: 'notNow', step: 'nope' });
  assert.deepStrictEqual(ran.slice(1), ['agenticWorks.toolsNotNow', 'agenticWorks.codebaseSearchOn', 'agenticWorks.openSettings', 'agenticWorks.newClaudeTab', [{ fill: 'Hello' }], 'agenticWorks.newCodexTab', [{ fill: 'Hello' }]], 'a new tab has "Hello" typed in it');
  assert.deepStrictEqual((await s.stateOf()).steps.filter((x) => x.done).map((x) => x.id), ['claude', 'tools', 'codebase', 'parts']);
  await s.extension.deactivate();
  const p = await pageSetup(null);
  await p.page.receive({ type: 'partsDone' });
  assert.strictEqual((await p.step('parts')).done, true);
  await p.extension.deactivate();
});

test('the skill pack step: its button runs perch.chooseSkillPack, and it is done once perch.skillPackChosen is set (note 116)', async () => {
  const s = await pageSetup(null);
  const ran = [];
  s.ui.commands['perch.chooseSkillPack'] = () => { ran.push('perch.chooseSkillPack'); };
  const st = await s.stateOf();
  assert.deepStrictEqual(st.steps.find((x) => x.id === 'skillPack').name, 'Agentic Development Skill Pack');
  assert.strictEqual(st.steps.find((x) => x.id === 'skillPack').done, false);
  await s.page.receive({ type: 'chooseSkillPack' });
  assert.deepStrictEqual(ran, ['perch.chooseSkillPack']);
  await s.run('setContext', 'perch.skillPackChosen', true);
  assert.strictEqual((await s.step('skillPack')).done, true);
  await s.extension.deactivate();
  const n = await pageSetup(null);
  await n.page.receive({ type: 'notNow', step: 'skillPack' });
  assert.strictEqual((await n.step('skillPack')).done, true, 'Not Now ticks it without a command');
  assert.strictEqual(n.ui.contexts['perch.skillPackChosen'], true, "and the walkthrough's step too (its completion is that context)");
  await n.extension.deactivate();
});

test('the skill pack step names the pack new chats get: the company file\'s, else Trivialpowers; Not Now stores no pick (note 116)', async () => {
  const { PACKS } = require('../parts/agents/src/skillPacks');
  const details = async (company) => {
    const s = await pageSetup(company);
    const d = (await s.step('skillPack')).details;
    await s.extension.deactivate();
    return d;
  };
  assert.ok((await details({ ...EXAMPLE, skillPack: { default: 'tstack' } })).includes('Until you pick, new chats get tstack.'));
  assert.ok((await details({ ...EXAMPLE, skillPack: { default: 'none' } })).includes('new chats get no skill pack.'));
  assert.ok((await details({ ...EXAMPLE })).includes('new chats get Trivialpowers.'), 'a company file with no section');
  assert.ok((await details(null)).includes('new chats get Trivialpowers.'), 'no company file');
  for (const p of PACKS) assert.ok((await details({ ...EXAMPLE, skillPack: { default: p.id } })).includes(`new chats get ${p.label}.`), p.id);
  const n = await pageSetup(null);
  await n.page.receive({ type: 'notNow', step: 'skillPack' });
  await n.stateOf();
  assert.strictEqual(n.store.get('perch.skillPack.default'), undefined, 'Not Now stores no pick');
  await n.extension.deactivate();
});

// The page's part switch does Choose your parts but doesn't finish the walkthrough: its part is about to show or hide
// its steps, and a refused stop puts it back. A part left off finishes it at the next start (review, 2026-12-13: a
// moment with steps hidden had written the record for good)
test('a part switched on the page doesn\'t finish the walkthrough (off and put back, or on); one left off does at the next start', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-finished-'));
  temps.push(dir);
  const file = path.join(dir, 'get-started-finished');
  process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = file;
  const all = ['github', 'claude', 'agents', 'skillPack', 'teams', 'jira', 'secrets', 'codebase', 'parts'];
  const doneBut = (...left) => ({ 'agenticWorks.getStarted.done': Object.fromEntries(all.filter((id) => !left.includes(id)).map((id) => [id, true])) });
  const settle = async () => { for (let i = 0; i < 5; i++) await tick(); };
  try {
    let s = await pageSetup(null, {}, doneBut('claude', 'agents', 'parts'));
    fake.parts.agents = { confirmStop: async () => false };
    await s.page.receive({ type: 'part', id: 'agents', on: false }); await settle();
    assert.strictEqual(s.agenticWorks.state('agents'), 'on', 'put back');
    assert.strictEqual(fs.existsSync(file), false, 'off, refused and put back: not recorded');
    await s.extension.deactivate();
    s = await pageSetup(null, { 'agenticWorks.teams.enabled': false }, doneBut('teams', 'parts'));
    await s.page.receive({ type: 'part', id: 'teams', on: true }); await settle();
    assert.strictEqual((await s.step('teams')).done, false, 'its step shows, not done');
    assert.strictEqual(fs.existsSync(file), false, 'on: not recorded');
    await s.extension.deactivate();
    s = await pageSetup(null, {}, doneBut('teams', 'parts'));
    await s.page.receive({ type: 'part', id: 'teams', on: false }); await settle();
    assert.strictEqual(fs.existsSync(file), false, 'off: not yet');
    await s.extension.deactivate();
    s.base.subscriptions.splice(0).forEach((d) => d.dispose());
    await (await s.extension.start(s.base, { ghLogins: async () => [] })).firstStarted;
    assert.strictEqual(fs.existsSync(file), true, 'left off, the next start: finished');
    await s.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

// Done, or All settings, after a switch did Choose your parts: the user has chosen, and the finish is looked for then;
// not while a switch's setting is still being written, its part about to show or hide its steps (review, 2026-12-13)
test('Done after a part switch records the walkthrough finished; Done while a switch is under way doesn\'t', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-finished-'));
  temps.push(dir);
  const file = path.join(dir, 'get-started-finished');
  process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = file;
  const all = ['github', 'claude', 'agents', 'skillPack', 'teams', 'jira', 'secrets', 'codebase', 'parts'];
  const doneBut = (...left) => ({ 'agenticWorks.getStarted.done': Object.fromEntries(all.filter((id) => !left.includes(id)).map((id) => [id, true])) });
  const settle = async () => { for (let i = 0; i < 5; i++) await tick(); };
  try {
    let s = await pageSetup(null, {}, doneBut('teams', 'parts'));
    await s.page.receive({ type: 'part', id: 'teams', on: false }); await settle();
    assert.strictEqual(fs.existsSync(file), false, 'the switch: not yet');
    await s.page.receive({ type: 'partsDone' }); await tick();
    assert.strictEqual(fs.existsSync(file), true, 'Done, Teams left off: finished');
    await s.extension.deactivate();
    fs.rmSync(file);
    s = await pageSetup(null, { 'agenticWorks.teams.enabled': false }, doneBut('teams', 'parts'));
    const settings = s.ui.vscode.workspace.getConfiguration;
    let written;
    s.ui.vscode.workspace.getConfiguration = (section) => {
      const c = settings(section);
      if (section !== 'agenticWorks') return c;
      return { ...c, update: async (...a) => { await new Promise((r) => { written = r; }); return c.update(...a); } };
    };
    const switching = s.page.receive({ type: 'part', id: 'teams', on: true });
    await tick();
    await s.page.receive({ type: 'partsDone' }); await tick();
    assert.strictEqual(fs.existsSync(file), false, 'Done while Teams is being switched on: not recorded');
    written(); await switching; await settle();
    s.ui.vscode.workspace.getConfiguration = settings;
    assert.strictEqual((await s.step('teams')).done, false, 'its step shows, not done');
    assert.strictEqual(fs.existsSync(file), false);
    await s.extension.deactivate();
    // a switch is under way until its part has started or stopped: a stop that asks, then is refused
    s = await pageSetup(null, {}, doneBut('claude', 'agents', 'parts'));
    let answer;
    fake.parts.agents = { confirmStop: () => new Promise((r) => { answer = r; }) };
    const stopping = s.page.receive({ type: 'part', id: 'agents', on: false });
    await settle();
    await s.page.receive({ type: 'partsDone' }); await tick();
    assert.strictEqual(fs.existsSync(file), false, 'Done while its stop asks: not recorded');
    answer(false); await stopping; await settle();
    assert.strictEqual(s.agenticWorks.state('agents'), 'on', 'refused: put back');
    assert.strictEqual(fs.existsSync(file), false, 'its steps left');
    await s.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

test('part {id, on} writes agenticWorks.<id>.enabled for the user; a stop that is refused puts it back and the page follows', async () => {
  const s = await pageSetup(null);
  await s.page.receive({ type: 'part', id: 'teams', on: false });
  for (let i = 0; i < 5; i++) await tick();
  assert.deepStrictEqual(s.ui.updates, [['agenticWorks.teams.enabled', false, 1]]);
  assert.strictEqual(s.agenticWorks.state('teams'), 'off');
  const st = await s.stateOf();
  assert.deepStrictEqual([st.parts.find((p) => p.id === 'teams').on, st.steps.some((x) => x.id === 'teams'), st.steps.find((x) => x.id === 'parts').done], [false, false, true]);
  await s.page.receive({ type: 'part', id: 'nope', on: false });
  await s.page.receive({ type: 'part', id: 'jira', on: 'no' });
  assert.strictEqual(s.ui.updates.length, 1, 'an unknown part or a value that is not a boolean: nothing written');
  fake.parts.agents = { confirmStop: async () => false };
  await s.page.receive({ type: 'part', id: 'agents', on: false });
  for (let i = 0; i < 5; i++) await tick();
  assert.strictEqual(s.agenticWorks.state('agents'), 'on');
  assert.strictEqual((await s.stateOf()).parts.find((p) => p.id === 'agents').on, true, 'put back: the page follows');
  await s.extension.deactivate();
});

test('github signs in on the page: gh with no terminal, its code shown with Copy code & open, then git set up and the logins read', async () => {
  const gh = fakeSpawn();
  const s = await pageSetup(null, {}, {}, { spawnGh: gh.spawn });
  let logins = [];
  s.agenticWorks.getStarted.ghLogins = async () => logins;
  const refreshed = [];
  s.ui.commands['kestrel.refresh'] = () => { refreshed.push(1); };
  await s.page.receive({ type: 'github' });
  assert.deepStrictEqual(gh.calls.map((c) => c.args), [LOGIN_ARGS], 'gh auth login, once');
  assert.deepStrictEqual(s.ui.terminals || [], [], 'no terminal');
  let st = await s.stateOf();
  assert.strictEqual(st.steps.find((x) => x.id === 'github').waiting, "Starting GitHub's sign-in…");
  assert.deepStrictEqual([st.github.running, st.github.code], [true, null]);
  await s.page.receive({ type: 'github' });
  assert.strictEqual(gh.calls.length, 1, 'pressed again while it runs: the same sign-in');
  gh.calls[0].child.err(CODE_TEXT);
  st = await s.stateOf();
  assert.deepStrictEqual(st.github.code, { userCode: 'AB12-CD34', verificationUri: 'https://github.com/login/device' });
  assert.strictEqual(st.steps.find((x) => x.id === 'github').waiting, 'Copy the code, then enter it on GitHub in your browser.');
  await s.page.receive({ type: 'githubCopyCode' });
  assert.deepStrictEqual(s.ui.clipboard, ['AB12-CD34']);
  assert.deepStrictEqual(s.ui.opened, ['https://github.com/login/device']);
  logins = ['octocat'];
  gh.calls[0].child.exit(0);
  await tick();
  assert.deepStrictEqual(gh.calls[1].args, SETUP_GIT_ARGS, 'then git is set up to use it');
  gh.calls[1].child.exit(0);
  for (let i = 0; i < 5; i++) await tick();
  st = await s.stateOf();
  assert.deepStrictEqual([st.steps.find((x) => x.id === 'github').waiting, st.github.logins, st.github.code, st.github.running, st.github.note],
    ['', ['octocat'], null, false, '']);
  assert.deepStrictEqual(refreshed, [1], 'the PRs look for the new login');
  assert.deepStrictEqual(s.ui.infos || [], [], 'the page says it all: no notifications');
  await s.extension.deactivate();
});

test('github: a failed sign-in leaves its reason on the step; Cancel stops gh and leaves none', async () => {
  const gh = fakeSpawn();
  const s = await pageSetup(null, {}, {}, { spawnGh: gh.spawn });
  await s.page.receive({ type: 'github' });
  gh.calls[0].child.err('error: failed to authenticate via web browser: access_denied\n');
  gh.calls[0].child.exit(1);
  for (let i = 0; i < 5; i++) await tick();
  let st = await s.stateOf();
  assert.strictEqual(st.github.note, "GitHub's sign-in didn't finish: error: failed to authenticate via web browser: access_denied");
  assert.strictEqual(st.github.running, false);
  await s.page.receive({ type: 'github' });
  st = await s.stateOf();
  assert.strictEqual(st.github.note, '', 'tried again: the old reason goes');
  gh.calls[1].child.err(CODE_TEXT);
  await s.page.receive({ type: 'githubCancel' });
  assert.strictEqual(gh.calls[1].child.killed, true);
  for (let i = 0; i < 5; i++) await tick();
  st = await s.stateOf();
  assert.deepStrictEqual([st.github.note, st.github.code, st.github.running, st.steps.find((x) => x.id === 'github').waiting], ['', null, false, '']);
  await s.page.receive({ type: 'githubCopyCode' });
  assert.deepStrictEqual(s.ui.clipboard, [], 'no code: nothing copied');
  await s.extension.deactivate();
});

// To 1.1.13 a sign-in that stayed on "Starting…" could only be waited out, 16 minutes (2026-11-28, gh 2.106.0 on a Mac)
test('github: Cancel while gh is still starting stops it, and the step is as before', async () => {
  const gh = fakeSpawn();
  const s = await pageSetup(null, {}, {}, { spawnGh: gh.spawn });
  assert.strictEqual((await s.stateOf()).github.phase, '', 'no sign-in: no phase');
  await s.page.receive({ type: 'github' });
  assert.strictEqual((await s.stateOf()).github.phase, 'starting');
  await s.page.receive({ type: 'githubCancel' });
  assert.strictEqual(gh.calls[0].child.killed, true);
  for (let i = 0; i < 5; i++) await tick();
  const st = await s.stateOf();
  assert.deepStrictEqual([st.github.running, st.github.phase, st.github.note, st.steps.find((x) => x.id === 'github').waiting], [false, '', '', '']);
  await s.extension.deactivate();
});

// gh words the code's line in a way not known here (as 2.101's was to 1.1.13): gh waits on a code the page can't show
test('github: gh shows GitHub\'s page but no code the page can read: the step says what to do; Open GitHub opens GitHub\'s page and leaves the clipboard to gh', async () => {
  const gh = fakeSpawn();
  const s = await pageSetup(null, {}, {}, { spawnGh: gh.spawn });
  await s.page.receive({ type: 'githubOpenPage' });
  await s.page.receive({ type: 'github' });
  await s.page.receive({ type: 'githubOpenPage' });
  assert.deepStrictEqual(s.ui.opened, [], 'no sign-in, or one still starting: nothing to open');
  gh.calls[0].child.err(UNREAD_TEXT);
  gh.calls[0].child.err('still waiting\n');
  let st = await s.stateOf();
  assert.deepStrictEqual([st.github.running, st.github.phase, st.github.code], [true, 'nocode', null]);
  assert.strictEqual(st.steps.find((x) => x.id === 'github').waiting,
    "This page couldn't read the code gh printed. gh may have copied it for you: open GitHub and paste it there. If that doesn't work, cancel and run gh auth login in a terminal.");
  await s.page.receive({ type: 'githubOpenPage' });
  assert.deepStrictEqual(s.ui.opened, ['https://github.com/login/device'], "GitHub's own page");
  await s.page.receive({ type: 'githubCopyCode' });
  assert.deepStrictEqual(s.ui.clipboard, [], 'the clipboard is left alone: gh may have put the code there');
  assert.strictEqual(s.ui.out.filter((l) => l.includes('no code that could be read')).length, 1, 'in the log, once');
  // the person pastes the code gh copied: gh ends and git is set up, as ever
  gh.calls[0].child.exit(0);
  await tick();
  assert.deepStrictEqual(gh.calls[1].args, SETUP_GIT_ARGS);
  await s.page.receive({ type: 'githubOpenPage' });
  assert.strictEqual(s.ui.opened.length, 1, 'git being set up: nothing to open any more');
  gh.calls[1].child.exit(0);
  for (let i = 0; i < 5; i++) await tick();
  st = await s.stateOf();
  assert.deepStrictEqual([st.github.running, st.github.phase, st.github.note], [false, '', '']);
  assert.ok(!s.ui.out.join('\n').includes('AB12-CD34') && !JSON.stringify(s.page.posted).includes('AB12-CD34'), 'the code is in neither the log nor the page');
  await s.extension.deactivate();
});

test('github: a sign-in that fails after a code the page couldn\'t read leaves a reason with none of gh\'s lines', async () => {
  const gh = fakeSpawn();
  const s = await pageSetup(null, {}, {}, { spawnGh: gh.spawn });
  await s.page.receive({ type: 'github' });
  gh.calls[0].child.err(UNREAD_TEXT);
  gh.calls[0].child.exit(1);
  for (let i = 0; i < 5; i++) await tick();
  const st = await s.stateOf();
  assert.deepStrictEqual([st.github.running, st.github.note], [false, "GitHub's sign-in didn't finish (gh exited with 1)."]);
  assert.ok(!s.ui.out.join('\n').includes('AB12-CD34'), 'nor is the code in the log');
  await s.extension.deactivate();
});

test('github: signed in but git not set up: the step says how to set it up', async () => {
  const gh = fakeSpawn();
  const s = await pageSetup(null, {}, {}, { spawnGh: gh.spawn });
  await s.page.receive({ type: 'github' });
  gh.calls[0].child.exit(0);
  await tick();
  gh.calls[1].child.exit(1);
  for (let i = 0; i < 5; i++) await tick();
  assert.strictEqual((await s.stateOf()).github.note, "Signed in, but git isn't set up to use it: run gh auth setup-git in a terminal.");
  await s.extension.deactivate();
});

test('github: the window closing stops a sign-in that is waiting', async () => {
  const gh = fakeSpawn();
  const s = await pageSetup(null, {}, {}, { spawnGh: gh.spawn });
  await s.page.receive({ type: 'github' });
  await s.extension.deactivate();
  assert.strictEqual(gh.calls[0].child.killed, true);
});

test('Agentic Works: Sign In to GitHub still asks first when signed in', async () => {
  const env = setup();
  env.base.globalState = memento({ 'agenticWorks.firstStart.done': true });
  const agenticWorks = await env.extension.start(env.base, { ghLogins: async () => ['octocat'] });
  await agenticWorks.ready;
  await env.ui.vscode.commands.executeCommand('agenticWorks.githubSignIn');
  assert.ok((env.ui.infos || []).some((m) => m.includes('signed in as octocat')));
  assert.strictEqual((env.ui.terminals || []).length, 0);
  await env.extension.deactivate();
});

test('each step carries its details, in the company file\'s words; the gateway step\'s follow the company gateway', async () => {
  let s = await pageSetup({ ...EXAMPLE, title: 'Example Works' });
  let st = await s.stateOf();
  assert.ok(st.steps.every((x) => typeof x.details === 'string' && x.details.startsWith('<')), 'every step has details');
  const claude = st.steps.find((x) => x.id === 'claude').details;
  assert.ok(claude.includes('Example Gateway') && claude.includes('Example Works') && !claude.includes('Claude subscription'));
  await s.extension.deactivate();
  s = await pageSetup(null);
  st = await s.stateOf();
  assert.ok(st.steps.every((x) => x.details.startsWith('<')));
  assert.ok(st.steps.find((x) => x.id === 'claude').details.includes('Claude subscription'), 'no company gateway: every way');
  await s.extension.deactivate();
  // a company file's note heads its step's details
  s = await pageSetup({ ...EXAMPLE, notes: { github: 'Create your own GitHub account first.' } });
  st = await s.stateOf();
  assert.ok(st.steps.find((x) => x.id === 'github').details.startsWith('<p>Create your own GitHub account first.</p>'));
  assert.ok(!st.steps.find((x) => x.id === 'teams').details.includes('Create your own'), 'only on its own step');
  await s.extension.deactivate();
  // a company file's words are escaped in them
  s = await pageSetup({ ...EXAMPLE, title: '<img src=x onerror=alert(1)>', gateway: { ...EXAMPLE.gateway, name: '**Gw** <b>x</b>' } });
  const html = (await s.stateOf()).steps.find((x) => x.id === 'claude').details;
  assert.ok(!/<img|<b>/.test(html) && html.includes('&lt;img src=x onerror=alert(1)&gt;') && html.includes('**Gw** &lt;b&gt;x&lt;/b&gt;'));
  await s.extension.deactivate();
});

// a link in a step's details is VS Code's to open (2026-12-05): the host opens none the page names, https or not
test('the host opens no link the page names', async () => {
  const s = await pageSetup(null);
  await s.page.receive({ type: 'openLink', url: 'https://cli.github.com' });
  for (const url of ['http://example.com', 'javascript:alert(1)', 'file:///etc/passwd', 'command:workbench.action.reloadWindow', 'vscode://x', '/relative', '', 7, null]) {
    await s.page.receive({ type: 'openLink', url });
  }
  await s.page.receive({ type: 'openLink' });
  assert.deepStrictEqual(s.ui.opened, []);
  await s.extension.deactivate();
});

test("a part's change signal (<prefix>.connection) is the Connections page's: Get started isn't drawn again for it", async () => {
  const s = await pageSetup(null);
  await s.stateOf();
  const states = () => s.page.posted.filter((m) => m.type === 'state').length;
  const before = states();
  for (const key of ['perch.connection', 'jay.connection', 'chirp.connection', 'kestrel.connection', 'gannet.connection']) await s.run('setContext', key, 1);
  await tick();
  assert.strictEqual(states(), before, 'no state for them');
  await s.run('setContext', 'jay.signedIn', true);
  await tick();
  assert.ok(states() > before, 'a sign-in still draws it again');
  await s.extension.deactivate();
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
  console.log(failed ? `${failed} of ${tests.length} failed` : `getStarted.test.js passed (${tests.length})`);
  process.exitCode = failed ? 1 : 0;
})();
