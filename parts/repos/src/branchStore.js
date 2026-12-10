'use strict';
// The branch each repo's tab shows (note 109): one small file per machine, ~/.config/agentic-works/repo-branches.json,
// keyed by the repo's name in lower case. Neither method throws; a file that is not a JSON object is never written over.
const os = require('os');
const path = require('path');

const DEFAULT_FILE = path.join(os.homedir(), '.config', 'agentic-works', 'repo-branches.json');

/**
 * A branch name git accepts, by the rule the PRs part keeps too, in parts/pull-requests/src/repoView.js (the same rule:
 * parts share no code).
 */
function isBranch(b) {
  if (typeof b !== 'string' || b.length < 1 || b.length > 255) return false;
  if (/[ \x00-\x1f\x7f~^:?*[\\]/.test(b) || b.includes('..') || b.includes('@{') || b.includes('//')) return false;
  if (b.startsWith('-') || b.startsWith('/') || b.endsWith('/') || b.endsWith('.')) return false;
  return b.split('/').every((part) => !part.startsWith('.') && !part.endsWith('.lock'));
}

/** The file's entries: {} when there is no file, null when it exists but is no JSON object (or cannot be read). */
function read(fs, file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    return e && e.code === 'ENOENT' ? {} : null;
  }
  try {
    const data = JSON.parse(text);
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

function createBranchStore({ file = DEFAULT_FILE, fs = require('fs') } = {}) {
  return {
    /** The repo's branch, its key in any case, when it is a branch name; else null. */
    get(repo) {
      try {
        const data = read(fs, file);
        const want = String(repo).toLowerCase();
        const key = data && Object.keys(data).find((k) => k.toLowerCase() === want && isBranch(data[k]));
        return key ? data[key] : null;
      } catch {
        return null;
      }
    },
    /** Keeps the repo's branch under its name in lower case, its other spellings dropped; false when nothing was written. */
    set(repo, branch) {
      if (!isBranch(branch)) return false;
      const tmp = `${file}.${process.pid}.tmp`;
      try {
        const data = read(fs, file);
        if (!data) return false;
        const want = String(repo).toLowerCase();
        const next = {};
        for (const k of Object.keys(data)) if (k.toLowerCase() !== want) next[k] = data[k];
        next[want] = branch;
        // the folders it makes are the user's alone, as the other writers of ~/.config/agentic-works make them; one
        // already there is theirs too, and left as it is
        fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
        fs.rmSync(tmp, { force: true });   // a stale one from a crashed process keeps its old mode otherwise
        fs.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
        try {
          fs.renameSync(tmp, file);
        } catch (e) {
          try { fs.unlinkSync(tmp); } catch { /* already gone */ }
          return false;
        }
        return true;
      } catch {
        try { fs.unlinkSync(tmp); } catch { /* nothing to remove */ }
        return false;
      }
    },
  };
}

module.exports = { isBranch, createBranchStore, DEFAULT_FILE };
