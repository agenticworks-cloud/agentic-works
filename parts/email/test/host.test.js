'use strict';
// Email's extension host against a fake vscode and a fake Teams sign-in offered through Agentic Works' own services.
// No network, no real home folder.
const test = require('node:test'); const assert = require('node:assert');
const { install, memento, secrets } = require('./vscodeStub');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { Services } = require('../../../src/services');
const { createSignInService } = require('../../teams/src/signInService');
const { ui } = install();
const ext = require('../src/extension');
const { createStore } = require('../src/store');
const { clock } = require('../src/time');
const { WELL_KNOWN } = require('../src/mail');

const SWITCH = 'agenticWorks.teams.enabled';
const tick = () => new Promise((r) => setImmediate(r));
/** Long enough for a check's Graph calls and file writes to finish: they are all promises and sync file calls. */
const settle = async () => { for (let i = 0; i < 12; i++) await tick(); };

const MIN = 60000;
const T0 = new Date(2026, 11, 5, 14, 0).getTime();
const iso = (ms) => new Date(ms).toISOString();
const GRAPH = 'https://graph.microsoft.com/v1.0';

const dirs = [];
function tmpConfig() { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pigeon-host-')); dirs.push(d); return d; }
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

/** The Graph paths mail.js calls, answered from what the test sets; `fail` makes every call fail the same way. `tag`
 *  goes into each delta link, to tell one account's from another's; `holdSent` holds the next read of Sent Items,
 *  `holdThread` the next read of a thread, and `holdPage` the next read of a page of a folder of his (by its id) or of
 *  the search. `folders` is the top level of his folders, `folderMessages[id]` a folder's emails, newest first (a read
 *  with Outlook's sorting as a filter has only those sorted so, one with no `inferenceClassification` being Focused),
 *  and `found` what a search finds; Outlook's six answer by their names, with the ids `folder-<name>`, and no folder
 *  has folders in it. */
function fakeGraph() {
  const g = { messages: [], sent: [], fail: null, urls: [], thread: [], threadCalls: 0, tag: '', holdSent: null,
    holdThread: null, holdPage: null, folders: [], folderMessages: {}, found: [], otherGone: false, listFail: false,
    sentitems: null, sentAsks: 0 };
  const reply = (status, body, headers = {}) => ({
    status, ok: status < 300, text: async () => JSON.stringify(body), headers: { get: (k) => headers[k.toLowerCase()] || null },
  });
  g.fetch = async (url) => {
    g.urls.push(url);
    if (g.fail === 'offline') throw new Error('network down');
    if (g.hold && url.includes('delta')) {   // a request held open: its answer is what the inbox said when it was made
      const held = g.hold; const asked = g.messages; const failWith = g.holdFail;
      g.hold = null; g.holdFail = null;
      await held;
      if (failWith) return reply(failWith.status, { error: { code: 'denied' } });
      return reply(200, { value: asked, '@odata.deltaLink': GRAPH + '/delta/held' });
    }
    if (g.fail) return reply(g.fail.status, { error: { code: 'denied', message: 'no' } }, g.fail.headers);
    const p = url.replace(GRAPH, '');
    // the folders and the search, each on its exact path, so that the check's reads below still get their answers
    if (p.startsWith('/me/mailFolders/sentitems?') && g.sentitems) { g.sentAsks = g.sentAsks + 1; return reply(g.sentitems, { error: { code: 'x' } }); }
    const named = WELL_KNOWN.find((name) => p.startsWith(`/me/mailFolders/${name}?`));
    if (named) return reply(200, { id: 'folder-' + named });
    if (p.startsWith('/me/mailFolders?')) return g.listFail ? reply(503, { error: { code: 'busy' } }) : reply(200, { value: g.folders });
    if (/^\/me\/mailFolders\/[^/?]+\/childFolders\?/.test(p)) return reply(200, { value: [] });
    const folderId = decodeURIComponent((/^\/me\/mailFolders\/([^/?]+)\/messages\?/.exec(p) || [])[1] || '');
    if (g.holdPage && (folderId.startsWith('folder-') || p.startsWith('/me/messages?$search='))) {
      const held = g.holdPage; g.holdPage = null; await held;
    }
    const sorting = (/inferenceClassification eq '(\w+)'/.exec(decodeURIComponent(p)) || [])[1];
    if (sorting === 'other' && g.otherGone) return reply(404, { error: { code: 'ErrorItemNotFound' } });
    const sorted = (all) => all.filter((m) => !sorting || (m.inferenceClassification || 'focused') === sorting);
    if (g.folderMessages[folderId]) return reply(200, { value: sorted(g.folderMessages[folderId]) });
    if (p.startsWith('/me/messages?$search=')) return reply(200, { value: g.found });
    if (p.startsWith('/me?')) return reply(200, { mail: 'sean@example.com', userPrincipalName: 'sean@example.com' });
    if (p.includes('/mailFolders/inbox/messages/delta') || p.startsWith('/delta/')) {
      return reply(200, { value: g.messages, '@odata.deltaLink': GRAPH + '/delta/' + g.tag + g.urls.length });
    }
    if (p.startsWith('/me/messages?')) {
      if (g.holdThread) { const held = g.holdThread; g.holdThread = null; await held; }
      g.threadCalls++;
      return reply(200, { value: g.thread });
    }
    if (p.includes('internetMessageHeaders')) return reply(200, { internetMessageHeaders: [] });
    if (p.includes('/mailFolders/sentitems/messages')) {
      if (g.holdSent) { const held = g.holdSent; g.holdSent = null; await held; }
      return reply(200, { value: g.sent });
    }
    return reply(404, { error: { code: 'nope' } });
  };
  g.deltaCalls = () => g.urls.filter((u) => u.includes('delta')).length;
  return g;
}

/** An email from Ana to him, received `ago` ms before T0. */
function inbound(id, over = {}) {
  return Object.assign({
    id, conversationId: 'conv-' + id, receivedDateTime: iso(T0 - 30 * MIN),
    from: { emailAddress: { name: 'Ana Silva', address: 'ana.silva@example.com' } },
    toRecipients: [{ emailAddress: { name: 'Sean', address: 'sean@example.com' } }],
    subject: 'Budget numbers by Friday?', bodyPreview: 'Can you send them?', webLink: 'https://example.com/m/' + id,
  }, over);
}

/** Timers a test fires by hand: the poller's next run. */
function fakeTimers() {
  const t = { pending: null, set: (fn, ms) => { t.pending = fn; t.lastMs = ms; return 1; }, clear: () => { t.pending = null; } };
  t.fire = async () => { const fn = t.pending; t.pending = null; if (fn) fn(); await settle(); };
  return t;
}

/** Teams' sign-in as the hooks of a test say; `world` is what the sign-in is like, changed by the test. A token read
 *  waits for `world.tokenWait` while it is set. */
function teamsService(world) {
  const made = createSignInService({
    signedIn: () => world.signedIn, account: () => (world.signedIn ? { username: 'ben.carter@example.com', id: world.accountId || 'u1' } : null),
    method: () => 'editor', company: () => false, mail: () => world.mail,
    accessToken: async () => {
      world.reads = (world.reads || 0) + 1;
      if (world.tokenWait) await world.tokenWait;
      if (world.tokenError) throw world.tokenError;
      if (world.onRead) world.onRead();   // what this window's Teams learns when it reads its token
      return 'x';
    },
    refresh: async () => { if (world.refreshError) throw world.refreshError; }, signIn: async () => { world.signIns++; },
    allowMail: async () => { world.allowCalls++; return world.allowAnswer; },
  });
  return made;
}

/** A fresh window: the fake vscode reset, Email activated with the services registry of a test. */
function boot(o = {}) {
  ui.commands = {}; ui.executed = []; ui.contexts = {}; ui.trees = []; ui.providers = {}; ui.providerOptions = {}; ui.updates = []; ui.scopes = {};
  ui.progress = []; ui.inputs = []; ui.inputBoxes = [];
  const commands = ui.commands; const contexts = ui.contexts;
  ui.config = { [SWITCH]: true, ...(o.config || {}) };
  const world = { signedIn: true, mail: 'allowed', signIns: 0, allowCalls: 0, allowAnswer: 'allowed', ...(o.world || {}) };
  const made = teamsService(world);
  const services = new Services({ log: () => {} });
  const context = { subscriptions: [], services: services.forPart('email'), extensionUri: require('vscode').Uri.file(path.join(__dirname, '..')), workspaceState: o.workspaceState };
  const offer = () => services.forPart('teams').offer('microsoftSignIn', made.service);
  if (o.offered) o.offer = offer();
  const graph = o.graph || fakeGraph();
  const timers = o.timers || fakeTimers();
  const configDir = o.configDir || tmpConfig();
  const cacheDir = o.cacheDir || tmpConfig();   // the copies agents read: a folder of the test's own
  const clockNow = o.clock || { t: T0 };
  const watchers = o.watchers || [];
  const watch = (dir, cb) => { watchers.push(cb); return { close() {}, on() {} }; };
  ext.activate(context, { fetch: graph.fetch, configDir, cacheDir, timers, now: () => clockNow.t, watch });
  // the sidebar's page is on screen from the start: its view is resolved, and `page()` is the last state posted to it
  const view = o.unresolved ? null : ui.resolveSidebar('pigeon.list');   // o.unresolved: the webview is never opened
  const posted = () => view.webview.posted.filter((m) => m.type === 'state');
  const page = () => posted().at(-1);
  return { context, world, made, services, offer, wants: () => made.wantsMail(), state: () => contexts['pigeon.state'],
    commands, graph, timers, configDir, cacheDir, copies: path.join(cacheDir, 'email'), clock: clockNow, watchers, view, posted, page,
    rows: () => page().rows, line: () => page().needs.line, notes: () => (page().note ? [page().note.text] : []),
    needs: () => page().needs.rows || [], needsNotes: () => (page().needs.note ? [page().needs.note.text] : []),
    names: () => page().folders.map((f) => f.name),
    send: async (m) => { view.webview._receive(m); await settle(); },
    store: () => createStore({ dir: path.join(configDir, 'email'), now: () => clockNow.t, watch }),
    stop: () => { ext.deactivate(); for (const d of context.subscriptions.splice(0)) d.dispose(); } };
}

test('with Teams switched off the state is teamsOff, and Switch Teams on puts it back on where it was off', async () => {
  const w = boot({ config: { [SWITCH]: false } });
  ui.scopes[SWITCH] = { defaultValue: true, workspaceValue: false };
  await tick();
  assert.strictEqual(ui.contexts['pigeon.state'], 'teamsOff');
  await ui.commands['pigeon.switchTeamsOn']();
  // keepOn: the workspace's false is removed, as the default is already true
  assert.strictEqual(ui.scopes[SWITCH].workspaceValue, undefined);
  assert.strictEqual(ui.config[SWITCH], true);
  assert.deepStrictEqual(ui.updates, [[SWITCH, undefined, 2]]);
  await tick();
  assert.strictEqual(ui.contexts['pigeon.state'], 'waiting');
  w.stop();
});

test('Switch Teams on sets true in the workspace when the user level is off too', async () => {
  const w = boot({ config: { [SWITCH]: false } });
  ui.scopes[SWITCH] = { defaultValue: true, globalValue: false, workspaceValue: false };
  await ui.commands['pigeon.switchTeamsOn']();
  assert.deepStrictEqual(ui.updates, [[SWITCH, true, 2]]);
  assert.strictEqual(ui.config[SWITCH], true);
  w.stop();
});

test('with Teams on but not offering yet the state is waiting, and the offer moves it on', async () => {
  const w = boot();
  await tick();
  assert.strictEqual(w.state(), 'waiting');
  w.offer();
  await tick();
  assert.strictEqual(w.state(), 'ready');
  w.stop();
});

test("signed out: signedOut, and Sign in runs the service's signIn", async () => {
  const w = boot({ world: { signedIn: false }, offered: true });
  await tick();
  assert.strictEqual(w.state(), 'signedOut');
  await ui.commands['pigeon.signIn']();
  assert.strictEqual(w.world.signIns, 1);
  w.stop();
});

test('Sign in and Allow mail do nothing while no service is offered', async () => {
  const w = boot();
  await ui.commands['pigeon.signIn']();
  await ui.commands['pigeon.allowMail']();
  assert.strictEqual(w.world.signIns, 0);
  assert.strictEqual(w.world.allowCalls, 0);
  assert.strictEqual(w.state(), 'waiting');
  w.stop();
});

test("the own app without mail: mailNotAllowed; Allow mail runs allowMail; 'failed' is mailRefused, 'cancelled' stays",
  async () => {
    const w = boot({ world: { mail: 'notAsked' }, offered: true });
    await tick();
    assert.strictEqual(w.state(), 'mailNotAllowed');
    w.world.allowAnswer = 'cancelled';
    await ui.commands['pigeon.allowMail']();
    assert.strictEqual(w.world.allowCalls, 1);
    assert.strictEqual(w.state(), 'mailNotAllowed');
    w.world.allowAnswer = 'failed';
    await ui.commands['pigeon.allowMail']();
    assert.strictEqual(w.state(), 'mailRefused');
    // 'allowed' is taken at once (R38), with no mail event: Teams sends one only when its own state changed, and mail
    // allowed in another window, which this window's Teams says when asked, changed it without a word
    w.world.allowAnswer = 'allowed'; w.world.mail = 'allowed';
    await ui.commands['pigeon.allowMail']();
    assert.strictEqual(w.state(), 'ready');
    // and the refusal is over: mail no longer allowed, seen when the window comes forward, asks for it again
    w.world.mail = 'notAsked';
    ui.setFocus(false); ui.setFocus(true); await settle();
    assert.strictEqual(w.state(), 'mailNotAllowed');
    w.stop();
  });

test('the window coming forward has the token read first, then takes the state: mail allowed in another window is seen', async () => {
  const graph = fakeGraph(); graph.messages = [inbound('a1')];
  const w = boot({ world: { mail: 'notAsked' }, offered: true, graph });
  await settle();
  assert.strictEqual(w.state(), 'mailNotAllowed');
  // mail allowed in another window: this window's Teams learns of it when it reads its token again, and till then says
  // signed out (a sign-in code's tokens, written anew by the other window, are read again)
  w.world.signedIn = false;
  w.world.onRead = () => { w.world.signedIn = true; w.world.mail = 'allowed'; w.world.onRead = null; };
  const reads = w.world.reads || 0;
  ui.setFocus(false); ui.setFocus(true);
  await settle();
  assert.ok(w.world.reads > reads, 'the token was read');
  assert.strictEqual(w.state(), 'ready');
  assert.deepStrictEqual(w.store().emails().map((r) => r.id), ['a1'], 'its sign-in kept: the check ran');
  w.stop();
});

test('a moment signed out to Teams drops the checker; the same account back with no sign-in event, the checks go on', async () => {
  const graph = fakeGraph(); graph.messages = [inbound('a1')];
  const w = boot({ world: { mail: 'notAsked' }, offered: true, graph });
  await settle();
  // another window allowed mail: till this window's Teams reads its token again it says signed out, and whatever takes
  // the state meanwhile sees that
  w.world.signedIn = false;
  ui.setConfig(SWITCH, true);
  assert.strictEqual(w.state(), 'signedOut');
  // the read: the same account, now with mail, and Teams' word for the change
  w.world.signedIn = true; w.world.mail = 'allowed';
  w.made.changed('mail');
  await settle();
  assert.strictEqual(w.state(), 'ready');
  assert.deepStrictEqual(w.store().emails().map((r) => r.id), ['a1'], 'a check ran');
  w.stop();
});

test('a company app or a token file (mail unknown) goes on toward ready', async () => {
  const w = boot({ world: { mail: 'unknown' }, offered: true });
  await tick();
  assert.strictEqual(w.state(), 'ready');
  w.stop();
});

test('the state follows the service: offered later, changed, withdrawn', async () => {
  const w = boot({ world: { signedIn: false } });
  await tick();
  assert.strictEqual(w.state(), 'waiting');
  const offer = w.offer();
  assert.strictEqual(w.state(), 'signedOut');
  // a first 'signedOut' at Teams' start, never signed in: the state is recomputed, not guessed from the reason
  w.made.changed('signedOut');
  assert.strictEqual(w.state(), 'signedOut');
  w.world.signedIn = true; w.world.mail = 'notAsked';
  w.made.changed('signedIn');
  assert.strictEqual(w.state(), 'mailNotAllowed');
  w.world.mail = 'allowed';
  w.made.changed('mail');
  assert.strictEqual(w.state(), 'ready');
  // the reason alone says nothing: 'signedOut' with the service still signed in leaves the state as it is
  w.made.changed('signedOut');
  assert.strictEqual(w.state(), 'ready');
  w.world.signedIn = false;
  w.made.changed('signedOut');
  assert.strictEqual(w.state(), 'signedOut');
  offer.dispose();
  assert.strictEqual(w.state(), 'waiting');
  w.stop();
});

test('Teams switched off in the settings moves the state, and on again moves it back', async () => {
  const w = boot({ offered: true });
  await tick();
  assert.strictEqual(w.state(), 'ready');
  ui.setConfig(SWITCH, false);
  assert.strictEqual(w.state(), 'teamsOff');
  ui.setConfig(SWITCH, true);
  assert.strictEqual(w.state(), 'ready');
  w.stop();
});

test('the flags clear on the service signedIn and mail events; Check Now does nothing in the other states', async () => {
  const w = boot({ world: { mail: 'notAsked' }, offered: true });
  w.world.allowAnswer = 'failed';
  await ui.commands['pigeon.allowMail']();
  assert.strictEqual(w.state(), 'mailRefused');
  w.made.changed('signedIn');
  assert.strictEqual(w.state(), 'mailNotAllowed');
  await ui.commands['pigeon.refresh']();
  assert.strictEqual(w.state(), 'mailNotAllowed');
  w.stop();
});

test('Email holds an interest in mail while it is on, and lets go when switched off', async () => {
  const w = boot({ offered: true });
  assert.strictEqual(w.wants(), true);
  w.stop();
  assert.strictEqual(w.wants(), false);
  // offered after activation: one hold; withdrawn: none; offered again: one, never two
  const v = boot();
  assert.strictEqual(v.wants(), false);
  const offer = v.offer();
  assert.strictEqual(v.wants(), true);
  offer.dispose();
  assert.strictEqual(v.wants(), false);
  v.offer();
  assert.strictEqual(v.wants(), true);
  v.made.service.wantMail().dispose();   // another part's hold comes and goes: Email's stays
  assert.strictEqual(v.wants(), true);
  v.stop();
  assert.strictEqual(v.wants(), false);
});

test('pigeon.list is a webview provider that keeps its page while hidden, with no tree, and confirmStop agrees', async () => {
  const w = boot();
  assert.deepStrictEqual(ui.trees.map((t) => t.id), ['pigeon.badge'], 'the only tree is the hidden badge view');
  assert.strictEqual(typeof ui.providers['pigeon.list'].resolveWebviewView, 'function');
  assert.strictEqual(ui.providerOptions['pigeon.list'].webviewOptions.retainContextWhenHidden, true);
  assert.strictEqual(w.page().type, 'state');
  assert.deepStrictEqual([w.page().view, w.page().rows, w.page().needs.count], ['waiting', [], 0]);
  assert.strictEqual(await ext.confirmStop(), true);
  assert.strictEqual(ext.activate.length >= 1, true);
  w.stop();
});

test('without services (a context of its own) the state stays waiting', async () => {
  ui.contexts = {}; ui.commands = {}; ui.trees = []; ui.providers = {}; ui.config = { [SWITCH]: true };
  const context = { subscriptions: [] };
  ext.activate(context, { configDir: tmpConfig(), cacheDir: tmpConfig() });
  await tick();
  assert.strictEqual(ui.contexts['pigeon.state'], 'waiting');
  ext.deactivate();
});

// ---- checks and the list ----

test('the pigeon.badge view carries the needs-you count from the first check, with no webview opened', async () => {
  const graph = fakeGraph();
  graph.messages = [inbound('a'), inbound('b', { conversationId: 'conv-b', subject: 'Other' })];
  const w = boot({ offered: true, graph, unresolved: true });
  await settle();
  const badge = ui.trees.find((t) => t.id === 'pigeon.badge').view.badge;
  assert.strictEqual(badge.value, 2);
  assert.match(badge.tooltip, /Ana Silva/);
  assert.deepStrictEqual(ui.trees.find((t) => t.id === 'pigeon.badge').provider.getChildren(), []);
  w.stop();
  const none = boot({ offered: true, graph: fakeGraph(), unresolved: true });
  await settle();
  assert.strictEqual(ui.trees.find((t) => t.id === 'pigeon.badge').view.badge, undefined);
  none.stop();
});

test('a signed-in window checks at once and shows the thread as a row, with the count and the line above it', async () => {
  const graph = fakeGraph();
  graph.messages = [inbound('a'), inbound('b', { conversationId: 'conv-a', receivedDateTime: iso(T0 - 10 * MIN), subject: 'RE: Budget' })];
  const w = boot({ offered: true, graph });
  await settle();
  const rows = w.needs();
  assert.strictEqual(rows.length, 1, 'two emails on one thread are one row');
  assert.match(rows[0].faceSrc, /^file:.*photos.*\.svg$/, "the photo's address, for the page");
  assert.deepStrictEqual({ ...rows[0], faceSrc: undefined }, { faceSrc: undefined, id: 'conv-a', name: 'Ana Silva', time: clock(T0 - 10 * MIN), subject: 'RE: Budget',
    preview: 'Can you send them?', face: { key: 'ana.silva@example.com', name: 'Ana Silva' }, clearable: true, draft: false });
  assert.strictEqual(w.page().needs.count, 1);
  assert.strictEqual(w.page().needs.note, null, 'its rows, and no line in their place');
  assert.strictEqual(w.page().pick.key, 'inbox', 'Needs you is its own section: the list under the quick links starts on the Inbox');
  assert.strictEqual(w.page().view, 'ready');
  assert.deepStrictEqual(w.page().quickLinks, [{ key: 'inbox', name: 'Inbox' }, { key: 'sent', name: 'Sent Items' }]);
  assert.strictEqual(w.line(), '1 · Last checked ' + clock(T0));
  w.stop();
});

test('an open thread tab is read again after each check, and his addresses are asked once for the sign-in', async () => {
  const graph = fakeGraph();
  const threadMessage = (id, subject) => ({
    id, conversationId: 'conv-t', receivedDateTime: iso(T0 - 30 * MIN), from: { emailAddress: { name: 'Ana Silva', address: 'ana.silva@example.com' } },
    toRecipients: [], ccRecipients: [], subject, uniqueBody: { content: 'hello' }, webLink: 'https://example.com/m/' + id, parentFolderId: 'inbox', attachments: [],
  });
  graph.thread = [threadMessage('t1', 'Budget')];
  const w = boot({ offered: true, graph });
  await settle();
  ui.panels.length = 0;
  await w.commands['pigeon.openThread']('conv-t');
  const panel = ui.panels[0];
  panel.webview._receive({ type: 'ready' });
  await settle();
  const shown = () => panel.webview.posted.filter((m) => m.type === 'thread');
  assert.strictEqual(shown().length, 1);
  assert.strictEqual(shown().at(-1).subject, 'Budget', 'the header subject');
  assert.strictEqual(panel.title, 'Email', 'the tab is labelled by its kind');
  graph.thread = [threadMessage('t1', 'Budget'), threadMessage('t2', 'RE: Budget plan')];
  w.clock.t += 2 * MIN;
  await w.timers.fire();
  assert.strictEqual(shown().length, 2);
  assert.deepStrictEqual(shown()[1].messages.map((m) => m.id), ['t1', 't2']);
  assert.strictEqual(shown().at(-1).subject, 'Budget plan', 'the header subject follows the newest message');
  assert.strictEqual(panel.title, 'Email', 'the tab label does not');
  assert.strictEqual(graph.urls.filter((u) => u.startsWith(GRAPH + '/me?')).length, 1, 'his addresses were asked once');
  w.stop();
});

test('until the first check ends the line and the list say Checking…, and then that nothing needs him', async () => {
  const graph = fakeGraph();
  const w = boot({ offered: true, graph });
  assert.strictEqual(w.line(), 'Checking…');
  assert.deepStrictEqual(w.page().needs.note, { text: 'Checking…', retry: false, loading: true }, 'under its line, where the emails will be');
  await settle();
  assert.strictEqual(w.line(), 'Last checked ' + clock(T0));
  assert.deepStrictEqual([w.page().needs.note, w.page().needs.rows], [{ text: 'Nothing needs you.', retry: false }, []]);
  assert.strictEqual(w.page().needs.count, 0);
  w.stop();
  // signed out, with nothing checked yet: the screen says so, and no Checking… takes its words
  const out = boot({ world: { signedIn: false }, offered: true });
  await settle();
  assert.deepStrictEqual([out.page().view, out.page().note], ['signedOut', null]);
  out.stop();
});

test('outside the ready state the page has no rows and no count, and the view says which state', async () => {
  const graph = fakeGraph();
  graph.messages = [inbound('a')];
  const w = boot({ offered: true, graph });
  await settle();
  assert.strictEqual(w.needs().length, 1);
  ui.setConfig(SWITCH, false);
  assert.strictEqual(w.state(), 'teamsOff');
  assert.deepStrictEqual([w.page().view, w.page().rows, w.page().needs.count, w.page().folders], ['teamsOff', [], 0, []]);
  ui.setConfig(SWITCH, true);
  assert.strictEqual(w.needs().length, 1, 'the records were kept');
  w.stop();
});

test('the poller runs while ready, every two minutes, and stops when the state leaves ready', async () => {
  const graph = fakeGraph();
  const w = boot({ offered: true, graph });
  await settle();
  assert.strictEqual(graph.deltaCalls(), 1);
  assert.strictEqual(w.timers.lastMs, 120000);
  w.clock.t += 2 * MIN;
  await w.timers.fire();
  assert.strictEqual(graph.deltaCalls(), 2);
  ui.setConfig(SWITCH, false);
  assert.strictEqual(w.timers.pending, null, 'no next run is waiting');
  w.stop();
});

test('a different account at sign-in wipes the old records before the first check', async () => {
  const dir = tmpConfig();
  const old = createStore({ dir: path.join(dir, 'email'), now: () => T0, watch: () => ({ close() {} }) });
  old.account('someone-else');
  old.put({ id: 'stale', conversationId: 'conv-stale', receivedDateTime: iso(T0 - MIN), from: { name: 'Old', address: 'old@example.com' },
    subject: 'Old', preview: 'old', webLink: '', state: 'counting' });
  const w = boot({ offered: true, configDir: dir });
  await settle();
  assert.deepStrictEqual(w.needs(), []);
  assert.deepStrictEqual(w.store().emails(), []);
  w.stop();
});

test('Clear on a row clears its thread at once, in this window and the next', async () => {
  const graph = fakeGraph();
  graph.messages = [inbound('a'), inbound('b')];
  const configDir = tmpConfig();
  const watchers = [];
  const one = boot({ offered: true, graph, configDir, watchers });
  await settle();
  const two = boot({ offered: true, graph, configDir, watchers });
  await settle();
  assert.strictEqual(one.needs().length, 2);
  assert.strictEqual(two.needs().length, 2);
  await one.send({ type: 'clear', id: 'conv-a' });   // the page's Clear
  const left = one.needs();
  assert.deepStrictEqual(left.map((r) => r.id), ['conv-b']);
  assert.strictEqual(one.page().needs.count, 1);
  // the other window hears it through the folder
  for (const cb of watchers) cb('rename', 'x.json');
  await new Promise((r) => setTimeout(r, 250));
  assert.deepStrictEqual(two.needs().map((r) => r.id), ['conv-b']);
  assert.strictEqual(two.page().needs.count, 1);
  one.stop(); two.stop();
});

test("Clear on a row tells that thread's open tab at once, with no word from the folder: its Clear goes", async () => {
  const graph = fakeGraph();
  graph.messages = [inbound('a')];
  graph.thread = [inbound('a')];
  const w = boot({ offered: true, graph });
  await settle();
  await w.commands['pigeon.openThread']('conv-a');
  const panel = ui.panels.filter((p) => p.viewType === 'pigeon.thread').pop();
  panel.webview._receive({ type: 'ready' });
  await settle();
  const shown = () => [...panel.webview.posted].reverse().find((m) => m.type === 'thread');
  assert.strictEqual(shown().counting, true);
  await w.send({ type: 'clear', id: 'conv-a' });   // the folder's watchers are never fired here
  assert.strictEqual(shown().counting, false);
  w.stop();
});

test('Needs you is a section, not a pick: clearing its last mail leaves the list where it is, and it says so (Sean, 2026-12-15)', async () => {
  const graph = fakeGraph();
  graph.folders = [mailFolder('inbox', 'Inbox'), mailFolder('drafts', 'Drafts')];
  graph.messages = [inbound('a')];
  const w = boot({ offered: true, graph });
  await settle();
  await w.send({ type: 'show', key: 'folder-drafts' });
  assert.deepStrictEqual([w.page().pick.key, w.needs().map((r) => r.id)], ['folder-drafts', ['conv-a']], 'its rows show whatever folder is picked');
  // a Needs you row opens its thread, whatever the pick
  ui.panels.length = 0;
  await w.send({ type: 'open', id: 'conv-a' });
  assert.strictEqual(ui.panels.filter((p) => p.viewType === 'pigeon.thread').length, 1, "the row's thread tab");
  // a page of before, asking for Needs you as a pick: nothing changes
  await w.send({ type: 'show', key: 'needs' });
  assert.strictEqual(w.page().pick.key, 'folder-drafts');
  await w.send({ type: 'clear', id: 'conv-a' });
  assert.deepStrictEqual([w.page().pick.key, w.page().needs.count, w.needs(), w.needsNotes()], ['folder-drafts', 0, [], ['Nothing needs you.']], 'no move');
  assert.ok(!w.posted().some((m) => 'flash' in m), 'no move effect');
  w.stop();
});

test('a check that finds the sign-in lost shows Sign in, drops the count and keeps the records', async () => {
  const graph = fakeGraph();
  graph.messages = [inbound('a')];
  const w = boot({ offered: true, graph });
  await settle();
  assert.strictEqual(w.page().needs.count, 1);
  w.world.tokenError = Object.assign(new Error('Sign in needed'), { name: 'SignInNeeded' });
  w.clock.t += 2 * MIN;
  await w.timers.fire();
  assert.strictEqual(w.state(), 'signedOut');
  assert.deepStrictEqual([w.page().view, w.page().rows, w.page().needs.count], ['signedOut', [], 0]);
  assert.strictEqual(w.timers.pending, null, 'the poller stopped');
  assert.strictEqual(w.store().emails().filter((r) => r.state === 'counting').length, 1, 'the records stay');
  // signing in again clears the loss and checks again
  w.world.tokenError = null;
  w.made.changed('signedIn');
  await settle();
  assert.strictEqual(w.state(), 'ready');
  assert.strictEqual(w.needs().length, 1);
  w.stop();
});

test('a 403 reading the Inbox is cantRead; Try again checks again', async () => {
  const graph = fakeGraph();
  graph.messages = [inbound('a')];
  const w = boot({ offered: true, graph });
  await settle();
  graph.fail = { status: 403 };
  w.clock.t += 2 * MIN;
  await w.timers.fire();
  assert.strictEqual(w.state(), 'cantRead');
  assert.deepStrictEqual([w.page().view, w.needs(), w.page().needs.count], ['cantRead', [], 0]);
  assert.strictEqual(w.timers.pending, null, 'the poller stopped');
  // another window checked a moment ago: a plain check would be skipped, so Try again must force one
  w.store().setCheck(Object.assign({}, w.store().check(), { lastChecked: w.clock.t - 5000 }));
  graph.fail = null;
  const before = graph.deltaCalls();
  await w.commands['pigeon.refresh']();
  await settle();
  assert.strictEqual(w.state(), 'ready');
  assert.strictEqual(graph.deltaCalls(), before + 1, 'the check really ran');
  assert.strictEqual(w.needs().length, 1);
  w.stop();
});

test('Check Now in ready forces a check even when another window checked a moment ago', async () => {
  const graph = fakeGraph();
  const w = boot({ offered: true, graph });
  await settle();
  const before = graph.deltaCalls();
  w.clock.t += 20000;
  w.timers.pending = null;
  await w.commands['pigeon.refresh']();
  await settle();
  assert.strictEqual(graph.deltaCalls(), before + 1);
  w.stop();
});

test('offline or 429 keeps the rows and says retrying', async () => {
  const graph = fakeGraph();
  graph.messages = [inbound('a')];
  const w = boot({ offered: true, graph });
  await settle();
  const at = clock(T0);
  for (const fail of ['offline', { status: 429, headers: { 'retry-after': '7' } }]) {
    graph.fail = fail;
    w.clock.t += 2 * MIN;
    await w.timers.fire();
    assert.strictEqual(w.state(), 'ready');
    assert.strictEqual(w.needs().length, 1, 'the rows stay');
    assert.strictEqual(w.line(), `1 · Last checked ${at}; retrying`);
    assert.ok(w.timers.pending, 'it tries again');
  }
  assert.strictEqual(w.timers.lastMs, 7000, "Retry-After is the wait");
  graph.fail = null;
  w.clock.t += 2 * MIN;
  await w.timers.fire();
  assert.strictEqual(w.line(), '1 · Last checked ' + clock(w.clock.t));
  w.stop();
});

test('an unexpected error is logged and says retrying, and the poller carries on', async () => {
  const graph = fakeGraph();
  const w = boot({ offered: true, graph });
  await settle();
  graph.fail = { status: 400 };
  w.clock.t += 2 * MIN;
  await w.timers.fire();
  assert.match(w.line(), /; retrying$/);
  assert.ok(ui.out.some((l) => /400|Graph/.test(l)), 'logged');
  assert.ok(w.timers.pending);
  w.stop();
});

// ---- a check in flight while the sign-in changes ----

/** A window whose first check is held open in the fake Graph; `release()` lets it answer. */
async function heldCheck(graph, o = {}) {
  let release;
  graph.hold = new Promise((r) => { release = r; });
  const w = boot({ offered: true, graph, ...o });
  await settle();
  assert.strictEqual(graph.deltaCalls(), 1, 'the check is in flight');
  return { w, release };
}

test('a check of an earlier sign-in that fails with SignInNeeded does not flip the new sign-in to Sign in', async () => {
  const graph = fakeGraph();
  graph.holdFail = { status: 401 };
  const { w, release } = await heldCheck(graph);
  w.world.refreshError = Object.assign(new Error('Sign in needed'), { name: 'SignInNeeded' });
  w.world.signedIn = false; w.made.changed('signedOut');
  assert.strictEqual(w.state(), 'signedOut');
  w.world.signedIn = true; w.made.changed('signedIn');
  release();
  await settle();
  assert.strictEqual(w.state(), 'ready');
  assert.strictEqual(w.line(), 'Last checked ' + clock(T0), 'the new check ran and ended');
  assert.deepStrictEqual(w.needsNotes(), ['Nothing needs you.']);
  w.stop();
});

test('Email stopped while a new sign-in waits on the old check: once that check ends, nothing is made and nothing checks', async () => {
  const graph = fakeGraph();
  const { w, release } = await heldCheck(graph);
  w.world.accountId = 'u2'; w.made.changed('signedIn');   // another account: its sign-in waits for the check in flight
  w.stop();
  release(); await settle();
  assert.strictEqual(graph.deltaCalls(), 1, 'no check after the stop');
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(w.configDir, 'email', 'account.json'), 'utf8')), { id: 'u1' },
    'the folder is as the stop left it');
});

test('Email stopped while Allow mail, or a token read on coming forward, is out: its late answer starts no checks, leaves the view', async () => {
  for (const late of ['Allow mail', 'coming forward']) {
    let answer;
    const out = new Promise((r) => { answer = r; });
    const w = boot({ world: { mail: 'notAsked' }, offered: true });
    await settle();
    assert.strictEqual(w.state(), 'mailNotAllowed');
    if (late === 'Allow mail') { w.world.allowAnswer = out; w.commands['pigeon.allowMail'](); }
    else { w.world.tokenWait = out; ui.setFocus(false); ui.setFocus(true); }
    await settle();
    w.stop();
    const posts = w.posted().length;
    w.world.mail = 'allowed';   // a sign-in code's grant: it holds without Email's hold on mail
    answer('allowed'); await settle();
    assert.strictEqual(w.timers.pending, null, late + ': the poller stays stopped');
    assert.strictEqual(w.posted().length, posts, late + ': the view is not refreshed');
    assert.strictEqual(w.state(), 'mailNotAllowed', late + ': its state is as the stop left it');
  }
});

test('another account signing in while a check runs: nothing of the old check is left in the store', async () => {
  const graph = fakeGraph();
  graph.messages = [inbound('old')];
  const { w, release } = await heldCheck(graph);
  graph.messages = [];
  w.world.accountId = 'u2';
  w.made.changed('signedIn');
  release();
  await settle();
  assert.deepStrictEqual(w.store().emails().map((r) => r.id), []);
  assert.deepStrictEqual(w.needs(), []);
  assert.strictEqual(w.state(), 'ready');
  w.stop();
});

test("after the stale check ends the new sign-in's first check runs at once, with no timer fired", async () => {
  const graph = fakeGraph();
  const { w, release } = await heldCheck(graph);
  w.world.accountId = 'u2';   // another account: the old check's note of its time is wiped, so nothing skips
  w.made.changed('signedIn');
  await settle();
  assert.strictEqual(graph.deltaCalls(), 1, 'the new check waits for the old one');
  release();
  await settle();
  assert.strictEqual(graph.deltaCalls(), 2, 'then it asks at once');
  w.stop();
});

// ---- thread tabs and the sign-in ----
const threadMessage = (id, subject, conv = 'conv-t') => ({
  id, conversationId: conv, receivedDateTime: iso(T0 - 30 * MIN), from: { emailAddress: { name: 'Ana Silva', address: 'ana.silva@example.com' } },
  toRecipients: [], ccRecipients: [], subject, uniqueBody: { content: 'hello' }, webLink: 'https://example.com/m/' + id, parentFolderId: 'inbox', attachments: [],
});
const threadPanels = () => ui.panels.filter((p) => p.viewType === 'pigeon.thread');
const livePanels = () => threadPanels().filter((p) => !p.disposed);
async function openTab(w, conv = 'conv-t') {
  await w.commands['pigeon.openThread'](conv);
  const panel = threadPanels().find((p) => !p.disposed);
  panel.webview._receive({ type: 'ready' });
  await settle();
  return panel;
}

// ruling 8 (note 130): the parts start together, and the Jira part has a site only once it has signed in, pages only once
// Confluence's check has passed; so Email asks it again 2, 5, 15 and 45 seconds after its start
test('the Jira part is asked again 2, 5, 15 and 45 s after the start, each change told to the open tabs; stopping clears those to come', async () => {
  const { ASK_SOON_MS } = require('../src/jiraLinks');
  const SITE = 'https://example.atlassian.net';
  const soon = [], realSet = global.setTimeout;
  global.setTimeout = (fn, ms, ...a) => { if (!ASK_SOON_MS.includes(ms)) return realSet(fn, ms, ...a); const t = { fn, ms, unref() {} }; soon.push(t); return t; };
  const graph = fakeGraph(); graph.thread = [threadMessage('t1', 'Budget')];
  let w;
  try { w = boot({ offered: true, graph }); } finally { global.setTimeout = realSet; }
  assert.deepStrictEqual(soon.map((t) => t.ms), [2000, 5000, 15000, 45000], 'asked again 2, 5, 15 and 45 seconds after the start');
  await settle();
  ui.panels.length = 0;
  const panel = await openTab(w);
  let rules = null;   // the Jira part still signing in
  ui.commands['jay.linkRules'] = () => rules;
  const told = () => panel.webview.posted.filter((m) => m.type === 'linkRules').map((m) => m.rules);
  const SIGNED_IN = { site: SITE, pages: false, projects: ['PLAT'] }, PAGES = { site: SITE, pages: true, projects: ['PLAT'] };
  const answers = [null, SIGNED_IN, PAGES, PAGES];   // what the Jira part says at 2, 5, 15 and 45 s
  const after = [[], [SIGNED_IN], [SIGNED_IN, PAGES], [SIGNED_IN, PAGES]];
  for (const [i, t] of soon.entries()) {
    rules = answers[i];
    t.fn(); await settle();
    assert.deepStrictEqual(told(), after[i], t.ms + ' ms: asked, and a change told to the tab');
  }
  const cleared = [], realClear = global.clearTimeout;
  global.clearTimeout = (t) => { cleared.push(t); return realClear(t); };
  try { w.stop(); } finally { global.clearTimeout = realClear; }
  assert.deepStrictEqual(soon.filter((t) => cleared.includes(t)).map((t) => t.ms), [2000, 5000, 15000, 45000], 'stopping clears them');
});

// and at the start, so a tab opened in the first seconds has the rules, and every 5 minutes after, for a sign-in or a
// project that comes later
test('the Jira part is asked at the start and every 5 minutes after, a change told to the open tabs; stopping clears it', async () => {
  const { ASK_SOON_MS, ASK_EVERY_MS } = require('../src/jiraLinks');
  const SITE = 'https://example.atlassian.net';
  const every = [], realSet = global.setTimeout, realSetI = global.setInterval;
  global.setTimeout = (fn, ms, ...a) => (ASK_SOON_MS.includes(ms) ? { fn, ms, unref() {} } : realSet(fn, ms, ...a));
  global.setInterval = (fn, ms, ...a) => { if (ms !== ASK_EVERY_MS) return realSetI(fn, ms, ...a); const t = { fn, ms, unref() {} }; every.push(t); return t; };
  const graph = fakeGraph(); graph.thread = [threadMessage('t1', 'Budget')];
  let w;
  try { w = boot({ offered: true, graph }); } finally { global.setTimeout = realSet; global.setInterval = realSetI; }
  const asked = () => ui.executed.filter(([id]) => id === 'jay.linkRules').length;
  assert.strictEqual(asked(), 1, 'asked at the start');
  assert.deepStrictEqual(every.map((t) => t.ms), [300000], 'and every 5 minutes');
  await settle();
  ui.panels.length = 0;
  const panel = await openTab(w);
  const told = () => panel.webview.posted.filter((m) => m.type === 'linkRules').map((m) => m.rules);
  const LATER = { site: SITE, pages: false, projects: ['PLAT'] };
  ui.commands['jay.linkRules'] = () => LATER;   // signed in since
  const n = asked();
  every[0].fn(); await settle();
  assert.strictEqual(asked(), n + 1, '5 minutes on: asked again');
  assert.deepStrictEqual(told(), [LATER], 'and the change told to the tab');
  const cleared = [], realClear = global.clearInterval;
  global.clearInterval = (t) => { cleared.push(t); return realClear(t); };
  try { w.stop(); } finally { global.clearInterval = realClear; }
  assert.ok(cleared.includes(every[0]), 'stopping clears it');
});

test("Sign Out (forget) closes every thread tab, and none comes back after a switch-off and on", async () => {
  const graph = fakeGraph(); graph.thread = [threadMessage('t1', 'Budget')];
  const workspaceState = memento(); const configDir = tmpConfig();
  let w = boot({ offered: true, graph, workspaceState, configDir });
  await settle();
  ui.panels.length = 0;
  await openTab(w);
  assert.strictEqual(livePanels().length, 1);
  w.world.signedIn = false; w.made.changed('forget');
  assert.strictEqual(livePanels().length, 0);
  assert.strictEqual(workspaceState.get('pigeon.openTabs.v1'), undefined);
  await ext.confirmStop();
  w.stop();
  ui.panels.length = 0;
  w = boot({ offered: true, graph, workspaceState, configDir });
  await settle();
  assert.strictEqual(threadPanels().length, 0, 'nothing comes back');
  w.stop();
});

test('another account signing in closes the thread tabs; the same account keeps them', async () => {
  const graph = fakeGraph(); graph.thread = [threadMessage('t1', 'Budget')];
  const workspaceState = memento();
  const w = boot({ offered: true, graph, workspaceState });
  await settle();
  ui.panels.length = 0;
  await openTab(w);
  w.made.changed('signedIn');   // the same account again
  await settle();
  assert.strictEqual(livePanels().length, 1);
  w.world.accountId = 'u2';
  w.made.changed('signedIn');
  await settle();
  assert.strictEqual(livePanels().length, 0);
  assert.strictEqual(workspaceState.get('pigeon.openTabs.v1'), undefined);
  w.stop();
});

test('after a lost sign-in the same account signing in reads the open tabs at once, with no timer fired', async () => {
  const graph = fakeGraph(); graph.thread = [threadMessage('t1', 'Budget')];
  const w = boot({ offered: true, graph });
  await settle();
  ui.panels.length = 0;
  const panel = await openTab(w);
  const shown = () => panel.webview.posted.filter((m) => m.type === 'thread');
  assert.strictEqual(shown().length, 1);
  w.world.signedIn = false; w.made.changed('signedOut');
  assert.strictEqual(livePanels().length, 1, 'a lost sign-in keeps the tabs');
  graph.thread = [threadMessage('t1', 'Budget'), threadMessage('t2', 'RE: Budget later')];
  w.clock.t += 2 * MIN;
  graph.hold = new Promise(() => {});   // the new check never ends, so only the sign-in itself can read the tab
  w.world.signedIn = true; w.made.changed('signedIn');
  await settle();
  assert.strictEqual(shown().length, 2);
  assert.strictEqual(shown().at(-1).subject, 'Budget later', 'the header subject');
  assert.strictEqual(panel.title, 'Email');
  w.stop();
});

// ---- the copies agents read ----
const copyFiles = (w) => { try { return fs.readdirSync(path.join(w.copies, 'threads')).filter((n) => n.endsWith('.email')); } catch (_) { return []; } };
const currentCopy = (w) => path.join(w.copies, 'current.email');

test("pigeon.activeThreadFile names the front tab's copy, and null once it is hidden", async () => {
  const graph = fakeGraph(); graph.thread = [threadMessage('t1', 'Budget')];
  const w = boot({ offered: true, graph });
  await settle();
  ui.panels.length = 0;
  assert.strictEqual(await w.commands['pigeon.activeThreadFile'](), null, 'no tab');
  const panel = await openTab(w);
  const file = await w.commands['pigeon.activeThreadFile']();
  assert.strictEqual(path.dirname(file), path.join(w.copies, 'threads'));
  assert.match(path.basename(file), /^Budget [0-9a-f]{6}\.email$/);
  assert.ok(fs.readFileSync(file, 'utf8').startsWith('# Email thread: Budget\n# conversation id: conv-t\n'));
  assert.ok(fs.readFileSync(currentCopy(w), 'utf8').includes('# Brought to the front: '), 'current.email too');
  assert.ok(ui.executed.some(([id]) => id === 'perch.frontChanged'), 'the Agents part is told');
  panel._setView(false, false);
  assert.strictEqual(await w.commands['pigeon.activeThreadFile'](), null, 'hidden');
  panel._setView(true, true);
  assert.strictEqual(await w.commands['pigeon.activeThreadFile'](), file);
  w.stop();
});

test('a thread read again rewrites its copy and tells the Agents part', async () => {
  const graph = fakeGraph(); graph.thread = [threadMessage('t1', 'Budget')];
  const w = boot({ offered: true, graph });
  await settle();
  ui.panels.length = 0;
  const panel = await openTab(w);
  const file = await w.commands['pigeon.activeThreadFile']();
  ui.executed.length = 0;
  graph.thread = [threadMessage('t1', 'Budget'), threadMessage('t2', 'RE: Budget')];
  w.clock.t += 2 * MIN;
  await w.timers.fire();
  assert.ok(fs.readFileSync(file, 'utf8').includes('id: t2'), 'rewritten');
  assert.ok(ui.executed.some(([id]) => id === 'perch.frontChanged'), 'the front tab changed');
  assert.strictEqual(path.basename(await w.commands['pigeon.activeThreadFile']()), path.basename(file));
  w.stop();
});

test('email.agentFiles off deletes the copies and writes none', async () => {
  const graph = fakeGraph(); graph.thread = [threadMessage('t1', 'Budget')];
  const w = boot({ offered: true, graph });
  await settle();
  ui.panels.length = 0;
  await openTab(w);
  assert.strictEqual(copyFiles(w).length, 1);
  ui.setConfig('email.agentFiles', false);
  assert.strictEqual(copyFiles(w).length, 0);
  assert.ok(!fs.existsSync(currentCopy(w)));
  assert.strictEqual(await w.commands['pigeon.activeThreadFile'](), null);
  graph.thread = [threadMessage('t1', 'Budget'), threadMessage('t2', 'RE: Budget')];
  w.clock.t += 2 * MIN;
  await w.timers.fire();
  assert.strictEqual(copyFiles(w).length, 0, 'none written while off');
  ui.setConfig('email.agentFiles', true);   // on again: the open tab's copy is back, and is in front
  assert.strictEqual(copyFiles(w).length, 1);
  assert.ok(fs.readFileSync(currentCopy(w), 'utf8').includes('id: t2'));
  w.stop();
});

test('switched off, the copies go; a window closing keeps them', async () => {
  const graph = fakeGraph(); graph.thread = [threadMessage('t1', 'Budget')];
  const cacheDir = tmpConfig(); const workspaceState = memento();
  let w = boot({ offered: true, graph, cacheDir, workspaceState });
  await settle();
  ui.panels.length = 0;
  await openTab(w);
  w.stop();   // a closing window
  assert.strictEqual(copyFiles(w).length, 1);
  assert.ok(fs.existsSync(currentCopy(w)));
  ui.panels.length = 0;
  w = boot({ offered: true, graph, cacheDir, workspaceState });
  await settle();
  await ext.confirmStop();   // Email is switched off while the window stays
  w.stop();
  assert.strictEqual(copyFiles(w).length, 0);
  assert.ok(!fs.existsSync(currentCopy(w)));
});

test('Sign Out or another account deletes the copies and the records; a lost sign-in keeps them', async () => {
  const graph = fakeGraph(); graph.thread = [threadMessage('t1', 'Budget')];
  graph.messages = [inbound('a1')];
  const w = boot({ offered: true, graph });
  await settle();
  assert.strictEqual(w.store().emails().length, 1);
  await openTab(w);
  w.world.signedIn = false; w.made.changed('signedOut');   // lost
  await settle();
  assert.strictEqual(copyFiles(w).length, 1, 'the copy stays');
  assert.ok(fs.existsSync(currentCopy(w)));
  assert.strictEqual(w.store().emails().length, 1, 'the records stay');
  w.made.changed('forget');   // Sign Out
  await settle();
  assert.strictEqual(copyFiles(w).length, 0);
  assert.ok(!fs.existsSync(currentCopy(w)));
  assert.deepStrictEqual(w.store().emails(), [], 'the records go');
  // another account
  w.world.signedIn = true; w.made.changed('signedIn');
  await settle();
  graph.messages = [inbound('a2')];
  await w.timers.fire();
  await openTab(w);
  assert.strictEqual(copyFiles(w).length, 1);
  w.world.accountId = 'u2'; w.made.changed('signedIn');
  await settle();
  assert.strictEqual(copyFiles(w).length, 0);
  assert.ok(!fs.existsSync(currentCopy(w)));
  w.stop();
});

// ---- Sign Out, or another account, while a check runs (R37): the check writes nothing once its sign-in is over, and a
// window hears another window's Sign Out through the folder

/** A window signed in as u1 whose second check is held at its read of Sent Items (its last ask), with a new email of
 *  u1 starting to count; `release()` lets it answer. */
async function checkHeldAtSent(o = {}) {
  const graph = o.graph || fakeGraph();
  graph.messages = [inbound('a1')]; graph.tag = 'u1-';
  const w = boot({ offered: true, ...o, graph });
  await settle();
  assert.deepStrictEqual(w.store().emails().map((r) => r.id), ['a1']);
  graph.messages = [inbound('a2')];
  let release;
  graph.holdSent = new Promise((r) => { release = r; });
  w.clock.t += 3 * MIN;
  await w.timers.fire();
  assert.strictEqual(graph.holdSent, null, 'the check waits on Sent Items');
  return { w, graph, release };
}
const accountFile = (w) => path.join(w.configDir, 'email', 'account.json');

test("another account while a check runs, in Teams' order (forget, then signedIn): nothing of the first is left", async () => {
  const { w, graph, release } = await checkHeldAtSent();
  w.world.accountId = 'u2'; graph.tag = 'u2-'; graph.messages = [];
  w.made.changed('forget');
  w.made.changed('signedIn');
  await settle();
  release(); await settle();
  assert.deepStrictEqual(w.store().emails(), [], 'no record of the first account');
  assert.ok(!/u1-/.test(String((w.store().check() || {}).deltaLink)), 'no delta link of the first account');
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(accountFile(w), 'utf8')), { id: 'u2' });
  assert.deepStrictEqual(w.needs(), []);
  w.stop();
});

test('Sign Out while a check runs: once its asks are answered, nothing of the account is on disk', async () => {
  const { w, release } = await checkHeldAtSent();
  w.world.signedIn = false;
  w.made.changed('forget');
  w.made.changed('signedOut');
  await settle();
  release(); await settle();
  assert.deepStrictEqual(w.store().emails(), []);
  assert.strictEqual(w.store().check(), null);
  assert.ok(!fs.existsSync(accountFile(w)));
  w.stop();
});

test("another window's Sign Out while this window's check runs: this one writes nothing, closes its tabs, deletes its copies", async () => {
  const configDir = tmpConfig(); const watchers = []; const clockNow = { t: T0 };
  const first = fakeGraph(); first.messages = [inbound('a1')];
  const one = boot({ offered: true, graph: first, configDir, watchers, clock: clockNow });
  await settle();
  const graph = fakeGraph(); graph.thread = [threadMessage('t1', 'Budget')];
  const two = boot({ offered: true, graph, configDir, watchers, clock: clockNow });
  await settle();
  ui.panels.length = 0;
  await openTab(two);
  assert.strictEqual(copyFiles(two).length, 1);
  // two's next check, held at Sent Items, with a new email starting to count
  graph.messages = [inbound('a2')];
  let release;
  graph.holdSent = new Promise((r) => { release = r; });
  clockNow.t += 3 * MIN;
  await two.timers.fire();
  assert.strictEqual(graph.holdSent, null, "two's check waits on Sent Items");
  // one signs out; two hasn't heard of it when its check's last ask is answered
  one.world.signedIn = false; one.made.changed('forget'); one.made.changed('signedOut');
  release(); await settle();
  assert.deepStrictEqual(two.store().emails(), [], 'two wrote nothing');
  assert.strictEqual(two.store().check(), null);
  assert.strictEqual(livePanels().length, 1, 'two has not heard yet');
  // the folder tells two
  for (const cb of watchers) cb('rename', 'account.json');
  await new Promise((r) => setTimeout(r, 250));
  assert.strictEqual(livePanels().length, 0, "two's thread tab closed");
  assert.strictEqual(copyFiles(two).length, 0, "two's copies deleted");
  assert.ok(!fs.existsSync(currentCopy(two)));
  one.stop(); two.stop();
});

// ---- another window's Sign Out, then the same account back: the folder names this window's sign-in again while its
// own Teams, still signed in, says nothing

/** Two windows on one folder, both signed in as u1: one, then two 2 minutes later, past the minute in which a window
 *  skips a check another has just made. `hear()`: the folder's change reaches both windows, after its burst. */
async function twoWindowsOneAccount() {
  const configDir = tmpConfig(); const watchers = []; const clockNow = { t: T0 };
  const one = boot({ offered: true, configDir, watchers, clock: clockNow });
  await settle();
  clockNow.t += 2 * MIN;
  const graph = fakeGraph(); graph.thread = [threadMessage('t1', 'Budget')];
  const two = boot({ offered: true, graph, configDir, watchers, clock: clockNow });
  await settle();
  assert.strictEqual(graph.deltaCalls(), 1, 'two checked at its start');
  const hear = async () => { for (const cb of watchers) cb('rename', 'account.json'); await new Promise((r) => setTimeout(r, 250)); await settle(); };
  return { one, two, graph, clock: clockNow, hear };
}
/** Teams' Sign Out in window `w`, in its order: forget, then signedOut. */
const signOut = (w) => { w.world.signedIn = false; w.made.changed('forget'); w.made.changed('signedOut'); };

test("another window signs out and back in as the same account: this one, its Teams silent, checks and reads again", async () => {
  const { one, two, graph, clock: c, hear } = await twoWindowsOneAccount();
  signOut(one);
  await hear();   // two drops its checker, its tabs and its copies
  c.t += 10000;
  one.world.signedIn = true; one.made.changed('signedIn');   // account.json names u1 again
  await settle();
  await hear();
  graph.messages = [inbound('b2', { receivedDateTime: iso(c.t) })];
  const before = graph.deltaCalls();
  for (let i = 0; i < 3; i++) { c.t += 3 * MIN; await two.timers.fire(); }
  assert.strictEqual(graph.deltaCalls() - before, 3, 'two checks on its timer');
  assert.deepStrictEqual(two.needs().map((r) => r.id), ['conv-b2'], "two's list shows what its checks found");
  ui.setFocus(false); ui.setFocus(true); await settle();
  for (let i = 0; i < 2; i++) { c.t += 3 * MIN; await two.timers.fire(); }
  assert.strictEqual(graph.deltaCalls() - before, 5, 'and on after its window came forward');
  ui.panels.length = 0;
  const panel = await openTab(two);
  const shown = panel.webview.posted.filter((m) => m.type === 'thread');
  assert.deepStrictEqual(shown.map((m) => m.messages.map((x) => x.id)), [['t1']], 'a thread opened in two is read');
  assert.strictEqual(two.page().view, 'ready');
  one.stop(); two.stop();
});

test('the same account back while the folder says nothing of it: the window coming forward begins its sign-in again', async () => {
  const { one, two, graph, clock: c, hear } = await twoWindowsOneAccount();
  signOut(one);
  await hear();
  c.t += 10000;
  one.world.signedIn = true; one.made.changed('signedIn');
  await settle();   // account.json names u1 again; two's folder watch says nothing of it, as a watch may not
  const before = graph.deltaCalls();
  c.t += 3 * MIN; await two.timers.fire();
  assert.strictEqual(graph.deltaCalls(), before, 'nothing has told two yet');
  ui.setFocus(false); ui.setFocus(true); await settle();
  c.t += 3 * MIN; await two.timers.fire();
  assert.strictEqual(graph.deltaCalls(), before + 1, 'two checks once its window came forward');
  one.stop(); two.stop();
});

test('while the folder names no account, or another, a window that heard it begins nothing: no check, no read, the folder kept', async () => {
  for (const how of ['signed out', 'another account']) {
    const { one, two, graph, clock: c, hear } = await twoWindowsOneAccount();
    if (how === 'signed out') signOut(one);
    else { one.world.accountId = 'u2'; one.made.changed('forget'); one.made.changed('signedIn'); }
    await settle();
    await hear();
    const before = graph.deltaCalls();
    for (let i = 0; i < 2; i++) { c.t += 3 * MIN; await two.timers.fire(); }
    ui.setFocus(false); ui.setFocus(true); await settle();
    c.t += 3 * MIN; await two.timers.fire();
    assert.strictEqual(graph.deltaCalls(), before, how + ': two checks nothing');
    ui.panels.length = 0;
    await openTab(two);
    assert.strictEqual(graph.threadCalls, 0, how + ': a thread opened in two is not read');
    const named = fs.existsSync(accountFile(two)) ? JSON.parse(fs.readFileSync(accountFile(two), 'utf8')).id : null;
    assert.strictEqual(named, how === 'signed out' ? null : 'u2', how + ': the folder is as the other window left it');
    one.stop(); two.stop();
  }
});

test("a check in flight when another window signs out writes nothing, even once the folder names its account again", async () => {
  const { one, two, graph, clock: c, hear } = await twoWindowsOneAccount();
  // two's next check, held at Sent Items, with a new email starting to count
  graph.messages = [inbound('a2')]; graph.tag = 'old-';
  let release;
  graph.holdSent = new Promise((r) => { release = r; });
  c.t += 3 * MIN;
  await two.timers.fire();
  assert.strictEqual(graph.holdSent, null, "two's check waits on Sent Items");
  signOut(one);
  await hear();
  one.world.signedIn = true; one.made.changed('signedIn');
  await settle();
  await hear();   // the folder names u1 again before two's check gets its answer
  graph.messages = []; graph.tag = 'new-';
  release(); await settle();
  assert.ok(!two.store().emails().some((r) => r.id === 'a2'), 'no record of the earlier check');
  assert.ok(!/old-/.test(String((two.store().check() || {}).deltaLink)), 'no delta link of the earlier check');
  c.t += 3 * MIN; await two.timers.fire();
  assert.ok(/new-/.test(String((two.store().check() || {}).deltaLink)), "two's own next check runs, and writes");
  one.stop(); two.stop();
});

test('a sign-in begun again from the folder, waiting on its earlier check, makes nothing if the folder has since named no account, or another', async () => {
  for (const how of ['signed out', 'another account']) {
    const { one, two, graph, clock: c, hear } = await twoWindowsOneAccount();
    graph.messages = [inbound('a2')];
    let release;
    graph.holdSent = new Promise((r) => { release = r; });
    c.t += 3 * MIN;
    await two.timers.fire();
    assert.strictEqual(graph.holdSent, null, "two's check waits on Sent Items");
    signOut(one);
    await hear();
    one.world.signedIn = true; one.made.changed('signedIn');
    await settle();
    await hear();   // two's sign-in begins again, and waits for its earlier check to end
    if (how === 'signed out') signOut(one);
    else { one.world.accountId = 'u2'; one.made.changed('forget'); one.made.changed('signedIn'); }
    await settle();
    await hear();
    const before = graph.deltaCalls();
    release(); await settle();
    c.t += 3 * MIN; await two.timers.fire();
    assert.strictEqual(graph.deltaCalls(), before, how + ': two checks nothing');
    const named = fs.existsSync(accountFile(two)) ? JSON.parse(fs.readFileSync(accountFile(two), 'utf8')).id : null;
    assert.strictEqual(named, how === 'signed out' ? null : 'u2', how + ': the folder is as the other window left it');
    one.stop(); two.stop();
  }
});

test("a sign-in begun again after a moment signed out, as another account takes the folder: the tabs close, the search goes, the folder stays the other's", async () => {
  const { one, two, graph, clock: c, hear } = await twoWindowsOneAccount();
  ui.panels.length = 0;
  await openTab(two);
  assert.strictEqual(copyFiles(two).length, 1);
  const searching = async () => two.page().pick.kind === 'search';
  await two.commands['pigeon.search'](); await two.send({ type: 'search', words: 'budget' });
  assert.ok(await searching(), 'two has a search');
  graph.messages = [inbound('a2')];
  let release;
  graph.holdSent = new Promise((r) => { release = r; });
  c.t += 3 * MIN;
  await two.timers.fire();
  assert.strictEqual(graph.holdSent, null, "two's check waits on Sent Items");
  // two's Teams says signed out for a moment, then signed in again with no event: the checker dropped and begun again
  two.world.signedIn = false; ui.setConfig(SWITCH, true);
  two.world.signedIn = true; ui.setConfig(SWITCH, true);
  await settle();
  assert.strictEqual(two.page().view, 'ready');
  one.world.accountId = 'u2'; one.made.changed('forget'); one.made.changed('signedIn');
  await settle();
  await hear();
  release(); await settle();
  assert.strictEqual(livePanels().length, 0, "two's thread tab closed");
  assert.ok(!(await searching()), "two's search forgotten");
  assert.strictEqual(copyFiles(two).length, 0, "two's copies deleted");
  assert.ok(!fs.existsSync(currentCopy(two)));
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(accountFile(two), 'utf8')), { id: 'u2' }, "the folder is still u2's");
  one.stop(); two.stop();
});

// ---- the folders and the search: read after each check that works and at Check Now while the view is on screen, and
// as it comes back on screen; what he starts himself (More…, Try again, a search) shows VS Code's progress line

/** A folder of his as Graph lists it; Outlook's six have the ids the fake answers for their names. */
const mailFolder = (name, displayName) => ({ id: 'folder-' + name, displayName, childFolderCount: 0 });
/** An email in folder `name`, from Ana, alone in its thread unless `over` says otherwise. */
const inFolder = (name, id, over = {}) => inbound(id, { parentFolderId: 'folder-' + name, isDraft: false, ...over });
const ids = (w) => w.rows().map((r) => r.id);
/** The page's pick of a quick link or a folder of the dropdown, or its toggle, its More…, its ✕. */
const show = (w, key) => w.send({ type: 'show', key });
/** 🔍, then `words` typed in the page's box and Enter (undefined: Escape, which closes the box and a search). */
const search = async (w, words) => {
  await w.commands['pigeon.search']();
  await w.send(words === undefined ? { type: 'closeSearch' } : { type: 'search', words });
};
const listReads = (graph) => graph.urls.filter((u) => u.startsWith(GRAPH + '/me/mailFolders?')).length;
const folderReads = (graph, name) =>
  graph.urls.filter((u) => u.startsWith(`${GRAPH}/me/mailFolders/folder-${name}/messages?`)).length;
const IN_VIEW = { location: { viewId: 'pigeon.list' } };   // VS Code's progress line, at the top of the view
/** The line of a place whose first page is out, where its emails will be. */
const LOADING = { text: 'Loading emails…', retry: false, loading: true };
/** Holds the next read of a page of a folder or the search; the function it returns lets it go, then settles. */
const holdPage = (graph) => {
  let release; graph.holdPage = new Promise((r) => { release = r; });
  return () => { release(); return settle(); };
};

test("after a check, the page lists his folders, Outlook's first, and has the two quick links", async () => {
  const graph = fakeGraph();
  graph.messages = [inbound('nu')];   // one mail needs him: Needs you's section has a row, above whatever the list shows
  graph.folders = [mailFolder('projects', 'Projects'), mailFolder('junkemail', 'Junk Email'),
    mailFolder('inbox', 'Inbox'), mailFolder('alerts', 'Alerts'), mailFolder('deleteditems', 'Deleted Items'),
    mailFolder('sentitems', 'Sent Items'), mailFolder('archive', 'Archive'), mailFolder('drafts', 'Drafts')];
  graph.folderMessages = { 'folder-inbox': [] };   // the Inbox, the list's first pick, is read (the fake's 404 is for a folder with none set)
  const w = boot({ offered: true, graph });
  assert.deepStrictEqual(w.names(), [], 'none before the check');
  await settle();
  assert.deepStrictEqual(w.names(),
    ['Inbox', 'Sent Items', 'Drafts', 'Archive', 'Deleted Items', 'Junk Email', 'Alerts', 'Projects']);
  assert.deepStrictEqual(w.page().folders[0], { key: 'folder-inbox', name: 'Inbox', indent: 0 });
  assert.deepStrictEqual(w.page().quickLinks.map((q) => q.key), ['inbox', 'sent'], 'Needs you is a section above them, not a quick link');
  w.stop();
});

test('the folders are read only while the view is on screen, and at once when it comes back', async () => {
  const graph = fakeGraph();
  graph.messages = [inbound('nu')];   // one mail needs him: Needs you's section has a row, above whatever the list shows
  graph.folders = [mailFolder('inbox', 'Inbox')];
  graph.folderMessages = { 'folder-inbox': [] };   // the list's first pick, read with the folders
  const w = boot({ offered: true, graph });
  w.view._setVisible(false);   // the window opens on another sidebar
  await settle();
  assert.strictEqual(graph.deltaCalls(), 1, 'the check ran');
  assert.strictEqual(listReads(graph), 0, 'and read no folders');
  w.view._setVisible(true);
  await settle();
  assert.strictEqual(listReads(graph), 1, 'read as the view comes on screen');
  assert.strictEqual(graph.deltaCalls(), 1, 'with no check');
  assert.deepStrictEqual(w.names(), ['Inbox']);
  w.clock.t += 2 * MIN; await w.timers.fire();
  assert.strictEqual(listReads(graph), 2, 'and after each check while on screen');
  w.view._setVisible(false);
  w.clock.t += 2 * MIN; await w.timers.fire();
  assert.strictEqual(graph.deltaCalls(), 3);
  assert.strictEqual(listReads(graph), 2, 'none while off screen');
  ui.setConfig(SWITCH, false);   // the checks stop
  w.view._setVisible(true);
  await settle();
  assert.strictEqual(listReads(graph), 2, 'none while the checks are stopped');
  w.stop();
});

test("picking a folder shows its threads, one folder open at a time; a row opens its thread's tab; a draft opens in Outlook", async () => {
  // Outlook's own link to an email: a + and a / in its id, encoded, which must reach the browser as they are
  const draftLink = 'https://outlook.office365.com/owa/?ItemID=AAkALg%2BAAA%2FEWg0%3D&exvsurl=1'
    + '&viewmodel=ReadMessageItem';
  const graph = fakeGraph();
  graph.messages = [inbound('nu')];   // one mail needs him: Needs you's section has a row, above whatever the list shows
  graph.folders = [mailFolder('inbox', 'Inbox'), mailFolder('drafts', 'Drafts')];
  graph.folderMessages = {
    'folder-inbox': [
      inFolder('inbox', 'i2', { conversationId: 'conv-i', subject: 'RE: Budget numbers by Friday?' }),
      inFolder('inbox', 'k1', { conversationId: 'conv-k', receivedDateTime: iso(T0 - 40 * MIN),
        from: { emailAddress: { name: 'Kim Lee', address: 'kim.lee@example.com' } } }),
      inFolder('inbox', 'i1', { conversationId: 'conv-i', receivedDateTime: iso(T0 - 50 * MIN) }),
    ],
    'folder-drafts': [
      inFolder('drafts', 'd1', { isDraft: true, toRecipients: [], webLink: draftLink }),
    ],
  };
  graph.thread = [threadMessage('t1', 'Budget', 'conv-i')];
  const w = boot({ offered: true, graph });
  await settle();
  const asked = graph.urls.length;
  await show(w, 'needs');
  assert.deepStrictEqual([graph.urls.length, w.page().pick.key], [asked, 'inbox'], 'Needs you is no pick: nothing is read, nothing changes');
  await show(w, 'inbox');
  assert.deepStrictEqual(w.page().pick, { key: 'inbox', kind: 'folder', name: 'Inbox' });
  assert.strictEqual(w.page().tab, 'focused');
  assert.deepStrictEqual(ids(w), ['conv-i', 'conv-k'], 'a row for each thread, newest first');
  assert.deepStrictEqual(w.rows().map((r) => [r.name, r.clearable, r.draft]), [['Ana Silva', false, false], ['Kim Lee', false, false]]);
  ui.panels.length = 0;
  await w.send({ type: 'open', id: 'conv-i' });
  assert.strictEqual(livePanels().length, 1, "the thread's tab");
  livePanels()[0].webview._receive({ type: 'ready' });
  await settle();
  const readsThread = (u) => decodeURIComponent(u).includes("conversationId eq 'conv-i'");
  assert.ok(graph.urls.some(readsThread), 'which reads its thread');
  await show(w, 'folder-drafts');
  assert.deepStrictEqual(w.page().pick, { key: 'folder-drafts', kind: 'folder', name: 'Drafts' });
  assert.strictEqual(w.page().tab, null, 'the toggle is the Inbox only');
  const [draft] = w.rows();
  assert.deepStrictEqual([draft.name, draft.draft], ['To: (no recipients)', true]);
  const opened = ui.opened.length;
  await w.send({ type: 'open', id: draft.id });
  assert.deepStrictEqual(ui.opened.slice(opened), [draftLink], 'the draft, in Outlook on the web, its link as it is');
  assert.strictEqual(livePanels().length, 1, 'and no tab');
  await w.commands['pigeon.openRow']({ isDraft: true, webLink: 'http://example.com/d/d1' });
  assert.strictEqual(ui.opened.length, opened + 1, 'a link that is not https opens nothing');
  assert.strictEqual(livePanels().length, 1);
  await w.send({ type: 'open', id: 'conv-nobody' });
  assert.strictEqual(livePanels().length, 1, 'a row that is not there opens nothing');
  w.stop();
});

test("🔍 opens a box in the page, not VS Code's, with the last words; Enter searches; ✕, Escape or another pick closes it and the search", async () => {
  const graph = fakeGraph();
  graph.messages = [inbound('nu')];   // one mail needs him: Needs you's section has a row, above whatever the list shows
  graph.folders = [mailFolder('inbox', 'Inbox'), mailFolder('drafts', 'Drafts')];
  graph.folderMessages = { 'folder-inbox': [inFolder('inbox', 'i1')], 'folder-drafts': [inFolder('drafts', 'd1')] };
  graph.found = [inFolder('inbox', 's1', { subject: 'Budget review' })];
  const w = boot({ offered: true, graph });
  await settle();
  await show(w, 'folder-drafts');   // the folder he is in when he searches
  const box = () => w.page().searchBox;
  const searched = () => graph.urls.filter((u) => u.includes('$search=')).length;
  assert.deepStrictEqual(box(), { open: false, words: '', focus: 0 }, 'no box at first');
  await w.commands['pigeon.search']();
  assert.deepStrictEqual(ui.executed.filter(([id]) => id === 'pigeon.list.focus'), [['pigeon.list.focus']], 'the view first');
  assert.deepStrictEqual(ui.inputBoxes, [], "not VS Code's input box");
  assert.deepStrictEqual(box(), { open: true, words: '', focus: 1 }, 'the box, with the cursor in it');
  assert.deepStrictEqual([searched(), w.page().pick.key], [0, 'folder-drafts'], 'nothing searched till Enter');
  await w.send({ type: 'search', words: '  budget ' });   // Enter
  assert.strictEqual(searched(), 1);
  assert.ok(graph.urls.some((u) => u.includes('$search=' + encodeURIComponent('"budget"'))), 'the words, trimmed');
  assert.deepStrictEqual(w.page().pick, { key: 'search', kind: 'search', name: 'budget' });
  assert.deepStrictEqual([ids(w), w.page().tab], [['conv-s1'], null]);
  assert.deepStrictEqual(box(), { open: true, words: 'budget', focus: 1 }, 'the box stays while the results show');
  for (const words of ['   ', '', 42, null]) {   // nothing typed, or no words at all: nothing changes
    await w.send({ type: 'search', words });
    assert.deepStrictEqual([searched(), w.page().pick.name], [1, 'budget'], String(words));
  }
  await w.commands['pigeon.search']();   // 🔍 with the box open: the cursor back in it, nothing searched
  assert.deepStrictEqual([box(), searched()], [{ open: true, words: 'budget', focus: 2 }, 1]);
  await w.send({ type: 'closeSearch' });   // its ✕, or Escape
  assert.deepStrictEqual(w.page().pick, { key: 'folder-drafts', kind: 'folder', name: 'Drafts' }, 'back to Drafts, not the Inbox');
  assert.deepStrictEqual(ids(w), ['conv-d1']);
  assert.deepStrictEqual(box(), { open: false, words: 'budget', focus: 2 }, 'the box goes; its words stay for the next time');
  // a search begun from the Inbox returns to it, a second one keeps where he came from, and the command closes it too
  await show(w, 'inbox');
  await search(w, 'budget');
  await search(w, 'budget again');
  assert.strictEqual(w.page().pick.name, 'budget again');
  await w.commands['pigeon.closeSearch']();
  assert.deepStrictEqual([w.page().pick.key, w.page().tab, ids(w), box().open], ['inbox', 'focused', ['conv-i1'], false]);
  // another pick closes the search and the box; so it does with the box open and nothing searched yet
  await search(w, 'budget');
  await show(w, 'folder-drafts');
  assert.deepStrictEqual([w.page().pick.key, w.page().pick.kind, box().open], ['folder-drafts', 'folder', false]);
  await w.commands['pigeon.search']();
  assert.strictEqual(box().words, 'budget', 'opened again, it has the last words');
  await show(w, 'inbox');
  assert.deepStrictEqual([w.page().pick.key, box().open], ['inbox', false]);
  // Escape with nothing searched: the box goes, and he stays where he is
  await w.commands['pigeon.search']();
  await w.send({ type: 'closeSearch' });
  assert.deepStrictEqual([w.page().pick.key, w.page().tab, box().open], ['inbox', 'focused', false]);
  w.stop();
});

test('with the box open, Needs you stays above the results: its row opens its thread, its Clear clears it, and the box and the search stay', async () => {
  const graph = fakeGraph();
  graph.messages = [inbound('nu')];   // one mail needs him: Needs you's section has a row, above the box's results
  graph.folders = [mailFolder('inbox', 'Inbox')];
  graph.folderMessages = { 'folder-inbox': [inFolder('inbox', 'i1')] };
  graph.found = [inFolder('inbox', 's1', { subject: 'Budget review' })];
  const w = boot({ offered: true, graph });
  await settle();
  await search(w, 'budget');
  const box = () => w.page().searchBox;
  assert.deepStrictEqual([w.page().pick.key, ids(w), w.needs().map((r) => r.id), box().open], ['search', ['conv-s1'], ['conv-nu'], true],
    'the results in the list, Needs you above them');
  ui.panels.length = 0;
  await w.send({ type: 'open', id: 'conv-nu' });   // a row of Needs you
  assert.strictEqual(ui.panels.filter((p) => p.viewType === 'pigeon.thread').length, 1, "the row's thread tab");
  assert.deepStrictEqual([w.page().pick.key, ids(w), box()], ['search', ['conv-s1'], { open: true, words: 'budget', focus: 1 }], 'the search and the box stay');
  await w.send({ type: 'clear', id: 'conv-nu' });   // its Clear
  assert.deepStrictEqual([w.needs(), w.page().needs.count, w.needsNotes()], [[], 0, ['Nothing needs you.']]);
  assert.deepStrictEqual([w.page().pick.key, ids(w), box().open], ['search', ['conv-s1'], true], 'the search and the box stay');
  w.stop();
});

test('Search does nothing while the checks are stopped', async () => {
  for (const stopped of ['signed out', 'Teams off']) {
    const graph = fakeGraph();
    const w = boot({ world: { signedIn: stopped !== 'signed out' }, offered: true, graph });
    await settle();
    if (stopped === 'Teams off') ui.setConfig(SWITCH, false);   // its sign-in is still there
    assert.notStrictEqual(w.state(), 'ready', stopped);
    await search(w, 'budget');
    assert.strictEqual(w.page().searchBox.open, false, stopped + ': no box');
    assert.ok(!ui.executed.some(([id]) => id === 'pigeon.list.focus'), stopped + ': the view is not shown');
    await settle();
    assert.ok(!graph.urls.some((u) => u.includes('$search=')), stopped + ': nothing is searched');
    w.stop();
  }
});

test('Sign Out forgets the folders and the search; a lost sign-in forgets nothing', async () => {
  const graph = fakeGraph();
  graph.messages = [inbound('nu')];   // one mail needs him: Needs you's section has a row, above whatever the list shows
  graph.folders = [mailFolder('inbox', 'Inbox')];
  graph.folderMessages = { 'folder-inbox': [inFolder('inbox', 'i1')] };
  graph.found = [inFolder('inbox', 's1')];
  const w = boot({ offered: true, graph });
  await settle();
  await show(w, 'inbox');
  await search(w, 'budget');
  await settle();
  assert.strictEqual(w.page().pick.kind, 'search');
  w.world.signedIn = false; w.made.changed('signedOut');   // lost
  await settle();
  assert.deepStrictEqual([w.page().view, w.names()], ['signedOut', []]);
  w.world.signedIn = true; w.made.changed('signedIn');
  await settle();
  assert.deepStrictEqual([w.page().pick.kind, w.names()], ['search', ['Inbox']], 'the same search and folders');
  assert.deepStrictEqual([ids(w), w.page().searchBox.open, w.page().searchBox.words], [['conv-s1'], true, 'budget'], 'and its box');
  w.world.signedIn = false; w.made.changed('forget'); w.made.changed('signedOut');   // Sign Out
  await settle();
  w.world.signedIn = true; w.made.changed('signedIn');
  await settle();
  assert.deepStrictEqual([w.page().pick.key, w.page().pick.kind, w.names()], ['inbox', 'folder', ['Inbox']], 'no search, the Inbox again, the folders read anew');
  assert.strictEqual(w.page().searchBox.open, false, 'no box');
  await w.commands['pigeon.search']();
  assert.deepStrictEqual([w.page().searchBox.open, w.page().searchBox.words], [true, ''], 'its words forgotten');
  w.stop();
});

test("a sign-in as another account, or another window's Sign Out, forgets the folders and the search too", async () => {
  const graph = fakeGraph();
  graph.messages = [inbound('nu')];   // one mail needs him: Needs you's section has a row, above whatever the list shows
  graph.folders = [mailFolder('inbox', 'Inbox')];
  graph.folderMessages = { 'folder-inbox': [] };   // the Inbox, the list's pick after the search, is read
  graph.found = [inFolder('inbox', 's1')];
  const w = boot({ offered: true, graph });
  await settle();
  await show(w, 'inbox');
  await search(w, 'budget');
  await settle();
  w.world.accountId = 'u2'; w.made.changed('signedIn');
  await settle();
  assert.deepStrictEqual([w.page().pick.key, w.page().pick.kind, w.names()], ['inbox', 'folder', ['Inbox']], 'another account: no search, the Inbox, its own folders');
  assert.strictEqual(w.page().searchBox.open, false, 'another account: no box');
  await w.commands['pigeon.search']();
  assert.deepStrictEqual([w.page().searchBox.open, w.page().searchBox.words], [true, ''], 'another account: the words forgotten');
  w.stop();

  const { one, two, graph: twos, hear } = await twoWindowsOneAccount();
  twos.folders = [mailFolder('inbox', 'Inbox')];
  twos.folderMessages = { 'folder-inbox': [] };   // the list's first pick, read with the folders
  twos.messages = [inbound('nu')];   // one mail needs him: Needs you's section has a row, above whatever the list shows
  await two.commands['pigeon.refresh']();
  await settle();
  await search(two, 'budget');
  await settle();
  assert.deepStrictEqual([two.page().pick.kind, two.names()], ['search', ['Inbox']]);
  signOut(one);
  await hear();
  assert.deepStrictEqual([two.page().pick.key, two.page().pick.kind, two.names(), two.page().searchBox.open], ['inbox', 'folder', [], false],
    "another window's Sign Out: neither is left, nor the box");
  one.stop(); two.stop();
});

test('Check Now reads the open folder again, and only the one picked', async () => {
  const graph = fakeGraph();
  graph.messages = [inbound('nu')];   // one mail needs him: Needs you's section has a row, above whatever the list shows
  graph.folders = [mailFolder('inbox', 'Inbox'), mailFolder('sentitems', 'Sent Items')];
  graph.folderMessages = {
    'folder-inbox': [inFolder('inbox', 'i1')], 'folder-sentitems': [inFolder('sentitems', 's1')],
  };
  const w = boot({ offered: true, graph });
  await settle();
  await show(w, 'sent');
  assert.deepStrictEqual([w.page().pick, ids(w)], [{ key: 'sent', kind: 'folder', name: 'Sent Items' }, ['conv-s1']]);
  await show(w, 'inbox');   // Sent Items is closed with it
  const newer = inFolder('inbox', 'i2', { receivedDateTime: iso(T0 - 10 * MIN) });
  graph.folderMessages['folder-inbox'] = [newer, inFolder('inbox', 'i1')];
  const checks = graph.deltaCalls();
  await w.commands['pigeon.refresh']();
  await settle();
  assert.strictEqual(graph.deltaCalls(), checks + 1, 'a check');
  assert.deepStrictEqual(ids(w), ['conv-i2', 'conv-i1'], 'then the open Inbox, read again');
  // the Inbox: read as the list's first pick, as he came back to it, and at Check Now
  assert.deepStrictEqual([folderReads(graph, 'inbox'), folderReads(graph, 'sentitems')], [3, 1], 'but not the folder he left');
  w.stop();
});

test("the Inbox shows its Focused emails and a Focused/Other toggle; Other is read when picked, tried again, and left alone once left",
  async () => {
    const graph = fakeGraph();
    graph.messages = [inbound('nu')];   // one mail needs him: Needs you's section has a row, above whatever the list shows
    graph.folders = [mailFolder('inbox', 'Inbox')];
    const from = (name, address) => ({ from: { emailAddress: { name, address } } });
    // an alert, sorted into Other, `n` + 1 minutes old
    const alert = (n) => inFolder('inbox', 'a' + n, { inferenceClassification: 'other',
      receivedDateTime: iso(T0 - (n + 1) * MIN), ...from('Alerts', 'alerts@example.com') });
    const kim = inFolder('inbox', 'k1',
      { receivedDateTime: iso(T0 - 90 * MIN), ...from('Kim Lee', 'kim.lee@example.com') });
    graph.folderMessages = { 'folder-inbox': [alert(0), kim, ...Array.from({ length: 25 }, (_, i) => alert(i + 100))] };
    const sortedAs = (u) => /inferenceClassification eq '(\w+)'/.exec(decodeURIComponent(u));
    const otherReads = () => graph.urls.filter((u) => (sortedAs(u) || [])[1] === 'other').length;
    const w = boot({ offered: true, graph });
    await settle();
    assert.strictEqual(w.page().tab, 'focused', 'it starts on the Inbox, Focused');
    await show(w, 'inbox');
    assert.deepStrictEqual(ids(w), ['conv-k1'], "the Inbox's rows: its Focused emails");
    assert.strictEqual(w.page().tab, 'focused');
    assert.strictEqual(otherReads(), 0, 'Other, not shown, is not read');
    graph.fail = { status: 503 };
    await w.send({ type: 'tab', tab: 'other' });
    graph.fail = null;
    assert.deepStrictEqual([w.page().pick, w.page().tab], [{ key: 'inbox', kind: 'other', name: 'Other' }, 'other']);
    assert.deepStrictEqual(w.page().note, { text: "Couldn't read this folder.", retry: true });
    await w.send({ type: 'cmd', id: 'pigeon.refresh' });   // Retry
    await settle();
    assert.strictEqual(w.page().note, null);
    assert.deepStrictEqual(ids(w).slice(0, 2), ['conv-a0', 'conv-a100']);
    assert.strictEqual(w.page().more, true);
    await w.send({ type: 'more' });
    assert.strictEqual(ids(w).length, 26);
    assert.strictEqual(w.page().more, false);
    const reads = otherReads();
    await w.commands['pigeon.refresh']();
    await settle();
    assert.strictEqual(otherReads(), reads + 1, 'shown, Check Now reads it again');
    await w.send({ type: 'tab', tab: 'focused' });
    assert.deepStrictEqual(ids(w), ['conv-k1']);
    await w.commands['pigeon.refresh']();
    await settle();
    assert.strictEqual(otherReads(), reads + 1, 'left, it is left alone');
    w.stop();
  });

test("a picked folder that can't be read says so and drops out of the list; Other that can't be read keeps the Inbox", async () => {
  const graph = fakeGraph();
  graph.folders = [mailFolder('inbox', 'Inbox'), mailFolder('projects', 'Projects')];
  graph.folderMessages = { 'folder-inbox': [inFolder('inbox', 'i1')] };   // Projects has none: Graph says 404
  const w = boot({ offered: true, graph });
  await settle();
  assert.deepStrictEqual(w.names(), ['Inbox', 'Projects']);
  await show(w, 'folder-projects');
  const noted = w.posted().find((m) => m.note && m.note.text === "Couldn't read this folder.");
  assert.ok(noted, 'a state said so');
  assert.strictEqual(noted.note.text, "Couldn't read this folder.");
  assert.deepStrictEqual(w.rows(), []);
  assert.deepStrictEqual(w.names(), ['Inbox'], 'and the folder is gone from the next list');
  assert.strictEqual(w.page().note.text, "Couldn't read this folder.");
  // Other's 404 is no folder gone: the Inbox stays in the list
  graph.otherGone = true;
  await show(w, 'inbox');
  assert.strictEqual(w.page().note, null);
  await w.send({ type: 'tab', tab: 'other' });
  assert.deepStrictEqual(w.page().note, { text: "Couldn't read this folder.", retry: true });
  assert.deepStrictEqual(w.names(), ['Inbox'], 'the Inbox is still listed');
  assert.strictEqual(w.page().pick.kind, 'other');
  w.stop();
});

test("a folder list that can't be read says so, a pick waits for it, and Retry reads the list again", async () => {
  const graph = fakeGraph();
  graph.folders = [mailFolder('inbox', 'Inbox'), mailFolder('sentitems', 'Sent Items')];
  graph.folderMessages = { 'folder-inbox': [inFolder('inbox', 'i1')], 'folder-sentitems': [inFolder('sentitems', 's1')] };
  graph.listFail = true;
  const w = boot({ offered: true, graph });
  await settle();
  assert.deepStrictEqual(w.names(), []);
  await show(w, 'inbox');   // not a dead click
  assert.deepStrictEqual(w.page().pick, { key: 'inbox', kind: 'folder', name: '' });
  assert.deepStrictEqual([w.rows(), w.page().note], [[], { text: "Couldn't read your folders.", retry: true }]);
  await show(w, 'sent');
  assert.strictEqual(w.page().pick.key, 'sent');
  assert.deepStrictEqual(w.page().note, { text: "Couldn't read your folders.", retry: true });
  await show(w, 'inbox');
  graph.listFail = false;
  const reads = listReads(graph);
  await w.send({ type: 'cmd', id: 'pigeon.refresh' });   // the note's Retry
  await settle();
  assert.ok(listReads(graph) > reads, 'the list was read again');
  assert.deepStrictEqual(w.names(), ['Inbox', 'Sent Items']);
  assert.strictEqual(w.page().note, null);
  assert.deepStrictEqual(ids(w), ['conv-i1'], 'the pick made while it failed shows now');
  w.stop();
});

test("Sent Items' id that can't be had is asked a bounded number of times, and the page says so", async () => {
  for (const status of [404, 503]) {   // no Sent Items folder; Outlook failing
    const graph = fakeGraph();
    graph.folders = [mailFolder('inbox', 'Inbox')];
    graph.sentitems = status;
    const w = boot({ offered: true, graph });
    await settle();
    const before = graph.sentAsks;
    await show(w, 'sent');
    await settle(); await settle();
    // a missing folder was cached by the round's own read (no ask at all); a failing Outlook is asked once, not by each refresh
    assert.strictEqual(graph.sentAsks - before, status === 503 ? 1 : 0, status + ': not asked again by the refreshes');
    assert.strictEqual(w.page().pick.key, 'sent');
    assert.deepStrictEqual(w.page().note, { text: "Couldn't read your folders.", retry: true }, status + ': the page says so');
    await w.send({ type: 'cmd', id: 'pigeon.refresh' });   // Retry asks again, once
    await settle();
    assert.ok(graph.sentAsks - before <= 6, status + ': Retry asks again, bounded (the list reads and the round ask too)');
    const after = graph.sentAsks;
    await settle(); await settle();
    assert.strictEqual(graph.sentAsks, after, status + ': and then no more');
    w.stop();
  }
});

test("a pick made before the folder list is read says Loading emails… and waits for it", async () => {
  const graph = fakeGraph();
  graph.folders = [mailFolder('inbox', 'Inbox')];
  graph.folderMessages = { 'folder-inbox': [inFolder('inbox', 'i1')] };
  const w = boot({ offered: true, graph });
  w.view._setVisible(false);
  await settle();
  assert.deepStrictEqual(w.names(), []);
  await show(w, 'inbox');
  assert.deepStrictEqual([w.page().pick.key, w.rows(), w.page().note], ['inbox', [], LOADING]);
  w.view._setVisible(true);
  await settle();
  assert.deepStrictEqual([ids(w), w.page().note], [['conv-i1'], null]);
  w.stop();
});

// ---- a place with nothing yet, because its first read hasn't come back, says so where its emails will be, pulsing
// (Sean, 2026-12-14): Loading emails…, Searching… or Checking…; the reads after, once its emails show, say nothing

test('right after the start the Inbox says Loading emails… till its first page is read, and is never blank on the way', async () => {
  const graph = fakeGraph();   // nothing needs him: once the check and the folder list are done, the Inbox shows
  graph.folders = [mailFolder('inbox', 'Inbox')];
  graph.folderMessages = { 'folder-inbox': [inFolder('inbox', 'i1')] };
  const release = holdPage(graph);
  const w = boot({ offered: true, graph });
  await settle();
  assert.strictEqual(graph.holdPage, null, "the Inbox's first page is out");
  assert.deepStrictEqual([w.page().pick.key, w.rows(), w.page().note], ['inbox', [], LOADING]);
  await release();
  assert.deepStrictEqual([ids(w), w.page().note], [['conv-i1'], null]);
  const blank = w.posted().filter((m) => m.view === 'ready' && !m.rows.length && !m.note);
  assert.deepStrictEqual(blank, [], 'each list the page was sent had emails or a line');
  // the next check reads the Inbox again: its emails stay, with no line, so nothing flickers
  const again = holdPage(graph);
  w.clock.t += 2 * MIN; await w.timers.fire();
  assert.strictEqual(graph.holdPage, null, 'read again');
  assert.deepStrictEqual([ids(w), w.page().note], [['conv-i1'], null]);
  await again();
  w.stop();
});

test('Other, Sent Items and a folder say Loading emails… till their first page is read; read before, their emails show at once',
  async () => {
    const graph = fakeGraph();
    graph.messages = [inbound('nu')];   // one mail needs him: Needs you's section has a row, above whatever the list shows
    graph.folders = [mailFolder('inbox', 'Inbox'), mailFolder('sentitems', 'Sent Items'), mailFolder('projects', 'Projects')];
    graph.folderMessages = {
      'folder-inbox': [inFolder('inbox', 'i1'), inFolder('inbox', 'o1', { inferenceClassification: 'other' })],
      'folder-sentitems': [inFolder('sentitems', 's1')], 'folder-projects': [inFolder('projects', 'p1')],
    };
    const w = boot({ offered: true, graph });
    await settle();
    await show(w, 'inbox');
    assert.deepStrictEqual(ids(w), ['conv-i1']);
    for (const [place, go, want] of [
      ['Other', () => w.send({ type: 'tab', tab: 'other' }), 'conv-o1'],
      ['Sent Items', () => show(w, 'sent'), 'conv-s1'],
      ['Projects', () => show(w, 'folder-projects'), 'conv-p1'],
    ]) {
      const release = holdPage(graph);
      await go();
      assert.strictEqual(graph.holdPage, null, place + ': its first page is out');
      assert.deepStrictEqual([w.rows(), w.page().note], [[], LOADING], place);
      await release();
      assert.deepStrictEqual([ids(w), w.page().note], [[want], null], place);
    }
    await show(w, 'inbox');
    const again = holdPage(graph);
    await w.send({ type: 'tab', tab: 'other' });   // Other again: read again, its emails shown meanwhile
    assert.strictEqual(graph.holdPage, null, 'Other is read again');
    assert.deepStrictEqual([ids(w), w.page().note], [['conv-o1'], null]);
    await again();
    w.stop();
  });

test("a search says Searching… till its first page is read, with VS Code's progress line as before", async () => {
  const graph = fakeGraph();
  graph.folders = [mailFolder('inbox', 'Inbox')];
  graph.folderMessages = { 'folder-inbox': [inFolder('inbox', 'i1')] };
  graph.found = [inFolder('inbox', 's1')];
  const w = boot({ offered: true, graph });
  await settle();
  const sent = w.posted().length;
  const release = holdPage(graph);
  const searching = search(w, 'budget');   // it ends when its read does
  await settle();
  assert.strictEqual(graph.holdPage, null, 'its first page is out');
  assert.deepStrictEqual([w.page().pick.kind, w.rows(), w.page().note],
    ['search', [], { text: 'Searching…', retry: false, loading: true }]);
  assert.deepStrictEqual(ui.progress, [IN_VIEW]);
  await release(); await searching;
  assert.deepStrictEqual([ids(w), w.page().note], [['conv-s1'], null]);
  assert.deepStrictEqual(w.posted().slice(sent).filter((m) => !m.rows.length && !m.note), [], 'never blank on the way');
  w.stop();
});

test("Retry on a search that couldn't be made searches again", async () => {
  const graph = fakeGraph();
  graph.folders = [mailFolder('inbox', 'Inbox')];
  graph.found = [inFolder('inbox', 's1')];
  const w = boot({ offered: true, graph });
  await settle();
  graph.fail = { status: 503 };
  await search(w, 'budget'); await settle();
  graph.fail = null;
  assert.deepStrictEqual(w.page().note, { text: "Couldn't search.", retry: true });
  const asked = graph.urls.filter((u) => u.includes('$search=')).length;
  await w.send({ type: 'cmd', id: 'pigeon.refresh' });
  await settle();
  assert.ok(graph.urls.filter((u) => u.includes('$search=')).length > asked, 'searched again');
  assert.deepStrictEqual([w.page().note, ids(w)], [null, ['conv-s1']]);
  w.stop();
});

test("the page's state-screen buttons run Email's own commands, and nothing else", async () => {
  const w = boot({ world: { signedIn: false }, offered: true });
  await settle();
  assert.strictEqual(w.page().view, 'signedOut');
  await w.send({ type: 'cmd', id: 'pigeon.signIn' });
  assert.strictEqual(w.world.signIns, 1);
  w.stop();
  const m = boot({ world: { mail: 'notAsked' }, offered: true });
  await settle();
  assert.strictEqual(m.page().view, 'mailNotAllowed');
  await m.send({ type: 'cmd', id: 'pigeon.allowMail' });
  assert.strictEqual(m.world.allowCalls, 1);
  await m.send({ type: 'cmd', id: 'workbench.action.reloadWindow' });
  assert.ok(!ui.executed.some(([id]) => id === 'workbench.action.reloadWindow'), 'a command of the editor is not run');
  m.stop();
  const t = boot({ offered: true });
  await settle();
  ui.setConfig(SWITCH, false);
  assert.strictEqual(t.page().view, 'teamsOff');
  await t.send({ type: 'cmd', id: 'pigeon.switchTeamsOn' });
  assert.strictEqual(ui.config[SWITCH], true);
  t.stop();
  const graph = fakeGraph();
  const c = boot({ offered: true, graph });
  await settle();
  graph.fail = { status: 403 };
  c.clock.t += 2 * MIN; await c.timers.fire();
  assert.strictEqual(c.page().view, 'cantRead');
  graph.fail = null;
  await c.send({ type: 'cmd', id: 'pigeon.refresh' });   // Try again
  await settle();
  assert.strictEqual(c.page().view, 'ready');
  c.stop();
});

test("Try again on 'Mail wasn't allowed' asks again to allow mail", async () => {
  const w = boot({ world: { mail: 'notAsked', allowAnswer: 'failed' }, offered: true });
  await settle();
  await w.commands['pigeon.allowMail']();
  assert.strictEqual(w.page().view, 'mailRefused');
  w.world.allowAnswer = 'allowed';
  await w.send({ type: 'cmd', id: 'pigeon.refresh' });
  assert.strictEqual(w.world.allowCalls, 2);
  w.stop();
});

test("after a check the open tabs' reads and the folders' go one at a time, the tabs' first", async () => {
  const graph = fakeGraph(); graph.thread = [threadMessage('t1', 'Budget')];
  graph.folders = [mailFolder('inbox', 'Inbox')];
  const w = boot({ offered: true, graph });
  await settle();
  ui.panels.length = 0;
  await openTab(w);
  let release;
  graph.holdThread = new Promise((r) => { release = r; });
  const lists = listReads(graph);
  w.clock.t += 2 * MIN; await w.timers.fire();
  assert.strictEqual(graph.holdThread, null, "the tab's read is held");
  assert.strictEqual(listReads(graph), lists, 'the folders wait for it');
  release(); await settle();
  assert.strictEqual(listReads(graph), lists + 1, 'then they are read');
  w.stop();
});

test("reads he starts show VS Code's progress line, a round's don't", async () => {
  const graph = fakeGraph();
  graph.folders = [mailFolder('inbox', 'Inbox')];
  graph.folderMessages = { 'folder-inbox': Array.from({ length: 30 }, (_, i) =>
    inFolder('inbox', 'i' + i, { receivedDateTime: iso(T0 - (i + 1) * MIN) })) };
  const w = boot({ offered: true, graph });
  w.view._setVisible(false);
  await settle();
  graph.fail = { status: 503 };
  w.view._setVisible(true);   // a round, which can't read the folders
  await settle();
  graph.fail = null;
  assert.deepStrictEqual(w.names(), [], "the folders couldn't be read");
  assert.deepStrictEqual(ui.progress, [], "a round's reads show none");
  await w.commands['pigeon.refresh']();   // Check Now: its round reads them
  await settle();
  assert.deepStrictEqual(w.names(), ['Inbox']);
  assert.deepStrictEqual(ui.progress, []);
  await show(w, 'inbox');
  assert.strictEqual(ids(w).length, 25);
  assert.strictEqual(w.page().more, true);
  await w.send({ type: 'more' });
  assert.deepStrictEqual(ui.progress, [IN_VIEW]);
  assert.strictEqual(ids(w).length, 30);
  assert.strictEqual(w.page().more, false);
  await search(w, 'budget');
  assert.deepStrictEqual(ui.progress, [IN_VIEW, IN_VIEW]);
  w.clock.t += 2 * MIN; await w.timers.fire();   // a check, and its round
  assert.strictEqual(folderReads(graph, 'inbox'), 1, 'the Inbox, left for the search, is not read again');
  assert.strictEqual(graph.urls.filter((u) => u.includes('$search=')).length, 2, 'the round read the search again');
  assert.strictEqual(ui.progress.length, 2, 'with no line of its own');
  w.stop();
});

// ---- Allow mail in one window reaches the others (R38), with Teams itself: two windows of one editor, whose Teams
// signed in with a sign-in code share the editor's secret storage and globalState, and whose Email shares the folder
const teamsExt = require('../../teams/src/extension');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const TEAMS_TOKEN = ['{"alg":"none"}', JSON.stringify({ appid: 'cid', oid: 'u1', tid: 'tid', upn: 'ben.carter@example.com', name: 'Ben Carter' }), 's']
  .map((x, i) => (i < 2 ? Buffer.from(x).toString('base64url') : x)).join('.');

/** Microsoft as one window's Teams meets it: a sign-in code is entered at once, and Graph's lists are empty. `codes()`:
 *  how many sign-in codes the window asked for. */
function teamsMicrosoft() {
  let codes = 0;
  const answer = (b) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
  const fetch = async (url) => {
    const p = new URL(String(url)).pathname;
    if (p.endsWith('/devicecode')) {
      codes++;
      return answer({ device_code: 'dc', user_code: 'ABCD-1234', verification_uri: 'https://example.com/devicelogin', expires_in: 900, interval: 1 });
    }
    if (p.endsWith('/token')) return answer({ access_token: TEAMS_TOKEN, refresh_token: 'r', expires_in: 3600, scope: '' });
    return answer(p.endsWith('/me') ? { id: 'u1', displayName: 'Ben Carter' } : { value: [] });
  };
  return { fetch, codes: () => codes };
}

/** One window's Teams, offering its sign-in through the window's `services`. */
function teamsWindow({ services, sec, globalState }) {
  const microsoft = teamsMicrosoft();
  const dir = tmpConfig();
  const context = { extensionUri: { fsPath: path.join(__dirname, '..', '..', 'teams') }, globalState, workspaceState: memento(), subscriptions: [], services: services.forPart('teams') };
  const api = teamsExt.activate(context, { fetch: microsoft.fetch, chirpDir: path.join(dir, 'chirp'), downloadsDir: path.join(dir, 'downloads'), tempDir: path.join(dir, 'tmp'),
    watchFile: () => {}, unwatchFile: () => {}, secrets: sec, sleep: async () => {}, clientId: 'cid', configDir: dir });
  const offered = services.forPart('test').use('microsoftSignIn');
  return { api, microsoft, service: () => offered.value, stop: () => { api.dispose(); for (const d of context.subscriptions.splice(0)) d.dispose(); } };
}

/** One window's Email, on the sign-in its Teams offers through the window's `services`; `state()` is its own view's. */
function emailWindow({ services, configDir, watchers, now }) {
  const graph = fakeGraph();
  const watch = (dir, cb) => { watchers.push(cb); return { close() {}, on() {} }; };
  const context = { subscriptions: [], services: services.forPart('email'), extensionUri: require('vscode').Uri.file(path.join(__dirname, '..')) };
  ext.activate(context, { fetch: graph.fetch, configDir, cacheDir: tmpConfig(), timers: fakeTimers(), now, watch });
  const view = ui.resolveSidebar('pigeon.list');
  return { graph, allowMail: ui.commands['pigeon.allowMail'], state: () => view.webview.posted.filter((m) => m.type === 'state').at(-1).view };
}

/** Two windows, Teams signed in in each with the same sign-in code's tokens, and mail not allowed yet; then window one
 *  allows it, with its Email's Allow mail. */
async function mailAllowedInWindowOne() {
  ui.commands = {}; ui.executed = []; ui.contexts = {}; ui.trees = []; ui.providers = {}; ui.providerOptions = {}; ui.updates = []; ui.scopes = {}; ui.focused = true;
  ui.config = { [SWITCH]: true, 'teams.signIn.method': 'deviceCode', 'teams.signIn.tokenFile': '', 'teams.agentFiles': false };
  const sec = secrets(); const globalState = memento(); const configDir = tmpConfig(); const watchers = [];
  const windows = [];
  for (const first of [true, false]) {
    const services = new Services({ log: () => {} });
    const teams = teamsWindow({ services, sec, globalState });
    // window two's clock is past the minute in which a window skips a check another window has just made
    const email = emailWindow({ services, configDir, watchers, now: first ? () => T0 : () => T0 + 2 * MIN });
    windows.push({ teams, email });
    await pause(50);
    if (first) { await teams.service().signIn(); await pause(50); }
  }
  const [one, two] = windows;
  const stop = () => { ext.deactivate(); for (const w of windows) w.teams.stop(); };
  assert.deepStrictEqual(windows.map((w) => w.email.state()), ['mailNotAllowed', 'mailNotAllowed']);
  await one.email.allowMail(); await pause(50);
  assert.strictEqual(one.email.state(), 'ready');
  assert.strictEqual(two.email.state(), 'mailNotAllowed', 'window two has heard nothing yet');
  return { one, two, stop };
}

test("mail allowed in one window: the other's Email leaves Allow mail at its Teams' next token read", async () => {
  const { two, stop } = await mailAllowedInWindowOne();
  try {
    await two.teams.api.refresh(); await pause(50);   // Teams' own poll in window two
    assert.strictEqual(two.email.state(), 'ready');
    assert.ok(two.email.graph.deltaCalls() > 0, "window two's Email checks");
  } finally { stop(); }
});

test("mail allowed in one window: the other's Email leaves Allow mail when its window comes forward", async () => {
  const { two, stop } = await mailAllowedInWindowOne();
  try {
    ui.setFocus(false); ui.setFocus(true); await pause(50);
    assert.strictEqual(two.email.state(), 'ready');
    assert.ok(two.email.graph.deltaCalls() > 0, "window two's Email checks");
  } finally { stop(); }
});

test("mail allowed in one window: the other's own Allow mail moves its Email on, with no sign-in code of its own", async () => {
  const { two, stop } = await mailAllowedInWindowOne();
  try {
    const codes = two.teams.microsoft.codes();
    await two.email.allowMail(); await pause(50);
    assert.strictEqual(two.email.state(), 'ready');
    assert.strictEqual(two.teams.microsoft.codes(), codes, 'no sign-in code');
    assert.ok(two.email.graph.deltaCalls() > 0, "window two's Email checks");
  } finally { stop(); }
});
