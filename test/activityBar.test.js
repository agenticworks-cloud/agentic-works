'use strict';
// The activity bar read from VS Code's state, and written to it once VS Code has exited (src/activity-bar.py,
// readActivityBar in src/publish.js; note 137).
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { readActivityBar } = require('../src/publish');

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

// a state.vscdb as the installer makes it: ItemTable(key, value), the layout as JSON under PINNED_KEY
const MAKE = [
  'import sqlite3, sys',
  'con = sqlite3.connect(sys.argv[1])',
  'con.execute("CREATE TABLE IF NOT EXISTS ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)")',
  'if sys.argv[2] != "-": con.execute("INSERT INTO ItemTable (key, value) VALUES (?, ?)", ("workbench.activity.pinnedViewlets2", sys.argv[2]))',
  'con.execute("INSERT INTO ItemTable (key, value) VALUES (?, ?)", ("other", "x"))',
  'con.commit()',
  'con.close()',
].join('\n');
let n = 0;
function db(value) {
  const file = path.join(dir, `state-${n++}.vscdb`);
  const r = spawnSync('python3', ['-I', '-c', MAKE, file, value === undefined ? '-' : value], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  return file;
}
const read = (file) => {
  const r = spawnSync('python3', ['-I', SCRIPT, 'read', file], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};

(async () => {
// the shown icons, in their order: pinned ones VS Code has (visible not false), known by name; the rest left out
{
  const layout = [
    { id: 'workbench.view.search', pinned: true, visible: true, order: 1 },
    { id: 'workbench.view.extension.perch', pinned: true, visible: true, order: 2 },
    { id: 'workbench.view.explorer', pinned: true, visible: true, order: 0 },
    { id: 'workbench.view.scm', pinned: false, visible: false },
    { id: 'workbench.view.extension.jay', pinned: true, visible: false, order: 3 },
    { id: 'workbench.view.extension.someone-else', pinned: true, visible: true, order: 4 },
    { id: 'workbench.view.extensions', pinned: true, visible: true },
  ];
  const file = db(JSON.stringify(layout));
  assert.deepStrictEqual(read(file), ['explorer', 'search', 'ai', 'extensions']);
  assert.deepStrictEqual(await readActivityBar(file), ['explorer', 'search', 'ai', 'extensions']);
  // read-only: the database is as it was
  const before = fs.readFileSync(file);
  read(file);
  assert.deepStrictEqual(fs.readFileSync(file), before);
}

// the installer's own default layout reads back as its shown icons
{
  const layout = ['explorer', 'search', 'extensions', 'ai', 'teams', 'email', 'jira'].map((name, i) => ({ name, i }));
  const ids = Object.fromEntries(table(SCRIPT));
  const file = db(JSON.stringify([...layout.map(({ name, i }) => ({ id: ids[name], pinned: true, visible: true, order: i })),
    { id: 'workbench.view.scm', pinned: false, visible: false }]));
  assert.deepStrictEqual(read(file), ['explorer', 'search', 'extensions', 'ai', 'teams', 'email', 'jira']);
}

// null: no database, no entry, an entry that isn't a list
{
  const none = path.join(dir, 'none.vscdb');
  assert.strictEqual(read(none), null);
  assert.strictEqual(fs.existsSync(none), false, 'a missing database is not made');
  assert.ok(readActivityBar(none) instanceof Promise, 'async: python is not waited on in the extension host');
  assert.strictEqual(await readActivityBar(none), null);
  assert.strictEqual(read(db()), null);
  assert.strictEqual(read(db('{nope')), null);
  assert.strictEqual(read(db('{"a": 1}')), null);
  const notDb = path.join(dir, 'not.vscdb');
  fs.writeFileSync(notDb, 'not a database at all, just text that runs long enough to be a header');
  assert.strictEqual(read(notDb), null);
  assert.strictEqual(await readActivityBar(notDb), null);
}

// no python: null
assert.strictEqual(await readActivityBar(db('[]'), { python: path.join(dir, 'no-python-here') }), null);

// ---- apply: once the given process has exited, the activity bar rewritten to the wanted icons
const ids = Object.fromEntries(table(SCRIPT));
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

// ... the same bar written again in another form (VS Code re-serializing it): no change, written
{
  const file = db(installerLayout());
  const atStart = read(file);
  const same = JSON.stringify(entries(file).reverse().map((e) => Object.fromEntries(Object.entries(e).reverse())), null, 1);
  setLayout(file, same);
  const lock = path.join(dir, 'same.lock');
  const r = await apply([file, '["ai"]', '--after-pid', String(await exitedPid()), '--lock', lock, '--expect', JSON.stringify(atStart)],
    (pid) => fs.writeFileSync(lock, JSON.stringify({ pid, wanted: ['ai'] })));
  assert.strictEqual(r.code, 0, r.err);
  assert.deepStrictEqual(read(file), ['ai']);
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
}

console.log('activityBar tests passed');
})().catch((err) => { console.error(err); process.exit(1); });
