#!/usr/bin/env node
'use strict';
// aw-secret <handle> (note 721): prints a value a copy hid, after the window it belongs to has asked the user. It runs
// under VS Code's Electron as plain Node, so it uses only Node built-ins and this part's own modules. Whatever ends
// without a value says why on stderr and stops the agent's command (its shell, or the shell's process group), so the
// command never goes on with an empty value.
const { findAgentCommand, namesHandle, MAX_COMMAND, readProc: procOf } = require('../src/agentCommand');
const { socketDirs, listSockets, request } = require('../src/secretWindows');

const WAIT_MS = 90000;
const GRACE_MS = 5000;   // the window's own time is waitMs; this is what it has beyond it to answer

const LINES = {
  usage: 'aw-secret: usage: aw-secret <handle>',
  notAgent: "aw-secret: not run by an agent's command",
  tooLong: "aw-secret: the agent's command is too long to show (over 2,000 characters); use the value in a shorter command",
  notNamed: (h) => `aw-secret: the agent's command does not name ${h}; fetch it in the command itself`,
  noWindow: 'aw-secret: no VS Code window is running',
  noTab: (h) => `aw-secret: no window holds ${h}; open the chat (or email, ticket, page, PR) in VS Code, or read it again through the tool that showed it`,
  no: 'aw-secret: the user said no',
  time: 'aw-secret: no answer within 90 s',
};

const write = (stream, text) => new Promise((resolve) => {
  try { if (stream.write(text, () => resolve())) return; } catch { /* nothing to write to */ }
  resolve();
});

async function main({ argv = [], env = process.env, pid = process.pid, readProc = procOf, kill = process.kill, dirs = socketDirs({ env }), out = process.stdout, err = process.stderr, waitMs = WAIT_MS } = {}) {
  let shell = null;
  /**
   * Ends without a value: the line, written first, then the agent's command is stopped. The shell is read again, and
   * signalled only when it is the one found (the same start), not a process that has taken its pid since. One that
   * leads its own process group, as Claude Code starts each command's shell, is signalled as the group, so the rest
   * of a pipeline stops too; that group is never Claude Code's own. Else the shell alone.
   */
  const stop = async (line) => {
    await write(err, line + '\n');
    const now = shell && readProc(shell.pid);
    if (now && now.start === shell.start && now.pid > 1) {
      try { kill(now.pgid === now.pid ? -now.pid : now.pid, 'SIGTERM'); } catch { /* it is gone already */ }
    }
    return 1;
  };
  shell = findAgentCommand(pid, { readProc });   // found first: a usage end stops the agent's command too
  if (argv.length !== 1 || !/^[a-z2-7]{6}$/.test(argv[0])) return stop(LINES.usage);
  const handle = argv[0];
  if (!shell) return stop(LINES.notAgent);
  if (shell.command.length > MAX_COMMAND) return stop(LINES.tooLong);
  if (!namesHandle(shell.command, handle)) return stop(LINES.notNamed(handle));
  // the folders in order; a socket in one after the first (an older version's) is asked with keepDead, left if dead
  const socks = dirs.flatMap((d, i) => listSockets(d).map((sock) => ({ sock, keepDead: i > 0 })));
  if (!socks.length) return stop(LINES.noWindow);

  const answers = await Promise.all(socks.map((s) => request(s.sock, { op: 'holds', handle }, { keepDead: s.keepDead })));
  const at = answers.findIndex((a) => a && a.holds === true);
  if (at < 0) return stop(LINES.noTab(handle));

  const limit = waitMs + GRACE_MS;
  const began = Date.now();
  const r = await request(socks[at].sock, { op: 'value', handle, shell: { pid: shell.pid, start: shell.start } }, { timeoutMs: limit, keepDead: socks[at].keepDead });
  if (r && typeof r.value === 'string') {
    await write(out, r.value);
    return 0;
  }
  if (r && r.refused === 'no') return stop(LINES.no);
  if (r && r.refused === 'time') return stop(LINES.time);
  if (r && r.refused === 'not-agent') return stop(LINES.notAgent);
  if (r && r.refused === 'too-long') return stop(LINES.tooLong);
  if (r && r.refused === 'not-named') return stop(LINES.notNamed(handle));
  // no reply: the time ran out, or the window went away sooner
  if (!r && Date.now() - began >= limit - 100) return stop(LINES.time);
  return stop(LINES.noTab(handle));
}

module.exports = { main };

if (require.main === module) {
  (async () => {
    process.exitCode = await main({ argv: process.argv.slice(2), env: process.env, pid: process.pid, readProc: procOf, kill: process.kill, out: process.stdout, err: process.stderr });
  })();
}
