'use strict';
// The speech-to-text engine: a private Python environment, a model, and a long-lived server process (voice/server.py).
// No VS Code dependency. Everything is kept under one directory in the user's home, never in the system Python.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');
const https = require('https');

const DEFAULT_HOME = path.join(os.homedir(), '.local', 'share', 'agentic-works', 'voice');
const START_TIMEOUT_MS = 10 * 60000;     // the first start may download the model
const REQUEST_TIMEOUT_MS = 5 * 60000;
const GET_PIP_URL = 'https://bootstrap.pypa.io/get-pip.py';

/** A small text download, following redirects. Only used to fetch pip's installer. */
function fetchText(url, hops = 0) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, (res) => {
      if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location && hops < 3) { res.resume(); resolve(fetchText(new URL(res.headers.location, url).href, hops + 1)); return; }
      if (res.statusCode !== 200) { res.resume(); reject(new Error(`${url} answered ${res.statusCode}`)); return; }
      let body = ''; res.setEncoding('utf8'); res.on('data', (d) => { body += d; }); res.on('end', () => resolve(body)); res.on('error', reject);
    });
    req.on('error', (e) => reject(new Error(`${url} could not be fetched: ${e.message}`)));
    req.setTimeout(60000, () => req.destroy(new Error('timed out')));
  });
}

/**
 * Take an older place's downloaded models into this one's, so a model is not downloaded again: folders are made, files
 * hard-linked (copied where the disk does not link: EXDEV, EPERM), links made again with the same target. What `to`
 * already has is kept. Audio's engine has its own copy of this file.
 * @param {string|null} from  the older models folder; none, or one that is gone, places nothing
 * @param {string} to         the new models folder
 * @returns {number}          how many files and links it placed
 */
function linkModels(from, to) {
  if (!from) return 0;
  let names;
  try { names = fs.readdirSync(from); } catch (_) { return 0; }
  fs.mkdirSync(to, { recursive: true, mode: 0o700 });
  let placed = 0;
  for (const name of names) {
    const src = path.join(from, name), dst = path.join(to, name);
    const st = fs.lstatSync(src);
    if (st.isDirectory()) { placed += linkModels(src, dst); continue; }
    try { fs.lstatSync(dst); continue; } catch (_) { /* not there yet */ }
    if (st.isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(src), dst);
    else {
      try { fs.linkSync(src, dst); }
      catch (e) {
        if (e.code !== 'EXDEV' && e.code !== 'EPERM') throw e;
        // copied whole: to a temporary beside it, then renamed in, so a copy cut short never sits at the final name
        const tmp = dst + '.agentic-works-' + process.pid + '.tmp';
        try { fs.copyFileSync(src, tmp); fs.renameSync(tmp, dst); }
        catch (err) { try { fs.unlinkSync(tmp); } catch (_) { /* never written */ } throw err; }
      }
    }
    placed++;
  }
  return placed;
}

const CLAIM_TOUCH_MS = 60 * 1000;         // a holder touches its claim this often
const CLAIM_STALE_MS = 5 * 60 * 1000;     // a claim untouched this long is taken over, whatever its process
const aliveProcess = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } };

/**
 * The claim at `file` as judged now, its pid and its age read from one open file, so both are the same claim's: live
 * while its process is and it has been touched within CLAIM_STALE_MS. One that is empty or names no process, which this
 * code never makes, is judged by its age alone. With its inode and time, to tell it from a claim made since; none when
 * it has gone.
 */
function judgeClaim(file) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  try {
    const st = fs.fstatSync(fd), pid = parseInt(fs.readFileSync(fd, 'utf8'), 10);
    const fresh = Date.now() - st.mtimeMs < CLAIM_STALE_MS;
    return { ino: st.ino, mtimeMs: st.mtimeMs, live: fresh && (!(pid > 0) || aliveProcess(pid)) };
  } finally { fs.closeSync(fd); }
}

/**
 * The right to install into `home`, held in `<home>/install.claim` (the pid and a token), so that two windows, or two
 * kinds of VS Code, don't install into one folder at once. The token is written whole to a temporary file only this
 * call names, then linked in: a claim is never seen empty, and one already there is held. A claim that isn't live
 * (judgeClaim) is moved aside, to a name only this call uses, and taken over only when the moved file is the claim
 * judged; another, made since, is put back and this call answers none. A claim this call didn't judge is never deleted.
 * The known limit: where a third's claim stands before another's can be put back, that one stays aside and its holder
 * goes on, so three windows taking one claim over within microseconds can leave two holders.
 * Audio's engine has its own copy of this file.
 * @param {string} home
 * @param {object} [o]
 * @param {number} [o.touchMs]  how often the holder touches the file; a test's seam
 * @returns {{release: Function}|null}  none while another holds it
 */
function claimInstall(home, o = {}) {
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  const file = path.join(home, 'install.claim');
  const token = process.pid + '-' + crypto.randomBytes(6).toString('hex');
  const take = () => {
    const tmp = `${file}.${token}.tmp`;
    fs.writeFileSync(tmp, token, { flag: 'wx', mode: 0o600 });
    try { fs.linkSync(tmp, file); return true; } catch (e) { if (e.code === 'EEXIST') return false; throw e; } finally { try { fs.unlinkSync(tmp); } catch (_) { /* gone */ } }
  };
  if (!take()) {
    const judged = judgeClaim(file);
    if (judged && judged.live) return null;
    if (judged) {
      const aside = `${file}.${token}.old`;
      let moved = true;
      try { fs.renameSync(file, aside); } catch (e) { if (e.code !== 'ENOENT') throw e; moved = false; }   // gone since: none to take over
      if (moved) {
        const st = fs.statSync(aside);
        if (st.ino !== judged.ino || st.mtimeMs !== judged.mtimeMs) {
          // not the claim judged: put back, and its name aside dropped. Where a newer claim stands, it stays aside
          try { fs.linkSync(aside, file); } catch (e) { if (e.code === 'EEXIST') return null; throw e; }
          fs.unlinkSync(aside);
          return null;
        }
        fs.unlinkSync(aside);
      }
    }
    if (!take()) return null;
  }
  const timer = setInterval(() => { const now = new Date(); try { fs.utimesSync(file, now, now); } catch (_) { /* the file is gone */ } }, o.touchMs || CLAIM_TOUCH_MS);
  timer.unref();
  return {
    release() {
      clearInterval(timer);
      try { if (fs.readFileSync(file, 'utf8') === token) fs.unlinkSync(file); } catch (_) { /* gone, or another's */ }
    },
  };
}

class VoiceEngine {
  /**
   * @param {object} o
   * @param {string} o.server         path to voice/server.py
   * @param {string} o.requirements   path to voice/requirements.txt
   * @param {string} [o.home]         where the environment and models live
   * @param {string} [o.oldModels]    an older place's models folder, linked in by install before the download
   * @param {string} [o.model]       a faster-whisper model name
   * @param {'auto'|'cuda'|'cpu'} [o.device]
   * @param {number} [o.idleMs]       stop the server, freeing its memory, after this long unused; 0 keeps it
   * @param {string} [o.python]       the interpreter used to create the environment
   * @param {Function} [o.spawn]      child_process.spawn, replaced in tests
   */
  constructor(o) {
    this.server = o.server; this.requirements = o.requirements;
    this.home = o.home || DEFAULT_HOME;
    this.oldModels = o.oldModels || null;
    this.model = o.model || 'auto';       // auto: the server picks by device, large-v3-turbo on a GPU and small on a CPU
    this.device = o.device || 'auto';
    this.idleMs = o.idleMs === undefined ? 10 * 60000 : Math.max(0, Number(o.idleMs) || 0);
    this.python = o.python || (process.platform === 'win32' ? 'python' : 'python3');
    this.spawn = o.spawn || cp.spawn;
    this.fetch = o.fetch || fetchText;
    this.proc = null; this.ready = null; this.info = null;
    this.pending = new Map(); this.nextId = 1; this.buffer = ''; this.stderr = ''; this.idleTimer = null;
  }

  get venv() { return path.join(this.home, 'venv'); }
  get venvPython() { return process.platform === 'win32' ? path.join(this.venv, 'Scripts', 'python.exe') : path.join(this.venv, 'bin', 'python'); }
  get modelsDir() { return path.join(this.home, 'models'); }
  get markerPath() { return path.join(this.home, 'installed.json'); }

  requirementsHash() { try { return crypto.createHash('sha256').update(fs.readFileSync(this.requirements)).digest('hex').slice(0, 16); } catch (_) { return ''; } }
  marker() { try { return JSON.parse(fs.readFileSync(this.markerPath, 'utf8')) || {}; } catch (_) { return {}; } }

  /** Installed means: the environment exists, it was built from the current requirements, and this model has been fetched. */
  isInstalled() {
    const m = this.marker();
    return fs.existsSync(this.venvPython) && !!m.requirements && m.requirements === this.requirementsHash() && Array.isArray(m.models) && m.models.includes(this.model);
  }
  status() { return { installed: this.isInstalled(), running: !!this.proc, model: this.model, device: this.info ? this.info.device : null, home: this.home }; }

  run(cmd, args, onLine) {
    return new Promise((resolve, reject) => {
      let out = '', err = '';
      let p;
      try { p = this.spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], env: Object.assign({}, process.env, { PYTHONUNBUFFERED: '1', PIP_DISABLE_PIP_VERSION_CHECK: '1' }) }); }
      catch (e) { reject(new Error(`could not run ${cmd}: ${e.message}`)); return; }
      p.stdout.on('data', (d) => { out += d; if (onLine) for (const l of String(d).split('\n')) if (l.trim()) onLine(l.trim()); });
      p.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
      p.on('error', (e) => reject(new Error(e.code === 'ENOENT' ? `${cmd} was not found. Install Python 3.9 or newer, or set agents.voice.python.` : `could not run ${cmd}: ${e.message}`)));
      p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error((err.trim().split('\n').slice(-3).join(' ') || `${cmd} exited with ${code}`).slice(0, 600)))));
    });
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
      throw new Error(`pip could not be installed into the voice environment (${e.message}). Install python3-venv, or set agents.voice.python to a Python that has pip.`);
    } finally { try { fs.unlinkSync(script); } catch (_) { /* never written */ } }
  }

  /**
   * One-time setup. Safe to run again: each step is skipped or is quick when its work is already done. One run at a time
   * in this engine (a second ask gets the run in progress), and one at a time in the folder, whichever window or kind of
   * VS Code asks (claimInstall): while another holds it, this changes nothing and rejects with `busy` set.
   */
  install(onStep = () => {}) {
    if (!this.installing) this.installing = this._install(onStep).finally(() => { this.installing = null; });
    return this.installing;
  }
  async _install(onStep) {
    const claim = claimInstall(this.home);
    if (!claim) throw Object.assign(new Error('another window is setting up voice input'), { busy: true });
    try { return await this._setUp(onStep); } finally { claim.release(); }
  }
  async _setUp(onStep) {
    fs.mkdirSync(this.modelsDir, { recursive: true });
    linkModels(this.oldModels, this.modelsDir);
    if (!fs.existsSync(this.venvPython)) {
      onStep('Creating a private Python environment', 5);
      // Debian and Ubuntu ship python3 without ensurepip until python3-venv is installed: venv then lays the
      // environment out and exits 1. Take it without pip; pip is brought in below.
      try { await this.run(this.python, ['-m', 'venv', this.venv]); }
      catch (e) { if (!/ensurepip/.test(e.message)) throw e; await this.run(this.python, ['-m', 'venv', '--without-pip', this.venv]); }
    }
    onStep('Installing the speech-to-text runtime', 15);
    if (!(await this.hasPip())) await this.bootstrapPip();
    await this.run(this.venvPython, ['-m', 'pip', 'install', '--quiet', '--upgrade', 'pip']);
    await this.run(this.venvPython, ['-m', 'pip', 'install', '--quiet', '-r', this.requirements]);
    onStep(`Fetching the ${this.model === 'auto' ? '' : this.model + ' '}model and checking it runs`, 60);
    let ready = null;
    await this.run(this.venvPython, [this.server, '--model', this.model, '--device', this.device, '--models-dir', this.modelsDir, '--download-only'], (line) => { try { const j = JSON.parse(line); if ('ready' in j) ready = j; } catch (_) { /* a log line */ } });
    if (!ready || !ready.ready) throw new Error('the model could not be loaded: ' + ((ready && ready.error) || 'no answer from the server'));
    const m = this.marker();
    const models = Array.isArray(m.models) && m.requirements === this.requirementsHash() ? m.models : [];
    fs.writeFileSync(this.markerPath, JSON.stringify({ requirements: this.requirementsHash(), models: [...new Set([...models, this.model])], resolved: ready.model, device: ready.device, at: new Date().toISOString() }, null, 2) + '\n');
    onStep('Ready', 100);
    return ready;
  }

  /** Start the server if it is not running. Resolves with what it reports: the device it runs on, and the model. */
  start() {
    if (this.ready) return this.ready;
    this.ready = new Promise((resolve, reject) => {
      let settled = false;
      const fail = (e) => { if (!settled) { settled = true; reject(e); } this._gone(e); };
      let p;
      try { p = this.spawn(this.venvPython, [this.server, '--model', this.model, '--device', this.device, '--models-dir', this.modelsDir], { stdio: ['pipe', 'pipe', 'pipe'], env: Object.assign({}, process.env, { PYTHONUNBUFFERED: '1' }) }); }
      catch (e) { fail(new Error('could not start the speech-to-text server: ' + e.message)); return; }
      this.proc = p; this.buffer = ''; this.stderr = '';
      const timer = setTimeout(() => fail(new Error('the speech-to-text server did not start in time')), START_TIMEOUT_MS); if (timer.unref) timer.unref();
      p.stdout.on('data', (d) => {
        this.buffer += d;
        let i;
        while ((i = this.buffer.indexOf('\n')) >= 0) {
          const line = this.buffer.slice(0, i).trim(); this.buffer = this.buffer.slice(i + 1);
          if (!line) continue;
          let j; try { j = JSON.parse(line); } catch (_) { continue; }
          if ('ready' in j) { clearTimeout(timer); if (j.ready) { this.info = j; settled = true; this._touch(); resolve(j); } else fail(new Error('the speech-to-text server could not load the model: ' + j.error)); continue; }
          const w = this.pending.get(j.id);
          if (w) { this.pending.delete(j.id); clearTimeout(w.timer); if (j.ok) w.resolve(j); else w.reject(new Error(j.error || 'transcription failed')); }
        }
      });
      p.stderr.on('data', (d) => { this.stderr = (this.stderr + d).slice(-2000); });
      p.on('error', (e) => { clearTimeout(timer); if (this.proc !== p && this.proc !== null) return; fail(new Error(e.code === 'ENOENT' ? 'voice input is not set up on this machine' : e.message)); });
      p.on('close', (code) => { clearTimeout(timer); if (this.proc !== p) return; fail(new Error('the speech-to-text server stopped' + (code ? ` (exit ${code})` : '') + (this.stderr.trim() ? ': ' + this.stderr.trim().split('\n').pop().slice(0, 300) : ''))); });
    });
    this.ready.catch(() => {});      // a failed start is reported to whoever asked; it must not also be an unhandled rejection
    return this.ready;
  }

  /** Forget the server and fail whatever was waiting on it. It is killed too, unless it has been asked to leave by itself. */
  _gone(err, leaving) {
    if (this.proc && !leaving) { try { this.proc.kill(); } catch (_) { /* already gone */ } }
    this.proc = null; this.ready = null; this.info = null;
    clearTimeout(this.idleTimer);
    for (const w of this.pending.values()) { clearTimeout(w.timer); w.reject(err); }
    this.pending.clear();
  }
  _touch() {
    clearTimeout(this.idleTimer);
    if (!this.idleMs) return;
    this.idleTimer = setTimeout(() => { if (!this.pending.size) this.stop(); else this._touch(); }, this.idleMs);
    if (this.idleTimer.unref) this.idleTimer.unref();
  }

  /**
   * @param {object} a  { pcm: base64 of 16-bit mono PCM, sampleRate, language?, prompt? }
   * @returns {Promise<{text: string, language: string, seconds: number, took_ms: number}>}
   */
  async transcribe(a) {
    await this.start();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('transcription took too long')); }, REQUEST_TIMEOUT_MS); if (timer.unref) timer.unref();
      this.pending.set(id, { resolve: (j) => { this._touch(); resolve({ text: j.text || '', language: j.language || '', seconds: j.seconds || 0, took_ms: j.took_ms || 0, device: this.info ? this.info.device : '' }); }, reject, timer });
      try { this.proc.stdin.write(JSON.stringify({ id, op: 'transcribe', pcm: a.pcm, sample_rate: a.sampleRate || 16000, language: a.language || null, prompt: a.prompt || null }) + '\n'); }
      catch (e) { this.pending.delete(id); clearTimeout(timer); reject(new Error('the speech-to-text server is not accepting audio: ' + e.message)); }
    });
  }

  /** Stop the server and free its memory. The next dictation starts it again. */
  stop() {
    const p = this.proc; if (!p) return;
    try { p.stdin.write(JSON.stringify({ op: 'quit' }) + '\n'); p.stdin.end(); } catch (_) { /* pipe closed */ }
    // asked first, so it can finish cleanly; forced only if it has not gone after a few seconds
    const t = setTimeout(() => { try { p.kill(); } catch (_) { /* gone */ } }, 3000); if (t.unref) t.unref();
    p.once('close', () => clearTimeout(t));
    this._gone(new Error('the speech-to-text server was stopped'), true);
  }
}

module.exports = { VoiceEngine, DEFAULT_HOME, fetchText, linkModels, claimInstall, CLAIM_TOUCH_MS, CLAIM_STALE_MS };
