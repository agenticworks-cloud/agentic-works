'use strict';
// The thread tabs' host side: Threads against the fake vscode, a fake mail and the real store on a temp folder; and the
// extension's wiring of it (the command, the serializer, the saved tabs). No network, no real home folder.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const crypto = require('node:crypto'); const { spawn } = require('node:child_process');
const { install, memento } = require('./vscodeStub');
const { oneTabPerKind, keptPages } = require('../../../test/oneTabPerKind');
const { ui, vscode } = install();
const { Threads } = require('../src/thread');
const { createStore, accountIn } = require('../src/store');
const { createSavedTabs } = require('../src/savedTabs');
const { createServerClock } = require('../src/serverClock');
const { createGraph } = require('../src/graph');
const { createMail } = require('../src/mail');
const { treeOf, loadParser } = require('../src/htmlTree');
test.before(() => loadParser());   // parse5, which treeOf needs, as the worker imports it
const { treeWorker, htmlTreeOf } = require('../src/htmlTreeWorker');
const { Services } = require('../../../src/services');
const { createSignInService } = require('../../teams/src/signInService');
const ext = require('../src/extension');

const tick = () => new Promise((r) => setImmediate(r));
const settle = async () => { for (let i = 0; i < 12; i++) await tick(); };
// settle, and the timers due by then too
const settleTimers = async () => { await settle(); await new Promise((r) => setTimeout(r, 20)); await settle(); };

const MEDIA = vscode.Uri.file(path.join(__dirname, '..'));
const T0 = new Date(2026, 11, 5, 14, 0).getTime();
const iso = (ms) => new Date(ms).toISOString();
const MIN = 60000;

const dirs = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pigeon-thread-')); dirs.push(d); return d; };
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
// a test's tabs go with it: one left open looks for the Agents part's command 5 s on, while a later test counts its own looks
const earlier = [];   // the tabs of a test's window before the one it has now
test.afterEach(() => { for (const p of [...earlier.splice(0), ...ui.panels]) p.dispose(); });

const person = (name, address) => ({ emailAddress: { name, address } });
const ANA = person('Ana Silva', 'ana.silva@example.com');
const KIM = person('Kim Lee', 'kim.lee@example.com');
const ME = person('Ben Carter', 'ben.carter@example.com');

/** A message as mail.thread gives it. */
const msg = (id, over = {}) => Object.assign({
  id, conversationId: 'conv-1', receivedDateTime: iso(T0 - 30 * MIN), sentDateTime: iso(T0 - 31 * MIN),
  from: ANA, toRecipients: [ME], ccRecipients: [], replyTo: [], subject: 'RE: Nightly job failed',
  uniqueBody: { contentType: 'text', content: 'The job failed.' }, hasAttachments: false,
  webLink: 'https://example.com/m/' + id, parentFolderId: 'inbox', attachments: [],
}, over);

/** A fake mail: `threads[conversationId]` is what thread() answers, `fail` makes it throw; the calls are counted. The
 *  HTML of a thread's emails is `html[conversationId]` ({ id: html }; `htmlFail` makes its read throw), and the pictures
 *  sent with an email `pictures[id]` ([{ contentId, bytes }]), the Content-IDs each read wanted in `wanted`. */
function fakeMail() {
  const mail = { threads: { 'conv-1': [msg('m1')] }, fail: null, calls: 0, html: {}, htmlFail: null, htmlCalls: 0, htmlWants: [], pictures: {}, pictureCalls: 0, wanted: [] };
  mail.thread = async (id) => { mail.calls++; if (mail.fail) throw mail.fail; return mail.threads[id] || []; };
  mail.threadOf = async (id) => ({ messages: await mail.thread(id), older: !!mail.older });
  mail.htmlOf = async (id, o) => {
    mail.htmlCalls++;
    const want = o && o.want;
    mail.htmlWants.push(want ? [...want] : null);
    if (mail.htmlFail) throw mail.htmlFail;
    return new Map(Object.entries(mail.html[id] || {}).filter(([k]) => !want || want.has(k)));
  };
  mail.inlinePictures = async (id, o) => {
    mail.pictureCalls++;
    mail.wanted.push([...((o && o.want) || [])]);
    if (mail.picturesFail) { const e = mail.picturesFail; mail.picturesFail = null; throw e; }
    return mail.pictures[id] || [];
  };
  mail.me = async () => ['ben.carter@example.com'];
  mail.headers = async () => [];
  return mail;
}

/** Threads with a fake mail and the real store; `world.signIn` is null while nobody is signed in. An email's tree is
 *  made on the test's thread (htmlTree's treeOf), so what the host does with it is let run in a few ticks; with
 *  o.worker, in a worker: Email's own, as in Agentic Works, for true, else the one given (htmlTreeWorker's treeWorker).
 *  o.htmlTree stands in for either, and o.readClock for the clock a read's time is told by. */
function make(o = {}) {
  earlier.push(...ui.panels.splice(0)); ui.opened = []; ui.out = [];
  const dir = tmp();
  const store = createStore({ dir: path.join(dir, 'email'), now: () => T0, watch: () => ({ close() {}, on() {} }) });
  store.account('u1');   // the folder's records are u1's
  const mail = fakeMail();
  const world = { mail, asked: 0, cleared: 0, logs: [], dir };
  world.signIn = { mail, addresses: async () => { world.asked++; return ['ben.carter@example.com']; } };
  const state = o.state || memento();
  const saved = createSavedTabs({ state, key: 'pigeon.openTabs.v1', viewType: 'pigeon.thread', tabGroups: vscode.window.tabGroups, graceMs: 1 });
  const threads = new Threads({
    extensionUri: MEDIA, now: () => T0, signIn: () => world.signIn, store: o.folder || (() => store), saved, account: () => accountIn(path.join(dir, 'email')),
    faces: o.faces, photosDir: o.photosDir, faceRepaintMs: o.faceRepaintMs, onCleared: () => { world.cleared++; }, chatEveryMs: o.chatEveryMs, serial: o.serial, fetchWeb: o.fetchWeb, log: (l) => world.logs.push(String(l)),
    toYouOn: o.toYouOn, foldOn: o.foldOn, ...(o.worker ? (o.worker === true ? {} : { treeWorker: o.worker }) : { htmlTree: o.htmlTree || ((h) => treeOf(h)) }), readClock: o.readClock,
  });
  return Object.assign(world, { threads, store, saved, panels: () => ui.panels.filter((p) => p.viewType === 'pigeon.thread') });
}
const counting = (id, conv = 'conv-1') => ({
  id, conversationId: conv, receivedDateTime: iso(T0 - 30 * MIN), from: { name: 'Ana Silva', address: 'ana.silva@example.com' },
  subject: 'Nightly job failed', preview: 'x', webLink: 'https://example.com/m/' + id, state: 'counting',
});
/** The page of a tab says it is ready, and what the host does about it is let run. */
async function ready(panel) { panel.webview._receive({ type: 'ready' }); await settle(); }
/** The last view posted to a tab's page, each email's tree as the page has it: posted with it, or with a post before it
 *  since the page was last loaded, each post since naming that email by that key (the host sends each tree once). An
 *  email the page has no tree for has its key and no tree. */
function lastThread(panel) {
  const { posted, loads } = panel.webview;
  let has = new Map(), last;
  posted.forEach((v, i) => {
    if (loads.includes(i)) has = new Map();
    if (v.type !== 'thread') return;
    const now = new Map();
    for (const x of v.messages) {
      if (typeof x.key !== 'string') continue;
      if (x.tree !== undefined) now.set(x.id, { key: x.key, tree: x.tree });
      else if (has.has(x.id) && has.get(x.id).key === x.key) now.set(x.id, has.get(x.id));
    }
    has = now;
    last = v;
  });
  return last && { ...last, messages: last.messages.map((x) => (typeof x.key === 'string' ? { ...x, tree: (has.get(x.id) || {}).tree } : x)) };
}
/** The views posted to a tab's page, as they were sent. */
const threadPosts = (panel) => panel.webview.posted.filter((m) => m.type === 'thread');
/** The title of an Email tab with no other beside it, and a label as he reads it, without what shows as nothing. */
const TITLE = 'Email\u2064';
const read = (label) => label.replace(/\p{Cf}/gu, '');

test('one tab per thread, labelled by kind; the header subject drops its prefixes; a second open shows it', async () => {
  const w = make();
  w.mail.threads['conv-1'] = [msg('m1', { subject: 'Nightly job failed' }), msg('m2', { subject: ' RE:  re: Fwd: FW:Nightly job failed' })];
  w.threads.open('conv-1');
  assert.strictEqual(w.panels().length, 1);
  const panel = w.panels()[0];
  assert.strictEqual(panel.viewType, 'pigeon.thread');
  assert.strictEqual(panel.options.enableScripts, true);
  assert.strictEqual(panel.options.retainContextWhenHidden, true);
  assert.deepStrictEqual(panel.options.localResourceRoots.map((u) => u.fsPath), [path.join(__dirname, '..', 'media')]);
  await ready(panel);
  assert.strictEqual(read(panel.title), 'Email', 'one tab per kind: the tab is labelled by its kind, not the subject');
  assert.strictEqual(lastThread(panel).subject, 'Nightly job failed', 'the header subject drops RE:/FW:/Fwd:');
  w.threads.open('conv-1');
  assert.strictEqual(w.panels().length, 1);
  assert.strictEqual(panel.revealed, 1);
  w.threads.open('conv-2');
  assert.strictEqual(w.panels().length, 2);
});

test('opening another thread closes the previous one when there is no unsent draft', async () => {
  const w = make();
  const t1 = w.threads.open('conv-1');
  const t2 = w.threads.open('conv-2');
  assert.ok(t1.panel.disposed, 'the first tab closed');
  assert.ok(!t2.panel.disposed, 'the second tab stays');
  assert.strictEqual(w.threads.tabs.has('conv-1'), false);
});

test('a thread with an unsent draft is kept when another opens', async () => {
  const w = make();
  const t1 = w.threads.open('conv-1');
  t1.panel.webview._receive({ type: 'dirty', on: true });
  const t2 = w.threads.open('conv-2');
  assert.ok(!t1.panel.disposed, 'the drafting tab stays');
  assert.ok(!t2.panel.disposed);
});

test('a tab opened again from the saved list (preserveFocus) does not close the others', async () => {
  const w = make();
  const t1 = w.threads.open('conv-1');
  const t2 = w.threads.open('conv-2', { preserveFocus: true });
  assert.ok(!t1.panel.disposed, 'restore does not sweep open tabs');
  assert.ok(!t2.panel.disposed);
  w.threads.open('conv-2', { preserveFocus: true });
  assert.ok(!t1.panel.disposed, 'nor does one open already');
});

// after a reload VS Code brings an Email tab back with no page until it is shown (note 320, "The thread tab")
test('opening a thread also closes an Email tab VS Code brought back but has not shown, and forgets it', async () => {
  ui.resetTabs();
  const w = make();
  w.saved.opened('conv-3', { conversationId: 'conv-3' }, 'Email');
  const waiting = ui.openTab({ label: 'Email', viewType: 'pigeon.thread' });
  const other = ui.openTab({ label: 'Settings', viewType: 'another.view' });
  const { panel } = w.threads.open('conv-1'); await settleTimers();
  assert.deepStrictEqual(vscode.window.tabGroups.all[0].tabs, [waiting, other], "none goes before the new tab's page has said which have unsent text");
  await ready(panel);
  assert.deepStrictEqual(vscode.window.tabGroups.all[0].tabs, [other], 'the waiting Email tab is closed; no other tab is');
  assert.ok(!w.saved.entries().some((e) => e.id === 'conv-3'), 'and does not come back');
  assert.ok(!w.threads.tabs.get('conv-1').panel.disposed, 'the thread opened stays');
  ui.resetTabs();
});

// the label is all VS Code tells of a tab it brought back and hasn't shown (the shared tests, below, go by it)
test("a tab's label tells of its draft while it has one, by a character that shows as nothing", () => {
  const w = make();
  const { panel } = w.threads.open('conv-1');
  const labelled = (on) => { panel.webview._receive({ type: 'dirty', on }); return panel.title; };
  assert.strictEqual(panel.title, TITLE);
  const label = labelled(true);
  assert.notStrictEqual(label, TITLE);
  assert.deepStrictEqual([TITLE, label].map(read), ['Email', 'Email'], 'to him they read the same');
  assert.strictEqual(labelled(false), TITLE);
});

// versions before that character kept the word of a draft in the saved list alone (the shared tests have the stories)
test('while a draft from such a version may be in a tab from then, a tab without one tells it is newer; then no more', async () => {
  const label = (panel) => panel.title.replace(/\u2064+/, '');   // but for what makes the tab's title its own
  for (const ends of ['closed', 'signed out']) {
    ui.resetTabs();
    const state = memento();
    state.update('pigeon.openTabs.v1', [{ id: 'conv-3', data: { conversationId: 'conv-3' }, title: 'Email', paneled: true, dirty: true }]);
    const w = make({ state });
    const open = async (id) => { const { panel } = w.threads.open(id); await ready(panel); await settleTimers(); return panel; };
    const before = ui.openTab({ label: 'Email', viewType: 'pigeon.thread' });
    const panel = await open('conv-1');
    const labels = [label(panel), ...[true, false].map((on) => { panel.webview._receive({ type: 'dirty', on }); return label(panel); })];
    assert.deepStrictEqual([labels[2], new Set([...labels, 'Email']).size], [labels[0], 3], 'three labels: from then, a draft, none');
    assert.deepStrictEqual(labels.map(read), ['Email', 'Email', 'Email'], 'to him they read the same');
    assert.deepStrictEqual(vscode.window.tabGroups.all[0].tabs, [before]);
    if (ends === 'closed') { ui.closeTab(before); await open('conv-2'); } else w.threads.dropAll();
    assert.strictEqual(label(await open('conv-4')), 'Email', ends);
    w.threads.closeAll();   // make() forgets its panels, which afterEach would close
    assert.strictEqual(label(make({ state }).threads.open('conv-5').panel), 'Email', ends + ', and in the next window');
  }
  ui.resetTabs();
});

test('an open tab with a draft keeps the waiting tabs: which is which cannot be told', async () => {
  ui.resetTabs();
  const w = make();
  const t1 = w.threads.open('conv-1'); await settleTimers();
  t1.panel.webview._receive({ type: 'dirty', on: true });
  const waiting = ui.openTab({ label: 'Email', viewType: 'pigeon.thread' });
  w.threads.open('conv-2'); await settleTimers();
  assert.ok(!t1.panel.disposed, 'the tab with the draft stays');
  assert.deepStrictEqual(vscode.window.tabGroups.all[0].tabs, [waiting], 'and so do the waiting tabs');
  ui.resetTabs();
});

test('the page gets the thread: names, times, text as segments, attachments, and which messages are his own', async () => {
  const w = make();
  w.store.put(counting('m2'));
  w.mail.threads['conv-1'] = [
    msg('m1', { toRecipients: [ME, person('', 'ops@example.com')], ccRecipients: [KIM], hasAttachments: true,
      uniqueBody: { content: 'See Dashboard<https://filter.example.com/x> now' }, attachments: [{ name: 'log.txt', size: 2048 }] }),
    msg('m2', { from: person('', 'ben.carter@example.com'), receivedDateTime: undefined, sentDateTime: iso(T0 - 2 * MIN),
      toRecipients: [ANA], subject: 'RE: RE: Nightly job failed', uniqueBody: { content: '' } }),
  ];
  const t = w.threads.open('conv-1');
  await ready(w.panels()[0]);
  assert.deepStrictEqual(w.panels()[0].webview.posted, [{
    type: 'thread', conversationId: 'conv-1', account: 'u1', subject: 'Nightly job failed', counting: true, now: T0,
    // the newest email from a person is his own: only Reply all, to the people he wrote to
    reply: { answering: 'm2', newer: false, one: null,
      all: { line: 'Replying to your email of 13:58 · To: Ana Silva', title: 'To: Ana Silva <ana.silva@example.com>' } },
    messages: [
      { id: 'm1', from: 'Ana Silva', to: ['Ben Carter', 'ops@example.com'], cc: ['Kim Lee'], when: '13:30',
        segments: ['See ', { text: 'Dashboard', url: 'https://filter.example.com/x' }, ' now'],
        attachments: [{ name: 'log.txt', size: 2048 }], mine: false },
      { id: 'm2', from: 'ben.carter@example.com', to: ['Ana Silva'], cc: [], when: '13:58', segments: [], attachments: [], mine: true },
    ],
  }]);
  assert.strictEqual(w.asked, 1);
  assert.strictEqual(t.thread.subject, 'Nightly job failed');
  assert.deepStrictEqual(t.thread.messages.map((m) => m.id), ['m1', 'm2']);
  assert.strictEqual(t.thread.conversationId, 'conv-1');
});

test('an older day shows its date with the time', async () => {
  const w = make();
  w.mail.threads['conv-1'] = [msg('m1', { receivedDateTime: iso(new Date(2026, 11, 3, 9, 5).getTime()) })];
  w.threads.open('conv-1');
  await ready(w.panels()[0]);
  assert.strictEqual(lastThread(w.panels()[0]).messages[0].when, 'Dec 3, 09:05');
});

test("Open in Outlook opens the newest message's webLink; Clear shows while the thread counts", async () => {
  const w = make();
  w.store.put(counting('m1'));
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2')];
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  assert.strictEqual(lastThread(panel).counting, true);
  panel.webview._receive({ type: 'openOutlook' });
  await settle();
  assert.deepStrictEqual(ui.opened, ['https://example.com/m/m2']);
  // Clear: the store's record is cleared, the tab says it no longer counts, and the list is told
  panel.webview._receive({ type: 'clear' });
  await settle();
  assert.deepStrictEqual(w.store.emails().map((r) => r.state), ['cleared']);
  assert.strictEqual(lastThread(panel).counting, false);
  assert.strictEqual(w.cleared, 1);
  assert.strictEqual(w.mail.calls, 1, 'clearing does not read the thread again');
  // a thread that does not count has no Clear
  w.threads.closeAll();
  w.threads.open('conv-1');
  await ready(w.panels()[1]);
  assert.strictEqual(lastThread(w.panels()[1]).counting, false);
});

test('a clear made elsewhere reaches the tab through recount', async () => {
  const w = make();
  w.store.put(counting('m1'));
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  w.threads.recount();
  assert.strictEqual(panel.webview.posted.length, 1, 'nothing changed, nothing posted');
  w.store.clear('conv-1');
  w.threads.recount();
  assert.strictEqual(lastThread(panel).counting, false);
  assert.strictEqual(panel.webview.posted.length, 2);
});

// ---- the switch of "email to you from a person" (note 613)
const at = (id, ago, over) => ({ ...counting(id), receivedDateTime: iso(T0 - ago * MIN), ...over });
const statesOf = (w) => Object.fromEntries(w.store.emails().map((r) => [r.id, r.state]));
/** A tab of conv-1 with `records` in the folder; its panel. */
async function tabOf(w, records, conv = 'conv-1') {
  for (const r of records) w.store.put(r);
  w.mail.threads[conv] = records.filter((r) => r.conversationId === conv).map((r) => msg(r.id, { conversationId: conv }));
  w.threads.open(conv);
  const panel = w.panels().at(-1);
  await ready(panel);
  return panel;
}

test('the tab offers Clear only while its row shows', async () => {
  let on = false;
  const w = make({ toYouOn: () => on });
  const panel = await tabOf(w, [at('other', 30)]);
  assert.strictEqual(lastThread(panel).counting, false);
  on = true; w.threads.recount();
  assert.strictEqual(lastThread(panel).counting, true);
  on = false; w.threads.recount();
  assert.strictEqual(lastThread(panel).counting, false);
  const ruled = make({ toYouOn: () => false });
  assert.strictEqual(lastThread(await tabOf(ruled, [at('c1', 30, { rule: 'r1' }), at('later', 20)])).counting, true);
});

test('the tab offers no Clear once the model let its thread go, with the filter on; with none handed in, it does', async () => {
  const fyi = at('shown', 30, { verdict: { asks: false, kind: 'fyi', for: iso(T0 - 30 * MIN), at: iso(T0) } });
  let on = false;
  const w = make({ foldOn: () => on });
  const panel = await tabOf(w, [fyi]);
  const offered = [lastThread(panel).counting];
  for (const now of [true, false]) { on = now; w.threads.recount(); offered.push(lastThread(panel).counting); }
  assert.deepStrictEqual(offered, [true, false, true]);
  assert.strictEqual(lastThread(await tabOf(make(), [fyi])).counting, true, 'none handed in');
});

test('Clear in the tab goes as far as the row', async () => {
  // another thread's row is the newest of all: the tab's own row is what is cleared through
  const records = () => [at('zz', 1, { conversationId: 'conv-9', rule: 'r9' }), at('before', 40), at('own', 30, { rule: 'r1' }), at('later', 20)];
  for (const [on, later] of [[false, 'counting'], [true, 'cleared']]) {
    const w = make({ toYouOn: () => on });
    const panel = await tabOf(w, records());
    panel.webview._receive({ type: 'clear' });
    await settle();
    assert.deepStrictEqual(statesOf(w), { zz: 'counting', before: 'cleared', own: 'cleared', later }, `the switch: ${on}`);
    assert.strictEqual(lastThread(panel).counting, false);
  }
});

test('Clear in the tab when its row has just gone with the switch: as far as the row there would be with it on', async () => {
  let on = true;
  const w = make({ toYouOn: () => on });
  const panel = await tabOf(w, [at('zz', 1, { conversationId: 'conv-9' }), at('before', 40), at('shown', 30)]);
  assert.strictEqual(lastThread(panel).counting, true);
  on = false;   // the click comes before the tab is told
  panel.webview._receive({ type: 'clear' });
  await settle();
  assert.deepStrictEqual(statesOf(w), { zz: 'counting', before: 'cleared', shown: 'cleared' });
});

test("a thread's tab in a window whose folder isn't there yet is drawn, with no Clear", async () => {
  const w = make({ folder: () => null });
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  w.threads.recount();
  await settle();
  const view = lastThread(panel);
  assert.deepStrictEqual([view && view.messages.map((m) => m.id), view && view.counting, w.logs], [['m1'], false, []]);
});

test('Clear in a tab whose thread was cleared elsewhere changes no record, and the ✓ goes', async () => {
  const w = make();
  const panel = await tabOf(w, [at('shown', 30)]);
  w.store.clear('conv-1');   // another window: this tab isn't told yet
  assert.strictEqual(lastThread(panel).counting, true);
  const before = JSON.stringify(w.store.emails());
  panel.webview._receive({ type: 'clear' });
  await settle();
  assert.deepStrictEqual([lastThread(panel).counting, JSON.stringify(w.store.emails())], [false, before]);
});

test('only https links open, and only through the editor', async () => {
  const w = make();
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  for (const url of ['javascript:alert(1)', 'http://example.com/a', 'file:///etc/passwd', 'command:workbench.action.reloadWindow', 'mailto:a@example.com', '', undefined, 42]) {
    panel.webview._receive({ type: 'openLink', url });
  }
  await settle();
  assert.deepStrictEqual(ui.opened, []);
  panel.webview._receive({ type: 'openLink', url: 'https://filter.example.com/?u=1' });
  await settle();
  assert.deepStrictEqual(ui.opened, ['https://filter.example.com/?u=1']);
});

test("the page's word that an email shows as text, its layout or its build too costly, is logged by its reason; one the host doesn't know isn't", async () => {
  const w = make();
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  for (const why of ['rtl', 'boxes', 'painted', 'inline', 'inline-blocks', 'isolates', 'underlines', 'quotes', 'numbers', 'small-caps',
    'words', 'build', 'breaks', 'constructor', 'evil\nline', 42, undefined]) {
    panel.webview._receive({ type: 'asText', why });
  }
  await settle();
  assert.deepStrictEqual(w.logs.filter((l) => /lay out|to build/.test(l)), [
    'An email would take too long to lay out as written (its right-to-left lines): it shows as text',
    'An email would take too long to lay out as written (its boxes): it shows as text',
    'An email would take too long to lay out as written (its rounded or see-through boxes): it shows as text',
    'An email would take too long to lay out as written (its nested inline elements): it shows as text',
    'An email would take too long to lay out as written (its nested inline-blocks): it shows as text',
    'An email would take too long to lay out as written (its words set apart for their direction): it shows as text',
    'An email would take too long to lay out as written (its underlined or struck-through words): it shows as text',
    'An email would take too long to lay out as written (its quotations): it shows as text',
    'An email would take too long to lay out as written (its numbered list items): it shows as text',
    'An email would take too long to lay out as written (its small capitals): it shows as text',
    'An email would take too long to lay out as written (its words): it shows as text',
    'An email would take the page too long to build as written: it shows as text',
  ]);
});

test("a link, and Open in Outlook, open just as the email has them: an address inside one isn't encoded again",
  async () => {
    // Outlook's Safe Links writes each link in an email as an address inside its own, encoded once; Outlook's own
    // link to an email has a + and a / in its id, encoded
    const safe = 'https://nam12.safelinks.protection.outlook.com/?url=https%3A%2F%2Fforms.example.com%2FPages%2F'
      + 'Response.aspx%3Fid%3DabcDEF&data=05%7C02%7Cben.carter%40example.com%7Cxyz&sdata=abc%2Bd%3D&reserved=0';
    const outlook = 'https://outlook.office365.com/owa/?ItemID=AAkALg%2BAAA%2FEWg0%3D&exvsurl=1'
      + '&viewmodel=ReadMessageItem';
    const w = make();
    w.mail.threads['conv-1'] = [msg('m1', { webLink: outlook })];
    w.threads.open('conv-1');
    const panel = w.panels()[0];
    await ready(panel);
    panel.webview._receive({ type: 'openLink', url: safe });
    panel.webview._receive({ type: 'openOutlook' });
    await settle();
    assert.deepStrictEqual(ui.opened, [safe, outlook]);
  });

test('Open in Outlook opens nothing when the webLink is not https', async () => {
  const w = make();
  w.mail.threads['conv-1'] = [msg('m1', { webLink: 'http://example.com/m/1' })];
  w.threads.open('conv-1');
  await ready(w.panels()[0]);
  w.panels()[0].webview._receive({ type: 'openOutlook' });
  await settle();
  assert.deepStrictEqual(ui.opened, []);
});

test('a restored tab reads its thread again', async () => {
  const w = make();
  const panel = vscode.window.createWebviewPanel('pigeon.thread', 'Nightly job failed', 1, {});
  w.threads.restore(panel, { conversationId: 'conv-1', account: 'u1' });   // saved under the account the folder keeps
  assert.ok(panel.webview.html.includes('thread.js'), 'the page is set');
  await ready(panel);
  assert.strictEqual(w.mail.calls, 1);
  assert.strictEqual(lastThread(panel).messages.length, 1);
  assert.strictEqual(read(panel.title), 'Email', 'restore resets the label (VS Code brought it back with its old subject) to the kind');
  // a tab with no memory, or none of a thread, or with no draft and for a thread that is open already, is closed
  for (const held of [undefined, { account: 'u1' }, { conversationId: '', account: 'u1' }, { conversationId: 7, account: 'u1' }]) {
    const blank = vscode.window.createWebviewPanel('pigeon.thread', 'x', 1, {});
    w.threads.restore(blank, held);
    assert.strictEqual(blank.disposed, true, JSON.stringify(held));
  }
  const twin = vscode.window.createWebviewPanel('pigeon.thread', 'x', 1, {});
  w.threads.restore(twin, { conversationId: 'conv-1', account: 'u1' });
  assert.strictEqual(twin.disposed, true);
  assert.strictEqual(panel.disposed, false);
});

test("a tab VS Code brings back keeps its own title, though the first is free; an older version's, one for all its tabs, isn't its own", () => {
  const next = TITLE + '\u2064';
  // the last: another opened as Email started, before VS Code had told of the tabs, and took the title
  for (const [label, title, opened] of [[next, next], ['Email', TITLE], [TITLE, next, 'conv-2']]) {
    ui.resetTabs();
    const w = make();
    if (opened) w.threads.open(opened);
    ui.openTab({ label, viewType: 'pigeon.thread' });   // that tab, as VS Code tells of it
    const panel = vscode.window.createWebviewPanel('pigeon.thread', label, 1, {});
    w.threads.restore(panel, { conversationId: 'conv-1', account: 'u1' });
    assert.deepStrictEqual([panel.title, w.saved.entries().find((e) => e.id === 'conv-1').title], [title, title]);
    assert.ok(panel.webview.html.includes(`<body data-kind="pigeon.thread" data-tab="${title}"`), 'and its page writes down under it');
  }
  ui.resetTabs();
});

/** A tab VS Code brings back whose page kept `kept`, and in the store, with `record`, that reply's record (T0 its start);
 *  null: there is no store yet, as before the window has its sign-in. */
function back(kept, record) {
  const w = make(), panel = vscode.window.createWebviewPanel('pigeon.thread', 'Email', 1, {});
  if (record) w.store.update('conv-1', () => ({ conversationId: 'conv-1', text: 'On it', all: true, answering: 'm1', attempt: 1, startedAt: T0, triedAt: T0, ...record }));
  if (record === null) w.threads.store = () => null;
  w.threads.restore(panel, { conversationId: 'conv-1', all: true, account: 'u1', ...kept });
  assert.deepStrictEqual([panel.disposed, w.logs], [false, []]);
  return { w, panel };
}
const SENT = { draft: 'On it', out: { pendingId: 'p1', text: 'On it', at: T0 } };   // Send was pressed

// a reply on its way is on record, and comes back when the thread is opened again; its page tells of no draft either
test('a restored tab whose reply was on its way, or with only blanks typed, has no draft to keep: it goes as another opens', () => {
  for (const [kept, record] of [[SENT, { pendingId: 'p1' }], [{ draft: ' \n' }]]) {
    const { w, panel } = back(kept, record);
    w.threads.open('conv-2');
    assert.strictEqual(panel.disposed, true, JSON.stringify(kept));
  }
});

// nobody hears a Send pressed in the page left in its tab as the extensions restarted: its text is in that page alone
test("a restored tab whose Send isn't on record has its text to keep, until its page has the answer", () => {
  for (const record of [undefined, null, { pendingId: 'p0', text: 'Another reply' }]) {
    const { w, panel } = back(SENT, record);
    assert.notStrictEqual(panel.title, TITLE, 'its label tells, for after a reload');
    w.threads.open('conv-2');
    assert.strictEqual(panel.disposed, false, 'it stays as another opens');
    panel.webview._receive({ type: 'dirty', on: false });   // the thread has that reply
    assert.strictEqual(panel.title, TITLE);
    w.threads.open('conv-3');
    assert.strictEqual(panel.disposed, true);
  }
});

test("a restored tab whose Send isn't on record takes the place of the one its thread was opened in again", () => {
  const w = make(), { panel } = w.threads.open('conv-1');
  const left = vscode.window.createWebviewPanel('pigeon.thread', 'Email', 1, {});
  assert.strictEqual(w.threads.restore(left, { conversationId: 'conv-1', all: true, account: 'u1', ...SENT }), true);
  assert.deepStrictEqual([panel.disposed, left.disposed], [true, false]);
});

test('the page is set with a nonce policy that allows no remote content: a picture is the webview\'s, or data the host gives', () => {
  const w = make();
  w.threads.open('conv-1');
  const html = w.panels()[0].webview.html;
  const nonce = /script-src 'nonce-([^']+)'/.exec(html)[1];
  assert.ok(html.includes("default-src 'none'; style-src vscode-resource:; img-src vscode-resource: data:; script-src 'nonce-" + nonce + "';"));
  // the email's cleaner and what keeps the page's words, then the page, each with the nonce; the email box's stylesheet on
  // the body for the page, named and as its text, which the page makes the box's stylesheet of, there before the box is
  // laid out (note 320)
  const scripts = [...html.matchAll(/<script nonce="([^"]+)" src="([^"]+)"><\/script>/g)].map((s) => [s[1], s[2].replace(/.*\//, '')]);
  assert.deepStrictEqual(scripts, [[nonce, 'emailHtml.js'], [nonce, 'keptPage.js'], [nonce, 'thread.js']]);
  const body = /<body data-kind="pigeon\.thread" data-tab="Email\u2064" data-here="[^"]+" data-email-css="[^"]*\/emailHtml\.css" data-email-style="([^"]*)">/.exec(html);
  assert.ok(body, html);
  const text = body[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
  assert.strictEqual(text, fs.readFileSync(path.join(__dirname, '..', 'media', 'emailHtml.css'), 'utf8'));
  assert.ok(text.includes('"Segoe UI"') && body[1].includes('&quot;Segoe UI&quot;'), 'its quotes kept in the attribute');
  assert.ok(!/https?:\/\/[^"']*"/.test(html.replace(/<script[^>]*>|<link[^>]*>/g, '')), 'no remote address in the page');
});

test("the pages of a workspace have a word of its own, the same each time Email starts there, and in no other workspace", () => {
  const here = (state) => { const w = make({ state }); w.threads.open('conv-1'); return /<body [^>]*data-here="([^"]*)"/.exec(w.panels()[0].webview.html)[1]; };
  const state = memento(), first = here(state);
  assert.deepStrictEqual([here(state) === first, here(memento()) === first], [true, false]);
  assert.ok(createSavedTabs({ key: 'pigeon.openTabs.v1', viewType: 'pigeon.thread' }).here, 'and with nowhere to keep it, one for this time');
});

test('the page runs the Jira link rules (jiraLinks.js, note 411) under its nonce, before its own scripts', () => {
  const w = make();
  w.threads.open('conv-1');
  const html = w.panels()[0].webview.html;
  const nonce = /script-src 'nonce-([^']+)'/.exec(html)[1];
  const at = html.indexOf(`<script nonce="${nonce}">${fs.readFileSync(path.join(__dirname, '..', 'src', 'jiraLinks.js'), 'utf8')}</script>`);
  assert.ok(at >= 0, 'the rules are in the page, whole, under its nonce');
  assert.ok(at < html.indexOf(`<script nonce="${nonce}" src=`), 'before the page\'s own scripts');
  assert.ok(html.includes(`<script nonce="${nonce}">${fs.readFileSync(path.join(__dirname, '..', 'src', 'chatIcon.js'), 'utf8')}</script>`), 'and the button\'s icon (chatIcon.js, note 224)');
});

// ---- after the extensions restart (note 320): a tab left with a page nobody hears (the shared tests, below, have the stories)
test("the first page of a tab on its way to a left one's place runs its own script alone, and loads nothing else", () => {
  const w = make();
  w.threads.items.bringBack({ title: '"Email" <\u2064&', viewColumn: 1, entry: null, there: () => true, close() {}, again() {} });
  const [{ webview: { html }, options }] = w.panels();
  const nonce = /script-src 'nonce-([^']+)'/.exec(html)[1];
  assert.ok(html.includes(`content="default-src 'none'; script-src 'nonce-${nonce}';"`));
  assert.deepStrictEqual([...html.matchAll(/<script nonce="([^"]+)" src="([^"]+)"><\/script>/g)].map((s) => [s[1], s[2].replace(/.*\//, '')]), [[nonce, 'keptPage.js']]);
  assert.ok(html.includes('<body data-kind="pigeon.thread" data-was="&quot;Email&quot; &lt;\u2064&amp;">'), 'the left one\'s title, as an attribute');
  assert.deepStrictEqual([options.enableScripts, options.retainContextWhenHidden, options.localResourceRoots.map((u) => u.fsPath)], [true, true, [path.join(__dirname, '..', 'media')]]);
});

test("the tabs on their way to left ones' places go as Email stops or is switched off, or its mailbox is no longer here", () => {
  for (const how of ['dispose', 'closeAll', 'dropAll']) {
    const w = make(), { items } = w.threads, left = { title: 'Email', viewColumn: 1, entry: null, there: () => true, close() {}, again() {} };
    const titles = [items.bringBack(left), items.bringBack(left)];
    assert.deepStrictEqual([items.openTitles(), new Set(titles).size], [titles, 2], 'each with a title of its own');
    w.threads[how]();
    assert.deepStrictEqual([w.panels().map((p) => p.disposed), items.openTitles()], [[true, true], []], how);
  }
});

/** The tabs taken for left ones once the wait is over, with those labelled `labels` each in front of a column and with no
 *  page, and the threads the saved list has under `titles`; `happens(saved)` before that. */
async function takenForLeft({ labels = ['Email'], titles = [], happens = () => {} } = {}) {
  ui.resetTabs(); for (const label of labels) Object.assign(ui.openTab({ label, viewType: 'pigeon.thread' }), { isActive: true });
  const state = memento(), taken = [];
  state.update('pigeon.openTabs.v1', titles.map((title, i) => ({ id: `conv-${i + 1}`, data: { conversationId: `conv-${i + 1}` }, title, paneled: true })));
  const saved = createSavedTabs({ state, key: 'pigeon.openTabs.v1', viewType: 'pigeon.thread', tabGroups: vscode.window.tabGroups, handOverMs: 1 });
  saved.restore({ isOpen: () => false, open() {}, openTitles: () => [], back: ({ title, entry }) => { taken.push({ title, id: entry && entry.id }); return 'Email\u2064'; } });
  happens(saved); await settleTimers();
  saved.dispose(); ui.resetTabs();
  return taken;
}

test('a tab in front with no page is taken for a left one once the wait is over, unless Email stops by then or its mailbox is no longer here', async () => {
  const labels = ['Email', TITLE];
  assert.strictEqual((await takenForLeft({ labels })).length, 2);
  assert.deepStrictEqual(await takenForLeft({ labels, happens: (saved) => saved.dispose() }), []);
  assert.deepStrictEqual(await takenForLeft({ labels, happens: (saved) => saved.forgetAll() }), [], 'the tabs close');
});

test('a saved tab with none in the editor is opened again once the wait is over, though another has its title by then', async () => {
  ui.resetTabs(); ui.openTab({ label: TITLE, viewType: 'pigeon.thread' });   // the other
  const state = memento(), opened = [];
  state.update('pigeon.openTabs.v1', [{ id: 'conv-1', data: { conversationId: 'conv-1' }, title: TITLE, paneled: true }]);
  const saved = createSavedTabs({ state, key: 'pigeon.openTabs.v1', viewType: 'pigeon.thread', tabGroups: vscode.window.tabGroups, graceMs: 1 });
  saved.restore({ isOpen: () => false, open: (e) => { opened.push(e.id); }, openTitles: () => [TITLE], back: () => null });
  await settleTimers();
  assert.deepStrictEqual(opened, ['conv-1']);
  saved.dispose(); ui.resetTabs();
});

test("a left tab's thread is the one the saved list has under its title, and isn't known when none is, or two are", async () => {
  const under = async (...titles) => (await takenForLeft({ titles })).map((left) => left.id);
  assert.deepStrictEqual(await under('Email\u2064', 'Email'), ['conv-2']);
  assert.deepStrictEqual(await under('Email\u2064'), [null]);
  assert.deepStrictEqual(await under('Email', 'Email'), [null], 'a version before gave all tabs one title');
});

// ---- as it's written (note 320): an email's HTML, and its pictures
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const PNG_URI = 'data:image/png;base64,' + PNG.toString('base64');
/** An email's HTML as a view carries it: the tree and key htmlTree makes of it ({} for an email that shows as text). */
const written = (html) => { const t = treeOf(html); return { tree: t.tree, key: t.key }; };
const asWritten = (...htmls) => htmls.map((h) => (h === undefined ? {} : written(h)));
/** What a posted view's email carries of its HTML: its tree and key, or {} when it shows as text. */
const carried = (m) => (m.tree === undefined && m.key === undefined ? {} : { tree: m.tree, key: m.key });

test("an email's HTML rides with its view as the tree the page builds it from, but a junk email's, or one over a megabyte", async () => {
  const w = make();
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2', { folder: 'junk' }), msg('m3'), msg('m4')];
  w.mail.html['conv-1'] = { m1: '<p>Hi</p>', m2: '<p>Win <a href="https://x.example">now</a></p>', m3: '<p>' + 'x'.repeat(1024 * 1024) + '</p>' };
  w.threads.open('conv-1');
  await ready(w.panels()[0]);
  const v = lastThread(w.panels()[0]).messages;
  assert.deepStrictEqual(v.map(carried), asWritten('<p>Hi</p>', undefined, undefined, undefined));
  assert.ok(!v.some((m) => 'html' in m), 'its HTML stays with the host: the page never parses an email');
  assert.deepStrictEqual(v[0].segments, ['The job failed.'], 'its text rides too, for when the HTML has nothing to show');
  assert.strictEqual(v[1].mark, 'Junk');
});

test("an email whose HTML is too big to show as written shows as text, gone through once, and the log says why; its pictures aren't read", async () => {
  const w = make();
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2')];
  // 60,001 line breaks (240 KB): more elements than the page is given (htmlTree's LIMITS)
  const big = '<br>'.repeat(60001) + '<img src="cid:ana@teams">';
  w.mail.html['conv-1'] = { m1: big, m2: '<p>Hi</p><img src="cid:ana@teams">' };
  w.mail.pictures = { m1: [{ contentId: 'ana@teams', bytes: PNG }], m2: [{ contentId: 'ana@teams', bytes: PNG }] };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten(undefined, '<p>Hi</p><img src="cid:ana@teams">'));
  panel.webview._receive({ type: 'pictures', id: 'm1' }); await settle();
  assert.deepStrictEqual(panel.webview.posted.filter((m) => m.type === 'pictures'), [{ type: 'pictures', id: 'm1', pictures: {} }]);
  assert.deepStrictEqual(w.mail.wanted, [], 'none of its pictures is read');
  const said = () => w.logs.filter((l) => /HTML/.test(l));
  assert.deepStrictEqual(said(), ["An email's HTML is too big to show as written (elements): it shows as text"]);
  await w.threads.refresh();
  assert.strictEqual(said().length, 1, 'gone through once');
});

test("an email's tree is made in Email's own worker in Agentic Works", async () => {
  const w = make({ worker: true });
  w.mail.threads['conv-1'] = [msg('m1')];
  w.mail.html['conv-1'] = { m1: '<p>Hi</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  for (let i = 0; i < 500 && !lastThread(panel); i++) await new Promise((r) => setTimeout(r, 10));
  assert.deepStrictEqual(carried(lastThread(panel).messages[0]), written('<p>Hi</p>'));
  w.threads.dispose();
});

test("Email stopping stops Email's own worker in Agentic Works: a tree asked of it isn't made", async () => {
  const w = make({ worker: true });
  const asked = htmlTreeOf('<p>x</p>');   // asked of Email's own worker, as Threads' trees are
  w.threads.dispose();
  assert.strictEqual((await asked).over, 'failed');
  assert.strictEqual((await htmlTreeOf('<p>x</p>')).over, null, 'one asked for after is made');
});

// A worker whose thread an email holds as long as it asks, in one step (heldTreeWorker.js), as parse5 7 held it a second
// or more on one tag with 30,000 attributes
const heldWorker = treeWorker(path.join(__dirname, 'heldTreeWorker.js'));

test("an email's tree is made off the host's thread: the host goes on with its other work meanwhile", async () => {
  const w = make({ worker: heldWorker });
  w.mail.threads['conv-1'] = [msg('m1')];
  w.mail.html['conv-1'] = { m1: '<!--hold 1000--><p>Hi</p>' };   // a second's work, in one step
  let ticks = 0;
  const timer = setInterval(() => ticks++, 10);
  const t = performance.now();
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  for (let i = 0; i < 500 && !lastThread(panel); i++) await new Promise((r) => setTimeout(r, 10));
  const ms = performance.now() - t;
  clearInterval(timer);
  assert.ok(lastThread(panel), 'the thread is shown');
  assert.ok(ms > 300, `gone through for ${ms} ms`);
  assert.ok(ticks >= ms / 10 / 3, `the host's timers ran ${ticks} times in ${ms} ms`);
  w.threads.dispose();
});

test("Email stopping stops the tree being made in the worker: the email shows as text, and the log says so", async () => {
  const w = make({ worker: heldWorker });
  w.mail.threads['conv-1'] = [msg('m1')];
  w.mail.html['conv-1'] = { m1: '<!--hold 5000--><p>Hi</p>' };   // past its deadline, in one step
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);   // its tree has been asked of the worker
  const t = performance.now();
  w.threads.dispose();
  for (let i = 0; i < 100 && !lastThread(panel); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(performance.now() - t < 500, 'stopped, not gone through to its end');
  assert.deepStrictEqual(w.logs.filter((l) => /HTML/.test(l)), ["An email's HTML couldn't be gone through: it shows as text"]);
  assert.deepStrictEqual(carried(lastThread(panel).messages[0]), {});
});

test("an email's HTML that couldn't be gone through shows as text, and the log says so", async () => {
  const w = make({ htmlTree: () => ({ tree: null, over: 'failed' }) });
  w.mail.threads['conv-1'] = [msg('m1')];
  w.mail.html['conv-1'] = { m1: '<p>Hi</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  assert.deepStrictEqual(carried(lastThread(panel).messages[0]), {});
  assert.deepStrictEqual(w.logs.filter((l) => /HTML/.test(l)), ["An email's HTML couldn't be gone through: it shows as text"]);
});

test("an email whose tree took too long to make shows as text, and the log says so; it isn't gone through again", async () => {
  let asked = 0;
  const w = make({ htmlTree: () => { asked++; return { tree: null, over: 'time' }; } });
  w.mail.threads['conv-1'] = [msg('m1')];
  w.mail.html['conv-1'] = { m1: '<p>Hi</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  assert.deepStrictEqual(carried(lastThread(panel).messages[0]), {});
  assert.deepStrictEqual(w.logs.filter((l) => /HTML/.test(l)), ["An email's HTML took too long to go through (over 2 s): it shows as text"]);
  await w.threads.refresh();
  assert.strictEqual(asked, 1);
});

test("an email's HTML of a megabyte to the character rides with its view; one character more and it shows as text", async () => {
  const w = make();
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2')];
  const html = (n) => '<p>' + 'x'.repeat(n - 7) + '</p>';   // n characters long
  w.mail.html['conv-1'] = { m1: html(1024 * 1024), m2: html(1024 * 1024 + 1) };
  w.threads.open('conv-1');
  await ready(w.panels()[0]);
  assert.deepStrictEqual(lastThread(w.panels()[0]).messages.map(carried), asWritten(html(1024 * 1024), undefined));
});

test("a thread's HTML is read again only for an email it hasn't read, or another sign-in; a failed read leaves text", async () => {
  const w = make();
  w.mail.html['conv-1'] = { m1: '<p>Hi</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  await w.threads.refresh();
  assert.strictEqual(w.mail.htmlCalls, 1, 'nothing new: not read again');
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2')];
  w.mail.html['conv-1'] = { m1: '<p>Hi</p>', m2: '<p>New</p>' };
  await w.threads.refresh();
  assert.strictEqual(w.mail.htmlCalls, 2);
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten('<p>Hi</p>', '<p>New</p>'));
  w.signIn = { ...w.signIn };   // another sign-in
  await w.threads.refresh();
  assert.strictEqual(w.mail.htmlCalls, 3);
  w.mail.htmlFail = Object.assign(new Error('Too many requests'), { name: 'GraphError', status: 429 });
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2'), msg('m3')];
  await w.threads.refresh();
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten('<p>Hi</p>', '<p>New</p>', undefined), 'what it read stays; the rest is text');
  assert.ok(w.logs.some((l) => l === "Reading a thread's HTML failed: GraphError 429: Too many requests"), w.logs.join('\n'));
});

test("a new email: only the HTML of the emails new since the last read is asked for, and what was read before stays", async () => {
  const w = make();
  w.mail.html['conv-1'] = { m1: '<p>Hi</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2'), msg('m3')];
  w.mail.html['conv-1'] = { m1: '<p>Hi</p>', m2: '<p>New</p>' };   // m3 is text
  await w.threads.refresh();
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten('<p>Hi</p>', '<p>New</p>', undefined));
  w.mail.threads['conv-1'] = [msg('m2'), msg('m3'), msg('m4')];   // m1 gone from the thread
  w.mail.html['conv-1'] = { m1: '<p>Hi</p>', m2: '<p>New</p>', m4: '<p>Newer</p>' };
  await w.threads.refresh();
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten('<p>New</p>', undefined, '<p>Newer</p>'));
  assert.deepStrictEqual([...w.threads.tabs.get('conv-1').html.byId.keys()].sort(), ['m2', 'm4'], 'what left the thread is let go');
  w.signIn = { ...w.signIn };   // another sign-in: all read again
  await w.threads.refresh();
  assert.deepStrictEqual(w.mail.htmlWants, [null, ['m2', 'm3'], ['m4'], null]);
});

test("a read overtaken by a newer one keeps none of its HTML: an email only the newer read saw still has its pictures", async () => {
  const w = make({ fetchWeb: async () => new Response(PNG, { status: 200 }) });
  w.mail.html['conv-1'] = { m1: '<p>Hi</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  // m2 comes, and the read that sees it is slow to read its HTML; then m3 comes, and the next read ends first
  const slow = deferred();
  const htmlOf = w.mail.htmlOf;
  w.mail.htmlOf = async (id, o) => { const r = await htmlOf(id, o); if (o.want && !o.want.has('m3')) await slow.p; return r; };
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2')];
  w.mail.html['conv-1'] = { m1: '<p>Hi</p>', m2: '<p>Two</p>' };
  const older = w.threads.refresh();
  await settle();
  const three = '<img src="cid:ana@teams"><img src="https://p.example/a.png">';
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2'), msg('m3')];
  w.mail.html['conv-1'] = { m1: '<p>Hi</p>', m2: '<p>Two</p>', m3: three };
  w.mail.pictures = { m3: [{ contentId: 'ana@teams', bytes: PNG }] };
  await w.threads.refresh();
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten('<p>Hi</p>', '<p>Two</p>', three));
  slow.resolve();
  await older;
  panel.webview._receive({ type: 'pictures', id: 'm3' }); await settle();
  panel.webview._receive({ type: 'webPicture', id: 'm3', url: 'https://p.example/a.png' }); await settle(); await settle();
  assert.deepStrictEqual(panel.webview.posted.filter((m) => m.type === 'pictures' || m.type === 'webPicture'), [
    { type: 'pictures', id: 'm3', pictures: { 'ana@teams': PNG_URI } },
    { type: 'webPicture', id: 'm3', url: 'https://p.example/a.png', src: PNG_URI },
  ]);
});

test("an email's tree is made once: a read given its HTML again, with a new email's, doesn't make it again", async () => {
  const made = [];
  const w = make({ htmlTree: (h) => { made.push(h); return treeOf(h); } });
  // the mailbox gives the HTML of every email on the pages it reads, not only of those asked for (mail.js)
  w.mail.htmlOf = async (id) => new Map(Object.entries(w.mail.html[id] || {}));
  w.mail.html['conv-1'] = { m1: '<p>Hi</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2')];
  w.mail.html['conv-1'] = { m1: '<p>Hi</p>', m2: '<p>New</p>' };
  await w.threads.refresh();
  assert.deepStrictEqual(made, ['<p>Hi</p>', '<p>New</p>']);
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten('<p>Hi</p>', '<p>New</p>'));
});

test("a read whose tab has closed makes no more trees: they would keep the trees of a thread opened after it waiting", async () => {
  const asked = [];
  const held = deferred();
  const w = make({ htmlTree: async (h) => { asked.push(h); await held.p; return treeOf(h); } });
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2'), msg('m3')];
  w.mail.html['conv-1'] = { m1: '<p>1</p>', m2: '<p>2</p>', m3: '<p>3</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  assert.deepStrictEqual(asked, ['<p>3</p>'], 'newest first, one after another');
  panel.dispose();
  held.resolve();
  await settle();
  assert.deepStrictEqual(asked, ['<p>3</p>'], 'none once its tab has closed');
});

/** A stand-in for the worker's tree that ends only when its read goes stale, as the worker's does (htmlTreeWorker). */
const untilStale = (o) => new Promise((r) => o.signal.addEventListener('abort', () => r({ tree: null, over: 'stale' })));

test("a read another overtakes, or whose tab closes, stops the tree it's making: one made for nothing would keep the next read's waiting", async () => {
  // an open overtaken 0.3 s in by a refresh showed at 4 s: the refresh's tree waited for the open's (the seventh review)
  const signals = [];
  const w = make({ htmlTree: (h, o) => { signals.push(o.signal); return untilStale(o); } });
  w.mail.threads['conv-1'] = [msg('m1')];
  w.mail.html['conv-1'] = { m1: '<p>1</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  assert.deepStrictEqual(signals.map((s) => s.aborted), [false]);
  const refreshing = w.threads.refresh();
  assert.strictEqual(signals[0].aborted, true, "the open's tree is stopped as the refresh's read begins");
  await settle();
  assert.deepStrictEqual(signals.map((s) => s.aborted), [true, false], "the refresh's read asks for it again");
  panel.dispose();
  assert.deepStrictEqual(signals.map((s) => s.aborted), [true, true], 'and its tree is stopped as its tab closes');
  await refreshing;
  assert.deepStrictEqual(w.logs.filter((l) => /HTML/.test(l)), [], 'a stale read says nothing of its trees');
  assert.strictEqual(lastThread(panel), undefined);
});

test("a read that overtakes one going through the tab's HTML keeps its time: the tab shows by when that one would have", async () => {
  let now = 0, slow = true;
  const deadlines = [];
  // the open's tree is being made till its read is overtaken; each after it is stopped at its deadline, while slow
  const w = make({ readClock: () => now, htmlTree: (h, o) => {
    deadlines.push(Math.round(o.deadline));
    if (deadlines.length === 1) return untilStale(o);
    if (!slow) return treeOf(h);
    now += o.deadline;
    return { tree: null, over: 'time' };
  } });
  w.mail.threads['conv-1'] = [msg('m1')];
  w.mail.html['conv-1'] = { m1: '<p>1</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  now = 300;
  await w.threads.refresh();
  // the open's read began at 0 s: the refresh's, begun at 0.3 s, has till 2 s, and its first tree what's left, 1.7 s
  assert.deepStrictEqual(deadlines, [2000, 1700]);
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten(undefined));
  assert.deepStrictEqual(w.logs.filter((l) => /HTML/.test(l)), ["Going through a thread's HTML took over 2 s: 1 email shows as text till the next read"]);
  // once the tab shows, a read has its own 2 s, even one begun before the last read's time would have run out
  slow = false;
  now = 5000;
  await w.threads.refresh();
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2')];
  w.mail.html['conv-1'] = { m1: '<p>1</p>', m2: '<p>2</p>' };
  now = 5500;
  await w.threads.refresh();
  assert.deepStrictEqual(deadlines, [2000, 1700, 2000, 2000]);
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten('<p>1</p>', '<p>2</p>'));
});

test("an email whose tree the worker says is late, its wait for other reads' trees taking its time, shows as text till the next read, which makes it", async () => {
  let late = true;
  const w = make({ htmlTree: (h) => (late ? { tree: null, over: 'late' } : treeOf(h)) });
  w.mail.threads['conv-1'] = [msg('m1')];
  w.mail.html['conv-1'] = { m1: '<p>1</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten(undefined));
  assert.deepStrictEqual(w.logs.filter((l) => /HTML/.test(l)), ["Going through a thread's HTML took over 2 s: 1 email shows as text till the next read"]);
  late = false;
  await w.threads.refresh();
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten('<p>1</p>'));
});

test("the trees a post gives the page come to 64 MiB of JSON at most, newest first: the older emails show as text, and the log says so", async () => {
  // VS Code makes a post's JSON on the host's thread, in time that grows with it, and throws past half a gigabyte: twenty
  // emails of titles of control characters held the host 1.6 s, and their tab never showed (the seventh review)
  const big = 40 * 1024 * 1024;
  const w = make({ htmlTree: (h) => ({ ...treeOf(h), size: h === '<p>small</p>' ? 100 : big }) });
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2'), msg('m3'), msg('m4'), msg('m5', { folder: 'junk' })];
  w.mail.html['conv-1'] = { m1: '<p>small</p>', m2: '<p>2</p>', m3: '<p>small</p>', m4: '<p>4</p>', m5: '<p>5</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  // a junk email's tree isn't sent, and counts for nothing; m4 and m3 come to 40 MiB and a little; m2 would take them
  // past 64 MiB, and the emails before it show as text too
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten(undefined, undefined, '<p>small</p>', '<p>4</p>', undefined));
  assert.deepStrictEqual(w.logs.filter((l) => /HTML/.test(l)), ["A thread's HTML is too much to send its tab at once: 2 emails show as text"]);
});

test("the trees a post gives the page are what the tab copies in about 0.2 s at most, counted by their arrays and strings as well as their characters, newest first: the older emails show as text, and the log says so", async () => {
  // the tab copies a post before its page reads it, in time that grows with the arrays and strings in it more than with
  // its characters: thirty reports of 12,000 rows, 27 MiB, held it 2.1 s (the re-review of the seventh review)
  const MANY = { '<p>4</p>': { arrays: 500000 }, '<p>3</p>': { strings: 3960000 }, '<p>2</p>': { size: 1000000 } };
  const w = make({ htmlTree: (h) => ({ ...treeOf(h), ...MANY[h] }) });
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2'), msg('m3'), msg('m4')];
  w.mail.html['conv-1'] = { m1: '<p>1</p>', m2: '<p>2</p>', m3: '<p>3</p>', m4: '<p>4</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  // m4's 500,000 arrays are 60 million characters' worth to copy, m3's 3,960,000 strings 67.3 million: with their
  // characters, under 128 million; m2's million characters take them past it, and the emails before it show as text
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten(undefined, undefined, '<p>3</p>', '<p>4</p>'));
  const said = () => w.logs.filter((l) => /HTML/.test(l));
  assert.deepStrictEqual(said(), ["A thread's HTML is too much to send its tab at once: 2 emails show as text"]);
  // the log says so once for the tab, while as many are left out (a check reads each open tab every two minutes)
  await w.threads.refresh();
  assert.strictEqual(said().length, 1);
  MANY['<p>5</p>'] = { arrays: 10000 };   // a newer email of 1.2 million: m3 is left out too
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2'), msg('m3'), msg('m4'), msg('m5')];
  w.mail.html['conv-1'].m5 = '<p>5</p>';
  await w.threads.refresh();
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten(undefined, undefined, undefined, '<p>4</p>', '<p>5</p>'));
  assert.deepStrictEqual(said().slice(1), ["A thread's HTML is too much to send its tab at once: 3 emails show as text"]);
});

test("each email's tree goes to its page once: a later post names it by its key alone, and a page loaded again is sent them all again", async () => {
  // a thread's trees in every post held the tab to copy them again at each read (the re-review of the seventh review)
  const w = make();
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2')];
  w.mail.html['conv-1'] = { m1: '<p>1</p>', m2: '<p>2</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  const sent = () => threadPosts(panel).at(-1).messages.map((m) => [m.id, m.tree !== undefined, m.key]);
  const key = (id) => written(w.mail.html['conv-1'][id]).key;
  assert.deepStrictEqual(sent(), [['m1', true, key('m1')], ['m2', true, key('m2')]]);
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2'), msg('m3')];
  w.mail.html['conv-1'] = { m1: '<p>1</p>', m2: '<p>2</p>', m3: '<p>3</p>' };
  await w.threads.refresh();
  assert.deepStrictEqual(sent(), [['m1', false, key('m1')], ['m2', false, key('m2')], ['m3', true, key('m3')]], 'only the new one goes');
  // a re-post (here, the thread's counting as the view had it changing) carries none again
  const posts = threadPosts(panel).length;
  w.threads.tabs.get('conv-1').view.counting = !w.threads.tabs.get('conv-1').view.counting;
  w.threads._showCounting();
  assert.strictEqual(threadPosts(panel).length, posts + 1);
  assert.deepStrictEqual(sent().map((s) => s[1]), [false, false, false]);
  // the page loads again (it has none of them): each goes again, once
  await ready(panel);
  assert.deepStrictEqual(sent().map((s) => s[1]), [true, true, true]);
  await w.threads.refresh();
  assert.deepStrictEqual(sent().map((s) => s[1]), [false, false, false]);
  // an email junked (no tree is given) and back is sent again: the page let it go
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2', { folder: 'junk' }), msg('m3')];
  await w.threads.refresh();
  assert.deepStrictEqual(sent().map((s) => s[1]), [false, false, false]);
  assert.strictEqual(threadPosts(panel).at(-1).messages[1].key, undefined);
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2'), msg('m3')];
  await w.threads.refresh();
  assert.deepStrictEqual(sent().map((s) => s[1]), [false, true, false]);
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten('<p>1</p>', '<p>2</p>', '<p>3</p>'));
  // another sign-in reads the HTML again: an email whose HTML changed (its key another) is sent again, the rest aren't
  w.signIn = { ...w.signIn };
  w.mail.html['conv-1'] = { m1: '<p>1</p>', m2: '<p>two</p>', m3: '<p>3</p>' };
  await w.threads.refresh();
  assert.deepStrictEqual(sent(), [['m1', false, key('m1')], ['m2', true, key('m2')], ['m3', false, key('m3')]]);
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten('<p>1</p>', '<p>two</p>', '<p>3</p>'));
});

test("a post the tab couldn't be sent leaves its trees unsent: the next post sends them", async () => {
  const w = make();
  w.mail.threads['conv-1'] = [msg('m1')];
  w.mail.html['conv-1'] = { m1: '<p>1</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  const post = panel.webview.postMessage;
  panel.webview.postMessage = () => Promise.reject(new Error('Could not post'));
  await ready(panel);
  await settle();
  panel.webview.postMessage = post;
  await w.threads.refresh();
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten('<p>1</p>'));
  assert.notStrictEqual(threadPosts(panel).at(-1).messages[0].tree, undefined);
});

test("a post the tab can't be sent is logged, whether it throws or fails later; one to a closed tab isn't", async () => {
  const w = make();
  w.mail.threads['conv-1'] = [msg('m1')];
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  panel.webview.postMessage = () => { throw new RangeError('Invalid string length'); };
  await ready(panel);
  panel.webview.postMessage = () => Promise.reject(new Error('Could not post'));
  await w.threads.refresh();
  await settle();
  const said = () => w.logs.filter((l) => /\(thread\)/.test(l));
  assert.deepStrictEqual(said(), [
    "Sending a thread's tab a message failed (thread): RangeError: Invalid string length",
    "Sending a thread's tab a message failed (thread): Error: Could not post",
  ]);
  const tab = w.threads.tabs.get('conv-1');
  panel.dispose();
  w.threads._post(tab, { type: 'thread' });
  await settle();
  assert.strictEqual(said().length, 2, 'a post racing its tab closing says nothing');
});

test("a read goes through its emails' HTML newest first for 2 s at most, each tree in what's left of them: those it didn't reach, or whose tree that cut short, show as text, and the next read goes through them", async () => {
  let now = 0;
  const deadlines = [];
  // each tree takes 0.8 s, and is stopped at its deadline
  const w = make({ readClock: () => now, htmlTree: (h, o) => {
    deadlines.push(o.deadline);
    now += Math.min(800, o.deadline);
    return o.deadline < 800 ? { tree: null, over: 'time' } : treeOf(h);
  } });
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2'), msg('m3'), msg('m4')];
  w.mail.html['conv-1'] = { m1: '<p>1</p>', m2: '<p>2</p>', m3: '<p>3</p>', m4: '<p>4</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  // m4's tree begun at 0 s with the worker's whole deadline, m3's at 0.8 s with 1.2 s left, m2's at 1.6 s with 0.4 s
  // left, which stops it; at 2 s the read's time has gone by, and m1 isn't begun
  assert.deepStrictEqual(deadlines, [2000, 1200, 400]);
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten(undefined, undefined, '<p>3</p>', '<p>4</p>'));
  assert.deepStrictEqual(w.logs.filter((l) => /HTML/.test(l)), ["Going through a thread's HTML took over 2 s: 2 emails show as text till the next read"]);
  await w.threads.refresh();
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten('<p>1</p>', '<p>2</p>', '<p>3</p>', '<p>4</p>'));
  assert.deepStrictEqual(w.mail.htmlWants, [null, ['m1', 'm2']], 'only the emails it didn\'t reach, or cut short, are read again');
  assert.deepStrictEqual(deadlines.slice(3), [2000, 1200]);
});

test("a read's first tree has the worker's whole deadline, though the read has no more time than that: one it stops is too long, not cut short", async () => {
  let now = 0, asked = 0;
  // the clock moves a millisecond each time it's read, so the read has less than the deadline left at its first tree
  const w = make({ readClock: () => ++now, htmlTree: (h, o) => { asked++; now += o.deadline; return { tree: null, over: 'time' }; } });
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2')];
  w.mail.html['conv-1'] = { m1: '<p>1</p>', m2: '<p>2</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  assert.deepStrictEqual(w.logs.filter((l) => /HTML/.test(l)), [
    "An email's HTML took too long to go through (over 2 s): it shows as text",
    "Going through a thread's HTML took over 2 s: 1 email shows as text till the next read",
  ]);
  await w.threads.refresh();
  assert.deepStrictEqual(w.mail.htmlWants, [null, ['m1']], 'the one too long is not gone through again');
  assert.strictEqual(asked, 2);
});

test("an email's tree is made outside the mailbox's queue: the mailbox's other reads go on meanwhile", async () => {
  const { createSerial } = require('../src/serial');
  const serial = createSerial();
  let held = null, asked = 0;
  const w = make({ serial, htmlTree: async (h) => { asked++; if (held) await held.p; return treeOf(h); } });
  w.mail.html['conv-1'] = { m1: '<p>Hi</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2')];
  w.mail.html['conv-1'] = { m1: '<p>Hi</p>', m2: '<p>New</p>' };
  held = deferred();
  const refreshing = w.threads.refresh();
  for (let i = 0; i < 50 && asked < 2; i++) await tick();
  assert.strictEqual(asked, 2, "m2's tree is being made");
  const turn = await Promise.race([serial.run(() => 'its turn'), new Promise((r) => setTimeout(() => r('still waiting'), 300))]);
  assert.strictEqual(turn, 'its turn');
  held.resolve();
  await refreshing;
  assert.deepStrictEqual(lastThread(panel).messages.map(carried), asWritten('<p>Hi</p>', '<p>New</p>'));
});

test("only the newest 100 emails show as HTML, however many reads their HTML came from; what is let go takes its pictures with it", async () => {
  const w = make({ fetchWeb: async () => new Response(PNG, { status: 200 }) });
  const ids = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `m${from + i}`);
  w.mail.threads['conv-1'] = ids(1, 100).map((id) => msg(id));
  w.mail.html['conv-1'] = Object.fromEntries(ids(1, 100).map((id) => [id, `<img src="cid:${id}@x"><img src="https://p.example/${id}.png">`]));
  w.mail.pictures = { m1: [{ contentId: 'm1@x', bytes: PNG }] };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  assert.strictEqual(lastThread(panel).messages.filter((m) => m.tree).length, 100);
  panel.webview._receive({ type: 'pictures', id: 'm1' }); await settle();
  panel.webview._receive({ type: 'webPicture', id: 'm1', url: 'https://p.example/m1.png' }); await settle(); await settle();
  // m101 comes: m1 is no longer one of the newest 100
  w.mail.threads['conv-1'] = ids(1, 101).map((id) => msg(id));
  w.mail.html['conv-1'].m101 = '<p>Newest</p>';
  await w.threads.refresh();
  const v = lastThread(panel).messages;
  assert.deepStrictEqual([carried(v[0]), v.filter((m) => m.tree).length, carried(v[100])], [{}, 100, written('<p>Newest</p>')], 'm1 shows as text');
  const tab = w.threads.tabs.get('conv-1');
  assert.ok(!tab.html.byId.has('m1') && !tab.pictures.has('m1') && !tab.webOf.has('m1'), 'its HTML and its pictures are let go');
});

test("an email that comes back into the newest 100 shows as HTML again, its HTML read then; one past them is never read for", async () => {
  const w = make();
  const ids = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `m${from + i}`);
  w.mail.threads['conv-1'] = ids(1, 101).map((id) => msg(id));
  w.mail.html['conv-1'] = Object.fromEntries(ids(1, 101).map((id) => [id, `<p>${id}</p>`]));   // a read that gives all 101
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  assert.deepStrictEqual(lastThread(panel).messages.slice(0, 2).map(carried), asWritten(undefined, '<p>m2</p>'), 'm1 is past the newest 100');
  await w.threads.refresh();
  assert.strictEqual(w.mail.htmlCalls, 1, 'm1, past them, is not read for');
  w.mail.threads['conv-1'] = ids(1, 100).map((id) => msg(id));   // m101 deleted: m1 is one of the newest 100 again
  await w.threads.refresh();
  assert.deepStrictEqual(carried(lastThread(panel).messages[0]), written('<p>m1</p>'));
  assert.deepStrictEqual(w.mail.htmlWants, [null, ['m1']], 'only m1 is read');
});

test("an email that comes back into the newest 100 at the very next read is read for then: the read before covered the newest 100, not every email", async () => {
  const w = make();
  const ids = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `m${from + i}`);
  w.mail.threads['conv-1'] = ids(1, 101).map((id) => msg(id));
  w.mail.html['conv-1'] = Object.fromEntries(ids(1, 101).map((id) => [id, `<p>${id}</p>`]));
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  w.mail.threads['conv-1'] = ids(1, 100).map((id) => msg(id));   // m101 deleted, with no read in between
  await w.threads.refresh();
  assert.deepStrictEqual(carried(lastThread(panel).messages[0]), written('<p>m1</p>'));
  assert.deepStrictEqual(w.mail.htmlWants, [null, ['m1']]);
});

test("a read that fails lets go of the HTML of an email that has left the newest 100 too: it shows as text", async () => {
  const w = make();
  const ids = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `m${from + i}`);
  w.mail.threads['conv-1'] = ids(1, 100).map((id) => msg(id));
  w.mail.html['conv-1'] = Object.fromEntries(ids(1, 100).map((id) => [id, `<p>${id}</p>`]));
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  assert.deepStrictEqual(carried(lastThread(panel).messages[0]), written('<p>m1</p>'));
  // m101 comes, and reading its HTML fails: m1 is no longer one of the newest 100
  w.mail.threads['conv-1'] = ids(1, 101).map((id) => msg(id));
  w.mail.htmlFail = Object.assign(new Error('Too many requests'), { name: 'GraphError', status: 429 });
  await w.threads.refresh();
  const v = lastThread(panel).messages;
  assert.deepStrictEqual([v[0], v[1], v[100]].map(carried), asWritten(undefined, '<p>m2</p>', undefined));
});

test("an email gone from the thread lets go of its HTML and its pictures at the next read, with nothing new to read", async () => {
  const w = make();
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2')];
  w.mail.html['conv-1'] = { m1: '<img src="cid:a@x">', m2: '<p>Two</p>' };
  w.mail.pictures = { m1: [{ contentId: 'a@x', bytes: PNG }] };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  panel.webview._receive({ type: 'pictures', id: 'm1' }); await settle();
  const tab = w.threads.tabs.get('conv-1');
  assert.ok(tab.pictures.has('m1'));
  w.mail.threads['conv-1'] = [msg('m2')];   // m1 deleted
  await w.threads.refresh();
  assert.ok(!tab.html.byId.has('m1') && !tab.pictures.has('m1'), 'its HTML and its pictures are let go');
  assert.strictEqual(w.mail.htmlCalls, 1, 'with no read');
});

test("the pictures sent with an email: read once for the tab, in the mailbox's queue, as data URIs by Content-ID, pictures only; none of a junk email's", async () => {
  const queue = { runs: 0, run(fn) { this.runs++; return Promise.resolve().then(fn); } };
  const w = make({ serial: queue });
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2', { folder: 'junk' })];
  w.mail.html['conv-1'] = { m1: '<img src="cid:ana@teams"><img src="cid:doc@x">', m2: '<img src="cid:win@x">' };
  w.mail.pictures = { m1: [{ contentId: 'ana@teams', bytes: PNG }, { contentId: 'doc@x', bytes: Buffer.from('%PDF-1.4') }], m2: [{ contentId: 'win@x', bytes: PNG }] };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  const runs = queue.runs;
  for (const id of ['m1', 'm1', 'm2', 'nope', 42]) { panel.webview._receive({ type: 'pictures', id }); await settle(); }
  const answer = { type: 'pictures', id: 'm1', pictures: { 'ana@teams': PNG_URI } };
  assert.deepStrictEqual(panel.webview.posted.filter((m) => m.type === 'pictures'), [answer, answer]);
  assert.strictEqual(w.mail.pictureCalls, 1, 'read once for the tab');
  assert.strictEqual(queue.runs, runs + 1, "in the mailbox's queue, one read after another");
});

test("an email's pictures are read for the Content-IDs its own HTML shows; one whose HTML shows none is answered with none, unread", async () => {
  const w = make();
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2'), msg('m3')];
  w.mail.html['conv-1'] = { m1: '<img src="CID:Ana@Teams"><img src="cid:kim%40teams"><img src="https://p.example/x.png">', m2: '<p>none</p>' };
  w.mail.pictures = { m1: [{ contentId: 'Ana@Teams', bytes: PNG }] };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  for (const id of ['m1', 'm2', 'm3']) { panel.webview._receive({ type: 'pictures', id }); await settle(); }
  assert.deepStrictEqual(w.mail.wanted, [['ana@teams', 'kim@teams']]);
  assert.deepStrictEqual(panel.webview.posted.filter((m) => m.type === 'pictures'), [
    { type: 'pictures', id: 'm1', pictures: { 'Ana@Teams': PNG_URI } },
    { type: 'pictures', id: 'm2', pictures: {} }, { type: 'pictures', id: 'm3', pictures: {} },
  ]);
});

test("a read of an email's pictures that fails is logged and answered as failed, and the next ask reads them again", async () => {
  const w = make();
  w.mail.html['conv-1'] = { m1: '<img src="cid:ana@teams">' };
  w.mail.pictures = { m1: [{ contentId: 'ana@teams', bytes: PNG }] };
  w.mail.picturesFail = Object.assign(new Error('Too many requests'), { name: 'GraphError', status: 429 });
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  const failed = { type: 'pictures', id: 'm1', failed: true };
  panel.webview._receive({ type: 'pictures', id: 'm1' }); await settle();
  assert.deepStrictEqual(panel.webview.posted.filter((m) => m.type === 'pictures'), [failed], 'the page may ask again');
  assert.ok(w.logs.includes("Reading an email's pictures failed: GraphError 429: Too many requests"), w.logs.join('\n'));
  panel.webview._receive({ type: 'pictures', id: 'm1' }); await settle();
  assert.deepStrictEqual(panel.webview.posted.filter((m) => m.type === 'pictures'), [failed, { type: 'pictures', id: 'm1', pictures: { 'ana@teams': PNG_URI } }]);
  assert.strictEqual(w.mail.pictureCalls, 2);
});

test("with no sign-in, an email's pictures are answered as failed, unread; a junk email's get no answer", async () => {
  const w = make();
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2', { folder: 'junk' })];
  w.mail.html['conv-1'] = { m1: '<img src="cid:ana@teams">', m2: '<img src="cid:win@x">' };
  w.mail.pictures = { m1: [{ contentId: 'ana@teams', bytes: PNG }] };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  w.signIn = null;   // lost since the thread was read
  for (const id of ['m1', 'm2']) { panel.webview._receive({ type: 'pictures', id }); await settle(); }
  assert.deepStrictEqual(panel.webview.posted.filter((m) => m.type === 'pictures'), [{ type: 'pictures', id: 'm1', failed: true }]);
  assert.strictEqual(w.mail.pictureCalls, 0);
});

test("an email whose HTML is over a megabyte shows as text: none of its pictures are read or fetched, nor its HTML gone through for them", async () => {
  const fetched = [];
  const fetchWeb = async (url) => { fetched.push(url); return new Response(PNG, { status: 200 }); };
  const w = make({ fetchWeb });
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2')];
  const pictures = '<img src="cid:ana@teams"><img src="https://p.example/logo.png">';
  w.mail.html['conv-1'] = { m1: pictures + '<p>' + 'x'.repeat(1024 * 1024) + '</p>', m2: pictures };
  w.mail.pictures = { m1: [{ contentId: 'ana@teams', bytes: PNG }], m2: [{ contentId: 'ana@teams', bytes: PNG }] };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  for (const id of ['m1', 'm2']) {
    panel.webview._receive({ type: 'pictures', id }); await settle();
    panel.webview._receive({ type: 'webPicture', id, url: 'https://p.example/logo.png' }); await settle(); await settle();
  }
  assert.deepStrictEqual(panel.webview.posted.filter((m) => m.type === 'pictures' || m.type === 'webPicture'), [
    { type: 'pictures', id: 'm1', pictures: {} },
    { type: 'pictures', id: 'm2', pictures: { 'ana@teams': PNG_URI } },
    { type: 'webPicture', id: 'm2', url: 'https://p.example/logo.png', src: PNG_URI },
  ]);
  assert.deepStrictEqual(w.mail.wanted, [['ana@teams']], 'only the email shown as HTML has its pictures read');
  assert.deepStrictEqual(fetched, ['https://p.example/logo.png']);
});

test("a web picture: only one of that email's own HTML, fetched once for the tab; one that fails says so; none of a junk email's", async () => {
  const fetched = [];
  const fetchWeb = async (url) => { fetched.push(url); return url.includes('broken') ? new Response('nope', { status: 500 }) : new Response(PNG, { status: 200 }); };
  const w = make({ fetchWeb });
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2', { folder: 'junk' })];
  w.mail.html['conv-1'] = { m1: '<img src="https://p.example/logo.png"><img src="https://p.example/broken.png"><a href="https://p.example/link">l</a>', m2: '<img src="https://p.example/win.png">' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  const ask = async (id, url) => { panel.webview._receive({ type: 'webPicture', id, url }); await settle(); await settle(); };
  await ask('m1', 'https://p.example/logo.png');
  await ask('m1', 'https://p.example/logo.png');
  await ask('m1', 'https://p.example/broken.png');
  await ask('m1', 'https://p.example/link');   // in the email, but not one of its pictures
  await ask('m1', 'https://elsewhere.example/x.png');
  await ask('m2', 'https://p.example/win.png');
  const logo = { type: 'webPicture', id: 'm1', url: 'https://p.example/logo.png', src: PNG_URI };
  assert.deepStrictEqual(panel.webview.posted.filter((m) => m.type === 'webPicture'), [logo, logo, { type: 'webPicture', id: 'm1', url: 'https://p.example/broken.png', failed: true }]);
  assert.deepStrictEqual(fetched, ['https://p.example/logo.png', 'https://p.example/broken.png'], 'each fetched once');
  assert.ok(w.logs.some((l) => /^Fetching a web picture failed: .*500/.test(l)), w.logs.join('\n'));
});

test("an email's own web pictures follow its HTML when that is read again", async () => {
  const fetched = [];
  const w = make({ fetchWeb: async (url) => { fetched.push(url); return new Response(PNG, { status: 200 }); } });
  w.mail.html['conv-1'] = { m1: '<img src="https://p.example/old.png">' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  const ask = async (url) => { panel.webview._receive({ type: 'webPicture', id: 'm1', url }); await settle(); };
  await ask('https://p.example/old.png');
  w.signIn = { ...w.signIn };   // another sign-in: the HTML is read again, m1's changed
  w.mail.html['conv-1'] = { m1: '<img src="https://p.example/new.png">' };
  await w.threads.refresh();
  await ask('https://p.example/old.png');
  await ask('https://p.example/new.png');
  assert.deepStrictEqual(fetched, ['https://p.example/old.png', 'https://p.example/new.png']);
  assert.deepStrictEqual(panel.webview.posted.filter((m) => m.type === 'webPicture').map((m) => m.url), ['https://p.example/old.png', 'https://p.example/new.png'],
    'the old picture is no longer one of its own');
});

test('web pictures are fetched four at a time for all the thread tabs; one whose tab has closed by its turn is not fetched', async () => {
  const fetched = [], ends = [];
  const fetchWeb = (url) => { fetched.push(url); return new Promise((ok) => ends.push(() => ok(new Response(PNG, { status: 200 })))); };
  const w = make({ fetchWeb });
  const urls = (n, at) => Array.from({ length: n }, (_, i) => `https://${at}.example/${i}.png`);
  const imgs = (list) => list.map((u) => `<img src="${u}">`).join('');
  w.mail.threads['conv-2'] = [msg('m9', { conversationId: 'conv-2' })];
  w.mail.html['conv-1'] = { m1: imgs(urls(5, 'a')) };
  w.mail.html['conv-2'] = { m9: imgs(urls(1, 'b')) };
  const t1 = w.threads.open('conv-1');
  await ready(t1.panel);
  t1.panel.webview._receive({ type: 'dirty', on: true });   // kept open when the next thread opens
  const t2 = w.threads.open('conv-2');
  await ready(t2.panel);
  for (const url of urls(5, 'a')) t1.panel.webview._receive({ type: 'webPicture', id: 'm1', url });
  t2.panel.webview._receive({ type: 'webPicture', id: 'm9', url: urls(1, 'b')[0] });
  await settle();
  assert.deepStrictEqual(fetched, urls(4, 'a'), 'four at a time');
  t2.panel.dispose();
  ends.shift()(); await settle();
  assert.deepStrictEqual(fetched, urls(5, 'a'), "the closed tab's turn came first: not fetched, and the next is the other tab's");
  while (ends.length) { ends.shift()(); await settle(); }
  assert.strictEqual(t1.panel.webview.posted.filter((m) => m.type === 'webPicture' && m.src === PNG_URI).length, 5);
  assert.deepStrictEqual(t2.panel.webview.posted.filter((m) => m.type === 'webPicture'), []);
});

test("a tab with many web pictures on their way keeps no other tab waiting for them all: the tabs take turns", async () => {
  const fetched = [], ends = [];
  const fetchWeb = (url) => { fetched.push(url); return new Promise((ok) => ends.push(() => ok(new Response(PNG, { status: 200 })))); };
  const w = make({ fetchWeb });
  const urls = (n, at) => Array.from({ length: n }, (_, i) => `https://${at}.example/${i}.png`);
  const imgs = (list) => list.map((u) => `<img src="${u}">`).join('');
  w.mail.threads['conv-2'] = [msg('m9', { conversationId: 'conv-2' })];
  w.mail.html['conv-1'] = { m1: imgs(urls(10, 'a')) };
  w.mail.html['conv-2'] = { m9: imgs(urls(1, 'b')) };
  const t1 = w.threads.open('conv-1');
  await ready(t1.panel);
  t1.panel.webview._receive({ type: 'dirty', on: true });   // kept open when the next thread opens
  const t2 = w.threads.open('conv-2');
  await ready(t2.panel);
  for (const url of urls(10, 'a')) t1.panel.webview._receive({ type: 'webPicture', id: 'm1', url });
  t2.panel.webview._receive({ type: 'webPicture', id: 'm9', url: urls(1, 'b')[0] });
  await settle();
  ends.shift()(); await settle();
  assert.deepStrictEqual(fetched, [...urls(4, 'a'), urls(1, 'b')[0]], "the other tab's as the first of these ends, not after all ten");
  while (ends.length) { ends.shift()(); await settle(); }
  assert.strictEqual(t2.panel.webview.posted.filter((m) => m.type === 'webPicture' && m.src === PNG_URI).length, 1);
});

test("an email's pictures whose tab has closed by their turn in the mailbox's queue are not read", async () => {
  const held = [];
  const queue = { run(fn) { return new Promise((ok, no) => held.push(() => Promise.resolve().then(fn).then(ok, no))); } };
  const w = make({ serial: queue });
  w.mail.html['conv-1'] = { m1: '<img src="cid:ana@teams">' };
  w.mail.pictures = { m1: [{ contentId: 'ana@teams', bytes: PNG }] };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  panel.webview._receive({ type: 'pictures', id: 'm1' }); await settle();
  assert.strictEqual(held.length, 1, 'its read waits its turn');
  panel.dispose();
  while (held.length) { held.shift()(); await settle(); }
  assert.strictEqual(w.mail.pictureCalls, 0);
});

test("a tab's web pictures stop at 300 addresses: the rest are answered as failed, unfetched, and that is logged once", async () => {
  const fetched = [];
  const w = make({ fetchWeb: async (url) => { fetched.push(url); return new Response(PNG, { status: 200 }); } });
  const urls = Array.from({ length: 302 }, (_, i) => `https://p.example/${i}.png`);
  w.mail.html['conv-1'] = { m1: urls.map((u) => `<img src="${u}">`).join('') };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  for (const url of [...urls, urls[0]]) { panel.webview._receive({ type: 'webPicture', id: 'm1', url }); await settle(); }
  assert.deepStrictEqual(fetched, urls.slice(0, 300));
  const answers = panel.webview.posted.filter((m) => m.type === 'webPicture');
  assert.deepStrictEqual(answers.slice(300), [
    { type: 'webPicture', id: 'm1', url: urls[300], failed: true }, { type: 'webPicture', id: 'm1', url: urls[301], failed: true },
    { type: 'webPicture', id: 'm1', url: urls[0], src: PNG_URI },
  ], 'one fetched already is still answered');
  assert.strictEqual(w.logs.filter((l) => /web pictures reached their limit/.test(l)).length, 1, w.logs.join('\n'));
});

test("a tab's web pictures stop at 50 MB: one that would pass it is answered as failed, and the rest aren't fetched", async () => {
  const fetched = [];
  const BIG = Buffer.concat([PNG, Buffer.alloc(4.5 * 1024 * 1024)]);   // a data URI of about 6 MB: 8 fit
  const w = make({ fetchWeb: async (url) => { fetched.push(url); return new Response(BIG, { status: 200 }); } });
  const urls = Array.from({ length: 10 }, (_, i) => `https://p.example/${i}.png`);
  w.mail.html['conv-1'] = { m1: urls.map((u) => `<img src="${u}">`).join('') };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  for (const url of [...urls, urls[0]]) { panel.webview._receive({ type: 'webPicture', id: 'm1', url }); await settle(); }
  assert.deepStrictEqual(fetched, urls.slice(0, 9), 'the ninth is fetched and is too much; the tenth is not fetched');
  const answers = panel.webview.posted.filter((m) => m.type === 'webPicture');
  assert.deepStrictEqual(answers.map((m) => (m.failed ? 'failed' : 'src')), [...Array(8).fill('src'), 'failed', 'failed', 'src']);
  assert.strictEqual(w.logs.filter((l) => /web pictures reached their limit/.test(l)).length, 1, w.logs.join('\n'));
});

// as Show pictures sends them: an email's asks all at once, before any is fetched
test("asked for all at once, the 300 addresses a tab takes are still fetched and shown: only the ones past them are refused", async () => {
  const fetched = [];
  const w = make({ fetchWeb: async (url) => { fetched.push(url); return new Response(PNG, { status: 200 }); } });
  const urls = Array.from({ length: 301 }, (_, i) => `https://p.example/${i}.png`);
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2'), msg('m3'), msg('m4')];
  w.mail.html['conv-1'] = Object.fromEntries(['m1', 'm2', 'm3', 'm4'].map((id, k) => [id, urls.slice(k * 100, k * 100 + 100).map((u) => `<img src="${u}">`).join('')]));
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  urls.forEach((url, i) => panel.webview._receive({ type: 'webPicture', id: `m${Math.floor(i / 100) + 1}`, url }));
  for (let i = 0; i < 40; i++) await settle();
  assert.deepStrictEqual(fetched, urls.slice(0, 300));
  const answers = panel.webview.posted.filter((m) => m.type === 'webPicture');
  assert.deepStrictEqual([answers.filter((m) => m.src === PNG_URI).length, answers.filter((m) => m.failed).map((m) => m.url)], [300, [urls[300]]]);
  assert.strictEqual(w.logs.filter((l) => /web pictures reached their limit/.test(l)).length, 1, w.logs.join('\n'));
});

test('asked for all at once, past 50 MB the pictures still waiting their turn are answered as failed, unfetched', async () => {
  const fetched = [], ends = [];
  const BIG = Buffer.concat([PNG, Buffer.alloc(4.5 * 1024 * 1024)]);   // a data URI of about 6 MB: 8 fit
  const w = make({ fetchWeb: (url) => { fetched.push(url); return new Promise((ok) => ends.push(() => ok(new Response(BIG, { status: 200 })))); } });
  const urls = Array.from({ length: 20 }, (_, i) => `https://p.example/${i}.png`);
  w.mail.html['conv-1'] = { m1: urls.map((u) => `<img src="${u}">`).join('') };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  for (const url of urls) panel.webview._receive({ type: 'webPicture', id: 'm1', url });
  await settle();
  while (ends.length) { ends.shift()(); for (let i = 0; i < 6; i++) await settle(); }
  assert.deepStrictEqual(fetched, urls.slice(0, 12), 'the ninth passes 50 MB while three more are on their way; the rest wait, and are never fetched');
  const answers = panel.webview.posted.filter((m) => m.type === 'webPicture');
  assert.deepStrictEqual([answers.filter((m) => m.src).length, answers.filter((m) => m.failed).length], [8, 12]);
});

test('past 50 MB, a picture already on its way when the limit was passed is answered as failed, however small', async () => {
  const fetched = [], ends = [];
  const BIG = Buffer.concat([PNG, Buffer.alloc(4.5 * 1024 * 1024)]);   // a data URI of about 6 MB: 8 fit, the ninth passes
  const urls = Array.from({ length: 12 }, (_, i) => `https://p.example/${i}.png`);
  const w = make({ fetchWeb: (url) => {
    fetched.push(url);
    const body = urls.indexOf(url) < 9 ? BIG : PNG;   // the last three are small: they'd fit, but the limit was passed
    return new Promise((ok) => ends.push(() => ok(new Response(body, { status: 200 }))));
  } });
  w.mail.html['conv-1'] = { m1: urls.map((u) => `<img src="${u}">`).join('') };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  for (const url of urls) panel.webview._receive({ type: 'webPicture', id: 'm1', url });
  await settle();
  while (ends.length) { ends.shift()(); for (let i = 0; i < 6; i++) await settle(); }
  assert.deepStrictEqual(fetched, urls, 'the last three were on their way when the ninth passed 50 MB');
  const answers = panel.webview.posted.filter((m) => m.type === 'webPicture');
  assert.deepStrictEqual(answers.map((m) => (m.src ? 'src' : 'failed')), [...Array(8).fill('src'), ...Array(4).fill('failed')]);
});

test('the thread is read again after each check while its tab is open', async () => {
  const w = make();
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  assert.strictEqual(lastThread(panel).messages.length, 1);
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2', { subject: 'RE: Nightly job failed again', uniqueBody: { content: 'Again.' } })];
  await w.threads.refresh();
  assert.strictEqual(lastThread(panel).messages.length, 2);
  assert.strictEqual(lastThread(panel).subject, 'Nightly job failed again', 'the header subject follows the thread');
  assert.strictEqual(panel.title, TITLE, 'the tab label stays the kind');
  assert.strictEqual(w.saved.entries()[0].title, TITLE);
  // a closed tab is not read
  panel.dispose();
  const calls = w.mail.calls;
  await w.threads.refresh();
  assert.strictEqual(w.mail.calls, calls);
});

test("a read that fails on a tab's first open says so, and the next check reads it again", async () => {
  const w = make();
  w.mail.fail = Object.assign(new Error('network down'), { name: 'Offline' });
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  assert.deepStrictEqual(panel.webview.posted, [{ type: 'failed', conversationId: 'conv-1', account: 'u1' }]);
  assert.ok(w.logs.some((l) => l.includes('network down')));
  w.mail.fail = null;
  await w.threads.refresh();
  assert.strictEqual(lastThread(panel).messages.length, 1);
  assert.strictEqual(panel.title, TITLE);
});

test("with nobody signed in yet, a tab, a restored one too, waits without saying it couldn't read, and reads once signed in",
  async () => {
    const w = make();
    w.signIn = null;
    w.threads.open('conv-1');
    const back = vscode.window.createWebviewPanel('pigeon.thread', 'Invoice 42', 1, {});
    w.threads.restore(back, { conversationId: 'conv-2', account: 'u1' });   // after a reload, before the sign-in is back
    const panels = [w.panels()[0], back];
    for (const p of panels) await ready(p);
    for (const p of panels) assert.ok(!p.webview.posted.some((m) => m.type === 'failed'), 'no "Couldn\'t read this thread."');
    assert.strictEqual(w.mail.calls, 0);
    assert.ok(!w.logs.some((l) => l.includes('Reading a thread failed')));
    w.signIn = { mail: w.mail, addresses: async () => ['ben.carter@example.com'] };
    w.mail.threads['conv-2'] = [msg('n1', { conversationId: 'conv-2', subject: 'Invoice 42' })];
    await w.threads.refresh();
    assert.strictEqual(lastThread(panels[0]).subject, 'Nightly job failed');
    assert.strictEqual(lastThread(back).subject, 'Invoice 42');
  });

test('a failed re-read keeps what the tab shows, and logs', async () => {
  const w = make();
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  const shown = panel.webview.posted.length;
  w.mail.fail = Object.assign(new Error('Graph said no'), { name: 'GraphError', status: 500 });
  await w.threads.refresh();
  assert.strictEqual(panel.webview.posted.length, shown, 'nothing new is posted');
  assert.strictEqual(panel.title, TITLE);
  assert.ok(w.logs.some((l) => l.includes('Graph said no')));
  // the page asking again (it reloaded) gets what was read before
  await ready(panel);
  assert.strictEqual(lastThread(panel).messages.length, 1);
  assert.strictEqual(w.mail.calls, 2, 'a ready after a good read does not read again');
});

test('a read begun under an earlier sign-in changes nothing when it ends after a new sign-in', async () => {
  const w = make();
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  await ready(panel);
  assert.strictEqual(panel.title, TITLE);
  const posted = panel.webview.posted.length;
  // the old account's read is held open; another account signs in; then the old read ends
  let release;
  const held = new Promise((r) => { release = r; });
  const oldMail = { thread: async () => { await held; return [msg('x1', { subject: 'Secret of the old account' })]; } };
  oldMail.threadOf = async (id) => ({ messages: await oldMail.thread(id), older: false });
  const old = { mail: oldMail, addresses: async () => [] };
  w.signIn = old;
  const reading = w.threads.refresh();
  w.signIn = { mail: w.mail, addresses: async () => ['kim.lee@example.com'] };
  release();
  await reading;
  assert.strictEqual(panel.webview.posted.length, posted, 'nothing posted');
  assert.strictEqual(panel.title, TITLE, 'no retitle: the label is always the kind');
  assert.strictEqual(w.saved.entries()[0].title, TITLE);
  // a failure of the old read is not shown either
  w.signIn = old;
  old.mail.thread = async () => { await held; throw new Error('old failure'); };
  const failing = w.threads.refresh();
  w.signIn = null;
  await failing;
  assert.strictEqual(panel.webview.posted.length, posted);
  assert.ok(!w.logs.some((l) => l.includes('old failure')));
});

/** Two threads open, each in its tab: a draft in the first keeps it as the second opens. */
function bothOpen(w) {
  w.threads.open('conv-1').panel.webview._receive({ type: 'dirty', on: true }); w.threads.open('conv-2');
  assert.deepStrictEqual([...w.threads.tabs.keys()], ['conv-1', 'conv-2']);
}

test('dropAll closes every tab and forgets it, so none comes back: one VS Code brought back with no page yet too', async () => {
  ui.resetTabs();
  const w = make();
  bothOpen(w);
  // after a reload, tabs VS Code brought back but hasn't shown: an entry is kept, and they have no page yet. A draft in
  // one is for the mailbox let go
  w.saved.opened('conv-3', { conversationId: 'conv-3' }, 'Invoice 42');
  for (const label of ['Invoice 42', w.saved.label('Email', true)]) ui.openTab({ label, viewType: 'pigeon.thread' });
  const other = ui.openTab({ label: 'Settings', viewType: 'another.view' });
  w.threads.dropAll(); await settle();
  assert.deepStrictEqual(w.panels().map((p) => p.disposed), [true, true]);
  assert.deepStrictEqual(w.saved.entries(), []);
  assert.deepStrictEqual(vscode.window.tabGroups.all[0].tabs, [other], 'the tabs with no page are closed; no other is');
  ui.resetTabs();
});

test("a tab brought back after a reload opens only on the mailbox it showed: another's, or none, closes and is forgotten", async () => {
  const w = make();
  const cases = [
    [{ conversationId: 'conv-2', account: 'u2' }, "another account's"],
    [{ conversationId: 'conv-2' }, 'saved without its account, as before this was kept'],
  ];
  for (const [state, why] of cases) {
    w.saved.opened('conv-2', { conversationId: 'conv-2' }, 'Invoice 42');   // kept by the run before the reload
    const panel = vscode.window.createWebviewPanel('pigeon.thread', 'Invoice 42', 1, {});
    w.threads.restore(panel, state);
    assert.strictEqual(panel.disposed, true, why);
    assert.ok(!w.threads.tabs.has('conv-2'), why);
    assert.ok(!w.saved.entries().some((e) => e.id === 'conv-2'), why + ': forgotten');
    // nor does a draft in it take the place of the thread's own tab, opened since
    const own = w.threads.open('conv-2').panel, drafted = vscode.window.createWebviewPanel('pigeon.thread', 'Email', 1, {});
    w.threads.restore(drafted, { ...state, draft: 'typed' });
    assert.deepStrictEqual([own.disposed, drafted.disposed], [false, true], why + ', with a draft');
    assert.ok(w.saved.entries().some((e) => e.id === 'conv-2'), why + ', with a draft: the open tab is kept');
    own.dispose();
  }
  // signed out since: the folder keeps no account, and no page comes back
  fs.rmSync(path.join(w.dir, 'email', 'account.json'));
  const panel = vscode.window.createWebviewPanel('pigeon.thread', 'Nightly job failed', 1, {});
  w.threads.restore(panel, { conversationId: 'conv-1', account: 'u1' });
  assert.strictEqual(panel.disposed, true, 'no account kept');
});

test('closeAll closes every tab', async () => {
  const w = make();
  bothOpen(w);
  w.mail.threads['conv-2'] = [msg('n1', { conversationId: 'conv-2', subject: 'Invoice 42' })];
  await ready(w.panels()[0]); await ready(w.panels()[1]);
  w.threads.closeAll();
  assert.deepStrictEqual(w.panels().map((p) => p.disposed), [true, true]);
});

// ---- the extension's wiring ----
/** @param o.wait      what Email gives VS Code to bring its tabs back after a reload, and to give one in front its page
 *  @param o.services  the parts' services, with Teams' sign-in; none: nobody can sign in. Its mailbox can't be reached. */
function boot(workspaceState, configDir, { wait = 1, services } = {}) {
  ui.commands = {}; ui.panels.length = 0; ui.serializer = null;
  const context = { subscriptions: [], workspaceState, extensionUri: MEDIA, ...(services ? { services: services.forPart('email') } : {}) };
  ext.activate(context, { configDir, cacheDir: tmp(), now: () => T0, restoreGraceMs: wait, handOverMs: wait, timers: { set: () => 1, clear() {} },
    watch: () => ({ close() {}, on() {} }), fetch: async () => { throw new Error('network down'); } });
  return { context, stop: () => { ext.deactivate(); for (const d of context.subscriptions.splice(0)) d.dispose(); } };
}
const live = () => ui.panels.filter((p) => p.viewType === 'pigeon.thread' && !p.disposed);

test("pigeon.openThread opens the tab, and the serializer for pigeon.thread brings back one of the folder's account", async () => {
  const configDir = tmp();
  fs.mkdirSync(path.join(configDir, 'email'), { recursive: true });
  fs.writeFileSync(path.join(configDir, 'email', 'account.json'), JSON.stringify({ id: 'u1' }));
  const w = boot(memento(), configDir);
  await ui.commands['pigeon.openThread']('conv-1');
  assert.strictEqual(live().length, 1);
  await ui.commands['pigeon.openThread']('conv-1');
  assert.strictEqual(live().length, 1);
  const back = vscode.window.createWebviewPanel('pigeon.thread', 'Nightly job failed', 1, {});
  await ui.serializer.deserializeWebviewPanel(back, { conversationId: 'conv-2', account: 'u1' });
  assert.strictEqual(back.disposed, false);
  assert.ok(back.webview.html.includes('thread.js'));
  const theirs = vscode.window.createWebviewPanel('pigeon.thread', 'Invoice 42', 1, {});
  await ui.serializer.deserializeWebviewPanel(theirs, { conversationId: 'conv-3', account: 'u2' });
  assert.strictEqual(theirs.disposed, true, "another account's");
  w.stop();
});

test('switched off and on, the thread tabs that were open come back; one closed by hand does not', async () => {
  const state = memento(); const configDir = tmp();
  let w = boot(state, configDir);
  // each tab gets a draft, so one-tab-per-kind keeps all three open (it sweeps only clean tabs)
  await ui.commands['pigeon.openThread']('conv-1'); live().at(-1).webview._receive({ type: 'dirty', on: true });
  await ui.commands['pigeon.openThread']('conv-2'); live().at(-1).webview._receive({ type: 'dirty', on: true });
  await ui.commands['pigeon.openThread']('conv-3'); live().at(-1).webview._receive({ type: 'dirty', on: true });
  live()[1].dispose();   // conv-2, by hand
  assert.deepStrictEqual(state.get('pigeon.openTabs.v1').map((e) => e.data.conversationId), ['conv-1', 'conv-3']);
  await ext.confirmStop();   // Agentic Works asks, then stops the part
  w.stop();
  assert.strictEqual(live().length, 0);
  w = boot(state, configDir);
  await settle();
  assert.strictEqual(live().length, 2);
  assert.deepStrictEqual(state.get('pigeon.openTabs.v1').map((e) => e.data.conversationId).sort(), ['conv-1', 'conv-3']);
  w.stop();
});

test('a thread tab he moves to another column is still kept for the next start: VS Code tells that it closed in the one', async () => {
  const state = memento(), w = boot(state, tmp());
  await ui.commands['pigeon.openThread']('conv-1');
  ui.closeTab(ui.openTab({ label: live()[0].title, viewType: 'pigeon.thread' }));
  assert.deepStrictEqual(state.get('pigeon.openTabs.v1').map((e) => e.id), ['conv-1']);
  w.stop(); ui.resetTabs();
});

test('a window that closes keeps its tabs for the next start', async () => {
  const state = memento(); const configDir = tmp();
  let w = boot(state, configDir);
  await ui.commands['pigeon.openThread']('conv-1');
  w.stop();   // no confirmStop: the window is closing
  assert.deepStrictEqual(state.get('pigeon.openTabs.v1').map((e) => [e.data.conversationId, e.paneled]), [['conv-1', true]]);
});

{
  let w, state, configDir, signedIn;
  const windowCloses = () => { w.stop(); for (const p of ui.panels) p.dispose(); };
  const folderOf = (id) => fs.writeFileSync(path.join(configDir, 'email', 'account.json'), JSON.stringify({ id }));
  const teams = createSignInService({
    signedIn: () => signedIn, account: () => (signedIn ? { id: 'u1', username: 'ben@example.com' } : null), method: () => 'editor',
    company: () => false, mail: () => 'allowed', accessToken: async () => 'x', refresh: async () => {}, signIn: async () => {},
  });
  const services = new Services({ log() {} });
  services.forPart('teams').offer('microsoftSignIn', teams.service);
  const pages = keptPages({
    title: TITLE, live, saved: () => state.get('pigeon.openTabs.v1'), restore: (panel, held) => ui.serializer.deserializeWebviewPanel(panel, held),
    id: (n) => `conv-${n}`, state: (id) => ({ conversationId: id, draft: '', all: true, account: 'u1' }),
    typing: (held, draft) => ({ ...held, draft }), text: (held) => held.draft || '', tells: 'dirty',
  });
  oneTabPerKind(test, {
    what: 'a thread', label: 'Email', viewType: 'pigeon.thread', vscode, ui, ...pages,
    start: async (wait) => {
      state = memento(); configDir = tmp(); pages.forgets(); signedIn = true;
      fs.mkdirSync(path.join(configDir, 'email'), { recursive: true });
      folderOf('u1');
      w = boot(state, configDir, { wait, services });
    },
    stop: async () => { windowCloses(); },
    stops: () => w.stop(),
    reload: async (wait) => { windowCloses(); w = boot(state, configDir, { wait, services }); },
    open: async (n) => { await ui.commands['pigeon.openThread'](`conv-${n}`); },
    listBefore(drafts) {
      const ids = drafts.map((n) => `conv-${n}`), list = state.get('pigeon.openTabs.v1');
      state.update('pigeon.openTabs.v1', list.map((e) => ({ ...e, title: 'Email', ...(ids.includes(e.id) ? { dirty: true } : {}) })));
      for (const { title } of list) pages.wroteNothing(title);
    },
    addsFolder: () => { state = memento(); },
    another: () => folderOf('u2'),
    signedIn(on) { signedIn = on; teams.changed(on ? 'signedIn' : 'signedOut'); },
  });
}

// ---- the reply in two windows: two Threads on one store folder, one mailbox, and one clock that moves only when the
// test moves it (note 320). A reply's record changes only under its lock, so no window posts an attempt twice.

const named = (name, message) => Object.assign(new Error(message || name), { name });
const gerr = (status, message, retryAfterMs) => Object.assign(new Error(message), { name: 'GraphError', status, retryAfterMs });
const UNCLEAR = 'Not sent: an earlier reply on this thread is still unclear.';
const BUSY = 'Not sent: Microsoft is busy. Try again in a minute.';
const SEND = { type: 'send', text: 'On it.', all: true, answering: 'm1', pendingId: 'p1' };

/** `to(t)` moves the clock to t, waking each sleeper on the way, in order. `timers` are graph.js's timeouts on it. */
function virtualClock() {
  const c = { t: T0, sleepers: [] };
  c.now = () => c.t;
  c.sleep = (ms) => new Promise((wake) => c.sleepers.push({ at: c.t + ms, wake }));
  c.timers = {
    set: (fn, ms) => { const s = { at: c.t + ms, wake: fn }; c.sleepers.push(s); return s; },
    clear: (s) => { const i = c.sleepers.indexOf(s); if (i >= 0) c.sleepers.splice(i, 1); },
  };
  c.to = async (t) => {
    for (;;) {
      await settle();
      c.sleepers.sort((x, y) => x.at - y.at);
      const next = c.sleepers[0];
      if (!next || next.at > t) break;
      c.sleepers.shift();
      c.t = next.at;
      next.wake();
    }
    c.t = Math.max(c.t, t);
    await settle();
  };
  return c;
}
const deferred = () => { const d = {}; d.p = new Promise((resolve, reject) => Object.assign(d, { resolve, reject })); return d; };

/** The mailbox both windows reach. `plan`: what each POST does in turn (a function giving its promise; none: taken);
 *  `tokens`: what each wait for a token does first (a function giving its promise; none: at once); `held`: a promise
 *  the next read of the thread waits for; `appears(text, at)`: his reply shows on the thread. As graph.js does, a POST
 *  calls its `beforePost` with the token in hand, and doesn't leave when that says no. */
function mailbox(clock) {
  const mail = { messages: [msg('m1')], posts: [], plan: [], tokens: [], reads: 0, held: null };
  mail.thread = async () => {
    mail.reads++;
    if (mail.held) { const h = mail.held; mail.held = null; await h; }
    return mail.messages;
  };
  mail.threadOf = async (id) => ({ messages: await mail.thread(id), older: false });
  mail.headers = async () => [];
  mail.reply = async (id, o) => {
    const token = mail.tokens.shift();
    if (token) await token();
    if (o.beforePost && o.beforePost() === false) throw named('NotPosted');
    mail.posts.push({ id, at: clock.t, html: o.html });
    const step = mail.plan.shift();
    return step ? step() : undefined;
  };
  mail.appears = (text, at) => {
    mail.messages = [...mail.messages, msg('r' + mail.messages.length, { from: ME, toRecipients: [ANA], sentDateTime: iso(at),
      receivedDateTime: iso(at), uniqueBody: { contentType: 'text', content: text } })];
  };
  return mail;
}

/** The same mailbox with its replies posted through the real mail.js and graph.js, whose timeouts run on the clock:
 *  a POST waits for its token within its 30 s, and calls its hook just before it leaves. `tokens`: what each wait for
 *  a token does (a function giving its promise of the token; none: at once); `answers`: the status each POST that
 *  leaves gets in turn, or { status, headers } (a function giving its promise; none: 202, taken). */
function graphMailbox(clock) {
  const mail = mailbox(clock);
  mail.answers = [];
  const token = () => { const step = mail.tokens.shift(); return step ? step() : Promise.resolve('token'); };
  const fetch = async (url, init) => {
    mail.posts.push({ id: decodeURIComponent(url.split('/messages/')[1].split('/')[0]), at: clock.t, html: JSON.parse(init.body).comment });
    const step = mail.answers.shift();
    const answer = step ? await step() : 202;
    return new Response(null, typeof answer === 'number' ? { status: answer } : answer);
  };
  mail.reply = createMail({ graph: createGraph({ tokens: { accessToken: token, refresh: token }, fetch, timers: clock.timers }) }).reply;
  return mail;
}

/** The mailbox as a window whose own time is `now` reaches it: each of Microsoft's answers, a refusal too, is dated by
 *  `clock`, in whole seconds, and `heard` with this window's time as it was asked for. No network is no answer. */
function dated(mail, clock, now, heard) {
  const seen = Object.create(mail);
  for (const what of ['thread', 'threadOf', 'headers', 'reply']) {
    seen[what] = async (...a) => {
      const askedAt = now();
      const answered = () => heard(new Date(clock.now()).toUTCString(), askedAt);
      try { const r = await mail[what](...a); answered(); return r; } catch (e) {
        if (e && e.name === 'GraphError') answered();
        throw e;
      }
    };
  }
  return seen;
}

/** A window: Threads on the shared folder, `account`'s, signed in while `signedIn` (`signInAgain()`: a new sign-in, of the
 *  same account). `open(out)`: its tab, whose page says it is ready, with the reply it kept if it kept one; `said()`: what
 *  its page was told about replies. `off`: how far its computer's clock is ahead of `clock`, which is Microsoft's. */
function windowOn(dir, mail, clock, { off = 0 } = {}) {
  const now = () => clock.now() + w.off;
  const site = createServerClock({ now });
  const store = createStore({ dir, now, siteNow: site.now, watch: () => ({ close() {}, on() {} }) });
  let sign = { mail: dated(mail, clock, now, site.heard), addresses: async () => [ME.emailAddress.address] };
  const w = { store, off, account: 'u1', signedIn: true, logs: [], signInAgain() { sign = { ...sign }; } };
  w.threads = new Threads({
    extensionUri: MEDIA, now, siteNow: site.now, sleep: clock.sleep, store: () => store, signIn: () => (w.signedIn ? sign : null),
    account: () => w.account, log: (l) => w.logs.push(String(l)),
  });
  w.open = async (out) => {
    w.panel = w.threads.open('conv-1').panel;
    w.panel.webview._receive(out ? { type: 'ready', out } : { type: 'ready' });
    await settle();
  };
  w.press = async (m) => { w.panel.webview._receive(m); await settle(); };
  w.said = () => w.panel.webview.posted.filter((m) => m.type !== 'thread');
  w.last = () => w.said().slice(-1)[0] || {};
  return w;
}
const offersRetry = (w) => w.last().type === 'failed' && w.last().retry === true;
const retryOf = (w) => ({ type: 'retry', pendingId: w.last().pendingId, attempt: w.last().attempt });

/** Two windows on one folder, 3 minutes after the first one's Send ended unclear (Microsoft never answered): both
 *  offer Retry for its first attempt. */
async function afterUnclear() {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = mailbox(clock); const dir = tmp();
  const a = windowOn(dir, mail, clock), b = windowOn(dir, mail, clock);
  await a.open();
  mail.plan.push(() => Promise.reject(named('Offline')));
  await a.press(SEND);
  await clock.to(T0 + 3 * MIN);
  await b.open();
  await clock.to(clock.t + 1);
  assert.ok(offersRetry(a) && offersRetry(b), 'both windows offer Retry');
  return { clock, mail, a, b, dir };
}

test('two windows showing Retry for one attempt, both pressing it: one POST', async () => {
  const { clock, mail, a, b } = await afterUnclear();
  const S = clock.t;
  const post = deferred();
  mail.plan.push(() => post.p);                   // a's Retry is out: Microsoft has not answered
  await a.press(retryOf(a));
  assert.strictEqual(mail.posts.length, 2);
  await clock.to(S + 1000);
  await b.press(retryOf(b));                      // that attempt has moved on: b follows it
  assert.strictEqual(mail.posts.length, 2);
  await clock.to(S + 30000);
  post.reject(named('GraphTimeout'));             // a's Retry ends unclear: its 2 minutes begin now
  await settle();
  await clock.to(S + 121000);
  if (offersRetry(b)) await b.press(retryOf(b));
  mail.appears('On it.', S + 2000);               // a's Retry had gone
  await clock.to(S + 200000);
  assert.strictEqual(mail.posts.length, 2, 'the first try and one Retry');
  assert.deepStrictEqual([a.last().type, b.last().type], ['sent', 'sent']);
});

test("a Retry pressed while another window's Retry is looking posts nothing, and ends as that one does", async () => {
  const { clock, mail, a, b } = await afterUnclear();
  const S = clock.t;
  mail.plan.push(() => Promise.reject(named('GraphTimeout')));   // a's Retry ends unclear at once: a looks
  await a.press(retryOf(a));
  assert.strictEqual(mail.posts.length, 2);
  assert.deepStrictEqual([a.last().type, a.last().attempt], ['checking', 2]);
  await clock.to(S + 20000);
  await b.press(retryOf(b));                      // b's Retry is for attempt 1, which a's Retry has moved on from
  assert.strictEqual(mail.posts.length, 2, 'b posts nothing');
  assert.deepStrictEqual([b.last().type, b.last().attempt], ['checking', 2], 'b follows the attempt that is out');
  mail.appears('On it.', S + 1000);
  await clock.to(S + 200000);
  assert.strictEqual(mail.posts.length, 2);
  assert.deepStrictEqual([a.last().type, b.last().type], ['sent', 'sent']);
});

test("a Send of other text whose one look is slow posts nothing once another window's Retry has moved the attempt", async () => {
  const { mail, a, b } = await afterUnclear();
  const read = deferred();
  mail.held = read.p;                             // b's look for a's reply is slow
  b.panel.webview._receive({ type: 'send', text: 'B text', all: true, answering: 'm1', pendingId: 'b1' });
  await settle();
  const post = deferred();
  mail.plan.push(() => post.p);
  await a.press(retryOf(a));                      // a's Retry looks (not there), takes the next attempt, posts
  assert.strictEqual(mail.posts.length, 2);
  read.resolve(); await settle();
  assert.deepStrictEqual(mail.posts.map((p) => p.html), ['On it.', 'On it.'], 'b posted nothing');
  assert.deepStrictEqual(b.last(), { type: 'failed', error: UNCLEAR, retry: false, pendingId: 'b1', answers: 'b1', text: 'B text' });
  assert.strictEqual(a.store.pending('conv-1').pendingId, 'p1', "a's reply is still the one on record");
});

test('a page that loads again while its Send is being decided is answered by that Send alone', async () => {
  const { mail, b } = await afterUnclear();
  const read = deferred();
  mail.held = read.p;                             // b's one look for a's reply is slow
  b.panel.webview._receive({ type: 'send', text: 'B text', all: true, answering: 'm1', pendingId: 'b1' });
  await settle();
  b.panel.webview._receive({ type: 'ready', out: { pendingId: 'b1', text: 'B text', at: T0 } });   // b's page loads again
  await settle();
  read.resolve(); await settle();                 // a's reply is not there, 3 minutes on: b's Send takes over, once
  assert.deepStrictEqual(mail.posts.map((p) => p.html), ['On it.', 'B text']);
  assert.ok(!b.said().some((m) => m.type === 'failed' && m.answers === 'b1'), 'never told Not sent');
  assert.deepStrictEqual(b.last(), { type: 'sent', pendingId: 'b1', answers: 'b1', text: 'B text' });
});

test('a tab with no sign-in never says Not sent for an unclear reply: it keeps what it shows, and looks once signed in', async () => {
  const { mail, a, b } = await afterUnclear();
  a.signedIn = false;
  const shown = a.last();
  const post = deferred();
  mail.plan.push(() => post.p);
  await b.press(retryOf(b));                      // b's Retry takes the next attempt; its POST is out
  assert.strictEqual(mail.posts.length, 2);
  a.threads.recount(); await settle();            // the store changed; a can't look
  assert.deepStrictEqual(a.last(), shown, 'a still shows what it showed');
  await a.press(retryOf(a));                      // nor can its Retry: the Retry stays on offer
  assert.deepStrictEqual(a.last(), shown);
  assert.ok(!a.said().some((m) => m.type === 'failed' && m.retry === false), "never a Not sent that ends it");
  a.signedIn = true;
  await a.threads.refresh(); await settle();      // signed in again: a looks
  assert.deepStrictEqual([a.last().type, a.last().attempt], ['checking', 2]);
  post.resolve(); await settle();                 // b's Retry went
  a.threads.recount(); await settle();
  assert.strictEqual(a.last().type, 'sent');
  // the same words sent again from a are answered as sent, and nothing is posted
  await a.press({ type: 'send', text: 'On it.', all: true, answering: 'm1', pendingId: 'p5' });
  assert.strictEqual(a.last().type, 'sent');
  assert.strictEqual(mail.posts.length, 2);
});

test("a tab mid-look learns at once that another window's Retry went", async () => {
  const { clock, mail, a, b } = await afterUnclear();
  const post = deferred();
  mail.plan.push(() => post.p);
  await a.press(retryOf(a));                      // a's Retry is out
  await b.press(retryOf(b));                      // b follows it, looking
  assert.strictEqual(b.last().type, 'checking');
  post.resolve(); await settle();                 // Microsoft took it; Sent Items shows it only later
  b.threads.recount(); await settle();            // the store changed
  assert.strictEqual(b.last().type, 'sent', 'told at once, while its look goes on');
  await clock.to(clock.t + 3 * MIN);
  assert.strictEqual(b.last().type, 'sent', 'and the end of its look changes nothing');
  assert.strictEqual(mail.posts.length, 2);
});

test('after the 10 minutes, a Retry still on offer in a tab that never heard how it ended looks, finds it, posts nothing', async () => {
  const { clock, mail, a, b } = await afterUnclear();
  await a.press(retryOf(a));                      // a's Retry goes
  assert.strictEqual(a.last().type, 'sent');
  mail.appears('On it.', clock.t + 1000);
  await clock.to(clock.t + 11 * MIN);
  assert.strictEqual(b.store.pending('conv-1'), null, 'its record is gone');
  assert.ok(offersRetry(b));
  await b.press(retryOf(b));
  assert.strictEqual(b.last().type, 'sent');
  assert.strictEqual(mail.posts.length, 2, "the first try and a's Retry");
});

test('a tab opened again, whose page kept a reply another window found sent, empties its box; those words again post nothing', async () => {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = mailbox(clock); const dir = tmp();
  const a = windowOn(dir, mail, clock);
  await a.open();
  mail.plan.push(() => new Promise(() => {}));    // a's POST is out when its window closes; it went
  await a.press(SEND);
  mail.appears('On it.', T0 + 2000);
  const b = windowOn(dir, mail, clock);
  await clock.to(T0 + 20000);
  await b.open();                                 // another window finds it, and settles it
  await clock.to(T0 + 40000);
  assert.strictEqual(b.store.pending('conv-1').settled, 'sent');
  const again = windowOn(dir, mail, clock);       // a's window, opened again within the 10 minutes
  await clock.to(T0 + 5 * MIN);
  await again.open({ pendingId: 'p1', text: 'On it.', at: T0 });
  assert.deepStrictEqual(again.last(), { type: 'sent', pendingId: 'p1', answers: 'p1', text: 'On it.' });
  await again.press({ type: 'send', text: 'On it.', all: true, answering: 'm1', pendingId: 'p2' });
  assert.strictEqual(again.last().type, 'sent');
  assert.strictEqual(mail.posts.length, 1);
});

/** "Thanks" to m1 went (his reply r1 shows on the thread); 5 minutes later Ana writes again on it (m2, which counts),
 *  and the tab has read it. */
async function thanksThenAnaAgain({ off } = {}) {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = mailbox(clock); const a = windowOn(tmp(), mail, clock, { off });
  await a.open();
  await a.press({ type: 'send', text: 'Thanks', all: true, answering: 'm1', pendingId: 'p1' });
  assert.strictEqual(a.last().type, 'sent');
  mail.appears('Thanks', T0 + 1000);
  await clock.to(T0 + 5 * MIN);
  mail.messages = [...mail.messages, msg('m2', { receivedDateTime: iso(clock.t), sentDateTime: iso(clock.t),
    uniqueBody: { contentType: 'text', content: 'One more thing: can you restart it?' } })];
  a.store.put(Object.assign(counting('m2'), { receivedDateTime: iso(clock.t) }));
  await clock.to(clock.t + 1000);
  await a.threads.refresh(); await settle();
  return { mail, a };
}

test('the same words to a newer message from another person are a new reply: they go, and that email stops counting', async () => {
  const { mail, a } = await thanksThenAnaAgain();
  await a.press({ type: 'send', text: 'Thanks', all: true, answering: 'm2', pendingId: 'p2' });
  assert.strictEqual(a.last().type, 'sent');
  assert.deepStrictEqual(mail.posts.map((p) => p.id), ['m1', 'm2']);
  assert.ok(!a.store.emails().some((r) => r.id === 'm2' && r.state === 'counting'), 'm2 no longer counts');
});

test('the same words again to the message they answered, or to his own reply, are that reply: sent, nothing posted', async () => {
  for (const answering of ['m1', 'r1']) {
    const { mail, a } = await thanksThenAnaAgain();
    await a.press({ type: 'send', text: 'Thanks', all: true, answering, pendingId: 'p2' });
    assert.strictEqual(a.last().type, 'sent', answering);
    assert.strictEqual(mail.posts.length, 1, answering);
  }
});

test("with this machine's clock behind Microsoft's, the same words again to the message they answered are still that reply", async () => {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = mailbox(clock); const a = windowOn(tmp(), mail, clock);
  // Microsoft's time for Ana's m1 is 5 minutes after this machine's time when the reply to it begins
  mail.messages = [msg('m1', { receivedDateTime: iso(T0 + 5 * MIN), sentDateTime: iso(T0 + 5 * MIN) })];
  await a.open();
  await a.press({ type: 'send', text: 'Thanks', all: true, answering: 'm1', pendingId: 'p1' });
  assert.strictEqual(a.last().type, 'sent');
  await clock.to(T0 + 2 * MIN);
  await a.press({ type: 'send', text: 'Thanks', all: true, answering: 'm1', pendingId: 'p2' });
  assert.deepStrictEqual(a.last(), { type: 'sent', pendingId: 'p1', answers: 'p2', text: 'Thanks' });
  assert.strictEqual(mail.posts.length, 1, 'no second POST');
});

test("a step that finds the record's lock held tries 5 more times 20 ms apart: a moment's hold is waited out, a long one isn't", async () => {
  for (const [holdMs, word, posts] of [[40, 'sent', 1], [300, 'failed', 0]]) {
    ui.panels.length = 0;
    const clock = virtualClock(); clock.t = Date.now();   // the store's clock is the machine's: the lock is a fresh one
    const mail = mailbox(clock); const dir = tmp();
    const a = windowOn(dir, mail, clock);
    await a.open();
    // another window, a process of its own, holds the thread's reply lock
    const other = spawn(process.execPath, [path.join(__dirname, 'storeWriter.js'), dir, 'hold', String(holdMs)], { stdio: 'inherit' });
    const ended = new Promise((resolve) => other.on('exit', resolve));
    const lock = path.join(dir, 'pending', crypto.createHash('sha1').update('conv-1').digest('hex') + '.lock');
    while (!fs.existsSync(lock)) await new Promise((r) => setTimeout(r, 1));
    const began = Date.now();
    a.panel.webview._receive(SEND);   // the Send's step under the lock is taken, or given up, before this returns
    const took = Date.now() - began;
    await settle();
    assert.strictEqual(a.last().type, word, `held ${holdMs} ms`);
    assert.strictEqual(mail.posts.length, posts, `held ${holdMs} ms`);
    if (word === 'failed') {
      assert.deepStrictEqual([a.last().error, a.last().text], ['Not sent', 'On it.']);
      assert.ok(took >= 95 && took < 290, `given up after the retries, not at the lock's release: ${took} ms`);
    }
    assert.strictEqual(await ended, 0);
  }
});

/** a's reply p1 ('On it.') went out unclear, and b's tab follows it, looking; then b's page loads again with a Send
 *  of its own (pY) that never reached b's window. */
async function pageOutWhileFollowing({ cantLook = false, signedOut = false } = {}) {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = mailbox(clock); const dir = tmp();
  const a = windowOn(dir, mail, clock), b = windowOn(dir, mail, clock);
  await a.open();
  mail.plan.push(() => Promise.reject(named('GraphTimeout')));
  await a.press(SEND);
  await b.open();
  assert.deepStrictEqual([b.last().type, b.last().pendingId], ['checking', 'p1'], 'b follows p1');
  if (cantLook) { const read = mail.thread; mail.thread = async () => { mail.thread = read; throw named('Offline'); }; }
  if (signedOut) b.signedIn = false;
  const before = b.said().length;
  b.panel.webview._receive({ type: 'ready', out: { pendingId: 'pY', text: 'Other words', at: clock.t } });
  const words = (id) => b.said().slice(before).filter((m) => m.pendingId === id || m.answers === id);
  return { clock, mail, b, words };
}
const NOT_SENT_PY = { type: 'failed', error: 'Not sent', retry: false, pendingId: 'pY', answers: 'pY', text: 'Other words' };

test("a page loading again with a Send its tab never saw, while the tab follows another reply: that Send is looked for aside", async () => {
  const { clock, mail, words } = await pageOutWhileFollowing();
  await settle();
  assert.deepStrictEqual(words('pY').at(-1), NOT_SENT_PY, 'not on the thread: Not sent, with its text');
  mail.appears('On it.', clock.t + 1000);
  await clock.to(T0 + 5 * MIN);
  assert.strictEqual(words('p1').at(-1).type, 'sent', 'the reply the tab follows, undisturbed, ends as it did');
  assert.strictEqual(mail.posts.length, 1);
});

test('that Send aside, with no sign-in when the page loads: looked for once signed in again, aside still', async () => {
  const { clock, mail, b, words } = await pageOutWhileFollowing({ signedOut: true });
  await settle();
  assert.deepStrictEqual(words('pY'), [], "it can't look yet: nothing said of it");
  b.signedIn = true;
  await b.threads.refresh(); await settle();
  assert.deepStrictEqual(words('pY').at(-1), NOT_SENT_PY);
  mail.appears('On it.', clock.t + 1000);
  await clock.to(T0 + 5 * MIN);
  assert.strictEqual(words('p1').at(-1).type, 'sent', 'the reply the tab follows, undisturbed, ends as it did');
  assert.strictEqual(mail.posts.length, 1);
});

test("that Send aside, when it can't be looked for: Retry is offered, and looks again aside", async () => {
  const { clock, mail, b, words } = await pageOutWhileFollowing({ cantLook: true });
  await settle();
  const offered = words('pY').at(-1);
  assert.deepStrictEqual([offered.type, offered.error, offered.retry, offered.attempt],
    ['failed', 'Not sent (could not check whether the first try went out)', true, 1]);
  await b.press({ type: 'retry', pendingId: 'pY', attempt: 1 });
  assert.deepStrictEqual(words('pY').at(-1), NOT_SENT_PY);
  mail.appears('On it.', clock.t + 1000);
  await clock.to(T0 + 5 * MIN);
  assert.strictEqual(words('p1').at(-1).type, 'sent', 'the reply the tab follows, undisturbed, ends as it did');
  assert.strictEqual(mail.posts.length, 1);
});

test('a page loaded again with a Send its window never wrote down looks for it: found is sent, else Not sent with the text', async () => {
  ui.panels.length = 0;
  const clock = virtualClock();
  let mail = mailbox(clock);
  let w = windowOn(tmp(), mail, clock);
  mail.appears('On it.', T0 + 1000);
  await clock.to(T0 + 30000);
  await w.open({ pendingId: 'p1', text: 'On it.', at: T0 });
  assert.deepStrictEqual(w.last(), { type: 'sent', pendingId: 'p1', answers: 'p1', text: 'On it.' });
  mail = mailbox(clock);
  w = windowOn(tmp(), mail, clock);
  await w.open({ pendingId: 'p2', text: 'Restarting it now.', at: T0 });
  assert.deepStrictEqual(w.last(), { type: 'failed', error: 'Not sent', retry: false, pendingId: 'p2', answers: 'p2', text: 'Restarting it now.' });
  assert.strictEqual(mail.posts.length, 0);
  // it can't be looked for: Retry, which looks; what it answered is not known here, so not found is Not sent, and
  // Send works
  mail = mailbox(clock);
  w = windowOn(tmp(), mail, clock);
  const thread = mail.thread;
  mail.thread = async () => { throw named('Offline'); };
  await w.open({ pendingId: 'p3', text: 'Restarting it now.', at: T0 });
  assert.deepStrictEqual([w.last().type, w.last().error, w.last().retry, w.last().attempt], ['failed', 'Not sent (could not check whether the first try went out)', true, 1]);
  mail.thread = thread;
  await w.press(retryOf(w));
  assert.deepStrictEqual(w.last(), { type: 'failed', error: 'Not sent', retry: false, pendingId: 'p3', answers: 'p3', text: 'Restarting it now.' });
  assert.strictEqual(mail.posts.length, 0);
});

test('a headers read that fails just after a sent reply keeps the box', async () => {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = mailbox(clock);
  const w = windowOn(tmp(), mail, clock);
  await w.open();
  await w.press(SEND);
  assert.strictEqual(w.last().type, 'sent');
  mail.messages = [...mail.messages, msg('m2', { from: KIM, receivedDateTime: iso(T0 + MIN) })];
  mail.headers = async () => { throw named('Offline'); };
  await w.threads.refresh();
  assert.strictEqual((lastThread(w.panel).reply || {}).answering, 'm1', 'what the box answers stays');
  // read again later, the newer email is the target, and not "newer" than a reply he just sent
  mail.headers = async () => [];
  await w.threads.refresh();
  assert.deepStrictEqual([lastThread(w.panel).reply.answering, lastThread(w.panel).reply.newer], ['m2', false]);
});

test("a window watching another's reply looks on while the record's 2 minutes run, begun again when its POST turned unclear", async () => {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = mailbox(clock); const dir = tmp();
  const a = windowOn(dir, mail, clock), b = windowOn(dir, mail, clock);
  await a.open();
  const first = deferred();
  mail.plan.push(() => first.p);                  // a's POST: no answer yet
  await a.press(SEND);
  await clock.to(T0 + 5000);
  await b.open();                                 // b looks for a's reply
  await clock.to(T0 + 30000);
  first.reject(named('GraphTimeout'));            // a's POST times out: its 2 minutes begin now
  await settle();
  await clock.to(T0 + 121000);
  if (offersRetry(b)) await b.press(retryOf(b));
  mail.appears('On it.', T0 + 1000);              // a's POST had gone; Sent Items shows it now
  await clock.to(T0 + 160000);
  assert.strictEqual(mail.posts.length, 1, 'one POST of one reply');
  assert.deepStrictEqual([a.last().type, b.last().type], ['sent', 'sent']);
});

test("a Retry offered before its attempt's POST turned unclear posts nothing once that attempt's 2 minutes begin again", async () => {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = mailbox(clock); const dir = tmp();
  const a = windowOn(dir, mail, clock), b = windowOn(dir, mail, clock);
  await a.open();
  const first = deferred();
  mail.plan.push(() => first.p);                  // a's POST has no answer for over 2 minutes (its window was asleep)
  await a.press(SEND);
  await clock.to(T0 + 5000);
  await b.open();
  await clock.to(T0 + 125000);
  assert.ok(offersRetry(b), "b looked for a's reply for its 2 minutes");
  first.reject(named('GraphTimeout'));            // a's POST turns unclear: its 2 minutes begin now
  await settle();
  await b.press(retryOf(b));                      // b has not heard: its Retry looks, finds nothing, and posts nothing
  assert.strictEqual(mail.posts.length, 1);
  assert.deepStrictEqual([b.last().type, b.last().attempt], ['checking', 1], 'b follows that attempt again');
  mail.appears('On it.', T0 + 1000);
  await clock.to(T0 + 300000);
  assert.strictEqual(mail.posts.length, 1);
  assert.deepStrictEqual([a.last().type, b.last().type], ['sent', 'sent']);
});

test('a Retry takes the next attempt only from the one it was offered for, as the record says when it takes it', async () => {
  const { clock, mail, a } = await afterUnclear();
  const read = deferred();
  mail.held = read.p;                             // a's Retry looks, slowly
  a.panel.webview._receive(retryOf(a));
  await settle();
  // meanwhile the record moved on to attempt 2, written as past its 2 minutes too: only the attempt number tells
  assert.ok(a.store.update('conv-1', (r) => Object.assign({}, r, { attempt: 2, triedAt: clock.t - 3 * MIN })).ok);
  read.resolve(); await settle();
  assert.strictEqual(mail.posts.length, 1, 'a posts nothing');
  assert.deepStrictEqual([a.last().type, a.last().attempt, a.store.pending('conv-1').attempt], ['failed', 2, 2], 'a answers for attempt 2');
});

test('with no sign-in, a tab whose reply has left the record keeps what it shows', async () => {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = mailbox(clock); const dir = tmp();
  const a = windowOn(dir, mail, clock), b = windowOn(dir, mail, clock);
  await a.open();
  mail.plan.push(() => new Promise(() => {}));    // a's POST is out
  await a.press(SEND);
  await b.open();
  assert.strictEqual(b.last().type, 'checking');
  b.signedIn = false;
  // another reply has the record now
  assert.ok(b.store.update('conv-1', (r) => Object.assign({}, r, { pendingId: 'c1', text: 'Other words', startedAt: clock.t, triedAt: clock.t })).ok);
  await clock.to(T0 + 60000);                     // b's look ends at its next round
  assert.strictEqual(b.last().type, 'checking', 'b keeps what it shows');
  assert.ok(!b.said().some((m) => m.type === 'failed'));
  b.signedIn = true;
  await b.threads.refresh(); await settle();      // signed in again: its reply is not on record; its Retry looks first
  assert.deepStrictEqual([b.last().type, b.last().retry, b.last().pendingId], ['failed', true, 'p1']);
  assert.strictEqual(mail.posts.length, 1);
});

test('a Send of the words of the reply a tab follows, pressed while it looks, is answered as that reply', async () => {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = mailbox(clock); const dir = tmp();
  const a = windowOn(dir, mail, clock), b = windowOn(dir, mail, clock);
  await a.open();
  mail.plan.push(() => new Promise(() => {}));    // a's POST is out
  await a.press(SEND);
  await b.open();                                 // b follows it
  await b.press({ type: 'send', text: 'On it.', all: true, answering: 'm1', pendingId: 'b1' });
  assert.deepStrictEqual([b.last().type, b.last().pendingId, b.last().answers], ['checking', 'p1', 'b1']);
  assert.strictEqual(mail.posts.length, 1);
});

test("an open tab's reads start no look for another window's reply; a store change does", async () => {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = mailbox(clock); const dir = tmp();
  const a = windowOn(dir, mail, clock), b = windowOn(dir, mail, clock);
  await a.open(); await b.open();
  mail.plan.push(() => new Promise(() => {}));
  await a.press(SEND);
  await clock.to(T0 + 10000);
  await b.threads.refresh(); await settle();      // b's next check reads its tab again
  assert.deepStrictEqual(b.said(), [], 'a read is no reason to look');
  b.threads.recount(); await settle();            // the store changed: a's reply is out
  assert.deepStrictEqual([b.last().type, b.last().pendingId], ['checking', 'p1']);
});

test('Microsoft busy for over a minute: Not sent at once, and no window takes it up', async () => {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = mailbox(clock); const dir = tmp();
  const a = windowOn(dir, mail, clock), b = windowOn(dir, mail, clock);
  await a.open();
  mail.plan.push(() => Promise.reject(gerr(429, 'Slow down', 150000)));
  await a.press(SEND);
  assert.deepStrictEqual(a.last(), { type: 'failed', error: BUSY, retry: false, pendingId: 'p1', answers: 'p1', text: 'On it.' });
  await clock.to(T0 + 5000);
  await b.open();
  await clock.to(T0 + 200000);
  if (offersRetry(b)) await b.press(retryOf(b));
  await clock.to(T0 + 300000);
  assert.strictEqual(mail.posts.length, 1);
});

test('after a 429 the record has the next attempt and its time before the second POST; a try that lost its attempt posts no more', async () => {
  ui.panels.length = 0;
  let clock = virtualClock(); let mail = mailbox(clock);
  let w = windowOn(tmp(), mail, clock);
  await w.open();
  const seen = [];
  const record = () => { const r = w.store.pending('conv-1'); seen.push([r.attempt, r.triedAt - T0]); };
  mail.plan.push(() => { record(); return Promise.reject(gerr(429, 'Slow down', 30000)); }, () => { record(); return Promise.resolve(); });
  await w.press(SEND);
  await clock.to(T0 + 30000);
  assert.deepStrictEqual(seen, [[1, 0], [2, 30000]]);
  assert.strictEqual(w.last().type, 'sent');
  // the attempt is another's by the time the wait is over: no second POST, and the tab follows the record
  clock = virtualClock(); mail = mailbox(clock);
  w = windowOn(tmp(), mail, clock);
  await w.open();
  mail.plan.push(() => Promise.reject(gerr(429, 'Slow down', 30000)));
  await w.press(SEND);
  await clock.to(T0 + 10000);
  w.store.update('conv-1', (r) => Object.assign({}, r, { attempt: 2, triedAt: clock.t }));
  await clock.to(T0 + 30000);
  assert.strictEqual(mail.posts.length, 1);
  assert.deepStrictEqual([w.last().type, w.last().attempt], ['checking', 2]);
});

// ---- a 503 (note 320): Microsoft may have taken the reply all the same, so it is looked for as after a timeout; only when
// it isn't there at the end of its 2 minutes does its try post it once more, by itself, as the next attempt

const busy = () => Promise.reject(gerr(503, 'Busy', 5000));
const minutesOf = (mail) => mail.posts.map((p) => (p.at - T0) / MIN);
const countsStill = (w, id) => w.store.emails().some((r) => r.id === id && r.state === 'counting');

/** A window whose Send, at T0, was answered with a 503: its tab looks for the reply. `next`: what the POSTs after it do.
 *  With `gone`, its process ends just then: nothing it waits for comes. */
async function afterBusy({ next = [], gone = false, off } = {}) {
  ui.panels.length = 0;
  const dir = tmp(); const clock = virtualClock(); const mail = mailbox(clock);
  const w = windowOn(dir, mail, gone ? { ...clock, sleep: () => new Promise(() => {}) } : clock, { off });
  w.store.put(counting('m1'));
  await w.open();
  mail.plan.push(busy, ...next);
  await w.press(SEND);
  assert.deepStrictEqual([w.last().type, w.last().attempt, mail.posts.length], ['checking', 1, 1]);
  return { dir, clock, mail, w };
}

test('a reply that Microsoft took with a 503 goes once: found on its thread, it is sent, and the thread stops counting', async () => {
  const { clock, mail, w } = await afterBusy();
  await clock.to(T0 + 20000);
  mail.appears('On it.', T0 + 1000);
  await clock.to(T0 + 30000);
  assert.deepStrictEqual(w.last(), { type: 'sent', pendingId: 'p1', answers: 'p1', text: 'On it.' });
  assert.ok(!countsStill(w, 'm1'));
  await clock.to(T0 + 6 * MIN);
  assert.deepStrictEqual(minutesOf(mail), [0]);
});

test("a reply that isn't on its thread 2 minutes after a 503 is posted once more by itself, its next attempt on record before it leaves", async () => {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = graphMailbox(clock); const w = windowOn(tmp(), mail, clock);
  await w.open();
  const seen = [];
  const record = () => { const r = w.store.pending('conv-1'); seen.push([r.attempt, r.triedAt - T0]); };
  mail.answers.push(async () => { record(); return { status: 503, headers: { 'Retry-After': '5' } }; }, async () => { record(); return 202; });
  await w.press(SEND);
  await clock.to(T0 + 2 * MIN - 1);
  assert.deepStrictEqual(minutesOf(mail), [0], 'not within its 2 minutes');
  await clock.to(T0 + 2 * MIN);
  assert.deepStrictEqual(minutesOf(mail), [0, 2]);
  assert.deepStrictEqual(seen, [[1, 0], [2, 2 * MIN]]);
  assert.deepStrictEqual(w.said().map((m) => m.type), ['checking', 'sent']);
  await clock.to(T0 + 10 * MIN);
  assert.strictEqual(mail.posts.length, 2);
});

test('while that second POST is out no look runs beside it, and a page that loads again is told that it is being checked', async () => {
  const post = deferred();
  const { clock, mail, w } = await afterBusy({ next: [() => post.p] });
  await clock.to(T0 + 2 * MIN);
  assert.deepStrictEqual(minutesOf(mail), [0, 2]);
  const reads = mail.reads, said = w.said().length;
  w.threads.recount(); await settle();            // the store changed
  await w.press({ type: 'ready', out: { pendingId: 'p1', text: 'On it.', at: T0 } });   // its page loads again
  await clock.to(T0 + 2 * MIN + 20000);
  assert.strictEqual(mail.reads, reads, 'nothing is looked for');
  const words = w.said().slice(said);
  assert.ok(words.length && words.every((m) => m.type === 'checking' && m.pendingId === 'p1'), JSON.stringify(words));
  post.reject(named('GraphTimeout')); await settle();   // unknown again: its own 2 minutes begin now
  assert.deepStrictEqual([w.last().type, w.last().attempt], ['checking', 2]);
  await clock.to(T0 + 4 * MIN + 20000);
  assert.deepStrictEqual([w.last().type, w.last().error, w.last().retry, w.last().attempt], ['failed', 'Not sent', true, 2]);
  assert.strictEqual(mail.posts.length, 2, 'the next one is his to press');
});

test('after a 503 the reply goes on without its tab: found, it is settled; not found, it is posted once more', async () => {
  for (const went of [true, false]) {
    const { clock, mail, w } = await afterBusy();
    await clock.to(T0 + 5000);
    w.panel.dispose();                            // he opened another email, which closes this one's tab
    if (went) mail.appears('On it.', T0 + 1000);
    await clock.to(T0 + 3 * MIN);
    assert.deepStrictEqual(minutesOf(mail), went ? [0] : [0, 2]);
    assert.strictEqual(w.store.pending('conv-1').settled, 'sent');
    assert.ok(!countsStill(w, 'm1'), 'the thread stops counting');
  }
});

test('a tab that only follows a reply looks no more once it has closed', async () => {
  const { dir, clock, mail } = await afterBusy({ next: [() => new Promise(() => {})] });
  const b = windowOn(dir, mail, clock);
  await b.open();
  assert.strictEqual(b.last().type, 'checking');
  b.panel.dispose();
  const reads = mail.reads;
  await clock.to(T0 + 30000);
  assert.strictEqual(mail.reads - reads, 2, "the sender's own two looks, at 15 and 30 s");
});

test('a reply refused after its tab closed keeps its words: its thread, opened again, offers Retry at once', async () => {
  const { clock, mail, w } = await afterBusy({ next: [() => Promise.reject(gerr(429, 'Slow down', 5000))] });
  await clock.to(T0 + 5000);
  w.panel.dispose();
  await clock.to(T0 + 2 * MIN + 10000);
  assert.deepStrictEqual(minutesOf(mail), [0, 2]);
  await w.open();
  assert.deepStrictEqual(w.last(), { type: 'failed', error: 'Not sent', retry: true, pendingId: 'p1', text: 'On it.', attempt: 2, startedAt: T0 });
  await w.press(retryOf(w));
  assert.strictEqual(w.last().type, 'sent');
  assert.strictEqual(mail.posts.length, 3);
});

test('one refused after its tab closed, with its thread open again by then, is told there, with why', async (t) => {
  const shown = noticesFrom(t);
  const { clock, mail, w } = await afterBusy({ next: [() => Promise.reject(gerr(429, 'Slow down', 5000))] });
  await clock.to(T0 + 5000);
  w.panel.dispose();
  await clock.to(T0 + 10000);
  await w.open();                                 // it follows the reply
  assert.deepStrictEqual([w.last().type, w.last().pendingId], ['checking', 'p1']);
  await clock.to(T0 + 2 * MIN + 15000);
  assert.deepStrictEqual(minutesOf(mail), [0, 2]);
  assert.deepStrictEqual(w.last(), { type: 'failed', error: 'Not sent: Slow down', retry: false, pendingId: 'p1', text: 'On it.' });
  assert.strictEqual(w.store.pending('conv-1').settled, 'refused');
  assert.deepStrictEqual(shown, [], 'and in no notice');
});

test("one refused while its thread's new tab isn't on it yet, or is on another reply, keeps its words for that tab", async (t) => {
  const shown = noticesFrom(t);
  // the new tab's page hasn't loaded
  let { clock, mail, w } = await afterBusy({ next: [() => Promise.reject(gerr(429, 'Slow down', 5000))] });
  await clock.to(T0 + 5000);
  w.panel.dispose();
  await clock.to(T0 + 2 * MIN - 1000);
  w.panel = w.threads.open('conv-1').panel;
  await clock.to(T0 + 2 * MIN);
  assert.deepStrictEqual([minutesOf(mail), w.said()], [[0, 2], []]);
  await w.press({ type: 'ready' });
  assert.ok(offersRetry(w));
  assert.deepStrictEqual([w.last().pendingId, w.last().text], ['p1', 'On it.']);
  // its page kept a Send of its own, which is still being looked for
  ({ clock, mail, w } = await afterBusy({ next: [() => Promise.reject(gerr(429, 'Slow down', 5000))] }));
  await clock.to(T0 + 5000);
  w.panel.dispose();
  await clock.to(T0 + 2 * MIN - 1000);
  w.panel = w.threads.open('conv-1').panel;
  await w.threads.refresh();                      // its thread is read, so that the next read is the look's
  const read = deferred();
  mail.held = read.p;
  await w.press({ type: 'ready', out: { pendingId: 'p9', text: 'Other words', at: T0 - MIN } });
  await clock.to(T0 + 2 * MIN);
  assert.deepStrictEqual([minutesOf(mail), w.last().type, w.last().pendingId], [[0, 2], 'checking', 'p9']);
  read.resolve(); await settle();
  assert.deepStrictEqual([w.last().type, w.last().pendingId, w.last().retry], ['failed', 'p9', false]);
  w.threads.recount(); await settle();            // the store changed
  assert.ok(offersRetry(w));
  assert.deepStrictEqual([w.last().pendingId, w.last().text], ['p1', 'On it.']);
  assert.deepStrictEqual(shown, [], 'that tab says so, no notice');
});

// ---- a reply that fails with its tab closed or out of view (note 320): he doesn't see its page, so a notice says it

/** The notices shown from here on, each its text and then its buttons. `pressed`: the button he presses on each, or a
 *  promise of it (none: he leaves it there). */
function noticesFrom(t, pressed) {
  const shown = [];
  ui.answerError = (text, buttons) => { shown.push([text, ...buttons]); return pressed; };
  t.after(() => { ui.answerError = undefined; });
  return shown;
}

const closes = (panel) => panel.dispose();                   // he opened another email
const goesOutOfView = (panel) => panel._setView(false, false);   // he turned to another tab beside it

/** A window whose Send is on its way as he leaves its tab, which `leave`s then. `fails(e)`: how its POST then ends; none,
 *  Microsoft took it. `over`: what the email it answers has. */
async function leftAsItSends(leave = closes, over = {}) {
  ui.panels.length = 0;
  const dir = tmp(); const clock = virtualClock(); const mail = mailbox(clock);
  mail.messages = [msg('m1', over)];
  const w = windowOn(dir, mail, clock);
  await w.open();
  const post = deferred();
  mail.plan.push(() => post.p);
  await w.press(SEND);
  leave(w.panel);
  return { dir, clock, mail, w, fails: async (e) => { if (e) post.reject(e); else post.resolve(); await settle(); } };
}
const unread = async () => { throw named('Offline'); };   // a thread that can't be read
const REPLY = 'our reply to the email "Nightly job failed"';

test('a reply refused with its tab closed is told in a notice: its email, why, and that its text is kept', async (t) => {
  const shown = noticesFrom(t);
  for (const [e, how] of [
    [gerr(400, 'The mailbox is full'), ': The mailbox is full.'],
    [gerr(429, 'Slow down', 90000), ': Microsoft is busy. Try again in a minute.'],
    [gerr(403, 'Access is denied'), ". This Microsoft login can't send mail."],
  ]) {
    const { fails } = await leftAsItSends();
    assert.deepStrictEqual(shown, [], 'not while it is on its way');
    await fails(e);
    assert.deepStrictEqual(shown.splice(0), [[`Y${REPLY} wasn't sent${how} Its text is kept.`, 'Open']]);
  }
  // and when its record can't be written just then (another window holds the lock)
  const { w, fails } = await leftAsItSends();
  w.store.update = () => ({ ok: false });
  await fails(gerr(400, 'The mailbox is full'));
  assert.deepStrictEqual(shown, [[`Y${REPLY} wasn't sent: The mailbox is full. Its text is kept.`, 'Open']]);
});

test("one refused with its tab out of view is told in a notice too, whose Open brings that tab back, with why and Retry", async (t) => {
  const pressed = deferred(), shown = noticesFrom(t, pressed.p);
  const { mail, w, fails } = await leftAsItSends(goesOutOfView);
  await fails(gerr(400, 'The mailbox is full'));
  assert.deepStrictEqual(shown, [[`Y${REPLY} wasn't sent: The mailbox is full. Its text is kept.`, 'Open']]);
  w.threads.recount(); await settle();            // the store changed
  assert.deepStrictEqual(w.last(), { type: 'failed', error: 'Not sent: The mailbox is full', retry: true, pendingId: 'p1',
    answers: 'p1', text: 'On it.', attempt: 1, startedAt: T0 });
  const retry = retryOf(w);
  pressed.resolve('Open'); await settle();
  assert.deepStrictEqual([w.panel.disposed, w.panel.active, ui.panels.length], [false, true, 1]);
  await w.press(retry);
  assert.deepStrictEqual([w.last().type, mail.posts.length], ['sent', 2]);
});

test("its words are on record, for the next email he opens closes that tab: its thread, opened again, offers Retry with them", async (t) => {
  noticesFrom(t);
  const { w, fails } = await leftAsItSends(goesOutOfView);
  await fails(gerr(400, 'The mailbox is full'));
  w.threads.open('conv-2');
  assert.ok(w.panel.disposed);
  await w.open();
  assert.ok(offersRetry(w));
  assert.deepStrictEqual([w.last().pendingId, w.last().text], ['p1', 'On it.']);
});

test("one refused while its thread's new tab, which follows it, is out of view is told in a notice, and keeps its words for that tab", async (t) => {
  const shown = noticesFrom(t);
  const { clock, w } = await afterBusy({ next: [() => Promise.reject(gerr(429, 'Slow down', 5000))] });
  await clock.to(T0 + 5000);
  w.panel.dispose();
  await clock.to(T0 + 10000);
  await w.open();
  goesOutOfView(w.panel);
  await clock.to(T0 + 2 * MIN + 15000);
  assert.deepStrictEqual(shown, [[`Y${REPLY} wasn't sent: Slow down. Its text is kept.`, 'Open']]);
  assert.ok(offersRetry(w));
});

test("one that isn't on its thread after its 2 minutes is told then; one that couldn't be looked for, that it couldn't", async (t) => {
  const shown = noticesFrom(t);
  for (const leave of [closes, goesOutOfView]) {
    for (const [reads, said] of [[true, `Y${REPLY} wasn't sent. Its text is kept.`], [false, `Couldn't check whether y${REPLY} went out. Its text is kept.`]]) {
      const { clock, mail, fails } = await leftAsItSends(leave);
      if (!reads) mail.thread = unread;
      await fails(named('GraphTimeout'));
      await clock.to(T0 + 2 * MIN - 1);
      assert.deepStrictEqual(shown, [], 'it is still looked for');
      await clock.to(T0 + 2 * MIN);
      assert.deepStrictEqual(shown.splice(0), [[said, 'Open']]);
      await clock.to(T0 + 10 * MIN);
      assert.deepStrictEqual(shown, [], 'once');
    }
  }
});

test('so is one whose look a lost or a new sign-in calls off: nobody looks for it any more', async (t) => {
  const shown = noticesFrom(t);
  const lost = (w) => { w.signedIn = false; }, anew = (w) => w.signInAgain();
  for (const [leave, signIn] of [[closes, lost], [closes, anew], [goesOutOfView, lost]]) {
    const { clock, w, fails } = await leftAsItSends(leave);
    await fails(named('GraphTimeout'));
    signIn(w);
    await clock.to(T0 + 10 * MIN);
    assert.deepStrictEqual(shown.splice(0), [[`Couldn't check whether y${REPLY} went out. Its text is kept.`, 'Open']]);
  }
});

test('a tab out of view looks on with the new sign-in: it is told once that look is over, as that one went', async (t) => {
  const shown = noticesFrom(t);
  for (const went of [false, true]) {
    const { clock, mail, w, fails } = await leftAsItSends(goesOutOfView);
    await fails(named('GraphTimeout'));
    w.signInAgain();
    await clock.to(T0 + 2 * MIN - 1);
    assert.deepStrictEqual([w.last().type, shown], ['checking', []]);
    if (went) mail.appears('On it.', T0 + 1000);
    await clock.to(T0 + 10 * MIN);
    assert.strictEqual(w.last().type, went ? 'sent' : 'failed');
    assert.deepStrictEqual(shown, went ? [] : [[`Y${REPLY} wasn't sent. Its text is kept.`, 'Open']]);
    shown.length = 0;
  }
});

test("the notice's Open opens its email, which offers Retry with the words", async (t) => {
  const pressed = deferred();
  noticesFrom(t, pressed.p);
  const { mail, w, fails } = await leftAsItSends();
  await fails(gerr(400, 'The mailbox is full'));
  assert.ok(ui.panels.every((p) => p.disposed), 'nothing opens by itself');
  pressed.resolve('Open'); await settle();
  w.panel = ui.panels.at(-1);
  assert.ok(!w.panel.disposed);
  await w.press({ type: 'ready' });
  assert.ok(offersRetry(w));
  assert.deepStrictEqual([w.last().pendingId, w.last().text], ['p1', 'On it.']);
  await w.press(retryOf(w));
  assert.deepStrictEqual([w.last().type, mail.posts.length], ['sent', 2]);
});

test("a notice he closes opens nothing, nor does Open once that mailbox isn't the window's: Email off, signed out, or in as another", async (t) => {
  for (const [answer, meanwhile] of [[undefined, () => {}], ['Open', (w) => { w.threads.store = () => null; }],
    ['Open', (w) => { w.account = null; }], ['Open', (w) => { w.account = 'u2'; }]]) {
    const pressed = deferred();
    const shown = noticesFrom(t, pressed.p);
    const { w, fails } = await leftAsItSends();
    await fails(gerr(400, 'The mailbox is full'));
    assert.strictEqual(shown.length, 1);
    meanwhile(w);
    pressed.resolve(answer); await settle();
    assert.strictEqual(ui.panels.length, 1);
  }
});

test('a Retry that comes to nothing once he left its tab as it looked is told in a notice too', async (t) => {
  const shown = noticesFrom(t);
  const { clock, mail, dir } = await afterUnclear();
  /** His Retry in a window of its own, whose tab he leaves during its look; `meanwhile(w)`, and the look's end. */
  const retried = async (meanwhile, end, leave = closes) => {
    const w = windowOn(dir, mail, clock), read = deferred();
    await w.open();
    assert.ok(offersRetry(w));
    mail.held = read.p;
    await w.press(retryOf(w));
    assert.strictEqual(w.last().type, 'checking');
    leave(w.panel);
    meanwhile(w);
    end(read); await settle();
    return shown.splice(0);
  };
  const cantRead = (read) => read.reject(named('Offline')), notThere = (read) => read.resolve();
  for (const leave of [closes, goesOutOfView]) {
    assert.deepStrictEqual(await retried(() => {}, cantRead, leave), [[`Couldn't check whether y${REPLY} went out. Its text is kept.`, 'Open']]);
  }
  // not on the thread, but its record can't be written: nothing is posted
  assert.deepStrictEqual(await retried((w) => { w.store.update = () => ({ ok: false }); }, notThere), [[`Y${REPLY} wasn't sent. Its text is kept.`, 'Open']]);
  assert.strictEqual(mail.posts.length, 1);
  // another window took the reply on meanwhile: that one says how it goes
  assert.deepStrictEqual(await retried((w) => w.store.update('conv-1', (r) => ({ ...r, triedAt: clock.t })), cantRead), []);
});

test('no notice for a reply that went, one whose tab is in view, or one no longer on record as its window left it', async (t) => {
  const shown = noticesFrom(t);
  let s = await leftAsItSends();
  await s.fails();                                // Microsoft took it
  s = await leftAsItSends();
  await s.fails(named('GraphTimeout'));
  s.mail.appears('On it.', T0 + 1000);          // it is on its thread
  await s.clock.to(T0 + 10 * MIN);
  assert.strictEqual(s.w.store.pending('conv-1').settled, 'sent');
  // its tab says it, once
  const open = await afterBusy({ next: [() => Promise.reject(gerr(400, 'The mailbox is full'))] });
  await open.clock.to(T0 + 3 * MIN);
  open.w.threads.recount(); await settle();       // the store changed
  assert.deepStrictEqual(open.w.said().filter((m) => m.type === 'failed').map((m) => m.error), ['Not sent: The mailbox is full']);
  // another window found it on its thread, and this one can't look any more
  s = await leftAsItSends();
  await s.fails(named('GraphTimeout'));
  s.w.signedIn = false; s.w.store.update('conv-1', (r) => ({ ...r, settled: 'sent', settledAt: s.clock.t }));
  await s.clock.to(T0 + 10 * MIN);
  // signed out: the folder is wiped, his words with it
  s = await leftAsItSends();
  await s.fails(named('GraphTimeout'));
  s.w.signedIn = false; s.w.store.wipe();
  await s.clock.to(T0 + 10 * MIN);
  // Email switched off
  s = await leftAsItSends();
  await s.fails(named('GraphTimeout'));
  s.w.threads.store = () => null;
  await s.clock.to(T0 + 10 * MIN);
  // another window's Retry has the next attempt, and other words of his took its place
  for (const press of [(b) => retryOf(b), () => ({ type: 'send', text: 'B text', all: true, answering: 'm1', pendingId: 'b1' })]) {
    const { clock, a, b, mail, answer } = await atTheEnd([() => new Promise(() => {})]);
    a.panel.dispose();
    await b.press(press(b));
    assert.strictEqual(mail.posts.length, 2);
    await answer();
    await clock.to(T0 + 3 * MIN);
  }
  assert.deepStrictEqual(shown, []);
});

test("a tab that only followed the reply, closed too, tells nothing: the window it was sent in does", async (t) => {
  const shown = noticesFrom(t);
  const { dir, clock, mail, fails } = await leftAsItSends();
  const b = windowOn(dir, mail, clock);
  await b.open();
  assert.strictEqual(b.last().type, 'checking');
  b.panel.dispose();
  await fails(named('GraphTimeout'));
  await clock.to(T0 + 10 * MIN);
  assert.strictEqual(shown.length, 1);
});

test("nothing in a notice's subject or reason is a link, which VS Code would make of [words](command:…), and a long one is cut", async (t) => {
  const link = /\[([^\]]+)\]\(((?:https?:\/\/|command:|file:)[^)\s]+)(?: (["'])(.+?)(\3))?\)/i;   // VS Code's own pattern (1.148)
  const evil = '[See the log](command:workbench.action.quit)';
  assert.match(evil, link);
  const shown = noticesFrom(t);
  const { fails } = await leftAsItSends(closes, { subject: 'RE: ' + evil + ' and more'.repeat(20) });
  await fails(gerr(400, '[Read more](https://example.com/x)'));
  const [text] = shown[0];
  assert.doesNotMatch(text, link);
  assert.match(text, /^Your reply to the email "\[See the log\]\u2060\(command:workbench\.action\.quit\)( and more)+ and…" wasn't sent: \[Read more\]/);
  assert.ok(/"(.*)"/.exec(text)[1].length <= 81, text);   // 80, and the sign that breaks the link
});

test('a window that goes within the 2 minutes after a 503 sends nothing more: another offers Retry once they are over', async () => {
  const { dir, clock, mail } = await afterBusy({ gone: true });
  const b = windowOn(dir, mail, clock);
  await clock.to(T0 + 10000);
  await b.open();
  assert.strictEqual(b.last().type, 'checking');
  await clock.to(T0 + 2 * MIN - 1);
  assert.strictEqual(b.last().type, 'checking');
  await clock.to(T0 + 10 * MIN);
  assert.ok(offersRetry(b));
  assert.deepStrictEqual(minutesOf(mail), [0]);
});

test('signed out within the 2 minutes after a 503, nothing more is posted; signed in again, it is looked for and Retry is offered', async () => {
  const { clock, mail, w } = await afterBusy();
  await clock.to(T0 + 20000);
  w.signedIn = false;
  await clock.to(T0 + 5 * MIN);
  assert.deepStrictEqual(minutesOf(mail), [0]);
  assert.strictEqual(w.last().type, 'checking', "it can't say how it went");
  w.signedIn = true; w.signInAgain();
  await w.threads.refresh(); await settle();
  assert.ok(offersRetry(w));
  assert.deepStrictEqual(minutesOf(mail), [0]);
});

/** Two windows at the end of a reply's 2 minutes after a 503: b, which follows it, has looked and offers Retry, while
 *  a's own last look is still under way, until `answer()`. `next`: what the POSTs after the first do. */
async function atTheEnd(next = []) {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = mailbox(clock); const dir = tmp();
  const own = Object.create(mail); let slow = null;   // a's view of the mailbox: its reads can be slow
  own.thread = async (id) => { if (slow) await slow.p; return mail.thread(id); };
  own.threadOf = async (id) => ({ messages: await own.thread(id), older: false });
  const a = windowOn(dir, own, clock), b = windowOn(dir, mail, clock);
  await a.open();
  mail.plan.push(busy, ...next);
  await a.press(SEND);
  await clock.to(T0 + 10000);
  await b.open();
  await clock.to(T0 + 2 * MIN - 1);
  slow = deferred();
  await clock.to(T0 + 2 * MIN);
  assert.ok(offersRetry(b) && a.last().type === 'checking' && mail.posts.length === 1);
  return { clock, mail, a, b, answer: async () => { slow.resolve(); slow = null; await settle(); } };
}

test("Retry pressed in another window at the end of the 2 minutes after a 503, before its own window has posted again: one second POST", async () => {
  const post = deferred();
  const { clock, mail, a, b, answer } = await atTheEnd([() => post.p]);
  await b.press(retryOf(b));
  assert.deepStrictEqual(minutesOf(mail), [0, 2]);
  await answer();                                 // a's look found nothing: the next attempt is b's
  await clock.to(T0 + 2 * MIN + 20000);
  assert.strictEqual(mail.posts.length, 2);
  assert.strictEqual(a.last().type, 'checking', "a follows b's");
  post.resolve(); await settle();
  a.threads.recount(); await clock.to(T0 + 10 * MIN);
  assert.deepStrictEqual([a.last().type, b.last().type, mail.posts.length], ['sent', 'sent', 2]);
});

test('and pressed just after its own window has posted again, it posts nothing and follows', async () => {
  const post = deferred();
  const { clock, mail, a, b, answer } = await atTheEnd([() => post.p]);
  const offered = retryOf(b);
  await answer();
  assert.deepStrictEqual(minutesOf(mail), [0, 2]);
  await b.press(offered);                         // b hasn't heard yet
  assert.deepStrictEqual([b.last().type, b.last().attempt], ['checking', 2]);
  post.resolve(); await settle();
  b.threads.recount(); await clock.to(T0 + 10 * MIN);
  assert.deepStrictEqual([a.last().type, b.last().type, mail.posts.length], ['sent', 'sent', 2]);
});

test('other words sent from another window at the end of the 2 minutes take over: the reply that met a 503 is not posted again', async () => {
  const { clock, mail, a, b, answer } = await atTheEnd();
  await b.press({ type: 'send', text: 'B text', all: true, answering: 'm1', pendingId: 'b1' });
  assert.deepStrictEqual(b.last(), { type: 'sent', pendingId: 'b1', answers: 'b1', text: 'B text' });
  await answer();
  await clock.to(T0 + 10 * MIN);
  assert.deepStrictEqual(mail.posts.map((p) => p.html), ['On it.', 'B text']);
  assert.deepStrictEqual([a.last().type, a.last().error, a.last().retry, a.last().pendingId], ['failed', 'Not sent', true, 'p1']);
});

test("and while their own POST is out, the first reply is looked for no longer: its window offers its Retry at once", async () => {
  const { a, b, mail, answer } = await atTheEnd([() => new Promise(() => {})]);
  await b.press({ type: 'send', text: 'B text', all: true, answering: 'm1', pendingId: 'b1' });
  assert.strictEqual(mail.posts.length, 2);
  await answer();
  assert.deepStrictEqual([a.last().type, a.last().error, a.last().retry, a.last().pendingId], ['failed', 'Not sent', true, 'p1']);
});

test("a look that a new sign-in cuts off is begun again under it: Not sent isn't said from what it found before", async () => {
  const { dir, clock, mail } = await afterBusy({ gone: true });
  const b = windowOn(dir, mail, clock);
  await b.open();
  await clock.to(T0 + 2 * MIN - 5000);            // b's looks at 105 s and before found nothing
  b.signInAgain();
  mail.appears('On it.', T0 + 1000);
  await clock.to(T0 + 2 * MIN);
  assert.ok(!b.said().some((m) => m.type === 'failed'), 'never Not sent');
  assert.strictEqual(b.last().type, 'sent');
});

// ---- a computer's clock that is off (note 320): the emails' times are Microsoft's, so a reply's record goes by the time
// there too, as each of its answers tells it (serverClock.js)

const AHEAD = 10 * MIN, BEHIND = -10 * MIN;

/** A window whose computer's clock is `off`: its thread is open, and reading it told the time at Microsoft. */
async function offBy(off) {
  ui.panels.length = 0;
  const dir = tmp(); const clock = virtualClock(); const mail = mailbox(clock);
  const w = windowOn(dir, mail, clock, { off });
  w.store.put(counting('m1'));
  await w.open();
  return { dir, clock, mail, w };
}

test('with the clock 10 minutes ahead, a reply that went though its POST failed is found on its thread, and goes once', async () => {
  for (const failed of [() => Promise.reject(named('Offline')), () => Promise.reject(named('GraphTimeout')), busy]) {
    const { clock, mail, w } = await offBy(AHEAD);
    mail.plan.push(() => { mail.appears('On it.', clock.t + 1000); return failed(); });
    await w.press(SEND);
    await clock.to(T0 + 3 * MIN);
    assert.deepStrictEqual([w.last().type, minutesOf(mail)], ['sent', [0]]);
  }
});

test('and one that shows on its thread only after its 2 minutes is found by its Retry', async () => {
  const { clock, mail, w } = await offBy(AHEAD);
  mail.plan.push(() => Promise.reject(named('Offline')));
  await w.press(SEND);
  await clock.to(T0 + 2 * MIN);
  assert.ok(offersRetry(w));
  mail.appears('On it.', T0 + 1000);
  await w.press(retryOf(w));
  assert.deepStrictEqual([w.last().type, minutesOf(mail)], ['sent', [0]]);
});

test("with the clock 10 minutes behind, his same words of 5 minutes ago aren't taken for the reply that never went", async () => {
  const { clock, mail, w } = await offBy(BEHIND);
  mail.appears('On it.', T0 - 5 * MIN);
  mail.plan.push(() => Promise.reject(named('Offline')));
  await w.press(SEND);
  await clock.to(T0 + 2 * MIN - 1);
  assert.strictEqual(w.last().type, 'checking');
  await clock.to(T0 + 2 * MIN);
  assert.ok(offersRetry(w));
});

test('a sent reply stops the count of what came before it, and of nothing after, though the clock is off', async () => {
  for (const off of [AHEAD, BEHIND]) {
    const { clock, mail, w } = await offBy(off);
    const came = (id, at) => w.store.put(Object.assign(counting(id), { receivedDateTime: iso(at) }));
    came('m2', T0 - MIN);
    const post = deferred();
    mail.plan.push(() => post.p);
    await w.press(SEND);
    await clock.to(T0 + 10000);
    came('m3', T0 + 5000);                        // Ana writes again before Microsoft answers his POST
    post.resolve(); await settle();
    assert.strictEqual(w.last().type, 'sent');
    assert.deepStrictEqual(['m1', 'm2', 'm3'].map((id) => countsStill(w, id)), [false, false, true], `off by ${off / MIN} minutes`);
  }
});

test('though the clock is off, the same words to a newer message go, and to the message they answered they are that reply', async () => {
  for (const off of [AHEAD, BEHIND]) {
    for (const [answering, posts] of [['m2', ['m1', 'm2']], ['m1', ['m1']]]) {
      const { mail, a } = await thanksThenAnaAgain({ off });
      await a.press({ type: 'send', text: 'Thanks', all: true, answering, pendingId: 'p2' });
      assert.strictEqual(a.last().type, 'sent');
      assert.deepStrictEqual(mail.posts.map((p) => p.id), posts, `off by ${off / MIN} minutes`);
    }
  }
});

test('a sent reply is known by its words for 10 minutes, whatever the clock says, and when it is put right meanwhile', async () => {
  for (const off of [AHEAD, BEHIND]) {
    for (const right of [false, true]) {
      const { clock, mail, w } = await offBy(off);
      await w.press(SEND);
      await clock.to(T0 + MIN);
      if (right) w.off = 0;
      await w.threads.refresh(); await settle();  // a check: Microsoft's answer tells the time again
      await clock.to(T0 + 10 * MIN);
      await w.press({ ...SEND, pendingId: 'p2' });
      assert.deepStrictEqual([w.last().type, w.last().answers, minutesOf(mail)], ['sent', 'p2', [0]], `off by ${off / MIN} minutes`);
      await clock.to(T0 + 11 * MIN);
      await w.press({ ...SEND, pendingId: 'p3' });
      assert.deepStrictEqual([w.last().type, w.last().answers, minutesOf(mail)], ['sent', 'p3', [0, 11]], `off by ${off / MIN} minutes`);
    }
  }
});

test("every time a reply's record has is Microsoft's, though the clock is off", async () => {
  for (const off of [AHEAD, BEHIND]) {
    ui.panels.length = 0;
    const clock = virtualClock(); const mail = graphMailbox(clock); const w = windowOn(tmp(), mail, clock, { off });
    await w.open();
    const seconds = () => { const r = w.store.pending('conv-1'); return [r.startedAt, r.triedAt, r.settledAt].map((t) => t && (t - T0) / 1000); };
    const seen = [];
    const after = (ms, v) => () => clock.sleep(ms).then(() => { seen.push(seconds()); return v; });
    mail.tokens.push(after(5000, 'token'), after(5000, 'token'));
    mail.answers.push(after(3000, { status: 503 }), after(3000, 400));
    await w.press(SEND);                          // the token at 5 s, the 503 at 8 s, the last look at 128 s
    await clock.to(T0 + MIN);
    seen.push(seconds());
    await clock.to(T0 + 3 * MIN);                 // the second POST's token at 133 s, its refusal at 136 s
    seen.push(seconds());
    assert.deepStrictEqual(seen, [[0, 0, undefined], [0, 5, undefined], [0, 8, undefined], [0, 128, undefined], [0, 133, undefined], [0, 133, 136]]);
  }
});

test("a Retry's attempt begins by the time at Microsoft, though the clock is off, from when it is pressed", async () => {
  for (const off of [AHEAD, BEHIND]) {
    const { clock, mail, w } = await offBy(off);
    mail.plan.push(() => Promise.reject(named('Offline')));
    await w.press(SEND);
    await clock.to(T0 + 2 * MIN);
    mail.tokens.push(() => clock.sleep(5000));
    await w.press(retryOf(w));                    // its POST waits for a token
    const r = w.store.pending('conv-1');
    assert.deepStrictEqual([mail.posts.length, r.attempt, r.triedAt - T0], [1, 2, 2 * MIN], `off by ${off / MIN} minutes`);
  }
});

test("other words go only after a look for the reply before them that began once its 2 minutes were over, though the clock is off", async () => {
  for (const off of [0, AHEAD, BEHIND]) {
    const { clock, mail, w } = await offBy(off);
    mail.plan.push(() => Promise.reject(named('Offline')));
    await w.press(SEND);
    await clock.to(T0 + 2 * MIN - 1000);
    const read = deferred();
    mail.held = read.p;
    const other = (pendingId) => w.press({ type: 'send', text: 'Other words', all: true, answering: 'm1', pendingId });
    await other('p2');                            // its look begins a second before the 2 minutes are over
    await clock.to(T0 + 2 * MIN + 1000);
    read.resolve(); await settle();               // and is answered a second after
    assert.strictEqual(w.said().find((m) => m.answers === 'p2').error, UNCLEAR, `off by ${off / MIN} minutes`);
    assert.deepStrictEqual(minutesOf(mail), [0]);
    await clock.to(T0 + 3 * MIN);
    await other('p3');
    assert.deepStrictEqual(minutesOf(mail), [0, 3], `off by ${off / MIN} minutes`);
  }
});

test("a thread's days, and the line about an email for its chat, go by this computer's clock", async () => {
  await withChat({ result: 'opened', filled: true }, async (specs) => {
    const { w } = await offBy(24 * 60 * MIN);     // a day ahead
    const { messages, reply } = threadPosts(w.panel).at(-1);
    assert.strictEqual(messages[0].when, 'Dec 5, 13:30');
    assert.match(reply.all.line, /email of Dec 5, 13:30/);
    await w.press({ type: 'askMessage', id: 'm1' });
    assert.deepStrictEqual(specs.map((s) => s.fill), ["About Ana Silva's email of Dec 5, 13:30: "]);
  });
});

test('a reply refused after its tab closed offers its Retry at once when its thread is opened again, though the clock is off', async () => {
  for (const off of [AHEAD, BEHIND]) {
    const { clock, mail, w } = await afterBusy({ off, next: [() => Promise.reject(gerr(429, 'Slow down', 5000))] });
    await clock.to(T0 + 5000);
    w.panel.dispose();
    await clock.to(T0 + 2 * MIN + 10000);
    assert.deepStrictEqual(minutesOf(mail), [0, 2]);
    assert.strictEqual(w.store.pending('conv-1').triedAt, T0);
    await w.open();
    assert.ok(offersRetry(w));
  }
});

test("a clock set forward since Microsoft's last answer doesn't end a reply's 2 minutes: neither other words nor a Retry post", async () => {
  const { dir, clock, mail, w } = await offBy(0);
  mail.plan.push(() => Promise.reject(named('Offline')));
  await w.press(SEND);
  await clock.to(T0 + 31000);
  w.off = AHEAD;
  await w.press({ type: 'send', text: 'Other words', all: true, answering: 'm1', pendingId: 'p2' });
  assert.deepStrictEqual([w.last().error, minutesOf(mail)], [UNCLEAR, [0]]);
  // a window that has had no answer yet knows only its computer's clock
  const b = windowOn(dir, mail, clock, { off: AHEAD });
  b.signedIn = false;
  await b.open();                                 // it can't look
  b.signedIn = true;
  await b.press({ type: 'retry', pendingId: 'p1', attempt: 1 });
  assert.deepStrictEqual([b.last().type, minutesOf(mail)], ['checking', [0]]);
  await clock.to(T0 + 2 * MIN - 1);
  assert.strictEqual(b.last().type, 'checking');
  await clock.to(T0 + 2 * MIN);
  assert.ok(offersRetry(b));
});

test("a window that starts with its clock ahead follows a reply that is out to the end of its 2 minutes", async () => {
  const { dir, clock, mail, w } = await offBy(AHEAD);
  mail.plan.push(() => Promise.reject(named('Offline')));
  await w.press(SEND);
  await clock.to(T0 + 30000);
  const b = windowOn(dir, mail, clock, { off: AHEAD });
  await b.open();
  await clock.to(T0 + 2 * MIN - 1);
  assert.deepStrictEqual(b.said().map((m) => m.type), ['checking']);
  await clock.to(T0 + 2 * MIN);
  assert.ok(offersRetry(b) && offersRetry(w));
});

test("each post of a thread says the time at Microsoft as it is posted, for the page's own Sends", async () => {
  for (const off of [AHEAD, BEHIND]) {
    const { clock, w } = await offBy(off);
    await clock.to(T0 + MIN);
    await w.press({ type: 'clear' });             // the thread counts no more: it is posted again
    assert.deepStrictEqual(threadPosts(w.panel).map((m) => m.now), [T0, T0 + MIN]);
  }
});

// ---- a POST's 2 minutes count from when it leaves (R36): its wait for a token is inside its 30 s, and just before it
// leaves its try renews the attempt's time, while the attempt is still its own

const NOT_REACHED = "Not sent: couldn't reach Microsoft. Try again in a minute.";

test('a reply whose token is slow is Not sent at 30 s with nothing posted; no window takes it up, and sent again it goes once', async () => {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = graphMailbox(clock); const dir = tmp();
  const a = windowOn(dir, mail, clock), b = windowOn(dir, mail, clock);
  await a.open();
  mail.tokens.push(() => clock.sleep(3 * MIN).then(() => 'late'));   // a's token comes only after 3 minutes
  await a.press(SEND);
  await clock.to(T0 + 5000);
  await b.open();                                 // b follows a's reply
  assert.deepStrictEqual([b.last().type, b.last().pendingId], ['checking', 'p1']);
  await clock.to(T0 + 30000);
  assert.deepStrictEqual(a.last(), { type: 'failed', error: NOT_REACHED, retry: false, pendingId: 'p1', answers: 'p1', text: 'On it.' });
  assert.strictEqual(mail.posts.length, 0, 'nothing was posted');
  assert.deepStrictEqual([a.store.pending('conv-1').settled, a.store.pending('conv-1').error], ['refused', NOT_REACHED]);
  await clock.to(T0 + 2 * MIN + 1000);
  if (offersRetry(b)) await b.press(retryOf(b));
  assert.deepStrictEqual([b.last().type, b.last().error, b.last().retry], ['failed', NOT_REACHED, false], 'b offers no Retry');
  assert.strictEqual(mail.posts.length, 0, 'b posts nothing of its own');
  await a.press({ type: 'send', text: 'On it.', all: true, answering: 'm1', pendingId: 'p2' });   // he sends it again
  assert.deepStrictEqual([a.last().type, a.last().pendingId], ['sent', 'p2']);
  await clock.to(T0 + 4 * MIN);                   // the first try's token comes after all: it posts nothing
  assert.strictEqual(mail.posts.length, 1, 'one POST in all');
});

test('a tab closed while its reply waits for a token, and opened again from the list, adds no POST: one in all', async () => {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = graphMailbox(clock);
  const a = windowOn(tmp(), mail, clock);
  await a.open();
  mail.tokens.push(() => clock.sleep(3 * MIN).then(() => 'late'));
  await a.press(SEND);
  await clock.to(T0 + 20000);
  a.panel.dispose();                              // he closes the tab
  await a.open();                                 // and opens the thread again: a new page, an empty box
  assert.deepStrictEqual([a.last().type, a.last().pendingId], ['checking', 'p1'], 'it follows the reply out');
  await clock.to(T0 + 40000);
  assert.deepStrictEqual([a.last().type, a.last().error, a.last().retry], ['failed', NOT_REACHED, false]);
  await clock.to(T0 + 2 * MIN + 1000);
  if (offersRetry(a)) await a.press(retryOf(a));
  assert.strictEqual(mail.posts.length, 0);
  await a.press({ type: 'send', text: 'On it.', all: true, answering: 'm1', pendingId: 'p2' });
  await clock.to(T0 + 4 * MIN);
  assert.strictEqual(mail.posts.length, 1, 'one POST in all');
});

test("a POST's 2 minutes count from when it leaves: a token that took 25 s moves them on, for every window's look", async () => {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = mailbox(clock); const dir = tmp();
  const a = windowOn(dir, mail, clock), b = windowOn(dir, mail, clock);
  await a.open();
  mail.tokens.push(() => clock.sleep(25000));     // a's token takes 25 s
  mail.plan.push(() => new Promise(() => {}));    // then its POST leaves, and nothing more is heard of it (its window died)
  await a.press(SEND);
  await clock.to(T0 + 5000);
  await b.open();                                 // b follows a's reply
  await clock.to(T0 + 26000);
  assert.strictEqual(mail.posts.length, 1);
  assert.strictEqual(b.store.pending('conv-1').triedAt, T0 + 25000, 'its time is when the POST left');
  await clock.to(T0 + 2 * MIN + 1000);
  assert.ok(!offersRetry(b), 'no Retry within 2 minutes of the POST leaving');
  assert.deepStrictEqual([b.last().type, b.last().pendingId], ['checking', 'p1']);
  await clock.to(T0 + 25000 + 2 * MIN + 1000);
  assert.ok(offersRetry(b), 'Retry once they are over');
  assert.strictEqual(mail.posts.length, 1);
});

test('a POST whose attempt is no longer its own when its token comes posts nothing, and its tab follows the record', async () => {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = graphMailbox(clock);
  const w = windowOn(tmp(), mail, clock);
  await w.open();
  mail.tokens.push(() => clock.sleep(10000).then(() => 'token'));
  await w.press(SEND);
  await clock.to(T0 + 5000);
  // meanwhile the record says the reply went, as a window that found it on the thread writes it
  assert.ok(w.store.update('conv-1', (r) => Object.assign({}, r, { settled: 'sent', settledAt: clock.t })).ok);
  await clock.to(T0 + 15000);
  assert.strictEqual(mail.posts.length, 0, 'nothing was posted');
  assert.deepStrictEqual(w.last(), { type: 'sent', pendingId: 'p1', answers: 'p1', text: 'On it.' }, 'what the record says, and no error');
});

test("after a 401 the hook runs again just before the second POST: its time is renewed then, and a lost attempt posts no more", async () => {
  ui.panels.length = 0;
  let clock = virtualClock(); let mail = graphMailbox(clock);
  let w = windowOn(tmp(), mail, clock);
  await w.open();
  mail.answers.push(async () => 401);             // the first POST is refused for its token
  mail.tokens.push(() => Promise.resolve('old'), () => clock.sleep(10000).then(() => 'new'));   // the refresh takes 10 s
  await w.press(SEND);
  await clock.to(T0 + 15000);
  assert.deepStrictEqual(mail.posts.map((p) => p.at - T0), [0, 10000]);
  assert.strictEqual(w.store.pending('conv-1').triedAt, T0 + 10000, 'the second POST renewed the time');
  assert.strictEqual(w.last().type, 'sent');
  // the record moves on while the refresh runs (as another window's Retry would): no second POST, and the tab follows
  clock = virtualClock(); mail = graphMailbox(clock);
  w = windowOn(tmp(), mail, clock);
  await w.open();
  mail.answers.push(async () => 401);
  mail.tokens.push(() => Promise.resolve('old'), () => clock.sleep(10000).then(() => 'new'));
  await w.press(SEND);
  await clock.to(T0 + 5000);
  assert.ok(w.store.update('conv-1', (r) => Object.assign({}, r, { attempt: 2, triedAt: clock.t })).ok);
  await clock.to(T0 + 15000);
  assert.strictEqual(mail.posts.length, 1);
  assert.deepStrictEqual([w.last().type, w.last().attempt], ['checking', 2]);
  assert.ok(!w.said().some((m) => m.type === 'failed'), 'no error of its own');
});

// ---- Ask (note 320, after note 224)
const CMD = 'perch.openItemChat';
const asks = (panel, type) => panel.webview.posted.filter((x) => x.type === type);
async function withChat(answer, fn) {
  const specs = [];
  ui.commands[CMD] = (spec) => { specs.push(spec); return typeof answer === 'function' ? answer() : answer; };
  try { await fn(specs); } finally { delete ui.commands[CMD]; }
}

test("the footer's Ask opens the thread's chat with its spec; a note says where it is when not here", async () => {
  await withChat({ result: 'opened' }, async (specs) => {
    const w = make();
    w.mail.threads['conv-1'] = [msg('m1', { toRecipients: [ME], ccRecipients: [KIM] }), msg('m2', { from: ME, toRecipients: [ANA] })];
    w.threads.open('conv-1');
    const panel = w.panels()[0];
    await ready(panel);
    assert.deepStrictEqual(asks(panel, 'chat'), [{ type: 'chat', chat: true }], 'the command is there at the first look');
    panel.webview._receive({ type: 'openChat' }); await settle();
    assert.deepStrictEqual(specs, [{
      key: 'email:conv-1', name: 'Nightly job failed', tooltip: 'Nightly job failed\nAna Silva, Kim Lee',
      about: 'This chat is about the email thread Nightly job failed (conversation id conv-1, newest message id m2).',
    }]);
    assert.deepStrictEqual(asks(panel, 'chatNote'), []);
  });
  await withChat({ result: 'elsewhere', window: 'acme' }, async () => {
    const w = make(); w.threads.open('conv-1');
    const panel = w.panels()[0]; await ready(panel);
    panel.webview._receive({ type: 'openChat' }); await settle();
    assert.deepStrictEqual(asks(panel, 'chatNote'), [{ type: 'chatNote', text: 'Its chat is open in the acme window.' }]);
  });
});

test('Ask before the thread is read does nothing; with no command the page is told nothing', async () => {
  await withChat({ result: 'opened' }, async (specs) => {
    const w = make(); w.mail.fail = new Error('down');
    w.threads.open('conv-1');
    const panel = w.panels()[0]; await ready(panel);
    panel.webview._receive({ type: 'openChat' });
    panel.webview._receive({ type: 'askMessage', id: 'm1' }); await settle();
    assert.deepStrictEqual(specs, []);
  });
  const w = make(); w.threads.open('conv-1'); const panel = w.panels()[0]; await ready(panel);
  assert.deepStrictEqual(asks(panel, 'chat'), []);
});

test("a message's Ask puts its line in the chat's box; one that did not fill goes to the clipboard, with a notice", async () => {
  let answer = { result: 'opened', filled: true };
  await withChat(() => answer, async (specs) => {
    const w = make();
    w.mail.threads['conv-1'] = [msg('m1'), msg('m2', { from: ME, toRecipients: [ANA], receivedDateTime: iso(new Date(2026, 11, 3, 9, 5).getTime()) })];
    w.threads.open('conv-1');
    const panel = w.panels()[0]; await ready(panel);
    ui.copied.length = 0;
    panel.webview._receive({ type: 'askMessage', id: 'm1' }); await settle();
    assert.strictEqual(specs[0].fill, 'About Ana Silva\'s email at 13:30: ');
    assert.strictEqual(specs[0].key, 'email:conv-1');
    assert.deepStrictEqual([ui.copied, asks(panel, 'notice')], [[], []]);
    answer = { result: 'elsewhere', window: 'acme' };
    panel.webview._receive({ type: 'askMessage', id: 'm2' }); await settle();
    assert.strictEqual(specs[1].fill, 'About my email of Dec 3, 09:05: ');
    assert.deepStrictEqual(ui.copied, ['About my email of Dec 3, 09:05: ']);
    assert.deepStrictEqual(asks(panel, 'notice'), [{ type: 'notice', id: 'm2', text: 'Its chat is open in the acme window. The line about this email is on the clipboard.' }]);
    answer = { result: 'opened' };
    panel.webview._receive({ type: 'askMessage', id: 'm1' }); await settle();
    assert.strictEqual(asks(panel, 'notice')[1].text, 'The line about this email is on the clipboard.');
    const n = specs.length;
    panel.webview._receive({ type: 'askMessage', id: 'nope' });
    panel.webview._receive({ type: 'askMessage', id: 7 }); await settle();
    assert.strictEqual(specs.length, n, 'a message not on the thread, or no id: nothing');
  });
});

test('Ask shows once perch.openItemChat is there, looked for every 5 s up to 12 times', async () => {
  const w = make({ chatEveryMs: 1 });
  const vsc = require('vscode'); const orig = vsc.commands.getCommands; let looked = 0;
  vsc.commands.getCommands = async (...a) => { looked++; return orig(...a); };
  try {
    w.threads.open('conv-1');
    const panel = w.panels()[0]; await ready(panel);
    for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 3));
    assert.strictEqual(looked, 13, 'the first look, then twelve');
    assert.deepStrictEqual(asks(panel, 'chat'), []);
    panel.webview._receive({ type: 'ready' }); await settle();
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 3));
    assert.strictEqual(looked, 14, 'a reload of the page does not start a fresh dozen');
    ui.commands[CMD] = () => ({ result: 'opened' });
    panel.webview._receive({ type: 'ready' }); await settle();
    assert.deepStrictEqual(asks(panel, 'chat'), [{ type: 'chat', chat: true }], 'a page loaded after it is there is told at once');
  } finally { vsc.commands.getCommands = orig; delete ui.commands[CMD]; }
  const v = make({ chatEveryMs: 2 });
  v.threads.open('conv-1'); const p2 = v.panels()[0]; await ready(p2);
  ui.commands[CMD] = () => ({ result: 'opened' });
  try {
    for (let i = 0; i < 20 && !asks(p2, 'chat').length; i++) await new Promise((r) => setTimeout(r, 3));
    assert.deepStrictEqual(asks(p2, 'chat'), [{ type: 'chat', chat: true }], 'found by a later look');
  } finally { delete ui.commands[CMD]; }
});

test('emails in Deleted Items and Junk Email are marked, and a junk email\'s links are text', async () => {
  const w = make();
  w.mail.threads['conv-1'] = [
    msg('m1'), msg('m2', { folder: 'deleted' }),
    msg('m3', { folder: 'junk', uniqueBody: { content: 'See Dashboard<https://filter.example.com/x> now' } }),
  ];
  w.threads.open('conv-1');
  await ready(w.panels()[0]);
  const [a, b, c] = lastThread(w.panels()[0]).messages;
  assert.ok(!('mark' in a));
  assert.strictEqual(b.mark, 'Deleted');
  assert.strictEqual(c.mark, 'Junk');
  assert.deepStrictEqual(c.segments, ['See ', 'Dashboard', ' now']);
});

test('the box never answers an email in Deleted Items', async () => {
  const w = make();
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2', { from: KIM, receivedDateTime: iso(T0 - 10 * MIN), folder: 'deleted' })];
  w.threads.open('conv-1');
  await ready(w.panels()[0]);
  assert.strictEqual(lastThread(w.panels()[0]).reply.answering, 'm1');
  w.mail.threads['conv-1'] = [msg('m2', { from: KIM, receivedDateTime: iso(T0 - 10 * MIN), folder: 'deleted' })];
  await w.threads.refresh();
  assert.strictEqual(lastThread(w.panels()[0]).reply, null);
});

test('a thread of more than 300 emails says older ones are in Outlook', async () => {
  const w = make();
  w.mail.older = true;
  w.threads.open('conv-1');
  await ready(w.panels()[0]);
  assert.strictEqual(lastThread(w.panels()[0]).older, true);
  w.mail.older = false;
  await w.threads.refresh();
  assert.ok(!('older' in lastThread(w.panels()[0])));
});

test('after a check, open tabs read their threads one at a time', async () => {
  const { createSerial } = require('../src/serial');
  const w = make({ serial: createSerial() });
  w.mail.threads['conv-2'] = [msg('n1', { conversationId: 'conv-2' })];
  w.threads.open('conv-1').panel.webview._receive({ type: 'dirty', on: true });   // kept so conv-2 opens alongside it
  w.threads.open('conv-2');
  for (const p of w.panels()) await ready(p);
  let live = 0, most = 0; const release = [];
  w.mail.thread = async () => {
    live++; most = Math.max(most, live);
    await new Promise((r) => release.push(r));
    live--;
    return [msg('m1')];
  };
  const refreshing = w.threads.refresh();
  await settle();
  assert.strictEqual(release.length, 1, 'one read in flight');
  release.shift()();
  await settle();
  assert.strictEqual(release.length, 1, 'then the next');
  release.shift()();
  await refreshing;
  assert.strictEqual(most, 1);
});

test("after a check, every call the open tabs make to the mailbox takes its turn in its queue: one at a time", async () => {
  const { createSerial } = require('../src/serial');
  const w = make({ serial: createSerial() });
  w.mail.threads['conv-2'] = [msg('n1', { conversationId: 'conv-2' })];
  w.mail.html = { 'conv-1': { m1: '<p>1</p>' }, 'conv-2': { n1: '<p>2</p>' } };
  w.threads.open('conv-1').panel.webview._receive({ type: 'dirty', on: true });   // kept so conv-2 opens alongside it
  w.threads.open('conv-2');
  for (const p of w.panels()) await ready(p);
  let live = 0, most = 0;
  const calls = [];
  const slow = (name, fn) => async (...a) => {
    live++; most = Math.max(most, live); calls.push(name);
    try { await settle(); return await fn(...a); } finally { live--; }
  };
  for (const name of ['threadOf', 'headers', 'htmlOf']) w.mail[name] = slow(name, w.mail[name]);
  w.signIn = { mail: w.mail, addresses: slow('addresses', w.signIn.addresses) };   // another sign-in: the HTML is read again
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2')];   // a new email in each: its headers are read
  w.mail.threads['conv-2'] = [msg('n1', { conversationId: 'conv-2' }), msg('n2', { conversationId: 'conv-2' })];
  await w.threads.refresh();
  assert.deepStrictEqual([...new Set(calls)].sort(), ['addresses', 'headers', 'htmlOf', 'threadOf']);
  assert.strictEqual(calls.filter((c) => c === 'htmlOf').length, 2);
  assert.strictEqual(most, 1);
});

test('photos: the view carries each person\'s face src, the cache dir is a resource root, the CSP lets in no web address, a change re-posts a busted src', async () => {
  const photos = path.join(tmp(), 'photos');
  const listeners = [];
  const faces = { uriFor: (key, name) => path.join(photos, key + '.svg'), onChanged: (fn) => { listeners.push(fn); return { dispose() { listeners.splice(listeners.indexOf(fn), 1); } }; } };
  const w = make({ faces, photosDir: photos, faceRepaintMs: 0 });
  w.mail.threads['conv-1'] = [msg('m1', { toRecipients: [ME, KIM], ccRecipients: [ANA] })];
  w.mail.html['conv-1'] = { m1: '<p>Hi</p>' };
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  const roots = (o) => o.localResourceRoots.map((u) => u.fsPath);
  assert.deepStrictEqual(roots(panel.options), [path.join(__dirname, '..', 'media'), photos]);
  assert.deepStrictEqual(roots(panel.webview.options), [path.join(__dirname, '..', 'media'), photos]);
  // a photo is a resource of the webview; the only other pictures are the data an email's are given as (note 320)
  assert.ok(panel.webview.html.includes("img-src vscode-resource: data:; script-src"));
  await ready(panel);
  const t1 = lastThread(panel);
  const src = (v) => (a) => path.join(photos, a + '.svg') + (v ? '?v=' + v : '');
  const str = (u) => String(u.toString());
  assert.strictEqual(str(t1.messages[0].fromFace), 'file://' + path.join(photos, 'ana.silva@example.com.svg'));
  assert.strictEqual(t1.messages[0].toFaces.length, 2);
  assert.ok(str(t1.messages[0].toFaces[1]).endsWith('kim.lee@example.com.svg'));
  assert.strictEqual(t1.messages[0].ccFaces.length, 1);
  const before = panel.webview.posted.length;
  listeners.forEach((fn) => fn('ana.silva@example.com'));
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(panel.webview.posted.length > before);
  const t2 = lastThread(panel);
  assert.ok(str(t2.messages[0].fromFace).endsWith('ana.silva@example.com.svg?v=1'), str(t2.messages[0].fromFace));
  // the re-post names the email's tree by its key alone: the page was sent it
  assert.deepStrictEqual([threadPosts(panel).at(-2).messages[0].tree !== undefined, threadPosts(panel).at(-1).messages[0].tree], [true, undefined]);
  assert.deepStrictEqual(carried(t2.messages[0]), written('<p>Hi</p>'));
  w.threads.dispose();
  assert.strictEqual(listeners.length, 0);
});

// ---- links to Jira (note 411): the Jira part's commands are faked in ui.commands
const SITE = 'https://example.atlassian.net';
const RULES = { site: SITE, pages: true, projects: ['PLAT'] };
const WRAPPED_PAGE = 'https://nam12.safelinks.protection.outlook.com/?url=' + encodeURIComponent(SITE + '/wiki/spaces/OPS/pages/1') + '&data=05';
/** The Jira part's commands, answering `rules`; the calls of each are in `calls`. */
function jiraPart(rules, answers = {}) {
  const calls = [];
  const made = { 'jay.linkRules': () => rules, 'jay.openTicket': () => true, 'jay.openPage': () => true, ...answers };
  const ids = Object.keys(made);
  for (const id of ids) ui.commands[id] = async (...a) => { calls.push([id, ...a]); return made[id](...a); };
  return {
    calls, ran: (id) => calls.filter((c) => c[0] === id),
    answer: (v) => { rules = v; }, off: () => { for (const id of ids) delete ui.commands[id]; },
  };
}
/** Runs fn with the Jira part faked, and a tab of conv-1 read. */
async function withJira(rules, answers, fn) {
  const jira = jiraPart(rules, answers);
  try {
    const w = make();
    w.threads.open('conv-1');
    const panel = w.panels()[0];
    await ready(panel);
    await fn({ w, panel, jira });
  } finally { jira.off(); }
}

test('a plain click on a Safe Links address around a page of the site opens the page in the Jira part, by the inner address', async () => {
  await withJira(RULES, {}, async ({ panel, jira }) => {
    panel.webview._receive({ type: 'openLink', url: WRAPPED_PAGE, plain: true });
    await settle();
    assert.deepStrictEqual(jira.ran('jay.openPage'), [['jay.openPage', SITE + '/wiki/spaces/OPS/pages/1']]);
    assert.deepStrictEqual(ui.opened, []);
  });
});

test('a Safe Links link to another site opens wrapped', async () => {
  await withJira(RULES, {}, async ({ panel, jira }) => {
    const safe = 'https://nam12.safelinks.protection.outlook.com/?url=' + encodeURIComponent('https://forms.example.com/a?b=1') + '&data=05';
    panel.webview._receive({ type: 'openLink', url: safe, plain: true });
    await settle();
    assert.deepStrictEqual(ui.opened, [safe]);
    assert.deepStrictEqual(jira.ran('jay.openPage').concat(jira.ran('jay.openTicket')), []);
  });
});

test('a click that is not plain goes to the browser, and the Jira part is not asked', async () => {
  await withJira(RULES, {}, async ({ panel, jira }) => {
    panel.webview._receive({ type: 'openLink', url: WRAPPED_PAGE, plain: false });
    panel.webview._receive({ type: 'openLink', url: SITE + '/browse/PLAT-1' });
    await settle();
    assert.deepStrictEqual(ui.opened, [WRAPPED_PAGE, SITE + '/browse/PLAT-1']);
    assert.deepStrictEqual(jira.calls, []);
  });
});

test('a page the Jira part will not open opens in the browser, wrapper and all', async () => {
  await withJira(RULES, { 'jay.openPage': () => false }, async ({ panel, jira }) => {
    panel.webview._receive({ type: 'openLink', url: WRAPPED_PAGE, plain: true });
    await settle();
    assert.strictEqual(jira.ran('jay.openPage').length, 1);
    assert.deepStrictEqual(ui.opened, [WRAPPED_PAGE]);
  });
});

test('an openLink that is not https opens nothing even when plain', async () => {
  await withJira(RULES, {}, async ({ panel, jira }) => {
    panel.webview._receive({ type: 'openLink', url: 'http://example.atlassian.net/browse/PLAT-1', plain: true });
    await settle();
    assert.deepStrictEqual(ui.opened, []);
    assert.deepStrictEqual(jira.calls, []);
  });
});

test("a key's click opens it in the Jira part, only for a project it lists", async () => {
  await withJira(RULES, {}, async ({ panel, jira }) => {
    panel.webview._receive({ type: 'openTicket', key: 'PLAT-12' });
    panel.webview._receive({ type: 'openTicket', key: 'OTHER-1' });
    await settle();
    assert.deepStrictEqual(jira.ran('jay.openTicket'), [['jay.openTicket', 'PLAT-12']]);
    assert.deepStrictEqual(ui.opened, []);
  });
});

test('the rules are posted to the open tabs when they change, and to a tab when it is ready', async () => {
  await withJira(RULES, {}, async ({ w, panel, jira }) => {
    const rulesPosts = () => panel.webview.posted.filter((p) => p.type === 'linkRules');
    assert.deepStrictEqual(rulesPosts(), [], 'none to tell yet');
    await w.threads.refreshLinkRules();
    assert.deepStrictEqual(rulesPosts(), [{ type: 'linkRules', rules: RULES }]);
    await w.threads.refreshLinkRules();
    assert.strictEqual(rulesPosts().length, 1, 'the same answer is not posted again');
    jira.answer({ ...RULES, projects: ['PLAT', 'OPS'] });
    await w.threads.refreshLinkRules();
    assert.deepStrictEqual(rulesPosts().at(-1).rules.projects, ['OPS', 'PLAT']);
    await ready(panel);
    assert.strictEqual(rulesPosts().length, 3, 'a page that loads again is told');
    assert.deepStrictEqual(rulesPosts().at(-1).rules.projects, ['OPS', 'PLAT']);
  });
});

test('a tab that comes to the front asks the Jira part again', async () => {
  await withJira(RULES, {}, async ({ panel, jira }) => {
    panel._setView(true, false);
    await settle();
    const before = jira.ran('jay.linkRules').length;
    panel._setView(true, true);
    await settle();
    assert.strictEqual(jira.ran('jay.linkRules').length, before + 1);
    assert.ok(panel.webview.posted.some((p) => p.type === 'linkRules'));
  });
});

test('a junk email is marked junk for the page, another is not', async () => {
  const w = make();
  w.mail.threads['conv-1'] = [msg('m1'), msg('m2', { folder: 'junk' })];
  w.threads.open('conv-1');
  await ready(w.panels()[0]);
  const [a, b] = lastThread(w.panels()[0]).messages;
  assert.strictEqual(b.junk, true);
  assert.ok(!('junk' in a));
});
