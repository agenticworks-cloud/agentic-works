'use strict';
// Uninstalling (src/uninstall.js): the secret check's uninstall, aw-mcp-filter's entries put back, then the own skill
// (while unedited) and the parts' copies, and last the clean-up of the older version's places (src/cleanUp.js); whatever
// is missing or broken, it exits 0.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { syncSkills, ownSkills, OWN_RECORD, OLD_OWN_RECORD, RECORD } = require('../src/skills');
const { COPIES, uninstallAll } = require('../src/uninstall');
const { oldPlaces, newPlaces } = require('../src/places');
const secret = require('../parts/agents/src/secretHookInstall');

const root = path.join(__dirname, '..');
const temps = [];
process.on('exit', () => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const exists = (p) => { try { fs.lstatSync(p); return true; } catch (e) { return false; } };
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

assert.deepStrictEqual(COPIES, [
  '.cache/agentic-works/current.teams',
  '.cache/agentic-works/current.jira',
  '.cache/agentic-works/current.confluence',
  '.cache/agentic-works/current-pr.md',
  '.cache/agentic-works/current-commit.md',
  '.cache/agentic-works/current.email',
  '.cache/agentic-works/needs-you.teams',
  '.cache/agentic-works/needs-you.email',
  '.cache/agentic-works/chat-names.teams',
]);

// Claude's settings with a key in them, one file for each process: of a window that was killed, just written, and of one
// that still runs (this test's parent, for one)
const KEYS = path.join('.cache', 'agentic-works', 'launches'), ENDED = spawnSync(process.execPath, ['-e', '']).pid;
const LEFT = path.join(KEYS, `${ENDED}-0a0a0a0a0a0a0a0a.json`), IN_USE = path.join(KEYS, `${process.ppid}-0b0b0b0b0b0b0b0b.json`);

// What Codex tabs have of the company's server (note 823): the list of its tools, and a skill got with it
const FOR_CODEX = ['.cache/agentic-works/company-servers/acme-docs.json', '.cache/agentic-works/codex-skills/acme-docs/seed-data/0123456789ab/SKILL.md'];

// A temp home with the own skill (its ~/.agents copy edited), a company skill, the current files and the lists of what
// needs him, two files beside them, Claude's settings with a key, and the secret check's program and entries.
function setup() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-uninstall-'));
  temps.push(home);
  syncSkills(ownSkills(root), { home, record: OWN_RECORD });
  const edited = path.join(home, '.agents', 'skills', 'agentic-works-items', 'SKILL.md');
  fs.appendFileSync(edited, '\nmy own line\n');
  const src = path.join(home, 'pkg', 'acme-tool');
  put(path.join(src, 'SKILL.md'), '---\nname: acme-tool\n---\nv1\n');
  syncSkills([{ id: 'acme-tool', source: src }], { home });
  for (const c of COPIES) put(path.join(home, c), '# a copy\n');
  for (const f of FOR_CODEX) put(path.join(home, f), '# got with the company\'s server\n');
  put(path.join(home, '.cache', 'agentic-works', 'copies', 'jira', 'issues', 'ACME-1.jira'), 'issue\n');
  put(path.join(home, '.cache', 'agentic-works', 'copies', 'teams', 'chats', 'one.teams'), 'chat\n');
  for (const f of [LEFT, IN_USE]) put(path.join(home, f), '{"env":{"ANTHROPIC_API_KEY":"sk-ant-made-up"}}');
  const { dir, file } = secret.paths({ HOME: home });
  secret.installProgram({ dir, srcDir: path.join(root, 'parts', 'agents', 'src') });
  secret.installEntries({ file, node: process.execPath, dir });
  return { home, dir, file, edited };
}
const run = (home) => spawnSync(process.execPath, [path.join(root, 'src', 'uninstall.js')],
  { env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home }, encoding: 'utf8' });

// An older Agentic Works installed beside this one: in a code-server's list, its package.json without the new folders
function installOlder(home) {
  const ext = path.join(home, '.local', 'share', 'code-server', 'extensions');
  put(path.join(ext, 'agenticworks.agentic-works-1.1.45', 'package.json'), JSON.stringify({ name: 'agentic-works', version: '1.1.45' }));
  put(path.join(ext, 'extensions.json'), JSON.stringify([{ identifier: { id: 'agenticworks.agentic-works' }, version: '1.1.45', relativeLocation: 'agenticworks.agentic-works-1.1.45' }]));
}
// Something in each of the older version's places, all of it carried over; the places, by name
function fillOld(home) {
  const old = oldPlaces(home);
  for (const k of ['chirp', 'jay', 'cachePerch', 'cacheKestrel', 'codeindex', 'voice', 'secretCheck', 'secretWindows', 'copiesOpen',
    'email', 'repoPages', 'itemClaims', 'notedMerges', 'openTabs']) put(path.join(old[k], 'a-file'), 'old\n');
  put(old.ownSkillsRecord, '{"version":1,"skills":{}}\n');
  const carried = { 'jira-seen': 'copied', 'secret-check': 'copied', 'handles-key': 'copied', 'noted-merges': 'copied' };
  put(newPlaces(home).record, JSON.stringify({ version: 1, carried, installs: {} }));
  return old;
}

// the whole thing, as a program: the secret check's entries and folder, the own skill, the copies
{
  const s = setup();
  assert.ok(exists(path.join(s.dir, 'secretHook.js')), 'the secret check is planted');
  assert.ok(fs.readFileSync(s.file, 'utf8').includes('secretHook.js'), 'its entries are planted');
  const r = run(s.home);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(!exists(s.dir), 'the secret check folder is gone (the env reached it)');
  assert.ok(!fs.readFileSync(s.file, 'utf8').includes('secretHook.js'), 'its entries are gone');
  assert.ok(!exists(path.join(s.home, '.claude', 'skills', 'agentic-works-items')), 'the unedited own skill is gone');
  assert.ok(exists(s.edited), 'the edited own skill stays');
  assert.ok(exists(path.join(s.home, '.claude', 'skills', 'acme-tool', 'SKILL.md')), 'the company skill stays');
  assert.ok(exists(path.join(s.home, RECORD)), 'the company record stays');
  for (const c of COPIES) assert.ok(!exists(path.join(s.home, c)), `${c} is gone`);
  for (const f of FOR_CODEX) assert.ok(!exists(path.join(s.home, ...f.split('/').slice(0, 3))), `${f} is gone, its folder with it`);
  assert.deepStrictEqual([exists(path.join(s.home, LEFT)), exists(path.join(s.home, IN_USE))], [false, true], 'a key that was left behind is gone; one in use stays');
  assert.ok(exists(path.join(s.home, '.cache', 'agentic-works', 'copies', 'jira', 'issues', 'ACME-1.jira')), 'files beside the copies stay');
  assert.ok(exists(path.join(s.home, '.cache', 'agentic-works', 'copies', 'teams', 'chats', 'one.teams')));

  // again, on what is left
  const again = run(s.home);
  assert.strictEqual(again.status, 0, again.stderr);
  assert.ok(exists(s.edited));
}

// a home with nothing in it
{
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-uninstall-'));
  temps.push(home);
  const r = run(home);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(fs.readdirSync(home), [], 'nothing is made');
}

// an uninstall before the new version's first start: only the older record names the own skill; its unedited copy goes.
// The own skill's step reads that record before the clean-up deletes it, as nothing older is installed; with an older
// version installed, the older record is left as it was
for (const older of [false, true]) {
  const s = setup();
  fs.rmSync(path.join(s.home, OWN_RECORD));
  fs.rmSync(path.join(s.home, '.claude', 'skills', 'agentic-works-items'), { recursive: true });
  fs.rmSync(path.join(s.home, '.agents', 'skills', 'agentic-works-items'), { recursive: true });
  syncSkills(ownSkills(root), { home: s.home, record: OLD_OWN_RECORD });
  const old = fs.readFileSync(path.join(s.home, OLD_OWN_RECORD), 'utf8');
  if (older) installOlder(s.home);
  const r = run(s.home);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(!exists(path.join(s.home, '.claude', 'skills', 'agentic-works-items')), 'the older version\'s unedited copy is gone');
  assert.ok(!exists(path.join(s.home, '.agents', 'skills', 'agentic-works-items')));
  if (older) assert.strictEqual(fs.readFileSync(path.join(s.home, OLD_OWN_RECORD), 'utf8'), old, 'the older record is left as it was');
  else assert.ok(!exists(path.join(s.home, OLD_OWN_RECORD)), 'the clean-up deleted the older record, after the own skill\'s step read it');
}

// the clean-up runs last (src/cleanUp.js, note 131): with nothing older installed, the older version's places go; the
// copies under copies/ and the new places stay
{
  const s = setup();
  const old = fillOld(s.home);
  const r = run(s.home);
  assert.strictEqual(r.status, 0, r.stderr);
  for (const [k, p] of Object.entries(old)) assert.ok(!exists(p), `${k} is gone`);
  // to stderr, after the own skill's lines
  assert.deepStrictEqual(r.stderr.trim().split('\n').filter((l) => !l.startsWith('Skills: ')), ['Deleted the old folders: '
    + '~/.claude/perch-item-claims, ~/.claude/perch-open-tabs, ~/.claude/perch-noted-merges, ~/.config/agentic-works/own-skills.json, '
    + '~/.chirp, ~/.cache/kestrel, ~/.cache/perch, ~/.jay, ~/.cache/agentic-works/email, ~/.cache/agentic-works/repo-pages, ~/.local/share/perch.']);
  assert.ok(r.stderr.endsWith('~/.local/share/perch.\n'), 'the clean-up is last');
  assert.ok(exists(path.join(s.home, '.cache', 'agentic-works', 'copies', 'jira', 'issues', 'ACME-1.jira')), 'the copies under copies/ stay');
  assert.ok(exists(path.join(s.home, '.cache', 'agentic-works', 'copies', 'teams', 'chats', 'one.teams')));
  assert.ok(exists(newPlaces(s.home).record), "the carry-over's record stays");
  assert.ok(exists(path.join(s.home, OWN_RECORD)), "the own skills' new record stays");
}

// with an older one installed (an extensions.json in the temp home), they stay, and the log says why
{
  const s = setup();
  const old = fillOld(s.home);
  installOlder(s.home);
  const r = run(s.home);
  assert.strictEqual(r.status, 0, r.stderr);
  for (const [k, p] of Object.entries(old)) assert.ok(exists(p), `${k} stays`);
  assert.deepStrictEqual(r.stderr.trim().split('\n').filter((l) => !l.startsWith('Skills: ')),
    ['Kept the old folders: agenticworks.agentic-works 1.1.45 is installed (~/.local/share/code-server/extensions/extensions.json).']);
  for (const c of COPIES) assert.ok(!exists(path.join(s.home, c)), `${c} is gone all the same`);
  assert.ok(exists(path.join(s.home, '.cache', 'agentic-works', 'copies', 'jira', 'issues', 'ACME-1.jira')), 'the copies under copies/ stay');
}

// a record that isn't JSON: the copies still go
{
  const s = setup();
  fs.writeFileSync(path.join(s.home, OWN_RECORD), 'not json {');
  const r = run(s.home);
  assert.strictEqual(r.status, 0, r.stderr);
  for (const c of COPIES) assert.ok(!exists(path.join(s.home, c)), `${c} is gone`);
}

// a step that really throws (a folder where a copy should be) is logged; the others still run, in process and spawned
{
  const s = setup();
  const jira = path.join(s.home, '.cache', 'agentic-works', 'current.jira');
  fs.rmSync(jira);
  put(path.join(jira, 'inner.txt'), 'not ours\n');
  const logs = [];
  uninstallAll({ home: s.home, env: { HOME: s.home, USERPROFILE: s.home }, log: (l) => logs.push(l) });
  assert.ok(!exists(s.dir), 'the secret check went');
  assert.deepStrictEqual([exists(path.join(s.home, LEFT)), exists(path.join(s.home, IN_USE))], [false, true], 'the key left in the home it was given');
  assert.ok(!fs.readFileSync(s.file, 'utf8').includes('secretHook.js'), 'its entries went');
  assert.ok(!exists(path.join(s.home, '.claude', 'skills', 'agentic-works-items')), 'the own skill went');
  for (const c of COPIES.filter((c) => c !== '.cache/agentic-works/current.jira')) assert.ok(!exists(path.join(s.home, c)), `${c} is gone`);
  assert.ok(exists(path.join(jira, 'inner.txt')), 'the folder is left as it was');
  assert.strictEqual(logs.filter((l) => l.includes('.cache/agentic-works/current.jira')).length, 1, logs.join('\n'));

  const r = run(s.home);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stderr.includes('.cache/agentic-works/current.jira'), 'run as a program, the failed step is logged to stderr');
  assert.strictEqual(r.stderr.trim().split('\n').length, 1, r.stderr);
  assert.ok(exists(path.join(jira, 'inner.txt')));
}

// the secret check's uninstall that must leave the settings file (not plain JSON here) answers { ok: false } and never
// throws: logged as a failed step all the same, and the later steps still run
{
  const s = setup();
  fs.writeFileSync(s.file, '{ not json');
  const logs = [];
  uninstallAll({ home: s.home, env: { HOME: s.home, USERPROFILE: s.home }, log: (l) => logs.push(l) });
  assert.deepStrictEqual(logs.filter((l) => l.startsWith('Uninstall: secret check')), [`Uninstall: secret check: ${s.file} is not plain JSON`]);
  assert.strictEqual(fs.readFileSync(s.file, 'utf8'), '{ not json', 'the settings file is left as it is');
  assert.ok(!exists(s.dir), 'the program\'s folder goes all the same');
  assert.ok(!exists(path.join(s.home, '.claude', 'skills', 'agentic-works-items')), 'the own skill went');
  for (const c of COPIES) assert.ok(!exists(path.join(s.home, c)), `${c} is gone`);
}

// aw-mcp-filter's entries (note 722) put back as the servers' own in <home>/.claude.json, which Connect your tools
// writes, and in the one in CLAUDE_CONFIG_DIR, Claude Code's then; in process and spawned; the rest of the file kept
{
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-uninstall-'));
  temps.push(home);
  const own = { type: 'stdio', command: '/opt/m/mcp', args: ['--stdio'], env: { M_ID: 'a1' } };
  const filtered = { type: 'stdio', command: '/g/aw-mcp-filter', args: ['--name', 'mail', '--', '/opt/m/mcp', '--stdio'], env: { M_ID: 'a1' } };
  const docs = { type: 'http', url: 'https://mcp.example.com/mcp', headers: {} };
  const claude = path.join(home, '.claude.json');
  const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  put(claude, JSON.stringify({ userID: 'abc', mcpServers: { mail: filtered, docs } }));
  const logs = [];
  uninstallAll({ home, env: { HOME: home, USERPROFILE: home }, log: (l) => logs.push(l) });
  assert.deepStrictEqual(read(claude), { userID: 'abc', mcpServers: { mail: own, docs } });
  assert.deepStrictEqual(logs, []);

  put(claude, JSON.stringify({ mcpServers: { mail: filtered } }));
  const r = run(home);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(r.stderr, '');
  assert.deepStrictEqual(read(claude), { mcpServers: { mail: own } }, 'run as a program');

  // CLAUDE_CONFIG_DIR naming another folder: both files, the home's too, as Connect your tools writes it all the same
  const config = path.join(home, 'claude-config');
  const other = path.join(config, '.claude.json');
  const withConfig = { HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: config };
  put(other, JSON.stringify({ mcpServers: { mail: filtered } }));
  put(claude, JSON.stringify({ mcpServers: { mail: filtered } }));
  uninstallAll({ home, env: withConfig });
  assert.deepStrictEqual([read(claude), read(other)], [{ mcpServers: { mail: own } }, { mcpServers: { mail: own } }]);
  put(other, JSON.stringify({ mcpServers: { mail: filtered } }));
  put(claude, JSON.stringify({ mcpServers: { mail: filtered } }));
  const spawned = spawnSync(process.execPath, [path.join(root, 'src', 'uninstall.js')],
    { env: { PATH: process.env.PATH, ...withConfig }, encoding: 'utf8' });
  assert.deepStrictEqual([spawned.status, spawned.stderr], [0, '']);
  assert.deepStrictEqual([read(claude), read(other)], [{ mcpServers: { mail: own } }, { mcpServers: { mail: own } }], 'spawned');

  // a config that isn't a JSON object: left as it is, and logged
  put(claude, '{ not json');
  const bad = [];
  uninstallAll({ home, env: { HOME: home, USERPROFILE: home }, log: (l) => bad.push(l) });
  assert.deepStrictEqual(bad, [`Uninstall: MCP filters: ${claude} is not a JSON object; it was left alone`]);
  assert.strictEqual(fs.readFileSync(claude, 'utf8'), '{ not json');
  // each file is its own step: one that fails doesn't stop the other, whichever it is
  for (const [broken, fine] of [[claude, other], [other, claude]]) {
    put(broken, '{ not json');
    put(fine, JSON.stringify({ mcpServers: { mail: filtered } }));
    const logs2 = [];
    uninstallAll({ home, env: withConfig, log: (l) => logs2.push(l) });
    assert.deepStrictEqual(logs2, [`Uninstall: MCP filters: ${broken} is not a JSON object; it was left alone`]);
    assert.strictEqual(fs.readFileSync(broken, 'utf8'), '{ not json');
    assert.deepStrictEqual(read(fine), { mcpServers: { mail: own } }, `${fine}, with ${broken} failing`);
  }
  // CLAUDE_CONFIG_DIR naming the home: one file, so one step
  put(claude, '{ not json');
  for (const dir of [home, home + path.sep]) {
    const once = [];
    uninstallAll({ home, env: { HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: dir }, log: (l) => once.push(l) });
    assert.deepStrictEqual(once, [`Uninstall: MCP filters: ${claude} is not a JSON object; it was left alone`], dir);
  }
}

console.log('uninstall.test.js passed');
