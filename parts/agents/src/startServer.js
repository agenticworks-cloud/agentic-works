'use strict';
// A repo's MCP server, started and asked what it has (note 253, "A repo's MCP servers"): a program in the repo's
// folder, spoken to over its input and output, or an address (mcpHttp.js). The window starts one as it is switched on,
// to see that it works, and the program in front of it (bin/aw-repo-server.js) when Claude first calls a tool of it.
// What a server says is somebody else's words: where they stand in a sentence of ours they are one short line, without
// the values that the server was given. And it may be broken: there is a limit on all that is read of it, this process
// has time for others while it writes, and nothing of it outlives this process.
const childProcess = require('child_process');
const { once } = require('events');
const { stripVTControlCharacters } = require('util');
const { McpHttp, PROTOCOL_VERSION, noSecrets } = require('./mcpHttp');
const { splitLines } = require('./splitLines');

const START_MS = 30000;      // for a start, all of it: as long as Claude Code itself waits for a server
const END_MS = 350;          // for an end: Claude Code kills the program in front some 450 ms after its first signal
const REST_MS = 1000;        // for what is left of a program's output once it has ended
const LOOK_MS = 1000;        // between two looks at its list, however often it says that this has changed
const MAX_READ = 20 * 1024 * 1024;      // bytes of a message, as McpHttp has it, and of what is none since the last one
const MAX_KEPT = 2 * 1024 * 1024;       // bytes of a server's instructions and tools together, as JSON
const MAX_TURN = 8192;       // bytes of a program's output that are looked at in one turn of the loop
const MAX_WORDS = 4096;      // of its words that a sentence may have: the last ones on stderr, the first of a message
const MAX_UNREAD = 100;      // answers to a program's own requests that wait for it
const MAX_PAGES = 100, MAX_NAME = 1000, MAX_SAID = 200;
const STOPPED = 'It was stopped.';
const NO_SERVER = "It writes something else than an MCP server's answers.";
const TOO_MUCH = 'It writes more than can be read here.';
const HELLO = { protocolVersion: PROTOCOL_VERSION, capabilities: {},
  clientInfo: { name: 'agentic-works', version: '1' } };
const OURS = ['ELECTRON_RUN_AS_NODE', 'AW_SECRET_SOCKET_DIR'];      // variables that are for our own programs alone
const hasGroups = process.platform !== 'win32';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** A text on one line, without colours. A sign that doesn't show, which could turn it around, becomes one that does. */
const plain = (text) => stripVTControlCharacters(text).replace(/\p{Cf}/gu, '\uFFFD')
  .replace(/[\s\p{Cc}]+/gu, ' ').trim();
/** The bytes that it has as JSON. One that is nested too deep to be written has more than there is room for. */
const sizeOf = (v) => { try { return Buffer.byteLength(JSON.stringify(v)); } catch { return Infinity; } };

// ---- what is taken of what a server says of itself and of its tools. For one member of another kind, in one tool,
// Claude Code would take nothing of the server. So each has here what gives its value, or undefined where it is none

const text = (v) => (typeof v === 'string' ? v : undefined);
const name = (v) => (text(v)?.length <= MAX_NAME ? v : undefined);
const flag = (v) => (typeof v === 'boolean' ? v : undefined);
/** A tool's schema, which is that of an object. */
function schema(v) {
  if (!isObj(v)) return undefined;
  const { type = 'object', properties = {}, required = [] } = v;
  const isOne = type === 'object' && isObj(properties) && Object.values(properties).every(isObj)
    && Array.isArray(required) && required.every((key) => typeof key === 'string');
  return isOne ? { type, ...v } : undefined;
}
/** The members of `v` that `kinds` has, those that are of their kind. */
const taken = (v, kinds) => Object.fromEntries(Object.entries(kinds).map(([key, kind]) => [key, kind(v[key])])
  .filter(([, value]) => value !== undefined));

const INFO = { name, title: name, version: name };
const HINTS = { title: text, readOnlyHint: flag, destructiveHint: flag, idempotentHint: flag, openWorldHint: flag };
const TOOL = { name: text, title: text, description: text, inputSchema: schema,
  outputSchema: (v) => (v?.type ? schema(v) : undefined),
  annotations: (v) => (isObj(v) ? taken(v, HINTS) : undefined),
  _meta: (v) => (isObj(v) ? v : undefined) };      // whatever it has: Claude Code reads marks of its own there

/** The tools that a server lists, page by page: those that fit in `room()` bytes, and no page more once one doesn't. */
async function toolsOf(ask, room) {
  const tools = [];
  let cursor, left, isFull = false;
  for (let page = 0; page < MAX_PAGES && !isFull && (page === 0 || cursor); page++) {
    const result = await ask('tools/list', cursor ? { cursor } : {});
    left ??= room();      // which depends on what an address says of itself with its first answer
    for (const given of Array.isArray(result.tools) ? result.tools.filter(isObj) : []) {
      const tool = taken(given, TOOL);
      if (!tool.name || !tool.inputSchema) continue;
      const size = sizeOf(tool) + 1;
      if (size > left) isFull = true;
      else { tools.push(tool); left -= size; }
    }
    cursor = text(result.nextCursor);
  }
  return tools;
}

/** A server's own error. Only such a one has a number; any other error here has a sentence of ours. */
const itsError = ({ code, message, data }) => Object.assign(
  new Error(typeof message === 'string' && message ? message : 'an error it says nothing about'),
  { code: Number.isInteger(code) ? code : -32603, data });

// ---- a program

// The programs that run, each as what kills it with all that it started: whatever ends this process, none is left
const alive = new Set();
process.on('exit', () => { for (const kill of alive) kill(); });

/**
 * A program as a server: one message a line, each way. `ask` gives a result or rejects, `why` makes an error of a
 * sentence and the last that the program wrote on stderr, and `close` ends it with all that it started.
 */
function programServer({ command, args, env: own }, { repo, env, spawn, words, onChange }) {
  const pending = new Map();      // what it hasn't answered yet, by the id
  const lines = splitLines();
  let child, hello, ids = 0, hasSpoken = false, hasWritten = false, isRead = true, ended = null, ending = null;
  let begun = 0, others = 0;         // the bytes of a line without its end so far, and of what was no message lately
  let unread = 0;                    // our answers that wait for it
  let said = '', isCut = false;      // the last of what it wrote on stderr, and whether that has lost its start

  const why = (sentence) => {
    // a line without an end counts too: it may be a question, and the program waits. One without its start doesn't: it
    // may begin in the midst of a value that is to be hidden
    const last = said.split(/[\r\n]/).slice(isCut ? 1 : 0).map(plain).findLast(Boolean);
    return new Error(last ? `${sentence} It said: ${words(last)}` : sentence);
  };
  const late = (seconds) => why(hasWritten && !hasSpoken ? NO_SERVER : `It didn't answer within ${seconds} seconds.`);

  /** No answer comes any more: whoever waits for one is told why. */
  function over(sentence) {
    if (ended) return;
    ended = why(sentence);
    for (const { reject } of pending.values()) reject(ended);
    pending.clear();
  }
  /** What it writes can't be read: it is ended. */
  function giveUp(sentence) { over(sentence); close(); }

  const send = (message) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
  const ask = (method, params, signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) throw new Error(STOPPED);
    if (ended) throw ended;
    const id = ++ids;
    send({ id, method, params });
    const stop = () => {
      pending.delete(id);
      send({ method: 'notifications/cancelled', params: { requestId: id } });
      reject(new Error(STOPPED));
    };
    signal?.addEventListener('abort', stop);
    const answered = (settle) => (v) => { signal?.removeEventListener('abort', stop); settle(v); };
    pending.set(id, { resolve: answered(resolve), reject: answered(reject) });
  });

  /** Answers a request of its own. One that asks and asks, and never reads an answer, would fill the memory. */
  function answer({ id, method }) {
    if (typeof id !== 'number' && !name(id)) return;
    const its = method === 'ping' ? { result: {} } : { error: { code: -32601, message: 'no such method' } };
    unread = send({ id, ...its }) ? 0 : unread + 1;
    if (unread > MAX_UNREAD) giveUp(TOO_MUCH);
  }

  /** A line that it wrote. What is no message, such as a banner, is passed over. */
  function take(line) {
    const json = line.trim();
    let m;
    // only what can be an object is parsed: of others there may be very many, and each would take its time
    if (json.startsWith('{') && json.endsWith('}')) try { m = JSON.parse(json); } catch { /* none */ }
    const isAnswer = isObj(m) && ('result' in m || 'error' in m);
    if (!isAnswer && typeof m?.method !== 'string') {
      hasWritten ||= json !== '';
      others += line.length + 1;
      if (others > MAX_READ) giveUp(NO_SERVER);
      return;
    }
    hasSpoken = true;
    others = 0;
    if (isAnswer) {
      const asked = pending.get(m.id);
      pending.delete(m.id);
      if (isObj(m.result)) asked?.resolve(m.result);
      else asked?.reject(itsError(isObj(m.error) ? m.error : { message: 'it sent no answer that could be read' }));
    } else if (m.id !== undefined) answer(m);
    else if (m.method === 'notifications/tools/list_changed') onChange();
  }

  /** What it wrote is looked at until its end begins, and what goes wrong in that is its end. */
  const safely = (look) => { if (isRead) try { look(); } catch { giveUp(NO_SERVER); } };
  /** Reads a stream, a chunk in each turn of the loop: however much there is, timers and signals come in between. */
  const read = (stream, hear) => stream.on('data', (chunk) => {
    stream.pause();
    if (!isRead) return;
    setImmediate(() => stream.resume());
    safely(() => hear(chunk));
  });

  async function open() {
    const given = { ...env };
    for (const key of OURS) delete given[key];
    try {
      child = spawn(command, args, { cwd: repo, env: { ...given, CLAUDE_PROJECT_DIR: repo, ...own },
        stdio: ['pipe', 'pipe', 'pipe'], detached: hasGroups, windowsHide: true });
      if (child.pid) alive.add(kill);
      child.on('error', () => {});      // beside the one that `once` rejects with
      await once(child, 'spawn');
    } catch (e) {
      throw new Error(`It can't be started: ${e.code === 'ENOENT' ? `${words(command)} isn't there` : e.code}.`);
    }
    for (const stream of child.stdio) stream.on('error', () => {});      // its end says what there is to say
    read(child.stdout, (chunk) => {
      // a chunk may have thousands of lines, each to be parsed: the rest of it is for the next turn
      if (chunk.length > MAX_TURN) child.stdout.unshift(chunk.subarray(MAX_TURN));
      const part = chunk.subarray(0, MAX_TURN), end = part.lastIndexOf(10);      // \n
      begun = end < 0 ? begun + part.length : part.length - end - 1;
      if (begun > MAX_READ) giveUp(TOO_MUCH);
      else for (const line of lines.push(part)) take(line);
    });
    child.stdout.on('end', () => safely(() => take(lines.end() ?? '')));
    child.stderr.setEncoding('utf8');
    read(child.stderr, (chunk) => {
      said += chunk;
      if (said.length <= MAX_WORDS) return;
      said = said.slice(-MAX_WORDS);
      isCut = true;
    });
    // it ends by itself: what it started is ended too. One in another group may hold its output open even then
    child.on('exit', () => {
      endAll();
      setTimeout(() => { for (const stream of child.stdio) stream.destroy(); }, REST_MS).unref();
    });
    child.on('close', () => {
      over(`It ended before it answered (${child.signalCode ?? `exit code ${child.exitCode}`}).`);
    });
    hello = await ask('initialize', HELLO);
    send({ method: 'notifications/initialized' });
  }

  /** Sends all of its group a signal, 0 being none; false where nothing of it is left. */
  function signalAll(sig) {
    try { return hasGroups ? process.kill(-child.pid, sig) : child.kill(sig); } catch { return false; }
  }
  const kill = () => signalAll('SIGKILL');
  async function end() {
    if (!child?.pid) return;
    child.stdin.end();
    signalAll('SIGTERM');
    for (const from = performance.now(); signalAll(0); await sleep(10)) {
      if (performance.now() - from >= END_MS) { kill(); break; }
    }
    alive.delete(kill);
  }
  // once: its number may be another program's later
  const endAll = () => { ending ??= end(); return ending; };
  const close = () => { isRead = false; return endAll(); };

  return { open, ask, hello: () => hello, why, late, isRunning: () => !ending, close };
}

// ---- an address

/** An address as a server, by way of McpHttp, which opens it with the first thing that it is asked. */
function addressServer({ url, headers }, { ms, fetch, words }) {
  const over = new AbortController();
  // McpHttp's limit comes after ours, so that a start that takes too long is always said in one way
  const client = new McpHttp({ url, headers: () => headers, fetch, connectMs: ms + 1000 });
  let ending = null;

  const errorOf = ({ kind, message }) => {
    if (kind === 'signIn') return new Error("It asks for a sign-in, which isn't possible here.");
    if (kind === 'unreachable') return new Error(`It can't be reached: ${words(message)}.`);
    return kind === 'stopped' ? new Error(STOPPED) : itsError({ message });
  };
  const ask = async (method, params, signal) => {
    const stops = signal ? AbortSignal.any([signal, over.signal]) : over.signal;
    if (stops.aborted) throw new Error(STOPPED);      // McpHttp would open the address first
    try { return await client.request(method, params, { signal: stops }); } catch (e) { throw errorOf(e); }
  };
  const close = () => {
    over.abort();
    ending ??= Promise.race([client.close(), sleep(END_MS)]);
    return ending;
  };
  return { open: async () => {}, ask, hello: () => client.opened, why: (sentence) => new Error(sentence),
    late: (seconds) => new Error(`It didn't answer within ${seconds} seconds.`), isRunning: () => !ending, close };
}

/**
 * Starts a server: `def` and `secrets` are what repoServers' `filled` gave, `repo` is the folder that it runs in, and
 * `signal` stops the start. It never rejects. Where it gives a `why`, nothing of the server runs any more.
 * @returns {Promise<{ why: string } | { info: object, instructions: string, tools: object[],
 *   call: (params: object, signal?: AbortSignal) => Promise<object>, onList: (f: (tools: object[]) => void) => void,
 *   isRunning: () => boolean, close: () => Promise<void> }>}  instructions, tools: 2 MB together at most, as JSON;
 *   call: the result, or an error: the server's own, with its `code`, a number, its `message` and its `data`, else one
 *   whose message is a sentence for the user; onList: who is told of a new list of its tools, once a second at most;
 *   close: ends it within 350 ms, and never rejects
 */
async function startServer(def, { repo, env, ms = START_MS, secrets = [], signal, spawn = childProcess.spawn, fetch }) {
  if (signal?.aborted) return { why: STOPPED };
  // each of its lines too, where a value has several: their ends may be written out, as in the JSON of a key's file
  const hidden = secrets.flatMap((s) => [s, ...s.split(/[\r\n]+|\\+[nr]/)]).map(plain);
  /**
   * The start of a long text. A value may go on behind it and wouldn't be found then, so the end is taken off: the last
   * word, and as many words before it as one of the values begins with.
   */
  const startOf = (its) => {
    const start = `${plain(its.slice(0, MAX_WORDS).replace(/\S*$/, ''))} `;
    let begun = 0;
    // each with the blank behind it: only whole words are the same then
    for (const value of hidden.map((v) => `${v} `)) {
      for (let n = value.length; n > begun; n--) if (start.endsWith(value.slice(0, n))) begun = n;
    }
    return `${start.slice(0, start.length - begun)} \u2026`;
  };
  const words = (its) => noSecrets(plain(its.length > MAX_WORDS ? startOf(its) : its), hidden)
    .slice(0, MAX_SAID).toWellFormed();
  const running = { info: {}, instructions: '', tools: [] };

  // its list, asked for again after it has changed: once for all the changes that come until then
  let listing, lookedAt, isNext = false, tell = () => {};
  const onChange = () => {
    if (isNext) return;
    isNext = true;
    listing = listing.then(async () => {
      await sleep(lookedAt + LOOK_MS - performance.now());
      isNext = false;
      await look();
      tell(running.tools);
    }).catch(() => {});      // the list that was there stays
  };

  const server = def.url ? addressServer(def, { ms, fetch, words })
    : programServer(def, { repo, env, spawn, words, onChange });
  const about = () => {
    const { serverInfo, instructions } = server.hello();
    return { info: isObj(serverInfo) ? taken(serverInfo, INFO) : {},
      instructions: text(instructions) && sizeOf(instructions) <= MAX_KEPT ? instructions : '' };
  };
  const look = async () => {
    const room = () => MAX_KEPT - sizeOf(about().instructions);
    try { running.tools = await toolsOf(server.ask, room); } finally { lookedAt = performance.now(); }
  };
  const open = async () => {
    await server.open();
    await look();
    Object.assign(running, about());
  };
  let timer, stop;
  const cut = new Promise((_, reject) => {
    timer = setTimeout(() => reject(server.late(ms / 1000)), ms);
    stop = () => reject(new Error(STOPPED));
    signal?.addEventListener('abort', stop);
  });
  try {
    listing = open();
    await Promise.race([listing, cut]);
  } catch (e) {
    const isIts = Number.isInteger(e.code);
    const { message } = isIts ? server.why(`It said no: ${words(e.message).replace(/\.$/, '')}.`) : e;
    await server.close();
    return { why: message };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
  return Object.assign(running, { call: (params, itsSignal) => server.ask('tools/call', params, itsSignal),
    onList(f) { tell = f; }, isRunning: server.isRunning, close: server.close });
}

module.exports = { startServer };
