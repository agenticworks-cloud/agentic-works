'use strict';
// A company's window on its workspace file (docs/notes/151), through Agentic Works' own activate: no part starts in a
// window that goes over to the file, and every part does in one that stays. What makes a window go is in
// test/oneWindow.test.js. With two fake parts in a temp folder and test/vscodeStub.js.
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const stub = require('./vscodeStub');

const src = path.join(__dirname, '..', 'src');
const temps = [];
process.on('exit', () => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const temp = (name) => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `agentic-works-one-start-${name}-`))); temps.push(d); return d; };
process.env.HOME = temp('home');   // never the engineer's own: a start writes there

const fake = { calls: [] };
global.__agenticWorksOneWindowFake = fake;
function fixture() {
  const root = temp('root');
  for (const id of ['agents', 'repos']) {
    const dir = path.join(root, 'parts', id);
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'part.json'), JSON.stringify({ id, title: id, entry: 'src/extension.js', needs: [] }));
    fs.writeFileSync(path.join(dir, 'src', 'extension.js'), `module.exports = {
  activate: () => { global.__agenticWorksOneWindowFake.calls.push('activate ${id}'); },
  deactivate: () => { global.__agenticWorksOneWindowFake.calls.push('deactivate ${id}'); },
};\n`);
  }
  return root;
}
const memento = (entries = {}) => { const m = new Map(Object.entries(entries)); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); }, keys: () => [...m.keys()] }; };
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (is, what) => { for (let i = 0; i < 400; i++) { if (is()) return; await wait(5); } assert.fail(`never: ${what}`); };
const OPEN = 'vscode.openFolder', STARTED = ['activate agents', 'activate repos'];
const WAITS = { again: 10, stay: 100, poll: 10, close: 10, write: 10 };

// A window of a company's people that VS Code has just opened, on the folder their company file names or on the file in
// it (`onFile`), in a folder VS Code trusts unless `trusted` is false
async function open({ onFile = false, trusted = true, names = true, waits = WAITS } = {}) {
  const ui = stub.install();
  for (const f of ['extension.js', 'parts.js', 'off.js', 'oneWindow.js', 'getStarted.js']) delete require.cache[path.join(src, f)];
  const extension = require(path.join(src, 'extension.js'));
  const root = fixture(), data = temp('data'), folder = path.join(temp('place'), 'works'), file = path.join(folder, '.agents', 'works.code-workspace');
  const store = path.join(data, 'User', 'workspaceStorage', 'a'.repeat(32)), logs = path.join(data, 'logs', 'run', 'window1', 'exthost');
  fs.mkdirSync(folder);
  fs.mkdirSync(store, { recursive: true });
  fs.writeFileSync(path.join(store, 'state.vscdb'), 'tabs');
  fs.mkdirSync(path.join(data, 'User', 'globalStorage'));
  fs.writeFileSync(path.join(data, 'User', 'globalStorage', 'storage.json'), '{}');
  if (onFile) { fs.mkdirSync(path.dirname(file)); fs.writeFileSync(file, '{"folders": [{"path": ".."}]}'); }
  await wait(4);
  fs.mkdirSync(logs, { recursive: true });
  ui.vscode.workspace.workspaceFolders = [{ uri: ui.vscode.Uri.file(folder) }];
  ui.vscode.workspace.workspaceFile = onFile ? ui.vscode.Uri.file(file) : undefined;
  const asked = [];
  ui.commands[OPEN] = (uri, options) => { asked.push([uri.fsPath, options]); };
  const uri = (...p) => ui.vscode.Uri.file(path.join(...p));
  const base = { subscriptions: [], extensionPath: root, extensionUri: uri(root), asAbsolutePath: (rel) => path.join(root, rel),
    globalState: memento({ 'agenticWorks.firstStart.done': true }), workspaceState: memento(), secrets: { get: async () => undefined, store: async () => {} },
    globalStorageUri: uri(root, 'global'), storageUri: uri(store, 'agenticworks.agentic-works'), logUri: uri(logs, 'agenticworks.agentic-works'),
    extensionMode: 1, extension: { id: 'agenticworks.agentic-works' } };
  process.env.AGENTIC_WORKS_COMPANY_FILE = path.join(root, 'company.json');
  fs.writeFileSync(process.env.AGENTIC_WORKS_COMPANY_FILE, JSON.stringify({ name: 'Acme', title: 'Acme Works', ...(names ? { folder } : {}) }));
  process.env.AGENTIC_WORKS_GET_STARTED_FINISHED = path.join(root, 'finished');
  fs.writeFileSync(process.env.AGENTIC_WORKS_GET_STARTED_FINISHED, JSON.stringify({ finished: new Date(0).toISOString() }));
  ui.vscode.window.tabGroups = { activeTabGroup: { activeTab: undefined }, all: [] };
  fake.calls = [];
  if (!trusted) ui.distrust();
  const answer = extension.activate(base, { ghLogins: async () => [], oneWindow: { waits } });
  const records = () => { try { return fs.readdirSync(base.logUri.fsPath); } catch (e) { return []; } };
  return { ui, extension, asked, answer, file, records, close: async () => { await extension.deactivate(); for (const d of base.subscriptions.splice(0)) d.dispose(); } };
}

test('a window that goes over starts no part; one that VS Code leaves where it is starts them all, a little later', async () => {
  const s = await open();
  assert.ok(s.answer instanceof Promise, 'VS Code waits for it, and so does a tab that it gives back');
  await until(() => s.asked.length, 'VS Code asked for the file');
  await settle();
  assert.deepStrictEqual([s.asked, fake.calls], [[[s.file, { forceReuseWindow: true }]], []]);
  assert.match(fs.readFileSync(s.file, 'utf8'), /^\/\/ The window of Acme Works: /);
  assert.strictEqual(await s.answer, undefined);
  await settle();
  assert.deepStrictEqual(fake.calls, STARTED);
  assert.ok(s.ui.out.some((l) => l.includes(s.file)), 'the output channel says so');
  await s.close();
});

test('a window that closes on its way to the file starts nothing', async () => {
  const s = await open({ waits: { ...WAITS, stay: 20000 } });
  await until(() => s.asked.length, 'VS Code asked for the file');
  await s.close();
  await s.answer; await settle();
  assert.deepStrictEqual(fake.calls, []);
});

test('the window on the file starts at once, and other windows can tell that it is there until it closes', async () => {
  const s = await open({ onFile: true });
  assert.strictEqual(s.answer, undefined, 'at once');
  await settle();
  assert.deepStrictEqual([fake.calls, s.asked, s.records()], [STARTED, [], [`on-file-${process.pid}.json`]]);
  await s.close();
  assert.deepStrictEqual(s.records(), []);
});

test('in Restricted Mode nothing goes over, and a window on the file can be told all the same', async () => {
  const s = await open({ trusted: false });
  await wait(50);
  assert.deepStrictEqual([s.answer, s.asked, fs.existsSync(s.file), fake.calls], [undefined, [], false, []]);
  await s.close();
  const t = await open({ trusted: false, onFile: true });
  await settle();
  assert.deepStrictEqual(t.records(), [`on-file-${process.pid}.json`]);
  await t.close();
  assert.deepStrictEqual(t.records(), []);
});

test('a company file that names no folder: everything starts at once, as it always has', async () => {
  const s = await open({ names: false });
  assert.strictEqual(s.answer, undefined);
  await settle();
  assert.deepStrictEqual([fake.calls, s.asked, fs.existsSync(s.file)], [STARTED, [], false]);
  await s.close();
});
