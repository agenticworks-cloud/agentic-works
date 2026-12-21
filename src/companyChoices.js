'use strict';
// What the person changed against what the company file says (note 137). A tracked setting the person changed is
// theirs and is kept; one they left alone takes the company file's value. ~/.config/agentic-works/own-choices.json
// holds { chosen: { key: value }, written: { key: value } }: chosen is what the person set, written is what Agentic
// Works last wrote itself (its own write is not a choice).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');

const PART_IDS = ['agents', 'email', 'jira', 'pullRequests', 'repos', 'teams'];

// each tracked setting -> where it is in the company file (`at`: a field, and a key within it) and the values it
// takes (`is`). TRACKED reads the company's value from there; companyField (Publish) writes a choice back to it.
const isBoolean = (v) => typeof v === 'boolean';
const FIELDS = {};
for (const id of PART_IDS) FIELDS[`agenticWorks.${id}.enabled`] = { at: ['parts', id], is: isBoolean };
FIELDS['workbench.statusBar.visible'] = { at: ['statusBar'], is: isBoolean };
FIELDS['agenticWorks.agents.claudeTabButton'] = { at: ['newTabs', 'claude'], is: isBoolean };
FIELDS['agenticWorks.agents.codexTabButton'] = { at: ['newTabs', 'codex'], is: isBoolean };
FIELDS['agenticWorks.getStarted.stepsOff'] = { at: ['stepsOff'], is: Array.isArray };   // null: the company sets nothing; []: every step shows
// The activity bar, by the company file's names: one key, the whole list of shown icons in order (a change to any
// icon makes the whole bar the person's). No VS Code setting: it is in VS Code's state database, read at start and
// written by a helper once VS Code has exited (activityBarAtStart).
const ACTIVITY_BAR = 'activityBar';
FIELDS[ACTIVITY_BAR] = { at: ['activityBar'], is: (v) => Array.isArray(v) && v.every((x) => typeof x === 'string'), setting: false };

// each tracked setting -> its value in the company file (undefined: the company sets nothing)
const TRACKED = {};
for (const [key, { at, is }] of Object.entries(FIELDS)) {
  TRACKED[key] = (c) => {
    let v = c;
    for (const k of at) v = v !== null && typeof v === 'object' ? v[k] : undefined;
    return is(v) ? v : undefined;
  };
}
// the tracked keys that are VS Code settings (the configuration's change events, applyCompany)
const SETTINGS = Object.keys(FIELDS).filter((key) => FIELDS[key].setting !== false);

// Agentic Works' own default where it is not VS Code's: the installer hides the status bar, so with no company value,
// a bar turned on is the person's change (VS Code's default, on, would read it as no change)
const OWN_DEFAULTS = { 'workbench.statusBar.visible': false };

// the default a value is weighed against when the company sets nothing: Agentic Works' own, else VS Code's
function defaultFor(key, vscodeDefault) {
  return Object.prototype.hasOwnProperty.call(OWN_DEFAULTS, key) ? OWN_DEFAULTS[key] : vscodeDefault;
}

function companyValue(company, key) {
  return Object.prototype.hasOwnProperty.call(TRACKED, key) ? TRACKED[key](company || {}) : undefined;
}

// a tracked setting -> its place in the company file, as keys (['parts', 'jira']); undefined when it isn't tracked
function companyField(key) {
  return Object.prototype.hasOwnProperty.call(FIELDS, key) ? FIELDS[key].at.slice() : undefined;
}

function choicesFile({ home = os.homedir() } = {}) {
  return path.join(home, '.config', 'agentic-works', 'own-choices.json');
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// a missing or unreadable file reads as nothing chosen, nothing written; never throws
function readChoices(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!isObject(data)) return { chosen: {}, written: {} };
    return { chosen: isObject(data.chosen) ? data.chosen : {}, written: isObject(data.written) ? data.written : {} };
  } catch {
    return { chosen: {}, written: {} };
  }
}

// mode 0600, written to a temp file and renamed in
function writePrivate(file, text) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(file)}.${process.pid}.${Date.now()}.tmp`);
  try {
    fs.writeFileSync(tmp, text, { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, file);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* not there */ }
    throw err;
  }
}

function writeChoices(file, data) {
  writePrivate(file, `${JSON.stringify({ chosen: data.chosen || {}, written: data.written || {} }, null, 2)}\n`);
}

// A setting now holds `value`. When that is not what Agentic Works wrote, it is the person's choice, unless it is the
// company's value (or, with the company setting nothing, Agentic Works' own default): then the company is followed again.
function noteChange(data, key, value, company, defaultValue) {
  if (!Object.prototype.hasOwnProperty.call(TRACKED, key)) return data;
  data.chosen = data.chosen || {};
  data.written = data.written || {};
  const theirs = companyValue(company, key);
  const follows = theirs === undefined ? isDeepStrictEqual(value, defaultValue) : isDeepStrictEqual(value, theirs);
  if (follows) delete data.chosen[key];
  else if (!(Object.prototype.hasOwnProperty.call(data.written, key) && isDeepStrictEqual(value, data.written[key]))) data.chosen[key] = value;   // Agentic Works' own write is no choice
  return data;
}

// The company file was just published (read back): choices equal to its values are dropped, then each tracked setting
// the person did not choose takes the company's value. `written` is set before update() runs, so the change event it
// fires is recognised as Agentic Works' own (persist(data), when given, puts it in the file first: another window
// sees the event too). A failed update is not recorded and does not stop the others.
async function applyCompany(data, company, { current, update, persist }) {
  data.chosen = data.chosen || {};
  data.written = data.written || {};
  for (const key of SETTINGS) {
    const theirs = companyValue(company, key);
    if (theirs !== undefined && Object.prototype.hasOwnProperty.call(data.chosen, key) && isDeepStrictEqual(data.chosen[key], theirs)) delete data.chosen[key];
  }
  for (const key of SETTINGS) {
    const theirs = companyValue(company, key);
    if (theirs === undefined || Object.prototype.hasOwnProperty.call(data.chosen, key)) continue;
    if (isDeepStrictEqual(current(key), theirs)) continue;
    const before = data.written[key];
    const had = Object.prototype.hasOwnProperty.call(data.written, key);
    data.written[key] = theirs;
    try {
      if (persist) persist(data);   // in the file before the write, for another window's change event
      await update(key, theirs);
    } catch {
      if (had) data.written[key] = before; else delete data.written[key];
    }
  }
  return data;
}

// ---- The activity bar (note 137). VS Code keeps it in its state database and writes that back from memory when it
// exits, so a write while it runs is lost: src/activity-bar.py, spawned detached, waits for VS Code's main process to
// exit and then writes. One helper waits at a time: the lock file holds its pid and the bar it will write.

function activityBarLock({ home = os.homedir() } = {}) {
  return path.join(home, '.config', 'agentic-works', 'activity-bar.lock');
}

// { pid, wanted }, plus `skipped: true` when the helper found the person had changed the bar while it waited and so
// wrote nothing (src/activity-bar.py marks it); null when there is no lock or it can't be read
function readLock(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!isObject(data) || !Number.isInteger(data.pid) || data.pid <= 0 || !FIELDS[ACTIVITY_BAR].is(data.wanted)) return null;
    return data.skipped === true ? { pid: data.pid, wanted: data.wanted, skipped: true } : { pid: data.pid, wanted: data.wanted };
  } catch {
    return null;
  }
}

function writeLock(file, { pid, wanted }) {
  writePrivate(file, `${JSON.stringify({ pid, wanted })}\n`);
}

function removeLock(file) {
  try { fs.unlinkSync(file); } catch { /* not there */ }
}

// True while pid runs and is the helper: a pid used again by another program is not (it must never be stopped). Async:
// without /proc (macOS), `ps` answers, given half a second; the extension host never waits on it.
async function helperAlive(pid) {
  try {
    process.kill(pid, 0);
  } catch (err) {
    if (!err || err.code !== 'EPERM') return false;
  }
  try {
    return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('activity-bar.py');
  } catch { /* no /proc (macOS), or gone */ }
  return new Promise((resolve) => {
    require('node:child_process').execFile('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8', timeout: 500 },
      (err, stdout) => resolve(!err && String(stdout).includes('activity-bar.py')));
  });
}

function stopHelper(pid) {
  try { process.kill(pid, 'SIGTERM'); } catch { /* gone */ }
}

// At start: the bar as VS Code has it now (`read`, async: null when it can't be read, and then nothing happens). The
// first read is the baseline (written), not a choice; after that, a bar that is not what Agentic Works wrote is the
// person's (noteChange), unless it is the company's. A bar Agentic Works handed a helper that has not been written yet
// (the helper waits, or is gone without writing) is no choice either; but one the helper did not write because the
// person changed the bar while it waited (its lock marked skipped) is: the bar as it is now is theirs. Then, with no
// choice and a company bar other than the one shown, `spawn(wanted, current)` starts the helper (returns its pid;
// nothing, or a throw, when it could not; `current` is what it expects to find), the lock takes its pid, and written
// the company's bar. A helper already waiting with the same bar is left; one with another bar, or one no longer
// needed, is stopped. `alive(pid)` may be async. `persist(data)` saves the record when it changed. `reread()`, when
// given, returns the record afresh once the bar is read: a choice recorded meanwhile (the read may take seconds) is
// then not written over.
async function activityBarAtStart(data, company, { read, spawn, persist, reread, lockFile = activityBarLock(), alive = helperAlive, kill = stopHelper }) {
  const current = await read();
  if (!FIELDS[ACTIVITY_BAR].is(current)) return data;
  if (reread) {
    const now = reread();
    data.chosen = now.chosen;
    data.written = now.written;
  }
  data.chosen = data.chosen || {};
  data.written = data.written || {};
  const before = JSON.stringify(data);
  const has = (o) => Object.prototype.hasOwnProperty.call(o, ACTIVITY_BAR);
  const lock = readLock(lockFile);
  const pending = lock && !lock.skipped && await alive(lock.pid) ? lock : null;
  if (!has(data.written)) {
    data.written[ACTIVITY_BAR] = current;
  } else if (lock && !lock.skipped && isDeepStrictEqual(lock.wanted, data.written[ACTIVITY_BAR]) && !isDeepStrictEqual(current, lock.wanted)) {
    if (!pending) data.written[ACTIVITY_BAR] = current;   // gone without writing: the bar as it is is the baseline again
  } else {
    noteChange(data, ACTIVITY_BAR, current, company, undefined);
  }
  if (lock && !pending) removeLock(lockFile);
  const wanted = has(data.chosen) ? undefined : companyValue(company, ACTIVITY_BAR);
  if (wanted === undefined || isDeepStrictEqual(wanted, current)) {
    if (pending) {
      kill(pending.pid);
      removeLock(lockFile);
      data.written[ACTIVITY_BAR] = current;
    }
  } else if (pending && isDeepStrictEqual(pending.wanted, wanted)) {
    data.written[ACTIVITY_BAR] = wanted;
  } else {
    if (pending) {
      kill(pending.pid);
      removeLock(lockFile);
      data.written[ACTIVITY_BAR] = current;
    }
    let pid = null;
    try { pid = spawn(wanted, current); } catch { pid = null; }
    if (Number.isInteger(pid) && pid > 0) {
      writeLock(lockFile, { pid, wanted });
      data.written[ACTIVITY_BAR] = wanted;
    }
  }
  if (persist && JSON.stringify(data) !== before) persist(data);
  return data;
}

module.exports = { TRACKED, SETTINGS, ACTIVITY_BAR, companyValue, companyField, defaultFor, choicesFile, readChoices, writeChoices, noteChange,
  applyCompany, activityBarLock, readLock, writeLock, activityBarAtStart };
