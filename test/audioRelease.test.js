'use strict';
// scripts/audio-release.js, Agentic Works Audio's part of the release (note 115). Each case has a temp repo with a bare
// origin of its own, and real git there, in a home of the test's own with no git config of this machine's. gh, make,
// npm, npx and unzip are only recorded; the Marketplace and the sleeps are stand-ins. Nothing here reaches GitHub or
// the Marketplace, and nothing is installed, built or published.
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { AUDIO_FILES, TAG_PREFIX, PERCH_AUDIO_ICON_SHA256, GALLERY, VSIX_ENTRIES, state, listed, check, build,
  publish } = require('../scripts/audio-release');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'audio-release.js');
const PERCH_ICON = path.join(__dirname, 'fixtures', 'perch-audio-icon.png');   // Perch Audio's icon, byte for byte
const ID = 'agenticworks.agentic-works-audio';
const TAG = 'agentic-works-audio-v1.0.0';
const REPO = 'agenticworks-cloud/awp';
const VIEW = `gh release view v1.2.3 --repo ${REPO}`;
const REF = `gh api repos/${REPO}/git/ref/tags/${TAG}`;
const POST = (sha) => `gh api -X POST repos/${REPO}/git/refs -f ref=refs/tags/${TAG} -f sha=${sha}`;
const NEW = 'Agentic Works Audio 1.0.0: a new version, to publish';
const RELEASED = 'Agentic Works Audio 1.0.0 is released; nothing of it to publish';
const CHANGED = 'Agentic Works Audio changed since 1.0.0; raise its version in parts/agents/audio/package.json';
const LISTED_UNTAGGED = 'Agentic Works Audio 1.0.0 is on the Marketplace but has no tag; tag the commit it was '
  + 'published from, or raise its version';
const UNCOMMITTED = 'Agentic Works Audio has uncommitted changes; commit them first';
const PERCH = "Agentic Works Audio still has Perch Audio's icon; it needs its own before its first release (note 115)";
const NOT_LISTED_YET = "Agentic Works Audio 1.0.0 is published but the Marketplace doesn't list it yet; run make "
  + 'release-publish again in a few minutes';
const NOT_BUILT = 'dist/ has no Agentic Works Audio 1.0.0 built from HEAD; run make release';
const WAITING = 'Agentic Works Audio 1.0.0: waiting until the Marketplace lists it';
const TIMED_OUT = 'The operation was aborted due to timeout';   // fetch's, when its AbortSignal.timeout ends it
const USAGE = 'usage: node scripts/audio-release.js check|build|publish\n';
// What the built .vsix must hold: the engine's copies, and the recorder's library for each platform it ships to
const ENTRIES = [
  'extension/src/engine.js',
  'extension/voice/server.py',
  'extension/voice/requirements.txt',
  'extension/node_modules/@picovoice/pvrecorder-node/lib/linux/x86_64/pv_recorder.node',
  'extension/node_modules/@picovoice/pvrecorder-node/lib/mac/arm64/pv_recorder.node',
  'extension/node_modules/@picovoice/pvrecorder-node/lib/mac/x86_64/pv_recorder.node',
  'extension/node_modules/@picovoice/pvrecorder-node/lib/windows/amd64/pv_recorder.node',
  'extension/node_modules/@picovoice/pvrecorder-node/lib/windows/arm64/pv_recorder.node',
];
// What unzip -Z1 lists of the built .vsix, unless a case gives a listing of its own: those, and some of the rest, among
// them the recorder package's own test (.vscodeignore leaves out only the extension's tests, extension/test/)
const LISTING = ['extension.vsixmanifest', 'extension/package.json', 'extension/readme.md',
  'extension/src/extension.js', 'extension/node_modules/@picovoice/pvrecorder-node/test/pv_recorder.test.ts',
  ...ENTRIES];

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-audio-release-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const HOME = path.join(tmp, 'home');
fs.mkdirSync(HOME);
// git's environment, for the setup and the script alike: the test's own home, no git config of this machine's (no
// system one, and /dev/null for the global one), and a test identity
const GIT_ENV = {
  HOME, XDG_CONFIG_HOME: path.join(HOME, '.config'), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
};
// the environment the script is given: this process's, without its git settings or a Marketplace token
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_|^VSCE_PAT$/.test(k)));
Object.assign(ENV, GIT_ENV);

/** Real git, in this test's temp folder only (never this checkout), in git's test environment. */
function git(args, cwd, env = ENV) {
  const at = path.resolve(cwd || '.');
  assert.ok(at === tmp || at.startsWith(tmp + path.sep), `git runs in the test's temp folder only, not in ${at}`);
  const r = spawnSync('git', args, { cwd: at, env: { ...env, ...GIT_ENV }, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
/** git that has to work: what it printed, trimmed. */
function gitOk(cwd, ...args) {
  const r = git(args, cwd);
  assert.strictEqual(r.code, 0, `git ${args.join(' ')}: ${r.err}`);
  return r.out.trim();
}

let repos = 0;
/** A repo as a release finds it, committed and pushed to a bare origin of its own, with no tag: Agentic Works at 1.2.3,
 *  and Agentic Works Audio at 1.0.0 with an icon of its own (bytes that aren't Perch Audio's). */
function repo() {
  const n = ++repos;
  const root = path.join(tmp, `repo${n}`);
  const origin = path.join(tmp, `origin${n}.git`);
  const put = (file, data) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), data);
  };
  const json = (v) => `${JSON.stringify(v, null, 2)}\n`;
  fs.mkdirSync(root);
  gitOk(tmp, '-c', 'init.defaultBranch=main', 'init', '-q', '--bare', origin);
  gitOk(root, '-c', 'init.defaultBranch=main', 'init', '-q');
  put('agentic-works.json', json({ name: 'agentic-works', publisher: 'agenticworks', version: '1.2.3' }));
  put('README.md', '# Agentic Works\n');
  put('parts/agents/.gitignore', 'audio/node_modules/\naudio/src/engine.js\naudio/voice/\n');   // the real one's
  put('parts/agents/audio/package.json', json({ name: 'agentic-works-audio', displayName: 'Agentic Works Audio',
    version: '1.0.0', publisher: 'agenticworks', icon: 'media/icon.png' }));
  put('parts/agents/audio/src/extension.js', "'use strict';\n");
  put('parts/agents/audio/media/icon.png', 'an icon of its own\n');
  put('parts/agents/src/voice.js', "'use strict';\n");
  put('parts/agents/voice/server.py', '# the engine\n');
  put('parts/agents/voice/requirements.txt', 'faster-whisper\n');
  gitOk(root, 'add', '-A');
  gitOk(root, 'commit', '-q', '-m', 'Agentic Works 1.2.3');
  gitOk(root, 'remote', 'add', 'origin', origin);
  gitOk(root, 'push', '-q', 'origin', 'HEAD:refs/heads/main');
  const dist = path.join(root, 'dist');
  return {
    root, origin, put, dist,
    audio: path.join(root, 'parts', 'agents', 'audio'),
    vsix: path.join(dist, 'agentic-works-audio-1.0.0.vsix'),
    commitFile: path.join(dist, 'agentic-works-audio-1.0.0.commit'),
    head: () => gitOk(root, 'rev-parse', 'HEAD'),
    tag: () => gitOk(root, 'tag', TAG, 'HEAD'),
    /** The commit the tag is at, here; null when there is no tag. */
    tagged: () => {
      const r = git(['rev-parse', '--verify', '--quiet', `refs/tags/${TAG}^{commit}`], root);
      return r.code === 0 ? r.out.trim() : null;
    },
    commit: (file, data) => {
      put(file, data);
      gitOk(root, 'add', file);
      gitOk(root, 'commit', '-q', '-m', `${file}, changed`);
    },
  };
}

/** The `run` the script is given: real git, and gh, make, npm, npx and unzip recorded only. A call is answered by
 *  `answers[its command line]` when there is one (for git too, in place of running it), else by git, or exit 0 saying
 *  nothing; unzip lists `listing`, an entry a line, as unzip -Z1 does. The vsce package call writes its --out file, as
 *  vsce does. */
function runner(answers = {}, listing = LISTING) {
  const calls = [];
  const run = (cmd, args, { cwd, env, show } = {}) => {
    const line = [cmd, ...args].join(' ');
    calls.push({ cmd, args, line, cwd, env, show });
    if (Object.hasOwn(answers, line)) return answers[line];
    if (cmd === 'git') return git(args, cwd, env);
    assert.ok(['gh', 'make', 'npm', 'npx', 'unzip'].includes(cmd),
      `the script runs only git, gh, make, npm, npx and unzip: ${line}`);
    if (cmd === 'npx' && args[2] === 'package') fs.writeFileSync(args[args.indexOf('--out') + 1], 'a .vsix\n');
    if (cmd === 'unzip') return { code: 0, out: listing.map((entry) => `${entry}\n`).join(''), err: '' };
    return { code: 0, out: '', err: '' };
  };
  return { run, calls, ran: () => calls.filter((c) => c.cmd !== 'git') };
}

/** A stand-in for fetch, answering as the Marketplace: from its `from`th answer on (counting from 1) it lists Agentic
 *  Works Audio 1.0.0, and before that nothing. `failing` names answers that throw, as fetch does when it can't connect
 *  ('throw') or when the request's signal times out ('timeout'), or that are an HTTP error (its status). */
function marketplace(from = Infinity, failing = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    const n = calls.length;
    if (failing[n] === 'throw') {
      throw new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND marketplace.visualstudio.com') });
    }
    if (failing[n] === 'timeout') throw new DOMException(TIMED_OUT, 'TimeoutError');
    if (failing[n]) return new Response('{}', { status: failing[n] });
    const audio = { publisher: { publisherName: 'agenticworks' }, extensionName: 'agentic-works-audio',
      versions: [{ version: '1.0.0' }] };
    return Response.json({ results: [{ extensions: n < from ? [] : [audio] }] });
  };
  return { fetch, calls };
}

/** What one call of the script is given (`o`), and what it said, ran, asked and slept. */
function opts(r, { run = runner(), market = marketplace(), env = ENV, waitMs, extract = () => {} } = {}) {
  const said = [];
  const slept = [];
  const o = {
    root: r.root, run: run.run, fetch: market.fetch, env, extract,   // the stand-in .vsix is no zip
    say: (line) => said.push(line), sleep: async (ms) => { slept.push(ms); },
  };
  if (waitMs !== undefined) o.waitMs = waitMs;
  return { o, said, slept, run, market, ran: () => run.ran().map((c) => c.line) };
}

/** A repo with a new version, built as make release builds it. */
async function built() {
  const r = repo();
  await build(opts(r).o);
  assert.ok(fs.existsSync(r.vsix) && fs.existsSync(r.commitFile), 'built');
  return r;
}
// GitHub has no release v1.2.3, and origin no tag
const NOT_FOUND = {
  [VIEW]: { code: 1, out: '', err: 'release not found\n' },
  [REF]: { code: 1, out: '{"message":"Not Found","status":"404"}', err: 'gh: Not Found (HTTP 404)\n' },
};
const PUBLISH = (r, ...more) => ['npx --yes @vscode/vsce publish --packagePath', r.vsix, ...more].join(' ');
const STATE = (kind, changed = []) => ({ id: ID, version: '1.0.0', tag: TAG, kind, changed });
/** Whether each question to the Marketplace went with a signal, which is what times it out. */
const timed = (market) => market.calls.length > 0
  && market.calls.every((x) => x.init.signal instanceof AbortSignal && !x.init.signal.aborted);

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test("its constants; the fixture is Perch Audio's icon", () => {
  assert.deepStrictEqual(AUDIO_FILES, ['parts/agents/audio', 'parts/agents/src/voice.js',
    'parts/agents/voice/server.py', 'parts/agents/voice/requirements.txt']);
  assert.strictEqual(TAG_PREFIX, 'agentic-works-audio-v');
  assert.strictEqual(PERCH_AUDIO_ICON_SHA256, '827a2adbef8226ab4e624e020c44cfc1c51484617f6cf503889186d42fb481b1');
  assert.strictEqual(GALLERY, 'https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery');
  assert.deepStrictEqual(VSIX_ENTRIES, ENTRIES);
  assert.strictEqual(crypto.createHash('sha256').update(fs.readFileSync(PERCH_ICON)).digest('hex'),
    PERCH_AUDIO_ICON_SHA256);
});

test('a new version: check says so; build copies the engine in, tests, packages, and notes the commit', async () => {
  const r = repo();
  r.put('README.md', '# Agentic Works, edited: not one of the audio files\n');
  const s = opts(r);
  assert.deepStrictEqual(await state(s.o), STATE('new'));
  assert.strictEqual(s.run.calls[0].line, 'git fetch --tags --no-prune origin', 'the tags are fetched first');
  assert.deepStrictEqual([s.market.calls.length, s.market.calls[0].url], [1, GALLERY]);
  assert.ok(timed(s.market), 'the question has a timeout');
  const c = opts(r);
  await check(c.o);
  assert.deepStrictEqual([c.said, c.ran()], [[NEW], []]);
  const b = opts(r);
  await build(b.o);
  assert.deepStrictEqual(b.run.ran().map((x) => [x.line, x.cwd, x.show]), [
    ['make -C parts/agents audio-engine', r.root, true],
    ['npm ci --silent', r.audio, true],
    ['npm test --silent', r.audio, true],
    [`npx --yes @vscode/vsce package --out ${r.vsix}`, r.audio, true],
    [`unzip -Z1 ${r.vsix}`, r.root, undefined],
  ]);
  assert.strictEqual(fs.readFileSync(r.commitFile, 'utf8'), `${r.head()}\n`);
  assert.ok(fs.existsSync(r.vsix));
  assert.deepStrictEqual(b.said,
    [`Agentic Works Audio 1.0.0 is built: dist/agentic-works-audio-1.0.0.vsix, from ${r.head()}`]);
});

test('a build that fails stops there, and notes no commit', async () => {
  const r = repo();
  const b = opts(r, { run: runner({ 'npm test --silent': { code: 1, out: '', err: '' } }) });
  await assert.rejects(build(b.o),
    { name: 'Error', message: "couldn't build Agentic Works Audio 1.0.0: npm test --silent failed" });
  assert.deepStrictEqual(b.ran(), ['make -C parts/agents audio-engine', 'npm ci --silent', 'npm test --silent']);
  assert.ok(!fs.existsSync(r.commitFile));
});

test('a .vsix without the engine or a recorder library, or with its tests: build stops and notes no commit',
  async () => {
    const recorder = 'extension/node_modules/@picovoice/pvrecorder-node/lib/linux/x86_64/pv_recorder.node';
    const listings = [
      ['no recorder library', LISTING.filter((entry) => entry !== recorder),
        `the built Agentic Works Audio 1.0.0 lacks ${recorder}`],
      ['no engine', LISTING.filter((entry) => entry !== 'extension/src/engine.js'),
        'the built Agentic Works Audio 1.0.0 lacks extension/src/engine.js'],
      ['tests packaged', [...LISTING, 'extension/test/replace.test.js'],
        'the built Agentic Works Audio 1.0.0 holds its tests (extension/test/)'],
    ];
    for (const [what, listing, message] of listings) {
      const r = repo();
      const b = opts(r, { run: runner({}, listing) });
      await assert.rejects(build(b.o), { name: 'Error', message }, what);
      assert.deepStrictEqual([fs.existsSync(r.commitFile), fs.existsSync(r.vsix)], [false, true],
        `${what}: no commit noted; the .vsix stays, for a look`);
    }
  });

test("a file git doesn't have in Audio's .vsix: build stops, naming it, and notes no commit", async () => {
  const r = repo();
  const extract = (vsix, dir) => {
    fs.mkdirSync(path.join(dir, 'extension'));
    fs.writeFileSync(path.join(dir, 'extension', 'notes.txt'), 'notes\n');
  };
  await assert.rejects(build(opts(r, { extract }).o), { name: 'Error', message: 'the built Agentic Works Audio 1.0.0 holds '
    + "a file that is neither tracked by git, a copy of one, nor an npm package's: extension/notes.txt" });
  assert.deepStrictEqual([fs.existsSync(r.commitFile), fs.existsSync(r.vsix)], [false, true]);
});

test("a .vsix unzip can't list: build stops, saying why, and notes no commit", async () => {
  // what unzip said; when it said nothing, how it exited
  for (const [err, why] of [['cannot find or open x.vsix\n', 'cannot find or open x.vsix'], ['', 'unzip exited 9']]) {
    const r = repo();
    const b = opts(r, { run: runner({ [`unzip -Z1 ${r.vsix}`]: { code: 9, out: '', err } }) });
    await assert.rejects(build(b.o),
      { name: 'Error', message: `couldn't list dist/agentic-works-audio-1.0.0.vsix: ${why}` }, why);
    assert.ok(!fs.existsSync(r.commitFile), why);
  }
});

test('on the Marketplace with no tag: check, build and publish stop, running nothing and tagging nothing', async () => {
  const r = repo();
  assert.deepStrictEqual(await state(opts(r, { market: marketplace(1) }).o), STATE('listed-untagged'));
  for (const step of [check, build, publish]) {
    const c = opts(r, { market: marketplace(1) });
    await assert.rejects(step(c.o), { name: 'Error', message: LISTED_UNTAGGED }, step.name);
    assert.deepStrictEqual([c.ran(), c.said], [[], []], step.name);
    assert.strictEqual(r.tagged(), null, step.name);
  }
  assert.ok(!fs.existsSync(r.dist));
});

test('released: tagged, and only a file outside it changed since; check and build say so, and build does nothing',
  async () => {
    const r = repo();
    r.tag();
    r.commit('README.md', '# Agentic Works, with more\n');
    assert.deepStrictEqual(await state(opts(r).o), STATE('released'));
    for (const step of [check, build]) {
      const c = opts(r);
      await step(c.o);
      assert.deepStrictEqual([c.said, c.ran(), c.market.calls.length], [[RELEASED], [], 0]);
    }
    assert.ok(!fs.existsSync(r.dist), 'build writes nothing');
  });

test('changed since its tag, committed, uncommitted or untracked: check, build and publish stop, naming the files',
  async () => {
    const changes = [
      ['parts/agents/audio/src/extension.js', (r, f) => r.commit(f, "'use strict'; // changed\n")],
      ['parts/agents/voice/server.py', (r, f) => r.commit(f, '# the engine, changed\n')],
      ['parts/agents/src/voice.js', (r, f) => r.put(f, "'use strict'; // edited\n")],
      ['parts/agents/voice/requirements.txt', (r, f) => { r.put(f, 'faster-whisper==1\n'); gitOk(r.root, 'add', f); }],
      ['parts/agents/audio/src/new.js', (r, f) => r.put(f, "'use strict';\n")],
    ];
    for (const [file, change] of changes) {
      const r = repo();
      r.tag();
      const tagAt = r.tagged();
      change(r, file);
      assert.deepStrictEqual(await state(opts(r).o), STATE('changed', [file]), file);
      for (const step of [check, build, publish]) {
        const c = opts(r);
        await assert.rejects(step(c.o), { name: 'Error', message: `${CHANGED}\n  ${file}` }, `${step.name}: ${file}`);
        assert.deepStrictEqual([c.ran(), c.said], [[], []], `${step.name}: ${file}`);
        assert.deepStrictEqual([r.tagged(), gitOk(r.root, 'tag', '-l')], [tagAt, TAG], `${step.name}: no new tag`);
      }
    }
    const r = repo();
    r.tag();
    r.commit('parts/agents/voice/server.py', '# the engine, changed\n');
    r.put('parts/agents/audio/src/new.js', "'use strict';\n");
    assert.deepStrictEqual(await state(opts(r).o),
      STATE('changed', ['parts/agents/audio/src/new.js', 'parts/agents/voice/server.py']));
  });

test("ignored files (node_modules, the engine's copies) are no change: still released", async () => {
  const r = repo();
  r.tag();
  r.put('parts/agents/audio/node_modules/@picovoice/pvrecorder-node/index.js', '// a dependency\n');
  r.put('parts/agents/audio/src/engine.js', '// the engine, copied in\n');
  r.put('parts/agents/audio/voice/server.py', '# the engine, copied in\n');
  assert.deepStrictEqual(await state(opts(r).o), STATE('released'));
  const c = opts(r);
  await check(c.o);
  assert.deepStrictEqual(c.said, [RELEASED]);
});

test('a new version needs a clean tree and its own icon', async () => {
  const dirty = [
    ['an uncommitted edit', (r) => r.put('parts/agents/audio/src/extension.js', "'use strict'; // edited\n")],
    ['an untracked file', (r) => r.put('parts/agents/audio/src/new.js', "'use strict';\n")],
    ['an untracked file, with status.showUntrackedFiles=no in the repo\'s config', (r) => {
      gitOk(r.root, 'config', 'status.showUntrackedFiles', 'no');
      r.put('parts/agents/audio/src/new.js', "'use strict';\n");
    }],
  ];
  for (const [what, edit] of dirty) {
    const r = repo();
    edit(r);
    for (const step of [check, build]) {
      const c = opts(r);
      await assert.rejects(step(c.o), { name: 'Error', message: UNCOMMITTED }, what);
      assert.deepStrictEqual([c.ran(), c.said], [[], []], what);
    }
    assert.ok(!fs.existsSync(r.dist), what);
  }
  const r = repo();
  r.commit('parts/agents/audio/media/icon.png', fs.readFileSync(PERCH_ICON));
  for (const step of [check, build]) {
    const c = opts(r);
    await assert.rejects(step(c.o), { name: 'Error', message: PERCH });
    assert.deepStrictEqual([c.ran(), c.said], [[], []]);
  }
  assert.ok(!fs.existsSync(r.dist));
});

test('no origin, no Marketplace: check and build stop, saying why', async () => {
  const r = repo();
  fs.rmSync(r.origin, { recursive: true, force: true });
  for (const step of [check, build]) {
    const c = opts(r);
    await assert.rejects(step(c.o), {
      name: 'Error',
      message: /^couldn't fetch origin's tags: fatal: .*origin\d+\.git.* does not appear to be a git repository/,
    });
    assert.deepStrictEqual([c.ran(), c.market.calls.length], [[], 0]);
  }
  const q = repo();
  const why = [['throw', 'fetch failed (getaddrinfo ENOTFOUND marketplace.visualstudio.com)'], ['timeout', TIMED_OUT]];
  for (const [failing, message] of why) {
    for (const step of [check, build]) {
      const c = opts(q, { market: marketplace(Infinity, { 1: failing }) });
      await assert.rejects(step(c.o),
        { name: 'Error', message: `couldn't ask the Marketplace whether ${ID} 1.0.0 is listed: ${message}` });
      assert.deepStrictEqual(c.ran(), []);
      assert.ok(timed(c.market), 'the question had a timeout');
    }
  }
});

test("GitHub has the release already, or can't tell: publish stops before publishing anything", async () => {
  const answers = [
    [{ code: 0, out: 'title:\tAgentic Works 1.2.3\n', err: '' },
      "GitHub already has release v1.2.3; raise Agentic Works' version"],
    [{ code: 1, out: '', err: 'HTTP 401: Bad credentials\n' },
      "couldn't tell whether GitHub has release v1.2.3: HTTP 401: Bad credentials"],
  ];
  for (const [answer, message] of answers) {
    const r = await built();
    const c = opts(r, { run: runner({ [VIEW]: answer }) });
    await assert.rejects(publish(c.o), { name: 'Error', message });
    assert.deepStrictEqual(c.ran(), [VIEW], 'no npx call');
    assert.strictEqual(r.tagged(), null);
  }
});

test('publishing a new version: published, tagged at HEAD at once, listed after the wait, and the tag to origin',
  async () => {
    const runs = [[ENV, ['--azure-credential']], [{ ...ENV, VSCE_PAT: '' }, ['--azure-credential']],
      [{ ...ENV, VSCE_PAT: 'the-test-token' }, []]];
    for (const [env, credential] of runs) {
      const r = await built();
      const head = r.head();
      const c = opts(r, { run: runner(NOT_FOUND), market: marketplace(4), env });
      await publish(c.o);
      assert.deepStrictEqual(c.ran(), [VIEW, PUBLISH(r, ...credential), REF, POST(head)]);
      const lines = c.run.calls.map((x) => x.line);
      assert.strictEqual(lines[lines.indexOf(PUBLISH(r, ...credential)) + 1], `git tag ${TAG} ${head}`,
        'tagged at once');
      assert.strictEqual(r.tagged(), head, 'tagged at HEAD');
      assert.deepStrictEqual([c.slept, c.market.calls.length], [[30000, 30000], 4]);
      assert.ok(timed(c.market), "each of the wait's questions has a timeout");
      const vsce = c.run.ran()[1];
      assert.deepStrictEqual([vsce.cwd, vsce.show, vsce.env.VSCE_PAT], [r.audio, true, env.VSCE_PAT],
        'the token reaches vsce through its environment only');
      assert.deepStrictEqual(c.said, [
        `Agentic Works Audio 1.0.0 is published, and tagged ${TAG} at ${head}`,
        WAITING,
        `origin has ${TAG} now, at ${head}`,
      ]);
      if (env.VSCE_PAT) {
        assert.ok(!JSON.stringify([c.said, lines]).includes(env.VSCE_PAT), 'never said, never an argument');
      }
    }
  });

test('in the wait, an error asking the Marketplace (a timeout too) counts as not listed yet', async () => {
  const r = await built();
  const c = opts(r, { run: runner(NOT_FOUND), market: marketplace(5, { 2: 'throw', 3: 500, 4: 'timeout' }) });
  await publish(c.o);
  assert.deepStrictEqual([c.slept, c.ran().slice(-1)], [[30000, 30000, 30000], [POST(r.head())]]);
  assert.ok(timed(c.market));
});

test("the wait runs out on a failed request: the stop says it couldn't ask the Marketplace, and why", async () => {
  // released, its tag at HEAD: only the wait asks the Marketplace, which is out of reach all through it
  const r = repo();
  r.tag();
  const down = { fetch: async () => { throw new Error('getaddrinfo ENOTFOUND marketplace.visualstudio.com'); } };
  const c = opts(r, { run: runner(NOT_FOUND), market: down, waitMs: 60000 });
  await assert.rejects(publish(c.o), {
    name: 'Error',
    message: `couldn't ask the Marketplace whether ${ID} 1.0.0 is listed: getaddrinfo ENOTFOUND `
      + 'marketplace.visualstudio.com; run make release-publish again in a few minutes',
  });
  assert.deepStrictEqual([c.ran(), c.slept], [[VIEW], [30000, 30000]], 'no npx call');
  // a request that failed before the last one, which was answered: the stop is that it isn't listed yet
  const answered = opts(r, { run: runner(NOT_FOUND), market: marketplace(Infinity, { 1: 'throw' }), waitMs: 60000 });
  await assert.rejects(publish(answered.o), { name: 'Error', message: NOT_LISTED_YET });
});

test('the publish fails: nothing tagged, nothing to origin', async () => {
  const r = await built();
  const failed = { code: 1, out: '', err: '' };
  const c = opts(r, { run: runner({ ...NOT_FOUND, [PUBLISH(r, '--azure-credential')]: failed }) });
  await assert.rejects(publish(c.o),
    { name: 'Error', message: 'the publish of Agentic Works Audio 1.0.0 failed; nothing was tagged' });
  assert.deepStrictEqual(c.ran(), [VIEW, PUBLISH(r, '--azure-credential')], 'no gh api call');
  assert.strictEqual(r.tagged(), null);
});

test('published, but the tag could not be made: the stop says so, why, and how to go on', async () => {
  const lock = `fatal: cannot lock ref 'refs/tags/${TAG}': File exists.`;
  // what git said; when it said nothing, how it exited
  for (const [err, why] of [[`${lock}\n`, lock], ['', 'git exited 128']]) {
    const r = await built();
    const head = r.head();
    const c = opts(r, { run: runner({ ...NOT_FOUND, [`git tag ${TAG} ${head}`]: { code: 128, out: '', err } }) });
    await assert.rejects(publish(c.o), {
      name: 'Error',
      message: `Agentic Works Audio 1.0.0 is published but couldn't be tagged: ${why}; tag ${head} as ${TAG}, `
        + 'then run make release-publish again',
    });
    assert.deepStrictEqual(c.ran(), [VIEW, PUBLISH(r, '--azure-credential')]);
  }
});

test('dist/ without Agentic Works Audio built from HEAD: publish stops before publishing', async () => {
  const later = await built();
  later.commit('README.md', '# Agentic Works, later\n');   // its .commit holds another commit than HEAD now
  const noVsix = await built();
  fs.rmSync(noVsix.vsix);
  const noCommit = await built();
  fs.rmSync(noCommit.commitFile);
  for (const r of [later, noVsix, noCommit, repo()]) {
    const c = opts(r, { run: runner(NOT_FOUND) });
    await assert.rejects(publish(c.o), { name: 'Error', message: NOT_BUILT });
    assert.deepStrictEqual(c.ran(), [VIEW], 'no npx publish');
    assert.strictEqual(r.tagged(), null);
  }
});

test('the wait runs out, then a run again later on a newer HEAD: no second publish; the tag goes where it was made',
  async () => {
    const r = await built();
    const first = r.head();
    const c = opts(r, { run: runner(NOT_FOUND), waitMs: 60000 });
    await assert.rejects(publish(c.o), { name: 'Error', message: NOT_LISTED_YET });
    assert.strictEqual(r.tagged(), first, 'the tag is there');
    assert.deepStrictEqual(c.ran(), [VIEW, PUBLISH(r, '--azure-credential')], 'no POST');
    assert.deepStrictEqual([c.slept, c.market.calls.length], [[30000, 30000], 4]);
    r.commit('README.md', '# Agentic Works, a commit of docs\n');
    assert.notStrictEqual(r.head(), first);
    // a fetch that prunes, as these settings make one, would delete the tag (origin doesn't have it yet)
    gitOk(r.root, 'config', 'fetch.prune', 'true');
    gitOk(r.root, 'config', 'fetch.pruneTags', 'true');
    const again = opts(r, { run: runner(NOT_FOUND), market: marketplace(1) });
    await publish(again.o);
    assert.deepStrictEqual(again.ran(), [VIEW, REF, POST(first)], "no npx publish; the tag's commit, not HEAD");
    assert.strictEqual(r.tagged(), first, 'the tag stays where it was made');
    assert.deepStrictEqual(again.slept, []);
    assert.deepStrictEqual(again.said, [RELEASED, `origin has ${TAG} now, at ${first}`]);
  });

test("origin's tag: a stop when it is at another commit, no push when it is at this one, and gh's failures stop it",
  async () => {
    const at = (sha) => ({ code: 0, out: JSON.stringify({ ref: `refs/tags/${TAG}`, object: { sha, type: 'commit' } }),
      err: '' });
    {
      const r = await built();
      const c = opts(r, { run: runner({ ...NOT_FOUND, [REF]: at('f'.repeat(40)) }), market: marketplace(2) });
      await assert.rejects(publish(c.o), { name: 'Error', message: `origin's ${TAG} is at another commit` });
      assert.deepStrictEqual(c.ran().slice(-1), [REF], 'no POST');
    }
    {
      const r = await built();
      const c = opts(r, { run: runner({ ...NOT_FOUND, [REF]: at(r.head()) }), market: marketplace(2) });
      await publish(c.o);
      assert.deepStrictEqual(c.ran().slice(-1), [REF], 'origin has it already: no POST');
    }
    {
      const r = await built();
      const refused = { code: 1, out: '', err: 'gh: Bad credentials (HTTP 401)\n' };
      const c = opts(r, { run: runner({ ...NOT_FOUND, [REF]: refused }), market: marketplace(2) });
      await assert.rejects(publish(c.o),
        { name: 'Error', message: `couldn't tell whether origin has ${TAG}: gh: Bad credentials (HTTP 401)` });
      assert.deepStrictEqual(c.ran().slice(-1), [REF], 'no POST');
    }
    {
      const r = await built();
      const failed = { code: 1, out: '', err: 'gh: Reference already exists (HTTP 422)\n' };
      const c = opts(r, { run: runner({ ...NOT_FOUND, [POST(r.head())]: failed }), market: marketplace(2) });
      await assert.rejects(publish(c.o),
        { name: 'Error', message: `couldn't push ${TAG} to origin: gh: Reference already exists (HTTP 422)` });
    }
    // origin, as git fetches it, has the tag at another commit than here: the fetch fails, git saying which tag
    const r = repo();
    r.tag();
    const mine = r.head();
    r.commit('README.md', '# Agentic Works, later\n');
    gitOk(r.root, 'push', '-q', 'origin', `HEAD:refs/tags/${TAG}`);
    const c = opts(r);
    await assert.rejects(check(c.o), {
      name: 'Error',
      message: /^couldn't fetch origin's tags: [^]*! \[rejected\]\s+(agentic-works-audio-v1\.0\.0)\s+->\s+\1\s+\(would clobber existing tag\)$/,
    });
    assert.strictEqual(r.tagged(), mine, 'the fetch changed nothing here');
    assert.deepStrictEqual([c.ran(), c.market.calls.length], [[], 0]);
  });

test("listed: asks the gallery for the id, and finds the version whatever the id's case", async () => {
  const asked = [];
  const answers = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const { accept, 'content-type': type } = req.headers;
      asked.push({ method: req.method, url: req.url, accept, type, body });
      const [status, answer] = answers.shift() || [500, {}];
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(answer));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const galleryUrl = `http://127.0.0.1:${server.address().port}/_apis/public/gallery/extensionquery`;
  const named = (publisherName, extensionName, version) =>
    ({ results: [{ extensions: [{ publisher: { publisherName }, extensionName, versions: [{ version }] }] }] });
  try {
    answers.push([200, named('AgenticWorks', 'Agentic-Works-Audio', '1.0.0')]);
    assert.strictEqual(await listed(ID, '1.0.0', { galleryUrl }), true, 'the id in another case');
    answers.push([200, named('AgenticWorks', 'Agentic-Works-Audio', '1.0.0')]);
    assert.strictEqual(await listed(ID, '1.0.1', { galleryUrl }), false, 'another version');
    answers.push([200, { results: [{ extensions: [] }] }]);
    assert.strictEqual(await listed(ID, '1.0.0', { galleryUrl }), false, 'no extensions');
    answers.push([200, named('agenticworks', 'agentic-works', '1.0.0')]);
    assert.strictEqual(await listed(ID, '1.0.0', { galleryUrl }), false, "Agentic Works' own listing isn't it");
    answers.push([500, { message: 'down' }]);
    await assert.rejects(listed(ID, '1.0.0', { galleryUrl }), /HTTP 500/);
    assert.strictEqual(asked.length, 5);
    for (const a of asked) {
      assert.deepStrictEqual({ ...a, body: JSON.parse(a.body) }, {
        method: 'POST', url: '/_apis/public/gallery/extensionquery',
        accept: 'application/json;api-version=3.0-preview.1', type: 'application/json',
        body: { filters: [{ criteria: [{ filterType: 7, value: ID }], pageSize: 1 }], flags: 33 },
      });
    }
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test('the CLI: 0 to go on, 1 with the reason on stderr, 2 and its usage for anything else', () => {
  // A copy of the script in a temp repo, so its root is that repo. Its node first loads a stub that makes the global
  // fetch fail, so whatever the script does, nothing reaches the Marketplace.
  const noFetch = path.join(tmp, 'no-fetch.js');
  fs.writeFileSync(noFetch, "'use strict';\nglobalThis.fetch = async () => { throw new Error('no network here'); };\n");
  const cli = (r, ...args) => {
    fs.mkdirSync(path.join(r.root, 'scripts'), { recursive: true });
    fs.copyFileSync(SCRIPT, path.join(r.root, 'scripts', 'audio-release.js'));
    fs.copyFileSync(path.join(__dirname, '..', 'scripts', 'vsix-check.js'), path.join(r.root, 'scripts', 'vsix-check.js'));
    const p = spawnSync(process.execPath, ['--require', noFetch, 'scripts/audio-release.js', ...args],
      { cwd: r.root, env: ENV, encoding: 'utf8' });
    return [p.status, p.stdout, p.stderr];
  };
  const released = repo();
  released.tag();
  assert.deepStrictEqual(cli(released, 'check'), [0, `${RELEASED}\n`, '']);
  const changed = repo();
  changed.tag();
  changed.commit('parts/agents/voice/server.py', '# the engine, changed\n');
  assert.deepStrictEqual(cli(changed, 'check'), [1, '', `${CHANGED}\n  parts/agents/voice/server.py\n`]);
  // with no tag it asks the Marketplace, and gets the stub: the stub is in place
  assert.deepStrictEqual(cli(repo(), 'check'),
    [1, '', `couldn't ask the Marketplace whether ${ID} 1.0.0 is listed: no network here\n`]);
  for (const args of [[], ['ship'], ['constructor'], ['check', 'now']]) {
    assert.deepStrictEqual(cli(released, ...args), [2, '', USAGE], args.join(' ') || 'none');
  }
});

test('the Makefile runs it: check before make release builds, build after, publish before the GitHub release', () => {
  const make = fs.readFileSync(path.join(__dirname, '..', 'Makefile'), 'utf8');
  const lines = make.split('\n');
  /** A target's recipe: the tab-led lines after its rule, without the tab. */
  const recipe = (target) => {
    const at = lines.findIndex((l) => l.startsWith(`${target}:`));
    assert.ok(at >= 0, `${target} is a target`);
    const out = [];
    for (let i = at + 1; i < lines.length && lines[i].startsWith('\t'); i++) out.push(lines[i].slice(1));
    return out;
  };
  /** The indexes of the lines that `match`. */
  const where = (list, match) => list.reduce((found, l, i) => (match(l) ? [...found, i] : found), []);
  assert.match(make, /^release: audio-release-check package$/m);
  assert.match(make, /^\.PHONY:.* audio-release-check /m);
  assert.deepStrictEqual(recipe('audio-release-check'), ['node scripts/audio-release.js check']);
  const release = recipe('release');
  const [installer] = where(release, (l) => l.includes('build-release.sh'));
  assert.ok(installer >= 0 && release.indexOf('node scripts/audio-release.js build') > installer, release.join('\n'));
  const pub = recipe('release-publish');
  const stale = where(pub, (l) => l.includes('dist/ is stale'));
  const step = pub.indexOf('node scripts/audio-release.js publish');
  const [create] = where(pub, (l) => l.startsWith('gh release create'));
  assert.ok(stale.length > 0 && step > Math.max(...stale) && create > step, pub.join('\n'));
});

(async () => {
  let failed = 0;
  for (const { name, fn } of tests) {
    try {
      await fn();
    } catch (e) {
      failed++;
      console.log(`not ok - ${name}\n${e.stack}`);
    }
  }
  if (failed) {
    console.log(`${failed} of ${tests.length} failed`);
    process.exitCode = 1;
  } else console.log('AUDIO RELEASE OK');
})();
