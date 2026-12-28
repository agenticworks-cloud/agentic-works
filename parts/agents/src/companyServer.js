'use strict';
// A company's docs and skills server in Codex tabs (note 823). The company file's `codex` key gives it to them, by way of
// a small program of Agentic Works', the bridge (bin/aw-company-server.js), which Codex starts with each message: an MCP
// server over stdio to Codex, a client over HTTP to the company's server (mcpHttp.js). Here is when a tab has it
// (serverNow), what Codex is given for it (entryFor), the list of the server's tools that the window saves for it (the
// root's src/tools.js asks for it), and the bridge itself (Bridge).
//   - The bridge answers from the saved list, so Codex, which waits about a second for its servers, never waits for the
//     company's; that one is asked only when a tool is called.
//   - Codex is given the tools that are marked as only reading, the one that finds skills, and the bridge's own
//     get_skill (skillFetch.js), since a command in a Codex tab has no network to get a skill with.
//   - The token is read from its file for each call. It is in no argument, variable, list, log line or answer.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { catalogOn, readCatalogs } = require('./skillChoices');
const { McpHttp, McpHttpError, PROTOCOL_VERSION } = require('./mcpHttp');
const { fetchSkill, SIGN_IN_AGAIN } = require('./skillFetch');

const VARIABLE = 'AW_COMPANY_SERVER';   // the bridge's settings, as JSON
const TOKEN = '${token}';
const DAY = 86400e3;
const CALL_SEC = 300;                   // what Codex gives a call; the bridge gives it up a little before
const MAX_FILES = 100;                  // of a skill's, named
const SHOWN = 250;                      // all that Codex (0.171 to 0.180) shows its model of what a server says of itself
const PROXY = ['HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy', 'NODE_EXTRA_CA_CERTS'];
const GET_SKILL = 'get_skill';
const LINE = `In this tab, get a skill with ${GET_SKILL} and its name: a download command has no network here.`;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string';
const str = (v) => (isStr(v) ? v : '');
const cache = (home, ...names) => path.join(home, '.cache', 'agentic-works', ...names);
const listFile = (home, id) => cache(home, 'company-servers', `${id}.json`);
const skillsDir = (home) => cache(home, 'codex-skills');
const tokenFile = (home, id) => path.join(home, '.config', 'agentic-works', 'tokens', id);   // the root's src/tools.js TOKEN_DIR
const nameOf = (id) => `aw-${id}`;       // what Codex knows a server as
const readToken = (file) => { try { return fs.readFileSync(file, 'utf8').trim(); } catch { return ''; } };
const isTool = (t) => isObj(t) && !!str(t.name) && isObj(t.inputSchema);

/** The saved list: { url, at, instructions, tools }, or null when there is none that can be read. */
function readList(file) {
  let j; try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
  if (!isObj(j) || typeof j.url !== 'string' || typeof j.at !== 'number' || !Array.isArray(j.tools)) return null;
  return { url: j.url, at: j.at, instructions: str(j.instructions), tools: j.tools.filter(isTool) };
}

// What is kept of a tool, each only when it is of its kind: for one odd value in one tool Codex takes none of a server's
// tools, and says nothing.
const KEPT = { name: isStr, title: isStr, description: isStr, inputSchema: isObj, outputSchema: isObj, annotations: isObj };
/** Save the list, whole at once, its owner's only. Returns how many tools it has; one with none isn't saved. */
function writeList(file, { url, instructions, tools }, at = Date.now()) {
  const kept = tools.filter(isTool).map((t) => Object.fromEntries(Object.entries(KEPT).filter(([k, fits]) => fits(t[k])).map(([k]) => [k, t[k]])));
  if (!kept.length) return 0;
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const half = `${file}.${process.pid}-${Date.now()}.tmp`;
  try {
    fs.writeFileSync(half, JSON.stringify({ url, at, instructions: str(instructions), tools: kept }) + '\n', { mode: 0o600 });
    fs.renameSync(half, file);
  } finally { fs.rmSync(half, { force: true }); }
  return kept.length;
}

/**
 * Whether a Codex tab has the company's server now: the company file gives it to them, the user is signed in to it, it is
 * on in the Skills list, and its tools are saved. Read from files, at once.
 * @returns {{ settings: object|null, want: boolean }}  settings: the bridge's, null when the tab goes without; want: the
 *   list is to be asked for (none, another address's, or over a day old)
 */
function serverNow({ company, home = os.homedir(), now = Date.now() } = {}) {
  const s = ((company && company.mcpServers) || []).find((x) => x.codex);
  if (!s || !catalogOn(s.id, readCatalogs(home)) || !readToken(tokenFile(home, s.id))) return { settings: null, want: false };
  const list = readList(listFile(home, s.id)), ours = !!list && list.url === s.register.url;
  const settings = ours ? { id: s.id, name: s.name, url: s.register.url, headers: s.register.headers, codex: s.codex,
    tokenFile: tokenFile(home, s.id), listFile: listFile(home, s.id), skillsDir: path.join(skillsDir(home), s.id) } : null;
  return { settings, want: !ours || now - list.at > DAY || list.at > now + 60e3 };
}

/**
 * What Codex is given for it: `{ name, server }`, an entry of its mcp_servers. A name of its own, so it can't clash with
 * a server the user has set up: Codex doesn't start with a command and an address under one name. All of it goes on
 * Codex's command line, which other programs can see: a proxy, whose address may hold a password, by its variable's name.
 */
function entryFor(settings, { node = process.execPath, script, env = process.env }) {
  const pass = PROXY.filter((k) => env[k]);
  return { name: nameOf(settings.id), server: { command: node, args: [script],
    env: { ELECTRON_RUN_AS_NODE: '1', NODE_USE_ENV_PROXY: '1', NODE_USE_SYSTEM_CA: '1', [VARIABLE]: JSON.stringify(settings) },
    ...(pass.length ? { env_vars: pass } : {}), tool_timeout_sec: CALL_SEC } };
}

const answer = (text, isError) => ({ content: [{ type: 'text', text }], ...(isError ? { isError: true } : {}) });

class Bridge {
  /**
   * @param {{ settings: object, write: (line: string) => void, fetch?: typeof fetch, connectMs?: number,
   *   callMs?: number }} opts  settings: serverNow's; write: a message for Codex, one line
   */
  constructor({ settings, write, fetch = globalThis.fetch, connectMs, callMs = (CALL_SEC - 5) * 1000 }) {
    this.settings = settings;
    this.write = write;
    this.fetch = fetch;
    this.skills = settings.codex.skills;
    this.calls = new Map();   // what is under way, by its request's id: how to stop it
    const list = readList(settings.listFile) || { instructions: '', tools: [] };
    this.said = list.instructions;
    this.tools = this._given(list.tools);
    this.client = new McpHttp({ url: settings.url, headers: () => this._headers(readToken(settings.tokenFile)), fetch, connectMs, callMs });
  }

  _headers(token) { return Object.fromEntries(Object.entries(this.settings.headers).map(([k, v]) => [k, v.split(TOKEN).join(token)])); }

  /** The tools Codex is given: it would refuse any other, as a tab can't ask before a call. */
  _given(tools) {
    const search = this.skills ? this.skills.search : null, given = [];
    const reads = { annotations: { readOnlyHint: true } };   // the one mark that Codex goes by, in place of the server's own
    for (const t of tools) {
      if (t.name === search) {
        // the company file says that it only reads. Its answer is in words alone, where the line about get_skill is
        const { outputSchema, ...rest } = t;
        given.push({ ...rest, ...reads });
      } else if (isObj(t.annotations) && t.annotations.readOnlyHint === true && !(this.skills && t.name === GET_SKILL)) given.push({ ...t, ...reads });
    }
    if (this.skills) {
      given.push({ name: GET_SKILL, description: `Gets one of the skills that ${search} finds: its SKILL.md, and the folder its files are in. Use it in place of a download command, which has no network here.`,
        inputSchema: { type: 'object', properties: { name: { type: 'string', description: `The skill's name, as ${search} gives it. With @ and a version for another than the newest.` } }, required: ['name'], additionalProperties: false }, ...reads });
    }
    return given;
  }

  /** A line from Codex: a message. What is none is passed over. */
  line(text) {
    let m; try { m = JSON.parse(text); } catch { return; }
    if (isObj(m) && typeof m.method === 'string') this._take(m);
  }

  _take(m) {
    const p = isObj(m.params) ? m.params : {};
    if (m.id === undefined) {
      if (m.method === 'notifications/cancelled' && this.calls.has(p.requestId)) this.calls.get(p.requestId).abort();
      return;
    }
    // half a character, as a cut through an emoji leaves, here or at the server: Codex couldn't read the whole message
    const whole = (_, v) => (typeof v === 'string' ? v.toWellFormed() : v);
    const say = (o) => this.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, ...o }, whole));
    if (m.method === 'initialize') say({ result: this._hello(p) });
    else if (m.method === 'ping') say({ result: {} });
    else if (m.method === 'tools/list') say({ result: { tools: this.tools } });
    else if (m.method === 'tools/call') {
      const stop = new AbortController();
      this.calls.set(m.id, stop);
      this._call(p.name, p.arguments, stop.signal).then((result) => { if (!stop.signal.aborted) say({ result }); }).finally(() => this.calls.delete(m.id));
    } else say({ error: { code: -32601, message: 'no such method' } });
  }

  /** The answer to initialize. What it says is for fits in SHOWN: the words give way to how to use a skill. */
  _hello(p) {
    const { name, codex } = this.settings, how = this.skills ? ` To use one of its skills, find it with ${this.skills.search}, then get it with ${GET_SKILL}.` : '';
    const words = (codex.instructions || this.said || `${name}, a server of the company's.`).replace(/\s+/g, ' ').trim(), room = SHOWN - how.length;
    const instructions = (words.length > room ? words.slice(0, room - 1) + '…' : words) + how;
    return { protocolVersion: str(p.protocolVersion) || PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: { name, version: '1' }, instructions };
  }

  /** A tool called: its result, or an error in words for the agent, never a throw. */
  async _call(tool, args, signal) {
    const { name, tokenFile: file, skillsDir: dir } = this.settings, token = readToken(file), given = isObj(args) ? args : {};
    if (!this.tools.some((t) => t.name === tool)) return answer(`There is no tool ${tool} here.`, true);
    if (!token) return answer(`Not signed in to ${name}. Sign in to it in Agentic Works, in Connect your tools, then ask again.`, true);
    try {
      if (this.skills && tool === GET_SKILL) return answer(this._skill(given.name, await fetchSkill({ name: given.name, from: this.skills.from, headers: this._headers(token), dir, who: name, fetch: this.fetch, signal })));
      const result = await this.client.request('tools/call', { name: tool, arguments: given }, { signal });
      return this.skills && tool === this.skills.search ? this._withLine(result) : result;
    } catch (e) {
      if (!(e instanceof McpHttpError)) return answer(e.message, true);
      if (e.kind === 'signIn') return answer(`${name} refused the sign-in (${e.message}). ${SIGN_IN_AGAIN}`, true);
      return answer(e.kind === 'unreachable' ? `${name} couldn't be reached: ${e.message}.` : `${name} said: ${e.message}`, true);
    }
  }

  /** What was found, and under it how to get a skill here: the server's own words may name a download command. */
  _withLine(result) {
    if (result.isError) return result;
    const { structuredContent, ...rest } = result, content = Array.isArray(result.content) ? result.content : [];
    // a client that is given both forms may read the other alone
    const bare = structuredContent !== undefined && !content.some((c) => isObj(c) && c.type === 'text');
    return { ...rest, content: [...content, ...(bare ? [{ type: 'text', text: JSON.stringify(structuredContent) }] : []), { type: 'text', text: LINE }] };
  }

  _skill(name, { folder, files, text, cut }) {
    const more = files.length - MAX_FILES;
    const named = [...files.slice(0, MAX_FILES), ...(more > 0 ? [`and ${more} more`] : [])].map((f) => `- ${f}\n`).join('');
    return `The skill ${name} is in ${folder}. Its files, named from there:\n${named}Follow its SKILL.md:\n\n${text}`
      + (cut ? `\n(SKILL.md goes on: read it from line ${cut} in ${path.join(folder, 'SKILL.md')}.)` : '');
  }
}

module.exports = { serverNow, entryFor, nameOf, readList, writeList, listFile, tokenFile, skillsDir, Bridge, VARIABLE };
