'use strict';
// Shared test stubs: a fake vscode module and fake agents, so host tests make no model calls.
const Module = require('module');
const origLoad = Module._load;

function makeMemento(initial) { const m = new Map(Object.entries(initial || {})); return { get: (k) => m.get(k), keys: () => [...m.keys()], update: (k, v) => { if (v === undefined) m.delete(k); else m.set(k, JSON.parse(JSON.stringify(v))); return Promise.resolve(); }   /* like the real one, undefined deletes */, _dump: () => Object.fromEntries(m) }; }

// Each install() is a machine of its own: a fresh HOME, and a fresh profile list (PERCH_PROFILES_FILE), so no test
// reaches the developer's ~/.claude, ~/.claude.json, ~/.codex or ~/.config/agentic-works. Two exceptions:
// - a HOME the test set itself is kept: one that differs from the HOME this file was loaded under and that no install
//   made. It is never the real home;
// - a reload is the same machine: an install given the saved state another install's memento dumped (the dump carries
//   its machine under MACHINE, which JSON never sees). So is one given its `machine`, { home, profilesFile }: windows
//   that are processes of their own share one so (twoWindows.js).
const LOAD_HOME = process.env.HOME;
const REAL_HOME = require('os').userInfo().homedir;
const MACHINE = Symbol('machine');
const madeDirs = new Set();   // the temp folders the installs made, removed as the run ends
const tempDir = (prefix) => { const d = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), prefix)); madeDirs.add(d); return d; };
process.on('exit', () => { for (const d of madeDirs) { try { require('fs').rmSync(d, { recursive: true, force: true }); } catch (_) { /* left for the system */ } } });
function machineFor(state, given) {
  if (given) return { ...given, fresh: !require('fs').existsSync(given.profilesFile) };
  if (state && state[MACHINE]) return state[MACHINE];
  const own = process.env.HOME && process.env.HOME !== LOAD_HOME && !madeDirs.has(process.env.HOME);
  return { home: own ? process.env.HOME : tempDir('perch-host-'), profilesFile: require('path').join(tempDir('perch-profiles-'), 'profiles.json'), fresh: true };
}
// The profiles a new machine has unless its test says otherwise (install's `profiles`): a Claude sign-in on ~/.claude
// and Codex's ChatGPT login, named as the upgrade names them, so that a new tab has a profile to run on, as a tab with
// none holds its message (note 230). `profiles: null` gives the machine no list at all; [] an empty one. A reload keeps
// the list it had.
const DEFAULT_PROFILES = [
  { id: 'p-home', name: 'claude (personal)', vendor: 'claude', way: 'signIn', folder: '~/.claude' },
  { id: 'p-chatgpt', name: 'codex', vendor: 'codex', way: 'chatgpt' },
];

const ALL = ['low', 'medium', 'high', 'xhigh', 'max'];
// shaped like what the real agents report
const CATALOGS = {
  claude: { defaultModel: { label: 'Opus 5.5', model: 'claude-opus-resolved', efforts: ALL, defaultEffort: '' }, models: [
    { value: 'opus', label: 'Opus 5.5', resolved: 'claude-opus-resolved', description: 'For complex work', efforts: ALL, defaultEffort: '' },
    { value: 'fable', label: 'Fable 5.1', resolved: 'claude-fable-resolved', description: 'For your toughest challenges', efforts: ALL, defaultEffort: '' },
    { value: 'haiku', label: 'Haiku 4.5', resolved: 'claude-haiku-resolved', description: 'Fastest', efforts: [], defaultEffort: '' },
    { value: 'claude-opus-4-6', label: 'Opus 4.6', resolved: 'claude-opus-4-6', description: '', efforts: ['low', 'medium', 'high', 'max'], defaultEffort: '' },
  ], commands: [{ name: 'compact', description: 'Summarise the conversation so far', hint: '[instructions]' }, { name: 'clear', description: 'Start over', hint: '' }] },
  codex: { defaultModel: { label: 'GPT-5.6-Sol', slug: 'gpt-5.6-sol', efforts: [...ALL, 'ultra'], defaultEffort: 'ultra' }, models: [
    { value: 'gpt-6-sol', label: 'GPT-6-Sol', description: '', efforts: [...ALL, 'ultra'], defaultEffort: 'ultra' },
    { value: 'gpt-6-luna', label: 'GPT-6-Luna', description: '', efforts: ALL, defaultEffort: 'medium' },
    { value: 'gpt-5.5', label: 'GPT-5.5', description: '', efforts: ['low', 'medium', 'high', 'xhigh'], defaultEffort: 'medium' },
  ] },
};
const CODEX_LIMITS = (a, b) => [{ kind: 'session', label: '5h', name: '5h session', percent: a, resetsAt: new Date(Date.now() + 2 * 3600000 + 60000).toISOString(), model: null }, { kind: 'weekly_all', label: 'wk', name: 'Weekly', percent: b, resetsAt: new Date(Date.now() + 150 * 3600000).toISOString(), model: null }];
const flush = () => new Promise((r) => setImmediate(r));   // lets the async catalog load settle
const { setTimeout: realWait } = global;   // whatever clock a test puts in its place
const realMeter = origLoad.call(Module, require.resolve('../src/meter.js'), module, false);
const realClaudeAgent = origLoad.call(Module, require.resolve('../src/claudeAgent.js'), module, false);
const realCodexAgent = origLoad.call(Module, require.resolve('../src/codexAgent.js'), module, false);
const realModels = origLoad.call(Module, require.resolve('../src/models.js'), module, false);   // the loaders are faked; the pure helpers are real
const realStore = origLoad.call(Module, require.resolve('../src/sessionStore.js'), module, false);   // the records are faked; names and times are real
const realCodeIndex = origLoad.call(Module, require.resolve('../src/codeIndex.js'), module, false);   // the search is faked; the version check is real
const realSignInBrowser = origLoad.call(Module, require.resolve('../src/signInBrowser.js'), module, false);   // the machine's browser is faked; the script and its folder are real
// the company's sign-in program and the callback's request are faked; the address helpers are real
const realSignInProgram = origLoad.call(Module, require.resolve('../src/signInProgram.js'), module, false);
const realSignInCode = origLoad.call(Module, require.resolve('../src/signInCode.js'), module, false);   // its run is faked; the rule for a whole code is real
const HOUR = 3600000;
const LIMITS = () => [{ kind: 'session', percent: 9, resetsAt: new Date(Date.now() + HOUR + 60000).toISOString(), model: null }, { kind: 'weekly_all', percent: 5, resetsAt: new Date(Date.now() + 150 * HOUR).toISOString(), model: null }];

const created = [];   // every FakeAgent constructed, in order
const engines = [];   // every FakeEngine constructed, in order
// Answers at once, unless the message starts with "hold": then it stays busy until finish() is called, which is how
// the tests get a turn that is still running. As Claude it queues further messages itself, as the real agent does.
const knobs = { relayCost: 0.0001 };   // what the fake gateway puts on each response; null for a streamed response, which carries none
// knobs.startsOn: what a fake Claude on default starts on, as ANTHROPIC_MODEL or the settings' model make the real one; unset, the
// built-in default, claude-opus-resolved, which is also where setModel('') takes it, as it takes the real one
// knobs.keepDone: a promise: the process of an agent disposed of is gone (`done`) once it settles; unset, at once
// knobs.givesBack: how many of the messages queued behind a refused turn (refuse) can be taken back, from the first on;
// unset, all of them
// knobs.refuses: the modes that Claude Code refuses for good, each with its words, or a promise of them: { [mode]: words }
// knobs.saysModes: whether a fake Claude says each mode that it takes, right behind its answer, as Claude Code does;
// unset, all that it says of its mode is for a test to say
// knobs.records: a folder where each conversation has its record, as with the real agents: what was said in it and what
// was answered, for every window that has the folder (windowProcess.js); unset, none is kept
/** The file of a conversation's record as it is now, as the real store says it: { file, size, time }, or null */
function recordNow(id) {
  const file = knobs.records && require('path').join(knobs.records, id + '.jsonl'), is = file && require('fs').statSync(file, { throwIfNoEntry: false });
  return is ? { file, size: is.size, time: is.mtimeMs } : null;
}
/** A conversation's record as the real reader gives it (null without one): a turn with no answer yet ends in it too */
function recordOf(id) {
  const is = recordNow(id);
  if (!is) return null;
  const events = [], endTurn = () => { if (events.length) events.push({ kind: 'turnEnd' }); };
  for (const line of require('fs').readFileSync(is.file, 'utf8').split('\n').filter(Boolean)) {
    const ev = JSON.parse(line);
    if (ev.kind === 'title') continue;   // a name is no line of it
    if (ev.kind === 'user') endTurn();
    events.push(ev);
  }
  endTurn();
  return { events, earlier: 0 };
}
const PRICES = { 'claude-opus-5-5': { input_cost_per_token: 5e-6, output_cost_per_token: 2.5e-5, cache_creation_input_token_cost: 6.25e-6, cache_read_input_token_cost: 5e-7 }, 'openai.gpt-6-luna': { input_cost_per_token: 1e-7, output_cost_per_token: 5e-7, cache_creation_input_token_cost: 1.25e-7, cache_read_input_token_cost: 1e-8 }, 'xai/grok-4.6': { input_cost_per_token: 2e-6, output_cost_per_token: 6e-6, cache_read_input_token_cost: 5e-7 }, 'gpt-6.1-sol': { input_cost_per_token: 2e-6, output_cost_per_token: 1e-5, cache_creation_input_token_cost: 2.5e-6, cache_read_input_token_cost: 2e-7 } };
let storage = null;
/** The extension's storage directory for a test run, holding a fresh price table so a gateway turn is priced without a fetch. */
function storageDir() {
  if (!storage) {
    storage = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'perch-storage-'));
    require('fs').writeFileSync(require('path').join(storage, 'litellm-prices.json'), JSON.stringify(PRICES));
    require('../src/prices').fetch = async () => { throw new Error('no network in tests'); };
  }
  return storage;
}
let fakeQueued = 0, fakeSkill = 0, fakeLast = 0;
class FakeAgent {
  // its options as `o`, and as `opts` too, where the real agents keep them and the host reads them (the tab's launch env)
  constructor(o) { this.o = o; this.opts = o; this.emit = o.emit; this.claude = !!o.askPermission; this.lastAnswer = ''; this.sent = []; this.waitingIds = []; this.disposed = false; this.interrupted = 0; this.modes = []; this.efforts = []; this.models = []; this.running = false; this.held = null; this.waiting = []; this.now = o.model ? 'claude-' + o.model + '-resolved' : knobs.startsOn || 'claude-opus-resolved'; created.push(this);
    this.ids = []; this.refused = []; this.done = new Promise((r) => { this.gone = r; });
    this.noBypass = this.claude && o.permissionMode !== 'bypassPermissions' && !o.mayBypass;   // as the real agent's: its process was not started for Bypass
    if (!this.claude) this.setPermissionMode = undefined;   // the real Codex agent has none: its mode is its sandbox (setSandboxMode)
    // knobs.failStart: the next agent made does not start (its program exits at once), with these words
    if (knobs.failStart) { const why = knobs.failStart; knobs.failStart = null; this.ended = true; setImmediate(() => { this.emit({ kind: 'error', text: why }); this.emit({ kind: 'busy', busy: false }); }); } }
  mcpStatus() { return Promise.resolve(knobs.mcpStatus || []); }
  /** As Claude it takes `qid` and `unseen` and returns the message's id, as the real agent does; `ids` has them all */
  send(t, a, b, { qid, unseen } = {}) {
    const shown = this.claude ? b : a, images = (this.claude ? a : b) || [];   // the two agents take their arguments as the real ones do
    const id = this.claude ? require('crypto').randomUUID() : undefined; if (id) this.ids.push(id);
    this.sent.push(t); (this.images = this.images || []).push(images);
    const n = Object.assign(images.length ? { images: images.length } : {}, shown && shown.by ? { by: shown.by } : {});
    if (shown) { this.shownAs = this.shownAs || []; this.shownAs.push(shown); t = Object.assign(new String(t), { shown }); }
    if (this.running) {   // only Claude is ever sent a message mid-turn
      if (!qid && !unseen) qid = 'fq-' + (++fakeQueued);
      if (!unseen) this.emit(Object.assign({ kind: 'user', text: t.shown ? t.shown.text : String(t), queued: true, qid }, n));
      this.waiting.push(t); this.waitingIds.push(qid); return id;
    }
    if (!unseen) this.emit(Object.assign({ kind: 'user', text: t.shown ? t.shown.text : String(t), queued: false }, n, t.shown && t.shown.tag ? { tag: t.shown.tag } : {}, t.shown && t.shown.files ? { files: t.shown.files } : {}));
    this.taken(qid);
    this.begin(String(t));
    return id;
  }
  /** Claude Code's /clear: another conversation in the same process, whose id each turn's begin gives from then on */
  cleared(id) { this.conversation = id; this.emit({ kind: 'session', id }); }
  /** A turn takes a queued message up: said of its bubble, which one sent `unseen` may not have */
  taken(qid) { if (qid) this.emit({ kind: 'dequeued', qid }); }
  begin(t) {
    this.running = true; this.refused = [];
    this.emit({ kind: 'busy', busy: true });
    // knobs.noSession: the turn gives no session id of its own; a test gives one when it likes, as a slow first turn would.
    // A copy (fork) of the session it resumes has an id of its own, as a new session has. knobs.window: a word in those
    // ids, for windows that are processes of their own, whose agents would give the same (windowProcess.js)
    this.session = this.conversation || (this.o.resume && !this.o.fork ? this.o.resume : 'sess-' + (knobs.window || '') + created.indexOf(this));
    if (!knobs.noSession) this.emit({ kind: 'session', id: this.session });
    this.record(Object.assign({ kind: 'user', queued: false }, realStore.splitIde(String(t))));
    this.emit({ kind: 'status', text: 'ready · fake' });
    if (this.claude) this.emit({ kind: 'model', id: this.now });
    // through a gateway, the relay reports each response's model: a turn here is three requests, two to one model and one to another
    if (this.claude && this.o.gateway) for (const model of ['global.openai.gpt-6-luna', 'xai/grok-4.6', 'global.openai.gpt-6-luna']) { this.emit(Object.assign({ kind: 'relay', path: '/v1/messages', status: 200, model, group: 'router-auto', fallbacks: 0, callId: 'c', keySpend: 0.5 }, knobs.relayCost === null ? {} : { cost: knobs.relayCost })); this.emit({ kind: 'usage', model: 'router-auto', usage: { input: 1000, cache_write: 0, cache_read: 0, output: 100 } }); }
    if (/^hold/.test(t) || knobs.hold) { this.held = t; return; }   // knobs.hold: every turn waits for finish()
    this.answer(t);
  }
  /** Goes on its conversation's record, where one is kept */
  record(ev) { if (knobs.records) require('fs').appendFileSync(require('path').join(knobs.records, this.session + '.jsonl'), JSON.stringify(ev) + '\n'); }
  answer(t) {
    // knobs.skills: Skill calls the next Claude turn makes, each { skill, args, isError, sub }: the call, then its result
    if (this.claude && knobs.skills) { for (const k of knobs.skills) { const id = 'sk-' + (++fakeSkill); this.emit({ kind: 'tool_use', id, name: 'Skill', input: Object.assign({ skill: k.skill }, k.args ? { args: k.args } : {}), sub: !!k.sub }); this.emit({ kind: 'tool_result', id, text: k.isError ? 'Unknown skill' : 'Launching skill: ' + k.skill, truncated: false, isError: !!k.isError }); } knobs.skills = null; }
    // knobs.tools: other tool calls the next Claude turn makes, each { name, input, sub }, after its Skill calls
    if (this.claude && knobs.tools) { for (const k of knobs.tools) { const id = 'tl-' + (++fakeSkill); this.emit({ kind: 'tool_use', id, name: k.name, input: k.input, sub: !!k.sub }); this.emit({ kind: 'tool_result', id, text: 'ok', truncated: false, isError: false }); } knobs.tools = null; }
    this.emit({ kind: 'delta', text: 'ans' });
    this.lastAnswer = 'answer to ' + t; this.record({ kind: 'text', text: this.lastAnswer }); this.emit({ kind: 'text', text: this.lastAnswer });
    if (this.claude) { this.emit({ kind: 'responded', at: Date.now() }); this.emit({ kind: 'context', percent: 2.4, used: 20361, max: 1000000, model: this.now }); }
    if (this.claude && this.o.gateway) this.emit({ kind: 'result', ok: true, duration_ms: 1200, usage: { input: 10, cache_read: 0, output: 3 } });   // the turn's result, which carries what answered; only agents on a gateway send one here, so no other test's event sequence changes
    // knobs.results: every turn ends with its result, as the real agents' do (ok, or knobs.results === 'fail'); that of
    // Claude's names the models that answered, and its last message in its session, which ⑂ forks at
    if (knobs.results && !(this.claude && this.o.gateway)) this.emit(Object.assign({ kind: 'result', ok: knobs.results !== 'fail', duration_ms: 1 }, this.claude ? { models: [this.now], at: 'last-' + (++fakeLast), session: this.session } : {}));
    this.held = null;
    if (this.waiting.length) { this.taken(this.waitingIds.shift()); this.begin(this.waiting.shift()); return; }
    this.running = false;
    this.emit({ kind: 'busy', busy: false });
  }
  finish() { if (this.held) this.answer(this.held); }
  /** The turn stops. What is queued is not dropped with it: Claude Code's next turn takes all of it up at once (seen 2026-12-23) */
  interrupt() {
    this.interrupted++;
    if (!this.running) return;
    this.held = null;
    if (this.claude && (this.o.gateway || knobs.results)) this.emit({ kind: 'result', ok: false, duration_ms: 1200 });   // on a gateway, or by knobs.results, as in answer(); Codex gives none
    const next = this.waiting.splice(0).map(String).join('\n\n');
    for (const qid of this.waitingIds.splice(0)) this.taken(qid);
    if (next) { this.begin(next); return; }
    this.running = false; this.emit({ kind: 'busy', busy: false });
  }
  /**
   * Claude: the turn is refused, and says so as the real agent does: `refusal`, its record (limitRefusal.refusalOf;
   * null for one that has none), then `words`. Claude Code's event on the limit comes first, where it gives one: at a
   * limit or for want of credits, and only with a process's first refusal (`event: false`: a later one). What is
   * queued stays, for `unqueue` to ask back (knobs.givesBack). It says `busy: false` at once, also while messages
   * still wait, which the real agent doesn't
   */
  refuse(refusal, words, { event = true } = {}) {
    const { of, limit, ends, code } = refusal || {};
    this.refused = this.waitingIds.slice(); this.held = null;
    if (event && (of === 'limit' || code === 'credits_required')) this.emit({ kind: 'limit', status: 'rejected', limit, ends, credits: false, code });
    if (refusal) this.emit({ kind: 'refusal', refusal, words, sub: false });
    if (code === 'authentication_failed') this.emit({ kind: 'loginFailed', text: words });
    this.lastAnswer = words; this.emit({ kind: 'text', text: words });
    this.running = false;
    this.emit({ kind: 'result', ok: false, duration_ms: 1, error: words });
    this.emit({ kind: 'busy', busy: false });
  }
  /** Claude: take a queued message back, as Claude Code would; `knobs.unqueue` says how a Claude Code that cannot be asked answers */
  async unqueue(qid) {
    if (knobs.unqueue === 'unsupported') return { ok: false, why: 'unsupported' };
    const i = this.waitingIds.indexOf(qid); if (i < 0) return { ok: false, why: 'taken' };
    this.waitingIds.splice(i, 1); this.waiting.splice(i, 1);
    return this.refused.indexOf(qid) >= (knobs.givesBack === undefined ? Infinity : knobs.givesBack) ? { ok: false, why: 'taken' } : { ok: true };
  }
  /** Claude: stop one task in the background, as Claude Code would; `knobs.stopTask(id)`, when set, answers in its place */
  async stopTask(id) { (this.stops = this.stops || []).push(id); return knobs.stopTask ? knobs.stopTask(id) : { ok: true }; }
  /**
   * Claude: put in mode `m`, answered as the real agent does: whether the tab is in it from now on, a refusal said
   * (knobs.refuses). Of several, one is answered after the other. The process says the mode behind that (knobs.saysModes),
   * but none of a Bypass that it can't be put in
   */
  setPermissionMode(m) {
    this.modes.push(m);
    const taken = (this.modeSaid || Promise.resolve()).then(() => this.takesMode(m));
    this.modeSaid = taken.then((is) => is && !(this.noBypass && m === 'bypassPermissions')).then((is) => { if (is && knobs.saysModes && !this.disposed) this.emit({ kind: 'mode', mode: m, changed: true }); });
    return taken;
  }
  async takesMode(m) {
    const why = await (knobs.refuses || {})[m];
    if (!why || this.disposed) return true;
    this.emit({ kind: 'error', text: `could not set mode: ${why}` });
    return false;
  }
  setSandboxMode(m) { this.modes.push(m); }
  // `told`: what the tab told its process of model, effort and fast mode, in the order it did, as [what, value]
  setEffort(e) { this.efforts.push(e); (this.told = this.told || []).push(['effort', e]); }
  /** Claude: fast mode on or off (the footer's toggle); how it stands is for a test to say, as Claude Code does (an event of kind `fast`) */
  setFast(on) { (this.fasts = this.fasts || []).push(on); (this.told = this.told || []).push(['fast', on]); }
  setModel(m) {   // Claude says at once what it runs now, as the real agent asks after a change; knobs.slowModel holds that back, as a slow CLI would
    this.models.push(m); (this.told = this.told || []).push(['model', m]);
    if (!this.claude) return;
    this.now = 'claude-' + (m || 'opus') + '-resolved';
    if (!knobs.slowModel) this.emit({ kind: 'context', percent: 2.4, used: 20361, max: 1000000, model: this.now });
  }
  dispose() { this.disposed = true; this.gone(knobs.keepDone); }
  setSearch(s) { (this.searches = this.searches || []).push(s || null); this.o.search = s || undefined; }
  setCompanyServer(e) { (this.companyServers = this.companyServers || []).push(e); this.o.companyServer = e || undefined; }
  setApiKey(k) { this.setBackend({ apiKey: k }); }
  setBackend(b) { (this.apiKeys = this.apiKeys || []).push(b.apiKey || null); (this.backends = this.backends || []).push(b); this.o.apiKey = b.apiKey || undefined; this.o.bedrock = b.bedrock || undefined; }
}

/**
 * The address that VS Code gives a page for the file `u` (asWebviewUri). In a window on a remote it names that by
 * `remote`, its authority, each character that is no letter or digit as `-` and four hex digits. A local window's is
 * a short one here, as a string.
 */
function pageUri(u, remote) {
  const coded = (remote || '').replace(/[^a-z0-9]/gi, (c) => '-' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  const authority = `${remote ? 'vscode-remote' : 'file'}+${coded}.vscode-resource.vscode-cdn.net`;
  return { authority, path: u.path, toString: () => (remote ? `https://${encodeURIComponent(authority)}` : 'vscode-resource://host') + u.path };
}

// commandAnswers: what other extensions' commands answer, by id, from activation on (ui.commandAnswers, which a test may change)
// context: more of the extension context the part is activated with (its extensionPath and extensionMode, say)
// profiles: the machine's profile list before activation, as profiles.json holds it (or its profiles alone); unsaid, a
// new machine's is DEFAULT_PROFILES, and null is none at all
// uiKind: how the window is open: 1 on the desktop, 2 in a browser (vscode.UIKind)
// remote: the authority of the remote it is on, if any: `ssh-remote+host`, or a browser's `127.0.0.1:8000`. As VS Code
// does, the window is told its kind alone (env.remoteName), its folders are local ones, and only the address of a file
// in a page (pageUri) has the whole of it
// machine: the one it runs on, { home, profilesFile }, where others run too (machineFor)
function install(state, { extensions, config, catalogs, meter, globals, voice, audio, remote, past, workspaceFolders, codeIndex, commandAnswers, company, context: contextFields, profiles, folderConfig, uiKind = 1, machine: given } = {}) {
  // the machine (see machineFor): its HOME, never the real one, and its profile list
  const machine = machineFor(state, given);
  require('assert').ok(machine.home && machine.home !== REAL_HOME, `install() must not run in the real home (${machine.home})`);
  process.env.HOME = machine.home;
  process.env.PERCH_PROFILES_FILE = machine.profilesFile;
  const list = profiles === undefined && machine.fresh ? DEFAULT_PROFILES : profiles;
  machine.fresh = false;   // a reload of it keeps the list it has
  if (list) require('fs').writeFileSync(machine.profilesFile, JSON.stringify(Array.isArray(list) ? { version: 1, profiles: list, last: { claude: null, codex: null } } : list), { mode: 0o600 });
  // the company file (src/company.js): a test's own, else none, so the developer's own company.json never reaches the tests
  process.env.AGENTIC_WORKS_COMPANY_FILE = company || '/nonexistent/perch-test/company.json';
  // the agents' own records of past sessions: what they list, and every name written to them
  const store = Object.assign({ sessions: [], failed: [], renamed: [], deleted: [], failDelete: null, lists: [], failRename: null, transcripts: {}, loads: [], phaseLoads: [], claudeUsage: {} }, past);
  store.sessions = store.sessions.map((x) => Object.assign({}, x));   // each install has records of its own
  const fakeStore = Object.assign({}, realStore, {
    titleOf: async (kind, id, { dir } = {}) => { (store.titled = store.titled || []).push([id, dir]); const x = store.sessions.find((r) => r.kind === kind && r.id === id); return x && kind === 'claude' ? { title: x.title, named: !!x.named } : null; },
    forkSession: async (kind, id, o) => { if (kind !== 'claude') throw new Error('Codex sessions cannot be forked here'); if (store.failFork) throw new Error(store.failFork); (store.forked = store.forked || []).push([kind, id, o]); const nid = id + '-fork'; store.sessions.unshift({ kind, id: nid, title: o.title, named: true, updatedAt: Date.now() }); return { id: nid, title: o.title }; },
    deleteSession: async (kind, id, o) => { if (store.failDelete) throw new Error(store.failDelete); store.deleted.push([kind, id, o]); store.sessions = store.sessions.filter((x) => !(x.kind === kind && x.id === id)); },
    listSessions: async (o) => { store.lists.push(o); if (store.holdList) await store.holdList; if (store.failList) throw new Error(store.failList); return { sessions: store.sessions.map((x) => Object.assign({}, x)), failed: store.failed.slice() }; },
    claudeKnows: async (id) => { (store.asked = store.asked || []).push(id); return !!store.knows; },
    // store.holds: the messages the conversation's file names, whichever conversation is asked about: which one, with
    // the ids and the options, is kept in store.holdsAsked. store.failHolds: the file can't be read, with these words;
    // store.holdHolds: a promise that the answer waits for
    claudeHolds: async (id, ids, o) => { (store.holdsAsked = store.holdsAsked || []).push([id, ids, o]); if (store.holdHolds) await store.holdHolds; if (store.failHolds) throw new Error(store.failHolds); return new Set(ids.filter((x) => (store.holds || []).includes(x))); },
    claudeSessionUsage: async (id) => { const u = store.claudeUsage[id]; if (u instanceof Error) throw u; return u ? JSON.parse(JSON.stringify(u)) : null; },
    // the words of a past session: the test's own (store.transcripts), else its record's (knobs.records).
    // store.hold: a promise every read waits for, as a read from disk takes a while; the test lets them finish. A turn's
    // end (`turnEnd`, note 221) is read only when asked for (`turns`), as the real records give it
    loadTranscript: async (kind, id, o) => {
      store.loads.push([kind, id, o]); if (store.hold) await store.hold;
      const t = store.transcripts[id] || recordOf(id); if (t instanceof Error) throw t;
      const r = t ? JSON.parse(JSON.stringify(t)) : { events: [], earlier: 0 };
      if (!(o && o.turns) && Array.isArray(r.events)) r.events = r.events.filter((e) => !e || e.kind !== 'turnEnd');
      return r;
    },
    // the file of a conversation as it is now: its record's. What it is asked with is kept in store.looks
    recordNow: (kind, id, o) => { (store.looks = store.looks || []).push([kind, id, o]); return recordNow(id); },
    // a Claude session's phase: the `phase` of the same records. What it is asked with is kept in store.phaseLoads
    claudePhase: async (id, o) => { store.phaseLoads.push([id, o]); if (store.holdPhase) await store.holdPhase; const t = store.transcripts[id]; return (t && t.phase) || null; },
    // a Codex thread's whole record, read at once (a thread handed over whole): the same records
    codexTranscript: (id, o) => { store.loads.push(['codexTranscript', id, o]); const t = store.transcripts[id]; if (t instanceof Error) throw t; return t ? JSON.parse(JSON.stringify(t.events || [])) : []; },
    // a name goes in the conversation's record too, where one is kept, as Claude's does
    renameSession: async (kind, id, title, o) => { const name = realStore.cleanTitle(title); if (!name) throw new Error('A session name cannot be empty.'); if (store.failRename) throw new Error(store.failRename); store.renamed.push([kind, id, name, o]); for (const x of store.sessions) if (x.kind === kind && x.id === id) { x.title = name; x.named = true; } const is = recordNow(id); if (is) require('fs').appendFileSync(is.file, JSON.stringify({ kind: 'title', title: name }) + '\n'); return name; },
  });
  const cfgBox = Object.assign({}, config);
  // an agents.* setting is kept, written and told by its key without `agents.`; one of the other parts, or Agentic
  // Works' own, by its whole key (teams.needsYou.oneToOne), but agenticWorks.agents.* may be set without the first word
  const WHOLE = /^(?:teams|email|jira|pullRequests|agenticWorks)\./;
  const keyIn = (section, k) => (WHOLE.test(section + '.') ? `${section}.${k}` : k);
  const settingsChanged = (keys) => ({ affectsConfiguration: (sec) => keys.some((k) => (WHOLE.test(k) ? k === sec || k.startsWith(sec + '.') : ('agents.' + k).startsWith(sec))) });
  // codebase search: whether this machine's Python can run it (usable; a promise holds the answer until it settles),
  // search by meaning installed, the installs run. The machine's search service (note 241): its starts and stops, the
  // window's file as each write gave it ([id, value], null for its removal; failScope makes a write throw), and what a
  // ping answers (pong: null for none; a promise holds the answer)
  const ibox = Object.assign({ usable: false, installed: false, installs: 0, made: [], failInstall: null, starts: 0, stops: 0, scopes: [], pong: null, failScope: null }, codeIndex);
  class FakeCodeIndex {
    constructor(o) { this.o = o; this.python = o.python || 'python3'; ibox.made.push(this); }
    probe() { return Promise.resolve(ibox.usable).then((u) => !!u); }
    startService() { ibox.starts++; }
    async ping() { return ibox.pong; }
    async stopService() { ibox.stops++; ibox.pong = null; return true; }   // asked to stop, it stops: no ping finds it
    writeScope(id, value) { if (ibox.failScope) throw new Error(ibox.failScope); ibox.scopes.push([id, value]); }
    removeScope(id) { ibox.scopes.push([id, null]); }
    isInstalled() { return !!ibox.installed; }
    mcpServer(here) { return { command: ibox.installed ? '/home/u/.local/share/agentic-works/codeindex/venv/bin/python' : this.python, args: ['/ext/fennets.perch/codeindex/server.py'], env: Object.assign({ CODEINDEX_MODELS: '/home/u/.local/share/agentic-works/codeindex/models' }, typeof here === 'string' ? { CODEINDEX_HERE: here } : {}) }; }
    async files(here, query) { const f = ibox.files; return typeof f === 'function' ? f(here, query) : f === undefined ? null : f; }
    async check(roots) { (ibox.checks = ibox.checks || []).push(roots); return ibox.checkAnswer === undefined ? null : ibox.checkAnswer; }
    async totals() { ibox.totalsAsked = (ibox.totalsAsked || 0) + 1; return ibox.totals === undefined ? null : ibox.totals; }
    progress() { return ibox.progress || null; }
    paused() { return !!ibox.userPaused; }
    setPaused(on) { ibox.userPaused = !!on; }
    async status(roots) { const list = Array.isArray(roots) ? roots : [roots]; (ibox.statusAsked = ibox.statusAsked || []).push(list); if (ibox.failStatus) throw new Error(ibox.failStatus); return ibox.status || { meaning: !!ibox.installed, folders: list.map((r) => ({ name: require('path').basename(r), root: r, off: false, built: true, files: 10, sections: 40, vectors: ibox.installed ? 40 : 0, updated: 1, updating: false, embedding: false, ignore: [] })) }; }
    async install(onStep) { ibox.installs++; (ibox.installedFor = ibox.installedFor || []).push(this.o.oldModels || null); onStep('Creating a private Python environment', 5); if (ibox.hold) await ibox.hold; if (ibox.busyInstall) throw Object.assign(new Error('another window is setting up code search'), { busy: true }); if (ibox.failInstall) throw new Error(ibox.failInstall); onStep('Ready', 100); ibox.installed = true; return { ready: true }; }
  }                 // mutable, so a test can change a setting and fire the change event
  const cats = Object.assign({}, CATALOGS, catalogs);     // pass { claude: null } to simulate an agent that cannot list models
  const loads = { claude: 0, codex: 0 };
  const installed = extensions || {
    'anthropic.claude-code': { icon: 'resources/claude-logo.png', contributes: { viewsContainers: { activitybar: [{ id: 'c', icon: 'resources/claude-logo.svg' }] } } },
    'openai.chatgpt': { icon: 'resources/blossom.dark.png', contributes: { viewsContainers: { activitybar: [{ id: 'x', icon: 'resources/blossom-white.svg' }] } } },
  };
  const registered = {}; const commands = {}; const picks = [];
  // the speech-to-text engine on the workspace machine, and the recorder on the machine the user sits at
  const vbox = Object.assign({ installed: true, text: 'hello world', installs: [], starts: 0, stops: 0, requests: [], failInstall: null, failTranscribe: null, failStart: null }, voice);
  class FakeEngine {
    constructor(o) { this.o = o; this.model = o.model; this.home = '/home/u/.local/share/agentic-works/voice'; engines.push(this); }
    isInstalled() { return vbox.installed; }
    // one at a time, as the real engine's: a second ask gets the run in progress
    install(onStep) { if (!this.installing) this.installing = this._install(onStep).finally(() => { this.installing = null; }); return this.installing; }
    async _install(onStep) { vbox.installs.push(this.o.model); onStep('Creating a private Python environment', 5); onStep('Installing the speech-to-text runtime', 15); if (vbox.hold) await vbox.hold; if (vbox.busyInstall) throw Object.assign(new Error('another window is setting up voice input'), { busy: true }); if (vbox.failInstall) throw new Error(vbox.failInstall); onStep('Ready', 100); vbox.installed = true; return { ready: true, device: 'cuda' }; }
    start() { vbox.starts++; return vbox.failStart ? Promise.reject(new Error(vbox.failStart)) : Promise.resolve({ device: 'cuda' }); }
    async transcribe(a) { vbox.requests.push(a); if (vbox.failTranscribe) throw new Error(vbox.failTranscribe); return { text: typeof vbox.text === 'function' ? vbox.text(a) : vbox.text, language: 'en', seconds: 2, took_ms: 9 }; }
    stop() { vbox.stops++; }
  }
  const abox = Object.assign({ missing: false, installed: ['new'], calls: [], prefixes: [], available: { ok: true, api: 1, devices: ['Headset Microphone'], device: 'Headset Microphone', busy: false }, start: { ok: true, id: 'rec-1', device: 'Headset Microphone', sampleRate: 16000, maxSeconds: 180, picked: 'first-input' },
    levels: [], level: { ok: true, level: 0.4, seconds: 1.2, ended: null, silent: false }, stop: { ok: true, pcm: Buffer.alloc(64000).toString('base64'), sampleRate: 16000, seconds: 2, silent: false, device: 'Headset Microphone', ended: null },
    // an Agentic Works Audio that can transcribe on the user's own machine (api 2)
    engine: { ok: true, installed: true, gpu: true, home: '/home/me/.local/share/agentic-works/voice', host: 'laptop' }, setup: { ok: true }, warm: { ok: true }, unload: { ok: true },
    transcribe: { ok: true, text: 'local words', language: 'en', seconds: 2, silent: false, device: 'Headset Microphone', ended: null } }, audio);
  // abox.installed: Agentic Works Audio ('new') answers _agenticWorks.audio.*, and _perch.audio.* while Perch Audio
  // ('old') isn't installed; Perch Audio answers _perch.audio.*. abox.missing: neither. Every call, found or not, is
  // kept in abox.calls, and the prefix it was made with in abox.prefixes
  const companion = async (id, ...args) => {
    const prefix = id.startsWith('_agenticWorks.audio.') ? '_agenticWorks.audio.' : '_perch.audio.';
    const op = id.slice(prefix.length); abox.calls.push([op, ...args]); abox.prefixes.push(prefix);
    const has = (x) => abox.installed.includes(x);
    if (abox.missing || !(prefix === '_agenticWorks.audio.' ? has('new') : has('old') || has('new'))) throw new Error(`command '${id}' not found`);
    if (op === 'level') return abox.levels.length ? abox.levels.shift() : abox.level;
    if (op === 'cancel') return { ok: true };
    const v = abox[op]; if (v instanceof Error) throw v; return v;
  };
  // the machine the meter looks at: which backend is configured, what credentials exist, what the usage endpoint says
  const box = Object.assign({ bedrock: false, awsCreds: true, login: true, usage: { limits: LIMITS(), error: null }, cost: null, fetches: 0,
    codex: { limits: CODEX_LIMITS(4, 1), error: null, plan: 'plus', at: Date.now() - 60000 }, codexReads: 0, securityRuns: [], usageAsked: [],
    browser: null, browserAsks: [], launches: [], launchFails: false,
    programs: [], delivered: [], programStops: 0, program: null, deliverOk: true,
    codeRuns: [], codePage: '' }, meter);
  // the meter of a folder of its own (a sign-in profile's, `claudeDir`), and with box.keychain every meter, ~/.claude's
  // too: the real one, on this machine's HOME and files, with its usage endpoint and `security` faked, so neither the
  // network nor the Keychain is reached. box.keychain ((item, options) => a login's token, or none) makes it macOS: a
  // login not in the folder's file is read from the item named for it, none as `security` says it (exit status 44), and
  // a throw as a `security` that failed; each run kept in box.securityRuns. box.usageByToken: what the endpoint answers a
  // login (a reading, as its body; a status; a function, what it gives; else 401), each login asked kept in box.usageAsked
  const realMeterOf = (o) => realMeter.createMeter(Object.assign({}, o, {
    home: machine.home, env: {}, platform: box.keychain ? 'darwin' : 'linux',
    execFileSync: (cmd, args, options) => {
      box.securityRuns.push([cmd, ...args]);
      const login = box.keychain(args[args.indexOf('-s') + 1], options);
      if (!login) throw Object.assign(new Error('security: The specified item could not be found in the keychain.'), { status: 44 });
      return JSON.stringify({ claudeAiOauth: { accessToken: login } });
    },
    request: async (r) => {
      const token = String(r.headers.Authorization).replace(/^Bearer /, ''), a = (box.usageByToken || {})[token];
      box.usageAsked.push(token);
      return typeof a === 'function' ? a() : typeof a === 'number' ? { status: a, headers: {}, body: '' } : a ? JSON.stringify(a) : { status: 401, headers: {}, body: '' };
    },
  }));
  const fakeMeter = {
    claudeDir: box.claudeDir || '/nonexistent/perch-test/.claude', settingsPath: box.settingsPath || '/nonexistent/perch-test/.claude/settings.json',   // a test may point them at a throwaway folder
    // AWS credentials: box.awsCreds; with box.env, the real check, on this machine's HOME and that environment
    bedrockConfigured: () => box.bedrock, awsCredentialsPresent: () => (box.env ? realMeter.createMeter({ home: machine.home, env: box.env }).awsCredentialsPresent() : box.awsCreds), settingsEnv: () => box.settingsEnv || {}, readCredentials: () => (box.login ? { accessToken: box.token || 't' } : null),
    fetchUsage: async () => { box.fetches++; return box.usage; },
    computeCostStats: () => { if (box.cost instanceof Error) throw box.cost; return box.cost; },
    promptCacheMinutes: (backend) => (box.cacheMinutes || ((backend || (box.bedrock ? 'api' : 'subscription')) === 'subscription' ? 60 : 5)),
  };
  const ui = { treeViews: {}, traces: [], statusMessages: [], pendingInputs: [], quickPicks: [], bars: [], warnings: [], infos: [], errors: [], buttons: [], terminals: [], executed: [], contexts: [], answers: [], dialogs: [], picked: undefined, editor: undefined, progress: [], details: [], panels: [], serializers: {}, decorators: [], listeners: { config: [], extensions: [], editor: [], tabs: [], groups: [], closeTerminal: [], folders: [], windowState: [] }, folderConfig: {}, visible: undefined, inputs: [], asked: [], lists: [], opened: [], waiting: [], closedTabs: [], columns: [], group: null, groups: null, version: undefined, editorSettings: {}, configUpdates: [], failConfigUpdate: null, addedGroups: [], untitled: [], shown: [], executedWith: [], commandAnswers: commandAnswers || null, forwarded: [], external: [], copied: [], providers: {}, remote };
  for (const [k, v] of Object.entries(folderConfig || {})) ui.folderConfig[k] = Object.assign({}, v);   // a folder's own settings, from before activation
  // a list with a search box: the test chooses a row, or presses the button on one
  const makeList = () => {
    const on = { accept: [], button: [], hide: [] };
    const qp = { title: '', placeholder: '', busy: false, items: [], activeItems: [], selectedItems: [], shown: false, disposed: false,
      onDidAccept: (f) => { on.accept.push(f); return { dispose() {} }; }, onDidTriggerItemButton: (f) => { on.button.push(f); return { dispose() {} }; }, onDidHide: (f) => { on.hide.push(f); return { dispose() {} }; },
      show() { this.shown = true; }, hide() { if (!this.shown) return; this.shown = false; for (const f of on.hide) f(); }, dispose() { this.disposed = true; },
      // test helpers
      rows() { return this.items.map((i) => [i.label, i.description]); },
      choose(find) { this.selectedItems = [this.items.find(find)].filter(Boolean); for (const f of on.accept) f(); },
      press(find, n) { const item = this.items.find(find); return Promise.all(on.button.map((f) => f({ item, button: item.buttons[n || 0] }))); },
    };
    ui.lists.push(qp); return qp;
  };
  // a box at the top of the window (createInputBox), kept in ui.boxes: there until it is hidden (Esc, another box in its
  // place) or disposed of, onDidHide told of either, once, as VS Code tells it
  ui.boxes = [];
  const makeBox = () => {
    const on = { value: [], accept: [], button: [], hide: [] }, hear = (list) => (f) => { list.push(f); return { dispose() {} }; };
    const b = { title: '', prompt: '', placeholder: '', value: '', valueSelection: undefined, validationMessage: '', buttons: [], busy: false, ignoreFocusOut: false, shown: false, shows: 0, disposed: false,
      onDidChangeValue: hear(on.value), onDidAccept: hear(on.accept), onDidTriggerButton: hear(on.button), onDidHide: hear(on.hide),
      show() { this.shown = true; this.shows++; }, hide() { if (!this.shown) return; this.shown = false; for (const f of on.hide) f(); }, dispose() { this.disposed = true; this.hide(); },
      // test helpers: a text typed, a character at a time; one pasted in place of what is there; Enter; its first button
      type(text) { for (const c of text) { this.value += c; for (const f of on.value) f(this.value); } },
      paste(text) { this.value = text; for (const f of on.value) f(text); },
      enter() { for (const f of on.accept) f(); },
      press() { for (const f of on.button) f(this.buttons[0]); },
    };
    ui.boxes.push(b); return b;
  };
  // an editor tab: a page of its own, which VS Code can hide, focus, close, and bring back after a reload (`back`). It
  // calls every new one active, and says of one that was opened behind a moment later that it isn't. A tab hears of its
  // state only as that has changed since it last did, or as the column of one asked for beside is known
  const makePanel = (viewType, title, show, options, back = false) => {
    const got = [], lefts = []; let onMsg = () => {}, said = false; const gone = [], changed = [];
    const col = show && typeof show === 'object' ? show.viewColumn : show, behind = !!(show && show.preserveFocus);
    let heard = [true, !(back && behind), col < 0 ? undefined : col].join();
    const panel = {
      viewType, title, iconPath: undefined, options, disposed: false, reveals: 0,
      viewColumn: col === -2 ? (ui.panels.filter((x) => !x.disposed).length ? 2 : 2) : col, visible: true, active: !(back && behind),
      webview: { options: {}, cspSource: 'x', html: '', asWebviewUri: (u) => pageUri(u, ui.remote), postMessage: (m) => { const x = JSON.parse(JSON.stringify(m)); if (x.type === 'frame' && x.left) lefts.push(x.left); else got.push(x); return Promise.resolve(true); }, onDidReceiveMessage: (f) => { onMsg = f; return { dispose() {} }; } },
      onDidDispose: (f) => { gone.push(f); return { dispose() {} }; },
      onDidChangeViewState: (f) => { changed.push(f); return { dispose() {} }; },
      reveal(_c, preserveFocus) { this.reveals++; this.visible = true; if (!preserveFocus) focus(this); this.told(); },
      dispose() { if (this.disposed) return; this.disposed = true; this.visible = false; this.active = false; for (const f of gone) f(); },
      // test helpers. askedIn: the column that it was asked for in; VS Code itself doesn't say yet which one a panel
      // made beside (-2) is in. got: all that its page was told, but for the numbers of his leaving the tab (src/stay.js),
      // which are in lefts
      askedIn: col, got, lefts, fire: (m) => onMsg(m),
      events: (sid) => got.filter((m) => m.type === 'event' && (!sid || m.sid === sid)).map((m) => m.ev),
      lastTabs: () => got.filter((m) => m.type === 'tabs').pop(),
      lastMeter: () => (got.filter((m) => m.type === 'meter').pop() || {}).meter,
      lastCodexMeter: () => (got.filter((m) => m.type === 'meter').pop() || {}).codex,
      commands: (kind) => got.filter((m) => m.type === 'commands' && m.kind === kind).map((m) => m.list),
      show(visible, active) { this.visible = visible; if (active) focus(this); else this.active = false; this.told(); },
      told() { said = true; const now = [this.visible, this.active, this.viewColumn].join(); if (now === heard) return; heard = now; for (const f of changed) f({ webviewPanel: this }); },
    };
    if (!behind) focus(panel); else if (!back) Promise.resolve().then(() => { if (!said && !panel.disposed) panel.show(true, false); });
    ui.panels.push(panel);
    return panel;
  };
  // as one comes to the front, VS Code tells the one that was there too, a moment later
  const focus = (p) => {
    for (const x of ui.panels) if (x !== p && x.active) { x.active = false; Promise.resolve().then(() => { if (!x.disposed && !x.active) x.told(); }); }
    p.active = true;
  };
  // a message, its detail, and the buttons it offers (ui.buttons: [message, labels]); the next of ui.answers is what is picked
  const say = (list) => (msg, ...rest) => { list.push(msg); if (rest[0] && typeof rest[0] === 'object' && rest[0].detail) ui.details.push(rest[0].detail); const labels = rest.filter((x) => typeof x === 'string'); if (labels.length) ui.buttons.push([msg, labels]); const a = ui.answers.shift(); return Promise.resolve(a); };
  ui.progressAt = [];   // where each withProgress shows (ProgressLocation); its title and messages are in ui.progress
  const vscodeStub = {
    workspace: { registerTextDocumentContentProvider: (scheme, provider) => { ui.providers[scheme] = provider; return { dispose() {} }; }, openTextDocument: async (uri) => { if (uri === undefined) { const doc = { uri: { scheme: 'untitled', fsPath: 'Untitled-1' }, isUntitled: true, getText: () => '' }; ui.untitled.push(doc); return doc; } return { uri }; }, workspaceFolders: (workspaceFolders || [process.cwd()]).map((fsPath) => ({ uri: { scheme: 'file', authority: '', path: fsPath, fsPath } })), getConfiguration: (section, uri) => section === 'workbench.editor' ? { get: (k) => ui.editorSettings[k] } : ({ get: (name) => { const k = keyIn(section, name), fc = uri && uri.fsPath && ui.folderConfig[uri.fsPath]; if (fc && k in fc) return fc[k]; const all = Object.assign({ 'newTabs': 'sidebar', 'claude.permissionMode': 'default', 'codex.sandboxMode': 'workspace-write', 'codex.approvalPolicy': 'never', 'ideContext': false, 'claude.gatewayEnv': '/nonexistent/perch-test/gateway-env' /* the developer's own gateway file must not reach the tests */, 'otherWindows.enabled': false /* the tests of one window make no socket: twoWindows.js has it on */ }, cfgBox); return k in all ? all[k] : section === 'agenticWorks' && name in all ? all[name] : ''; }, inspect: (name) => { const k = keyIn(section, name); return { globalValue: cfgBox[k], workspaceValue: (ui.workspaceConfig || {})[k], workspaceFolderValue: uri && uri.fsPath ? (ui.folderConfig[uri.fsPath] || {})[k] : undefined }; }, update: async (name, v, target) => { const k = keyIn(section, name); if (ui.failConfigUpdate) throw new Error(ui.failConfigUpdate); ui.configUpdates.push(uri && uri.fsPath ? [k, v, target, uri.fsPath] : [k, v, target]); if (target === 3 && uri && uri.fsPath) (ui.folderConfig[uri.fsPath] = ui.folderConfig[uri.fsPath] || {})[k] = v; else Object.assign(cfgBox, { [k]: v }); for (const f of ui.listeners.config) f(settingsChanged([k])); } }), onDidChangeConfiguration: (f) => { ui.listeners.config.push(f); return { dispose() {} }; }, onDidChangeWorkspaceFolders: (f) => { ui.listeners.folders.push(f); return { dispose() {} }; } },
    window: {
      createOutputChannel: (name) => ({ name, appendLine: (l) => ui.traces.push(l), dispose() {} }),
      setStatusBarMessage: (text, ms) => { ui.statusMessages.push([text, ms]); return { dispose() {} }; },
      registerWebviewViewProvider: (id, p) => { registered[id] = p; return { dispose() {} }; },
      createTreeView: (id, options) => { const v = { id, options, badge: undefined, disposed: false, dispose() { this.disposed = true; } }; ui.treeViews[id] = v; return v; },
      showInformationMessage: say(ui.infos), showWarningMessage: say(ui.warnings), showErrorMessage: say(ui.errors),
      // what was offered is kept in ui.quickPicks; a list that takes several gives back every item the pick matches
      showQuickPick: async (items, o) => { const list = await items; ui.quickPicks.push({ items: list, options: o || {} }); if (!picks.length) return undefined; const p = picks.shift(); return o && o.canPickMany ? list.filter(p) : list.find(p); },
      createQuickPick: () => makeList(),
      createInputBox: () => makeBox(),
      // every editor tab of Perch's: those with a page, and those VS Code has kept without one until they are shown
      tabGroups: { get activeTabGroup() { return ui.group ? ui.group() : this.all[0]; }, get all() { return ui.groups || [...ui.addedGroups, { viewColumn: 2, tabs: [...ui.waiting, ...ui.panels.filter((p) => !p.disposed).map((p) => ({ label: p.title, input: { viewType: 'mainThreadWebview-' + p.viewType } })), { label: 'a.js', input: { uri: {} } }, { label: 'Other', input: { viewType: 'mainThreadWebview-other.view' } }] }]; },   // ui.addedGroups: groups a command has made, left of it
        onDidChangeTabs: (f) => { ui.listeners.tabs.push(f); return { dispose() {} }; },
        // the focus moving from one group to another, no tab opened or closed: VS Code reports only this one
        onDidChangeTabGroups: (f) => { ui.listeners.groups.push(f); return { dispose() {} }; },
        close: async (t) => { ui.closedTabs.push(t.label); const i = ui.waiting.indexOf(t); if (i >= 0) ui.waiting.splice(i, 1); return true; } },
      showTextDocument: async (doc, o) => { ui.shown.push([doc, o]); ui.columns.push(o && o.viewColumn); ui.opened.push([doc.uri.fsPath, o && o.selection ? [o.selection.a, o.selection.c] : null]); },
      showInputBox: (o, token) => new Promise((resolve) => { ui.asked.push(o); if (ui.inputs.length) { resolve(ui.inputs.shift()); return; } ui.pendingInputs.push(resolve); if (token) token.onCancellationRequested(() => { const i = ui.pendingInputs.indexOf(resolve); if (i >= 0) ui.pendingInputs.splice(i, 1); resolve(undefined); }); }),
      createStatusBarItem: (id, align, prio) => { const it = { id, prio, text: '', tooltip: '', shown: false, disposed: false, show() { this.shown = true; }, hide() { this.shown = false; }, dispose() { this.disposed = true; this.shown = false; } }; ui.bars.push(it); return it; },
      withProgress: async (o, task) => { ui.progress.push(o.title); ui.progressAt.push(o.location); return task({ report: (r) => ui.progress.push(r.message) }); },
      showOpenDialog: async (o) => { ui.dialogs.push(o); return ui.picked; },
      createWebviewPanel: (viewType, title, show, options) => makePanel(viewType, title, show, options),
      registerWebviewPanelSerializer: (viewType, z) => { ui.serializers[viewType] = z; return { dispose() {} }; },
      registerFileDecorationProvider: (p) => { ui.decorators.push(p); return { dispose() { ui.decorators.splice(ui.decorators.indexOf(p), 1); } }; },
      get activeTextEditor() { return ui.editor; },
      get visibleTextEditors() { return ui.visible !== undefined ? ui.visible : (ui.editor ? [ui.editor] : []); },
      onDidChangeActiveTextEditor: (f) => { ui.listeners.editor.push(f); return { dispose() {} }; },
      // the window's focus: a test sets state.focused, then calls the listeners, as VS Code does
      state: { focused: true },
      onDidChangeWindowState: (f) => { ui.listeners.windowState.push(f); return { dispose() {} }; },
      // a terminal: what it was opened with, the lines typed into it, how often it was shown; dispose() is its closing, by
      // the user or as the program it runs ends
      createTerminal: (o) => { const t = { o, sent: [], shows: 0, exitStatus: undefined, show() { this.shows++; }, sendText(x) { this.sent.push(x); }, dispose() { if (this.exitStatus) return; this.exitStatus = { code: undefined }; for (const f of ui.listeners.closeTerminal.slice()) f(this); } }; ui.terminals.push(t); return t; },
      onDidCloseTerminal: (f) => { ui.listeners.closeTerminal.push(f); return { dispose() { const i = ui.listeners.closeTerminal.indexOf(f); if (i >= 0) ui.listeners.closeTerminal.splice(i, 1); } }; },
    },
    // setContext is bookkeeping for the menus (perch.gateway), kept apart from the commands a test watches for; jay is not
    // installed unless a test's commandAnswers say it is, so asking it for its projects fails as a missing command does.
    // getCommands lists the part's own commands and the other extensions' in commandAnswers
    commands: { registerCommand: (id, fn) => { commands[id] = fn; return { dispose() {} }; }, getCommands: async () => [...Object.keys(commands), ...Object.keys(ui.commandAnswers || {})], executeCommand: async (id, ...args) => { if (ui.commandAnswers && id in ui.commandAnswers) { ui.executedWith.push([id, ...args]); return ui.commandAnswers[id](...args); } if (ui.answers && id in ui.answers) return ui.answers[id](...args); if (id.startsWith('_agenticWorks.audio.') || id.startsWith('_perch.audio.')) return companion(id, ...args); if (id === 'setContext') { ui.contexts.push(args); return; } if (id === 'gannet.workspaces' || id === 'jay.linkRules' || id === 'jay.openTicket' || id === 'jay.openPage') throw new Error("command '" + id + "' not found"); ui.executed.push(id); ui.executedWith.push([id, ...args]); } },
    env: { clipboard: { writeText: async (t) => { ui.copied.push(t); } }, get remoteName() { return ui.remote && ui.remote.split('+')[0]; }, set remoteName(r) { ui.remote = r; }, uiKind, asExternalUri: async (u) => { ui.forwarded.push(u.path); return u; }, openExternal: async (u) => { ui.external.push(typeof u === 'string' ? u : u.path); return true; } },   // a string as given, as VS Code opens one
    ProgressLocation: { Notification: 15, Window: 10 },
    ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
    extensions: {
      getExtension: (id) => { const e = installed[String(id).toLowerCase()]; const root = e && e.__root ? e.__root : '/ext/' + id; return e ? { extensionUri: { path: root, fsPath: root }, extensionPath: root, packageJSON: e } : undefined; },
      onDidChange: (f) => { ui.listeners.extensions.push(f); return { dispose() {} }; },
    },
    StatusBarAlignment: { Left: 1, Right: 2 },
    get version() { return ui.version || '1.129.1'; },
    TabInputTerminal: class {},
    ViewColumn: { Active: -1, Beside: -2, One: 1, Two: 2, Three: 3 },
    UIKind: { Desktop: 1, Web: 2 },
    QuickPickItemKind: { Separator: -1, Default: 0 },
    ExtensionMode: { Production: 1, Development: 2, Test: 3 },
    ThemeColor: class { constructor(id) { this.id = id; } },
    CancellationTokenSource: class { constructor() { const subs = []; this.token = { isCancellationRequested: false, onCancellationRequested: (f) => { subs.push(f); return { dispose() {} }; } }; this._subs = subs; } cancel() { if (this.token.isCancellationRequested) return; this.token.isCancellationRequested = true; for (const f of this._subs) f(); } dispose() {} },
    ThemeIcon: class { constructor(id) { this.id = id; } },
    Range: class { constructor(a, b, c, d) { Object.assign(this, { a, b, c, d }); } },
    MarkdownString: class { constructor(v) { this.value = v || ''; } appendMarkdown(v) { this.value += v; return this; } appendCodeblock(v) { this.value += '\n```\n' + v + '\n```\n'; return this; } },
    Uri: { file: (p) => ({ path: p, fsPath: p }), parse: (p) => ({ path: p, fsPath: p, toString: () => p }), joinPath: (base, ...parts) => ({ path: [base.path, ...parts].join('/'), fsPath: [base.path, ...parts].join('/') }) },
  };
  Module._load = function (req, parent, isMain) {
    if (req === 'vscode') return vscodeStub;
    if (req === './claudeAgent') return Object.assign({}, realClaudeAgent, { ClaudeAgent: FakeAgent });   // the pure helpers are real
    if (req === './codexAgent') return Object.assign({}, realCodexAgent, { CodexAgent: FakeAgent });   // the pure helpers are real
    // real formatting and summary; ~/.claude's meter a fake machine, a folder's (and every one on the Keychain) the real one, faked at its edges
    if (req === './meter') return Object.assign({}, realMeter, { createMeter: (o) => (box.keychain || (o && o.claudeDir) ? realMeterOf(o || {}) : fakeMeter) });
    if (req === './voice') return { VoiceEngine: FakeEngine, DEFAULT_HOME: '/home/u/.local/share/agentic-works/voice' };
    // the pure helpers are real
    if (req === './codeIndex') return Object.assign({}, realCodeIndex, { CodeIndex: FakeCodeIndex });
    // where a sign-in's page opens (note 230): the machine's browser as box.browser says, a plan or a function of what
    // was asked (none by default, so that a sign-in opens as before), each ask kept in box.browserAsks; a browser's
    // start kept in box.launches, starting unless box.launchFails. No browser is ever started
    if (req === './signInBrowser') return Object.assign({}, realSignInBrowser, {
      planOpening: async (o) => { box.browserAsks.push({ email: o.email, privateWindow: !!o.privateWindow }); return (typeof box.browser === 'function' ? box.browser(o) : box.browser) || null; },
      launch: async (argv) => { box.launches.push(argv); return !box.launchFails; },
    });
    // the company's sign-in program (note 821), never run: each start kept in box.programs ({ argv, env, timeoutMs }),
    // its end box.program's (a value, a function of its argv, or a promise; null, as by default: one that runs until
    // the sign-in is over), each stop counted in box.programStops. It has started unless its end is a value with an
    // error (one that isn't there, say); one that ends later, by a promise, has; box.programStarted, when set, is its
    // start's answer instead (a promise, for one told later). A callback requested is kept in box.delivered, and
    // answered unless box.deliverOk is false. The address helpers are real
    if (req === './signInProgram') return Object.assign({}, realSignInProgram, {
      startSignInProgram: (argv, o = {}) => {
        box.programs.push({ argv, env: o.env, timeoutMs: o.timeoutMs });
        const end = typeof box.program === 'function' ? box.program(argv) : box.program;
        const done = end == null ? new Promise(() => {}) : Promise.resolve(end).then((r) => Object.assign({ code: null, signal: null, error: '', stopped: false, out: '' }, r));
        const started = Promise.resolve(box.programStarted !== undefined ? box.programStarted : !(end && typeof end.then !== 'function' && end.error));
        return { started, done, stop: () => { box.programStops++; } };
      },
      deliverCallback: async (url) => { box.delivered.push(url); return box.deliverOk !== false; },
    });
    // a sign-in that ends with a code (note 230, "A sign-in in a browser window"), never run: each start kept in
    // box.codeRuns, with the codes it is given and how often it is stopped. Its page is box.codePage (a value, or a
    // promise): none by default, as of a program that writes none. A test has it answer: says(text), still waiting for a
    // code; ends({ code, said }), over, as a stop ends it unless box.codeStays. The rule for a whole code is real
    if (req === './signInCode') return Object.assign({}, realSignInCode, {
      startCodeSignIn: (argv, o = {}) => {
        const run = { argv, env: o.env, pageWaitMs: o.pageWaitMs, given: [], stops: 0, over: false };
        let settle, answer = () => {};
        const done = new Promise((r) => { settle = r; });
        run.says = (said) => answer({ over: false, said });
        run.ends = (r) => { if (run.over) return; run.over = true; const e = Object.assign({ code: 0, signal: null, error: '', stopped: false, said: '' }, r); settle(e); answer({ over: true, said: e.said }); };
        box.codeRuns.push(run);
        return { page: Promise.race([box.codePage, done.then(() => '')]), done,
          give: (code) => new Promise((r) => { run.given.push(code); answer = r; }),
          stop: () => { if (run.over || run.stops) return; run.stops++; if (!box.codeStays) run.ends({ code: 143, stopped: true }); } };
      },
    });
    if (req === './sessionStore') return fakeStore;
    if (req === './codexMeter') return { ...origLoad.call(this, req, parent, isMain), readCodexUsage: () => { box.codexReads++; if (box.codex instanceof Error) throw box.codex; return box.codex; } };
    // the machine's Codex login: box.codexLoggedIn (true unless said otherwise); a wait for it logs in at once, or when
    // box.codexLoginHold settles, and is counted. Its sign-in ending first (o.until: its terminal closed) ends it unlogged
    if (req === './explorer') { const give = (k) => (o) => { (box.explorerLists = box.explorerLists || []).push([k, o]); return (box[k] || []).map((x) => Object.assign({}, x)); }; return { listSkills: give('skills'), listMcp: give('mcp'), listAgents: give('agents'), listCommands: give('commands'), skillHead: () => ({}), listRules: origLoad.call(this, req, parent, isMain).listRules /* the real one: the test's home and company file */, ruleTarget: origLoad.call(this, req, parent, isMain).ruleTarget /* its lines' own */, listCompanySkills: origLoad.call(this, req, parent, isMain).listCompanySkills /* the real one too */, yourNames: origLoad.call(this, req, parent, isMain).yourNames /* reads the test's home */, skillsOff: origLoad.call(this, req, parent, isMain).skillsOff /* and so does this */, allSkills: origLoad.call(this, req, parent, isMain).allSkills /* and this */ }; }
    // the skills Codex loads: box.codexSkills, or no Codex on this computer (null); an Error is thrown
    if (req === './codexSkills') return { listCodexSkills: (o) => { (box.explorerLists = box.explorerLists || []).push(['codexSkills', o]); if (box.codexSkills instanceof Error) throw box.codexSkills; return box.codexSkills ? box.codexSkills.map((x) => Object.assign({}, x)) : null; } };
    if (req === './codexAuth') return Object.assign({}, origLoad.call(this, req, parent, isMain), { codexHome: () => box.codexHome || '/home/me/.codex', loggedIn: () => box.codexLoggedIn !== false, authStamp: () => (box.codexLoggedIn === false ? null : box.codexStamp === undefined ? 'stamp-1' : box.codexStamp), waitForLogin: async (o) => {
        box.codexWaits = (box.codexWaits || 0) + 1; box.codexWaitSince = o && o.since; box.codexWaitUntil = !!(o && o.until);
        if (box.codexLoginHold) {
          const ended = await Promise.race([Promise.resolve(box.codexLoginHold).then(() => false), ...(o && o.until ? [Promise.resolve(o.until).then(() => true)] : [])]);
          if (ended) return false;
        }
        box.codexLoggedIn = true; box.codexStamp = 'stamp-new-' + box.codexWaits; return true;
      },
      // the browser sign-in: what program was run, and the page it printed; box.codexLoginFails makes it fail to start
      startLogin: async (program) => { (box.codexLogins = box.codexLogins || []).push(program); if (box.codexLoginFails) throw new Error(box.codexLoginFails); return { url: 'https://auth.openai.com/oauth/authorize?client_id=x&redirect_uri=http%3A%2F%2Flocalhost%3A1455%2Fauth%2Fcallback', child: { kill() { box.codexKilled = (box.codexKilled || 0) + 1; } } }; } });
    if (req === './models') return { ...realModels, loadCodexModels: () => { loads.codex++; if (cats.codex instanceof Error) throw cats.codex; return cats.codex; }, loadClaudeModels: async (o) => { loads.claude++; (knobs.claudeLoads = knobs.claudeLoads || []).push(o); const c = typeof cats.claude === 'function' ? await cats.claude(o) : cats.claude; if (c instanceof Error) throw c; return c; } };
    return origLoad.call(this, req, parent, isMain);
  };
  delete require.cache[require.resolve('../src/extension.js')];
  delete require.cache[require.resolve('../src/meterHost.js')];
  delete require.cache[require.resolve('../src/voiceHost.js')];
  delete require.cache[require.resolve('../src/profilePanel.js')];   // the panel's modes, loaded with this install's fakes too
  delete require.cache[require.resolve('../src/profileActions.js')];   // a profile row's actions, with this install's vscode
  // the machine's search switches (CODEINDEX_SWITCHES): a test's own file when it set one, else a throwaway that no test shares,
  // so the developer's own file is never read or written
  const ownSwitches = !process.env.CODEINDEX_SWITCHES;
  if (ownSwitches) process.env.CODEINDEX_SWITCHES = require('path').join(tempDir('perch-switches-'), 'codebase-search.json');
  const ext = require('../src/extension.js');
  const memento = makeMemento(state);
  // a dump of the window's saved state carries this machine, for a reload; not enumerable, so no comparison sees it
  const dump = memento._dump;
  memento._dump = () => Object.defineProperty(dump(), MACHINE, { value: machine });
  const globalState = makeMemento(globals);
  const secrets = Object.assign(new Map(), { get: async function (k) { return this.has(k) ? Map.prototype.get.call(this, k) : undefined; }, store: async function (k, v) { Map.prototype.set.call(this, k, v); }, delete: async function (k) { Map.prototype.delete.call(this, k); } });
  if (meter && meter.secrets) for (const [k, v] of Object.entries(meter.secrets)) Map.prototype.set.call(secrets, k, v);
  const context = { subscriptions: [], workspaceState: memento, globalState, secrets, extensionUri: { path: '/ext/fennets.perch' }, globalStorageUri: { fsPath: storageDir() }, ...contextFields };
  const perch = ext.activate(context);
  // the Sessions list is read from disk, which no number of ticks waits for: `listed` waits until each one asked for was
  // sent, or left for a later one, and so are those that its own reading asks for, and the one that the window has put
  // off for a moment (sendSessions). Where the test's clock stands, that moment never comes: it is waited for a while only
  const lists = new Set();
  for (const name of ['sendPast', 'tellSessions']) {
    const send = perch[name];
    perch[name] = (...a) => { const p = send.apply(perch, a), done = () => lists.delete(p); lists.add(p); p.then(done, done); return p; };
  }
  const soon = async () => { for (let i = 0; i < 60 && perch.timers && perch.sessionsSoon; i++) await new Promise((r) => { realWait(r, 5); }); };
  const listed = async () => { do { await flush(); await flush(); await soon(); await Promise.all(lists); await flush(); await flush(); } while (lists.size); };
  if (ownSwitches) delete process.env.CODEINDEX_SWITCHES;
  // Agentic Works Audio is brought in a while after the window starts (note 260): that it was asked for is kept, and
  // its timer cleared, so no test is reached by it. A test that wants it calls perch.voice.bringIn
  const bringInScheduled = !!perch.voice.bringInTimer;
  clearTimeout(perch.voice.bringInTimer); perch.voice.bringInTimer = null;
  // headless runs of claude (a tab's topic, a TL;DR) never reach a real program: this one ends at once, saying nothing,
  // so a topic is left as it was. A test that wants to see them puts its own in its place.
  perch.spawnClaude = () => { const { EventEmitter } = require('events'); const c = new EventEmitter(); c.stdout = new EventEmitter(); c.stderr = new EventEmitter(); c.kill = () => {}; setImmediate(() => c.emit('close', 0, null)); return c; };
  // so is a program's plugin list (note 251): nothing known, until a test of it takes this away (delete perch.readInstalled)
  perch.readInstalled = async () => null;
  const changeConfig = (patch) => { Object.assign(cfgBox, patch); for (const f of ui.listeners.config) f(settingsChanged(Object.keys(patch))); };
  // the editor tabs that VS Code brings back as the window starts again: one that waits, with no page, until it is
  // shown; and one that is, or is the one in front, given to the extension with what its page had VS Code keep
  const waitingTab = (label, { type = 'perch.session', column = 2 } = {}) => { const t = { label, input: { viewType: `mainThreadWebview-${type}` }, group: { viewColumn: column } }; ui.waiting.push(t); return t; };
  const restorePanel = (sid, title, type = 'perch.session', { active = false } = {}) => { const p = makePanel(type, title || 'restored', { viewColumn: 2, preserveFocus: !active }, {}, true); ui.serializers[type].deserializeWebviewPanel(p, sid === undefined ? undefined : { sid }); return p; };
  const changeExtensions = (patch) => { for (const [k, v] of Object.entries(patch)) { if (v) installed[k] = v; else delete installed[k]; } for (const f of ui.listeners.extensions) f(); };
  const tabsChanged = (e) => { for (const f of ui.listeners.tabs) f(Object.assign({ opened: [], closed: [], changed: [] }, e)); };
  // the machine's profile list as its file holds it, or null when there is none
  const profilesNow = () => { try { return JSON.parse(require('fs').readFileSync(machine.profilesFile, 'utf8')); } catch (_) { return null; } };
  return { ext, context, perch, listed, registered, commands, memento, globalState, secrets, picks, cats, loads, box, ui, ibox, changeConfig, changeExtensions, restorePanel, waitingTab, tabsChanged, vbox, abox, store, vscode: vscodeStub, home: machine.home, profilesFile: machine.profilesFile, profiles: profilesNow, bringInScheduled };
}

/** The side bar's page. `remote`: as install's, of the window that it is in. */
function fakeView({ remote } = {}) {
  const got = []; let onMsg, onDispose, onVisible;
  return { got, fire: (m) => onMsg(m), destroy: () => onDispose(), reveal: () => { if (onVisible) onVisible(); },
    past: () => (got.filter((m) => m.type === 'past').pop() || null),
    events: (sid) => got.filter((m) => m.type === 'event' && m.sid === sid).map((m) => m.ev),
    lastTabs: () => got.filter((m) => m.type === 'tabs').pop(),
    lastMeter: () => (got.filter((m) => m.type === 'meter').pop() || {}).meter,
    lastCodexMeter: () => (got.filter((m) => m.type === 'meter').pop() || {}).codex,
    lastCodex: () => (got.filter((m) => m.type === 'meter').pop() || {}).codex,
    lastBudget: () => (got.filter((m) => m.type === 'budget').pop() || {}).budget,
    commands: (kind) => got.filter((m) => m.type === 'commands' && m.kind === kind).map((m) => m.list),
    tab: (id) => (got.filter((m) => m.type === 'tabs').pop().tabs.find((x) => x.id === id)),
    view: { webview: { options: {}, cspSource: 'x', html: '', asWebviewUri: (u) => pageUri(u, remote), postMessage: (m) => got.push(JSON.parse(JSON.stringify(m))), onDidReceiveMessage: (f) => { onMsg = f; } }, onDidDispose: (f) => { onDispose = f; }, onDidChangeVisibility: (f) => { onVisible = f; }, visible: true, show() {} } };
}

module.exports = { install, fakeView, created, engines, FakeAgent, flush, CATALOGS, CODEX_LIMITS, knobs, PRICES, DEFAULT_PROFILES };
