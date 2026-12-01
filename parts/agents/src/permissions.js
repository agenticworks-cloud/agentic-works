'use strict';
// What a workspace's switches allow a Claude tab to do without asking (note 108).
// Pure rules: no VS Code API, no storage; a host keeps the switches and calls decide().
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROWS = [
  { id: 'read', label: 'Read files and search them' },
  { id: 'edit', label: 'Edit and create files' },
  { id: 'delete', label: 'Delete files' },
  { id: 'shell', label: 'Run shell commands' },
  { id: 'commit', label: 'git commit' },
  { id: 'push', label: 'git push' },
  { id: 'web', label: 'Fetch from the web' },
  { id: 'mcpRead', label: 'Read from Jira, Confluence, Teams, …' },
  { id: 'mcpChange', label: 'Send, post or change in them' },
  { id: 'agents', label: 'Start sub-agents' },
];
const DEFAULTS = Object.fromEntries(ROWS.map(r => [r.id, r.id !== 'mcpChange']));
// /tmp's folders, beyond the Repos list, when the host is told to cover them: reading and editing there, nothing else
const TMP = '/tmp';
const TMP_VALUES = Object.fromEntries(ROWS.map(r => [r.id, r.id === 'read' || r.id === 'edit']));

/**
 * Real path of p; a path not there yet is its nearest existing ancestor's real path plus the rest. Null when p, or a
 * folder on its way, is there and does not resolve (a link to nothing, a loop): where it leads is not known.
 */
function place(p, realpath) {
  const rest = [];
  let cur = path.resolve(p);
  for (;;) {
    try { return path.join(realpath(cur), ...rest); } catch (_) { /* below */ }
    try { fs.lstatSync(cur); return null; } catch (e) { if (!e || e.code !== 'ENOENT') return null; }   // only "not there" climbs
    const up = path.dirname(cur);
    if (up === cur) return path.join(cur, ...rest);
    rest.unshift(path.basename(cur));
    cur = up;
  }
}
const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };
/** child's path from parent ('' for parent itself), or null when child is not parent or inside it. */
function inside(parent, child) {
  const rel = path.relative(parent, child);
  return rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel) ? null : rel;
}
/** The name of something directly in home that makes it home's own: a dot name, or Library in any case. */
const ownName = n => n.startsWith('.') || n.toLowerCase() === 'library';
/**
 * A path as a Mac's disk compares it: in any case (ſ as s, ẞ as ß too), composed or not; lowercased first, so nothing
 * lowercasing joins is split. Elsewhere this only asks more often.
 */
const fold = p => p.toLowerCase().normalize('NFC').toUpperCase().toLowerCase().normalize('NFC');
const within = (parent, child) => inside(fold(parent), fold(child));

/**
 * Where the link at p leads (place); for a link to nothing yet, where writing through it puts the file. Null when that
 * is not known: a loop, a link that cannot be read.
 */
function landing(p, realpath) {
  let cur = p;
  for (let hop = 0; hop < 8; hop++) {
    const real = place(cur, realpath);
    if (real !== null) return real;
    let to;
    try { to = fs.readlinkSync(cur); } catch (_) { return null; }
    cur = path.resolve(path.dirname(cur), to);
  }
  return null;
}

/**
 * What is never covered, for coverOf: home as named and as it lands (`homes`), whose dot folders and Library are its
 * own; where home's own entries lead when they are links (`roots`), as a dotfiles repository's ~/.ssh or ~/.gitconfig
 * does, a listed workspace too (~/.repos a link to ~/code); and Claude Code's folder, as an absolute claudeDir puts it
 * (`roots` too). Home is read once for this: the caller keeps what it gives for the rest of a question.
 */
function ownOf(home, claudeDir, realpath) {
  const realHome = place(home, realpath);
  const homes = [path.resolve(home), ...(realHome === null ? [] : [realHome])];
  const roots = [];
  let entries = [];
  try { entries = fs.readdirSync(home, { withFileTypes: true }); } catch (_) { /* no home to read: no links in it */ }
  for (const e of entries) {
    if (!ownName(e.name) || !e.isSymbolicLink()) continue;
    const to = landing(path.join(home, e.name), realpath);
    if (to !== null) roots.push(to);
  }
  if (typeof claudeDir === 'string' && path.isAbsolute(claudeDir)) {
    roots.push(path.resolve(claudeDir));
    const real = place(claudeDir, realpath);
    if (real !== null) roots.push(real);
  }
  return { homes, realHome: realHome === null ? path.resolve(home) : realHome, roots };
}

/**
 * Whether a path, as named and as it lands (real), is never covered (ownOf): in home's own named either way, in where
 * home's own leads, or a file home's own reaches by the same names through a link deeper in (~/.config/nvim a link into
 * a dotfiles repository, as stow makes it: the repository's nvim/.config/nvim/init.lua is ~/.config/nvim/init.lua).
 */
function isOwn(named, real, own, realpath) {
  for (const h of own.homes) for (const q of [named, real]) {
    const rel = within(h, q);
    if (rel && ownName(rel.split(path.sep)[0])) return true;
  }
  if (own.roots.some(r => within(r, real) !== null)) return true;
  const segs = real.split(path.sep);
  for (let i = 1; i < segs.length; i++) {
    if (!ownName(segs[i])) continue;
    const via = place(path.join(own.realHome, ...segs.slice(i)), realpath);
    if (via !== null && fold(via) === fold(real)) return true;
  }
  return false;
}

/**
 * The workspace whose switches decide for p, as written in `workspaces`, or null. Its folders are covered, dot folders
 * as any other (a repository's .git, .vscode, .claude), and everything inside them; files directly in it are not.
 * asDir: p is a tab's working folder (a workspace itself counts); else p is a path a tool names.
 * search: p is a folder a search reaches into; one that is or holds a listed workspace would reach past its switches.
 * home: its own dot folders and Library (~/.ssh, ~/.claude, ~/Library/LaunchAgents) are never covered, whichever
 * workspace holds them, named by home's path or by where they lead (isOwn); nor is a search that reaches them.
 * claudeDir: Claude Code's folder, an absolute path ($CLAUDE_CONFIG_DIR by default), is never covered either.
 * own: what ownOf gave for these, when the caller has it already.
 */
function coverOf(p, workspaces, { asDir = false, search = false, realpath = fs.realpathSync, home = os.homedir(), claudeDir = process.env.CLAUDE_CONFIG_DIR, own = null } = {}) {
  const real = place(p, realpath);
  if (real === null) return null;
  own = own || ownOf(home, claudeDir, realpath);
  if (search && [...own.homes, ...own.roots].some(r => within(real, r) !== null)) return null;
  if (isOwn(path.resolve(p), real, own, realpath)) return null;
  let best = null;
  for (const w of workspaces) {
    const rw = place(w, realpath);
    if (rw === null) continue;
    if (search && inside(real, rw) !== null) return null;
    const rel = inside(rw, real);   // `..odd` is a name, not a way up
    if (rel === null || (rel === '' && !asDir)) continue;
    if (!best || rw.length > best.rw.length) best = { w, rw, rel };
  }
  if (!best) return null;
  if (best.rel === '') return best.w;
  if (!asDir && !best.rel.includes(path.sep) && !isDir(real)) return null;
  return best.w;
}

/**
 * A command's words: quotes and backslashes dropped, so a quoted `sh -c` string's words count and `\rm` is rm; split on
 * blanks and the shell's punctuation, `=` and `!` too, so `alias.p=push` and `'!rm …'` give their words up.
 */
const words = command => String(command || '').replace(/["'\\]/g, '').split(/[\s;&|(){}<>`=!]+/).filter(Boolean);

/**
 * The kinds of thing a shell command does; always includes 'shell'. Found in its words wherever they stand, as the page
 * says: rm, rmdir or unlink (by basename) deletes; a git word followed later by commit or push commits or pushes. Asking
 * too often (`git log --grep push`) is the accepted direction.
 */
function classifyCommand(command) {
  const kinds = new Set(['shell']);
  let git = false;
  for (const w of words(command)) {
    const name = path.basename(w);
    if (['rm', 'rmdir', 'unlink'].includes(name)) kinds.add('delete');
    if (name === 'git') git = true;
    else if (git && w === 'commit') kinds.add('commit');
    else if (git && w === 'push') kinds.add('push');
  }
  return kinds;
}

const READ_TOOLS = new Set(['Read', 'Grep', 'Glob', 'LS', 'NotebookRead']);
const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const SEARCH_TOOLS = new Set(['Grep', 'Glob', 'LS']);
// the field each names its path in: the one it acts on, whatever else its input holds
const PATH_FIELD = { Read: 'file_path', Write: 'file_path', Edit: 'file_path', MultiEdit: 'file_path', NotebookEdit: 'notebook_path', NotebookRead: 'notebook_path', Grep: 'path', Glob: 'path', LS: 'path' };
// not query (SQL changes too) nor download (it writes a file): what cannot be taken back keeps its card
const READ_WORDS = new Set(['get', 'list', 'search', 'read', 'find', 'fetch', 'view', 'show']);
// a reading name holding one of these later is a change: get_or_create_user, find_and_replace, fetch_and_delete
const CHANGE_WORDS = new Set(['create', 'update', 'delete', 'remove', 'replace', 'set', 'add', 'post', 'send', 'write', 'edit', 'move',
  'rename', 'upload', 'download', 'put', 'patch', 'insert', 'modify', 'merge', 'close', 'assign', 'transition', 'archive', 'publish',
  'submit', 'approve', 'reply', 'forward', 'mark', 'apply', 'run', 'execute', 'start', 'stop', 'cancel', 'restart', 'trigger', 'import',
  'export', 'share', 'invite', 'accept', 'decline', 'respond']);

function mcpRow(tool) {
  const m = /^mcp__(.+?)__(.+)$/.exec(tool);
  if (!m || m[1] === 'codebase') return null;
  const w = m[2].toLowerCase().split(/[_-]+/).filter(Boolean);
  if (w.length > 1 && [m[1].toLowerCase(), 'jira', 'confluence'].includes(w[0])) w.shift();
  return READ_WORDS.has(w[0]) && !w.slice(1).some(x => CHANGE_WORDS.has(x)) ? 'mcpRead' : 'mcpChange';
}

/**
 * The folder an absolute or `~/` Glob pattern searches, as Claude Code splits it: the part before the first segment
 * holding *, ?, [ or {, or the folder of a pattern with none. Null for a pattern of the search's own folder; false for
 * one with a `..` segment, whose reach is not known.
 */
function globBase(pattern) {
  if (typeof pattern !== 'string') return null;
  const segs = pattern.split('/');
  if (segs.includes('..')) return false;
  if (!path.isAbsolute(pattern) && !pattern.startsWith('~/')) return null;
  const i = segs.findIndex(s => /[*?[{]/.test(s));
  return (i === -1 ? segs.slice(0, -1) : segs.slice(0, i)).join('/') || '/';
}

/**
 * The rows a tool call needs and the path it names, or null when switches never answer it. A search (`search`) naming no
 * path goes by the tab's folder; Glob's own folder (`base`) is judged too. A file tool naming no file of its own asks.
 */
function rowsFor(tool, input) {
  input = input || {};
  const field = PATH_FIELD[tool], v = field && input[field], named = typeof v === 'string' && v.trim() ? v : null;
  if (field && !named && !SEARCH_TOOLS.has(tool)) return null;
  if (SEARCH_TOOLS.has(tool)) {
    const base = tool === 'Glob' ? globBase(input.pattern) : null;
    return base === false ? null : { rows: ['read'], path: named, search: true, ...(base ? { base } : {}) };
  }
  if (READ_TOOLS.has(tool)) return { rows: ['read'], path: named };
  if (EDIT_TOOLS.has(tool)) return { rows: ['edit'], path: named };
  // Monitor runs its command as a shell command; one that opens a socket instead asks
  if (tool === 'Bash' || (tool === 'Monitor' && typeof input.command === 'string' && input.ws === undefined)) return { rows: [...classifyCommand(input.command)], path: null };
  if (tool === 'BashOutput' || tool === 'KillShell' || tool === 'TaskStop') return { rows: ['shell'], path: null };
  if (tool === 'WebFetch' || tool === 'WebSearch') return { rows: ['web'], path: null };
  if (tool === 'Task' || tool === 'Agent') return { rows: ['agents'], path: null };
  if (tool.startsWith('mcp__')) { const r = mcpRow(tool); return r && { rows: [r], path: null }; }
  return null;
}

/**
 * { from, rows } when every needed switch is on in the deciding workspace (answer yes), else null. A path Claude Code
 * says the call is held up on (blockedPath) must be covered too, as a named path, by a workspace with those switches on.
 * claudeDir: CLAUDE_CONFIG_DIR as the tab's environment has it (the extension's own when not said): Claude Code's
 * folder, set (an empty one too) from the tab's folder as Claude Code reads it, composed.
 */
function decide({ tool, input, mode, workdir, blockedPath, claudeDir = process.env.CLAUDE_CONFIG_DIR }, { workspaces, valuesOf, realpath = fs.realpathSync, home = os.homedir() }) {
  if (mode === 'plan') return null;
  const r = rowsFor(tool, input);
  if (!r) return null;
  const cc = typeof claudeDir === 'string' ? path.resolve(workdir, claudeDir.normalize('NFC')) : null;
  const opts = { realpath, home, own: ownOf(home, cc, realpath) };
  const on = w => !!w && r.rows.every(id => valuesOf(w)[id] === true);
  // a path as Claude Code reads it, so that the one judged is the one acted on: trimmed, `~` and `~/…` from home
  const at = p => { const s = p.trim(); return s === '~' ? home : s.startsWith('~/') ? path.join(home, s.slice(2)) : path.resolve(workdir, s); };
  // every folder the call names is covered, else the tab's folder is; the first decides the note. A search naming no
  // folder searches the tab's, so it is judged as one naming it
  const named = [r.path, r.base].filter(Boolean);
  const from = named.length ? named.map(p => coverOf(at(p), workspaces, { ...opts, search: !!r.search }))
    : [coverOf(workdir, workspaces, r.search ? { ...opts, search: true } : { ...opts, asDir: true })];
  if (blockedPath !== undefined && blockedPath !== null) from.push(typeof blockedPath === 'string' && blockedPath.trim() ? coverOf(at(blockedPath), workspaces, opts) : null);
  return from.every(on) ? { from: from[0], rows: r.rows } : null;
}

/** One line for the transcript: what was let through and by which workspace. */
function describeAllowed(tool, input, from, home) {
  input = input || {};
  const tilde = s => !home ? s : s === home ? '~' : s.startsWith(home + '/') ? '~' + s.slice(home.length) : s;
  // in a command, home only where it is a whole path prefix: not /home/leeann, nor /mnt/home/lee, for home /home/lee
  const prefix = home && new RegExp(`(^|[^\\w.~+@%/-])${home.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\w.~+@%-])`, 'g');
  let target = input.file_path || input.notebook_path || input.path;
  if (target) target = tilde(target);
  else if (input.command) {
    const c = prefix ? String(input.command).replace(prefix, '$1~') : String(input.command);
    target = c.length > 60 ? c.slice(0, 60) + '…' : c;
  } else target = input.url || input.query || '';
  return `${tool}${target ? ' ' + target : ''} — allowed (${tilde(from)})`;
}

const STALE_MS = 10000;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The switches kept per workspace and the workspaces Repos lists; nothing here waits on Repos (note 108). tmp says, at
 * each question, whether /tmp's folders are covered too.
 */
function createPermissionsHost({ memento, run, title, now = Date.now, tmp = () => false }) {
  const KEY = 'perch.permissions';
  let list = [], answeredAt = null, inflight = null;
  // what is kept, or null when it cannot be read (not an object of objects of booleans)
  const kept = () => {
    const v = memento.get(KEY);
    if (v === undefined) return {};
    return isObj(v) && Object.values(v).every(o => isObj(o) && Object.values(o).every(b => typeof b === 'boolean')) ? v : null;
  };
  const valuesOf = ws => {
    const k = kept();
    return { ...DEFAULTS, ...((k && Object.prototype.hasOwnProperty.call(k, ws) && k[ws]) || {}) };
  };
  async function set(ws, row, value) {
    const next = { ...(kept() || {}) };   // an unreadable value is replaced by just this change
    const rows = row === 'all' ? ROWS.map(r => r.id) : [row];
    const mine = { ...(Object.prototype.hasOwnProperty.call(next, ws) ? next[ws] : {}) };
    for (const id of rows) { if (value === DEFAULTS[id]) delete mine[id]; else mine[id] = value; }
    if (Object.keys(mine).length) next[ws] = mine; else delete next[ws];
    await memento.update(KEY, next);
  }
  function view(ws) {
    const v = valuesOf(ws), on = ROWS.filter(r => v[r.id]).length;
    const out = { path: ws, title: title(), all: on === ROWS.length ? true : on === 0 ? false : null, rows: ROWS.map(r => ({ id: r.id, label: r.label, value: v[r.id] })) };
    if (kept() === null) out.broken = true;
    return out;
  }
  function refresh() {
    if (inflight) return inflight;
    inflight = (async () => {
      try {
        const a = await run('gannet.workspaces');
        if (Array.isArray(a)) { list = a.filter(x => typeof x === 'string'); answeredAt = now(); }
      } catch (e) {
        // the Repos part off (switched off live, or not started yet): its command is not there, so nothing is covered
        // until it answers; any other failure keeps the last answer
        if (/not found/.test(String(e && e.message))) { list = []; answeredAt = now(); }
      }
      finally { inflight = null; }
    })();
    return inflight;
  }
  function workspaces() {
    if (answeredAt === null || now() - answeredAt > STALE_MS) refresh();
    return list;
  }
  function decide(req) {
    if (kept() === null) return null;
    const listed = workspaces();
    // /tmp's folders too, unless Repos lists /tmp itself: that workspace's own switches decide then
    if (!tmp() || listed.includes(TMP)) return module.exports.decide(req, { workspaces: listed, valuesOf });
    return module.exports.decide(req, { workspaces: [...listed, TMP], valuesOf: w => w === TMP ? TMP_VALUES : valuesOf(w) });
  }
  return { valuesOf, set, view, workspaces, refresh, decide };
}

module.exports = { ROWS, DEFAULTS, EDIT_TOOLS, classifyCommand, rowsFor, coverOf, decide, describeAllowed, createPermissionsHost };
