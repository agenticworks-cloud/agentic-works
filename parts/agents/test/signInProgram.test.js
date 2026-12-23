'use strict';
// The company's sign-in program (src/signInProgram.js, note 821): the callback prefix a sign-in page names, the
// callback line in the program's output, the program's run (a fake spawn for what it is given and how it ends; for
// real, only this node in its place), and the callback's request (over a socket, to a server on 127.0.0.1 only). No
// browser is ever started.
// A run that stops before it prints 'signInProgram tests passed' fails: on a wait that never ends, with nothing left to
// keep it running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
const assert = require('assert');
const http = require('http');
const net = require('net');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { OUT_MAX, startSignInProgram, callbackOf, callbackLine, deliverCallback } = require('../src/signInProgram');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 2000) => { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error('timed out waiting'); await wait(5); } };
// Claude Code's sign-in page as it hands it to BROWSER, its callback Claude Code's listener on this machine
const PAGE = 'https://claude.com/cai/oauth/authorize?code=true&client_id=x&redirect_uri=http%3A%2F%2Flocalhost%3A4545%2Fcallback&login_hint=ben.carter%40acme.example';
const CALLBACK = 'http://localhost:4545/callback';
const withRedirect = (r) => PAGE.replace('http%3A%2F%2Flocalhost%3A4545%2Fcallback', encodeURIComponent(r));
/** A server on 127.0.0.1, on a port of its own (http's, else a plain socket's); its connections closed with it. */
const serve = async (answer, { raw = false } = {}) => {
  const server = raw ? net.createServer(answer) : http.createServer(answer), sockets = new Set();
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { port: server.address().port, close: () => { for (const s of sockets) s.destroy(); return new Promise((r) => server.close(r)); } };
};

(async () => {
  assert.strictEqual(OUT_MAX, 64 * 1024);

  // ---- the callback prefix: the redirect_uri the page names, only on this machine: http, localhost or 127.0.0.1, a
  // port, and the slash after it, so nothing after the port can name another host
  assert.strictEqual(callbackOf(PAGE), CALLBACK);
  assert.strictEqual(callbackOf(withRedirect('http://127.0.0.1:4545/callback')), 'http://127.0.0.1:4545/callback');
  for (const r of ['https://localhost:4545/callback', 'http://localhost/callback', 'http://localhost:4545', 'http://localhost:4545' + '@evil.example/', 'http://example.com:4545/callback'])
    assert.strictEqual(callbackOf(withRedirect(r)), '', r);
  // this machine's listener named further on, not at its start, is another host's address
  assert.strictEqual(callbackOf(withRedirect('https://example.com/next?to=http://localhost:4545/callback')), '', 'named further on');
  assert.strictEqual(callbackOf('https://claude.com/cai/oauth/authorize?code=true&client_id=x'), '', 'no redirect_uri');
  assert.strictEqual(callbackOf('not a url'), '', 'a bad address');

  // ---- the callback line: the first line of the output that starts with the prefix, its line end trimmed
  assert.strictEqual(callbackLine('noise\r\nhttp://localhost:4545/callback?code=c0de&state=s\r\nmore', CALLBACK), 'http://localhost:4545/callback?code=c0de&state=s');
  assert.strictEqual(callbackLine(`${CALLBACK}?code=1\n${CALLBACK}?code=2\n`, CALLBACK), `${CALLBACK}?code=1`, 'the first');
  assert.strictEqual(callbackLine(`seen: ${CALLBACK}?code=c0de&state=s\n`, CALLBACK), '', 'the prefix inside a line');
  assert.strictEqual(callbackLine(`${CALLBACK}?code=c0de&state=s\n`, ''), '', 'no prefix');
  assert.strictEqual(callbackLine('', CALLBACK), '', 'nothing printed');

  // ---- the program's run, with a fake spawn: what it is given, its output, how it ends. The fake child has no pid, so
  // a stop signals nothing
  const fakeSpawn = () => {
    const calls = [], children = [];
    const spawn = (cmd, args, options) => { const c = new EventEmitter(); c.stdout = new EventEmitter(); calls.push({ cmd, args, options }); children.push(c); return c; };
    return { spawn, calls, children };
  };
  const ENV = { ACME_EMAIL: 'ben.carter@acme.example' };
  {
    const f = fakeSpawn();
    const run = startSignInProgram(['/opt/acme/sign-in-browser', '--quiet', PAGE, CALLBACK], { env: ENV, spawn: f.spawn });
    const { cmd, args, options } = f.calls[0];
    assert.deepStrictEqual([cmd, args], ['/opt/acme/sign-in-browser', ['--quiet', PAGE, CALLBACK]], 'run as given');
    assert.deepStrictEqual({ shell: options.shell, detached: options.detached, stdio: options.stdio }, { shell: false, detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
    assert.strictEqual(options.env, ENV, 'the env given');
    const c = f.children[0];
    c.stdout.emit('data', Buffer.from('noise\n'));
    c.stdout.emit('data', Buffer.from(`${CALLBACK}?code=c0de`));
    c.emit('exit', 0, null);
    c.stdout.emit('data', Buffer.from('&state=s\n'));   // a moment after its exit, still to be read
    assert.deepStrictEqual(await run.done, { code: 0, signal: null, error: '', stopped: false, out: `noise\n${CALLBACK}?code=c0de&state=s\n` }, 'its output, joined');
    run.stop();   // over already: nothing to stop
  }
  {
    const f = fakeSpawn();
    const run = startSignInProgram(['/opt/acme/sign-in-browser', PAGE, CALLBACK], { spawn: f.spawn });
    const c = f.children[0];
    c.stdout.emit('data', Buffer.from('a'.repeat(OUT_MAX - 10)));
    c.stdout.emit('data', Buffer.from('b'.repeat(100)));
    c.stdout.emit('data', Buffer.from('c'.repeat(50)));
    c.emit('exit', 3, null); c.emit('close', 3, null);
    assert.deepStrictEqual(await run.done, { code: 3, signal: null, error: '', stopped: false, out: 'a'.repeat(OUT_MAX - 10) + 'b'.repeat(10) }, 'kept up to OUT_MAX bytes, the rest dropped');
  }
  {
    const f = fakeSpawn();
    const run = startSignInProgram(['/opt/acme/sign-in-browser', PAGE, CALLBACK], { spawn: f.spawn });
    f.children[0].emit('error', Object.assign(new Error('spawn /opt/acme/sign-in-browser ENOENT'), { code: 'ENOENT' }));
    assert.deepStrictEqual(await run.done, { code: null, signal: null, error: 'ENOENT', stopped: false, out: '' });
    const thrown = startSignInProgram(['/opt/acme/sign-in-browser'], { spawn: () => { throw Object.assign(new Error('no'), { code: 'EACCES' }); } });
    assert.deepStrictEqual(await thrown.done, { code: null, signal: null, error: 'EACCES', stopped: false, out: '' }, 'a spawn that throws');
  }
  {
    // started: true once it runs (its spawn event), false when it can't be started (an error first, or a spawn that
    // throws), so the window says where the page opened only once the program runs
    const f = fakeSpawn();
    const run = startSignInProgram(['/opt/acme/sign-in-browser', PAGE, CALLBACK], { spawn: f.spawn });
    let started = null;
    run.started.then((v) => { started = v; });
    await wait(10);
    assert.strictEqual(started, null, 'not before its spawn event');
    f.children[0].emit('spawn');
    assert.strictEqual(await run.started, true, 'its spawn event');
    f.children[0].emit('exit', 3, null); f.children[0].emit('close', 3, null);
    assert.deepStrictEqual([await run.started, (await run.done).code], [true, 3], 'it ran, whatever its exit');
    const g = fakeSpawn();
    const missing = startSignInProgram(['/opt/acme/sign-in-browser', PAGE, CALLBACK], { spawn: g.spawn });
    g.children[0].emit('error', Object.assign(new Error('spawn /opt/acme/sign-in-browser ENOENT'), { code: 'ENOENT' }));
    assert.deepStrictEqual([await missing.started, (await missing.done).error], [false, 'ENOENT'], 'not there');
    const thrown = startSignInProgram(['/opt/acme/sign-in-browser'], { spawn: () => { throw Object.assign(new Error('no'), { code: 'EACCES' }); } });
    assert.strictEqual(await thrown.started, false, 'a spawn that throws');
    // an error once it runs (a signal it couldn't be sent): it had started all the same
    const h = fakeSpawn();
    const late = startSignInProgram(['/opt/acme/sign-in-browser', PAGE, CALLBACK], { spawn: h.spawn });
    h.children[0].emit('spawn');
    h.children[0].emit('error', Object.assign(new Error('kill EPERM'), { code: 'EPERM' }));
    assert.deepStrictEqual([await late.started, (await late.done).error], [true, 'EPERM']);
    // a child that ends with no word of its start (as the fakes above do): it ran, known by its end at the latest
    const k = fakeSpawn();
    const quiet = startSignInProgram(['/opt/acme/sign-in-browser', PAGE, CALLBACK], { spawn: k.spawn });
    k.children[0].emit('exit', 0, null); k.children[0].emit('close', 0, null);
    assert.strictEqual(await quiet.started, true, 'started by its end');
  }
  {
    // stop(): its end says it was stopped
    const f = fakeSpawn();
    const run = startSignInProgram(['/opt/acme/sign-in-browser', PAGE, CALLBACK], { spawn: f.spawn });
    run.stop(); run.stop();
    f.children[0].emit('exit', null, 'SIGTERM');
    assert.deepStrictEqual(await run.done, { code: null, signal: 'SIGTERM', error: '', stopped: true, out: '' });
    // and the time running out stops it too
    const g = fakeSpawn();
    const timed = startSignInProgram(['/opt/acme/sign-in-browser', PAGE, CALLBACK], { spawn: g.spawn, timeoutMs: 20 });
    await wait(60);
    g.children[0].emit('exit', null, 'SIGTERM');
    assert.deepStrictEqual(await timed.done, { code: null, signal: 'SIGTERM', error: '', stopped: true, out: '' }, 'the timeout');
  }

  // ---- for real: this node in the company program's place, the page and the prefix its last two arguments, printing
  // the callback with a code, as the program does once the browser is sent there
  {
    const run = startSignInProgram([process.execPath, '-e', 'console.log(process.argv.at(-1) + "?code=c0de&state=s")', PAGE, CALLBACK]);
    const r = await run.done;
    assert.deepStrictEqual([await run.started, r.code, r.error, r.stopped, callbackLine(r.out, CALLBACK)], [true, 0, '', false, `${CALLBACK}?code=c0de&state=s`]);
    const missing = startSignInProgram(['/nonexistent/aw-sign-in-browser', PAGE, CALLBACK]);
    assert.deepStrictEqual([await missing.started, (await missing.done).error], [false, 'ENOENT'], 'not there: never started');
  }
  if (process.platform !== 'win32') {
    // one that would run on: stopped, and stopped as its time runs out, its process group signalled
    const forever = [process.execPath, '-e', 'setInterval(() => {}, 1000)', PAGE, CALLBACK];
    const run = startSignInProgram(forever);
    await wait(100); run.stop();
    const r = await run.done;
    assert.deepStrictEqual([r.code, r.signal, r.stopped], [null, 'SIGTERM', true]);
    const t0 = Date.now(), timed = await startSignInProgram(forever, { timeoutMs: 100 }).done;
    assert.deepStrictEqual([timed.signal, timed.stopped], ['SIGTERM', true]);
    assert(Date.now() - t0 < 3000, `stopped at the timeout (${Date.now() - t0} ms)`);
  }
  if (process.platform !== 'win32') {
    // stop() signals its whole process group: the browser it opened goes with it, and one that ignores SIGTERM gets
    // SIGKILL once the grace is over. Each says in a file of its own that it is set up, so the stop comes after; none
    // lives over 5 s, stopped or not
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-sign-in-program-'));
    const alive = (pid) => {
      try { process.kill(pid, 0); } catch (e) { return e.code === 'EPERM'; }
      // ended, and not yet reaped, is gone
      try { return !/^\d+ \(.*\) Z/.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch (_) { return true; }
    };
    try {
      const pidFile = path.join(dir, 'browser.pid');
      const opener = "const fs = require('fs'); const b = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 5000)'], { stdio: 'ignore' }); "
        + "fs.writeFileSync(process.argv[1] + '.tmp', String(b.pid)); fs.renameSync(process.argv[1] + '.tmp', process.argv[1]); setTimeout(() => process.exit(0), 5000);";
      const run = startSignInProgram([process.execPath, '-e', opener, pidFile, PAGE, CALLBACK]);
      await until(() => fs.existsSync(pidFile), 5000);
      const browser = Number(fs.readFileSync(pidFile, 'utf8'));
      run.stop();
      assert.strictEqual((await run.done).signal, 'SIGTERM');
      await until(() => !alive(browser), 2000).catch(() => { throw new Error('the browser it opened still runs after stop()'); });
      const ready = path.join(dir, 'stubborn.ready');
      const stubborn = "process.on('SIGTERM', () => {}); require('fs').writeFileSync(process.argv[1], 'y'); setTimeout(() => process.exit(7), 5000);";
      const held = startSignInProgram([process.execPath, '-e', stubborn, ready, PAGE, CALLBACK], { killGraceMs: 100 });
      await until(() => fs.existsSync(ready), 5000);
      held.stop();
      const r = await held.done;
      assert.deepStrictEqual([r.code, r.signal, r.stopped], [null, 'SIGKILL', true], 'one that ignores SIGTERM: SIGKILL after the grace');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  // ---- the callback, requested as the browser would have, over a socket of its own: true on the first byte answered,
  // a redirect not followed. Not with the http module: in VS Code's extension host its proxy agent patches that module
  // in place and logs a request to localhost with its whole address, the one-time code in it
  {
    const seen = [];
    const s = await serve((req, res) => { seen.push([req.method, req.url, req.headers.host]); res.writeHead(302, { Location: 'https://claude.ai/oauth/code/success' }); res.end(); });
    // http patched in place, as that proxy agent does it: never used. The socket is given the host and port alone
    const was = { get: http.get, request: http.request }, viaHttp = [], given = [];
    http.get = http.request = (...a) => { viaHttp.push(a); throw new Error('the http module may not be used'); };
    try {
      const connect = (o) => { given.push(o); return net.connect(o); };
      assert.strictEqual(await deliverCallback(`http://127.0.0.1:${s.port}/callback?code=c0de&state=s`, { connect }), true);
    } finally { Object.assign(http, was); }
    assert.deepStrictEqual(seen, [['GET', '/callback?code=c0de&state=s', `127.0.0.1:${s.port}`]], 'its path and query, its host');
    assert.deepStrictEqual([viaHttp, given], [[], [{ host: '127.0.0.1', port: s.port }]], 'no http; host and port alone');
    await s.close();
    assert.strictEqual(await deliverCallback(`http://127.0.0.1:${s.port}/callback?code=c0de&state=s`), false, 'a closed port');
  }
  {
    // what is sent, byte for byte; the first byte answered is enough, and the socket is then let go
    let got = '', closed = false;
    const s = await serve((c) => {
      c.on('data', (b) => { got += b; if (got.endsWith('\r\n\r\n')) c.write('H'); });
      c.on('close', () => { closed = true; });
    }, { raw: true });
    assert.strictEqual(await deliverCallback(`http://127.0.0.1:${s.port}/callback?code=c0de&state=s`, { timeoutMs: 5000 }), true);
    assert.strictEqual(got, `GET /callback?code=c0de&state=s HTTP/1.1\r\nHost: 127.0.0.1:${s.port}\r\nConnection: close\r\n\r\n`);
    await until(() => closed);
    await s.close();
  }
  {
    // nowhere but this machine: no connection made. A port out of range too; a connect that throws is false, not thrown
    const asked = [];
    const connect = (...a) => { asked.push(a); throw new Error('no connection may be made'); };
    for (const u of ['http://example.com:80/x', 'https://localhost:4545/callback?code=c0de', 'http://localhost:4545' + '@evil.example/x', 'https://example.com/next?to=http://localhost:4545/callback?code=c0de', 'http://localhost:99999/callback?code=c0de', '', undefined])
      assert.strictEqual(await deliverCallback(u, { connect }), false, String(u));
    assert.deepStrictEqual(asked, [], 'no connection');
    assert.strictEqual(await deliverCallback(`${CALLBACK}?code=c0de&state=s`, { connect }), false, 'a connect that throws');
    assert.strictEqual(asked.length, 1);
  }
  {
    // a listener that never answers: false once the time runs out
    const s = await serve(() => { /* never answers */ });
    const t0 = Date.now();
    assert.strictEqual(await deliverCallback(`http://127.0.0.1:${s.port}/callback?code=c0de&state=s`, { timeoutMs: 50 }), false);
    assert(Date.now() - t0 < 2000, `answered at the timeout (${Date.now() - t0} ms)`);
    await s.close();
  }
  {
    // one that takes the request and hangs up, answering nothing: false as it closes, not at the timeout
    const s = await serve((c) => { c.once('data', () => c.end()); }, { raw: true });
    const t0 = Date.now();
    assert.strictEqual(await deliverCallback(`http://127.0.0.1:${s.port}/callback?code=c0de&state=s`, { timeoutMs: 5000 }), false);
    assert(Date.now() - t0 < 2000, `answered as it closed (${Date.now() - t0} ms)`);
    await s.close();
  }

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('signInProgram tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
