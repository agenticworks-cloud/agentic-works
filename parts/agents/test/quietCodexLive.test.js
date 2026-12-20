'use strict';
// The proof that a quiet Codex run has no tool and talks to nothing but its provider (note 135): the bundled `codex`
// program, run with quietCodexArgs against a stand-in for the Responses API, with a fake key and a temp home, in a
// network namespace of its own with only loopback (quietCodexNet.js), so nothing can leave the machine and whatever it
// tries to reach is seen. No request may carry a tool, the prompt comes on stdin, and nothing else is reached.
const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { sdkCodex } = require('../src/binaries');
const { quietCodexArgs, codexDiagnostics } = require('../src/quietCodex');

const PROMPT = 'say ok';
const RUN_MS = 60000;

function why() {
  if (!sdkCodex()) return 'the bundled codex program is not installed (node_modules/@openai/codex-<platform>)';
  const ns = spawnSync('unshare', ['-rn', 'true'], { stdio: 'ignore' });
  if (ns.status !== 0) return 'no network namespace of its own can be made here (`unshare -rn`)';
  if (!['/usr/sbin/ip', '/sbin/ip', '/usr/bin/ip', '/bin/ip'].some((p) => fs.existsSync(p))) return 'no `ip` program to bring up loopback in it';
  return false;
}
const skip = why();

let run = null, home = '';

test.before(() => {
  if (skip) return;
  const cache = path.join(os.homedir(), '.cache');
  fs.mkdirSync(cache, { recursive: true });
  home = fs.mkdtempSync(path.join(cache, 'quiet-codex-test-'));   // Codex refuses a home under /tmp
  const input = JSON.stringify({ exe: sdkCodex(), args: quietCodexArgs({ model: 'stub-model' }).slice(0, -1), prompt: PROMPT, home, runMs: RUN_MS });
  const r = spawnSync('unshare', ['-rn', process.execPath, path.join(__dirname, 'quietCodexNet.js')], { input, encoding: 'utf8', timeout: RUN_MS + 15000 });
  if (r.status !== 0) throw new Error(`the namespace run failed (${r.status}${r.signal ? ` ${r.signal}` : ''}): ${r.stderr}`);
  run = JSON.parse(r.stdout);
});

test.after(() => {
  if (home) fs.rmSync(home, { recursive: true, force: true });
});

const ran = () => `exit ${run.code}${run.signal ? ` (${run.signal})` : ''}; stderr:\n${run.err.slice(-2000)}`;

test('the run finishes with the stand-in\'s answer', { skip }, () => {
  assert.strictEqual(run.code, 0, ran());
  assert.strictEqual(run.out.trim(), 'ok', ran());
});

test('the request carries no tools', { skip }, () => {
  assert.ok(run.bodies.length > 0, `no request reached the stand-in; ${ran()}`);
  for (const b of run.bodies) {
    const names = (b.tools || []).map((t) => t.name || t.type);
    assert.deepStrictEqual(names, [], `tools sent: ${names.join(', ')}`);
  }
});

test('the prompt came on stdin, not in the arguments', { skip }, () => {
  assert.ok(run.bodies.length > 0, `no request reached the stand-in; ${ran()}`);
  assert.ok(run.bodies.some((b) => JSON.stringify(b.input).includes(PROMPT)), 'the prompt is in the request');
  assert.ok(!run.args.some((a) => a.includes(PROMPT)), 'the prompt is not in the arguments');
});

// the shape the host test's stand-in copies: the prompt echoed on stderr after `user`, the answer after `codex`; and
// codexDiagnostics keeps neither
test('codex echoes its prompt and answer on stderr, and codexDiagnostics keeps neither', { skip }, () => {
  assert.ok(run.err.includes('\nuser\n' + PROMPT + '\n'), ran());
  assert.ok(/\ncodex\nok\ntokens used\n/.test(run.err), ran());
  const own = codexDiagnostics(run.err, { prompt: PROMPT, answer: run.out });
  assert.ok(own.every((l) => /^(ERROR|error|warning):/.test(l) && !l.includes(PROMPT)), own.join('\n'));
});

test('the run reaches nothing but the stand-in', { skip }, () => {
  assert.deepStrictEqual([...new Set(run.outside)], [], `the run tried to reach: ${[...new Set(run.outside)].join(', ')}`);
});
