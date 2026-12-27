'use strict';
// A sign-in's own Claude Code folder: what is linked to ~/.claude, what stays its own, how the account file is carried
// over, and how the folder goes. Every test builds its own temp home.
const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const P = require('../src/profileFolder');

/** A temp home with a ~/.claude of the usual files; runs fn(home, claudeDir) and removes the home. */
function withHome(fn) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-folder-'));
  const claude = path.join(home, '.claude');
  fs.mkdirSync(path.join(claude, 'projects', 'p'), { recursive: true });
  fs.writeFileSync(path.join(claude, 'CLAUDE.md'), 'rules\n');
  fs.writeFileSync(path.join(claude, 'settings.json'), '{"old":true}');
  fs.writeFileSync(path.join(claude, 'projects', 'p', 's.jsonl'), '{}\n');
  fs.writeFileSync(path.join(claude, '.credentials.json'), 'SECRET');
  try { fn(home, claude); } finally { fs.rmSync(home, { recursive: true, force: true }); }
}
const isLink = (f) => fs.lstatSync(f).isSymbolicLink();
const exists = (f) => { try { fs.lstatSync(f); return true; } catch { return false; } };
function snapshot(dir) {
  const out = {};
  (function walk(d) {
    for (const n of fs.readdirSync(d)) {
      const f = path.join(d, n), st = fs.lstatSync(f);
      if (st.isDirectory()) { out[f] = 'dir'; walk(f); }
      else if (st.isSymbolicLink()) out[f] = 'link:' + fs.readlinkSync(f);
      else out[f] = fs.readFileSync(f, 'utf8') + ':' + (st.mode & 0o777);
    }
  })(dir);
  return out;
}
const mode = (f) => fs.statSync(f).mode & 0o777;
const read = (f) => fs.readFileSync(f, 'utf8');
/** Reads a file under a folder the test shut: the folder is opened for the read, then given its mode again. */
function readIn(dir, rel) {
  const m = mode(dir);
  fs.chmodSync(dir, 0o755);
  try { return read(path.join(dir, rel)); } finally { fs.chmodSync(dir, m); }
}
/** Runs `body` in a child with P and its arguments `a`, so a hang fails here (5 s); gives what it printed, parsed. */
function inChild(body, ...args) {
  const script = `const P = require(${JSON.stringify(path.join(__dirname, '..', 'src', 'profileFolder'))});` +
    'const a = process.argv.slice(1);' + body;
  const run = spawnSync(process.execPath, ['-e', script, ...args], { timeout: 5000, encoding: 'utf8' });
  assert.ok(!run.error && run.status === 0, `did not finish: ${run.error || run.signal || run.stderr}`);
  return JSON.parse(run.stdout);
}
/** Whether mkfifo works here: one is made in `dir`, then removed. */
function hasMkfifo(dir) {
  const made = spawnSync('mkfifo', [path.join(dir, 'probe.fifo')]);
  try { fs.unlinkSync(path.join(dir, 'probe.fifo')); } catch { /* none made */ }
  return !made.error && made.status === 0;
}
// For a child, which knows its pid: a FIFO at the temp name, `<file>.<pid>.tmp`, that a write over `<file>` uses.
const FIFO_AT_TEMP = 'const fifoAtTemp = (f) =>' +
  ' require("child_process").execFileSync("mkfifo", [`${f}.${process.pid}.tmp`]);';
// The two guards' refusals: the folder is not inside the profiles folder; it is, lies in or holds ~/.claude. Between
// them, the shape check's: it is inside the profiles folder but not a profile's folder, `<id>/claude`.
const OUTSIDE = /is outside the profiles folder/;
const CLASH = /is the same place as .*, lies inside it or holds it/;
const SHAPE = /is not a profile's folder/;

// ---- the constants and the names
assert.strictEqual(P.PROFILE_ROOT, '~/.config/agentic-works/profiles');
assert.deepStrictEqual(P.OWN_ENTRIES.slice(0, 2), ['.credentials.json', '.claude.json']);
assert.deepStrictEqual(P.TOP_KEYS, ['mcpServers']);
assert.deepStrictEqual(P.PROJECT_KEYS,
  ['mcpServers', 'allowedTools', 'hasTrustDialogAccepted', 'enabledMcpjsonServers', 'disabledMcpjsonServers']);
assert.strictEqual(P.folderFor('a1', '/h'), '/h/.config/agentic-works/profiles/a1/claude');
assert.strictEqual(P.isDefaultFolder('~/.claude', '/h'), true);
assert.strictEqual(P.isDefaultFolder('/h/.claude', '/h'), true);
assert.strictEqual(P.isDefaultFolder('/h/.claude/', '/h'), true);
assert.strictEqual(P.isDefaultFolder(P.folderFor('a1', '/h'), '/h'), false);

// ---- links every entry of ~/.claude but the login
withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  const r = P.prepareFolder(folder, claude, home);
  assert.ok(isLink(folder + '/projects'), 'projects linked');
  assert.strictEqual(fs.readlinkSync(folder + '/projects'), path.join(claude, 'projects'));
  assert.strictEqual(fs.readFileSync(folder + '/projects/p/s.jsonl', 'utf8'), '{}\n');
  assert.ok(!exists(folder + '/.credentials.json'), 'login not linked');
  assert.deepStrictEqual(r.linked.sort(), ['CLAUDE.md', 'projects', 'settings.json']);
  assert.deepStrictEqual(r.merged, []);
  assert.strictEqual(mode(folder), 0o700);
  // a second run changes nothing
  assert.deepStrictEqual(P.prepareFolder(folder, claude, home).merged, []);
  assert.ok(isLink(folder + '/CLAUDE.md'));
});

// ---- an own file stays; a link to something gone is removed
withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  P.prepareFolder(folder, claude, home);
  fs.writeFileSync(folder + '/.credentials.json', 'LOGIN');
  fs.writeFileSync(folder + '/.claude.json', '{}');
  fs.rmSync(claude + '/CLAUDE.md');
  P.prepareFolder(folder, claude, home);
  assert.ok(!exists(folder + '/CLAUDE.md'), 'dangling link removed');
  assert.strictEqual(fs.readFileSync(folder + '/.credentials.json', 'utf8'), 'LOGIN');
  assert.ok(!isLink(folder + '/.claude.json'));
});

// ---- a link replaced by a newer file goes over ~/.claude, then is linked again
withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  P.prepareFolder(folder, claude, home);
  fs.rmSync(folder + '/settings.json');
  fs.writeFileSync(folder + '/settings.json', '{"new":true}');
  const later = new Date(Date.now() + 60000);
  fs.utimesSync(folder + '/settings.json', later, later);
  const r = P.prepareFolder(folder, claude, home);
  assert.strictEqual(fs.readFileSync(claude + '/settings.json', 'utf8'), '{"new":true}');
  assert.ok(isLink(folder + '/settings.json'));
  assert.deepStrictEqual(r.merged, ['settings.json']);
});

// ---- an older file is dropped, and the link comes back
withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  P.prepareFolder(folder, claude, home);
  fs.rmSync(folder + '/settings.json');
  fs.writeFileSync(folder + '/settings.json', '{"stale":true}');
  const earlier = new Date(Date.now() - 600000);
  fs.utimesSync(folder + '/settings.json', earlier, earlier);
  const r = P.prepareFolder(folder, claude, home);
  assert.strictEqual(fs.readFileSync(claude + '/settings.json', 'utf8'), '{"old":true}');
  assert.ok(isLink(folder + '/settings.json'));
  assert.deepStrictEqual(r.merged, []);
});

// ---- a directory made in the folder moves its new children over
withHome((home, claude) => {
  fs.mkdirSync(claude + '/skills/b', { recursive: true });
  fs.writeFileSync(claude + '/skills/b/SKILL.md', 'b');
  const folder = P.folderFor('a1', home);
  P.prepareFolder(folder, claude, home);
  fs.unlinkSync(folder + '/skills');
  fs.mkdirSync(folder + '/skills/a', { recursive: true });
  fs.writeFileSync(folder + '/skills/a/SKILL.md', 'a');
  const r = P.prepareFolder(folder, claude, home);
  assert.strictEqual(fs.readFileSync(claude + '/skills/a/SKILL.md', 'utf8'), 'a');
  assert.strictEqual(fs.readFileSync(claude + '/skills/b/SKILL.md', 'utf8'), 'b', 'what was there stays');
  assert.ok(isLink(folder + '/skills'));
  assert.deepStrictEqual(r.merged, ['skills']);
});

// ---- something new in ~/.claude is linked the next time
withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  P.prepareFolder(folder, claude, home);
  fs.mkdirSync(claude + '/agents');
  const r = P.prepareFolder(folder, claude, home);
  assert.ok(isLink(folder + '/agents'));
  assert.ok(r.linked.includes('agents'));
});

// ---- the account's other files are own entries too, never linked
withHome((home, claude) => {
  const own = ['remote-settings-consent.json', 'remote-settings-helper-consent', 'mcp-needs-auth-cache.json', 'hfi-auth.json',
    'statsig', 'remote-settings.json', 'policy-limits.json'];
  for (const n of own) assert.ok(P.OWN_ENTRIES.includes(n), n);
  for (const n of own) {
    if (n === 'statsig') fs.mkdirSync(claude + '/statsig'); else fs.writeFileSync(claude + '/' + n, 'x');
  }
  const folder = P.folderFor('a1', home);
  const r = P.prepareFolder(folder, claude, home);
  for (const n of own) assert.ok(!exists(folder + '/' + n), n + ' not linked');
  assert.ok(!r.linked.some((n) => own.includes(n)));
});

// ---- something made in the folder that ~/.claude lacks moves there and is linked
withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  P.prepareFolder(folder, claude, home);
  fs.writeFileSync(folder + '/notes.md', 'mine');
  fs.mkdirSync(folder + '/plans/x', { recursive: true });
  fs.writeFileSync(folder + '/plans/x/p.md', 'plan');
  fs.writeFileSync(folder + '/.claude.json', '{}');
  const r = P.prepareFolder(folder, claude, home);
  assert.strictEqual(fs.readFileSync(claude + '/notes.md', 'utf8'), 'mine');
  assert.strictEqual(fs.readFileSync(claude + '/plans/x/p.md', 'utf8'), 'plan');
  assert.ok(isLink(folder + '/notes.md') && isLink(folder + '/plans'));
  assert.deepStrictEqual(r.merged.sort(), ['notes.md', 'plans']);
  assert.ok(r.linked.includes('plans'));
  assert.ok(!isLink(folder + '/.claude.json') && !exists(claude + '/.claude.json'), 'own entry stays');
  assert.deepStrictEqual(P.prepareFolder(folder, claude, home).merged, [], 'then nothing');
});

// ---- the conversations are shared from the first start on: a ~/.claude without projects/ gets one, else what one
// ---- account made there stays its own until its folder is prepared again, and the next account can't go on with it
withHome((home) => {
  const claude = path.join(home, '.claude-new'), folders = ['a1', 'b1'].map((id) => P.folderFor(id, home)), starts = { starts: true };
  fs.mkdirSync(claude);
  // not where no process is to start, as for Remove
  assert.deepStrictEqual([P.prepareFolder(folders[0], claude, home), exists(claude + '/projects')], [{ linked: [], merged: [], failed: [] }, false]);
  const [a, b] = folders.map((folder) => P.prepareFolder(folder, claude, home, starts));
  assert.deepStrictEqual([a, b], [0, 1].map(() => ({ linked: ['projects'], merged: [], failed: [] })));
  assert.strictEqual(mode(claude + '/projects'), 0o700);
  fs.mkdirSync(folders[0] + '/projects/p');
  fs.writeFileSync(folders[0] + '/projects/p/s.jsonl', '{}');
  assert.strictEqual(fs.readFileSync(folders[1] + '/projects/p/s.jsonl', 'utf8'), '{}');
  // removed since: the link that is left leads nowhere, and is made anew in the same start
  fs.rmSync(claude + '/projects', { recursive: true });
  assert.deepStrictEqual(P.prepareFolder(folders[0], claude, home, starts).linked, ['projects']);
  assert.ok(isLink(folders[0] + '/projects') && fs.existsSync(folders[0] + '/projects'));
});
// ---- … but not over a link of the folder's own to another place, nor over one in ~/.claude that leads nowhere now
withHome((home) => {
  const claude = path.join(home, '.claude-new'), folder = P.folderFor('a1', home), other = path.join(home, 'disk2');
  for (const d of [claude, folder, other]) fs.mkdirSync(d, { recursive: true });
  fs.symlinkSync(other, folder + '/projects');
  P.prepareFolder(folder, claude, home, { starts: true });
  assert.deepStrictEqual([fs.readlinkSync(folder + '/projects'), exists(claude + '/projects')], [other, false]);
  fs.symlinkSync(path.join(home, 'unplugged'), claude + '/projects');
  P.prepareFolder(P.folderFor('b1', home), claude, home, { starts: true });
  assert.strictEqual(fs.readlinkSync(claude + '/projects'), path.join(home, 'unplugged'));
});
// ---- one that can't be made is said, and the rest is linked
withHome((home) => {
  const claude = path.join(home, '.claude-new'), { mkdirSync } = fs;
  fs.mkdirSync(claude); fs.writeFileSync(claude + '/CLAUDE.md', 'x');
  let r;
  fs.mkdirSync = (p, ...more) => { if (String(p) === path.join(claude, 'projects')) throw new Error('disk full'); return mkdirSync(p, ...more); };
  try { r = P.prepareFolder(P.folderFor('a1', home), claude, home, { starts: true }); } finally { fs.mkdirSync = mkdirSync; }
  assert.deepStrictEqual(r, { linked: ['CLAUDE.md'], merged: [], failed: [{ name: 'projects', error: 'disk full' }] });
});

// ---- with no ~/.claude yet, what the folder made stays
withHome((home) => {
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder + '/projects/p', { recursive: true });
  fs.writeFileSync(folder + '/projects/p/s.jsonl', '{}');
  const claude = path.join(home, '.claude-none');
  const r = P.prepareFolder(folder, claude, home);
  assert.ok(!isLink(folder + '/projects'));
  assert.ok(fs.existsSync(folder + '/projects/p/s.jsonl'));
  assert.ok(!exists(claude));
  assert.deepStrictEqual(r, { linked: [], merged: [], failed: [] });
});

// ---- a missing ~/.claude makes an empty folder, mode 700
withHome((home) => {
  const folder = P.folderFor('a1', home);
  const r = P.prepareFolder(folder, path.join(home, 'nope'), home);
  assert.deepStrictEqual(fs.readdirSync(folder), []);
  assert.strictEqual(mode(folder), 0o700);
  assert.deepStrictEqual(r, { linked: [], merged: [], failed: [] });
  // nor is one made as a process starts, for the conversations to be shared in
  assert.deepStrictEqual([P.prepareFolder(folder, path.join(home, 'nope'), home, { starts: true }), fs.readdirSync(folder), exists(path.join(home, 'nope'))],
    [{ linked: [], merged: [], failed: [] }, [], false]);
});

// ---- the account file keeps its account and takes the MCP servers and project trust
withHome((home) => {
  const pj = path.join(home, 'p.json');
  const hj = path.join(home, 'h.json');
  fs.writeFileSync(pj, JSON.stringify({ oauthAccount: { emailAddress: 'lee@example.com' }, projects: { '/w': { history: [1] } } }));
  fs.writeFileSync(hj, JSON.stringify({
    oauthAccount: { emailAddress: 'me@example.com' }, mcpServers: { jira: {} }, numStartups: 9,
    projects: { '/w': { hasTrustDialogAccepted: true, allowedTools: ['Read'], history: [2] }, '/n': { mcpServers: { x: {} }, history: [3] } },
  }));
  P.syncAccountFile(pj, hj);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(pj, 'utf8')), {
    oauthAccount: { emailAddress: 'lee@example.com' }, mcpServers: { jira: {} },
    projects: { '/w': { history: [1], hasTrustDialogAccepted: true, allowedTools: ['Read'] }, '/n': { mcpServers: { x: {} } } },
  });
  assert.strictEqual(mode(pj), 0o600);
  assert.deepStrictEqual(fs.readdirSync(home).sort(), ['.claude', 'h.json', 'p.json'], 'no temp file left');
});

// ---- the account file: missing files, an unreadable home file
withHome((home) => {
  const pj = path.join(home, 'sub', 'p.json');
  const hj = path.join(home, 'h.json');
  P.syncAccountFile(pj, hj);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(pj, 'utf8')), {});
  fs.writeFileSync(hj, '{ not json');
  fs.writeFileSync(pj, '{"a":1}');
  P.syncAccountFile(pj, hj);
  assert.strictEqual(fs.readFileSync(pj, 'utf8'), '{"a":1}', 'unreadable home file changes nothing');
});

// ---- accountEmail
withHome((home) => {
  const folder = P.folderFor('a1', home);
  assert.strictEqual(P.accountEmail(folder, home), '');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(folder + '/.claude.json', JSON.stringify({ oauthAccount: { emailAddress: 'lee@example.com' } }));
  assert.strictEqual(P.accountEmail(folder, home), 'lee@example.com');
  assert.strictEqual(P.accountEmail('~/.claude', home), '');
  fs.writeFileSync(home + '/.claude.json', JSON.stringify({ oauthAccount: { emailAddress: 'me@example.com' } }));
  assert.strictEqual(P.accountEmail('~/.claude', home), 'me@example.com');
  assert.strictEqual(P.accountEmail(home + '/.claude', home), 'me@example.com');
  fs.writeFileSync(folder + '/.claude.json', 'junk');
  assert.strictEqual(P.accountEmail(folder, home), '');
});

// ---- removing deletes links and own files, never what links point at
withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  P.prepareFolder(folder, claude, home);
  fs.writeFileSync(folder + '/.credentials.json', 'LOGIN');
  fs.mkdirSync(folder + '/sessions/deep', { recursive: true });   // an entry of its own (OWN_ENTRIES)
  fs.writeFileSync(folder + '/sessions/deep/f', 'x');
  P.removeFolder(folder, home);
  assert.ok(!exists(folder));
  assert.ok(fs.existsSync(claude + '/projects/p/s.jsonl'));
  assert.ok(fs.existsSync(claude + '/CLAUDE.md'));
  P.removeFolder(folder, home); // already gone: fine
});

// ---- removing deletes only a path inside the profiles folder
withHome((home, claude) => {
  const root = path.join(home, '.config/agentic-works/profiles');
  fs.mkdirSync(root, { recursive: true });
  const before = fs.readdirSync(home).sort();
  for (const bad of ['~', '~/', home, claude, '~/.claude', claude + '/projects', '~/.claude/projects', P.PROFILE_ROOT, root, root + '/..', '/']) {
    assert.throws(() => P.removeFolder(bad, home), /profiles folder/, String(bad));
  }
  assert.deepStrictEqual(fs.readdirSync(home).sort(), before);
  assert.ok(fs.existsSync(claude + '/CLAUDE.md') && fs.existsSync(claude + '/projects/p/s.jsonl'));
  // a link inside the profiles folder that points at ~/.claude: the link goes, its target stays
  fs.mkdirSync(root + '/z');
  fs.symlinkSync(claude, root + '/z/claude');
  P.removeFolder(root + '/z/claude', home);
  assert.ok(!exists(root + '/z/claude'));
  assert.ok(fs.existsSync(claude + '/CLAUDE.md') && fs.existsSync(claude + '/projects/p/s.jsonl'));
});

// ---- A: a folder outside the profiles folder is refused, whatever it is (~/.claude, a link to it, inside it, the
// home), and nothing changes
withHome((home, claude) => {
  const before = snapshot(claude);
  const beforeMode = mode(claude);
  assert.throws(() => P.prepareFolder(claude, claude, home), OUTSIDE);
  assert.throws(() => P.prepareFolder(claude + '/', '~/.claude', home), OUTSIDE);
  fs.mkdirSync(home + '/x');
  fs.symlinkSync(claude, home + '/x/link');
  assert.throws(() => P.prepareFolder(home + '/x/link', claude, home), OUTSIDE);
  assert.throws(() => P.prepareFolder(claude + '/sub/f', claude, home), OUTSIDE);
  assert.throws(() => P.prepareFolder(home, claude, home), OUTSIDE);
  assert.throws(() => P.prepareFolder(path.join(home, 'new'), path.join(home, 'new', 'c'), home), OUTSIDE);
  assert.deepStrictEqual(snapshot(claude), before);
  assert.strictEqual(mode(claude), beforeMode);
  assert.ok(!exists(claude + '/sub') && !exists(home + '/new'));
  assert.strictEqual(P.isDefaultFolder(home + '/x/link', home), true, 'a link to ~/.claude is the default folder');
});

// ---- A: inside the profiles folder, the second guard: a folder that is, lies in or holds ~/.claude is refused
// The profiles folder is a link into ~/.claude, so the folder lies inside it.
withHome((home, claude) => {
  fs.mkdirSync(claude + '/prof');
  fs.mkdirSync(home + '/.config/agentic-works', { recursive: true });
  fs.symlinkSync(claude + '/prof', home + '/.config/agentic-works/profiles');
  const before = snapshot(claude);
  assert.throws(() => P.prepareFolder(P.folderFor('a1', home), '~/.claude', home), CLASH);
  assert.deepStrictEqual(snapshot(claude), before);
});
// ~/.claude is a link to the folder: the same place.
withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(path.dirname(folder), { recursive: true });
  fs.renameSync(claude, folder);
  fs.symlinkSync(folder, claude);
  const before = snapshot(folder);
  const m = mode(folder);
  assert.throws(() => P.prepareFolder(folder, '~/.claude', home), CLASH);
  assert.deepStrictEqual(snapshot(folder), before);
  assert.strictEqual(mode(folder), m);
});
// ~/.claude is a link into the folder: the folder holds it.
withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder + '/sub', { recursive: true });
  fs.renameSync(claude, folder + '/sub/claude');
  fs.symlinkSync(folder + '/sub/claude', claude);
  const before = snapshot(folder);
  const m = mode(folder);
  assert.throws(() => P.prepareFolder(folder, '~/.claude', home), CLASH);
  assert.deepStrictEqual(snapshot(folder), before);
  assert.strictEqual(mode(folder), m);
});
// The ~/.claude given is a link in the folder to a folder elsewhere: the folder holds the link, not its target.
withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder, { recursive: true });
  fs.symlinkSync(claude, folder + '/c');
  const before = snapshot(home);
  assert.throws(() => P.prepareFolder(folder, folder + '/c', home), CLASH);
  assert.deepStrictEqual(snapshot(home), before);
});

// ---- claudeDir given as ~/.claude is expanded with the home
withHome((home) => {
  const folder = P.folderFor('a1', home);
  const r = P.prepareFolder(folder, '~/.claude', home);
  assert.ok(r.linked.includes('projects') && isLink(folder + '/projects'));
});

// ---- an account file that cannot be read is not replaced
withHome((home) => {
  const pj = path.join(home, 'p.json');
  const hj = path.join(home, 'h.json');
  fs.writeFileSync(hj, JSON.stringify({ mcpServers: { a: {} } }));
  for (const text of ['{"oauthAccount":{"emailAddress":"lee@example.com"},"userID":"u1"', '[1,2]', '"x"']) {
    fs.writeFileSync(pj, text);
    P.syncAccountFile(pj, hj);
    assert.strictEqual(fs.readFileSync(pj, 'utf8'), text);
  }
});

// ---- more of the account's files are own entries; the name guard; an own entry found linked is unlinked
withHome((home, claude) => {
  const more = ['.claude.json.backup', 'backups', '.session_ingress_token', '.oauth_token', '.api_key',
    'policy-limits.json.stamp.json', 'remote-settings.json.synced-at', 'remote', 'teams', 'ccr', 'ccr-home-seed.json',
    'remote-control', 'bridge-spawn', 'server-sessions.json', 'seed-admin', 'telemetry', 'usage-data', 'computer-use.lock',
    'server.lock', 'active-time.json', 'sessions', 'jobs', 'daemon'];
  for (const n of more) assert.ok(P.OWN_ENTRIES.includes(n), n);
  const guarded = ['My-Token.txt', 'CREDENTIALS-x', 'client_secret', 'oauth', 'x.lock', 'run.pid'];
  for (const n of guarded) assert.ok(P.isOwnEntry(n), n);
  assert.ok(!P.isOwnEntry('projects') && !P.isOwnEntry('settings.json') && !P.isOwnEntry('skills'));
  for (const n of [...more, ...guarded]) fs.writeFileSync(path.join(claude, n.replace('/', '_')), 'x');
  const folder = P.folderFor('a1', home);
  const r = P.prepareFolder(folder, claude, home);
  for (const n of [...more, ...guarded]) assert.ok(!exists(path.join(folder, n)), n + ' not linked');
  assert.ok(r.linked.includes('projects'));
  // an own entry already linked is unlinked; a link elsewhere stays
  fs.symlinkSync(path.join(claude, 'server.lock'), path.join(folder, 'teams'));
  fs.symlinkSync(path.join(claude, 'CLAUDE.md'), path.join(folder, 'x.lock'));
  fs.symlinkSync(home, path.join(folder, 'daemon'));
  P.prepareFolder(folder, claude, home);
  assert.ok(!exists(path.join(folder, 'teams')) && !exists(path.join(folder, 'x.lock')), 'linked own entries removed');
  assert.ok(isLink(path.join(folder, 'daemon')), 'a link out of ~/.claude stays');
});

// ---- what Claude Code does not carry to another home is own; `local` stays shared
withHome((home, claude) => {
  const dirs = ['storage-v2', 'image-cache', 'paste-cache', 'mcp-skill-archives', 'api-dumps', 'chrome', 'downloads',
    'local-settings', 'project-settings', 'scratch', 'local'];
  const files = ['antproto.json', '.claude.json.backup.123', '.claude.json.tmp.1.2', '.host-config-snapshot-x-1-abcdef'];
  for (const d of dirs) fs.mkdirSync(path.join(claude, d));
  for (const f of files) fs.writeFileSync(path.join(claude, f), 'x');
  const folder = P.folderFor('a1', home);
  P.prepareFolder(folder, claude, home);
  for (const n of [...dirs.filter((d) => d !== 'local'), ...files]) assert.ok(!exists(path.join(folder, n)), n + ' not linked');
  assert.ok(isLink(folder + '/local'), 'local is linked');
  // made in the folder: stays there, not moved into ~/.claude
  fs.writeFileSync(folder + '/.claude.json.tmp.3.4', '{}');
  const r = P.prepareFolder(folder, claude, home);
  assert.ok(fs.existsSync(folder + '/.claude.json.tmp.3.4') && !exists(claude + '/.claude.json.tmp.3.4'));
  assert.ok(!r.merged.includes('.claude.json.tmp.3.4'));
});

// ---- `.cc-writes`, the staging folder of Claude Code's writes, is own
withHome((home, claude) => {
  assert.ok(P.OWN_ENTRIES.includes('.cc-writes'));
  fs.mkdirSync(claude + '/.cc-writes');
  const folder = P.folderFor('a1', home);
  P.prepareFolder(folder, claude, home);
  assert.ok(!exists(folder + '/.cc-writes'), 'not linked');
  fs.mkdirSync(folder + '/.cc-writes');
  fs.writeFileSync(folder + '/.cc-writes/w', 'mid-write');
  const r = P.prepareFolder(folder, claude, home);
  assert.ok(fs.existsSync(folder + '/.cc-writes/w') && !r.merged.includes('.cc-writes'), 'stays');
  assert.ok(!fs.existsSync(claude + '/.cc-writes/w'));
});

// ---- a ~/.claude that is a link to a real folder links its entries, and takes what the folder made
withHome((home) => {
  const real = path.join(home, 'dotfiles-claude');
  fs.renameSync(path.join(home, '.claude'), real);
  const claude = path.join(home, '.claude');
  fs.symlinkSync(real, claude);
  const folder = P.folderFor('a1', home);
  P.prepareFolder(folder, claude, home);
  assert.ok(isLink(folder + '/projects') && isLink(folder + '/CLAUDE.md'));
  assert.strictEqual(fs.readFileSync(folder + '/projects/p/s.jsonl', 'utf8'), '{}\n');
  fs.writeFileSync(folder + '/notes.md', 'mine');
  const r = P.prepareFolder(folder, claude, home);
  assert.strictEqual(fs.readFileSync(real + '/notes.md', 'utf8'), 'mine');
  assert.ok(isLink(folder + '/notes.md') && r.merged.includes('notes.md'));
});

// ---- the folder spelled through a link and `..` is the same place the kernel sees (here ~/.claude: outside)
withHome((home, claude) => {
  fs.mkdirSync(home + '/x');
  fs.symlinkSync(claude + '/projects', home + '/x/link');
  fs.chmodSync(claude, 0o755);
  const before = snapshot(claude);
  assert.throws(() => P.prepareFolder(home + '/x/link/..', claude, home), OUTSIDE);
  assert.strictEqual(mode(claude), 0o755);
  assert.throws(() => P.prepareFolder(home + '/x/link/../newdir', claude, home), OUTSIDE);
  assert.ok(!exists(claude + '/newdir'));
  assert.deepStrictEqual(snapshot(claude), before);
  assert.strictEqual(P.isDefaultFolder(home + '/x/link/..', home), true);
  assert.throws(() => P.removeFolder(home + '/.config/agentic-works/profiles/a/../..', home), /profiles folder|\.\./);
});

// ---- ~/.claude's entry is a link: the folder's entry merges into the link's target, or stays and is reported
withHome((home, claude) => {
  const dot = path.join(home, 'dotfiles');
  fs.mkdirSync(dot);
  fs.writeFileSync(dot + '/settings.json', '{"dot":1}', { mode: 0o600 });
  fs.chmodSync(dot + '/settings.json', 0o600);
  fs.unlinkSync(claude + '/settings.json');
  fs.symlinkSync(dot + '/settings.json', claude + '/settings.json');
  const other = path.join(home, 'disk2-projects');
  fs.renameSync(claude + '/projects', other);
  fs.symlinkSync(other, claude + '/projects');
  fs.symlinkSync(path.join(home, 'gone'), claude + '/x');
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(folder + '/settings.json', '{"new":1}', { mode: 0o644 });
  const later = new Date(Date.now() + 60000);
  fs.utimesSync(folder + '/settings.json', later, later);
  fs.mkdirSync(folder + '/projects/p', { recursive: true });
  fs.writeFileSync(folder + '/projects/p/new.jsonl', 'N');
  fs.writeFileSync(folder + '/x', 'keep me');
  const r = P.prepareFolder(folder, claude, home);
  assert.strictEqual(fs.readFileSync(dot + '/settings.json', 'utf8'), '{"new":1}');
  assert.strictEqual(mode(dot + '/settings.json'), 0o600);
  assert.ok(isLink(folder + '/settings.json'));
  assert.strictEqual(fs.readFileSync(other + '/p/new.jsonl', 'utf8'), 'N');
  assert.ok(isLink(folder + '/projects'));
  assert.ok(!isLink(folder + '/x') && fs.readFileSync(folder + '/x', 'utf8') === 'keep me', 'dangling: stays');
  assert.deepStrictEqual(r.failed.map((f) => f.name), ['x']);
  assert.ok(r.merged.includes('settings.json') && r.merged.includes('projects'));
});

// ---- N1, A: the home, which holds a linked ~/.claude (not its target), is outside the profiles folder: refused
withHome((home) => {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-disk2-'));
  try {
    fs.renameSync(path.join(home, '.claude'), target + '/claude');
    fs.symlinkSync(target + '/claude', path.join(home, '.claude'));
    fs.writeFileSync(home + '/.bashrc', 'rc');
    fs.mkdirSync(home + '/Documents');
    fs.mkdirSync(home + '/projects/app', { recursive: true });
    fs.writeFileSync(home + '/projects/app/main.py', 'print()');
    fs.writeFileSync(home + '/CLAUDE.md', 'user rules');
    const beforeHome = snapshot(home);
    const beforeTarget = snapshot(target);
    const m = mode(home);
    assert.throws(() => P.prepareFolder('~', '~/.claude', home), OUTSIDE);
    assert.throws(() => P.prepareFolder(home, '~/.claude', home), OUTSIDE);
    assert.deepStrictEqual(snapshot(home), beforeHome);
    assert.deepStrictEqual(snapshot(target), beforeTarget);
    assert.strictEqual(mode(home), m);
    assert.strictEqual(fs.readFileSync(home + '/CLAUDE.md', 'utf8'), 'user rules');
  } finally { fs.rmSync(target, { recursive: true, force: true }); }
});

// ---- N2, D: isDefaultFolder and accountEmail do not throw on a path that cannot be resolved, and accountEmail does
// not take its `..` by text: the file that reading would find exists, and is not read
withHome((home, claude) => {
  assert.strictEqual(P.isDefaultFolder('/no-such-dir/../h/.claude', '/h'), false);
  assert.strictEqual(P.isDefaultFolder(home + '/nope/../.claude', home), false);
  fs.writeFileSync(claude + '/.claude.json', JSON.stringify({ oauthAccount: { emailAddress: 'me@example.com' } }));
  assert.strictEqual(P.accountEmail(home + '/nope/../.claude', home), '');
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(folder + '/.claude.json', JSON.stringify({ oauthAccount: { emailAddress: 'lee@example.com' } }));
  assert.strictEqual(P.accountEmail(home + '/nope/../.config/agentic-works/profiles/a1/claude', home), '');
  assert.strictEqual(P.accountEmail(folder, home), 'lee@example.com');
  assert.throws(() => P.prepareFolder(home + '/nope/../f', home + '/.claude', home), /\.\./);
});

// ---- O1: an entry of ~/.claude that links into the folder's own entry fails and loses nothing
withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder + '/projects/p', { recursive: true });
  fs.writeFileSync(folder + '/projects/p/s.jsonl', 'convo');
  fs.rmSync(claude + '/projects', { recursive: true });
  fs.symlinkSync(folder + '/projects', claude + '/projects');
  const r = P.prepareFolder(folder, claude, home);
  assert.deepStrictEqual(r.failed.map((f) => f.name), ['projects']);
  assert.strictEqual(fs.readFileSync(folder + '/projects/p/s.jsonl', 'utf8'), 'convo');
  assert.strictEqual(fs.readFileSync(claude + '/projects/p/s.jsonl', 'utf8'), 'convo');
  assert.ok(!isLink(folder + '/projects'));
});
withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder + '/projects/p', { recursive: true });
  fs.writeFileSync(folder + '/projects/p/s.jsonl', 'convo');
  fs.rmSync(claude + '/projects', { recursive: true });
  fs.mkdirSync(claude + '/projects');
  fs.symlinkSync(folder + '/projects/p', claude + '/projects/p');
  const r = P.prepareFolder(folder, claude, home);
  assert.deepStrictEqual(r.failed.map((f) => f.name), ['projects']);
  assert.strictEqual(fs.readFileSync(folder + '/projects/p/s.jsonl', 'utf8'), 'convo');
  assert.strictEqual(fs.readFileSync(claude + '/projects/p/s.jsonl', 'utf8'), 'convo');
});

// ---- O2: a link inside a directory the folder made is carried over as a link
withHome((home, claude) => {
  const elsewhere = path.join(home, 'elsewhere');
  fs.mkdirSync(elsewhere + '/mine', { recursive: true });
  fs.writeFileSync(elsewhere + '/mine/SKILL.md', 'mine');
  fs.mkdirSync(claude + '/skills');
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder + '/skills', { recursive: true });
  fs.symlinkSync('../../../../../../elsewhere/mine', folder + '/skills/mine');
  fs.symlinkSync('/nowhere', folder + '/skills/other');
  fs.writeFileSync(claude + '/skills/other', 'real one');
  const r = P.prepareFolder(folder, claude, home);
  assert.ok(isLink(claude + '/skills/mine'));
  assert.strictEqual(fs.realpathSync(claude + '/skills/mine'), fs.realpathSync(elsewhere + '/mine'));
  assert.strictEqual(path.isAbsolute(fs.readlinkSync(claude + '/skills/mine')), true);
  assert.strictEqual(fs.readFileSync(claude + '/skills/other', 'utf8'), 'real one', 'an existing entry stays');
  assert.ok(isLink(folder + '/skills') && r.merged.includes('skills') && r.failed.length === 0);
});

// ---- O3: removeFolder refuses a folder that overlaps ~/.claude, even through a link at the profiles root; there, the
// profile's own folder is refused by the shape check
withHome((home, claude) => {
  fs.mkdirSync(claude + '/prof/p-1/claude', { recursive: true });
  fs.writeFileSync(claude + '/prof/p-1/claude/keep', 'k');
  fs.mkdirSync(home + '/.config/agentic-works', { recursive: true });
  fs.symlinkSync(claude + '/prof', home + '/.config/agentic-works/profiles');
  const before = snapshot(claude);
  assert.throws(() => P.removeFolder(home + '/.config/agentic-works/profiles/p-1/claude', home), /overlaps/);
  assert.throws(() => P.removeFolder(home + '/.config/agentic-works/profiles/p-1', home), SHAPE);
  assert.deepStrictEqual(snapshot(claude), before);
});

// ---- one failing entry does not stop the others
if (process.getuid && process.getuid() !== 0) withHome((home, claude) => {
  fs.mkdirSync(claude + '/skills/b', { recursive: true });
  fs.writeFileSync(claude + '/zlast.md', 'z');
  const folder = P.folderFor('a1', home);
  P.prepareFolder(folder, claude, home);
  fs.unlinkSync(folder + '/skills');
  fs.mkdirSync(folder + '/skills/a', { recursive: true });
  fs.writeFileSync(folder + '/skills/a/SKILL.md', 'a');
  fs.unlinkSync(folder + '/zlast.md');
  fs.chmodSync(claude + '/skills', 0o555);
  try {
    const r = P.prepareFolder(folder, claude, home);
    assert.deepStrictEqual(r.failed.map((f) => f.name), ['skills']);
    assert.strictEqual(typeof r.failed[0].error, 'string');
    assert.ok(isLink(folder + '/zlast.md'), 'a later entry is linked');
    assert.ok(!isLink(folder + '/skills') && fs.existsSync(folder + '/skills/a/SKILL.md'), 'the failed entry stays as it was');
    assert.ok(!r.merged.includes('skills'));
  } finally { fs.chmodSync(claude + '/skills', 0o755); }
});

// ---- a newer file goes over ~/.claude's copy whole, keeping its mode, leaving no temp file
withHome((home, claude) => {
  fs.chmodSync(claude + '/settings.json', 0o600);
  const folder = P.folderFor('a1', home);
  P.prepareFolder(folder, claude, home);
  fs.unlinkSync(folder + '/settings.json');
  fs.writeFileSync(folder + '/settings.json', '{"new":1}', { mode: 0o644 });
  const later = new Date(Date.now() + 60000);
  fs.utimesSync(folder + '/settings.json', later, later);
  P.prepareFolder(folder, claude, home);
  assert.strictEqual(fs.readFileSync(claude + '/settings.json', 'utf8'), '{"new":1}');
  assert.strictEqual(mode(claude + '/settings.json'), 0o600);
  assert.ok(!fs.readdirSync(claude).some((n) => n.endsWith('.tmp')), 'no temp file');
});

// ---- the move out of the folder never overwrites what ~/.claude has
withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  P.prepareFolder(folder, claude, home);
  fs.unlinkSync(folder + '/projects');
  fs.mkdirSync(folder + '/projects/p', { recursive: true });
  fs.writeFileSync(folder + '/projects/p/s.jsonl', 'OLDER');
  const earlier = new Date(Date.now() - 600000);
  fs.utimesSync(folder + '/projects/p/s.jsonl', earlier, earlier);
  fs.writeFileSync(folder + '/projects/p/t.jsonl', 'NEW');
  P.prepareFolder(folder, claude, home);
  assert.strictEqual(fs.readFileSync(claude + '/projects/p/s.jsonl', 'utf8'), '{}\n');
  assert.strictEqual(fs.readFileSync(claude + '/projects/p/t.jsonl', 'utf8'), 'NEW');
});

// ---- A1: the reviewer's chain: ~/.claude -> <base>/data/claude-link -> <base>/disk2/claude, and <base>/data is
// given: it is outside the profiles folder, so it is refused and data/photos stays
withHome((home) => {
  const base = path.join(home, 'base');
  fs.mkdirSync(base + '/disk2', { recursive: true });
  fs.renameSync(home + '/.claude', base + '/disk2/claude');
  fs.mkdirSync(base + '/data/photos', { recursive: true });
  fs.writeFileSync(base + '/data/photos/a.jpg', 'jpeg');
  fs.symlinkSync(base + '/disk2/claude', base + '/data/claude-link');
  fs.symlinkSync(base + '/data/claude-link', home + '/.claude');
  const before = snapshot(base);
  const m = mode(base + '/data');
  assert.throws(() => P.prepareFolder(base + '/data', '~/.claude', home), OUTSIDE);
  assert.deepStrictEqual(snapshot(base), before);
  assert.strictEqual(mode(base + '/data'), m);
  assert.ok(!isLink(base + '/data/photos') && read(base + '/data/photos/a.jpg') === 'jpeg');
});

// ---- A2: the folder is confined as the kernel sees it: `..` after a link in the profiles folder leads out of it; and
// the profiles folder itself is not a profile's folder
withHome((home, claude) => {
  const root = path.join(home, '.config/agentic-works/profiles');
  fs.mkdirSync(root + '/x', { recursive: true });
  fs.mkdirSync(home + '/elsewhere/sub', { recursive: true });
  fs.symlinkSync(home + '/elsewhere/sub', root + '/x/link');
  const before = snapshot(home);
  const m = mode(home + '/elsewhere');
  assert.throws(() => P.prepareFolder(root + '/x/link/..', claude, home), OUTSIDE);
  assert.throws(() => P.prepareFolder(root, claude, home), OUTSIDE);
  assert.deepStrictEqual(snapshot(home), before);
  assert.strictEqual(mode(home + '/elsewhere'), m);
});

// ---- A3: the reviewer's chain run through a profile's folder: it passes the first guard and the shape check, and the
// second refuses a folder that a link of ~/.claude's chain lies in (not its first place, not its last)
withHome((home) => {
  const folder = P.folderFor('a1', home);
  const disk2 = path.join(home, 'disk2');
  fs.mkdirSync(disk2);
  fs.renameSync(home + '/.claude', disk2 + '/claude');
  fs.mkdirSync(folder + '/photos', { recursive: true });
  fs.writeFileSync(folder + '/photos/a.jpg', 'jpeg');
  fs.symlinkSync(disk2 + '/claude', folder + '/claude-link');
  fs.symlinkSync(folder + '/claude-link', home + '/.claude');
  const before = snapshot(home);
  const m = mode(folder);
  assert.throws(() => P.prepareFolder(folder, '~/.claude', home), CLASH);
  assert.deepStrictEqual(snapshot(home), before);
  assert.strictEqual(mode(folder), m);
});

// ---- A4: a folder that ~/.claude's path goes through, past a link in it or by a `..` out of it, is refused
withHome((home) => {
  const folder = P.folderFor('a1', home);
  const disk2 = path.join(home, 'disk2');
  fs.mkdirSync(disk2);
  fs.renameSync(home + '/.claude', disk2 + '/claude');
  fs.mkdirSync(disk2 + '/claude/d');
  fs.mkdirSync(folder, { recursive: true });
  fs.symlinkSync(disk2, folder + '/d');
  fs.symlinkSync(folder + '/d/claude', home + '/.claude');
  const before = snapshot(home);
  assert.throws(() => P.prepareFolder(folder, '~/.claude', home), CLASH);
  assert.deepStrictEqual(snapshot(home), before);
  assert.strictEqual(read(home + '/.claude/CLAUDE.md'), 'rules\n');
});
withHome((home) => {
  const folder = P.folderFor('a1', home);
  const real = path.join(path.dirname(folder), 'real-claude');
  fs.mkdirSync(folder + '/sub', { recursive: true });
  fs.renameSync(home + '/.claude', real);
  fs.mkdirSync(real + '/sub');
  fs.symlinkSync(folder + '/sub/../../real-claude', home + '/.claude');
  const before = snapshot(home);
  assert.throws(() => P.prepareFolder(folder, '~/.claude', home), CLASH);
  assert.deepStrictEqual(snapshot(home), before);
  assert.strictEqual(read(home + '/.claude/CLAUDE.md'), 'rules\n');
});

// ---- A5: a ~/.claude whose links go round is refused, and nothing is made
withHome((home) => {
  fs.rmSync(home + '/.claude', { recursive: true });
  fs.symlinkSync(home + '/loop', home + '/.claude');
  fs.symlinkSync(home + '/.claude', home + '/loop');
  const folder = P.folderFor('a1', home);
  assert.throws(() => P.prepareFolder(folder, '~/.claude', home), /more than 40 links/);
  assert.ok(!exists(folder));
});

// ---- B: a ~/.claude child that links to a sibling inside the same entry of the folder fails the entry, in either
// order of listing, and nothing is lost: ~/.claude/projects/<link> -> <folder>/projects/<target>
{
  const targetFirst = [];
  for (const [link, target] of [['q', 'p'], ['p', 'q']]) {
    withHome((home, claude) => {
      fs.rmSync(claude + '/projects/p', { recursive: true });
      const folder = P.folderFor('a1', home);
      fs.mkdirSync(folder + '/projects/p', { recursive: true });
      fs.mkdirSync(folder + '/projects/q');
      fs.writeFileSync(`${folder}/projects/${target}/t.jsonl`, 'T');
      fs.writeFileSync(`${folder}/projects/${link}/s.jsonl`, 'S');
      fs.symlinkSync(`${folder}/projects/${target}`, `${claude}/projects/${link}`);
      targetFirst.push(fs.readdirSync(folder + '/projects')[0] === target);
      const r = P.prepareFolder(folder, claude, home);
      assert.deepStrictEqual(r.failed.map((f) => f.name), ['projects'], `link ${link}`);
      assert.ok(!isLink(folder + '/projects') && !r.linked.includes('projects'));
      assert.strictEqual(read(`${folder}/projects/${target}/t.jsonl`), 'T');
      assert.strictEqual(read(`${folder}/projects/${link}/s.jsonl`), 'S');
    });
  }
  assert.deepStrictEqual(targetFirst.sort(), [false, true], 'the two cases list the link\'s target first, then second');
}

// ---- C: files hard-linked to ~/.claude's (cp -al) are second names of them: both entries are linked, on every start
withHome((home, claude) => {
  fs.mkdirSync(claude + '/skills');
  fs.writeFileSync(claude + '/skills/s.md', 'skill');
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder + '/skills', { recursive: true });
  fs.linkSync(claude + '/settings.json', folder + '/settings.json');
  fs.linkSync(claude + '/skills/s.md', folder + '/skills/s.md');
  for (const run of [1, 2]) {
    const r = P.prepareFolder(folder, claude, home);
    assert.deepStrictEqual(r.failed, [], `run ${run}`);
    assert.ok(r.linked.includes('settings.json') && r.linked.includes('skills'), `run ${run}`);
  }
  assert.ok(isLink(folder + '/settings.json') && isLink(folder + '/skills'));
  assert.strictEqual(read(claude + '/settings.json'), '{"old":true}');
  assert.strictEqual(read(claude + '/skills/s.md'), 'skill');
});

// ---- E1: a FIFO in what the folder made fails its entry; nothing waits on it (run in a child, so a hang fails here)
withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder + '/plans', { recursive: true });
  const made = spawnSync('mkfifo', [folder + '/plans/pipe']);
  if (made.error || made.status !== 0) return; // no mkfifo here
  const script = `const P = require(${JSON.stringify(path.join(__dirname, '..', 'src', 'profileFolder'))});` +
    'process.stdout.write(JSON.stringify(P.prepareFolder(process.argv[1], process.argv[2], process.argv[3])));';
  const run = spawnSync(process.execPath, ['-e', script, folder, claude, home], { timeout: 5000, encoding: 'utf8' });
  assert.ok(!run.error && run.status === 0, `prepareFolder did not finish: ${run.error || run.signal || run.stderr}`);
  const r = JSON.parse(run.stdout);
  assert.deepStrictEqual(r.failed.map((f) => f.name), ['plans']);
  assert.ok(fs.lstatSync(folder + '/plans/pipe').isFIFO() && !isLink(folder + '/plans'));
  assert.ok(r.linked.includes('CLAUDE.md'));
});

// ---- E2: a read-only folder the folder made lands whole and keeps its mode; the entry is linked, now and next time
if (process.getuid && process.getuid() !== 0) withHome((home, claude) => {
  fs.mkdirSync(claude + '/skills');
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder + '/skills/ro', { recursive: true });
  fs.writeFileSync(folder + '/skills/ro/SKILL.md', 'ro');
  fs.chmodSync(folder + '/skills/ro', 0o555);
  try {
    for (const run of [1, 2]) {
      const r = P.prepareFolder(folder, claude, home);
      assert.deepStrictEqual(r.failed, [], `run ${run}`);
      assert.ok(r.linked.includes('skills') && isLink(folder + '/skills'), `run ${run}`);
      assert.strictEqual(read(claude + '/skills/ro/SKILL.md'), 'ro');
      assert.strictEqual(mode(claude + '/skills/ro'), 0o555);
    }
  } finally {
    for (const d of [claude + '/skills/ro', folder + '/skills/ro']) try { fs.chmodSync(d, 0o755); } catch { /* gone */ }
  }
});

// ---- E2: a folder's copy has the source's mode, whatever the umask
withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder + '/plans/team', { recursive: true });
  fs.chmodSync(folder + '/plans/team', 0o770);
  fs.writeFileSync(folder + '/plans/team/p.md', 'p');
  const old = process.umask(0o077);
  let r;
  try { r = P.prepareFolder(folder, claude, home); } finally { process.umask(old); }
  assert.deepStrictEqual(r.failed, []);
  assert.strictEqual(mode(claude + '/plans/team'), 0o770);
  assert.strictEqual(read(claude + '/plans/team/p.md'), 'p');
});

// ---- E3: a link in what moves, to something in the same entry, still leads there once the profile is removed
withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder + '/plans/x', { recursive: true });
  fs.mkdirSync(folder + '/plans/y');
  fs.writeFileSync(folder + '/plans/x/v2.md', 'version 2');
  fs.symlinkSync('v2.md', folder + '/plans/x/latest.md'); // the reviewer's
  fs.symlinkSync(folder + '/plans/x/v2.md', folder + '/plans/x/abs.md');
  fs.symlinkSync('../x/v2.md', folder + '/plans/y/up.md');
  const r = P.prepareFolder(folder, claude, home);
  assert.deepStrictEqual(r.failed, []);
  assert.ok(r.merged.includes('plans'));
  P.removeFolder(folder, home);
  for (const l of ['x/latest.md', 'x/abs.md', 'y/up.md']) assert.strictEqual(read(claude + '/plans/' + l), 'version 2', l);
  assert.strictEqual(fs.readlinkSync(claude + '/plans/x/latest.md'), 'v2.md', 'a relative link that only goes down keeps its text');
});
// ...and when ~/.claude's side of the entry goes through a link, the same place is the one under ~/.claude.
withHome((home, claude) => {
  const elsewhere = path.join(home, 'disk2-y');
  fs.mkdirSync(elsewhere);
  fs.mkdirSync(claude + '/plans');
  fs.symlinkSync(elsewhere, claude + '/plans/y');
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder + '/plans/x', { recursive: true });
  fs.mkdirSync(folder + '/plans/y');
  fs.writeFileSync(folder + '/plans/x/v2.md', 'version 2');
  fs.symlinkSync('../x/v2.md', folder + '/plans/y/up.md');
  const r = P.prepareFolder(folder, claude, home);
  assert.deepStrictEqual(r.failed, []);
  P.removeFolder(folder, home);
  assert.strictEqual(read(elsewhere + '/up.md'), 'version 2');
});

// ---- F1: the reviewer's repro: the folder's `projects` can't be searched (mode 644), so its children can't be looked
// up, and ~/.claude has `projects`. The entry fails, on every start, and what it holds stays
if (process.getuid && process.getuid() !== 0) withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder + '/projects/w', { recursive: true });
  fs.writeFileSync(folder + '/projects/w/convo.jsonl', 'convo');
  fs.chmodSync(folder + '/projects', 0o644);
  try {
    for (const run of [1, 2]) {
      const r = P.prepareFolder(folder, claude, home);
      assert.deepStrictEqual(r.failed.map((f) => f.name), ['projects'], `run ${run}`);
      assert.match(r.failed[0].error, /EACCES/, `run ${run}`);
      assert.ok(!isLink(folder + '/projects') && !r.linked.includes('projects'), `run ${run}`);
      assert.strictEqual(readIn(folder + '/projects', 'w/convo.jsonl'), 'convo', `run ${run}`);
    }
  } finally { fs.chmodSync(folder + '/projects', 0o755); }
});

// ---- F1: a folder in a new entry that can't be searched (600, 644, 400), with no such entry in ~/.claude: the copy
// can't look up its children, so the entry fails, on every start, and what it holds stays
if (process.getuid && process.getuid() !== 0) for (const m of [0o600, 0o644, 0o400]) withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder + '/plans/sub', { recursive: true });
  fs.writeFileSync(folder + '/plans/sub/p.md', 'plan');
  fs.chmodSync(folder + '/plans/sub', m);
  try {
    for (const run of [1, 2]) {
      const at = `mode ${m.toString(8)}, run ${run}`;
      const r = P.prepareFolder(folder, claude, home);
      assert.deepStrictEqual(r.failed.map((f) => f.name), ['plans'], at);
      assert.match(r.failed[0].error, /EACCES/, at);
      assert.ok(!isLink(folder + '/plans') && !r.linked.includes('plans'), at);
      assert.strictEqual(readIn(folder + '/plans/sub', 'p.md'), 'plan', at);
    }
  } finally {
    for (const d of [folder + '/plans/sub', claude + '/plans/sub']) try { fs.chmodSync(d, 0o755); } catch { /* none */ }
  }
});

// ---- F1: removing gives a folder its owner's write right only, never read or search: a folder it can't search (644,
// and 444 without write) or list (300, and 100 without write) makes removing the profile fail, and what it holds stays
if (process.getuid && process.getuid() !== 0) for (const m of [0o644, 0o300, 0o444, 0o100]) withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  P.prepareFolder(folder, claude, home);
  const own = folder + '/sessions';   // an entry of its own, which removing deletes (anything else, unsettled, is refused)
  fs.mkdirSync(own + '/w', { recursive: true });
  fs.writeFileSync(own + '/w/f.md', 'keep');
  fs.chmodSync(own, m);
  try {
    assert.throws(() => P.removeFolder(folder, home), /ENOTEMPTY|EACCES/, `mode ${m.toString(8)}`);
    assert.strictEqual(mode(own), m | 0o200, 'no right but write is given');
    assert.strictEqual(readIn(own, 'w/f.md'), 'keep');
  } finally { try { fs.chmodSync(own, 0o755); } catch { /* gone */ } }
});

// ---- F2: in the profiles folder, only a profile's folder, `<id>/claude`, is prepared or removed. The profile's own
// folder, whose key files sit beside `claude/`, and a folder inside `claude/` are refused, and nothing changes
withHome((home, claude) => {
  const root = path.join(home, '.config/agentic-works/profiles');
  fs.mkdirSync(root + '/a1/claude', { recursive: true });
  const files = { 'anthropic-key': 'acme key', 'gateway.env': 'ANTHROPIC_BASE_URL=https://gateway.example.com\n',
    'claude/.credentials.json': 'LOGIN' };
  for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(root, 'a1', f), text);
  const before = snapshot(home);
  const beforeClaude = snapshot(claude);
  assert.throws(() => P.prepareFolder(root + '/a1', claude, home), SHAPE);
  for (const [f, text] of Object.entries(files)) assert.strictEqual(read(path.join(root, 'a1', f)), text, f);
  assert.deepStrictEqual(snapshot(claude), beforeClaude, 'nothing appears in ~/.claude');
  assert.throws(() => P.prepareFolder(root + '/a1/claude/sub', claude, home), SHAPE);
  assert.ok(!exists(root + '/a1/claude/sub'), 'nothing made');
  assert.throws(() => P.removeFolder(root + '/a1', home), SHAPE);
  assert.deepStrictEqual(snapshot(home), before, 'nothing deleted');
});

// ---- F4: a FIFO at a folder's account file is never read or waited on: accountEmail gives '' and syncAccountFile
// leaves it (in a child, so a hang fails here)
withHome((home) => {
  if (!hasMkfifo(home)) return; // no mkfifo here
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder, { recursive: true });
  spawnSync('mkfifo', [folder + '/.claude.json']);
  fs.writeFileSync(home + '/.claude.json', JSON.stringify({ mcpServers: { acme: {} } }));
  const email = inChild('const e = P.accountEmail(a[0], a[1]);' +
    'P.syncAccountFile(a[0] + "/.claude.json", a[1] + "/.claude.json"); process.stdout.write(JSON.stringify(e));',
  folder, home);
  assert.strictEqual(email, '');
  assert.ok(fs.lstatSync(folder + '/.claude.json').isFIFO(), 'left as it was');
});

// ---- F4: a FIFO at the temp name a write will use (made in the child, which knows its pid) fails that write at once,
// and the file it would go over stays as it was: the account file, then ~/.claude's file the move goes over
withHome((home) => {
  if (!hasMkfifo(home)) return; // no mkfifo here
  const pj = path.join(P.folderFor('a1', home), '.claude.json');
  const own = JSON.stringify({ oauthAccount: { emailAddress: 'lee@example.com' } });
  fs.mkdirSync(path.dirname(pj), { recursive: true });
  fs.writeFileSync(pj, own);
  fs.writeFileSync(home + '/.claude.json', JSON.stringify({ mcpServers: { acme: {} } }));
  const code = inChild(FIFO_AT_TEMP + 'fifoAtTemp(a[0]);' +
    'let r = "written"; try { P.syncAccountFile(a[0], a[1]); } catch (e) { r = e.code; }' +
    'process.stdout.write(JSON.stringify(r));', pj, home + '/.claude.json');
  assert.strictEqual(code, 'EEXIST');
  assert.strictEqual(read(pj), own);
});
withHome((home, claude) => {
  if (!hasMkfifo(home)) return; // no mkfifo here
  const folder = P.folderFor('a1', home);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(folder + '/settings.json', '{"new":1}');
  const later = new Date(Date.now() + 60000);
  fs.utimesSync(folder + '/settings.json', later, later);
  const r = inChild(FIFO_AT_TEMP + 'fifoAtTemp(a[1] + "/settings.json");' +
    'process.stdout.write(JSON.stringify(P.prepareFolder(...a)));', folder, claude, home);
  assert.deepStrictEqual(r.failed.map((f) => f.name), ['settings.json']);
  assert.match(r.failed[0].error, /EEXIST/);
  assert.strictEqual(read(claude + '/settings.json'), '{"old":true}');
  assert.ok(!isLink(folder + '/settings.json') && read(folder + '/settings.json') === '{"new":1}', 'kept, not linked');
});

// ---- Remove (note 230): removablePath says where removeFolder would delete, or why it won't, changing nothing; given
// the profile's id, only that profile's folder, as the kernel sees it, passes (a link from its folder to another's: not)
withHome((home, claude) => {
  const root = path.join(home, '.config/agentic-works/profiles');
  const folder = P.folderFor('a1', home);
  P.prepareFolder(folder, claude, home);
  fs.writeFileSync(folder + '/.credentials.json', 'LOGIN');
  fs.mkdirSync(root + '/a3/claude', { recursive: true });
  fs.symlinkSync(root + '/a3', root + '/a2');
  const before = snapshot(home);
  assert.strictEqual(P.removablePath(folder, home), folder);
  assert.strictEqual(P.removablePath('~/.config/agentic-works/profiles/a1/claude', home, 'a1'), folder);
  assert.strictEqual(P.removablePath(root + '/a2/claude', home), root + '/a2/claude', 'a profile\'s folder, a3\'s');
  assert.throws(() => P.removablePath(root + '/a2/claude', home, 'a2'), /Refusing to remove .*: it is not a2's folder/);
  assert.throws(() => P.removablePath(folder, home, 'a3'), /it is not a3's folder/);
  for (const bad of ['~/.claude', claude, home, root + '/a1', root + '/a1/claude/projects']) assert.throws(() => P.removablePath(bad, home, 'a1'), /Refusing to remove/, bad);
  assert.deepStrictEqual(snapshot(home), before, 'nothing changed');
  assert.throws(() => P.removeFolder(root + '/a2/claude', home, 'a2'), /not a2's folder/);
  assert.ok(exists(root + '/a3/claude'), 'another profile\'s folder stays');
  P.removeFolder(folder, home, 'a1');
  assert.ok(!exists(folder) && fs.existsSync(claude + '/projects/p/s.jsonl'));
});

// ---- Remove: removeOwnFiles deletes the files a profile made in its own folder, `<id>/` (a key file, a gateway file),
// then that folder once nothing is left in it; a link goes, never what it points at; one gone already is fine. With no
// files, the folder alone, when empty (a sign-in's, once its claude/ is removed)
withHome((home) => {
  const root = path.join(home, '.config/agentic-works/profiles');
  fs.mkdirSync(root + '/a1', { recursive: true });
  fs.writeFileSync(root + '/a1/anthropic-key', 'acme key', { mode: 0o600 });
  P.removeOwnFiles('a1', ['~/.config/agentic-works/profiles/a1/anthropic-key'], home);
  assert.ok(!exists(root + '/a1'), 'the file, and its folder');
  fs.mkdirSync(root + '/a2');
  fs.writeFileSync(home + '/target', 'theirs');
  fs.symlinkSync(home + '/target', root + '/a2/gateway.env');
  P.removeOwnFiles('a2', [root + '/a2/gateway.env', root + '/a2/openai-key'], home);
  assert.ok(!exists(root + '/a2') && read(home + '/target') === 'theirs', 'the link goes; what it points at stays');
  fs.mkdirSync(root + '/a3/claude', { recursive: true });
  fs.writeFileSync(root + '/a3/openai-key', 'k');
  P.removeOwnFiles('a3', [root + '/a3/openai-key'], home);
  assert.ok(!exists(root + '/a3/openai-key') && exists(root + '/a3/claude'), 'something else there: the folder stays');
  P.removeFolder(root + '/a3/claude', home, 'a3');
  P.removeOwnFiles('a3', [], home);
  assert.ok(!exists(root + '/a3'));
  P.removeOwnFiles('a4', [], home);   // none there: fine
});

// ---- removeOwnFiles refuses, deleting nothing, even what it could: a file not in the profile's own folder (another
// profile's, the profiles folder's or its parent's, ~/.claude's, the home's, through a link or a `..`), a folder, an id
// that is not one name, and a profiles folder linked into ~/.claude
withHome((home, claude) => {
  const root = path.join(home, '.config/agentic-works/profiles');
  fs.mkdirSync(root + '/a1/sub', { recursive: true });
  fs.mkdirSync(root + '/a2');
  fs.writeFileSync(root + '/a1/anthropic-key', 'mine');
  fs.writeFileSync(root + '/a2/anthropic-key', 'theirs');
  fs.writeFileSync(path.dirname(root) + '/anthropic-key', 'connect claude\'s');
  fs.symlinkSync(root + '/a2', root + '/a1/to-a2');
  const before = snapshot(home);
  const mine = root + '/a1/anthropic-key';
  for (const bad of [root + '/a2/anthropic-key', '~/.config/agentic-works/anthropic-key', root + '/x', claude + '/.credentials.json',
    '~/.claude/settings.json', home + '/x', root + '/a1/to-a2/anthropic-key', root + '/a1/../a2/anthropic-key', root + '/a1/sub/x']) {
    assert.throws(() => P.removeOwnFiles('a1', [mine, bad], home), /Refusing to remove/, bad);
  }
  assert.throws(() => P.removeOwnFiles('a1', [mine, root + '/a1/sub'], home), /it is not a file/);
  for (const id of ['', '.', '..', 'a1/sub', '../a1', null]) assert.throws(() => P.removeOwnFiles(id, [mine], home), /not a profile's id/, JSON.stringify(id));
  assert.deepStrictEqual(snapshot(home), before, 'nothing deleted');
});
withHome((home, claude) => {
  fs.mkdirSync(claude + '/profiles/a1', { recursive: true });
  fs.writeFileSync(claude + '/profiles/a1/anthropic-key', 'k');
  fs.mkdirSync(path.join(home, '.config/agentic-works'), { recursive: true });
  fs.symlinkSync(claude + '/profiles', path.join(home, '.config/agentic-works/profiles'));
  assert.throws(() => P.removeOwnFiles('a1', ['~/.config/agentic-works/profiles/a1/anthropic-key'], home), /Refusing to remove .*: it is inside/);
  P.removeOwnFiles('a1', [], home);
  assert.strictEqual(read(claude + '/profiles/a1/anthropic-key'), 'k');
  fs.unlinkSync(claude + '/profiles/a1/anthropic-key');
  P.removeOwnFiles('a1', [], home);
  assert.ok(exists(claude + '/profiles/a1'), 'an empty folder in ~/.claude stays too');
});

// ---- Remove's sign-out (R58): how a profile's folder stands. 'own', a folder there itself whose real path is exactly
// `<real root>/<id>/claude`, or 'none', nothing there yet, is signed out (and settled first); a link there, made by hand,
// or anything else, is not, as Claude Code would act on what it leads to
withHome((home, claude) => {
  const root = path.join(home, '.config/agentic-works/profiles');
  const folder = P.folderFor('a1', home);
  assert.strictEqual(P.folderKind(folder, home, 'a1'), 'none', 'not there yet');
  P.prepareFolder(folder, claude, home);
  assert.strictEqual(P.folderKind(folder, home, 'a1'), 'own');
  assert.strictEqual(P.folderKind('~/.config/agentic-works/profiles/a1/claude', home, 'a1'), 'own', 'as listed');
  fs.mkdirSync(root + '/a2');
  fs.symlinkSync(folder, root + '/a2/claude');   // to another profile's folder
  fs.mkdirSync(root + '/a3');
  fs.symlinkSync(claude, root + '/a3/claude');   // to ~/.claude
  fs.mkdirSync(root + '/a4');
  fs.writeFileSync(root + '/a4/claude', 'a file');
  fs.symlinkSync(root + '/a1', root + '/a5');    // the profile's own folder a link: its claude/ is a1's
  const before = snapshot(home);
  assert.deepStrictEqual(['a2', 'a3', 'a4', 'a5'].map((id) => P.folderKind(root + `/${id}/claude`, home, id)), ['link', 'link', 'other', 'other']);
  assert.strictEqual(P.folderKind(folder, home, 'a2'), 'other', 'a1\'s folder is not a2\'s');
  assert.deepStrictEqual(snapshot(home), before, 'nothing changed');
});

// ---- Remove keeps what a profile's runs made (R59): removing refuses a folder that holds an entry neither its own nor a
// link, which ~/.claude lacks until the folder is settled (prepareFolder), naming it, and deletes nothing; settled, it
// goes, and what was made is in ~/.claude
withHome((home, claude) => {
  const folder = P.folderFor('a1', home);
  P.prepareFolder(folder, claude, home);
  fs.writeFileSync(folder + '/.credentials.json', 'LOGIN');
  fs.writeFileSync(folder + '/notes.md', 'mine');
  fs.mkdirSync(folder + '/agents');
  fs.writeFileSync(folder + '/agents/a.md', 'an agent');
  assert.deepStrictEqual(P.unsettledEntries(folder, home), ['agents', 'notes.md']);
  const before = snapshot(home);
  assert.throws(() => P.removeFolder(folder, home, 'a1'), /^Error: Refusing to remove .*: agents and notes\.md in it are not in ~\/\.claude yet\.$/);
  fs.unlinkSync(folder + '/notes.md');
  assert.throws(() => P.removeFolder(folder, home, 'a1'), /: agents in it is not in ~\/\.claude yet\.$/);
  fs.writeFileSync(folder + '/notes.md', 'mine');
  assert.deepStrictEqual(snapshot(home), before, 'nothing deleted');
  assert.deepStrictEqual(P.prepareFolder(folder, claude, home).failed, []);
  assert.deepStrictEqual(P.unsettledEntries(folder, home), [], 'settled: links, and its own');
  P.removeFolder(folder, home, 'a1');
  assert.ok(!exists(folder));
  assert.deepStrictEqual([read(claude + '/notes.md'), read(claude + '/agents/a.md'), read(claude + '/CLAUDE.md')], ['mine', 'an agent', 'rules\n']);
  assert.deepStrictEqual(P.unsettledEntries(folder, home), [], 'none there: none');
  // a link at the folder's place: nothing in it is its own to settle, and only the link goes
  fs.mkdirSync(path.dirname(folder), { recursive: true });
  fs.symlinkSync(claude, folder);
  assert.deepStrictEqual(P.unsettledEntries(folder, home), []);
  P.removeFolder(folder, home, 'a1');
  assert.ok(!exists(folder) && fs.existsSync(claude + '/notes.md'));
});

// ---- R88: what writeAtomic writes is flushed to disk before it is put in place, renamed over the file or, made new,
// linked in; and its mode is its owner's alone either way
withHome((home) => {
  const calls = [], SPY = ['fsyncSync', 'renameSync', 'linkSync'], real = {};
  for (const k of SPY) { real[k] = fs[k]; fs[k] = function (...args) { calls.push(k); return real[k].apply(this, args); }; }
  const order = {};
  try {
    P.writeAtomic(path.join(home, 'w', 'replaced'), 'one\n');
    order.replaced = calls.splice(0);
    P.writeAtomic(path.join(home, 'w', 'made'), 'two\n', { replace: false });
    order.made = calls.splice(0);
  } finally { for (const k of SPY) fs[k] = real[k]; }
  assert.deepStrictEqual(order, { replaced: ['fsyncSync', 'renameSync'], made: ['fsyncSync', 'linkSync'] }, 'synced, then put in place');
  assert.deepStrictEqual([read(path.join(home, 'w', 'replaced')), read(path.join(home, 'w', 'made'))], ['one\n', 'two\n']);
  assert.deepStrictEqual([mode(path.join(home, 'w', 'replaced')), mode(path.join(home, 'w', 'made'))], [0o600, 0o600]);
  assert.deepStrictEqual(fs.readdirSync(path.join(home, 'w')).sort(), ['made', 'replaced'], 'no temp file left');
});

console.log('profileFolder.test.js ok');
