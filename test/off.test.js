'use strict';
// A folder VS Code doesn't trust (src/off.js; docs/notes/101, 2026-12-24): Agentic Works starts none of its parts there,
// says that it is off in a view of its own, and starts as at any other start once the folder is trusted. Through
// Agentic Works' own activate, with two fake parts in a temp folder and test/vscodeStub.js.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const stub = require('./vscodeStub');

const src = path.join(__dirname, '..', 'src');
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
// A run that stops before it says how it went fails: on a wait that never ends, with nothing left to keep it running,
// node stops, and with 0 unless this says otherwise. The end sets it again
process.exitCode = 1;

const temps = [];
process.on('exit', () => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const temp = (name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `agentic-works-off-${name}-`)); temps.push(d); return d; };
process.env.HOME = temp('home');   // never the engineer's own: a start writes there

const EXAMPLE = require('./fixtures/exampleCompany');
const NOTICE = 'agenticWorks.offNotice', OFF = 'agenticWorks.off', VIEW = 'agenticWorks.notice', RECORD = 'agenticWorks.off.last';
const OPEN = 'workbench.view.extension.perch', TO_EDITOR = 'workbench.action.focusActiveEditorGroup', RELOAD = 'workbench.action.reloadWindow';
const MARKDOWN = ['agenticWorks.markdownEdit', 'agenticWorks.markdownPreview'];

const fake = { calls: [] };
global.__agenticWorksOffFake = fake;
function fixture() {
  const root = temp('root');
  for (const id of ['agents', 'teams']) {
    const dir = path.join(root, 'parts', id);
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'part.json'), JSON.stringify({ id, title: id, entry: 'src/extension.js', needs: [] }));
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ activationEvents: ['onStartupFinished', `onWebviewPanel:${id}.tab`] }));
    fs.writeFileSync(path.join(dir, 'src', 'extension.js'), `module.exports = {
  activate: (c) => {
    global.__agenticWorksOffFake.calls.push('activate ${id}');
    c.subscriptions.push(require('vscode').window.registerWebviewPanelSerializer('${id}.tab', { deserializeWebviewPanel: async (p) => { p.by = '${id}'; } }));
  },
  deactivate: () => { global.__agenticWorksOffFake.calls.push('deactivate ${id}'); },
};\n`);
  }
  return root;
}
function memento(init = {}) {
  const m = new Map(Object.entries(init));
  return { get: (k) => m.get(k), update: async (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); }, map: m };
}
// the waits, run by the test: `run(ms)` lets those of that length end
function clock() {
  const t = { waits: [], set: (fn, ms) => { const w = { fn, ms }; t.waits.push(w); return w; }, clear: (w) => { t.waits = t.waits.filter((x) => x !== w); } };
  t.run = (ms) => { for (const w of t.waits.filter((x) => x.ms === ms)) { t.clear(w); w.fn(); } };
  return t;
}
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };

// The window's folders: `ui.folders`. VS Code tells of a change a moment later, and trusts the window again once `ui.bad`
// is not among them; `ui.refuses`: it refuses the change
function foldersOf(ui, folders) {
  const changed = new stub.Emitter();
  Object.assign(ui, { folders, bad: folders.at(-1), asked: [], refuses: false });
  Object.defineProperty(ui.vscode.workspace, 'workspaceFolders', { get: () => ui.folders.map((p, index) => ({ uri: ui.vscode.Uri.file(p), index })) });
  Object.assign(ui.vscode.workspace, { workspaceFile: ui.vscode.Uri.file('/w/acme.code-workspace'), onDidChangeWorkspaceFolders: changed.event,
    updateWorkspaceFolders: (start, del) => {
      ui.asked.push([start, del]);
      if (ui.refuses) return false;
      const removed = ui.folders.slice(start, start + del).map((p) => ({ uri: ui.vscode.Uri.file(p) }));
      ui.folders = ui.folders.toSpliced(start, del);
      setImmediate(() => { changed.fire({ added: [], removed }); if (!ui.folders.includes(ui.bad) && !ui.vscode.workspace.isTrusted) setImmediate(ui.grantTrust); });
      return true;
    } });
}

// A window on a folder VS Code doesn't trust, unless `trusted`. `ran`: the commands of VS Code's own that were run;
// `editor`: an editor tab has the focus; `state`: the folder's memento, kept between two windows on it; `first`: Agentic
// Works never started here before, so a trusted window opens its pages; `folders`: the window's, on a workspace file, and
// `joining`: those of them that are written down as joining it (note 151)
async function open({ trusted = false, editor = false, first = false, state = memento(), company, config = {}, options = {}, before, folders, joining } = {}) {
  const ui = stub.install();
  ui.config = config;
  for (const f of ['extension.js', 'parts.js', 'off.js', 'getStarted.js']) delete require.cache[path.join(src, f)];
  const extension = require(path.join(src, 'extension.js'));
  const root = fixture();
  const globalState = memento(first ? {} : { 'agenticWorks.firstStart.done': true });
  const base = { subscriptions: [], extensionPath: root, extensionUri: ui.vscode.Uri.file(root), asAbsolutePath: (rel) => path.join(root, rel),
    globalState, workspaceState: state, secrets: { get: async () => undefined, store: async () => {} },
    globalStorageUri: ui.vscode.Uri.file(path.join(root, 'global')), storageUri: ui.vscode.Uri.file(path.join(root, 'window')), extensionMode: 1, extension: { id: 'agenticworks.agentic-works' } };
  const written = path.join(root, 'window', 'joining.json');
  if (joining) { fs.mkdirSync(path.dirname(written)); fs.writeFileSync(written, JSON.stringify(joining)); }
  if (folders) foldersOf(ui, folders);
  process.env.AGENTIC_WORKS_COMPANY_FILE = path.join(root, 'company.json');
  if (company !== undefined) fs.writeFileSync(process.env.AGENTIC_WORKS_COMPANY_FILE, typeof company === 'string' ? company : JSON.stringify(company));
  process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = path.join(root, 'finished');   // finished: no page opens by itself
  if (!first) fs.writeFileSync(process.env.AGENTIC_WORKS_GET_STARTED_FINISHED, JSON.stringify({ finished: new Date(0).toISOString() }));
  ui.vscode.window.tabGroups = { activeTabGroup: { activeTab: editor ? { label: 'notes.txt' } : undefined }, all: [] };
  const ran = [];
  // which keys were set as the notice opened
  ui.commands[OPEN] = () => { ran.push(OPEN); ran.keys = { ...ui.contexts }; };
  ui.commands[TO_EDITOR] = () => { ran.push(TO_EDITOR); };
  fake.calls = [];
  if (!trusted) ui.distrust();
  if (before) before(ui);
  const time = clock();
  const answer = extension.activate(base, { ghLogins: async () => [], timers: time, ...options });
  await settle();
  const close = async () => { await extension.deactivate(); for (const d of base.subscriptions.splice(0)) d.dispose(); };
  return { ui, extension, base, state, ran, time, answer, close, tree: ui.trees[VIEW], joining: () => (fs.existsSync(written) ? JSON.parse(fs.readFileSync(written, 'utf8')) : []), own: () => Object.keys(ui.commands).filter((id) => id.startsWith('agenticWorks.')).sort() };
}

test('nothing starts: no part, no command but Edit and Preview, nothing asked of the network, nothing written', async () => {
  const asked = [];
  const home = fs.readdirSync(process.env.HOME);
  const s = await open({ config: { 'agenticWorks.companySource': 'https://example.com/company.agenticworks' }, options: { fetch: async (u) => { asked.push(String(u)); throw new Error('no network'); }, companyWait: 0 } });
  assert.strictEqual(s.answer, undefined, 'activate returns nothing, and at once');
  assert.deepStrictEqual(fake.calls, []);
  assert.deepStrictEqual(s.own(), MARKDOWN);
  assert.deepStrictEqual([s.ui.panels, Object.keys(s.ui.serializers), s.ui.updates, s.ui.errors, asked], [[], [], [], [], []]);
  assert.deepStrictEqual(fs.readdirSync(process.env.HOME), home);
  await s.close();
  assert.deepStrictEqual(fake.calls, [], 'and nothing to stop as the window closes');
});

// One key after the other: with the notice's view shown first, the AI icon's container always has a view. With none for
// a moment VS Code takes it away, and the side bar goes to the Explorer
test('it says that it is off: the notice shows, then everything else goes, and the side bar opens on it', async () => {
  const s = await open();
  assert.deepStrictEqual(s.ui.sent, [[NOTICE, true], [OFF, true]]);
  assert.strictEqual(s.tree.title, 'Agentic Works is off');
  assert.deepStrictEqual(await s.tree.options.treeDataProvider.getChildren(), [], 'no rows: VS Code shows the words of the manifest');
  assert.deepStrictEqual(s.ran.slice(), [OPEN], 'no editor tab: the notice keeps the focus');
  assert.deepStrictEqual(s.ran.keys, { [NOTICE]: true, [OFF]: true }, 'opened once both keys are set');
  assert.ok(s.ui.out.some((l) => /VS Code doesn't trust this folder/.test(l)), 'and in the output channel');
  await s.close();
  const e = await open({ editor: true });
  assert.deepStrictEqual(e.ran.slice(), [OPEN, TO_EDITOR], 'an editor tab that had the focus gets it back');
  await e.close();
});

test("a company's title is in it; without one, or with a file that can't be used, Agentic Works' name", async () => {
  for (const [company, title] of [[{ ...EXAMPLE, title: 'Example Works' }, 'Example Works is off'], [EXAMPLE, 'Agentic Works is off'], ['{ not json', 'Agentic Works is off']]) {
    const s = await open({ company });
    assert.strictEqual(s.tree.title, title);
    await s.close();
  }
});

test('once the person goes to another view, or closes the side bar, it stays behind its icon, until they come back to it', async () => {
  let s = await open();
  const { state } = s;
  s.tree.show(true);
  s.tree.show(false); s.time.run(1000); await settle();   // the Explorer, for a second
  await s.close();
  s = await open({ state });
  assert.deepStrictEqual([s.ui.sent, s.ran.slice()], [[[NOTICE, true], [OFF, true]], []], 'there, and not opened');
  s.tree.show(true); await settle();   // a click on its icon
  await s.close();
  s = await open({ state });
  assert.deepStrictEqual(s.ran.slice(), [OPEN]);
  // the window closing hides it too, which says nothing about the person
  s.tree.show(true); s.tree.show(false);
  await s.close();
  s.time.run(1000); s.tree.show(false); s.time.run(1000); await settle();
  s = await open({ state });
  assert.deepStrictEqual(s.ran.slice(), [OPEN], 'a window closing records nothing');
  assert.strictEqual(state.get('agenticWorks.sideBar.last'), undefined, "the parts' own record is not touched");
  await s.close();
});

test('trusted: everything starts, as at any other start, once VS Code has turned on the other extensions', async () => {
  const s = await open({ options: {} });
  s.tree.show(true); s.ui.sent.length = 0; s.ran.length = 0;
  s.ui.grantTrust(); s.ui.grantTrust(); await settle();
  assert.deepStrictEqual([fake.calls, s.ui.sent], [[], []], 'the Agents part looks for Claude Code and ChatGPT as it starts: not before those are on');
  s.ui.changeExtensions(); await settle();
  assert.deepStrictEqual(fake.calls, ['activate agents', 'activate teams']);
  assert.deepStrictEqual(s.ui.sent.filter(([k]) => [OFF, NOTICE].includes(k)), [[OFF, false], [NOTICE, false]], "the parts' views first, so the container always has one");
  assert.ok(s.own().includes('agenticWorks.openSettings') && MARKDOWN.every((id) => s.own().includes(id)), s.own().join());
  assert.strictEqual(s.state.get(RECORD), undefined, 'a folder that loses its trust later starts afresh');
  // once: the wait that is no longer needed, another extension and the trust told again start nothing more
  assert.ok(!s.time.waits.some((w) => w.ms === 3000), 'no wait left');
  s.ui.changeExtensions(); s.ui.grantTrust(); s.time.run(3000); s.tree.show(false); s.time.run(1000); await settle();
  assert.deepStrictEqual(fake.calls, ['activate agents', 'activate teams']);
  assert.strictEqual(s.state.get(RECORD), undefined, 'the notice going records nothing');
  assert.deepStrictEqual([s.ui.errors, s.ui.channels], [[], ['Agentic Works']], 'one output channel, before the trust and after it');
  await s.close();
  assert.deepStrictEqual(fake.calls.slice(2).sort(), ['deactivate agents', 'deactivate teams']);
});

// VS Code takes each key a moment after it is sent. Left to run on, the notice's second key would come after the start's
// own two, and hide everything until the window is loaded again
test('trusted while the notice is still on its way: everything shows all the same, and the side bar is left alone', async () => {
  const orders = [];
  for (let turns = 0; turns < 6; turns++) {
    const s = await open({ before: (ui) => {
      ui.asyncSetContext = true;
      const trust = (left) => { if (left) setImmediate(trust, left - 1); else { ui.grantTrust(); ui.changeExtensions(); } };
      setImmediate(trust, turns);
    } });
    await settle();
    assert.deepStrictEqual([fake.calls, s.ui.contexts[OFF], s.ui.contexts[NOTICE]], [['activate agents', 'activate teams'], false, false], `after ${turns} turns`);
    const order = s.ui.sent.filter(([k]) => [OFF, NOTICE].includes(k)).map(([k, on]) => `${k === OFF ? 'off' : 'notice'} ${on}`);
    if (order[1] === 'off false') assert.deepStrictEqual(s.ran.slice(), [], 'the notice is no longer there to open');
    orders.push(order.join(', '));
    assert.deepStrictEqual(s.ui.errors, []);
    await s.close();
  }
  assert.ok(orders.includes('notice true, off false, notice false'), `the trust between the two keys is among them:\n${orders.join('\n')}`);
});

test('trusted, with no other extension to turn on: it starts after 3 s', async () => {
  const heard = new Set();
  const s = await open({ before: ({ vscode: { extensions } }) => {
    const on = extensions.onDidChange;
    extensions.onDidChange = (fn) => { const d = on(fn); heard.add(fn); return { dispose: () => { heard.delete(fn); d.dispose(); } }; };
  } });
  s.ui.grantTrust(); await settle();
  const its = [...heard];
  assert.deepStrictEqual(s.time.waits.map((w) => w.ms), [3000]);
  assert.deepStrictEqual(fake.calls, []);
  s.time.run(3000); await settle();
  assert.deepStrictEqual(fake.calls, ['activate agents', 'activate teams']);
  assert.deepStrictEqual([its.length, its.some((fn) => heard.has(fn))], [1, false], 'and it listens for one no longer');
  s.ui.changeExtensions(); await settle();
  assert.deepStrictEqual(fake.calls, ['activate agents', 'activate teams'], 'once');
  await s.close();
});

test("trusted, with a company's location: its file is read then, as at any other start", async () => {
  const asked = [];
  const s = await open({ config: { 'agenticWorks.companySource': 'https://example.com/company.agenticworks' }, options: { fetch: async (u) => { asked.push(String(u)); throw new Error('no network'); }, companyWait: 50 } });
  assert.deepStrictEqual(asked, [], 'not before');
  s.ui.grantTrust(); s.ui.changeExtensions();
  for (let i = 0; i < 100 && fake.calls.length < 2; i++) await new Promise((r) => setTimeout(r, 10));
  assert.deepStrictEqual([asked.length > 0, fake.calls], [true, ['activate agents', 'activate teams']]);
  await s.close();
});

test('an extension installed, or turned on, in a folder that is not trusted starts nothing', async () => {
  const s = await open();
  s.ui.changeExtensions(); s.time.run(3000); await settle();
  assert.deepStrictEqual([fake.calls, s.ui.contexts], [[], { [NOTICE]: true, [OFF]: true }]);
  await s.close();
});

test('trusted, and the window closes before the start: nothing starts', async () => {
  for (const then of [(s) => s.ui.changeExtensions(), (s) => s.time.run(3000)]) {
    const s = await open();
    s.ui.grantTrust();
    await s.close();
    then(s); await settle();
    assert.deepStrictEqual(fake.calls, []);
  }
  // and closed before the trust itself
  const s = await open();
  await s.close();
  s.ui.grantTrust(); s.ui.changeExtensions(); await settle();
  assert.deepStrictEqual(fake.calls, []);
});

// VS Code adds a folder after a No too, and trusts the window no longer (note 151)
test('a folder that was joining goes out again, and the window is loaded again: no notice, and nothing starts before it', async () => {
  const s = await open({ folders: ['/w', '/r/a', '/r/b'], joining: ['/r/b'], before: (ui) => { ui.commands[RELOAD] = () => { ui.reloads = (ui.reloads || 0) + 1; }; } });
  assert.deepStrictEqual([s.ui.folders, s.ui.asked, s.ui.reloads, s.joining()], [['/w', '/r/a'], [[2, 1]], 1, []]);
  assert.deepStrictEqual([s.ui.sent, s.ran.slice(), fake.calls], [[], [], []], 'the tabs of ours that stand there get their pages from the start after it');
  s.ui.changeExtensions(); s.time.run(2000); s.time.run(3000); await settle();
  assert.deepStrictEqual([s.ui.sent, s.ui.reloads, fake.calls], [[], 1, []], 'not waited for, and once');
  assert.ok(s.ui.out.some((l) => /goes out of it again/.test(l)), s.ui.out.join('\n'));
  await s.close();
});

test('the notice comes at once when it cannot be taken out, or that is not enough, and after 2 s while VS Code says nothing', async () => {
  const notice = [[NOTICE, true], [OFF, true]];
  let s = await open({ folders: ['/w', '/r/a'], joining: ['/r/a'], before: (ui) => { ui.refuses = true; } });
  assert.deepStrictEqual([s.ui.folders, s.ui.sent, s.ran.slice()], [['/w', '/r/a'], notice, [OPEN]]);
  await s.close();
  s = await open({ folders: ['/w', '/r/a'], joining: ['/r/a'], before: (ui) => { ui.vscode.workspace.updateWorkspaceFolders = () => { throw new Error('no change here'); }; } });
  assert.deepStrictEqual(s.ui.sent, notice);
  assert.ok(s.ui.out.some((l) => /no change here/.test(l)), s.ui.out.join('\n'));
  await s.close();
  s = await open({ folders: ['/r/a', '/w'], joining: ['/r/a'] });
  assert.deepStrictEqual([s.ui.folders, s.ui.sent], [['/r/a', '/w'], notice], "the window's first folder is never taken out");
  await s.close();
  s = await open({ folders: ['/w', '/r/a', '/r/b'], joining: ['/r/a'] });
  assert.deepStrictEqual([s.ui.folders, s.ui.sent], [['/w', '/r/b'], []]);
  s.time.run(2000); await settle();
  assert.deepStrictEqual(s.ui.sent, notice);
  // and once, when the answer comes after it; trusted by hand then, the window is loaded again all the same
  await new Promise((r) => setTimeout(r, 1100));
  assert.deepStrictEqual(s.ui.sent, notice);
  let reloads = 0;
  s.ui.commands[RELOAD] = () => { reloads++; };
  s.ui.grantTrust(); await settle();
  assert.deepStrictEqual([reloads, fake.calls], [1, []]);
  await s.close();
});

test('a window that cannot be loaded again, or is still there 5 s later, starts as it is', async () => {
  let refuse;
  const later = async (s) => { assert.deepStrictEqual(fake.calls, []); s.time.run(5000); await settle(); };
  for (const [reload, then] of [
    [() => { throw new Error('no reload here'); }, async (s) => { assert.ok(s.ui.out.some((l) => /no reload here/.test(l)), s.ui.out.join('\n')); }],
    [() => {}, later],
    [() => new Promise((r, no) => { refuse = no; }), async (s) => { await later(s); refuse(new Error('too late')); }],
  ]) {
    const s = await open({ folders: ['/w', '/r/a'], joining: ['/r/a'], before: (ui) => { ui.commands[RELOAD] = reload; } });
    await then(s); await settle();
    assert.deepStrictEqual(fake.calls, ['activate agents', 'activate teams']);
    s.time.run(5000); s.time.run(3000); s.ui.changeExtensions(); await settle();
    assert.deepStrictEqual(fake.calls, ['activate agents', 'activate teams'], 'once');
    await s.close();
  }
});

// VS Code drops a tab as it loads the window again while nothing says that it gives tabs of that type their pages back
test("the parts' tabs are kept over the load: as it begins each of their types has a serializer, which leaves a tab alone", async () => {
  let types = null;
  let s = await open({ folders: ['/w', '/r/a'], joining: ['/r/a'], before: (ui) => { ui.commands[RELOAD] = () => { types = Object.keys(ui.serializers).sort(); }; } });
  assert.deepStrictEqual(types, ['agents.tab', 'teams.tab']);
  for (const type of types) assert.strictEqual(typeof s.ui.serializers[type].deserializeWebviewPanel, 'function');
  const waits = s.ui.restorePanel('agents.tab');
  await settle();
  assert.deepStrictEqual([!!waits.disposed, waits.by], [false, undefined]);
  // not loaded after all: the parts start here, each with a serializer of its own
  s.time.run(5000); await settle();
  assert.deepStrictEqual([fake.calls, s.ui.errors], [['activate agents', 'activate teams'], []]);
  const back = s.ui.restorePanel('teams.tab');
  await settle();
  assert.strictEqual(back.by, 'teams');
  await s.close();
  assert.deepStrictEqual(Object.keys(s.ui.serializers), []);
  // where VS Code refuses, the window is loaded again all the same
  let reloads = 0;
  s = await open({ folders: ['/w', '/r/a'], joining: ['/r/a'], before: (ui) => { ui.vscode.window.registerWebviewPanelSerializer = () => { throw new Error('not here'); }; ui.commands[RELOAD] = () => { reloads++; }; } });
  assert.strictEqual(reloads, 1);
  assert.ok(s.ui.out.some((l) => /not here/.test(l)), s.ui.out.join('\n'));
  await s.close();
  // and in a window where no folder was joining there is none, trusted later or not
  s = await open();
  assert.deepStrictEqual(Object.keys(s.ui.serializers), []);
  await s.close();
});

test('closed before VS Code trusts it again: nothing is loaded, and nothing starts', async () => {
  let reloads = 0;
  const s = await open({ folders: ['/w', '/r/a', '/r/b'], joining: ['/r/a', '/r/b'], before: (ui) => { ui.bad = '/w'; ui.commands[RELOAD] = () => { reloads++; }; } });
  await s.close();
  await new Promise((r) => setTimeout(r, 1100));   // longer than it waits for the trust before the next goes out
  assert.deepStrictEqual([s.ui.asked, s.ui.sent, s.time.waits], [[[2, 1]], [], []]);
  s.ui.grantTrust(); s.time.run(2000); s.time.run(5000); await settle();
  assert.deepStrictEqual([reloads, fake.calls, s.ui.sent], [0, [], []]);
});

test('in a window VS Code trusts nothing is taken out, and what was written down goes: it was asked and heard Yes', async () => {
  const s = await open({ trusted: true, folders: ['/w', '/r/a'], joining: ['/r/a'] });
  assert.deepStrictEqual([s.ui.folders, s.ui.asked, s.joining(), fake.calls], [['/w', '/r/a'], [], [], ['activate agents', 'activate teams']]);
  await s.close();
  // where that can't be written it starts all the same
  const { writeFileSync } = fs;
  const before = () => { fs.writeFileSync = (file, ...a) => { if (path.basename(String(file)) === 'joining.json') throw new Error('no writing here'); return writeFileSync(file, ...a); }; };
  let t;
  try { t = await open({ trusted: true, folders: ['/w', '/r/a'], joining: ['/r/a'], before }); } finally { fs.writeFileSync = writeFileSync; }
  assert.deepStrictEqual(fake.calls, ['activate agents', 'activate teams']);
  assert.ok(t.ui.out.some((l) => /no writing here/.test(l)), t.ui.out.join('\n'));
  await t.close();
});

test('a folder VS Code trusts: no notice, and the two keys cleared, which an extension host that stopped may have left', async () => {
  const s = await open({ trusted: true });
  assert.deepStrictEqual([s.answer, s.tree, s.ran.slice()], [undefined, undefined, []]);
  assert.deepStrictEqual(fake.calls, ['activate agents', 'activate teams']);
  assert.deepStrictEqual(s.ui.sent.filter(([k]) => [OFF, NOTICE].includes(k)), [[OFF, false], [NOTICE, false]]);
  await s.close();
});

// A company's setup may open the window before Agentic Works is in, with a text file in it that says so (note 810)
function withNote(at) {
  const folder = path.join(process.env.HOME, '.config', 'agentic-works', 'installing'), file = path.join(folder, 'Installing Example Works');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(file, 'Example Works is still being installed.\n', { mode: 0o400 });
  const before = (ui) => {
    const tab = { label: 'Installing Example Works', input: { uri: ui.vscode.Uri.file(file) } };
    ui.vscode.window.tabGroups.all = [{ tabs: [tab] }];
    ui.vscode.window.tabGroups.close = async (tabs) => { assert.deepStrictEqual(tabs, [tab]); at(ui); return true; };
    ui.commands['vscode.removeFromRecentlyOpened'] = () => {};
  };
  return { before, gone: () => !fs.existsSync(folder) };
}
test('the note of its installation closes once the notice is up', async () => {
  const seen = [];
  let note = withNote((ui) => seen.push({ ...ui.contexts }, ui.commands[OPEN].ran));
  let s = await open({ before: (ui) => { note.before(ui); ui.commands[OPEN] = () => { ui.commands[OPEN].ran = true; }; } });
  assert.deepStrictEqual([seen, note.gone()], [[{ [NOTICE]: true, [OFF]: true }, true], true]);
  await s.close();
  // and where the notice can't be shown, or opened, or the person has left it
  for (const how of [{ before: (ui) => { ui.failSetContext = 1; } }, { before: (ui) => { ui.commands[OPEN] = () => { throw new Error('no such view'); }; } },
    { state: memento({ [RECORD]: 'none' }) }]) {
    let closed = 0;
    note = withNote(() => { closed++; });
    s = await open({ ...how, before: (ui) => { note.before(ui); if (how.before) how.before(ui); } });
    assert.deepStrictEqual([closed, note.gone()], [1, true]);
    await s.close();
  }
});
test('in a trusted folder the note closes once the first start has opened its pages', async () => {
  const seen = [];
  let note = withNote((ui) => seen.push(ui.panels.map((p) => p.title)));
  let s = await open({ trusted: true, first: true, before: note.before });
  assert.deepStrictEqual([seen, note.gone()], [[['Get started']], true]);
  await s.close();
  // and when that start fails, or opens none
  for (const how of [{ first: true, before: (ui) => { ui.vscode.window.createWebviewPanel = () => { throw new Error('no page'); }; } }, {}]) {
    let closed = 0;
    note = withNote(() => { closed++; });
    s = await open({ trusted: true, ...how, before: (ui) => { note.before(ui); if (how.before) how.before(ui); } });
    assert.deepStrictEqual([closed, note.gone(), s.ui.panels.length], [1, true, 0]);
    await s.close();
  }
});

test('Edit and Preview work in a folder that is not trusted', async () => {
  const ran = [];
  const s = await open({ before: (ui) => { for (const id of ['markdown.reopenAsSource', 'markdown.reopenAsPreview']) ui.commands[id] = () => { ran.push(id); }; } });
  for (const id of MARKDOWN) await s.ui.vscode.commands.executeCommand(id);
  assert.deepStrictEqual(ran, ['markdown.reopenAsSource', 'markdown.reopenAsPreview']);
  await s.close();
});

test('a key that cannot be set, or a side bar that cannot be opened, is logged; trusted, it starts all the same', async () => {
  let s = await open({ before: (ui) => { ui.failSetContext = 1; } });
  assert.ok(s.ui.out.some((l) => /setContext failed/.test(l)), s.ui.out.join('\n'));
  s.ui.grantTrust(); s.ui.changeExtensions(); await settle();
  assert.deepStrictEqual(fake.calls, ['activate agents', 'activate teams']);
  await s.close();
  s = await open({ before: (ui) => { ui.commands[OPEN] = () => { throw new Error('no such view'); }; } });
  assert.ok(s.ui.out.some((l) => /no such view/.test(l)), s.ui.out.join('\n'));
  await s.close();
  s = await open({ trusted: true, before: (ui) => { ui.failSetContext = 1; } });
  assert.ok(s.ui.out.some((l) => /setContext failed/.test(l)), s.ui.out.join('\n'));
  assert.deepStrictEqual(fake.calls, ['activate agents', 'activate teams']);
  await s.close();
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
  console.log(failed ? `${failed} of ${tests.length} failed` : `off.test.js passed (${tests.length})`);
  process.exitCode = failed ? 1 : 0;
})();
