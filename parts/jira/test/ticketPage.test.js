'use strict';
// The ticket tab's page scripts, run in jsdom with the real ProseMirror bundle and a fake acquireVsCodeApi.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { JSDOM } = require('jsdom');
const { SPLASH, CUBE } = require('../../../test/chatIconOffer');
const { keptDrafts, sendTo } = require('./keptDrafts');
const { drawnPictures } = require('./drawnPictures');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'media', f), 'utf8');
const SCRIPTS = [...['jiraLinks.js', 'chatIcon.js', 'mediaLabel.js'].map((f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8')), ...['prosemirror.js', 'adfPm.js', 'ticketEditor.js', 'pictures.js', 'keptPage.js', 'ticket.js'].map(read)];
const RULES = { site: 'https://example.atlassian.net', pages: true, projects: ['PLAT'] };

const doc = (...content) => ({ type: 'doc', version: 1, content });
const p = (...content) => ({ type: 'paragraph', content });
const t = (text) => ({ type: 'text', text });
const ME = { accountId: 'acc-sean', displayName: 'Sean Example' };
const ALEX = { accountId: 'acc-alex', displayName: 'Alex Kim' };

function issue(o = {}) {
  return {
    key: 'DEMO-1', type: 'Task', summary: 'Write the checklist', status: { name: 'Open', category: 'new' }, assignee: ALEX, reporter: ALEX,
    priority: { id: '3', name: 'Medium' }, duedate: '2027-01-15', labels: ['FY2027Q3', 'docs'], parentKey: 'DEMO-5',
    created: '2026-11-02T13:21:00.000Z', updated: '2026-11-18T09:05:00.000Z',
    description: doc(p(t('Cover QA. '), { type: 'mention', attrs: { id: 'acc-sean', text: '@Sean Example' } })), ...o,
  };
}
const comment = (id, who, body) => ({ id, author: who, created: '2026-11-17T14:19:00.000Z', updated: '2026-11-17T14:19:00.000Z', body });
function render(o = {}) {
  return {
    type: 'render', chat: o.chat === true, issue: issue(o.issue), total: 2, path: [{ key: 'DEMO-5', summary: 'The epic' }], me: ME,
    priorities: [{ id: '2', name: 'High' }, { id: '3', name: 'Medium' }], browseUrl: 'https://example.atlassian.net/browse/DEMO-1',
    comments: o.comments || [comment('10', ALEX, doc(p(t('From Alex')))), comment('11', ME, doc(p(t('From me'))))],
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

/** The page as the host makes it, its ticket, its tab's title and its workspace's word (`here`) on the body. `state`: what
 *  VS Code kept for it over a reload; `storage` and `shared`: what the window, and every window, keeps for its pages,
 *  refused without. `IntersectionObserver`: a browser's, which jsdom has none of. */
function page({ state, tab = 'Jira', here = 'w1', storage, shared, IntersectionObserver } = {}) {
  const dom = new JSDOM(`<!doctype html><body data-kind="jay.ticket" data-tab="${tab}" data-here="${here}" data-key="DEMO-1"></body>`, { runScripts: 'outside-only', pretendToBeVisual: true });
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
  return { w, d: w.document, posted, send, click, of, saved: () => saved, opened, scrolled };
}
const viewIn = (el) => el.querySelector('.jay-editor').pmView;
const typeInto = (view, text) => view.dispatch(view.state.tr.insertText(text));
/** Has an editor of one paragraph say `text`. */
const retype = (view, text) => view.dispatch(view.state.tr.insertText(text, 1, view.state.doc.content.size - 1));

test('render shows path, fields, description and comments with no innerHTML of Jira text', () => {
  const x = page();
  assert.deepStrictEqual(x.posted[0], { type: 'ready' });
  x.send(render({ issue: { summary: '<img src=x onerror="window.pwned=1">Title' }, comments: [comment('10', { accountId: 'acc-alex', displayName: '<b>Alex</b>' }, doc(p(t('<script>window.pwned=2</script>'))))] }));
  assert.strictEqual(x.d.querySelector('.title-text').textContent, '<img src=x onerror="window.pwned=1">Title');
  assert.strictEqual(x.d.querySelector('img'), null);
  assert.strictEqual(x.d.querySelector('script'), null);
  assert.strictEqual(x.w.pwned, undefined);
  assert.deepStrictEqual([...x.d.querySelectorAll('.path .crumb')].map((c) => c.textContent), ['DEMO-5 The epic']);
  assert.strictEqual(x.d.querySelector('.key').textContent, 'DEMO-1');
  assert.strictEqual(x.d.querySelector('.assignee-name').textContent, 'Alex Kim');
  assert.strictEqual(x.d.querySelector('select.priority').value, '3');
  assert.strictEqual(x.d.querySelector('input.duedate').value, '2027-01-15');
  assert.strictEqual(x.d.querySelector('input.labels').value, 'FY2027Q3, docs');
  assert.match(x.d.querySelector('.description .body').textContent, /Cover QA\./);
  assert.ok(x.d.querySelector('.description .jay-mention.me'), 'a mention of me is marked');
  const c = x.d.querySelector('.comment');
  assert.strictEqual(c.querySelector('.author').textContent, '<b>Alex</b>');
  assert.strictEqual(c.querySelector('.body').textContent, '<script>window.pwned=2</script>');
  assert.ok(!SCRIPTS.slice(4).some((s) => /innerHTML|outerHTML|insertAdjacentHTML/.test(s)), 'the page scripts never use innerHTML');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(x.saved())), { key: 'DEMO-1' });
  assert.ok(x.of('getTransitions').length >= 1, 'transitions are fetched on open');
  x.click(x.d.querySelector('.path .crumb'));
  assert.deepStrictEqual(x.of('open'), [{ type: 'open', key: 'DEMO-5' }]);
});

test('atoms show as labeled chips; media offers Open in Jira', () => {
  const x = page();
  const adf = doc(
    { type: 'table', content: [] },
    { type: 'panel', attrs: { panelType: 'info' }, content: [p(t('Heads up: read this first'))] },
    { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'm1', type: 'file', collection: 'c' } }] },
    p(t('x '), { type: 'inlineCard', attrs: { url: 'https://example.com' } }),
  );
  x.send(render({ issue: { description: adf } }));
  const atoms = [...x.d.querySelectorAll('.description .body .jay-atom')].map((a) => a.textContent);
  assert.deepStrictEqual(atoms, ['[table]', '[panel: Heads up: read this first]', '[image] Open in Jira', '[inlineCard]']);
  x.click(x.d.querySelector('.description .jay-atom .open-jira'));
  assert.strictEqual(x.of('openExternal').length, 1);
});

// Sean, 2026-12-14, at a page whose tables showed as [table]: "confluence page, atm, we do not show table?" A table is
// drawn, read-only, wherever Jira or Confluence text is: header cells, merged cells and what the tab draws in a cell
const cell = (type, attrs, ...content) => ({ type, attrs, content });
const TABLE = {
  type: 'table', attrs: { isNumberColumnEnabled: false, layout: 'default', localId: 't1' }, content: [
    { type: 'tableRow', content: [cell('tableHeader', {}, p(t('Endpoint'))), cell('tableHeader', { colwidth: [240] }, p(t('Vulnerability')))] },
    { type: 'tableRow', content: [cell('tableCell', {}, p({ type: 'text', text: 'GET /search?q=', marks: [{ type: 'code' }] })), cell('tableCell', { rowspan: 2 }, p(t('SQL injection')), p(t('(CWE-89)')))] },
    { type: 'tableRow', content: [cell('tableCell', {}, p({ type: 'mention', attrs: { id: 'acc-sean', text: '@Sean Example' } }))] },
    { type: 'tableRow', content: [cell('tableCell', { colspan: 2 }, { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'm1', type: 'file', collection: 'c' } }] })] },
  ],
};
const gridOf = (table) => [...table.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => [c.tagName.toLowerCase(), c.textContent, c.colSpan, c.rowSpan]));
const GRID = [
  [['th', 'Endpoint', 1, 1], ['th', 'Vulnerability', 1, 1]],
  [['td', 'GET /search?q=', 1, 1], ['td', 'SQL injection(CWE-89)', 1, 2]],
  [['td', '@Sean Example', 1, 1]],
  [['td', '[image] Open in Jira', 2, 1]],
];
test('a table shows as a grid, and comes back from an edit as it was', () => {
  const x = page();
  x.send(render({ issue: { description: doc(p(t('Planted:')), TABLE) }, comments: [comment('10', ALEX, doc(TABLE))] }));
  const grid = x.d.querySelector('.description .body table');
  assert.ok(grid, 'a table, not a label');
  assert.ok(!x.d.querySelector('.description .body').textContent.includes('[table]'));
  assert.deepStrictEqual(gridOf(grid), GRID);
  assert.ok(grid.querySelector('td code'), 'inline code as code');
  assert.ok(grid.querySelector('.jay-mention.me'), 'a mention of me, as in the text around it');
  assert.deepStrictEqual(gridOf(x.d.querySelector('.comment .body table')), GRID, 'in a comment too');
  x.click(grid.querySelector('.open-jira'));
  assert.strictEqual(x.of('openExternal').length, 1, "a cell's image opens in Jira");
  // editing: the same grid in the editor, which can't be typed in; Save gives the table back as it was
  x.click(x.d.querySelector('.description .edit'));
  const inEditor = x.d.querySelector('.description .ProseMirror table');
  assert.ok(inEditor, 'drawn in the editor too');
  assert.deepStrictEqual(gridOf(inEditor), GRID);
  assert.strictEqual(inEditor.closest('.jay-atom').getAttribute('contenteditable'), 'false', 'its cells are not editable');
  const view = viewIn(x.d.querySelector('.description'));
  view.dispatch(view.state.tr.insertText('Now ', 1));
  x.click(x.d.querySelector('.description .save'));
  assert.deepStrictEqual(x.of('save')[0].value, doc(p(t('Now Planted:')), TABLE));
});

test('a table can have its text selected outside the editor; in it, it is moved or deleted as a whole', () => {
  const css = read('ticket.css');
  assert.match(css, /\.jay-doc \.jay-atom-table\s*\{[^}]*user-select: text/);
  assert.match(css, /\.ProseMirror \.jay-atom-table\s*\{[^}]*border: 1px dashed/);
  assert.match(css, /\.jay-atom-table\s*\{[^}]*overflow-x: auto/, 'a wide table scrolls inside itself');
});

// Sean, 2026-12-29: "confluence pages in the main window atm does not show pictures"; and yes to the same for tickets
const withPictures = (o, more) => ({ ...render(o), pictures: true, linkRules: RULES, ...more });
const at = (x, sel) => ({ x, at: x.d.querySelector(sel) });
/** A page that comes back with `open` in it, over a ticket whose description is `adf`. */
const cameBack = (open, adf) => { const x = page({ state: { key: 'DEMO-1', ...open } }); x.send(withPictures({ issue: { description: adf } })); return x; };
drawnPictures({
  page, site: 'Jira', render: (adf, more) => withPictures({ issue: { description: adf } }, more), text: '.description .body', editor: '.description .ProseMirror',
  edit: (x) => x.click(x.d.querySelector('.description .edit')), saved: (x) => { x.click(x.d.querySelector('.description .save')); return x.of('save').at(-1).value; },
  places: {
    'a comment': (adf) => { const x = page(); x.send(withPictures({ comments: [comment('10', ALEX, adf)] })); return at(x, '.comment .body'); },
    'a comment being edited': (adf) => { const x = page(); x.send(withPictures({ comments: [comment('11', ME, adf)] })); x.click(x.d.querySelector('.comment .edit')); return at(x, '.comment-edit .ProseMirror'); },
    'a new comment that is open again': (adf) => at(cameBack({ comment: { adf } }, null), '.new-comment .ProseMirror'),
    'what Jira has by now, beside a draft': (adf) => at(cameBack({ desc: { adf: doc(p(t('Mine'))), base: null } }, adf), '.description .jira-now .body'),
  },
});
test('what he typed has its pictures by name alone while the ticket is not there yet', () => {
  const adf = doc({ type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'm1', type: 'file', collection: 'c', alt: 'flow.png' } }] });
  const x = page({ state: { key: 'DEMO-1', desc: { adf, base: null }, comment: { adf } } });
  assert.deepStrictEqual([...x.d.querySelectorAll('.held .jay-atom, .new-comment .jay-atom')].map((a) => a.textContent), ['[image: flow.png] Open in Jira', '[image: flow.png] Open in Jira']);
  assert.deepStrictEqual(x.of('picture'), []);
});

test("a picture's look: no box or button once there is one, white behind it, no wider than the tab, full size over the tab's width", () => {
  const css = read('ticket.css'), rule = (selector) => (css.match(new RegExp(`^${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`, 'm')) || [])[1] || '';
  assert.match(rule('.jay-atom-media.drawn'), /border: none/);
  assert.match(rule('.jay-atom-media.drawn > .open-jira'), /display: none/);
  assert.match(rule('.jay-file img'), /max-width: 100%.*height: auto/);
  assert.match(rule('.jay-file img'), /background: #fff/);
  // the text begins 20 px in and is 980 px wide at most; a tab wider than that is used up to 36 px from its edge
  assert.match(rule('body'), /padding: 12px 20px 40px; max-width: 980px/);
  assert.match(rule('.jay-atom > .jay-file.full'), /max-width: calc\(100% \+ max\(0px, 100vw - 1036px\)\); overflow-x: auto/, 'no further, wherever its text begins');
  assert.match(rule('.jay-atom-inline.drawn'), /max-width: 100%/, "one in a line too, as 100% is its text's width then");
  assert.match(rule('.jay-atom > .jay-file.full img'), /width: auto !important; height: auto; max-width: none !important/);
  assert.match(rule('.jay-doc .jay-atom-media.drawn'), /user-select: text/, 'a copied text has them');
  assert.match(rule('.jay-atom-media'), /white-space: normal/, 'in an editor, where every space shows, no empty line between a picture and its words');
  assert.match(rule('.jay-atom-media'), /opacity: 1/, 'a picture beside a label, in a row of files, is not dimmed as the label is');
  assert.match(rule('.jay-file:not(.pic), .jay-atom-media > .open-jira'), /opacity: 0\.85/);
  assert.match(rule('[data-type="mediaGroup"] > .jay-file img'), /width: auto; height: 160px/, 'in a row of files, one as high as the other');
  assert.match(rule('li .jay-atom-media > .jay-file img'), /margin: 0/, 'in a list, under its step');
  assert.match(rule('.jay-atom-media:not(.drawn) > .jay-caption, li .jay-atom-media > .jay-caption'), /text-align: left/, 'and the words with it, as with a label');
});

// 2026-12-05, after the same in a Teams tab: the page had the host open a link in Jira text, with openExternal, which
// asks first for a domain VS Code doesn't trust, while VS Code opened it too
test('a link in Jira text opens once, by VS Code; one in an editor not at all', () => {
  const x = page();
  const linked = (text, href) => ({ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] });
  x.send(render({ issue: { description: doc(p(t('See '), linked('the docs', 'https://example.com/a'))) }, comments: [comment('10', ALEX, doc(p(linked('mine', 'https://example.com/b'))))] }));
  x.click(x.d.querySelector('.description .body a'));
  x.click(x.d.querySelector('.comment .body a'));
  assert.deepStrictEqual([x.opened, x.of('openExternal')], [['https://example.com/a', 'https://example.com/b'], []], 'VS Code opens each; the host is not asked to as well');
  x.click(x.d.querySelector('.description .edit'));
  const inEditor = x.d.querySelector('.description .ProseMirror[contenteditable="true"] a');
  assert.ok(inEditor, 'the link is in the editor');
  const before = x.posted.length;
  x.click(inEditor);
  assert.deepStrictEqual([x.opened.length, x.posted.slice(before)], [2, []], 'a click in the editor places the cursor; nothing opens');
});

test('links to the site: cards are links, a click opens in the Jira part, keys are linked, modified clicks are VS Code\'s', () => {
  const x = page();
  const PAGE = 'https://example.atlassian.net/wiki/spaces/OPS/pages/1';
  const description = doc(
    p({ type: 'inlineCard', attrs: { url: 'https://example.atlassian.net/browse/PLAT-2' } }),
    { type: 'blockCard', attrs: { url: 'https://other.example.com/doc' } },
    p({ type: 'text', text: 'a page', marks: [{ type: 'link', attrs: { href: PAGE } }] }),
    p(t('see PLAT-7')));
  x.send({ ...render({ issue: { description } }), linkRules: RULES });
  const [card, block] = x.d.querySelectorAll('.description .body .jay-atom a');
  assert.strictEqual(card.getAttribute('href'), 'https://example.atlassian.net/browse/PLAT-2');
  assert.strictEqual(card.textContent, 'PLAT-2');
  assert.strictEqual(block.textContent, 'https://other.example.com/doc');
  assert.ok(block.closest('div.jay-atom'), 'a block card is the link inside a block');
  const seen = []; x.w.addEventListener('click', () => seen.push(1));
  x.click(card);
  assert.deepStrictEqual([x.of('open'), seen, x.opened], [[{ type: 'open', key: 'PLAT-2' }], [], []]);
  x.click(x.d.querySelector('.description .body p:nth-of-type(2) a'));
  assert.deepStrictEqual(x.of('openPage'), [{ type: 'openPage', url: PAGE }]);
  const key = x.d.querySelector('.description .body a.jira-key');
  assert.strictEqual(key.textContent, 'PLAT-7');
  x.click(key);
  assert.deepStrictEqual(x.of('open').pop(), { type: 'open', key: 'PLAT-7' });
  const before = x.posted.length;
  card.dispatchEvent(new x.w.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
  assert.deepStrictEqual(x.posted.slice(before), [], 'a Ctrl-click posts nothing');
  x.click(x.d.querySelector('.description .edit'));
  const ed = x.d.querySelector('.description .ProseMirror');
  assert.ok(ed.querySelector('[data-type="inlineCard"]'), 'a card is still a chip in the editor');
  assert.strictEqual(ed.querySelector('a.jira-key'), null);
  assert.strictEqual(ed.querySelector('.jay-atom a'), null);
});

test('a key in a comment is a link too, and its click opens the ticket in the Jira part', () => {
  const x = page();
  x.send({ ...render({ comments: [comment('10', ALEX, doc(p(t('see PLAT-7'))))] }), linkRules: RULES });
  const key = x.d.querySelector('.comments .comment .body a.jira-key');
  assert.ok(key, 'the key in the comment is a link');
  assert.strictEqual(key.textContent, 'PLAT-7');
  x.click(key);
  assert.deepStrictEqual([x.of('open'), x.opened], [[{ type: 'open', key: 'PLAT-7' }], []]);
});

test('a card whose address is not https stays a chip, not a link', () => {
  const x = page();
  const description = doc(p({ type: 'inlineCard', attrs: { url: 'http://example.atlassian.net/browse/PLAT-2' } }));
  x.send({ ...render({ issue: { description } }), linkRules: RULES });
  const chip = x.d.querySelector('.description .body .jay-atom[data-type="inlineCard"]');
  assert.ok(chip, 'the card is drawn');
  assert.strictEqual(chip.querySelector('a'), null, 'an http card is no link');
});

test('edit description, Save posts save with ADF from the editor', () => {
  const x = page(); x.send(render());
  x.click(x.d.querySelector('.description .edit'));
  assert.deepStrictEqual(x.of('editing').pop(), { type: 'editing', on: true });
  const view = viewIn(x.d.querySelector('.description'));
  assert.ok(view, 'an editor');
  view.dispatch(view.state.tr.insertText('New start. ', 1));
  x.click(x.d.querySelector('.description .save'));
  const [s] = x.of('save');
  assert.strictEqual(s.field, 'description');
  assert.deepStrictEqual(s.base, issue().description);
  assert.deepStrictEqual(s.value, doc(p(t('New start. Cover QA. '), { type: 'mention', attrs: { id: 'acc-sean', text: '@Sean Example' } })));
  x.send({ type: 'pending', op: 'description' });
  assert.ok(x.d.querySelector('.description .save').disabled);
  x.send({ type: 'result', op: 'description', result: { ok: true, value: s.value } });
  assert.strictEqual(x.d.querySelector('.description .jay-editor'), null, 'ok leaves edit mode');
  assert.deepStrictEqual(x.of('editing').pop(), { type: 'editing', on: false });
});

test('an emptied description saves as an empty doc; Cancel discards', () => {
  const x = page(); x.send(render({ issue: { description: null } }));
  x.click(x.d.querySelector('.description .edit'));
  const view = viewIn(x.d.querySelector('.description'));
  assert.strictEqual(view.state.doc.childCount, 1, 'one empty paragraph for a cursor');
  x.click(x.d.querySelector('.description .save'));
  assert.deepStrictEqual(x.of('save')[0].value, doc());
  x.click(x.d.querySelector('.description .cancel'));
  assert.strictEqual(x.d.querySelector('.description .jay-editor'), null);
});

test('conflict result keeps the draft and shows Reload', () => {
  const x = page(); x.send(render());
  x.click(x.d.querySelector('.description .edit'));
  typeInto(viewIn(x.d.querySelector('.description')), 'DRAFT');
  x.click(x.d.querySelector('.description .save'));
  x.send({ type: 'pending', op: 'description' });
  x.send({ type: 'result', op: 'description', result: { ok: false, kind: 'conflict', message: 'Changed in Jira since you opened it' } });
  const sec = x.d.querySelector('.description');
  assert.match(sec.querySelector('.status-msg').textContent, /Changed in Jira since you opened it/);
  assert.match(viewIn(sec).state.doc.textContent, /DRAFT/);
  assert.ok(!sec.querySelector('.save').disabled);
  x.click(sec.querySelector('.reload'));
  assert.strictEqual(x.of('reload').length, 1);
  x.send(render({ issue: { description: doc(p(t('Theirs'))), updated: '2026-11-18T10:00:00.000Z' } }));
  const after = x.d.querySelector('.description');
  assert.ok(viewIn(after), 'still editing after Reload');
  assert.match(viewIn(after).state.doc.textContent, /DRAFT/);
});

test('failed result shows Retry; Retry resends the same draft', () => {
  const x = page(); x.send(render());
  x.click(x.d.querySelector('.description .edit'));
  typeInto(viewIn(x.d.querySelector('.description')), 'DRAFT');
  x.click(x.d.querySelector('.description .save'));
  x.send({ type: 'pending', op: 'description' });
  x.send({ type: 'result', op: 'description', result: { ok: false, kind: 'failed', message: 'Offline — not sent' } });
  const sec = x.d.querySelector('.description');
  assert.match(sec.querySelector('.status-msg').textContent, /Offline — not sent/);
  x.click(sec.querySelector('.retry'));
  const saves = x.of('save');
  assert.strictEqual(saves.length, 2);
  assert.deepStrictEqual(saves[1], saves[0]);
  // busy keeps the draft and says why nothing was sent, with no Retry; rejected shows the message
  x.send({ type: 'result', op: 'description', result: { ok: false, kind: 'busy', message: 'Another change to this ticket is still being saved' } });
  assert.ok(viewIn(x.d.querySelector('.description')));
  assert.strictEqual(sec.querySelector('.status-msg').textContent, 'Another change to this ticket is still being saved');
  assert.strictEqual(sec.querySelector('.status-msg').hidden, false);
  assert.strictEqual(sec.querySelector('.status-msg .retry'), null);
  x.send({ type: 'result', op: 'description', result: { ok: false, kind: 'rejected', message: 'Jira said no' } });
  assert.match(x.d.querySelector('.description .status-msg').textContent, /Jira said no/);
  assert.match(viewIn(x.d.querySelector('.description')).state.doc.textContent, /DRAFT/);
});

test('transition with hasScreen shows Open in Jira and sends nothing', () => {
  const x = page(); x.send(render());
  x.send({ type: 'transitions', list: [{ id: '21', name: 'Start', to: { name: 'In Progress' }, hasScreen: false }, { id: '31', name: 'Resolve', to: { name: 'Done' }, hasScreen: true }] });
  const sel = x.d.querySelector('select.status');
  sel.value = '31'; sel.dispatchEvent(new x.w.Event('change', { bubbles: true }));
  assert.strictEqual(x.of('transition').length, 0);
  assert.match(x.d.querySelector('.fields').textContent, /Needs more fields/);
  x.click(x.d.querySelector('.fields .needs-screen .open-jira'));
  assert.strictEqual(x.of('openExternal').length, 1);
  sel.value = '21'; sel.dispatchEvent(new x.w.Event('change', { bubbles: true }));
  assert.deepStrictEqual(x.of('transition'), [{ type: 'transition', id: '21' }]);
});

test('pickers send set and assignMe straight away', () => {
  const x = page(); x.send(render());
  const pr = x.d.querySelector('select.priority'); pr.value = '2'; pr.dispatchEvent(new x.w.Event('change', { bubbles: true }));
  const due = x.d.querySelector('input.duedate'); due.focus(); due.value = '2027-02-01'; due.dispatchEvent(new x.w.Event('blur'));
  const lab = x.d.querySelector('input.labels'); lab.focus(); lab.value = 'docs, new ,docs'; lab.dispatchEvent(new x.w.Event('blur'));
  x.click(x.d.querySelector('.assign-me'));
  assert.deepStrictEqual(x.of('set'), [{ type: 'set', field: 'priority', value: '2' }, { type: 'set', field: 'duedate', value: '2027-02-01' }, { type: 'set', field: 'labels', value: ['docs', 'new'] }]);
  assert.strictEqual(x.of('assignMe').length, 1);
  x.click(x.d.querySelector('.assign-me'));
  assert.strictEqual(x.of('assignMe').length, 1, 'nothing more while it is pending');
  x.send({ type: 'result', op: 'assignee', result: { ok: true, value: ME } });
  const q = x.d.querySelector('input.assignee-search'); q.value = 'al'; q.dispatchEvent(new x.w.Event('input', { bubbles: true }));
  const [s] = x.of('searchUsers');
  assert.deepStrictEqual({ query: s.query, assignable: s.assignable }, { query: 'al', assignable: true });
  x.send({ type: 'users', requestId: s.requestId, users: [ALEX] });
  x.click(x.d.querySelector('.assignee-results button'));
  assert.deepStrictEqual(x.of('set').pop(), { type: 'set', field: 'assignee', value: 'acc-alex' });
});

test('@ opens the user list and inserts a mention', () => {
  const x = page(); x.send(render());
  const box = x.d.querySelector('.new-comment');
  assert.ok(box.querySelector('.comment-btn').disabled, 'an empty comment cannot be posted');
  const view = viewIn(box);
  typeInto(view, 'Hi @al');
  const s = x.of('searchUsers').pop();
  assert.deepStrictEqual({ query: s.query, assignable: s.assignable }, { query: 'al', assignable: false });
  x.send({ type: 'users', requestId: s.requestId, users: [ALEX] });
  const item = x.d.querySelector('.mention-list button');
  assert.strictEqual(item.textContent, 'Alex Kim');
  x.click(item);
  assert.strictEqual(x.d.querySelector('.mention-list'), null);
  assert.ok(!box.querySelector('.comment-btn').disabled);
  x.click(box.querySelector('.comment-btn'));
  const [c] = x.of('comment');
  assert.deepStrictEqual(c.adf.content[0].content.slice(0, 2), [t('Hi '), { type: 'mention', attrs: { id: 'acc-alex', text: '@Alex Kim' } }]);
  x.send({ type: 'pending', op: 'comment' });
  x.send({ type: 'result', op: 'comment', result: { ok: true, value: {} } });
  assert.strictEqual(viewIn(x.d.querySelector('.new-comment')).state.doc.textContent, '', 'a posted comment clears the box');
});

test("in the ticket's other editors, the description's and a comment's own: @ searches users, Ctrl+Enter saves, and Escape closes one, but not while it is being saved", () => {
  const x = page(); x.send(render());
  for (const [box, type, text] of [['.description', 'save', 'value'], ['.comment.mine', 'editComment', 'adf']]) {
    const at = (sel) => x.d.querySelector(`${box} ${sel}`), start = () => x.click(at('.edit'));
    const press = (key, ctrlKey) => { const view = viewIn(x.d.querySelector(box)); view.someProp('handleKeyDown', (f) => f(view, new x.w.KeyboardEvent('keydown', { key, ctrlKey }))); };
    start(); typeInto(viewIn(x.d.querySelector(box)), ' @al');
    const { requestId, ...asked } = x.of('searchUsers').pop();
    assert.deepStrictEqual(asked, { type: 'searchUsers', query: 'al', assignable: false }, box);
    x.send({ type: 'users', requestId, users: [ALEX] });
    assert.strictEqual(at('.mention-list button').textContent, 'Alex Kim', box);
    x.click(at('.cancel'));
    start(); press('Escape');
    assert.strictEqual(at('.jay-editor'), null, box);
    start(); retype(viewIn(x.d.querySelector(box)), 'Now this'); press('Enter', true);
    assert.deepStrictEqual(x.of(type).map((m) => m[text]), [doc(p(t('Now this')))], box);
    press('Escape');
    assert.ok(at('.jay-editor'), `${box}: it is on its way`);
  }
});

test('own comment has Edit, others\' do not', () => {
  const x = page(); x.send(render());
  const [theirs, mine] = x.d.querySelectorAll('.comments .comment');
  assert.strictEqual(theirs.querySelector('.edit'), null);
  x.click(mine.querySelector('.edit'));
  const view = viewIn(x.d.querySelectorAll('.comments .comment')[1]);
  typeInto(view, '!');
  x.click(x.d.querySelectorAll('.comments .comment')[1].querySelector('.save'));
  const [e] = x.of('editComment');
  assert.strictEqual(e.id, '11');
  assert.strictEqual(e.adf.content[0].content[0].text.includes('From me'), true);
});

test('title edits as text; stale and loadError show Reload', () => {
  const x = page(); x.send(render());
  x.click(x.d.querySelector('.title .edit'));
  const input = x.d.querySelector('.title input');
  input.value = 'New title';
  x.click(x.d.querySelector('.title .save'));
  assert.deepStrictEqual(x.of('save'), [{ type: 'save', field: 'summary', value: 'New title', base: 'Write the checklist' }]);
  x.send({ type: 'stale' });
  assert.match(x.d.querySelector('.banner').textContent, /changed in Jira/i);
  x.click(x.d.querySelector('.banner .reload'));
  x.send({ type: 'loadError', message: 'Issue does not exist' });
  assert.match(x.d.querySelector('.banner').textContent, /Issue does not exist/);
  assert.ok(x.of('reload').length >= 1);
});

test('marks never land on inline atoms; an editor shows them as chips', () => {
  const x = page();
  x.send(render({ comments: [comment('11', ME, doc(p(t('see '), { type: 'inlineCard', attrs: { url: 'https://example.com' } }, t(' here'))))] }));
  x.click(x.d.querySelector('.comments .comment .edit'));
  const view = viewIn(x.d.querySelector('.comments .comment'));
  assert.strictEqual(x.d.querySelector('.comment .jay-editor .jay-atom').textContent, '[inlineCard]');
  assert.strictEqual(x.d.querySelector('.comment .jay-editor .jay-atom').getAttribute('contenteditable'), 'false');
  const strong = view.state.schema.marks.strong;
  view.dispatch(view.state.tr.addMark(0, view.state.doc.content.size, strong.create()));
  const inl = [];
  view.state.doc.descendants((n) => { if (n.type.name === 'atomInline') inl.push(n.marks.length); });
  assert.deepStrictEqual(inl, [0]);
  x.click(x.d.querySelector('.comments .comment .save'));
  assert.deepStrictEqual(x.of('editComment')[0].adf.content[0].content[1], { type: 'inlineCard', attrs: { url: 'https://example.com' } });
});

test('the save carries the base captured at edit start, even after an intervening render', () => {
  const x = page(); x.send(render());
  x.click(x.d.querySelector('.description .edit'));
  x.click(x.d.querySelector('.title .edit'));
  x.click(x.d.querySelectorAll('.comments .comment')[1].querySelector('.edit'));
  typeInto(viewIn(x.d.querySelector('.description')), 'DRAFT');
  // another write lands and the host re-renders with a colleague's newer text
  x.send(render({ issue: { summary: 'Their title', description: doc(p(t('Theirs'))), updated: '2026-11-18T10:00:00.000Z' }, comments: [comment('11', ME, doc(p(t('Theirs too'))))] }));
  x.click(x.d.querySelector('.description .save'));
  x.click(x.d.querySelector('.title .save'));
  x.click(x.d.querySelector('.comments .comment .save'));
  assert.deepStrictEqual(x.of('save').map((m) => m.base), [issue().description, 'Write the checklist']);
  assert.deepStrictEqual(x.of('editComment')[0].base, doc(p(t('From me'))));
  // Reload on the conflict re-bases to what Jira has now
  x.send({ type: 'result', op: 'description', result: { ok: false, kind: 'conflict', message: 'Changed in Jira since you opened it' } });
  x.click(x.d.querySelector('.description .reload'));
  x.send(render({ issue: { description: doc(p(t('Theirs'))), updated: '2026-11-18T10:00:00.000Z' } }));
  x.click(x.d.querySelector('.description .save'));
  assert.deepStrictEqual(x.of('save').pop().base, doc(p(t('Theirs'))));
  assert.match(viewIn(x.d.querySelector('.description')).state.doc.textContent, /DRAFT/);
});

test('Edit buttons wait for the first render; title Save is off while empty', () => {
  const x = page();
  assert.ok(x.d.querySelector('.title .edit').disabled);
  assert.ok(x.d.querySelector('.description .edit').disabled);
  x.send(render());
  assert.ok(!x.d.querySelector('.description .edit').disabled);
  x.click(x.d.querySelector('.title .edit'));
  const input = x.d.querySelector('.title input');
  input.value = '   '; input.dispatchEvent(new x.w.Event('input'));
  assert.ok(x.d.querySelector('.title .save').disabled);
  input.value = 'T'; input.dispatchEvent(new x.w.Event('input'));
  assert.ok(!x.d.querySelector('.title .save').disabled);
});

test('selects ignore arrow-key steps and commit on Enter, once', () => {
  const x = page(); x.send(render());
  x.send({ type: 'transitions', list: [{ id: '21', name: 'Start', to: { name: 'In Progress' }, hasScreen: false }] });
  const key = (el, k) => el.dispatchEvent(new x.w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const change = (el) => el.dispatchEvent(new x.w.Event('change', { bubbles: true }));
  const st = x.d.querySelector('select.status');
  key(st, 'ArrowDown'); st.value = '21'; change(st);
  assert.strictEqual(x.of('transition').length, 0, 'an arrow step sends nothing');
  key(st, 'Enter');
  assert.deepStrictEqual(x.of('transition'), [{ type: 'transition', id: '21' }]);
  const pr = x.d.querySelector('select.priority');
  key(pr, 'ArrowUp'); pr.value = '2'; change(pr);
  assert.strictEqual(x.of('set').length, 0);
  key(pr, 'Enter'); key(pr, 'Enter');
  assert.deepStrictEqual(x.of('set'), [{ type: 'set', field: 'priority', value: '2' }], 'Enter sends once: the value is now pending');
});

test('due date sends on blur only when changed; a busy result resets the control', () => {
  const x = page(); x.send(render());
  const due = x.d.querySelector('input.duedate'); due.focus();
  due.value = '0002-01-15'; due.dispatchEvent(new x.w.Event('change', { bubbles: true }));
  assert.strictEqual(x.of('set').length, 0, 'typing (change) sends nothing');
  due.value = '2027-01-15'; due.dispatchEvent(new x.w.Event('blur'));
  assert.strictEqual(x.of('set').length, 0, 'unchanged from Jira: nothing');
  due.value = '2027-03-01'; due.dispatchEvent(new x.w.Event('blur'));
  assert.deepStrictEqual(x.of('set'), [{ type: 'set', field: 'duedate', value: '2027-03-01' }]);
  x.send({ type: 'pending', op: 'duedate' });
  x.send({ type: 'result', op: 'duedate', result: { ok: false, kind: 'busy', message: 'b' } });
  assert.strictEqual(due.value, '2027-01-15');
  const pr = x.d.querySelector('select.priority'); pr.value = '2'; pr.dispatchEvent(new x.w.Event('change', { bubbles: true }));
  x.send({ type: 'result', op: 'priority', result: { ok: false, kind: 'rejected', message: 'no' } });
  assert.strictEqual(pr.value, '3');
});

test('labels do not send when the webview itself loses focus', () => {
  const x = page(); x.send(render());
  const lab = x.d.querySelector('input.labels');
  lab.value = 'other';
  lab.dispatchEvent(new x.w.Event('blur'));   // nothing in the page has focus: the window lost it
  assert.strictEqual(x.of('set').length, 0);
  lab.dispatchEvent(new x.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  assert.deepStrictEqual(x.of('set'), [{ type: 'set', field: 'labels', value: ['other'] }]);
});

const conflict = { ok: false, kind: 'conflict', message: 'Changed in Jira since you opened it' };
const jiraNow = (sec) => { const b = sec.querySelector('.jira-now'); return b && !b.hidden ? b : null; };

test('a conflict Reload re-bases only that draft and shows what Jira has now', () => {
  const x = page(); x.send(render());
  x.click(x.d.querySelector('.title .edit'));
  x.click(x.d.querySelector('.description .edit'));
  typeInto(viewIn(x.d.querySelector('.description')), 'DRAFT');
  x.click(x.d.querySelector('.description .save'));
  x.send({ type: 'pending', op: 'description' });
  x.send({ type: 'result', op: 'description', result: conflict });
  x.click(x.d.querySelector('.description .reload'));
  // a colleague changed both the description and the title
  x.send(render({ issue: { summary: 'Their title', description: doc(p(t('Theirs'))), updated: '2026-11-18T10:00:00.000Z' } }));
  const now = jiraNow(x.d.querySelector('.description'));
  assert.ok(now, 'Jira now has: shown with the description draft');
  assert.match(now.querySelector('summary').textContent, /Jira now has/);
  assert.strictEqual(now.querySelector('.body').textContent, 'Theirs');
  assert.strictEqual(now.open, true, 'open, so what Jira has now is visible without a click');
  assert.strictEqual(jiraNow(x.d.querySelector('.title')), null, 'the title had no conflict: nothing shown');
  assert.match(viewIn(x.d.querySelector('.description')).state.doc.textContent, /DRAFT/);
  x.click(x.d.querySelector('.title .save'));
  x.click(x.d.querySelector('.description .save'));
  const saves = x.of('save');
  assert.strictEqual(saves[1].field, 'summary');
  assert.strictEqual(saves[1].base, 'Write the checklist', 'the title keeps its original base, so the host reports its conflict');
  assert.deepStrictEqual(saves[2].base, doc(p(t('Theirs'))));
  x.send({ type: 'result', op: 'description', result: { ok: true, value: saves[2].value } });
  assert.strictEqual(jiraNow(x.d.querySelector('.description')), null, 'gone after a successful save');
});

test('Jira now has: goes away on Cancel', () => {
  const x = page(); x.send(render());
  x.click(x.d.querySelectorAll('.comments .comment')[1].querySelector('.edit'));
  x.click(x.d.querySelectorAll('.comments .comment')[1].querySelector('.save'));
  x.send({ type: 'result', op: 'comment:11', result: conflict });
  x.click(x.d.querySelectorAll('.comments .comment')[1].querySelector('.reload'));
  x.send(render({ comments: [comment('10', ALEX, doc(p(t('From Alex')))), comment('11', ME, doc(p(t('Edited elsewhere'))))] }));
  const mine = () => x.d.querySelectorAll('.comments .comment')[1];
  assert.strictEqual(jiraNow(mine()).querySelector('.body').textContent, 'Edited elsewhere');
  x.click(x.d.querySelector('.comments .comment-edit .save'));
  assert.deepStrictEqual(x.of('editComment').pop().base, doc(p(t('Edited elsewhere'))));
  x.send({ type: 'result', op: 'comment:11', result: { ok: false, kind: 'failed', message: 'Offline' } });
  x.click(mine().querySelector('.cancel'));
  assert.strictEqual(mine().querySelector('.jira-now'), null);
  // the description's block too
  x.click(x.d.querySelector('.description .edit'));
  x.click(x.d.querySelector('.description .save'));
  x.send({ type: 'result', op: 'description', result: conflict });
  x.click(x.d.querySelector('.description .reload'));
  x.send(render({ issue: { description: doc(p(t('Theirs'))) } }));
  assert.ok(jiraNow(x.d.querySelector('.description')));
  x.click(x.d.querySelector('.description .cancel'));
  assert.strictEqual(jiraNow(x.d.querySelector('.description')), null);
});

test('Jira now has: its keys are links, beside a kept description draft and a kept comment draft', () => {
  const x = page(); x.send({ ...render(), linkRules: RULES });
  x.click(x.d.querySelector('.description .edit'));
  x.click(x.d.querySelector('.description .save'));
  x.send({ type: 'result', op: 'description', result: conflict });
  x.click(x.d.querySelector('.description .reload'));
  x.send({ ...render({ issue: { description: doc(p(t('Theirs, see PLAT-7'))) } }), linkRules: RULES });
  const desc = jiraNow(x.d.querySelector('.description'));
  assert.ok(desc, 'Jira now has: shown with the description draft');
  assert.strictEqual((desc.querySelector('a.jira-key') || {}).textContent, 'PLAT-7', 'a key in the description Jira has now');
  const mine = () => x.d.querySelectorAll('.comments .comment')[1];
  x.click(mine().querySelector('.edit'));
  x.click(mine().querySelector('.save'));
  x.send({ type: 'result', op: 'comment:11', result: conflict });
  x.click(mine().querySelector('.reload'));
  x.send({ ...render({ issue: { description: doc(p(t('Theirs, see PLAT-7'))) }, comments: [comment('10', ALEX, doc(p(t('From Alex')))), comment('11', ME, doc(p(t('Edited elsewhere, see PLAT-8'))))] }), linkRules: RULES });
  const theirs = jiraNow(mine());
  assert.ok(theirs, 'Jira now has: shown with the comment draft');
  assert.strictEqual((theirs.querySelector('a.jira-key') || {}).textContent, 'PLAT-8', 'a key in the comment Jira has now');
});

test('the stale banner Reload and a loadError re-base nothing', () => {
  const x = page(); x.send(render());
  x.click(x.d.querySelector('.description .edit'));
  x.send({ type: 'stale' });
  x.click(x.d.querySelector('.banner .reload'));
  x.send(render({ issue: { description: doc(p(t('Theirs'))) } }));
  x.click(x.d.querySelector('.description .save'));
  assert.deepStrictEqual(x.of('save').pop().base, issue().description);
  assert.strictEqual(jiraNow(x.d.querySelector('.description')), null);
  x.send({ type: 'result', op: 'description', result: conflict });
  x.click(x.d.querySelector('.description .reload'));
  x.send({ type: 'loadError', message: 'Offline' });
  x.send(render({ issue: { description: doc(p(t('Theirs'))) } }));
  x.click(x.d.querySelector('.description .save'));
  assert.deepStrictEqual(x.of('save').pop().base, issue().description, 'a failed reload cancels the re-base');
});

test('keys that open the select popup do not count as steps', () => {
  const x = page(); x.send(render());
  const key = (el, k, o) => el.dispatchEvent(new x.w.KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, o)));
  const pr = x.d.querySelector('select.priority');
  key(pr, 'ArrowDown'); key(pr, ' '); pr.value = '2'; pr.dispatchEvent(new x.w.Event('change', { bubbles: true }));
  assert.deepStrictEqual(x.of('set'), [{ type: 'set', field: 'priority', value: '2' }]);
  x.send({ type: 'result', op: 'priority', result: { ok: true, value: null } });
  x.send({ type: 'transitions', list: [{ id: '21', name: 'Start', to: { name: 'In Progress' }, hasScreen: false }] });
  const st = x.d.querySelector('select.status');
  key(st, 'ArrowDown', { altKey: true }); st.value = '21'; st.dispatchEvent(new x.w.Event('change', { bubbles: true }));
  key(st, 'F4');
  assert.deepStrictEqual(x.of('transition'), [{ type: 'transition', id: '21' }]);
});

test('field controls wait for the first render', () => {
  const x = page();
  for (const sel of ['.assign-me', 'input.assignee-search', 'select.status', 'select.priority', 'input.duedate', 'input.labels']) assert.ok(x.d.querySelector(sel).disabled, sel);
  x.send({ type: 'result', op: 'assignee', result: { ok: false, kind: 'failed', message: 'Not loaded yet' } });
  assert.ok(x.d.querySelector('.assign-me').disabled, 'a result before the render does not enable it');
  x.send(render());
  assert.ok(!x.d.querySelector('.assign-me').disabled);
  assert.ok(!x.d.querySelector('input.assignee-search').disabled);
});

test('waiting for sign-in shows a note with no Reload; the render hides it', () => {
  const x = page();
  x.send({ type: 'waiting', message: 'Waiting for sign-in…' });
  const banner = x.d.querySelector('.banner');
  assert.strictEqual(banner.hidden, false);
  assert.strictEqual(banner.textContent, 'Waiting for sign-in…');
  assert.strictEqual(banner.querySelector('button'), null);
  x.send(render());
  assert.strictEqual(banner.hidden, true);
});

// 2026-12-15, Sean: "i don't think we show subtask list in the main window tab"
test('sub-tasks: listed after the description with key, summary, status and assignee; a click opens one; none, no section', () => {
  const x = page();
  x.send(render());
  const sec = () => x.d.querySelector('.children-section');
  assert.strictEqual(sec().hidden, true, 'no children: no section');
  const kids = [
    { key: 'DEMO-7', summary: '<b>Draft</b> the list', type: 'Sub-task', status: { name: 'In Progress', category: 'indeterminate' }, assignee: 'Alex Kim' },
    { key: 'DEMO-8', summary: 'Review it', type: 'Sub-task', status: { name: 'Done', category: 'done' }, assignee: null },
  ];
  x.send({ ...render(), children: kids });
  assert.strictEqual(sec().querySelector('h2').textContent, 'Sub-tasks (2)');
  const all = [...x.d.body.children];
  assert.ok(all.indexOf(x.d.querySelector('.description')) < all.indexOf(sec()) && all.indexOf(sec()) < all.indexOf(x.d.querySelector('.comments')), 'after the description, before the comments');
  const rows = [...sec().querySelectorAll('.child')];
  assert.deepStrictEqual(rows.map((r) => [r.querySelector('.child-key').textContent, r.querySelector('.child-summary').textContent, r.querySelector('.child-status').textContent, r.querySelector('.child-assignee').textContent]),
    [['DEMO-7', '<b>Draft</b> the list', 'In Progress', 'Alex Kim'], ['DEMO-8', 'Review it', 'Done', 'Unassigned']]);
  assert.strictEqual(sec().querySelector('b'), null, 'text, never markup');
  assert.ok(rows[1].classList.contains('done'), 'a done one is marked');
  x.click(rows[1]);
  assert.deepStrictEqual(x.of('open').at(-1), { type: 'open', key: 'DEMO-8' });
  // an epic's are its child issues
  x.send({ ...render({ issue: { type: 'Epic', isEpic: true, parentKey: null } }), children: [{ key: 'DEMO-9', summary: 'A task', type: 'Task', status: { name: 'Open', category: 'new' }, assignee: null }] });
  assert.strictEqual(sec().querySelector('h2').textContent, 'Child issues (1)');
  x.send(render());
  assert.strictEqual(sec().hidden, true, 'a render without children removes the list');
});

test('Confluence pages: listed under their heading with textContent; a click posts openPage with the url; none, no heading', () => {
  const x = page();
  x.send(render());
  assert.strictEqual(x.d.querySelector('.pages-section').hidden, true);
  const url = 'https://example.atlassian.net/wiki/spaces/DEMO/pages/1001/T';
  x.send({ ...render(), pages: [{ url, title: '<img src=x onerror="window.pwned=1">Plan' }, { url: url.replace('1001', '1002'), title: 'Two' }] });
  const sec = x.d.querySelector('.pages-section');
  assert.strictEqual(sec.querySelector('h2').textContent, 'Confluence pages');
  const items = [...sec.querySelectorAll('button.page-link')];
  assert.deepStrictEqual(items.map((b) => b.textContent), ['<img src=x onerror="window.pwned=1">Plan', 'Two']);
  assert.strictEqual(sec.querySelector('img'), null);
  x.click(items[1]);
  assert.deepStrictEqual(x.of('openPage'), [{ type: 'openPage', url: url.replace('1001', '1002') }]);
  assert.strictEqual(x.of('openExternal').length, 0);
  x.send(render());
  assert.strictEqual(x.d.querySelector('.pages-section').hidden, true, 'a render without pages removes the list');
});

test('the footer is pinned to the bottom of the tab, with no rule above it (Sean, 2026-12-01)', () => {
  const rule = (read('ticket.css').match(/^\.footer \{[^}]*\}/m) || [''])[0];   // a Confluence page's too, which has this stylesheet
  assert.match(rule, /position: sticky/);
  assert.match(rule, /bottom: 0/);
  assert.match(rule, /background:/, 'opaque, so the page does not show through');
  assert.doesNotMatch(rule, /border-top/);
});

test('open chat: the footer shows only with chat: true, clicks post openChat, notes show as text and clear on the next render', () => {
  const x = page();
  x.send(render());
  assert.strictEqual(x.d.querySelector('.footer').hidden, true, 'no chat: no footer');
  x.send(render({ chat: true }));
  const foot = x.d.querySelector('.footer');
  assert.strictEqual(foot.hidden, false);
  // Sean, 2026-12-02: "the Ask link in the main editor tabs' footers, does not have tooltip"
  assert.strictEqual(foot.querySelector('a').title, "Open this ticket's Claude chat");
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
const DESCRIPTION = issue().description;
const comments = (o = {}) => [comment('10', ALEX, words('From Alex')), comment('11', ME, words(o['11'] || 'From me')), comment('12', ME, words(o['12'] || 'From me too'))];
const one = (sel) => (x) => x.d.querySelector(sel);
const last = (sel) => (x) => [...x.d.querySelectorAll(sel)].at(-1);
/** A text in an editor, `box` its element, with its buttons in the same `part` of the page. */
const inEditor = (box, part, button = '.save') => ({
  box, type: (x, text) => retype(box(x).pmView, text), said: (x) => box(x).pmView.state.doc.textContent,
  button: (x) => box(x).closest(part).querySelector(button), close: (x) => x.click(box(x).closest(part).querySelector('.cancel')),
});
const editOf = (id, nth, box) => ({
  ...inEditor(box, '.comment-edit'), op: 'comment:' + id, start: (x) => x.click(x.d.querySelectorAll('.comments .comment')[nth].querySelector('.edit')),
  kept: (text) => ({ edits: { [id]: { adf: words(text), base: comments()[nth].body } } }),
  sent: (text, over) => ({ type: 'editComment', id, adf: words(text), base: over ? words(over) : comments()[nth].body }),
  has: (text) => ({ comments: comments({ [id]: text }) }), gone: { comments: comments().filter((c) => c.id !== id) },
});
keptDrafts({
  page, render: (o) => render({ comments: comments(), ...o }), bare: { comments: [] }, item: { key: 'DEMO-1' }, viewType: 'jay.ticket',
  theirs: { block: '.jira-now', line: "Reloaded. Your draft is kept; Jira's current version is shown with it. Save to apply your draft." },
  kinds: {
    'the title': {
      op: 'summary', atTop: true, box: one('.title-edit'), start: (x) => x.click(x.d.querySelector('.title .edit')),
      type: (x, text) => { const input = x.d.querySelector('.title-input'); input.value = text; input.dispatchEvent(new x.w.Event('input', { bubbles: true })); },
      said: (x) => x.d.querySelector('.title-input').value,
      button: (x) => x.d.querySelector('.title .save'), close: (x) => x.click(x.d.querySelector('.title .cancel')), trimmed: true,
      kept: (text) => ({ title: { text, base: 'Write the checklist' } }),
      sent: (text, over = 'Write the checklist') => ({ type: 'save', field: 'summary', value: text, base: over }),
      has: (text) => ({ issue: { summary: text } }),
    },
    'the description': {
      ...inEditor(one('.description .jay-editor'), '.description'), op: 'description', atTop: true, start: (x) => x.click(x.d.querySelector('.description .edit')),
      blank: true, kept: (text) => ({ desc: { adf: words(text), base: DESCRIPTION } }),
      sent: (text, over) => ({ type: 'save', field: 'description', value: words(text), base: over ? words(over) : DESCRIPTION }),
      has: (text) => ({ issue: { description: words(text) } }),
    },
    'a comment of his': editOf('11', 1, one('.comment-edit .jay-editor')),
    'another comment of his': editOf('12', 2, last('.comment-edit .jay-editor')),
    'a new comment': {
      ...inEditor(one('.new-comment .jay-editor'), '.new-comment', '.comment-btn'), op: 'comment', close: (x) => retype(x.d.querySelector('.new-comment .jay-editor').pmView, ''),
      kept: (text) => ({ comment: { adf: words(text) } }), sent: (text) => ({ type: 'comment', adf: words(text) }),
      landed: ({ text, by = 'him', at, adf = words(text) }) => ({ comments: [...comments(), { ...comment('99', { him: ME, other: ALEX, nobody: null }[by], adf), created: at }] }),
    },
  },
});

const stateOf = (x) => JSON.parse(JSON.stringify(x.saved()));
test('a comment that is there before the ticket is kept, and waits: neither its button nor Ctrl+Enter sends it until then', () => {
  const x = page();
  const button = x.d.querySelector('.comment-btn'), view = viewIn(x.d.querySelector('.new-comment'));
  const ctrlEnter = () => view.someProp('handleKeyDown', (f) => f(view, new x.w.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true })));
  assert.strictEqual(button.disabled, true);
  retype(view, 'On it now'); ctrlEnter();
  assert.deepStrictEqual([button.disabled, x.of('comment')], [true, []]);
  assert.deepStrictEqual(stateOf(x), { key: 'DEMO-1', comment: { adf: words('On it now') } });
  const back = page({ state: stateOf(x) });
  assert.strictEqual(back.d.querySelector('.comment-btn').disabled, true, 'nor in a page that comes back');
  retype(viewIn(back.d.querySelector('.new-comment')), 'On it now, and typed on');
  assert.deepStrictEqual(stateOf(back), { key: 'DEMO-1', comment: { adf: words('On it now, and typed on') } }, 'which keeps what he types there');
  x.send(render());
  assert.strictEqual(button.disabled, false);
  ctrlEnter();
  assert.deepStrictEqual(x.of('comment'), [{ type: 'comment', adf: words('On it now') }]);
});

test('a description Jira has none of: what he typed comes back, with the one there is by then beside it', () => {
  const x = page(); x.send(render({ issue: { description: null } }));
  x.click(x.d.querySelector('.description .edit'));
  retype(viewIn(x.d.querySelector('.description')), 'The first words');
  for (const [now, theirs] of [[null, null], [words('Theirs'), 'Theirs']]) {
    const y = page({ state: stateOf(x) }); y.send(render({ issue: { description: now } }));
    const sec = y.d.querySelector('.description'), beside = jiraNow(sec);
    assert.deepStrictEqual([viewIn(sec).state.doc.textContent, beside && beside.querySelector('.body').textContent], ['The first words', theirs]);
    y.click(sec.querySelector('.save'));
    assert.deepStrictEqual(y.of('save'), [{ type: 'save', field: 'description', value: words('The first words'), base: now }]);
  }
});

test("while the ticket can't be read, what he typed is under a word on where; the new comment is in its box", () => {
  const typed = { title: { text: 'A title', base: '' }, desc: { adf: words('A description'), base: null }, edits: { 10: { adf: words('An edit'), base: null }, 11: { adf: words('Another'), base: null } } };
  const x = page({ state: { key: 'DEMO-1', ...typed, comment: { adf: words('On it') } } });
  assert.deepStrictEqual([...x.d.querySelector('.held').children].map((e) => e.textContent), ['What you typed in the title', 'A title', 'What you typed in the description', 'A description', 'What you typed in a comment', 'An edit', 'What you typed in a comment', 'Another']);
  assert.deepStrictEqual([...x.d.body.children].slice(0, 2).map((e) => e.className), ['banner', 'held'], 'below what is said of the ticket');
  assert.strictEqual(viewIn(x.d.querySelector('.new-comment')).state.doc.textContent, 'On it');
});

test('what Jira adds to a text it stores, or leaves out, does not make it another; a changed mark does', () => {
  const bold = (text) => ({ type: 'text', text, marks: [{ type: 'strong' }, { type: 'em' }] });
  const mine = doc(p(bold('Note')), p(), { type: 'taskList', attrs: { localId: 'a' }, content: [{ type: 'taskItem', attrs: { localId: 'b', state: 'TODO' }, content: [t('Do it')] }] },
    { type: 'mediaSingle', attrs: { layout: 'center', width: 50 }, content: [{ type: 'media', attrs: { id: 'm1', type: 'file', collection: 'c' } }] });
  const stored = doc(
    { attrs: { localId: 'x1' }, content: [{ marks: [{ type: 'em' }, { type: 'strong' }], text: 'Note', type: 'text' }], type: 'paragraph' }, { type: 'paragraph' },
    { type: 'taskList', attrs: { localId: 'c' }, content: [{ type: 'taskItem', attrs: { state: 'TODO', localId: 'd' }, content: [t('Do '), t('it')] }] },
    { type: 'mediaSingle', attrs: { width: 50, layout: 'center' }, content: [{ type: 'media', attrs: { collection: 'c', id: 'm1', type: 'file' } }] });
  assert.deepStrictEqual([opens(mine, stored), opens(doc(p(t('Note'))), doc(p(bold('Note')))), opens(doc({ ...mine.content[2], content: [{ ...mine.content[2].content[0], attrs: { state: 'DONE' } }] }), doc(stored.content[2]))], [false, true, true]);
});
test('a numbered list that starts at 1 is the same with that said or not; one that starts at another number is another', () => {
  const list = (o) => doc({ type: 'orderedList', ...o, content: [{ type: 'listItem', content: [p(t('Do it'))] }] }), from = (order) => list({ attrs: { order } });
  assert.deepStrictEqual([opens(list(), from(1)), opens(from(1), list()), opens(from(3), list()), opens(from(3), from(1))], [false, false, true, true]);
});
/** Whether a description he left open is open again in a page that comes back, with `now` in Jira. */
function opens(adf, now) {
  const x = page({ state: { key: 'DEMO-1', desc: { adf, base: DESCRIPTION } } }); x.send(render({ issue: { description: now } }));
  return !!x.d.querySelector('.description .jay-editor');
}

// Jira stores a mention with an access level, an empty one too, and with the name its account has by then
test('a mention is one of the same account, whatever else is stored with it', () => {
  const mention = (id, more) => doc(p(t('Ask '), { type: 'mention', attrs: { id, text: '@Alex Kim', ...more } }));
  assert.deepStrictEqual([{ accessLevel: '' }, { accessLevel: 'CONTAINER', userType: 'DEFAULT' }, { text: '@Alex Kim (away)' }].map((more) => opens(mention('acc-alex'), mention('acc-alex', more))), [false, false, false]);
  assert.strictEqual(opens(mention('acc-alex'), mention('acc-sean')), true);
});
