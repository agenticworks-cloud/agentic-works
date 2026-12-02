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

/**
 * A repo's work on no remote: files changed (git status) and commits on no remote branch; null where git could not tell.
 * `signal` stops its git, and nothing more is asked after.
 */
async function repoState(dir, run, { signal } = {}) {
  const git = async (args) => {
    if (signal && signal.aborted) return null;
    try { const r = await run('git', ['--no-optional-locks', '-C', dir, ...args], signal ? { signal } : undefined); return r.code === 0 ? r.stdout : null; } catch { return null; }
  };
  const status = await git(['status', '--porcelain']);
  const ahead = await git(['rev-list', '--count', '--branches', '--not', '--remotes']);
  return {
    dir,
    full: parseOrigin(originOf(dir)),
    changed: status == null ? null : status.split('\n').filter(Boolean).length,
    unpushed: ahead == null ? null : Number(ahead.trim()) || 0,
  };
}

/**
 * Asks git about each repo in `dirs` (repoState), `limit` at a time, and hands each answer to `onEach` as it comes. A
 * repo that has not answered in `lateMs` is handed on as late, with nothing known, and its git stopped, so one slow
 * repo holds up only its own place (Sean, 2026-12-02: "it takes forever to generate the list on what's not pushed").
 * `signal` stops it all: what runs is stopped, and nothing more starts or is handed on.
 */
async function checkRepos(dirs, run, { limit = CHECK_LIMIT, lateMs = CHECK_LATE_MS, signal, onEach = () => {} } = {}) {
  const queue = [...dirs], out = [];
  const stopped = () => !!(signal && signal.aborted);
  const one = async (dir) => {
    const own = new AbortController(), stop = () => own.abort();
    if (signal) signal.addEventListener('abort', stop, { once: true });
    let timer;
    const late = new Promise((resolve) => {
      timer = setTimeout(() => { resolve({ dir, full: parseOrigin(originOf(dir)), changed: null, unpushed: null, late: true }); own.abort(); }, lateMs);
    });
    try { return await Promise.race([repoState(dir, run, { signal: own.signal }), late]); } finally {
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
 * Bytes under `p` (links not followed), and whether the walk stopped early; null when `signal` stopped it. It gives way
 * to the extension's other work every `slice` entries.
 */
async function sizeOf(p, { now = Date.now, slice = WALK_SLICE, signal } = {}) {
  const start = now();
  let bytes = 0, seen = 0, cut = false;
  const stack = [p];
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
 * What the Delete… box says about `p`, from what is known so far (Sean, 2026-12-02). `total`: the repos under it;
 * `repos`: the answers in so far (checkRepos'); `size`: sizeOf's, once counted; `remote`: the host's name when the
 * window is remote, where there is no trash; `workspace`: deleting a listed directory, which also leaves the list.
 * `atStake`: the repos with work on no remote, most unpushed commits first, then most changed files; `unread`: those
 * git couldn't answer for, or not in time. `ready`: every repo has answered or had its time. `name`: what is typed to
 * delete it, asked for a whole workspace or when something in it is at stake or unknown; null when Delete is enough.
 */
function boxModel(p, { home, remote = null, isDir = true, isLink = false, size = null, repos = [], total = 0, workspace = false } = {}) {
  const lines = [remote
    ? `Deleted for good: this window runs on ${remote}, which has no trash${workspace ? '; it also leaves the Workspaces list' : ''}.`
    : `Goes to the Trash${workspace ? ' and leaves the Workspaces list' : ''}.`];
  if (isLink) lines.push('A link: only the link goes, not what it points to.');
  const nameOf = (r) => path.relative(p, r.dir) || path.basename(p);
  const byName = (a, b) => a.name.localeCompare(b.name);
  const atStake = repos.filter((r) => (r.changed || 0) > 0 || (r.unpushed || 0) > 0)
    .map((r) => ({ dir: r.dir, name: nameOf(r), unpushed: r.unpushed || 0, changed: r.changed || 0 }))
    .map((r) => ({ ...r, what: [r.unpushed ? `${r.unpushed} unpushed` : '', r.changed ? `${r.changed} changed` : ''].filter(Boolean).join(' · ') }))
    .sort((a, b) => b.unpushed - a.unpushed || b.changed - a.changed || byName(a, b));
  const unread = repos.filter((r) => !((r.changed || 0) > 0 || (r.unpushed || 0) > 0) && (r.changed == null || r.unpushed == null))
    .map((r) => ({ dir: r.dir, name: nameOf(r), late: !!r.late, why: r.late ? 'not checked in time' : 'git couldn\'t read it' }))
    .sort(byName);
  const only = repos.length === 1 && total === 1 && repos[0].dir === p && !atStake.length && !unread.length ? repos[0] : null;
  const what = !isDir ? 'A file' : total ? plural(total, 'repo') : 'A folder';
  return {
    title: `Delete ${tilde(p, home)}?`,
    lines,
    forGood: !!remote,
    facts: isLink ? '' : [what, size ? `${size.cut ? 'over ' : ''}${human(size.bytes)}` : ''].filter(Boolean).join(' · '),
    atStake,
    unread,
    clean: only ? `${only.full ? `A clone of ${only.full}` : 'A git repo'}; nothing in it is uncommitted or unpushed.` : null,
    checked: repos.length,
    total,
    ready: repos.length >= total,
    name: workspace || atStake.length || unread.length ? path.basename(p) : null,
  };
}

module.exports = { refusal, reposUnder, repoState, checkRepos, sizeOf, boxModel, human, within };
