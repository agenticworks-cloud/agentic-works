'use strict';
// Sending a message, with its mentions and its quote, so that nothing goes out twice; and deleting or restoring one
// (design 101, "Sending" and "More options on a message"). A 429 or a 503 is tried once more after Retry-After. A
// clear refusal fails, a send with Retry. When the outcome is unknown (timeout, network, another 5xx), a send checks
// the latest messages for this one before Retry is offered, and a delete or restore reports it as unknown.
const { GraphError, GraphTimeout } = require('./graph');
const { Offline } = require('./tokenStore');
const { textToHtml, sameText, withMentions, textWithoutQuote } = require('./html');
const { quoteAttachment, quoteBody } = require('./quotes');

const RETRY_AFTER_DEFAULT_MS = 5000;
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
  /** Whether our message went out after all: { found } when the check ran, { failed: true } when it could not. */
  async function check(target, text, since) {
    try {
      return { found: (await latest(target)).find((m) => m.from && m.from.user && m.from.user.id === meId
        && Date.parse(m.createdDateTime) >= since - SKEW_MS && sameText(textWithoutQuote(m.body && m.body.content), text)) || null };
    } catch (_) { return { failed: true }; }
  }
  const unknown = (e) => e instanceof GraphTimeout || e instanceof Offline || (e instanceof GraphError && e.status >= 500 && e.status !== 503);
  /** fn(), and once more after Retry-After when Teams answers 429 or 503. */
  async function retrying(fn) {
    try { return await fn(); } catch (e) {
      if (!(e instanceof GraphError && (e.status === 429 || e.status === 503))) throw e;
      await sleep(e.retryAfterMs != null ? e.retryAfterMs : RETRY_AFTER_DEFAULT_MS);
      return fn();
    }
  }
  const fail = (e, extra) => Object.assign({ ok: false, error: (e && e.message) || 'Not sent', retryable: true, forbidden: false }, extra);

  /**
   * @param opts.since  for a Retry: when the first attempt began. The earlier attempt is looked for first, and nothing is
   *                    posted if that check can't be made, so a Retry never doubles a message that did go out.
   */
  async function send(target, text, { since, mentions: picks, quote } = {}) {
    // mentions are for chats only, for now; a quote only for a chat or a reply
    const built = target.kind === 'chat' && picks && picks.length ? withMentions(text, picks) : { html: textToHtml(text), mentions: [] };
    const html = built.html;
    if (since != null) {
      const c = await check(target, text, since);
      if (c.failed) return fail(null, { error: 'Not sent (could not check whether the first try went out)' });
      if (c.found) return { ok: true, message: c.found };
    }
    const started = since != null ? since : now();
    try {
      return { ok: true, message: await retrying(() => post(target, html, built.mentions, quote)) };
    } catch (e) {
      if (unknown(e)) {
        const c = await check(target, text, started);
        return c.found ? { ok: true, message: c.found } : fail(e, { error: 'Not sent (no answer from Teams)' });
      }
      if (e instanceof GraphError && e.status === 403) return fail(e, { forbidden: true });
      return fail(e);
    }
  }

  /** Delete (or, with undo, restore) a message: { ok: true }, { ok: false, refused: status } or { ok: false, unknown: true }. */
  async function softDelete(ref, { undo = false } = {}) {
    try {
      await retrying(() => api.softDelete(g, ref, { undo }));
      return { ok: true };
    } catch (e) {
      return e instanceof GraphError && e.status < 500 ? { ok: false, refused: e.status } : { ok: false, unknown: true };
    }
  }
  return { send, softDelete };
}

module.exports = { createSender };
