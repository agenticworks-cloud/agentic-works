'use strict';
// Sending a message, with its mentions, its quote and its images, so that nothing goes out twice; and deleting or restoring
// one (design 310, "Sending" and "More options on a message"). A 429 or a 503 is tried once more after Retry-After, when
// that is a minute or less. A clear refusal fails, a send with Retry. When the outcome is unknown (timeout, network, a 5xx,
// a 503 too), a send gives the message its time to show, and checks the latest messages for it before it posts it again by
// itself or offers Retry, and each Retry does so again before it posts; a delete or restore reports it as unknown. One
// whose answer a page never heard is only looked for.
const { GraphError, GraphTimeout, TooBig } = require('./graph');
const { Offline } = require('./tokenStore');
const { textToHtml, sameText, withMentions, textWithoutQuote } = require('./html');
const { quoteAttachment, quoteBody } = require('./quotes');
const { withImages } = require('./sentImages');
const { hostedImages } = require('./files');

const RETRY_AFTER_DEFAULT_MS = 5000;
const RETRY_AFTER_MAX_MS = 60000;   // a longer wait is his to make, as in Email: the message says how long, with Retry
const SHOWS_MS = 5000;   // how long a message that may have gone out is given to show, before it is looked for
const SKEW_MS = 5000;
const CHECK_LATEST = 50;   // as many as Graph gives at once: one looked for may have been sent a while ago (look)

/** @param o.now  Teams' own time, as its messages have it (graph.js): this computer's clock can be off */
function createSender({ api, g, meId, tenantId, now = g.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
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
  /**
   * Whether our message went out after all: { found } when the check ran, { failed } with the error when it could not.
   * @param held  ids of messages that aren't it, whatever they say
   */
  async function check(target, text, since, images, held = []) {
    const words = [text, ...images.map(() => '[image]')].join(' ');   // as its copy says it: the images come after the text
    try {
      for (const m of await retrying(() => latest(target))) {
        if (m.from && m.from.user && m.from.user.id === meId && !held.includes(m.id) && Date.parse(m.createdDateTime) >= since - SKEW_MS
          && sameText(textWithoutQuote(m.body && m.body.content), words) && await sameImages(m, images)) return { found: m };
      }
      return { found: null };
    } catch (e) { return { failed: e }; }
  }
  const unknown = (e) => e instanceof GraphTimeout || e instanceof Offline || (e instanceof GraphError && e.status >= 500);
  const refusal = (e) => e instanceof GraphError && e.status < 500;   // it did nothing with the request
  const busy = (e) => e instanceof GraphError && (e.status === 429 || e.status === 503);
  const waitOf = (e) => (e.retryAfterMs != null ? e.retryAfterMs : RETRY_AFTER_DEFAULT_MS);
  const longWait = (e) => busy(e) && e.retryAfterMs > RETRY_AFTER_MAX_MS;
  const tryLater = (e, mayBeOut) => `${mayBeOut ? 'May not have gone out' : 'Not sent'}: Microsoft is busy. Try again in ${longWait(e) ? `${Math.ceil(e.retryAfterMs / 60000)} minutes` : 'a minute'}.`;
  const NOT_CHECKED = 'Not sent (could not check whether the first try went out)';
  /** fn(), and once more after Retry-After when Teams, or Microsoft's sign-in, answers 429 or 503; not after a long one. */
  async function retrying(fn) {
    try { return await fn(); } catch (e) {
      if (!busy(e) || longWait(e)) throw e;
      await sleep(waitOf(e));
      return fn();
    }
  }

  /**
   * { ok: true, message } or { ok: false, error, retryable, forbidden }, with the status as `refused` when Microsoft
   * refused every try so far: nothing went out then.
   * @param opts.since    for a Retry: when the first attempt began. The earlier attempt is looked for first, at once, as
   *                      it has had its time to show: a send says that it failed only after that. Nothing is posted if
   *                      the check can't be made.
   * @param opts.refused  for a Retry: the last result's, so that it says "Not sent" of one that is known not to be.
   * @param opts.held     ids of the messages that were there before the first attempt: the same words in one aren't it.
   * @param opts.images   the images after the text (sentImages.js); with any, the text may be ''.
   */
  async function send(target, text, { since, refused, held, mentions: picks, quote, images = [] } = {}) {
    // mentions are for chats only, for now; a quote only for a chat or a reply
    const typed = target.kind === 'chat' && picks && picks.length ? withMentions(text, picks) : { html: textToHtml(text) };
    const { html, hosted } = withImages(typed.html, images);
    let mayBeOut = since != null && !refused;   // whether it may have gone out: some try so far wasn't refused
    // it says that Microsoft is busy, when it is; else `error`, or the error's own words
    const failed = (e, error) => Object.assign(
      { ok: false, error: busy(e) ? tryLater(e, mayBeOut) : error || e.message || 'Not sent', retryable: true, forbidden: false },
      mayBeOut ? {} : { refused: refusal(e) ? e.status : refused });
    if (since != null) {
      const c = await check(target, text, since, images, held);
      if (c.found) return { ok: true, message: c.found };
      if (c.failed) return failed(c.failed, NOT_CHECKED);
    }
    const started = since != null ? since : now();
    for (let first = true; ; first = false) {
      try {
        return { ok: true, message: await post(target, html, { mentions: typed.mentions, quote, hosted }) };
      } catch (e) {
        if (!refusal(e)) mayBeOut = true;
        const again = first && busy(e) && !longWait(e);
        // one that isn't looked for has its time to show all the same: he can press Retry once this answers
        if (again || unknown(e)) await sleep(Math.max(again ? waitOf(e) : 0, unknown(e) ? SHOWS_MS : 0));
        if (unknown(e) && !longWait(e)) {
          const c = await check(target, text, started, images, held);
          if (c.found) return { ok: true, message: c.found };
          if (again && c.failed) return failed(c.failed, NOT_CHECKED);
        }
        if (!again) return { ...failed(e, unknown(e) && 'Not sent (no answer from Teams)'), forbidden: e instanceof GraphError && e.status === 403 };
      }
    }
  }

  /**
   * Whether a message sent at `since` went out, when nobody heard how that ended: the page it was sent from was left by a
   * reload, or by a restart of the extensions. As send answers, once it has had its time to show; nothing is posted, and
   * it takes his Retry to try again. Of each of its images, `size` is enough; `held`, as for send.
   */
  async function look(target, text, since, images = [], held) {
    const rest = Math.min(since + SHOWS_MS - now(), SHOWS_MS);
    if (rest > 0) await sleep(rest);
    const { found, failed: e } = await check(target, text, since, images, held);
    if (found) return { ok: true, message: found };
    return { ok: false, error: !e ? 'Not sent' : busy(e) ? tryLater(e, true) : NOT_CHECKED, retryable: true, forbidden: false };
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
