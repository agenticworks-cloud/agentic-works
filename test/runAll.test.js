'use strict';
// runAll.js, which `make test` runs every offline test file through, several at a time (note 101, "Tests and
// packaging"): which files it runs, and that a failing one fails the run, on a made-up checkout.
require('./ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test');
const assert = require('node:assert');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { tasksOf, jobsOf } = require('./runAll');

const RUN = path.join(__dirname, 'runAll.js');
const ROOT = path.join(__dirname, '..');

/** A made-up checkout holding `files` ({ path: text }). */
function checkout(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'all-'));
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), text);
  }
  return root;
}
const scripts = (s) => JSON.stringify({ scripts: s });
const envWith = (o) => { const env = { ...process.env, ...o }; delete env.NODE_TEST_CONTEXT; if (!o.JOBS) delete env.JOBS; return env; };
/** The runner on `root`: its exit code, and what it said. */
function run(root, env = {}) {
  const r = spawnSync(process.execPath, [RUN, root], { env: envWith(env), encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const said = (tasks) => tasks.map((t) => [t.name, t.cwd, t.cmd, ...t.args]);

test("which files it runs: the root's but package.test.js, .github's, and each part's by its own script, from the part's folder", () => {
  const root = checkout({
    'test/a.test.js': '', 'test/package.test.js': '', 'test/helper.js': '',
    '.github/audit/test/b.test.js': '', '.github/other/test/c.test.js': '', '.github/workflows/x.yml': '',
    // test:offline, where there is one: `test` runs real sign-ins there
    'parts/one/package.json': scripts({ test: 'npm run -s test:offline && node test/live.mjs', 'test:offline': 'node test/x.test.js && python3 test/y_test.py' }),
    'parts/one/test/x.test.js': '', 'parts/one/test/y_test.py': '',
    // `node --test` with a pattern: each file by itself, with the same options
    'parts/two/package.json': scripts({ test: 'node --test --require ./test/block.js --test-timeout=9 test/*.test.js' }),
    'parts/two/test/p.test.js': '', 'parts/two/test/q.test.js': '', 'parts/two/test/block.js': '',
    'parts/none/part.json': '{}', 'parts/quiet/package.json': scripts({ check: 'true' }), 'parts/bare/package.json': '{}',
  });
  const at = (p) => path.join(root, p), node = process.execPath, two = ['--test', '--require', './test/block.js', '--test-timeout=9'];
  assert.deepStrictEqual(said(tasksOf(root)).sort((a, b) => (a[0] < b[0] ? -1 : 1)), [
    ['.github/audit/test/b.test.js', root, node, '.github/audit/test/b.test.js'],
    ['.github/other/test/c.test.js', root, node, '.github/other/test/c.test.js'],
    ['parts/one/test/x.test.js', at('parts/one'), node, 'test/x.test.js'],
    ['parts/one/test/y_test.py', at('parts/one'), 'python3', 'test/y_test.py'],
    ['parts/two/test/p.test.js', at('parts/two'), node, ...two, 'test/p.test.js'],
    ['parts/two/test/q.test.js', at('parts/two'), node, ...two, 'test/q.test.js'],
    ['test/a.test.js', root, node, 'test/a.test.js'],
  ]);
});

test('the biggest file goes first, wherever it is', () => {
  const root = checkout({ 'test/a.test.js': '//', 'test/z.test.js': '//' + 'z'.repeat(50),
    'parts/one/package.json': scripts({ test: 'node test/m.test.js' }), 'parts/one/test/m.test.js': '//' + 'm'.repeat(90) });
  assert.deepStrictEqual(tasksOf(root).map((t) => t.name), ['parts/one/test/m.test.js', 'test/z.test.js', 'test/a.test.js']);
});

test("a part's script it can't take apart, a file that isn't there and a pattern with no file stop it, saying which", () => {
  const with1 = (script, files = {}) => checkout({ 'test/a.test.js': '', 'parts/one/package.json': scripts({ test: script }), 'parts/one/test/x.test.js': '', ...files });
  for (const script of ['node test/x.test.js; node test/x.test.js', 'node test/x.test.js || true', 'FOO=1 node test/x.test.js', 'npm run other',
    'node test/x.test.js &&', 'node test/x.test.js > log', 'node "test/x.test.js"', 'node test/gone.test.js', 'node --test test/*.spec.js', 'node test/x.test.js && node'])
    assert.throws(() => tasksOf(with1(script)), /parts\/one/, script);
  assert.throws(() => tasksOf(with1('node test/gone.test.js')), /there is no test\/gone\.test\.js/);
  assert.strictEqual(tasksOf(with1('node test/x.test.js')).length, 2);
  const r = run(with1('npm run other'));
  assert.strictEqual(r.code, 1);
  assert.match(r.err, /parts\/one/);
});

test('how many at a time: half the cores, one at least and eight at most, or as JOBS says', () => {
  assert.deepStrictEqual([1, 2, 3, 8, 16, 20, 64].map((n) => jobsOf(undefined, n)), [1, 1, 1, 4, 8, 8, 8]);
  assert.deepStrictEqual([jobsOf('', 20), jobsOf('1', 20), jobsOf('14', 4)], [8, 1, 14]);
  for (const bad of ['0', '-1', 'x', '2.5', '3x']) assert.throws(() => jobsOf(bad, 20), /JOBS/, bad);
});

test("all pass: each file's output whole, none within another's, then how many ran; nothing left in the temp folder", () => {
  // each says two lines, with the others running in between
  const two = (n) => `console.log('${n} one'); setTimeout(() => { console.error('${n} two'); }, 150);`;
  const root = checkout(Object.fromEntries(['a', 'b', 'c'].map((n) => [`test/${n}.test.js`, two(n)])));
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 't-'));
  const { code, out } = run(root, { JOBS: '3', TMPDIR: temp });
  assert.strictEqual(code, 0, out);
  for (const n of ['a', 'b', 'c']) assert.match(out, new RegExp(`test/${n}\\.test\\.js \\(\\d\\d?\\.\\d s\\)\\n${n} one\\n${n} two\\n`));
  assert.match(out, /\n3 test files, 3 at a time, \d\d? s: all passed\n$/);
  assert.deepStrictEqual(fs.readdirSync(temp), []);
});

test('one that fails, is killed or cannot start fails the run; the rest still run, and the failed ones come last, with what they said', () => {
  const root = checkout({
    'test/a.test.js': "console.log('a said this'); process.exitCode = 3;",
    'test/b.test.js': "console.log('b said this'); process.kill(process.pid, 'SIGKILL');",
    'test/c.test.js': "setTimeout(() => console.log('c said this'), 300);",
    'parts/one/package.json': scripts({ test: 'no-such-program test/x.test.js' }), 'parts/one/test/x.test.js': '',
  });
  const { code, out } = run(root, { JOBS: '2' });
  assert.strictEqual(code, 1);
  assert.ok(out.indexOf('c said this') > -1 && out.indexOf('c said this') < out.indexOf('a said this'), out);
  assert.match(out, /a said this/); assert.match(out, /b said this/);
  const running = out.slice(0, out.indexOf('4 test files')), last = out.slice(out.indexOf('4 test files'));
  for (const [name, why] of [['a', 'exit 3'], ['b', 'SIGKILL']]) assert.ok(running.includes(`\n✖ test/${name}.test.js failed (${why}); `), `${name} is named as it fails`);
  assert.match(last, /^4 test files, 2 at a time, \d+ s: 3 failed\n/);
  assert.match(last, /test\/a\.test\.js \(exit 3\)/); assert.match(last, /test\/b\.test\.js \(SIGKILL\)/); assert.match(last, /parts\/one\/test\/x\.test\.js \(.*ENOENT.*\)/);
  assert.ok(!last.includes('test/c.test.js'));
});

test('no more than JOBS at a time, and that many', () => {
  // each file writes when it starts and ends
  const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'log-')), 'log');
  const body = `const fs = require('fs'); fs.appendFileSync(${JSON.stringify(log)}, '+'); setTimeout(() => fs.appendFileSync(${JSON.stringify(log)}, '-'), 200);`;
  const root = checkout(Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`test/${n}.test.js`, body])));
  for (const jobs of [1, 2]) {
    fs.writeFileSync(log, '');
    assert.strictEqual(run(root, { JOBS: String(jobs) }).code, 0);
    let live = 0, most = 0;
    for (const c of fs.readFileSync(log, 'utf8')) { live += c === '+' ? 1 : -1; most = Math.max(most, live); }
    assert.deepStrictEqual([most, fs.readFileSync(log, 'utf8').length], [jobs, 10]);
  }
  assert.match(run(root).out, new RegExp(`, ${jobsOf('', os.availableParallelism())} at a time, `), "without JOBS, by this machine's cores");
});

test('no test file at all is a failure, not a pass', () => {
  const r = run(checkout({ 'README.md': '' }));
  assert.strictEqual(r.code, 1);
  assert.match(r.err, /no test files/);
});

test('Ctrl-C starts no more, waits for those running, says how many it left, and fails the run even when those passed', { skip: process.platform === 'win32' && 'signals are POSIX' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'int-')), at = (n) => JSON.stringify(path.join(dir, n));
  const root = checkout({
    'test/a.test.js': `// the biggest, so it is first ${'.'.repeat(300)}
      process.on('SIGINT', () => setTimeout(() => { require('fs').writeFileSync(${at('ended')}, ''); process.exit(0); }, 300)); require('fs').writeFileSync(${at('up')}, ''); setTimeout(() => {}, 60000);`,
    'test/b.test.js': `require('fs').writeFileSync(${at('second')}, '');`,
  });
  const p = spawn(process.execPath, [RUN, root], { env: envWith({ JOBS: '1' }), stdio: ['ignore', 'pipe', 'ignore'], detached: true });   // a group of its own, as a terminal's
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  const ended = new Promise((resolve) => p.on('close', (code, signal) => resolve(code === null ? signal : code)));
  while (!fs.existsSync(path.join(dir, 'up'))) await new Promise((r) => setTimeout(r, 20));
  process.kill(-p.pid, 'SIGINT');
  assert.strictEqual(await ended, 1);
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['ended', 'up']);
  assert.match(out, /\n1 test files, 1 at a time, \d\d? s: all passed\nstopped, with 1 not run\n$/);
});

test("this checkout: every part's test files are among those run, but for the ones that need a sign-in or a build", () => {
  const names = tasksOf(ROOT).map((t) => t.name), ran = new Set(names);
  assert.strictEqual(ran.size, names.length, 'none twice');
  const left = [];
  for (const dir of ['test', ...fs.readdirSync(path.join(ROOT, 'parts')).map((p) => `parts/${p}/test`), 'parts/agents/audio/test']) {
    if (!fs.existsSync(path.join(ROOT, dir))) continue;
    for (const f of fs.readdirSync(path.join(ROOT, dir))) if (/(\.test\.js|_test\.py)$/.test(f) && !ran.has(`${dir}/${f}`)) left.push(`${dir}/${f}`);
  }
  assert.deepStrictEqual(left.sort(), ['parts/repos/test/live.test.js', 'test/package.test.js']);
});
