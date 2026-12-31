'use strict';
// Agentic Works Audio: microphone capture for Agentic Works dictation.
//
// This extension runs on the UI side, the machine you are sitting at, whatever the workspace is. Agentic Works itself
// runs with the workspace, which under Remote-SSH is another machine with no access to your microphone. Agentic Works
// asks this extension to record, through the commands below. The speech-to-text can happen here too (engine.js, the
// same engine Agentic Works has, copied in at build time): when this computer has a GPU and the workspace machine does
// not, only the text crosses. Nothing here reads workspace files, and audio is held in memory only while a recording
// is in progress.
const vscode = require('vscode');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { createNotifier } = require('./notifier');
const { createDesk } = require('./remind');
const { Recorder, pickDevice, probeInputs, bluetoothHeadsets, isMonitor } = require('./recorder');

const API = 2;                       // 2: can transcribe here (engine, setup, warm, transcribe, unload)
let lib = null, libError = null, active = null;
let exec = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] });
let Engine = null, engineError = null, engine = null, engineKey = '', gpu = null;

function engineClass() {
  if (Engine || engineError) return Engine;
  try { Engine = require('./engine').VoiceEngine; } catch (e) { engineError = String((e && e.message) || e); }
  return Engine;
}
/** Whether this computer has an NVIDIA GPU, which is what makes transcribing here worth it. Asked once. */
function hasGpu() {
  if (gpu !== null) return gpu;
  try { gpu = /\bGPU \d/.test(exec('nvidia-smi', ['-L'])); } catch (_) { gpu = false; }
  return gpu;
}
const NO_ENGINE = 'This Agentic Works Audio cannot transcribe: its speech-to-text engine is missing. Reinstall it from the Marketplace, or set agents.voice.runOn to remote.';
/** One engine per combination of settings, as Agentic Works keeps its own; the settings arrive with each request. */
function getEngine(o) {
  const E = engineClass(); if (!E) return null;
  o = o || {};
  const opts = { model: o.model || 'auto', device: o.device || 'auto', python: o.python || undefined, idleMs: o.idleMs === undefined ? 10 * 60000 : o.idleMs };
  const key = JSON.stringify(opts);
  if (!engine || engineKey !== key) {
    if (engine) engine.stop();
    engine = new E(Object.assign({ server: path.join(__dirname, '..', 'voice', 'server.py'), requirements: path.join(__dirname, '..', 'voice', 'requirements.txt') }, opts));
    engineKey = key;
  }
  return engine;
}
function engineStatus(o) {
  const e = getEngine(o); if (!e) return fail(NO_ENGINE, 'no-engine');
  return { ok: true, installed: e.isInstalled(), gpu: hasGpu(), home: e.home, host: os.hostname() };
}
/** The one-time setup on this computer. Agentic Works asks the user first; the progress shows here, in the same window. */
async function setup(o) {
  const e = getEngine(o); if (!e) return fail(NO_ENGINE, 'no-engine');
  if (e.isInstalled()) return { ok: true };
  try {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Agentic Works voice input', cancellable: false }, async (progress) => {
      let last = 0;
      await e.install((message, pct) => { progress.report({ message, increment: Math.max(0, pct - last) }); last = pct; });
    });
    return { ok: true };
  } catch (err) { return fail(err.message, 'setup-failed'); }
}
/** Load the model now, while the user is still speaking. */
function warm(o) { const e = getEngine(o); if (e) e.start().catch(() => {}); return { ok: !!e }; }
/** Stop the recording and turn it into text here. What comes back is the text, not the audio. */
async function transcribe(id, o) {
  o = o || {};
  const r = await stop(id); if (!r.ok) return r;
  const meta = { seconds: r.seconds, silent: r.silent, device: r.device, ended: r.ended };
  if (r.silent || r.seconds < 0.3) return Object.assign({ ok: true, text: '' }, meta);
  const e = getEngine(o.engine); if (!e) return fail(NO_ENGINE, 'no-engine');
  try {
    const out = await e.transcribe({ pcm: r.pcm, sampleRate: r.sampleRate, language: o.language || null, prompt: o.prompt || null });
    if (cfg('saveRecordings')) { try { require('fs').appendFileSync(require('path').join(cfg('saveRecordings'), 'transcripts.log'), `${new Date().toISOString()} ${r.device} ${r.seconds}s -> ${JSON.stringify(out.text || '')}\n`); } catch (_) { /* a diagnostic only */ } }
    return Object.assign({ ok: true, text: String(out.text || ''), language: out.language, took_ms: out.took_ms }, meta);
  } catch (err) { return fail(err.message, 'transcribe-failed'); }
}
function unload() { if (engine) engine.stop(); return { ok: true }; }

function library() {
  if (lib || libError) return lib;
  try { lib = require('@picovoice/pvrecorder-node').PvRecorder; } catch (e) { libError = String((e && e.message) || e); }
  return lib;
}
const cfg = (k) => vscode.workspace.getConfiguration('perchAudio').get(k);
const fail = (error, code) => ({ ok: false, error, code });

function available() {
  const L = library();
  if (!L) return Object.assign(fail('The recorder could not be loaded on this machine: ' + libError, 'no-library'), { api: API });
  let devices;
  try { devices = L.getAvailableDevices(); } catch (e) { return Object.assign(fail('Could not list microphones: ' + e.message, 'no-devices'), { api: API }); }
  const states = probeInputs(exec);
  // a Bluetooth headset whose microphone is not exposed yet (high-fidelity profile) is offered under the name it has once it is
  const headsets = bluetoothHeadsets(exec);
  for (const h of headsets) if (!devices.includes(h.name)) { devices = devices.concat(h.name); states[h.name] = 'headset'; }
  const inputs = devices.filter((d) => !isMonitor(d));
  if (!inputs.length) return Object.assign(fail('No microphone was found on this computer.', 'no-microphone'), { api: API, devices, states });
  const wanted = cfg('device'), chosen = wanted && devices.find((d) => d.trim().toLowerCase() === String(wanted).trim().toLowerCase());
  // a device chosen on purpose is used as it is; otherwise an input with nothing plugged into it is not a microphone
  if (!chosen && inputs.every((d) => states[d] === 'unplugged')) {
    return Object.assign(fail('No microphone is connected to this computer: nothing is plugged into ' + (inputs.length === 1 ? 'its audio input' : 'any of its audio inputs') + '. Plug in a microphone or a headset, or dictate from a computer that has one, connected to this workspace over Remote-SSH with Agentic Works Audio installed there.', 'no-microphone'), { api: API, devices, states });
  }
  const pick = pickDevice(devices, wanted, states);
  return { ok: true, api: API, devices, states, device: pick.name, busy: !!active, headsets };
}

/** Put a headset back in the profile it had before the recording; the sound server may have done so already. */
function restoreProfile(restore) { if (!restore) return; try { exec('pactl', ['set-card-profile', restore.card, restore.profile]); } catch (_) { /* nothing to do about it */ } }

async function start() {
  const a = available();
  if (!a.ok) return a;
  if (active) return fail('A recording is already in progress.', 'busy');
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  // a Bluetooth headset records in its headset profile: switch to it, wait for the microphone to appear, switch back after
  const h = (a.headsets || []).find((x) => x.name === a.device);
  let restore = null;
  if (h && !h.inHeadsetMode) {
    try { exec('pactl', ['set-card-profile', h.card, h.headset]); } catch (e) { return fail(`Could not switch ${h.name} to headset mode: ${(e && e.message) || e}`, 'capture-failed'); }
    restore = { card: h.card, profile: h.active };
    const L = library(), t0 = Date.now();
    for (;;) { let list = []; try { list = L.getAvailableDevices(); } catch (_) { /* asked again below */ } if (list.includes(h.name) || Date.now() - t0 > 4000) break; await new Promise((r) => setTimeout(r, 100)); }
  }
  const rec = new Recorder({ PvRecorder: library(), device: h ? h.name : cfg('device'), maxSeconds: cfg('maxSeconds'), states: a.states });
  try { const s = rec.start(); active = { id, rec, restore }; return Object.assign({ ok: true, id, maxSeconds: rec.maxSeconds }, s); }
  catch (e) { restoreProfile(restore); return fail('Could not open the microphone: ' + ((e && e.message) || e) + '. Your system may be asking for microphone permission, or another program may be holding the device.', 'capture-failed'); }
}

const mine = (id) => (active && active.id === id ? active : null);
function level(id) { const a = mine(id); return a ? Object.assign({ ok: true }, a.rec.level()) : fail('No such recording.', 'unknown'); }
async function stop(id) {
  const a = mine(id); if (!a) return fail('No such recording.', 'unknown');
  active = null;
  const r = await a.rec.stop();
  restoreProfile(a.restore);
  saveRecording(r);
  return { ok: true, pcm: r.pcm.toString('base64'), sampleRate: r.sampleRate, seconds: r.seconds, silent: r.peak === 0, device: r.device, ended: r.ended, error: r.error };
}
/** A diagnostic: with perchAudio.saveRecordings naming a directory, each recording is written there as a WAV, named by time and device. */
function saveRecording(r) {
  const dir = cfg('saveRecordings'); if (!dir || !r || !r.pcm) return null;
  try {
    const fs = require('fs'); const path = require('path');
    fs.mkdirSync(dir, { recursive: true });
    const h = Buffer.alloc(44), n = r.pcm.length, rate = r.sampleRate || 16000;
    h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n, 40);
    const file = path.join(dir, `agentic-works-${new Date().toISOString().replace(/[:.]/g, '-')}-${String(r.device || 'mic').replace(/[^\w.-]+/g, '_')}.wav`);
    fs.writeFileSync(file, Buffer.concat([h, r.pcm]));
    return file;
  } catch (_) { return null; }
}
async function cancel(id) { const a = id === undefined ? active : mine(id); if (!a) return { ok: true }; active = null; await a.rec.cancel(); restoreProfile(a.restore); return { ok: true }; }

async function chooseDevice() {
  const a = available();
  if (!a.devices) { vscode.window.showErrorMessage('Agentic Works Audio: ' + a.error); return; }
  const now = cfg('device') || '';
  const st = a.states || {};
  const same = (d) => d.trim().toLowerCase() === String(now).trim().toLowerCase();   // as the setting is matched when recording
  const items = [{ label: 'First microphone found', description: now ? '' : 'current', value: '' },
    ...a.devices.filter((d) => !isMonitor(d)).map((d) => ({ label: d, description: [st[d] === 'unplugged' ? 'nothing plugged in' : st[d] === 'available' ? 'connected' : st[d] === 'headset' ? 'Bluetooth headset, in headset mode while recording' : '', same(d) ? 'current' : ''].filter(Boolean).join(' · '), value: d })),
    ...a.devices.filter(isMonitor).map((d) => ({ label: d, description: 'records what the speakers play, not the room' + (same(d) ? ' · current' : ''), value: d }))];
  const pick = await vscode.window.showQuickPick(items, { placeHolder: 'Microphone for Agentic Works dictation' });
  if (pick) await vscode.workspace.getConfiguration('perchAudio').update('device', pick.value, vscode.ConfigurationTarget.Global);
}

/** The commands another extension calls, by name; each is registered under a prefix (`_agenticWorks.audio.`). */
const HANDLERS = {
  available: () => available(),
  start: () => start(),
  level: (id) => level(id),
  stop: (id) => stop(id),
  cancel: (id) => cancel(id),
  engine: (o) => engineStatus(o),
  setup: (o) => setup(o),
  warm: (o) => warm(o),
  transcribe: (id, o) => transcribe(id, o),
  unload: () => unload(),
};
function register(context, prefix) {
  for (const [name, handler] of Object.entries(HANDLERS)) context.subscriptions.push(vscode.commands.registerCommand(prefix + name, handler));
}

const OLD_ID = 'seanahn.perch-audio';
let oldTaken = false;
/**
 * The old commands (`_perch.audio.*`, `perchAudio.listDevices`), answered by this extension while the old one is not
 * installed, so callers that still use them keep dictating. All or none: a registration that fails (VS Code still has
 * the old extension's commands until the window reloads) disposes the ones made. True once registered, after which
 * this does nothing.
 */
function registerOld(context) {
  if (oldTaken) return true;
  if (vscode.extensions.getExtension(OLD_ID)) return false;
  const made = [];
  try {
    register({ subscriptions: made }, '_perch.audio.');
    made.push(vscode.commands.registerCommand('perchAudio.listDevices', () => chooseDevice()));
  } catch (e) {
    for (const d of made) d.dispose();
    console.warn(`Agentic Works Audio: the old commands are still Perch Audio's until the window reloads: ${(e && e.message) || e}`);
    return false;
  }
  context.subscriptions.push(...made);
  oldTaken = true;
  return true;
}

const REPLACED_KEY = 'replacedPerchAudio';
/**
 * Uninstalls the old extension when both are installed, but only when this one can itself record and transcribe: a
 * broken new one keeps a working old one. Says so once on the machine. 'none': the old one is not installed; 'kept':
 * this one cannot record or transcribe; 'removed': the uninstall worked; 'failed': it did not.
 */
async function replaceOld(context) {
  if (!vscode.extensions.getExtension(OLD_ID)) return 'none';
  if (!library()) { console.warn(`Agentic Works Audio: Perch Audio is kept, the recorder library did not load: ${libError}`); return 'kept'; }
  if (!engineClass()) { console.warn(`Agentic Works Audio: Perch Audio is kept, the speech engine did not load: ${engineError}`); return 'kept'; }
  try { await vscode.commands.executeCommand('workbench.extensions.uninstallExtension', OLD_ID); }
  catch (e) { console.warn(`Agentic Works Audio: could not remove Perch Audio: ${(e && e.message) || e}`); return 'failed'; }
  try {
    if (!context.globalState.get(REPLACED_KEY)) {
      await context.globalState.update(REPLACED_KEY, true);
      vscode.window.showInformationMessage('Perch Audio was removed: Agentic Works Audio replaces it.');
    }
  } catch (e) { console.warn(`Agentic Works Audio: could not note that Perch Audio was removed: ${(e && e.message) || e}`); }
  return 'removed';
}
let replacing = null;

/**
 * The companion's desk: the meeting reminders Agentic Works' Teams part sends (it may run on another machine) are shown
 * here, on the computer you sit at, once across every window.
 */
function registerDesk(context, o) {
  o = o || {};
  const notifier = o.notifier || createNotifier();
  const desk = createDesk({
    dir: o.dir || path.join(os.homedir(), '.config', 'agentic-works', 'notify'),
    notifier,
    focused: () => vscode.window.state.focused,
    // Snooze 5m is the close affordance: VS Code adds no Cancel of its own, and Escape gives it back
    modal: async (text, labels) => {
      const pick = await vscode.window.showInformationMessage(text, { modal: true }, ...labels.map((title) => (title === 'Snooze 5m' ? { title, isCloseAffordance: true } : { title })));
      return pick && pick.title;
    },
    log: (m) => console.warn(`Agentic Works Audio: ${m}`),
  });
  desk.prune();   // claims and answers older than two days
  if (!notifier.available) console.warn('Agentic Works Audio: no desktop notifier on this machine');
  context.subscriptions.push(
    vscode.commands.registerCommand('_agenticWorks.notify.remind', (r) => desk.remind(r)),
    vscode.commands.registerCommand('_agenticWorks.notify.answers', (keys, here) => desk.answers(keys, here)),
    // the window brought forward: a start reminder whose notification is still out gets its dialog here
    vscode.window.onDidChangeWindowState((w) => { if (w && w.focused) desk.focus(); }),
  );
  return desk;
}

function activate(context) {
  register(context, '_agenticWorks.audio.');
  registerDesk(context);
  registerOld(context);
  context.subscriptions.push(
    vscode.extensions.onDidChange(() => registerOld(context)),
    vscode.commands.registerCommand('agenticWorks.audio.chooseMicrophone', () => chooseDevice()),
    { dispose: () => { if (active) { const a = active; active = null; a.rec.cancel().then(() => restoreProfile(a.restore), () => restoreProfile(a.restore)); } unload(); } },
  );
  replacing = replaceOld(context);          // after the listener above: the uninstall fires onDidChange
}
function deactivate() { unload(); if (active) { const a = active; active = null; return a.rec.cancel().then(() => restoreProfile(a.restore), () => restoreProfile(a.restore)); } }

module.exports = { activate, registerDesk, deactivate, register, registerOld, replaceOld, REPLACED_KEY, OLD_ID, HANDLERS, _replacing: () => replacing, _reset: (o) => { oldTaken = false; replacing = null; lib = null; libError = null; active = null; engine = null; engineKey = ''; gpu = null; Engine = null; engineError = null; if (o && o.exec) exec = o.exec; if (o && o.engine) Engine = o.engine; } };
