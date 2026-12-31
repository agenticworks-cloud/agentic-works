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
const { fakeSpawn, ghWith, CODE_TEXT, UNREAD_TEXT } = require('./fakeGh');
const { LOGIN_ARGS } = require('../src/githubSignIn');
const { DRAG_MS } = require('../src/sideBar');

const src = path.join(__dirname, '..', 'src');
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
// A run that stops before it says how it went fails: on a wait that never ends, with nothing left to keep it running,
// node stops, and with 0 unless this says otherwise. The end sets it again
process.exitCode = 1;

const temps = [];
process.on('exit', () => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

// A home folder of its own: the parts these tests turn on and off are recorded there as the person's choices, and the
// engineer's own record got "Teams off" and "Jira off" that way, for Publish Company File to offer (2026-12-23)
process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-getstarted-home-'));
temps.push(process.env.HOME);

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
// the steps of its tools, one each, in the file's order
const TOOL_STEPS = ['tool:docs', 'tool:mail', 'tool:tickets'];
// two of them keep the sign-in a part uses too: Example Mail Teams', Example Tickets Jira's
const SHARED = Object.freeze({ 'teams.signIn.tokenFile': '~/.example-token.json', 'jira.signIn.tokenFile': '~/.t/credentials.json' });
// a company file naming a sign-in profile (note 821), which needs the email section
const SIGN_IN = { ...EXAMPLE, email: { domain: 'example.com' }, signIn: { name: 'Claude Enterprise' } };
const expandHome = (p) => (p === '~' ? os.homedir() : p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p);
function fakeTools() {
  const made = [];
  const makeTools = ({ company, onChange }) => {
    const rows = ((company && company.mcpServers) || []).map((s) => ({ id: s.id, name: s.name, about: s.about, kind: s.connect.kind, page: s.connect.page || '',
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
      refreshCodexList: async (server) => { t.calls.push(['refreshCodexList', server]); return t.codexAnswer === undefined ? null : t.codexAnswer; },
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
  // no email section and no signIn: neither step; GitHub just before the skill pack (note 821); each of the company's
  // tools a step
  assert.deepStrictEqual(st.steps.map((x) => x.id), ['claude', 'github', 'skillPack', ...TOOL_STEPS, 'teams', 'jira', 'codebase', 'parts']);
  assert.deepStrictEqual(st.steps.slice(0, 3).map((x) => x.name), ['Connect Example Gateway', 'Sign in to GitHub', 'Agentic Development Skill Pack']);
  assert.strictEqual(st.companySignIn, null, 'no sign-in step: nothing of it in the state');
  assert.deepStrictEqual(st.steps.map((x) => [x.done, x.waiting]), st.steps.map(() => [false, '']));
  assert.deepStrictEqual(st.claude, { companyGateway: 'Example Gateway', keyCommand: false, keyRunning: false, refused: null });
  assert.deepStrictEqual(st.parts.map((p) => [p.id, p.on]), [['agents', true], ['jira', true], ['pullRequests', true], ['repos', true], ['teams', true]]);
  assert.deepStrictEqual(st.parts[0].title, 'Agents (Claude Code and Codex)');
  await setEnabled(s.ui, 'teams', false);
  const after = await s.stateOf();
  assert.ok(!after.steps.some((x) => x.id === 'teams'));
  assert.strictEqual(after.parts.find((p) => p.id === 'teams').on, false, 'the parts step follows the setting');
  await s.extension.deactivate();
});

// The talk step is gone (Sean, 2026-12-18: "during walk through, we let the user say hello, let's get rid of this
// step"): a company file that names it, or gives it a note, still loads, and the words show nowhere
test('no talk step: steps.talk and notes.talk are still accepted, and name nothing', async () => {
  const s = await pageSetup({ ...EXAMPLE, steps: { talk: 'Talk to Example Gateway' }, notes: { talk: 'Say hi to **Example Gateway**' } });
  assert.deepStrictEqual([s.agenticWorks.company.ok, s.agenticWorks.company.notes], [true, []], 'the file loads, with nothing dropped');
  const st = await s.stateOf();
  assert.ok(!st.steps.some((x) => x.id === 'agents'), 'no talk step');
  assert.ok(!JSON.stringify(st).includes('Say hi') && !JSON.stringify(st).includes('Talk to'), 'neither its name nor its note');
  assert.strictEqual(st.steps.find((x) => x.id === 'claude').name, 'Connect Claude', 'the others keep their defaults');
  await s.extension.deactivate();
});

test('email: a step of its own, the first, when the company file asks; saved, kept for the tools, never logged', async () => {
  const company = { ...EXAMPLE, email: { domain: 'example.com', env: 'EXAMPLE_EMAIL', example: 'first.last' }, steps: { email: 'Your work email' }, jira: { email: 'old@example.com' } };
  const s = await pageSetup(company);
  let st = await s.stateOf();
  assert.deepStrictEqual(st.steps.map((x) => x.id), ['email', 'claude', 'github', 'skillPack', ...TOOL_STEPS, 'teams', 'jira', 'codebase', 'parts']);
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

// ---- the company's sign-in step (note 821): its second Claude profile, a sign-in on the company email, signed in by
// the Agents part (perch.companySignIn); right after the email step, before the gateway's, when the file names one
test("the company's sign-in step: after the email, before the gateway's, named from the file; ticked by perch.companySignedIn or Not Now", async () => {
  const views = [];
  let s = await pageSetup({ ...SIGN_IN, notes: { signIn: 'Sign in with your **work** account.' } });
  s.ui.commands['workbench.view.extension.perch'] = () => { views.push('perch'); };
  const st = await s.stateOf();
  assert.deepStrictEqual(st.steps.map((x) => x.id).slice(0, 4), ['email', 'companySignIn', 'claude', 'github']);
  const step = st.steps.find((x) => x.id === 'companySignIn');
  assert.deepStrictEqual([step.name, step.done, step.waiting], ['Sign in to Claude Enterprise', false, '']);
  assert.deepStrictEqual(st.companySignIn, { waiting: false, where: '', text: '', privateOffered: false });
  // its details: the company's note first, then what the profile is, by its name
  assert.ok(step.details.startsWith('<p>Sign in with your <strong>work</strong> account.</p>\n<p><strong>Claude Enterprise</strong> is a Claude profile your company set up for you'), step.details.slice(0, 300));
  // ticked by the Agents part's word that its profile is signed in, and kept; done on the page, the Agents view shows
  await s.run('setContext', 'perch.companySignedIn', true);
  assert.strictEqual((await s.step('companySignIn')).done, true);
  assert.deepStrictEqual(views, ['perch']);
  await s.run('setContext', 'perch.companySignedIn', false);
  assert.strictEqual((await s.step('companySignIn')).done, true, 'kept');
  await s.extension.deactivate();
  // named by the company file's steps.signIn; Not Now ticks it and runs Agentic Works' command, the walkthrough's
  s = await pageSetup({ ...SIGN_IN, steps: { signIn: 'Sign in to Example Claude' } });
  assert.strictEqual((await s.step('companySignIn')).name, 'Sign in to Example Claude');
  const notNow = s.ui.commands['agenticWorks.companySignInNotNow'];
  assert.strictEqual(typeof notNow, 'function', "Agentic Works' own command");
  const ran = [];
  s.ui.commands['agenticWorks.companySignInNotNow'] = (...a) => { ran.push(a); return notNow(...a); };
  await s.page.receive({ type: 'notNow', step: 'companySignIn' });
  assert.deepStrictEqual(ran, [[]]);
  assert.strictEqual((await s.step('companySignIn')).done, true);
  await s.extension.deactivate();
  // the Agents part off: hidden, as its other steps are
  s = await pageSetup(SIGN_IN, { 'agenticWorks.agents.enabled': false });
  assert.deepStrictEqual((await s.stateOf()).steps.map((x) => x.id), ['email', 'github', ...TOOL_STEPS, 'teams', 'jira', 'parts']);
  await s.extension.deactivate();
});

// Review focus 1 of the plan: a company file without signIn shows no sign-in step, and the walkthrough's finish never
// waits on it, whether looked for as a step is done (leftForUser) or in an earlier build's record (carryOver)
test('without signIn: no sign-in step, and the walkthrough finishes without one', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-finished-'));
  temps.push(dir);
  const file = path.join(dir, 'get-started-finished');
  process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = file;
  const company = { ...EXAMPLE, email: { domain: 'example.com' } };
  const all = ['email', 'claude', 'github', 'skillPack', ...TOOL_STEPS, 'teams', 'jira', 'codebase', 'parts'];
  const doneBut = (...left) => ({ 'agenticWorks.getStarted.done': Object.fromEntries(all.filter((id) => !left.includes(id)).map((id) => [id, true])) });
  try {
    let s = await pageSetup(company, {}, { ...doneBut('parts'), 'agenticWorks.getStarted.carriedOver': true });
    const st = await s.stateOf();
    assert.ok(!st.steps.some((x) => x.id === 'companySignIn'), 'no sign-in step');
    assert.strictEqual(st.companySignIn, null);
    assert.strictEqual(fs.existsSync(file), false, 'Choose your parts left: not yet');
    await s.page.receive({ type: 'partsDone' }); await s.stateOf();
    assert.strictEqual(fs.existsSync(file), true, 'Done: finished, with no sign-in step to wait on');
    await s.extension.deactivate();
    fs.rmSync(file);
    s = await pageSetup(company, {}, doneBut('claude'));
    assert.strictEqual(fs.existsSync(file), true, "an earlier build's record, done but Connect Claude: finished at the start");
    await s.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

// An install from before: its record has the earlier build's steps, and no sign-in step, which it never had. The
// walkthrough is finished (carryOver counts the new step as done, as it does Connect Claude), and nothing opens by
// itself (note 821: the profile shows up signed out in the tabs' lists and on the Connections page instead)
test("an earlier build's record finished but for the new sign-in step: finished", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-finished-'));
  temps.push(dir);
  const file = path.join(dir, 'get-started-finished');
  process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = file;
  try {
    const env = firstStartSetup({});
    const company = path.join(env.root, 'company.json');
    fs.writeFileSync(company, JSON.stringify({ ...SIGN_IN, mcpServers: [] }));
    process.env.AGENTIC_WORKS_COMPANY_FILE = company;
    const earlier = ['github', 'email', 'claude', 'skillPack', 'teams', 'jira', 'codebase', 'parts'];
    env.store.map.set('agenticWorks.firstStart.done', true);
    env.store.map.set('agenticWorks.getStarted.done', Object.fromEntries(earlier.map((id) => [id, true])));
    await activateFirst(env);
    assert.strictEqual(fs.existsSync(file), true, 'finished');
    assert.deepStrictEqual(env.order, [], 'nothing opens by itself');
    await env.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

test("the sign-in step: Sign In runs perch.companySignIn quietly; waiting and where; each answer's line", async () => {
  const s = await pageSetup(SIGN_IN, {}, { 'agenticWorks.email': 'ana.silva@example.com' });
  const calls = [];
  let finish;
  const waitFor = () => { s.ui.commands['perch.companySignIn'] = (...a) => { calls.push(a); return new Promise((r) => { finish = r; }); }; };
  const now = async () => ({ state: (await s.stateOf()).companySignIn, waiting: (await s.step('companySignIn')).waiting });
  waitFor();
  const pending = s.page.receive({ type: 'companySignIn' });
  await tick();
  assert.deepStrictEqual(calls, [[{ quiet: true, privateWindow: false }]], 'quiet: the step says its own line');
  assert.deepStrictEqual(await now(), { state: { waiting: true, where: '', text: '', privateOffered: false }, waiting: 'Signing in to Claude Enterprise…' });
  // where its page opened, from the Agents part
  await s.run('setContext', 'perch.companySignInOpened', "your company's sign-in window");
  assert.deepStrictEqual(await now(), { state: { waiting: true, where: "your company's sign-in window", text: '', privateOffered: false },
    waiting: "Signing in to Claude Enterprise… The page opened in your company's sign-in window." });
  await s.page.receive({ type: 'companySignIn' });
  assert.strictEqual(calls.length, 1, 'pressed again while it waits: nothing');
  // refused: its text, and Sign In in a Private Window offered
  const LANDED = 'The sign-in landed on kim.lee@acme.example, not ana.silva@example.com, so Claude Enterprise stays signed out.';
  finish({ text: LANDED, privateOffered: true });
  await pending;
  await s.run('setContext', 'perch.companySignInOpened', '');
  assert.deepStrictEqual(await now(), { state: { waiting: false, where: '', text: LANDED, privateOffered: true }, waiting: '' });
  // Sign In in a Private Window: the same sign-in, its page in a private window; the line goes as it starts
  waitFor();
  const again = s.page.receive({ type: 'companySignIn', privateWindow: true });
  await tick();
  assert.deepStrictEqual(calls[1], [{ quiet: true, privateWindow: true }]);
  assert.deepStrictEqual((await s.stateOf()).companySignIn, { waiting: true, where: '', text: '', privateOffered: false });
  finish({ ok: true });
  await again;
  assert.deepStrictEqual((await s.stateOf()).companySignIn, { waiting: false, where: '', text: '', privateOffered: false }, 'signed in: no line');
  // each other answer's line, with no private window
  for (const [answer, line] of [
    [{ closed: true }, 'The sign-in window was closed. Press Sign In to try again.'],
    [{ busy: true }, 'Another sign-in is waiting, in the Claude login terminal. Finish it or close it, then press Sign In again.'],
    [{ text: "Claude Enterprise's account wasn't confirmed in time.", privateOffered: false }, "Claude Enterprise's account wasn't confirmed in time."],
    [{ ok: false }, "The sign-in didn't finish. Press Sign In to try again."],
    [{ gone: true }, "Claude Enterprise isn't set up on this machine, so it can't sign in here. Press Not Now to go on."],
  ]) {
    s.ui.commands['perch.companySignIn'] = async () => answer;
    await s.page.receive({ type: 'companySignIn' });
    assert.deepStrictEqual((await s.stateOf()).companySignIn, { waiting: false, where: '', text: line, privateOffered: false }, JSON.stringify(answer));
  }
  // signed in another way (a tab's Sign In): a refusal's line goes, as the Teams step's note does
  s.ui.commands['perch.companySignIn'] = async () => ({ text: LANDED, privateOffered: true });
  await s.page.receive({ type: 'companySignIn' });
  await s.run('setContext', 'perch.companySignedIn', true);
  assert.deepStrictEqual((await s.stateOf()).companySignIn, { waiting: false, where: '', text: '', privateOffered: false });
  await s.run('setContext', 'perch.companySignedIn', false);
  // no email saved: the line says so, and the page opens the email step
  s.ui.commands['perch.companySignIn'] = async () => ({ noEmail: true });
  await s.page.receive({ type: 'companySignIn' });
  assert.strictEqual((await s.stateOf()).companySignIn.text, 'Save your email in the step above first: Claude Enterprise signs in with it.');
  assert.deepStrictEqual(s.page.posted.filter((m) => m.type === 'openStep'), [{ type: 'openStep', step: 'email' }]);
  // the Agents part not running (no command): logged, and the line says the sign-in didn't finish
  delete s.ui.commands['perch.companySignIn'];
  await s.page.receive({ type: 'companySignIn' });
  assert.strictEqual((await s.stateOf()).companySignIn.text, "The sign-in didn't finish. Press Sign In to try again.");
  assert.ok(s.ui.out.some((l) => l.startsWith('Get started: companySignIn: ')), s.ui.out.join('\n'));
  // VS Code's walkthrough's Sign In (agenticWorks.companySignIn): the Agents part's, not quiet, with its own notices
  calls.length = 0;
  s.ui.commands['perch.companySignIn'] = (...a) => { calls.push(a); return { ok: true }; };
  await s.run('agenticWorks.companySignIn');
  assert.deepStrictEqual(calls, [[]], 'no options');
  assert.ok(!s.ui.out.some((l) => /ana\.silva/i.test(l)), 'the email is never logged');
  await s.extension.deactivate();
});

// ---- the sign-in step with VS Code in a browser (notes 230 and 821): its page ends with a code, which the step asks for
// while the Agents part says so (perch.companySignInCode). The VS Code app's step is the one above
const inBrowser = (s) => { s.ui.vscode.env.uiKind = s.ui.vscode.UIKind.Web; };
async function onPlatform(platform, fn) {
  const was = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { ...was, value: platform });
  try { return await fn(); } finally { Object.defineProperty(process, 'platform', was); }
}

test('the sign-in step in a browser window: its code is asked for in place, and goes to the Agents part, as its link and Cancel do', async () => {
  const s = await pageSetup(SIGN_IN, {}, { 'agenticWorks.email': 'ana.silva@example.com' });
  inBrowser(s);
  const calls = [], asked = [], revealed = s.page.revealed;
  let finish, answer;
  s.ui.commands['perch.companySignIn'] = (...a) => { calls.push(a); return new Promise((r) => { finish = r; }); };
  s.ui.commands['perch.companySignIn.request'] = async (...a) => { asked.push(a); if (answer instanceof Error) throw answer; return answer; };
  const now = async () => ({ state: (await s.stateOf()).companySignIn, waiting: (await s.step('companySignIn')).waiting });
  const answers = () => s.page.posted.filter((m) => m.type === 'companySignIn');
  const starting = { state: { waiting: true, where: '', text: '', privateOffered: false }, waiting: 'Signing in to Claude Enterprise…' };
  const pending = s.page.receive({ type: 'companySignIn' });
  await tick();
  assert.deepStrictEqual(calls, [[{ quiet: true, privateWindow: false, inPlace: true }]], 'its code is to be asked for here');
  assert.deepStrictEqual(await now(), starting, 'its page still to come: as in the app');
  // asked for, with the email to sign in as; the step's words are then the page's
  await s.run('setContext', 'perch.companySignInCode', 'wanted');
  const wanted = { state: { ...starting.state, code: 'wanted', email: 'ana.silva@example.com' }, waiting: '' };
  assert.deepStrictEqual(await now(), wanted);
  // a code that isn't whole: why, back to the page it came from
  answer = { text: "That isn't the whole code." };
  await s.page.receive({ type: 'companySignInRequest', request: { type: 'code', code: 'half-a-code' } });
  assert.deepStrictEqual(asked, [[{ type: 'code', code: 'half-a-code' }]]);
  assert.deepStrictEqual(answers(), [{ type: 'companySignIn', of: 'code', text: "That isn't the whole code." }]);
  // its page's link: copied, or why not
  answer = { ok: true };
  await s.page.receive({ type: 'companySignInRequest', request: { type: 'copyLink' } });
  answer = { text: "The link couldn't be copied: no clipboard" };
  await s.page.receive({ type: 'companySignInRequest', request: { type: 'copyLink' } });
  assert.deepStrictEqual(asked.slice(1), [[{ type: 'copyLink' }], [{ type: 'copyLink' }]]);
  assert.deepStrictEqual(answers().slice(1), [{ type: 'companySignIn', of: 'copyLink', text: '' }, { type: 'companySignIn', of: 'copyLink', text: "The link couldn't be copied: no clipboard" }]);
  // nothing asked for by then, or an Agents part that doesn't know the command: nothing to say, and the log has no code
  for (const none of [{}, undefined, new Error("command 'perch.companySignIn.request' not found")]) {
    answer = none;
    await s.page.receive({ type: 'companySignInRequest', request: { type: 'code', code: 'late#code' } });
  }
  assert.deepStrictEqual([answers().length, s.page.revealed], [3, revealed]);
  assert.deepStrictEqual(s.ui.out.filter((l) => l.includes('companySignInRequest')), ["Get started: companySignInRequest: command 'perch.companySignIn.request' not found"]);
  // checked: still the page's words; taken, the step waits as before for how it went
  await s.run('setContext', 'perch.companySignInCode', 'checking');
  assert.deepStrictEqual(await now(), { state: { ...wanted.state, code: 'checking' }, waiting: '' });
  await s.run('setContext', 'perch.companySignInCode', '');
  assert.deepStrictEqual(await now(), starting);
  finish({ ok: true });
  await pending;
  assert.deepStrictEqual((await s.stateOf()).companySignIn, { waiting: false, where: '', text: '', privateOffered: false });
  assert.ok(!/half-a-code|late#code/.test(s.ui.out.join('\n') + JSON.stringify(s.page.posted)), 'no code in the log, nor back in the page');
  await s.extension.deactivate();
});

test("the sign-in step in a browser window: cancelled, no line; the Agents part's own words for another one waiting; a code no Sign In of the step waits for isn't asked for", async () => {
  const s = await pageSetup(SIGN_IN, {}, { 'agenticWorks.email': 'ana.silva@example.com' });
  inBrowser(s);
  const OTHER = 'Another sign-in is waiting, in the box at the top of the window. Finish it or close it, then press Sign In again.';
  const REFUSED = "Couldn't log in: That code wasn't accepted.";
  for (const [answer, line] of [
    [{ text: REFUSED, privateOffered: false }, REFUSED],
    [{ text: `  ${REFUSED}\n` }, REFUSED],
    [{ text: ' \n' }, "The sign-in didn't finish. Press Sign In to try again."],
    [{ cancelled: true }, ''],
    [{ busy: true, text: OTHER }, OTHER],
  ]) {
    s.ui.commands['perch.companySignIn'] = async () => answer;
    await s.page.receive({ type: 'companySignIn' });
    assert.deepStrictEqual((await s.stateOf()).companySignIn, { waiting: false, where: '', text: line, privateOffered: false }, JSON.stringify(answer));
  }
  await s.run('setContext', 'perch.companySignInCode', 'wanted');
  assert.deepStrictEqual((await s.stateOf()).companySignIn, { waiting: false, where: '', text: OTHER, privateOffered: false });
  await s.extension.deactivate();
});

test("the link copied, or a code not taken, once the step's page has closed: said on no other page", async () => {
  const s = await pageSetup(SIGN_IN, {}, { 'agenticWorks.email': 'ana.silva@example.com' });
  inBrowser(s);
  let answer;
  s.ui.commands['perch.companySignIn.request'] = () => new Promise((r) => { answer = r; });
  const late = s.page.receive({ type: 'companySignInRequest', request: { type: 'copyLink' } });
  await tick();
  s.page.dispose();
  await s.run('agenticWorks.getStarted');
  answer({ ok: true });
  await late;
  const pages = s.ui.panels.filter((p) => p.viewType === 'agenticWorks.getStarted');
  assert.deepStrictEqual(pages.map((p) => p.posted.filter((m) => m.type === 'companySignIn')), [[], []]);
  await s.extension.deactivate();
});

test('the page asks for the keyboard, which its browser keeps from it: its tab is shown again, only while it is the editor in front', async () => {
  const s = await pageSetup(SIGN_IN, {}, { 'agenticWorks.email': 'ana.silva@example.com' });
  const shown = s.page.revealed;
  s.page.posted.length = s.ui.out.length = 0;
  await s.page.receive({ type: 'focusPage' });
  assert.deepStrictEqual([s.page.revealed - shown, s.page.reveals.at(-1)], [1, []]);
  s.page.active = false;   // in sight still, beside an editor being typed in
  await s.page.receive({ type: 'focusPage' });
  const late = s.page.receive({ type: 'focusPage' });
  s.page.dispose();   // closed as it asked
  await late;
  assert.deepStrictEqual([s.page.revealed - shown, s.page.posted, s.ui.out], [1, [], []], 'and nothing else comes of it');
  await s.extension.deactivate();
});

test("a sign-in's words and its call, by where the window is: only a browser's, on Linux or a Mac, are about a code", async () => {
  const APP = {}, BROWSER = { uiKind: 'Web' }, SSH = { remoteName: 'ssh-remote' };
  const CODE = 'and ends with a code', BOX = 'asks for the code it ends with';
  for (const [name, platform, where, code] of [
    ['the app', 'linux', APP, false], ['the app on a Mac', 'darwin', APP, false], ['the app on Windows', 'win32', APP, false], ['the app over ssh', 'linux', SSH, false],
    ['a browser', 'linux', BROWSER, true], ["a browser, a Mac's", 'darwin', BROWSER, true], ["a browser, a Windows machine's", 'win32', BROWSER, false],
  ]) {
    await onPlatform(platform, async () => {
      const setWhere = (s) => { if (where.uiKind) s.ui.vscode.env.uiKind = s.ui.vscode.UIKind[where.uiKind]; if (where.remoteName) s.ui.vscode.env.remoteName = where.remoteName; };
      const details = async (s, id) => { await s.page.receive({ type: 'ready' }); return (await s.step(id)).details; };
      let s = await pageSetup(SIGN_IN, {}, { 'agenticWorks.email': 'ana.silva@example.com' });
      const said = await details(s, 'companySignIn');   // the app's, as this one still is
      setWhere(s);
      const calls = [];
      s.ui.commands['perch.companySignIn'] = async (...a) => { calls.push(a); return { ok: true }; };
      await s.page.receive({ type: 'companySignIn' });
      assert.deepStrictEqual(calls, [[{ quiet: true, privateWindow: false, ...(code ? { inPlace: true } : {}) }]], name);
      assert.ok(!said.includes(CODE), name);
      const here = await details(s, 'companySignIn');
      if (code) assert.ok(here.includes(CODE), `${name}: ${here}`); else assert.strictEqual(here, said, name);
      await s.extension.deactivate();
      // Connect Claude's own sign-in, with no company
      s = await pageSetup(null);
      const every = await details(s, 'claude');
      setWhere(s);
      let finish;
      s.ui.commands['perch.connectClaude.request'] = (m) => (m.type === 'subscription' ? new Promise((r) => { finish = r; }) : Promise.resolve([]));
      const pending = s.page.receive({ type: 'agents', request: { type: 'subscription' } });
      assert.strictEqual((await s.step('claude')).waiting, code ? 'Signing in to Claude…' : 'Signing in to Claude in the terminal…', name);
      finish([]);
      await pending;
      assert.ok(!every.includes(BOX), name);
      const now = await details(s, 'claude');
      if (code) assert.ok(now.includes(BOX), `${name}: ${now}`); else assert.strictEqual(now, every, name);
      await s.extension.deactivate();
    });
  }
});

test('an email saved tells the Agents part (perch.companyEmailSaved)', async () => {
  const s = await pageSetup(SIGN_IN);
  const told = [];
  s.ui.commands['perch.companyEmailSaved'] = (...a) => { told.push({ args: a, saved: s.store.get('agenticWorks.email') }); };
  await s.page.receive({ type: 'emailSave', email: 'ana.silva@other.example' });
  assert.deepStrictEqual(told, [], 'refused: nothing saved, nothing told');
  await s.page.receive({ type: 'emailSave', email: 'Ana.Silva@example.com' });
  assert.deepStrictEqual(told, [{ args: [], saved: 'ana.silva@example.com' }], 'told once it is saved, and given nothing of it');
  // the Agents part not there to tell (it takes the saved address at its start): the save stands, and nothing is said
  s.ui.commands['perch.companyEmailSaved'] = async () => { throw new Error('not running'); };
  await s.page.receive({ type: 'emailSave', email: 'kim.lee@example.com' });
  assert.strictEqual(s.store.get('agenticWorks.email'), 'kim.lee@example.com');
  assert.deepStrictEqual(s.page.posted.filter((m) => m.type === 'email').pop(), { type: 'email', error: null });
  assert.ok(!s.ui.out.some((l) => /not running|@example\.com/.test(l)), s.ui.out.join('\n'));
  await s.extension.deactivate();
});

// The Agents part's Open Get Started, from its warning that no company email is saved, opens the page at the email step
// (note 821)
test('agenticWorks.getStarted with { step }: the page opens at that step', async () => {
  const s = await pageSetup(SIGN_IN);   // the page open, and ready
  const asked = (page) => page.posted.filter((m) => m.type === 'openStep');
  await s.run('agenticWorks.getStarted');
  assert.deepStrictEqual(asked(s.page), [], 'no step asked for: none');
  const revealed = s.page.revealed;
  await s.run('agenticWorks.getStarted', { step: 'email' });
  assert.deepStrictEqual(asked(s.page), [{ type: 'openStep', step: 'email' }], 'a page that is ready: at once');
  assert.strictEqual(s.page.revealed, revealed + 1, 'and shown');
  // a page not ready yet: after its first state
  s.page.dispose();
  await s.run('agenticWorks.getStarted', { step: 'email' });
  const page = s.ui.panels.filter((p) => p.viewType === 'agenticWorks.getStarted').pop();
  assert.notStrictEqual(page, s.page, 'a new page');
  await s.run('setContext', 'jay.signedIn', true);   // a state sent before the page is ready
  await tick();
  assert.deepStrictEqual(asked(page), [], 'not before the page is ready');
  await page.receive({ type: 'ready' });
  assert.deepStrictEqual(asked(page), [{ type: 'openStep', step: 'email' }]);
  const types = page.posted.map((m) => m.type);
  assert.ok(types.lastIndexOf('state') < types.indexOf('openStep'), types.join());
  // once: the page drawn again (ready again) isn't sent it again; and only a step's id is asked for
  await page.receive({ type: 'ready' });
  await s.run('agenticWorks.getStarted', { step: 7 });
  await s.run('agenticWorks.getStarted', 'email');
  assert.strictEqual(asked(page).length, 1);
  await s.extension.deactivate();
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
  assert.deepStrictEqual(st.steps.map((x) => x.id), ['claude', 'skillPack', 'teams', 'jira', 'github', 'codebase', 'parts']);
  assert.strictEqual(st.steps[0].name, 'Connect Claude');
  assert.deepStrictEqual(st.steps.slice(1).map((x) => x.name), ['Agentic Development Skill Pack', 'Sign in to Teams', 'Connect Jira and Confluence', 'Sign in to GitHub', 'Search your code by meaning', 'Choose your parts']);
  assert.deepStrictEqual([st.claude, st.github, st.teams, st.jira], [{ companyGateway: '', keyCommand: false, keyRunning: false, refused: null }, { logins: [], running: false, phase: '', code: null, note: '' }, { rowId: '', note: '', code: null }, { rowId: '', site: '', email: '', form: true }]);
  await s.extension.deactivate();
});

test('a part that is off or failed hides its steps; Agents off hides Claude, the skill pack and codebase', async () => {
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
  await s.page.receive({ type: 'notNow', step: 'skillPack' });   // left, or a pick: either ticks it
  s.ui.config['agents.codebaseIndex.enabled'] = true;
  s.ui.changeConfig(['agents.codebaseIndex.enabled']);
  await s.stateOf();
  assert.notStrictEqual(views.at(-1), 'gannet', 'a step left: no switch yet');
  await s.page.receive({ type: 'partsDone' }); await s.stateOf();
  assert.strictEqual((await s.stateOf()).steps.every((x) => x.done), true, (await s.stateOf()).steps.filter((x) => !x.done).map((x) => x.id).join());
  assert.strictEqual(views.at(-1), 'gannet', 'the walkthrough done: Repos');
  await s.extension.deactivate();
});

// Done opens a chat with steps left too, and he may sign in from there: what he types next must not go to the page
test('a step done while another tab is in front, such as the chat beside the page, is ticked and no more; with the page in front again, the next one shows its view', async () => {
  const s = await pageSetup(null);
  const views = [];
  for (const id of ['perch', 'gannet', 'chirp', 'jay', 'kestrel']) s.ui.commands[`workbench.view.extension.${id}`] = () => { views.push(id); };
  await s.stateOf();
  const before = s.page.revealed;
  s.page.active = false;   // in sight still, beside the chat being typed in
  await s.run('setContext', 'perch.claudeConnected', true);
  const { steps } = await s.stateOf(); await settle();
  assert.deepStrictEqual([steps.find((x) => x.id === 'claude').done, views, s.page.revealed - before], [true, [], 0]);
  s.page.active = true;
  await s.run('setContext', 'jay.signedIn', true); await s.stateOf(); await settle();
  assert.deepStrictEqual([views, s.page.revealed - before], [['jay'], 1]);
  await s.extension.deactivate();
});

test('the last step done while another tab is in front: the walkthrough is finished, and the side bar stays; answered Not Now, a click on the page, it shows Repos', async () => {
  await withFinishedFile('get-started-finished', async (file) => {
    const views = [];
    const allBut = async (left) => {
      const s = await pageSetup(null, {}, { 'agenticWorks.getStarted.done': Object.fromEntries(['github', 'claude', 'skillPack', 'teams', 'jira', 'codebase', 'parts'].filter((id) => id !== left).map((id) => [id, true])) });
      for (const id of ['gannet', 'jay', 'perch']) s.ui.commands[`workbench.view.extension.${id}`] = () => { views.push(id); };
      await s.stateOf();
      s.page.active = false;
      return s;
    };
    let s = await allBut('jira');
    assert.strictEqual(fs.existsSync(file), false);
    await s.run('setContext', 'jay.signedIn', true); await s.stateOf(); await settle();
    assert.deepStrictEqual([fs.existsSync(file), views], [true, []]);
    await s.extension.deactivate();
    s = await allBut('skillPack');
    await s.page.receive({ type: 'notNow', step: 'skillPack' }); await settle();
    assert.deepStrictEqual(views, ['gannet'], 'in front for VS Code a moment later: the click came from another editor');
    await s.extension.deactivate();
  });
});

test('a step done before the page has first shown, or once it has closed, leaves the side bar as it is', async () => {
  const s = await pageSetup({ ...EXAMPLE, email: { domain: 'example.com' } });
  const views = [];
  for (const id of ['perch', 'gannet', 'chirp', 'jay', 'kestrel']) s.ui.commands[`workbench.view.extension.${id}`] = () => { views.push(id); };
  s.page.dispose();
  await s.run('agenticWorks.getStarted');   // not ready yet
  const page = s.ui.panels.filter((p) => p.viewType === 'agenticWorks.getStarted').pop();
  await s.run('setContext', 'jay.signedIn', true); await settle();
  assert.deepStrictEqual(views, []);
  await s.run('setContext', 'chirp.signedIn', true); await settle();
  assert.deepStrictEqual(views, ['chirp'], 'its first state is there: from here on');
  // the last step left, an email being saved as the page is closed
  await s.store.update('agenticWorks.getStarted.done', Object.fromEntries(['claude', 'github', 'skillPack', ...TOOL_STEPS, 'teams', 'jira', 'codebase', 'parts'].map((id) => [id, true])));
  let told;
  s.ui.commands['perch.companyEmailSaved'] = () => new Promise((r) => { told = r; });
  const saving = page.receive({ type: 'emailSave', email: 'ana.silva@example.com' }); await settle();
  page.dispose();
  told(); await saving; await settle();
  assert.deepStrictEqual([s.store.get('agenticWorks.getStarted.done').email, views], [true, ['chirp']]);
  assert.ok(!s.ui.out.some((l) => l.includes('could not show')), s.ui.out.join('\n'));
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
    for (const key of ['kestrel.signedIn', 'jay.signedIn', 'chirp.signedIn', 'perch.claudeConnected']) {
      await s.run('setContext', key, true); await s.stateOf();
    }
    await s.page.receive({ type: 'notNow', step: 'skillPack' });
    s.ui.config['agents.codebaseIndex.enabled'] = true;
    s.ui.changeConfig(['agents.codebaseIndex.enabled']); await s.stateOf();
    assert.strictEqual(fs.existsSync(file), false, 'Choose your parts left: not yet');
    await s.page.receive({ type: 'partsDone' }); await s.stateOf();
    assert.ok(!Number.isNaN(Date.parse(JSON.parse(fs.readFileSync(file, 'utf8')).finished)), 'recorded, with when');
    await s.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

// "I'm done for now. I'll do the rest later." (Sean, 2026-12-26): recorded as a finished walkthrough is, with steps left,
// so no later start opens the page; the Connections page in its place. `named`: the finished file, in a folder of its own
async function withFinishedFile(named, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-finished-'));
  temps.push(dir);
  const file = path.join(dir, named);
  process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = file;
  try { await fn(file, dir); } finally { delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED; }
}
const openPages = (ui, type) => ui.panels.filter((p) => p.viewType === type && !p.disposed).length;

test("I'm done for now: the Connections page opens, Get started closes, and no later start opens it; no step is ticked, and the command still opens it", async () => {
  await withFinishedFile('get-started-finished', async (file) => {
    const s = await pageSetup(null);
    await s.page.receive({ type: 'notNow', step: 'skillPack' });
    const before = JSON.stringify(s.store.map.get('agenticWorks.getStarted.done'));
    assert.strictEqual(fs.existsSync(file), false);
    await s.page.receive({ type: 'doneForNow' }); await tick();
    assert.ok(!Number.isNaN(Date.parse(JSON.parse(fs.readFileSync(file, 'utf8')).finished)), 'recorded, with when');
    assert.deepStrictEqual([openPages(s.ui, 'agenticWorks.getStarted'), openPages(s.ui, 'agenticWorks.connections')], [0, 1]);
    assert.strictEqual(JSON.stringify(s.store.map.get('agenticWorks.getStarted.done')), before, 'the steps left are still left');
    await s.run('agenticWorks.getStarted');
    assert.strictEqual(openPages(s.ui, 'agenticWorks.getStarted'), 1, 'asked for: it opens');
    const again = s.ui.panels.filter((p) => p.viewType === 'agenticWorks.getStarted').pop();
    await again.receive({ type: 'ready' });
    await again.receive({ type: 'doneForNow' }); await tick();
    assert.deepStrictEqual([openPages(s.ui, 'agenticWorks.getStarted'), openPages(s.ui, 'agenticWorks.connections')], [0, 1], 'and the link does the same again');
    await s.extension.deactivate();
    // the next start, with the same steps left; and a first one, in another app or profile
    for (const saved of [{ ...Object.fromEntries(s.store.map) }, null]) {
      const env = firstStartSetup({});
      if (saved) for (const [k, v] of Object.entries(saved)) await env.store.update(k, v);
      const agenticWorks = await activateFirst(env);
      assert.deepStrictEqual([env.order.includes('page'), agenticWorks.getStarted.unfinished()], [false, true]);
      await env.extension.deactivate();
    }
  });
});

test("I'm done for now is recorded with a company file that can't be read, and after an earlier write that failed", async () => {
  await withFinishedFile('get-started-finished', async (file) => {
    const s = await pageSetup({ nonsense: true });
    assert.strictEqual(s.agenticWorks.company.ok, false, 'a file that is there, and not valid');
    await s.page.receive({ type: 'doneForNow' }); await tick();
    assert.strictEqual(fs.existsSync(file), true);
    await s.extension.deactivate();
  });
  await withFinishedFile(path.join('held', 'get-started-finished'), async (file, dir) => {
    fs.writeFileSync(path.join(dir, 'held'), '');   // a file where its folder goes: it can't be written
    const s = await pageSetup(null);
    await s.page.receive({ type: 'doneForNow' }); await tick();
    assert.deepStrictEqual([openPages(s.ui, 'agenticWorks.getStarted'), openPages(s.ui, 'agenticWorks.connections')], [0, 1], 'not recorded: the pages change all the same');
    fs.rmSync(path.join(dir, 'held'));
    await s.run('agenticWorks.getStarted');
    const again = s.ui.panels.filter((p) => p.viewType === 'agenticWorks.getStarted').pop();
    await again.receive({ type: 'ready' }); await again.receive({ type: 'doneForNow' }); await tick();
    assert.strictEqual(fs.existsSync(file), true, 'asked again, it is written then, not at the next start');
    await s.extension.deactivate();
  });
});

test("I'm done for now with no Connections page to show: Get started stays, and the click is recorded all the same", async () => {
  await withFinishedFile('get-started-finished', async (file) => {
    const s = await pageSetup(null);
    s.agenticWorks.connections.open = () => { throw new Error('no page'); };
    const asks = chatAsks(s);
    await s.page.receive({ type: 'doneForNow' }); await settle();
    assert.strictEqual(openPages(s.ui, 'agenticWorks.getStarted'), 1);
    assert.deepStrictEqual(asks, [], 'nor does a chat open');
    assert.strictEqual(fs.existsSync(file), true, 'no later start opens it by itself');
    await s.extension.deactivate();
  });
});

// Done, and "I'm done for now. I'll do the rest later.", with no chat open: one opens (Sean, 2026-12-29: "when one of
// those 2 links are clicked, if there's no chat tab at all, open one"). Whether one is open, and which kind opens, is
// the Agents part's to say (perch.openTabIfNone, test/host.test.js there), faked here: each ask kept, with its
// arguments and how many Get started and Connections pages were open then
function chatAsks(s, answer = () => 'there') {
  const asks = [];
  s.ui.commands['perch.openTabIfNone'] = (...args) => {
    asks.push({ args, pages: [openPages(s.ui, 'agenticWorks.getStarted'), openPages(s.ui, 'agenticWorks.connections')] });
    return answer();
  };
  return asks;
}
const CHAT_STEPS_DONE = { 'agenticWorks.getStarted.done': Object.fromEntries(['github', 'claude', 'skillPack', 'teams', 'jira', 'codebase'].map((id) => [id, true])) };

test("Done asks for a chat where none is open; so does I'm done for now, the Connections page by then in Get started's place; nothing else on the page does", async () => {
  const s = await pageSetup(null);
  const asks = chatAsks(s);
  s.ui.commands['agenticWorks.openSettings'] = () => {};
  await s.page.receive({ type: 'notNow', step: 'claude' });
  await s.page.receive({ type: 'part', id: 'teams', on: false });
  await s.page.receive({ type: 'openSettings' });
  await settle();
  assert.deepStrictEqual(asks, [], "Not Now, a part's switch, All settings");
  await s.page.receive({ type: 'partsDone' }); await settle();
  assert.deepStrictEqual(asks, [{ args: [], pages: [1, 0] }], 'Done, with steps left');
  await s.page.receive({ type: 'partsDone' }); await settle();
  assert.strictEqual(asks.length, 2, 'each time: the chat may have been closed since');
  await s.page.receive({ type: 'doneForNow' }); await settle();
  assert.deepStrictEqual(asks.slice(2), [{ args: [], pages: [0, 1] }]);
  await s.extension.deactivate();
});

// at 30%, as a first run's tab was made, it has 325 px in the app's own window size, and its Send button is out of sight
test('the chat that opens has the width VS Code gives it', async () => {
  const s = await pageSetup(null);
  const all = [{}];
  const layouts = [];
  s.ui.vscode.window.tabGroups = { all };
  s.ui.commands['vscode.setEditorLayout'] = (l) => { layouts.push(l); };
  const asks = chatAsks(s, () => { all.push({}); return 'opened'; });
  await s.page.receive({ type: 'partsDone' }); await settle();
  assert.deepStrictEqual([asks.length, layouts], [1, []]);
  await s.extension.deactivate();
});

test("the last step's Done: the chat comes once Repos shows and the page has taken the keyboard back, and so keeps it; Repos failing to show doesn't hold it up", async () => {
  let s = await pageSetup(null, {}, CHAT_STEPS_DONE);
  const order = [];
  let shown;
  s.ui.commands['workbench.view.extension.gannet'] = () => { order.push('Repos'); return new Promise((r) => { shown = r; }); };
  const { reveal } = s.page;
  s.page.reveal = (...a) => { order.push('the page'); return reveal(...a); };
  chatAsks(s, () => { order.push('a chat'); return 'there'; });
  await s.page.receive({ type: 'partsDone' }); await settle();
  assert.deepStrictEqual(order, ['Repos'], 'Repos still opening');
  shown(); await settle();
  assert.deepStrictEqual(order, ['Repos', 'the page', 'a chat']);
  await s.extension.deactivate();
  s = await pageSetup(null, {}, CHAT_STEPS_DONE);
  s.ui.commands['workbench.view.extension.gannet'] = () => { throw new Error('no view'); };
  const asks = chatAsks(s);
  await s.page.receive({ type: 'partsDone' }); await settle();
  assert.strictEqual(asks.length, 1);
  await s.extension.deactivate();
});

// VS Code looks every quarter of a second which page has the keyboard: right after a click on the page that came from
// another editor group, that group is still the one in front, and a chat asked for then opened beside it
test("Done, or I'm done for now, clicked while another editor has the keyboard: the page comes to the front before anything opens, and the last step's Done shows Repos all the same", async () => {
  const click = async (type, steps, active) => {
    const s = await pageSetup(null, {}, steps);
    const order = [];
    const { reveal } = s.page;
    s.page.reveal = (...a) => { order.push('the page'); return reveal(...a); };
    s.ui.commands['workbench.view.extension.gannet'] = () => { order.push('Repos'); };
    const { connections } = s.agenticWorks;
    const open = connections.open.bind(connections);
    connections.open = (...a) => { order.push('Connections'); return open(...a); };
    chatAsks(s, () => { order.push('a chat'); return 'opened'; });
    s.page.active = active;
    await s.page.receive({ type }); await settle();
    await s.extension.deactivate();
    return order;
  };
  assert.deepStrictEqual(await click('partsDone', {}, false), ['the page', 'a chat']);
  assert.deepStrictEqual(await click('partsDone', CHAT_STEPS_DONE, false), ['the page', 'Repos', 'the page', 'a chat']);
  assert.deepStrictEqual(await click('doneForNow', {}, false), ['the page', 'Connections', 'a chat']);
  assert.deepStrictEqual(await click('partsDone', {}, true), ['a chat'], 'in front already');
});

test("Done, or I'm done for now, and the page closed as the click is handled: it counts all the same", async () => {
  for (const type of ['partsDone', 'doneForNow']) {
    await withFinishedFile('get-started-finished', async (file) => {
      const s = await pageSetup(null, {}, CHAT_STEPS_DONE);
      const asks = chatAsks(s);
      const late = s.page.receive({ type });
      s.page.dispose();
      await late; await settle();
      assert.deepStrictEqual([asks.length, fs.existsSync(file)], [1, true], type);
      assert.deepStrictEqual(s.ui.out.filter((l) => l.includes(type)), [], 'nothing went wrong');
      await s.extension.deactivate();
    });
  }
});

test('the Agents part off: no chat is asked for; switched on just before Done: one is, once it runs', async () => {
  const s = await pageSetup(null, { 'agenticWorks.agents.enabled': false });
  const asks = chatAsks(s);
  await s.page.receive({ type: 'partsDone' }); await settle();
  assert.deepStrictEqual([asks, s.ui.out.filter((l) => l.includes('a chat'))], [[], []], 'nor is anything logged');
  const settings = s.ui.vscode.workspace.getConfiguration;
  let written;
  let started;
  s.ui.vscode.workspace.getConfiguration = (section) => {
    const c = settings(section);
    return { ...c, update: async (...a) => { await new Promise((r) => { written = r; }); return c.update(...a); } };
  };
  fake.parts.agents = { activate: () => new Promise((r) => { started = r; }) };
  const switching = s.page.receive({ type: 'part', id: 'agents', on: true });
  await settle();
  await s.page.receive({ type: 'partsDone' }); await settle();
  assert.deepStrictEqual([asks, started], [[], undefined], 'its setting still being written');
  written(); await settle();
  assert.deepStrictEqual([asks, typeof started], [[], 'function'], 'the part starting');
  started(); await switching; await settle();
  assert.strictEqual(asks.length, 1);
  await s.extension.deactivate();
});

test("a part's switch still being written at Done, then refused: logged once, as the switch's, and the chat is asked for", async () => {
  const s = await pageSetup(null);
  const asks = chatAsks(s);
  const settings = s.ui.vscode.workspace.getConfiguration;
  let refuse;
  s.ui.vscode.workspace.getConfiguration = (section) => ({ ...settings(section), update: () => new Promise((_, no) => { refuse = no; }) });
  const switching = s.page.receive({ type: 'part', id: 'teams', on: false });
  await settle();
  await s.page.receive({ type: 'partsDone' }); await settle();
  assert.deepStrictEqual(asks, []);
  refuse(new Error('settings.json has errors')); await switching; await settle();
  assert.strictEqual(asks.length, 1);
  assert.deepStrictEqual(s.ui.out.filter((l) => l.includes('has errors')), ['Get started: part: settings.json has errors']);
  await s.extension.deactivate();
});

test("a part's switch refused before Done isn't under way any more: the last step's Done finishes the walkthrough", async () => {
  await withFinishedFile('get-started-finished', async (file) => {
    const s = await pageSetup(null, {}, CHAT_STEPS_DONE);
    const settings = s.ui.vscode.workspace.getConfiguration;
    s.ui.vscode.workspace.getConfiguration = (section) => ({ ...settings(section), update: async () => { throw new Error('settings.json has errors'); } });
    await s.page.receive({ type: 'part', id: 'teams', on: false }); await settle();
    assert.strictEqual(fs.existsSync(file), false, 'the switch itself: not yet');
    await s.page.receive({ type: 'partsDone' }); await settle();
    assert.strictEqual(fs.existsSync(file), true);
    await s.extension.deactivate();
  });
});

test('two part switches under way, and one is through at Done: the chat waits for the other too', async () => {
  const s = await pageSetup(null);
  const asks = chatAsks(s);
  const settings = s.ui.vscode.workspace.getConfiguration;
  const writing = [];
  s.ui.vscode.workspace.getConfiguration = (section) => ({ ...settings(section), update: () => new Promise((r) => { writing.push(r); }) });
  const switches = ['teams', 'jira'].map((id) => s.page.receive({ type: 'part', id, on: false }));
  await settle();
  writing[0](); await switches[0]; await settle();
  await s.page.receive({ type: 'partsDone' }); await settle();
  assert.deepStrictEqual([writing.length, asks], [2, []], 'the other still being written');
  writing[1](); await switches[1]; await settle();
  assert.strictEqual(asks.length, 1);
  await s.extension.deactivate();
});

test("a chat that can't be opened is logged, and the pages are as they would be", async () => {
  const s = await pageSetup(null);
  const asks = chatAsks(s, () => { throw new Error('no room'); });
  await s.page.receive({ type: 'partsDone' }); await settle();
  await s.page.receive({ type: 'doneForNow' }); await settle();
  assert.deepStrictEqual([asks.length, s.ui.out.filter((l) => l.includes('no room'))], [2, Array(2).fill('Get started: a chat could not be opened: no room')]);
  assert.deepStrictEqual([openPages(s.ui, 'agenticWorks.getStarted'), openPages(s.ui, 'agenticWorks.connections')], [0, 1]);
  await s.extension.deactivate();
});

// The company's short list (note 822): a step in agenticWorks.getStarted.stepsOff isn't shown and doesn't count toward
// the walkthrough's finish
test('a step in agenticWorks.getStarted.stepsOff is left out of the page and of the finish', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-finished-'));
  temps.push(dir);
  const file = path.join(dir, 'get-started-finished');
  process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = file;
  try {
    const s = await pageSetup(null, { 'agenticWorks.getStarted.stepsOff': ['secrets'] });
    const st = await s.stateOf();
    assert.ok(st.steps.length > 3 && !st.steps.some((x) => x.id === 'secrets'), 'the page has no secrets step');
    assert.ok(st.steps.some((x) => x.id === 'codebase'), 'the others stay');
    for (const id of ['perch', 'gannet', 'chirp', 'jay', 'kestrel']) s.ui.commands[`workbench.view.extension.${id}`] = () => {};
    for (const key of ['kestrel.signedIn', 'jay.signedIn', 'chirp.signedIn', 'perch.claudeConnected']) {
      await s.run('setContext', key, true); await s.stateOf();
    }
    await s.page.receive({ type: 'notNow', step: 'skillPack' });
    s.ui.config['agents.codebaseIndex.enabled'] = true;
    s.ui.changeConfig(['agents.codebaseIndex.enabled']);
    await s.stateOf();
    await s.page.receive({ type: 'partsDone' }); await s.stateOf();
    assert.strictEqual(fs.existsSync(file), true, 'finished with secrets never done');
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
    env.ui.commands['workbench.action.closeSidebar'] = () => { env.order.push('close'); };
    env.ui.commands['workbench.action.focusSideBar'] = () => { env.order.push('focus'); };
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
    // the side bar dragged closed (docs/notes/101, 2026-12-20): a view hidden while its page says it is at the side
    // bar's minimum width is opened again, the focus back in the editor, with agenticWorks.sideBar.keep on; off (the
    // default) it stays hidden. Since 2026-12-22 once the drag is over (DRAG_MS), and closed first; then opened on
    // the side bar's own last view ("Focus into Primary Side Bar"), not on Teams by name
    env = await begin({ last: 'chirp', config: { 'agenticWorks.sideBar.keep': true }, editor: true });
    env.order.length = 0;
    env.views.value.narrowed('chirp.sidebar', true); env.views.value.shown('chirp.sidebar', false);
    await new Promise((r) => setImmediate(r));
    assert.deepStrictEqual(env.order, [], 'dragged closed: nothing while the drag may still be going on');
    await new Promise((r) => setTimeout(r, DRAG_MS + 100));
    assert.deepStrictEqual(env.order, ['close', 'focus', 'editor'], 'dragged closed: closed, opened on its last view, then the focus back in the editor');
    await env.extension.deactivate();
    env = await begin({ last: 'chirp' });
    env.order.length = 0;
    env.views.value.narrowed('chirp.sidebar', true); env.views.value.shown('chirp.sidebar', false);
    await new Promise((r) => setTimeout(r, DRAG_MS + 100));
    assert.deepStrictEqual(env.order, [], 'the setting off: it stays hidden');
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
    for (const key of ['kestrel.signedIn', 'jay.signedIn', 'chirp.signedIn', 'perch.claudeConnected']) {
      await s.run('setContext', key, true); await s.stateOf();
    }
    await s.page.receive({ type: 'partsDone' }); await s.stateOf();
    await s.page.receive({ type: 'notNow', step: 'skillPack' }); await s.stateOf();
    assert.strictEqual(fs.existsSync(file), false, 'code search left: not yet');
    s.ui.config['agents.codebaseIndex.enabled'] = true;
    s.ui.changeConfig(['agents.codebaseIndex.enabled']); await s.stateOf();
    assert.ok(!Number.isNaN(Date.parse(JSON.parse(fs.readFileSync(file, 'utf8')).finished)), 'the last step, code search turned on: recorded, with when');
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

test('the other signals: claude by perch.claudeConnected (or perch.gatewayReady with a company gateway), github, teams, codebase, tools; a message sent is none', async () => {
  let s = await pageSetup(null);
  await s.run('setContext', 'perch.gatewayReady', true);
  assert.strictEqual((await s.step('claude')).done, false, 'no company gateway: the gateway alone is not it');
  for (const k of ['perch.claudeConnected', 'kestrel.signedIn', 'chirp.signedIn']) await s.run('setContext', k, true);
  s.ui.config['agents.codebaseIndex.enabled'] = true;
  s.ui.changeConfig(['agents.codebaseIndex.enabled']);
  const st = await s.stateOf();
  assert.deepStrictEqual(st.steps.filter((x) => x.done).map((x) => x.id), ['claude', 'teams', 'github', 'codebase']);
  // the talk step's signals, a message sent and the gateway answering, tick nothing now (Sean, 2026-12-18)
  for (const k of ['perch.messageSent', 'perch.gatewayAnswered']) await s.run('setContext', k, true);
  await s.stateOf();
  assert.deepStrictEqual(Object.keys(s.store.get('agenticWorks.getStarted.done')).sort(), ['claude', 'codebase', 'github', 'teams']);
  await s.extension.deactivate();

  s = await pageSetup(EXAMPLE);
  await s.run('setContext', 'perch.claudeConnected', true);
  assert.strictEqual((await s.step('claude')).done, false, 'a company gateway: connected some other way is not it');
  await s.run('setContext', 'perch.gatewayReady', true);
  assert.strictEqual((await s.step('claude')).done, true);
  // a tool: once its own row is connected, whatever the others are
  const [t] = s.fakes.made;
  const tools = async () => (await s.stateOf()).steps.filter((x) => x.tool).map((x) => [x.id, x.done]);
  for (const state of ['unknown', 'checking', 'connecting', 'notConnected']) t.set('mail', { state });
  assert.deepStrictEqual(await tools(), [['tool:docs', false], ['tool:mail', false], ['tool:tickets', false]]);
  t.set('mail', { state: 'connected' });
  assert.deepStrictEqual(await tools(), [['tool:docs', false], ['tool:mail', true], ['tool:tickets', false]]);
  for (const id of ['docs', 'tickets']) t.set(id, { state: 'connected' });
  assert.deepStrictEqual(await tools(), [['tool:docs', true], ['tool:mail', true], ['tool:tickets', true]]);
  assert.strictEqual(s.page.posted.filter((m) => m.type === 'rows').pop().rows.every((r) => r.state === 'connected'), true, 'each change of the rows posted');
  t.set('mail', { state: 'notConnected' });
  assert.deepStrictEqual((await tools())[1], ['tool:mail', true], 'kept done, as every step is: a connection lost later is the Connections page\'s');
  await s.extension.deactivate();
});

// Each of the company's tools is a step of its own (Sean, 2026-12-24: "having ... tools group and child steps in there
// is confusing and we would make them independent steps"): before, one step held a row for each, done with the last
test("each of the company's tools is a step of its own, in the file's order: its name, its row, its details", async () => {
  const company = { ...EXAMPLE, title: 'Example Works', steps: { tools: 'Connect your Example tools' } };
  let s = await pageSetup(company);
  const st = await s.stateOf();
  assert.deepStrictEqual(st.steps.filter((x) => x.tool).map((x) => [x.id, x.tool, x.name, x.done, x.waiting]), [
    ['tool:docs', 'docs', 'Connect Example Docs', false, ''],
    ['tool:mail', 'mail', 'Connect Example Mail', false, ''],
    ['tool:tickets', 'tickets', 'Connect Example Tickets', false, '']]);
  assert.ok(!st.steps.some((x) => x.id === 'tools'), 'no step for them all');
  assert.ok(!st.steps.some((x) => x.name === 'Connect your Example tools'), "the name for them all is the Connections page's");
  // its details are its own, by how it signs in
  const details = (id) => st.steps.find((x) => x.id === id).details;
  for (const [id, name, has, not] of [
    ['tool:docs', 'Example Docs', ['Open the page', 'Check and save'], ['Copy code and open', 'own sign-in in a terminal']],
    ['tool:mail', 'Example Mail', ['Copy code and open'], ['Check and save', 'own sign-in in a terminal']],
    ['tool:tickets', 'Example Tickets', ['own sign-in in a terminal'], ['Check and save', 'Copy code and open']]]) {
    assert.ok(details(id).startsWith(`<p><strong>${name}</strong> is one of the tools Example Works has set up for Claude`), details(id).slice(0, 200));
    for (const w of has) assert.ok(details(id).includes(w), `${id}: ${w}`);
    for (const w of not) assert.ok(!details(id).includes(w), `${id}: not ${w}`);
  }
  // no sign-in shared: nothing said of Teams or Jira, whose steps are there
  assert.ok(!TOOL_STEPS.some((id) => /no step of its own/.test(details(id))));
  assert.ok(st.steps.some((x) => x.id === 'teams') && st.steps.some((x) => x.id === 'jira'));
  await s.extension.deactivate();
  // the file's order, one tool alone, none; a company's note heads each tool's details; the button by its own name
  const [docs, mail, tickets] = EXAMPLE.mcpServers;
  const stepsOf = async (o) => { s = await pageSetup({ ...EXAMPLE, ...o }); const r = (await s.stateOf()).steps; await s.extension.deactivate(); return r; };
  assert.deepStrictEqual((await stepsOf({ mcpServers: [tickets, docs, mail] })).filter((x) => x.tool).map((x) => x.id), ['tool:tickets', 'tool:docs', 'tool:mail']);
  assert.deepStrictEqual((await stepsOf({ mcpServers: [mail] })).map((x) => x.id), ['claude', 'github', 'skillPack', 'tool:mail', 'teams', 'jira', 'codebase', 'parts']);
  assert.deepStrictEqual((await stepsOf({ mcpServers: [] })).map((x) => x.id), ['claude', 'github', 'skillPack', 'teams', 'jira', 'codebase', 'parts']);
  // one that is downloaded first says so, and no other; one without a name goes by its id, as its row does
  const install = { github: { repo: 'example/mcp', assets: { 'linux-x64': 'mcp' } }, to: '~/.local/bin/example-mcp' };
  const [first, unnamed] = (await stepsOf({ mcpServers: [{ ...mail, install }, { ...tickets, name: '' }] })).filter((x) => x.tool);
  assert.deepStrictEqual([first, unnamed].map((x) => [x.name, x.details.includes('downloaded first')]), [['Connect Example Mail', true], ['Connect tickets', false]]);
  assert.ok(unnamed.details.startsWith('<p><strong>tickets</strong> is one of the tools'), unnamed.details.slice(0, 100));
  const named = { ...tickets, connect: { ...tickets.connect, button: 'Sign in with Example' } };
  const noted = await stepsOf({ mcpServers: [docs, named], notes: { tools: 'Ask **the desk** about these.' } });
  for (const id of ['tool:docs', 'tool:tickets']) assert.ok(noted.find((x) => x.id === id).details.startsWith('<p>Ask <strong>the desk</strong> about these.</p>'), id);
  assert.ok(noted.find((x) => x.id === 'tool:tickets').details.includes('<strong>Sign in with Example</strong> runs'));
  assert.ok(!noted.find((x) => x.id === 'github').details.includes('the desk'), 'only on the tools\' steps');
  // no company file: no tools
  s = await pageSetup(null);
  assert.ok(!(await s.stateOf()).steps.some((x) => x.tool));
  await s.extension.deactivate();
});

// Not Now is each tool's own
test("Not Now on a tool's step ticks that step alone", async () => {
  const start = async (...a) => {
    const s = await pageSetup(...a);
    s.done = async () => (await s.stateOf()).steps.filter((x) => x.done).map((x) => x.id);
    return s;
  };
  let s = await start(EXAMPLE);
  await s.page.receive({ type: 'notNow', step: 'tool:mail' });
  assert.deepStrictEqual(await s.done(), ['tool:mail']);
  assert.strictEqual(s.store.get('agenticWorks.getStarted.done')['tool:mail'], true, 'kept');
  // no such tool, or the step there was for them all: nothing
  const lines = s.ui.out.length;
  for (const step of ['tool:nope', 'tool:', 'tools', 'docs', 'tool:docs ', undefined, null, 7]) await s.page.receive({ type: 'notNow', step });
  assert.strictEqual(s.ui.out.length, lines, 'and no error: ' + s.ui.out.slice(lines).join('\n'));
  assert.deepStrictEqual(await s.done(), ['tool:mail']);
  assert.deepStrictEqual(Object.keys(s.store.get('agenticWorks.getStarted.done')), ['tool:mail']);
  // another connected, the last put aside
  s.fakes.made[0].set('docs', { state: 'connected' });
  assert.deepStrictEqual(await s.done(), ['tool:docs', 'tool:mail']);
  await s.page.receive({ type: 'notNow', step: 'tool:tickets' });
  assert.deepStrictEqual(await s.done(), TOOL_STEPS);
  await s.extension.deactivate();
  // no company file: no tools
  s = await start(null);
  const said = s.ui.out.length;
  await s.page.receive({ type: 'notNow', step: 'tool:docs' });
  assert.deepStrictEqual([await s.done(), s.ui.out.slice(said)], [[], []]);
  await s.extension.deactivate();
  // a record that can't be kept is logged
  s = await start(EXAMPLE);
  s.store.update = async () => { throw new Error('disk full'); };
  await s.page.receive({ type: 'notNow', step: 'tool:docs' }); await s.stateOf();
  assert.ok(s.ui.out.some((l) => l.includes('could not record a step: disk full')), s.ui.out.join('\n'));
  await s.extension.deactivate();
  // the tools' steps left out by the company's short list: nothing to put aside
  s = await start(EXAMPLE, { 'agenticWorks.getStarted.stepsOff': ['tools'] });
  await s.page.receive({ type: 'notNow', step: 'tool:docs' });
  assert.deepStrictEqual(await s.done(), []);
  await s.extension.deactivate();
});

// One sign-in for a tool and a part (README, "One sign-in can serve two uses"): the tool's step stands for the part's,
// which showed that same row a second time, and Jira's under the same name
test("a tool whose sign-in is Teams' or Jira's too: its step stands for the part's, and says so", async () => {
  const ids = async (s) => (await s.stateOf()).steps.map((x) => x.id);
  let s = await pageSetup(EXAMPLE, { ...SHARED });   // its own copy: a part is switched off in it
  assert.deepStrictEqual(await ids(s), ['claude', 'github', 'skillPack', ...TOOL_STEPS, 'codebase', 'parts']);
  const details = async (id) => (await s.step(id)).details;
  const teams = /<strong>Teams<\/strong> view[^<]*no step of its own/, jira = /<strong>Jira and Confluence<\/strong> view[^<]*no step of its own/;
  const said = async () => { const r = []; for (const id of TOOL_STEPS) r.push([teams.test(await details(id)), jira.test(await details(id))]); return r; };
  assert.deepStrictEqual(await said(), [[false, false], [true, false], [false, true]]);
  // the part switched off: nothing said of its view; its tool, which is Claude's, stays
  await setEnabled(s.ui, 'teams', false);
  assert.deepStrictEqual([await ids(s), await said()], [['claude', 'github', 'skillPack', ...TOOL_STEPS, 'codebase', 'parts'], [[false, false], [false, false], [false, true]]]);
  await s.extension.deactivate();
  // one of the two alone; a file no tool keeps; no tool at all: the part's own step
  for (const [config, company, steps] of [
    [{ 'teams.signIn.tokenFile': '~/.example-token.json' }, EXAMPLE, ['jira']],
    [{ 'jira.signIn.tokenFile': '~/.t/credentials.json' }, EXAMPLE, ['teams']],
    [{ 'teams.signIn.tokenFile': '~/other.json', 'jira.signIn.tokenFile': '' }, EXAMPLE, ['teams', 'jira']],
    [SHARED, { ...EXAMPLE, mcpServers: [EXAMPLE.mcpServers[0]] }, ['teams', 'jira']],
    [SHARED, { ...EXAMPLE, mcpServers: [] }, ['teams', 'jira']],
    [SHARED, null, ['teams', 'jira']]]) {
    s = await pageSetup(company, config);
    assert.deepStrictEqual((await ids(s)).filter((x) => x === 'teams' || x === 'jira'), steps, JSON.stringify(config));
    await s.extension.deactivate();
  }
  // no other step, whatever its settings say; one tool can stand for both
  s = await pageSetup(EXAMPLE, { 'github.signIn.tokenFile': '~/.example-token.json' });
  assert.ok((await ids(s)).includes('github'));
  await s.extension.deactivate();
  s = await pageSetup(EXAMPLE, { ...SHARED, 'jira.signIn.tokenFile': SHARED['teams.signIn.tokenFile'] });
  assert.deepStrictEqual([await ids(s), await said()], [['claude', 'github', 'skillPack', ...TOOL_STEPS, 'codebase', 'parts'], [[false, false], [true, true], [false, false]]]);
  await s.extension.deactivate();
  // the tools' steps left out by the company's short list: Teams' and Jira's are there, with the tool's row in them
  s = await pageSetup(EXAMPLE, { ...SHARED, 'agenticWorks.getStarted.stepsOff': ['tools'] });
  assert.deepStrictEqual(await ids(s), ['claude', 'github', 'skillPack', 'teams', 'jira', 'codebase', 'parts']);
  assert.deepStrictEqual([(await s.stateOf()).teams.rowId, (await s.stateOf()).jira.rowId], ['mail', 'tickets']);
  await s.extension.deactivate();
  // the company's note for the part heads its tool's details, after the one for the tools
  s = await pageSetup({ ...EXAMPLE, notes: { tools: 'About the tools.', teams: 'About **Teams**.', jira: 'About Jira.' } }, SHARED);
  assert.ok((await details('tool:docs')).startsWith('<p>About the tools.</p>\n<p><strong>Example Docs</strong>'));
  assert.ok((await details('tool:mail')).startsWith('<p>About the tools.</p>\n<p>About <strong>Teams</strong>.</p>\n<p><strong>Example Mail</strong>'));
  assert.ok((await details('tool:tickets')).startsWith('<p>About the tools.</p>\n<p>About Jira.</p>\n<p><strong>Example Tickets</strong>'));
  await s.extension.deactivate();
});

// the setting says which steps there are, so the page follows it
test("a part's token file set or cleared while the page is open: the part's step goes or comes back at once", async () => {
  const s = await pageSetup(EXAMPLE, {});
  const parts = async () => (await s.stateOf()).steps.map((x) => x.id).filter((id) => id === 'teams' || id === 'jira');
  const put = (key, value) => { s.ui.config[key] = value; s.ui.changeConfig([key]); };
  for (const [key, left] of [['teams.signIn.tokenFile', ['jira']], ['jira.signIn.tokenFile', ['teams']]]) {
    put(key, SHARED[key]);
    assert.deepStrictEqual(await parts(), left, key);
    put(key, '');
    assert.deepStrictEqual(await parts(), ['teams', 'jira'], key);
  }
  await s.extension.deactivate();
});

test("a tool's step done on the page shows the view of the part it signs in, once; a tool that signs in none, no view", async () => {
  const views = [];
  const s = await pageSetup(EXAMPLE, SHARED);
  for (const id of ['perch', 'gannet', 'chirp', 'jay', 'kestrel']) s.ui.commands[`workbench.view.extension.${id}`] = () => { views.push(id); };
  await s.stateOf();
  const [t] = s.fakes.made;
  t.set('docs', { state: 'connected' }); await s.stateOf();
  assert.deepStrictEqual(views, [], 'no part of its own');
  // the part may read the sign-in before the tool's check has passed: its view comes with the tool's step, not twice
  await s.run('setContext', 'chirp.signedIn', true); await s.stateOf();
  assert.deepStrictEqual(views, []);
  t.set('mail', { state: 'connected' }); await s.stateOf();
  assert.deepStrictEqual(views, ['chirp']);
  // or after it
  t.set('tickets', { state: 'connected' }); await s.stateOf();
  assert.deepStrictEqual(views, ['chirp', 'jay']);
  const shown = s.page.reveals.length;
  await s.run('setContext', 'jay.signedIn', true); await s.stateOf();
  assert.deepStrictEqual([views, s.page.reveals.length], [['chirp', 'jay'], shown], 'the page keeps still too');
  await s.extension.deactivate();
  // put aside, or its part off: no view
  const off = await pageSetup(EXAMPLE, { ...SHARED, 'agenticWorks.jira.enabled': false });
  for (const id of ['chirp', 'jay']) off.ui.commands[`workbench.view.extension.${id}`] = () => { views.push(id); };
  await off.stateOf();
  await off.page.receive({ type: 'notNow', step: 'tool:mail' }); await off.stateOf();
  off.fakes.made[0].set('tickets', { state: 'connected' }); await off.stateOf();
  assert.deepStrictEqual(views, ['chirp', 'jay']);
  await off.extension.deactivate();
  // several done at once: the first one's that has a view; a tool that signs in both parts: Teams'
  for (const [config, want] of [[SHARED, ['chirp']], [{ ...SHARED, 'teams.signIn.tokenFile': '' }, ['jay']], [{ ...SHARED, 'jira.signIn.tokenFile': SHARED['teams.signIn.tokenFile'] }, ['chirp']]]) {
    const all = await pageSetup(EXAMPLE, config);
    views.length = 0;
    for (const id of ['chirp', 'jay']) all.ui.commands[`workbench.view.extension.${id}`] = () => { views.push(id); };
    await all.stateOf();
    const [tools] = all.fakes.made, rows = tools.rows().map((r) => ({ ...r, state: 'connected' }));
    tools.rows = () => rows;
    tools.set('docs', { state: 'connected' });
    const { steps } = await all.stateOf();
    assert.deepStrictEqual(views, want);
    assert.deepStrictEqual(steps.filter((x) => x.done).map((x) => x.id), TOOL_STEPS, 'each of them ticked, by the one update');
    await all.extension.deactivate();
  }
  // the last step of all: Repos, once. What a part says of its sign-in later shows nothing
  const last = await pageSetup(EXAMPLE, SHARED, { 'agenticWorks.getStarted.done': Object.fromEntries(['claude', 'github', 'skillPack', 'tool:docs', 'tool:mail', 'codebase', 'parts'].map((id) => [id, true])) });
  views.length = 0;
  for (const id of ['gannet', 'chirp', 'jay']) last.ui.commands[`workbench.view.extension.${id}`] = () => { views.push(id); };
  await last.stateOf();
  last.fakes.made[0].set('tickets', { state: 'connected' }); await last.stateOf();
  assert.deepStrictEqual(views, ['gannet']);
  for (const key of ['chirp.signedIn', 'jay.signedIn']) { await last.run('setContext', key, true); await last.stateOf(); }
  assert.deepStrictEqual(views, ['gannet']);
  await last.extension.deactivate();
});

// The finish counts each tool's step, and no step the page hasn't: Teams' and Jira's, while a tool signs them in
test("the walkthrough's finish: each tool's step counts, and not the part's step a tool stands for", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-finished-'));
  temps.push(dir);
  const file = path.join(dir, 'get-started-finished');
  process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = file;
  const DONE = 'agenticWorks.getStarted.done', carried = { 'agenticWorks.getStarted.carriedOver': true };
  const marks = (...ids) => ({ [DONE]: Object.fromEntries(ids.map((id) => [id, true])) });
  try {
    // Teams and Jira never signed in: no step asks for them
    let s = await pageSetup(EXAMPLE, SHARED, { ...marks('claude', 'github', 'skillPack', 'codebase', 'parts'), ...carried });
    for (const id of ['gannet', 'chirp', 'jay']) s.ui.commands[`workbench.view.extension.${id}`] = () => {};
    for (const [i, step] of TOOL_STEPS.entries()) {
      assert.strictEqual(fs.existsSync(file), false, `${TOOL_STEPS.length - i} left`);
      if (i % 2) await s.page.receive({ type: 'notNow', step });
      else s.fakes.made[0].set(step.slice(5), { state: 'connected' });
      await s.stateOf();
    }
    assert.strictEqual(fs.existsSync(file), true, 'the last tool: finished');
    await s.extension.deactivate();
    fs.rmSync(file);
    // no tool signs Teams in: its step counts
    s = await pageSetup(EXAMPLE, { 'jira.signIn.tokenFile': '~/.t/credentials.json' }, { ...marks('claude', 'github', 'skillPack', 'codebase', 'parts', ...TOOL_STEPS), ...carried });
    s.ui.commands['workbench.view.extension.gannet'] = () => {};
    assert.strictEqual(fs.existsSync(file), false, 'Teams left');
    await s.run('setContext', 'chirp.signedIn', true); await s.stateOf();
    assert.strictEqual(fs.existsSync(file), true);
    await s.extension.deactivate();
    fs.rmSync(file);
    // the tools' steps left out by the company's short list: none counts, and Teams' and Jira's do
    s = await pageSetup(EXAMPLE, { ...SHARED, 'agenticWorks.getStarted.stepsOff': ['tools'] }, { ...marks('claude', 'github', 'skillPack', 'codebase', 'parts', 'jira'), ...carried });
    s.ui.commands['workbench.view.extension.gannet'] = () => {};
    assert.strictEqual(fs.existsSync(file), false, 'Teams left');
    await s.run('setContext', 'chirp.signedIn', true); await s.stateOf();
    assert.strictEqual(fs.existsSync(file), true);
    await s.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

// An earlier build's record has one mark for the tools, `tools`: each tool's step takes it, once. Not a tool that now
// stands for Teams' or Jira's step too while that step isn't done: nobody has done it or put it aside
test("an earlier build's mark for all the tools becomes each tool's own", async () => {
  const DONE = 'agenticWorks.getStarted.done';
  const run = async (company, config, marks) => {
    const s = await pageSetup(company, config, { [DONE]: Object.fromEntries(marks.map((id) => [id, true])) });
    await s.stateOf();
    const kept = Object.keys(s.store.get(DONE)).sort();
    await s.extension.deactivate();
    return kept;
  };
  assert.deepStrictEqual(await run(EXAMPLE, {}, ['tools', 'github']), ['github', ...TOOL_STEPS]);
  assert.deepStrictEqual(await run(EXAMPLE, {}, ['github']), ['github'], 'none: nothing taken');
  assert.deepStrictEqual(await run(EXAMPLE, SHARED, ['tools', 'teams', 'jira']), ['jira', 'teams', ...TOOL_STEPS], "Teams' and Jira's done: all three");
  assert.deepStrictEqual(await run(EXAMPLE, SHARED, ['tools', 'jira']), ['jira', 'tool:docs', 'tool:tickets'], "Teams' left: its tool's too");
  assert.deepStrictEqual(await run(EXAMPLE, SHARED, ['tools']), ['tool:docs']);
  assert.deepStrictEqual(await run(EXAMPLE, { ...SHARED, 'agenticWorks.teams.enabled': false }, ['tools', 'jira']), ['jira', ...TOOL_STEPS], 'Teams off: nothing of it left');
  assert.deepStrictEqual(await run(EXAMPLE, { ...SHARED, 'agenticWorks.getStarted.stepsOff': ['tools'] }, ['tools']), TOOL_STEPS, "Teams' and Jira's own steps are there");
  // no valid company file: its tools aren't known, and the mark waits
  assert.deepStrictEqual(await run(null, {}, ['tools']), ['tools']);
  // taken once: a tool the company file adds later is not done
  const s = await pageSetup({ ...EXAMPLE, mcpServers: EXAMPLE.mcpServers.slice(0, 2) }, {}, { [DONE]: { tools: true } });
  await s.stateOf();
  const kept = s.store.get(DONE);
  await s.extension.deactivate();
  const later = await pageSetup(EXAMPLE, {}, { [DONE]: kept });
  assert.deepStrictEqual((await later.stateOf()).steps.filter((x) => x.tool).map((x) => x.done), [true, true, false]);
  await later.extension.deactivate();
});

test("a start on an earlier build's record goes by the marks as carried over: whether it is finished, and opens the page", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-finished-'));
  temps.push(dir);
  const file = path.join(dir, 'get-started-finished');
  process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = file;
  const start = async (marks, config = {}, inspect = {}) => {
    const env = firstStartSetup({ ...SHARED, ...config });
    Object.assign(env.ui.inspect, inspect);
    const company = path.join(env.root, 'company.json');
    fs.writeFileSync(company, JSON.stringify(EXAMPLE));
    process.env.AGENTIC_WORKS_COMPANY_FILE = company;
    env.store.map.set('agenticWorks.firstStart.done', true);
    env.store.map.set('agenticWorks.getStarted.done', Object.fromEntries(marks.map((id) => [id, true])));
    await activateFirst(env, { makeTools: fakeTools().makeTools });
    const kept = Object.keys(env.store.get('agenticWorks.getStarted.done')).filter((id) => id.startsWith('tool:')).sort();
    const r = { finished: fs.existsSync(file), opened: env.order.includes('page'), kept };
    await env.extension.deactivate();
    fs.rmSync(file, { force: true });
    return r;
  };
  const others = ['claude', 'github', 'skillPack', 'codebase', 'parts', 'tools'];
  try {
    assert.deepStrictEqual(await start([...others, 'teams', 'jira']), { finished: true, opened: false, kept: TOOL_STEPS });
    // Teams never signed in: its tool's step is left, a workspace that switches Teams off for itself or not; not so
    // when the user has it off
    const left = { finished: false, opened: true, kept: ['tool:docs', 'tool:tickets'] };
    const off = { 'agenticWorks.teams.enabled': false };
    assert.deepStrictEqual(await start([...others, 'jira']), left);
    assert.deepStrictEqual(await start([...others, 'jira'], off, { 'agenticWorks.teams.enabled': { globalValue: true, workspaceValue: false } }), left);
    assert.deepStrictEqual(await start([...others, 'jira'], off), { finished: true, opened: false, kept: TOOL_STEPS });
    // the very first look at such a record has them already
    const s = await pageSetup(EXAMPLE, SHARED);
    s.store.map.set('agenticWorks.getStarted.done', Object.fromEntries([...others, 'teams', 'jira'].map((id) => [id, true])));
    assert.strictEqual(s.agenticWorks.getStarted.unfinished(), false);
    await s.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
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
    for (const own of [{ ghLogins: async () => [] }, { ghAccounts: async () => [] }, { spawnGh: fakeSpawn().spawn }]) {
      assert.doesNotThrow(() => new AgenticWorks(env.base, [], output, own), Object.keys(own)[0]);
    }
  } finally {
    delete process.env.AGENTIC_WORKS_TEST;
    process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH = '1';
  }
});

// A start copies the company's skills and claims an installer's request for Get started, both in the home: tests leave
// this machine's alone (a test run had removed a company's skill: the test's company file listed none)
test('under the test harness, a start leaves the home\'s skills and its Get started request alone', async () => {
  const { syncSkills, OLD_OWN_RECORD } = require('../src/skills');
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
    // a test that wants the pass gives it, and gets the company's skills. The own pass begins from the older version's
    // record (beginFrom), so an upgrading user's copy of the items skill is taken over; the company's doesn't
    const calls = [];
    const t = await pageSetup({ ...EXAMPLE, skills: [{ id: 'acme-skill', source }] }, {}, {}, { syncSkills: (skills, opts) => { calls.push([skills.map((k) => k.id), opts.record, opts.beginFrom]); return null; } });
    assert.deepStrictEqual(calls, [[['agentic-works-items'], '.config/agentic-works/own-skills-2.json', OLD_OWN_RECORD], [['acme-skill'], '.config/agentic-works/skills.json', undefined]]);
    await t.extension.deactivate();
    // with no company file, a start makes one call: the own one
    const none = [];
    const u = await pageSetup(null, {}, {}, { syncSkills: (skills, opts) => { none.push([skills.map((k) => k.id), opts.record, opts.beginFrom]); return null; } });
    assert.deepStrictEqual(none, [[['agentic-works-items'], '.config/agentic-works/own-skills-2.json', OLD_OWN_RECORD]]);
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

// agenticWorks.applySkillCatalog, the sidebar's switch for the company's skill catalog (a server marked skillCatalog):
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
  delete data.mcpServers[0].skillList;
  for (const [none, why] of [[EXAMPLE, 'no catalog: nothing to list'], [data, 'nor with one that names no list: nothing is asked'], [null, 'nor with no company file']]) {
    const u = await pageSetup(none);
    assert.strictEqual(await u.run('agenticWorks.skillCatalogList'), null, why);
    assert.deepStrictEqual(u.fakes.made.flatMap((x) => x.calls).filter(([what]) => what === 'catalogList'), [], why);
    await u.extension.deactivate();
  }
});

// agenticWorks.refreshCodexList, from a Codex tab that wants the company's server's tools (note 823): asked for by
// Connect your tools, where the token is, of the server as the company file has it by then; what fails is logged
test('agenticWorks.refreshCodexList has Connect your tools get the list for Codex tabs, and logs what fails', async () => {
  const s = await pageSetup(EXAMPLE), t = s.fakes.made[0], logged = [], log = s.agenticWorks.log;
  const asked = (x) => x.calls.filter((c) => c[0] === 'refreshCodexList').map((c) => [c[1].id, c[1].register.url, c[1].codex.instructions]);
  assert.deepStrictEqual([await s.run('agenticWorks.refreshCodexList'), asked(t)], [null, []], 'no server of the company\'s is for Codex');
  // the company file gives them one while the window is open: a tab reads the file anew, and so does this
  const newer = JSON.parse(JSON.stringify(EXAMPLE)), docs = newer.mcpServers[0];
  Object.assign(docs, { skillCatalog: true, codex: { instructions: 'The docs.' } }); docs.register.url = 'https://new.example.com/mcp';
  const give = () => fs.writeFileSync(process.env.AGENTIC_WORKS_COMPANY_FILE, JSON.stringify(newer));
  give();
  assert.deepStrictEqual([await s.run('agenticWorks.refreshCodexList'), asked(t)], [null, [['docs', 'https://new.example.com/mcp', 'The docs.']]]);
  s.agenticWorks.log = (line) => { logged.push(line); log.call(s.agenticWorks, line); };
  t.codexAnswer = { tools: 3 }; assert.deepStrictEqual([await s.run('agenticWorks.refreshCodexList'), logged], [{ tools: 3 }, []]);
  t.codexAnswer = { error: '401' }; assert.deepStrictEqual([await s.run('agenticWorks.refreshCodexList'), logged], [{ error: '401' }, ['The company\'s server for Codex tabs: its tools couldn\'t be got: 401']]);
  await s.extension.deactivate();
  const u = await pageSetup(null);
  assert.strictEqual(await u.run('agenticWorks.refreshCodexList'), null, 'no company file: nothing to ask');
  give(); await u.run('agenticWorks.refreshCodexList');
  assert.deepStrictEqual(asked(u.fakes.made.at(-1)).length, 1, 'one that came since');
  await u.extension.deactivate();
});

// the own skills' pass has a try of its own: when it throws, that is logged and the company's pass still runs
test('a start whose pass for Agentic Works\' own skills throws logs it, and still runs the company\'s', async () => {
  const { OLD_OWN_RECORD } = require('../src/skills');
  const calls = [];
  const syncSkills = (skills, opts) => {
    calls.push([skills.map((k) => k.id), opts.record, opts.beginFrom]);
    if (calls.length === 1) throw new Error('the own pass broke');
    return null;
  };
  const s = await pageSetup({ ...EXAMPLE, skills: [{ id: 'acme-skill', source: 'acme-skill' }] }, {}, {}, { syncSkills });
  assert.deepStrictEqual(calls, [[['agentic-works-items'], '.config/agentic-works/own-skills-2.json', OLD_OWN_RECORD], [['acme-skill'], '.config/agentic-works/skills.json', undefined]]);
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

// ---- gateway.openTabOnTalk: a company installer's first run (its request file) opens a Claude tab by itself, empty,
// on the profile new tabs start on, once that profile can run (perch.newTabReady, note 821). The talk step it was
// named for is gone, and with it the tab outside a first run, Open Claude Tab and the "Hello" typed in (Sean,
// 2026-12-18: "during walk through, we let the user say hello, let's get rid of this step"; the first run's tab: "open
// by itself just empty")
const AUTO = { ...EXAMPLE, gateway: { ...EXAMPLE.gateway, openTabOnTalk: true } };
// perch.sessionCount and perch.openFirstTab, faked: `count` and `answer` are what they say, each call recorded; and
// Agentic Works' agenticWorks.openFirstTab, which runs perch.openFirstTab, watched (`ran`)
function fakePerch(s, { count = 0, answer = 'opened' } = {}) {
  const f = { calls: [], args: [], ran: [], count, answer };
  s.ui.commands['perch.sessionCount'] = () => { f.calls.push('sessionCount'); return typeof f.count === 'function' ? f.count() : f.count; };
  s.ui.commands['perch.openFirstTab'] = (...a) => { f.calls.push('openFirstTab'); f.args.push(a); return typeof f.answer === 'function' ? f.answer() : f.answer; };
  const root = s.ui.commands['agenticWorks.openFirstTab'];
  if (root) s.ui.commands['agenticWorks.openFirstTab'] = (...a) => { f.ran.push('agenticWorks.openFirstTab'); return root(...a); };
  return f;
}
const settle = async () => { for (let i = 0; i < 10; i++) await tick(); };
// what comes a moment later, for up to 3 seconds
const until = async (pred) => { for (let i = 0; i < 300 && !pred(); i++) await new Promise((r) => setTimeout(r, 10)); };

test('openTabOnTalk outside a first run: the profile new tabs start on able to run opens no tab, and the page has no Open Claude Tab or New tab', async () => {
  const s = await pageSetup(AUTO);
  const f = fakePerch(s);
  const ran = [];
  for (const id of ['agenticWorks.newClaudeTab', 'agenticWorks.newCodexTab']) s.ui.commands[id] = (...a) => { ran.push([id, ...a]); };
  const st = await s.stateOf();
  assert.ok(!st.steps.some((x) => x.id === 'agents'), 'no talk step');
  assert.strictEqual(st.agents, undefined, 'nothing about a tab in the state');
  await s.run('setContext', 'perch.gatewayReady', true);
  await s.run('setContext', 'perch.newTabReady', true);
  await settle();
  await new Promise((r) => setTimeout(r, 50));
  assert.deepStrictEqual(f.calls, [], 'able to run: no tab, and no Perch tab counted');
  for (const m of [{ type: 'openTab' }, { type: 'newTab', kind: 'claude' }, { type: 'newTab', kind: 'codex' }]) await s.page.receive(m);
  await settle();
  assert.deepStrictEqual([f.calls, ran], [[], []], 'Open Claude Tab and New Claude Tab / New Codex Tab are gone with the step');
  assert.strictEqual(s.store.get('agenticWorks.getStarted.autoTabOpened'), undefined, 'nothing recorded');
  await s.extension.deactivate();
});

// a refused key undoes Connect only, so that a working key takes the user through it again; only a first run opens a tab
test('a refused key: Connect undone, the reason shown; a working key ticks Connect again, and opens no tab', async () => {
  const s = await pageSetup(AUTO, {}, { 'agenticWorks.getStarted.done': { github: true, claude: true } });
  const f = fakePerch(s);
  let st = await s.stateOf();
  assert.strictEqual(st.claude.refused, null, 'nothing refused yet');
  await s.run('setContext', 'perch.gatewayRefused', 'Key is blocked');
  await settle();
  st = await s.stateOf();
  assert.deepStrictEqual(st.steps.filter((x) => x.done).map((x) => x.id), ['github'], 'Connect is not done any more');
  assert.deepStrictEqual(st.claude.refused, { reason: 'Key is blocked' }, 'the step says why');
  assert.deepStrictEqual(s.store.get('agenticWorks.getStarted.done'), { github: true }, 'and that is kept');
  // a new key the gateway takes: ready, Connect done again; no tab
  await s.run('setContext', 'perch.gatewayRefused', false);
  await s.run('setContext', 'perch.gatewayReady', true);
  await s.run('setContext', 'perch.newTabReady', true);
  await settle();
  await new Promise((r) => setTimeout(r, 50));
  st = await s.stateOf();
  assert.deepStrictEqual([st.claude.refused, (await s.step('claude')).done, f.calls], [null, true, []]);
  // refused with no reason given
  await s.run('setContext', 'perch.gatewayRefused', true);
  assert.deepStrictEqual((await s.stateOf()).claude.refused, { reason: '' });
  await s.extension.deactivate();
});

test('a first run (asked for by the request file): the profile new tabs start on able to run opens a Claude tab on it, empty, alongside other Perch tabs; once', async () => {
  const s = await pageSetup(AUTO);
  const f = fakePerch(s, { count: 2 });
  s.agenticWorks.getStarted.firstRun();
  await settle();
  assert.deepStrictEqual(f.calls, [], 'not before it can run (a key being checked, a sign-in not done)');
  await s.run('setContext', 'perch.gatewayReady', true);
  await settle();
  assert.deepStrictEqual(f.calls, [], "the gateway ready isn't it: new tabs may start on another profile");
  await s.run('setContext', 'perch.newTabReady', true);
  await until(() => f.calls.includes('openFirstTab'));
  assert.deepStrictEqual([f.ran, f.calls], [['agenticWorks.openFirstTab'], ['openFirstTab']], 'beside the page; other Perch tabs open: shown or opened all the same');
  assert.deepStrictEqual(f.args, [[]], 'empty: nothing typed in it (Sean, 2026-12-18: "open by itself just empty")');
  await until(() => s.agenticWorks.getStarted.autoTab.settled);
  await s.run('setContext', 'perch.newTabReady', true);
  await settle();
  assert.deepStrictEqual(f.calls, ['openFirstTab'], 'once');
  assert.strictEqual(s.store.get('agenticWorks.getStarted.autoTabOpened'), undefined, 'nothing recorded: a later start has no first run');
  await s.extension.deactivate();
});

test('a first run with a refused key: no chat tab until a key the gateway takes; then one, empty', async () => {
  const s = await pageSetup(AUTO);
  const f = fakePerch(s);
  s.agenticWorks.getStarted.firstRun();
  // new tabs start on the gateway, whose key is refused: it can't run
  await s.run('setContext', 'perch.gatewayRefused', 'Key is blocked');
  await s.run('setContext', 'perch.gatewayReady', false);
  await s.run('setContext', 'perch.newTabReady', false);
  await settle();
  assert.deepStrictEqual(f.calls, []);
  await s.run('setContext', 'perch.gatewayRefused', false);
  await s.run('setContext', 'perch.gatewayReady', true);
  await s.run('setContext', 'perch.newTabReady', true);
  await until(() => f.calls.includes('openFirstTab'));
  assert.deepStrictEqual([f.calls, f.args], [['openFirstTab'], [[]]]);
  await s.extension.deactivate();
});

test('a first run: Agents off, the page closed, or no openTabOnTalk: no tab', async () => {
  let s = await pageSetup(AUTO, { 'agenticWorks.agents.enabled': false });
  let f = fakePerch(s);
  s.agenticWorks.getStarted.firstRun();
  await s.run('setContext', 'perch.newTabReady', true);
  await settle();
  assert.deepStrictEqual(f.calls, [], 'Agents off: none');
  await s.extension.deactivate();

  s = await pageSetup(AUTO);
  f = fakePerch(s);
  s.agenticWorks.getStarted.firstRun();
  s.page.dispose();
  await s.run('setContext', 'perch.newTabReady', true);
  await settle();
  assert.deepStrictEqual(f.calls, [], 'the page closed: none');
  await s.extension.deactivate();

  s = await pageSetup(EXAMPLE);
  f = fakePerch(s);
  s.agenticWorks.getStarted.firstRun();
  await s.run('setContext', 'perch.newTabReady', true);
  await settle();
  assert.deepStrictEqual(f.calls, [], 'without the opt-in: none');
  await s.extension.deactivate();
});

test('a first run\'s tab: one open at a time; a failed one is tried again a few times, then left for this window', async () => {
  let s = await pageSetup(AUTO);
  let f = fakePerch(s);
  let release;
  f.answer = () => new Promise((r) => { release = r; });
  s.agenticWorks.getStarted.firstRun();
  await s.run('setContext', 'perch.newTabReady', true);
  await s.run('setContext', 'perch.claudeConnected', true);
  await s.run('setContext', 'perch.newTabReady', true);
  await settle();
  assert.deepStrictEqual(f.calls, ['openFirstTab'], 'refreshes while one is out start no other');
  release('revealed');
  await settle();
  await s.run('setContext', 'perch.newTabReady', true);
  await settle();
  assert.deepStrictEqual(f.calls, ['openFirstTab'], 'there: no other');
  await s.extension.deactivate();

  s = await pageSetup(AUTO);
  f = fakePerch(s, { answer: 'failed' });
  s.agenticWorks.getStarted.autoTabRetriesMs = [5, 5];
  s.agenticWorks.getStarted.firstRun();
  await s.run('setContext', 'perch.newTabReady', true);
  await settle();
  await new Promise((r) => setTimeout(r, 60));
  await settle();
  assert.deepStrictEqual(f.calls.filter((c) => c === 'openFirstTab').length, 3, 'tried, then tried again twice');
  await s.run('setContext', 'perch.newTabReady', true);
  await settle();
  assert.deepStrictEqual(f.calls.filter((c) => c === 'openFirstTab').length, 3, 'tried enough for this window');
  await s.extension.deactivate();
});

// The first run's tab with the company's sign-in step (note 821): new tabs start on the sign-in profile, first in the
// list, so the tab waits on its sign-in, not on the gateway; skipped, on a gateway key that makes the gateway the
// profile new tabs start on (the Agents part says which can run: perch.newTabReady)
const AUTO_SIGN_IN = { ...SIGN_IN, gateway: AUTO.gateway };

test('a first run whose sign-in step passes: the tab opens once perch.newTabReady is true, on the profile new tabs start on', async () => {
  const s = await pageSetup(AUTO_SIGN_IN, {}, { 'agenticWorks.email': 'ana.silva@example.com' });
  const f = fakePerch(s);
  let finish;
  s.ui.commands['perch.companySignIn'] = () => new Promise((r) => { finish = r; });
  s.agenticWorks.getStarted.firstRun();
  const signingIn = s.page.receive({ type: 'companySignIn' });
  await settle();
  assert.deepStrictEqual(f.calls, [], 'not while it signs in');
  // the Agents part: signed in, the profile now the last used and able to run; no gateway key yet
  await s.run('setContext', 'perch.companySignedIn', true);
  await s.run('setContext', 'perch.newTabReady', true);
  finish({ ok: true });
  await signingIn;
  await until(() => f.calls.includes('openFirstTab'));
  assert.deepStrictEqual([f.ran, f.calls, f.args], [['agenticWorks.openFirstTab'], ['openFirstTab'], [[]]], "the Agents part's tab on the profile new tabs start on, empty");
  assert.strictEqual((await s.step('companySignIn')).done, true);
  await s.extension.deactivate();
});

test('a first run with the sign-in step skipped: no tab until a gateway key works, then one', async () => {
  const s = await pageSetup(AUTO_SIGN_IN);
  const f = fakePerch(s);
  s.agenticWorks.getStarted.firstRun();
  await s.page.receive({ type: 'notNow', step: 'companySignIn' });
  // new tabs start on the sign-in profile, signed out: it can't run, whatever a key the installer left says
  await s.run('setContext', 'perch.gatewayReady', true);
  await s.run('setContext', 'perch.newTabReady', false);
  await settle();
  assert.deepStrictEqual(f.calls, [], "the profile new tabs start on can't run: no tab");
  // a key saved in the gateway's step: new tabs start on the gateway, which can run
  await s.run('setContext', 'perch.newTabReady', true);
  await until(() => f.calls.includes('openFirstTab'));
  await until(() => s.agenticWorks.getStarted.autoTab.settled);
  await s.run('setContext', 'perch.newTabReady', true);
  await settle();
  assert.deepStrictEqual([f.calls, f.args], [['openFirstTab'], [[]]], 'one, empty');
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

// No secret check step (Sean, 2026-12-21: "remove the turn on secret step, by default turn off"): the check is off unless
// turned on in settings or by its commands. notes.secrets in a company's file still loads, and shows nowhere; a page
// left open from before that posts secretsOn changes nothing.
test('no secret check step: off by default, and nothing on the page turns it on', async () => {
  const s = await pageSetup({ ...EXAMPLE, notes: { secrets: 'Report a leaked key to security.' } });
  const st = await s.stateOf();
  assert.ok(!st.steps.some((x) => x.id === 'secrets'), 'no secrets step');
  assert.ok(!('secretCheck' in st), 'the page is told nothing about it');
  assert.ok(!JSON.stringify(st).includes('Report a leaked key'), 'the company\'s note for it shows nowhere');
  await s.page.receive({ type: 'secretsOn' }); await s.stateOf();
  await s.page.receive({ type: 'notNow', step: 'secrets' }); await s.stateOf();
  assert.deepStrictEqual(s.ui.updates.filter((u) => u[0] === 'agents.secretCheck.enabled'), [], 'nothing written');
  assert.ok(!(await s.stateOf()).steps.some((x) => x.id === 'secrets'));
  await s.extension.deactivate();
});

test('Not Now, Turn On, Done and All settings run the walkthrough\'s commands and tick their steps', async () => {
  const s = await pageSetup(EXAMPLE);
  const ran = [];
  for (const id of ['agenticWorks.connectClaudeNotNow', 'agenticWorks.toolsNotNow', 'agenticWorks.codebaseSearchNotNow', 'agenticWorks.codebaseSearchOn', 'agenticWorks.openSettings']) {
    s.ui.commands[id] = () => { ran.push(id); };
  }
  await s.page.receive({ type: 'notNow', step: 'claude' });
  assert.deepStrictEqual(ran, ['agenticWorks.connectClaudeNotNow']);
  assert.strictEqual((await s.step('claude')).done, true);
  for (const step of TOOL_STEPS) await s.page.receive({ type: 'notNow', step });
  await s.page.receive({ type: 'codebaseOn' });
  await s.page.receive({ type: 'openSettings' });
  await s.page.receive({ type: 'notNow', step: 'nope' });
  assert.deepStrictEqual(ran.slice(1), ['agenticWorks.codebaseSearchOn', 'agenticWorks.openSettings'], "none for a tool's Not Now");
  assert.deepStrictEqual((await s.stateOf()).steps.filter((x) => x.done).map((x) => x.id), ['claude', ...TOOL_STEPS, 'codebase', 'parts']);
  await s.extension.deactivate();
  const p = await pageSetup(null);
  await p.page.receive({ type: 'partsDone' });
  assert.strictEqual((await p.step('parts')).done, true);
  await p.extension.deactivate();
});

test('the skill pack step: the packs in place, through perch.skillPacks.request, and done once perch.skillPackChosen is set (note 251)', async () => {
  const s = await pageSetup(null);
  const asked = [];
  const packs = [{ id: 'tstack', label: 'tstack', line: 'l1', installed: false }, { id: 'none', label: 'None', line: 'l2', installed: true }];
  let pickReply = { ok: false, line: 'fatal: no network' };
  s.ui.commands['perch.skillPacks.request'] = async (m) => { asked.push(m); return m.type === 'list' ? { packs, current: 'none' } : pickReply; };
  const st = await s.stateOf();
  assert.deepStrictEqual(st.steps.find((x) => x.id === 'skillPack').name, 'Agentic Development Skill Pack');
  assert.strictEqual(st.steps.find((x) => x.id === 'skillPack').done, false);
  const said = () => s.page.posted.filter((m) => m.type === 'skillPacks');
  await s.page.receive({ type: 'skillPacks' });
  assert.deepStrictEqual(asked, [{ type: 'list' }]);
  assert.deepStrictEqual(said(), [{ type: 'skillPacks', packs, current: 'none' }]);
  // a pick: busy while it runs; a failed install is said, with the list again
  await s.page.receive({ type: 'skillPackPick', id: 'tstack' });
  assert.deepStrictEqual(asked.slice(1), [{ type: 'pick', id: 'tstack' }, { type: 'list' }]);
  assert.deepStrictEqual(said().slice(1), [{ type: 'skillPacks', busy: 'tstack' }, { type: 'skillPacks', packs, current: 'none', error: 'tstack could not be installed: fatal: no network' }]);
  pickReply = { ok: true };
  await s.page.receive({ type: 'skillPackPick', id: 'tstack' });
  assert.deepStrictEqual(said().slice(3), [{ type: 'skillPacks', busy: 'tstack' }, { type: 'skillPacks', packs, current: 'none' }]);
  // the Agents part not answering: said, and nothing else
  s.ui.commands['perch.skillPacks.request'] = async () => { throw new Error('command not found'); };
  await s.page.receive({ type: 'skillPacks' });
  assert.deepStrictEqual(said().pop(), { type: 'skillPacks', error: "The skill packs couldn't be listed: command not found" });
  await s.run('setContext', 'perch.skillPackChosen', true);
  assert.strictEqual((await s.step('skillPack')).done, true);
  await s.extension.deactivate();
  const n = await pageSetup(null);
  await n.page.receive({ type: 'notNow', step: 'skillPack' });
  assert.strictEqual((await n.step('skillPack')).done, true, 'Not Now ticks it without a command');
  assert.strictEqual(n.ui.contexts['perch.skillPackChosen'], true, "and the walkthrough's step too (its completion is that context)");
  await n.extension.deactivate();
});

test('the skill pack step names the pack new chats get: the company file\'s, else Trivialpowers; Not Now stores no pick (note 251)', async () => {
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
  const all = ['github', 'claude', 'skillPack', 'teams', 'jira', 'codebase', 'parts'];
  const doneBut = (...left) => ({ 'agenticWorks.getStarted.done': Object.fromEntries(all.filter((id) => !left.includes(id)).map((id) => [id, true])) });
  const settle = async () => { for (let i = 0; i < 5; i++) await tick(); };
  try {
    let s = await pageSetup(null, {}, doneBut('claude', 'parts'));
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
  const all = ['github', 'claude', 'skillPack', 'teams', 'jira', 'codebase', 'parts'];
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
    s = await pageSetup(null, {}, doneBut('claude', 'parts'));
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

// The page with a gh that has these accounts (test/fakeGh.js), which Agentic Works then reads as ever. begin(message):
// a sign-in begun on the page, as far as gh's own, whose child it gives; did(): what gh was asked but for its accounts
async function githubPage(users = []) {
  const gh = ghWith(users);
  const s = await pageSetup(null, {}, {}, { ghLogins: undefined, spawnGh: gh.spawn });
  await settle();
  const begin = async (m = { type: 'github' }) => { await s.page.receive(m); await settle(); return gh.login(); };
  const waiting = async () => (await s.step('github')).waiting;
  return { ...s, gh, begin, waiting, did: () => gh.did().filter((d) => d !== 'auth status') };
}

test('github signs in on the page: gh with no terminal, its code shown with Copy code & open, then git set up and the logins read', async () => {
  const s = await githubPage(), { gh } = s;
  const refreshed = [];
  s.ui.commands['kestrel.refresh'] = () => { refreshed.push(1); };
  const login = await s.begin();
  assert.deepStrictEqual([s.did(), gh.calls.at(-1).args], [['auth login'], LOGIN_ARGS], 'gh auth login, once');
  assert.deepStrictEqual(s.ui.terminals || [], [], 'no terminal');
  let st = await s.stateOf();
  assert.strictEqual(await s.waiting(), "Starting GitHub's sign-in…");
  assert.deepStrictEqual([st.github.running, st.github.code], [true, null]);
  assert.deepStrictEqual([await s.begin(), s.did()], [login, ['auth login']], 'pressed again while it runs: the same sign-in');
  login.err(CODE_TEXT);
  st = await s.stateOf();
  assert.deepStrictEqual(st.github.code, { userCode: 'AB12-CD34', verificationUri: 'https://github.com/login/device' });
  assert.strictEqual(await s.waiting(), 'Copy the code, then enter it on GitHub in your browser.');
  await s.page.receive({ type: 'githubCopyCode' });
  assert.deepStrictEqual(s.ui.clipboard, ['AB12-CD34']);
  assert.deepStrictEqual(s.ui.opened, ['https://github.com/login/device']);
  gh.signsIn('octocat');
  await settle();
  st = await s.stateOf();
  assert.deepStrictEqual([await s.waiting(), st.github.logins, st.github.code, st.github.running, st.github.note], ['', ['octocat'], null, false, '']);
  assert.deepStrictEqual([s.did(), gh.git], [['auth login', 'config get', 'auth setup-git'], 1], 'then git is set up to use it');
  assert.deepStrictEqual(refreshed, [1], 'the PRs look for the new login');
  assert.deepStrictEqual(s.ui.infos || [], [], 'the page says it all: no notifications');
  await s.extension.deactivate();
});

test('github: a failed sign-in leaves its reason on the step; Cancel stops gh and leaves none', async () => {
  const s = await githubPage();
  const first = await s.begin();
  first.err('error: failed to authenticate via web browser: access_denied\n');
  first.exit(1);
  await settle();
  let { github } = await s.stateOf();
  assert.deepStrictEqual([github.note, github.running], ["GitHub's sign-in didn't finish: error: failed to authenticate via web browser: access_denied", false]);
  const again = await s.begin();
  assert.strictEqual((await s.stateOf()).github.note, '', 'tried again: the old reason goes');
  again.err(CODE_TEXT);
  await s.page.receive({ type: 'githubCancel' });
  assert.strictEqual(again.killed, true);
  await settle();
  ({ github } = await s.stateOf());
  assert.deepStrictEqual([github.note, github.code, github.running, await s.waiting()], ['', null, false, '']);
  await s.page.receive({ type: 'githubCopyCode' });
  assert.deepStrictEqual(s.ui.clipboard, [], 'no code: nothing copied');
  await s.extension.deactivate();
});

// To 1.1.13 a sign-in that stayed on "Starting…" could only be waited out, 16 minutes (2026-11-28, gh 2.106.0 on a Mac)
test('github: Cancel while gh is still starting stops it, and the step is as before', async () => {
  const s = await githubPage();
  assert.strictEqual((await s.stateOf()).github.phase, '', 'no sign-in: no phase');
  const login = await s.begin();
  assert.strictEqual((await s.stateOf()).github.phase, 'starting');
  await s.page.receive({ type: 'githubCancel' });
  assert.strictEqual(login.killed, true);
  await settle();
  const { github } = await s.stateOf();
  assert.deepStrictEqual([github.running, github.phase, github.note, await s.waiting()], [false, '', '', '']);
  await s.extension.deactivate();
});

// gh words the code's line in a way not known here (as 2.101's was to 1.1.13): gh waits on a code the page can't show
test('github: gh shows GitHub\'s page but no code the page can read: the step says what to do; Open GitHub opens GitHub\'s page and leaves the clipboard to gh', async () => {
  const s = await githubPage(), { gh } = s;
  await s.page.receive({ type: 'githubOpenPage' });
  const login = await s.begin();
  await s.page.receive({ type: 'githubOpenPage' });
  assert.deepStrictEqual(s.ui.opened, [], 'no sign-in, or one still starting: nothing to open');
  login.err(UNREAD_TEXT);
  login.err('still waiting\n');
  let { github } = await s.stateOf();
  assert.deepStrictEqual([github.running, github.phase, github.code], [true, 'nocode', null]);
  assert.strictEqual(await s.waiting(),
    "This page couldn't read the code gh printed. gh may have copied it for you: open GitHub and paste it there. If that doesn't work, cancel and run gh auth login in a terminal.");
  await s.page.receive({ type: 'githubOpenPage' });
  assert.deepStrictEqual(s.ui.opened, ['https://github.com/login/device'], "GitHub's own page");
  await s.page.receive({ type: 'githubCopyCode' });
  assert.deepStrictEqual(s.ui.clipboard, [], 'the clipboard is left alone: gh may have put the code there');
  assert.strictEqual(s.ui.out.filter((l) => l.includes('no code that could be read')).length, 1, 'in the log, once');
  // the person pastes the code gh copied: gh ends and git is set up, as ever
  gh.holds = ['auth setup-git'];
  gh.signsIn('octocat');
  await settle();
  await s.page.receive({ type: 'githubOpenPage' });
  assert.deepStrictEqual([(await s.stateOf()).github.phase, s.ui.opened.length], ['finishing', 1], 'git being set up: nothing to open any more');
  gh.answers();
  await settle();
  ({ github } = await s.stateOf());
  assert.deepStrictEqual([github.running, github.phase, github.note, gh.git], [false, '', '', 1]);
  assert.ok(!s.ui.out.join('\n').includes('AB12-CD34') && !JSON.stringify(s.page.posted).includes('AB12-CD34'), 'the code is in neither the log nor the page');
  await s.extension.deactivate();
});

test('github: a sign-in that fails after a code the page couldn\'t read leaves a reason with none of gh\'s lines', async () => {
  const s = await githubPage();
  const login = await s.begin();
  login.err(UNREAD_TEXT);
  login.exit(1);
  await settle();
  const { github } = await s.stateOf();
  assert.deepStrictEqual([github.running, github.note], [false, "GitHub's sign-in didn't finish (gh exited with 1)."]);
  assert.ok(!s.ui.out.join('\n').includes('AB12-CD34'), 'nor is the code in the log');
  await s.extension.deactivate();
});

test('github: signed in but git not set up: the step says how to set it up', async () => {
  const s = await githubPage(), { gh } = s;
  gh.fails['auth setup-git'] = [1, 'no git\n'];
  await s.begin();
  gh.signsIn('octocat');
  await settle();
  assert.strictEqual((await s.stateOf()).github.note, "Signed in to GitHub, but git isn't set up to use it: run gh auth setup-git in a terminal.");
  await s.extension.deactivate();
});

test('github: the window closing stops a sign-in that is waiting', async () => {
  const s = await githubPage();
  const login = await s.begin();
  await s.extension.deactivate();
  assert.strictEqual(login.killed, true);
});

// gh by itself would use the one signed in last. The step has nothing to change that with, so its words say where that is
test('github: Add Another Account leaves gh and git on the one they used, and says how to change that; of several, the step\'s state names the one gh uses', async () => {
  const s = await githubPage(['lee-acme']), { gh } = s;
  const quiet = { logins: ['lee-acme'], running: false, phase: '', code: null, note: '' };
  assert.deepStrictEqual((await s.stateOf()).github, quiet);
  await s.begin({ type: 'github', add: true });
  gh.signsIn('lee');
  await settle();
  const both = { ...quiet, logins: ['lee-acme', 'lee'] };
  assert.deepStrictEqual([(await s.stateOf()).github, gh.used, gh.git], [{ ...both, uses: 'lee-acme',
    note: 'Added lee. gh and git keep using lee-acme. To have them use lee, press Make Default beside it on the Connections page.' }, 'lee-acme', 0]);
  // done as it says: the words go
  await s.agenticWorks.changeGithubAccount('default', 'lee');
  assert.deepStrictEqual([(await s.stateOf()).github, gh.used], [{ ...both, uses: 'lee' }, 'lee']);
  await s.extension.deactivate();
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
  const { stepDetails } = require('../src/stepDetails');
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
  assert.strictEqual(st.steps.find((x) => x.id === 'github').details, stepDetails('github'), "and nobody's note");
  await s.extension.deactivate();
  // a company file without a gateway
  s = await pageSetup({ ...EXAMPLE, gateway: undefined });
  st = await s.stateOf();
  assert.deepStrictEqual([st.claude.companyGateway, st.claude.keyCommand], ['', false]);
  assert.ok(st.steps.find((x) => x.id === 'claude').details.includes('Claude subscription'));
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
