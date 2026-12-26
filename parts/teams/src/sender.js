'use strict';
// Sending a message, with its mentions, its quote and its images, so that nothing goes out twice; and deleting or restoring
// one (design 310, "Sending" and "More options on a message"). A 429 or a 503 is tried once more after Retry-After, when
// that is a minute or less. A clear refusal fails, a send with Retry. When the outcome is unknown (timeout, network,
// another 5xx), a send checks the latest messages for this one before Retry is offered, and each Retry does so again
// before it posts; a delete or restore reports it as unknown. One whose answer a page never heard is only looked for.
const { GraphError, GraphTimeout, TooBig } = require('./graph');
const { Offline } = require('./tokenStore');
const { textToHtml, sameText, withMentions, textWithoutQuote } = require('./html');
const { quoteAttachment, quoteBody } = require('./quotes');
const { withImages } = require('./sentImages');
const { hostedImages } = require('./files');

const RETRY_AFTER_DEFAULT_MS = 5000;
const RETRY_AFTER_MAX_MS = 60000;   // a longer wait is his to make, as in Email: the message says how long, with Retry
const SKEW_MS = 5000;
const CHECK_LATEST = 50;   // as many as Graph gives at once: one looked for may have been sent a while ago (look)

function createSender({ api, g, meId, tenantId, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  function post({ kind, chatId, teamId, channelId, postId }, html, { mentions, quote, hosted }) {
    if (kind === 'chat') return quote ? api.replyWithQuote(g, chatId, quote.id, html, mentions, hosted) : api.sendChatMessage(g, chatId, html, mentions, hosted);
    if (kind === 'post') return api.postChannelMessage(g, teamId, channelId, html, hosted);
    return quote ? api.replyToPost(g, teamId, channelId, postId, quoteBody(quote.id, html), [quoteAttachment(quote, tenantId)], hosted)
      : api.replyToPost(g, teamId, channelId, postId, html, undefined, hosted);
  }
  async function latest(target) {
    if (target.kind === 'chat') return (await api.chatMessages(g, target.chatId, { top: CHECK_LATEST })).messages;
    if (target.kind === 'post') return (await api.channelMessages(g, target.teamId, target.channelId, { top: CHECK_LATEST })).posts;
    return api.postReplies(g, target.teamId, target.channelId, target.postId, { top: CHECK_LATEST });
  }
  /**
   * Whether a message has these images and no others, going by how many bytes each is: a page keeps no more of one over a
   * reload, and Graph gives each back as it was sent.
   */
  async function sameImages(m, images) {
    const there = hostedImages(m.body && m.body.content);
    if (there.length !== images.length) return false;
    for (const [i, { size }] of images.entries()) {
      try {
        if ((await retrying(() => g.bytes(there[i], { max: size }))).buf.length !== size) return false;
      } catch (e) { if (e instanceof TooBig) return false; throw e; }
    }
    return true;
  }
  /** Whether our message went out after all: { found } when the check ran, { failed } with the error when it could not. */
  async function check(target, text, since, images) {
    const words = [text, ...images.map(() => '[image]')].join(' ');   // as its copy says it: the images come after the text
    try {
      for (const m of await retrying(() => latest(target))) {
        if (m.from && m.from.user && m.from.user.id === meId && Date.parse(m.createdDateTime) >= since - SKEW_MS
          && sameText(textWithoutQuote(m.body && m.body.content), words) && await sameImages(m, images)) return { found: m };
      }
      return { found: null };
    } catch (e) { return { failed: e }; }
  }
  const unknown = (e) => e instanceof GraphTimeout || e instanceof Offline || (e instanceof GraphError && e.status >= 500 && e.status !== 503);
  const refusal = (e) => e instanceof GraphError && e.status < 500;   // it did nothing with the request
  const busy = (e) => e instanceof GraphError && (e.status === 429 || e.status === 503);
  const longWait = (e) => busy(e) && e.retryAfterMs > RETRY_AFTER_MAX_MS;
  const tryLater = (e, mayBeOut) => `${mayBeOut ? 'May not have gone out' : 'Not sent'}: Microsoft is busy. Try again in ${Math.ceil(e.retryAfterMs / 60000)} minutes.`;
  const NOT_CHECKED = 'Not sent (could not check whether the first try went out)';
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
   * @param opts.images   the images after the text (sentImages.js); with any, the text may be ''.
   */
  async function send(target, text, { since, refused, mentions: picks, quote, images = [] } = {}) {
    // mentions are for chats only, for now; a quote only for a chat or a reply
    const typed = target.kind === 'chat' && picks && picks.length ? withMentions(text, picks) : { html: textToHtml(text) };
    const { html, hosted } = withImages(typed.html, images);
    let mayBeOut = since != null && !refused;   // whether it may have gone out: some try so far wasn't refused
    // it says how long to wait, when Microsoft does; else `error`, or the error's own words
    const failed = (e, error) => Object.assign(
      { ok: false, error: longWait(e) ? tryLater(e, mayBeOut) : error || e.message || 'Not sent', retryable: true, forbidden: false },
      mayBeOut ? {} : { refused: refusal(e) ? e.status : refused });
    if (since != null) {
      const c = await check(target, text, since, images);
      if (c.found) return { ok: true, message: c.found };
      if (c.failed) return failed(c.failed, NOT_CHECKED);
    }
    const started = since != null ? since : now();
    const tryOnce = async () => {
      try { return await post(target, html, { mentions: typed.mentions, quote, hosted }); } catch (e) { if (!refusal(e)) mayBeOut = true; throw e; }
    };
    try {
      return { ok: true, message: await retrying(tryOnce) };
    } catch (e) {
      if (unknown(e)) {
        const c = await check(target, text, started, images);
        return c.found ? { ok: true, message: c.found } : failed(e, 'Not sent (no answer from Teams)');
      }
      return Object.assign(failed(e), { forbidden: e instanceof GraphError && e.status === 403 });
    }
  }

  /**
   * Whether a message sent at `since` went out, when nobody heard how that ended: the page it was sent from was left by a
   * reload, or by a restart of the extensions. As send answers; nothing is posted, and it takes his Retry to try again.
   * Of each of its images, `size` is enough.
   */
  async function look(target, text, since, images = []) {
    const { found, failed: e } = await check(target, text, since, images);
    if (found) return { ok: true, message: found };
    return { ok: false, error: !e ? 'Not sent' : longWait(e) ? tryLater(e, true) : NOT_CHECKED, retryable: true, forbidden: false };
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
  return { send, look, softDelete };
}

module.exports = { createSender };
