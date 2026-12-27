'use strict';
// A Claude sign-in's own Claude Code folder (CLAUDE_CONFIG_DIR): its own login and account file, and links to the rest
// of ~/.claude. Nothing here runs claude, and the login is never read, copied or linked.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { expandHome } = require('./gateway');

const PROFILE_ROOT = '~/.config/agentic-works/profiles';
// What stays in the folder and is never linked: everything tied to the signed-in account, its organization, a token, a
// remote or cloud session, a daemon or server, a lock, or telemetry and usage. Claude Code makes them again in the
// folder. The list is from the bundled Claude Code (note 230) and is checked again on upgrades; isOwnEntry adds a name guard.
const OWN_ENTRIES = [
  // the login (it holds the MCP servers' OAuth sign-ins, `mcpOAuth`) and the account file with its backups
  '.credentials.json', '.claude.json', '.claude.json.backup', 'backups',
  // tokens
  '.session_ingress_token', '.oauth_token', '.api_key', 'hfi-auth.json',
  // the organization's managed settings and policy limits, their signatures and stamps, and the consent to apply them
  'remote-settings.json', 'remote-settings.json.signature.json', 'remote-settings.json.signature-iat.json',
  'remote-settings.json.synced-at', 'remote-settings-consent.json', 'remote-settings-helper-consent',
  'policy-limits.json', 'policy-limits.json.signature.json', 'policy-limits.json.signature-iat.json',
  'policy-limits.json.stamp.json',
  // caches bound to the account
  'mcp-needs-auth-cache.json', 'mcp-discovery-cache', 'statsig', 'state', 'stats-cache.json',
  // remote and cloud sessions, servers, daemons, and the live sessions
  'remote', 'remote-control', 'teams', 'ccr', 'ccr-home-seed.json', 'bridge-spawn', 'server-sessions.json', 'seed-admin',
  'daemon', 'jobs', 'sessions', 'systemd', 'shares', 'file-transfers', 'active-time.json',
  // locks
  'computer-use.lock', 'server.lock',
  // telemetry and usage
  'telemetry', 'usage-data', 'feedback', 'feedback-bundles', 'uploads',
  // what Claude Code does not carry to another home when it seeds one
  'image-cache', 'paste-cache', 'mcp-skill-archives', 'api-dumps', 'chrome', 'downloads', 'local-settings',
  'project-settings', 'scratch', 'storage-v2', 'antproto.json', '.cc-writes',
];
const OWN_NAME = /token|credential|secret|auth|\.lock$|\.pid$|^\.claude\.json|^\.host-config-snapshot-/i;
const TOP_KEYS = ['mcpServers'];
const PROJECT_KEYS = ['mcpServers', 'allowedTools', 'hasTrustDialogAccepted', 'enabledMcpjsonServers', 'disabledMcpjsonServers'];
// The most links followed on the way to one path: the kernel's own limit on Linux (macOS stops at 32).
const MAX_LINKS = 40;

/** The folder of profile `id`. */
function folderFor(id, home = os.homedir()) {
  return path.join(expandHome(PROFILE_ROOT, home), String(id), 'claude');
}

/** Whether an entry of the folder stays its own: it is listed, or its name says token, credential, secret, auth, lock or pid, or starts with `.claude.json` or `.host-config-snapshot-`. */
function isOwnEntry(name) { return OWN_ENTRIES.includes(name) || OWN_NAME.test(name); }

function isDir(p) {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

function lstatOrNull(p) {
  try { return fs.lstatSync(p); } catch { return null; }
}

/** lstat, or null only when nothing is there (ENOENT); any other error (no right to search its folder, say) throws. */
function lstatIfThere(p) {
  try { return fs.lstatSync(p); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}

/** The names in a path, after its root: empty ones and `.` left out. */
function namesOf(rest) { return rest.split(path.sep === '\\' ? /[\\/]+/ : /\/+/).filter((x) => x && x !== '.'); }

/**
 * Where a path is, as the kernel sees it: the native real path of its nearest existing ancestor (`..` taken through
 * links, as the kernel does) with the rest, which must not hold `..`, after it.
 */
function resolveReal(p) {
  const raw = path.isAbsolute(p) ? p : process.cwd() + path.sep + p;
  const root = path.parse(raw).root; // `/`, a drive or a UNC share
  const parts = namesOf(raw.slice(root.length));
  const rest = [];
  while (true) {
    try { return path.join(fs.realpathSync.native(root + parts.join(path.sep)) /* not path.join: it would take `..` by text */, ...rest); } catch { /* go up */ }
    if (!parts.length) return path.join(root, ...rest);
    rest.unshift(parts.pop());
    if (rest[0] === '..') throw new Error(`Cannot tell where ${p} is: a \`..\` after a folder that is not there.`);
  }
}

/** The place a path names: the folder it is in, as the kernel sees it, and its last name, not followed if a link. */
function placeOf(p) {
  const base = path.basename(p);
  return base && base !== '.' && base !== '..' ? path.join(resolveReal(path.dirname(p)), base) : resolveReal(p);
}

/**
 * The way the kernel goes to `p`, name by name: each place it looks up (the real path of the folder it is in and a
 * name), so every link of the chain and every folder passed, and where it ends. Throws past MAX_LINKS links, and at a
 * `..` after a name that is not there or is not a folder.
 */
function route(p) {
  const raw = path.isAbsolute(p) ? p : process.cwd() + path.sep + p;
  let cur = path.parse(raw).root;
  let todo = namesOf(raw.slice(cur.length));
  const places = [];
  let links = 0;
  let missing = false; // past a name that is not there, or not a folder: nothing more is looked up
  while (todo.length) {
    const name = todo.shift();
    if (name === '..') {
      if (missing) throw new Error(`Cannot tell where ${p} is: a \`..\` after a folder that is not there.`);
      cur = path.dirname(cur);
      continue;
    }
    const next = path.join(cur, name);
    places.push(next);
    const st = missing ? null : lstatOrNull(next);
    if (st && st.isSymbolicLink()) {
      if (++links > MAX_LINKS) throw new Error(`Cannot tell where ${p} leads: more than ${MAX_LINKS} links.`);
      const text = fs.readlinkSync(next);
      const root = path.parse(text).root;
      if (root) cur = path.resolve(cur, root); // an absolute link starts again at its root
      todo = namesOf(text.slice(root.length)).concat(todo);
      continue;
    }
    if (!st || !st.isDirectory()) missing = true;
    cur = next;
  }
  return { places, end: cur };
}

function inside(child, parent) { return child.startsWith(parent.endsWith(path.sep) ? parent : parent + path.sep); }

/** Whether a resolved path is a profile's folder: exactly `<root>/<id>/claude`, `<id>` one name, not `.` or `..`. */
function isProfileFolder(p, root) {
  const id = path.basename(path.dirname(p));
  return path.basename(p) === 'claude' && path.dirname(path.dirname(p)) === root && !!id && id !== '.' && id !== '..';
}

function identity(p) {
  try { const st = fs.statSync(p, { bigint: true }); return `${st.dev}:${st.ino}`; } catch { return null; }
}

/** The identities of a resolved path's nearest existing ancestor (or itself) and all above it. */
function chainOf(resolved) {
  const ids = [];
  for (let cur = resolved; ; cur = path.dirname(cur)) {
    const id = identity(cur);
    if (id) ids.push(id);
    if (path.dirname(cur) === cur) return ids;
  }
}

/** Whether the resolved paths are the same place, or one lies inside the other, by name and by identity (case-insensitive volumes). */
function overlap(a, b) {
  if (a === b || inside(a, b) || inside(b, a)) return true;
  const ia = identity(a);
  const ib = identity(b);
  if (ia && ia === ib) return true;
  if (ia && chainOf(b).includes(ia)) return true;
  if (ib && chainOf(a).includes(ib)) return true;
  return false;
}

/** Whether a resolved path is the folder or lies inside it, by name or by identity. */
function within(p, folder) {
  if (p === folder || inside(p, folder)) return true;
  const id = identity(folder);
  return !!id && chainOf(p).includes(id);
}

/** Whether the folder is ~/.claude: the same place by identity (given as `~/.claude`, absolute, or through a link). */
function isDefaultFolder(folder, home = os.homedir()) {
  try {
    const f = resolveReal(expandHome(folder, home));
    const d = resolveReal(path.join(home, '.claude'));
    const idf = identity(f);
    return f === d || (!!idf && idf === identity(d));
  } catch { return false; }
}

/**
 * Whether a resolved folder clashes with `claudeDir`: the kernel's way to it passes a place inside the folder (a link
 * of its chain, at any hop, or a folder it goes through), or where it ends is the folder, lies inside it or holds it.
 * Throws when that way cannot be told (see route).
 */
function clashes(folder, claudeDir) {
  const { places, end } = route(claudeDir);
  return places.some((p) => within(path.dirname(p), folder)) || overlap(folder, end) || overlap(folder, resolveReal(claudeDir));
}

/**
 * The JSON object in the file: {} when there is no file, null when it cannot be read as an object or is not a regular
 * file. It is opened without waiting and checked before it is read, so a FIFO there is never waited on.
 */
function readState(file) {
  let text;
  try {
    const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0));
    try {
      if (!fs.fstatSync(fd).isFile()) return null;
      text = fs.readFileSync(fd, 'utf8');
    } finally { fs.closeSync(fd); }
  } catch (e) { return e.code === 'ENOENT' ? {} : null; }
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch { return null; }
}

/**
 * Copies a file next to `dst` and renames it over, keeping the mode `dst` has (or the source's when it is new). The
 * temp file is made new: anything already at its name (a FIFO, a link) fails the copy, never waited on or written
 * through.
 */
function copyOver(src, dst, existing) {
  const tmp = `${dst}.${process.pid}.tmp`;
  try {
    fs.copyFileSync(src, tmp, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(tmp, (existing || fs.statSync(src)).mode & 0o777);
    fs.renameSync(tmp, dst);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* none */ }
    throw e;
  }
}

/**
 * Where a link moved out of the folder's entry `from` (to `to` in ~/.claude) points. A link to a place inside `from`
 * points at the same place under `to`: a relative link that only goes down keeps its text, which leads there; any other
 * gets that place as an absolute target. Any other link gets an absolute target: the place it pointed at. Throws when
 * that place cannot be told.
 */
function carriedTarget(src, { from, to }) {
  const text = fs.readlinkSync(src);
  const at = placeOf(path.isAbsolute(text) ? text : path.dirname(src) + path.sep + text);
  if (at !== from && !inside(at, from)) return at;
  if (!path.isAbsolute(text) && !namesOf(text).includes('..') && path.join(path.dirname(src), text) === at) return text;
  return path.join(to, path.relative(from, at));
}

/**
 * Moves what is new in `src` into `dst`, for the folder's entry `from` going to `to` in ~/.claude: a newer file goes
 * over an older one, and nothing in `dst` is lost. A `dst` that is there is taken as the kernel sees it, through any
 * link. A link in `src` is carried over (see carriedTarget) when `dst` has nothing by its name, and dropped otherwise.
 * A new folder is made 700, filled, then given the source's mode. Throws when it cannot be done: a `src` that can't be
 * read (it counts as not there only on ENOENT), something that is neither a file nor a folder (a FIFO would never end
 * a copy), a dangling link, a file where a folder is, or a `dst` that is the profile's `folder`, lies inside it or
 * holds it (a folder by name and by identity, a file by the folder it is in), since what goes there is deleted with the
 * entry. Returns whether it changed `dst`.
 */
function mergeInto(src, dst, ctx) {
  const s = lstatIfThere(src);
  if (!s) return false;
  if (s.isSymbolicLink()) {
    if (lstatOrNull(dst)) return false;
    fs.symlinkSync(carriedTarget(src, ctx), dst);
    return true;
  }
  if (!s.isDirectory() && !s.isFile()) throw new Error(`${path.basename(src)} is neither a file nor a folder.`);
  if (!lstatOrNull(dst)) {
    if (s.isDirectory()) {
      fs.mkdirSync(dst, { mode: 0o700 });
      fs.chmodSync(dst, 0o700); // the umask may have cut it
      for (const name of fs.readdirSync(src)) mergeInto(path.join(src, name), path.join(dst, name), ctx);
      fs.chmodSync(dst, s.mode & 0o777); // once full: chmod is not cut by the umask
    } else {
      fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL);
      fs.chmodSync(dst, s.mode & 0o777);
    }
    return true;
  }
  dst = fs.realpathSync.native(dst);
  const d = fs.statSync(dst);
  if (d.isDirectory() ? overlap(dst, ctx.folder) : within(path.dirname(dst), ctx.folder)) {
    throw new Error(`${path.basename(src)} leads back into the profile's folder.`);
  }
  if (s.isDirectory() && d.isDirectory()) {
    let changed = false;
    for (const name of fs.readdirSync(src)) if (mergeInto(path.join(src, name), path.join(dst, name), ctx)) changed = true;
    return changed;
  }
  if (s.isFile() && d.isFile()) {
    if (s.mtimeMs <= d.mtimeMs) return false;
    copyOver(src, dst, d);
    return true;
  }
  throw new Error(`${path.basename(src)} is a ${s.isDirectory() ? 'folder' : 'file'} here and not there.`);
}

/**
 * Deletes a path without following links. A folder that lacks its owner's write right is given it, so one the owner
 * can list and search (555, say) empties; never read or search, so a folder whose children can't be listed or looked
 * up makes the removal fail, and they stay. It runs only inside a profile's folder.
 */
function removeTree(p) {
  const st = lstatOrNull(p);
  if (!st) return;
  if (st.isDirectory()) {
    if (!(st.mode & 0o200)) fs.chmodSync(p, (st.mode & 0o777) | 0o200);
    for (const name of fs.readdirSync(p)) removeTree(path.join(p, name));
    fs.rmdirSync(p);
  } else fs.unlinkSync(p);
}

/**
 * One entry of the resolved `folder`: link it, after moving into `target` what the folder made. Returns 'merged',
 * 'linked' or 'stays'.
 */
function settle(dest, target, claudeExists, folder) {
  const st = lstatOrNull(dest);
  let merged = false;
  if (st && st.isSymbolicLink()) {
    const ok = fs.readlinkSync(dest) === target && lstatOrNull(target);
    if (ok) return 'linked';
    fs.unlinkSync(dest);
  } else if (st) {
    if (!claudeExists) return 'stays';
    merged = mergeInto(dest, target, { folder, from: dest, to: target });
    removeTree(dest);
  }
  if (!lstatOrNull(target)) return 'stays';
  fs.symlinkSync(target, dest);
  return merged ? 'merged' : 'linked';
}

/**
 * Makes the folder (mode 700) and links each entry of `claudeDir` but the own entries into it. A file or directory found
 * where a link should be goes over the entry in `claudeDir` when newer (a directory: its new children), then the link
 * comes back. Something made in the folder that `claudeDir` lacks moves there and is linked, once `claudeDir` exists.
 * With `starts`, as a process is to start there, `projects` is made in `claudeDir`, where neither has it, and linked.
 * A link to an entry that is gone, and a link to an own entry, is removed. An entry that fails stays as it was and the
 * rest go on. Throws, changing nothing, when the folder is not inside the profiles folder or is not a profile's folder
 * there (`<id>/claude`), and when it is `claudeDir`, lies inside it or holds it, or `claudeDir`'s way passes inside it
 * (see clashes). Returns the names linked and merged, and the failures.
 */
function prepareFolder(folder, claudeDir, home = os.homedir(), { starts = false } = {}) {
  const asked = expandHome(folder, home);
  const source = path.resolve(expandHome(claudeDir, home));
  // One resolution by the kernel, used for the checks and for everything after them.
  folder = resolveReal(asked);
  const root = resolveReal(expandHome(PROFILE_ROOT, home));
  if (!inside(folder, root)) {
    throw new Error(`The folder ${asked} is outside the profiles folder.`);
  }
  if (!isProfileFolder(folder, root)) {
    throw new Error(`The folder ${asked} is not a profile's folder (<id>/claude in the profiles folder).`);
  }
  if (clashes(folder, source)) {
    throw new Error(`The folder ${asked} is the same place as ${claudeDir}, lies inside it or holds it.`);
  }
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  fs.chmodSync(folder, 0o700);
  const linked = [];
  const merged = [];
  const failed = [];
  const claudeExists = isDir(source);
  const names = new Set();
  if (claudeExists) for (const n of fs.readdirSync(source)) names.add(n);
  for (const n of fs.readdirSync(folder)) names.add(n);
  for (const name of names) {
    const dest = path.join(folder, name);
    const target = path.join(source, name);
    try {
      const st = lstatOrNull(dest);
      if (isOwnEntry(name)) {
        if (st && st.isSymbolicLink() && path.resolve(folder, fs.readlinkSync(dest)).startsWith(source + path.sep)) fs.unlinkSync(dest);
        continue;
      }
      if (!st && !lstatOrNull(target)) continue;
      if (st && st.isSymbolicLink() && !lstatOrNull(target)) {
        if (!fs.existsSync(dest)) fs.unlinkSync(dest);
        continue;
      }
      const r = settle(dest, target, claudeExists, folder);
      if (r === 'merged') { merged.push(name); linked.push(name); } else if (r === 'linked') linked.push(name);
    } catch (e) {
      failed.push({ name, error: String(e && e.message || e) });
    }
  }
  // The conversations are shared from the first start on: one kept in this folder until its next start couldn't be gone
  // on with on another account meanwhile, nor read by the tab, which looks in `claudeDir`.
  const [own, shared] = [folder, source].map((d) => path.join(d, 'projects'));
  if (starts && claudeExists && !lstatOrNull(own)) {
    try {
      fs.mkdirSync(shared, { recursive: true, mode: 0o700 });   // no failure where another window has just made it
      fs.symlinkSync(shared, own);
      linked.push('projects');
    } catch (e) {
      failed.push({ name: 'projects', error: String(e && e.message || e) });
    }
  }
  return { linked, merged, failed };
}

/**
 * Writes `text` to `file` through a temp file in the same folder, mode 600, flushed to disk before it is put in place
 * (a crash then leaves the old file or the new one, never an empty one). The temp file is made new (opened 'wx'):
 * anything already at its name (a FIFO, a link) fails the write, never waited on or written through. With `replace`
 * false the file is made new as well: the temp file is linked in, which fails (EEXIST) when a file is there, put there
 * by another process since it was looked for, say; it is left as it is.
 *
 * Kept apart from gateway.writeAtomic on purpose. That one writes the key files, and follows a link at `file` to the
 * file it points at, which it replaces. This one is for a profile's own folder, where a link could lead to ~/.claude's
 * account file: it never writes through a link at `file` (a rename puts the new file in the link's place), and it can
 * make a file new without replacing one that is there (no-replace). Merged, one of the two would lose its guard.
 * @param {{ replace?: boolean }} [o]
 */
function writeAtomic(file, text, { replace = true } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    const fd = fs.openSync(tmp, 'wx', 0o600);   // new, never one that is there; its owner's only from the start
    try {
      if (process.platform !== 'win32') fs.fchmodSync(fd, 0o600);   // the umask may have taken from it
      fs.writeFileSync(fd, text);
      fs.fsyncSync(fd);   // on disk before it is put in place
    } finally { fs.closeSync(fd); }
    if (replace) fs.renameSync(tmp, file); else fs.linkSync(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* none */ }
    throw e;
  }
  if (!replace) try { fs.unlinkSync(tmp); } catch { /* the file is in place: only its temp name is left */ }
}

/**
 * Copies into the profile's account file the MCP servers and, per project, the trust and tool settings of the home
 * file. The profile's own keys stay. A file of either that cannot be read as an object changes nothing.
 */
function syncAccountFile(profileJsonPath, homeJsonPath) {
  const home = readState(homeJsonPath);
  const own = readState(profileJsonPath);
  if (!home || !own) return;
  for (const k of TOP_KEYS) if (k in home) own[k] = home[k];
  const projects = home.projects && typeof home.projects === 'object' ? home.projects : {};
  for (const [dir, p] of Object.entries(projects)) {
    if (!p || typeof p !== 'object') continue;
    const take = PROJECT_KEYS.filter((k) => k in p);
    if (!take.length) continue;
    if (!own.projects || typeof own.projects !== 'object') own.projects = {};
    if (!own.projects[dir] || typeof own.projects[dir] !== 'object') own.projects[dir] = {};
    for (const k of take) own.projects[dir][k] = p[k];
  }
  writeAtomic(profileJsonPath, JSON.stringify(own, null, 2) + '\n');
}

/**
 * Where removeFolder would delete: a profile's folder, `<id>/claude` in the profiles folder, as the path to remove. Given
 * the profile's `id`, that profile's folder only, as the kernel sees it. Changes nothing; anything else throws, saying
 * why (Remove asks first, so that nothing is signed out or ended for a folder it would then refuse).
 */
function removablePath(folder, home = os.homedir(), id = null) {
  const raw = expandHome(folder, home);
  if (raw.split(path.sep).includes('..')) throw new Error(`Refusing to remove ${folder}: it is not inside the profiles folder.`);
  const p = path.resolve(raw);
  const root = resolveReal(expandHome(PROFILE_ROOT, home));
  // The parent's real path: the folder itself may be a link, and only the link goes.
  const placed = path.join(resolveReal(path.dirname(p)), path.basename(p));
  if (!inside(placed, root)) {
    throw new Error(`Refusing to remove ${folder}: it is not inside the profiles folder.`);
  }
  if (!isProfileFolder(placed, root)) {
    throw new Error(`Refusing to remove ${folder}: it is not a profile's folder (<id>/claude in the profiles folder).`);
  }
  if (id !== null && path.basename(path.dirname(placed)) !== String(id)) {
    throw new Error(`Refusing to remove ${folder}: it is not ${id}'s folder (${id}/claude in the profiles folder).`);
  }
  // A link goes alone, so its parent is what counts; anything else goes whole.
  const where = lstatOrNull(p)?.isSymbolicLink() ? resolveReal(path.dirname(p)) : resolveReal(p);
  if (clashes(where, path.join(home, '.claude'))) {
    throw new Error(`Refusing to remove ${folder}: it overlaps ${path.join(home, '.claude')}.`);
  }
  return p;
}

/**
 * How profile `id`'s folder stands, for Remove (R58): 'own', a folder there itself, not a link, whose real path is
 * exactly `<real root>/<id>/claude`; 'none', nothing there yet, at that place; 'link', a link there (made by hand); or
 * 'other', anything else (a file there, a folder reached through a link, one that can't be looked at). Only an 'own' or
 * 'none' folder is Claude Code run in to sign out, and settled first: through a link, it would act on whatever the link
 * leads to. Changes nothing; never throws.
 * @returns {'own'|'none'|'link'|'other'}
 */
function folderKind(folder, home = os.homedir(), id) {
  try {
    const p = path.resolve(expandHome(folder, home));
    const st = lstatIfThere(p);
    if (st && st.isSymbolicLink()) return 'link';
    if (st && !st.isDirectory()) return 'other';
    const confined = path.join(resolveReal(expandHome(PROFILE_ROOT, home)), String(id), 'claude');
    if (resolveReal(p) !== confined) return 'other';
    return st ? 'own' : 'none';
  } catch { return 'other'; }
}

/**
 * The entries of a profile's folder that are neither its own (isOwnEntry) nor links, sorted: what a run made there that
 * ~/.claude lacks until the folder is settled (prepareFolder moves it there), which deleting the folder would lose (R59).
 * None for a link at the folder's place, or nothing there. Throws when the folder can't be listed.
 */
function unsettledEntries(folder, home = os.homedir()) {
  const p = path.resolve(expandHome(folder, home));
  const st = lstatIfThere(p);
  if (!st || !st.isDirectory()) return [];
  return fs.readdirSync(p, { withFileTypes: true }).filter((d) => !d.isSymbolicLink() && !isOwnEntry(d.name)).map((d) => d.name).sort();
}

/** Names as a sentence lists them: `a`, `a and b`, `a, b and c`. */
function sayNames(names) { return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`; }

/**
 * Deletes a profile's folder, `<id>/claude` in the profiles folder (with `id`, that profile's only): links are removed,
 * never followed, and so are its own entries. Anything else throws (removablePath), and so does a folder holding an
 * entry that is neither its own nor a link (unsettledEntries), deleting nothing: what a run made there goes into
 * ~/.claude first (prepareFolder), as design 230 deletes only a folder's own files and its links.
 */
function removeFolder(folder, home = os.homedir(), id = null) {
  const p = removablePath(folder, home, id);
  const left = unsettledEntries(p, home);
  if (left.length) throw new Error(`Refusing to remove ${folder}: ${sayNames(left)} in it ${left.length === 1 ? 'is' : 'are'} not in ~/.claude yet.`);
  removeTree(p);
}

/**
 * Deletes files profile `id` made in its own folder of the profiles folder, `<id>/` (its key file, its gateway file),
 * then that folder once nothing is left in it. Each must be in that folder itself, as the kernel sees it, and be a file
 * or a link, which goes, never what it points at; one not there is gone already. Every file is checked before any is
 * deleted: anything else throws, deleting nothing. With no files, the folder alone, when empty (a sign-in's, its
 * `claude` removed). Nothing in ~/.claude is ever deleted.
 */
function removeOwnFiles(id, files, home = os.homedir()) {
  const name = String(id == null ? '' : id), names = namesOf(name);
  if (names.length !== 1 || names[0] !== name || name === '..') throw new Error(`Refusing to remove files for "${name}": it is not a profile's id.`);
  const own = path.join(resolveReal(expandHome(PROFILE_ROOT, home)), name);
  const claudeDir = resolveReal(path.join(home, '.claude'));
  const places = files.map((file) => {
    const raw = expandHome(file, home);
    const refuse = (why) => new Error(`Refusing to remove ${file}: ${why}.`);
    if (raw.split(path.sep).includes('..')) throw refuse(`it is not in ${PROFILE_ROOT}/${name}`);
    const p = path.resolve(raw);
    const placed = path.join(resolveReal(path.dirname(p)), path.basename(p));
    if (path.dirname(placed) !== own) throw refuse(`it is not in ${PROFILE_ROOT}/${name}`);
    if (within(own, claudeDir)) throw refuse(`it is inside ${path.join(home, '.claude')}`);
    const st = lstatIfThere(placed);
    if (st && !st.isFile() && !st.isSymbolicLink()) throw refuse('it is not a file');
    return placed;
  });
  for (const p of places) {
    try { fs.unlinkSync(p); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  try { if (!overlap(own, claudeDir)) fs.rmdirSync(own); } catch { /* something else in it, or not there */ }
}

/**
 * The signed-in account's email in the folder (`~/.claude` reads ~/.claude.json), or ''. Another folder is taken as the
 * kernel sees it; one that cannot be resolved gives ''.
 */
function accountEmail(folder, home = os.homedir()) {
  let file = path.join(home, '.claude.json');
  if (!isDefaultFolder(folder, home)) {
    try { file = path.join(resolveReal(expandHome(folder, home)), '.claude.json'); } catch { return ''; }
  }
  const e = readState(file)?.oauthAccount?.emailAddress;
  return typeof e === 'string' ? e : '';
}

module.exports = { PROFILE_ROOT, OWN_ENTRIES, TOP_KEYS, PROJECT_KEYS, folderFor, isDefaultFolder, isProfileFolder, isOwnEntry, prepareFolder, syncAccountFile, removablePath, folderKind, unsettledEntries, sayNames, removeFolder, removeOwnFiles, accountEmail, writeAtomic, resolveReal, readState };
