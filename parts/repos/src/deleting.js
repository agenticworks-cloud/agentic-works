'use strict';
// Delete… on a workspace's tree (Sean, 2026-12-01): what may be deleted, what a folder holds that is on no remote,
// and what the confirmation says. No VS Code dependency; git runs through `run` (runProcess), read only.
const fs = require('fs');
const path = require('path');
const { tilde } = require('./workspaces.js');
const { parseOrigin, originOf } = require('./localRepos.js');

const within = (p, dir) => { const r = path.relative(dir, p); return !r.startsWith('..') && !path.isAbsolute(r); };   // or equal
const SKIP = new Set(['node_modules', '.git']);
const REPO_DEPTH = 3;          // how far under a folder repos are looked for
const WALK_ENTRIES = 300000;   // the size walk stops after this many entries…
const WALK_MS = 3000;          // …or this long, and says "over"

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

/** A repo's work on no remote: files changed (git status) and commits on no remote branch; null where git could not tell. */
async function repoState(dir, run) {
  const git = async (args) => {
    try { const r = await run('git', ['--no-optional-locks', '-C', dir, ...args]); return r.code === 0 ? r.stdout : null; } catch { return null; }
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

/** Bytes under `p` (links not followed), and whether the walk stopped early. */
function sizeOf(p, { now = Date.now } = {}) {
  const start = now();
  let bytes = 0, seen = 0, cut = false;
  const stack = [p];
  while (stack.length) {
    if (++seen > WALK_ENTRIES || now() - start > WALK_MS) { cut = true; break; }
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
 * The confirmation: its title and the lines under it. `remote`: the host's name when the window is remote, where
 * there is no trash; `workspace`: deleting a listed directory, which also leaves the list.
 */
function confirmText(p, { home, remote = null, isDir = true, isLink = false, size = null, repos = [], workspace = false } = {}) {
  const name = tilde(p, home);
  const lines = [remote ? `It is deleted for good: this window runs on ${remote}, which has no trash to bring it back from.` : 'It goes to the Trash.'];
  if (isLink) lines.push('A link: only the link goes, not what it points to.');
  const at = repos.filter((r) => (r.changed || 0) > 0 || (r.unpushed || 0) > 0);
  const unknown = repos.filter((r) => r.changed == null || r.unpushed == null);
  if (at.length) {
    const what = (r) => [r.changed ? plural(r.changed, 'changed file') : '', r.unpushed ? plural(r.unpushed, 'unpushed commit') : ''].filter(Boolean).join(' and ');
    lines.push(`⚠ It holds work that is on no remote: ${at.map((r) => `${r.dir === p ? name : path.relative(p, r.dir)} has ${what(r)}`).join('; ')}.`);
  }
  if (unknown.length) lines.push(`⚠ git could not say whether ${unknown.map((r) => (r.dir === p ? name : path.relative(p, r.dir))).join(', ')} has work on no remote.`);
  if (repos.length === 1 && repos[0].dir === p && !at.length && !unknown.length) {
    lines.push(`${repos[0].full ? `A clone of ${repos[0].full}` : 'A git repo'}; nothing in it is uncommitted or unpushed.`);
  } else if (!isLink) {
    const bits = [];
    if (size) bits.push(`${size.cut ? 'over ' : ''}${human(size.bytes)}`);
    if (isDir && repos.length) bits.push(plural(repos.length, 'repo'));
    if (!isDir && !bits.length) bits.push('A file');
    if (bits.length) lines.push(bits.join(', ') + '.');
  }
  if (workspace) lines.push(`${name} is also taken off the Workspaces list.`);
  return { title: `Delete ${name}?`, detail: lines.join('\n\n') };
}

module.exports = { refusal, reposUnder, repoState, sizeOf, confirmText, human, within };
