'use strict';
// Uninstalling (src/uninstall.js): the secret check's uninstall, aw-mcp-filter's entries put back, then the own skill
// (while unedited) and the parts' copies; whatever is missing or broken, it exits 0.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { syncSkills, ownSkills, OWN_RECORD, RECORD } = require('../src/skills');
const { COPIES, uninstallAll } = require('../src/uninstall');
const secret = require('../parts/agents/src/secretHookInstall');

const root = path.join(__dirname, '..');
const temps = [];
process.on('exit', () => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const exists = (p) => { try { fs.lstatSync(p); return true; } catch (e) { return false; } };
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

assert.deepStrictEqual(COPIES, [
  '.chirp/current.teams',
  '.jay/current.jira',
  '.jay/current.confluence',
  '.cache/agentic-works/repo-pages/current-pr.md',
  '.cache/agentic-works/repo-pages/current-commit.md',
  '.cache/agentic-works/email/current.email',
]);

// A temp home with the own skill (its ~/.agents copy edited), a company skill, the five copies, two files beside them,
// and the secret check's program and entries.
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
  put(path.join(home, '.jay', 'issues', 'ACME-1.jira'), 'issue\n');
  put(path.join(home, '.chirp', 'chats', 'one.teams'), 'chat\n');
  const { dir, file } = secret.paths({ HOME: home });
  secret.installProgram({ dir, srcDir: path.join(root, 'parts', 'agents', 'src') });
  secret.installEntries({ file, node: process.execPath, dir });
  return { home, dir, file, edited };
}
const run = (home) => spawnSync(process.execPath, [path.join(root, 'src', 'uninstall.js')],
  { env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home }, encoding: 'utf8' });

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
  assert.ok(exists(path.join(s.home, '.jay', 'issues', 'ACME-1.jira')), 'files beside the copies stay');
  assert.ok(exists(path.join(s.home, '.chirp', 'chats', 'one.teams')));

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
  const jira = path.join(s.home, '.jay', 'current.jira');
  fs.rmSync(jira);
  put(path.join(jira, 'inner.txt'), 'not ours\n');
  const logs = [];
  uninstallAll({ home: s.home, env: { HOME: s.home, USERPROFILE: s.home }, log: (l) => logs.push(l) });
  assert.ok(!exists(s.dir), 'the secret check went');
  assert.ok(!fs.readFileSync(s.file, 'utf8').includes('secretHook.js'), 'its entries went');
  assert.ok(!exists(path.join(s.home, '.claude', 'skills', 'agentic-works-items')), 'the own skill went');
  for (const c of COPIES.filter((c) => c !== '.jay/current.jira')) assert.ok(!exists(path.join(s.home, c)), `${c} is gone`);
  assert.ok(exists(path.join(jira, 'inner.txt')), 'the folder is left as it was');
  assert.strictEqual(logs.filter((l) => l.includes('.jay/current.jira')).length, 1, logs.join('\n'));

  const r = run(s.home);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stderr.includes('.jay/current.jira'), 'run as a program, the failed step is logged to stderr');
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

// aw-mcp-filter's entries (note 124) put back as the servers' own in <home>/.claude.json, which Connect your tools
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
