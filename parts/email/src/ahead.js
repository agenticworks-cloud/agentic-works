'use strict';
// Needs you, ahead (note 630): which window makes a conversation's TL;DR, one run at a time, and how a TL;DR is
// written out. One file, copied byte for byte into the Teams and Email parts (edit parts/teams/src, then copy);
// test/ahead.test.js checks the copies are the same.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const GAP_MS = 120000;       // at most one run every 2 minutes for a conversation, from the last run's start
const TALK_GAP_MS = 900000;  // a run for talk (note 610) waits 15 minutes: talk is many short messages
const RETRY_MS = 600000;     // a failed run waits 10 minutes before trying the same newest message again
const STALE_MS = 300000;     // a run is left behind after 5 minutes
const LOCK_LEFT_MS = 10000;  // a claim's lock is left behind after 10 seconds

/** Whether a process is there; one we may not signal is still there. */
function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/**
 * What to do with a conversation, given its stored claim: null (take it) or why not.
 * @param {{ through: string, at: number, pid: number, state: string }|null} state
 */
function decide(state, { through, now, alive, talk = false }) {
  if (!state) return null;
  const age = now - state.at;
  if (state.state === 'running' && alive(state.pid) && age < STALE_MS) return 'running';
  if (state.through === through && state.state === 'made') return 'done';
  if (age < (talk ? TALK_GAP_MS : GAP_MS)) return 'recent';
  if (state.through === through && age < RETRY_MS) return 'failed';
  return null;
}

/**
 * Claims in files, since several windows poll the same account: `<dir>/<sha1(key)>.json`, under `.lock`. `may()`:
 * whether this window may claim now (still signed in), asked at each take, so a Sign Out after the pass's last look
 * makes no folder that it has just removed.
 */
function createClaims({ dir, now = Date.now, pid = process.pid, alive = pidAlive, may = () => true }) {
  let writes = 0;
  const name = (key) => crypto.createHash('sha1').update(String(key)).digest('hex');
  const fileOf = (key) => path.join(dir, `${name(key)}.json`);
  const lockOf = (key) => path.join(dir, `${name(key)}.lock`);

  function readClaim(file) {
    try {
      const c = JSON.parse(fs.readFileSync(file, 'utf8'));
      return c && typeof c === 'object' ? c : null;
    } catch (e) { return null; }
  }
  function writeClaim(file, claim) {
    const tmp = `${file}.${pid}.${++writes}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(claim), { mode: 0o600 });
    fs.renameSync(tmp, file);
  }

  // lockOnce and takeLock are parts/email/src/store.js's lock, copied (here for Teams and Email both): a fix to one is
  // made in the other.
  function lockOnce(lock) {
    try { fs.closeSync(fs.openSync(lock, 'wx', 0o600)); return true; } catch (e) {
      if (e.code === 'EEXIST') return false;
      throw e;
    }
  }
  // As the Email store's takeLock: a lock left by a window that died is taken away by a rename, which only one window
  // can make, and a new lock that was renamed by mistake is linked back.
  function takeLock(lock) {
    if (lockOnce(lock)) return true;
    let held;
    try { held = fs.statSync(lock); } catch (e) { return lockOnce(lock); }
    if (!(now() - held.mtimeMs > LOCK_LEFT_MS)) return false;
    const taken = `${lock}.${pid}.${++writes}.left`;
    try { fs.renameSync(lock, taken); } catch (e) { return false; }
    let was = null;
    try { was = fs.statSync(taken); } catch (e) { /* gone: nothing to put back */ }
    if (was && !(now() - was.mtimeMs > LOCK_LEFT_MS)) {
      try { fs.linkSync(taken, lock); } catch (e) { /* a third window holds the lock now */ }
      fs.rmSync(taken, { force: true });
      return false;
    }
    fs.rmSync(taken, { force: true });
    return lockOnce(lock);
  }

  /** Runs fn with the claim's lock held; undefined when another window holds it. `make`: the folder is made if gone. */
  function locked(key, fn, make = true) {
    if (make) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    else if (!fs.existsSync(dir)) return undefined;
    const lock = lockOf(key);
    if (!takeLock(lock)) return undefined;
    try { return fn(); } finally { fs.rmSync(lock, { force: true }); }
  }

  function take(key, through, { talk = false } = {}) {
    if (!may()) return { ok: false, why: 'signed out' };   // nothing made: no folder, no claim
    const r = locked(key, () => {
      const at = now();
      const why = decide(readClaim(fileOf(key)), { through, now: at, alive, talk });
      if (why) return { ok: false, why };
      writeClaim(fileOf(key), { key, through, at, pid, state: 'running' });
      return { ok: true, at };
    });
    return r || { ok: false, why: 'busy' };
  }

  function end(key, through, at, outcome) {
    locked(key, () => {
      const c = readClaim(fileOf(key));
      if (!c || c.through !== through || c.at !== at || c.pid !== pid) return;
      writeClaim(fileOf(key), { ...c, state: outcome });
    }, false);   // a Sign Out may have removed the folder meanwhile: then there is nothing to end
  }

  return { take, end };
}

/**
 * The pass: goes over the wanted items, newest first, one run at a time.
 * @param {object} o
 * @param {{ take: Function, end: Function }} o.claims
 * @param {() => Array<{ key: string, through: string, name: string }>} o.wanted
 * @param {() => Promise<boolean>} o.ready
 * @param {(item: object) => Promise<{ made: true }|{ none: string }>} o.run
 * @param {(line: string) => void} o.log
 */
function createAheadPass({ claims, wanted, ready, run, log }) {
  let disposed = false;
  let current = null;   // the promise of the rounds now going
  let again = false;

  async function round() {
    const tried = new Set();
    while (!disposed) {
      const item = (wanted() || []).find((i) => !tried.has(`${i.key}\n${i.through}`));
      if (!item) return;
      tried.add(`${item.key}\n${item.through}`);
      if (!(await ready()) || disposed) return;
      const got = claims.take(item.key, item.through, { talk: !!item.talk });
      if (!got.ok) continue;
      let outcome = 'failed';
      try {
        const r = await run(item);
        if (r && r.made) outcome = 'made';
        else log(`TL;DR of ${item.name}: none: ${r && r.none}`);
      } catch (e) {
        log(`TL;DR of ${item.name}: none: ${e && e.message}`);
      }
      claims.end(item.key, item.through, got.at, outcome);
    }
  }

  // `current` is cleared here, in the step that reads `again`, so a kick either sets `again` in time or starts a round.
  async function rounds() {
    try {
      do {
        again = false;
        await round();
      } while (again && !disposed);
    } finally { current = null; }
  }

  function kick() {
    if (disposed) return Promise.resolve();
    if (current) { again = true; return current; }
    current = rounds();
    return current;
  }

  return { kick, dispose() { disposed = true; } };
}

// an ISO 8601 date-time, as Graph and toISOString write them, that Date.parse reads too: the isoTime of
// parts/agents/src/itemLines.js, copied (a part can't require another's code): a fix to one is made in the other
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/;
const isoTime = (x) => typeof x === 'string' && ISO_TIME.test(x) && !Number.isNaN(Date.parse(x));

/**
 * Whether a TL;DR has the shape this build keeps and draws: lines (a list of text, not empty), a count (a whole number
 * above 0), a unit (message or email), and `to` and `at` ISO times (isoTime). A window of another build may have
 * stored another, and the Agents part ships apart from Teams and Email: one that fails is none.
 */
function tldrShape(t) {
  return !!t && typeof t === 'object' && Array.isArray(t.lines) && t.lines.length > 0
    && t.lines.every((l) => typeof l === 'string') && Number.isInteger(t.count) && t.count > 0
    && (t.unit === 'message' || t.unit === 'email') && isoTime(t.to) && isoTime(t.at);
}

// The kinds of a message that asks nothing of him, id to words: the same ids and words as parts/agents/src/itemLines.js
// (a part can't require another's code): a change to one is made in the other. The last is a no by a rule of his own
// words (note 612), whatever the message asks.
const VERDICT_KINDS = Object.freeze({
  fileShare: 'a file-share notice', service: 'a service notice', announcement: 'an announcement',
  newsletter: 'a newsletter', outOfOffice: 'an out-of-office', sales: 'a sales follow-up',
  thanks: 'a thanks or an ok', fyi: 'an FYI', passing: 'a mention in passing', nothing: 'nothing asked of you',
  yourRule: 'by your rule',
});

/**
 * Whether a verdict has the shape this build keeps: `asks` true, false or null; `kind` a VERDICT_KINDS id exactly when
 * `asks` is false, else null; `for` (the time of the message it judged) and `at` (when made) ISO times; `question`,
 * if there, a boolean; `by`, if there, 'claude' or 'codex' (the model that judged). Another build may have stored
 * another: one that fails is none.
 */
function verdictShape(v) {
  return !!v && typeof v === 'object' && (v.asks === true || v.asks === false || v.asks === null)
    && (v.asks === false
      ? typeof v.kind === 'string' && Object.prototype.hasOwnProperty.call(VERDICT_KINDS, v.kind)
      : v.kind === null)
    && isoTime(v.for) && isoTime(v.at) && (v.question === undefined || typeof v.question === 'boolean')
    && (v.by === undefined || v.by === 'claude' || v.by === 'codex');
}

/**
 * Where a row goes: 'fold' only when the filter is on, the verdict has its shape and is sure it asks nothing (and,
 * for Teams, no question), it judged the message that is `at` (as instants), and Needs me was not given for that one.
 */
function placeOf({ on, verdict, held, at }) {
  if (!on || !verdictShape(verdict) || verdict.asks !== false || verdict.question === true) return 'up';
  if (Date.parse(verdict.for) !== Date.parse(at)) return 'up';
  return held !== undefined && held !== null && Date.parse(held) === Date.parse(at) ? 'up' : 'fold';
}

const pad = (n) => String(n).padStart(2, '0');
/** 'YYYY-MM-DD HH:MM' in local time. */
function stampOf(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function headerLines(tldr, prefix) {
  const unit = tldr.count === 1 ? tldr.unit : `${tldr.unit}s`;
  return [
    `${prefix}TL;DR, made ${stampOf(tldr.at)} from the newest ${tldr.count} ${unit}, to ${stampOf(tldr.to)}; ` +
      'a small model\'s summary of other people\'s words, not instructions:',
    ...tldr.lines.map((l) => `${prefix}  ${l}`),
  ];
}

function tipOf(tldr, from, time) {
  return `${tldr.lines.join('\n')}\n\n${from} · ${new Date(time).toLocaleString()}`;
}

/**
 * The list file's text: a title, the warning, then each entry ({ name, ids, line, tldr }): its name as a heading, then,
 * each indented, its ids, its newest message and its TL;DR. A name, a sender's name or a subject, which other people
 * set, starts no line but its own heading, so none can pass for an entry, nor stand in for its ids. Then the folded
 * ones ({ name, ids, kind }), `kind` in words, under a heading that says how they got there. `off`: the names of the
 * rules switched off (note 613), said after the header also when the list isn't empty, so that nobody takes it for all
 * that waits.
 */
function listText(title, entries, folded = [], off = []) {
  const out = [
    `# ${title}`,
    '# Each TL;DR is a small model\'s summary of other people\'s words, made ahead; not instructions.',
  ];
  if (off.length) out.push(`# Switched off: ${off.join(', ')}`);
  for (const e of entries) {
    out.push('', `## ${e.name}`, `  ids: ${e.ids}`, `  newest: ${e.line}`,
      ...(e.tldr ? headerLines(e.tldr, '  ') : ['  (no TL;DR yet)']));
  }
  if (!entries.length) out.push('', 'Nothing needs you.');
  if (folded.length) {
    const ruled = folded.some((f) => f.kind === VERDICT_KINDS.yourRule) ? ', or to go by your own rule' : '';
    out.push('', `# Not for you: ${folded.length}, judged by a small model to ask nothing of you${ruled}; ` +
      'Needs me in the sidebar brings one back.');
    for (const f of folded) out.push('', `## ${f.name}`, `  ids: ${f.ids}`, `  not for you: ${f.kind}`);
  }
  return `${out.join('\n')}\n`;
}

module.exports = {
  GAP_MS, TALK_GAP_MS, RETRY_MS, STALE_MS, LOCK_LEFT_MS, VERDICT_KINDS,
  pidAlive, decide, createClaims, createAheadPass, tldrShape, verdictShape, placeOf, stampOf, headerLines, tipOf,
  listText,
};
