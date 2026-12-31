'use strict';
// The chat made for an item (a ticket, a PR), the claim that stops two windows making it at once, and the list of
// sessions each window has open. The extension decides what to do with them; this only keeps them.
const fs = require('fs'); const path = require('path');
const crypto = require('crypto');
const { isText } = require('./fits');

// one key per item, so two windows writing different items never write over each other's
const RECORD_PREFIX = 'perch.itemChats.v1:';
const REFUSED_PREFIX = 'perch.itemChats.refused.v1:';   // and one for the sessions found not to be its chat
const CLAIM_STALE_MS = 10 * 60000;   // a window that claimed and never released is not to block the item for good
const CLAIM_WRITING_MS = 2000;       // an empty or half-written claim this young is being written, not left behind
const SETTLED_CLAIM_MS = 30000;      // a claim naming its session is kept this long, while other windows' records catch up
const OPEN_STALE_MS = 3 * 60000;     // a window rewrites its open-tabs file every minute; one not rewritten since is gone

/**
 * The item key -> chat record store, in a memento (workspace or global state). A session found not to be an item's chat
 * (refuse) is kept as that until the item's chat is recorded (put): its tab, in whichever window it is open, can tell that
 * the item isn't its to record (refused), and a record that names it is none (get). It has a key of its own, the record's
 * place left empty: a window still on 1.1.60 takes whatever is there for the item's chat, and may record that session again.
 */
function records(memento) {
  const not = (key) => memento.get(REFUSED_PREFIX + key, null) || [];
  return {
    get(key) { const rec = memento.get(RECORD_PREFIX + key, null); return rec && !not(key).includes(rec.session) ? rec : null; },
    async put(key, rec) { await Promise.all([memento.update(RECORD_PREFIX + key, rec), not(key).length && memento.update(REFUSED_PREFIX + key, undefined)]); },
    drop(key) { return memento.update(RECORD_PREFIX + key, undefined); },
    async refuse(key, session) { await Promise.all([memento.update(REFUSED_PREFIX + key, [...not(key), session]), memento.update(RECORD_PREFIX + key, undefined)]); },
    refused(key, session) { return not(key).includes(session); },
    /**
     * Every record naming session `from` made to name `to`, the rest of it as it was: a chat that goes on in a copy of its
     * session (note 230), or in a new one (/clear). Resolves to the keys of the items moved; none where the memento can't
     * list its keys. Where `from` was found not to be an item's chat, `to` isn't either. All are changed at once, and then
     * written: a turn that starts meanwhile finds each so.
     */
    async moveSession(from, to) {
      const moved = [], writes = [];
      for (const k of typeof memento.keys === 'function' ? memento.keys() : []) {
        const at = memento.get(k, null);
        if (k.startsWith(RECORD_PREFIX) && at && at.session === from) { writes.push(memento.update(k, Object.assign({}, at, { session: to }))); moved.push(k.slice(RECORD_PREFIX.length)); }
        else if (k.startsWith(REFUSED_PREFIX) && at && at.includes(from)) writes.push(memento.update(k, [...at, to]));
      }
      await Promise.all(writes);
      return moved;
    },
  };
}

/** Whether a process exists. EPERM means it does, but is not ours. */
function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return !(e && e.code === 'ESRCH'); }
}

/**
 * When a process began, as text, by which it is told from a later one of the same number: field 22 of its line in
 * Linux's /proc. '' where that can't be read, as on a Mac. The program's name, field 2, stands in parentheses and may
 * hold blanks and parentheses itself, so the fields are counted from the last one.
 */
function startOf(pid) {
  try { const line = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'); return line.slice(line.lastIndexOf(')')).split(' ')[20]; } catch (_) { return ''; }
}

/**
 * This machine's claim on making an item's chat: a file per item in `dir`, created only if absent. Returns { file };
 * { found: { session, window } } when a window has just made the chat and its claim names the session; { held: { pid,
 * window } } when another window is making it (pid 0 and no window when whose can't be told); or { file: '' } when
 * claims can't be written at all (go on without). A claim that is old, or whose process is gone, is taken over.
 */
function claim(dir, key, { pid, window, now }) {
  const at = now === undefined ? Date.now() : now;
  const file = claimFile(dir, key);
  try { fs.mkdirSync(dir, { recursive: true }); } catch (_) { return { file: '' }; }
  for (let tries = 0; tries < 2; tries++) {
    try { fs.writeFileSync(file, JSON.stringify({ key, pid, window, at }), { flag: 'wx' }); return { file }; }
    catch (e) {
      if (!e || e.code !== 'EEXIST') return { file: '' };
      const answer = judgeClaim(file, at);
      if (answer) return answer;
      try { fs.unlinkSync(file); } catch (_) { /* someone else took it over first, or it is gone */ }
    }
  }
  return { held: { pid: 0, window: '' } };   // taken again by another window each time it was let go: theirs
}

/** An item's claim file in `dir`: one per item. */
function claimFile(dir, key) { return path.join(dir, crypto.createHash('sha256').update(key).digest('hex').slice(0, 24)); }

/**
 * What a claim file says, at time `at`, as claim and heldIn both judge it, without writing or deleting: { found }, { held
 * } or null (none, gone, old, or its process gone: free to take over).
 */
function judgeClaim(file, at) {
  let held = null;
  try { held = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (_) {   // gone, or empty or half-written: another window may be writing it this moment
    try { return Math.abs(at - fs.statSync(file).mtimeMs) < CLAIM_WRITING_MS ? { held: { pid: 0, window: '' } } : null; } catch (_) { return null; }
  }
  const recent = !!held && typeof held.at === 'number' && at - held.at < CLAIM_STALE_MS;
  // the session is the item's chat whether or not the window that made it still runs
  if (recent && typeof held.session === 'string' && held.session) return { found: { session: held.session, window: typeof held.window === 'string' ? held.window : '' } };
  if (recent && typeof held.pid === 'number' && module.exports.alive(held.pid)) return { held: { pid: held.pid, window: held.window } };
  return null;
}

/** A claim whose chat has its session id, rewritten to name it, for windows whose copy of the records lags. */
function settleClaim(file, { key, pid, window, session, now }) {
  if (!file) return;
  try { fs.writeFileSync(file, JSON.stringify({ key, pid, window, at: now === undefined ? Date.now() : now, session })); }
  catch (_) { /* the record is written all the same */ }
}

/**
 * A claim whose chat waits for its first message, written again with the time now, so that no window takes it for one
 * left behind, however long the chat waits. Only a claim that is still this window's, for this item, with no session
 * named, is written; one gone is not made again. Returns whether it was written.
 */
function keepClaim(file, { key, pid, window, now }) {
  if (!file) return false;
  let held = null;
  try { held = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return false; }
  if (!held || held.key !== key || held.pid !== pid || held.session) return false;
  try { fs.writeFileSync(file, JSON.stringify({ key, pid, window, at: now === undefined ? Date.now() : now })); return true; }
  catch (_) { return false; }
}

/** Give a claim back. Never throws: a claim already gone is fine. */
function release(file) {
  if (!file) return;
  try { fs.unlinkSync(file); } catch (_) { /* gone already */ }
}

/**
 * Write what the other windows are to know of this one, and when: { pid, window, how, sessions, codex, tabs, claims,
 * sharing }. That is its name and how it is open (howOpen in windowLink.js); the sessions it has open, Claude's and
 * Codex's; its chats' tabs, by their ids; that it claims a conversation before an agent runs on it (chatClaims.js);
 * and whether it shares its chats (note 225). A window from before that note writes `window` and `sessions` alone, and
 * reads the others by them. It takes the old one's place whole: a window that reads just then finds one or the other.
 */
function publishOpen(dir, { now, ...record }) {
  const at = now === undefined ? Date.now() : now, file = path.join(dir, record.pid + '.json'), next = path.join(dir, record.pid + '.next');
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(next, JSON.stringify({ ...record, at })); fs.renameSync(next, file); }
  catch (_) { /* the list is a courtesy: without it a chat may open twice */ }
}

function unpublish(dir, pid) {
  try { fs.unlinkSync(path.join(dir, pid + '.json')); } catch (_) { /* gone already */ }
}

/**
 * What an older version's windows keep in the Claude folder, beside `agentic-works/`. The new version reads them and never
 * changes or deletes them (note 131): the only place the old names are written.
 */
const OLD_RECORD_NAMES = { claims: 'perch-item-claims', openTabs: 'perch-open-tabs', notedMerges: 'perch-noted-merges' };

/**
 * An item's claim in a folder the new version only reads (an older version's, OLD_RECORD_NAMES), judged as `claim` does:
 * { held: { pid, window } } when a window is making the chat (pid 0 and no window when whose can't be told), { found:
 * { session, window } } when its claim names the session, null when there is none or it is old or its process gone.
 * Nothing is written or deleted.
 */
function heldIn(dir, key, { now } = {}) {
  return judgeClaim(claimFile(dir, key), now === undefined ? Date.now() : now);
}

/**
 * The other windows, with what each has open: { pid, window, how, sessions, codex, tabs, claims, sharing }, as it wrote
 * them (publishOpen). One of an older version wrote no `how`, and says neither that it shares its chats nor that it
 * `claims` its conversations: with `older`, only those that don't say that. Files of windows that are gone, or not
 * rewritten for three minutes (their pid may be another process's by now), are deleted; with `keep` (a folder that is
 * not this version's) they are skipped and left.
 */
function openWindows(dir, { pid, now, keep, older }) {
  const at = now === undefined ? Date.now() : now, texts = (list) => (Array.isArray(list) ? list.filter(isText) : []), windows = [];
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return windows; }
  for (const name of names) {
    if (!/^\d+\.json$/.test(name)) continue;
    const other = parseInt(name, 10);
    if (other === pid) continue;
    const file = path.join(dir, name);
    const drop = () => { if (keep) return; try { fs.unlinkSync(file); } catch (_) { /* gone already */ } };
    if (!module.exports.alive(other)) { drop(); continue; }
    let w;
    try { w = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { continue; /* half-written, by an older version: the next publish fixes it */ }
    if (!w || typeof w.at !== 'number' || at - w.at > OPEN_STALE_MS) { drop(); continue; }
    const claims = w.claims === true;
    if (older && claims) continue;
    windows.push({ pid: other, window: isText(w.window) ? w.window : '', how: isText(w.how) ? w.how : '', sessions: texts(w.sessions), codex: texts(w.codex), tabs: texts(w.tabs), claims, sharing: w.sharing === true });
  }
  return windows;
}

/** The first of them that has a session open, Claude's or Codex's, or a tab, by its `id`, without those of its
 *  sessions; or null. */
function openElsewhere(dir, id, options) {
  const { sessions, codex, ...window } = openWindows(dir, options).find((w) => [...w.sessions, ...w.codex, ...w.tabs].includes(id)) || {};
  return window.pid ? window : null;
}

module.exports = { RECORD_PREFIX, CLAIM_STALE_MS, CLAIM_WRITING_MS, SETTLED_CLAIM_MS, OPEN_STALE_MS, OLD_RECORD_NAMES, records, claim, heldIn, settleClaim, keepClaim, release, publishOpen, unpublish, openWindows, openElsewhere, alive, startOf };
