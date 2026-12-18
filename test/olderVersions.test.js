'use strict';
// The look (src/olderVersions.js, docs/notes/131-folders-under-one-name.md): is an older Agentic Works, or one of the
// extensions it came from, installed in any kind of VS Code, or still running.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { FOLDERS, OURS, STANDALONE, extensionLists, profileLists, olderInstalled, olderRunning } = require('../src/olderVersions');
const { oldPlaces } = require('../src/places');

const temps = [];
process.on('exit', () => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const tests = [];
const test = (name, fn) => tests.push({ name, fn });

function setup() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-older-'));
  temps.push(home);
  const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  const extDir = path.join(home, '.vscode', 'extensions');
  // An installed extension: its folder (with a package.json when given) and its entry in a list.
  const install = (id, version, { pkg, dir = extDir, entry } = {}) => {
    const rel = `${id}-${version}`;
    fs.mkdirSync(path.join(dir, rel), { recursive: true });
    if (pkg !== undefined) put(path.join(dir, rel, 'package.json'), typeof pkg === 'string' ? pkg : JSON.stringify(pkg));
    const list = path.join(dir, 'extensions.json');
    const now = fs.existsSync(list) ? JSON.parse(fs.readFileSync(list, 'utf8')) : [];
    now.push(entry || { identifier: { id }, version, relativeLocation: rel });
    put(list, JSON.stringify(now));
    return list;
  };
  return { home, put, install, extDir };
}

test('every kind\'s list is found', () => {
  const s = setup();
  const dirs = ['.vscode', '.cursor', '.vscode-server', '.local/share/code-server', '.local/share/code-serve-web',
    '.local/share/agentic-works/acme-works'].map((d) => path.join(s.home, d, 'extensions'));
  for (const d of dirs) s.put(path.join(d, 'extensions.json'), '[]');
  fs.mkdirSync(path.join(s.home, '.local', 'share', 'agentic-works', 'jira'), { recursive: true });
  assert.deepStrictEqual(extensionLists(s.home).sort(), dirs.map((d) => path.join(d, 'extensions.json')).sort());
});

test('a standalone extension listed with its folder is older', () => {
  const s = setup();
  const list = s.install('seanahn.perch-audio', '0.3.5');
  assert.deepStrictEqual(olderInstalled({ home: s.home }),
    { older: [{ id: 'seanahn.perch-audio', version: '0.3.5', list }], unreadable: [] });
  assert.ok(STANDALONE.includes('seanahn.perch-audio'));
});

test('each extension it came from is older', () => {
  // note 131's list, as the note gives it
  const ids = ['seanahn.perch', 'seanahn.perch-audio', 'seanahn.chirp', 'seanahn.jay', 'seanahn.jay-spike', 'seanahn.kestrel',
    'seanahn.kestrel-prs', 'seanahn.gannet', 'fennets.perch', 'fennets.perch-audio'];
  for (const id of ids) {
    const s = setup();
    const list = s.install(id, '0.1.0');
    assert.deepStrictEqual(olderInstalled({ home: s.home }), { older: [{ id, version: '0.1.0', list }], unreadable: [] }, id);
  }
});

test("a kind's dot-folder that is a link is looked in", () => {
  const s = setup();
  // ~/.vscode-server kept elsewhere and linked, as where the home is small
  const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-older-elsewhere-'));
  temps.push(elsewhere);
  s.install('seanahn.chirp', '1.0.0', { dir: path.join(elsewhere, 'extensions') });
  fs.symlinkSync(elsewhere, path.join(s.home, '.vscode-server'));
  const list = path.join(s.home, '.vscode-server', 'extensions', 'extensions.json');
  assert.deepStrictEqual(extensionLists(s.home), [list]);
  assert.deepStrictEqual(olderInstalled({ home: s.home }), { older: [{ id: 'seanahn.chirp', version: '1.0.0', list }], unreadable: [] });
});

test('ids compare in lower case', () => {
  const s = setup();
  s.install('SeanAhn.Chirp', '1.0.0');
  assert.strictEqual(olderInstalled({ home: s.home }).older.length, 1);
});

test('a listed extension whose folder is gone isn\'t installed', () => {
  const s = setup();
  s.put(path.join(s.extDir, 'extensions.json'),
    JSON.stringify([{ identifier: { id: 'seanahn.jay' }, version: '1.0.0', relativeLocation: 'seanahn.jay-1.0.0' }]));
  assert.deepStrictEqual(olderInstalled({ home: s.home }), { older: [], unreadable: [] });
});

test('an extension folder no list names isn\'t installed', () => {
  const s = setup();
  fs.mkdirSync(path.join(s.extDir, 'seanahn.jay-1.0.0'), { recursive: true });
  s.put(path.join(s.extDir, 'extensions.json'), '[]');
  assert.deepStrictEqual(olderInstalled({ home: s.home }), { older: [], unreadable: [] });
});

test('Audio 1.0.0 is older; one with the new folders isn\'t', () => {
  for (const id of OURS) {
    const s = setup();
    s.install(id, '1.0.0', { pkg: { name: 'x', version: '1.0.0' } });
    assert.deepStrictEqual(olderInstalled({ home: s.home }).older.map((o) => o.id), [id]);

    const n = setup();
    n.install(id, '2.0.0', { pkg: { name: 'x', agenticWorksFolders: FOLDERS } });
    assert.deepStrictEqual(olderInstalled({ home: n.home }), { older: [], unreadable: [] });

    const low = setup();
    low.install(id, '1.5.0', { pkg: { name: 'x', agenticWorksFolders: FOLDERS - 1 } });
    assert.strictEqual(olderInstalled({ home: low.home }).older.length, 1);
  }
});

test('a package.json that can\'t be read is older', () => {
  for (const pkg of [undefined, '{ not json']) {
    const s = setup();
    s.install('agenticworks.agentic-works', '1.1.41', { pkg });
    assert.strictEqual(olderInstalled({ home: s.home }).older.length, 1);
  }
});

test('the folder is found by relativeLocation, else location.fsPath or location.path', () => {
  const s = setup();
  const id = 'agenticworks.agentic-works';
  const other = path.join(s.home, 'elsewhere');
  const at = (name) => { const d = path.join(other, name); fs.mkdirSync(d, { recursive: true }); s.put(path.join(d, 'package.json'), '{}'); return d; };
  const rel = at('rel');
  const fsPath = at('fs');
  const pathOnly = at('path');
  const str = at('str');
  // relativeLocation wins over a location, which here names no folder
  s.put(path.join(s.extDir, 'extensions.json'), JSON.stringify([
    { identifier: { id }, version: '2.0.0', relativeLocation: path.relative(s.extDir, rel), location: { fsPath: path.join(other, 'nope') } },
    { identifier: { id }, version: '2.0.0', location: { $mid: 1, fsPath, path: str, scheme: 'file' } },
    { identifier: { id }, version: '2.0.0', location: { path: pathOnly } },
    { identifier: { id }, version: '2.0.0', location: str },
  ]));
  // Each folder holds an old package.json: one found is older, one not found isn't installed.
  assert.strictEqual(olderInstalled({ home: s.home }).older.length, 4);
});

test('a list that can\'t be read keeps the old places', () => {
  const s = setup();
  const list = path.join(s.extDir, 'extensions.json');
  s.put(list, '{ broken');
  assert.deepStrictEqual(olderInstalled({ home: s.home }), { older: [], unreadable: [list] });
  s.put(list, '{"not":"an array"}');
  assert.deepStrictEqual(olderInstalled({ home: s.home }).unreadable, [list]);
});

test('a live pid in an old open-tabs file is running; a dead one isn\'t', () => {
  const s = setup();
  const old = oldPlaces(s.home);
  const live = path.join(old.openTabs, `${process.pid}.json`);
  s.put(live, '{}');
  s.put(path.join(old.openTabs, '999999999.json'), '{}');
  s.put(path.join(old.openTabs, 'notes.txt'), 'x');
  assert.deepStrictEqual(olderRunning({ home: s.home }), [{ file: live, pid: process.pid }]);

  const w = setup();
  const wo = oldPlaces(w.home);
  const sock = path.join(wo.secretWindows, `window-${process.pid}.sock`);
  w.put(sock, '');
  w.put(path.join(wo.secretWindows, 'window-999999999.sock'), '');
  w.put(path.join(wo.secretWindows, 'handles.key'), 'K');
  assert.deepStrictEqual(olderRunning({ home: w.home }), [{ file: sock, pid: process.pid }]);

  const c = setup();
  const co = oldPlaces(c.home);
  const copy = path.join(co.copiesOpen, `teams-${process.pid}.json`);
  c.put(copy, '{}');
  c.put(path.join(co.copiesOpen, 'teams-999999999.json'), '{}');
  assert.deepStrictEqual(olderRunning({ home: c.home }), [{ file: copy, pid: process.pid }]);
});

// the open-sessions files of each Claude config folder: ~/.claude's and each profile's
test("a live pid in a profile's old open-tabs folder is running", () => {
  const s = setup();
  const tabs = path.join(s.home, '.config', 'agentic-works', 'profiles', 'p1', 'claude', 'perch-open-tabs');
  const live = path.join(tabs, `${process.pid}.json`);
  s.put(live, '{}');
  s.put(path.join(tabs, '999999999.json'), '{}');
  assert.deepStrictEqual(olderRunning({ home: s.home }), [{ file: live, pid: process.pid }]);
  // one that can't be read may run
  assert.deepStrictEqual(olderRunning({ home: s.home, fs: failing('EACCES', [tabs], ['readdirSync']) }), [{ file: tabs, pid: null }]);

  // a profile's that links to ~/.claude's is that one, looked at once
  const t = setup();
  const own = oldPlaces(t.home).openTabs;
  t.put(path.join(own, `${process.pid}.json`), '{}');
  const cfg = path.join(t.home, '.config', 'agentic-works', 'profiles', 'p1', 'claude');
  fs.mkdirSync(cfg, { recursive: true });
  fs.symlinkSync(own, path.join(cfg, 'perch-open-tabs'));
  assert.deepStrictEqual(olderRunning({ home: t.home }), [{ file: path.join(own, `${process.pid}.json`), pid: process.pid }]);
});

test('olderRunning takes its own alive', () => {
  const s = setup();
  const old = oldPlaces(s.home);
  const f = path.join(old.openTabs, '42.json');
  s.put(f, '{}');
  assert.deepStrictEqual(olderRunning({ home: s.home, alive: (pid) => pid === 42 }), [{ file: f, pid: 42 }]);
  assert.deepStrictEqual(olderRunning({ home: s.home, alive: () => false }), []);
});

// An `fs` that fails with `code` for the given methods on the given paths (a chmod 000 doesn't hold for root).
function failing(code, paths, methods = ['statSync', 'readFileSync', 'readdirSync']) {
  const wrapped = { ...fs };
  for (const m of methods) {
    wrapped[m] = (p, ...rest) => {
      if (paths.includes(String(p))) throw Object.assign(new Error(`${code}: ${p}`), { code });
      return fs[m](p, ...rest);
    };
  }
  return wrapped;
}

test('a list in a folder that can\'t be searched is unreadable, not absent', () => {
  const s = setup();
  const list = s.install('seanahn.jay', '1.0.0');
  const got = olderInstalled({ home: s.home, fs: failing('EACCES', [list], ['statSync', 'readFileSync']) });
  assert.deepStrictEqual(got, { older: [], unreadable: [list] });
  const got2 = olderInstalled({ home: s.home, fs: failing('EACCES', [list], ['readFileSync']) });
  assert.deepStrictEqual(got2, { older: [], unreadable: [list] });
});

test('a dot-folder that can\'t be entered is skipped, not a block', () => {
  const s = setup();
  s.install('seanahn.jay', '1.0.0');
  fs.mkdirSync(path.join(s.home, '.docker'));
  fs.mkdirSync(path.join(s.home, '.local', 'share', 'other'), { recursive: true });
  const denied = [path.join(s.home, '.docker', 'extensions'), path.join(s.home, '.local', 'share', 'other', 'extensions')];
  const got = olderInstalled({ home: s.home, fs: failing('EACCES', denied, ['statSync']) });
  assert.deepStrictEqual(got.unreadable, []);
  assert.strictEqual(got.older.length, 1);
});

test('a parent folder that can\'t be listed is unreadable, not empty', () => {
  const s = setup();
  s.install('seanahn.kestrel', '1.0.0');
  const parents = [s.home, path.join(s.home, '.config'), path.join(s.home, 'Library', 'Application Support'),
    path.join(s.home, '.local', 'share'), path.join(s.home, '.local', 'share', 'agentic-works')];
  for (const p of parents) fs.mkdirSync(p, { recursive: true });
  for (const p of parents) {
    const got = olderInstalled({ home: s.home, fs: failing('EACCES', [p], ['readdirSync']) });
    assert.ok(got.unreadable.includes(p), `${p} is reported unreadable`);
    assert.strictEqual(new Set(got.unreadable).size, got.unreadable.length, 'each once');
  }
  // one that is missing is just absent
  const bare = setup();
  assert.deepStrictEqual(olderInstalled({ home: bare.home }), { older: [], unreadable: [] });
});

test('an extension folder that can\'t be checked counts as installed', () => {
  const s = setup();
  s.install('seanahn.jay', '1.0.0');
  s.install('agenticworks.agentic-works', '2.0.0', { pkg: { agenticWorksFolders: FOLDERS } });
  const denied = [path.join(s.extDir, 'seanahn.jay-1.0.0'), path.join(s.extDir, 'agenticworks.agentic-works-2.0.0')];
  denied.push(path.join(denied[1], 'package.json')); // its package.json can't be read either, so it is older too
  const got = olderInstalled({ home: s.home, fs: failing('EACCES', denied, ['statSync', 'readFileSync']) });
  assert.deepStrictEqual(got.older.map((o) => o.id).sort(), ['agenticworks.agentic-works', 'seanahn.jay']);
});

test('an old folder that can\'t be read may be running', () => {
  const s = setup();
  const old = oldPlaces(s.home);
  fs.mkdirSync(old.openTabs, { recursive: true });
  fs.mkdirSync(old.copiesOpen, { recursive: true });
  const got = olderRunning({ home: s.home, fs: failing('EACCES', [old.openTabs], ['readdirSync']) });
  assert.deepStrictEqual(got, [{ file: old.openTabs, pid: null }]);
  assert.deepStrictEqual(olderRunning({ home: s.home }), []);
});

// Agentic Works' profiles folder that is there but can't be listed: its profiles' old folders can't be found, so a
// window of one may run. Only ENOENT and ENOTDIR mean it isn't there
test('a profiles folder that can\'t be listed may hold a running window', () => {
  const s = setup();
  const profiles = path.join(s.home, '.config', 'agentic-works', 'profiles');
  fs.mkdirSync(path.join(profiles, 'p1', 'claude', 'perch-open-tabs'), { recursive: true });
  assert.deepStrictEqual(olderRunning({ home: s.home, fs: failing('EACCES', [profiles], ['readdirSync']) }), [{ file: profiles, pid: null }]);
  assert.deepStrictEqual(olderRunning({ home: s.home }), []);
  // one that is missing, or isn't a folder, has no profiles
  const t = setup();
  assert.deepStrictEqual(olderRunning({ home: t.home }), []);
  t.put(path.join(t.home, '.config', 'agentic-works', 'profiles'), 'a file');
  assert.deepStrictEqual(olderRunning({ home: t.home }), []);
});

function profileSetup() {
  const s = setup();
  const profile = path.join(s.home, '.config', 'acme-works', 'User', 'profiles', '1a2b3c', 'extensions.json');
  return { ...s, profile };
}

test('a VS Code profile\'s list names an older one', () => {
  const s = profileSetup();
  s.put(path.join(s.extDir, 'extensions.json'), '[]');
  fs.mkdirSync(path.join(s.extDir, 'seanahn.perch-0.7.51'), { recursive: true });
  s.put(s.profile, JSON.stringify([{ identifier: { id: 'seanahn.perch' }, version: '0.7.51', relativeLocation: 'seanahn.perch-0.7.51' }]));
  assert.deepStrictEqual(olderInstalled({ home: s.home }),
    { older: [{ id: 'seanahn.perch', version: '0.7.51', list: s.profile }], unreadable: [] });
  const lists = ['.config/acme-works/User', 'Library/Application Support/acme-works/User', '.acme/data/User',
    '.local/share/acme/User', '.local/share/acme/data/User', '.local/share/agentic-works/acme/data/User']
    .map((u) => path.join(s.home, u, 'profiles', 'p1', 'extensions.json'));
  for (const l of lists) s.put(l, '[]');
  assert.deepStrictEqual(profileLists(s.home).sort(), [...lists, s.profile].sort());
});

test('a profile entry\'s folder is its location when no extensions folder holds it', () => {
  const s = profileSetup();
  const dir = path.join(s.home, 'elsewhere', 'seanahn.jay-1.0.0');
  fs.mkdirSync(dir, { recursive: true });
  s.put(s.profile, JSON.stringify([{ identifier: { id: 'seanahn.jay' }, version: '1.0.0', location: { fsPath: dir } }]));
  assert.strictEqual(olderInstalled({ home: s.home }).older.length, 1);
});

test('a profile\'s entry whose folder is gone isn\'t installed', () => {
  const s = profileSetup();
  s.put(path.join(s.extDir, 'extensions.json'), '[]');
  s.put(s.profile, JSON.stringify([{ identifier: { id: 'seanahn.perch' }, version: '0.7.51', relativeLocation: 'seanahn.perch-0.7.51' }]));
  assert.deepStrictEqual(olderInstalled({ home: s.home }), { older: [], unreadable: [] });
});

test('a profile list that can\'t be read keeps the old places', () => {
  const s = profileSetup();
  s.put(s.profile, '{ broken');
  assert.deepStrictEqual(olderInstalled({ home: s.home }), { older: [], unreadable: [s.profile] });
  const t = profileSetup();
  t.put(t.profile, '[]');
  assert.deepStrictEqual(olderInstalled({ home: t.home, fs: failing('EACCES', [t.profile], ['readFileSync']) }),
    { older: [], unreadable: [t.profile] });
});

test('this version says it has the new folders', () => {
  assert.strictEqual(require('../package.json').agenticWorksFolders, FOLDERS);
  assert.strictEqual(require('../parts/agents/audio/package.json').agenticWorksFolders, FOLDERS);
});

(() => {
  let failed = 0;
  for (const { name, fn } of tests) {
    try {
      fn();
    } catch (e) {
      failed++;
      console.log(`not ok - ${name}\n${e.stack}`);
    }
  }
  if (failed) { console.log(`${failed} of ${tests.length} failed`); process.exit(1); }
  console.log('olderVersions.test.js passed');
})();
