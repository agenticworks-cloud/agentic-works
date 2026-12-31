'use strict';
// Connect your tools: the company file's MCP servers as rows, each signed in its own way (connect.kind) and connected
// only once its check passes, then registered with Claude Code at user scope (claudeMcp.js). No VS Code here: the
// panel (toolsPage.js) shows the rows and calls these methods; the terminal is given to it as runInTerminal.
//   tokenPage  the token is pasted: trimmed, checked with that token, and saved (TOKEN_DIR/<id>) only on a pass
//   command    a sign-in command in a terminal; done when doneWhen.file appears (or the terminal closes), then checked
//   mcpTool    the server's own sign-in tool, over stdio: called once (its text, a link and a code, is the prompt),
//              then again with `complete`, in one process; then checked
//   none       checked
// A check: `request` passes on 2xx, `mcpTool` when the call isn't an error, `command` on exit 0. With no check: the
// doneWhen file exists (command, mcpTool), a token is saved (tokenPage), always (none). No check runs at construction.
// A row is `connected` only when its check passed (`signedIn`) and Claude Code was given the server: a registration
// that failed, or a different entry of the same name waiting for Replace (`conflict`), leaves it `notConnected` with
// the reason. The company's skill catalog (skillCatalog), turned off in the sidebar (skillChoices.js), is never
// registered: it is signed in and checked as any row, and says it is off; applyCatalog takes it out or puts it back.
// A server with `install` (company.js) whose program isn't there yet is first downloaded, when Connect is pressed (never
// by a check): gh release download, the asset for this platform, argv with no shell, to a temporary file that is then
// moved to `to`, mode 0755. gh not signed in: the row says so, with `action: 'githubSignIn'` for the page's button.
// A server the company file flags (secretFilter) is registered with aw-mcp-filter in front of it (note 722) when this
// window has the filter's shim (`filterShim`); its sign-in and check still run the server itself. With the shim's file
// not there (the Agents part off), the entry is written all the same, and the row is left notConnected, saying why
// (FILTER_OFF): Claude Code can't start the server until the Agents part writes the shim. The filter's entry counts as
// the server's own it wraps (claudeMcp.js), so what Agentic Works wrote before, in either form, moves to the form due
// now: when the row passes a check, and at each window start (moveEntries). That pass is a registration, not a check:
// it runs, fetches and spawns nothing, changes no row, and adds no entry.
// A server that Codex tabs have too (company.js codex, note 823): its list of tools is asked for here, where the token
// is, and saved for the tabs (refreshCodexList).
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { McpStdioClient, PROTOCOL_VERSION } = require('./mcpClient');
const { CLAUDE_JSON, registration, register, unregister } = require('./claudeMcp');
const { readCatalogs, catalogOn } = require('./skillChoices');
const { readSignIn } = require('./keptFile');
const { parseStatus, readAccounts, signedInTo } = require('./ghAccounts');
const { McpHttp, isRedirect, drop } = require('../parts/agents/src/mcpHttp');
const { serverNow, listFile, skillsDir, writeList } = require('../parts/agents/src/companyServer');
const { sweepSkills } = require('../parts/agents/src/skillFetch');

const TOKEN_DIR = '~/.config/agentic-works/tokens';
const CHECK_MS = 30000;
const LIST_MS = 10000;   // the skill catalog's list (catalogList), and a page of the tools for Codex tabs
const LIST_REDIRECTS = 5;
const LIST_PAGES = 50;
const LIST_AGAIN_MS = 60000;   // after the tools for Codex tabs couldn't be got
const NO_TOOLS = 'its answer has no tools';
/** Whether version `a` is newer than `b`, by their numbers in turn (1.10.0 after 1.9.3); a missing number is 0. */
function newer(a, b) {
  const pa = String(a).split(/[.-]/), pb = String(b).split(/[.-]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || '0', y = pb[i] || '0';
    const nx = /^\d+$/.test(x) ? Number(x) : NaN, ny = /^\d+$/.test(y) ? Number(y) : NaN;
    if (!Number.isNaN(nx) && !Number.isNaN(ny)) { if (nx !== ny) return nx > ny; } else if (x !== y) return x > y;
  }
  return false;
}
const SIGN_IN_MS = 60000;
const COMPLETE_MS = 15 * 60000;
const POLL_MS = 2000;
/** A command sign-in's row, while its terminal is open. */
const COMMAND_WAIT_HINT = 'If the sign-in failed, close its terminal to try again.';
const COMMAND_FAILED = 'The sign-in stopped before it finished; its terminal says why. Press the button to try again.';
const DOWNLOAD_MS = 5 * 60000;
/** An install row's reason when gh has no login; the row's action then runs Agentic Works: Sign In to GitHub. */
const GITHUB_FIRST = 'Sign in to GitHub first.';
/** A check's reason for a server whose program isn't downloaded yet (a check never downloads). */
const NOT_INSTALLED = 'Not installed yet: Connect downloads it.';
const NOT_SIGNED_IN = 'Not signed in yet.';
const NO_TOKEN = 'No token saved yet.';
/** A skill catalog's row (company.js skillCatalog) while it is off in the MCP list: signed in, not given to Claude. */
const CATALOG_OFF = "Signed in. Off in the MCP list, so Claude isn't given it.";
/** The same row of one that Codex tabs have too (company.js codex, note 823): the switch is both agents'. */
const CATALOG_OFF_BOTH = 'Signed in. Off in the MCP list, so no agent is given it.';
const offWords = (server) => (server.codex ? CATALOG_OFF_BOTH : CATALOG_OFF);
/** The same, when ~/.claude.json has an entry of that name that isn't what Agentic Works would write now (registered
 *  before the company file changed it, or the user's own): it is left, and the row says so. */
const CATALOG_OFF_LEFT = (id) => `Signed in. Off in the MCP list, but Claude Code still has a server named ${id} that isn't as Agentic Works would write it; it was left as it is.`;
/** A flagged server's row when the filter's shim file isn't there: its entry names the shim all the same (Ruling 20),
 *  and Claude Code can't start it until the Agents part, at its start, writes the shim (Ruling 37). */
const FILTER_OFF = "Signed in, but its secret filter needs the Agents part on: Claude Code can't start this server until then.";

/** process.platform and process.arch as the company file's asset keys: darwin-arm64, linux-x64, ... */
const platformKey = (platform = process.platform, arch = process.arch) => `${platform}-${arch}`;
/** Anything that looks like a GitHub token, out of a text that is shown or logged. */
const scrub = (t) => String(t || '').replace(/\b(gh[pousr]_|github_pat_)[A-Za-z0-9_]+/g, '$1…');

const expand = (p, home) => (p === '~' ? home : p.startsWith('~/') ? path.join(home, p.slice(2)) : p);

/** The text a sign-in tool returned, with the first link and the first code in it ('' when absent). */
function promptOf(text) {
  const t = String(text || '');
  const u = t.match(/https?:\/\/[^\s)"'<>]+/);
  const c = t.match(/code[:\s]+([A-Z0-9][A-Z0-9-]{3,})/i);
  return { text: t, url: u ? u[0].replace(/[.,;:!?]+$/, '') : '', code: c ? c[1] : '' };
}

/** Run argv with no shell: resolves { code, stderr }; a command that isn't there rejects with code ENOENT. */
function defaultRun(argv, { timeoutMs = CHECK_MS } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = childProcess.spawn(argv[0], argv.slice(1), { stdio: ['ignore', 'ignore', 'pipe'] });
    } catch (e) { reject(e); return; }
    let stderr = '';
    let timedOut = false;
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-8192); });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
      setTimeout(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); }, 2000).unref();
    }, timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) { const e = new Error(`no answer in ${Math.round(timeoutMs / 1000)} s`); e.code = 'ETIMEDOUT'; reject(e); return; }
      resolve({ code, stderr });
    });
  });
}

// A file's modification time and inode, or null when it isn't there
const stamp = (file) => { try { const s = fs.statSync(file); return `${s.mtimeMs}:${s.ino}:${s.size}`; } catch (_) { return null; } };
const lastLine = (s) => String(s || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Tools {
  // filterShim: aw-mcp-filter's shim (claudeMcp.js filterShimPath), or null with none (Windows, no global storage)
  constructor({ company, home = os.homedir(), fetch = globalThis.fetch, spawn = childProcess.spawn, run = defaultRun, claudeJson, onChange = () => {}, platform = platformKey(), tmpDir = os.tmpdir(), now = Date.now, filterShim = null }) {
    this.home = home;
    this.filterShim = filterShim;
    this.now = now;
    this.platform = platform;
    this.tmpDir = tmpDir;
    this.fetch = fetch;
    this.spawn = spawn;
    this.run = run;
    this.claudeJson = claudeJson || expand(CLAUDE_JSON, home);
    this.tokenDir = expand(TOKEN_DIR, home);
    this.onChange = onChange;
    this.pollMs = POLL_MS;
    this.servers = new Map(((company && company.mcpServers) || []).map((s) => [s.id, s]));
    this.state = new Map([...this.servers.values()].map((s) => [s.id, {
      id: s.id, name: s.name, about: s.about, kind: s.connect.kind, page: s.connect.page || '', button: s.connect.button || '',
      state: 'unknown', reason: '', prompt: null, conflict: false, signedIn: false, action: '', notYet: false, checkedAt: null,   // checkedAt: ms when the last check or sign-in ended
    }]));
    this.clients = new Set();
    this.codexList = null;        // the tools for Codex tabs, being asked for (refreshCodexList)
    this.codexFailedAt = -Infinity;
    this.disposed = false;
  }

  rows() { return [...this.state.values()].map((r) => ({ ...r })); }
  allConnected() { return this.state.size > 0 && [...this.state.values()].every((r) => r.state === 'connected'); }

  /** The id of the row whose doneWhen file is `file`, or null. */
  rowForTokenFile(file) {
    const want = path.resolve(expand(String(file || ''), this.home));
    for (const s of this.servers.values()) if (s.connect.doneWhen && path.resolve(s.connect.doneWhen.file) === want) return s.id;
    return null;
  }

  async checkAll() { await Promise.all([...this.servers.keys()].map((id) => this.check(id))); }

  async check(id) {
    if (this._busy(id)) return { ...this._row(id) };
    if (this._needsInstall(this._server(id))) return this._set(id, { state: 'notConnected', reason: NOT_INSTALLED, notYet: true });
    return this._checkAndRegister(id);
  }

  async saveToken(id, token) {
    const server = this._server(id);
    if (this._busy(id)) return { ...this._row(id) };
    const t = String(token || '').trim();
    if (!t) return this._set(id, { state: 'notConnected', reason: 'The token is empty.' });
    if (!(await this._install(server))) return { ...this._row(id) };
    this._set(id, { state: 'checking', reason: '' });
    const failed = server.connect.check ? await this._runCheck(server, t) : null;
    if (failed) return this._set(id, { state: 'notConnected', reason: failed });
    const before = this._readToken(id);
    try {
      this._writeToken(id, t);
    } catch (e) {
      return this._set(id, { state: 'notConnected', reason: `The token couldn't be saved: ${e.message}` });
    }
    return this._passed(server, t, before || undefined);
  }

  async connectCommand(id, { runInTerminal }) {
    const server = this._server(id);
    if (this._busy(id)) return { ...this._row(id) };
    if (!(await this._install(server))) return { ...this._row(id) };
    this._set(id, { state: 'connecting', reason: '', prompt: null });
    const file = server.connect.doneWhen && server.connect.doneWhen.file;
    const before = stamp(file);   // signing in again: the file is usually there already, and only a new one is done
    // The keeper may renew the old one meanwhile and write its file anew; that one is still kept, a new one isn't yet
    // (note 140)
    const fresh = () => { const now = stamp(file); return now !== null && now !== before && readSignIn(file).state !== 'kept'; };
    let terminal;
    try {
      terminal = runInTerminal(server.connect.command.slice());
    } catch (e) {
      return this._set(id, { state: 'notConnected', reason: `The sign-in didn't start: ${e.message}` });
    }
    // a sign-in that fails leaves its terminal open (to be read), and the row waits for it to close: the row says so
    this._set(id, { reason: COMMAND_WAIT_HINT });
    let isClosed = false, failed = false;
    const closed = Promise.resolve(terminal && terminal.closed).then(() => { isClosed = true; }, () => { isClosed = true; });
    // where the terminal can tell (shell integration), a sign-in that exits with an error ends the wait at once
    const failure = terminal && terminal.failed ? Promise.resolve(terminal.failed).then(() => { failed = true; }, () => {}) : new Promise(() => {});
    while (!this.disposed && !isClosed && !failed && !fresh()) await Promise.race([sleep(this.pollMs), closed, failure]);
    if (this.disposed) return { ...this._row(id) };
    if (failed && !fresh()) return this._set(id, { state: 'notConnected', reason: COMMAND_FAILED });
    if (!fs.existsSync(file)) {   // the terminal closed, and one last look found nothing (an older file is checked)
      return this._set(id, { state: 'notConnected', reason: "The sign-in didn't finish." });
    }
    return this._checkAndRegister(id);
  }

  async connectMcpTool(id, { onPrompt = () => {} } = {}) {
    const server = this._server(id);
    if (this._busy(id)) return { ...this._row(id) };
    if (!(await this._install(server))) return { ...this._row(id) };
    const c = server.connect;
    this._set(id, { state: 'connecting', reason: '', prompt: null });
    const client = this._client(server, SIGN_IN_MS);
    try {
      await client.start();
      const first = await client.callTool(c.tool, c.args, { timeoutMs: SIGN_IN_MS });
      if (first.isError) throw new Error(first.text.trim() || `${c.tool} failed`);
      const prompt = promptOf(first.text);
      this._set(id, { prompt });
      try { onPrompt(prompt); } catch (_) { /* the panel's problem, not the sign-in's */ }
      if (c.complete) {
        const done = await client.callTool(c.tool, c.complete, { timeoutMs: COMPLETE_MS });
        if (done.isError) throw new Error(done.text.trim() || `${c.tool} failed`);
      }
    } catch (e) {
      return this._set(id, { state: 'notConnected', reason: e.message, prompt: null });
    } finally {
      this._closeClient(client);
    }
    if (this.disposed) return { ...this._row(id) };
    return this._checkAndRegister(id);
  }

  async connectNone(id) { return this.connectChecked(id); }

  /** Connect for a row whose sign-in is a check (none, or a tokenPage row's saved token): installed first, then checked. */
  async connectChecked(id) {
    const server = this._server(id);
    if (this._busy(id)) return { ...this._row(id) };
    if (!(await this._install(server))) return { ...this._row(id) };
    return this._checkAndRegister(id);
  }

  async replaceRegistration(id) {
    const server = this._server(id);
    const row = this._row(id);
    if (this._catalogOff(server)) return this._set(id, { conflict: false, reason: row.signedIn ? offWords(server) : row.reason });   // nothing replaced while off
    try {
      register(this.claudeJson, id, this._entry(server, this._readToken(id)), { replace: true });
      if (!row.signedIn) return this._set(id, { conflict: false });
      return this._set(id, this._filterOff(server) ? { state: 'notConnected', signedIn: true, conflict: false, reason: FILTER_OFF }
        : { state: 'connected', conflict: false, reason: '' });
    } catch (e) {
      return this._set(id, { reason: `Claude Code's settings weren't changed: ${e.message}` });
    }
  }

  /**
   * A GET of the catalog's list. A redirect is followed, but `headers` go to the address's own origin alone, as one of
   * them may be a key: `fetch` by itself would keep back no more than an Authorization. Nor does it lead on from https
   * to anything else: the redirect is the answer then.
   */
  async _getList(url, headers) {
    const first = new URL(url), signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(LIST_MS) } : {};
    for (let at = first, left = LIST_REDIRECTS; ; left--) {
      const res = await this.fetch(at.href, { method: 'GET', redirect: 'manual', headers: { ...(at.origin === first.origin && headers), Accept: 'application/json' }, ...signal });
      const said = isRedirect(res) && left > 0 && res.headers.get('location'), to = said && new URL(said, at);
      if (!to || to.protocol !== first.protocol) return res;
      drop(res);
      at = to;
    }
  }

  /**
   * The skill catalog's skills, for the Skills tab's tree (company.js skillList, note 101): a GET of its list address with
   * the register's headers, the saved token in them, as Claude Code is given the server. `{ skills: [{ name, version,
   * group, description }] }`, the newest version of each name (by its numbers); `{ error }` in words, never with the
   * token; null with no catalog or no list address.
   */
  async catalogList() {
    const server = [...this.servers.values()].find((s) => s.skillCatalog && s.skillList);
    if (!server) return null;
    const token = this._readToken(server.id);
    if (!token && JSON.stringify(server.register).includes('${token}')) return { error: 'not signed in yet' };
    let res;
    try { res = await this._getList(server.skillList.url, registration(server, { token }).headers); } catch (e) {
      if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) return { error: `no answer in ${LIST_MS / 1000} s` };
      const cause = e && e.cause && e.cause.message;
      const said = scrub(cause ? `${e.message}: ${cause}` : (e && e.message) || String(e));
      return { error: token ? said.split(token).join('…') : said };
    }
    if (res.status < 200 || res.status >= 300) return { error: `HTTP ${res.status}` };
    let body;
    try { body = await res.json(); } catch (_) { return { error: 'the answer is not JSON' }; }
    if (!Array.isArray(body)) return { error: 'the answer is not a list' };
    const newest = new Map();
    for (const x of body) {
      if (!x || typeof x !== 'object' || typeof x.name !== 'string' || !x.name) continue;
      const s = { name: x.name, version: typeof x.semanticVersion === 'string' ? x.semanticVersion : '',
        group: typeof x.category === 'string' ? x.category : '', description: typeof x.description === 'string' ? x.description : '' };
      const had = newest.get(s.name);
      if (!had || newer(s.version, had.version)) newest.set(s.name, s);
    }
    return { skills: [...newest.values()] };
  }

  /**
   * The tools of `server`, one of the company's that Codex tabs have too (note 823), asked for with the saved token and
   * saved for them (parts/agents/src/companyServer.js), with what the server says it is for. Nothing is asked while they
   * don't have it (not signed in, off in the sidebar, no `codex` on it), while the saved list is the server's and
   * under a day old, or for a minute after a failure; with `anew`, for a check that has just passed, neither of the two
   * last counts. One at a time: whoever asks meanwhile gets that one's answer, but `anew` waits for its end, as it may
   * be asking with the sign-in before. The copies of skills not used for 30 days go as a list is saved. Resolves
   * `{ tools }`, how many; `{ error }` in words, never with the token; null when nothing was asked. Never rejects.
   */
  refreshCodexList(server, { anew = false } = {}) {
    if (anew || !this.codexList) {
      const asked = Promise.resolve(this.codexList).then(() => this._codexList(server, anew))
        .finally(() => { if (this.codexList === asked) this.codexList = null; });
      this.codexList = asked;
    }
    return this.codexList;
  }

  async _codexList(server, anew) {
    const now = this.now(), home = this.home, { settings, want } = serverNow({ company: { mcpServers: [server] }, home, now });
    if (anew ? !want && !settings : !want || now - this.codexFailedAt < LIST_AGAIN_MS) return null;
    const { headers } = registration(server, { token: this._readToken(server.id) });
    const client = new McpHttp({ url: server.register.url, headers: () => headers, fetch: this.fetch, connectMs: LIST_MS, callMs: LIST_MS });
    try {
      const tools = [];
      let cursor;
      for (let page = 0; page < LIST_PAGES && (cursor || !page); page++) {
        const r = await client.request('tools/list', cursor ? { cursor } : undefined);
        if (!Array.isArray(r.tools)) throw new Error(NO_TOOLS);
        tools.push(...r.tools);
        cursor = r.nextCursor;
      }
      const saved = writeList(listFile(home, server.id), { url: server.register.url, instructions: client.opened.instructions, tools }, now);
      if (!saved) throw new Error(NO_TOOLS);
      sweepSkills(skillsDir(home), { now });
      return { tools: saved };
    } catch (e) {
      this.codexFailedAt = now;
      return { error: e.message };
    } finally { client.close(); }
  }

  /**
   * The sidebar's switch for the company's skill catalog, as skillChoices.js now has it: off takes Agentic Works'
   * own entry out of ~/.claude.json (another of that name is left), the token kept; on checks the row with what it has
   * (the saved token) and registers it on a pass. Returns the row.
   */
  async applyCatalog(id) {
    const server = this._server(id);
    if (!this._catalogOff(server)) return this.check(id);   // a check: never a download, which only Connect does
    let reason;
    try {
      reason = this._takeOut(server, this._readToken(id));
    } catch (e) {
      reason = `Claude Code's settings weren't changed: ${e.message}`;
    }
    // taken out even during a check or a sign-in (which may never finish); the row is then theirs to set
    if (this._busy(id)) return { ...this._row(id) };
    const row = this._row(id);
    return this._set(id, row.signedIn ? { state: 'connected', conflict: false, reason } : { conflict: false });
  }

  /**
   * At each window start (the extension runs it once the parts have started): each entry in ~/.claude.json that
   * Agentic Works wrote, but not as it would write it now, moved to the one it would, the filter's or the server's own
   * (the company file's flag set or dropped since, another VS Code kind's shim, a window with none). A registration
   * pass, not a check: nothing is run, fetched or spawned, no row changes, and no entry is added. Someone else's entry
   * is left, as is an off catalog's (applyCatalog's), and one with a token other than the saved one: the token before
   * is known only while a new one is saved, and saveToken moves that one. Returns what failed, a line per server.
   */
  moveEntries() {
    const failed = [];
    for (const server of this.servers.values()) {
      try {
        if (this._catalogOff(server)) continue;
        const tokenPage = server.connect.kind === 'tokenPage';
        const token = tokenPage ? this._readToken(server.id) : '';
        if (tokenPage && !token) continue;   // none is registered without its token
        register(this.claudeJson, server.id, this._entry(server, token), { add: false });
      } catch (e) {
        failed.push(`${server.id}: ${e.message}`);
      }
    }
    return failed;
  }

  dispose() {
    this.disposed = true;
    for (const c of this.clients) c.close();
    this.clients.clear();
  }

  // ---- internals

  _server(id) {
    const s = this.servers.get(id);
    if (!s) throw new Error(`no tool named ${id}`);
    return s;
  }

  _row(id) { this._server(id); return this.state.get(id); }

  // A check or a sign-in is under way: a second one returns the row rather than racing it.
  _busy(id) { const s = this._row(id).state; return s === 'checking' || s === 'connecting'; }

  _set(id, patch) {
    const row = this._row(id);
    if (patch.state === 'notConnected' && patch.signedIn === undefined) patch = { ...patch, signedIn: false };
    if (patch.state !== undefined && patch.action === undefined) patch = { ...patch, action: '' };
    // notYet: nothing has been tried yet (not installed, no token, not signed in): the row says so plainly, not as a fault
    if (patch.state !== undefined && patch.notYet === undefined) patch = { ...patch, notYet: false };
    // a check or a sign-in ended: the row is connected or not
    if (patch.state === 'connected' || patch.state === 'notConnected') patch = { ...patch, checkedAt: this.now() };
    Object.assign(row, patch);
    if (!this.disposed) { try { this.onChange(this.rows()); } catch (_) { /* a listener's error isn't ours */ } }
    return { ...row };
  }

  _client(server, startTimeoutMs) {
    const r = server.register;
    const client = new McpStdioClient({ command: r.command, args: r.args, env: r.env, spawn: this.spawn, startTimeoutMs });
    this.clients.add(client);
    return client;
  }

  _closeClient(client) {
    client.close();
    this.clients.delete(client);
  }

  _tokenFile(id) { return path.join(this.tokenDir, id); }

  _catalogOff(server) { return !!server.skillCatalog && !catalogOn(server.id, readCatalogs(this.home)); }

  // The entry Agentic Works registers for the server now: the filter's when the company file flags it and this window
  // has the shim, else the server's own
  _entry(server, token) { return registration(server, { token, filterShim: this.filterShim }); }

  // Whether the entry it registers now names the filter's shim, and the shim file isn't there (the Agents part off)
  _filterOff(server) { return !!(server.secretFilter && this.filterShim) && !fs.existsSync(this.filterShim); }

  // An off catalog's entry of ours taken out of ~/.claude.json (the entry it registers now, else its own with the token
  // before; either in either form): the row's reason, which says when an entry of that name is left. Throws when the
  // file isn't a JSON object.
  _takeOut(server, token, previousToken) {
    let outcome = unregister(this.claudeJson, server.id, this._entry(server, token));
    if (outcome === 'conflict' && previousToken !== undefined) {
      outcome = unregister(this.claudeJson, server.id, registration(server, { token: previousToken }));
    }
    return outcome === 'conflict' ? CATALOG_OFF_LEFT(server.id) : offWords(server);
  }

  _readToken(id) {
    try { return fs.readFileSync(this._tokenFile(id), 'utf8').trim(); } catch (_) { return ''; }
  }

  _writeToken(id, token) {
    fs.mkdirSync(this.tokenDir, { recursive: true, mode: 0o700 });
    if (process.platform !== 'win32') fs.chmodSync(this.tokenDir, 0o700);
    const file = this._tokenFile(id);
    const tmp = `${file}.${process.pid}-${Date.now()}.tmp`;
    try {
      fs.writeFileSync(tmp, token + '\n', { mode: 0o600 });
      fs.renameSync(tmp, file);
    } catch (e) {
      try { fs.unlinkSync(tmp); } catch (_) { /* never made */ }
      throw e;
    }
  }

  // ---- install: the server's program, from its GitHub release, when it isn't there

  /** Whether the server has an install and its program (`to`, or a register.command that is a path) is missing. */
  _needsInstall(server) {
    const inst = server.install;
    if (!inst) return false;
    const files = [inst.to];
    const r = server.register;
    if (r.type === 'stdio' && r.command.includes('/')) files.push(r.command);
    return files.some((f) => !fs.existsSync(f));
  }

  /** true when there is nothing to install or the download landed; false with the row set to why not. */
  async _install(server) {
    if (!this._needsInstall(server)) return true;
    const id = server.id, inst = server.install, gh = inst.github;
    const asset = gh.assets[this.platform];
    if (!asset) { this._set(id, { state: 'notConnected', reason: `No download of ${server.name} for this computer (${this.platform}).` }); return false; }
    this._set(id, { state: 'connecting', reason: 'Checking the GitHub sign-in…', prompt: null });
    let auth;
    try {
      auth = await this.run(['gh', 'auth', 'status'], { timeoutMs: CHECK_MS });
    } catch (e) {
      const why = e && e.code === 'ENOENT' ? "the GitHub CLI (gh) isn't installed; the Agentic Works installer installs it." : scrub(e && e.message);
      this._set(id, { state: 'notConnected', reason: `${server.name} couldn't be downloaded: ${why}` });
      return false;
    }
    if (this.disposed) return false;
    // gh fails this check for any account it has; it downloads as the one it uses
    const used = parseStatus(auth.stderr).accounts.find((a) => a.active);
    if (auth.code !== 0 && !(used && used.signedIn)) { this._set(id, { state: 'notConnected', reason: GITHUB_FIRST, action: 'githubSignIn' }); return false; }
    this._set(id, { state: 'connecting', reason: `Downloading ${asset}…` });
    let dir = '';
    try {
      dir = fs.mkdtempSync(path.join(this.tmpDir, 'agentic-works-install-'));
      const tmp = path.join(dir, asset);
      // no tag: gh downloads from the latest release (`gh release download --help`)
      const argv = ['gh', 'release', 'download', ...(gh.tag === 'latest' ? [] : [gh.tag]), '--repo', gh.repo, '--pattern', asset, '--output', tmp];
      let r;
      try {
        r = await this.run(argv, { timeoutMs: DOWNLOAD_MS });
      } catch (e) {
        throw new Error(scrub(e && e.message));
      }
      if (r.code !== 0) throw new Error((scrub(lastLine(r.stderr)) || `gh exited with code ${r.code}`) + await this._askedAs());
      if (!fs.existsSync(tmp)) throw new Error('gh gave no file');
      this._place(tmp, inst.to);
    } catch (e) {
      if (!this.disposed) this._set(id, { state: 'notConnected', reason: `The download of ${server.name} failed: ${scrub(e && e.message)}` });
      return false;
    } finally {
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    }
    if (this.disposed) return false;
    this._set(id, { reason: '' });
    return true;
  }

  // To gh a release that its account may not see is "not found". So, with another account signed in too: as whom it asked,
  // and where that is changed (note 110, "GitHub accounts"); else ''
  async _askedAs() {
    const { accounts } = await readAccounts(this.spawn), used = (accounts || []).find((a) => a.active);
    if (!used || signedInTo(accounts).length < 2) return '';
    return `. gh asked as ${used.login}. If another account has it, press Make Default beside that one on the Connections page.`;
  }

  // The downloaded file to `to`: copied beside it first (the temp dir may be another disk), then renamed over it.
  _place(tmp, to) {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    const next = `${to}.${process.pid}-${Date.now()}.tmp`;
    try {
      fs.copyFileSync(tmp, next);
      fs.chmodSync(next, 0o755);
      fs.renameSync(next, to);
    } catch (e) {
      try { fs.unlinkSync(next); } catch (_) { /* never made */ }
      throw e;
    }
  }

  async _checkAndRegister(id) {
    const server = this._server(id);
    this._set(id, { state: 'checking', reason: '', prompt: null });
    const c = server.connect;
    const token = c.kind === 'tokenPage' ? this._readToken(id) : '';
    let failed;
    if (c.kind === 'command' && c.doneWhen && !fs.existsSync(c.doneWhen.file)) {
      // nothing to check before the first sign-in: the check's own error would tell the user to run the sign-in
      // command, which this row's button does
      failed = NOT_SIGNED_IN;
    } else if (c.check) {
      failed = c.kind === 'tokenPage' && !token ? NO_TOKEN : await this._runCheck(server, token);
    } else if (c.kind === 'tokenPage') {
      failed = token ? null : NO_TOKEN;
    } else {
      failed = null;
    }
    if (this.disposed) return { ...this._row(id) };
    if (failed) return this._set(id, { state: 'notConnected', reason: failed, notYet: failed === NOT_SIGNED_IN || failed === NO_TOKEN });
    return this._passed(server, token);
  }

  // A row that passes is registered with Claude Code; a different entry of the same name waits for Replace, unless it
  // is one Agentic Works wrote before: with this token or the one it replaces, in either form.
  _passed(server, token, previousToken) {
    if (server.codex) this.refreshCodexList(server, { anew: true });   // in the background; what fails, the next Codex tab asks for again
    if (this._catalogOff(server)) {
      // off: signed in, and Claude isn't given it; an entry of ours left from before (this token or the one it
      // replaces) is taken out
      let reason;
      try { reason = this._takeOut(server, token, previousToken); } catch (e) { reason = `${offWords(server)} Claude Code's settings couldn't be read: ${e.message}`; }
      return this._set(server.id, { state: 'connected', signedIn: true, prompt: null, conflict: false, reason });
    }
    let outcome;
    try {
      const previous = previousToken === undefined ? undefined : registration(server, { token: previousToken });
      outcome = register(this.claudeJson, server.id, this._entry(server, token), { previous });
    } catch (e) {
      return this._set(server.id, { state: 'notConnected', signedIn: true, prompt: null, conflict: false,
        reason: `Signed in, but Claude Code wasn't given this server: ${e.message}` });
    }
    if (outcome === 'conflict') {
      return this._set(server.id, { state: 'notConnected', signedIn: true, prompt: null, conflict: true,
        reason: `Signed in, but Claude Code already has a different server named ${server.id}.` });
    }
    if (this._filterOff(server)) return this._set(server.id, { state: 'notConnected', signedIn: true, prompt: null, conflict: false, reason: FILTER_OFF });
    return this._set(server.id, { state: 'connected', signedIn: true, reason: '', prompt: null, conflict: false });
  }

  /** null when the check passes, else why it failed. */
  async _runCheck(server, token) {
    const check = server.connect.check;
    try {
      if (check.kind === 'request') return await this._request(server, check, token);
      if (check.kind === 'mcpTool') return await this._mcpCheck(server, check);
      if (check.kind === 'command') return await this._commandCheck(check);
      return `unknown check ${check.kind}`;
    } catch (e) {
      return e && e.message ? e.message : String(e);
    }
  }

  async _request(server, check, token) {
    const headers = server.register.type === 'http' ? { ...registration(server, { token }).headers } : {};
    let body;
    if (check.body === 'initialize') {
      headers['Content-Type'] = 'application/json';
      headers.Accept = 'application/json, text/event-stream';
      body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize',
        params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'agentic-works' } } });
    } else if (check.body) {
      body = check.body;
    }
    const init = { method: check.method, headers };
    if (body !== undefined) init.body = body;
    if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) init.signal = AbortSignal.timeout(CHECK_MS);
    let res;
    try {
      res = await this.fetch(check.url, init);
    } catch (e) {
      if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) return `no answer in ${CHECK_MS / 1000} s`;
      const cause = e && e.cause && e.cause.message;
      return cause ? `${e.message}: ${cause}` : (e && e.message) || String(e);
    }
    if (res.body && typeof res.body.cancel === 'function') { try { res.body.cancel(); } catch (_) { /* done */ } }
    return res.status >= 200 && res.status < 300 ? null : `HTTP ${res.status}`;
  }

  async _mcpCheck(server, check) {
    if (server.register.type !== 'stdio') return `${check.tool} can't be called: the server isn't started by a command`;
    const client = this._client(server, CHECK_MS);
    try {
      await client.start();
      const r = await client.callTool(check.tool, check.args, { timeoutMs: CHECK_MS });
      return r.isError ? (r.text.trim() || `${check.tool} failed`) : null;
    } finally {
      this._closeClient(client);
    }
  }

  async _commandCheck(check) {
    let r;
    try {
      r = await this.run(check.argv.slice(), { timeoutMs: CHECK_MS });
    } catch (e) {
      if (e && e.code === 'ENOENT') return `${check.argv[0]} not found`;
      throw e;
    }
    if (r.code === 0) return null;
    return lastLine(r.stderr) || `${path.basename(check.argv[0])} exited with code ${r.code}`;
  }
}

module.exports = { Tools, newer, promptOf, platformKey, scrub, TOKEN_DIR, COMMAND_WAIT_HINT, COMMAND_FAILED, GITHUB_FIRST, NOT_INSTALLED, CATALOG_OFF, CATALOG_OFF_LEFT, FILTER_OFF };
