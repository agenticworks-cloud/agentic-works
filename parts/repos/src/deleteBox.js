'use strict';
// Delete… asks in a box in the Repos view, right under the line it is about, not in VS Code's dialog (Sean, 2026-12-02:
// "it takes forever to generate the list on what's not pushed, then it shows this giant ugly confirmation dialog").
// One box at a time. It says at once what Delete would do, then fills in as git answers about each repo, a few at a
// time (deleting.js); Delete is there once every repo has answered or had its time, and wants the folder's name typed
// when something in it is at stake. This side decides; the page draws what it is sent (media/page.js, deleteBoxHtml).
const fs = require('fs');
const path = require('path');
const D = require('./deleting.js');
const { tilde } = require('./workspaces.js');

/**
 * `post(box)`: the box for the page, or null when it closes. `remove(p, { forGood, workspace })`: deletes `p` and
 * tidies up after it, throwing what went wrong. `workspaces()`: the listed directories; `remote()`: the host's name in a
 * remote window, where there is no trash; `keep`: what may not go (the extension, the VS Code it runs in).
 */
function createDeleteBox({ run, post, remove, workspaces, home, keep = [], remote = () => null, limit, lateMs }) {
  let box = null, tokens = 0;

  const view = (b) => {
    if (b.state === 'refused') return { token: b.token, at: b.at, state: b.state, error: b.error };
    const m = D.boxModel(b.p, { home, remote: b.remote, isDir: b.isDir, isLink: b.isLink, size: b.size, repos: b.repos, total: b.dirs.length, workspace: b.workspace });
    return { token: b.token, at: b.at, path: b.p, state: b.state, error: b.error, ...m };
  };
  const send = () => post(box ? view(box) : null);
  const drop = () => { if (box && box.stop) box.stop.abort(); box = null; };

  /** Opens the box for `path` under the line `at` (a row's id, or w:<path> for a workspace's line). */
  function open({ path: raw, at }) {
    const p = typeof raw === 'string' && path.isAbsolute(raw) ? path.resolve(raw) : raw;
    if (box && box.state === 'checking' && box.at === at && box.p === p) { send(); return; }   // its bin again
    drop();
    const token = ++tokens;
    const refused = (why) => { box = { token, at, state: 'refused', error: `Can't delete: ${why}.` }; send(); };
    const no = D.refusal(p, { workspaces: workspaces(), home, keep });
    if (no) { refused(no); return; }
    let st;
    try { st = fs.lstatSync(p); } catch (e) { refused(e.message); return; }
    const isLink = st.isSymbolicLink(), isDir = st.isDirectory();
    const b = box = {
      token, at, p, state: 'checking', error: null, isLink, isDir, remote: remote(),
      workspace: workspaces().some((w) => path.resolve(w) === p),
      dirs: isDir ? D.reposUnder(p) : [], repos: [], size: null, stop: new AbortController(),
    };
    send();
    const live = () => box === b && b.state === 'checking';
    if (!isLink) D.sizeOf(p, { signal: b.stop.signal }).then((s) => { if (s && live()) { b.size = s; send(); } }, () => {});
    const who = D.whoCounts(b.dirs, p);   // a repo with worktrees: its branches counted once
    D.checkRepos(b.dirs, run, { limit, lateMs, signal: b.stop.signal, worktreeOf: (d) => who.get(d) || null, onEach: (r) => { if (live()) { b.repos.push(r); send(); } } }).catch(() => {});
  }

  /** Delete, from the page: only for the box open, once it is ready and the name, when asked, is typed. */
  async function go(token, typed) {
    const b = box;
    if (!b || b.token !== token || b.state !== 'checking') return;
    const m = view(b);
    if (!m.ready || (m.name && typed !== m.name)) return;   // the box says what it waits for
    b.state = 'deleting';
    b.stop.abort();
    send();
    try { await remove(b.p, { forGood: m.forGood, workspace: b.workspace }); } catch (e) {
      if (box === b) { b.state = 'failed'; b.error = `Could not delete ${tilde(b.p, home)}: ${(e && e.message) || e}`; send(); }
      return;
    }
    if (box === b) { box = null; send(); }
  }

  /** Cancel or Escape: the box closes and its check stops; a delete under way goes on. */
  function cancel(token) {
    if (!box || box.token !== token || box.state === 'deleting') return;
    drop();
    send();
  }

  /** The page drawn again (its view hidden and shown): the box open, if one is. */
  function resend() { if (box) send(); }

  return { open, go, cancel, resend };
}

module.exports = { createDeleteBox };
