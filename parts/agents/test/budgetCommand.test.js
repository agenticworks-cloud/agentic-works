'use strict';
// The company's budget command (src/budgetCommand.js), run for real against a fake one (test/fixtures/fakeBudgetCommand.js).
// a run that stops before it prints 'budgetCommand tests passed' fails: on a wait that never ends, with nothing left to
// keep it running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
const assert = require('assert');
const path = require('path');
const { runBudgetCommand, parseBudget, READ_TIMEOUT_MS, SIGN_IN_TIMEOUT_MS } = require('../src/budgetCommand');

const FAKE = path.join(__dirname, 'fixtures', 'fakeBudgetCommand.js');
const fake = (...a) => [process.execPath, FAKE, ...a];

(async () => {
  const R = { limit: 600, used: 83.91, currency: 'USD', resetsAt: '2026-12-27T22:57:12Z', since: '2026-11-27T22:57:12Z', period: '30 days',
    extras: [{ name: 'Temporary budget', left: 42, until: '2026-12-03T17:00:00Z' }, { name: 'Team budget', left: 300, until: '2026-12-31T08:00:00Z', shared: true }],
    pending: false, note: 'Temporary and team budgets are spent before the regular one.' };
  const RN = { ...R, extras: [{ ...R.extras[0], shared: false }, R.extras[1]] };
  assert.deepStrictEqual(parseBudget(JSON.stringify(R) + '\n'), RN, 'the spec\'s object, a trailing newline and all');
  assert.deepStrictEqual(parseBudget('{"limit":null,"used":0,"other":1}'), { limit: null, used: 0, currency: 'USD', resetsAt: null, since: null, period: '', extras: [], pending: false, note: '' });
  assert.strictEqual(parseBudget(JSON.stringify({ limit: 1, used: 0, extras: [1, 2, 3, 4, 5].map((i) => ({ name: 'x' + i, left: i })) })).extras.length, 4);
  for (const bad of ['', 'not json', '[]', '{"used":1}', '{"limit":0,"used":1}', '{"limit":-5,"used":1}', '{"limit":600}', '{"limit":600,"used":-1}',
    '{"limit":600,"used":"1"}', '{"limit":600,"used":1,"currency":"usd"}', '{"limit":600,"used":1,"resetsAt":"soon"}',
    JSON.stringify({ limit: 600, used: 1, period: 'x'.repeat(41) }), JSON.stringify({ limit: 600, used: 1, note: 'x'.repeat(201) }),
    JSON.stringify({ limit: 600, used: 1, note: 'two\nlines' }), JSON.stringify({ limit: 600, used: 1, extras: [{ left: 1 }] }),
    JSON.stringify({ limit: 600, used: 1, extras: [{ name: 'n' }] }), JSON.stringify({ limit: 600, used: 1, extras: [{ name: 'n', left: -1 }] }),
    JSON.stringify({ limit: 600, used: 1, pending: 'yes' })])
    assert.strictEqual(parseBudget(bad), null, bad);

  assert.deepStrictEqual([READ_TIMEOUT_MS, SIGN_IN_TIMEOUT_MS], [120000, 720000]);
  assert.deepStrictEqual(await runBudgetCommand(fake('ok', JSON.stringify(R))), { ok: true, reading: RN });
  assert.deepStrictEqual(await runBudgetCommand(fake('signin')), { ok: false, kind: 'signIn', reason: '' });
  assert.deepStrictEqual(await runBudgetCommand(fake('fail')), { ok: false, kind: 'failed', reason: "the gateway can't be reached (on the VPN?)" });
  assert.deepStrictEqual(await runBudgetCommand(fake('fail', 'refused sk-example-0123456789abcdef')), { ok: false, kind: 'failed', reason: 'refused …' });
  assert.deepStrictEqual(await runBudgetCommand(['/nonexistent/agentic-works-test/get-budget']), { ok: false, kind: 'failed', reason: "the budget helper isn't installed" });
  assert.deepStrictEqual(await runBudgetCommand(fake('sleep'), { timeoutMs: 200 }), { ok: false, kind: 'timeout', reason: 'the budget helper took too long' });
  assert.deepStrictEqual(await runBudgetCommand(fake('empty')), { ok: false, kind: 'failed', reason: 'the budget helper printed nothing' });
  assert.deepStrictEqual(await runBudgetCommand(fake('ok', '{"limit":600}')), { ok: false, kind: 'failed', reason: "the budget helper printed something that isn't a budget" });
  assert.deepStrictEqual(await runBudgetCommand(fake('big')), { ok: false, kind: 'failed', reason: 'the budget helper printed more than a budget' });
  assert.deepStrictEqual(await runBudgetCommand(fake('quiet')), { ok: false, kind: 'failed', reason: 'the budget helper exited with code 3' });
  assert.deepStrictEqual(await runBudgetCommand(fake('fail', 'example-gateway-budget: the gateway sign-in is in use')), { ok: false, kind: 'failed', reason: 'the gateway sign-in is in use' });
  assert.strictEqual((await runBudgetCommand(fake('env', 'WORKS_SIGN_IN'))).reading.note, 'unset');
  assert.strictEqual((await runBudgetCommand(fake('env', 'WORKS_SIGN_IN'), { env: { ...process.env, WORKS_SIGN_IN: '1' } })).reading.note, 'unset', 'a read never inherits the sign-in switch');
  assert.strictEqual((await runBudgetCommand(fake('env', 'WORKS_SIGN_IN'), { signIn: true })).reading.note, '1');
  { const ac = new AbortController(); const p = runBudgetCommand(fake('sleep'), { signal: ac.signal }); ac.abort();
    assert.deepStrictEqual(await p, { ok: false, kind: 'cancelled', reason: '' }); }
  { const lines = []; await runBudgetCommand(fake('ok', JSON.stringify(R)), { onProgress: (l) => lines.push(l) }); assert.deepStrictEqual(lines, ['reading the budget']); }
  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('budgetCommand tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
