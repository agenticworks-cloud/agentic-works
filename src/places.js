'use strict';
// Where Agentic Works' folders are: the older version's (oldPlaces) and the new one's (newPlaces), by the home folder;
// and the Claude config folders it knows (claudeFolders), with each one's records, an older version's (oldRecords) and
// the new one's (newRecords) (docs/notes/131-folders-under-one-name.md). Nothing else in the main extension names an
// old place: src/skills.js takes the old own skills' record from oldPlaces (test/noOldFolders.test.js checks).
const nodeFs = require('node:fs');
const path = require('node:path');

/** An older version's records in a Claude config folder: the claims on items' new chats, the merges noted, each window's open sessions. */
function oldRecords(cfg) {
  return {
    itemClaims: path.join(cfg, 'perch-item-claims'),
    notedMerges: path.join(cfg, 'perch-noted-merges'),
    openTabs: path.join(cfg, 'perch-open-tabs'),
  };
}

/** This version's records in a Claude config folder, in agentic-works/ there (the agents part's recordsDir). */
function newRecords(cfg) {
  const own = path.join(cfg, 'agentic-works');
  return {
    itemClaims: path.join(own, 'item-claims'),
    notedMerges: path.join(own, 'noted-merges'),
    openTabs: path.join(own, 'open-tabs'),
  };
}

function oldPlaces(home) {
  const share = path.join(home, '.local', 'share', 'perch');
  const cache = path.join(home, '.cache', 'agentic-works');
  return {
    chirp: path.join(home, '.chirp'),
    jay: path.join(home, '.jay'),
    cachePerch: path.join(home, '.cache', 'perch'),
    cacheKestrel: path.join(home, '.cache', 'kestrel'),
    sharePerch: share,
    codeindex: path.join(share, 'codeindex'),
    voice: path.join(share, 'voice'),
    secretCheck: path.join(share, 'secret-check'),
    secretWindows: path.join(share, 'secret-windows'),
    copiesOpen: path.join(share, 'copies-open'),
    email: path.join(cache, 'email'),
    repoPages: path.join(cache, 'repo-pages'),
    ...oldRecords(path.join(home, '.claude')),   // ~/.claude's; each Claude config folder has its own (claudeFolders)
    ownSkillsRecord: path.join(home, '.config', 'agentic-works', 'own-skills.json'),
  };
}

function newPlaces(home) {
  const cache = path.join(home, '.cache', 'agentic-works');
  const share = path.join(home, '.local', 'share', 'agentic-works');
  return {
    cache,
    share,
    record: path.join(share, 'carried-over.json'),
    jiraSeen: path.join(share, 'jira', 'seen.json'),
    secretCheck: path.join(share, 'secret-check'),
    secretWindows: path.join(share, 'secret-windows'),
    codeindex: path.join(share, 'codeindex'),
    voice: path.join(share, 'voice'),
    notedMerges: newRecords(path.join(home, '.claude')).notedMerges,   // ~/.claude's
    currentFiles: ['current.teams', 'current.jira', 'current.confluence', 'current.email', 'current-pr.md', 'current-commit.md']
      .map((f) => path.join(cache, f)),
  };
}

const missing = (e) => !!e && (e.code === 'ENOENT' || e.code === 'ENOTDIR');

/**
 * The Claude config folders Agentic Works knows: ~/.claude, first, there or not, then each profile's,
 * ~/.config/agentic-works/profiles/<id>/claude, that is a folder (one that can't be checked counts as one), each once
 * by the folder it really is. A folder CLAUDE_CONFIG_DIR names besides these isn't among them (note 131's known limits).
 * A profiles folder that is there but can't be listed isn't "no profiles": it goes into `unreadable`, for a caller to
 * keep what its profiles' folders may hold. Only ENOENT and ENOTDIR mean it isn't there.
 */
function claudeFolders(home, fs = nodeFs, unreadable = []) {
  const folders = [path.join(home, '.claude')];
  const profiles = path.join(home, '.config', 'agentic-works', 'profiles');
  let names = [];
  try { names = fs.readdirSync(profiles).sort(); } catch (e) { if (!missing(e)) unreadable.push(profiles); }
  for (const name of names) {
    const cfg = path.join(profiles, name, 'claude');
    try {
      if (fs.statSync(cfg).isDirectory()) folders.push(cfg);
    } catch (e) {
      if (!missing(e)) folders.push(cfg);
    }
  }
  const seen = new Set();
  return folders.filter((cfg) => {
    let real;
    try { real = fs.realpathSync(cfg); } catch (e) { real = path.resolve(cfg); }
    if (seen.has(real)) return false;
    seen.add(real);
    return true;
  });
}

/** Whether a process is running: `process.kill(pid, 0)`; EPERM is a process of someone else's, so alive. */
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return !!e && e.code === 'EPERM';
  }
}

module.exports = { oldPlaces, newPlaces, oldRecords, newRecords, claudeFolders, alive };
