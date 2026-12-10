'use strict';
const test = require('node:test'); const assert = require('node:assert');
const util = require('node:util');
const { MODEL, countTokens, reviewPart, ReviewError, classify, errorForLog, FAILURE_TEXT } = require('../model');
const { FINDINGS_SCHEMA } = require('../prompt');
const { fakeClient } = require('./fakes');

const part = { blocks: [{ type: 'text', text: 'hello' }], chars: 5 };
const system = 'the system prompt';
const finding = { kind: 'credential', source: 'file', path: 'src/a.js', line: 3, commit: null, note: 'a key',
  sure: true };
const usage = { input_tokens: 10, output_tokens: 2 };
const answer = (text, stop_reason = 'end_turn') => ({ stop_reason, usage, content: [{ type: 'text', text }] });
const apiError = (status, type, message = 'zebracorp private words') =>
  Object.assign(new Error(message), { status, error: { type: 'error', error: { type, message } } });
const codeOf = async (reply) => {
  try { await reviewPart(fakeClient({ replies: [reply] }), { system, part }); } catch (e) { return e; }
  assert.fail('should have thrown');
};

test('a part\'s findings come back from the JSON answer', async () => {
  const client = fakeClient({ replies: [{
    stop_reason: 'end_turn', usage,
    content: [{ type: 'thinking', thinking: 'hmm' }, { type: 'text', text: JSON.stringify({ findings: [finding] }) }],
  }] });
  const out = await reviewPart(client, { system, part });
  assert.deepStrictEqual(out.findings, [finding]); assert.deepStrictEqual(out.usage, usage);
});

test('the request asks for opus 5.5 at high effort, with the schema, and caches the system prompt', async () => {
  const client = fakeClient({ replies: [answer('{"findings":[]}')] });
  await reviewPart(client, { system, part });
  assert.deepStrictEqual(client.requests, [{ kind: 'stream', body: {
    model: 'claude-opus-5-5', max_tokens: 64000,
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: part.blocks }],
    output_config: { effort: 'high', format: { type: 'json_schema', schema: FINDINGS_SCHEMA } },
  } }]);
  assert.strictEqual(MODEL, 'claude-opus-5-5');
});

test('a refusal is "declined"', async () => {
  const e = await codeOf(answer('', 'refusal'));
  assert.ok(e instanceof ReviewError); assert.strictEqual(e.code, 'declined');
  assert.strictEqual(e.message, 'declined');
});
test('an answer cut off is "shape"', async () => {
  for (const s of ['max_tokens', 'model_context_window_exceeded', 'something_new']) {
    assert.strictEqual((await codeOf(answer('{"findings":[]}', s))).code, 'shape');
  }
});
test('no text block is "shape"', async () => {
  assert.strictEqual((await codeOf({ stop_reason: 'end_turn', usage, content: [] })).code, 'shape');
});
test('JSON that breaks the schema is "shape"', async () => {
  const bad = [
    'not json', '{}', '{"findings":"x"}', '[]',
    { ...finding, kind: 'bug' }, { ...finding, source: 'email' }, { ...finding, line: 1.5 },
    { ...finding, line: '3' }, { ...finding, path: 4 }, { ...finding, commit: 4 }, { ...finding, note: null },
    { ...finding, sure: 'yes' }, { ...finding, extra: 1 }, { kind: 'credential' },
  ];
  for (const b of bad) {
    const text = typeof b === 'string' ? b : JSON.stringify({ findings: [b] });
    const e = await codeOf(answer(text));
    assert.strictEqual(e.code, 'shape', text); assert.strictEqual(e.message, 'shape');
  }
  const ok = await reviewPart(fakeClient({ replies: [answer(JSON.stringify({ findings: [
    { ...finding, path: null, line: null, commit: 'abc1234' }] }))] }), { system, part });
  assert.strictEqual(ok.findings.length, 1);
});
test('a finding on the PR\'s branch name is accepted', async () => {
  const onBranch = { ...finding, kind: 'private', source: 'pr_branch', path: null, line: null, commit: null };
  const out = await reviewPart(fakeClient({ replies: [answer(JSON.stringify({ findings: [onBranch] }))] }),
    { system, part });
  assert.deepStrictEqual(out.findings, [onBranch]);
});

test('a 402 is "credit"', () => assert.strictEqual(classify(apiError(402, 'billing_error')).code, 'credit'));
test('a credit-balance message is "credit"', () =>
  assert.strictEqual(classify(apiError(400, 'invalid_request_error', 'Your credit balance is too low')).code,
    'credit'));
test('a spend-limit message is "limit"', () => {
  assert.strictEqual(classify(apiError(400, 'invalid_request_error', 'You have hit your spend limit')).code, 'limit');
  assert.strictEqual(classify(apiError(429, 'rate_limit_error', 'workspace usage limit reached')).code, 'limit');
});
test('a 429 is "rate"', () => assert.strictEqual(classify(apiError(429, 'rate_limit_error')).code, 'rate'));

/** An API error as SDK 1.17.0 makes it: the body's error type and code, also on the error as `type` and `errorCode`. */
const coded = (status, code, type = 'rate_limit_error') => Object.assign(new Error('zebracorp private words'),
  { status, type, errorCode: code, error: { type: 'error', error: { type, message: 'zebracorp private words',
    details: { error_code: code } } } });
const wrap = (cause) => Object.assign(new Error('zebracorp wrapper'), { cause });
test('a spend limit is "limit" by its error code, with no telling message, wrapped or not', () => {
  assert.strictEqual(classify(coded(429, 'enforced_spend_limit_reached')).code, 'limit');
  const wrapped = classify(wrap(coded(429, 'enforced_spend_limit_reached')));
  assert.strictEqual(wrapped.code, 'limit');
  assert.deepStrictEqual(errorForLog(wrapped), { status: 429, type: 'rate_limit_error' });
  assert.strictEqual(classify(coded(429, 'contract_spend_limit_reached')).code, 'limit');
  assert.strictEqual(classify(coded(402, 'linked_organization_spend_limit_reached', 'billing_error')).code, 'limit');
});
test("the error code is read from the response's body when the error doesn't carry it", () => {
  const e = apiError(429, 'rate_limit_error');
  e.error.error.details = { error_code: 'enforced_spend_limit_reached' };
  assert.strictEqual(classify(e).code, 'limit');
});
test('the type billing_error is "credit", with no status', () => {
  const body = { type: 'error', error: { type: 'billing_error', message: 'zebracorp' } };
  assert.strictEqual(classify(Object.assign(new Error('zebracorp'), { error: body })).code, 'credit');
  assert.strictEqual(classify(Object.assign(new Error('zebracorp'), { type: 'billing_error' })).code, 'credit');
  assert.strictEqual(classify(wrap(Object.assign(new Error('zebracorp'), { error: body }))).code, 'credit');
});
test("a status down the cause chain counts as the error's own", () => {
  assert.strictEqual(classify(wrap(apiError(429, 'rate_limit_error'))).code, 'rate');
  assert.strictEqual(classify(wrap(apiError(402, 'billing_error'))).code, 'credit');
});
test('a 401 is "sign-in"', () => {
  assert.strictEqual(classify(apiError(401, 'authentication_error')).code, 'sign-in');
  assert.strictEqual(classify(apiError(403, 'permission_error')).code, 'sign-in');
});
test('a 500 is "api"', () => {
  assert.strictEqual(classify(apiError(500, 'api_error')).code, 'api');
  assert.strictEqual(classify(new Error('socket hang up')).code, 'api');
});
test('a refused token exchange is "sign-in"', () => {
  class WorkloadIdentityError extends Error {}
  assert.strictEqual(classify(Object.assign(new WorkloadIdentityError('refused'), { statusCode: 401 })).code,
    'sign-in');
  assert.strictEqual(classify(Object.assign(new Error('no oidc token'), { name: 'GitHubError' })).code, 'sign-in');
});
test('a ReviewError keeps its code, and a failed call comes out classified', async () => {
  const r = new ReviewError('timeout'); assert.strictEqual(classify(r), r);
  const e = await codeOf(apiError(429, 'rate_limit_error'));
  assert.ok(e instanceof ReviewError); assert.strictEqual(e.code, 'rate'); assert.strictEqual(e.message, 'rate');
});

test('errorForLog keeps the status and type, never the message', () => {
  const e = apiError(429, 'rate_limit_error', 'zebracorp private words');
  assert.deepStrictEqual(errorForLog(e), { status: 429, type: 'rate_limit_error' });
  assert.ok(!JSON.stringify(errorForLog(e)).includes('zebracorp'));
  assert.deepStrictEqual(errorForLog(Object.assign(new Error('zebracorp'), { statusCode: 401 })),
    { status: 401, type: null });
  assert.deepStrictEqual(errorForLog(new Error('zebracorp')), { status: null, type: null });
  assert.deepStrictEqual(errorForLog(new ReviewError('shape')), { status: null, type: 'shape' });
});

test('every code has words', () => {
  for (const c of ['credit', 'limit', 'rate', 'sign-in', 'api', 'declined', 'shape', 'setup', 'words', 'too-big',
    'timeout']) assert.strictEqual(typeof FAILURE_TEXT[c], 'string');
  assert.strictEqual(FAILURE_TEXT.credit, 'out of API credit until next month\'s arrives');
});

test('countTokens returns input_tokens', async () => {
  const client = fakeClient({ counts: [1234] });
  assert.strictEqual(await countTokens(client, { system, part }), 1234);
  assert.deepStrictEqual(client.requests, [{ kind: 'count', body: {
    model: MODEL, system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: part.blocks }],
  } }]);
});

test('a sign-in failure inside an error\'s cause is "sign-in"', () => {
  class WorkloadIdentityError extends Error {}
  const wrap = (cause) => Object.assign(new Error('zebracorp wrapper'), { cause });
  assert.strictEqual(classify(wrap(Object.assign(new Error('x'), { name: 'GitHubError' }))).code, 'sign-in');
  assert.strictEqual(classify(wrap(new WorkloadIdentityError('x'))).code, 'sign-in');
  assert.strictEqual(classify(wrap(wrap(wrap(new WorkloadIdentityError('x'))))).code, 'sign-in');
});
test('an error whose causes loop back is "api"', () => {
  const a = new Error('a'); const b = new Error('b');
  a.cause = b; b.cause = a;
  assert.strictEqual(classify(a).code, 'api');
});
test('classify keeps its order: credit before limit, 403 is sign-in', () => {
  assert.strictEqual(classify(apiError(402, 'billing_error', 'you hit your spend limit')).code, 'credit');
  assert.strictEqual(classify(apiError(403, 'permission_error', 'zebracorp nothing here')).code, 'sign-in');
});
test('FAILURE_TEXT is the eleven phrases', () => {
  assert.deepStrictEqual(FAILURE_TEXT, {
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
  });
});
test('errorForLog\'s type is only ever a string', () => {
  const e = Object.assign(new Error('x'), { status: 500, error: { error: { type: { note: 'zebracorp words' } } } });
  assert.deepStrictEqual(errorForLog(e), { status: 500, type: null });
});
test('a classified 402 carries 402 and billing_error, and its message is still just credit', async () => {
  const e = classify(apiError(402, 'billing_error'));
  assert.ok(e instanceof ReviewError);
  assert.strictEqual(e.code, 'credit');
  assert.strictEqual(e.message, 'credit');
  assert.strictEqual(e.status, 402);
  assert.strictEqual(e.type, 'billing_error');
  assert.ok(!('cause' in e)); // util.inspect would print a cause's message
  assert.deepStrictEqual(errorForLog(e), { status: 402, type: 'billing_error' });
  assert.ok(!util.inspect(e).includes('zebracorp'));
  // the same through reviewPart, which classifies what the stream throws
  const thrown = await codeOf(apiError(402, 'billing_error'));
  assert.strictEqual(thrown.message, 'credit');
  assert.deepStrictEqual(errorForLog(thrown), { status: 402, type: 'billing_error' });
});
test('a status is copied from down the cause chain; an odd status or type is not copied', () => {
  class WorkloadIdentityError extends Error {}
  const wrapped = Object.assign(new Error('zebracorp wrapper'),
    { cause: Object.assign(new Error('zebracorp'), { name: 'GitHubError', status: 403 }) });
  assert.deepStrictEqual(errorForLog(classify(wrapped)), { status: 403, type: 'sign-in' });
  assert.deepStrictEqual(errorForLog(classify(Object.assign(new WorkloadIdentityError('zebracorp'),
    { statusCode: 401 }))), { status: 401, type: 'sign-in' });
  for (const odd of [
    Object.assign(new Error('x'), { status: '500', error: { error: { type: 'Server error: zebracorp' } } }),
    Object.assign(new Error('x'), { status: 500.5, error: { error: { type: 'a'.repeat(41) } } }),
    Object.assign(new Error('x'), { error: { error: { type: 'zebracorp-words' } } }),
  ]) assert.deepStrictEqual(errorForLog(classify(odd)), { status: null, type: 'api' });
  const a = new Error('a'); const b = new Error('b'); // causes that loop back are looked at only so far
  a.cause = b; b.cause = a;
  assert.deepStrictEqual(errorForLog(classify(a)), { status: null, type: 'api' });
  assert.deepStrictEqual(errorForLog(new ReviewError('timeout')), { status: null, type: 'timeout' });
  // whoever makes a ReviewError, it keeps only an integer status and a short type
  const made = new ReviewError('api', { status: '500', type: 'Server error: zebracorp' });
  assert.deepStrictEqual([made.status, made.type], [null, null]);
});
test('an error not yet classified is logged by the same rule: an integer status, a short type', () => {
  const wrapped = Object.assign(new Error('zebracorp wrapper'),
    { cause: Object.assign(new Error('zebracorp'), { statusCode: 403 }) });
  assert.deepStrictEqual(errorForLog(wrapped), { status: 403, type: null });
  const odd = Object.assign(new Error('x'), { status: 500, error: { error: { type: 'Server error: zebracorp' } } });
  assert.deepStrictEqual(errorForLog(odd), { status: 500, type: null });
});
test('the fake client throws when it runs out of replies or counts', async () => {
  const client = fakeClient();
  await assert.rejects(client.messages.stream({}).finalMessage(), /fakeClient: no reply left/);
  assert.throws(() => client.messages.countTokens({}), /fakeClient: no count left/);
});
