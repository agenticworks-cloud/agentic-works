'use strict';
// Needs you's counts (note 610, "A model after the rules: Not for you"): how many rows Needs you let in and what a
// model moved, by day, kept 90 days. One file, copied byte for byte into the Teams, Email, Jira and Agents parts (edit
// parts/teams/src, then copy); test/counts.test.js checks the copies are the same. No text is kept: a key is hashed
// into a file name and never written, and a count is the number of files in a folder, so windows count together.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KEEP_DAYS = 90;
const DAY_MS = 86400000;
const NAME = /^[a-z][A-Za-z0-9.]*$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.json$/;

const pad = (n) => String(n).padStart(2, '0');
/** 'YYYY-MM-DD' in local time. */
function dayOf(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const sha1 = (s) => crypto.createHash('sha1').update(String(s)).digest('hex');
const ls = (dir) => { try { return fs.readdirSync(dir); } catch (e) { return []; } };

/**
 * Counts in files under `dir`: `days/<day>/<name>/<file>`, one file a count, and `<day>.json` for a day rolled up.
 * Nothing throws: a failed write or read gives false, 0 or what could be read.
 */
function createCounts({ dir, now = Date.now, keepDays = KEEP_DAYS }) {
  const days = path.join(dir, 'days');
  let writes = 0;
  let memoryDay = null;        // the day the memory and the roll-up below are for
  let seen = new Set();        // `${name}\n${key}` and `_once\n${name}` this window has counted today
  const cutoff = () => dayOf(now() - keepDays * DAY_MS);

  function countsOf(dayDir) {
    const counts = {};
    for (const name of ls(dayDir)) {
      if (name.startsWith('_')) continue;
      const n = ls(path.join(dayDir, name)).length;
      if (n > 0) counts[name] = n;
    }
    return counts;
  }

  // Each day before today becomes <day>.json, linked from a temp file (a link keeps the first one made, so two windows
  // rolling up the same day agree), and only then is its folder removed; days before the cutoff are removed.
  function rollUp(today) {
    const old = cutoff();
    for (const d of ls(days)) {
      if (!DAY.test(d) || d >= today) continue;
      const folder = path.join(days, d);
      try {
        if (d < old) { fs.rmSync(folder, { recursive: true, force: true }); continue; }
        const file = path.join(dir, `${d}.json`);
        const tmp = path.join(dir, `.${d}.${process.pid}.${++writes}.tmp`);
        fs.writeFileSync(tmp, JSON.stringify({ day: d, counts: countsOf(folder) }), { mode: 0o600 });
        try {
          fs.linkSync(tmp, file);
        } catch (e) {
          if (e.code !== 'EEXIST') throw e;
        } finally { fs.rmSync(tmp, { force: true }); }
        fs.rmSync(folder, { recursive: true, force: true });
      } catch (e) { /* left for the next time */ }
    }
    for (const f of ls(dir)) {
      const m = DAY_FILE.exec(f);
      if (m && m[1] < old) { try { fs.rmSync(path.join(dir, f), { force: true }); } catch (e) { /* left */ } }
    }
  }

  /** The day now; on a window's first call of a new day, forgets yesterday's memory and rolls the days up. */
  function enter() {
    const today = dayOf(now());
    if (today !== memoryDay) {
      seen = new Set();
      rollUp(today);
      memoryDay = today;
    }
    return today;
  }

  function mark(today, folder, file, memory) {
    if (memory && seen.has(memory)) return false;
    try {
      fs.mkdirSync(path.join(days, today, folder), { recursive: true, mode: 0o700 });
      fs.closeSync(fs.openSync(path.join(days, today, folder, file), 'wx', 0o600));
    } catch (e) {
      if (e.code === 'EEXIST' && memory) seen.add(memory);
      return false;
    }
    if (memory) seen.add(memory);
    return true;
  }

  function add(name, key) {
    try {
      if (typeof name !== 'string' || !NAME.test(name)) return false;
      const today = enter();
      if (typeof key === 'string') return mark(today, name, sha1(key), `${name}\n${key}`);
      return mark(today, name, crypto.randomBytes(6).toString('hex'), null);
    } catch (e) { return false; }
  }

  function once(name) {
    try { return mark(enter(), '_once', sha1(name), `_once\n${name}`); } catch (e) { return false; }
  }

  function total(prefix) {
    try {
      const dayDir = path.join(days, dayOf(now()));
      let sum = 0;
      for (const [name, n] of Object.entries(countsOf(dayDir))) if (name.startsWith(prefix)) sum += n;
      return sum;
    } catch (e) { return 0; }
  }

  function read() {
    const out = {};
    try {
      const today = enter();
      rollUp(today);   // each call: one that failed before, or a folder that came back, is done now
      const old = cutoff();
      for (const f of ls(dir).sort()) {
        const m = DAY_FILE.exec(f);
        if (!m || m[1] < old) continue;
        try {
          const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
          const counts = {};
          for (const [k, v] of Object.entries((j && j.counts) || {})) {
            if (!k.startsWith('_') && Number.isInteger(v)) counts[k] = v;
          }
          out[m[1]] = counts;
        } catch (e) { /* not readable: left out */ }
      }
      const todays = countsOf(path.join(days, today));
      if (Object.keys(todays).length) out[today] = todays;
    } catch (e) { /* what could be read */ }
    return out;
  }

  return { add, total, once, read };
}

module.exports = { KEEP_DAYS, dayOf, createCounts };
