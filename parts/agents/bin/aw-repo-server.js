#!/usr/bin/env node
'use strict';
// aw-repo-server (note 253, "A repo's MCP servers"): an MCP server over stdio, which a Claude tab is given in place of
// one that a repo names. It says at once what that server is and which tools it has, from an answer that was kept, and
// starts it (src/startServer.js) only when a tool of it is first called: so one that is slow or broken never holds up a
// chat. Before each start the repo's file is read again, as a switch is for the command that was seen with it. Every
// answer goes through the filter's relay (src/mcpFilter.js), which hides the secrets in it. It runs under VS Code's
// Electron as plain Node, so it uses only Node's own modules and this part's.
const os = require('os');
const { readProc } = require('../src/agentCommand');
const { withheldAnswer } = require('../src/mcpAnswers');
const { createRelay, splitLines, windowHider } = require('../src/mcpFilter');
const { PROTOCOL_VERSION } = require('../src/mcpHttp');
const { filled, readKept, readServers, writeKept } = require('../src/repoServers');
const { listSockets, request, socketDirs } = require('../src/secretWindows');
const { startServer } = require('../src/startServer');

const FLAGS = ['repo', 'name', 'as', 'sum', 'kept'];
const USAGE = 'aw-repo-server: usage: aw-repo-server --repo <folder> --name <name> --as <its name in the chat> '
  + '--sum <sum> --kept <file>';
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];      // Claude Code ends a server with the first two, 100 ms apart

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The five arguments by their names, each there and in its place; else null. */
function parseArgs(argv) {
  if (argv.length !== 2 * FLAGS.length || !FLAGS.every((flag, i) => argv[2 * i] === `--${flag}`)) return null;
  return Object.fromEntries(FLAGS.map((flag, i) => [flag, argv[2 * i + 1]]));
}

/**
 * Runs the program until its input ends or a signal comes: the server is gone then, and what is under way has no
 * answer. Resolves its exit code: 0, or 2 for wrong arguments. `ms`: what a start of the server may take.
 */
async function main({ argv = [], env = process.env, stdin = process.stdin, stdout = process.stdout,
  stderr = process.stderr, ms } = {}) {
  for (const stream of [stdout, stderr]) stream.on('error', () => {});      // nobody is left to tell
  const args = parseArgs(argv);
  if (!args) {
    await new Promise((resolve) => { stderr.write(USAGE + '\n', () => resolve()); });
    return 2;
  }
  const { repo, name, as, sum, kept: file } = args;
  const log = (line) => { stderr.write(`aw-repo-server: ${as}: ${line}\n`); };
  const stop = new AbortController();      // the end
  const calls = new Map();                 // what is under way, by its request's id: how to stop it
  const ends = [];                         // those of the servers that ran before the one that runs
  let running = null, starting = null;

  // ---- its kept answer

  const keptNow = async () => { const kept = await readKept(file); return kept?.sum === sum ? kept : null; };
  let next = null, writing = null;      // the newest answer, which waits while another is written
  function keep(kept, isLater) {
    next = { kept, isLater };
    writing ??= write();
  }
  async function write() {
    while (next && !stop.signal.aborted) {
      const { kept, isLater } = next;
      next = null;
      try {
        // a later list stays out where the server was changed and switched on again since this one was started
        if (!isLater || await keptNow()) await writeKept(file, kept);
      } catch (e) { log(`its answer couldn't be kept (${e.code ?? e.message})`); }
    }
    writing = null;
  }

  // ---- the server

  /** Starts what the repo's file names now, if it is what was switched on. Gives the server, or a `why`. */
  async function start() {
    const named = (await readServers({ path: repo, real: repo }, { env, log })).find((s) => s.name === name);
    if (named?.sum !== sum) {
      return { why: `${repo} has changed how this server is started. Switch it on again in the MCP tab.` };
    }
    if (named.why) return named;
    const { why, def, secrets } = filled(named.def, { from: named.from, env, repo, home: os.homedir() });
    const server = why ? { why } : await startServer(def, { repo, env, ms, secrets, signal: stop.signal });
    if (server.why) return server;
    if (running) ends.push(running.close());
    running = server;
    const { info, instructions } = server, { shows } = named;
    const keepList = (isLater) => keep({ sum, shows, info, instructions, tools: server.tools }, isLater);
    keepList(false);
    server.onList(() => keepList(true));
    return server;
  }

  /** The server that runs, else a start: one for all that ask meanwhile. */
  const serverNow = () => {
    if (running?.isRunning()) return running;
    starting ??= start().finally(() => { starting = null; });
    return starting;
  };

  // ---- the answers

  const failed = (why) => ({ content: [{ type: 'text', text: why }], isError: true });
  async function called(params, signal) {
    const server = await serverNow();
    if (server.why) return failed(server.why);
    try {
      return await server.call({ name: params.name, arguments: params.arguments }, signal);
    } catch (e) {
      if (Number.isInteger(e.code)) throw e;      // the server's own error
      return failed(e.message);
    }
  }

  async function resultOf(method, params, signal) {
    if (method === 'ping') return {};
    if (method === 'tools/call') return called(params, signal);
    if (method === 'initialize') {
      const { info, instructions = '' } = await keptNow() ?? {};
      return { protocolVersion: params.protocolVersion ?? PROTOCOL_VERSION, capabilities: { tools: {} },
        serverInfo: { name: as, version: '1', ...info }, instructions };
    }
    if (method === 'tools/list') {
      const { why, tools } = await keptNow() ?? await serverNow();
      if (why) throw new Error(why);
      return { tools };
    }
    throw Object.assign(new Error('no such method'), { code: -32601 });
  }

  /** A message from Claude Code: a request is answered, unless it is stopped. */
  async function take(m) {
    if (!isObj(m) || typeof m.method !== 'string') return;
    const params = isObj(m.params) ? m.params : {};
    if (m.id === undefined || m.id === null) {
      if (m.method === 'notifications/cancelled') calls.get(params.requestId)?.abort();
      return;
    }
    const call = new AbortController();
    const say = (o) => {
      if (call.signal.aborted || stop.signal.aborted) return;
      let line;
      try {
        line = JSON.stringify({ jsonrpc: '2.0', id: m.id, ...o });
      } catch {
        // nested too deep to be written: withheld, as the relay does with one that it can't look through
        line = JSON.stringify(withheldAnswer(m.method, m.id));
      }
      relay.fromServer(line);
    };
    calls.set(m.id, call);
    try {
      say({ result: await resultOf(m.method, params, call.signal) });
    } catch ({ code, message, data }) {
      say({ error: { code: Number.isInteger(code) ? code : -32603, message, data } });
    } finally { calls.delete(m.id); }
  }

  // ---- between Claude Code and these answers: the filter's relay, with this process as the holder of what is hidden

  const self = readProc(process.pid);
  const relay = createRelay({
    name: as,
    toServer(text) {
      let j;
      try { j = JSON.parse(text); } catch { return; }
      for (const m of Array.isArray(j) ? j : [j]) take(m);
    },
    toClient: (text) => new Promise((resolve) => { stdout.write(text + '\n', () => resolve()); }),
    hide: windowHider({ env, holder: self && { pid: self.pid, start: self.start }, request, listSockets, socketDirs }),
    log: (line) => { stderr.write(line.replace('aw-mcp-filter', 'aw-repo-server') + '\n'); },
  });
  const lines = splitLines();

  return new Promise((resolve) => {
    const end = async () => {
      if (stop.signal.aborted) return;
      stop.abort();
      await starting?.catch(() => {});
      await Promise.all([...ends, running?.close(), writing]);
      for (const signal of SIGNALS) process.removeListener(signal, end);
      resolve(0);
    };
    for (const signal of SIGNALS) process.on(signal, end);
    for (const event of ['end', 'error']) stdin.on(event, end);      // an input that fails has ended too
    stdin.on('data', (d) => {
      for (const line of lines.push(d)) {
        // one that is nested too deep to be looked through, say
        try { relay.fromClient(line); } catch { log('a message could not be checked and was dropped'); }
      }
    });
  });
}

module.exports = { main };

if (require.main === module) main({ argv: process.argv.slice(2) }).then((code) => process.exit(code));
