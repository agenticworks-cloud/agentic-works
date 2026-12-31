'use strict';
// Dictation. Recording happens on the machine the user is sitting at, in the Agentic Works Audio extension.
// Speech-to-text happens either here, with the workspace, or there, in Agentic Works Audio, which carries the same
// engine: under Remote-SSH those are two machines, and what crosses between them, over VS Code's own connection, is the
// audio in the first case and only the text in the second. agents.voice.runOn chooses; auto means "where the GPU is".
const vscode = require('vscode');
const os = require('os');
const path = require('path');
const { VoiceEngine } = require('./voice');
const { oldModels } = require('./oldInstalls');

const TICK_MS = 120;
const AUDIO_API = 2;             // what this perch was written against; 1 still records, but cannot transcribe there
// Agentic Works Audio's commands, and those of Perch Audio, the extension it replaces, on a computer not moved over yet
// (note 260). Agentic Works Audio answers Perch Audio's too, while Perch Audio isn't installed
const NEW = '_agenticWorks.audio.';
const OLD = '_perch.audio.';
// Agentic Works Audio's id, which bringIn installs where only Perch Audio answers, and how long after the window starts
// it asks (note 260)
const NEW_ID = 'agenticworks.agentic-works-audio';
const BRING_IN_DELAY_MS = 20000;
const NO_COMPANION = 'Agentic Works Audio is not installed on this computer. It records from your microphone, so it has to be installed where you are sitting, even when the workspace is remote. It comes with Agentic Works from the Marketplace; if it was removed, install Agentic Works Audio (agenticworks.agentic-works-audio) from the Extensions view on this computer. From a checkout of Agentic Works: make install-audio in parts/agents, then reload the window.';

/** A call's outcome as the companion's callers have always had it: what it answered, or why there is no answer. */
const answerOf = (r) => (!r.found ? { ok: false, code: 'no-companion', error: NO_COMPANION } : 'error' in r ? { ok: false, code: 'failed', error: r.error } : r.value);

class VoiceHost {
  /**
   * @param {object} o
   * @param {string} o.root                                   the extension's directory
   * @param {(sid: string, ev: object) => void} o.send        an event for the page showing that session
   * @param {(sid: string, text: string) => void} o.deliver   text for that session's message box
   * @param {(line: string) => void} [o.log]                  a line for the output channel
   */
  constructor(o) {
    this.root = o.root; this.send = o.send; this.deliver = o.deliver; this.log = o.log || (() => {});
    this.engine = null; this.engineKey = '';
    this.now = null;           // { sid, id, via, phase, timer, device, maxSeconds }: via, the prefix that started it
    this.asked = new Map();    // the dictation another window has asked for, by its page's key, the `sid` of `now`: { onMore, words, done } (dictate)
    this.busy = false;         // a start or stop is in flight
    this.via = null;           // the prefix that last answered, NEW or OLD, asked first; null while none has
    this.bringInTimer = null;  // bringInLater's, until it fires
    this.bringInDone = false;  // bringIn has run in this window
  }

  cfg(k) { return vscode.workspace.getConfiguration('agents').get('voice.' + k); }

  /**
   * The language to dictate in, or null for Whisper to detect it. VS Code 1.148 registers agents.voice.language itself,
   * for its own voice mode, before this extension can, so its default, auto, is what is read here: auto, as an empty
   * value, means detect (Whisper has no language called auto, and fails on it).
   */
  language() { const l = String(this.cfg('language') || '').trim(); return l && l.toLowerCase() !== 'auto' ? l : null; }

  /** The engine's settings: for the engine here, and sent along to the one in Agentic Works Audio. */
  engineOpts() { return { model: this.cfg('model') || 'auto', device: this.cfg('device') || 'auto', python: this.cfg('python') || undefined, idleMs: Math.max(0, Number(this.cfg('idleMinutes') === undefined || this.cfg('idleMinutes') === '' ? 10 : this.cfg('idleMinutes')) || 0) * 60000 }; }

  /** One engine per combination of settings; changing the model or device replaces it. */
  getEngine() {
    const o = this.engineOpts();
    const key = JSON.stringify(o);
    if (!this.engine || this.engineKey !== key) {
      if (this.engine) this.engine.stop();
      this.engine = new VoiceEngine(Object.assign({ server: path.join(this.root, 'voice', 'server.py'), requirements: path.join(this.root, 'voice', 'requirements.txt'), oldModels: oldModels('voice') }, o));
      this.engineKey = key;
    }
    return this.engine;
  }

  /**
   * One command of a companion's, by its prefix: found, with what it answered (value) or why it failed (error), or not
   * found, as VS Code says of a command that no extension has registered.
   * @returns {Promise<{found: boolean, value?: any, error?: string}>}
   */
  async call(prefix, cmd, ...args) {
    try { return { found: true, value: await vscode.commands.executeCommand(prefix + cmd, ...args) }; }
    catch (e) { return /not found/i.test(String(e && e.message)) ? { found: false } : { found: true, error: String((e && e.message) || e) }; }
  }

  /**
   * What the companion answers: Agentic Works Audio, or Perch Audio where the new one's command isn't found. The one
   * that answered last is asked first; one no longer found is forgotten, and the others asked. Neither: no companion.
   */
  async audio(cmd, ...args) { return (await this.reach(cmd, ...args)).answer; }

  /**
   * audio()'s answer, and the prefix it came from (null with neither). start keeps that one for the recording's calls,
   * rather than this.via, which another call may change meanwhile.
   */
  async reach(cmd, ...args) {
    for (const via of this.via ? [this.via, ...[NEW, OLD].filter((p) => p !== this.via)] : [NEW, OLD]) {
      const r = await this.call(via, cmd, ...args);
      if (r.found) { this.via = via; return { via, answer: answerOf(r) }; }
      if (this.via === via) this.via = null;
    }
    return { via: null, answer: answerOf({ found: false }) };
  }

  /** audio(), of the one companion with that prefix only: a recording's calls all go to the one that started it. */
  async audioOn(via, cmd, ...args) { return answerOf(await this.call(via, cmd, ...args)); }

  /**
   * Agentic Works Audio, where only Perch Audio answers: installed, as Agentic Works' extension pack would have, then
   * asked again, which starts it, and it replaces Perch Audio; dictation uses Perch Audio meanwhile (note 260). One
   * answers when its command is found, whatever it answers: no microphone is still an answer. Once in each window, and
   * nothing is kept: an install that fails is tried again in the next. this.via keeps the one that answered last.
   * @returns {Promise<'new'|'neither'|'installed'|'not-yet'|'install-failed'|'done'>} 'new' (the new one answers) and
   *   'neither': nothing to do; 'installed': it answers now; 'not-yet': only after a reload; 'install-failed': it could
   *   not be installed; 'done': this already ran in this window
   */
  async bringIn() {
    if (this.bringInDone) return 'done';
    this.bringInDone = true;
    if ((await this.call(NEW, 'available')).found) { this.via = NEW; return 'new'; }
    if (!(await this.call(OLD, 'available')).found) return 'neither';
    this.via = OLD;
    try { await vscode.commands.executeCommand('workbench.extensions.installExtension', NEW_ID); }
    catch (e) { this.log(`dictation: Agentic Works Audio could not be installed: ${(e && e.message) || e}; tried again in the next window`); return 'install-failed'; }
    if (!(await this.call(NEW, 'available')).found) { this.log('dictation: Agentic Works Audio installed; it answers after a reload, Perch Audio until then'); return 'not-yet'; }
    this.via = NEW;
    this.log('dictation: Agentic Works Audio installed; it replaces Perch Audio');
    return 'installed';
  }

  /** bringIn, ms from now: a while after the window starts. What it throws is logged, and goes no further. */
  bringInLater(ms = BRING_IN_DELAY_MS) {
    clearTimeout(this.bringInTimer);
    this.bringInTimer = setTimeout(() => {
      this.bringInTimer = null;
      this.bringIn().catch((e) => this.log(`dictation: bringing in Agentic Works Audio failed: ${(e && e.message) || e}`));
    }, ms);
    if (this.bringInTimer.unref) this.bringInTimer.unref();
  }

  /** An event of a dictation, for the page that speaks: a chat's own, or the one of another window that asked. */
  tell(sid, ev) { const a = this.asked.get(sid); if (a) a.onMore(ev); else this.send(sid, ev); }
  phase(sid, phase, extra) { this.tell(sid, Object.assign({ kind: 'voice', phase }, extra)); }
  fail(sid, text) { this.phase(sid, 'idle'); this.tell(sid, { kind: 'error', text: 'Voice input: ' + text }); }
  /** What a page should show for this session right now; sent again when a page is rebuilt. */
  resend(sid) { if (this.now && this.now.sid === sid) this.phase(sid, this.now.phase, { device: this.now.device, maxSeconds: this.now.maxSeconds }); }

  /**
   * Where the words are worked out for a recording: 'local', in Agentic Works Audio on the computer the user sits at,
   * or 'remote', here. With no remote the two are one machine and the engine here is used. auto takes the local machine
   * when it has an NVIDIA GPU, so a laptop with one keeps its own audio and a CPU-only remote is spared the work.
   * @param {object} a  what the companion's available answered
   * @returns {Promise<{where: 'local'|'remote', status?: object, error?: string}>}
   */
  async where(a) {
    const want = this.cfg('runOn') || 'auto';
    if (!vscode.env.remoteName || want === 'remote') return { where: 'remote' };
    const tooOld = 'Agentic Works Audio on this computer is too old to transcribe there. Update it, or set agents.voice.runOn to remote.';
    if (!(a.api >= 2)) return want === 'local' ? { where: 'local', error: tooOld } : { where: 'remote' };
    const st = await this.audio('engine', this.engineOpts());
    if (!st || !st.ok) return want === 'local' ? { where: 'local', error: (st && st.error) || tooOld } : { where: 'remote' };
    return want === 'local' || st.gpu ? { where: 'local', status: st } : { where: 'remote' };
  }

  /** The one-time setup, with the user's agreement. It says which machine it installs on, which matters when remote. */
  async setup(ask = true) {
    const e = this.getEngine();
    if (e.isInstalled()) return true;
    const where = vscode.env.remoteName ? `${os.hostname()}, the remote machine` : 'this machine';
    // an install already runs here (the one without asking, after the move to the new folder, or an earlier ask): wait
    // for it, under the same progress, rather than ask again; install() hands back the run in progress
    if (ask && !e.installing) {
      const pick = await vscode.window.showInformationMessage(`Set up voice input on ${where}?`, { modal: true, detail: `This installs Whisper into a private Python environment and fetches ${e.model === 'auto' ? 'a model sized for the machine (large-v3-turbo with a GPU, small without)' : `the ${e.model} model`}, up to 4 GB in all, under ${e.home}. Nothing is installed system-wide, and nothing you say leaves ${vscode.env.remoteName ? 'your machines' : 'this machine'}.` }, 'Set Up');
      if (pick !== 'Set Up') return false;
    }
    try {
      await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Perch voice input', cancellable: false }, async (progress) => {
        let last = 0;
        await e.install((message, pct) => { progress.report({ message, increment: Math.max(0, pct - last) }); last = pct; });
      });
      return true;
    } catch (err) { vscode.window.showErrorMessage('Perch: voice input could not be set up. ' + err.message); return false; }
  }

  /**
   * The same, on the computer the user sits at, done by Agentic Works Audio. The question is asked here; the progress
   * shows there.
   */
  async setupLocal(st, ask = true) {
    if (st.installed) return true;
    const e = this.engineOpts();
    if (ask) {
      const pick = await vscode.window.showInformationMessage(`Set up voice input on this computer, ${st.host}?`, { modal: true, detail: `This installs Whisper into a private Python environment on the computer you sit at, not on the remote, and fetches ${e.model === 'auto' ? 'a model sized for it (large-v3-turbo with a GPU, small without)' : `the ${e.model} model`}, up to 4 GB in all, under ${st.home}. Nothing is installed system-wide, and nothing you say leaves your machines.` }, 'Set Up');
      if (pick !== 'Set Up') return false;
    }
    const r = await this.audio('setup', e);
    if (r && r.ok) return true;
    vscode.window.showErrorMessage('Perch: voice input could not be set up on this computer. ' + ((r && r.error) || 'Agentic Works Audio gave no answer.'));
    return false;
  }

  /** Set up wherever dictation would run, for the command. 'already' when nothing needed doing, 'ready' when set up now, false otherwise. */
  async prepare(ask = true) {
    const a = await this.audio('available');
    if (!a || !a.ok) { vscode.window.showErrorMessage('Perch: ' + ((a && a.error) || 'the microphone is not available.')); return false; }
    const w = await this.where(a);
    if (w.error) { vscode.window.showErrorMessage('Perch: ' + w.error); return false; }
    if (w.where === 'local' ? w.status.installed : this.getEngine().isInstalled()) return 'already';
    return (w.where === 'local' ? await this.setupLocal(w.status, ask) : await this.setup(ask)) ? 'ready' : false;
  }

  /** Free the model's memory, wherever it is loaded. */
  unload() { if (this.engine) this.engine.stop(); return this.audio('unload'); }

  /**
   * Dictation for a page of another window (note 225), by its key: he sits at this one, and speaks there. Its button
   * does what a chat's own does here: `what` is 'start', 'stop' or 'cancel'. A start's answer is the words, undefined
   * when none came of it; `onMore` is told meanwhile what the chat's own page would be. Pressed once more, it stops,
   * and the words are the first press's.
   */
  async dictate(what, key, onMore) {
    if (what === 'stop') { await this.stop(key); return undefined; }
    if (what === 'cancel') { await this.closed(key); return undefined; }
    if (this.asked.has(key)) { await this.start(key); return undefined; }
    const words = new Promise((done) => { this.asked.set(key, { onMore, words: undefined, done }); });
    try { await this.start(key); } finally { if (!this.now || this.now.sid !== key) this.over(key); }   // it didn't begin
    return words;
  }
  /** That dictation has ended, however it did: its window gets the words there are. */
  over(key) {
    const a = this.asked.get(key);
    this.asked.delete(key);
    if (a) a.done(a.words);
  }

  async start(sid) {
    if (this.busy) return;
    if (this.now) { if (this.now.sid === sid && this.now.phase === 'recording') return this.stop(sid); this.tell(sid, { kind: 'error', text: 'Voice input: another tab is dictating.' }); return; }
    const asked = this.asked.get(sid);
    this.busy = true;
    try {
      this.phase(sid, 'starting');
      const a = await this.audio('available');
      if (!a || !a.ok) { this.fail(sid, (a && a.error) || 'the microphone is not available.'); return; }
      if (!(a.api >= 1 && a.api <= AUDIO_API)) { this.fail(sid, 'Agentic Works Audio is a newer version than Agentic Works. Update Agentic Works.'); return; }
      const w = await this.where(a);
      if (w.error) { this.fail(sid, w.error); return; }
      if (!(w.where === 'local' ? await this.setupLocal(w.status) : await this.setup())) { this.phase(sid, 'idle'); return; }
      const { via, answer: s } = await this.reach('start');
      if (!s || !s.ok) { this.fail(sid, (s && s.error) || 'recording could not start.'); return; }
      if (this.asked.get(sid) !== asked) { this.audioOn(via, 'cancel', s.id); return; }   // the other window's tab has closed meanwhile (closed)
      // load the model while the user is speaking
      if (w.where === 'local') this.audioOn(via, 'warm', this.engineOpts()); else this.getEngine().start().catch(() => {});
      this.now = { sid, id: s.id, via, phase: 'recording', where: w.where, device: s.device, maxSeconds: s.maxSeconds, warned: false };
      this.phase(sid, 'recording', { level: 0, seconds: 0, device: s.device, maxSeconds: s.maxSeconds });
      this.now.timer = setInterval(() => this.tick(), TICK_MS); if (this.now.timer.unref) this.now.timer.unref();
    } finally { this.busy = false; }
  }

  async tick() {
    const n = this.now; if (!n || n.phase !== 'recording' || n.ticking) return;
    n.ticking = true;
    try {
      const l = await this.audioOn(n.via, 'level', n.id);
      if (this.now !== n || n.phase !== 'recording') return;
      if (!l || !l.ok) { await this.cancel('the recording was lost: ' + ((l && l.error) || 'no answer from Agentic Works Audio')); return; }
      if (l.ended) { await this.stop(n.sid); return; }
      this.phase(n.sid, 'recording', { level: l.level, seconds: l.seconds, device: n.device, maxSeconds: n.maxSeconds, silent: !!l.silent });
    } finally { n.ticking = false; }
  }

  async stop(sid) {
    const n = this.now; if (!n || n.sid !== sid || n.phase !== 'recording' || this.busy) return;
    this.busy = true;
    try {
      clearInterval(n.timer); n.phase = 'transcribing';
      this.phase(sid, 'transcribing', { device: n.device, where: n.where });
      const words = { language: this.language(), prompt: this.cfg('vocabulary') || null };
      // local: Agentic Works Audio stops the recording and answers with the text. remote: it answers with the audio,
      // transcribed here.
      const r = n.where === 'local' ? await this.audioOn(n.via, 'transcribe', n.id, Object.assign({ engine: this.engineOpts() }, words)) : await this.audioOn(n.via, 'stop', n.id);
      if (!r || !r.ok) { this.fail(sid, (r && r.error) || 'the recording could not be collected.'); return; }
      if (r.silent) { this.fail(sid, `nothing was heard from "${r.device}". It may be muted, or the wrong input. Choose another with Agentic Works Audio: Choose Microphone.`); return; }
      if (r.seconds < 0.3) { this.phase(sid, 'idle'); return; }
      let out = r;
      if (n.where !== 'local') {
        try { out = await this.getEngine().transcribe(Object.assign({ pcm: r.pcm, sampleRate: r.sampleRate }, words)); }
        catch (e) { this.fail(sid, e.message); return; }
      }
      this.phase(sid, 'idle');
      const text = String(out.text || '').trim(), asked = this.asked.get(sid);
      if (!text) { this.tell(sid, { kind: 'note', text: 'Voice input heard no words.' }); return; }
      if (asked) asked.words = text + ' '; else this.deliver(sid, text + ' ');
      if (r.ended === 'max') this.tell(sid, { kind: 'note', text: `Dictation stopped at the ${n.maxSeconds} second limit. Set perchAudio.maxSeconds to change it.` });
    } finally { if (this.now === n) this.now = null; this.busy = false; this.over(sid); }
  }

  /** Drop the recording. Nothing is transcribed. */
  async cancel(why) {
    const n = this.now; if (!n) return;
    this.now = null; clearInterval(n.timer);
    if (n.phase === 'recording') await this.audioOn(n.via, 'cancel', n.id);
    if (why) this.fail(n.sid, why); else this.phase(n.sid, 'idle');
    this.over(n.sid);
  }
  /** A tab that closes takes its dictation with it; that of another window's chat also one only beginning (start). */
  closed(sid) {
    if (this.now && this.now.sid === sid) return this.cancel();
    if (this.asked.has(sid)) { this.phase(sid, 'idle'); this.over(sid); }
    return undefined;
  }

  // bringInLater's timer goes with the window; a bringIn already going finishes
  dispose() { clearTimeout(this.bringInTimer); this.bringInTimer = null; if (this.now) { clearInterval(this.now.timer); this.audioOn(this.now.via, 'cancel', this.now.id); this.now = null; } if (this.engine) this.engine.stop(); }
}

module.exports = { VoiceHost, NO_COMPANION, NEW, OLD, NEW_ID, BRING_IN_DELAY_MS };
