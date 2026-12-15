'use strict';
// The thread tabs' host side: Threads against the fake vscode, a fake mail and the real store on a temp folder; and the
// extension's wiring of it (the command, the serializer, the saved tabs). No network, no real home folder.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const crypto = require('node:crypto'); const { spawn } = require('node:child_process');
const { install, memento } = require('./vscodeStub');
const { ui, vscode } = install();
const { Threads } = require('../src/thread');
const { createStore, accountIn } = require('../src/store');
const { createSavedTabs } = require('../src/savedTabs');
const { createGraph } = require('../src/graph');
const { createMail } = require('../src/mail');
const ext = require('../src/extension');

const tick = () => new Promise((r) => setImmediate(r));
const settle = async () => { for (let i = 0; i < 12; i++) await tick(); };
// settle, and the timers due by then too (a close of waiting tabs runs a tick after its open)
const settleTimers = async () => { await settle(); await new Promise((r) => setTimeout(r, 20)); await settle(); };

const MEDIA = vscode.Uri.file(path.join(__dirname, '..'));
const T0 = new Date(2026, 11, 5, 14, 0).getTime();
const iso = (ms) => new Date(ms).toISOString();
const MIN = 60000;

const dirs = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pigeon-thread-')); dirs.push(d); return d; };
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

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

/** A fake mail: `threads[conversationId]` is what thread() answers, `fail` makes it throw; the calls are counted. */
function fakeMail() {
  const mail = { threads: { 'conv-1': [msg('m1')] }, fail: null, calls: 0 };
  mail.thread = async (id) => { mail.calls++; if (mail.fail) throw mail.fail; return mail.threads[id] || []; };
  mail.threadOf = async (id) => ({ messages: await mail.thread(id), older: !!mail.older });
  mail.me = async () => ['ben.carter@example.com'];
  mail.headers = async () => [];
  return mail;
}

/** Threads with a fake mail and the real store; `world.signIn` is null while nobody is signed in. */
function make(o = {}) {
  ui.panels.length = 0; ui.opened = []; ui.out = [];
  const dir = tmp();
  const store = createStore({ dir: path.join(dir, 'email'), now: () => T0, watch: () => ({ close() {}, on() {} }) });
  store.account('u1');   // the folder's records are u1's
  const mail = fakeMail();
  const world = { mail, asked: 0, cleared: 0, logs: [], dir };
  world.signIn = { mail, addresses: async () => { world.asked++; return ['ben.carter@example.com']; } };
  const state = memento();
  const saved = createSavedTabs({ state, key: 'pigeon.openTabs.v1', viewType: 'pigeon.thread', tabGroups: vscode.window.tabGroups, graceMs: 1 });
  const threads = new Threads({
    extensionUri: MEDIA, now: () => T0, signIn: () => world.signIn, store: () => store, saved, account: () => accountIn(path.join(dir, 'email')),
    faces: o.faces, photosDir: o.photosDir, faceRepaintMs: o.faceRepaintMs, onCleared: () => { world.cleared++; }, chatEveryMs: o.chatEveryMs, serial: o.serial, log: (l) => world.logs.push(String(l)),
  });
  return Object.assign(world, { threads, store, saved, state, panels: () => ui.panels.filter((p) => p.viewType === 'pigeon.thread') });
}
const counting = (id, conv = 'conv-1') => ({
  id, conversationId: conv, receivedDateTime: iso(T0 - 30 * MIN), from: { name: 'Ana Silva', address: 'ana.silva@example.com' },
  subject: 'Nightly job failed', preview: 'x', webLink: 'https://example.com/m/' + id, state: 'counting',
});
/** The page of a tab says it is ready, and what the host does about it is let run. */
async function ready(panel) { panel.webview._receive({ type: 'ready' }); await settle(); }
const lastThread = (panel) => [...panel.webview.posted].reverse().find((m) => m.type === 'thread');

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
  assert.strictEqual(panel.title, 'Email', 'one tab per kind: the tab is labelled by its kind, not the subject');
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
});

// after a reload VS Code brings an Email tab back with no page until it is shown (note 117, "The thread tab")
test('opening a thread also closes an Email tab VS Code brought back but has not shown, and forgets it', async () => {
  ui.resetTabs();
  const w = make();
  w.saved.opened('conv-3', { conversationId: 'conv-3' }, 'Email');
  const waiting = ui.openTab({ label: 'Email', viewType: 'pigeon.thread' });
  const other = ui.openTab({ label: 'Settings', viewType: 'another.view' });
  w.threads.open('conv-1'); await settle();
  assert.deepStrictEqual(vscode.window.tabGroups.all[0].tabs, [other], 'the waiting Email tab is closed; no other tab is');
  assert.ok(!w.saved.entries().some((e) => e.id === 'conv-3'), 'and does not come back');
  assert.ok(!w.threads.tabs.get('conv-1').panel.disposed, 'the thread opened stays');
  assert.ok(waiting);
  ui.resetTabs();
});

/** A tab whose page reported a draft, then, as after a reload, its entry with no page; and its waiting Email tab. */
function draftWaiting(w, id = 'conv-3') {
  const t = w.threads.open(id); t.panel.webview._receive({ type: 'dirty', on: true });
  w.threads.tabs.delete(id);
  return ui.openTab({ label: 'Email', viewType: 'pigeon.thread' });
}

test('a waiting Email tab whose draft was kept keeps the waiting tabs', async () => {
  await settleTimers();   // an earlier test's close, due a tick after its open, runs out first
  ui.resetTabs();
  const w = make();
  // its page reported a draft before the reload: kept with its entry
  const t3 = w.threads.open('conv-3'); t3.panel.webview._receive({ type: 'dirty', on: true });
  assert.strictEqual(w.saved.entries().find((e) => e.id === 'conv-3').dirty, true, 'the draft is kept with the entry');
  t3.panel.webview._receive({ type: 'dirty', on: false });
  assert.strictEqual(w.saved.entries().find((e) => e.id === 'conv-3').dirty, false);
  t3.panel.webview._receive({ type: 'dirty', on: true });
  w.threads.tabs.delete('conv-3');   // as after a reload: the entry, no page
  const waiting = ui.openTab({ label: 'Email', viewType: 'pigeon.thread' });
  w.threads.open('conv-1'); await settleTimers();
  assert.deepStrictEqual(vscode.window.tabGroups.all[0].tabs, [waiting], 'it may hold a draft: kept');
  await settleTimers();
  ui.resetTabs();
});

test('an open tab with a draft keeps the waiting tabs: which is which cannot be told', async () => {
  await settleTimers();   // an earlier test's close, due a tick after its open, runs out first
  ui.resetTabs();
  const w = make();
  // conv-1 opened alone, and its own close of waiting tabs has run: none is pending when conv-2 opens
  const t1 = w.threads.open('conv-1'); await settleTimers();
  t1.panel.webview._receive({ type: 'dirty', on: true });
  const waiting = ui.openTab({ label: 'Email', viewType: 'pigeon.thread' });
  w.threads.open('conv-2'); await settleTimers();
  assert.ok(!t1.panel.disposed, 'the tab with the draft stays');
  assert.deepStrictEqual(vscode.window.tabGroups.all[0].tabs, [waiting], 'and so do the waiting tabs, after the tick their close would run on');
  await settleTimers();
  ui.resetTabs();
});

test("a tab's draft flag is written where a reload reads it", async () => {
  await settleTimers();   // an earlier test's close, due a tick after its open, runs out first
  ui.resetTabs();
  const w = make();
  const t = w.threads.open('conv-1'); t.panel.webview._receive({ type: 'dirty', on: true });
  // as after a reload: the saved list read afresh from the same workspaceState
  const after = createSavedTabs({ state: w.state, key: 'pigeon.openTabs.v1', viewType: 'pigeon.thread', graceMs: 1 });
  assert.strictEqual(after.entries().find((e) => e.id === 'conv-1').dirty, true);
  t.panel.webview._receive({ type: 'dirty', on: false });
  const again = createSavedTabs({ state: w.state, key: 'pigeon.openTabs.v1', viewType: 'pigeon.thread', graceMs: 1 });
  assert.strictEqual(again.entries().find((e) => e.id === 'conv-1').dirty, false, 'and its clearing too');
  await settleTimers();
  ui.resetTabs();
});

test('waiting tabs a draft kept stay kept, with their entries, when another thread opens after', async () => {
  await settleTimers();   // an earlier test's close, due a tick after its open, runs out first
  ui.resetTabs();
  const w = make();
  const waiting = draftWaiting(w);
  w.threads.open('conv-1'); await settleTimers();
  assert.ok(w.saved.entries().some((e) => e.id === 'conv-3'), 'the entry that may hold the draft is kept');
  assert.deepStrictEqual(vscode.window.tabGroups.all[0].tabs, [waiting], 'kept at the first open');
  w.threads.open('conv-2'); await settleTimers();
  assert.deepStrictEqual(vscode.window.tabGroups.all[0].tabs, [waiting], 'still kept at the next open');
  assert.ok(w.saved.entries().some((e) => e.id === 'conv-3'));
  await settleTimers();
  ui.resetTabs();
});

test('the new thread tab in front is never closed; a waiting Email tab in front of another group is', async () => {
  await settleTimers();   // an earlier test's close, due a tick after its open, runs out first
  ui.resetTabs();
  ui.panelTabs = true;
  // the stub's switches and second group go back even when an assertion fails, so one failure stays one
  try {
    const g1 = vscode.window.tabGroups.all[0];
    const g2 = ui.addGroup(2);
    ui.panelColumn = 2;   // the thread opens in the second group, while the first is still the active group
    const w = make();
    const inFront2 = ui.openTab({ label: 'Email', viewType: 'pigeon.thread', group: g2, isActive: true });
    const inFront1 = ui.openTab({ label: 'Email', viewType: 'pigeon.thread', group: g1, isActive: true });
    const other = ui.openTab({ label: 'Settings', viewType: 'another.view', group: g1 });
    const t = w.threads.open('conv-1'); await settleTimers();
    assert.ok(!t.panel.disposed, 'the new thread tab stays');
    assert.deepStrictEqual(g2.tabs, [t.panel.tab], "the new tab is its group's only tab: the waiting one that was in front there is closed");
    assert.deepStrictEqual(g1.tabs, [other], "the waiting tab in front of the other group is closed; another extension's isn't");
    assert.ok(inFront1 && inFront2);
    // opened again: shown, and still not closed
    w.threads.open('conv-1'); await settleTimers();
    assert.ok(!t.panel.disposed);
    assert.deepStrictEqual(g2.tabs, [t.panel.tab]);
  } finally {
    await settleTimers();
    ui.resetTabs();
  }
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
    type: 'thread', conversationId: 'conv-1', account: 'u1', subject: 'Nightly job failed', counting: true,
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
  assert.strictEqual(panel.title, 'Email', 'restore resets the label (VS Code brought it back with its old subject) to the kind');
  // a tab with no memory, or for a thread that is open already, is closed
  const blank = vscode.window.createWebviewPanel('pigeon.thread', 'x', 1, {});
  w.threads.restore(blank, undefined);
  assert.strictEqual(blank.disposed, true);
  const twin = vscode.window.createWebviewPanel('pigeon.thread', 'x', 1, {});
  w.threads.restore(twin, { conversationId: 'conv-1', account: 'u1' });
  assert.strictEqual(twin.disposed, true);
  assert.strictEqual(panel.disposed, false);
});

test('the page is set with a nonce policy that allows no remote content', () => {
  const w = make();
  w.threads.open('conv-1');
  const html = w.panels()[0].webview.html;
  const nonce = /script-src 'nonce-([^']+)'/.exec(html)[1];
  assert.ok(html.includes(`<script nonce="${nonce}" src=`));
  assert.ok(html.includes("default-src 'none'; style-src vscode-resource:; img-src vscode-resource:; script-src 'nonce-" + nonce + "';"));
  assert.ok(!/https?:\/\/[^"']*"/.test(html.replace(/<script[^>]*>|<link[^>]*>/g, '')), 'no remote address in the page');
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
  assert.strictEqual(panel.title, 'Email', 'the tab label stays the kind');
  assert.strictEqual(w.saved.entries()[0].title, 'Email');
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
  assert.strictEqual(panel.title, 'Email');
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
  assert.strictEqual(panel.title, 'Email');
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
  assert.strictEqual(panel.title, 'Email');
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
  assert.strictEqual(panel.title, 'Email', 'no retitle: the label is always the kind');
  assert.strictEqual(w.saved.entries()[0].title, 'Email');
  // a failure of the old read is not shown either
  w.signIn = old;
  old.mail.thread = async () => { await held; throw new Error('old failure'); };
  const failing = w.threads.refresh();
  w.signIn = null;
  await failing;
  assert.strictEqual(panel.webview.posted.length, posted);
  assert.ok(!w.logs.some((l) => l.includes('old failure')));
});

test('dropAll closes every tab and forgets it, so none comes back: one VS Code brought back with no page yet too', async () => {
  ui.resetTabs();
  const w = make();
  w.threads.open('conv-1'); w.threads.open('conv-2');
  // after a reload, a tab VS Code brought back but hasn't shown: its entry is kept, and it has no page yet
  w.saved.opened('conv-3', { conversationId: 'conv-3' }, 'Invoice 42');
  const waiting = ui.openTab({ label: 'Invoice 42', viewType: 'pigeon.thread' });
  const other = ui.openTab({ label: 'Settings', viewType: 'another.view' });
  w.threads.dropAll(); await settle();
  assert.deepStrictEqual(w.panels().map((p) => p.disposed), [true, true]);
  assert.deepStrictEqual(w.saved.entries(), []);
  assert.deepStrictEqual(vscode.window.tabGroups.all[0].tabs, [other], 'the tab with no page is closed; no other is');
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
  }
  // signed out since: the folder keeps no account, and no page comes back
  fs.rmSync(path.join(w.dir, 'email', 'account.json'));
  const panel = vscode.window.createWebviewPanel('pigeon.thread', 'Nightly job failed', 1, {});
  w.threads.restore(panel, { conversationId: 'conv-1', account: 'u1' });
  assert.strictEqual(panel.disposed, true, 'no account kept');
});

test('closeAll closes every tab', async () => {
  const w = make();
  w.threads.open('conv-1'); w.threads.open('conv-2');
  w.mail.threads['conv-2'] = [msg('n1', { conversationId: 'conv-2', subject: 'Invoice 42' })];
  await ready(w.panels()[0]); await ready(w.panels()[1]);
  w.threads.closeAll();
  assert.deepStrictEqual(w.panels().map((p) => p.disposed), [true, true]);
});

// ---- the extension's wiring ----
function boot(workspaceState, configDir) {
  ui.commands = {}; ui.panels.length = 0; ui.serializer = null;
  const context = { subscriptions: [], workspaceState, extensionUri: MEDIA };
  ext.activate(context, { configDir, cacheDir: tmp(), now: () => T0, restoreGraceMs: 1, timers: { set: () => 1, clear() {} } });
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

test('a window that closes keeps its tabs for the next start', async () => {
  const state = memento(); const configDir = tmp();
  let w = boot(state, configDir);
  await ui.commands['pigeon.openThread']('conv-1');
  w.stop();   // no confirmStop: the window is closing
  assert.deepStrictEqual(state.get('pigeon.openTabs.v1').map((e) => [e.data.conversationId, e.paneled]), [['conv-1', true]]);
});

// ---- the reply in two windows: two Threads on one store folder, one mailbox, and one clock that moves only when the
// test moves it (note 117). A reply's record changes only under its lock, so no window posts an attempt twice.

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
 *  leaves gets in turn (a function giving its promise; none: 202, taken). */
function graphMailbox(clock) {
  const mail = mailbox(clock);
  mail.answers = [];
  const token = () => { const step = mail.tokens.shift(); return step ? step() : Promise.resolve('token'); };
  const fetch = async (url, init) => {
    mail.posts.push({ id: decodeURIComponent(url.split('/messages/')[1].split('/')[0]), at: clock.t, html: JSON.parse(init.body).comment });
    const step = mail.answers.shift();
    return new Response(null, { status: step ? await step() : 202 });
  };
  mail.reply = createMail({ graph: createGraph({ tokens: { accessToken: token, refresh: token }, fetch, timers: clock.timers }) }).reply;
  return mail;
}

/** A window: Threads on the shared folder, signed in while `signedIn`. `open(out)`: its tab, whose page says it is
 *  ready, with the reply it kept if it kept one; `said()`: what its page was told about replies. */
function windowOn(dir, mail, clock) {
  const store = createStore({ dir, now: clock.now, watch: () => ({ close() {}, on() {} }) });
  const sign = { mail, addresses: async () => ['ben.carter@example.com'] };
  const w = { store, signedIn: true, logs: [] };
  w.threads = new Threads({
    extensionUri: MEDIA, now: clock.now, sleep: clock.sleep, store: () => store, signIn: () => (w.signedIn ? sign : null),
    log: (l) => w.logs.push(String(l)),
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
async function thanksThenAnaAgain() {
  ui.panels.length = 0;
  const clock = virtualClock(); const mail = mailbox(clock); const a = windowOn(tmp(), mail, clock);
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

// ---- Ask (note 117, after note 111)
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

test('photos: the view carries each person\'s face src, the cache dir is a resource root, the CSP is unchanged, a change re-posts a busted src', async () => {
  const photos = path.join(tmp(), 'photos');
  const listeners = [];
  const faces = { uriFor: (key, name) => path.join(photos, key + '.svg'), onChanged: (fn) => { listeners.push(fn); return { dispose() { listeners.splice(listeners.indexOf(fn), 1); } }; } };
  const w = make({ faces, photosDir: photos, faceRepaintMs: 0 });
  w.mail.threads['conv-1'] = [msg('m1', { toRecipients: [ME, KIM], ccRecipients: [ANA] })];
  w.threads.open('conv-1');
  const panel = w.panels()[0];
  const roots = (o) => o.localResourceRoots.map((u) => u.fsPath);
  assert.deepStrictEqual(roots(panel.options), [path.join(__dirname, '..', 'media'), photos]);
  assert.deepStrictEqual(roots(panel.webview.options), [path.join(__dirname, '..', 'media'), photos]);
  assert.ok(panel.webview.html.includes("img-src vscode-resource:; script-src"));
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
  w.threads.dispose();
  assert.strictEqual(listeners.length, 0);
});
