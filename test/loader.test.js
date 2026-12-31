'use strict';
// Agentic Works' loader: starts each enabled part with a context of its own, starts and stops parts as their
// agenticWorks.<id>.enabled setting changes, and isolates a part that throws, marking it with the context key
// agenticWorks.<id>.failed (its views and commands are gated on the setting and that key). Fake parts live in temp dirs.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const stub = require('./vscodeStub');
const { Webview } = require('./webviewPage');
const { fakeSpawn, ghWith, settle, CODE_TEXT, UNREAD_TEXT, statusText } = require('./fakeGh');
const { LOGIN_ARGS } = require('../src/githubSignIn');
const { STATUS_ARGS } = require('../src/ghAccounts');
const { sharedFiles, readChoices, writeChoices, writeLock } = require('../src/companyChoices');

const src = path.join(__dirname, '..', 'src');
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
// A run that stops before it says how it went fails: on a wait that never ends, with nothing left to keep it running,
// node stops, and with 0 unless this says otherwise. The end sets it again
process.exitCode = 1;

const temps = [];
process.on('exit', () => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

// A home folder of its own: the real Connect Your Tools, started with the example company, registers its servers in
// ~/.claude.json, and the engineer's own got a server at mcp.example.com that way (2026-12-01)
process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-loader-home-'));
temps.push(process.env.HOME);

// The four folders and ids of the real parts; a fake part's activate/deactivate call into `fake.parts[id]`.
const FOLDERS = { agents: ['agents', 'Agents (Claude Code and Codex)'], jira: ['jira', 'Jira & Confluence'], 'pull-requests': ['pullRequests', 'PRs'], teams: ['teams', 'Teams'] };
const fake = { parts: {}, calls: [] };
global.__agenticWorksFake = fake;

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-loader-'));
  temps.push(root);
  for (const [folder, [id, title]] of Object.entries(FOLDERS)) {
    const dir = path.join(root, 'parts', folder);
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'part.json'), JSON.stringify({ id, title, entry: 'src/extension.js', needs: [] }));
    fs.writeFileSync(
      path.join(dir, 'src', 'extension.js'),
      `const f = global.__agenticWorksFake;
module.exports = {
  activate: (context, deps) => { f.calls.push(['activate', ${JSON.stringify(id)}, deps]); const p = f.parts[${JSON.stringify(id)}]; return p && p.activate ? p.activate(context) : undefined; },
  deactivate: () => { f.calls.push(['deactivate', ${JSON.stringify(id)}]); const p = f.parts[${JSON.stringify(id)}]; return p && p.deactivate ? p.deactivate() : undefined; },
  confirmStop: () => { f.calls.push(['confirmStop', ${JSON.stringify(id)}]); const p = f.parts[${JSON.stringify(id)}]; return p && p.confirmStop ? p.confirmStop() : Promise.resolve(true); },
};\n`,
    );
  }
  // jay's webview types, as its package.json names them
  fs.writeFileSync(path.join(root, 'parts', 'jira', 'package.json'), JSON.stringify({
    activationEvents: ['onStartupFinished', 'onWebviewPanel:jay.ticket', 'onCommand:jay.open', 'onWebviewPanel:jay.page'],
  }));
  return root;
}

// A fresh vscode stub, a fresh copy of Agentic Works, and a base context rooted at a fresh fixture.
function setup(config = {}) {
  const ui = stub.install();
  ui.config = config;
  for (const f of ['extension.js', 'parts.js']) delete require.cache[path.join(src, f)];
  const extension = require(path.join(src, 'extension.js'));
  const root = fixture();
  const globalState = { get: () => undefined, update: async () => {} };
  const base = {
    subscriptions: [],
    extensionPath: root,
    extensionUri: ui.vscode.Uri.file(root),
    asAbsolutePath: (rel) => path.join(root, rel),
    globalState,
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
  process.env.AGENTIC_WORKS_COMPANY_FILE = path.join(root, 'no-company.json');   // none, unless a test writes one
  return { ui, extension, root, base };
}

// Agentic Works' start (what activate runs, without handing VS Code its object) returns before its parts have started;
// `ready` settles once every enabled part's start has.
async function activate(extension, base, options = { ghLogins: async () => [] }) {   // never the machine's own gh
  const agenticWorks = await extension.start(base, options);
  await agenticWorks.ready;
  return agenticWorks;
}
const activated = () => fake.calls.filter((c) => c[0] === 'activate').map((c) => c[1]);
// A globalState that keeps what it is given, as VS Code's does: with one for two starts, they are one install's; with
// one each, two installs' (another VS Code, profile or browser)
const memento = (init = {}) => { const m = new Map(Object.entries(init)); return { get: (k) => m.get(k), update: async (k, v) => { m.set(k, v); } }; };
// what an install records of the person's changes (src/companyChoices.js); there is no file until there is something to say
const recordOf = (agenticWorks) => { const { chosen, written } = readChoices(agenticWorks.install.choices); return { chosen, written }; };
const tick = () => new Promise((r) => setImmediate(r));
/** `p`, or 'timed out' if it has not settled within `ms`. */
const within = (p, ms = 1000) => Promise.race([p, new Promise((r) => setTimeout(() => r('timed out'), ms))]);
// Fires a change of agenticWorks.<id>.enabled and lets the start or stop it causes finish.
async function setEnabled(ui, id, on) {
  ui.config[`agenticWorks.${id}.enabled`] = on;
  ui.changeConfig([`agenticWorks.${id}.enabled`]);
  for (let i = 0; i < 5; i++) await tick();
}

test('enabled parts start, disabled do not', async () => {
  const { ui, extension, base } = setup({ 'agenticWorks.teams.enabled': false });
  const agenticWorks = await activate(extension, base);
  assert.deepStrictEqual(activated(), ['agents', 'jira', 'pullRequests']);
  assert.ok(fake.calls.every((c) => c[0] !== 'activate' || c[2] === undefined), 'no deps passed');
  assert.deepStrictEqual(ui.contexts, {
    'agenticWorks.teams.failed': false,
    'agenticWorks.jira.failed': false,
    'agenticWorks.pullRequests.failed': false,
    'agenticWorks.agents.failed': false,
    'agenticWorks.company': false,
    'agenticWorks.companyTools': false,
    'agenticWorks.companySignIn': false,
  });
  assert.strictEqual(agenticWorks.state('teams'), 'off');
  assert.strictEqual(agenticWorks.state('agents'), 'on');
  await extension.deactivate();
});

// The carry-over (src/carryOver.js, note 131) runs once, synchronously, before the parts' activate; one that throws is
// logged and the parts start anyway.
test("the carry-over runs before any part's activate", async () => {
  const { extension, base } = setup();
  const calls = [];
  await activate(extension, base, { ghLogins: async () => [], carryOver: (opts) => { calls.push({ ...opts, activated: activated().length }); } });
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].activated, 0, 'before any part');
  assert.strictEqual(calls[0].home, os.homedir());
  assert.strictEqual(typeof calls[0].log, 'function');
  assert.strictEqual(activated().length, 4);
  await extension.deactivate();
  const failing = setup();
  await activate(failing.extension, failing.base, { ghLogins: async () => [], carryOver: () => { throw new Error('disk full'); } });
  assert.strictEqual(activated().length, 4, 'the parts start anyway');
  assert.ok(failing.ui.out.some((l) => l.includes('The carry-over failed: disk full')));
  await failing.extension.deactivate();
});

// The clean-up (src/cleanUp.js, note 131) runs once the parts have started, not awaited; one that throws is logged.
test('the clean-up runs once the parts have started', async () => {
  const { extension, base } = setup();
  const calls = [];
  const r = await activate(extension, base, { ghLogins: async () => [], cleanUp: (opts) => { calls.push({ ...opts, activated: activated().length }); return { kept: [], deleted: [] }; } });
  assert.deepStrictEqual(await r.cleanedUp, { kept: [], deleted: [] });
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].activated, 4, 'after every part');
  assert.strictEqual(calls[0].home, os.homedir());
  assert.strictEqual(calls[0].env, process.env, "this process' environment, for CLAUDE_CONFIG_DIR");
  assert.strictEqual(typeof calls[0].log, 'function');
  await extension.deactivate();
  const failing = setup();
  const f = await activate(failing.extension, failing.base, { ghLogins: async () => [], cleanUp: () => { throw new Error('disk full'); } });
  await f.cleanedUp;
  assert.ok(failing.ui.out.includes('The clean-up failed: disk full'), failing.ui.out.join('\n'));
  await failing.extension.deactivate();
});

// Under AGENTIC_WORKS_TEST_HARNESS_STRICT_GH, set by the test stubs and `make test`, none runs but a test's own. Without
// it, the real one is the default: the extension is only made here, never started.
test('the clean-up guard reads AGENTIC_WORKS_TEST_HARNESS_STRICT_GH: without it, the real clean-up; under it, none', () => {
  const { extension, base } = setup();
  const output = { appendLine: () => {} };
  const real = require('../src/cleanUp').cleanUp;
  try {
    delete process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH;
    assert.strictEqual(new extension.AgenticWorks(base, [], output).cleanUp, real);
  } finally {
    process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH = '1';
  }
  const fenced = new extension.AgenticWorks(base, [], output, { ghLogins: async () => [] }).cleanUp;
  assert.notStrictEqual(fenced, real);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-loader-clean-'));
  temps.push(home);
  fs.mkdirSync(path.join(home, '.chirp'));
  assert.strictEqual(fenced({ home, env: { HOME: home, USERPROFILE: home }, log: () => {} }), null);
  assert.ok(fs.existsSync(path.join(home, '.chirp')), 'nothing is deleted');
});

// The carry-over likewise: under the guard, none runs but a test's own, so no test copies a home's old folders.
test('the carry-over guard reads AGENTIC_WORKS_TEST_HARNESS_STRICT_GH: without it, the real carry-over; under it, none', () => {
  const { extension, base } = setup();
  const output = { appendLine: () => {} };
  const real = require('../src/carryOver').carryOver;
  try {
    delete process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH;
    assert.strictEqual(new extension.AgenticWorks(base, [], output).carryOver, real);
  } finally {
    process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH = '1';
  }
  const fenced = new extension.AgenticWorks(base, [], output, { ghLogins: async () => [] }).carryOver;
  assert.notStrictEqual(fenced, real);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-loader-carry-'));
  temps.push(home);
  const { oldPlaces, newPlaces } = require('../src/places');
  fs.mkdirSync(oldPlaces(home).jay, { recursive: true });
  fs.writeFileSync(path.join(oldPlaces(home).jay, 'seen.json'), '{}');
  assert.strictEqual(fenced({ home, log: () => {} }), null);
  assert.ok(!fs.existsSync(newPlaces(home).jiraSeen), 'nothing is copied');
});

// What Agentic Works records at a start goes to the home folder: a test file that sets none of its own stops at the stub
// (getStarted's had none, and turned Teams and Jira off in the engineer's own record, 2026-12-20 to 23)
test('the stub asks for a home of its own: a temp folder, not the home it was started with', () => {
  const saved = process.env.HOME;
  try {
    for (const home of [path.join(path.sep, 'home', 'engineer'), os.tmpdir(), `${os.tmpdir()}-other`]) {
      process.env.HOME = home;
      assert.throws(() => stub.install(), /needs a home of its own/, home);
    }
  } finally {
    process.env.HOME = saved;
  }
});

// VS Code gives what activate returns to any extension that asks (vscode.extensions.getExtension(…).exports), and
// Agentic Works' object holds its context, with the secret storage where Teams keeps a sign-in code's tokens
// (docs/notes/101, 2026-12-06). So activate returns nothing, and Agentic Works still starts and stops its parts.
test('activate hands VS Code nothing for other extensions, and Agentic Works still runs', async () => {
  const { extension, base } = setup();
  assert.strictEqual(extension.activate(base, { ghLogins: async () => [] }), undefined, 'activate returns nothing');
  for (let i = 0; i < 50 && activated().length < 4; i++) await tick();
  assert.deepStrictEqual(activated(), ['agents', 'jira', 'pullRequests', 'teams']);
  await extension.deactivate();
  assert.strictEqual(fake.calls.filter((c) => c[0] === 'deactivate').length, 4, 'deactivate stops what activate started');
});

// The dock (docs/notes/811): the launcher's SNAP_INSTANCE_NAME, which names the windows' class, and the CHROME_DESKTOP
// VS Code made of it are gone before a part starts, so nothing a part starts (an agent, a helper, an Electron program)
// carries them.
test("the launcher's SNAP_INSTANCE_NAME and its CHROME_DESKTOP are gone before any part starts", async () => {
  const { extension, base } = setup();
  const seen = [];
  fake.parts.agents = { activate: () => { seen.push([process.env.SNAP_INSTANCE_NAME, process.env.CHROME_DESKTOP]); } };
  const keys = ['SNAP', 'SNAP_INSTANCE_NAME', 'CHROME_DESKTOP'];
  const before = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  delete process.env.SNAP;
  Object.assign(process.env, { SNAP_INSTANCE_NAME: 'acme-works', CHROME_DESKTOP: 'acme-works_code.desktop' });
  try {
    await activate(extension, base);
    assert.deepStrictEqual(seen, [[undefined, undefined]]);
    assert.deepStrictEqual([process.env.SNAP_INSTANCE_NAME, process.env.CHROME_DESKTOP], [undefined, undefined]);
  } finally {
    for (const k of keys) {
      if (before[k] === undefined) delete process.env[k];
      else process.env[k] = before[k];
    }
  }
  await extension.deactivate();
});

// Agentic Works' own settings are its parts' switches (the real ones': the person's changes are looked up for each, those
// the fixture has no part for too) and the settings it declares itself (OWN_SETTINGS in scripts/build-manifest.js): a read
// of any other agenticWorks.* key is a setting the manifest never declares (the manifest test checks the switches and own
// settings are declared).
test('every agenticWorks setting the host reads is a part switch or an own setting', async () => {
  const { ui, extension, base } = setup();
  await activate(extension, base);
  const parts = path.join(src, '..', 'parts');
  const ids = fs.readdirSync(parts).map((d) => JSON.parse(fs.readFileSync(path.join(parts, d, 'part.json'), 'utf8')).id);
  const switches = new Set([...ids.map((id) => `agenticWorks.${id}.enabled`), ...Object.keys(require('../scripts/build-manifest').OWN_SETTINGS)]);
  const reads = [...new Set(ui.reads)].filter((k) => k.startsWith('agenticWorks.'));
  assert.ok(reads.some((k) => switches.has(k)), `the switches are read (${reads})`);
  assert.deepStrictEqual(reads.filter((k) => !switches.has(k)), [], 'undeclared agenticWorks settings read');
  await extension.deactivate();
});

test('a setting the manifest does not declare decides nothing: agenticWorks.perch.enabled leaves Agents on', async () => {
  const { extension, base } = setup({ 'agenticWorks.perch.enabled': false });
  await activate(extension, base);
  assert.ok(activated().includes('agents'), 'Agents on, by its own switch');
  await extension.deactivate();
});

test('agenticWorks.openSettings is registered with every part off and opens Agentic Works\' settings', async () => {
  const { ui, extension, base } = setup({ 'agenticWorks.teams.enabled': false, 'agenticWorks.jira.enabled': false, 'agenticWorks.pullRequests.enabled': false, 'agenticWorks.agents.enabled': false });
  await activate(extension, base);
  assert.deepStrictEqual(activated(), []);
  const opened = [];
  ui.commands['workbench.action.openSettings'] = (...a) => opened.push(a);
  await ui.vscode.commands.executeCommand('agenticWorks.openSettings');
  assert.deepStrictEqual(opened, [['@ext:agenticworks.agentic-works']]);
  await extension.deactivate();
});

// The words Edit and Preview in a Markdown file's tab row (docs/notes/105-markdown.md). `have`: the commands this
// VS Code has; `ran`: those run, in order.
const ALL_OFF = { 'agenticWorks.teams.enabled': false, 'agenticWorks.jira.enabled': false, 'agenticWorks.pullRequests.enabled': false, 'agenticWorks.agents.enabled': false };
async function markdownWords(have) {
  const { ui, extension, base } = setup(ALL_OFF);
  await activate(extension, base);
  assert.deepStrictEqual(activated(), [], 'every part off');
  const ran = [];
  for (const id of have) ui.commands[id] = (...a) => { ran.push([id, ...a]); };
  return { ui, extension, ran, run: (id) => ui.vscode.commands.executeCommand(id) };
}

test('Edit and Preview run VS Code\'s own switch of the same tab, with every part off', async () => {
  const s = await markdownWords(['markdown.reopenAsSource', 'markdown.reopenAsPreview', 'workbench.action.reopenTextEditor', 'markdown.showPreview']);
  await s.run('agenticWorks.markdownEdit');
  await s.run('agenticWorks.markdownPreview');
  assert.deepStrictEqual(s.ran, [['markdown.reopenAsSource'], ['markdown.reopenAsPreview']]);
  await s.extension.deactivate();
});

// note 115
test('Full Screen and its two ways out, with every part off', async () => {
  const s = await markdownWords(['workbench.action.exitZenMode', 'workbench.action.toggleZenMode', 'workbench.action.toggleCenteredLayout', 'setContext', 'vscode.getEditorLayout']);
  s.ui.vscode.window.tabGroups = { all: [], onDidChangeTabs: () => ({ dispose() {} }) };
  const zen = () => s.ran.splice(0).map(([id]) => id).filter((id) => /ZenMode$/.test(id));
  for (const out of ['agenticWorks.exitFullScreen', 'agenticWorks.escFullScreen']) {
    await s.run('agenticWorks.enterFullScreen'); assert.deepStrictEqual(zen(), ['workbench.action.exitZenMode', 'workbench.action.toggleZenMode']);
    await s.run(out); assert.deepStrictEqual(zen(), ['workbench.action.exitZenMode'], out);
  }
  assert.deepStrictEqual(s.ui.out.filter((l) => /^Full screen: /.test(l)), []);
  delete s.ui.commands['workbench.action.toggleCenteredLayout'];   // a VS Code without it: full screen all the same
  await s.run('agenticWorks.enterFullScreen'); assert.strictEqual(zen().length, 2);
  assert.match(s.ui.out.filter((l) => /^Full screen: /.test(l)).join('\n'), /toggleCenteredLayout/, 'why, in the output channel');
  await s.extension.deactivate();
});

// VS Code got those two commands with 1.119; Agentic Works runs on 1.94 and later
test('on a VS Code without that switch, Edit and Preview run the older commands nearest to it', async () => {
  const s = await markdownWords(['workbench.action.reopenTextEditor', 'markdown.showPreview']);
  await s.run('agenticWorks.markdownEdit');
  await s.run('agenticWorks.markdownPreview');
  assert.deepStrictEqual(s.ran, [['workbench.action.reopenTextEditor'], ['markdown.showPreview']]);
  await s.extension.deactivate();
});

test('a switch that is there and fails is not answered with the older command', async () => {
  const s = await markdownWords(['workbench.action.reopenTextEditor', 'markdown.showPreview']);
  s.ui.commands['markdown.reopenAsSource'] = () => { throw new Error('the editor could not be reopened'); };
  // a command it runs in turn that is missing: another command's "not found" is no sign of an older VS Code
  s.ui.commands['markdown.reopenAsPreview'] = () => s.ui.vscode.commands.executeCommand('reopenActiveEditorWith');
  await assert.rejects(s.run('agenticWorks.markdownEdit'), /the editor could not be reopened/);
  await assert.rejects(s.run('agenticWorks.markdownPreview'), /command 'reopenActiveEditorWith' not found/);
  assert.deepStrictEqual(s.ran, [], 'neither older command ran');
  await s.extension.deactivate();
});

test('every failed key is cleared before any part starts', async () => {
  const { ui, extension, base } = setup({ 'agenticWorks.teams.enabled': false });
  ui.asyncSetContext = true;                          // applied later, in the order sent, as VS Code applies them
  let sentBefore = null;
  fake.parts.jira = { activate: () => { sentBefore = ui.sent.slice(); } };
  fake.parts.pullRequests = { activate: () => { throw new Error('boom'); } };
  await activate(extension, base);
  await ui.applied;
  assert.deepStrictEqual(sentBefore.filter(([k]) => k.endsWith('.failed')), [
    ['agenticWorks.agents.failed', false],
    ['agenticWorks.jira.failed', false],
    ['agenticWorks.pullRequests.failed', false],
    ['agenticWorks.teams.failed', false],
  ], 'every key false is sent before the first part starts (a key left from before an extension host restart)');
  assert.deepStrictEqual(ui.contexts, {
    'agenticWorks.teams.failed': false,
    'agenticWorks.jira.failed': false,
    'agenticWorks.pullRequests.failed': true,
    'agenticWorks.agents.failed': false,
    'agenticWorks.company': false,
    'agenticWorks.companyTools': false,
    'agenticWorks.companySignIn': false,
  }, 'and none of those lands after its part was marked failed');
  await extension.deactivate();
});

test('a context key that cannot be set is logged', async () => {
  const { ui, extension, base } = setup();
  ui.failSetContext = 1;
  const agenticWorks = await activate(extension, base);
  assert.ok(ui.out.some((l) => l.includes('setContext failed')));
  for (const id of ['agents', 'jira', 'pullRequests', 'teams']) assert.strictEqual(agenticWorks.state(id), 'on', id);
  await extension.deactivate();
});

test('switching a part off or on sets no context key: the setting gates its views', async () => {
  const { ui, extension, base } = setup();
  const agenticWorks = await activate(extension, base);
  ui.sent.length = 0;
  await setEnabled(ui, 'agents', false);
  assert.strictEqual(agenticWorks.state('agents'), 'off');
  assert.ok(fake.calls.some((c) => c[0] === 'deactivate' && c[1] === 'agents'));
  await setEnabled(ui, 'agents', true);
  assert.strictEqual(agenticWorks.state('agents'), 'on');
  assert.deepStrictEqual(ui.sent, []);
  await extension.deactivate();
});

test('the window closing releases every part without waiting on a context key', async () => {
  const { ui, extension, base } = setup();
  fake.parts.pullRequests = { activate: () => { throw new Error('boom'); } };   // failed: its key is true
  await activate(extension, base);
  ui.sent.length = 0;
  fake.calls.length = 0;
  const run = ui.vscode.commands.executeCommand;
  ui.vscode.commands.executeCommand = (id, ...a) => (id === 'setContext' ? new Promise(() => {}) : run(id, ...a));   // never answered
  assert.notStrictEqual(await within(extension.deactivate()), 'timed out', 'deactivate returned');
  assert.deepStrictEqual(fake.calls.filter((c) => c[0] === 'deactivate').map((c) => c[1]).sort(), ['agents', 'jira', 'teams']);
  assert.deepStrictEqual(ui.sent, [], 'no context key set while closing');
});

test('a part that throws after registering its own serializer still fails cleanly', async () => {
  const { ui, extension, base } = setup();
  fake.parts.jira = {
    activate: () => {
      ui.vscode.window.registerWebviewPanelSerializer('jay.ticket', { deserializeWebviewPanel: async () => {} });   // not in its subscriptions
      throw new Error('boom');
    },
  };
  const agenticWorks = await activate(extension, base);
  assert.strictEqual(agenticWorks.state('jira'), 'failed');
  assert.strictEqual(ui.contexts['agenticWorks.jira.failed'], true);
  assert.deepStrictEqual(ui.errors, [{ message: 'Agentic Works: Jira & Confluence could not start.', items: ['Show Log'] }]);
  assert.strictEqual(ui.restorePanel('jay.ticket').disposed, true, 'its leftover serializer is removed, so its tabs close too');
  assert.strictEqual(ui.restorePanel('jay.page').disposed, true, 'its other type is still closed while it is off');
  assert.ok(!ui.out.some((l) => l.includes('cannot be closed')), JSON.stringify(ui.out));
  await extension.deactivate();
});

test('a part that left a serializer outside its subscriptions can be retried', async () => {
  const { ui, extension, base } = setup();
  const original = ui.vscode.window.registerWebviewPanelSerializer;
  let fail = true;
  fake.parts.jira = {
    activate: () => {
      ui.vscode.window.registerWebviewPanelSerializer('jay.ticket', { deserializeWebviewPanel: async (p) => { p.restoredBy = 'jay'; } });   // not in its subscriptions
      if (fail) throw new Error('boom');
    },
  };
  const agenticWorks = await activate(extension, base);
  assert.strictEqual(agenticWorks.state('jira'), 'failed');
  fail = false;
  await setEnabled(ui, 'jira', false);
  await setEnabled(ui, 'jira', true);
  assert.strictEqual(agenticWorks.state('jira'), 'on', ui.out.join('\n'));
  assert.strictEqual(ui.contexts['agenticWorks.jira.failed'], false);
  assert.strictEqual(ui.restorePanel('jay.ticket').restoredBy, 'jay');
  // a normal stop removes it too, and the part starts again
  await setEnabled(ui, 'jira', false);
  assert.strictEqual(ui.restorePanel('jay.ticket').disposed, true, 'closed while off');
  await setEnabled(ui, 'jira', true);
  assert.strictEqual(agenticWorks.state('jira'), 'on', ui.out.join('\n'));
  await extension.deactivate();
  assert.deepStrictEqual(Object.keys(ui.serializers), [], 'none left once Agentic Works stops');
  assert.strictEqual(ui.vscode.window.registerWebviewPanelSerializer, original, "VS Code's own function is put back");
});

// note 116: src/strayPage.js, on every page a part gets back, whether VS Code knows its type as the part's or not
test('a restored page that VS Code draws over the expanded group has the groups set right', async () => {
  const { ui, extension, base } = setup();
  const seen = [];
  fake.parts.jira = { activate: () => {
    for (const type of ['jay.ticket', 'jay.unlisted']) {
      ui.vscode.window.registerWebviewPanelSerializer(type, { note: 'its own', async deserializeWebviewPanel(p, state) {
        seen.push([this.note, state]); p.webview.html = '<body><script nonce="n">mine()</script></body>'; } });
    }
  } };
  await activate(extension, base);
  for (const type of ['jay.ticket', 'jay.unlisted']) {
    const webview = new Webview();
    await ui.serializers[type].deserializeWebviewPanel({ webview }, { kept: type });
    assert.strictEqual(webview.heard.length, 1, type);
    assert.match(webview.set[0], /innerWidth[\s\S]*mine\(\)/);
  }
  assert.deepStrictEqual(seen, [['its own', { kept: 'jay.ticket' }], ['its own', { kept: 'jay.unlisted' }]]);
  await extension.deactivate();
});

test("a restored page that can't be watched goes to its part all the same, and VS Code hears of a part that fails", async () => {
  const { ui, extension, base } = setup();
  fake.parts.jira = { activate: () => {
    ui.vscode.window.registerWebviewPanelSerializer('jay.ticket', { async deserializeWebviewPanel() { throw new Error('no such ticket'); } });
  } };
  await activate(extension, base);
  await assert.rejects(Promise.resolve(ui.serializers['jay.ticket'].deserializeWebviewPanel({}, {})), /no such ticket/, 'VS Code shows it in the tab');
  assert.match(ui.out.filter((l) => l.startsWith('A restored page')).join('\n'), /^A restored page over another group's: TypeError/, 'in the output channel');
  assert.match(ui.out.filter((l) => l.startsWith('The keyboard')).join('\n'), /^The keyboard in a page: TypeError/);
  await extension.deactivate();
});

// note 150: src/keyboard.js, on each tab and side bar of a part's, new or brought back, and in what a part reads
test('a page with the keyboard tells every part that the window is in front, whatever VS Code says', async () => {
  const { ui, extension, base } = setup();
  const w = ui.vscode.window, brought = w.createWebviewPanel('jay.ticket', 'DEMO-1', 1, {}), views = {}, read = [];
  Object.defineProperty(w, 'state', { configurable: true, enumerable: true, get: () => ({ focused: false, active: false }) });
  Object.assign(w, { onDidChangeWindowState: () => ({ dispose() {} }), registerWebviewViewProvider: (id, provider) => { views[id] = provider; return { dispose() {} }; } });
  const own = Object.getOwnPropertyDescriptors(w);
  fake.parts.jira = { activate: () => {
    w.registerWebviewPanelSerializer('jay.ticket', { async deserializeWebviewPanel() {} });
    w.registerWebviewViewProvider('jay.sidebar', { resolveWebviewView() {} });
    w.createWebviewPanel('jay.ticket', 'DEMO-2', 1, {});
  } };
  await activate(extension, base);
  const view = w.createWebviewPanel('stands in for a view', '', 1, {});
  views['jay.sidebar'].resolveWebviewView(view);
  await ui.serializers['jay.ticket'].deserializeWebviewPanel(brought, {});
  for (const panel of [brought, ui.panels.find((p) => p.title === 'DEMO-2'), view]) {
    for (const value of [true, false]) { await panel.receive({ type: 'agenticWorks.keyboard', value }); read.push(w.state.focused); }
  }
  assert.deepStrictEqual(read, [true, false, true, false, true, false]);
  assert.deepStrictEqual(ui.out.filter((l) => l.startsWith('The keyboard')), []);
  await extension.deactivate();
  assert.deepStrictEqual(Object.getOwnPropertyDescriptors(w), own, "all of VS Code's own is put back");
});

test('a tab that a part opens is given the keyboard; one that VS Code brings back isn\'t, as he may be typing elsewhere', async () => {
  const { ui, extension, base } = setup();
  const w = ui.vscode.window, brought = w.createWebviewPanel('jay.ticket', 'DEMO-1', 1, {}), asked = [];
  ui.vscode.version = '1.148.0';
  ui.commands['workbench.action.focusActiveEditorGroup'] = () => { asked.push('asked'); };
  fake.parts.jira = { activate: () => {
    w.registerWebviewPanelSerializer('jay.ticket', { async deserializeWebviewPanel() {} });
    w.createWebviewPanel('jay.ticket', 'DEMO-2', 1, {});
  } };
  await activate(extension, base);
  await ui.serializers['jay.ticket'].deserializeWebviewPanel(brought, {});
  for (const panel of [ui.panels.find((p) => p.title === 'DEMO-2'), brought]) {
    await panel.receive({ type: 'agenticWorks.keyboard', value: false });
    await new Promise((r) => setTimeout(r, 150));   // VS Code has 75 ms to give it by itself
    asked.push(panel.title);
  }
  assert.deepStrictEqual(asked, ['asked', 'DEMO-2', 'DEMO-1']);
  await extension.deactivate();
});

test('readParts lists parts in folder order', async () => {
  const { root } = setup();
  const { readParts } = require(path.join(src, 'parts.js'));
  const parts = readParts(root);
  assert.deepStrictEqual(parts.map((p) => p.id), ['agents', 'jira', 'pullRequests', 'teams']);
  assert.deepStrictEqual(parts[1], {
    id: 'jira', title: 'Jira & Confluence', dir: path.join(root, 'parts', 'jira'), entry: 'src/extension.js', needs: [],
    webviews: ['jay.ticket', 'jay.page'],
  });
  assert.deepStrictEqual(parts[0].webviews, [], 'a part without a package.json has none');
});

test('part context points at the part folder', async () => {
  const { extension, root, base } = setup();
  // a remote window's extension URI: the part's keeps its scheme and authority
  base.extensionUri = { scheme: 'vscode-remote', authority: 'ssh-remote+box', path: root, fsPath: root };
  let got = null;
  fake.parts.jira = { activate: (c) => { got = c; } };
  await activate(extension, base);
  const dir = path.join(root, 'parts', 'jira');
  assert.strictEqual(got.extensionUri.scheme, 'vscode-remote');
  assert.strictEqual(got.extensionUri.authority, 'ssh-remote+box');
  assert.strictEqual(got.extensionUri.path, `${root}/parts/jira`);
  assert.strictEqual(got.extensionUri.fsPath, dir);
  assert.strictEqual(got.extensionPath, dir);
  assert.strictEqual(got.asAbsolutePath('media/x.svg'), path.join(dir, 'media/x.svg'));
  for (const k of ['globalState', 'workspaceState', 'secrets', 'storageUri', 'globalStorageUri', 'logUri', 'extensionMode', 'extension']) {
    assert.strictEqual(got[k], base[k], k);
  }
  assert.deepStrictEqual(got.subscriptions, []);
  assert.notStrictEqual(got.subscriptions, base.subscriptions);
  await extension.deactivate();
});

test('part context reads getters of a frozen base lazily', async () => {
  const { base } = setup();
  const { partContext } = require(path.join(src, 'parts.js'));
  let reads = 0;
  const frozen = Object.freeze({
    ...base,
    get environmentVariableCollection() { reads++; return 'evc'; },
  });
  const { Services } = require(path.join(src, 'services.js'));
  const ctx = partContext(frozen, { id: 'x', title: 'X', dir: '/tmp/x', entry: 'src/extension.js', needs: [] }, new Services({ log: () => {} }));
  assert.strictEqual(reads, 0, 'no getter read while building the context');
  assert.strictEqual(ctx.environmentVariableCollection, 'evc');
  assert.strictEqual(ctx.extensionPath, '/tmp/x');
  assert.deepStrictEqual(ctx.subscriptions, []);
});

// Parts start in folder order: Agents before Teams. Services (docs/notes/320-email.design.md) let a use see an offer made later.
test('a part offers a service through its context and another uses it, whichever starts first', async () => {
  const { extension, base } = setup();
  let use = null;
  fake.parts.agents = { activate: (c) => { use = c.services.use('x'); } };
  fake.parts.teams = { activate: (c) => { c.services.offer('x', { n: 1 }); } };
  await activate(extension, base);
  assert.deepStrictEqual(use.value, { n: 1 });
  await extension.deactivate();
});

test('switching the offering part off withdraws its service; on again, it is offered again', async () => {
  const { ui, extension, base } = setup();
  let use = null;
  const seen = [];
  fake.parts.agents = { activate: (c) => { use = c.services.use('x'); use.onDidChange((v) => seen.push(v)); } };
  fake.parts.teams = { activate: (c) => { c.services.offer('x', { n: 1 }); } };
  await activate(extension, base);
  await setEnabled(ui, 'teams', false);
  assert.strictEqual(use.value, undefined);
  await setEnabled(ui, 'teams', true);
  assert.deepStrictEqual(use.value, { n: 1 });
  assert.deepStrictEqual(seen, [{ n: 1 }, undefined, { n: 1 }]);
  await extension.deactivate();
});

test('a part withdraws its services before its subscriptions are disposed and its deactivate runs', async () => {
  const { ui, extension, base } = setup();
  const order = [];
  fake.parts.agents = { activate: (c) => { c.services.use('x').onDidChange((v) => order.push(v ? 'offered' : 'withdrawn')); } };
  fake.parts.teams = {
    activate: (c) => { c.services.offer('x', {}); c.subscriptions.push({ dispose: () => order.push('subscription') }); },
    deactivate: () => { order.push('deactivate'); },
  };
  await activate(extension, base);
  order.length = 0;
  await setEnabled(ui, 'teams', false);
  assert.deepStrictEqual(order, ['withdrawn', 'subscription', 'deactivate']);
  await extension.deactivate();
});

test('a part that fails to start withdraws what it offered before failing', async () => {
  const { extension, base } = setup();
  let use = null;
  fake.parts.agents = { activate: (c) => { use = c.services.use('x'); } };
  fake.parts.teams = { activate: (c) => { c.services.offer('x', { n: 1 }); throw new Error('boom'); } };
  const agenticWorks = await activate(extension, base);
  assert.strictEqual(agenticWorks.state('teams'), 'failed');
  assert.strictEqual(use.value, undefined);
  await extension.deactivate();
});

test('the services are on nothing Agentic Works gives other extensions', async () => {
  const { extension, base } = setup();
  let partCtx = null;
  fake.parts.teams = { activate: (c) => { partCtx = c; c.services.offer('x', { n: 1 }); } };
  assert.strictEqual(extension.activate(base, { ghLogins: async () => [] }), undefined, 'activate returns nothing');
  for (let i = 0; i < 50 && !activated().includes('teams'); i++) await tick();
  assert.ok(!('services' in base), "not on VS Code's context");
  assert.ok(Object.prototype.hasOwnProperty.call(partCtx, 'services'), "on the part's own");
  await extension.deactivate();
});

test('a throwing part leaves the others running', async () => {
  const { ui, extension, base } = setup();
  let fail = true;
  fake.parts.jira = { activate: async () => { if (fail) throw new Error('boom'); } };
  const agenticWorks = await activate(extension, base);
  assert.deepStrictEqual(activated(), ['agents', 'jira', 'pullRequests', 'teams']);
  assert.strictEqual(agenticWorks.state('jira'), 'failed');
  for (const id of ['agents', 'pullRequests', 'teams']) assert.strictEqual(agenticWorks.state(id), 'on', id);
  assert.strictEqual(ui.contexts['agenticWorks.jira.failed'], true);
  assert.deepStrictEqual(ui.errors, [{ message: 'Agentic Works: Jira & Confluence could not start.', items: ['Show Log'] }]);
  assert.ok(ui.out.some((l) => l.includes('boom')), 'error in the Agentic Works output channel');

  fail = false;
  await setEnabled(ui, 'jira', false);
  assert.strictEqual(agenticWorks.state('jira'), 'off');
  assert.strictEqual(ui.contexts['agenticWorks.jira.failed'], true, 'off but failed: still marked until it starts');
  await setEnabled(ui, 'jira', true);
  assert.deepStrictEqual(activated(), ['agents', 'jira', 'pullRequests', 'teams', 'jira']);
  assert.strictEqual(agenticWorks.state('jira'), 'on');
  assert.strictEqual(ui.contexts['agenticWorks.jira.failed'], false);
  assert.strictEqual(ui.errors.length, 1);
  await extension.deactivate();
});

test('"Show Log" shows the Agentic Works output channel', async () => {
  const { ui, extension, base } = setup();
  ui.errorChoice = 'Show Log';
  fake.parts.pullRequests = { activate: () => { throw new Error('nope'); } };
  await activate(extension, base);
  await tick();
  assert.strictEqual(ui.shown, 1);
  await extension.deactivate();
});

test('off then on registers cleanly and leaves no timer', async () => {
  const { ui, extension, base } = setup();
  const live = new Set();
  const realSet = global.setInterval, realClear = global.clearInterval;
  global.setInterval = (fn, ms) => { const t = realSet(fn, ms); t.unref(); live.add(t); return t; };
  global.clearInterval = (t) => { live.delete(t); realClear(t); };
  try {
    fake.parts.teams = {
      activate: (c) => {
        c.subscriptions.push(ui.vscode.commands.registerCommand('chirp.refresh', () => {}));
        const t = setInterval(() => {}, 60000);
        c.subscriptions.push({ dispose: () => clearInterval(t) });
      },
    };
    const agenticWorks = await activate(extension, base);
    assert.ok(ui.commands['chirp.refresh']);
    assert.strictEqual(live.size, 1);

    await setEnabled(ui, 'teams', false);
    assert.strictEqual(agenticWorks.state('teams'), 'off');
    assert.strictEqual(live.size, 0, 'timer cleared');
    assert.strictEqual(ui.commands['chirp.refresh'], undefined, 'command unregistered');
    assert.strictEqual(ui.contexts['agenticWorks.teams.failed'], false);
    assert.ok(fake.calls.some((c) => c[0] === 'deactivate' && c[1] === 'teams'));

    await setEnabled(ui, 'teams', true);
    assert.strictEqual(agenticWorks.state('teams'), 'on');
    assert.deepStrictEqual(ui.errors, [], 'no duplicate-command error');
    assert.ok(ui.commands['chirp.refresh']);
    await extension.deactivate();
    assert.strictEqual(live.size, 0, 'deactivate stops the part too');
  } finally {
    global.setInterval = realSet;
    global.clearInterval = realClear;
  }
});

test('stop survives a throwing dispose', async () => {
  const { ui, extension, base } = setup();
  const disposed = [];
  fake.parts.pullRequests = {
    activate: (c) => {
      c.subscriptions.push({ dispose: () => disposed.push('a') });
      c.subscriptions.push({ dispose: () => { throw new Error('bad dispose'); } });
      c.subscriptions.push({ dispose: () => disposed.push('c') });
    },
    deactivate: () => { throw new Error('bad deactivate'); },
  };
  const agenticWorks = await activate(extension, base);
  await agenticWorks.stop('pullRequests');
  assert.strictEqual(agenticWorks.state('pullRequests'), 'off');
  assert.deepStrictEqual(disposed.sort(), ['a', 'c']);
  assert.strictEqual(ui.contexts['agenticWorks.pullRequests.failed'], false);
  assert.ok(ui.out.some((l) => l.includes('bad dispose')));
  assert.ok(ui.out.some((l) => l.includes('bad deactivate')));
  await agenticWorks.start('pullRequests');
  assert.strictEqual(agenticWorks.state('pullRequests'), 'on');
  await extension.deactivate();
});

test('switching Agents off mid-turn asks first', async () => {
  const { ui, extension, base } = setup();
  let answer = false;
  fake.parts.agents = { confirmStop: async () => answer };
  const agenticWorks = await activate(extension, base);
  const asked = () => fake.calls.filter((c) => c[0] === 'confirmStop').map((c) => c[1]);

  ui.inspect['agenticWorks.agents.enabled'] = { defaultValue: true, globalValue: true, workspaceValue: false };   // switched off for this workspace
  await setEnabled(ui, 'agents', false);
  assert.deepStrictEqual(asked(), ['agents']);
  assert.strictEqual(agenticWorks.state('agents'), 'on', 'cancelled: still on');
  assert.deepStrictEqual(ui.updates, [['agenticWorks.agents.enabled', undefined, 2]], 'the switch is put back, in the workspace: its value there removed, as the user setting is on');
  assert.strictEqual(ui.contexts['agenticWorks.agents.failed'], false);
  assert.ok(!fake.calls.some((c) => c[0] === 'deactivate'), 'not stopped');
  assert.deepStrictEqual(activated(), ['agents', 'jira', 'pullRequests', 'teams'], 'and not started a second time');

  answer = true;
  await setEnabled(ui, 'agents', false);
  assert.strictEqual(agenticWorks.state('agents'), 'off');
  assert.strictEqual(ui.contexts['agenticWorks.agents.failed'], false);
  assert.strictEqual(ui.updates.length, 1, 'nothing written back');

  await setEnabled(ui, 'agents', true);
  await extension.deactivate();                       // the window closing: nothing is asked
  assert.deepStrictEqual(asked(), ['agents', 'agents']);
  assert.strictEqual(agenticWorks.state('agents'), 'off');
});

test('the switch is put back as it was at that scope', async () => {
  const { ui, extension, base } = setup();
  fake.parts.agents = { confirmStop: async () => false };
  await activate(extension, base);
  const cases = [
    [{ defaultValue: true, globalValue: false }, ['agenticWorks.agents.enabled', undefined, 1], 'user setting off: removed, the default is on'],
    [{ defaultValue: true, globalValue: false, workspaceValue: false }, ['agenticWorks.agents.enabled', true, 2], 'off for the user too: true in the workspace'],
    [{ defaultValue: false }, ['agenticWorks.agents.enabled', true, 1], 'a default that is off: true for the user'],
  ];
  for (const [inspect, want, why] of cases) {
    ui.updates.length = 0;
    ui.inspect['agenticWorks.agents.enabled'] = inspect;
    await setEnabled(ui, 'agents', false);
    assert.deepStrictEqual(ui.updates, [want], why);
  }
  await extension.deactivate();
});

test("a confirmStop that throws does not keep the part on", async () => {
  const { ui, extension, base } = setup();
  fake.parts.agents = { confirmStop: async () => { throw new Error('no dialog'); } };
  const agenticWorks = await activate(extension, base);
  await setEnabled(ui, 'agents', false);
  assert.strictEqual(agenticWorks.state('agents'), 'off');
  assert.ok(ui.out.some((l) => l.includes('no dialog')));
  await extension.deactivate();
});

test("off part's restored panel is closed", async () => {
  const { ui, extension, base } = setup({ 'agenticWorks.jira.enabled': false });
  fake.parts.jira = {
    activate: (c) => {
      for (const t of ['jay.ticket', 'jay.page']) {
        c.subscriptions.push(ui.vscode.window.registerWebviewPanelSerializer(t, { deserializeWebviewPanel: async (p) => { p.restoredBy = 'jay'; } }));
      }
    },
  };
  const agenticWorks = await activate(extension, base);
  for (const t of ['jay.ticket', 'jay.page']) assert.strictEqual(ui.restorePanel(t).disposed, true, `${t} closed while jira is off`);
  assert.deepStrictEqual(Object.keys(ui.serializers).sort(), ['jay.page', 'jay.ticket'], 'only the off part has serializers');

  await setEnabled(ui, 'jira', true);
  assert.strictEqual(agenticWorks.state('jira'), 'on');
  assert.deepStrictEqual(ui.errors, [], 'no duplicate-serializer error');
  const p = ui.restorePanel('jay.ticket');
  assert.deepStrictEqual([p.disposed, p.restoredBy], [false, 'jay'], 'the part restores its own tabs once on');

  await setEnabled(ui, 'jira', false);
  assert.strictEqual(ui.restorePanel('jay.page').disposed, true, 'closed again once off');
  await setEnabled(ui, 'jira', true);
  assert.strictEqual(agenticWorks.state('jira'), 'on');
  await extension.deactivate();
  assert.deepStrictEqual(Object.keys(ui.serializers), [], 'none left once Agentic Works stops');
});

test("a part that fails to start closes its restored panels", async () => {
  const { ui, extension, base } = setup();
  fake.parts.jira = {
    activate: (c) => {
      c.subscriptions.push(ui.vscode.window.registerWebviewPanelSerializer('jay.ticket', { deserializeWebviewPanel: async () => {} }));
      throw new Error('boom');
    },
  };
  const agenticWorks = await activate(extension, base);
  assert.strictEqual(agenticWorks.state('jira'), 'failed');
  assert.strictEqual(ui.restorePanel('jay.ticket').disposed, true);
  assert.strictEqual(ui.restorePanel('jay.page').disposed, true);
  await extension.deactivate();
});

test('a setting change after Agentic Works has stopped starts nothing', async () => {
  const { ui, extension, base } = setup({ 'agenticWorks.pullRequests.enabled': false });
  const agenticWorks = await activate(extension, base);
  await extension.deactivate();
  const n = activated().length;
  await setEnabled(ui, 'pullRequests', true);
  assert.strictEqual(activated().length, n);
  assert.strictEqual(agenticWorks.state('pullRequests'), 'off');
});

test('a part whose activate never ends blocks neither Agentic Works nor the others', async () => {
  const { extension, base } = setup();
  fake.parts.teams = { activate: () => new Promise(() => {}) };
  const agenticWorks = await within(extension.start(base, { ghLogins: async () => [] }));
  assert.notStrictEqual(agenticWorks, 'timed out', "Agentic Works' activate returned");
  for (let i = 0; i < 10; i++) await tick();
  assert.deepStrictEqual(activated(), ['agents', 'jira', 'pullRequests', 'teams']);
  for (const id of ['agents', 'jira', 'pullRequests']) assert.strictEqual(agenticWorks.state(id), 'on', id);
});

test('a failed start or stop does not block later ones', async () => {
  const { ui, extension, base } = setup();
  const unhandled = [];
  const onUnhandled = (e) => unhandled.push(e);
  process.on('unhandledRejection', onUnhandled);
  try {
    let answer = false;
    fake.parts.pullRequests = { confirmStop: async () => answer };
    const agenticWorks = await activate(extension, base);
    ui.failUpdate = 'settings are read-only';
    await setEnabled(ui, 'pullRequests', false);               // its stop rejects: the switch cannot be put back
    assert.ok(ui.out.some((l) => l.includes('settings are read-only')), 'the failure is in the Agentic Works output channel');
    ui.failUpdate = null; answer = true;
    await setEnabled(ui, 'pullRequests', true);
    await setEnabled(ui, 'pullRequests', false);               // and the next stop still runs
    assert.strictEqual(agenticWorks.state('pullRequests'), 'off');
    assert.strictEqual(ui.contexts['agenticWorks.pullRequests.failed'], false);
    await setEnabled(ui, 'pullRequests', true);
    assert.strictEqual(agenticWorks.state('pullRequests'), 'on');
    await tick();
    assert.deepStrictEqual(unhandled, [], 'no unhandled rejection');
    await extension.deactivate();
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

// First start: a memento for globalState shared by two activations; the PRs view command is recorded.
function firstStartSetup(config) {
  const env = setup(config);
  const store = new Map();
  env.base.globalState = { get: (k) => store.get(k), update: async (k, v) => { store.set(k, v); } };
  env.store = store;
  env.opened = [];
  env.ui.commands['workbench.view.extension.kestrel'] = () => { env.opened.push(1); };
  env.order = [];
  env.ui.commands['workbench.view.extension.perch'] = () => { env.order.push('perch'); };
  env.ui.commands['workbench.action.terminal.focus'] = () => { env.order.push('terminal'); };
  const prs = env.ui.commands['workbench.view.extension.kestrel'];
  env.ui.commands['workbench.view.extension.kestrel'] = () => { env.order.push('prs'); prs(); };
  env.walkthroughs = [];
  env.ui.commands['workbench.action.openWalkthrough'] = (...a) => { env.order.push('walkthrough'); env.walkthroughs.push(a); };
  // the Get started page: a agenticWorks.getStarted panel
  env.pages = () => env.ui.panels.filter((p) => p.viewType === 'agenticWorks.getStarted');
  const create = env.ui.vscode.window.createWebviewPanel;
  env.ui.vscode.window.createWebviewPanel = (type, ...a) => { if (type === 'agenticWorks.getStarted') env.order.push('page'); return create(type, ...a); };
  return env;
}
async function activateFirst(env) {
  const agenticWorks = await env.extension.start(env.base, { ghLogins: async () => [] });
  await agenticWorks.firstStarted;
  return agenticWorks;
}

test('first start: PRs on opens the PRs tab once and records it', async () => {
  const env = firstStartSetup({});
  await activateFirst(env);
  assert.strictEqual(env.opened.length, 1);
  assert.strictEqual(env.store.get('agenticWorks.firstStart.done'), true);
  await env.extension.deactivate();
  env.base.subscriptions.splice(0).forEach((d) => d.dispose());
  env.ui.commands = { 'workbench.view.extension.kestrel': env.ui.commands['workbench.view.extension.kestrel'], 'workbench.action.openWalkthrough': env.ui.commands['workbench.action.openWalkthrough'] };
  env.order = [];
  env.ui.commands['workbench.view.extension.perch'] = () => { env.order.push('perch'); };
  env.ui.commands['workbench.action.terminal.focus'] = () => { env.order.push('terminal'); };
  await activateFirst(env);
  assert.strictEqual(env.opened.length, 1, 'a second activation does not open it');
  assert.deepStrictEqual(env.order, ['page', 'perch'], 'the walkthrough is unfinished: Get started and the Perch view again');
  assert.deepStrictEqual(env.walkthroughs, [], 'and the walkthrough never');
  await env.extension.deactivate();
});

test('a later start with every step done or Not Now opens nothing', async () => {
  const env = firstStartSetup({});
  await activateFirst(env);
  await env.extension.deactivate();
  env.base.subscriptions.splice(0).forEach((d) => d.dispose());
  const all = ['email', 'companySignIn', 'claude', 'github', 'skillPack', 'tools', 'teams', 'jira', 'secrets', 'codebase', 'parts'];
  env.store.set('agenticWorks.getStarted.done', Object.fromEntries(all.map((id) => [id, true])));
  env.order = [];
  env.ui.commands['workbench.view.extension.perch'] = () => { env.order.push('perch'); };
  await activateFirst(env);
  assert.deepStrictEqual(env.order, []);
  await env.extension.deactivate();
});

// A company's installer can ask for Get started once, whatever the steps' state, with a request file: its first run on a
// laptop opens a new window for it (Sean, 2026-11-27: a new user goes through the walkthrough). The first window to start
// claims the file, so only one window shows it; it is gone afterwards.
test('a request file opens Get started once, even with every step done', async () => {
  const fs = require('fs'); const os = require('os'); const path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-request-'));
  const file = path.join(dir, 'open-get-started');
  process.env.AGENTIC_WORKS_GET_STARTED_REQUEST = file;
  try {
    const env = firstStartSetup({});
    await activateFirst(env);
    await env.extension.deactivate();
    env.base.subscriptions.splice(0).forEach((d) => d.dispose());
    const all = ['email', 'companySignIn', 'claude', 'github', 'skillPack', 'tools', 'teams', 'jira', 'secrets', 'codebase', 'parts'];
    env.store.set('agenticWorks.getStarted.done', Object.fromEntries(all.map((id) => [id, true])));
    fs.writeFileSync(file, '');
    env.order = [];
    env.ui.commands['workbench.view.extension.perch'] = () => { env.order.push('perch'); };
    await activateFirst(env);
    assert.deepStrictEqual(env.order, ['terminal', 'page', 'perch'], 'asked for: a terminal, Get started and the Perch view (Sean: "if it\'s first time, the terminal should always open")');
    assert.strictEqual(fs.existsSync(file), false, 'the request is used up');
    await env.extension.deactivate();
    env.base.subscriptions.splice(0).forEach((d) => d.dispose());
    env.order = [];
    await activateFirst(env);
    assert.deepStrictEqual(env.order, [], 'the next start, with no request, opens nothing');
    await env.extension.deactivate();
    assert.deepStrictEqual(fs.readdirSync(dir), [], 'nothing left behind');
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_REQUEST;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// The request can name the folder the installer was run in: the terminal opens there rather than in the window's
// folder (Sean, 2026-11-27: "the current directory in terminal, can it be the original directory?")
test('a request file naming a folder opens the terminal there', async () => {
  const fs = require('fs'); const os = require('os'); const path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-request-'));
  const file = path.join(dir, 'open-get-started');
  const ranIn = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-ran-in-'));
  process.env.AGENTIC_WORKS_GET_STARTED_REQUEST = file;
  try {
    for (const [label, body, cwd] of [
      ['a folder', JSON.stringify({ terminalCwd: ranIn }), ranIn],
      ['a folder that is gone', JSON.stringify({ terminalCwd: path.join(ranIn, 'gone') }), null],
      ['not JSON', 'nonsense', null],
      ['a relative path', JSON.stringify({ terminalCwd: 'here' }), null],
    ]) {
      const env = firstStartSetup({});
      fs.writeFileSync(file, body);
      await activateFirst(env);
      const made = env.ui.terminals || [];
      if (cwd) {
        assert.deepStrictEqual(made.map((t) => [t.cwd, t.shown]), [[cwd, true]], label);
        assert.ok(!env.order.includes('terminal'), `${label}: no second terminal`);
      } else {
        assert.deepStrictEqual(made, [], label);
        assert.ok(env.order.includes('terminal'), `${label}: the usual terminal`);
      }
      assert.strictEqual(fs.existsSync(file), false, `${label}: the request is used up`);
      await env.extension.deactivate();
    }
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_REQUEST;
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(ranIn, { recursive: true, force: true });
  }
});

test('a later start with one step left opens Get started and the Perch view', async () => {
  const env = firstStartSetup({});
  await activateFirst(env);
  await env.extension.deactivate();
  env.base.subscriptions.splice(0).forEach((d) => d.dispose());
  const all = ['email', 'companySignIn', 'claude', 'github', 'skillPack', 'tools', 'teams', 'jira', 'codebase'];
  env.store.set('agenticWorks.getStarted.done', Object.fromEntries(all.map((id) => [id, true])));   // parts left
  env.order = [];
  env.ui.commands['workbench.view.extension.perch'] = () => { env.order.push('perch'); };
  await activateFirst(env);
  assert.deepStrictEqual(env.order, ['page', 'perch']);
  await env.extension.deactivate();
});

// Once every step has been done or Not Now'd, this machine records the walkthrough finished, in a file beside the
// request's, and no start opens Get started by itself again, in any app, profile or window here, whatever a step's
// mark (a refused key erases Connect Claude's): a connection lost later is the Connections page's to show (Sean,
// 2026-12-13: "after installation is done with first walk though, the walkthrough page should not show up ever,
// right? if a connection is broken, it should be connections page")
const STEPS = ['email', 'companySignIn', 'claude', 'github', 'skillPack', 'tools', 'teams', 'jira', 'secrets', 'codebase', 'parts'];
const doneBut = (...left) => Object.fromEntries(STEPS.filter((id) => !left.includes(id)).map((id) => [id, true]));
function finishedFileForTest() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-finished-'));
  temps.push(dir);
  const file = path.join(dir, 'get-started-finished');
  process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = file;
  return file;
}
// a later start of the same record: the window closed, a fresh Perch view command, the order cleared
async function startAgain(env) {
  await env.extension.deactivate();
  env.base.subscriptions.splice(0).forEach((d) => d.dispose());
  env.order = [];
  env.ui.commands['workbench.view.extension.perch'] = () => { env.order.push('perch'); };
  await activateFirst(env);
}

test('the walkthrough finished: recorded on this machine, and no later start opens Get started, a mark erased or not', async () => {
  const file = finishedFileForTest();
  try {
    const env = firstStartSetup({});
    await activateFirst(env);
    assert.strictEqual(fs.existsSync(file), false, 'a first start finishes nothing');
    env.store.set('agenticWorks.getStarted.done', doneBut());
    await startAgain(env);
    assert.deepStrictEqual(env.order, []);
    assert.ok(!Number.isNaN(Date.parse(JSON.parse(fs.readFileSync(file, 'utf8')).finished)), 'recorded, with when');
    env.store.set('agenticWorks.getStarted.done', doneBut('claude', 'teams', 'parts'));   // a refused key's, and others
    await startAgain(env);
    assert.deepStrictEqual(env.order, [], 'steps left, the walkthrough finished: nothing opens');
    await env.ui.vscode.commands.executeCommand('agenticWorks.getStarted');
    assert.deepStrictEqual(env.order, ['page'], 'Agentic Works: Get Started still opens it');
    await env.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

test('a finished record that can\'t be written is logged once a window, and tried again at the next start', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-finished-'));
  temps.push(dir);
  const notAFolder = path.join(dir, 'a-file');
  fs.writeFileSync(notAFolder, '');
  process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = path.join(notAFolder, 'get-started-finished');   // can't be made
  try {
    const env = firstStartSetup({});
    await activateFirst(env);
    env.store.set('agenticWorks.getStarted.done', doneBut());
    const said = () => env.ui.out.filter((l) => l.includes('could not record the walkthrough finished')).length;
    await startAgain(env);
    assert.deepStrictEqual(env.order, [], 'nothing left: nothing opens');
    await env.ui.vscode.commands.executeCommand('agenticWorks.getStarted');
    await env.ui.panels.find((p) => p.viewType === 'agenticWorks.getStarted').receive({ type: 'ready' });
    await tick();
    assert.strictEqual(said(), 1, 'once in the window, the page drawn after it');
    await startAgain(env);
    assert.strictEqual(said(), 2, 'tried again at the next start');
    assert.deepStrictEqual(fs.readdirSync(dir), ['a-file'], 'nothing left behind');
    await env.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

test('a finished record that couldn\'t be written at a start isn\'t tried again in that window when Done is pressed', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-finished-'));
  temps.push(dir);
  const notAFolder = path.join(dir, 'a-file');
  fs.writeFileSync(notAFolder, '');
  process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = path.join(notAFolder, 'get-started-finished');   // can't be made
  try {
    const env = firstStartSetup({});
    await activateFirst(env);
    env.store.set('agenticWorks.getStarted.done', doneBut());
    const said = () => env.ui.out.filter((l) => l.includes('could not record the walkthrough finished')).length;
    await startAgain(env);
    assert.strictEqual(said(), 1, 'tried at the start');
    await env.ui.vscode.commands.executeCommand('agenticWorks.getStarted');
    const page = env.pages().pop();
    await page.receive({ type: 'ready' });
    await tick();
    await page.receive({ type: 'partsDone' });
    await tick();
    assert.strictEqual(said(), 1, 'Done in the same window: not tried again');
    await env.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

test('a part that failed to start hides its steps, not done: the walkthrough isn\'t recorded finished while one has', async () => {
  const file = finishedFileForTest();
  try {
    const env = firstStartSetup({});
    await activateFirst(env);
    env.store.set('agenticWorks.getStarted.done', doneBut('claude', 'skillPack', 'secrets', 'codebase'));
    fake.parts.agents = { activate: () => { throw new Error('boom'); } };
    await startAgain(env);
    assert.deepStrictEqual(env.order, [], 'its steps hidden, none left to show');
    assert.strictEqual(fs.existsSync(file), false, 'and none recorded');
    fake.parts.agents = {};
    await startAgain(env);
    assert.deepStrictEqual(env.order, ['page', 'perch'], 'started: its steps are left');
    await env.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

test('a first start where the walkthrough is finished (another app or profile here): the PRs tab, a terminal and the Perch view, not Get started', async () => {
  const file = finishedFileForTest();
  try {
    fs.writeFileSync(file, JSON.stringify({ finished: '2026-12-13T09:00:00.000Z' }));
    const env = firstStartSetup({});
    await activateFirst(env);
    assert.deepStrictEqual(env.order, ['prs', 'terminal', 'perch']);
    assert.strictEqual(env.store.get('agenticWorks.firstStart.done'), true);
    await env.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

test('an installer\'s request still opens Get started where the walkthrough is finished', async () => {
  const file = finishedFileForTest();
  const request = path.join(path.dirname(file), 'open-get-started');
  process.env.AGENTIC_WORKS_GET_STARTED_REQUEST = request;
  try {
    fs.writeFileSync(file, JSON.stringify({ finished: '2026-12-13T09:00:00.000Z' }));
    const env = firstStartSetup({});
    await activateFirst(env);
    fs.writeFileSync(request, '');
    await startAgain(env);
    assert.deepStrictEqual(env.order, ['terminal', 'page', 'perch']);
    assert.strictEqual(fs.existsSync(request), false, 'the request is used up');
    await env.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
    delete process.env.AGENTIC_WORKS_GET_STARTED_REQUEST;
  }
});

// A record kept before this build, at its first start on it: every step done but Connect Claude, the mark a refused
// gateway key erases, is a walkthrough finished (Sean's VS Code of its own, 2026-12-13: Get started at every reload,
// Talk's mark gone; the talk step itself is gone since 2026-12-18, so a record without its mark is every record)
test('an earlier build\'s record, every step done but Connect Claude: finished at its first start on this build', async () => {
  const file = finishedFileForTest();
  try {
    const env = firstStartSetup({});
    env.store.set('agenticWorks.firstStart.done', true);
    env.store.set('agenticWorks.getStarted.done', doneBut('claude'));
    await activateFirst(env);
    assert.deepStrictEqual(env.order, []);
    assert.strictEqual(fs.existsSync(file), true);
    await env.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

// The look waits for an answer: a company file not valid, or a write refused, at that start leaves it to the next
// (review, 2026-12-13: spent then, the record got Get started at every start, the bug itself)
test('an earlier build\'s record that counts but can\'t be recorded yet (a company file not valid, the file refused) is looked at again at the next start', async () => {
  const file = finishedFileForTest();
  try {
    const env = firstStartSetup({});
    const company = path.join(env.root, 'company.json');
    fs.writeFileSync(company, JSON.stringify({ name: '' }));   // there, and not valid: the company's steps unknown
    process.env.AGENTIC_WORKS_COMPANY_FILE = company;
    env.store.set('agenticWorks.firstStart.done', true);
    env.store.set('agenticWorks.getStarted.done', doneBut('claude'));
    await activateFirst(env);
    assert.strictEqual(fs.existsSync(file), false, 'the company\'s steps unknown: not recorded');
    fs.writeFileSync(company, JSON.stringify({ ...COMPANY, mcpServers: [] }));
    await startAgain(env);
    assert.deepStrictEqual(env.order, [], 'looked at again: finished');
    assert.strictEqual(fs.existsSync(file), true);
    await env.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-finished-'));
  temps.push(dir);
  const folder = path.join(dir, 'config');
  fs.writeFileSync(folder, '');   // a file where its folder goes: the record can't be written
  process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = path.join(folder, 'get-started-finished');
  try {
    const env = firstStartSetup({});
    env.store.set('agenticWorks.firstStart.done', true);
    env.store.set('agenticWorks.getStarted.done', doneBut('claude'));
    await activateFirst(env);
    assert.deepStrictEqual(env.order, ['page', 'perch'], 'not recorded: the steps left open the page');
    fs.rmSync(folder);
    fs.mkdirSync(folder);
    await startAgain(env);
    assert.deepStrictEqual(env.order, [], 'looked at again: finished');
    assert.strictEqual(fs.existsSync(path.join(folder, 'get-started-finished')), true);
    await env.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

// The finish is judged by the user's own part switches, not this window's: a part this workspace's settings switch off
// still has its steps counted, done or not, and one only this workspace switches on has none (review, 2026-12-13)
const teamsHere = (env, user, here) => {
  env.ui.config['agenticWorks.teams.enabled'] = here;
  env.ui.inspect['agenticWorks.teams.enabled'] = { defaultValue: true, globalValue: user, workspaceValue: here };
};
test('a part off only in this workspace: its step left, the walkthrough isn\'t finished; its step done, it is', async () => {
  const file = finishedFileForTest();
  try {
    const env = firstStartSetup({});
    await activateFirst(env);
    env.store.set('agenticWorks.getStarted.done', doneBut('teams'));
    teamsHere(env, undefined, false);
    await startAgain(env);
    assert.deepStrictEqual(env.order, [], 'off here: its step hidden, none left to show');
    assert.strictEqual(fs.existsSync(file), false, 'on for the user, its step left: not recorded');
    delete env.ui.config['agenticWorks.teams.enabled'];
    delete env.ui.inspect['agenticWorks.teams.enabled'];
    await startAgain(env);
    assert.deepStrictEqual(env.order, ['page', 'perch'], 'a window without it: its step left');
    env.store.set('agenticWorks.getStarted.done', doneBut());
    teamsHere(env, undefined, false);
    await startAgain(env);
    assert.strictEqual(fs.existsSync(file), true, 'its step done: finished, off here or not');
    await env.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

test('a part on only in this workspace isn\'t the user\'s: its step left, the walkthrough is finished, an earlier build\'s record too', async () => {
  let file = finishedFileForTest();
  try {
    let env = firstStartSetup({});
    await activateFirst(env);
    env.store.set('agenticWorks.getStarted.done', doneBut('teams'));
    teamsHere(env, false, true);
    await startAgain(env);
    assert.strictEqual(fs.existsSync(file), true, 'off for the user: finished');
    await env.extension.deactivate();
    file = finishedFileForTest();
    env = firstStartSetup({});
    env.store.set('agenticWorks.firstStart.done', true);
    env.store.set('agenticWorks.getStarted.done', doneBut('claude', 'teams'));
    teamsHere(env, false, true);
    await activateFirst(env);
    assert.strictEqual(fs.existsSync(file), true, 'the look isn\'t spent on a part only this workspace has');
    await env.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

// A company file there but not valid hides the company's steps: the record waits. A file that isn't there is no company.
test('a company file that isn\'t valid doesn\'t finish the walkthrough', async () => {
  const file = finishedFileForTest();
  try {
    const env = firstStartSetup({});
    const company = path.join(env.root, 'company.json');
    fs.writeFileSync(company, JSON.stringify({ name: '' }));
    process.env.AGENTIC_WORKS_COMPANY_FILE = company;
    await activateFirst(env);
    env.store.set('agenticWorks.getStarted.done', doneBut('email', 'tools'));
    await startAgain(env);
    assert.strictEqual(fs.existsSync(file), false, 'the company\'s steps unknown: not recorded');
    await env.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

test('a part that failed to start, its own steps done: the walkthrough is finished', async () => {
  const file = finishedFileForTest();
  try {
    const env = firstStartSetup({});
    await activateFirst(env);
    env.store.set('agenticWorks.getStarted.done', doneBut());
    fake.parts.agents = { activate: () => { throw new Error('boom'); } };
    await startAgain(env);
    assert.strictEqual(fs.existsSync(file), true, 'nothing of it left: a failed start holds nothing back');
    await env.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

test('an earlier build\'s record is looked at once; another step left, or a record this build started, is not finished by it', async () => {
  const file = finishedFileForTest();
  try {
    let env = firstStartSetup({});
    env.store.set('agenticWorks.firstStart.done', true);
    env.store.set('agenticWorks.getStarted.done', doneBut('claude', 'parts'));
    await activateFirst(env);
    assert.deepStrictEqual(env.order, ['page', 'perch'], 'Choose your parts left as well: the page, as before');
    env.store.set('agenticWorks.getStarted.done', doneBut('claude'));
    await startAgain(env);
    assert.deepStrictEqual(env.order, ['page', 'perch'], 'once, at its first start on this build');
    await env.extension.deactivate();
    env = firstStartSetup({});
    await activateFirst(env);
    env.store.set('agenticWorks.getStarted.done', doneBut('claude'));
    await startAgain(env);
    assert.deepStrictEqual(env.order, ['page', 'perch'], 'a record this build started is finished only by finishing');
    assert.strictEqual(fs.existsSync(file), false);
    await env.extension.deactivate();
  } finally {
    delete process.env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  }
});

test('first start: PRs off opens nothing and still records', async () => {
  const env = firstStartSetup({ 'agenticWorks.pullRequests.enabled': false });
  await activateFirst(env);
  assert.strictEqual(env.opened.length, 0);
  assert.strictEqual(env.pages().length, 1, 'the Get started page still opens');
  assert.strictEqual(env.store.get('agenticWorks.firstStart.done'), true);
  await env.extension.deactivate();
});

test('first start: a failing command is logged and still recorded', async () => {
  const env = firstStartSetup({});
  env.ui.commands['workbench.view.extension.kestrel'] = () => { throw new Error('no such view'); };
  await activateFirst(env);
  assert.ok(env.ui.out.some((l) => l.includes('PRs tab') && l.includes('no such view')));
  assert.strictEqual(env.store.get('agenticWorks.firstStart.done'), true);
  await env.extension.deactivate();
});

test('first start: the PRs tab, a terminal, the Get started page in the editor, then the Perch view; Perch only while Agents is on', async () => {
  let env = firstStartSetup({});
  await activateFirst(env);
  assert.deepStrictEqual(env.order, ['prs', 'terminal', 'page', 'perch']);
  await env.extension.deactivate();
  env = firstStartSetup({ 'agenticWorks.agents.enabled': false });
  await activateFirst(env);
  assert.deepStrictEqual(env.order, ['prs', 'terminal', 'page']);
  await env.extension.deactivate();
  env = firstStartSetup({});
  env.ui.commands['workbench.view.extension.perch'] = () => { throw new Error('no perch'); };
  await activateFirst(env);
  assert.ok(env.ui.out.some((l) => l.includes('Perch view') && l.includes('no perch')));
  assert.deepStrictEqual(env.order, ['prs', 'terminal', 'page'], 'the rest still opens');
  await env.extension.deactivate();
  env = firstStartSetup({ 'agenticWorks.pullRequests.enabled': false });
  env.ui.commands['workbench.action.terminal.focus'] = () => { throw new Error('no terminal'); };
  await activateFirst(env);
  assert.ok(env.ui.out.some((l) => l.includes('a terminal') && l.includes('no terminal')));
  assert.deepStrictEqual(env.order, ['page', 'perch'], 'PRs off: no PRs tab; a terminal that fails is logged');
  assert.strictEqual(env.store.get('agenticWorks.firstStart.done'), true);
  await env.extension.deactivate();
});

test('first start: a Get started page that fails to open is logged and still recorded', async () => {
  const env = firstStartSetup({});
  env.ui.vscode.window.createWebviewPanel = () => { throw new Error('no page'); };
  await activateFirst(env);
  assert.strictEqual(env.opened.length, 1, 'the PRs tab opened first');
  assert.ok(env.ui.out.some((l) => l.includes('its Get started page') && l.includes('no page')), env.ui.out.join('\n'));
  assert.strictEqual(env.store.get('agenticWorks.firstStart.done'), true);
  await env.extension.deactivate();
});

test('Agentic Works: Get Started opens the Get started page; Agentic Works: Sign In to GitHub signs in without a terminal, the code in a notification', async () => {
  const { ui, extension, base } = setup({});
  const gh = ghWith();
  await (await activate(extension, base, { ghLogins: async () => [], spawnGh: gh.spawn })).firstStarted;   // its own page opened first
  ui.panels.forEach((p) => p.dispose());
  const opened = [];
  ui.commands['workbench.action.openWalkthrough'] = (...a) => opened.push(a);
  await ui.vscode.commands.executeCommand('agenticWorks.getStarted');
  assert.deepStrictEqual(opened, [], 'not the walkthrough');
  assert.deepStrictEqual(ui.panels.filter((p) => !p.disposed).map((p) => [p.viewType, p.title]), [['agenticWorks.getStarted', 'Get started']]);
  const refreshed = [];
  ui.commands['kestrel.refresh'] = () => { refreshed.push(1); };
  ui.infos = [];
  ui.infoChoice = (m, items) => (items.includes('Copy Code & Open GitHub') ? 'Copy Code & Open GitHub' : undefined);
  const command = ui.vscode.commands.executeCommand('agenticWorks.githubSignIn');
  await settle();
  assert.deepStrictEqual(gh.calls.map((c) => c.args), [STATUS_ARGS, LOGIN_ARGS]);
  assert.deepStrictEqual(ui.terminals || [], [], 'no terminal');
  gh.login().err(CODE_TEXT);
  await settle();
  assert.ok(ui.infos.some((m) => m.includes('AB12-CD34')), 'the code in a notification');
  assert.deepStrictEqual([ui.clipboard, ui.opened], [['AB12-CD34'], ['https://github.com/login/device']], 'Copy Code & Open GitHub');
  gh.signsIn('lee');
  await within(command);
  assert.deepStrictEqual([gh.used, gh.git], ['lee', 1], 'gh and git use it');
  assert.deepStrictEqual(refreshed, [1], 'the PRs look for the new login');
  assert.strictEqual(ui.infos.at(-1), 'Signed in to GitHub.');
  // the PRs part off: kestrel.refresh is not found, and that is ignored; a failure is said as an error
  delete ui.commands['kestrel.refresh'];
  const again = ui.vscode.commands.executeCommand('agenticWorks.githubSignIn');
  await settle();
  gh.login().err('error: access_denied\n');
  gh.login().exit(1);
  await within(again);
  assert.ok(ui.errors.some((e) => e.message === "GitHub's sign-in didn't finish: error: access_denied"));
  // Cancel in the notification stops gh, and nothing more is said
  ui.infoChoice = (m, items) => (items.includes('Cancel') ? 'Cancel' : undefined);
  const errors = ui.errors.length, infos = ui.infos.length;
  const cancelled = ui.vscode.commands.executeCommand('agenticWorks.githubSignIn');
  await settle();
  gh.login().err(CODE_TEXT);
  await within(cancelled);
  assert.strictEqual(gh.login().killed, true);
  assert.deepStrictEqual([ui.errors.length, ui.infos.length], [errors, infos + 1], 'only the code\'s notification');
  await extension.deactivate();
});

// here it said "Signed in to GitHub." and no more, whoever had signed in and whatever git did (2026-12-29)
test('Agentic Works: Sign In to GitHub says what there is to say of a sign-in: git not set up, or another account than the one gh uses', async () => {
  const run = async (gh, text) => {
    const { ui, extension, base } = setup({});
    await (await activate(extension, base, { spawnGh: gh.spawn })).firstStarted;
    const command = ui.vscode.commands.executeCommand('agenticWorks.githubSignIn');
    await settle();
    assert.ok(gh.did().includes('auth login'), 'begun at once: gh is signed in to nobody, so there is nobody to name first');
    gh.login().err(text);   // its notification is closed with no button pressed: the sign-in goes on
    await settle();
    gh.signsIn('lee');
    await within(command);
    await extension.deactivate();
    return [ui.infos.at(-1), gh.used];
  };
  const none = ghWith();
  none.fails['auth setup-git'] = [1, 'no git\n'];
  assert.deepStrictEqual(await run(none, CODE_TEXT), ["Signed in to GitHub, but git isn't set up to use it: run gh auth setup-git in a terminal.", 'lee']);
  assert.deepStrictEqual(await run(ghWith(['lee-acme'], { refused: ['lee-acme'] }), UNREAD_TEXT), ['GitHub signed in lee, not lee-acme. Switch accounts on github.com first, then try again.', 'lee-acme']);
});

// gh words the code's line in a way not known here (as 2.101's was to 1.1.13): to 1.1.13 the command then said nothing
// at all, for the code's 15 minutes
test('Agentic Works: Sign In to GitHub, gh\'s code not readable: the notification says so and offers GitHub\'s page, the clipboard left to gh', async () => {
  const { ui, extension, base } = setup({});
  const gh = ghWith();
  await (await activate(extension, base, { ghLogins: async () => [], spawnGh: gh.spawn })).firstStarted;
  ui.infos = [];
  ui.infoChoice = (m, items) => (items.includes('Open GitHub') ? 'Open GitHub' : undefined);
  const command = ui.vscode.commands.executeCommand('agenticWorks.githubSignIn');
  await settle();
  gh.login().err(UNREAD_TEXT);
  await settle();
  assert.deepStrictEqual(ui.infos, ["Agentic Works couldn't read the sign-in code gh printed. gh may have copied it for you: open GitHub and paste it there. If that doesn't work, cancel and run gh auth login in a terminal."]);
  assert.deepStrictEqual([ui.clipboard, ui.opened], [[], ['https://github.com/login/device']], 'Open GitHub: its page, nothing copied');
  gh.signsIn('lee');
  await within(command);
  assert.deepStrictEqual([gh.git, ui.infos.at(-1)], [1, 'Signed in to GitHub.']);
  // Cancel in that notification stops gh, and nothing more is said
  ui.infoChoice = (m, items) => (items.includes('Cancel') ? 'Cancel' : undefined);
  const errors = ui.errors.length, infos = ui.infos.length;
  const cancelled = ui.vscode.commands.executeCommand('agenticWorks.githubSignIn');
  await settle();
  gh.login().err(UNREAD_TEXT);
  await within(cancelled);
  assert.strictEqual(gh.login().killed, true);
  assert.deepStrictEqual([ui.errors.length, ui.infos.length], [errors, infos + 1], 'only that notification');
  assert.ok(!ui.infos.concat(ui.out).join('\n').includes('AB12-CD34'), 'the code is in no notification and not in the log');
  await extension.deactivate();
});

test('Agentic Works: Sign In to GitHub: the code comes after that notification is up: Open GitHub still opens GitHub\'s page', async () => {
  const { ui, extension, base } = setup({});
  const gh = ghWith();
  await (await activate(extension, base, { ghLogins: async () => [], spawnGh: gh.spawn })).firstStarted;
  let pick;
  ui.infoChoice = () => new Promise((resolve) => { pick = resolve; });
  const command = ui.vscode.commands.executeCommand('agenticWorks.githubSignIn');
  await settle();
  gh.login().err('Open this URL to continue in your web browser: https://github.com/login/device\n');
  await settle();
  gh.login().err('! First copy your one-time code: AB12-CD34\n');
  pick('Open GitHub');
  await settle();
  assert.deepStrictEqual([ui.clipboard, ui.opened], [[], ['https://github.com/login/device']]);
  gh.login().exit(1);
  await within(command);
  await extension.deactivate();
});

// VS Code leaves a notification up until it is answered, whatever has become of what it was about
test("Agentic Works: Sign In to GitHub: Cancel in the notification of a sign-in that another has taken the place of leaves the other alone", async () => {
  for (const text of [CODE_TEXT, UNREAD_TEXT]) {
    const { ui, extension, base } = setup({});
    const gh = ghWith();
    const agenticWorks = await activate(extension, base, { ghLogins: async () => [], spawnGh: gh.spawn });
    await agenticWorks.firstStarted;
    let pick;
    ui.infoChoice = () => new Promise((resolve) => { pick = resolve; });
    const command = ui.vscode.commands.executeCommand('agenticWorks.githubSignIn');
    await settle();
    const first = gh.login();
    first.err(text);
    await settle();
    const added = agenticWorks.startGithubSignIn({ add: true });
    await settle();
    pick('Cancel');
    await within(command);
    await settle();
    assert.deepStrictEqual([first.killed, gh.login() === first, gh.login().killed, agenticWorks.github === added], [true, false, false, true]);
    await extension.deactivate();
  }
});

test('Agentic Works: Sign In to GitHub, already signed in: says who, opens no terminal unless another account is asked for', async () => {
  const { ui, extension, base } = setup({});
  const agenticWorks = await activate(extension, base, { ghLogins: async () => ['octocat', 'lee'] });
  await agenticWorks.firstStarted;
  assert.deepStrictEqual(await agenticWorks.ghAccounts(), [{ login: 'octocat', signedIn: true, active: true }, { login: 'lee', signedIn: true, active: false }]);
  ui.infos = [];
  await ui.vscode.commands.executeCommand('agenticWorks.githubSignIn');
  assert.ok(ui.infos.some((m) => m.includes('signed in as octocat, lee.')), 'says who is signed in');
  assert.strictEqual((ui.terminals || []).length, 0, 'no sign-in terminal');
  assert.ok(!ui.infos.some((m) => m.includes('code')), 'and no sign-in');
  await extension.deactivate();
});

// it took the place of the account in use without a word (2026-12-29)
test("Agentic Works: Sign In to GitHub's Add Another Account opens the Connections page with the sign-in begun; where that page has no GitHub row the code is in a notification, and what came of it", async () => {
  const run = async (config) => {
    const { ui, extension, base } = setup(config);
    const gh = ghWith(['lee-acme']);
    await (await activate(extension, base, { spawnGh: gh.spawn })).firstStarted;
    ui.infoChoice = (m, items) => (items.includes('Add Another Account') ? 'Add Another Account' : undefined);
    const command = ui.vscode.commands.executeCommand('agenticWorks.githubSignIn');
    await settle();
    return { ui, extension, gh, command, pages: ui.panels.filter((p) => p.viewType === 'agenticWorks.connections') };
  };
  const on = await run({});
  await within(on.command);
  on.gh.login().err(CODE_TEXT);
  await settle();
  assert.deepStrictEqual([on.pages.length, on.pages[0].posted.at(-1).state.controls.github.adding], [1, true]);
  assert.ok(!on.ui.infos.some((m) => m.includes('code')), 'the page shows the code');
  await on.extension.deactivate();
  const off = await run({ 'agenticWorks.pullRequests.enabled': false });
  assert.strictEqual(off.pages.length, 0);
  off.gh.login().err(CODE_TEXT);
  await settle();
  assert.ok(off.ui.infos.at(-1).includes('AB12-CD34'));
  off.gh.signsIn('lee');
  await within(off.command);
  assert.deepStrictEqual([off.gh.used, off.ui.infos.at(-1)], ['lee-acme', 'Added lee. gh and git keep using lee-acme.']);
  await off.extension.deactivate();
});

// gh stayed on the account just signed in, and nothing said so, then or at the next start (2026-12-29)
test('the window closing waits until a sign-in that finishes has set gh back to the account it used; also when gh got the account just then', async () => {
  for (const finishing of [true, false]) {
    const { extension, base } = setup({});
    const gh = ghWith(['lee-acme']);
    const agenticWorks = await activate(extension, base, { spawnGh: gh.spawn });
    await agenticWorks.firstStarted;
    agenticWorks.startGithubSignIn({ add: true });
    await settle();
    gh.login().err(CODE_TEXT);
    gh.holds = ['auth switch'];
    if (finishing) gh.signsIn('lee');
    else gh.gets('lee');
    let closed = false;
    const closing = extension.deactivate().then(() => { closed = true; });
    await settle();
    assert.deepStrictEqual([closed, gh.used, gh.held.length], [false, 'lee', 1]);
    gh.answers();
    await within(closing);
    assert.deepStrictEqual([closed, gh.used], [true, 'lee-acme']);
  }
});

test("gh's accounts, where none are given, are gh auth status's: the logins, whether each is signed in, and the one gh uses", async () => {
  const { extension, base } = setup({});
  const gh = fakeSpawn();
  const agenticWorks = await activate(extension, base, { spawnGh: gh.spawn });
  const read = agenticWorks.ghAccounts();
  const { cmd, args, child } = gh.calls.at(-1);
  assert.deepStrictEqual([cmd, args], ['gh', STATUS_ARGS]);
  child.out(statusText(['lee-acme', { active: true }], ['sam', { says: 'Failed to log in to' }]));
  child.exit(0);
  assert.deepStrictEqual(await read, [{ login: 'lee-acme', signedIn: true, active: true }, { login: 'sam', signedIn: false, active: false }]);
  const none = agenticWorks.ghAccounts();
  gh.calls.at(-1).child.fail('ENOENT');
  gh.calls.at(-1).child.exit(null);
  assert.deepStrictEqual(await none, [], 'no gh: no accounts');
  // an older gh, which holds one account and words it otherwise: the PRs tab and Repos can't use it, and it is marked so
  const older = agenticWorks.ghAccounts();
  gh.calls.at(-1).child.err('github.com\n  ✓ Logged in to github.com as lee-acme (/home/lee/.config/gh/hosts.yml)\n');
  gh.calls.at(-1).child.exit(0);
  assert.deepStrictEqual(await older, [{ login: 'lee-acme', signedIn: true, active: true, old: true }]);
  await extension.deactivate();
});

test('Agentic Works: Turn On Codebase Search turns it on through Perch\'s toggle, never off; Not Now does nothing; so does Connect Claude\'s Not Now', async () => {
  const { ui, extension, base } = setup({});
  await (await activate(extension, base)).firstStarted;
  const toggled = [];
  ui.commands['perch.codebaseIndex.toggle'] = () => toggled.push(1);
  await ui.vscode.commands.executeCommand('agenticWorks.codebaseSearchOn');
  assert.strictEqual(toggled.length, 1, 'off: turned on');
  ui.config['agents.codebaseIndex.enabled'] = true;
  ui.inspect['agents.codebaseIndex.enabled'] = { workspaceFolderValue: true };
  await ui.vscode.commands.executeCommand('agenticWorks.codebaseSearchOn');
  assert.strictEqual(toggled.length, 2, 'only a folder-level true: the machine is still off, so it turns on');
  ui.inspect['agents.codebaseIndex.enabled'] = { globalValue: true };
  await ui.vscode.commands.executeCommand('agenticWorks.codebaseSearchOn');
  assert.strictEqual(toggled.length, 2, 'on for the machine: not toggled off');
  await ui.vscode.commands.executeCommand('agenticWorks.codebaseSearchNotNow');
  assert.strictEqual(toggled.length, 2);
  await ui.vscode.commands.executeCommand('agenticWorks.connectClaudeNotNow');   // Connect Claude's Not Now: registered, and does nothing
  await assert.rejects(() => ui.vscode.commands.executeCommand('agenticWorks.gatewayNotNow'), /not found|gatewayNotNow/, 'the gateway step\'s Not Now is gone');
  assert.strictEqual(toggled.length, 2);
  const opened = [];
  ui.commands['perch.open'] = () => opened.push(1);
  await ui.vscode.commands.executeCommand('agenticWorks.goToClaude');
  assert.strictEqual(opened.length, 1, 'Go to Your Agent Tab is Agents: Open');
  await extension.deactivate();
});

// the Connect Claude form's New tab, and a first run's. They made it 30% wide beside one group, and its Send button was
// out of sight in the app's own window size (Sean, 2026-12-29, to my proposal)
test("a new tab by Agentic Works' own commands is the Agents part's: what it is given and what that answers go through, and the groups keep the widths VS Code gives them", async () => {
  const { ui, extension, base } = setup({});
  await (await activate(extension, base)).firstStarted;
  const all = [], layouts = [], asked = [];
  ui.vscode.window.tabGroups = { all };
  ui.commands['vscode.setEditorLayout'] = (l) => { layouts.push(l); };
  for (const [id, to, answer] of [['newClaudeTab', 'newClaude', { id: 's1' }], ['newCodexTab', 'newCodex', { id: 's2' }], ['openFirstTab', 'openFirstTab', 'opened'], ['openFirstTab', 'openFirstTab', 'revealed']]) {
    ui.commands['perch.' + to] = (...args) => { asked.push([to, ...args]); all.push({}); return answer; };
    for (const args of [[], [{ fill: 'Hello' }], [{ own: true }]]) {   // own: the form's button asks for a tab of this window's own (note 225)
      all.splice(0, all.length, {});
      assert.strictEqual(await ui.vscode.commands.executeCommand('agenticWorks.' + id, ...args), answer);
      assert.deepStrictEqual([asked.splice(0), layouts], [[[to, ...args]], []], id);
    }
  }
  await extension.deactivate();
});

test('first start: does not hold up activation or the parts', async () => {
  const env = firstStartSetup({});
  env.ui.commands['workbench.view.extension.kestrel'] = () => new Promise(() => {});
  const agenticWorks = await within(env.extension.start(env.base, { ghLogins: async () => [] }));
  assert.notStrictEqual(agenticWorks, 'timed out');
  assert.strictEqual(await within(agenticWorks.ready), undefined, 'the parts start');
  await env.extension.deactivate();
});

const COMPANY = { name: 'Example Co', mcpServers: [{ id: 'docs', name: 'Example Docs', about: 'the docs', register: { type: 'http', url: 'https://mcp.example.com/mcp' }, connect: { kind: 'none' } }] };
function withCompanyFile(content) {
  const env = setup();
  const file = path.join(env.root, 'company.json');
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  process.env.AGENTIC_WORKS_COMPANY_FILE = file;
  return { ...env, file };
}

test('agenticWorks.company and agenticWorks.companyTools follow the company file', async () => {
  let env = withCompanyFile(COMPANY);
  let agenticWorks = await activate(env.extension, env.base);
  assert.strictEqual(env.ui.contexts['agenticWorks.company'], true);
  assert.strictEqual(env.ui.contexts['agenticWorks.companyTools'], true);
  assert.strictEqual(agenticWorks.company.ok, true);
  assert.strictEqual(agenticWorks.company.company.name, 'Example Co');
  await env.extension.deactivate();

  env = withCompanyFile({ ...COMPANY, mcpServers: [] });
  await activate(env.extension, env.base);
  assert.strictEqual(env.ui.contexts['agenticWorks.company'], true);
  assert.strictEqual(env.ui.contexts['agenticWorks.companyTools'], false);
  await env.extension.deactivate();
});

// the walkthrough's sign-in step shows while the company file names a sign-in profile (note 821); set false otherwise,
// as a key left from before an extension host restart would stay
test('agenticWorks.companySignIn follows the company file\'s sign-in profile', async () => {
  const named = { ...COMPANY, email: { domain: 'example.com' }, signIn: { name: 'Claude Enterprise' } };
  for (const [company, want, why] of [[named, true, 'named'], [COMPANY, false, 'none'],
    [{ ...COMPANY, signIn: { name: 'Claude Enterprise' } }, false, 'left out, with no email section'], [{ name: '' }, false, 'a file not valid']]) {
    const env = withCompanyFile(company);
    await activate(env.extension, env.base);
    assert.strictEqual(env.ui.contexts['agenticWorks.companySignIn'], want, why);
    await env.extension.deactivate();
  }
});

test('an invalid company file is logged once and both keys are false', async () => {
  const env = withCompanyFile({ name: '' });
  await activate(env.extension, env.base);
  assert.strictEqual(env.ui.contexts['agenticWorks.company'], false);
  assert.strictEqual(env.ui.contexts['agenticWorks.companyTools'], false);
  const lines = env.ui.out.filter((l) => l.includes('not a valid company file'));
  assert.strictEqual(lines.length, 1, env.ui.out.join('\n'));
  assert.ok(lines[0].includes(env.file));
  await env.extension.deactivate();
});

test('no company file: both keys false and nothing logged', async () => {
  const env = setup();
  const agenticWorks = await activate(env.extension, env.base);
  assert.strictEqual(env.ui.contexts['agenticWorks.company'], false);
  assert.strictEqual(env.ui.contexts['agenticWorks.companyTools'], false);
  assert.strictEqual(agenticWorks.company.missing, true);
  assert.ok(!env.ui.out.some((l) => l.includes('not a valid company file')));
  await env.extension.deactivate();
});

test("the company's activity bar: a helper spawned at start writes it once VS Code has exited", async () => {
  const env = withCompanyFile({ ...COMPANY, activityBar: ['ai', 'explorer'] });
  const globalState = memento();
  env.base.globalState = globalState;
  const db = '/a/User/profiles/5a51b756/globalStorage/state.vscdb';   // the read's word on where this profile's is
  const reads = [];
  const spawned = [];
  const options = {
    ghLogins: async () => [],
    readActivityBar: async (install) => { reads.push(install); return { db, bar: ['explorer', 'search'] }; },
    spawnActivityBar: (cmd, args, opts) => {
      spawned.push({ cmd, args, opts });
      return { pid: 99999999, unref() { this.unrefed = true; }, on() { return this; } };
    },
  };
  const agenticWorks = await activate(env.extension, env.base, options);
  await agenticWorks.activityBarApplied;
  const { install } = agenticWorks;
  assert.deepStrictEqual(reads, [install]);
  assert.strictEqual(install.userDir, path.dirname(env.root), 'the User folder, by the global storage it was given');
  assert.strictEqual(spawned.length, 1);
  const { cmd, args, opts } = spawned[0];
  assert.strictEqual(cmd, 'python3');
  assert.deepStrictEqual(args, ['-I', path.join(src, 'activity-bar.py'), 'apply', db,
    '["ai","explorer"]', '--after-pid', String(process.ppid), '--lock', install.lock, '--expect', '["explorer","search"]']);
  assert.deepStrictEqual(opts, { detached: true, stdio: 'ignore' });
  assert.deepStrictEqual(readChoices(install.choices), { userDir: install.userDir, chosen: {}, written: { activityBar: ['ai', 'explorer'] } });
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(install.lock, 'utf8')), { pid: 99999999, wanted: ['ai', 'explorer'], expect: ['explorer', 'search'] });
  await env.extension.deactivate();

  // the next start, the bar not yet written (the helper gone without writing): no choice; spawned again
  const again = withCompanyFile({ ...COMPANY, activityBar: ['ai', 'explorer'] });
  again.base.globalState = globalState;
  spawned.length = 0;
  const second = await activate(again.extension, again.base, options);
  await second.activityBarApplied;
  assert.strictEqual(second.install.choices, install.choices);
  assert.strictEqual(spawned.length, 1);
  assert.deepStrictEqual(recordOf(second).chosen, {});
  await again.extension.deactivate();

  // nothing read (no python3, no database): nothing spawned, nothing shown
  const none = withCompanyFile({ ...COMPANY, activityBar: ['ai'] });
  spawned.length = 0;
  const third = await activate(none.extension, none.base, { ...options, readActivityBar: async () => null });
  await third.activityBarApplied;
  assert.strictEqual(spawned.length, 0);
  assert.deepStrictEqual(none.ui.errors, []);
  assert.deepStrictEqual(none.ui.out.filter((l) => l.includes('Activity bar')), []);
  await none.extension.deactivate();
});

test('a company context key that cannot be set is logged', async () => {
  const env = withCompanyFile(COMPANY);
  env.ui.failSetContext = 100;
  await activate(env.extension, env.base);
  assert.ok(env.ui.out.some((l) => l.includes('agenticWorks.company could not be set')), env.ui.out.join('\n'));
  await env.extension.deactivate();
});

// Connect Your Tools: a fake Tools (makeTools, Agentic Works' constructor option) whose rows follow the company file's servers
const EXAMPLE = require('./fixtures/exampleCompany');
const expandHome = (p) => (p === '~' ? os.homedir() : p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p);
// Get started's record with every step done, each of the company's tools' own among them
const everyStepDone = (company) => Object.fromEntries(['email', 'companySignIn', 'claude', 'github', 'skillPack', ...(company ? company.mcpServers.map((s) => `tool:${s.id}`) : []),
  'teams', 'jira', 'secrets', 'codebase', 'parts'].map((id) => [id, true]));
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
        const s = company.mcpServers.find((x) => x.connect.doneWhen && path.resolve(x.connect.doneWhen.file) === want);
        return s ? s.id : null;
      },
      set: (id, patch) => { Object.assign(find(id), patch); onChange(t.rows()); return { ...find(id) }; },
      checkAll: async () => { t.calls.push(['checkAll']); },
      check: async (id) => { t.calls.push(['check', id]); return { ...find(id) }; },
      saveToken: async (id, token) => { t.calls.push(['saveToken', id, token]); return t.set(id, { state: 'connected', signedIn: true }); },
      connectCommand: async (id, opts) => { t.calls.push(['connectCommand', id]); t.runInTerminal = opts.runInTerminal; return { ...find(id) }; },
      connectMcpTool: async (id, opts) => { t.calls.push(['connectMcpTool', id, typeof opts.onPrompt]); return { ...find(id) }; },
      connectNone: async (id) => { t.calls.push(['connectNone', id]); return { ...find(id) }; },
      connectChecked: async (id) => { t.calls.push(['connectChecked', id]); return { ...find(id) }; },
      replaceRegistration: async (id) => { t.calls.push(['replaceRegistration', id]); return t.set(id, { conflict: false }); },
      moveEntries: () => [],   // the window-start pass: test/connections.test.js
      dispose: () => { t.calls.push(['dispose']); },
    };
    made.push(t);
    return t;
  };
  return { made, makeTools };
}
async function toolsSetup(company = EXAMPLE, config = {}, saved = {}, gh = ghWith(), place = () => {}) {
  const env = company ? withCompanyFile(company) : setup();
  Object.assign(env.ui.config, config);
  place(env.ui.vscode);
  // first start already recorded and every step done: the Get started page would open a panel of its own
  const state = { 'agenticWorks.firstStart.done': true, 'agenticWorks.getStarted.done': everyStepDone(company), ...saved };
  env.base.globalState = { get: (k) => state[k], update: async () => {} };
  const fakes = fakeTools();
  const agenticWorks = await env.extension.start(env.base, { makeTools: fakes.makeTools, ghLogins: async () => [], spawnGh: gh.spawn });
  await agenticWorks.ready;
  await agenticWorks.firstStarted;
  env.gh = gh;
  const signIns = [];
  env.ui.commands['chirp.signIn'] = () => signIns.push('chirp');
  env.ui.commands['jay.signIn'] = () => signIns.push('jay');
  return { ...env, agenticWorks, fakes, signIns, run: (id, ...a) => env.ui.vscode.commands.executeCommand(id, ...a) };
}

test('Agentic Works: Connect Your Tools opens one agenticWorks.tools panel, checks every row once, and sends the rows', async () => {
  const s = await toolsSetup();
  await s.run('agenticWorks.connectTools');
  await s.run('agenticWorks.connectTools');
  assert.strictEqual(s.ui.panels.length, 1, 'one at a time');
  const [panel] = s.ui.panels;
  assert.deepStrictEqual([panel.viewType, panel.title, panel.options.enableScripts], ['agenticWorks.tools', 'Connect Your Tools', true]);
  assert.strictEqual(panel.revealed, 1, 'the second time, the open one is shown');
  assert.match(panel.webview.html, /script-src 'nonce-[0-9a-f]+'/);
  assert.strictEqual(s.fakes.made.length, 1);
  const [t] = s.fakes.made;
  assert.deepStrictEqual(t.calls, [['checkAll']], 'checkAll once, when it opens');
  assert.strictEqual(t.company.name, 'Example Co', "the company's servers");
  await panel.receive({ type: 'ready' });
  const sent = panel.posted.filter((m) => m.type === 'rows').pop();
  assert.deepStrictEqual(sent.rows.map((r) => r.id), ['docs', 'mail', 'tickets']);
  // the panel closed and opened again: a new panel, the same Tools, checked again
  panel.dispose();
  await s.run('agenticWorks.connectTools');
  assert.strictEqual(s.ui.panels.length, 2);
  assert.strictEqual(s.fakes.made.length, 1);
  assert.deepStrictEqual(t.calls, [['checkAll'], ['checkAll']]);
  await s.extension.deactivate();
  assert.ok(t.calls.some((c) => c[0] === 'dispose'), 'Tools disposed when Agentic Works stops');
});

test('agenticWorks.toolsConnected follows allConnected after each change', async () => {
  const s = await toolsSetup();
  await s.run('agenticWorks.connectTools');
  const [t] = s.fakes.made;
  t.set('docs', { state: 'connected' });
  assert.strictEqual(s.ui.contexts['agenticWorks.toolsConnected'], false);
  t.set('mail', { state: 'connected' });
  t.set('tickets', { state: 'connected' });
  await tick();
  assert.strictEqual(s.ui.contexts['agenticWorks.toolsConnected'], true);
  const [panel] = s.ui.panels;
  assert.strictEqual(panel.posted.filter((m) => m.type === 'rows').pop().rows.every((r) => r.state === 'connected'), true, 'each change sent to the page');
  await s.extension.deactivate();
});

test('the page\'s messages: connect by kind, the token, the page, Copy code and open, Replace; no token sent back', async () => {
  const s = await toolsSetup();
  await s.run('agenticWorks.connectTools');
  const [t] = s.fakes.made;
  const [panel] = s.ui.panels;
  t.calls.length = 0;
  for (const id of ['docs', 'mail', 'tickets']) await panel.receive({ type: 'connect', id });
  assert.deepStrictEqual(t.calls, [['connectChecked', 'docs'], ['connectMcpTool', 'mail', 'function'], ['connectCommand', 'tickets']]);
  t.calls.length = 0;
  await panel.receive({ type: 'token', id: 'docs', token: 'secret-token-1' });
  assert.deepStrictEqual(t.calls, [['saveToken', 'docs', 'secret-token-1']]);
  assert.ok(!JSON.stringify(panel.posted).includes('secret-token-1'), 'the token never goes to the page');
  assert.ok(!s.ui.out.some((l) => l.includes('secret-token-1')), 'nor to the output channel');
  await panel.receive({ type: 'openPage', id: 'docs' });
  assert.deepStrictEqual(s.ui.opened, ['https://mcp.example.com/token']);
  t.set('mail', { prompt: { text: 'Open https://login.example.com/device and enter code: ABCD-1234', url: 'https://login.example.com/device', code: 'ABCD-1234' } });
  await panel.receive({ type: 'copyAndOpen', id: 'mail' });
  assert.deepStrictEqual(s.ui.clipboard, ['ABCD-1234']);
  assert.deepStrictEqual(s.ui.opened, ['https://mcp.example.com/token', 'https://login.example.com/device']);
  t.set('mail', { prompt: { text: 'Enter code: WXYZ-9876', url: '', code: 'WXYZ-9876' } });
  await panel.receive({ type: 'copyAndOpen', id: 'mail' });
  assert.deepStrictEqual([s.ui.clipboard.length, s.ui.opened.length], [2, 2], 'a code alone: copied, nothing opened');
  await panel.receive({ type: 'replace', id: 'tickets' });
  assert.deepStrictEqual(t.calls.pop(), ['replaceRegistration', 'tickets']);
  await panel.receive({ type: 'connect', id: 'nope' });   // a stale page: nothing happens, nothing thrown
  // a download that needs GitHub's sign-in: the row's button runs Agentic Works: Sign In to GitHub, and only then
  await panel.receive({ type: 'githubSignIn', id: 'mail' });
  assert.strictEqual(s.gh.calls.length, 0, 'no action on the row: nothing');
  t.set('mail', { state: 'notConnected', reason: 'Sign in to GitHub first.', action: 'githubSignIn' });
  assert.notStrictEqual(await within(panel.receive({ type: 'githubSignIn', id: 'mail' }), 200), 'timed out', 'the page is not held while GitHub waits');
  await settle();
  assert.deepStrictEqual(s.gh.calls.map((c) => c.args), [STATUS_ARGS, LOGIN_ARGS], 'GitHub\'s sign-in, with no terminal');
  assert.deepStrictEqual(s.ui.terminals || [], []);
  await s.extension.deactivate();
});

test('a command sign-in runs in a terminal named after the server, argv shell-quoted, and its closed promise follows the terminal', async () => {
  const s = await toolsSetup();
  await s.run('agenticWorks.connectTools');
  const [t] = s.fakes.made;
  await s.ui.panels[0].receive({ type: 'connect', id: 'tickets' });
  const listeners = s.ui.closeListeners();
  const handle = t.runInTerminal(['/opt/t/login', '--site', "it's here", 'plain-arg_1.2']);
  assert.strictEqual(s.ui.terminals.length, 1);
  const [term] = s.ui.terminals;
  assert.strictEqual(term.name, 'Example Tickets');
  assert.ok(term.shown);
  assert.deepStrictEqual(term.sent, ["/opt/t/login --site 'it'\\''s here' plain-arg_1.2 && exit"]);
  let closed = false;
  handle.closed.then(() => { closed = true; });
  s.ui.closeTerminal({ name: 'another' });
  await tick();
  assert.strictEqual(closed, false, 'another terminal closing does nothing');
  s.ui.closeTerminal(term);
  await tick();
  assert.strictEqual(closed, true);
  assert.strictEqual(s.ui.closeListeners(), listeners, 'the listener is disposed');
  await s.extension.deactivate();
});

test('a command sign-in that exits with an error resolves failed with its code; a retry replaces its terminal', async () => {
  const s = await toolsSetup();
  await s.run('agenticWorks.connectTools');
  const [t] = s.fakes.made;
  await s.ui.panels[0].receive({ type: 'connect', id: 'tickets' });
  const handle = t.runInTerminal(['/opt/t/login']);
  const [term] = s.ui.terminals;
  let failed;
  handle.failed.then((code) => { failed = code; });
  s.ui.endExecution({ name: 'another' }, 1);
  s.ui.endExecution(term, 0);
  s.ui.endExecution(term, undefined);
  await tick();
  assert.strictEqual(failed, undefined, 'another terminal, a success, or an unknown code: not a failure');
  s.ui.endExecution(term, 3);
  await tick();
  assert.strictEqual(failed, 3);
  assert.strictEqual(term.disposed, false, 'left open, to be read');
  t.runInTerminal(['/opt/t/login']);
  assert.strictEqual(s.ui.terminals.length, 2);
  assert.strictEqual(term.disposed, true, 'the failed terminal goes when the sign-in is tried again');
  s.ui.closeTerminal(term);
  s.ui.closeTerminal(s.ui.terminals[1]);
  await tick();
  assert.strictEqual(s.ui.endListeners(), 0, 'its listeners are disposed with the terminal');
  await s.extension.deactivate();
});

test('a command sign-in gets the address the email step saved in email.env, in its terminal\'s environment only', async () => {
  const company = { ...EXAMPLE, email: { domain: 'example.com', env: 'EXAMPLE_EMAIL' } };
  for (const [saved, want] of [
    [{ 'agenticWorks.email': 'me.name@example.com' }, { EXAMPLE_EMAIL: 'me.name@example.com' }],
    [{ 'agenticWorks.email': 'me@other.com' }, undefined],
    [{}, undefined],
  ]) {
    const s = await toolsSetup(company, {}, saved);
    await s.run('agenticWorks.connectTools');
    const [t] = s.fakes.made;
    await s.ui.panels[0].receive({ type: 'connect', id: 'tickets' });
    t.runInTerminal(['/opt/t/login']);
    const [term] = s.ui.terminals;
    assert.deepStrictEqual(term.env, want, JSON.stringify(saved));
    assert.deepStrictEqual(term.sent, ['/opt/t/login && exit'], 'never on the command line');
    assert.ok(!s.ui.out.some((l) => l.includes('me.name@example.com')));
    await s.extension.deactivate();
  }
  // no email.env: nothing passed
  const s = await toolsSetup({ ...EXAMPLE, email: { domain: 'example.com' } }, {}, { 'agenticWorks.email': 'me.name@example.com' });
  await s.run('agenticWorks.connectTools');
  await s.ui.panels[0].receive({ type: 'connect', id: 'tickets' });
  s.fakes.made[0].runInTerminal(['/opt/t/login']);
  assert.strictEqual(s.ui.terminals[0].env, undefined);
  await s.extension.deactivate();
});

test('no company tools: Agentic Works: Connect Your Tools says so and opens nothing', async () => {
  for (const company of [null, { ...EXAMPLE, mcpServers: [] }]) {
    const s = await toolsSetup(company);
    await s.run('agenticWorks.connectTools');
    assert.deepStrictEqual(s.ui.panels, []);
    assert.deepStrictEqual(s.ui.infos, ['Your company file lists no tools.']);
    assert.deepStrictEqual(s.fakes.made, []);
    await s.extension.deactivate();
  }
});

test('agenticWorks.teamsSignIn runs the tools row whose doneWhen file is teams.signIn.tokenFile, else chirp.signIn', async () => {
  let s = await toolsSetup(EXAMPLE, { 'teams.signIn.tokenFile': '~/.example-token.json' });
  await s.run('agenticWorks.teamsSignIn');
  assert.strictEqual(s.ui.panels.length, 1, 'the panel opens');
  const [t] = s.fakes.made;
  assert.deepStrictEqual(t.calls, [['checkAll'], ['connectMcpTool', 'mail', 'function']], 'checked, then the mail row signs in');
  assert.deepStrictEqual(s.signIns, [], 'not chirp.signIn');
  await s.extension.deactivate();

  s = await toolsSetup(EXAMPLE, { 'teams.signIn.tokenFile': '~/.example-token.json' });
  await s.run('agenticWorks.connectTools');
  s.fakes.made[0].set('mail', { state: 'connected' });
  await s.run('agenticWorks.teamsSignIn');
  assert.deepStrictEqual(s.fakes.made[0].calls, [['checkAll']], 'already connected: shown, not signed in again');
  assert.deepStrictEqual(s.signIns, []);
  await s.extension.deactivate();

  for (const [company, config, why] of [
    [null, { 'teams.signIn.tokenFile': '~/.example-token.json' }, 'no company file'],
    [EXAMPLE, {}, 'no token file set'],
    [EXAMPLE, { 'teams.signIn.tokenFile': '~/.other-token.json' }, 'a token file no row writes'],
  ]) {
    s = await toolsSetup(company, config);
    await s.run('agenticWorks.teamsSignIn');
    assert.deepStrictEqual(s.signIns, ['chirp'], why);
    assert.deepStrictEqual(s.ui.panels, [], why);
    await s.extension.deactivate();
  }
});

// A company file whose acme365 row (an mcpTool) writes the token file teams.signIn.tokenFile names, as Teams' own sign-in does
const ACME_TOKEN = '/home/lee/.acme-365-token.json';
const ACME = { ...EXAMPLE, name: 'Acme Works', teams: { codeCommand: ['/opt/acme/code-page'] },
  mcpServers: [{ ...EXAMPLE.mcpServers[1], id: 'acme365', name: 'Acme 365', connect: { ...EXAMPLE.mcpServers[1].connect, doneWhen: { file: ACME_TOKEN } } }] };
const ACME_CONFIG = { 'teams.signIn.tokenFile': ACME_TOKEN };

test('teamsSignIn with force signs in a connected row again', async () => {
  const s = await toolsSetup(ACME, ACME_CONFIG);
  await s.run('agenticWorks.connectTools');
  const [t] = s.fakes.made;
  t.set('acme365', { state: 'connected' });
  t.calls.length = 0;
  await s.run('agenticWorks.teamsSignIn', { force: true });
  assert.deepStrictEqual(t.calls, [['connectMcpTool', 'acme365', 'function']], "the row's login tool is called");
  assert.deepStrictEqual(s.signIns, []);
  await s.extension.deactivate();
});

test('without force, a connected row is left alone', async () => {
  const s = await toolsSetup(ACME, ACME_CONFIG);
  await s.run('agenticWorks.connectTools');
  const [t] = s.fakes.made;
  t.set('acme365', { state: 'connected' });
  t.calls.length = 0;
  await s.run('agenticWorks.teamsSignIn');
  await s.run('agenticWorks.teamsSignIn', { force: 'yes' });   // only true is force
  assert.deepStrictEqual(t.calls, []);
  assert.deepStrictEqual(s.signIns, []);
  await s.extension.deactivate();
});

test('with force and no tools row for the file, it falls back to chirp.signIn, once', async () => {
  const s = await toolsSetup(ACME, { 'teams.signIn.tokenFile': '/home/lee/.other-token.json' });
  await s.run('agenticWorks.teamsSignIn', { force: true });
  assert.deepStrictEqual(s.signIns, ['chirp']);
  assert.deepStrictEqual(s.ui.panels, []);
  await s.extension.deactivate();
});

test('toolSignIn with reveal brings that page forward, in place of Get started', async () => {
  const s = await toolsSetup(ACME, ACME_CONFIG);
  let revealed = 0;
  const calls = [];
  await s.agenticWorks.openTools();
  s.fakes.made[0].connectMcpTool = async (id, opts) => { calls.push(opts.onPrompt); return {}; };
  await s.agenticWorks.toolSignIn('teams', 'chirp.signIn', { panel: false, reveal: () => { revealed++; } });
  calls[0]();
  assert.strictEqual(revealed, 1);
  await s.extension.deactivate();
});

test('the GitHub sign-in refreshes Repos as well as Pull Requests', async () => {
  for (const reposRuns of [true, false]) {
    const { ui, extension, base, root } = setup({});
    if (reposRuns) {
      const dir = path.join(root, 'parts', 'repos');
      fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'part.json'), JSON.stringify({ id: 'repos', title: 'Repos', entry: 'src/extension.js', needs: [] }));
      fs.writeFileSync(path.join(dir, 'src', 'extension.js'), 'module.exports = { activate() {}, deactivate() {} };\n');
    }
    const gh = ghWith();
    await (await activate(extension, base, { ghLogins: async () => [], spawnGh: gh.spawn })).firstStarted;
    const executed = [];
    for (const id of ['kestrel.refresh', 'gannet.refresh']) ui.commands[id] = () => { executed.push(id); };
    const command = ui.vscode.commands.executeCommand('agenticWorks.githubSignIn');
    await settle();
    gh.signsIn('lee');
    await within(command);
    assert.deepStrictEqual(executed, reposRuns ? ['kestrel.refresh', 'gannet.refresh'] : ['kestrel.refresh'], `Repos ${reposRuns ? 'runs' : 'is off'}`);
    await extension.deactivate();
  }
});

// teams.timeOff (note 314): the company's program for days off, for the Teams part's calendar
test("the company's program for days off is offered to the parts, with the email step's environment, and stops with Agentic Works", async () => {
  const made = [], asked = []; let disposed = 0, use = null;
  const makeTimeOff = (o) => { made.push(o); return { name: o.name, ask: async (q) => { asked.push(q); return { ok: true }; }, dispose: () => { disposed++; } }; };
  const start = async (teams) => {
    const env = withCompanyFile({ ...EXAMPLE, name: 'Acme Works', email: { domain: 'example.com', env: 'EXAMPLE_EMAIL' }, teams });
    fake.parts.teams = { activate: (c) => { use = c.services.use('timeOff'); } };
    const state = { 'agenticWorks.firstStart.done': true, 'agenticWorks.getStarted.done': everyStepDone(EXAMPLE), 'agenticWorks.email': 'ann@example.com' };
    env.base.globalState = { get: (k) => state[k], update: async () => {} };
    const aw = await env.extension.start(env.base, { ghLogins: async () => [], makeTimeOff }); await aw.ready;
    return env;
  };
  const env = await start({ timeOff: { name: 'Acme HR', command: ['/opt/acme/hr', 'time-off'] } });
  assert.deepStrictEqual([made.length, made[0].name, made[0].command, use.value.name], [1, 'Acme HR', ['/opt/acme/hr', 'time-off'], 'Acme HR']);
  const given = made[0].env(); assert.deepStrictEqual([given.EXAMPLE_EMAIL, given.PATH], ['ann@example.com', process.env.PATH], 'on top of what any program gets');
  made[0].log('Acme HR, list: no answer'); assert.ok(env.ui.out.some((l) => l.endsWith('Acme HR, list: no answer')), 'its failures are in the log');
  assert.deepStrictEqual([await use.value.ask({ ask: 'kept' }), asked], [{ ok: true }, [{ ask: 'kept' }]]);
  await env.extension.deactivate(); for (const s of env.base.subscriptions) s.dispose();
  assert.strictEqual(disposed, 1);
  const none = await start({ rooms: 'Room-' });
  assert.deepStrictEqual([made.length, use.value], [1, undefined], 'none named, none offered');
  await none.extension.deactivate();
});

// A window whose person is at another computer (note 314): what a program opens here is out of their sight
const ELSEWHERE = { 'in a browser': (v) => { v.env.uiKind = v.UIKind.Web; }, 'over ssh': (v) => { v.env.remoteName = 'ssh-remote'; } };
test("the company's page for days off goes with its program only to a window whose person is at another computer", async () => {
  const page = 'https://hr.example.com/time-off', given = [];
  for (const [where, place] of Object.entries({ here: () => {}, ...ELSEWHERE })) {
    const env = withCompanyFile({ ...COMPANY, teams: { timeOff: { name: 'Acme HR', command: ['/opt/acme/hr'], page } } });
    place(env.ui.vscode);
    fake.parts.teams = { activate: (c) => { const { name, page: p } = c.services.use('timeOff').value; given.push([where, name, p]); } };
    await activate(env.extension, env.base);
    await env.extension.deactivate();
  }
  assert.deepStrictEqual(given, [['here', 'Acme HR', undefined], ['in a browser', 'Acme HR', page], ['over ssh', 'Acme HR', page]]);
});

test("a tool whose sign-in shows a window here isn't offered in a window whose person is at another computer, until it is signed in here", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-screen-')), file = path.join(home, 'signed-in');
  const onScreen = (id, name) => ({ id, name, about: 'days off', register: { type: 'stdio', command: `/opt/acme/${id}-mcp` }, connect: { kind: 'command', command: [`/opt/acme/${id}`, 'login'], doneWhen: { file }, screen: true } });
  const hr = onScreen('hr', 'Acme HR'), pay = onScreen('pay', 'Acme Pay'), others = EXAMPLE.mcpServers.map((s) => s.id);   // `tickets` is a command that isn't signed in either
  const offered = async (place, servers = [hr, ...EXAMPLE.mcpServers, pay]) => {
    const s = await toolsSetup({ ...EXAMPLE, mcpServers: servers }, {}, {}, fakeSpawn(), place);
    const rows = s.agenticWorks.toolsNow().rows().map((r) => r.id);
    assert.deepStrictEqual(s.agenticWorks.getStarted.state().steps.filter((x) => x.tool).map((x) => x.tool), rows, 'Get started has the same');
    await s.extension.deactivate();
    return [rows, s.ui.contexts['agenticWorks.companyTools'], s.ui.out.flatMap((l) => (/(Acme \w+) isn't offered in this window: its sign-in shows a window on this computer, and the person is at another$/.exec(l) || []).slice(1))];
  };
  const all = [['hr', ...others, 'pay'], true, []]; assert.deepStrictEqual(await offered(() => {}), all, 'here');
  for (const [where, place] of Object.entries(ELSEWHERE)) {
    assert.deepStrictEqual(await offered(place), [others, true, ['Acme HR', 'Acme Pay']], `${where}: left out, and the log says so`);
    assert.deepStrictEqual(await offered(place, [hr]), [[], false, ['Acme HR']], `${where}: the company's only tool`);
    const bare = await toolsSetup(null, {}, {}, fakeSpawn(), place); assert.strictEqual(bare.agenticWorks.hasTools(), false, `${where}: with no company file it starts all the same`); await bare.extension.deactivate();
  }
  fs.writeFileSync(file, '');
  for (const [where, place] of Object.entries(ELSEWHERE)) assert.deepStrictEqual(await offered(place), all, `${where}: signed in on this computer`);
  fs.rmSync(home, { recursive: true });
});

// The company's sign-ins kept in VS Code's storage (src/keepSignIns.js, note 140), here a stand-in for the whole of it.
// `made`: what it was made with; `asked`: what was asked of it, with how many parts had started and stopped by then
const SIGN_INS = 'agenticWorks.keepSignIns';
function fakeSignIns({ stop = async () => {}, ...more } = {}) {
  const f = { made: [], asked: [], service: { switchNow: () => null } };
  const count = (what) => fake.calls.filter(([w]) => w === what).length;
  f.note = (what) => { f.asked.push([what, count('activate'), count('deactivate')]); };
  f.keepSignIns = (o) => {
    f.made.push(o);
    f.note('made');
    return { service: f.service, begin: () => f.note('begin'), stop: () => { f.note('stop'); return stop(); },
      settingChanged: (e) => { if (e.affectsConfiguration(SIGN_INS)) f.note('changed'); }, ...more };
  };
  f.start = (env) => env.extension.start(env.base, { ghLogins: async () => [], keepSignIns: f.keepSignIns });
  return f;
}
const ticks = async (n = 20) => { for (let i = 0; i < n; i++) await tick(); };
const signInsOf = (agenticWorks) => agenticWorks.services.use('test', 'signIns').value;   // as a part sees the service

test("the company's sign-ins: their keeper is offered before any part starts, and begins; it goes once it has stopped", async () => {
  const env = withCompanyFile(COMPANY);
  let release, seen, ended = false;
  const f = fakeSignIns({ stop: () => new Promise((resolve) => { release = resolve; }) });
  fake.parts.agents = { activate: (c) => { seen = c.services.use('signIns').value; } };
  const { prototype } = env.extension.AgenticWorks, { startAll } = prototype;
  prototype.startAll = function () { f.note('the parts'); return startAll.call(this); };
  const agenticWorks = f.start(env);
  assert.deepStrictEqual(f.asked, [['made', 0, 0], ['the parts', 0, 0], ['begin', 0, 0]], 'all by the time the start returns');
  await agenticWorks.ready;
  assert.strictEqual(seen, f.service);
  const [{ vscode, context, company, log }] = f.made;
  assert.deepStrictEqual([vscode === env.ui.vscode, context === env.base, company === agenticWorks.company.company], [true, true, true]);
  log('Sign-ins: Jira: its sign-in has been renewed');
  assert.ok(env.ui.out.includes('Sign-ins: Jira: its sign-in has been renewed'));
  // the window closes: it is asked to stop first, and waited for, side by side with the parts
  const closing = env.extension.deactivate().then(() => { ended = true; });
  await ticks();
  assert.deepStrictEqual(f.asked.slice(3), [['stop', 4, 0]]);
  assert.deepStrictEqual([fake.calls.filter(([what]) => what === 'deactivate').length, ended, signInsOf(agenticWorks)], [4, false, f.service]);
  release();
  await closing;
  assert.strictEqual(signInsOf(agenticWorks), undefined);
});

test("the company's sign-ins: with a company file that is missing or not valid, their keeper is told of none", async () => {
  for (const env of [setup(), withCompanyFile({ name: '' })]) {
    const f = fakeSignIns();
    await f.start(env).ready;
    assert.deepStrictEqual(f.made.map(({ company }) => company), [null]);
    await env.extension.deactivate();
  }
});

test("the company's sign-ins: a change of their switch reaches the keeper once, the user's and the company file's", async () => {
  // the company file's other value is written first, so the start is over when this one is: as with VS Code, which says
  // a moment later that a setting has changed
  const env = withCompanyFile({ ...COMPANY, statusBar: false, keepSignIns: true }), f = fakeSignIns();
  await f.start(env).ready;
  const changes = () => f.asked.filter(([what]) => what === 'changed').length;
  assert.deepStrictEqual([env.ui.config[SIGN_INS], changes()], [true, 1]);
  env.ui.config[SIGN_INS] = false;
  env.ui.changeConfig([SIGN_INS]);
  assert.strictEqual(changes(), 2);
  await env.extension.deactivate();
  env.ui.changeConfig([SIGN_INS]);
  assert.strictEqual(changes(), 2, 'none once Agentic Works has stopped');
});

test("the company's sign-ins: a folder VS Code doesn't trust has no keeper, until it is trusted", async () => {
  const env = withCompanyFile(COMPANY), f = fakeSignIns();
  env.ui.distrust();
  env.extension.activate(env.base, { ghLogins: async () => [], keepSignIns: f.keepSignIns });
  await ticks();
  assert.deepStrictEqual(f.made, []);
  env.ui.grantTrust();
  env.ui.changeExtensions();
  await ticks();
  assert.strictEqual(f.made.length, 1);
  await env.extension.deactivate();
});

test("the company's sign-ins: a keeper that can't be made is one line in the log, and the parts start; so they do with none", async () => {
  const make = { 'one that fails': () => { throw new Error('no home folder'); }, none: () => null };
  for (const [name, keepSignIns] of Object.entries(make)) {
    const env = withCompanyFile(COMPANY);
    const agenticWorks = await activate(env.extension, env.base, { ghLogins: async () => [], keepSignIns });
    assert.deepStrictEqual([activated().length, agenticWorks.signIns, signInsOf(agenticWorks)], [4, null, undefined], name);
    env.ui.changeConfig([SIGN_INS]);
    await env.extension.deactivate();
    assert.deepStrictEqual(env.ui.out.filter((l) => /sign-ins/i.test(l)), name === 'none' ? [] : ["Sign-ins: they can't be kept in VS Code now: no home folder"]);
  }
});

test("the company's sign-ins: a keeper that fails later is logged, and stops neither the parts nor the window", async () => {
  const fail = () => { throw new SyntaxError('"long-1" is not valid JSON'); };   // it quotes what it has read
  const noRoom = async () => { throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }); };
  for (const [stop, how] of [[fail, 'SyntaxError'], [noRoom, 'ENOSPC']]) {
    const env = withCompanyFile(COMPANY), f = fakeSignIns({ begin: fail, settingChanged: fail, stop });
    const agenticWorks = f.start(env);
    await agenticWorks.ready;
    assert.strictEqual(activated().length, 4);
    await setEnabled(env.ui, 'teams', false);
    assert.strictEqual(agenticWorks.state('teams'), 'off', "a part's own switch still counts");
    await env.extension.deactivate();
    assert.deepStrictEqual([fake.calls.filter(([what]) => what === 'deactivate').length, signInsOf(agenticWorks)], [4, undefined]);
    assert.deepStrictEqual(env.ui.out.filter((l) => l.startsWith('Sign-ins: ')),
      ['Sign-ins: begin failed (SyntaxError)', 'Sign-ins: settingChanged failed (SyntaxError)', `Sign-ins: stop failed (${how})`]);
  }
});

// As VS Code ends an extension: it calls deactivate, and disposes of the extension's subscriptions right after, the
// output channel among them, whatever deactivate still waits for. `how`: how deactivate has ended by now
function quit(env) {
  const q = { how: 'open' };
  q.ended = env.extension.deactivate().then(() => { q.how = 'resolved'; }, (err) => { q.how = `rejected: ${err.message}`; });
  for (const d of env.base.subscriptions) d.dispose();
  return q;
}

test("the company's sign-ins: a part that fails as VS Code quits ends neither the wait for their keeper nor the other parts' stops", async () => {
  const env = withCompanyFile(COMPANY), stopped = [];
  let release;
  const f = fakeSignIns({ stop: () => new Promise((resolve) => { release = resolve; }) });
  await f.start(env).ready;
  fake.parts.agents = { deactivate: () => { throw new Error('its server has gone'); } };
  for (const id of ['jira', 'pullRequests', 'teams']) fake.parts[id] = { deactivate: async () => { await ticks(5); stopped.push(id); } };
  const q = quit(env);
  await ticks();
  assert.deepStrictEqual([q.how, stopped], ['open', ['jira', 'pullRequests', 'teams']]);
  release();
  await q.ended;
  assert.strictEqual(q.how, 'resolved');
});

test("the company's sign-ins: a keeper whose stop fails as VS Code quits doesn't end the wait for the parts", async () => {
  const env = withCompanyFile(COMPANY), stopped = [];
  const f = fakeSignIns({ stop: async () => { throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }); } });
  const agenticWorks = f.start(env);
  await agenticWorks.ready;
  for (const id of activated()) fake.parts[id] = { deactivate: async () => { await ticks(5); stopped.push(id); } };
  const q = quit(env);
  await q.ended;
  assert.deepStrictEqual([q.how, stopped, signInsOf(agenticWorks)], ['resolved', ['agents', 'jira', 'pullRequests', 'teams'], undefined]);
});

test("the company's sign-ins: under AGENTIC_WORKS_TEST_HARNESS_STRICT_GH none are kept but by a test's own; without it, the real keeper is made", () => {
  const { extension, base } = setup();
  const output = { appendLine: () => {} }, { createKeepSignIns } = require('../src/keepSignIns');
  try {
    delete process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH;
    assert.strictEqual(new extension.AgenticWorks(base, [], output).keepSignIns, createKeepSignIns);
  } finally {
    process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH = '1';
  }
  const fenced = new extension.AgenticWorks(base, [], output, { ghLogins: async () => [] }).keepSignIns;
  assert.deepStrictEqual([fenced === createKeepSignIns, fenced({})], [false, null]);
});

test("a shared Teams row's Copy code & open runs the company's code helper", async () => {
  const started = [];
  const stops = [];
  const startCodeCommand = (argv, { env }) => { started.push({ argv, code: env.AGENTIC_WORKS_DEVICE_CODE }); return { done: new Promise(() => {}), stop: () => stops.push(argv) }; };
  const env = withCompanyFile(ACME);
  Object.assign(env.ui.config, ACME_CONFIG);
  const state = { 'agenticWorks.firstStart.done': true, 'agenticWorks.getStarted.done': everyStepDone(ACME) };
  env.base.globalState = { get: (k) => state[k], update: async () => {} };
  const fakes = fakeTools();
  const aw = await env.extension.start(env.base, { makeTools: fakes.makeTools, ghLogins: async () => [], spawnGh: fakeSpawn().spawn, startCodeCommand });
  await aw.ready;
  await aw.firstStarted;
  await env.ui.vscode.commands.executeCommand('agenticWorks.connectTools');
  const [t] = fakes.made;
  const prompt = { text: 'Open https://microsoft.com/devicelogin, code K7Q4M2XP', code: 'K7Q4M2XP', url: 'https://microsoft.com/devicelogin' };
  t.set('acme365', { state: 'connecting', prompt });
  await env.ui.panels[0].receive({ type: 'copyAndOpen', id: 'acme365' });
  assert.deepStrictEqual(started, [{ argv: ['/opt/acme/code-page', 'https://microsoft.com/devicelogin'], code: 'K7Q4M2XP' }]);
  assert.deepStrictEqual(env.ui.clipboard, ['K7Q4M2XP']);
  assert.deepStrictEqual(env.ui.opened || [], [], 'the helper opens the page, not the browser');
  await env.ui.panels[0].receive({ type: 'copyAndOpen', id: 'acme365' });
  assert.strictEqual(started.length, 1, 'one helper for one code');
  assert.deepStrictEqual(stops, []);
  t.set('acme365', { state: 'connected', prompt: null });
  assert.strictEqual(stops.length, 1, 'stopped when the row leaves connecting');
  await env.extension.deactivate();
});

test('agenticWorks.jiraSignIn likewise, with jira.signIn.tokenFile, else jay.signIn', async () => {
  let s = await toolsSetup(EXAMPLE, { 'jira.signIn.tokenFile': '~/.t/credentials.json' });
  await s.run('agenticWorks.jiraSignIn');
  assert.deepStrictEqual(s.fakes.made[0].calls, [['checkAll'], ['connectCommand', 'tickets']]);
  assert.deepStrictEqual(s.signIns, []);
  await s.extension.deactivate();
  s = await toolsSetup(null, { 'jira.signIn.tokenFile': '~/.t/credentials.json' });
  await s.run('agenticWorks.jiraSignIn');
  assert.deepStrictEqual(s.signIns, ['jay']);
  await s.extension.deactivate();
});

test("Agentic Works notes a part's setContext for a watched key, and puts VS Code's executeCommand back when it stops", async () => {
  const { ui, extension, base } = setup();
  const own = ui.vscode.commands.executeCommand;
  fake.parts.teams = { activate: () => require('vscode').commands.executeCommand('setContext', 'chirp.signedIn', true) };
  const agenticWorks = await activate(extension, base);
  assert.strictEqual(agenticWorks.contexts.get('chirp.signedIn'), true);
  assert.strictEqual(ui.contexts['chirp.signedIn'], true, 'and it still reached VS Code');
  await extension.deactivate();
  assert.strictEqual(ui.vscode.commands.executeCommand, own, "the stub's own is back");
});

test('agenticWorks.toolsNotNow is registered and does nothing', async () => {
  const s = await toolsSetup();
  const made = s.fakes.made.length;   // the window-start pass may have made one
  await s.run('agenticWorks.toolsNotNow');
  assert.deepStrictEqual([s.ui.panels.length, s.fakes.made.length, s.fakes.made.flatMap((t) => t.calls)], [0, made, []]);
  await s.extension.deactivate();
});

// The company's file from a location (src/companySource.js, note 822): read at activation, before the company file and
// the parts, for at most its wait; past that the start goes on with the copy there is.
async function withCompanyHome(fn) {
  const saved = process.env.HOME;
  process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-loader-company-'));
  temps.push(process.env.HOME);
  try {
    return await fn(process.env.HOME);
  } finally {
    process.env.HOME = saved;
  }
}
const companyArchive = (version) => require('../src/companyArchive').pack([{ name: 'company.json', data: Buffer.from(JSON.stringify({ name: 'Acme', version })) }]);

test("the company's location is read before the parts start", () => withCompanyHome(async (home) => {
  const archive = path.join(home, 'acme.agenticworks');
  fs.writeFileSync(archive, companyArchive(3));
  const { extension, base } = setup({ 'agenticWorks.companySource': archive });
  delete process.env.AGENTIC_WORKS_COMPANY_FILE;
  const { companyFile, readCompany } = require('../src/company');
  let seen = null;
  fake.parts.agents = { activate: () => { seen = readCompany(companyFile()); } };
  const p = extension.activate(base, { ghLogins: async () => [] });
  assert.ok(p && typeof p.then === 'function', 'activate waits for the location');
  assert.strictEqual(await p, undefined, 'and still hands VS Code nothing');
  for (let i = 0; i < 50 && !activated().includes('agents'); i++) await tick();
  assert.strictEqual(seen && seen.ok && seen.company.version, 3, 'the parts start with the copy taken');
  await extension.deactivate();
}));

test('a location that answers late: the start goes on with the copy there is', () => withCompanyHome(async () => {
  let release;
  const fetch = () => new Promise((resolve) => { release = resolve; });
  const { extension, base } = setup({ 'agenticWorks.companySource': 'https://files.example.com/acme.agenticworks' });
  const r = await within(extension.activate(base, { ghLogins: async () => [], fetch, companyWait: 20 }), 2000);
  assert.notStrictEqual(r, 'timed out');
  for (let i = 0; i < 50 && activated().length < 4; i++) await tick();
  assert.deepStrictEqual(activated(), ['agents', 'jira', 'pullRequests', 'teams']);
  release(new Response('nope', { status: 500 }));
  await extension.deactivate();
}));

test('a window closed while the location is read starts nothing', () => withCompanyHome(async () => {
  let release;
  const fetch = () => new Promise((resolve) => { release = resolve; });
  const { extension, base } = setup({ 'agenticWorks.companySource': 'https://files.example.com/acme.agenticworks' });
  const p = extension.activate(base, { ghLogins: async () => [], fetch, companyWait: 200 });
  await tick();
  await extension.deactivate();
  release(new Response('nope', { status: 500 }));
  await p;
  for (let i = 0; i < 20; i++) await tick();
  assert.deepStrictEqual(activated(), [], 'no part started');
  assert.strictEqual(base.subscriptions.length, 1, 'nothing registered but the output channel');
}));

test("the company's location answering late: the version it brings is kept for the Connections page", async () => {
  for (const [had, brought] of [[null, 4], [2, 3]]) {
    const { extension, base } = setup();
    if (had !== null) fs.writeFileSync(process.env.AGENTIC_WORKS_COMPANY_FILE, JSON.stringify({ name: 'Acme', version: had }));
    let finish;
    const companySyncDone = new Promise((resolve) => { finish = resolve; });
    const agenticWorks = await activate(extension, base, { ghLogins: async () => [], companySync: { state: 'pending', reason: 'not yet' }, companySyncDone });
    assert.strictEqual(agenticWorks.companySync.version, had);
    finish({ state: 'updated', version: brought });
    await tick(); await tick();
    assert.deepStrictEqual([agenticWorks.companySync.state, agenticWorks.companySync.version], ['updated', brought]);
    await extension.deactivate();
  }
});

test("the company's location at this start, kept for the Connections page", async () => {
  const { extension, base } = setup({ 'agenticWorks.companyVersion': ' >=3 ' });
  fs.writeFileSync(process.env.AGENTIC_WORKS_COMPANY_FILE, JSON.stringify({ name: 'Acme', version: 2 }));
  let finish;
  const companySyncDone = new Promise((resolve) => { finish = resolve; });
  const agenticWorks = await activate(extension, base, { ghLogins: async () => [], companySync: { state: 'pending', reason: 'not yet' }, companySyncDone });
  assert.deepStrictEqual(agenticWorks.companySync, { state: 'pending', version: 2, reason: 'not yet', required: '>=3' });
  finish({ state: 'updated', version: 4 });
  await tick(); await tick();
  assert.deepStrictEqual(agenticWorks.companySync, { state: 'updated', version: 4, reason: 'version 4 was taken after this start: parts read it as they next look, all of it from the next start', required: '>=3' });
  await extension.deactivate();
  const none = setup();
  const plain = await activate(none.extension, none.base);
  assert.deepStrictEqual(plain.companySync, { state: 'none', version: null, reason: '', required: '' });
  await none.extension.deactivate();
});

// A location's reasons go to the output channel without a web address's query and fragment (they may carry a key).
test("the company's location: a reason in the output channel has no query or fragment", async () => {
  const at = 'https://files.example.com/acme.agenticworks';
  const { ui, extension, base } = setup();
  let finish;
  const companySyncDone = new Promise((resolve) => { finish = resolve; });
  await activate(extension, base, { ghLogins: async () => [], companySync: { state: 'unreachable',
    reason: `the file at ${at}?sig=s3cr3t#frag could not be read: ${at}?sig=s3cr3t` }, companySyncDone });
  const pending = setup();
  let finishLate;
  const lateDone = new Promise((resolve) => { finishLate = resolve; });
  await activate(pending.extension, pending.base, { ghLogins: async () => [], companySync: { state: 'pending', reason: 'not yet' },
    companySyncDone: lateDone });
  finishLate({ state: 'unreachable', reason: `${at}?token=s3cr3t answered 500` });
  finish({ state: 'none' });
  await tick(); await tick();
  const lines = [...ui.out, ...pending.ui.out].filter((l) => l.includes('files.example.com'));
  assert.strictEqual(lines.length, 2, [...ui.out, ...pending.ui.out].join('\n'));
  for (const l of lines) assert.ok(!l.includes('s3cr3t') && !l.includes('frag'), l);
  assert.ok(lines[0].includes(`${at} could not be read: ${at}`), lines[0]);
  await extension.deactivate();
  await pending.extension.deactivate();
});

// agenticWorks.companySource cleared: the copy taken from it goes at the next start (the link, or the folder put in
// where no link could be made), so company.json is read again; company.d may stay.
test("the company's location cleared: its copy is removed before the company file is read", () => withCompanyHome(async (home) => {
  const base = path.join(home, '.config', 'agentic-works');
  const copy = path.join(base, 'company.d', '3-abc');
  fs.mkdirSync(copy, { recursive: true });
  fs.writeFileSync(path.join(copy, 'company.json'), JSON.stringify({ name: 'Acme', version: 3 }));
  fs.writeFileSync(path.join(base, 'company.json'), JSON.stringify({ name: 'Acme', version: 1 }));
  const link = path.join(base, 'company');
  for (const kind of ['link', 'folder']) {
    if (kind === 'link') fs.symlinkSync(path.join('company.d', '3-abc'), link, 'dir');
    else fs.cpSync(copy, link, { recursive: true });
    const { ui, extension, base: ctx } = setup({ 'agenticWorks.companySource': '' });
    delete process.env.AGENTIC_WORKS_COMPANY_FILE;
    const r = await activate(extension, ctx);
    assert.strictEqual(fs.existsSync(link) || (() => { try { fs.lstatSync(link); return true; } catch { return false; } })(), false, kind);
    assert.ok(fs.existsSync(path.join(copy, 'company.json')), `${kind}: company.d stays`);
    assert.strictEqual(r.company.ok && r.company.company.version, 1, `${kind}: company.json is read again`);
    const said = ui.out.filter((l) => l.includes('agenticWorks.companySource'));
    assert.strictEqual(said.length, 1, ui.out.join('\n'));
    await extension.deactivate();
  }
  // nothing there: nothing said
  const { ui, extension, base: ctx } = setup();
  delete process.env.AGENTIC_WORKS_COMPANY_FILE;
  await activate(extension, ctx);
  assert.ok(!ui.out.some((l) => l.includes('agenticWorks.companySource')), ui.out.join('\n'));
  await extension.deactivate();
}));

// Agentic Works' default for the status bar is off (what its installer writes), not VS Code's on: with no company
// file, turning it on is the person's change, and Publish carries it.
test('the status bar turned on with no company file is recorded as the person\'s', async () => {
  const { ui, extension, base } = setup();
  const agenticWorks = await activate(extension, base);
  ui.config['workbench.statusBar.visible'] = true;
  ui.inspect['workbench.statusBar.visible'] = { defaultValue: true, globalValue: true };
  ui.changeConfig(['workbench.statusBar.visible']);
  assert.deepStrictEqual(recordOf(agenticWorks).chosen, { 'workbench.statusBar.visible': true });
  // and off again follows Agentic Works' default: no choice
  ui.config['workbench.statusBar.visible'] = false;
  ui.inspect['workbench.statusBar.visible'] = { defaultValue: true, globalValue: false };
  ui.changeConfig(['workbench.statusBar.visible']);
  assert.deepStrictEqual(recordOf(agenticWorks).chosen, {});
  await extension.deactivate();
});

// What the person changed is an install's own (note 822). Every VS Code of a home shared one record before: a part turned
// off in one, such as the one opened in a browser, counted as the person's change in the others too, though it was on
// there, and Publish would have turned it off for a whole company.
test("a part turned off in one VS Code is no change in another of the same home", async () => {
  const one = setup();
  const other = setup();
  const off = await activate(one.extension, one.base);
  const on = await activate(other.extension, other.base);
  await setEnabled(one.ui, 'teams', false);
  assert.deepStrictEqual(recordOf(off).chosen, { 'agenticWorks.teams.enabled': false });
  await setEnabled(other.ui, 'jira', false);
  assert.deepStrictEqual(recordOf(on).chosen, { 'agenticWorks.jira.enabled': false });
  assert.deepStrictEqual(recordOf(off).chosen, { 'agenticWorks.teams.enabled': false });
  assert.strictEqual(fs.existsSync(sharedFiles().choices), false, 'the shared one is not made again');
  await one.extension.deactivate();
  await other.extension.deactivate();
});

test('two parts turned off at once are both recorded', async () => {
  const TEAMS = 'agenticWorks.teams.enabled', JIRA = 'agenticWorks.jira.enabled';
  const { ui, extension, base } = setup();
  const agenticWorks = await activate(extension, base);
  Object.assign(ui.config, { [TEAMS]: false, [JIRA]: false });
  ui.changeConfig([TEAMS, JIRA]);   // one event, as when the settings file is saved by hand
  assert.deepStrictEqual(recordOf(agenticWorks).chosen, { [JIRA]: false, [TEAMS]: false });
  await extension.deactivate();
});

// A VS Code with settings of its own, in a User folder of its own. `open` starts a window of it, with the company file
// saying `parts`; given another globalState, another browser's on the same settings. `turn` is the person's change, as VS
// Code keeps it: a part is on by default, and one turned on is taken out of the settings file
function vsCode() {
  const settings = {}, own = memento();
  const user = path.join(fs.mkdtempSync(path.join(process.env.HOME, 'code-')), 'User');
  const open = async (parts, globalState = own) => {
    const { ui, extension, base } = withCompanyFile({ ...COMPANY, parts });
    ui.config = settings;
    ui.inspect = new Proxy({}, { get: (_, key) => ({ defaultValue: true, globalValue: settings[key] }), deleteProperty: () => true });
    base.globalState = globalState;
    base.globalStorageUri = ui.vscode.Uri.file(path.join(user, 'globalStorage', 'agenticworks.agentic-works'));
    const agenticWorks = await activate(extension, base);
    await agenticWorks.companyApplied;
    const turn = async (id, on) => {
      const key = `agenticWorks.${id}.enabled`;
      if (on) delete settings[key]; else settings[key] = false;
      ui.changeConfig([key]);
      for (let i = 0; i < 5; i++) await tick();
    };
    return { agenticWorks, turn, close: () => extension.deactivate() };
  };
  return { settings, open };
}

// A record is about the settings of its own VS Code, which it names by the User folder: in another, where Teams was never
// set and so is on, the person's turning it back on is no change of theirs
test("a part turned on against the company in one VS Code is no change in another", () => withCompanyHome(async () => {
  const TEAMS = 'agenticWorks.teams.enabled';
  const one = vsCode(), other = vsCode();
  let w = await one.open({ teams: false });
  assert.deepStrictEqual(one.settings, { [TEAMS]: false });
  await w.turn('teams', true);
  await w.close();
  w = await other.open({ teams: false });
  assert.deepStrictEqual([other.settings, recordOf(w.agenticWorks)], [{ [TEAMS]: false }, { chosen: {}, written: { [TEAMS]: false } }]);
  assert.strictEqual(readChoices(w.agenticWorks.install.choices).userDir, w.agenticWorks.install.userDir);
  await w.close();
  // ... while in another browser on the first one's settings it is
  w = await one.open({ teams: false }, memento());
  assert.deepStrictEqual([one.settings, recordOf(w.agenticWorks)], [{}, { chosen: { [TEAMS]: true }, written: {} }]);
  await w.close();
}));

// Of the records that have a value, one of the same settings says whose it is, however late another VS Code's was changed:
// that one may still have as written what the company said before
test("a later change in another VS Code doesn't undo the person's in this one", () => withCompanyHome(async () => {
  const TEAMS = 'agenticWorks.teams.enabled', JIRA = 'agenticWorks.jira.enabled';
  const server = vsCode(), desktop = vsCode();
  const d = await desktop.open({ teams: false });   // open all the while: the company's newer file comes at its next start
  let w = await server.open({ teams: false });
  await w.close();
  w = await server.open({ teams: true });
  assert.deepStrictEqual(server.settings, { [TEAMS]: true });
  await w.turn('teams', false);
  await w.close();
  await d.turn('jira', false);
  fs.utimesSync(w.agenticWorks.install.choices, 1000, 1000);
  fs.utimesSync(d.agenticWorks.install.choices, 2000, 2000);
  assert.deepStrictEqual(recordOf(d.agenticWorks), { chosen: { [JIRA]: false }, written: { [TEAMS]: false } });
  w = await server.open({ teams: true }, memento());   // another browser
  assert.deepStrictEqual([server.settings, recordOf(w.agenticWorks).chosen], [{ [TEAMS]: false }, { [TEAMS]: false }]);
  await w.close();
  await d.close();
}));

// Installs can share their settings: every browser on one code-server, a profile that uses the default one's. Each keeps a
// record of its own, and one that was closed as the person changed a setting must not undo it for them all
test('a part turned off in one browser stays off when another opens the same settings', () => withCompanyHome(async () => {
  const TEAMS = 'agenticWorks.teams.enabled', JIRA = 'agenticWorks.jira.enabled';
  const settings = { [TEAMS]: true, [JIRA]: true };   // the server's
  const open = async (globalState) => {
    const env = withCompanyFile({ ...COMPANY, parts: { teams: true, jira: true } });
    env.ui.config = settings;
    env.base.globalState = globalState;
    const agenticWorks = await activate(env.extension, env.base);
    await agenticWorks.companyApplied;
    return { ...env, agenticWorks };
  };
  const laptop = memento(), desktop = memento();
  const first = await open(laptop);
  await setEnabled(first.ui, 'teams', false);
  await first.extension.deactivate();
  const second = await open(desktop);
  assert.deepStrictEqual([settings, recordOf(second.agenticWorks).chosen], [{ [TEAMS]: false, [JIRA]: true }, { [TEAMS]: false }]);
  // ... and so does one turned off there, once the first browser, with a record already, opens again
  await setEnabled(second.ui, 'jira', false);
  await second.extension.deactivate();
  const again = await open(laptop);
  const both = { [TEAMS]: false, [JIRA]: false };
  assert.deepStrictEqual([settings, recordOf(again.agenticWorks).chosen], [both, both]);
  await again.extension.deactivate();
}));

// ... and the company's newer value, which another browser wrote from a file newer than this window's, is nobody's change
test("a newer company value that another browser writes is no change of the person's", () => withCompanyHome(async () => {
  const env = withCompanyFile({ ...COMPANY, parts: { teams: true } });
  env.ui.config['agenticWorks.teams.enabled'] = true;
  const agenticWorks = await activate(env.extension, env.base);
  await agenticWorks.companyApplied;
  fs.writeFileSync(env.file, JSON.stringify({ ...COMPANY, parts: { teams: false } }));
  await setEnabled(env.ui, 'teams', false);
  assert.deepStrictEqual(recordOf(agenticWorks).chosen, {});
  // a file that can't be used for now says nothing: the one this window started with does
  fs.writeFileSync(env.file, '{nope');
  await setEnabled(env.ui, 'teams', true);
  assert.deepStrictEqual(recordOf(agenticWorks).chosen, {});
  await setEnabled(env.ui, 'teams', false);
  assert.deepStrictEqual(recordOf(agenticWorks).chosen, { 'agenticWorks.teams.enabled': false });
  await env.extension.deactivate();
}));

// When two records differ, the one changed last says whose a value is: a start that changes nothing leaves the file alone
test('a start that changes nothing leaves the record as it was, its time too', () => withCompanyHome(async () => {
  const globalState = memento(), settings = {};
  const start = async () => {
    const env = withCompanyFile({ ...COMPANY, parts: { teams: false }, activityBar: ['ai'] });
    env.ui.config = settings;
    env.base.globalState = globalState;
    const agenticWorks = await activate(env.extension, env.base, { ghLogins: async () => [], readActivityBar: async () => ({ db: '/a/state.vscdb', bar: ['ai'] }) });
    await agenticWorks.companyApplied;
    await agenticWorks.activityBarApplied;
    await env.extension.deactivate();
    return agenticWorks;
  };
  const said = { chosen: {}, written: { 'agenticWorks.teams.enabled': false, activityBar: ['ai'] } };
  const first = await start();
  assert.deepStrictEqual(recordOf(first), said);
  fs.utimesSync(first.install.choices, 1000, 1000);
  assert.deepStrictEqual(recordOf(await start()), said);
  assert.strictEqual(fs.statSync(first.install.choices).mtimeMs, 1000000);
}));

// The company takes the person's change (they published it) and changes another setting too, whose change event comes as the
// start still goes on. Back to what the company said before, the first is the person's change again
test("a choice the company took, turned back by the person, stays theirs", () => withCompanyHome(async () => {
  const AGENTS = 'agenticWorks.agents.enabled', TEAMS = 'agenticWorks.teams.enabled';
  const globalState = memento(), settings = { [AGENTS]: true, [TEAMS]: true };
  const start = async (parts) => {
    const env = withCompanyFile({ ...COMPANY, parts });
    env.ui.config = settings;
    env.base.globalState = globalState;
    const agenticWorks = await activate(env.extension, env.base);
    await agenticWorks.companyApplied;
    return { ...env, agenticWorks };
  };
  const off = { agents: false, teams: false };
  let w = await start({ agents: true, teams: true });
  await setEnabled(w.ui, 'teams', false);
  await w.extension.deactivate();
  w = await start(off);
  assert.deepStrictEqual(recordOf(w.agenticWorks), { chosen: {}, written: { [AGENTS]: false, [TEAMS]: false } });
  await setEnabled(w.ui, 'teams', true);
  await w.extension.deactivate();
  w = await start(off);
  assert.deepStrictEqual([settings, recordOf(w.agenticWorks).chosen], [{ [AGENTS]: false, [TEAMS]: true }, { [TEAMS]: true }]);
  await w.extension.deactivate();
}));

test('a company value that could not be written is not recorded as written', () => withCompanyHome(async () => {
  const env = withCompanyFile({ ...COMPANY, parts: { teams: false } });
  env.ui.failUpdate = 'the settings file is broken';
  const agenticWorks = await activate(env.extension, env.base);
  await agenticWorks.companyApplied;
  assert.deepStrictEqual(recordOf(agenticWorks), { chosen: {}, written: {} });
  await env.extension.deactivate();
}));

// The record all shared in 1.1.51 to 1.1.54 is read with the others, and left as it is. A change in it is still the
// person's, where the setting has it
test("a change an older version recorded is still the person's", () => withCompanyHome(async () => {
  const TEAMS = 'agenticWorks.teams.enabled', REPOS = 'agenticWorks.repos.enabled', STATUS = 'workbench.statusBar.visible';
  const shared = sharedFiles().choices;
  // the settings as VS Code has them: each is on by default, and one that is on is not in the person's file
  const start = async (globalState, values, company) => {
    const env = company ? withCompanyFile(company) : setup();
    for (const [key, value] of Object.entries(values)) {
      env.ui.config[key] = value;
      env.ui.inspect[key] = { defaultValue: true, globalValue: value ? undefined : value };
    }
    env.base.globalState = globalState;
    const agenticWorks = await activate(env.extension, env.base);
    await agenticWorks.companyApplied;
    const wrote = env.ui.updates.map(([k, v]) => [k, v]);
    await env.extension.deactivate();
    return { ...recordOf(agenticWorks), wrote };
  };
  const on = { ...COMPANY, parts: { repos: true, teams: true } };
  writeChoices(shared, { chosen: { [TEAMS]: false, [REPOS]: false, [STATUS]: true }, written: {} });
  const before = fs.readFileSync(shared, 'utf8');
  // Teams is on here, as the company has it: another VS Code's change. Repos off and the status bar on hold here
  const here = memento();
  const mine = { [REPOS]: false, [STATUS]: true };
  assert.deepStrictEqual(await start(here, { [TEAMS]: true, ...mine }, on), { chosen: mine, written: { [TEAMS]: true }, wrote: [] });
  // Teams turned off here since, under that version put back for a while: any start looks, not the first alone
  assert.deepStrictEqual(await start(here, { [TEAMS]: false, ...mine }, on), { chosen: { [TEAMS]: false, ...mine }, written: { [TEAMS]: true }, wrote: [] });
  // ... with no company file too, for Publish to make one
  assert.deepStrictEqual(await start(memento(), { [TEAMS]: false }, null), { chosen: { [TEAMS]: false }, written: {}, wrote: [] });
  assert.strictEqual(fs.readFileSync(shared, 'utf8'), before, 'left as it was, for a VS Code still on such a version');
  // Teams on, though the company says off, and at the first start the company's file is broken, or gone: the change counts
  // once the file is back
  writeChoices(shared, { chosen: { [TEAMS]: true }, written: {} });
  for (const company of ['{nope', null]) {
    const globalState = memento();
    await start(globalState, { [TEAMS]: true }, company);
    assert.deepStrictEqual(await start(globalState, { [TEAMS]: true }, { ...COMPANY, parts: { teams: false } }), { chosen: { [TEAMS]: true }, written: {}, wrote: [] });
  }
}));

// ... but not its word on the activity bar: that was read wrongly, and was the default profile's whichever the window was
// on, or another VS Code's. The bar as it is at the first start is where this install begins
test("what an older version recorded of the activity bar isn't taken over", () => withCompanyHome(async () => {
  writeChoices(sharedFiles().choices, { chosen: { activityBar: ['email', 'jira'] }, written: { activityBar: ['ai', 'jira'] } });
  const start = async (company) => {
    const env = withCompanyFile(company);
    env.base.globalState = memento({ 'agenticWorks.firstStart.done': true });   // where that version ran
    const spawned = [];
    const agenticWorks = await activate(env.extension, env.base, { ghLogins: async () => [],
      readActivityBar: async ({ userDir }) => ({ db: path.join(userDir, 'globalStorage', 'state.vscdb'), bar: ['email', 'jira'] }),
      spawnActivityBar: (python, args) => { spawned.push(JSON.parse(args[4])); return { pid: 99999997, on: () => {}, unref: () => {} }; } });
    await agenticWorks.activityBarApplied;
    await env.extension.deactivate();
    return { ...recordOf(agenticWorks), spawned };
  };
  assert.deepStrictEqual(await start({ ...COMPANY, activityBar: ['ai', 'explorer'] }),
    { chosen: {}, written: { activityBar: ['ai', 'explorer'] }, spawned: [['ai', 'explorer']] });
  assert.deepStrictEqual(await start(COMPANY), { chosen: {}, written: { activityBar: ['email', 'jira'] }, spawned: [] });
}));

// ... and a helper an older version left waiting for this VS Code to quit is stopped: it would write by that version's
// reading, into the default profile's bar whichever this window is on
if (process.platform !== 'win32' && !spawnSync('python3', ['--version']).error) {
  test('a helper an older version left waiting is stopped at the start', async () => {
    const { lock } = sharedFiles();
    const helper = spawn('python3', ['-I', path.join(src, 'activity-bar.py'), 'apply', path.join(process.env.HOME, 'none.vscdb'), '["ai"]',
      '--after-pid', String(process.ppid), '--lock', lock], { stdio: 'ignore' });
    const ended = new Promise((resolve) => helper.on('exit', (code, signal) => resolve(signal)));
    try {
      writeLock(lock, { pid: helper.pid, wanted: ['ai'] });
      const { extension, base } = setup();
      const agenticWorks = await activate(extension, base);
      await agenticWorks.activityBarApplied;
      assert.strictEqual(await within(ended, 5000), 'SIGTERM');
      assert.strictEqual(fs.existsSync(lock), false);
      await extension.deactivate();
    } finally {
      helper.kill();
    }
  });
}

// A whole start with a company file that sets parts, the status bar and the New Tab buttons: the settings are written,
// and the change events those writes fire are Agentic Works' own, not the person's choices.
test("a start with a company file writes its settings, and its own writes are no choices", async () => {
  const env = withCompanyFile({ ...COMPANY, parts: { teams: false }, statusBar: false, newTabs: { claude: false } });
  const agenticWorks = await activate(env.extension, env.base);
  await agenticWorks.activityBarApplied;
  for (let i = 0; i < 5; i++) await tick();
  const wrote = env.ui.updates.map(([k, v]) => [k, v]).sort();
  assert.deepStrictEqual(wrote, [['agenticWorks.agents.claudeTabButton', false], ['agenticWorks.teams.enabled', false],
    ['workbench.statusBar.visible', false]]);
  const saved = recordOf(agenticWorks);
  assert.deepStrictEqual(saved.chosen, {});
  assert.deepStrictEqual(saved.written, { 'agenticWorks.teams.enabled': false, 'workbench.statusBar.visible': false,
    'agenticWorks.agents.claudeTabButton': false });
  assert.strictEqual(agenticWorks.state('teams'), 'off');
  await env.extension.deactivate();
});

// A choice recorded while the bar's read is out (up to 10 s) is not lost when the bar's pass writes the record.
test('a choice made while the activity bar is read survives', async () => {
  const env = withCompanyFile({ ...COMPANY, activityBar: ['ai'] });
  let release;
  const read = new Promise((resolve) => { release = resolve; });
  const agenticWorks = await env.extension.start(env.base, { ghLogins: async () => [], readActivityBar: () => read,
    spawnActivityBar: () => ({ pid: 99999998, unref() {}, on() { return this; } }) });
  await agenticWorks.ready;
  await tick();
  env.ui.config['agenticWorks.repos.enabled'] = false;
  env.ui.changeConfig(['agenticWorks.repos.enabled']);
  assert.deepStrictEqual(recordOf(agenticWorks).chosen, { 'agenticWorks.repos.enabled': false });
  release({ db: '/a/state.vscdb', bar: ['explorer'] });
  await agenticWorks.activityBarApplied;
  const saved = recordOf(agenticWorks);
  assert.deepStrictEqual(saved.chosen, { 'agenticWorks.repos.enabled': false }, 'the choice is kept');
  assert.deepStrictEqual(saved.written.activityBar, ['ai'], "and the bar's pass did its part");
  await env.extension.deactivate();
});

// The activity bar's read (python, up to 10 s) does not hold up the start: ready, and so the first start's pages, come
// first; the bar is applied after, its failure logged.
test('ready does not wait on the activity bar', async () => {
  const env = withCompanyFile({ ...COMPANY, activityBar: ['ai'] });
  let release;
  const read = new Promise((resolve) => { release = resolve; });
  const agenticWorks = await env.extension.start(env.base, { ghLogins: async () => [], readActivityBar: () => read,
    spawnActivityBar: () => { throw new Error('no helper here'); } });
  assert.strictEqual(await within(agenticWorks.ready), undefined, 'ready while the bar read is pending');
  release({ db: '/a/state.vscdb', bar: ['explorer'] });
  assert.notStrictEqual(await within(agenticWorks.activityBarApplied), 'timed out');
  await env.extension.deactivate();
  // a read that throws is logged, not a failed start
  const bad = withCompanyFile({ ...COMPANY, activityBar: ['ai'] });
  const r = await bad.extension.start(bad.base, { ghLogins: async () => [], readActivityBar: async () => { throw new Error('no db'); } });
  await r.ready;
  await r.activityBarApplied;
  assert.ok(bad.ui.out.some((l) => l.includes('no db')), bad.ui.out.join('\n'));
  await bad.extension.deactivate();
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
  console.log(failed ? `${failed} of ${tests.length} failed` : `loader.test.js passed (${tests.length})`);
  process.exitCode = failed ? 1 : 0;
})();
