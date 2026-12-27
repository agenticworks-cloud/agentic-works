'use strict';
// The folder every window's Email part shares: one JSON file per email and per pending reply, so two windows writing
// different emails never touch the same file, plus account.json and check.json. Every write goes to a temp file in
// the same folder and is renamed over the target, so a reader sees the old file or the new one, never half of one.
// A reply's record changes only under its own lock file, so two windows can never both take the same step with it.
// His rules (note 611) are one file each in rules/, named by account: a wipe leaves them.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { ruleKey } = require('./rules');

const KEEP_DAYS = 30;
const BURST_MS = 100;      // changes closer together than this are heard once
const LOCK_LEFT_MS = 10000;   // a lock this old was left by a window that died holding it: nothing holds one this long

const sha1 = (s) => crypto.createHash('sha1').update(String(s)).digest('hex');

/**
 * @param o.now()      this computer's time: when a record changed, and how old a lock is, as the disk dates it
 * @param o.siteNow()  the time at Microsoft (serverClock.js), which a reply's record goes by
 */
function createStore({ dir, now, siteNow = now, watch = fs.watch }) {
  const emailsDir = path.join(dir, 'emails');
  const pendingDir = path.join(dir, 'pending');
  const rulesDir = path.join(dir, 'rules');
  let writes = 0;

  // Made 700. One that is there already but open to others (made by hand, or by something else) is closed to them; only
  // then, since the folder's watchers hear a chmod even when it changes nothing, and would open themselves again for
  // ever. One that can't be changed is written all the same: its files are 600.
  function ensure(d) {
    fs.mkdirSync(d, { recursive: true, mode: 0o700 });
    try {
      const mode = fs.statSync(d).mode & 0o777;
      if (mode & 0o077) fs.chmodSync(d, mode & 0o700);
    } catch (e) { /* not ours to change */ }
  }

  /** The temp name is unique to this process and this write, and is no .json, so readers never see it. */
  function writeJson(file, value) {
    ensure(path.dirname(file));
    const tmp = `${file}.${process.pid}.${++writes}.tmp`;
    try {
      fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
      fs.renameSync(tmp, file);
    } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
  }

  /** The parsed file, or null when it is missing or does not parse. */
  function readJson(file) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
  }

  function readAll(d) {
    let names;
    try { names = fs.readdirSync(d); } catch (e) { return []; }
    return names.filter((n) => n.endsWith('.json')).map((n) => readJson(path.join(d, n))).filter((r) => r && typeof r === 'object');
  }

  const emailFile = (id) => path.join(emailsDir, sha1(id) + '.json');
  const pendingFile = (conversationId) => path.join(pendingDir, sha1(conversationId) + '.json');

  function emails() { return readAll(emailsDir); }

  /** Reads the stored record just before writing, so an older check can't undo a clear or an answer. */
  function put(record) {
    const file = emailFile(record.id);
    const stored = readJson(file);
    if (stored && (stored.state === 'cleared' || stored.state === 'answered')) return;
    const changedAt = stored && stored.state === record.state ? stored.changedAt : now();
    // a check's record has no TL;DR, verdict or held of its own: the ones stored stay, so the next check doesn't drop them
    const kept = {};
    for (const k of ['tldr', 'verdict', 'held']) if (record[k] === undefined && stored && stored[k] !== undefined) kept[k] = stored[k];
    // nor a rule, from a check that read the rules before Add rule wrote (note 611): the stored one stays, with its mark
    // as stored, never the mark alone. A record with a rule of its own has its own mark, or none
    if (record.rule === undefined && stored && typeof stored.rule === 'string') {
      kept.rule = stored.rule;
      kept.unconfirmed = stored.unconfirmed;   // undefined when it had none: written as none
    }
    writeJson(file, Object.assign({}, record, kept, { changedAt }));
  }

  /** A TL;DR (and the verdict made with it, if any) into a counting record, as it is now and its changedAt as it was.
   *  True when written, false when not. */
  function putTldr(id, tldr, verdict = null) {
    try {
      const file = emailFile(id);
      const fresh = readJson(file);
      if (!fresh || fresh.state !== 'counting') return false;
      const { lines, count, unit, to, at } = tldr;
      writeJson(file, Object.assign({}, fresh, { tldr: { lines, count, unit, to, at } }, verdict ? { verdict } : {}));
      return true;
    } catch (e) { return false; }
  }

  /** Needs me: a counting record is held for the email it is, so the fold gives it back up. True when written. */
  function hold(id) {
    try {
      const file = emailFile(id);
      const fresh = readJson(file);
      if (!fresh || fresh.state !== 'counting') return false;
      writeJson(file, Object.assign({}, fresh, { held: fresh.receivedDateTime }));
      return true;
    } catch (e) { return false; }
  }

  /** `before` (an ISO time): only the emails received before it, so a reply doesn't clear what came after it. `through`:
   *  only those received at or before it. Given both, both apply. */
  function clear(conversationId, { before, through } = {}) {
    const limit = before ? Date.parse(before) : NaN;
    const upTo = through ? Date.parse(through) : NaN;
    for (const r of emails()) {
      if (r.conversationId !== conversationId) continue;
      if (!isNaN(limit) && Date.parse(r.receivedDateTime) >= limit) continue;
      if (!isNaN(upTo) && Date.parse(r.receivedDateTime) > upTo) continue;
      const file = emailFile(r.id);
      const fresh = readJson(file);   // read again: another window may have answered it meanwhile
      if (fresh && fresh.state === 'counting') writeJson(file, Object.assign({}, fresh, { state: 'cleared', changedAt: now() }));
    }
  }

  /** Every email's record rewritten as `fn` gives it (one it leaves as it was is not written), whatever its state: not
   *  through `put`, which leaves a cleared or answered record alone. */
  function rewriteAll(fn) {
    for (const r of emails()) {
      const next = fn(r);
      if (JSON.stringify(next) !== JSON.stringify(r)) writeJson(emailFile(r.id), next);
    }
  }

  function check() {
    const c = readJson(path.join(dir, 'check.json'));
    return c && typeof c === 'object' ? c : null;
  }
  function setCheck(state) { writeJson(path.join(dir, 'check.json'), state); }

  // A reply's outcome stays in its record for 10 minutes (settled: 'sent' | 'refused'), so every window's tab learns it.
  const SETTLED_KEEP_MS = 10 * 60 * 1000;
  const expired = (p) => !!p && !!p.settled && !(siteNow() - p.settledAt <= SETTLED_KEEP_MS);

  /** The thread's reply record, as it is now; one settled more than 10 minutes ago reads as none, and is left for
   *  prune to remove under its lock. */
  function pending(conversationId) {
    const p = readJson(pendingFile(conversationId));
    return expired(p) ? null : p;
  }

  // lockOnce and takeLock are copied in parts/teams/src/ahead.js (and its Email copy): fix one, fix the other.
  /** Takes the lock by making its file, which only one window can do. */
  function lockOnce(lock) {
    try { fs.closeSync(fs.openSync(lock, 'wx', 0o600)); return true; } catch (e) {
      if (e.code === 'EEXIST') return false;
      throw e;
    }
  }
  function takeLock(lock) {
    if (lockOnce(lock)) return true;
    let held;
    try { held = fs.statSync(lock); } catch (e) { return lockOnce(lock); }   // let go meanwhile: once more
    if (!(now() - held.mtimeMs > LOCK_LEFT_MS)) return false;   // another window holds it
    // Left by a window that died holding it. It is taken away by a rename, which only one window can make, and removed
    // only if what was taken is that old lock: a window that renamed another's new lock puts it back.
    const taken = `${lock}.${process.pid}.${++writes}.left`;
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

  /**
   * Changes a reply's record under its lock: reads it (one settled more than 10 minutes ago reads as null), gives it to
   * `fn`, and writes what fn returns (undefined: unchanged; null: removed; an object: written). fn runs synchronously,
   * and nothing between taking the lock and letting it go waits, so the lock is held for no more than a moment.
   * @returns { ok: true, record } (the record as it is now) | { ok: false } (another window holds the lock)
   */
  function update(conversationId, fn) {
    const file = pendingFile(conversationId);
    const lock = file.replace(/\.json$/, '.lock');
    ensure(pendingDir);
    if (!takeLock(lock)) return { ok: false };
    try {
      const stored = readJson(file);
      const record = expired(stored) ? null : stored;
      const next = fn(record);
      if (next === undefined) return { ok: true, record };
      if (next === null) { fs.rmSync(file, { force: true }); return { ok: true, record: null }; }
      writeJson(file, next);
      return { ok: true, record: next };
    } finally { fs.rmSync(lock, { force: true }); }
  }

  /** Answered and gone records go after 30 days; a cleared one is kept, since a clear can't be worked out again.
   *  Each file is read again just before it goes: another window may have turned it back to counting. */
  function prune() {
    for (const r of emails()) {
      const file = emailFile(r.id);
      const fresh = readJson(file);
      if (fresh && (fresh.state === 'answered' || fresh.state === 'gone') && now() - fresh.changedAt > KEEP_DAYS * 24 * 3600 * 1000) {
        fs.rmSync(file, { force: true });
      }
    }
    // a settled reply past its 10 minutes goes, under its lock: another window may have just written a new one there
    for (const r of readAll(pendingDir)) {
      if (expired(r) && typeof r.conversationId === 'string') update(r.conversationId, (cur) => (cur === null ? null : undefined));
    }
  }

  const ruleFile = (account, key) => path.join(rulesDir, `${sha1(account)}-${key}.json`);

  /** The current account's rules, oldest first, and how many of its files can't be read (left as they are). */
  function rules() {
    const id = accountId();
    const list = [];
    let unreadable = 0;
    let names = [];
    // none there yet is no rule at all; a folder that can't be read (EACCES, say) is one rule that can't be read
    try { if (id !== null) names = fs.readdirSync(rulesDir); } catch (e) { if (e.code !== 'ENOENT') unreadable = 1; }
    const prefix = `${sha1(id)}-`;
    for (const n of names) {
      if (!n.startsWith(prefix) || !n.endsWith('.json')) continue;
      const file = path.join(rulesDir, n);
      const r = readJson(file);
      if (r && typeof r.address === 'string' && typeof r.subject === 'string' && typeof r.start === 'string' && !isNaN(Date.parse(r.start))) {
        list.push({ key: n.slice(prefix.length, -'.json'.length), address: r.address, subject: r.subject, start: r.start, made: r.made });
      } else if (fs.existsSync(file)) unreadable++;   // one removed since it was listed is no rule at all
    }
    list.sort((a, b) => a.made - b.made);
    return { list, unreadable };
  }

  /** The same address and subject again is the same file, written afresh. The rule's key; null with no account. */
  function addRule({ address, subject, start }) {
    const id = accountId();
    if (id === null) return null;
    const key = ruleKey(address, subject);
    writeJson(ruleFile(id, key), { address, subject, start, made: now() });
    return key;
  }

  /** True when the current account's rule was there and is gone. */
  function removeRule(key) {
    if (!/^[0-9a-f]{40}$/.test(key)) return false;
    // with no account, the file named is one no store writes (addRule writes none then): nothing goes
    try { fs.unlinkSync(ruleFile(accountId(), key)); return true; } catch (e) { return false; }
  }

  function wipe() {
    fs.rmSync(emailsDir, { recursive: true, force: true });
    fs.rmSync(pendingDir, { recursive: true, force: true });
    fs.rmSync(path.join(dir, 'claims'), { recursive: true, force: true });
    fs.rmSync(path.join(dir, 'check.json'), { force: true });
    fs.rmSync(path.join(dir, 'account.json'), { force: true });
  }

  function account(id) {
    const file = path.join(dir, 'account.json');
    const stored = readJson(file);
    if (!stored || typeof stored.id !== 'string') { writeJson(file, { id }); return 'new'; }
    if (stored.id === id) return 'same';
    wipe();
    writeJson(file, { id });
    return 'another';
  }

  /** The account the records are of, as account.json names it now (any window may change it); null when none does. */
  function accountId() { return accountIn(dir); }

  // Watching: one watcher on the folder and one on each subfolder (fs.watch isn't recursive everywhere). A store
  // hears its own writes too, since the watcher can't tell whose they are; listeners re-read, which is harmless.
  // A watcher on a folder that is removed and made again (a wipe) goes deaf without an error, so the subfolders'
  // watchers are opened again when the folder reports `emails`, `pending` or `rules`, or a subfolder reports its own
  // removal.
  const listeners = new Set();
  let rootWatcher = null;
  let subWatchers = [];
  let timer = null;

  function notify() {
    if (timer) return;
    timer = setTimeout(() => { timer = null; for (const fn of [...listeners]) fn(); }, BURST_MS);
  }
  function open(d, cb) {
    try {
      ensure(d);
      const w = watch(d, cb);
      if (w && typeof w.on === 'function') w.on('error', () => { if (d !== dir) reopenSubs(); });
      return w;
    } catch (e) { return null; /* a folder that can't be watched is polled by the check instead */ }
  }
  function closeAll(list) { for (const w of list) { try { if (w) w.close(); } catch (e) { /* already closed */ } } }
  function openSubs() {
    subWatchers = [emailsDir, pendingDir, rulesDir].map((d) => open(d, (type, name) => {
      if (type === 'rename' && name === path.basename(d)) { reopenSubs(); notify(); return; }
      if (!name || String(name).endsWith('.json')) notify();   // temp files are no change
    }));
  }
  function reopenSubs() {
    if (!listeners.size) return;
    closeAll(subWatchers);
    openSubs();
  }
  function startWatching() {
    rootWatcher = open(dir, (_type, name) => {
      if (name === 'emails' || name === 'pending' || name === 'rules') { reopenSubs(); notify(); return; }
      if (!name || String(name).endsWith('.json')) notify();
    });
    openSubs();
  }
  function stopWatching() {
    closeAll([rootWatcher].concat(subWatchers));
    rootWatcher = null; subWatchers = [];
    if (timer) { clearTimeout(timer); timer = null; }
  }

  function onDidChange(fn) {
    if (!listeners.size && !rootWatcher) startWatching();
    listeners.add(fn);
    return { dispose() { listeners.delete(fn); if (!listeners.size) stopWatching(); } };
  }
  function dispose() { listeners.clear(); stopWatching(); }

  return { account, accountId, emails, put, putTldr, hold, rewriteAll, clear, check, setCheck, pending, update, prune, rules, addRule, removeRule, wipe, onDidChange, dispose };
}

/** The account a store folder's records are of, read without making anything: null when account.json names none. */
function accountIn(dir) {
  try {
    const a = JSON.parse(fs.readFileSync(path.join(dir, 'account.json'), 'utf8'));
    return a && typeof a.id === 'string' ? a.id : null;
  } catch (e) { return null; }
}

module.exports = { createStore, accountIn };
