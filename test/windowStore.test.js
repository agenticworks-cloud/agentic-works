'use strict';
// What VS Code keeps of a window in its own folders (src/windowStore.js, docs/notes/151), on a data folder laid out as
// VS Code 1.148 lays it out: how long the window has been open, whether its folder was open in an earlier run, text that
// isn't saved, its profile, and the copy of its store for a workspace file. None of it is VS Code's API: what looks
// otherwise than expected has to answer so that the window stays where it is.
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { placesOf, idOf, justOpened, openedBefore, unsaved, profileFor, otherWindows, copyStore } = require('../src/windowStore');

const temps = [];
process.on('exit', () => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-ws-store-')); temps.push(d); return d; };
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const uri = (fsPath, scheme = 'file') => ({ scheme, fsPath, path: fsPath, toString: () => `${scheme}://${fsPath}` });
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// one window of a run: its store, its log folder, and the two addresses VS Code gives an extension
function setup({ run = '20270101T093000', window = 'window1', id = md5('the folder') } = {}) {
  const data = temp();
  const store = path.join(data, 'User', 'workspaceStorage', id), log = path.join(data, 'logs', run, window);
  put(path.join(store, 'workspace.json'), '{\n  "folder": "file:///home/ada/works"\n}');
  put(path.join(store, 'state.vscdb'), 'the tabs');
  fs.mkdirSync(path.join(log, 'exthost'), { recursive: true });
  const context = { storageUri: uri(path.join(store, 'agenticworks.agentic-works')), logUri: uri(path.join(log, 'exthost', 'agenticworks.agentic-works')) };
  return { data, store, log, run: path.join(data, 'logs', run), stores: path.dirname(store), context, places: placesOf(context) };
}

test('a window\'s places come from the two addresses that VS Code gives', () => {
  const s = setup();
  assert.deepStrictEqual(s.places, { data: s.data, stores: s.stores, store: s.store, run: s.run, window: s.log, logs: path.join(s.log, 'exthost', 'agenticworks.agentic-works') });
});

test('no places: a window without a folder, one that isn\'t on this computer, and one laid out in another way', () => {
  const s = setup(), { storageUri, logUri } = s.context;
  assert.strictEqual(placesOf({ logUri }), null);
  assert.strictEqual(placesOf({ storageUri }), null);
  assert.strictEqual(placesOf({ storageUri: uri(storageUri.fsPath, 'vscode-remote'), logUri }), null);
  assert.strictEqual(placesOf({ storageUri, logUri: uri(logUri.fsPath, 'vscode-userdata') }), null);
  for (const at of ['/x/User/stores/1/a', '/x/Users/workspaceStorage/1/a', '/a', '/']) assert.strictEqual(placesOf({ storageUri: uri(at), logUri }), null, at);
  for (const at of ['/x/logs/run/window1/host/a', '/x/logs/run/main/exthost/a', '/x/logs/run/window1/exthost/b/a', '/exthost/a', '/']) assert.strictEqual(placesOf({ storageUri, logUri: uri(at) }), null, at);
});

test('a workspace\'s id is the md5 of its file\'s path, in lower case but on Linux', () => {
  const file = '/Users/Ada/Works/Works.code-workspace';
  assert.strictEqual(idOf(file, 'linux'), md5(file));
  for (const platform of ['darwin', 'win32']) assert.strictEqual(idOf(file, platform), md5(file.toLowerCase()), platform);
});

test('a window has only just been opened as long as its log folder is no older than half a minute', () => {
  const { places, log } = setup(), made = 1767290000000;
  assert.ok(justOpened(places));
  // the disk's time may be a little ahead
  for (const [after, just] of [[0, true], [30000, true], [30001, false], [86400000, false], [-999, true], [-1000, false]]) {
    assert.strictEqual(justOpened(places, { now: made + after, stat: (p) => ({ birthtimeMs: p === log ? made : 0 }) }), just, `${after} ms`);
  }
  // a disk that doesn't say when a folder was made, and a folder that isn't there
  assert.strictEqual(justOpened(places, { now: 5, stat: () => ({ birthtimeMs: 0 }) }), false);
  assert.strictEqual(justOpened({ ...places, window: path.join(log, 'none') }), false);
});

test('the folder was open in an earlier run when its store is older than this run\'s log folder', () => {
  const { places, store, run } = setup();
  const at = (times) => ({ stat: (p) => ({ birthtimeMs: times[p] }) });
  assert.strictEqual(openedBefore(places, at({ [store]: 1000, [run]: 2000 })), true);
  assert.strictEqual(openedBefore(places, at({ [store]: 2500, [run]: 2000 })), false);
  for (const [s, r] of [[0, 2000], [1000, 0], [0, 0], [1000, 1000]]) assert.strictEqual(openedBefore(places, at({ [store]: s, [run]: r })), false);
  for (const gone of [{ run: path.join(run, 'none') }, { store: path.join(store, 'none') }]) assert.strictEqual(openedBefore({ ...places, ...gone }), false);
});

test('unsaved text is what VS Code has backups of, by the folder\'s path or the workspace\'s file', () => {
  const { places, data } = setup(), folder = '/home/ada/Works', at = (p) => path.join(data, 'Backups', md5(p));
  assert.strictEqual(unsaved(places, folder, 'linux'), false);
  fs.mkdirSync(path.join(at(folder), 'file'), { recursive: true });
  assert.strictEqual(unsaved(places, folder, 'linux'), false, 'folders of saved text, left empty');
  put(path.join(at(folder), 'untitled', '-7f9c1a2e'), 'untitled:Untitled-1 {}\nhalf a note');
  assert.strictEqual(unsaved(places, folder, 'linux'), true);
  assert.strictEqual(unsaved(places, folder, 'darwin'), false, 'another name there');
  put(path.join(at(folder.toLowerCase()), 'file', '1'), 'x');
  assert.strictEqual(unsaved(places, folder, 'darwin'), true);
  // another window's
  assert.strictEqual(unsaved(places, '/home/ada/other', 'linux'), false);
  // it can't be told: as if there were some
  put(at('/home/ada/odd'), 'a file where a folder belongs');
  assert.strictEqual(unsaved(places, '/home/ada/odd', 'linux'), true);
});

test('the profile to give, so that the window keeps its own', () => {
  const { places, data } = setup(), folder = 'file:///home/ada/works', file = path.join(data, 'User', 'globalStorage', 'storage.json');
  const named = [{ location: '-5f3c2a', name: 'Acme Works' }, { location: '12ab', name: 'Play' }];
  const ask = (storage, language = 'en') => { put(file, typeof storage === 'string' ? storage : JSON.stringify(storage)); return profileFor(places, folder, language); };
  const of = (id) => ({ profileAssociations: { workspaces: { [folder]: id, 'file:///else': '12ab' }, emptyWindows: {} }, userDataProfiles: named });
  assert.deepStrictEqual(ask(of('-5f3c2a')), { name: 'Acme Works' });
  // VS Code's own is called by a word that it translates
  assert.deepStrictEqual(ask(of('__default__profile__')), { name: 'Default' });
  assert.deepStrictEqual(ask(of('__default__profile__'), 'en-US'), { name: 'Default' });
  assert.strictEqual(ask(of('__default__profile__'), 'de'), null);
  assert.deepStrictEqual(ask(of('-5f3c2a'), 'de'), { name: 'Acme Works' });
  // no other profile: nothing to say, whatever is or isn't written of this window
  for (const none of [{ ...of('__default__profile__'), userDataProfiles: [] }, { profileAssociations: of('__default__profile__').profileAssociations }, {}]) assert.deepStrictEqual(ask(none, 'de'), { name: '' });
  // it can't be told
  for (const odd of [of('gone'), of(undefined), { userDataProfiles: named }, { userDataProfiles: named, profileAssociations: {} }, 'half a fi', 'null', '[]', '7', { userDataProfiles: 'x' }, { userDataProfiles: {} }]) assert.strictEqual(ask(odd), null, JSON.stringify(odd));
  fs.rmSync(file);
  assert.strictEqual(profileFor(places, folder, 'en'), null);
});

test('the other windows of this run, by their log folders', () => {
  const { places, run } = setup({ window: 'window2' });
  assert.deepStrictEqual(otherWindows(places), []);
  for (const d of ['window1', 'window10', 'output_1', 'windows']) fs.mkdirSync(path.join(run, d));
  assert.deepStrictEqual(otherWindows(places).sort(), [path.join(run, 'window1'), path.join(run, 'window10')]);
  assert.throws(() => otherWindows({ ...places, run: path.join(run, 'none') }), { code: 'ENOENT' });
});

const FILE = '/home/ada/works/works.code-workspace';
const its = (s) => path.join(s.stores, md5(FILE));
const copy = (s, more) => copyStore(s.places, FILE, `file://${FILE}`, { platform: 'linux', pause: 5, ...more });
const list = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory()).map((e) => path.relative(dir, path.join(e.parentPath, e.name))).sort();
const NEVER = { copyFile: async () => { throw new Error('copied for nothing'); } };

test('the store is copied for the file: all in it but what says whose it is and who has it open', async () => {
  const s = setup();
  put(path.join(s.store, 'vscode.lock'), '{"pid":1}');
  put(path.join(s.store, 'state.vscdb.backup'), 'older tabs');
  put(path.join(s.store, 'acme.tool', 'deep', 'chat.json'), '{"a":1}');
  put(path.join(s.store, 'acme.tool', 'workspace.json'), 'its own');
  fs.symlinkSync('deep/chat.json', path.join(s.store, 'acme.tool', 'link'));
  // a socket is no file, and couldn't be copied. (Made under a short path, as a long one is refused)
  const short = path.join(temp(), 's'), server = net.createServer();
  await new Promise((r) => { server.listen(short, r); });
  fs.renameSync(short, path.join(s.store, 'acme.tool', 'socket'));
  server.close();
  const began = Date.now();
  assert.strictEqual(await copy(s, { pause: 20000 }), true);
  assert.ok(Date.now() - began < 5000, 'at rest, it is copied at once');
  assert.deepStrictEqual(list(its(s)), ['acme.tool/deep/chat.json', 'acme.tool/link', 'acme.tool/workspace.json', 'agentic-works.json', 'state.vscdb', 'state.vscdb.backup', 'workspace.json']);
  assert.strictEqual(fs.readFileSync(path.join(its(s), 'state.vscdb'), 'utf8'), 'the tabs');
  assert.strictEqual(fs.readFileSync(path.join(its(s), 'acme.tool', 'workspace.json'), 'utf8'), 'its own');
  assert.strictEqual(fs.readlinkSync(path.join(its(s), 'acme.tool', 'link')), 'deep/chat.json');
  assert.strictEqual(fs.readFileSync(path.join(its(s), 'workspace.json'), 'utf8'), `{\n  "workspace": "file://${FILE}"\n}`);
  // the window's own is as it was, and nothing else is left in VS Code's folder
  assert.strictEqual(fs.readFileSync(path.join(s.store, 'workspace.json'), 'utf8'), '{\n  "folder": "file:///home/ada/works"\n}');
  assert.deepStrictEqual(fs.readdirSync(s.stores).sort(), [md5(FILE), path.basename(s.store)].sort());
  // on a Mac it is named by the file's path in lower case
  const t = setup(), mac = '/Users/Ada/Works/Works.code-workspace';
  assert.strictEqual(await copyStore(t.places, mac, `file://${mac}`, { platform: 'darwin' }), true);
  assert.deepStrictEqual(fs.readdirSync(t.stores).sort(), [md5(mac.toLowerCase()), path.basename(t.store)].sort());
});

test('a store that the file\'s window has used is the file\'s own', async () => {
  const s = setup();
  put(path.join(its(s), 'state.vscdb'), 'its tabs');
  assert.strictEqual(await copy(s, NEVER), false);
  assert.deepStrictEqual([list(its(s)), fs.readFileSync(path.join(its(s), 'state.vscdb'), 'utf8')], [['state.vscdb'], 'its tabs']);
  // one that VS Code has just made, with nothing in it yet, too
  const t = setup();
  fs.mkdirSync(its(t));
  assert.strictEqual(await copy(t, NEVER), false);
  assert.deepStrictEqual(fs.readdirSync(its(t)), []);
});

test('a copy from an earlier run that no window has used is made again; one that was used, or is of this run, stays', async () => {
  const s = setup(), db = path.join(its(s), 'state.vscdb');
  assert.strictEqual(await copy(s), true);
  put(path.join(s.store, 'state.vscdb'), 'newer tabs');
  put(path.join(s.store, 'new.txt'), 'x');
  // this run's: another of its windows may be on its way to the file
  assert.strictEqual(await copy(s, NEVER), false);
  assert.strictEqual(fs.readFileSync(db, 'utf8'), 'the tabs');
  // the next run's window. (Its database gets a time that can be put back exactly)
  const next = (more) => copyStore({ ...s.places, run: path.join(path.dirname(s.run), '20270102T080000') }, FILE, `file://${FILE}`, { platform: 'linux', pause: 5, ...more });
  put(path.join(its(s), 'left.txt'), 'of the copy before');
  assert.strictEqual(await next({ copyFile: async (from, to) => { await fs.promises.copyFile(from, to); fs.utimesSync(to, 1000, 1000); } }), true);
  assert.deepStrictEqual([fs.readFileSync(db, 'utf8'), list(its(s))], ['newer tabs', ['agentic-works.json', 'new.txt', 'state.vscdb', 'workspace.json']]);
  // VS Code has written to it since: by its size, or by its time alone
  const third = (more) => copyStore({ ...s.places, run: path.join(path.dirname(s.run), '20270103T080000') }, FILE, `file://${FILE}`, { platform: 'linux', pause: 5, ...more });
  fs.utimesSync(db, 1000, 1002);
  assert.strictEqual(await third(NEVER), false);
  fs.writeFileSync(db, 'newer tabs, and one');
  fs.utimesSync(db, 1000, 1000);
  assert.strictEqual(await third(NEVER), false);
  assert.strictEqual(fs.readFileSync(db, 'utf8'), 'newer tabs, and one');
  fs.writeFileSync(db, 'newer tabs');
  fs.utimesSync(db, 1000, 1000);
  assert.strictEqual(await third(), true, 'as it was made');
});

test('a copy made while VS Code writes to the store is made again', async () => {
  const s = setup(), db = path.join(s.store, 'state.vscdb'), journal = path.join(s.store, 'state.vscdb-journal');
  // in the middle of a write as the copy begins, and done a moment later
  put(journal, 'x');
  const done = copy(s, { pause: undefined });   // as long as it waits by itself
  await wait(60);
  assert.ok(!fs.existsSync(its(s)));
  fs.writeFileSync(db, 'the tabs, whole');
  fs.rmSync(journal);
  assert.strictEqual(await done, true);
  assert.deepStrictEqual([fs.readFileSync(path.join(its(s), 'state.vscdb'), 'utf8'), fs.existsSync(path.join(its(s), 'state.vscdb-journal'))], ['the tabs, whole', false]);
  // written while it was being copied: seen by comparing the store before and after
  const t = setup();
  let copied = 0;
  const copyFile = async (from, to) => { await fs.promises.copyFile(from, to); copied++; if (copied === 1) { fs.writeFileSync(path.join(t.store, 'state.vscdb'), 'the tabs, and more'); fs.writeFileSync(path.join(t.store, 'late.txt'), 'x'); } };
  assert.strictEqual(await copy(t, { copyFile }), true);
  assert.deepStrictEqual([fs.readFileSync(path.join(its(t), 'state.vscdb'), 'utf8'), fs.readFileSync(path.join(its(t), 'late.txt'), 'utf8')], ['the tabs, and more', 'x']);
  // by its time alone, as long as it was, and by its size alone, within one tick of the disk's clock
  for (const [text, time] of [['the taps', 2000], ['the tabs, and more', 1000]]) {
    const u = setup(), from = path.join(u.store, 'state.vscdb');
    let first = true;
    fs.utimesSync(from, 1000, 1000);
    const meanwhile = async (a, b) => { await fs.promises.copyFile(a, b); if (first) { fs.writeFileSync(from, text); fs.utimesSync(from, 1000, time); } first = false; };
    assert.strictEqual(await copy(u, { copyFile: meanwhile }), true);
    assert.strictEqual(fs.readFileSync(path.join(its(u), 'state.vscdb'), 'utf8'), text);
  }
});

test('a store that VS Code never stops writing to isn\'t copied, nor one that can\'t be: it says why, and nothing is left', async () => {
  const s = setup();
  let n = 0;
  const always = async (from, to) => { await fs.promises.copyFile(from, to); fs.writeFileSync(path.join(s.store, 'state.vscdb'), `the tabs ${'x'.repeat(++n)}`); };
  await assert.rejects(copy(s, { copyFile: always }), /VS Code went on writing/);
  assert.strictEqual(n, 5);
  assert.deepStrictEqual(fs.readdirSync(s.stores), [path.basename(s.store)]);
  await assert.rejects(copy(s, { copyFile: async () => { throw Object.assign(new Error('no space left'), { code: 'ENOSPC' }); } }), { code: 'ENOSPC' });
  assert.deepStrictEqual(fs.readdirSync(s.stores), [path.basename(s.store)]);
  // an older copy, unused, is still there when the new one can't be made
  assert.strictEqual(await copy(s), true);
  const places = { ...s.places, run: path.join(path.dirname(s.run), '20270102T080000') };
  await assert.rejects(copyStore(places, FILE, `file://${FILE}`, { platform: 'linux', pause: 5, copyFile: async () => { throw new Error('no'); } }));
  assert.ok(fs.existsSync(path.join(its(s), 'state.vscdb')));
  // one cut off in the middle, by a process of the same number: nothing of it gets into the next. (One of another number
  // is left for VS Code, which deletes each folder there whose name isn't as long as its own, 30 s after its start)
  const t = setup();
  put(path.join(t.stores, `${md5(FILE)}.agentic-works-${process.pid}`, 'half.txt'), 'half');
  assert.strictEqual(await copy(t), true);
  assert.deepStrictEqual([list(its(t)), fs.readdirSync(t.stores).sort()], [['agentic-works.json', 'state.vscdb', 'workspace.json'], [md5(FILE), path.basename(t.store)].sort()]);
});

test('the folders in it come along up to 500 MB in all, the smaller ones first; what is left out is named', async () => {
  const s = setup(), lines = [], log = (l) => lines.push(l);
  for (const [name, size] of [['acme.index', 700], ['acme.notes', 300], ['acme.tool', 200], ['chatSessions', 100]]) put(path.join(s.store, name, 'deep', 'a.bin'), 'x'.repeat(size));
  put(path.join(s.store, 'state.vscdb.backup'), 'x'.repeat(5000));   // what is in none of them is VS Code's own, and always comes along
  assert.strictEqual(await copy(s, { limit: 600, log }), true);
  const base = ['agentic-works.json', 'state.vscdb', 'state.vscdb.backup', 'workspace.json'], deep = (...names) => names.map((n) => `${n}/deep/a.bin`);
  assert.deepStrictEqual(list(its(s)), [...deep('acme.notes', 'acme.tool'), ...base.slice(0, 1), ...deep('chatSessions'), ...base.slice(1)]);
  assert.strictEqual(lines.length, 1);
  assert.match(lines[0], /acme\.index .*works\.code-workspace.* 1 MB/);
  // the smaller one comes along, whichever of the two the disk names first
  for (const sizes of [[300, 400], [400, 300]]) {
    const t = setup();
    sizes.forEach((size, i) => put(path.join(t.store, `acme.${i}`, 'a.bin'), 'x'.repeat(size)));
    assert.strictEqual(await copy(t, { limit: 600, log }), true);
    assert.deepStrictEqual([0, 1].filter((i) => fs.existsSync(path.join(its(t), `acme.${i}`))), [sizes.indexOf(300)]);
  }
  // the limit by itself, with a file that takes no room on the disk, and isn't copied really
  for (const [more, comes] of [[0, true], [1, false]]) {
    const t = setup(), big = put(path.join(t.store, 'acme.index', 'big.bin'), '');
    put(path.join(t.store, 'acme.index', 'sub', 'small.txt'), 'x');
    fs.truncateSync(big, 500e6 - 1 + more);
    lines.length = 0;
    assert.strictEqual(await copy(t, { log, copyFile: async (from, to) => fs.writeFileSync(to, '') }), true);
    assert.deepStrictEqual([fs.existsSync(path.join(its(t), 'acme.index')), lines.length], [comes, comes ? 0 : 1]);
  }
  assert.match(lines[0], / 501 MB/);
});

test('a folder that is written to all the time is left out, and named; one that is at rest again is made again, whole', async () => {
  const s = setup(), lines = [], busy = put(path.join(s.store, 'acme.index', 'log.txt'), ''), goes = put(path.join(s.store, 'acme.notes', 'goes.txt'), 'x');
  put(path.join(s.store, 'acme.notes', 'kept.txt'), 'kept');
  let tries = 0;
  const copyFile = async (from, to) => {
    await fs.promises.copyFile(from, to);
    if (from === busy) { tries++; fs.appendFileSync(busy, 'x'); }
    if (from === goes) fs.rmSync(goes);
  };
  assert.strictEqual(await copy(s, { copyFile, log: (l) => lines.push(l) }), true);
  assert.deepStrictEqual([tries, list(its(s))], [5, ['acme.notes/kept.txt', 'agentic-works.json', 'state.vscdb', 'workspace.json']]);
  assert.ok(!fs.existsSync(path.join(its(s), 'acme.index')));
  assert.strictEqual(lines.length, 1);
  assert.match(lines[0], /acme\.index .*works\.code-workspace.* written to/);
  // each try counts for the limit: of 250 bytes two tries of 100, and then there are too few for another folder
  const u = setup(), big = put(path.join(u.store, 'acme.index', 'big.bin'), 'x'.repeat(100));
  for (const [name, size] of [['acme.small', 20], ['acme.tool', 101]]) put(path.join(u.store, name, 'a.bin'), 'x'.repeat(size));
  let time = 1000;
  tries = lines.length = 0;
  const written = async (from, to) => { await fs.promises.copyFile(from, to); if (from === big) { tries++; fs.utimesSync(big, 1000, ++time); } };
  assert.strictEqual(await copy(u, { copyFile: written, limit: 270, log: (l) => lines.push(l) }), true);
  assert.deepStrictEqual([tries, list(its(u))], [2, ['acme.small/a.bin', 'agentic-works.json', 'state.vscdb', 'workspace.json']]);
  assert.deepStrictEqual(lines.map((l) => [/acme\.\w+/.exec(l)[0], /written to/.test(l), / 1 MB/.test(l)]), [['acme.index', true, false], ['acme.tool', false, true]]);
});

test('a folder in it that can\'t be read keeps the window where it is', { skip: !!process.getuid && process.getuid() === 0 && 'root may read any' }, async () => {
  const s = setup(), dir = path.join(s.store, 'acme.tool');
  put(path.join(dir, 'a.txt'), 'x');
  fs.chmodSync(dir, 0);
  try { await assert.rejects(copy(s), { code: 'EACCES' }); } finally { fs.chmodSync(dir, 0o700); }
  assert.deepStrictEqual(fs.readdirSync(s.stores), [path.basename(s.store)]);
});

test('a copy that VS Code clears away in part, as it is made, isn\'t used', async () => {
  // it does so once, 30 s after its start, with each folder there whose name isn't as long as its own
  const s = setup(), clears = (name) => async (from, to) => {
    await fs.promises.copyFile(from, to);
    if (from.endsWith('3.txt')) fs.rmSync(path.join(path.dirname(path.dirname(to)), name), { recursive: true });
  };
  for (const name of ['acme.a/1.txt', 'acme.a/2.txt']) put(path.join(s.store, name), 'x');
  put(path.join(s.store, 'acme.b', '3.txt'), 'the last one, as its folder is the larger');
  for (const name of ['acme.a', 'acme.a/1.txt', 'acme.a/2.txt', 'state.vscdb.backup']) {
    put(path.join(s.store, 'state.vscdb.backup'), 'older tabs');
    await assert.rejects(copy(s, { copyFile: clears(name) }), /cleared/, name);
    assert.deepStrictEqual(fs.readdirSync(s.stores), [path.basename(s.store)]);
  }
  // a link that leads nowhere is there all the same
  fs.symlinkSync('nowhere', path.join(s.store, 'acme.a', 'link'));
  assert.strictEqual(await copy(s), true);
  assert.ok(list(its(s)).includes('acme.a/link'));
});

test('a file that goes while the store is copied: made again, without it', async () => {
  const s = setup(), goes = put(path.join(s.store, 'acme.tool', 'goes.txt'), 'x');
  const copyFile = async (from, to) => { if (from === goes) fs.rmSync(goes); await fs.promises.copyFile(from, to); };
  assert.strictEqual(await copy(s, { copyFile }), true);
  assert.deepStrictEqual(list(its(s)), ['agentic-works.json', 'state.vscdb', 'workspace.json']);
});

test('two windows that copy at the same moment: one of them makes it, whole', async () => {
  for (const used of [false, true]) {   // the other window is on its way to the file, or there already
    const s = setup(), theirs = path.join(its(s), 'state.vscdb');
    // it has finished while this one is still at it, as another process would
    const copyFile = async (from, to) => {
      await fs.promises.copyFile(from, to);
      put(theirs, 'the other\'s tabs');
      const { size, mtimeMs } = fs.statSync(theirs);
      put(path.join(its(s), 'agentic-works.json'), JSON.stringify({ run: path.basename(s.run), size: used ? size - 1 : size, mtimeMs }));
    };
    assert.strictEqual(await copy(s, { copyFile }), false);
    assert.deepStrictEqual(fs.readFileSync(theirs, 'utf8'), 'the other\'s tabs');
    assert.deepStrictEqual(fs.readdirSync(s.stores).sort(), [md5(FILE), path.basename(s.store)].sort());
  }
});
