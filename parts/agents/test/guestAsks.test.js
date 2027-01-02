'use strict';
// What a click opens in VS Code, opened in the window of the click (note 225): src/asks.js, and what the host hands
// down with each click. One host on the stubs is the office, whose chats made-up guests show, as in guestPages.test.js;
// another, on its own, is the window that is asked. No model calls: the agents are fakes.
// a run that stops before it prints 'GUEST ASKS OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
// every activation writes under HOME, so the run has a HOME of its own before anything is required, and no folder of a
// developer's
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'perch-asks-'));
for (const k of ['CLAUDE_CONFIG_DIR', 'AGENTIC_WORKS_USAGE_DIR', 'AGENTIC_WORKS_LIMITS_DIR', 'AWS_PROFILE', 'AWS_REGION']) delete process.env[k];
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { install, fakeView, flush } = require('./stubs');
const { here, there, createAsker, answerAsk } = require('../src/asks');
const { ownVersion } = require('../src/codeIndex');
const NeedsRule = require('../src/needsRule');
const RuleLines = require('../src/ruleLines');
const TodoOffer = require('../src/todoOffer');
const TodoTime = require('../src/todoTime');
const Topic = require('../src/topic');

const settle = async (n = 8) => { for (let i = 0; i < n; i++) await flush(); };
const onPlatform = async (platform, f) => { const was = Object.getOwnPropertyDescriptor(process, 'platform'); Object.defineProperty(process, 'platform', { value: platform }); try { return await f(); } finally { Object.defineProperty(process, 'platform', was); } };

/** A window connected to this one, as src/windowLink.js gives it; `sent` has all it was sent, as it comes there. */
const guest = (pid, x = {}) => {
  const sent = [];
  return { pid, version: '1.2.0', number: 1, window: 'works', how: 'browser', same: true, sent, ...x,
    send: (m) => { sent.push(JSON.parse(JSON.stringify(m))); return true; },
    posts: (page) => sent.filter((m) => m.t === 'post' && m.page === page).map((m) => m.msg),
    of: (t) => sent.filter((m) => m.t === t),
    /** What it was asked, each as [page, ask, args]. */
    asks: () => sent.filter((m) => m.t === 'ask').map((m) => [m.page, m.ask, m.args]) };
};

/** This window, named works, on a new machine and with its tabs in editors. `options` are install's. */
async function office({ config, ...options } = {}) {
  const m = install(undefined, { config: { newTabs: 'editor', ...config }, ...options }); await settle();
  m.vscode.workspace.name = 'works';
  const { guests } = m.perch;
  const o = {
    m, guests, perch: m.perch, ui: m.ui,
    /** A new chat in a tab of its own, with its page (`panel`). */
    tab(kind = 'Claude') { const s = m.commands['perch.new' + kind](), panel = m.ui.panels.at(-1); panel.fire({ type: 'ready' }); return { s, sid: s.id, panel }; },
    /** What a page in another window says. */
    say: (g, page, msg) => guests.said(g, { t: 'say', page, msg }),
    /** What a window sends to have a page of chat `sid`. */
    open: (g, sid, x = {}) => guests.said(g, { t: 'open', page: null, next: 'k1', chat: sid, have: null, puts: 0, csp: 'https://web', base: 'https://web/r', remotes: [], seen: { visible: true, active: true }, ...x }),
    /** Page `key` of chat `sid`, shown by `g` and ready; `g.sent` begins after that. */
    page(g, sid, key = 'k1') { o.open(g, sid, { next: key }); o.say(g, key, { type: 'ready' }); g.sent.length = 0; },
    /** What `g` answers, `x`, to the ask it was sent last, or to the one `at` there. */
    answer: (g, x = {}, at = -1) => guests.said(g, { t: 'answer', id: g.of('ask').at(at).id, ...x }),
    /** The lines the log has got since the last call. */
    logged: () => m.ui.traces.splice(0).filter((l) => l.includes('other windows:')),
  };
  return o;
}
/** The log's line for an answer to ask `name` that doesn't fit, or, with `event`, for such an event on the way. */
const misfit = (name, event = false) => `left an ask's ${event ? 'event' : 'answer'}, "${name}": it doesn't fit`;
/** The window that is asked, by window `4711`, for a page of a chat there; `over` has what it says to that besides. */
async function asked(options) {
  const o = await office(options), sent = [], logs = [], over = [], from = { pid: 4711, window: 'works', how: 'desktop', send: (m) => { over.push(m); return true; } };
  const send = (m) => { sent.push(JSON.parse(JSON.stringify(m))); return true; };
  const ask = (name, args, id = 'a1') => answerAsk(o.perch.uiOf(null), { t: 'ask', id, page: 'k1', ask: name, args }, send, { from, log: (l) => logs.push(l) });
  /** What `name` is answered; that and nothing else is sent, and nothing is logged. The window that asked takes it. */
  const value = async (name, args) => {
    sent.length = 0; logs.length = 0; await ask(name, args);
    assert.deepStrictEqual([sent.length, sent[0].t, sent[0].id, logs], [1, 'answer', 'a1', []], name);
    const { t: _, id: __, ...x } = sent[0];
    assert.deepStrictEqual([await there(async () => x.value, { log: (l) => logs.push(l) })[name](args, { onMore() {} }), logs], [x.value, []], name);
    return x;
  };
  return { ...o, sent, logs, over, ask, value };
}
/** A folder of files: `file` makes one there, by its name, and gives its path. */
const files = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-asks-files-'));
  return { dir, file: (name, text = name) => { const f = path.join(dir, name); fs.writeFileSync(f, text); return f; } };
};
const kinds = (msgs) => msgs.map((x) => (x.type === 'event' ? x.ev.kind : x.type));
const events = (msgs) => msgs.filter((x) => x.type === 'event').map((x) => x.ev);
const inBox = (msgs) => events(msgs).filter((ev) => ['insert', 'append', 'line', 'fill'].includes(ev.kind));
const paths = (b) => b.chips.map((c) => c.path);

const LISTS = ['infos', 'warnings', 'errors', 'quickPicks', 'asked', 'dialogs', 'opened', 'external', 'copied', 'terminals', 'progress', 'lists', 'statusMessages', 'forwarded'];
/** What a window has shown its own user, and done on the computer they sit at. */
const screen = ({ m: { ui, abox } }) => ({ ...Object.fromEntries(LISTS.map((k) => [k, ui[k].length])), executed: ui.executed.filter((id) => !/EditorGroup$/.test(id)).length, microphone: abox.calls.length,
  panels: ui.panels.map((p) => `${p.viewType}, ${p.active ? 'in front' : 'behind'}, shown ${p.reveals}`) });
/** What is new there: the lists that have grown, and each panel made, shown again or put behind another. */
const news = (was, is) => [...Object.keys(is).filter((k) => k !== 'panels' && is[k] !== was[k]), ...is.panels.filter((p, i) => p !== was.panels[i])];
const MADE = ['perch.session, behind, shown 0'];   // a tab made, that didn't take the focus

// where each message of a chat's page goes when the page is another window's: to the chat, to the page's own box, back
// to the page, or in an ask to its window, by the ask's name
const WHERE = {
  chat: ['stop', 'stopTask', 'permission', 'setMode', 'setEffort', 'setModel', 'setChoice', 'setFast', 'setIde', 'setPack', 'installPack', 'packCard', 'profileModels', 'setProfile',
    'meterRefresh', 'budgetRefresh', 'setTopic', 'secretAllow', 'searchPause', 'searchBack', 'offer'],
  box: ['send', 'chipRemove', 'atQuery', 'atPick', 'drop', 'unqueue'],
  page: ['ready', 'findFiles', 'subagentUsage', 'indexStatus', 'allSessions', 'renameListed', 'deleteListed', 'renameProfile', 'moveProfile', 'profileDue', 'moveGroup', 'renameGroup', 'newGroup'],
  ask: { attach: 'files', open: 'showFile', openPage: 'openAddress', openTicket: 'openAddress', openExternal: 'openAddress', usagePage: 'openAddress', copy: 'copy', rename: 'input',
    switchVendor: 'message', secretFolderOff: 'message', searchToggle: 'message', searchFolder: 'message', new: 'showChat', forkAt: 'showChat', openRecent: 'showChat', openOther: 'showChat',
    addProfile: 'page', openConnections: 'page', meterLogin: 'page', budgetSignIn: 'page', openPermissions: 'page', voiceStart: 'dictate', voiceStop: 'dictate', voiceCancel: 'dictate' },
  // what this window's own pages say of its tabs and its side bar: nothing comes of it
  notHere: ['activate', 'close', 'pastRefresh', 'skillChoice', 'catalogChoice', 'trimChoice', 'trimSettings', 'explorerTab', 'renamePast', 'forkPast', 'openPast', 'sideBarNarrow',
    'ruleSwitch', 'ruleOpen', 'keepChoice', 'keepSettings', 'repoSwitch', 'repoServer', 'todo'],
};
// and each button under a note (noteAction)
const NOTES = {
  chat: ['groupCancel', 'groupContinue', 'gatewayLeave', 'claudeSubscription', 'claudeApi', 'codexChatgpt'],
  page: ['secretShow', 'secretNotSecret'],
  ask: { handoffPreview: 'showText', needsYouRule: 'showFile', 'profileSignIn:': 'page', gatewayFile: 'page', 'gatewayFile:': 'page', gatewayKey: 'page', connectClaude: 'page', claudeSettings: 'page',
    claudeLogin: 'page', claudeRelogin: 'page', codexLogin: 'page', codexDevice: 'page' },
};

const USAGE = 'https://ai.example.com/usage', GATEWAY = 'https://public.example.com/llm-api';
const HOME_P = { id: 'p-home', name: 'claude (personal)', vendor: 'claude', way: 'signIn', folder: '~/.claude' }, CHATGPT = { id: 'p-chatgpt', name: 'codex', vendor: 'codex', way: 'chatgpt' };
const FAR = { id: 'p-gw', name: 'Acme gateway', vendor: 'claude', way: 'gateway' };
const signedOut = ({ m }) => { m.box.login = false; m.box.codexLoggedIn = false; };
const OFFER = { level: 'info', text: 'Perch: Claude and Codex tabs can search this workspace by keywords (codebase search). Install search by meaning as well? About 300 MB, once, in ~/.local/share/agentic-works/codeindex; the code never leaves this machine.', buttons: ['Install', 'Not Now', 'Turn Off'] };
const CODE_RULE = RuleLines.codeRuleDoc('teams.oneToOne');
const askName = (value) => ({ title: 'Rename session', value, prompt: 'The name is saved with the session, so it is the same wherever the session is listed.', empty: 'A name cannot be empty.' });

/**
 * What opens something: a message (or `note`, a button's action), what has to be so for it (`so`), the ask it comes to,
 * with its arguments, whether a tab is made for it (`makes`), and what shows here when the chat's own page says it
 * (`shows`, one of what is new on the screen, by how that begins; '' where nothing does).
 */
const CLICKS = [
  { type: 'attach', ask: 'files', args: ({ s, dir }) => ({ title: `Add to the message in ${s.title}`, placeHolder: `Add files or folders to the message in ${s.title}`, folder: dir }), shows: 'quickPicks' },
  { type: 'open', target: 'a.js#L3-L5', ask: 'showFile', args: ({ a }) => ({ file: a, from: 3, to: 5, listed: false }), shows: 'opened' },
  { type: 'open', target: 'a.js', listed: true, ask: 'showFile', args: ({ a }) => ({ file: a, from: 0, to: 0, listed: true }), shows: 'opened' },
  { type: 'open', target: 'agentic-works:/topic-rule.md', listed: true, ask: 'showText', args: () => ({ text: Topic.defaultRule(), language: 'markdown' }), shows: 'executed' },
  { type: 'open', target: 'agentic-works:/needs-you-rule.md', ask: 'showText', args: () => ({ text: NeedsRule.defaultRule(), language: 'markdown' }), shows: 'executed' },
  { type: 'open', target: 'agentic-works:/todo-alert-rule.md', ask: 'showText', args: () => ({ text: TodoTime.ruleDoc(), language: 'markdown' }), shows: 'executed' },
  { type: 'open', target: 'agentic-works:/todo-offer-rule.md', ask: 'showText', args: () => ({ text: TodoOffer.ruleDoc(), language: 'markdown' }), shows: 'executed' },
  { type: 'open', target: CODE_RULE, ask: 'showText', args: () => ({ text: RuleLines.codeRule(CODE_RULE), language: 'markdown' }), shows: 'executed' },
  { type: 'open', target: 'no-such.js:7', ask: 'message', args: () => ({ level: 'warn', text: 'Perch: no-such.js is not a file in this workspace.' }), shows: 'warnings' },
  { type: 'openPage', url: 'https://acme.example/wiki/1', ask: 'openAddress', args: () => ({ url: 'https://acme.example/wiki/1' }), shows: 'external' },
  { type: 'openTicket', key: 'DEMO-1', url: 'https://acme.example/browse/DEMO-1', ask: 'openAddress', args: () => ({ url: 'https://acme.example/browse/DEMO-1' }), shows: 'external' },
  { type: 'openTicket', key: 'DEMO-1', ask: 'openAddress', args: () => ({ ticket: 'DEMO-1' }), shows: '' },
  { type: 'openExternal', url: 'https://claude.ai/settings/usage', ask: 'openAddress', args: () => ({ url: 'https://claude.ai/settings/usage', browser: true }), shows: 'external' },
  { type: 'usagePage', so: ({ perch }) => { perch.companyGateway = () => ({ name: 'Acme Gateway', baseUrls: [GATEWAY], usagePage: USAGE }); }, ask: 'openAddress', args: () => ({ url: USAGE, browser: true }), shows: 'external' },
  { type: 'copy', text: 'npm test', ask: 'copy', args: () => ({ text: 'npm test' }), shows: 'copied' },
  { type: 'rename', ask: 'input', args: ({ s }) => askName(s.title), shows: 'asked' },
  { type: 'switchVendor', kind: 'codex', model: null, so: ({ s }) => s.send('hold on'), ask: 'message', args: ({ s }) => ({ level: 'info', text: `Perch: "${s.title}" is working. Switch once its turn has ended.` }), shows: 'infos' },
  { type: 'secretFolderOff', ask: 'message', args: ({ dir }) => ({ level: 'info', text: `Perch: the secret check is off for ${path.basename(dir)}.` }), shows: 'infos' },
  { type: 'secretFolderOff', options: { workspaceFolders: [] }, ask: 'message', args: () => ({ level: 'info', text: 'Perch: there is no folder open to turn the secret check off for; set agents.secretCheck.enabled in your settings.' }), shows: 'infos' },
  { type: 'secretFolderOff', so: ({ m }) => { m.ui.failConfigUpdate = 'it is read-only'; }, ask: 'message', args: ({ dir }) => ({ level: 'error', text: `Perch: the setting for ${path.basename(dir)} could not be written: it is read-only` }), shows: 'errors' },
  { type: 'searchToggle', options: { codeIndex: { usable: true } }, ask: 'message', args: () => OFFER, shows: 'infos' },
  { type: 'searchFolder', root: '/work/app', on: true, so: ({ perch }) => { perch.searchFolders = () => [{ root: '/work/app' }]; perch.writeCopy = () => { throw new Error('it is read-only'); }; },
    ask: 'message', args: () => ({ level: 'error', text: 'Perch: the switch for app could not be written: it is read-only' }), shows: 'errors' },
  { type: 'searchBack', root: '/work/app', so: ({ perch }) => { perch.searchFolders = () => [{ root: '/work/app' }]; perch.writeCopy = () => { throw new Error('it is read-only'); }; },
    ask: 'message', args: () => ({ level: 'error', text: 'Perch: the switch for app could not be written: it is read-only' }), shows: 'errors' },
  { type: 'offer', do: 'add', text: 'Merge PR 12', so: ({ s }) => { s.offer.take = () => { throw new Error('it is read-only'); }; },
    ask: 'message', args: () => ({ level: 'error', text: 'Perch: the to-do "Merge PR 12" could not be saved: it is read-only' }), shows: 'errors' },
  { type: 'new', kind: 'codex', ask: 'showChat', args: ({ perch }) => ({ sid: perch.sessions.at(-1).id }), makes: true, shows: 'perch.session, in front' },
  { type: 'new', kind: 'claude', profile: 'p-home', name: 'Keys', model: 'haiku', ask: 'showChat', args: ({ perch }) => ({ sid: perch.sessions.at(-1).id }), makes: true, shows: 'perch.session, in front' },
  { type: 'new', kind: 'claude', profile: 'p-none', ask: 'message', args: () => ({ level: 'warn', text: 'Perch: that profile is no longer listed.' }), shows: 'warnings' },
  { type: 'new', kind: 'claude', group: 'Acme', ask: 'message', args: () => ({ level: 'warn', text: 'Perch: that group is no longer listed.' }), shows: 'warnings' },
  { type: 'forkAt', session: 'sess-a', at: 'u-1', title: '', so: ({ s }) => { s.agentSessionId = 'sess-a'; }, ask: 'showChat', args: ({ perch }) => ({ sid: perch.sessions[1].id }), makes: true, shows: 'perch.session, in front' },
  { type: 'forkAt', session: 'sess-before', at: 'u-1', ask: 'message', args: () => ({ level: 'warn', text: 'Perch: that answer is from an earlier conversation of this tab.' }), shows: 'warnings' },
  { type: 'forkAt', session: 'sess-a', at: 'u-1', so: ({ s, m }) => { s.agentSessionId = 'sess-a'; m.store.failFork = 'the disk is full'; }, ask: 'message', args: () => ({ level: 'error', text: 'Perch: the disk is full' }), shows: 'errors' },
  { type: 'openRecent', key: 'claude:s1', so: ({ perch, e, sid }) => Promise.all([e, perch.panels.get(sid)].map((x) => perch.sendRecent(x))), ask: 'showChat', args: ({ perch }) => ({ sid: perch.sessions.at(-1).id }), makes: true, shows: 'perch.session, in front' },
  // a chat of a window that this one doesn't know: that of the click may. Here, he is told so
  { type: 'openOther', pid: 4811, chat: 'other', ask: 'showChat', args: () => ({ pid: 4811, sid: 'other' }), shows: 'warnings' },
  { type: 'addProfile', ask: 'page', args: () => ({ name: 'addProfile', vendor: 'claude' }), shows: 'perch.connectClaude, in front' },
  { type: 'openConnections', ask: 'page', args: () => ({ name: 'connections', profile: 'p-home' }), shows: 'executed' },
  { type: 'openConnections', so: ({ s }) => { s.profile = ''; }, ask: 'page', args: () => ({ name: 'connections' }), shows: 'executed' },
  { type: 'meterLogin', ask: 'page', args: () => ({ name: 'meterLogin', profile: 'p-home' }), shows: 'terminals' },
  { type: 'budgetSignIn', so: ({ perch, s }) => { perch.budgetApplies = () => true; s.onWindowGateway = () => true; perch.syncBudget(); }, ask: 'page', args: () => ({ name: 'budgetSignIn' }), shows: '' },
  { type: 'openPermissions', ask: 'page', args: ({ sid }) => ({ name: 'permissions', chat: sid }), shows: 'perch.permissions, in front' },
  { type: 'voiceStart', ask: 'dictate', args: () => ({ do: 'start' }), shows: 'microphone' },
  { type: 'voiceStop', ask: 'dictate', args: () => ({ do: 'stop' }), shows: '' },
  { type: 'voiceCancel', ask: 'dictate', args: () => ({ do: 'cancel' }), shows: '' },
  { note: 'handoffPreview', so: ({ s }) => { s.handoff = { text: 'What was said.' }; }, ask: 'showText', args: () => ({ text: 'What was said.', language: 'markdown' }), shows: 'opened' },
  { note: 'handoffPreview', ask: 'message', args: () => ({ level: 'info', text: 'Perch: the conversation went with the first message after the switch; the agent has it now.' }), shows: 'infos' },
  { note: 'needsYouRule', so: () => { fs.mkdirSync(NeedsRule.ruleDir(), { recursive: true }); fs.writeFileSync(NeedsRule.ruleFile(), 'Lunch invites never need me.\n'); }, ask: 'showFile', args: () => ({ file: NeedsRule.ruleFile(), from: 0, to: 0, listed: false }), shows: 'opened' },
  { note: 'needsYouRule', so: () => { fs.mkdirSync(NeedsRule.ruleFile(), { recursive: true }); }, ask: 'message', args: () => ({ level: 'warn', text: /^Perch: your rule for Needs you could not be opened\. EISDIR/ }), shows: 'warnings' },
  { note: 'profileSignIn:p-home', ask: 'page', args: () => ({ name: 'signIn', profile: 'p-home' }), shows: 'terminals' },
  { note: 'gatewayFile', ask: 'page', args: ({ gw }) => ({ name: 'gatewayFile', file: gw }), shows: 'opened' },
  { note: 'gatewayFile:p-gw', ask: 'page', args: ({ own }) => ({ name: 'gatewayFile', file: own }), shows: 'opened' },
  { note: 'gatewayFile', options: { config: { 'claude.gatewayEnv': '/dev/null/env' } }, ask: 'message', args: () => ({ level: 'error', text: /^Perch: could not create \/dev\/null\/env\. EEXIST/ }), shows: 'errors' },
  { note: 'gatewayKey', so: ({ s }) => { s.onWindowGateway = () => true; }, ask: 'page', args: () => ({ name: 'gatewayKey' }), shows: 'perch.gatewaySetup, in front' },
  { note: 'gatewayKey', so: ({ s }) => { s.profile = 'p-gw'; }, ask: 'page', args: () => ({ name: 'gatewayKey', profile: 'p-gw' }), shows: 'perch.connectClaude, in front' },
  { note: 'gatewayKey', ask: 'page', args: () => ({ name: 'connectClaude' }), shows: 'executed' },
  { note: 'connectClaude', ask: 'page', args: () => ({ name: 'connectClaude' }), shows: 'executed' },
  { note: 'claudeSettings', ask: 'page', args: ({ settings }) => ({ name: 'settingsFile', file: settings }), shows: 'opened' },
  { note: 'claudeSettings', so: ({ m }) => { m.perch.meter.meter.settingsPath = '/dev/null/settings.json'; }, ask: 'message', args: () => ({ level: 'error', text: /^Perch: could not create \/dev\/null\/settings\.json\. EEXIST/ }), shows: 'errors' },
  { note: 'claudeLogin', so: signedOut, ask: 'page', args: () => ({ name: 'signIn', profile: 'p-home' }), shows: 'terminals' },
  { note: 'claudeLogin', ask: 'message', args: () => ({ level: 'info', text: 'Perch: claude (personal) is signed in. Send your message again.' }), shows: 'infos' },
  { note: 'claudeRelogin', ask: 'page', args: () => ({ name: 'signIn', profile: 'p-home' }), shows: 'terminals' },
  { note: 'codexLogin', so: signedOut, ask: 'page', args: () => ({ name: 'codexLogin', device: false }), shows: 'external' },
  { note: 'codexDevice', so: signedOut, ask: 'page', args: () => ({ name: 'codexLogin', device: true }), shows: 'terminals' },
  { note: 'codexLogin', ask: 'message', args: () => ({ level: 'info', text: 'Perch: Codex is logged in. Send your message again.' }), shows: 'infos' },
];
const PAST = () => ({ sessions: ['s1', 's2'].map((id) => ({ kind: 'claude', id, title: 'T ' + id, named: true, updatedAt: Date.now() - 60000 })) });

/** An office with a chat, a.js in its folder, a gateway's file and Claude Code's settings; and a guest's page of it. */
async function clicked({ options: { config, ...options } = {}, so = () => {} } = {}) {
  const { dir, file } = files(), a = file('a.js'), gw = file('gateway-env', 'export ANTHROPIC_BASE_URL=https://acme.example\n'), own = file('own-env', 'export ANTHROPIC_BASE_URL=https://own.example\n'), settings = file('settings.json', '{}');
  const o = await office({ workspaceFolders: [dir], past: PAST(), profiles: [HOME_P, CHATGPT, { ...FAR, gatewayFile: own }], meter: { settingsPath: settings }, config: { 'claude.gatewayEnv': gw, ...config }, ...options });
  const t = { ...o, ...o.tab(), dir, a, gw, own, settings, g: guest(4711) };
  o.page(t.g, t.sid); t.e = o.guests.get('k1');
  await so(t); await settle(); t.g.sent.length = 0; o.logged();
  return t;
}
const messageOf = ({ type, note, so: _, options: __, ask: ___, args: ____, makes: _____, shows: ______, ...more }) => (note ? { type: 'noteAction', action: note } : { type, ...more });
/** `args` as they came; a text that is only matched is taken out of both. */
const same = (got, want, what) => {
  const [text, like] = [(got[0] || [])[2] || {}, want[0][2]];
  if (like.text instanceof RegExp) { assert.match(String(text.text), like.text, what); text.text = like.text = ''; }
  assert.deepStrictEqual(got, want, what);
};

(async () => {
  // ---- every message a page can send has its place, and every button under a note: read from the sources
  {
    const read = (name) => fs.readFileSync(path.join(__dirname, '..', 'src', name), 'utf8'), all = (text, re) => [...text.matchAll(re)].map((m) => m[1]);
    const host = /\n  onMessage\(msg, from, front\) \{\n([\s\S]*?)\n  \}\n/.exec(read('extension.js'))[1];
    const said = new Set([...all(read('webview.js') + read('jiraLinks.js'), /type: '(\w+)'/g), ...all(host, /case '(\w+)'/g)]);
    const places = [...WHERE.chat, ...WHERE.box, ...WHERE.page, ...Object.keys(WHERE.ask), ...WHERE.notHere];
    // `frame` is between a page and the window that shows it, and `noteAction` has a table of its own
    assert.deepStrictEqual([...said].sort(), [...places, 'frame', 'noteAction'].sort());
    const actions = new Set([...all(host, /(?<!typeof )msg\.action === '(\w+)'/g), ...all(host, /startsWith\('(\w+:)'\)/g), ...all(host, /\^secret\((\w+)\|/g).map((x) => 'secret' + x), ...all(host, /\|(\w+)\):\//g).map((x) => 'secret' + x)]);
    assert.deepStrictEqual([...actions].sort(), [...NOTES.chat, ...NOTES.page, ...Object.keys(NOTES.ask)].sort());
    // and what opens something is all tried below
    const tried = (list, by) => [...new Set(list.map(by).filter(Boolean))].sort(), asks = (names, by) => Object.fromEntries(names.map((n) => [n, CLICKS.some((c) => by(c) === n && c.ask === ({ ...WHERE.ask, ...NOTES.ask })[n])]));
    const type = (c) => c.type, action = (c) => c.note && c.note.replace(/:.*/, ':');
    assert.deepStrictEqual(tried(CLICKS, type).filter((x) => !WHERE.chat.includes(x)), Object.keys(WHERE.ask).sort()); assert.deepStrictEqual(tried(CLICKS, action), Object.keys(NOTES.ask).sort());
    for (const [n, there_] of Object.entries({ ...asks(Object.keys(WHERE.ask), type), ...asks(Object.keys(NOTES.ask), action) })) assert.ok(there_, n);
  }

  // ---- the office's own screen stays as it was: what a click there opens is asked of its window, for its page, and a
  // tab made for it takes no focus. The same from the chat's own tab opens here, and asks nobody
  for (const c of CLICKS) {
    const what = JSON.stringify(messageOf(c));
    const t = await clicked(c), was = screen(t);
    t.say(t.g, 'k1', { sid: t.sid, ...messageOf(c) }); await settle();
    same(t.g.asks(), [['k1', c.ask, c.args(t)]], what);
    assert.deepStrictEqual([news(was, screen(t)), t.logged()], [c.makes ? MADE : [], []], what);
    t.guests.gone(t.g); await settle(); assert.deepStrictEqual(news(was, screen(t)), c.makes ? MADE : [], `${what}, dismissed`);
    t.perch.dispose();
    const own = await clicked(c), before = screen(own);
    own.panel.fire({ sid: own.sid, ...messageOf(c) }); await settle();
    const shown = news(before, screen(own));
    assert.deepStrictEqual([own.g.asks(), shown.some((x) => x.startsWith(c.shows)) || c.shows], [[], c.shows ? true : ''], `${what}, here: ${shown}`);
    own.perch.dispose();
  }

  // ---- what is for the chat, for the box or for the page itself opens nothing, there or here
  {
    const o = await clicked(), { s, sid, g, dir, perch } = o, hash = 'a'.repeat(64);
    const QUIET = { stop: {}, stopTask: { task: 't1' }, permission: { id: 'p1', decision: 'deny' }, setMode: { value: 'plan' }, setEffort: { value: 'low' }, setModel: { value: 'haiku' }, setChoice: { model: 'opus', effort: 'low' },
      setFast: { value: true }, setIde: { value: true }, setPack: { pack: 'none' }, installPack: { pack: 'tstack' }, packCard: {}, profileModels: { id: 'p-home' }, setProfile: { id: 'p-home' }, meterRefresh: {}, budgetRefresh: {},
      setTopic: { topic: 'Keys' }, secretAllow: { hash }, searchPause: {}, searchBack: { root: dir }, offer: { do: 'add' }, send: { text: 'go', n: 1 }, chipRemove: { id: 'c' }, atQuery: { q: 'a', seq: 1 }, atPick: { key: '0' }, drop: { uris: ['file:///no'] },
      unqueue: { qid: 'q' }, ready: {}, findFiles: { paths: ['a.js'] }, subagentUsage: {}, indexStatus: {}, allSessions: {}, renameListed: { key: 'claude:s1', title: 'New' }, deleteListed: { key: 'claude:s2' },
      renameProfile: { id: 'p-home', name: 'Home' }, moveProfile: { id: 'p-home', before: null }, profileDue: { id: 'p-home', on: true }, moveGroup: { key: 'x', before: null }, renameGroup: { key: 'x', name: 'y' }, newGroup: { name: 'x', ids: [], due: [] } };
    assert.deepStrictEqual(Object.keys(QUIET).sort(), [...WHERE.chat, ...WHERE.box, ...WHERE.page].sort());
    perch.installPack = async () => {}; await perch.sendAll(o.e); const was = screen(o);
    for (const [type, x] of Object.entries(QUIET)) { o.say(g, 'k1', { sid, type, ...x }); await settle(); assert.deepStrictEqual([g.asks(), news(was, screen(o)), o.logged()], [[], [], []], type); }
    for (const action of NOTES.chat) { o.say(g, 'k1', { type: 'noteAction', sid, action }); await settle(); assert.deepStrictEqual([g.asks(), news(was, screen(o))], [[], []], action); }
    assert.deepStrictEqual([s.history.filter((x) => x.kind === 'user').map((x) => x.text), s.topic, perch.secretConfig().allowed], [['go'], 'Keys', [hash]]);   // they were taken
    // nor does a click that has nothing to open: no address, or one that isn't a page's; no tab of that kind
    for (const x of [{ type: 'openPage' }, { type: 'openPage', key: 'DEMO-1' }, { type: 'openPage', url: 'http://acme.example' }, { type: 'openTicket', key: 'DEMO-1', url: 'command:x' },
      { type: 'openExternal', url: 'https://acme.example/' }, { type: 'usagePage' }, { type: 'new', kind: 'x' }]) { o.say(g, 'k1', { sid, ...x }); await settle(); assert.deepStrictEqual([g.asks(), news(was, screen(o)), o.logged()], [[], [], []], JSON.stringify(x)); }
    // the Connections page, for a page that names no chat: at no row
    o.say(g, 'k1', { type: 'openConnections' }); assert.deepStrictEqual(g.asks(), [['k1', 'page', { name: 'connections' }]]); g.sent.length = 0;
    // what this window's own pages alone say does nothing, and is logged: its tabs and its side bar stay as they are
    const took = [], tabs = perch.sessions.length; perch.onMessage = (...a) => took.push(a);
    for (const type of WHERE.notHere) {
      o.say(g, 'k1', { sid, type, key: 'claude:s1', id: 'x', on: true, tab: 'rules' });
      assert.deepStrictEqual(o.logged().map((l) => l.replace(/^.*?other windows: /, '')), [`window 4711: left "say": ${type} is for this window's own pages`], type);
    }
    assert.deepStrictEqual([took, perch.sessions.length, g.asks(), news(was, screen(o))], [[], tabs, [], []]);
    delete perch.onMessage; perch.dispose();
  }

  // ---- the answers
  // files picked become the page's own chips, the folders too, and nobody else's
  {
    const t = await clicked(), { s, sid, g, e, a, dir } = t; t.page(g, sid, 'k2');
    t.say(g, 'k1', { type: 'attach', sid }); t.answer(g, { value: [a, dir, '/no/such.md'] }); await settle();
    assert.deepStrictEqual([paths(e.box), paths(t.guests.get('k2').box), s.chips], [[a, dir], [], []]);
    t.perch.dispose();
  }
  // a name renames, and the record that can't be given it is said there; so it is from the list of sessions, and at the
  // end of the first turn of a tab named before that: where its message was written
  {
    const t = await clicked(), { s, sid, g, m } = t, says = (v, name) => ({ level: 'warn', text: `Perch: this tab keeps its name, but ${v}'s record of the session could not be given it. ${name}` });
    const rename = async (value) => { t.say(g, 'k1', { type: 'rename', sid }); t.answer(g, { value }); await settle(); return s.title; };
    assert.strictEqual(await rename('Rotate the keys'), 'Rotate the keys');
    m.store.failRename = 'it is read-only'; const was = screen(t);
    t.say(g, 'k1', { type: 'send', sid, text: 'hold', n: 1 }); g.sent.length = 0; s.agent.finish(); await settle();
    assert.deepStrictEqual(g.asks(), [['k1', 'message', says('Claude Code', 'it is read-only')]]);
    g.sent.length = 0; assert.strictEqual(await rename('Keys'), 'Keys'); assert.deepStrictEqual(g.asks().slice(1), [['k1', 'message', says('Claude Code', 'it is read-only')]]);
    await t.perch.sendAll(t.e); t.e.all.set('claude:here', { kind: 'claude', id: s.agentSessionId, title: 'Keys' }); g.sent.length = 0;
    t.say(g, 'k1', { type: 'renameListed', key: 'claude:here', title: 'Newer' }); await settle();
    assert.deepStrictEqual([g.asks(), s.title, news(was, screen(t))], [[['k1', 'message', says('Claude Code', 'it is read-only')]], 'Newer', []]);
    // the chat's own message, and one whose page has gone by the end of its turn: here
    for (const from of ['own', 'gone']) {
      s.unsaved = true; g.sent.length = 0; t.page(g, sid, 'k3');
      if (from === 'own') t.panel.fire({ type: 'send', sid, text: 'hold' }); else { t.say(g, 'k3', { type: 'send', sid, text: 'hold', n: 1 }); t.guests.said(g, { t: 'close', page: 'k3' }); }
      s.agent.finish(); await settle(); assert.deepStrictEqual([g.asks(), m.ui.warnings.splice(0)], [[], [says('Claude Code', 'it is read-only').text]], from);
      if (from === 'own') t.guests.said(g, { t: 'close', page: 'k3' });
    }
    t.perch.dispose();
  }
  // a topic, asked for by the title bar's button there: one longer than its box lets through is none; an empty one
  // clears it
  {
    const t = await clicked(), { s, sid, g, perch } = t, topic = async (value) => { g.sent.length = 0; const done = perch.setTopic(sid, perch.uiOf('k1')); t.answer(g, { value }); await done; return s.topic; };
    assert.strictEqual(await topic('Rotate the keys'), 'Rotate the keys'); await topic('Keys');
    assert.deepStrictEqual(g.asks(), [['k1', 'input', { title: 'Topic', value: 'Rotate the keys', select: true, prompt: 'A few words on what this tab is about, shown while it works. Haiku may name a new one when the conversation moves on; empty clears it.', max: 80, tooLong: 'Up to 80 characters.' }]]);
    assert.deepStrictEqual([await topic('x'.repeat(81)), await topic(), await topic('')], ['Keys', 'Keys', '']); perch.dispose();
  }
  // a profile added there is the chat's: read from the list as it is by then. One of the other vendor's takes the chat
  // to that vendor, and its tab here doesn't come to the front; one that isn't listed changes nothing
  {
    const t = await clicked(), { s, sid, g, m, panel, perch } = t, added = (x) => fs.writeFileSync(m.profilesFile, JSON.stringify({ version: 1, profiles: [HOME_P, CHATGPT, ...x], last: { claude: null, codex: null } }));
    const add = async (value) => { t.say(g, 'k1', { type: 'addProfile', sid }); t.answer(g, { value }); await settle(); };
    const NEW = { id: 'p-new', name: 'Acme', vendor: 'claude', way: 'signIn', folder: '~/acme' }, OTHER = { id: 'p-key', name: 'Acme key', vendor: 'codex', way: 'openaiKey', keyFile: '~/acme-key' };
    const other = t.tab(), unlisted = () => m.ui.traces.filter((l) => l.includes('is no longer listed, so')).length; assert.strictEqual(panel.active, false);
    await add(); assert.strictEqual(unlisted(), 0); await add('p-new'); assert.deepStrictEqual([s.profile, unlisted()], ['p-home', 1]);
    added([NEW, OTHER]); const was = screen(t); await add('p-new'); assert.strictEqual(s.profile, 'p-new');
    await add('p-key'); assert.deepStrictEqual([s.kind, s.profile, other.s.profile, news(was, screen(t))], ['codex', 'p-key', 'p-home', []]);
    perch.dispose();
  }
  // the chat goes on with the other agent, by the title bar's button there: on the model picked there; and why it can't
  {
    const t = await clicked(), { s, sid, g, panel, perch } = t, go = () => perch.continueIn('codex', { sid }, perch.uiOf('k1')); t.tab(); const was = screen(t);
    let done = go(); const [[page, name, { items, ...args }]] = g.asks(); assert.deepStrictEqual([page, name, args, items[0].label.split(' ')[0]], ['k1', 'pick', { placeHolder: `Continue "${s.title}" on Codex with…` }, 'default']);
    t.answer(g); await done; assert.strictEqual(s.kind, 'claude');
    const { prepareHandoff } = s; s.prepareHandoff = async () => { throw new Error('no transcript'); }; done = go(); t.answer(g, { value: 0 }); await done; s.prepareHandoff = prepareHandoff;
    assert.deepStrictEqual([s.kind, g.asks().at(-1)], ['claude', ['k1', 'message', { level: 'error', text: "Perch: could not read this tab's conversation: no transcript" }]]);
    done = go(); t.answer(g, { value: items.length - 1 }); await done; assert.deepStrictEqual([s.kind, s.model, panel.active, news(was, screen(t))], ['codex', items.at(-1).description, false, []]);
    perch.dispose();
  }
  // a fork's end comes to the page, however it goes, and the copy is as its tab was
  {
    const t = await clicked(), { s, sid, g, perch, m } = t, done = () => g.posts('k1').filter((x) => x.type === 'forkDone');
    s.agentSessionId = 'sess-a'; s.setModel('haiku'); t.say(g, 'k1', { type: 'forkAt', sid, session: 'sess-a', at: 'u-1', title: 'Another way' }); await settle();
    const [, copy] = perch.sessions; assert.deepStrictEqual([copy.title, copy.model, copy.agentSessionId, done()], ['Another way', 'haiku', 'sess-a-fork', [{ type: 'forkDone', sid, at: 'u-1' }]]);
    g.sent.length = 0; m.store.failFork = 'no'; t.say(g, 'k1', { type: 'forkAt', sid, session: 'sess-a', at: 'u-2' }); await settle(); assert.deepStrictEqual(done(), [{ type: 'forkDone', sid, at: 'u-2' }]);
    perch.dispose();
  }
  // a new chat has the name, the model and the profile picked there
  {
    const t = await clicked(), { g, sid, perch } = t;
    t.say(g, 'k1', { type: 'new', sid, kind: 'claude', profile: 'p-home', name: 'Keys', model: 'haiku', effort: '' }); await settle();
    const made = perch.sessions.at(-1); assert.deepStrictEqual([made.title, made.model, made.profile, g.asks()], ['Keys', 'haiku', 'p-home', [['k1', 'showChat', { sid: made.id }]]]);
    perch.dispose();
  }

  // ---- an answer of another shape is none: a button that wasn't offered, an index past the list, files that aren't
  // texts, a name that is a number or that the box there wouldn't have let through. The log says so, by the window and
  // the ask alone; no answer at all is no fault
  {
    const t = await clicked({ options: { codeIndex: { usable: true } } }), { s, sid, g, e, a, m } = t;
    const lines = () => t.logged().map((l) => l.replace(/^.*?other windows: /, '')), said = new Set();
    /** The first answer to `name` that is of another shape has a line, and no other. */
    const line = (name, value) => { if (value === undefined || said.has(name)) return []; said.add(name); return [`window 4711: ${misfit(name)}`]; };
    for (const value of [undefined, null, 7, '', '  ', {}, ['x']]) { t.say(g, 'k1', { type: 'rename', sid }); t.answer(g, { value }); await settle(); assert.deepStrictEqual([s.title, lines()], ['Claude 1', line('input', value)], JSON.stringify(value)); }
    for (const value of [undefined, null, 7, a, {}, [a, 7], [a, '']]) { t.say(g, 'k1', { type: 'attach', sid }); t.answer(g, { value }); await settle(); assert.deepStrictEqual([paths(e.box), lines()], [[], line('files', value)], JSON.stringify(value)); }
    t.say(g, 'k1', { type: 'searchToggle', sid }); await settle(); t.answer(g, { value: 'Delete it all' }); await settle();
    assert.deepStrictEqual([m.ibox.installs, m.globalState.get('perch.codebaseIndex.offered'), m.ui.configUpdates.splice(0).length, lines()], [0, undefined, 1, line('message', 'Delete it all')]);
    const two = files().dir, away = t.perch.addSession('claude', { dir: os.tmpdir() }); m.vscode.workspace.workspaceFolders.push({ uri: { fsPath: two } }); t.page(g, away.id, 'k2');
    const which = { items: [t.dir, two].map((d) => ({ label: path.basename(d), description: d })), placeHolder: 'Turn the secret check off for which folder?' };
    for (const value of [undefined, null, -1, 2, 0.5, '1', [1], true]) { t.say(g, 'k2', { type: 'secretFolderOff', sid: away.id }); t.answer(g, { value }); await settle(); assert.deepStrictEqual([g.asks().splice(-1), m.ui.configUpdates, lines()], [[['k2', 'pick', which]], [], line('pick', value)], JSON.stringify(value)); }
    assert.deepStrictEqual(kinds(g.posts('k2')).filter((k) => k === 'secretCheck').length, 8);   // set right each time
    t.say(g, 'k2', { type: 'secretFolderOff', sid: away.id }); t.answer(g, { value: 1 }); await settle(); assert.deepStrictEqual([m.ui.configUpdates, lines()], [[['secretCheck.enabled', false, 3, two]], []]);
    t.perch.dispose();
  }

  // ---- a session in the list: the chat is shown there, whether it has a tab here or not, and none comes to the front
  for (const newTabs of ['editor', 'sidebar']) {
    const t = await clicked({ options: { config: { newTabs: 'editor' } } }), { sid, g, perch, m } = t, two = t.tab(), v = fakeView(); two.s.agentSessionId = 's2'; await settle();
    m.registered['perch.main'].resolveWebviewView(v.view); v.fire({ type: 'ready' }); let shows = 0; v.view.show = () => { shows++; };
    m.changeConfig({ newTabs }); t.panel.show(true, true); perch.activeId = newTabs === 'sidebar' ? null : 'x';
    if (newTabs === 'sidebar') { const side = perch.addSession('claude'); assert.deepStrictEqual([perch.activeId, shows], [side.id, 1]); shows = 0; }
    const { activeId } = perch; await perch.sendAll(t.e); await settle(); g.sent.length = 0; const was = screen(t);
    t.say(g, 'k1', { type: 'openRecent', key: 'claude:s2' }); await settle();
    assert.deepStrictEqual([g.asks().splice(0), news(was, screen(t)), shows], [[['k1', 'showChat', { sid: two.sid }]], [], 0]); g.sent.length = 0;
    t.say(g, 'k1', { type: 'openRecent', key: 'claude:s1' }); await settle(); const made = perch.sessions.at(-1);
    assert.deepStrictEqual([made.agentSessionId, made.location, g.asks(), news(was, screen(t)), shows, perch.activeId], ['s1', newTabs, [['k1', 'showChat', { sid: made.id }]], newTabs === 'editor' ? MADE : [], 0, activeId]);
    if (newTabs === 'sidebar') assert.ok(kinds(v.got.filter((x) => x.sid === made.id)).includes('clear'));   // the sidebar has it, behind the one in front
    // the same from the chat's own page: here, in front
    t.panel.fire({ type: 'openRecent', key: 'claude:s2' }); await settle(); assert.deepStrictEqual([two.panel.reveals, shows], [0, 0]);   // its own page has read no list yet
    await perch.sendAll(perch.panels.get(sid)); t.panel.fire({ type: 'openRecent', key: 'claude:s2' }); await settle(); assert.deepStrictEqual([two.panel.reveals, two.panel.active], [1, true]);
    t.panel.fire({ type: 'openRecent', key: 'claude:s1' }); await settle(); assert.deepStrictEqual([shows, newTabs === 'sidebar' ? perch.activeId === made.id : m.ui.panels.at(-1).reveals === 1], [newTabs === 'sidebar' ? 1 : 0, true]);
    perch.dispose();
  }
  // with no tab in front in the sidebar, the one made is there to be seen, as nothing else is
  {
    const t = await clicked(), { g, sid, perch, m } = t; m.changeConfig({ newTabs: 'sidebar' });
    t.say(g, 'k1', { type: 'new', sid, kind: 'claude' }); await settle(); assert.strictEqual(perch.activeId, perch.sessions.at(-1).id); perch.dispose();
  }

  // ---- the answer handed over by the title bar's button of a page there: the list there, and the words go to the box
  // of the tab that shows there, and to no box here
  for (const [how, choose] of [['another chat', (i) => i.description === 'codex' && !/^New/.test(i.label)], ['a new one', (i) => i.label === 'New Claude tab']]) {
    const t = await clicked(), { s, sid, g, perch } = t, two = t.tab('Codex'); s.send('hi'); await settle(); g.sent.length = 0; const was = screen(t);
    const done = perch.handoff(s, perch.uiOf('k1')); await settle(); const [[page, name, { items, ...args }]] = g.asks();
    assert.deepStrictEqual([page, name, args, items.map((i) => Object.keys(i).sort().join())], ['k1', 'pick', { placeHolder: `Send the last answer from "${s.title}" to…` }, items.map(() => 'description,label')]);
    t.answer(g, { value: items.findIndex(choose) }); await settle(); t.answer(g); await done; const to = how === 'a new one' ? perch.sessions.at(-1) : two.s;
    assert.deepStrictEqual([g.asks().slice(1), news(was, screen(t)), to.prefill, inBox(two.panel.got), perch.sessions.length], [[['k1', 'showChat', { sid: to.id, fill: 'answer to hi' }]], how === 'a new one' ? MADE : [], '', [], how === 'a new one' ? 3 : 2], how);
    // and with no answer to hand over, or none chosen
    g.sent.length = 0; await perch.handoff(two.s, perch.uiOf('k1')); assert.deepStrictEqual(g.asks(), [['k1', 'message', { level: 'info', text: 'The active Perch tab has no answer to hand off yet.' }]]);
    const again = perch.handoff(s, perch.uiOf('k1')); t.answer(g); await again; assert.deepStrictEqual([g.of('ask').length, t.guests.get('k1').sid], [2, sid]);
    perch.dispose();
  }

  // ---- a command of that window's title bar or palette, for the page in front there: it is for that page's chat,
  // whichever is in front here, and what it asks or opens is asked and opened there. The chat in front here is of the
  // other agent, at work, in another folder, and is left as it is; and so is this window's own screen
  {
    const tells = (text) => ['message', { level: 'info', text }], made = ({ perch }) => ['showChat', { sid: perch.sessions.at(-1).id }], lists = (x) => [{ type: 'openNewTab', recent: true, ...x }, 'recent'];
    /** By its name: the ask it comes to, with some of its arguments; and what of `now` below it changes. */
    const RUNS = {
      handoff: [({ s }) => ['pick', { placeHolder: `Send the last answer from "${s.title}" to…` }]], continueInCodex: [({ s }) => ['pick', { placeHolder: `Continue "${s.title}" on Codex with…` }]],
      continueInClaude: [({ s }) => tells(`Perch: "${s.title}" is on Claude already. Its model is chosen from the pill under the message box.`)],
      rename: [({ s }) => ['input', askName(s.title)]], topic: [() => ['input', { title: 'Topic', value: 'Keys' }]], stop: [null, { stopped: [1, 0] }],
      voice: [() => ['dictate', { do: 'start' }]], voiceCancel: [() => ['dictate', { do: 'cancel' }]],
      permissions: [({ sid }) => ['page', { name: 'permissions', chat: sid }]], meterLogin: [() => ['page', { name: 'meterLogin', profile: 'p-home' }]],
      meterRefresh: [null, { usage: 1 }], refreshModels: [null, { models: [1, 1] }], new: [null, { posts: lists() }], sessions: [null, { posts: lists({ all: true }) }],
      newClaude: [made, { made: [['claude', 'signIn']] }], newClaudeGateway: [made, { made: [['claude', 'gateway']] }], newCodex: [made, { made: [['codex', 'chatgpt']] }],
      secretCheckOff: [({ dir }) => tells(`Perch: the secret check is off for ${path.basename(dir)}.`), { set: ({ dir }) => [['secretCheck.enabled', false, 3, dir]] }],
      secretCheckOn: [({ dir }) => tells(`Perch: the secret check is on for ${path.basename(dir)}.`), { set: ({ dir }) => [['secretCheck.enabled', true, 3, dir]] }],
    };
    for (const [run, [asks, changes = {}]] of Object.entries(RUNS)) {
      const t = await clicked({ so: ({ s }) => { s.topic = 'Keys'; s.send(run === 'stop' ? 'hold on' : 'hi'); } }), { s, g, m, perch } = t, far = files().dir;
      m.vscode.workspace.workspaceFolders.push({ uri: { fsPath: far } }); const other = perch.addSession('codex', { dir: far }); other.send('hold on'); await settle(); assert.strictEqual(perch.active(), other);
      const usage = m.box.fetches, models = { ...m.loads }, state = () => [other.title, other.topic, other.kind, other.busy, other.history.length], left = state(), was = screen(t);
      const now = () => ({ stopped: [s, other].map((x) => x.agent.interrupted), usage: m.box.fetches - usage, models: Object.keys(models).map((k) => m.loads[k] - models[k]), set: m.ui.configUpdates,
        made: perch.sessions.slice(2).map((x) => [x.kind, x.way()]), posts: g.posts('k1').flatMap((x) => (x.type === 'openNewTab' ? [x] : x.type === 'recent' ? ['recent'] : [])) }), before = JSON.parse(JSON.stringify(now()));
      g.sent.length = 0; t.guests.said(g, { t: 'do', page: 'k1', run, args: {} }); await settle();
      const want = asks && asks(t), some = (args) => Object.fromEntries(Object.keys(want[1]).map((k) => [k, args[k]]));
      assert.deepStrictEqual([g.asks().map(([page, name, args]) => [page, name, want ? some(args) : args]), now()], [want ? [['k1', ...want]] : [], { ...before, ...changes, ...(changes.set ? { set: changes.set(t) } : {}) }], run);
      assert.deepStrictEqual([news(was, screen(t)), state(), t.logged()], [changes.made ? MADE : [], left, []], run);
      perch.dispose();
    }
    // a Codex chat has no switches of its own, nor a button for them: with one in front they open for no chat
    const t = await clicked(), codex = t.tab('Codex'), was = screen(t); t.page(t.g, codex.sid, 'k2'); t.guests.said(t.g, { t: 'do', page: 'k2', run: 'permissions', args: {} }); await settle();
    assert.deepStrictEqual([t.g.asks(), news(was, screen(t)), t.logged()], [[['k2', 'page', { name: 'permissions' }]], [], []]); t.perch.dispose();
  }

  // ---- an ask holds up only the click it came from: the turn stops, and another ask is asked, while the file dialog
  // is open there; each is answered by its own
  {
    const t = await clicked(), { s, sid, g, e, a } = t; s.send('hold on'); await settle(); g.sent.length = 0;
    t.say(g, 'k1', { type: 'attach', sid }); t.say(g, 'k1', { type: 'stop', sid }); assert.strictEqual(s.agent.interrupted, 1);
    t.say(g, 'k1', { type: 'rename', sid }); t.say(g, 'k1', { type: 'attach', sid }); await settle();
    assert.deepStrictEqual([g.asks().map(([, name]) => name), new Set(g.of('ask').map((x) => x.id)).size], [['files', 'input', 'files'], 3]);
    t.answer(g, { value: 'Keys' }, 1); await settle(); assert.deepStrictEqual([s.title, paths(e.box)], ['Keys', []]);
    t.answer(g, { value: [a] }, 0); await settle(); assert.deepStrictEqual(paths(e.box), [a]);
    t.perch.dispose();
  }

  // ---- gone before it answers: nothing is chosen, nothing added, and an answer that comes later does nothing; nor
  // does one that another window gives to that ask
  for (const how of ['page', 'guest', 'chat', 'send']) {
    const t = await clicked(), { s, sid, g, a, m, perch } = t, h = guest(4712), two = files().dir; m.vscode.workspace.workspaceFolders.push({ uri: { fsPath: two } });
    const away = perch.addSession('claude', { dir: os.tmpdir() }); t.page(g, away.id, 'k2'); t.page(h, away.id, 'k3'); const { ui } = t.guests.get('k2');
    if (how === 'send') g.send = () => false;   // its connection has ended, though it isn't told here yet
    const done = [perch.attach(away.id, 'k2'), perch.secretFolder(false, away, perch.uiOf('k2')), perch.uiOf('k1').copy({ text: 'x' })], over = []; done.forEach((p, i) => p.then((x) => over.push([i, x])));
    await settle(); assert.deepStrictEqual(over, how === 'send' ? [[2, undefined], [0, undefined], [1, false]] : [], how);
    if (how !== 'send') {
      assert.deepStrictEqual(g.asks().map(([p, name]) => [p, name]), [['k2', 'files'], ['k2', 'pick'], ['k1', 'copy']]); const [one, two_] = g.of('ask').map((x) => x.id);
      for (const id of [one, two_, 'no-such']) t.guests.said(h, { t: 'answer', id, value: [a] }); await settle(); assert.deepStrictEqual([over, t.logged()], [[], []]);   // another window's
      if (how === 'page') t.guests.said(g, { t: 'close', page: 'k2' }); else if (how === 'guest') t.guests.gone(g); else perch.closeSession(away.id);
      await settle(); assert.deepStrictEqual(over.sort(([x], [y]) => x - y), [[0, undefined], [1, false], ...(how === 'guest' ? [[2, undefined]] : [])], how);
      t.guests.said(g, { t: 'answer', id: one, value: [a] }); t.guests.said(g, { t: 'answer', id: two_, value: 1 }); await settle();
    }
    assert.deepStrictEqual([away.chips, s.chips, m.ui.configUpdates, t.logged()], [[], [], [], []], how);
    // what a click in it goes on to open after that is asked nowhere, and nothing shows here
    const was = screen(t), late = []; g.sent.length = h.sent.length = 0; ui.input({ title: 'x' }).then((x) => late.push(x)); await settle();
    assert.deepStrictEqual([late, g.sent, h.sent, news(was, screen(t)), perch.get(sid) === s], [[undefined], [], [], [], true], how); perch.dispose();
  }

  // ---- an ask that the other window doesn't know: its page says so, there alone and for now, and it is as none
  {
    const t = await clicked(), { s, sid, m } = t, old = guest(4713, { version: '1.1.9' }), h = guest(4712); t.page(old, sid, 'k2'); t.page(h, sid, 'k3'); const { length } = s.history; t.panel.got.length = 0; t.g.sent.length = 0;
    const [had, ends] = [[], t.perch.uiOf('k2').files({ folder: '/' })]; ends.then((x) => had.push(x)); t.answer(old, { unknown: true, value: ['/a'] }); await settle();
    const NOTE = { kind: 'note', level: 'warn', text: `This window needs an update for that: it runs Agentic Works 1.1.9, and works (desktop) ${ownVersion()}.` };
    assert.deepStrictEqual([had, ...[old.posts('k2'), h.posts('k3'), t.g.posts('k1'), t.panel.got].map(events), s.history.length, m.ui.warnings], [[undefined], [NOTE], [], [], [], length, []]);
    // what an answer has: the ask it is of, and whether it is one that window doesn't know
    t.logged(); for (const x of [{ id: undefined }, { id: 7 }, { id: '' }, { id: 'a', unknown: 'yes' }]) t.guests.said(old, { t: 'answer', ...x });
    assert.deepStrictEqual(t.logged().map((l) => l.replace(/^.*? left /, '')), ['"answer": its id doesn\'t fit', '"answer": its unknown doesn\'t fit']);
    t.perch.dispose();
  }

  // ---- the window that is asked: each opens there as it would from its own page, and its answer is a plain value
  {
    const { dir, file } = files(), a = file('a.js'), md = file('rule.md'), pic = file('p.png'), o = await asked({ workspaceFolders: [dir] }), { m, ui, value } = o, { window: w } = m.vscode, calls = [];
    for (const k of ['showInformationMessage', 'showWarningMessage', 'showErrorMessage', 'showQuickPick']) { const was = w[k]; w[k] = (...x) => { calls.push([k, ...x]); return was(...x); }; }
    // a message, by its level; its buttons, and the one that Escape stands for
    ui.answers.push('Install'); assert.deepStrictEqual(await value('message', { level: 'info', text: 'Install it?', buttons: ['Install', 'Not Now'] }), { value: 'Install' });
    assert.deepStrictEqual(await value('message', { level: 'error', text: 'It failed.' }), {});
    const modal = { level: 'warn', text: 'Let it?', modal: true, detail: 'The command:\necho hi', buttons: ['Allow', 'Deny'], close: 'Deny' }, BUTTONS = [{ title: 'Allow' }, { title: 'Deny', isCloseAffordance: true }];
    ui.answers.push({ title: 'Allow' }, undefined); assert.deepStrictEqual([await value('message', modal), await value('message', modal)], [{ value: 'Allow' }, { value: 'Deny' }]);
    assert.deepStrictEqual(calls.splice(0), [['showInformationMessage', 'Install it?', 'Install', 'Not Now'], ['showErrorMessage', 'It failed.'], ...Array(2).fill(['showWarningMessage', 'Let it?', { modal: true, detail: 'The command:\necho hi' }, ...BUTTONS])]);
    // a list: the index of the one picked
    const items = [{ label: 'one', description: '1' }, { label: 'two', description: '2', detail: 'more' }];
    m.picks.push((i) => i.label === 'two'); assert.deepStrictEqual(await value('pick', { items, title: 'Which?', placeHolder: 'one of them', matchOnDescription: true }), { value: 1 });
    m.picks.push((i) => i.label === 'one'); assert.deepStrictEqual([await value('pick', { items }), await value('pick', { items })], [{ value: 0 }, {}]);
    assert.deepStrictEqual(calls.splice(0), [['showQuickPick', items, { title: 'Which?', placeHolder: 'one of them', matchOnDescription: true }], ...Array(2).fill(['showQuickPick', items, {}])]);
    // a text: what is wrong with one is said as it is typed
    const input = { title: 'Topic', value: 'Keys', select: true, prompt: 'A few words', placeHolder: 'words', empty: 'None.', max: 5, tooLong: 'Up to 5.' };
    ui.inputs.push('keys', undefined); assert.deepStrictEqual([await value('input', input), await value('input', { title: 'Name', value: 'x' })], [{ value: 'keys' }, {}]);
    const [{ validateInput, ...box }, { validateInput: any, ...plain }] = ui.asked;
    assert.deepStrictEqual([box, plain, ['', ' \n ', '12345', ' 1  2 3 ', '123456'].map(validateInput), any(''), any('x'.repeat(999))],
      [{ title: 'Topic', value: 'Keys', prompt: 'A few words', placeHolder: 'words', valueSelection: [0, 4] }, { title: 'Name', value: 'x' }, ['None.', 'None.', null, null, 'Up to 5.'], null, null]);
    ui.inputs.push('x'); assert.deepStrictEqual([await value('input', { select: true }), ui.asked.at(-1).valueSelection], [{ value: 'x' }, [0, 0]]);   // with nothing in the box to begin with
    // files: on a desktop that isn't a Mac's, files or folders first
    const add = { title: 'Add to the message', placeHolder: 'Add files or folders', folder: dir }, dialog = (f, d) => ({ canSelectMany: true, canSelectFiles: f, canSelectFolders: d, openLabel: 'Add', defaultUri: m.vscode.Uri.file(dir), title: 'Add to the message' });
    ui.picked = [m.vscode.Uri.file(a), m.vscode.Uri.file(dir)];
    await onPlatform('linux', async () => {
      m.picks.push((i) => i.label === '$(file) Files…'); assert.deepStrictEqual(await value('files', add), { value: [a, dir] });
      m.picks.push((i) => i.label === '$(folder) Folders…'); await value('files', add); assert.deepStrictEqual([await value('files', add), ui.dialogs.splice(0)], [{}, [dialog(true, false), dialog(false, true)]]);
      assert.deepStrictEqual([calls.length, calls.splice(0)[0].slice(2)], [3, [{ placeHolder: 'Add files or folders' }]]);
      m.vscode.env.uiKind = 2; await value('files', add); m.vscode.env.uiKind = 1; m.vscode.env.remoteName = 'ssh-remote'; await value('files', add); m.vscode.env.remoteName = undefined;
    });
    await onPlatform('darwin', () => value('files', add)); assert.deepStrictEqual([ui.dialogs.splice(0), calls.splice(0)], [Array(3).fill(dialog(true, true)), []]);
    ui.picked = undefined; m.vscode.env.uiKind = 2; assert.deepStrictEqual(await value('files', add), {}); m.vscode.env.uiKind = 1;
    // a file, beside the chats of this window: in the first group with none, else in a new one; at its lines; a picture
    // and a rendered page as VS Code opens them
    const chat = (viewColumn) => ({ viewColumn, tabs: [{ input: { viewType: 'mainThreadWebview-perch.session' } }] }), code = (viewColumn) => ({ viewColumn, tabs: [{ input: { uri: {} } }] });
    ui.opened.length = ui.columns.length = 0;
    for (const [groups, column] of [[[chat(1), code(2), code(3)], 2], [[chat(1), chat(2)], -2]]) { ui.groups = groups; assert.deepStrictEqual([await value('showFile', { file: a, from: 3, to: 5 }), ui.opened.splice(0), ui.columns.splice(0)], [{}, [[a, [2, 4]]], [column]]); }
    for (const x of [{ file: a }, { file: a, from: 3 }, { file: a, listed: true }, { file: md }, { file: md, from: 1, to: 1, listed: true }]) await value('showFile', x);
    assert.deepStrictEqual(ui.opened.splice(0), [[a, null], [a, [2, 2]], [a, null], [md, null], [md, [0, 0]]]);
    ui.executedWith.length = 0; for (const x of [{ file: pic }, { file: md, from: 0, to: 0, listed: true }]) await value('showFile', x);
    assert.deepStrictEqual([ui.executedWith.splice(0), ui.opened], [[pic, md].map((f) => ['vscode.open', m.vscode.Uri.file(f), { viewColumn: -2 }]), []]); ui.groups = null;
    // what is no file there and then, by its whole path: said there, as an editor that fails is
    const none = [path.relative(process.cwd(), a), dir, path.join(dir, 'gone.js')]; ui.warnings.length = 0; for (const f of none) assert.deepStrictEqual(await value('showFile', { file: f }), {});
    assert.deepStrictEqual([ui.warnings.splice(0), ui.opened], [none.map((f) => `Perch: ${f} could not be opened. There is no such file.`), []]);
    const { showTextDocument } = w; w.showTextDocument = async () => { throw new Error('no editor'); }; await value('showFile', { file: a }); w.showTextDocument = showTextDocument; assert.deepStrictEqual(ui.warnings.splice(0), [`Perch: ${a} could not be opened. no editor`]);
    // a text of its own; an address, in the browser or through the Jira part; a ticket; the clipboard
    const { openTextDocument } = m.vscode.workspace, made = []; m.vscode.workspace.openTextDocument = async (x) => { made.push(x); return openTextDocument(x); };
    await value('showText', { text: '# Hi', language: 'markdown' }); await value('showText', { text: '', language: 'plaintext', at: 'command:x' }); m.vscode.workspace.openTextDocument = openTextDocument;
    assert.deepStrictEqual([made, ui.shown.slice(-2).map(([, how]) => how), ui.executedWith], [[{ content: '# Hi', language: 'markdown' }, { content: '', language: 'plaintext' }], Array(2).fill({ preview: true }), []]);
    ui.commandAnswers = { 'jay.linkRules': () => ({ site: 'https://acme.example', pages: true, projects: ['DEMO'] }), 'jay.openTicket': () => true }; const TICKET = 'https://acme.example/browse/DEMO-1';
    for (const x of [{ url: TICKET, browser: true }, { url: 'http://acme.example/a?b=%25' }, { url: 'HTTPS://acme.example/b' }, { url: TICKET }, { ticket: 'DEMO-2' }, { ticket: 'NOT-2' }]) assert.deepStrictEqual(await value('openAddress', x), {});
    assert.deepStrictEqual([ui.external, ui.executedWith.filter(([id]) => id !== 'jay.linkRules')], [[TICKET, 'http://acme.example/a?b=%25', 'HTTPS://acme.example/b'], [['jay.openTicket', 'DEMO-1'], ['jay.openTicket', 'DEMO-2']]]); ui.commandAnswers = null;
    assert.deepStrictEqual([await value('copy', { text: 'npm test' }), await value('copy', { text: '' }), ui.copied], [{}, {}, ['npm test', '']]);
    o.perch.dispose();
  }
  // what doesn't fit is left, and logged by its field alone; it is answered, so that nothing waits there. No address
  // but a page's is opened: another kind would run or open what no click showed
  {
    const o = await asked(), { sent, logs, ask } = o, was = screen(o);
    for (const [name, field, ...wrong] of [
      ['message', 'level', undefined, 'SECRET', 7], ['message', 'text', undefined, '', 7], ['message', 'detail', 7], ['message', 'modal', 'yes'], ['message', 'buttons', 'SECRET', [7], ['']], ['message', 'close', 'SECRET', 7],
      ['pick', 'items', undefined, 'SECRET', [7], [null], [{ label: 7 }], [{ label: 'SECRET', description: 7 }], [{ label: 'SECRET', detail: {} }]], ['pick', 'title', 7], ['pick', 'placeHolder', {}], ['pick', 'matchOnDescription', 1],
      ['input', 'title', 7], ['input', 'value', 7], ['input', 'prompt', 7], ['input', 'placeHolder', 7], ['input', 'empty', 7], ['input', 'tooLong', 7], ['input', 'select', 1], ['input', 'max', '7', 0.5, -1],
      ['files', 'folder', undefined, 7, ''], ['files', 'title', 7], ['files', 'placeHolder', 7], ['showFile', 'file', undefined, 7, ''], ['showFile', 'from', 'SECRET', -1, 0.5], ['showFile', 'to', '7'], ['showFile', 'listed', 'yes'],
      ['showText', 'text', undefined, 7], ['showText', 'language', undefined, 7, ''], ['copy', 'text', undefined, 7],
      ['openAddress', 'url', undefined, 7, 'SECRET', 'command:SECRET', 'file:///etc/hosts', 'vscode://SECRET', ' https://acme.example', 'javascript:https://', ['https://acme.example']], ['openAddress', 'ticket', 7, ''], ['openAddress', 'browser', 'yes'],
      ['page', 'name', undefined, 7, ''], ['page', 'profile', 7], ['page', 'vendor', 7], ['page', 'file', {}], ['page', 'device', 'yes'], ['page', 'chat', 7], ['dictate', 'do', undefined, 'SECRET', 7],
      ['showChat', 'sid', undefined, 7, ''], ['showChat', 'pid', '7', -1, 0.5], ['showChat', 'fill', 7]]) for (const x of wrong) {
      const good = { message: { level: 'info', text: 'SECRET' }, pick: { items: [] }, input: {}, files: { folder: '/' }, showFile: { file: '/a' }, showText: { text: 'SECRET', language: 'x' }, copy: { text: 'SECRET' }, openAddress: { url: 'https://acme.example' }, page: { name: 'signIn' }, dictate: {}, showChat: { sid: 'x' } }[name];
      sent.length = logs.length = 0; await ask(name, { ...good, [field]: x });
      assert.deepStrictEqual([sent, logs], [[{ t: 'answer', id: 'a1' }], [`left an ask, "${name}": its ${field} doesn't fit`]], `${name}.${field}: ${JSON.stringify(x)}`);
    }
    sent.length = logs.length = 0; for (const x of [undefined, null, 'SECRET', 7]) await ask('copy', x); assert.deepStrictEqual([sent, logs], [Array(4).fill({ t: 'answer', id: 'a1' }), Array(4).fill('left an ask, "copy": it has nothing to go by')]);
    // one that this window doesn't know is answered so, a page too; one that nobody can be answered is left
    sent.length = logs.length = 0; for (const name of ['paint', 'constructor', undefined, 7, '__proto__']) await ask(name, {}); for (const name of ['paint', 'constructor', '__proto__']) await ask('page', { name });
    assert.deepStrictEqual([sent, logs], [Array(8).fill({ t: 'answer', id: 'a1', unknown: true }), []]);
    const bad = async (x) => { sent.length = logs.length = 0; await answerAsk(o.perch.uiOf(null), { t: 'ask', id: 'a1', page: 'k1', ask: 'copy', args: { text: 'SECRET' }, ...x }, (m) => sent.push(m), { log: (l) => logs.push(l) }); return [sent.length, ...logs]; };
    for (const id of [undefined, 7, '']) assert.deepStrictEqual(await bad({ id }), [0, "left an ask: its id doesn't fit"]);
    for (const page of [undefined, 7, '']) assert.deepStrictEqual(await bad({ page }), [1, 'left an ask, "copy": its page doesn\'t fit']);
    assert.deepStrictEqual(news(was, screen(o)), []); sent.length = 0;
    // one that fails is answered without a value, and logged; so without a log to write to
    const fails = { copy: async () => { throw new Error('no clipboard'); }, files: () => { throw new Error('no dialog'); } }; logs.length = 0;
    for (const [name, args] of [['copy', { text: '' }], ['files', { folder: '/' }]]) await answerAsk(fails, { id: 'a2', page: 'k1', ask: name, args }, (m) => sent.push(m), { log: (l) => logs.push(l.split('\n')[0]) });
    await answerAsk(fails, { id: 'a3', page: 'k1', ask: 'copy', args: { text: '' } }, (m) => sent.push(m)); await answerAsk(fails, { id: 'a4', page: 'k1', ask: 'copy', args: null }, (m) => sent.push(m));
    assert.deepStrictEqual([JSON.parse(JSON.stringify(sent)), logs], [['a2', 'a2', 'a3', 'a4'].map((id) => ({ t: 'answer', id })), ['an ask, "copy": Error: no clipboard', 'an ask, "files": Error: no dialog']]);
    o.perch.dispose();
  }
  // our own pages, by the profile, the vendor, the file or the chat that was named, and the way in there
  {
    const own = files().file('own-env', 'x'), o = await asked({ profiles: [HOME_P, CHATGPT, { ...FAR, gatewayFile: own }], config: { 'claude.gatewayEnv': own } }), { m, ui, perch, value, over } = o, ran = [];
    const page = (name, x) => value('page', { name, ...x }), made = () => ui.panels.at(-1).viewType;
    ui.executedWith.length = 0; for (const x of [{ profile: 'p-home' }, { profile: 'no-such' }, {}]) await page('connections', x); await page('connectClaude');
    assert.deepStrictEqual(ui.executedWith, [['agenticWorks.connections', { row: 'profile:p-home' }], ['agenticWorks.connections'], ['agenticWorks.connections'], ['perch.connectClaude']]);
    ui.commandAnswers = { 'agenticWorks.connections': () => { throw new Error('not found'); } }; assert.deepStrictEqual(await page('connections'), {}); ui.commandAnswers = null;   // Perch on its own
    ui.opened.length = 0; for (const name of ['gatewayFile', 'settingsFile']) await page(name, { file: own }); assert.deepStrictEqual(ui.opened, [[own, null], [own, null]]);
    // Get a Key: the window's gateway's form, or Change… on the profile that was named; one listed no more is said
    assert.deepStrictEqual([await page('gatewayKey'), made()], [{}, 'perch.gatewaySetup']); assert.deepStrictEqual([await page('gatewayKey', { profile: 'p-gw' }), made(), perch.connect.add], [{}, 'perch.connectClaude', { from: '', edit: 'p-gw' }]);
    await page('gatewayKey', { profile: 'no-such' }); assert.deepStrictEqual(ui.warnings, ['Perch: that profile is no longer listed.']);
    // the permission switches are those of the window that asks, whose chat it is, also with one of that id here; and
    // never this one's
    const { sid } = o.tab(); for (const chat of [sid, 'no-such', undefined]) assert.deepStrictEqual([await page('permissions', { chat }), made(), over.pop()?.chat], [{}, 'perch.sharedPermissions', chat || null]);
    assert.ok(!ui.panels.some((p) => p.viewType === 'perch.permissions'));
    // the sign-ins run here, and whether one went through is said: a profile's own Sign In is that profile's, whatever
    // it is; the meter's Log In is ~/.claude's for one that isn't a sign-in's
    for (const [k, results] of [['profileSignIn', [true, false, undefined]], ['claudeSignIn', [true]], ['codexLoginRun', [true, undefined]], ['runBudget', [{ ok: true, reading: {} }]]]) { const answers = results.slice(); perch[k] = async (...x) => { ran.push([k, ...x.slice(0, k === 'claudeSignIn' ? 0 : 1)]); return answers.shift(); }; }
    assert.deepStrictEqual([await page('signIn', { profile: 'p-home' }), await page('signIn', { profile: 'p-gw' }), await page('meterLogin', { profile: 'p-home' })], [{ value: true }, { value: false }, {}]);
    assert.deepStrictEqual([await page('meterLogin', { profile: 'p-gw' }), await page('codexLogin', { device: false }), await page('codexLogin', { device: true }), await page('budgetSignIn')], [{ value: true }, { value: true }, {}, {}]);
    assert.deepStrictEqual(ran, [...['p-home', 'p-gw', 'p-home'].map((id) => ['profileSignIn', id]), ['claudeSignIn'], ['codexLoginRun', 'Log In'], ['codexLoginRun', 'Device Code'], ['runBudget', 'signIn']]);
    // a chat, of this window's or another's, by that window's pid; nothing of the office's panels goes back
    const opened = []; perch.others.open = (...x) => { opened.push(x); return ui.panels[0]; }; ui.panels.at(-1).show(true, true);
    assert.deepStrictEqual([await value('showChat', { pid: 4711, sid: 'c1', fill: 'an answer' }), await value('showChat', { pid: 4711, sid: 'c1' }), opened], [{}, {}, [[4711, 'c1', { fill: 'an answer' }], [4711, 'c1', { fill: undefined }]]]);
    // one of this window's own that was closed meanwhile: he is told so, and no box gets the words; and one in the side
    // bar, which isn't open
    const side = perch.addSession('claude', { location: 'sidebar' }), worded = () => perch.sessions.filter((s) => s.prefill).map((s) => s.prefill); perch.activeId = null; ui.warnings.length = 0;
    assert.deepStrictEqual([await value('showChat', { sid: 'no-such', fill: 'an answer' }), ui.warnings.splice(0), perch.activeId, worded()], [{}, ['That chat was closed.'], null, []]);
    assert.deepStrictEqual([await value('showChat', { sid: side.id, fill: 'an answer' }), ui.warnings, perch.activeId, side.prefill, worded()], [{}, [], side.id, 'an answer', ['an answer']]);
    // which has the keyboard once it is drawn, as he asked for the words: nothing says that they came by themselves
    const v = fakeView(); m.registered['perch.main'].resolveWebviewView(v.view); v.fire({ type: 'ready' }); assert.deepStrictEqual(v.events(side.id).filter((ev) => ev.kind === 'fill'), [{ kind: 'fill', text: 'an answer' }]);
    perch.dispose();
  }

  // ---- Add a profile…, asked by another window: the form here, whose answer is the profile it added, once that is
  // connected. The form closed, or turned to something else, is no answer, unless what it adds is under way
  {
    const at = async () => {
      const o = await asked({ profiles: [HOME_P] }), got = [], page = (id) => o.ask('page', { name: 'addProfile', vendor: 'codex' }, id).then(() => got.push(o.sent.splice(0)));
      return { ...o, got, page, form: () => o.ui.panels.find((p) => p.viewType === 'perch.connectClaude' && !p.disposed) };
    };
    const add = (o, name) => o.form().fire({ type: 'addProfile', vendor: 'codex', way: 'chatgpt', name }), list = (o) => o.perch.profiles.list.profiles.map((p) => p.name), idOf = (o, name) => o.perch.profiles.list.profiles.find((p) => p.name === name).id;
    { const o = await at(); o.page('a1'); await settle(); assert.deepStrictEqual([o.got, o.form().title], [[], 'Add a Profile']); add(o, 'Acme'); await settle();
      assert.deepStrictEqual([list(o), o.got], [['claude (personal)', 'Acme'], [[{ t: 'answer', id: 'a1', value: idOf(o, 'Acme') }]]]); o.perch.dispose(); }
    // closed, and turned to another form; asked again meanwhile, the one before has no answer, and the form goes on
    { const o = await at(); o.page('a1'); await settle(); o.form().dispose(); await settle(); assert.deepStrictEqual(o.got, [[{ t: 'answer', id: 'a1' }]]);
      o.page('a2'); await settle(); o.perch.connectClaude(); await settle(); assert.deepStrictEqual(o.got.slice(1), [[{ t: 'answer', id: 'a2' }]]);
      o.page('a3'); await settle(); const { add: mode } = o.perch.connect; o.page('a4'); await settle(); assert.deepStrictEqual([o.got.slice(2), o.perch.connect.add === mode], [[[{ t: 'answer', id: 'a3' }]], true]);
      add(o, 'Acme'); await settle(); assert.deepStrictEqual(o.got.slice(3), [[{ t: 'answer', id: 'a4', value: idOf(o, 'Acme') }]]); o.perch.dispose(); }
    // a login that takes its time: the form closed meanwhile, the profile is still the answer once it lands; one that
    // doesn't land is none
    for (const lands of [true, false]) { const o = await at(); o.m.box.codexLoggedIn = false; let land; o.perch.codexLoginRun = () => new Promise((r) => { land = r; });
      o.page('a1'); await settle(); add(o, 'Acme'); await settle(); o.form().dispose(); await settle(); assert.deepStrictEqual([list(o).length, o.got], [2, []]);
      land(lands); await settle(); assert.deepStrictEqual(o.got, [[{ t: 'answer', id: 'a1', ...(lands ? { value: idOf(o, 'Acme') } : {}) }]]); o.perch.dispose(); }
    // asked again while that goes on: the profile is the answer of the ask it was added for, and the other waits on
    { const o = await at(); o.m.box.codexLoggedIn = false; let land; o.perch.codexLoginRun = () => new Promise((r) => { land = r; });
      o.page('a1'); await settle(); add(o, 'Acme'); await settle(); o.page('a2'); await settle(); land(true); await settle(); assert.deepStrictEqual(o.got, [[{ t: 'answer', id: 'a1', value: idOf(o, 'Acme') }]]);
      o.form().dispose(); await settle(); assert.deepStrictEqual(o.got.slice(1), [[{ t: 'answer', id: 'a2' }]]); o.perch.dispose(); }
    // a sign-in refused there, and gone through in a private window
    { const o = await at(); o.page('a1'); await settle(); o.perch.connect.privateRetry = 'p-home'; o.perch.profileSignIn = async () => true; o.form().fire({ type: 'privateSignIn', id: 'p-home' }); await settle();
      assert.deepStrictEqual(o.got, [[{ t: 'answer', id: 'a1', value: 'p-home' }]]); o.perch.dispose(); }
    // one that isn't connected isn't the chat's yet, and the form says so; from the Connections page nobody is told
    { const o = await at(); o.m.box.env = {}; o.page('a1'); await settle(); const said = () => o.form().got.filter((x) => x.type === 'added').map((x) => x.text), aws = (name) => o.form().fire({ type: 'addProfile', vendor: 'codex', way: 'bedrock', name, force: true });
      aws('AWS'); await settle(); assert.deepStrictEqual(o.got, []);
      assert.match(said().at(-1), /The tab it was added from stays where it is until AWS is picked in its footer\.$/); o.form().dispose(); await settle(); assert.deepStrictEqual(o.got, [[{ t: 'answer', id: 'a1' }]]);
      o.perch.addProfile({}); aws('AWS 2'); await settle(); o.form().fire({ type: 'addProfile', vendor: 'codex', way: 'chatgpt', name: 'Acme' }); await settle(); const [first, ...rest] = said();
      assert.doesNotMatch(first, /The tab/); assert.deepStrictEqual([rest, o.sent], [["Added Acme, on this machine's ChatGPT login."], []]); o.perch.dispose(); }
  }

  // ---- codebase search switched on there: search by meaning is offered there, and not here as the setting's change is
  // seen; what is chosen holds, and an install's end is said there
  const INSTALLED = /^Perch: search by meaning is installed\./, NO_ROOM = /^Perch: search by meaning could not be installed: no room/, ALREADY = /^Perch: search by meaning is already installed here\.$/;
  for (const [pick, installs, enabled, said] of [['Install', 1, [true], ['info', INSTALLED]], ['Install', 1, [true], ['error', NO_ROOM]], ['Turn Off', 0, [true, false], null], ['Not Now', 0, [true], null]]) {
    const fails = said && said[0] === 'error', t = await clicked({ options: { codeIndex: { usable: true, ...(fails ? { failInstall: 'no room' } : {}) } } }), { sid, g, m, perch } = t, was = screen(t);
    t.say(g, 'k1', { type: 'searchToggle', sid }); await settle(); assert.deepStrictEqual([g.asks(), kinds(g.posts('k1')).includes('indexStatus')], [[['k1', 'message', OFFER]], true]);   // the panel there is drawn without waiting for it
    await perch.offerSearch(); t.answer(g, { value: pick }); await settle(12);   // and it is offered once, wherever it is
    const [, ...more] = g.asks(); assert.deepStrictEqual([m.ibox.installs, m.ui.configUpdates.map(([, v]) => v), m.globalState.get('perch.codebaseIndex.offered'), more.map(([p, name, x]) => [p, name, x.level]), news(was, screen(t))],
      [installs, enabled, true, said ? [['k1', 'message', said[0]]] : [], []], pick);
    if (said) assert.match(more[0][2].text, said[1]);
    assert.strictEqual(m.ui.traces.some((l) => l.includes('could not be installed: no room')), !!fails); perch.dispose();
  }
  // installed meanwhile, by another window
  {
    const t = await clicked({ options: { codeIndex: { usable: true } } }), { sid, g, m, perch } = t, was = screen(t); t.say(g, 'k1', { type: 'searchToggle', sid }); await settle(); m.ibox.installed = true; t.answer(g, { value: 'Install' }); await settle();
    assert.deepStrictEqual([m.ibox.installs, g.asks().slice(1), news(was, screen(t))], [0, [['k1', 'message', { level: 'info', text: 'Perch: search by meaning is already installed here.' }]], []]); perch.dispose();
  }
  // an install can take minutes, and its end is told in any case: in the page where it was pressed, if that is there by
  // then, one that went on after a break too, or in the one that took its place; with that page gone, here. Its
  // progress shows nowhere
  for (const how of ['there', 'back', 'closed', 'gone', 'another']) for (const [end, level, text] of [['done', 'info', INSTALLED], ['fails', 'error', NO_ROOM], ['already', 'info', ALREADY]]) {
    const t = await clicked({ options: { codeIndex: { usable: true, failInstall: end === 'fails' ? 'no room' : null } } }), { sid, g, m, perch } = t, h = guest(4712), { stamp } = t.guests.get('k1'), was = screen(t); let go;
    m.ibox.hold = new Promise((r) => { go = r; }); t.say(g, 'k1', { type: 'searchToggle', sid }); await settle(); t.answer(g, { value: 'Install' });
    if (end === 'already') m.ibox.installed = true; else { await settle(); assert.deepStrictEqual([m.ibox.installs, g.asks().length], [1, 1]); }   // it is under way
    if (how === 'closed') t.guests.said(g, { t: 'close', page: 'k1' }); else if (how !== 'there') t.guests.gone(g);
    if (how === 'back' || how === 'another') t.open(h, sid, { page: 'k1', next: 'k2', have: how === 'back' ? stamp : null });
    g.sent.length = h.sent.length = 0; go(); await settle(12);
    const said = [g, h].map((w) => w.asks().map(([page, name, x]) => [page, name, x.level])), at = (page) => [[page, 'message', level]], list = level === 'error' ? 'errors' : 'infos';
    const NOWHERE = [[[], []], [list]], there_ = { there: [[at('k1'), []], []], back: [[[], at('k1')], []], another: [[[], at('k2')], []] }; assert.deepStrictEqual([said, news(was, screen(t))], there_[how] || NOWHERE, `${how}, ${end}`);
    assert.match(String(how in there_ ? [g, h].flatMap((w) => w.asks())[0][2].text : m.ui[list].at(-1)), text); perch.dispose();
  }
  // not where it can't run, nor as it is switched off; a switch that couldn't be written leaves the offer to be made
  {
    const toggle = async ({ g, sid, say }) => { g.sent.length = 0; say(g, 'k1', { type: 'searchToggle', sid }); await settle(); return g.asks().length; };
    for (const options of [{}, { codeIndex: { usable: true }, config: { 'codebaseIndex.enabled': true } }]) { const t = await clicked({ options }); assert.deepStrictEqual([await toggle(t), t.m.ui.configUpdates.length], [0, 1]); t.perch.dispose(); }
    const t = await clicked({ options: { codeIndex: { usable: true } } }), { g, m, perch } = t; m.ui.failConfigUpdate = 'read-only'; assert.strictEqual(await toggle(t), 0); m.ui.failConfigUpdate = null;
    assert.deepStrictEqual([await toggle(t), m.ui.infos], [1, []]); t.answer(g); await settle(); assert.deepStrictEqual([await toggle(t), await toggle(t)], [0, 0]); perch.dispose();
  }
  // offered as an agent starts: where the message was written that started it, a queued one's too, or the pack picked
  {
    const first = async (kind, go) => {
      const o = await office({ codeIndex: { usable: true }, config: { 'codebaseIndex.enabled': true } }), { s, sid, panel } = o.tab(kind), g = guest(4711), h = guest(4712); await settle(); o.page(g, sid); o.page(h, sid, 'k2');
      await go({ o, s, sid, panel, g, h }); await settle(); const at = [g.asks(), h.asks()].map((l) => l.map(([, name]) => name)); const here_ = o.ui.infos.length; o.perch.dispose(); return [...at, here_];
    };
    const send = ({ o, sid }, w, page) => o.say(w, page, { type: 'send', sid, text: 'hold', n: 1 });
    for (const kind of ['Claude', 'Codex']) {
      assert.deepStrictEqual(await first(kind, (t) => send(t, t.g, 'k1')), [['message'], [], 0], kind); assert.deepStrictEqual(await first(kind, (t) => t.panel.fire({ type: 'send', sid: t.sid, text: 'hold' })), [[], [], 1], kind);
    }
    const again = ({ o, s }) => { o.perch.searchOffered = false; s.agent.ended = true; };   // as if it hadn't been offered
    assert.deepStrictEqual(await first('Codex', async (t) => { t.panel.fire({ type: 'send', sid: t.sid, text: 'hold' }); send(t, t.h, 'k2'); t.o.ui.infos.length = 0; again(t); t.s.agent.finish(); }), [[], ['message'], 0]);
    assert.deepStrictEqual(await first('Claude', async (t) => { t.panel.fire({ type: 'send', sid: t.sid, text: 'hi' }); await settle(); t.o.ui.infos.length = 0; again(t); t.o.say(t.g, 'k1', { type: 'setPack', sid: t.sid, pack: 'none' }); }), [['message'], [], 0]);
  }

  // ---- Codex refuses its login: the way to log in again is offered where the turn's message was written, and in the
  // note. One offer at a time here, and one in each page that another window shows: one that waits keeps none from the
  // others
  {
    const TEXT = /^Codex's login on .+ was refused: ChatGPT ended its session\. Perch runs it with your ChatGPT login/, REFUSED = 'Your session has ended. Please log in again.';
    const o = await office(), { s, sid, panel } = o.tab('Codex'), g = guest(4711), h = guest(4712), { m, perch } = o; let n = 0; await settle(); o.page(g, sid); o.page(h, sid, 'k2');
    const turn = async (w, page, chat = s) => {
      m.box.codexStamp = `stamp-${++n}`; for (const x of [g, h]) x.sent.length = 0; if (w) o.say(w, page, { type: 'send', sid: chat.id, text: 'hold', n }); else panel.fire({ type: 'send', sid, text: 'hold' });
      chat.agent.emit({ kind: 'error', text: REFUSED }); chat.agent.emit({ kind: 'busy', busy: false }); chat.agent.running = false; await settle();
    };
    m.vscode.window.showWarningMessage = (text, ...labels) => { m.ui.warnings.push([text, labels]); return new Promise(() => {}); };   // one that waits
    for (let i = 0; i < 2; i++) { await turn(); assert.deepStrictEqual([g.asks(), m.ui.warnings.length, m.ui.warnings[0][1]], [[], 1, ['Log In', 'Device Code']]); }
    await turn(g, 'k1'); const [[page, name, { text, ...args }], ...more] = g.asks(); assert.match(text, TEXT); assert.deepStrictEqual([page, name, args, more, h.asks()], ['k1', 'message', { level: 'warn', buttons: ['Log In', 'Device Code'] }, [], []]);
    const [{ id }] = g.of('ask'); await turn(g, 'k1'); assert.deepStrictEqual(g.asks(), []);   // offered there already
    const two = o.tab('Codex').s; o.page(g, two.id, 'k3'); await turn(g, 'k3', two); assert.deepStrictEqual(g.asks().map(([p, what]) => [p, what]), [['k3', 'message']]);   // another page of that window
    await turn(h, 'k2'); assert.deepStrictEqual([h.asks().length, m.ui.warnings.length], [1, 1]);
    // dismissed there, nothing runs, and the next refusal is offered again: Log In, by the browser there
    o.answer(h); await settle(); assert.strictEqual(h.asks().length, 1); await turn(h, 'k2'); o.answer(h, { value: 'Log In' }); await settle(); assert.deepStrictEqual(h.asks().slice(1), [['k2', 'page', { name: 'codexLogin', device: false }]]);
    // Device Code: the login there, and once it is over the notes here say so
    const notes = () => s.history.filter((x) => x.nid === 'codexLogin').map((x) => !!x.actions); assert.ok(notes().includes(true));
    g.sent.length = 0; o.guests.said(g, { t: 'answer', id, value: 'Device Code' }); await settle(); assert.deepStrictEqual([g.asks(), notes().includes(true)], [[['k1', 'page', { name: 'codexLogin', device: true }]], true]);
    m.box.codexStamp = 'stamp-new'; o.answer(g, { value: true }); await settle(); assert.deepStrictEqual([notes().includes(true), m.ui.infos, m.ui.terminals], [false, [], []]);
    await turn(g, 'k1'); assert.strictEqual(g.asks().length, 1);   // the offer is over, and another is made
    perch.dispose();
  }
  // Log In under the note: the login there; that it didn't come leaves the buttons, and so does one that Codex refused
  for (const [lands, stamp, left] of [[false, 'stamp-1', true], [true, 'stamp-1', true], [true, 'stamp-2', false]]) {
    const o = await office(), { s, sid } = o.tab('Codex'), g = guest(4711), { m, perch } = o; o.page(g, sid); perch.codexRefused(); s.post({ kind: 'note', nid: 'codexLogin', text: 'Log in.', actions: [{ id: 'codexLogin', label: 'Log In' }] });
    o.say(g, 'k1', { type: 'noteAction', sid, action: 'codexLogin' }); assert.deepStrictEqual(g.asks(), [['k1', 'page', { name: 'codexLogin', device: false }]]);
    m.box.codexLoggedIn = lands; m.box.codexStamp = stamp; o.answer(g); await settle(); assert.strictEqual(!!s.history.at(-1).actions, left, `${lands} ${stamp}`); perch.dispose();
  }

  // ---- a sign-in that passed there ends what the last one here found, so that the profile runs here again; one that
  // didn't leaves it
  for (const click of [{ type: 'meterLogin' }, { type: 'noteAction', action: 'profileSignIn:p-home' }, { type: 'noteAction', action: 'claudeRelogin' }]) {
    const t = await clicked(), { sid, g, perch } = t; perch.signInVerdicts = new Map([['p-home', { text: 'The account could not be confirmed.', unconfirmed: true }], ['p-other', { text: 'x' }]]);
    for (const value of [false, undefined, 'yes', 1]) {
      t.say(g, 'k1', { sid, ...click }); t.answer(g, { value }); await settle(); assert.notStrictEqual(perch.signInUnconfirmed('p-home'), '', JSON.stringify(value));
      assert.strictEqual(t.logged().length, value === 'yes' ? 1 : 0, JSON.stringify(value));   // that it didn't is an answer, too; and what is none is logged once
    }
    t.say(g, 'k1', { sid, ...click }); t.answer(g, { value: true }); await settle(); assert.deepStrictEqual([perch.signInUnconfirmed('p-home'), perch.signInVerdict('p-other')], ['', 'x'], click.action || click.type); perch.dispose();
  }
  // the footer's Log In is for the chat's own profile where that is a sign-in's, else for ~/.claude's
  for (const [profile, over] of [['p-two', 'p-two'], ['p-gw', 'p-home']]) {
    const t = await clicked({ options: { profiles: [HOME_P, { ...HOME_P, id: 'p-two', name: 'Acme', folder: '~/two' }, FAR] } }), { s, sid, g, perch } = t, ids = ['p-home', 'p-two', 'p-gw']; s.profile = profile; perch.signInVerdicts = new Map(ids.map((id) => [id, { text: 'x' }]));
    t.say(g, 'k1', { type: 'meterLogin', sid }); assert.deepStrictEqual(g.asks(), [['k1', 'page', { name: 'meterLogin', profile }]]); t.answer(g, { value: true }); await settle();
    assert.deepStrictEqual([...perch.signInVerdicts.keys()], ids.filter((id) => id !== over), profile); perch.dispose();
  }
  // a login has come since the footer said so, made in a terminal, say: its reading is asked for, and no sign-in opens,
  // there or here
  {
    const t = await clicked({ options: { profiles: [{ ...HOME_P, folder: '~/two' }] } }), { sid, g, perch, m } = t, dir = path.join(m.home, 'two'), click = async () => { t.say(g, 'k1', { type: 'meterLogin', sid }); await settle(); return [g.asks(), m.ui.terminals.length, m.box.usageAsked]; };
    assert.deepStrictEqual(await click(), [[['k1', 'page', { name: 'meterLogin', profile: 'p-home' }]], 0, []]); t.answer(g, { value: false }); await settle(); g.sent.length = 0;
    fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: 'next-login' } }));
    assert.deepStrictEqual(await click(), [[], 0, ['next-login']]); perch.dispose();
  }

  // ---- the gateway's budget: the sign-in runs there, its figures are read here once it is over, and the footer says
  // meanwhile that it goes on; a read that goes is stopped first, as for a sign-in here
  {
    const t = await clicked(), { s, sid, g, panel, perch } = t, ran = []; let hold = null; const R = { ok: true, reading: { limit: 10, used: 1, currency: 'USD', extras: [] } };
    perch.budgetApplies = () => true; s.onWindowGateway = () => true; perch.runBudget = async (mode, o) => { ran.push([mode, !!(o && o.signal), !!(o && o.onProgress)]); if (hold) await hold; return R; };
    perch.syncBudget(); await settle(); ran.length = 0; const click = () => t.say(g, 'k1', { type: 'budgetSignIn', sid });
    click(); click(); await settle(); assert.deepStrictEqual([g.asks(), ran, perch.budget.signingIn], [[['k1', 'page', { name: 'budgetSignIn' }]], [], true]);
    t.answer(g); await settle(); assert.deepStrictEqual([ran, perch.budget.signingIn, perch.budget.state().signIn], [[['read', true, false]], false, 'none']);
    let go; hold = new Promise((r) => { go = r; }); perch.budget.refresh(); await settle(); g.sent.length = ran.length = 0; click(); await settle(); assert.deepStrictEqual([g.asks().length, perch.budget.signingIn], [0, true]);
    go(); hold = null; await settle(); assert.deepStrictEqual([g.asks().length, ran], [1, []]); t.answer(g); await settle(); assert.deepStrictEqual(ran, [['read', true, false]]);
    ran.length = g.sent.length = 0; panel.fire({ type: 'budgetSignIn', sid }); await settle(); assert.deepStrictEqual([ran, g.asks()], [[['signIn', true, true]], []]); perch.dispose();
  }

  // ---- a settings file that Not a secret couldn't write is said where that was pressed: in the check above the box,
  // or under a note
  {
    const t = await clicked({ options: { config: { 'secretCheck.enabled': true } } }), { s, sid, g, m, perch } = t, settings = path.join(m.home, '.claude', 'settings.json'); fs.mkdirSync(path.dirname(settings), { recursive: true }); fs.writeFileSync(settings, '{ not json');
    s.post({ kind: 'note', nid: 'secret-1', text: 'Hidden.' }); perch.secretFinds = new Map([['secret-1', { sid, outcome: 'seen', rules: [], allow: [{ hash: 'c'.repeat(64) }], values: [] }]]);
    for (const click of [{ type: 'secretAllow', hash: 'b'.repeat(64) }, { type: 'noteAction', action: 'secretNotSecret:secret-1' }]) {
      perch.secretFilesSaid = false; g.sent.length = 0; const was = screen(t); t.say(g, 'k1', { sid, ...click }); await settle();
      assert.deepStrictEqual([g.asks(), news(was, screen(t))], [[['k1', 'message', { level: 'info', text: "~/.claude/settings.json isn't plain JSON, so Agentic Works didn't add the secret check there: Claude Code outside the Agents tabs runs without it." }]], []], click.type);
    }
    perch.dispose();
  }

  // ---- dictation from a page there: what the microphone says on the way is that page's alone; the chat's own page is
  // told of its own
  {
    const t = await clicked(), { s, sid, g, panel, perch } = t, h = guest(4712); t.page(h, sid, 'k2'); panel.got.length = 0;
    const said = () => [g.posts('k1'), h.posts('k2'), panel.got].map(events), clear = () => { g.sent.length = h.sent.length = panel.got.length = 0; };
    t.say(g, 'k1', { type: 'voiceStart', sid }); const { id } = g.of('ask')[0], answer = (x) => t.guests.said(g, { t: 'answer', id, ...x });
    const PHASES = [{ kind: 'voice', phase: 'starting' }, { kind: 'voice', phase: 'recording', level: 0.4, seconds: 1, device: 'Headset', maxSeconds: 180, silent: false }, { kind: 'note', text: 'Dictation stopped at the 180 second limit.' }, { kind: 'error', text: 'Voice input: no microphone' }];
    for (const more of PHASES) answer({ more }); assert.deepStrictEqual([said(), t.logged()], [[PHASES, [], []], []]); clear();
    // an event that doesn't fit is left, and logged without a word of it, once however many come; so is such an answer.
    // A late one is no fault
    const lines = () => t.logged().map((l) => l.replace(/^.*?other windows: window 4711: /, '')); answer({ more: 'x' }); assert.deepStrictEqual([said(), lines()], [[[], [], []], [misfit('dictate', true)]]);
    for (const more of [null, 7, 'x', [], {}, { kind: 'text', text: 'SECRET' }, { kind: 'voice' }, { kind: 'voice', phase: 7 }, { kind: 'voice', phase: 'SECRET' }, { kind: 'error', text: 7 }, { kind: 'note', text: '' }, { kind: 'note', text: 'x', actions: [{ id: 'claudeLogin' }] }]) {
      answer({ more }); assert.deepStrictEqual([said(), lines()], [[[], [], []], []], JSON.stringify(more));
    }
    // the words are in the box by then, put there by the window of that page (sharedTabs.js): none are looked for here
    answer({ value: 'rotate the keys ' }); await settle(); assert.deepStrictEqual([said(), s.prefill, lines()], [[[], [], []], '', []]); clear();
    answer({ value: 'again' }); for (const more of [PHASES[0], 7]) answer({ more }); await settle(); assert.deepStrictEqual([said(), lines()], [[[], [], []], []]);
    for (const value of [7, '', null, undefined]) { t.say(g, 'k1', { type: 'voiceStart', sid }); t.answer(g, { value }); } await settle(); assert.deepStrictEqual([said(), s.prefill, lines()], [[[], [], []], '', [misfit('dictate')]]);
    // the chat's own, meanwhile, is recorded here, for its own page
    panel.fire({ type: 'voiceStart', sid }); await settle(); panel.fire({ type: 'voiceStop', sid }); await settle(); assert.deepStrictEqual([said()[0], [...new Set(said()[2].map((x) => x.phase || x.text))]], [[], ['starting', 'recording', 'transcribing', 'idle', 'hello world ']]);
    panel.fire({ type: 'voiceStart', sid }); await settle(); clear(); t.say(g, 'k1', { type: 'voiceCancel' }); await settle(); assert.deepStrictEqual([g.asks(), perch.voice.now.sid], [[['k1', 'dictate', { do: 'cancel' }]], sid]); panel.fire({ type: 'voiceCancel' }); await settle(); assert.strictEqual(perch.voice.now, null);
    perch.dispose();
  }
  // a connection that breaks while he speaks there takes the ask with it: the page that goes on over the next one shows
  // a dictation still, so it is told that none runs. No other page hears of it, nor does a new one in its place; and
  // what is recorded here goes on, and says how loud it is as time passes
  {
    const voiced = (msgs) => events(msgs).filter((ev) => ev.kind === 'voice');
    const t = await clicked(), { sid, g, panel, perch } = t, h = guest(4712), next = guest(4711), { stamp } = t.guests.get('k1'); t.page(h, sid, 'k2'); panel.fire({ type: 'voiceStart', sid }); await settle();
    for (const [w, have, key, told] of [[g, stamp, 'k1', [{ kind: 'voice', phase: 'idle' }]], [next, null, 'k3', []]]) {
      t.say(w, 'k1', { type: 'voiceStart', sid }); t.answer(w, { more: { kind: 'voice', phase: 'recording' } }); assert.deepStrictEqual(events(w.posts('k1')).at(-1), { kind: 'voice', phase: 'recording' });
      t.guests.gone(w); await settle(); next.sent.length = h.sent.length = panel.got.length = 0; t.open(next, sid, { page: 'k1', next: 'k3', have }); if (key === 'k3') t.say(next, key, { type: 'ready' }); await settle();
      assert.deepStrictEqual([voiced(next.posts(key)), voiced(h.posts('k2')), voiced(panel.got).filter((ev) => ev.phase !== 'recording')], [told, [], []], key); assert.strictEqual(perch.voice.now.sid, sid);
    }
    perch.dispose();
  }
  // and in the window that is asked: the phases go back as they come, then the words. One dictation at a time there
  {
    const o = await asked(), { m, perch, sent } = o, { calls } = m.abox, VOICE = (l) => l.filter((x) => x.more).map((x) => x.more.phase || x.more.text), over = (l) => l.filter((x) => !x.more), clear = () => { sent.length = calls.length = 0; };
    const does = (what, id) => o.ask('dictate', { do: what }, id), ops = () => calls.map(([op]) => op).filter((op) => op !== 'level');
    does('start'); await settle(); assert.deepStrictEqual([VOICE(sent), over(sent), ops()], [['starting', 'recording'], [], ['available', 'start']]); await perch.voice.tick();
    assert.deepStrictEqual(sent.at(-1), { t: 'answer', id: 'a1', more: { kind: 'voice', phase: 'recording', level: 0.4, seconds: 1.2, device: 'Headset Microphone', maxSeconds: 180, silent: false } }); clear();
    await does('stop', 'a2'); await settle(); assert.deepStrictEqual([VOICE(sent), over(sent), perch.voice.now], [['transcribing', 'idle'], [{ t: 'answer', id: 'a1', value: 'hello world ' }, { t: 'answer', id: 'a2' }], null]); clear();
    // pressed again, it stops: the words are the first ask's
    does('start', 'b1'); await settle(); await does('start', 'b2'); await settle(); assert.deepStrictEqual(over(sent), [{ t: 'answer', id: 'b1', value: 'hello world ' }, { t: 'answer', id: 'b2' }]); clear();
    // nothing heard, and the limit reached: said before the end
    m.vbox.text = '  '; does('start', 'h1'); await settle(); await does('stop', 'h2'); assert.deepStrictEqual([VOICE(sent).slice(2), over(sent)[0]], [['transcribing', 'idle', 'Voice input heard no words.'], { t: 'answer', id: 'h1' }]); m.vbox.text = 'hello world'; clear();
    m.abox.stop = { ...m.abox.stop, ended: 'max' }; does('start', 'h3'); await settle(); await does('stop', 'h4'); assert.deepStrictEqual([VOICE(sent).slice(3), over(sent)[0].value], [['idle', 'Dictation stopped at the 180 second limit. Set perchAudio.maxSeconds to change it.'], 'hello world ']); m.abox.stop.ended = null; clear();
    // the tab here closed while the words are worked out: they go nowhere
    m.vbox.text = () => { perch.voice.closed('k1'); return 'late'; }; does('start', 'h5'); await settle(); await does('stop', 'h6'); await settle();
    assert.deepStrictEqual([VOICE(sent).slice(2), over(sent)], [['transcribing', 'idle'], [{ t: 'answer', id: 'h5' }, { t: 'answer', id: 'h6' }]]); m.vbox.text = 'hello world'; clear();
    // called off; lost; and the tab here closed, while it is recorded or as it begins: nothing is recorded any more
    does('start', 'd1'); await settle(); clear(); await does('cancel', 'd2'); assert.deepStrictEqual([VOICE(sent), over(sent), ops()], [['idle'], [{ t: 'answer', id: 'd1' }, { t: 'answer', id: 'd2' }], ['cancel']]); clear();
    does('start', 'd3'); await settle(); clear(); m.abox.level = { ok: false, error: 'unplugged' }; await perch.voice.tick(); await settle(); assert.deepStrictEqual([VOICE(sent), over(sent)], [['idle', 'Voice input: the recording was lost: unplugged'], [{ t: 'answer', id: 'd3' }]]); m.abox.level = { ok: true, level: 0, seconds: 1, ended: null }; clear();
    does('start', 'd4'); await settle(); clear(); perch.voice.closed('k1'); await settle(); assert.deepStrictEqual([over(sent), ops(), perch.voice.now], [[{ t: 'answer', id: 'd4' }], ['cancel'], null]); clear();
    does('start', 'd5'); perch.voice.closed('k1'); await settle(); assert.deepStrictEqual([VOICE(sent), over(sent), ops(), perch.voice.now, perch.voice.busy], [['starting', 'idle'], [{ t: 'answer', id: 'd5' }], ['available', 'start', 'cancel'], null, false]); clear();
    await does('stop', 'd6'); await does('cancel', 'd7'); await settle(); assert.deepStrictEqual([sent, ops()], [[{ t: 'answer', id: 'd6' }, { t: 'answer', id: 'd7' }], []]); clear();   // with none going
    // none could begin, one is being started, or a tab of this window dictates: said, and over at once
    m.abox.start = { ok: false, error: 'no microphone' }; await does('start', 'e1'); assert.deepStrictEqual([VOICE(sent), over(sent)], [['starting', 'idle', 'Voice input: no microphone'], [{ t: 'answer', id: 'e1' }]]); m.abox.start = { ok: true, id: 'rec-2', device: 'Headset Microphone', maxSeconds: 180 }; clear();
    const { sid, panel } = o.tab(); panel.fire({ type: 'voiceStart', sid }); await does('start', 'e2'); assert.deepStrictEqual(sent, [{ t: 'answer', id: 'e2' }]); await settle(); clear(); panel.got.length = 0;
    await does('start', 'e3'); assert.deepStrictEqual([sent, events(panel.got), perch.voice.now.sid], [[{ t: 'answer', id: 'e3', more: { kind: 'error', text: 'Voice input: another tab is dictating.' } }, { t: 'answer', id: 'e3' }], [], sid]); clear();
    await does('stop', 'e4'); await does('cancel', 'e5'); assert.strictEqual(perch.voice.now.sid, sid); panel.fire({ type: 'voiceStop', sid }); await settle(); assert.deepStrictEqual([inBox(panel.got), over(sent).length], [[{ kind: 'insert', text: 'hello world ' }], 2]); clear();
    // a companion that fails altogether: the ask is over, and another can begin
    perch.voice.where = async () => { throw new Error('no answer'); }; await does('start', 'f1'); assert.deepStrictEqual([over(sent), o.logs.splice(0).map((l) => l.split('\n')[0])], [[{ t: 'answer', id: 'f1' }], ['an ask, "dictate": Error: no answer']]); delete perch.voice.where; clear();
    does('start', 'f2'); await settle(); assert.deepStrictEqual([VOICE(sent), over(sent), sent.map((x) => x.id), perch.voice.now.sid], [['starting', 'recording'], [], ['f2', 'f2'], 'k1']); perch.dispose();
  }

  // ---- by themselves. there: what each takes for an answer to what was asked, and what it doesn't, of which the log
  // has a line, by the ask alone. No answer, and the no of a sign-in, are no fault
  for (const [name, args, fit, ...others] of [
    ['message', { buttons: ['Yes', 'No'] }, ['Yes', 'No'], 'Maybe', 7, true, ['Yes']], ['message', {}, [], 'Yes'], ['pick', { items: [{ label: 'a' }, { label: 'b' }] }, [0, 1], -1, 2, 0.5, '1', [1], true],
    ['input', { empty: 'None.', max: 3, tooLong: 'Up to 3.' }, ['abc'], '', ' ', 'abcd', 7, ['abc']], ['input', {}, [''], 7], ['files', { folder: '/' }, [['/a', '/b']], '/a', ['/a', 7], [''], {}],
    ['page', { name: 'addProfile' }, ['p-1'], '', 7, true, false, ['p-1']], ['page', { name: 'signIn' }, [true, false], 'yes', 1, {}], ['dictate', { do: 'start' }, ['the keys '], '', 7, true, ['the keys']],
    ['secretUse', {}, [true, false], 'Allow', 'true', 1, {}, [true]],
    ...['showFile', 'showText', 'openAddress', 'copy', 'showChat'].map((x) => [x, {}, [], 'x', true, 7])]) {
    const lines = [], got = async (x) => [await there(async () => x, { log: (l) => lines.push(l) })[name](args, { onMore() {} }), lines.splice(0)];
    for (const x of [undefined, ...fit]) assert.deepStrictEqual(await got(x), [x, []], `${name}: ${JSON.stringify(x)}`);
    for (const x of [...others, null]) assert.deepStrictEqual(await got(x), [undefined, [misfit(name)]], `${name}: ${JSON.stringify(x)}`);
  }
  // here's functions and there's are the same ones; an asker's ids are its own, and it is over with what was asked for
  // one page, or for all
  {
    const o = await office(), names = ['copy', 'dictate', 'files', 'input', 'message', 'openAddress', 'page', 'pick', 'secretUse', 'showChat', 'showFile', 'showText'];
    assert.deepStrictEqual([here({ vscode: o.m.vscode, view: o.perch }), there(async () => undefined, {})].map((ui) => Object.keys(ui).sort()), [names, names]); o.perch.dispose();
    const sent = [], unknown = [], asker = () => createAsker((m) => { sent.push(m); return true; }, { onUnknown: (page) => unknown.push(page) }), one = asker(), two = asker(), more = [];
    const p = one.ask('files', { folder: '/' }, { page: 'k1', onMore: (x) => more.push(x) }), q = two.ask('files', {}, { page: 'k1' }); assert.deepStrictEqual({ ...sent[0], id: '' }, { t: 'ask', id: '', page: 'k1', ask: 'files', args: { folder: '/' } });
    two.answered({ id: sent[0].id, value: ['/a'] }); one.answered({ id: sent[0].id, more: 1 }); one.answered({ id: sent[0].id, value: ['/b'] }); one.answered({ id: sent[0].id, more: 2 }); two.gone('k2'); two.answered({ id: sent[1].id, more: 3 }); two.gone('k1');
    assert.deepStrictEqual([await p, await q, more, unknown], [['/b'], undefined, [1], []]);
    const all = ['k1', 'k2'].map((page) => one.ask('input', {}, { page })); one.gone(); assert.deepStrictEqual(await Promise.all(all), [undefined, undefined]);
  }

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('GUEST ASKS OK');
})().catch((e) => { console.error('GUEST ASKS FAILED:', e.stack || e.message); process.exit(1); });
