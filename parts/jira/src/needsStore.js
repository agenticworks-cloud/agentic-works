'use strict';
// The folder every window's Jira part shares for "Needs you": one JSON file per record (named by the sha1 of its key),
// plus account.json, start.json and read.json (when the last whole reads of Jira and of Confluence began, by their clock;
// an older version keeps its own in polled.json, by this computer's). Every write goes to a temp file in the same folder
// and is renamed over the target, so a reader sees the old file or the new one, never half of one. A put merges into what
// is stored just before it writes, so a window with an older view can't undo what another has written.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { merge } = require('./needsYou');

const BURST_MS = 100;   // changes closer together than this are heard once
const TEMP = /\.json\.\d+\.\d+\.tmp$/;   // the names writeJson gives its temp files

const sha1 = (s) => crypto.createHash('sha1').update(String(s)).digest('hex');

function createNeedsStore({ dir, watch = fs.watch }) {
  let writes = 0;

  // Made 700. One that is there already but open to others is closed to them; only then, since the folder's watchers
  // hear a chmod even when it changes nothing, and would fire for ever. One that can't be changed is written all the
  // same: its files are 600.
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

  const recordFile = (key) => path.join(dir, sha1(key) + '.json');
  const accountFile = path.join(dir, 'account.json');
  const startFile = path.join(dir, 'start.json');
  const polledFile = path.join(dir, 'read.json');

  function listed() {
    try { return fs.readdirSync(dir); } catch (e) { return []; }
  }
  const names = () => listed().filter((n) => n.endsWith('.json'));

  function records() {
    return names().map((n) => readJson(path.join(dir, n))).filter((r) => r && typeof r === 'object' && typeof r.key === 'string');
  }

  function get(key) {
    const r = readJson(recordFile(key));
    return r && typeof r === 'object' && typeof r.key === 'string' ? r : null;
  }

  /** Reads the stored record just before writing, so an older view can't undo a clear, an answer or a read. */
  function put(partial) {
    const file = recordFile(partial.key);
    const stored = readJson(file);
    const merged = merge(stored, partial);
    if (!stored || JSON.stringify(stored) !== JSON.stringify(merged)) writeJson(file, merged);
    return merged;
  }

  /**
   * account.json goes first, so a put racing this fails its alive() as early as it can; then the records and
   * start.json, and the temp files: one left by a window killed between its write and its rename is a whole record,
   * message text included.
   */
  function wipe() {
    fs.rmSync(accountFile, { force: true });
    for (const n of listed().filter((x) => x.endsWith('.json') || TEMP.test(x))) fs.rmSync(path.join(dir, n), { force: true });
  }

  /** Every record rewritten as `fn` gives it (a record it leaves as it was is not written); account.json and start.json stay. */
  function rewriteAll(fn) {
    for (const n of names()) {
      const file = path.join(dir, n);
      const r = readJson(file);
      if (!r || typeof r !== 'object' || typeof r.key !== 'string') continue;
      const next = fn(r);
      if (JSON.stringify(next) !== JSON.stringify(r)) writeJson(file, next);
    }
  }

  /** The account the records are of, as account.json names it now (any window may change it); null when none does. */
  function accountId() {
    const a = readJson(accountFile);
    return a && typeof a.id === 'string' ? a.id : null;
  }

  /**
   * The folder is `id`'s from now: 'same', or 'new' or 'another', each emptied first. A folder that names no account
   * holds only strays (Sign Out leaves none, and a first start has none): a put from another window can pass its alive()
   * just before Sign Out's wipe(), and land after wipe() listed the files. Kept, it would show the old account's row,
   * message text included, to the next account to claim the folder.
   */
  function account(id) {
    const stored = accountId();
    if (stored === id) return 'same';
    wipe();
    writeJson(accountFile, { id });
    return stored === null ? 'new' : 'another';
  }

  function since() {
    const s = readJson(startFile);
    return s && typeof s.since === 'number' ? s.since : null;
  }

  /** Written when missing, so every window counts from the same moment; and over one later than `sinceMs`. As time only goes
   *  on, a clock that was ahead wrote that one, and what others wrote before it would never be judged. */
  function start(sinceMs) {
    const stored = since();
    if (stored !== null && stored <= sinceMs) return stored;
    writeJson(startFile, { since: sinceMs });
    return sinceMs;
  }

  /**
   * When the last whole Needs you reads began (ms), each side its own: `at` Jira's, `confAt` Confluence's; null when
   * unknown, or later than `latest`, when no read can have begun yet: a clock that was ahead wrote it, and to go on from
   * there would find nothing until then. Every window reads them so one poll serves them all.
   */
  function polled(latest = Infinity) {
    const p = readJson(polledFile);
    const num = (v) => (typeof v === 'number' && v <= latest ? v : null);
    return { at: num(p && p.at), confAt: num(p && p.confAt) };
  }

  /** Each field is written only when newer than the stored one (as polled() has it), so a slower window can't move it back. */
  function setPolled({ at, confAt } = {}, latest) {
    const stored = polled(latest);
    const ahead = (v, s) => (typeof v === 'number' && (s === null || v > s) ? v : s);
    const next = { at: ahead(at, stored.at), confAt: ahead(confAt, stored.confAt) };
    if (next.at !== stored.at || next.confAt !== stored.confAt) writeJson(polledFile, next);
    return next;
  }

  // Watching: one watcher on the folder. A store hears its own writes too, since the watcher can't tell whose they are;
  // listeners re-read, which is harmless.
  const listeners = new Set();
  let watcher = null;
  let timer = null;

  function notify() {
    if (timer) return;
    timer = setTimeout(() => { timer = null; for (const fn of [...listeners]) fn(); }, BURST_MS);
  }
  function open() {
    try {
      ensure(dir);   // a window subscribes before it signs in, when the folder isn't there yet
      watcher = watch(dir, (_type, name) => { if (!name || String(name).endsWith('.json')) notify(); });
      if (watcher && typeof watcher.on === 'function') watcher.on('error', () => {});
    } catch (e) { watcher = null; /* a folder that can't be made or watched leaves it deaf */ }
  }
  function stopWatching() {
    try { if (watcher) watcher.close(); } catch (e) { /* already closed */ }
    watcher = null;
    if (timer) { clearTimeout(timer); timer = null; }
  }

  function onDidChange(fn) {
    if (!listeners.size && !watcher) open();
    listeners.add(fn);
    return { dispose() { listeners.delete(fn); if (!listeners.size) stopWatching(); } };
  }
  function dispose() { listeners.clear(); stopWatching(); }

  return { account, accountId, since, start, polled, setPolled, records, get, put, rewriteAll, wipe, onDidChange, dispose };
}

module.exports = { createNeedsStore };
