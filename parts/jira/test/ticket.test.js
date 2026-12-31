'use strict';
// The ticket tab's host side: panels from the vscode stub, a scripted fake api and writer, a real mirror in a temp dir.
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { install } = require('./vscodeStub');
const { ticketSpec } = require('../src/openChat');

const { vscode, ui } = install();
const { createTickets } = require('../src/ticket');
const { createMirror } = require('../src/mirror');
const { createWriter } = require('../src/writes');
const { SignInNeeded } = require('../src/auth');

const browseUrl = (k) => `https://example.atlassian.net/browse/${k}`;
const doc = (t) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });
const ME = { accountId: 'acc-sean', displayName: 'Sean Example' };
const iss = (key, o = {}) => ({
  key, type: 'Task', isEpic: false, isSubtask: false, summary: `Summary ${key}`, status: { name: 'Open', category: 'new' },
  assignee: null, reporter: null, priority: null, duedate: null, labels: [], parentKey: null,
  created: '2026-11-02T13:21:00.000Z', updated: '2026-11-18T09:05:00.000Z', description: doc('Body'), ...o,
});
const settle = () => new Promise((r) => setTimeout(r, 15));
/** Waits, up to two seconds or so, until done() holds. */
const until = async (done) => { for (let i = 0; i < 130 && !done(); i++) await settle(); };
// a test's tabs go with it: one left open looks for the Agents part's command 5 s on, while a later test counts its own
// looks
test.afterEach(() => { for (const p of ui.allPanels.splice(0)) p.dispose(); });

function fakeApi(issues, opts = {}) {
  const calls = [];
  const rec = (name, fn) => async (...args) => { calls.push([name, ...args]); return fn(...args); };
  const api = {
    issue: rec('issue', (k) => { const i = issues.get(k); if (!i) { const e = new Error('Issue does not exist'); e.name = 'JiraError'; e.status = 404; throw e; } return JSON.parse(JSON.stringify(i)); }),
    comments: rec('comments', () => ({ comments: [{ id: '10', author: { accountId: 'acc-alex', displayName: 'Alex Kim' }, created: '2026-11-17T14:19:00.000Z', updated: '2026-11-17T14:19:00.000Z', body: doc('hi') }], total: 1 })),
    search: rec('search', (jql) => [...issues.values()].filter((i) => jql === `parent = ${i.parentKey}`)),
    transitions: rec('transitions', () => [{ id: '31', name: 'Done', to: { name: 'Done', category: 'done' }, hasScreen: false }]),
    assignable: rec('assignable', () => [ME]), users: rec('users', () => [ME]),
    priorities: rec('priorities', () => [{ id: '2', name: 'High' }, { id: '3', name: 'Medium' }]),
    // for the real writer: fields read from and written to the scripted issues
    field: rec('field', (k, name) => issues.get(k)[name]),
    setFields: rec('setFields', (k, fields) => { issues.set(k, Object.assign({}, issues.get(k), fields, { updated: new Date().toISOString() })); }),
    remoteLinks: rec('remoteLinks', () => { if (opts.remoteFail) throw new Error('remote links down'); return opts.remote || []; }),
    browseUrl,
  };
  return { api, calls, count: (n) => calls.filter((c) => c[0] === n).length };
}
function fakeWriter(result = { ok: true, value: null }) {
  const calls = [];
  const w = {};
  for (const n of ['saveText', 'addComment', 'editComment', 'setField', 'transition']) w[n] = async (...a) => { calls.push([n, ...a]); return result; };
  w.pending = () => false;
  return { writer: w, calls };
}
function fakeEvents() { const log = []; return { log, seen: (k) => log.push(['seen', k]), save: () => log.push(['save']) }; }

function setup({ issues = [iss('DEMO-1')], index = new Map(), writerResult, realWriter = false, api = {}, extra = {} } = {}) {
  ui.panels.length = 0; ui.focused = true; ui.opened.length = 0; ui.executed.length = 0;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-ticket-'));
  const logs = [];
  const map = new Map(issues.map((i) => [i.key, i]));
  const f = fakeApi(map, api); const w = fakeWriter(writerResult); const events = fakeEvents();
  if (realWriter) w.writer = createWriter({ api: f.api, meId: ME.accountId });
  const mirror = createMirror({ dir, browseUrl });
  const tickets = createTickets({ vscode, api: f.api, writer: w.writer, mirror, events, getIndex: () => index, me: ME, extensionUri: vscode.Uri.file('/ext'), isFocused: () => ui.focused, log: (e) => logs.push(String(e)), ...extra });
  return { dir, map, f, w, events, mirror, tickets, logs, current: () => { try { return fs.readFileSync(path.join(dir, 'current.jira'), 'utf8'); } catch (_) { return null; } } };
}
async function opened(s, key = 'DEMO-1') {
  s.tickets.open(key);
  const panel = ui.panels[ui.panels.length - 1];
  panel.webview._receive({ type: 'ready' });
  await settle();
  return panel;
}
/** A tab VS Code brings back at startup (the serializer), not one the user opened. */
async function restored(s, key = 'DEMO-1') {
  const panel = vscode.window.createWebviewPanel('jay.ticket', key, 1, {});
  await ui.serializer.deserializeWebviewPanel(panel, { key });
  panel.webview._receive({ type: 'ready' });
  await settle();
  return panel;
}
const posted = (panel, type) => panel.webview.posted.filter((m) => m.type === type);
const told = () => ui.executed.filter((c) => c[0] === 'perch.frontChanged').length;

test('the render message carries the owner\'s linkRules', async () => {
  const rules = { site: 'https://example.atlassian.net', pages: true, projects: ['DEMO'] };
  const s = setup({ extra: { linkRules: () => rules } });
  const [r] = posted(await opened(s), 'render');
  assert.deepStrictEqual(r.linkRules, rules);
});

test('the page runs the link rules (jiraLinks.js, note 411) under its nonce, before its own scripts', async () => {
  const html = (await opened(setup())).webview.html;
  const nonce = /script-src 'nonce-([^']+)'/.exec(html)[1];
  const at = html.indexOf(`<script nonce="${nonce}">${fs.readFileSync(path.join(__dirname, '..', 'src', 'jiraLinks.js'), 'utf8')}</script>`);
  assert.ok(at >= 0, 'the rules are in the page, whole, under its nonce');
  assert.ok(at < html.indexOf(`<script nonce="${nonce}" src=`), 'before the page\'s own scripts');
  assert.ok(html.includes(`<script nonce="${nonce}">${fs.readFileSync(path.join(__dirname, '..', 'src', 'chatIcon.js'), 'utf8')}</script>`), 'and the button\'s icon (chatIcon.js, note 224)');
  assert.ok(html.includes(`<script nonce="${nonce}">${fs.readFileSync(path.join(__dirname, '..', 'src', 'mediaLabel.js'), 'utf8')}</script>`), 'and what a picture is called (mediaLabel.js, note 410)');
  assert.match(html.slice(html.indexOf('<body')).replace(/<script[^>]*>[^]*?<\/script>/g, ''), /^<body [^>]*><\/body><\/html>$/, 'and nothing beside the scripts, which would show');
  // pictures.js and keptPage.js, which the page's own script asks for its pictures and what the tab held, before that one
  assert.deepStrictEqual([...html.matchAll(/<script nonce="([^"]+)" src="file:\/\/\/ext\/media\/([^"/]+)"><\/script>/g)].map((s) => [s[1], s[2]]),
    ['prosemirror.js', 'adfPm.js', 'ticketEditor.js', 'pictures.js', 'keptPage.js', 'ticket.js'].map((f) => [nonce, f]));
});

// ---- pictures (note 410, "Pictures"): which file each is, and how it is read, is in pictures.test.js
test("a picture the page asks for is read from the ticket's files and answered; each load looks at them anew", async () => {
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const s = setup(), asked = [];
  let files = [{ id: '71', name: 'flow.png', type: 'image/png', size: 11 }];
  Object.assign(s.f.api, {
    attachments: async (key) => { asked.push(['attachments', key]); return files; },
    attachment: async (id, max) => { asked.push(['attachment', id, max]); return PNG; },
    attachmentMedia: async (id) => { asked.push(['attachmentMedia', id]); return `m${id}`; },
  });
  const panel = await opened(s);
  assert.strictEqual(posted(panel, 'render')[0].pictures, true, 'a sign-in that can read a ticket can read its files');
  assert.deepStrictEqual(asked, [], 'nothing before the page asks');
  panel.webview._receive({ type: 'picture', key: 'one', id: 'M71', name: 'flow.png' }); await settle();
  panel.webview._receive({ type: 'picture', key: 'its name', id: 'M71', name: 'flow.png', nameOnly: true }); await settle();
  assert.deepStrictEqual(posted(panel, 'picture'), [{ type: 'picture', key: 'one', uri: `data:image/png;base64,${PNG.toString('base64')}`, name: 'flow.png' }, { type: 'picture', key: 'its name', uri: null, name: 'flow.png' }]);
  assert.deepStrictEqual(asked, [['attachments', 'DEMO-1'], ['attachment', '71', 8 * 1024 * 1024]]);
  // someone adds a file and he reloads: it is there, by its id
  files = [...files, { id: '72', name: 'two.png', type: 'image/png', size: 11 }];
  panel.webview._receive({ type: 'reload' }); await settle();
  panel.webview._receive({ type: 'picture', id: 'm72' }); await settle();
  assert.strictEqual(posted(panel, 'picture').pop().name, 'two.png');
  // one that can't be read is a line in the log, never an error, which would sign him out
  const heard = s.logs.length;
  s.f.api.attachment = async () => { throw Object.assign(new Error('https://media.example.net/x?token=y'), { name: 'JiraError', status: 403 }); };
  panel.webview._receive({ type: 'picture', key: 'two', id: 'm72', name: 'two.png' }); await settle();
  assert.deepStrictEqual(posted(panel, 'picture').pop(), { type: 'picture', key: 'two', uri: null, name: 'two.png', again: true });
  assert.deepStrictEqual(s.logs.slice(heard), ["a picture couldn't be read: JiraError 403"]);
});
test("a sign-in that was refused a picture isn't asked for more as the ticket loads anew, until there is another", async () => {
  const s = setup(); let asked = 0, fails = true;
  s.f.api.attachments = async () => { asked++; if (fails) throw new SignInNeeded('rejected'); return []; };
  const panel = await opened(s), ask = async () => { panel.webview._receive({ type: 'picture', id: 'm1' }); await settle(); return [asked, posted(panel, 'picture').pop().again]; };
  assert.deepStrictEqual(await ask(), [1, true]);
  panel.webview._receive({ type: 'reload' }); await settle();
  assert.deepStrictEqual([posted(panel, 'render').length, await ask()], [2, [1, true]]);
  fails = false; s.tickets.resumeWaiting();
  assert.deepStrictEqual(await ask(), [2, undefined]);
});
test('once there is a sign-in, every tab that waited for one loads, and no other does', async () => {
  const s = setup({ issues: [iss('DEMO-1'), iss('DEMO-2'), iss('DEMO-3')] }), { issue } = s.f.api, tabs = [];
  const open = async (key) => { tabs.push(await opened(s, key)); tabs.at(-1).webview._receive({ type: 'unsent', on: true }); };   // so the next has a tab of its own
  await open('DEMO-1');
  s.f.api.issue = async () => { throw new SignInNeeded('none'); };
  await open('DEMO-2'); await open('DEMO-3');
  s.f.api.issue = issue;
  s.tickets.resumeWaiting(); await settle();
  assert.deepStrictEqual(tabs.map((t) => t.webview.posted.map((m) => m.type).filter((x) => ['waiting', 'render'].includes(x))), [['render'], ['waiting', 'render'], ['waiting', 'render']]);
});
test('a picture asked for in a tab that has not loaded is let be', async () => {
  const s = setup({ issues: [] }), panel = await opened(s), heard = s.logs.length;
  panel.webview._receive({ type: 'picture', id: 'm1' }); await settle();
  assert.deepStrictEqual([posted(panel, 'picture'), s.logs.slice(heard)], [[], []]);
});

test('open fetches, renders, writes the file, records seen and sets current when focused', async () => {
  const epic = iss('DEMO-5', { type: 'Epic', isEpic: true, summary: 'The epic', parentKey: 'DEMO-9' });
  const s = setup({ issues: [iss('DEMO-1', { parentKey: 'DEMO-5', summary: 'Fix the <b>thing</b>' }), epic, iss('DEMO-2', { parentKey: 'DEMO-5' }), iss('DEMO-9', { summary: 'The goal' })] });
  const panel = await opened(s);
  assert.strictEqual(panel.viewType, 'jay.ticket');
  assert.strictEqual(panel.title, 'Jira\u2064', 'one ticket tab, so its label names the kind (with a mark that shows as nothing); the page shows the key');
  assert.match(panel.webview.html, /Content-Security-Policy/);
  assert.match(panel.webview.html, /script-src 'nonce-/);
  assert.match(panel.webview.html, /prosemirror\.js/);
  assert.ok(s.f.count('issue') >= 1 && s.f.count('comments') === 1);
  const [r] = posted(panel, 'render');
  assert.strictEqual(r.issue.key, 'DEMO-1');
  assert.deepStrictEqual([r.comments.map((c) => c.id), r.total], [['10'], 1]);
  assert.deepStrictEqual(r.path, [{ key: 'DEMO-9', summary: 'The goal' }, { key: 'DEMO-5', summary: 'The epic' }]);
  assert.deepStrictEqual(r.me, ME);
  assert.deepStrictEqual(r.priorities.map((p) => p.id), ['2', '3']);
  assert.strictEqual(r.browseUrl, browseUrl('DEMO-1'));
  const file = path.join(s.dir, 'issues', 'DEMO-1.jira');
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /Sibling DEMO-2/);
  assert.deepStrictEqual(s.events.log.slice(0, 2), [['seen', 'DEMO-1'], ['save']]);
  assert.strictEqual(s.current().replace(/^# Brought to the front: .*\n/m, ''), text);
  assert.strictEqual(s.tickets.frontFile(), file);
});

// 2026-12-15, Sean: "i don't think we show subtask list in the main window tab"
test("render carries the ticket's children, read once, also when the loader's index knows the ticket", async () => {
  const task = iss('DEMO-5', { summary: 'The task' });
  const kids = [iss('DEMO-10', { parentKey: 'DEMO-5', type: 'Sub-task', isSubtask: true, assignee: { accountId: 'acc-alex', displayName: 'Alex Kim' } }),
    iss('DEMO-8', { parentKey: 'DEMO-5', type: 'Sub-task', isSubtask: true, status: { name: 'Done', category: 'done' } })];
  // the index knows the task but none of its sub-tasks (the loader keeps what it needs for the tree)
  const s = setup({ issues: [task, ...kids], index: new Map([['DEMO-5', task]]) });
  const panel = await opened(s, 'DEMO-5');
  const [r] = posted(panel, 'render');
  assert.deepStrictEqual(r.children, [
    { key: 'DEMO-8', summary: 'Summary DEMO-8', type: 'Sub-task', status: { name: 'Done', category: 'done' }, assignee: null },
    { key: 'DEMO-10', summary: 'Summary DEMO-10', type: 'Sub-task', status: { name: 'Open', category: 'new' }, assignee: 'Alex Kim' },
  ], 'by key number');
  assert.strictEqual(s.f.calls.filter((c) => c[0] === 'search' && c[1] === 'parent = DEMO-5').length, 1, 'read once');
});

test('children that cannot be read leave the ticket shown without them', async () => {
  const s = setup({ issues: [iss('DEMO-1')] });
  s.f.api.search = async () => { throw new Error('search down'); };
  const panel = await opened(s);
  const [r] = posted(panel, 'render');
  assert.deepStrictEqual(r.children, []);
  assert.ok(s.logs.some((l) => /search down/.test(l)));
});

// The chain reuses the one children read (2026-12-15, after the merge session's mutations of chainFor)
const parentReads = (s, key) => s.f.calls.filter((c) => c[0] === 'search' && c[1] === `parent = ${key}`).length;

test("a ticket the loader's index doesn't know: its children are read once, the chain reusing that read", async () => {
  const s = setup({ issues: [iss('DEMO-5'), iss('DEMO-8', { parentKey: 'DEMO-5', type: 'Sub-task', isSubtask: true })] });
  const panel = await opened(s, 'DEMO-5');
  assert.deepStrictEqual(posted(panel, 'render')[0].children.map((c) => c.key), ['DEMO-8']);
  assert.strictEqual(parentReads(s, 'DEMO-5'), 1, 'read once');
});

test('a failed children read is not tried again by the chain', async () => {
  const s = setup({ issues: [iss('DEMO-1')] });
  const reads = [];
  s.f.api.search = async (jql) => { reads.push(jql); throw new Error('search down'); };
  await opened(s);
  assert.deepStrictEqual(reads.filter((q) => q === 'parent = DEMO-1'), ['parent = DEMO-1'], 'one read, none after it failed');
});

test("children the index lacks stay in the chain when the index knows the ticket", async () => {
  const task = iss('DEMO-5');
  const s = setup({ issues: [task, iss('DEMO-8', { parentKey: 'DEMO-5', type: 'Sub-task', isSubtask: true })], index: new Map([['DEMO-5', task]]) });
  await opened(s, 'DEMO-5');
  const text = fs.readFileSync(path.join(s.dir, 'issues', 'DEMO-5.jira'), 'utf8');
  assert.match(text, /^Child +DEMO-8 /m, "the mirrored chain lists the child the index didn't have");
});

test('open of a missing key shows error and records no seen', async () => {
  const s = setup({ issues: [] });
  const panel = await opened(s, 'DEMO-404');
  assert.strictEqual(posted(panel, 'loadError').length, 1);
  assert.match(posted(panel, 'loadError')[0].message, /does not exist/);
  assert.strictEqual(posted(panel, 'render').length, 0);
  assert.deepStrictEqual(s.events.log, []);
  assert.ok(!fs.existsSync(path.join(s.dir, 'issues', 'DEMO-404.jira')));
  assert.strictEqual(s.current(), null);
});

test('second open focuses the existing tab without fetching', async () => {
  const s = setup();
  const panel = await opened(s);
  const before = s.f.calls.length;
  panel._setView(true, false);
  s.tickets.open('DEMO-1');
  await settle();
  assert.strictEqual(ui.panels.length, 1);
  assert.strictEqual(panel.revealed, 1);
  assert.strictEqual(s.f.calls.length, before);
});

test('opening another ticket closes the previous one when no editor is open', async () => {
  const s = setup({ issues: [iss('DEMO-1'), iss('DEMO-2')] });
  const p1 = await opened(s, 'DEMO-1');
  const p2 = await opened(s, 'DEMO-2');
  assert.ok(p1.disposed, 'the first tab closed');
  assert.ok(!p2.disposed, 'the second tab stays');
  assert.ok(s.tickets.has('DEMO-2') && !s.tickets.has('DEMO-1'), 'one ticket tab left');
});

test('a ticket with an editor open is kept when another opens', async () => {
  const s = setup({ issues: [iss('DEMO-1'), iss('DEMO-2')] });
  const p1 = await opened(s, 'DEMO-1');
  p1.webview._receive({ type: 'editing', on: true });
  const p2 = await opened(s, 'DEMO-2');
  assert.ok(!p1.disposed, 'the editing tab stays');
  assert.ok(!p2.disposed);
  assert.ok(s.tickets.has('DEMO-1') && s.tickets.has('DEMO-2'), 'both tabs open');
});

test('a tab VS Code restores does not close the others', async () => {
  const s = setup({ issues: [iss('DEMO-1'), iss('DEMO-2')] });
  const p1 = await opened(s, 'DEMO-1');
  const p2 = await restored(s, 'DEMO-2');
  assert.ok(!p1.disposed, 'restore does not sweep open tabs');
  assert.ok(!p2.disposed);
});

test('refreshVisible re-renders on change, posts stale while editing', async () => {
  const s = setup();
  const panel = await opened(s);
  await s.tickets.refreshVisible();
  assert.strictEqual(posted(panel, 'render').length, 1, 'unchanged: no re-render');
  s.map.set('DEMO-1', iss('DEMO-1', { updated: '2026-11-18T10:00:00.000Z', summary: 'Renamed' }));
  await s.tickets.refreshVisible();
  assert.strictEqual(posted(panel, 'render').length, 2);
  assert.strictEqual(posted(panel, 'render')[1].issue.summary, 'Renamed');
  assert.match(fs.readFileSync(path.join(s.dir, 'issues', 'DEMO-1.jira'), 'utf8'), /Renamed/);
  panel.webview._receive({ type: 'editing', on: true });
  s.map.set('DEMO-1', iss('DEMO-1', { updated: '2026-11-18T11:00:00.000Z', summary: 'Again' }));
  await s.tickets.refreshVisible();
  assert.strictEqual(posted(panel, 'render').length, 2, 'editing: no re-render');
  assert.strictEqual(posted(panel, 'stale').length, 1);
  panel.webview._receive({ type: 'editing', on: false });
  await s.tickets.refreshVisible();
  assert.deepStrictEqual([posted(panel, 'render').at(-1).issue.summary, posted(panel, 'stale').length], ['Again', 1], 'done editing');
});

test('save message goes through writer and re-renders on ok', async () => {
  const s = setup({ writerResult: { ok: true, value: doc('New') } });
  const panel = await opened(s);
  s.map.set('DEMO-1', iss('DEMO-1', { updated: '2026-11-18T10:00:00.000Z', description: doc('New') }));
  panel.webview._receive({ type: 'save', field: 'description', value: doc('New'), base: doc('Body') });
  await settle();
  assert.deepStrictEqual(s.w.calls[0], ['saveText', 'DEMO-1', 'description', doc('New'), doc('Body')]);
  assert.deepStrictEqual(posted(panel, 'pending'), [{ type: 'pending', op: 'description' }]);
  assert.deepStrictEqual(posted(panel, 'result'), [{ type: 'result', op: 'description', result: { ok: true, value: doc('New') } }]);
  const renders = posted(panel, 'render');
  assert.strictEqual(renders.length, 2);
  assert.deepStrictEqual(renders[1].issue.description, doc('New'));
  assert.match(s.current(), /New/);
});

test('a failed save posts the result and does not re-render', async () => {
  const s = setup({ writerResult: { ok: false, kind: 'conflict', message: 'Changed in Jira since you opened it' } });
  const panel = await opened(s);
  panel.webview._receive({ type: 'save', field: 'summary', value: 'Mine', base: 'Summary DEMO-1' });
  await settle();
  assert.strictEqual(posted(panel, 'result')[0].result.kind, 'conflict');
  assert.strictEqual(posted(panel, 'render').length, 1);
});

test('assignMe sets assignee to me', async () => {
  const s = setup();
  const panel = await opened(s);
  panel.webview._receive({ type: 'assignMe' });
  await settle();
  assert.deepStrictEqual(s.w.calls[0], ['setField', 'DEMO-1', 'assignee', 'acc-sean']);
  assert.deepStrictEqual(posted(panel, 'pending'), [{ type: 'pending', op: 'assignee' }]);
});

test('transitions, user search, comments and pickers go to the right calls', async () => {
  const s = setup();
  const panel = await opened(s);
  panel.webview._receive({ type: 'getTransitions' });
  panel.webview._receive({ type: 'searchUsers', requestId: 7, query: 'se', assignable: true });
  panel.webview._receive({ type: 'searchUsers', requestId: 8, query: 'se', assignable: false });
  await settle();
  assert.strictEqual(posted(panel, 'transitions')[0].list[0].id, '31');
  assert.deepStrictEqual(posted(panel, 'users').map((m) => m.requestId), [7, 8]);
  assert.deepStrictEqual(s.f.calls.filter((c) => c[0] === 'assignable' || c[0] === 'users'), [['assignable', 'DEMO-1', 'se'], ['users', 'se']]);
  panel.webview._receive({ type: 'transition', id: '31' }); await settle();
  panel.webview._receive({ type: 'set', field: 'labels', value: ['a', 'b'] }); await settle();
  panel.webview._receive({ type: 'comment', adf: doc('c') }); await settle();
  panel.webview._receive({ type: 'comment', adf: doc('c'), since: 5 }); await settle();
  panel.webview._receive({ type: 'editComment', id: '10', adf: doc('d'), base: doc('hi') }); await settle();
  assert.deepStrictEqual(s.w.calls, [
    ['transition', 'DEMO-1', '31'], ['setField', 'DEMO-1', 'labels', ['a', 'b']],
    ['addComment', 'DEMO-1', doc('c'), undefined], ['addComment', 'DEMO-1', doc('c'), 5], ['editComment', 'DEMO-1', '10', doc('d'), doc('hi')],
  ]);
  panel.webview._receive({ type: 'openExternal' }); await settle();
  assert.deepStrictEqual(ui.opened, [browseUrl('DEMO-1')]);
});

test('a re-render with new content counts as seen only while visible in the focused window', async () => {
  const s = setup();
  const panel = await opened(s);
  const seen = () => s.events.log.filter((e) => e[0] === 'seen').length;
  assert.strictEqual(seen(), 1, 'opening and rendering counts');
  let n = 1;
  const moveOn = () => s.map.set('DEMO-1', iss('DEMO-1', { updated: `2026-11-18T1${n++}:00:00.000Z` }));
  // visible, window unfocused: re-rendered, not seen
  ui.focused = false; moveOn();
  await s.tickets.refreshVisible();
  assert.strictEqual(posted(panel, 'render').length, 2);
  assert.strictEqual(seen(), 1, 'unfocused window: not seen');
  // focused window, tab not visible (a reload of a tab in the background): not seen
  ui.focused = true; panel.visible = false; moveOn();
  panel.webview._receive({ type: 'reload' }); await settle();
  assert.strictEqual(posted(panel, 'render').length, 3);
  assert.strictEqual(seen(), 1, 'not visible: not seen');
  // visible in the focused window: seen
  panel.visible = true; moveOn();
  await s.tickets.refreshVisible();
  assert.strictEqual(posted(panel, 'render').length, 4);
  assert.strictEqual(seen(), 2);
});

test('dispose removes the issue file', async () => {
  const s = setup();
  const panel = await opened(s);
  const file = path.join(s.dir, 'issues', 'DEMO-1.jira');
  assert.ok(fs.existsSync(file));
  panel.dispose();
  assert.ok(!fs.existsSync(file));
  assert.strictEqual(s.tickets.frontFile(), null);
});

test('not in front in a focused window: current.jira not written', async () => {
  const s = setup();
  ui.focused = false;
  const panel = await restored(s);
  assert.ok(fs.existsSync(path.join(s.dir, 'issues', 'DEMO-1.jira')));
  assert.strictEqual(s.current(), null);
  assert.deepStrictEqual(s.events.log, [['seen', 'DEMO-1'], ['save']], 'the render itself counts as seen');
  ui.setFocus(true);
  assert.match(s.current(), /DEMO-1/, 'focusing the window with the tab in front writes it');
  // a tab behind another one does not take current.jira. Opening another ticket closes a clean tab, so the one kept
  // behind here has an editor open (its refresh posts stale, not a re-render); current.jira still stays on the front.
  panel.webview._receive({ type: 'editing', on: true });
  s.map.set('DEMO-2', iss('DEMO-2'));
  const p2 = await opened(s, 'DEMO-2');
  assert.match(s.current(), /DEMO-2:/);
  panel._setView(false, false);
  s.map.set('DEMO-1', iss('DEMO-1', { updated: '2026-11-18T10:00:00.000Z' }));
  panel.visible = true;   // visible in a split, but not the active one
  await s.tickets.refreshVisible();
  assert.ok(posted(panel, 'stale').length >= 1, 'the behind tab, mid-edit, is told stale, not re-rendered');
  assert.match(s.current(), /DEMO-2:/);
  void p2;
});

test('refreshVisible rethrows offline and throttling, so the tab poller backs off; logs the rest', async () => {
  const s = setup();
  await opened(s);
  const fail = (e) => { s.f.api.issue = async () => { throw e; }; };
  const err = (name, status) => Object.assign(new Error(name), { name, status });
  for (const e of [err('Offline'), err('JiraError', 429), err('JiraError', 503)]) { fail(e); await assert.rejects(s.tickets.refreshVisible(), (x) => x === e); }
  fail(err('JiraError', 500));
  await s.tickets.refreshVisible();
});

test('serializer restores a tab from its saved state', async () => {
  const s = setup();
  const panel = vscode.window.createWebviewPanel('jay.ticket', 'DEMO-1', 1, {});
  await ui.serializer.deserializeWebviewPanel(panel, { key: 'DEMO-1' });
  assert.strictEqual(panel.title, 'Jira\u2064', 'a tab kept from before, labelled with its key, takes the kind label');
  panel.webview._receive({ type: 'ready' }); await settle();
  assert.strictEqual(posted(panel, 'render').length, 1);
  s.tickets.disposeAll();
  assert.ok(panel.disposed);
});

test('a draft keeps its own base: another write landing first does not re-base it', async () => {
  const s = setup({ realWriter: true });
  const panel = await opened(s);
  // Sean opens the description editor (base: Body); meanwhile a colleague rewrites it, and Sean changes the priority
  s.map.set('DEMO-1', Object.assign({}, s.map.get('DEMO-1'), { description: doc('Theirs') }));
  panel.webview._receive({ type: 'set', field: 'priority', value: '2' }); await settle();
  assert.strictEqual(posted(panel, 'result')[0].result.ok, true);
  assert.deepStrictEqual(posted(panel, 'render').pop().issue.description, doc('Theirs'), 'the host re-read after the write');
  panel.webview._receive({ type: 'save', field: 'description', value: doc('Mine'), base: doc('Body') }); await settle();
  assert.strictEqual(posted(panel, 'result')[1].result.kind, 'conflict');
  assert.strictEqual(s.f.count('setFields'), 1, 'only the priority was sent');
  assert.deepStrictEqual(s.map.get('DEMO-1').description, doc('Theirs'));
});

test('a save without its base is refused', async () => {
  const s = setup();
  const panel = await opened(s);
  panel.webview._receive({ type: 'save', field: 'description', value: doc('x') }); await settle();
  assert.strictEqual(posted(panel, 'result')[0].result.kind, 'rejected');
  assert.strictEqual(s.w.calls.length, 0);
});

test('after a failed read-back the next write re-reads and sends nothing', async () => {
  const s = setup();
  const panel = await opened(s);
  const real = s.f.api.issue;
  s.f.api.issue = async () => { throw Object.assign(new Error('Offline'), { name: 'Offline' }); };
  panel.webview._receive({ type: 'set', field: 'labels', value: ['a'] }); await settle();
  s.f.api.issue = real;
  panel.webview._receive({ type: 'save', field: 'summary', value: 'New', base: 'Summary DEMO-1' }); await settle();
  assert.strictEqual(s.w.calls.length, 1, 'only the labels write was sent');
  const last = posted(panel, 'result').pop();
  assert.deepStrictEqual([last.op, last.result.ok, last.result.kind], ['summary', false, 'failed']);
  assert.strictEqual(posted(panel, 'render').length, 2, 're-read and re-rendered');
  panel.webview._receive({ type: 'save', field: 'summary', value: 'New', base: 'Summary DEMO-1' }); await settle();
  assert.strictEqual(s.w.calls.length, 2, 'Sean saving again sends it');
});

// a link in a ticket's text is VS Code's to open (2026-12-05): openExternal opens the ticket in Jira, and no link the
// page names, https or not
test('openExternal opens the ticket in Jira, never a link the page names', async () => {
  const s = setup();
  const panel = await opened(s);
  for (const url of ['https://example.com/a', 'javascript:alert(1)', 'http://x', 42, null]) panel.webview._receive({ type: 'openExternal', url });
  await settle();
  assert.deepStrictEqual(ui.opened, []);
  panel.webview._receive({ type: 'openExternal' }); await settle();
  assert.deepStrictEqual(ui.opened, [browseUrl('DEMO-1')]);
});

test('a write before the tab has loaded is answered, not dropped', async () => {
  const s = setup();
  s.tickets.open('DEMO-1');
  const panel = ui.panels[ui.panels.length - 1];
  panel.webview._receive({ type: 'assignMe' });
  panel.webview._receive({ type: 'editComment', id: '10', adf: doc('x'), base: doc('hi') });
  await settle();
  assert.deepStrictEqual(posted(panel, 'result').map((m) => [m.op, m.result.kind, m.result.message]), [['assignee', 'failed', 'Not loaded yet'], ['comment:10', 'failed', 'Not loaded yet']]);
  assert.strictEqual(s.w.calls.length, 0);
});

test('one ticket key pattern: exported by ticket.js, used by the host, copied into the sidebar page', async () => {
  const { KEY_RE } = require('../src/ticket');
  assert.ok(KEY_RE instanceof RegExp);
  assert.strictEqual(KEY_RE.source, String.raw`^[A-Z][A-Z0-9_]+-\d+$`);
  for (const k of ['DEMO-1', 'AB_2-34', 'A1-9']) assert.ok(KEY_RE.test(k), k);
  for (const k of ['A-1', 'demo-1', 'DEMO-', '1A-2', 'DEMO-1 ']) assert.ok(!KEY_RE.test(k), k);
  const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  assert.ok(!/KEY_RE\s*=\s*\//.test(src('src/extension.js')), 'the host defines no key pattern of its own');
  assert.ok(src('media/sidebar.js').includes('const KEY_RE = /' + KEY_RE.source + '/;'), 'the sidebar page has the same copy');
  // a tab's link to a one-letter "key" is not a key
  const s = setup();
  const panel = await opened(s);
  const n = ui.panels.length;
  panel.webview._receive({ type: 'open', key: 'A-1' }); await settle();
  assert.strictEqual(ui.panels.length, n);
});

// ---- Confluence pages (design 420, "In Jira tickets") ----
const SITE = 'https://example.atlassian.net';
const pageUrl = (id, space = 'DEMO') => `${SITE}/wiki/spaces/${space}/pages/${id}/Title`;
const card = (url) => ({ type: 'inlineCard', attrs: { url } });
function confSetup(o = {}) {
  const reads = [];   // one entry per titles() call: the ids asked for
  const logged = [];
  const confluence = { titles: async (ids) => {
    reads.push(ids);
    if (o.titlesError) throw o.titlesError;
    if (o.pageFail) throw new Error('titles down');
    return new Map(ids.filter((id) => !(o.missing || []).includes(id)).map((id) => [id, `Page ${id}`]));
  } };
  const opened = [];
  const s = setup({
    issues: [iss('DEMO-1', { description: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [card(pageUrl('1001')), card(`${SITE}/wiki/spaces/DEMO/blog/2026/11/20/3003/Post`)] }] } })],
    api: { remote: o.remote || [{ url: pageUrl('1002'), title: 'Linked Two' }, { url: pageUrl('1001'), title: 'Dup One' }, { url: 'https://other.example.com/x', title: 'Elsewhere' }], remoteFail: o.remoteFail },
    extra: { confluence: o.noConf ? null : confluence, siteUrl: () => SITE, openPage: async (u) => { opened.push(u); return o.openResult !== false; }, log: (e) => logged.push(e) },
  });
  return { ...s, reads, opened, logged };
}

test('pages: description links first, then remote links, deduped by page id; blog posts and other sites are not listed', async () => {
  const s = confSetup();
  const panel = await opened(s);
  const pages = posted(panel, 'render').pop().pages;
  assert.deepStrictEqual(pages, [{ url: pageUrl('1001'), title: 'Dup One' }, { url: pageUrl('1002'), title: 'Linked Two' }],
    "a remote link's title is kept even when the description links the same page first");
  assert.deepStrictEqual(s.reads, [], 'every page has a remote-link title: no Confluence read');
  const text = fs.readFileSync(s.mirror.pathFor('DEMO-1'), 'utf8');
  assert.match(text, new RegExp(`## Confluence pages\\n- Dup One — ${pageUrl('1001')}\\n- Linked Two — ${pageUrl('1002')}\\n`));
});

test('pages: with Confluence unavailable the title is the URL; a remote-link failure still loads the ticket', async () => {
  const s = confSetup({ pageFail: true, remoteFail: true });
  const panel = await opened(s);
  const r = posted(panel, 'render').pop();
  assert.deepStrictEqual(r.pages, [{ url: pageUrl('1001'), title: pageUrl('1001') }]);
  assert.strictEqual(posted(panel, 'loadError').length, 0);
  assert.strictEqual(s.logged.filter((e) => /titles down/.test(e.message)).length, 1, 'a failed title read is one log line');
});

test("pages: while Confluence isn't ready (confluenceWait) the titles are the URLs and nothing is logged", async () => {
  const wait = Object.assign(new Error('sign-in needed: confluenceWait'), { name: 'SignInNeeded', reason: 'confluenceWait' });
  const s = confSetup({ titlesError: wait, remote: [] });
  const panel = await opened(s);
  assert.deepStrictEqual(posted(panel, 'render').pop().pages, [{ url: pageUrl('1001'), title: pageUrl('1001') }]);
  assert.strictEqual(s.reads.length, 1);
  assert.deepStrictEqual(s.logged, []);
});

test('pages: without confluence options a ticket has no pages and no remote-link call', async () => {
  const s = setup();
  const panel = await opened(s);
  assert.deepStrictEqual(posted(panel, 'render').pop().pages, []);
  assert.strictEqual(s.f.count('remoteLinks'), 0);
  assert.doesNotMatch(fs.readFileSync(s.mirror.pathFor('DEMO-1'), 'utf8'), /Confluence pages/);
});

test('pages: the untitled pages are read in one titles() call; a page it does not return keeps its URL', async () => {
  const links = Array.from({ length: 12 }, (_, i) => card(pageUrl(2000 + i)));
  const s = confSetup({ missing: ['2011'], remote: [{ url: pageUrl('2002'), title: 'Remote Two' }] });
  s.map.set('DEMO-1', iss('DEMO-1', { description: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: links }] } }));
  const panel = await opened(s);
  const ids = Array.from({ length: 12 }, (_, i) => String(2000 + i));
  assert.deepStrictEqual(s.reads, [ids.filter((id) => id !== '2002')], 'one call, without the page the remote link titles');
  const pages = posted(panel, 'render').pop().pages;
  assert.deepStrictEqual(pages.map((p) => p.title), ids.map((id) => (id === '2002' ? 'Remote Two' : id === '2011' ? pageUrl(id) : `Page ${id}`)));
});

test('openPage: the host opens the page through openPage, and falls back to the browser when it says false', async () => {
  const s = confSetup();
  const panel = await opened(s);
  panel.webview._receive({ type: 'openPage', url: pageUrl('1002') }); await settle();
  assert.deepStrictEqual(s.opened, [pageUrl('1002')]);
  assert.deepStrictEqual(ui.opened, []);
  const f = confSetup({ openResult: false });
  const p2 = await opened(f);
  p2.webview._receive({ type: 'openPage', url: pageUrl('1002') });
  p2.webview._receive({ type: 'openPage', url: 'javascript:alert(1)' }); await settle();
  assert.deepStrictEqual(ui.opened, [pageUrl('1002')], 'only https, and only after openPage said false');
});

// ruling 7 (note 411): the browser is given the address the page sent, a string, which VS Code opens as it is; a Uri's
// query VS Code decodes and encodes again, and Safe Links' inner "?" comes out "%253F" (note 320)
const SAFE = 'https://nam02.safelinks.protection.outlook.com/?url=https%3A%2F%2Fexample.atlassian.net%2Fwiki%2Fpages%2Fviewpage.action%3FpageId%3D123&data=05%7C01%7C';
/** What vscode.env.openExternal is given while fn runs. */
async function givenToBrowser(fn) {
  const open = vscode.env.openExternal, given = [];
  vscode.env.openExternal = (u) => { given.push(u); return open(u); };
  try { await fn(); } finally { vscode.env.openExternal = open; }
  return given;
}

test('openPage: when openPage says false, the browser is given the address the page sent, the same string', async () => {
  const s = confSetup({ openResult: false });
  const panel = await opened(s);
  const given = await givenToBrowser(async () => { panel.webview._receive({ type: 'openPage', url: SAFE }); await settle(); });
  assert.deepStrictEqual([given, ui.opened], [[SAFE], [SAFE]], 'Safe Links and all');
});

// a page of the site inside Safe Links, as the page takes it by the address inside (takeJiraClicks): jay is given that
// address, and the browser, when jay can't, the wrapper
test('openPage: a page of the site inside Safe Links goes to openPage by the address inside; on false the browser gets the wrapper', async () => {
  const INNER = `${SITE}/wiki/pages/viewpage.action?pageId=123`;
  const s = confSetup();
  const panel = await opened(s);
  panel.webview._receive({ type: 'openPage', url: SAFE }); await settle();
  assert.deepStrictEqual([s.opened, ui.opened], [[INNER], []], 'opened in jay, by the address inside');
  const f = confSetup({ openResult: false });
  const p2 = await opened(f);
  const given = await givenToBrowser(async () => { p2.webview._receive({ type: 'openPage', url: SAFE }); await settle(); });
  assert.deepStrictEqual([f.opened, given], [[INNER], [SAFE]], 'jay can\'t: the browser, given the wrapper as it is');
});

test('open chat: render says whether Perch can; a late command is found by a re-check; the message opens it with the ticket spec', async () => {
  delete ui.commands['perch.openItemChat'];
  const s = setup({ extra: { chatEveryMs: 10 } });
  const panel = await opened(s);
  assert.strictEqual(posted(panel, 'render')[0].chat, false);
  assert.deepStrictEqual(posted(panel, 'chat'), []);
  const specs = []; let answer = { result: 'opened' };
  ui.commands['perch.openItemChat'] = (spec) => { specs.push(spec); return answer; };
  await settle();
  assert.deepStrictEqual(posted(panel, 'chat'), [{ type: 'chat', chat: true }]);
  panel.webview._receive({ type: 'openChat' });
  await settle();
  assert.deepStrictEqual(specs, [ticketSpec(s.map.get('DEMO-1'))]);
  assert.strictEqual(specs[0].key, 'jira:DEMO-1');
  assert.deepStrictEqual(posted(panel, 'chatNote'), []);
  answer = { result: 'pending', window: 'acme' };
  panel.webview._receive({ type: 'openChat' });
  await settle();
  assert.deepStrictEqual(posted(panel, 'chatNote'), [{ type: 'chatNote', text: 'Its chat is being opened in the acme window.' }]);
  await panel.webview._receive({ type: 'reload' });
  await settle();
  assert.strictEqual(posted(panel, 'render').at(-1).chat, true);
  delete ui.commands['perch.openItemChat'];
});

test('open chat: the re-check stops after twelve tries, for good', async () => {
  delete ui.commands['perch.openItemChat'];
  const s = setup({ extra: { chatEveryMs: 1 } });
  let asked = 0;
  const get = vscode.commands.getCommands;
  vscode.commands.getCommands = async (...a) => { asked++; return get(...a); };
  try {
    const panel = await opened(s);
    // each look is waited for, however long it takes on a busy computer; then settle() is time for one too many
    await until(() => asked >= 13); await settle();
    assert.strictEqual(asked, 13, 'once on load, then twelve re-checks');
    await panel.webview._receive({ type: 'reload' });
    await until(() => asked >= 14); await settle();
    assert.strictEqual(asked, 14, 'a later load checks once, and starts no more re-checks');
  } finally { vscode.commands.getCommands = get; }
});

test('Perch is told when the ticket in front loads, reloads, changes or closes; not for a tab behind', async () => {
  const s = setup({ issues: [iss('DEMO-1'), iss('DEMO-2')] });
  s.tickets.open('DEMO-1');
  const p1 = ui.panels.at(-1);
  await settle();
  ui.executed.length = 0;
  p1.webview._receive({ type: 'ready' }); await settle();
  assert.strictEqual(told(), 1, 'the first load: jay has a file to name now');
  s.map.set('DEMO-1', iss('DEMO-1', { updated: '2026-11-18T10:00:00.000Z' }));
  ui.executed.length = 0;
  await s.tickets.refreshVisible();
  assert.strictEqual(told(), 1, 'a reload rewrote the file');
  p1.webview._receive({ type: 'editing', on: true });   // a clean tab closes when DEMO-2 opens; keep this one behind
  const p2 = await opened(s, 'DEMO-2');
  p1._setView(false, false);
  ui.executed.length = 0;
  p1.visible = true;
  s.map.set('DEMO-1', iss('DEMO-1', { updated: '2026-11-18T11:00:00.000Z' }));
  await s.tickets.refreshVisible(); await settle();
  assert.strictEqual(told(), 0, 'a tab behind the one in front: nothing to tell');
  p1._setView(true, true); await settle();
  assert.strictEqual(told(), 1, 'another ticket in front');
  ui.executed.length = 0;
  p1.dispose(); await settle();
  assert.strictEqual(told(), 1, 'the ticket in front closed');
  void p2;
});

test('Perch absent: the command failing is ignored', async () => {
  const s = setup();
  const real = vscode.commands.executeCommand;
  vscode.commands.executeCommand = async (id, ...a) => { if (id === 'perch.frontChanged') throw new Error("command 'perch.frontChanged' not found"); return real(id, ...a); };
  try {
    const panel = await opened(s);
    assert.strictEqual(posted(panel, 'render').length, 1);
    assert.deepStrictEqual(s.logs, []);
  } finally { vscode.commands.executeCommand = real; }
});

test('a tab the user opens is current.jira even when the window reports no focus', async () => {
  const s = setup();
  ui.focused = false;
  await opened(s);
  assert.match(s.current(), /DEMO-1:/, 'the user opened it: this window has the focus, whatever it reports');
});

test('a restored tab in a window reporting no focus leaves current.jira alone, and says so once', async () => {
  const s = setup();
  ui.focused = false;
  const panel = await restored(s);
  assert.strictEqual(s.current(), null);
  const lines = () => s.logs.filter((l) => /current\.jira/.test(l));
  assert.strictEqual(lines().length, 1);
  assert.match(lines()[0], /DEMO-1/);
  assert.match(lines()[0], /no focus/);
  s.map.set('DEMO-1', iss('DEMO-1', { updated: '2026-11-18T10:00:00.000Z' }));
  await s.tickets.refreshVisible();
  assert.strictEqual(posted(panel, 'render').length, 2);
  assert.strictEqual(lines().length, 1, 'not again on every reload');
});

test('a reload in a window reporting no focus does not take current.jira back, even for a tab the user opened, and clicked again', async () => {
  const s = setup();
  ui.focused = false;
  await opened(s);
  s.tickets.open('DEMO-1');
  assert.match(s.current(), /DEMO-1:/);
  // the user moved to another window, which wrote its own ticket there
  fs.writeFileSync(path.join(s.dir, 'current.jira'), '# Jira Task DEMO-7: elsewhere\n# https://example.atlassian.net/browse/DEMO-7\n');
  s.map.set('DEMO-1', iss('DEMO-1', { updated: '2026-11-18T10:00:00.000Z' }));
  await s.tickets.refreshVisible();
  assert.match(s.current(), /DEMO-7/);
});

test('a tab made active in a window reporting no focus becomes current.jira: only the user does that', async () => {
  const s = setup({ issues: [iss('DEMO-1'), iss('DEMO-2')] });
  const p1 = await opened(s, 'DEMO-1');
  p1.webview._receive({ type: 'editing', on: true });   // keep it when DEMO-2 opens (a clean tab would close)
  await opened(s, 'DEMO-2');
  p1._setView(false, false);
  assert.match(s.current(), /DEMO-2:/);
  ui.focused = false;
  p1._setView(true, true);
  assert.match(s.current(), /DEMO-1:/);
});

test('frontFile says once, per reason, why it has no file while a ticket tab is open', async () => {
  const s = setup({ issues: [iss('DEMO-1'), iss('DEMO-2')] });
  const why = () => s.logs.filter((l) => /^jay\.activeIssueFile/.test(l));
  assert.strictEqual(s.tickets.frontFile(), null);
  assert.deepStrictEqual(why(), [], 'no ticket tab: nothing to explain');
  s.tickets.open('DEMO-1');
  const p1 = ui.panels.at(-1);
  assert.strictEqual(s.tickets.frontFile(), null);
  assert.strictEqual(s.tickets.frontFile(), null);
  assert.strictEqual(why().length, 1, 'once, not on every call');
  assert.match(why()[0], /DEMO-1.*not loaded/);
  p1.webview._receive({ type: 'ready' }); await settle();
  assert.ok(s.tickets.frontFile());
  p1.visible = false;
  assert.strictEqual(s.tickets.frontFile(), null);
  assert.match(why().at(-1), /DEMO-1.*not visible/);
  p1.visible = true;
  fs.unlinkSync(path.join(s.dir, 'issues', 'DEMO-1.jira'));
  assert.strictEqual(s.tickets.frontFile(), null);
  assert.match(why().at(-1), /DEMO-1.*no mirror file/);
  // DEMO-1 is kept with an editor open (one tab per kind sweeps only clean tabs), so a tab lingers after DEMO-2 goes.
  p1.webview._receive({ type: 'editing', on: true });
  const p2 = await opened(s, 'DEMO-2');
  p2.dispose();
  assert.strictEqual(s.tickets.frontFile(), null);
  assert.match(why().at(-1), /no ticket tab in front/);
  assert.strictEqual(why().length, 4);
  assert.strictEqual(s.tickets.noFile('agent files off'), null);
  assert.match(why().at(-1), /agent files off/);
});
