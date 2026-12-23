'use strict';
// The new extension answering the old one's commands while the old one is not installed. The recorder library and exec
// are faked as in recorder.test.js. No microphone.
// a run that stops before it prints 'AUDIO REPLACE OK' fails: with 0 unless this says otherwise
process.exitCode = 1;
require('../../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
// a temp home: activating the extension makes the reminders' desk, which prunes ~/.config/agentic-works/notify
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'aw-audio-home-'));
const assert = require('assert');
const Module = require('module');

const OLD = ['available', 'start', 'level', 'stop', 'cancel', 'engine', 'setup', 'warm', 'transcribe', 'unload'].map((n) => '_perch.audio.' + n).concat('perchAudio.listDevices');
class FakeRecorder {
  static getAvailableDevices() { return ['USB Microphone']; }
}
const origLoad = Module._load, origWarn = console.warn;
let sink = [];                       // where console.warn goes: the warnings of the latest load
console.warn = (m) => sink.push(String(m));
/**
 * A fresh extension, activated against a stand-in vscode.
 * installed: ids `getExtension` finds (a Set in the result, changed live); running: true, or a list, of the old
 * commands VS Code still has, each answering 'old'; changed() fires onDidChange.
 * engineLoads: whether the speech engine loads (false: require('./engine') throws); library: an Error the recorder
 * library throws; uninstall: what the uninstall command runs (default: removes the id, and fires onDidChange unless
 * running); said: the notice was given before.
 */
function load({ installed = [], running = [], engineLoads = false, library, uninstall, said = false } = {}) {
  const commands = {}, executed = [], infos = [], warnings = [], store = said ? { replacedPerchAudio: true } : {}, globalState = { get: (k) => store[k] }, listeners = [];
  const have = new Set(installed);
  const vscode = {
    workspace: { getConfiguration: () => ({ get: () => '', update: async () => {} }) },
    window: { showErrorMessage() {}, showInformationMessage: (m) => { infos.push(m); }, showQuickPick: async () => undefined, state: { focused: false }, onDidChangeWindowState: () => ({ dispose() {} }) },
    commands: {
      registerCommand: (id, f) => { if (commands[id]) throw new Error(`command '${id}' already exists`); commands[id] = f; return { dispose() { delete commands[id]; } }; },
      executeCommand: async (...a) => {
        executed.push(a);
        if (a[0] !== 'workbench.extensions.uninstallExtension') return;
        if (uninstall) return uninstall(...a.slice(1));
        have.delete(a[1]); if (running !== true && !running.length) listeners.forEach((f) => f());
      },
    },
    extensions: { getExtension: (id) => (have.has(id) ? { id } : undefined), onDidChange: (f) => { listeners.push(f); return { dispose() {} }; } },
    ConfigurationTarget: { Global: 1 },
  };
  for (const id of running === true ? OLD : running) commands[id] = () => 'old';
  Module._load = function (req, parent, isMain) {
    if (req === 'vscode') return vscode;
    if (req === './engine') { if (!engineLoads) throw new Error('no speech engine here'); return origLoad.call(this, req, parent, isMain); }
    if (req === '@picovoice/pvrecorder-node') { if (library) throw library; return { PvRecorder: FakeRecorder }; }
    return origLoad.call(this, req, parent, isMain);
  };
  sink = warnings;
  delete require.cache[require.resolve('../src/extension.js')];
  const ext = require('../src/extension.js'); ext._reset({ exec: () => { throw new Error('no sound server'); }, engine: engineLoads ? class { stop() {} } : undefined });
  ext.activate({ subscriptions: [], globalState: { get: globalState.get, update: async (k, v) => { store[k] = v; } } });
  return { ext, commands, installed: have, changed: () => listeners.forEach((f) => f()), executed, infos, warnings, globalState };
}

(async () => {
// the new one alone: its own commands and the old ones, the old answering as the new
{ const x = load({ installed: [] });
  assert.strictEqual(Object.keys(x.commands).filter((k) => k.startsWith('_perch.audio.')).length, 10); assert(x.commands['perchAudio.listDevices']);
  assert.deepStrictEqual(x.commands['_perch.audio.available'](), x.commands['_agenticWorks.audio.available']()); }
// the old one installed, not running yet (an old caller started the new one): the old commands are left to it
{ const x = load({ installed: ['seanahn.perch-audio'] });
  assert.strictEqual(x.commands['_perch.audio.available'], undefined); assert(x.commands['_agenticWorks.audio.available']); }
// it goes while the window runs, not running: the new one takes them
{ const x = load({ installed: ['seanahn.perch-audio'] }); x.installed.delete('seanahn.perch-audio'); x.changed();
  assert.strictEqual(x.commands['_perch.audio.available']().api, 2); }
// it goes while still running: VS Code still has its commands; none are taken, and the log says so
{ const x = load({ installed: ['seanahn.perch-audio'], running: true }); x.installed.delete('seanahn.perch-audio'); x.changed();
  assert.strictEqual(x.commands['_perch.audio.available'](), 'old'); assert(x.warnings.some((w) => /already exists/.test(w))); }
// all or none: one old command VS Code still has, and none of the others are left registered
{ const x = load({ installed: [], running: ['_perch.audio.unload'] });
  assert.strictEqual(x.commands['_perch.audio.available'], undefined); assert.strictEqual(x.commands['_perch.audio.unload'](), 'old');
  assert(x.warnings.some((w) => /still Perch Audio's until the window reloads/.test(w))); }
// once registered it does nothing: a later change neither re-registers nor warns
{ const x = load({ installed: [] }); const f = x.commands['_perch.audio.available']; x.changed();
  assert.strictEqual(x.commands['_perch.audio.available'], f); assert.deepStrictEqual(x.warnings, []); }
// perchAudio.listDevices is chooseMicrophone's handler
{ const x = load({ installed: [] }); assert.strictEqual(typeof x.commands['perchAudio.listDevices'], 'function'); }

// the old one installed, and this one able to record and transcribe: it uninstalls the old one, and says so once
{ const x = load({ installed: ['seanahn.perch-audio'], engineLoads: true });
  assert.strictEqual(await x.ext._replacing(), 'removed');
  assert.deepStrictEqual(x.executed, [['workbench.extensions.uninstallExtension', 'seanahn.perch-audio']]);
  assert.deepStrictEqual([x.infos, x.globalState.get('replacedPerchAudio')], [['Perch Audio was removed: Agentic Works Audio replaces it.'], true]);
  assert(x.commands['_perch.audio.available'], 'it was not running: it went at once, and the new one took its commands'); }
{ const x = load({ installed: ['seanahn.perch-audio'], engineLoads: true, said: true });
  assert.deepStrictEqual([await x.ext._replacing(), x.infos], ['removed', []], 'said once on the machine'); }
{ const x = load({ installed: ['seanahn.perch-audio'], engineLoads: true, uninstall: () => { throw new Error("Extension 'seanahn.perch-audio' is not installed."); } });
  assert.deepStrictEqual([await x.ext._replacing(), x.infos, x.globalState.get('replacedPerchAudio')], ['failed', [], undefined]);
  assert(x.warnings.some((w) => /could not remove Perch Audio: Extension 'seanahn.perch-audio' is not installed/.test(w))); }
{ const x = load({ installed: ['seanahn.perch-audio'], engineLoads: true, library: new Error('pv_recorder.node: invalid ELF header') });
  assert.deepStrictEqual([await x.ext._replacing(), x.executed], ['kept', []], 'a broken new one keeps a working old one');
  assert(x.warnings.some((w) => /^Agentic Works Audio: .*recorder library.*invalid ELF header/.test(w))); }
{ const x = load({ installed: ['seanahn.perch-audio'], engineLoads: false });
  assert.deepStrictEqual([await x.ext._replacing(), x.executed], ['kept', []]);
  assert(x.warnings.some((w) => /^Agentic Works Audio: .*speech engine.*no speech engine here/.test(w))); }
{ const x = load({ installed: [], engineLoads: true });
  assert.deepStrictEqual([await x.ext._replacing(), x.executed], ['none', []]); }

// the reminders' desk keeps its claims and answers in <HOME>/.config/agentic-works/notify (the Teams part reads there)
{ const x = load({ installed: [] });
  const fs = require('fs'), path = require('path');
  delete x.commands['_agenticWorks.notify.remind']; delete x.commands['_agenticWorks.notify.answers'];
  const notifier = { available: true, shown: [], show: async (o) => { notifier.shown.push(o); return 'dismiss'; } };
  x.ext.registerDesk({ subscriptions: [] }, { notifier });   // no dir: the default
  const r = await x.commands['_agenticWorks.notify.remind']({ key: 'm1@100:now:0', id: 'm1', kind: 'now', title: 'Acme sync', place: '', start: 100, end: 200, joinable: true, text: 'Acme sync starts now' });
  assert.strictEqual(r.answer, 'dismiss');
  const notify = path.join(process.env.HOME, '.config', 'agentic-works', 'notify');
  const files = (d) => (fs.existsSync(d) ? fs.readdirSync(d).length : 0);
  assert.deepStrictEqual([files(path.join(notify, 'claims')) > 0, files(path.join(notify, 'answers')) > 0], [true, true], 'the desk state is under HOME/.config/agentic-works/notify'); }

Module._load = origLoad; console.warn = origWarn;
process.exitCode = 0;
console.log('AUDIO REPLACE OK');
})();
