'use strict';
// The state every window's Teams part shares for meeting reminders, in one folder per account:
//   silenced.json            { ids: [], series: [] }
//   answers/<sha1(id)>.json  { id, start, joined?, dismissed?, snoozedUntil?, snoozes? }
//   claims/<sha1(key)>       the claim's key (a dialog is shown once per key across windows)
// No VS Code API here.
const fs = require('node:fs');
const path = require('node:path');
const { sha1, ensure, writeJson, readJson, list, createWatch } = require('./sharedFolder');

const FIELDS = ['joined', 'dismissed', 'snoozedUntil', 'snoozes'];

function createReminderStore({ dir, watch = fs.watch, now = Date.now }) {
  const silencedFile = path.join(dir, 'silenced.json');
  const answersDir = path.join(dir, 'answers');
  const claimsDir = path.join(dir, 'claims');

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

  // the folder (silenced.json) and answers/; a store hears its own writes too
  const { onChange, dispose } = createWatch([dir, answersDir], watch);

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
