#!/usr/bin/env node
'use strict';
// aw-mcp-filter --name <name> -- <command> [<args>…] (note 124): an MCP server over stdio that stands in front of
// another under its name. It starts <command>, with the filter's environment but for the two variables its shim sets,
// and relays JSON lines between the client and that server (src/mcpFilter.js): an answer's secrets are hidden by a
// window, else by the filter itself, and a call that would write a placeholder is refused. It runs under VS Code's
// Electron as plain Node, so it uses only Node built-ins and this part's own modules. The server's stderr is the
// filter's, and the filter ends with the server, with its code.
const childProcess = require('child_process');
const os = require('os');
const { readProc: procOf } = require('../src/agentCommand');
const { socketDir, listSockets, request } = require('../src/secretWindows');
const { splitLines, createRelay, windowHider } = require('../src/mcpFilter');

const USAGE = 'aw-mcp-filter: usage: aw-mcp-filter --name <name> -- <command> [<args>…]';
const GRACE_MS = 5000;   // what a server has to exit once the client's input has ended; then SIGTERM
const SIGNALS = ['SIGTERM', 'SIGINT', 'SIGHUP'];   // passed on to the server
const TAB_ID = /^[0-9a-f]{32}$/;   // the id a tab gives its Claude Code in AW_SECRET_TAB, as claudeAgent.js makes it
const reasonOf = (e) => (e && e.message) || String(e);
/** Whether an error is a pipe's other end gone (EPIPE), or a write after that: no error to report. */
const gone = (e) => !!e && (e.code === 'EPIPE' || e.code === 'ERR_STREAM_DESTROYED');

/** Settles once text is written, or couldn't be. */
const write = (stream, text) => new Promise((resolve) => {
  try { stream.write(text, () => resolve()); } catch { resolve(); }
});

/** --name <name> -- <command> [<args>…]: { name, command, args }, or null. */
function parseArgs(argv) {
  const [flag, name, sep, command] = argv;
  if (flag !== '--name' || !name || name === '--' || sep !== '--' || !command) return null;
  return { name, command, args: argv.slice(4) };
}

/** The server's environment: the filter's, but for what the shim set for the filter itself. */
function serverEnv(env) {
  const out = { ...env };
  delete out.ELECTRON_RUN_AS_NODE;
  delete out.AW_SECRET_SOCKET_DIR;
  return out;
}

/**
 * Runs the filter until the server it starts has closed, and all that came before is written. Resolves its exit code:
 * the server's, or 128 + the number of the signal that ended it; 1 when it couldn't start; 2 for bad arguments.
 */
async function main({ argv = [], env = process.env, spawn = childProcess.spawn, stdin = process.stdin, stdout = process.stdout, stderr = process.stderr, readProc = procOf } = {}) {
  stderr.on('error', () => {});   // nowhere left to say anything
  const args = parseArgs(argv);
  if (!args) { await write(stderr, USAGE + '\n'); return 2; }
  const { name, command } = args;
  const log = (line) => { try { stderr.write(line + '\n'); } catch { /* nowhere to say it */ } };
  const couldNotStart = (e) => log(`aw-mcp-filter: ${name}: ${command} could not start: ${reasonOf(e)}`);

  // the filter's own process, as the holder of the values a window hides for it; then its parent, the Claude Code that
  // started it (Claude Code starts a stdio server itself, and the shim execs Node), which a window keeps beside the
  // holder for the check's proof (Ruling 41's fix); each read once. No holder: no window is asked. No parent (its own
  // read or the parent's failed, or the parent has no start): the proof is lost, never the hiding
  let holder = null, parent = null;
  try {
    const self = readProc(process.pid);
    if (self && typeof self.start === 'string' && self.start) holder = { pid: process.pid, start: self.start };
    const up = self ? readProc(self.ppid) : null;
    if (up && typeof up.start === 'string' && up.start) parent = { pid: self.ppid, start: up.start, ppid: up.ppid };
  } catch { /* what couldn't be read stays null */ }
  // the id a Claude tab gave the Claude Code it started, passed on to its servers with the rest of its environment:
  // kept only when it is one; none in a terminal's
  const tab = typeof env.AW_SECRET_TAB === 'string' && TAB_ID.test(env.AW_SECRET_TAB) ? env.AW_SECRET_TAB : null;

  let server;
  try {
    server = spawn(command, args.args, { stdio: ['pipe', 'pipe', 'inherit'], env: serverEnv(env) });
  } catch (e) {
    couldNotStart(e);
    return 1;
  }
  const relay = createRelay({
    name,
    toServer: (text) => { server.stdin.write(text + '\n'); },
    // the next write waits for this one's callback: a client slow to read holds the answers back
    toClient: (text) => new Promise((resolve, reject) => {
      stdout.write(text + '\n', (e) => (e && !gone(e) ? reject(e) : resolve()));
    }),
    hide: windowHider({ env, holder, parent, tab, name, request, listSockets, socketDir }),
    log,
  });
  /** One line to the relay. A line it can't check (it throws, or rejects) is dropped and said; the filter goes on. */
  const pass = (to, line) => {
    const dropped = () => log(`aw-mcp-filter: ${name}: a message could not be checked and was dropped`);
    try { Promise.resolve(to(line)).catch(dropped); } catch { dropped(); }
  };
  const fromClient = splitLines(), fromServer = splitLines();

  return new Promise((resolve) => {
    let inputEnded = false, closed = false, done = false, grace = null;
    const forward = SIGNALS.map((sig) => [sig, () => { try { server.kill(sig); } catch { /* gone */ } }]);
    /**
     * The client's input has ended: its last line goes on, then the server's input ends. A server still running 5 s
     * later gets SIGTERM.
     */
    const inputEnd = () => {
      if (inputEnded) return;
      inputEnded = true;
      const last = fromClient.end();
      if (last !== null) pass(relay.fromClient, last);
      try { server.stdin.end(); } catch { /* gone */ }
      if (!closed) grace = setTimeout(() => { try { server.kill('SIGTERM'); } catch { /* gone */ } }, GRACE_MS);
    };
    /** The end: the signals given back, the client's input no longer read, so that the process can end; the code. */
    const finish = (code) => {
      if (done) return;
      done = true;
      for (const [sig, f] of forward) process.removeListener(sig, f);
      stdin.pause();
      resolve(code);
    };
    for (const [sig, f] of forward) process.on(sig, f);
    stdin.on('data', (d) => { for (const line of fromClient.push(d)) pass(relay.fromClient, line); });
    stdin.on('end', inputEnd);
    stdin.on('error', inputEnd);   // an input that fails has ended too
    stdout.on('error', () => {});   // a write's own callback says why
    server.stdin.on('error', (e) => { if (!gone(e)) log(`aw-mcp-filter: ${name}: a message couldn't be sent to the server (${reasonOf(e)})`); });
    server.stdout.on('error', (e) => log(`aw-mcp-filter: ${name}: the server's output couldn't be read (${reasonOf(e)})`));
    server.stdout.on('data', (d) => { for (const line of fromServer.push(d)) pass(relay.fromServer, line); });
    server.stdout.on('end', () => { const last = fromServer.end(); if (last !== null) pass(relay.fromServer, last); });
    // an error before the process exists is a start that failed; its close follows, and is not the end
    server.on('error', (e) => {
      if (server.pid === undefined) { couldNotStart(e); finish(1); } else log(`aw-mcp-filter: ${name}: ${reasonOf(e)}`);
    });
    // the server has exited and its output ended: what it sent is hidden and written, then the filter ends with its code.
    // The 5 s timer goes now, so that it never holds the process
    server.on('close', (code, signal) => {
      closed = true;
      clearTimeout(grace);
      if (done) return;
      relay.drain().then(() => finish(typeof code === 'number' ? code : 128 + (os.constants.signals[signal] || 0)));
    });
  });
}

module.exports = { main };

if (require.main === module) {
  (async () => {
    process.exitCode = await main({ argv: process.argv.slice(2), env: process.env, spawn: childProcess.spawn, stdin: process.stdin, stdout: process.stdout, stderr: process.stderr, readProc: procOf });
  })();
}
