'use strict';
// Each part whose tests run under `node --test` keeps every test's report, even when the runner reads its files'
// output slowly (note 101, "Tests and packaging"). Under --test-force-exit a file's process ends with process.exit()
// once its last report is handed to stdout, and what the pipe to the runner hasn't taken yet goes with it: the file
// still passes, and the count comes out short. For each such part, the options of its test script run a fixture that
// stops the runner, fills the pipe and has 12 tests reported; the runner is let go once the fixture's process is in
// process.exit(), or after two seconds, and must have heard of all 12.
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..');
const fixture = path.join(__dirname, 'fixtures', 'stopsTheRunner.js');
const COUNT = 12;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The parts whose test script is `node --test ...`, with the options it gives (its test files left out).
function nodeTestParts() {
  const parts = [];
  for (const name of fs.readdirSync(path.join(root, 'parts')).sort()) {
    const file = path.join(root, 'parts', name, 'package.json');
    if (!fs.existsSync(file)) continue;
    const script = (JSON.parse(fs.readFileSync(file, 'utf8')).scripts || {}).test || '';
    const words = script.trim().split(/\s+/);
    if (words[0] !== 'node' || !words.includes('--test')) continue;
    assert.doesNotMatch(script, /[&|;<>'"`$\\]/, `${name}'s test script is more than one node command: ${script}`);
    parts.push({ name, options: words.slice(1).filter((w) => !w.includes('*') && !w.endsWith('.test.js')) });
  }
  return parts;
}

// Runs the fixture with a part's options, as its `npm test` would run a test file; returns what the runner reported.
async function runFixture(part) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-reports-'));
  const has = (name) => fs.existsSync(path.join(dir, name));
  const env = { ...process.env, AW_REPORTS_DIR: dir, AW_REPORTS_COUNT: String(COUNT) };
  delete env.NODE_TEST_CONTEXT;   // else the runner takes itself for a test file calling run(), and runs nothing
  const runner = spawn(process.execPath, [...part.options, '--test-reporter=tap', fixture],
    { cwd: path.join(root, 'parts', part.name), env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  runner.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
  runner.stderr.setEncoding('utf8').on('data', (d) => { out += d; });
  let ended = false;
  const closed = new Promise((resolve) => runner.on('close', (code, signal) => {
    ended = true;
    resolve({ code, signal });
  }));
  const letGo = () => { if (!ended) { try { process.kill(runner.pid, 'SIGCONT'); } catch {} } };
  const kill = () => { letGo(); if (!ended) runner.kill('SIGKILL'); };
  process.on('exit', kill);
  let stopped = false;
  try {
    for (const t0 = Date.now(); !has('stopped') && !ended && Date.now() - t0 < 30000;) await sleep(10);
    stopped = has('stopped');
    if (stopped) for (const t0 = Date.now(); !has('exited') && Date.now() - t0 < 2000;) await sleep(10);
  } finally {
    letGo();
  }
  let timer;
  const result = await Promise.race([closed, new Promise((resolve) => { timer = setTimeout(resolve, 60000, null); })]);
  clearTimeout(timer);
  process.off('exit', kill);
  if (!result) kill();
  fs.rmSync(dir, { recursive: true, force: true });
  const heard = [...out.matchAll(/^\s*ok \d+ - report (\d+)\s*$/gm)].map((m) => Number(m[1]));
  return { stopped, result, heard, out };
}

test('the parts under node --test keep every report while the runner reads slowly',
  { skip: process.platform === 'win32' && 'SIGSTOP is POSIX', concurrency: true }, async (t) => {
    const parts = nodeTestParts();
    for (const name of ['email', 'jira', 'pull-requests', 'teams']) {
      assert.ok(parts.some((p) => p.name === name), `${name}'s test script runs node --test`);
    }
    await Promise.all(parts.map((part) => t.test(part.name, async () => {
      const { stopped, result, heard, out } = await runFixture(part);
      const tail = out.replace(/ {80,}/g, ' ').slice(-2000);
      assert.ok(stopped, `${part.name}: the fixture never stopped the runner:\n${tail}`);
      assert.ok(result, `${part.name}: the runner never ended:\n${tail}`);
      const missing = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((n) => !heard.includes(n));
      assert.deepStrictEqual(missing, [],
        `${part.name}: the runner never heard of report(s) ${missing.join(', ')}:\n${tail}`);
      assert.deepStrictEqual(result, { code: 0, signal: null }, `${part.name}: the runner's end:\n${tail}`);
    })));
  });
