'use strict';
// What a repo's MCP servers are (note 253, "A repo's MCP servers"): those that its .mcp.json and its .cursor/mcp.json
// name, what each runs and why one can't be switched on, its variables put in, and what a server answered, kept. The
// window reads them, and so does the program that stands in front of a server: nothing of VS Code here, and nothing
// that is slow to load. A repo's words are somebody else's: of a definition only names, the command and the address
// are shown, and no word of a file is logged.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { NOT_READ, isNotThere, takenText } = require('./keepCopies');
const { MAX_BYTES } = require('./repoCopies');

// each with the name that its servers are `from`; of one name the first file's counts
const FILES = [['.mcp.json', 'claude'], [path.join('.cursor', 'mcp.json'), 'cursor']];
const MAX_NAME = 100, MAX_CHAT_NAME = 60, MAX_WORDS = 500, MAX_SERVERS = 100;
const NEITHER = 'It names neither a command nor an address.';
const BAD_NAME = "Its name can't be used here.";
const TOO_LONG = 'It is too long with its variables put in.';
const ADDRESS = /^https?:\/\//i;
const KINDS = ['stdio', 'http', 'streamable-http'];

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isValue = (v) => ['string', 'number', 'boolean'].includes(typeof v);
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
// a sign that doesn't show can turn round what a person reads: it is told as one that does
const oneLine = (text) => {
  const line = text.replace(/\p{Cf}/gu, '\uFFFD').replace(/[\s\p{Cc}]+/gu, ' ').trim();
  return line.length > MAX_WORDS ? line.slice(0, MAX_WORDS - 1) + '…' : line;
};
const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

// ---- a definition

/** What stands for `${inside}`; null where the form stays as it is. What is found on the way is noted in `found`. */
function valueOf(inside, { from, env, repo, home }, found) {
  const whole = `\${${inside}}`, cursors = from === 'cursor';
  // in a value of env or headers, what follows the colon may be a secret
  const other = () => {
    found.others.push(found.isHidden ? whole.replace(/:.*\}$/s, ':…}') : whole);
    return null;
  };
  if (cursors && inside === 'workspaceFolder') return repo;
  if (cursors && inside === 'userHome') return home;
  // Cursor's other names, which would pass for variables
  if (cursors && ['workspaceFolderBasename', 'pathSeparator', '/'].includes(inside)) return other();
  const ofEnv = cursors ? /^env:([A-Za-z_]\w*)$/.exec(inside) : null;
  const [, name, fallback] = ofEnv ?? /^([A-Za-z_]\w*)(?::-(.*))?$/s.exec(inside) ?? [];
  if (name === 'CLAUDE_PROJECT_DIR') return repo;
  if (name) {
    found.needs.add(name);
    // one that is set counts also when it is empty
    if (Object.hasOwn(env, name) && env[name] !== undefined) {
      found.secrets.add(env[name]);
      return env[name];
    }
    if (fallback !== undefined) return fallback;
    found.missing.add(name);
    return null;
  }
  // another word with a colon is Cursor's or its like; a shell's forms, such as ${A:?no} or ${A:0:3}, stay
  return /^[A-Za-z_]\w*:(?![-=?+\d\s])/.test(inside) ? other() : null;
}

/**
 * `text` with its variables put in, where `where.build` asks for that; else as it is, gone through all the same. Once
 * more than 1 MB is put in, the values are left out: the definition can't be used then.
 */
const putIn = (text, where, found) => text.replace(/\$\{([^}]*)(\}?)/g, (whole, inside, end) => {
  // one that isn't closed goes to the text's end here, so that each `${` in it isn't looked through again
  const value = end ? valueOf(inside, where, found) : null;
  if (value === null || !where.build) return whole;
  found.length += value.length;
  return found.length > MAX_BYTES ? '' : value;
});

/** Whether a definition is one with an address, and not with a command: as its type says, else by what it has. */
const isRemote = (d) => (d.type ? d.type !== 'stdio' : !(typeof d.command === 'string' && d.command !== ''));

const nothing = () => ({
  needs: new Set(), missing: new Set(), secrets: new Set(), others: [], length: 0, isHidden: false,
});

/**
 * Whether a url is an address. One that begins with a variable is judged with that put in, and passes where it can't
 * be: the reason for that is told then.
 */
function isAddress(url, where) {
  if (!url.startsWith('${')) return ADDRESS.test(url);
  const found = nothing();
  let start = '', at = 0;
  while (start.length < 'https://'.length && at < url.length) {
    const end = url.startsWith('${', at) ? url.indexOf('}', at) : -1;
    if (end < 0) {
      start += url[at++];
      continue;
    }
    const value = valueOf(url.slice(at + 2, end), where, found);
    if (found.missing.size || found.others.length) return true;
    start += (value ?? url.slice(at, end + 1)).slice(0, 'https://'.length);
    at = end + 1;
  }
  return ADDRESS.test(start);
}

/**
 * A definition gone through once: `why` it can't be switched on, the names of its variables (`needs`, and `missing`
 * those that aren't set), and what it is started with (`def`, with its `secrets`). `shown` is what it runs or where it
 * is, as the file writes it; '' where there is nothing to show.
 */
function look(given, where) {
  const found = nothing();
  const d = isObject(given) ? given : {};
  const hasCommand = typeof d.command === 'string' && d.command !== '';
  const hasUrl = typeof d.url === 'string' && isAddress(d.url, where);
  const isByUrl = isRemote(d);
  const unread = ['args', 'env', 'headers'].find((key) => d[key] !== undefined
    && !(key === 'args' ? Array.isArray(d[key]) && d[key].every(isValue) : isObject(d[key])
      && Object.values(d[key]).every(isValue)));
  const bad = !hasCommand && !hasUrl ? NEITHER : unread ? `Its ${unread} can't be read.` : '';
  const no = (why) => ({ why, needs: [], missing: [], shown: '' });
  if (bad) return no(bad);

  // as it is run or asked, and not as the explorer shows a server of your own: what looks like our filter isn't ours
  const type = typeof d.type === 'string' ? d.type : '';
  const shown = !isByUrl ? [d.command, ...(d.args ?? [])].join(' ')
    : hasUrl ? (type ? `${type} ` : '') + d.url : type;
  let why = '';
  if (d.type && !KINDS.includes(d.type)) {
    const kind = d.type === 'sse' ? 'SSE' : typeof d.type === 'string' ? oneLine(d.type) : 'another protocol';
    why = `It speaks ${kind}, which isn't supported here.`;
  } else if (isByUrl ? !hasUrl : !hasCommand) return no(NEITHER);
  else if (d.headersHelper !== undefined) why = "It has a headersHelper, which isn't supported here.";
  else if (where.from === 'cursor' && d.envFile !== undefined) why = "It has an envFile, which isn't supported here.";

  // in the order of the file, and only what its kind is started with
  const text = (v) => putIn(String(v), where, found);
  const each = (object) => Object.fromEntries(Object.entries(object).map(([k, v]) => [k, text(v)]));
  const def = isByUrl ? { url: '', headers: {} } : { command: '', args: [], env: {} };
  for (const key of Object.keys(d)) {
    if (!Object.hasOwn(def, key)) continue;
    found.isHidden = key === 'env' || key === 'headers';
    def[key] = key === 'args' ? d.args.map(text) : ['env', 'headers'].includes(key) ? each(d[key]) : text(d[key]);
  }
  const needs = [...found.needs], missing = needs.filter((name) => found.missing.has(name));
  if (!why && found.others.length) why = `It uses ${oneLine(found.others[0])}, which only Cursor knows.`;
  if (!why && missing.length) why = oneLine(`${listed(missing)} ${missing.length > 1 ? "aren't" : "isn't"} set.`);
  if (!why && found.length > MAX_BYTES) why = TOO_LONG;
  for (const value of Object.values(def.env ?? def.headers)) found.secrets.add(value);
  return { why, needs, missing, shown, def, secrets: [...found.secrets].filter(Boolean) };
}

/** A definition with its variables put in, for a start and for nothing else; `why` instead where it can't be one. */
function filled(given, { from, env, repo, home }) {
  const { why, def, secrets } = look(given, { from, env, repo, home, build: true });
  return why ? { why } : { def, secrets };
}

// ---- a repo's two files

/** A value with the keys of each object in one order. */
const ordered = (v) => (Array.isArray(v) ? v.map(ordered)
  : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordered(v[k])])) : v);

/**
 * The line of each of `names` in a file's text, as the explorer's keyLine has it: the first that has the name as a key.
 * One pass over the text, which is JSON: its strings are taken one after the other.
 */
function linesOf(text, names) {
  const wanted = new Map(names.map((name) => [JSON.stringify(name), name])), lines = new Map();
  let line = 1, upTo = 0;
  for (const { 0: string, index } of text.matchAll(/"[^"\\]*(?:\\.[^"\\]*)*"/g)) {
    const after = index + string.length, name = wanted.get(string);
    const isKey = text.startsWith(':', after) || text.startsWith(' :', after);
    if (name === undefined || lines.has(name) || !isKey) continue;
    for (let at = text.indexOf('\n', upTo); at >= 0 && at < index; at = text.indexOf('\n', at + 1)) line++;
    upTo = index;
    lines.set(name, line);
  }
  return lines;
}

function serverOf(name, def, { from, env, file, line }) {
  // of the repo's and the home folder only their first sign is wanted here, which makes no address of what they are put
  // before, as at a start
  const { why, needs, missing, shown } = look(def, { from, env, repo: '/', home: '/' });
  const isBadName = name.length > MAX_NAME || /[\p{Cc}\p{Cf}]/u.test(name);
  const sum = sha(JSON.stringify(ordered(def))), shows = oneLine(shown);
  return { name, from, def, sum, shows, needs, missing, why: isBadName ? BAD_NAME : why, file, line };
}

/** The servers that a file's text has, and what is `wrong` with it, in words of our own. */
function serversIn(text, { from, env, file }) {
  let json;
  try { json = JSON.parse(text); } catch { return { servers: [], wrong: "it isn't JSON" }; }
  const named = json?.mcpServers;
  if (named === undefined) return { servers: [], wrong: '' };
  if (!isObject(named)) return { servers: [], wrong: 'its mcpServers is no object' };
  const all = Object.keys(named), names = all.slice(0, MAX_SERVERS), lines = linesOf(text, names);
  const servers = [], wrong = [];
  if (all.length > names.length) wrong.push(`only the first ${MAX_SERVERS} of its ${all.length} servers are taken`);
  for (const name of names) {
    // one that is nested too deep to be gone through costs only itself
    try {
      servers.push(serverOf(name, named[name], { from, env, file, line: lines.get(name) ?? 0 }));
    } catch { wrong.push("a server in it can't be read"); }
  }
  return { servers, wrong: [...new Set(wrong)].join('; ') };
}

/** One file's servers. While it has the size and the time that it had, they are the same and it isn't read. */
async function serversAt(file, { clone, name, from, io, cache, env, log }) {
  const was = cache.get(file);
  const now = await io.stat(file).catch((e) => (isNotThere(e) ? null : {}));
  if (was && now && now.size === was.size && now.mtimeMs === was.mtimeMs) return was.servers;
  const taken = now && await takenText(file, clone.path, io);
  if (!taken) {
    cache.delete(file);
    return [];
  }
  if (taken.why === NOT_READ) return was?.servers ?? [];
  const { servers, wrong } = taken.why ? { servers: [], wrong: taken.why } : serversIn(taken.text, { from, env, file });
  if (wrong && wrong !== was?.wrong) log(`${clone.path}: ${name}: ${wrong}`);
  cache.set(file, { size: taken.size, mtimeMs: taken.mtimeMs, servers, wrong });
  return servers;
}

/**
 * The servers that a clone's two files name; of one name in both, the one of .mcp.json. `def` is what the file says and
 * may hold secrets: it goes to nobody but `filled`. `cache` is a Map by file.
 * @returns {Promise<{ name: string, from: 'claude' | 'cursor', def: any, sum: string, shows: string, needs: string[],
 *   missing: string[], why: string, file: string, line: number }[]>}
 */
async function readServers(clone, { io = fs.promises, cache = new Map(), env = process.env, log = () => {} } = {}) {
  const all = new Map();
  for (const [name, from] of FILES) {
    const file = path.join(clone.path, name);
    for (const server of await serversAt(file, { clone, name, from, io, cache, env, log })) {
      if (!all.has(server.name)) all.set(server.name, server);
    }
  }
  return [...all.values()];
}

// ---- names, and what is kept

/**
 * What each server is called in a chat: its repo's name and its own, with only the signs that such a name may have.
 * `repos` are in the clones' order, and `names` is what namesOf gives.
 */
function nameServers(repos, names) {
  const used = new Set(), out = new Map(), next = new Map();      // the number to go on with, by the name without one
  for (const { real, servers } of repos) {
    for (const server of servers) {
      const base = `${names.get(real)}-${server.name}`.replace(/[^A-Za-z0-9_-]/gu, '-').slice(0, MAX_CHAT_NAME);
      let name = base, n = next.get(base) ?? 2;
      for (; used.has(name); n++) name = base.slice(0, MAX_CHAT_NAME - `-${n}`.length) + `-${n}`;
      next.set(base, n);
      used.add(name);
      out.set(server, name);
    }
  }
  return out;
}

/** The file that has what a repo's server answered. As JSON no two pairs of a repo and a name are written the same. */
function keptFile(home, real, name) {
  const sum = sha(JSON.stringify([real, name])).slice(0, 40);
  return path.join(home, '.cache', 'agentic-works', 'repos', 'servers', `${sum}.json`);
}

const isKept = (k) => isObject(k) && typeof k.sum === 'string' && typeof k.shows === 'string' && isObject(k.info)
  && typeof k.instructions === 'string' && Array.isArray(k.tools) && k.tools.every((t) => typeof t?.name === 'string');

/** What was kept: { sum, shows, info, instructions, tools }; null for none. The caller compares `sum`. */
async function readKept(file, io = fs.promises) {
  try {
    const kept = JSON.parse(await io.readFile(file, 'utf8'));
    return isKept(kept) ? kept : null;
  } catch { return null; }
}

let writes = 0;      // that this process has begun: each has a number of its own

/** Writes it beside and renames it into its place, so that a reader never has a part. */
async function writeKept(file, kept, io = fs.promises) {
  const beside = `${file}.${process.pid}.${++writes}`;
  await io.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  try {
    await io.writeFile(beside, JSON.stringify(kept), { mode: 0o600, flag: 'wx' });
    await io.rename(beside, file);
  } catch (e) {
    await io.unlink(beside).catch(() => {});
    throw e;
  }
}

module.exports = { oneLine, isRemote, readServers, filled, nameServers, keptFile, readKept, writeKept };
