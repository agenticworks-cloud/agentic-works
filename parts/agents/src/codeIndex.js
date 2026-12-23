'use strict';
// Codebase search for Perch's tabs (docs/notes/240-search.codebase-indexing.md): the MCP server in codeindex/, the
// Python it runs on, and the private environment that adds search by meaning. No VS Code dependency.
//
// Keyword search needs only Python's standard library, so the server runs on the machine's own python3 from the start.
// Search by meaning needs fastembed and a model, installed once into a private environment the way dictation's is
// (src/voice.js); from then on the server runs on that environment's Python. Everything stays under one directory in
// the user's home, never in the system Python, and the index itself under ~/.cache/codebase-index/.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const net = require('net');
const cp = require('child_process');
const { fetchText, linkModels, claimInstall } = require('./voice');

const DEFAULT_HOME = path.join(os.homedir(), '.local', 'share', 'agentic-works', 'codeindex');
const GET_PIP_URL = 'https://bootstrap.pypa.io/get-pip.py';
// what the server needs of the Python it runs on: 3.8 or newer, and SQLite built with FTS5
const PROBE = "import sys, sqlite3; assert sys.version_info >= (3, 8); sqlite3.connect(':memory:').execute('CREATE VIRTUAL TABLE t USING fts5(x)')";

class CodeIndex {
  /**
   * @param {object} o
   * @param {string} o.root          the extension's directory, which holds codeindex/
   * @param {string} [o.home]        where the private environment and the model live
   * @param {string} [o.oldModels]   an older place's models folder, linked in by install before the download
   * @param {string} [o.python]     the interpreter to run the server on, and to make the environment with
   * @param {Function} [o.spawn]     child_process.spawn, replaced in tests
   * @param {Function} [o.fetch]     a text download, replaced in tests
   */
  constructor(o) {
    this.root = o.root;
    this.home = o.home || DEFAULT_HOME;
    this.oldModels = o.oldModels || null;
    this.python = o.python || (process.platform === 'win32' ? 'python' : 'python3');
    this.spawn = o.spawn || cp.spawn;
    this.fetch = o.fetch || fetchText;
    this.usable = null;              // whether this.python can run the server: asked once (probe)
    this.installing = null;
  }

  get server() { return path.join(this.root, 'codeindex', 'server.py'); }
  get requirements() { return path.join(this.root, 'codeindex', 'requirements.txt'); }
  get venv() { return path.join(this.home, 'venv'); }
  get venvPython() { return process.platform === 'win32' ? path.join(this.venv, 'Scripts', 'python.exe') : path.join(this.venv, 'bin', 'python'); }
  get service() { return path.join(this.root, 'codeindex', 'service.py'); }
  get socketPath() { return path.join(this.baseDir(), 'service.sock'); }
  get modelsDir() { return path.join(this.home, 'models'); }
  get markerPath() { return path.join(this.home, 'installed.json'); }

  requirementsHash() { try { return crypto.createHash('sha256').update(fs.readFileSync(this.requirements)).digest('hex').slice(0, 16); } catch (_) { return ''; } }
  marker() { try { return JSON.parse(fs.readFileSync(this.markerPath, 'utf8')) || {}; } catch (_) { return {}; } }
  /** Search by meaning is installed: the environment exists, from the current requirements, and its model loaded. */
  isInstalled() { const m = this.marker(); return fs.existsSync(this.venvPython) && !!m.ready && m.requirements === this.requirementsHash(); }

  run(cmd, args, onLine, env) {
    return new Promise((resolve, reject) => {
      let out = '', err = '';
      let p;
      try { p = this.spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], env: Object.assign({}, process.env, { PYTHONUNBUFFERED: '1', PIP_DISABLE_PIP_VERSION_CHECK: '1' }, env || {}) }); }
      catch (e) { reject(new Error(`could not run ${cmd}: ${e.message}`)); return; }
      p.stdout.on('data', (d) => { out += d; if (onLine) for (const l of String(d).split('\n')) if (l.trim()) onLine(l.trim()); });
      p.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
      p.on('error', (e) => reject(new Error(e.code === 'ENOENT' ? `${cmd} was not found` : `could not run ${cmd}: ${e.message}`)));
      // what failed, in the command's last words: on stderr, or on stdout when stderr stayed empty (Ubuntu's venv tells of
      // the missing ensurepip there); the whole of both on the error, for a caller that looks for a particular word
      p.on('close', (code) => {
        if (code === 0) { resolve(out); return; }
        const last = (s) => s.split('\n').filter((l) => l.trim()).slice(-3).join(' ').trim();
        const e = new Error((last(err) || last(out) || `${cmd} exited with ${code}`).slice(0, 600));
        e.output = (err + '\n' + out).slice(-4000);
        reject(e);
      });
    });
  }

  /** Whether the machine's Python can run the server (3.8 or newer, SQLite with FTS5). Asked once; false means no tool. */
  async probe() {
    if (process.platform === 'win32') return false;   // codebase search does not run there
    if (this.usable === null) this.usable = this.run(this.python, ['-c', PROBE]).then(() => true, () => false);
    return this.usable;
  }

  /**
   * The MCP server for a tab's process, as both SDKs take one: the program and its arguments. On the private
   * environment's Python once search by meaning is installed, else on the machine's, for keyword search.
   * @param {string} [here]  where the tab works: the server answers from there first (CODEINDEX_HERE)
   */
  mcpServer(here) {
    const installed = this.isInstalled();
    // where the private environment is: the tab's server passes it on to the service it starts, which goes on as that
    // environment's Python once search by meaning is installed (service.py, upgrade). The tab's server only passes
    // calls on, so it need not move
    const env = { CODEINDEX_MODELS: this.modelsDir, CODEINDEX_PYTHON: this.venvPython, CODEINDEX_MARKER: this.markerPath };
    if (typeof here === 'string') env.CODEINDEX_HERE = here;
    return { command: installed ? this.venvPython : this.python, args: [this.server], env };
  }

  /**
   * What the indexes of these folders hold, from their files, for the panel the footer opens: the server's --status, on
   * the Python the server runs on, so whether search by meaning is there is told right. No build is started.
   * @returns {Promise<{ meaning: boolean, folders: object[] }>}
   */
  async status(roots) {
    const list = Array.isArray(roots) ? roots : [roots];
    const out = await this.run(this.isInstalled() ? this.venvPython : this.python, [this.server, '--status', ...list], null, { CODEINDEX_MODELS: this.modelsDir });
    return JSON.parse(String(out).trim().split('\n').pop());
  }

  /** Where the service keeps its files, by the rule of indexer.base_dir(); nothing is made here. */
  baseDir() {
    return process.env.CODEINDEX_CACHE || path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'codebase-index');
  }

  /**
   * The machine's search service (codeindex/service.py): started once, on the Python the tabs' server runs on, in the
   * root folder, as a tab's server starts it, so that it holds no project's folder open. Never throws.
   */
  startService() {
    if (process.platform === 'win32') return;
    try {
      const s = this.mcpServer();
      const env = Object.assign({}, process.env, s.env);
      const child = this.spawn(s.command, [this.service], { cwd: '/', detached: true, stdio: 'ignore', env });
      if (child && typeof child.on === 'function') child.on('error', (e) => console.error(`codebase search: could not start the service: ${e.message}`));
      if (child && typeof child.unref === 'function') child.unref();
    } catch (e) { console.error(`codebase search: could not start the service: ${e.message}`); }
  }

  /** One request to the service, one reply: the parsed line, or null on any failure. The socket is closed on every path. */
  _ask(msg, timeoutMs) {
    return new Promise((resolve) => {
      let sock = null, timer = null, buf = '', done = false;
      const finish = (v) => {
        if (done) return;
        done = true; clearTimeout(timer);
        try { if (sock) sock.destroy(); } catch (_) { /* closed */ }
        resolve(v);
      };
      const parse = (text) => { try { const j = JSON.parse(text); finish(j && typeof j === 'object' ? j : null); } catch (_) { finish(null); } };
      timer = setTimeout(() => finish(null), timeoutMs);
      try {
        sock = net.createConnection(this.socketPath);
        sock.setEncoding('utf8');
        sock.on('connect', () => sock.write(JSON.stringify(msg) + '\n'));
        sock.on('data', (d) => { buf += d; const i = buf.indexOf('\n'); if (i >= 0) parse(buf.slice(0, i)); });
        sock.on('end', () => { if (buf.trim()) parse(buf); else finish(null); });
        sock.on('close', () => finish(null));
        sock.on('error', () => finish(null));
      } catch (_) { finish(null); }
    });
  }

  /** The running service's { version, pid }, or null: none running, or it did not answer in time. */
  async ping(timeoutMs = 1000) {
    if (process.platform === 'win32') return null;
    const r = await this._ask({ op: 'ping' }, timeoutMs);
    return r && r.ok === true ? { version: r.version, pid: r.pid } : null;
  }

  /** Have the service look at these copies now: its answer ({ ok, ... }), or null when none answers in 5 seconds. */
  check(roots) { return process.platform === 'win32' ? Promise.resolve(null) : this._ask({ op: 'check', roots }, 5000); }

  /**
   * The file list for a message sent from `here` (note 241, step 4): the service's best files for the message, by
   * meaning only, { files: [{ path, start, end, score }], why }; null when no service answers in `timeoutMs`, on
   * Windows, or for an answer not of that shape. A message never waits longer than that for it.
   */
  async files(here, query, timeoutMs = 300) {
    if (process.platform === 'win32') return null;
    const r = await this._ask({ op: 'files', here, query, k: 5 }, timeoutMs);
    if (!r || !Array.isArray(r.files)) return null;
    const ok = r.files.every((f) => f && typeof f.path === 'string' && Number.isInteger(f.start) && Number.isInteger(f.end));
    return ok ? { files: r.files, why: typeof r.why === 'string' ? r.why : null } : null;
  }

  /**
   * The index panel's totals (note 241): the service's count over every copy it keeps up to date, { meaning, totals:
   * { repositories: { copies, indexed, failed, files, sections, vectors, with_sections, by_meaning, off } } }, totals
   * null before the service has read the switches; null when no service answers in `timeoutMs`, on Windows, or for an
   * answer not of that shape (an older service's "no such op" among them).
   */
  async totals(timeoutMs = 10000) {
    if (process.platform === 'win32') return null;
    const r = await this._ask({ op: 'totals' }, timeoutMs);
    if (!r || typeof r.meaning !== 'boolean' || !('totals' in r)) return null;
    const t = r.totals;
    if (t !== null && !(t && typeof t === 'object' && t.repositories && typeof t.repositories === 'object')) return null;
    return { meaning: r.meaning, totals: t };
  }

  /** The service's progress.json (its queue, what it is doing, and why it is paused), parsed; null when there is none. */
  progress() {
    try { const j = JSON.parse(fs.readFileSync(path.join(this.baseDir(), 'progress.json'), 'utf8')); return j && typeof j === 'object' ? j : null; } catch (_) { return null; }
  }

  /** Whether the user paused the indexer (from the index panel or the status bar): the file `paused` in the service's folder. */
  paused() { return fs.existsSync(path.join(this.baseDir(), 'paused')); }

  /** Pause the indexer, or let it go on: the file is made (0600) or removed. */
  setPaused(on) {
    const file = path.join(this.baseDir(), 'paused');
    if (on) {
      fs.mkdirSync(this.baseDir(), { recursive: true, mode: 0o700 });
      fs.writeFileSync(file, '', { mode: 0o600 });
      try { fs.chmodSync(file, 0o600); } catch (_) { /* not ours to change */ }
    } else { try { fs.unlinkSync(file); } catch (_) { /* not there */ } }
  }

  /** Ask the service to stop; true once it no longer answers a ping, false when there was none or it stayed. */
  async stopService(timeoutMs = 5000) {
    if (process.platform === 'win32') return false;
    const deadline = Date.now() + timeoutMs;
    const r = await this._ask({ op: 'stop' }, timeoutMs);
    if (!r || r.ok !== true) return false;
    while (Date.now() < deadline) {
      if (!(await this.ping(Math.max(50, Math.min(500, deadline - Date.now()))))) return true;
      await new Promise((res) => setTimeout(res, 50));
    }
    return false;
  }

  /** This window's file: the folders it has open, the workspaces of the Repos part, and its threads. Written whole, then renamed into place. */
  writeScope(id, { folders, workspaces, threads }) {
    if (process.platform === 'win32') return;
    const base = this.baseDir(), dir = path.join(base, 'windows');
    for (const d of [base, dir]) {
      fs.mkdirSync(d, { recursive: true, mode: 0o700 });
      try { if (fs.statSync(d).mode & 0o077) fs.chmodSync(d, 0o700); } catch (_) { /* not ours to change */ }
    }
    const file = path.join(dir, `${id}.json`);
    const tmpFile = path.join(dir, `.${id}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
    try {
      fs.writeFileSync(tmpFile, JSON.stringify({ pid: process.pid, folders, workspaces, threads, at: Date.now() }), { mode: 0o600 });
      fs.renameSync(tmpFile, file);
    } catch (e) { try { fs.unlinkSync(tmpFile); } catch (_) { /* never written */ } throw e; }
  }

  /** Take this window's file away; quiet when it is not there. */
  removeScope(id) {
    if (process.platform === 'win32') return;
    try { fs.unlinkSync(path.join(this.baseDir(), 'windows', `${id}.json`)); } catch (_) { /* not there */ }
  }

  hasPip() { return this.run(this.venvPython, ['-c', 'import pip']).then(() => true, () => false); }

  /** An environment made without pip: ensurepip first, then pip's own installer from PyPI's bootstrap site. */
  async bootstrapPip() {
    try { await this.run(this.venvPython, ['-m', 'ensurepip', '--upgrade']); return; } catch (_) { /* no ensurepip on this Python */ }
    const script = path.join(this.home, 'get-pip.py');
    try {
      fs.writeFileSync(script, await this.fetch(GET_PIP_URL));
      await this.run(this.venvPython, [script, '--quiet']);
    } catch (e) {
      throw new Error(`pip could not be installed into the codebase search environment (${e.message}). Install python3-venv, or set agents.codebaseIndex.python to a Python that has pip.`);
    } finally { try { fs.unlinkSync(script); } catch (_) { /* never written */ } }
  }

  /** Install search by meaning, once: the environment, fastembed, the model. Safe to run again; one run at a time. */
  install(onStep = () => {}) {
    if (!this.installing) this.installing = this._install(onStep).finally(() => { this.installing = null; });
    return this.installing;
  }
  /** One at a time in the folder too, whichever window asks (claimInstall): while another holds it, nothing is changed and `busy` is set. */
  async _install(onStep) {
    const claim = claimInstall(this.home);
    if (!claim) throw Object.assign(new Error('another window is setting up code search'), { busy: true });
    try { return await this._setUp(onStep); } finally { claim.release(); }
  }
  async _setUp(onStep) {
    fs.mkdirSync(this.modelsDir, { recursive: true });
    linkModels(this.oldModels, this.modelsDir);
    if (!fs.existsSync(this.venvPython)) {
      onStep('Creating a private Python environment', 5);
      // Debian and Ubuntu ship python3 without ensurepip until python3-venv is installed: venv then lays the
      // environment out and exits 1, saying so on stdout (Ubuntu) or stderr (Debian). Take it without pip; pip is brought in below.
      try { await this.run(this.python, ['-m', 'venv', this.venv]); }
      catch (e) { if (!/ensurepip|python3[.0-9]*-venv/.test(e.output || e.message)) throw e; await this.run(this.python, ['-m', 'venv', '--without-pip', this.venv]); }
    }
    onStep('Installing the embedding runtime', 15);
    if (!(await this.hasPip())) await this.bootstrapPip();
    await this.run(this.venvPython, ['-m', 'pip', 'install', '--quiet', '--upgrade', 'pip']);
    await this.run(this.venvPython, ['-m', 'pip', 'install', '--quiet', '-r', this.requirements]);
    onStep('Fetching the model and checking it runs', 70);
    let ready = null;
    try {
      await this.run(this.venvPython, [this.server, '--download-only'], (line) => { try { const j = JSON.parse(line); if ('ready' in j) ready = j; } catch (_) { /* a log line */ } }, { CODEINDEX_MODELS: this.modelsDir });
    } catch (e) { if (!ready) throw e; }
    if (!ready || !ready.ready) throw new Error('the model could not be loaded: ' + ((ready && ready.error) || 'no answer'));
    fs.writeFileSync(this.markerPath, JSON.stringify({ requirements: this.requirementsHash(), ready: true, model: ready.model, at: new Date().toISOString() }, null, 2) + '\n');
    onStep('Ready', 100);
    return ready;
  }
}

/** Whether version a is newer than b: the numbers in each, left to right, a missing one counting 0 (service.newer). */
function newerVersion(a, b) {
  const [x, y] = [a, b].map((v) => (String(v).match(/\d+/g) || []).map(BigInt));
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const p = x[i] || 0n, q = y[i] || 0n;
    if (p !== q) return p > q;
  }
  return false;
}

/**
 * The version every side compares, by service.own_version's rule: Agentic Works', from the nearest package.json above
 * the code whose name is agentic-works (the extension's own manifest: at the repository's root, and at the installed
 * extension's); where there is none (a build of the part alone), the part's own, beside src/; '0' when neither can be
 * read.
 * @param {string} [dir]  the code's folder
 */
function ownVersion(dir = __dirname) {
  const read = (file) => {
    let j = null;
    try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; }
    return j && typeof j === 'object' ? j : null;
  };
  const version = (j) => (j && typeof j.version === 'string' && j.version) || null;
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    const j = read(path.join(d, 'package.json'));
    if (j && j.name === 'agentic-works') { if (version(j)) return j.version; break; }
    if (path.dirname(d) === d) break;
  }
  return version(read(path.join(path.resolve(dir), '..', 'package.json'))) || '0';
}

module.exports = { CodeIndex, DEFAULT_HOME, PROBE, newerVersion, ownVersion };
