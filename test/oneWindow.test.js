'use strict';
// A company's window goes over from its folder to the workspace file in it (src/oneWindow.js, docs/notes/151), and a
// window beside the file's own closes itself. On real folders laid out as VS Code lays out its own, with a stand-in for
// VS Code that writes down what it is asked for. The waits are short here; what they are for is in the note.
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { test } = require('node:test');
const { createOneWindow } = require('../src/oneWindow');
const { read } = require('../src/workspaceFile');

const temps = [], others = [];
process.on('exit', () => { temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })); others.forEach((p) => p.kill('SIGKILL')); });
const temp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-one-window-'))); temps.push(d); return d; };
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const uri = (fsPath, scheme = 'file') => ({ scheme, fsPath, path: fsPath, toString: () => `${scheme}://${fsPath}` });
const md5 = (s) => crypto.createHash('md5').update(process.platform === 'linux' ? s : s.toLowerCase()).digest('hex');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (is, what) => { for (let i = 0; i < 400; i++) { if (is()) return; await wait(5); } assert.fail(`never: ${what}`); };
// another window's extensions, as a process that runs
const process2 = () => { const p = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }); p.unref(); others.push(p); return p; };
const EXT = 'agenticworks.agentic-works', WAITS = { again: 30, stay: 250, poll: 10, close: 60, write: 10 };
// for what mustn't wait for VS Code: with this wait in it, it would take far longer than SOON
const LONG = { ...WAITS, stay: 20000 }, SOON = 5000;

/** A VS Code: its data folder, and the company's folder with what is in it. */
function code({ title = 'Acme Works', file, named = [] } = {}) {
  const home = temp(), data = path.join(home, 'data'), folder = path.join(home, 'works'), at = path.join(folder, '.agents', 'works.code-workspace');
  fs.mkdirSync(folder);
  if (file !== undefined) put(at, file);
  const kept = { profileAssociations: { workspaces: {} }, userDataProfiles: named };
  const keep = () => put(path.join(data, 'User', 'globalStorage', 'storage.json'), JSON.stringify(kept));
  keep();
  return { home, data, folder, file: at, company: { title, folder }, kept, keep, stores: path.join(data, 'User', 'workspaceStorage'), runs: 0 };
}

/**
 * A window that VS Code has just opened: on the company's folder, or on `on` (a list of folders; with `file`, on that
 * workspace). `before`: its store is from an earlier run. `asked`: what each command does, by its id, and `setting` what a
 * setting does. `waits`: null for those it has by itself.
 */
async function open(c, { on = [c.folder], file = null, before = true, run = null, n = 1, env = {}, asked = {}, log = [], waits = WAITS, company = c.company } = {}) {
  const at = file ? (file.scheme === 'untitled' ? path.join(c.data, 'Workspaces', file.path, 'workspace.json') : file.fsPath) : on[0];
  const store = path.join(c.stores, md5(file ? at : `${at} and when it was made`));
  const make = () => { if (!fs.existsSync(path.join(store, 'state.vscdb'))) put(path.join(store, 'state.vscdb'), `the tabs of ${at}`); };
  if (before) make();
  await wait(4);
  const dir = run || path.join(c.data, 'logs', `run${++c.runs}`), logs = path.join(dir, `window${n}`, 'exthost');
  fs.mkdirSync(logs, { recursive: true });
  await wait(4);
  make();
  if (!file || file.scheme === 'untitled') { c.kept.profileAssociations.workspaces[`file://${at}`] = '__default__profile__'; c.keep(); }
  const calls = [];
  const vscode = {
    UIKind: { Desktop: 1, Web: 2 }, ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 }, Uri: { file: (p) => uri(p) },
    env: { uiKind: 1, appHost: 'desktop', remoteName: undefined, language: 'en', ...env },
    workspace: {
      workspaceFolders: on.map((f) => ({ uri: typeof f === 'string' ? uri(f) : f })), workspaceFile: file || undefined,
      getConfiguration: () => ({ update: async (key, value, target) => { calls.push(['setting', key, value, target]); if (asked.setting) await asked.setting(value); } }),
    },
    commands: { executeCommand: async (id, ...args) => { calls.push([id, ...args.map((a) => (a && a.fsPath) || a)]); if (asked[id]) await asked[id](...args); } },
  };
  const context = { storageUri: uri(path.join(store, EXT)), logUri: uri(path.join(logs, EXT)) };
  const one = createOneWindow({ vscode, context, company, log: (l) => log.push(l), ...(waits && { waits }) });
  return { one, calls, log, run: dir, store, context, vscode };
}
const OPEN = 'vscode.openFolder', CLOSE = 'workbench.action.closeWindow';
const stored = (c) => path.join(c.stores, md5(c.file));
// a window on the file, in the run of `s`, of an Agentic Works in the process `pid`
const onFile = (s, pid, file, n = 9) => put(path.join(s.run, `window${n}`, 'exthost', EXT, `on-file-${pid}.json`), JSON.stringify({ pid, file }));
const nothing = (c, s, file = false) => { assert.deepStrictEqual(s.calls, []); assert.deepStrictEqual([stored(c), path.dirname(c.file), c.file].map((p) => fs.existsSync(p)), [false, file, file]); };

test('the window on the folder goes over: the file made, its tabs copied for it, and VS Code asked to open it here', async () => {
  const c = code(), s = await open(c);
  const going = s.one.over();
  assert.ok(going instanceof Promise);
  await until(() => s.calls.length, 'VS Code asked for the file');
  assert.deepStrictEqual(s.calls, [[OPEN, c.file, { forceReuseWindow: true }]]);
  assert.strictEqual(fs.readFileSync(c.file, 'utf8'), '// The window of Acme Works: VS Code keeps here which folders are open in it.\n{\n  "folders": [\n    { "path": ".." }\n  ]\n}\n');
  assert.strictEqual(fs.readFileSync(path.join(stored(c), 'state.vscdb'), 'utf8'), `the tabs of ${c.folder}`);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(stored(c), 'workspace.json'), 'utf8')), { workspace: `file://${c.file}` });
  assert.ok(s.log.some((l) => l.includes(c.file)), s.log.join('\n'));
  // VS Code loads the window again on the file, which ends this: when it doesn't, the window starts as ever
  const t = Date.now();
  assert.strictEqual(await going, false);
  assert.ok(Date.now() - t >= 150, 'only after a while');
  assert.deepStrictEqual(s.calls.length, 1);
  assert.ok(s.log.some((l) => /stays on/.test(l)), s.log.join('\n'));
});

test('a .agents that is there already keeps what is in it; one that is no folder, and the window stays', async () => {
  const c = code(), skill = put(path.join(c.folder, '.agents', 'skills', 'tidy', 'SKILL.md'), 'mine'), s = await open(c);
  s.one.over();
  await until(() => s.calls.length, 'VS Code asked for the file');
  s.one.close();
  assert.deepStrictEqual([fs.readFileSync(skill, 'utf8'), fs.readdirSync(path.dirname(c.file)).sort()], ['mine', ['skills', 'works.code-workspace']]);
  const d = code(), file = put(path.join(d.folder, '.agents'), 'mine'), t = await open(d);
  assert.strictEqual(t.one.over(), null);
  assert.deepStrictEqual([t.calls, fs.existsSync(stored(d)), fs.readFileSync(file, 'utf8')], [[], false, 'mine']);
  assert.ok(t.log.some((l) => l.includes(d.file) && /can't be read/.test(l)), t.log.join('\n'));
});

test('other windows of the run, on something else, are nothing to wait for', async () => {
  const c = code(), s = await open(c, { n: 2, waits: LONG });
  fs.mkdirSync(path.join(s.run, 'window1'));
  s.one.over();
  await until(() => s.calls.length, 'VS Code asked for the file, at once');
  s.one.close();
});

test('a company file without a title: the file says Agentic Works', async () => {
  const c = code({ title: '' }), s = await open(c);
  await s.one.over();
  assert.match(fs.readFileSync(c.file, 'utf8'), /^\/\/ The window of Agentic Works: /);
});

test('the folder and the file are known in another spelling of their paths too, as Windows has two of each drive', async () => {
  const c = code(), s = await open(c, { on: [`${c.folder}/`] });
  s.one.over();
  await until(() => s.calls.length, 'VS Code asked for the file');
  const w = await open(c, { file: uri(`${c.folder}//.agents/works.code-workspace`) });
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(w.context.logUri.fsPath, `on-file-${process.pid}.json`), 'utf8')).file, c.file);
  w.one.close();
  // in the file as well: its first folder, and one that the window brings
  const text = '{"folders": [{"path": ".."}, {"path": "/git/gears"}]}', d = code({ file: text }), company = { ...d.company, folder: `${d.folder}/` };
  const t = await open(d, { ...untitled(d, [d.folder, '/git/gears/']), company });
  t.one.over();
  await until(() => t.calls.length === 2, 'VS Code asked for the file');
  assert.strictEqual(fs.readFileSync(d.file, 'utf8'), text);
  // one on another computer is none of them
  const e = code({ file: '{"folders": [{"uri": "vscode-remote://x/srv/x"}, {"path": ".."}]}' }), u = await open(e);
  assert.strictEqual(u.one.over(), null);
});

test('what of an extension doesn\'t come along is named in the log', async () => {
  const c = code(), s = await open(c);
  fs.truncateSync(put(path.join(s.store, 'acme.index', 'big.bin'), ''), 600e6);
  s.one.over();
  await until(() => s.calls.length, 'VS Code asked for the file');
  assert.deepStrictEqual([fs.existsSync(path.join(stored(c), 'state.vscdb')), fs.existsSync(path.join(stored(c), 'acme.index'))], [true, false]);
  assert.ok(s.log.some((l) => /acme\.index/.test(l)), s.log.join('\n'));
});

test('every other window starts at once, and nothing is written', async () => {
  const c = code(), web = { uiKind: 2 }, ssh = { remoteName: 'ssh-remote' };
  for (const [what, more] of [
    ['no company file', { company: null }],
    ['a company file that names no folder', { company: { title: 'Acme Works', folder: '' } }],
    ['another folder', { on: [path.join(c.home, 'other')] }],
    ['a folder in it', { on: [path.join(c.folder, 'sub')] }],
    ['a folder of that path on another computer', { on: [uri(c.folder, 'vscode-remote')] }],
    ['no folder', { on: [] }],
    ['a browser', { env: web }], ['over SSH', { env: ssh }], ['a server\'s page', { env: { appHost: 'web' } }],
    ['another workspace file', { on: [c.folder, '/git/gears'], file: uri(path.join(c.home, 'mine.code-workspace')) }],
    ['opened here for the first time in this run', { before: false }],
  ]) {
    const s = await open(c, more.on && !more.on.length ? { ...more, on: [c.folder] } : more);
    if (more.on && !more.on.length) s.vscode.workspace.workspaceFolders = undefined;
    assert.strictEqual(s.one.over(), null, what);
    nothing(c, s);
    assert.strictEqual(s.log.length, more.before === false ? 1 : 0, `${what}: it says why only where it could have gone over`);
    fs.rmSync(c.stores, { recursive: true, force: true });
  }
  // and the folder's own, when VS Code keeps its things in another way
  const s = await open(c);
  assert.strictEqual(createOneWindow({ vscode: s.vscode, context: {}, company: c.company, log: () => {}, waits: WAITS }).over(), null);
});

test('a window that was loaded again, and one with text that isn\'t saved, stay, and it says why', async () => {
  const c = code(), old = await open(c);
  // as old as a window is after Reload Window or Restart Extensions
  const later = createOneWindow({ vscode: old.vscode, context: old.context, company: c.company, log: (l) => old.log.push(l), waits: WAITS, now: () => Date.now() + 31000 });
  assert.strictEqual(later.over(), null);
  nothing(c, old);
  assert.ok(old.log.some((l) => l.includes(`stays on ${c.folder},`) && /as VS Code starts/.test(l)), old.log.join('\n'));
  const backup = put(path.join(c.data, 'Backups', md5(c.folder), 'file', '1'), 'half a note');
  const s = await open(c);
  assert.strictEqual(s.one.over(), null);
  nothing(c, s);
  assert.ok(s.log.some((l) => l.includes(`stays on ${c.folder},`) && /isn't saved/.test(l)), s.log.join('\n'));
  // saved or closed, the next start goes over
  fs.rmSync(backup);
  const next = await open(c);
  next.one.over();
  await until(() => next.calls.length, 'VS Code asked for the file');
});

test('a file that is there is taken as it is, when the folder is the first in it; else the window stays', async () => {
  const mine = '{ "folders": [ { "path": ".." }, { "path": "/git/gears" } ], "settings": { "editor.fontSize": 15 } }';
  const c = code({ file: mine }), s = await open(c);
  s.one.over();
  await until(() => s.calls.length, 'VS Code asked for the file');
  assert.strictEqual(fs.readFileSync(c.file, 'utf8'), mine);
  const first = 'another folder first', unread = 'can\'t be read';
  for (const [other, why] of [['{ "folders": [ { "path": "/git/gears" }, { "path": ".." } ] }', first], ['{ "folders": [ { "path": "." } ] }', first], ['{ "folders": [] }', first],
    ['{ "folders": [', unread], ['', unread]]) {
    const d = code({ file: other }), t = await open(d);
    assert.strictEqual(t.one.over(), null, other);
    nothing(d, t, true);
    assert.strictEqual(fs.readFileSync(d.file, 'utf8'), other);
    assert.ok(t.log.some((l) => l.includes(d.file) && l.includes(why)), t.log.join('\n'));
  }
});

test('the window\'s own profile is given with the file; when it can\'t be told, the window stays', async () => {
  const named = [{ location: 'a1', name: 'Play' }, { location: 'b2', name: 'Acme Works' }];
  const profileOf = async (id, env) => {
    const c = code({ named }), s = await open(c, { env });
    if (id === null) delete c.kept.profileAssociations.workspaces[`file://${c.folder}`]; else c.kept.profileAssociations.workspaces[`file://${c.folder}`] = id;
    c.keep();
    const going = s.one.over();
    if (!going) { nothing(c, s); assert.ok(s.log.some((l) => /profile/.test(l)), s.log.join('\n')); return null; }
    await until(() => s.calls.length, 'VS Code asked for the file');
    return s.calls[0][2];
  };
  assert.deepStrictEqual(await profileOf('b2'), { forceReuseWindow: true, forceProfile: 'Acme Works' });
  assert.deepStrictEqual(await profileOf('__default__profile__'), { forceReuseWindow: true, forceProfile: 'Default' });
  assert.strictEqual(await profileOf('__default__profile__', { language: 'fr' }), null);
  assert.strictEqual(await profileOf(null), null);
});

test('with its tabs not copied, no file is made and the window starts as ever', async () => {
  const c = code(), s = await open(c);
  fs.rmSync(path.join(s.store, 'state.vscdb'));
  put(path.join(s.store, 'x.txt'), 'x');
  assert.strictEqual(await s.one.over(), false);
  nothing(c, s);
  assert.ok(s.log.some((l) => /stays on/.test(l) && /state\.vscdb/.test(l)), s.log.join('\n'));
});

test('a file that can\'t be written, and a VS Code that refuses: the window starts as ever', async () => {
  const c = code(), s = await open(c);
  fs.rmSync(c.folder, { recursive: true });
  assert.strictEqual(await s.one.over(), false);
  assert.deepStrictEqual([s.calls, fs.existsSync(c.folder)], [[], false], 'a folder that is gone isn\'t made again');
  assert.ok(s.log.some((l) => /stays on .*ENOENT.*mkdir/.test(l)), s.log.join('\n'));
  for (const [why, said] of [[new Error('not now'), 'not now'], ['a word', 'a word'], [undefined, 'undefined']]) {
    const d = code(), t = await open(d, { asked: { [OPEN]: async () => { throw why; } }, waits: LONG });
    const began = Date.now();
    assert.strictEqual(await t.one.over(), false);
    assert.ok(Date.now() - began < SOON, 'at once');
    assert.ok(t.log.some((l) => l.endsWith(`not on ${d.file}: ${said}`)), t.log.join('\n'));
  }
});

test('beside the file\'s own window: VS Code brings that one to the front, and this one closes itself', async () => {
  const c = code({ file: '{"folders": [{"path": ".."}]}' }), s = await open(c, { n: 2, waits: LONG }), p = process2();
  onFile(s, p.pid, c.file, 1);
  const began = Date.now();
  assert.strictEqual(await s.one.over(), false, 'refused by the user, say: it starts as ever');
  assert.deepStrictEqual(s.calls, [[OPEN, c.file, { forceReuseWindow: true }], [CLOSE]]);
  assert.ok(Date.now() - began < SOON, 'half a second after, not ten');
  assert.ok(!fs.existsSync(stored(c)), 'the file\'s window has its own tabs');
  assert.ok(s.log.some((l) => l.includes(c.file) && /closes itself/.test(l)), s.log.join('\n'));
  // and as it closes nothing starts in it
  const t = await open(c, { n: 2, waits: LONG, asked: { [CLOSE]: async () => { setTimeout(() => t.one.close(), 20); } } });
  onFile(t, p.pid, c.file, 1);
  assert.strictEqual(await t.one.over(), true);
});

test('the file\'s window is found among the others, and its record among what else is in that folder', async () => {
  const gone = process2(); gone.kill('SIGKILL'); await until(() => gone.signalCode, 'the process ended');
  const c = code({ file: '{"folders": [{"path": ".."}]}' }), s = await open(c, { n: 2 }), p = process2(), dir = path.join(s.run, 'window9', 'exthost', EXT);
  fs.mkdirSync(path.join(s.run, 'window1'));
  put(path.join(dir, '1-Agentic Works.log'), 'a line');
  put(path.join(dir, 'on-file-1.json'), JSON.stringify({ pid: gone.pid, file: c.file }));   // of extensions that crashed there
  onFile(s, p.pid, c.file);
  assert.strictEqual(await s.one.over(), false);
  assert.deepStrictEqual(s.calls.map((x) => x[0]), [OPEN, CLOSE]);
});

test('a record that says nothing of this: the window goes over as if there were none', async () => {
  const gone = process2(); gone.kill('SIGKILL'); await until(() => gone.signalCode, 'the process ended');
  for (const [what, note] of [
    ['a process that has ended', (s, c) => onFile(s, gone.pid, c.file)],
    ['a window on another file', (s, c, p) => onFile(s, p.pid, path.join(c.home, 'x.code-workspace'))],
    ['another run\'s', (s, c, p) => put(path.join(c.data, 'logs', 'older', 'window1', 'exthost', EXT, `on-file-${p.pid}.json`), JSON.stringify({ pid: p.pid, file: c.file }))],
    ['another extension\'s', (s, c, p) => put(path.join(s.run, 'window9', 'exthost', 'acme.tool', `on-file-${p.pid}.json`), JSON.stringify({ pid: p.pid, file: c.file }))],
    ['its own', (s, c) => onFile(s, process.pid, c.file)],
    ['half a record', (s, c, p) => put(path.join(s.run, 'window9', 'exthost', EXT, `on-file-${p.pid}.json`), '{"pid":')],
    ['one in no folder of a window', (s, c, p) => put(path.join(s.run, 'output_1', 'exthost', EXT, `on-file-${p.pid}.json`), JSON.stringify({ pid: p.pid, file: c.file }))],
  ]) {
    const c = code(), s = await open(c), p = process2();
    note(s, c, p);
    assert.strictEqual(await s.one.over(), false, what);
    assert.deepStrictEqual(s.calls.map((x) => x[0]), [OPEN], what);
    assert.ok(fs.existsSync(stored(c)), what);
    p.kill('SIGKILL');
  }
});

test('the file\'s window goes in that half second: this one stays, and doesn\'t close itself', async () => {
  const c = code({ file: '{"folders": [{"path": ".."}]}' }), p = process2();
  const s = await open(c, { n: 2, asked: { [OPEN]: async () => { fs.rmSync(path.join(s.run, 'window1'), { recursive: true }); } } });
  onFile(s, p.pid, c.file, 1);
  assert.strictEqual(await s.one.over(), false);
  assert.deepStrictEqual(s.calls.map((x) => x[0]), [OPEN]);
  // nor when it can't look any more
  const t = await open(c, { n: 2, asked: { [OPEN]: async () => { fs.rmSync(t.run, { recursive: true }); } } });
  onFile(t, p.pid, c.file, 1);
  assert.strictEqual(await t.one.over(), false);
  assert.deepStrictEqual(t.calls.map((x) => x[0]), [OPEN]);
});

test('two that start together: the record is there only later, and this one closes itself then', async () => {
  const c = code(), p = process2(), s = await open(c, { n: 2, asked: { [OPEN]: async () => { setTimeout(() => onFile(s, p.pid, c.file, 1), 60); } } });
  assert.strictEqual(await s.one.over(), false);
  assert.deepStrictEqual(s.calls.map((x) => x[0]), [OPEN, CLOSE]);
});

test('a window on the file writes down that it is, for the others, until it closes', async () => {
  const c = code({ file: '{"folders": [{"path": ".."}]}' });
  const s = await open(c, { file: uri(c.file) }), dir = s.context.logUri.fsPath, mine = path.join(dir, `on-file-${process.pid}.json`);
  assert.strictEqual(s.one.over(), null);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(mine, 'utf8')), { pid: process.pid, file: c.file });
  const other = put(path.join(dir, 'on-file-1.json'), '{}');
  s.one.close();
  assert.deepStrictEqual([fs.existsSync(mine), fs.existsSync(other)], [false, true]);
  s.one.close();
  // again when its extensions are started again, with the folder there from before
  const again = createOneWindow({ vscode: s.vscode, context: s.context, company: c.company, log: () => {} });
  assert.ok(fs.existsSync(mine));
  again.close();
  // no other window does
  const t = await open(c);
  assert.ok(!fs.existsSync(t.context.logUri.fsPath));
  t.one.close();
  const u = await open(c, { file: uri(path.join(c.home, 'mine.code-workspace')) });
  assert.ok(!fs.existsSync(u.context.logUri.fsPath));
  // and a window that VS Code gave no places for, or that can't write there, is no trouble
  const v = createOneWindow({ vscode: { ...s.vscode }, context: {}, company: c.company, log: () => {} });
  assert.strictEqual(v.over(), null);
  v.close();
  fs.rmSync(dir, { recursive: true }); put(dir, 'a file in its way');
  const w = createOneWindow({ vscode: s.vscode, context: s.context, company: c.company, log: (l) => s.log.push(l) });
  assert.strictEqual(w.over(), null);
  assert.ok(s.log.some((l) => l.includes(c.file) && /can't tell/.test(l)), s.log.join('\n'));
  w.close();
});

test('a window that closes while it waits is asked for nothing more, and no wait goes on', async () => {
  const c = code({ file: '{"folders": [{"path": ".."}]}' }), p = process2(), long = { ...LONG, again: 20000, write: 20000 }, began = Date.now();
  const timers = () => process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length, before = timers();
  const s = await open(c, { n: 2, waits: long, asked: { [OPEN]: async () => { setTimeout(() => s.one.close(), 20); } } });
  onFile(s, p.pid, c.file, 1);
  assert.strictEqual(await s.one.over(), true, 'nothing starts in it any more');
  assert.deepStrictEqual(s.calls.map((x) => x[0]), [OPEN]);
  // the wait for VS Code to load the file, and an untitled workspace's for the file's window
  const d = code({ file: '{"folders": [{"path": ".."}]}' }), t = await open(d, { waits: { ...long, again: 10 }, asked: { [OPEN]: async () => { setTimeout(() => t.one.close(), 40); } } });
  assert.strictEqual(await t.one.over(), true);
  const e = code(), u = await open(e, { ...untitled(e, [e.folder, '/git/gears']), n: 2, waits: long });
  fs.mkdirSync(path.join(u.run, 'window1'));
  setTimeout(() => u.one.close(), 30);
  assert.strictEqual(await u.one.over(), true);
  nothing(e, u);
  // and the one for another writer of the file
  const f = code(), v = await open(f, { ...untitled(f, [f.folder, '/git/gears']), waits: long }), going = v.one.over();
  await until(() => fs.existsSync(f.file), 'the file written');
  v.one.close();
  assert.strictEqual(await going, true);
  assert.deepStrictEqual(v.calls.filter((x) => x[0] === OPEN), []);
  assert.ok(Date.now() - began < SOON);
  assert.strictEqual(timers(), before);
});

test('how long it waits by itself: half a second for the file\'s window, and seconds for VS Code to load or to close this one', async () => {
  const c = code(), alone = await open(c, { waits: null }), d = code({ file: '{"folders": [{"path": ".."}]}' }), beside = await open(d, { n: 2, waits: null });
  onFile(beside, process2().pid, d.file, 1);
  const done = [], going = [alone, beside].map((s, i) => s.one.over().then((v) => { done.push(i); return v; }));
  await wait(300);
  assert.deepStrictEqual(beside.calls.map((x) => x[0]), [OPEN]);
  await wait(500);
  assert.deepStrictEqual([beside.calls.map((x) => x[0]), alone.calls.map((x) => x[0])], [[OPEN, CLOSE], [OPEN]]);
  await wait(200);
  assert.deepStrictEqual(done, []);
  for (const s of [alone, beside]) s.one.close();
  assert.deepStrictEqual(await Promise.all(going), [true, true]);
});

// An untitled workspace: what a checkout made of the window until 2026-12-31, and Add to Window makes of one on a folder
const untitled = (c, folders, more = {}) => {
  put(path.join(c.data, 'Workspaces', '1767', 'workspace.json'), JSON.stringify({ folders: folders.map((p) => (typeof p === 'string' ? { path: p } : p)), ...more }));
  return { on: folders.map((p) => (typeof p === 'string' ? p : uri('/srv/x', 'vscode-remote'))), file: { scheme: 'untitled', path: '1767', fsPath: '1767' } };
};
const ASKS = 'window.confirmSaveUntitledWorkspace';

test('an untitled workspace alone goes over at once, with its folders in the file, and VS Code isn\'t to ask about it', async () => {
  const c = code(), s = await open(c, { ...untitled(c, [c.folder, '/git/gears', '/git/tools']), waits: LONG });
  s.one.over();
  await until(() => s.calls.length === 2, 'VS Code asked for the file, and at once');
  assert.deepStrictEqual(s.calls, [['setting', ASKS, false, 2], [OPEN, c.file, { forceReuseWindow: true }]]);
  assert.deepStrictEqual(read(c.file).folders, [c.folder, '/git/gears', '/git/tools']);
  assert.match(fs.readFileSync(path.join(stored(c), 'state.vscdb'), 'utf8'), /^the tabs of .*workspace\.json$/);
  s.one.close();
  // one that is still there starts as ever, and VS Code asks about it again when the user closes it
  const d = code(), t = await open(d, untitled(d, [d.folder, '/git/gears']));
  assert.strictEqual(await t.one.over(), false);
  assert.deepStrictEqual(t.calls.map((x) => x[0] === OPEN ? OPEN : x), [['setting', ASKS, false, 2], OPEN, ['setting', ASKS, undefined, 2]]);
  assert.ok(!t.log.some((l) => /won't ask/.test(l)), t.log.join('\n'));
  // a VS Code that refuses the setting: the window stays, and it says what that means
  const e = code(), u = await open(e, { ...untitled(e, [e.folder, '/git/gears']), asked: { setting: async () => { throw new Error('read only'); } } });
  assert.strictEqual(await u.one.over(), false);
  assert.deepStrictEqual(u.calls.map((x) => x[0]), ['setting', 'setting']);
  for (const said of [/stays on an untitled workspace, .*read only$/, /won't ask .*read only$/]) assert.ok(u.log.some((l) => said.test(l)), u.log.join('\n'));
});

test('its folders go to the end of a file that is there, each once', async () => {
  const far = '{ "uri": "vscode-remote://x/srv/x" }', c = code({ file: `{\n  // mine\n  "folders": [\n    { "path": ".." },\n    ${far},\n    { "path": "/git/tools" }\n  ]\n}\n` }), s = await open(c, untitled(c, [c.folder, '/git/gears', '/git/tools']));
  s.one.over();
  await until(() => s.calls.length === 2, 'VS Code asked for the file');
  assert.strictEqual(fs.readFileSync(c.file, 'utf8'), `{\n  // mine\n  "folders": [\n    { "path": ".." },\n    ${far},\n    { "path": "/git/tools" },\n    { "path": "/git/gears" }\n  ]\n}\n`);
});

test('with other windows in the run it waits for the file\'s: that one takes its folders, and it closes itself', async () => {
  const c = code(), s = await open(c, { ...untitled(c, [c.folder, '/git/gears']), n: 2, waits: LONG }), p = process2();
  fs.mkdirSync(path.join(s.run, 'window1'));   // the folder's window, on its way to the file
  const going = s.one.over();
  await wait(60);
  assert.deepStrictEqual([s.calls, fs.existsSync(c.file)], [[], false], 'it waits');
  put(c.file, '{\n  "folders": [\n    { "path": ".." }\n  ]\n}\n');
  const there = Date.now();
  onFile(s, p.pid, c.file, 1);
  assert.strictEqual(await going, false);
  assert.ok(Date.now() - there < SOON, 'and no longer than that one takes');
  assert.deepStrictEqual(s.calls.map((x) => x.slice(0, 3)), [['setting', ASKS, false], [OPEN, c.file, { forceReuseWindow: true }], [CLOSE], ['setting', ASKS, undefined]]);
  assert.deepStrictEqual(read(c.file).folders, [c.folder, '/git/gears']);
  assert.ok(!fs.existsSync(stored(c)), 'the file\'s window has its own tabs');
});

test('with other windows and none of them the file\'s, it goes over itself after the wait', async () => {
  const c = code(), s = await open(c, { ...untitled(c, [c.folder, '/git/gears']), n: 2 }), began = Date.now();
  fs.mkdirSync(path.join(s.run, 'window1'));
  s.one.over();
  await until(() => s.calls.length === 2, 'VS Code asked for the file');
  assert.ok(Date.now() - began >= 240, 'after the wait');
  assert.ok(fs.existsSync(stored(c)));
});

test('a folder that another writer put out of the file again meanwhile is put in once more', async () => {
  const c = code(), s = await open(c, { ...untitled(c, [c.folder, '/git/gears']), waits: null });
  s.one.over();
  await until(() => fs.existsSync(c.file), 'the file written');
  fs.writeFileSync(c.file, '{"folders": [{"path": ".."}, {"path": "/git/new"}]}');   // the folder's window, or VS Code itself
  await until(() => s.calls.length === 2, 'VS Code asked for the file');
  assert.deepStrictEqual(read(c.file).folders, [c.folder, '/git/new', '/git/gears']);
  s.one.close();
});

test('a file that gets another folder first meanwhile, or that another writer never leaves alone: the window stays', async () => {
  const c = code(), s = await open(c, { ...untitled(c, [c.folder, '/git/gears']), waits: { ...WAITS, write: 40 } }), going = s.one.over();
  await until(() => fs.existsSync(c.file), 'the file written');
  fs.writeFileSync(c.file, '{"folders": [{"path": "/git/new"}, {"path": ".."}]}');
  assert.strictEqual(await going, false);
  assert.deepStrictEqual([s.calls.filter((x) => x[0] === OPEN), read(c.file).folders], [[], ['/git/new', c.folder]]);
  const d = code(), t = await open(d, untitled(d, [d.folder, '/git/gears']));
  const writer = setInterval(() => { if (fs.existsSync(d.file)) fs.writeFileSync(d.file, '{"folders": [{"path": ".."}]}'); }, 2);
  assert.strictEqual(await t.one.over(), false);
  clearInterval(writer);
  assert.deepStrictEqual(t.calls.filter((x) => x[0] === OPEN), []);
});

test('an untitled workspace that is more than folders, or not the company\'s, stays', async () => {
  for (const [what, make] of [
    ['settings of its own', (c) => untitled(c, [c.folder, '/git/gears'], { settings: { 'editor.fontSize': 15 } })],
    ['one of its own beside ours', (c) => untitled(c, [c.folder, '/git/gears'], { settings: { [ASKS]: false, 'editor.fontSize': 15 } })],
    ['another thing in it', (c) => untitled(c, [c.folder, '/git/gears'], { remoteAuthority: 'x' })],
    ['another beside our setting', (c) => untitled(c, [c.folder, '/git/gears'], { settings: { [ASKS]: false }, remoteAuthority: 'x' })],
    ['a mark of VS Code\'s', (c) => untitled(c, [c.folder, '/git/gears'], { transient: true })],
    ['the folder not first', (c) => untitled(c, ['/git/gears', c.folder])],
    ['a folder on another computer', (c) => untitled(c, [c.folder, { uri: 'vscode-remote://x/srv/x' }])],
    ['its file can\'t be read', (c) => { const u = untitled(c, [c.folder, '/git/gears']); put(path.join(c.data, 'Workspaces', '1767', 'workspace.json'), '{'); return u; }],
    ['its file isn\'t there', (c) => { const u = untitled(c, [c.folder, '/git/gears']); fs.rmSync(path.join(c.data, 'Workspaces'), { recursive: true }); return u; }],
    ['text that isn\'t saved', (c) => { put(path.join(c.data, 'Backups', md5(path.join(c.data, 'Workspaces', '1767', 'workspace.json')), 'untitled', '1'), 'x'); return untitled(c, [c.folder, '/git/gears']); }],
  ]) {
    const c = code(), s = await open(c, make(c));
    assert.strictEqual(s.one.over(), null, what);
    nothing(c, s);
  }
  // the one setting that an earlier try of ours may have left there is none of its own, nor are settings that are none
  for (const settings of [{ [ASKS]: false }, {}, null]) {
    const c = code(), s = await open(c, untitled(c, [c.folder, '/git/gears'], { settings }));
    assert.ok(s.one.over() instanceof Promise);
    await until(() => s.calls.length === 2, 'VS Code asked for the file');
  }
});
