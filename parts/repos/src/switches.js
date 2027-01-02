'use strict';
// The switches' host side (note 710, "In the repo's tab"): what a workspace's or a copy's Permissions switches ask of
// the Agents part's commands (perch.permissions.get, .set, .getCopy, .setCopy, .open) and how its answer is shaped for
// a page. It draws nothing: a tab (or the repo's page) posts what it answers. Nothing here ever makes the Agents part
// wait: this side only asks.
const fs = require('fs');
const nodePath = require('path');

/**
 * @param o.run     (id, ...args) => Promise, as vscode.commands.executeCommand
 * @param o.listed  () => the workspaces on the list that exist
 * @param o.copies  () => [{ path, repo, login? }] every copy Repos remembers
 * @param o.label   (path) => the workspace as the list names it (/git, ~), which no other is named
 * @param o.tilde   (path) => the path with home as ~, as the tree's copy rows name a copy; a copy is named by it
 * @param o.home    the home folder: the answer for a workspace that is it, or holds it, says its dot folders are
 *                  not covered
 * @param o.realpath  (path) => where it lands, as fs.realpathSync (the default) says
 */
function createSwitches({ run, listed, copies = () => [], label, tilde = (p) => p, home, realpath = fs.realpathSync }) {
  const isListed = (p) => typeof p === 'string' && p !== '' && listed().includes(p);
  // as the Agents part judges home's own: named or where it lands, in any case (ſ as s, ẞ as ß too) and composed or
  // not, as a Mac's disk compares names
  const fold = (p) => nodePath.resolve(p).toLowerCase().normalize('NFC').toUpperCase().toLowerCase().normalize('NFC');
  const land = (p) => { try { return fold(realpath(p)); } catch (_) { return fold(p); } };
  // a copy Repos remembers, by its path, else where it lands, case-folded: the Agents part names a copy by its real
  // path
  const copyOf = (p) => {
    if (typeof p !== 'string' || p === '') return undefined;
    const cs = (copies() || []).filter((c) => c && typeof c.path === 'string');
    const exact = cs.find((c) => c.path === p);
    if (exact) return exact;
    const at = land(p);
    return cs.find((c) => land(c.path) === at);
  };
  const holds = (a, b) => { const rel = nodePath.relative(a, b); return !(rel === '..' || rel.startsWith('..' + nodePath.sep) || nodePath.isAbsolute(rel)); };   // `..odd` is a name
  const holdsHome = (p) => typeof home === 'string' && home !== '' && (holds(fold(p), fold(home)) || holds(land(p), land(home)));
  const inside = (outer, p) => { const rel = nodePath.relative(outer, p); return rel !== '' && rel !== '..' && !rel.startsWith('..' + nodePath.sep) && !nodePath.isAbsolute(rel); };
  const labelOf = (p) => (isListed(p) ? label(p) : tilde(p));

  /** A copy's view as drawn: places with ~, and `workspace` the place Back goes to: the deepest of the copy's workspace
   *  and the other remembered copies holding it (a row dropped there borrows from it), or null. */
  function copyShown(path, view) {
    const own = (copyOf(path) || { path }).path;
    const outers = (copies() || []).map((c) => c && c.path).filter((q) => typeof q === 'string' && inside(q, own));
    const ws = typeof view.workspace === 'string' && view.workspace !== '' ? view.workspace : null;
    const back = [...outers, ...(ws === null ? [] : [ws])].sort((a, b) => b.length - a.length)[0];
    return { ...view, workspace: back === undefined ? null : tilde(back), rows: view.rows.map((r) => (r && typeof r.place === 'string' ? { ...r, place: tilde(r.place) } : r)) };
  }

  /** Asks the Agents part; anything but a view (no answer, a throw, null) is "notRunning". `path` is the one asked
   *  for. */
  async function ask(path, id, arg) {
    const kind = isListed(path) ? 'workspace' : 'copy';
    let view;
    try { view = await run(id, arg); } catch (_) { view = undefined; }
    const base = { path, label: labelOf(path), home: holdsHome(path), kind };
    if (!view || typeof view !== 'object' || !Array.isArray(view.rows)) return { type: 'notRunning', ...base };
    return { type: 'view', ...base, view: kind === 'copy' ? copyShown(path, view) : view };
  }

  /** A workspace's codebase search (the Agents part's perch.codebaseIndex.get/.set): `view` is { value, machine }, or null
   *  for anything but such an answer (no answer, a throw). */
  async function search(path, id, arg) {
    let a;
    try { a = await run(id, arg); } catch (_) { a = undefined; }
    const ok = a && typeof a === 'object' && typeof a.value === 'boolean' && typeof a.machine === 'boolean';
    return { type: 'search', path, view: ok ? { value: a.value, machine: a.machine } : null };
  }

  /** A copy's codebase search (the Agents part's perch.codebaseIndex.getCopy/.setCopy): its view with places as ~, or
   *  null for anything but such an answer (no answer, a throw). `value` null drops the copy's own (Back). */
  async function copySearch(id, arg) {
    let a;
    try { a = await run(id, arg); } catch (_) { a = undefined; }
    if (!a || typeof a !== 'object' || !a.index || typeof a.index !== 'object' || !a.ignore || typeof a.ignore !== 'object') return null;
    const t = (x) => (typeof x === 'string' ? tilde(x) : null);
    return { ...a, place: t(a.place), back: t(a.back) };
  }

  return {
    isListed,
    readCopySearch: (path) => copySearch('perch.codebaseIndex.getCopy', path),
    setCopySearch: (path, value) => copySearch('perch.codebaseIndex.setCopy', { path, value }),
    backCopySearch: (path) => copySearch('perch.codebaseIndex.setCopy', { path, value: null }),
    /** The copy's index built again: whether the Agents part took it. */
    async buildCopy(path) {
      try { const a = await run('perch.codebaseIndex.build', path); return !!a && typeof a === 'object' && a.ok === true; } catch (_) { return false; }
    },
    readSearch: (path) => search(path, 'perch.codebaseIndex.get', path),
    setSearch: (path, value) => search(path, 'perch.codebaseIndex.set', { path, value }),
    copyOf,
    labelOf,
    /** The listed workspace that the list names so, or undefined. */
    listedAs: (name) => listed().find((p) => label(p) === name),
    read: (path) => ask(path, isListed(path) ? 'perch.permissions.get' : 'perch.permissions.getCopy', path),
    set: (path, row, value) => ask(path, isListed(path) ? 'perch.permissions.set' : 'perch.permissions.setCopy', { path, row, value }),
    // a copy's own value dropped: the row borrows again. A workspace has nothing to go back to.
    back: async (path, row) => (isListed(path) ? null : ask(path, 'perch.permissions.setCopy', { path, row, value: null })),
    // this window's own, as the page with the link is, also beside a tab that shows a chat of another window
    async openCentral() {
      try { await run('perch.permissions.open', { own: true }); } catch (_) { /* the Agents part is not running: nothing to open */ }
    },
  };
}

module.exports = { createSwitches };
