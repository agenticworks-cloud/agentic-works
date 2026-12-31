'use strict';
// The page tab's page scripts, run in jsdom with the real ProseMirror bundle and a fake acquireVsCodeApi.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { JSDOM } = require('jsdom');
const { SPLASH, CUBE } = require('../../../test/chatIconOffer');
const { keptDrafts, shown, sendTo } = require('./keptDrafts');
const { drawnPictures, FLOW, PNG } = require('./drawnPictures');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'media', f), 'utf8');
const SCRIPTS = [...['jiraLinks.js', 'chatIcon.js', 'mediaLabel.js'].map((f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8')), ...['prosemirror.js', 'adfPm.js', 'ticketEditor.js', 'pictures.js', 'keptPage.js', 'page.js'].map(read)];
const SITE = 'https://example.atlassian.net';
const RULES = { site: SITE, pages: true, projects: ['PLAT'] };

const doc = (...content) => ({ type: 'doc', version: 1, content });
const p = (...content) => ({ type: 'paragraph', content });
const t = (text) => ({ type: 'text', text });
const ME = { accountId: 'acc-ann', displayName: 'Ann Example' };

function pg(o = {}) {
  return {
    id: '1001', spaceId: '2001', title: 'Demo Home', status: 'current', subtype: null,
    version: { number: 12, authorId: 'acc-bo', createdAt: '2026-11-01T10:00:00.000Z' }, authorId: 'acc-ann', createdAt: '2025-01-02T03:04:05.000Z',
    adf: doc(p(t('Hello from DEMO'))), webUrl: `${SITE}/wiki/spaces/DEMO/pages/1001/Demo+Home`, ancestors: [{ id: '1000' }], editor: 'v2', ...o,
  };
}
function render(o = {}) {
  return {
    type: 'render', chat: o.chat === true, page: pg(o.page), space: { key: 'DEMO', name: 'Demo Space' },
    path: [{ id: '1000', title: 'Parent page', url: `${SITE}/wiki/spaces/DEMO/pages/1000` }],
    names: { 'acc-ann': 'Ann Example', 'acc-bo': 'Bo Sample' }, footer: o.footer || [], inline: o.inline || [], me: ME,
    editable: o.editable === undefined ? true : o.editable, readOnlyReason: o.readOnlyReason === undefined ? null : o.readOnlyReason,
    browseUrl: pg().webUrl, linkRules: o.linkRules || RULES,
  };
}

// VS Code's own handling of a click in a webview, as 1.148 has it (webview/browser/pre/index.html, handleInnerClick): on
// the page's window, after the page's own handlers, it opens any link clicked whose href isn't "#", whether or not the
// page prevented the default, and in a trusted workspace without asking. Every page here has it, as in VS Code.
function vscodeOpens(w) {
  const opened = [];
  w.addEventListener('click', (e) => {
    for (const n of e.composedPath()) {
      if (n.tagName && n.tagName.toLowerCase() === 'a' && n.href) { if (n.getAttribute('href') !== '#') opened.push(n.href); e.preventDefault(); return; }
    }
  });
  return opened;
}

/** The page as the host makes it, its Confluence page, its tab's title and its workspace's word (`here`) on the body.
 *  `state`: what VS Code kept for it over a reload; `storage` and `shared`: what the window, and every window, keeps for
 *  its pages, refused without. `IntersectionObserver`: a browser's, which jsdom has none of. */
function page({ state, tab = 'Confluence', here = 'w1', storage, shared, IntersectionObserver } = {}) {
  const dom = new JSDOM(`<!doctype html><body data-kind="jay.page" data-tab="${tab}" data-here="${here}" data-page="1001"></body>`, { runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window; const posted = []; const scrolled = []; let saved = state;
  if (IntersectionObserver) w.IntersectionObserver = IntersectionObserver;
  if (storage) Object.defineProperty(w, 'sessionStorage', { configurable: true, value: storage });
  if (shared) Object.defineProperty(w, 'localStorage', { configurable: true, value: shared });
  w.HTMLElement.prototype.scrollIntoView = function () { scrolled.push(this); };   // jsdom has no layout, nor this
  const opened = vscodeOpens(w);
  w.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))), getState: () => saved, setState: (s) => { saved = s; } });
  for (const s of SCRIPTS) w.eval(s);
  const send = sendTo(w);
  const click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  const of = (type) => posted.filter((m) => m.type === type);
  return { w, d: w.document, posted, send, click, of, saved: () => saved, q: (s) => w.document.querySelector(s), opened, scrolled };
}
const viewIn = (el) => el.querySelector('.jay-editor').pmView;
const typeInto = (view, text) => view.dispatch(view.state.tr.insertText(text));
/** Has an editor of one paragraph say `text`. */
const retype = (view, text) => view.dispatch(view.state.tr.insertText(text, 1, view.state.doc.content.size - 1));

test('the header shows the path, title, author and updated time, and Open in Confluence', () => {
  const x = page();
  assert.deepStrictEqual(x.posted[0], { type: 'ready' });
  x.send(render());
  assert.deepStrictEqual([...x.d.querySelectorAll('.path > *')].map((c) => c.textContent), ['Demo Space', '›', 'Parent page']);
  assert.strictEqual(x.q('.title-text').textContent, 'Demo Home');
  const by = x.q('.byline').textContent;
  assert.match(by, /Ann Example/);
  assert.match(by, /Updated .*2026.* by Bo Sample/);
  assert.match(x.q('.body').textContent, /Hello from DEMO/);
  const open = x.q('.open-confluence');
  assert.strictEqual(open.textContent, 'Open in Confluence');
  x.click(open);
  assert.deepStrictEqual(x.of('openExternal'), [{ type: 'openExternal' }]);
  x.click(x.q('.path .crumb'));
  assert.deepStrictEqual(x.of('openPage'), [{ type: 'openPage', url: `${SITE}/wiki/spaces/DEMO/pages/1000` }]);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(x.saved())), { pageId: '1001' });
});

test('macros and layouts show as labeled blocks; a link to a page and media go through the host', () => {
  const x = page();
  const adf = doc(
    { type: 'extension', attrs: { extensionType: 'com.atlassian.confluence.macro.core', extensionKey: 'toc' } },
    { type: 'layoutSection', content: [{ type: 'layoutColumn', attrs: { width: 100 }, content: [p(t('x'))] }] },
    { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'm1', type: 'file', collection: 'c' } }] },
    p({ type: 'text', text: 'other page', marks: [{ type: 'link', attrs: { href: `${SITE}/wiki/spaces/DEMO/pages/1002` } }] }),
  );
  x.send(render({ page: { adf } }));
  assert.deepStrictEqual([...x.d.querySelectorAll('.body .jay-atom')].map((a) => a.textContent), ['[macro: toc]', '[layout]', '[image] Open in Confluence']);
  x.click(x.q('.body a'));
  assert.deepStrictEqual([x.of('openPage'), x.opened], [[{ type: 'openPage', url: `${SITE}/wiki/spaces/DEMO/pages/1002` }], []], 'jay opens it in a tab, and VS Code not in the browser as well');
  x.click(x.q('.body .jay-atom .open-jira'));
  assert.deepStrictEqual(x.of('openExternal'), [{ type: 'openExternal' }]);
});

// Sean, 2026-12-14, at this page's tables showing as [table]: "confluence page, atm, we do not show table?"
test('a table in a page or a comment shows as a grid, and an edit saves it back as it was', () => {
  const x = page();
  const cell = (type, attrs, ...content) => ({ type, attrs, content });
  const bold = () => p({ type: 'text', text: '8 / 8', marks: [{ type: 'strong' }] });
  const table = {
    type: 'table', attrs: { isNumberColumnEnabled: false, layout: 'default', localId: 'a1b2' }, content: [
      { type: 'tableRow', content: [cell('tableHeader', {}, p()), cell('tableHeader', {}, p(t('Quick'))), cell('tableHeader', {}, p(t('Deep (default)')))] },
      { type: 'tableRow', content: [cell('tableCell', {}, p(t('Planted weaknesses found'))), cell('tableCell', {}, bold()), cell('tableCell', {}, bold())] },
      { type: 'tableRow', content: [cell('tableCell', { colspan: 3 }, { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'm1', type: 'file', collection: 'c' } }] })] },
    ],
  };
  x.send(render({ page: { adf: doc(p(t('Results:')), table) }, footer: [{ id: 'c1', authorId: 'acc-bo', createdAt: '2026-11-02T10:00:00.000Z', version: 1, adf: doc(table), replies: [] }] }));
  const rows = (el) => [...el.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => c.tagName.toLowerCase() + ':' + c.textContent));
  const want = [['th:', 'th:Quick', 'th:Deep (default)'], ['td:Planted weaknesses found', 'td:8 / 8', 'td:8 / 8'], ['td:[image] Open in Confluence']];
  assert.deepStrictEqual(rows(x.q('.body table')), want);
  assert.ok(!x.q('.body').textContent.includes('[table]'));
  assert.ok(x.q('.body table td strong'), 'bold as bold');
  assert.deepStrictEqual(rows(x.q('.comment-body table')), want, 'in a comment too');
  x.click(x.q('.page-edit'));
  assert.deepStrictEqual(rows(x.q('.page-body .ProseMirror table')), want, 'drawn in the editor too');
  const view = viewIn(x.q('.page-body'));
  view.dispatch(view.state.tr.insertText('Our ', 1));
  x.click(x.q('.page-body .save'));
  assert.deepStrictEqual(x.of('save')[0].adf, doc(p(t('Our Results:')), table));
});

// 2026-12-05, after the same in a Teams tab: the page had the host open every link in Confluence text, a page in a tab
// and the rest with openExternal, which asks first for a domain VS Code doesn't trust, while VS Code opened each too
test('a link in Confluence text opens once, by VS Code, unless the render names it a page for jay; one in an editor not at all', () => {
  const x = page();
  const linked = (text, href) => ({ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] });
  const PAGE = `${SITE}/wiki/spaces/DEMO/pages/1002`;
  x.send(render({
    page: { adf: doc(p(linked('out', 'https://example.com/a'), t(' and '), linked('a page', PAGE))) },
    footer: [{ id: 'c1', authorId: 'acc-bo', createdAt: '2026-11-02T10:00:00.000Z', version: 1, adf: doc(p(linked('theirs', 'https://example.com/b'))), replies: [] }],
  }));
  const [out, toPage] = x.d.querySelectorAll('.body a');
  x.click(out);
  x.click(x.q('.comment-body a'));
  assert.deepStrictEqual([x.opened, x.of('openPage'), x.of('openExternal')], [['https://example.com/a', 'https://example.com/b'], [], []], 'VS Code opens each; the host is not asked to as well');
  x.click(toPage);
  assert.deepStrictEqual([x.opened.length, x.of('openPage')], [2, [{ type: 'openPage', url: PAGE }]], 'a page the render names opens in jay alone');
  x.click(x.q('.page-edit'));
  const inEditor = [...x.d.querySelectorAll('.ProseMirror[contenteditable="true"] a')];
  assert.strictEqual(inEditor.length, 2, 'both links are in the editor');
  const before = x.posted.length;
  for (const a of inEditor) x.click(a);
  assert.deepStrictEqual([x.opened.length, x.posted.slice(before)], [2, []], 'a click in the editor places the cursor; nothing opens');
});

test('a link to a ticket of the site opens it in the Jira part; a page link the render never named opens as a page', () => {
  const x = page();
  const linked = (text, href) => ({ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] });
  const NINE = `${SITE}/wiki/spaces/OPS/pages/9`;
  x.send(render({ page: { adf: doc(p(linked('ticket', `${SITE}/browse/PLAT-2`), t(' '), linked('page', NINE), t(' '), linked('other', 'https://example.com/a'))) } }));
  const [ticket, pageLink, other] = x.d.querySelectorAll('.body a');
  x.click(ticket);
  assert.deepStrictEqual([x.of('open'), x.opened], [[{ type: 'open', key: 'PLAT-2' }], []]);
  x.click(pageLink);
  assert.deepStrictEqual([x.of('openPage'), x.opened], [[{ type: 'openPage', url: NINE }], []]);
  x.click(other);
  assert.deepStrictEqual([x.of('open').length, x.of('openPage').length, x.opened], [1, 1, ['https://example.com/a']], 'another site stays with VS Code');
});

test('Edit, Save: the save carries the title, the body and base 12', () => {
  const x = page(); x.send(render());
  x.click(x.q('.page-edit'));
  assert.deepStrictEqual(x.of('editing').pop(), { type: 'editing', on: true });
  const input = x.q('.title-input');
  assert.strictEqual(input.value, 'Demo Home');
  input.value = 'Demo Home, again';
  const view = viewIn(x.q('.page-body'));
  view.dispatch(view.state.tr.insertText('Well, ', 1));
  x.click(x.q('.page-body .save'));
  assert.deepStrictEqual(x.of('save'), [{ type: 'save', title: 'Demo Home, again', adf: doc(p(t('Well, Hello from DEMO'))), base: 12 }]);
  x.send({ type: 'pending', op: 'page' });
  assert.ok(x.q('.page-body .save').disabled);
  x.click(x.q('.page-body .save'));
  assert.strictEqual(x.of('save').length, 1, 'nothing more while pending');
  x.send({ type: 'result', op: 'page', result: { ok: true, value: { version: 13 } } });
  assert.ok(x.q('.page-body .jay-editor') === null, 'ok leaves edit mode');
  assert.ok(x.q('.title-edit').hidden);
  assert.deepStrictEqual(x.of('editing').pop(), { type: 'editing', on: false });
});

test('after an ok save, an edit started before the next render uses the saved version as its base', () => {
  const x = page(); x.send(render());
  x.click(x.q('.page-edit'));
  x.click(x.q('.page-body .save'));
  x.send({ type: 'pending', op: 'page' });
  x.send({ type: 'result', op: 'page', result: { ok: true, value: { version: 13 } } });
  x.click(x.q('.page-edit'));
  x.click(x.q('.page-body .save'));
  assert.strictEqual(x.of('save')[1].base, 13, 'not the 12 of the render before the save');
  x.send({ type: 'result', op: 'page', result: { ok: false, kind: 'rejected', message: 'no' } });
  x.click(x.q('.page-body .cancel'));
  x.send(render({ page: { version: { number: 15, authorId: 'acc-bo', createdAt: '2026-11-03T10:00:00.000Z' } } }));
  x.click(x.q('.page-edit'));
  x.click(x.q('.page-body .save'));
  assert.strictEqual(x.of('save')[2].base, 15, 'a later render is the base again');
});

test('a conflict keeps the draft; Reload shows "Confluence now has:" beside it and re-bases', () => {
  const x = page(); x.send(render());
  x.click(x.q('.page-edit'));
  typeInto(viewIn(x.q('.page-body')), 'DRAFT ');
  x.click(x.q('.page-body .save'));
  x.send({ type: 'pending', op: 'page' });
  x.send({ type: 'result', op: 'page', result: { ok: false, kind: 'conflict', message: 'Changed in Confluence since you opened it' } });
  const msg = x.q('.page-body .status-msg');
  assert.match(msg.textContent, /Changed in Confluence since you opened it/);
  assert.match(viewIn(x.q('.page-body')).state.doc.textContent, /DRAFT/);
  assert.ok(!x.q('.page-body .save').disabled);
  x.click(msg.querySelector('.reload'));
  assert.strictEqual(x.of('reload').length, 1);
  x.send(render({ page: { title: 'Their title', adf: doc(p(t('Theirs'))), version: { number: 14, authorId: 'acc-bo', createdAt: '2026-11-03T10:00:00.000Z' } } }));
  assert.match(viewIn(x.q('.page-body')).state.doc.textContent, /DRAFT/, 'the draft is kept');
  const theirs = x.q('.confluence-now');
  assert.ok(!theirs.hidden);
  assert.strictEqual(theirs.querySelector('summary').textContent, 'Confluence now has:');
  assert.match(theirs.textContent, /Their title/);
  assert.match(theirs.textContent, /Theirs/);
  x.click(x.q('.page-body .save'));
  assert.strictEqual(x.of('save').pop().base, 14);
});

test('a render while editing does not move the base; failed shows Retry with the same save', () => {
  const x = page(); x.send(render());
  x.click(x.q('.page-edit'));
  x.send(render({ page: { version: { number: 13, authorId: 'acc-bo', createdAt: '2026-11-03T10:00:00.000Z' } } }));
  x.click(x.q('.page-body .save'));
  assert.strictEqual(x.of('save')[0].base, 12);
  x.send({ type: 'result', op: 'page', result: { ok: false, kind: 'failed', message: 'Offline — not sent' } });
  x.click(x.q('.page-body .retry'));
  assert.deepStrictEqual(x.of('save')[1], x.of('save')[0]);
  x.click(x.q('.page-body .cancel'));
  assert.ok(x.q('.page-body .jay-editor') !== null, 'no Cancel while the retry is pending');
  x.send({ type: 'result', op: 'page', result: { ok: false, kind: 'rejected', message: 'Confluence said no' } });
  assert.match(x.q('.page-body .status-msg').textContent, /Confluence said no/);
  x.click(x.q('.page-body .cancel'));
  assert.ok(x.q('.page-body .jay-editor') === null, 'Cancel discards the draft');
});

test('stale shows "Updated in Confluence, Reload"; loadError and waiting show banners', () => {
  const x = page(); x.send(render());
  x.click(x.q('.page-edit'));
  typeInto(viewIn(x.q('.page-body')), 'DRAFT ');
  x.send({ type: 'stale' });
  assert.strictEqual(x.q('.banner').textContent, 'Updated in Confluence, Reload');
  x.click(x.q('.banner .reload'));
  assert.strictEqual(x.of('reload').length, 1);
  assert.match(viewIn(x.q('.page-body')).state.doc.textContent, /DRAFT/);
  x.send({ type: 'loadError', message: 'Page not found' });
  assert.match(x.q('.banner').textContent, /Page not found/);
  x.send({ type: 'waiting', message: 'Waiting for sign-in…' });
  assert.match(x.q('.banner').textContent, /Waiting for sign-in/);
});

test('editable false hides Edit; legacy, live and archived show Edit in Confluence; the sign-in reason is shown as is', () => {
  for (const reason of ['legacy', 'live', 'archived']) {
    const x = page(); x.send(render({ editable: false, readOnlyReason: reason }));
    assert.ok(x.q('.page-edit').hidden);
    const b = x.q('.edit-in-confluence');
    assert.ok(!b.hidden);
    assert.strictEqual(b.textContent, 'Edit in Confluence');
    x.click(b);
    assert.deepStrictEqual(x.of('openExternal'), [{ type: 'openExternal' }]);
    assert.ok(x.q('.read-only-note').hidden, reason);
  }
  const x = page(); x.send(render({ editable: false, readOnlyReason: "This sign-in can't edit Confluence" }));
  assert.ok(x.q('.page-edit').hidden);
  assert.ok(x.q('.edit-in-confluence').hidden);
  assert.strictEqual(x.q('.read-only-note').textContent, "This sign-in can't edit Confluence");
  // an editable render after a read-only one shows Edit again
  x.send(render());
  assert.ok(!x.q('.page-edit').hidden);
  assert.ok(x.q('.read-only-note').hidden);
});

test('no Confluence text through innerHTML: an <img onerror> title and names stay text', () => {
  const x = page();
  const evil = '<img src=x onerror="window.pwned=1">Title';
  x.send(Object.assign(render({ page: { title: evil, adf: doc(p(t('<script>window.pwned=2</script>'))) } }),
    { space: { key: 'DEMO', name: '<b>Space</b>' }, names: { 'acc-ann': '<i>Ann</i>', 'acc-bo': 'Bo' }, path: [{ id: '1000', title: '<img src=y onerror="window.pwned=3">', url: `${SITE}/wiki/x` }] }));
  assert.strictEqual(x.q('.title-text').textContent, evil);
  assert.ok(x.q('img') === null && x.q('script') === null && x.q('b') === null && x.q('i') === null, 'no markup from Confluence text');
  assert.strictEqual(x.w.pwned, undefined);
  assert.match(x.q('.byline').textContent, /<i>Ann<\/i>/);
  assert.match(x.q('.body').textContent, /<script>/);
  x.click(x.q('.page-edit'));
  assert.strictEqual(x.q('.title-input').value, evil);
  assert.ok(!SCRIPTS.slice(4).some((s) => /innerHTML|outerHTML|insertAdjacentHTML/.test(s)), 'the page scripts never use innerHTML');
});

const cm = (id, who, text, o = {}) => ({ id, kind: 'footer', authorId: who, createdAt: '2026-11-02T10:00:00.000Z', version: 1, adf: doc(p(t(text))), replies: [], ...o });

// Sean, 2026-12-29: "confluence pages in the main window atm does not show pictures"
const withPictures = (o, more) => ({ ...render(o), pictures: true, ...more });
const at = (x, sel) => ({ x, at: x.q(sel) });
/** A page drawn with `o`; `open`: what it comes back with. */
const drawnWith = (o, open) => { const x = page(open && { state: { pageId: '1001', ...open } }); x.send(withPictures(o)); return x; };
drawnPictures({
  page, site: 'Confluence', render: (adf, more) => withPictures({ page: { adf } }, more), text: '.page-body .body', editor: '.page-body .ProseMirror',
  edit: (x) => x.click(x.q('.page-edit')), saved: (x) => { x.click(x.q('.page-body .save')); return x.of('save').at(-1).adf; },
  places: {
    'a comment': (adf) => at(drawnWith({ footer: [cm('c1', 'acc-bo', '', { adf })] }), '.comment-body'),
    'a reply to an inline comment': (adf) => at(drawnWith({ inline: [cm('i1', 'acc-bo', 'Typo?', { kind: 'inline', quote: 'Hi', replies: [cm('i2', 'acc-bo', '', { adf })] })] }), '.reply .comment-body'),
    'a comment being edited': (adf) => { const x = drawnWith({ footer: [cm('c1', 'acc-ann', '', { adf })] }); x.click(x.q('.comment .edit')); return at(x, '.comment-edit .ProseMirror'); },
    'a reply that is open again': (adf) => at(drawnWith({ footer: [cm('c1', 'acc-bo', 'Looks good')] }, { replies: { c1: { adf, kind: 'footer' } } }), '.comment-reply .ProseMirror'),
    'a new comment that is open again': (adf) => at(drawnWith({}, { comment: { adf } }), '.new-comment .ProseMirror'),
    'what Confluence has by now, beside a draft': (adf) => at(drawnWith({ page: { adf } }, { page: { title: 'Demo Home', adf: doc(p(t('Mine'))), base: 11 } }), '.theirs-body'),
    'what Confluence has of a comment by now, beside a draft': (adf) => at(drawnWith({ footer: [cm('c1', 'acc-ann', '', { adf })] }, { edits: { c1: { adf: doc(p(t('Mine'))), base: 1, loaded: null, kind: 'footer' } } }), '.comment-edit .confluence-now'),
  },
});

// To read a page's files takes a permission the sign-ins before this didn't ask for (note 420, "Pictures")
test("a page with a picture its sign-in can't read says how to see it, until it can be read", () => {
  const line = (x) => { const e = x.q('.sign-in'); return e.hidden ? null : e.querySelector('.text').textContent; };
  const file = (attrs, type = 'media') => ({ type, attrs: { id: 'm9', type: 'file', collection: 'c', ...attrs } });
  const WORDS = "This sign-in can't read Confluence's pictures yet. Sign in to Jira again to see them.";
  const says = (o, pictures = false) => { const x = page(); x.send({ ...render(o), pictures }); return line(x); };
  assert.deepStrictEqual([says({ page: { adf: doc(FLOW) } }), says({ footer: [cm('c1', 'acc-bo', '', { adf: doc(FLOW) })] })], [WORDS, WORDS], 'in the page or a comment');
  const single = (...content) => ({ type: 'mediaSingle', content }), pdf = single(file({ alt: 'Report.pdf' }));
  assert.strictEqual(says({ page: { adf: doc(pdf, FLOW) } }), WORDS, 'whatever other file stands before it');
  for (const adf of [doc(FLOW), doc(single(file({})))]) assert.strictEqual(says({ page: { adf } }, true), null, 'a sign-in that can: ' + JSON.stringify(adf));
  for (const adf of [doc(p(t('x'))), doc(p(file({}, 'mediaInline'))), doc(p(file({ alt: 'flow.png' }, 'mediaInline'))), doc(pdf), doc(single({ type: 'media', attrs: { type: 'external', url: 'https://example.com/x.png' } }))]) {
    assert.strictEqual(says({ page: { adf } }), null, 'no picture it could show then: ' + JSON.stringify(adf));
  }
  const x = page(); assert.strictEqual(line(x), null, 'nor before the page is there');
  x.send({ ...render({ page: { adf: doc(FLOW) } }), pictures: false });
  assert.strictEqual(x.q('.sign-in .text').title, "Reading a page's files takes the permission read:attachment:confluence");
  assert.deepStrictEqual([...x.q('.page-body').children].slice(0, 3).map((e) => e.className), ['page-edit', 'sign-in', 'body'], 'above the text');
  x.click(x.q('.sign-in .sign-in-again'));
  assert.deepStrictEqual([x.of('signIn'), x.of('picture')], [[{ type: 'signIn' }], []]);
  assert.strictEqual(line(x), WORDS, 'until he has');
  // he has, and it changed nothing: what has to change is the tool he does it with
  const STILL = "This sign-in still can't read Confluence's pictures. The tool that signs you in to Jira has to ask for one more permission first: read:attachment:confluence.";
  assert.strictEqual(says({ page: { adf: doc(FLOW) } }, 'still not'), STILL);
  x.send({ type: 'pictures', on: 'still not' });
  assert.deepStrictEqual([line(x), x.q('.sign-in button').textContent, x.of('picture')], [STILL, 'Sign in again', []]);
  assert.match(read('page.css'), /^\.sign-in \.text \{ overflow-wrap: anywhere; \}/m, "in a narrow tab the permission's name breaks, or it pushes the button under Edit");
  assert.match(read('page.css'), /^\.sign-in button \{ flex: none; \}/m, "and the button's words stay in one line beside a long one");
  x.send({ type: 'pictures', on: true });
  assert.deepStrictEqual([line(x), x.of('picture').map((m) => m.id)], [null, ['m1']]);
  x.send({ type: 'picture', key: x.of('picture')[0].key, uri: PNG });
  x.send({ type: 'pictures', on: false });
  assert.deepStrictEqual([line(x), x.q('.body img').src], [null, PNG], 'what is there stays, with nothing more to see');
  assert.deepStrictEqual([...new Set(x.posted.map((m) => m.type))], ['ready', 'signIn', 'picture'], 'nothing else is said of it');
});

test('footer comments are listed oldest first with replies nested under each; scrollTo marks one', () => {
  const x = page();
  x.send(render({ footer: [
    cm('c3', 'acc-bo', 'Later', { createdAt: '2026-11-04T10:00:00.000Z' }),
    cm('c1', 'acc-bo', 'Looks good', { replies: [cm('c2', 'acc-ann', 'Thanks'), cm('c9', 'acc-bo', 'Early reply', { createdAt: '2026-11-01T10:00:00.000Z' })] })] }));
  const items = [...x.d.querySelectorAll('.page-comments .comment')];
  assert.deepStrictEqual(items.map((i) => i.dataset.commentId), ['c1', 'c9', 'c2', 'c3']);
  assert.deepStrictEqual(items.map((i) => i.classList.contains('reply')), [false, true, true, false]);
  assert.match(items[0].textContent, /Bo Sample.*Looks good/);
  x.send({ type: 'scrollTo', commentId: 'c2' });
  assert.ok(items[2].classList.contains('target'));
  x.send({ type: 'scrollTo', commentId: 'c3' });
  assert.ok(!items[2].classList.contains('target') && items[3].classList.contains('target'));
});

test('inline comments sit under "Inline comments" with the quote and Resolved', () => {
  const x = page();
  x.send(render({ inline: [
    cm('i1', 'acc-bo', 'Typo?', { kind: 'inline', quote: 'Hello <b>x</b>', resolved: false, replies: [cm('i2', 'acc-ann', 'Fixed', { kind: 'inline' })] }),
    cm('i3', 'acc-bo', 'Old', { kind: 'inline', quote: 'World', resolved: true })] }));
  const titles = [...x.d.querySelectorAll('.comments-title')].map((e) => e.textContent);
  assert.deepStrictEqual(titles, ['Comments (0)', 'Inline comments (2)']);
  const quotes = [...x.d.querySelectorAll('blockquote')];
  assert.deepStrictEqual(quotes.map((q) => q.textContent), ['Hello <b>x</b>', 'World']);
  assert.ok(x.q('blockquote b') === null);
  const groups = [...x.d.querySelectorAll('.inline-group')];
  assert.ok(!groups[0].textContent.includes('Resolved'));
  assert.ok(groups[1].textContent.includes('Resolved'));
  assert.deepStrictEqual([...groups[0].querySelectorAll('.comment')].map((i) => i.dataset.commentId), ['i1', 'i2']);
  // no way to start a new inline comment
  assert.strictEqual(x.d.querySelectorAll('.new-comment').length, 1);
});

test('adding a comment posts comment { adf }, pending disables it, ok clears the editor', () => {
  const x = page(); x.send(render());
  const box = x.q('.new-comment');
  assert.ok(!box.hidden);
  assert.ok(box.querySelector('.comment-btn').disabled, 'empty comment can\'t be sent');
  typeInto(viewIn(box), 'Hi team');
  assert.deepStrictEqual(x.of('editing').pop(), { type: 'editing', on: true });
  x.click(box.querySelector('.comment-btn'));
  assert.deepStrictEqual(x.of('comment'), [{ type: 'comment', adf: doc(p(t('Hi team'))) }]);
  x.click(box.querySelector('.comment-btn'));
  assert.strictEqual(x.of('comment').length, 1, 'nothing while pending');
  x.send({ type: 'pending', op: 'comment' });
  x.send({ type: 'result', op: 'comment', result: { ok: false, kind: 'failed', message: 'Offline - not sent' } });
  assert.match(box.querySelector('.status-msg').textContent, /Offline/);
  assert.match(viewIn(box).state.doc.textContent, /Hi team/, 'the draft is kept');
  x.click(box.querySelector('.retry'));
  assert.deepStrictEqual(x.of('comment')[1], { ...x.of('comment')[0], since: 0 }, 'the same, for the host to look for first');
  x.send({ type: 'result', op: 'comment', result: { ok: true, value: {} } });
  assert.strictEqual(viewIn(box).state.doc.textContent, '');
  assert.deepStrictEqual(x.of('editing').pop(), { type: 'editing', on: false });
});

test('reply posts reply { parentId, kind } on footer and inline comments, not on replies', () => {
  const x = page();
  x.send(render({ footer: [cm('c1', 'acc-bo', 'Looks good', { replies: [cm('c2', 'acc-ann', 'Thanks')] })], inline: [cm('i1', 'acc-bo', 'Typo?', { kind: 'inline', quote: 'Hi' })] }));
  assert.strictEqual(x.d.querySelectorAll('.reply-btn').length, 2, 'replies have no Reply');
  const reply = (id) => x.q(`[data-comment-id="${id}"] .reply-btn`);
  x.click(reply('c1'));
  let box = x.q('[data-comment-id="c1"] .comment-reply');
  typeInto(viewIn(box), 'Ack');
  x.click(box.querySelector('.save'));
  assert.deepStrictEqual(x.of('reply'), [{ type: 'reply', parentId: 'c1', kind: 'footer', adf: doc(p(t('Ack'))) }]);
  x.send({ type: 'pending', op: 'reply:c1' });
  assert.ok(box.querySelector('.save').disabled);
  x.send({ type: 'result', op: 'reply:c1', result: { ok: true, value: {} } });
  assert.ok(x.q('.comment-reply') === null);
  x.click(reply('i1'));
  box = x.q('[data-comment-id="i1"] .comment-reply');
  typeInto(viewIn(box), 'Yes');
  x.click(box.querySelector('.save'));
  assert.deepStrictEqual(x.of('reply')[1], { type: 'reply', parentId: 'i1', kind: 'inline', adf: doc(p(t('Yes'))) });
});

test('Edit shows only on Ann\'s comments; the edit posts base (version) and loaded (its ADF)', () => {
  const x = page();
  const mine = cm('c2', 'acc-ann', 'Thanks', { version: 3 });
  const myInline = cm('i1', 'acc-ann', 'Mine inline', { kind: 'inline', quote: 'Hi', version: 5 });
  x.send(render({ footer: [cm('c1', 'acc-bo', 'Looks good', { replies: [mine] })], inline: [myInline, cm('i2', 'acc-bo', 'Theirs', { kind: 'inline', quote: 'Yo' })] }));
  assert.deepStrictEqual([...x.d.querySelectorAll('.comment .edit')].map((b) => b.closest('.comment').dataset.commentId), ['c2', 'i1']);
  x.click(x.q('[data-comment-id="c2"] .edit'));
  const box = x.q('[data-comment-id="c2"] .comment-edit');
  assert.match(viewIn(box).state.doc.textContent, /Thanks/);
  typeInto(viewIn(box), '!');
  x.click(box.querySelector('.save'));
  const sent = x.of('editComment')[0];
  assert.deepStrictEqual(sent, { type: 'editComment', id: 'c2', kind: 'footer', adf: doc(p(t('!Thanks'))), base: 3, loaded: mine.adf });
  x.send({ type: 'pending', op: 'comment:c2' });
  x.send({ type: 'result', op: 'comment:c2', result: { ok: false, kind: 'conflict', message: 'Changed in Confluence since you opened it' } });
  assert.match(box.querySelector('.status-msg').textContent, /Changed in Confluence since you opened it/);
  x.click(box.querySelector('.reload'));
  assert.strictEqual(x.of('reload').length, 1);
  // a re-render keeps the draft; after Reload the base and loaded move and Confluence's text is shown
  x.send(render({ footer: [cm('c1', 'acc-bo', 'Looks good', { replies: [cm('c2', 'acc-ann', 'Theirs now', { version: 4 })] })] }));
  const box2 = x.q('[data-comment-id="c2"] .comment-edit');
  assert.match(viewIn(box2).state.doc.textContent, /Thanks/);
  assert.match(box2.querySelector('.confluence-now').textContent, /Confluence now has:.*Theirs now/);
  x.click(box2.querySelector('.save'));
  const again = x.of('editComment')[1];
  assert.strictEqual(again.base, 4);
  assert.deepStrictEqual(again.loaded, doc(p(t('Theirs now'))));
  x.send({ type: 'result', op: 'comment:c2', result: { ok: true, value: {} } });
  assert.ok(x.q('.comment-edit') === null);
});

test('in the page\'s body, a key of a known project is a link that opens the ticket in the Jira part', () => {
  const x = page();
  x.send(render({ page: { adf: doc(p(t('see PLAT-7'))) } }));
  const key = x.q('.body a.jira-key');
  assert.ok(key, 'the key in the body is a link');
  assert.strictEqual(key.textContent, 'PLAT-7');
  x.click(key);
  assert.deepStrictEqual([x.of('open'), x.opened], [[{ type: 'open', key: 'PLAT-7' }], []]);
});

test('in the page\'s body, a card to a ticket of the site is a link named by its key, and opens it in the Jira part', () => {
  const x = page();
  x.send(render({ page: { adf: doc(p({ type: 'inlineCard', attrs: { url: `${SITE}/browse/PLAT-2` } })) } }));
  const card = x.q('.body .jay-atom a');
  assert.ok(card, 'the card is a link');
  assert.strictEqual(card.textContent, 'PLAT-2');
  x.click(card);
  assert.deepStrictEqual([x.of('open'), x.opened], [[{ type: 'open', key: 'PLAT-2' }], []]);
});

test('a key in a page comment is a link that opens the ticket in the Jira part', () => {
  const x = page();
  x.send(render({ footer: [cm('c1', 'acc-bo', 'see PLAT-7')] }));
  const key = x.q('[data-comment-id="c1"] .comment-body a.jira-key');
  assert.ok(key, 'the key in the comment is a link');
  assert.strictEqual(key.textContent, 'PLAT-7');
  x.click(key);
  assert.deepStrictEqual([x.of('open'), x.opened], [[{ type: 'open', key: 'PLAT-7' }], []]);
});

test('Confluence now has: beside a kept comment draft, its keys are links', () => {
  const x = page();
  x.send(render({ footer: [cm('c2', 'acc-ann', 'Thanks', { version: 3 })] }));
  x.click(x.q('[data-comment-id="c2"] .edit'));
  const box = x.q('[data-comment-id="c2"] .comment-edit');
  typeInto(viewIn(box), 'Draft ');
  x.click(box.querySelector('.save'));
  x.send({ type: 'pending', op: 'comment:c2' });
  x.send({ type: 'result', op: 'comment:c2', result: { ok: false, kind: 'conflict', message: 'Changed in Confluence since you opened it' } });
  x.click(box.querySelector('.reload'));
  x.send(render({ footer: [cm('c2', 'acc-ann', 'Now see PLAT-7', { version: 4 })] }));
  const now = x.q('[data-comment-id="c2"] .comment-edit .confluence-now');
  assert.ok(now && !now.hidden, 'Confluence now has: shown with the draft');
  assert.strictEqual((now.querySelector('a.jira-key') || {}).textContent, 'PLAT-7', 'a key in the comment Confluence has now');
});

test("keys in a page's editors: Ctrl+Enter saves or sends, and Escape closes one, but not while it is being saved", () => {
  const x = page(); x.send(render({ footer: [cm('c1', 'acc-ann', 'Mine')] }));
  const press = (box, key, ctrlKey) => { const view = viewIn(x.q(box)); view.someProp('handleKeyDown', (f) => f(view, new x.w.KeyboardEvent('keydown', { key, ctrlKey }))); };
  for (const [box, open, type] of [['.page-body', '.page-edit', 'save'], ['.comment-edit', '.comment .edit', 'editComment']]) {
    const isOpen = () => !!x.q(`${box} .jay-editor`);
    x.click(x.q(open)); press(box, 'Escape');
    assert.strictEqual(isOpen(), false, box);
    x.click(x.q(open)); retype(viewIn(x.q(box)), 'Now this'); press(box, 'Enter', true);
    assert.deepStrictEqual(x.of(type).map((m) => m.adf), [doc(p(t('Now this')))], box);
    press(box, 'Escape');
    assert.strictEqual(isOpen(), true, `${box}: it is on its way`);
  }
  retype(viewIn(x.q('.new-comment')), 'Fine'); press('.new-comment', 'Enter', true);
  assert.deepStrictEqual(x.of('comment').map((m) => m.adf), [doc(p(t('Fine')))]);
});

test('Cancel discards an edit; an open reply survives a re-render', () => {
  const x = page();
  const f = [cm('c1', 'acc-ann', 'Mine')];
  x.send(render({ footer: f }));
  x.click(x.q('.edit')); x.click(x.q('.comment-edit .cancel'));
  assert.ok(x.q('.comment-edit') === null && x.q('.edit') !== null);
  x.click(x.q('.reply-btn'));
  typeInto(viewIn(x.q('.comment-reply')), 'draft');
  x.send(render({ footer: f }));
  assert.match(viewIn(x.q('.comment-reply')).state.doc.textContent, /draft/);
});

test('without write access the add, reply and edit controls are hidden; read-only page formats still allow comments', () => {
  const x = page();
  x.send(render({ editable: false, readOnlyReason: "This sign-in can't edit Confluence", footer: [cm('c1', 'acc-ann', 'Mine')] }));
  assert.ok(x.q('.new-comment').hidden);
  assert.ok(x.q('.reply-btn') === null && x.q('.edit') === null);
  for (const reason of ['legacy', 'live']) {
    x.send(render({ editable: false, readOnlyReason: reason, footer: [cm('c1', 'acc-ann', 'Mine')] }));
    assert.ok(!x.q('.new-comment').hidden);
    assert.ok(x.q('.reply-btn') !== null && x.q('.edit') !== null);
  }
});

test('@ in the comment editor searches users and inserts an ADF mention with the account id', () => {
  const x = page(); x.send(render());
  const box = x.q('.new-comment');
  typeInto(viewIn(box), 'Hi @bo');
  const s = x.of('searchUsers').pop();
  assert.strictEqual(s.query, 'bo');
  x.send({ type: 'users', requestId: s.requestId, users: [{ accountId: 'acc-bo', displayName: 'Bo Sample' }] });
  x.click(box.querySelector('.mention-list button'));
  x.click(box.querySelector('.comment-btn'));
  const mention = x.of('comment')[0].adf.content[0].content.find((n) => n.type === 'mention');
  assert.strictEqual(mention.attrs.id, 'acc-bo');
});

test('searchUsers answers reach the mention list through requestId', () => {
  const x = page(); x.send(render());
  x.click(x.q('.page-edit'));
  typeInto(viewIn(x.q('.page-body')), ' @bo');
  const s = x.of('searchUsers').pop();
  assert.strictEqual(s.query, 'bo');
  x.send({ type: 'users', requestId: s.requestId, users: [{ accountId: 'acc-bo', displayName: 'Bo Sample' }] });
  assert.strictEqual(x.q('.mention-list button').textContent, 'Bo Sample');
});

test("@ searches users in a comment's other editors too: its own, and a reply's", () => {
  const x = page(); x.send(render({ footer: [cm('c1', 'acc-ann', 'Mine')] }));
  for (const [open, box] of [['.comment .edit', '.comment-edit'], ['.reply-btn', '.comment-reply']]) {
    x.click(x.q(open)); typeInto(viewIn(x.q(box)), ' @bo');
    const s = x.of('searchUsers').pop();
    x.send({ type: 'users', requestId: s.requestId, users: [{ accountId: 'acc-bo', displayName: 'Bo Sample' }] });
    assert.strictEqual(x.q(`${box} .mention-list button`).textContent, 'Bo Sample', box);
    x.click(x.q(`${box} .cancel`));
  }
  assert.deepStrictEqual(x.of('searchUsers').map((s) => s.query), ['bo', 'bo']);
});

test('a mention of him stands out from others, in the page and in a comment', () => {
  const x = page(), named = (id) => ({ type: 'mention', attrs: { id, text: `@${id}` } }), adf = doc(p(named('acc-bo'), named('acc-ann')));
  x.send(render({ page: { adf }, footer: [cm('c1', 'acc-bo', '', { adf })] }));
  for (const text of ['.page-body .body', '.comment-body']) assert.deepStrictEqual([...x.q(text).querySelectorAll('.jay-mention.me')].map((m) => m.textContent), ['@acc-ann'], text);
});

test('before its content arrives, the tab says Loading…; the render clears it', () => {
  const x = page();
  const banner = x.q('.banner');
  assert.strictEqual(banner.hidden, false); assert.strictEqual(banner.textContent, 'Loading…');
  x.send(render());
  assert.strictEqual(banner.hidden, true);
});

test('open chat: the footer shows only with chat: true, clicks post openChat, notes show as text and clear on the next render', () => {
  const x = page();
  x.send(render());
  assert.strictEqual(x.d.querySelector('.footer').hidden, true, 'no chat: no footer');
  x.send(render({ chat: true }));
  const foot = x.d.querySelector('.footer');
  assert.strictEqual(foot.hidden, false);
  // Sean, 2026-12-02: "the Ask link in the main editor tabs' footers, does not have tooltip"
  assert.strictEqual(foot.querySelector('a').title, "Open this page's Claude chat");
  // its icon is the one a new chat would open with (Sean, 2026-12-28); with none, a pill (Sean, 2026-12-10: "the Ask
  // links in the main tab, can we do pills?")
  const button = () => [foot.querySelector('a').className, foot.querySelector('a').textContent, [...foot.querySelectorAll('a img')].map((i) => i.getAttribute('src'))];
  assert.deepStrictEqual(button(), ['link pill', 'Claude chat', []]);
  x.send({ type: 'chatIcon', icon: SPLASH }); x.send({ type: 'chatIcon', icon: CUBE });
  assert.deepStrictEqual([...button(), foot.hidden], ['link chaticon', '', [CUBE.light, CUBE.dark], false], 'the last it was told, and there still');
  assert.ok(foot.contains(foot.ownerDocument.querySelector('.chatnote')), 'the note is in the pinned footer');
  x.click(foot.querySelector('a'));
  assert.deepStrictEqual(x.of('openChat'), [{ type: 'openChat' }]);
  assert.strictEqual(x.d.querySelector('.chatnote').hidden, true);
  x.send({ type: 'chatNote', text: 'Its chat is open in the <b>acme</b> window.' });
  assert.strictEqual(x.d.querySelector('.chatnote').textContent, 'Its chat is open in the <b>acme</b> window.');
  assert.strictEqual(x.d.querySelector('.chatnote b'), null);
  x.send(render({ chat: true }));
  assert.strictEqual(x.d.querySelector('.chatnote').hidden, true, 'the next render clears the note');
  // Perch started later: the host says so, no render needed
  const y = page();
  y.send(render());
  y.send({ type: 'chat', chat: true });
  assert.strictEqual(y.d.querySelector('.footer').hidden, false);
});

// ---- what he has open in the tab outlasts its page
const words = (text) => doc(p(t(text)));
/** The page's comments: Bo's with a reply of Ann's under it, and inline, one of hers and one of Bo's. `o`: other words in
 *  one, by its id, and so its next version; null for the comment gone. `under`: one more reply, by the comment it is under. */
function withComments(o = {}, under = {}) {
  const c = (id, who, version, text, more) => (o[id] === null ? [] : [cm(id, who, o[id] || text, { ...more, version: o[id] ? version + 1 : version, replies: [...((more && more.replies) || []), ...(under[id] || [])] })]);
  return {
    footer: c('c1', 'acc-bo', 1, 'Looks good', { replies: c('c2', 'acc-ann', 3, 'Thanks') }),
    inline: [...c('i1', 'acc-ann', 5, 'Mine inline', { kind: 'inline', quote: 'Hi' }), ...c('i2', 'acc-bo', 1, 'Typo?', { kind: 'inline', quote: 'Yo' })],
  };
}
const one = (sel) => (x) => x.q(sel);
/** A text in an editor, `box` its element, with its buttons in the same `part` of the page. */
const inEditor = (box, part, button = '.save') => ({
  box, type: (x, text) => retype(box(x).pmView, text), said: (x) => box(x).pmView.state.doc.textContent,
  button: (x) => box(x).closest(part).querySelector(button), close: (x) => x.click(box(x).closest(part).querySelector('.cancel')),
});
const WHO = { him: 'acc-ann', other: 'acc-bo', nobody: null };
/** The page with one more comment: under the comment `id`, or, with none, a new one. */
const oneMore = (id, kind) => ({ text, by = 'him', at, adf = words(text) }) => {
  const c = cm('c99', WHO[by], text, { kind, createdAt: at, adf });
  if (id) return withComments({}, { [id]: [c] });
  const all = withComments(); return { ...all, footer: [...all.footer, c] };
};
const V13 = { number: 13, authorId: 'acc-bo', createdAt: '2026-11-03T10:00:00.000Z' };
const editOf = (id, kind, base, was) => ({
  ...inEditor(one(`[data-comment-id="${id}"] .comment-edit .jay-editor`), '.comment-edit'), op: 'comment:' + id, start: (x) => x.click(x.q(`[data-comment-id="${id}"] .edit`)),
  kept: (text) => ({ edits: { [id]: { adf: words(text), base, loaded: words(was), kind } } }),
  sent: (text, over) => ({ type: 'editComment', id, kind, adf: words(text), base: over ? base + 1 : base, loaded: words(over || was) }),
  has: (text) => withComments({ [id]: text }), gone: withComments({ [id]: null }),
});
const replyTo = (id, kind) => ({
  ...inEditor(one(`[data-comment-id="${id}"] .comment-reply .jay-editor`), '.comment-reply'), op: 'reply:' + id, start: (x) => x.click(x.q(`[data-comment-id="${id}"] .reply-btn`)),
  kept: (text) => ({ replies: { [id]: { adf: words(text), kind } } }), sent: (text) => ({ type: 'reply', parentId: id, kind, adf: words(text) }),
  gone: withComments({ [id]: null }), landed: oneMore(id, kind), elsewhere: oneMore(null, 'footer'),
});
const KINDS = {
  "the page's title": {
    op: 'page', atTop: true, apart: true, box: one('.title-edit'), start: (x) => x.click(x.q('.page-edit')),
    type: (x, text) => { x.q('.title-input').value = text; x.q('.title-input').dispatchEvent(new x.w.Event('input', { bubbles: true })); }, said: (x) => x.q('.title-input').value,
    button: one('.page-body .save'), close: (x) => x.click(x.q('.page-body .cancel')), trimmed: true,
    kept: (text) => ({ page: { title: text, adf: pg().adf, base: 12 } }), has: (text) => ({ page: { title: text, version: V13 } }),
    sent: (text, over) => ({ type: 'save', title: text, adf: pg().adf, base: over ? 13 : 12 }),
  },
  "the page's text": {
    ...inEditor(one('.page-body .jay-editor'), '.page-body'), op: 'page', atTop: true, blank: true, start: (x) => x.click(x.q('.page-edit')),
    kept: (text) => ({ page: { title: 'Demo Home', adf: words(text), base: 12 } }), has: (text) => ({ page: { adf: words(text), version: V13 } }),
    sent: (text, over) => ({ type: 'save', title: 'Demo Home', adf: words(text), base: over ? 13 : 12 }),
  },
  'a comment of hers': editOf('c2', 'footer', 3, 'Thanks'), 'an inline comment of hers': editOf('i1', 'inline', 5, 'Mine inline'),
  'a reply': replyTo('c1', 'footer'), 'a reply to an inline comment': replyTo('i2', 'inline'),
  'a new comment': {
    ...inEditor(one('.new-comment .jay-editor'), '.new-comment', '.comment-btn'), op: 'comment', close: (x) => retype(x.q('.new-comment .jay-editor').pmView, ''),
    kept: (text) => ({ comment: { adf: words(text) } }), sent: (text) => ({ type: 'comment', adf: words(text) }), landed: oneMore(null, 'footer'), elsewhere: oneMore('c1', 'footer'),
  },
};
keptDrafts({
  page, render: (o) => render({ ...withComments(), ...o }), bare: { footer: [], inline: [] }, item: { pageId: '1001' }, viewType: 'jay.page', kinds: KINDS,
  theirs: { block: '.confluence-now', line: "Reloaded. Your draft is kept; Confluence's current version is shown with it. Save to apply your draft." },
});

test("a comment's Reload shows what Confluence answers, not what was there as another box is opened or closed meanwhile", () => {
  const k = KINDS['a comment of hers'], other = KINDS['a reply'], x = page(), beside = () => shown(x.q('.comment-edit .confluence-now'));
  x.send(render(withComments())); k.start(x); k.type(x, 'Half a sentence'); x.click(k.button(x));
  x.send({ type: 'result', op: k.op, result: { ok: false, kind: 'conflict', message: 'Changed in Confluence since you opened it' } });
  x.click(x.q('.comment-edit .reload'));
  for (const what of ['start', 'close']) { other[what](x); assert.strictEqual(beside(), false, what); }
  x.send(render(k.has('Theirs by now')));
  assert.strictEqual(beside(), true);
  assert.match(x.q('.comment-edit .confluence-now').textContent, /Theirs by now/);
  x.click(k.button(x));
  assert.deepStrictEqual(x.of('editComment').at(-1), k.sent('Half a sentence', 'Theirs by now'));
});

test('what was typed comes back on a page that is read-only by now, for it to be copied', () => {
  for (const [name, k] of Object.entries(KINDS)) {
    const x = page({ state: { pageId: '1001', ...k.kept('Half a sentence') } });
    x.send(render({ ...withComments(), editable: false, readOnlyReason: "This sign-in can't edit Confluence" }));
    assert.deepStrictEqual([shown(k.box(x)), k.said(x)], [true, 'Half a sentence'], name);
    k.close(x);
    x.send(render({ ...withComments(), editable: false, readOnlyReason: "This sign-in can't edit Confluence" }));
    assert.deepStrictEqual([shown(k.box(x)), x.q('.page-edit').hidden, x.d.querySelectorAll('.reply-btn, .edit').length], [false, true, 0], name);
  }
});

test('a draft begun from the version his own save had just made comes back as it was while Confluence still gives the one before', () => {
  const x = page({ state: { pageId: '1001', page: { title: 'Demo Home', adf: words('Half a sentence'), base: 13 } } }); x.send(render());
  assert.deepStrictEqual([shown(x.q('.confluence-now')), shown(x.q('.page-body .status-msg'))], [false, false]);
  x.click(x.q('.page-body .save'));
  assert.deepStrictEqual(x.of('save'), [{ type: 'save', title: 'Demo Home', adf: words('Half a sentence'), base: 13 }]);
});

test("while the page can't be read, what was typed is under a word on where", () => {
  const box = (text) => ({ adf: words(text), base: 1, loaded: null, kind: 'footer' });
  const x = page({ state: { pageId: '1001', page: { title: 'A title', adf: words('A text'), base: 12 }, edits: { c2: box('An edit'), i1: box('Another edit') }, replies: { c1: box('A reply'), i2: box('Another') }, comment: { adf: words('A comment') } } });
  assert.deepStrictEqual([...x.q('.held').children].map((e) => e.textContent),
    ['What you typed in the page', 'A title', 'A text', 'What you typed in a comment', 'An edit', 'What you typed in a comment', 'Another edit',
      'What you typed in a reply', 'A reply', 'What you typed in a reply', 'Another', 'What you typed in a new comment', 'A comment']);
  assert.deepStrictEqual([...x.d.body.children].slice(0, 2).map((e) => e.className), ['banner', 'held'], 'below what is said of the page');
});
