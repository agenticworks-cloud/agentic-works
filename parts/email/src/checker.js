'use strict';
// One check (note 320, "Which emails count"): the Inbox's changes since the last one, judged, then Sent Items for the
// answers. No timers here: the poller says when. Made anew for each sign-in, so it asks for his addresses once.
const { toHim, fromHim, senderIsAutomated, isEvent, headersAutomated, ruleMatches, fromOutside,
  senderConfirmed } = require('./rules');

const SKIP_UNDER_MS = 60000;           // another window checked this recently
const LOOK_BACK_MS = 7 * 24 * 3600 * 1000;
const EXPIRED_BACK_MS = 3600 * 1000;   // an expired delta link starts again this long before the last check
const SENT_OVERLAP_MS = 5 * 60000;     // Sent Items is read from this long before the last check

const iso = (ms) => new Date(ms).toISOString();
const time = (s) => Date.parse(s);

/** The time at Microsoft up to which the last check read. null: there is none, or it is still to come, written by a clock
 *  that was off (an older version's), so how long ago it was isn't known. Asked once Microsoft has answered: from then on
 *  siteNow() is the time there. */
const checkedUntil = (check, siteNow) => (check && check.sentUntil <= siteNow() ? check.sentUntil : null);

/** The check's sign-in is over (Sign Out, another account, here or in another window): it writes nothing more. */
class Stale extends Error { constructor() { super('The sign-in of this check is over'); this.name = 'Stale'; } }

const senderOf = (m) => (m.from && m.from.emailAddress && m.from.emailAddress.address) || '';

/** The record kept for a Graph message; the store sets changedAt. */
function recordOf(m, state, hide = (t) => t) {
  const f = (m.from && m.from.emailAddress) || {};
  return {
    id: m.id, conversationId: m.conversationId, receivedDateTime: m.receivedDateTime,
    from: { name: f.name || '', address: f.address || '' },
    subject: typeof m.subject === 'string' ? hide(m.subject) : m.subject, preview: typeof m.bodyPreview === 'string' ? hide(m.bodyPreview) : m.bodyPreview, webLink: m.webLink, state,
  };
}

/**
 * @param o.now()      this computer's time: when a check was made, for the line he reads and the skip
 * @param o.siteNow()  the time at Microsoft (serverClock.js), which its emails' times are compared with
 * @param o.alive()    whether the check's sign-in is still the current one, and the folder's records still its account's:
 *                     asked after each of its asks to Microsoft and just before each write (R37)
 */
function createChecker({ mail, store, now, siteNow = now, log = () => {}, alive = () => true, hide = (t) => t }) {
  const live = () => { if (!alive()) throw new Stale(); };
  let addressesAsked = null;
  /** His addresses, asked once; a failure is forgotten so the next check asks again. */
  function addresses() {
    if (!addressesAsked) {
      addressesAsked = Promise.resolve().then(() => mail.me()).then((list) => new Set(list), (e) => { addressesAsked = null; throw e; });
    }
    return addressesAsked;
  }

  /** To him, from a person: the cheap checks first, and the headers (a Graph call each) only for what passes. */
  async function counts(m, mine) {
    if (!toHim(m, mine) || fromHim(m, mine)) return false;
    if (senderIsAutomated(senderOf(m)) || isEvent(m)) return false;
    return !headersAutomated(await headersOf(m));
  }

  /** How an email counts: null when it doesn't. His own rules are asked first (note 611), and a match counts whatever
   *  today's rules say of it; from outside, it is marked unless Exchange confirmed the sender. */
  async function judge(m, mine, rules) {
    const rule = !fromHim(m, mine) && !isEvent(m) && rules.find((r) => ruleMatches(r, m, hide));
    if (!rule) return (await counts(m, mine)) ? {} : null;
    const unconfirmed = fromOutside(senderOf(m), mine) && !senderConfirmed(await headersOf(m));
    return unconfirmed ? { rule: rule.key, unconfirmed: true } : { rule: rule.key };
  }

  /** A message's headers. One Microsoft won't give (403: not allowed; 404: gone since the delta) counts as having none,
   *  so that one message can't hold up every check after it; any other failure fails the check, which tries again. */
  async function headersOf(m) {
    try { return await mail.headers(m.id); } catch (e) {
      if (e && e.name === 'GraphError' && (e.status === 403 || e.status === 404)) {
        log(`the headers of a message could not be read (${e.status}): it is judged without them`);
        return [];
      }
      throw e;
    }
  }

  /** The delta from the link, or from the time; an expired link starts again from the oldest email that counts. */
  async function readDelta(prev, since) {
    if (!(prev && prev.deltaLink)) return { delta: await mail.inboxDelta({ since }), expiredCounting: null };
    try {
      return { delta: await mail.inboxDelta({ deltaLink: prev.deltaLink }), expiredCounting: null };
    } catch (e) {
      if (!e || e.name !== 'DeltaExpired') throw e;
    }
    const counting = store.emails().filter((r) => r.state === 'counting');
    const until = checkedUntil(prev, siteNow);
    const last = until != null ? until - EXPIRED_BACK_MS : siteNow() - LOOK_BACK_MS;
    const from = Math.max(Math.min(last, ...counting.map((r) => time(r.receivedDateTime))), time(since));
    log('the delta link expired; reading again from ' + iso(from));
    return { delta: await mail.inboxDelta({ since: iso(from) }), expiredCounting: counting };
  }

  /** One check; 'stale', having written nothing more, once its sign-in is over. */
  async function check(o) {
    try { return await checkOnce(o); } catch (e) {
      if (e instanceof Stale) return 'stale';
      throw e;
    }
  }

  async function checkOnce({ force = false } = {}) {
    const prev = store.check();
    const start = now();
    // one made later than now, by a clock that was ahead and is put right since, says nothing of how fresh the list is
    if (!force && prev && Math.abs(start - prev.lastChecked) < SKIP_UNDER_MS) return 'skipped';
    const mine = await addresses();
    live();
    const since = (prev && prev.since) || iso(siteNow() - LOOK_BACK_MS);
    const { delta, expiredCounting } = await readDelta(prev, since);
    live();
    // taken here: after an answer, which put right a clock that was off, and before Sent Items is read, so an answer that
    // goes meanwhile is read next time
    const until = checkedUntil(prev, siteNow), sentUntil = siteNow();

    const stored = new Map(store.emails().map((r) => [r.id, r]));
    const put = (r) => { live(); store.put(r); };
    const toGone = (r) => put(Object.assign({}, r, { state: 'gone' }));

    // An expired link: the counting emails the fresh read doesn't report have left the Inbox.
    if (expiredCounting) {
      const reported = new Set(delta.changed.map((m) => m.id));
      for (const r of expiredCounting) if (!reported.has(r.id)) { toGone(r); stored.set(r.id, Object.assign({}, r, { state: 'gone' })); }
    }
    for (const id of delta.removed) {
      const r = stored.get(id);
      if (r && r.state === 'counting') { toGone(r); stored.set(id, Object.assign({}, r, { state: 'gone' })); }
    }

    // Emails that start counting in this check: judged, but kept only once Sent Items says he hasn't answered. Each
    // with its message, and the rule and mark its record is to carry.
    const rules = store.rules().list;
    const starting = new Map();
    for (const m of delta.changed) {
      if (starting.has(m.id)) continue;
      if (time(m.receivedDateTime) < time(since)) continue;
      const r = stored.get(m.id);
      if (r && r.state !== 'gone') continue;
      const as = await judge(m, mine, rules);
      live();
      if (as) starting.set(m.id, { m, as });
    }

    // Sent Items, read at most once: from the last check, or, when it isn't known how long ago that was, from the arrival
    // of each email that counts; and from the arrival of one starting to count.
    const counting = [...stored.values()].filter((r) => r.state === 'counting');
    let sent = [];
    if (counting.length || starting.size) {
      const reads = until != null ? [until - SENT_OVERLAP_MS] : counting.map((r) => time(r.receivedDateTime));
      for (const { m } of starting.values()) reads.push(time(m.receivedDateTime));
      sent = await mail.sentSince(iso(Math.min(...reads)));
      live();
    }

    const answeredAfter = (conversationId, receivedDateTime) =>
      sent.some((s) => s.conversationId === conversationId && time(s.sentDateTime) > time(receivedDateTime));
    for (const r of counting) if (answeredAfter(r.conversationId, r.receivedDateTime)) put(Object.assign({}, r, { state: 'answered' }));
    for (const { m, as } of starting.values()) {
      if (!answeredAfter(m.conversationId, m.receivedDateTime)) put(Object.assign(recordOf(m, 'counting', hide), as));
    }

    live();
    store.prune();
    live();
    store.setCheck({ since, deltaLink: delta.deltaLink, lastChecked: start, sentUntil });
    return 'checked';
  }

  return { check };
}

module.exports = { createChecker, recordOf, checkedUntil, SENT_OVERLAP_MS, LOOK_BACK_MS };
