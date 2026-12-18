'use strict';
// The company's own Claude Code hooks (src/companyHooks.js, note 131): the company file's `hooks` list as a Claude tab's
// launch settings, each a command that runs its program with this window's Node, its output going back as it is.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { companyHookSettings } = require('../src/companyHooks');
const { launchSettings } = require('../src/claudeAgent');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-company-hooks-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
const NODE = process.execPath;

// none: no settings at all, so a tab's launch is as it was
assert.strictEqual(companyHookSettings([], NODE), null);
assert.strictEqual(companyHookSettings(undefined, NODE), null);

// each hook its own group under its event, its matcher when it has one, its timeout
const rewrite = path.join(dir, 'reply format.js'), deny = path.join(dir, "it's-a-guard.js"), start = path.join(dir, 'start.js');
const s = companyHookSettings([
  { id: 'reply-format', event: 'PreToolUse', matcher: 'mcp__mail__respond', source: rewrite, timeout: 10 },
  { id: 'guard', event: 'PreToolUse', matcher: 'Bash', source: deny, timeout: 5 },
  { id: 'start-note', event: 'SessionStart', matcher: '', source: start, timeout: 10 }], NODE);
assert.deepStrictEqual(Object.keys(s), ['hooks'], 'hooks only: nothing else of the launch settings is touched');
assert.deepStrictEqual(Object.keys(s.hooks), ['PreToolUse', 'SessionStart']);
assert.deepStrictEqual(s.hooks.PreToolUse.map((g) => [g.matcher, g.hooks.length, g.hooks[0].type, g.hooks[0].timeout]), [['mcp__mail__respond', 1, 'command', 10], ['Bash', 1, 'command', 5]]);
assert.ok(!('matcher' in s.hooks.SessionStart[0]), 'no matcher: every call');

// the command, run as Claude Code runs it (sh -c, the hook's input on stdin): the program's output goes back as it is,
// a rewrite or a deny alike; its exit code too
const run = (cmd, input) => spawnSync('sh', ['-c', cmd], { input: JSON.stringify(input), encoding: 'utf8' });
fs.writeFileSync(rewrite, `let t = ''; process.stdin.on('data', (d) => (t += d)).on('end', () => { const i = JSON.parse(t);
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: { comment: i.tool_input.comment.toUpperCase() } } })); });`);
fs.writeFileSync(deny, `process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'not here' } })); process.exit(0);`);
let r = run(s.hooks.PreToolUse[0].hooks[0].command, { tool_name: 'mcp__mail__respond', tool_input: { comment: 'a b' } });
assert.deepStrictEqual([r.status, JSON.parse(r.stdout)], [0, { hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: { comment: 'A B' } } }], r.stderr);
r = run(s.hooks.PreToolUse[1].hooks[0].command, { tool_name: 'Bash', tool_input: { command: 'ls' } });
assert.strictEqual(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny', r.stderr);
fs.writeFileSync(deny, `process.stderr.write('blocked'); process.exit(2);`);
r = run(s.hooks.PreToolUse[1].hooks[0].command, {});
assert.deepStrictEqual([r.status, r.stderr], [2, 'blocked'], 'an exit 2 and its reason reach Claude Code');

// the program gone (the company's tools removed), or this window's Node: the call goes on, nothing said
r = run(s.hooks.SessionStart[0].hooks[0].command, {});
assert.deepStrictEqual([r.status, r.stdout, r.stderr], [0, '', ''], 'no program: a quiet pass');
r = run(companyHookSettings([{ id: 'a', event: 'PreToolUse', matcher: '', source: rewrite, timeout: 10 }], path.join(dir, 'no-node')).hooks.PreToolUse[0].hooks[0].command, {});
assert.deepStrictEqual([r.status, r.stdout, r.stderr], [0, '', ''], 'no Node: a quiet pass');

// this window's Node is VS Code's own binary, which runs a program as Node only with ELECTRON_RUN_AS_NODE=1, and whose
// path on macOS and Windows has spaces and brackets ("Code Helper (Plugin)"): a stand-in that runs the hook only so
const helper = path.join(dir, 'Code Helper (Plugin).app', 'Code Helper (Plugin)');
fs.mkdirSync(path.dirname(helper));
fs.writeFileSync(helper, `#!/bin/sh\n[ "$ELECTRON_RUN_AS_NODE" = 1 ] || { echo 'started as an app, not as Node' >&2; exit 3; }
exec '${NODE.replace(/'/g, "'\\''")}' "$@"\n`, { mode: 0o755 });
// and without the variable around it (a VS Code terminal, and so this test, may carry it): the command sets it itself
const { ELECTRON_RUN_AS_NODE: _, ...plain } = process.env;
r = spawnSync('sh', ['-c', companyHookSettings([{ id: 'a', event: 'PreToolUse', matcher: '', source: rewrite, timeout: 10 }], helper).hooks.PreToolUse[0].hooks[0].command],
  { input: JSON.stringify({ tool_name: 'mcp__mail__respond', tool_input: { comment: 'a b' } }), encoding: 'utf8', env: plain });
assert.deepStrictEqual([r.status, r.stdout], [0, JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: { comment: 'A B' } } })],
  `VS Code's own binary at its own path, run as Node: ${r.stderr}`);

// a tab's launch settings: beside the backend's and the skill pack's, whose hooks are kept, the company's after them
const pack = { enabledPlugins: { 'p@q': true }, hooks: { PreToolUse: [{ matcher: 'Write', hooks: [{ type: 'command', command: 'true' }] }] } };
const both = launchSettings({ pluginSettings: pack, companySettings: s });
assert.deepStrictEqual(both.enabledPlugins, pack.enabledPlugins);
assert.deepStrictEqual(both.hooks.PreToolUse.map((g) => g.matcher), ['Write', 'mcp__mail__respond', 'Bash']);
assert.deepStrictEqual(both.hooks.SessionStart, s.hooks.SessionStart);
assert.deepStrictEqual(launchSettings({ companySettings: s }), s, 'alone, when nothing else is set');
assert.deepStrictEqual(launchSettings({ pluginSettings: pack }), pack, 'none: as before');

console.log('companyHooks.test.js passed');
