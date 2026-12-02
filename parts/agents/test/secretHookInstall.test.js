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
