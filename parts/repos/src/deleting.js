'use strict';
// Delete… on a workspace's tree (Sean, 2026-12-01): what may be deleted, what a folder holds that is on no remote,
// and what the Delete… box says (2026-12-02, deleteBox.js). No VS Code dependency; git runs through `run`
// (runProcess), read only.
const fs = require('fs');
const path = require('path');
const { tilde } = require('./workspaces.js');
const { parseOrigin, originOf } = require('./localRepos.js');

const within = (p, dir) => { const r = path.relative(dir, p); return !r.startsWith('..') && !path.isAbsolute(r); };   // or equal
const SKIP = new Set(['node_modules', '.git']);
const REPO_DEPTH = 3;          // how far under a folder repos are looked for
const WALK_ENTRIES = 300000;   // the size walk stops after this many entries…
const WALK_MS = 3000;          // …or this long, and says "over"
const WALK_SLICE = 2000;       // entries between two pauses for the extension's other work
const CHECK_LIMIT = 8;         // repos git is asked about at once
const CHECK_LATE_MS = 10000;   // a repo that has not answered in this long is not checked

/**
 * Why `p` may not be deleted, or null. Only inside a listed workspace directory, or one itself; never the home folder
 * or a folder holding it, nor one holding this extension or the VS Code server it runs in (the window would go with it).
 */
function refusal(p, { workspaces = [], home, keep = [] } = {}) {
  if (typeof p !== 'string' || !path.isAbsolute(p)) return 'not a path';
  const n = path.resolve(p);
  if (!workspaces.some((w) => within(n, path.resolve(w)))) return `${n} is not in a workspace`;
  if (home && within(path.resolve(home), n)) return `${tilde(n, home)} holds your home folder`;
  for (const k of keep) if (k && within(path.resolve(k), n)) return `${tilde(n, home)} holds the VS Code this window runs on`;
  try { fs.lstatSync(n); } catch { return `${tilde(n, home)} is not there`; }
  return null;
}

/** The git repos at or under `p`, at most REPO_DEPTH folders down; a link is not followed. */
function reposUnder(p) {
  const out = [];
  const walk = (dir, depth) => {
    let st;
    try { st = fs.lstatSync(dir); } catch { return; }
    if (!st.isDirectory()) return;
    if (fs.existsSync(path.join(dir, '.git'))) { out.push(dir); return; }
    if (depth >= REPO_DEPTH) return;
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) if (e.isDirectory() && !SKIP.has(e.name)) walk(path.join(dir, e.name), depth + 1);
  };
  walk(p, 0);
  return out.sort();
}

const real = (p) => { try { return fs.realpathSync(p); } catch { return null; } };

/**
 * The folder holding a checkout's commits, by its real path: its .git folder; for a worktree (its .git a file naming
 * the worktree's own folder in its repo's .git), its repo's, which that folder's commondir names; for a checkout whose
 * .git names a git folder of its own elsewhere, that one. null when it can't be read or isn't there.
 */
function storeOf(dir) {
  const dotgit = path.join(dir, '.git');
  let st;
  try { st = fs.statSync(dotgit); } catch { return null; }
  if (st.isDirectory()) return real(dotgit);
  let own = null;
  try { const m = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(dotgit, 'utf8')); if (m) own = real(path.resolve(dir, m[1])); } catch { /* unreadable */ }
  if (!own) return null;
  let common = null;
  try { common = real(path.resolve(own, fs.readFileSync(path.join(own, 'commondir'), 'utf8').trim())); } catch { /* none: a repo's own */ }
  return common || own;
}

/**
 * Who counts each repo's branches, so a repo with worktrees is counted once (Sean, 2026-12-02). A checkout whose .git
 * is a folder holds its repo's commits and counts them. A worktree holds none of them, and deleting it leaves its
 * branch in its repo, so it names that repo, which keeps them, or counts them when it goes too. A repo going with `p`
 * that has no checkout of its own there (a bare repo beside its worktrees) is counted by its first worktree.
 * → Map of each of `dirs` (reposUnder's) → null where it counts its repo's branches, else the repo it is a worktree of.
 */
function whoCounts(dirs, p) {
  const top = real(p) || path.resolve(p);
  const store = new Map(dirs.map((d) => [d, storeOf(d)]));
  const isOwn = (d) => store.get(d) !== null && store.get(d) === real(path.join(d, '.git'));
  const counted = new Set(dirs.filter(isOwn).map((d) => store.get(d)));
  const out = new Map();
  for (const d of dirs) {
    const s = store.get(d);
    if (!s || isOwn(d)) out.set(d, null);
    else if (within(s, top) && !counted.has(s)) { counted.add(s); out.set(d, null); }
    else out.set(d, path.basename(s) === '.git' ? path.dirname(s) : s);
  }
  return out;
}

/**
 * A repo's work on no remote: files changed (git status), and the commits no remote has that deleting it loses: every
 * local branch's and a detached HEAD's. A worktree's branches stay in `of`, the repo it is a worktree of (whoCounts'),
 * so a worktree counts only what its own detached HEAD alone holds. null where git could not tell. `signal` stops its
 * git, and nothing more is asked after.
 */
async function repoState(dir, run, { signal, of = null } = {}) {
  const git = async (args) => {
    if (signal && signal.aborted) return null;
    try { const r = await run('git', ['--no-optional-locks', '-C', dir, ...args], signal ? { signal } : undefined); return r.code === 0 ? r.stdout : null; } catch { return null; }
  };
  const status = await git(['status', '--porcelain']);
  const detached = (await git(['symbolic-ref', '-q', 'HEAD'])) === null;   // a HEAD on no branch, or git can't tell
  const ahead = !of ? await git(['rev-list', '--count', '--branches', ...(detached ? ['HEAD'] : []), '--not', '--remotes'])
    : detached ? await git(['rev-list', '--count', 'HEAD', '--not', '--branches', '--remotes']) : '0';
  return {
    dir,
    full: parseOrigin(originOf(dir)),
    of,
    changed: status == null ? null : status.split('\n').filter(Boolean).length,
    unpushed: ahead == null ? null : Number(ahead.trim()) || 0,
  };
}

/**
 * Asks git about each repo in `dirs` (repoState), `limit` at a time, and hands each answer to `onEach` as it comes. A
 * repo that has not answered in `lateMs` is handed on as late, with nothing known, and its git stopped, so one slow
 * repo holds up only its own place (Sean, 2026-12-02: "it takes forever to generate the list on what's not pushed").
 * `signal` stops it all: what runs is stopped, and nothing more starts or is handed on. `worktreeOf(dir)`: the repo a
 * worktree's branches are counted in (whoCounts'), or null.
 */
async function checkRepos(dirs, run, { limit = CHECK_LIMIT, lateMs = CHECK_LATE_MS, signal, worktreeOf = () => null, onEach = () => {} } = {}) {
  const queue = [...dirs], out = [];
  const stopped = () => !!(signal && signal.aborted);
  const one = async (dir) => {
    const own = new AbortController(), stop = () => own.abort();
    if (signal) signal.addEventListener('abort', stop, { once: true });
    let timer;
    const late = new Promise((resolve) => {
      timer = setTimeout(() => { resolve({ dir, full: parseOrigin(originOf(dir)), changed: null, unpushed: null, late: true }); own.abort(); }, lateMs);
    });
    try { return await Promise.race([repoState(dir, run, { signal: own.signal, of: worktreeOf(dir) }), late]); } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', stop);
    }
  };
  const worker = async () => {
    while (queue.length && !stopped()) {
      const r = await one(queue.shift());
      if (stopped()) return;
      out.push(r);
      onEach(r);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, worker));
  return out;
}

/**
 * The paths to delete, resolved: a repeat, or a path at or inside another, is left out; the rest in first-seen order.
 */
function fold(paths) {
  const abs = [...new Set(paths.map((p) => path.resolve(p)))];
  return abs.filter((p) => !abs.some((o) => o !== p && within(p, o)));
}

/**
 * Bytes under `p`, or under each of `p` when it is an array (one walk, under the one budget; links not followed), and
 * whether the walk stopped early; null when `signal` stopped it. It gives way to the extension's other work every
 * `slice` entries.
 */
async function sizeOf(p, { now = Date.now, slice = WALK_SLICE, signal } = {}) {
  const start = now();
  let bytes = 0, seen = 0, cut = false;
  const stack = Array.isArray(p) ? [...p] : [p];
  while (stack.length) {
    if (signal && signal.aborted) return null;
    if (++seen > WALK_ENTRIES || now() - start > WALK_MS) { cut = true; break; }
    if (seen % slice === 0) {
      await new Promise((resolve) => setImmediate(resolve));
      if (signal && signal.aborted) return null;
    }
    const f = stack.pop();
    let st;
    try { st = fs.lstatSync(f); } catch { continue; }
    bytes += st.size;
    if (!st.isDirectory()) continue;
    try { for (const n of fs.readdirSync(f)) stack.push(path.join(f, n)); } catch { /* unreadable: counted as it is */ }
  }
  return { bytes, cut };
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
function human(bytes) {
  const u = ['bytes', 'KB', 'MB', 'GB', 'TB'];
  let i = 0, v = bytes;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return i === 0 ? `${v} bytes` : `${v < 10 ? v.toFixed(1) : Math.round(v)} ${u[i]}`;
}

/**
 * The line for files open in an editor with unsaved changes that Delete would lose (2026-12-05): `n` of them; `many`
 * for several rows, `isDir` for a folder's files; null when none.
 */
function unsavedLine(n, { many = false, isDir = false } = {}) {
  if (!n) return null;
  const tail = 'unsaved changes in an editor, which go too.';
  if (many) return `⚠ ${n} of them ${n === 1 ? 'has' : 'have'} ${tail}`;
  if (isDir) return `⚠ ${plural(n, 'file')} in it ${n === 1 ? 'has' : 'have'} ${tail}`;
  return `⚠ It has ${tail}`;
}

/** The repos with work on no remote, most unpushed commits first, then most changed files; and those git couldn't
 * answer for, or not in time. `nameOf(repo)`: the name shown for it. */
function stakes(repos, nameOf) {
  const byName = (a, b) => a.name.localeCompare(b.name);
  const atStake = repos.filter((r) => (r.changed || 0) > 0 || (r.unpushed || 0) > 0)
    .map((r) => ({ dir: r.dir, name: nameOf(r), unpushed: r.unpushed || 0, changed: r.changed || 0 }))
    .map((r) => ({ ...r, what: [r.unpushed ? `${r.unpushed} unpushed` : '', r.changed ? `${r.changed} changed` : ''].filter(Boolean).join(' · ') }))
    .sort((a, b) => b.unpushed - a.unpushed || b.changed - a.changed || byName(a, b));
  const unread = repos.filter((r) => !((r.changed || 0) > 0 || (r.unpushed || 0) > 0) && (r.changed == null || r.unpushed == null))
    .map((r) => ({ dir: r.dir, name: nameOf(r), late: !!r.late, why: r.late ? 'not checked in time' : 'git couldn\'t read it' }))
    .sort(byName);
  return { atStake, unread };
}

/**
 * What the Delete… box says about `p`, from what is known so far (Sean, 2026-12-02). `total`: the repos under it;
 * `repos`: the answers in so far (checkRepos'); `size`: sizeOf's, once counted; `remote`: the host's name when the
 * window is remote, where there is no trash; `workspace`: deleting a listed directory, which also leaves the list.
 * `atStake`: the repos with work on no remote, most unpushed commits first, then most changed files; `unread`: those
 * git couldn't answer for, or not in time. `ready`: every repo has answered or had its time. `name`: what is typed to
 * delete it, asked for a whole workspace or when something in it is at stake or unknown; null when Delete is enough.
 */
function boxModel(p, { home, remote = null, isDir = true, isLink = false, size = null, repos = [], total = 0, workspace = false, unsaved = 0 } = {}) {
  const lines = [remote
    ? `Deleted for good: this window runs on ${remote}, which has no trash${workspace ? '; it also leaves the Workspaces list' : ''}.`
    : `Goes to the Trash${workspace ? ' and leaves the Workspaces list' : ''}.`];
  if (isLink) lines.push('A link: only the link goes, not what it points to.');
  const { atStake, unread } = stakes(repos, (r) => path.relative(p, r.dir) || path.basename(p));
  const only = repos.length === 1 && total === 1 && repos[0].dir === p && !atStake.length && !unread.length ? repos[0] : null;
  const what = !isDir ? 'A file' : total ? plural(total, 'repo') : 'A folder';
  return {
    title: `Delete ${tilde(p, home)}?`,
    lines,
    forGood: !!remote,
    facts: isLink ? '' : [what, size ? `${size.cut ? 'over ' : ''}${human(size.bytes)}` : ''].filter(Boolean).join(' · '),
    atStake,
    unread,
    unsaved: unsavedLine(unsaved, { isDir }),
    clean: !only ? null : only.of ? `A worktree of ${tilde(only.of, home)}, which keeps its commits; nothing in it is uncommitted.`
      : `${only.full ? `A clone of ${only.full}` : 'A git repo'}; nothing in it is uncommitted or unpushed.`,
    checked: repos.length,
    total,
    ready: repos.length >= total,
    name: workspace || atStake.length || unread.length ? path.basename(p) : null,
  };
}

/**
 * What the Delete… box says about several rows (2026-12-05): `paths` (fold's, so each is a row of its own); `folders`
 * and `files` count them; the rest as boxModel's, each repo named by its folder's base name. `name`: the count typed
 * to delete them, asked when something in them is at stake or unknown; null when Delete is enough.
 */
function manyModel(paths, { home, remote = null, folders = 0, files = 0, size = null, repos = [], total = 0, unsaved = 0 } = {}) {
  const count = paths.length;
  const what = [folders && plural(folders, 'folder'), files && plural(files, 'file')].filter(Boolean).join(' and ');
  const { atStake, unread } = stakes(repos, (r) => path.basename(r.dir));
  return {
    title: `Delete ${what}?`,
    lines: [remote ? `Deleted for good: this window runs on ${remote}, which has no trash.` : 'They go to the Trash.'],
    forGood: !!remote,
    facts: [what, total ? plural(total, 'repo') : '', size ? `${size.cut ? 'over ' : ''}${human(size.bytes)}` : ''].filter(Boolean).join(' · '),
    names: paths.map((p) => ({ name: path.basename(p), dir: p })),
    atStake,
    unread,
    unsaved: unsavedLine(unsaved, { many: true }),
    clean: null,
    checked: repos.length,
    total,
    ready: repos.length >= total,
    name: atStake.length || unread.length ? String(count) : null,
    count,
    many: true,
  };
}

module.exports = { refusal, reposUnder, whoCounts, repoState, checkRepos, fold, sizeOf, boxModel, manyModel, unsavedLine, human, within };
