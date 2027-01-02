'use strict';
// The to-do list in a window (note 290): what the side bar is told of it, the changes that it asks for, the alerts that
// ring, and the words that wait to be read for a time. Each window of the user has one, and they share the list's file
// (todoList.js): each counts for itself what rings, and words typed in one are read there, or in another after a while.
const TodoList = require('./todoList');
const TodoTime = require('./todoTime');

const MIN = 60000;
const LOOK_MS = MIN;                                     // the longest wait for an alert, as a computer that sleeps stops a longer one; and after a look that failed
const ELSEWHERE_MS = MIN;                                // another window's words are left to it this long, and up to as long again
const AGAIN_MS = [1, 5, 15, 60].map((min) => min * MIN);   // after runs that failed, one after the other; the last from then on

const soon = (ms, go) => { const timer = setTimeout(go, ms); timer.unref?.(); return () => clearTimeout(timer); };

/**
 * @param dir the list's folder. isOn() whether to-dos are read and alert. zone() the user's time zone, null until a page
 *   of this window has said it. ask(question) the small model's answer, { ok, out, why }. tell(message) to the side bar's
 *   page. badge(n) how many alerts ring. copy(text) to the clipboard. warn(text) to the user. log(line) never a to-do's
 *   words. wait(ms, go) → () => void, which calls it off.
 */
function createTodos({ dir, isOn, zone, ask, tell, badge, copy, warn, log, now = Date.now, random = Math.random, wait = soon }) {
  const none = () => {};
  let stopAlert = none, stopReading = none, isReading = false, isClosed = false, cannotTake = false;
  let fails = 0, notBefore = 0, why = '';   // runs in a row that failed, from when the next may go, and why the last did
  // the words that wait, each by its id and its time: from when this window may read them, and when it last failed
  const waiting = new Map();
  const keyOf = (one) => `${one.id} ${one.typed.at}`, nameOf = (one) => `To-do ${one.id.slice(0, 8)}`;

  /** The list as its file has it now, told to the page; `more`: how what it asked went. And the waits that it needs. */
  function show(more = {}) {
    if (isClosed) return;
    takeNew();
    let items = [], error = '';
    try { items = TodoList.read(dir); } catch (e) { error = `The to-do list could not be read. ${e.message}`; }
    const on = isOn(), at = now(), shown = items.map((one) => (on && TodoList.rings(one, at) ? { ...one, rings: true } : one));
    badge(shown.filter((one) => one.rings).length);
    tell({ type: 'todo', items: shown, error, ...(!on && { alerts: false }), ...(why && shown.some((one) => one.typed) && { why }), ...more });
    const dues = on ? items.filter(({ alert }) => alert && !alert.off && !alert.seen && alert.due > at).map(({ alert }) => alert.due) : [];
    if (error || cannotTake) dues.push(at + LOOK_MS);   // looked at again by itself: nobody may say that the file is well again
    waitForAlert(Math.min(...dues));
    waitToRead(on ? items.filter((one) => one.typed) : []);
  }
  /**
   * Puts what agents left for the list on it, as the user asked them to (skills/agentic-works-todo): each is read as if it
   * was typed here when its file was written. Until a page has said where the user is, and while it can't be put there, it
   * stays in their folder, for the next look.
   */
  function takeNew() {
    const there = zone(), could = !cannotTake; let taken = [];
    if (there === null) return;
    try { taken = TodoList.takeNew(dir, isOn() ? there : undefined, now()); cannotTake = false; } catch (e) {
      cannotTake = true; if (could) warn(`what agents left for the to-do list could not be put on it: ${e.message}`);
    }
    if (taken.length) { log(`To-dos: ${taken.length} that agents left for the list`); readNext(taken); }
  }
  function waitForAlert(due) {
    stopAlert(); stopAlert = none;
    if (due < Infinity) stopAlert = wait(Math.min(due - now(), LOOK_MS), () => (due <= now() ? show() : waitForAlert(due)));
  }

  // ---- the words that wait to be read, one after the other
  /** `items` came by this window: those that wait are read here at once, whatever failed before. */
  function readNext(items) {
    for (const one of items) if (one.typed && !waiting.has(keyOf(one))) waiting.set(keyOf(one), { from: 0, failed: 0 });
    fails = 0; notBefore = 0;
  }
  function waitToRead(items) {
    stopReading(); stopReading = none;
    for (const key of waiting.keys()) if (!items.some((one) => keyOf(one) === key)) waiting.delete(key);
    for (const one of items) if (!waiting.has(keyOf(one))) waiting.set(keyOf(one), { from: now() + ELSEWHERE_MS * (1 + random()), failed: 0 });
    if (isReading || !items.length) return;
    const from = Math.max(notBefore, Math.min(...items.map((one) => waiting.get(keyOf(one)).from)));
    if (from > now()) { stopReading = wait(from - now(), () => show()); return; }
    // one that hasn't failed, else the one that failed first
    const may = items.filter((one) => waiting.get(keyOf(one)).from <= now());
    readOne(may.sort((a, b) => waiting.get(keyOf(a)).failed - waiting.get(keyOf(b)).failed)[0]);
  }
  /** Has one read, and shows what came of it, which sees to the next. It never throws. */
  async function readOne(one) {
    isReading = true;
    await readNow(one);
    isReading = false;
    show();
  }
  /**
   * After a run that failed, none goes for a while: the account or the network may be behind it. An answer that can't
   * be kept is one that failed too: asked for again at once, it would be asked for without end.
   */
  async function readNow(one) {
    const key = keyOf(one), isOver = () => isClosed || !isOn();
    try {
      const got = await ask(TodoTime.question(one.text, one.typed));
      if (isOver()) return;   // not taken, and no failure
      if (!got.ok) throw new Error(got.why);
      const { alert, none: noAlert } = TodoTime.answered(got.out, one.text, one.typed);
      if (TodoList.change(dir, { do: 'read', id: one.id, text: one.text, typed: one.typed, alert }, now())) log(`${nameOf(one)}: ${alert ? `alerts on ${shownAt(alert.due, one.typed.zone)}` : `no alert: ${noAlert}`}`);
      waiting.delete(key); fails = 0; why = '';
    } catch (e) {
      if (isOver()) return;
      why = String((e && e.message) || e); notBefore = now() + AGAIN_MS[Math.min(fails++, AGAIN_MS.length - 1)];
      waiting.set(key, { from: 0, failed: now() });
      log(`${nameOf(one)}: not read for a time: ${why}`);
    }
  }
  /** A moment as the log has it: "2027-01-01 at 22:04 (America/Los_Angeles)". */
  function shownAt(ms, zone) {
    const { y, m, d, h, min } = TodoTime.wall(ms, zone), two = (n) => String(n).padStart(2, '0');
    return `${y}-${two(m)}-${two(d)} at ${two(h)}:${two(min)} (${TodoTime.zoneOf(zone)})`;
  }

  /** What the page asks: a change of the list, or a to-do's words on the clipboard, which marks it as copied. */
  async function asked(msg) {
    const more = {}, text = typeof msg.text === 'string' ? msg.text : '', isNew = msg.do === 'add' || msg.do === 'edit';
    let failed = text ? `the to-do "${text}" could not be saved` : 'the to-do list could not be changed';
    try {
      if (msg.do === 'edit' && !TodoList.read(dir).some((x) => x.id === msg.id)) throw new Error('it was removed in another window');
      if (msg.do === 'copy') {
        const one = TodoList.read(dir).find((x) => x.id === msg.id);
        if (one) {
          failed = 'the to-do could not be copied'; await copy(one.alert && isOn() ? TodoTime.withoutTime(one.text, one.alert.said) : one.text); more.copied = one.id;
          failed = 'the to-do was copied, but could not be marked as copied'; TodoList.change(dir, { do: 'copied', id: one.id }, now());
        }
      } else if (isNew) typedHere(msg);
      else TodoList.change(dir, msg, now());
    } catch (e) {
      warn(`${failed}: ${String((e && e.message) || e)}`);
      more.failed = true; if (text) more.back = text;
    }
    show(more);
  }
  /** Words typed in this window: kept with when and where that was. */
  function typedHere(msg) {
    const at = now(), typed = isOn() ? { at, zone: typeof msg.zone === 'string' ? msg.zone : '' } : undefined;
    if (TodoList.change(dir, { ...msg, typed }, at)) readNext(TodoList.read(dir).filter((one) => one.typed && one.typed.at === at));
  }
  /** One that was offered under an answer, { text, alert } (chatOffer.js). Throws where it can't be kept. */
  function add(todo) { TodoList.change(dir, { do: 'add', ...todo }, now()); show(); }

  return { show, asked, add, close() { isClosed = true; stopAlert(); stopReading(); } };
}

module.exports = { createTodos };
