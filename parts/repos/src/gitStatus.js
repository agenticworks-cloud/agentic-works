'use strict';
// What `git status --porcelain=v2 -z` says about a checkout, as the colours the Git extension gives the Explorer: the
// arguments to run, the output parsed, and a map of files, whole folders git lists, and the folders above them.
const fs = require('fs');
const path = require('path');

const DOT_TIP = 'Contains emphasized items';
const FOLDER_ORDER = ['conflicting', 'modified', 'stageModified', 'added', 'renamed', 'untracked'];

/** kind -> the letter, theme colour key and tooltip the Git extension uses. */
const KINDS = {
  MODIFIED: { letter: 'M', colour: 'modified', tip: 'Modified' },
  INDEX_MODIFIED: { letter: 'M', colour: 'stageModified', tip: 'Index Modified' },
  INDEX_ADDED: { letter: 'A', colour: 'added', tip: 'Index Added' },
  INTENT_TO_ADD: { letter: 'A', colour: 'added', tip: 'Intent to Add' },
  INDEX_RENAMED: { letter: 'R', colour: 'renamed', tip: 'Index Renamed' },
  INTENT_TO_RENAME: { letter: 'R', colour: 'renamed', tip: 'Intent to Rename' },
  INDEX_COPIED: { letter: 'C', colour: 'renamed', tip: 'Index Copied' },
  TYPE_CHANGED: { letter: 'T', colour: 'modified', tip: 'Type Changed' },
  UNTRACKED: { letter: 'U', colour: 'untracked', tip: 'Untracked' },
  IGNORED: { letter: '', colour: 'ignored', tip: '' },
  BOTH_DELETED: { letter: '!', colour: 'conflicting', tip: 'Conflict: Both Deleted' },
  ADDED_BY_US: { letter: '!', colour: 'conflicting', tip: 'Conflict: Added By Us' },
  DELETED_BY_THEM: { letter: '!', colour: 'conflicting', tip: 'Conflict: Deleted By Them' },
  ADDED_BY_THEM: { letter: '!', colour: 'conflicting', tip: 'Conflict: Added By Them' },
  DELETED_BY_US: { letter: '!', colour: 'conflicting', tip: 'Conflict: Deleted By Us' },
  BOTH_ADDED: { letter: '!', colour: 'conflicting', tip: 'Conflict: Both Added' },
  BOTH_MODIFIED: { letter: '!', colour: 'conflicting', tip: 'Conflict: Both Modified' },
  SUBMODULE: { letter: 'S', colour: 'submodule', tip: 'Submodule' },
};
// kinds with no decoration of their own (a deleted file is not there to colour)
const DELETED = { DELETED: 1, INDEX_DELETED: 1 };

const INDEX = { M: 'INDEX_MODIFIED', A: 'INDEX_ADDED', D: 'INDEX_DELETED', R: 'INDEX_RENAMED', C: 'INDEX_COPIED' };
const TREE = { M: 'MODIFIED', D: 'DELETED', A: 'INTENT_TO_ADD', R: 'INTENT_TO_RENAME', T: 'TYPE_CHANGED' };
const CONFLICT = { DD: 'BOTH_DELETED', AU: 'ADDED_BY_US', UD: 'DELETED_BY_THEM', UA: 'ADDED_BY_THEM', DU: 'DELETED_BY_US', AA: 'BOTH_ADDED', UU: 'BOTH_MODIFIED' };
const LEADING = { 1: 8, 2: 9, u: 10 };   // fields before the path, which may hold spaces

/** The arguments for git, without locking the index. */
function statusArgs(dir) {
  return ['--no-optional-locks', '-C', dir, 'status', '--porcelain=v2', '-z', '--untracked-files=normal', '--ignored=traditional'];
}

/** Splits off the first n space-separated fields of a record; the rest, spaces and all, is the path. */
function splitFields(rec, n) {
  const fields = [];
  let at = 0;
  for (let i = 0; i < n; i++) {
    const sp = rec.indexOf(' ', at);
    if (sp < 0) return null;
    fields.push(rec.slice(at, sp));
    at = sp + 1;
  }
  return { fields, path: rec.slice(at) };
}

/** git status --porcelain=v2 -z output as entries; headers skipped, a rename or copy takes the next record as orig. */
function parseStatus(out) {
  const recs = String(out).split('\0');
  const entries = [];
  for (let i = 0; i < recs.length; i++) {
    const rec = recs[i];
    const type = rec[0];
    if (type === '?' || type === '!') {
      entries.push({ type, xy: '', sub: '', path: rec.slice(2) });
    } else if (LEADING[type]) {
      const s = splitFields(rec, LEADING[type]);
      if (!s) continue;
      const e = { type, xy: s.fields[1], sub: s.fields[2], path: s.path };
      if (type === '2') e.orig = recs[++i] || '';
      entries.push(e);
    }
  }
  return entries;
}

/** The kinds an entry gives its path, with how strongly each holds: a conflict over the working tree over the index. */
function kindsOf(e) {
  if (e.type === 'u') return CONFLICT[e.xy] ? [[3, CONFLICT[e.xy]]] : [];
  if (e.type === '?') return [[2, 'UNTRACKED']];
  if (e.type === '!') return [[2, 'IGNORED']];
  const out = [];
  if (INDEX[e.xy[0]]) out.push([1, INDEX[e.xy[0]]]);
  if (TREE[e.xy[1]]) out.push([2, TREE[e.xy[1]]]);
  return out;
}

/** Entries as { count, files, under, folders, submodules }; only the first `limit` are mapped, `count` has them all. */
function colourMap(entries, { submodules = [], limit = 10000 } = {}) {
  const best = new Map();   // path -> [rank, kind]
  for (const e of entries.slice(0, limit)) {
    for (const k of kindsOf(e)) {
      const had = best.get(e.path);
      if (!had || k[0] > had[0]) best.set(e.path, k);
    }
  }
  // built as maps, so a path Object.prototype has a name for (constructor, __proto__) is a key like any other, and
  // given back as plain objects of own keys: the map goes to the page as JSON, which reads its keys as own properties
  const files = new Map(), under = new Map(), folders = new Map();
  const rank = (c) => FOLDER_ORDER.indexOf(c);
  for (const [p, [, kind]] of best) {
    if (DELETED[kind]) continue;
    const deco = { ...KINDS[kind] };
    const isDir = p.endsWith('/');
    const rel = isDir ? p.slice(0, -1) : p;
    (isDir ? under : files).set(rel, deco);
    if (kind === 'IGNORED') continue;
    let at = rel;
    for (;;) {
      const cut = at.lastIndexOf('/');
      at = cut < 0 ? '' : at.slice(0, cut);
      if (rank(deco.colour) >= 0 && (!folders.has(at) || rank(deco.colour) < rank(folders.get(at)))) {
        folders.set(at, deco.colour);
      }
      if (cut < 0) break;
    }
  }
  const named = new Set(entries.map((e) => e.path.replace(/\/$/, '')));
  const subs = new Map(submodules.map((s) => [s, named.has(s)]));
  const own = Object.fromEntries;
  return {
    count: entries.filter((e) => e.type !== '!').length,
    files: own(files), under: own(under), folders: own(folders), submodules: own(subs),
  };
}

/** The `path = …` values of <root>/.gitmodules, quotes dropped; [] when there is none or it can't be read. */
function readSubmodules(root) {
  let text;
  try { text = fs.readFileSync(path.join(root, '.gitmodules'), 'utf8'); } catch { return []; }
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const mm = /^\s*path\s*=\s*(.*?)\s*$/.exec(line);
    if (mm) out.push(mm[1].replace(/^"(.*)"$/, '$1'));
  }
  return out;
}

module.exports = { statusArgs, parseStatus, KINDS, colourMap, readSubmodules, DOT_TIP, FOLDER_ORDER };
