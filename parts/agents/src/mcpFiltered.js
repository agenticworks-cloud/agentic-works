'use strict';
// aw-mcp-filter in front of an MCP server (note 124): its name (the shim's in global storage, the program's in bin/),
// and its entry in Claude Code's config, which runs the shim with the server's own command and args after `--`:
//   { "type": "stdio", "command": "<global storage>/aw-mcp-filter", "args": ["--name", <name>, "--", <command>, <args>…] }
// Connect your tools (src/tools.js) writes it for a server the company file flags, and Agentic Works' uninstall puts
// the server's own back. The secret check asks filteredServer whether the config files let a server's answers be the
// filter's to hide (they can only say no: a live filter of the session proves the yes), in a tab and in the program
// Claude Code runs outside the tabs, which is copied with this file (secretHookInstall.js's FILES). It requires
// nothing but Node's built-ins.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const FILTER_NAME = 'aw-mcp-filter';
const MAX_KEPT = 64;   // config files whose servers are kept between calls; past it, the oldest goes

/** `entry`, a server's own stdio entry, with the filter in front of it: the shim at `shim`, its env kept. */
function filterEntry(entry, { name, shim }) {
  return { ...entry, type: 'stdio', command: shim, args: ['--name', name, '--', entry.command, ...(entry.args || [])] };
}

/**
 * Whether `entry` is the filter's: stdio (no type counts, as Claude Code reads it), its command a file named
 * aw-mcp-filter wherever it is (each VS Code kind has its own global storage), then --name <name> -- <command>.
 */
function isFilterEntry(entry) {
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return false;
  if (entry.type !== undefined && entry.type !== 'stdio') return false;
  if (typeof entry.command !== 'string' || path.basename(entry.command) !== FILTER_NAME) return false;
  const a = entry.args;
  return Array.isArray(a) && a[0] === '--name' && a[2] === '--' && typeof a[3] === 'string';
}

/**
 * A server's name as Claude Code's tool prefix has it (mcp__<name>__<tool>): each character outside A-Z, a-z, 0-9, _
 * and - made _, as the bundled CLI does. Two names it makes one name the same tools.
 */
const toolPrefixName = (name) => String(name).replace(/[^A-Za-z0-9_-]/g, '_');

/** A filter entry's server, as its own entry: the command and args after `--`, the rest as it was. */
function unwrapEntry(entry) {
  return { ...entry, command: entry.args[3], args: entry.args.slice(4) };
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// what each config file read holds of MCP servers, by its path: { mtimeMs, size, servers, projects }, the oldest first
const kept = new Map();

/**
 * The MCP servers a config file names: `servers`, its mcpServers; `projects`, each project's mcpServers by the folder
 * its key resolves to (a key that is no absolute path left out). Kept while the file's mtime and size stay as they
 * were. Undefined for a file that is missing, which isn't kept: it is looked for again next time. Null for one that
 * can't be read, is no plain file (a pipe would be waited on), or isn't a JSON object.
 */
function serversIn(file) {
  let st;
  try { st = fs.statSync(file); } catch (e) {
    kept.delete(file);
    return e && (e.code === 'ENOENT' || e.code === 'ENOTDIR') ? undefined : null;
  }
  const had = kept.get(file);
  if (had && st.isFile() && had.mtimeMs === st.mtimeMs && had.size === st.size) return had;
  kept.delete(file);
  if (!st.isFile()) return null;
  let v;
  try {
    // as profileFolder.js reads a .claude.json: opened without waiting, and read only if a plain file
    const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0));
    try {
      st = fs.fstatSync(fd);
      if (!st.isFile()) return null;
      v = JSON.parse(fs.readFileSync(fd, 'utf8'));
    } finally { fs.closeSync(fd); }
  } catch (e) { return e && e.code === 'ENOENT' ? undefined : null; }
  if (!isObject(v)) return null;
  const projects = new Map();
  if (isObject(v.projects)) {
    for (const [key, p] of Object.entries(v.projects)) {
      if (!path.isAbsolute(key)) continue;
      const at = path.resolve(key);
      projects.set(at, (projects.get(at) || []).concat([isObject(p) ? p.mcpServers : undefined]));
    }
  }
  const got = { mtimeMs: st.mtimeMs, size: st.size, servers: v.mcpServers, projects, managed: v.managedMcpServers };
  kept.set(file, got);
  if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value);
  return got;
}

/** A small plain file's text, opened without waiting (a pipe would be waited on); null when it is no such file. */
function plainText(file) {
  try {
    if (!fs.statSync(file).isFile()) return null;
    const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0));
    try {
      const st = fs.fstatSync(fd);
      return st.isFile() && st.size <= 64 * 1024 ? fs.readFileSync(fd, 'utf8') : null;
    } finally { fs.closeSync(fd); }
  } catch (_) { return null; }
}

/**
 * The main working tree's root when `root` is a linked worktree's (its .git a file saying `gitdir: <path>`), where
 * Claude Code keys the worktree's local scope: the gitdir's commondir is the main tree's .git, so its folder, or a bare
 * repository, then itself. Null when there is no such file, or it can't be followed.
 */
function mainWorktree(root) {
  const line = (plainText(path.join(root, '.git')) || '').trim();
  if (!line.startsWith('gitdir:')) return null;
  const gitdir = path.resolve(root, line.slice('gitdir:'.length).trim());
  const common = (plainText(path.join(gitdir, 'commondir')) || '').trim();
  if (!common) return null;
  const at = path.resolve(gitdir, common);
  return path.basename(at) === '.git' ? path.dirname(at) : at;
}

/**
 * The managed-settings.d files Claude Code reads: each name ending .json and not starting with a dot, a file or a
 * link. None when there is no such folder; null when it can't be read.
 */
function dropIns(dir) {
  let list;
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) {
    return e && (e.code === 'ENOENT' || e.code === 'ENOTDIR') ? [] : null;
  }
  return list.filter((d) => (d.isFile() || d.isSymbolicLink()) && d.name.endsWith('.json') && !d.name.startsWith('.'))
    .map((d) => path.join(dir, d.name));
}

/**
 * Claude Code's managed settings folder on a system, as the bundled CLI names it: /Library/Application
 * Support/ClaudeCode on macOS, C:\Program Files\ClaudeCode on Windows, /etc/claude-code elsewhere. An organization's MCP
 * servers are in its managed-mcp.json (mcpServers), and in managed-settings.json and each managed-settings.d/*.json
 * (managedMcpServers).
 * @param {string} [platform]  as process.platform names it
 * @returns {string}
 */
function managedFolder(platform = process.platform) {
  switch (platform) {
    case 'darwin': return '/Library/Application Support/ClaudeCode';
    case 'win32': return 'C:\\Program Files\\ClaudeCode';
    default: return '/etc/claude-code';
  }
}

/**
 * Whether the config files let Claude Code, run for `cwd`, start the server `name` only through aw-mcp-filter: every
 * entry they give for that name is the filter's, under its own name, and there is at least one. They can only say no:
 * Claude Code keeps the servers it loaded when a session started, so the check asks a window for a live filter of the
 * session too (note 124). Names are compared as Claude Code's tool prefix makes them (toolPrefixName).
 * `cwd` is a folder, or several: a hook's cwd moves with the agent's cd, and the project's folder its servers were
 * loaded for is asked about with it. Each folder's real path counts too when it is another (a symlink on the way):
 * Claude Code may key a folder by it. The entries are:
 * - user scope: the mcpServers of its global config, the .claude.json in $CLAUDE_CONFIG_DIR when that is set and not
 *   empty, else in `home`; of the .claude-custom-oauth.json beside it, which it reads instead when
 *   CLAUDE_CODE_CUSTOM_OAUTH_URL is set; and of the legacy .config.json in its config folder ($CLAUDE_CONFIG_DIR, else
 *   `home`/.claude), which it reads first when that isn't empty;
 * - local scope: those configs' projects at or above each folder, keys compared as the folders they resolve to, and the
 *   main working tree's key when a folder is a linked worktree's root;
 * - each .mcp.json from each folder up to the root;
 * - managed: managed-mcp.json's mcpServers, and the managedMcpServers of managed-settings.json and of each
 *   managed-settings.d file, in `managedDir`.
 * A missing file has no entries. The answer is false when an entry for the name isn't the filter's, when a filter
 * entry's --name isn't its own key (for both names), for a file that can't be read, is no plain file or isn't a JSON
 * object, and for a folder, a home or a CLAUDE_CONFIG_DIR that isn't an absolute path: which folder a relative one is
 * taken from can't be told. Files are kept between calls (serversIn).
 * @param {string} name  the server's name, as in its tools' (mcp__<name>__<tool>)
 * @param {{ cwd: string|string[], env?: object, home?: string, managedDir?: string }} at  `env`: Claude Code's
 *   environment; `managedDir`: the managed settings folder, managedFolder's but in tests
 * @returns {boolean}
 */
function filteredServer(name, { cwd, env = process.env, home = os.homedir(), managedDir = managedFolder() } = {}) {
  const asked = Array.isArray(cwd) ? cwd : [cwd];
  const absolute = (p) => typeof p === 'string' && path.isAbsolute(p);
  if (typeof name !== 'string' || !name || !absolute(managedDir)) return false;
  if (asked.length === 0 || !asked.every(absolute)) return false;   // no folder, or one a relative path names
  const configDir = env && typeof env.CLAUDE_CONFIG_DIR === 'string' && env.CLAUDE_CONFIG_DIR ? env.CLAUDE_CONFIG_DIR : null;
  const dir = configDir || home;
  if (!absolute(dir)) return false;
  // the folders from each folder asked about up to the root: as given, and from its real path when that is another
  // (none: the given alone)
  const folders = new Set();
  for (const start of asked) {
    const given = path.resolve(start);
    let real = given;
    try { real = fs.realpathSync(given); } catch (_) { /* the given path alone */ }
    for (const from of new Set([given, real])) {
      for (let p = from; ; p = path.dirname(p)) { folders.add(p); if (path.dirname(p) === p) break; }
    }
  }
  // the projects' keys: those folders, and the main working tree's root of each that is a linked worktree's
  const keys = new Set(folders);
  for (const p of folders) {
    const main = mainWorktree(p);
    if (!main) continue;
    keys.add(main);
    try { keys.add(fs.realpathSync(main)); } catch (_) { /* the path alone */ }
  }
  const want = toolPrefixName(name);
  let filters = 0;
  /** Takes the entries for the name in `servers`; false when one makes the answer false. */
  const take = (servers) => {
    if (!isObject(servers)) return true;
    for (const [key, entry] of Object.entries(servers)) {
      const filter = isFilterEntry(entry);
      const named = filter && typeof entry.args[1] === 'string' ? toolPrefixName(entry.args[1]) : null;
      if (toolPrefixName(key) !== want && named !== want) continue;
      if (!filter || named !== toolPrefixName(key)) return false;
      filters++;
    }
    return true;
  };
  const configs = [path.join(dir, '.claude.json')];
  if (env && env.CLAUDE_CODE_CUSTOM_OAUTH_URL) configs.push(path.join(dir, '.claude-custom-oauth.json'));
  const legacy = path.join(configDir || path.join(home, '.claude'), '.config.json');
  try { if (fs.statSync(legacy).size > 0) configs.push(legacy); } catch (e) {
    if (!(e && (e.code === 'ENOENT' || e.code === 'ENOTDIR'))) return false;
  }
  for (const file of configs) {
    const config = serversIn(file);
    if (config === null) return false;
    if (!config) continue;
    if (!take(config.servers)) return false;
    for (const p of keys) for (const servers of config.projects.get(p) || []) if (!take(servers)) return false;
  }
  for (const p of folders) {
    const local = serversIn(path.join(p, '.mcp.json'));
    if (local === null || (local && !take(local.servers))) return false;
  }
  const mcp = serversIn(path.join(managedDir, 'managed-mcp.json'));
  if (mcp === null || (mcp && !take(mcp.servers))) return false;
  const more = dropIns(path.join(managedDir, 'managed-settings.d'));
  if (more === null) return false;
  for (const file of [path.join(managedDir, 'managed-settings.json'), ...more]) {
    const settings = serversIn(file);
    if (settings === null || (settings && !take(settings.managed))) return false;
  }
  return filters > 0;
}

module.exports = { FILTER_NAME, filterEntry, isFilterEntry, unwrapEntry, filteredServer, managedFolder, toolPrefixName };
