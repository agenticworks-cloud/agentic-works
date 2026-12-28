'use strict';
// The company's command that renews a kept sign-in (company.json's connect.keep.renew; note 140, "Renewing it"). It
// gets the whole sign-in on its stdin and prints the renewed one, whole, on its stdout; nothing secret is in its
// arguments or its environment. Its exit code says how it went: 0 done, 2 refused, 3 the service can't be reached,
// anything else that the command doesn't work. Beside 2 and 3, which say that the service gave none, a sign-in that it
// printed doesn't count. However else it ended, a renewed one is never dropped, as the service may take the old
// long-lived token no longer; only an answer of more than 1 MB isn't read. Nothing here logs, and of what the command
// says only its exit code and that sign-in are passed on: the rest may hold a token.
const os = require('node:os');
const { runHelper } = require('../parts/agents/src/keyCommand');
const { endsAt, hasBoth, wholeOf } = require('./keptFile');

const TIMEOUT_MS = 60e3;
const MAX_ANSWER = 1024 * 1024;

const broken = (why) => ({ how: 'broken', why });
const unreachable = (why) => ({ how: 'unreachable', why });
const NOT_WHOLE = "its answer isn't a whole sign-in";
const CANT_START = "it can't be started";

/** The sign-in with both tokens that the command printed, whatever words are beside it; null when there is none. */
function printedIn(text) {
  let data;
  // the parser's error quotes the text
  try { data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch (_) { return null; }
  return hasBoth(data) ? wholeOf(data) : null;
}

/** What came of a run of the command: its outcome as `runHelper` has it. */
function cameOf(r, timeoutMs) {
  switch (r.end) {
    case 'tooMuch': return broken(NOT_WHOLE);
    case 'missing': return broken("it isn't there");
    case 'unstartable': return broken(CANT_START);
  }
  if (r.code === 2) return { how: 'refused' };
  if (r.code === 3) return unreachable("it can't reach the service");
  const stopped = r.end === 'timeout' || Boolean(r.signal);   // it didn't end by itself
  const failed = !stopped && r.code !== 0;
  const signIn = printedIn(r.stdout);
  if (signIn) {
    if (!failed && endsAt(signIn) !== null) return { how: 'renewed', signIn };
    return { ...broken(failed ? `exit code ${r.code}` : NOT_WHOLE), signIn };
  }
  if (r.end === 'timeout') return unreachable(`no answer in ${Math.round(timeoutMs / 1000)} s`);
  if (stopped) return unreachable('it was stopped');
  return broken(failed ? `exit code ${r.code}` : NOT_WHOLE);
}

/**
 * Renew a sign-in by the company's command, run in the user's home folder. Resolves `{ how: 'renewed', signIn }`,
 * `{ how: 'refused' }`, `{ how: 'unreachable', why }` or `{ how: 'broken', why, signIn? }`, `why` for the log and the
 * hover; never rejects. `broken`'s `signIn` is one it printed all the same, with both tokens: it goes back into the
 * file.
 * @param {string[]} argv the program (absolute) and its arguments
 * @param {object} signIn the whole sign-in, as the file had it
 * @param {{ timeoutMs?: number, env?: object }} [o]
 */
async function renewWith(argv, signIn, { timeoutMs = TIMEOUT_MS, env = process.env } = {}) {
  try {
    const r = await runHelper(argv, { timeoutMs, env, cwd: os.homedir(), maxStdout: MAX_ANSWER, input: JSON.stringify(signIn) + '\n' });
    return cameOf(r, timeoutMs);
  } catch (_) {
    return broken(CANT_START);   // such as no home folder to be found
  }
}

module.exports = { renewWith };
