'use strict';
// Installing the tool-output secret check's program and its Claude Code entries (note 112). Every path is under a
// fresh temp folder: the real ~/.claude/settings.json and ~/.local/share/perch are never touched.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const child_process = require('child_process');
const crypto = require('crypto');
const { FILES, paths, entryCommand, entries, installProgram, installEntries, uninstall, writeCheck } = require('../src/secretHookInstall');
const { filterEntry } = require('../src/mcpFiltered');
const { shortTmp } = require('./shortTmp');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'secret-install-'));
const file = path.join(tmp, 'claude', 'settings.json');
fs.mkdirSync(path.dirname(file));
const dir = path.join(tmp, 'perch', 'secret-check');   // own hooks are found by /perch/secret-check/secretHook.js
const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));

// paths: where the program and the settings live, from HOME and CLAUDE_CONFIG_DIR
assert.deepStrictEqual(paths({ HOME: '/h' }), { dir: '/h/.local/share/perch/secret-check', file: '/h/.claude/settings.json' });
assert.deepStrictEqual(paths({ HOME: '/h', CLAUDE_CONFIG_DIR: '/c' }), { dir: '/h/.local/share/perch/secret-check', file: '/c/settings.json' });
assert.ok(paths({}).dir.startsWith(os.homedir()), 'home is os.homedir() without HOME');

// the entry command: a missing node or program lets everything through
assert.strictEqual(entryCommand('/opt/vs code/node', '/h/.local/share/perch/secret-check'),
  "[ -x '/opt/vs code/node' ] && [ -f '/h/.local/share/perch/secret-check/secretHook.js' ] || exit 0; exec env ELECTRON_RUN_AS_NODE=1 '/opt/vs code/node' '/h/.local/share/perch/secret-check/secretHook.js'");
const hook = (node) => ({ type: 'command', command: entryCommand(node, dir), timeout: 10 });
const ASKS = '^(?:Bash|Read|Write|Edit|MultiEdit|NotebookEdit|mcp__.*)$';   // the tools that may ask (Sends: the MCP tools too)
assert.deepStrictEqual(entries('/n1', dir), {
  PreToolUse: [{ matcher: ASKS, hooks: [hook('/n1')] }],
  PostToolUse: [{ matcher: '*', hooks: [hook('/n1')] }],
  PostToolUseFailure: [{ matcher: '*', hooks: [hook('/n1')] }],
});

// installEntries: appended after the user's own, once, moved with the node, and never into a file that isn't JSON
fs.writeFileSync(file, JSON.stringify({ model: 'opus', hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'mine.sh' }] }] } }));
assert.deepStrictEqual(installEntries({ file, node: '/n1', dir }), { ok: true, changed: true });
let s = read();
assert.strictEqual(s.model, 'opus'); assert.strictEqual(s.hooks.PreToolUse[0].hooks[0].command, 'mine.sh', 'the user\'s, first and untouched');
assert.deepStrictEqual(s.hooks.PreToolUse[1], { matcher: ASKS, hooks: [hook('/n1')] });
assert.deepStrictEqual(s.hooks.PostToolUse, [{ matcher: '*', hooks: [hook('/n1')] }]);
assert.deepStrictEqual(s.hooks.PostToolUseFailure, [{ matcher: '*', hooks: [hook('/n1')] }]);
assert.deepStrictEqual(installEntries({ file, node: '/n1', dir }), { ok: true, changed: false }, 'twice: nothing to do');
// an entry an earlier build wrote, before the MCP tools asked (Sends): rewritten at the next start, in its place among ours
{
  const before = read(); before.hooks.PreToolUse[1].matcher = 'Bash|Read|Write|Edit|MultiEdit|NotebookEdit'; fs.writeFileSync(file, JSON.stringify(before));
  assert.deepStrictEqual(installEntries({ file, node: '/n1', dir }), { ok: true, changed: true });
  assert.deepStrictEqual(read().hooks.PreToolUse.map((g) => g.matcher), ['Bash', ASKS], 'the user\'s, then ours, once');
}
installEntries({ file, node: '/n2', dir }); s = read();
assert.strictEqual(s.hooks.PreToolUse.length, 2, 'a moved node: still one set'); assert.deepStrictEqual(s.hooks.PreToolUse[1].hooks, [hook('/n2')]);
const refused = (r) => [r.ok, r.reason, typeof r.error];
fs.writeFileSync(file, '{ // mine\n}'); assert.deepStrictEqual(refused(installEntries({ file, node: '/n1', dir })), [false, 'notPlain', 'string']);
assert.strictEqual(fs.readFileSync(file, 'utf8'), '{ // mine\n}', 'not plain JSON: left alone, byte for byte');
fs.writeFileSync(file, '[1]'); assert.deepStrictEqual(refused(installEntries({ file, node: '/n1', dir })), [false, 'notPlain', 'string'], 'not an object');
assert.strictEqual(fs.readFileSync(file, 'utf8'), '[1]');
// a settings file that is a link (a dotfile manager's: a rename over it would cut it) or that the user can't write (their
// no) is left as it is, and says why; a file that can't be read too. One that holds the entries already is fine as it is.
{
  const linked = path.join(tmp, 'linked', 'settings.json'), target = path.join(tmp, 'dotfiles', 'settings.json'), body = JSON.stringify({ model: 'opus' });
  fs.mkdirSync(path.dirname(linked)); fs.mkdirSync(path.dirname(target));
  fs.writeFileSync(target, body); fs.symlinkSync(target, linked);
  assert.deepStrictEqual(refused(installEntries({ file: linked, node: '/n1', dir })), [false, 'link', 'string']);
  assert.ok(fs.lstatSync(linked).isSymbolicLink(), 'still a link'); assert.strictEqual(fs.readFileSync(target, 'utf8'), body, 'its target unchanged');
  installEntries({ file: target, node: '/n1', dir });   // the entries in the target, as the user's dotfiles may hold them
  const withEntries = fs.readFileSync(target, 'utf8');
  assert.deepStrictEqual(installEntries({ file: linked, node: '/n1', dir }), { ok: true, changed: false }, 'a link that holds the entries already: nothing to say');
  assert.deepStrictEqual(refused(installEntries({ file: linked, node: '/n2', dir })), [false, 'link', 'string'], 'a moved node would need a write');
  fs.mkdirSync(dir, { recursive: true });
  assert.deepStrictEqual(refused(uninstall({ file: linked, dir })), [false, 'link', 'string'], 'uninstall leaves the link too');
  assert.ok(fs.lstatSync(linked).isSymbolicLink()); assert.strictEqual(fs.readFileSync(target, 'utf8'), withEntries, 'its target unchanged');
  assert.ok(!fs.existsSync(dir), 'and still removes the program folder');
  const dangling = path.join(tmp, 'dangling', 'settings.json'); fs.mkdirSync(path.dirname(dangling));
  fs.symlinkSync(path.join(tmp, 'nowhere', 'settings.json'), dangling);
  assert.deepStrictEqual(refused(installEntries({ file: dangling, node: '/n1', dir })), [false, 'link', 'string'], 'a link to a file not made yet');
  assert.ok(fs.lstatSync(dangling).isSymbolicLink() && !fs.existsSync(path.join(tmp, 'nowhere')), 'left a link, nothing made');

  const ro = path.join(tmp, 'ro', 'settings.json'); fs.mkdirSync(path.dirname(ro));
  fs.writeFileSync(ro, body); fs.chmodSync(ro, 0o444);
  assert.deepStrictEqual(refused(installEntries({ file: ro, node: '/n1', dir })), [false, 'readOnly', 'string']);
  assert.deepStrictEqual([fs.readFileSync(ro, 'utf8'), fs.statSync(ro).mode & 0o777], [body, 0o444], 'read-only: unchanged in content and mode');
  fs.chmodSync(ro, 0o644); installEntries({ file: ro, node: '/n1', dir }); fs.chmodSync(ro, 0o444);
  const roEntries = fs.readFileSync(ro, 'utf8');
  fs.mkdirSync(dir, { recursive: true });
  assert.deepStrictEqual(refused(uninstall({ file: ro, dir })), [false, 'readOnly', 'string'], 'uninstall leaves it too');
  assert.deepStrictEqual([fs.readFileSync(ro, 'utf8'), fs.statSync(ro).mode & 0o777, fs.existsSync(dir)], [roEntries, 0o444, false]);
  fs.chmodSync(ro, 0o644);

  const folder = path.join(tmp, 'isdir', 'settings.json'); fs.mkdirSync(folder, { recursive: true });
  assert.deepStrictEqual(refused(installEntries({ file: folder, node: '/n1', dir })), [false, 'unreadable', 'string'], 'a folder where the file should be');
}
// a matcher group that holds the user's hook and ours: install and uninstall take ours out of it and keep the user's in it
{
  const mixed = path.join(tmp, 'mixed', 'settings.json'), audit = { type: 'command', command: 'audit.sh' };
  fs.mkdirSync(path.dirname(mixed));
  fs.writeFileSync(mixed, JSON.stringify({ hooks: { PostToolUse: [{ matcher: '*', hooks: [audit, hook('/old')] }] } }));
  installEntries({ file: mixed, node: '/n1', dir });
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(mixed, 'utf8')).hooks.PostToolUse, [{ matcher: '*', hooks: [audit] }, { matcher: '*', hooks: [hook('/n1')] }], 'install: the user\'s hook stays in its group');
  fs.writeFileSync(mixed, JSON.stringify({ hooks: { PostToolUse: [{ matcher: '*', hooks: [hook('/n1'), audit] }] } }));
  fs.mkdirSync(dir, { recursive: true });
  uninstall({ file: mixed, dir });
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(mixed, 'utf8')), { hooks: { PostToolUse: [{ matcher: '*', hooks: [audit] }] } }, 'uninstall: the user\'s hook stays in its group');
}
const none = path.join(tmp, 'no-claude', 'settings.json');
assert.deepStrictEqual(installEntries({ file: none, node: '/n1', dir }), { ok: true, changed: false }); assert.ok(!fs.existsSync(path.dirname(none)), 'no Claude Code folder: nothing made');
const fresh = path.join(tmp, 'fresh'); fs.mkdirSync(fresh);
assert.deepStrictEqual(installEntries({ file: path.join(fresh, 'settings.json'), node: '/n1', dir }), { ok: true, changed: true });
assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(fresh, 'settings.json'), 'utf8')), { hooks: entries('/n1', dir) }, 'no file yet: just the entries');

// uninstall: ours gone, the user's stay, an event left empty loses its key, the folder is removed
fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'check.json'), '{}');
const mine = { matcher: 'Bash', hooks: [{ type: 'command', command: 'mine.sh' }] };
fs.writeFileSync(file, JSON.stringify({ model: 'opus', hooks: { PreToolUse: [mine] } }));
installEntries({ file, node: '/n1', dir });
assert.deepStrictEqual(uninstall({ file, dir }), { ok: true });
assert.deepStrictEqual(read(), { model: 'opus', hooks: { PreToolUse: [mine] } }, 'the user\'s group stays as it was, our events lose their keys');
assert.ok(!fs.existsSync(dir), 'the program folder is removed');
fs.writeFileSync(file, JSON.stringify({ model: 'opus' }));
installEntries({ file, node: '/n1', dir }); fs.mkdirSync(dir);
assert.deepStrictEqual(uninstall({ file, dir }), { ok: true });
assert.deepStrictEqual(read(), { model: 'opus' }, 'no hooks before: no hooks key after');
fs.mkdirSync(dir); fs.writeFileSync(file, '{ // mine\n}');
const bad = uninstall({ file, dir });
assert.deepStrictEqual(refused(bad), [false, 'notPlain', 'string']);
assert.strictEqual(fs.readFileSync(file, 'utf8'), '{ // mine\n}', 'not plain JSON: byte for byte');
assert.ok(!fs.existsSync(dir), 'the folder goes even then');

// writeCheck: check.json holds the user's level and the hashes, the same from every window, and no folders; each folder a
// window has open gets a file of its own, folders/<SHA-256 of its path>.json, with only the keys the folder or its
// workspace sets. No window reads or merges another's, so two windows never lose each other's folders. Files are 0600.
{
  const folderFile = (p) => path.join(dir, 'folders', crypto.createHash('sha256').update(p).digest('hex') + '.json');
  const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const top = { extension: '/e', enabled: true, ignore: ['i0'], commands: ['c0'], allowed: ['h'] };
  const A = { path: '/w/a', enabled: false }, B = { path: '/w/b', ignore: ['x'] };
  writeCheck(dir, top, [A]); writeCheck(dir, top, [B]);
  assert.deepStrictEqual(readJson(path.join(dir, 'check.json')), { version: 1, ...top }, 'the user\'s level and the hashes, no folders');
  assert.deepStrictEqual([readJson(folderFile('/w/a')), readJson(folderFile('/w/b'))], [A, B], 'each folder\'s own, only the keys it sets');
  for (const f of [path.join(dir, 'check.json'), folderFile('/w/a'), folderFile('/w/b')]) assert.strictEqual(fs.statSync(f).mode & 0o777, 0o600, f);
  fs.rmSync(dir, { recursive: true, force: true });
  writeCheck(dir, top, [B]); writeCheck(dir, top, [A]);
  assert.deepStrictEqual([readJson(folderFile('/w/a')), readJson(folderFile('/w/b'))], [A, B], 'the other order');
  const A2 = { path: '/w/a', commands: ['c2'] }, B2 = { path: '/w/b' };
  writeCheck(dir, top, [A]); writeCheck(dir, top, [B]); writeCheck(dir, top, [A2]); writeCheck(dir, top, [B2]);
  assert.deepStrictEqual([readJson(folderFile('/w/a')), readJson(folderFile('/w/b'))], [A2, B2], 'interleaved: each folder\'s last, a key no longer set gone');
  assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'folders')).length, 2, 'no temp files left');
  writeCheck(dir, { ...top, folders: { '/w/z': {} } }, []);
  assert.ok(!('folders' in readJson(path.join(dir, 'check.json'))), 'never a folders key');
  // two windows at once, each writing its own folder many times while the other writes its own: both are there, whole
  fs.rmSync(dir, { recursive: true, force: true });
  const writer = (p) => {
    const f = path.join(tmp, `writer-${p.replace(/\W/g, '')}.js`);
    fs.writeFileSync(f, `const { writeCheck } = require(${JSON.stringify(path.join(__dirname, '..', 'src', 'secretHookInstall.js'))});
      for (let i = 0; i < 300; i++) writeCheck(${JSON.stringify(dir)}, ${JSON.stringify(top)}, [{ path: ${JSON.stringify(p)}, enabled: i % 2 === 1 }]);`);
    return f;
  };
  const run = child_process.spawnSync('sh', ['-c', '"$0" "$1" & a=$!; "$0" "$2" & b=$!; wait $a && wait $b', process.execPath, writer('/w/one'), writer('/w/two')], { encoding: 'utf8' });
  assert.deepStrictEqual([run.status, run.stderr], [0, ''], 'both writers ran');
  assert.deepStrictEqual([readJson(folderFile('/w/one')), readJson(folderFile('/w/two'))], [{ path: '/w/one', enabled: true }, { path: '/w/two', enabled: true }], 'both windows\' folders');
  assert.deepStrictEqual(readJson(path.join(dir, 'check.json')), { version: 1, ...top });
  fs.rmSync(dir, { recursive: true, force: true });
}

// installProgram: the five files, the program last, so a copy cut short never has a new program without the files it
// needs; a file that is the same already is not written again. The copy answers a harmless PreToolUse with nothing.
const srcDir = path.join(__dirname, '..', 'src');
const renamed = [], rename0 = fs.renameSync;
const install = () => { renamed.length = 0; fs.renameSync = (from, to) => { renamed.push(path.basename(to)); return rename0(from, to); }; try { installProgram({ dir, srcDir }); } finally { fs.renameSync = rename0; } };
install();
assert.deepStrictEqual(renamed, ['secretCheck.js', 'toolSecrets.js', 'secretWindows.js', 'mcpFiltered.js', 'secretHook.js'], 'the program last');
assert.ok(FILES.includes('secretWindows.js') && fs.existsSync(path.join(dir, 'secretWindows.js')), 'secretWindows.js beside secretHook.js');
assert.ok(FILES.includes('mcpFiltered.js') && fs.existsSync(path.join(dir, 'mcpFiltered.js')), 'mcpFiltered.js beside secretHook.js');
assert.deepStrictEqual(FILES.filter((f) => fs.existsSync(path.join(dir, f))), FILES);
assert.deepStrictEqual(fs.readdirSync(dir).sort(), [...FILES].sort(), 'no temp files left');
install();
assert.deepStrictEqual(renamed, [], 'the same files: nothing written');
fs.appendFileSync(path.join(dir, 'toolSecrets.js'), '\n// an older build\n');
install();
assert.deepStrictEqual(renamed, ['toolSecrets.js'], 'only the file that differs');
assert.ok(fs.readFileSync(path.join(dir, 'toolSecrets.js')).equals(fs.readFileSync(path.join(srcDir, 'toolSecrets.js'))));
const env = { ...process.env }; delete env.PERCH_SECRET_CHECK_DIR; delete env.PERCH_SECRET_CHECK_HOST;
const runCopy = (input) => child_process.spawnSync(process.execPath, [path.join(dir, 'secretHook.js')], { input, env, encoding: 'utf8' });
const hookInput = (ev) => JSON.stringify({ hook_event_name: ev, session_id: 's', cwd: tmp, tool_name: 'Bash', tool_input: { command: 'ls' }, tool_use_id: 'u', tool_response: { stdout: 'x', stderr: '' }, error: 'x' });
const r = runCopy(hookInput('PreToolUse'));
assert.deepStrictEqual([r.status, r.stdout, r.stderr], [0, '', '']);
// the copy leaves a filtered server's answers to aw-mcp-filter (note 124) when Claude Code's config in its home allows
// it and a window holds a live filter of the session: here a stand-in window, in a process of its own, that holds one
// in front of ms365 for the session s alone. Another session, no window, or a copy without mcpFiltered.js (one cut
// short): checked, as before. A home and a managed settings folder of its own
{
  const fhome = shortTmp('hookinstall-home-'), socks = path.join(fhome, 'w'), sock = path.join(socks, 'window-1.sock');
  fs.mkdirSync(socks, { mode: 0o700 });
  fs.writeFileSync(path.join(fhome, '.claude.json'), JSON.stringify({ mcpServers: { ms365: filterEntry({ command: 'node', args: ['/s.js'] }, { name: 'ms365', shim: '/gs/aw-mcp-filter' }) } }));
  const fenv = { ...env, HOME: fhome, AW_SECRET_SOCKET_DIR: socks, PERCH_CLAUDE_MANAGED_DIR: path.join(fhome, 'managed') };
  delete fenv.CLAUDE_CONFIG_DIR; delete fenv.CLAUDE_PROJECT_DIR;
  const stand = `const net = require('net'); net.createServer((c) => { let b = ''; c.on('error', () => {}); c.on('data', (d) => {
    b += d; const nl = b.indexOf('\\n'); if (nl < 0) return; const m = JSON.parse(b.slice(0, nl));
    c.end(JSON.stringify(m.op === 'filteredFor' ? { filtered: m.name === 'ms365' && m.session === 's' } : m.op === 'any' ? { any: false } : {}) + '\\n');
  }); }).listen(process.argv[1]);`;
  const win = child_process.spawn(process.execPath, ['-e', stand, sock], { stdio: 'ignore' });
  try {
    for (const end = Date.now() + 10000; !fs.existsSync(sock) && Date.now() < end;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    const key = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');   // AWS's published example key, joined at run time
    const answer = (session) => JSON.stringify({ hook_event_name: 'PostToolUse', session_id: session, cwd: fhome, tool_name: 'mcp__ms365__list-chat-messages',
      tool_input: { chatId: 'c' }, tool_use_id: 'u', tool_response: [{ type: 'text', text: 'x ' + key }] });
    const runIn = (session = 's', more = {}) => child_process.spawnSync(process.execPath, [path.join(dir, 'secretHook.js')], { input: answer(session), env: { ...fenv, ...more }, encoding: 'utf8' });
    const checked = (p) => [p.status, p.stderr, /AWS access key/.test(JSON.parse(p.stdout).systemMessage)];
    let p = runIn();
    assert.deepStrictEqual([p.status, p.stdout, p.stderr], [0, '', ''], 'left to the filter');
    assert.deepStrictEqual(checked(runIn('t')), [0, '', true], 'another session: checked');
    assert.deepStrictEqual(checked(runIn('s', { AW_SECRET_SOCKET_DIR: path.join(fhome, 'no-windows') })), [0, '', true], 'no window: checked');
    fs.renameSync(path.join(dir, 'mcpFiltered.js'), path.join(tmp, 'mcpFiltered.js.away'));
    p = runIn();
    assert.deepStrictEqual(checked(p), [0, '', true], 'no mcpFiltered.js: checked');
    fs.renameSync(path.join(tmp, 'mcpFiltered.js.away'), path.join(dir, 'mcpFiltered.js'));
  } finally {
    win.kill();
    fs.rmSync(fhome, { recursive: true, force: true });
  }
}
// a copy that can't load (toolSecrets.js missing, or one from another build without what the program needs): everything
// passes, exit 0, nothing on stderr, and an output is said not checked
const couldNot = { systemMessage: "Agentic Works' secret check could not run, so this output was not checked." };
fs.renameSync(path.join(dir, 'toolSecrets.js'), path.join(tmp, 'toolSecrets.js.away'));
for (const broken of ['missing', 'from another build']) {
  if (broken !== 'missing') fs.writeFileSync(path.join(dir, 'toolSecrets.js'), 'module.exports = {};\n');
  for (const ev of ['PostToolUse', 'PostToolUseFailure']) {
    const p = runCopy(hookInput(ev));
    assert.deepStrictEqual([p.status, p.stderr, p.stdout && JSON.parse(p.stdout)], [0, '', couldNot], `${broken}: ${ev}`);
  }
  for (const input of [hookInput('PreToolUse'), 'not json {', '']) {
    const p = runCopy(input);
    assert.deepStrictEqual([p.status, p.stdout, p.stderr], [0, '', ''], `${broken}: nothing to say for ${JSON.stringify(input.slice(0, 30))}`);
  }
}
// the standalone Perch package removes the entries and the folder when it is uninstalled, as Agentic Works does: the
// script it names runs uninstall() for the HOME it is given
assert.strictEqual(require('../package.json').scripts['vscode:uninstall'], 'node ./src/secretHookInstall.js --uninstall');
{
  const home = path.join(tmp, 'home'), settingsFile = path.join(home, '.claude', 'settings.json'), progDir = path.join(home, '.local', 'share', 'perch', 'secret-check');
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true }); fs.mkdirSync(progDir, { recursive: true });
  fs.writeFileSync(settingsFile, JSON.stringify({ model: 'opus' })); installEntries({ file: settingsFile, node: '/n1', dir: progDir });
  const uenv = { ...env, HOME: home }; delete uenv.CLAUDE_CONFIG_DIR;
  const u = child_process.spawnSync(process.execPath, [path.join(srcDir, 'secretHookInstall.js'), '--uninstall'], { env: uenv, cwd: path.join(__dirname, '..'), encoding: 'utf8' });
  assert.deepStrictEqual([u.status, JSON.parse(fs.readFileSync(settingsFile, 'utf8')), fs.existsSync(progDir)], [0, { model: 'opus' }, false], 'uninstalled');
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('secretHookInstall OK');
