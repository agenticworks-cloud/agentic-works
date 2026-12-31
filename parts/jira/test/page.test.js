'use strict';
// The page tab's host side: panels from the vscode stub, a scripted fake Confluence and writer, a real page mirror in a temp dir.
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { install } = require('./vscodeStub');

const { vscode, ui } = install();
const { createPages, VIEW_TYPE } = require('../src/page');
const { createPageMirror } = require('../src/pageMirror');
const { ConfluenceUnavailable } = require('../src/http');

const SITE = 'https://example.atlassian.net';
const LABEL = 'Confluence\u2064';   // a tab's: its kind, with a mark that shows as nothing for a title of its own
const doc = (t) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });
const ME = { accountId: 'acc-ann', displayName: 'Ann Example' };
const pg = (o = {}) => ({
  id: '1001', spaceId: '2001', title: 'Demo Home', status: 'current', subtype: null,
  version: { number: 12, authorId: 'acc-bo', createdAt: '2026-11-01T10:00:00.000Z' }, authorId: 'acc-ann', createdAt: '2025-01-02T03:04:05.000Z',
  parentId: '1000', adf: doc('Hello from DEMO'), webUrl: `${SITE}/wiki/spaces/DEMO/pages/1001/Demo+Home`, tinyUrl: `${SITE}/wiki/x/AbCd`,
  ancestors: [{ id: '999' }, { id: '1000' }], editor: 'v2', ...o,
});
const comment = (id, who, t, o = {}) => ({ id, kind: 'footer', authorId: who, createdAt: '2026-11-02T10:00:00.000Z', version: 1, adf: doc(t), replies: [], ...o });
// the page's one file, and a text with it as a picture
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const FILES = [{ id: 'att1', fileId: 'f1', name: 'flow.png', type: 'image/png', size: 11 }];
const withPicture = (attrs) => ({ type: 'doc', version: 1, content: [{ type: 'mediaSingle', content: [{ type: 'media', attrs: { type: 'file', id: 'f1', collection: 'contentId-1001', ...attrs } }] }] });
const settle = () => new Promise((r) => setTimeout(r, 15));
/** Waits, up to two seconds or so, until done() holds. */
const until = async (done) => { for (let i = 0; i < 130 && !done(); i++) await settle(); };
// a test's tabs go with it: one left open looks for the Agents part's command 5 s on, while a later test counts its own
// looks
test.afterEach(() => { for (const p of ui.allPanels.splice(0)) p.dispose(); });
const httpError = (status, msg) => Object.assign(new Error(msg), { name: 'JiraError', status, messages: [msg] });

function fakeConfluence(pages) {
  const calls = [];
  const rec = (name, fn) => async (...args) => { calls.push([name, ...args]); return fn(...args); };
  const c = {
    page: rec('page', (id) => { const p = pages.get(id); if (p instanceof Error) throw p; if (!p) throw httpError(404, 'Page not found'); return JSON.parse(JSON.stringify(p)); }),
    currentVersion: rec('currentVersion', (id) => pages.get(id).version.number),
    space: rec('space', () => ({ id: '2001', key: 'DEMO', name: 'Demo Space', type: 'global', homepageId: '999' })),
    titles: rec('titles', (ids) => new Map(ids.filter((i) => i === '999').map((i) => [i, 'Demo Space Home']))),
    children: rec('children', () => ({ items: [{ id: '1003', kind: 'page', title: 'Child page', position: 0 }], next: null })),
    footerComments: rec('footerComments', () => [comment('c1', 'acc-bo', 'Looks good', { replies: [comment('c2', 'acc-ann', 'Thanks')] })]),
    inlineComments: rec('inlineComments', () => [comment('i1', 'acc-bo', 'Typo?', { kind: 'inline', quote: 'Hello', resolved: false })]),
    attachments: rec('attachments', () => FILES), attachment: rec('attachment', () => PNG),
    users: rec('users', (ids) => new Map(ids.filter((i) => i === 'acc-ann' || i === 'acc-bo').map((i) => [i, { accountId: i, displayName: i === 'acc-ann' ? 'Ann Example' : 'Bo Sample' }]))),
  };
  return { c, calls, count: (n) => calls.filter((x) => x[0] === n).length };
}
function fakeWriter(result = { ok: true, kind: null, message: null, value: { version: 13 } }) {
  const calls = [];
  const w = { pending: () => false };
  for (const n of ['savePage', 'addComment', 'reply', 'editComment']) w[n] = async (...a) => { calls.push([n, ...a]); return result; };
  return { writer: w, calls };
}

function setup({ pages = [pg()], access = 'full', writerResult, extra = {} } = {}) {
  ui.panels.length = 0; ui.focused = true; ui.opened.length = 0; ui.executed.length = 0;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-page-'));
  const logs = [];
  const map = new Map(pages.map((p) => [p.id, p]));
  const f = fakeConfluence(map); const w = fakeWriter(writerResult);
  const shown = []; const searched = [];
  const mirror = createPageMirror({ dir });
  const pagesApi = createPages({
    vscode, extensionUri: vscode.Uri.file('/ext'), confluence: f.c, writer: w.writer, mirror, me: ME,
    onShown: (id) => shown.push(id), searchUsers: async (q) => { searched.push(q); return [{ accountId: 'acc-bo', displayName: 'Bo Sample' }]; },
    access: () => access, canRead: () => true, canReadFiles: () => true, isFocused: () => ui.focused, siteUrl: () => SITE, log: (e) => logs.push(String(e)), ...extra,
  });
  const file = path.join(dir, 'pages', 'DEMO-1001.confluence');
  return { dir, map, f, w, shown, searched, mirror, pages: pagesApi, file, logs, current: () => { try { return fs.readFileSync(path.join(dir, 'current.confluence'), 'utf8'); } catch (_) { return null; } } };
}
async function opened(s, id = '1001', o) {
  const ok = await s.pages.open(id, o);
  assert.strictEqual(ok, true);
  const panel = ui.panels[ui.panels.length - 1];
  panel.webview._receive({ type: 'ready' });
  await settle();
  return panel;
}
const posted = (panel, type) => panel.webview.posted.filter((m) => m.type === type);
/** A tab VS Code brings back at startup (the serializer), not one the user opened. */
async function restored(s, id = '1001') {
  const panel = vscode.window.createWebviewPanel('jay.page', 'Confluence page', 1, {});
  await ui.serializer.deserializeWebviewPanel(panel, { pageId: id });
  panel.webview._receive({ type: 'ready' });
  await settle();
  return panel;
}
const told = () => ui.executed.filter((c) => c[0] === 'perch.frontChanged').length;
const bump = (s, o = {}) => s.map.set('1001', pg({ version: { number: 13, authorId: 'acc-bo', createdAt: '2026-11-03T10:00:00.000Z' }, ...o }));

test('the render message carries the owner\'s linkRules', async () => {
  const rules = { site: 'https://example.atlassian.net', pages: true, projects: ['DEMO'] };
  const s = setup({ extra: { linkRules: () => rules } });
  const [r] = posted(await opened(s), 'render');
  assert.deepStrictEqual(r.linkRules, rules);
  assert.deepStrictEqual(posted(await opened(setup()), 'render')[0].linkRules, { site: null, pages: false, projects: [] }, 'an owner with none');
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
  assert.deepStrictEqual([...html.matchAll(/<link rel="stylesheet" href="[^"]*\/([^"/]+)">/g)].map((s) => s[1]), ['ticket.css', 'page.css'], 'a ticket\'s styles, its footer\'s among them, then its own');
  // pictures.js and keptPage.js, which the page's own script asks for its pictures and what the tab held, before that one
  assert.deepStrictEqual([...html.matchAll(/<script nonce="([^"]+)" src="file:\/\/\/ext\/media\/([^"/]+)"><\/script>/g)].map((s) => [s[1], s[2]]),
    ['prosemirror.js', 'adfPm.js', 'ticketEditor.js', 'pictures.js', 'keptPage.js', 'page.js'].map((f) => [nonce, f]));
});

test('open creates one panel labelled Confluence, renders it and writes the agent file', async () => {
  const s = setup();
  const panel = await opened(s);
  assert.strictEqual(panel.viewType, VIEW_TYPE);
  assert.strictEqual(VIEW_TYPE, 'jay.page');
  assert.strictEqual(panel.title, LABEL, 'one page tab, so its label names the kind (with a mark that shows as nothing); the page shows its title');
  assert.strictEqual(panel.options.retainContextWhenHidden, true);
  assert.match(panel.webview.html, /script-src 'nonce-/);
  assert.match(panel.webview.html, /page\.js/);
  const [r] = posted(panel, 'render');
  assert.strictEqual(r.page.id, '1001');
  assert.deepStrictEqual(r.space, { key: 'DEMO', name: 'Demo Space' });
  assert.deepStrictEqual(r.path, [
    { id: '999', title: 'Demo Space Home', url: `${SITE}/wiki/spaces/DEMO/pages/999` },
    { id: '1000', title: '…', url: `${SITE}/wiki/spaces/DEMO/pages/1000` },
  ]);
  assert.deepStrictEqual(r.names, { 'acc-ann': 'Ann Example', 'acc-bo': 'Bo Sample' });
  assert.deepStrictEqual(r.footer.map((c) => c.id), ['c1']);
  assert.deepStrictEqual(r.inline.map((c) => c.id), ['i1']);
  assert.deepStrictEqual(r.me, ME);
  assert.strictEqual(r.editable, true);
  assert.strictEqual(r.readOnlyReason, null);
  assert.strictEqual(r.browseUrl, pg().webUrl);
  const text = fs.readFileSync(s.file, 'utf8');
  assert.match(text, /Confluence page 1001: Demo Home/);
  assert.match(text, /Path: Demo Space Home › …/);
  assert.match(text, /Space: DEMO \(Demo Space\)/);
  assert.match(text, /Child page \(1003\)/);
  assert.match(text, /Bo Sample:\n  Looks good/);
  assert.match(text, /> Hello\n.* Bo Sample: Typo\?/);
  assert.strictEqual(s.current().replace(/^# Brought to the front: .*\n/m, ''), text);
  assert.strictEqual(s.pages.frontFile(), s.file);
  assert.deepStrictEqual(s.shown, ['1001']);
  assert.ok(s.pages.has('1001'));
  // again: the same tab, revealed, nothing fetched
  const before = s.f.calls.length;
  panel._setView(true, false);
  assert.strictEqual(await s.pages.open('1001'), true);
  assert.strictEqual(ui.panels.length, 1);
  assert.strictEqual(panel.revealed, 1);
  assert.strictEqual(s.f.calls.length, before);
});

test('the names of its author, its last editor and all who commented are asked for at once, each once; without them it still shows', async () => {
  const s = setup({ pages: [pg({ authorId: 'acc-1', version: { ...pg().version, authorId: 'acc-2' } })] });
  s.f.c.footerComments = async () => [comment('c1', 'acc-3', 'a', { replies: [comment('c2', 'acc-4', 'b')] }), comment('c4', 'acc-1', 'c'), comment('c5', null, 'd')];
  s.f.c.inlineComments = async () => [comment('i1', 'acc-5', 'e', { kind: 'inline', replies: [comment('i2', 'acc-6', 'f')] })];
  await opened(s);
  assert.deepStrictEqual(s.f.calls.filter(([n]) => n === 'users'), [['users', ['acc-1', 'acc-2', 'acc-3', 'acc-4', 'acc-5', 'acc-6']]]);
  s.f.c.users = async () => { throw httpError(500, 'down'); };
  s.map.set('1002', pg({ id: '1002', version: undefined }));   // nor with what Confluence doesn't tell of its last change
  assert.deepStrictEqual(posted(await opened(s, '1002'), 'render').map((m) => m.names), [{}]);
});

test('a 404 or 403 posts loadError and writes no file', async () => {
  for (const [status, msg] of [[404, 'Page not found'], [403, 'Not permitted']]) {
    const s = setup();
    s.map.set('1001', httpError(status, msg));
    const panel = await opened(s);
    assert.deepStrictEqual(posted(panel, 'loadError').map((m) => m.message), [msg]);
    assert.strictEqual(posted(panel, 'render').length, 0);
    assert.ok(!fs.existsSync(s.file));
    assert.strictEqual(s.current(), null);
    assert.deepStrictEqual(s.shown, []);
    assert.strictEqual(s.pages.frontFile(), null);
    panel.dispose();
  }
});

test('the 30 s refresh: unchanged posts nothing, new while editing posts stale, new while not editing re-renders', async () => {
  const s = setup();
  const panel = await opened(s);
  const n = panel.webview.posted.length;
  await s.pages.refreshVisible();
  assert.strictEqual(panel.webview.posted.length, n, 'unchanged: nothing posted');
  assert.strictEqual(s.f.count('page'), 1, 'only the version number was read');
  panel.webview._receive({ type: 'editing', on: true });
  bump(s, { title: 'Renamed' });
  await s.pages.refreshVisible();
  assert.strictEqual(posted(panel, 'stale').length, 1);
  assert.strictEqual(posted(panel, 'render').length, 1, 'editing: no re-render');
  panel.webview._receive({ type: 'editing', on: false });
  await s.pages.refreshVisible();
  assert.strictEqual(posted(panel, 'render').length, 2);
  assert.strictEqual(posted(panel, 'render')[1].page.title, 'Renamed');
  assert.strictEqual(panel.title, LABEL, 'a renamed page keeps the kind label');
  assert.match(fs.readFileSync(s.file, 'utf8'), /Renamed/);
});

// ---- pictures (note 420, "Pictures"): which file each is, and how it is read, is in pictures.test.js
test("a picture the page asks for is read from the page's files and answered; each load looks at them anew", async () => {
  const s = setup(), panel = await opened(s);
  panel.webview._receive({ type: 'picture', key: 'one', id: 'f1', name: 'flow.png', collection: 'contentId-1001' });
  await settle();
  assert.deepStrictEqual(posted(panel, 'picture'), [{ type: 'picture', key: 'one', uri: `data:image/png;base64,${PNG.toString('base64')}`, name: 'flow.png' }], 'by the key it was asked for with');
  panel.webview._receive({ type: 'picture', key: 'its name', id: 'f1', nameOnly: true });
  panel.webview._receive({ type: 'picture', key: 'two', id: 'f2' });
  await settle();
  assert.deepStrictEqual(posted(panel, 'picture').slice(1), [{ type: 'picture', key: 'its name', uri: null, name: 'flow.png' }, { type: 'picture', key: 'two', uri: null }]);
  assert.deepStrictEqual(s.f.calls.filter(([n]) => /^attachment/.test(n)), [['attachments', '1001'], ['attachment', '1001', 'att1', 8 * 1024 * 1024]]);
  // he adds a file and reloads: it is there
  s.f.c.attachments = async () => [...FILES, { ...FILES[0], id: 'att2', fileId: 'f2', name: 'two.png' }];
  panel.webview._receive({ type: 'reload' }); await settle();
  panel.webview._receive({ type: 'picture', id: 'f2' }); await settle();
  assert.strictEqual(posted(panel, 'picture').pop().name, 'two.png');
});
test('a picture asked for in a tab that has not loaded is let be', async () => {
  const s = setup({ pages: [] }), panel = await opened(s), heard = s.logs.length;
  panel.webview._receive({ type: 'picture', id: 'f1' }); await settle();
  assert.deepStrictEqual([posted(panel, 'picture'), s.logs.slice(heard)], [[], []]);
});
test("a picture that can't be read is a line in the log, never an error, which would sign him out", async () => {
  const s = setup(), panel = await opened(s), heard = s.logs.length;
  s.f.c.attachments = async () => { throw httpError(403, 'https://media.example.net/x?token=y'); };
  panel.webview._receive({ type: 'picture', key: 'k', id: 'f1' }); await settle();
  assert.deepStrictEqual(posted(panel, 'picture'), [{ type: 'picture', key: 'k', uri: null, again: true }]);
  assert.deepStrictEqual(s.logs.slice(heard), ["a picture couldn't be read: JiraError 403"]);
});
test("a sign-in that was refused a picture isn't asked for more as the page loads anew, or by another page, until there is another", async () => {
  const s = setup({ pages: [pg(), pg({ id: '1002' })] }), panel = await opened(s);
  let asked = 0, fails = true;
  s.f.c.attachments = async () => { asked++; if (fails) throw new ConfluenceUnavailable(); return FILES; };
  const ask = async (tab) => { tab.webview._receive({ type: 'picture', id: 'f1' }); await settle(); return [asked, posted(tab, 'picture').pop().again]; };
  assert.deepStrictEqual(await ask(panel), [1, true]);
  panel.webview._receive({ type: 'reload' }); await settle();
  assert.deepStrictEqual([posted(panel, 'render').length, await ask(panel), await ask(await opened(s, '1002'))], [2, [1, true], [1, true]]);
  fails = false; s.pages.resumeWaiting();
  assert.deepStrictEqual(await ask(ui.panels.at(-1)), [2, undefined]);
});
test('once there is a sign-in, every tab that waited for one loads, and no other does', async () => {
  const s = setup({ pages: [pg(), pg({ id: '1002' }), pg({ id: '1003' })] }), { page } = s.f.c, tabs = [];
  const open = async (id) => { tabs.push(await opened(s, id)); tabs.at(-1).webview._receive({ type: 'unsent', on: true }); };   // so the next has a tab of its own
  await open('1001');
  s.f.c.page = async () => { throw Object.assign(new Error('sign in'), { name: 'SignInNeeded' }); };
  await open('1002'); await open('1003');
  s.f.c.page = page;
  s.pages.resumeWaiting(); await settle();
  assert.deepStrictEqual(tabs.map((t) => t.webview.posted.map((m) => m.type).filter((x) => ['waiting', 'render'].includes(x))), [['render'], ['waiting', 'render'], ['waiting', 'render']]);
});
test('the page is told whether its pictures can be read, and hears at once when signing in again has changed it', async () => {
  let can = false, asked = 0;
  const s = setup({ extra: { canReadFiles: () => can, signInAgain: async () => { asked++; can = true; } } }), panel = await opened(s);
  assert.strictEqual(posted(panel, 'render')[0].pictures, false);
  await s.pages.refreshVisible();
  assert.strictEqual(posted(panel, 'pictures').length, 0);
  panel.webview._receive({ type: 'editing', on: true });   // what he is typing stays as it is
  panel.webview._receive({ type: 'signIn' }); await settle();
  assert.strictEqual(asked, 1);
  assert.deepStrictEqual(posted(panel, 'pictures'), [{ type: 'pictures', on: true }]);
  // the poll says it too, as he may sign in elsewhere: once, and even when the page itself can't be read
  can = false; s.f.c.currentVersion = async () => { throw new Error('down'); };
  await s.pages.refreshVisible(); await s.pages.refreshVisible();
  assert.deepStrictEqual(posted(panel, 'pictures').slice(1), [{ type: 'pictures', on: false }]);
  assert.strictEqual(posted(panel, 'render').length, 1);
});
test('signing in again in vain: the page is told at once, and so is each opened after it, until the pictures can be read', async () => {
  let can = false, ends;
  const s = setup({ pages: [pg(), pg({ id: '1002' })], extra: { canReadFiles: () => can, signInAgain: () => new Promise((r) => { ends = r; }) } });
  const panel = await opened(s); panel.webview._receive({ type: 'unsent', on: true });   // so the next page has a tab of its own
  panel.webview._receive({ type: 'signIn' }); await settle();
  assert.deepStrictEqual(posted(panel, 'pictures'), [], 'not while he signs in');
  ends(); await settle(); await s.pages.refreshVisible();
  assert.deepStrictEqual(posted(panel, 'pictures'), [{ type: 'pictures', on: 'still not' }], 'once');
  const next = await opened(s, '1002');
  assert.deepStrictEqual([panel.disposed, posted(next, 'render')[0].pictures], [false, 'still not']);
  can = true; await s.pages.refreshVisible();
  assert.deepStrictEqual([panel, next].map((p) => posted(p, 'pictures').at(-1)), Array(2).fill({ type: 'pictures', on: true }));
});
test('signed in again, the page hears of its pictures only once Confluence can be asked for them', async () => {
  let files = false, ready = true;
  const s = setup({ extra: { canReadFiles: () => files, canRead: () => ready, signInAgain: async () => { files = true; ready = false; } } }), panel = await opened(s);
  panel.webview._receive({ type: 'signIn' }); await settle();
  assert.deepStrictEqual(posted(panel, 'pictures'), [], 'it would ask for them in vain, and rest');
  ready = true; await s.pages.refreshVisible();
  assert.deepStrictEqual(posted(panel, 'pictures'), [{ type: 'pictures', on: true }]);
});
test('Sign in again pressed once more meanwhile, which ends at once: nothing is said of it before the sign-in under way has ended', async () => {
  const runs = [], s = setup({ extra: { canReadFiles: () => false, signInAgain: () => new Promise((ok, fail) => { runs.push({ ok, fail }); }) } }), panel = await opened(s);
  const press = async () => { panel.webview._receive({ type: 'signIn' }); await settle(); }, told = async () => { await settle(); await s.pages.refreshVisible(); return posted(panel, 'pictures').map((m) => m.on); };
  await press(); await press();
  runs[1].ok(); assert.deepStrictEqual(await told(), []);
  runs[0].fail(new Error('no terminal')); assert.deepStrictEqual(await told(), [], 'it failed, which tells nothing of the pictures');
  await press(); runs[2].ok(); assert.deepStrictEqual(await told(), ['still not']);
});
test("the copy has the name of a picture the text has without one, asked for only then, and where files can be read", async () => {
  const copy = (s) => fs.readFileSync(s.file, 'utf8'), nameless = pg({ adf: withPicture() });
  let s = setup({ pages: [nameless] }), panel = await opened(s);
  assert.match(copy(s), /## Body\n\[image: flow\.png\]\n/);
  assert.strictEqual(posted(panel, 'render')[0].page.adf.content[0].content[0].attrs.alt, undefined, "the page's text, which he may edit, is as Confluence has it");
  panel.webview._receive({ type: 'picture', id: 'f1' }); await settle();
  assert.strictEqual(s.f.count('attachments'), 1, 'one question for both');
  for (const [pages, extra] of [[[pg({ adf: withPicture({ alt: 'flow.png' }) })], {}], [[nameless], { canReadFiles: () => false }]]) {
    s = setup({ pages, extra }); await opened(s);
    assert.strictEqual(s.f.count('attachments'), 0);
  }
  assert.match(copy(s), /## Body\n\[image\]\n/);
  // one in a comment alone; and names that can't be had cost nothing else
  s = setup(); s.f.c.footerComments = async () => [comment('c1', 'acc-bo', '', { replies: [comment('c2', 'acc-ann', '', { adf: withPicture() })] })];
  await opened(s);
  assert.match(copy(s), /Ann Example:\n +\[image: flow\.png\]\n/);
  s = setup({ pages: [nameless] }); s.f.c.attachments = async () => { throw httpError(403, 'https://media.example.net/x?token=y'); };
  panel = await opened(s);
  assert.strictEqual(posted(panel, 'render').length, 1);
  assert.match(copy(s), /## Body\n\[image\]\n/);
  assert.deepStrictEqual(s.logs.filter((l) => /names/.test(l)), ["the names of a page's files couldn't be read: JiraError 403"]);
});

test('refreshVisible rethrows offline and throttling for the poller; logs the rest', async () => {
  const s = setup();
  await opened(s);
  const err = (name, status) => Object.assign(new Error(name), { name, status });
  for (const e of [err('Offline'), err('JiraError', 429), err('JiraError', 503)]) {
    s.f.c.currentVersion = async () => { throw e; };
    await assert.rejects(s.pages.refreshVisible(), (x) => x === e);
  }
  s.f.c.currentVersion = async () => { throw err('JiraError', 500); };
  await s.pages.refreshVisible();
});

test('save with base 12 calls savePage, posts pending then result, then reloads on ok', async () => {
  const s = setup();
  const panel = await opened(s);
  bump(s, { title: 'New title', adf: doc('New body') });
  panel.webview._receive({ type: 'save', title: 'New title', adf: doc('New body'), base: 12 });
  await settle();
  assert.deepStrictEqual(s.w.calls, [['savePage', '1001', { title: 'New title', adf: doc('New body'), baseVersion: 12 }]]);
  const ops = panel.webview.posted.filter((m) => m.type === 'pending' || m.type === 'result');
  assert.deepStrictEqual(ops.map((m) => [m.type, m.op]), [['pending', 'page'], ['result', 'page']]);
  assert.strictEqual(ops[1].result.ok, true);
  const renders = posted(panel, 'render');
  assert.strictEqual(renders.length, 2);
  assert.strictEqual(renders[1].page.version.number, 13);
  assert.match(s.current(), /New body/);
});

test('a conflict is posted and nothing is re-read', async () => {
  const s = setup({ writerResult: { ok: false, kind: 'conflict', message: 'Changed in Confluence since you opened it', value: null } });
  const panel = await opened(s);
  panel.webview._receive({ type: 'save', title: 'T', adf: doc('x'), base: 12 });
  await settle();
  assert.strictEqual(posted(panel, 'result')[0].result.kind, 'conflict');
  assert.strictEqual(posted(panel, 'render').length, 1);
});

test('no write when this sign-in cannot edit Confluence', async () => {
  const s = setup({ access: 'read' });
  const panel = await opened(s);
  const [r] = posted(panel, 'render');
  assert.deepStrictEqual([r.editable, r.readOnlyReason], [false, "This sign-in can't edit Confluence"]);
  panel.webview._receive({ type: 'save', title: 'T', adf: doc('x'), base: 12 });
  panel.webview._receive({ type: 'comment', adf: doc('c') });
  await settle();
  assert.deepStrictEqual(posted(panel, 'result').map((m) => [m.op, m.result.ok, m.result.kind, m.result.message]), [
    ['page', false, 'rejected', "This sign-in can't edit Confluence"], ['comment', false, 'rejected', "This sign-in can't edit Confluence"]]);
  assert.deepStrictEqual(s.w.calls, []);
});

test('legacy, unconvertible, live and archived pages render read-only and refuse a save', async () => {
  for (const [o, reason] of [[{ editor: 'v1' }, 'legacy'], [{ adf: null }, 'legacy'], [{ subtype: 'live' }, 'live'], [{ status: 'archived' }, 'archived']]) {
    const s = setup({ pages: [pg(o)] });
    const panel = await opened(s);
    const [r] = posted(panel, 'render');
    assert.deepStrictEqual([r.editable, r.readOnlyReason], [false, reason], JSON.stringify(o));
    panel.webview._receive({ type: 'save', title: 'T', adf: doc('x'), base: 12 });
    await settle();
    assert.deepStrictEqual(posted(panel, 'result').map((m) => [m.op, m.result.kind]), [['page', 'rejected']]);
    assert.deepStrictEqual(s.w.calls, []);
    panel.dispose();
  }
});

test('a save without a numeric base, or before the tab has loaded, is answered and not sent', async () => {
  const s = setup();
  await s.pages.open('1001');
  const early = ui.panels[0];
  early.webview._receive({ type: 'save', title: 'T', adf: doc('x'), base: 12 });
  early.webview._receive({ type: 'editComment', id: 'c2', kind: 'footer', adf: doc('x'), base: 1, loaded: doc('Thanks') });
  await settle();
  assert.deepStrictEqual(posted(early, 'result').map((m) => [m.op, m.result.message]), [['page', 'Not loaded yet'], ['comment:c2', 'Not loaded yet']]);
  early.webview._receive({ type: 'ready' }); await settle();
  early.webview._receive({ type: 'save', title: 'T', adf: doc('x') });
  early.webview._receive({ type: 'save', title: 'T', adf: doc('x'), base: '12' });
  early.webview._receive({ type: 'save', title: '  ', adf: doc('x'), base: 12 });
  early.webview._receive({ type: 'comment', adf: 'not adf' });
  await settle();
  assert.deepStrictEqual(posted(early, 'result').slice(2).map((m) => [m.op, m.result.kind]), [['page', 'rejected'], ['page', 'rejected'], ['page', 'rejected'], ['comment', 'rejected']]);
  assert.deepStrictEqual(s.w.calls, []);
});

test('comments, replies and comment edits go to the writer under their ops', async () => {
  const s = setup();
  const panel = await opened(s);
  panel.webview._receive({ type: 'comment', adf: doc('c') }); await settle();
  panel.webview._receive({ type: 'comment', adf: doc('c'), since: 5 }); await settle();
  panel.webview._receive({ type: 'reply', parentId: 'i1', kind: 'inline', adf: doc('r') }); await settle();
  panel.webview._receive({ type: 'reply', parentId: 'i1', kind: 'inline', adf: doc('r'), since: 6 }); await settle();
  panel.webview._receive({ type: 'editComment', id: 'c2', kind: 'footer', adf: doc('e'), base: 1, loaded: doc('Thanks') }); await settle();
  panel.webview._receive({ type: 'editComment', id: 'nope', kind: 'footer', adf: doc('e'), base: 1, loaded: doc('x') }); await settle();
  assert.deepStrictEqual(s.w.calls, [
    ['addComment', '1001', doc('c'), undefined], ['addComment', '1001', doc('c'), 5],
    ['reply', '1001', 'i1', 'inline', doc('r'), undefined], ['reply', '1001', 'i1', 'inline', doc('r'), 6], ['editComment', '1001', 'c2', 'footer', doc('e'), 1, doc('Thanks')]]);
  assert.deepStrictEqual(posted(panel, 'pending').map((m) => m.op), ['comment', 'comment', 'reply:i1', 'reply:i1', 'comment:c2']);
  assert.deepStrictEqual(posted(panel, 'result').pop(), { type: 'result', op: 'comment:nope', result: { ok: false, kind: 'rejected', message: 'That comment is no longer loaded; reload', value: null } });
});

test('after a failed read-back the next write re-reads and sends nothing', async () => {
  const s = setup();
  const panel = await opened(s);
  const real = s.f.c.page;
  s.f.c.page = async () => { throw Object.assign(new Error('Offline'), { name: 'Offline' }); };
  panel.webview._receive({ type: 'save', title: 'T', adf: doc('x'), base: 12 }); await settle();
  s.f.c.page = real;
  panel.webview._receive({ type: 'save', title: 'T', adf: doc('x'), base: 12 }); await settle();
  assert.strictEqual(s.w.calls.length, 1);
  assert.deepStrictEqual([posted(panel, 'result').pop().result.kind], ['failed']);
  assert.strictEqual(posted(panel, 'render').length, 2, 're-read and re-rendered');
});

test('links: Confluence pages open in jay with their comment, other https links in the browser, Jira keys as tickets', async () => {
  const s = setup({ pages: [pg(), pg({ id: '1002', title: 'Other' })] });
  const panel = await opened(s);
  panel.webview._receive({ type: 'editing', on: true }); // kept when 1002 opens: one page tab per kind sweeps only clean tabs
  panel.webview._receive({ type: 'openPage', url: `${SITE}/wiki/spaces/DEMO/pages/1002/Other?focusedCommentId=77` }); await settle();
  assert.strictEqual(ui.panels.length, 2);
  const other = ui.panels[1];
  other.webview._receive({ type: 'ready' }); await settle();
  assert.strictEqual(posted(other, 'render')[0].page.id, '1002');
  assert.deepStrictEqual(posted(other, 'scrollTo'), [{ type: 'scrollTo', commentId: '77' }]);
  for (const url of ['https://example.com/a', 'javascript:alert(1)', 'http://x', 42]) panel.webview._receive({ type: 'openPage', url });
  panel.webview._receive({ type: 'openExternal', url: 'file:///etc/passwd' });
  panel.webview._receive({ type: 'openExternal' });
  await settle();
  assert.deepStrictEqual(ui.opened, ['https://example.com/a', pg().webUrl]);
  panel.webview._receive({ type: 'open', key: 'DEMO-7' });
  panel.webview._receive({ type: 'open', key: 'not a key' });
  await settle();
  assert.deepStrictEqual(ui.executed.filter((c) => c[0] !== 'perch.frontChanged'), [['jay.openTicket', 'DEMO-7']]);
  // an open tab asked for a comment scrolls to it
  await s.pages.open('1001', { commentId: 'c1' }); await settle();
  assert.deepStrictEqual(posted(panel, 'scrollTo'), [{ type: 'scrollTo', commentId: 'c1' }]);
});

// ruling 7 (note 411): the browser is given the address the page sent, a string, which VS Code opens as it is; a Uri's
// query VS Code decodes and encodes again, and Safe Links' inner "?" comes out "%253F" (note 320)
const wrapSafe = (u) => 'https://nam02.safelinks.protection.outlook.com/?url=' + encodeURIComponent(u) + '&data=05%7C01%7C';
/** What vscode.env.openExternal is given while fn runs. */
async function givenToBrowser(fn) {
  const open = vscode.env.openExternal, given = [];
  vscode.env.openExternal = (u) => { given.push(u); return open(u); };
  try { await fn(); } finally { vscode.env.openExternal = open; }
  return given;
}

test('links: an address of the site jay does not show goes to the browser as the page sent it, the same string', async () => {
  const s = setup();
  const panel = await opened(s);
  const BLOG = wrapSafe(`${SITE}/wiki/spaces/DEMO/blog/2026/11/20/3003/Post?focusedCommentId=5`);
  const given = await givenToBrowser(async () => { panel.webview._receive({ type: 'openPage', url: BLOG }); await settle(); });
  assert.deepStrictEqual([given, ui.opened, ui.panels.length], [[BLOG], [BLOG], 1], 'a blog post, inside Safe Links: the browser, given the wrapper as it is');
});

// a page of the site inside Safe Links, as the page takes it by the address inside (takeJiraClicks): jay opens it by that
// address; what jay doesn't show goes to the browser, wrapper and all (above)
test('links: a page of the site inside Safe Links opens in jay by the address inside, with its comment', async () => {
  const s = setup({ pages: [pg(), pg({ id: '1002', title: 'Other' })] });
  const panel = await opened(s);
  panel.webview._receive({ type: 'editing', on: true }); // kept when 1002 opens: one page tab per kind sweeps only clean tabs
  panel.webview._receive({ type: 'openPage', url: wrapSafe(`${SITE}/wiki/spaces/DEMO/pages/1002/Other?focusedCommentId=77`) }); await settle();
  assert.deepStrictEqual([ui.panels.length, ui.opened], [2, []], 'a tab of its own, and not the browser');
  const other = ui.panels[1];
  other.webview._receive({ type: 'ready' }); await settle();
  assert.strictEqual(posted(other, 'render')[0].page.id, '1002');
  assert.deepStrictEqual(posted(other, 'scrollTo'), [{ type: 'scrollTo', commentId: '77' }]);
});

test('open refuses what is not a page id, and works only with a Confluence sign-in', async () => {
  const s = setup({ access: 'none' });
  assert.strictEqual(await s.pages.open('1001'), false);
  const t = setup();
  assert.strictEqual(await t.pages.open('../1001'), false);
  assert.strictEqual(ui.panels.length, 0);
});

test('searchUsers answers with users and the request id', async () => {
  const s = setup();
  const panel = await opened(s);
  panel.webview._receive({ type: 'searchUsers', query: 'bo', requestId: 4 }); await settle();
  assert.deepStrictEqual(s.searched, ['bo']);
  assert.deepStrictEqual(posted(panel, 'users'), [{ type: 'users', requestId: 4, users: [{ accountId: 'acc-bo', displayName: 'Bo Sample' }] }]);
});

test('current.confluence and onShown follow the tab in front of the focused window; closing removes the file', async () => {
  const s = setup({ pages: [pg(), pg({ id: '1002', title: 'Other' })] });
  ui.focused = false;
  const panel = await restored(s);
  assert.ok(fs.existsSync(s.file));
  assert.strictEqual(s.current(), null, 'restored, unfocused: not current');
  assert.deepStrictEqual(s.shown, ['1001'], 'loading counts as shown');
  ui.setFocus(true);
  assert.match(s.current(), /page 1001/);
  assert.deepStrictEqual(s.shown, ['1001', '1001']);
  panel.webview._receive({ type: 'editing', on: true }); // kept when 1002 opens: one page tab per kind sweeps only clean tabs
  const other = await opened(s, '1002');
  assert.match(s.current(), /page 1002/);
  panel._setView(true, true);
  assert.match(s.current(), /page 1001/);
  assert.deepStrictEqual(s.shown.slice(-1), ['1001']);
  panel.dispose();
  assert.ok(!fs.existsSync(s.file));
  assert.strictEqual(s.pages.has('1001'), false);
  void other;
});

test('a tab waiting for sign-in loads on resumeWaiting; the serializer restores tabs', async () => {
  const s = setup();
  s.map.set('1001', Object.assign(new Error('sign in'), { name: 'SignInNeeded' }));
  const panel = await opened(s);
  assert.strictEqual(posted(panel, 'waiting').length, 1);
  s.map.set('1001', pg());
  s.pages.resumeWaiting(); await settle();
  assert.strictEqual(posted(panel, 'render').length, 1);
  s.pages.disposeAll();
  assert.ok(panel.disposed);
  const restored = vscode.window.createWebviewPanel('jay.page', 'Demo Home', 1, {});
  await ui.serializer.deserializeWebviewPanel(restored, { pageId: '1001' });
  assert.strictEqual(restored.title, LABEL, 'a tab kept from before, labelled with its title, takes the kind label');
  restored.webview._receive({ type: 'ready' }); await settle();
  assert.strictEqual(posted(restored, 'render').length, 1);
  assert.strictEqual(restored.title, LABEL, 'and keeps it once the page loads');
  const bad = vscode.window.createWebviewPanel('jay.page', 'x', 1, {});
  await ui.serializer.deserializeWebviewPanel(bad, { pageId: 'x/../1' });
  assert.ok(bad.disposed);
  s.pages.dispose();
});

test('the agent file says newest 50 of 60 when footerComments saw 60', async () => {
  const s = setup();
  s.f.c.footerComments = async () => Object.assign(Array.from({ length: 50 }, (_, i) => comment('c' + i, 'acc-bo', 'n' + i)), { total: 60 });
  await opened(s);
  assert.ok(fs.readFileSync(s.file, 'utf8').includes('## Comments (newest 50 of 60)\n'));
});

test("unavailable(): waiting tabs get a loadError with the Confluence-unavailable copy; loaded tabs are left alone", async () => {
  const s = setup({ pages: [pg(), pg({ id: '1002', title: 'Other' })] });
  const loaded = await opened(s, '1002');
  s.map.set('1001', Object.assign(new Error('sign in'), { name: 'SignInNeeded' }));
  const waiting = await opened(s);
  assert.strictEqual(posted(waiting, 'waiting').length, 1);
  s.pages.unavailable("Confluence isn't available with this sign-in");
  assert.deepStrictEqual(posted(waiting, 'loadError').map((m) => m.message), ["Confluence isn't available with this sign-in"]);
  assert.strictEqual(posted(loaded, 'loadError').length, 0);
  s.map.set('1001', pg());
  s.pages.resumeWaiting(); await settle();
  assert.strictEqual(posted(waiting, 'render').length, 1, 'Confluence coming back (a later probe) still loads it');
  s.pages.disposeAll(); s.pages.dispose();
});

test('open chat: render says whether Perch can; a late command is found by a re-check; the message opens it with the page spec', async () => {
  delete ui.commands['perch.openItemChat'];
  const s = setup({ extra: { chatEveryMs: 10 } });
  const panel = await opened(s);
  assert.strictEqual(posted(panel, 'render')[0].chat, false);
  assert.deepStrictEqual(posted(panel, 'chat'), []);
  const specs = []; let answer = { result: 'opened' };
  ui.commands['perch.openItemChat'] = (spec) => { specs.push(spec); return answer; };
  await settle();
  assert.deepStrictEqual(posted(panel, 'chat'), [{ type: 'chat', chat: true }]);
  await settle();
  assert.strictEqual(posted(panel, 'chat').length, 1, 'found: no more re-checks');
  panel.webview._receive({ type: 'openChat' });
  await settle();
  assert.deepStrictEqual(specs, [{
    key: 'confluence:1001', name: 'Demo Home', tooltip: 'Demo Home · Demo Space',
    about: 'This chat is about the Confluence page Demo Home (page id 1001).',
  }]);
  assert.deepStrictEqual(posted(panel, 'chatNote'), [], 'opened: nothing to say');
  answer = { result: 'elsewhere', window: 'acme' };
  panel.webview._receive({ type: 'openChat' });
  await settle();
  assert.deepStrictEqual(posted(panel, 'chatNote'), [{ type: 'chatNote', text: 'Its chat is open in the acme window.' }]);
  // a render after that says chat: true at once
  bump(s);
  await s.pages.refreshVisible();
  assert.strictEqual(posted(panel, 'render').at(-1).chat, true);
  delete ui.commands['perch.openItemChat'];
});

test('open chat: the re-check stops after twelve tries, for good, and when the tab closes', async () => {
  delete ui.commands['perch.openItemChat'];
  const s = setup({ extra: { chatEveryMs: 1 } });
  let asked = 0;
  const get = vscode.commands.getCommands;
  vscode.commands.getCommands = async (...a) => { asked++; return get(...a); };
  try {
    const first = await opened(s);
    // each look is waited for, however long it takes on a busy computer; then settle() is time for one too many
    await until(() => asked >= 13); await settle();
    assert.strictEqual(asked, 13, 'once on load, then twelve re-checks');
    await first.webview._receive({ type: 'reload' });
    await until(() => asked >= 14); await settle();
    assert.strictEqual(asked, 14, 'a later load checks once, and starts no more re-checks');
    const s2 = setup({ extra: { chatEveryMs: 1 } });
    const panel = await s2.pages.open('1001') && ui.panels.at(-1);
    panel.webview._receive({ type: 'ready' });
    await new Promise((r) => setTimeout(r, 0)); panel.dispose();
    const n = asked;
    await settle();
    assert.ok(asked - n <= 1, 'closed: the re-check stops');
  } finally { vscode.commands.getCommands = get; }
});

test('page tabs: Perch is told when the page in front loads or closes', async () => {
  const s = setup();
  await s.pages.open('1001');
  const panel = ui.panels.at(-1);
  await settle();
  ui.executed.length = 0;
  panel.webview._receive({ type: 'ready' }); await settle();
  assert.strictEqual(told(), 1);
  ui.executed.length = 0;
  panel.dispose(); await settle();
  assert.strictEqual(told(), 1);
});

test('page tabs: opening another page closes the previous one when no editor is open', async () => {
  const s = setup({ pages: [pg(), pg({ id: '1002', title: 'Other' })] });
  const p1 = await opened(s, '1001');
  const p2 = await opened(s, '1002');
  assert.ok(p1.disposed, 'the first tab closed');
  assert.ok(!p2.disposed, 'the second tab stays');
  assert.strictEqual(s.pages.has('1001'), false);
});

test('page tabs: a page with an editor open is kept when another opens', async () => {
  const s = setup({ pages: [pg(), pg({ id: '1002', title: 'Other' })] });
  const p1 = await opened(s, '1001');
  p1.webview._receive({ type: 'editing', on: true });
  const p2 = await opened(s, '1002');
  assert.ok(!p1.disposed, 'the editing tab stays');
  assert.ok(!p2.disposed);
});

test('page tabs: a tab VS Code restores does not close the others', async () => {
  const s = setup({ pages: [pg(), pg({ id: '1002', title: 'Other' })] });
  const p1 = await opened(s, '1001');
  const p2 = await restored(s, '1002');
  assert.ok(!p1.disposed, 'restore does not sweep open tabs');
  assert.ok(!p2.disposed);
});

test('page tabs: the user opening or picking a tab makes it current whatever focus the window reports; a restored one does not', async () => {
  const s = setup({ pages: [pg(), pg({ id: '1002', title: 'Other' })] });
  ui.focused = false;
  const p1 = await restored(s);
  assert.strictEqual(s.current(), null);
  assert.ok(s.logs.some((l) => /current\.confluence.*1001.*no focus/.test(l)), s.logs.join('\n'));
  p1.webview._receive({ type: 'editing', on: true }); // kept when 1002 opens: one page tab per kind sweeps only clean tabs
  await opened(s, '1002');
  assert.match(s.current(), /page 1002/, 'opened by the user');
  p1._setView(false, false);
  p1._setView(true, true);
  assert.match(s.current(), /page 1001/, 'made active by the user');
});

test('page tabs: a reload in a window reporting no focus does not take current.confluence back, even for a tab the user opened, and clicked again', async () => {
  const s = setup();
  ui.focused = false;
  await opened(s);
  await s.pages.open('1001');
  assert.match(s.current(), /page 1001/);
  fs.writeFileSync(path.join(s.dir, 'current.confluence'), "another window's page, which the user moved to\n");
  bump(s, { title: 'Renamed' });
  await s.pages.refreshVisible();
  assert.match(fs.readFileSync(s.file, 'utf8'), /Renamed/);
  assert.match(s.current(), /another window's page/);
});

test('page tabs: frontFile says once why it has no file', async () => {
  const s = setup();
  await s.pages.open('1001');
  assert.strictEqual(s.pages.frontFile(), null);
  assert.strictEqual(s.pages.frontFile(), null);
  const why = s.logs.filter((l) => /^jay\.activePageFile/.test(l));
  assert.strictEqual(why.length, 1);
  assert.match(why[0], /1001.*not loaded/);
});
