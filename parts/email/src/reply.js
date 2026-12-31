'use strict';
// The reply (note 320): which email it answers, who it goes to, the line that says so, and sending it so that it can
// never go out twice. No vscode here. Errors from Graph and from the sign-in are told apart by `name` (and `status`),
// never by instanceof: Offline can come from Teams' own token store through the sign-in service.
const { isAutomated, fromHim } = require('./rules');
const { dayClock } = require('./time');
const { textToHtml } = require('./html');
const { shortName } = require('./ask');

const LOOK_EVERY_MS = 15000;
const LOOK_FOR_MS = 120000;     // Microsoft takes a reply before it is in Sent Items, so a look goes on this long
const SKEW_MS = 5000;           // Microsoft's own servers can differ a little on the time
const RETRY_AFTER_DEFAULT_MS = 5000;
const RETRY_AFTER_MAX_MS = 60000;   // a longer wait is his to make: the box says so, and he sends again
const COULD_NOT_CHECK = 'Not sent (could not check whether the first try went out)';
const CANT_SEND = "This Microsoft login can't send mail.";
const SIGN_IN_AGAIN = 'Not sent: sign in to Microsoft again.';
const BUSY = 'Not sent: Microsoft is busy. Try again in a minute.';
const NOT_REACHED = "Not sent: couldn't reach Microsoft. Try again in a minute.";   // no token within the POST's 30 s

/** What a notice says of a reply that failed with its tab closed: the subject of the email it answers, and how it went,
 *  as send()'s `error` has it. VS Code makes a link of [words](https:…) in a notice, and of [words](command:…) one that
 *  runs a command: the subject is other people's words, so a sign that doesn't show parts the two brackets. */
function missedLine(subject, error) {
  const reply = `reply to the email "${shortName(subject, 80)}"`;
  const why = error === 'Not sent' ? '' : error.startsWith('Not sent: ') ? error.slice('Not sent'.length) : `. ${error}`;
  const line = error === COULD_NOT_CHECK ? `Couldn't check whether your ${reply} went out` : `Your ${reply} wasn't sent${why}`;
  return `${line}${/[.!?]$/.test(line) ? '' : '.'} Its text is kept.`.replace(/\]\(/g, ']\u2060(');
}

const oneLine = (x) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim();
/** A text as the look compares it: a link's target dropped (Graph's text form writes `text<url>`), whitespace and line
 *  endings collapsed. */
const normal = (x) => oneLine(String(x == null ? '' : x).replace(/<[a-z][a-z0-9+.-]*:[^>\s]*>/gi, ''));
/** Whether his message is this reply: its text is the reply's text, or begins with it (Outlook or a rule may add a
 *  signature after it). A shorter message of his that the reply begins with is another message. A reply that is nothing
 *  but addresses in <>, as he typed them, is compared with them in. */
const sameReply = (messageText, replyText) => {
  const as = normal(replyText) ? normal : oneLine;
  const r = as(replyText);
  return r !== '' && as(messageText).startsWith(r);
};

const addressOf = (p) => String((p && p.emailAddress && p.emailAddress.address) || '').toLowerCase();
const nameOf = (p) => (p && p.emailAddress && (p.emailAddress.name || p.emailAddress.address)) || '';
const listOf = (x) => (Array.isArray(x) ? x : []);

/**
 * The newest email from a person, his own included: the one a reply answers. Newest first, and a message's headers are
 * read only when its sender and type don't already say automated and it isn't his own.
 * @param headersOf(id)  a promise of the message's headers
 * @param mine           a Set of his own addresses, lowercase
 */
async function replyTarget(messages, headersOf, mine = new Set()) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (isAutomated(m, [])) continue;
    if (fromHim(m, mine)) return m;
    if (isAutomated(m, await headersOf(m.id))) continue;
    return m;
  }
  return null;
}

/** Who a reply goes to, as Microsoft works it out. His own message: Reply all only, to the people he wrote to. */
function recipients(message, { all, addresses }) {
  const seen = new Set(addresses);
  const out = { to: [], cc: [] };
  const add = (list, p) => {
    const a = addressOf(p);
    if (!a || seen.has(a)) return;
    seen.add(a); list.push(p);
  };
  if (fromHim(message, addresses)) {
    listOf(message.toRecipients).forEach((p) => add(out.to, p));
    listOf(message.ccRecipients).forEach((p) => add(out.cc, p));
    return out;
  }
  // Reply goes to the Reply-To when there is one, else the sender; the sender's own address is never his
  const first = listOf(message.replyTo).length ? message.replyTo : [message.from];
  first.forEach((p) => add(out.to, p));
  if (all) {
    listOf(message.toRecipients).forEach((p) => add(out.to, p));
    listOf(message.ccRecipients).forEach((p) => add(out.cc, p));
  }
  return out;
}

const names = (list) => (list.length > 2 ? [...list.slice(0, 2).map(nameOf), '+' + (list.length - 2)] : list.map(nameOf)).join(', ');
const full = (p) => (p.emailAddress.name ? `${p.emailAddress.name} <${p.emailAddress.address}>` : p.emailAddress.address);

/** "Replying to Ben Carter's email of 14:01 · To: Ben Carter, Ana Silva, +2 · CC: Kim Lee"; `title` has every address. */
function replyLine(message, { to, cc }, { mine = false, newer = false, now } = {}) {
  const when = dayClock(message.receivedDateTime || message.sentDateTime, now);
  const whose = mine ? 'your' : `${nameOf(message.from)}'s`;
  const parts = [`${newer ? 'Now replying to' : 'Replying to'} ${whose} ${newer ? 'newer ' : ''}email of ${when}`];
  const title = [];
  if (to.length) { parts.push('To: ' + names(to)); title.push('To: ' + to.map(full).join(', ')); }
  if (cc.length) { parts.push('CC: ' + names(cc)); title.push('CC: ' + cc.map(full).join(', ')); }
  return { line: parts.join(' · '), title: title.join('\n') };
}

/**
 * @param o.mail        { reply, thread }
 * @param o.addresses() a promise of his own addresses
 * @param o.now()       the time at Microsoft (serverClock.js), which his messages' times are compared with
 * @param o.sleep(ms)   injected, so a test waits for nothing
 */
function createReplier({ mail, addresses, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  /** Whether his reply with this text is on the thread since `since`: 'found', 'notFound', or 'failed' (couldn't read). */
  async function lookFor({ conversationId, text, since }) {
    try {
      const [messages, own] = await Promise.all([mail.thread(conversationId), addresses()]);
      const him = new Set(own.map((a) => String(a).toLowerCase()));
      const found = messages.some((m) => fromHim(m, him) && Date.parse(m.sentDateTime || m.receivedDateTime) >= since - SKEW_MS
        && sameReply(m.uniqueBody && m.uniqueBody.content, text));
      return found ? 'found' : 'notFound';
    } catch (_) { return 'failed'; }
  }

  /**
   * Looks now and every 15 s until `deadline()`, the time of the last look, read again at each round: the record's
   * 2 minutes, which a renewed attempt moves on. A look that can't read doesn't stop it. Only a look begun at the
   * deadline or after it ends it: a slow one begun before may have missed a reply that showed meanwhile.
   * @returns the last look's word (lookFor's), or 'left' when `deadline()` gave null: the record is no longer that reply
   *          out, or it isn't to be looked for any more, so whether it is there isn't known
   */
  async function lookUntil(what, deadline) {
    while (deadline() != null) {
      const began = now();
      const r = await lookFor(what);
      if (r === 'found') return r;
      const until = deadline();
      if (until == null) break;
      // its answer can put right a clock that was ahead as the look began, so it began by now at the latest
      const at = now();
      if (Math.min(began, at) >= until) return r;
      await sleep(Math.max(0, Math.min(LOOK_EVERY_MS, until - at)));
    }
    return 'left';
  }

  /**
   * Posts one attempt of a reply, and says how it went. The tab has won the attempt in the record before this is
   * called; the hooks keep the record true while it runs. Microsoft busy, it posts once more by itself, as the next
   * attempt: after a 429, a refusal, once its Retry-After is over; after a 503, which can come from a server that never
   * heard how the reply ended, only when the reply isn't on its thread at the end of its 2 minutes.
   * @param since         when the reply's first attempt began: the look for it keeps his messages since then
   * @param again()       before that second POST: takes the next attempt; false when this try no longer owns its attempt,
   *                      and nothing more is posted
   * @param onChecking()  a POST's outcome is unknown, before the look: false when this try no longer owns its attempt
   * @param deadline()    the look's deadline, as the record says it (lookUntil); default 2 minutes from the unknown
   * @param beforePost()  just before each POST leaves, its token in hand (graph.js): false when this try no longer owns
   *                      its attempt, and that POST never leaves
   * @returns { ok: true } | { ok: false, error, retry } | { ok: false, lost: true } (its attempt is another's now, or
   *          the look was called off: the record says how the reply stands)
   */
  async function send({ conversationId, answering, all, text, since, onChecking = () => {}, again = () => true, deadline, beforePost }) {
    const started = since != null ? since : now();
    const LOST = { ok: false, lost: true };
    for (let first = true; ; first = false) {
      try {
        await mail.reply(answering, { all, html: textToHtml(text), beforePost });
        return { ok: true };
      } catch (e) {
        const name = e && e.name;
        const status = name === 'GraphError' && typeof e.status === 'number' ? e.status : null;
        // nothing left: the attempt is no longer this try's, and the record says how the reply stands
        if (name === 'NotPosted') return LOST;
        // no token in time: nothing left, and nothing will. Not sent, for him to send again
        if (name === 'TokenTimeout') return { ok: false, error: NOT_REACHED, retry: false };
        // nothing was posted; the sign-in's own wording is another part's, so the line is ours
        if (name === 'SignInNeeded') return { ok: false, error: SIGN_IN_AGAIN, retry: false };
        if (first && status === 429) {
          const wait = e.retryAfterMs != null ? e.retryAfterMs : RETRY_AFTER_DEFAULT_MS;
          if (wait > RETRY_AFTER_MAX_MS) return { ok: false, error: BUSY, retry: false };
          await sleep(wait);
        } else if (status !== null && status < 500) {
          // a refusal: nothing was taken, the text is kept and Send works again
          return { ok: false, error: status === 403 ? CANT_SEND : 'Not sent: ' + (e.message || 'Microsoft refused it'), retry: false };
        } else {
          // unknown: a timeout, no network, a server error, anything else. It may have gone out, so it is looked for
          const end = now() + LOOK_FOR_MS;
          if (onChecking() === false) return LOST;
          const r = await lookUntil({ conversationId, text, since: started }, deadline || (() => end));
          if (r === 'found') return { ok: true };
          if (r === 'left') return LOST;
          // a 503's own wait is over by now, or, when Microsoft asked for more than the 2 minutes, his to end
          if (!first || status !== 503 || r !== 'notFound' || e.retryAfterMs > LOOK_FOR_MS) {
            return { ok: false, error: r === 'failed' ? COULD_NOT_CHECK : 'Not sent', retry: true };
          }
        }
        if (!again()) return LOST;
      }
    }
  }

  return { send, lookFor, lookUntil };
}

module.exports = { replyTarget, recipients, replyLine, createReplier, missedLine, LOOK_FOR_MS, COULD_NOT_CHECK };
