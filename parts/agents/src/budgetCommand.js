'use strict';
// A company gateway's budget command (company.json's gateway.budgetCommand): a helper program that prints one JSON
// object, the person's budget, on stdout; progress and errors on stderr; exit 0 with the object, 2 when the person
// didn't finish signing in, anything else a failure. It is run by keyCommand's runner. Its stdout is parsed and dropped:
// never logged, posted to a page or kept. A reason is the helper's last stderr line, masked, or one of the words below.
// (Design: docs/notes/231-profiles.gateway-budget.md, "The company's budget command".)
const { runHelper, maskReason, unprefix } = require('./keyCommand');

const READ_TIMEOUT_MS = 120000;
const SIGN_IN_TIMEOUT_MS = 720000;
const MAX_EXTRAS = 4;
const MAX_NAME = 40;
const MAX_PERIOD = 40;
const MAX_NOTE = 200;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const isDate = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** One extra budget, or null when it breaks a rule. */
function parseExtra(x) {
  if (!isObject(x)) return null;
  if (typeof x.name !== 'string' || !x.name || x.name.length > MAX_NAME) return null;
  if (!has(x, 'left') || !(x.left === null || (isNumber(x.left) && x.left >= 0))) return null;
  const until = x.until === undefined || x.until === null ? null : x.until;
  if (until !== null && !isDate(until)) return null;
  if (x.shared !== undefined && typeof x.shared !== 'boolean') return null;
  return { name: x.name, left: x.left, until, shared: x.shared === true };
}

/** The helper's text as a Reading, or null when it isn't a budget (231's table). Unknown keys are ignored. */
function parseBudget(text) {
  let o;
  try { o = JSON.parse(String(text).trim()); } catch (_) { return null; }
  if (!isObject(o)) return null;
  if (!has(o, 'limit') || !(o.limit === null || (isNumber(o.limit) && o.limit > 0))) return null;
  if (!isNumber(o.used) || o.used < 0) return null;
  const currency = o.currency === undefined ? 'USD' : o.currency;
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) return null;
  const dates = {};
  for (const k of ['resetsAt', 'since']) {
    const v = o[k] === undefined ? null : o[k];
    if (v !== null && !isDate(v)) return null;
    dates[k] = v;
  }
  const period = o.period === undefined ? '' : o.period;
  if (typeof period !== 'string' || period.length > MAX_PERIOD) return null;
  let rawExtras = o.extras === undefined || o.extras === null ? [] : o.extras;
  if (!Array.isArray(rawExtras)) return null;
  const extras = [];
  for (const x of rawExtras.slice(0, MAX_EXTRAS)) {
    const e = parseExtra(x);
    if (!e) return null;
    extras.push(e);
  }
  const pending = o.pending === undefined ? false : o.pending;
  if (typeof pending !== 'boolean') return null;
  const note = o.note === undefined ? '' : o.note;
  if (typeof note !== 'string' || note.length > MAX_NOTE || /[\r\n]/.test(note)) return null;
  return { limit: o.limit, used: o.used, currency, resetsAt: dates.resetsAt, since: dates.since, period, extras, pending, note };
}

const bad = (reason) => ({ ok: false, kind: 'failed', reason });

/**
 * Run the budget command. Resolves `{ ok: true, reading }` or `{ ok: false, kind, reason }`, kind 'signIn', 'timeout',
 * 'cancelled' or 'failed'; never rejects. `reason` is masked, one line, without a trailing period; '' for signIn and
 * cancelled. With `signIn` the helper may open a window: it gets WORKS_SIGN_IN=1 and the longer timeout.
 * @param {string[]} argv the program (absolute) and its arguments
 * @param {{ signIn?: boolean, env?: object, signal?: AbortSignal, onProgress?: (line: string) => void, timeoutMs?: number }} [o]
 */
async function runBudgetCommand(argv, { signIn = false, env, signal, onProgress, timeoutMs } = {}) {
  // only a sign-in the person asked for may open a window: a read never inherits the switch from the window's own environment
  const base = { ...(env || process.env) };
  if (signIn) base.WORKS_SIGN_IN = '1'; else delete base.WORKS_SIGN_IN;
  const r = await runHelper(argv, {
    timeoutMs: timeoutMs || (signIn ? SIGN_IN_TIMEOUT_MS : READ_TIMEOUT_MS),
    env: base,
    signal, onProgress,
  });
  switch (r.end) {
    case 'timeout': return { ok: false, kind: 'timeout', reason: 'the budget helper took too long' };
    case 'cancelled': return { ok: false, kind: 'cancelled', reason: '' };
    case 'missing': return bad("the budget helper isn't installed");
    case 'tooMuch': return bad('the budget helper printed more than a budget');
    case 'unstartable': return bad(r.errCode ? `the budget helper could not be started (${r.errCode})` : 'the budget helper could not be started');
  }
  if (r.code === 0) {
    if (!r.stdout.trim()) return bad('the budget helper printed nothing');
    const reading = parseBudget(r.stdout);
    return reading ? { ok: true, reading } : bad("the budget helper printed something that isn't a budget");
  }
  if (r.code === 2) return { ok: false, kind: 'signIn', reason: '' };
  const said = maskReason(unprefix(r.lastErr)).replace(/\.+$/, '').trim();
  return bad(said || (r.signal ? `the budget helper was stopped (${r.signal})` : `the budget helper exited with code ${r.code}`));
}

module.exports = { runBudgetCommand, parseBudget, READ_TIMEOUT_MS, SIGN_IN_TIMEOUT_MS };
