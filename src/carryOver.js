'use strict';
// The carry-over (docs/notes/131-folders-under-one-name.md): at each start, before any part starts, the few things the
// new version can't fetch again are copied once from the older version's places to the new ones. A file is copied only
// where the new place has none, under a temporary name beside it and linked in, so a window that started at the same
// moment leaves each file once and whole. A thing goes on the record (carried-over.json) once all its files are in
// place, in every place it is kept: the merges noted are kept in each Claude config folder, ~/.claude and each
// profile's. Nothing in an old place is written, moved or deleted; the only deletions are this step's own temporary
// files of dead processes, beside the targets. Only ENOENT and ENOTDIR mean a path isn't there: what can't be checked
// otherwise fails its thing, which stays off the record and is tried again at the next start.
const nodeFs = require('node:fs');
const path = require('node:path');
const { oldPlaces, newPlaces, oldRecords, newRecords, claudeFolders, alive } = require('./places');

const ITEMS = ['jira-seen', 'secret-check', 'handles-key', 'noted-merges'];
const TEMP = /^\..+\.carry-(\d+)-\d+\.tmp$/;
let counter = 0;

const missing = (e) => !!e && (e.code === 'ENOENT' || e.code === 'ENOTDIR');

/** The record: { version: 1, carried: { [item]: 'copied' | 'none' }, installs?: { codeindex?, voice?: { models } } }. */
function readRecord(file, fs = nodeFs) {
  const empty = { version: 1, carried: {} };
  try {
    const r = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!r || typeof r !== 'object' || r.version !== 1 || !r.carried || typeof r.carried !== 'object') return empty;
    const out = { version: 1, carried: { ...r.carried } };
    if (r.installs && typeof r.installs === 'object') out.installs = r.installs;
    return out;
  } catch (e) {
    return empty;
  }
}

/** Every file under `dir` as a path relative to it, leaving out the top-level names in `skip`; none where it is missing. */
function filesUnder(fs, dir, skip = [], rel = '') {
  let entries;
  try {
    entries = fs.readdirSync(path.join(dir, rel), { withFileTypes: true });
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return [];
    throw e;
  }
  const out = [];
  for (const d of entries) {
    if (!rel && skip.includes(d.name)) continue;
    const r = path.join(rel, d.name);
    if (d.isDirectory()) out.push(...filesUnder(fs, dir, skip, r));
    else if (d.isFile()) out.push(r);
  }
  return out;
}

/** Whether `p` is a file: not where it is missing. Throws where it can't be checked. */
function isFile(fs, p) {
  try {
    return fs.statSync(p).isFile();
  } catch (e) {
    if (missing(e)) return false;
    throw e;
  }
}

/** Deletes the temporary files of dead processes in `dir` (and below it, where `deep`). */
function sweep(fs, isAlive, dir, deep) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return;
    throw e;
  }
  for (const d of entries) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) { if (deep) sweep(fs, isAlive, p, deep); continue; }
    const m = TEMP.exec(d.name);
    if (!m || isAlive(Number(m[1]))) continue;
    try {
      fs.unlinkSync(p);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;   // the other window removed it first
    }
  }
}

/** Copies `from` to `to` unless `to` is there. Throws when the copy fails. */
function copyFile(fs, from, to) {
  try {
    fs.lstatSync(to);
    return;
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const bytes = fs.readFileSync(from);
  const dir = path.dirname(to);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  // a name that is free: a file of that name is not this call's (a live process' of the same pid, say) and stays
  let temp;
  for (;;) {
    temp = path.join(dir, `.${path.basename(to)}.carry-${process.pid}-${++counter}.tmp`);
    try {
      fs.writeFileSync(temp, bytes, { mode: 0o600, flag: 'wx' });
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') { try { fs.unlinkSync(temp); } catch (_) { /* not made */ } throw e; }
    }
  }
  try {
    try {
      fs.linkSync(temp, to);
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;   // the other window's copy stays
    }
  } finally {
    try { fs.unlinkSync(temp); } catch (e) { /* already gone */ }
  }
}

function writeRecord(fs, file, record) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = path.join(path.dirname(file), `.${path.basename(file)}.carry-${process.pid}-${++counter}.tmp`);
  try {
    fs.writeFileSync(temp, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(temp, file);
  } catch (e) {
    try { fs.unlinkSync(temp); } catch (_) { /* never made */ }
    throw e;
  }
}

/**
 * The old install of the code index or voice: where its models are, when it has an `installed.json`. Throws where that
 * can't be checked.
 */
function installOf(fs, folder) {
  try {
    fs.statSync(path.join(folder, 'installed.json'));
    return { models: path.join(folder, 'models') };
  } catch (e) {
    if (missing(e)) return null;
    throw e;
  }
}

function carryOver({ home, log = () => {}, alive: isAlive = alive, skip, fs = nodeFs } = {}) {
  const old = oldPlaces(home);
  const now = newPlaces(home);
  const program = skip || require('../parts/agents/src/secretHookInstall').FILES;
  const record = readRecord(now.record, fs);
  const before = JSON.stringify(record);

  // each item: its old folders and new ones, [from, to] for each place it is kept (listed only when it is carried), and
  // its one file (`only`) or, for a folder, the top-level names left out (`skip`)
  const items = {
    'jira-seen': { places: () => [[old.jay, path.dirname(now.jiraSeen)]], only: 'seen.json' },
    'secret-check': { places: () => [[old.secretCheck, now.secretCheck]], skip: program },
    'handles-key': { places: () => [[old.secretWindows, now.secretWindows]], only: 'handles.key' },
    // every Claude config folder's: with a profiles folder that can't be listed, they can't all be found, so none is
    // carried that start
    'noted-merges': { places: () => {
      const unlisted = [];
      const places = claudeFolders(home, fs, unlisted).map((cfg) => [oldRecords(cfg).notedMerges, newRecords(cfg).notedMerges]);
      if (unlisted.length) throw new Error(`${unlisted.join(', ')} can't be listed`);
      return places;
    } },
  };
  const copied = [];
  const failed = [];
  for (const name of ITEMS) {
    if (record.carried[name]) continue;
    const item = items[name];
    try {
      let count = 0;
      for (const [from, to] of item.places()) {
        sweep(fs, isAlive, to, !item.only);
        const files = item.only ? (isFile(fs, path.join(from, item.only)) ? [item.only] : []) : filesUnder(fs, from, item.skip);
        for (const f of files) copyFile(fs, path.join(from, f), path.join(to, f));
        count += files.length;
      }
      record.carried[name] = count ? 'copied' : 'none';
      if (count) copied.push(name);
    } catch (e) {
      failed.push(name);
      log(`The carry-over of ${name} failed: ${e && e.message}`);
    }
  }
  // the old installs, noted once; where one can't be told, there is no word on them that start, which keeps both old
  // installs from the clean-up until each new one is complete, and the next start looks again
  if (!record.installs) {
    try {
      const installs = {};
      for (const k of ['codeindex', 'voice']) {
        const i = installOf(fs, old[k]);
        if (i) installs[k] = i;
      }
      record.installs = installs;
    } catch (e) {
      failed.push('installs');
      log(`The carry-over of installs failed: ${e && e.message}`);
    }
  }
  if (JSON.stringify(record) !== before) writeRecord(fs, now.record, record);
  if (copied.length) log(`Carried over from the old folders: ${copied.join(', ')}.`);
  return { copied, failed };
}

module.exports = { ITEMS, readRecord, carryOver };
