'use strict';
// Add rule (note 611, "Adding one"): the email read from Microsoft by its id, judged, then the rule written and, when
// nothing keeps the email out, its record, as a check would have. Every read comes before any write.
const { ruleSubject, fromOutside, senderConfirmed, fromHim, isEvent } = require('./rules');
const { recordOf, checkedUntil, SENT_OVERLAP_MS, LOOK_BACK_MS } = require('./checker');

const iso = (ms) => new Date(ms).toISOString();
const time = (s) => Date.parse(s);

/**
 * @param o.now()    the time at Microsoft (serverClock.js), which emails' times are compared with: asked once the email is
 *                   read, whose answer tells it
 * @param o.alive()  whether the sign-in of the click is still the current one: asked after each read and just before
 *                   the writes
 * @returns { outcome, key }: 'in', or why the email stays out ('left' | 'before' | 'answered' | 'cleared'), each with
 *          the rule's key; or, with nothing written and no key, 'gone' | 'cannot' | 'unreachable' | 'stale'
 */
async function addRule({ mail, store, emailId, inboxId, mine, hide = (t) => t, now, alive = () => true }) {
  const done = (outcome, key = null) => ({ outcome, key });
  let m;
  try { m = await mail.message(emailId); } catch (e) {
    if (!alive()) return done('stale');
    return done(e && e.name === 'GraphError' && e.status === 404 ? 'gone' : 'unreachable');
  }
  if (!alive()) return done('stale');
  const address = m.from && m.from.emailAddress && m.from.emailAddress.address;
  if (!address || m.isDraft || isEvent(m) || fromHim(m, mine)) return done('cannot');

  const check = store.check(), until = checkedUntil(check, now);
  const start = iso((until != null ? until : now()) - SENT_OVERLAP_MS);
  const since = (check && check.since) || iso(now() - LOOK_BACK_MS);
  /** 'cleared' or 'answered', as its stored record says now; else null. */
  const settled = () => {
    const r = store.emails().find((e) => e.id === m.id);
    return r && (r.state === 'cleared' || r.state === 'answered') ? r.state : null;
  };
  let out = m.parentFolderId !== inboxId ? 'left' : time(m.receivedDateTime) < time(since) ? 'before' : settled();
  if (!out) {
    let sent;
    try { sent = await mail.sentSince(m.receivedDateTime); } catch (e) { return done(alive() ? 'unreachable' : 'stale'); }
    const answered = sent.some((s) => s.conversationId === m.conversationId && time(s.sentDateTime) > time(m.receivedDateTime));
    // the record is read again: another window may have cleared it while Sent Items was out
    out = answered ? 'answered' : settled();
  }

  if (!alive()) return done('stale');
  const key = store.addRule({ address, subject: ruleSubject(m.subject, hide), start });
  if (key === null) return done('stale');   // no account: signed out
  if (out) return done(out, key);
  const unconfirmed = fromOutside(address, mine) && !senderConfirmed(m.internetMessageHeaders);
  store.put(Object.assign(recordOf(m, 'counting', hide), { rule: key }, unconfirmed ? { unconfirmed: true } : {}));
  return done('in', key);
}

module.exports = { addRule };
