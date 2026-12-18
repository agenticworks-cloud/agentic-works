'use strict';
// The look (docs/notes/131-folders-under-one-name.md): is anything older than this version installed, in any kind of
// VS Code, or still running? Only when nothing is may the clean-up delete the old folders. When in doubt it says older:
// a list it can't read is reported as unreadable, a package.json it can't read counts as older, a folder it can't check
// counts as installed, an old folder it can't read may be running. Only ENOENT and ENOTDIR mean "not there".
// Each function takes an `fs` option (default Node's), so a test can make a call fail.
const fs = require('node:fs');
const path = require('node:path');
const { oldPlaces, oldRecords, claudeFolders, alive: aliveDefault } = require('./places');

/** The value of `agenticWorksFolders` in the package.json of an Agentic Works or Audio that writes the new folders. */
const FOLDERS = 2;
/** The extensions of this family: older only when their package.json doesn't say they write the new folders. */
const OURS = ['agenticworks.agentic-works', 'agenticworks.agentic-works-audio'];
/** The extensions this one came from: any of them installed is older. */
const STANDALONE = ['seanahn.perch', 'seanahn.perch-audio', 'seanahn.chirp', 'seanahn.jay', 'seanahn.jay-spike',
  'seanahn.kestrel', 'seanahn.kestrel-prs', 'seanahn.gannet', 'fennets.perch', 'fennets.perch-audio'];

const missing = (e) => !!e && (e.code === 'ENOENT' || e.code === 'ENOTDIR');

/**
 * The folders in a folder. None when it is missing; when it is there but can't be listed, none too, and the folder goes
 * into `unreadable` (the lists of the callers hold it, and reading it as a list fails, so it is reported unreadable).
 */
function subfolders(fsys, dir, unreadable) {
  try {
    return fsys.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() || e.isSymbolicLink()).map((e) => path.join(dir, e.name));
  } catch (e) {
    if (!missing(e)) unreadable.push(dir);
    return [];
  }
}

/** Each `extensions.json` of a VS Code of any kind: `~/.<x>/extensions/`, `~/.local/share/<x>/extensions/` and `~/.local/share/agentic-works/<x>/extensions/`. */
function extensionLists(home, fsys = fs) {
  const share = path.join(home, '.local', 'share');
  const lists = []; // a parent that can't be listed is among them
  const kinds = [
    ...subfolders(fsys, home, lists).filter((d) => path.basename(d).startsWith('.')),
    ...subfolders(fsys, share, lists),
    ...subfolders(fsys, path.join(share, 'agentic-works'), lists),
  ];
  for (const d of kinds) {
    const extensions = path.join(d, 'extensions');
    try {
      fsys.statSync(extensions);
    } catch (e) {
      continue; // none, or a folder that can't be entered: not a VS Code's
    }
    const list = path.join(extensions, 'extensions.json');
    try {
      fsys.statSync(list);
    } catch (e) {
      if (missing(e)) continue;
    }
    lists.push(list); // one that can't be checked is listed, and reported unreadable
  }
  return lists;
}

/** Each `extensions.json` of a VS Code profile: `<U>/profiles/*` for each user data folder `<U>` of a kind. */
function profileLists(home, fsys = fs) {
  const share = path.join(home, '.local', 'share');
  const lists = []; // a parent that can't be listed is among them
  const users = [
    ...subfolders(fsys, path.join(home, '.config'), lists).map((d) => path.join(d, 'User')),
    ...subfolders(fsys, path.join(home, 'Library', 'Application Support'), lists).map((d) => path.join(d, 'User')),
    ...subfolders(fsys, home, lists).filter((d) => path.basename(d).startsWith('.')).map((d) => path.join(d, 'data', 'User')),
    ...subfolders(fsys, share, lists).flatMap((d) => [path.join(d, 'User'), path.join(d, 'data', 'User')]),
    ...subfolders(fsys, path.join(share, 'agentic-works'), lists).map((d) => path.join(d, 'data', 'User')),
  ];
  for (const user of users) {
    const profiles = path.join(user, 'profiles');
    let names;
    try {
      names = fsys.readdirSync(profiles);
    } catch (e) {
      if (missing(e)) continue;
      try {
        fsys.statSync(profiles);
        lists.push(profiles); // there, but can't be read: reported unreadable
      } catch (e2) { /* a folder that can't be entered */ }
      continue;
    }
    for (const name of names) {
      const list = path.join(profiles, name, 'extensions.json');
      try {
        fsys.statSync(list);
      } catch (e) {
        if (missing(e)) continue;
      }
      lists.push(list);
    }
  }
  return lists;
}

/** The folder an entry of a list names, or '' when it names none. */
function locationFolder(entry) {
  const loc = entry.location;
  if (typeof loc === 'string') return loc;
  return (loc && (loc.fsPath || loc.path)) || '';
}

/** Whether a folder is there; one that can't be checked counts as there. */
function isDir(fsys, p) {
  try {
    return fsys.statSync(p).isDirectory();
  } catch (e) {
    return !missing(e);
  }
}

/** Whether a folder of an Agentic Works or Audio is an older one: its package.json doesn't say it writes the new folders, or can't be read. */
function writesOldFolders(fsys, folder) {
  try {
    return !(JSON.parse(fsys.readFileSync(path.join(folder, 'package.json'), 'utf8')).agenticWorksFolders >= FOLDERS);
  } catch (e) {
    return true;
  }
}

/** The older extensions installed (listed, and their folder is there), and the lists that couldn't be read. */
function olderInstalled({ home, fs: fsys = fs }) {
  const older = [];
  const unreadable = [];
  const lists = extensionLists(home, fsys);
  const extensionFolders = lists.map((l) => path.dirname(l));
  const profiles = profileLists(home, fsys);
  const all = [...new Set([...lists, ...profiles])].map((list) => ({ list, profile: !lists.includes(list) }));
  for (const { list, profile } of all) {
    let entries;
    try {
      entries = JSON.parse(fsys.readFileSync(list, 'utf8'));
      if (!Array.isArray(entries)) throw new Error('not a list');
    } catch (e) {
      unreadable.push(list);
      continue;
    }
    for (const entry of entries) {
      const id = entry && entry.identifier && typeof entry.identifier.id === 'string' ? entry.identifier.id.toLowerCase() : '';
      const standalone = STANDALONE.includes(id);
      if (!standalone && !OURS.includes(id)) continue;
      const rel = typeof entry.relativeLocation === 'string' ? entry.relativeLocation : '';
      let folder = '';
      if (rel && !profile) {
        folder = path.join(path.dirname(list), rel); // beside the list
      } else if (rel) {
        // a profile's list is beside no extensions folder: the kind's, wherever one holds it
        folder = extensionFolders.map((d) => path.join(d, rel)).find((f) => isDir(fsys, f)) || '';
      }
      if (!folder && !(rel && !profile)) folder = locationFolder(entry);
      if (!folder || !isDir(fsys, folder)) continue;
      if (standalone || writesOldFolders(fsys, folder)) older.push({ id, version: entry.version, list });
    }
  }
  return { older, unreadable };
}

/**
 * The files of the old folders that name a process still running: open tabs `<pid>.json`, in each Claude config folder
 * (~/.claude's and each profile's), secret windows `window-<pid>.sock`, copies `<part>-<pid>.json`. An old folder that
 * is there but can't be read comes as `{ file: <the folder>, pid: null }`: it can't be told, so it may run. So does the
 * profiles folder when it is there but can't be listed: its profiles' old folders can't be found. A folder that is a
 * link to one already looked at (a profile's, to ~/.claude's) is that one.
 */
function olderRunning({ home, alive = aliveDefault, fs: fsys = fs }) {
  const old = oldPlaces(home);
  const unlisted = [];
  const kinds = [
    ...claudeFolders(home, fsys, unlisted).map((cfg) => [oldRecords(cfg).openTabs, /^(\d+)\.json$/]),
    [old.secretWindows, /^window-(\d+)\.sock$/],
    [old.copiesOpen, /^[^-]+-(\d+)\.json$/],
  ];
  const running = unlisted.map((file) => ({ file, pid: null }));
  const seen = new Set();
  for (const [dir, re] of kinds) {
    let real;
    try { real = fsys.realpathSync(dir); } catch (e) { real = dir; }
    if (seen.has(real)) continue;
    seen.add(real);
    let names;
    try {
      names = fsys.readdirSync(dir);
    } catch (e) {
      if (!missing(e)) running.push({ file: dir, pid: null });
      continue;
    }
    for (const name of names) {
      const m = re.exec(name);
      const pid = m ? Number(m[1]) : 0;
      if (pid > 0 && alive(pid)) running.push({ file: path.join(dir, name), pid });
    }
  }
  return running;
}

module.exports = { FOLDERS, OURS, STANDALONE, extensionLists, profileLists, olderInstalled, olderRunning };
