'use strict';
// Registering a company's MCP server with Claude Code at user scope, as `claude mcp add --scope user` would: the
// top-level mcpServers[id] of ~/.claude.json. Written directly rather than through `claude mcp add`, so a token is
// never in a process's argv. Claude Code rewrites this file while it runs, so it is re-read just before each write,
// every other key is kept as found, and the write is atomic (a temp file renamed over it). A file that isn't a JSON
// object is never rewritten.
// A server the company file flags (secretFilter) is given with aw-mcp-filter in front of it (note 722): the filter's
// entry (parts/agents/src/mcpFiltered.js), which counts as the server's own entry it wraps. The uninstall puts the
// server's own back (unwrapFilters).
const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { FILTER_NAME, filterEntry, isFilterEntry, unwrapEntry } = require('../parts/agents/src/mcpFiltered');

const CLAUDE_JSON = '~/.claude.json';
const TOKEN = '${token}';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const fill = (s, token) => s.split(TOKEN).join(token);
const fillMap = (m, token) => Object.fromEntries(Object.entries(m || {}).map(([k, v]) => [k, fill(v, token)]));

/**
 * What Claude Code is given for a server: its `register`, with `${token}` replaced in headers and env. Throws when
 * `${token}` is in the url, command or args: a token never goes on a command line. A server the company file flags
 * (secretFilter) is given with the filter in front of it when there is a shim (`filterShim`, from filterShimPath).
 */
function registration(server, { token = '', filterShim = null } = {}) {
  const r = server.register;
  const plain = r.type === 'http' ? [r.url] : [r.command, ...(r.args || [])];
  if (plain.some((v) => String(v).includes(TOKEN))) throw new Error(`${server.id}: ${TOKEN} may appear only in headers or env`);
  if (r.type === 'http') return { type: 'http', url: r.url, headers: fillMap(r.headers, token) };
  const own = { type: 'stdio', command: r.command, args: (r.args || []).slice(), env: fillMap(r.env, token) };
  return server.secretFilter && filterShim ? filterEntry(own, { name: server.id, shim: filterShim }) : own;
}

/**
 * aw-mcp-filter's shim, which the Agents part writes in Agentic Works' global storage at each window start: null on
 * Windows, which has none, and with no global storage.
 */
function filterShimPath({ globalStorage, platform = process.platform } = {}) {
  return platform === 'win32' || !globalStorage ? null : path.join(globalStorage, FILTER_NAME);
}

// What Agentic Works compares when it looks for what it registered: a filter entry counts as the entry it wraps,
// whatever its shim's path. Each VS Code kind (VS Code, code-server, Insiders) has its own shim in its own global
// storage, while this file and the tokens are shared by all of them.
const ownEntry = (e) => (isFilterEntry(e) ? unwrapEntry(e) : e);
const sameServer = (a, b) => isDeepStrictEqual(ownEntry(a), ownEntry(b));

function readObject(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (e && e.code === 'ENOENT') return {};
    throw e;
  }
  let json;
  try { json = JSON.parse(text); } catch (_) { json = undefined; }
  if (!isObject(json)) throw new Error(`${file} is not a JSON object; it was left alone`);
  if (json.mcpServers !== undefined && !isObject(json.mcpServers)) throw new Error(`${file}'s mcpServers is not a JSON object; it was left alone`);
  return json;
}

function writeAtomic(file, json) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  // Always 0600, the temp file too: the file can hold a token (a header), whatever its mode was before
  const tmp = `${file}.agentic-works-${process.pid}-${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(json, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    if (process.platform !== 'win32') fs.chmodSync(tmp, 0o600);   // against a umask, which only narrows
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) { /* never made */ }
    throw e;
  }
}

/**
 * Put `entry` at mcpServers[id] of `file`. 'same' when the entry there equals it. A different entry already there is a
 * 'conflict' (left as it is) unless `replace`, or unless it is Agentic Works' own: `entry`, or `previous` (what Agentic
 * Works itself registered before, such as the entry with an older token), a filter entry counting as the entry it
 * wraps. With `add` false an entry there is only moved: with none, 'absent', and nothing is written. Throws, leaving the
 * file alone, when it isn't a JSON object.
 * @returns {'added'|'same'|'conflict'|'replaced'|'absent'}
 */
function register(file, id, entry, { replace = false, previous, add = true } = {}) {
  const first = readObject(file);
  const had = first.mcpServers && Object.prototype.hasOwnProperty.call(first.mcpServers, id) ? first.mcpServers[id] : undefined;
  if (had === undefined && !add) return 'absent';
  if (had !== undefined && isDeepStrictEqual(had, entry)) return 'same';
  const ours = (e) => e !== undefined && sameServer(had, e);
  if (had !== undefined && !replace && !ours(entry) && !ours(previous)) return 'conflict';
  const now = readObject(file);   // re-read just before writing: Claude Code may have rewritten it meanwhile
  now.mcpServers = { ...(now.mcpServers || {}), [id]: entry };
  writeAtomic(file, now);
  return had === undefined ? 'added' : 'replaced';
}

/**
 * Take mcpServers[id] out of `file`, but only when it is `entry` (what Agentic Works registered), a filter entry
 * counting as the entry it wraps: a different entry of that name is someone else's, and is left. A missing file is
 * left missing. Throws, leaving the file alone, when it isn't a JSON object.
 * @returns {'removed'|'absent'|'conflict'}
 */
function unregister(file, id, entry) {
  const has = (j) => !!j.mcpServers && Object.prototype.hasOwnProperty.call(j.mcpServers, id);
  const first = readObject(file);
  if (!has(first)) return 'absent';
  if (!sameServer(first.mcpServers[id], entry)) return 'conflict';
  const now = readObject(file);   // re-read just before writing, as register does
  if (!has(now)) return 'absent';
  if (!sameServer(now.mcpServers[id], entry)) return 'conflict';
  const servers = { ...now.mcpServers };
  delete servers[id];
  now.mcpServers = servers;
  writeAtomic(file, now);
  return 'removed';
}

// Each filter entry of `json` put back as the entry it wraps, at user scope and in each project's own (Claude Code's
// local scope, projects[<folder>].mcpServers): how many there were
function unwrapAll(json) {
  let n = 0;
  const unwrap = ([id, e]) => {
    if (!isFilterEntry(e)) return [id, e];
    n += 1;
    return [id, unwrapEntry(e)];
  };
  const holders = [json, ...(isObject(json.projects) ? Object.values(json.projects) : [])];
  for (const h of holders) {
    if (isObject(h) && isObject(h.mcpServers)) h.mcpServers = Object.fromEntries(Object.entries(h.mcpServers).map(unwrap));
  }
  return n;
}

/**
 * Agentic Works' uninstall: each filter entry in `file` (Claude Code's config) put back as the server's own, every
 * other key kept, written only when there was one. A missing file is left missing; a project's .mcp.json is not
 * this file, and is left as it is. Throws, leaving the file alone, when it isn't a JSON object.
 * @returns {number} how many were put back
 */
function unwrapFilters(file) {
  if (unwrapAll(readObject(file)) === 0) return 0;   // this first read only counts
  const now = readObject(file);   // re-read just before writing, as register does
  const n = unwrapAll(now);
  if (n > 0) writeAtomic(file, now);
  return n;
}

module.exports = { CLAUDE_JSON, registration, register, unregister, unwrapFilters, filterShimPath };
