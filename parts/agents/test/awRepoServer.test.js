'use strict';
// aw-repo-server (bin/aw-repo-server.js, note 253, "A repo's MCP servers"): the program that a chat is given in place
// of a repo's own server. It answers from what was kept, starts the server with the first call, says why it can't, and
// is gone with the server when the chat ends. It runs in this process, or as Claude Code starts it where that counts.
// The servers are the test's own.
// a run that stops before it prints 'AWREPOSERVER OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'aw-front-home-'));
const assert = require('assert');
const childProcess = require('child_process');
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { PassThrough, Writable } = require('stream');
const { main } = require('../bin/aw-repo-server');
const { readProc } = require('../src/agentCommand');
const { answerNotice, WITHHELD } = require('../src/mcpAnswers');
const { PROTOCOL_VERSION } = require('../src/mcpHttp');
const { keptFile, readKept, readServers, writeKept } = require('../src/repoServers');
const { createHeldValues, startSecretServer } = require('../src/secretServer');
const { shortTmp } = require('./shortTmp');

const BIN = path.join(__dirname, '..', 'bin', 'aw-repo-server.js');
const USAGE = 'aw-repo-server: usage: aw-repo-server --repo <folder> --name <name> --as <its name in the chat> '
  + '--sum <sum> --kept <file>\n';
const VALUE = ['made', 'up', 'value', '12345'].join('-');      // of a variable that the server needs
const KEY = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');         // a secret by its form, in an answer
const NOTICE = answerNotice({ shim: null }), HIDDEN = '[secret ' + 'hidden: AWS access key]';
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aw-front-')));
const SERVER = path.join(dir, 'server.js'), NONE = path.join(dir, 'no-windows');
fs.mkdirSync(NONE, { mode: 0o700 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Waits for what takes a while, 20 seconds at most. */
const until = async (there, what) => {
  for (let i = 0; i < 4000; i++) { const v = await there(); if (v) return v; await sleep(5); }
  throw new Error(`timed out waiting for ${what}`);
};
const isAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

/** The server, a program of its own: what it does, and the file for its notes: each start, and each message it gets. */
function server() {
  const fs = require('fs'), [does, file] = process.argv.slice(2), { env } = process;
  const note = (o) => fs.appendFileSync(file, JSON.stringify(o) + '\n');
  const write = (o) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n');
  const tool = (name) => ({ name, inputSchema: { type: 'object' } });
  if (does.startsWith('stubborn')) { process.on('SIGTERM', () => {}); setInterval(() => {}, 1000); }
  note({ pid: process.pid, cwd: process.cwd(), args: process.argv.slice(4), key: env.KEY,
    project: env.CLAUDE_PROJECT_DIR });
  if (does === 'ends') { process.stderr.write(`Hello\nThe key ${env.KEY} is wrong\n`); process.exitCode = 1; return; }
  // what it starts, the first time, passes over SIGTERM, and says when it is there
  if (does === 'starts another' && !fs.readFileSync(file, 'utf8').includes('isThere')) {
    const script = `trap '' TERM; echo '{"isThere":true}' >> "$1"; exec sleep 60`;
    require('child_process').spawn('sh', ['-c', script, 'sh', file], { stdio: 'ignore' });
  }
  const changed = () => write({ method: 'notifications/tools/list_changed' });
  let tools = [tool('open_page')];
  const calls = {
    refuse: ({ id }) => write({ id, error: { code: -32050, message: 'No page', data: { at: 'x' } } }),
    deep: ({ id }) => process.stdout.write(`{"id":${id},"result":${'{"a":'.repeat(20000)}1${'}'.repeat(20000)}}\n`),
    named: ({ id }) => write({ id, result: { structuredContent: { [env.ANSWER]: 1 } } }),
    wait() {},
    end: () => process.exit(3),
    change(m) {
      tools = [...tools, tool('new')];
      changed();
      calls.open_page(m);
    },
    // a request of its own, whose id is nested too deep to be written again
    ask(m) {
      process.stdout.write(`{"id":${'['.repeat(20000)}${']'.repeat(20000)},"method":"ping"}\n`);
      calls.open_page(m);
    },
    key: ({ id }) => write({ id, result: { content: [{ type: 'text', text: `key ${env.ANSWER}` }] } }),
    open_page({ id, params: { name, arguments: args } }) {
      write({ id, result: { content: [{ type: 'text', text: `${name} ${JSON.stringify(args)}` }] } });
    },
  };
  const about = { serverInfo: { name: 'acme-jira', version: '2.0' }, instructions: 'New.' };
  function take(m) {
    // one that waits starts when a file says so
    if (does.endsWith('waits') && !fs.existsSync(`${file}.go`)) setTimeout(take, 5, m);
    else if (m.method === 'initialize') write({ id: m.id, result: about });
    else if (m.method === 'tools/list') {
      write({ id: m.id, result: { tools } });
      if (does === 'always changes') { tools = [...tools, tool('one more')]; changed(); }
    } else if (m.method === 'tools/call') calls[m.params.name](m);
  }
  let rest = '';
  process.stdin.on('data', (d) => {
    const lines = (rest + d).split('\n');
    rest = lines.pop();
    for (const m of lines.map((l) => JSON.parse(l))) { note(m); if (does !== 'says nothing') take(m); }
  });
}
fs.writeFileSync(SERVER, `(${server})();\n`);

let repos = 0;
/**
 * A repo with a server, which does `does`, or is `def`: named in the file `where`, with `more` arguments. `kept` is
 * what differs in the answer that was kept of it, false for none.
 */
async function repoWith(does, { def, kept = {}, name = 'jira', where = '.mcp.json', key = '${ACME_KEY}',
  more = [] } = {}) {
  const real = path.join(dir, `r${++repos}`, 'widgets'), file = path.join(real, where);
  const notes = path.join(dir, `notes-${repos}`), at = keptFile(path.join(dir, `home-${repos}`), real, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(notes, '');
  const write = (its) => fs.writeFileSync(file, JSON.stringify({ mcpServers: { [name]: its } }));
  const env = { KEY: key, ANSWER: KEY };
  const own = def ?? { command: process.execPath, args: [SERVER, does, notes, ...more], env };
  write(own);
  const [{ sum, shows }] = await readServers({ path: real, real });
  if (kept) {
    await writeKept(at, { sum, shows, info: { name: 'acme-jira', version: '1.0' }, instructions: 'Old.',
      tools: [{ name: 'old', inputSchema: { type: 'object' } }], ...kept });
  }
  const all = () => fs.readFileSync(notes, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { real, file, own, write, at, sum, shows, go: () => fs.writeFileSync(`${notes}.go`, ''),
    args: ['--repo', real, '--name', name, '--as', 'widgets-jira', '--sum', sum, '--kept', at],
    starts: () => all().filter((m) => m.pid), got: (method) => all().filter((m) => m.method === method),
    hasOther: () => all().some((m) => m.isThere) };
}

const ENV = { PATH: process.env.PATH, HOME: process.env.HOME, AW_SECRET_SOCKET_DIR: NONE, ACME_KEY: VALUE,
  CLAUDE_PROJECT_DIR: '/git/another', ELECTRON_RUN_AS_NODE: '1' };
const programs = [];
/** What both ways of running it have: messages sent, and its answers. */
function talk(p) {
  programs.push(p);
  const messages = () => p.out().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const send = (m) => p.write((typeof m === 'string' ? m : JSON.stringify({ jsonrpc: '2.0', ...m })) + '\n');
  const answer = (id) => until(() => messages().find((m) => m.id === id), `the answer to ${id}`);
  const ask = (id, method, params) => { send({ id, method, params }); return answer(id); };
  const call = (id, name, args) => ask(id, 'tools/call', { name, arguments: args, _meta: { progressToken: 1 } });
  /** A call's words, and whether it failed. */
  const words = async (...a) => {
    const { result } = await call(...a);
    return [result.content.map((c) => c.text).join('|'), !!result.isError];
  };
  return Object.assign(p, { messages, send, answer, ask, call, words });
}
/** The program in this process. `ms`: what a start may take. */
function inside(repo, { ms, env = ENV, args = repo.args } = {}) {
  const collect = () => {
    const w = new Writable({ write(chunk, _, done) { w.text += chunk; done(); } });
    return Object.assign(w, { text: '' });
  };
  const stdin = new PassThrough(), stdout = collect(), stderr = collect();
  const code = main({ argv: args, env, stdin, stdout, stderr, ms });
  return talk({ write: (text) => stdin.write(text), out: () => stdout.text, err: () => stderr.text, code,
    end() { stdin.end(); return code; }, fail() { stdin.destroy(new Error('gone')); return code; } });
}
/** The program as Claude Code starts it. */
function outside(repo, { env = ENV, args = repo.args } = {}) {
  const child = childProcess.spawn(process.execPath, [BIN, ...args], { env, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '', err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  child.stdin.on('error', () => {});
  const code = new Promise((resolve) => child.on('close', (c, signal) => resolve(signal ?? c)));
  return talk({ child, code, write: (text) => child.stdin.write(text), out: () => out, err: () => err,
    end() { child.stdin.end(); return code; } });
}

const open = new Set();
/** A server over HTTP, which refuses all where `status` says so. */
async function serve(status = 200) {
  const seen = [];
  const results = { initialize: { serverInfo: { name: 'acme-jira', version: '3.0' } },
    'tools/list': { tools: [{ name: 'find', inputSchema: {} }] },
    'tools/call': { content: [{ type: 'text', text: `found ${KEY}` }] } };
  const s = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const { id, method, params } = body ? JSON.parse(body) : req;
      seen.push({ method, params, auth: req.headers.authorization });
      res.writeHead(status, { 'Content-Type': 'application/json', 'Mcp-Session-Id': 's' });
      res.end(id === undefined ? '' : JSON.stringify({ jsonrpc: '2.0', id, result: results[method] }));
    });
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  open.add(s);
  return { url: `http://127.0.0.1:${s.address().port}/mcp`, seen, methods: () => seen.map((m) => m.method) };
}
const CHANGED = (real) => `${real} has changed how this server is started. Switch it on again in the MCP tab.`;

(async () => {
  // ---- at once, from what was kept, and nothing is started
  {
    const repo = await repoWith('answers'), p = outside(repo);
    const tools = [{ name: 'old', inputSchema: { type: 'object' } }];
    assert.deepStrictEqual((await p.ask(0, 'server/discover')).error, { code: -32601, message: 'no such method' });
    assert.deepStrictEqual((await p.ask(1, 'initialize', { protocolVersion: '2099-01-01', capabilities: {} })).result,
      { protocolVersion: '2099-01-01', capabilities: { tools: {} }, serverInfo: { name: 'acme-jira', version: '1.0' },
        instructions: 'Old.' });
    p.send({ method: 'notifications/initialized' });
    assert.deepStrictEqual((await p.ask('two', 'tools/list')).result, { tools });
    assert.deepStrictEqual(await p.ask(3, 'ping'), { jsonrpc: '2.0', id: 3, result: {} });
    assert.strictEqual((await p.ask(4, 'initialize')).result.protocolVersion, PROTOCOL_VERSION);
    assert.strictEqual((await p.ask(5, 'resources/list', {})).error.code, -32601);
    // what is no request has no answer, and a batch is as many messages
    for (const text of ['not JSON', '', '5', 'null', '{"jsonrpc":"2.0","id":9,"result":{}}',
      '{"jsonrpc":"2.0","id":null,"method":"ping"}', '{"jsonrpc":"2.0","method":"notifications/cancelled"}',
      '{"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":77}}',
      '[{"jsonrpc":"2.0","id":6,"method":"ping"},{"jsonrpc":"2.0","id":7,"method":"ping"}]']) p.send(text);
    await p.answer(7);
    assert.deepStrictEqual(p.messages().map((m) => m.id), [0, 1, 'two', 3, 4, 5, 6, 7]);
    assert.deepStrictEqual([await p.end(), p.err(), repo.starts()], [0, '', []]);
  }

  // ---- the first call starts it, in the repo's folder and with its variables, and its answers come back
  {
    const repo = await repoWith('answers'), p = outside(repo);
    assert.deepStrictEqual(await p.words(1, 'open_page', { url: 'x' }), ['open_page {"url":"x"}', false]);
    assert.deepStrictEqual(repo.starts().map((s) => [s.cwd, s.key, s.project]), [[repo.real, VALUE, repo.real]]);
    assert.deepStrictEqual(repo.got('tools/call')[0].params, { name: 'open_page', arguments: { url: 'x' } });
    assert.deepStrictEqual((await p.call(2, 'refuse')).error, { code: -32050, message: 'No page', data: { at: 'x' } });
    assert.strictEqual(repo.starts().length, 1, 'the next one starts nothing');
    // its own list is kept, in place of the old one, and again when it changes. The chat isn't told
    const list = (...names) => names.map((name) => ({ name, inputSchema: { type: 'object' } }));
    const its = { sum: repo.sum, shows: repo.shows, info: { name: 'acme-jira', version: '2.0' }, instructions: 'New.' };
    await until(async () => (await readKept(repo.at)).instructions === 'New.', 'its own answer to be kept');
    assert.deepStrictEqual(await readKept(repo.at), { ...its, tools: list('open_page') });
    await p.call(3, 'change');
    await until(async () => (await readKept(repo.at)).tools.length === 2, 'its new list to be kept');
    assert.deepStrictEqual(await readKept(repo.at), { ...its, tools: list('open_page', 'new') });
    // a secret in an answer comes back as a placeholder
    assert.deepStrictEqual(await p.words(4, 'key'), [`${NOTICE}|key ${HIDDEN}`, false]);
    assert.ok(p.messages().every((m) => m.id), 'answers alone');
    // it ends by itself: the call says so, and the next one starts it again
    assert.deepStrictEqual(await p.words(5, 'end'), ['It ended before it answered (exit code 3).', true]);
    assert.deepStrictEqual(await p.words(6, 'open_page', {}), ['open_page {}', false]);
    assert.strictEqual(repo.starts().length, 2);
    assert.deepStrictEqual([await p.end(), p.err()], [0, '']);
  }

  // ---- calls while it starts: one start for all; one that is stopped then isn't made, and one that is stopped later
  // has no answer
  {
    const repo = await repoWith('waits'), p = inside(repo);
    const stop = (requestId) => p.send({ method: 'notifications/cancelled', params: { requestId } });
    for (const id of [1, 2, 3]) p.send({ id, method: 'tools/call', params: { name: 'open_page', arguments: { id } } });
    await until(() => repo.got('initialize').length, 'the start');
    stop(2);
    assert.deepStrictEqual((await p.ask(4, 'ping')).result, {}, 'nothing else waits');
    repo.go();
    await Promise.all([p.answer(1), p.answer(3)]);
    assert.strictEqual(repo.starts().length, 1);
    assert.deepStrictEqual(repo.got('tools/call').map((m) => m.params.arguments.id), [1, 3]);
    p.send({ id: 5, method: 'tools/call', params: { name: 'wait' } });
    const made = await until(() => repo.got('tools/call').find((m) => m.params.name === 'wait'), 'the call');
    stop(5);
    await until(() => repo.got('notifications/cancelled').length, 'its end');
    assert.deepStrictEqual(repo.got('notifications/cancelled')[0].params, { requestId: made.id });
    await p.call(6, 'open_page');
    assert.deepStrictEqual(p.messages().map((m) => m.id).sort(), [1, 3, 4, 6]);
    assert.strictEqual(await p.end(), 0);
  }

  // ---- the repo's file has changed since, as each start finds
  {
    const repo = await repoWith('answers'), p = inside(repo), changed = [CHANGED(repo.real), true];
    repo.write({ ...repo.own, args: [...repo.own.args, 'more'] });
    assert.deepStrictEqual(await p.words(1, 'open_page'), changed);
    fs.writeFileSync(repo.file, '{');
    assert.deepStrictEqual(await p.words(2, 'open_page'), changed);
    fs.rmSync(repo.file);
    assert.deepStrictEqual(await p.words(3, 'open_page'), changed);
    assert.deepStrictEqual(repo.starts(), []);
    repo.write(repo.own);
    assert.deepStrictEqual(await p.words(4, 'open_page', {}), ['open_page {}', false]);
    repo.write({ command: 'other' });
    assert.deepStrictEqual(await p.words(5, 'open_page', {}), ['open_page {}', false], 'one that runs stays');
    await p.call(6, 'end');
    assert.deepStrictEqual(await p.words(7, 'open_page'), changed);
    assert.strictEqual(await p.end(), 0);
    assert.strictEqual(p.err(), `aw-repo-server: widgets-jira: ${repo.real}: .mcp.json: it isn't JSON\n`);
  }
  // one that can't be switched on: a variable that isn't set here, and a name that can't be used
  for (const [options, env, why] of [[{}, { ...ENV, ACME_KEY: undefined }, "ACME_KEY isn't set."],
    [{ name: 'n'.repeat(101) }, ENV, "Its name can't be used here."]]) {
    const repo = await repoWith('answers', options), p = inside(repo, { env });
    assert.deepStrictEqual([await p.words(1, 'open_page'), repo.starts()], [[why, true], []]);
    await p.end();
  }
  // one that only Cursor's file names, with the variables that Cursor has
  {
    const repo = await repoWith('answers', { where: path.join('.cursor', 'mcp.json'), key: '${env:ACME_KEY}',
      more: ['${userHome}', '${workspaceFolder}'] }), p = inside(repo);
    assert.deepStrictEqual(await p.words(1, 'open_page', {}), ['open_page {}', false]);
    assert.deepStrictEqual([repo.starts()[0].args, repo.starts()[0].key], [[process.env.HOME, repo.real], VALUE]);
    await p.end();
  }

  // ---- why it doesn't start; the next call tries again. The one that writes something else is a shell, which starts
  // at once on a busy computer too
  const shell = { command: 'sh', args: ['-c', 'echo Acme server; exec sleep 60'] };
  for (const [does, def, ms, why] of [
    ['ends', undefined, undefined, 'It ended before it answered (exit code 1). It said: The key \u2026 is wrong'],
    ['says nothing', undefined, 200, "It didn't answer within 0.2 seconds."],
    ['', shell, 1000, "It writes something else than an MCP server's answers."]]) {
    const repo = await repoWith(does, { def }), p = inside(repo, { ms });
    assert.deepStrictEqual(await p.words(1, 'open_page'), [why, true]);
    assert.deepStrictEqual(await p.words(2, 'open_page'), [why, true]);
    if (does === 'ends') assert.strictEqual(repo.starts().length, 2);
    assert.deepStrictEqual([await p.end(), p.err(), (await readKept(repo.at)).instructions], [0, '', 'Old.']);
  }

  // ---- an address
  {
    const headers = { Authorization: 'Bearer ${ACME_KEY}' };
    const s = await serve(), repo = await repoWith('', { def: { url: s.url, headers } }), p = outside(repo);
    assert.strictEqual((await p.ask(1, 'tools/list')).result.tools[0].name, 'old');
    assert.strictEqual(s.seen.length, 0);
    assert.deepStrictEqual(await p.words(2, 'find', { q: 1 }), [`${NOTICE}|found ${HIDDEN}`, false]);
    await p.call(3, 'find');
    assert.deepStrictEqual(s.methods(),
      ['initialize', 'notifications/initialized', 'tools/list', 'tools/call', 'tools/call']);
    assert.deepStrictEqual(s.seen[3].params, { name: 'find', arguments: { q: 1 } });
    assert.ok(s.seen.every((m) => m.auth === `Bearer ${VALUE}`));
    await until(async () => (await readKept(repo.at)).tools[0].name === 'find', 'its own list to be kept');
    assert.deepStrictEqual([await p.end(), p.err(), s.methods().at(-1)], [0, '', 'DELETE']);
    const no = await serve(401), refused = inside(await repoWith('', { def: { url: no.url, headers } }));
    assert.deepStrictEqual(await refused.words(1, 'find'), ["It asks for a sign-in, which isn't possible here.", true]);
    await refused.end();
  }

  // ---- nothing kept for this sum: it is started for the list, which is kept then
  for (const kept of [false, { sum: 'another' }]) {
    const repo = await repoWith('waits', { kept }), p = inside(repo);
    assert.deepStrictEqual((await p.ask(1, 'initialize', { protocolVersion: 'x' })).result, { protocolVersion: 'x',
      capabilities: { tools: {} }, serverInfo: { name: 'widgets-jira', version: '1' }, instructions: '' });
    assert.strictEqual(repo.starts().length, 0);
    const both = [p.ask(2, 'tools/list'), p.call(3, 'open_page')];
    await until(() => repo.got('initialize').length, 'the start');
    repo.go();
    assert.deepStrictEqual((await both[0]).result.tools.map((t) => t.name), ['open_page']);
    await both[1];
    assert.strictEqual(repo.starts().length, 1);
    await until(async () => (await readKept(repo.at))?.sum === repo.sum, 'the answer to be kept');
    await p.end();
  }
  {
    const p = inside(await repoWith('ends', { kept: false }));
    assert.deepStrictEqual((await p.ask(1, 'tools/list')).error,
      { code: -32603, message: 'It ended before it answered (exit code 1). It said: The key \u2026 is wrong' });
    await p.end();
  }
  // an answer that can't be kept costs a line, no more
  {
    const repo = await repoWith('answers', { kept: false }), p = inside(repo);
    fs.mkdirSync(repo.at, { recursive: true });
    assert.deepStrictEqual(await p.words(1, 'open_page', {}), ['open_page {}', false]);
    await until(() => p.err(), 'the line');
    assert.match(p.err(), /^aw-repo-server: widgets-jira: its answer couldn't be kept \([A-Z]+\)\n$/);
    await p.end();
  }
  // one that is being written as the end comes is written to its end, so that no half of it stays
  {
    const repo = await repoWith('answers'), p = inside(repo), { rename } = fs.promises;
    fs.promises.rename = async (...a) => { await sleep(300); return rename(...a); };
    try {
      await p.call(1, 'open_page');
      await p.end();
    } finally { fs.promises.rename = rename; }
    assert.strictEqual((await readKept(repo.at)).instructions, 'New.');
    assert.strictEqual(fs.readdirSync(path.dirname(repo.at)).length, 1);
  }
  await Promise.all([async () => {
    // a server whose list changes each time, and a disk that is slow: only the newest list waits while one is written,
    // and the end waits for none but the one under way
    const repo = await repoWith('always changes'), p = inside(repo), { rename } = fs.promises, written = [];
    const lists = () => repo.got('tools/list').length, slow = [];
    fs.promises.rename = async (from, to) => {
      if (to === repo.at) {
        written.push(JSON.parse(fs.readFileSync(from, 'utf8')).tools.length);
        await new Promise((resolve) => slow.push(resolve));
      }
      return rename(from, to);
    };
    try {
      await p.call(1, 'open_page');
      await until(() => lists() >= 4, 'three lists more');
      await sleep(200);
      slow[0]();
      await until(() => slow.length === 2, 'the second one to be written');
      const were = lists();
      await until(() => lists() > were, 'a list more');
      await sleep(200);
      let isOver = false;
      const ends = p.end().then(() => { isOver = true; });
      await sleep(600);
      assert.strictEqual(isOver, false, 'one is under way');
      slow[1]();
      await ends;
      assert.ok(written[0] === 1 && written[1] >= 4, `the newest: ${written}`);
      assert.strictEqual((await readKept(repo.at)).tools.length, written[1]);
      await sleep(200);
      assert.deepStrictEqual([written.length, fs.readdirSync(path.dirname(repo.at)).length], [2, 1]);
    } finally { fs.promises.rename = rename; }
  }, async () => {
    // the server was changed and switched on again while it runs in this chat: what is kept then stays, or nothing is
    for (const isEmptied of [false, true]) {
      const repo = await repoWith('answers'), p = inside(repo);
      await p.call(1, 'open_page');
      await until(async () => (await readKept(repo.at)).instructions === 'New.', 'its own answer to be kept');
      const newer = isEmptied ? null : { ...await readKept(repo.at), sum: 'newer' };
      if (newer) await writeKept(repo.at, newer); else fs.rmSync(repo.at);
      await p.call(2, 'change');
      await until(() => repo.got('tools/list').length === 2, 'the new list');
      await p.call(3, 'open_page');
      await sleep(200);
      await p.end();
      assert.deepStrictEqual(await readKept(repo.at), newer);
    }
  }].map((f) => f()));

  // ---- messages that can't be handled, both ways: the program goes on
  {
    const p = inside(await repoWith('answers')), deep = '{"a":'.repeat(20000) + '1' + '}'.repeat(20000);
    p.send('{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"open_page","arguments":' + deep + '}}');
    assert.deepStrictEqual(await p.words(2, 'deep'), [WITHHELD, true]);
    assert.deepStrictEqual(await p.words(3, 'named'), [WITHHELD, true]);
    assert.deepStrictEqual(await p.words(4, 'ask', {}), ['ask {}', false]);
    assert.strictEqual(p.err(), 'aw-repo-server: widgets-jira: a message could not be checked and was dropped\n'
      + 'aw-repo-server: widgets-jira: an answer was withheld: a member name in it holds a secret\n');
    await p.end();
    // a call that would write a placeholder is refused, as the filter does
    const repo = await repoWith('answers'), q = inside(repo);
    assert.strictEqual((await q.words(1, 'open_page', { text: HIDDEN.replace(']', ', handle abcdef]') }))[1], true);
    assert.deepStrictEqual([await q.end(), repo.starts()], [0, []]);
  }

  // ---- with a window, that one hides, and holds the values for this program's process
  {
    const sockets = path.join(shortTmp('aw-front-'), 'w'), held = createHeldValues(), shim = '/g/aw-secret';
    const window = await startSecretServer({ dir: sockets, held, ask: () => false, pid: 4242,
      hiding: { exceptions: () => ({}), handleOf: () => 'abcdef', shim } });
    try {
      const env = { ...ENV, AW_SECRET_SOCKET_DIR: sockets, AW_SECRET_WINDOW: '4242' };
      const p = outside(await repoWith('answers'), { env });
      assert.deepStrictEqual(await p.words(1, 'key'),
        [`${answerNotice({ shim })}|key ${HIDDEN.replace(']', ', handle abcdef]')}`, false]);
      assert.deepStrictEqual(held.keys(), [`process:${p.child.pid}:${readProc(p.child.pid).start}`]);
      await p.end();
    } finally {
      await window.close();
      fs.rmSync(path.dirname(sockets), { recursive: true, force: true });
    }
  }

  // ---- the end: the program and the server are gone within 2 s, whatever is under way, and nothing more is written
  const inputEnds = (p) => p.child.stdin.end(), told = SIGNALS.map((s) => (p) => p.child.kill(s));
  const asClaudeCodeDoes = (p) => { p.child.kill('SIGINT'); setTimeout(() => p.child.kill('SIGTERM'), 100); };
  // also while its server writes without an end, so that there is always more to read, and passes over SIGTERM
  for (const [n, flood] of ['yes', 'yes >&2', "yes '{'"].entries()) {
    const file = path.join(dir, `pid-${n}`), script = `trap '' TERM; echo $$ > "$0"; exec ${flood}`;
    const p = outside(await repoWith('', { def: { command: 'sh', args: ['-c', script, file] } }));
    p.send({ id: 1, method: 'tools/call', params: { name: 'x' } });
    const pid = Number(await until(() => fs.existsSync(file) && fs.readFileSync(file, 'utf8').trim(), 'the server'));
    await sleep(100);
    const from = Date.now();
    asClaudeCodeDoes(p);
    assert.strictEqual(await p.code, 0, flood);
    await until(() => !isAlive(-pid), 'the server to end');
    assert.ok(Date.now() - from < 2000, `${flood}: ${Date.now() - from} ms`);
  }
  for (const [does, ends] of [['stubborn', [inputEnds, asClaudeCodeDoes, ...told]],
    ['stubborn, waits', [inputEnds, asClaudeCodeDoes]]]) {
    for (const [n, end] of ends.entries()) {
      const repo = await repoWith(does), p = outside(repo);
      p.send({ id: 1, method: 'tools/call', params: { name: 'wait' } });
      await until(() => repo.got(does === 'stubborn' ? 'tools/call' : 'initialize').length, 'the server');
      const from = Date.now();
      end(p);
      assert.strictEqual(await p.code, 0, `${does}, ${n}`);
      await until(() => !isAlive(repo.starts()[0].pid), 'the server to end');
      assert.ok(Date.now() - from < 2000, `${does}, ${n}: ${Date.now() - from} ms`);
      assert.deepStrictEqual([p.out(), p.err()], ['', ''], `${does}, ${n}`);
    }
  }
  // what a server has left that ended by itself before is waited for too
  {
    const repo = await repoWith('starts another'), p = inside(repo);
    await p.call(1, 'open_page');
    await until(repo.hasOther, 'what it starts');
    // the first one's end takes 20 times as long, so that all the rest comes within it on a busy computer, too
    const { now } = performance, from = now.call(performance), [first] = repo.starts();
    performance.now = () => from + (now.call(performance) - from) / 20;
    let isOver = false, ends;
    try {
      await p.call(2, 'end');
      await p.call(3, 'open_page');
      ends = p.end().then(() => { isOver = true; });
      await sleep(500);
      assert.deepStrictEqual([isOver, isAlive(-first.pid), repo.starts().length], [false, true, 2]);
    } finally { delete performance.now; }
    await ends;
    await until(() => !isAlive(-first.pid), 'its end');
  }
  // nor by a server that ends at once, which leaves the program time for an answer
  {
    const repo = await repoWith('answers'), p = inside(repo);
    p.send({ id: 1, method: 'tools/call', params: { name: 'wait' } });
    await until(() => repo.got('tools/call').length, 'the call');
    await p.end();
    await sleep(100);
    assert.strictEqual(p.out(), '');
  }
  // before anything is started, with an input that fails, and with nobody left to read
  {
    const count = () => SIGNALS.map((s) => process.listenerCount(s)), were = count();
    const repo = await repoWith('answers'), p = inside(repo);
    assert.deepStrictEqual(count(), were.map((n) => n + 1));
    assert.strictEqual(await p.fail(), 0);
    assert.deepStrictEqual(count(), were);
    const q = outside(repo);
    await q.ask(1, 'ping');
    q.child.stdout.destroy();
    q.child.stderr.destroy();
    // each has a line on stderr
    for (const id of [2, 3]) q.send({ id, method: 'tools/call', params: { name: 'named' } });
    await until(() => repo.got('tools/call').length === 2, 'the calls');
    assert.strictEqual(await q.end(), 0);
  }

  // ---- its arguments: all five, in their order
  {
    const { args } = await repoWith('answers');
    for (const bad of [[], args.slice(0, 8), args.slice(0, 9), [...args, 'more'],
      [...args.slice(2), ...args.slice(0, 2)], args.map((a) => (a === '--as' ? '--at' : a))]) {
      const p = inside(null, { args: bad });
      assert.deepStrictEqual([await p.code, p.err(), p.out()], [2, USAGE, ''], bad.join(' '));
    }
    const p = outside(null, { args: ['--repo'] });
    assert.deepStrictEqual([await p.code, p.err()], [2, USAGE]);
  }

  // ---- no value is in what the program was started with, nor in what any of them wrote
  for (const p of programs) {
    for (const text of [p.err(), p.out(), ...(p.child?.spawnargs ?? [])]) {
      assert.ok(!text.includes(VALUE) && !text.includes(KEY), text);
    }
  }

  console.log('AWREPOSERVER OK');
  process.exitCode = 0;
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => {
  // none is left running, whatever failed: each ends its server
  for (const p of programs) { if (p.child) p.child.kill('SIGTERM'); else p.end(); }
  for (const s of open) { s.closeAllConnections(); s.close(); }
});
