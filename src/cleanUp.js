'use strict';
// The clean-up (docs/notes/131-folders-under-one-name.md): once nothing older than this version is installed or running,
// the older version's places are deleted, its records in each Claude config folder (~/.claude's and each profile's)
// among them. It runs once the parts have started (src/extension.js) and at uninstall (src/uninstall.js). A place that
// holds what isn't carried over yet stays: a thing off the carry-over's record, the code index's or voice's old install
// until the new folder has its own, the old secret check while a Claude settings file that couldn't be changed may still
// run it, and the old own skills' record until the new one is there. Where a check can't tell, a hold keeps. The new
// places and the temp folder are never touched; an old place that is a link goes as a link. Each deletion is tried on
// its own: one that fails stays, and the log says why.
const nodeFs = require('node:fs');
const path = require('node:path');
const { oldPlaces, newPlaces, oldRecords, claudeFolders, alive: aliveDefault } = require('./places');
const { readRecord } = require('./carryOver');
const { olderInstalled, olderRunning } = require('./olderVersions');
const { OWN_RECORD } = require('./skills');
const { removeOldEntries } = require('../parts/agents/src/secretHookInstall');

// The old places, in the order they go after the records in each Claude config folder: the old own skills' record, the
// parts' folders, the two in the new cache folder, then the old share folder (each entry, then the folder once empty)
const PLACES = ['ownSkillsRecord', 'chirp', 'cacheKestrel', 'cachePerch', 'jay', 'email', 'repoPages', 'sharePerch'];
// why a settings file couldn't be changed, by removeOldEntries' reason
const UNCHANGED = { readOnly: 'read-only', unreadable: "can't be read", notPlain: 'not plain JSON' };

const missing = (e) => !!e && (e.code === 'ENOENT' || e.code === 'ENOTDIR');

/**
 * Whether something is at old place `p`; what can't be checked counts as there (only ENOENT and ENOTDIR mean it isn't),
 * so its deletion is tried, and fails and is logged where it can't be done.
 */
function there(fs, p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch (e) {
    return !missing(e);
  }
}

/**
 * Whether new place `p`, which a hold waits for, is surely there; what can't be checked counts as missing, so the hold
 * keeps.
 */
function surelyThere(fs, p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch (e) {
    return false;
  }
}

/** Whether `p` is a folder itself, not a link to one. */
function isFolder(fs, p) {
  try {
    return fs.lstatSync(p).isDirectory();
  } catch (e) {
    return false;
  }
}

/** Whether `p` is a link, whatever it points at, or at nothing. */
function isLink(fs, p) {
  try {
    return fs.lstatSync(p).isSymbolicLink();
  } catch (e) {
    return false;
  }
}

/** A path as the log names it: ~/ and where it is in the home; one outside the home as it is. */
function shown(home, p) {
  const rel = path.relative(home, p);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? `~/${rel.split(path.sep).join('/')}` : p;
}

/** "a", "a and b", "a, b and c". */
function listed(items) {
  return items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0];
}

/**
 * The Claude settings files the clean-up knows: ~/.claude's, $CLAUDE_CONFIG_DIR's, and each Agentic Works profile's
 * (the Claude config folders, src/places.js); those there, each once by the file it really is, so a link to one already
 * named is left out. One that is there but can't be followed is named as it is: removeOldEntries then says it can't be
 * read. A profiles folder that can't be listed goes into `unreadable`, when given: its settings files can't be known.
 */
function settingsFiles({ home, env = {}, unreadable = [] }) {
  const [own, ...profiles] = claudeFolders(home, nodeFs, unreadable);   // ~/.claude's first
  const folders = [own, ...(env.CLAUDE_CONFIG_DIR ? [env.CLAUDE_CONFIG_DIR] : []), ...profiles];
  const files = folders.map((cfg) => path.join(cfg, 'settings.json'));
  const seen = new Set();
  const out = [];
  for (const file of files) {
    let real;
    try {
      real = nodeFs.realpathSync(file);
    } catch (e) {
      if (missing(e)) continue;
      real = path.resolve(file);
    }
    if (seen.has(real)) continue;
    seen.add(real);
    out.push(file);
  }
  return out;
}

/**
 * Deletes the older version's places once nothing older is installed (`installed`, src/olderVersions.js), no list of
 * installed extensions is unreadable, and no older window may run (`running`, with `alive`). With no old place there,
 * it looks at nothing. `env` is the environment whose CLAUDE_CONFIG_DIR names a settings file; `fs`, Node's unless a
 * test makes a deletion fail. Returns { kept, deleted }: the old places left, and those deleted.
 */
function cleanUp({ home, env = {}, log = () => {}, alive = aliveDefault, installed = olderInstalled, running = olderRunning, fs = nodeFs }) {
  const old = oldPlaces(home);
  const now = newPlaces(home);
  // the records in each Claude config folder, ~/.claude's first, then the rest
  const records = claudeFolders(home, fs).map(oldRecords);
  const places = [...records.flatMap((r) => [r.itemClaims, r.openTabs, r.notedMerges]), ...PLACES.map((k) => old[k])];
  const present = places.filter((p) => there(fs, p));
  if (!present.length) return { kept: [], deleted: [] };

  const { older, unreadable } = installed({ home });
  const live = running({ home, alive });
  if (older.length || unreadable.length || live.length) {
    const why = [
      ...older.map((o) => `${o.id}${o.version ? ` ${o.version}` : ''} is installed (${shown(home, o.list)})`),
      ...unreadable.map((list) => `${shown(home, list)} can't be read`),
      ...live.map((r) => (r.pid ? `an older window is still running (process ${r.pid}, ${shown(home, r.file)})` : `${shown(home, r.file)} can't be read`)),
    ];
    log(`Kept the old folders: ${why.join('; ')}.`);
    return { kept: present, deleted: [] };
  }

  const record = readRecord(now.record, fs);
  const off = (item) => !record.carried[item];
  const deleted = [];
  const kept = [];   // { place, why }
  const remove = (place) => {
    try {
      // a link, the link only: rmSync would follow it to see what is there, and leave one that points at nothing
      if (isLink(fs, place)) fs.unlinkSync(place); else fs.rmSync(place, { recursive: true, force: true });
      deleted.push(place);
    } catch (e) {
      kept.push({ place, why: `which couldn't be deleted: ${e.message}` });
    }
  };

  // the older entries out of each settings file; one that couldn't be changed may still run the old secret check, and
  // so may those of a profiles folder that can't be listed
  const unchanged = [];
  const unlisted = [];
  for (const file of settingsFiles({ home, env, unreadable: unlisted })) {
    let r;
    try { r = removeOldEntries(file); } catch (e) { r = { ok: false }; }
    if (!r.ok) unchanged.push(`${shown(home, file)} (${UNCHANGED[r.reason] || "can't be changed"})`);
  }
  for (const dir of unlisted) unchanged.push(`the settings files in ${shown(home, dir)} (can't be read)`);

  // what an old place holds that isn't carried over yet, for each that keeps it; a new place it waits for that can't be
  // checked counts as missing
  const newRecord = path.join(home, OWN_RECORD);
  const until = (item) => off(item) && `until ${item} is carried over`;
  // the code index's or voice's old install, while the record names it (or has no word yet) and the new one isn't done
  const installing = (k) => (!record.installs || record.installs[k]) && !surelyThere(fs, path.join(now[k], 'installed.json'));
  const holds = {
    ...Object.fromEntries(records.map((r) => [r.notedMerges, until('noted-merges')])),
    [old.ownSkillsRecord]: !surelyThere(fs, newRecord) && `waiting for ${shown(home, newRecord)}, the own skills' new record`,
    [old.jay]: until('jira-seen'),
    [old.secretCheck]: until('secret-check') || (unchanged.length > 0 && `which ${listed(unchanged)} may still run`),
    [old.secretWindows]: until('handles-key'),
    [old.codeindex]: installing('codeindex') && 'until code search is set up in its new folder',
    [old.voice]: installing('voice') && 'until voice input is set up in its new folder',
  };
  const keep = (place) => kept.push({ place, why: holds[place] });

  for (const p of present) {
    if (p !== old.sharePerch) {
      if (holds[p]) keep(p); else remove(p);
      continue;
    }
    // the old share folder: each entry but those kept, then the folder itself once empty. A link there is never gone
    // through: it goes as a link when nothing in it is kept, and stays whole when something is
    const held = [old.secretCheck, old.secretWindows, old.codeindex, old.voice].filter((p) => holds[p] && there(fs, p));
    if (!isFolder(fs, old.sharePerch)) {
      if (held.length) held.forEach(keep); else remove(old.sharePerch);
      continue;
    }
    let names;
    try {
      names = fs.readdirSync(old.sharePerch).sort();
    } catch (e) {
      kept.push({ place: old.sharePerch, why: `which couldn't be read: ${e.message}` });
      continue;
    }
    const from = deleted.length;
    for (const name of names) {
      const p = path.join(old.sharePerch, name);
      if (held.includes(p)) keep(p); else remove(p);
    }
    if (deleted.length - from < names.length) continue;   // something in it stays
    try {
      fs.rmdirSync(old.sharePerch);
      deleted.splice(from, names.length, old.sharePerch);   // the log names the folder alone
    } catch (e) {
      kept.push({ place: old.sharePerch, why: `which couldn't be deleted: ${e.message}` });
    }
  }

  if (deleted.length) log(`Deleted the old folders: ${deleted.map((p) => shown(home, p)).join(', ')}.`);
  if (kept.length) log(`Kept the old folders: ${kept.map((k) => `${shown(home, k.place)}, ${k.why}`).join('; ')}.`);
  return { kept: kept.map((k) => k.place), deleted };
}

module.exports = { settingsFiles, cleanUp };
