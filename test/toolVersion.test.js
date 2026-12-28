'use strict';
require('./ownTemp');   // what this file makes in the temp folder goes as it ends
// Whether a company tool and its renew command can live with a kept file (src/toolVersion.js, note 140): the version the
// tool's server says in its first answer, asked for once and remembered.
const test = require('node:test');
const assert = require('node:assert');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFits } = require('../src/toolVersion');
const { McpStdioClient } = require('../src/mcpClient');

const FIXTURE = path.join(__dirname, 'fixtures', 'fakeMcpServer.js');
const NO_RENEW = 'its renew command isn\'t there';
const NO_START = 'its tool\'s server didn\'t start';
const NO_SAY = 'its tool doesn\'t say its version';
const NOT_THERE = 'its tool isn\'t there';
const CANT_ASK = 'its tool can\'t be asked for its version';
const OLD = 'its tool is older than 0.3.0';
const WHEN = new Date('2026-01-02T03:04:05Z');
const HOLD = 10 * 60000;   // a window starts a server at most once in this long
const fails = async () => { throw new Error('no'); };

const put = (file, text, mode = 0o755) => {
  fs.writeFileSync(file, text);
  fs.chmodSync(file, mode);
  fs.utimesSync(file, WHEN, WHEN);
  return file;
};

// A tool's folder: the renew command and the server's program, and a memory the next window can be given too.
function setup({ serverInfo = { version: '0.3.0' }, start, args = [], register } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fits-'));
  const renew = put(path.join(dir, 'renew'), 'renew');
  const command = put(path.join(dir, 'server'), 'server');
  const stored = new Map(), writes = [];
  const starts = [], closes = [];
  const memory = { get: (k) => stored.get(k), update: async (k, v) => { writes.push(k); stored.set(k, v); } };
  const reg = register || { type: 'stdio', command, args, env: { A: '1' } };
  const s = { dir, renew, command, stored, writes, starts, closes, memory, serverInfo, start, time: 1000000 };
  s.later = (ms = HOLD) => { s.time += ms; };
  const makeClient = (r) => {
    const client = {
      serverInfo: null,
      start: async () => {
        starts.push(r);
        if (s.start) await s.start();
        client.serverInfo = s.serverInfo;
      },
      close: () => closes.push(client),
    };
    return client;
  };
  s.servers = [{ id: 'jira', register: reg }];
  s.window = (more = {}) => createFits({ servers: s.servers, memory, makeClient, now: () => s.time, ...more });
  s.item = (more = {}) => ({ id: 'jira', name: 'Jira', file: path.join(dir, 'sign-in.json'), renew: [renew, 'token'], from: '0.3.0', ...more });
  return s;
}

test('the renew command isn\'t there or can\'t be run: nothing is started', async () => {
  const s = setup();
  const fits = s.window();
  const folder = path.join(s.dir, 'folder');
  fs.mkdirSync(folder);
  const plain = put(path.join(s.dir, 'plain'), 'x', 0o644);
  for (const program of [path.join(s.dir, 'none'), folder, plain]) {
    assert.strictEqual(await fits(s.item({ renew: [program] })), NO_RENEW, program);
    assert.strictEqual(await fits(s.item({ renew: [program], from: '' })), NO_RENEW, program);
  }
  assert.deepStrictEqual([s.starts, s.writes], [[], []]);
});

test('the renew command is looked at on every ask, links followed; its other members aren\'t', async () => {
  const s = setup();
  const fits = s.window();
  const link = path.join(s.dir, 'link');
  fs.symlinkSync(s.renew, link);
  const item = s.item({ renew: [link, path.join(s.dir, 'none')] });
  assert.strictEqual(await fits(item), '');
  fs.rmSync(s.renew);
  assert.strictEqual(await fits(item), NO_RENEW);
  put(s.renew, 'back');
  assert.strictEqual(await fits(item), '');
  assert.strictEqual(s.starts.length, 1);
});

test('no from: nothing is started', async () => {
  const s = setup();
  assert.strictEqual(await s.window()(s.item({ from: '' })), '');
  assert.deepStrictEqual([s.starts, s.writes], [[], []]);
});

test('the server\'s version against from', async () => {
  for (const [version, want] of [['0.3.0', ''], ['0.3.1', ''], ['0.10.0', ''], ['1.0', ''], ['v0.3.0', ''], ['0.2.9', OLD], ['v0.2.9', OLD]]) {
    const s = setup({ serverInfo: { version } });
    assert.strictEqual(await s.window()(s.item()), want, version);
    assert.deepStrictEqual([s.starts.length, s.closes.length], [1, 1], version);
  }
});

test('of a version only the dotted numbers at its start count', async () => {
  const cases = [
    ['0.10.0', '0.9rc1', false], ['0.10.0', '0.9+local', false], ['0.3.10', '0.3.9rc1', false], ['10.0', '9x', false],
    ['0.3.0', '0.3.0-rc1', true], ['0.3.0', 'v0.3.0+local', true], ['0.3.0', '0.3.0.', true], ['9', '10x', true],
  ];
  for (const [from, version, fit] of cases) {
    const s = setup({ serverInfo: { version } });
    assert.strictEqual(await s.window()(s.item({ from })), fit ? '' : `its tool is older than ${from}`, version);
  }
});

test('of from, too, only the dotted numbers at its start count; the words have it as it was written', async () => {
  const long = '0.3.0-'.padEnd(65, 'x');   // the limit is on what a tool says, not on what a company wrote
  const cases = [
    ['0.3.0-rc1', '0.3.0-rc1', true], ['0.3.0-rc1', '0.3.0', true], ['0.3.0-rc1', '0.3.1', true], ['0.3.0-rc1', '0.2.9', false],
    ['0.3.0+local', '0.3.0+local', true], ['10x', '10x', true], ['10x', '9', false], [long, '0.3.0', true], [long, '0.2.9', false],
  ];
  for (const [from, version, fit] of cases) {
    const s = setup({ serverInfo: { version } });
    assert.strictEqual(await s.window()(s.item({ from })), fit ? '' : `its tool is older than ${from}`, `${from}, ${version}`);
  }
});

test('a version longer than 64 characters is none that counts', async () => {
  for (const [length, want] of [[64, ''], [65, NO_SAY]]) {
    const s = setup({ serverInfo: { version: '1.0-'.padEnd(length, 'x') } });
    assert.strictEqual(await s.window()(s.item()), want, String(length));
  }
});

test('the server is started as it is registered', async () => {
  const s = setup();
  await s.window()(s.item());
  assert.deepStrictEqual(s.starts, [s.servers[0].register]);
});

test('a version that doesn\'t count is not said, and that is remembered', async () => {
  const infos = [undefined, null, {}, { version: '' }, { version: 'dev' }, { version: 'vv1.0' }, { version: 'V1.0' },
    { version: 3 }, { version: ['1'] }];
  for (const serverInfo of infos) {
    const s = setup();
    s.serverInfo = serverInfo;
    const name = JSON.stringify(serverInfo) || 'undefined';
    let fits = s.window();
    assert.strictEqual(await fits(s.item()), NO_SAY, name);
    assert.strictEqual(await fits(s.item()), NO_SAY, name);
    assert.strictEqual(s.stored.get('agenticWorks.toolVersions').jira.version, '', name);
    fits = s.window();
    assert.strictEqual(await fits(s.item()), NO_SAY, name);
    assert.strictEqual(await fits(s.item()), NO_SAY, name);
    assert.deepStrictEqual([s.starts.length, s.writes.length], [1, 1], name);
  }
});

test('a server over http, a relative command, an unknown id: nothing is started', async () => {
  const cases = [
    { register: { type: 'http', url: 'https://mcp.acme.example', headers: {} } },
    { register: { type: 'stdio', command: 'acme-jira', args: [], env: {} } },
    { register: { type: 'stdio', command: path.relative(process.cwd(), process.execPath), args: [], env: {} } },
  ];
  for (const c of cases) {
    const s = setup(c);
    assert.strictEqual(await s.window()(s.item()), CANT_ASK);
    assert.deepStrictEqual([s.starts, s.writes], [[], []]);
  }
  const s = setup();
  assert.strictEqual(await s.window()(s.item({ id: 'other' })), CANT_ASK);
  assert.deepStrictEqual([s.starts, s.writes], [[], []]);
});

test('a command that isn\'t there, or is a folder: nothing is started or remembered; it is asked when it comes', async () => {
  const s = setup();
  const fits = s.window();
  fs.rmSync(s.command);
  assert.strictEqual(await fits(s.item()), NOT_THERE);
  fs.mkdirSync(s.command);
  assert.strictEqual(await fits(s.item()), NOT_THERE);
  assert.deepStrictEqual([s.starts, s.writes], [[], []]);
  fs.rmdirSync(s.command);
  put(s.command, 'server');
  assert.strictEqual(await fits(s.item()), '');
  assert.strictEqual(s.starts.length, 1);
});

test('asked twice, the server starts once, also in the next window; nothing more is written', async () => {
  const s = setup({ serverInfo: { version: 'v0.3.1' } });
  const fits = s.window();
  assert.strictEqual(await fits(s.item()), '');
  assert.strictEqual(await fits(s.item()), '');
  const next = s.window();
  assert.strictEqual(await next(s.item()), '');
  assert.deepStrictEqual([s.starts.length, s.writes], [1, ['agenticWorks.toolVersions']]);
  const entry = s.stored.get('agenticWorks.toolVersions').jira;
  assert.deepStrictEqual([typeof entry.stamp, entry.version], ['string', '0.3.1']);
});

test('from isn\'t remembered: another one is compared with the same version', async () => {
  const s = setup();
  assert.strictEqual(await s.window()(s.item()), '');
  const fits = s.window();
  assert.strictEqual(await fits(s.item({ from: '0.4.0' })), 'its tool is older than 0.4.0');
  assert.strictEqual(await fits(s.item({ from: '0.2.0' })), '');
  assert.strictEqual(s.starts.length, 1);
});

test('one server\'s answer is kept beside another\'s', async () => {
  const s = setup();
  s.servers.push({ id: 'docs', register: s.servers[0].register });
  const fits = s.window();
  await fits(s.item());
  await fits(s.item({ id: 'docs' }));
  assert.deepStrictEqual(Object.keys(s.stored.get('agenticWorks.toolVersions')).sort(), ['docs', 'jira']);
});

test('the command\'s file changes, by time, size or inode: asked once more', async () => {
  const s = setup();
  const fits = s.window();
  await fits(s.item());
  const changes = {
    time: () => fs.utimesSync(s.command, WHEN, new Date(WHEN.getTime() + 1000)),
    size: () => put(s.command, 'server, longer'),
    inode: () => {
      const other = put(path.join(s.dir, 'other'), 'server, longer');   // made while the old one is there
      fs.renameSync(other, s.command);
    },
  };
  let want = 1;
  for (const [name, change] of Object.entries(changes)) {
    change();
    s.later();
    await fits(s.item());
    await fits(s.item());
    assert.strictEqual(s.starts.length, ++want, name);
  }
  await s.window()(s.item());
  assert.strictEqual(s.starts.length, want);
});

test('a script among the arguments changes, also behind a link: asked once more', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fits-script-'));
  const script = put(path.join(dir, 'server.js'), 'one', 0o644);
  const link = path.join(dir, 'link.js');
  fs.symlinkSync(script, link);
  const first = put(path.join(dir, 'loader.js'), 'loader', 0o644);
  const s = setup({ args: ['--stdio', first, link, path.join(dir, 'none'), dir] });
  const fits = s.window();
  await fits(s.item());
  put(script, 'two, longer', 0o644);
  s.later();
  await fits(s.item());
  await fits(s.item());
  assert.strictEqual(s.starts.length, 2);
  // a relative argument is not looked at, and nor is a folder
  put(path.join(dir, 'new'), 'x');
  s.later();
  await fits(s.item());
  assert.strictEqual(s.starts.length, 2);
});

test('a relative argument that names a file isn\'t part of the stamp', async () => {
  const s = setup();
  const script = put(path.join(s.dir, 'rel.js'), 'one', 0o644);
  s.servers[0].register.args = [path.relative(process.cwd(), script)];
  const fits = s.window();
  await fits(s.item());
  put(script, 'two, longer', 0o644);
  s.later();
  await fits(s.item());
  assert.strictEqual(s.starts.length, 1);
});

test('a server that didn\'t start: after 10 minutes, its program changed or not, the next ask starts it once more', async () => {
  for (const [name, change] of [['the same', () => {}], ['changed', (s) => put(s.command, 'server, longer')]]) {
    const s = setup({ start: fails }), fits = s.window();
    assert.strictEqual(await fits(s.item()), NO_START, name);
    change(s);
    for (const [ms, starts] of [[0, 1], [HOLD - 1, 1], [1, 2], [HOLD - 1, 2], [1, 3]]) {
      s.later(ms);
      assert.deepStrictEqual([await fits(s.item()), await fits(s.item()), s.starts.length], [NO_START, NO_START, starts], `${name}, ${ms}`);
    }
    assert.deepStrictEqual([s.closes.length, s.writes.length], [3, 0], name);
    s.start = null;
    s.later();
    assert.deepStrictEqual([await fits(s.item()), s.starts.length], ['', 4], name);
  }
});

test('an answer, also one without a version, counts for as long as the program is the same, where nothing is remembered too', async () => {
  for (const [serverInfo, want] of [[{ version: '0.3.0' }, ''], [{}, NO_SAY]]) {
    const s = setup({ serverInfo }), fits = s.window({ memory: { get: () => undefined, update: async () => {} } });
    for (let i = 0; i < 3; i++) {
      assert.deepStrictEqual([await fits(s.item()), s.starts.length], [want, 1]);
      s.later(HOLD * 3);
    }
  }
});

test('asks at the same time share a start that fails, also the second one', async () => {
  let fail;
  const s = setup({ start: () => new Promise((_, reject) => { fail = reject; }) }), fits = s.window();
  for (const starts of [1, 2]) {
    const asks = [fits(s.item()), fits(s.item())];
    await new Promise((r) => setImmediate(r));
    asks.push(fits(s.item()));
    fail(new Error('no'));
    assert.deepStrictEqual([await Promise.all(asks), s.starts.length], [[NO_START, NO_START, NO_START], starts]);
    s.later();
  }
});

test('a client that can\'t be made is a server that didn\'t start', async () => {
  const s = setup();
  const fits = s.window({ makeClient: () => { throw new Error('no'); } });
  assert.strictEqual(await fits(s.item()), NO_START);
});

test('two asks at once share one start', async () => {
  let release;
  const s = setup({ start: () => new Promise((r) => { release = r; }) });
  const fits = s.window();
  const both = [fits(s.item()), fits(s.item({ from: '0.4.0' }))];
  await new Promise((r) => setImmediate(r));
  release();
  assert.deepStrictEqual(await Promise.all(both), ['', 'its tool is older than 0.4.0']);
  assert.deepStrictEqual([s.starts.length, s.closes.length], [1, 1]);
});

test('a memory that holds nothing readable is gone past', async () => {
  const bad = [null, 'x', 7, [], ['x'],{ jira: null }, { jira: 'x' }, { jira: {} }, { jira: { version: '9' } }];
  for (const held of bad) {
    const s = setup();
    s.stored.set('agenticWorks.toolVersions', held);
    assert.strictEqual(await s.window()(s.item()), '', JSON.stringify(held));
    assert.strictEqual(s.starts.length, 1, JSON.stringify(held));
    assert.deepStrictEqual(Object.keys(s.stored.get('agenticWorks.toolVersions')), ['jira'], JSON.stringify(held));
  }
  // the right stamp with a version that can't be one
  for (const version of [9, null, 'dev', '0.9rc1', '1.']) {
    const s = setup();
    await s.window()(s.item());
    s.stored.get('agenticWorks.toolVersions').jira.version = version;
    assert.strictEqual(await s.window()(s.item()), '', String(version));
    assert.strictEqual(s.starts.length, 2, String(version));
  }
});

test('a memory that fails: it goes on, and nothing is thrown or left unhandled', async () => {
  const fail = () => { throw new Error('no'); };
  const memories = {
    'get throws': { get: fail, update: async () => {} },
    'update rejects': { get: () => undefined, update: async () => { throw new Error('no'); } },
    'update throws': { get: () => undefined, update: fail },
    'update never ends': { get: () => undefined, update: () => new Promise(() => {}) },
  };
  for (const [name, memory] of Object.entries(memories)) {
    const s = setup();
    const fits = s.window({ memory });
    assert.strictEqual(await fits(s.item()), '', name);
    assert.strictEqual(await fits(s.item()), '', name);
    assert.strictEqual(s.starts.length, 1, name);
  }
  await new Promise((r) => setImmediate(r));   // an unhandled rejection would fail the test by now
});

test('a file the server writes itself: one start in 10 minutes, its last answer meanwhile, nothing remembered', async () => {
  for (const failing of [false, true]) {
    const s = setup();
    const log = put(path.join(s.dir, 'server.log'), '', 0o644);
    s.servers[0].register.args = [log];
    s.start = async () => {
      fs.appendFileSync(log, 'started\n');
      if (failing) throw new Error('no');
    };
    const fits = s.window();
    const want = failing ? NO_START : '';
    for (let at = 0; at < HOLD; at += 10000) {
      assert.strictEqual(await fits(s.item()), want, String(at));
      s.later(10000);
      if (at + 10000 < HOLD) assert.strictEqual(s.starts.length, 1, String(at));
    }
    assert.strictEqual(await fits(s.item()), want);
    assert.deepStrictEqual([s.starts.length, s.writes.length], [2, 0]);
  }
});

test('another stamp is asked when 10 minutes are over, not a millisecond before; the same one never again', async () => {
  const s = setup();
  const fits = s.window();
  await fits(s.item());
  s.later(HOLD * 3);
  await fits(s.item());
  assert.strictEqual(s.starts.length, 1);
  put(s.command, 'server, longer');
  await fits(s.item());
  assert.strictEqual(s.starts.length, 2);
  put(s.command, 'server, longer still');
  s.serverInfo = { version: '0.2.0' };
  s.later(HOLD - 1);
  assert.strictEqual(await fits(s.item()), '');
  assert.strictEqual(s.starts.length, 2);
  s.later(1);
  assert.strictEqual(await fits(s.item()), OLD);
  assert.strictEqual(s.starts.length, 3);
});

test('a clock set back holds nothing up', async () => {
  const s = setup();
  const fits = s.window();
  await fits(s.item());
  put(s.command, 'server, longer');
  s.later(-1);
  await fits(s.item());
  assert.strictEqual(s.starts.length, 2);
  const failing = setup({ start: fails }), ask = failing.window();
  await ask(failing.item());
  failing.later(-1);
  await ask(failing.item());
  assert.strictEqual(failing.starts.length, 2, 'nor a server that didn\'t start');
});

test('without now, the time is the computer\'s', async (t) => {
  let time = 5000000;
  t.mock.method(Date, 'now', () => time);
  const s = setup();
  const fits = s.window({ now: undefined });
  await fits(s.item());
  put(s.command, 'server, longer');
  await fits(s.item());
  assert.strictEqual(s.starts.length, 1);
  time += HOLD;
  await fits(s.item());
  assert.strictEqual(s.starts.length, 2);
});

test('the sign-in\'s own file among the arguments is no part of the stamp', async () => {
  const s = setup();
  const signIn = put(path.join(s.dir, 'sign-in.json'), 'one', 0o600);
  s.servers[0].register.args = [`${s.dir}/./sign-in.json`];
  const item = s.item({ file: `${s.dir}/none/../sign-in.json` });
  const fits = s.window();
  await fits(item);
  put(signIn, 'two, longer', 0o600);
  s.later();
  await fits(item);
  await s.window()(item);
  assert.deepStrictEqual([s.starts.length, s.writes.length], [1, 1]);
});

test('the arguments\' text is in the stamp: a company file that names a newer version is asked', async () => {
  const s = setup({ args: ['acme-tool==1.2.0'] });
  await s.window()(s.item());
  s.servers[0].register.args = ['acme-tool==1.3.0'];
  await s.window()(s.item());
  await s.window()(s.item());
  assert.strictEqual(s.starts.length, 2);
});

test('a window whose own start failed takes what another has stored since for the same stamp', async () => {
  const s = setup({ start: async () => { throw new Error('no'); } });
  const fits = s.window();
  assert.strictEqual(await fits(s.item()), NO_START);
  s.start = null;
  assert.strictEqual(await s.window()(s.item()), '');
  assert.strictEqual(await fits(s.item()), '');
  assert.strictEqual(s.starts.length, 2);
});

// The real client, with the fake server through node.
function real(env, opts = {}) {
  const s = setup({ register: { type: 'stdio', command: process.execPath, args: [FIXTURE], env } });
  const children = [];
  const spawn = (...a) => { const c = childProcess.spawn(...a); children.push(c); return c; };
  const makeClient = (r) => new McpStdioClient({ command: r.command, args: r.args, env: r.env, spawn, ...opts });
  return { s, children, fits: s.window({ makeClient }) };
}

// The deadline only keeps a failing run from hanging: a server that was never closed is killed, and the test fails.
async function gone(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  let timer;
  const ended = await Promise.race([
    new Promise((r) => child.once('exit', () => r(true))),
    new Promise((r) => { timer = setTimeout(r, 10000, false); }),
  ]);
  clearTimeout(timer);
  if (!ended) child.kill('SIGKILL');
  assert.ok(ended, 'the server process is still running');
}

test('a real server says its version, and its process ends', async () => {
  for (const [version, want] of [['0.3.0', ''], ['0.2.9', OLD]]) {
    const { s, children, fits } = real({ FAKE_MCP_VERSION: version });
    assert.strictEqual(await fits(s.item()), want);
    assert.strictEqual(children.length, 1);
    await gone(children[0]);
  }
});

test('a real server that exits or never answers: it didn\'t start, and its process ends', async () => {
  for (const [mode, opts] of [['exit', {}], ['silent', { startTimeoutMs: 100 }]]) {
    const { s, children, fits } = real({ FAKE_MCP_MODE: mode }, opts);
    assert.strictEqual(await fits(s.item()), NO_START, mode);
    await gone(children[0]);
  }
});

test('without makeClient the real client is used, with the server\'s env', async (t) => {
  const s = setup({ register: { type: 'stdio', command: process.execPath, args: [FIXTURE], env: { FAKE_MCP_VERSION: '0.3.0' } } });
  const spawn = childProcess.spawn, children = [];
  t.mock.method(childProcess, 'spawn', (...a) => { const c = spawn(...a); children.push(c); return c; });
  assert.strictEqual(await s.window({ makeClient: undefined })(s.item()), '');
  assert.strictEqual(children.length, 1);
  await gone(children[0]);
});
