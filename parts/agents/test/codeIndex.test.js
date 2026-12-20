'use strict';
// Codebase search's Perch side (src/codeIndex.js): the Python the server runs on, the server Perch gives a tab, and the
// one-time install of search by meaning, against a stand-in for Python. No pip, no model, no network.
// a run that stops before it prints 'CODE INDEX OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const net = require('net');
const { claimInstall } = require('../src/voice');
const { CodeIndex, DEFAULT_HOME, PROBE, newerVersion, ownVersion } = require('../src/codeIndex');

const ROOT = path.join(__dirname, '..');                         // the real codeindex/: its requirements are hashed
const tmp = [];
const mk = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-codeindex-js-')); tmp.push(d); return d; };
process.on('exit', () => { for (const d of tmp) fs.rmSync(d, { recursive: true, force: true }); });

// what Ubuntu 22.04's python3 -m venv prints, on stdout, exiting 1 with stderr empty, when python3-venv is not installed
const UBUNTU_VENV = 'The virtual environment was not created successfully because ensurepip is not\navailable.  On Debian/Ubuntu systems, you need to install the python3-venv\npackage using the following command.\n\n    apt install python3.10-venv\n\nYou may need to use sudo with that command.  After installing the python3-venv\npackage, recreate your virtual environment.\n\nFailing command: /home/u/.local/share/agentic-works/codeindex/venv/bin/python3\n\n';

/** A CodeIndex whose Python is node, saying what each step would: o.fail names the step that fails. */
function make(o = {}) {
  const home = mk(); const calls = [];
  const ok = (opts, out = '') => cp.spawn(process.execPath, ['-e', `process.stdout.write(${JSON.stringify(out)})`], opts);
  const fail = (opts, msg) => cp.spawn(process.execPath, ['-e', `process.stderr.write(${JSON.stringify(msg + '\n')}); process.exit(1)`], opts);
  const ix = new CodeIndex({ root: ROOT, home, python: 'python3', oldModels: o.oldModels, fetch: async () => 'print("get-pip")', spawn: (cmd, args, opts) => {
    const a = args.map((x) => (x.startsWith(home) ? x.slice(home.length + 1) : x.startsWith(ROOT) ? path.relative(ROOT, x) : x));
    calls.push([cmd.startsWith(home) ? cmd.slice(home.length + 1) : cmd, ...a]);
    if (args[0] === '-c' && args[1] === PROBE) return o.fail === 'probe' ? fail(opts, 'AssertionError') : ok(opts);
    const noPip = o.fail === 'ensurepip' || o.fail === 'ensurepip-stdout';   // Debian says so on stderr, Ubuntu on stdout with nothing on stderr
    if (args[0] === '-m' && args[1] === 'venv') {
      fs.mkdirSync(path.dirname(ix.venvPython), { recursive: true }); fs.writeFileSync(ix.venvPython, '');   // laid out even when it fails, as Debian's does
      if (noPip && !args.includes('--without-pip')) {
        if (o.fail === 'ensurepip') return fail(opts, "Error: Command '[...] -m ensurepip --upgrade --default-pip' returned non-zero exit status 1.");
        return cp.spawn(process.execPath, ['-e', `process.stdout.write(${JSON.stringify(UBUNTU_VENV)}); process.exit(1)`], opts);
      }
      return ok(opts);
    }
    if (args[0] === '-c' && args[1] === 'import pip') return noPip && !ix._pip ? fail(opts, "No module named 'pip'") : ok(opts);
    if (args[0] === '-m' && args[1] === 'ensurepip') return noPip ? fail(opts, 'No module named ensurepip') : ok(opts);
    if (/get-pip\.py$/.test(args[0])) { ix._pip = true; return ok(opts); }
    if (args[0] === '-m' && args[1] === 'pip') return o.fail === 'pip' ? fail(opts, 'ERROR: No matching distribution found for fastembed') : ok(opts);
    if (args.includes('--download-only')) {
      ix.sawModel = fs.existsSync(path.join(ix.modelsDir, 'models--x', 'blobs', 'b1'));   // what is in place when the download step runs
      assert.strictEqual(opts.env.CODEINDEX_MODELS, ix.modelsDir, 'the model goes into Perch\'s own directory');
      return o.fail === 'model' ? cp.spawn(process.execPath, ['-e', 'process.stdout.write(JSON.stringify({ready:false,error:"no route to huggingface.co"})+"\\n"); process.exit(1)'], opts)
        : ok(opts, JSON.stringify({ ready: true, model: 'sentence-transformers/all-MiniLM-L6-v2' }) + '\n');
    }
    if (args.includes('--status')) return ok(opts, 'a log line first\n' + JSON.stringify({ meaning: false, folders: [{ name: 'repo', root: args[args.length - 1] }] }) + '\n');
    return fail(opts, 'unexpected ' + args.join(' '));
  } });
  return { ix, home, calls };
}

(async () => {
  assert(DEFAULT_HOME.startsWith(os.homedir()) && /agentic-works[\\/]codeindex$/.test(DEFAULT_HOME), 'in the user\'s home, beside dictation\'s, never the system Python');

  // ---- the server a tab gets: before search by meaning is installed, on the machine's own Python
  {
    const { ix } = make();
    const s = ix.mcpServer('/w/repo');
    assert.deepStrictEqual([s.command, s.args], ['python3', [path.join(ROOT, 'codeindex', 'server.py')]]);
    assert.strictEqual(s.env.CODEINDEX_HERE, '/w/repo', 'where the tab works, for the server');
    delete s.env.CODEINDEX_HERE;
    assert.deepStrictEqual(s.env, { CODEINDEX_MODELS: ix.modelsDir, CODEINDEX_PYTHON: ix.venvPython, CODEINDEX_MARKER: ix.markerPath }, 'and where the environment will be, for the server to move onto it');
    assert.strictEqual(ix.isInstalled(), false);
    assert.deepStrictEqual([ix.mcpServer('/w/a').env.CODEINDEX_HERE, ix.mcpServer('/w/a').args.length, 'CODEINDEX_HERE' in ix.mcpServer().env, 'CODEINDEX_HERE' in ix.mcpServer([]).env], ['/w/a', 1, false, false], 'one server whatever the folders; HERE only when a string');
  }

  // ---- what the indexes hold, for the panel the footer opens: the server's --status, on the Python the server runs on
  {
    const { ix, calls } = make();
    const s = await ix.status(['/w/a', '/w/b']);
    assert.deepStrictEqual([s.meaning, s.folders, calls.pop()], [false, [{ name: 'repo', root: '/w/b' }], ['python3', 'codeindex/server.py', '--status', '/w/a', '/w/b']], 'the last line is the answer; a log line before it is not');
    assert.strictEqual((await ix.status('/w/a')).folders[0].root, '/w/a', 'one folder, as a string');
    await ix.install(() => {});
    await ix.status('/w/a');
    assert.strictEqual(calls.pop()[0], path.join('venv', 'bin', 'python'), 'search by meaning installed: on that environment\'s Python, where the packages are');
  }

  // ---- Ubuntu without python3-venv: venv lays the environment out, says why on stdout and exits 1 with nothing on stderr;
  // the environment is taken without pip all the same, and pip brought in from PyPI's bootstrap
  {
    const { ix, calls } = make({ fail: 'ensurepip-stdout' });
    await ix.install(() => {});
    assert.deepStrictEqual([calls.some((c) => c[1] === '-m' && c[2] === 'venv' && c[3] === '--without-pip'), calls.some((c) => /get-pip\.py$/.test(c[1])), ix.isInstalled()], [true, true, true]);
  }
  // a command that fails saying nothing on stderr: its last words on stdout, not just the exit code; the whole on the error
  {
    const ix = new CodeIndex({ root: ROOT, home: mk(), python: 'python3' });
    await assert.rejects(ix.run(process.execPath, ['-e', 'process.stdout.write("one\\ntwo\\n\\nthree\\nfour\\n"); process.exit(2)']), (e) => e.message === 'two three four' && /one\ntwo/.test(e.output));
    await assert.rejects(ix.run(process.execPath, ['-e', 'process.stderr.write("bad\\n"); process.stdout.write("noise\\n"); process.exit(2)']), (e) => e.message === 'bad', 'stderr first, as before');
    await assert.rejects(ix.run(process.execPath, ['-e', 'process.exit(3)']), (e) => /exited with 3$/.test(e.message), 'nothing said: the exit code');
  }

  // ---- whether this machine's Python can run it: asked once
  {
    const { ix, calls } = make();
    assert.strictEqual(await ix.probe(), true);
    assert.strictEqual(await ix.probe(), true);
    assert.strictEqual(calls.length, 1, 'asked once');
    const bad = make({ fail: 'probe' });
    assert.strictEqual(await bad.ix.probe(), false, 'too old, or SQLite without FTS5: no tool, rather than a server that fails');
  }

  // ---- installing search by meaning
  {
    const { ix, calls } = make();
    const steps = [];
    const [a, b] = [ix.install((m, p) => steps.push(p)), ix.install(() => {})];
    assert.strictEqual(a, b, 'one install at a time: a second ask waits for the first');
    assert.deepStrictEqual(await a, { ready: true, model: 'sentence-transformers/all-MiniLM-L6-v2' });
    assert.deepStrictEqual(steps, [5, 15, 70, 100]);
    assert.deepStrictEqual(calls.map((c) => c.slice(0, 3).join(' ')), ['python3 -m venv', 'venv/bin/python -c import pip', 'venv/bin/python -m pip', 'venv/bin/python -m pip', 'venv/bin/python codeindex/server.py --download-only']);
    assert(calls.some((c) => c.includes('-r') && c.includes('codeindex/requirements.txt')), 'fastembed, pinned, from Perch\'s own requirements');
    assert.strictEqual(ix.isInstalled(), true);
    assert.strictEqual(ix.mcpServer('/w').command, ix.venvPython, 'from then on, the server runs on the environment\'s Python');
    const m = JSON.parse(fs.readFileSync(ix.markerPath, 'utf8'));
    assert.deepStrictEqual([m.ready, m.model, m.requirements], [true, 'sentence-transformers/all-MiniLM-L6-v2', ix.requirementsHash()]);
    fs.writeFileSync(ix.markerPath, JSON.stringify(Object.assign(m, { requirements: 'older' })));
    assert.strictEqual(ix.isInstalled(), false, 'new requirements: installed again');
    calls.length = 0;
    await ix.install();
    assert.deepStrictEqual(calls[0].slice(0, 3), ['venv/bin/python', '-c', 'import pip'], 'the environment is there: only what changed is done');
  }

  // ---- an install given an older place's models links them first: the download step finds them
  {
    const old = mk(); fs.mkdirSync(path.join(old, 'models--x', 'blobs'), { recursive: true }); fs.writeFileSync(path.join(old, 'models--x', 'blobs', 'b1'), 'weights');
    const { ix } = make({ oldModels: old });
    await ix.install(() => {});
    assert.strictEqual(ix.sawModel, true, 'linked before the download');
    assert.strictEqual(fs.readFileSync(path.join(ix.modelsDir, 'models--x', 'blobs', 'b1'), 'utf8'), 'weights');
    const none = make(); await none.ix.install(() => {});
    assert.strictEqual(none.ix.sawModel, false, 'no older models: nothing is placed');
    assert.strictEqual(fs.existsSync(path.join(none.home, 'install.claim')), false, 'the claim is released after an install');
    // another window holds the claim: nothing is changed, and it says so
    const o2 = mk(); fs.mkdirSync(path.join(o2, 'models--x', 'blobs'), { recursive: true }); fs.writeFileSync(path.join(o2, 'models--x', 'blobs', 'b1'), 'w');
    const busy = make({ oldModels: o2 }); const held = claimInstall(busy.home);
    await assert.rejects(busy.ix.install(), (e) => e.busy === true && /another window is setting up code search/.test(e.message));
    assert.deepStrictEqual([busy.calls.length, fs.existsSync(busy.ix.modelsDir)], [0, false], 'nothing run, nothing made');
    held.release();
    await busy.ix.install(); assert.strictEqual(busy.ix.isInstalled(), true);
    const failed = make({ fail: 'pip' }); await assert.rejects(failed.ix.install(), /No matching distribution/);
    assert.strictEqual(fs.existsSync(path.join(failed.home, 'install.claim')), false, 'and after a failed one');
  }

  // ---- a Python without ensurepip (Debian, and Ubuntu without python3-venv): pip's own installer
  {
    const { ix, calls } = make({ fail: 'ensurepip' });
    await ix.install();
    assert(calls.some((c) => c.includes('--without-pip')) && calls.some((c) => /get-pip\.py$/.test(c[1] || '')), calls.map((c) => c.join(' ')).join('\n'));
    assert(!fs.existsSync(path.join(ix.home, 'get-pip.py')), 'and the installer is not left behind');
    assert.strictEqual(ix.isInstalled(), true);
  }

  // ---- failures: said, and nothing marked installed
  for (const fail of ['pip', 'model']) {
    const { ix } = make({ fail });
    await assert.rejects(ix.install(), fail === 'pip' ? /No matching distribution found for fastembed/ : /no route to huggingface\.co/);
    assert.strictEqual(ix.isInstalled(), false, fail);
    assert.strictEqual(ix.installing, null, 'and a later install may try again');
  }
  // ---- the service from Node: its folder, the window's file, ping, stop, start
  {
    const saved = { c: process.env.CODEINDEX_CACHE, x: process.env.XDG_CACHE_HOME };
    const restore = () => { for (const [k, v] of [['CODEINDEX_CACHE', saved.c], ['XDG_CACHE_HOME', saved.x]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
    try {
      const { ix } = make();
      delete process.env.CODEINDEX_CACHE; delete process.env.XDG_CACHE_HOME;
      assert.strictEqual(ix.baseDir(), path.join(os.homedir(), '.cache', 'codebase-index'));
      process.env.XDG_CACHE_HOME = '/x/cache';
      assert.strictEqual(ix.baseDir(), path.join('/x/cache', 'codebase-index'));
      process.env.CODEINDEX_CACHE = '/y/own';
      assert.strictEqual(ix.baseDir(), '/y/own');
      assert(!fs.existsSync('/y/own'), 'baseDir makes nothing');
    } finally { restore(); }

    // a short folder: a socket path has a length limit
    const base = fs.mkdtempSync(path.join('/tmp', 'ci-')); tmp.push(base);
    process.env.CODEINDEX_CACHE = base;
    const { ix } = make();
    assert.strictEqual(ix.socketPath, path.join(base, 'service.sock'));
    assert.strictEqual(ix.service, path.join(ROOT, 'codeindex', 'service.py'));

    // the window's file
    fs.mkdirSync(path.join(base, 'windows'), { mode: 0o755 }); fs.chmodSync(base, 0o755); fs.chmodSync(path.join(base, 'windows'), 0o755);
    ix.writeScope('w1', { folders: ['/r/a'], threads: 2 });
    const f = path.join(base, 'windows', 'w1.json');
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    assert.deepStrictEqual([j.pid, j.folders, j.threads, typeof j.at], [process.pid, ['/r/a'], 2, 'number']);
    assert.strictEqual(fs.statSync(path.join(base, 'windows')).mode & 0o777, 0o700, 'a looser folder is made private');
    assert.strictEqual(fs.statSync(base).mode & 0o777, 0o700);
    ix.writeScope('w1', { folders: ['/w'], workspaces: ['/git'], threads: 2 });
    assert.deepStrictEqual([JSON.parse(fs.readFileSync(f, 'utf8')).folders, JSON.parse(fs.readFileSync(f, 'utf8')).workspaces], [['/w'], ['/git']], 'the Repos part\'s workspaces too');
    ix.writeScope('w1', { folders: ['/r/b'], threads: 3 }); ix.writeScope('w1', { folders: ['/r/c'], threads: 4 });
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(f, 'utf8')).folders, ['/r/c'], 'written again, in place');
    assert.deepStrictEqual(fs.readdirSync(path.join(base, 'windows')), ['w1.json'], 'no temporary file is left');
    ix.removeScope('w1'); assert(!fs.existsSync(f));
    ix.removeScope('w1');                                      // not there: quiet

    // progress.json, and the user's pause
    assert.strictEqual(ix.progress(), null, 'no file: null');
    fs.writeFileSync(path.join(base, 'progress.json'), '{"paused":"user","copies":{}}'); assert.deepStrictEqual(ix.progress(), { paused: 'user', copies: {} });
    fs.writeFileSync(path.join(base, 'progress.json'), 'nope'); assert.strictEqual(ix.progress(), null, 'unreadable: null');
    assert.strictEqual(ix.paused(), false);
    ix.setPaused(true);
    assert.deepStrictEqual([ix.paused(), fs.statSync(path.join(base, 'paused')).mode & 0o777], [true, 0o600]);
    ix.setPaused(false); assert.deepStrictEqual([ix.paused(), fs.existsSync(path.join(base, 'paused'))], [false, false]); ix.setPaused(false);

    // ping and stop against a stand-in service
    const listen = (onConn) => new Promise((res) => { const srv = net.createServer(onConn); srv.listen(ix.socketPath, () => res(srv)); });
    assert.strictEqual(await ix.ping(), null, 'no socket: null');
    fs.writeFileSync(ix.socketPath, ''); assert.strictEqual(await ix.ping(), null, 'a file left behind, nobody listening: null'); fs.unlinkSync(ix.socketPath);
    let srv = await listen((c) => { c.on('data', (d) => { assert.deepStrictEqual(JSON.parse(String(d)), { op: 'ping' }); const r = JSON.stringify({ ok: true, version: '1.2.3', pid: 42 }) + '\n'; c.write(r.slice(0, 7)); setTimeout(() => c.end(r.slice(7)), 20); }); });
    assert.deepStrictEqual(await ix.ping(), { version: '1.2.3', pid: 42 }, 'a reply split over two reads');
    await new Promise((r) => srv.close(r));
    srv = await listen((c) => { c.on('data', () => c.end('not json\n')); });
    assert.strictEqual(await ix.ping(), null, 'a reply that is not JSON');
    await new Promise((r) => srv.close(r));
    const held = [];
    srv = await listen((c) => { held.push(c); });
    const t0 = Date.now();
    assert.strictEqual(await ix.ping(300), null, 'a server that never answers');
    assert(Date.now() - t0 < 500, `took ${Date.now() - t0} ms`);
    held.forEach((c) => c.destroy()); await new Promise((r) => srv.close(r));
    assert.strictEqual(await ix.stopService(), false, 'nothing to stop');
    assert.strictEqual(await ix.check(['/r/a']), null, 'check: no service, null');
    let asked = null;
    srv = await listen((c) => { c.on('data', (d) => { asked = JSON.parse(String(d)); c.end('{"ok":true,"copies":1}\n'); }); });
    assert.deepStrictEqual([await ix.check(['/r/a']), asked], [{ ok: true, copies: 1 }, { op: 'check', roots: ['/r/a'] }]);
    await new Promise((r) => srv.close(r));

    // the file list with a message (note 206, step 4): the service's files op, 300 ms at most, null on anything odd
    assert.strictEqual(await ix.files('/r/a', 'where retries back off'), null, 'files: no service, null');
    const LIST = { files: [{ path: '/r/a/x.py', start: 1, end: 9, score: 0.62 }], why: null };
    srv = await listen((c) => { c.on('data', (d) => { asked = JSON.parse(String(d)); c.end(JSON.stringify(LIST) + '\n'); }); });
    assert.deepStrictEqual([await ix.files('/r/a', 'where retries back off'), asked], [LIST, { op: 'files', here: '/r/a', query: 'where retries back off', k: 5 }]);
    await new Promise((r) => srv.close(r));
    for (const odd of [{ files: 'x' }, { files: [{ path: 3, start: 1, end: 2 }] }, { files: [{ path: '/a', start: 'x', end: 2 }] }, { error: 'no such op' }]) {
      srv = await listen((c) => { c.on('data', () => c.end(JSON.stringify(odd) + '\n')); });
      assert.strictEqual(await ix.files('/r/a', 'q'), null, `an answer not of the shape: ${JSON.stringify(odd)}`);
      await new Promise((r) => srv.close(r));
    }
    srv = await listen((c) => { c.on('data', () => c.end('{"files":[],"why":"not by meaning"}\n')); });
    assert.deepStrictEqual(await ix.files('/r/a', 'q'), { files: [], why: 'not by meaning' });
    await new Promise((r) => srv.close(r));
    const slow = [];
    srv = await listen((c) => { slow.push(c); });
    const tf = Date.now();
    assert.strictEqual(await ix.files('/r/a', 'q'), null, 'a service that does not answer in 300 ms');
    assert(Date.now() - tf < 600, `took ${Date.now() - tf} ms`);
    slow.forEach((c) => c.destroy()); await new Promise((r) => srv.close(r));

    // the index panel's totals (note 206): the service's totals op; null with no service, for an answer not of the shape
    // (an older service's "no such op" among them), or past its time
    assert.strictEqual(await ix.totals(), null, 'totals: no service, null');
    const TOTALS = { meaning: true, totals: { repositories: { copies: 161, indexed: 158, failed: 1, files: 48210, sections: 402113, vectors: 390050, by_meaning: 150, with_sections: 159, off: 3 } } };
    srv = await listen((c) => { c.on('data', (d) => { asked = JSON.parse(String(d)); c.end(JSON.stringify(TOTALS) + '\n'); }); });
    assert.deepStrictEqual([await ix.totals(), asked], [TOTALS, { op: 'totals' }]);
    await new Promise((r) => srv.close(r));
    srv = await listen((c) => { c.on('data', () => c.end('{"meaning":false,"totals":null}\n')); });
    assert.deepStrictEqual(await ix.totals(), { meaning: false, totals: null }, 'a service that has not read the switches yet: no totals');
    await new Promise((r) => srv.close(r));
    for (const odd of [{ error: "no such op: 'totals'" }, { meaning: 'yes', totals: null }, { meaning: true }, { meaning: true, totals: 'x' }, { meaning: true, totals: { repositories: 3 } }, { meaning: true, totals: {} }]) {
      srv = await listen((c) => { c.on('data', () => c.end(JSON.stringify(odd) + '\n')); });
      assert.strictEqual(await ix.totals(), null, `an answer not of the shape: ${JSON.stringify(odd)}`);
      await new Promise((r) => srv.close(r));
    }
    const mute = [];
    srv = await listen((c) => { mute.push(c); });
    const tt = Date.now();
    assert.strictEqual(await ix.totals(300), null, 'a service that does not answer in time');
    assert(Date.now() - tt < 600, `took ${Date.now() - tt} ms`);
    mute.forEach((c) => c.destroy()); await new Promise((r) => srv.close(r));

    let got = null;
    srv = await listen((c) => { c.on('data', (d) => { const m = JSON.parse(String(d)); if (m.op === 'stop') { got = m; c.write('{"ok":true}\n'); srv.close(); } else c.end('{"ok":true,"version":"1","pid":1}\n'); }); });
    assert.strictEqual(await ix.stopService(2000), true);
    assert.deepStrictEqual(got, { op: 'stop' });
    assert.strictEqual(await ix.ping(), null);
    // a service that answers the stop and stays: false, not a hang
    srv = await listen((c) => { c.on('data', (d) => { c.write(JSON.parse(String(d)).op === 'stop' ? '{"ok":true}\n' : '{"ok":true,"version":"1","pid":1}\n'); }); });
    const t1 = Date.now();
    assert.strictEqual(await ix.stopService(400), false);
    assert(Date.now() - t1 < 1500, 'gives up at its timeout');
    await new Promise((r) => { srv.close(r); srv.unref(); setTimeout(r, 50); });

    // starting it: service.py, on the Python the tab's server would use, detached, with that environment, in the root
    // folder (as a tab's server starts it: a process of the whole machine holds no project's folder open)
    {
      const seen = { unref: 0 };
      const ix2 = new CodeIndex({ root: ROOT, home: mk(), python: 'py-x', spawn: (cmd, args, o) => { Object.assign(seen, { cmd, args, o }); return { unref() { seen.unref++; } }; } });
      ix2.startService();
      assert.deepStrictEqual([seen.cmd, seen.args], ['py-x', [ix2.service]]);
      assert.strictEqual(seen.o.detached, true); assert.strictEqual(seen.o.stdio, 'ignore');
      assert.strictEqual(seen.o.cwd, '/', 'in the root folder, not the window\'s');
      assert.strictEqual(seen.o.env.CODEINDEX_PYTHON, ix2.venvPython);
      assert.strictEqual(seen.o.env.CODEINDEX_MARKER, ix2.markerPath);
      assert.strictEqual(seen.o.env.CODEINDEX_MODELS, ix2.modelsDir);
      assert.strictEqual(seen.unref, 1);
      const logged = []; const realErr = console.error; console.error = (m) => logged.push(m);
      const bad = new CodeIndex({ root: ROOT, home: mk(), spawn: () => { throw new Error('no spawn'); } });
      bad.startService();                                      // never throws
      const errs = new CodeIndex({ root: ROOT, home: mk(), spawn: () => ({ unref() {}, on(ev, fn) { if (ev === 'error') fn(new Error('ENOENT')); } }) });
      errs.startService();
      console.error = realErr;
      assert.strictEqual(logged.length, 2, 'both said, neither thrown');
    }

    // Windows: nothing is done, and nothing is run
    {
      const d = Object.getOwnPropertyDescriptor(process, 'platform');
      Object.defineProperty(process, 'platform', { value: 'win32' });
      try {
        let ran = 0;
        const w = new CodeIndex({ root: ROOT, home: mk(), spawn: () => { ran++; throw new Error('ran'); } });
        w.startService(); w.writeScope('w2', { folders: [], threads: 1 }); w.removeScope('w2');
        assert.strictEqual(await w.ping(), null); assert.strictEqual(await w.stopService(), false); assert.strictEqual(await w.probe(), false);
        const answers = await new Promise((res) => { const s = net.createServer((c) => c.on('data', () => c.end('{"meaning":true,"totals":null}\n'))); s.listen(w.socketPath, () => res(s)); });
        try { assert.strictEqual(await w.totals(), null, 'the totals not asked for, even of a service that would answer'); } finally { await new Promise((r) => answers.close(r)); }
        assert.strictEqual(ran, 0);
        assert(!fs.existsSync(path.join(base, 'windows', 'w2.json')));
      } finally { Object.defineProperty(process, 'platform', d); }
    }
    delete process.env.CODEINDEX_CACHE;
    if (saved.c !== undefined) process.env.CODEINDEX_CACHE = saved.c;
    if (saved.x !== undefined) process.env.XDG_CACHE_HOME = saved.x;

    // the order of versions, as service.newer has it
    assert.strictEqual(newerVersion('0.7.45', '0.7.44'), true);
    assert.strictEqual(newerVersion('0.10.0', '0.9.9'), true);
    assert.strictEqual(newerVersion('0.7.44', '0.7.44'), false);
    assert.strictEqual(newerVersion('1.0', '1.0.0'), false);
    assert.strictEqual(newerVersion('1.0.1', '1.0'), true);
    assert.strictEqual(newerVersion('', '0.1'), false);
    assert.strictEqual(newerVersion('dev', '0.1'), false);
    assert.strictEqual(newerVersion('0.1', 'dev'), true);
    assert.strictEqual(newerVersion('dev', ''), false);
    assert.strictEqual(newerVersion('99999999999999999999', '99999999999999999998'), true);

    // the version the window compares, as service.own_version has it: Agentic Works', from the nearest package.json
    // above the code named agentic-works (the repository's root, the installed extension's), not the part's own
    const works = JSON.parse(fs.readFileSync(path.join(ROOT, '..', '..', 'package.json'), 'utf8'));
    assert.strictEqual(works.name, 'agentic-works');
    assert.strictEqual(ownVersion(), works.version, 'Agentic Works\' version, not the part\'s own');
    // a build of the part alone has no such manifest above it: the part's own; neither there, '0'
    const alone = mk();
    fs.mkdirSync(path.join(alone, 'part', 'src'), { recursive: true });
    fs.writeFileSync(path.join(alone, 'part', 'package.json'), JSON.stringify({ name: 'perch', version: '0.7.44' }));
    assert.strictEqual(ownVersion(path.join(alone, 'part', 'src')), '0.7.44');
    assert.strictEqual(ownVersion(path.join(alone, 'none', 'src')), '0');
  }

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('CODE INDEX OK');
})().catch((e) => { console.error(e); process.exit(1); });
