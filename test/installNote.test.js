'use strict';
// The note in the window that a company's setup opens before Agentic Works is in (src/installNote.js; docs/notes/810,
// 2026-12-24): a text file in a tab, which says that it is still being installed. Agentic Works closes the tab and removes
// the file, and nothing that a person has written. The home is a temp folder.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { closeInstallNote } = require('../src/installNote');

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
process.exitCode = 1;   // a run that stops before it says how it went fails

const temps = [];
process.on('exit', () => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const HOUR = 60 * 60 * 1000;
// as the installer writes it: nobody may write to it
function write(file, { hours = 0, text = 'Acme Works is still being installed.\n', mode = 0o400 } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  fs.chmodSync(file, mode);
  if (hours) { const at = (Date.now() - hours * HOUR) / 1000; fs.utimesSync(file, at, at); }
}

// A home with the note in it, unless `note` is false (`note`: how it is written), and what the window shows: `groups`, each
// its tabs. `closed` is what was closed, each { files, keep } (keep: the focus stays where it is); `forgot` what was taken
// off File > Open Recent
function window({ note = {}, groups, close } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-install-note-'));
  temps.push(home);
  const own = path.join(home, '.config', 'agentic-works'), folder = path.join(own, 'installing'), file = path.join(folder, 'Installing Acme Works');
  if (note) write(file, note);
  const closed = [], logged = [], forgot = [];
  const tab = (p, more = {}) => ({ label: path.basename(p), isDirty: false, input: { uri: { scheme: 'file', fsPath: p, path: p } }, ...more });
  const all = groups ? groups({ home, own, folder, file, tab }).map((tabs) => ({ tabs })) : [];
  const vscode = {
    window: { tabGroups: { all, close: close || (async (tabs, keep) => { closed.push({ files: tabs.map((t) => t.input.uri.fsPath), keep, there: fs.existsSync(file) }); return true; }) } },
    commands: { executeCommand: async (id, what) => { assert.strictEqual(id, 'vscode.removeFromRecentlyOpened'); forgot.push(what); } },
  };
  return { home, own, folder, file, closed, logged, forgot, vscode, run: () => closeInstallNote({ vscode, home, log: (l) => logged.push(l) }) };
}

test('its tab closes, wherever it is, and the file goes, from File > Open Recent too; the focus stays where it is', async () => {
  const pages = [{ label: 'Walkthrough', input: undefined }, { label: 'Settings', input: { viewType: 'agenticWorks.settings' } }];   // tabs of no file
  const w = window({ groups: ({ file, tab }) => [[tab('/home/me/notes.txt'), ...pages], [tab(file), tab('/home/me/a.js')], [tab(file)]] });
  await w.run();
  assert.deepStrictEqual(w.closed, [{ files: [w.file, w.file], keep: true, there: true }], 'the tabs first, all in one go');
  assert.strictEqual(fs.existsSync(w.folder), false);
  assert.deepStrictEqual([w.forgot, w.logged], [[w.file], []]);
});

// two profiles set up on one folder: VS Code sends the second one's note to the window that has the folder open
test('two notes in the window go together', async () => {
  const w = window({ groups: ({ folder, file, tab }) => [[tab(file), tab(path.join(folder, 'Installing Other Works'))]] });
  const other = path.join(w.folder, 'Installing Other Works');
  write(other);
  await w.run();
  assert.deepStrictEqual([w.closed.map((c) => c.files), fs.existsSync(w.folder)], [[[w.file, other]], false]);
  assert.deepStrictEqual([w.forgot, w.logged], [[w.file, other], []]);
});

test('no other tab closes: a page, a file of the same name or in the same place, one compared with another', async () => {
  const w = window({ groups: ({ home, own, folder, file, tab }) => [[
    tab(path.join(home, 'works', 'Installing Acme Works')), tab(path.join(own, 'company.json')), tab(folder), tab(`${folder}-2/Installing Acme Works`),
    tab(path.join(folder, 'further', 'Installing Acme Works')), tab(path.join(folder, 'notes.txt')), { label: 'Get started', input: { viewType: 'agenticWorks.getStarted' } },
    { label: 'Walkthrough', input: undefined }, { label: 'a ↔ b', input: { original: { fsPath: '/a' }, modified: { fsPath: '/b' } } },
    tab(file, { input: { uri: { scheme: 'vscode-remote', fsPath: file } } }),
  ]] });
  await w.run();
  assert.deepStrictEqual([w.closed, w.forgot, fs.existsSync(w.file)], [[], [], true]);
});

// VS Code proposes the note's folder for a new file that is saved in that window
test('a file the person saved beside it stays, with its tab, and so does what they wrote over the note', async () => {
  const w = window({ groups: ({ folder, file, tab }) => [[tab(file), tab(path.join(folder, 'what the terminal said.txt')), tab(path.join(folder, 'Installing by hand'))]] });
  const his = path.join(w.folder, 'what the terminal said.txt'), named = path.join(w.folder, 'Installing by hand');
  for (const f of [his, named]) write(f, { text: 'his own', mode: 0o644, hours: 100 });
  await w.run();
  assert.deepStrictEqual(w.closed.map((c) => c.files), [[w.file]]);
  assert.deepStrictEqual(fs.readdirSync(w.folder).sort(), ['Installing by hand', 'what the terminal said.txt']);
  // one that nobody may write to, but not named as the installer names it
  fs.chmodSync(his, 0o400);
  await w.run();
  assert.deepStrictEqual(fs.readdirSync(w.folder).sort(), ['Installing by hand', 'what the terminal said.txt']);
  // VS Code asks before it saves over the note, and lets it be written to from then on
  const over = window({ note: { text: 'his own', mode: 0o600, hours: 100 }, groups: ({ file, tab }) => [[tab(file)]] });
  await over.run();
  assert.deepStrictEqual([over.closed, over.forgot, fs.readFileSync(over.file, 'utf8')], [[], [], 'his own']);
});

// VS Code would ask whether to save it
test('a tab the person has typed in stays, and its file with it', async () => {
  const w = window({ groups: ({ file, tab }) => [[tab(file, { isDirty: true })]] });
  await w.run();
  assert.deepStrictEqual([w.closed, w.forgot, fs.existsSync(w.file)], [[], [], true]);
});

test('the file gone already: the tab closes', async () => {
  for (const folder of [false, true]) {
    const w = window({ note: false, groups: ({ file, tab }) => [[tab(file)]] });
    if (folder) fs.mkdirSync(w.folder, { recursive: true });
    await w.run();
    assert.deepStrictEqual([w.closed.length, w.forgot, w.logged, fs.existsSync(w.folder)], [1, [w.file], [], false]);
  }
});

// The run that wrote it may be going on, for a window that shows it: with the file gone it could not say there how it went
test('a note this window does not show stays for a day', async () => {
  const w = window({ note: { hours: 23 }, groups: ({ tab }) => [[tab('/home/me/notes.txt')]] });
  const other = path.join(w.folder, 'Installing Example Works'), later = path.join(w.folder, 'Installing Later Works');
  write(later, { hours: 1 });
  await w.run();
  assert.deepStrictEqual([w.closed, w.forgot, fs.readdirSync(w.folder).length], [[], [], 2]);
  write(other, { hours: 25 });
  await w.run();
  assert.deepStrictEqual([w.closed, w.forgot, fs.readdirSync(w.folder).sort()], [[], [other], ['Installing Acme Works', 'Installing Later Works']], 'the day-old one goes');
  for (const f of [w.file, later]) fs.utimesSync(f, 0, 0);
  await w.run();
  assert.deepStrictEqual([w.forgot.slice(1).sort(), fs.existsSync(w.folder), w.logged], [[w.file, later], false, []], 'the folder with the last');
  // one that this window shows doesn't take another's with it
  const two = window({ groups: ({ file, tab }) => [[tab(file)]] });
  write(path.join(two.folder, 'Installing Example Works'));
  await two.run();
  assert.deepStrictEqual([two.closed.length, two.forgot, fs.readdirSync(two.folder)], [1, [two.file], ['Installing Example Works']]);
});

test('no note, as on nearly every start: nothing is closed, made or said', async () => {
  const w = window({ note: false, groups: ({ tab }) => [[tab('/home/me/notes.txt')]] });
  await w.run();
  assert.deepStrictEqual([w.closed, w.forgot, w.logged, fs.readdirSync(w.home)], [[], [], [], []]);
  // an empty folder stays: a run may be about to write in it
  fs.mkdirSync(w.folder, { recursive: true });
  await w.run();
  assert.deepStrictEqual([w.forgot, w.logged, fs.existsSync(w.folder)], [[], [], true]);
  // and a note that another window's start has removed meanwhile, as a link to nowhere is: listed, and not there
  fs.symlinkSync(path.join(w.home, 'nowhere'), path.join(w.folder, 'Installing Acme Works'));
  await w.run();
  assert.deepStrictEqual([w.forgot, w.logged], [[], []]);
});

test('a tab that would not close keeps its file, so that the run can still say how it went there', async () => {
  let w = window({ groups: ({ file, tab }) => [[tab(file)]], close: async () => { throw new Error('no such tab'); } });
  await w.run();
  assert.deepStrictEqual([fs.existsSync(w.file), w.forgot, w.logged], [true, [], ['Agentic Works could not close the note of its installation: no such tab']]);
  w = window({ groups: ({ file, tab }) => [[tab(file)]], close: async () => false });
  await w.run();
  assert.deepStrictEqual([fs.existsSync(w.file), w.forgot, w.logged], [true, [], []]);
});

test('a file that cannot be removed, or taken off File > Open Recent, is logged', async () => {
  let w = window({ groups: ({ file, tab }) => [[tab(file)]] });
  w.vscode.commands.executeCommand = async () => { throw new Error('no such command'); };
  await w.run();
  assert.deepStrictEqual([fs.existsSync(w.folder), w.logged], [false, ['Agentic Works could not remove the note of its installation: no such command']]);
  if (process.getuid && process.getuid() !== 0) {
    w = window({ groups: ({ file, tab }) => [[tab(file)]] });
    fs.chmodSync(w.folder, 0o500);
    await w.run();
    fs.chmodSync(w.folder, 0o700);
    assert.strictEqual(w.closed.length, 1);
    assert.strictEqual(w.logged.length, 1);
    assert.match(w.logged[0], /^Agentic Works could not remove the note of its installation: EACCES/);
  }
});

(async () => {
  let failed = 0;
  for (const t of tests) {
    try { await t.fn(); console.log(`ok - ${t.name}`); } catch (err) { failed++; console.log(`not ok - ${t.name}\n${(err && err.stack) || err}`); }
  }
  console.log(failed ? `${failed} of ${tests.length} failed` : `${tests.length} passed`);
  process.exitCode = failed ? 1 : 0;
})();
