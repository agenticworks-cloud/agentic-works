'use strict';
// What Claude Code says when an account can't answer, as a record a tab can act on (note 232, "What Claude Code says
// and does at a limit"). It says it in two places: an event on the account's limits (rate_limit_event), and the message
// that refuses, whose own copy of the event's record (api_error_params.rate_limit_info) isn't in the SDK's types. Pure.
const { modelFamily } = require('./models');

// the limits on one model's use; any other is the whole account's. SHARE is the plan's own share of a model: Fable,
// unless the refusal's words name another
const SHARE = 'seven_day_overage_included';
const MODEL_OF = new Map([['seven_day_opus', 'opus'], ['seven_day_sonnet', 'sonnet'], [SHARE, 'fable']]);
const MODEL_LIMITS = [...MODEL_OF.keys()];
// refused for a reason of the account's own, whatever the model
const ACCOUNT = new Set(['authentication_failed', 'oauth_org_not_allowed', 'account_on_hold', 'verification_required', 'billing_error']);
// a model this account gets for usage credits only
const CREDITS = 'credits_required';

const word = (v) => (typeof v === 'string' ? v : '');

/**
 * A `rate_limit_info`, read: its status ('allowed', 'allowed_warning' or 'rejected'), the limit's name ('' when it
 * names none), when that ends in ms (0: not said), whether usage credits pay past it, and the server's code. null when
 * it says nothing.
 * @returns {{status: string, limit: string, ends: number, credits: boolean, code: string}|null}
 */
function limitSaid(info) {
  const i = info || {}, status = word(i.status);
  if (!status) return null;
  const ends = Number.isFinite(i.resetsAt) && i.resetsAt > 0 ? i.resetsAt * 1000 : 0;
  return { status, limit: word(i.rateLimitType), ends, credits: i.isUsingOverage === true, code: word(i.errorCode) };
}

/** The family of the one model a limit is on, by its name: 'opus', 'sonnet' or 'fable'. '' for the whole account's. */
function limitModel(limit) { return MODEL_OF.get(limit) || ''; }

/**
 * Why an assistant message of the SDK's refused: `of` a limit the account is at (`model`: the one model it is on, else
 * ''), a model the account doesn't have, or the account itself (`code`: why, for these two). null when it refused
 * nothing, or for a reason that passes by itself: too many requests for a moment, a server overloaded.
 *
 * A limit's record is the message's own. Without one it is `last`, the turn's last event (limitSaid): that can be of
 * another refusal, a sub-agent's say, so it never counts beside the message's own. `credits_required` tells a model the
 * account doesn't have, whatever limit is named with it, but for SHARE used up: that comes back at its end.
 * @returns {{of: 'limit'|'model'|'account', limit: string, model: string, ends: number, code: string}|null}
 */
function refusalOf(message, last) {
  const m = message || {}, { error } = m;
  const refusal = (of, more) => ({ of, limit: '', model: '', ends: 0, code: '', ...more });
  if (ACCOUNT.has(error)) return refusal('account', { code: error });
  if (error === 'model_not_found') return refusal('model', { code: error });
  if (error !== 'rate_limit') return null;
  const said = limitSaid((m.api_error_params || {}).rate_limit_info) || last || {};
  const out = said.status === 'rejected' && said.limit && !said.credits;
  if ((m.api_error_code === CREDITS || said.code === CREDITS) && !(out && said.limit === SHARE)) return refusal('model', { code: CREDITS });
  if (!out) return null;
  const model = (said.limit === SHARE && modelFamily(wordsOf(m))) || limitModel(said.limit);
  return refusal('limit', { limit: said.limit, model, ends: said.ends });
}
function wordsOf(m) {
  const blocks = m.message && m.message.content;
  return (Array.isArray(blocks) ? blocks : []).map((b) => word(b && b.text)).join('\n');
}

module.exports = { SHARE, MODEL_LIMITS, limitSaid, limitModel, refusalOf };
