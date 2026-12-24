'use strict';
// Installing the tool-output secret check's program and its Claude Code entries (note 720). Every path is under a
// fresh temp folder: the real ~/.claude/settings.json and ~/.local/share/agentic-works are never touched.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const child_process = require('child_process');
const crypto = require('crypto');
const { FILES, paths, entryCommand, entries, installProgram, installEntries, removeEntries, onSomewhere, uninstall, writeCheck } = require('../src/secretHookInstall');
const { configFor } = require('../src/secretHook');
const { answerNotice } = require('../src/mcpAnswers');
const { shortTmp } = require('./shortTmp');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'secret-install-'));
const file = path.join(tmp, 'claude', 'settings.json');
fs.mkdirSync(path.dirname(file));
const dir = path.join(tmp, 'agentic-works', 'secret-check');   // own hooks are found by /agentic-works/secret-check/secretHook.js
const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));

// paths: where the program and the settings live, from HOME and CLAUDE_CONFIG_DIR
assert.deepStrictEqual(paths({ HOME: '/h' }), { dir: '/h/.local/share/agentic-works/secret-check', file: '/h/.claude/settings.json' });
assert.deepStrictEqual(paths({ HOME: '/h', CLAUDE_CONFIG_DIR: '/c' }), { dir: '/h/.local/share/agentic-works/secret-check', file: '/c/settings.json' });
assert.ok(paths({}).dir.startsWith(os.homedir()), 'home is os.homedir() without HOME');

// the entry command: a missing node or program lets everything through
assert.strictEqual(entryCommand('/opt/vs code/node', '/h/.local/share/agentic-works/secret-check'),
  "[ -x '/opt/vs code/node' ] && [ -f '/h/.local/share/agentic-works/secret-check/secretHook.js' ] || exit 0; exec env ELECTRON_RUN_AS_NODE=1 '/opt/vs code/node' '/h/.local/share/agentic-works/secret-check/secretHook.js'");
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
{
  // a write that fails (a full disk): said, never thrown, as VS Code runs this with nobody to catch it
  fs.writeFileSync(file, '{}'); installEntries({ file, node: '/n1', dir }); fs.mkdirSync(dir);
  const rename0 = fs.renameSync; fs.renameSync = () => { throw new Error('no space left'); };
  try { assert.deepStrictEqual(uninstall({ file, dir }), { ok: false, reason: 'error', error: 'no space left' }); } finally { fs.renameSync = rename0; }
  assert.ok(!fs.existsSync(dir), 'nor does the folder stay');
}

// removeEntries: ours out, an older version's too, and the user's kept; a file with none of ours is not written, and one
// that can't safely be changed is left, with installEntries' reasons
{
  const f = path.join(tmp, 'remove', 'settings.json'), text = () => fs.readFileSync(f, 'utf8'); fs.mkdirSync(path.dirname(f));
  assert.deepStrictEqual(removeEntries(f), { ok: true, changed: false }, 'no file'); assert.ok(!fs.existsSync(f), 'none made');
  const theirs = '{"model":"opus",\n "hooks":{"PreToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":"mine.sh"}]}]}}';
  fs.writeFileSync(f, theirs);
  assert.deepStrictEqual(removeEntries(f), { ok: true, changed: false }); assert.strictEqual(text(), theirs, 'none of ours: byte for byte');
  installEntries({ file: f, node: '/n1', dir });
  const old = JSON.parse(text()), older = { type: 'command', command: entryCommand('/n0', '/h/.local/share/perch/secret-check'), timeout: 10 };
  old.hooks.PostToolUse.push({ matcher: '*', hooks: [older] }); fs.writeFileSync(f, JSON.stringify(old));
  assert.deepStrictEqual(removeEntries(f), { ok: true, changed: true });
  assert.deepStrictEqual(JSON.parse(text()), JSON.parse(theirs), 'ours and the older version\'s out, the user\'s as they were');
  installEntries({ file: f, node: '/n1', dir }); const withOurs = text();
  const link = path.join(tmp, 'remove', 'link.json'); fs.symlinkSync(f, link);
  assert.deepStrictEqual(refused(removeEntries(link)), [false, 'link', 'string']);
  assert.ok(fs.lstatSync(link).isSymbolicLink()); assert.strictEqual(text(), withOurs, 'a link: left, and its target');
  fs.chmodSync(f, 0o444);
  assert.deepStrictEqual(refused(removeEntries(f)), [false, 'readOnly', 'string']); assert.strictEqual(text(), withOurs, 'read-only: left');
  fs.chmodSync(f, 0o644); fs.writeFileSync(f, '{ // mine\n}');
  assert.deepStrictEqual(refused(removeEntries(f)), [false, 'notPlain', 'string']); assert.strictEqual(text(), '{ // mine\n}', 'not plain JSON: left');
}

// onSomewhere: whether the check is on for any call outside the tabs, as the program itself would find it: at the user's
// level, or in a folder's own file, a window open on it or not
{
  const d = path.join(tmp, 'somewhere', 'secret-check'), readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const said = (enabled, ...folders) => {
    fs.rmSync(d, { recursive: true, force: true });
    writeCheck(d, { extension: '/e', enabled, ignore: [], commands: [], allowed: [] }, folders);
    const program = ['/elsewhere', ...folders.map((x) => x.path + '/deep')].some((cwd) => configFor(readJson(path.join(d, 'check.json')), cwd, d).enabled);
    assert.strictEqual(onSomewhere(d), program, 'the program says so too');
    return program;
  };
  assert.strictEqual(onSomewhere(d), false, 'nothing written yet: off, the default');
  assert.strictEqual(said(false), false);
  assert.strictEqual(said(undefined), false, 'not said');
  assert.strictEqual(said('yes'), false, 'only true is on');
  assert.strictEqual(said(true), true);
  assert.strictEqual(said(true, { path: '/w/a', enabled: false }), true, 'off for one folder alone');
  assert.strictEqual(said(false, { path: '/w/a' }, { path: '/w/b', enabled: false }), false);
  assert.strictEqual(said(false, { path: '/w/a' }, { path: '/w/b', enabled: true }, { path: '/w/c' }), true, 'on for one folder alone');
  // files cut short or not ours say nothing, and hide nothing
  fs.writeFileSync(path.join(d, 'check.json'), '{"enabled": tr'); assert.strictEqual(onSomewhere(d), true, 'the folder still does');
  for (const f of fs.readdirSync(path.join(d, 'folders'))) fs.writeFileSync(path.join(d, 'folders', f), 'null');
  fs.writeFileSync(path.join(d, 'folders', 'x.json.12.tmp'), '{"path":"/w/x","enabled":true}');   // writeBeside's, of a write cut off
  assert.strictEqual(onSomewhere(d), false);
}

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

// installProgram: the files of FILES in its order, each after what it needs, the program last, so a copy cut short never
// has a new program without the files it needs; a file that is the same already is not written again. Each needs only
// Node's own modules and the files before it. The copy answers a harmless PreToolUse with nothing.
const srcDir = path.join(__dirname, '..', 'src');
const builtin = new Set(require('module').builtinModules);
FILES.forEach((f, i) => {
  for (const [, m] of fs.readFileSync(path.join(srcDir, f), 'utf8').matchAll(/require\('([^']+)'\)/g)) {
    assert.ok(builtin.has(m.replace(/^node:/, '')) || FILES.slice(0, i).includes(m.replace(/^\.\//, '') + '.js'), `${f} needs ${m}`);
  }
});
const renamed = [], rename0 = fs.renameSync;
const install = () => { renamed.length = 0; fs.renameSync = (from, to) => { renamed.push(path.basename(to)); return rename0(from, to); }; try { installProgram({ dir, srcDir }); } finally { fs.renameSync = rename0; } };
install();
assert.deepStrictEqual([renamed, FILES[FILES.length - 1]], [FILES, 'secretHook.js'], 'in the order of FILES, the program last');
for (const f of ['secretWindows.js', 'mcpOutput.js', 'agentCommand.js']) assert.ok(FILES.includes(f) && fs.existsSync(path.join(dir, f)), `${f} beside secretHook.js`);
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
// the copy, run as this test's child, so its parent is no Claude Code that could hold the values, given an MCP answer
// holding a key (note 723): it hides the answer itself, without handles, the turn going on, and asks no window: here a
// stand-in, in a process of its own, that writes down each request it gets and answers {}. A copy without mcpOutput.js
// (one cut short) says an MCP answer wasn't checked, and still withholds a command's output holding a key, its look at
// the windows asked. A home of its own
{
  const fhome = shortTmp('hookinstall-home-'), socks = path.join(fhome, 'w'), sock = path.join(socks, 'window-1.sock'), got = path.join(fhome, 'got');
  fs.mkdirSync(socks, { mode: 0o700 });
  const transcript = path.join(fhome, 'session.jsonl');   // a Claude Code that takes a replacement
  fs.writeFileSync(transcript, '{"type":"assistant","version":"2.1.333"}\n');
  const fenv = { ...env, HOME: fhome, AW_SECRET_SOCKET_DIR: socks, AW_SECRET_WINDOW: '1' };
  fs.writeFileSync(path.join(dir, 'check.json'), JSON.stringify({ enabled: true }));   // on: the check is off unless turned on
  const stand = `const fs = require('fs'); require('net').createServer((c) => { let b = ''; c.on('error', () => {}); c.on('data', (d) => {
    b += d; const nl = b.indexOf('\\n'); if (nl < 0) return; fs.appendFileSync(process.argv[2], b.slice(0, nl) + '\\n'); c.end('{}\\n');
  }); }).listen(process.argv[1]);`;
  const win = child_process.spawn(process.execPath, ['-e', stand, sock, got], { stdio: 'ignore' });
  try {
    for (const end = Date.now() + 10000; !fs.existsSync(sock) && Date.now() < end;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    const key = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');   // AWS's published example key, joined at run time
    const LIST = 'mcp__ms365__list-chat-messages';
    const call = (tool, input, response) => JSON.stringify({ hook_event_name: 'PostToolUse', session_id: 's', cwd: fhome, transcript_path: transcript,
      tool_name: tool, tool_input: input, tool_use_id: 'u', tool_response: response });
    const answer = call(LIST, { chatId: 'c' }, [{ type: 'text', text: 'x ' + key }]);
    const runIn = (input) => child_process.spawnSync(process.execPath, [path.join(dir, 'secretHook.js')], { input, env: fenv, encoding: 'utf8' });
    let p = runIn(answer);
    assert.deepStrictEqual([p.status, p.stderr], [0, '']);
    const r = JSON.parse(p.stdout), given = r.hookSpecificOutput.updatedToolOutput[0].text;
    assert.ok(given.startsWith(answerNotice({ shim: null })) && given.includes('[secret ' + 'hidden: AWS access key]') && !given.includes(key), given);
    assert.deepStrictEqual([r.continue, r.systemMessage], [undefined, 'Hidden from the agent: an AWS access key, in the output of mcp__ms365__list-chat-messages.']);
    fs.renameSync(path.join(dir, 'mcpOutput.js'), path.join(tmp, 'mcpOutput.js.away'));
    p = runIn(answer);
    assert.deepStrictEqual([p.status, p.stderr, JSON.parse(p.stdout)], [0, '', { systemMessage: 'The secret check could not check the output of mcp__ms365__list-chat-messages: the check failed.' }],
      'no mcpOutput.js: not checked');
    assert.ok(!fs.existsSync(got), 'no window asked for an MCP answer');
    p = runIn(call('Bash', { command: 'cat x' }, { stdout: 'x ' + key, stderr: '' }));
    assert.deepStrictEqual([p.status, p.stderr, JSON.parse(p.stdout).continue], [0, '', false], 'a command\'s output: withheld all the same');
    assert.deepStrictEqual(fs.readFileSync(got, 'utf8').trim().split('\n').map((l) => JSON.parse(l).op), ['any'], 'the stand-in heard the look');
    fs.renameSync(path.join(tmp, 'mcpOutput.js.away'), path.join(dir, 'mcpOutput.js'));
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
  const home = path.join(tmp, 'home'), settingsFile = path.join(home, '.claude', 'settings.json'), progDir = path.join(home, '.local', 'share', 'agentic-works', 'secret-check');
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true }); fs.mkdirSync(progDir, { recursive: true });
  fs.writeFileSync(settingsFile, JSON.stringify({ model: 'opus' })); installEntries({ file: settingsFile, node: '/n1', dir: progDir });
  const uenv = { ...env, HOME: home }; delete uenv.CLAUDE_CONFIG_DIR;
  const u = child_process.spawnSync(process.execPath, [path.join(srcDir, 'secretHookInstall.js'), '--uninstall'], { env: uenv, cwd: path.join(__dirname, '..'), encoding: 'utf8' });
  assert.deepStrictEqual([u.status, JSON.parse(fs.readFileSync(settingsFile, 'utf8')), fs.existsSync(progDir)], [0, { model: 'opus' }, false], 'uninstalled');
}

// an older version's entries (its program in .../perch/secret-check/) are taken out by the install, with the user's own kept
{
  const { entriesIn, removeOldEntries } = require('../src/secretHookInstall');
  const oldDir = path.join(tmp, 'home-old', '.local', 'share', 'perch', 'secret-check');
  const oldHook = () => ({ type: 'command', command: entryCommand('/n0', oldDir), timeout: 10 });
  const mine = { matcher: 'Bash', hooks: [{ type: 'command', command: 'echo mine' }] };
  const oldSettings = () => ({ model: 'opus', hooks: { PreToolUse: [mine, { matcher: '*', hooks: [oldHook()] }], PostToolUse: [{ matcher: '*', hooks: [oldHook()] }] } });
  const names = (j) => Object.values(j.hooks).flat().flatMap((g) => g.hooks).map((h) => h.command);
  const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const settings = path.join(tmp, 'older', 'settings.json');
  fs.mkdirSync(path.dirname(settings));
  fs.writeFileSync(settings, JSON.stringify(oldSettings()));
  assert.deepStrictEqual(entriesIn(settings), { old: true, current: false });
  assert.deepStrictEqual(installEntries({ file: settings, node: '/n1', dir }), { ok: true, changed: true });
  const after = readJson(settings);
  assert.strictEqual(names(after).filter((c) => c.includes('/agentic-works/secret-check/secretHook.js')).length, 3, 'one set of entries runs the new program');
  assert.ok(names(after).includes('echo mine'), "the user's hook stays");
  assert.ok(!names(after).some((c) => c.includes('/perch/')), 'no entry names /perch/');
  assert.deepStrictEqual(entriesIn(settings), { old: false, current: true });
  assert.deepStrictEqual(entriesIn(path.join(tmp, 'older', 'nothing.json')), { old: false, current: false }, 'a file that is not there');

  // entriesIn reads a link's target
  const target = path.join(tmp, 'older', 'target.json'), linked = path.join(tmp, 'older', 'linked.json');
  fs.writeFileSync(target, JSON.stringify(oldSettings())); fs.symlinkSync(target, linked);
  assert.deepStrictEqual(entriesIn(linked), { old: true, current: false }, "entriesIn reads a link's target");

  // removeOldEntries writes a link's target and keeps the link
  assert.deepStrictEqual(removeOldEntries(linked), { ok: true, changed: true });
  assert.ok(fs.lstatSync(linked).isSymbolicLink(), 'still a link');
  const t = readJson(target);
  assert.deepStrictEqual([t.model, names(t)], ['opus', ['echo mine']], "the target lost the older entries and kept the user's; emptied groups are gone");
  assert.deepStrictEqual(removeOldEntries(linked), { ok: true, changed: false }, 'nothing left to take out');
  assert.deepStrictEqual(removeOldEntries(path.join(tmp, 'older', 'nothing.json')), { ok: true, changed: false }, 'a file that is not there');

  // a read-only file is left, and so is a link to one; so are a file that isn't plain JSON and one that can't be read
  const ro = path.join(tmp, 'older', 'ro.json'), body = JSON.stringify(oldSettings());
  fs.writeFileSync(ro, body); fs.chmodSync(ro, 0o444);
  assert.deepStrictEqual(removeOldEntries(ro), { ok: false, reason: 'readOnly' });
  assert.strictEqual(fs.readFileSync(ro, 'utf8'), body, 'a read-only file is left: the bytes are as they were');
  const roLink = path.join(tmp, 'older', 'ro-link.json'); fs.symlinkSync(ro, roLink);
  assert.deepStrictEqual(removeOldEntries(roLink), { ok: false, reason: 'readOnly' }, "the check is made on a link's target");
  fs.chmodSync(ro, 0o644);
  const bad = path.join(tmp, 'older', 'bad.json'); fs.writeFileSync(bad, '{ // mine\n}');
  assert.deepStrictEqual(removeOldEntries(bad), { ok: false, reason: 'notPlain' });
  assert.strictEqual(fs.readFileSync(bad, 'utf8'), '{ // mine\n}');
  const unreadable = path.join(tmp, 'older', 'dir.json'); fs.mkdirSync(unreadable);
  assert.deepStrictEqual(removeOldEntries(unreadable), { ok: false, reason: 'unreadable' });

  // a file with no older entries is not changed, empty containers of the user's included; a read-only one is fine as it is
  for (const text of ['{"model":"opus","hooks":{}}', '{"model":"opus","hooks":{"PreToolUse":[]}}', '{"hooks":{"PostToolUseFailure":[],"Stop":[{"matcher":"*","hooks":[{"type":"command","command":"echo mine"}]}]}}']) {
    const f = path.join(tmp, 'older', 'empty.json');
    fs.writeFileSync(f, text); fs.chmodSync(f, 0o644);
    assert.deepStrictEqual(removeOldEntries(f), { ok: true, changed: false }, text);
    assert.strictEqual(fs.readFileSync(f, 'utf8'), text, 'the bytes are as they were');
    fs.chmodSync(f, 0o444);
    assert.deepStrictEqual(removeOldEntries(f), { ok: true, changed: false }, 'read-only, nothing to take out: nothing to refuse');
    fs.chmodSync(f, 0o644);
  }

  // it leaves the new entries and the user's
  const both = path.join(tmp, 'older', 'both.json');
  fs.writeFileSync(both, JSON.stringify({ hooks: { Stop: [mine], PreToolUse: [mine] } }));
  installEntries({ file: both, node: '/n1', dir });
  const mixed = readJson(both);
  mixed.hooks.PostToolUse.unshift({ matcher: '*', hooks: [oldHook()] });
  mixed.hooks.PreToolUse.push({ matcher: 'Bash', hooks: [{ ...oldHook(), timeout: 5 }, { type: 'command', command: 'echo also mine' }] });
  fs.writeFileSync(both, JSON.stringify(mixed));
  assert.deepStrictEqual(removeOldEntries(both), { ok: true, changed: true });
  const left = readJson(both);
  assert.ok(!names(left).some((c) => c.includes('/perch/')), 'the older ones are out');
  assert.deepStrictEqual(left.hooks.PostToolUse, entries('/n1', dir).PostToolUse, 'the new ones stay');
  assert.deepStrictEqual(left.hooks.Stop, [mine], "the user's stay");
  assert.deepStrictEqual(left.hooks.PreToolUse, [mine, ...entries('/n1', dir).PreToolUse.slice(0, 1), { matcher: 'Bash', hooks: [{ type: 'command', command: 'echo also mine' }] }], "a group keeps the user's hook, the new group stays");
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('secretHookInstall OK');
