'use strict';
// Files and folders added to a message (note 114): the chips above the message box. The host makes every chip, from a
// path it was given or checked itself; this is what it needs for that, with no vscode in it.
//
// How a chip reaches the agent was tried with a real run on each vendor (2026-12-03): Claude Code expands an @-mention
// in a message sent through its stream-json input, the tab's, a quoted one (@"/a b/c") too, folders as their listing;
// Codex does not, so it is given the paths and asked to read them. Both go in a block after the message, as the IDE
// context does, so a past message is shown without it.
const fs = require('fs'); const path = require('path'); const os = require('os');

const MAX_CHIPS = 50;          // on one message; more are left out, and the tab says so
const MAX_LIST = 20;           // rows in the @ list
const MAX_WALK = 30000;        // entries read under a folder that is no git repo (a home folder, say), before the list stops growing
const GIT_TIMEOUT_MS = 4000;
const OPEN = '<attached_files>', CLOSE = '</attached_files>';
const SAY = {
  claude: 'The user attached these files and folders to this message; read any whose contents are not included.',
  codex: 'The user attached these files and folders to this message, one absolute path per line: read them.',
};
const SKIP = new Set(['.git', 'node_modules']);

/** `p` as a chip may hold it: absolute, with no control character (a newline could carry text into the prompt), made plain. Null for anything else. */
function usablePath(p) {
  if (typeof p !== 'string' || !p || !path.isAbsolute(p) || /[\x00-\x1f\x7f]/.test(p)) return null;
  return path.resolve(p);
}

/** Claude Code's @-mention of a path: quoted when it has a space. Null when it cannot be one (a space and a quote). */
function mention(p) {
  if (!/\s/.test(p)) return '@' + p;
  return p.includes('"') ? null : '@"' + p + '"';
}

/** What goes after the message for `paths`: '' for none. */
function filesBlock(kind, paths) {
  if (!paths || !paths.length) return '';
  const lines = paths.map((p) => (kind === 'claude' ? mention(p) || p : p));
  return ['', '', OPEN, SAY[kind === 'claude' ? 'claude' : 'codex'], ...lines, CLOSE].join('\n');
}

/** The transcript's tag for a message's files: their names (a few, then how many more), and how many were not found. */
function filesTag(paths, missing) {
  const names = (paths || []).map((p) => path.basename(p));
  const shown = names.length > 3 ? names.slice(0, 2).join(', ') + ` and ${names.length - 2} more` : names.join(', ');
  const gone = missing ? `${missing} file${missing > 1 ? 's' : ''} not found` : '';
  return [shown, gone].filter(Boolean).join(' · ');
}

/**
 * A message as sent, split into what the user wrote and the names of the files the block named: a past message is shown
 * without the block, as a live one is. What follows the block (the IDE context) is kept, for its own reader.
 * @returns {{ text: string, names: string[] }}
 */
function splitAttached(said) {
  const s = String(said === undefined || said === null ? '' : said);
  const m = /(^|\n)<attached_files>\n/.exec(s);   // at the start too: a message of files alone, trimmed
  if (!m) return { text: s, names: [] };
  const at = m.index, from = at + m[0].length, end = s.indexOf('\n' + CLOSE, from - 1);
  if (end < 0) return { text: s, names: [] };
  const lines = s.slice(from, end).split('\n').slice(1);   // the first line is the sentence
  const names = lines.map((l) => { const m = /^@"(.*)"$/.exec(l); return path.basename(m ? m[1] : l.replace(/^@/, '')); }).filter(Boolean);
  return { text: (s.slice(0, at).replace(/\s+$/, '') + s.slice(end + CLOSE.length + 1)).replace(/\s+$/, ''), names };
}

/**
 * The paths of a drop (text/uri-list, or a list of URIs), each a usable path: file: URIs, and in a remote window the
 * vscode-remote URIs of its own remote, `remotes` (its authorities, as `ssh-remote+host`), which are their path on that
 * machine, where the host runs. Any other scheme or remote is ignored.
 */
function dropPaths(uris, { remotes = [] } = {}) {
  const list = typeof uris === 'string' ? uris.split(/\r?\n/) : Array.isArray(uris) ? uris : [];
  const ours = new Set(remotes.filter((r) => typeof r === 'string' && r).map((r) => r.toLowerCase()));
  const out = [];
  for (const u of list) {
    if (typeof u !== 'string' || !u.trim() || u.startsWith('#')) continue;
    let url; try { url = new URL(u.trim()); } catch (_) { continue; }
    let p;
    if (url.protocol === 'file:') { try { p = require('url').fileURLToPath(url); } catch (_) { continue; } }
    else if (url.protocol === 'vscode-remote:') {
      let auth; try { auth = decodeURIComponent(url.host).toLowerCase(); p = decodeURIComponent(url.pathname); } catch (_) { continue; }
      if (!ours.has(auth)) continue;
    } else continue;
    const ok = usablePath(p); if (ok) out.push(ok);
  }
  return out;
}

/** Files and folders under `dir` as git lists them (tracked, and untracked but not ignored), or null when git does not answer. */
function gitList(dir) {
  return new Promise((resolve) => {
    let child;
    try { child = require('child_process').execFile('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: dir, timeout: GIT_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' }, (err, out) => resolve(err ? null : out.split('\0').filter(Boolean))); } catch (_) { resolve(null); }
    if (child && child.stdin) child.stdin.end();
  });
}
/** Files under `dir`, walked without blocking the host, skipping SKIP, up to MAX_WALK entries. */
async function walk(dir) {
  const files = [], queue = [''];
  let seen = 0;
  while (queue.length && seen < MAX_WALK) {
    const rel = queue.shift();
    let ents; try { ents = await fs.promises.readdir(path.join(dir, rel), { withFileTypes: true }); } catch (_) { continue; }
    for (const e of ents) {
      if (SKIP.has(e.name) || ++seen > MAX_WALK) continue;
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) queue.push(r); else files.push(r);
    }
  }
  return files;
}
/**
 * Every file and folder under `dir`, as { rel, dir }: from git where `dir` is in a repo (what it ignores left out), else
 * walked. `git: false` walks.
 */
async function listUnder(dir, { git = true } = {}) {
  let files = git ? await gitList(dir) : null;
  if (files) files = files.filter((f) => !f.split('/').some((x) => SKIP.has(x)));
  else files = await walk(dir);
  const dirs = new Set();
  for (const f of files) for (let i = f.indexOf('/'); i >= 0; i = f.indexOf('/', i + 1)) dirs.add(f.slice(0, i));
  return [...dirs].map((rel) => ({ rel, dir: true })).concat(files.map((rel) => ({ rel, dir: false })));
}

const byName = (a, b) => (a.dir !== b.dir ? (a.dir ? -1 : 1) : a.rel.toLowerCase() < b.rel.toLowerCase() ? -1 : a.rel.toLowerCase() > b.rel.toLowerCase() ? 1 : 0);
/**
 * The @ list for what was typed after the @: a name starting with it, then a name holding it, then a path holding it;
 * shorter paths first within each. Nothing typed: the top level, folders first. At most MAX_LIST.
 */
function matchEntries(entries, q) {
  const query = String(q || '').toLowerCase();
  if (!query) return entries.filter((e) => !e.rel.includes('/')).sort(byName).slice(0, MAX_LIST);
  const scored = [];
  for (const e of entries) {
    const rel = e.rel.toLowerCase(), name = rel.slice(rel.lastIndexOf('/') + 1);
    const score = query.includes('/') ? (rel.startsWith(query) ? 1 : rel.includes(query) ? 3 : -1)
      : name.startsWith(query) ? 1 : name.includes(query) ? 2 : rel.includes(query) ? 3 : -1;
    if (score >= 0) scored.push({ e, score });
  }
  scored.sort((a, b) => a.score - b.score || a.e.rel.length - b.e.rel.length || (a.e.rel < b.e.rel ? -1 : 1));
  return scored.slice(0, MAX_LIST).map((x) => x.e);
}

/** Whether what follows the @ is a path from the root or the home folder, which lists that folder instead. */
const isAbsoluteQuery = (q) => typeof q === 'string' && (q.startsWith('/') || q === '~' || q.startsWith('~/'));
/**
 * An absolute path typed after @ (`/…`, `~/…`): the entries of its folder whose names start with what follows the last
 * slash, folders first; hidden ones only when that starts with a dot. { name, path, dir }, at most MAX_LIST.
 */
function listAbsolute(q, home = os.homedir()) {
  const full = q === '~' ? home + '/' : q.startsWith('~/') ? home + q.slice(1) : q;
  const cut = full.lastIndexOf('/'), folder = full.slice(0, cut + 1) || '/', prefix = full.slice(cut + 1).toLowerCase();
  let ents; try { ents = fs.readdirSync(folder, { withFileTypes: true }); } catch (_) { return []; }
  const out = [];
  for (const e of ents) {
    if (!e.name.toLowerCase().startsWith(prefix) || (e.name.startsWith('.') && !prefix.startsWith('.'))) continue;
    const p = path.join(folder, e.name);
    let dir = e.isDirectory();
    if (e.isSymbolicLink()) { try { dir = fs.statSync(p).isDirectory(); } catch (_) { continue; } }
    out.push({ name: e.name, path: p, dir, rel: e.name });
  }
  return out.sort(byName).slice(0, MAX_LIST).map(({ name, path: p, dir }) => ({ name, path: p, dir }));
}

module.exports = { MAX_CHIPS, MAX_LIST, usablePath, mention, filesBlock, filesTag, splitAttached, dropPaths, listUnder, matchEntries, isAbsoluteQuery, listAbsolute };
