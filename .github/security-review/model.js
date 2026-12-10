'use strict';
// The one call to the Claude API for a part, the check of its answer, and what each failure means. The comment and
// the log are public: an error's message (which may hold API text or PR text) never reaches either, so a
// ReviewError's message is its code only, and errorForLog returns a status and a type.
const { FINDINGS_SCHEMA, KINDS, SOURCES } = require('./prompt');

const MODEL = 'claude-opus-5-5';
const KEYS = ['kind', 'source', 'path', 'line', 'commit', 'note', 'sure'];
const SHORT_TYPE = /^[a-z_]{1,40}$/; // the API's error types, like billing_error: anything else may carry text

/** @typedef {{ kind: string, source: string, path: string|null, line: number|null, commit: string|null,
 *   note: string, sure: boolean }} Finding */

const shortType = (type) => (typeof type === 'string' && SHORT_TYPE.test(type) ? type : null);

/** The first value `pick` finds on the error or down its `cause` chain, looked at as far as isSignInFailure looks. */
function firstIn(err, pick) {
  let e = err;
  for (let depth = 0; depth < 5 && e; depth++, e = e.cause) {
    const found = pick(e);
    if (found !== undefined) return found;
  }
  return null;
}
/** The first integer status. */
const statusIn = (err) => firstIn(err, (e) => [e.status, e.statusCode].find(Number.isInteger));
/** The API's error type: the SDK's `type`, else the response body's `error.type`. */
const typeIn = (err) => firstIn(err, (e) => [e.type, e.error?.error?.type].find((t) => typeof t === 'string'));
/** The API's error code: the SDK's `errorCode`, else the response body's `error.details.error_code`. */
const codeIn = (err) => firstIn(err, (e) => [e.errorCode, e.error?.error?.details?.error_code]
  .find((c) => typeof c === 'string'));

class ReviewError extends Error {
  /**
   * @param {'credit'|'limit'|'rate'|'sign-in'|'api'|'declined'|'shape'|'setup'|'words'|'too-big'|'timeout'} code
   * @param {{ status?: unknown, type?: unknown }} [seen] what the failed call's error showed, each kept only as an
   *   integer status and a short API error type. Never the error itself: util.inspect would print a cause's message.
   */
  constructor(code, { status = null, type = null } = {}) {
    super(code);
    this.name = 'ReviewError';
    this.code = code;
    this.status = Number.isInteger(status) ? status : null;
    this.type = shortType(type);
  }
}

const FAILURE_TEXT = {
  credit: 'out of API credit until next month\'s arrives',
  limit: 'over the workspace\'s monthly spend limit, which resets on the 1st',
  rate: 'over the Claude API\'s rate limit',
  'sign-in': 'the sign-in to the Claude API was refused',
  api: 'the Claude API call failed, after its retries',
  declined: 'the model declined to answer',
  shape: 'the model\'s answer didn\'t fit the expected structure',
  setup: "a setting is missing or wrong; the run's log names which",
  words: 'a line of PRIVATE_WORDS isn\'t a valid pattern',
  'too-big': 'the PR is over the size limit',
  timeout: 'the review ran out of time',
};

const systemBlocks = (system) => [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }];
const isNullOr = (v, type) => v === null || typeof v === type;

function validFinding(f) {
  if (f === null || typeof f !== 'object' || Array.isArray(f)) return false;
  const keys = Object.keys(f);
  if (keys.length !== KEYS.length || !KEYS.every((k) => keys.includes(k))) return false;
  return KINDS.includes(f.kind) && SOURCES.includes(f.source)
    && isNullOr(f.path, 'string') && isNullOr(f.commit, 'string')
    && (f.line === null || Number.isInteger(f.line))
    && typeof f.note === 'string' && typeof f.sure === 'boolean';
}

function parseFindings(message) {
  if (message.stop_reason === 'refusal') throw new ReviewError('declined');
  if (message.stop_reason !== 'end_turn') throw new ReviewError('shape');
  const block = Array.isArray(message.content) ? message.content.find((b) => b && b.type === 'text') : undefined;
  if (!block || typeof block.text !== 'string') throw new ReviewError('shape');
  let data;
  try { data = JSON.parse(block.text); } catch { throw new ReviewError('shape'); }
  if (data === null || typeof data !== 'object' || !Array.isArray(data.findings)) throw new ReviewError('shape');
  if (!data.findings.every(validFinding)) throw new ReviewError('shape');
  return data.findings;
}

/** Asks the model about one part. Adaptive thinking is the default, so no `thinking` field is sent. */
async function reviewPart(client, { system, part }) {
  let message;
  try {
    message = await client.messages.stream({
      model: MODEL,
      max_tokens: 64000,
      system: systemBlocks(system),
      messages: [{ role: 'user', content: part.blocks }],
      output_config: { effort: 'high', format: { type: 'json_schema', schema: FINDINGS_SCHEMA } },
    }).finalMessage();
  } catch (err) {
    throw classify(err);
  }
  return { findings: parseFindings(message), usage: message.usage };
}

async function countTokens(client, { system, part }) {
  const res = await client.messages.countTokens({
    model: MODEL,
    system: systemBlocks(system),
    messages: [{ role: 'user', content: part.blocks }],
  });
  return res.input_tokens;
}

/** A failed token exchange or a missing OIDC token, on the error or down its `cause` chain (the SDK's stream wraps). */
function isSignInFailure(err) {
  let e = err;
  for (let depth = 0; depth < 5 && e; depth++, e = e.cause) {
    if (e.constructor?.name === 'WorkloadIdentityError' || e.name === 'GitHubError') return true;
  }
  return false;
}

/**
 * The ReviewError for a failure, carrying the error's integer status and the API's error type for the log. It goes by
 * the API's error code, type and status, on the error or down its `cause` chain, as the API's docs say to; err.message
 * is read only as a fallback, for two tests, and never copied.
 */
function classify(err) {
  if (err instanceof ReviewError) return err;
  const status = statusIn(err); const type = typeIn(err); const code = codeIn(err);
  const message = typeof err?.message === 'string' ? err.message : '';
  const failure = (name) => new ReviewError(name, { status, type });
  if (isSignInFailure(err)) return failure('sign-in');
  if (code && code.endsWith('_spend_limit_reached')) return failure('limit'); // enforced, contract, linked organization
  if (status === 402 || type === 'billing_error') return failure('credit');
  if (/credit balance/i.test(message)) return failure('credit');
  if (/usage limit|spend limit/i.test(message)) return failure('limit');
  if (status === 429) return failure('rate');
  if (status === 401 || status === 403) return failure('sign-in');
  return failure('api');
}

/** Only what is safe in a public log: an integer status, and the API's error type or a ReviewError's code. */
function errorForLog(err) {
  if (err instanceof ReviewError) return { status: err.status, type: err.type || err.code };
  return { status: statusIn(err), type: shortType(typeIn(err)) };
}

module.exports = { MODEL, countTokens, reviewPart, ReviewError, classify, errorForLog, FAILURE_TEXT };
