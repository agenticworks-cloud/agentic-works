'use strict';
// Sending a message, with its mentions and its quote, so that nothing goes out twice; and deleting or restoring one
// (design 310, "Sending" and "More options on a message"). A 429 or a 503 is tried once more after Retry-After, when
// that is a minute or less. A clear refusal fails, a send with Retry. When the outcome is unknown (timeout, network,
// another 5xx), a send checks the latest messages for this one before Retry is offered, and each Retry does so again
// before it posts; a delete or restore reports it as unknown.
const { GraphError, GraphTimeout } = require('./graph');
const { Offline } = require('./tokenStore');
const { textToHtml, sameText, withMentions, textWithoutQuote } = require('./html');
const { quoteAttachment, quoteBody } = require('./quotes');

const RETRY_AFTER_DEFAULT_MS = 5000;
const RETRY_AFTER_MAX_MS = 60000;   // a longer wait is his to make, as in Email: the message says how long, with Retry
const SKEW_MS = 5000;
const CHECK_LATEST = 20;

function createSender({ api, g, meId, tenantId, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  function post(target, html, mentions, quote) {
    if (quote && target.kind === 'chat') return api.replyWithQuote(g, target.chatId, quote.id, html, mentions);
    if (quote && target.kind === 'reply') return api.replyToPost(g, target.teamId, target.channelId, target.postId, quoteBody(quote.id, html), [quoteAttachment(quote, tenantId)]);
    if (target.kind === 'chat') return mentions && mentions.length ? api.sendChatMessage(g, target.chatId, html, mentions) : api.sendChatMessage(g, target.chatId, html);
    if (target.kind === 'post') return api.postChannelMessage(g, target.teamId, target.channelId, html);
    return api.replyToPost(g, target.teamId, target.channelId, target.postId, html);
  }
  async function latest(target) {
    if (target.kind === 'chat') return (await api.chatMessages(g, target.chatId, { top: CHECK_LATEST })).messages;
    if (target.kind === 'post') return (await api.channelMessages(g, target.teamId, target.channelId, { top: CHECK_LATEST })).posts;
    return api.postReplies(g, target.teamId, target.channelId, target.postId, { top: CHECK_LATEST });
  }
  /** Whether our message went out after all: { found } when the check ran, { failed } with the error when it could not. */
  async function check(target, text, since) {
    try {
      return { found: (await retrying(() => latest(target))).find((m) => m.from && m.from.user && m.from.user.id === meId
        && Date.parse(m.createdDateTime) >= since - SKEW_MS && sameText(textWithoutQuote(m.body && m.body.content), text)) || null };
    } catch (e) { return { failed: e }; }
  }
  const unknown = (e) => e instanceof GraphTimeout || e instanceof Offline || (e instanceof GraphError && e.status >= 500 && e.status !== 503);
  const refusal = (e) => e instanceof GraphError && e.status < 500;   // it did nothing with the request
  const busy = (e) => e instanceof GraphError && (e.status === 429 || e.status === 503);
  const longWait = (e) => busy(e) && e.retryAfterMs > RETRY_AFTER_MAX_MS;
  const tryLater = (e, mayBeOut) => `${mayBeOut ? 'May not have gone out' : 'Not sent'}: Microsoft is busy. Try again in ${Math.ceil(e.retryAfterMs / 60000)} minutes.`;
  /** fn(), and once more after Retry-After when Teams, or Microsoft's sign-in, answers 429 or 503; not after a long one. */
  async function retrying(fn) {
    try { return await fn(); } catch (e) {
      if (!busy(e) || longWait(e)) throw e;
      await sleep(e.retryAfterMs != null ? e.retryAfterMs : RETRY_AFTER_DEFAULT_MS);
      return fn();
    }
  }

  /**
   * { ok: true, message } or { ok: false, error, retryable, forbidden }, with the status as `refused` when Microsoft
   * refused every try so far: nothing went out then.
   * @param opts.since    for a Retry: when the first attempt began. The earlier attempt is looked for first, and nothing
   *                      is posted if that check can't be made, so a Retry never doubles a message that did go out.
   * @param opts.refused  for a Retry: the last result's, so that it says "Not sent" of one that is known not to be.
   */
  async function send(target, text, { since, refused, mentions: picks, quote } = {}) {
    // mentions are for chats only, for now; a quote only for a chat or a reply
    const built = target.kind === 'chat' && picks && picks.length ? withMentions(text, picks) : { html: textToHtml(text), mentions: [] };
    const html = built.html;
    let mayBeOut = since != null && !refused;   // whether it may have gone out: some try so far wasn't refused
    // it says how long to wait, when Microsoft does; else `error`, or the error's own words
    const failed = (e, error) => Object.assign(
      { ok: false, error: longWait(e) ? tryLater(e, mayBeOut) : error || e.message || 'Not sent', retryable: true, forbidden: false },
      mayBeOut ? {} : { refused: refusal(e) ? e.status : refused });
    if (since != null) {
      const c = await check(target, text, since);
      if (c.found) return { ok: true, message: c.found };
      if (c.failed) return failed(c.failed, 'Not sent (could not check whether the first try went out)');
    }
    const started = since != null ? since : now();
    const tryOnce = async () => {
      try { return await post(target, html, built.mentions, quote); } catch (e) { if (!refusal(e)) mayBeOut = true; throw e; }
    };
    try {
      return { ok: true, message: await retrying(tryOnce) };
    } catch (e) {
      if (unknown(e)) {
        const c = await check(target, text, started);
        return c.found ? { ok: true, message: c.found } : failed(e, 'Not sent (no answer from Teams)');
      }
      return Object.assign(failed(e), { forbidden: e instanceof GraphError && e.status === 403 });
    }
  }

  /** Delete (or, with undo, restore) a message: { ok: true }, { ok: false, refused: status } or { ok: false, unknown: true }. */
  async function softDelete(ref, { undo = false } = {}) {
    try {
      await retrying(() => api.softDelete(g, ref, { undo }));
      return { ok: true };
    } catch (e) {
      return refusal(e) ? { ok: false, refused: e.status } : { ok: false, unknown: true };
    }
  }
  return { send, softDelete };
}

module.exports = { createSender };
