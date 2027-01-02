'use strict';
// Folders that join the window and go out of it (docs/notes/151-window.one-for-every-repository.md). One change at a time:
// VS Code refuses the next until it has told of the last. It may ask first whether the user trusts a folder that joins,
// for as long as he takes. After a No it adds the folder all the same, trusts the window no longer and starts the
// extensions again. So each folder is written down before it joins (joinRecord.js), and as Agentic Works starts in such a
// window (its src/off.js) it goes out again: undo().
const fs = require('fs');
const path = require('path');
const { within } = require('./deleting.js');
const { createJoinRecord, samePath } = require('./joinRecord.js');

// in ms. look: how often to see whether VS Code has given a change up, which it doesn't tell. no: after a No it tells of
// the folder first, and ends the extensions within two seconds. record: how long a folder that joined stays written down.
// trust: how long VS Code may take to trust the window again once the folder that it doesn't trust is out
const WAITS = { look: 1000, no: 3000, record: 10000, trust: 1000 };
const LOOKS = 10;   // for a folder that goes out: nobody is asked
const JOINED = 'gannet.joined.v1';   // in workspaceState: the window's folders that joined by this, paths

const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };
const isGone = (p) => { try { fs.lstatSync(p); return false; } catch (e) { return e.code === 'ENOENT'; } };
const hasAny = (dir) => { try { return fs.readdirSync(dir).length > 0; } catch (_) { return false; } };

function createJoining({ vscode, context, log, waits = WAITS }) {
  const { workspace } = vscode, { workspaceState } = context, record = createJoinRecord(context, log);
  const all = () => workspace.workspaceFolders || [], folders = () => all().filter((f) => f.uri.scheme === 'file');
  const paths = () => folders().map((f) => f.uri.fsPath);
  /** What the folder `p` is to the window: its 'first' folder, one 'more' of them, or '' for none of them. */
  const placeOf = (p) => { const f = folders().find((x) => samePath(x.uri.fsPath, p)); return !f ? '' : f.index ? 'more' : 'first'; };
  const isFolder = (p) => !!placeOf(p);
  const inWindow = (p) => paths().some((d) => within(p, d));
  /** The workspace that the window is on, if it has a folder; '' else: a folder there would load the window again. */
  const window = () => (workspace.workspaceFile && all().length ? String(workspace.workspaceFile) : '');

  let closed = false, end;
  const ended = new Promise((r) => { end = r; });
  const wait = (ms) => { let timer; return Promise.race([new Promise((r) => { timer = setTimeout(r, ms); }), ended]).finally(() => clearTimeout(timer)); };

  // One change that VS Code is asked for, of the folder `p`, until it has told of that: true. False when it refuses, when
  // it gives it up, which shows in its list alone, or when `holds` no longer does. Null when it tells of a change by
  // somebody else: that takes this one out of its list, while its question about `p` may still stand
  async function change(p, holds, ...args) {
    let told, tell;
    const event = new Promise((r) => { tell = r; });
    const heard = workspace.onDidChangeWorkspaceFolders(({ added, removed }) => {
      told = told || [...added, ...removed].some((f) => samePath(f.uri.fsPath, p)) || null;
      tell();
    });
    try {
      if (!workspace.updateWorkspaceFolders(...args)) return false;
      const asked = all().length;
      while (told === undefined) {
        await Promise.race([event, wait(waits.look)]);
        if (told === undefined && (closed || all().length !== asked || !holds())) return false;
      }
      return told;
    } finally { heard.dispose(); }
  }

  let last = Promise.resolve();
  // `fn` after all that came before it: whether that did what it is for; false after an error, which is logged. After a
  // folder that joined, the next one waits until a No would have shown
  const inTurn = (fn) => {
    const p = last.then(() => (closed ? false : fn())).catch((e) => { log(e); return false; });
    last = p.then((joined) => (joined === 'joined' ? wait(waits.no) : undefined));
    return p.then(Boolean);
  };

  const remembered = () => { const v = workspaceState.get(JOINED); return Array.isArray(v) ? v : []; };
  const remember = (list) => Promise.resolve(workspaceState.update(JOINED, list.length ? list : undefined)).catch(log);

  const timers = new Map();   // path → when its record goes
  async function put(p, { unwritten } = {}) {
    if (isFolder(p)) return true;
    if (!isDir(p)) return false;
    clearTimeout(timers.get(p));
    if (!record.add(p) && !unwritten) { log(`${p} does not join the window: it can't be written down, for a No to VS Code's question about it`); return false; }
    const joined = await change(p, () => isDir(p), all().length, 0, { uri: vscode.Uri.file(p) });
    if (closed) return false;
    if (joined !== null) timers.set(p, setTimeout(() => record.drop(p), waits.record));   // else its No may still come
    if (!joined || !isFolder(p)) { log(`VS Code did not add ${p} to this window`); return false; }
    await remember([...remembered().filter((x) => !samePath(x, p)), p]);
    return 'joined';
  }

  /** Takes the window's folders out that `which` says, of a path and its place: the last first, as the places of those
   *  after one move. Whether all of them are out. */
  const takeOut = (which) => inTurn(async () => {
    for (let f; (f = folders().filter((x) => which(x.uri.fsPath, x.index)).at(-1));) {
      let looks = 0;
      const was = f.uri.fsPath;
      if (!await change(was, () => ++looks < LOOKS, f.index, 1)) { log(`VS Code did not take ${was} out of this window`); return false; }
      await remember(remembered().filter((x) => !samePath(x, was)));
    }
    return true;
  });
  /** Remove from Window: whether `p` is none of the window's folders now, but for its first one. That stays: the window
   *  is opened for it, and without it VS Code starts the extensions again. */
  const remove = (p) => takeOut((x, place) => place > 0 && samePath(x, p));

  return {
    window, paths, placeOf, isFolder, inWindow, takeOut, remove,
    /** `p`, just checked out or made, joins the window if that is still on the workspace `asked`, window()'s answer as it
     *  was asked for. Whether the window has it. */
    join: (p, asked) => inTurn(async () => (!asked || asked !== window() ? false : inWindow(p) ? true : put(p))),
    /** Add to Window, in a workspace with a folder: whether the window has it. */
    add: (p) => inTurn(() => put(p, { unwritten: true })),
    /** The folders that joined and are no longer on the disk go out, unless what held them is gone too, or holds nothing:
     *  they may be on another disk, which isn't there now. */
    async sweep() {
      const joined = remembered(), here = joined.filter(isFolder);
      if (here.length < joined.length) await remember(here);
      const gone = here.filter((p) => isGone(p) && hasAny(path.dirname(p)));
      await takeOut((p) => gone.some((g) => samePath(g, p)));
    },
    /** In a window that VS Code trusts no longer: the folders written down go out, the last first, until it trusts the
     *  window again, as one before the last may have had its Yes. Whether VS Code trusts it. */
    async undo() {
      let trusted;
      const again = new Promise((r) => { trusted = workspace.onDidGrantWorkspaceTrust(r); });
      try {
        for (const p of record.list().reverse()) {
          const had = isFolder(p);
          if (!await remove(p)) return false;
          record.drop(p);
          if (had && !isFolder(p)) await Promise.race([again, wait(waits.trust)]);
          if (workspace.isTrusted) return true;
        }
        return false;
      } finally { trusted.dispose(); }
    },
    dispose() { closed = true; end(); for (const t of timers.values()) clearTimeout(t); },
  };
}

module.exports = { createJoining };
