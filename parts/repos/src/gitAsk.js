'use strict';
// The one place git is asked about checkouts (note 101, "What git is asked"): `git status` for a checkout, at most
// AT_ONCE at a time; a listing or the focus asks nothing while the last answer is fresh; a checkout's runs are paced by
// how long its last one took, and one that hangs is stopped. Each answer, a colour map or null for a failure, goes to
// the onAnswer listeners. While inactive (the sidebar hidden) nothing is asked.
const G = require('./gitStatus.js');

const AT_ONCE = 4;              // runs at once
const FRESH_MS = 30000;         // a listing or the focus asks nothing within this of the last answer
const PACE = 10;                // a checkout's next run starts no sooner than its last one's start + PACE x its length
const STUCK_MS = 60000;         // a run not answered in this is stopped
const STUCK_WAIT_MS = 600000;   // and its checkout not asked for this long after, but on ⟳
const LOOKS = new Set(['listed', 'focus']);   // the asks a fresh answer serves, and that add nothing to a run

/** An error as its stack, or as itself. */
const traceOf = (e) => (e && e.stack) || String(e);

/**
 * The asker. `ask(root, why)`, why 'listed', 'focus', 'watch' or 'own': true when an answer for root will come.
 * `last(root)`: its last answer, null for a failure, undefined when there is none or it was forgotten. `onAnswer(fn)`:
 * fn(root, map, prev) for each answer (a stuck run gives none). `setActive(false)` asks nothing until
 * `setActive(true)`; `refresh()` (⟳) ends every wait. `log(text)` hears the bugs: a colour map that can't be made, a
 * listener that throws; never git's own failures.
 */
function createGitAsker({ run, now = Date.now, timers = { setTimeout, clearTimeout }, readSubmodules = G.readSubmodules, limit = 10000, log = () => {} }) {
  const states = new Map();     // root -> its state, kept when forgotten, for its pace
  const queue = [];             // roots waiting for a place, in the order asked
  const listeners = new Set();
  let running = 0, active = true, disposed = false;

  function stateOf(root) {
    if (!states.has(root)) {
      states.set(root, {
        known: false,      // asked about and not forgotten: in roots()
        last: undefined,   // the last answer
        at: undefined,     // when it came
        notBefore: 0,      // no run starts sooner: the pace, or the wait after a stuck run
        marked: false,     // its next listing or focus runs, however fresh its answer
        job: null,         // the run in flight
        again: false,      // one more run after it
        queued: false,     // waiting for a place
        timer: null,       // put off till notBefore
      });
    }
    return states.get(root);
  }

  function ask(root, why) {
    if (disposed) return false;
    const s = stateOf(root);
    s.known = true;
    if (!active) { s.marked = true; return false; }
    const change = !LOOKS.has(why) || s.marked;   // a marked root's listing or focus counts as a change
    if (s.job) {
      if (change || !s.job.keep) s.again = true;  // a forgotten run's answer is not kept: one more after it
      return true;
    }
    if (s.queued || s.timer) return true;
    if (!change && s.at !== undefined && now() - s.at < FRESH_MS) return false;
    schedule(root, s);
    return true;
  }

  /** Runs it now, or when its pace or stuck wait ends; either way after the roots already waiting for a place. */
  function schedule(root, s) {
    const wait = s.notBefore - now();
    if (wait > 0) s.timer = timers.setTimeout(() => { s.timer = null; enqueue(root, s); }, wait);
    else enqueue(root, s);
  }

  function enqueue(root, s) { s.queued = true; queue.push(root); pump(); }

  function pump() {
    while (running < AT_ONCE && queue.length) {
      const root = queue.shift(), s = states.get(root);
      s.queued = false;
      start(root, s);
    }
  }

  function start(root, s) {
    // paces: it sets the wait before the next run when it ends, unless ⟳ came while it ran
    const job = { stop: new AbortController(), began: now(), keep: true, paces: true, over: false, stuck: null };
    s.job = job; s.marked = false; running++;
    job.stuck = timers.setTimeout(() => stuck(root, s, job), STUCK_MS);
    answerOf(root, job.stop.signal).then((map) => answered(root, s, job, map));
  }

  /**
   * The colour map when git says 0; null when it says anything else, can't be run or is stopped, with no message (note
   * 101), and null when the map can't be made from its answer, which is a bug, so it is logged.
   */
  async function answerOf(root, signal) {
    let r;
    try { r = await run('git', G.statusArgs(root), { signal }); } catch { return null; }
    if (!r || r.code !== 0) return null;
    try {
      return G.colourMap(G.parseStatus(r.stdout), { submodules: readSubmodules(root), limit });
    } catch (e) {
      log(`git colours: could not read git's answer for ${root}: ${traceOf(e)}`);
      return null;
    }
  }

  function answered(root, s, job, map) {
    if (job.over) return;   // stopped as stuck, or the asker disposed
    end(s, job);
    const at = now();
    if (job.paces) s.notBefore = job.began + PACE * (at - job.began);
    if (job.keep) {
      const prev = s.last;
      s.last = map; s.at = at;   // before the listeners hear, so they read it; one may forget the root
      for (const { fn } of [...listeners]) {
        // one listener's throw stops neither the others nor the asker
        try { fn(root, map, prev); } catch (e) { log(`git colours: a listener failed on the answer for ${root}: ${traceOf(e)}`); }
      }
    }
    after(root, s);
  }

  function stuck(root, s, job) {
    end(s, job);
    job.stop.abort();
    if (job.paces) s.notBefore = now() + STUCK_WAIT_MS;
    after(root, s);
  }

  function end(s, job) { job.over = true; timers.clearTimeout(job.stuck); s.job = null; running--; }

  /** After a run: one more when a change came during it (unless a listener asked already), then the next waiting. */
  function after(root, s) {
    if (s.again && !s.job && !s.queued && !s.timer) schedule(root, s);
    s.again = false;
    pump();
  }

  /** Its runs not started yet are not run: put off, waiting for a place, or to follow the one in flight. */
  function drop(root, s) {
    if (s.timer) { timers.clearTimeout(s.timer); s.timer = null; }
    if (s.queued) { s.queued = false; queue.splice(queue.indexOf(root), 1); }
    s.again = false;
  }

  /** Its answer and its runs not started go; a run in flight is neither kept nor told; its pace stays. */
  function forget(root) {
    const s = states.get(root);
    if (!s) return;
    drop(root, s);
    if (s.job) s.job.keep = false;
    Object.assign(s, { known: false, last: undefined, at: undefined, marked: false });
  }

  /**
   * Inactive, nothing starts: a run in flight finishes; the rest is dropped and its root marked, so it is asked at its
   * next listing or focus.
   */
  function setActive(on) {
    active = !!on;
    if (active) return;
    for (const [root, s] of states) {
      if (s.timer || s.queued || s.again) { drop(root, s); s.marked = true; }
    }
  }

  /**
   * ⟳: every pace and stuck wait ends, the runs put off are dropped, and every root is marked. A run in flight sets no
   * wait when it ends, so the one more run ⟳'s listing makes after it starts then; the pace comes back from that run
   * on.
   */
  function refresh() {
    for (const s of states.values()) {
      s.notBefore = 0;
      if (s.timer) { timers.clearTimeout(s.timer); s.timer = null; }
      if (s.job) s.job.paces = false;
      if (s.known) s.marked = true;
    }
  }

  function dispose() {
    disposed = true;
    for (const [root, s] of states) {
      drop(root, s);
      const job = s.job;
      if (job) { end(s, job); job.stop.abort(); }
    }
    states.clear(); listeners.clear();
  }

  return {
    ask,
    last: (root) => states.get(root)?.last,
    onAnswer(fn) {
      const entry = { fn };   // an entry of its own: each dispose takes away only its own registration
      listeners.add(entry);
      return { dispose: () => { listeners.delete(entry); } };
    },
    forget, setActive, refresh,
    roots: () => [...states].filter(([, s]) => s.known).map(([root]) => root),
    dispose,
  };
}

module.exports = { createGitAsker, AT_ONCE, FRESH_MS, PACE, STUCK_MS, STUCK_WAIT_MS };
