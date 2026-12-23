'use strict';
// Which copies each live window shows (note 721). Each window keeps a list of the copy files its tabs show, in
// <dir>/<part>-<pid>.json; a copy is deleted when no live window of the part lists it any more. Edited only in
// parts/teams/src and copied byte for byte into the Email, Jira and Repos parts (test/copiesOpen.test.js).
const fs = require('fs');
const os = require('os');
const path = require('path');

const defaultDir = () => path.join(os.homedir(), '.local', 'share', 'agentic-works', 'copies-open');

function defaultAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; }
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(dir, 0o700); } catch { /* not ours to change, or no modes here */ }
}

// The lists of other windows of this part: [{ pid, file, files }]; dead windows' lists are removed, unreadable ones skipped.
function otherLists(dir, part, ownPid, alive) {
  let names;
  try { names = fs.readdirSync(dir); } catch { return []; }
  const re = new RegExp('^' + part.replace(/[^A-Za-z0-9_-]/g, '\\$&') + '-(\\d+)\\.json$');
  const out = [];
  for (const name of names) {
    const m = re.exec(name);
    if (!m) continue;
    const pid = Number(m[1]);
    if (pid === ownPid) continue;
    const file = path.join(dir, name);
    let live = false;
    try { live = !!alive(pid); } catch { live = false; }
    if (!live) { try { fs.unlinkSync(file); } catch { /* already gone */ } continue; }
    try {
      const list = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(list)) out.push({ pid, file, files: list.filter((x) => typeof x === 'string') });
    } catch { /* unreadable or half-written: ignored, left for its window */ }
  }
  return out;
}

function createCopiesOpen({ part, dir = defaultDir(), pid = process.pid, alive = defaultAlive } = {}) {
  const mine = new Set();
  const listFile = path.join(dir, part + '-' + pid + '.json');

  function write() {
    ensureDir(dir);
    const tmp = path.join(dir, '.' + part + '-' + pid + '.' + process.hrtime.bigint() + '.tmp');
    try {
      fs.writeFileSync(tmp, JSON.stringify([...mine]), { mode: 0o600 });
      fs.renameSync(tmp, listFile);
    } catch (e) {
      try { fs.unlinkSync(tmp); } catch { /* not written */ }
      throw e;
    }
  }

  const shownElsewhere = (file) => otherLists(dir, part, pid, alive).some((l) => l.files.includes(file));

  return {
    opened(file) {
      if (mine.has(file)) return;
      mine.add(file);
      write();
    },
    closed(file) {
      if (mine.delete(file)) write();
      return !mine.has(file) && !shownElsewhere(file);
    },
    sweep(files) {
      const others = otherLists(dir, part, pid, alive);
      const deleted = [];
      for (const f of files) {
        if (mine.has(f) || others.some((l) => l.files.includes(f))) continue;
        try { fs.unlinkSync(f); deleted.push(f); } catch { /* already gone, or not ours to delete */ }
      }
      return deleted;
    },
    dispose() {
      mine.clear();
      try { fs.unlinkSync(listFile); } catch { /* none written */ }
    },
  };
}

// Runs clear() once per folder: the marker .hidden-1 says it ran. A clear that throws leaves no marker, so the next start tries again.
function clearOnce(dir, clear) {
  const marker = path.join(dir, '.hidden-1');
  try {
    ensureDir(dir);
    if (fs.existsSync(marker)) return false;
    clear();
    fs.writeFileSync(marker, '', { mode: 0o600 });
    return true;
  } catch {
    return false;
  }
}

module.exports = { createCopiesOpen, clearOnce, defaultDir };
