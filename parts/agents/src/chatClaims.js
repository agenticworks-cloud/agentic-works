'use strict';
// A window's claim on a conversation (note 225): a small file that says which window has it, so that two windows never
// start an agent on one. A window claims a conversation before it starts an agent on it, and holds it until the tab is
// closed; it writes its claims again every minute. A claim says when its window's process began, and counts for nothing
// once that has gone, whoever has its number by now; also when it is over 10 minutes old and of a window this one isn't
// joined to: where the system doesn't say when a process began, the number is another program's by then. A claim once
// written and then lost, to another window's or altogether (only its holder removes one), is told of and never written
// again by itself: that window may have written in the conversation.
//
// A claim that isn't there is made with 'wx', which only one window can do. One that is there is changed or removed
// only under its lock, after a second look, so that of two windows that find the same claim counting for nothing, one
// replaces it and the other then finds the new one. It is replaced whole, by a rename. The lock is <claim>.lock<n>,
// also made with 'wx' and removed by the window that made it. One left by a window that went while it had it is never
// removed, as two windows could remove it and each take the other's new lock for it: the next number is used.
//
// A claim or a lock is empty between being made and being written, and counts for nothing when it stays so for over
// 2 s: a window held up that long just there can have its claim or lock passed by.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { alive: isAlive, startOf: whenBegun } = require('./itemChats');

const UNJOINED_MS = 10 * 60 * 1000;
const WRITING_MS = 2000;            // a file that can't be read, and is this young, is being written
const LOCK_TRIES = 100;             // a millisecond apart: a lock is held for far less than that
const NOBODY = Object.freeze({ pid: 0, window: '', how: '', sid: '' });   // whose it is can't be told

const pause = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1);
const textOf = (x) => (typeof x === 'string' ? x : '');

/** What a claim or a lock holds, each field of its type; null when it isn't a whole one. */
function parse(text) {
  let x = null;
  try { x = JSON.parse(text); } catch { /* not JSON */ }
  const whole = Number.isInteger(x?.pid) && x.pid > 0 && x.pid < 2 ** 31 && Number.isFinite(x.at);
  return whole ? { pid: x.pid, start: textOf(x.start), window: textOf(x.window), how: textOf(x.how), sid: textOf(x.sid), at: x.at } : null;
}

/** What a claim's file holds: null when it is gone or holds no whole claim, undefined when it can't be read for now. */
function look(file) {
  try { return parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { return e.code === 'ENOENT' ? null : undefined; }
}

/**
 * Makes a file that isn't there: false when it is. One that can't be written is not left behind, empty; where another
 * window has passed it by meanwhile, the file there is that one's.
 */
function make(file, text) {
  let fd;
  try { fd = fs.openSync(file, 'wx'); }
  catch (e) { if (e.code === 'EEXIST') return false; throw e; }
  try { fs.writeFileSync(fd, text); }
  catch (e) {
    if (fs.statSync(file, { throwIfNoEntry: false })?.ino === fs.fstatSync(fd).ino) fs.unlinkSync(file);
    throw e;
  } finally { fs.closeSync(fd); }
  return true;
}

function createChatClaims({ dir, me, now = Date.now, alive = isAlive, startOf = whenBegun, joined = () => false, log = () => {} }) {
  // the claim's file -> { claim: {kind, id, sid}, written: its file has named this window, over: what the file of one
  // never written held as it was taken, leaving: being given back }
  const mine = new Map();
  let told = false;

  /**
   * Whose a claim or a lock is, { pid, window, how, sid }, when it counts; null when it counts for nothing; undefined
   * when there is no file. `stays(pid)`: whether it counts however old it is.
   */
  function judge(file, stays) {
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch { /* gone, or not to be read: its time tells which */ }
    const held = parse(text);
    if (!held) {
      try { return Math.abs(now() - fs.statSync(file).mtimeMs) < WRITING_MS ? NOBODY : null; } catch { return undefined; }
    }
    const { at, start, ...by } = held, begun = start && startOf(by.pid);
    if (begun && begun !== start) return null;   // that process has gone, and another has its number
    return alive(by.pid) && (now() - at <= UNJOINED_MS || stays(by.pid)) ? by : null;
  }

  const anothers = (by) => !!by && by.pid !== me.pid;
  const body = (more) => JSON.stringify({ pid: me.pid, start: startOf(me.pid), window: me.window, how: me.how, ...more, at: now() });
  const bodyOf = ({ kind, id, sid }) => body({ session: id, kind, sid });

  function cannot(e) {
    if (!told) log(`chat claims: can't write in ${dir}: ${e.code || e.message}`);
    told = true;
  }

  /** Puts a new text in a file that is there, whole or not at all. */
  function replace(file, text) {
    const next = `${file}.${me.pid}.new`;
    try { fs.writeFileSync(next, text); fs.renameSync(next, file); }
    catch (e) { fs.rmSync(next, { force: true }); throw e; }
  }

  /** Runs `change` with the claim's lock: what it returns, or undefined when the lock stays another window's. */
  function locked(file, change) {
    for (let tries = 0, n = 0; tries < LOCK_TRIES;) {
      const lock = file + '.lock' + n;
      if (make(lock, body())) {
        try { return change(); } finally { fs.unlinkSync(lock); }
      }
      // passing a lock left behind is no try, however many there are
      if (judge(lock, () => false) === null) n++; else { tries++; pause(); }
    }
    return undefined;
  }

  /**
   * Whether what `look` found leaves the claim as this window had it: it names this window, or, where this window could
   * never write it, it holds what it held then (`over`).
   */
  const had = (entry, held) => held?.pid === me.pid
    || (!!entry && !entry.written && held?.pid === entry.over?.pid && held?.at === entry.over?.at);
  /** Whether it is seen to be another's since: one that can't be read for now is not. */
  const lost = (entry, held) => held !== undefined && !had(entry, held);

  /** Makes a claim this window's if it may: { had } when it is, { by } when it is `by`'s. */
  function claim(file, text, entry) {
    fs.mkdirSync(dir, { recursive: true });
    if (make(file, text)) return { had: had(entry, null) };
    const seen = judge(file, joined);
    if (anothers(seen)) return { by: seen };
    const done = locked(file, () => {
      const was = look(file);
      const held = judge(file, joined);   // another window may have taken it since
      if (anothers(held)) return { by: held };
      // gone since this window saw it: given back, or removed by a maker whose write failed. Made, not replaced:
      // another may be making its own
      if (held === undefined) return make(file, text) ? { had: false } : { by: judge(file, joined) || NOBODY };
      replace(file, text);
      return { had: had(entry, was) };
    });
    if (done) return done;
    // the lock stays another window's. None takes a claim of this window's this young; an older one it may be taking
    const own = look(file);
    return own?.pid === me.pid && now() - own.at <= UNJOINED_MS ? { had: true } : { by: NOBODY };
  }

  const fileOf = (kind, id) => path.join(dir, crypto.createHash('sha256').update(`${kind}:${id}`).digest('hex').slice(0, 24));

  function take({ kind, id, sid }) {
    const file = fileOf(kind, id);
    const entry = mine.get(file);
    const claimed = { kind, id, sid };
    let answer, written = true, over = null;
    try { answer = claim(file, bodyOf(claimed), entry); }
    catch (e) {   // the chat goes on without a claim, unless another window has made its own by now
      cannot(e);
      const held = look(file), by = judge(file, joined);
      written = held === undefined ? !!entry?.written : held?.pid === me.pid;
      over = held === undefined ? entry?.over : held;
      answer = by?.pid && anothers(by) ? { by } : { had: had(entry, held) };
    }
    if (answer.by) {
      // one that may still be as this window had it stays listed, until it is seen to be another's
      if (answer.by.pid) mine.delete(file);
      return { ours: false, by: answer.by };
    }
    mine.set(file, { claim: claimed, written, over, leaving: false });
    return { ours: true, had: answer.had };
  }

  function holder(kind, id) {
    const by = judge(fileOf(kind, id), joined);
    return anothers(by) ? by : null;
  }

  /** Writes a claim of this window's again, only while its file names it: false when it no longer does. */
  function again(file, entry) {
    try {
      return locked(file, () => {
        const held = look(file);
        if (held?.pid === me.pid) replace(file, bodyOf(entry.claim));
        return !lost(entry, held);
      }) !== false;
    } catch (e) { cannot(e); return true; }
  }

  /** Gives a claim back, if the file is still this window's; one that can't be now is tried again at each refresh. */
  function giveBack(file) {
    const entry = mine.get(file);
    entry.leaving = true;
    try {
      const done = locked(file, () => {
        const held = look(file);
        if (held?.pid === me.pid) fs.unlinkSync(file);
        return held !== undefined;
      });
      if (done) mine.delete(file);
    } catch { /* the folder can't be written for now */ }
  }

  /** Whether this window has it, as far as it knows: no file is read. */
  function has(kind, id) {
    const entry = mine.get(fileOf(kind, id));
    return !!entry && !entry.leaving;
  }

  /** Gives back the claims of tab `sid`, but for those on the conversations it `keeps`, each `<kind>:<id>`. */
  function drop(sid, keeps = []) {
    for (const [file, { claim: { kind, id, sid: its } }] of mine) if (its === sid && !keeps.includes(`${kind}:${id}`)) giveBack(file);
  }

  function dropAll() { for (const file of mine.keys()) giveBack(file); }

  function refresh() {
    const theirs = [];
    for (const [file, entry] of mine) {
      if (entry.leaving) { giveBack(file); continue; }
      // seen to be another's since, or lost on the way: one never written is tried by take's rules, which keep it
      // listed while it is as it was
      const gone = lost(entry, look(file))
        || (entry.written ? !again(file, entry) : !take(entry.claim).ours && !mine.has(file));
      if (gone) { mine.delete(file); theirs.push(entry.claim); }
    }
    return theirs;
  }

  return { take, has, holder, drop, dropAll, refresh };
}

module.exports = { createChatClaims, UNJOINED_MS, WRITING_MS };
