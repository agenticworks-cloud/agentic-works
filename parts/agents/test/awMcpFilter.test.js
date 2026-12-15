'use strict';
// aw-mcp-filter (bin/aw-mcp-filter.js, note 124): the program a client starts in a server's place, here in front of
// the stand-in server (test/fixtures/stdioServer.js). An answer hidden by a window, by none, past a window from before
// that answers {}; a call refused; what the server sends that isn't JSON; answers out of order; the server's exit, its
// signals, its environment, one that can't start; a line the relay can't check; a client that stops reading; the
// arguments. Then main in-process, with a stand-in for the server it spawns: the 5 s a server has once the client's
// input ends, and the holder. The values are joined from pieces, and nothing of the real home is used.
// a run that stops before it prints 'awMcpFilter tests passed' fails
process.exitCode = 1;
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const { PassThrough, Writable } = require('stream');
const { main } = require('../bin/aw-mcp-filter');
const { createHeldValues, startSecretServer, handleOf } = require('../src/secretServer');
const { request } = require('../src/secretWindows');
const { readProc } = require('../src/agentCommand');
const { answerNotice, refusedCall } = require('../src/mcpAnswers');
const { text } = require('../src/toolSecrets');
const { shortTmp } = require('./shortTmp');

const j = (...p) => p.join('');
const K = j('AKIA', 'IOSFODNN7', 'EXAMPLE');
const S = j('Mn3xQ8vL', 'p2Ws7ZkT', 'b9YcR4hJ', 'f6GdE1uA');               // random-looking: hidden beside K
const S2 = j('Zq8vL2nW', 'r5Tx9KpB', '3mYc7HdF', 'j6Gs4QeA', '1uVo0XiN');  // random-looking too, as an id's value: kept
const ANSWER = `key ${K}\nand ${S}\n| id: ${S2}`;
const PH = (n) => '[secret ' + 'hidden: ' + n + ']';
const PHH = (n, h) => '[secret ' + 'hidden: ' + n + ', handle ' + h + ']';
const ALONE = `key ${PH('AWS access key')}\nand ${PH('Random-looking string')}\n| id: ${S2}`;   // as the filter hides it alone
const USAGE = 'aw-mcp-filter: usage: aw-mcp-filter --name <name> -- <command> [<args>…]\n';
const BIN = path.join(__dirname, '..', 'bin', 'aw-mcp-filter.js');
const STANDIN = path.join(__dirname, 'fixtures', 'stdioServer.js');
const SHIM = '/g/aw-secret';   // aw-secret's path, as the windows here give it to their notice

const made = [];
// short, as a socket's path must be, whatever TMPDIR is (shortTmp.js)
const tmp = (prefix) => { const d = shortTmp(prefix); made.push(d); return d; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (pred, what) => {
  for (let i = 0; i < 2000; i++) { const v = pred(); if (v) return v; await sleep(5); }
  throw new Error('timed out waiting for ' + what);
};
/** What p settles with, or a failure after 10 s: a program that doesn't end fails the test rather than hold it. */
const inTime = (p, what) => {
  let t;
  const late = new Promise((_, fail) => { t = setTimeout(() => fail(new Error('timed out waiting for ' + what)), 10000); });
  return Promise.race([p, late]).finally(() => clearTimeout(t));
};

const home = tmp('aw-home-');   // the filter's home: nothing of the real one
/** The filter's environment, made here: its sockets' folder, the window it runs in, a home of its own, and more. */
const envOf = (dir, more = {}) => ({ PATH: process.env.PATH, HOME: home, AW_SECRET_SOCKET_DIR: dir, AW_SECRET_WINDOW: '4242', STANDIN_ANSWER: ANSWER, ...more });

const running = [];
/**
 * A program run by this Node as a client runs a server: send writes it a message (or a line as it is), lines are those
 * it wrote, err its stderr, answer(id) waits for the message with that id, exit waits for its end (its code and
 * signal), and end closes its input, then waits for its end.
 */
function run(args, env) {
  const child = spawn(process.execPath, args, { env, stdio: ['pipe', 'pipe', 'pipe'] });
  const p = { child, lines: [], err: '' };
  running.push(p);
  let buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buf += d;
    for (let nl = buf.indexOf('\n'); nl >= 0; nl = buf.indexOf('\n')) { p.lines.push(buf.slice(0, nl)); buf = buf.slice(nl + 1); }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d) => { p.err += d; });
  child.stdin.on('error', () => {});   // written to after it has gone
  const exited = new Promise((resolve) => child.on('close', (code, signal) => resolve({ code, signal })));
  p.send = (msg) => child.stdin.write((typeof msg === 'string' ? msg : JSON.stringify(msg)) + '\n');
  p.messages = () => p.lines.map((l) => JSON.parse(l));
  p.answer = (id) => until(() => p.messages().find((m) => m.id === id), `the answer to ${id}`);
  p.exit = () => inTime(exited, 'its end');
  p.end = () => { child.stdin.end(); return p.exit(); };
  return p;
}
const filter = (env, args = ['--name', 'ms365', '--', process.execPath, STANDIN]) => run([BIN, ...args], env);

const rpc = (o) => ({ jsonrpc: '2.0', ...o });
const call = (id, tool = 'list-chat-messages', args = { chatId: 'c1' }) => rpc({ id, method: 'tools/call', params: { name: tool, arguments: args } });
/** The client's start: initialize, its answer, and the notification after it. */
async function begin(p) {
  p.send(rpc({ id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } }));
  await p.answer(0);
  p.send(rpc({ method: 'notifications/initialized' }));
}
const textsOf = (m) => m.result.content.map((b) => b.text);

const key = crypto.randomBytes(32);
const hiding = { exceptions: () => ({}), handleOf: (v) => handleOf(key, v), shim: SHIM };
const servers = [];
/** A window on <dir>/window-<pid>.sock: with o.hiding, one that hides for a filter; else one from before, whose answer
 *  to a hide is {}. */
async function openWindow(dir, pid, o = {}) {
  const held = createHeldValues();
  const s = await startSecretServer({ dir, held, ask: () => false, pid, ...o });
  servers.push(s);
  return { ...s, held };
}

/**
 * A stand-in for the server main spawns, in-process: its two pipes, what it was sent, whether its input has ended, the
 * signals sent to it. exit ends its output, then it closes with the code or the signal; kill exits it with the signal.
 */
function fakeServer() {
  const s = Object.assign(new EventEmitter(), { pid: 4321, stdin: new PassThrough(), stdout: new PassThrough(), got: '', ended: false, kills: [] });
  s.stdin.on('data', (d) => { s.got += d; });
  s.stdin.on('end', () => { s.ended = true; });
  s.exit = (code, signal) => { s.stdout.end(); setImmediate(() => s.emit('close', code, signal)); };
  s.kill = (sig) => { s.kills.push(sig); s.exit(null, sig); return true; };
  return s;
}
/** A stream that keeps what is written to it. */
function collect() {
  const w = new Writable({ write(chunk, _enc, cb) { w.text += chunk; cb(); } });
  w.text = '';
  return w;
}
const SIGNALS = ['SIGTERM', 'SIGINT', 'SIGHUP'];

(async () => {
  try {
    // ---- the stand-in alone, nothing in front: K and S as they were sent, and each line it is sent in its log
    {
      const log = path.join(tmp('aw-log-'), 'got');
      const s = run([STANDIN], { STANDIN_ANSWER: ANSWER, STANDIN_STRUCTURED: JSON.stringify({ n: 1 }), STANDIN_LOG: log });
      await begin(s);
      s.send(rpc({ id: 1, method: 'tools/list' }));
      s.send(call(2));
      assert.deepStrictEqual(s.messages()[0].result.capabilities, { tools: {} });
      assert.deepStrictEqual((await s.answer(1)).result.tools.map((t) => t.name), ['list-chat-messages']);
      assert.deepStrictEqual((await s.answer(2)).result, { content: [{ type: 'text', text: ANSWER }], structuredContent: { n: 1 } });
      assert.deepStrictEqual(await s.end(), { code: 0, signal: null });
      assert.deepStrictEqual(fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l).method),
        ['initialize', 'notifications/initialized', 'tools/list', 'tools/call']);
    }

    // ---- with a window: the window AW_SECRET_WINDOW names hides the answer, the notice first, naming aw-secret; K and
    // S have handles it holds, the id stays, in the text and in structuredContent; held for the filter's process, which
    // the window then takes as standing in front of ms365 for the session Claude Code gave it, while it runs, and as
    // started by the Claude Code that started it, here this process (Ruling 41's fix): asked as a terminal's hook names
    // it (its pid) or as a tab does (the id it gave the filter, and its own parent)
    {
      const dir = path.join(tmp('aw-sock-'), 'w');
      const w = await openWindow(dir, 4242, { hiding });
      const TAB = j('6e1d9b3a', '0f7c4a28', 'd5b2e9c1', '84a3f60b');   // the id a tab gave its Claude Code, made up
      const isOn = (session, asker = { agent: process.pid }) => request(w.path, { op: 'filteredFor', name: 'ms365', session, ...asker });
      const f = filter(envOf(dir, { CLAUDE_CODE_SESSION_ID: 'sess-9', AW_SECRET_TAB: TAB, STANDIN_STRUCTURED: JSON.stringify({ messages: [{ id: S2, body: 'key ' + K }] }) }));
      await begin(f);
      assert.deepStrictEqual(await isOn('sess-9'), { filtered: false }, 'nothing hidden yet');
      f.send(call(1));
      const a = await f.answer(1);
      const [notice, said] = textsOf(a);
      assert.strictEqual(notice, answerNotice({ shim: SHIM }));
      const m = /^key \[secret hidden: AWS access key, handle ([a-z2-7]{6})\]\nand \[secret hidden: Random-looking string, handle ([a-z2-7]{6})\]\n\| id: (\w+)$/.exec(said);
      assert.ok(m, said);
      assert.strictEqual(m[3], S2, 'the id stays');
      assert.strictEqual(w.held.byHandle(m[1]).value, K);
      assert.strictEqual(w.held.byHandle(m[2]).value, S);
      assert.deepStrictEqual(a.result.structuredContent, { messages: [{ id: S2, body: 'key ' + PHH('AWS access key', m[1]) }] });
      assert.ok(f.lines.every((l) => !l.includes(K) && !l.includes(S)), 'neither K nor S reached the client');
      assert.deepStrictEqual(w.held.keys(), [`filter:${f.child.pid}:${readProc(f.child.pid).start}`]);
      assert.deepStrictEqual([await isOn('sess-9'), await isOn('sess-8')], [{ filtered: true }, { filtered: false }]);
      assert.deepStrictEqual([await isOn('sess-9', { tab: TAB, window: process.ppid }), await isOn('sess-9', { agent: process.ppid }),
        await isOn('sess-9', { tab: TAB, window: process.pid })], [{ filtered: true }, { filtered: false }, { filtered: false }],
      'its Claude Code by its tab, not another pid or window');
      // the client goes: the server's input ends, and the filter ends with the server, at once, with its code
      const t0 = Date.now();
      assert.deepStrictEqual(await f.end(), { code: 0, signal: null });
      assert.ok(Date.now() - t0 < 2000, `ended ${Date.now() - t0} ms after its input`);
      assert.strictEqual(f.err, '');
      // ---- the filter has exited: what the window held for it stays until a request names it (or the 60 s sweep):
      // the check's filteredFor request for its session is a no, and drops it
      assert.deepStrictEqual(await request(w.path, { op: 'any' }), { any: true }, 'held until a request names it');
      assert.deepStrictEqual(await isOn('sess-9'), { filtered: false }, 'the filter has gone');
      assert.deepStrictEqual(await request(w.path, { op: 'any' }), { any: false });
      assert.strictEqual(w.held.byHandle(m[1]), null);
    }

    // ---- no window (an empty folder): no handles, and the notice saying why
    {
      const f = filter(envOf(tmp('aw-none-')));
      await begin(f);
      f.send(call(1));
      assert.deepStrictEqual(textsOf(await f.answer(1)), [answerNotice({ shim: null }), ALONE]);
      assert.deepStrictEqual(await f.end(), { code: 0, signal: null });
    }

    // ---- a window from before, answering {}, under AW_SECRET_WINDOW: the handle comes from the one beside it that
    // hides; with the {} one alone, no handles
    {
      const dir = path.join(tmp('aw-old-'), 'w');
      const old = await openWindow(dir, 4243);
      const real = await openWindow(dir, 4242, { hiding });
      const f = filter(envOf(dir, { AW_SECRET_WINDOW: '4243' }));
      await begin(f);
      f.send(call(1));
      const h = /AWS access key, handle ([a-z2-7]{6})/.exec(textsOf(await f.answer(1))[1])[1];
      assert.strictEqual(real.held.byHandle(h).value, K);
      assert.deepStrictEqual(old.held.keys(), []);
      await f.end();
      const dir2 = path.join(tmp('aw-old-'), 'w');
      await openWindow(dir2, 4243);
      const g = filter(envOf(dir2, { AW_SECRET_WINDOW: '4243' }));
      await begin(g);
      g.send(call(1));
      assert.deepStrictEqual(textsOf(await g.answer(1)), [answerNotice({ shim: null }), ALONE]);
      await g.end();
    }

    // ---- a call that would write a placeholder is refused, and never reaches the server
    {
      const log = path.join(tmp('aw-log-'), 'got');
      const f = filter(envOf(tmp('aw-none-'), { STANDIN_LOG: log }));
      await begin(f);
      f.send(call(1, 'send-chat-message', { chatId: 'c1', content: 'see ' + PHH('AWS access key', 'abcdef') }));
      f.send(rpc({ id: 2, method: 'tools/list' }));
      assert.deepStrictEqual(await f.answer(1), refusedCall(1, text.placeholderSendDeny({})));
      await f.answer(2);
      assert.deepStrictEqual(fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l).method),
        ['initialize', 'notifications/initialized', 'tools/list'], 'no tools/call');
      await f.end();
    }

    // ---- garbage-first: the server's line that isn't JSON is not on stdout; stderr says it was dropped
    {
      const f = filter(envOf(tmp('aw-none-'), { STANDIN_MODE: 'garbage-first' }));
      await begin(f);
      f.send(call(1));
      assert.deepStrictEqual(textsOf(await f.answer(1)), [answerNotice({ shim: null }), ALONE]);
      await f.end();
      assert.deepStrictEqual(f.messages().map((m) => m.id), [0, 1], 'only the answers, each a JSON line');
      assert.strictEqual(f.err, "aw-mcp-filter: ms365: a line that isn't JSON was dropped: not json\n".repeat(2));
    }

    // ---- reversed: the second call answered first; each answer arrives with its own id, hidden, in the server's order
    {
      const f = filter(envOf(tmp('aw-none-'), { STANDIN_MODE: 'reversed' }));
      await begin(f);
      f.send(call(1));
      f.send(call(2, 'list-chat-messages', { chatId: 'c2' }));
      await f.answer(1);
      const answers = f.messages().filter((m) => m.id !== 0);
      assert.deepStrictEqual(answers.map((m) => m.id), [2, 1]);
      for (const m of answers) assert.deepStrictEqual(textsOf(m), [answerNotice({ shim: null }), ALONE]);
      await f.end();
    }

    // ---- exit-after-answer: the server exits right after its answer, the client's input still open. The answer still
    // arrives, hidden by the window, then the filter exits with the server's code
    {
      const dir = path.join(tmp('aw-sock-'), 'w');
      const w = await openWindow(dir, 4242, { hiding });
      const f = filter(envOf(dir, { STANDIN_MODE: 'exit-after-answer' }));
      await begin(f);
      f.send(call(1));
      assert.deepStrictEqual(await f.exit(), { code: 3, signal: null });
      const a = f.messages().find((x) => x.id === 1);
      assert.ok(a, 'the answer arrived');
      const h = /AWS access key, handle ([a-z2-7]{6})/.exec(textsOf(a)[1])[1];
      assert.strictEqual(w.held.byHandle(h).value, K);
    }

    // ---- the server's environment is the filter's, but for ELECTRON_RUN_AS_NODE and AW_SECRET_SOCKET_DIR
    {
      const f = filter(envOf(tmp('aw-none-'), { ELECTRON_RUN_AS_NODE: '1', STANDIN_ENV: '1', STANDIN_SET: 'by the test' }));
      await begin(f);
      f.send(call(1));
      const names = JSON.parse(textsOf(await f.answer(1))[0]);
      for (const n of ['STANDIN_SET', 'AW_SECRET_WINDOW', 'HOME']) assert.ok(names.includes(n), n);
      for (const n of ['ELECTRON_RUN_AS_NODE', 'AW_SECRET_SOCKET_DIR']) assert.ok(!names.includes(n), n);
      await f.end();
    }

    // ---- SIGTERM, SIGINT and SIGHUP are passed to the server; the filter's code is 128 + the signal's number
    for (const [sig, code] of [['SIGTERM', 143], ['SIGINT', 130], ['SIGHUP', 129]]) {
      const f = filter(envOf(tmp('aw-none-')));
      await begin(f);   // the filter is up, and has taken its signals
      f.child.kill(sig);
      assert.deepStrictEqual(await f.exit(), { code, signal: null }, sig);
    }

    // ---- a server that can't start: said on stderr, and the filter exits 1, the client's input still open
    {
      const missing = path.join(home, 'no-such-server');
      const f = filter(envOf(tmp('aw-none-')), ['--name', 'ms365', '--', missing, '--stdio']);
      assert.deepStrictEqual(await f.exit(), { code: 1, signal: null });
      assert.strictEqual(f.err, `aw-mcp-filter: ms365: ${missing} could not start: spawn ${missing} ENOENT\n`);
      assert.deepStrictEqual(f.lines, []);
    }

    // ---- a line the relay throws on (arguments nested too deep for its check) is dropped and said, nothing of it sent
    // on or answered; the filter goes on
    {
      const log = path.join(tmp('aw-log-'), 'got');
      const f = filter(envOf(tmp('aw-none-'), { STANDIN_LOG: log }));
      await begin(f);
      const deep = '{"a":'.repeat(20000) + '1' + '}'.repeat(20000);
      f.send(`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"send-chat-message","arguments":${deep}}}`);
      f.send(call(2));
      await f.answer(2);
      assert.deepStrictEqual(f.messages().map((m) => m.id), [0, 2]);
      assert.deepStrictEqual(fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l).id), [0, undefined, 2]);
      assert.strictEqual(f.err, 'aw-mcp-filter: ms365: a message could not be checked and was dropped\n');
      await f.end();
    }

    // ---- a client that stops reading: the answers can't be written (EPIPE), and that is no error; the filter ends
    // with the server as ever
    {
      const f = filter(envOf(tmp('aw-none-')));
      await begin(f);
      f.child.stdout.destroy();
      f.send(call(1));
      f.send(call(2));
      assert.deepStrictEqual(await f.end(), { code: 0, signal: null });
      assert.strictEqual(f.err, '');
    }

    // ---- bad arguments: the usage line, and code 2; nothing started
    {
      const f = filter(envOf(tmp('aw-none-')), ['--name', 'ms365', process.execPath, STANDIN]);
      assert.deepStrictEqual(await f.exit(), { code: 2, signal: null });
      assert.deepStrictEqual([f.err, f.lines], [USAGE, []]);
    }
    for (const argv of [[], ['--name'], ['--name', 'ms365'], ['--name', 'ms365', '--'], ['--name', '', '--', 'srv'],
      ['--name', '--', '--', 'srv'], ['--', 'srv'], ['ms365', '--', 'srv'], ['--name', 'ms365', '--', '']]) {
      const err = collect();
      const code = await main({ argv, env: {}, spawn: () => assert.fail('nothing to start'), stdin: new PassThrough(), stdout: collect(), stderr: err, readProc: () => null });
      assert.deepStrictEqual([code, err.text], [2, USAGE], JSON.stringify(argv));
    }

    // ---- main in-process, with a stand-in for its server: what the server is started with, and the client's input
    // ending. Its last line, with no line end, goes on, then the server's input ends; a server still running 5 s later
    // gets SIGTERM, and the code is 128 + 15. The 5 s timer goes when the server closes, and so do the signals' handlers
    {
      const server = fakeServer(), started = [], stdin = new PassThrough();
      const handlers = SIGNALS.map((s) => process.listenerCount(s));
      const timers = [], cleared = [], realSet = global.setTimeout, realClear = global.clearTimeout;
      global.setTimeout = (fn, ms, ...a) => { const t = realSet(fn, ms, ...a); timers.push({ fn, ms, t }); return t; };
      global.clearTimeout = (t) => { cleared.push(t); realClear(t); };
      try {
        const done = main({ argv: ['--name', 'ms365', '--', 'srv', '--stdio'],
          env: { KEEP: 'k', ELECTRON_RUN_AS_NODE: '1', AW_SECRET_SOCKET_DIR: '/s', AW_SECRET_WINDOW: '1' },
          spawn: (...a) => { started.push(a); return server; }, stdin, stdout: collect(), stderr: collect(), readProc: () => null });
        await until(() => started.length, 'the server to start');
        assert.deepStrictEqual(started, [['srv', ['--stdio'], { stdio: ['pipe', 'pipe', 'inherit'], env: { KEEP: 'k', AW_SECRET_WINDOW: '1' } }]]);
        assert.deepStrictEqual(SIGNALS.map((s) => process.listenerCount(s)), handlers.map((n) => n + 1), 'the signals taken');
        stdin.end('{"jsonrpc":"2.0","method":"notifications/initialized"}');
        await until(() => server.ended, "the server's input to end");
        assert.strictEqual(server.got, '{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
        const grace = timers.find((x) => x.ms === 5000);
        assert.ok(grace, 'the 5 s');
        assert.deepStrictEqual(server.kills, []);
        grace.fn();   // 5 s on, the server still running
        assert.deepStrictEqual(server.kills, ['SIGTERM']);
        assert.strictEqual(await inTime(done, 'main to end'), 143);
        assert.ok(cleared.includes(grace.t), 'the timer goes at the close');
      } finally {
        global.setTimeout = realSet;
        global.clearTimeout = realClear;
      }
      assert.deepStrictEqual(SIGNALS.map((s) => process.listenerCount(s)), handlers, 'the handlers go');
    }

    // ---- the holder is the filter's own process, its pid and start read once; when they can't be read (none, or a
    // throw), no window is asked, and the filter hides alone. (The server's answer is the end of its output, with no
    // line end: it is an answer all the same)
    for (const [label, rp, byWindow] of [['read', readProc, true], ['none', () => null, false], ['a throw', () => { throw new Error('no /proc'); }, false]]) {
      const dir = path.join(tmp('aw-sock-'), 'w');
      const w = await openWindow(dir, 4242, { hiding });
      const server = fakeServer(), stdin = new PassThrough(), out = collect();
      const done = main({ argv: ['--name', 'ms365', '--', 'srv'], env: { AW_SECRET_SOCKET_DIR: dir, AW_SECRET_WINDOW: '4242' },
        spawn: () => server, stdin, stdout: out, stderr: collect(), readProc: rp });
      stdin.write(JSON.stringify(call(1)) + '\n');
      await until(() => server.got.includes('"id":1'), 'the call');
      server.stdout.write(JSON.stringify(rpc({ id: 1, result: { content: [{ type: 'text', text: `key ${K}` }] } })));
      server.exit(0, null);
      assert.strictEqual(await inTime(done, 'main to end'), 0, label);
      const said = textsOf(JSON.parse(out.text));
      if (byWindow) {
        assert.deepStrictEqual(said, [answerNotice({ shim: SHIM }), `key ${PHH('AWS access key', handleOf(key, K))}`], label);
        assert.deepStrictEqual(w.held.keys(), [`filter:${process.pid}:${readProc(process.pid).start}`], label);
      } else {
        assert.deepStrictEqual(said, [answerNotice({ shim: null }), `key ${PH('AWS access key')}`], label);
        assert.deepStrictEqual(w.held.keys(), [], label);
      }
    }

    // ---- the Claude Code that started the filter, sent with each hide for the check's proof (Ruling 41's fix): its
    // parent, read once through readProc, as its own process gives its parent's pid (self.ppid), and sent as { pid,
    // start, ppid }; null when it can't be read (gone, no start, a throw), the holder sent all the same. And the id a
    // tab gave its Claude Code, AW_SECRET_TAB, sent only when it is one (32 lowercase hex characters), else null. Here
    // the window records each request, and gives the texts back as they came
    {
      const dir = tmp('aw-rec-'), got = [];
      const rec = net.createServer((c) => {
        let buf = '';
        c.on('error', () => {});
        c.on('data', (d) => {
          buf += d;
          const nl = buf.indexOf('\n');
          if (nl < 0) return;
          const msg = JSON.parse(buf.slice(0, nl));
          got.push(msg);
          c.end(JSON.stringify({ texts: msg.texts, notice: null }) + '\n');
        });
      });
      await new Promise((r) => rec.listen(path.join(dir, 'window-4242.sock'), r));
      try {
        const TAB = j('6e1d9b3a', '0f7c4a28', 'd5b2e9c1', '84a3f60b');
        const self = { pid: process.pid, ppid: 5555, start: 'self-start' }, cc = { pid: 5555, ppid: 4242, start: 'cc-start' };
        const table = (...procs) => (pid) => procs.find((p) => p.pid === pid) || null;
        /** One answer through main, its processes read by rp, AW_SECRET_TAB tab (none: undefined): what it read, and sent. */
        const through = async (rp, tab) => {
          const reads = [], server = fakeServer(), stdin = new PassThrough();
          const env = { AW_SECRET_SOCKET_DIR: dir, AW_SECRET_WINDOW: '4242', ...(tab === undefined ? {} : { AW_SECRET_TAB: tab }) };
          const done = main({ argv: ['--name', 'ms365', '--', 'srv'], env, spawn: () => server, stdin, stdout: collect(), stderr: collect(),
            readProc: (pid) => { reads.push(pid); return rp(pid); } });
          stdin.write(JSON.stringify(call(1)) + '\n');
          await until(() => server.got.includes('"id":1'), 'the call');
          server.stdout.write(JSON.stringify(rpc({ id: 1, result: { content: [{ type: 'text', text: 'hello' }] } })) + '\n');
          server.exit(0, null);
          assert.strictEqual(await inTime(done, 'main to end'), 0);
          return { reads, sent: got.pop() };
        };
        let r = await through(table(self, cc), TAB);
        assert.deepStrictEqual(r.reads, [process.pid, 5555], 'its own process, then the parent it names, once');
        assert.deepStrictEqual([r.sent.holder, r.sent.parent, r.sent.tab], [{ pid: process.pid, start: 'self-start' }, { pid: 5555, start: 'cc-start', ppid: 4242 }, TAB]);
        for (const [label, rp] of [['gone', table(self)], ['no start', table(self, { ...cc, start: '' })],
          ['a throw', (pid) => { if (pid === 5555) throw new Error('no /proc'); return table(self)(pid); }]]) {
          r = await through(rp, TAB);
          assert.deepStrictEqual([r.sent.holder, r.sent.parent, r.sent.tab], [{ pid: process.pid, start: 'self-start' }, null, TAB], label);
        }
        for (const tab of [TAB.toUpperCase(), TAB.slice(1), TAB + '0', 'g'.repeat(32), '', undefined]) {
          r = await through(table(self, cc), tab);
          assert.deepStrictEqual([r.sent.parent, r.sent.tab], [{ pid: 5555, start: 'cc-start', ppid: 4242 }, null], JSON.stringify(tab));
        }
      } finally {
        await new Promise((r) => rec.close(r));
      }
    }

    console.log('awMcpFilter tests passed');
    process.exitCode = 0;
  } finally {
    for (const p of running) p.child.kill('SIGKILL');   // none is left running, whatever failed
    for (const s of servers) { try { await s.close(); } catch { /* closed */ } }
    for (const d of made) fs.rmSync(d, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
