'use strict';
// What the person changed against what the company file says (note 822). A tracked setting the person changed is
// theirs and is kept; one they left alone takes the company file's value. Each install (installOf) keeps a record,
// { userDir, chosen: { key: value }, written: { key: value } }: userDir is the User folder of the VS Code whose settings
// it is about, chosen is what the person set, written is what is no choice of theirs: what Agentic Works last wrote
// itself, or the company's value where a setting had it already. The installer reads userDir and chosen too
// (agentic-works-install-helper, _own_choices).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { TRIM_LEAST } = require('./company');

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
// big old transcripts trimmed (note 280): the switch, and the days and MB it goes by, each a choice of its own
FIELDS['agents.trimTranscripts.enabled'] = { at: ['trimTranscripts', 'enabled'], is: isBoolean };
for (const [k, least] of Object.entries(TRIM_LEAST)) FIELDS[`agents.trimTranscripts.${k}`] = { at: ['trimTranscripts', k], is: (v) => typeof v === 'number' && v >= least };
// how the names of the company's meeting rooms start, for Teams' New meeting (note 313)
FIELDS['teams.calendar.rooms'] = { at: ['teams', 'rooms'], is: (v) => typeof v === 'string' && v !== '' };
// the long-lived part of the tools' sign-ins kept in VS Code's storage (note 140)
FIELDS['agenticWorks.keepSignIns'] = { at: ['keepSignIns'], is: isBoolean };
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

const hasOwn = (o, key) => Object.prototype.hasOwnProperty.call(o, key);
const configDir = (home) => path.join(home, '.config', 'agentic-works');

// An install: one profile of one VS Code or, with VS Code in a browser, that browser. Each has its own icons and extension
// state (globalState), and so a record of its own, by an id kept in that state: its folder of global storage doesn't tell
// profiles apart. Its settings may be another's too (every browser on one code-server, a profile that uses the default
// one's): fromRecords. { id, choices: its record, lock: its activity bar helper's, userDir: the VS Code's User folder,
// null without a storage folder }.
const INSTALL_ID_KEY = 'agenticWorks.installId';   // src/activity-bar.py finds the profile's database by it
const INSTALL_ID = /^[0-9a-f]{16}$/;
function installOf(context, { home = os.homedir(), log = () => {} } = {}) {
  let id = context.globalState.get(INSTALL_ID_KEY);
  if (typeof id !== 'string' || !INSTALL_ID.test(id)) {
    id = randomBytes(8).toString('hex');
    Promise.resolve(context.globalState.update(INSTALL_ID_KEY, id))
      .catch((err) => log(`Company choices: this install's id could not be kept: ${(err && err.message) || err}`));
  }
  const at = (ext) => path.join(configDir(home), 'own-choices', `${id}.${ext}`);
  const storage = context.globalStorageUri && context.globalStorageUri.fsPath;
  return { id, choices: at('json'), lock: at('lock'), userDir: storage ? path.dirname(path.dirname(storage)) : null };
}

// The one record, and the one lock, that every VS Code of a home shared in 1.1.51 to 1.1.54
function sharedFiles({ home = os.homedir() } = {}) {
  return { choices: path.join(configDir(home), 'own-choices.json'), lock: path.join(configDir(home), 'activity-bar.lock') };
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// a missing or unreadable file reads as nothing chosen, nothing written; never throws. The record all shared before names
// no userDir
function readChoices(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!isObject(data)) return { chosen: {}, written: {} };
    return { ...(typeof data.userDir === 'string' ? { userDir: data.userDir } : {}),
      chosen: isObject(data.chosen) ? data.chosen : {}, written: isObject(data.written) ? data.written : {} };
  } catch {
    return { chosen: {}, written: {} };
  }
}

// Every record of a home, the one changed last first: each install's, and the one all shared before
function allRecords({ home = os.homedir() } = {}) {
  const dir = path.join(configDir(home), 'own-choices');
  let names = [];
  try { names = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && INSTALL_ID.test(f.slice(0, -5))); } catch { /* none yet */ }
  const changed = (file) => { try { return fs.statSync(file).mtimeMs; } catch { return 0; } };
  return [...names.map((f) => path.join(dir, f)), sharedFiles({ home }).choices]
    .map((file) => ({ ...readChoices(file), at: changed(file) }))
    .sort((a, b) => b.at - a.at);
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
  writePrivate(file, `${JSON.stringify({ userDir: data.userDir, chosen: data.chosen || {}, written: data.written || {} }, null, 2)}\n`);
}

// One change to an install's record, made by change(data) on what the file holds by now: another window, or an event
// since, may have changed it. Written only where that changed something: fromRecords goes by which was changed last
function changeChoices({ choices, userDir }, change) {
  const data = readChoices(choices);
  const before = JSON.stringify(data);
  change(data);
  if (JSON.stringify(data) !== before) writeChoices(choices, { ...data, userDir });
}

// A tracked setting as `config` (vscode.workspace.getConfiguration()) has it: the person's own value, or its default
// where it isn't set; and the value that counts as no change when the company sets nothing
function settingNow(config, key) {
  const info = config.inspect ? config.inspect(key) : null;
  const set = Boolean(info) && info.globalValue !== undefined;
  const value = set ? info.globalValue : (info ? info.defaultValue : config.get(key));
  return { value, set, byDefault: defaultFor(key, info ? info.defaultValue : undefined) };
}

// whether a value is the company's or, with the company setting nothing, Agentic Works' own default
function follows(key, value, company, defaultValue) {
  const theirs = companyValue(company, key);
  return isDeepStrictEqual(value, theirs === undefined ? defaultValue : theirs);
}

// A setting now holds `value`. When that is not what Agentic Works wrote, it is the person's choice, unless it follows the
// company: then it counts as written, whoever set it, and a choice recorded before is dropped. Agentic Works writes nothing
// over a choice, so with one recorded, a value it once wrote is the person's too.
function noteChange(data, key, value, company, defaultValue) {
  if (!Object.prototype.hasOwnProperty.call(TRACKED, key)) return data;
  data.chosen = data.chosen || {};
  data.written = data.written || {};
  const own = !hasOwn(data.chosen, key) && hasOwn(data.written, key) && isDeepStrictEqual(value, data.written[key]);
  if (follows(key, value, company, defaultValue)) {
    delete data.chosen[key];
    data.written[key] = value;
  } else if (!own) data.chosen[key] = value;
  return data;
}

// At each start: whose a value is that doesn't follow the company, when it isn't the choice recorded here. Another
// install may share these settings, and only those open as the person changes one record it: the home's records say
// (`records()`, allRecords, read only when needed), of those that have the value the one changed last. Chosen there, it
// is the person's here too; written, it is no choice, and one recorded here before is dropped. A record that names another
// User folder than `userDir`, this VS Code's, is about other settings: it counts only when none about these has the
// value, and only for a setting set here, which may have come with a copy of them. One that isn't set here takes no
// choice away: a settings file broken for the moment reads as the defaults. `now(key)` is settingNow's. The bar is left
// out: it is one profile's.
function fromRecords(data, company, now, records, userDir) {
  let all = null;
  for (const key of SETTINGS) {
    const { value, set, byDefault } = now(key);
    const same = (o) => hasOwn(o, key) && isDeepStrictEqual(o[key], value);
    if (same(data.chosen) || follows(key, value, company, byDefault)) continue;
    all = all || records();
    const known = all.filter((r) => same(r.chosen) || same(r.written));
    const here = known.find((r) => !r.userDir || r.userDir === userDir);
    const last = here || (set ? known[0] : undefined);
    if (last && same(last.chosen)) data.chosen[key] = value;
    else if (here && set) delete data.chosen[key];
  }
  return data;
}

// For Publish: the choices as the settings have them now. One may have been changed again where this install didn't see it
// (closed at the time).
function choicesNow(data, company, now) {
  for (const key of SETTINGS) {
    if (!hasOwn(data.chosen, key)) continue;
    const { value, byDefault } = now(key);
    noteChange(data, key, value, company, byDefault);
  }
  return data;
}

// At each start: a choice equal to the company's value is dropped, and each tracked setting the person did not choose takes
// the company's value. All of those are noted as written, one that has the value already too (as in noteChange), before
// the first update() runs: the change event an update fires reads the record, here and in another window, and must find
// it Agentic Works' own. An update that fails is taken out again and does not stop the others. `record(change)` is
// changeChoices, on this install's record.
async function applyCompany(record, company, { current, update }) {
  const writes = [];
  record((data) => {
    for (const key of SETTINGS) {
      const theirs = companyValue(company, key);
      if (theirs === undefined) continue;
      if (hasOwn(data.chosen, key) && !isDeepStrictEqual(data.chosen[key], theirs)) continue;
      delete data.chosen[key];
      if (!isDeepStrictEqual(current(key), theirs)) writes.push({ key, theirs, before: data.written[key] });
      data.written[key] = theirs;
    }
  });
  for (const { key, theirs, before } of writes) {
    try {
      await update(key, theirs);
    } catch {
      record((data) => { data.written[key] = before; });   // undefined, with none before: left out of the file
    }
  }
}

// ---- The activity bar (note 822). VS Code keeps it in its state database and writes that back from memory when it
// exits, so a write while it runs is lost: src/activity-bar.py, spawned detached, waits for VS Code's main process to
// exit and then writes. One helper waits at a time for an install: its lock holds the helper's pid, the bar it will write
// and the one it expects to find.

// { pid, wanted, expect }, plus `skipped: true` when the helper found the person had changed the bar while it waited and
// so wrote nothing (src/activity-bar.py marks it). The lock all shared before has no `expect`. null when there is no lock
// or it can't be read
function readLock(file) {
  try {
    const { pid, wanted, expect, skipped } = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Number.isInteger(pid) || pid <= 0 || !FIELDS[ACTIVITY_BAR].is(wanted)) return null;
    return { pid, wanted, expect, ...(skipped === true ? { skipped } : {}) };
  } catch {
    return null;
  }
}

function writeLock(file, { pid, wanted, expect }) {
  writePrivate(file, `${JSON.stringify({ pid, wanted, expect })}\n`);
}

function removeLock(file) {
  try { fs.unlinkSync(file); } catch { /* not there */ }
}

// The command line of the helper that runs as pid, its arguments apart by a NUL (/proc) or a space (ps): '' when it is
// gone, or the pid is another program's by now (which must never be stopped). Async: without /proc (macOS), `ps`
// answers, given half a second; the extension host never waits on it.
async function helperCommand(pid) {
  try {
    process.kill(pid, 0);
  } catch (err) {
    if (!err || err.code !== 'EPERM') return '';
  }
  let command;
  try {
    command = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8');
  } catch {   // no /proc (macOS), or gone
    command = await new Promise((resolve) => {
      require('node:child_process').execFile('ps', ['-ww', '-o', 'command=', '-p', String(pid)], { encoding: 'utf8', timeout: 500 },   // -ww: whole, however long
        (err, stdout) => resolve(err ? '' : String(stdout)));
    });
  }
  return command.includes('activity-bar.py') ? command : '';
}

// whether the helper a lock names still waits: by now its pid may be another install's helper, with a lock of its own
async function helperAlive(pid, lockFile) {
  return (await helperCommand(pid)).includes(path.basename(lockFile));
}

function stopHelper(pid) {
  try { process.kill(pid, 'SIGTERM'); } catch { /* gone */ }
}

// A helper of 1.1.51 to 1.1.54 (the shared lock's) that waits for this VS Code, `mainPid`, to quit would write the bar
// by its old reading and, in a window on another profile, into the default profile's: stopped. One that waits for
// another VS Code is that one's, and left.
async function stopSharedHelper({ home, mainPid = process.ppid, command = helperCommand, kill = stopHelper } = {}) {
  const { lock: file } = sharedFiles({ home });
  const lock = readLock(file);
  if (!lock || !new RegExp(`--after-pid[\\0 ]${mainPid}(?!\\d)`).test(await command(lock.pid))) return;
  kill(lock.pid);
  removeLock(file);
}

// At start: the bar as VS Code has it now (`read`, async: null when it can't be read, and then nothing happens). The
// first read is the baseline (written), not a choice; after that, a bar that is not what Agentic Works wrote is the
// person's (noteChange), unless it is the company's. A bar Agentic Works handed a helper that has not been written yet
// (the helper waits, or is gone without writing) is no choice either, while it is the one that helper expects. One the
// person changed since is theirs; so is one the helper found changed, and left (its lock marked skipped). Then, with no
// choice and a company bar other than the one shown, `spawn(wanted, current)` starts the helper (returns its pid;
// nothing, or a throw, when it could not; `current` is what it expects to find), the lock takes its pid, and written
// the company's bar. A helper already waiting with the same bar is left; one with another bar, or one no longer
// needed, is stopped. `alive(pid, lockFile)` may be async. The record (`record`, as applyCompany's) is opened once the
// waiting is over: reading the bar may take seconds, and a change recorded meanwhile stays.
async function activityBarAtStart(record, company, { read, spawn, lockFile, alive = helperAlive, kill = stopHelper }) {
  const current = await read();
  if (!FIELDS[ACTIVITY_BAR].is(current)) return;
  const lock = readLock(lockFile);
  const pending = lock && !lock.skipped && await alive(lock.pid, lockFile);
  record((data) => {
    const has = (o) => hasOwn(o, ACTIVITY_BAR);
    const unwritten = lock && !lock.skipped && isDeepStrictEqual(current, lock.expect);
    if (!has(data.written) || unwritten) data.written[ACTIVITY_BAR] = current;
    else noteChange(data, ACTIVITY_BAR, current, company, undefined);
    const wanted = has(data.chosen) ? undefined : companyValue(company, ACTIVITY_BAR);
    const needed = wanted !== undefined && !isDeepStrictEqual(wanted, current);
    const kept = needed && pending && isDeepStrictEqual(lock.wanted, wanted);   // the helper that waits will write it
    if (pending && !kept) kill(lock.pid);
    if (lock && !kept) removeLock(lockFile);
    if (!needed) return;
    if (!kept) {
      let pid = null;
      try { pid = spawn(wanted, current); } catch { /* none, as with no pid: the next start tries again */ }
      if (!Number.isInteger(pid) || pid <= 0) return;
      writeLock(lockFile, { pid, wanted, expect: current });
    }
    data.written[ACTIVITY_BAR] = wanted;
  });
}

module.exports = { TRACKED, SETTINGS, ACTIVITY_BAR, INSTALL_ID_KEY, companyValue, companyField, defaultFor, installOf, sharedFiles, allRecords,
  readChoices, writeChoices, changeChoices, settingNow, noteChange, fromRecords, choicesNow, applyCompany, readLock, writeLock,
  activityBarAtStart, helperAlive, stopSharedHelper };
