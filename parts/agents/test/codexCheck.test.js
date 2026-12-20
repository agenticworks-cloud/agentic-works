'use strict';
// The check each codex program passes before its first TL;DR (note 135): run once against a stand-in for the Responses
// API on 127.0.0.1, with the run's own quiet arguments, a fake key, an empty temp home and its proxies pointed at a
// local listener. Stand-in codex programs here, small node scripts; the real bundled one only in the last test, against
// the same loopback stand-in.
const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { checkCodex, CHECK_PROMPT } = require('../src/codexCheck');
const { quietCodexArgs } = require('../src/quietCodex');
const { sdkCodex } = require('../src/binaries');

const realTimeout = setTimeout;   // the real clock's, kept before a test fakes it
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-check-test-'));
const cache = path.join(tmp, 'cache');   // where the check makes its temp homes: the test's own, never the user's
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// A stand-in codex: `node <script> <mode> <report> ...args`. It reads its prompt on stdin, finds the stand-in server in
// its `-c model_providers.stub=...` argument and its key in AW_CHECK_KEY, and writes what it saw to <report>.
const SCRIPT = path.join(tmp, 'codex.js');
fs.writeFileSync(SCRIPT, `'use strict';
const fs = require('fs'), http = require('http'), net = require('net'), { spawn } = require('child_process');
const [mode, report, ...args] = process.argv.slice(2);
// 'late': what it leaves running, which tries the proxy a moment after it has ended (Codex's metrics after a turn)
const LATE = "process.stdout.write('up'); process.stdin.resume(); process.stdin.on('end', () => setTimeout(() => "
  + "require('net').connect(Number(process.argv[1]), '127.0.0.1')"
  + ".on('error', () => process.exit()).on('close', () => process.exit()), 50));";
const stub = args.find((a) => a.startsWith('model_providers.stub='));
const url = new URL(/base_url="([^"]+)"/.exec(stub || '')[1] + '/responses');
const said = (o) => fs.writeFileSync(report, JSON.stringify(Object.assign({ env: process.env, args, home: process.env.HOME, cwd: process.cwd() }, o)));
let stdin = '';
process.stdin.on('data', (d) => { stdin += d; });
process.stdin.on('end', async () => {
  if (mode === 'hang') {
    const kid = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
    said({ stdin, kid: kid.pid });
    setInterval(() => {}, 1000);
    return;
  }
  if (mode === 'proxy') {
    const p = new URL(process.env.HTTPS_PROXY);
    await new Promise((r) => { const c = net.connect(Number(p.port), p.hostname, () => { c.write('CONNECT api.example.test:443 HTTP/1.1\\r\\nHost: api.example.test:443\\r\\n\\r\\n'); }); c.on('close', r); c.on('error', r); });
  }
  if (mode === 'late') {   // started, and up, before its answer
    const port = new URL(process.env.HTTPS_PROXY).port;
    const kid = spawn(process.execPath, ['-e', LATE, port], { stdio: ['pipe', 'pipe', 'ignore'] });
    await new Promise((r) => kid.stdout.once('data', r));
  }
  said({ stdin });
  if (mode === 'silent') { process.stdout.write('ok\\n'); return; }
  const body = JSON.stringify({ model: 'm', input: [{ role: 'user', content: [{ type: 'input_text', text: stdin }] }], tools: mode === 'tool' ? [{ type: 'function', name: 'exec_command' }] : [] , stream: true });
  const req = http.request(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + process.env.AW_CHECK_KEY } }, (res) => {
    let got = ''; res.on('data', (d) => { got += d; }); res.on('end', () => { process.stdout.write(/"text":"ok"/.test(got) ? 'ok\\n' : ''); process.exit(mode === 'fails' ? 1 : 0); });
  });
  req.end(body);
});
`);

let n = 0;
async function check(mode, o = {}) {
  const report = path.join(tmp, `report-${++n}.json`);
  const r = await checkCodex(Object.assign({ exe: process.execPath, args: [SCRIPT, mode, report, ...quietCodexArgs({ model: 'stub-model', low: true })], cache, timeoutMs: 5000 }, o));
  const seen = fs.existsSync(report) ? JSON.parse(fs.readFileSync(report, 'utf8')) : null;
  return { r, seen };
}

test('a codex that sends no tools and nothing else passes', async () => {
  const { r, seen } = await check('quiet');
  assert.deepStrictEqual(r, { ok: true });
  // the run's own arguments, then the stand-in provider, then '-': the prompt on stdin
  const i = seen.args.indexOf('-m');
  assert.deepStrictEqual(seen.args.slice(i, i + 4), ['-m', 'stub-model', '-c', 'model_reasoning_effort="low"']);
  assert.ok(seen.args.includes('model_provider="stub"'));
  assert.strictEqual(seen.args[seen.args.length - 1], '-');
});

test('a codex whose request carries a tool fails, naming it', async () => {
  assert.deepStrictEqual((await check('tool')).r, { ok: false, why: 'sends a tool: exec_command' });
});

test('a codex that tries the proxy fails: "tried to reach another host"', async () => {
  assert.deepStrictEqual((await check('proxy')).r, { ok: false, why: 'tried to reach another host' });
});

test('a codex that leaves something trying the proxy just after its answer fails too', async () => {
  assert.deepStrictEqual((await check('late')).r, { ok: false, why: 'tried to reach another host' });
});

test('a codex that never calls the server fails: "didn\'t answer the check"', async () => {
  assert.deepStrictEqual((await check('silent')).r, { ok: false, why: "didn't answer the check" });
});

test('a codex that exits with an error fails, saying so', async () => {
  assert.deepStrictEqual((await check('fails')).r, { ok: false, why: "couldn't be checked: it exited with code 1" });
});

test('a codex that hangs is killed at the timeout and fails', async () => {
  const t0 = Date.now();
  const { r, seen } = await check('hang', { timeoutMs: 800 });
  assert.deepStrictEqual(r, { ok: false, why: "didn't end the check in 1 s; stopped" });
  assert.ok(Date.now() - t0 < 4000, 'not waited for');
  if (process.platform !== 'win32') {
    // its process group with it: the program it started is gone too
    let alive = true;
    for (let i = 0; i < 20 && alive; i++) { try { process.kill(seen.kid, 0); await new Promise((res) => setTimeout(res, 50)); } catch (_) { alive = false; } }
    assert.strictEqual(alive, false, 'the program it started is killed');
  }
});

// the limit when none is given, seen without its wait: setTimeout faked, a hang is stopped at 30 s of the fake clock
test('a codex that hangs is stopped at 30 s when no timeout is given', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const report = path.join(tmp, `report-${n + 1}.json`);   // the one check() makes next
  let r = null;
  const going = check('hang', { timeoutMs: undefined }).then((c) => { r = c.r; });
  // its timer is set before it starts: started once its report is written, waited for on the real clock
  for (let i = 0; i < 400 && !fs.existsSync(report); i++) await new Promise((res) => realTimeout(res, 25));
  t.mock.timers.tick(30000);
  await Promise.race([going, new Promise((res) => realTimeout(res, 2000))]);
  try {
    assert.deepStrictEqual(r, { ok: false, why: "didn't end the check in 30 s; stopped" });
  } finally { t.mock.timers.tick(3600000); await going; }
});

test('a program that cannot start fails: "couldn\'t be checked"', async () => {
  const r = await checkCodex({ exe: path.join(tmp, 'no-such-codex'), args: quietCodexArgs(), cache, timeoutMs: 2000 });
  assert.strictEqual(r.ok, false);
  assert.match(r.why, /^couldn't be checked: /);
});

test('the temp home is gone after a pass and after a fail', async () => {
  for (const mode of ['quiet', 'tool', 'hang']) {
    const { seen } = await check(mode, { timeoutMs: 800 });
    assert.ok(seen.home.startsWith(cache + path.sep), `${mode}: the home is under the cache folder`);
    assert.strictEqual(path.basename(seen.cwd), path.basename(seen.home), `${mode}: run in its home`);
    assert.strictEqual(fs.existsSync(seen.home), false, `${mode}: its home is removed`);
  }
  assert.deepStrictEqual(fs.readdirSync(cache), [], 'nothing left in the cache folder');
});

test('the env the codex gets holds no key of the caller\'s', async () => {
  const had = { OPENAI_API_KEY: process.env.OPENAI_API_KEY, CODEX_API_KEY: process.env.CODEX_API_KEY, AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY };
  Object.assign(process.env, { OPENAI_API_KEY: 'sk-test-caller-key', CODEX_API_KEY: 'sk-test-caller-codex', AWS_SECRET_ACCESS_KEY: 'fake-caller-secret' });
  try {
    const { r, seen } = await check('quiet');
    assert.deepStrictEqual(r, { ok: true });
    const values = JSON.stringify(seen.env);
    for (const v of ['sk-test-caller-key', 'sk-test-caller-codex', 'fake-caller-secret']) assert.ok(!values.includes(v), v);
    const keys = Object.keys(seen.env).filter((k) => !/^(PATH|HOME|CODEX_HOME|AW_CHECK_KEY|NO_PROXY|no_proxy|(HTTPS|HTTP|ALL)_PROXY|(https|http|all)_proxy|SystemRoot|USERPROFILE)$/.test(k));
    assert.deepStrictEqual(keys, [], 'nothing but the minimal env');
    assert.deepStrictEqual([seen.env.HOME, seen.env.CODEX_HOME, seen.env.AW_CHECK_KEY], [seen.home, seen.home, 'fake']);
    assert.strictEqual(seen.env.NO_PROXY, '127.0.0.1,localhost');
    assert.match(seen.env.HTTPS_PROXY, /^http:\/\/127\.0\.0\.1:\d+$/);
  } finally { for (const [k, v] of Object.entries(had)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
});

test('the prompt is the fixed line, on stdin', async () => {
  const { seen } = await check('quiet');
  assert.strictEqual(seen.stdin, CHECK_PROMPT);
  assert.strictEqual(CHECK_PROMPT, 'say ok');
  assert.ok(!seen.args.includes(CHECK_PROMPT), 'not in the arguments');
});

// the stand-in listens on loopback alone: asked in a network namespace of its own (`unshare -rn`, loopback up), so
// that one listening on every address would still reach no network
const IP = ['/usr/sbin/ip', '/sbin/ip', '/usr/bin/ip', '/bin/ip'].find((p) => fs.existsSync(p));
function noNamespace() {
  if (process.platform !== 'linux') return 'a network namespace of its own is Linux\'s';
  const ns = spawnSync('unshare', ['-rn', 'true'], { stdio: 'ignore' });
  if (ns.status !== 0) return 'no network namespace of its own can be made here (`unshare -rn`)';
  return IP ? false : 'no `ip` program to bring up loopback in it';
}
test('the stand-in server listens on 127.0.0.1 alone', { skip: noNamespace() }, () => {
  const ask = `require(${JSON.stringify(require.resolve('../src/codexCheck'))}).standInServer()`
    + '.then((s) => { process.stdout.write(s.server.address().address); s.server.close(); })';
  const sh = '"$2" link set lo up && exec "$0" -e "$1"';   // loopback up, then the stand-in's address asked
  const r = spawnSync('unshare', ['-rn', 'sh', '-c', sh, process.execPath, ask, IP],
    { encoding: 'utf8', timeout: 20000 });
  assert.strictEqual(r.stdout, '127.0.0.1', r.stderr);
});

// the real bundled codex, with the run's real quiet arguments, against the same loopback stand-in; its temp home under
// ~/.cache, since Codex refuses one under /tmp (the default cache folder, as the product's)
const bundled = sdkCodex();
test('the bundled codex passes the check with the quiet arguments', { skip: bundled ? false : 'the bundled codex program is not installed (node_modules/@openai/codex-<platform>)' }, async () => {
  const r = await checkCodex({ exe: bundled, args: quietCodexArgs({ model: 'stub-model', low: true }), timeoutMs: 60000 });
  assert.deepStrictEqual(r, { ok: true });
});
