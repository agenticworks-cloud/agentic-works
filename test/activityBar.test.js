'use strict';
// The activity bar read from VS Code's state, the window's own profile's, and written to it once VS Code has exited
// (src/activity-bar.py, readActivityBar in src/publish.js; note 822).
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { readActivityBar } = require('../src/publish');
const { userFolder: makeUserFolder, state, PINNED, OWN_STATE } = require('./userFolder');

const root = path.join(__dirname, '..');
const SCRIPT = path.join(root, 'src', 'activity-bar.py');
const INSTALLER = path.join(root, 'installer', 'agentic-works-install-helper');

// The ACTIVITY_BAR table of a Python file: its ("name", "container") pairs, in order.
function table(file) {
  const text = fs.readFileSync(file, 'utf8');
  const m = text.match(/^ACTIVITY_BAR = \[\n([\s\S]*?)^\]/m);
  assert.ok(m, `${file} has an ACTIVITY_BAR table`);
  return [...m[1].matchAll(/\("([^"]+)", "([^"]+)"\)/g)].map((x) => [x[1], x[2]]);
}

// the script's copy of the installer's table is the same table
{
  const installer = table(INSTALLER);
  assert.ok(installer.length >= 10, 'the installer table was read');
  assert.deepStrictEqual(table(SCRIPT), installer);
}

const has = spawnSync('python3', ['--version']);
if (has.error) {
  console.log('activityBar tests: skip the reads: python3 not installed');
  process.exit(0);
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-activity-bar-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));

const HERE = '0123456789abcdef';
let n = 0;
const userFolder = (profiles) => makeUserFolder(path.join(dir, `user-${n++}`), profiles);
const defaultDb = (user) => path.join(user, 'globalStorage', 'state.vscdb');
// the default profile's database of a new User folder, this install's, with the icon list given (undefined: none)
const db = (value) => defaultDb(userFolder({ '': { [OWN_STATE]: state(HERE), other: 'x', ...(value === undefined ? {} : { [PINNED]: value }) } }));
// what the script reads for an install: { db, bar }, or null
const readFor = (user, id) => {
  const r = spawnSync('python3', ['-I', SCRIPT, 'read', user, id], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
const userOf = (file) => path.dirname(path.dirname(file));
const read = (file) => { const r = readFor(userOf(file), HERE); return r && r.bar; };

(async () => {
const ids = Object.fromEntries(table(SCRIPT));

// The icons on the bar, as VS Code 1.148 saves them (seen in a real window, 2026-12-23): the pinned ones, in the list's
// order. Dragging an icon moves it in the list and leaves `order`; hiding one unpins it and leaves `visible`, which says
// false of most icons that show. Another extension's icon has no name here
{
  const layout = [
    { id: ids.email, pinned: true, visible: false, order: 9 },
    { id: ids.teams, pinned: true, visible: true, order: 12 },
    { id: ids.search, pinned: false, visible: true, order: 1 },
    { id: ids.repos, pinned: true, visible: false, order: 11 },
    { id: 'workbench.view.extension.someone-else', pinned: true, visible: true, order: 3 },
    { id: ids.ai, pinned: true, visible: true, order: 8 },
    { id: ids.scm, pinned: false, visible: false },
    { id: ids.jira, pinned: true, visible: true },
  ];
  const file = db(JSON.stringify(layout));
  const before = fs.readFileSync(file);
  assert.deepStrictEqual(read(file), ['email', 'teams', 'repos', 'ai', 'jira']);
  assert.deepStrictEqual(await readActivityBar({ userDir: userOf(file), id: HERE }), { db: file, bar: ['email', 'teams', 'repos', 'ai', 'jira'] });
  assert.deepStrictEqual(fs.readFileSync(file), before, 'read-only: the database is as it was');
  // an icon listed twice counts once, and an entry that isn't one is passed over
  assert.deepStrictEqual(read(db(JSON.stringify([null, 'x', layout[5], layout[5], { pinned: true }, layout[0]]))), ['ai', 'email']);
}

// Each profile of a VS Code keeps its own icons, and an extension is told of the default profile's folder whichever it
// runs in: the profile is the one whose Agentic Works state holds this install's id
{
  const layout = (...names) => JSON.stringify(names.map((name, i) => ({ id: ids[name], pinned: true, visible: true, order: i })));
  const user = userFolder({
    '': { [PINNED]: layout('explorer', 'search', 'scm') },                                                  // no Agentic Works
    '-3919205c': { [OWN_STATE]: state('aaaaaaaaaaaaaaaa'), [PINNED]: layout('ai', 'jira') },
    '5a51b756': { [OWN_STATE]: state('bbbbbbbbbbbbbbbb'), [PINNED]: layout('email', 'teams', 'extensions') },
    '7f122d0a': { [OWN_STATE]: state('cccccccccccccccc') },                                                 // no icons saved yet
    '9d00e1f2': { [OWN_STATE]: '{nope', [PINNED]: layout('debug') },
    'b1b2a3d4': { 'acme.other': state('dddddddddddddddd'), [PINNED]: layout('testing') },                   // another extension's state
  });
  const profile = (name) => path.join(user, 'profiles', name, 'globalStorage', 'state.vscdb');
  assert.deepStrictEqual(readFor(user, 'aaaaaaaaaaaaaaaa'), { db: profile('-3919205c'), bar: ['ai', 'jira'] });
  assert.deepStrictEqual(readFor(user, 'bbbbbbbbbbbbbbbb'), { db: profile('5a51b756'), bar: ['email', 'teams', 'extensions'] });
  assert.strictEqual(readFor(user, 'cccccccccccccccc'), null, "none saved: null, not another profile's");
  assert.strictEqual(readFor(user, 'dddddddddddddddd'), null, "another extension's state is not Agentic Works'");
  assert.strictEqual(readFor(user, 'eeeeeeeeeeeeeeee'), null);
  assert.deepStrictEqual(await readActivityBar({ userDir: user, id: 'bbbbbbbbbbbbbbbb' }), { db: profile('5a51b756'), bar: ['email', 'teams', 'extensions'] });
  // a folder name with characters a file pattern would take as its own
  const odd = userFolder({ '': {} });
  const oddUser = path.join(dir, 'user [a-z]* ?#1');
  fs.renameSync(odd, oddUser);
  fs.cpSync(path.join(user, 'profiles'), path.join(oddUser, 'profiles'), { recursive: true });
  assert.deepStrictEqual(readFor(oddUser, 'aaaaaaaaaaaaaaaa').bar, ['ai', 'jira']);
}

// the installer's own default layout reads back as its shown icons
{
  const layout = ['explorer', 'search', 'extensions', 'ai', 'teams', 'email', 'jira'].map((name, i) => ({ name, i }));
  const file = db(JSON.stringify([...layout.map(({ name, i }) => ({ id: ids[name], pinned: true, visible: true, order: i })),
    { id: 'workbench.view.scm', pinned: false, visible: false }]));
  assert.deepStrictEqual(read(file), ['explorer', 'search', 'extensions', 'ai', 'teams', 'email', 'jira']);
}

// null: no database, no entry, an entry that isn't a list
{
  const none = path.join(dir, 'no-user');
  assert.strictEqual(readFor(none, HERE), null);
  assert.strictEqual(fs.existsSync(none), false, 'a missing folder is not made');
  assert.ok(readActivityBar({ userDir: none, id: HERE }) instanceof Promise, 'async: python is not waited on in the extension host');
  assert.strictEqual(await readActivityBar({ userDir: none, id: HERE }), null);
  assert.strictEqual(await readActivityBar({ userDir: null, id: HERE }), null, 'no storage folder');
  assert.strictEqual(read(db()), null);
  assert.strictEqual(read(db('{nope')), null);
  assert.strictEqual(read(db('{"a": 1}')), null);
  const notDb = db();
  fs.writeFileSync(notDb, 'not a database at all, just text that runs long enough to be a header');
  assert.strictEqual(read(notDb), null);
  assert.strictEqual(await readActivityBar({ userDir: userOf(notDb), id: HERE }, { wait: 0 }), null);
}

// VS Code writes its state a moment behind: the id made at an install's first start is on disk half a second later (seen
// in a real window, 1.148), the icons with it. So an id that is in no database yet is looked for during a few seconds
{
  const icons = JSON.stringify([{ id: ids.jira, pinned: true }, { id: ids.ai, pinned: true }]);
  const user = userFolder({ '': { [OWN_STATE]: '{"agenticWorks.firstStart.done":true}', [PINNED]: '[]' }, '5a51b756': { [PINNED]: icons } });
  const reading = readActivityBar({ userDir: user, id: HERE });
  await new Promise((r) => setTimeout(r, 1000));
  makeUserFolder(user, { '5a51b756': { [OWN_STATE]: state(HERE) } });
  assert.deepStrictEqual(await reading, { db: path.join(user, 'profiles', '5a51b756', 'globalStorage', 'state.vscdb'), bar: ['jira', 'ai'] });
  // no longer than the seconds given; and with no database at all (a remote window, a browser), not at all
  const look = (folder, seconds) => {
    const from = Date.now();
    const r = spawnSync('python3', ['-I', SCRIPT, 'read', folder, 'eeeeeeeeeeeeeeee', String(seconds)], { encoding: 'utf8', timeout: 20000 });
    assert.deepStrictEqual([r.status, r.stdout], [0, 'null\n'], r.stderr);
    return Date.now() - from;
  };
  assert.ok(look(user, 1) >= 1000);
  look(path.join(dir, 'no-user'), 60);
}

// no python: null
assert.strictEqual(await readActivityBar({ userDir: userOf(db('[]')), id: HERE }, { python: path.join(dir, 'no-python-here') }), null);

// ---- apply: once the given process has exited, the activity bar rewritten to the wanted icons
const entries = (file) => {
  const r = spawnSync('python3', ['-I', '-c', 'import sqlite3, sys\ncon = sqlite3.connect(sys.argv[1])\n'
    + 'print(con.execute("SELECT value FROM ItemTable WHERE key = ?", ("workbench.activity.pinnedViewlets2",)).fetchone()[0])',
  file], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
const other = (file) => spawnSync('python3', ['-I', '-c', 'import sqlite3, sys\ncon = sqlite3.connect(sys.argv[1])\n'
  + 'print(con.execute("SELECT value FROM ItemTable WHERE key = ?", ("other",)).fetchone()[0])', file], { encoding: 'utf8' }).stdout.trim();
// the helper run as the extension runs it, but waited on: { code, ms, pid }; `started(pid)` runs as soon as it is spawned
function apply(args, started) {
  return new Promise((resolve) => {
    const t = Date.now();
    const child = spawn('python3', ['-I', SCRIPT, 'apply', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', (b) => { err += b; });
    if (started) started(child.pid);
    child.on('exit', (code) => resolve({ code, ms: Date.now() - t, pid: child.pid, err }));
  });
}
// the pid of a process that has exited
const exitedPid = () => new Promise((resolve) => { const c = spawn('true'); c.on('exit', () => resolve(c.pid)); });
const installerLayout = () => JSON.stringify([
  ...['explorer', 'search', 'extensions', 'ai', 'teams'].map((name, i) => ({ id: ids[name], pinned: true, visible: true, order: i })),
  { id: 'workbench.view.scm', pinned: false, visible: false },
  { id: 'workbench.view.extension.someone-else', pinned: true, visible: true, order: 9 },
]);

// a process already gone: written at once; reads back as wanted; the other ACTIVITY_BAR icons hidden, another
// extension's entry and other keys left as they are
{
  const file = db(installerLayout());
  const wanted = ['ai', 'explorer', 'jira'];
  const r = await apply([file, JSON.stringify(wanted), '--after-pid', String(await exitedPid())]);
  assert.strictEqual(r.code, 0, r.err);
  assert.ok(r.ms < 3000, `written at once (${r.ms} ms)`);
  assert.deepStrictEqual(read(file), wanted);
  const e = entries(file);
  assert.deepStrictEqual(e.filter((x) => x.pinned).map((x) => x.id),
    [ids.ai, ids.explorer, ids.jira, 'workbench.view.extension.someone-else']);
  for (const [name, id] of table(SCRIPT)) {
    if (wanted.includes(name)) continue;
    assert.deepStrictEqual(e.find((x) => x.id === id), { id, pinned: false, visible: false }, name);
  }
  assert.deepStrictEqual(e.find((x) => x.id === 'workbench.view.extension.someone-else'),
    { id: 'workbench.view.extension.someone-else', pinned: true, visible: true, order: 9 });
  assert.strictEqual(other(file), 'x');
}

// a database with no activity-bar entry yet: one is written
{
  const file = db();
  const r = await apply([file, '["search","explorer"]', '--after-pid', String(await exitedPid())]);
  assert.strictEqual(r.code, 0, r.err);
  assert.deepStrictEqual(read(file), ['search', 'explorer']);
}

// a running process (a `sleep 2`): nothing written until it exits; then the helper removes its own lock
{
  const file = db(installerLayout());
  const before = fs.readFileSync(file);
  const sleeper = spawn('sleep', ['2']);
  const lock = path.join(dir, 'activity-bar.lock');
  let early;
  const r = await apply([file, '["jira","ai"]', '--after-pid', String(sleeper.pid), '--lock', lock], (pid) => {
    fs.writeFileSync(lock, JSON.stringify({ pid, wanted: ['jira', 'ai'] }));
    setTimeout(() => { early = fs.readFileSync(file); }, 1000);
  });
  assert.strictEqual(r.code, 0, r.err);
  assert.deepStrictEqual(early, before, 'nothing written while the process runs');
  assert.ok(r.ms >= 1800, `waited for it (${r.ms} ms)`);
  assert.deepStrictEqual(read(file), ['jira', 'ai']);
  assert.strictEqual(fs.existsSync(lock), false, "the helper's own lock is removed");
}

// ... looked after often: VS Code started again at once, as a restart to update it does, reads its icons some 0.3 s after
// the old one's end (seen in a real window, 1.148), and must find them written
{
  const waits = spawnSync('python3', ['-I', '-c', ['import runpy, sys', 'own = runpy.run_path(sys.argv[1])["apply"].__globals__', 'slept = []',
    'own["alive"] = lambda pid: len(slept) < 3', 'own["time"].sleep = slept.append', 'own["write"] = lambda *args: (None, None)',
    'own["apply"]("none", ["ai"], 1)', 'print(slept)'].join('\n'), SCRIPT], { encoding: 'utf8' });
  assert.strictEqual(waits.status, 0, waits.stderr);
  assert.deepStrictEqual(JSON.parse(waits.stdout), [0.1, 0.1, 0.1]);
}

// --expect: the bar as read at start. The person changing it while the helper waits: nothing written, their bar kept,
// and the lock marked skipped with the bar found (0600)
const setLayout = (file, value) => {
  const r = spawnSync('python3', ['-I', '-c', 'import sqlite3, sys\ncon = sqlite3.connect(sys.argv[1])\n'
    + 'con.execute("UPDATE ItemTable SET value = ? WHERE key = ?", (sys.argv[2], "workbench.activity.pinnedViewlets2"))\n'
    + 'con.commit()', file, value], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
};
{
  const file = db(installerLayout());
  const atStart = read(file);
  const theirs = JSON.stringify([{ id: ids.jira, pinned: true, visible: true, order: 0 }, { id: ids.explorer, pinned: true, visible: true, order: 1 }]);
  const sleeper = spawn('sleep', ['2']);
  const lock = path.join(dir, 'skipped.lock');
  let helper;
  const r = await apply([file, '["ai"]', '--after-pid', String(sleeper.pid), '--lock', lock, '--expect', JSON.stringify(atStart)], (pid) => {
    helper = pid;
    fs.writeFileSync(lock, JSON.stringify({ pid, wanted: ['ai'] }));
    setTimeout(() => setLayout(file, theirs), 500);   // the person's change, written by VS Code as it exits
  });
  assert.strictEqual(r.code, 0, r.err);
  assert.deepStrictEqual(read(file), ['jira', 'explorer'], "the person's bar is kept");
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(lock, 'utf8')), { pid: helper, wanted: ['ai'], skipped: true, found: ['jira', 'explorer'] });
  assert.strictEqual(fs.statSync(lock).mode & 0o777, 0o600);
  assert.deepStrictEqual(fs.readdirSync(dir).filter((f) => f.startsWith('skipped.lock')), ['skipped.lock']);
}

// ... the same bar written again in another form, as VS Code does when it runs: `order` its own again, `visible` as it was
// before or false, icons hidden or not its own moved among them. No change of the person's: written
{
  const file = db(installerLayout());
  const atStart = read(file);
  const own = { explorer: 0, search: 1, extensions: 4, ai: 8, teams: 12 };
  const again = entries(file).map((e, i) => ({ visible: i % 2 === 0, order: own[Object.keys(ids).find((k) => ids[k] === e.id)], pinned: e.pinned, id: e.id }));
  setLayout(file, JSON.stringify([again.pop(), ...again], null, 1));
  assert.deepStrictEqual(read(file), atStart);
  const lock = path.join(dir, 'same.lock');
  const r = await apply([file, '["ai"]', '--after-pid', String(await exitedPid()), '--lock', lock, '--expect', JSON.stringify(atStart)],
    (pid) => fs.writeFileSync(lock, JSON.stringify({ pid, wanted: ['ai'] })));
  assert.strictEqual(r.code, 0, r.err);
  assert.deepStrictEqual(read(file), ['ai']);
}

// ... an icon only dragged to another place: the person's change, kept
{
  const file = db(installerLayout());
  const atStart = read(file);
  const moved = entries(file);
  moved.unshift(moved.splice(3, 1)[0]);
  setLayout(file, JSON.stringify(moved));
  const lock = path.join(dir, 'dragged.lock');
  const r = await apply([file, '["ai"]', '--after-pid', String(await exitedPid()), '--lock', lock, '--expect', JSON.stringify(atStart)],
    (pid) => fs.writeFileSync(lock, JSON.stringify({ pid, wanted: ['ai'] })));
  assert.strictEqual(r.code, 0, r.err);
  assert.deepStrictEqual(read(file), ['ai', 'explorer', 'search', 'extensions', 'teams']);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(lock, 'utf8')).found, ['ai', 'explorer', 'search', 'extensions', 'teams']);
}

// a lock another helper holds is left; a missing database is not made
{
  const lock = path.join(dir, 'other.lock');
  fs.writeFileSync(lock, JSON.stringify({ pid: 1, wanted: ['ai'] }));
  const none = path.join(dir, 'none-apply.vscdb');
  const r = await apply([none, '["ai"]', '--after-pid', String(await exitedPid()), '--lock', lock]);
  assert.strictEqual(r.code, 0, r.err);
  assert.strictEqual(fs.existsSync(none), false);
  assert.ok(fs.existsSync(lock), "another helper's lock is kept");
}

// a database busy for a moment (another writer): written once it is free
{
  const file = db(installerLayout());
  const hold = spawn('python3', ['-I', '-c', 'import sqlite3, sys, time\ncon = sqlite3.connect(sys.argv[1], isolation_level=None)\n'
    + 'con.execute("BEGIN EXCLUSIVE")\nprint("held", flush=True)\ntime.sleep(2.5)\ncon.execute("COMMIT")', file]);
  await new Promise((resolve) => hold.stdout.once('data', resolve));
  const r = await apply([file, '["explorer"]', '--after-pid', String(await exitedPid())]);
  assert.strictEqual(r.code, 0, r.err);
  assert.deepStrictEqual(read(file), ['explorer']);
}

// bad arguments: nothing waited for, nothing written
{
  const file = db(installerLayout());
  const before = fs.readFileSync(file);
  for (const args of [[file, '{nope', '--after-pid', '1'], [file, '"ai"', '--after-pid', '1'], [file, '["ai"]'],
    [file, '["ai"]', '--after-pid', 'x'], [file, '["ai"]', '--after-pid', '0'],
    [file, '["ai"]', '--after-pid', '1', '--expect', '{nope'], [file, '["ai"]', '--after-pid', '1', '--other', 'x'],
    [file, '["ai"]', '--after-pid', '1', '--after-pid', '2'], [file, '["ai"]', '--after-pid', '1', '--lock']]) {
    const r = await apply(args);
    assert.notStrictEqual(r.code, 0, args.join(' '));
    assert.ok(r.ms < 3000);
  }
  assert.deepStrictEqual(fs.readFileSync(file), before);
  for (const args of [['read'], ['read', userOf(file)], ['read', userOf(file), HERE, 'x'], ['read', userOf(file), HERE, '1', 'x']]) {
    assert.notStrictEqual(spawnSync('python3', ['-I', SCRIPT, ...args]).status, 0, args.join(' '));
  }
}

console.log('activityBar tests passed');
})().catch((err) => { console.error(err); process.exit(1); });
