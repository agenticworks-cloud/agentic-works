'use strict';
// The state every window's Teams part shares for meeting reminders, in one folder per account:
//   silenced.json            { ids: [], series: [] }
//   answers/<sha1(id)>.json  { id, start, joined?, dismissed?, snoozedUntil?, snoozes? }
//   claims/<sha1(key)>       the claim's key (a dialog is shown once per key across windows)
// No VS Code API here. Writes follow needsStore.js: a temp file renamed over the target.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const BURST_MS = 100;   // changes closer together than this are heard once
const TEMP = /\.\d+\.\d+\.tmp$/;

const sha1 = (s) => crypto.createHash('sha1').update(String(s)).digest('hex');
const FIELDS = ['joined', 'dismissed', 'snoozedUntil', 'snoozes'];

function createReminderStore({ dir, watch = fs.watch, now = Date.now }) {
  let writes = 0;
  const silencedFile = path.join(dir, 'silenced.json');
  const answersDir = path.join(dir, 'answers');
  const claimsDir = path.join(dir, 'claims');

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

  const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
  function readSilenced() {
    const s = readJson(silencedFile);
    return { ids: strings(s && s.ids), series: strings(s && s.series) };
  }
  /** Read just before the write, so a window with an older view can't undo another's change. */
  function changeSilenced(field, value, on) {
    const s = readSilenced();
    const has = s[field].includes(value);
    if (on === has) return;
    s[field] = on ? [...s[field], value] : s[field].filter((x) => x !== value);
    writeJson(silencedFile, s);
  }

  const answerFile = (id) => path.join(answersDir, sha1(id) + '.json');
  function readAnswer(file) {
    const a = readJson(file);
    return a && typeof a === 'object' && typeof a.id === 'string' && typeof a.start === 'number' ? a : null;
  }
  function answerFields(a) {
    const out = {};
    for (const k of FIELDS) if (a[k] !== undefined) out[k] = a[k];
    out.start = a.start;
    return out;
  }

  function state() {
    const s = readSilenced();
    const answers = new Map();
    for (const n of list(answersDir).filter((x) => x.endsWith('.json'))) {
      const a = readAnswer(path.join(answersDir, n));
      if (a) answers.set(a.id, answerFields(a));
    }
    return { silenced: new Set(s.ids), silencedSeries: new Set(s.series), answers };
  }

  function answer(id, start, fields) {
    const file = answerFile(id);
    const stored = readAnswer(file);
    const base = stored && stored.start === start ? stored : { id, start };   // a moved meeting starts afresh
    const next = { ...base };
    for (const k of FIELDS) if (fields && fields[k] !== undefined) next[k] = fields[k];
    if (!stored || JSON.stringify(stored) !== JSON.stringify(next)) writeJson(file, next);
  }

  /** True for the one window that creates the file. */
  function claimDialog(key) {
    try {
      ensure(claimsDir);
      fs.writeFileSync(path.join(claimsDir, sha1(key)), String(key), { flag: 'wx', mode: 0o600 });
      return true;
    } catch (e) {
      if (e && e.code === 'EEXIST') return false;
      throw e;
    }
  }

  /** Drops what belongs to a meeting that is no longer listed or has ended; the silenced list stays. */
  function prune(meetings, at = now()) {
    const live = new Set();
    for (const m of meetings || []) if (m && !(at >= m.end)) live.add(m.id);
    for (const n of list(answersDir).filter((x) => x.endsWith('.json'))) {
      const file = path.join(answersDir, n);
      const a = readAnswer(file);
      if (!a || !live.has(a.id)) fs.rmSync(file, { force: true });
    }
    for (const n of list(claimsDir)) {
      const file = path.join(claimsDir, n);
      let key = '';
      try { key = fs.readFileSync(file, 'utf8'); } catch (e) { continue; }
      if (!key) continue;   // just created, its key not written yet
      const at2 = key.lastIndexOf('@');
      const id = at2 < 0 ? key : key.slice(0, at2);
      if (!live.has(id)) fs.rmSync(file, { force: true });
    }
  }

  // Watching: the folder (silenced.json) and answers/. A store hears its own writes too; listeners re-read.
  const listeners = new Set();
  let watchers = [];
  let timer = null;

  function notify() {
    if (timer) return;
    timer = setTimeout(() => { timer = null; for (const fn of [...listeners]) fn(); }, BURST_MS);
  }
  function open() {
    for (const d of [dir, answersDir]) {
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
  function dispose() { listeners.clear(); stopWatching(); }

  return {
    state,
    silence: (id) => changeSilenced('ids', id, true),
    unsilence: (id) => changeSilenced('ids', id, false),
    silenceSeries: (id) => changeSilenced('series', id, true),
    unsilenceSeries: (id) => changeSilenced('series', id, false),
    answer, claimDialog, prune, onChange, dispose,
  };
}

module.exports = { createReminderStore };
