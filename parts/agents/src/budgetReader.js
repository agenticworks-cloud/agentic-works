'use strict';
// When the gateway budget is read: one reader per window, for the window's tabs on the company's gateway. It runs the
// budget command through `run`: unattended ('read') when a tab comes into view with a reading over a minute old, 20
// seconds after a turn ends, every 5 minutes while one is in view, and at once on the refresh button and after Get a
// key; with a window ('signIn') only when the person clicks sign in. One run at a time and none while Get a key runs;
// unattended runs at least 30 seconds apart, 1, 2, 5, then 10 minutes after failures, and, while a sign-in is needed,
// only when a tab comes into view, 5 minutes apart. The last reading is kept in global state, so a new window shows it
// at once. (Design: docs/notes/231-profiles.gateway-budget.md, "When it reads".)
const { maskReason } = require('./keyCommand');

const FRESH_MS = 60000;                              // a tab coming into view reads when the reading is older than this
const AFTER_TURN_MS = 20000;                         // a turn's end reads this much later; turns ending meanwhile share it
const POLL_MS = 300000;                              // while a tab is in view, a read this long after the last run started
const FLOOR_MS = 30000;                              // unattended runs start at least this far apart
const BACKOFF_MS = [60000, 120000, 300000, 600000];  // the wait after the 1st, 2nd, 3rd, and 4th or later failure in a row
const SIGN_IN_GAP_MS = 300000;                       // while a sign-in is needed, unattended runs start this far apart
const TICK_MS = 60000;                               // onChange this often while active, so the ages and italics keep up
const STORE_KEY = 'agents.gatewayBudget';            // global state: { reading, readAt }
const KEY_RUNNING = "Get a key is running; sign in when it's done";
const NO_RESULT = 'the budget command gave no result';

/** The wishes for an unattended read: a tab came into view, a turn ended (due then), the refresh button or Get a key. */
const noWants = () => ({ view: false, turnAt: null, refresh: false });
/** A BudgetResult as budgetCommand.js gives one. */
const isResult = (r) => !!r && typeof r === 'object' && (r.ok === true ? !!r.reading && typeof r.reading === 'object'
  : r.ok === false && ['signIn', 'timeout', 'cancelled', 'failed'].includes(r.kind) && typeof r.reason === 'string');
/** An error as a reason: one line, masked as a helper's is, without a trailing period. */
const reasonOf = (e) => maskReason((e && e.message) || String(e)).replace(/\.+$/, '');
const unref = (t) => { if (t && typeof t.unref === 'function') t.unref(); return t; };

class BudgetReader {
  /**
   * @param {object} o
   * @param {(mode: 'read'|'signIn', o: { signal: AbortSignal, onProgress: (line: string) => void }) => Promise<object>} o.run
   *   runs the budget command once and resolves its BudgetResult (budgetCommand.js)
   * @param {{ get: (key: string) => any, update: (key: string, value: any) => any }} o.store  VS Code's globalState
   * @param {() => void} [o.onChange]  state() changed, or a minute went by while active
   * @param {() => number} [o.now]
   * @param {Function} [o.setTimeout] the global one unless given (a test's clock)
   * @param {Function} [o.clearTimeout] the global one unless given
   * @param {(line: string) => void} [o.log]  the reader's own trouble only: never figures, never the helper's output
   */
  constructor({ run, store, onChange, now = Date.now, setTimeout: setTimer = setTimeout, clearTimeout: clearTimer = clearTimeout, log }) {
    this.run = run;
    this.store = store;
    this.onChange = onChange || (() => {});
    this.now = now;
    this.log = (line) => { try { if (log) log(line); } catch (_) { /* nowhere left to tell */ } };
    this.after = (ms, fn) => unref(setTimer(fn, ms));
    this.cancel = (timer) => clearTimer(timer);
    this.s = { reading: null, readAt: null, failure: null, signIn: 'none', signInEnd: null, progress: '' };   // what state() gives
    const kept = store.get(STORE_KEY);
    if (kept && kept.reading && typeof kept.readAt === 'number') Object.assign(this.s, { reading: kept.reading, readAt: kept.readAt });
    this.active = false;          // a gateway tab is open
    this.inView = false;          // one is in view, and its window has focus
    this.want = noWants();
    this.going = null;            // the run going: { mode, abort, thenSignIn } (thenSignIn: what runs the person's sign-in, which waits for this read)
    this.lastStart = null;        // when the last run started
    this.failures = 0;            // failed reads in a row, the latest s.failure (both change only in finished())
    this.keyRun = false;          // Get a key is running
    this.keyStopped = false;      // and it stopped a read
    this.signInFrom = 'none';     // the sign-in state the person's sign-in started from: a stopped one goes back to it
    this.wake = null;             // the timer for the next unattended read
    this.tick = null;             // the timer for the next onChange while active
    this.disposed = false;
  }

  get signingIn() { return this.s.signIn === 'running'; }

  /** The BudgetState budget.js draws. */
  state() { return { ...this.s }; }

  /** The window's gateway tabs: `active` while one is open, `inView` while one is in view and its window has focus. */
  update({ active, inView }) {
    if (this.disposed) return;
    const wasActive = this.active, wasInView = this.inView;
    this.active = !!active;
    this.inView = this.active && !!inView;
    if (!this.active) {
      this.want = noWants();
      this.stopTimer('wake'); this.stopTimer('tick');
      // a sign-in waiting for a read to stop doesn't start; one already running finishes
      if (this.going && this.going.thenSignIn) {
        this.going.thenSignIn = null;
        if (this.apply({ signIn: this.signInFrom, progress: '' })) this.changed();
      }
      return;
    }
    if (!wasActive) this.ticking();
    const old = this.s.readAt == null || this.now() - this.s.readAt > FRESH_MS;
    if ((!wasActive || (this.inView && !wasInView)) && (old || this.s.signIn === 'needed')) this.want.view = true;
    this.schedule();
  }

  /** A tab's Claude ended a turn through the gateway: a read 20 seconds after the first turn's end not yet read. */
  turnEnded() {
    if (this.disposed || !this.active || this.s.signIn === 'needed' || this.want.turnAt != null) return;
    this.want.turnAt = this.now() + AFTER_TURN_MS;
    this.schedule();
  }

  /** The refresh button: a read at once, past the floor, the waits and the sign-in gate. */
  refresh() {
    if (this.disposed || !this.active) return;
    this.want.refresh = true;
    this.schedule();
  }

  /**
   * The person clicked sign in: a read going is stopped, and the sign-in runs once it has ended. `run` runs it where
   * this window's own command doesn't: a click in another window signs in there (note 225).
   */
  signIn(run = this.run) {
    if (this.disposed || !this.active || this.signingIn) return;
    if (this.keyRun) {
      if (this.apply({ signInEnd: { kind: 'failed', reason: KEY_RUNNING } })) this.changed();
      return;
    }
    this.signInFrom = this.s.signIn;
    const changed = this.apply({ signIn: 'running', progress: '' });
    if (this.going) { this.going.thenSignIn = run; this.going.abort.abort(); }
    else this.start('signIn', run);
    if (changed) this.changed();
  }

  /** Get a key started: a read going is stopped, and nothing starts until it ends. */
  keyRunStarted() {
    if (this.disposed) return;
    this.keyRun = true;
    if (this.going && this.going.mode === 'read') { this.going.abort.abort(); this.keyStopped = true; }
    this.schedule();
  }

  /**
   * Get a key ended: a read at once, as a refresh, if it got a key or stopped a read (a refresh meanwhile is one). The
   * line saying it runs goes: 231 gives it only while Get a key runs.
   */
  keyRunEnded(ok) {
    if (this.disposed) return;
    if ((ok || this.keyStopped) && this.active) this.want.refresh = true;
    this.keyRun = false;
    this.keyStopped = false;
    const changed = !!this.s.signInEnd && this.s.signInEnd.reason === KEY_RUNNING && this.apply({ signInEnd: null });
    this.schedule();
    if (changed) this.changed();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stopTimer('wake'); this.stopTimer('tick');
    if (this.going) this.going.abort.abort();
  }

  /** Start an unattended read if one is wanted and may start now; otherwise set the timer for when one may. */
  schedule() {
    this.stopTimer('wake');
    if (this.disposed || !this.active) return;
    // while a sign-in is needed, only a tab coming into view reads, at that moment: one that can't start then (a run or
    // Get a key going, the floor, a wait, the 5 minutes) is dropped, not held for later; turn-end and poll wants are
    // dropped too. A refresh waits.
    const needed = this.s.signIn === 'needed';
    if (this.going || this.keyRun) {
      if (needed) this.want = { ...noWants(), refresh: this.want.refresh };
      return;
    }
    const now = this.now(), w = this.want;
    if (w.refresh) return this.start('read');
    let notBefore = this.lastStart == null ? -Infinity : this.lastStart + FLOOR_MS;
    if (this.failures) notBefore = Math.max(notBefore, this.s.failure.at + BACKOFF_MS[Math.min(this.failures, BACKOFF_MS.length) - 1]);
    if (needed) {
      const gap = this.lastStart == null ? -Infinity : this.lastStart + SIGN_IN_GAP_MS;
      if (w.view && now >= Math.max(notBefore, gap)) return this.start('read');
      this.want = noWants();
      return;
    }
    const pollFrom = this.lastStart != null ? this.lastStart : this.s.readAt;
    const due = Math.min(w.view ? now : Infinity, w.turnAt != null ? w.turnAt : Infinity, this.inView && pollFrom != null ? pollFrom + POLL_MS : Infinity);
    if (due === Infinity) return;
    const at = Math.max(due, notBefore);
    if (at <= now) return this.start('read');
    this.wake = this.after(at - now, () => { this.wake = null; this.schedule(); });
  }

  /** Run the command, or `run` in its place; the run serves every want made before it. */
  start(mode, run = this.run) {
    this.stopTimer('wake');
    const abort = new AbortController(), cur = { mode, abort };
    this.going = cur;
    this.lastStart = this.now();
    this.want = noWants();
    const onProgress = (line) => {
      if (mode !== 'signIn' || this.going !== cur || this.disposed) return;   // a read's progress lines are ignored
      this.s.progress = line;
      this.changed();
    };
    new Promise((resolve) => resolve(run(mode, { signal: abort.signal, onProgress })))
      .catch((e) => {
        const reason = reasonOf(e);
        this.log(`gateway budget: the ${mode} run threw: ${reason}`);
        return { ok: false, kind: 'failed', reason };
      })
      .then((r) => this.finished(cur, r))
      .catch((e) => this.log(`gateway budget: after the ${mode} run: ${reasonOf(e)}`));
  }

  /**
   * A run's result: what it changes, then the next run, whatever happens. The next run starts before anyone is told,
   * so an onChange that calls back in finds it going.
   */
  finished(cur, result) {
    if (this.disposed) return;
    this.going = null;
    const asked = cur.thenSignIn;   // the person clicked sign in while this read went
    let changed = false;
    try {
      let r = result;
      if (!isResult(r)) {
        this.log(`gateway budget: the ${cur.mode} run gave no result`);
        r = { ok: false, kind: 'failed', reason: NO_RESULT };
      }
      const at = this.now(), signIn = cur.mode === 'signIn';
      const was = asked ? this.signInFrom : this.s.signIn;   // the sign-in state this result applies to
      const patch = {};
      if (r.ok) {
        Object.assign(patch, { reading: r.reading, readAt: at, failure: null, signInEnd: null, signIn: 'none' });
        this.failures = 0;
        this.keep(r.reading, at);
      } else if (r.kind === 'cancelled') {
        if (signIn) patch.signIn = this.signInFrom;   // nothing changes
      } else if (signIn) {
        Object.assign(patch, { signIn: 'needed', signInEnd: { kind: r.kind, reason: r.reason } });
      } else if (r.kind === 'signIn') {
        patch.signIn = 'needed';
      } else {
        patch.failure = { reason: r.reason, at };
        if (was === 'needed') patch.signInEnd = null;   // the hover's reason is the latest one
        this.failures++;
      }
      if (signIn) patch.progress = '';
      // the sign-in waiting for this read still starts: what the read said is where that sign-in goes back to if stopped
      if (asked && 'signIn' in patch) { this.signInFrom = patch.signIn; delete patch.signIn; }
      changed = this.apply(patch);
    } finally {
      if (asked) this.start('signIn', asked);
      else this.schedule();
      if (changed) this.changed();
    }
  }

  /** Change the state; true when anything in it changed (the caller tells onChange, after starting any run). */
  apply(patch) {
    let changed = false;
    for (const k of Object.keys(patch)) if (this.s[k] !== patch[k]) { this.s[k] = patch[k]; changed = true; }
    return changed;
  }

  changed() {
    if (this.disposed) return;
    try { this.onChange(); } catch (e) { this.log(`gateway budget: onChange threw: ${reasonOf(e)}`); }
  }

  /** Keep the reading in global state, for a new window or a restart. */
  keep(reading, readAt) {
    new Promise((resolve) => resolve(this.store.update(STORE_KEY, { reading, readAt })))
      .catch((e) => this.log(`gateway budget: the reading couldn't be kept: ${reasonOf(e)}`));
  }

  ticking() {
    const tick = () => { this.tick = this.after(TICK_MS, tick); this.changed(); };
    this.tick = this.after(TICK_MS, tick);
  }

  stopTimer(name) {
    if (this[name] != null) this.cancel(this[name]);
    this[name] = null;
  }
}

module.exports = { BudgetReader, FRESH_MS, AFTER_TURN_MS, POLL_MS, FLOOR_MS, BACKOFF_MS, SIGN_IN_GAP_MS, TICK_MS, STORE_KEY };
