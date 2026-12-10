'use strict';
// Rename… (note 101): what may be renamed, what a name may be, and why VS Code's rename may have said no. No VS Code
// dependency; a rename runs no git.
const fs = require('fs');
const path = require('path');
const D = require('./deleting.js');

const NOT_RENAMED = "VS Code didn't rename it.";

/**
 * Why `p` may not be renamed, or null: Delete's rules, then not a local copy or new folder Repos lists, nor a listed
 * workspace, nor a folder open in this window, nor one holding any of them.
 */
function renameRefusal(p, { roots = [], home, keep = [], known = {} } = {}) {
  const no = D.refusal(p, { workspaces: roots, home, keep });
  if (no) return `Can't rename: ${no}.`;
  const n = path.resolve(p);
  const kinds = [
    ['copies', 'a local copy Repos lists', 'a local copy Repos lists'],
    ['newFolders', 'a new folder Repos lists', 'a new folder Repos lists'],
    ['workspaces', 'a listed workspace', 'a listed workspace'],
    ['windowFolders', 'open in this window', 'a folder open in this window'],
  ];
  for (const [key, is, holds] of kinds) {
    for (const k of known[key] || []) {
      const r = path.resolve(k);
      if (r === n) return `Can't rename: it is ${is}.`;
    }
    if ((known[key] || []).some((k) => D.within(path.resolve(k), n))) return `Can't rename: it holds ${holds}.`;
  }
  return null;
}

const sameFile = (a, b) => a.dev === b.dev && a.ino === b.ino;
const statOf = (p) => { try { return fs.lstatSync(p); } catch { return null; } };
const taken = (name) => `${name} is already taken in this folder.`;

/** { ok, message, same? } for renaming `p` to `name`, as typed. A case-only rename passes: it is the same file. */
function checkRename(p, name, rules, platform = process.platform) {
  const no = renameRefusal(p, rules);
  if (no) return { ok: false, message: no };
  if (typeof name !== 'string' || !name.trim()) return { ok: false, message: 'Type a name.' };
  if (name.includes('/') || (platform === 'win32' && name.includes('\\'))) {
    return { ok: false, message: platform === 'win32' ? "A name can't contain / or \\." : "A name can't contain /." };
  }
  if (name === '.' || name === '..') return { ok: false, message: `"${name}" can't be a name.` };
  if (name === path.basename(p)) return { ok: true, message: null, same: true };
  const at = statOf(path.join(path.dirname(p), name)), me = statOf(p);
  if (at && !(me && sameFile(at, me))) return { ok: false, message: taken(name) };
  return { ok: true, message: null };
}

/** Why VS Code may have refused to rename `p` to `to`, or null when nothing here explains it. */
function whyNot(p, to) {
  const me = statOf(p);
  if (!me) return 'It is not there any more.';
  const at = statOf(to);
  if (at && !sameFile(at, me)) return taken(path.basename(to));
  try { fs.accessSync(path.dirname(to), fs.constants.W_OK | fs.constants.X_OK); } catch { return 'No permission to rename it.'; }
  return null;
}

module.exports = { NOT_RENAMED, renameRefusal, checkRename, whyNot };
