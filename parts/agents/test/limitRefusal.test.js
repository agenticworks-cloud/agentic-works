'use strict';
// What Claude Code says when an account can't answer, read as a record (note 232, "What Claude Code says and does at a
// limit"). Pure: the messages are made up, in the shapes seen there. No model calls.
const assert = require('assert');
const { SHARE, MODEL_LIMITS, limitSaid, limitModel, refusalOf } = require('../src/limitRefusal.js');

const END = 1798156800;   // a limit's end in seconds, as Claude Code gives it
const info = (o) => ({ status: 'rejected', resetsAt: END, rateLimitType: 'five_hour', isUsingOverage: false, ...o });
const FIVE = { status: 'rejected', limit: 'five_hour', ends: END * 1000, credits: false, code: '' };
assert.deepStrictEqual(limitSaid(info()), FIVE);
assert.deepStrictEqual(limitSaid(info({ isUsingOverage: true })), { ...FIVE, credits: true });
assert.deepStrictEqual(limitSaid({ status: 'rejected', isUsingOverage: false }), { status: 'rejected', limit: '', ends: 0, credits: false, code: '' }, 'a passing refusal names no limit');
assert.deepStrictEqual([limitSaid(undefined), limitSaid({}), limitSaid(info({ resetsAt: 'soon' })).ends], [null, null, 0]);

const said = (o, text = "You've hit your 5-hour limit · resets 4pm") => ({ type: 'assistant', error: 'rate_limit', parent_tool_use_id: null, message: { model: '<synthetic>', content: [{ type: 'text', text }] }, ...o });
const record = (o) => ({ api_error_params: { rate_limit_info: info(o) } });
const LIMIT = { of: 'limit', limit: 'five_hour', model: '', ends: END * 1000, code: '' };
assert.deepStrictEqual(refusalOf(said(record()), null), LIMIT, 'the message alone, as every refusal after the first');
assert.deepStrictEqual(refusalOf(said({}), limitSaid(info())), LIMIT, 'or the event of the same turn');
const families = [['seven_day', ''], ['seven_day_opus', 'opus'], ['seven_day_sonnet', 'sonnet'], ['seven_day_overage_included', 'fable'], ['overage', ''], ['some_later_limit', '']];
for (const [limit, model] of families) assert.deepStrictEqual([refusalOf(said(record({ rateLimitType: limit })), null).limit, refusalOf(said(record({ rateLimitType: limit })), null).model], [limit, model]);
assert.strictEqual(refusalOf(said(record({ rateLimitType: 'seven_day_overage_included' }), "You've hit your Mythos limit"), null).model, 'mythos', 'the model its words name');
// a model the account doesn't have
assert.deepStrictEqual(refusalOf(said({ api_error_code: 'credits_required' }), null), { of: 'model', limit: '', model: '', ends: 0, code: 'credits_required' });
assert.strictEqual(refusalOf(said({}), limitSaid({ status: 'rejected', errorCode: 'credits_required' })).of, 'model');
assert.strictEqual(refusalOf(said({ error: 'model_not_found' }), null).of, 'model');
// refused for a reason of the account's own
for (const error of ['authentication_failed', 'oauth_org_not_allowed', 'account_on_hold', 'verification_required', 'billing_error']) assert.deepStrictEqual(refusalOf(said({ error }), null), { of: 'account', limit: '', model: '', ends: 0, code: error });
// what passes by itself, and an answer paid by credits
for (const [m, last] of [[said({}), limitSaid({ status: 'rejected', isUsingOverage: false })], [said({}), null], [said({}), limitSaid(info({ status: 'allowed_warning' }))], [said({ error: 'overloaded_error' }), null], [said({ error: undefined }), limitSaid(info())]]) assert.strictEqual(refusalOf(m, last), null);

// ---- a limit's model by its name alone, the one map there is: the marks and the window read it too
assert.deepStrictEqual([...families.map(([limit]) => limit), 'five_hour', '', undefined, 'constructor'].map(limitModel), [...families.map(([, model]) => model), '', '', '', '']);
assert.deepStrictEqual([MODEL_LIMITS, SHARE], [families.filter(([, model]) => model).map(([limit]) => limit), 'seven_day_overage_included'], 'those on one model, for whoever goes through them');
// the names of one model's limits say which: only the included allowance's stands for whichever model the words name,
// the first of them, and Fable when they name none
assert.strictEqual(refusalOf(said(record({ rateLimitType: 'seven_day_opus' }), 'Go on with Sonnet, or wait'), null).model, 'opus');
assert.strictEqual(refusalOf(said(record({ rateLimitType: 'seven_day_overage_included' }), "You've reached your Mythos limit. Switch to Opus to go on"), null).model, 'mythos');
const blocks = (...texts) => ({ message: { model: '<synthetic>', content: texts.map((text) => ({ type: 'text', text })) } });
assert.strictEqual(refusalOf(said({ ...record({ rateLimitType: 'seven_day_overage_included' }), ...blocks("You've reached your limit.", 'It is the one of Mythos.') }), null).model, 'mythos', 'in whichever block they are');
assert.strictEqual(refusalOf(said(record(), 'Fable is out for 5 hours, as all of it is'), null).model, '', 'a limit of the whole account names none, whatever its words do');

// ---- the code of a model the account doesn't have, beside a limit's name. With Fable's, the plan's own share of it is
// used up: that is its limit, with an end to wait for. With any other the code says it
const BOTH = { rateLimitType: 'seven_day_overage_included', errorCode: 'credits_required' }, WORDS = "You've reached your Fable limit.";
const FABLE = { ...LIMIT, limit: 'seven_day_overage_included', model: 'fable' }, MODEL = { of: 'model', limit: '', model: '', ends: 0, code: 'credits_required' };
assert.deepStrictEqual(refusalOf(said({ api_error_code: 'credits_required', ...record(BOTH) }, WORDS), null), FABLE, "the message's record");
assert.deepStrictEqual(refusalOf(said({}, WORDS), limitSaid(info(BOTH))), FABLE, 'the event alone');
assert.deepStrictEqual(refusalOf(said({ api_error_code: 'credits_required' }, WORDS), limitSaid(info(BOTH))), FABLE, 'the event, the message giving the code alone');
assert.deepStrictEqual(refusalOf(said({ api_error_code: 'credits_required' }), limitSaid(info({ ...BOTH, status: 'allowed_warning' }))), MODEL, 'a share only warned of is not used up');
for (const limit of ['five_hour', 'seven_day', 'seven_day_opus', 'some_later_limit']) {
  const both = { ...BOTH, rateLimitType: limit };
  assert.deepStrictEqual([refusalOf(said(record(both)), null), refusalOf(said({ api_error_code: 'credits_required', ...record({ rateLimitType: limit }) }), null), refusalOf(said({}), limitSaid(info(both)))], [MODEL, MODEL, MODEL], limit);
}

// ---- the message's own record before the event's: the event can be an earlier one of the turn, a sub-agent's say
assert.deepStrictEqual(refusalOf(said(record({ rateLimitType: 'seven_day', resetsAt: END + 60 })), limitSaid(info())), { ...LIMIT, limit: 'seven_day', ends: (END + 60) * 1000 });
assert.deepStrictEqual(refusalOf(said(record()), limitSaid({ status: 'rejected', errorCode: 'credits_required' })), LIMIT, "a sub-agent's model that needs credits, then the account's own limit");
// a limit that credits pay past has refused nothing, wherever it is said and whichever it is, nor has a warning
for (const o of [{ isUsingOverage: true }, { status: 'allowed_warning' }, { status: 'allowed' }]) for (const rateLimitType of ['five_hour', 'seven_day_overage_included']) {
  assert.deepStrictEqual([refusalOf(said(record({ ...o, rateLimitType })), null), refusalOf(said({}), limitSaid(info({ ...o, rateLimitType })))], [null, null], JSON.stringify([o, rateLimitType]));
}
// one with no end given: 0, for the marks to time
assert.deepStrictEqual(refusalOf(said(record({ resetsAt: undefined })), null), { ...LIMIT, ends: 0 });
assert.deepStrictEqual([-1, 0, null, NaN, Infinity].map((resetsAt) => limitSaid(info({ resetsAt })).ends), [0, 0, 0, 0, 0]);
assert.strictEqual(refusalOf(said({ error: 'model_not_found' }), limitSaid(info())).code, 'model_not_found', 'told by its error, whatever the event says');
// a code of the server's this doesn't know tells nothing; the limit named beside it still does
assert.deepStrictEqual([refusalOf(said({ api_error_code: 'some_later_code' }), null), refusalOf(said({ api_error_code: 'some_later_code', ...record() }), null)], [null, LIMIT]);

// ---- a message with parts missing, or of another shape, is read as far as it goes
assert.deepStrictEqual([refusalOf(undefined, null), refusalOf({}, undefined), refusalOf({ type: 'assistant', error: 'rate_limit' }, undefined)], [null, null, null]);
for (const message of [undefined, {}, { content: [null, { type: 'tool_use' }] }]) assert.strictEqual(refusalOf({ ...said(record({ rateLimitType: 'seven_day_overage_included' })), message }, null).model, 'fable');
assert.deepStrictEqual([null, 'rejected', { status: 1 }, { status: '' }].map(limitSaid), [null, null, null, null]);
assert.deepStrictEqual(limitSaid({ status: 'rejected', rateLimitType: 5, errorCode: {}, isUsingOverage: 'yes' }), { status: 'rejected', limit: '', ends: 0, credits: false, code: '' });

console.log('LIMIT REFUSAL OK');
