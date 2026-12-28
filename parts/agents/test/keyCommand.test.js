'use strict';
// The company's key helper (src/keyCommand.js), run for real against a fake one (test/fixtures/fakeKeyCommand.js).
// a run that stops before it prints 'keyCommand tests passed' fails: on a wait that never ends, with nothing left to
// keep it running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
const assert = require('assert');
const path = require('path');
const { runKeyCommand, runHelper, maskReason, TEXT, TIMEOUT_MS } = require('../src/keyCommand');

const FAKE = path.join(__dirname, 'fixtures', 'fakeKeyCommand.js');
const fake = (...a) => [process.execPath, FAKE, ...a];
const KEY = 'sk-example-0123456789abcdefghijklmnop';

(async () => {
  assert.strictEqual(TIMEOUT_MS, 12 * 60e3, 'twelve minutes: a sign-in window may be open');
  // exit 0: the key, trimmed (its newline gone)
  assert.deepStrictEqual(await runKeyCommand(fake('ok', KEY)), { ok: true, key: KEY });
  // each failure, in the page's words
  assert.deepStrictEqual(await runKeyCommand(fake('fail')), { ok: false, text: "Couldn't get a key automatically: You have reached the key limit." }, 'the last non-empty stderr line');
  assert.deepStrictEqual(await runKeyCommand(fake('signin')), { ok: false, text: TEXT.signIn });
  assert.strictEqual(TEXT.signIn, "The sign-in wasn't completed.");
  assert.deepStrictEqual(await runKeyCommand(['/nonexistent/agentic-works-test/get-key']), { ok: false, text: "The key helper isn't installed." }, 'ENOENT');
  const t0 = Date.now();
  assert.deepStrictEqual(await runKeyCommand(fake('sleep'), { timeoutMs: 200 }), { ok: false, text: 'That took too long.' });
  assert(Date.now() - t0 < 5000, 'stopped at the timeout');
  assert.deepStrictEqual(await runKeyCommand(fake('empty')), { ok: false, text: "Couldn't get a key automatically: the key helper printed no key." });
  const big = await runKeyCommand(fake('big'));
  assert.deepStrictEqual(big, { ok: false, text: "Couldn't get a key automatically: the key helper printed more than a key." }, 'stdout capped');
  assert.deepStrictEqual(await runKeyCommand(fake('stdin')), { ok: true, key: 'closed' }, 'stdin is closed');
  assert.deepStrictEqual(await runKeyCommand(fake('env', 'EXAMPLE_EMAIL'), { env: { ...process.env, EXAMPLE_EMAIL: 'me@example.com' } }), { ok: true, key: 'me@example.com' }, 'the env given');
  // a helper that leaves a child behind (a browser, a refresher) holding its pipes: answered at its exit, the child stopped
  if (process.platform !== 'win32') {
    const fs = require('fs'), os = require('os');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-keycmd-'));
    const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (_) { return false; } };
    const gone = async (pid) => { for (let i = 0; i < 100 && alive(pid); i++) await new Promise((r) => setTimeout(r, 50)); return !alive(pid); };
    try {
      const pidOk = path.join(tmp, 'ok.pid');
      let t = Date.now();
      assert.deepStrictEqual(await runKeyCommand(fake('bgok', KEY, pidOk)), { ok: true, key: KEY }, 'exit 0 with a key, a child left behind');
      assert(Date.now() - t < 3000, `answered promptly (${Date.now() - t} ms)`);
      const p1 = Number(fs.readFileSync(pidOk, 'utf8'));
      assert(await gone(p1), 'the child left behind is stopped');
      const pidSleep = path.join(tmp, 'sleep.pid');
      t = Date.now();
      assert.deepStrictEqual(await runKeyCommand(fake('bgsleep', pidSleep), { timeoutMs: 300 }), { ok: false, text: 'That took too long.' });
      assert(Date.now() - t < 4000, `the timeout answers promptly (${Date.now() - t} ms)`);
      const p2 = Number(fs.readFileSync(pidSleep, 'utf8'));
      assert(await gone(p2), 'the whole group is stopped at the timeout');
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  // runHelper's `input`: a text for the program's stdin, which is closed after it; without one stdin stays ignored
  // (/dev/null, a character device)
  const script = (code) => [process.execPath, '-e', code];
  const echo = script('process.stdin.pipe(process.stdout)');
  assert.strictEqual((await runHelper(echo, { input: 'access-1\n' })).stdout, 'access-1\n');
  if (process.platform !== 'win32') {
    const kind = script("process.stdout.write(require('fs').fstatSync(0).isCharacterDevice() ? 'ignored' : 'a pipe')");
    assert.strictEqual((await runHelper(kind)).stdout, 'ignored');
    assert.strictEqual((await runHelper(kind, { input: '' })).stdout, 'a pipe', 'an empty text is a text');
  }
  // a program that ends without reading is no error, with more than a pipe holds too
  const unread = await runHelper(script('process.exit(3)'), { input: 'x'.repeat(4 * 1024 * 1024) });
  assert.deepStrictEqual([unread.end, unread.code], ['exit', 3]);
  // no file handles left, so no pipes to be had: unstartable, not a throw. In a process of its own, which takes them
  // all
  if (process.platform !== 'win32') {
    const code = [
      `const { runHelper } = require(${JSON.stringify(require.resolve('../src/keyCommand'))});`,
      "const fs = require('fs');",
      "try { for (;;) fs.openSync('/dev/null', 'r'); } catch (e) { if (e.code !== 'EMFILE') throw e; }",
      "(async () => { for (const o of [{}, { input: 'x' }]) { const r = await runHelper([process.execPath, '-e', ''], o); fs.writeSync(1, `${r.end} ${r.errCode};`); } })();",
    ].join('\n');
    const low = require('child_process').spawnSync('/bin/sh', ['-c', 'ulimit -n 64 && exec "$0" -e "$1"', process.execPath, code], { encoding: 'utf8' });
    assert.strictEqual(low.stdout, 'unstartable EMFILE;unstartable EMFILE;', low.stderr);
  }
  // the runner against a stand-in for spawn's child and a clock of the test's own, for what a real program can't be
  // made to do at a certain moment
  {
    const childProcess = require('child_process');
    const { EventEmitter } = require('events');
    const { mock } = require('node:test');
    const stream = () => Object.assign(new EventEmitter(), { destroy() {} });
    const child = () => Object.assign(new EventEmitter(), { stdout: stream(), stderr: stream(), unref() {} });
    let last;
    const where = require.resolve('../src/keyCommand'), real = childProcess.spawn, loaded = require.cache[where];
    childProcess.spawn = () => (last = child());
    delete require.cache[where];
    const fakeRun = require(where).runHelper;
    childProcess.spawn = real;
    require.cache[where] = loaded;
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      // the answer comes just after the exit, cut in the middle of a character
      const text = Buffer.from('accès');
      let run = fakeRun(['acme']);
      last.emit('exit', 0, null);
      last.stdout.emit('data', text.subarray(0, 4));
      last.stdout.emit('data', text.subarray(4));
      mock.timers.tick(200);
      assert.strictEqual((await run).stdout, 'accès');
      // a busy window: the drain's time is over before the output that had come is read, which is in the same turn
      run = fakeRun(['acme']);
      last.emit('exit', 0, null);
      mock.timers.tick(200);
      last.stdout.emit('data', Buffer.from('access-1'));
      assert.strictEqual((await run).stdout, 'access-1');
      // out of time: what it had printed is in the outcome
      run = fakeRun(['acme'], { timeoutMs: 1000 });
      last.stdout.emit('data', Buffer.from('access-1'));
      mock.timers.tick(1000);
      // and one that doesn't end even when forced is answered anyway
      mock.timers.tick(2000);
      mock.timers.tick(200);
      const out = await run;
      assert.deepStrictEqual([out.end, out.stdout], ['timeout', 'access-1']);
      // out of time it stays, also when it prints past the cap while it is being stopped
      run = fakeRun(['acme'], { timeoutMs: 1000, maxStdout: 4 });
      mock.timers.tick(1000);
      last.stdout.emit('data', Buffer.from('access-1'));
      last.emit('exit', 0, null);
      mock.timers.tick(200);
      assert.strictEqual((await run).end, 'timeout');
    } finally { mock.timers.reset(); }
  }
  // progress: each stderr line as it comes, for the page to say what the helper is doing, without the helper's own name
  // (`name: `) and with anything key-shaped masked
  const seen = [];
  assert.deepStrictEqual(await runKeyCommand(fake('progress', KEY), { onProgress: (l) => seen.push(l) }), { ok: true, key: KEY });
  assert.deepStrictEqual(seen, ['trying your saved sign-in', 'sign in to Example in the window that opens (…)']);
  // Cancel: an abort ends the run at once, the whole group stopped, answered as cancelled
  assert.strictEqual(TEXT.cancelled, 'Cancelled.');
  if (process.platform !== 'win32') {
    const fs = require('fs'), os = require('os');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-keycancel-'));
    try {
      const pid = path.join(tmp, 'c.pid'), ac = new AbortController();
      const run = runKeyCommand(fake('bgsleep', pid), { signal: ac.signal });
      while (!fs.existsSync(pid)) await new Promise((r) => setTimeout(r, 20));
      const t = Date.now(); ac.abort();
      assert.deepStrictEqual(await run, { ok: false, cancelled: true, text: 'Cancelled.' });
      assert(Date.now() - t < 4000, `cancelled promptly (${Date.now() - t} ms)`);
      const child = Number(fs.readFileSync(pid, 'utf8'));
      let alive = true; for (let i = 0; i < 100 && alive; i++) { try { process.kill(child, 0); await new Promise((r) => setTimeout(r, 50)); } catch (_) { alive = false; } }
      assert(!alive, 'the browser it left is stopped too');
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  const pre = new AbortController(); pre.abort();
  assert.deepStrictEqual(await runKeyCommand(fake('sleep'), { signal: pre.signal }), { ok: false, cancelled: true, text: 'Cancelled.' }, 'aborted before it starts');
  // a key-shaped string in stderr never reaches the reason
  const leaked = await runKeyCommand(fake('fail', `refused ${KEY} and token=abcdefghijklmnopqrstuvwxyz0123 for task-runner`));
  assert.strictEqual(leaked.ok, false);
  assert(!leaked.text.includes('sk-example') && !leaked.text.includes('abcdefghijklmnopqrstuvwxyz'), leaked.text);
  assert.strictEqual(leaked.text, "Couldn't get a key automatically: refused … and … for task-runner");
  // the reason: one line, at most 200 characters
  const long = maskReason('word '.repeat(100));
  assert(long.length <= 200 && !long.includes('\n'), long);
  assert.strictEqual(maskReason('a\tb\r\nc'), 'a b c');
  assert.strictEqual(maskReason('see "sk-ant-abc"'), 'see "…"');
  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('keyCommand tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
