'use strict';
// A folder of small JSON files that every window's Teams part shares, for the meeting reminders (reminderStore.js) and
// the time-off requests (timeOffNews.js). It is the person's own (700, its files 600). No VS Code API here.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const BURST_MS = 100;   // changes closer together than this are heard once
const TEMP = /\.\d+\.\d+\.tmp$/;

const sha1 = (s) => crypto.createHash('sha1').update(String(s)).digest('hex');

// Copied from needsStore.js. Made 700. One that is there already but open to others is closed to them; only then,
// since the folder's watchers hear a chmod even when it changes nothing, and would fire for ever.
function ensure(d) {
  fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  try {
    const mode = fs.statSync(d).mode & 0o777;
    if (mode & 0o077) fs.chmodSync(d, mode & 0o700);
  } catch (e) { /* not ours to change */ }
}

// Copied from needsStore.js: the temp name is unique to this process and this write, so readers never see it.
let writes = 0;
function writeJson(file, value) {
  ensure(path.dirname(file));
  const tmp = `${file}.${process.pid}.${++writes}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
}
function list(d) {
  try { return fs.readdirSync(d); } catch (e) { return []; }
}

/** Hears a change of a JSON file in `dirs`, this window's own too; listeners re-read. Watching starts with the first. */
function createWatch(dirs, watch = fs.watch) {
  const listeners = new Set();
  let watchers = [];
  let timer = null;

  function notify() {
    if (timer) return;
    timer = setTimeout(() => { timer = null; for (const fn of [...listeners]) fn(); }, BURST_MS);
  }
  function open() {
    for (const d of dirs) {
      try {
        ensure(d);
        const w = watch(d, (_type, name) => {
          const n = name ? String(name) : '';
          if (!n || (n.endsWith('.json') && !TEMP.test(n))) notify();
        });
        if (w && typeof w.on === 'function') w.on('error', () => {});
        if (w) watchers.push(w);
      } catch (e) { /* a folder that can't be made or watched leaves it deaf */ }
    }
  }
  function stopWatching() {
    for (const w of watchers) { try { w.close(); } catch (e) { /* already closed */ } }
    watchers = [];
    if (timer) { clearTimeout(timer); timer = null; }
  }
  function onChange(fn) {
    if (!listeners.size && !watchers.length) open();
    listeners.add(fn);
    return { dispose() { listeners.delete(fn); if (!listeners.size) stopWatching(); } };
  }
  return { onChange, dispose() { listeners.clear(); stopWatching(); } };
}

module.exports = { sha1, ensure, writeJson, readJson, list, createWatch };
