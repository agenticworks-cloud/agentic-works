'use strict';
// A repo's MCP server, started (note 253, "A repo's MCP servers", src/startServer.js): a program in the repo's folder
// and an address; what each says of itself, its tools and its calls, why one didn't start, and its end. The servers are
// the test's own.
// a run that stops before it prints 'STARTSERVER OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'aw-start-home-'));
const assert = require('assert');
const childProcess = require('child_process');
const { getEventListeners } = require('events');
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { PROTOCOL_VERSION } = require('../src/mcpHttp');
const others = process.listeners('exit');
const { startServer } = require('../src/startServer');
// what it does as this process ends. The others aren't for a test to call: one deletes the temp folder
const [atExit] = process.listeners('exit').filter((f) => !others.includes(f));

const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aw-start-')));
const repo = path.join(dir, 'widgets'), SERVER = path.join(dir, 'server.js');
fs.mkdirSync(repo);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Waits for what takes a while, 20 seconds at most. */
const until = async (there, what) => {
  for (let i = 0; i < 4000; i++) { const v = there(); if (v) return v; await sleep(5); }
  throw new Error(`timed out waiting for ${what}`);
};
const isAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
// the groups that are ended with this test, if they run then. One that is gone isn't in it: its number may be another's
const groups = new Set();
/** Waits for the end of a program, or of a group, whose number is given as a negative one. */
const isGone = async (pid) => { await until(() => !isAlive(pid), `${pid} to end`); groups.delete(-pid); };

/**
 * The server, a program of its own: its first argument says what it does, and the second is the file for its notes: its
 * start, and each message that it gets.
 */
function server() {
  const fs = require('fs'), { spawn } = require('child_process');
  const [does, file, words] = process.argv.slice(2), { env } = process;
  const note = (o) => fs.appendFileSync(file, JSON.stringify(o) + '\n');
  const send = (o) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n');
  const changed = () => send({ method: 'notifications/tools/list_changed' });
  const flood = () => { while (process.stdout.write('y\n'.repeat(1e4))); process.stdout.once('drain', flood); };
  const object ={ type: 'object' }, tool = (name, more) => ({ name, inputSchema: object, ...more });
  // what it starts: that notes that it is there, and that it is told to end
  const IDLE = `const note = (o) => require('fs').appendFileSync(process.argv[1], JSON.stringify(o) + '\\n');
    process.on('SIGTERM', () => { note({ isTold: true }); process.exit(); });
    note({ isThere: true }); setInterval(() => {}, 1000);`;
  let tools = [tool('open_page'), tool('close_page')], lists = 0, held = '';
  if (does === 'has odd members') {
    tools = [tool('a', { title: null, description: null, annotations: null, outputSchema: {}, icons: 5, _meta: 5 }),
      tool('b', { title: 'B', description: 'Does b.', outputSchema: { ...object, required: ['x'] },
        annotations: { title: null, readOnlyHint: true, destructiveHint: 'no', idempotentHint: false,
          openWorldHint: true, other: 1 }, _meta: { 'acme/x': [5] } }),
      tool('c', { inputSchema: { properties: { x: {} } }, annotations: 'x' }),
      tool('d', { outputSchema: { type: 'array' } }), tool('')];
    // each of these with a schema that is none
    for (const more of [{ type: 'string' }, { properties: null }, { properties: { x: true } }, { required: 'x' },
      { required: [5] }]) tools.push(tool('e', { inputSchema: { ...object, ...more } }));
    tools.push(tool('f', { inputSchema: [] }));
  }

  if (does.startsWith('stubborn')) { process.on('SIGTERM', () => {}); setInterval(() => {}, 1000); }
  // one that leaves when it is told so in both ways
  const told = new Set();
  const tell = (how) => { if (told.add(how).size === 2) { note({ isTidy: true }); process.exit(0); } };
  if (does === 'is tidy') { process.on('SIGTERM', tell); process.stdin.on('end', tell); setInterval(() => {}, 1000); }
  const other = !does.endsWith('another') ? null
    : spawn(process.execPath, ['-e', IDLE, file], { stdio: 'inherit', detached: does === 'leaves another' });
  note({ pid: process.pid, other: other?.pid, cwd: process.cwd(), args: process.argv.slice(4),
    names: Object.keys(env), project: env.CLAUDE_PROJECT_DIR, key: env.KEY });
  if (does === 'ends') { process.stderr.write(words); process.exitCode = 4; return; }
  if (does === 'is killed') { process.kill(process.pid, 'SIGKILL'); return; }
  if (does.startsWith('has a banner')) process.stdout.write('Acme server 1.0\n\n{"level":30}\n5\nnull\n');
  if (words) process.stderr.write(words);

  const answers = {
    initialize() {
      if (does === 'says no') return { error: { code: -32602, message: `No ${words}` } };
      const about = {
        'is odd': { serverInfo: 'x', instructions: 5 },
        'has odd members': { serverInfo: { name: 'acme', version: 2, title: null, icons: 5 }, instructions: null },
        'has a long name': { serverInfo: { name: 'n'.repeat(3e6), version: '1' } },
        'says too much': { instructions: 'x'.repeat(2.2e6) },
        'says much, has many tools': { instructions: 'x'.repeat(1e6) },
      }[does] ?? { serverInfo: { name: 'acme-browser', version: '2.0' }, instructions: 'Opens pages.' };
      return { result: { protocolVersion: '2024-11-05', capabilities: { tools: {} }, ...about } };
    },
    'tools/list'({ cursor }) {
      if (does === 'lists nothing' || (does.endsWith('lists once') && lists > 1)) return { error: { code: -32601 } };
      if (does === 'has two pages') {
        return { result: cursor ? { tools: [tools[1]] } : { tools: [tools[0]], nextCursor: 'page 2' } };
      }
      // each page has three of 100 KB, and the second one that is too much by itself in their midst: by its `_meta`
      if (does.endsWith('has many tools')) {
        const more = (n) => (words && lists === 2 && n === 2 ? { _meta: { x: 'x'.repeat(3e6) } } : {});
        const page = [1, 2, 3].map((n) => tool(`t${lists}-${n}`, { description: 'x'.repeat(1e5), ...more(n) }));
        return { result: { tools: page, nextCursor: 'more' } };
      }
      if (does === 'has an odd cursor') return { result: { tools, nextCursor: 5 } };
      if (does === 'has an empty cursor') return { result: { tools, nextCursor: '' } };
      // two tools, of which the second would fit but for the comma between them
      if (does === 'fills it') {
        const bytes = (v) => Buffer.byteLength(JSON.stringify(v)), b = tool('b');
        const room = 2 * 1024 * 1024 - bytes('Opens pages.'), a = (n) => tool('a', { description: 'x'.repeat(n) });
        return { result: { tools: [a(room - bytes(b) - 1 - bytes(a(0))), b] } };
      }
      if (does === 'has no last page') return { result: { tools: [tool('t')], nextCursor: 'more' } };
      if (does === 'has odd tools') return { result: { tools: [null, 'x', { name: 5 }, { name: 'bare' }, tools[0]] } };
      return { result: does === 'has no list' ? {} : { tools } };
    },
    'tools/call'({ name, arguments: args }) {
      if (name === 'refuse') return { error: { code: -32050, message: 'No page', data: { at: 'x' } } };
      if (name === 'odd') return [{ error: { code: 'E1' } }, { error: 'no' }, { result: null }][args.n];
      if (name === 'end') { process.stderr.write('Out of pages\n'); process.exit(3); }
      for (const n of name === 'change' ? args.names : []) {
        tools = [...tools, tool(n)];
        changed();
      }
      // lines that are no message, before its answer, and an answer of so many characters
      if (name === 'chat') process.stdout.write(('y'.repeat(99) + '\n').repeat(args.n / 100));
      if (name === 'long' || (name === 'last' && args)) return { result: { text: 'x'.repeat(args.n) } };
      if (name === 'ping') for (let i = 0; i < args.n; i++) send({ id: 'q', method: 'ping' });
      if (name === 'flood') flood();
      return { result: { content: [{ type: 'text', text: `${name} ${JSON.stringify(args)}` }] } };
    },
  };

  function take(m) {
    note({ ...m, at: Date.now() });
    if (m.method === 'notifications/initialized' && does === 'asks') {
      // with an id that is none: too deep to be written again, among others
      for (const id of ['['.repeat(20000) + ']'.repeat(20000), '{}', 'null', 'true', `"${'x'.repeat(2000)}"`]) {
        process.stdout.write(`{"jsonrpc":"2.0","id":${id},"method":"ping"}\n`);
      }
      send({ id: 'p', method: 'ping' });
      send({ method: 'notifications/message', params: {} });
      send({ id: 0, method: 'sampling/createMessage', params: {} });
    }
    if (m.method === 'tools/list') lists++;
    // a change while it is asked for its list: the answer still has the old one
    const isLate = does === 'changes meanwhile' && m.method === 'tools/list' && lists < 3;
    if (isLate || (does.startsWith('always changes') && m.method === 'tools/list')) changed();
    if (!answers[m.method] || does.endsWith('says nothing') || m.params.name === 'wait') return;
    if (does.endsWith('has no list yet') && m.method === 'tools/list') return;
    const text = JSON.stringify({ jsonrpc: '2.0', id: m.id, ...answers[m.method](m.params) }) + '\n';
    if (isLate) tools = [...tools, tool('late')];
    // one that comes after the next one's, and its last words, without a line end
    if (m.params.name === 'hold') held = text;
    else if (m.params.name === 'last') process.stdout.write(text.trim(), () => process.exit(0));
    else { process.stdout.write(text + held); held = ''; }
  }
  let rest = '';
  process.stdin.on('data', (d) => {
    const lines = (rest + d).split('\n');
    rest = lines.pop();
    for (const line of lines) take(JSON.parse(line));
  });
}
fs.writeFileSync(SERVER, `(${server})();\n`);

/**
 * startServer in a process of its own, with little memory: what came of it, how long that took, for how long at most a
 * timer of 10 ms had to wait meanwhile, and the server's group. `then` ends the process: with an error, or at once.
 */
function alone() {
  const [file, def, options, then] = JSON.parse(process.argv[2]), { startServer } = require(file);
  const from = performance.now();
  let group, longest = 0, last = from;
  setInterval(() => { const now = performance.now(); longest = Math.max(longest, now - last); last = now; }, 10);
  const spawn = (...a) => { const child = require('child_process').spawn(...a); group = child.pid; return child; };
  startServer({ args: [], env: {}, ...def }, { env: process.env, spawn, ...options }).then(({ why }) => {
    process.stdout.write(JSON.stringify({ why, took: performance.now() - from, longest, group }));
    if (then === 'throws') throw new Error('made up');
    process.exit(5);
  });
}
const ALONE = path.join(dir, 'alone.js');
fs.writeFileSync(ALONE, `(${alone})();\n`);

const ENV = { PATH: process.env.PATH, HOME: process.env.HOME, KEY: "the window's", ELECTRON_RUN_AS_NODE: '1',
  AW_SECRET_SOCKET_DIR: '/tmp/x', CLAUDE_PROJECT_DIR: '/git/another' };
const children = [];
const spawn = (command, args, options) => {
  const child = childProcess.spawn(command, args, options);
  children.push({ child, options });
  return child;
};
/** startServer in the repo; `options` are more of its own. */
const begin = (def, options = {}) => startServer({ args: [], env: {}, ...def }, { repo, env: ENV, spawn, ...options });
let runs = 0;
/** The server started: what startServer gives, and what it noted. */
function start(does, { words = '', env = {}, more = [], ...options } = {}) {
  const file = path.join(dir, `notes-${++runs}`);
  fs.writeFileSync(file, '');
  const notes = () => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { up: begin({ command: process.execPath, args: [SERVER, does, file, words, ...more], env }, options), notes,
    got: (method) => notes().filter((m) => m.method === method), pid: () => notes()[0]?.pid };
}
const why = async (does, options) => {
  const s = start(does, options), up = await s.up;
  assert.deepStrictEqual(Object.keys(up), ['why'], does);
  if (s.pid()) assert.ok(!isAlive(s.pid()), `${does}: it is gone once the why is there`);
  return up.why;
};
/** A command run by startServer in a process of its own, which is over then: what that said, and its exit code. */
function runAlone(def, options, then) {
  const what = JSON.stringify([require.resolve('../src/startServer'), def, { repo, ...options }, then]);
  const child = childProcess.spawn(process.execPath, ['--max-old-space-size=100', ALONE, what],
    { stdio: ['ignore', 'pipe', 'ignore'] });
  let said = '';
  child.stdout.on('data', (d) => { said += d; });
  return new Promise((resolve) => child.on('close', (code, signal) => {
    const its = said ? JSON.parse(said) : {};
    if (its.group) groups.add(its.group);
    resolve({ ...its, code: signal ?? code });
  }));
}
const names = (tools) => tools.map((t) => t.name);
const fails = async (p) => {
  const e = await p.then(() => null, (x) => x);
  assert.ok(e instanceof Error, 'an error');
  return e;
};

const open = new Set();
/** A server over HTTP; `then` may answer a message in place of the usual. */
async function serve(then = () => false) {
  const seen = [];
  const usual = (m, say) => {
    if (m.id === undefined) say(null, 202);
    else if (m.method === 'initialize') {
      say({ result: { protocolVersion: '2025-03-26', serverInfo: { name: 'acme-bugs' }, instructions: 'Finds one.' } });
    } else if (m.method === 'tools/list') {
      say({ result: m.params?.cursor ? { tools: [{ name: 't2', inputSchema: {} }] }
        : { tools: [{ name: 't1', inputSchema: {} }], nextCursor: 'b' } });
    } else say({ result: { content: [{ type: 'text', text: m.params.name }] } });
  };
  const s = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const m = body ? JSON.parse(body) : { method: req.method }, at = { ...m, headers: req.headers };
      seen.push(at);
      res.on('close', () => { at.isOver = true; });
      const say = (o, status = 200) => {
        res.writeHead(status, { 'Content-Type': 'application/json', 'Mcp-Session-Id': 's-1' });
        res.end(o && JSON.stringify({ jsonrpc: '2.0', id: m.id, ...o }));
      };
      if (!then(m, say)) usual(m, say);
    });
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  open.add(s);
  return { url: `http://127.0.0.1:${s.address().port}/mcp`, seen, methods: () => seen.map((m) => m.method) };
}
const HEADERS = { Authorization: 'Bearer ' + 'made-up-token-12345', 'X-Acme': 'a' };
const remote = (url, options = {}) => startServer({ url, headers: HEADERS }, { repo, env: ENV, ...options });
const SIGN_IN = "It asks for a sign-in, which isn't possible here.";

(async () => {
  // ---- a program

  // what it is started with, what it is asked, and what it says of itself
  {
    const s = start('answers', { env: { KEY: "the repo's" }, more: ['--port', '1'] }), up = await s.up;
    assert.deepStrictEqual([up.info, up.instructions, names(up.tools)],
      [{ name: 'acme-browser', version: '2.0' }, 'Opens pages.', ['open_page', 'close_page']]);
    assert.deepStrictEqual(up.tools[0], { name: 'open_page', inputSchema: { type: 'object' } });
    const [began, ...asked] = s.notes(), { child, options } = children.at(-1);
    assert.deepStrictEqual([began.cwd, began.args, began.project, began.key],
      [repo, ['', '--port', '1'], repo, "the repo's"]);
    for (const name of ['ELECTRON_RUN_AS_NODE', 'AW_SECRET_SOCKET_DIR']) assert.ok(!began.names.includes(name), name);
    assert.ok(began.names.includes('HOME') && options.windowsHide);
    const clientInfo = { name: 'agentic-works', version: '1' };
    assert.deepStrictEqual(asked.map((m) => [m.method, m.params]), [
      ['initialize', { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo }],
      ['notifications/initialized', undefined], ['tools/list', {}]]);
    assert.strictEqual(asked[1].id, undefined);

    // its calls: the result, also where the answers come in another order, and its own error
    assert.deepStrictEqual(await up.call({ name: 'open_page', arguments: { url: 'x' } }),
      { content: [{ type: 'text', text: 'open_page {"url":"x"}' }] });
    const both = await Promise.all([up.call({ name: 'hold' }), up.call({ name: 'open_page' })]);
    assert.deepStrictEqual(both.map((r) => r.content[0].text), ['hold undefined', 'open_page undefined']);
    const no = await fails(up.call({ name: 'refuse' }));
    assert.deepStrictEqual([no.code, no.message, no.data], [-32050, 'No page', { at: 'x' }]);
    // an error without its number or its words, and answers that are none
    for (const [n, message] of ['an error it says nothing about', 'it sent no answer that could be read',
      'it sent no answer that could be read'].entries()) {
      const e = await fails(up.call({ name: 'odd', arguments: { n } }));
      assert.deepStrictEqual([e.code, e.message], [-32603, message], String(n));
    }

    // one that is stopped is told to the server, and one that was stopped before isn't made
    const stop = new AbortController(), waits = fails(up.call({ name: 'wait' }, stop.signal));
    await until(() => s.got('tools/call').some((m) => m.params.name === 'wait'), 'the call');
    stop.abort();
    assert.deepStrictEqual([(await waits).message, (await waits).code], ['It was stopped.', undefined]);
    assert.strictEqual((await fails(up.call({ name: 'never' }, stop.signal))).message, 'It was stopped.');
    await up.call({ name: 'open_page' });
    const { id } = s.got('tools/call').find((m) => m.params.name === 'wait');
    assert.deepStrictEqual(s.got('notifications/cancelled').map((m) => m.params), [{ requestId: id }]);
    assert.ok(!s.got('tools/call').some((m) => m.params.name === 'never'));
    // one that was answered can't be stopped any more
    const late = new AbortController();
    await up.call({ name: 'open_page' }, late.signal);
    assert.strictEqual(getEventListeners(late.signal, 'abort').length, 0);
    // an error of its pipes costs nothing while it runs, nor does a later one of its own
    for (const of of [child, ...child.stdio]) of.emit('error', new Error('made up'));
    await up.call({ name: 'open_page' });

    // its end, also twice and with a call under way
    assert.strictEqual(up.isRunning(), true);
    const cut = fails(up.call({ name: 'wait' })), ends = up.close();
    assert.strictEqual(up.isRunning(), false);
    await Promise.all([ends, up.close()]);
    assert.ok(!isAlive(s.pid()));
    assert.strictEqual((await cut).message, 'It ended before it answered (SIGTERM).');
    // and never again, nor as this process ends: its number may be another program's by then
    const { kill } = process, sent = [];
    process.kill = (...a) => { sent.push(a); return true; };
    await up.close();
    atExit();
    process.kill = kill;
    assert.deepStrictEqual(sent, []);
  }

  // what it says of itself is of no use, pages of tools, tools that are none
  const its = ['open_page', 'close_page'];
  for (const [does, tools, lists = 1] of [['is odd', its], ['has two pages', its, 2], ['has an odd cursor', its],
    ['has no last page', Array(100).fill('t'), 100], ['has odd tools', ['open_page']], ['has no list', []],
    ['has an empty cursor', its], ['fills it', ['a']]]) {
    const s = start(does), up = await s.up;
    assert.deepStrictEqual(names(up.tools), tools, does);
    assert.strictEqual(s.got('tools/list').length, lists, does);
    if (does === 'is odd') assert.deepStrictEqual([up.info, up.instructions], [{}, '']);
    if (does === 'has two pages') {
      assert.deepStrictEqual(s.got('tools/list').map((m) => m.params), [{}, { cursor: 'page 2' }]);
    }
    await up.close();
  }
  // of what it says of itself and of its tools, only members that are of their kind: for one that isn't, Claude Code
  // takes nothing of a server. A tool goes with its schema, where that can't be put right
  {
    const up = await start('has odd members').up, object = { type: 'object' };
    assert.deepStrictEqual([up.info, up.instructions], [{ name: 'acme' }, '']);
    assert.deepStrictEqual(up.tools, [{ name: 'a', inputSchema: object },
      { name: 'b', title: 'B', description: 'Does b.', inputSchema: object,
        annotations: { readOnlyHint: true, idempotentHint: false, openWorldHint: true },
        outputSchema: { ...object, required: ['x'] }, _meta: { 'acme/x': [5] } },
      { name: 'c', inputSchema: { ...object, properties: { x: {} } } }, { name: 'd', inputSchema: object }]);
    await up.close();
    const long = await start('has a long name').up;
    assert.deepStrictEqual(long.info, { version: '1' });
    await long.close();
  }
  // 2 MB of instructions and tools, as JSON: the tools that fit, and no further page is asked for once one doesn't
  for (const [does, words, last, lists, said] of [['has many tools', '', 't7-2', 7, 12],
    ['has many tools', 'x', 't2-3', 2, 12], ['says much, has many tools', '', 't4-1', 4, 1e6]]) {
    const s = start(does, { words }), up = await s.up;
    const all = Array.from({ length: lists * 3 }, (_, i) => `t${Math.floor(i / 3) + 1}-${(i % 3) + 1}`);
    assert.deepStrictEqual(names(up.tools), all.filter((name) => name <= last && !(words && name === 't2-2')), does);
    assert.deepStrictEqual([up.instructions.length, s.got('tools/list').length], [said, lists], does);
    assert.ok(Buffer.byteLength(JSON.stringify([up.instructions, up.tools])) <= 2 * 1024 * 1024, does);
    await up.close();
  }
  {
    const up = await start('says too much').up;
    assert.deepStrictEqual([up.instructions, names(up.tools)], ['', its]);
    await up.close();
  }

  // a banner before its first answer, and requests of its own
  {
    const banner = await start('has a banner').up;
    assert.deepStrictEqual(names(banner.tools), ['open_page', 'close_page']);
    await banner.close();
    // those whose id is none have no answer, and the server stays
    const s = start('asks'), up = await s.up, answers = () => s.notes().filter((m) => !m.method && !m.pid);
    await until(() => answers().length >= 2, 'both answers');
    await up.call({ name: 'open_page' });
    assert.deepStrictEqual(answers().map((m) => [m.id, m.result, m.error?.code]),
      [['p', {}, undefined], [0, undefined, -32601]]);
    await up.close();
  }

  // a list that changes: asked for again, once for many changes, and a second after the last time at the earliest
  await Promise.all([async () => {
    const s = start('answers'), up = await s.up, lists = [];
    await up.call({ name: 'change', arguments: { names: ['a'] } });      // nobody listens yet
    await until(() => names(up.tools).at(-1) === 'a', 'the new list');
    up.onList((tools) => lists.push(names(tools).slice(2)));
    const asked = s.got('tools/list').length, many = Array.from({ length: 50 }, (_, i) => `t${i}`);
    await up.call({ name: 'change', arguments: { names: many } });
    await until(() => lists.at(-1)?.length === 51, 'the last list');
    assert.deepStrictEqual(names(up.tools).slice(2), ['a', ...many]);
    assert.ok(s.got('tools/list').length - asked <= 2, 'not once for each');
    await up.close();
  }, async () => {
    // it changes while it is asked for, at the start and once more after it
    const other = await start('changes meanwhile').up;
    assert.deepStrictEqual(names(other.tools), its);
    await until(() => other.tools.length === 4, 'the last list');
    await other.close();
  }, async () => {
    // a list that can't be had leaves the old one
    const once = start('lists once'), stays = await once.up;
    await stays.call({ name: 'change', arguments: { names: ['a'] } });
    await until(() => once.got('tools/list').length === 2, 'the second list');
    await stays.call({ name: 'open_page' });
    assert.strictEqual(stays.tools.length, 2);
    await stays.close();
  }, ...['always changes', 'always changes, lists once'].map((does) => async () => {
    // one that says so with each list, whether it can be had or not
    const s = start(does), up = await s.up, told = [];
    up.onList(() => told.push(1));
    await until(() => s.got('tools/list').length >= 3, 'the third list');
    const times = s.got('tools/list').map((m) => m.at);
    for (const [i, at] of times.slice(1).entries()) assert.ok(at - times[i] > 900, `${does}: ${times}`);
    await up.close();
    assert.strictEqual(told.length > 0, does === 'always changes');
  })].map((f) => f()));

  // it ends by itself in a call: why, with its last words; and an answer that was its last word, without a line end
  {
    const up = await start('answers').up, other = fails(up.call({ name: 'wait' }));
    const { message, code } = await fails(up.call({ name: 'end' }));
    assert.strictEqual(message, 'It ended before it answered (exit code 3). It said: Out of pages');
    assert.deepStrictEqual([code, (await other).message], [undefined, message]);
    assert.strictEqual(up.isRunning(), false);
    assert.strictEqual((await fails(up.call({ name: 'open_page' }))).message, message);
    // its output is held up here until it has ended: what it wrote before is read all the same
    const last = await start('answers').up, { stdout } = children.at(-1).child;
    await sleep(50);
    stdout.pause();
    assert.strictEqual((await last.call({ name: 'last' })).content[0].text, 'last undefined');
    await until(() => !last.isRunning(), 'its end');
    // also one of 5 MB
    const long = await start('answers').up;
    assert.strictEqual((await long.call({ name: 'last', arguments: { n: 5e6 } })).text.length, 5e6);
    await until(() => !long.isRunning(), 'its end');
  }

  // ---- why one didn't start

  assert.deepStrictEqual(await begin({ command: 'no-such-program' }),
    { why: "It can't be started: no-such-program isn't there." });
  assert.deepStrictEqual(await begin({ command: SERVER }), { why: "It can't be started: EACCES." });
  assert.deepStrictEqual(await begin({ command: 'x', args: ['\0'] }),
    { why: "It can't be started: ERR_INVALID_ARG_VALUE." });
  assert.deepStrictEqual(await begin({ command: '/opt/made-up-place\n/x' }, { secrets: ['made-up-place'] }),
    { why: "It can't be started: /opt/\u2026 /x isn't there." });

  assert.strictEqual(await why('ends'), 'It ended before it answered (exit code 4).');
  assert.strictEqual(await why('is killed'), 'It ended before it answered (SIGKILL).');
  assert.strictEqual(await why('says no', { words: 'KEY.\r\n' }), 'It said no: No KEY. It said: KEY.');
  assert.strictEqual(await why('lists nothing'), 'It said no: an error it says nothing about.');

  // its last line that has something in it: also one without an end, without colours, with a visible sign for each that
  // doesn't show, such as one that turns a line around, and not a value that it was given
  const xs = (n) => 'x'.repeat(n);
  for (const [words, said] of [['one\ntwo\n\n \n', 'two'], ['one\ntwo: ', 'two:'], ['10%\r20%\r', '20%'],
    ['up \u202eto\u200b date\n', 'up \ufffdto\ufffd date'], ['key \u2066made-up-key-1', 'key \ufffd\u2026'],
    ['one\n\x1b[31mtwo\x1b[0m\x07\n\x1b[0m\n', 'two'], [xs(300), xs(200)], [xs(199) + '\u{1f50d}', xs(199) + '\ufffd'],
    ['no made-up-key-1 in\tmade-up  key-2\n', 'no \u2026 in \u2026'], ['mad\x1b[1me-up-key-1', '\u2026'],
    [xs(195) + 'made-up-key-1', xs(195) + '\u2026']]) {
    assert.strictEqual(await why('ends', { words, secrets: ['made-up-key-1', 'made-up  key-2', ''] }),
      `It ended before it answered (exit code 4). It said: ${said}`, JSON.stringify(words));
  }
  assert.strictEqual(await why('says no', { words: 'made-up-key-1', secrets: ['made-up-key-1'] }),
    'It said no: No \u2026. It said: \u2026');
  // of a value with several lines each is hidden by itself too, also where the ends of its lines are written out, as in
  // the JSON of a key's file, or in JSON that has such JSON as a text. A short one shows, as every short value does
  const LINES = ['a b c d e f', 'made-up-line-2', 'short', 'made-up-line-4'];
  for (const end of ['\n', '\r\n', '\\n', '\\r\\n', '\\\\n']) {
    const value = LINES.join(end), hidden = '\u2026 \u2026, \u2026, short, \u2026';
    assert.strictEqual(await why('says no', { words: `${value} ${LINES.join(', ')}`, secrets: [value] }),
      `It said no: No ${hidden}. It said: ${hidden}`, JSON.stringify(end));
  }
  // of a long message only the first 4 KB are looked at, as each value takes its time. What such a value may begin with
  // isn't told at the end of them: it goes on behind the cut, and isn't found then
  for (const [size, times, told] of [[100, 50, 40], [3000, 2, 1]]) {
    assert.strictEqual(await why('says no', { words: `${xs(size)} `.repeat(times), secrets: [xs(size)] }),
      `It said no: No ${Array(told).fill('\u2026').join(' ')}.`, String(size));
  }
  // wherever in it the cut is: in a long word, which is hidden by itself too, but isn't what its value begins with; in
  // a line of a value, whose first letter is the last one before it; and in a phrase, whose words are too short to be
  // hidden by themselves, beside values that begin as it goes on
  const saysNo = (message, secrets) => begin({ command: 'sh', args: ['-c', 'read -r _; printf "%s\\n" "$0"',
    JSON.stringify({ id: 1, error: { message } })] }, { secrets });
  for (const [its, ...secrets] of [['made-up-word', 'a made-up-word'], ['one two six', 'a key\none two six\n'],
    ['correct  horse\nbattery staple', 'horse battery', 'correct horse battery staple', 'horse']]) {
    const cuts = Array.from({ length: its.length + 1 }, (_, n) => `No${' '.repeat(4094 - n)}${its} is wrong`);
    const ups = await Promise.all(cuts.map((message) => saysNo(message, secrets)));
    assert.deepStrictEqual(ups.map((up) => up.why), cuts.map(() => 'It said no: No \u2026.'), its);
  }
  // only the last 4 KB are kept, and a line without its start isn't told: it may begin in the midst of such a value
  assert.strictEqual(await why('ends', { words: `one\n${xs(5000)}` }), 'It ended before it answered (exit code 4).');
  assert.strictEqual(await why('ends', { words: `${xs(5000)}\ntwo${xs(3000)}` }),
    `It ended before it answered (exit code 4). It said: two${xs(197)}`);

  // the time is up: after 200 ms, and longer where the server has to have done something by then: that one is a shell,
  // which starts at once on a busy computer too
  assert.strictEqual(await why('says nothing', { ms: 200 }), "It didn't answer within 0.2 seconds.");
  const shell = (script) => begin({ command: 'sh', args: ['-c', `${script}; exec sleep 60`] }, { ms: 2000 });
  const ELSE = "It writes something else than an MCP server's answers.", LATE = "It didn't answer within 2 seconds.";
  const all = await Promise.all(['echo Acme', 'echo; echo \'{"level":30}\'', 'echo', 'echo Listening >&2'].map(shell));
  assert.deepStrictEqual(all.map((up) => up.why), [ELSE, ELSE, LATE, `${LATE} It said: Listening`]);
  // one that writes a banner and answers isn't one that writes something else
  assert.strictEqual(await why('has a banner, has no list yet', { ms: 2000 }), LATE);
  // as long as Claude Code waits, where no limit is given; and nothing stays on the signal that would stop it
  {
    const { setTimeout: set, clearTimeout: clear } = global, { signal } = new AbortController();
    const waits = [], cleared = [];
    global.setTimeout = (f, ms, ...a) => { const timer = set(f, ms, ...a); waits.push([ms, timer]); return timer; };
    global.clearTimeout = (timer) => { cleared.push(timer); clear(timer); };
    const up = await start('answers', { signal }).up;
    Object.assign(global, { setTimeout: set, clearTimeout: clear });
    assert.deepStrictEqual(waits.map(([ms]) => ms), [30000]);
    assert.ok(cleared.includes(waits[0][1]), 'and it is over with the start');
    assert.strictEqual(getEventListeners(signal, 'abort').length, 0);
    await up.close();
  }

  // ---- its end

  // what it started goes with it; and one that doesn't heed SIGTERM
  for (const does of ['starts another', 'stubborn']) {
    const s = start(does), up = await s.up, [{ pid, other }] = s.notes();
    if (other) await until(() => s.notes().some((n) => n.isThere), 'the other');
    const from = Date.now();
    await up.close();
    for (const p of [pid, other]) if (p) await isGone(p);
    assert.ok(Date.now() - from < 1000, `${does}: ${Date.now() - from} ms`);
    // each of the group is told, and has the time to leave in its own way
    if (other) assert.ok(s.notes().some((n) => n.isTold), 'the other is told too');
  }
  // one that leaves in its own way, once its input has ended and it was told to, has the time for it
  {
    const s = start('is tidy'), up = await s.up;
    await up.close();
    assert.ok(s.notes().at(-1).isTidy);
  }
  // it ends by itself: what it started goes too. One that isn't in its group may stay, and holds its output open
  for (const does of ['starts another', 'leaves another']) {
    const s = start(does), up = await s.up, { other } = s.notes()[0];
    try {
      assert.match((await fails(up.call({ name: 'end' }))).message, /^It ended before it answered \(exit code 3\)/);
      if (does === 'starts another') await isGone(other); else assert.ok(isAlive(other));
    } finally { if (isAlive(other)) process.kill(other, 'SIGKILL'); }
  }
  // stopped during its start, before it and in the same moment; and once it runs, that signal is none for it
  {
    const stop = new AbortController(), s = start('stubborn, says nothing', { signal: stop.signal });
    const STOPPED = { why: 'It was stopped.' };
    await until(() => s.got('initialize').length, 'its start');
    stop.abort();
    assert.deepStrictEqual(await s.up, STOPPED);
    await isGone(s.pid());      // SIGKILL was sent by then
    const count = children.length;
    assert.deepStrictEqual(await start('answers', { signal: stop.signal }).up, STOPPED);
    assert.strictEqual(children.length, count, 'nothing is started');
    const soon = new AbortController(), { up } = start('answers', { signal: soon.signal }), { child } = children.at(-1);
    soon.abort();
    assert.deepStrictEqual(await up, STOPPED);
    await until(() => child.signalCode || child.exitCode !== null, 'its end');
    const later = new AbortController(), runs = await start('answers', { signal: later.signal }).up;
    later.abort();
    await runs.call({ name: 'open_page' });
    await runs.close();
  }
  // whatever ends this process, an error of ours too, nothing of a server outlives it
  for (const [then, code] of [['throws', 1], ['exits', 5]]) {
    const file = path.join(dir, `notes-${then}`), def = { command: process.execPath, args: [SERVER, 'stubborn', file] };
    const run = await runAlone(def, {}, then);
    assert.deepStrictEqual([run.why, run.code], [undefined, code], then);
    await isGone(-run.group);
  }

  // ---- one that writes too much. Each time this process has time for others meanwhile and needs little memory, and
  // nothing of the server is left once the why is there, also where it passes over SIGTERM

  const MUCH = 'It writes more than can be read here.', always = (line) => `trap '' TERM; exec yes '${line}'`;
  await Promise.all([['yes', ELSE], [always(''), ELSE], [always('{'), ELSE], ["yes | tr -d '\\n'", MUCH],
    ["yes | tr -d '\\n' >&2", LATE, 2000], [always('{"jsonrpc":"2.0","id":1,"method":"ping"}'), MUCH],
  ].map(async ([script, said, ms = 20000]) => {
    const run = await runAlone({ command: 'sh', args: ['-c', script] }, { ms });
    assert.deepStrictEqual([run.why, run.code], [said, 5], script);
    assert.ok(run.took < 15000 && run.longest < 1000, `${script}: ${run.took} ms, ${run.longest} ms without a break`);
    await isGone(-run.group);
  }));
  // of what it writes only a small part is looked at in one turn of the loop: the most work is in short lines that look
  // like a message and are none, which are parsed for nothing, so those are counted
  {
    const { parse } = JSON;
    let count = 0, most = 0, isOver = false;
    JSON.parse = (...a) => { count++; return parse(...a); };
    const turn = () => { most = Math.max(most, count); count = 0; if (!isOver) setImmediate(turn); };
    turn();
    const up = await begin({ command: 'sh', args: ['-c', always('{x}')] }, { ms: 500 });
    isOver = true;
    JSON.parse = parse;
    assert.strictEqual(up.why, ELSE);
    assert.ok(most > 0 && most < 5000, `${most} in one turn`);
  }
  // one that asks and asks: what counts are the answers that wait one after the other
  {
    const s = start('answers'), up = await s.up, { stdin } = children.at(-1).child, { write } = stdin;
    let isTaken;
    stdin.write = (text) => { write.call(stdin, text); return isTaken; };
    const ping = (n, taken) => { isTaken = taken; return up.call({ name: 'ping', arguments: { n } }); };
    for (const [n, taken] of [[60, false], [1, true], [60, false], [40, false]]) await ping(n, taken);
    assert.strictEqual((await fails(ping(1, false))).message, MUCH);
    await up.close();
    await isGone(s.pid());
  }
  // once it runs, too: 20 MB that are no message since the last one, and a message of more than 20 MB
  for (const [name, last, message] of [['chat', 25e6, ELSE], ['long', 22e6, MUCH]]) {
    const s = start('answers'), up = await s.up;
    for (const n of [15e6, 15e6]) await up.call({ name, arguments: { n } });
    const { code, message: said } = await fails(up.call({ name, arguments: { n: last } }));
    assert.deepStrictEqual([said, code, up.isRunning()], [message, undefined, false], name);
    assert.strictEqual((await fails(up.call({ name }))).message, message);
    await up.close();
    await isGone(s.pid());
  }
  // once its end begins nothing more of it is read
  {
    const up = await start('stubborn').up, { stdout } = children.at(-1).child;
    await up.call({ name: 'flood' });
    await until(() => stdout.bytesRead > 5e5, 'the flood');
    const were = stdout.bytesRead;
    await up.close();
    assert.ok(stdout.bytesRead - were < 3e5, `${stdout.bytesRead - were} bytes`);
  }
  // one that was given up says why from then on, also once its program has ended
  {
    const up = await start('answers').up, { child } = children.at(-1);
    const over = new Promise((resolve) => child.on('close', resolve));
    const first = await fails(up.call({ name: 'long', arguments: { n: 21e6 } }));
    await over;
    assert.deepStrictEqual([first.message, (await fails(up.call({ name: 'open_page' }))).message], [MUCH, MUCH]);
    await up.close();
  }
  // and where what it writes can't be handled for a reason that nobody thought of
  {
    const s = start('answers'), up = await s.up, { stdin } = children.at(-1).child, { write } = stdin;
    stdin.write = (text) => {
      if (text.includes('"result"')) throw new Error('made up');
      return write.call(stdin, text);
    };
    assert.strictEqual((await fails(up.call({ name: 'ping', arguments: { n: 1 } }))).message, ELSE);
    await up.close();
    await isGone(s.pid());
  }

  // ---- an address

  {
    const s = await serve(), up = await remote(s.url);
    assert.deepStrictEqual([up.info, up.instructions, names(up.tools), up.isRunning()],
      [{ name: 'acme-bugs' }, 'Finds one.', ['t1', 't2'], true]);
    assert.deepStrictEqual(await up.call({ name: 't1' }), { content: [{ type: 'text', text: 't1' }] });
    assert.deepStrictEqual(s.methods(),
      ['initialize', 'notifications/initialized', 'tools/list', 'tools/list', 'tools/call']);
    for (const { headers } of s.seen) {
      assert.deepStrictEqual([headers.authorization, headers['x-acme']], [HEADERS.Authorization, 'a']);
    }
    up.onList(() => {});
    await Promise.all([up.close(), up.close()]);
    assert.deepStrictEqual([up.isRunning(), s.methods().at(-1), s.seen.length], [false, 'DELETE', 6]);
    assert.strictEqual((await fails(up.call({ name: 't1' }))).message, 'It was stopped.');
    assert.strictEqual(s.seen.length, 6, "it isn't opened again");
  }
  // why it didn't start
  {
    const isList = (m) => m.method === 'tools/list', says = (say, ...a) => { say(...a); return true; };
    for (const [then, said] of [
      [(m, say) => says(say, null, 401), SIGN_IN], [(m, say) => isList(m) && says(say, null, 403), SIGN_IN],
      [(m, say) => says(say, { error: { code: 1, message: 'No made-up-key-1' } }), 'It said no: No \u2026.'],
      [() => true, "It didn't answer within 0.2 seconds."], [isList, LATE]]) {
      const ms = Number(/ ([\d.]+) seconds/.exec(said)?.[1] ?? 30) * 1000;
      assert.deepStrictEqual(await remote((await serve(then)).url, { ms, secrets: ['made-up-key-1'] }), { why: said });
    }
    // the words that say why it can't be reached; and McpHttp's own limit comes after that of the start
    const { timeout } = AbortSignal, limits = [];
    AbortSignal.timeout = (ms) => { limits.push(ms); return timeout.call(AbortSignal, ms); };
    const fetch = async () => { throw new Error('no way to\nmade-up-host'); };
    assert.deepStrictEqual(await remote('https://mcp.acme.example/x', { secrets: ['made-up-host'], fetch }),
      { why: "It can't be reached: no way to \u2026." });
    AbortSignal.timeout = timeout;
    assert.ok(limits[0] > 30000, String(limits));
    const stop = new AbortController(), s = await serve(() => true), up = remote(s.url, { signal: stop.signal });
    await until(() => s.seen.length, 'the start');
    stop.abort();
    assert.deepStrictEqual(await up, { why: 'It was stopped.' });
    assert.deepStrictEqual(await remote(s.url, { signal: stop.signal }), { why: 'It was stopped.' });
    assert.strictEqual(s.seen.length, 1);
  }
  // its calls: its own error, a sign-in that has run out, one that is stopped, and the end during one
  {
    let how;
    const s = await serve((m, say) => m.method === 'tools/call' && (how(say), true)), up = await remote(s.url);
    how = (say) => say({ error: { code: -32050, message: 'No ticket' } });
    const no = await fails(up.call({ name: 'x' }));
    assert.deepStrictEqual([no.message, Number.isInteger(no.code)], ['No ticket', true]);
    how = (say) => say(null, 401);
    const out = await fails(up.call({ name: 'x' }));
    assert.deepStrictEqual([out.message, out.code], [SIGN_IN, undefined]);
    how = () => {};
    for (const end of [(stop) => stop.abort(), () => up.close()]) {
      const stop = new AbortController(), before = s.seen.length, call = fails(up.call({ name: 'x' }, stop.signal));
      await until(() => s.seen.length > before, 'the call');
      end(stop);
      const { message, code } = await call;
      assert.deepStrictEqual([message, code], ['It was stopped.', undefined]);
      await until(() => s.seen[before].isOver, 'its end at the server');
    }
  }
  // one that doesn't answer to the end isn't waited for
  {
    const up = await remote((await serve((m) => m.method === 'DELETE')).url), from = Date.now();
    await up.close();
    assert.ok(Date.now() - from < 900, `${Date.now() - from} ms`);
  }

  assert.strictEqual(groups.size, 0, 'each group was seen to end');
  console.log('STARTSERVER OK');
  process.exitCode = 0;
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => {
  // none is left running, whatever failed
  for (const { child: c } of children) if (c.pid && c.exitCode === null && c.signalCode === null) groups.add(c.pid);
  for (const group of groups) if (isAlive(-group)) process.kill(-group, 'SIGKILL');
  for (const s of open) { s.closeAllConnections(); s.close(); }
});
