'use strict';
// audit.js over scratch repos with real git, and a fake npm first on PATH: it notes how it was called and what the
// folder held, then prints the saved audit output (audits/*.json) named by the lockfile's "name", as real npm would
// print it, exiting 1. A lockfile that isn't JSON gets no-lockfile.json, as from real npm.
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { makeRepo } = require('../../security-review/test/gitRepo');
const { runAudit } = require('../audit');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dependency-audit-test-'));
process.once('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const bin = path.join(tmp, 'bin');
fs.mkdirSync(bin);
fs.writeFileSync(path.join(bin, 'npm'), `#!/usr/bin/env node
'use strict';
const fs = require('fs');
let name;
try { name = JSON.parse(fs.readFileSync('package-lock.json', 'utf8')).name; } catch { name = 'no-lockfile'; }
const call = { args: process.argv.slice(2), cwd: process.cwd(), files: fs.readdirSync('.').sort(), name };
fs.appendFileSync(process.env.FAKE_NPM_CALLS, JSON.stringify(call) + '\\n');
process.stdout.write(fs.readFileSync(${JSON.stringify(path.join(__dirname, 'audits'))} + '/' + name + '.json'));
process.exitCode = 1;
`, { mode: 0o755 });
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const lock = (name, more = {}) => `${JSON.stringify({ name, lockfileVersion: 3, ...more })}\n`;
/** main with the root's lockfile (base.json's) and parts/a's (clean.json's), each with a package.json beside it. */
const repoOnMain = () => makeRepo({ 'package.json': '{}\n', 'package-lock.json': lock('base'),
  'parts/a/package.json': '{}\n', 'parts/a/package-lock.json': lock('clean'),
  'parts/a/.npmrc': 'registry=http://127.0.0.1:9/\n' });
/** The PR: a branch from main changed by `change`, merged into main the way GitHub makes a PR's merge commit. */
function pr(change) {
  const repo = repoOnMain();
  repo.branch('pr');
  change(repo);
  repo.commit('The PR');
  repo.switch('main');
  repo.merge('pr');
  return repo;
}

/** runAudit in `repo` (or `cwd`): its exit code, the lines it logged, its summary, and npm's calls. */
function run(repo, env = {}, cwd = repo.dir) {
  const calls = path.join(tmp, `calls-${Math.random().toString(36).slice(2)}`);
  const summary = path.join(tmp, `summary-${Math.random().toString(36).slice(2)}`);
  process.env.FAKE_NPM_CALLS = calls;
  const lines = [];
  const { exitCode } = runAudit({ GITHUB_STEP_SUMMARY: summary, ...env }, { cwd, log: (l) => lines.push(l) });
  const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
  return { exitCode, lines, summary: read(summary),
    calls: read(calls).split('\n').filter(Boolean).map((l) => JSON.parse(l)) };
}

test('a PR that adds a high or critical advisory fails the check; a lockfile it leaves alone is audited once', () => {
  const repo = pr((r) => r.write('package-lock.json', lock('head')));
  const { exitCode, lines, summary, calls } = run(repo);
  assert.strictEqual(exitCode, 1);
  assert.deepStrictEqual(calls.map((c) => c.name), ['head', 'base', 'clean']);
  for (const call of calls) {
    assert.deepStrictEqual(call.files, ['package-lock.json', 'package.json'], 'the lockfile and package.json alone');
    assert.deepStrictEqual(call.args, ['audit', '--package-lock-only', '--json',
      '--registry=https://registry.npmjs.org/', `--prefix=${call.cwd}`, '--include=dev', '--include=optional',
      '--include=peer']);
    assert.ok(!call.cwd.startsWith(repo.dir), 'a folder outside the repo');
    assert.ok(!fs.existsSync(call.cwd), 'removed after');
  }
  assert.deepStrictEqual(lines, [
    `Dependency audit of 2 package-lock.json files, the head ${repo.sha().slice(0, 7)} against its base `
      + `${repo.sha('HEAD^1').slice(0, 7)}.`,
    'Audited package-lock.json: 7 at the head, 3 at the base.',
    'Audited parts/a/package-lock.json: 0 at the head, 0 at the base.',
    'Fails: the PR adds 2 high or critical advisories:',
    '  critical form-data in package-lock.json: GHSA-fjxv-7rqg-78g4 form-data uses unsafe random function in form-data '
      + 'for choosing boundary',
    '  high form-data in package-lock.json: GHSA-hmw2-7cc7-3qxx form-data: CRLF injection in form-data via unescaped '
      + 'multipart field names and filenames',
    "Not failing: 2 added below high, 3 already in the base. The job's summary lists them.",
  ]);
  assert.match(summary, /^### Fails: the PR adds 2 high or critical advisories$/m);
  assert.match(summary, /^### Added below high: 2, not failing the check$/m);
  assert.match(summary, /^<details><summary>Already in the base: 3, not failing the check<\/summary>$/m);
});

test('an advisory the base already has passes, and is listed; run from a folder in the repo', () => {
  const repo = pr((r) => r.write('package-lock.json', lock('base', { changed: true })));
  const { exitCode, summary, calls } = run(repo, {}, path.join(repo.dir, 'parts'));
  assert.strictEqual(exitCode, 0);
  assert.deepStrictEqual(calls.map((c) => c.name), ['base', 'base', 'clean'], 'the changed lockfile audited twice');
  assert.match(summary, /^### Passes: the PR adds no high or critical advisory$/m);
  assert.match(summary, /^<details><summary>Already in the base: 3, not failing the check<\/summary>$/m);
});

test('a PR that adds only a moderate advisory passes, and lists it', () => {
  const { exitCode, summary } = run(pr((r) => r.write('package-lock.json', lock('moderate'))));
  assert.strictEqual(exitCode, 0);
  assert.match(summary, /^### Passes: the PR adds no high or critical advisory$/m);
  assert.match(summary, /^### Added below high: 1, not failing the check$/m);
  assert.match(summary, /^\| moderate \| tough-cookie \| package-lock\.json \| /m);
});

test('a package.json the PR changes beside a lockfile it leaves alone: both audited', () => {
  const { exitCode, calls } = run(pr((r) => r.write('parts/a/package.json', '{ "private": true }\n')));
  assert.strictEqual(exitCode, 0);
  assert.deepStrictEqual(calls.map((c) => c.name), ['base', 'clean', 'clean']);
});

test("a lockfile new at the head: everything in it is added; with no package.json, the lockfile goes alone", () => {
  const { exitCode, lines, calls } = run(pr((r) => r.write('parts/b/package-lock.json', lock('base'))));
  assert.strictEqual(exitCode, 1);
  assert.deepStrictEqual(calls.map((c) => [c.name, c.files.join()]), [['base', 'package-lock.json,package.json'],
    ['clean', 'package-lock.json,package.json'], ['base', 'package-lock.json']]);
  assert.ok(lines.includes('Audited parts/b/package-lock.json: 3 at the head, not at the base.'), lines.join('\n'));
  assert.ok(lines.includes('Fails: the PR adds 3 high or critical advisories:'), lines.join('\n'));
});

test("a lockfile the PR removes isn't audited; with no summary file, none is written", () => {
  const repo = pr((r) => r.remove('parts/a/package-lock.json'));
  process.env.FAKE_NPM_CALLS = path.join(tmp, 'calls-removed');
  const lines = [];
  const { exitCode } = runAudit({}, { cwd: repo.dir, log: (l) => lines.push(l) });
  assert.strictEqual(exitCode, 0);
  assert.strictEqual(fs.readFileSync(process.env.FAKE_NPM_CALLS, 'utf8').trim().split('\n').length, 1);
  assert.match(lines[0], /^Dependency audit of 1 package-lock\.json file,/);
});

test("an audit that can't run fails the check, and says to run the job again", () => {
  const { exitCode, lines, summary } = run(pr((r) => r.write('parts/a/package-lock.json', lock('unreachable'))
    .write('package-lock.json', 'not a lockfile')));
  assert.strictEqual(exitCode, 1);
  assert.deepStrictEqual(lines.filter((l) => l.startsWith("Couldn't")), [
    "Couldn't audit package-lock.json at the head: ENOLOCK: This command requires an existing lockfile. "
      + 'Run the job again.',
    "Couldn't audit parts/a/package-lock.json at the head: request to http://127.0.0.1:9/-/npm/v1/security/advisories"
      + '/bulk failed, reason: connect ECONNREFUSED 127.0.0.1:9. Run the job again.']);
  assert.ok(!lines.some((l) => l.startsWith('Audited ')), 'neither lockfile is compared');
  assert.match(summary, /^### Fails: 2 audits couldn't run; run the job again$/m);
  assert.doesNotMatch(summary, /Passes/);
});

test('AUDIT_BASE: a branch compared with the commit it names; without it, HEAD must be a merge commit', () => {
  const repo = repoOnMain();
  repo.branch('pr').write('package-lock.json', lock('head')).commit('The PR, not merged');
  const named = run(repo, { AUDIT_BASE: 'main' });
  assert.strictEqual(named.exitCode, 1);
  assert.ok(named.lines[0].endsWith(`against its base ${repo.sha('main').slice(0, 7)}.`), named.lines[0]);
  const unnamed = run(repo);
  assert.strictEqual(unnamed.exitCode, 1);
  assert.deepStrictEqual(unnamed.lines, ["Dependency audit can't run: HEAD has 1 parent, where a PR's merge commit "
    + 'has 2. Set AUDIT_BASE to the commit to compare it with.']);
  assert.deepStrictEqual(unnamed.calls, []);
  const wrong = run(repo, { AUDIT_BASE: 'no-such-branch\n::error::x' });
  assert.strictEqual(wrong.exitCode, 1);
  assert.deepStrictEqual(wrong.lines,
    ["Dependency audit can't run: AUDIT_BASE, no-such-branch ::error::x, isn't a commit here."]);
  assert.deepStrictEqual(wrong.calls, []);
});

test("a lockfile's path, which the PR writes, starts no line of the log", () => {
  const evil = '::error::x/::warning::y/package-lock.json';
  const { exitCode, lines } = run(pr((r) => r.write(evil, lock('head'))));
  assert.strictEqual(exitCode, 1);
  assert.ok(lines.some((l) => l.includes(evil)), 'the path is in the log');
  assert.deepStrictEqual(lines.filter((l) => /^\s*::/.test(l)), []);
});

test('run as a script: exit 1 when the check fails, 0 when it passes, the summary written', () => {
  const script = path.join(__dirname, '..', 'audit.js');
  for (const [name, status] of [['head', 1], ['moderate', 0]]) {
    const repo = pr((r) => r.write('package-lock.json', lock(name)));
    const summary = path.join(tmp, `script-summary-${name}`);
    const env = { ...process.env, FAKE_NPM_CALLS: path.join(tmp, `script-calls-${name}`) };
    env.GITHUB_STEP_SUMMARY = summary;
    delete env.AUDIT_BASE;
    const r = spawnSync(process.execPath, [script], { cwd: repo.dir, env, encoding: 'utf8' });
    assert.strictEqual(r.status, status, `${name}: ${r.stdout}${r.stderr}`);
    assert.match(fs.readFileSync(summary, 'utf8'), /^## Dependency audit$/m);
  }
});
