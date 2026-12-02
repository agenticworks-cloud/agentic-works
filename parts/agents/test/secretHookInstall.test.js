'use strict';
// Installing the tool-output secret check's program and its Claude Code entries (note 112). Every path is under a
// fresh temp folder: the real ~/.claude/settings.json and ~/.local/share/perch are never touched.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const child_process = require('child_process');
const { FILES, paths, entryCommand, entries, installProgram, installEntries, uninstall, writeCheck } = require('../src/secretHookInstall');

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
assert.deepStrictEqual(entries('/n1', dir), {
  PreToolUse: [{ matcher: 'Bash|Read|Write|Edit|MultiEdit|NotebookEdit', hooks: [hook('/n1')] }],
  PostToolUse: [{ matcher: '*', hooks: [hook('/n1')] }],
  PostToolUseFailure: [{ matcher: '*', hooks: [hook('/n1')] }],
});

// installEntries: appended after the user's own, once, moved with the node, and never into a file that isn't JSON
fs.writeFileSync(file, JSON.stringify({ model: 'opus', hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'mine.sh' }] }] } }));
assert.deepStrictEqual(installEntries({ file, node: '/n1', dir }), { ok: true, changed: true });
let s = read();
assert.strictEqual(s.model, 'opus'); assert.strictEqual(s.hooks.PreToolUse[0].hooks[0].command, 'mine.sh', 'the user\'s, first and untouched');
assert.deepStrictEqual(s.hooks.PreToolUse[1], { matcher: 'Bash|Read|Write|Edit|MultiEdit|NotebookEdit', hooks: [hook('/n1')] });
assert.deepStrictEqual(s.hooks.PostToolUse, [{ matcher: '*', hooks: [hook('/n1')] }]);
assert.deepStrictEqual(s.hooks.PostToolUseFailure, [{ matcher: '*', hooks: [hook('/n1')] }]);
assert.deepStrictEqual(installEntries({ file, node: '/n1', dir }), { ok: true, changed: false }, 'twice: nothing to do');
installEntries({ file, node: '/n2', dir }); s = read();
assert.strictEqual(s.hooks.PreToolUse.length, 2, 'a moved node: still one set'); assert.deepStrictEqual(s.hooks.PreToolUse[1].hooks, [hook('/n2')]);
fs.writeFileSync(file, '{ // mine\n}'); assert.strictEqual(installEntries({ file, node: '/n1', dir }).ok, false);
assert.strictEqual(fs.readFileSync(file, 'utf8'), '{ // mine\n}', 'not plain JSON: left alone, byte for byte');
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
assert.strictEqual(bad.ok, false); assert.ok(bad.error);
assert.strictEqual(fs.readFileSync(file, 'utf8'), '{ // mine\n}', 'not plain JSON: byte for byte');
assert.ok(!fs.existsSync(dir), 'the folder goes even then');

// writeCheck: two windows keep each other's folders; the file is 0600
const A = { enabled: true, ignore: [], commands: [] }, B = { enabled: false, ignore: ['x'], commands: [] };
writeCheck(dir, { extension: '/e', enabled: true, ignore: [], commands: [], allowed: [], folders: { '/w/a': A } }, ['/w/a']);
writeCheck(dir, { extension: '/e', enabled: true, ignore: [], commands: [], allowed: [], folders: { '/w/b': B } }, ['/w/b']);
const check = JSON.parse(fs.readFileSync(path.join(dir, 'check.json'), 'utf8'));
assert.deepStrictEqual(Object.keys(check.folders).sort(), ['/w/a', '/w/b']);
assert.strictEqual(check.version, 1);
assert.strictEqual(fs.statSync(path.join(dir, 'check.json')).mode & 0o777, 0o600);
fs.writeFileSync(path.join(dir, 'check.json'), 'not json');
writeCheck(dir, { extension: '/e', enabled: true, ignore: [], commands: [], allowed: [], folders: { '/w/c': A } }, ['/w/c']);
assert.deepStrictEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(dir, 'check.json'), 'utf8')).folders), ['/w/c'], 'a broken file counts as no folders');
fs.rmSync(dir, { recursive: true, force: true });

// installProgram: the three files; the copy answers a harmless PreToolUse with nothing and exit 0
installProgram({ dir, srcDir: path.join(__dirname, '..', 'src') });
assert.deepStrictEqual(FILES.filter((f) => fs.existsSync(path.join(dir, f))), FILES);
assert.deepStrictEqual(fs.readdirSync(dir).sort(), [...FILES].sort(), 'no temp files left');
const env = { ...process.env }; delete env.PERCH_SECRET_CHECK_DIR; delete env.PERCH_SECRET_CHECK_HOST;
const input = JSON.stringify({ hook_event_name: 'PreToolUse', session_id: 's', cwd: tmp, tool_name: 'Bash', tool_input: { command: 'ls' }, tool_use_id: 'u' });
const r = child_process.spawnSync(process.execPath, [path.join(dir, 'secretHook.js')], { input, env });
assert.strictEqual(r.status, 0); assert.strictEqual(r.stdout.toString(), '');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('secretHookInstall OK');
