'use strict';
// The clean-up (src/cleanUp.js, docs/notes/131-folders-under-one-name.md): once nothing older is installed or running,
// the older version's places go, but for one that holds what isn't carried over yet; the new places stay. Every run has
// a temporary home and an env of its own, never process.env: its CLAUDE_CONFIG_DIR may name a real Claude folder.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { cleanUp, settingsFiles } = require('../src/cleanUp');
const { oldPlaces, newPlaces, claudeFolders } = require('../src/places');
const { olderInstalled, olderRunning } = require('../src/olderVersions');
const { OWN_RECORD } = require('../src/skills');
const { entryCommand } = require('../parts/agents/src/secretHookInstall');

const temps = [];
process.on('exit', () => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const exists = (p) => { try { fs.lstatSync(p); return true; } catch (e) { return false; } };
const read = (f) => fs.readFileSync(f, 'utf8');
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

/** Every entry under `dir`, by its path relative to it: a file's text, a link's target, '/' for a folder. */
function snapshot(dir) {
  const out = {};
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      const rel = path.relative(dir, p);
      if (e.isSymbolicLink()) out[rel] = `-> ${fs.readlinkSync(p)}`;
      else if (e.isDirectory()) { out[rel] = '/'; walk(p); }
      else out[rel] = read(p);
    }
  };
  if (exists(dir)) walk(dir);
  return out;
}

const CARRIED = { 'jira-seen': 'copied', 'secret-check': 'copied', 'handles-key': 'copied', 'noted-merges': 'none' };
// the old places, in the order they go, and as the log names them
const ORDER = ['itemClaims', 'openTabs', 'notedMerges', 'ownSkillsRecord', 'chirp', 'cacheKestrel', 'cachePerch', 'jay', 'email', 'repoPages', 'sharePerch'];
const NAMES = ['~/.claude/perch-item-claims', '~/.claude/perch-open-tabs', '~/.claude/perch-noted-merges',
  '~/.config/agentic-works/own-skills.json', '~/.chirp', '~/.cache/kestrel', '~/.cache/perch', '~/.jay',
  '~/.cache/agentic-works/email', '~/.cache/agentic-works/repo-pages', '~/.local/share/perch'];
const deletedLine = (names) => `Deleted the old folders: ${names.join(', ')}.`;

/**
 * A temporary home with the carry-over's record (`carried`, and `installs`; none at all when `carried` is null) and the
 * own skills' new record. `run` cleans it up with the look's own functions, counted in `looked`, and no process alive.
 */
function setup({ carried = CARRIED, installs = {} } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-clean-'));
  temps.push(home);
  const env = { HOME: home, USERPROFILE: home };
  const old = oldPlaces(home);
  const now = newPlaces(home);
  const logs = [];
  const looked = [];
  if (carried) put(now.record, JSON.stringify({ version: 1, carried, installs }));
  put(path.join(home, OWN_RECORD), '{"version":1,"skills":{}}\n');
  const run = (extra = {}) => cleanUp({
    home,
    env,
    log: (l) => logs.push(l),
    alive: () => false,
    installed: (o) => { looked.push('installed'); return olderInstalled(o); },
    running: (o) => { looked.push('running'); return olderRunning(o); },
    ...extra,
  });
  return { home, env, old, now, logs, looked, run };
}

/** Something in each old place; the old secret check's program among it. */
function fillOld(s) {
  const { old } = s;
  put(path.join(old.chirp, 'current.teams'), 'a chat');
  put(path.join(old.chirp, 'chats', 'one.teams'), 'a chat');
  put(path.join(old.jay, 'seen.json'), '{}');
  put(path.join(old.jay, 'issues', 'ACME-1.jira'), 'an issue');
  put(path.join(old.cachePerch, 'handoff', 'one.md'), 'a handoff');
  put(path.join(old.cacheKestrel, 'pr-origin.log'), 'a line');
  put(path.join(old.codeindex, 'installed.json'), '{}');
  put(path.join(old.codeindex, 'models', 'm.bin'), 'a model');
  put(path.join(old.voice, 'installed.json'), '{}');
  put(path.join(old.voice, 'models', 'v.bin'), 'a model');
  put(path.join(old.secretCheck, 'secretHook.js'), '// the older program');
  put(path.join(old.secretCheck, 'check.json'), '{}');
  put(path.join(old.secretWindows, 'handles.key'), 'KEY');
  put(path.join(old.secretWindows, 'window-999999999.sock'), '');
  put(path.join(old.copiesOpen, 'teams-999999999.json'), '{}');
  put(path.join(old.email, 'current.email'), 'a thread');
  put(path.join(old.repoPages, 'current-pr.md'), 'a PR');
  put(path.join(old.itemClaims, 'ACME-1.json'), '{}');
  put(path.join(old.notedMerges, 'abc'), 'noted');
  put(path.join(old.openTabs, '999999999.json'), '{}');
  put(old.ownSkillsRecord, '{"version":1,"skills":{}}\n');
}

// the lists of what needs him (note 630) and of the chat names (note 242), at the top of ~/.cache/agentic-works beside the current files
const LISTS = ['needs-you.teams', 'needs-you.email', 'chat-names.teams'];
/** Something in each new place. */
function fillNew(s) {
  const { now, home } = s;
  for (const f of now.currentFiles) put(f, '# Brought to the front: 2026-12-17T10:00:00Z\n');
  for (const f of LISTS) put(path.join(now.cache, f), '# Needs you\n');
  put(path.join(now.cache, 'copies', 'teams', 'chats', 'one.teams'), 'a chat');
  put(path.join(now.cache, 'copies', 'teams', '.hidden-1'), '');
  put(path.join(now.cache, 'copies', 'jira', 'issues', 'ACME-1.jira'), 'an issue');
  put(path.join(now.cache, 'copies', 'email', 'threads', 'one.email'), 'a thread');
  put(path.join(now.cache, 'copies', 'repos', 'acme', 'tools', 'pr-1.md'), 'a PR');
  put(path.join(now.cache, 'handoff', 'one.md'), 'a handoff');
  put(path.join(now.cache, 'pr-origin.log'), 'a line');
  put(now.jiraSeen, '{}');
  put(path.join(now.codeindex, 'installed.json'), '{}');
  put(path.join(now.voice, 'installed.json'), '{}');
  put(path.join(now.secretCheck, 'check.json'), '{}');
  put(path.join(now.secretWindows, 'handles.key'), 'KEY');
  put(path.join(now.share, 'copies-open', 'teams-1.json'), '{}');
  put(path.join(now.notedMerges, 'abc'), 'noted');
  put(path.join(home, '.claude', 'agentic-works', 'item-claims', 'ACME-1.json'), '{}');
  put(path.join(home, '.claude', 'agentic-works', 'open-tabs', '1.json'), '{}');
}

// an older version's three records in a Claude config folder, in the order they go
const RECORDS = ['perch-item-claims', 'perch-open-tabs', 'perch-noted-merges'];
/** Profile `id`'s Claude folder, with an older version's three records in it; or, with `links`, links to ~/.claude's. */
function profile(s, id, { links = false } = {}) {
  const cfg = path.join(s.home, '.config', 'agentic-works', 'profiles', id, 'claude');
  fs.mkdirSync(cfg, { recursive: true });
  for (const name of RECORDS) {
    if (links) fs.symlinkSync(path.join(s.home, '.claude', name), path.join(cfg, name));
    else put(path.join(cfg, name, 'a-file'), 'old');
  }
  return cfg;
}

const mine = { matcher: 'Bash', hooks: [{ type: 'command', command: 'echo mine' }] };
/** A settings file's text: the user's hook, and an older version's entries, which run the old secret check's program. */
function withOlder(s) {
  const hook = () => ({ type: 'command', command: entryCommand('/usr/bin/node', s.old.secretCheck), timeout: 10 });
  return JSON.stringify({ model: 'opus', hooks: { PreToolUse: [mine, { matcher: '*', hooks: [hook()] }], PostToolUse: [{ matcher: '*', hooks: [hook()] }] } });
}
const cleaned = { model: 'opus', hooks: { PreToolUse: [mine] } };

test('nothing older: the old places go', () => {
  const s = setup();
  fillOld(s);
  const settings = path.join(s.home, '.claude', 'settings.json');
  put(settings, withOlder(s));
  const r = s.run();
  assert.deepStrictEqual(r, { kept: [], deleted: ORDER.map((k) => s.old[k]) });
  for (const [k, p] of Object.entries(s.old)) assert.ok(!exists(p), `${k} is gone`);
  assert.deepStrictEqual(s.logs, [deletedLine(NAMES)]);
  assert.deepStrictEqual(JSON.parse(read(settings)), cleaned, "the older entries are out; the user's stay");
  assert.deepStrictEqual(s.looked, ['installed', 'running']);
});

test('an older one installed: nothing goes, and the log names it', () => {
  const s = setup();
  fillOld(s);
  put(path.join(s.home, '.claude', 'settings.json'), withOlder(s));
  // an older Agentic Works in a code-server's list: its package.json doesn't say it has the new folders
  const ext = path.join(s.home, '.local', 'share', 'code-server', 'extensions');
  put(path.join(ext, 'agenticworks.agentic-works-1.1.45', 'package.json'), JSON.stringify({ name: 'agentic-works', version: '1.1.45' }));
  put(path.join(ext, 'extensions.json'), JSON.stringify([{ identifier: { id: 'agenticworks.agentic-works' }, version: '1.1.45', relativeLocation: 'agenticworks.agentic-works-1.1.45' }]));
  const before = snapshot(s.home);
  assert.deepStrictEqual(s.run(), { kept: ORDER.map((k) => s.old[k]), deleted: [] });
  assert.deepStrictEqual(snapshot(s.home), before, 'nothing is changed, the settings file neither');
  assert.deepStrictEqual(s.logs, ['Kept the old folders: agenticworks.agentic-works 1.1.45 is installed (~/.local/share/code-server/extensions/extensions.json).']);

  // each older one is named, and a list that can't be read keeps them too
  s.logs.length = 0;
  const list = path.join(s.home, '.cursor', 'extensions', 'extensions.json');
  const older = [{ id: 'agenticworks.agentic-works-audio', version: '1.0.0', list }, { id: 'agenticworks.agentic-works', list }];
  assert.deepStrictEqual(s.run({ installed: () => ({ older, unreadable: [list] }) }).deleted, []);
  assert.deepStrictEqual(snapshot(s.home), before);
  assert.deepStrictEqual(s.logs, ['Kept the old folders: agenticworks.agentic-works-audio 1.0.0 is installed (~/.cursor/extensions/extensions.json); '
    + "agenticworks.agentic-works is installed (~/.cursor/extensions/extensions.json); ~/.cursor/extensions/extensions.json can't be read."]);
});

test("a list of extensions that can't be read keeps them, with nothing older found", () => {
  const s = setup();
  fillOld(s);
  put(path.join(s.home, '.claude', 'settings.json'), withOlder(s));
  // cut short, as VS Code may leave it: whether it names an older one can't be told
  put(path.join(s.home, '.vscode', 'extensions', 'extensions.json'), '[{"identifier":');
  const before = snapshot(s.home);
  assert.deepStrictEqual(s.run(), { kept: ORDER.map((k) => s.old[k]), deleted: [] });
  assert.deepStrictEqual(snapshot(s.home), before, 'nothing is changed, the settings file neither');
  assert.deepStrictEqual(s.logs, ["Kept the old folders: ~/.vscode/extensions/extensions.json can't be read."]);
});

test('nothing is deleted while an older window runs', () => {
  const s = setup();
  fillOld(s);
  put(path.join(s.old.openTabs, '4242.json'), '{}');
  const before = snapshot(s.home);
  assert.deepStrictEqual(s.run({ alive: (pid) => pid === 4242 }), { kept: ORDER.map((k) => s.old[k]), deleted: [] });
  assert.deepStrictEqual(snapshot(s.home), before);
  assert.deepStrictEqual(s.logs, ['Kept the old folders: an older window is still running (process 4242, ~/.claude/perch-open-tabs/4242.json).']);

  // an old folder that can't be read may hold one
  s.logs.length = 0;
  assert.deepStrictEqual(s.run({ running: () => [{ file: s.old.copiesOpen, pid: null }] }).deleted, []);
  assert.deepStrictEqual(snapshot(s.home), before);
  assert.deepStrictEqual(s.logs, ["Kept the old folders: ~/.local/share/perch/copies-open can't be read."]);

  // once that window is gone, they go
  assert.deepStrictEqual(s.run().kept, []);
  for (const [k, p] of Object.entries(s.old)) assert.ok(!exists(p), `${k} is gone`);
});

test('a thing off the record keeps its folder', () => {
  // jira-seen off it keeps ~/.jay, and the rest go
  const { 'jira-seen': _seen, ...rest } = CARRIED;
  const s = setup({ carried: rest });
  fillOld(s);
  assert.deepStrictEqual(s.run(), { kept: [s.old.jay], deleted: ORDER.filter((k) => k !== 'jay').map((k) => s.old[k]) });
  assert.strictEqual(read(path.join(s.old.jay, 'seen.json')), '{}');
  for (const k of ORDER.filter((k) => k !== 'jay')) assert.ok(!exists(s.old[k]), `${k} is gone`);
  assert.deepStrictEqual(s.logs, [deletedLine(NAMES.filter((n) => n !== '~/.jay')), 'Kept the old folders: ~/.jay, until jira-seen is carried over.']);

  // each of the others keeps its own: the noted merges their record; the secret check's settings and the handles' key
  // their folders, and so the old share folder, the rest of which goes
  for (const [item, place, name] of [['noted-merges', 'notedMerges', '~/.claude/perch-noted-merges'],
    ['secret-check', 'secretCheck', '~/.local/share/perch/secret-check'], ['handles-key', 'secretWindows', '~/.local/share/perch/secret-windows']]) {
    const { [item]: _off, ...others } = CARRIED;
    const t = setup({ carried: others });
    fillOld(t);
    assert.deepStrictEqual(t.run().kept, [t.old[place]], item);
    assert.ok(exists(t.old[place]), item);
    for (const k of ORDER.filter((k) => k !== place && k !== 'sharePerch')) assert.ok(!exists(t.old[k]), `${item}: ${k} is gone`);
    if (place !== 'notedMerges') assert.deepStrictEqual(fs.readdirSync(t.old.sharePerch), [path.basename(t.old[place])], item);
    assert.deepStrictEqual(t.logs.slice(1), [`Kept the old folders: ${name}, until ${item} is carried over.`], item);
  }
});

test("the code index's old install stays until the new place has installed.json", () => {
  for (const [k, what] of [['codeindex', 'code search'], ['voice', 'voice input']]) {
    const s = setup();
    fillOld(s);
    put(s.now.record, JSON.stringify({ version: 1, carried: CARRIED, installs: { [k]: { models: path.join(s.old[k], 'models') } } }));
    put(path.join(s.now[k], 'models', 'm.bin'), 'a model');   // an install begun at the new place, not done
    assert.deepStrictEqual(s.run().kept, [s.old[k]], k);
    assert.ok(exists(path.join(s.old[k], 'installed.json')) && exists(path.join(s.old[k], 'models')), k);
    assert.deepStrictEqual(fs.readdirSync(s.old.sharePerch), [k], `${k}: the rest of the old share folder went`);
    assert.deepStrictEqual(s.logs.slice(1), [`Kept the old folders: ~/.local/share/perch/${k}, until ${what} is set up in its new folder.`]);

    // the install at the new place done: the old one goes, and the old share folder with it
    put(path.join(s.now[k], 'installed.json'), '{}');
    s.logs.length = 0;
    assert.deepStrictEqual(s.run(), { kept: [], deleted: [s.old.sharePerch] }, k);
    assert.deepStrictEqual(s.logs, [deletedLine(['~/.local/share/perch'])]);
    assert.ok(exists(path.join(s.now[k], 'installed.json')) && exists(path.join(s.now[k], 'models', 'm.bin')), 'the new install stays');
  }

  // no record yet: nothing is carried over, and whether the old installs are is not known, so they stay too
  const n = setup({ carried: null });
  fillOld(n);
  const kept = ['notedMerges', 'jay', 'codeindex', 'secretCheck', 'secretWindows', 'voice'].map((k) => n.old[k]);
  assert.deepStrictEqual(n.run().kept, kept);
  for (const p of kept) assert.ok(exists(p), p);
});

test("the old secret check stays while a file it can't write runs it", () => {
  const s = setup();
  fillOld(s);
  const settings = path.join(s.home, '.claude', 'settings.json');
  const body = withOlder(s);
  put(settings, body);
  fs.chmodSync(settings, 0o444);
  assert.deepStrictEqual(s.run().kept, [s.old.secretCheck]);
  assert.strictEqual(read(settings), body, 'the file is left as it was');
  assert.strictEqual(read(path.join(s.old.secretCheck, 'secretHook.js')), '// the older program', 'the program its entries run stays');
  assert.deepStrictEqual(fs.readdirSync(s.old.sharePerch), ['secret-check'], 'the rest of the old share folder went');
  assert.deepStrictEqual(s.logs.slice(1), ['Kept the old folders: ~/.local/share/perch/secret-check, which ~/.claude/settings.json (read-only) may still run.']);

  // so may a file that can't be read, or isn't plain JSON
  const profile = path.join(s.home, '.config', 'agentic-works', 'profiles', 'p1', 'claude', 'settings.json');
  put(profile, '{ // mine\n}');
  const config = path.join(s.home, 'claude-config');
  fs.mkdirSync(path.join(config, 'settings.json'), { recursive: true });
  s.logs.length = 0;
  assert.deepStrictEqual(s.run({ env: { ...s.env, CLAUDE_CONFIG_DIR: config } }), { kept: [s.old.secretCheck], deleted: [] });
  assert.deepStrictEqual(s.logs, ['Kept the old folders: ~/.local/share/perch/secret-check, which ~/.claude/settings.json (read-only), '
    + "~/claude-config/settings.json (can't be read) and ~/.config/agentic-works/profiles/p1/claude/settings.json (not plain JSON) may still run."]);
  assert.strictEqual(read(profile), '{ // mine\n}');

  // each fine again, or gone: the older entries come out, and the old secret check goes
  fs.chmodSync(settings, 0o644);
  fs.rmSync(profile);
  fs.rmSync(path.join(config, 'settings.json'), { recursive: true });
  s.logs.length = 0;
  assert.deepStrictEqual(s.run({ env: { ...s.env, CLAUDE_CONFIG_DIR: config } }), { kept: [], deleted: [s.old.sharePerch] });
  assert.deepStrictEqual(JSON.parse(read(settings)), cleaned);
});

test("a link's target loses the older entries; the link stays", () => {
  const s = setup();
  fillOld(s);
  const target = path.join(s.home, 'dotfiles', 'claude-settings.json');
  put(target, withOlder(s));
  const settings = path.join(s.home, '.claude', 'settings.json');
  fs.symlinkSync(target, settings);
  assert.deepStrictEqual(s.run().kept, []);
  assert.ok(fs.lstatSync(settings).isSymbolicLink(), 'still a link');
  assert.strictEqual(fs.readlinkSync(settings), target, 'to the same file');
  assert.deepStrictEqual(JSON.parse(read(target)), cleaned, "the target lost the older entries and kept the user's");
  assert.ok(!exists(s.old.secretCheck), 'the old secret check went');
});

test("a profile's settings.json that links to ~/.claude's is one file", () => {
  const s = setup();
  const own = path.join(s.home, '.claude', 'settings.json');
  const profiles = path.join(s.home, '.config', 'agentic-works', 'profiles');
  const linked = path.join(profiles, 'p1', 'claude', 'settings.json');
  fs.mkdirSync(path.dirname(linked), { recursive: true });
  fs.symlinkSync(own, linked);
  assert.deepStrictEqual(settingsFiles({ home: s.home, env: s.env }), [], 'a link to a file that is not there is none');
  put(own, '{}');
  assert.deepStrictEqual(settingsFiles({ home: s.home, env: s.env }), [own]);

  // a profile's own file is another; CLAUDE_CONFIG_DIR naming ~/.claude is the same file, naming another folder another;
  // a profile without one has none
  const p2 = path.join(profiles, 'p2', 'claude', 'settings.json');
  put(p2, '{}');
  fs.mkdirSync(path.join(profiles, 'p3', 'claude'), { recursive: true });
  const config = path.join(s.home, 'claude-config');
  put(path.join(config, 'settings.json'), '{}');
  assert.deepStrictEqual(settingsFiles({ home: s.home, env: { ...s.env, CLAUDE_CONFIG_DIR: path.join(s.home, '.claude') } }), [own, p2]);
  assert.deepStrictEqual(settingsFiles({ home: s.home, env: { ...s.env, CLAUDE_CONFIG_DIR: config } }), [own, path.join(config, 'settings.json'), p2]);

  // the clean-up takes it once: read-only, it is named once
  fs.rmSync(p2);
  fillOld(s);
  put(own, withOlder(s));
  fs.chmodSync(own, 0o444);
  assert.deepStrictEqual(s.run().kept, [s.old.secretCheck]);
  assert.deepStrictEqual(s.logs.slice(1), ['Kept the old folders: ~/.local/share/perch/secret-check, which ~/.claude/settings.json (read-only) may still run.']);
});

test("the Claude config folders: ~/.claude, then each profile's that is a folder, each once by the folder it really is", () => {
  const s = setup();
  const profiles = path.join(s.home, '.config', 'agentic-works', 'profiles');
  assert.deepStrictEqual(claudeFolders(s.home), [path.join(s.home, '.claude')], '~/.claude, there or not');
  for (const id of ['p2', 'p1']) fs.mkdirSync(path.join(profiles, id, 'claude'), { recursive: true });
  put(path.join(profiles, 'p3', 'claude'), 'a file, not a folder');
  fs.mkdirSync(path.join(profiles, 'p4'));   // no Claude folder
  fs.mkdirSync(path.join(s.home, '.claude'));
  fs.mkdirSync(path.join(profiles, 'p5'));
  fs.symlinkSync(path.join(s.home, '.claude'), path.join(profiles, 'p5', 'claude'));   // ~/.claude itself
  fs.mkdirSync(path.join(profiles, 'p6'));
  fs.symlinkSync(path.join(profiles, 'p1', 'claude'), path.join(profiles, 'p6', 'claude'));   // p1's
  assert.deepStrictEqual(claudeFolders(s.home), [path.join(s.home, '.claude'), path.join(profiles, 'p1', 'claude'), path.join(profiles, 'p2', 'claude')]);
});

test("a live open-tabs file in a profile's folder keeps everything", () => {
  const s = setup();
  fillOld(s);
  const p1 = profile(s, 'p1');
  put(path.join(p1, 'perch-open-tabs', '4242.json'), '{}');
  const before = snapshot(s.home);
  const all = [...ORDER.slice(0, 3).map((k) => s.old[k]), ...RECORDS.map((n) => path.join(p1, n)), ...ORDER.slice(3).map((k) => s.old[k])];
  assert.deepStrictEqual(s.run({ alive: (pid) => pid === 4242 }), { kept: all, deleted: [] });
  assert.deepStrictEqual(snapshot(s.home), before);
  assert.deepStrictEqual(s.logs, ['Kept the old folders: an older window is still running (process 4242, ~/.config/agentic-works/profiles/p1/claude/perch-open-tabs/4242.json).']);
});

test("the profiles' old records go with the rest", () => {
  const s = setup();
  fillOld(s);
  const p2 = profile(s, 'p2');
  const p1 = profile(s, 'p1');
  const p3 = profile(s, 'p3', { links: true });   // as a profile's preparation leaves them: links to ~/.claude's
  // a profile's own files, and its new records, stay
  put(path.join(p1, 'agentic-works', 'noted-merges', 'abc'), 'noted');
  put(path.join(p1, 'settings.json'), '{}');
  const r = s.run();
  const records = (cfg) => RECORDS.map((n) => path.join(cfg, n));
  assert.deepStrictEqual(r, { kept: [], deleted: [...ORDER.slice(0, 3).map((k) => s.old[k]), ...records(p1), ...records(p2), ...records(p3), ...ORDER.slice(3).map((k) => s.old[k])] });
  for (const p of r.deleted) assert.ok(!exists(p), p);
  const named = (id) => RECORDS.map((n) => `~/.config/agentic-works/profiles/${id}/claude/${n}`);
  assert.deepStrictEqual(s.logs, [deletedLine([...NAMES.slice(0, 3), ...named('p1'), ...named('p2'), ...named('p3'), ...NAMES.slice(3)])]);
  assert.strictEqual(read(path.join(p1, 'agentic-works', 'noted-merges', 'abc')), 'noted');
  assert.strictEqual(read(path.join(p1, 'settings.json')), '{}');

  // they are old places: with only a profile's left, it is looked at, and goes
  put(path.join(p2, 'perch-open-tabs', '999999999.json'), '{}');
  s.logs.length = 0;
  s.looked.length = 0;
  assert.deepStrictEqual(s.run(), { kept: [], deleted: [path.join(p2, 'perch-open-tabs')] });
  assert.deepStrictEqual(s.looked, ['installed', 'running']);
  assert.deepStrictEqual(s.logs, [deletedLine(['~/.config/agentic-works/profiles/p2/claude/perch-open-tabs'])]);
});

test("a profile's old noted merges stay while noted-merges is off the record", () => {
  const { 'noted-merges': _off, ...others } = CARRIED;
  const s = setup({ carried: others });
  fillOld(s);
  const p1 = profile(s, 'p1');
  assert.deepStrictEqual(s.run().kept, [s.old.notedMerges, path.join(p1, 'perch-noted-merges')]);
  assert.strictEqual(read(path.join(p1, 'perch-noted-merges', 'a-file')), 'old');
  assert.ok(!exists(path.join(p1, 'perch-item-claims')) && !exists(path.join(p1, 'perch-open-tabs')), 'its other records go');
  assert.deepStrictEqual(s.logs.slice(1), ['Kept the old folders: ~/.claude/perch-noted-merges, until noted-merges is carried over; '
    + '~/.config/agentic-works/profiles/p1/claude/perch-noted-merges, until noted-merges is carried over.']);
});

test('with no old place left, nothing is looked at', () => {
  const s = setup();
  fillNew(s);
  put(path.join(s.home, '.claude', 'settings.json'), withOlder(s));
  const before = snapshot(s.home);
  assert.deepStrictEqual(s.run(), { kept: [], deleted: [] });
  assert.deepStrictEqual(s.looked, [], 'installed and running are never called');
  assert.deepStrictEqual(s.logs, []);
  assert.deepStrictEqual(snapshot(s.home), before);
});

test('the new places stay', () => {
  const s = setup();
  fillOld(s);
  fillNew(s);
  const cache = snapshot(s.now.cache);
  const share = snapshot(s.now.share);
  const records = snapshot(path.join(s.home, '.claude', 'agentic-works'));
  const config = snapshot(path.join(s.home, '.config', 'agentic-works'));
  assert.deepStrictEqual(s.run().kept, []);
  // of ~/.cache/agentic-works, only the older version's two folders went: the current files, the lists, copies/,
  // handoff/ and pr-origin.log stay
  const left = Object.fromEntries(Object.entries(cache).filter(([rel]) => !/^(email|repo-pages)(\/|$)/.test(rel)));
  assert.ok(Object.keys(left).length < Object.keys(cache).length && Object.keys(left).includes('copies'), 'both kinds were there');
  assert.deepStrictEqual(snapshot(s.now.cache), left);
  for (const f of s.now.currentFiles) assert.strictEqual(read(f), '# Brought to the front: 2026-12-17T10:00:00Z\n', f);
  for (const f of LISTS) assert.strictEqual(read(path.join(s.now.cache, f)), '# Needs you\n', f);
  assert.deepStrictEqual(snapshot(s.now.share), share, '~/.local/share/agentic-works is as it was');
  assert.deepStrictEqual(snapshot(path.join(s.home, '.claude', 'agentic-works')), records);
  // of ~/.config/agentic-works, only the old own skills' record went
  const { 'own-skills.json': _old, ...rest } = config;
  assert.deepStrictEqual(snapshot(path.join(s.home, '.config', 'agentic-works')), rest);
});

test("the old own skills' record stays while the new one is missing", () => {
  const s = setup();
  fillOld(s);
  fs.rmSync(path.join(s.home, OWN_RECORD));
  assert.deepStrictEqual(s.run().kept, [s.old.ownSkillsRecord]);
  assert.strictEqual(read(s.old.ownSkillsRecord), '{"version":1,"skills":{}}\n');
  assert.deepStrictEqual(s.logs, [deletedLine(NAMES.filter((n) => n !== '~/.config/agentic-works/own-skills.json')),
    "Kept the old folders: ~/.config/agentic-works/own-skills.json, waiting for ~/.config/agentic-works/own-skills-2.json, the own skills' new record."]);

  // once the new record is there, the old one goes
  put(path.join(s.home, OWN_RECORD), '{"version":1,"skills":{}}\n');
  s.logs.length = 0;
  assert.deepStrictEqual(s.run(), { kept: [], deleted: [s.old.ownSkillsRecord] });
  assert.deepStrictEqual(s.logs, [deletedLine(['~/.config/agentic-works/own-skills.json'])]);
});

// Only ENOENT and ENOTDIR mean "not there" (src/olderVersions.js). A new place a hold waits for that can't be checked
// counts as missing, so the hold keeps; an old place that can't be checked counts as there, and its deletion is tried
test("a new installed.json or own-skills-2.json that can't be checked keeps the old one", () => {
  const s = setup({ installs: { codeindex: { models: 'm' }, voice: { models: 'm' } } });
  fillOld(s);
  const news = [path.join(s.now.codeindex, 'installed.json'), path.join(s.now.voice, 'installed.json'), path.join(s.home, OWN_RECORD)];
  for (const f of news) put(f, '{}');
  const doubt = { ...fs, lstatSync: (p, ...a) => {
    if (news.includes(p)) throw Object.assign(new Error(`EACCES: permission denied, lstat '${p}'`), { code: 'EACCES' });
    return fs.lstatSync(p, ...a);
  } };
  assert.deepStrictEqual(s.run({ fs: doubt }).kept, [s.old.ownSkillsRecord, s.old.codeindex, s.old.voice]);
  for (const p of [s.old.ownSkillsRecord, s.old.codeindex, s.old.voice]) assert.ok(exists(p), p);
  assert.deepStrictEqual(s.logs.slice(1), ["Kept the old folders: ~/.config/agentic-works/own-skills.json, waiting for ~/.config/agentic-works/own-skills-2.json, the own skills' new record; "
    + '~/.local/share/perch/codeindex, until code search is set up in its new folder; ~/.local/share/perch/voice, until voice input is set up in its new folder.']);
  // once they can be checked, the old ones go
  s.logs.length = 0;
  assert.deepStrictEqual(s.run(), { kept: [], deleted: [s.old.ownSkillsRecord, s.old.sharePerch] });

  // a record with no word on the installs (the carry-over couldn't tell whether the old place had them) keeps both
  const n = setup();
  fillOld(n);
  put(n.now.record, JSON.stringify({ version: 1, carried: CARRIED }));
  assert.deepStrictEqual(n.run().kept, [n.old.codeindex, n.old.voice]);
});

test("a profiles folder that can't be listed keeps the old places, and its settings files may still run the old secret check", () => {
  if (process.getuid && process.getuid() === 0) return;   // root lists a mode 000 folder
  const s = setup();
  fillOld(s);
  const p1 = profile(s, 'p1');
  const profiles = path.join(s.home, '.config', 'agentic-works', 'profiles');
  fs.chmodSync(profiles, 0o000);
  try {
    // the look can't tell whether a profile's window runs: nothing goes
    assert.deepStrictEqual(s.run().deleted, []);
    assert.deepStrictEqual(s.logs, ["Kept the old folders: ~/.config/agentic-works/profiles can't be read."]);
    // nor can the clean-up tell whether a profile's settings file runs the old secret check: it stays
    const unreadable = [];
    assert.deepStrictEqual(settingsFiles({ home: s.home, env: s.env, unreadable }), []);
    assert.deepStrictEqual(unreadable, [profiles]);
    s.logs.length = 0;
    assert.deepStrictEqual(s.run({ running: () => [] }).kept, [s.old.secretCheck]);
    assert.deepStrictEqual(s.logs.slice(1), ["Kept the old folders: ~/.local/share/perch/secret-check, which the settings files in "
      + "~/.config/agentic-works/profiles (can't be read) may still run."]);
  } finally {
    fs.chmodSync(profiles, 0o700);
  }
  for (const name of RECORDS) assert.ok(exists(path.join(p1, name)), `the profile's ${name}, not known, stays`);
});

test("the Claude config folders: a profiles folder that can't be listed is reported, when asked; one missing isn't", () => {
  const s = setup();
  const profiles = path.join(s.home, '.config', 'agentic-works', 'profiles');
  fs.mkdirSync(path.join(profiles, 'p1', 'claude'), { recursive: true });
  const denied = { ...fs, readdirSync: (p, ...a) => {
    if (p === profiles) throw Object.assign(new Error(`EACCES: permission denied, scandir '${p}'`), { code: 'EACCES' });
    return fs.readdirSync(p, ...a);
  } };
  const unreadable = [];
  assert.deepStrictEqual(claudeFolders(s.home, denied, unreadable), [path.join(s.home, '.claude')]);
  assert.deepStrictEqual(unreadable, [profiles]);
  assert.deepStrictEqual(claudeFolders(s.home, denied), [path.join(s.home, '.claude')], 'a caller that asks nothing gets the folders it knows');
  const t = setup();
  const none = [];
  assert.deepStrictEqual(claudeFolders(t.home, fs, none), [path.join(t.home, '.claude')]);
  assert.deepStrictEqual(none, [], 'a missing profiles folder is no profiles');
});

test("a deletion that fails is kept and logged; the others still go", () => {
  const s = setup();
  fillOld(s);
  // one of the parts' folders, and one entry of the old share folder (nothing in which is kept)
  const denied = [s.old.chirp, s.old.copiesOpen];
  const failing = { ...fs, rmSync: (p, o) => { if (denied.includes(p)) throw Object.assign(new Error(`EACCES: permission denied, rmdir '${p}'`), { code: 'EACCES' }); return fs.rmSync(p, o); } };
  const r = s.run({ fs: failing });
  assert.deepStrictEqual(r.kept, [s.old.chirp, s.old.copiesOpen]);
  assert.deepStrictEqual(r.deleted, [...ORDER.filter((k) => k !== 'chirp' && k !== 'sharePerch'), 'codeindex', 'secretCheck', 'secretWindows', 'voice'].map((k) => s.old[k]));
  for (const p of r.kept) assert.ok(exists(p), p);
  for (const p of r.deleted) assert.ok(!exists(p), p);
  assert.deepStrictEqual(fs.readdirSync(s.old.sharePerch), ['copies-open'], 'the old share folder stays, with what failed only');
  assert.deepStrictEqual(s.logs, [
    deletedLine([...NAMES.filter((n) => n !== '~/.chirp' && n !== '~/.local/share/perch'),
      '~/.local/share/perch/codeindex', '~/.local/share/perch/secret-check', '~/.local/share/perch/secret-windows', '~/.local/share/perch/voice']),
    `Kept the old folders: ~/.chirp, which couldn't be deleted: EACCES: permission denied, rmdir '${s.old.chirp}'; `
      + `~/.local/share/perch/copies-open, which couldn't be deleted: EACCES: permission denied, rmdir '${s.old.copiesOpen}'.`,
  ]);

  // the next start: what was left goes; the old share folder, empty then, couldn't be deleted, and stays
  const stuck = { ...fs, rmdirSync: (p, o) => { if (p === s.old.sharePerch) throw Object.assign(new Error(`EBUSY: resource busy or locked, rmdir '${p}'`), { code: 'EBUSY' }); return fs.rmdirSync(p, o); } };
  s.logs.length = 0;
  assert.deepStrictEqual(s.run({ fs: stuck }), { kept: [s.old.sharePerch], deleted: [s.old.chirp, s.old.copiesOpen] });
  assert.deepStrictEqual(s.logs, [deletedLine(['~/.chirp', '~/.local/share/perch/copies-open']),
    `Kept the old folders: ~/.local/share/perch, which couldn't be deleted: EBUSY: resource busy or locked, rmdir '${s.old.sharePerch}'.`]);

  // and the one after, the empty folder
  s.logs.length = 0;
  assert.deepStrictEqual(s.run(), { kept: [], deleted: [s.old.sharePerch] });
  assert.deepStrictEqual(s.logs, [deletedLine(['~/.local/share/perch'])]);
});

test('an old place that is a link: the link goes, never what it points to', () => {
  const s = setup();
  fillOld(s);
  fillNew(s);
  const share = snapshot(s.now.share);
  const handoff = snapshot(path.join(s.now.cache, 'handoff'));
  // the old cache folder points at a new one; the old share folder at the new share folder, the old secret check's settings
  // not carried over; another old place points at nothing
  fs.rmSync(s.old.cachePerch, { recursive: true });
  fs.symlinkSync(path.join(s.now.cache, 'handoff'), s.old.cachePerch);
  fs.rmSync(s.old.sharePerch, { recursive: true });
  fs.symlinkSync(s.now.share, s.old.sharePerch);
  fs.rmSync(s.old.cacheKestrel, { recursive: true });
  fs.symlinkSync(path.join(s.home, 'gone'), s.old.cacheKestrel);
  const { 'secret-check': _off, ...others } = CARRIED;
  put(s.now.record, JSON.stringify({ version: 1, carried: others, installs: {} }));
  share['carried-over.json'] = read(s.now.record);
  const r = s.run();
  assert.ok(!exists(s.old.cachePerch) && r.deleted.includes(s.old.cachePerch), 'the link went');
  assert.ok(!exists(s.old.cacheKestrel) && r.deleted.includes(s.old.cacheKestrel), 'a link to nothing goes too');
  assert.deepStrictEqual(snapshot(path.join(s.now.cache, 'handoff')), handoff, 'what it pointed to stays');
  assert.ok(fs.lstatSync(s.old.sharePerch).isSymbolicLink(), 'a link that holds what is kept stays whole');
  assert.deepStrictEqual(snapshot(s.now.share), share, 'nothing in what it points to is deleted');

  // with nothing in it kept, the link goes, and only the link
  put(s.now.record, JSON.stringify({ version: 1, carried: CARRIED, installs: {} }));
  share['carried-over.json'] = read(s.now.record);
  assert.deepStrictEqual(s.run(), { kept: [], deleted: [s.old.sharePerch] });
  assert.ok(!exists(s.old.sharePerch));
  assert.deepStrictEqual(snapshot(s.now.share), share);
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
  console.log('cleanUp.test.js passed');
})();
