'use strict';
// The speech-to-text engine, against a stand-in server. No Python, no model, no GPU.
// a run that stops before it prints 'VOICE OK' fails: on a wait that never ends, with nothing left to keep it running,
// node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const { VoiceEngine, DEFAULT_HOME, linkModels, claimInstall, CLAIM_TOUCH_MS, CLAIM_STALE_MS } = require('../src/voice');

const FAKE = path.join(__dirname, 'fakeVoiceServer.js');
const mk = () => fs.mkdtempSync(path.join(os.tmpdir(), 'perch-voice-'));
const b64 = (n) => Buffer.alloc(n).toString('base64');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** An engine whose "python" is node running the stand-in, recording every command it is asked to run. */
function engine(o = {}) {
  const home = o.home || mk(); const calls = [];
  const req = path.join(home, 'requirements.txt'); if (!fs.existsSync(req)) fs.writeFileSync(req, o.requirements || 'faster-whisper\n');
  const e = new VoiceEngine(Object.assign({ server: FAKE, requirements: req, home, idleMs: 0, python: 'python3', spawn: (cmd, args, opts) => {
    calls.push([path.basename(cmd), ...args.map((a) => (a === FAKE ? 'server.py' : a.startsWith(home) ? a.slice(home.length + 1) : a))]);
    const env = Object.assign({}, opts.env, { FAKE_VOICE: o.mode || 'ok' });
    const fail = (msg) => cp.spawn(process.execPath, ['-e', `process.stderr.write(${JSON.stringify(msg + '\n')}); process.exit(1)`], opts);
    if (args[0] === '-m' && args[1] === 'venv') {
      fs.mkdirSync(path.dirname(e.venvPython), { recursive: true }); fs.writeFileSync(e.venvPython, '');       // laid out even when it fails, as Debian's does
      if (o.noEnsurepip && !args.includes('--without-pip')) return fail('Error: Command \'[...]/venv/bin/python3\', \'-m\', \'ensurepip\', \'--upgrade\', \'--default-pip\']\' returned non-zero exit status 1.');
      return cp.spawn(process.execPath, ['-e', ''], opts);
    }
    if (args[0] === '-c' && args[1] === 'import pip') return o.noPip && !e._pipBootstrapped ? fail('ModuleNotFoundError: No module named \'pip\'') : cp.spawn(process.execPath, ['-e', ''], opts);
    if (args[0] === '-m' && args[1] === 'ensurepip') return o.noEnsurepip ? fail('No module named ensurepip') : cp.spawn(process.execPath, ['-e', ''], opts);
    if (/get-pip\.py$/.test(args[0])) { e._pipBootstrapped = fs.readFileSync(args[0], 'utf8'); return cp.spawn(process.execPath, ['-e', ''], opts); }
    if (args[0] === '-m' && args[1] === 'pip') { if (o.pipFails) return cp.spawn(process.execPath, ['-e', 'process.stderr.write("ERROR: No matching distribution found for faster-whisper\\n"); process.exit(1)'], opts); return cp.spawn(process.execPath, ['-e', ''], opts); }
    if (o.noPython) return cp.spawn('/nonexistent/python3', args, opts);
    return cp.spawn(process.execPath, [FAKE, ...args.slice(1)], Object.assign({}, opts, { env }));
  } }, o.engine));
  return { e, home, calls };
}

const step = (x) => { if (process.env.TRACE) console.error('  ..', x); };
(async () => {
  assert(DEFAULT_HOME.startsWith(os.homedir()) && /agentic-works[\\/]voice$/.test(DEFAULT_HOME), 'kept in the user\'s home, not in the system');

  step('setup');
  // ---- setup
  {
    const { e, home, calls } = engine();
    assert.deepStrictEqual([e.isInstalled(), e.status().installed, e.status().running], [false, false, false]);
    const steps = []; const ready = await e.install((m, p) => steps.push([m, p]));
    assert.deepStrictEqual(calls, [
      ['python3', '-m', 'venv', 'venv'],
      ['python', '-c', 'import pip'],
      ['python', '-m', 'pip', 'install', '--quiet', '--upgrade', 'pip'],
      ['python', '-m', 'pip', 'install', '--quiet', '-r', 'requirements.txt'],
      ['python', 'server.py', '--model', 'auto', '--device', 'auto', '--models-dir', 'models', '--download-only'],
    ], 'an environment of its own, the runtime into it, then the model, which is also loaded once to prove it runs');
    assert.deepStrictEqual(steps.map((s) => s[1]), [5, 15, 60, 100]); assert(/^Fetching the model and/.test(steps[2][0]));
    assert.deepStrictEqual([ready.device, e.isInstalled(), fs.existsSync(path.join(home, 'models'))], ['cuda', true, true]);
    const m = JSON.parse(fs.readFileSync(path.join(home, 'installed.json'), 'utf8')); assert.deepStrictEqual([m.models, m.resolved, m.device, m.requirements.length], [['auto'], 'large-v3-turbo', 'cuda', 16], 'auto is recorded as auto; what it came to is noted');

    step('again');
    // running it again is cheap and skips what is done
    calls.length = 0; await e.install();
    assert.deepStrictEqual(calls.map((c) => c.slice(0, 3).join(' ')), ['python -c import pip', 'python -m pip', 'python -m pip', 'python server.py --model'], 'the environment is not rebuilt');

    step('other model');
    // another model is a separate download; changed requirements mean a fresh install
    const small = engine({ home, engine: { model: 'small' } }).e;
    assert.strictEqual(small.isInstalled(), false, 'this model has not been fetched');
    await small.install(); assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(home, 'installed.json'), 'utf8')).models, ['auto', 'small']);
    assert.deepStrictEqual([small.isInstalled(), e.isInstalled()], [true, true]);
    fs.writeFileSync(path.join(home, 'requirements.txt'), 'faster-whisper>=2\n');
    assert.strictEqual(e.isInstalled(), false, 'the runtime it was built from has changed');
    await e.install(); assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(home, 'installed.json'), 'utf8')).models, ['auto'], 'models fetched for the old runtime are not vouched for');
    fs.rmSync(path.join(home, 'venv'), { recursive: true }); assert.strictEqual(e.isInstalled(), false, 'the environment is gone');
    fs.writeFileSync(path.join(home, 'installed.json'), '{ broken'); assert.strictEqual(e.isInstalled(), false);
    fs.rmSync(home, { recursive: true, force: true });
  }
  {
    step('failed installs');
    const a = engine({ pipFails: true });
    await assert.rejects(a.e.install(), /No matching distribution found for faster-whisper/); assert.strictEqual(a.e.isInstalled(), false, 'a failed install is not recorded as done');
    const b = engine({ mode: 'fail-load' });
    await assert.rejects(b.e.install(), /CUDA out of memory/); assert.strictEqual(b.e.isInstalled(), false);
    const c = new VoiceEngine({ server: FAKE, requirements: '/nonexistent', home: mk(), python: '/nonexistent/python3' });
    await assert.rejects(c.install(), /python3 was not found\. Install Python 3\.9 or newer, or set agents\.voice\.python/);
  }
  {
    step('python without ensurepip');
    // Debian's python3 without python3-venv: venv fails after laying the environment out, and there is no pip in it.
    // A venv without pip is taken as is, and pip comes from its own installer; ensurepip is tried first.
    const fetched = [];
    const d = engine({ noEnsurepip: true, noPip: true, engine: { fetch: async (u) => { fetched.push(u); return 'print("get-pip")'; } } });
    await d.e.install();
    assert.deepStrictEqual(d.calls.slice(0, 6).map((c) => c.slice(0, 3).join(' ')),
      ['python3 -m venv', 'python3 -m venv', 'python -c import pip', 'python -m ensurepip', 'python get-pip.py --quiet', 'python -m pip']);
    assert.deepStrictEqual([d.calls[1][3], fetched, d.e._pipBootstrapped, fs.existsSync(path.join(d.home, 'get-pip.py'))],
      ['--without-pip', ['https://bootstrap.pypa.io/get-pip.py'], 'print("get-pip")', false], 'the installer is fetched, run, and removed');
    assert.strictEqual(d.e.isInstalled(), true);
    // an environment that already exists without pip (a half-made one from an earlier try) is repaired the same way
    const f = engine({ home: d.home, noEnsurepip: true, noPip: true, engine: { fetch: async () => 'print("get-pip")' } });
    fs.writeFileSync(path.join(d.home, 'installed.json'), '{}');
    await f.e.install();
    assert.deepStrictEqual(f.calls.slice(0, 3).map((c) => c.slice(0, 3).join(' ')), ['python -c import pip', 'python -m ensurepip', 'python get-pip.py --quiet']);
    // ensurepip alone, when the Python has it
    const g = engine({ noPip: true, engine: { fetch: async () => { throw new Error('not needed'); } } });
    await g.e.install();
    assert.deepStrictEqual(g.calls.slice(0, 4).map((c) => c.slice(0, 3).join(' ')), ['python3 -m venv', 'python -c import pip', 'python -m ensurepip', 'python -m pip']);
    // and when nothing works, a message that says what to do
    const h = engine({ noEnsurepip: true, noPip: true, engine: { fetch: async () => { throw new Error('https://bootstrap.pypa.io/get-pip.py could not be fetched: ENOTFOUND'); } } });
    await assert.rejects(h.e.install(), /pip could not be installed into the voice environment \(https:\/\/bootstrap\.pypa\.io\/get-pip\.py could not be fetched: ENOTFOUND\)\. Install python3-venv, or set agents\.voice\.python/);
    assert.strictEqual(h.e.isInstalled(), false);
    for (const x of [d, g, h]) fs.rmSync(x.home, { recursive: true, force: true });
  }

  step('transcribing');
  // ---- transcribing
  {
    const { e, calls } = engine({ engine: { device: 'cpu', model: 'small' } });
    const info = await e.start();
    assert.deepStrictEqual([info.device, info.model, e.status().running, e.status().device], ['cpu', 'small', true, 'cpu']);
    assert.strictEqual(await e.start(), info, 'one server, however often it is asked for');
    assert.deepStrictEqual(calls, [['python', 'server.py', '--model', 'small', '--device', 'cpu', '--models-dir', 'models']]);
    const [a, b, c] = await Promise.all([e.transcribe({ pcm: b64(32000), sampleRate: 16000 }), e.transcribe({ pcm: b64(64), sampleRate: 48000, language: 'ko', prompt: 'Perch' }), e.transcribe({ pcm: '' })]);
    assert.deepStrictEqual([a.text, a.seconds, a.device], ['heard 32000 bytes at 16000', 1, 'cpu']);
    assert.strictEqual(b.text, 'heard 64 bytes at 48000 in ko expecting Perch', 'answers are matched to their requests, and survive being split across writes');
    assert.strictEqual(c.text, 'heard 0 bytes at 16000');
    await assert.rejects(e.transcribe({ pcm: b64(10), prompt: 'FAIL' }), /audio could not be read/);
    assert.strictEqual((await e.transcribe({ pcm: b64(2) })).text, 'heard 2 bytes at 16000', 'one failed request does not end the server');
    const p = e.proc; e.stop();
    assert.deepStrictEqual([e.status().running, e.proc, e.ready], [false, null, null]);
    await new Promise((r) => p.on('close', r)); assert.strictEqual(p.exitCode, 0, 'asked to quit, it quits');
    assert.strictEqual((await e.transcribe({ pcm: b64(4) })).text, 'heard 4 bytes at 16000', 'the next dictation starts it again');
    assert.strictEqual(calls.length, 2); e.stop();
  }
  {
    step('idle');
    // the model is unloaded when dictation has not been used for a while, and comes back on demand
    const { e, calls } = engine({ engine: { idleMs: 60 } });
    await e.transcribe({ pcm: b64(8) }); assert.strictEqual(e.status().running, true);
    await wait(30); await e.transcribe({ pcm: b64(8) }); await wait(40); assert.strictEqual(e.status().running, true, 'use keeps it alive');
    await wait(60); assert.strictEqual(e.status().running, false, 'idle, it is stopped, freeing its memory');
    await e.transcribe({ pcm: b64(8) }); assert.strictEqual(calls.length, 2); e.stop();
    assert.strictEqual(new VoiceEngine({ server: FAKE, requirements: FAKE }).idleMs, 600000, 'ten minutes unless told otherwise');
  }
  {
    step('failures');
    // failures
    const a = engine({ mode: 'fail-load' });
    await assert.rejects(a.e.transcribe({ pcm: b64(8) }), /could not load the model: CUDA out of memory/); assert.strictEqual(a.e.status().running, false);
    const b = engine({ mode: 'crash-on-request' }); await b.e.start();
    const both = await Promise.allSettled([b.e.transcribe({ pcm: b64(8) }), b.e.transcribe({ pcm: b64(8) })]);
    assert.deepStrictEqual(both.map((r) => r.status), ['rejected', 'rejected'], 'a server that dies takes its unanswered requests with it, rather than leaving them waiting');
    assert(/server stopped \(exit 139\): Segmentation fault/.test(both[0].reason.message), both[0].reason.message);
    assert.strictEqual(b.e.status().running, false);
    const c = engine({ mode: 'exit-after-ready' }); await c.e.start(); await wait(80);
    assert.strictEqual(c.e.status().running, false, 'a server that dies while idle is noticed');
    const d = engine({ noPython: true });
    await assert.rejects(d.e.transcribe({ pcm: b64(8) }), /voice input is not set up on this machine/);
    await assert.rejects(d.e.transcribe({ pcm: b64(8) }), /not set up/, 'and asking again tries again');
  }
  // ---- the models of an older place: linked, not downloaded again
  {
    const from = mk(), to = path.join(mk(), 'models');
    const snap = path.join(from, 'models--x', 'snapshots', 's');
    fs.mkdirSync(path.join(from, 'models--x', 'blobs'), { recursive: true }); fs.mkdirSync(snap, { recursive: true });
    fs.writeFileSync(path.join(from, 'models--x', 'blobs', 'b1'), 'weights');
    fs.symlinkSync('../../blobs/b1', path.join(snap, 'model.bin'));
    const n = linkModels(from, to);
    const b1 = path.join(to, 'models--x', 'blobs', 'b1');
    assert.deepStrictEqual([n, fs.readFileSync(b1, 'utf8'), fs.statSync(b1).ino === fs.statSync(path.join(from, 'models--x', 'blobs', 'b1')).ino], [2, 'weights', true], 'folders made, the file hard-linked, and the link counted with it');
    const link = path.join(to, 'models--x', 'snapshots', 's', 'model.bin');
    assert.deepStrictEqual([fs.lstatSync(link).isSymbolicLink(), fs.readlinkSync(link), fs.readFileSync(link, 'utf8')], [true, '../../blobs/b1', 'weights'], 'the link made again with its target');
    fs.rmSync(b1); fs.writeFileSync(b1, 'mine');
    assert.strictEqual(linkModels(from, to), 0, 'again: everything is there');
    assert.strictEqual(fs.readFileSync(b1, 'utf8'), 'mine', 'whatever is already there is kept');
    assert.strictEqual(linkModels(path.join(from, 'gone'), to), 0, 'no such place: nothing');
    assert.strictEqual(linkModels(null, to), 0);
    // a disk that won't link: copied
    const to2 = path.join(mk(), 'models'), realLink = fs.linkSync;
    fs.linkSync = () => { const e = new Error('cross-device'); e.code = 'EXDEV'; throw e; };
    try { assert.strictEqual(linkModels(from, to2), 2); } finally { fs.linkSync = realLink; }
    const c = path.join(to2, 'models--x', 'blobs', 'b1');
    assert.deepStrictEqual([fs.readFileSync(c, 'utf8'), fs.statSync(c).ino === fs.statSync(path.join(from, 'models--x', 'blobs', 'b1')).ino], ['weights', false], 'copied where the disk does not link');
  }
  // an install given the old models finds the model before the download
  {
    const old = mk(); fs.mkdirSync(path.join(old, 'models--x', 'blobs'), { recursive: true }); fs.writeFileSync(path.join(old, 'models--x', 'blobs', 'b1'), 'weights');
    const home = mk(); let seen = null;
    const { e } = engine({ home, engine: { oldModels: old, spawn: (cmd, args, opts) => {
      if (args.includes('--download-only')) seen = fs.existsSync(path.join(home, 'models', 'models--x', 'blobs', 'b1'));
      const env = Object.assign({}, opts.env, { FAKE_VOICE: 'ok' });
      if (args[0] === '-m' && args[1] === 'venv') { fs.mkdirSync(path.dirname(e.venvPython), { recursive: true }); fs.writeFileSync(e.venvPython, ''); return cp.spawn(process.execPath, ['-e', ''], opts); }
      if (args.includes('--download-only')) return cp.spawn(process.execPath, [FAKE, ...args.slice(1)], Object.assign({}, opts, { env }));
      return cp.spawn(process.execPath, ['-e', ''], opts);
    } } });
    await e.install();
    assert.strictEqual(seen, true, 'the model is in place when the download step runs');
  }
  // ---- a model copied whole: a copy cut short leaves nothing at the final name
  {
    const from = mk(); fs.writeFileSync(path.join(from, 'b1'), 'weights-weights');
    const to = path.join(mk(), 'models'), realLink = fs.linkSync, realCopy = fs.copyFileSync;
    fs.linkSync = () => { const e = new Error('cross-device'); e.code = 'EXDEV'; throw e; };
    fs.copyFileSync = (s, d) => { fs.writeFileSync(d, 'weig'); throw new Error('disk full'); };
    try { assert.throws(() => linkModels(from, to), /disk full/); } finally { fs.linkSync = realLink; fs.copyFileSync = realCopy; }
    assert.deepStrictEqual(fs.readdirSync(to), [], 'no file at the final name, and no temporary left');
    assert.strictEqual(linkModels(from, to), 1, 'the next install places it whole');
    assert.strictEqual(fs.readFileSync(path.join(to, 'b1'), 'utf8'), 'weights-weights');
    // on EPERM the file is copied whole
    const to2 = path.join(mk(), 'models');
    fs.linkSync = () => { const e = new Error('not permitted'); e.code = 'EPERM'; throw e; };
    try { assert.strictEqual(linkModels(from, to2), 1); } finally { fs.linkSync = realLink; }
    assert.deepStrictEqual([fs.readdirSync(to2), fs.readFileSync(path.join(to2, 'b1'), 'utf8')], [['b1'], 'weights-weights'], 'whole, and no temporary left');
  }
  // ---- one install at a time in a folder: the claim
  {
    const claimFile = (h) => path.join(h, 'install.claim');
    const home = mk();
    const a = claimInstall(home);
    assert(a && typeof a.release === 'function');
    assert.strictEqual(claimInstall(home), null, 'a second claim is refused while the first is held (this process counts as live)');
    a.release(); assert.strictEqual(fs.existsSync(claimFile(home)), false, 'released: the file is gone');
    // a claim whose process is gone is taken over
    const gone = cp.spawnSync(process.execPath, ['-e', '']).pid;
    fs.writeFileSync(claimFile(home), `${gone}-abc`);
    const b = claimInstall(home); assert(b, 'taken over');
    assert.strictEqual(fs.readFileSync(claimFile(home), 'utf8').split('-')[0], String(process.pid), 'now this one\'s');
    // a claim not touched for five minutes is taken over, though its process lives
    const past = new Date(Date.now() - 6 * 60000); fs.utimesSync(claimFile(home), past, past);
    const c = claimInstall(home); assert(c, 'stale: taken over');
    // release removes only its own claim
    b.release(); assert.strictEqual(fs.existsSync(claimFile(home)), true, 'b no longer holds it: its release leaves c\'s');
    assert.strictEqual(claimInstall(home), null, 'and c still holds it');
    c.release(); assert.strictEqual(fs.existsSync(claimFile(home)), false);
    // the holder touches its claim
    const d = claimInstall(home, { touchMs: 20 });
    const old = new Date(Date.now() - 4 * 60000); fs.utimesSync(claimFile(home), old, old);
    await wait(150);
    assert(Date.now() - fs.statSync(claimFile(home)).mtimeMs < 60000, 'touched again');
    d.release(); await wait(60); assert.strictEqual(fs.existsSync(claimFile(home)), false, 'and the touching stops with the release');
    // the intervals' defaults
    assert.deepStrictEqual([CLAIM_TOUCH_MS, CLAIM_STALE_MS], [60000, 300000]);
  }
  step('claim races');
  // ---- the claim is exclusive: never seen empty, and never taken over from the window that won it
  {
    const claimFile = (h) => path.join(h, 'install.claim');
    const minutesAgo = (h, n) => { const t = new Date(Date.now() - n * 60000); fs.utimesSync(claimFile(h), t, t); };
    // it appears whole: written to a temporary only that call names, then linked in; the temporary goes either way
    {
      const home = mk(), realLink = fs.linkSync, realWrite = fs.writeFileSync, written = [], linked = [];
      fs.writeFileSync = function (p, ...rest) { written.push(String(p)); return realWrite.call(fs, p, ...rest); };
      fs.linkSync = function (from, to) { linked.push([path.basename(String(to)), fs.readFileSync(from, 'utf8')]); return realLink.call(fs, from, to); };
      let a, b;
      try { a = claimInstall(home); b = claimInstall(home); } finally { fs.linkSync = realLink; fs.writeFileSync = realWrite; }
      assert(a && b === null, 'the first holds it; the second, refused');
      assert(!written.includes(claimFile(home)), 'never written in place, so never seen empty');
      assert.deepStrictEqual(linked.map((l) => l[0]), ['install.claim', 'install.claim'], 'linked in, by each call');
      assert(linked.every((l) => new RegExp(`^${process.pid}-[0-9a-f]{12}$`).test(l[1])), 'the token whole as it appears');
      assert.deepStrictEqual(fs.readdirSync(home), ['install.claim'], 'no temporary left, by the claim held nor by the one refused');
      a.release();
    }
    // one this code can't make, empty or naming no process (another window's still being written, ledger 174): judged
    // by its age alone, live while touched within the stale time
    for (const text of ['', 'not a pid']) {
      const home = mk(); fs.writeFileSync(claimFile(home), text);
      assert.strictEqual(claimInstall(home), null, `a fresh claim ${JSON.stringify(text)} is never taken over`);
      assert.deepStrictEqual([fs.readdirSync(home), fs.readFileSync(claimFile(home), 'utf8')], [['install.claim'], text], 'and is left as it was');
      minutesAgo(home, 6);
      const c = claimInstall(home); assert(c, `untouched for six minutes, ${JSON.stringify(text)} is taken over`);
      assert.strictEqual(fs.readFileSync(claimFile(home), 'utf8').split('-')[0], String(process.pid));
      c.release(); assert.deepStrictEqual(fs.readdirSync(home), []);
    }
    // two windows take over one dead claim at once (ledger 175): B goes between C's look at it and C's move. C finds a
    // claim it didn't judge, puts it back, and answers none; B's stands
    const gone = cp.spawnSync(process.execPath, ['-e', '']).pid;
    const race = (home, between) => {
      const real = { unlinkSync: fs.unlinkSync, renameSync: fs.renameSync, linkSync: fs.linkSync };
      const restore = () => Object.assign(fs, real);
      const hook = (name) => function (p, ...rest) { const go = between(name, String(p), String(rest[0] || '')); if (go) { restore(); go(); hook.again(); } return real[name].call(fs, p, ...rest); };
      hook.again = () => { for (const name of Object.keys(real)) fs[name] = hook(name); };
      hook.again();
      try { return claimInstall(home); } finally { restore(); }
    };
    {
      const home = mk(); fs.writeFileSync(claimFile(home), `${gone}-dead`); minutesAgo(home, 2);
      let b = null, bToken = null;
      // C's first move of the claim file, whichever: B first
      const c = race(home, (name, p) => !b && name !== 'linkSync' && p === claimFile(home) && (() => { b = claimInstall(home); bToken = fs.readFileSync(claimFile(home), 'utf8'); }));
      assert(b, 'B took the dead claim over');
      assert.strictEqual(c, null, 'C, which judged the dead claim, answers none');
      assert.strictEqual(fs.readFileSync(claimFile(home), 'utf8'), bToken, "B's claim stands");
      assert.deepStrictEqual(fs.readdirSync(home), ['install.claim'], 'nothing else left');
      b.release(); assert.deepStrictEqual(fs.readdirSync(home), [], "B's release takes it");
    }
    // and when a newer claim, D's, stands before C can put B's back, C answers none and leaves B's where it moved it:
    // never deleted, as C didn't judge it
    {
      const home = mk(); fs.writeFileSync(claimFile(home), `${gone}-dead`); minutesAgo(home, 2);
      let b = null, bToken = null, d = null, dToken = null, moved = false;
      const c = race(home, (name, p, to) => {
        if (!b && name !== 'linkSync' && p === claimFile(home)) return () => { b = claimInstall(home); bToken = fs.readFileSync(claimFile(home), 'utf8'); moved = true; };
        if (moved && !d && name === 'linkSync' && to === claimFile(home)) return () => { d = claimInstall(home); dToken = fs.readFileSync(claimFile(home), 'utf8'); };
        return null;
      });
      assert(b && d, 'B, then D');
      assert.strictEqual(c, null, 'C answers none');
      assert.strictEqual(fs.readFileSync(claimFile(home), 'utf8'), dToken, "D's claim stands");
      const others = fs.readdirSync(home).filter((n) => n !== 'install.claim');
      assert.deepStrictEqual(others.map((n) => fs.readFileSync(path.join(home, n), 'utf8')), [bToken], "B's claim is left, moved aside");
      d.release(); b.release();
    }
  }
  // an install while another holds the claim changes nothing and says busy
  {
    const old = mk(); fs.mkdirSync(path.join(old, 'models--x'), { recursive: true }); fs.writeFileSync(path.join(old, 'models--x', 'b1'), 'w');
    const home = mk(); const held = claimInstall(home);
    const { e, calls } = engine({ home, engine: { oldModels: old } });
    await assert.rejects(e.install(), (err) => err.busy === true && /another window is setting up voice input/.test(err.message));
    assert.deepStrictEqual([calls.length, fs.existsSync(path.join(home, 'models'))], [0, false], 'nothing run, nothing made, nothing linked');
    held.release();
    await e.install(); assert.strictEqual(e.isInstalled(), true, 'once the other is done, it goes ahead');
  }
  // two installs at once in one engine run once; the claim is released after an install, and after a failed one
  {
    const { e, home, calls } = engine();
    const p1 = e.install(), p2 = e.install();
    assert.strictEqual(p1, p2); await p1;
    assert.strictEqual(calls.filter((c) => c[1] === '-m' && c[2] === 'venv').length, 1, 'one environment made');
    assert.strictEqual(e.installing, null);
    assert.strictEqual(fs.existsSync(path.join(home, 'install.claim')), false, 'released after an install');
    const bad = engine({ pipFails: true });
    await assert.rejects(bad.e.install(), /No matching distribution/);
    assert.strictEqual(fs.existsSync(path.join(bad.home, 'install.claim')), false, 'and after a failed one');
  }
  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('VOICE OK');
})().catch((e) => { console.error('VOICE FAILED:', e.stack || e.message); process.exit(1); });
