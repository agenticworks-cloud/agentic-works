'use strict';
// The meeting reminders' host (note 313): a tick each minute (and on a change in the shared state, a calendar read, a
// window coming forward) compares the clock with the meetings held, hands each due reminder to the companion (Agentic
// Works Audio, on the laptop's side) or, without it, shows the start-time dialog itself, applies the answers, and sets
// the badge's share. No VS Code API here: the window, the companion and the dialog come in as functions.
const { SNOOZE_MS, dueReminders, pendingReminders } = require('./reminders');

const TICK_MS = 60000;
const NO_COMPANION = "Meeting reminders: no desktop notifications in this window (Agentic Works Audio isn't running on this computer)";

/** The notification's and the dialog's line. */
function textOf(r) {
  const head = r.kind === 'soon' ? `${r.title} in 5 min` : `${r.title} starts now`;
  return r.place ? `${head} · ${r.place}` : head;
}
/** The badge tooltip's line. */
const tipOf = (r) => (r.kind === 'soon' ? `${r.title} in 5 min` : `${r.title} now`);
/** k of a `…:now:k` key, else null. */
function snoozeIndex(key) {
  const m = /:now:(\d+)$/.exec(key);
  return m ? Number(m[1]) : null;
}

/**
 * @param o.store      the reminder store (reminderStore.js) of the signed-in account
 * @param o.meetings   () => the Today read's meetings, or null while none was read (loading, or none yet)
 * @param o.on         () => reminders wanted: signed in, the calendar shown and allowed, teams.calendar.remind on
 * @param o.timers     { setInterval, clearInterval }
 * @param o.focused    () => this window is in front
 * @param o.companion  { has: () => Promise<boolean>, remind(r) => Promise<{ answer }>, answers(keys, here) => Promise<{ [key]: answer }> };
 *                     r.here and here: whether this window is in front, for the dialog (the companion has only VS Code's word)
 * @param o.modal      (r) => Promise<'join'|'snooze'|'dismiss'|null>: the start-time dialog, without the companion
 * @param o.join       (id) => Promise: opens the meeting's join link
 * @param o.onBadge    (count, tooltip): the badge's share
 */
function createReminderHost({ store, meetings, on, now = Date.now, timers, focused, companion, modal, join, onBadge, log = () => {} }) {
  const sent = new Set();       // keys delivered or in flight: each at most once from this host, but for `retry`
  const inFlight = new Set();   // keys whose answer is still awaited
  // start-time keys the companion answered null (nothing shown, or closed unanswered): sent again at the next tick, so
  // the dialog comes when a window is brought forward during the meeting; the companion's claims keep the notification
  // to one (Ruling 5)
  const retry = new Set();
  let dialogOpen = false;       // this host's own dialog: one at a time
  let toldNoCompanion = false;
  let stopped = false;
  let running = null, again = false;
  let badgeKey = null;

  function badge(count, tooltip) {
    const k = count + '\n' + tooltip;
    if (k === badgeKey) return;
    badgeKey = k;
    onBadge(count, tooltip);
  }
  const listed = () => meetings() || [];

  /**
   * An answer for reminder `r`. `own`: this host's own delivery returned it, so a Join opens the link here; one folded
   * from another window only records. A meeting joined, dismissed, ended, moved or gone takes none.
   */
  async function apply(r, answer, own) {
    if (!answer || stopped) return;
    const t = now();
    if (t >= r.end) return;
    const ms = meetings();
    if (ms && !ms.some((m) => m.id === r.id && m.start === r.start)) return;
    const a = store.state().answers.get(r.id);
    const held = a && a.start === r.start ? a : null;
    if (held && (held.joined || held.dismissed)) return;
    if (answer === 'join') {
      store.answer(r.id, r.start, { joined: true });
      if (own) await join(r.id);
    } else if (answer === 'dismiss') {
      store.answer(r.id, r.start, { dismissed: true });
    } else if (answer === 'snooze') {
      if (r.kind === 'soon') {
        // "remind me when it starts": the start reminder (now:0) comes at the start
        if (!(held && held.snoozedUntil >= r.start)) store.answer(r.id, r.start, { snoozedUntil: r.start });
        return;
      }
      const k = snoozeIndex(r.key);
      if (k === null || ((held && held.snoozes) || 0) > k) return;   // applied already, here or in another window
      store.answer(r.id, r.start, { snoozedUntil: t + SNOOZE_MS, snoozes: k + 1 });
    }
  }

  /** `own`: given to this host's own delivery, not an answer the companion already held from elsewhere. */
  function answered(r, answer, own, viaCompanion) {
    inFlight.delete(r.key);
    if (stopped) return;
    // no answer changes nothing: no tick now (a re-send now would loop), the next one sends it again
    if (!answer) { if (viaCompanion && r.kind === 'now') retry.add(r.key); return; }
    Promise.resolve(apply(r, answer, own)).catch(log).then(() => tick());
  }

  /**
   * The companion answered Snooze from the notification while its dialog in this window is still up (VS Code can't
   * close it): a Join or Dismiss there later still counts while the meeting is on, a Join opening the link here, as
   * this window's own surface got it (Ruling 2). Once per meeting at a time.
   */
  const following = new Set();
  function follow(r, rem) {
    const mk = `${r.id}@${r.start}`;
    if (following.has(mk)) return;
    following.add(mk);
    Promise.resolve().then(() => companion.remind(Object.assign({}, rem, { follow: true })))
      .then((res) => {
        following.delete(mk);
        const a = res && res.answer;
        if (stopped || (a !== 'join' && a !== 'dismiss')) return;
        return Promise.resolve(apply(r, a, true)).then(() => tick());
      }, (e) => { following.delete(mk); log(e); })
      .catch(log);
  }

  function deliver(r, hasCompanion) {
    const rem = Object.assign({}, r, { text: textOf(r), here: focused() });
    if (hasCompanion) {
      sent.add(r.key); inFlight.add(r.key); retry.delete(r.key);
      Promise.resolve().then(() => companion.remind(rem))
        .then((res) => {
          answered(r, res && res.answer, !(res && res.known), true);
          if (res && res.open && !stopped) follow(r, rem);
        }, (e) => { log(e); answered(r, null, true, true); });
      return;
    }
    // no companion: the dialog at the start, in the window in front, once across windows
    if (r.kind !== 'now' || dialogOpen || !focused()) return;
    sent.add(r.key);
    if (!store.claimDialog(r.key)) return;
    dialogOpen = true; inFlight.add(r.key);
    Promise.resolve().then(() => modal(rem))
      .then((a) => { dialogOpen = false; answered(r, a, true, false); }, (e) => { dialogOpen = false; log(e); answered(r, null, true, false); });
  }

  async function hasCompanion() {
    let has = false;
    try { has = !!(await companion.has()); } catch (e) { log(e); }
    if (!has && !toldNoCompanion) { toldNoCompanion = true; log(NO_COMPANION); }
    return has;
  }

  async function once() {
    if (!on()) { badge(0, ''); return; }
    const t = now();
    const ms = meetings();
    if (ms) store.prune(ms, t);   // only a read list: a loading or failed read would drop every answer and claim
    let due = dueReminders(ms || [], t, store.state());
    // pending: due, or snoozed (its key when the snooze ends): a Join or Dismiss given during a snooze is folded in too
    const pending = pendingReminders(ms || [], t, store.state());
    const dueKeys = new Set(due.map((r) => r.key));
    for (const k of [...sent]) if (!dueKeys.has(k) && !inFlight.has(k)) { sent.delete(k); retry.delete(k); }
    if (pending.length) {
      const has = await hasCompanion();
      if (stopped || !on()) return;
      if (has) {
        // first, answers given elsewhere (another window or machine, the notification's buttons): recorded, never
        // opened here, and their keys not sent, so a Join made on the laptop doesn't open the meeting again here
        let got = {};
        try { got = (await companion.answers(pending.map((r) => r.key), focused())) || {}; } catch (e) { log(e); }
        if (stopped) return;
        for (const r of pending) if (got[r.key]) await apply(r, got[r.key], false);
        due = dueReminders(listed(), now(), store.state()).filter((r) => !got[r.key]);
      }
      for (const r of due) {
        const resend = has && retry.has(r.key) && !inFlight.has(r.key);
        if (!sent.has(r.key) || resend) deliver(r, has);
      }
    }
    if (stopped || !on()) { badge(0, ''); return; }
    // the badge stays until he joins or dismisses, or the meeting ends: a snooze keeps it
    const left = pendingReminders(listed(), now(), store.state());
    badge(left.length, left.map(tipOf).join('\n'));
  }

  /** One check now; one asked while another runs runs once after it. */
  function tick() {
    if (stopped) return Promise.resolve();
    if (running) { again = true; return running; }
    running = (async () => {
      do { again = false; try { await once(); } catch (e) { log(e); } } while (again && !stopped);
    })().finally(() => { running = null; });
    return running;
  }

  /** A Join from Today or the Calendar tab's card: the meeting's reminders end. */
  async function joined(id) {
    if (stopped) return;
    const m = listed().find((x) => x.id === id);
    if (m) store.answer(m.id, m.start, { joined: true });
    await tick();
  }

  const interval = timers.setInterval(() => { tick(); }, TICK_MS);
  const sub = store.onChange(() => { tick(); });

  function stop() {
    if (stopped) return;
    stopped = true;
    timers.clearInterval(interval);
    if (sub && sub.dispose) sub.dispose();
    badge(0, '');
  }

  return { tick, joined, stop };
}

module.exports = { createReminderHost, textOf, NO_COMPANION, TICK_MS };
