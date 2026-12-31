'use strict';
// Tools: the company's MCP servers as rows, each signed in its own way (tokenPage, command, mcpTool, none), connected
// only once its check passes, then registered with Claude Code at user scope. The mail server is
// test/fixtures/fakeMcpServer.js through node; fetch, the command runner and the terminal are fakes.
const assert = require('node:assert');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Tools, promptOf, platformKey, scrub, TOKEN_DIR, GITHUB_FIRST, NOT_INSTALLED, CATALOG_OFF, CATALOG_OFF_LEFT, FILTER_OFF } = require('../src/tools');
const { readCompany } = require('../src/company');
const EXAMPLE = require('./fixtures/exampleCompany');
const { ghWith, statusText } = require('./fakeGh');
const within = (p, ms = 1000) => Promise.race([p, new Promise((r) => setTimeout(() => r('timed out'), ms))]);

const FIXTURE = path.join(__dirname, 'fixtures', 'fakeMcpServer.js');
// secretFilter (note 722): docs as a tokenPage server started as a command, its token in its env, so the company file
// can flag it; this window's aw-mcp-filter shim, a file here, and another VS Code kind's (each has its own global
// storage), never looked at
const DOCS_STDIO = { type: 'stdio', command: '/opt/docs/docs-mcp', args: ['--stdio'], env: { DOCS_TOKEN: '${token}' } };
const SHIM_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-shim-'));
const SHIM = path.join(SHIM_DIR, 'aw-mcp-filter'), OTHER_SHIM = '/other/aw-mcp-filter';
fs.writeFileSync(SHIM, '');
const docsOwn = (token) => ({ type: 'stdio', command: '/opt/docs/docs-mcp', args: ['--stdio'], env: { DOCS_TOKEN: token } });
const docsFiltered = (token, shim = SHIM) => ({ type: 'stdio', command: shim, args: ['--name', 'docs', '--', '/opt/docs/docs-mcp', '--stdio'], env: { DOCS_TOKEN: token } });
const THEIRS = { type: 'stdio', command: '/usr/local/bin/their-docs', args: [], env: {} };
const theirsFiltered = { type: 'stdio', command: OTHER_SHIM, args: ['--name', 'docs', '--', '/usr/local/bin/their-docs'], env: {} };
const withDocs = (entry) => JSON.stringify({ mcpServers: { docs: entry } });
const temps = [SHIM_DIR];
const children = [];
process.on('exit', () => {
  children.forEach((c) => { if (c.exitCode === null && c.signalCode === null) c.kill('SIGKILL'); });
  temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true }));
});

// filtered: docs started as a command (DOCS_STDIO), with the company file's secretFilter set to it; filterShim: the
// Tools' (none given: its default)
function setup({ claudeJson, run, fetch, now, catalog, skillList, codex, filtered, filterShim } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-tools-'));
  temps.push(home);
  const data = JSON.parse(JSON.stringify(EXAMPLE));
  data.mcpServers[1].register = { type: 'stdio', command: process.execPath, args: [FIXTURE],
    env: { FAKE_MCP_TOKEN_FILE: path.join(home, '.example-token.json') } };
  if (catalog) data.mcpServers[0].skillCatalog = true;   // docs, a tokenPage server, as the company's skill catalog
  if (skillList) data.mcpServers[0].skillList = skillList;
  if (codex) Object.assign(data.mcpServers[0], { skillCatalog: true, codex });
  if (filtered !== undefined) Object.assign(data.mcpServers[0], { register: DOCS_STDIO, secretFilter: filtered });
  if (codex) data.mcpServers.push(data.mcpServers.shift());   // not the first of them
  const file = path.join(home, 'company.json');
  fs.writeFileSync(file, JSON.stringify(data));
  const company = readCompany(file, { home }).company;
  const claude = path.join(home, '.claude.json');
  if (claudeJson !== undefined) fs.writeFileSync(claude, claudeJson);
  const spawned = [];
  const spawn = (...a) => { const c = childProcess.spawn(...a); spawned.push(c); children.push(c); return c; };
  const changes = [];
  const fetches = [];
  const status = { code: 200 };
  const fakeFetch = fetch || (async (url, init) => { fetches.push({ url, init }); return { ok: status.code >= 200 && status.code < 300, status: status.code }; });
  const runs = [];
  const runResult = { code: 1, stderr: 'warming up\nnot signed in\n' };
  const fakeRun = run || (async (argv) => { runs.push(argv); return { ...runResult }; });
  const tools = new Tools({ company, home, fetch: fakeFetch, spawn, run: fakeRun, claudeJson: claude, onChange: (rows) => changes.push(rows),
    ...(now ? { now } : {}), ...(filterShim !== undefined ? { filterShim } : {}) });
  return { home, company, tools, claude, spawned, changes, fetches, status, runs, runResult };
}
const row = (tools, id) => tools.rows().find((r) => r.id === id);
// the tickets row's sign-in file, as its sign-in command leaves it: before it, the row's check isn't run
function ticketsSignedIn(s) {
  const f = path.join(s.home, '.t', 'credentials.json');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, '{}');
}
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
async function allGone(children) {
  const until = Date.now() + 3000;
  while (children.some((c) => c.exitCode === null && c.signalCode === null)) {
    if (Date.now() > until) assert.fail('a server process is still running 3 s later');
    await new Promise((r) => setTimeout(r, 20));
  }
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('promptOf picks the link and the code', () => {
  const t = 'To sign in, open https://login.example.com/device and enter code ABCD-1234.';
  assert.deepStrictEqual(promptOf(t), { text: t, url: 'https://login.example.com/device', code: 'ABCD-1234' });
  assert.deepStrictEqual(promptOf('Go to (https://a.example.com/x?y=1). Code: 9F2K'), { text: 'Go to (https://a.example.com/x?y=1). Code: 9F2K', url: 'https://a.example.com/x?y=1', code: '9F2K' });
  assert.deepStrictEqual(promptOf('nothing here'), { text: 'nothing here', url: '', code: '' });
  assert.strictEqual(TOKEN_DIR, '~/.config/agentic-works/tokens');
});

test('rows: all unknown, nothing spawned, no check at construction', async () => {
  const s = setup();
  assert.deepStrictEqual(s.tools.rows().map((r) => [r.id, r.kind, r.state, r.page, r.prompt, r.conflict, r.signedIn]), [
    ['docs', 'tokenPage', 'unknown', 'https://mcp.example.com/token', null, false, false],
    ['mail', 'mcpTool', 'unknown', '', null, false, false],
    ['tickets', 'command', 'unknown', '', null, false, false],
  ]);
  assert.strictEqual(row(s.tools, 'mail').name, 'Example Mail');
  assert.strictEqual(row(s.tools, 'mail').about, 'mail');
  await new Promise((r) => setTimeout(r, 50));
  assert.strictEqual(s.spawned.length, 0);
  assert.strictEqual(s.fetches.length + s.runs.length, 0);
  assert.strictEqual(s.tools.allConnected(), false);
});

test('checkAll: each row says why it is not connected', async () => {
  const s = setup();
  await s.tools.checkAll();
  const mail = row(s.tools, 'mail');
  assert.strictEqual(mail.state, 'notConnected');
  assert.strictEqual(mail.reason, 'Not signed in. Call login first.');
  assert.strictEqual(row(s.tools, 'tickets').reason, 'Not signed in yet.', 'no sign-in file: the check is not run');
  assert.strictEqual(row(s.tools, 'tickets').notYet, true, 'nothing tried yet');
  assert.strictEqual(row(s.tools, 'docs').notYet, true, 'no token yet');
  assert.strictEqual(mail.notYet, false, 'a check that ran and failed');
  assert.ok(!s.runs.some((a) => a[0].endsWith('t-login')), 'its error would only say to run the sign-in command');
  assert.strictEqual(row(s.tools, 'docs').state, 'notConnected');
  assert.strictEqual(s.fetches.length, 0, 'no request without a token');
  assert.ok(s.changes.some((rows) => rows.some((r) => r.state === 'checking')), 'checking is shown');
  assert.ok(!fs.existsSync(s.claude), 'nothing registered');
  await allGone(s.spawned);
});

test('a check sets checkedAt', async () => {
  const s = setup({ now: () => 1764000000000 });
  assert.strictEqual(row(s.tools, 'mail').checkedAt, null, 'not checked yet');
  await s.tools.check('mail');
  assert.strictEqual(row(s.tools, 'mail').checkedAt, 1764000000000);
  assert.strictEqual(row(s.tools, 'docs').checkedAt, null, "another row's check is its own");
  await allGone(s.spawned);
});

test('check: a command row signed in before runs its check; a failed check gives its last stderr line', async () => {
  const s = setup();
  ticketsSignedIn(s);
  await s.tools.check('tickets');
  assert.deepStrictEqual(s.runs[0], [path.join(s.home, '.local/bin/t-login'), '--status']);
  assert.strictEqual(row(s.tools, 'tickets').reason, 'not signed in', 'the command\'s last stderr line');
  assert.strictEqual(row(s.tools, 'tickets').notYet, false);
});

test('connect.button: the row carries the company file\'s label, else none', async () => {
  const s = setup();
  assert.strictEqual(row(s.tools, 'tickets').button, '');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-tools-'));
  temps.push(home);
  const data = JSON.parse(JSON.stringify(EXAMPLE));
  data.mcpServers.find((x) => x.id === 'tickets').connect.button = '  Sign in with Example  ';
  const file = path.join(home, 'company.json');
  fs.writeFileSync(file, JSON.stringify(data));
  const t = new Tools({ company: readCompany(file, { home }).company, home, run: async () => ({ code: 0 }), claudeJson: path.join(home, '.claude.json') });
  assert.strictEqual(row(t, 'tickets').button, 'Sign in with Example');
});

test('connectMcpTool: the prompt, then connected and registered', async () => {
  const s = setup();
  const prompts = [];
  const r = await s.tools.connectMcpTool('mail', { onPrompt: (p) => prompts.push(p) });
  assert.strictEqual(prompts.length, 1);
  assert.strictEqual(prompts[0].url, 'https://login.example.com/device');
  assert.strictEqual(prompts[0].code, 'ABCD-1234');
  assert.ok(s.changes.some((rows) => rows.some((x) => x.id === 'mail' && x.state === 'connecting' && x.prompt && x.prompt.code === 'ABCD-1234')));
  assert.strictEqual(r.state, 'connected', r.reason);
  assert.strictEqual(r.reason, '');
  assert.strictEqual(r.prompt, null);
  assert.ok(fs.existsSync(path.join(s.home, '.example-token.json')));
  const j = readJson(s.claude);
  assert.strictEqual(j.mcpServers.mail.command, process.execPath);
  assert.deepStrictEqual(j.mcpServers.mail.args, [FIXTURE]);
  assert.strictEqual(s.spawned.length, 2, 'one process for both calls, one for the check');
  await allGone(s.spawned);
});

test('saveToken: trimmed, checked with that token, saved only on a pass', async () => {
  const s = setup();
  s.status.code = 401;
  let r = await s.tools.saveToken('docs', ' bad\n');
  assert.strictEqual(r.state, 'notConnected');
  assert.strictEqual(r.reason, 'HTTP 401');
  assert.ok(!fs.existsSync(path.join(s.home, '.config/agentic-works/tokens/docs')), 'no token file');
  assert.ok(!fs.existsSync(s.claude));

  s.status.code = 200;
  r = await s.tools.saveToken('docs', ' tok\n');
  assert.strictEqual(r.state, 'connected');
  const f = path.join(s.home, '.config/agentic-works/tokens/docs');
  assert.strictEqual(fs.readFileSync(f, 'utf8'), 'tok\n');
  if (process.platform !== 'win32') {
    assert.strictEqual(fs.statSync(f).mode & 0o777, 0o600);
    assert.strictEqual(fs.statSync(path.dirname(f)).mode & 0o777, 0o700);
  }
  const req = s.fetches[s.fetches.length - 1];
  assert.strictEqual(req.url, 'https://mcp.example.com/mcp');
  assert.strictEqual(req.init.method, 'POST');
  assert.strictEqual(req.init.headers.Authorization, 'Bearer tok');
  assert.strictEqual(req.init.headers['Content-Type'], 'application/json');
  assert.strictEqual(req.init.headers.Accept, 'application/json, text/event-stream');
  const body = JSON.parse(req.init.body);
  assert.strictEqual(body.method, 'initialize');
  assert.strictEqual(body.jsonrpc, '2.0');
  assert.strictEqual(body.params.protocolVersion, '2025-06-18');
  assert.deepStrictEqual(readJson(s.claude).mcpServers.docs, { type: 'http', url: 'https://mcp.example.com/mcp', headers: { Authorization: 'Bearer tok' } });
  assert.ok(!/Bearer|"tok"|"bad"/.test(JSON.stringify(s.changes)), 'the token is never in a row');

  // a later check reads the saved token
  await s.tools.check('docs');
  assert.strictEqual(s.fetches[s.fetches.length - 1].init.headers.Authorization, 'Bearer tok');
  assert.strictEqual(row(s.tools, 'docs').state, 'connected');

  // a new token replaces Agentic Works' own entry: no conflict
  r = await s.tools.saveToken('docs', 'tok2');
  assert.strictEqual(r.conflict, false);
  assert.strictEqual(readJson(s.claude).mcpServers.docs.headers.Authorization, 'Bearer tok2');
  // an empty token is never checked or saved
  const n = s.fetches.length;
  r = await s.tools.saveToken('docs', '  \n');
  assert.strictEqual(r.state, 'notConnected');
  assert.strictEqual(s.fetches.length, n);
  assert.strictEqual(fs.readFileSync(f, 'utf8'), 'tok2\n');
});

test('a fetch that fails gives its message', async () => {
  const s = setup({ fetch: async () => { throw new Error('getaddrinfo ENOTFOUND mcp.example.com'); } });
  const r = await s.tools.saveToken('docs', 'tok');
  assert.strictEqual(r.state, 'notConnected');
  assert.ok(r.reason.includes('ENOTFOUND'), r.reason);
});

test('connectCommand: the terminal closing without the file, then the file appearing', async () => {
  const s = setup();
  const done = path.join(s.home, '.t', 'credentials.json');
  let argvs = [];
  let r = await s.tools.connectCommand('tickets', { runInTerminal: (argv) => { argvs.push(argv); return { closed: Promise.resolve() }; } });
  assert.deepStrictEqual(argvs, [[path.join(s.home, '.local/bin/t-login')]]);
  assert.strictEqual(r.state, 'notConnected');
  assert.ok(r.reason, 'it says why');
  assert.strictEqual(s.runs.length, 0, 'no check without the file');

  s.runResult.code = 0;
  r = await s.tools.connectCommand('tickets', { runInTerminal: () => {
    fs.mkdirSync(path.dirname(done), { recursive: true });
    fs.writeFileSync(done, '{}');
    return { closed: new Promise(() => {}) };
  } });
  assert.strictEqual(r.state, 'connected', r.reason);
  assert.strictEqual(s.runs.length, 1);
  assert.deepStrictEqual(readJson(s.claude).mcpServers.tickets, { type: 'stdio', command: '/opt/t/mcp', args: [], env: {} });
});

test('connectCommand, signing in again: an existing file is done only once it is rewritten, or the terminal closes', async () => {
  const s = setup();
  s.runResult.code = 0;
  s.tools.pollMs = 20;
  const done = path.join(s.home, '.t', 'credentials.json');
  fs.mkdirSync(path.dirname(done), { recursive: true });
  fs.writeFileSync(done, '{"old":1}');
  const old = new Date(Date.now() - 60000);
  fs.utimesSync(done, old, old);
  let rewritten = false;
  const p = s.tools.connectCommand('tickets', { runInTerminal: () => {
    setTimeout(() => { fs.writeFileSync(done, '{"new":1}'); rewritten = true; }, 150);
    return { closed: new Promise(() => {}) };
  } });
  await new Promise((r) => setTimeout(r, 80));
  assert.strictEqual(row(s.tools, 'tickets').state, 'connecting', 'still waiting: the file is the old one');
  assert.strictEqual(s.runs.length, 0);
  const r = await p;
  assert.ok(rewritten);
  assert.strictEqual(r.state, 'connected', r.reason);
  assert.strictEqual(s.runs.length, 1);

  // the terminal closes leaving the older file: it is checked, not taken as done
  fs.utimesSync(done, old, old);
  s.runResult.code = 1;
  let close;
  const q = s.tools.connectCommand('tickets', { runInTerminal: () => ({ closed: new Promise((res) => { close = res; }) }) });
  await new Promise((res) => setTimeout(res, 60));
  assert.strictEqual(row(s.tools, 'tickets').state, 'connecting');
  assert.strictEqual(row(s.tools, 'tickets').reason, 'If the sign-in failed, close its terminal to try again.', 'the waiting row says how to get out');
  close();
  const r2 = await q;
  assert.strictEqual(s.runs.length, 2, 'checked once the terminal closed');
  assert.strictEqual(r2.state, 'notConnected');
  assert.strictEqual(r2.reason, 'not signed in');
});

// Agentic Works may keep the old sign-in and renew it meanwhile (note 140): the file then has a new stamp, and kept_by
test('connectCommand, signing in again: the old sign-in renewed by its keeper meanwhile is not the new one, nor is no file', async () => {
  const s = setup();
  s.runResult.code = 0;
  s.tools.pollMs = 5;
  const done = path.join(s.home, '.t', 'credentials.json');
  fs.mkdirSync(path.dirname(done), { recursive: true });
  const write = (data) => fs.writeFileSync(done, JSON.stringify(data));
  const renew = (token) => write({ access_token: token, kept_by: { app: 'Acme Works', id: 'id-1' } });
  const open = () => ({ closed: new Promise(() => {}) });
  const { statSync } = fs;
  let looks = 0, ended = false;
  fs.statSync = (file, ...a) => { if (file === done) looks++; return statSync(file, ...a); };
  const waiting = async (what) => {   // it has looked at the file as it is now, and waits on
    for (looks = 0; looks < 4 && !ended;) await new Promise((r) => setTimeout(r, 5));
    assert.deepStrictEqual([row(s.tools, 'tickets').state, s.runs.length], ['connecting', 0], what);
  };
  try {
    renew('access-1');
    const p = s.tools.connectCommand('tickets', { runInTerminal: () => { renew('access-2, a longer one'); return open(); } })
      .then((r) => { ended = true; return r; });
    await waiting('renewed');
    fs.rmSync(done);
    await waiting('gone: the tool may delete the old one first');
    write({ access_token: 'access-3', refresh_token: 'long-3' });
    assert.strictEqual((await p).state, 'connected', "the user's own");
    assert.strictEqual(s.runs.length, 1);
  } finally { fs.statSync = statSync; }
  // one that exits with an error has failed, whatever its keeper wrote; and a terminal that closes has the file checked
  const failed = await s.tools.connectCommand('tickets', { runInTerminal: () => { renew('access-4'); return { ...open(), failed: Promise.resolve(1) }; } });
  assert.deepStrictEqual([failed.state, s.runs.length], ['notConnected', 1]);
  const closed = await s.tools.connectCommand('tickets', { runInTerminal: () => { renew('access-5, a longer one'); return { closed: Promise.resolve() }; } });
  assert.deepStrictEqual([closed.state, s.runs.length], ['connected', 2]);
});

test('connectCommand: a sign-in that exits with an error ends the wait at once, and its button tries again', async () => {
  const s = setup();
  s.tools.pollMs = 20;
  let starts = 0;
  const r = await within(s.tools.connectCommand('tickets', { runInTerminal: () => {
    starts++;
    return { closed: new Promise(() => {}), failed: Promise.resolve(1) };
  } }), 500);
  assert.notStrictEqual(r, 'timed out', 'no waiting for the terminal to close');
  assert.strictEqual(r.state, 'notConnected');
  assert.strictEqual(r.reason, "The sign-in stopped before it finished; its terminal says why. Press the button to try again.");
  assert.strictEqual(s.runs.length, 0, 'nothing to check');
  s.runResult.code = 0;
  const done = path.join(s.home, '.t', 'credentials.json');
  const r2 = await s.tools.connectCommand('tickets', { runInTerminal: () => {
    starts++;
    fs.mkdirSync(path.dirname(done), { recursive: true });
    fs.writeFileSync(done, '{}');
    return { closed: new Promise(() => {}), failed: new Promise(() => {}) };
  } });
  assert.strictEqual(starts, 2);
  assert.strictEqual(r2.state, 'connected', r2.reason);
});

test('connectCommand: polls for the file until it appears', async () => {
  const s = setup();
  s.runResult.code = 0;
  s.tools.pollMs = 20;
  const done = path.join(s.home, '.t', 'credentials.json');
  const r = await s.tools.connectCommand('tickets', { runInTerminal: () => {
    setTimeout(() => { fs.mkdirSync(path.dirname(done), { recursive: true }); fs.writeFileSync(done, '{}'); }, 60);
    return { closed: new Promise(() => {}) };
  } });
  assert.strictEqual(r.state, 'connected', r.reason);
});

test('a check command that does not exist: "not found"', async () => {
  const s = setup();
  ticketsSignedIn(s);
  const tools = new Tools({ company: s.company, home: s.home, claudeJson: s.claude, onChange: () => {} });
  const r = await tools.check('tickets');
  assert.strictEqual(r.state, 'notConnected');
  assert.ok(r.reason.includes('not found'), r.reason);
  assert.ok(r.reason.includes('t-login'), r.reason);
});

test('the default runner: exit 0 passes, otherwise the last stderr line', async () => {
  const s = setup();
  const data = { name: 'R', mcpServers: [
    { id: 'ok', name: 'ok', about: '', register: { type: 'stdio', command: '/x' }, connect: { kind: 'none', check: { command: [process.execPath, '-e', '0'] } } },
    { id: 'no', name: 'no', about: '', register: { type: 'stdio', command: '/x' }, connect: { kind: 'none', check: { command: [process.execPath, '-e', 'console.error("one\\ntwo"); process.exit(2)'] } } },
  ] };
  const f = path.join(s.home, 'r.json');
  fs.writeFileSync(f, JSON.stringify(data));
  const tools = new Tools({ company: readCompany(f, { home: s.home }).company, home: s.home, claudeJson: s.claude, onChange: () => {} });
  assert.strictEqual((await tools.connectNone('ok')).state, 'connected');
  const no = await tools.connectNone('no');
  assert.strictEqual(no.state, 'notConnected');
  assert.strictEqual(no.reason, 'two');
});

test('none without a check: always connected; doneWhen without a check: the file', async () => {
  const s = setup();
  const data = { name: 'N', mcpServers: [
    { id: 'plain', name: 'p', about: '', register: { type: 'http', url: 'https://p.example.com/mcp' } },
    { id: 'filed', name: 'f', about: '', register: { type: 'stdio', command: '/x' }, connect: { kind: 'command', command: ['/x'], doneWhen: { file: '~/f' } } },
  ] };
  const f = path.join(s.home, 'n.json');
  fs.writeFileSync(f, JSON.stringify(data));
  const tools = new Tools({ company: readCompany(f, { home: s.home }).company, home: s.home, claudeJson: s.claude, onChange: () => {} });
  assert.strictEqual((await tools.connectNone('plain')).state, 'connected');
  assert.strictEqual((await tools.check('filed')).state, 'notConnected');
  fs.writeFileSync(path.join(s.home, 'f'), '');
  assert.strictEqual((await tools.check('filed')).state, 'connected');
  assert.deepStrictEqual(Object.keys(readJson(s.claude).mcpServers), ['plain', 'filed']);
});

test('a different entry already in ~/.claude.json: conflict until replaceRegistration', async () => {
  const mine = { type: 'http', url: 'https://other.example.com/mcp', headers: {} };
  const s = setup({ claudeJson: JSON.stringify({ mcpServers: { docs: mine } }) });
  const r = await s.tools.saveToken('docs', 'tok');
  assert.strictEqual(r.state, 'notConnected', 'not connected while Claude Code has another entry');
  assert.strictEqual(r.signedIn, true);
  assert.strictEqual(r.conflict, true);
  assert.ok(r.reason.includes('already has a different server named docs'), r.reason);
  assert.deepStrictEqual(readJson(s.claude).mcpServers.docs, mine, 'left as it was');
  assert.strictEqual(fs.readFileSync(path.join(s.home, '.config/agentic-works/tokens/docs'), 'utf8'), 'tok\n', 'the token is kept for Replace');
  // the conflict stays across a later check, until Replace
  assert.strictEqual((await s.tools.check('docs')).conflict, true);
  const after = await s.tools.replaceRegistration('docs');
  assert.strictEqual(after.conflict, false);
  assert.strictEqual(after.state, 'connected');
  assert.strictEqual(after.reason, '');
  assert.strictEqual(readJson(s.claude).mcpServers.docs.headers.Authorization, 'Bearer tok');
});

test('a skill catalog turned off in the sidebar: signed in, but never registered, and taken out by applyCatalog', async () => {
  const { chooseCatalog } = require('../src/skillChoices');
  const s = setup({ catalog: true });
  // on (the default): registered as any other row
  assert.strictEqual((await s.tools.saveToken('docs', 'tok')).state, 'connected');
  assert.strictEqual(readJson(s.claude).mcpServers.docs.headers.Authorization, 'Bearer tok');
  // turned off: applyCatalog takes Agentic Works' entry out; the token is kept
  chooseCatalog(s.home, 'docs', false);
  const off = await s.tools.applyCatalog('docs');
  assert.strictEqual(off.state, 'connected');
  assert.strictEqual(off.reason, CATALOG_OFF);
  assert.strictEqual(off.reason, "Signed in. Off in the MCP list, so Claude isn't given it.");
  assert.ok(!('docs' in (readJson(s.claude).mcpServers || {})), 'taken out of ~/.claude.json');
  assert.strictEqual(fs.readFileSync(path.join(s.home, '.config/agentic-works/tokens/docs'), 'utf8'), 'tok\n', 'the token is kept');
  // while off, a check, a new token and Replace never register it
  assert.strictEqual((await s.tools.check('docs')).reason, CATALOG_OFF);
  assert.strictEqual((await s.tools.saveToken('docs', 'tok2')).reason, CATALOG_OFF);
  assert.strictEqual((await s.tools.replaceRegistration('docs')).reason, CATALOG_OFF);
  assert.ok(!('docs' in (readJson(s.claude).mcpServers || {})), 'still not registered');
  // turned on again: checked with the saved token and registered
  chooseCatalog(s.home, 'docs', true);
  const on = await s.tools.applyCatalog('docs');
  assert.strictEqual(on.state, 'connected');
  assert.strictEqual(on.reason, '');
  assert.strictEqual(readJson(s.claude).mcpServers.docs.headers.Authorization, 'Bearer tok2');
});

test('catalogList: the catalog\'s skills, fetched with its saved token in its headers, the newest version of each name', async () => {
  const LIST = 'https://mcp.example.com/skills/list';
  const answers = [];
  const fetches = [];
  const fetch = async (url, init) => {
    fetches.push({ url, init });
    const a = answers.shift();
    if (a instanceof Error) throw a;
    return { ok: a.status >= 200 && a.status < 300, status: a.status, json: async () => { if (a.text !== undefined) throw new SyntaxError('Unexpected token'); return a.body; } };
  };
  const s = setup({ catalog: true, skillList: { url: LIST, open: ['platform'] }, fetch });
  // no token saved yet: nothing is asked
  assert.deepStrictEqual(await s.tools.catalogList(), { error: 'not signed in yet' });
  assert.strictEqual(fetches.length, 0);
  fs.mkdirSync(path.join(s.home, '.config/agentic-works/tokens'), { recursive: true });
  fs.writeFileSync(path.join(s.home, '.config/agentic-works/tokens/docs'), 'tok\n');
  answers.push({ status: 200, body: [
    { name: 'data-load', semanticVersion: '1.2.0', category: 'platform', description: 'Load data.', core: false, type: 'skill' },
    { name: 'data-load', semanticVersion: '1.10.0', category: 'platform', description: 'Load data, newer.' },
    { name: 'data-load', semanticVersion: '1.9.3', category: 'platform', description: 'Load data, older.' },
    { name: 'review-pr', semanticVersion: '0.1.0', description: 'Review a PR.' },
    { name: 'notes', semanticVersion: 2, category: 'other', description: 'Keep notes.' },   // no text: it has none
    { name: '', semanticVersion: '1.0.0' }, 'not an entry', { semanticVersion: '1.0.0' },
  ] });
  assert.deepStrictEqual(await s.tools.catalogList(), { skills: [
    { name: 'data-load', version: '1.10.0', group: 'platform', description: 'Load data, newer.' },
    { name: 'review-pr', version: '0.1.0', group: '', description: 'Review a PR.' },
    { name: 'notes', version: '', group: 'other', description: 'Keep notes.' },
  ] });
  assert.strictEqual(fetches[0].url, LIST);
  assert.strictEqual(fetches[0].init.method, 'GET');
  assert.strictEqual(fetches[0].init.headers.Authorization, 'Bearer tok', 'the register\'s headers, the saved token in them');
  // a time limit: a server that never answers isn't waited on for ever
  assert.ok(fetches[0].init.signal instanceof AbortSignal, 'the fetch is given a signal');
  assert.strictEqual(fetches[0].init.signal.aborted, false, 'not aborted as it is asked');
  // what went wrong, in words, and never the token
  answers.push({ status: 401 });
  assert.deepStrictEqual(await s.tools.catalogList(), { error: 'HTTP 401' });
  answers.push({ status: 200, body: { skills: [] } });
  assert.deepStrictEqual(await s.tools.catalogList(), { error: 'the answer is not a list' });
  answers.push({ status: 200, text: '<html>' });
  assert.deepStrictEqual(await s.tools.catalogList(), { error: 'the answer is not JSON' });
  answers.push(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }));
  assert.deepStrictEqual(await s.tools.catalogList(), { error: 'no answer in 10 s' });
  answers.push(new Error('getaddrinfo ENOTFOUND mcp.example.com'));
  assert.deepStrictEqual(await s.tools.catalogList(), { error: 'getaddrinfo ENOTFOUND mcp.example.com' });
  // a failure whose words hold the saved token, in its message or its cause, comes back without it (a token scrub()
  // alone doesn't know)
  fs.writeFileSync(path.join(s.home, '.config/agentic-works/tokens/docs'), 'acme7Q2xZ\n');
  answers.push(new Error('bad header value Bearer acme7Q2xZ'));
  assert.deepStrictEqual(await s.tools.catalogList(), { error: 'bad header value Bearer …' });
  answers.push(Object.assign(new Error('fetch failed'), { cause: new Error('refused for acme7Q2xZ') }));
  assert.deepStrictEqual(await s.tools.catalogList(), { error: 'fetch failed: refused for …' });
  // a catalog that nobody has to sign in to is asked without a token
  const free = setup({ catalog: true, skillList: { url: LIST }, fetch });
  free.company.mcpServers[0].register.headers = {};
  answers.push({ status: 200, body: [] });
  assert.deepStrictEqual([await free.tools.catalogList(), fetches.at(-1).init.headers], [{ skills: [] }, { Accept: 'application/json' }]);
  // no list in the company file, or no catalog: nothing to list
  assert.strictEqual(await setup({ catalog: true }).tools.catalogList(), null);
  assert.strictEqual(await setup().tools.catalogList(), null);
});

test('catalogList: a redirect is followed, but no header goes to another origin, nor anything on from https to http', async () => {
  const LIST = 'https://mcp.example.com/skills/list', MOVED = 'https://mcp.example.com/v2/list', FAR = 'https://files.example.net/list?for=me';
  const ALL = 'https://mcp.example.com/v2/all';   // where `all` leads from MOVED, not from LIST
  let ways, asked;
  const fetch = async (url, { redirect, headers, signal }) => {
    asked.push([url, headers.Authorization, headers['X-Key'], headers.Accept, redirect, signal instanceof AbortSignal]);
    const to = ways[url];
    return to === undefined ? new Response('[{"name":"review","semanticVersion":"1.0.0"}]') : new Response(null, { status: 302, headers: to ? { Location: to } : {} });
  };
  const s = setup({ catalog: true, skillList: { url: LIST }, fetch });
  s.company.mcpServers[0].register.headers['X-Key'] = '${token}';   // a key may have any name: fetch itself would take it along
  fs.mkdirSync(path.join(s.home, '.config/agentic-works/tokens'), { recursive: true });
  fs.writeFileSync(path.join(s.home, '.config/agentic-works/tokens/docs'), 'tok\n');
  const get = async (where) => { ways = where; asked = []; return s.tools.catalogList(); };
  assert.deepStrictEqual(await get({ [LIST]: '/v2/list', [MOVED]: 'all', [ALL]: FAR }), { skills: [{ name: 'review', version: '1.0.0', group: '', description: '' }] });
  assert.deepStrictEqual(asked, [[LIST, 'Bearer tok', 'tok'], [MOVED, 'Bearer tok', 'tok'], [ALL, 'Bearer tok', 'tok'], [FAR, undefined, undefined]].map((a) => [...a, 'application/json', 'manual', true]));
  // one that leads nowhere, or on to http, isn't followed; nor more than five in a row
  for (const to of ['', 'http://mcp.example.com/v2/list', 'file:///list']) assert.deepStrictEqual([await get({ [LIST]: to }), asked.length], [{ error: 'HTTP 302' }, 1], to);
  assert.deepStrictEqual([await get({ [LIST]: LIST }), asked.length], [{ error: 'HTTP 302' }, 6]);
  assert.deepStrictEqual([await get({ [LIST]: 'https://' }), asked.length], [{ error: 'Invalid URL' }, 1]);
});

// The company's server that Codex tabs have too (note 823): its MCP address answered by `how`, a method's name to the
// answer's body, a status or an error, by a fetch that keeps what was asked
function mcpServer(how) {
  const asked = [];
  const fetch = async (url, init) => {
    if (init.method === 'DELETE') { asked.push(['DELETE', init.headers.Authorization, url, init.headers['Mcp-Session-Id']]); return new Response(null, { status: 204 }); }
    const m = JSON.parse(init.body);
    asked.push([m.method, init.headers.Authorization, url, m.params]);
    if (m.id === undefined) return new Response(null, { status: 202 });
    const a = typeof how[m.method] === 'function' ? await how[m.method](m.params) : how[m.method];
    if (a instanceof Error) throw a;
    if (typeof a === 'number') return new Response(null, { status: a });
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: a }), { status: 200, headers: { 'Content-Type': 'application/json', ...(how.session ? { 'Mcp-Session-Id': how.session } : {}) } });
  };
  return { fetch, asked, methods: () => asked.splice(0).map((x) => x[0]) };
}
const HELLO = { protocolVersion: '2025-06-18', capabilities: {}, instructions: 'The docs.' };
const tool = (name) => ({ name, inputSchema: { type: 'object' } });
const signInToDocs = (home, token = 'made-up-token-1') => { fs.mkdirSync(path.join(home, '.config/agentic-works/tokens'), { recursive: true }); fs.writeFileSync(path.join(home, '.config/agentic-works/tokens/docs'), token + '\n'); };

// the list asked for as the window does for a Codex tab: of the server as the company file has it by then
const docsOf = (s) => s.company.mcpServers.find((x) => x.id === 'docs');
const askList = (s) => s.tools.refreshCodexList(docsOf(s));

test('refreshCodexList: the tools of the server that Codex tabs have too, asked for with its token and saved', async () => {
  let at = 1e12;
  const first = { name: 'search', description: 'x', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true }, _meta: {} }, how = { initialize: HELLO,
    'tools/list': (p) => (p && p.cursor === 'b' ? { tools: [tool('ask'), null, tool(''), { name: 'bare' }] } : { tools: [first], nextCursor: 'b' }) };
  const m = mcpServer(how), s = setup({ codex: {}, fetch: m.fetch, now: () => at });
  const list = path.join(s.home, '.cache/agentic-works/company-servers/docs.json');
  assert.deepStrictEqual([await askList(s), m.asked], [null, []], 'not signed in: nothing is asked');
  signInToDocs(s.home);
  // a copy of a skill that nobody has used for long goes as the list is saved
  const old = path.join(s.home, '.cache/agentic-works/codex-skills/docs/seed-data/0123456789ab'); fs.mkdirSync(old, { recursive: true }); fs.utimesSync(old, 1e9 - 31 * 86400, 1e9 - 31 * 86400);
  const young = `${old.slice(0, -1)}c`; fs.mkdirSync(young); fs.utimesSync(young, 1e9 - 29 * 86400, 1e9 - 29 * 86400);
  const url = EXAMPLE.mcpServers[0].register.url, both = [askList(s), askList(s)];   // two tabs at once
  assert.deepStrictEqual(await Promise.all(both), [{ tools: 2 }, { tools: 2 }]);
  assert.deepStrictEqual(m.asked.splice(0).map((x) => [x[0], x[1], x[2]]), ['initialize', 'notifications/initialized', 'tools/list', 'tools/list'].map((x) => [x, 'Bearer made-up-token-1', url]));
  assert.deepStrictEqual(readJson(list), { url, at, instructions: 'The docs.', tools: [{ name: 'search', description: 'x', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } }, tool('ask')] });
  assert.deepStrictEqual([fs.existsSync(old), fs.existsSync(young)], [false, true]);
  // the Agents part's own look at it, before a turn
  const { serverNow } = require('../parts/agents/src/companyServer');
  assert.strictEqual(serverNow({ company: s.company, home: s.home, now: at }).settings.url, url, 'the two agree on where the token and the list are');
  // once a day
  at += 86400e3 - 1; assert.deepStrictEqual([await askList(s), m.methods()], [null, []]);
  at += 2; assert.deepStrictEqual([await askList(s), m.methods().length], [{ tools: 2 }, 4]);
  // another address in the company file by now: asked for there at once, young as the list is
  const elsewhere = 'https://new.example.com/mcp', docs = docsOf(s); m.methods();
  assert.deepStrictEqual(await s.tools.refreshCodexList({ ...docs, register: { ...docs.register, url: elsewhere } }), { tools: 2 });
  assert.deepStrictEqual([m.asked.splice(0).map((x) => x[2]), readJson(list).url], [Array(4).fill(elsewhere), elsewhere]);
  // off in the MCP list, or no codex in the company file
  at += 2 * 86400e3; require('../src/skillChoices').chooseCatalog(s.home, 'docs', false);
  assert.deepStrictEqual([await askList(s), m.methods()], [null, []]);
  // and the row says that neither agent is given it
  for (const r of [await s.tools.check('docs'), await s.tools.applyCatalog('docs'), await s.tools.replaceRegistration('docs')]) {
    assert.deepStrictEqual([r.state, r.reason], ['connected', 'Signed in. Off in the MCP list, so no agent is given it.']);
  }
  fs.writeFileSync(s.claude, '{'); assert.match((await s.tools.check('docs')).reason, /so no agent is given it\. Claude Code's settings couldn't be read: /);
  await new Promise((r) => setTimeout(r, 20)); assert.ok(!m.methods().includes('tools/list'), 'nor is its list asked for after a check');
  const none = mcpServer(how), t = setup({ catalog: true, fetch: none.fetch }); signInToDocs(t.home);
  assert.deepStrictEqual([await askList(t), none.asked], [null, []]);
});

test('refreshCodexList: a failure in words, the old list kept, and a minute before the next try', async () => {
  let at = 1e12;
  const how = { initialize: HELLO, 'tools/list': { tools: [tool('a')] } }, m = mcpServer(how), s = setup({ codex: {}, fetch: m.fetch, now: () => at });
  signInToDocs(s.home);
  const list = path.join(s.home, '.cache/agentic-works/company-servers/docs.json');
  assert.deepStrictEqual(await askList(s), { tools: 1 });
  const had = fs.readFileSync(list, 'utf8'); m.methods();
  for (const [bad, said, n = 3] of [[401, '401'], [new Error('getaddrinfo ENOTFOUND for made-up-token-1'), 'getaddrinfo ENOTFOUND for \u2026'], [{ tools: 'x' }, 'its answer has no tools'], [{ tools: [{ name: 'bare' }] }, 'its answer has no tools'],
    [(p) => (p ? { tools: 'x' } : { tools: [tool('b')], nextCursor: '2' }), 'its answer has no tools', 4]]) {
    at += 2 * 86400e3; how['tools/list'] = bad;
    assert.deepStrictEqual([await askList(s), m.methods().length], [{ error: said }, n]);
    at += 59e3; assert.deepStrictEqual([await askList(s), m.methods()], [null, []], 'not again at once');
    at += 2e3; assert.deepStrictEqual([await askList(s), m.methods().length > 0], [{ error: said }, true]);
    assert.strictEqual(fs.readFileSync(list, 'utf8'), had);
  }
  // a server that gives a session is told when it is done with, after a failure too
  how.session = 's-1'; m.methods();
  for (const [answer, said] of [[503, { error: 'HTTP 503' }], [{ tools: [tool('a')] }, { tools: 1 }]]) {
    at += 2 * 86400e3; how['tools/list'] = answer;
    assert.deepStrictEqual([await askList(s), m.asked.at(-1), m.methods()], [said, ['DELETE', 'Bearer made-up-token-1', docsOf(s).register.url, 's-1'], ['initialize', 'notifications/initialized', 'tools/list', 'DELETE']]);
  }
  how.session = '';
  // a page that leads to itself ends
  let pages = 0; at += 2 * 86400e3; how['tools/list'] = () => { pages++; return { tools: [tool('a')], nextCursor: 'again' }; };
  assert.deepStrictEqual([await askList(s), pages], [{ tools: 50 }, 50]);
});

test('a passed check has the list for Codex tabs asked for anew in the background, a failure a moment ago or not', async () => {
  const how = { initialize: 503, 'tools/list': { tools: [tool('search')] } }, m = mcpServer(how), s = setup({ codex: {}, fetch: m.fetch });
  const list = path.join(s.home, '.cache/agentic-works/company-servers/docs.json');
  signInToDocs(s.home);
  assert.deepStrictEqual(await askList(s), { error: 'HTTP 503' });
  how.initialize = HELLO; m.methods();
  ticketsSignedIn(s); s.runResult.code = 0;
  assert.deepStrictEqual([(await s.tools.check('tickets')).state, m.methods()], ['connected', []], 'another server\'s says nothing of this one');
  assert.strictEqual((await s.tools.saveToken('docs', 'made-up-token-2')).state, 'connected');
  assert.strictEqual(fs.existsSync(list), false, 'the row doesn\'t wait for it');
  const tools = () => (fs.existsSync(list) ? readJson(list).tools.map((t) => t.name) : []);
  const has = async (n) => { for (let i = 0; i < 200 && tools().length !== n; i++) await new Promise((r) => setTimeout(r, 5)); return tools(); };
  assert.deepStrictEqual(await has(1), ['search']);
  assert.strictEqual(m.asked.at(-1)[1], 'Bearer made-up-token-2');
  // young as that one is, the next check asks again: the way to what the server has given the user since
  how['tools/list'] = { tools: [tool('search'), tool('ask')] };
  assert.strictEqual((await s.tools.check('docs')).state, 'connected');
  assert.deepStrictEqual(await has(2), ['search', 'ask']);
});

test('a sign-in while the list is being asked for: asked for again with the new token, once the first has ended', async () => {
  let letGo; const held = new Promise((r) => { letGo = r; });
  const old = 'Bearer made-up-token-1', now = 'Bearer made-up-token-2';
  const m = mcpServer({ initialize: async () => { if (m.asked.at(-1)[1] !== old) return HELLO; await held; return 401; }, 'tools/list': { tools: [tool('search')] } });
  const s = setup({ codex: {}, fetch: m.fetch });
  signInToDocs(s.home);
  const first = askList(s);
  for (let i = 0; i < 200 && !m.asked.length; i++) await new Promise((r) => setTimeout(r, 5));
  ticketsSignedIn(s); s.runResult.code = 0; await s.tools.check('tickets');
  const other = askList(s);   // another server's check between: a tab still gets this one's answer
  assert.strictEqual((await s.tools.saveToken('docs', 'made-up-token-2')).state, 'connected');
  assert.deepStrictEqual(m.asked.splice(1).map((x) => [x[0], x[1]]), [['initialize', now]], 'the check\'s own; the list, one at a time');
  const tab = askList(s);   // a tab, meanwhile: the new sign-in's answer is its answer
  letGo();
  assert.deepStrictEqual([await first, await other], [{ error: '401' }, { error: '401' }]);
  assert.deepStrictEqual(await Promise.all([tab, askList(s)]), [{ tools: 1 }, { tools: 1 }], 'and a tab that comes as the first has ended');
  assert.deepStrictEqual(m.asked.map((x) => [x[0], x[1]]), [['initialize', old], ['initialize', now], ['notifications/initialized', now], ['tools/list', now]]);
  assert.strictEqual(await askList(s), null, 'and then it is young');
});

test('a skill catalog turned off: an entry of that name that is not Agentic Works\' own is left', async () => {
  const { chooseCatalog } = require('../src/skillChoices');
  const mine = { type: 'http', url: 'https://other.example.com/mcp', headers: {} };
  const s = setup({ catalog: true, claudeJson: JSON.stringify({ mcpServers: { docs: mine } }) });
  chooseCatalog(s.home, 'docs', false);
  await s.tools.applyCatalog('docs');
  assert.deepStrictEqual(readJson(s.claude).mcpServers.docs, mine);
});

test('a skill catalog turned off whose entry is no longer what Agentic Works would write: the row says it is still there', async () => {
  const { chooseCatalog } = require('../src/skillChoices');
  // registered before the company file changed the server's address: not this entry, so not taken out
  const s = setup({ catalog: true });
  assert.strictEqual((await s.tools.saveToken('docs', 'tok')).state, 'connected');
  const was = readJson(s.claude).mcpServers.docs;
  fs.writeFileSync(s.claude, JSON.stringify({ mcpServers: { docs: { ...was, url: 'https://old.example.com/mcp' } } }));
  chooseCatalog(s.home, 'docs', false);
  const off = await s.tools.applyCatalog('docs');
  assert.strictEqual(off.reason, CATALOG_OFF_LEFT('docs'));
  assert.strictEqual(off.reason, "Signed in. Off in the MCP list, but Claude Code still has a server named docs that isn't as Agentic Works would write it; it was left as it is.");
  assert.strictEqual(readJson(s.claude).mcpServers.docs.url, 'https://old.example.com/mcp', 'left as it is');
  assert.strictEqual((await s.tools.check('docs')).reason, CATALOG_OFF_LEFT('docs'), 'a check says so too');
});

test('a skill catalog turned off during a sign-in: taken out at once', async () => {
  const { chooseCatalog } = require('../src/skillChoices');
  const s = setup({ catalog: true });
  await s.tools.saveToken('docs', 'tok');
  s.tools._set('docs', { state: 'checking' });   // a check or sign-in under way
  chooseCatalog(s.home, 'docs', false);
  await s.tools.applyCatalog('docs');
  assert.ok(!('docs' in (readJson(s.claude).mcpServers || {})), 'taken out while busy');
  assert.strictEqual(row(s.tools, 'docs').state, 'checking', 'the row is the sign-in\'s to finish');
});

test('a skill catalog turned on: checked, never downloaded', async () => {
  const s = setup({ catalog: true });
  let installs = 0;
  s.tools._install = async () => { installs += 1; return true; };
  await s.tools.applyCatalog('docs');
  assert.strictEqual(installs, 0);
});

test('a skill catalog turned on with no token: not connected, nothing to sign in with yet', async () => {
  const s = setup({ catalog: true });
  const r = await s.tools.applyCatalog('docs');
  assert.strictEqual(r.state, 'notConnected');
  assert.strictEqual(r.notYet, true);
});

test('allConnected: false while a signed-in row is in conflict or its registration failed', async () => {
  const s = setup({ claudeJson: JSON.stringify({ mcpServers: { tickets: { type: 'stdio', command: '/other', args: [], env: {} } } }) });
  s.runResult.code = 0;
  await s.tools.saveToken('docs', 'tok');
  await s.tools.connectMcpTool('mail', { onPrompt: () => {} });
  ticketsSignedIn(s);
  await s.tools.check('tickets');
  assert.strictEqual(row(s.tools, 'docs').state, 'connected');
  assert.strictEqual(row(s.tools, 'mail').state, 'connected');
  assert.strictEqual(row(s.tools, 'tickets').conflict, true);
  assert.strictEqual(s.tools.allConnected(), false);
  await s.tools.replaceRegistration('tickets');
  assert.strictEqual(s.tools.allConnected(), true);
  // a ~/.claude.json that stops parsing: the next check is not connected
  fs.writeFileSync(s.claude, '{');
  await s.tools.check('docs');
  assert.strictEqual(row(s.tools, 'docs').state, 'notConnected');
  assert.strictEqual(row(s.tools, 'docs').signedIn, true);
  assert.strictEqual(s.tools.allConnected(), false);
});

test('a ~/.claude.json that does not parse: left alone, and the row says so', async () => {
  const s = setup({ claudeJson: '{' });
  const r = await s.tools.saveToken('docs', 'tok');
  assert.strictEqual(r.state, 'notConnected');
  assert.strictEqual(r.signedIn, true);
  assert.ok(r.reason.includes('is not a JSON object; it was left alone'), r.reason);
  assert.strictEqual(fs.readFileSync(s.claude, 'utf8'), '{');
});

test('rowForTokenFile, and allConnected once all three pass', async () => {
  const s = setup();
  assert.strictEqual(s.tools.rowForTokenFile(path.join(s.home, '.example-token.json')), 'mail');
  assert.strictEqual(s.tools.rowForTokenFile(path.join(s.home, '.t', 'credentials.json')), 'tickets');
  assert.strictEqual(s.tools.rowForTokenFile(path.join(s.home, 'other')), null);
  assert.strictEqual(s.tools.allConnected(), false);
  await s.tools.saveToken('docs', 'tok');
  assert.strictEqual(s.tools.allConnected(), false);
  await s.tools.connectMcpTool('mail', { onPrompt: () => {} });
  assert.strictEqual(s.tools.allConnected(), false);
  s.runResult.code = 0;
  ticketsSignedIn(s);
  await s.tools.check('tickets');
  assert.strictEqual(s.tools.allConnected(), true);
  s.tools.dispose();
});

test('a server that exits at once: the row says why, nothing left running', async () => {
  const s = setup();
  s.company.mcpServers[1].register.env.FAKE_MCP_MODE = 'exit';
  const r = await s.tools.connectMcpTool('mail', { onPrompt: () => assert.fail('no prompt') });
  assert.strictEqual(r.state, 'notConnected');
  assert.strictEqual(r.reason, 'the server exited');
  await allGone(s.spawned);
});

// ---- secretFilter (note 722): a flagged server is given to Claude Code as aw-mcp-filter's entry when this window has
// the shim. A filter entry counts as the entry it wraps, whatever its shim (claudeMcp.js).

// docs' token, as saveToken leaves it
function savedToken(s, token) {
  const f = path.join(s.home, '.config/agentic-works/tokens/docs');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, token + '\n');
}
// docs connected with `token`: checked with the one saved, or `token` saved over the one before
const connectDocs = (s, saved, token) => (saved === token ? s.tools.check('docs') : s.tools.saveToken('docs', token));
const TOKENS = [['tok', 'tok'], ['old', 'new']];   // [saved, now]: this token, and the one before

test('secretFilter: connecting a flagged server writes the filter entry; with no shim, its own', async () => {
  const s = setup({ filtered: true, filterShim: SHIM });
  const r = await s.tools.saveToken('docs', 'tok');
  assert.deepStrictEqual([r.state, r.conflict, r.reason], ['connected', false, '']);
  assert.deepStrictEqual(readJson(s.claude).mcpServers.docs, docsFiltered('tok'));
  for (const opts of [{ filterShim: null }, {}]) {   // no shim (Windows, no global storage), and Tools' default
    const n = setup({ filtered: true, ...opts });
    assert.strictEqual((await n.tools.saveToken('docs', 'tok')).state, 'connected');
    assert.deepStrictEqual(readJson(n.claude).mcpServers.docs, docsOwn('tok'), JSON.stringify(opts));
  }
  const u = setup({ filtered: false, filterShim: SHIM });
  await u.tools.saveToken('docs', 'tok');
  assert.deepStrictEqual(readJson(u.claude).mcpServers.docs, docsOwn('tok'), 'not flagged: its own');
});

test('secretFilter: with no shim file (the Agents part off), the filter entry is written all the same, and the row says why', async () => {
  const missing = path.join(SHIM_DIR, 'off', 'aw-mcp-filter');
  const s = setup({ filtered: true, filterShim: missing });
  const r = await s.tools.saveToken('docs', 'tok');
  assert.deepStrictEqual([r.state, r.signedIn, r.conflict, r.reason], ['notConnected', true, false, FILTER_OFF]);
  assert.match(FILTER_OFF, /^Signed in, but its secret filter needs the Agents part on\b/);
  assert.deepStrictEqual(readJson(s.claude).mcpServers.docs, docsFiltered('tok', missing), 'written (Ruling 20)');
  // the shim there (the Agents part started): the next check connects it
  fs.mkdirSync(path.dirname(missing));
  fs.writeFileSync(missing, '');
  const again = await s.tools.check('docs');
  assert.deepStrictEqual([again.state, again.reason], ['connected', '']);
  fs.rmSync(path.dirname(missing), { recursive: true });
  // Replace: written, and the row says why
  const t = setup({ filtered: true, filterShim: missing, claudeJson: withDocs(THEIRS) });
  assert.strictEqual((await t.tools.saveToken('docs', 'tok')).conflict, true);
  const after = await t.tools.replaceRegistration('docs');
  assert.deepStrictEqual([after.state, after.signedIn, after.conflict, after.reason], ['notConnected', true, false, FILTER_OFF]);
  assert.deepStrictEqual(readJson(t.claude).mcpServers.docs, docsFiltered('tok', missing));
  // a server the company file doesn't flag, or no shim named (its own entry): nothing to say
  for (const [filtered, filterShim] of [[false, missing], [true, null]]) {
    const u = setup({ filtered, filterShim });
    const ok = await u.tools.saveToken('docs', 'tok');
    assert.deepStrictEqual([ok.state, ok.reason], ['connected', ''], JSON.stringify({ filtered, filterShim }));
  }
});

test('secretFilter: the sign-in and the check run the server itself; Claude Code is given the filter in front of it', async () => {
  const s = setup({ filterShim: SHIM });
  s.company.mcpServers[1].secretFilter = true;   // mail, an mcpTool server
  const r = await s.tools.connectMcpTool('mail', { onPrompt: () => {} });
  assert.strictEqual(r.state, 'connected', r.reason);
  assert.ok(s.spawned.length > 0 && s.spawned.every((c) => c.spawnfile === process.execPath), 'never the shim, which needs a window');
  const mail = readJson(s.claude).mcpServers.mail;
  assert.deepStrictEqual([mail.command, mail.args], [SHIM, ['--name', 'mail', '--', process.execPath, FIXTURE]]);
  assert.deepStrictEqual(mail.env, s.company.mcpServers[1].register.env, 'its env as it was');
  await allGone(s.spawned);
});

test('secretFilter: its own entry, written before with this token or the one before, moves to the filter entry', async () => {
  for (const [saved, token] of TOKENS) {
    const s = setup({ filtered: true, filterShim: SHIM, claudeJson: withDocs(docsOwn(saved)) });
    savedToken(s, saved);
    const r = await connectDocs(s, saved, token);
    assert.deepStrictEqual([r.state, r.conflict, r.reason], ['connected', false, ''], token);
    assert.deepStrictEqual(readJson(s.claude).mcpServers.docs, docsFiltered(token), token);
  }
});

test("secretFilter: another VS Code kind's filter entry around ours, this token or the one before, is replaced with this window's", async () => {
  for (const [saved, token] of TOKENS) {
    const s = setup({ filtered: true, filterShim: SHIM, claudeJson: withDocs(docsFiltered(saved, OTHER_SHIM)) });
    savedToken(s, saved);
    const r = await connectDocs(s, saved, token);
    assert.deepStrictEqual([r.state, r.conflict], ['connected', false], token);
    assert.deepStrictEqual(readJson(s.claude).mcpServers.docs, docsFiltered(token), token);
  }
});

test("secretFilter: someone else's entry, or a filter entry around another command, is a conflict; Replace writes the filter entry", async () => {
  for (const theirs of [THEIRS, theirsFiltered]) {
    const s = setup({ filtered: true, filterShim: SHIM, claudeJson: withDocs(theirs) });
    const r = await s.tools.saveToken('docs', 'tok');
    assert.deepStrictEqual([r.state, r.signedIn, r.conflict], ['notConnected', true, true], theirs.command);
    assert.deepStrictEqual(readJson(s.claude).mcpServers.docs, theirs, 'left as it was');
    const after = await s.tools.replaceRegistration('docs');
    assert.deepStrictEqual([after.state, after.conflict, after.reason], ['connected', false, ''], theirs.command);
    assert.deepStrictEqual(readJson(s.claude).mcpServers.docs, docsFiltered('tok'));
  }
});

test('secretFilter dropped, or no shim in this window: a filter entry around its own entry moves back to its own', async () => {
  for (const [saved, token] of TOKENS) {
    for (const shim of [SHIM, OTHER_SHIM]) {
      for (const [filtered, filterShim] of [[false, SHIM], [true, null]]) {
        const at = JSON.stringify({ saved, token, shim, filtered, filterShim });
        const s = setup({ filtered, filterShim, claudeJson: withDocs(docsFiltered(saved, shim)) });
        savedToken(s, saved);
        const r = await connectDocs(s, saved, token);
        assert.deepStrictEqual([r.state, r.conflict], ['connected', false], at);
        assert.deepStrictEqual(readJson(s.claude).mcpServers.docs, docsOwn(token), at);
      }
    }
  }
  // one around another command stays theirs
  const s = setup({ filtered: false, filterShim: SHIM, claudeJson: withDocs(theirsFiltered) });
  assert.strictEqual((await s.tools.saveToken('docs', 'tok')).conflict, true);
  assert.deepStrictEqual(readJson(s.claude).mcpServers.docs, theirsFiltered);
});

test('secretFilter with the skill catalog turned off: the filter entry is taken out, whatever its shim; another is left', async () => {
  const { chooseCatalog } = require('../src/skillChoices');
  const s = setup({ catalog: true, filtered: true, filterShim: SHIM });
  await s.tools.saveToken('docs', 'tok');
  assert.deepStrictEqual(readJson(s.claude).mcpServers.docs, docsFiltered('tok'));
  chooseCatalog(s.home, 'docs', false);
  const off = await s.tools.applyCatalog('docs');
  assert.deepStrictEqual([off.state, off.reason], ['connected', CATALOG_OFF]);
  assert.deepStrictEqual(readJson(s.claude).mcpServers, {}, 'taken out');
  // another kind's, around ours with this token (a check) or the one before (a new token saved while off)
  for (const [saved, token] of TOKENS) {
    for (const shim of [SHIM, OTHER_SHIM]) {
      const t = setup({ catalog: true, filtered: true, filterShim: SHIM, claudeJson: withDocs(docsFiltered(saved, shim)) });
      savedToken(t, saved);
      chooseCatalog(t.home, 'docs', false);
      const r = await connectDocs(t, saved, token);
      assert.strictEqual(r.reason, CATALOG_OFF, `${token} ${shim}`);
      assert.deepStrictEqual(readJson(t.claude).mcpServers, {}, `taken out: ${token} ${shim}`);
    }
  }
  const u = setup({ catalog: true, filtered: true, filterShim: SHIM, claudeJson: withDocs(theirsFiltered) });
  savedToken(u, 'tok');
  chooseCatalog(u.home, 'docs', false);
  assert.strictEqual((await u.tools.check('docs')).reason, CATALOG_OFF_LEFT('docs'));
  assert.deepStrictEqual(readJson(u.claude).mcpServers.docs, theirsFiltered, 'left as it is');
});

// ---- moveEntries, at each window start: each entry Agentic Works wrote moved to the form the company file asks for
// now. A registration pass, not a check: nothing run, fetched or spawned, and no row changed.
const TICKETS_OWN = { type: 'stdio', command: '/opt/t/mcp', args: [], env: {} };
const TICKETS_FILTERED = { type: 'stdio', command: SHIM, args: ['--name', 'tickets', '--', '/opt/t/mcp'], env: {} };
const servers = (entries) => JSON.stringify({ mcpServers: entries });
const nothingRun = (s) => assert.deepStrictEqual([s.fetches.length, s.runs.length, s.spawned.length, s.changes.length, s.tools.rows().map((r) => r.state)],
  [0, 0, 0, 0, ['unknown', 'unknown', 'unknown']], 'nothing run, fetched or spawned, and no row changed');

test('moveEntries: its own entry, with the saved token or none, moves to the filter entry of a flagged server', () => {
  const s = setup({ filtered: true, filterShim: SHIM, claudeJson: servers({ docs: docsOwn('tok'), tickets: TICKETS_OWN }) });
  s.company.mcpServers[2].secretFilter = true;   // tickets, a command row: no token
  savedToken(s, 'tok');
  assert.deepStrictEqual(s.tools.moveEntries(), []);
  assert.deepStrictEqual(readJson(s.claude).mcpServers, { docs: docsFiltered('tok'), tickets: TICKETS_FILTERED });
  nothingRun(s);
});

test('moveEntries: an entry with a token other than the saved one is left: a window start knows no token before', () => {
  // the token before is known only while a new one is saved (saveToken), which moves such an entry itself
  const s = setup({ filtered: true, filterShim: SHIM, claudeJson: withDocs(docsOwn('old')) });
  savedToken(s, 'new');
  assert.deepStrictEqual(s.tools.moveEntries(), []);
  assert.deepStrictEqual(readJson(s.claude).mcpServers.docs, docsOwn('old'));
});

test('moveEntries: a filter entry moves back to its own when the flag is dropped, or with no shim', () => {
  for (const [filtered, filterShim] of [[false, SHIM], [true, null]]) {
    const s = setup({ filtered, filterShim, claudeJson: withDocs(docsFiltered('tok')) });
    savedToken(s, 'tok');
    assert.deepStrictEqual(s.tools.moveEntries(), []);
    assert.deepStrictEqual(readJson(s.claude).mcpServers.docs, docsOwn('tok'), JSON.stringify({ filtered, filterShim }));
    nothingRun(s);
  }
});

test("moveEntries: another VS Code kind's filter entry becomes this window's", () => {
  const s = setup({ filtered: true, filterShim: SHIM, claudeJson: withDocs(docsFiltered('tok', OTHER_SHIM)) });
  savedToken(s, 'tok');
  assert.deepStrictEqual(s.tools.moveEntries(), []);
  assert.deepStrictEqual(readJson(s.claude).mcpServers.docs, docsFiltered('tok'));
});

test("moveEntries: someone else's entry is left, a missing one isn't added, and nor is one with no token saved", () => {
  for (const theirs of [THEIRS, theirsFiltered]) {
    const s = setup({ filtered: true, filterShim: SHIM, claudeJson: withDocs(theirs) });
    savedToken(s, 'tok');
    const bytes = fs.readFileSync(s.claude, 'utf8');
    assert.deepStrictEqual(s.tools.moveEntries(), []);
    assert.strictEqual(fs.readFileSync(s.claude, 'utf8'), bytes, theirs.command);
  }
  const none = setup({ filtered: true, filterShim: SHIM });
  savedToken(none, 'tok');
  assert.deepStrictEqual(none.tools.moveEntries(), []);
  assert.ok(!fs.existsSync(none.claude), 'no ~/.claude.json made');
  const other = setup({ filtered: true, filterShim: SHIM, claudeJson: servers({ mine: TICKETS_OWN }) });
  savedToken(other, 'tok');
  other.tools.moveEntries();
  assert.deepStrictEqual(readJson(other.claude), { mcpServers: { mine: TICKETS_OWN } }, 'none added');
  // a tokenPage row with no token saved has none of Agentic Works' to move (none is registered without a token)
  const empty = setup({ filtered: true, filterShim: SHIM, claudeJson: withDocs(docsOwn('')) });
  empty.tools.moveEntries();
  assert.deepStrictEqual(readJson(empty.claude).mcpServers.docs, docsOwn(''));
});

test('moveEntries: a skill catalog turned off is left to applyCatalog', () => {
  const { chooseCatalog } = require('../src/skillChoices');
  const s = setup({ catalog: true, filtered: true, filterShim: SHIM, claudeJson: withDocs(docsOwn('tok')) });
  savedToken(s, 'tok');
  chooseCatalog(s.home, 'docs', false);
  assert.deepStrictEqual(s.tools.moveEntries(), []);
  assert.deepStrictEqual(readJson(s.claude).mcpServers.docs, docsOwn('tok'), 'neither moved nor taken out');
  chooseCatalog(s.home, 'docs', true);
  s.tools.moveEntries();
  assert.deepStrictEqual(readJson(s.claude).mcpServers.docs, docsFiltered('tok'), 'on: moved');
});

test('moveEntries: an entry already right is not written again; a file it cannot read is left, said once per server', () => {
  const s = setup({ filtered: true, filterShim: SHIM, claudeJson: withDocs(docsFiltered('tok')) });
  savedToken(s, 'tok');
  const was = fs.statSync(s.claude);
  assert.deepStrictEqual(s.tools.moveEntries(), []);
  assert.deepStrictEqual([fs.statSync(s.claude).ino, fs.statSync(s.claude).mtimeMs], [was.ino, was.mtimeMs], 'not written');
  const bad = setup({ filtered: true, filterShim: SHIM, claudeJson: '{' });
  savedToken(bad, 'tok');
  assert.deepStrictEqual(bad.tools.moveEntries(), ['docs', 'mail', 'tickets'].map((id) => `${id}: ${bad.claude} is not a JSON object; it was left alone`));
  assert.strictEqual(fs.readFileSync(bad.claude, 'utf8'), '{');
});

// ---- install: a server's program from its GitHub release, through gh (a fake runner here: no gh, no network). `accounts`:
// the gh that is asked which accounts it has (test/fakeGh.js)
function installSetup({ tag, assets = { 'linux-x64': 'wiki-mcp-linux-x64', 'darwin-arm64': 'wiki-mcp-darwin-arm64' }, platform = 'linux-x64', accounts = ghWith() } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-install-'));
  temps.push(home);
  const tmpDir = path.join(home, 'tmp'); fs.mkdirSync(tmpDir);
  const install = { github: { repo: 'example-org/wiki-mcp', assets }, to: '~/.local/bin/wiki-mcp' };
  if (tag) install.github.tag = tag;
  const data = { name: 'Example Co', mcpServers: [{ id: 'wiki', name: 'Example Wiki', about: 'the wiki',
    register: { type: 'stdio', command: '~/.local/bin/wiki-mcp' }, connect: { kind: 'none' }, install }] };
  const file = path.join(home, 'company.json');
  fs.writeFileSync(file, JSON.stringify(data));
  const r = readCompany(file, { home });
  assert.ok(r.ok, r.error);
  const runs = [];
  const gh = { signedIn: true, download: { code: 0, stderr: '' }, bytes: '#!/bin/sh\necho wiki\n' };
  const run = async (argv) => {
    runs.push(argv);
    if (argv[0] !== 'gh') throw Object.assign(new Error(`spawn ${argv[0]} ENOENT`), { code: 'ENOENT' });
    if (argv[1] === 'auth') return gh.status ? { code: 1, stderr: gh.status } : gh.signedIn ? { code: 0, stderr: '' } : { code: 1, stderr: 'You are not logged into any GitHub hosts. To log in, run: gh auth login\n' };
    if (argv[1] === 'release' && argv[2] === 'download') {
      if (gh.download.code === 0) fs.writeFileSync(argv[argv.indexOf('--output') + 1], gh.bytes);
      return { ...gh.download };
    }
    return { code: 1, stderr: 'unknown' };
  };
  const tools = new Tools({ company: r.company, home, run, spawn: accounts.spawn, platform, tmpDir, claudeJson: path.join(home, '.claude.json') });
  return { home, tools, runs, gh, tmpDir, to: path.join(home, '.local', 'bin', 'wiki-mcp') };
}

test('install: platformKey is process.platform-process.arch; a token-like text is scrubbed', () => {
  assert.strictEqual(platformKey('darwin', 'arm64'), 'darwin-arm64');
  assert.strictEqual(platformKey('linux', 'x64'), 'linux-x64');
  assert.strictEqual(platformKey(), `${process.platform}-${process.arch}`);
  assert.strictEqual(scrub('HTTP 401 for ghp_abcDEF123 and gho_x_y, github_pat_11AB_cd'), 'HTTP 401 for ghp_… and gho_…, github_pat_…');
});

test('install: already there, nothing downloaded and no gh run', async () => {
  const s = installSetup();
  fs.mkdirSync(path.dirname(s.to), { recursive: true });
  fs.writeFileSync(s.to, 'x');
  const r = await s.tools.connectNone('wiki');
  assert.strictEqual(r.state, 'connected', r.reason);
  assert.deepStrictEqual(s.runs, []);
});

test('install: downloaded from the latest release (no tag on argv), placed at `to` mode 0755, then connected', async () => {
  const s = installSetup();
  assert.strictEqual((await s.tools.check('wiki')).reason, NOT_INSTALLED, 'a check never downloads');
  assert.deepStrictEqual(s.runs, []);
  const r = await s.tools.connectNone('wiki');
  assert.strictEqual(r.state, 'connected', r.reason);
  assert.deepStrictEqual(s.runs[0], ['gh', 'auth', 'status']);
  const dl = s.runs[1];
  const out = dl[dl.indexOf('--output') + 1];
  assert.deepStrictEqual(dl, ['gh', 'release', 'download', '--repo', 'example-org/wiki-mcp', '--pattern', 'wiki-mcp-linux-x64', '--output', out]);
  assert.ok(out.startsWith(s.tmpDir + path.sep), 'to a temporary file first');
  assert.strictEqual(fs.readFileSync(s.to, 'utf8'), s.gh.bytes);
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(s.to).mode & 0o777, 0o755);
  assert.deepStrictEqual(fs.readdirSync(s.tmpDir), [], 'the temporary directory is gone');
  assert.deepStrictEqual(fs.readdirSync(path.dirname(s.to)), ['wiki-mcp'], 'nothing else left beside it');
  // a tag: on argv, before the options
  const t = installSetup({ tag: 'v1.2.3', platform: 'darwin-arm64' });
  await t.tools.connectNone('wiki');
  assert.deepStrictEqual(t.runs[1].slice(0, 8), ['gh', 'release', 'download', 'v1.2.3', '--repo', 'example-org/wiki-mcp', '--pattern', 'wiki-mcp-darwin-arm64']);
});

test('install: gh not signed in: "Sign in to GitHub first", the row\'s action, and no download', async () => {
  const s = installSetup();
  s.gh.signedIn = false;
  const r = await s.tools.connectNone('wiki');
  assert.deepStrictEqual([r.state, r.reason, r.action], ['notConnected', GITHUB_FIRST, 'githubSignIn']);
  assert.deepStrictEqual(s.runs, [['gh', 'auth', 'status']]);
  assert.strictEqual(fs.existsSync(s.to), false);
  // signed in now: Connect again downloads, and the action is gone
  s.gh.signedIn = true;
  const again = await s.tools.connectNone('wiki');
  assert.deepStrictEqual([again.state, again.action], ['connected', '']);
});

// a newer gh ends its check with 1 for any of its accounts (2.108.0; 2.45.0 with 0 whatever it found), and downloads as
// the one it uses
test('install: another of gh\'s accounts has run out: downloaded all the same; the one gh uses: "Sign in to GitHub first"', async () => {
  const out = { says: 'Failed to log in to' };
  for (const [used, other, ends] of [[{}, out, ['connected', '', 2]], [out, {}, ['notConnected', 'githubSignIn', 1]]]) {
    const accounts = [['lee-acme', { active: true, ...used }], ['lee', other]];
    for (const listed of [accounts, [...accounts].reverse()]) {   // gh lists the one it uses first; nothing here counts on that
      const s = installSetup();
      s.gh.status = statusText(...listed);
      const r = await s.tools.connectNone('wiki');
      assert.deepStrictEqual([r.state, r.action, s.runs.length], ends);
    }
  }
});

test('install: no asset for this platform: said, with the platform, and gh never run', async () => {
  const s = installSetup({ platform: 'linux-arm64' });
  const r = await s.tools.connectNone('wiki');
  assert.deepStrictEqual([r.state, r.reason, r.action], ['notConnected', 'No download of Example Wiki for this computer (linux-arm64).', '']);
  assert.deepStrictEqual(s.runs, []);
});

test('install: a download that fails: a short reason, token-like text scrubbed, nothing placed', async () => {
  const s = installSetup();
  s.gh.download = { code: 1, stderr: 'some progress\nHTTP 404: Not Found (https://api.github.com/repos/example-org/wiki-mcp/releases/latest) token ghs_Secret123\n' };
  const r = await s.tools.connectNone('wiki');
  assert.strictEqual(r.state, 'notConnected');
  assert.strictEqual(r.reason, 'The download of Example Wiki failed: HTTP 404: Not Found (https://api.github.com/repos/example-org/wiki-mcp/releases/latest) token ghs_…');
  assert.ok(!JSON.stringify(s.tools.rows()).includes('Secret123'));
  assert.strictEqual(fs.existsSync(s.to), false);
  assert.deepStrictEqual(fs.readdirSync(s.tmpDir), [], 'the temporary directory is gone');
  // gh itself missing
  const m = installSetup();
  m.tools.run = async (argv) => { throw Object.assign(new Error(`spawn ${argv[0]} ENOENT`), { code: 'ENOENT' }); };
  const nogh = await m.tools.connectNone('wiki');
  assert.strictEqual(nogh.reason, "Example Wiki couldn't be downloaded: the GitHub CLI (gh) isn't installed; the Agentic Works installer installs it.");
});

// gh asks as the one account it uses, and says "not found" of a release that this one may not see
test('install: a download that gh fails while another account is signed in: as whom it asked, and where that is changed', async () => {
  const plain = 'The download of Example Wiki failed: release not found';
  const as = (login) => `${plain}. gh asked as ${login}. If another account has it, press Make Default beside that one on the Connections page.`;
  const silent = ghWith(['lee', 'lee-acme']);
  silent.fails['auth status'] = ['EAGAIN'];
  for (const [accounts, reason] of [
    [ghWith(['lee', 'lee-acme']), as('lee')],
    [ghWith(['lee', 'lee-acme'], { used: 'lee-acme' }), as('lee-acme')],
    [ghWith(['lee']), plain],
    [ghWith(['lee', 'lee-acme'], { used: '' }), plain],   // gh doesn't say which it uses
    [silent, plain],   // nor anything at all
    [ghWith(['lee', 'lee-acme'], { refused: ['lee-acme'] }), plain],   // offline, too, gh has none of them signed in
  ]) {
    const s = installSetup({ accounts });
    s.gh.download = { code: 1, stderr: 'release not found\n' };
    const r = await s.tools.connectNone('wiki');
    assert.deepStrictEqual([r.state, r.reason], ['notConnected', reason]);
  }
  // one that gh fails without a word
  const mute = installSetup({ accounts: ghWith(['lee']) });
  mute.gh.download = { code: 4, stderr: '' };
  assert.strictEqual((await mute.tools.connectNone('wiki')).reason, 'The download of Example Wiki failed: gh exited with code 4');
  // one that gh got, and that couldn't be put in its place, is no matter of accounts
  const s = installSetup({ accounts: ghWith(['lee', 'lee-acme']) });
  s.tools._place = () => { throw new Error('EACCES: permission denied'); };
  assert.strictEqual((await s.tools.connectNone('wiki')).reason, 'The download of Example Wiki failed: EACCES: permission denied');
});

(async () => {
  for (const t of tests) {
    try { await t.fn(); } catch (e) { console.error(`FAIL ${t.name}\n`, e); process.exit(1); }
  }
  console.log('tools.test.js passed');
})();
