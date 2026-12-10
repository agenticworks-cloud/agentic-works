'use strict';
// The watch (note 101, "What the watch sees"): tells the sidebar when a checkout's git answer may have changed, and
// which folders gained or lost files, through VS Code's own file watcher. From git's own folder it takes only what
// changes the answer (index, HEAD, the branch refs, packed-refs), so a run never sets off its own watch; a change to
// what the last answer lists as ignored asks nothing; a burst of events is one change per window.
const fs = require('fs');
const path = require('path');

const WATCH_WAIT_MS = 2000;

const dirOf = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
/** rel with '/', or null when p is not inside base (or is base itself). */
function within(base, p) {
  const rel = path.relative(base, p);
  if (!rel || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join('/');
}

/** The git folders of a checkout: { gitDir, commonDir }, or null when .git can't be read or names a folder not there. */
function gitDirsOf(root) {
  const dot = path.join(root, '.git');
  let st;
  try { st = fs.statSync(dot); } catch { return null; }
  if (st.isDirectory()) return { gitDir: dot, commonDir: dot };
  let gitDir;
  try {
    const m = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(dot, 'utf8'));
    if (!m) return null;
    gitDir = path.resolve(root, m[1]);
  } catch { return null; }
  if (!dirOf(gitDir)) return null;
  let commonDir = gitDir;
  try {
    const c = path.resolve(gitDir, fs.readFileSync(path.join(gitDir, 'commondir'), 'utf8').trim());
    if (dirOf(c)) commonDir = c;
  } catch { /* no commondir: the folder is its own */ }
  return { gitDir, commonDir };
}

const isBranchRef = (rel) => rel === 'packed-refs' || rel.startsWith('refs/heads/');

function createGitWatcher({ vscode, onChange, answerOf = () => undefined, timers = { setTimeout, clearTimeout }, waitMs = WATCH_WAIT_MS }) {
  const roots = new Map();   // root -> { watchers, timer, ask, dirs, gitDirs }

  function ignored(root, rel) {
    const map = answerOf(root);
    if (!map) return false;
    if (map.files && Object.hasOwn(map.files, rel) && map.files[rel].colour === 'ignored') return true;
    if (!map.under) return false;
    const parts = rel.split('/');
    for (let i = 1; i <= parts.length; i++) {
      const up = parts.slice(0, i).join('/');
      if (Object.hasOwn(map.under, up) && map.under[up].colour === 'ignored') return true;
    }
    return false;
  }

  function handle(root, state, kind, fsPath) {
    let ask = false, dir = null;
    const { gitDirs } = state;
    const inGit = gitDirs && within(gitDirs.gitDir, fsPath);
    const inCommon = gitDirs && gitDirs.commonDir !== gitDirs.gitDir && within(gitDirs.commonDir, fsPath);
    if (inGit) {
      const same = gitDirs.commonDir === gitDirs.gitDir;
      ask = inGit === 'index' || inGit === 'HEAD' || (same && isBranchRef(inGit));
    } else if (inCommon) {
      ask = isBranchRef(inCommon);
    } else {
      const rel = within(root, fsPath);
      if (rel === null) return;
      ask = path.basename(fsPath) === '.gitignore' || !ignored(root, rel);
      if (kind !== 'change') dir = path.dirname(fsPath);
    }
    if (!ask && !dir) return;
    if (ask) state.ask = true;
    if (dir) state.dirs.add(dir);
    if (state.timer === null) {
      state.timer = timers.setTimeout(() => {
        const out = { ask: state.ask, dirs: [...state.dirs] };
        state.timer = null; state.ask = false; state.dirs = new Set();
        onChange(root, out);
      }, waitMs);
    }
  }

  function start(root) {
    const gitDirs = gitDirsOf(root);
    const state = { watchers: [], timer: null, ask: false, dirs: new Set(), gitDirs };
    const watch = (base, pattern) => {
      const x = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(base), pattern));
      for (const [on, kind] of [['onDidCreate', 'create'], ['onDidChange', 'change'], ['onDidDelete', 'delete']]) {
        x[on]((u) => handle(root, state, kind, u.fsPath));
      }
      state.watchers.push(x);
    };
    watch(root, '**');
    if (gitDirs) {
      const same = gitDirs.commonDir === gitDirs.gitDir;
      if (within(root, gitDirs.gitDir) === null) {
        watch(gitDirs.gitDir, same ? '{index,HEAD,packed-refs,refs/heads/**}' : '{index,HEAD}');
      }
      if (!same && within(root, gitDirs.commonDir) === null) watch(gitDirs.commonDir, '{packed-refs,refs/heads/**}');
    }
    roots.set(root, state);
  }

  function stop(root) {
    const state = roots.get(root);
    if (!state) return;
    if (state.timer !== null) timers.clearTimeout(state.timer);
    for (const x of state.watchers) x.dispose();
    roots.delete(root);
  }

  return {
    set(list) {
      const want = new Set(list);
      for (const root of [...roots.keys()]) if (!want.has(root)) stop(root);
      for (const root of want) if (!roots.has(root)) start(root);
    },
    dispose() { for (const root of [...roots.keys()]) stop(root); },
  };
}

module.exports = { createGitWatcher, gitDirsOf, WATCH_WAIT_MS };
