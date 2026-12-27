'use strict';
// What the wait for a Claude process to end rests on (note 232; claudeAgent.js' `exited`): the Agent SDK's query holds
// its process at `transport.process`, which the SDK documents nowhere. Renamed there, nothing would be waited for, and
// nothing else would say so. Asked of both copies of the SDK: the part's own, which the tests run on, and the root's,
// which ships. The program is a stand-in: no claude, no network, no login.
// a run that stops before it prints 'SDK PROCESS OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const { pathToFileURL } = require('url');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-sdk-'));
process.env.HOME = HOME;
delete process.env.CLAUDE_CONFIG_DIR;

/** Waits until `there()`, thirty seconds at most; the assertion after it says it if it never came. */
const until = async (there) => { for (let i = 0; i < 6000 && !there(); i++) await new Promise((r) => setTimeout(r, 5)); };

// Stands in for claude: it answers the SDK's own requests and leaves once its input closes. It ignores the SDK's signal,
// so that it ends with a number of its own, and says when it is up, as a signal before that would end it
const STAND_IN = `
import fs from 'node:fs';
import readline from 'node:readline';
process.on('SIGTERM', () => {});
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (l) => {
  const m = JSON.parse(l);
  if (m.type === 'control_request') process.stdout.write(JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: {} } }) + '\\n');
});
rl.on('close', () => process.exit(0));
fs.writeFileSync(process.env.UP, '');
`;

(async () => {
  const stand = path.join(HOME, 'claude.mjs');
  fs.writeFileSync(stand, STAND_IN);
  const copies = [path.join(__dirname, '..'), path.join(__dirname, '..', '..', '..')];
  for (const [i, root] of copies.entries()) {
    const sdk = path.join(root, 'node_modules', '@anthropic-ai', 'claude-agent-sdk', 'sdk.mjs');
    const { query } = await import(pathToFileURL(sdk).href);
    const abort = new AbortController(), up = path.join(HOME, `up-${i}`);
    let end; const input = (async function* () { await new Promise((r) => { end = r; }); })();
    const env = { PATH: process.env.PATH, HOME, UP: up };
    const q = query({ prompt: input, options: { pathToClaudeCodeExecutable: stand, executable: process.execPath, env, abortController: abort, settingSources: [] } });
    const over = (async () => { try { for await (const m of q) void m; } catch (_) { /* told to end */ } })();
    await until(() => q.transport && q.transport.process && end && fs.existsSync(up));
    const child = q.transport && q.transport.process;
    assert.ok(child, `${sdk}: no process at query.transport.process`);
    assert.deepStrictEqual([child.exitCode, typeof child.once], [null, 'function'], sdk);
    let left = false; child.once('exit', () => { left = true; });
    end(); abort.abort();
    await until(() => left);
    assert.deepStrictEqual([left, typeof child.exitCode], [true, 'number'], sdk);
    await over;
  }

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('SDK PROCESS OK');
})().catch((e) => { console.error('SDK PROCESS FAILED:', e.stack || e.message); process.exit(1); });
