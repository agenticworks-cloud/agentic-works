'use strict';
// The chat made for an item (a ticket, a PR), the claim that stops two windows making it at once, and the list of
// sessions each window has open. The extension decides what to do with them; this only keeps them.
const fs = require('fs'); const path = require('path');
const crypto = require('crypto');

const RECORDS_KEY = 'perch.itemChats.v1';
const CLAIM_STALE_MS = 10 * 60000;   // a window that claimed and never released is not to block the item for good

/** The item key -> chat record store, in a memento (workspace or global state). */
function records(memento) {
  const all = () => memento.get(RECORDS_KEY, {}) || {};
  return {
    get(key) { return all()[key] || null; },
    put(key, rec) { return memento.update(RECORDS_KEY, Object.assign({}, all(), { [key]: rec })); },
    drop(key) { const o = Object.assign({}, all()); delete o[key]; return memento.update(RECORDS_KEY, o); },
  };
}

/** Whether a process exists. EPERM means it does, but is not ours. */
function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return !(e && e.code === 'ESRCH'); }
}

/**
 * This machine's claim on making an item's chat: a file per item in `dir`, created only if absent. Returns { file },
 * { held: { pid, window } } when another live window holds it, or { file: '' } when claims can't be written (go on without).
 * A claim that is old or whose process is gone is taken over.
 */
function claim(dir, key, { pid, window, now }) {
  const at = now === undefined ? Date.now() : now;
  const file = path.join(dir, crypto.createHash('sha256').update(key).digest('hex').slice(0, 24));
  try { fs.mkdirSync(dir, { recursive: true }); } catch (_) { return { file: '' }; }
  for (let tries = 0; tries < 2; tries++) {
    try { fs.writeFileSync(file, JSON.stringify({ key, pid, window, at }), { flag: 'wx' }); return { file }; }
    catch (e) {
      if (!e || e.code !== 'EEXIST') return { file: '' };
      let held = null;
      try { held = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { /* unreadable: as good as stale */ }
      const fresh = held && typeof held.pid === 'number' && at - held.at < CLAIM_STALE_MS && module.exports.alive(held.pid);
      if (fresh) return { held: { pid: held.pid, window: held.window } };
      try { fs.unlinkSync(file); } catch (_) { /* someone else took it over first */ }
    }
  }
  return { file: '' };
}

/** Give a claim back. Never throws: a claim already gone is fine. */
function release(file) {
  if (!file) return;
  try { fs.unlinkSync(file); } catch (_) { /* gone already */ }
}

/** Write which sessions this window has open, for the other windows to read. */
function publishOpen(dir, { pid, window, sessions }) {
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, pid + '.json'), JSON.stringify({ pid, window, sessions })); }
  catch (_) { /* the list is a courtesy: without it a chat may open twice */ }
}

function unpublish(dir, pid) {
  try { fs.unlinkSync(path.join(dir, pid + '.json')); } catch (_) { /* gone already */ }
}

/** The name of another window that has the session open, or null. Files of windows that are gone are deleted. */
function openElsewhere(dir, sessionId, { pid }) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return null; }
  for (const name of names) {
    if (!/^\d+\.json$/.test(name)) continue;
    const other = parseInt(name, 10);
    if (other === pid) continue;
    const file = path.join(dir, name);
    if (!module.exports.alive(other)) { try { fs.unlinkSync(file); } catch (_) { /* gone already */ } continue; }
    try {
      const w = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(w.sessions) && w.sessions.includes(sessionId)) return w.window;
    } catch (_) { /* half-written: the next publish fixes it */ }
  }
  return null;
}

module.exports = { RECORDS_KEY, CLAIM_STALE_MS, records, claim, release, publishOpen, unpublish, openElsewhere, alive };
