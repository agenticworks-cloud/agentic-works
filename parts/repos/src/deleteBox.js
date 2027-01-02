'use strict';
// Delete… asks in a box in the Repos view, right under the line it is about, not in VS Code's dialog (Sean, 2026-12-02:
// "it takes forever to generate the list on what's not pushed, then it shows this giant ugly confirmation dialog"); a
// workspace's own box is in its tab, under Delete Recursively… (note 710). One box at a time. It says at once what
// Delete would do, then fills in as git answers about each repo, a few at a time (deleting.js); Delete is there once
// every repo has answered or had its time, and wants the folder's name typed when something in it is at stake. This
// side decides; the page draws what it is sent (media/deletebox.js, deleteBoxHtml). A row's other question, Add to
// Window's, is asked in the same box (ask).
const fs = require('fs');
const path = require('path');
const D = require('./deleting.js');
const { tilde } = require('./workspaces.js');

/**
 * `post(box)`: the box for the page, or null when it closes. `remove(p, { forGood })`: deletes `p`, throwing what went
 * wrong. `tidy(paths, { workspace })`: runs once after the box's last word, when something went. `gone(token, ids)`:
 * names the rows that went (`[]` for none, or a workspace's own id) just before the last word. `workspaces()`: the listed
 * directories; `roots()`: where Delete may act; `remote()`: the host's name in a remote window, where there is no
 * trash; `unsaved()`: the paths of files with unsaved changes in an editor; `keep`: what may not go (the extension,
 * the VS Code it runs in).
 */
function createDeleteBox({ run, post, remove, tidy = async () => {}, gone = () => {}, workspaces, roots = workspaces, home, keep = [], remote = () => null, unsaved = () => [], limit, lateMs }) {
  let box = null, tokens = 0;

  const view = (b) => {
    if (b.state === 'asks') return { token: b.token, at: b.at, state: b.state, rows: true, title: b.title, lines: b.lines, yes: b.yes };
    if (b.state === 'refused') return { token: b.token, at: b.at, state: b.state, error: b.error, ...(b.rows ? { rows: true } : {}) };
    const rows = b.rows ? { rows: true } : {};
    if (b.state === 'report') return { token: b.token, at: null, state: b.state, ...rows, many: true, count: b.paths.length, went: b.went.length, forGood: !!b.remote, failed: b.failed };
    const doing = b.state === 'deleting' ? { doing: b.doing } : {};
    if (b.paths.length > 1) {
      const m = D.manyModel(b.paths, { home, remote: b.remote, folders: b.folders, files: b.files, size: b.size, repos: b.repos, total: b.dirs.length, unsaved: b.unsaved });
      return { token: b.token, at: b.at, state: b.state, error: b.error, ...rows, ...doing, ...m };
    }
    const p = b.paths[0];
    const m = D.boxModel(p, { home, remote: b.remote, isDir: b.isDir, isLink: b.isLink, size: b.size, repos: b.repos, total: b.dirs.length, workspace: b.workspace, unsaved: b.unsaved });
    return { token: b.token, at: b.at, path: p, state: b.state, error: b.error, ...rows, ...doing, ...m };
  };
  const send = () => post(box ? view(box) : null);
  const drop = () => { if (box && box.stop) box.stop.abort(); box = null; };

  /**
   * Opens the box under the line `at` (a row's id, or w:<path> for a workspace itself, whose box is in its tab): for
   * `path`, or for `paths`, `paths[i]` being `ids[i]`'s (`stays`: those ids whose rows are still there when the path
   * goes); or a refused one, saying `refused`.
   */
  function open({ path: raw, paths: rawPaths, ids, stays = [], at, refused: why }) {
    const rows = Array.isArray(rawPaths) || typeof why === 'string';
    const given = Array.isArray(rawPaths) ? rawPaths : [raw];
    const abs = given.map((x) => (typeof x === 'string' && path.isAbsolute(x) ? path.resolve(x) : x));
    const key = JSON.stringify([at, ids || null, abs]);
    if (box && box.state === 'checking' && box.key === key) { send(); return; }   // its bin again, or the same rows
    drop();
    const token = ++tokens;
    const refuse = (error) => { box = { token, at, state: 'refused', rows, error: `Can't delete: ${error}.` }; send(); };
    if (typeof why === 'string') { refuse(why); return; }
    const stats = new Map();
    for (const p of abs) {
      const no = D.refusal(p, { workspaces: roots(), home, keep });
      if (no) { refuse(no); return; }
      try { stats.set(p, fs.lstatSync(p)); } catch (e) { refuse(e.message); return; }
    }
    const paths = D.fold(abs);
    const isLink = (p) => stats.get(p).isSymbolicLink(), isDir = (p) => stats.get(p).isDirectory();
    const folders = paths.filter(isDir), dirty = unsaved().map((f) => path.resolve(f));
    const dirs = [], who = new Map();
    for (const p of folders) {
      const under = D.reposUnder(p);
      dirs.push(...under);
      for (const [d, w] of D.whoCounts(under, p)) who.set(d, w);   // a repo with worktrees: its branches counted once
    }
    const b = box = {
      token, at, key, rows, paths, ids: ids || (at ? [at] : []), stays: Array.isArray(stays) ? stays : [], origin: abs, state: 'checking', error: null, remote: remote(),
      isLink: isLink(paths[0]), isDir: isDir(paths[0]), folders: folders.length, files: paths.length - folders.length,
      workspace: paths.length === 1 && workspaces().some((w) => path.resolve(w) === paths[0]),
      unsaved: paths.length === 1 ? dirty.filter((f) => D.within(f, paths[0])).length : paths.filter((p) => dirty.some((f) => D.within(f, p))).length,
      dirs, repos: [], size: null, stop: new AbortController(), went: [], failed: [],
    };
    send();
    const live = () => box === b && b.state === 'checking';
    const sized = paths.filter((p) => !isLink(p));
    if (sized.length) D.sizeOf(sized.length === 1 ? sized[0] : sized, { signal: b.stop.signal }).then((sz) => { if (sz && live()) { b.size = sz; send(); } }, () => {});
    D.checkRepos(dirs, run, { limit, lateMs, signal: b.stop.signal, worktreeOf: (d) => who.get(d) || null, onEach: (r) => { if (live()) { b.repos.push(r); send(); } } }).catch(() => {});
  }

  /** Another question, under the row `at`: `title` and `lines` as they are, and a button `yes`, which runs `does` once. */
  function ask({ at, title, lines, yes, does }) {
    drop();
    box = { token: ++tokens, at, state: 'asks', title, lines, yes, does };
    send();
  }

  /** Delete, from the page: only for the box open, once it is ready and the name, when asked, is typed; or the button of
   *  another question (ask), the box closed first. */
  async function go(token, typed) {
    const b = box;
    if (!b || b.token !== token) return;
    if (b.state === 'asks') { drop(); send(); await b.does(); return; }
    if (b.state !== 'checking') return;
    const m = view(b);
    if (!m.ready || (m.name && typed !== m.name)) return;   // the box says what it waits for
    b.state = 'deleting';
    b.doing = 1;
    b.stop.abort();
    send();
    let refusedOne = false;
    for (const [i, p] of b.paths.entries()) {
      if (i) { b.doing = i + 1; if (box === b) send(); }
      const why = D.refusal(p, { workspaces: roots(), home, keep });
      if (why) { refusedOne = true; b.failed.push({ name: path.basename(p), dir: p, why }); continue; }
      try { await remove(p, { forGood: m.forGood }); b.went.push(p); } catch (e) {
        b.failed.push({ name: path.basename(p), dir: p, why: (e && e.message) || String(e) });
      }
    }
    // each went path's own row, and those folded into it
    const ids = [];
    for (const [i, x] of b.origin.entries()) if (b.went.some((p) => D.within(x, p)) && b.ids[i] != null) ids.push(b.ids[i]);
    const leaves = (id) => !b.stays.includes(id);   // a repo's row stays, drawn as only on GitHub
    try { gone(b.token, (b.rows ? ids : (b.went.length ? b.ids : [])).filter(leaves)); } catch (_) { /* the files went: the last word and tidy still come */ }
    if (box === b) {
      if (!b.failed.length) box = null;
      else if (b.paths.length === 1) {
        const f = b.failed[0];
        b.state = 'failed';
        b.error = refusedOne ? `Can't delete: ${f.why}.` : `Could not delete ${tilde(b.paths[0], home)}: ${f.why}`;
      } else b.state = 'report';
      send();
    }
    if (b.went.length) { try { await tidy(b.went, { workspace: b.workspace }); } catch (_) { /* tidy tells its own */ } }
  }

  /** Cancel or Escape: the box closes and its check stops; a delete under way goes on. */
  function cancel(token) {
    if (!box || box.token !== token || box.state === 'deleting') return;
    drop();
    send();
  }

  /** The page drawn again (its view hidden and shown): the box open, if one is. */
  function resend() { if (box) send(); }

  return { open, ask, go, cancel, resend };
}

module.exports = { createDeleteBox };
