'use strict';
// One Claude usage reading per sign-in, kept in a file every window on the machine reads, so that the usage endpoint is
// asked once for all of them and a refusal holds them all (note 230, "One reading for every window"). No VS Code
// dependency: meterHost drives it.
//
// A file, ~/.config/agentic-works/usage/claude.json for ~/.claude and claude-<hash>.json for a folder of its own, holds
// { folder, limits, fetchedAt, error, refused, askedAt, answeredAt, backoffMs, backoffUntil }; refused: when the token of
// a login that was refused runs out, which tells that login from the next. A window asks only with the claim, a file
// beside it made with O_EXCL, which a window that died leaves behind and which is taken over after CLAIM_MS.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { writeAtomic } = require('./profileFolder');

const CLAIM_MS = 30000;               // the endpoint answers within 10 s; a claim older than this was left by a window gone
const EARLY_MS = 2000;                // a timer firing this much before its interval is still on time
const RETRY_MS = 15000;               // with no reading yet, asked again this often (the window's fast retry)
const MIN_BACKOFF_MS = 60000;         // after a refusal, no ask for at least this long
const MAX_BACKOFF_MS = 30 * 60000;
const MAX_RETRY_AFTER_MS = 24 * 3600000;   // a Retry-After beyond this (a bad date, say) would hold every window for days

/** Where the readings are kept: AGENTIC_WORKS_USAGE_DIR, else ~/.config/agentic-works/usage. */
function usageDir(env = process.env, home = os.homedir()) {
  return env.AGENTIC_WORKS_USAGE_DIR || path.join(home, '.config', 'agentic-works', 'usage');
}
/** A sign-in's file: '' (~/.claude) claude.json, a folder of its own claude-<16 hex of its path's hash>.json. */
function fileFor(dir, folder) {
  return path.join(dir, folder ? 'claude-' + crypto.createHash('sha256').update(folder).digest('hex').slice(0, 16) + '.json' : 'claude.json');
}
/** The reading in `file`; {} when there is none or it is not one. */
function read(file) {
  try { const v = JSON.parse(fs.readFileSync(file, 'utf8')); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (_) { return {}; }
}
/** Put a reading in `file`, whole and at once, its owner's only. Throws when the folder cannot be written. */
function write(file, s) { writeAtomic(file, JSON.stringify(s) + '\n'); }

/**
 * Whether a window should ask now: never inside a refusal's wait; forced (Refresh, a Sign In), otherwise yes; else when
 * the last ask, by any window, is an interval old (the fast retry's while there is no reading yet), a moment's early
 * firing allowed.
 */
function due(s, { now, every, force = false }) {
  if (now < (s.backoffUntil || 0)) return false;
  if (force || !s.askedAt) return true;
  return now - s.askedAt >= (s.limits ? every : RETRY_MS) - EARLY_MS;
}

/**
 * The reading after an answer from the endpoint, at `now`: a reading replaces the one kept and ends any wait; a refusal
 * keeps the reading and waits, the wait doubling from a minute to half an hour, or as long as Retry-After says when that
 * is longer; any other failure is noted, the reading and the wait left as they were. `login`: when the token of the
 * login asked with runs out; none when that isn't known, or no login is there. One refused is kept as `refused` until it
 * is let in, signed out, or another is asked with: no network, a wait, or its time running out says nothing of it.
 */
function answered(s, { limits, error, retryAfterMs, login }, now) {
  const over = limits || error === 'no-credentials' || (login && login !== s.refused);
  const n = Object.assign({}, s, { error: error || null, answeredAt: now, refused: (error === 'token-expired' ? login : !over && s.refused) || null });
  if (limits) Object.assign(n, { limits, fetchedAt: now, backoffMs: 0, backoffUntil: 0 });
  else if (error === 'rate-limited') {
    n.backoffMs = Math.max(Math.min(retryAfterMs || 0, MAX_RETRY_AFTER_MS), Math.min(MAX_BACKOFF_MS, Math.max(MIN_BACKOFF_MS, (s.backoffMs || 0) * 2)));
    n.backoffUntil = now + n.backoffMs;
  }
  return n;
}

/**
 * The right to ask for `file`'s sign-in: { release } while no other window holds it, else null. One left by a window
 * gone is taken over once it is CLAIM_MS old; a release takes away only its own. A folder that cannot be written gives
 * a claim of its own ({ unshared: true }): the window asks, alone, as before.
 */
function claim(file, { now = Date.now() } = {}) {
  const lock = file + '.asking', token = process.pid + '-' + crypto.randomBytes(6).toString('hex');
  const take = () => { const fd = fs.openSync(lock, 'wx', 0o600); try { fs.writeSync(fd, token); } finally { fs.closeSync(fd); } };
  const mine = { release() { try { if (fs.readFileSync(lock, 'utf8') === token) fs.unlinkSync(lock); } catch (_) { /* gone */ } } };
  try { fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); take(); return mine; } catch (e) {
    if (!e || e.code !== 'EEXIST') return { unshared: true, release() {} };
  }
  let at;
  try { at = fs.statSync(lock).mtimeMs; } catch (_) { at = null; }
  if (at !== null && now - at < CLAIM_MS) return null;
  try { fs.unlinkSync(lock); } catch (_) { /* another took it over first */ }
  try { take(); return mine; } catch (_) { return null; }
}

module.exports = { usageDir, fileFor, read, write, due, answered, claim, CLAIM_MS, RETRY_MS, MIN_BACKOFF_MS, MAX_BACKOFF_MS };
